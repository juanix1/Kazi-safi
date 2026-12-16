-- =====================================================================
-- Kazi Safi: database schema for Supabase (PostgreSQL)
-- Run this whole file once in Supabase: SQL Editor > New query > Run.
--
-- Safety design:
--  * Money state (unpaid > secured > working > delivered > released) can
--    ONLY change through the fn_* functions below, never by direct edits.
--  * Phone numbers live in a private table and are never public.
--  * Chat messages hide phone numbers, so deals stay inside the app.
--  * Payments are in DEMO mode until a licensed payment partner is wired in.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------- settings ----------
create table public.app_settings (
  key   text primary key,
  value text not null
);
insert into public.app_settings(key, value) values
  ('demo_payments', 'true'),   -- set to 'false' once real M-Pesa escrow is connected
  ('fee_percent',   '7');

-- ---------- people ----------
create table public.profiles (
  id         uuid primary key references auth.users(id) on delete cascade,
  role       text not null check (role in ('client','fundi','admin')),
  full_name  text not null,
  area       text,
  avatar_path text,
  created_at timestamptz not null default now()
);

-- private: phone and M-Pesa number (never shown to other users)
create table public.user_private (
  id           uuid primary key references public.profiles(id) on delete cascade,
  phone        text,
  mpesa_number text
);

create table public.fundi_profiles (
  id               uuid primary key references public.profiles(id) on delete cascade,
  bio              text,
  specialities     text[] not null default '{}',
  years_experience int not null default 0,
  status           text not null default 'pending' check (status in ('pending','verified','rejected')),
  id_checked       boolean not null default false,
  work_reviewed    boolean not null default false,
  created_at       timestamptz not null default now()
);

create table public.fundi_photos (
  id         uuid primary key default gen_random_uuid(),
  fundi_id   uuid not null references public.fundi_profiles(id) on delete cascade,
  path       text not null,           -- file path inside the 'portfolio' bucket
  caption    text,
  category   text,
  created_at timestamptz not null default now()
);

-- ---------- jobs ----------
create table public.projects (
  id         uuid primary key default gen_random_uuid(),
  client_id  uuid not null references public.profiles(id),
  fundi_id   uuid references public.profiles(id),
  title      text not null check (length(title) between 3 and 140),
  category   text not null,
  area       text not null,
  budget     int  not null check (budget >= 1000),
  deadline   date,
  details    text,
  status     text not null default 'open' check (status in ('open','hired','completed','cancelled')),
  created_at timestamptz not null default now()
);

create table public.bids (
  id         uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  fundi_id   uuid not null references public.profiles(id),
  price      int  not null check (price >= 1000),
  message    text,
  status     text not null default 'pending' check (status in ('pending','accepted','rejected')),
  created_at timestamptz not null default now(),
  unique (project_id, fundi_id)
);

create table public.milestones (
  id         uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  idx        int  not null,
  label      text not null,
  pct        int  not null,
  amount     int  not null,
  status     text not null default 'unpaid'
             check (status in ('unpaid','secured','working','delivered','disputed','released','refunded')),
  updated_at timestamptz not null default now(),
  unique (project_id, idx)
);

create table public.progress_photos (
  id           uuid primary key default gen_random_uuid(),
  project_id   uuid not null references public.projects(id) on delete cascade,
  milestone_id uuid not null references public.milestones(id) on delete cascade,
  path         text not null,         -- file path inside the 'progress' bucket
  uploaded_by  uuid not null references public.profiles(id),
  created_at   timestamptz not null default now()
);

create table public.messages (
  id           uuid primary key default gen_random_uuid(),
  sender_id    uuid not null references public.profiles(id),
  recipient_id uuid not null references public.profiles(id),
  project_id   uuid references public.projects(id) on delete set null,
  body         text not null check (length(body) between 1 and 2000),
  created_at   timestamptz not null default now(),
  check (sender_id <> recipient_id)
);
create index messages_pair_idx on public.messages (sender_id, recipient_id, created_at);

create table public.disputes (
  id           uuid primary key default gen_random_uuid(),
  project_id   uuid not null references public.projects(id) on delete cascade,
  milestone_id uuid not null references public.milestones(id) on delete cascade,
  raised_by    uuid not null references public.profiles(id),
  reason       text,
  status       text not null default 'open' check (status in ('open','resolved')),
  decision     text check (decision in ('release','refund')),
  resolved_by  uuid references public.profiles(id),
  created_at   timestamptz not null default now(),
  resolved_at  timestamptz
);

create table public.reviews (
  id         uuid primary key default gen_random_uuid(),
  project_id uuid not null unique references public.projects(id) on delete cascade,
  client_id  uuid not null references public.profiles(id),
  fundi_id   uuid not null references public.profiles(id),
  rating     int  not null check (rating between 1 and 5),
  body       text,
  created_at timestamptz not null default now()
);

-- money record: what is held, what is owed to fundis, our fee
create table public.ledger (
  id            uuid primary key default gen_random_uuid(),
  milestone_id  uuid not null references public.milestones(id),
  project_id    uuid not null references public.projects(id),
  fundi_id      uuid references public.profiles(id),
  type          text not null check (type in ('secured_in','release_out','refund_out')),
  gross         int not null,
  fee           int not null default 0,
  net           int not null,
  payout_status text not null default 'pending' check (payout_status in ('pending','paid','n/a')),
  created_at    timestamptz not null default now()
);

-- one-time QR + PIN physical visit verification
create table public.visit_passes (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  client_id uuid not null references public.profiles(id),
  fundi_id uuid not null references public.profiles(id),
  qr_token_hash text not null unique,
  pin_hash text,
  status text not null default 'issued' check (status in ('issued','scanned','verified','expired','locked','cancelled')),
  expires_at timestamptz not null,
  pin_expires_at timestamptz,
  attempts smallint not null default 0 check (attempts between 0 and 5),
  qr_scanned_at timestamptz,
  verified_at timestamptz,
  created_at timestamptz not null default now()
);
create index visit_passes_project_created_idx on public.visit_passes(project_id, created_at desc);

create table public.visit_checkins (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  client_id uuid not null references public.profiles(id),
  fundi_id uuid not null references public.profiles(id),
  visit_pass_id uuid not null unique references public.visit_passes(id),
  checked_in_at timestamptz not null default now(),
  used_for_milestone_id uuid references public.milestones(id),
  used_at timestamptz
);
create index visit_checkins_project_time_idx on public.visit_checkins(project_id, checked_in_at desc);
create index visit_checkins_unused_recent_idx on public.visit_checkins(project_id, fundi_id, checked_in_at desc) where used_at is null;

create view public.fundi_ratings with (security_invoker = true) as
  select fundi_id, round(avg(rating)::numeric, 1) as avg_rating, count(*)::int as review_count
  from public.reviews group by fundi_id;

-- ---------- helpers ----------
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;

-- new sign-up: build profile (+ private details, + fundi profile) from sign-up data
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_role text; v_meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
begin
  v_role := case when v_meta->>'role' = 'fundi' then 'fundi' else 'client' end;  -- nobody can sign up as admin
  insert into public.profiles(id, role, full_name, area)
    values (new.id, v_role, coalesce(nullif(v_meta->>'full_name',''), 'New user'), v_meta->>'area');
  insert into public.user_private(id, phone, mpesa_number)
    values (new.id, v_meta->>'phone', v_meta->>'mpesa_number');
  if v_role = 'fundi' then
    insert into public.fundi_profiles(id, bio, specialities, years_experience)
      values (new.id,
              v_meta->>'bio',
              array(select jsonb_array_elements_text(coalesce(v_meta->'specialities', '[]'::jsonb))),
              coalesce((v_meta->>'years_experience')::int, 0));
  end if;
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- hide phone numbers in chat so deals stay inside the app
create or replace function public.mask_contacts() returns trigger
language plpgsql set search_path = public as $function$
begin
  new.body := regexp_replace(new.body,
    '(\+?254|0)[ .-]?[17]([ .-]?[0-9]){8}',
    '[number hidden: keep chats and payments in the app]', 'g');
  return new;
