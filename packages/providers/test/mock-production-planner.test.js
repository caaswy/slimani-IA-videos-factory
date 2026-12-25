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
  assert.match(plan.notice, /not AI analysis/i);
});

test("scene prompts use varied cinematic shot design and consistent visual direction", () => {
  const plan = createDraftProductionPlan({ title: "The hidden history of the ocean", durationSeconds: 60 });
  assert.match(plan.scenes[0].visualPrompt, /wide establishing shot/);
  assert.match(plan.scenes[1].visualPrompt, /environmental wide shot/);
  assert.match(plan.scenes[2].visualPrompt, /visual metaphor/);
  assert.ok(plan.scenes.every(scene => scene.visualPrompt.includes("consistent visual identity")));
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
