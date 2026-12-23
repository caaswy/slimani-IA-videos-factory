import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createJobStore } from "../src/jobs/job-store.js";

const sourceStorageKey = "source-inputs/123e4567-e89b-12d3-a456-426614174000.mp4";
const validInput = {
  projectId: "project-1",
  ownerId: "owner-1",
  sourceStorageKey,
  idempotencyKey: "request_key_000001"
};

test("persists analysis jobs, deduplicates retries and isolates owners", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "slimani-jobs-"));
  const filePath = path.join(dir, "jobs.json");
  try {
    const firstStore = createJobStore({ filePath });
    const first = await firstStore.enqueueAnalysis(validInput);
    const duplicate = await firstStore.enqueueAnalysis(validInput);
    assert.equal(duplicate.id, first.id);

    const secondStore = createJobStore({ filePath });
    assert.equal((await secondStore.listForOwner({ ownerId: "owner-1" })).length, 1);
    assert.equal(await secondStore.getForOwner({ jobId: first.id, ownerId: "owner-2" }), null);

    const claimed = await secondStore.claimNext({ workerId: "analysis-worker-1" });
    assert.equal(claimed.id, first.id);
    assert.equal(claimed.type, "analyze-source-topic");
    assert.equal(claimed.sourcePurpose, "topic-analysis-only");
    await assert.rejects(
      () => secondStore.complete({ jobId: first.id, workerId: "different-worker" }),
      /JOB_LEASE_NOT_OWNED/
    );
    const completed = await secondStore.complete({ jobId: first.id, workerId: "analysis-worker-1" });
    assert.equal(completed.status, "succeeded");
    assert.equal(await secondStore.claimNext({ workerId: "analysis-worker-2" }), null);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("rejects invalid references, weak idempotency keys and conflicting retries", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "slimani-jobs-"));
  try {
    const store = createJobStore({ filePath: path.join(dir, "jobs.json") });
    await assert.rejects(() => store.enqueueAnalysis({ ...validInput, sourceStorageKey: "../video.mp4" }), /INVALID_SOURCE_REFERENCE/);
    await assert.rejects(() => store.enqueueAnalysis({ ...validInput, idempotencyKey: "short" }), /INVALID_IDEMPOTENCY_KEY/);
    await store.enqueueAnalysis(validInput);
    await assert.rejects(
      () => store.enqueueAnalysis({ ...validInput, sourceStorageKey: "source-inputs/123e4567-e89b-12d3-a456-426614174001.mp4" }),
      /IDEMPOTENCY_CONFLICT/
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("requeues expired worker leases after process restart", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "slimani-jobs-"));
  try {
    let clock = "2026-12-23T12:00:00.000Z";
    const filePath = path.join(dir, "jobs.json");
    const store = createJobStore({ filePath, now: () => clock, leaseMs: 1000 });
    const job = await store.enqueueAnalysis(validInput);
    await store.claimNext({ workerId: "worker-crashed" });
    clock = "2026-12-23T12:00:02.000Z";
    const recovered = await createJobStore({ filePath, now: () => clock, leaseMs: 1000 }).claimNext({ workerId: "worker-recovered" });
    assert.equal(recovered.id, job.id);
    assert.equal(recovered.attempts, 2);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
