import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("MongoDB API foundation files exist", async () => {
  for (const path of [
    "../backend/config/db.js",
    "../api.js",
    "../backend/models/User.js",
    "../backend/models/Marketplace.js",
    "../backend/middleware/auth.js",
    "../backend/routes/auth.js",
    "../backend/routes/profile.js",
    "../backend/routes/projects.js",
    "../backend/routes/health.js",
    "../backend/routes/fundis.js",
    "../backend/routes/messages.js",
    "../backend/routes/admin.js",
    "../backend/routes/workflows.js",
    "../backend/routes/files.js",
    "../backend/routes/verification.js",
    "../backend/routes/payments.js",
    "../backend/utils/encryption.js",
    "../backend/scripts/bootstrap-admin.js",
    "../backend/.env.example"
  ]) await assert.doesNotReject(read(path), `Missing ${path}`);
});

test("backend JavaScript files pass syntax checks", async () => {
  const paths = [
    "server.js",
    "api.js",
    "backend/config/db.js",
    "backend/models/User.js",
    "backend/models/Marketplace.js",
    "backend/middleware/auth.js",
    "backend/routes/auth.js",
    "backend/routes/profile.js",
    "backend/routes/projects.js",
    "backend/routes/health.js",
    "backend/routes/fundis.js",
    "backend/routes/messages.js",
    "backend/routes/admin.js",
    "backend/routes/workflows.js",
    "backend/routes/files.js",
    "backend/routes/verification.js",
    "backend/routes/payments.js",
    "backend/utils/encryption.js",
    "backend/scripts/bootstrap-admin.js"
  ];
  for (const path of paths) {
    const result = spawnSync(process.execPath, ["--check", path], { encoding: "utf8" });
    assert.equal(result.status, 0, `${path} syntax error:\n${result.stderr}`);
  }
});

test("public registration cannot assign privileged roles", async () => {
  const auth = await read("../backend/routes/auth.js");
  assert.match(auth, /\["client", "fundi"\]\.includes\(requestedRole\)/);
  assert.match(auth, /password\.length < 10/);
  assert.match(auth, /bcrypt|setPassword/);
});

test("production API requires MongoDB and a strong JWT secret", async () => {
  const server = await read("../server.js");
  assert.match(server, /MONGODB_URI is required/);
  assert.match(server, /JWT_SECRET is required/);
  assert.match(server, /await connectDB/);
});

test("payment model stores provider verification identifiers and safe states", async () => {
  const models = await read("../backend/models/Marketplace.js");
  assert.match(models, /checkoutRequestId/);
  assert.match(models, /receiptNumber/);
  assert.match(models, /"succeeded"/);
  assert.match(models, /"reversed"/);
});

test("admin, fundi and project messaging routes are mounted", async () => {
  const server = await read("../server.js");
  assert.match(server, /app\.use\("\/api\/admin", adminRoutes\)/);
  assert.match(server, /app\.use\("\/api\/fundis", fundiRoutes\)/);
  assert.match(server, /app\.use\("\/api\/messages", messageRoutes\)/);
});

test("admin routes require an authenticated administrator", async () => {
  const admin = await read("../backend/routes/admin.js");
  assert.match(admin, /router\.use\(requireAuth, requireRole\("admin"\)\)/);
  assert.match(admin, /verificationStatus/);
  assert.match(admin, /status/);
});

test("project messages are restricted to project participants", async () => {
  const messages = await read("../backend/routes/messages.js");
  assert.match(messages, /accessibleProject/);
  assert.match(messages, /recipient/);
  assert.match(messages, /body\.length > 5000/);
});

test("admin bootstrap is guarded and refuses to overwrite an existing admin", async () => {
  const bootstrap = await read("../backend/scripts/bootstrap-admin.js");
  assert.match(bootstrap, /ALLOW_ADMIN_BOOTSTRAP/);
  assert.match(bootstrap, /An administrator already exists/);
  assert.match(bootstrap, /password\.length < 14/);
});

test("profile API is authenticated and supports fundi profile details", async () => {
  const profile = await read("../backend/routes/profile.js");
  const server = await read("../server.js");
  assert.ok(server.includes('app.use("/api/profile", profileRoutes)'));
  assert.ok(profile.includes("router.use(requireAuth)"));
  assert.match(profile, /serviceAreas/);
  assert.match(profile, /verificationStatus/);
  assert.match(profile, /mpesaPhone/);
});

