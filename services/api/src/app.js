import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { validateCreateProject } from "../../../packages/contracts/src/production.js";
import { createSupabaseAuth, AuthenticationError } from "./auth/supabase-auth.js";
import { createOwnerAuth } from "./auth/owner-auth.js";
import { createOwnerSessionStore } from "./auth/owner-session-store.js";
import pg from "pg";
import { createSupabaseProjectStore } from "./projects/supabase-project-store.js";
import { buildGroundedStoryboard } from "./projects/grounded-storyboard.js";
import { createSupabaseStorageIntegrityReport } from "./storage-integrity-supabase.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../");
const dataDir = process.env.DATA_DIR || path.join(root, "data");
const projectsFile = path.join(dataDir, "projects.json");
const hasSupabaseUrl = Boolean(process.env.SUPABASE_URL);
const hasSupabaseKey = Boolean(process.env.SUPABASE_ANON_KEY);

if (hasSupabaseUrl !== hasSupabaseKey) {
  throw new Error("SUPABASE_URL and SUPABASE_ANON_KEY must be configured together");
}
if(process.env.NODE_ENV==="production"&&!hasSupabaseUrl)throw new Error("Production startup blocked: Supabase authentication/database configuration is required");
const ownerAuthValues=[process.env.OWNER_EMAIL,process.env.OWNER_PASSWORD_HASH,process.env.OWNER_SESSION_SECRET],ownerAuthConfigured=ownerAuthValues.every(Boolean);
if(ownerAuthValues.some(Boolean)&&!ownerAuthConfigured)throw new Error("OWNER_EMAIL, OWNER_PASSWORD_HASH and OWNER_SESSION_SECRET must be configured together");
if(process.env.NODE_ENV==="production"&&!ownerAuthConfigured)throw new Error("Production startup blocked: personal owner authentication is not configured");
if(ownerAuthConfigured&&!hasSupabaseUrl)throw new Error("Owner authentication requires Supabase configuration");
if(ownerAuthConfigured&&!process.env.DATABASE_URL)throw new Error("OWNER_SESSION_DATABASE_URL_REQUIRED");
const sessionPool=ownerAuthConfigured?new pg.Pool({connectionString:process.env.DATABASE_URL,max:5,connectionTimeoutMillis:5000,idleTimeoutMillis:30000,application_name:"slimani-owner-sessions"}):null;
const ownerSessionStore=sessionPool?createOwnerSessionStore(sessionPool):null;
const supabaseAuth=hasSupabaseUrl?createSupabaseAuth({supabaseUrl:process.env.SUPABASE_URL,anonKey:process.env.SUPABASE_ANON_KEY}):null;
const ownerAuth=ownerAuthConfigured?createOwnerAuth({supabaseAuth,sessionStore:ownerSessionStore,ownerEmail:process.env.OWNER_EMAIL,passwordHash:process.env.OWNER_PASSWORD_HASH,sessionSecret:process.env.OWNER_SESSION_SECRET}):null;
const supabaseProjects=hasSupabaseUrl?createSupabaseProjectStore({supabaseUrl:process.env.SUPABASE_URL,anonKey:process.env.SUPABASE_ANON_KEY}):null;
const loginAttempts=new Map(),LOGIN_WINDOW_MS=900000,LOGIN_MAX_ATTEMPTS=5;
function assertSameOrigin(req){
 const origin=req.headers.origin;
 if(!origin){if(process.env.NODE_ENV==="production")throw new AuthenticationError(403,"ORIGIN_REQUIRED");return;}
 let parsed;try{parsed=new URL(origin);}catch{throw new AuthenticationError(403,"ORIGIN_REJECTED");}
 const proto=req.headers["x-forwarded-proto"]?.split(",")[0]?.trim()||(process.env.NODE_ENV==="production"?"https":"http");
 if(parsed.host!==req.headers.host||parsed.protocol!==proto+":")throw new AuthenticationError(403,"ORIGIN_REJECTED");
}
function checkLoginRateLimit(req){
 const key=req.socket?.remoteAddress||"unknown",t=Date.now(),recent=(loginAttempts.get(key)||[]).filter(x=>t-x<LOGIN_WINDOW_MS);
 if(recent.length>=LOGIN_MAX_ATTEMPTS)throw new AuthenticationError(429,"LOGIN_RATE_LIMITED");
 recent.push(t);loginAttempts.set(key,recent);
 if(loginAttempts.size>10000){for(const [ip,times] of loginAttempts){if(!times.some(x=>t-x<LOGIN_WINDOW_MS))loginAttempts.delete(ip);}}
}
async function authenticateOwner(req,res){
 if(!ownerAuth)throw new AuthenticationError(503,"OWNER_AUTH_NOT_CONFIGURED");
 if(req.method!=="GET"&&req.method!=="HEAD")assertSameOrigin(req);
 return ownerAuth.authenticate(req,res);
}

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

