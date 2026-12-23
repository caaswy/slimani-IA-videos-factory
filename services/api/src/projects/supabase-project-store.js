const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function mapProject(row) {
  return {
    id: row.id,
    title: row.title,
    language: row.language,
    durationSeconds: row.duration_seconds,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

export function createSupabaseProjectStore({ supabaseUrl, anonKey, fetchImpl = fetch }) {
  if (!supabaseUrl || !anonKey) throw new Error("SUPABASE_DATABASE_CONFIGURATION_REQUIRED");
  const baseUrl = new URL(supabaseUrl);
  if (baseUrl.protocol !== "https:" &&
      !(baseUrl.protocol === "http:" && ["localhost", "127.0.0.1"].includes(baseUrl.hostname))) {
    throw new Error("SUPABASE_URL_MUST_USE_HTTPS");
  }
  const endpoint = `${baseUrl.origin}/rest/v1/projects`;

  async function request(path, { accessToken, method = "GET", body } = {}) {
    if (typeof accessToken !== "string" || !accessToken) throw new Error("USER_ACCESS_TOKEN_REQUIRED");
    let response;
    try {
      response = await fetchImpl(`${endpoint}${path}`, {
        method,
        headers: {
          apikey: anonKey,
          authorization: `Bearer ${accessToken}`,
          accept: "application/json",
          ...(body ? { "content-type": "application/json", prefer: "return=representation" } : {})
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
        signal: AbortSignal.timeout(8000)
      });
    } catch {
      const error = new Error("DATABASE_SERVICE_UNAVAILABLE");
      error.statusCode = 503;
      throw error;
    }
    if (!response.ok) {
      const error = new Error(response.status >= 500 ? "DATABASE_SERVICE_UNAVAILABLE" : "PROJECT_REQUEST_REJECTED");
      error.statusCode = response.status >= 500 ? 503 : response.status;
      throw error;
    }
    return response.json();
  }

  return Object.freeze({
    async create({ userId, accessToken, title, durationSeconds = 60 }) {
      if (typeof userId !== "string" || !UUID.test(userId)) throw new Error("VERIFIED_USER_REQUIRED");
      const rows = await request("", {
        accessToken,
        method: "POST",
        body: {
          owner_id: userId,
          title,
          language: "en",
          duration_seconds: durationSeconds,
          status: "created"
        }
      });
      if (!Array.isArray(rows) || rows.length !== 1) throw new Error("DATABASE_INVALID_RESPONSE");
      return mapProject(rows[0]);
    },

    async list({ userId, accessToken }) {
      if (typeof userId !== "string" || !UUID.test(userId)) throw new Error("VERIFIED_USER_REQUIRED");
      const query = new URLSearchParams({
        select: "id,title,language,duration_seconds,status,created_at,updated_at",
        owner_id: `eq.${userId}`,
        order: "created_at.desc"
      });
      const rows = await request(`?${query}`, { accessToken });
      if (!Array.isArray(rows)) throw new Error("DATABASE_INVALID_RESPONSE");
      return rows.map(mapProject);
    }
  });
}
