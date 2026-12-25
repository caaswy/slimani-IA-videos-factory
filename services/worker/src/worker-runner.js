const WORKER_ID_PATTERN = /^[a-zA-Z0-9._:-]{1,120}$/;

export async function runWorkerOnce({ queue, workerId, processJob }) {
  if (!queue || typeof queue.claimNext !== "function" ||
      typeof queue.finishJob !== "function" || typeof queue.heartbeat !== "function" ||
      typeof queue.updateProgress !== "function") {
    throw new Error("WORKER_QUEUE_CONFIGURATION_REQUIRED");
  }
  if (typeof workerId !== "string" || !WORKER_ID_PATTERN.test(workerId)) {
    throw new Error("INVALID_WORKER_ID");
  }
  // Validate the handler before claiming so jobs are never stranded by an unconfigured worker.
  if (typeof processJob !== "function") {
    throw new Error("WORKER_PROCESSOR_REQUIRED");
  }

  const job = await queue.claimNext(workerId);
  if (!job) return { claimed: false };

  let heartbeatFailed = false;
  let heartbeatInFlight = false;
  const sendHeartbeat = async () => {
    if (heartbeatInFlight || heartbeatFailed) return;
    heartbeatInFlight = true;
    try {
      await queue.heartbeat({ jobId: job.id, workerId });
    } catch {
      heartbeatFailed = true;
    } finally {
      heartbeatInFlight = false;
    }
  };

  const heartbeatTimer = setInterval(() => {
    void sendHeartbeat();
  }, 60_000);
  heartbeatTimer.unref?.();

  try {
    // The job is already claimed: route every post-claim rejection through
    // the failure finalizer so an invalid job cannot remain leased.
    if (job.sourceVideoUsed !== false) {
      throw new Error("WORKER_SOURCE_VIDEO_MUST_NOT_BE_USED");
    }
    await sendHeartbeat();
    if (heartbeatFailed) throw new Error("WORKER_JOB_LEASE_LOST");
    const result = await processJob(job, {
      reportProgress: update => queue.updateProgress({
        jobId: job.id,
        workerId,
        currentStep: update.currentStep,
        progress: update.progress
      }),
      heartbeat: sendHeartbeat
    });
    if (heartbeatFailed) throw new Error("WORKER_JOB_LEASE_LOST");
    if (!result || typeof result.outputStoragePath !== "string" ||
        !result.outputStoragePath.trim()) {
      throw new Error("WORKER_OUTPUT_NOT_READY");
    }
    await queue.finishJob({
      jobId: job.id,
      workerId,
      status: "completed",
      outputStoragePath: result.outputStoragePath
    });
    return { claimed: true, completed: true, jobId: job.id };
  } catch {
    await queue.finishJob({
      jobId: job.id,
      workerId,
      status: "failed",
      errorCode: "WORKER_PROCESSING_FAILED"
    });
    return { claimed: true, completed: false, jobId: job.id };
  } finally {
    clearInterval(heartbeatTimer);
  }
}
