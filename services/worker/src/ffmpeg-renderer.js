import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";

const MAX_INPUT_BYTES = 100 * 1024 * 1024;
const MAX_OUTPUT_BYTES = 500 * 1024 * 1024;

function mediaBytes(value, label) {
  const bytes = value?.bytes;
  if (!(bytes instanceof Uint8Array) || bytes.byteLength < 12 ||
      bytes.byteLength > MAX_INPUT_BYTES) {
    throw new Error(`INVALID_${label.toUpperCase()}_MEDIA`);
  }
  return Buffer.from(bytes);
}

function runFfmpeg(executable, args, timeoutMs) {
  return new Promise((resolve, reject) => {
    const child = spawn(executable, args, { stdio: ["ignore", "ignore", "pipe"] });
    let stderr = "";
    let settled = false;
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      finish(new Error("FFMPEG_RENDER_TIMEOUT"));
    }, timeoutMs);
    function finish(error) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (error) reject(error);
      else resolve();
    }
    child.stderr.on("data", chunk => {
      if (stderr.length < 12000) stderr += chunk.toString();
    });
    child.once("error", () => finish(new Error("FFMPEG_NOT_AVAILABLE")));
    child.once("close", code => {
      if (code === 0) finish();
      else finish(new Error("FFMPEG_RENDER_FAILED"));
    });
  });
}

