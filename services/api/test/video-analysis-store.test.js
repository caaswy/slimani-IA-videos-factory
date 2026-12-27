import test from "node:test";
import assert from "node:assert/strict";
import { createSupabaseProjectStore } from "../src/projects/supabase-project-store.js";

const ownerId = "7c8e8d1a-0f42-4b2a-8e31-10a6a5a9f321";
const projectId = "5eab4fd9-bf67-4d14-89b4-8a2f2df4ac11";
const sourceVideoId = "a28e6d2a-9308-48db-8d2f-1d87d21e1a2a";

test("source analysis queue validates ownership before inserting a queued job", async () => {
  const calls = [];
  const store = createSupabaseProjectStore({
    supabaseUrl: "https://example.supabase.co",
    anonKey: "anon",
    fetchImpl: async (url, options = {}) => {
      calls.push({ url: new URL(url), options, body: options.body ? JSON.parse(options.body) : null });
      if (calls.length === 1) return new Response(JSON.stringify([{ id: sourceVideoId }]), { status: 200 });
      return new Response(JSON.stringify([{
        id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
        project_id: projectId, source_video_id: sourceVideoId,
        status: "queued", created_at: "2026-12-25T12:00:00.000Z"
      }]), { status: 201 });
    }
  });
  const result = await store.createSourceVideoAnalysis({
    userId: ownerId, accessToken: "user-jwt", projectId, sourceVideoId
  });
  assert.equal(calls.length, 2);
  assert.equal(calls[0].url.pathname, "/rest/v1/source_videos");
  assert.equal(calls[0].url.searchParams.get("owner_id"), `eq.${ownerId}`);
  assert.equal(calls[0].url.searchParams.get("project_id"), `eq.${projectId}`);
  assert.equal(calls[1].url.pathname, "/rest/v1/video_analyses");
  assert.deepEqual(calls[1].body, {
    owner_id: ownerId, project_id: projectId, source_video_id: sourceVideoId, status: "queued"
  });
  assert.equal(calls[1].options.headers.authorization, "Bearer user-jwt");
  assert.equal(result.status, "queued");
});

test("source analysis queue refuses a source video not owned by the signed-in user", async () => {
  let calls = 0;
  const store = createSupabaseProjectStore({
    supabaseUrl: "https://example.supabase.co", anonKey: "anon",
    fetchImpl: async () => { calls += 1; return new Response("[]", { status: 200 }); }
  });
  await assert.rejects(store.createSourceVideoAnalysis({
    userId: ownerId, accessToken: "user-jwt", projectId, sourceVideoId
  }), error => error.message === "SOURCE_VIDEO_NOT_FOUND" && error.statusCode === 404);
  assert.equal(calls, 1);
});

test("source analysis result is read only for the authenticated owner and project", async () => {
  let requestedUrl;
  const store = createSupabaseProjectStore({
    supabaseUrl: "https://example.supabase.co", anonKey: "anon",
    fetchImpl: async url => {
      requestedUrl = new URL(url);
      return new Response(JSON.stringify([{
        id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
        project_id: projectId, source_video_id: sourceVideoId, status: "completed",
        transcript: "A sufficiently long transcript from the source video.",
        detected_language: "en",
        dialogue_segments: [
          { segmentIndex: 1, speakerId: "speaker-1", speakerType: "unknown",
            reviewRequired: true, text: "Hello there.", startSeconds: 1.2, endSeconds: 2.4 }
        ],
        speakers: [{ id: "speaker-1", type: "unknown", reviewRequired: true }],
        diarization_status: "available",
        visual_summary: "A person walking outdoors.",
        frames: [{ timestampSeconds: 3, caption: "A person walking outdoors." }],
        error_code: null, created_at: "2026-12-25T12:00:00.000Z",
        started_at: "2026-12-25T12:01:00.000Z", completed_at: "2026-12-25T12:02:00.000Z"
      }]), { status: 200 });
    }
  });
  const analysis = await store.getSourceVideoAnalysis({
    userId: ownerId, accessToken: "user-jwt", projectId
  });
  assert.equal(requestedUrl.pathname, "/rest/v1/video_analyses");
  assert.equal(requestedUrl.searchParams.get("owner_id"), `eq.${ownerId}`);
  assert.equal(requestedUrl.searchParams.get("project_id"), `eq.${projectId}`);
  assert.equal(analysis.status, "completed");
  assert.equal(analysis.detectedLanguage, "en");
  assert.equal(analysis.dialogueSegments.length, 1);
  assert.equal(analysis.dialogueSegments[0].speakerId, "speaker-1");
  assert.equal(analysis.dialogueSegments[0].startSeconds, 1.2);
  assert.equal(analysis.speakers[0].type, "unknown");
  assert.equal(analysis.diarizationStatus, "available");
  assert.equal(analysis.frames.length, 1);
});
