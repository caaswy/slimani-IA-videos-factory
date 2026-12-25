import { runWorkerOnce } from "./worker-runner.js";

function waitForNextPoll(delayMs, signal) {
  if (signal?.aborted) return Promise.resolve();
  return new Promise(resolve => {
    const timer = setTimeout(done, delayMs);
    function done() {
      clearTimeout(timer);
      signal?.removeEventListener("abort", done);
      resolve();
    }
    signal?.addEventListener("abort", done, { once: true });
  });
}

export async function runWorkerLoop({
  queue,
  workerId,
  processJob,
  pollIntervalMs = 5000,
  maxJobs = Infinity,
  maxIdlePolls = Infinity,
  signal,
  onError = () => {}
}) {
  if (!Number.isInteger(pollIntervalMs) || pollIntervalMs < 250 || pollIntervalMs > 300000) {
    throw new Error("INVALID_WORKER_POLL_INTERVAL");
  }
  if (!(maxJobs === Infinity || (Number.isInteger(maxJobs) && maxJobs > 0))) {
    throw new Error("INVALID_WORKER_MAX_JOBS");
  }
  if (!(maxIdlePolls === Infinity || (Number.isInteger(maxIdlePolls) && maxIdlePolls > 0))) {
    throw new Error("INVALID_WORKER_MAX_IDLE_POLLS");
  }
  if (typeof onError !== "function") throw new Error("INVALID_WORKER_ERROR_HANDLER");

  let processedJobs = 0;
  let failedJobs = 0;
  let loopErrors = 0;
  let idlePolls = 0;
  while (!signal?.aborted && processedJobs < maxJobs && idlePolls < maxIdlePolls) {
    try {
      const result = await runWorkerOnce({ queue, workerId, processJob });
      if (result.claimed) {
        processedJobs += 1;
        if (result.completed !== true) {
          failedJobs += 1;
          const code = typeof result.errorCode === "string" &&
            /^[A-Z][A-Z0-9_]{2,99}$/.test(result.errorCode)
            ? result.errorCode
            : "WORKER_PROCESSING_FAILED";
          try {
            onError(new Error(code));
          } catch {
            // Logging callbacks must not terminate the worker loop.
          }
        }
        idlePolls = 0;
        continue;
      }
    } catch (error) {
      loopErrors += 1;
      try {
        onError(error);
      } catch {
        // Logging callbacks must not terminate the worker loop.
      }
    }
    idlePolls += 1;
    if (idlePolls < maxIdlePolls) await waitForNextPoll(pollIntervalMs, signal);
  }
  return { stopped: true, processedJobs, failedJobs, loopErrors, idlePolls };
}
