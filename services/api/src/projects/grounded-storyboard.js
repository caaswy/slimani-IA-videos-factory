const MAX_SCENES = 10;
const ENGLISH_STOP_WORDS = new Set([
  "a","an","and","are","as","at","be","by","for","from","in","into","is","it","of","on","or","that","the","their","this","to","was","were","with"
]);

function splitSentences(text) {
  const normalized = text.replace(/\\s+/g, " ").trim();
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

function splitSourceClauses(text) {
  const normalized = text.replace(/\\s+/g, " ").trim();
  return normalized.split(/(?<=[.!?؟。،,;؛])\\s+/u).map(part => part.trim()).filter(Boolean);
}

function tokenWeight(text) {
  return (String(text || "").match(/[\\p{L}\\p{N}]+/gu) || []).length;
}

/**
 * Align source-language clauses to translated narration groups in order.
 * This is a proportional, chronological heuristic, not semantic translation.
 * Every source clause is retained exactly once and in its original order.
 */
function alignSourceClauses(sourceText, translatedParts) {
  const clauses = splitSourceClauses(sourceText);
  const groupCount = translatedParts.length;
  if (clauses.length < groupCount) {
    return distribute(splitSentences(sourceText), groupCount).map(group => group.join(" ").trim());
  }

  const sourceWeights = clauses.map(tokenWeight);
  const targetWeights = translatedParts.map(tokenWeight);
  const sourcePrefix = [0];
  const targetPrefix = [0];
  sourceWeights.forEach(weight => sourcePrefix.push(sourcePrefix.at(-1) + weight));
  targetWeights.forEach(weight => targetPrefix.push(targetPrefix.at(-1) + weight));
  const sourceTotal = Math.max(1, sourcePrefix.at(-1));
  const targetTotal = Math.max(1, targetPrefix.at(-1));
  const memo = new Map();

  function chooseBoundary(groupIndex, startClause) {
    if (groupIndex === groupCount - 1) return clauses.length;
    const key = `${groupIndex}:${startClause}`;
    if (memo.has(key)) return memo.get(key);
    const minEnd = startClause + 1;
    const maxEnd = clauses.length - (groupCount - groupIndex - 1);
    const targetProgress = targetPrefix[groupIndex + 1] / targetTotal;
    let best = null;
    for (let end = minEnd; end <= maxEnd; end += 1) {
      const sourceProgress = sourcePrefix[end] / sourceTotal;
      const localCost = (sourceProgress - targetProgress) ** 2;
      const next = chooseBoundary(groupIndex + 1, end);
      const cost = localCost + next.cost;
      if (!best || cost < best.cost) best = { cost, end };
    }
    memo.set(key, best);
    return best;
  }

  const groups = [];
  let start = 0;
  for (let groupIndex = 0; groupIndex < groupCount; groupIndex += 1) {
    const end = chooseBoundary(groupIndex, start).end;
    groups.push(clauses.slice(start, end).join(" ").trim());
    start = end;
  }
  return groups;
}

function safeCaption(value) {
  return String(value || "").replace(/\\s+/g, " ").trim().slice(0, 280);
}

function contentWords(value) {
  return new Set((String(value || "").toLocaleLowerCase().match(/[\\p{L}\\p{N}]{3,}/gu) || [])
    .filter(word => !ENGLISH_STOP_WORDS.has(word)));
}

function compareCaptionToNarration(captions, narration) {
  const captionWords = contentWords(captions.join(" "));
  const narrationWords = contentWords(narration);
  const sharedKeywords = [...captionWords].filter(word => narrationWords.has(word)).slice(0, 12);
  const denominator = Math.max(1, Math.min(captionWords.size, narrationWords.size));
  return {
    sharedKeywords,
    score: Number((sharedKeywords.length / denominator).toFixed(3)),
    reviewRequired: sharedKeywords.length === 0
  };
}

/**
 * Build a conservative storyboard using all three user/source inputs:
 * analysed video frames/style, original-language TXT, and translated TXT.
 * Text is segmented without rewriting; weak visual/text matches are flagged.
 */
export function buildGroundedStoryboard({
  title, durationSeconds, narration, sourceText, frames, visualSummary = "",
  sourceTextLanguage = null, translatedTextLanguage = "en"
}) {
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

  const translatedSentences = splitSentences(narration);
  const originalSentences = splitSentences(sourceText);
  const sceneCount = Math.min(MAX_SCENES, references.length, translatedSentences.length, originalSentences.length);
  const referenceGroups = distribute(references, sceneCount);
  const translatedParts = translatedSentences.length >= sceneCount
    ? distribute(translatedSentences, sceneCount).map(group => group.join(" ").trim())
    : distribute(narration.trim().split(/\\s+/), sceneCount).map(group => group.join(" ").trim());
  const originalParts = alignSourceClauses(sourceText, translatedParts);
  const sceneDuration = durationSeconds / sceneCount;
  const overallVisualStyle = safeCaption(visualSummary) || "Use only the visual style evidenced by the analysed source frames; do not invent a different style.";

  const scenes = referenceGroups.map((group, index) => {
    const first = group[0];
    const captions = group.map(ref => `Source scene ${ref.sceneIndex} at ${ref.timestampSeconds}s: ${ref.caption}`);
    const translatedContext = translatedParts[index];
    const originalContext = originalParts[index];
    const alignment = compareCaptionToNarration(group.map(ref => ref.caption), translatedContext);
    const visualPrompt = [
      "Generate one original 16:9 scene for this exact storyboard segment.",
      "The uploaded source video is analysis/reference material only. Never copy, trace, recreate pixel-for-pixel, crop, or reuse its footage.",
      "Preserve the subjects, actions, settings, relevant objects, and visual mood evidenced by these source frames.",
      `Overall visual characteristics observed in the source video: ${overallVisualStyle}`,
      "Use the translated TXT narration for this scene and the corresponding original-language TXT context together; do not illustrate unrelated words or invent events.",
      "The original-to-translated segment pairing is chronological and proportional, not semantically verified; flag any mismatch for human review.",
      "When the visual references do not establish a detail, keep it neutral rather than guessing.",
      "Do not add captions, subtitles, logos, watermarks, borders, collages, split screens, unrelated characters, or props.",
      ...captions,
      `Exact narration segment from the user's translated TXT (${translatedTextLanguage}): ${translatedContext}`,
      `Corresponding context segment from the user's original TXT (${sourceTextLanguage || "original language"}; preserve as supplied, do not translate or rewrite): ${originalContext}`,
      "Maintain chronological continuity and the source video's evidenced visual language while creating a genuinely new shot."
    ].join(" ");

    return {
      number: index + 1,
      title: first.caption.slice(0, 72) || `Scene ${index + 1}`,
      startSeconds: Math.round(index * sceneDuration),
      endSeconds: Math.round((index + 1) * sceneDuration),
      narrationPurpose: translatedContext,
      sourceTextContext: originalContext,
      sourceTextLanguage,
      translatedTextLanguage,
      sourceTextAlignment: {
        method: "chronological-proportional-clause-alignment",
        reviewRequired: true,
        note: "Original-language clauses are grouped in order by relative text length against the translated narration. This is a heuristic, not semantic bilingual alignment; review the paired segments before approval."
      },
      visualPrompt,
      sourceSceneIndices: group.map(ref => ref.sceneIndex),
      sourceTimestampsSeconds: group.map(ref => ref.timestampSeconds),
      evidenceAlignment: alignment,
      sourceTextAlignment: {
        method: "chronological-proportional-clause-alignment",
        reviewRequired: true
      },
      matchingGuidance: alignment.reviewRequired
        ? "Chronology and both uploaded texts are preserved, but the frame captions share no clear keywords with this translated text segment; require review rather than inventing a match."
        : `Visual references share these content keywords with the translated text segment: ${alignment.sharedKeywords.join(", ")}. Preserve the original text context and source-frame chronology.`
    };
  });

  return {
    title: title.trim().slice(0, 120),
    language: translatedTextLanguage,
    durationSeconds,
    narration: narration.trim().slice(0, 20000),
    sourceTextLanguage,
    translatedTextLanguage,
    sourceTextProvided: true,
    translatedTextProvided: true,
    visualAnalysisProvided: true,
    visualStyleReference: overallVisualStyle,
    scenes,
    sourceVideoUsed: false,
    generationMode: "grounded-reference-storyboard",
    notice: "This draft uses the analysed source video and both user-uploaded TXT files. Weak frame-to-text matches are flagged for review. No source footage is reused and no media assets have been generated yet."
  };
}
