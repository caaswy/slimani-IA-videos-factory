const MAX_DURATION_SECONDS = 900;

function cleanTitle(value) {
  return String(value || "").replace(/[<>\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 120);
}

export function createDraftProductionPlan({ title, durationSeconds = 60 }) {
  const topic = cleanTitle(title);
  if (!topic) throw new Error("PROJECT_TITLE_REQUIRED");
  if (!Number.isInteger(durationSeconds) || durationSeconds < 15 || durationSeconds > MAX_DURATION_SECONDS) {
    throw new Error("INVALID_DURATION");
  }

  const sceneCount = Math.max(3, Math.min(10, Math.ceil(durationSeconds / 15)));
  const sceneRoles = [
    { label: "Opening hook", purpose: "Introduce a compelling question about the topic." },
    { label: "Context", purpose: "Establish the setting and essential background." },
    { label: "Key idea", purpose: "Explain the first important idea with a clear visual metaphor." },
    { label: "Deep dive", purpose: "Show a second perspective or meaningful detail." },
    { label: "Turning point", purpose: "Reveal the most surprising or important implication." },
    { label: "Evidence and detail", purpose: "Use illustrative, non-documentary imagery to support the explanation." },
    { label: "Wider meaning", purpose: "Connect the topic to everyday life or a broader consequence." },
    { label: "Takeaway", purpose: "Summarise the central message." },
    { label: "Final image", purpose: "End with a memorable visual and concise closing line." },
    { label: "End card", purpose: "Close cleanly without platform branding or automatic publishing." }
  ];

  const scenes = Array.from({ length: sceneCount }, (_, index) => {
    const role = sceneRoles[index % sceneRoles.length];
    const startSeconds = Math.floor(index * durationSeconds / sceneCount);
    const endSeconds = Math.floor((index + 1) * durationSeconds / sceneCount);
    return {
      number: index + 1,
      title: role.label,
      startSeconds,
      endSeconds,
      narrationPurpose: role.purpose,
      visualPrompt: `Create an entirely original cinematic visual about "${topic}". ${role.purpose} Use a coherent visual style, realistic lighting, strong composition, 16:9 landscape framing, and no text, logos, watermarks, or footage copied from the source video.`
    };
  });

  const narration = [
    `What makes ${topic} worth understanding? The answer is more interesting than it first appears.`,
    `To understand it, start with the bigger picture. Every detail has a context, and that context helps explain why this subject matters.`,
    `The key idea is to look beyond the obvious. Consider the connections, the changes, and the details that are easy to miss.`,
    `When these pieces come together, a clearer story begins to emerge. It is a useful reminder that the most important insight often comes from seeing the whole picture.`,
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
