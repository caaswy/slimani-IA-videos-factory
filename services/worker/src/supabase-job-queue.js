const WORKER_ID_PATTERN = /^[a-zA-Z0-9._:-]{1,120}$/;

export function createSupabaseJobQueue({ supabaseUrl, serviceRoleKey, fetchImpl = fetch }) {
  if (typeof supabaseUrl !== "string" || typeof serviceRoleKey !== "string" ||
      !supabaseUrl || !serviceRoleKey) {
    throw new Error("WORKER_DATABASE_CONFIGURATION_REQUIRED");
  }

  const baseUrl = new URL(supabaseUrl);
  if (baseUrl.protocol !== "https:" &&
      !(baseUrl.protocol === "http:" && ["localhost", "127.0.0.1"].includes(baseUrl.hostname))) {
    throw new Error("SUPABASE_URL_MUST_USE_HTTPS");
  }

  async function rpc(name, payload) {
    let response;
    try {
      response = await fetchImpl(`${baseUrl.origin}/rest/v1/rpc/${name}`, {
        method: "POST",
        headers: {
          apikey: serviceRoleKey,
          authorization: `Bearer ${serviceRoleKey}`,
          "content-type": "application/json",
          accept: "application/json"
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(10000)
      });
    } catch {
      const error = new Error("WORKER_DATABASE_UNAVAILABLE");
      error.statusCode = 503;
      throw error;
    }
    if (!response.ok) {
      const error = new Error(response.status >= 500
        ? "WORKER_DATABASE_UNAVAILABLE" : "WORKER_DATABASE_REQUEST_REJECTED");
      error.statusCode = response.status >= 500 ? 503 : 502;
      throw error;
    }
    return response.json();
  }

  return Object.freeze({
    async claimNext(workerId) {
      if (typeof workerId !== "string" || !WORKER_ID_PATTERN.test(workerId)) {
        throw new Error("INVALID_WORKER_ID");
      }
      const rows = await rpc("claim_next_production_job", { p_worker_id: workerId });
      if (!Array.isArray(rows)) throw new Error("WORKER_INVALID_QUEUE_RESPONSE");
      if (rows.length === 0) return null;
      if (rows.length !== 1 || rows[0].source_video_used !== false ||
          rows[0].status !== "preparing" || rows[0].claimed_by !== workerId) {
        throw new Error("WORKER_INVALID_CLAIMED_JOB");
      }
      return {
        id: rows[0].id,
        projectId: rows[0].project_id,
        planId: rows[0].plan_id,
        status: rows[0].status,
        currentStep: rows[0].current_step,
        progress: rows[0].progress,
        attempts: rows[0].attempts,
        sourceVideoUsed: false
      };
    },
    async heartbeat({ jobId, workerId }) {
      if (typeof jobId !== "string" || !/^[0-9a-f-]{36}$/i.test(jobId)) {
        throw new Error("INVALID_PRODUCTION_JOB_ID");
      }
      if (typeof workerId !== "string" || !WORKER_ID_PATTERN.test(workerId)) {
        throw new Error("INVALID_WORKER_ID");
      }
      const rows = await rpc("heartbeat_production_job", {
        p_job_id: jobId,
        p_worker_id: workerId
      });
      if (!Array.isArray(rows) || rows.length !== 1 ||
          rows[0].id !== jobId || rows[0].claimed_by !== workerId ||
          rows[0].source_video_used !== false || rows[0].status !== "preparing") {
        throw new Error("WORKER_JOB_LEASE_NOT_OWNED");
      }
      return { id: rows[0].id, claimedAt: rows[0].claimed_at };
    },
    async finishJob({ jobId, workerId, status, errorCode, outputStoragePath }) {
      if (typeof jobId !== "string" || !/^[0-9a-f-]{36}$/i.test(jobId)) {
        throw new Error("INVALID_PRODUCTION_JOB_ID");
      }
      if (typeof workerId !== "string" || !WORKER_ID_PATTERN.test(workerId)) {
        throw new Error("INVALID_WORKER_ID");
      }
      if (!["completed", "failed"].includes(status)) {
        throw new Error("INVALID_TERMINAL_STATUS");
      }
      const rows = await rpc("finish_production_job", {
        p_job_id: jobId,
        p_worker_id: workerId,
        p_status: status,
        p_error_code: errorCode ?? null,
        p_output_storage_path: outputStoragePath ?? null
      });
      if (!Array.isArray(rows) || rows.length !== 1 ||
          rows[0].id !== jobId || rows[0].source_video_used !== false ||
          rows[0].status !== status) {
        throw new Error("WORKER_JOB_FINALIZATION_NOT_OWNED");
      }
      return { id: rows[0].id, status: rows[0].status };
    },
    async updateProgress({ jobId, workerId, currentStep, progress }) {
      if (typeof jobId !== "string" || !/^[0-9a-f-]{36}$/i.test(jobId)) {
        throw new Error("INVALID_PRODUCTION_JOB_ID");
      }
      if (typeof workerId !== "string" || !WORKER_ID_PATTERN.test(workerId)) {
        throw new Error("INVALID_WORKER_ID");
      }
      const rows = await rpc("update_production_job_progress", {
        p_job_id: jobId,
        p_worker_id: workerId,
        p_current_step: currentStep,
        p_progress: progress
      });
      if (!Array.isArray(rows) || rows.length !== 1 ||
          rows[0].id !== jobId || rows[0].claimed_by !== workerId ||
          rows[0].source_video_used !== false || rows[0].status !== "preparing") {
        throw new Error("WORKER_JOB_UPDATE_NOT_OWNED");
      }
      return {
        id: rows[0].id,
        status: rows[0].status,
        currentStep: rows[0].current_step,
        progress: rows[0].progress,
        sourceVideoUsed: false
      };
    }
  });
}
