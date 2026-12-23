import { randomUUID } from "node:crypto";
import { mkdir, open, readFile, rename } from "node:fs/promises";
import path from "node:path";

const TERMINAL = new Set(["succeeded", "failed", "cancelled"]);

export function createJobStore({ filePath, now = () => new Date().toISOString(), leaseMs = 5 * 60 * 1000 }) {
  if (!filePath || typeof filePath !== "string") throw new TypeError("filePath is required");
  if (!Number.isInteger(leaseMs) || leaseMs < 1000) throw new TypeError("leaseMs must be at least 1000ms");
  let queue = Promise.resolve();

  async function readAll() {
    try {
      const value = JSON.parse(await readFile(filePath, "utf8"));
      if (!Array.isArray(value)) throw new Error("INVALID_JOB_STORE");
      return value;
    } catch (error) {
      if (error.code === "ENOENT") return [];
      throw error;
    }
  }

  async function persist(jobs) {
    await mkdir(path.dirname(filePath), { recursive: true, mode: 0o700 });
    const temporary = filePath + "." + randomUUID() + ".tmp";
    const handle = await open(temporary, "wx", 0o600);
    try {
      await handle.writeFile(JSON.stringify(jobs, null, 2));
      await handle.sync();
    } finally {
      await handle.close();
    }
    await rename(temporary, filePath);
  }

  function serial(operation) {
    const result = queue.then(operation);
    queue = result.catch(() => {});
    return result;
  }

  return Object.freeze({
    enqueueAnalysis({ projectId, ownerId, sourceStorageKey, idempotencyKey }) {
      return serial(async () => {
        if (typeof projectId !== "string" || !projectId || typeof ownerId !== "string" || !ownerId) {
          throw new Error("PROJECT_AND_OWNER_REQUIRED");
        }
        if (typeof sourceStorageKey !== "string" ||
            !/^source-inputs\/[0-9a-f-]{36}\.(mp4|webm)$/.test(sourceStorageKey)) {
          throw new Error("INVALID_SOURCE_REFERENCE");
        }
        if (typeof idempotencyKey !== "string" || !/^[A-Za-z0-9_-]{16,128}$/.test(idempotencyKey)) {
          throw new Error("INVALID_IDEMPOTENCY_KEY");
        }
        const jobs = await readAll();
        const existing = jobs.find((job) => job.ownerId === ownerId && job.idempotencyKey === idempotencyKey);
        if (existing) {
          if (existing.projectId !== projectId || existing.sourceStorageKey !== sourceStorageKey) {
            throw new Error("IDEMPOTENCY_CONFLICT");
          }
          return existing;
        }
        const job = {
          id: randomUUID(),
          type: "analyze-source-topic",
          projectId,
          ownerId,
          sourceStorageKey,
          sourcePurpose: "topic-analysis-only",
          idempotencyKey,
          status: "queued",
          attempts: 0,
          createdAt: now(),
          updatedAt: now(),
          leaseUntil: null
        };
        jobs.push(job);
        await persist(jobs);
        return job;
      });
    },

    claimNext({ workerId }) {
      return serial(async () => {
        if (typeof workerId !== "string" || !workerId) throw new Error("WORKER_ID_REQUIRED");
        const jobs = await readAll();
        const timestamp = Date.parse(now());
        const candidate = jobs.find((job) =>
          job.status === "queued" ||
          (job.status === "processing" && Date.parse(job.leaseUntil) <= timestamp)
        );
        if (!candidate) return null;
        candidate.status = "processing";
        candidate.workerId = workerId;
        candidate.attempts += 1;
        candidate.leaseUntil = new Date(timestamp + leaseMs).toISOString();
        candidate.updatedAt = now();
        await persist(jobs);
        // The worker receives only a source-analysis job, never a renderer job.
        return candidate;
      });
    },

    complete({ jobId, workerId }) {
      return serial(async () => {
        const jobs = await readAll();
        const job = jobs.find((item) => item.id === jobId);
        if (!job) throw new Error("JOB_NOT_FOUND");
        if (job.status !== "processing" || job.workerId !== workerId) throw new Error("JOB_LEASE_NOT_OWNED");
        job.status = "succeeded";
        job.leaseUntil = null;
        job.updatedAt = now();
        await persist(jobs);
        return job;
      });
    },

    retry({ jobId, workerId, maxAttempts = 3 }) {
      return serial(async () => {
        const jobs = await readAll();
        const job = jobs.find((item) => item.id === jobId);
        if (!job) throw new Error("JOB_NOT_FOUND");
        if (job.status !== "processing" || job.workerId !== workerId) throw new Error("JOB_LEASE_NOT_OWNED");
        job.status = job.attempts >= maxAttempts ? "failed" : "queued";
        job.leaseUntil = null;
        job.updatedAt = now();
        await persist(jobs);
        return job;
      });
    },

    getForOwner({ jobId, ownerId }) {
      return serial(async () => {
        const jobs = await readAll();
        const job = jobs.find((item) => item.id === jobId && item.ownerId === ownerId);
        return job ?? null;
      });
    },

    listForOwner({ ownerId }) {
      return serial(async () => (await readAll()).filter((job) => job.ownerId === ownerId));
    }
  });
}
