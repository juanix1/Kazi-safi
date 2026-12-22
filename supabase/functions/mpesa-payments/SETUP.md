# Safaricom Daraja M-Pesa checkout setup

This integration uses Daraja STK Push. The customer stays on the Kazi Safi website, enters a Safaricom number, and approves the request on their phone. Kazi Safi verifies the result by querying Daraja; it does not trust a browser redirect or callback payload alone.

## 1. Apply the database migration

Apply `supabase/migrations/20261222000000_mpesa_daraja_checkout.sql` to the existing Kazi Safi Supabase project. Do not rerun the original schema against the live project.

The migration preserves historical transaction records, changes the default provider for new rows to `mpesa`, and keeps live payments disabled.

## 2. Configure Supabase Edge Function secrets

In Supabase Dashboard → Edge Functions → Secrets, configure:

- `MPESA_ENV`: `sandbox` initially; use `production` only after Safaricom production approval.
- `MPESA_CONSUMER_KEY`: Daraja app consumer key.
- `MPESA_CONSUMER_SECRET`: Daraja app consumer secret.
- `MPESA_SHORTCODE`: approved PayBill or Till shortcode.
- `MPESA_PASSKEY`: Daraja STK passkey for the shortcode.
- `MPESA_CALLBACK_URL`: `https://tyfisvdsztfcpvxxcnkg.supabase.co/functions/v1/mpesa-payments?callback=1`
- `MPESA_TRANSACTION_TYPE`: `CustomerPayBillOnline` for a PayBill, or `CustomerBuyGoodsOnline` for a supported Till.
- `MPESA_CUSTODY_APPROVED`: keep `false` until Kazi Safi's safeguarded-funds arrangement and legal/compliance review are approved.

Supabase supplies `SUPABASE_URL`, `SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY` to Edge Functions. Do not copy the service-role key into frontend files.

## 3. Deploy the Edge Function

From the repository root, with the Supabase CLI linked to the correct project:

```bash
supabase functions deploy mpesa-payments
```

The callback URL above must be reachable publicly by Safaricom. Confirm the exact URL and callback requirements in the Daraja portal before production.

## 4. Enable sandbox testing

Set the `mpesa_sandbox_enabled` row in `public.app_settings` to `true` only when the sandbox credentials and callback are configured. Keep `payments_enabled=false` and `MPESA_CUSTODY_APPROVED=false` while testing. Use Safaricom's sandbox test numbers and simulate both successful and cancelled transactions.

Test:
- A valid Kenyan Safaricom number and invalid phone input.
- Successful STK prompt, cancellation, timeout and insufficient-funds outcomes.
- Callback delivery and independent STK query reconciliation.
- Repeated callbacks and repeated status checks (no duplicate ledger entries).
- Attempted payment of another client's milestone.
- Attempted payment of an already-paid milestone or out-of-order milestone.
- Incorrect amount, missing receipt and reused receipt.
- Browser refresh or loss of connection after the STK prompt.

## 5. Production launch gates

Do not enable production collection merely because the Daraja API accepts credentials. Kazi Safi's model promises that client funds are protected until work is approved. A normal business PayBill/Till collection is not automatically an escrow or safeguarded client-money account.

Before live launch, obtain an appropriate licensed/approved custody and payout arrangement, confirm the legal and compliance requirements in Kenya, complete refunds and fundi payout procedures, and have the arrangement reviewed. Then set both:
- `MPESA_CUSTODY_APPROVED=true` as an Edge Function secret.
- `payments_enabled=true` in `public.app_settings`.

Until both are enabled, production STK Push initiation is blocked. Never enable these flags as a workaround for missing credentials or custody arrangements.
