-- Kazi Safi Project Assurance: field agents, inspection reports and payout gate.
-- Applied to Supabase project tyfisvdsztfcpvxxcnkg on 2026-12-16.
-- Run only once on a fresh/compatible schema. Keep payment collection disabled until a licensed
-- payment partner and the required Kenyan legal/compliance review are complete.

create table if not exists public.field_agents (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  service_areas text[] not null default '{}',
  active boolean not null default true,
  approved_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.field_agent_assignments (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  agent_id uuid not null references public.field_agents(user_id),
  assigned_by uuid not null references public.profiles(id),
  status text not null default 'assigned' check (status in ('assigned','completed','cancelled')),
  assignment_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.field_inspections (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references public.field_agent_assignments(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  milestone_id uuid not null references public.milestones(id) on delete cascade,
  inspector_id uuid not null references public.field_agents(user_id),
  progress_percent integer not null check (progress_percent between 0 and 100),
  checklist jsonb not null default '{}'::jsonb check (jsonb_typeof(checklist) = 'object'),
  findings text not null check (char_length(trim(findings)) between 10 and 2000),
  recommendation text not null check (recommendation in ('approve','hold','rework')),
  evidence_paths text[] not null default '{}',
  status text not null default 'submitted' check (status in ('submitted','approved','rejected')),
  reviewed_by uuid references public.profiles(id),
  review_note text,
  submitted_at timestamptz not null default now(),
  reviewed_at timestamptz,
  constraint field_inspection_evidence_required check (cardinality(evidence_paths) >= 1)
);

create index if not exists field_assignments_project_idx on public.field_agent_assignments(project_id,status);
create index if not exists field_assignments_agent_idx on public.field_agent_assignments(agent_id,status);
create index if not exists field_inspections_milestone_idx on public.field_inspections(milestone_id,status);
create index if not exists field_inspections_project_idx on public.field_inspections(project_id,submitted_at desc);

alter table public.field_agents enable row level security;
alter table public.field_agent_assignments enable row level security;
alter table public.field_inspections enable row level security;

drop policy if exists field_agents_read on public.field_agents;
create policy field_agents_read on public.field_agents for select to authenticated
using (user_id=(select auth.uid()) or (select public.is_admin()));

drop policy if exists field_assignments_read on public.field_agent_assignments;
create policy field_assignments_read on public.field_agent_assignments for select to authenticated
using (agent_id=(select auth.uid()) or (select public.is_admin()));

drop policy if exists field_inspections_read on public.field_inspections;
create policy field_inspections_read on public.field_inspections for select to authenticated
using (
  inspector_id=(select auth.uid()) or (select public.is_admin()) or exists (
    select 1 from public.projects p where p.id=field_inspections.project_id
      and (p.client_id=(select auth.uid()) or p.fundi_id=(select auth.uid()))
  )
);

revoke all on public.field_agents, public.field_agent_assignments, public.field_inspections from anon, authenticated;
grant select on public.field_agents, public.field_agent_assignments, public.field_inspections to authenticated;

drop policy if exists projects_field_agent_read on public.projects;
create policy projects_field_agent_read on public.projects for select to authenticated
using (exists (
  select 1 from public.field_agent_assignments a
  where a.project_id=projects.id and a.agent_id=(select auth.uid()) and a.status='assigned'
));

drop policy if exists milestones_field_agent_read on public.milestones;
create policy milestones_field_agent_read on public.milestones for select to authenticated
using (exists (
  select 1 from public.field_agent_assignments a
  where a.project_id=milestones.project_id and a.agent_id=(select auth.uid()) and a.status='assigned'
));

create or replace function public.fn_admin_set_field_agent(p_user uuid,p_active boolean,p_areas text[] default '{}')
returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare v_before jsonb; v_after jsonb;
begin
  if auth.uid() is null or not public.is_admin() then raise exception 'Admins only'; end if;
  if not exists(select 1 from public.profiles where id=p_user) then raise exception 'User account not found'; end if;
  select to_jsonb(f) into v_before from public.field_agents f where f.user_id=p_user;
  if p_active then
    insert into public.field_agents(user_id,service_areas,active,approved_by,updated_at)
      values(p_user,coalesce(p_areas,'{}'),true,auth.uid(),now())
    on conflict(user_id) do update set service_areas=excluded.service_areas,active=true,approved_by=auth.uid(),updated_at=now();
  else
    update public.field_agents set active=false,updated_at=now() where user_id=p_user;
  end if;
  select to_jsonb(f) into v_after from public.field_agents f where f.user_id=p_user;
  insert into public.admin_audit_logs(actor_id,action,entity_type,entity_id,before_state,after_state)
    values(auth.uid(),case when p_active then 'field_agent_activated' else 'field_agent_deactivated' end,'field_agent',p_user,coalesce(v_before,'{}'::jsonb),coalesce(v_after,'{}'::jsonb));
end $$;

create or replace function public.fn_admin_assign_field_agent(p_project uuid,p_agent uuid,p_note text default null)
returns uuid language plpgsql security definer set search_path=public,pg_temp as $$
declare p public.projects%rowtype; v_total numeric; v_id uuid;
begin
  if auth.uid() is null or not public.is_admin() then raise exception 'Admins only'; end if;
  select * into p from public.projects where id=p_project for update;
  if not found or p.status<>'hired' then raise exception 'Only an awarded project can be assigned for inspection'; end if;
  select coalesce(sum(amount),p.budget) into v_total from public.milestones where project_id=p_project;
  if v_total<30000 then raise exception 'Field-agent assignment is reserved for projects of KSh 30,000 and above'; end if;
  if not exists(select 1 from public.field_agents where user_id=p_agent and active) then raise exception 'Select an active field agent'; end if;
  insert into public.field_agent_assignments(project_id,agent_id,assigned_by,assignment_note)
    values(p_project,p_agent,auth.uid(),nullif(trim(coalesce(p_note,'')),'')) returning id into v_id;
  insert into public.notifications(user_id,project_id,type,title,body)
    values(p_agent,p_project,'field_assignment','New field inspection assigned','You have been assigned to inspect: '||p.title);
  insert into public.notifications(user_id,project_id,type,title,body)
    values(p.client_id,p_project,'field_assignment','Kazi Safi field agent assigned','A field agent has been assigned to verify project milestones.');
  if p.fundi_id is not null then
    insert into public.notifications(user_id,project_id,type,title,body)
      values(p.fundi_id,p_project,'field_assignment','Kazi Safi field inspection','A field agent has been assigned to verify project milestones.');
  end if;
  insert into public.project_activity(project_id,actor_id,event_type,summary)
    values(p_project,auth.uid(),'field_agent_assigned','A Kazi Safi field agent was assigned to this project.');
  insert into public.admin_audit_logs(actor_id,action,entity_type,entity_id,after_state)
    values(auth.uid(),'field_agent_assigned','field_agent_assignment',v_id,jsonb_build_object('project_id',p_project,'agent_id',p_agent));
  return v_id;
end $$;

create or replace function public.fn_agent_submit_inspection(
  p_assignment uuid,p_milestone uuid,p_progress integer,p_checklist jsonb,p_findings text,
  p_recommendation text,p_evidence_paths text[]
) returns uuid language plpgsql security definer set search_path=public,pg_temp as $$
declare a public.field_agent_assignments%rowtype; m public.milestones%rowtype; v_id uuid;
begin
  if auth.uid() is null then raise exception 'Please sign in'; end if;
  select * into a from public.field_agent_assignments where id=p_assignment and agent_id=auth.uid() and status='assigned' for update;
  if not found or not exists(select 1 from public.field_agents where user_id=auth.uid() and active) then raise exception 'You do not have an active assignment'; end if;
  select * into m from public.milestones where id=p_milestone and project_id=a.project_id for update;
  if not found or m.status<>'delivered' then raise exception 'The fundi must submit this milestone as delivered before inspection'; end if;
  if p_progress<0 or p_progress>100 then raise exception 'Progress must be between 0 and 100'; end if;
  if p_recommendation not in ('approve','hold','rework') then raise exception 'Invalid inspection recommendation'; end if;
  if char_length(trim(coalesce(p_findings,'')))<10 or char_length(trim(p_findings))>2000 then raise exception 'Inspection findings must be 10 to 2,000 characters'; end if;
  if jsonb_typeof(coalesce(p_checklist,'{}'::jsonb))<>'object' then raise exception 'Checklist must be an object'; end if;
  if coalesce(cardinality(p_evidence_paths),0)<1 then raise exception 'At least one inspection photo is required'; end if;
  if exists(select 1 from unnest(p_evidence_paths) x where x !~ ('^'||auth.uid()::text||'/'||a.project_id::text||'/')) then raise exception 'Inspection evidence path is invalid'; end if;
  insert into public.field_inspections(assignment_id,project_id,milestone_id,inspector_id,progress_percent,checklist,findings,recommendation,evidence_paths)
    values(a.id,a.project_id,m.id,auth.uid(),p_progress,p_checklist,trim(p_findings),p_recommendation,p_evidence_paths) returning id into v_id;
  insert into public.notifications(user_id,project_id,type,title,body)
    select p.client_id,a.project_id,'field_inspection','Field inspection submitted','A field inspection report is ready for review.'
    from public.projects p where p.id=a.project_id;
  insert into public.project_activity(project_id,actor_id,event_type,summary)
    values(a.project_id,auth.uid(),'field_inspection_submitted','A field inspection report was submitted.');
  return v_id;
end $$;

create or replace function public.fn_admin_review_field_inspection(p_inspection uuid,p_decision text,p_note text default null)
returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare i public.field_inspections%rowtype;
begin
  if auth.uid() is null or not public.is_admin() then raise exception 'Admins only'; end if;
  if p_decision not in ('approved','rejected') then raise exception 'Decision must be approved or rejected'; end if;
  select * into i from public.field_inspections where id=p_inspection for update;
  if not found or i.status<>'submitted' then raise exception 'Inspection is not awaiting review'; end if;
  if p_decision='approved' and (i.recommendation<>'approve' or i.progress_percent<100) then
    raise exception 'Only a fully completed inspection with an approve recommendation can be approved';
  end if;
  update public.field_inspections set status=p_decision,reviewed_by=auth.uid(),reviewed_at=now(),review_note=nullif(trim(coalesce(p_note,'')),'') where id=i.id;
  insert into public.admin_audit_logs(actor_id,action,entity_type,entity_id,before_state,after_state)
    values(auth.uid(),'field_inspection_'||p_decision,'field_inspection',i.id,jsonb_build_object('status',i.status),jsonb_build_object('status',p_decision,'project_id',i.project_id,'milestone_id',i.milestone_id,'inspector_id',i.inspector_id));
  insert into public.notifications(user_id,project_id,type,title,body)
    select p.fundi_id,i.project_id,'field_inspection_review','Field inspection reviewed',
      case when p_decision='approved' then 'The field inspection was approved.' else 'The field inspection was not approved. Check the project report.' end
    from public.projects p where p.id=i.project_id and p.fundi_id is not null;
end $$;

create or replace function public._release(p_milestone uuid)
returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare m public.milestones%rowtype; p public.projects%rowtype; v_fee integer; v_total numeric;
begin
  select * into m from public.milestones where id=p_milestone for update;
  if not found then raise exception 'Milestone not found'; end if;
  select * into p from public.projects where id=m.project_id for update;
  select coalesce(sum(amount),p.budget) into v_total from public.milestones where project_id=p.id;
  if v_total>=30000 and not exists (
    select 1 from public.field_inspections i where i.milestone_id=m.id and i.project_id=p.id and i.status='approved'
  ) then raise exception 'A Kazi Safi field inspection must be approved before releasing this large-project milestone'; end if;
  v_fee := round(m.amount * (select value::numeric from public.app_settings where key='fee_percent') / 100);
  update public.milestones set status='released',updated_at=now() where id=m.id;
  insert into public.ledger(milestone_id,project_id,fundi_id,type,gross,fee,net)
    values(m.id,m.project_id,p.fundi_id,'release_out',m.amount,v_fee,m.amount-v_fee);
  if not exists(select 1 from public.milestones where project_id=p.id and status<>'released') then
    update public.projects set status='completed' where id=p.id;
  end if;
end $$;

revoke all on function public._release(uuid) from public,anon,authenticated;
revoke execute on function public.fn_admin_set_field_agent(uuid,boolean,text[]),
  public.fn_admin_assign_field_agent(uuid,uuid,text),
  public.fn_agent_submit_inspection(uuid,uuid,integer,jsonb,text,text,text[]),
  public.fn_admin_review_field_inspection(uuid,text,text) from public,anon;
grant execute on function public.fn_admin_set_field_agent(uuid,boolean,text[]),
  public.fn_admin_assign_field_agent(uuid,uuid,text),
  public.fn_agent_submit_inspection(uuid,uuid,integer,jsonb,text,text,text[]) to authenticated;
grant execute on function public.fn_admin_review_field_inspection(uuid,text,text) to authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('field-inspections','field-inspections',false,5242880,array['image/jpeg','image/png','image/webp'])
on conflict(id) do update set public=false,file_size_limit=5242880,allowed_mime_types=excluded.allowed_mime_types;

drop policy if exists field_inspection_upload on storage.objects;
create policy field_inspection_upload on storage.objects for insert to authenticated
with check (bucket_id='field-inspections' and (storage.foldername(name))[1]=(select auth.uid())::text
  and exists(select 1 from public.field_agents a where a.user_id=(select auth.uid()) and a.active));

drop policy if exists field_inspection_read on storage.objects;
create policy field_inspection_read on storage.objects for select to authenticated
using (bucket_id='field-inspections' and (
  (storage.foldername(name))[1]=(select auth.uid())::text or (select public.is_admin())
  or exists(select 1 from public.projects p where p.id=((storage.foldername(name))[2])::uuid
    and (p.client_id=(select auth.uid()) or p.fundi_id=(select auth.uid())))
));


-- Final hardening applied after the initial migration.
create or replace function public.fn_admin_review_field_inspection(p_inspection uuid,p_decision text,p_note text default null)
returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare i public.field_inspections%rowtype;
begin
  if auth.uid() is null or not public.is_admin() then raise exception 'Admins only'; end if;
  if p_decision not in ('approved','rejected') then raise exception 'Decision must be approved or rejected'; end if;
  select * into i from public.field_inspections where id=p_inspection for update;
  if not found or i.status<>'submitted' then raise exception 'Inspection is not awaiting review'; end if;
  if p_decision='approved' and (
    i.recommendation<>'approve' or i.progress_percent<>100
    or not (i.checklist @> '{"identity_matched":true,"scope_matches":true,"materials_match":true,"workmanship_checked":true,"site_safety_checked":true}'::jsonb)
  ) then raise exception 'Approval requires full completion and every inspection checklist item checked'; end if;
  update public.field_inspections set status=p_decision,reviewed_by=auth.uid(),reviewed_at=now(),review_note=nullif(trim(coalesce(p_note,'')),'') where id=i.id;
  insert into public.admin_audit_logs(actor_id,action,entity_type,entity_id,before_state,after_state)
    values(auth.uid(),'field_inspection_'||p_decision,'field_inspection',i.id,jsonb_build_object('status',i.status),jsonb_build_object('status',p_decision,'project_id',i.project_id,'milestone_id',i.milestone_id,'inspector_id',i.inspector_id));
  insert into public.notifications(user_id,project_id,type,title,body)
    select p.fundi_id,i.project_id,'field_inspection_review','Field inspection reviewed',
      case when p_decision='approved' then 'The field inspection was approved.' else 'The field inspection was not approved. Check the project report.' end
    from public.projects p where p.id=i.project_id and p.fundi_id is not null;
end $$;

drop policy if exists field_inspection_upload on storage.objects;
create policy field_inspection_upload on storage.objects for insert to authenticated
with check (
  bucket_id='field-inspections'
  and (storage.foldername(name))[1]=(select auth.uid())::text
  and (storage.foldername(name))[2] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  and exists(
    select 1 from public.field_agents a
    join public.field_agent_assignments fa on fa.agent_id=a.user_id
    where a.user_id=(select auth.uid()) and a.active and fa.status='assigned'
      and fa.project_id=((storage.foldername(name))[2])::uuid
  )
);


-- Require field agents to have a profile photograph and phone contact before activation.
create or replace function public.fn_admin_set_field_agent(p_user uuid,p_active boolean,p_areas text[] default '{}')
returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare v_before jsonb; v_after jsonb;
begin
  if auth.uid() is null or not public.is_admin() then raise exception 'Admins only'; end if;
  if not exists(select 1 from public.profiles where id=p_user) then raise exception 'User account not found'; end if;
  if p_active and not exists(
    select 1 from public.profiles pr join public.user_private up on up.id=pr.id
    where pr.id=p_user and pr.avatar_path is not null and nullif(trim(up.phone),'') is not null
  ) then raise exception 'The agent must have a profile photograph and phone number before activation'; end if;
  select to_jsonb(f) into v_before from public.field_agents f where f.user_id=p_user;
  if p_active then
    insert into public.field_agents(user_id,service_areas,active,approved_by,updated_at)
      values(p_user,coalesce(p_areas,'{}'),true,auth.uid(),now())
    on conflict(user_id) do update set service_areas=excluded.service_areas,active=true,approved_by=auth.uid(),updated_at=now();
  else update public.field_agents set active=false,updated_at=now() where user_id=p_user;
  end if;
  select to_jsonb(f) into v_after from public.field_agents f where f.user_id=p_user;
  insert into public.admin_audit_logs(actor_id,action,entity_type,entity_id,before_state,after_state)
    values(auth.uid(),case when p_active then 'field_agent_activated' else 'field_agent_deactivated' end,'field_agent',p_user,coalesce(v_before,'{}'::jsonb),coalesce(v_after,'{}'::jsonb));
end $$;
