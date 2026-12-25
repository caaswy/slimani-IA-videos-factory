import test from "node:test";
import assert from "node:assert/strict";
import { createDraftProductionPlan } from "../src/mock-production-planner.js";

test("draft plan uses English narration and only newly described scenes", () => {
  const plan = createDraftProductionPlan({ title: "The hidden history of the ocean", durationSeconds: 60 });
  assert.equal(plan.status, "draft_preview");
  assert.equal(plan.language, "en");
  assert.equal(plan.sourceVideoUsed, false);
  assert.equal(plan.requiresUserApproval, true);
  assert.equal(plan.scenes.length, 4);
  assert.match(plan.narration, /hidden history of the ocean/i);
  assert.ok(plan.scenes.every(scene => scene.visualPrompt.includes("entirely original")));
  assert.match(plan.notice, /not factual AI research/i);
});

test("scene prompts use varied cinematic shot design and consistent visual direction", () => {
  const plan = createDraftProductionPlan({ title: "The hidden history of the ocean", durationSeconds: 60 });
  assert.match(plan.scenes[0].visualPrompt, /wide establishing shot/);
  assert.match(plan.scenes[1].visualPrompt, /environmental wide shot/);
  assert.match(plan.scenes[2].visualPrompt, /visual metaphor/);
  assert.ok(plan.scenes.every(scene => scene.visualPrompt.includes("coherent visual identity")));
  assert.ok(plan.scenes.every(scene => scene.visualPrompt.includes("No captions")));
  assert.notEqual(plan.scenes[0].visualPrompt, plan.scenes[1].visualPrompt);
});

test("draft plan rejects empty titles and invalid durations", () => {
  assert.throws(() => createDraftProductionPlan({ title: " " }), /PROJECT_TITLE_REQUIRED/);
  assert.throws(() => createDraftProductionPlan({ title: "Topic", durationSeconds: 0 }), /INVALID_DURATION/);
  assert.throws(() => createDraftProductionPlan({ title: "Topic", durationSeconds: 901 }), /INVALID_DURATION/);
});

test("draft plan caps scene count for long projects", () => {
  const plan = createDraftProductionPlan({ title: "A topic", durationSeconds: 900 });
  assert.equal(plan.scenes.length, 10);
  assert.equal(plan.scenes[0].startSeconds, 0);
  assert.equal(plan.scenes.at(-1).endSeconds, 900);
});


test("topic-aware scripts use distinct documentary structures without inventing specific facts", () => {
  const history = createDraftProductionPlan({ title: "The hidden history of Rome", durationSeconds: 60 });
  const science = createDraftProductionPlan({ title: "How the human brain works", durationSeconds: 60 });
  assert.match(history.narration, /moment that changed the course of history/i);
  assert.match(history.narration, /world we inherit/i);
  assert.match(science.narration, /what is really happening/i);
  assert.match(science.narration, /supported by evidence/i);
  assert.notEqual(history.narration, science.narration);
  assert.equal(history.provider, "deterministic-topic-script");
  assert.match(history.notice, /not factual AI research/i);
  assert.equal(history.narration.split(/\n\n/).length, 5);
});

test("general topics receive a subject-specific hook and a clear conclusion", () => {
  const plan = createDraftProductionPlan({ title: "The future of cities", durationSeconds: 45 });
  assert.match(plan.narration, /real story behind The future of cities/i);
  assert.match(plan.narration, /thoughtful questions about The future of cities/i);
  assert.equal(plan.scenes.length, 3);
});
