const REQUIRED_FUNCTIONS = [
  "loadApprovedPlan",
  "generateSceneVisual",
  "generateNarrationAudio",
  "renderMp4",
  "uploadOutput"
];
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function assertFunction(dependencies, name) {
  if (typeof dependencies?.[name] !== "function") {
    throw new Error(`PRODUCTION_PROVIDER_MISSING_${name.toUpperCase()}`);
  }
}

function validatePlan(plan, job) {
  if (!plan || plan.id !== job.planId || plan.projectId !== job.projectId ||
      plan.status !== "approved" || plan.sourceVideoUsed !== false ||
      typeof plan.title !== "string" || !plan.title.trim() ||
      typeof plan.narration !== "string" || !plan.narration.trim() ||
      !Number.isInteger(plan.durationSeconds) || plan.durationSeconds < 15 ||
      plan.durationSeconds > 900 || !Array.isArray(plan.scenes) ||
      plan.scenes.length < 1 || plan.scenes.length > 300) {
    throw new Error("APPROVED_SOURCE_FREE_PLAN_REQUIRED");
  }

  let expectedStart = 0;
  for (const scene of plan.scenes) {
    if (!scene || typeof scene.visualPrompt !== "string" ||
        !scene.visualPrompt.trim() ||
        !Number.isFinite(scene.startSeconds) ||
        !Number.isFinite(scene.endSeconds) ||
        scene.startSeconds !== expectedStart ||
        scene.endSeconds <= scene.startSeconds ||
        scene.endSeconds > plan.durationSeconds) {
      throw new Error("INVALID_PRODUCTION_SCENE_TIMELINE");
    }
    expectedStart = scene.endSeconds;
  }
  if (expectedStart !== plan.durationSeconds) {
    throw new Error("INVALID_PRODUCTION_SCENE_TIMELINE");
  }
}

export function createProductionProcessor(dependencies) {
  for (const name of REQUIRED_FUNCTIONS) assertFunction(dependencies, name);

  return async function processJob(job, { reportProgress, heartbeat }) {
    if (!job || job.sourceVideoUsed !== false ||
        typeof job.id !== "string" || typeof job.planId !== "string" ||
        typeof job.projectId !== "string") {
      throw new Error("INVALID_SOURCE_FREE_JOB");
    }
    if (typeof reportProgress !== "function" || typeof heartbeat !== "function") {
      throw new Error("WORKER_CONTEXT_REQUIRED");
    }

    const plan = await dependencies.loadApprovedPlan({
      planId: job.planId,
      projectId: job.projectId
    });
    validatePlan(plan, job);

    const visuals = [];
    for (let index = 0; index < plan.scenes.length; index += 1) {
      const scene = plan.scenes[index];
      const visual = await dependencies.generateSceneVisual({
        prompt: scene.visualPrompt,
        sceneNumber: scene.number ?? index + 1,
        durationSeconds: scene.endSeconds - scene.startSeconds,
        aspectRatio: "16:9"
      });
      if (!visual) throw new Error("SCENE_VISUAL_GENERATION_FAILED");
      visuals.push(visual);
      const progress = Math.min(55, 5 + Math.round(((index + 1) / plan.scenes.length) * 50));
      await reportProgress({ currentStep: "visuals", progress });
      if (index % 2 === 1) await heartbeat();
    }

    const audio = await dependencies.generateNarrationAudio({
      text: plan.narration,
      language: plan.language || "en",
      voiceStyle: "engaging"
    });
    if (!audio) throw new Error("NARRATION_AUDIO_GENERATION_FAILED");
    await reportProgress({ currentStep: "audio", progress: 65 });

    const rendered = await dependencies.renderMp4({
      visuals,
      audio,
      scenes: plan.scenes,
      durationSeconds: plan.durationSeconds,
      width: 1920,
      height: 1080,
      frameRate: 30,
      format: "mp4"
    });
    if (!rendered) throw new Error("MP4_RENDER_FAILED");
    await reportProgress({ currentStep: "render", progress: 90 });

    const outputStoragePath = await dependencies.uploadOutput({
      jobId: job.id,
      projectId: job.projectId,
      rendered
    });
    const pathParts = typeof outputStoragePath === "string"
      ? outputStoragePath.split("/")
      : [];
    if (pathParts.length !== 3 || pathParts[0] !== "outputs" ||
        pathParts[2] !== `${job.id}.mp4` ||
        !UUID_PATTERN.test(pathParts[1]) || !UUID_PATTERN.test(job.id) ||
        pathParts[1] !== job.projectId) {
      throw new Error("INVALID_OUTPUT_STORAGE_PATH");
    }
    await reportProgress({ currentStep: "render", progress: 98 });
    return { outputStoragePath };
  };
}