async function probeAudioDuration(executable, filePath, timeoutMs) {
  return new Promise((resolve, reject) => {
    const child = spawn(executable, ["-v", "error", "-show_entries", "format=duration",
      "-of", "default=noprint_wrappers=1:nokey=1", filePath], { stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let settled = false;
    const timer = setTimeout(() => { child.kill("SIGKILL"); finish(new Error("AUDIO_DURATION_PROBE_TIMEOUT")); }, timeoutMs);
    function finish(error, duration) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (error) reject(error); else resolve(duration);
    }
    child.stdout.on("data", chunk => { if (stdout.length < 1000) stdout += chunk.toString(); });
    child.once("error", () => finish(new Error("FFPROBE_NOT_AVAILABLE")));
    child.once("close", code => {
      const duration = Number(stdout.trim());
      if (code !== 0 || !Number.isFinite(duration) || duration <= 0 || duration > 600) {
        finish(new Error("DIALOGUE_AUDIO_DURATION_INVALID"));
      } else finish(null, duration);
    });
  });
}

export function createFfmpegRenderer({
  executable = process.env.FFMPEG_PATH || "ffmpeg",
  probeExecutable = process.env.FFPROBE_PATH || "ffprobe",
  probeAudioDurationImpl,
  timeoutMs = 900000
} = {}) {
  if (typeof executable !== "string" || !executable.trim() ||
      typeof probeExecutable !== "string" || !probeExecutable.trim() ||
      !Number.isInteger(timeoutMs) || timeoutMs < 1000 || timeoutMs > 1800000) {
    throw new Error("INVALID_FFMPEG_CONFIGURATION");
  }

  const readAudioDuration = typeof probeAudioDurationImpl === "function"
    ? probeAudioDurationImpl
    : filePath => probeAudioDuration(probeExecutable, filePath, Math.min(timeoutMs, 30000));

  return async function renderMp4({
    visuals, audio, dialogueAudio = [], scenes, durationSeconds, width = 1920, height = 1080,
    frameRate = 30, format = "mp4"
  }) {
    if (format !== "mp4" || !Array.isArray(visuals) || !Array.isArray(scenes) ||
        visuals.length !== scenes.length || visuals.length < 1 || visuals.length > 10 ||
        !Number.isInteger(durationSeconds) || durationSeconds < 15 ||
        durationSeconds > 900 || width !== 1920 || height !== 1080 || frameRate !== 30) {
      throw new Error("INVALID_MP4_RENDER_REQUEST");
    }
    let expectedStart = 0;
    for (const scene of scenes) {
      if (!Number.isFinite(scene?.startSeconds) || !Number.isFinite(scene?.endSeconds) ||
          scene.startSeconds !== expectedStart || scene.endSeconds <= scene.startSeconds ||
          scene.endSeconds > durationSeconds) {
        throw new Error("INVALID_SCENE_TIMELINE");
      }
      expectedStart = scene.endSeconds;
    }
    if (expectedStart !== durationSeconds) throw new Error("INVALID_SCENE_TIMELINE");

    const imageFiles = visuals.map((item, index) => ({
      bytes: mediaBytes(item, "scene_visual"),
      extension: item.mimeType === "image/jpeg" ? "jpg" :
        item.mimeType === "image/webp" ? "webp" : "png",
      duration: scenes[index].endSeconds - scenes[index].startSeconds
    }));
    if (!Array.isArray(dialogueAudio) || dialogueAudio.length > 2000) {
      throw new Error("INVALID_DIALOGUE_AUDIO_TRACKS");
    }
    let previousDialogueStart = -1;
    const dialogueFiles = dialogueAudio.map((item, index) => {
      if (!Number.isFinite(item?.startSeconds) || !Number.isFinite(item?.endSeconds) ||
          item.startSeconds < 0 || item.startSeconds < previousDialogueStart ||
          item.endSeconds <= item.startSeconds || item.endSeconds > durationSeconds ||
          typeof item.speakerId !== "string" || !item.speakerId.trim()) {
        throw new Error("INVALID_DIALOGUE_AUDIO_TIMELINE");
      }
      previousDialogueStart = item.startSeconds;
      return { bytes: mediaBytes(item, "dialogue_audio"), startSeconds: item.startSeconds,
        endSeconds: item.endSeconds, speakerId: item.speakerId, index };
    });
    const audioBytes = audio ? mediaBytes(audio, "narration_audio") : null;
    if (!audioBytes && dialogueFiles.length === 0) {
      throw new Error("RENDER_AUDIO_TRACK_REQUIRED");
    }
    const audioExtension = audio?.mimeType === "audio/mpeg" ? "mp3" :
      audio?.mimeType === "audio/wav" ? "wav" :
      audio?.mimeType === "audio/ogg" ? "ogg" : "audio";
    const directory = await mkdtemp(join(tmpdir(), "slimani-render-"));
    try {
      const args = ["-hide_banner", "-loglevel", "error", "-y"];
      for (let index = 0; index < imageFiles.length; index += 1) {
        const item = imageFiles[index];
        const path = join(directory, `scene-${index}.${item.extension}`);
        await writeFile(path, item.bytes, { flag: "wx" });
        args.push("-loop", "1", "-t", String(item.duration), "-i", path);
      }
      if (audioBytes) {
        const audioPath = join(directory, `narration.${audioExtension}`);
        await writeFile(audioPath, audioBytes, { flag: "wx" });
        args.push("-i", audioPath);
      }
      for (const item of dialogueFiles) {
        const clipPath = join(directory, "dialogue-" + item.index + ".mp3");
        await writeFile(clipPath, item.bytes, { flag: "wx" });
        args.push("-i", clipPath);
      }

      const filters = imageFiles.map((_, index) => {
        const zoom = index % 2 === 0
          ? "min(1.0+on*0.00008,1.06)"
          : "max(1.0,1.06-on*0.00008)";
        return `[${index}:v]scale=1920:1080:force_original_aspect_ratio=increase,` +
          "crop=1920:1080,fps=30," +
          `zoompan=z='${zoom}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=1920x1080:fps=30,` +
          `setsar=1,format=yuv420p[v${index}]`;
      });
      let videoLabel = "v0";
      let timelineDuration = imageFiles[0].duration;
      const transitionDuration = Math.min(
        0.6,
        ...imageFiles.map(item => item.duration / 2)
      );
      for (let index = 1; index < imageFiles.length; index += 1) {
        const nextLabel = `xfade${index}`;
        const offset = Math.max(0, timelineDuration - transitionDuration);
        filters.push(
          `[${videoLabel}][v${index}]xfade=transition=fade:duration=${transitionDuration.toFixed(3)}:offset=${offset.toFixed(3)}[${nextLabel}]`
        );
        videoLabel = nextLabel;
        timelineDuration += imageFiles[index].duration - transitionDuration;
      }
      filters.push(`[${videoLabel}]null[outv]`);
      const fadeOutStart = Math.max(0, durationSeconds - 0.8);
      if (audioBytes) {
        const narrationInputIndex = imageFiles.length;
        filters.push(`[${narrationInputIndex}:a]loudnorm=I=-16:TP=-1.5:LRA=11,` +
          "afade=t=in:st=0:d=0.25," +
          `afade=t=out:st=${fadeOutStart}:d=0.8[narration]`);
      }
      const dialogueLabels = [];
      for (const item of dialogueFiles) {
        const inputIndex = imageFiles.length + (audioBytes ? 1 : 0) + item.index;
        const label = "dialogue" + item.index;
        const delayMs = Math.round(item.startSeconds * 1000);
        const slotDuration = item.endSeconds - item.startSeconds;
        const clipDuration = await readAudioDuration(
          join(directory, "dialogue-" + item.index + ".mp3"));
        const speedRatio = clipDuration / slotDuration;
        if (speedRatio > 1.5) throw new Error("DIALOGUE_AUDIO_EXCEEDS_SOURCE_TIMESLOT");
        const atempo = speedRatio > 1.001 ? "atempo=" + speedRatio.toFixed(3) + "," : "";
        filters.push(`[${inputIndex}:a]${atempo}atrim=duration=${slotDuration.toFixed(3)},` +
          `adelay=${delayMs}|${delayMs},apad,atrim=duration=${durationSeconds},volume=1.0[${label}]`);
        dialogueLabels.push(`[${label}]`);
      }
      const mixLabels = [...(audioBytes ? ["[narration]"] : []), ...dialogueLabels];
      filters.push(`${mixLabels.join("")}amix=inputs=${mixLabels.length}:duration=longest:` +
        `dropout_transition=0:normalize=0,alimiter=limit=0.95[aout]`);
      const outputPath = join(directory, "final.mp4");
      args.push(
        "-filter_complex", filters.join(";"),
        "-map", "[outv]", "-map", "[aout]",
        "-t", String(durationSeconds),
        "-c:v", "libx264", "-preset", "veryfast", "-pix_fmt", "yuv420p",
        "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart",
        outputPath
      );
      await runFfmpeg(executable, args, timeoutMs);
      const output = await readFile(outputPath);
      if (output.byteLength < 12 || output.byteLength > MAX_OUTPUT_BYTES ||
          output.toString("ascii", 4, 8) !== "ftyp") {
        throw new Error("FFMPEG_OUTPUT_INVALID");
      }
      return new Uint8Array(output);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  };
}
