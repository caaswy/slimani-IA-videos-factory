import test from "node:test";
import assert from "node:assert/strict";
import {
  JOB_STATES,
  canTransition,
  assertTransition,
  validateCreateProject
} from "../packages/contracts/src/production.js";

test("production states are unique", () => {
  assert.equal(new Set(JOB_STATES).size, JOB_STATES.length);
});

test("only legal forward transitions are accepted", () => {
  assert.equal(canTransition("created", "uploaded"), true);
  assert.equal(canTransition("awaiting_approval", "scripting"), true);
  assert.equal(canTransition("created", "rendering"), false);
  assert.equal(canTransition("completed", "rendering"), false);
  assert.throws(() => assertTransition("created", "rendering"), /Illegal production transition/);
});

test("failure and cancellation are reachable from active states", () => {
  for (const state of JOB_STATES.filter(s => !["completed", "failed", "cancelled"].includes(s))) {
    assert.equal(canTransition(state, "failed"), true, state);
    assert.equal(canTransition(state, "cancelled"), true, state);
  }
});

test("project validation accepts a valid minimal project", () => {
  assert.deepEqual(validateCreateProject({ title: "A new story" }), { valid: true, errors: [] });
});

test("project validation rejects missing, oversized, and invalid fields", () => {
  assert.equal(validateCreateProject({}).valid, false);
  assert.equal(validateCreateProject({ title: "x".repeat(121) }).valid, false);
  assert.equal(validateCreateProject({ title: "Test", language: "fr" }).valid, false);
  assert.equal(validateCreateProject({ title: "Test", durationSeconds: 5 }).valid, false);
});

test("duration boundaries are enforced", () => {
  assert.equal(validateCreateProject({ title: "Test", durationSeconds: 15 }).valid, true);
  assert.equal(validateCreateProject({ title: "Test", durationSeconds: 900 }).valid, true);
  assert.equal(validateCreateProject({ title: "Test", durationSeconds: 901 }).valid, false);
});