end $function$;

create trigger messages_mask_contacts
  before insert on public.messages
  for each row execute function public.mask_contacts();

-- split a job price into 30% / 40% / 30%
create or replace function public._make_milestones(p_project uuid, p_total int) returns void
language plpgsql security definer set search_path = public as $$
declare a1 int := round(p_total * 0.30); a2 int := round(p_total * 0.40);
begin
  insert into public.milestones(project_id, idx, label, pct, amount) values
    (p_project, 0, 'Deposit (start)', 30, a1),
    (p_project, 1, 'Production',      40, a2),
    (p_project, 2, 'Delivery',        30, p_total - a1 - a2);
end $$;

-- ---------- row level security ----------
alter table public.app_settings    enable row level security;
alter table public.profiles        enable row level security;
alter table public.user_private    enable row level security;
alter table public.fundi_profiles  enable row level security;
alter table public.fundi_photos    enable row level security;
alter table public.projects        enable row level security;
alter table public.bids            enable row level security;
alter table public.milestones      enable row level security;
alter table public.progress_photos enable row level security;
alter table public.messages        enable row level security;
alter table public.disputes        enable row level security;
alter table public.reviews         enable row level security;
alter table public.ledger          enable row level security;
alter table public.visit_passes    enable row level security;
alter table public.visit_checkins  enable row level security;

create policy settings_read on public.app_settings for select using (true);

create policy profiles_read on public.profiles for select using (
  role = 'fundi' or id = auth.uid() or public.is_admin()
  or exists (select 1 from public.projects p
             where p.client_id = profiles.id
               and (p.fundi_id = auth.uid()
                    or (p.status = 'open' and exists (select 1 from public.fundi_profiles f where f.id = auth.uid()))))
  or exists (select 1 from public.projects p where p.fundi_id = profiles.id and p.client_id = auth.uid())
);
create policy profiles_update on public.profiles for update using (id = auth.uid());
revoke update on public.profiles from authenticated;
grant  update (full_name, area, avatar_path) on public.profiles to authenticated;

create policy private_read   on public.user_private for select using (id = auth.uid() or public.is_admin());
create policy private_update on public.user_private for update using (id = auth.uid());
revoke update on public.user_private from authenticated;
grant  update (phone, mpesa_number) on public.user_private to authenticated;

create policy fundi_read on public.fundi_profiles for select using (
  status in ('pending','verified') or id = auth.uid() or public.is_admin());
create policy fundi_update on public.fundi_profiles for update using (id = auth.uid());
revoke update on public.fundi_profiles from authenticated;
grant  update (bio, specialities, years_experience) on public.fundi_profiles to authenticated;

create policy photos_read   on public.fundi_photos for select using (true);
create policy photos_insert on public.fundi_photos for insert with check (fundi_id = auth.uid());
create policy photos_delete on public.fundi_photos for delete using (fundi_id = auth.uid());

create policy projects_read on public.projects for select using (
  client_id = auth.uid() or fundi_id = auth.uid() or public.is_admin()
  or (status = 'open' and exists (select 1 from public.fundi_profiles f where f.id = auth.uid())));

create policy bids_read on public.bids for select using (
  fundi_id = auth.uid() or public.is_admin()
  or exists (select 1 from public.projects p where p.id = bids.project_id and p.client_id = auth.uid()));

create policy milestones_read on public.milestones for select using (
  exists (select 1 from public.projects p where p.id = milestones.project_id
          and (p.client_id = auth.uid() or p.fundi_id = auth.uid() or public.is_admin())));

create policy pphotos_read on public.progress_photos for select using (
  exists (select 1 from public.projects p where p.id = progress_photos.project_id
          and (p.client_id = auth.uid() or p.fundi_id = auth.uid() or public.is_admin())));
create policy pphotos_insert on public.progress_photos for insert with check (
  uploaded_by = auth.uid()
  and exists (select 1 from public.milestones m join public.projects p on p.id = m.project_id
              where m.id = progress_photos.milestone_id and p.id = progress_photos.project_id
                and p.fundi_id = auth.uid() and m.status = 'working'));

create policy messages_read   on public.messages for select using (
  sender_id = auth.uid() or recipient_id = auth.uid() or public.is_admin());
create policy messages_insert on public.messages for insert with check (sender_id = auth.uid());

create policy disputes_read on public.disputes for select using (
  public.is_admin() or exists (select 1 from public.projects p where p.id = disputes.project_id
                               and (p.client_id = auth.uid() or p.fundi_id = auth.uid())));

create policy reviews_read on public.reviews for select using (true);

create policy ledger_read on public.ledger for select using (
  public.is_admin() or fundi_id = auth.uid()
  or exists (select 1 from public.projects p where p.id = ledger.project_id and p.client_id = auth.uid()));

create policy visit_checkins_participants_read on public.visit_checkins for select to authenticated
using (client_id = auth.uid() or fundi_id = auth.uid() or public.is_admin());

-- (no insert/update policies on projects, bids, milestones, disputes, reviews, ledger:
--  they change ONLY through the functions below)

-- ---------- the safe steps (the only way money state can change) ----------
create or replace function public.fn_create_project(
  p_title text, p_category text, p_area text, p_budget int, p_deadline date, p_details text,
  p_fundi_id uuid default null) returns uuid
language plpgsql security definer set search_path = public as $function$
declare v_id uuid;
begin
  if not exists (select 1 from profiles where id = auth.uid() and role = 'client' and avatar_path is not null) then
    raise exception 'Clients must complete their profile photograph before posting a project';
  end if;
  if p_fundi_id is not null and not exists (
    select 1 from fundi_profiles f join profiles pr on pr.id = f.id
    where f.id = p_fundi_id and f.status = 'verified' and pr.avatar_path is not null
      and exists (select 1 from fundi_photos ph where ph.fundi_id = f.id)
  ) then raise exception 'Only fully verified fundis can be hired'; end if;
  insert into projects(client_id, fundi_id, title, category, area, budget, deadline, details, status)
  values (auth.uid(), p_fundi_id, p_title, p_category, p_area, p_budget, p_deadline, p_details,
          case when p_fundi_id is null then 'open' else 'hired' end)
  returning id into v_id;
  if p_fundi_id is not null then perform _make_milestones(v_id, p_budget); end if;
  return v_id;
end $function$;

create or replace function public.fn_submit_bid(p_project uuid, p_price int, p_message text) returns uuid
language plpgsql security definer set search_path = public as $function$
declare v_id uuid;
begin
  if not exists (
    select 1 from fundi_profiles f join profiles p on p.id = f.id
    where f.id = auth.uid() and f.status = 'verified' and p.avatar_path is not null
      and exists (select 1 from fundi_photos ph where ph.fundi_id = f.id)
  ) then raise exception 'Only fully verified fundis with a profile photo and work portfolio can send quotes'; end if;
  if not exists (select 1 from projects where id = p_project and status = 'open') then
    raise exception 'This project is not open';
  end if;
  insert into bids(project_id, fundi_id, price, message) values (p_project, auth.uid(), p_price, p_message)
  on conflict (project_id, fundi_id) do update set price = excluded.price, message = excluded.message
  returning id into v_id;
  return v_id;
end $function$;

