const required = [
  "SUPABASE_STAGING_URL",
  "SUPABASE_STAGING_ANON_KEY",
  "SUPABASE_STAGING_OWNER_EMAIL",
  "SUPABASE_STAGING_OWNER_PASSWORD",
  "SUPABASE_STAGING_OWNER_ID"
];
for (const name of required) {
  if (!process.env[name]) {
    console.error("Missing required staging environment variable: " + name);
    process.exit(2);
  }
}

const base = new URL(process.env.SUPABASE_STAGING_URL);
if (base.protocol !== "https:" || !base.hostname.endsWith(".supabase.co")) {
  throw new Error("STAGING_URL_MUST_BE_A_SUPABASE_HTTPS_PROJECT");
}
const ownerId = process.env.SUPABASE_STAGING_OWNER_ID;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
if (!UUID.test(ownerId)) throw new Error("STAGING_OWNER_ID_INVALID");

const allowedBuckets = new Set(["source-videos", "production-outputs"]);
const allowedTables = new Set(["source_videos", "production_jobs"]);
const audit = [];

async function guardedFetch(input, options = {}) {
  const url = new URL(input);
  const method = (options.method || "GET").toUpperCase();
  const authRequest = url.origin === base.origin &&
    url.pathname === "/auth/v1/token" && method === "POST";
  const tableMatch = /^\/rest\/v1\/(source_videos|production_jobs)$/.exec(url.pathname);
  const tableRead = url.origin === base.origin && tableMatch &&
    allowedTables.has(tableMatch[1]) && method === "GET";
  const storageMatch = /^\/storage\/v1\/object\/list\/([^/]+)$/.exec(url.pathname);
  const storageList = url.origin === base.origin && storageMatch &&
    allowedBuckets.has(storageMatch[1]) && method === "POST";
  if (!authRequest && !tableRead && !storageList) {
    throw new Error("STAGING_GUARD_BLOCKED_UNAPPROVED_REQUEST");
  }
  audit.push(authRequest ? "auth" : tableRead ? "database_read" : "storage_list");
  return fetch(input, { ...options, redirect: "error" });
}

const authResponse = await guardedFetch(
  new URL("/auth/v1/token?grant_type=password", base),
  {
    method: "POST",
    headers: {
      apikey: process.env.SUPABASE_STAGING_ANON_KEY,
      "content-type": "application/json",
      accept: "application/json"
    },
    body: JSON.stringify({
      email: process.env.SUPABASE_STAGING_OWNER_EMAIL,
      password: process.env.SUPABASE_STAGING_OWNER_PASSWORD
    }),
    signal: AbortSignal.timeout(15000)
  }
);
if (!authResponse.ok) throw new Error("STAGING_OWNER_AUTHENTICATION_FAILED");
const auth = await authResponse.json();
if (!auth.access_token || auth.user?.id !== ownerId) {
  throw new Error("STAGING_OWNER_ID_MISMATCH");
}

