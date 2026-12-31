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

function endpoint(table = "projects") {
  return `${supabaseBase()}/rest/v1/${table}`;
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

async function restRequest(token, table, path = "", { method = "GET", body } = {}) {
  const response = await fetch(`${endpoint(table)}${path}`, {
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

async function storageRequest(token, objectPath, { method = "GET", body } = {}) {
  const response = await fetch(`${supabaseBase()}/storage/v1/object/${objectPath}`, {
    method,
    headers: {
      apikey: anonKey,
      authorization: `Bearer ${token}`,
      ...(body ? { "content-type": "video/mp4" } : {})
    },
    ...(body ? { body } : {}),
    signal: AbortSignal.timeout(10000)
  });
  return { status: response.status, ok: response.ok, bytes: response.ok ? await response.arrayBuffer() : null };
}

test("live Supabase RLS isolates project, plan, job and source-file access between two users", {
  skip: !configured && "Set SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_TEST_USER_A_TOKEN and SUPABASE_TEST_USER_B_TOKEN to run the live two-account test"
}, async () => {
  assert.notEqual(userAToken, userBToken, "Use two distinct test-account access tokens");

  const marker = `rls-isolation-${randomUUID()}`;
  const userAId = await getAuthenticatedUserId(userAToken);
  const userBId = await getAuthenticatedUserId(userBToken);
  assert.notEqual(userAId, userBId, "Tokens must belong to two distinct Supabase users");
  let projectId;
  let sourceObjectPath;

  try {
    const created = await restRequest(userAToken, "projects", "", {
      method: "POST",
      body: { owner_id: userAId, title: marker, language: "en", duration_seconds: 60, status: "created" }
    });
    assert.equal(created.status, 201, "Account A must be able to create its own project");
    assert.ok(Array.isArray(created.data) && created.data.length === 1);
    projectId = created.data[0].id;
    assert.ok(projectId);

    const projectSelect = `?select=id,title&id=eq.${encodeURIComponent(projectId)}`;
    const bProjectRead = await restRequest(userBToken, "projects", projectSelect);
    assert.equal(bProjectRead.status, 200);
    assert.deepEqual(bProjectRead.data, [], "Account B must not read Account A's project");

    const bProjectUpdate = await restRequest(userBToken, "projects", `?id=eq.${projectId}`, {
      method: "PATCH", body: { title: `${marker}-tampered` }
    });
    assert.ok(bProjectUpdate.ok);
    assert.deepEqual(bProjectUpdate.data, [], "Account B must not update Account A's project");

    const bProjectDelete = await restRequest(userBToken, "projects", `?id=eq.${projectId}`, { method: "DELETE" });
    assert.ok(bProjectDelete.ok);
    assert.deepEqual(bProjectDelete.data, [], "Account B must not delete Account A's project");

    const forgedProject = await restRequest(userBToken, "projects", "", {
      method: "POST",
      body: { owner_id: userAId, title: `${marker}-forged`, language: "en", duration_seconds: 60, status: "created" }
    });
    assert.equal(forgedProject.status, 403, "Account B must not create a project owned by Account A");

    const planCreated = await restRequest(userAToken, "production_plans", "", {
      method: "POST",
      body: {
        owner_id: userAId, project_id: projectId, title: marker, language: "en",
        duration_seconds: 60, narration: "A test narration for access control.",
        scenes: [{ id: "scene-1", durationSeconds: 60 }], status: "draft", source_video_used: false
      }
    });
    assert.equal(planCreated.status, 201, "Account A must create its own draft plan");
    const planId = planCreated.data[0].id;

    const bPlanRead = await restRequest(userBToken, "production_plans", `?select=id&id=eq.${planId}`);
    assert.equal(bPlanRead.status, 200);
    assert.deepEqual(bPlanRead.data, [], "Account B must not read Account A's plan");

    const bPlanApproval = await restRequest(userBToken, "production_plans", `?id=eq.${planId}`, {
      method: "PATCH", body: { status: "approved" }
    });
    assert.ok(bPlanApproval.ok);
    assert.deepEqual(bPlanApproval.data, [], "Account B must not approve Account A's plan");

    const ownerPlanApproval = await restRequest(userAToken, "production_plans", `?id=eq.${planId}`, {
      method: "PATCH", body: { status: "approved" }
    });
    assert.equal(ownerPlanApproval.status, 200, "Account A may approve its own plan");

    const planFieldEscalation = await restRequest(userAToken, "production_plans", `?id=eq.${planId}`, {
      method: "PATCH", body: { owner_id: userBId }
    });
    assert.ok(!planFieldEscalation.ok, "Authenticated users must not change plan ownership");

    const jobCreated = await restRequest(userAToken, "production_jobs", "", {
      method: "POST",
      body: {
        owner_id: userAId, project_id: projectId, plan_id: planId,
        status: "queued", current_step: "queued", progress: 0, source_video_used: false
      }
    });
    assert.equal(jobCreated.status, 201, "Account A must queue a job for its approved plan");
    const jobId = jobCreated.data[0].id;

    const bJobRead = await restRequest(userBToken, "production_jobs", `?select=id&id=eq.${jobId}`);
    assert.equal(bJobRead.status, 200);
    assert.deepEqual(bJobRead.data, [], "Account B must not read Account A's job");

    const bJobTamper = await restRequest(userBToken, "production_jobs", `?id=eq.${jobId}`, {
      method: "PATCH", body: { status: "completed", progress: 100, output_storage_path: "forged.mp4" }
    });
    assert.ok(!bJobTamper.ok, "Account B must not change worker-owned job state");

    const ownerJobTamper = await restRequest(userAToken, "production_jobs", `?id=eq.${jobId}`, {
      method: "PATCH", body: { status: "completed", progress: 100, output_storage_path: "forged.mp4" }
    });
    assert.ok(!ownerJobTamper.ok, "Even the project owner must not forge worker-owned job state");

    const ownerJobRead = await restRequest(userAToken, "production_jobs", `?select=id,status,progress&id=eq.${jobId}`);
    assert.equal(ownerJobRead.status, 200);
    assert.deepEqual(ownerJobRead.data, [{ id: jobId, status: "queued", progress: 0 }],
      "Job must remain queued after unauthorized state-change attempts");

    sourceObjectPath = `${userAId}/${projectId}/${randomUUID()}.mp4`;
    const upload = await storageRequest(userAToken, `source-videos/${sourceObjectPath}`, {
      method: "POST", body: new Uint8Array([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70])
    });
    assert.equal(upload.status, 200, "Account A must upload into its own private project folder");

    const bDownload = await storageRequest(userBToken, `source-videos/${sourceObjectPath}`);
    assert.ok(!bDownload.ok, "Account B must not download Account A's source video");

    const bDelete = await storageRequest(userBToken, `source-videos/${sourceObjectPath}`, { method: "DELETE" });
    assert.ok(!bDelete.ok, "Account B must not delete Account A's source video");

    const ownerDownload = await storageRequest(userAToken, `source-videos/${sourceObjectPath}`);
    assert.equal(ownerDownload.status, 200, "Account A must be able to read its own source video");
    assert.equal(ownerDownload.bytes.byteLength, 8);

    const ownerDelete = await storageRequest(userAToken, `source-videos/${sourceObjectPath}`, { method: "DELETE" });
    assert.equal(ownerDelete.status, 200, "Account A must be able to clean up its own test object");

    const ownerProjectAfterAttacks = await restRequest(userAToken, "projects", projectSelect);
    assert.equal(ownerProjectAfterAttacks.status, 200);
    assert.equal(ownerProjectAfterAttacks.data.length, 1);
    assert.equal(ownerProjectAfterAttacks.data[0].title, marker);
  } finally {
    if (sourceObjectPath) {
      await storageRequest(userAToken, `source-videos/${sourceObjectPath}`, { method: "DELETE" });
    }
    if (projectId) {
      const cleanup = await restRequest(userAToken, "projects", `?id=eq.${encodeURIComponent(projectId)}`, { method: "DELETE" });
      assert.ok(cleanup.ok, "Account A test project cleanup must succeed");
    }
  }
});
