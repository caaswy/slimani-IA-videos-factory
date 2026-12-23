import { mkdir, open } from "node:fs/promises";
import path from "node:path";

export function createLocalPrivateStorage({ rootDir }) {
  if (!rootDir || typeof rootDir !== "string") throw new TypeError("A private storage rootDir is required");
  const root = path.resolve(rootDir);
  return Object.freeze({
    async putSourceVideo(metadata, bytes) {
      if (!metadata || metadata.purpose !== "topic-analysis-only" ||
          typeof metadata.storageKey !== "string" ||
          !/^source-inputs\/[0-9a-f-]{36}\.(mp4|webm)$/.test(metadata.storageKey)) {
        throw new Error("INVALID_SOURCE_METADATA");
      }
      if (!Buffer.isBuffer(bytes) || bytes.length !== metadata.sizeBytes) throw new Error("SOURCE_SIZE_MISMATCH");
      const destination = path.resolve(root, metadata.storageKey);
      if (!destination.startsWith(root + path.sep)) throw new Error("INVALID_STORAGE_KEY");
      await mkdir(path.dirname(destination), { recursive: true, mode: 0o700 });
      const handle = await open(destination, "wx", 0o600);
      try {
        await handle.writeFile(bytes);
        await handle.sync();
      } finally {
        await handle.close();
      }
      return Object.freeze({ storageKey: metadata.storageKey, sizeBytes: bytes.length });
    }
  });
}