create or replace function public.fn_accept_bid(p_bid uuid) returns void
language plpgsql security definer set search_path = public as $function$
declare b bids%rowtype; p projects%rowtype;
begin
  select * into b from bids where id = p_bid;
  if not found then raise exception 'Quote not found'; end if;
  select * into p from projects where id = b.project_id;
  if p.client_id <> auth.uid() then raise exception 'Not your project'; end if;
  if p.status <> 'open' then raise exception 'Project is no longer open'; end if;
  if not exists (
    select 1 from fundi_profiles f join profiles pr on pr.id = f.id
    where f.id = b.fundi_id and f.status = 'verified' and pr.avatar_path is not null
      and exists (select 1 from fundi_photos ph where ph.fundi_id = f.id)
  ) then raise exception 'This fundi is no longer verified'; end if;
  update projects set fundi_id = b.fundi_id, budget = b.price, status = 'hired' where id = p.id;
  perform _make_milestones(p.id, b.price);
  update bids set status = 'accepted' where id = b.id;
  update bids set status = 'rejected' where project_id = p.id and id <> b.id;
end $function$;

create or replace function public.fn_cancel_project(p_project uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from projects where id = p_project and client_id = auth.uid()
                 and status in ('open','hired')) then raise exception 'Cannot cancel this project'; end if;
  if exists (select 1 from milestones where project_id = p_project and status <> 'unpaid') then
    raise exception 'Money is already involved. Please raise a dispute instead.';
  end if;
  update projects set status = 'cancelled' where id = p_project;
end $$;

-- DEMO payment: only works while app_settings.demo_payments = 'true'.
-- Real payments: a server function (edge function) will mark the milestone 'secured' after M-Pesa confirms.
create or replace function public.fn_demo_pay(p_milestone uuid) returns void
language plpgsql security definer set search_path = public as $$
declare m milestones%rowtype; p projects%rowtype;
begin
  if (select value from app_settings where key = 'demo_payments') <> 'true' then
    raise exception 'Demo payments are switched off';
  end if;
  select * into m from milestones where id = p_milestone;
  select * into p from projects where id = m.project_id;
  if p.client_id <> auth.uid() then raise exception 'Not your project'; end if;
  if m.status <> 'unpaid' then raise exception 'Already paid'; end if;
  if exists (select 1 from milestones x where x.project_id = m.project_id and x.idx < m.idx and x.status <> 'released') then
    raise exception 'Finish the earlier milestone first';
  end if;
  update milestones set status = 'secured', updated_at = now() where id = m.id;
  insert into ledger(milestone_id, project_id, fundi_id, type, gross, fee, net, payout_status)
    values (m.id, m.project_id, p.fundi_id, 'secured_in', m.amount, 0, m.amount, 'n/a');
end $$;

create or replace function public.fn_start_work(p_milestone uuid) returns void
language plpgsql security definer set search_path = public as $function$
declare m milestones%rowtype; v_checkin uuid;
begin
  select * into m from milestones where id = p_milestone;
  if not found or not exists (select 1 from projects where id = m.project_id and fundi_id = auth.uid()) then
    raise exception 'Not your job';
  end if;
  if m.status <> 'secured' then raise exception 'Money must be secured first'; end if;
  if not exists (select 1 from fundi_profiles f join profiles p on p.id = f.id
    where f.id = auth.uid() and f.status = 'verified' and p.avatar_path is not null) then
    raise exception 'Only a currently verified fundi can start this work';
  end if;
  select id into v_checkin from visit_checkins
  where project_id = m.project_id and fundi_id = auth.uid()
    and used_at is null and checked_in_at >= now() - interval '15 minutes'
  order by checked_in_at desc limit 1 for update;
  if not found then raise exception 'Complete the QR scan and client PIN confirmation within 15 minutes before starting work'; end if;
  update visit_checkins set used_for_milestone_id = m.id, used_at = now() where id = v_checkin;
  update milestones set status = 'working', updated_at = now() where id = m.id;
end $function$;

create or replace function public.fn_issue_visit_pass(p_project uuid) returns jsonb
language plpgsql security definer set search_path = public as $function$
declare v_project projects%rowtype; v_token text; v_id uuid; v_expires timestamptz := now() + interval '10 minutes';
begin
  select * into v_project from projects where id = p_project for update;
  if not found or v_project.fundi_id <> auth.uid() or v_project.status <> 'hired' then
    raise exception 'Only the assigned fundi can create a visit pass for an active job';
  end if;
  if not exists (select 1 from fundi_profiles f join profiles p on p.id=f.id
    where f.id=auth.uid() and f.status='verified' and p.avatar_path is not null) then
    raise exception 'A verified fundi profile is required';
  end if;
  update visit_passes set status='cancelled' where project_id=p_project and status in ('issued','scanned');
  v_token := encode(gen_random_bytes(32),'hex');
  insert into visit_passes(project_id,client_id,fundi_id,qr_token_hash,expires_at)
  values(p_project,v_project.client_id,auth.uid(),encode(digest(v_token,'sha256'),'hex'),v_expires)
  returning id into v_id;
  return jsonb_build_object('token',v_token,'expires_at',v_expires,'pass_id',v_id);
end $function$;

create or replace function public.fn_scan_visit_qr(p_project uuid,p_token text) returns jsonb
language plpgsql security definer set search_path = public as $function$
declare
  v_pass visit_passes%rowtype;
  v_pin text;
  v_bytes bytea;
  v_number bigint;
  v_pin_expires timestamptz := now()+interval '5 minutes';
  v_fundi_name text;
  v_avatar_path text;
begin
  if not exists(select 1 from projects where id=p_project and client_id=auth.uid() and status='hired') then
    raise exception 'Only the client assigned to this active job can scan the pass';
  end if;
  if length(coalesce(p_token,'')) <> 64 then raise exception 'Invalid QR code'; end if;
  select * into v_pass from visit_passes
    where project_id=p_project and qr_token_hash=encode(digest(p_token,'sha256'),'hex') for update;
  if not found or v_pass.status <> 'issued' then raise exception 'This QR pass is invalid or has already been used'; end if;
  if v_pass.expires_at <= now() then raise exception 'This QR pass has expired. Ask the fundi to generate a new one'; end if;
  select p.full_name,p.avatar_path into v_fundi_name,v_avatar_path
  from profiles p join fundi_profiles f on f.id=p.id
  where p.id=v_pass.fundi_id and f.status='verified' and p.avatar_path is not null;
  if not found then raise exception 'The fundi is no longer verified. Do not continue this visit'; end if;
  v_bytes := gen_random_bytes(4);
  v_number := get_byte(v_bytes,0)::bigint*16777216 + get_byte(v_bytes,1)::bigint*65536
            + get_byte(v_bytes,2)::bigint*256 + get_byte(v_bytes,3)::bigint;
  v_pin := lpad((v_number % 1000000)::text,6,'0');
  update visit_passes set pin_hash=encode(digest(v_pin,'sha256'),'hex'),status='scanned',
    qr_scanned_at=now(),pin_expires_at=v_pin_expires,attempts=0 where id=v_pass.id;
  return jsonb_build_object('pin',v_pin,'expires_at',v_pin_expires,'fundi_name',v_fundi_name,'avatar_path',v_avatar_path);
end $function$;