test("MongoDB data model covers legacy marketplace, safety and field operations", async () => {
  const models = await read("../backend/models/Marketplace.js");
  for (const model of [
    "Dispute", "Review", "LedgerEntry", "VisitPass", "VisitCheckin",
    "ProjectStage", "StagePhoto", "StageActivity", "Notification",
    "SafetyReport", "FundiIdentityDocument", "FieldAgent",
    "FieldAgentAssignment", "FieldInspection", "ProjectActivity"
  ]) assert.match(models, new RegExp("model\\(\"" + model + "\""));
  assert.match(models, /"unpaid", "secured", "working", "delivered", "disputed", "released", "refunded"/);
  const projects = await read("../backend/routes/projects.js");
  assert.match(projects, /status: "unpaid"/);
});


test("project workflow APIs enforce participant and role boundaries", async () => {
  const workflows = await read("../backend/routes/workflows.js");
  const server = await read("../server.js");
  assert.ok(server.includes('app.use("/api", workflowRoutes)'));
  assert.match(workflows, /requireRole\("fundi"\)/);
  assert.match(workflows, /requireRole\("client"\)/);
  assert.match(workflows, /requireRole\("admin"\)/);
  assert.match(workflows, /participantProject/);
  assert.match(workflows, /moneyMoved: false/);
  assert.match(workflows, /status: "completed"/);
  assert.match(workflows, /SafetyReport/);
  assert.match(workflows, /FieldAgentAssignment/);
  assert.match(workflows, /FieldInspection/);
  const admin = await read("../backend/routes/admin.js");
  assert.ok(admin.includes('router.patch("/field-agents/:userId/activation"'));
});

test("browser loads a credential-safe MongoDB API client before app startup", async () => {
  const html = await read("../index.html");
  const config = await read("../config.js");
  const api = await read("../api.js");
  assert.ok(html.indexOf('src="api.js"') < html.indexOf('src="app.js"'));
  assert.match(config, /API_BASE_URL/);
  assert.match(config, /DATA_PROVIDER: "mongodb"/);
  assert.doesNotMatch(config, /SUPABASE_URL|SUPABASE_ANON_KEY/);
  assert.match(api, /credentials: "include"/);
  assert.doesNotMatch(api, /MONGODB_URI|JWT_SECRET|SUPABASE_ANON_KEY/);
});

