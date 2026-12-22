-- Move new checkout attempts to direct Safaricom Daraja STK Push.
-- Historical Pesapal rows are retained for audit; no existing payment records are deleted.
alter table public.payment_transactions
  add column if not exists mpesa_phone_number text;

alter table public.payment_transactions
  alter column provider set default 'mpesa';

alter table public.payment_transactions
  drop constraint if exists payment_transactions_provider_check;

-- Keep legacy provider values readable for historical audit records, while all new rows default to M-Pesa.
alter table public.payment_transactions
  add constraint payment_transactions_provider_check
  check (provider in ('mpesa','pesapal'));

create unique index if not exists payment_transactions_mpesa_receipt_unique
  on public.payment_transactions(confirmation_code)
  where provider='mpesa' and confirmation_code is not null;

insert into public.app_settings(key,value) values
  ('payment_provider','mpesa'),
  ('payments_enabled','false'),
  ('mpesa_sandbox_enabled','false'),
  ('demo_payments','false')
on conflict(key) do update set value=excluded.value;

comment on column public.payment_transactions.order_tracking_id
  is 'For M-Pesa transactions, stores the Safaricom CheckoutRequestID. Historical Pesapal tracking IDs remain unchanged.';
comment on column public.payment_transactions.confirmation_code
  is 'For M-Pesa transactions, stores the receipt number verified by querying Safaricom Daraja.';
