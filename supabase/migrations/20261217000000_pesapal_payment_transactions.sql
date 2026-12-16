
create table if not exists public.payment_transactions (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete restrict,
  milestone_id uuid not null references public.milestones(id) on delete restrict,
  client_id uuid not null references public.profiles(id) on delete restrict,
  amount integer not null check (amount > 0),
  currency text not null default 'KES' check (currency = 'KES'),
  provider text not null default 'pesapal' check (provider = 'pesapal'),
  merchant_reference text not null unique,
  order_tracking_id text unique,
  payment_url text,
  provider_status text not null default 'initiated',
  provider_status_code integer,
  confirmation_code text,
  provider_payment_method text,
  custody_status text not null default 'not_confirmed'
    check (custody_status in ('not_confirmed','partner_confirmed')),
  raw_status jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  verified_at timestamptz
);
create index if not exists payment_transactions_project_idx on public.payment_transactions(project_id,created_at desc);
create index if not exists payment_transactions_milestone_idx on public.payment_transactions(milestone_id,created_at desc);
alter table public.payment_transactions enable row level security;
drop policy if exists "Clients view own payment attempts" on public.payment_transactions;
create policy "Clients view own payment attempts" on public.payment_transactions
  for select to authenticated using (client_id = auth.uid() or exists (
    select 1 from public.profiles p where p.id=auth.uid() and p.role='admin'
  ));
revoke insert, update, delete on public.payment_transactions from anon, authenticated;
grant select on public.payment_transactions to authenticated;
comment on table public.payment_transactions is 'Pesapal payment audit trail. A COMPLETED provider payment is not treated as safeguarded custody unless the custody arrangement is confirmed and enabled by server-side configuration.';
