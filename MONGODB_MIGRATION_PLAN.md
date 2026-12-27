# Kazi Safi — MongoDB Atlas migration and cutover plan

## Target architecture

- Vercel: frontend hosting and same-origin `/api` proxy.
- Render: Node.js/Express API (`render.yaml`).
- MongoDB Atlas: primary database and GridFS file store, database `kazi_safi`.
- M-Pesa Daraja: server-side STK Push, callback and status reconciliation.
- Resend: password recovery and field-agent invitation email.

## Isolation and release rules

1. Work only on `migration/mongodb-atlas`; do not change `main` until acceptance is complete.
2. Do not touch the separate Mama Mboga Connect project.
3. Keep the current Kazi Safi Supabase configuration and production deployment intact until verified data migration and end-to-end acceptance are complete.
4. Never commit MongoDB, JWT, PII encryption, email or Daraja secrets.
5. Keep live M-Pesa collections, payouts and refunds disabled until a compliant custody, reconciliation, payout/refund arrangement and Kenyan legal/security review are complete.
6. Do not treat ordinary PayBill/Till settlement as escrow.

## Implemented on the migration branch

### Backend and security
- Express/Mongoose API, MongoDB readiness endpoint, rate limiting, Helmet, origin allow-list and structured errors.
- User accounts with password hashing, role restrictions, JWT httpOnly session cookies, same-origin CSRF double-submit protection, logout and current-user lookup.
- Expiring one-time password recovery via Resend.
- AES-256-GCM encryption for ID numbers; production startup/readiness requires `PII_ENCRYPTION_KEY`.
- Production startup/readiness requires Resend configuration.
- Role- and ownership-checked routes for client, fundi, admin and field-agent workflows.

### Marketplace and operations
- Fundi profiles, public verified directory, portfolio photos and reviews.
- Project creation, listing, dashboards, quote submission and transactional quote acceptance with 30/40/30 milestones.
- Project chat, inbox, notifications, stages, activity timeline, milestone delivery/acceptance, disputes, safety reports and reviews.
- Field-agent invitation, activation, project assignment and inspection submission/review.
- Admin queues for identity documents, fundi verification, safety reports, inspections, disputes and field agents.
- Verification requires approved ID, profile photo and at least one portfolio image.

### Files and payments
- MongoDB GridFS upload/delivery for avatars, portfolios, project photos, progress evidence, field-inspection evidence and private identity documents.
- Progress and inspection evidence is restricted to the owner, project participants and administrators; identity documents are restricted to the owner and administrators.
- Daraja STK Push, Safaricom status query, callback reconciliation and receipt/amount/phone matching are implemented in Express.
- A verified payment does not release money. Milestone acceptance only records client approval; payout/refund execution is not implemented.
- Sandbox and live-payment flags default to disabled.

### Frontend migration
The MongoDB branch now has API paths for authentication, profiles, fundi discovery, projects, quotes, messaging, notifications, project tracking, uploads, admin workflows, field agents and M-Pesa UI. The migration branch now selects `DATA_PROVIDER: "mongodb"`; the `main` branch and its live Supabase deployment have not been changed. Legacy Supabase fallback code and Edge Function/migration artifacts remain in the branch for audit only; they must not be invoked by the MongoDB provider and should be removed only after parity and data-retention decisions are complete.

## Outstanding release blockers

1. **Legacy data export:** the exact source is Supabase project `juanix1's Project` (`tyfisvdsztfcpvxxcnkg`, `eu-west-1`), confirmed from the production `main/config.js`. It is currently `INACTIVE`. A restore was attempted but Supabase rejected it because the organisation's free plan has reached its active-project quota (2). No project was paused or deleted to make room, and Mama Mboga Connect was not touched. The user must either upgrade the Supabase organisation or free an active-project slot without affecting Mama Mboga before this source can be restored. The new Atlas database currently has seven collections and zero documents; no user, project, message, payment or storage data has been imported.
2. **Remaining frontend parity:** audit and replace all remaining Supabase Auth, Database, Realtime, Storage, RPC and Edge Function calls. Do not globally replace SDK calls.
3. **Deployment secrets:** Render currently lacks `MONGODB_URI`, `JWT_SECRET` and `PII_ENCRYPTION_KEY`; configure these in the private environment. Resend credentials are still required to enable password recovery and field-agent invitation emails. Daraja sandbox credentials are required before sandbox checkout can be enabled.
4. **Render deployment:** the API service now exists, but its latest deploy fails at startup because `MONGODB_URI` is missing. Configure the secrets, redeploy, verify `/api/health/ready`, and confirm Atlas connectivity.
5. **Vercel proxy:** verify the `/api` rewrite to the Render service and test cookie/CSRF behaviour on the verified production domain.
6. **Integration tests:** run real Atlas-backed tests for signup/login/recovery, media access, projects, quotes, messaging, workflows, admin, field agents and sandbox Daraja callbacks.
7. **Data reconciliation:** import all source records and files, reconcile counts/references/ownership/history/payment audit records, and verify backups and rollback.
8. **Compliance:** keep real collections and payouts off until safeguarded custody and refund/payout controls have been approved and implemented.

## Cutover sequence

1. Restore/export the legacy Kazi Safi Supabase source (or obtain explicit approval for a fresh start).
2. Finish the remaining frontend Supabase dependency audit and implement the repeatable data/file importer.
3. Configure Render secrets and deploy the API from this branch.
4. Verify readiness and all automated/integration tests.
5. Deploy a Vercel preview with `DATA_PROVIDER: "mongodb"` and complete end-to-end acceptance.
6. Take a verified backup and document rollback.
7. Only then switch the production Vercel provider flag and monitor reconciliation.
8. Keep the old Supabase project available read-only through the rollback window; retire it only after sign-off.

**Status: not ready for production cutover.** The backend foundation is substantially implemented, but the source data is not exported, the API is not deployed, and remaining Supabase frontend dependencies and end-to-end integration checks are outstanding.
