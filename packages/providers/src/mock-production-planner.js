const MAX_DURATION_SECONDS = 900;

function cleanTitle(value) {
  return String(value || "").replace(/[<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, 120);
}

const SCENE_DIRECTIONS = [
  { label: "Opening hook", purpose: "Introduce a compelling question about the topic.", shot: "epic wide establishing shot with a striking foreground subject, layered depth, and a clear visual question", camera: "slow cinematic push-in", light: "dramatic directional light with rich but natural contrast" },
  { label: "Context", purpose: "Establish the setting and essential background.", shot: "immersive environmental wide shot with a human-scale subject, foreground detail, and strong depth", camera: "steady lateral camera movement", light: "soft natural light with a polished cinematic colour grade" },
  { label: "Key idea", purpose: "Explain the first important idea with a clear visual metaphor.", shot: "visually memorable medium shot built around one instantly readable visual metaphor and a clear action", camera: "gentle controlled orbit", light: "shaped studio-quality light with dimensional shadows" },
  { label: "Deep dive", purpose: "Show a second perspective or meaningful detail.", shot: "intimate cinematic close-up revealing tactile texture, fine detail, and a compelling focal point", camera: "subtle macro push-in", light: "precise edge lighting with soft highlights" },
  { label: "Turning point", purpose: "Reveal the most surprising or important implication.", shot: "dynamic low-angle composition capturing a decisive moment, strong silhouette, and dramatic scale", camera: "measured cinematic reveal", light: "high-contrast dramatic lighting with controlled highlights" },
  { label: "Evidence and detail", purpose: "Use illustrative, non-documentary imagery to support the explanation.", shot: "clear illustrative cutaway with foreground and background layers", camera: "stable documentary-style framing", light: "balanced realistic lighting" },
  { label: "Wider meaning", purpose: "Connect the topic to everyday life or a broader consequence.", shot: "human-scale environmental composition", camera: "slow pull-back revealing context", light: "warm natural golden-hour light" },
  { label: "Takeaway", purpose: "Summarise the central message.", shot: "simple uncluttered composition with one memorable focal point", camera: "slow confident push-in", light: "clean soft key light" },
  { label: "Final image", purpose: "End with a memorable visual and concise closing line.", shot: "cinematic wide closing composition", camera: "gentle pull-back", light: "beautiful atmospheric backlight" },
  { label: "End card", purpose: "Close cleanly without platform branding or automatic publishing.", shot: "minimal atmospheric closing image related to the topic", camera: "locked-off composition", light: "soft balanced light" }
];

export function createDraftProductionPlan({ title, durationSeconds = 60 }) {
  const topic = cleanTitle(title);
  if (!topic) throw new Error("PROJECT_TITLE_REQUIRED");
  if (!Number.isInteger(durationSeconds) || durationSeconds < 15 || durationSeconds > MAX_DURATION_SECONDS) {
    throw new Error("INVALID_DURATION");
  }

  const sceneCount = Math.max(3, Math.min(10, Math.ceil(durationSeconds / 15)));
  const scenes = Array.from({ length: sceneCount }, (_, index) => {
    const direction = SCENE_DIRECTIONS[index % SCENE_DIRECTIONS.length];
    const startSeconds = Math.floor(index * durationSeconds / sceneCount);
    const endSeconds = Math.floor((index + 1) * durationSeconds / sceneCount);
    const visualPrompt = [
      `Create an entirely original cinematic visual about "${topic}".`,
      direction.purpose,
      `Shot design: ${direction.shot}.`,
      `Camera: ${direction.camera}.`,
      `Lighting: ${direction.light}.`,
      "Style: premium cinematic documentary, photorealistic detail, natural materials, believable scale, refined art direction, rich colour separation, subtle atmospheric depth, and an immediately engaging visual.",
      "Make every scene feel like a carefully directed film frame: one clear subject, a meaningful action or visual discovery, foreground-midground-background depth, and deliberate composition.",
      "Maintain a coherent visual identity across the full film: consistent subject appearance, consistent wardrobe and environment where relevant, a restrained teal-and-warm-neutral cinematic grade, realistic proportions, and a clear focal subject. Vary camera distance and composition from the previous scene; do not repeat the same framing.",
      "Landscape 16:9 composition. No captions, typography, logos, watermarks, borders, split screens, or copied source-video frames."
    ].join(" ");

    return {
      number: index + 1,
      title: direction.label,
      startSeconds,
      endSeconds,
      narrationPurpose: direction.purpose,
      visualPrompt
    };
  });

  const narration = [
    `What makes ${topic} worth understanding? The answer is more interesting than it first appears.`,
    "To understand it, start with the bigger picture. Every detail has a context, and that context helps explain why this subject matters.",
    "The key idea is to look beyond the obvious. Consider the connections, the changes, and the details that are easy to miss.",
    "When these pieces come together, a clearer story begins to emerge. It is a useful reminder that the most important insight often comes from seeing the whole picture.",
    `So the takeaway is simple: ${topic} deserves a closer look. Keep asking questions, examine the details, and follow the evidence.`
  ].join("\n\n");

  return Object.freeze({
    status: "draft_preview",
    provider: "deterministic-mock",
    title: topic,
    language: "en",
    durationSeconds,
    sourceVideoUsed: false,
    requiresUserApproval: true,
    notice: "Draft preview only. This plan is based on the project title, not AI analysis of the uploaded source video. No images, audio, or MP4 have been generated.",
    narration,
    scenes
  });
}
