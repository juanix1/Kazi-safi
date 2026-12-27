# Kazi Safi — MongoDB migration branch setup

This is the isolated migration branch: `migration/mongodb-atlas`. Production remains on Supabase until every acceptance gate below passes. Do not merge this branch into `main` or change the live Vercel provider flag early.

## Architecture

- Frontend: Vercel project `kazi-safi`.
- API: Node.js + Express on Render, defined by root `render.yaml`.
- Database and GridFS file storage: MongoDB Atlas, database `kazi_safi`.
- Frontend API path: same-origin `/api`, proxied by Vercel to `https://kazi-safi-mongodb-api.onrender.com/api`.
- API entry point: root `server.js`.
- Readiness endpoint: `GET /api/health/ready`.

## Render environment

Create the Render service from `render.yaml`. Set the following secret values in Render's private Environment page only:

- `MONGODB_URI`: Atlas connection URI for the restricted `kazi_safi_backend` user.
- `JWT_SECRET`: cryptographically random secret of at least 32 characters.
- `PII_ENCRYPTION_KEY`: exactly 64 hexadecimal characters (32 random bytes) for AES-256-GCM identity-number encryption.
- `RESEND_API_KEY` and `EMAIL_FROM`: verified Resend sender for password recovery and field-agent invitations.
- Daraja sandbox values: `MPESA_CONSUMER_KEY`, `MPESA_CONSUMER_SECRET`, `MPESA_SHORTCODE`, `MPESA_PASSKEY`.

The blueprint sets `CLIENT_ORIGIN=https://kazi-safi-pi.vercel.app`, allows the stable migration preview through `ALLOWED_ORIGINS`, sets `MONGODB_DB_NAME=kazi_safi`, and configures the callback URL. It keeps sandbox and live collections disabled by default. Never commit credentials or paste database passwords into chat. Do not expose secrets in browser JavaScript.

For local development, copy `backend/.env.example` to a private, untracked `.env` file and use `npm install` then `npm run dev`.

## Implemented MongoDB API areas

- Authentication: registration, login, logout, session restoration, one-time expiring password reset.
- Profiles: client/fundi profiles, profile photo uploads, fundi portfolio.
- Marketplace: public fundi directory and reviews, project posting, project dashboards, quotes, quote acceptance, project reference photos.
- Delivery: milestones, work stages, progress photos, project activity, disputes, reviews, notifications.
- Communication: project-scoped inbox and messaging.
- Safety: participant safety reports and admin review endpoints.
- Field agents: admin invitations, activation, assignment, agent inspection reports.
- Administration: overview, users, project list, fundi identity review, fundi verification, field-agent management.
- Files: MongoDB GridFS upload and delivery; identity documents are owner/admin-only, while progress and inspection evidence is limited to project participants and administrators.
- Cookie-authenticated mutations require a same-origin CSRF token. The Vercel proxy keeps browser requests same-origin.
- Payments: Daraja STK Push, Safaricom status queries, callback reconciliation, receipt/amount/phone matching, and guarded milestone status updates.

## Important security behaviour

- Fundi verification requires approved identity documents, a profile photo, and at least one reviewed portfolio image.
- ID numbers are encrypted with AES-256-GCM. Production refuses to start without `PII_ENCRYPTION_KEY`.
- Production readiness also requires configured email delivery.
- M-Pesa sandbox is disabled by default. Live collections require both `MPESA_LIVE_PAYMENTS_ENABLED=true` and `MPESA_CUSTODY_APPROVED=true`.
- A successful Daraja receipt does not automatically release funds. The current API records client acceptance and milestone state only; no fundi payout or refund execution is implemented.
- A normal PayBill/Till settlement is not escrow or safeguarded custody. Keep real-money collections and payouts disabled until a compliant custody/payout/refund arrangement and Kenyan legal/security review are complete.

## Data migration and cutover gates

The legacy Supabase project and live website are intentionally left unchanged. Before cutover:

1. Export Supabase Auth users, all application tables, and all storage objects.
2. Import records with stable legacy-ID mapping and account-claim/password-reset handling.
3. Verify record counts, references, project histories, reviews, messages, and payment audit records.
4. Verify storage object counts and private/public access rules.
5. Configure Render secrets, deploy, and confirm `/api/health/ready`.
6. Run automated CI and test registration, login, password recovery, profile uploads, project creation, quotes, project messaging, field-agent workflows, admin controls, and sandbox callbacks.
7. Configure Vercel's `/api` proxy and test the production-domain cookie/session behaviour.
8. Only then set `DATA_PROVIDER: "mongodb"` on the migration branch, deploy a preview, and perform final acceptance testing.
9. Switch the production Vercel deployment only after the preview is verified and a rollback path is documented.

Do not pause, delete, or modify the legacy Supabase project during migration. Keep it available for rollback until post-cutover reconciliation is complete.
