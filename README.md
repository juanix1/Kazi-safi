# Kazi Safi

**Kazi safi, pesa salama.**

Kazi Safi is a digital marketplace connecting clients with skilled fundis in Kenya. It supports project discovery, quotations, project tracking, safe communication and administrator oversight.

## Target architecture

The migration branch `migration/mongodb-atlas` is being prepared to replace Supabase with:

- **Frontend:** Vercel
- **API:** Node.js + Express on Render
- **Database:** MongoDB Atlas
- **File storage:** MongoDB GridFS for the current migration build
- **Email:** Resend for password recovery and field-agent invitations
- **Payments:** Safaricom Daraja through the server-side API

The migration branch now selects MongoDB for its preview configuration. The live production website on `main` remains unchanged until data migration and acceptance are complete.

## Implemented in the migration branch

- Client and fundi authentication, role checks, secure sessions, CSRF protection and password recovery.
- Fundi profiles, verified directory, portfolio photos and client reviews.
- Project posting, quotations, quote acceptance, project dashboards and project messaging.
- Milestones, work stages, progress evidence, activity history, disputes, notifications and one-time site-visit passes.
- Private identity-document uploads with AES-256-GCM ID-number encryption and administrator review.
- Admin tools for fundi verification, field-agent invitations/activation/assignments, safety reports and inspection reviews.
- Daraja STK Push and callback/status reconciliation endpoints. Sandbox is disabled by default; live collections and payouts remain disabled until custody safeguards are approved.

## Local development

Install dependencies:

```bash
npm install
```

Copy `backend/.env.example` to a private `.env` file, fill the development values, then run:

```bash
npm run dev
```

Never commit secrets, database URIs, private keys or `.env` files.

## Deployment and migration status

- GitHub branch: [`migration/mongodb-atlas`](https://github.com/juanix1/Kazi-safi/tree/migration/mongodb-atlas)
- Vercel preview: [Open migration preview](https://kazi-safi-git-migration-mongodb-atlas-njia1.vercel.app)
- Render API service: created, but currently failing startup because `MONGODB_URI`, `JWT_SECRET` and `PII_ENCRYPTION_KEY` are not configured.
- MongoDB Atlas: cluster is running; seven collections exist but currently contain zero documents.
- Supabase data export/import: not completed; the legacy Kazi Safi source was unavailable for export.
- Vercel: the migration branch's latest build is rate-limited; the existing preview is from an earlier commit.
- Production provider switch: not performed.

See [backend/SETUP.md](backend/SETUP.md) and [MONGODB_MIGRATION_PLAN.md](MONGODB_MIGRATION_PLAN.md) for the setup runbook and cutover gates.

## Important payment notice

A Daraja payment receipt is not escrow. The API does not execute fundi payouts or refunds, and milestone acceptance does not release money. Keep real-money collections and payouts disabled until a compliant safeguarded-funds arrangement, payout/refund controls and Kenyan legal/security review are complete.

## Project structure

- `index.html` — frontend shell
- `app.js` — frontend application
- `api.js` — same-origin MongoDB API client
- `config.js` — frontend configuration and provider feature flag
- `server.js` — Express API entry point
- `backend/` — models, routes, security, scripts and setup documentation
- `render.yaml` — Render API blueprint
- `MONGODB_MIGRATION_PLAN.md` — migration progress and production cutover requirements

---

*Kazi Safi — connecting clients with skilled fundis.*