async function request(url, { method = "GET", body, range } = {}) {
  const response = await guardedFetch(url, {
    method,
    headers: {
      apikey: process.env.SUPABASE_STAGING_ANON_KEY,
      authorization: "Bearer " + auth.access_token,
      accept: "application/json",
      ...(body ? { "content-type": "application/json" } : {}),
      ...(range ? { range, "range-unit": "items" } : {})
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(15000)
  });
  if (!response.ok) throw new Error(response.status >= 500
    ? "STAGING_UPSTREAM_UNAVAILABLE" : "STAGING_READ_REJECTED");
  return response.json();
}

const pageSize = 100;
const maxPages = 100;
async function readTable(table, columns) {
  const all = [];
  for (let page = 0; page < maxPages; page++) {
    const query = new URLSearchParams({
      select: columns,
      owner_id: "eq." + ownerId,
      order: "id.asc",
      limit: String(pageSize),
      offset: String(page * pageSize)
    });
    const rows = await request(new URL("/rest/v1/" + table + "?" + query, base));
    if (!Array.isArray(rows)) throw new Error("STAGING_INVALID_DATABASE_PAGE");
    all.push(...rows);
    if (rows.length < pageSize) return all;
  }
  throw new Error("STAGING_DATABASE_PAGE_LIMIT_EXCEEDED");
}

async function listBucket(bucket) {
  const objects = [];
  const visited = new Set();
  let folders = 0;
  async function walk(prefix) {
    let offset = 0;
    while (true) {
      const rows = await request(
        new URL("/storage/v1/object/list/" + bucket, base),
        { method: "POST", body: { prefix, limit: pageSize, offset, sortBy: { column: "name", order: "asc" } } }
      );
      if (!Array.isArray(rows)) throw new Error("STAGING_INVALID_STORAGE_PAGE");
      for (const row of rows) {
        if (!row || typeof row.name !== "string" || !row.name ||
            row.name === "." || row.name === ".." || row.name.includes("/")) {
          throw new Error("STAGING_INVALID_STORAGE_ENTRY");
        }
        const path = prefix ? prefix + "/" + row.name : row.name;
        if (row.id == null && row.metadata == null) {
          if (visited.has(path)) throw new Error("STAGING_STORAGE_FOLDER_CYCLE");
          visited.add(path);
          folders++;
          if (folders > 5000) throw new Error("STAGING_STORAGE_FOLDER_LIMIT_EXCEEDED");
          await walk(path);
        } else {
          objects.push({ path, metadata: row.metadata && typeof row.metadata === "object" ? row.metadata : undefined });
          if (objects.length > 20000) throw new Error("STAGING_STORAGE_OBJECT_LIMIT_EXCEEDED");
        }
      }
      if (rows.length < pageSize) break;
      offset += rows.length;
    }
  }
  await walk("");
  return objects;
}

const [sources, jobs, sourceObjectsRaw, outputObjectsRaw] = await Promise.all([
  readTable("source_videos", "id,owner_id,project_id,storage_path,mime_type,size_bytes"),
  readTable("production_jobs", "id,owner_id,project_id,status,output_storage_path"),
  listBucket("source-videos"),
  listBucket("production-outputs")
]);

const issues = [];
const sourcePathPattern = (owner, project) =>
  new RegExp("^" + owner + "/" + project + "/[0-9a-f-]{36}\\.(mp4|webm|mov|3gp)$", "i");
const sourceMetadata = new Map();
for (const row of sources) {
  if (!row || row.owner_id !== ownerId || !UUID.test(row.project_id || "") ||
      typeof row.storage_path !== "string" || !sourcePathPattern(ownerId, row.project_id).test(row.storage_path)) {
    issues.push({ type: "malformed_or_foreign_source_path", recordId: row?.id ?? null });
    continue;
  }
  if (sourceMetadata.has(row.storage_path)) issues.push({ type: "duplicate_source_metadata_path", recordId: row.id, storagePath: row.storage_path });
  sourceMetadata.set(row.storage_path, row);
}
function safeObjectPath(row) {
  const path = row?.path ?? row?.fullPath;
  return typeof path === "string" && path.length > 0 && !path.startsWith("/") &&
    !path.split("/").some(part => !part || part === "." || part === "..") ? path : null;
}
const sourceObjects = new Map();
for (const row of sourceObjectsRaw) {
  const path = safeObjectPath(row);
  if (!path || !/^[0-9a-f-]{36}\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.(mp4|webm|mov|3gp)$/i.test(path)) {
    issues.push({ type: "malformed_or_foreign_source_object_path", storagePath: path });
  } else sourceObjects.set(path, row);
}
for (const [path, row] of sourceMetadata) {
  const object = sourceObjects.get(path);
  if (!object) issues.push({ type: "source_metadata_object_missing", recordId: row.id, storagePath: path });
  else {
    const size = Number(object.metadata?.size);
    if (Number.isFinite(Number(row.size_bytes)) && Number.isFinite(size) && Number(row.size_bytes) !== size) {
      issues.push({ type: "source_size_mismatch", recordId: row.id, storagePath: path });
    }
    const contentType = object.metadata?.mimetype || object.metadata?.contentType;
    if (typeof contentType === "string" && contentType !== row.mime_type) {
      issues.push({ type: "source_content_type_mismatch", recordId: row.id, storagePath: path });
    }
  }
}
for (const path of sourceObjects.keys()) {
  if (!sourceMetadata.has(path)) issues.push({ type: "source_object_orphan", storagePath: path });
}

const expectedOutput = (projectId, jobId) => "outputs/" + projectId + "/" + jobId + ".mp4";
const completedOutputs = new Map();
for (const job of jobs) {
  if (!job || job.owner_id !== ownerId || !UUID.test(job.project_id || "") || !UUID.test(job.id || "")) {
    issues.push({ type: "malformed_job_reference", recordId: job?.id ?? null });
    continue;
  }
  const expected = expectedOutput(job.project_id, job.id);
  if (job.output_storage_path && job.output_storage_path !== expected) {
    issues.push({ type: "malformed_or_foreign_output_path", recordId: job.id });
  }
  if (job.status === "completed") {
    if (!job.output_storage_path) issues.push({ type: "completed_job_output_path_missing", recordId: job.id });
    else if (job.output_storage_path === expected) completedOutputs.set(expected, job);
  }
}
const outputObjects = new Map();
for (const row of outputObjectsRaw) {
  const path = safeObjectPath(row);
  if (!path || !/^outputs\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.mp4$/i.test(path)) {
    issues.push({ type: "malformed_or_foreign_output_object_path", storagePath: path });
  } else outputObjects.set(path, row);
}
for (const [path, job] of completedOutputs) {
  if (!outputObjects.has(path)) issues.push({ type: "completed_job_output_missing", recordId: job.id, storagePath: path });
}
for (const path of outputObjects.keys()) {
  if (!completedOutputs.has(path)) issues.push({ type: "output_object_unreferenced", storagePath: path });
}

const summary = {
  environment: "isolated-staging",
  mode: "read-only",
  complete: true,
  scannedAt: new Date().toISOString(),
  counts: { sourceMetadata: sources.length, sourceObjects: sourceObjects.size, productionJobs: jobs.length, outputObjects: outputObjects.size, issues: issues.length },
  issueTypes: Object.fromEntries([...new Set(issues.map(x => x.type))].map(type => [type, issues.filter(x => x.type === type).length])),
  requestAudit: {
    total: audit.length,
    authenticationRequests: audit.filter(x => x === "auth").length,
    databaseReads: audit.filter(x => x === "database_read").length,
    storageListings: audit.filter(x => x === "storage_list").length,
    onlyApprovedReadOperations: true
  }
};
console.log(JSON.stringify(summary, null, 2));
if (process.env.STAGING_REQUIRE_CLEAN === "true" && issues.length) {
  console.error("Staging scan completed but found integrity issues.");
  process.exit(1);
}
