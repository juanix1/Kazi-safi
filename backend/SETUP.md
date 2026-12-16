# Kazi Safi setup

## Supabase project already connected

Kazi Safi is connected to the existing Supabase project:

- Project: `juanix1's Project`
- Region: `eu-west-1` (Ireland)
- Project URL: `https://tyfisvdsztfcpvxxcnkg.supabase.co`
- Browser key: Supabase publishable key in `config.js`

The database schema, Row Level Security policies, Data API permissions, photo buckets and Realtime chat publication have already been installed and verified.

**Do not run `backend/schema.sql` again on this live project.** It is the setup script for a fresh database; it contains table and policy creation statements that are not intended to be re-run.

## Browser configuration

The static frontend reads `config.js`. Its Project URL and `sb_publishable_...` key are public client values and are safe to ship to the browser. The publishable key is designed to be visible; database access is restricted by grants and Row Level Security.

The frontend does not read `.env`. The existing `.env.example` is for the separate Express/MongoDB backend scaffold. Never put a Supabase secret key, legacy `service_role` key, database password, JWT secret or Cloudinary secret in `config.js`, browser code, or a public GitHub repository.

## Run locally

```bash
cd ~/kazi-safi
python -m http.server 8080
```

Open `http://localhost:8080` in your browser.

## Authentication settings

In Supabase Dashboard:

1. Open Authentication > Providers > Email.
2. For early testing, you may temporarily disable email confirmation. Re-enable it before public launch.
3. After deploying, set Authentication > URL Configuration > Site URL to the real website URL.
4. Add the deployed website URL to the Redirect URLs list if needed.

## Create the first administrator

1. Open the deployed or local Kazi Safi website and register your own account.
2. In Supabase SQL Editor, run the following after replacing the email with the exact email used for registration:

```sql
update public.profiles
set role = 'admin'
where id = (
  select id from auth.users
  where email = 'YOUR-REGISTRATION-EMAIL'
);
```

3. Log out and log in again. The Admin tab should appear.

Do not share your password or paste private credentials into chat.

## Payment safety

Payments remain in **demo mode**. Test payments only update the demo milestone ledger; no real money is held or transferred.

Before enabling real payments, Kazi Safi needs a licensed payment provider, secure server-side payment confirmation/webhooks, and legal and security review for Kenya. Do not promise users that the app holds real funds until this work is completed.


## Project Assurance — field operations

The live Kazi Safi Supabase project has the Project Assurance migration applied. For a fresh compatible database, run `backend/schema.sql` first, then run `backend/project_assurance.sql` in the Supabase SQL Editor.

This adds:
- Admin-controlled field-agent activation and project assignment.
- Private field-inspection photo storage.
- Inspection reports linked to delivered milestones.
- Admin review and audit records.
- A database-level release gate: projects with milestone totals of KSh 30,000 or more cannot release a milestone until an inspection for that milestone is approved.

Field agents use an existing client account that an admin activates. Agents can submit reports but cannot approve reports or release money. Admins review inspection reports; clients still approve delivered work through the existing project flow.

**Important:** This is the operational inspection foundation, not real escrow. The live beta must keep real payments disabled until a licensed payment partner, server-side M-Pesa callbacks, custody/payout arrangements, and Kenyan legal/compliance review are complete.


## Payment safeguards foundation

Run `backend/payment_safeguards.sql` on the existing Kazi Safi database after the current schema. It:
- keeps `payments_enabled=false`, `payment_provider=none` and `demo_payments=false`;
- requires a matching recorded customer payment before work can start, a milestone can be released, or a dispute can refund/release it;
- prevents duplicate secured-in, release-out and refund-out ledger entries for a milestone;
- retains the large-project field-inspection approval gate.

This does **not** connect M-Pesa, create an escrow account, prove custody, or send payouts. Do not enable payments until a payment partner confirms in writing that it can hold marketplace funds under an appropriate safeguarded/trust arrangement and release/refund them according to Kazi Safi's milestone instructions.
