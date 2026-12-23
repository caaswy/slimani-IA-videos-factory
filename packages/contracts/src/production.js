export const JOB_STATES = Object.freeze([
  "created",
  "uploaded",
  "analyzing",
  "plan_ready",
  "awaiting_approval",
  "scripting",
  "storyboard_ready",
  "generating_assets",
  "voiceover_ready",
  "rendering",
  "quality_check",
  "completed",
  "failed",
  "cancelled"
]);

const transitions = {
  created: ["uploaded", "failed", "cancelled"],
  uploaded: ["analyzing", "failed", "cancelled"],
  analyzing: ["plan_ready", "failed", "cancelled"],
  plan_ready: ["awaiting_approval", "failed", "cancelled"],
  awaiting_approval: ["scripting", "failed", "cancelled"],
  scripting: ["storyboard_ready", "failed", "cancelled"],
  storyboard_ready: ["generating_assets", "failed", "cancelled"],
  generating_assets: ["voiceover_ready", "failed", "cancelled"],
  voiceover_ready: ["rendering", "failed", "cancelled"],
  rendering: ["quality_check", "failed", "cancelled"],
  quality_check: ["completed", "failed", "cancelled"],
  completed: [],
  failed: [],
  cancelled: []
};

export function canTransition(from, to) {
  return Boolean(transitions[from]?.includes(to));
}

export function assertTransition(from, to) {
  if (!canTransition(from, to)) {
    throw new Error(`Illegal production transition: ${from} -> ${to}`);
  }
}

export function validateCreateProject(input) {
  const errors = [];
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { valid: false, errors: ["Request body must be an object"] };
  }
  if (typeof input.title !== "string" || !input.title.trim()) {
    errors.push("title is required");
  } else if (input.title.trim().length > 120) {
    errors.push("title must be 120 characters or fewer");
  }
  if (input.language !== undefined && input.language !== "en") {
    errors.push("Only English narration is supported in the first release");
  }
  if (input.durationSeconds !== undefined &&
      (!Number.isInteger(input.durationSeconds) ||
       input.durationSeconds < 15 || input.durationSeconds > 900)) {
    errors.push("durationSeconds must be an integer from 15 to 900");
  }
  return { valid: errors.length === 0, errors };
}
