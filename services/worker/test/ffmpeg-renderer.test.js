import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, chmod, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createFfmpegRenderer } from "../src/ffmpeg-renderer.js";

test("FFmpeg renderer assembles validated scene and narration inputs into MP4 bytes", async () => {
  const directory = await mkdtemp(join(tmpdir(), "slimani-fake-ffmpeg-"));
  try {
    const executable = join(directory, "fake-ffmpeg");
    await writeFile(executable, "#!/usr/bin/env node\n" +
      "import('node:fs').then(({writeFileSync}) => {" +
      "const out = process.argv.at(-1);" +
      "const bytes = Buffer.alloc(16);" +
      "bytes.write('ftyp', 4, 'ascii');" +
      "writeFileSync(out, bytes);" +
      "});\n");
    await chmod(executable, 0o755);
    const renderMp4 = createFfmpegRenderer({ executable, timeoutMs: 5000 });
    const bytes = await renderMp4({
      visuals: [{ bytes: new Uint8Array(16), mimeType: "image/png" }],
      audio: { bytes: new Uint8Array(16), mimeType: "audio/wav" },
      scenes: [{ startSeconds: 0, endSeconds: 15 }],
      durationSeconds: 15
    });
    assert.equal(bytes.byteLength, 16);
    assert.equal(Buffer.from(bytes).toString("ascii", 4, 8), "ftyp");
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("FFmpeg renderer rejects invalid media and scene counts before spawning", async () => {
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
});