create or replace function public.fn_confirm_visit_pin(p_project uuid,p_pin text) returns jsonb
language plpgsql security definer set search_path = public as $function$
declare v_pass visit_passes%rowtype; v_checkin uuid; v_attempts smallint;
begin
  if not exists (select 1 from fundi_profiles f join profiles p on p.id=f.id
    where f.id=auth.uid() and f.status='verified' and p.avatar_path is not null) then
    raise exception 'Only a currently verified fundi can confirm a visit';
  end if;
  if length(coalesce(p_pin,'')) <> 6 or p_pin !~ '^[0-9]{6}$' then
    return jsonb_build_object('ok',false,'attempts_left',5,'message','Enter the six-digit PIN');
  end if;
  select * into v_pass from visit_passes where project_id=p_project and fundi_id=auth.uid()
    and status='scanned' order by created_at desc limit 1 for update;
  if not found then return jsonb_build_object('ok',false,'attempts_left',0,'message','No scanned QR pass is waiting for confirmation'); end if;
  if v_pass.pin_expires_at is null or v_pass.pin_expires_at <= now() then
    update visit_passes set status='expired' where id=v_pass.id;
    return jsonb_build_object('ok',false,'attempts_left',0,'message','PIN expired. Ask the client to scan a new QR pass');
  end if;
  if v_pass.attempts >= 5 then
    update visit_passes set status='locked' where id=v_pass.id;
    return jsonb_build_object('ok',false,'attempts_left',0,'message','Too many incorrect attempts. Generate a new QR pass');
  end if;
  if v_pass.pin_hash <> encode(digest(p_pin,'sha256'),'hex') then
    v_attempts := v_pass.attempts+1;
    update visit_passes set attempts=v_attempts,status=case when v_attempts>=5 then 'locked' else 'scanned' end where id=v_pass.id;
    return jsonb_build_object('ok',false,'attempts_left',greatest(0,5-v_attempts),
      'message',case when v_attempts>=5 then 'Too many incorrect attempts. Generate a new QR pass' else 'Incorrect PIN. Try again' end);
  end if;
  if not exists(select 1 from projects where id=p_project and fundi_id=auth.uid()
    and client_id=v_pass.client_id and status='hired') then raise exception 'This job is no longer assigned to you'; end if;
  update visit_passes set status='verified',verified_at=now() where id=v_pass.id;
  insert into visit_checkins(project_id,client_id,fundi_id,visit_pass_id)
    values(p_project,v_pass.client_id,auth.uid(),v_pass.id) returning id into v_checkin;
  return jsonb_build_object('ok',true,'checkin_id',v_checkin,'checked_in_at',now());
end $function$;

create or replace function public.fn_deliver(p_milestone uuid) returns void
language plpgsql security definer set search_path = public as $$
declare m milestones%rowtype;
begin
  select * into m from milestones where id = p_milestone;
  if not exists (select 1 from projects where id = m.project_id and fundi_id = auth.uid()) then
    raise exception 'Not your job'; end if;
  if m.status <> 'working' then raise exception 'Work has not started'; end if;
  if not exists (select 1 from progress_photos where milestone_id = m.id) then
    raise exception 'Add at least one progress photo first';
  end if;
  update milestones set status = 'delivered', updated_at = now() where id = m.id;
end $$;

create or replace function public._release(p_milestone uuid) returns void
language plpgsql security definer set search_path = public as $$
declare m milestones%rowtype; p projects%rowtype; v_fee int;
begin
  select * into m from milestones where id = p_milestone;
  select * into p from projects where id = m.project_id;
  v_fee := round(m.amount * (select value::numeric from app_settings where key = 'fee_percent') / 100);
  update milestones set status = 'released', updated_at = now() where id = m.id;
  insert into ledger(milestone_id, project_id, fundi_id, type, gross, fee, net)
    values (m.id, m.project_id, p.fundi_id, 'release_out', m.amount, v_fee, m.amount - v_fee);
  if not exists (select 1 from milestones where project_id = p.id and status <> 'released') then
    update projects set status = 'completed' where id = p.id;
  end if;
end $$;

create or replace function public.fn_approve(p_milestone uuid) returns void
language plpgsql security definer set search_path = public as $$
declare m milestones%rowtype;
begin
  select * into m from milestones where id = p_milestone;
  if not exists (select 1 from projects where id = m.project_id and client_id = auth.uid()) then
    raise exception 'Not your project'; end if;
  if m.status <> 'delivered' then raise exception 'Nothing to approve yet'; end if;
  perform _release(m.id);
end $$;

create or replace function public.fn_raise_dispute(p_milestone uuid, p_reason text) returns uuid
language plpgsql security definer set search_path = public as $$
declare m milestones%rowtype; v_id uuid;
begin
  select * into m from milestones where id = p_milestone;
  if not exists (select 1 from projects where id = m.project_id and client_id = auth.uid()) then
    raise exception 'Not your project'; end if;
  if m.status <> 'delivered' then raise exception 'You can only dispute delivered work'; end if;
  update milestones set status = 'disputed', updated_at = now() where id = m.id;
  insert into disputes(project_id, milestone_id, raised_by, reason)
    values (m.project_id, m.id, auth.uid(), p_reason) returning id into v_id;
  return v_id;
end $$;

create or replace function public.fn_resolve_dispute(p_dispute uuid, p_decision text) returns void
language plpgsql security definer set search_path = public as $$
declare d disputes%rowtype; m milestones%rowtype; p projects%rowtype;
begin
  if not public.is_admin() then raise exception 'Admins only'; end if;
  if p_decision not in ('release','refund') then raise exception 'Decision must be release or refund'; end if;
  select * into d from disputes where id = p_dispute and status = 'open';
  if not found then raise exception 'Dispute not found or already closed'; end if;
  select * into m from milestones where id = d.milestone_id;
  select * into p from projects where id = m.project_id;
  if p_decision = 'release' then
    perform _release(m.id);
  else
    update milestones set status = 'refunded', updated_at = now() where id = m.id;
    insert into ledger(milestone_id, project_id, fundi_id, type, gross, fee, net)
      values (m.id, m.project_id, p.fundi_id, 'refund_out', m.amount, 0, m.amount);
    update projects set status = 'cancelled' where id = p.id;
  end if;
  update disputes set status = 'resolved', decision = p_decision, resolved_by = auth.uid(), resolved_at = now()
    where id = d.id;
end $$;

create or replace function public.fn_submit_review(p_project uuid, p_rating int, p_body text) returns void
language plpgsql security definer set search_path = public as $$
declare p projects%rowtype;
begin
  select * into p from projects where id = p_project;
  if p.client_id <> auth.uid() then raise exception 'Not your project'; end if;
  if p.status <> 'completed' then raise exception 'You can review only after the project is completed'; end if;
  if exists (select 1 from reviews where project_id = p.id) then raise exception 'You already reviewed this project'; end if;
  insert into reviews(project_id, client_id, fundi_id, rating, body) values (p.id, auth.uid(), p.fundi_id, p_rating, p_body);
end $$;

create or replace function public.fn_set_fundi_status(p_fundi uuid, p_status text, p_id_checked boolean, p_work_reviewed boolean)
returns void language plpgsql security definer set search_path = public as $function$
begin
  if not public.is_admin() then raise exception 'Admins only'; end if;
  if p_status not in ('pending','verified','rejected') then raise exception 'Invalid fundi status'; end if;
  if p_status = 'verified' then
    if not coalesce(p_id_checked, false) or not coalesce(p_work_reviewed, false) then raise exception 'Identity and work checks must both be completed'; end if;
    if not exists (select 1 from profiles where id = p_fundi and avatar_path is not null) then raise exception 'A profile photograph is required before verification'; end if;
    if not exists (select 1 from fundi_photos where fundi_id = p_fundi) then raise exception 'At least one work photograph is required before verification'; end if;
  end if;
  update fundi_profiles set status = p_status, id_checked = coalesce(p_id_checked,false), work_reviewed = coalesce(p_work_reviewed,false) where id = p_fundi;
  if not found then raise exception 'Fundi profile not found'; end if;
end $function$;

