import { pathToFileURL } from "node:url";
import { resolve, isAbsolute } from "node:path";
import { createSupabaseJobQueue } from "./supabase-job-queue.js";
import { runWorkerLoop } from "./worker-loop.js";

function requiredEnv(name) {
  const value = process.env[name];
  if (typeof value !== "string" || !value.trim()) {
    throw new Error(`WORKER_CONFIGURATION_MISSING_${name}`);
  }
  return value.trim();
}

function pollInterval() {
  const raw = process.env.WORKER_POLL_INTERVAL_MS || "5000";
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 250 || value > 300000) {
    throw new Error("INVALID_WORKER_POLL_INTERVAL_MS");
  }
  return value;
}

export async function startWorker() {
  const supabaseUrl = requiredEnv("SUPABASE_URL");
  const serviceRoleKey = requiredEnv("SUPABASE_SERVICE_ROLE_KEY");
  const workerId = requiredEnv("WORKER_ID");
  const processorModule = requiredEnv("WORKER_PROCESSOR_MODULE");
  const processorPath = isAbsolute(processorModule)
    ? processorModule
    : resolve(process.cwd(), processorModule);
  const imported = await import(pathToFileURL(processorPath).href);
  const processJob = imported.processJob;

  if (typeof processJob !== "function") {
    throw new Error("WORKER_PROCESSOR_MODULE_MUST_EXPORT_PROCESS_JOB");
  }

  const queue = createSupabaseJobQueue({ supabaseUrl, serviceRoleKey });
  const controller = new AbortController();
  let stopping = false;
  const stop = () => {
    if (stopping) return;
    stopping = true;
    controller.abort();
  };
  process.once("SIGTERM", stop);
  process.once("SIGINT", stop);

  try {
    return await runWorkerLoop({
      queue,
      workerId,
      processJob,
      pollIntervalMs: pollInterval(),
      signal: controller.signal,
      onError: error => {
        const code = typeof error?.message === "string" &&
          /^[A-Z0-9_]{1,100}$/.test(error.message)
          ? error.message
          : "WORKER_LOOP_ERROR";
        console.error(code);
      }
    });
  } finally {
    process.removeListener("SIGTERM", stop);
    process.removeListener("SIGINT", stop);
  }
}

const isMain = process.argv[1] &&
  pathToFileURL(resolve(process.argv[1])).href === import.meta.url;

if (isMain) {
  startWorker().catch(error => {
    const code = typeof error?.message === "string" &&
      /^[A-Z0-9_]{1,100}$/.test(error.message)
      ? error.message
      : "WORKER_START_FAILED";
    console.error(code);
    process.exitCode = 1;
  });
}