export function createApiServer() {
  return createServer(async (request, response) => {
  try {
    const url = new URL(request.url, "http://localhost");
    if (request.method === "GET" && url.pathname === "/api/admin/storage-integrity") {
      if (!supabaseAuth || !supabaseProjects) {
        return json(response, 503, { error: "STORAGE_RECONCILIATION_NOT_CONFIGURED" });
      }
      const identity = await authenticateOwner(request, response);
      const scanner = createSupabaseStorageIntegrityReport({
        supabaseUrl: process.env.SUPABASE_URL,
        anonKey: process.env.SUPABASE_ANON_KEY,
        userId: identity.id,
        accessToken: identity.accessToken
      });
      const report = await scanner.scan();
      return json(response, report.complete ? 200 : 503, { report });
    }
    if(request.method==="GET"&&url.pathname==="/api/config"){await authenticateOwner(request,response);return json(response,200,{maxSourceVideoBytes:52428800});}
    if(request.method==="GET"&&url.pathname==="/api/session"){const user=await authenticateOwner(request,response);return json(response,200,{user:{id:user.id,email:user.email}});}
    if(request.method==="POST"&&url.pathname==="/api/auth/login"){
      assertSameOrigin(request);if(!ownerAuth)return json(response,503,{error:"OWNER_AUTH_NOT_CONFIGURED"});
      if(!request.headers["content-type"]?.toLowerCase().includes("application/json"))return json(response,415,{error:"UNSUPPORTED_MEDIA_TYPE"});
      checkLoginRateLimit(request);const body=await readJson(request),user=await ownerAuth.login({password:body.password},request,response);
      loginAttempts.delete(request.socket?.remoteAddress||"unknown");return json(response,200,{user});
    }
    if(request.method==="GET"&&url.pathname==="/api/sessions"){
      const identity=await authenticateOwner(request,response);
      return json(response,200,{sessions:await ownerAuth.listSessions(identity)});
    }
    const revokeSessionRoute=/^\/api\/sessions\/([0-9a-f-]{36})$/i.exec(url.pathname);
    if(request.method==="DELETE"&&revokeSessionRoute){
      const identity=await authenticateOwner(request,response);
      const revoked=await ownerAuth.revokeSession(identity,revokeSessionRoute[1]);
      return json(response,revoked?200:404,{revoked});
    }
    if(request.method==="POST"&&url.pathname==="/api/sessions/revoke-all"){
      const identity=await authenticateOwner(request,response);
      const revokedCount=await ownerAuth.revokeAll(identity,response);
      return json(response,200,{revokedCount});
    }
    if(request.method==="POST"&&url.pathname==="/api/auth/logout"){
      assertSameOrigin(request);if(!ownerAuth)return json(response,503,{error:"OWNER_AUTH_NOT_CONFIGURED"});
      return json(response,200,await ownerAuth.logout(request,response));
    }
    if(request.method==="POST"&&url.pathname==="/api/auth/signup")return json(response,410,{error:"PUBLIC_SIGNUP_DISABLED"});
    if (request.method === "GET" && url.pathname === "/api/health") {
      return json(response, 200, {
        status: "ok",
        service: "slimani-production-api",
        storage: supabaseProjects ? "supabase-postgres" : "local-json-development-only",
        authentication: supabaseAuth ? "supabase-auth" : "disabled-local-development-only",
        timestamp: new Date().toISOString()
      });
    }

    const deleteProjectRoute = /^\/api\/projects\/([0-9a-f-]{36})$/i.exec(url.pathname);
    if (request.method === "DELETE" && deleteProjectRoute) {
      if (!supabaseAuth || !supabaseProjects) return json(response, 503, { error: "AUTHENTICATION_NOT_CONFIGURED" });
      const identity = await authenticateOwner(request, response);
      const result = await supabaseProjects.deleteProject({ userId: identity.id, accessToken: identity.accessToken, projectId: deleteProjectRoute[1] });
      return json(response, 200, { deleted: true, ...result });
    }

    const deleteSourceVideoRoute = /^\/api\/projects\/([0-9a-f-]{36})\/source-video\/([0-9a-f-]{36})$/i.exec(url.pathname);
    if (request.method === "DELETE" && deleteSourceVideoRoute) {
      if (!supabaseAuth || !supabaseProjects) return json(response, 503, { error: "AUTHENTICATION_NOT_CONFIGURED" });
      const identity = await authenticateOwner(request, response);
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

    const sourceVideoAnalysisRoute = /^\/api\/projects\/([0-9a-f-]{36})\/source-video\/analysis$/i.exec(url.pathname);
    if (sourceVideoAnalysisRoute && (request.method === "POST" || request.method === "GET")) {
      if (!supabaseAuth || !supabaseProjects) return json(response, 503, { error: "AUTHENTICATION_NOT_CONFIGURED" });
      const identity = await authenticateOwner(request, response);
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

    const sourceVideoTranslationRoute = /^\/api\/projects\/([0-9a-f-]{36})\/source-video\/translation$/i.exec(url.pathname);
    if (sourceVideoTranslationRoute && (request.method === "POST" || request.method === "GET")) {
      if (!supabaseAuth || !supabaseProjects) return json(response, 503, { error: "AUTHENTICATION_NOT_CONFIGURED" });
      const identity = await authenticateOwner(request, response);
      const projectId = sourceVideoTranslationRoute[1];
      if (request.method === "POST") {
        const translation = await supabaseProjects.createSourceVideoTranslation({
          userId: identity.id, accessToken: identity.accessToken, projectId
        });
        return json(response, 202, { translation, notice: "Arabic-to-English translation queued. Run the free translation worker in GitHub Actions to process it." });
      }
      const translation = await supabaseProjects.getSourceVideoTranslation({
        userId: identity.id, accessToken: identity.accessToken, projectId
      });
      return json(response, 200, { translation });
    }

    const productionPlanRoute = /^\/api\/projects\/([0-9a-f-]{36})\/plan$/i.exec(url.pathname);
    if (request.method === "POST" && productionPlanRoute) {
      if (!supabaseAuth || !supabaseProjects) return json(response, 503, { error: "AUTHENTICATION_NOT_CONFIGURED" });
      const identity = await authenticateOwner(request, response);
      const projects = await supabaseProjects.list({ userId: identity.id, accessToken: identity.accessToken });
      const project = projects.find(item => item.id === productionPlanRoute[1]);
      if (!project) return json(response, 404, { error: "PROJECT_NOT_FOUND" });
      const analysis = await supabaseProjects.getSourceVideoAnalysis({
        userId: identity.id, accessToken: identity.accessToken, projectId: project.id
      });
      if (!analysis || analysis.status !== "completed" || !analysis.transcript ||
          !Array.isArray(analysis.frames) || analysis.frames.length < 2) {
        return json(response, 409, { error: "SOURCE_VIDEO_ANALYSIS_NOT_READY", analysisStatus: analysis?.status || "not_started",
          notice: "Complete speech and visual analysis before creating the storyboard." });
      }
      let narration = analysis.transcript;
      const detectedLanguage = String(analysis.detectedLanguage || "").toLowerCase();
      if (detectedLanguage.startsWith("ar")) {
        const translation = await supabaseProjects.getSourceVideoTranslation({
          userId: identity.id, accessToken: identity.accessToken, projectId: project.id
        });
        if (!translation || translation.status !== "completed" || !translation.translatedText) {
          return json(response, 409, { error: "ENGLISH_TRANSLATION_NOT_READY", translationStatus: translation?.status || "not_started",
            notice: "Complete Arabic-to-English translation before creating an English narration storyboard." });
        }
        narration = translation.translatedText;
      } else if (!detectedLanguage.startsWith("en")) {
        return json(response, 409, { error: "SOURCE_LANGUAGE_NOT_SUPPORTED_FOR_ENGLISH_STORYBOARD", detectedLanguage,
          notice: "This first storyboard stage currently accepts English speech or Arabic speech with a completed English translation." });
      }
      const plan = buildGroundedStoryboard({ title: project.title, durationSeconds: project.durationSeconds, narration, frames: analysis.frames });
      const savedPlan = await supabaseProjects.saveProductionPlan({
        userId: identity.id, accessToken: identity.accessToken, projectId: project.id, plan
      });
      return json(response, 201, { plan: savedPlan,
        notice: "Grounded storyboard draft created from the source transcript and every available scene reference. Review it before approval; no images or video have been generated yet." });
    }

    const approveProductionPlanRoute = /^\/api\/projects\/([0-9a-f-]{36})\/plan\/([0-9a-f-]{36})\/approve$/i.exec(url.pathname);
    if (request.method === "POST" && approveProductionPlanRoute) {
      if (!supabaseAuth || !supabaseProjects) return json(response, 503, { error: "AUTHENTICATION_NOT_CONFIGURED" });
      const identity = await authenticateOwner(request, response);
      const approval = await supabaseProjects.approveProductionPlan({
        userId: identity.id, accessToken: identity.accessToken,
        projectId: approveProductionPlanRoute[1], planId: approveProductionPlanRoute[2]
      });
      return json(response, 200, { approval });
    }

    const productionJobsRoute = /^\/api\/projects\/([0-9a-f-]{36})\/production-jobs$/i.exec(url.pathname);
    if (request.method === "GET" && productionJobsRoute) {
      if (!supabaseAuth || !supabaseProjects) return json(response, 503, { error: "AUTHENTICATION_NOT_CONFIGURED" });
      const identity = await authenticateOwner(request, response);
      const jobs = await supabaseProjects.listProductionJobs({ userId: identity.id, accessToken: identity.accessToken, projectId: productionJobsRoute[1] });
      return json(response, 200, { jobs });
    }
    if (request.method === "POST" && productionJobsRoute) {
      if (!supabaseAuth || !supabaseProjects) return json(response, 503, { error: "AUTHENTICATION_NOT_CONFIGURED" });
      const identity = await authenticateOwner(request, response);
      const body = await readJson(request);
      const job = await supabaseProjects.createProductionJob({ userId: identity.id, accessToken: identity.accessToken, projectId: productionJobsRoute[1], planId: body.planId });
      return json(response, 201, { job, notice: "Production job queued. Open the free GitHub Actions workflow, choose production, and run it to generate original scene images, English narration and the MP4." });
    }

    const sourceVideoListRoute = /^\/api\/projects\/([0-9a-f-]{36})\/source-videos$/i.exec(url.pathname);
    if (request.method === "GET" && sourceVideoListRoute) {
      if (!supabaseAuth || !supabaseProjects) return json(response, 503, { error: "AUTHENTICATION_NOT_CONFIGURED" });
      const identity = await authenticateOwner(request, response);
      const sourceVideos = await supabaseProjects.listSourceVideos({ userId: identity.id, accessToken: identity.accessToken, projectId: sourceVideoListRoute[1] });
      return json(response, 200, { sourceVideos });
    }

    const sourceVideoUploadUrlRoute = /^\/api\/projects\/([0-9a-f-]{36})\/source-video\/upload-url$/i.exec(url.pathname);
    if(request.method==="POST"&&sourceVideoUploadUrlRoute){
      if(!supabaseAuth||!supabaseProjects)return json(response,503,{error:"AUTHENTICATION_NOT_CONFIGURED"});
      if(!request.headers["content-type"]?.toLowerCase().includes("application/json"))return json(response,415,{error:"UNSUPPORTED_MEDIA_TYPE"});
      const body=await readJson(request),identity=await authenticateOwner(request,response),projectId=sourceVideoUploadUrlRoute[1];
      const projects=await supabaseProjects.list({userId:identity.id,accessToken:identity.accessToken});
      if(!projects.some(project=>project.id===projectId))return json(response,404,{error:"PROJECT_NOT_FOUND"});
      const types={"video/mp4":"mp4","video/webm":"webm","video/quicktime":"mov","video/3gpp":"3gp"},ext=types[body.mimeType];
      if(!ext||!Number.isSafeInteger(body.sizeBytes)||body.sizeBytes<1||body.sizeBytes>52428800||typeof body.fileName!=="string"||body.fileName.length<1||body.fileName.length>180)return json(response,400,{error:"INVALID_SOURCE_VIDEO_UPLOAD"});
      const storagePath=identity.id+"/"+projectId+"/"+randomUUID()+"."+ext,encoded=storagePath.split("/").map(encodeURIComponent).join("/");
      let signedResponse;
      try{signedResponse=await fetch(new URL(process.env.SUPABASE_URL).origin+"/storage/v1/object/upload/sign/source-videos/"+encoded,{method:"POST",headers:{apikey:process.env.SUPABASE_ANON_KEY,authorization:"Bearer "+identity.accessToken,"x-upsert":"false"},signal:AbortSignal.timeout(10000)});}
      catch{return json(response,503,{error:"UPLOAD_URL_SERVICE_UNAVAILABLE"});}
      if(!signedResponse.ok)return json(response,signedResponse.status>=500?503:400,{error:"UPLOAD_URL_REJECTED"});
      const signed=await signedResponse.json(),signedPath=typeof signed.signedURL==="string"?signed.signedURL:(typeof signed.url==="string"?signed.url:null);
      if(!signedPath||typeof signed.token!=="string")return json(response,503,{error:"UPLOAD_URL_INVALID_RESPONSE"});
      const base=new URL(process.env.SUPABASE_URL).origin,uploadUrl=signedPath.startsWith("http")?new URL(signedPath):new URL(signedPath.startsWith("/object/")?"/storage/v1"+signedPath:signedPath,base+"/storage/v1/");
      if(uploadUrl.origin!==base)return json(response,503,{error:"UPLOAD_URL_INVALID_RESPONSE"});
      if(!uploadUrl.searchParams.has("token"))uploadUrl.searchParams.set("token",signed.token);
      return json(response,200,{storagePath,uploadUrl:uploadUrl.toString()});
    }

    const sourceVideoRoute = /^\/api\/projects\/([0-9a-f-]{36})\/source-video$/i.exec(url.pathname);
    if (request.method === "POST" && sourceVideoRoute) {
      if (!supabaseAuth || !supabaseProjects) return json(response, 503, { error: "AUTHENTICATION_NOT_CONFIGURED" });
      if (!request.headers["content-type"]?.toLowerCase().includes("application/json")) {
        return json(response, 415, { error: "UNSUPPORTED_MEDIA_TYPE" });
      }
      const body = await readJson(request);
      const identity = await authenticateOwner(request, response);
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
        const identity = await authenticateOwner(request, response);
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
        const identity = await authenticateOwner(request, response);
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
}
