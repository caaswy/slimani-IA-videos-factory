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
