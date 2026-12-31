import test from "node:test";
import assert from "node:assert/strict";
import { createStorageIntegrityScanner } from "../src/storage-integrity-scanner.js";

const owner = "11111111-1111-4111-8111-111111111111";
const project = "22222222-2222-4222-8222-222222222222";
const sourceId = "33333333-3333-4333-8333-333333333333";
const jobId = "44444444-4444-4444-8444-444444444444";
const sourcePath = `${owner}/${project}/${sourceId}.mp4`;
const outputPath = `outputs/${project}/${jobId}.mp4`;

function scanner({ sources = [], jobs = [], sourceObjects = [], outputObjects = [], pageSize = 100, maxPages = 100 } = {}) {
  return createStorageIntegrityScanner({
    pageSize, maxPages, now: () => "2026-12-31T00:00:00.000Z",
    listSourceMetadata: ({ limit, offset }) => sources.slice(offset, offset + limit),
    listProductionJobs: ({ limit, offset }) => jobs.slice(offset, offset + limit),
    listStorageObjects: ({ bucket, limit, offset }) => {
      const rows = bucket === "source-videos" ? sourceObjects : outputObjects;
      return rows.slice(offset, offset + limit);
    }
  });
}

test("reports missing source object, orphan object, missing completed output and unreferenced output", async () => {
  const result = await scanner({
    sources: [{ id: sourceId, owner_id: owner, project_id: project, storage_path: sourcePath, mime_type: "video/mp4", size_bytes: 42 }],
    jobs: [{ id: jobId, project_id: project, status: "completed", output_storage_path: outputPath }],
    sourceObjects: [{ path: `${owner}/${project}/${"55555555-5555-4555-8555-555555555555"}.mp4` }],
    outputObjects: [{ path: `outputs/${project}/${"66666666-6666-4666-8666-666666666666"}.mp4` }]
  }).scan();
  assert.equal(result.complete, true);
  const types = result.issues.map(x => x.type);
  assert.ok(types.includes("source_metadata_object_missing"));
  assert.ok(types.includes("source_object_orphan"));
  assert.ok(types.includes("completed_job_output_missing"));
  assert.ok(types.includes("output_object_unreferenced"));
});

test("compares trusted Storage size and content type metadata", async () => {
  const result = await scanner({
    sources: [{ id: sourceId, owner_id: owner, project_id: project, storage_path: sourcePath, mime_type: "video/mp4", size_bytes: 42 }],
    sourceObjects: [{ path: sourcePath, metadata: { size: 99, mimetype: "video/webm" } }]
  }).scan();
  assert.ok(result.issues.some(x => x.type === "source_size_mismatch"));
  assert.ok(result.issues.some(x => x.type === "source_content_type_mismatch"));
});

test("paginates each inventory and returns all rows", async () => {
  const result = await scanner({ sources: [
    { id: sourceId, owner_id: owner, project_id: project, storage_path: sourcePath, mime_type: "video/mp4", size_bytes: 42 },
    { id: "55555555-5555-4555-8555-555555555555", owner_id: owner, project_id: project,
      storage_path: `${owner}/${project}/55555555-5555-4555-8555-555555555555.mov`, mime_type: "video/quicktime", size_bytes: 12 }
  ], pageSize: 1 }).scan();
  assert.equal(result.complete, true);
  assert.equal(result.counts.sourceMetadata, 2);
});

test("fails closed when a page errors or a configured scan limit is reached", async () => {
  const failing = createStorageIntegrityScanner({
    listSourceMetadata: async () => { throw new Error("network down"); },
    listProductionJobs: async () => [], listStorageObjects: async () => []
  });
  const failed = await failing.scan();
  assert.equal(failed.complete, false);
  assert.equal(failed.mode, "read-only");
  const limited = await scanner({ sources: [{}, {}], pageSize: 1, maxPages: 1 }).scan();
  assert.equal(limited.complete, false);
  assert.match(limited.error, /LIMIT_EXCEEDED/);
});

test("rejects malformed and foreign paths without attempting repairs", async () => {
  const result = await scanner({
    sources: [{ id: "bad", owner_id: owner, project_id: project, storage_path: "../../private/file.mp4" }],
    jobs: [{ id: jobId, project_id: project, status: "completed", output_storage_path: "outputs/foreign/file.mp4" }],
    sourceObjects: [{ path: "foreign/project/file.mp4" }],
    outputObjects: [{ path: "foreign/file.mp4" }]
  }).scan();
  assert.equal(result.complete, true);
  assert.ok(result.issues.some(x => x.type === "malformed_or_foreign_source_path"));
  assert.ok(result.issues.some(x => x.type === "malformed_or_foreign_output_path"));
  assert.ok(result.issues.some(x => x.type === "malformed_or_foreign_output_object_path"));
});
