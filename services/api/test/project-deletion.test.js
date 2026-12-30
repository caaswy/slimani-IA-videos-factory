import test from "node:test";
import assert from "node:assert/strict";
import { createSupabaseProjectStore } from "../src/projects/supabase-project-store.js";

const userId = "7c8e8d1a-0f42-4b2a-8e31-10a6a5a9f321";
const projectId = "5eab4fd9-bf67-4d14-89b4-8a2f2df4ac11";
const videoObject = "a28e6d2a-9308-48db-8d2f-1d87d21e1a2a.mp4";
const jobId = "66666666-6666-4666-8666-666666666666";

test("project deletion removes all project storage objects before cascading database records", async () => {
  const calls = [];
  const store = createSupabaseProjectStore({
    supabaseUrl: "https://example.supabase.co",
    anonKey: "public-test-key",
    fetchImpl: async (url, options = {}) => {
      const parsed = new URL(url);
      calls.push({ url: String(url), method: options.method || "GET", body: options.body ? JSON.parse(options.body) : null, headers: options.headers });
      if (parsed.pathname === "/rest/v1/rpc/reserve_project_deletion") return new Response("true", { status: 200 });
      if (parsed.pathname === "/rest/v1/rpc/release_project_deletion") return new Response("true", { status: 200 });
      if (parsed.pathname === "/rest/v1/projects" && (options.method || "GET") === "GET") {
        return new Response(JSON.stringify([{ id: projectId }]), { status: 200 });
      }
      if (parsed.pathname === "/rest/v1/source_videos") {
        return new Response(JSON.stringify([{ storage_path: `${userId}/${projectId}/${videoObject}` }]), { status: 200 });
      }
      if (parsed.pathname === "/rest/v1/source_texts") return new Response("[]", { status: 200 });
      if (parsed.pathname === "/rest/v1/production_jobs") {
        return new Response(JSON.stringify([{ id: jobId, status: "completed", output_storage_path: `outputs/${projectId}/${jobId}.mp4` }]), { status: 200 });
      }
      if (parsed.pathname === "/storage/v1/object/list/source-videos") {
        return new Response(JSON.stringify([{ name: videoObject, id: "storage-object-1" }]), { status: 200 });
      }
      if (parsed.pathname === "/storage/v1/object/list/source-texts") return new Response("[]", { status: 200 });
      if (parsed.pathname === "/storage/v1/object/list/production-outputs") {
        return new Response(JSON.stringify([{ name: `${jobId}.mp4`, id: "storage-object-2" }]), { status: 200 });
      }
      if (parsed.pathname === "/storage/v1/object/source-videos" || parsed.pathname === "/storage/v1/object/production-outputs") {
        return new Response("{}", { status: 200 });
      }
      if (parsed.pathname === "/rest/v1/projects" && options.method === "DELETE") {
        return new Response(JSON.stringify([{ id: projectId }]), { status: 200 });
      }
      throw new Error(`Unexpected request: ${parsed.pathname}`);
    }
  });

  const result = await store.deleteProject({ userId, accessToken: "verified-user-token", projectId });

  assert.deepEqual(result, { id: projectId, deletedSourceFiles: 1, deletedOutputFiles: 1 });
  assert.equal(calls.length, 11);
  assert.equal(calls[0].url.endsWith("/rest/v1/rpc/reserve_project_deletion"), true);
  const sourceRemoval = calls.find(call => call.url.endsWith("/storage/v1/object/source-videos"));
  const outputRemoval = calls.find(call => call.url.endsWith("/storage/v1/object/production-outputs"));
  const projectRemoval = calls.find(call => call.url.includes("/rest/v1/projects?") && call.method === "DELETE");
  assert.deepEqual(sourceRemoval.body, { prefixes: [`${userId}/${projectId}/${videoObject}`] });
  assert.deepEqual(outputRemoval.body, { prefixes: [`outputs/${projectId}/${jobId}.mp4`] });
  assert.ok(calls.indexOf(sourceRemoval) < calls.indexOf(projectRemoval));
  assert.ok(calls.indexOf(outputRemoval) < calls.indexOf(projectRemoval));
  for (const call of calls) {
    assert.equal(call.headers.apikey, "public-test-key");
    assert.equal(call.headers.authorization, "Bearer verified-user-token");
  }
});

