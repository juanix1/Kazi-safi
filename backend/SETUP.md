# Kazi Safi — MongoDB migration branch setup

This branch is the isolated MongoDB migration: `migration/mongodb-atlas`. It is not the live production frontend and must not be merged into `main` until the migration acceptance checks pass.

## Architecture

- Existing website: Vercel (still uses the legacy Supabase client).
- New API: Node.js + Express, intended for Render.
- Primary migration database: MongoDB Atlas, database `kazi_safi`.
- API entry point: repository-root `server.js`.
- Health endpoint: `GET /api/health`.

## Required API environment variables

Set these only in the Render service's private Environment page (or in a local, untracked `.env` file):

- `NODE_ENV=production`
- `MONGODB_URI=mongodb+srv://...` — Atlas URI for the restricted backend database user.
- `MONGODB_DB_NAME=kazi_safi`
- `JWT_SECRET` — cryptographically random secret, at least 32 characters.
- `CLIENT_ORIGIN` — exact comma-separated browser origins allowed to call the API.

Never commit credentials or paste database passwords into chat. Do not expose a MongoDB URI or JWT secret in browser JavaScript.

## Local development

```bash
npm install
# create a private .env file using the required variables above
npm run dev
```

The API refuses to start when the MongoDB URI or strong JWT secret is missing.

## Current MongoDB API foundation

- `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`
- `GET /api/projects`, `POST /api/projects`, `GET /api/projects/:projectId`
- `POST /api/projects/:projectId/quotes`
- `POST /api/projects/:projectId/accept-quote/:quoteId`
- `GET /api/fundis`, `GET /api/fundis/me`, `PUT /api/fundis/me`
- `GET /api/messages/:projectId`, `POST /api/messages/:projectId`
- Admin-only: `GET /api/admin/overview`, `GET /api/admin/users`, `PATCH /api/admin/users/:userId/status`, `PATCH /api/admin/fundis/:userId/verification`, `GET /api/admin/projects`

Public registration permits only client and fundi roles. Fundi profiles begin in pending verification. Admin and field-agent privileges cannot be self-assigned. The initial administrator is created with the guarded one-time `npm run bootstrap:admin` script after setting `ADMIN_EMAIL`, `ADMIN_FULL_NAME`, `ADMIN_PASSWORD`, and (in production) `ALLOW_ADMIN_BOOTSTRAP=true`; remove the bootstrap flag and credentials immediately after success. Messaging is limited to the client and assigned fundi for a project (or an administrator).

## Data migration

The existing Supabase project and frontend are intentionally left unchanged. Export and map legacy users, projects, fundi profiles, quotes, milestones, messages, payment records, and storage references before switching traffic. Password hashes and Supabase auth identities may not be portable; plan a secure account-claim/password-reset process rather than copying credentials.

Do not delete, pause, or modify the legacy Supabase project during the migration. Keep it available for rollback until reconciliation and acceptance testing are complete.

## Payments and legal safeguards

M-Pesa is not yet migrated to this Express API. The old Supabase Edge Function is not the MongoDB payment integration. The MongoDB payment transaction model is only a data foundation.

Keep live payments and fundi payouts disabled. A normal PayBill/Till settlement is not escrow or safeguarded custody. Before accepting real customer money, obtain a compliant payment-provider arrangement for holding, releasing, and refunding marketplace funds, implement server-side Daraja callbacks and reconciliation, and complete Kenya legal/security review. Retain historical payment records for audit.

## Deployment status

The API code is not yet deployed or connected to the website. Before deployment, configure the private Render environment variables, verify Atlas network access and the health endpoint, run the automated tests, then complete frontend migration and end-to-end acceptance tests. Do not change the production Vercel deployment until those checks pass.
