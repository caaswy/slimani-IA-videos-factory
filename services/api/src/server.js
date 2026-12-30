import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { validateCreateProject } from "../../../packages/contracts/src/production.js";
import { createSupabaseAuth, AuthenticationError } from "./auth/supabase-auth.js";
import { createSupabaseProjectStore } from "./projects/supabase-project-store.js";
import { buildGroundedStoryboard } from "./projects/grounded-storyboard.js";
import { createMediaSourceProvider } from "./media/media-source-provider.js";
import { createMultiMediaSourceProvider } from "./media/multi-media-source-provider.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../");
const dataDir = process.env.DATA_DIR || path.join(root, "data");
const projectsFile = path.join(dataDir, "projects.json");
const port = Number(process.env.PORT || 8080);
const hasSupabaseUrl = Boolean(process.env.SUPABASE_URL);
const hasSupabaseKey = Boolean(process.env.SUPABASE_ANON_KEY);

if (hasSupabaseUrl !== hasSupabaseKey) {
  throw new Error("SUPABASE_URL and SUPABASE_ANON_KEY must be configured together");
}
if (process.env.NODE_ENV === "production" && !hasSupabaseUrl) {
  throw new Error("Production startup blocked: Supabase authentication/database configuration is required");
}

const supabaseAuth = hasSupabaseUrl
  ? createSupabaseAuth({ supabaseUrl: process.env.SUPABASE_URL, anonKey: process.env.SUPABASE_ANON_KEY })
  : null;
const supabaseProjects = hasSupabaseUrl
  ? createSupabaseProjectStore({ supabaseUrl: process.env.SUPABASE_URL, anonKey: process.env.SUPABASE_ANON_KEY })
  : null;
const mediaSourceProvider = createMediaSourceProvider();
const multiMediaSourceProvider = createMultiMediaSourceProvider({ commonsProvider: mediaSourceProvider });

let writeQueue = Promise.resolve();

async function readProjects() {
  try {
    const parsed = JSON.parse(await readFile(projectsFile, "utf8"));
    return Array.isArray(parsed) ? parsed : [];
  } catch (error) {
    if (error.code === "ENOENT") return [];
    throw error;
  }
}

async function saveProjects(projects) {
  await mkdir(dataDir, { recursive: true });
  const temporary = `${projectsFile}.${process.pid}.tmp`;
  await writeFile(temporary, JSON.stringify(projects, null, 2), { mode: 0o600 });
  await rename(temporary, projectsFile);
}

function json(response, status, payload) {
  response.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff"
  });
  response.end(JSON.stringify(payload));
}

async function readJson(request) {
  let raw = "";
  for await (const chunk of request) {
    raw += chunk;
    if (Buffer.byteLength(raw) > 16 * 1024) {
      const error = new Error("Request body is too large");
      error.statusCode = 413;
      throw error;
    }
  }
  try {
    return JSON.parse(raw || "{}");
  } catch {
    const error = new Error("Invalid JSON body");
    error.statusCode = 400;
    throw error;
  }
}