-- admin: release money when the client stayed silent for 3 days after delivery
create or replace function public.fn_admin_release(p_milestone uuid) returns void
language plpgsql security definer set search_path = public as $$
declare m milestones%rowtype;
begin
  if not public.is_admin() then raise exception 'Admins only'; end if;
  select * into m from milestones where id = p_milestone;
  if not found or m.status <> 'delivered' then raise exception 'This milestone is not waiting for approval'; end if;
  if m.updated_at > now() - interval '3 days' then raise exception 'The client still has time to respond (3 days)'; end if;
  perform _release(m.id);
end $$;

-- admin: record that a payout was sent to the fundi's M-Pesa
create or replace function public.fn_mark_paid(p_ledger uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Admins only'; end if;
  update ledger set payout_status = 'paid' where id = p_ledger and type = 'release_out' and payout_status = 'pending';
  if not found then raise exception 'Nothing to mark as paid'; end if;
end $$;

-- only signed-in users can run the functions (is_admin is also needed by the public listing rules)
revoke execute on all functions in schema public from public, anon;
grant  execute on all functions in schema public to authenticated;
grant  execute on function public.is_admin() to anon;

-- SECURITY: internal helpers must never be callable from the app, only from the safe functions above.
revoke execute on function public._release(uuid), public._make_milestones(uuid, int),
                           public.handle_new_user(), public.mask_contacts()
  from public, anon, authenticated;

-- ---------- photo storage ----------
insert into storage.buckets (id, name, public) values
  ('avatars',   'avatars',   true),     -- profile photos: public
  ('portfolio', 'portfolio', true),    -- fundi work photos: public
  ('progress',  'progress',  false)    -- project progress photos: only the client, the fundi and admin
on conflict (id) do nothing;

create policy avatars_public_read on storage.objects for select using (bucket_id = 'avatars');
create policy avatars_owner_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy avatars_owner_update on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy avatars_owner_delete on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

create policy portfolio_read   on storage.objects for select using (bucket_id = 'portfolio');
create policy portfolio_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'portfolio' and (storage.foldername(name))[1] = auth.uid()::text);
create policy portfolio_delete on storage.objects for delete to authenticated
  using (bucket_id = 'portfolio' and (storage.foldername(name))[1] = auth.uid()::text);

create policy progress_read on storage.objects for select to authenticated using (
  bucket_id = 'progress' and exists (
    select 1 from public.projects p
    where p.id::text = (storage.foldername(name))[1]
      and (p.client_id = auth.uid() or p.fundi_id = auth.uid() or public.is_admin())));
create policy progress_insert on storage.objects for insert to authenticated with check (
  bucket_id = 'progress' and exists (
    select 1 from public.projects p
    where p.id::text = (storage.foldername(name))[1] and p.fundi_id = auth.uid()));

-- ---------- live chat ----------
alter publication supabase_realtime add table public.messages;


-- ---------- Supabase Data API permissions ----------
-- New Supabase projects may not expose public tables automatically.
-- Grants control API access; RLS policies above still control which rows users see.
revoke all privileges on all tables in schema public from anon, authenticated, public;
grant usage on schema public to anon, authenticated;
grant select on public.app_settings, public.profiles, public.fundi_profiles,
  public.fundi_photos, public.fundi_ratings, public.reviews to anon;
grant select on all tables in schema public to authenticated;
revoke all on public.visit_passes from anon, authenticated;
grant select on public.visit_checkins to authenticated;
grant insert on public.messages, public.fundi_photos, public.progress_photos to authenticated;
grant delete on public.fundi_photos to authenticated;

-- Only allow users to edit their own permitted profile fields (RLS enforces ownership).
grant update (full_name, area) on public.profiles to authenticated;
grant update (phone, mpesa_number) on public.user_private to authenticated;
grant update (bio, specialities, years_experience) on public.fundi_profiles to authenticated;

-- Supabase's automatic RLS event-trigger helper is not an app RPC.
revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
 then
    return jsonb_build_object('ok',false,'attempts_left',5,'message','Enter the six-digit PIN');
  end if;
  select * into v_pass from visit_passes where project_id=p_project and fundi_id=auth.uid()
    and status='scanned' order by created_at desc limit 1 for update;
  if not found then return jsonb_build_object('ok',false,'attempts_left',0,'message','No scanned QR pass is waiting for confirmation'); end if;
  if v_pass.pin_expires_at is null or v_pass.pin_expires_at <= now() then
    update visit_passes set status='expired' where id=v_pass.id;
    return jsonb_build_object('ok',false,'attempts_left',0,'message','PIN expired. Ask the client to scan a new QR pass');
  end if;
  if v_pass.attempts >= 5 then
    update visit_passes set status='locked' where id=v_pass.id;
    return jsonb_build_object('ok',false,'attempts_left',0,'message','Too many incorrect attempts. Generate a new QR pass');
  end if;
  if v_pass.pin_hash <> encode(digest(p_pin,'sha256'),'hex') then
    v_attempts := v_pass.attempts+1;
    update visit_passes set attempts=v_attempts,status=case when v_attempts>=5 then 'locked' else 'scanned' end where id=v_pass.id;
    return jsonb_build_object('ok',false,'attempts_left',greatest(0,5-v_attempts),
      'message',case when v_attempts>=5 then 'Too many incorrect attempts. Generate a new QR pass' else 'Incorrect PIN. Try again' end);
  end if;
  if not exists(select 1 from projects where id=p_project and fundi_id=auth.uid()
    and client_id=v_pass.client_id and status='hired') then raise exception 'This job is no longer assigned to you'; end if;
  update visit_passes set status='verified',verified_at=now() where id=v_pass.id;
  insert into visit_checkins(project_id,client_id,fundi_id,visit_pass_id)
    values(p_project,v_pass.client_id,auth.uid(),v_pass.id) returning id into v_checkin;
  return jsonb_build_object('ok',true,'checkin_id',v_checkin,'checked_in_at',now());
end $function$;

create or replace function public.fn_deliver(p_milestone uuid) returns void
language plpgsql security definer set search_path = public as $$
declare m milestones%rowtype;
begin
  select * into m from milestones where id = p_milestone;
  if not exists (select 1 from projects where id = m.project_id and fundi_id = auth.uid()) then
    raise exception 'Not your job'; end if;
  if m.status <> 'working' then raise exception 'Work has not started'; end if;
  if not exists (select 1 from progress_photos where milestone_id = m.id) then
    raise exception 'Add at least one progress photo first';
  end if;
  update milestones set status = 'delivered', updated_at = now() where id = m.id;
end $$;

create or replace function public._release(p_milestone uuid) returns void
language plpgsql security definer set search_path = public as $$
declare m milestones%rowtype; p projects%rowtype; v_fee int;
begin
  select * into m from milestones where id = p_milestone;
  select * into p from projects where id = m.project_id;
  v_fee := round(m.amount * (select value::numeric from app_settings where key = 'fee_percent') / 100);
  update milestones set status = 'released', updated_at = now() where id = m.id;
  insert into ledger(milestone_id, project_id, fundi_id, type, gross, fee, net)
    values (m.id, m.project_id, p.fundi_id, 'release_out', m.amount, v_fee, m.amount - v_fee);
  if not exists (select 1 from milestones where project_id = p.id and status <> 'released') then
    update projects set status = 'completed' where id = p.id;
  end if;
end $$;

create or replace function public.fn_approve(p_milestone uuid) returns void
language plpgsql security definer set search_path = public as $$
declare m milestones%rowtype;
begin
  select * into m from milestones where id = p_milestone;
  if not exists (select 1 from projects where id = m.project_id and client_id = auth.uid()) then
    raise exception 'Not your project'; end if;
  if m.status <> 'delivered' then raise exception 'Nothing to approve yet'; end if;
  perform _release(m.id);
end $$;

