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
  assert.equal(plan.scenes.length, 2);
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

test("aligns Arabic source clauses with the matching English narration segments in chronological order", () => {
  const sourceText = "في الثامن والعشرين من يونيو عام 1332 للهجرة دوت رصاصتان في شوارع سراييفو. سقط ولي عهد النمسا الأرشيدوق فرانس فرديناند وزوجته صوفي، ومن تلك اللحظة بدأ العالم ينزلق نحو الهاوية. خلال أسابيع تساقطت التحالفات كأحجار الدومينو. ألمانيا والنمسا في جهة، وفرنسا وروسيا وبريطانيا في الجهة الأخرى. زحفت الجيوش الألمانية من بروكسل نحو باريس، لكنها توقفت عند نهر المارن، فحفر الجنود الخنادق وتجمدت الجبهة أربع سنوات، ودخلت الدولة العثمانية الحرب إلى جانب ألمانيا، فامتدت النار إلى الدردنيل وفلسطين والعراق، وظهرت أسلحة لم يعرفها البشر من قبل، الدبابات والطائرات والغاز السام. وفي الحادي عشر من نوفمبر عام 1337 للهجرة صمتت المدافع أخيرا. قتل ملايين الجنود وسقطت أربع إمبراطوريات وتغيرت خريطة العالم إلى الأبد.";
  const narration = "On 28 June 1914 (1332 AH), two shots rang out in the streets of Sarajevo. Archduke Franz Ferdinand, heir to the Austrian throne, and his wife Sophie fell, and from that moment the world began its slide into the abyss. Within weeks, the alliances toppled into war like dominoes: Germany and Austria on one side; France, Russia and Britain on the other. The German armies marched from Brussels towards Paris, only to be halted at the River Marne. Soldiers dug trenches, and the front remained frozen for four years. The Ottoman Empire entered the war on Germany’s side, and the flames spread to the Dardanelles, Palestine and Iraq. Weapons humanity had never known before appeared: tanks, aircraft and poison gas. On 11 November 1918 (1337 AH), the guns at last fell silent. Millions of soldiers had been killed, four empires had collapsed, and the map of the world had changed forever.";
  const frames = Array.from({ length: 7 }, (_, index) => ({
    sceneIndex: index + 1,
    timestampSeconds: index * 9,
    caption: `Historical reference scene ${index + 1}`
  }));
  const plan = buildGroundedStoryboard({
    title: "World War I",
    durationSeconds: 60,
    narration,
    sourceText,
    sourceTextLanguage: "ar",
    translatedTextLanguage: "en",
    frames
  });

  assert.equal(plan.scenes.length, 7);
  assert.match(plan.scenes[0].sourceTextContext, /سراييفو/);
  assert.match(plan.scenes[0].sourceTextContext, /فرانس فرديناند/);
  assert.match(plan.scenes[0].sourceTextContext, /ومن تلك اللحظة بدأ العالم ينزلق نحو الهاوية/);
  assert.doesNotMatch(plan.scenes[1].sourceTextContext, /ومن تلك اللحظة/);
  assert.match(plan.scenes[1].sourceTextContext, /فرنسا وروسيا وبريطانيا في الجهة الأخرى/);
  assert.match(plan.scenes[2].sourceTextContext, /توقفت عند نهر المارن/);
  assert.doesNotMatch(plan.scenes[2].sourceTextContext, /الخنادق/);
  assert.match(plan.scenes[3].sourceTextContext, /ودخلت الدولة العثمانية الحرب إلى جانب ألمانيا/);
  assert.match(plan.scenes[3].sourceTextContext, /الدردنيل وفلسطين والعراق/);
  assert.doesNotMatch(plan.scenes[4].sourceTextContext, /الدردنيل/);
  assert.match(plan.scenes[1].sourceTextContext, /التحالفات/);
  assert.match(plan.scenes[1].sourceTextContext, /ألمانيا والنمسا/);
  assert.match(plan.scenes[2].sourceTextContext, /بروكسل/);
  assert.match(plan.scenes[3].sourceTextContext, /الخنادق/);
  assert.match(plan.scenes[4].sourceTextContext, /الدبابات والطائرات والغاز السام/);
  assert.doesNotMatch(plan.scenes[4].sourceTextContext, /الدردنيل وفلسطين والعراق/);
  assert.match(plan.scenes[5].sourceTextContext, /الحادي عشر من نوفمبر/);
  assert.match(plan.scenes[6].sourceTextContext, /أربع إمبراطوريات/);
  assert.ok(plan.scenes.every(scene => scene.sourceTextAlignment.reviewRequired));
  assert.equal(plan.scenes.map(scene => scene.sourceTextContext).join(" ").replace(/\\s+/g, " ").trim(),
    sourceText.replace(/\\s+/g, " ").trim());
});
