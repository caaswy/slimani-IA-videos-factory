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

function boundedEnv(name, fallback) {
  const raw = process.env[name] || String(fallback);
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 0) throw new Error(`INVALID_${name}`);
  return value;
}

export async function startWorker() {
  const supabaseUrl = requiredEnv("SUPABASE_URL");
  const serviceRoleKey = requiredEnv("SUPABASE_SERVICE_ROLE_KEY");
  const workerId = requiredEnv("WORKER_ID");
  const pollInterval = boundedEnv("WORKER_POLL_INTERVAL_MS", 5000);
  if (pollInterval < 250 || pollInterval > 300000) throw new Error("INVALID_WORKER_POLL_INTERVAL_MS");
  const configuredMaxJobs = boundedEnv("WORKER_MAX_JOBS", 0);
  const configuredMaxIdlePolls = boundedEnv("WORKER_MAX_IDLE_POLLS", 0);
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
    generateDialogueAudio: providers.generateDialogueAudio,
    speakerVoiceProfiles: providers.speakerVoiceProfiles,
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
    const result = await runWorkerLoop({
      queue,
      workerId,
      processJob,
      pollIntervalMs: pollInterval,
      maxJobs: configuredMaxJobs || Infinity,
      maxIdlePolls: configuredMaxIdlePolls || Infinity,
      signal: controller.signal,
      onError: error => {
        const code = typeof error?.message === "string" &&
          /^[A-Z0-9_]{1,100}$/.test(error.message)
          ? error.message
          : "WORKER_LOOP_ERROR";
        console.error(code);
      }
    });
    console.log(`WORKER_RUN_SUMMARY processedJobs=${result.processedJobs} failedJobs=${result.failedJobs} loopErrors=${result.loopErrors} idlePolls=${result.idlePolls}`);
    if (result.failedJobs > 0) throw new Error("WORKER_JOB_PROCESSING_FAILED");
    if (result.loopErrors > 0) throw new Error("WORKER_LOOP_HAD_ERRORS");
    if (result.processedJobs === 0) console.log("WORKER_NO_APPROVED_JOB_FOUND");
    return result;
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
