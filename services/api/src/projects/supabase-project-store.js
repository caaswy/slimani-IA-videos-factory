const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SOURCE_VIDEO_MIME_TYPES = Object.freeze({ "video/mp4": "mp4", "video/webm": "webm", "video/quicktime": "mov", "video/3gpp": "3gp" });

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

    async createSourceVideoAnalysis({ userId, accessToken, projectId, sourceVideoId }) {
      if (typeof userId !== "string" || !UUID.test(userId) ||
          typeof projectId !== "string" || !UUID.test(projectId) ||
          typeof sourceVideoId !== "string" || !UUID.test(sourceVideoId)) {
        const error = new Error("INVALID_SOURCE_VIDEO_ANALYSIS_REFERENCE"); error.statusCode = 400; throw error;
      }
      const sourceQuery = new URLSearchParams({
        select: "id", id: `eq.${sourceVideoId}`, project_id: `eq.${projectId}`, owner_id: `eq.${userId}`
      });
      const sources = await request("source_videos", `?${sourceQuery}`, { accessToken });
      if (!Array.isArray(sources) || sources.length !== 1) {
        const error = new Error("SOURCE_VIDEO_NOT_FOUND"); error.statusCode = 404; throw error;
      }
      const rows = await request("video_analyses", "", {
        accessToken, method: "POST",
        body: { owner_id: userId, project_id: projectId, source_video_id: sourceVideoId, status: "queued" }
      });
      if (!Array.isArray(rows) || rows.length !== 1) throw new Error("DATABASE_INVALID_RESPONSE");
      return { id: rows[0].id, projectId: rows[0].project_id, sourceVideoId: rows[0].source_video_id, status: rows[0].status, createdAt: rows[0].created_at };
    },

    async getSourceVideoAnalysis({ userId, accessToken, projectId }) {
      if (typeof userId !== "string" || !UUID.test(userId) ||
          typeof projectId !== "string" || !UUID.test(projectId)) {
        const error = new Error("INVALID_SOURCE_VIDEO_ANALYSIS_REFERENCE"); error.statusCode = 400; throw error;
      }
      const query = new URLSearchParams({
        select: "id,project_id,source_video_id,status,transcript,detected_language,dialogue_segments,speakers,diarization_status,visual_summary,frames,error_code,created_at,started_at,completed_at",
        owner_id: `eq.${userId}`, project_id: `eq.${projectId}`, order: "created_at.desc", limit: "1"
      });
      const rows = await request("video_analyses", `?${query}`, { accessToken });
      if (!Array.isArray(rows)) throw new Error("DATABASE_INVALID_RESPONSE");
      return rows.length ? {
        id: rows[0].id, projectId: rows[0].project_id, sourceVideoId: rows[0].source_video_id,
        status: rows[0].status, transcript: rows[0].transcript,
        detectedLanguage: rows[0].detected_language,
        dialogueSegments: rows[0].dialogue_segments || [],
        speakers: rows[0].speakers || [],
        diarizationStatus: rows[0].diarization_status || "pending",
        visualSummary: rows[0].visual_summary,
        frames: rows[0].frames, errorCode: rows[0].error_code,
        createdAt: rows[0].created_at, startedAt: rows[0].started_at, completedAt: rows[0].completed_at
      } : null;
    },

    async updateSourceVideoSpeakerType({ userId, accessToken, projectId, sourceVideoId, speakerId, type }) {
      const allowedTypes = new Set(["man", "woman", "boy", "girl"]);
      if (typeof userId !== "string" || !UUID.test(userId) ||
          typeof projectId !== "string" || !UUID.test(projectId) ||
          typeof sourceVideoId !== "string" || !UUID.test(sourceVideoId) ||
          typeof speakerId !== "string" || !/^[a-zA-Z0-9_-]{1,64}$/.test(speakerId) ||
          !allowedTypes.has(type)) {
        const error = new Error("INVALID_SPEAKER_CLASSIFICATION"); error.statusCode = 400; throw error;
      }
      const query = new URLSearchParams({
        select: "id,speakers,dialogue_segments",
        owner_id: `eq.${userId}`, project_id: `eq.${projectId}`, source_video_id: `eq.${sourceVideoId}`,
        order: "created_at.desc", limit: "1"
      });
      const rows = await request("video_analyses", `?${query}`, { accessToken });
      const analysis = Array.isArray(rows) ? rows[0] : null;
      if (!analysis || !Array.isArray(analysis.speakers) || !Array.isArray(analysis.dialogue_segments)) {
        const error = new Error("COMPLETED_SPEAKER_ANALYSIS_NOT_FOUND"); error.statusCode = 404; throw error;
      }
      if (!analysis.speakers.some(speaker => speaker?.id === speakerId)) {
        const error = new Error("SPEAKER_NOT_FOUND"); error.statusCode = 404; throw error;
      }
      const speakers = analysis.speakers.map(speaker => speaker.id === speakerId
        ? { ...speaker, type, reviewRequired: false, classificationSource: "user-confirmed" }
        : speaker);
      const dialogueSegments = analysis.dialogue_segments.map(segment => segment?.speakerId === speakerId
        ? { ...segment, speakerType: type, reviewRequired: false, classificationSource: "user-confirmed" }
        : segment);
      const updateQuery = new URLSearchParams({
        id: `eq.${analysis.id}`, owner_id: `eq.${userId}`, project_id: `eq.${projectId}`, source_video_id: `eq.${sourceVideoId}`
      });
      const updated = await request("video_analyses", `?${updateQuery}`, {
        accessToken, method: "PATCH", body: { speakers, dialogue_segments: dialogueSegments }
      });
      if (!Array.isArray(updated) || updated.length !== 1) throw new Error("SPEAKER_CLASSIFICATION_SAVE_FAILED");
      return { speakerId, type, updatedSegments: dialogueSegments.filter(segment => segment?.speakerId === speakerId).length };
    },

    async createSourceVideoTranslation({ userId, accessToken, projectId, targetLanguage }) {
      if (typeof userId !== "string" || !UUID.test(userId) ||
          typeof projectId !== "string" || !UUID.test(projectId)) {
        const error = new Error("INVALID_SOURCE_VIDEO_TRANSLATION_REFERENCE"); error.statusCode = 400; throw error;
      }
      const analysisQuery = new URLSearchParams({
        select: "id,transcript,detected_language,status",
        owner_id: `eq.${userId}`, project_id: `eq.${projectId}`,
        order: "created_at.desc", limit: "1"
      });
      const analyses = await request("video_analyses", `?${analysisQuery}`, { accessToken });
      const analysis = Array.isArray(analyses) ? analyses[0] : null;
      if (!analysis || analysis.status !== "completed" || !analysis.transcript) {
        const error = new Error("SOURCE_VIDEO_ANALYSIS_NOT_READY"); error.statusCode = 409; throw error;
      }
      const detected = String(analysis.detected_language || "").toLowerCase();
      const sourceLanguage = detected.startsWith("ar") ? "ar" : detected.startsWith("en") ? "en" : null;
      const expectedTarget = sourceLanguage === "ar" ? "en" : sourceLanguage === "en" ? "ar" : null;
      if (!sourceLanguage) {
        const error = new Error("SOURCE_LANGUAGE_NOT_SUPPORTED_FOR_TRANSLATION"); error.statusCode = 409; throw error;
      }
      if (targetLanguage !== expectedTarget) {
        const error = new Error("INVALID_TRANSLATION_DIRECTION"); error.statusCode = 400; throw error;
      }
      const rows = await request("video_translations", "", {
        accessToken, method: "POST",
        body: { owner_id: userId, project_id: projectId, analysis_id: analysis.id,
          source_language: sourceLanguage, target_language: expectedTarget, status: "queued", original_text: analysis.transcript }
      });
      if (!Array.isArray(rows) || rows.length !== 1) throw new Error("DATABASE_INVALID_RESPONSE");
      return { id: rows[0].id, projectId: rows[0].project_id, analysisId: rows[0].analysis_id,
        status: rows[0].status, sourceLanguage: rows[0].source_language, targetLanguage: rows[0].target_language,
        createdAt: rows[0].created_at };
    },

    async getSourceVideoTranslation({ userId, accessToken, projectId }) {
      if (typeof userId !== "string" || !UUID.test(userId) ||
          typeof projectId !== "string" || !UUID.test(projectId)) {
        const error = new Error("INVALID_SOURCE_VIDEO_TRANSLATION_REFERENCE"); error.statusCode = 400; throw error;
      }
      const query = new URLSearchParams({
        select: "id,project_id,analysis_id,status,source_language,target_language,original_text,translated_text,translated_segments,engine,error_code,created_at,started_at,completed_at",
        owner_id: `eq.${userId}`, project_id: `eq.${projectId}`, order: "created_at.desc", limit: "1"
      });
      const rows = await request("video_translations", `?${query}`, { accessToken });
      if (!Array.isArray(rows)) throw new Error("DATABASE_INVALID_RESPONSE");
      return rows.length ? {
        id: rows[0].id, projectId: rows[0].project_id, analysisId: rows[0].analysis_id,
        status: rows[0].status, sourceLanguage: rows[0].source_language, targetLanguage: rows[0].target_language,
        originalText: rows[0].original_text, translatedText: rows[0].translated_text,
        translatedSegments: Array.isArray(rows[0].translated_segments) ? rows[0].translated_segments : [],
        engine: rows[0].engine, errorCode: rows[0].error_code,
        createdAt: rows[0].created_at, startedAt: rows[0].started_at, completedAt: rows[0].completed_at
      } : null;
    },

    async registerSourceVideo({ userId, accessToken, projectId, storagePath, fileName, mimeType, sizeBytes }) {
      if (typeof userId !== "string" || !UUID.test(userId) || typeof projectId !== "string" || !UUID.test(projectId) ||
          typeof storagePath !== "string" || !new RegExp(`^${userId}/${projectId}/[0-9a-f-]{36}\\.(mp4|webm|mov|3gp)$`, "i").test(storagePath) ||
          typeof fileName !== "string" || fileName.length < 1 || fileName.length > 180 ||
          !SOURCE_VIDEO_MIME_TYPES[mimeType] || !storagePath.toLowerCase().endsWith("." + SOURCE_VIDEO_MIME_TYPES[mimeType]) || !Number.isSafeInteger(sizeBytes) || sizeBytes < 1 || sizeBytes > 52428800) {
        const error = new Error("INVALID_SOURCE_VIDEO_METADATA"); error.statusCode = 400; throw error;
      }
      const rows = await request("source_videos", "", { accessToken, method: "POST", body: { owner_id: userId, project_id: projectId, storage_path: storagePath, file_name: fileName, mime_type: mimeType, size_bytes: sizeBytes, purpose: "topic-analysis-only" } });
      if (!Array.isArray(rows) || rows.length !== 1) throw new Error("DATABASE_INVALID_RESPONSE");
      return mapSourceVideo(rows[0]);
    },

    async saveProductionPlan({ userId, accessToken, projectId, plan, analysis, dialogueSegments = analysis?.dialogueSegments }) {
      if (typeof userId !== "string" || !UUID.test(userId) || typeof projectId !== "string" || !UUID.test(projectId) ||
          !plan || typeof plan.title !== "string" || !plan.title.trim() || plan.title.length > 120 ||
          plan.language !== "en" || !Number.isInteger(plan.durationSeconds) || plan.durationSeconds < 15 || plan.durationSeconds > 900 ||
          typeof plan.narration !== "string" || !plan.narration.trim() || plan.narration.length > 20000 ||
          !Array.isArray(plan.scenes) || plan.scenes.length < 1 || plan.scenes.length > 10 ||
          !analysis || typeof analysis.id !== "string" || !UUID.test(analysis.id) ||
          !Array.isArray(analysis.dialogueSegments) || !Array.isArray(dialogueSegments) || !Array.isArray(analysis.speakers)) {
        const error = new Error("INVALID_PRODUCTION_PLAN"); error.statusCode = 400; throw error;
      }
      const rows = await request("production_plans", "", {
        accessToken, method: "POST",
        body: { owner_id: userId, project_id: projectId, analysis_id: analysis.id,
          dialogue_segments: dialogueSegments, speakers: analysis.speakers,
          title: plan.title, language: "en", duration_seconds: plan.durationSeconds,
          narration: plan.narration, scenes: plan.scenes, status: "draft", source_video_used: false }
      });
      if (!Array.isArray(rows) || rows.length !== 1) throw new Error("DATABASE_INVALID_RESPONSE");
      return { id: rows[0].id, projectId: rows[0].project_id, analysisId: rows[0].analysis_id,
        dialogueSegments: rows[0].dialogue_segments, speakers: rows[0].speakers,
        title: rows[0].title, language: rows[0].language, durationSeconds: rows[0].duration_seconds,
        narration: rows[0].narration, scenes: rows[0].scenes, status: rows[0].status,
        sourceVideoUsed: rows[0].source_video_used, createdAt: rows[0].created_at };
    },

    async approveProductionPlan({ userId, accessToken, projectId, planId }) {
      if (typeof userId !== "string" || !UUID.test(userId) || typeof projectId !== "string" || !UUID.test(projectId) || typeof planId !== "string" || !UUID.test(planId)) {
        const error = new Error("INVALID_PRODUCTION_PLAN_REFERENCE"); error.statusCode = 400; throw error;
      }
      const query = new URLSearchParams({ select: "id,project_id,status", id: `eq.${planId}`,
        project_id: `eq.${projectId}`, owner_id: `eq.${userId}` });
      const rows = await request("production_plans", `?${query}`, {
        accessToken, method: "PATCH", body: { status: "approved", updated_at: new Date().toISOString() }
      });
      if (!Array.isArray(rows) || rows.length !== 1) {
        const error = new Error("PRODUCTION_PLAN_NOT_FOUND"); error.statusCode = 404; throw error;
      }
      return { id: rows[0].id, projectId: rows[0].project_id, status: rows[0].status };
    },

    async createProductionJob({ userId, accessToken, projectId, planId }) {
      if (typeof userId !== "string" || !UUID.test(userId) || typeof projectId !== "string" || !UUID.test(projectId) || typeof planId !== "string" || !UUID.test(planId)) {
        const error = new Error("INVALID_PRODUCTION_JOB_REFERENCE"); error.statusCode = 400; throw error;
      }
      const approvedPlanQuery = new URLSearchParams({ select: "id", id: `eq.${planId}`, project_id: `eq.${projectId}`, owner_id: `eq.${userId}`, status: "eq.approved", source_video_used: "eq.false" });
      const plans = await request("production_plans", `?${approvedPlanQuery}`, { accessToken });
      if (!Array.isArray(plans) || plans.length !== 1) { const error = new Error("APPROVED_PRODUCTION_PLAN_REQUIRED"); error.statusCode = 409; throw error; }
      const rows = await request("production_jobs", "", { accessToken, method: "POST",
        body: { owner_id: userId, project_id: projectId, plan_id: planId, status: "queued", current_step: "queued", progress: 0, source_video_used: false } });
      if (!Array.isArray(rows) || rows.length !== 1) throw new Error("DATABASE_INVALID_RESPONSE");
      return { id: rows[0].id, projectId: rows[0].project_id, planId: rows[0].plan_id,
        status: rows[0].status, currentStep: rows[0].current_step, progress: rows[0].progress,
        sourceVideoUsed: rows[0].source_video_used, createdAt: rows[0].created_at };
    },

    async listProductionJobs({ userId, accessToken, projectId }) {
      if (typeof userId !== "string" || !UUID.test(userId) || typeof projectId !== "string" || !UUID.test(projectId)) {
        const error = new Error("INVALID_PRODUCTION_JOB_REFERENCE"); error.statusCode = 400; throw error;
      }
      const query = new URLSearchParams({ select: "id,project_id,plan_id,status,current_step,progress,source_video_used,output_storage_path,created_at,updated_at", owner_id: `eq.${userId}`, project_id: `eq.${projectId}`, order: "created_at.desc" });
      const rows = await request("production_jobs", `?${query}`, { accessToken });
      if (!Array.isArray(rows)) throw new Error("DATABASE_INVALID_RESPONSE");
      return Promise.all(rows.map(async row => {
        let outputUrl = null;
        const expectedPath = `outputs/${projectId}/${row.id}.mp4`;
        if (row.status === "completed" && row.source_video_used === false &&
            row.output_storage_path === expectedPath) {
          let response;
          try {
            response = await fetchImpl(`${endpoint}/storage/v1/object/sign/production-outputs/${expectedPath}`, {
              method: "POST",
              headers: { apikey: anonKey, authorization: `Bearer ${accessToken}`, "content-type": "application/json" },
              body: JSON.stringify({ expiresIn: 3600 }),
              signal: AbortSignal.timeout(10000)
            });
          } catch { const error = new Error("PRODUCTION_OUTPUT_LINK_UNAVAILABLE"); error.statusCode = 503; throw error; }
          if (!response.ok) { const error = new Error("PRODUCTION_OUTPUT_LINK_UNAVAILABLE"); error.statusCode = response.status >= 500 ? 503 : 403; throw error; }
          const signed = await response.json();
          if (typeof signed.signedURL !== "string" || !signed.signedURL.startsWith("/object/sign/")) {
            throw new Error("INVALID_PRODUCTION_OUTPUT_LINK");
          }
          outputUrl = `${endpoint}/storage/v1${signed.signedURL}`;
        }
        return { id: row.id, projectId: row.project_id, planId: row.plan_id,
          status: row.status, currentStep: row.current_step, progress: row.progress,
          sourceVideoUsed: row.source_video_used, outputUrl,
          createdAt: row.created_at, updatedAt: row.updated_at };
      }));
    },

    async deleteProject({ userId, accessToken, projectId }) {
      if (typeof userId !== "string" || !UUID.test(userId) || typeof projectId !== "string" || !UUID.test(projectId)) {
        const error = new Error("INVALID_PROJECT_REFERENCE"); error.statusCode = 400; throw error;
      }
      // Reserve deletion atomically in PostgreSQL. The RPC locks the project row,
      // rejects active jobs, and prevents new jobs/worker claims from racing deletion.
      const reservation = await request("rpc/reserve_project_deletion", "", {
        accessToken, method: "POST", body: { p_project_id: projectId }
      });
      if (reservation !== true) {
        const error = new Error(reservation === false ? "PROJECT_HAS_ACTIVE_PRODUCTION" : "PROJECT_DELETION_RESERVATION_FAILED");
        error.statusCode = reservation === false ? 409 : 503;
        throw error;
      }

      try {
      const projectQuery = new URLSearchParams({ select: "id", id: `eq.${projectId}`, owner_id: `eq.${userId}` });
      const projectRows = await request("projects", `?${projectQuery}`, { accessToken });
      if (!Array.isArray(projectRows) || projectRows.length !== 1) {
        const error = new Error("PROJECT_NOT_FOUND"); error.statusCode = 404; throw error;
      }

      const sourceQuery = new URLSearchParams({ select: "storage_path", project_id: `eq.${projectId}`, owner_id: `eq.${userId}` });
      const sourceRows = await request("source_videos", `?${sourceQuery}`, { accessToken });
      const textQuery = new URLSearchParams({ select: "storage_path", project_id: `eq.${projectId}`, owner_id: `eq.${userId}` });
      const textRows = await request("source_texts", `?${textQuery}`, { accessToken });
      const jobsQuery = new URLSearchParams({ select: "id,output_storage_path", project_id: `eq.${projectId}`, owner_id: `eq.${userId}` });
      const jobRows = await request("production_jobs", `?${jobsQuery}`, { accessToken });
      if (!Array.isArray(sourceRows) || !Array.isArray(textRows) || !Array.isArray(jobRows)) throw new Error("DATABASE_INVALID_RESPONSE");

      const sourcePrefix = `${userId}/${projectId}`;
      const outputPrefix = `outputs/${projectId}`;

      async function listStorageObjects(bucket, prefix) {
        const all = [];
        for (let offset = 0; offset < 10000; offset += 100) {
          let response;
          try {
            response = await fetchImpl(`${endpoint}/storage/v1/object/list/${bucket}`, {
              method: "POST",
              headers: { apikey: anonKey, authorization: `Bearer ${accessToken}`, "content-type": "application/json" },
              body: JSON.stringify({ prefix, limit: 100, offset, sortBy: { column: "name", order: "asc" } }),
              signal: AbortSignal.timeout(15000)
            });
          } catch {
            const error = new Error("PROJECT_STORAGE_LIST_UNAVAILABLE"); error.statusCode = 503; throw error;
          }
          if (!response.ok) {
            const error = new Error("PROJECT_STORAGE_LIST_FAILED"); error.statusCode = response.status >= 500 ? 503 : response.status; throw error;
          }
          const rows = await response.json();
          if (!Array.isArray(rows)) throw new Error("INVALID_PROJECT_STORAGE_LIST");
          all.push(...rows.filter(row => row && typeof row.name === "string" && row.id !== null));
          if (rows.length < 100) return all;
        }
        throw new Error("PROJECT_STORAGE_LIST_LIMIT_EXCEEDED");
      }

      const [sourceObjects, textObjects, outputObjects] = await Promise.all([
        listStorageObjects("source-videos", sourcePrefix),
        listStorageObjects("source-texts", sourcePrefix),
        listStorageObjects("production-outputs", outputPrefix)
      ]);
      const sourcePaths = sourceObjects.map(row => `${sourcePrefix}/${row.name}`);
      for (const objectPath of sourcePaths) {
        if (!new RegExp(`^${userId}/${projectId}/[0-9a-f-]{36}\\.(mp4|webm|mov|3gp)$`, "i").test(objectPath)) {
          throw new Error("INVALID_SOURCE_VIDEO_STORAGE_PATH");
        }
      }
      const textPaths = textObjects.map(row => `${sourcePrefix}/${row.name}`);
      for (const objectPath of textPaths) {
        if (!new RegExp(`^${userId}/${projectId}/(original|translated)-[0-9a-f-]{36}\\\\.txtconst UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SOURCE_VIDEO_MIME_TYPES = Object.freeze({ "video/mp4": "mp4", "video/webm": "webm", "video/quicktime": "mov", "video/3gpp": "3gp" });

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

    async createSourceVideoAnalysis({ userId, accessToken, projectId, sourceVideoId }) {
      if (typeof userId !== "string" || !UUID.test(userId) ||
          typeof projectId !== "string" || !UUID.test(projectId) ||
          typeof sourceVideoId !== "string" || !UUID.test(sourceVideoId)) {
        const error = new Error("INVALID_SOURCE_VIDEO_ANALYSIS_REFERENCE"); error.statusCode = 400; throw error;
      }
      const sourceQuery = new URLSearchParams({
        select: "id", id: `eq.${sourceVideoId}`, project_id: `eq.${projectId}`, owner_id: `eq.${userId}`
      });
      const sources = await request("source_videos", `?${sourceQuery}`, { accessToken });
      if (!Array.isArray(sources) || sources.length !== 1) {
        const error = new Error("SOURCE_VIDEO_NOT_FOUND"); error.statusCode = 404; throw error;
      }
      const rows = await request("video_analyses", "", {
        accessToken, method: "POST",
        body: { owner_id: userId, project_id: projectId, source_video_id: sourceVideoId, status: "queued" }
      });
      if (!Array.isArray(rows) || rows.length !== 1) throw new Error("DATABASE_INVALID_RESPONSE");
      return { id: rows[0].id, projectId: rows[0].project_id, sourceVideoId: rows[0].source_video_id, status: rows[0].status, createdAt: rows[0].created_at };
    },

    async getSourceVideoAnalysis({ userId, accessToken, projectId }) {
      if (typeof userId !== "string" || !UUID.test(userId) ||
          typeof projectId !== "string" || !UUID.test(projectId)) {
        const error = new Error("INVALID_SOURCE_VIDEO_ANALYSIS_REFERENCE"); error.statusCode = 400; throw error;
      }
      const query = new URLSearchParams({
        select: "id,project_id,source_video_id,status,transcript,detected_language,dialogue_segments,speakers,diarization_status,visual_summary,frames,error_code,created_at,started_at,completed_at",
        owner_id: `eq.${userId}`, project_id: `eq.${projectId}`, order: "created_at.desc", limit: "1"
      });
      const rows = await request("video_analyses", `?${query}`, { accessToken });
      if (!Array.isArray(rows)) throw new Error("DATABASE_INVALID_RESPONSE");
      return rows.length ? {
        id: rows[0].id, projectId: rows[0].project_id, sourceVideoId: rows[0].source_video_id,
        status: rows[0].status, transcript: rows[0].transcript,
        detectedLanguage: rows[0].detected_language,
        dialogueSegments: rows[0].dialogue_segments || [],
        speakers: rows[0].speakers || [],
        diarizationStatus: rows[0].diarization_status || "pending",
        visualSummary: rows[0].visual_summary,
        frames: rows[0].frames, errorCode: rows[0].error_code,
        createdAt: rows[0].created_at, startedAt: rows[0].started_at, completedAt: rows[0].completed_at
      } : null;
    },

    async updateSourceVideoSpeakerType({ userId, accessToken, projectId, sourceVideoId, speakerId, type }) {
      const allowedTypes = new Set(["man", "woman", "boy", "girl"]);
      if (typeof userId !== "string" || !UUID.test(userId) ||
          typeof projectId !== "string" || !UUID.test(projectId) ||
          typeof sourceVideoId !== "string" || !UUID.test(sourceVideoId) ||
          typeof speakerId !== "string" || !/^[a-zA-Z0-9_-]{1,64}$/.test(speakerId) ||
          !allowedTypes.has(type)) {
        const error = new Error("INVALID_SPEAKER_CLASSIFICATION"); error.statusCode = 400; throw error;
      }
      const query = new URLSearchParams({
        select: "id,speakers,dialogue_segments",
        owner_id: `eq.${userId}`, project_id: `eq.${projectId}`, source_video_id: `eq.${sourceVideoId}`,
        order: "created_at.desc", limit: "1"
      });
      const rows = await request("video_analyses", `?${query}`, { accessToken });
      const analysis = Array.isArray(rows) ? rows[0] : null;
      if (!analysis || !Array.isArray(analysis.speakers) || !Array.isArray(analysis.dialogue_segments)) {
        const error = new Error("COMPLETED_SPEAKER_ANALYSIS_NOT_FOUND"); error.statusCode = 404; throw error;
      }
      if (!analysis.speakers.some(speaker => speaker?.id === speakerId)) {
        const error = new Error("SPEAKER_NOT_FOUND"); error.statusCode = 404; throw error;
      }
      const speakers = analysis.speakers.map(speaker => speaker.id === speakerId
        ? { ...speaker, type, reviewRequired: false, classificationSource: "user-confirmed" }
        : speaker);
      const dialogueSegments = analysis.dialogue_segments.map(segment => segment?.speakerId === speakerId
        ? { ...segment, speakerType: type, reviewRequired: false, classificationSource: "user-confirmed" }
        : segment);
      const updateQuery = new URLSearchParams({
        id: `eq.${analysis.id}`, owner_id: `eq.${userId}`, project_id: `eq.${projectId}`, source_video_id: `eq.${sourceVideoId}`
      });
      const updated = await request("video_analyses", `?${updateQuery}`, {
        accessToken, method: "PATCH", body: { speakers, dialogue_segments: dialogueSegments }
      });
      if (!Array.isArray(updated) || updated.length !== 1) throw new Error("SPEAKER_CLASSIFICATION_SAVE_FAILED");
      return { speakerId, type, updatedSegments: dialogueSegments.filter(segment => segment?.speakerId === speakerId).length };
    },

    async createSourceVideoTranslation({ userId, accessToken, projectId, targetLanguage }) {
      if (typeof userId !== "string" || !UUID.test(userId) ||
          typeof projectId !== "string" || !UUID.test(projectId)) {
        const error = new Error("INVALID_SOURCE_VIDEO_TRANSLATION_REFERENCE"); error.statusCode = 400; throw error;
      }
      const analysisQuery = new URLSearchParams({
        select: "id,transcript,detected_language,status",
        owner_id: `eq.${userId}`, project_id: `eq.${projectId}`,
        order: "created_at.desc", limit: "1"
      });
      const analyses = await request("video_analyses", `?${analysisQuery}`, { accessToken });
      const analysis = Array.isArray(analyses) ? analyses[0] : null;
      if (!analysis || analysis.status !== "completed" || !analysis.transcript) {
        const error = new Error("SOURCE_VIDEO_ANALYSIS_NOT_READY"); error.statusCode = 409; throw error;
      }
      const detected = String(analysis.detected_language || "").toLowerCase();
      const sourceLanguage = detected.startsWith("ar") ? "ar" : detected.startsWith("en") ? "en" : null;
      const expectedTarget = sourceLanguage === "ar" ? "en" : sourceLanguage === "en" ? "ar" : null;
      if (!sourceLanguage) {
        const error = new Error("SOURCE_LANGUAGE_NOT_SUPPORTED_FOR_TRANSLATION"); error.statusCode = 409; throw error;
      }
      if (targetLanguage !== expectedTarget) {
        const error = new Error("INVALID_TRANSLATION_DIRECTION"); error.statusCode = 400; throw error;
      }
      const rows = await request("video_translations", "", {
        accessToken, method: "POST",
        body: { owner_id: userId, project_id: projectId, analysis_id: analysis.id,
          source_language: sourceLanguage, target_language: expectedTarget, status: "queued", original_text: analysis.transcript }
      });
      if (!Array.isArray(rows) || rows.length !== 1) throw new Error("DATABASE_INVALID_RESPONSE");
      return { id: rows[0].id, projectId: rows[0].project_id, analysisId: rows[0].analysis_id,
        status: rows[0].status, sourceLanguage: rows[0].source_language, targetLanguage: rows[0].target_language,
        createdAt: rows[0].created_at };
    },

    async getSourceVideoTranslation({ userId, accessToken, projectId }) {
      if (typeof userId !== "string" || !UUID.test(userId) ||
          typeof projectId !== "string" || !UUID.test(projectId)) {
        const error = new Error("INVALID_SOURCE_VIDEO_TRANSLATION_REFERENCE"); error.statusCode = 400; throw error;
      }
      const query = new URLSearchParams({
        select: "id,project_id,analysis_id,status,source_language,target_language,original_text,translated_text,translated_segments,engine,error_code,created_at,started_at,completed_at",
        owner_id: `eq.${userId}`, project_id: `eq.${projectId}`, order: "created_at.desc", limit: "1"
      });
      const rows = await request("video_translations", `?${query}`, { accessToken });
      if (!Array.isArray(rows)) throw new Error("DATABASE_INVALID_RESPONSE");
      return rows.length ? {
        id: rows[0].id, projectId: rows[0].project_id, analysisId: rows[0].analysis_id,
        status: rows[0].status, sourceLanguage: rows[0].source_language, targetLanguage: rows[0].target_language,
        originalText: rows[0].original_text, translatedText: rows[0].translated_text,
        translatedSegments: Array.isArray(rows[0].translated_segments) ? rows[0].translated_segments : [],
        engine: rows[0].engine, errorCode: rows[0].error_code,
        createdAt: rows[0].created_at, startedAt: rows[0].started_at, completedAt: rows[0].completed_at
      } : null;
    },

    async registerSourceVideo({ userId, accessToken, projectId, storagePath, fileName, mimeType, sizeBytes }) {
      if (typeof userId !== "string" || !UUID.test(userId) || typeof projectId !== "string" || !UUID.test(projectId) ||
          typeof storagePath !== "string" || !new RegExp(`^${userId}/${projectId}/[0-9a-f-]{36}\\.(mp4|webm|mov|3gp)$`, "i").test(storagePath) ||
          typeof fileName !== "string" || fileName.length < 1 || fileName.length > 180 ||
          !SOURCE_VIDEO_MIME_TYPES[mimeType] || !storagePath.toLowerCase().endsWith("." + SOURCE_VIDEO_MIME_TYPES[mimeType]) || !Number.isSafeInteger(sizeBytes) || sizeBytes < 1 || sizeBytes > 52428800) {
        const error = new Error("INVALID_SOURCE_VIDEO_METADATA"); error.statusCode = 400; throw error;
      }
      const rows = await request("source_videos", "", { accessToken, method: "POST", body: { owner_id: userId, project_id: projectId, storage_path: storagePath, file_name: fileName, mime_type: mimeType, size_bytes: sizeBytes, purpose: "topic-analysis-only" } });
      if (!Array.isArray(rows) || rows.length !== 1) throw new Error("DATABASE_INVALID_RESPONSE");
      return mapSourceVideo(rows[0]);
    },

    async saveProductionPlan({ userId, accessToken, projectId, plan, analysis, dialogueSegments = analysis?.dialogueSegments }) {
      if (typeof userId !== "string" || !UUID.test(userId) || typeof projectId !== "string" || !UUID.test(projectId) ||
          !plan || typeof plan.title !== "string" || !plan.title.trim() || plan.title.length > 120 ||
          plan.language !== "en" || !Number.isInteger(plan.durationSeconds) || plan.durationSeconds < 15 || plan.durationSeconds > 900 ||
          typeof plan.narration !== "string" || !plan.narration.trim() || plan.narration.length > 20000 ||
          !Array.isArray(plan.scenes) || plan.scenes.length < 1 || plan.scenes.length > 10 ||
          !analysis || typeof analysis.id !== "string" || !UUID.test(analysis.id) ||
          !Array.isArray(analysis.dialogueSegments) || !Array.isArray(dialogueSegments) || !Array.isArray(analysis.speakers)) {
        const error = new Error("INVALID_PRODUCTION_PLAN"); error.statusCode = 400; throw error;
      }
      const rows = await request("production_plans", "", {
        accessToken, method: "POST",
        body: { owner_id: userId, project_id: projectId, analysis_id: analysis.id,
          dialogue_segments: dialogueSegments, speakers: analysis.speakers,
          title: plan.title, language: "en", duration_seconds: plan.durationSeconds,
          narration: plan.narration, scenes: plan.scenes, status: "draft", source_video_used: false }
      });
      if (!Array.isArray(rows) || rows.length !== 1) throw new Error("DATABASE_INVALID_RESPONSE");
      return { id: rows[0].id, projectId: rows[0].project_id, analysisId: rows[0].analysis_id,
        dialogueSegments: rows[0].dialogue_segments, speakers: rows[0].speakers,
        title: rows[0].title, language: rows[0].language, durationSeconds: rows[0].duration_seconds,
        narration: rows[0].narration, scenes: rows[0].scenes, status: rows[0].status,
        sourceVideoUsed: rows[0].source_video_used, createdAt: rows[0].created_at };
    },

    async approveProductionPlan({ userId, accessToken, projectId, planId }) {
      if (typeof userId !== "string" || !UUID.test(userId) || typeof projectId !== "string" || !UUID.test(projectId) || typeof planId !== "string" || !UUID.test(planId)) {
        const error = new Error("INVALID_PRODUCTION_PLAN_REFERENCE"); error.statusCode = 400; throw error;
      }
      const query = new URLSearchParams({ select: "id,project_id,status", id: `eq.${planId}`,
        project_id: `eq.${projectId}`, owner_id: `eq.${userId}` });
      const rows = await request("production_plans", `?${query}`, {
        accessToken, method: "PATCH", body: { status: "approved", updated_at: new Date().toISOString() }
      });
      if (!Array.isArray(rows) || rows.length !== 1) {
        const error = new Error("PRODUCTION_PLAN_NOT_FOUND"); error.statusCode = 404; throw error;
      }
      return { id: rows[0].id, projectId: rows[0].project_id, status: rows[0].status };
    },

    async createProductionJob({ userId, accessToken, projectId, planId }) {
      if (typeof userId !== "string" || !UUID.test(userId) || typeof projectId !== "string" || !UUID.test(projectId) || typeof planId !== "string" || !UUID.test(planId)) {
        const error = new Error("INVALID_PRODUCTION_JOB_REFERENCE"); error.statusCode = 400; throw error;
      }
      const approvedPlanQuery = new URLSearchParams({ select: "id", id: `eq.${planId}`, project_id: `eq.${projectId}`, owner_id: `eq.${userId}`, status: "eq.approved", source_video_used: "eq.false" });
      const plans = await request("production_plans", `?${approvedPlanQuery}`, { accessToken });
      if (!Array.isArray(plans) || plans.length !== 1) { const error = new Error("APPROVED_PRODUCTION_PLAN_REQUIRED"); error.statusCode = 409; throw error; }
      const rows = await request("production_jobs", "", { accessToken, method: "POST",
        body: { owner_id: userId, project_id: projectId, plan_id: planId, status: "queued", current_step: "queued", progress: 0, source_video_used: false } });
      if (!Array.isArray(rows) || rows.length !== 1) throw new Error("DATABASE_INVALID_RESPONSE");
      return { id: rows[0].id, projectId: rows[0].project_id, planId: rows[0].plan_id,
        status: rows[0].status, currentStep: rows[0].current_step, progress: rows[0].progress,
        sourceVideoUsed: rows[0].source_video_used, createdAt: rows[0].created_at };
    },

    async listProductionJobs({ userId, accessToken, projectId }) {
      if (typeof userId !== "string" || !UUID.test(userId) || typeof projectId !== "string" || !UUID.test(projectId)) {
        const error = new Error("INVALID_PRODUCTION_JOB_REFERENCE"); error.statusCode = 400; throw error;
      }
      const query = new URLSearchParams({ select: "id,project_id,plan_id,status,current_step,progress,source_video_used,output_storage_path,created_at,updated_at", owner_id: `eq.${userId}`, project_id: `eq.${projectId}`, order: "created_at.desc" });
      const rows = await request("production_jobs", `?${query}`, { accessToken });
      if (!Array.isArray(rows)) throw new Error("DATABASE_INVALID_RESPONSE");
      return Promise.all(rows.map(async row => {
        let outputUrl = null;
        const expectedPath = `outputs/${projectId}/${row.id}.mp4`;
        if (row.status === "completed" && row.source_video_used === false &&
            row.output_storage_path === expectedPath) {
          let response;
          try {
            response = await fetchImpl(`${endpoint}/storage/v1/object/sign/production-outputs/${expectedPath}`, {
              method: "POST",
              headers: { apikey: anonKey, authorization: `Bearer ${accessToken}`, "content-type": "application/json" },
              body: JSON.stringify({ expiresIn: 3600 }),
              signal: AbortSignal.timeout(10000)
            });
          } catch { const error = new Error("PRODUCTION_OUTPUT_LINK_UNAVAILABLE"); error.statusCode = 503; throw error; }
          if (!response.ok) { const error = new Error("PRODUCTION_OUTPUT_LINK_UNAVAILABLE"); error.statusCode = response.status >= 500 ? 503 : 403; throw error; }
          const signed = await response.json();
          if (typeof signed.signedURL !== "string" || !signed.signedURL.startsWith("/object/sign/")) {
            throw new Error("INVALID_PRODUCTION_OUTPUT_LINK");
          }
          outputUrl = `${endpoint}/storage/v1${signed.signedURL}`;
        }
        return { id: row.id, projectId: row.project_id, planId: row.plan_id,
          status: row.status, currentStep: row.current_step, progress: row.progress,
          sourceVideoUsed: row.source_video_used, outputUrl,
          createdAt: row.created_at, updatedAt: row.updated_at };
      }));
    },

    async deleteProject({ userId, accessToken, projectId }) {
      if (typeof userId !== "string" || !UUID.test(userId) || typeof projectId !== "string" || !UUID.test(projectId)) {
        const error = new Error("INVALID_PROJECT_REFERENCE"); error.statusCode = 400; throw error;
      }
      // Reserve deletion atomically in PostgreSQL. The RPC locks the project row,
      // rejects active jobs, and prevents new jobs/worker claims from racing deletion.
      const reservation = await request("rpc/reserve_project_deletion", "", {
        accessToken, method: "POST", body: { p_project_id: projectId }
      });
      if (reservation !== true) {
        const error = new Error(reservation === false ? "PROJECT_HAS_ACTIVE_PRODUCTION" : "PROJECT_DELETION_RESERVATION_FAILED");
        error.statusCode = reservation === false ? 409 : 503;
        throw error;
      }

      try {
      const projectQuery = new URLSearchParams({ select: "id", id: `eq.${projectId}`, owner_id: `eq.${userId}` });
      const projectRows = await request("projects", `?${projectQuery}`, { accessToken });
      if (!Array.isArray(projectRows) || projectRows.length !== 1) {
        const error = new Error("PROJECT_NOT_FOUND"); error.statusCode = 404; throw error;
      }

      const sourceQuery = new URLSearchParams({ select: "storage_path", project_id: `eq.${projectId}`, owner_id: `eq.${userId}` });
      const sourceRows = await request("source_videos", `?${sourceQuery}`, { accessToken });
      const textQuery = new URLSearchParams({ select: "storage_path", project_id: `eq.${projectId}`, owner_id: `eq.${userId}` });
      const textRows = await request("source_texts", `?${textQuery}`, { accessToken });
      const jobsQuery = new URLSearchParams({ select: "id,output_storage_path", project_id: `eq.${projectId}`, owner_id: `eq.${userId}` });
      const jobRows = await request("production_jobs", `?${jobsQuery}`, { accessToken });
      if (!Array.isArray(sourceRows) || !Array.isArray(textRows) || !Array.isArray(jobRows)) throw new Error("DATABASE_INVALID_RESPONSE");

      const sourcePrefix = `${userId}/${projectId}`;
      const outputPrefix = `outputs/${projectId}`;

      async function listStorageObjects(bucket, prefix) {
        const all = [];
        for (let offset = 0; offset < 10000; offset += 100) {
          let response;
          try {
            response = await fetchImpl(`${endpoint}/storage/v1/object/list/${bucket}`, {
              method: "POST",
              headers: { apikey: anonKey, authorization: `Bearer ${accessToken}`, "content-type": "application/json" },
              body: JSON.stringify({ prefix, limit: 100, offset, sortBy: { column: "name", order: "asc" } }),
              signal: AbortSignal.timeout(15000)
            });
          } catch {
            const error = new Error("PROJECT_STORAGE_LIST_UNAVAILABLE"); error.statusCode = 503; throw error;
          }
          if (!response.ok) {
            const error = new Error("PROJECT_STORAGE_LIST_FAILED"); error.statusCode = response.status >= 500 ? 503 : response.status; throw error;
          }
          const rows = await response.json();
          if (!Array.isArray(rows)) throw new Error("INVALID_PROJECT_STORAGE_LIST");
          all.push(...rows.filter(row => row && typeof row.name === "string" && row.id !== null));
          if (rows.length < 100) return all;
        }
        throw new Error("PROJECT_STORAGE_LIST_LIMIT_EXCEEDED");
      }

      const [sourceObjects, textObjects, outputObjects] = await Promise.all([
        listStorageObjects("source-videos", sourcePrefix),
        listStorageObjects("source-texts", sourcePrefix),
        listStorageObjects("production-outputs", outputPrefix)
      ]);
      const sourcePaths = sourceObjects.map(row => `${sourcePrefix}/${row.name}`);
      for (const objectPath of sourcePaths) {
        if (!new RegExp(`^${userId}/${projectId}/[0-9a-f-]{36}\\.(mp4|webm|mov|3gp)$`, "i").test(objectPath)) {
          throw new Error("INVALID_SOURCE_VIDEO_STORAGE_PATH");
        }
      }
, "i").test(objectPath)) throw new Error("INVALID_SOURCE_TEXT_STORAGE_PATH");
      }
      for (const row of textRows) {
        if (typeof row.storage_path !== "string" || !row.storage_path.startsWith(sourcePrefix + "/")) throw new Error("INVALID_SOURCE_TEXT_STORAGE_PATH");
      }
      const outputPaths = outputObjects.map(row => `${outputPrefix}/${row.name}`);
      for (const objectPath of outputPaths) {
        if (!new RegExp(`^outputs/${projectId}/[0-9a-f-]{36}\\.mp4$`, "i").test(objectPath)) {
          throw new Error("INVALID_PRODUCTION_OUTPUT_STORAGE_PATH");
        }
      }
      for (const row of sourceRows) {
        if (typeof row.storage_path !== "string" || !row.storage_path.startsWith(sourcePrefix + "/")) throw new Error("INVALID_SOURCE_VIDEO_STORAGE_PATH");
      }
      for (const row of jobRows.filter(item => item.output_storage_path)) {
        if (typeof row.output_storage_path !== "string" || !row.output_storage_path.startsWith(outputPrefix + "/")) throw new Error("INVALID_PRODUCTION_OUTPUT_STORAGE_PATH");
      }

      async function removeStorageObjects(bucket, prefixes) {
        if (!prefixes.length) return;
        let response;
        try {
          response = await fetchImpl(`${endpoint}/storage/v1/object/${bucket}`, {
            method: "DELETE",
            headers: { apikey: anonKey, authorization: `Bearer ${accessToken}`, "content-type": "application/json" },
            body: JSON.stringify({ prefixes }),
            signal: AbortSignal.timeout(15000)
          });
        } catch {
          const error = new Error("PROJECT_STORAGE_CLEANUP_UNAVAILABLE"); error.statusCode = 503; throw error;
        }
        if (!response.ok) {
          const error = new Error("PROJECT_STORAGE_CLEANUP_FAILED"); error.statusCode = response.status >= 500 ? 503 : response.status; throw error;
        }
      }

      // Remove cloud files first. If storage cleanup fails, keep the project and its database records for a safe retry.
      if (sourcePaths.length) await removeStorageObjects("source-videos", sourcePaths);
      if (textPaths.length) await removeStorageObjects("source-texts", textPaths);
      if (outputPaths.length) await removeStorageObjects("production-outputs", outputPaths);

      const deleted = await request("projects", `?id=eq.${projectId}&owner_id=eq.${userId}`, { accessToken, method: "DELETE" });
      if (!Array.isArray(deleted) || deleted.length !== 1) {
        const error = new Error("PROJECT_RECORD_DELETE_FAILED"); error.statusCode = 503; throw error;
      }
      return { id: projectId, deletedSourceFiles: sourceRows.length, deletedOutputFiles: outputPaths.length };
      } catch (error) {
        // Keep the reservation after any partial failure. Storage deletion may already
        // have removed some objects; retrying deletion is safe, reopening production is not.
        throw error;
      }
    },

    async deleteSourceVideo({ userId, accessToken, projectId, sourceVideoId }) {
      if (typeof userId !== "string" || !UUID.test(userId) || typeof projectId !== "string" || !UUID.test(projectId) || typeof sourceVideoId !== "string" || !UUID.test(sourceVideoId)) {
        const error = new Error("INVALID_SOURCE_VIDEO_REFERENCE"); error.statusCode = 400; throw error;
      }
      const query = new URLSearchParams({ select: "id,storage_path", id: `eq.${sourceVideoId}`, project_id: `eq.${projectId}`, owner_id: `eq.${userId}` });
      const rows = await request("source_videos", `?${query}`, { accessToken });
      if (!Array.isArray(rows) || rows.length !== 1) { const error = new Error("SOURCE_VIDEO_NOT_FOUND"); error.statusCode = 404; throw error; }
      const storagePath = rows[0].storage_path;
      if (typeof storagePath !== "string" || !new RegExp(`^${userId}/${projectId}/[0-9a-f-]{36}\\.(mp4|webm|mov|3gp)$`, "i").test(storagePath)) throw new Error("INVALID_SOURCE_VIDEO_STORAGE_PATH");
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
