const MAX_DURATION_SECONDS = 900;

function cleanTitle(value) {
  return String(value || "").replace(/[<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, 120);
}

function classifyTopic(topic) {
  const value = topic.toLowerCase();
  if (/history|ancient|civilization|empire|war|historical|past|origins/.test(value)) return "history";
  if (/space|planet|universe|ocean|animal|wildlife|nature|earth|climate|volcano|ocean/.test(value)) return "nature";
  if (/science|physics|biology|brain|human body|quantum|energy|scientific|chemistry/.test(value)) return "science";
  if (/technology|artificial intelligence|\bai\b|robot|computer|internet|future|innovation/.test(value)) return "technology";
  if (/life of|biography|\bwho was\b|\bwho is\b|inventor|scientist|leader/.test(value)) return "biography";
  return "general";
}

function createNarration(topic) {
  const kind = classifyTopic(topic);
  const openings = {
    history: `Imagine standing at the edge of a moment that changed the course of history. What made ${topic} so significant, and what can its story still teach us today?`,
    nature: `Look closer at ${topic}, and an extraordinary story begins to unfold. What is happening beneath the surface, and why does it matter to the world around us?`,
    science: `One question can change the way we see the world: what is really happening in ${topic}? The answer begins with a few ideas worth exploring.`,
    technology: `Something is changing the way we live, work, and think. To understand ${topic}, we need to look beyond the headlines and see how the pieces fit together.`,
    biography: `Every remarkable life is shaped by choices, challenges, and turning points. The story of ${topic} invites us to look beyond the name and understand the journey.`,
    general: `What is the real story behind ${topic}? There is more to this subject than the first impression suggests, and the most interesting part is how its details connect.`
  };
  const middle = {
    history: [
      `To understand ${topic}, begin with the world in which the story took shape. The people, pressures, and circumstances around an event can be just as important as the event itself.`,
      "Then look at the turning points. Decisions rarely happen in isolation; each one can create consequences that reach far beyond the moment.",
      "The wider picture helps separate lasting significance from the details that are easy to forget. It also reminds us that history is shaped by people living with uncertainty."
    ],
    nature: [
      `The story of ${topic} is connected to a much larger system. Small changes can influence other parts of that system, sometimes in ways that are difficult to see at first.`,
      "Follow the connections: the environment, the living things within it, and the conditions that allow change to happen. Each part helps explain the whole.",
      "The deeper lesson is about balance and interdependence. What happens in one place can matter far beyond what we can see."
    ],
    science: [
      `A useful way to explore ${topic} is to start with the basic principle, then ask what evidence supports it. Clear explanations begin with simple questions.`,
      "Next, connect the mechanism to its effects. When we understand how one part influences another, a complicated idea becomes easier to follow.",
      "Science moves forward by testing explanations, questioning assumptions, and improving what we know. That process is as important as any single discovery."
    ],
    technology: [
      `The important question about ${topic} is not only what it can do, but what problem it is designed to solve. Purpose gives technology its meaning.`,
      "Consider how the underlying idea becomes something people can actually use. Design, access, reliability, and real-world consequences all shape the result.",
      "Every new capability brings choices. Understanding both the opportunities and the limitations gives us a more useful view of what may come next."
    ],
    biography: [
      `To understand ${topic}, look at the circumstances that shaped the journey. Background, opportunity, setbacks, and personal decisions can all influence what comes next.`,
      "The defining moments are not always the most public ones. Often, progress comes through persistence, difficult choices, and lessons learned along the way.",
      "Looking at the wider legacy means asking what changed, who was affected, and which parts of the story continue to matter."
    ],
    general: [
      `A good starting point for understanding ${topic} is to identify its central idea and the context around it. Without that context, individual details can be misleading.`,
      "Now consider the main elements one by one. Notice how they relate, where the important questions remain, and which details deserve a closer look.",
      "When the connections become clear, the subject is easier to understand. The aim is not simply to collect facts, but to see the bigger picture."
    ]
  };
  const closing = {
    history: `The story of ${topic} is more than a record of what happened. It is an invitation to understand how choices shape the world we inherit.`,
    nature: `The story of ${topic} reminds us that the natural world is connected, dynamic, and worth understanding. The more closely we look, the more there is to discover.`,
    science: `The most valuable result of exploring ${topic} is a better question, supported by evidence. Curiosity is where understanding begins.`,
    technology: `What comes next for ${topic} will be shaped not just by what becomes possible, but by the decisions people make about how to use it.`,
    biography: `Ultimately, the story of ${topic} is about more than one person. It is about the choices, challenges, and ideas that leave a mark beyond a lifetime.`,
    general: `So the key takeaway is to look beyond the obvious, follow the connections, and keep asking thoughtful questions about ${topic}. That is where real understanding begins.`
  };
  return [openings[kind], ...middle[kind], closing[kind]].join("\n\n");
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

  return Object.freeze({
    status: "draft_preview",
    provider: "deterministic-topic-script",
    title: topic,
    language: "en",
    durationSeconds,
    sourceVideoUsed: false,
    requiresUserApproval: true,
    notice: "Draft preview only. The script is tailored to the project title using topic-aware templates; it is not factual AI research or analysis of the uploaded source video. Verify factual claims before approval. No images, audio, or MP4 have been generated.",
    narration: createNarration(topic),
    scenes
  });
}
