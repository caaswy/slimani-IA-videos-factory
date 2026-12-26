import test from "node:test";
import assert from "node:assert/strict";
import {
  buildSpeakerDubbingPlan,
  correctSpeakerType
} from "../src/speaker-dubbing.js";

const voices = {
  man: { voiceId: "en-US-GuyNeural" },
  woman: { voiceId: "en-US-JennyNeural" },
  boy: { voiceId: "en-US-ChildBoyNeural" },
  girl: { voiceId: "en-US-ChildGirlNeural" }
};

test("speaker-aware plan keeps a stable voice for each speaker across turns", () => {
  const plan = buildSpeakerDubbingPlan({
    durationSeconds: 20,
    voiceProfiles: voices,
    speakers: [
      { id: "speaker-1", type: "man" },
      { id: "speaker-2", type: "woman" }
    ],
    segments: [
      { speakerId: "speaker-1", text: "Hello.", startSeconds: 1, endSeconds: 2 },
      { speakerId: "speaker-2", text: "Welcome.", startSeconds: 2.2, endSeconds: 3.5 },
      { speakerId: "speaker-1", text: "Thank you.", startSeconds: 4, endSeconds: 5 }
    ]
  });

  assert.equal(plan.mode, "speaker-aware");
  assert.equal(plan.requiresReview, false);
  assert.equal(plan.segments[0].voiceId, voices.man.voiceId);
  assert.equal(plan.segments[2].voiceId, voices.man.voiceId);
  assert.equal(plan.segments[1].voiceId, voices.woman.voiceId);
});

test("unknown speaker type is held for review instead of guessed", () => {
  const plan = buildSpeakerDubbingPlan({
    durationSeconds: 10,
    voiceProfiles: voices,
    speakers: [{ id: "speaker-unknown", type: "unknown" }],
    segments: [
      { speakerId: "speaker-unknown", text: "Unclear voice.", startSeconds: 0, endSeconds: 2 }
    ]
  });

  assert.equal(plan.requiresReview, true);
  assert.equal(plan.segments[0].voiceId, null);
  assert.equal(plan.segments[0].reviewRequired, true);
});

test("manual correction assigns the selected voice to every turn by that speaker", () => {
  const original = buildSpeakerDubbingPlan({
    durationSeconds: 10,
    voiceProfiles: voices,
    speakers: [{ id: "speaker-1", type: "unknown" }],
    segments: [
      { speakerId: "speaker-1", text: "First.", startSeconds: 0, endSeconds: 1 },
      { speakerId: "speaker-1", text: "Again.", startSeconds: 2, endSeconds: 3 }
    ]
  });
  const corrected = correctSpeakerType(original, "speaker-1", "girl", voices);

  assert.equal(corrected.requiresReview, false);
  assert.equal(corrected.speakers[0].type, "girl");
  assert.equal(corrected.segments[0].voiceId, voices.girl.voiceId);
  assert.equal(corrected.segments[1].voiceId, voices.girl.voiceId);
});

test("invalid, missing or out-of-range dialogue segments are rejected", () => {
  const base = {
    durationSeconds: 10,
    voiceProfiles: voices,
    speakers: [{ id: "speaker-1", type: "man" }]
  };
  assert.throws(() => buildSpeakerDubbingPlan({
    ...base,
    segments: [{ speakerId: "missing", text: "Hi", startSeconds: 0, endSeconds: 1 }]
  }), /INVALID_DUBBING_DIALOGUE_SEGMENT/);
  assert.throws(() => buildSpeakerDubbingPlan({
    ...base,
    segments: [{ speakerId: "speaker-1", text: "Hi", startSeconds: 0, endSeconds: 11 }]
  }), /INVALID_DUBBING_DIALOGUE_SEGMENT/);
});

test("voice profile identifiers must be validated before use", () => {
  assert.throws(() => buildSpeakerDubbingPlan({
    durationSeconds: 5,
    voiceProfiles: { ...voices, man: { voiceId: "not-a-voice" } },
    speakers: [{ id: "speaker-1", type: "man" }],
    segments: [{ speakerId: "speaker-1", text: "Hello", startSeconds: 0, endSeconds: 1 }]
  }), /DUBBING_VOICE_PROFILE_UNAVAILABLE/);
});
