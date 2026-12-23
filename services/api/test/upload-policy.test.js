import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { inspectSourceVideo } from "../src/media/upload-policy.js";
import { createLocalPrivateStorage } from "../src/media/local-private-storage.js";

function fakeMp4() {
  const bytes = Buffer.alloc(16);
  bytes.write("ftyp", 4, "ascii");
  bytes.write("isom", 8, "ascii");
  return bytes;
}

test("accepts MP4 by signature and generates an opaque private key", () => {
  const bytes = fakeMp4();
  const metadata = inspectSourceVideo(bytes, "video/mp4");
  assert.equal(metadata.mimeType, "video/mp4");
  assert.equal(metadata.sizeBytes, bytes.length);
  assert.match(metadata.sha256, /^[a-f0-9]{64}$/);
  assert.match(metadata.storageKey, /^source-inputs\/[0-9a-f-]{36}\.mp4$/);
  assert.equal(metadata.purpose, "topic-analysis-only");
});

test("rejects empty, spoofed, unsupported and MIME-mismatched content", () => {
  assert.throws(() => inspectSourceVideo(Buffer.alloc(0)), /EMPTY_FILE/);
  assert.throws(() => inspectSourceVideo(Buffer.from("not a video")), /UNSUPPORTED_OR_INVALID_VIDEO/);
  assert.throws(() => inspectSourceVideo(fakeMp4(), "image/png"), /CONTENT_TYPE_MISMATCH/);
  const webm = Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x00]);
  assert.equal(inspectSourceVideo(webm).mimeType, "video/webm");
});

test("stores source inputs privately without allowing path traversal or overwrite", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "slimani-private-"));
  try {
    const storage = createLocalPrivateStorage({ rootDir: root });
    const bytes = fakeMp4();
    const metadata = inspectSourceVideo(bytes, "video/mp4");
    await storage.putSourceVideo(metadata, bytes);
    const stored = path.join(root, metadata.storageKey);
    assert.deepEqual(await readFile(stored), bytes);
    assert.equal((await stat(stored)).mode & 0o777, 0o600);
    await assert.rejects(() => storage.putSourceVideo(metadata, bytes));
    await assert.rejects(() => storage.putSourceVideo({ ...metadata, storageKey: "../escape.mp4" }, bytes), /INVALID_SOURCE_METADATA/);
    await assert.rejects(() => storage.putSourceVideo({ ...metadata, sizeBytes: 999 }, bytes), /SOURCE_SIZE_MISMATCH/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
