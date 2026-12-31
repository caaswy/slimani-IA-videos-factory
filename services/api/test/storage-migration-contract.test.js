import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const migrationPath = path.join(root, "supabase/migrations/202612310004_align_source_video_storage_formats.sql");

test("source video storage migration aligns bucket and database MIME allow-lists", async () => {
  const sql = await readFile(migrationPath, "utf8");
  for (const mime of ["video/mp4", "video/webm", "video/quicktime", "video/3gpp"]) {
    assert.ok(sql.includes(mime), `migration must allow ${mime}`);
  }
  assert.match(sql, /where id\s*=\s*'source-videos'/i);
  assert.match(sql, /public\s*=\s*false/i);
  assert.match(sql, /file_size_limit\s*=\s*52428800/i);
  assert.match(sql, /source_videos_mime_type_check/i);
  assert.match(sql, /size_bytes between 1 and 52428800/i);
});

test("source video storage migration keeps output bucket outside its scope", async () => {
  const sql = await readFile(migrationPath, "utf8");
  assert.doesNotMatch(sql, /production-outputs/i);
});
