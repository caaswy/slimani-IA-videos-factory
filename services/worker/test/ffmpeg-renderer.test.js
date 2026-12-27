import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, readFile, chmod, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createFfmpegRenderer } from "../src/ffmpeg-renderer.js";

test("FFmpeg renderer assembles validated media with cinematic motion and mastered audio", async () => {
  const directory = await mkdtemp(join(tmpdir(), "slimani-fake-ffmpeg-"));
  try {
    const executable = join(directory, "fake-ffmpeg");
    const argsPath = join(directory, "ffmpeg-args.txt");
    await writeFile(executable, "#!/usr/bin/env node\n" +
      "import('node:fs').then(({writeFileSync}) => {" +
      `writeFileSync(${JSON.stringify(argsPath)}, process.argv.slice(2).join(" "));` +
      "const out = process.argv.at(-1);" +
      "const bytes = Buffer.alloc(16);" +
      "bytes.write('ftyp', 4, 'ascii');" +
      "writeFileSync(out, bytes);" +
      "});\n");
    await chmod(executable, 0o755);
    const renderMp4 = createFfmpegRenderer({ executable, timeoutMs: 5000 });
    const bytes = await renderMp4({
      visuals: [
        { bytes: new Uint8Array(16), mimeType: "image/png" },
        { bytes: new Uint8Array(16), mimeType: "image/png" }
      ],
      audio: { bytes: new Uint8Array(16), mimeType: "audio/wav" },
      scenes: [
        { startSeconds: 0, endSeconds: 7.5 },
        { startSeconds: 7.5, endSeconds: 15 }
      ],
      durationSeconds: 15
    });
    assert.equal(bytes.byteLength, 16);
    assert.equal(Buffer.from(bytes).toString("ascii", 4, 8), "ftyp");
    const args = await readFile(argsPath, "utf8");
    assert.match(args, /zoompan=/);
    assert.match(args, /xfade=transition=fade:duration=0.600:offset=6.900/);
    assert.match(args, /null\[outv\]/);
    assert.doesNotMatch(args, /concat=n=/);
    assert.match(args, /loudnorm=/);
    assert.match(args, /afade=t=in/);
    assert.match(args, /afade=t=out/);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("FFmpeg renderer rejects invalid media, scene counts and discontinuous timelines", async () => {
  const renderMp4 = createFfmpegRenderer({ executable: "/not/a/real/ffmpeg" });
  await assert.rejects(() => renderMp4({
    visuals: [], audio: { bytes: new Uint8Array(16) }, scenes: [],
    durationSeconds: 30
  }), { message: "INVALID_MP4_RENDER_REQUEST" });
  await assert.rejects(() => renderMp4({
    visuals: [{ bytes: new Uint8Array(4) }],
    audio: { bytes: new Uint8Array(16) },
    scenes: [{ startSeconds: 0, endSeconds: 20 }],
    durationSeconds: 20
  }), { message: "INVALID_SCENE_VISUAL_MEDIA" });
  await assert.rejects(() => renderMp4({
    visuals: [
      { bytes: new Uint8Array(16), mimeType: "image/png" },
      { bytes: new Uint8Array(16), mimeType: "image/png" }
    ],
    audio: { bytes: new Uint8Array(16), mimeType: "audio/wav" },
    scenes: [
      { startSeconds: 0, endSeconds: 10 },
      { startSeconds: 11, endSeconds: 20 }
    ],
    durationSeconds: 20
  }), { message: "INVALID_SCENE_TIMELINE" });
});


test("FFmpeg renderer delays speaker dialogue clips to their source timestamps and mixes them with narration", async () => {
  const directory = await mkdtemp(join(tmpdir(), "slimani-dialogue-ffmpeg-"));
  try {
    const executable = join(directory, "fake-ffmpeg");
    const argsPath = join(directory, "ffmpeg-args.txt");
    await writeFile(executable, "#!/usr/bin/env node\n" +
      "const fs = require('node:fs');" +
      `fs.writeFileSync(${JSON.stringify(argsPath)}, process.argv.slice(2).join(" "));` +
      "const bytes = Buffer.alloc(16); bytes.write('ftyp',4,'ascii'); fs.writeFileSync(process.argv.at(-1),bytes);\n");
    await chmod(executable, 0o755);
    const renderMp4 = createFfmpegRenderer({ executable, probeAudioDurationImpl: async () => 1.0, timeoutMs: 5000 });
    await renderMp4({
      visuals: [{ bytes: new Uint8Array(16), mimeType: "image/png" }],
      audio: { bytes: new Uint8Array(16), mimeType: "audio/wav" },
      dialogueAudio: [{
        bytes: new Uint8Array(16), mimeType: "audio/mpeg", speakerId: "speaker-1",
        startSeconds: 3.25, endSeconds: 5
      }],
      scenes: [{ startSeconds: 0, endSeconds: 15 }],
      durationSeconds: 15
    });
    const args = await readFile(argsPath, "utf8");
    assert.match(args, /adelay=3250\|3250/);
    assert.match(args, /atrim=duration=1\.750/);
    assert.match(args, /amix=inputs=2/);
    assert.match(args, /dialogue0/);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("FFmpeg renderer supports dialogue-only audio without a duplicate narration track", async () => {
  const directory = await mkdtemp(join(tmpdir(), "slimani-dialogue-only-"));
  try {
    const executable = join(directory, "fake-ffmpeg");
    const argsPath = join(directory, "ffmpeg-args.txt");
    await writeFile(executable, "#!/usr/bin/env node\n" +
      "import('node:fs').then(({writeFileSync}) => {" +
      `writeFileSync(${JSON.stringify(argsPath)}, process.argv.slice(2).join(" "));` +
      "const bytes = Buffer.alloc(16); bytes.write('ftyp',4,'ascii'); writeFileSync(process.argv.at(-1),bytes);" +
      "});\n");
    await chmod(executable, 0o755);
    const renderMp4 = createFfmpegRenderer({
      executable, probeAudioDurationImpl: async () => 1.01, timeoutMs: 5000
    });
    await renderMp4({
      visuals: [{ bytes: new Uint8Array(16), mimeType: "image/png" }],
      audio: null,
      dialogueAudio: [{
        bytes: new Uint8Array(16), mimeType: "audio/mpeg", speakerId: "speaker-1",
        startSeconds: 2, endSeconds: 3
      }],
      scenes: [{ startSeconds: 0, endSeconds: 15 }],
      durationSeconds: 15
    });
    const args = await readFile(argsPath, "utf8");
    assert.match(args, /adelay=2000\\|2000/);
    assert.match(args, /atempo=1\\.010/);
    assert.match(args, /amix=inputs=1/);
    assert.doesNotMatch(args, /narration/);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
