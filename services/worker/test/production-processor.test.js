import test from "node:test";
import assert from "node:assert/strict";
import { createProductionProcessor } from "../src/production-processor.js";

const job = {
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  projectId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  planId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
  sourceVideoUsed: false
};
const plan = {
  id: job.planId,
  projectId: job.projectId,
  status: "approved",
  sourceVideoUsed: false,
  title: "Ocean mysteries",
  language: "en",
  durationSeconds: 30,
  narration: "An engaging narration.",
  scenes: [
    { number: 1, startSeconds: 0, endSeconds: 15, visualPrompt: "Original ocean scene" },
    { number: 2, startSeconds: 15, endSeconds: 30, visualPrompt: "Original underwater scene" }
  ]
};

function dependencies(overrides = {}) {
  const calls = [];
  return {
    calls,
    loadApprovedPlan: async args => { calls.push(["load", args]); return plan; },
    generateSceneVisual: async args => { calls.push(["visual", args]); return { image: args.sceneNumber }; },
    generateNarrationAudio: async args => { calls.push(["audio", args]); return { audio: true }; },
    renderMp4: async args => { calls.push(["render", args]); return { mp4: true }; },
    uploadOutput: async args => { calls.push(["upload", args]); return `outputs/${job.projectId}/${job.id}.mp4`; },
    ...overrides
  };
}

test("production processor generates original visuals, narration, MP4 and uploads output", async () => {
  const deps = dependencies();
  const updates = [];
  const heartbeats = [];
  const processJob = createProductionProcessor(deps);
  const result = await processJob(job, {
    reportProgress: async update => updates.push(update),
    heartbeat: async () => heartbeats.push(true)
  });

  assert.equal(result.outputStoragePath, `outputs/${job.projectId}/${job.id}.mp4`);
  assert.equal(deps.calls.filter(call => call[0] === "visual").length, 2);
  assert.equal(deps.calls.find(call => call[0] === "audio")[1].text, plan.narration);
  assert.equal(deps.calls.find(call => call[0] === "render")[1].format, "mp4");
  assert.deepEqual(updates.map(update => update.currentStep), ["visuals", "visuals", "audio", "render", "render"]);
  assert.equal(heartbeats.length, 1);
  assert.equal("sourceVideo" in deps.calls.find(call => call[0] === "render")[1], false);
});

test("processor rejects plans that could use the uploaded source video", async () => {
  const deps = dependencies({
    loadApprovedPlan: async () => ({ ...plan, sourceVideoUsed: true })
  });
  const processJob = createProductionProcessor(deps);
  await assert.rejects(
    processJob(job, { reportProgress: async () => {}, heartbeat: async () => {} }),
    /APPROVED_SOURCE_FREE_PLAN_REQUIRED/
  );
  assert.equal(deps.calls.some(call => call[0] === "visual"), false);
});

test("processor rejects an unapproved plan before calling generation providers", async () => {
  const deps = dependencies({
    loadApprovedPlan: async () => ({ ...plan, status: "draft" })
  });
  const processJob = createProductionProcessor(deps);
  await assert.rejects(
    processJob(job, { reportProgress: async () => {}, heartbeat: async () => {} }),
    /APPROVED_SOURCE_FREE_PLAN_REQUIRED/
  );
  assert.equal(deps.calls.some(call => call[0] === "visual"), false);
});

test("processor rejects timeline gaps before calling image or audio providers", async () => {
  const brokenPlan = {
    ...plan,
    scenes: [
      plan.scenes[0],
      { ...plan.scenes[1], startSeconds: 16 }
    ]
  };
  const deps = dependencies({ loadApprovedPlan: async () => brokenPlan });
  const processJob = createProductionProcessor(deps);
  await assert.rejects(
    processJob(job, { reportProgress: async () => {}, heartbeat: async () => {} }),
    /INVALID_PRODUCTION_SCENE_TIMELINE/
  );
  assert.equal(deps.calls.some(call => call[0] === "visual"), false);
  assert.equal(deps.calls.some(call => call[0] === "audio"), false);
});

test("processor rejects timelines that do not cover the full video duration", async () => {
  const shortPlan = {
    ...plan,
    scenes: [
      plan.scenes[0],
      { ...plan.scenes[1], endSeconds: 29 }
    ]
  };
  const deps = dependencies({ loadApprovedPlan: async () => shortPlan });
  const processJob = createProductionProcessor(deps);
  await assert.rejects(
    processJob(job, { reportProgress: async () => {}, heartbeat: async () => {} }),
    /INVALID_PRODUCTION_SCENE_TIMELINE/
  );
  assert.equal(deps.calls.some(call => call[0] === "visual"), false);
});

test("processor fails if a provider returns no MP4 output", async () => {
  const deps = dependencies({ renderMp4: async () => null });
  const processJob = createProductionProcessor(deps);
  await assert.rejects(
    processJob(job, { reportProgress: async () => {}, heartbeat: async () => {} }),
    /MP4_RENDER_FAILED/
  );
});

test("processor refuses missing provider functions at startup", () => {
  const deps = dependencies();
  delete deps.renderMp4;
  assert.throws(() => createProductionProcessor(deps), /PRODUCTION_PROVIDER_MISSING_RENDERMP4/);
});


test("processor creates one stable speaker voice clip per translated dialogue segment and passes timing to renderer", async () => {
  const speakerPlan = {
    ...plan,
    analysisId: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
    speakers: [{ id: "speaker-1", type: "man", reviewRequired: false }],
    dialogueSegments: [
      { speakerId: "speaker-1", text: "First translated line.", startSeconds: 1, endSeconds: 2 },
      { speakerId: "speaker-1", text: "Second translated line.", startSeconds: 4, endSeconds: 5 }
    ]
  };
  const clips = [];
  const deps = dependencies({
    loadApprovedPlan: async () => speakerPlan,
    speakerVoiceProfiles: { en: { man: { voiceId: "en-US-ChristopherNeural" } } },
    generateDialogueAudio: async args => {
      clips.push(args);
      return { bytes: new Uint8Array(16), mimeType: "audio/mpeg" };
    }
  });
  const processJob = createProductionProcessor(deps);
  await processJob(job, { reportProgress: async () => {}, heartbeat: async () => {} });
  assert.equal(clips.length, 2);
  assert.equal(clips[0].voiceId, clips[1].voiceId);
  const rendered = deps.calls.find(call => call[0] === "render")[1];
  assert.equal(rendered.audio, null);
  assert.equal(deps.calls.some(call => call[0] === "audio"), false);
  assert.deepEqual(rendered.dialogueAudio.map(item => [item.startSeconds, item.endSeconds]), [[1, 2], [4, 5]]);
});

test("processor blocks speaker dubbing when voice classification still requires review", async () => {
  const speakerPlan = {
    ...plan,
    analysisId: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
    speakers: [{ id: "speaker-1", type: "unknown", reviewRequired: true }],
    dialogueSegments: [{ speakerId: "speaker-1", text: "Unclear line.", startSeconds: 1, endSeconds: 2 }]
  };
  const deps = dependencies({
    loadApprovedPlan: async () => speakerPlan,
    speakerVoiceProfiles: { en: {} },
    generateDialogueAudio: async () => ({ bytes: new Uint8Array(16), mimeType: "audio/mpeg" })
  });
  const processJob = createProductionProcessor(deps);
  await assert.rejects(
    processJob(job, { reportProgress: async () => {}, heartbeat: async () => {} }),
    /SPEAKER_CLASSIFICATION_REVIEW_REQUIRED/
  );
  assert.equal(deps.calls.some(call => call[0] === "visual"), false);
});