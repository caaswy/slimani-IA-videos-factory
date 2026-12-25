import test from "node:test";
import assert from "node:assert/strict";
import { runWorkerLoop } from "../src/worker-loop.js";

const queue = {
  claimNext: async () => null,
  heartbeat: async () => {},
  updateProgress: async () => {},
  finishJob: async () => {}
};

test("worker loop polls an empty queue and stops on abort", async () => {
  const controller = new AbortController();
  let claims = 0;
  const pollingQueue = { ...queue, claimNext: async () => { claims += 1; return null; } };
  const loop = runWorkerLoop({
    queue: pollingQueue,
    workerId: "worker-loop-test",
    processJob: async () => ({ outputStoragePath: "unused" }),
    pollIntervalMs: 250,
    signal: controller.signal
  });
  setTimeout(() => controller.abort(), 20);
  const result = await loop;
  assert.equal(result.stopped, true);
  assert.equal(result.processedJobs, 0);
  assert.equal(claims, 1);
});

test("worker loop reports polling errors and exits cleanly", async () => {
  const controller = new AbortController();
  let reported;
  const result = await runWorkerLoop({
    queue: { ...queue, claimNext: async () => { throw new Error("database unavailable"); } },
    workerId: "worker-loop-test",
    processJob: async () => ({ outputStoragePath: "unused" }),
    pollIntervalMs: 250,
    signal: controller.signal,
    onError: error => { reported = error.message; controller.abort(); }
  });
  assert.equal(reported, "database unavailable");
  assert.equal(result.stopped, true);
});

test("worker loop exits after the configured number of jobs", async () => {
  let claims = 0;
  const result = await runWorkerLoop({
    queue: { ...queue, claimNext: async () => { claims += 1; return { id: String(claims), sourceVideoUsed: false }; } },
    workerId: "worker-loop-test",
    processJob: async () => ({ outputStoragePath: "output.mp4" }),
    pollIntervalMs: 250,
    maxJobs: 1
  });
  assert.equal(result.stopped, true);
  assert.equal(result.processedJobs, 1);
  assert.equal(claims, 1);
});

test("worker loop rejects invalid maximum job counts", async () => {
  await assert.rejects(
    runWorkerLoop({ queue, workerId: "worker-loop-test", processJob: async () => ({}), maxJobs: 0 }),
    { message: "INVALID_WORKER_MAX_JOBS" }
  );
});
