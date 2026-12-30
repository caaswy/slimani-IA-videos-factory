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
    errors.push("The legacy project language field remains English; select narration language in productionConfig");
  }
  if (input.productionConfig !== undefined) {
    if (!input.productionConfig || typeof input.productionConfig !== "object" || Array.isArray(input.productionConfig)) errors.push("productionConfig must be an object");
    else {
      if (JSON.stringify(input.productionConfig).length > 120000) errors.push("productionConfig is too large");
      for (const key of ["topic", "sourceText", "translatedText", "extraInstructions"]) {
        const limit = ["sourceText", "translatedText"].includes(key) ? 100000 : 8000;
        if (input.productionConfig[key] !== undefined && (typeof input.productionConfig[key] !== "string" || input.productionConfig[key].length > limit)) errors.push(key + " has an invalid type or is too long");
      }
      const config = input.productionConfig;
      if (config.subtitles !== false || config.autoPublish !== false) errors.push("Subtitles and automatic publishing are disabled by project policy");
      const sourceLanguages = ["auto", "ar", "en", "fr", "es", "de", "it", "pt", "tr", "zh", "ja", "ko", "ru", "hi", "other"];
      const targetLanguages = ["ar", "en", "fr", "es", "de", "it", "pt", "tr", "zh", "ja", "ko", "ru", "hi", "other"];
      if (config.sourceLanguage !== undefined && !sourceLanguages.includes(config.sourceLanguage)) errors.push("sourceLanguage is invalid");
      if (config.translatedText && !config.translatedLanguage) errors.push("translatedLanguage is required when translatedText is provided");
      if (config.translatedLanguage !== undefined && !targetLanguages.includes(config.translatedLanguage)) errors.push("translatedLanguage is invalid");
      if (config.sourceLanguage === "other" && !(typeof config.customSourceLanguage === "string" && config.customSourceLanguage.trim())) errors.push("customSourceLanguage is required when sourceLanguage is other");
      if (config.translatedLanguage === "other" && !(typeof config.customTranslatedLanguage === "string" && config.customTranslatedLanguage.trim())) errors.push("customTranslatedLanguage is required when translatedLanguage is other");
      if (config.sourceLanguage === "ar" && typeof config.sourceText === "string" && config.sourceText.trim() &&
          !["ar-MA", "ar-EG", "ar"].includes(config.txtDialect)) {
        errors.push("Arabic TXT requires an explicit Moroccan, Egyptian, or Modern Standard Arabic dialect");
      }
      if (config.txtDialect !== undefined && !["ar-MA", "ar-EG", "ar", "other", "none"].includes(config.txtDialect)) {
        errors.push("txtDialect is invalid");
      }
      for (const key of ["sourceTextFileName", "customSourceLanguage", "translatedTextFileName", "translatedLanguage", "customTranslatedLanguage", "customVoiceLanguage", "category", "customCategory", "aspectRatio", "visualStyle", "sourceVideoPurpose"]) {
        if (config[key] !== undefined && (typeof config[key] !== "string" || config[key].length > 180)) errors.push(key + " has an invalid type or is too long");
      }
    }
  }
  if (input.durationSeconds !== undefined &&
      (!Number.isInteger(input.durationSeconds) ||
       input.durationSeconds < 15 || input.durationSeconds > 900)) {
    errors.push("durationSeconds must be an integer from 15 to 900");
  }
  return { valid: errors.length === 0, errors };
}
