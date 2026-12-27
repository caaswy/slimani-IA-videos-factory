const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_OUTPUT_BYTES = 524288000;

export function createSupabaseProductionStore({ supabaseUrl, serviceRoleKey, fetchImpl = fetch }) {
  if (typeof supabaseUrl !== "string" || typeof serviceRoleKey !== "string" ||
      !supabaseUrl || !serviceRoleKey) {
    throw new Error("WORKER_DATABASE_CONFIGURATION_REQUIRED");
  }
  const baseUrl = new URL(supabaseUrl);
  if (baseUrl.protocol !== "https:" &&
      !(baseUrl.protocol === "http:" && ["localhost", "127.0.0.1"].includes(baseUrl.hostname))) {
    throw new Error("SUPABASE_URL_MUST_USE_HTTPS");
  }

  async function request(url, options) {
    let response;
    try {
      response = await fetchImpl(url, {
        ...options,
        headers: {
          apikey: serviceRoleKey,
          authorization: `Bearer ${serviceRoleKey}`,
          ...(options.headers || {})
        },
        signal: AbortSignal.timeout(30000)
      });
    } catch {
      throw new Error("WORKER_STORAGE_OR_DATABASE_UNAVAILABLE");
    }
    if (!response.ok) {
      throw new Error(response.status >= 500
        ? "WORKER_STORAGE_OR_DATABASE_UNAVAILABLE"
        : "WORKER_STORAGE_OR_DATABASE_REJECTED");
    }
    return response;
  }

  return Object.freeze({
    async loadApprovedPlan({ planId, projectId }) {
      if (!UUID.test(planId || "") || !UUID.test(projectId || "")) {
        throw new Error("INVALID_PRODUCTION_PLAN_REFERENCE");
      }
      const query = new URLSearchParams({
        select: "id,project_id,title,language,duration_seconds,narration,scenes,status,source_video_used,analysis_id,dialogue_segments,speakers",
        id: `eq.${planId}`,
        project_id: `eq.${projectId}`,
        status: "eq.approved",
        source_video_used: "eq.false"
      });
      const response = await request(
        `${baseUrl.origin}/rest/v1/production_plans?${query}`,
        { method: "GET", headers: { accept: "application/json" } }
      );
      const rows = await response.json();
      if (!Array.isArray(rows) || rows.length !== 1) {
        throw new Error("APPROVED_SOURCE_FREE_PLAN_NOT_FOUND");
      }
      const row = rows[0];
      return {
        id: row.id,
        projectId: row.project_id,
        title: row.title,
        language: row.language,
        durationSeconds: row.duration_seconds,
        narration: row.narration,
        scenes: row.scenes,
        status: row.status,
        sourceVideoUsed: row.source_video_used,
        analysisId: row.analysis_id,
        dialogueSegments: Array.isArray(row.dialogue_segments) ? row.dialogue_segments : [],
        speakers: Array.isArray(row.speakers) ? row.speakers : []
      };
    },

    async uploadOutput({ jobId, projectId, rendered }) {
      if (!UUID.test(jobId || "") || !UUID.test(projectId || "")) {
        throw new Error("INVALID_PRODUCTION_OUTPUT_REFERENCE");
      }
      if (!(rendered instanceof Uint8Array) || rendered.byteLength < 12 ||
          rendered.byteLength > MAX_OUTPUT_BYTES) {
        throw new Error("INVALID_RENDERED_MP4_BYTES");
      }
      const signature = Buffer.from(rendered.subarray(0, 12)).toString("ascii");
      if (signature.slice(4, 8) !== "ftyp") {
        throw new Error("RENDERED_OUTPUT_IS_NOT_MP4");
      }
      const storagePath = `outputs/${projectId}/${jobId}.mp4`;
      await request(
        `${baseUrl.origin}/storage/v1/object/production-outputs/${storagePath}`,
        {
          method: "POST",
          headers: {
            "content-type": "video/mp4",
            "x-upsert": "false"
          },
          body: rendered
        }
      );
      return storagePath;
    }
  });
}
