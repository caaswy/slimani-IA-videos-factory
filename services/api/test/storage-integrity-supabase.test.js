import test from "node:test";
import assert from "node:assert/strict";
import { createSupabaseStorageIntegrityReport } from "../src/storage-integrity-supabase.js";

const owner = "11111111-1111-4111-8111-111111111111";
const project = "22222222-2222-4222-8222-222222222222";
const sourceId = "33333333-3333-4333-8333-333333333333";
const jobId = "44444444-4444-4444-8444-444444444444";
const sourcePath = `${owner}/${project}/${sourceId}.mp4`;
const outputPath = `outputs/${project}/${jobId}.mp4`;

function response(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status, headers: { "content-type": "application/json" }
  });
}

function setup({ denyStorage = false } = {}) {
  const calls = [];
  const fetchImpl = async (url, options = {}) => {
    const parsed = new URL(url);
    calls.push({ url: parsed, options });
    if (parsed.pathname.startsWith("/rest/v1/source_videos")) {
      return response([{
        id: sourceId, owner_id: owner, project_id: project,
        storage_path: sourcePath, mime_type: "video/mp4", size_bytes: 40
      }]);
    }
    if (parsed.pathname.startsWith("/rest/v1/production_jobs")) {
      return response([{
        id: jobId, owner_id: owner, project_id: project,
        status: "completed", output_storage_path: outputPath
      }]);
    }
    if (parsed.pathname.startsWith("/storage/v1/object/list/")) {
      if (denyStorage) return response({ message: "forbidden" }, 403);
      const bucket = parsed.pathname.endsWith("source-videos") ? "source-videos" : "production-outputs";
      const { prefix = "" } = JSON.parse(options.body || "{}");
      const folders = bucket === "source-videos"
        ? { "": owner, [owner]: project }
        : { "": "outputs", outputs: project };
      if (Object.hasOwn(folders, prefix)) {
        return response([{ name: folders[prefix], id: null, metadata: null }]);
      }
      if (bucket === "source-videos" && prefix === `${owner}/${project}`) {
        return response([{ name: `${sourceId}.mp4`, id: "source-object", metadata: { size: 40, mimetype: "video/mp4" } }]);
      }
      if (bucket === "production-outputs" && prefix === `outputs/${project}`) {
        return response([{ name: `${jobId}.mp4`, id: "output-object", metadata: { size: 100, mimetype: "video/mp4" } }]);
      }
      return response([]);
    }
    throw new Error(`Unexpected URL: ${url}`);
  };
  return {
    calls,
    scanner: createSupabaseStorageIntegrityReport({
      supabaseUrl: "https://example.supabase.co",
      anonKey: "public-anon-key",
      userId: owner,
      accessToken: "owner-access-token",
      fetchImpl
    })
  };
}

test("builds a complete report using owner-scoped DB reads and recursive Storage listings", async () => {
  const { scanner, calls } = setup();
  const report = await scanner.scan();
  assert.equal(report.complete, true);
  assert.equal(report.counts.sourceMetadata, 1);
  assert.equal(report.counts.sourceObjects, 1);
  assert.equal(report.counts.productionJobs, 1);
  assert.equal(report.counts.outputObjects, 1);
  assert.equal(report.issues.length, 0);
  assert.ok(calls.every(call => call.options.headers.authorization === "Bearer owner-access-token"));
  assert.ok(calls.filter(call => call.url.pathname.startsWith("/rest/v1/")).every(call => (call.options.method === undefined || call.options.method === "GET")));
  assert.ok(calls.some(call => call.url.pathname.endsWith("/source-videos") && JSON.parse(call.options.body).prefix === ""));
});

test("returns an incomplete report when Storage read permissions are insufficient", async () => {
  const { scanner } = setup({ denyStorage: true });
  const report = await scanner.scan();
  assert.equal(report.complete, false);
  assert.deepEqual(report.issues, []);
  assert.match(report.error, /RECONCILIATION_READ_REJECTED/);
});

test("rejects invalid owner identifiers before making requests", () => {
  assert.throws(() => createSupabaseStorageIntegrityReport({
    supabaseUrl: "https://example.supabase.co",
    anonKey: "anon",
    userId: "not-a-uuid",
    accessToken: "token"
  }), /CONFIGURATION_INVALID/);
});
