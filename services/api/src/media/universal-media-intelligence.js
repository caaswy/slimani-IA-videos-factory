const STOP_WORDS = new Set([
  "a","an","and","are","as","at","be","been","by","for","from","had","has","have","in","into","is","it","its","of","on","or","that","the","their","this","to","was","were","with",
  "في","من","على","إلى","عن","أن","إن","هو","هي","كان","كانت","هذا","هذه","ثم","و","أو","ما","لم","لا","قد","بعد","قبل","بين"
]);

const DOMAIN_SIGNALS = [
  { id: "history", terms: ["history","historical","war","empire","ancient","century","battle","تاريخ","حرب","إمبراطورية","معركة","قديم"] },
  { id: "animals", terms: ["animal","animals","wildlife","bird","birds","lion","whale","حيوان","حيوانات","طيور","أسد","حوت"] },
  { id: "ocean-nature", terms: ["ocean","sea","marine","coral","forest","nature","river","بحر","محيط","طبيعة","غابة","نهر"] },
  { id: "comedy", terms: ["comedy","funny","humor","joke","satire","كوميديا","فكاهة","مضحك","نكتة","ساخر"] },
  { id: "science", terms: ["science","scientific","astronomy","physics","chemistry","biology","experiment","علم","علوم","فلك","فيزياء","كيمياء","أحياء","تجربة"] },
  { id: "space", terms: ["space","planet","planetary","galaxy","universe","astronomy","فضاء","كوكب","مجرة","كون","فلك"] },
  { id: "travel", terms: ["travel","journey","tourism","destination","city","country","سفر","رحلة","سياحة","مدينة","بلد"] },
  { id: "technology", terms: ["technology","artificial intelligence","robot","computer","software","تقنية","تكنولوجيا","ذكاء اصطناعي","روبوت","حاسوب"] },
  { id: "sports", terms: ["sport","football","soccer","basketball","athlete","رياضة","كرة","لاعب","مباراة"] },
  { id: "culture", terms: ["culture","tradition","art","music","heritage","ثقافة","تراث","فن","موسيقى"] },
  { id: "business-economy", terms: ["business","economy","market","finance","company","اقتصاد","تجارة","سوق","مال","شركة"] }
];

function words(value) {
  return (String(value || "").toLocaleLowerCase().match(/[\p{L}\p{N}]+/gu) || [])
    .filter(word => word.length > 2 && !STOP_WORDS.has(word));
}

function unique(values) {
  return [...new Set(values)];
}

/**
 * Open-vocabulary topic profiling. Known signals add useful labels, but never
 * constrain accepted topics: unfamiliar subjects remain represented by their
 * salient terms and are still passed to the scene planner.
 */
export function classifyProjectTopic({ title = "", translatedText = "", originalText = "" } = {}) {
  const primary = String(translatedText || "").trim();
  const context = String(originalText || "").trim();
  const combined = [title, primary, context].filter(Boolean).join(" ");
  const normalized = combined.toLocaleLowerCase();
  const scores = DOMAIN_SIGNALS.map(domain => ({
    id: domain.id,
    score: domain.terms.reduce((sum, term) => sum + (normalized.includes(term) ? 1 : 0), 0)
  })).filter(item => item.score > 0).sort((a, b) => b.score - a.score);
  const frequency = new Map();
  for (const word of words(primary || combined)) frequency.set(word, (frequency.get(word) || 0) + 1);
  const salientTerms = [...frequency.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 12)
    .map(([term]) => term);
  const knownDomains = scores.slice(0, 3).map(item => item.id);
  return {
    method: "open-vocabulary-text-signals",
    primaryLanguageTextUsed: Boolean(primary),
    contextTextUsed: Boolean(context),
    title: String(title || "").trim().slice(0, 120),
    domainHints: knownDomains,
    topicTerms: salientTerms,
    topicLabel: knownDomains.length ? knownDomains.join(" + ") : (salientTerms.slice(0, 4).join(" / ") || "unclassified-subject"),
    openVocabulary: true,
    unknownTopicsAllowed: true,
    reviewRequired: true,
    note: "Domain hints are optional signals, not a closed taxonomy. Review the inferred topic against the complete uploaded text."
  };
}

function overlapScore(a, b) {
  const left = new Set(words(a));
  const right = new Set(words(b));
  if (!left.size || !right.size) return 0;
  let shared = 0;
  for (const token of left) if (right.has(token)) shared += 1;
  return Number((shared / Math.max(1, Math.min(left.size, right.size))).toFixed(3));
}

