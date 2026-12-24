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

export function createFfmpegRenderer({
  executable = process.env.FFMPEG_PATH || "ffmpeg",
  timeoutMs = 900000
} = {}) {
  if (typeof executable !== "string" || !executable.trim() ||
      !Number.isInteger(timeoutMs) || timeoutMs < 1000 || timeoutMs > 1800000) {
    throw new Error("INVALID_FFMPEG_CONFIGURATION");
  }

  return async function renderMp4({
    visuals, audio, scenes, durationSeconds, width = 1920, height = 1080,
    frameRate = 30, format = "mp4"
  }) {
    if (format !== "mp4" || !Array.isArray(visuals) || !Array.isArray(scenes) ||
        visuals.length !== scenes.length || visuals.length < 1 || visuals.length > 10 ||
        !Number.isInteger(durationSeconds) || durationSeconds < 15 ||
        durationSeconds > 900 || width !== 1920 || height !== 1080 || frameRate !== 30) {
      throw new Error("INVALID_MP4_RENDER_REQUEST");
    }
    const imageFiles = visuals.map((item, index) => ({
      bytes: mediaBytes(item, "scene_visual"),
      extension: item.mimeType === "image/jpeg" ? "jpg" :
        item.mimeType === "image/webp" ? "webp" : "png",
      duration: scenes[index].endSeconds - scenes[index].startSeconds
    }));
    if (imageFiles.some(item => !Number.isFinite(item.duration) || item.duration <= 0)) {
      throw new Error("INVALID_SCENE_DURATION");
    }
    const audioBytes = mediaBytes(audio, "narration_audio");
    const audioExtension = audio.mimeType === "audio/mpeg" ? "mp3" :
      audio.mimeType === "audio/wav" ? "wav" :
      audio.mimeType === "audio/ogg" ? "ogg" : "audio";
    const directory = await mkdtemp(join(tmpdir(), "slimani-render-"));
    try {
      const args = ["-hide_banner", "-loglevel", "error", "-y"];
      for (let index = 0; index < imageFiles.length; index += 1) {
        const item = imageFiles[index];
        const path = join(directory, `scene-${index}.${item.extension}`);
        await writeFile(path, item.bytes, { flag: "wx" });
        args.push("-loop", "1", "-t", String(item.duration), "-i", path);
      }
      const audioPath = join(directory, `narration.${audioExtension}`);
      await writeFile(audioPath, audioBytes, { flag: "wx" });
      args.push("-i", audioPath);

      const filters = imageFiles.map((_, index) =>
        `[${index}:v]scale=1920:1080:force_original_aspect_ratio=decrease,` +
        "pad=1920:1080:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=30,format=yuv420p" +
        `[v${index}]`
      );
      const inputs = imageFiles.map((_, index) => `[v${index}]`).join("");
      filters.push(`${inputs}concat=n=${imageFiles.length}:v=1:a=0[outv]`);
      const outputPath = join(directory, "final.mp4");
      args.push(
        "-filter_complex", filters.join(";"),
        "-map", "[outv]", "-map", `${imageFiles.length}:a:0`,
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
