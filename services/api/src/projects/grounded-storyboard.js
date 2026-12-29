const MAX_SCENES = 10;

function splitNarration(text) {
  const normalized = text.replace(/\s+/g, " ").trim();
  const sentences = normalized.match(/[^.!?؟。]+[.!?؟。]?/g)?.map(part => part.trim()).filter(Boolean) || [];
  return sentences.length ? sentences : [normalized];
}

function distribute(items, count) {
  const groups = Array.from({ length: count }, () => []);
  items.forEach((item, index) => {
    const target = Math.min(count - 1, Math.floor(index * count / items.length));
    groups[target].push(item);
  });
  return groups;
}

function safeCaption(value) {
  return String(value || "").replace(/\s+/g, " ").trim().slice(0, 280);
}

/**
 * Build a conservative storyboard directly from analysed source references.
 * This does not invent facts, rewrite the transcript, or generate media assets.
 */
export function buildGroundedStoryboard({ title, durationSeconds, narration, sourceText, frames }) {
  if (typeof title !== "string" || !title.trim() ||
      !Number.isInteger(durationSeconds) || durationSeconds < 15 || durationSeconds > 900 ||
      typeof narration !== "string" || narration.trim().length < 20 ||
      typeof sourceText !== "string" || sourceText.trim().length < 20 ||
      !Array.isArray(frames) || frames.length < 2) {
    throw new Error("GROUNDED_STORYBOARD_INPUT_INVALID");
  }

  const references = frames
    .filter(frame => Number.isFinite(Number(frame.timestampSeconds)) && safeCaption(frame.caption))
    .map((frame, index) => ({
      sceneIndex: Number.isInteger(frame.sceneIndex) ? frame.sceneIndex : index + 1,
      timestampSeconds: Math.max(0, Number(frame.timestampSeconds)),
      caption: safeCaption(frame.caption)
    }));
  if (references.length < 2) throw new Error("GROUNDED_STORYBOARD_REFERENCES_INSUFFICIENT");

  const sentences = splitNarration(narration);
  const sourceSentences = splitNarration(sourceText);
  const sceneCount = Math.min(MAX_SCENES, references.length);
  const referenceGroups = distribute(references, sceneCount);
  const narrationParts = sentences.length >= sceneCount
    ? distribute(sentences, sceneCount).map(group => group.join(" "))
    : distribute(narration.trim().split(/\s+/), sceneCount).map(group => group.join(" "));
  const sourceTextParts = sourceSentences.length >= sceneCount
    ? distribute(sourceSentences, sceneCount).map(group => group.join(" "))
    : distribute(sourceText.trim().split(/\s+/), sceneCount).map(group => group.join(" "));
  const narrationGroups = narrationParts;
  const sceneDuration = durationSeconds / sceneCount;

  const scenes = referenceGroups.map((group, index) => {
    const first = group[0];
    const captions = group.map(ref => `Source scene ${ref.sceneIndex} at ${ref.timestampSeconds}s: ${ref.caption}`);
    const sourceTextContext = sourceTextParts[index];
    const visualPrompt = [
      "Generate one original 16:9 cinematic documentary-style still image for this exact storyboard scene.",
      "The source video is reference material only: never copy, trace, recreate pixel-for-pixel, crop, or reuse its footage.",
      "Preserve the identifiable subject, action, setting, relevant objects, and visual mood in the source references.",
      "Use the narration for this scene only as context; do not illustrate unrelated words or invent new events.",
      "Keep the image visually simple and faithful when a detail is not established by the references.",
      "Do not add captions, subtitles, logos, watermarks, borders, collages, split screens, or unrelated characters and props.",
      ...captions,
      `Narration context from the user's translated TXT for this scene: ${narrationGroups[index]}`,
      `Context from the user's original-language TXT for this scene (reference only; do not translate or rewrite): ${sourceTextContext}`,
      "Maintain visual continuity with neighbouring scenes while making this a genuinely new shot."
    ].join(" ");

    return {
      number: index + 1,
      title: first.caption.slice(0, 72) || `Scene ${index + 1}`,
      startSeconds: Math.round(index * sceneDuration),
      endSeconds: Math.round((index + 1) * sceneDuration),
      narrationPurpose: narrationGroups[index],
      sourceTextContext,
      visualPrompt,
      sourceSceneIndices: group.map(ref => ref.sceneIndex),
      sourceTimestampsSeconds: group.map(ref => ref.timestampSeconds),
      matchingGuidance: "Preserve the source scene's subject, action, setting and mood while generating entirely new visuals."
    };
  });

  return {
    title: title.trim().slice(0, 120),
    language: "en",
    durationSeconds,
    narration: narration.trim().slice(0, 20000),
    scenes,
    sourceVideoUsed: false,
    generationMode: "grounded-reference-storyboard",
    notice: "This is a source-grounded storyboard draft. Scene images/video have not been generated."
  };
}