export const server = createServer(async (request, response) => {
  try {
    const url = new URL(request.url, "http://localhost");
    if (request.method === "GET" && url.pathname === "/api/config") {
      if (!supabaseAuth) return json(response, 503, { error: "SUPABASE_NOT_CONFIGURED" });
      return json(response, 200, { supabaseUrl: process.env.SUPABASE_URL, supabaseAnonKey: process.env.SUPABASE_ANON_KEY, sourceVideoBucket: "source-videos", maxSourceVideoBytes: 52428800 });
    }
    if (request.method === "GET" && url.pathname === "/api/health") {
      return json(response, 200, {
        status: "ok",
        service: "slimani-production-api",
        storage: supabaseProjects ? "supabase-postgres" : "local-json-development-only",
        authentication: supabaseAuth ? "supabase-auth" : "disabled-local-development-only",
        timestamp: new Date().toISOString()
      });
    }

    if (request.method === "GET" && url.pathname === "/api/media/search") {
      if (!supabaseAuth) return json(response, 503, { error: "AUTHENTICATION_NOT_CONFIGURED" });
      const identity = await supabaseAuth.authenticate(request);
      if (!identity?.id) return json(response, 401, { error: "AUTHENTICATION_REQUIRED" });
      const query = url.searchParams.get("query") || "";
      const mediaType = url.searchParams.get("type") || "any";
      const rawLimit = url.searchParams.get("limit") || "8";
      if (!/^[1-9]$|^1[0-2]$/.test(rawLimit)) {
        return json(response, 400, { error: "INVALID_MEDIA_SEARCH_LIMIT" });
      }
      try {
        const providerParam = url.searchParams.get("providers");
        const providers = providerParam
          ? providerParam.split(",").map(value => value.trim()).filter(Boolean)
          : ["wikimedia-commons", "openverse", "nasa", "met", "cleveland", "loc"];
        const discovery = await multiMediaSourceProvider.searchAll({
          query, mediaType, limit: Number(rawLimit), providers
        });
        return json(response, 200, {
          discovery,
          usage: "Discovery only. Results are not automatically downloaded, selected, or inserted into a production video."
        });
      } catch (error) {
        const code = /^[A-Z0-9_]{1,100}$/.test(error?.message || "")
          ? error.message : "MEDIA_DISCOVERY_FAILED";
        const status = code === "INVALID_MEDIA_SEARCH_REQUEST" ? 400 : 502;
        return json(response, status, { error: code });
      }
    }

    const deleteProjectRoute = /^\/api\/projects\/([0-9a-f-]{36})$/i.exec(url.pathname);
    if (request.method === "DELETE" && deleteProjectRoute) {
      if (!supabaseAuth || !supabaseProjects) return json(response, 503, { error: "AUTHENTICATION_NOT_CONFIGURED" });
      const identity = await supabaseAuth.authenticate(request);
      const result = await supabaseProjects.deleteProject({ userId: identity.id, accessToken: identity.accessToken, projectId: deleteProjectRoute[1] });
      return json(response, 200, { deleted: true, ...result });
    }

    const deleteSourceVideoRoute = /^\/api\/projects\/([0-9a-f-]{36})\/source-video\/([0-9a-f-]{36})$/i.exec(url.pathname);
    if (request.method === "DELETE" && deleteSourceVideoRoute) {
      if (!supabaseAuth || !supabaseProjects) return json(response, 503, { error: "AUTHENTICATION_NOT_CONFIGURED" });
      const identity = await supabaseAuth.authenticate(request);
      await supabaseProjects.deleteSourceVideo({ userId: identity.id, accessToken: identity.accessToken, projectId: deleteSourceVideoRoute[1], sourceVideoId: deleteSourceVideoRoute[2] });
      return json(response, 200, { deleted: true, sourceVideoId: deleteSourceVideoRoute[2] });
    }

    if (request.method === "POST" &&
        (url.pathname === "/api/auth/signup" || url.pathname === "/api/auth/login")) {
      if (!supabaseAuth) return json(response, 503, { error: "AUTHENTICATION_NOT_CONFIGURED" });
      if (!request.headers["content-type"]?.toLowerCase().includes("application/json")) {
        return json(response, 415, { error: "UNSUPPORTED_MEDIA_TYPE" });
      }
      const body = await readJson(request);
      if (typeof body.email !== "string" || body.email.length > 254 ||
          !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email) ||
          typeof body.password !== "string" || body.password.length < 8 || body.password.length > 128) {
        return json(response, 400, { error: "INVALID_CREDENTIALS_FORMAT" });
      }
      const result = url.pathname.endsWith("/signup")
        ? await supabaseAuth.signUp({ email: body.email.trim(), password: body.password })
        : await supabaseAuth.signIn({ email: body.email.trim(), password: body.password });
      return json(response, 200, result);
    }

    const sourceTextsRoute = /^\/api\/projects\/([0-9a-f-]{36})\/source-texts$/i.exec(url.pathname);
    if (request.method === "GET" && sourceTextsRoute) {
      if (!supabaseAuth || !supabaseProjects) return json(response, 503, { error: "AUTHENTICATION_NOT_CONFIGURED" });
      const identity = await supabaseAuth.authenticate(request);
      const texts = await supabaseProjects.getSourceTexts({
        userId: identity.id, accessToken: identity.accessToken, projectId: sourceTextsRoute[1]
      });
      return json(response, 200, { texts });
    }

    const sourceVideoAnalysisRoute = /^\/api\/projects\/([0-9a-f-]{36})\/source-video\/analysis$/i.exec(url.pathname);
    if (sourceVideoAnalysisRoute && (request.method === "POST" || request.method === "GET")) {
      if (!supabaseAuth || !supabaseProjects) return json(response, 503, { error: "AUTHENTICATION_NOT_CONFIGURED" });
      const identity = await supabaseAuth.authenticate(request);
      const projectId = sourceVideoAnalysisRoute[1];
      if (request.method === "POST") {
        const body = await readJson(request);
        const analysis = await supabaseProjects.createSourceVideoAnalysis({
          userId: identity.id, accessToken: identity.accessToken,
          projectId, sourceVideoId: body.sourceVideoId
        });
        return json(response, 202, { analysis, notice: "Analysis queued. Run the free source-video analysis workflow in GitHub Actions to process it." });
      }
      const analysis = await supabaseProjects.getSourceVideoAnalysis({
        userId: identity.id, accessToken: identity.accessToken, projectId
      });
      return json(response, 200, { analysis });
    }

    const speakerClassificationRoute = /^\/api\/projects\/([0-9a-f-]{36})\/source-video\/speakers\/([a-zA-Z0-9_-]{1,64})$/i.exec(url.pathname);
    if (request.method === "PATCH" && speakerClassificationRoute) {
      if (!supabaseAuth || !supabaseProjects) return json(response, 503, { error: "AUTHENTICATION_NOT_CONFIGURED" });
      const identity = await supabaseAuth.authenticate(request);
      const body = await readJson(request);
      const result = await supabaseProjects.updateSourceVideoSpeakerType({
        userId: identity.id, accessToken: identity.accessToken,
        projectId: speakerClassificationRoute[1], sourceVideoId: body.sourceVideoId,
        speakerId: speakerClassificationRoute[2], type: body.type
      });
      return json(response, 200, { classification: result });
    }

    const sourceVideoTranslationRoute = /^\/api\/projects\/([0-9a-f-]{36})\/source-video\/translation$/i.exec(url.pathname);
    if (sourceVideoTranslationRoute && (request.method === "POST" || request.method === "GET")) {
      if (!supabaseAuth || !supabaseProjects) return json(response, 503, { error: "AUTHENTICATION_NOT_CONFIGURED" });
      const identity = await supabaseAuth.authenticate(request);
      const projectId = sourceVideoTranslationRoute[1];
      if (request.method === "POST") {
        const body = await readJson(request);
        const translation = await supabaseProjects.createSourceVideoTranslation({
          userId: identity.id, accessToken: identity.accessToken, projectId,
          targetLanguage: body.targetLanguage
        });
        return json(response, 202, { translation, notice: "English/Arabic transcript translation queued. Run the free translation worker in GitHub Actions to process it." });
      }
      const translation = await supabaseProjects.getSourceVideoTranslation({
        userId: identity.id, accessToken: identity.accessToken, projectId
      });
      return json(response, 200, { translation });
    }

    const productionPlanRoute = /^\/api\/projects\/([0-9a-f-]{36})\/plan$/i.exec(url.pathname);
    if (request.method === "POST" && productionPlanRoute) {
      if (!supabaseAuth || !supabaseProjects) return json(response, 503, { error: "AUTHENTICATION_NOT_CONFIGURED" });
      const identity = await supabaseAuth.authenticate(request);
      const projects = await supabaseProjects.list({ userId: identity.id, accessToken: identity.accessToken });
      const project = projects.find(item => item.id === productionPlanRoute[1]);
      if (!project) return json(response, 404, { error: "PROJECT_NOT_FOUND" });
      const analysis = await supabaseProjects.getSourceVideoAnalysis({
        userId: identity.id, accessToken: identity.accessToken, projectId: project.id
      });
      if (!analysis || analysis.status !== "completed" ||
          !Array.isArray(analysis.frames) || analysis.frames.length < 2) {
        return json(response, 409, { error: "SOURCE_VIDEO_ANALYSIS_NOT_READY", analysisStatus: analysis?.status || "not_started",
          notice: "Complete visual analysis of the source video before creating the storyboard." });
      }
      const texts = await supabaseProjects.getSourceTexts({
        userId: identity.id, accessToken: identity.accessToken, projectId: project.id
      });
      if (texts.original.text.trim().length < 20 || texts.translated.text.trim().length < 20) {
        return json(response, 422, { error: "UPLOADED_TEXT_TOO_SHORT",
          notice: "Both user-uploaded text files must contain at least 20 characters." });
      }
      if (texts.translated.language !== "en") {
        return json(response, 409, { error: "TRANSLATED_LANGUAGE_NOT_SUPPORTED_FOR_CURRENT_STORYBOARD",
          translatedLanguage: texts.translated.language,
          notice: "The current storyboard storage supports English narration only. Your uploaded files remain unchanged; no automatic translation will be performed." });
      }
      const plan = buildGroundedStoryboard({
        title: project.title, durationSeconds: project.durationSeconds,
        narration: texts.translated.text, sourceText: texts.original.text, frames: analysis.frames,
        visualSummary: analysis.visualSummary,
        sourceTextLanguage: texts.original.language,
        translatedTextLanguage: texts.translated.language
      });
      const savedPlan = await supabaseProjects.saveProductionPlan({
        userId: identity.id, accessToken: identity.accessToken, projectId: project.id,
        plan, analysis, dialogueSegments: []
      });
      return json(response, 201, { plan: savedPlan,
        notice: "Storyboard draft created using your uploaded translated TXT as the narration and your uploaded original TXT as source-language context. No automatic translation or speech-transcript substitution was used; no images or video have been generated yet." });
    }

    const approveProductionPlanRoute = /^\/api\/projects\/([0-9a-f-]{36})\/plan\/([0-9a-f-]{36})\/approve$/i.exec(url.pathname);
    if (request.method === "POST" && approveProductionPlanRoute) {
      if (!supabaseAuth || !supabaseProjects) return json(response, 503, { error: "AUTHENTICATION_NOT_CONFIGURED" });
      const identity = await supabaseAuth.authenticate(request);
      const approval = await supabaseProjects.approveProductionPlan({
        userId: identity.id, accessToken: identity.accessToken,
        projectId: approveProductionPlanRoute[1], planId: approveProductionPlanRoute[2]
      });
      return json(response, 200, { approval });
    }

    const productionJobsRoute = /^\/api\/projects\/([0-9a-f-]{36})\/production-jobs$/i.exec(url.pathname);
    if (request.method === "GET" && productionJobsRoute) {
      if (!supabaseAuth || !supabaseProjects) return json(response, 503, { error: "AUTHENTICATION_NOT_CONFIGURED" });
      const identity = await supabaseAuth.authenticate(request);
      const jobs = await supabaseProjects.listProductionJobs({ userId: identity.id, accessToken: identity.accessToken, projectId: productionJobsRoute[1] });
      return json(response, 200, { jobs });
    }
    if (request.method === "POST" && productionJobsRoute) {
      if (!supabaseAuth || !supabaseProjects) return json(response, 503, { error: "AUTHENTICATION_NOT_CONFIGURED" });
      const identity = await supabaseAuth.authenticate(request);
      const body = await readJson(request);
      const job = await supabaseProjects.createProductionJob({ userId: identity.id, accessToken: identity.accessToken, projectId: productionJobsRoute[1], planId: body.planId });
      return json(response, 201, { job, notice: "Production job queued. Open the free GitHub Actions workflow, choose production, and run it to generate original scene images, English narration and the MP4." });
    }

    const sourceVideoListRoute = /^\/api\/projects\/([0-9a-f-]{36})\/source-videos$/i.exec(url.pathname);
    if (request.method === "GET" && sourceVideoListRoute) {
      if (!supabaseAuth || !supabaseProjects) return json(response, 503, { error: "AUTHENTICATION_NOT_CONFIGURED" });
      const identity = await supabaseAuth.authenticate(request);
      const sourceVideos = await supabaseProjects.listSourceVideos({ userId: identity.id, accessToken: identity.accessToken, projectId: sourceVideoListRoute[1] });
      return json(response, 200, { sourceVideos });
    }

    const sourceVideoRoute = /^\/api\/projects\/([0-9a-f-]{36})\/source-video$/i.exec(url.pathname);
    if (request.method === "POST" && sourceVideoRoute) {
      if (!supabaseAuth || !supabaseProjects) return json(response, 503, { error: "AUTHENTICATION_NOT_CONFIGURED" });
      if (!request.headers["content-type"]?.toLowerCase().includes("application/json")) {
        return json(response, 415, { error: "UNSUPPORTED_MEDIA_TYPE" });
      }
      const body = await readJson(request);
      const identity = await supabaseAuth.authenticate(request);
      const fileName = typeof body.fileName === "string"
        ? body.fileName.replace(/[\\/\u0000-\u001f\u007f]/g, "_").trim().slice(0, 180)
        : "";
      const sourceVideo = await supabaseProjects.registerSourceVideo({
        userId: identity.id, accessToken: identity.accessToken, projectId: sourceVideoRoute[1],
        storagePath: body.storagePath, fileName, mimeType: body.mimeType, sizeBytes: body.sizeBytes
      });
      return json(response, 201, { sourceVideo });
    }
    if (request.method === "POST" && url.pathname === "/api/projects") {
      if (!request.headers["content-type"]?.toLowerCase().includes("application/json")) {
        return json(response, 415, { error: "UNSUPPORTED_MEDIA_TYPE" });
      }
      const body = await readJson(request);
      const validation = validateCreateProject(body);
      if (!validation.valid) return json(response, 400, { error: "VALIDATION_ERROR", details: validation.errors });

      if (supabaseAuth && supabaseProjects) {
        const identity = await supabaseAuth.authenticate(request);
        const project = await supabaseProjects.create({
          userId: identity.id,
          accessToken: identity.accessToken,
          title: body.title.trim(),
          durationSeconds: body.durationSeconds ?? 60
        });
        return json(response, 201, { project });
      }

      // Local-only compatibility path. Production startup is blocked without Supabase.
      const project = {
        id: randomUUID(),
        title: body.title.trim(),
        language: "en",
        durationSeconds: body.durationSeconds ?? 60,
        status: "created",
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };
      const operation = writeQueue.then(async () => {
        const projects = await readProjects();
        projects.push(project);
        await saveProjects(projects);
      });
      writeQueue = operation.catch(() => {});
      await operation;
      return json(response, 201, { project });
    }

    if (request.method === "GET" && url.pathname === "/api/projects") {
      if (supabaseAuth && supabaseProjects) {
        const identity = await supabaseAuth.authenticate(request);
        const projects = await supabaseProjects.list({
          userId: identity.id,
          accessToken: identity.accessToken
        });
        return json(response, 200, { projects });
      }
      await writeQueue;
      return json(response, 200, { projects: await readProjects() });
    }

    if (request.method === "GET") {
      const staticFiles = new Map([
        ["/", ["index.html", "text/html; charset=utf-8"]],
        ["/index.html", ["index.html", "text/html; charset=utf-8"]],
        ["/app.js", ["app.js", "text/javascript; charset=utf-8"]],
        ["/ui-enhancements.js", ["ui-enhancements.js", "text/javascript; charset=utf-8"]],
        ["/styles.css", ["styles.css", "text/css; charset=utf-8"]]
      ]);
      const asset = staticFiles.get(url.pathname);
      if (asset) {
        const content = await readFile(path.join(root, "public", asset[0]));
        response.writeHead(200, {
          "content-type": asset[1],
          "cache-control": "no-cache",
          "x-content-type-options": "nosniff",
          "content-security-policy": `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; media-src 'self'; connect-src 'self' ${hasSupabaseUrl ? new URL(process.env.SUPABASE_URL).origin : ""}; object-src 'none'; base-uri 'none'; frame-ancestors 'none'`
        });
        response.end(content);
        return;
      }
    }

    return json(response, 404, { error: "NOT_FOUND" });
  } catch (error) {
    if (error instanceof AuthenticationError) {
      return json(response, error.statusCode, { error: error.code });
    }
    if (error.statusCode) {
      return json(response, error.statusCode, { error: error.message });
    }
    return json(response, 500, { error: "INTERNAL_ERROR", message: "The request could not be completed" });
  }
});

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  server.listen(port, "0.0.0.0", () => {
    process.stdout.write(`Slimani API listening on port ${port}\n`);
  });
}
