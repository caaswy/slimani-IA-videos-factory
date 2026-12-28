import { buildSpeakerDubbingPlan } from "./speaker-dubbing.js";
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
      plan.scenes.length < 1 || plan.scenes.length > 10) {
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

    let speakerDubbingPlan = null;
    if (Array.isArray(plan.dialogueSegments) && plan.dialogueSegments.length > 0) {
      if (typeof plan.analysisId !== "string" || !Array.isArray(plan.speakers) ||
          typeof dependencies.generateDialogueAudio !== "function" ||
          !dependencies.speakerVoiceProfiles) {
        throw new Error("SPEAKER_DUBBING_CONFIGURATION_REQUIRED");
      }
      const localeProfiles = dependencies.speakerVoiceProfiles[plan.language];
      if (!localeProfiles) throw new Error("DUBBING_LANGUAGE_VOICE_PROFILE_UNAVAILABLE");
      speakerDubbingPlan = buildSpeakerDubbingPlan({
        segments: plan.dialogueSegments,
        speakers: plan.speakers.map(speaker => ({
          id: speaker.id,
          type: speaker.type || "unknown",
          reviewRequired: speaker.reviewRequired === true
        })),
        durationSeconds: plan.durationSeconds,
        voiceProfiles: localeProfiles
      });
      if (speakerDubbingPlan.requiresReview) {
        throw new Error("SPEAKER_CLASSIFICATION_REVIEW_REQUIRED");
      }
    }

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

    // Dialogue segments already contain the spoken transcript. Generating a second
    // full narration track here would duplicate every spoken line in the final mix.
    const audio = speakerDubbingPlan ? null : await dependencies.generateNarrationAudio({
      text: plan.narration,
      language: plan.language || "en",
      voiceStyle: "engaging"
    });
    if (!speakerDubbingPlan && !audio) throw new Error("NARRATION_AUDIO_GENERATION_FAILED");
    let dialogueAudio = [];
    if (speakerDubbingPlan) {
      for (let index = 0; index < speakerDubbingPlan.segments.length; index += 1) {
        const segment = speakerDubbingPlan.segments[index];
        const clip = await dependencies.generateDialogueAudio({
          text: segment.text,
          voiceId: segment.voiceId,
          segmentIndex: index,
          speakerId: segment.speakerId
        });
        if (!clip || !(clip.bytes instanceof Uint8Array) || typeof clip.mimeType !== "string") {
          throw new Error("DIALOGUE_AUDIO_GENERATION_FAILED");
        }
        dialogueAudio.push({
          ...clip, speakerId: segment.speakerId,
          startSeconds: segment.startSeconds, endSeconds: segment.endSeconds
        });
        if (index % 5 === 4) await heartbeat();
      }
    }
    await reportProgress({ currentStep: "audio", progress: 65 });

    const rendered = await dependencies.renderMp4({
      visuals,
      audio,
      dialogueAudio,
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
