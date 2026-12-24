import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../");
const entrypoint = path.join(root, "services/api/src/server.js");

function runWithEnv(overrides, unset = []) {
  const env = { ...process.env, ...overrides };
  for (const key of unset) delete env[key];
  return spawnSync(process.execPath, [entrypoint], {
    cwd: root,
    env,
    encoding: "utf8",
    timeout: 5000
  });
}

test("production startup fails closed when Supabase configuration is absent", () => {
  const result = runWithEnv(
    { NODE_ENV: "production" },
    ["SUPABASE_URL", "SUPABASE_ANON_KEY"]
  );

  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Production startup blocked: Supabase authentication\/database configuration is required/);
});

test("startup rejects partial Supabase configuration instead of silently using local storage", () => {
  const result = runWithEnv(
    { NODE_ENV: "development", SUPABASE_URL: "https://example.supabase.co" },
    ["SUPABASE_ANON_KEY"]
  );

  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /SUPABASE_URL and SUPABASE_ANON_KEY must be configured together/);
});
