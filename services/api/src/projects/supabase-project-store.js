const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SOURCE_VIDEO_EXTENSIONS = "(?:mp4|webm|mov|3gp)";
const SOURCE_VIDEO_MIME_TYPES = Object.freeze({
  "video/mp4": "mp4",
  "video/webm": "webm",
  "video/quicktime": "mov",
  "video/3gpp": "3gp"
});

function mapProject(row) {
  return { id: row.id, title: row.title, language: row.language, durationSeconds: row.duration_seconds, status: row.status, createdAt: row.created_at, updatedAt: row.updated_at };
}

function mapSourceVideo(row) {
  return { id: row.id, projectId: row.project_id, fileName: row.file_name, mimeType: row.mime_type, sizeBytes: Number(row.size_bytes), purpose: row.purpose, createdAt: row.created_at };
}

export function createSupabaseProjectStore({ supabaseUrl, anonKey, fetchImpl = fetch }) {
  if (!supabaseUrl || !anonKey) throw new Error("SUPABASE_DATABASE_CONFIGURATION_REQUIRED");
  const baseUrl = new URL(supabaseUrl);
  if (baseUrl.protocol !== "https:" && !(baseUrl.protocol === "http:" && ["localhost", "127.0.0.1"].includes(baseUrl.hostname))) throw new Error("SUPABASE_URL_MUST_USE_HTTPS");
  const endpoint = baseUrl.origin;

  async function request(table, path, { accessToken, method = "GET", body } = {}) {
    if (typeof accessToken !== "string" || !accessToken) throw new Error("USER_ACCESS_TOKEN_REQUIRED");
    let response;
    try {
      response = await fetchImpl(`${endpoint}/rest/v1/${table}${path}`, {
        method,
        headers: { apikey: anonKey, authorization: `Bearer ${accessToken}`, accept: "application/json",
          ...(body ? { "content-type": "application/json", prefer: "return=representation" } : {}),
          ...(method === "DELETE" ? { prefer: "return=representation" } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {}),
        signal: AbortSignal.timeout(8000)
      });
    } catch { const error = new Error("DATABASE_SERVICE_UNAVAILABLE"); error.statusCode = 503; throw error; }
    if (!response.ok) { const error = new Error(response.status >= 500 ? "DATABASE_SERVICE_UNAVAILABLE" : "DATABASE_REQUEST_REJECTED"); error.statusCode = response.status >= 500 ? 503 : response.status; throw error; }
    return response.json();
  }

  return Object.freeze({
    async create({ userId, accessToken, title, durationSeconds = 60 }) {
      if (typeof userId !== "string" || !UUID.test(userId)) throw new Error("VERIFIED_USER_REQUIRED");
      const rows = await request("projects", "", { accessToken, method: "POST", body: { owner_id: userId, title, language: "en", duration_seconds: durationSeconds, status: "created" } });
      if (!Array.isArray(rows) || rows.length !== 1) throw new Error("DATABASE_INVALID_RESPONSE");
      return mapProject(rows[0]);
    },

    async list({ userId, accessToken }) {
      if (typeof userId !== "string" || !UUID.test(userId)) throw new Error("VERIFIED_USER_REQUIRED");
      const query = new URLSearchParams({ select: "id,title,language,duration_seconds,status,created_at,updated_at", owner_id: `eq.${userId}`, order: "created_at.desc" });
      const rows = await request("projects", `?${query}`, { accessToken });
      if (!Array.isArray(rows)) throw new Error("DATABASE_INVALID_RESPONSE");
      return rows.map(mapProject);
    },

    async listSourceVideos({ userId, accessToken, projectId }) {
      if (typeof userId !== "string" || !UUID.test(userId) || typeof projectId !== "string" || !UUID.test(projectId)) {
        const error = new Error("INVALID_PROJECT_REFERENCE"); error.statusCode = 400; throw error;
      }
      const query = new URLSearchParams({ select: "id,project_id,file_name,mime_type,size_bytes,purpose,created_at", project_id: `eq.${projectId}`, owner_id: `eq.${userId}`, order: "created_at.desc" });
      const rows = await request("source_videos", `?${query}`, { accessToken });
      if (!Array.isArray(rows)) throw new Error("DATABASE_INVALID_RESPONSE");
      return rows.map(mapSourceVideo);
    },

    async registerSourceVideo({ userId, accessToken, projectId, storagePath, fileName, mimeType, sizeBytes }) {
      if (typeof userId !== "string" || !UUID.test(userId) || typeof projectId !== "string" || !UUID.test(projectId) ||
          typeof storagePath !== "string" || !new RegExp(`^${userId}/${projectId}/[0-9a-f-]{36}\\.${SOURCE_VIDEO_EXTENSIONS}const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SOURCE_VIDEO_EXTENSIONS = "(?:mp4|webm|mov|3gp)";
const SOURCE_VIDEO_MIME_TYPES = Object.freeze({
  "video/mp4": "mp4",
  "video/webm": "webm",
  "video/quicktime": "mov",
  "video/3gpp": "3gp"
});

function mapProject(row) {
  return { id: row.id, title: row.title, language: row.language, durationSeconds: row.duration_seconds, status: row.status, createdAt: row.created_at, updatedAt: row.updated_at };
}

function mapSourceVideo(row) {
  return { id: row.id, projectId: row.project_id, fileName: row.file_name, mimeType: row.mime_type, sizeBytes: Number(row.size_bytes), purpose: row.purpose, createdAt: row.created_at };
}

export function createSupabaseProjectStore({ supabaseUrl, anonKey, fetchImpl = fetch }) {
  if (!supabaseUrl || !anonKey) throw new Error("SUPABASE_DATABASE_CONFIGURATION_REQUIRED");
  const baseUrl = new URL(supabaseUrl);
  if (baseUrl.protocol !== "https:" && !(baseUrl.protocol === "http:" && ["localhost", "127.0.0.1"].includes(baseUrl.hostname))) throw new Error("SUPABASE_URL_MUST_USE_HTTPS");
  const endpoint = baseUrl.origin;

  async function request(table, path, { accessToken, method = "GET", body } = {}) {
    if (typeof accessToken !== "string" || !accessToken) throw new Error("USER_ACCESS_TOKEN_REQUIRED");
    let response;
    try {
      response = await fetchImpl(`${endpoint}/rest/v1/${table}${path}`, {
        method,
        headers: { apikey: anonKey, authorization: `Bearer ${accessToken}`, accept: "application/json",
          ...(body ? { "content-type": "application/json", prefer: "return=representation" } : {}),
          ...(method === "DELETE" ? { prefer: "return=representation" } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {}),
        signal: AbortSignal.timeout(8000)
      });
    } catch { const error = new Error("DATABASE_SERVICE_UNAVAILABLE"); error.statusCode = 503; throw error; }
    if (!response.ok) { const error = new Error(response.status >= 500 ? "DATABASE_SERVICE_UNAVAILABLE" : "DATABASE_REQUEST_REJECTED"); error.statusCode = response.status >= 500 ? 503 : response.status; throw error; }
    return response.json();
  }

  return Object.freeze({
    async create({ userId, accessToken, title, durationSeconds = 60 }) {
      if (typeof userId !== "string" || !UUID.test(userId)) throw new Error("VERIFIED_USER_REQUIRED");
      const rows = await request("projects", "", { accessToken, method: "POST", body: { owner_id: userId, title, language: "en", duration_seconds: durationSeconds, status: "created" } });
      if (!Array.isArray(rows) || rows.length !== 1) throw new Error("DATABASE_INVALID_RESPONSE");
      return mapProject(rows[0]);
    },

    async list({ userId, accessToken }) {
      if (typeof userId !== "string" || !UUID.test(userId)) throw new Error("VERIFIED_USER_REQUIRED");
      const query = new URLSearchParams({ select: "id,title,language,duration_seconds,status,created_at,updated_at", owner_id: `eq.${userId}`, order: "created_at.desc" });
      const rows = await request("projects", `?${query}`, { accessToken });
      if (!Array.isArray(rows)) throw new Error("DATABASE_INVALID_RESPONSE");
      return rows.map(mapProject);
    },

    async listSourceVideos({ userId, accessToken, projectId }) {
      if (typeof userId !== "string" || !UUID.test(userId) || typeof projectId !== "string" || !UUID.test(projectId)) {
        const error = new Error("INVALID_PROJECT_REFERENCE"); error.statusCode = 400; throw error;
      }
      const query = new URLSearchParams({ select: "id,project_id,file_name,mime_type,size_bytes,purpose,created_at", project_id: `eq.${projectId}`, owner_id: `eq.${userId}`, order: "created_at.desc" });
      const rows = await request("source_videos", `?${query}`, { accessToken });
      if (!Array.isArray(rows)) throw new Error("DATABASE_INVALID_RESPONSE");
      return rows.map(mapSourceVideo);
    },

    async registerSourceVideo({ userId, accessToken, projectId, storagePath, fileName, mimeType, sizeBytes }) {
      if (typeof userId !== "string" || !UUID.test(userId) || typeof projectId !== "string" || !UUID.test(projectId) ||
          , "i").test(storagePath) ||
          typeof fileName !== "string" || fileName.length < 1 || fileName.length > 180 ||
          !SOURCE_VIDEO_MIME_TYPES[mimeType] || !storagePath.toLowerCase().endsWith(`.${SOURCE_VIDEO_MIME_TYPES[mimeType]}`) ||
          !Number.isSafeInteger(sizeBytes) || sizeBytes < 1 || sizeBytes > 52428800) {
        const error = new Error("INVALID_SOURCE_VIDEO_METADATA"); error.statusCode = 400; throw error;
      }
      const rows = await request("source_videos", "", { accessToken, method: "POST", body: { owner_id: userId, project_id: projectId, storage_path: storagePath, file_name: fileName, mime_type: mimeType, size_bytes: sizeBytes, purpose: "topic-analysis-only" } });
      if (!Array.isArray(rows) || rows.length !== 1) throw new Error("DATABASE_INVALID_RESPONSE");
      return mapSourceVideo(rows[0]);
    },

    async deleteSourceVideo({ userId, accessToken, projectId, sourceVideoId }) {
      if (typeof userId !== "string" || !UUID.test(userId) || typeof projectId !== "string" || !UUID.test(projectId) || typeof sourceVideoId !== "string" || !UUID.test(sourceVideoId)) {
        const error = new Error("INVALID_SOURCE_VIDEO_REFERENCE"); error.statusCode = 400; throw error;
      }
      const query = new URLSearchParams({ select: "id,storage_path", id: `eq.${sourceVideoId}`, project_id: `eq.${projectId}`, owner_id: `eq.${userId}` });
      const rows = await request("source_videos", `?${query}`, { accessToken });
      if (!Array.isArray(rows) || rows.length !== 1) { const error = new Error("SOURCE_VIDEO_NOT_FOUND"); error.statusCode = 404; throw error; }
      const storagePath = rows[0].storage_path;
      if (typeof storagePath !== "string" || !new RegExp(`^${userId}/${projectId}/[0-9a-f-]{36}\\.${SOURCE_VIDEO_EXTENSIONS}const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SOURCE_VIDEO_EXTENSIONS = "(?:mp4|webm|mov|3gp)";
const SOURCE_VIDEO_MIME_TYPES = Object.freeze({
  "video/mp4": "mp4",
  "video/webm": "webm",
  "video/quicktime": "mov",
  "video/3gpp": "3gp"
});

function mapProject(row) {
  return { id: row.id, title: row.title, language: row.language, durationSeconds: row.duration_seconds, status: row.status, createdAt: row.created_at, updatedAt: row.updated_at };
}

function mapSourceVideo(row) {
  return { id: row.id, projectId: row.project_id, fileName: row.file_name, mimeType: row.mime_type, sizeBytes: Number(row.size_bytes), purpose: row.purpose, createdAt: row.created_at };
}

export function createSupabaseProjectStore({ supabaseUrl, anonKey, fetchImpl = fetch }) {
  if (!supabaseUrl || !anonKey) throw new Error("SUPABASE_DATABASE_CONFIGURATION_REQUIRED");
  const baseUrl = new URL(supabaseUrl);
  if (baseUrl.protocol !== "https:" && !(baseUrl.protocol === "http:" && ["localhost", "127.0.0.1"].includes(baseUrl.hostname))) throw new Error("SUPABASE_URL_MUST_USE_HTTPS");
  const endpoint = baseUrl.origin;

  async function request(table, path, { accessToken, method = "GET", body } = {}) {
    if (typeof accessToken !== "string" || !accessToken) throw new Error("USER_ACCESS_TOKEN_REQUIRED");
    let response;
    try {
      response = await fetchImpl(`${endpoint}/rest/v1/${table}${path}`, {
        method,
        headers: { apikey: anonKey, authorization: `Bearer ${accessToken}`, accept: "application/json",
          ...(body ? { "content-type": "application/json", prefer: "return=representation" } : {}),
          ...(method === "DELETE" ? { prefer: "return=representation" } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {}),
        signal: AbortSignal.timeout(8000)
      });
    } catch { const error = new Error("DATABASE_SERVICE_UNAVAILABLE"); error.statusCode = 503; throw error; }
    if (!response.ok) { const error = new Error(response.status >= 500 ? "DATABASE_SERVICE_UNAVAILABLE" : "DATABASE_REQUEST_REJECTED"); error.statusCode = response.status >= 500 ? 503 : response.status; throw error; }
    return response.json();
  }

  return Object.freeze({
    async create({ userId, accessToken, title, durationSeconds = 60 }) {
      if (typeof userId !== "string" || !UUID.test(userId)) throw new Error("VERIFIED_USER_REQUIRED");
      const rows = await request("projects", "", { accessToken, method: "POST", body: { owner_id: userId, title, language: "en", duration_seconds: durationSeconds, status: "created" } });
      if (!Array.isArray(rows) || rows.length !== 1) throw new Error("DATABASE_INVALID_RESPONSE");
      return mapProject(rows[0]);
    },

    async list({ userId, accessToken }) {
      if (typeof userId !== "string" || !UUID.test(userId)) throw new Error("VERIFIED_USER_REQUIRED");
      const query = new URLSearchParams({ select: "id,title,language,duration_seconds,status,created_at,updated_at", owner_id: `eq.${userId}`, order: "created_at.desc" });
      const rows = await request("projects", `?${query}`, { accessToken });
      if (!Array.isArray(rows)) throw new Error("DATABASE_INVALID_RESPONSE");
      return rows.map(mapProject);
    },

    async listSourceVideos({ userId, accessToken, projectId }) {
      if (typeof userId !== "string" || !UUID.test(userId) || typeof projectId !== "string" || !UUID.test(projectId)) {
        const error = new Error("INVALID_PROJECT_REFERENCE"); error.statusCode = 400; throw error;
      }
      const query = new URLSearchParams({ select: "id,project_id,file_name,mime_type,size_bytes,purpose,created_at", project_id: `eq.${projectId}`, owner_id: `eq.${userId}`, order: "created_at.desc" });
      const rows = await request("source_videos", `?${query}`, { accessToken });
      if (!Array.isArray(rows)) throw new Error("DATABASE_INVALID_RESPONSE");
      return rows.map(mapSourceVideo);
    },

    async registerSourceVideo({ userId, accessToken, projectId, storagePath, fileName, mimeType, sizeBytes }) {
      if (typeof userId !== "string" || !UUID.test(userId) || typeof projectId !== "string" || !UUID.test(projectId) ||
          typeof storagePath !== "string" || !new RegExp(`^${userId}/${projectId}/[0-9a-f-]{36}\\.${SOURCE_VIDEO_EXTENSIONS}const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SOURCE_VIDEO_EXTENSIONS = "(?:mp4|webm|mov|3gp)";
const SOURCE_VIDEO_MIME_TYPES = Object.freeze({
  "video/mp4": "mp4",
  "video/webm": "webm",
  "video/quicktime": "mov",
  "video/3gpp": "3gp"
});

function mapProject(row) {
  return { id: row.id, title: row.title, language: row.language, durationSeconds: row.duration_seconds, status: row.status, createdAt: row.created_at, updatedAt: row.updated_at };
}

function mapSourceVideo(row) {
  return { id: row.id, projectId: row.project_id, fileName: row.file_name, mimeType: row.mime_type, sizeBytes: Number(row.size_bytes), purpose: row.purpose, createdAt: row.created_at };
}

export function createSupabaseProjectStore({ supabaseUrl, anonKey, fetchImpl = fetch }) {
  if (!supabaseUrl || !anonKey) throw new Error("SUPABASE_DATABASE_CONFIGURATION_REQUIRED");
  const baseUrl = new URL(supabaseUrl);
  if (baseUrl.protocol !== "https:" && !(baseUrl.protocol === "http:" && ["localhost", "127.0.0.1"].includes(baseUrl.hostname))) throw new Error("SUPABASE_URL_MUST_USE_HTTPS");
  const endpoint = baseUrl.origin;

  async function request(table, path, { accessToken, method = "GET", body } = {}) {
    if (typeof accessToken !== "string" || !accessToken) throw new Error("USER_ACCESS_TOKEN_REQUIRED");
    let response;
    try {
      response = await fetchImpl(`${endpoint}/rest/v1/${table}${path}`, {
        method,
        headers: { apikey: anonKey, authorization: `Bearer ${accessToken}`, accept: "application/json",
          ...(body ? { "content-type": "application/json", prefer: "return=representation" } : {}),
          ...(method === "DELETE" ? { prefer: "return=representation" } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {}),
        signal: AbortSignal.timeout(8000)
      });
    } catch { const error = new Error("DATABASE_SERVICE_UNAVAILABLE"); error.statusCode = 503; throw error; }
    if (!response.ok) { const error = new Error(response.status >= 500 ? "DATABASE_SERVICE_UNAVAILABLE" : "DATABASE_REQUEST_REJECTED"); error.statusCode = response.status >= 500 ? 503 : response.status; throw error; }
    return response.json();
  }

  return Object.freeze({
    async create({ userId, accessToken, title, durationSeconds = 60 }) {
      if (typeof userId !== "string" || !UUID.test(userId)) throw new Error("VERIFIED_USER_REQUIRED");
      const rows = await request("projects", "", { accessToken, method: "POST", body: { owner_id: userId, title, language: "en", duration_seconds: durationSeconds, status: "created" } });
      if (!Array.isArray(rows) || rows.length !== 1) throw new Error("DATABASE_INVALID_RESPONSE");
      return mapProject(rows[0]);
    },

    async list({ userId, accessToken }) {
      if (typeof userId !== "string" || !UUID.test(userId)) throw new Error("VERIFIED_USER_REQUIRED");
      const query = new URLSearchParams({ select: "id,title,language,duration_seconds,status,created_at,updated_at", owner_id: `eq.${userId}`, order: "created_at.desc" });
      const rows = await request("projects", `?${query}`, { accessToken });
      if (!Array.isArray(rows)) throw new Error("DATABASE_INVALID_RESPONSE");
      return rows.map(mapProject);
    },

    async listSourceVideos({ userId, accessToken, projectId }) {
      if (typeof userId !== "string" || !UUID.test(userId) || typeof projectId !== "string" || !UUID.test(projectId)) {
        const error = new Error("INVALID_PROJECT_REFERENCE"); error.statusCode = 400; throw error;
      }
      const query = new URLSearchParams({ select: "id,project_id,file_name,mime_type,size_bytes,purpose,created_at", project_id: `eq.${projectId}`, owner_id: `eq.${userId}`, order: "created_at.desc" });
      const rows = await request("source_videos", `?${query}`, { accessToken });
      if (!Array.isArray(rows)) throw new Error("DATABASE_INVALID_RESPONSE");
      return rows.map(mapSourceVideo);
    },

    async registerSourceVideo({ userId, accessToken, projectId, storagePath, fileName, mimeType, sizeBytes }) {
      if (typeof userId !== "string" || !UUID.test(userId) || typeof projectId !== "string" || !UUID.test(projectId) ||
          , "i").test(storagePath) ||
          typeof fileName !== "string" || fileName.length < 1 || fileName.length > 180 ||
          !SOURCE_VIDEO_MIME_TYPES[mimeType] || !storagePath.toLowerCase().endsWith(`.${SOURCE_VIDEO_MIME_TYPES[mimeType]}`) ||
          !Number.isSafeInteger(sizeBytes) || sizeBytes < 1 || sizeBytes > 52428800) {
        const error = new Error("INVALID_SOURCE_VIDEO_METADATA"); error.statusCode = 400; throw error;
      }
      const rows = await request("source_videos", "", { accessToken, method: "POST", body: { owner_id: userId, project_id: projectId, storage_path: storagePath, file_name: fileName, mime_type: mimeType, size_bytes: sizeBytes, purpose: "topic-analysis-only" } });
      if (!Array.isArray(rows) || rows.length !== 1) throw new Error("DATABASE_INVALID_RESPONSE");
      return mapSourceVideo(rows[0]);
    },

    async deleteSourceVideo({ userId, accessToken, projectId, sourceVideoId }) {
      if (typeof userId !== "string" || !UUID.test(userId) || typeof projectId !== "string" || !UUID.test(projectId) || typeof sourceVideoId !== "string" || !UUID.test(sourceVideoId)) {
        const error = new Error("INVALID_SOURCE_VIDEO_REFERENCE"); error.statusCode = 400; throw error;
      }
      const query = new URLSearchParams({ select: "id,storage_path", id: `eq.${sourceVideoId}`, project_id: `eq.${projectId}`, owner_id: `eq.${userId}` });
      const rows = await request("source_videos", `?${query}`, { accessToken });
      if (!Array.isArray(rows) || rows.length !== 1) { const error = new Error("SOURCE_VIDEO_NOT_FOUND"); error.statusCode = 404; throw error; }
      const storagePath = rows[0].storage_path;
      if (typeof storagePath !== "string" || , "i").test(storagePath)) throw new Error("INVALID_SOURCE_VIDEO_STORAGE_PATH");
      let storageResponse;
      try {
        storageResponse = await fetchImpl(`${endpoint}/storage/v1/object/source-videos`, {
          method: "DELETE", headers: { apikey: anonKey, authorization: `Bearer ${accessToken}`, "content-type": "application/json" },
          body: JSON.stringify({ prefixes: [storagePath] }), signal: AbortSignal.timeout(10000)
        });
      } catch { const error = new Error("SOURCE_VIDEO_STORAGE_UNAVAILABLE"); error.statusCode = 503; throw error; }
      if (!storageResponse.ok) { const error = new Error("SOURCE_VIDEO_STORAGE_DELETE_FAILED"); error.statusCode = storageResponse.status >= 500 ? 503 : storageResponse.status; throw error; }
      const deletedRows = await request("source_videos", `?id=eq.${sourceVideoId}&project_id=eq.${projectId}&owner_id=eq.${userId}`, { accessToken, method: "DELETE" });
      if (!Array.isArray(deletedRows) || deletedRows.length !== 1) throw new Error("SOURCE_VIDEO_RECORD_DELETE_FAILED");
      return { id: sourceVideoId };
    }
  });
}
