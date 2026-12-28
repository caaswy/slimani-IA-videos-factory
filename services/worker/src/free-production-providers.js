import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";

const IMAGE_ENDPOINT = "https://image.pollinations.ai/prompt/";
const IMAGE_INTERVAL_MS = 46000;
const MAX_IMAGE_BYTES = 12 * 1024 * 1024;
const MAX_AUDIO_BYTES = 25 * 1024 * 1024;
const MAX_NARRATION_CHARS = 20000;

const sleep = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));

function imageMimeType(response) {
  const mime = (response.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
  return ["image/jpeg", "image/png", "image/webp"].includes(mime) ? mime : null;
}

function runTts(pythonExecutable, scriptPath, outputPath, voice, text) {
  return new Promise((resolve, reject) => {
    const child = spawn(pythonExecutable, [scriptPath, outputPath, voice], {
      stdio: ["pipe", "ignore", "pipe"]
    });
    let settled = false;
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      finish(new Error("EDGE_TTS_TIMEOUT"));
    }, 180000);
    function finish(error) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (error) reject(error);
      else resolve();
    }
    child.stderr.on("data", chunk => {
      if (stderr.length < 4000) stderr += chunk.toString();
    });
    child.once("error", () => finish(new Error("EDGE_TTS_NOT_AVAILABLE")));
    child.once("close", code => {
      finish(code === 0 ? null : new Error("EDGE_TTS_GENERATION_FAILED"));
    });
    child.stdin.end(text, "utf8");
  });
}