test("project deletion keeps database records when cloud storage listing fails", async () => {
  let projectDeleteCalled = false;
  const store = createSupabaseProjectStore({
    supabaseUrl: "https://example.supabase.co",
    anonKey: "public-test-key",
    fetchImpl: async (url, options = {}) => {
      const parsed = new URL(url);
      if (parsed.pathname === "/rest/v1/rpc/reserve_project_deletion") return new Response("true", { status: 200 });
      if (parsed.pathname === "/rest/v1/rpc/release_project_deletion") return new Response("true", { status: 200 });
      if (parsed.pathname === "/rest/v1/projects" && (options.method || "GET") === "GET") {
        return new Response(JSON.stringify([{ id: projectId }]), { status: 200 });
      }
      if (parsed.pathname === "/rest/v1/source_videos") return new Response("[]", { status: 200 });
      if (parsed.pathname === "/rest/v1/source_texts") return new Response("[]", { status: 200 });
      if (parsed.pathname === "/rest/v1/production_jobs") return new Response("[]", { status: 200 });
      if (parsed.pathname.startsWith("/storage/v1/object/list/")) return new Response("{}", { status: 503 });
      if (parsed.pathname === "/rest/v1/projects" && options.method === "DELETE") projectDeleteCalled = true;
      throw new Error("Unexpected request");
    }
  });

  await assert.rejects(
    store.deleteProject({ userId, accessToken: "verified-user-token", projectId }),
    error => error.message === "PROJECT_STORAGE_LIST_FAILED" && error.statusCode === 503
  );
  assert.equal(projectDeleteCalled, false);
});


test("project deletion is rejected atomically while a production job is active", async () => {
  const calls = [];
  const store = createSupabaseProjectStore({
    supabaseUrl: "https://example.supabase.co",
    anonKey: "public-test-key",
    fetchImpl: async (url, options = {}) => {
      calls.push(String(url));
      if (new URL(url).pathname === "/rest/v1/rpc/reserve_project_deletion") {
        return new Response("false", { status: 200 });
      }
      throw new Error("No storage or project operation is allowed for an active job");
    }
  });

  await assert.rejects(
    store.deleteProject({ userId, accessToken: "verified-user-token", projectId }),
    error => error.message === "PROJECT_HAS_ACTIVE_PRODUCTION" && error.statusCode === 409
  );
  assert.equal(calls.length, 1);
  assert.ok(calls[0].endsWith("/rest/v1/rpc/reserve_project_deletion"));
});

test("project deletion rejects invalid IDs before contacting Supabase", async () => {
  let calls = 0;
  const store = createSupabaseProjectStore({
    supabaseUrl: "https://example.supabase.co",
    anonKey: "public-test-key",
    fetchImpl: async () => { calls += 1; return new Response("[]", { status: 200 }); }
  });
  await assert.rejects(
    store.deleteProject({ userId, accessToken: "token", projectId: "not-a-uuid" }),
    error => error.message === "INVALID_PROJECT_REFERENCE" && error.statusCode === 400
  );
  assert.equal(calls, 0);
});


test("database guard checks every job update, not only project reassignment", async () => {
  const { readFile } = await import("node:fs/promises");
  const { fileURLToPath } = await import("node:url");
  const migrationPath = new URL("../../../supabase/migrations/202612250012_guard_project_deletion_during_production.sql", import.meta.url);
  const migration = await readFile(fileURLToPath(migrationPath), "utf8");
  assert.match(migration, /before insert or update on public\.production_jobs/i);
  assert.doesNotMatch(migration, /before insert or update of project_id on public\.production_jobs/i);
  assert.match(migration, /where p\.id = new\.project_id\s+for update/i);
  assert.match(migration, /if not found or project_is_deleting then/i);
});
