const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SOURCE_PATH = (ownerId, projectId) => new RegExp(`^${ownerId}/${projectId}/[0-9a-f-]{36}\\.(mp4|webm|mov|3gp)$`, "i");
const OUTPUT_PATH = (projectId, jobId) => `outputs/${projectId}/${jobId}.mp4`;

function assertPage(rows, label) {
  if (!Array.isArray(rows)) throw new Error(`RECONCILIATION_INVALID_${label.toUpperCase()}_PAGE`);
  return rows;
}

async function readAll(fetchPage, pageSize, maxPages, label) {
  const all = [];
  for (let page = 0; page < maxPages; page += 1) {
    const rows = assertPage(await fetchPage({ limit: pageSize, offset: page * pageSize }), label);
    all.push(...rows);
    if (rows.length < pageSize) return all;
  }
  throw new Error(`RECONCILIATION_${label.toUpperCase()}_LIMIT_EXCEEDED`);
}

function objectPath(prefix, row) {
  if (!row || typeof row.name !== "string" || !row.name || row.name.includes("/") ||
      row.name === "." || row.name === "..") return null;
  return `${prefix}/${row.name}`;
}

/**
 * Read-only inventory comparison. Adapters must use read-only credentials and
 * return one page per call. This module intentionally exposes no cleanup API.
 */
export function createStorageIntegrityScanner({
  listSourceMetadata,
  listProductionJobs,
  listStorageObjects,
  pageSize = 100,
  maxPages = 100,
  now = () => new Date().toISOString()
}) {
  for (const fn of [listSourceMetadata, listProductionJobs, listStorageObjects]) {
    if (typeof fn !== "function") throw new Error("RECONCILIATION_ADAPTER_REQUIRED");
  }
  if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > 1000 ||
      !Number.isInteger(maxPages) || maxPages < 1 || maxPages > 1000) {
    throw new Error("RECONCILIATION_LIMIT_INVALID");
  }

  return Object.freeze({
    async scan() {
      const scannedAt = now();
      try {
        const [sourceRows, jobs] = await Promise.all([
          readAll(listSourceMetadata, pageSize, maxPages, "source_metadata"),
          readAll(listProductionJobs, pageSize, maxPages, "production_jobs")
        ]);
        const [sourceObjectsRaw, outputObjectsRaw] = await Promise.all([
          readAll(({ limit, offset }) => listStorageObjects({ bucket: "source-videos", limit, offset }), pageSize, maxPages, "source_objects"),
          readAll(({ limit, offset }) => listStorageObjects({ bucket: "production-outputs", limit, offset }), pageSize, maxPages, "output_objects")
        ]);

        const issues = [];
        const sourceByPath = new Map();
        for (const row of sourceRows) {
          const valid = row && UUID.test(row.owner_id || "") && UUID.test(row.project_id || "") &&
            typeof row.storage_path === "string" && SOURCE_PATH(row.owner_id, row.project_id).test(row.storage_path);
          if (!valid) {
            issues.push({ type: "malformed_or_foreign_source_path", recordId: row?.id ?? null, storagePath: row?.storage_path ?? null });
            continue;
          }
          if (sourceByPath.has(row.storage_path)) {
            issues.push({ type: "duplicate_source_metadata_path", recordId: row.id, storagePath: row.storage_path });
          }
          sourceByPath.set(row.storage_path, row);
        }

        const sourceObjects = new Map();
        for (const row of sourceObjectsRaw) {
          const path = objectPath("", row);
          // Storage list is called with no prefix in the adapter; require a full
          // object path in row.name so no path is guessed or silently normalized.
          if (!path || !path.includes("/")) {
            issues.push({ type: "malformed_source_object_path", storagePath: row?.name ?? null });
            continue;
          }
          if (!SOURCE_PATH_FROM_FULL.test(path)) {
            issues.push({ type: "malformed_or_foreign_source_object_path", storagePath: path });
            continue;
          }
          sourceObjects.set(path, row);
        }

        for (const [path, row] of sourceByPath) {
          const object = sourceObjects.get(path);
          if (!object) issues.push({ type: "source_metadata_object_missing", recordId: row.id, storagePath: path });
          else {
            if (Number.isFinite(Number(row.size_bytes)) && Number.isFinite(Number(object.metadata?.size)) &&
                Number(row.size_bytes) !== Number(object.metadata.size)) {
              issues.push({ type: "source_size_mismatch", recordId: row.id, storagePath: path,
                metadataSize: Number(row.size_bytes), objectSize: Number(object.metadata.size) });
            }
            const contentType = object.metadata?.mimetype || object.metadata?.contentType;
            if (typeof contentType === "string" && contentType !== row.mime_type) {
              issues.push({ type: "source_content_type_mismatch", recordId: row.id, storagePath: path,
                metadataMimeType: row.mime_type, objectMimeType: contentType });
            }
          }
        }
        for (const path of sourceObjects.keys()) {
          if (!sourceByPath.has(path)) issues.push({ type: "source_object_orphan", storagePath: path });
        }

        const jobByOutput = new Map();
        for (const job of jobs) {
          if (!job || !UUID.test(job.project_id || "") || !UUID.test(job.id || "")) {
            issues.push({ type: "malformed_job_reference", recordId: job?.id ?? null });
            continue;
          }
          const expected = OUTPUT_PATH(job.project_id, job.id);
          if (job.output_storage_path && job.output_storage_path !== expected) {
            issues.push({ type: "malformed_or_foreign_output_path", recordId: job.id, storagePath: job.output_storage_path });
          }
          if (job.status === "completed") {
            if (!job.output_storage_path) {
              issues.push({ type: "completed_job_output_path_missing", recordId: job.id, storagePath: expected });
            } else {
              jobByOutput.set(expected, job);
            }
          }
        }

        const outputObjects = new Map();
        for (const row of outputObjectsRaw) {
          const path = objectPath("outputs", row);
          if (!path || !/^outputs\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.mp4$/i.test(path)) {
            issues.push({ type: "malformed_or_foreign_output_object_path", storagePath: row?.name ?? null });
            continue;
          }
          outputObjects.set(path, row);
        }
        for (const [path, job] of jobByOutput) {
          if (!outputObjects.has(path)) issues.push({ type: "completed_job_output_missing", recordId: job.id, storagePath: path });
        }
        for (const path of outputObjects.keys()) {
          if (!jobByOutput.has(path)) issues.push({ type: "output_object_unreferenced", storagePath: path });
        }

        return Object.freeze({
          mode: "read-only",
          scannedAt,
          complete: true,
          counts: Object.freeze({
            sourceMetadata: sourceRows.length, sourceObjects: sourceObjects.size,
            productionJobs: jobs.length, outputObjects: outputObjects.size, issues: issues.length
          }),
          issues: Object.freeze(issues)
        });
      } catch (error) {
        return Object.freeze({
          mode: "read-only", scannedAt, complete: false,
          counts: Object.freeze({ issues: 0 }),
          issues: Object.freeze([]),
          error: error instanceof Error ? error.message : "RECONCILIATION_SCAN_FAILED"
        });
      }
    }
  });
}

const SOURCE_PATH_FROM_FULL = /^[0-9a-f-]{36}\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.(mp4|webm|mov|3gp)$/i;
