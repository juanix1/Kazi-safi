import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("core application files are present", async () => {
  for (const path of ["../index.html", "../app.js", "../config.js", "../server.js", "../supabase/functions/pesapal-payments/index.ts"]) {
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
  assert.match(config, /SUPABASE_URL/);
  assert.match(config, /SUPABASE_ANON_KEY/);
  assert.doesNotMatch(config, /SUPABASE_SERVICE_ROLE_KEY\\s*:/i);
  assert.doesNotMatch(config, /sb_secret_[A-Za-z0-9_-]{20,}/i);
  assert.doesNotMatch(config, /service_role["']?\\s*[:=]\\s*["'][^"']+/i);
});

test("Pesapal checkout keeps live custody approval and provider verification gates", async () => {
  const edge = await read("../supabase/functions/pesapal-payments/index.ts");
  assert.match(edge, /PESAPAL_CUSTODY_APPROVED/);
  assert.match(edge, /payments_enabled/);
  assert.match(edge, /description === "COMPLETED"/);
  assert.match(edge, /amount === payment\\.amount/);
  assert.match(edge, /currency === "KES"/);
});
