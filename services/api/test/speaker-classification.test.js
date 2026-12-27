import test from "node:test";
import assert from "node:assert/strict";
import { createSupabaseProjectStore } from "../src/projects/supabase-project-store.js";

const userId = "11111111-1111-4111-8111-111111111111";
const projectId = "22222222-2222-4222-8222-222222222222";
const sourceVideoId = "44444444-4444-4444-8444-444444444444";
const analysisId = "33333333-3333-4333-8333-333333333333";

test("speaker category confirmation updates speaker and every matching dialogue segment", async () => {
  const calls = [];
  const fetchImpl = async (url, options = {}) => {
    calls.push({ url: String(url), options });
    if (options.method !== "PATCH") {
      const query = new URL(String(url)).searchParams;
      assert.equal(query.get("source_video_id"), `eq.${sourceVideoId}`);
    }
    if (options.method === "PATCH") {
      const body = JSON.parse(options.body);
      assert.equal(body.speakers[0].type, "woman");
      assert.equal(body.speakers[0].reviewRequired, false);
      assert.equal(body.dialogue_segments[0].speakerType, "woman");
      assert.equal(body.dialogue_segments[1].speakerType, "woman");
      assert.equal(body.dialogue_segments[2].speakerId, "speaker-2");
      return new Response(JSON.stringify([{ id: analysisId }]), { status: 200 });
    }
    return new Response(JSON.stringify([{
      id: analysisId,
      speakers: [{ id: "speaker-1", type: "unknown", reviewRequired: true }, { id: "speaker-2", type: "unknown", reviewRequired: true }],
      dialogue_segments: [
        { speakerId: "speaker-1", speakerType: "unknown", reviewRequired: true },
        { speakerId: "speaker-1", speakerType: "unknown", reviewRequired: true },
        { speakerId: "speaker-2", speakerType: "unknown", reviewRequired: true }
      ]
    }]), { status: 200 });
  };
  const store = createSupabaseProjectStore({
    supabaseUrl: "https://example.supabase.co",
    anonKey: "test-anon-key",
    fetchImpl
  });
  const result = await store.updateSourceVideoSpeakerType({
    userId, accessToken: "user-access-token", projectId, sourceVideoId,
    speakerId: "speaker-1", type: "woman"
  });
  assert.deepEqual(result, { speakerId: "speaker-1", type: "woman", updatedSegments: 2 });
  assert.equal(calls.length, 2);
  assert.equal(calls[1].options.method, "PATCH");
});

test("speaker category confirmation rejects unsupported labels before database access", async () => {
  let called = false;
  const store = createSupabaseProjectStore({
    supabaseUrl: "https://example.supabase.co",
    anonKey: "test-anon-key",
    fetchImpl: async () => { called = true; throw new Error("should not be called"); }
  });
  await assert.rejects(
    store.updateSourceVideoSpeakerType({
      userId, accessToken: "user-access-token", projectId, sourceVideoId,
      speakerId: "speaker-1", type: "unknown"
    }),
    /INVALID_SPEAKER_CLASSIFICATION/
  );
  assert.equal(called, false);
});
