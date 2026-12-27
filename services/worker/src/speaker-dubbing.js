const SPEAKER_TYPES = new Set(["man", "woman", "boy", "girl", "unknown"]);
const VOICE_ID_PATTERN = /^[a-z]{2}-[A-Z]{2}-[A-Za-z0-9]+Neural$/;

function fail(code) {
  throw new Error(code);
}

/**
 * Build a reviewable, speaker-aware dubbing plan from diarized dialogue segments.
 * Detection is deliberately separate: this function never guesses a person's
 * gender or age from text or audio. Uncertain classifications require review.
 */
export function buildSpeakerDubbingPlan({
  segments,
  speakers,
  durationSeconds,
  voiceProfiles
}) {
  if (!Array.isArray(segments) || segments.length < 1 || segments.length > 2000 ||
      !Array.isArray(speakers) || speakers.length < 1 || speakers.length > 100 ||
      !Number.isFinite(durationSeconds) || durationSeconds <= 0 ||
      !voiceProfiles || typeof voiceProfiles !== "object" || Array.isArray(voiceProfiles)) {
    fail("INVALID_SPEAKER_DUBBING_REQUEST");
  }

  const speakerMap = new Map();
  for (const speaker of speakers) {
    if (!speaker || typeof speaker.id !== "string" ||
        !/^[a-zA-Z0-9_-]{1,64}$/.test(speaker.id) ||
        speakerMap.has(speaker.id) || !SPEAKER_TYPES.has(speaker.type)) {
      fail("INVALID_DUBBING_SPEAKER");
    }
    const needsReview = speaker.type === "unknown" || speaker.reviewRequired === true;
    const profile = needsReview ? null : voiceProfiles[speaker.type];
    if (!needsReview && (!profile || typeof profile.voiceId !== "string" ||
        !VOICE_ID_PATTERN.test(profile.voiceId))) {
      fail("DUBBING_VOICE_PROFILE_UNAVAILABLE");
    }
    speakerMap.set(speaker.id, {
      id: speaker.id,
      type: speaker.type,
      reviewRequired: needsReview,
      voiceId: needsReview ? null : profile.voiceId
    });
  }

  let previousStart = -1;
  const plannedSegments = segments.map(segment => {
    if (!segment || typeof segment.speakerId !== "string" ||
        !speakerMap.has(segment.speakerId) ||
        typeof segment.text !== "string" || !segment.text.trim() ||
        segment.text.length > 20000 ||
        !Number.isFinite(segment.startSeconds) ||
        !Number.isFinite(segment.endSeconds) ||
        segment.startSeconds < 0 || segment.startSeconds < previousStart ||
        segment.endSeconds <= segment.startSeconds ||
        segment.endSeconds > durationSeconds) {
      fail("INVALID_DUBBING_DIALOGUE_SEGMENT");
    }
    previousStart = segment.startSeconds;
    const speaker = speakerMap.get(segment.speakerId);
    return {
      speakerId: speaker.id,
      speakerType: speaker.type,
      voiceId: speaker.voiceId,
      reviewRequired: speaker.reviewRequired,
      text: segment.text.trim(),
      startSeconds: segment.startSeconds,
      endSeconds: segment.endSeconds
    };
  });

  return {
    mode: "speaker-aware",
    durationSeconds,
    requiresReview: plannedSegments.some(segment => segment.reviewRequired),
    speakers: [...speakerMap.values()],
    segments: plannedSegments
  };
}

/** Apply a human-confirmed classification while retaining the speaker ID. */
export function correctSpeakerType(plan, speakerId, type, voiceProfiles) {
  if (!plan || plan.mode !== "speaker-aware" || !Array.isArray(plan.speakers) ||
      !SPEAKER_TYPES.has(type) || type === "unknown" ||
      !voiceProfiles || typeof voiceProfiles !== "object") {
    fail("INVALID_SPEAKER_CORRECTION");
  }
  const speaker = plan.speakers.find(item => item.id === speakerId);
  const profile = voiceProfiles[type];
  if (!speaker || !profile || typeof profile.voiceId !== "string" ||
      !VOICE_ID_PATTERN.test(profile.voiceId)) {
    fail("DUBBING_VOICE_PROFILE_UNAVAILABLE");
  }

  const speakers = plan.speakers.map(item => item.id === speakerId
    ? { ...item, type, reviewRequired: false, voiceId: profile.voiceId }
    : item);
  const segments = plan.segments.map(item => item.speakerId === speakerId
    ? { ...item, speakerType: type, reviewRequired: false, voiceId: profile.voiceId }
    : item);
  return {
    ...plan,
    speakers,
    segments,
    requiresReview: segments.some(item => item.reviewRequired)
  };
}
