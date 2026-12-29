import test from "node:test";
import assert from "node:assert/strict";
import { classifyProjectTopic, buildUniversalMediaPlan } from "../src/media/universal-media-intelligence.js";

test("recognises multiple subject signals without restricting the topic vocabulary", () => {
  const profile = classifyProjectTopic({
    title: "A journey through space",
    translatedText: "Astronomy explains how planets orbit distant stars inside a galaxy.",
    originalText: "النص الأصلي يشرح الكواكب والنجوم."
  });
  assert.ok(profile.domainHints.includes("space"));
  assert.ok(profile.domainHints.includes("science"));
  assert.equal(profile.openVocabulary, true);
  assert.equal(profile.unknownTopicsAllowed, true);
});

test("keeps unfamiliar subjects instead of rejecting them or forcing a fixed category", () => {
  const profile = classifyProjectTopic({
    title: "The secret life of bioluminescent fungi",
    translatedText: "Bioluminescent fungi glow in damp forests through unusual chemical reactions."
  });
  assert.equal(profile.openVocabulary, true);
  assert.ok(profile.topicTerms.includes("bioluminescent"));
  assert.ok(profile.topicTerms.includes("fungi"));
  assert.equal(profile.unknownTopicsAllowed, true);
});

test("creates scene-specific mixed-media recommendations with rights and free-use safeguards", () => {
  const plan = buildUniversalMediaPlan({
    title: "A short documentary",
    translatedText: "A whale swims through a deep ocean ecosystem. Scientists observe the animal.",
    originalText: "Original source context about marine wildlife.",
    scenes: [
      {
        number: 1,
        narrationPurpose: "A whale swims through a deep ocean ecosystem.",
        sourceTextContext: "Marine wildlife and ocean habitat.",
        sourceFrameCaptions: ["A whale swimming underwater"]
      },
      {
        number: 2,
        narrationPurpose: "Scientists explain how deep ocean ecosystems work.",
        sourceTextContext: "Scientific observations and marine biology."
      }
    ]
  });

  assert.equal(plan.fixedTopicWhitelist, false);
  assert.equal(plan.fixedMediaRatio, false);
  assert.equal(plan.noPaidFallback, true);
  assert.equal(plan.scenePlans.length, 2);
  for (const scene of plan.scenePlans) {
    assert.ok(scene.recommendedTypes.length > 0);
    assert.equal(scene.sourceDiscovery.providers.includes("wikimedia-commons"), true);
    assert.equal(scene.sourceDiscovery.automaticAssetSelection, false);
    assert.equal(scene.candidates.find(item => item.type === "ai-generated-video").available, false);
    assert.equal(scene.recommendedTypes.includes("ai-generated-video"), false);
    assert.equal(scene.rightsPolicy.rejectUnknownRights, true);
    assert.equal(scene.generationPolicy.paidProvidersEnabled, false);
    assert.equal(scene.generationPolicy.requireExplicitApprovalBeforePaidUsage, true);
  }
  assert.ok(plan.mediaTypes.includes("licensed-real-video"));
  assert.ok(plan.mediaTypes.includes("ai-generated-image"));
});

test("requires text and storyboard scenes rather than guessing a project subject", () => {
  assert.throws(() => buildUniversalMediaPlan({ translatedText: "", scenes: [{}] }), /translatedText is required/);
  assert.throws(() => buildUniversalMediaPlan({ translatedText: "A valid topic text" }), /scenes must contain/);
});
