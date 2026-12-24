import test from "node:test";
import assert from "node:assert/strict";
import { createSupabaseProjectStore } from "../src/projects/supabase-project-store.js";

const userId = "7c8e8d1a-0f42-4b2a-8e31-10a6a5a9f321";
const projectRow = {
  id: "5eab4fd9-bf67-4d14-89b4-8a2f2df4ac11",
  title: "Test project",
  language: "en",
  duration_seconds: 60,
  status: "created",
  created_at: "2026-12-23T12:00:00.000Z",
  updated_at: "2026-12-23T12:00:00.000Z"
};

test("project creation derives owner from verified identity and forwards the user's JWT", async () => {
  let call;
  const store = createSupabaseProjectStore({
    supabaseUrl: "https://example.supabase.co",
    anonKey: "public-test-key",
    fetchImpl: async (url, options) => {
      call = { url, options, body: JSON.parse(options.body) };
      return new Response(JSON.stringify([projectRow]), { status: 201 });
    }
  });
  const project = await store.create({
    userId, accessToken: "verified-user-token", title: "Test project", durationSeconds: 60
  });
  assert.equal(call.url, "https://example.supabase.co/rest/v1/projects");
  assert.equal(call.options.headers.authorization, "Bearer verified-user-token");
  assert.equal(call.options.headers.apikey, "public-test-key");
  assert.equal(call.body.owner_id, userId);
  assert.equal(project.durationSeconds, 60);
  assert.equal(project.id, projectRow.id);
});

test("project list is explicitly scoped to the verified user", async () => {
  let requestedUrl;
  const store = createSupabaseProjectStore({
    supabaseUrl: "https://example.supabase.co",
    anonKey: "public-test-key",
    fetchImpl: async (url) => {
      requestedUrl = new URL(url);
      return new Response(JSON.stringify([projectRow]), { status: 200 });
    }
  });
  const projects = await store.list({ userId, accessToken: "verified-user-token" });
  assert.equal(requestedUrl.searchParams.get("owner_id"), `eq.${userId}`);
  assert.equal(projects.length, 1);
  assert.equal(projects[0].title, "Test project");
});

test("project store rejects unverified identities and hides upstream response bodies", async () => {
  const store = createSupabaseProjectStore({
    supabaseUrl: "https://example.supabase.co",
    anonKey: "public-test-key",
    fetchImpl: async () => new Response("private database details", { status: 500 })
  });
  await assert.rejects(store.list({ userId: "not-a-uuid", accessToken: "token" }), /VERIFIED_USER_REQUIRED/);
  await assert.rejects(store.list({ userId, accessToken: "token" }),
    (error) => error.statusCode === 503 && !error.message.includes("private"));
});


test("source video metadata is registered under the verified owner and project", async () => {
  const sourceRow = {
    id: "a28e6d2a-9308-48db-8d2f-1d87d21e1a2a",
    project_id: projectRow.id,
    file_name: "sample.mp4",
    mime_type: "video/mp4",
    size_bytes: 1024,
    purpose: "topic-analysis-only",
    created_at: "2026-12-24T10:00:00.000Z"
  };
  let call;
  const store = createSupabaseProjectStore({
    supabaseUrl: "https://example.supabase.co",
    anonKey: "public-test-key",
    fetchImpl: async (url, options) => {
      call = { url, options, body: JSON.parse(options.body) };
      return new Response(JSON.stringify([sourceRow]), { status: 201 });
    }
  });
  const result = await store.registerSourceVideo({
    userId,
    accessToken: "verified-user-token",
    projectId: projectRow.id,
    storagePath: `${userId}/${projectRow.id}/a28e6d2a-9308-48db-8d2f-1d87d21e1a2a.mp4`,
    fileName: "sample.mp4",
    mimeType: "video/mp4",
    sizeBytes: 1024
  });
  assert.equal(call.url, "https://example.supabase.co/rest/v1/source_videos");
  assert.equal(call.options.headers.authorization, "Bearer verified-user-token");
  assert.equal(call.body.owner_id, userId);
  assert.equal(call.body.project_id, projectRow.id);
  assert.equal(call.body.purpose, "topic-analysis-only");
  assert.equal(result.projectId, projectRow.id);
});

test("source video metadata rejects unsafe paths and oversized files", async () => {
  const store = createSupabaseProjectStore({
    supabaseUrl: "https://example.supabase.co",
    anonKey: "public-test-key",
    fetchImpl: async () => { throw new Error("must not call upstream"); }
  });
  await assert.rejects(store.registerSourceVideo({
    userId, accessToken: "token", projectId: projectRow.id,
    storagePath: "../private.mp4", fileName: "private.mp4",
    mimeType: "video/mp4", sizeBytes: 100
  }), /INVALID_SOURCE_VIDEO_METADATA/);
  await assert.rejects(store.registerSourceVideo({
    userId, accessToken: "token", projectId: projectRow.id,
    storagePath: `${userId}/${projectRow.id}/a28e6d2a-9308-48db-8d2f-1d87d21e1a2a.mp4`,
    fileName: "large.mp4", mimeType: "video/mp4", sizeBytes: 52428801
  }), /INVALID_SOURCE_VIDEO_METADATA/);
});