function chooseMediaStrategy({ narrationText, sourceContext = "", frameCaptions = [], domainHints = [] }) {
  const text = [narrationText, sourceContext].join(" ").toLocaleLowerCase();
  const captions = frameCaptions.join(" ");
  const evidenceScore = overlapScore(text, captions);
  const historical = domainHints.includes("history") || /war|battle|empire|ancient|حرب|معركة|إمبراطورية|تاريخ/.test(text);
  const natural = domainHints.some(item => ["animals", "ocean-nature"].includes(item)) ||
    /animal|wildlife|forest|ocean|sea|bird|حيوان|غابة|بحر|طيور/.test(text);
  const performance = domainHints.includes("comedy") || /comedy|funny|joke|sketch|كوميديا|مضحك|نكتة/.test(text);
  const abstract = domainHints.some(item => ["science", "space", "technology"].includes(item)) ||
    /theory|molecule|quantum|planet|galaxy|robot|algorithm|نظرية|جزيء|كوكب|مجرة|روبوت/.test(text);

  const candidates = [
    { type: "licensed-real-video", provider: "wikimedia-commons", available: true, reason: "Search multiple real-media libraries for a relevant video; verify the item-level rights and attribution before use.", base: historical || natural || performance ? 0.82 : 0.58 },
    { type: "licensed-real-image", provider: "wikimedia-commons", available: true, reason: "Compare multiple real-media libraries for a relevant image; verify the item-level rights and attribution before use.", base: historical || natural ? 0.8 : 0.55 },
    { type: "ai-generated-image", provider: "worker-free-image-provider", available: true, reason: "Create an original still when real media is unavailable, unsuitable, or visually misleading; upstream free-service availability is not guaranteed.", base: abstract || performance ? 0.82 : 0.68 },
    { type: "ai-generated-video", provider: null, available: false, reason: "Video generation is not configured in the current worker; do not select or promise it yet.", base: abstract || performance ? 0.76 : 0.52 }
  ].map(item => ({
    type: item.type,
    provider: item.provider,
    available: item.available,
    score: Number(Math.min(0.99, item.base + (evidenceScore > 0 ? 0.04 : 0)).toFixed(2)),
    reason: item.reason
  })).sort((a, b) => b.score - a.score);

  return {
    candidates,
    recommendedTypes: candidates.filter(item => item.available).slice(0, 2).map(item => item.type),
    evidenceRelevance: evidenceScore,
    selectionMode: "scene-contextual-not-fixed-ratio",
    fallback: "If no suitable licensed asset or configured generator is available, flag the scene for review; never silently substitute unrelated media."
  };
}

export function buildUniversalMediaPlan({ title = "", translatedText = "", originalText = "", scenes = [] } = {}) {
  if (typeof translatedText !== "string" || translatedText.trim().length < 1) {
    throw new TypeError("translatedText is required to infer the project's subject.");
  }
  if (!Array.isArray(scenes) || scenes.length < 1) {
    throw new TypeError("scenes must contain at least one storyboard scene.");
  }
  const topicProfile = classifyProjectTopic({ title, translatedText, originalText });
  const scenePlans = scenes.map((scene, index) => {
    const narrationText = String(scene.narrationPurpose || "");
    const sourceContext = String(scene.sourceTextContext || "");
    const frameCaptions = Array.isArray(scene.sourceFrameCaptions)
      ? scene.sourceFrameCaptions
      : [];
    const strategy = chooseMediaStrategy({
      narrationText,
      sourceContext,
      frameCaptions,
      domainHints: topicProfile.domainHints
    });
    return {
      sceneNumber: Number.isInteger(scene.number) ? scene.number : index + 1,
      subjectSummary: unique(words(narrationText + " " + sourceContext)).slice(0, 10).join(" "),
      ...strategy,
      sourceDiscovery: {
        providers: ["wikimedia-commons", "openverse", "nasa", "met", "cleveland", "loc", "artic", "europeana", "pexels", "pixabay", "flickr", "gbif", "inaturalist", "smithsonian", "internetArchive", "nps", "dvids", "usgsNims", "dpla", "rijksmuseum", "nasaGibs", "noaaSatelliteMaps", "eso", "getty", "wellcome", "ngaOpenAccess", "peerTubeFederation", "bhl", "nara", "openAerialMap", "openImages", "zenodo", "antisepia", "noaaOceanExploration", "cdcBroll"],
        contextualDataProviders: ["allmaps-historical-maps"],
        query: (narrationText + " " + sourceContext).replace(/\\s+/g, " ").trim().slice(0, 180),
        requiresPerAssetLicenseReview: true,
        automaticAssetSelection: false
      },
      rightsPolicy: {
        requireSourceUrl: true,
        requireLicenseOrPublicDomainEvidence: true,
        rejectUnknownRights: true,
        sourceVideoIsReferenceOnly: true
      },
      generationPolicy: {
        preferFreeOptions: true,
        paidProvidersEnabled: false,
        requireExplicitApprovalBeforePaidUsage: true,
        imageProviderStatus: "worker-provider-present-subject-to-upstream-availability",
        videoProviderStatus: "not-configured",
        providerStatus: "image-only-provider-present"
      }
    };
  });
  return {
    engine: "Universal Media Intelligence Engine",
    version: 1,
    topicProfile,
    scenePlans,
    supportedTopicPolicy: "open-vocabulary-any-subject-inferred-from-the-uploaded-text",
    mediaTypes: ["licensed-real-video", "licensed-real-image", "ai-generated-image", "ai-generated-video"],
    fixedTopicWhitelist: false,
    fixedMediaRatio: false,
    rightsFirst: true,
    noPaidFallback: true,
    notice: "This is a context-aware planning layer. It does not search, license, generate, download, or render media by itself."
  };
}
