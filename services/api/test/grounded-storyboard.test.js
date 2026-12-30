import test from "node:test";
import assert from "node:assert/strict";
import { buildGroundedStoryboard } from "../src/projects/grounded-storyboard.js";

test("grounded storyboard preserves all source references and narration", () => {
  const frames = Array.from({ length: 18 }, (_, index) => ({
    sceneIndex: index + 1,
    timestampSeconds: index * 5,
    caption: `A person walks through market area ${index + 1}`
  }));
  const narration = "A person enters the market. They walk past the stalls. The camera follows the journey.";
  const plan = buildGroundedStoryboard({
    title: "Market story",
    durationSeconds: 60,
    narration,
    frames
  });

  assert.equal(plan.language, "en");
  assert.equal(plan.scenes.length, 10);
  assert.equal(plan.scenes.flatMap(scene => scene.sourceSceneIndices).length, 18);
  assert.equal(plan.scenes.map(scene => scene.narrationPurpose).join(" "), narration);
  assert.ok(plan.scenes.every(scene => scene.visualPrompt.includes("Generate one original 16:9 cinematic documentary-style still image")));
  assert.ok(plan.scenes.every(scene => scene.visualPrompt.includes("Source scene")));
  assert.ok(plan.scenes.every(scene => scene.visualPrompt.includes("Narration context for this scene:")));
  assert.equal(plan.sourceVideoUsed, false);
});

test("grounded storyboard rejects missing visual evidence", () => {
  assert.throws(() => buildGroundedStoryboard({
    title: "No frames",
    durationSeconds: 60,
    narration: "This is a sufficiently long English narration.",
    frames: []
  }), /GROUNDED_STORYBOARD_INPUT_INVALID/);
});

test("grounded storyboard carries uploaded original text as context while using translated narration", () => {
  const plan = buildGroundedStoryboard({
    title: "Bilingual source",
    durationSeconds: 60,
    narration: "The translated English narration is used for the voiceover and storyboard.",
    frames: [
      { sceneIndex: 1, timestampSeconds: 0, caption: "A busy old market" },
      { sceneIndex: 2, timestampSeconds: 8, caption: "A merchant prepares goods" }
    ],
    sourceContext: "النص الأصلي باللغة العربية يشرح تفاصيل السوق والتاجر.",
    sourceLanguage: "ar",
    narrationSource: "user-uploaded-translated-text"
  });

  assert.equal(plan.narrationSource, "user-uploaded-translated-text");
  assert.equal(plan.sourceLanguage, "ar");
  assert.ok(plan.narration.startsWith("The translated English narration"));
  assert.ok(plan.scenes.every(scene => scene.visualPrompt.includes("النص الأصلي باللغة العربية")));
});
