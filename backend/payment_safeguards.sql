-- Payment safeguards foundation for Kazi Safi.
-- Real M-Pesa collections, custody and payouts remain disabled.
-- Apply to the existing Kazi Safi Supabase project after the current schema.

insert into public.app_settings(key,value) values
 ('payments_enabled','false'),
 ('payment_provider','none'),
 ('demo_payments','false')
on conflict(key) do update set value=excluded.value;

create unique index if not exists ledger_one_secured_in_per_milestone
 on public.ledger(milestone_id) where type='secured_in';
create unique index if not exists ledger_one_release_out_per_milestone
 on public.ledger(milestone_id) where type='release_out';
create unique index if not exists ledger_one_refund_out_per_milestone
 on public.ledger(milestone_id) where type='refund_out';

create or replace function public._release(p_milestone uuid)
returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare
  m public.milestones%rowtype;
  p public.projects%rowtype;
  v_fee integer;
  v_total numeric;
  v_paid integer;
begin
  select * into m from public.milestones where id=p_milestone for update;
  if not found then raise exception 'Milestone not found'; end if;
  if m.status not in ('delivered','disputed') then
    raise exception 'Only delivered or disputed milestones can be settled';
  end if;
  select * into p from public.projects where id=m.project_id for update;
  select gross into v_paid from public.ledger
    where milestone_id=m.id and type='secured_in' for update;
  if not found or v_paid is distinct from m.amount then
    raise exception 'No matching confirmed customer payment is recorded. Fundi payout is blocked.';
  end if;
  if exists(select 1 from public.ledger where milestone_id=m.id and type in ('release_out','refund_out')) then
    raise exception 'This milestone has already been settled';
  end if;
  select coalesce(sum(amount),p.budget) into v_total
    from public.milestones where project_id=p.id;
  if v_total>=30000 and not exists (
    select 1 from public.field_inspections i
    where i.milestone_id=m.id and i.project_id=p.id and i.status='approved'
  ) then
    raise exception 'A Kazi Safi field inspection must be approved before releasing this large-project milestone';
  end if;
  v_fee := round(m.amount * coalesce(
    (select value::numeric from public.app_settings where key='fee_percent'),7
  ) / 100);
  if v_fee<0 or v_fee>m.amount then raise exception 'Invalid platform fee configuration'; end if;
  update public.milestones set status='released',updated_at=now() where id=m.id;
  insert into public.ledger(milestone_id,project_id,fundi_id,type,gross,fee,net)
    values(m.id,m.project_id,p.fundi_id,'release_out',m.amount,v_fee,m.amount-v_fee);
  if not exists(select 1 from public.milestones where project_id=p.id and status<>'released') then
    update public.projects set status='completed' where id=p.id;
  end if;
end $$;

create or replace function public.fn_start_work(p_milestone uuid)
returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare
  m public.milestones%rowtype;
  p public.projects%rowtype;
  v_checkin uuid;
  v_paid integer;
begin
  if auth.uid() is null then raise exception 'Please sign in'; end if;
  select * into m from public.milestones where id=p_milestone for update;
  if not found then raise exception 'Milestone not found'; end if;
  select * into p from public.projects where id=m.project_id and fundi_id=auth.uid();
  if not found then raise exception 'Not your job'; end if;
  if m.status<>'secured' then raise exception 'Payment must be confirmed before work starts'; end if;
  select gross into v_paid from public.ledger where milestone_id=m.id and type='secured_in';
  if not found or v_paid is distinct from m.amount then
    raise exception 'A matching confirmed customer payment is required before work starts';
  end if;
  if not exists(
    select 1 from public.fundi_profiles f
    join public.profiles pr on pr.id=f.id
    join public.fundi_identity_documents d on d.fundi_id=f.id and d.status='approved'
    where f.id=auth.uid() and f.status='verified' and pr.avatar_path is not null
  ) then raise exception 'Only a fully verified fundi with approved identity documents can start work'; end if;
  if p.tracking_level='large' then
    if not exists(select 1 from public.project_stages s where s.project_id=p.id) then
      raise exception 'The fundi must propose detailed work stages and get client approval before starting a large project';
    end if;
    if exists(select 1 from public.project_stages s where s.project_id=p.id and s.status in ('proposed','rejected')) then
      raise exception 'All proposed stages must be approved and rejected stages resolved before work starts';
    end if;
  end if;
  select id into v_checkin from public.visit_checkins
    where project_id=m.project_id and fundi_id=auth.uid()
      and used_at is null and checked_in_at>=now()-interval '15 minutes'
    order by checked_in_at desc limit 1 for update;
  if not found then
    raise exception 'Complete the QR scan and client PIN confirmation within 15 minutes before starting work';
  end if;
  update public.visit_checkins set used_for_milestone_id=m.id,used_at=now() where id=v_checkin;
  update public.milestones set status='working',updated_at=now() where id=m.id;
end $$;

create or replace function public.fn_resolve_dispute(p_dispute uuid,p_decision text)
returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare
  d public.disputes%rowtype;
  m public.milestones%rowtype;
  p public.projects%rowtype;
  v_paid integer;
begin
  if auth.uid() is null or not public.is_admin() then raise exception 'Admins only'; end if;
  if p_decision not in ('release','refund') then raise exception 'Decision must be release or refund'; end if;
  select * into d from public.disputes where id=p_dispute and status='open' for update;
  if not found then raise exception 'Dispute not found or already closed'; end if;
  select * into m from public.milestones where id=d.milestone_id for update;
  select * into p from public.projects where id=m.project_id;
  select gross into v_paid from public.ledger where milestone_id=m.id and type='secured_in';
  if not found or v_paid is distinct from m.amount then
    raise exception 'No matching confirmed customer payment is recorded. A refund or payout cannot be processed.';
  end if;
  if exists(select 1 from public.ledger where milestone_id=m.id and type in ('release_out','refund_out')) then
    raise exception 'This milestone has already been settled';
  end if;
  if p_decision='release' then
    perform public._release(m.id);
  else
    update public.milestones set status='refunded',updated_at=now() where id=m.id;
    insert into public.ledger(milestone_id,project_id,fundi_id,type,gross,fee,net)
      values(m.id,m.project_id,p.fundi_id,'refund_out',m.amount,0,m.amount);
    update public.projects set status='cancelled' where id=p.id;
  end if;
  update public.disputes set status='resolved',decision=p_decision,resolved_by=auth.uid(),resolved_at=now()
    where id=d.id;
end $$;

revoke all on function public._release(uuid) from public,anon,authenticated;
