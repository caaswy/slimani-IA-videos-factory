import test from "node:test";
import assert from "node:assert/strict";
import { createSupabaseProductionStore } from "../src/supabase-production-store.js";

const planId = "11111111-1111-4111-8111-111111111111";
const projectId = "22222222-2222-4222-8222-222222222222";
const jobId = "33333333-3333-4333-8333-333333333333";

function response(ok, payload, status = 200) {
  return { ok, status, json: async () => payload };
}

test("loads only an approved plan with source_video_used false", async () => {
  let requested;
  const store = createSupabaseProductionStore({
    supabaseUrl: "https://example.supabase.co",
    serviceRoleKey: "server-secret",
    fetchImpl: async (url, options) => {
      requested = { url, options };
      return response(true, [{
        id: planId, project_id: projectId, title: "Topic", language: "en",
        duration_seconds: 30, narration: "Hello",
        scenes: [{ startSeconds: 0, endSeconds: 30, visualPrompt: "New scene" }],
        status: "approved", source_video_used: false
      }]);
    }
  });
  const plan = await store.loadApprovedPlan({ planId, projectId });
  assert.equal(plan.sourceVideoUsed, false);
  assert.match(requested.url, /status=eq\.approved/);
  assert.match(requested.url, /source_video_used=eq\.false/);
  assert.equal(requested.options.headers.authorization, "Bearer server-secret");
});

test("rejects missing or non-approved plans", async () => {
  const store = createSupabaseProductionStore({
    supabaseUrl: "https://example.supabase.co",
    serviceRoleKey: "server-secret",
    fetchImpl: async () => response(true, [])
  });
  await assert.rejects(store.loadApprovedPlan({ planId, projectId }), /APPROVED_SOURCE_FREE_PLAN_NOT_FOUND/);
});

test("uploads only MP4 byte streams to the private output bucket", async () => {
  let requested;
  const store = createSupabaseProductionStore({
    supabaseUrl: "https://example.supabase.co",
    serviceRoleKey: "server-secret",
    fetchImpl: async (url, options) => {
      requested = { url, options };
      return response(true, {});
    }
  });
  const bytes = new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112, 105, 115, 111, 109]);
  const path = await store.uploadOutput({ jobId, projectId, rendered: bytes });
  assert.equal(path, `outputs/${projectId}/${jobId}.mp4`);
  assert.match(requested.url, /production-outputs\/outputs\//);
  assert.equal(requested.options.headers["content-type"], "video/mp4");
  assert.equal(requested.options.headers["x-upsert"], "false");
});

test("rejects non-MP4 or oversized render output", async () => {
  const store = createSupabaseProductionStore({
    supabaseUrl: "https://example.supabase.co",
    serviceRoleKey: "server-secret",
    fetchImpl: async () => response(true, {})
  });
  await assert.rejects(store.uploadOutput({ jobId, projectId, rendered: new Uint8Array(20) }), /RENDERED_OUTPUT_IS_NOT_MP4/);
  await assert.rejects(store.uploadOutput({ jobId, projectId, rendered: new Uint8Array(524288001) }), /INVALID_RENDERED_MP4_BYTES/);
});
