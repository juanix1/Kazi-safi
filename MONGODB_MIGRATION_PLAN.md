# Kazi Safi — MongoDB Atlas Migration Plan

## Target architecture

- Vercel: static frontend hosting.
- Render: Node.js/Express API.
- MongoDB Atlas: primary application database via Mongoose.
- M-Pesa Daraja: server-side STK Push and callback/status reconciliation through Express.
- Object storage: replace Supabase Storage with a dedicated object-storage provider; never store uploaded image binaries in MongoDB documents.

## Safety rules

1. Keep the existing Supabase project and its data intact during migration.
2. Do not touch the separate Mama Mboga Connect project.
3. Do not switch the production frontend until the MongoDB API passes acceptance tests and a verified data migration is complete.
4. Never commit MongoDB connection strings, JWT secrets, Daraja credentials, or other private keys.
5. Keep real-money collection and fundi payouts disabled until the appropriate safeguarded-funds, refund, payout, and Kenyan compliance arrangements are approved.
6. Preserve historical payment records for audit; do not represent ordinary M-Pesa settlement as escrow.

## Migration phases

### Phase 1 — Backend foundation
- Configure Render-ready Express server and MongoDB Atlas connection.
- Add health/readiness endpoints.
- Add Mongoose models and indexes for users, fundi profiles, projects, bids, milestones, messages, disputes, reviews, payment transactions, inspections, visit passes, notifications, settings, and audit events.
- Add centralized validation, error handling, rate limits, and request logging.

### Phase 2 — Authentication and authorization
- Replace Supabase Auth with server-side registration, login, logout, refresh/session handling, password hashing, and role checks.
- Enforce client, fundi, field-agent, and admin permissions on the API.
- Add secure httpOnly cookies and CSRF protections for cookie-authenticated mutations.

### Phase 3 — Marketplace API
- Implement profiles, fundi discovery, jobs, quotes, hiring, milestone progression, messages, notifications, reviews, disputes, field-agent inspections, visit verification, and admin operations.
- Enforce the existing 30% / 40% / 30% milestone workflow and server-side invariants.
- Add tests for ownership, role permissions, concurrency, and invalid state transitions.

### Phase 4 — Files and M-Pesa
- Move photo upload and access from Supabase Storage to private object storage with signed upload/download URLs.
- Move Daraja STK Push, callback handling, independent transaction verification, and idempotent payment reconciliation into Express.
- Keep sandbox and live-payment feature flags separate; live payments stay disabled until compliance and custody gates are satisfied.

### Phase 5 — Data migration and frontend cutover
- Export Supabase data and map UUID relationships into MongoDB while retaining source IDs for traceability.
- Validate record counts, references, ownership, balances, payment history, and uploaded-file access.
- Rewrite the browser client to use the Render API rather than Supabase SDK calls.
- Run end-to-end acceptance tests, then switch Vercel production configuration only after explicit release approval.

## Implementation progress on migration branch

Completed in code (not yet deployed):
- MongoDB connection is now mandatory at API startup; readiness reports 503 until MongoDB is connected.
- Added User model with bcrypt password hashing, safe user serialization, account status and roles.
- Added JWT session authentication endpoints: register, login, logout, and current-user lookup.
- Public registration only permits client and fundi roles; admin and field-agent roles cannot be self-assigned.
- Added marketplace models for fundi profiles, projects, quotes, milestones, messages, and M-Pesa transaction records.
- Added project listing/creation/detail APIs, fundi quote submission, and transactional quote acceptance that creates 30/40/30 milestones.
- Added API origin allow-list checks, security headers, and API rate limiting.
- Added CI tests for the MongoDB foundation and backend syntax.

Not yet complete:
- Full admin/fundi/client workflows and authorization coverage.
- M-Pesa Daraja port to Express; current Daraja code remains a Supabase Edge Function.
- Realtime messaging, notifications, file storage replacement, and remaining feature APIs.
- Supabase data export/import, frontend rewrite, Render deployment, and end-to-end verification.
- CI result for this migration branch and real MongoDB Atlas integration tests.

## Current verified starting point

- The frontend currently calls Supabase directly for authentication, database queries, realtime messaging, and storage.
- Root `server.js` is a minimal Express health-check scaffold.
- Root `package.json` already includes Express, Mongoose, bcryptjs, jsonwebtoken, cookie-parser, helmet, and express-rate-limit.
- `backend/config/db.js` already provides a basic Mongoose connection helper.
- Existing Supabase schema and M-Pesa Edge Function are still the current implementation and must be ported; they are not yet replaced by this plan.