create or replace function public.fn_raise_dispute(p_milestone uuid, p_reason text) returns uuid
language plpgsql security definer set search_path = public as $$
declare m milestones%rowtype; v_id uuid;
begin
  select * into m from milestones where id = p_milestone;
  if not exists (select 1 from projects where id = m.project_id and client_id = auth.uid()) then
    raise exception 'Not your project'; end if;
  if m.status <> 'delivered' then raise exception 'You can only dispute delivered work'; end if;
  update milestones set status = 'disputed', updated_at = now() where id = m.id;
  insert into disputes(project_id, milestone_id, raised_by, reason)
    values (m.project_id, m.id, auth.uid(), p_reason) returning id into v_id;
  return v_id;
end $$;

create or replace function public.fn_resolve_dispute(p_dispute uuid, p_decision text) returns void
language plpgsql security definer set search_path = public as $$
declare d disputes%rowtype; m milestones%rowtype; p projects%rowtype;
begin
  if not public.is_admin() then raise exception 'Admins only'; end if;
  if p_decision not in ('release','refund') then raise exception 'Decision must be release or refund'; end if;
  select * into d from disputes where id = p_dispute and status = 'open';
  if not found then raise exception 'Dispute not found or already closed'; end if;
  select * into m from milestones where id = d.milestone_id;
  select * into p from projects where id = m.project_id;
  if p_decision = 'release' then
    perform _release(m.id);
  else
    update milestones set status = 'refunded', updated_at = now() where id = m.id;
    insert into ledger(milestone_id, project_id, fundi_id, type, gross, fee, net)
      values (m.id, m.project_id, p.fundi_id, 'refund_out', m.amount, 0, m.amount);
    update projects set status = 'cancelled' where id = p.id;
  end if;
  update disputes set status = 'resolved', decision = p_decision, resolved_by = auth.uid(), resolved_at = now()
    where id = d.id;
end $$;

create or replace function public.fn_submit_review(p_project uuid, p_rating int, p_body text) returns void
language plpgsql security definer set search_path = public as $$
declare p projects%rowtype;
begin
  select * into p from projects where id = p_project;
  if p.client_id <> auth.uid() then raise exception 'Not your project'; end if;
  if p.status <> 'completed' then raise exception 'You can review only after the project is completed'; end if;
  if exists (select 1 from reviews where project_id = p.id) then raise exception 'You already reviewed this project'; end if;
  insert into reviews(project_id, client_id, fundi_id, rating, body) values (p.id, auth.uid(), p.fundi_id, p_rating, p_body);
end $$;

create or replace function public.fn_set_fundi_status(p_fundi uuid, p_status text, p_id_checked boolean, p_work_reviewed boolean)
returns void language plpgsql security definer set search_path = public as $function$
begin
  if not public.is_admin() then raise exception 'Admins only'; end if;
  if p_status not in ('pending','verified','rejected') then raise exception 'Invalid fundi status'; end if;
  if p_status = 'verified' then
    if not coalesce(p_id_checked, false) or not coalesce(p_work_reviewed, false) then raise exception 'Identity and work checks must both be completed'; end if;
    if not exists (select 1 from profiles where id = p_fundi and avatar_path is not null) then raise exception 'A profile photograph is required before verification'; end if;
    if not exists (select 1 from fundi_photos where fundi_id = p_fundi) then raise exception 'At least one work photograph is required before verification'; end if;
  end if;
  update fundi_profiles set status = p_status, id_checked = coalesce(p_id_checked,false), work_reviewed = coalesce(p_work_reviewed,false) where id = p_fundi;
  if not found then raise exception 'Fundi profile not found'; end if;
end $function$;

-- admin: release money when the client stayed silent for 3 days after delivery
create or replace function public.fn_admin_release(p_milestone uuid) returns void
language plpgsql security definer set search_path = public as $$
declare m milestones%rowtype;
begin
  if not public.is_admin() then raise exception 'Admins only'; end if;
  select * into m from milestones where id = p_milestone;
  if not found or m.status <> 'delivered' then raise exception 'This milestone is not waiting for approval'; end if;
  if m.updated_at > now() - interval '3 days' then raise exception 'The client still has time to respond (3 days)'; end if;
  perform _release(m.id);
end $$;

-- admin: record that a payout was sent to the fundi's M-Pesa
create or replace function public.fn_mark_paid(p_ledger uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Admins only'; end if;
  update ledger set payout_status = 'paid' where id = p_ledger and type = 'release_out' and payout_status = 'pending';
  if not found then raise exception 'Nothing to mark as paid'; end if;
end $$;

-- only signed-in users can run the functions (is_admin is also needed by the public listing rules)
revoke execute on all functions in schema public from public, anon;
grant  execute on all functions in schema public to authenticated;
grant  execute on function public.is_admin() to anon;

-- SECURITY: internal helpers must never be callable from the app, only from the safe functions above.
revoke execute on function public._release(uuid), public._make_milestones(uuid, int),
                           public.handle_new_user(), public.mask_contacts()
  from public, anon, authenticated;

-- ---------- photo storage ----------
insert into storage.buckets (id, name, public) values
  ('avatars',   'avatars',   true),     -- profile photos: public
  ('portfolio', 'portfolio', true),    -- fundi work photos: public
  ('progress',  'progress',  false)    -- project progress photos: only the client, the fundi and admin
on conflict (id) do nothing;

create policy avatars_public_read on storage.objects for select using (bucket_id = 'avatars');
create policy avatars_owner_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy avatars_owner_update on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy avatars_owner_delete on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

create policy portfolio_read   on storage.objects for select using (bucket_id = 'portfolio');
create policy portfolio_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'portfolio' and (storage.foldername(name))[1] = auth.uid()::text);
create policy portfolio_delete on storage.objects for delete to authenticated
  using (bucket_id = 'portfolio' and (storage.foldername(name))[1] = auth.uid()::text);

create policy progress_read on storage.objects for select to authenticated using (
  bucket_id = 'progress' and exists (
    select 1 from public.projects p
    where p.id::text = (storage.foldername(name))[1]
      and (p.client_id = auth.uid() or p.fundi_id = auth.uid() or public.is_admin())));
create policy progress_insert on storage.objects for insert to authenticated with check (
  bucket_id = 'progress' and exists (
    select 1 from public.projects p
    where p.id::text = (storage.foldername(name))[1] and p.fundi_id = auth.uid()));

-- ---------- live chat ----------
alter publication supabase_realtime add table public.messages;


-- ---------- Supabase Data API permissions ----------
-- New Supabase projects may not expose public tables automatically.
-- Grants control API access; RLS policies above still control which rows users see.
revoke all privileges on all tables in schema public from anon, authenticated, public;
grant usage on schema public to anon, authenticated;
grant select on public.app_settings, public.profiles, public.fundi_profiles,
  public.fundi_photos, public.fundi_ratings, public.reviews to anon;
grant select on all tables in schema public to authenticated;
grant insert on public.messages, public.fundi_photos, public.progress_photos to authenticated;
grant delete on public.fundi_photos to authenticated;

-- Only allow users to edit their own permitted profile fields (RLS enforces ownership).
grant update (full_name, area) on public.profiles to authenticated;
grant update (phone, mpesa_number) on public.user_private to authenticated;
grant update (bio, specialities, years_experience) on public.fundi_profiles to authenticated;

-- Supabase's automatic RLS event-trigger helper is not an app RPC.
revoke execute on function public.rls_auto_enable() from public, anon, authenticated;

 
-- ---------- large-project construction stage tracking (incremental migration) ----------
-- Payment milestones remain separate: construction stage updates never release funds.
alter table public.projects
  add column if not exists tracking_level text not null default 'standard'
  check (tracking_level in ('simple','standard','large'));

