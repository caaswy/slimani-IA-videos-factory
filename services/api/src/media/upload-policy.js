import { createHash, randomUUID } from "node:crypto";

export const MAX_SOURCE_VIDEO_BYTES = 500 * 1024 * 1024;

const FORMATS = [
  { mimeType: "video/mp4", extension: ".mp4", matches: (b) => b.length >= 12 && b.toString("ascii", 4, 8) === "ftyp" },
  { mimeType: "video/webm", extension: ".webm", matches: (b) => b.length >= 4 && b.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3])) }
];

export function inspectSourceVideo(bytes, declaredMimeType) {
  if (!Buffer.isBuffer(bytes)) throw new TypeError("Video content must be a Buffer");
  if (bytes.length === 0) throw new Error("EMPTY_FILE");
  if (bytes.length > MAX_SOURCE_VIDEO_BYTES) throw new Error("FILE_TOO_LARGE");
  const format = FORMATS.find((candidate) => candidate.matches(bytes));
  if (!format) throw new Error("UNSUPPORTED_OR_INVALID_VIDEO");
  if (declaredMimeType && declaredMimeType !== format.mimeType) throw new Error("CONTENT_TYPE_MISMATCH");
  return Object.freeze({
    id: randomUUID(),
    storageKey: "source-inputs/" + randomUUID() + format.extension,
    mimeType: format.mimeType,
    sizeBytes: bytes.length,
    sha256: createHash("sha256").update(bytes).digest("hex"),
    purpose: "topic-analysis-only"
  });
}
