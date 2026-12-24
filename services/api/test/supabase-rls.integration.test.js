import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

const supabaseUrl = process.env.SUPABASE_URL;
const anonKey = process.env.SUPABASE_ANON_KEY;
const userAToken = process.env.SUPABASE_TEST_USER_A_TOKEN;
const userBToken = process.env.SUPABASE_TEST_USER_B_TOKEN;
const configured = Boolean(supabaseUrl && anonKey && userAToken && userBToken);

function supabaseBase() {
  if (!supabaseUrl) throw new Error("SUPABASE_URL_REQUIRED");
  const base = new URL(supabaseUrl);
  if (base.protocol !== "https:") throw new Error("SUPABASE_URL_MUST_USE_HTTPS");
  return base.origin;
}

function endpoint() {
  return `${supabaseBase()}/rest/v1/projects`;
}

async function getAuthenticatedUserId(token) {
  const response = await fetch(`${supabaseBase()}/auth/v1/user`, {
    headers: { apikey: anonKey, authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(10000)
  });
  if (!response.ok) throw new Error("TEST_ACCOUNT_AUTHENTICATION_FAILED");
  const user = await response.json();
  if (typeof user.id !== "string") throw new Error("TEST_ACCOUNT_ID_MISSING");
  return user.id;
}

async function restRequest(token, path, { method = "GET", body } = {}) {
  const response = await fetch(`${endpoint()}${path}`, {
    method,
    headers: {
      apikey: anonKey,
      authorization: `Bearer ${token}`,
      accept: "application/json",
      prefer: "return=representation",
      ...(body ? { "content-type": "application/json" } : {})
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(10000)
  });
  const text = await response.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { /* keep response opaque */ }
  return { status: response.status, ok: response.ok, data };
}

test("live Supabase RLS isolates two users' project records", {
  skip: !configured && "Set SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_TEST_USER_A_TOKEN and SUPABASE_TEST_USER_B_TOKEN to run the live two-account test"
}, async () => {
  assert.notEqual(userAToken, userBToken, "Use two distinct test-account access tokens");

  const marker = `rls-isolation-${randomUUID()}`;
  const userAId = await getAuthenticatedUserId(userAToken);
  const userBId = await getAuthenticatedUserId(userBToken);
  assert.notEqual(userAId, userBId, "Tokens must belong to two distinct Supabase users");
  let projectId;

  try {
    const created = await restRequest(userAToken, "", {
      method: "POST",
      body: {
        owner_id: userAId,
        title: marker,
        language: "en",
        duration_seconds: 60,
        status: "created"
      }
    });
    assert.equal(created.status, 201, "Account A must be able to create its own project");
    assert.ok(Array.isArray(created.data) && created.data.length === 1, "Account A create response must contain one row");
    projectId = created.data[0].id;
    assert.ok(projectId, "Created project must have an id");

    const selectPath = `?select=id,title&id=eq.${encodeURIComponent(projectId)}`;
    const accountBRead = await restRequest(userBToken, selectPath);
    assert.equal(accountBRead.status, 200, "Account B read should be a normal filtered response");
    assert.deepEqual(accountBRead.data, [], "Account B must not read Account A's project");

    const accountBUpdate = await restRequest(userBToken, `?id=eq.${encodeURIComponent(projectId)}`, {
      method: "PATCH",
      body: { title: `${marker}-tampered` }
    });
    assert.ok(accountBUpdate.ok, "RLS should hide unauthorized update targets rather than expose them");
    assert.deepEqual(accountBUpdate.data, [], "Account B must not update Account A's project");

    const accountBDelete = await restRequest(userBToken, `?id=eq.${encodeURIComponent(projectId)}`, {
      method: "DELETE"
    });
    assert.ok(accountBDelete.ok, "RLS should hide unauthorized delete targets rather than expose them");
    assert.deepEqual(accountBDelete.data, [], "Account B must not delete Account A's project");

    const accountAAfterAttacks = await restRequest(userAToken, selectPath);
    assert.equal(accountAAfterAttacks.status, 200);
    assert.equal(accountAAfterAttacks.data.length, 1, "Account A project must remain after Account B's attempts");
    assert.equal(accountAAfterAttacks.data[0].title, marker, "Account B must not alter Account A's project title");

    const forgedInsert = await restRequest(userBToken, "", {
      method: "POST",
      body: {
        owner_id: created.data[0].owner_id,
        title: `${marker}-forged`,
        language: "en",
        duration_seconds: 60,
        status: "created"
      }
    });
    assert.equal(forgedInsert.status, 403, "Account B must not create a row owned by Account A");
  } finally {
    if (projectId) {
      const cleanup = await restRequest(userAToken, `?id=eq.${encodeURIComponent(projectId)}`, { method: "DELETE" });
      assert.ok(cleanup.ok, "Account A test project cleanup must succeed");
    }
  }
});