create table if not exists public.project_stages (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  idx integer not null,
  title text not null check (length(trim(title)) between 2 and 100),
  description text,
  status text not null default 'proposed' check (status in ('proposed','approved','in_progress','completed','rejected')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  started_at timestamptz,
  completed_at timestamptz,
  unique(project_id, idx)
);
create table if not exists public.stage_photos (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  stage_id uuid not null references public.project_stages(id) on delete cascade,
  path text not null,
  uploaded_by uuid not null references public.profiles(id),
  caption text,
  created_at timestamptz not null default now()
);
create table if not exists public.stage_activity (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  stage_id uuid not null references public.project_stages(id) on delete cascade,
  actor_id uuid not null references public.profiles(id),
  action text not null check (action in ('proposed','approved','rejected','started','completed','note')),
  note text,
  created_at timestamptz not null default now()
);
create index if not exists project_stages_project_idx on public.project_stages(project_id, idx);
create index if not exists stage_photos_stage_idx on public.stage_photos(stage_id, created_at);
create index if not exists stage_activity_project_idx on public.stage_activity(project_id, created_at);

alter table public.project_stages enable row level security;
alter table public.stage_photos enable row level security;
alter table public.stage_activity enable row level security;
drop policy if exists project_stages_read on public.project_stages;
create policy project_stages_read on public.project_stages for select to authenticated using (
  exists (select 1 from public.projects p where p.id=project_stages.project_id and
    (p.client_id=auth.uid() or p.fundi_id=auth.uid() or public.is_admin())));
drop policy if exists stage_photos_read on public.stage_photos;
create policy stage_photos_read on public.stage_photos for select to authenticated using (
  exists (select 1 from public.projects p where p.id=stage_photos.project_id and
    (p.client_id=auth.uid() or p.fundi_id=auth.uid() or public.is_admin())));
drop policy if exists stage_photos_insert on public.stage_photos;
create policy stage_photos_insert on public.stage_photos for insert to authenticated with check (
  uploaded_by=auth.uid() and exists (
    select 1 from public.project_stages s join public.projects p on p.id=s.project_id
    where s.id=stage_photos.stage_id and s.project_id=stage_photos.project_id
      and s.status='in_progress' and p.fundi_id=auth.uid() and p.tracking_level='large'));
drop policy if exists stage_activity_read on public.stage_activity;
create policy stage_activity_read on public.stage_activity for select to authenticated using (
  exists (select 1 from public.projects p where p.id=stage_activity.project_id and
    (p.client_id=auth.uid() or p.fundi_id=auth.uid() or public.is_admin())));
grant select on public.project_stages, public.stage_photos, public.stage_activity to authenticated;
grant insert on public.stage_photos to authenticated;

create or replace function public.fn_set_project_tracking_level(p_project uuid,p_level text)
returns void language plpgsql security definer set search_path=public as $$
declare p public.projects%rowtype;
begin
  if p_level not in ('simple','standard','large') then raise exception 'Invalid tracking level'; end if;
  select * into p from public.projects where id=p_project for update;
  if not found or p.client_id<>auth.uid() then raise exception 'Not your project'; end if;
  if p.status not in ('open','hired') then raise exception 'Tracking level can no longer be changed'; end if;
  if exists(select 1 from public.milestones m where m.project_id=p_project and m.status<>'unpaid')
    or exists(select 1 from public.project_stages s where s.project_id=p_project) then
    raise exception 'Tracking level is locked after work has started or stages have been proposed';
  end if;
  update public.projects set tracking_level=p_level where id=p_project;
end $$;

create or replace function public.fn_add_project_stage(p_project uuid,p_title text,p_description text default null)
returns uuid language plpgsql security definer set search_path=public as $$
declare p public.projects%rowtype; v_id uuid; v_idx integer;
begin
  select * into p from public.projects where id=p_project for update;
  if not found or p.fundi_id<>auth.uid() or p.status<>'hired' then raise exception 'Only the assigned fundi can propose stages'; end if;
  if p.tracking_level<>'large' then raise exception 'Detailed stages are only enabled for large projects'; end if;
  if exists(select 1 from public.project_stages where project_id=p_project and status in ('in_progress','completed')) then
    raise exception 'The stage plan is locked after work starts. Agree any major changes with the client first';
  end if;
  if (select count(*) from public.project_stages where project_id=p_project and status<>'rejected')>=20 then
    raise exception 'A project can have at most 20 active stages';
  end if;
  if length(trim(coalesce(p_title,'')))<2 or length(trim(p_title))>100 then raise exception 'Stage title must be 2 to 100 characters'; end if;
  select coalesce(max(idx),-1)+1 into v_idx from public.project_stages where project_id=p_project;
  insert into public.project_stages(project_id,idx,title,description,status)
    values(p_project,v_idx,trim(p_title),nullif(trim(coalesce(p_description,'')),''),'proposed') returning id into v_id;
  insert into public.stage_activity(project_id,stage_id,actor_id,action) values(p_project,v_id,auth.uid(),'proposed');
  return v_id;
end $$;

create or replace function public.fn_review_project_stage(p_stage uuid,p_approve boolean,p_note text default null)
returns void language plpgsql security definer set search_path=public as $$
declare s public.project_stages%rowtype; p public.projects%rowtype;
begin
  select * into s from public.project_stages where id=p_stage for update;
  if not found then raise exception 'Stage not found'; end if;
  select * into p from public.projects where id=s.project_id;
  if p.client_id<>auth.uid() then raise exception 'Only the client can review the proposed stage'; end if;
  if s.status<>'proposed' then raise exception 'This stage is no longer awaiting review'; end if;
  update public.project_stages set status=case when p_approve then 'approved' else 'rejected' end,updated_at=now() where id=s.id;
  insert into public.stage_activity(project_id,stage_id,actor_id,action,note)
    values(s.project_id,s.id,auth.uid(),case when p_approve then 'approved' else 'rejected' end,nullif(trim(coalesce(p_note,'')),''));
end $$;

create or replace function public.fn_delete_rejected_project_stage(p_stage uuid)
returns void language plpgsql security definer set search_path=public as $$
declare s public.project_stages%rowtype; p public.projects%rowtype;
begin
  select * into s from public.project_stages where id=p_stage for update;
  if not found then raise exception 'Stage not found'; end if;
  select * into p from public.projects where id=s.project_id;
  if p.fundi_id<>auth.uid() or s.status<>'rejected' then raise exception 'Only the assigned fundi can remove a rejected stage'; end if;
  delete from public.project_stages where id=s.id;
end $$;

create or replace function public.fn_update_project_stage(p_stage uuid,p_status text,p_note text default null)
returns void language plpgsql security definer set search_path=public as $$
declare s public.project_stages%rowtype; p public.projects%rowtype;
begin
  if p_status not in ('in_progress','completed') then raise exception 'Invalid stage update'; end if;
  select * into s from public.project_stages where id=p_stage for update;
  if not found then raise exception 'Stage not found'; end if;
  select * into p from public.projects where id=s.project_id for update;
  if p.fundi_id<>auth.uid() or p.tracking_level<>'large' then raise exception 'Only the assigned fundi can update this stage'; end if;
  if p_status='in_progress' then
    if s.status<>'approved' then raise exception 'The client must approve this stage before work starts'; end if;
    if exists(select 1 from public.project_stages x where x.project_id=s.project_id and x.idx<s.idx and x.status<>'completed') then
      raise exception 'Complete the previous stage first';
    end if;
    update public.project_stages set status='in_progress',started_at=now(),updated_at=now() where id=s.id;
    insert into public.stage_activity(project_id,stage_id,actor_id,action,note) values(s.project_id,s.id,auth.uid(),'started',nullif(trim(coalesce(p_note,'')),''));
  else
    if s.status<>'in_progress' then raise exception 'Only a stage in progress can be completed'; end if;
    if not exists(select 1 from public.stage_photos ph where ph.stage_id=s.id) then raise exception 'Upload at least one progress photo before completing this stage'; end if;
    update public.project_stages set status='completed',completed_at=now(),updated_at=now() where id=s.id;
    insert into public.stage_activity(project_id,stage_id,actor_id,action,note) values(s.project_id,s.id,auth.uid(),'completed',nullif(trim(coalesce(p_note,'')),''));
  end if;
end $$;

revoke execute on function public.fn_set_project_tracking_level(uuid,text),
  public.fn_add_project_stage(uuid,text,text),public.fn_review_project_stage(uuid,boolean,text),
  public.fn_delete_rejected_project_stage(uuid),public.fn_update_project_stage(uuid,text,text) from public,anon;
grant execute on function public.fn_set_project_tracking_level(uuid,text),
  public.fn_add_project_stage(uuid,text,text),public.fn_review_project_stage(uuid,boolean,text),
  public.fn_delete_rejected_project_stage(uuid),public.fn_update_project_stage(uuid,text,text) to authenticated;


-- Stage tracking policy/index hardening: avoid repeated auth lookups per row and index FKs.
drop policy if exists project_stages_read on public.project_stages;
create policy project_stages_read on public.project_stages for select to authenticated using (
  exists (select 1 from public.projects p where p.id=project_stages.project_id
    and (p.client_id=(select auth.uid()) or p.fundi_id=(select auth.uid()) or (select public.is_admin())))
);
drop policy if exists stage_photos_read on public.stage_photos;
create policy stage_photos_read on public.stage_photos for select to authenticated using (
  exists (select 1 from public.projects p where p.id=stage_photos.project_id
    and (p.client_id=(select auth.uid()) or p.fundi_id=(select auth.uid()) or (select public.is_admin())))
);
drop policy if exists stage_photos_insert on public.stage_photos;
create policy stage_photos_insert on public.stage_photos for insert to authenticated with check (
  uploaded_by=(select auth.uid()) and exists (
    select 1 from public.project_stages s join public.projects p on p.id=s.project_id
    where s.id=stage_photos.stage_id and s.project_id=stage_photos.project_id
      and s.status='in_progress' and p.fundi_id=(select auth.uid()) and p.tracking_level='large'));
drop policy if exists stage_activity_read on public.stage_activity;
create policy stage_activity_read on public.stage_activity for select to authenticated using (
  exists (select 1 from public.projects p where p.id=stage_activity.project_id
    and (p.client_id=(select auth.uid()) or p.fundi_id=(select auth.uid()) or (select public.is_admin())))
);
create index if not exists stage_photos_project_idx on public.stage_photos(project_id);
create index if not exists stage_photos_uploaded_by_idx on public.stage_photos(uploaded_by);
create index if not exists stage_activity_stage_idx on public.stage_activity(stage_id);
create index if not exists stage_activity_actor_idx on public.stage_activity(actor_id);


-- Require a secured, QR/PIN-verified payment milestone before a construction stage starts.
create or replace function public.fn_update_project_stage(p_stage uuid,p_status text,p_note text default null)
returns void language plpgsql security definer set search_path=public as $$
declare s public.project_stages%rowtype; p public.projects%rowtype;
begin
  if p_status not in ('in_progress','completed') then raise exception 'Invalid stage update'; end if;
  select * into s from public.project_stages where id=p_stage for update;
  if not found then raise exception 'Stage not found'; end if;
  select * into p from public.projects where id=s.project_id for update;
  if p.fundi_id<>auth.uid() or p.tracking_level<>'large' then raise exception 'Only the assigned fundi can update this stage'; end if;
  if p_status='in_progress' then
    if s.status<>'approved' then raise exception 'The client must approve this stage before work starts'; end if;
    if exists(select 1 from public.project_stages x where x.project_id=s.project_id and x.idx<s.idx and x.status<>'completed') then
      raise exception 'Complete the previous stage first';
    end if;
    if not exists(select 1 from public.milestones m where m.project_id=s.project_id and m.status='working') then
      raise exception 'Start a secured payment milestone using the QR and client PIN check-in before beginning a construction stage';
    end if;
    update public.project_stages set status='in_progress',started_at=now(),updated_at=now() where id=s.id;
    insert into public.stage_activity(project_id,stage_id,actor_id,action,note) values(s.project_id,s.id,auth.uid(),'started',nullif(trim(coalesce(p_note,'')),''));
  else
    if s.status<>'in_progress' then raise exception 'Only a stage in progress can be completed'; end if;
    if not exists(select 1 from public.stage_photos ph where ph.stage_id=s.id) then raise exception 'Upload at least one progress photo before completing this stage'; end if;
    update public.project_stages set status='completed',completed_at=now(),updated_at=now() where id=s.id;
    insert into public.stage_activity(project_id,stage_id,actor_id,action,note) values(s.project_id,s.id,auth.uid(),'completed',nullif(trim(coalesce(p_note,'')),''));
  end if;
end $$;


-- Large projects must have a client-approved stage plan before the first paid work begins.
create or replace function public.fn_start_work(p_milestone uuid) returns void
language plpgsql security definer set search_path=public as $function$
declare m public.milestones%rowtype; p public.projects%rowtype; v_checkin uuid;
begin
  select * into m from public.milestones where id=p_milestone;
  if not found then raise exception 'Milestone not found'; end if;
  select * into p from public.projects where id=m.project_id and fundi_id=auth.uid();
  if not found then raise exception 'Not your job'; end if;
  if m.status<>'secured' then raise exception 'Money must be secured first'; end if;
  if not exists(select 1 from public.fundi_profiles f join public.profiles pr on pr.id=f.id
    where f.id=auth.uid() and f.status='verified' and pr.avatar_path is not null) then
    raise exception 'Only a currently verified fundi can start this work';
  end if;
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
  if not found then raise exception 'Complete the QR scan and client PIN confirmation within 15 minutes before starting work'; end if;
  update public.visit_checkins set used_for_milestone_id=m.id,used_at=now() where id=v_checkin;
  update public.milestones set status='working',updated_at=now() where id=m.id;
end $function$;


-- Prevent changing the agreed stage list after any payment milestone has entered active work.
create or replace function public.fn_add_project_stage(p_project uuid,p_title text,p_description text default null)
returns uuid language plpgsql security definer set search_path=public as $$
declare p public.projects%rowtype; v_id uuid; v_idx integer;
begin
  select * into p from public.projects where id=p_project for update;
  if not found or p.fundi_id<>auth.uid() or p.status<>'hired' then raise exception 'Only the assigned fundi can propose stages'; end if;
  if p.tracking_level<>'large' then raise exception 'Detailed stages are only enabled for large projects'; end if;
  if exists(select 1 from public.project_stages where project_id=p_project and status in ('in_progress','completed'))
    or exists(select 1 from public.milestones where project_id=p_project and status in ('working','delivered','released')) then
    raise exception 'The stage plan is locked after work starts. Agree any major changes with the client first';
  end if;
  if (select count(*) from public.project_stages where project_id=p_project and status<>'rejected')>=20 then
    raise exception 'A project can have at most 20 active stages';
  end if;
  if length(trim(coalesce(p_title,'')))<2 or length(trim(p_title))>100 then raise exception 'Stage title must be 2 to 100 characters'; end if;
  select coalesce(max(idx),-1)+1 into v_idx from public.project_stages where project_id=p_project;
  insert into public.project_stages(project_id,idx,title,description,status)
    values(p_project,v_idx,trim(p_title),nullif(trim(coalesce(p_description,'')),''),'proposed') returning id into v_id;
  insert into public.stage_activity(project_id,stage_id,actor_id,action) values(p_project,v_id,auth.uid(),'proposed');
  return v_id;
end $$;
