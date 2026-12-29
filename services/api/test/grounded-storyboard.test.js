import test from "node:test";
import assert from "node:assert/strict";
import { buildGroundedStoryboard } from "../src/projects/grounded-storyboard.js";

test("grounded storyboard uses both uploaded texts and analysed video references", () => {
  const frames = Array.from({ length: 18 }, (_, index) => ({
    sceneIndex: index + 1,
    timestampSeconds: index * 5,
    caption: `A person walks through market area ${index + 1}`
  }));
  const narration = "A person enters the market. They walk past the stalls. The camera follows the journey.";
  const sourceText = "The original source-language text explains the same market story. It describes the people and the stalls.";
  const plan = buildGroundedStoryboard({
    title: "Market story",
    durationSeconds: 60,
    narration,
    sourceText,
    sourceTextLanguage: "ar",
    translatedTextLanguage: "en",
    visualSummary: "Warm natural daylight, handheld camera movement, and a documentary look.",
    frames
  });

  assert.equal(plan.language, "en");
  assert.equal(plan.sourceTextProvided, true);
  assert.equal(plan.translatedTextProvided, true);
  assert.equal(plan.visualAnalysisProvided, true);
  assert.equal(plan.sourceTextLanguage, "ar");
  assert.equal(plan.translatedTextLanguage, "en");
  assert.equal(plan.visualStyleReference, "Warm natural daylight, handheld camera movement, and a documentary look.");
  assert.equal(plan.scenes.length, 10);
  assert.equal(plan.scenes.flatMap(scene => scene.sourceSceneIndices).length, 18);
  assert.equal(plan.scenes.map(scene => scene.narrationPurpose).join(" "), narration);
  assert.ok(plan.scenes.every(scene => scene.visualPrompt.includes("Generate one original 16:9 scene")));
  assert.ok(plan.scenes.every(scene => scene.visualPrompt.includes("Source scene")));
  assert.ok(plan.scenes.every(scene => scene.visualPrompt.includes("Exact narration segment from the user's translated TXT (en):")));
  assert.ok(plan.scenes.every(scene => scene.visualPrompt.includes("Corresponding context segment from the user's original TXT (ar")));
  assert.ok(plan.scenes.every(scene => typeof scene.sourceTextContext === "string" && scene.sourceTextContext.length > 0));
  assert.ok(plan.scenes.every(scene => Array.isArray(scene.evidenceAlignment.sharedKeywords)));
  assert.equal(plan.sourceVideoUsed, false);
});

test("grounded storyboard flags scenes without a clear frame-to-translation match", () => {
  const plan = buildGroundedStoryboard({
    title: "Evidence check",
    durationSeconds: 30,
    narration: "A sufficiently long sentence about astronomy and distant planets.",
    sourceText: "هذا نص أصلي كافٍ يشرح الموضوع والسياق باللغة الأصلية.",
    sourceTextLanguage: "ar",
    translatedTextLanguage: "en",
    frames: [
      { sceneIndex: 1, timestampSeconds: 0, caption: "A crowded railway station" },
      { sceneIndex: 2, timestampSeconds: 12, caption: "A busy railway platform" }
    ]
  });
  assert.ok(plan.scenes.every(scene => scene.evidenceAlignment.reviewRequired));
  assert.ok(plan.scenes.every(scene => scene.matchingGuidance.includes("require review")));
});

test("grounded storyboard rejects missing visual evidence", () => {
  assert.throws(() => buildGroundedStoryboard({
    title: "No frames",
    durationSeconds: 60,
    narration: "This is a sufficiently long English narration.",
    sourceText: "This is the original user-provided source text.",
    frames: []
  }), /GROUNDED_STORYBOARD_INPUT_INVALID/);
});
