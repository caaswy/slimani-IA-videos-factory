import test from "node:test";
import assert from "node:assert/strict";
import { runWorkerOnce } from "../src/worker-runner.js";

const job = { id: "11111111-1111-4111-8111-111111111111", sourceVideoUsed: false };

test("worker refuses to claim a job when no processor is configured", async () => {
  let claimed = false;
  const queue = {
    claimNext: async () => { claimed = true; return job; },
    heartbeat: async () => {},
    updateProgress: async () => {},
    finishJob: async () => {}
  };
  await assert.rejects(runWorkerOnce({ queue, workerId: "worker-a" }), /WORKER_PROCESSOR_REQUIRED/);
  assert.equal(claimed, false);
});

test("worker leaves an empty queue untouched", async () => {
  const result = await runWorkerOnce({
    queue: {
      claimNext: async () => null,
      heartbeat: async () => {},
      updateProgress: async () => {},
      finishJob: async () => {}
    },
    workerId: "worker-a",
    processJob: async () => ({ outputStoragePath: "outputs/video.mp4" })
  });
  assert.deepEqual(result, { claimed: false });
});

test("worker reports progress and finalizes a successful processor result", async () => {
  const calls = [];
  const queue = {
    claimNext: async () => job,
    heartbeat: async update => calls.push(["heartbeat", update]),
    updateProgress: async update => calls.push(["progress", update]),
    finishJob: async update => calls.push(["finish", update])
  };
  const result = await runWorkerOnce({
    queue,
    workerId: "worker-a",
    processJob: async (claimedJob, context) => {
      assert.equal(claimedJob.sourceVideoUsed, false);
      await context.reportProgress({ currentStep: "visuals", progress: 35 });
      return { outputStoragePath: "outputs/video.mp4" };
    }
  });
  assert.equal(result.completed, true);
  assert.deepEqual(calls[0], ["heartbeat", { jobId: job.id, workerId: "worker-a" }]);
  assert.deepEqual(calls[1], ["progress", {
    jobId: job.id, workerId: "worker-a", currentStep: "visuals", progress: 35
  }]);
  assert.deepEqual(calls[2], ["finish", {
    jobId: job.id, workerId: "worker-a", status: "completed",
    outputStoragePath: "outputs/video.mp4"
  }]);
});

test("worker records a generic failure without exposing arbitrary processor text", async () => {
  let finished;
  const result = await runWorkerOnce({
    queue: {
      claimNext: async () => job,
      heartbeat: async () => {},
      updateProgress: async () => {},
      finishJob: async update => { finished = update; }
    },
    workerId: "worker-a",
    processJob: async () => { throw new Error("secret provider response"); }
  });
  assert.equal(result.completed, false);
  assert.deepEqual(finished, {
    jobId: job.id, workerId: "worker-a", status: "failed",
    errorCode: "WORKER_PROCESSING_FAILED"
  });
  assert.equal(result.errorCode, "WORKER_PROCESSING_FAILED");
});

test("worker preserves safe machine-readable provider error codes for diagnosis", async () => {
  let finished;
  const result = await runWorkerOnce({
    queue: {
      claimNext: async () => job,
      heartbeat: async () => {},
      updateProgress: async () => {},
      finishJob: async update => { finished = update; }
    },
    workerId: "worker-a",
    processJob: async () => { throw new Error("FREE_IMAGE_PROVIDER_RATE_LIMITED"); }
  });
  assert.equal(result.completed, false);
  assert.equal(result.errorCode, "FREE_IMAGE_PROVIDER_RATE_LIMITED");
  assert.equal(finished.errorCode, "FREE_IMAGE_PROVIDER_RATE_LIMITED");
});

test("worker marks a claimed source-video job failed instead of leaving it leased", async () => {
  let finished;
  let processed = false;
  const unsafeJob = { ...job, sourceVideoUsed: true };
  const result = await runWorkerOnce({
    queue: {
      claimNext: async () => unsafeJob,
      heartbeat: async () => {},
      updateProgress: async () => {},
      finishJob: async update => { finished = update; }
    },
    workerId: "worker-a",
    processJob: async () => { processed = true; return { outputStoragePath: "outputs/video.mp4" }; }
  });

  assert.equal(result.claimed, true);
  assert.equal(result.completed, false);
  assert.equal(processed, false);
  assert.deepEqual(finished, {
    jobId: unsafeJob.id,
    workerId: "worker-a",
    status: "failed",
    errorCode: "WORKER_SOURCE_VIDEO_MUST_NOT_BE_USED"
  });
  assert.equal(result.errorCode, "WORKER_SOURCE_VIDEO_MUST_NOT_BE_USED");
});
