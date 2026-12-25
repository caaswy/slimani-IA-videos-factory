import { pathToFileURL } from "node:url";
import { resolve, isAbsolute } from "node:path";
import { createSupabaseJobQueue } from "./supabase-job-queue.js";
import { createSupabaseProductionStore } from "./supabase-production-store.js";
import { createProductionProcessor } from "./production-processor.js";
import { runWorkerLoop } from "./worker-loop.js";
import { createFfmpegRenderer } from "./ffmpeg-renderer.js";
import { createFreeProductionProviders } from "./free-production-providers.js";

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

function maxJobs() {
  const raw = process.env.WORKER_MAX_JOBS || "0";
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 0) {
    throw new Error("INVALID_WORKER_MAX_JOBS");
  }
  return value === 0 ? Infinity : value;
}

export async function startWorker() {
  const supabaseUrl = requiredEnv("SUPABASE_URL");
  const serviceRoleKey = requiredEnv("SUPABASE_SERVICE_ROLE_KEY");
  const workerId = requiredEnv("WORKER_ID");
  const providerModule = process.env.WORKER_PROVIDER_MODULE?.trim();
  const providerPath = providerModule
    ? (isAbsolute(providerModule) ? providerModule : resolve(process.cwd(), providerModule))
    : null;
  const providers = providerPath
    ? await import(pathToFileURL(providerPath).href)
    : createFreeProductionProviders();

  const productionStore = createSupabaseProductionStore({ supabaseUrl, serviceRoleKey });
  const processJob = createProductionProcessor({
    loadApprovedPlan: productionStore.loadApprovedPlan,
    uploadOutput: productionStore.uploadOutput,
    generateSceneVisual: providers.generateSceneVisual,
    generateNarrationAudio: providers.generateNarrationAudio,
    renderMp4: providers.renderMp4 || createFfmpegRenderer()
  });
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
      maxJobs: maxJobs(),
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