test("MongoDB project dashboard endpoint is mounted and role-scoped", async () => {
  const projects = await read("../backend/routes/projects.js");
  assert.match(projects, /router\.get\("\/mine"/);
  assert.match(projects, /req\.user\.role === "client"/);
  assert.match(projects, /\{ fundi: req\.user\._id \}/);
});

test("public fundi directory supports MongoDB API without changing live provider", async () => {
  const app = await read("../app.js");
  const config = await read("../config.js");
  assert.match(app, /CFG\.DATA_PROVIDER === "mongodb"/);
  assert.match(app, /KS_API\.get\("\/fundis\?limit=30"\)/);
  assert.match(config, /DATA_PROVIDER: "mongodb"/);
  assert.doesNotMatch(config, /SUPABASE_URL|SUPABASE_ANON_KEY/);
});


test("MongoDB auth, session restore and profile forms use the API behind the provider flag", async () => {
  const app = await read("../app.js");
  assert.match(app, /window\.KS_API\.post\("\/auth\/login"/);
  assert.match(app, /window\.KS_API\.post\("\/auth\/register"/);
  assert.match(app, /window\.KS_API\.get\("\/auth\/me"/);
  assert.match(app, /window\.KS_API\.put\("\/profile\/me"/);
  assert.match(app, /CFG\.DATA_PROVIDER === "mongodb"/);
  assert.match(app, /sb\.auth\.signInWithPassword/);
});

test("Vercel frontend build includes the browser API client", async () => {
  const config = JSON.parse(await read("../vercel.json"));
  assert.match(config.buildCommand, /cp .*api\.js/);
});


test("MongoDB project marketplace supports fundi quotes and client quote selection", async () => {
  const projects = await read("../backend/routes/projects.js");
  const app = await read("../app.js");
  assert.match(projects, /router\.get\("\/quotes\/mine"/);
  assert.match(projects, /router\.post\("\/:projectId\/accept-quote\/:quoteId"/);
  assert.match(app, /window\.KS_API\.post\("\/projects\/" \+ f\.dataset\.pid \+ "\/quotes"/);
  assert.match(app, /acceptMongoQuote/);
  assert.match(app, /window\.KS_API\.post\("\/projects",/);
});

test("MongoDB frontend uses project dashboards and project-scoped messaging", async () => {
  const app = await read("../app.js");
  const messages = await read("../backend/routes/messages.js");
  assert.match(app, /window\.KS_API\.get\("\/projects\/mine"/);
  assert.match(app, /window\.KS_API\.get\("\/messages\/inbox"/);
  assert.match(app, /window\.KS_API\.get\("\/messages\/" \+ pid/);
  assert.match(messages, /router\.get\("\/inbox"/);
  assert.match(messages, /accessibleProject/);
});


test("MongoDB GridFS storage protects private identity files and verifies ownership", async () => {
  const files = await read("../backend/routes/files.js");
  const server = await read("../server.js");
  assert.ok(server.includes('app.use("/api/files", fileRoutes)'));
  assert.match(files, /GridFSBucket/);
  assert.match(files, /PRIVATE_BUCKETS/);
  assert.match(files, /metadata\.ownerId/);
  assert.match(files, /requireAuth/);
  assert.match(files, /12 \* 1024 \* 1024/);
});

test("MongoDB profile and portfolio image operations use the authenticated file store", async () => {
  const profile = await read("../backend/routes/profile.js");
  const fundis = await read("../backend/routes/fundis.js");
  const app = await read("../app.js");
  assert.match(profile, /router\.patch\("\/avatar"/);
  assert.match(fundis, /router\.post\("\/me\/portfolio"/);
  assert.match(fundis, /router\.delete\("\/me\/portfolio"/);
  assert.match(app, /window\.KS_API\.patch\("\/profile\/avatar"/);
  assert.match(app, /window\.KS_API\.post\("\/fundis\/me\/portfolio"/);
});


test("Fundi identity data is encrypted and private documents require controlled access", async () => {
  const verification = await read("../backend/routes/verification.js");
  const encryption = await read("../backend/utils/encryption.js");
  const admin = await read("../backend/routes/admin.js");
  const server = await read("../server.js");
  assert.match(verification, /encryptSensitiveValue/);
  assert.match(verification, /identity-documents/);
  assert.match(encryption, /aes-256-gcm/);
  assert.match(encryption, /PII_ENCRYPTION_KEY/);
  assert.match(admin, /identity-documents/);
  assert.ok(server.includes('app.use("/api/verification", verificationRoutes)'));
});

test("MongoDB admin UI can review identity submissions without exposing ID numbers", async () => {
  const app = await read("../app.js");
  const admin = await read("../backend/routes/admin.js");
  assert.match(app, /reviewMongoIdentity/);
  assert.match(app, /\/admin\/identity-documents/);
  assert.match(admin, /select\("\+frontObjectKey \+backObjectKey"\)/);
  assert.match(admin, /reviewNote/);
});


test("MongoDB project workflows and notifications are connected to the browser UI", async () => {
  const app = await read("../app.js");
  const workflows = await read("../backend/routes/workflows.js");
  assert.match(app, /\/projects\/" \+ r\.id \+ "\/stages/);
  assert.match(app, /mongoStageAction/);
  assert.match(app, /\/projects\/" \+ f\.dataset\.pid \+ "\/disputes/);
  assert.match(app, /\/projects\/" \+ f\.dataset\.pid \+ "\/reviews/);
  assert.match(app, /\/notifications/);
  assert.match(workflows, /router\.post\("\/projects\/:projectId\/stages"/);
  assert.match(workflows, /router\.post\("\/projects\/:projectId\/disputes"/);
  assert.match(workflows, /moneyMoved: false/);
});

test("Admin fundi verification requires identity approval and profile evidence", async () => {
  const admin = await read("../backend/routes/admin.js");
  const app = await read("../app.js");
  assert.match(admin, /FundiIdentityDocument\.findOne\(\{ fundi: user\._id, status: "approved" \}\)/);
  assert.match(admin, /currentProfile\.portfolio\.length < 1/);
  assert.match(admin, /user\.avatarUrl/);
  assert.match(app, /mongoFundiVerification/);
  assert.match(app, /\/admin\/fundis/);
});


test("Daraja payments verify callbacks, ownership, amount and custody before securing milestones", async () => {
  const payments = await read("../backend/routes/payments.js");
  const app = await read("../app.js");
  const server = await read("../server.js");
  assert.ok(server.includes('app.use("/api/payments", paymentRoutes)'));
  assert.match(payments, /requireRole\("client"\)/);
  assert.match(payments, /querySafaricom/);
  assert.match(payments, /paidAmount !== Number\(tx\.amount\)/);
  assert.match(payments, /MPESA_CUSTODY_APPROVED/);
  assert.match(payments, /MPESA_LIVE_PAYMENTS_ENABLED/);
  assert.match(app, /\/payments\/mpesa\/initiate/);
  assert.match(app, /\/payments\/mpesa\/check-status/);
});

test("MongoDB milestone workflow never marks payment released without a payout", async () => {
  const projects = await read("../backend/routes/projects.js");
  const app = await read("../app.js");
  assert.match(projects, /router\.patch\("\/:projectId\/milestones\/:milestoneId"/);
  assert.match(projects, /moneyMoved: false/);
  assert.match(app, /mongoMilestoneAction/);
  assert.match(app, /does not release funds or initiate a payout/);
});


test("MongoDB password recovery uses one-time expiring tokens and email delivery", async () => {
  const auth = await read("../backend/routes/auth.js");
  const user = await read("../backend/models/User.js");
  const app = await read("../app.js");
  assert.match(auth, /router\.post\("\/forgot-password"/);
  assert.match(auth, /router\.post\("\/reset-password"/);
  assert.match(auth, /passwordResetExpiresAt/);
  assert.match(auth, /api\.resend\.com\/emails/);
  assert.match(auth, /Password recovery email is not configured yet/);
  assert.match(user, /passwordResetTokenHash/);
  assert.match(app, /\/auth\/forgot-password/);
  assert.match(app, /\/auth\/reset-password/);
});

test("MongoDB field-agent invitations, activation, assignment and inspection are admin controlled", async () => {
  const admin = await read("../backend/routes/admin.js");
  const workflows = await read("../backend/routes/workflows.js");
  const app = await read("../app.js");
  assert.match(admin, /router\.post\("\/field-agents"/);
  assert.match(admin, /router\.patch\("\/field-agents\/:userId\/activation"/);
  assert.match(workflows, /router\.post\("\/admin\/projects\/:projectId\/field-agent-assignments"/);
  assert.match(workflows, /router\.get\("\/field-agent\/assignments"/);
  assert.match(workflows, /router\.post\("\/field-agent\/assignments\/:assignmentId\/inspections"/);
  assert.match(app, /mongoFieldAgentActivation/);
  assert.match(app, /fieldAgentInvite/);
  assert.match(app, /\/field-agent\/assignments/);
});


test("Cookie-authenticated MongoDB mutations require a same-origin CSRF double-submit token", async () => {
  const auth = await read("../backend/middleware/auth.js");
  const routes = await read("../backend/routes/auth.js");
  const client = await read("../api.js");
  assert.match(auth, /x-csrf-token/);
  assert.match(auth, /timingSafeEqual/);
  assert.match(routes, /kazi_csrf/);
  assert.match(routes, /sameSite: "lax"/);
  assert.match(client, /X-CSRF-Token/);
  assert.match(client, /kazi_csrf/);
});


test("MongoDB progress and field-inspection evidence is private to project participants", async () => {
  const files = await read("../backend/routes/files.js");
  const app = await read("../app.js");
  assert.match(files, /PRIVATE_BUCKETS = new Set\(\["identity-documents", "progress", "field-inspections"\]\)/);
  assert.match(files, /metadata\.projectId/);
  assert.match(files, /projectParticipant/);
  assert.match(files, /assignmentId \? \{ assignmentId \}/);
  assert.match(app, /assignmentId: f\.dataset\.assignment/);
  assert.match(app, /projectId: el\.dataset\.pid/);
});


test("MongoDB project cancellation and admin account controls are role-scoped", async () => {
  const projects = await read("../backend/routes/projects.js");
  const admin = await read("../backend/routes/admin.js");
  const app = await read("../app.js");
  assert.match(projects, /router\.patch\("\/:projectId\/cancel", requireAuth, requireRole\("client"\)/);
  assert.match(projects, /status: "open"/);
  assert.match(app, /cancelMongoProject/);
  assert.match(admin, /router\.patch\("\/users\/:userId\/status"/);
  assert.match(app, /mongoAccountStatus/);
});


test("MongoDB site visit passes are expiring, one-time and PIN protected", async () => {
  const workflows = await read("../backend/routes/workflows.js");
  const model = await read("../backend/models/Marketplace.js");
  const app = await read("../app.js");
  assert.match(workflows, /router\.post\("\/projects\/:projectId\/visit-passes"/);
  assert.match(workflows, /router\.post\("\/visit-passes\/check-in"/);
  assert.match(workflows, /crypto\.createHash\("sha256"\)/);
  assert.match(workflows, /bcrypt\.compare/);
  assert.match(workflows, /pass\.attempts >= 5/);
  assert.match(model, /qrTokenHash: \{ type: String, required: true, unique: true, select: false \}/);
  assert.match(app, /issueMongoVisitPass/);
  assert.match(app, /\/visit-passes\/check-in/);
});


test("MongoDB provider can boot without loading the Supabase SDK", async () => {
  const index = await read("../index.html");
  const app = await read("../app.js");
  assert.doesNotMatch(index, /supabase-js/);
  assert.match(app, /CFG\.DATA_PROVIDER === "mongodb"[\s\S]*?Boolean\(CFG\.API_BASE_URL\)/);
  assert.match(app, /loadSupabaseSdk/);
  assert.match(app, /CFG\.DATA_PROVIDER !== "mongodb" && configured\(\)/);
});


test("Production API accepts the verified production domain and a separately configured preview origin", async () => {
  const server = await read("../server.js");
  const render = await read("../render.yaml");
  assert.match(server, /process\.env\.ALLOWED_ORIGINS/);
  assert.match(render, /ALLOWED_ORIGINS/);
  assert.match(render, /kazi-safi-git-migration-mongodb-atlas-njia1\.vercel\.app/);
});


test("authentication endpoints have dedicated abuse throttles", async () => {
  const auth = await read("../backend/routes/auth.js");
  assert.match(auth, /router\.post\("\/login", loginLimiter/);
  assert.match(auth, /router\.post\("\/register", registerLimiter/);
  assert.match(auth, /router\.post\("\/forgot-password", recoveryLimiter/);
  assert.match(auth, /router\.post\("\/reset-password", resetLimiter/);
  assert.match(auth, /limit: 10/);
});

test("password reset invalidates JWT sessions issued before the change", async () => {
  const model = await read("../backend/models/User.js");
  const auth = await read("../backend/routes/auth.js");
  const middleware = await read("../backend/middleware/auth.js");
  assert.match(model, /passwordChangedAt/);
  assert.match(auth, /user\.passwordChangedAt = new Date\(\)/);
  assert.match(middleware, /payload\.iat \* 1000 < user\.passwordChangedAt\.getTime\(\)/);
});

test("production mutations require an allowed Origin except the Daraja callback", async () => {
  const server = await read("../server.js");
  assert.match(server, /isMpesaCallback = req\.path === "\/api\/payments\/mpesa\/callback"/);
  assert.match(server, /!origin && !isMpesaCallback/);
});

test("Vercel serves browser security headers including CSP and HSTS", async () => {
  const config = JSON.parse(await read("../vercel.json"));
  const headers = config.headers.find((entry) => entry.source === "/(.*)").headers;
  const values = Object.fromEntries(headers.map((header) => [header.key.toLowerCase(), header.value]));
  assert.match(values["content-security-policy"], /frame-ancestors 'none'/);
  assert.match(values["content-security-policy"], /object-src 'none'/);
  assert.match(values["strict-transport-security"], /max-age=63072000/);
  assert.equal(values["x-frame-options"], "DENY");
  assert.equal(values["x-content-type-options"], "nosniff");
});
