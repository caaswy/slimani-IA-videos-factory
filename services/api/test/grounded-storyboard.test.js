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
    sourceText: "The original source-language text explains the same market story. It describes the people and the stalls.",
    frames
  });

  assert.equal(plan.language, "en");
  assert.equal(plan.scenes.length, 10);
  assert.equal(plan.scenes.flatMap(scene => scene.sourceSceneIndices).length, 18);
  assert.equal(plan.scenes.map(scene => scene.narrationPurpose).join(" "), narration);
  assert.ok(plan.scenes.every(scene => scene.visualPrompt.includes("Generate one original 16:9 cinematic documentary-style still image")));
  assert.ok(plan.scenes.every(scene => scene.visualPrompt.includes("Source scene")));
  assert.ok(plan.scenes.every(scene => scene.visualPrompt.includes("Narration context from the user's translated TXT for this scene:")));
  assert.ok(plan.scenes.every(scene => typeof scene.sourceTextContext === "string" && scene.sourceTextContext.length > 0));
  assert.equal(plan.sourceVideoUsed, false);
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