export function createFreeProductionProviders({
  fetchImpl = fetch,
  pythonExecutable = process.env.EDGE_TTS_PYTHON || "/opt/edge-tts-venv/bin/python",
  ttsScript = new URL("./scripts/generate_edge_tts.py", import.meta.url).pathname,
  voice = process.env.EDGE_TTS_VOICE || "en-US-ChristopherNeural",
  imageIntervalMs = IMAGE_INTERVAL_MS,
  sleepImpl = sleep
} = {}) {
  if (typeof fetchImpl !== "function" ||
      typeof pythonExecutable !== "string" || !pythonExecutable ||
      typeof ttsScript !== "string" || !ttsScript ||
      typeof voice !== "string" || !/^[a-z]{2}-[A-Z]{2}-[A-Za-z]+Neural$/.test(voice) ||
      !Number.isInteger(imageIntervalMs) || imageIntervalMs < 0 || imageIntervalMs > 300000) {
    throw new Error("INVALID_FREE_PROVIDER_CONFIGURATION");
  }

  let lastImageStartedAt = 0;
  // Child voices stay unavailable until a genuine child-voice model is verified.
  // Never let an environment variable map a child speaker to an adult voice.
  const speakerVoiceProfiles = Object.freeze({
    en: Object.freeze({
      man: { voiceId: process.env.EDGE_TTS_VOICE_MAN || process.env.EDGE_TTS_VOICE || voice },
      woman: { voiceId: process.env.EDGE_TTS_VOICE_WOMAN || "en-US-AriaNeural" }
    }),
    "ar-MA": Object.freeze({
      man: { voiceId: "ar-MA-JamalNeural" },
      woman: { voiceId: "ar-MA-MounaNeural" }
    }),
    "ar-EG": Object.freeze({
      man: { voiceId: "ar-EG-ShakirNeural" },
      woman: { voiceId: "ar-EG-SalmaNeural" }
    })
  });
  for (const localeProfiles of Object.values(speakerVoiceProfiles)) {
    for (const profile of Object.values(localeProfiles)) {
      if (!/^[a-z]{2}-[A-Z]{2}-[A-Za-z0-9]+Neural$/.test(profile.voiceId)) {
        throw new Error("INVALID_SPEAKER_VOICE_CONFIGURATION");
      }
    }
  }

  async function synthesizeSpeech({ text, voiceId, label }) {
    if (typeof text !== "string" || !text.trim() || text.length > MAX_NARRATION_CHARS ||
        typeof voiceId !== "string" || !/^[a-z]{2}-[A-Z]{2}-[A-Za-z0-9]+Neural$/.test(voiceId)) {
      throw new Error("INVALID_DIALOGUE_AUDIO_REQUEST");
    }
    const directory = await mkdtemp(join(tmpdir(), "slimani-dialogue-"));
    const outputPath = join(directory, label + ".mp3");
    try {
      await runTts(pythonExecutable, ttsScript, outputPath, voiceId, text.trim());
      const bytes = await readFile(outputPath);
      if (bytes.byteLength < 12 || bytes.byteLength > MAX_AUDIO_BYTES ||
          (bytes.toString("ascii", 0, 3) !== "ID3" &&
           !(bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0))) {
        throw new Error("EDGE_TTS_INVALID_AUDIO");
      }
      return { bytes: new Uint8Array(bytes), mimeType: "audio/mpeg" };
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  }

  return Object.freeze({
    speakerVoiceProfiles,
    async generateDialogueAudio({ text, voiceId, segmentIndex }) {
      if (!Number.isInteger(segmentIndex) || segmentIndex < 0 || segmentIndex > 1999) {
        throw new Error("INVALID_DIALOGUE_SEGMENT_INDEX");
      }
      return synthesizeSpeech({ text, voiceId, label: "segment-" + segmentIndex });
    },
    async generateSceneVisual({ prompt, aspectRatio = "16:9" }) {
      if (typeof prompt !== "string" || !prompt.trim() || prompt.length > 4000 ||
          aspectRatio !== "16:9") {
        throw new Error("INVALID_SCENE_VISUAL_PROMPT");
      }
      const url = new URL(encodeURIComponent(prompt.trim()), IMAGE_ENDPOINT);
      url.searchParams.set("width", "768");
      url.searchParams.set("height", "432");
      url.searchParams.set("nologo", "true");

      let response;
      for (let attempt = 0; attempt < 3; attempt += 1) {
        const wait = Math.max(0, imageIntervalMs - (Date.now() - lastImageStartedAt));
        if (wait) await sleepImpl(wait);
        lastImageStartedAt = Date.now();
        try {
          response = await fetchImpl(url, {
            method: "GET",
            headers: { accept: "image/jpeg,image/png,image/webp" },
            signal: AbortSignal.timeout(120000)
          });
        } catch {
          throw new Error("FREE_IMAGE_PROVIDER_UNAVAILABLE");
        }
        if (response.ok) break;
        if (![402, 429].includes(response.status)) {
          throw new Error("FREE_IMAGE_GENERATION_FAILED");
        }
        if (attempt === 2) throw new Error("FREE_IMAGE_PROVIDER_RATE_LIMITED");
        const retryAfter = Number(response.headers.get("retry-after"));
        const delay = Number.isFinite(retryAfter) && retryAfter > 0
          ? Math.min(120000, Math.max(imageIntervalMs, retryAfter * 1000))
          : imageIntervalMs;
        await sleepImpl(delay);
      }
      if (!response?.ok) throw new Error("FREE_IMAGE_PROVIDER_RATE_LIMITED");
      const mimeType = imageMimeType(response);
      if (!mimeType) throw new Error("FREE_IMAGE_PROVIDER_INVALID_FORMAT");
      const bytes = new Uint8Array(await response.arrayBuffer());
      if (bytes.byteLength < 12 || bytes.byteLength > MAX_IMAGE_BYTES) {
        throw new Error("FREE_IMAGE_PROVIDER_INVALID_SIZE");
      }
      return { bytes, mimeType };
    },

    async generateNarrationAudio({ text, language = "en", voiceStyle = "engaging" }) {
      if (typeof text !== "string" || !text.trim() ||
          text.length > MAX_NARRATION_CHARS || language !== "en" ||
          voiceStyle !== "engaging") {
        throw new Error("INVALID_ENGLISH_NARRATION_REQUEST");
      }
      return synthesizeSpeech({ text, voiceId: voice, label: "narration" });
    }
  });
}
