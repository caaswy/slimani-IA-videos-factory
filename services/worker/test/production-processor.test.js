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


test("processor accepts a dynamically planned storyboard with more than ten scenes", async () => {
  const scenes = Array.from({ length: 12 }, (_, index) => ({
    number: index + 1,
    startSeconds: index * 2.5,
    endSeconds: (index + 1) * 2.5,
    visualPrompt: `Original scene ${index + 1}`
  }));
  const dynamicPlan = { ...plan, scenes };
  const deps = dependencies({ loadApprovedPlan: async () => dynamicPlan });
  const processJob = createProductionProcessor(deps);

  const result = await processJob(job, {
    reportProgress: async () => {},
    heartbeat: async () => {}
  });

  assert.equal(result.outputStoragePath, `outputs/${job.projectId}/${job.id}.mp4`);
  assert.equal(deps.calls.filter(call => call[0] === "visual").length, 12);
});

test("processor rejects an excessive storyboard above the defensive safety limit", async () => {
  const scenes = Array.from({ length: 301 }, (_, index) => ({
    number: index + 1,
    startSeconds: index,
    endSeconds: index + 1,
    visualPrompt: `Original scene ${index + 1}`
  }));
  const deps = dependencies({
    loadApprovedPlan: async () => ({ ...plan, durationSeconds: 301, scenes })
  });
  const processJob = createProductionProcessor(deps);

  await assert.rejects(
    processJob(job, {
      reportProgress: async () => {},
      heartbeat: async () => {}
    }),
    /APPROVED_SOURCE_FREE_PLAN_REQUIRED/
  );
  assert.equal(deps.calls.some(call => call[0] === "visual"), false);
});
