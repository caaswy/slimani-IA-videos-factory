import { createStorageIntegrityScanner } from "./storage-integrity-scanner.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function createSupabaseStorageIntegrityReport({
  supabaseUrl, anonKey, userId, accessToken, fetchImpl = fetch,
  pageSize = 100, maxPages = 100, maxStorageObjects = 20000, maxFolders = 5000
}) {
  if (typeof supabaseUrl !== "string" || typeof anonKey !== "string" ||
      typeof userId !== "string" || !UUID.test(userId) ||
      typeof accessToken !== "string" || !accessToken) {
    throw new Error("STORAGE_RECONCILIATION_CONFIGURATION_INVALID");
  }
  const base = new URL(supabaseUrl);
  if (base.protocol !== "https:" &&
      !(base.protocol === "http:" && ["localhost", "127.0.0.1"].includes(base.hostname))) {
    throw new Error("SUPABASE_URL_MUST_USE_HTTPS");
  }
  const endpoint = base.origin;

  async function request(url, { method = "GET", body, range } = {}) {
    let response;
    try {
      response = await fetchImpl(url, {
        method,
        headers: {
          apikey: anonKey,
          authorization: `Bearer ${accessToken}`,
          accept: "application/json",
          ...(body ? { "content-type": "application/json" } : {}),
          ...(range ? { range, "range-unit": "items" } : {})
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
        signal: AbortSignal.timeout(15000)
      });
    } catch {
      throw new Error("RECONCILIATION_UPSTREAM_UNAVAILABLE");
    }
    if (!response.ok) {
      throw new Error(response.status >= 500
        ? "RECONCILIATION_UPSTREAM_UNAVAILABLE"
        : "RECONCILIATION_READ_REJECTED");
    }
    return response.json();
  }

  async function listTable(table, columns, { limit, offset }) {
    const query = new URLSearchParams({
      select: columns,
      owner_id: `eq.${userId}`,
      order: "id.asc",
      limit: String(limit),
      offset: String(offset)
    });
    const rows = await request(`${endpoint}/rest/v1/${table}?${query}`);
    if (!Array.isArray(rows)) throw new Error("RECONCILIATION_INVALID_DATABASE_PAGE");
    return rows;
  }

  function listBucket(bucket) {
    let inventoryPromise;
    async function enumerate() {
      const objects = [];
      let foldersVisited = 0;
      const visited = new Set();

      async function walk(prefix) {
        let offset = 0;
        while (true) {
          const rows = await request(`${endpoint}/storage/v1/object/list/${bucket}`, {
            method: "POST",
            body: {
              prefix,
              limit: pageSize,
              offset,
              sortBy: { column: "name", order: "asc" }
            }
          });
          if (!Array.isArray(rows)) throw new Error("RECONCILIATION_INVALID_STORAGE_PAGE");
          for (const row of rows) {
            if (!row || typeof row.name !== "string" || !row.name ||
                row.name === "." || row.name === ".." || row.name.includes("/")) {
              throw new Error("RECONCILIATION_INVALID_STORAGE_ENTRY");
            }
            const path = prefix ? `${prefix}/${row.name}` : row.name;
            const isFolder = row.id == null && row.metadata == null;
            if (isFolder) {
              if (visited.has(path)) throw new Error("RECONCILIATION_STORAGE_FOLDER_CYCLE");
              visited.add(path);
              foldersVisited += 1;
              if (foldersVisited > maxFolders) throw new Error("RECONCILIATION_STORAGE_FOLDER_LIMIT_EXCEEDED");
              await walk(path);
            } else {
              objects.push({
                path,
                metadata: row.metadata && typeof row.metadata === "object" ? row.metadata : undefined
              });
              if (objects.length > maxStorageObjects) {
                throw new Error("RECONCILIATION_STORAGE_OBJECT_LIMIT_EXCEEDED");
              }
            }
          }
          if (rows.length < pageSize) break;
          offset += rows.length;
        }
      }

      await walk("");
      return objects;
    }

    return async ({ limit, offset }) => {
      if (!inventoryPromise) inventoryPromise = enumerate();
      const inventory = await inventoryPromise;
      return inventory.slice(offset, offset + limit);
    };
  }

  const listSourceObjects = listBucket("source-videos");
  const listOutputObjects = listBucket("production-outputs");
  return createStorageIntegrityScanner({
    pageSize,
    maxPages,
    listSourceMetadata: range => listTable(
      "source_videos",
      "id,owner_id,project_id,storage_path,mime_type,size_bytes",
      range
    ),
    listProductionJobs: range => listTable(
      "production_jobs",
      "id,owner_id,project_id,status,output_storage_path",
      range
    ),
    listStorageObjects: ({ bucket, limit, offset }) => {
      if (bucket === "source-videos") return listSourceObjects({ limit, offset });
      if (bucket === "production-outputs") return listOutputObjects({ limit, offset });
      throw new Error("RECONCILIATION_BUCKET_NOT_ALLOWED");
    }
  });
}
