import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("core application files are present", async () => {
  for (const path of ["../index.html", "../app.js", "../config.js", "../server.js", "../supabase/functions/mpesa-payments/index.ts", "../supabase/migrations/20261222000000_mpesa_daraja_checkout.sql"]) {
    await assert.doesNotReject(read(path), `Missing required file: ${path}`);
  }
});

test("JavaScript entry points pass Node syntax checks", async () => {
  for (const path of ["app.js", "server.js", "config.js"]) {
    const result = spawnSync(process.execPath, ["--check", path], { encoding: "utf8" });
    assert.equal(result.status, 0, `${path} syntax check failed:\n${result.stderr}`);
  }
});

test("browser configuration contains no server-side credentials", async () => {
  const config = await read("../config.js");
  assert.match(config, /DATA_PROVIDER: "mongodb"/);
  assert.match(config, /API_BASE_URL: "\/api"/);
  assert.doesNotMatch(config, /SUPABASE_URL|SUPABASE_ANON_KEY/);
  assert.doesNotMatch(config, /SUPABASE_SERVICE_ROLE_KEY\\s*:/i);
  assert.doesNotMatch(config, /sb_secret_[A-Za-z0-9_-]{20,}/i);
});

test("checkout UI uses in-app M-Pesa rather than external payment redirects", async () => {
  const app = await read("../app.js");
  assert.match(app, /data-act="payMpesa"/);
  assert.match(app, /mpesa-payments/);
  assert.doesNotMatch(app, /paypal-payments|pesapal-payments|Continue to PayPal|Continue to Pesapal/i);
});

test("Daraja integration verifies callbacks and protects live custody", async () => {
  const edge = await read("../supabase/functions/mpesa-payments/index.ts");
  assert.match(edge, /stkpushquery/);
  assert.match(edge, /MPESA_CUSTODY_APPROVED/);
  assert.match(edge, /payments_enabled/);
  assert.match(edge, /MpesaReceiptNumber/);
  assert.match(edge, /milestone\.status !== "unpaid"/);
});
