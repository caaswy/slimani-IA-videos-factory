import test from "node:test";
import assert from "node:assert/strict";
import { createSupabaseProjectStore } from "../src/projects/supabase-project-store.js";

const userId = "7c8e8d1a-0f42-4b2a-8e31-10a6a5a9f321";
const projectRow = {
  id: "5eab4fd9-bf67-4d14-89b4-8a2f2df4ac11",
  title: "Test project",
  language: "en",
  duration_seconds: 60,
  status: "created",
  created_at: "2026-12-23T12:00:00.000Z",
  updated_at: "2026-12-23T12:00:00.000Z"
};

test("project creation derives owner from verified identity and forwards the user's JWT", async () => {
  let call;
  const store = createSupabaseProjectStore({
    supabaseUrl: "https://example.supabase.co",
    anonKey: "public-test-key",
    fetchImpl: async (url, options) => {
      call = { url, options, body: JSON.parse(options.body) };
      return new Response(JSON.stringify([projectRow]), { status: 201 });
    }
  });
  const project = await store.create({
    userId, accessToken: "verified-user-token", title: "Test project", durationSeconds: 60
  });
  assert.equal(call.url, "https://example.supabase.co/rest/v1/projects");
  assert.equal(call.options.headers.authorization, "Bearer verified-user-token");
  assert.equal(call.options.headers.apikey, "public-test-key");
  assert.equal(call.body.owner_id, userId);
  assert.equal(project.durationSeconds, 60);
  assert.equal(project.id, projectRow.id);
});

test("project list is explicitly scoped to the verified user", async () => {
  let requestedUrl;
  const store = createSupabaseProjectStore({
    supabaseUrl: "https://example.supabase.co",
    anonKey: "public-test-key",
    fetchImpl: async (url) => {
      requestedUrl = new URL(url);
      return new Response(JSON.stringify([projectRow]), { status: 200 });
    }
  });
  const projects = await store.list({ userId, accessToken: "verified-user-token" });
  assert.equal(requestedUrl.searchParams.get("owner_id"), `eq.${userId}`);
  assert.equal(projects.length, 1);
  assert.equal(projects[0].title, "Test project");
});

test("project store rejects unverified identities and hides upstream response bodies", async () => {
  const store = createSupabaseProjectStore({
    supabaseUrl: "https://example.supabase.co",
    anonKey: "public-test-key",
    fetchImpl: async () => new Response("private database details", { status: 500 })
  });
  await assert.rejects(store.list({ userId: "not-a-uuid", accessToken: "token" }), /VERIFIED_USER_REQUIRED/);
  await assert.rejects(store.list({ userId, accessToken: "token" }),
    (error) => error.statusCode === 503 && !error.message.includes("private"));
});


test("uploaded original and translated TXT files are read from private owner storage", async () => {
  const originalPath = `${userId}/${projectRow.id}/original-11111111-1111-4111-8111-111111111111.txt`;
  const translatedPath = `${userId}/${projectRow.id}/translated-22222222-2222-4222-8222-222222222222.txt`;
  const calls = [];
  const store = createSupabaseProjectStore({
    supabaseUrl: "https://example.supabase.co",
    anonKey: "public-test-key",
    fetchImpl: async (url, options = {}) => {
      calls.push({ url: String(url), options });
      if (calls.length === 1) return new Response(JSON.stringify([
        { id: "33333333-3333-4333-8333-333333333333", kind: "original", language: "ar",
          storage_path: originalPath, file_name: "original.txt", size_bytes: 48, created_at: "2026-12-28T12:00:00Z" },
        { id: "44444444-4444-4444-8444-444444444444", kind: "translated", language: "en",
          storage_path: translatedPath, file_name: "translated.txt", size_bytes: 54, created_at: "2026-12-28T12:01:00Z" }
      ]), { status: 200 });
      if (calls.length === 2) return new Response("النص الأصلي الذي قدمه المستخدم.", { status: 200 });
      if (calls.length === 3) return new Response("The translation supplied by the user.", { status: 200 });
      throw new Error("Unexpected extra request");
    }
  });
  const result = await store.getSourceTexts({ userId, accessToken: "verified-user-token", projectId: projectRow.id });
  assert.equal(calls.length, 3);
  assert.match(calls[0].url, /source_texts\?/);
  assert.equal(calls[0].options.headers.authorization, "Bearer verified-user-token");
  assert.match(calls[1].url, /object\/authenticated\/source-texts/);
  assert.equal(result.original.language, "ar");
  assert.equal(result.original.text, "النص الأصلي الذي قدمه المستخدم.");
  assert.equal(result.translated.language, "en");
  assert.equal(result.translated.text, "The translation supplied by the user.");
});

test("source video metadata is registered under the verified owner and project", async () => {
  const sourceRow = {
    id: "a28e6d2a-9308-48db-8d2f-1d87d21e1a2a",
    project_id: projectRow.id,
    file_name: "sample.mp4",
    mime_type: "video/mp4",
    size_bytes: 1024,
    purpose: "topic-analysis-only",
    created_at: "2026-12-24T10:00:00.000Z"
  };
  let call;
  const store = createSupabaseProjectStore({
    supabaseUrl: "https://example.supabase.co",
    anonKey: "public-test-key",
    fetchImpl: async (url, options) => {
      call = { url, options, body: JSON.parse(options.body) };
      return new Response(JSON.stringify([sourceRow]), { status: 201 });
    }
  });
  const result = await store.registerSourceVideo({
    userId,
    accessToken: "verified-user-token",
    projectId: projectRow.id,
    storagePath: `${userId}/${projectRow.id}/a28e6d2a-9308-48db-8d2f-1d87d21e1a2a.mp4`,
    fileName: "sample.mp4",
    mimeType: "video/mp4",
    sizeBytes: 1024
  });
  assert.equal(call.url, "https://example.supabase.co/rest/v1/source_videos");
  assert.equal(call.options.headers.authorization, "Bearer verified-user-token");
  assert.equal(call.body.owner_id, userId);
  assert.equal(call.body.project_id, projectRow.id);
  assert.equal(call.body.purpose, "topic-analysis-only");
  assert.equal(result.projectId, projectRow.id);
});

test("source video metadata rejects unsafe paths and oversized files", async () => {
  const store = createSupabaseProjectStore({
    supabaseUrl: "https://example.supabase.co",
    anonKey: "public-test-key",
    fetchImpl: async () => { throw new Error("must not call upstream"); }
  });
  await assert.rejects(store.registerSourceVideo({
    userId, accessToken: "token", projectId: projectRow.id,
    storagePath: "../private.mp4", fileName: "private.mp4",
    mimeType: "video/mp4", sizeBytes: 100
  }), /INVALID_SOURCE_VIDEO_METADATA/);
  await assert.rejects(store.registerSourceVideo({
    userId, accessToken: "token", projectId: projectRow.id,
    storagePath: `${userId}/${projectRow.id}/a28e6d2a-9308-48db-8d2f-1d87d21e1a2a.mp4`,
    fileName: "large.mp4", mimeType: "video/mp4", sizeBytes: 52428801
  }), /INVALID_SOURCE_VIDEO_METADATA/);
});


test("source video deletion removes the owned storage object before its database row", async () => {
  const videoId = "33333333-3333-4333-8333-333333333333";
  const objectId = "44444444-4444-4444-8444-444444444444";
  const storagePath = `${userId}/${projectRow.id}/${objectId}.mp4`;
  const calls = [];
  const store = createSupabaseProjectStore({
    supabaseUrl: "https://example.supabase.co",
    anonKey: "public-test-key",
    fetchImpl: async (url, options = {}) => {
      calls.push({ url: String(url), options });
      if (calls.length === 1) return new Response(JSON.stringify([{ id: videoId, storage_path: storagePath }]), { status: 200 });
      if (calls.length === 2) return new Response("{}", { status: 200 });
      if (calls.length === 3) return new Response(JSON.stringify([{ id: videoId }]), { status: 200 });
      throw new Error("Unexpected extra request");
    }
  });

  const result = await store.deleteSourceVideo({
    userId, accessToken: "verified-user-token", projectId: projectRow.id, sourceVideoId: videoId
  });

  assert.deepEqual(result, { id: videoId });
  assert.equal(calls.length, 3);
  assert.match(calls[0].url, /source_videos\\?/);
  assert.equal(calls[1].url, "https://example.supabase.co/storage/v1/object/source-videos");
  assert.equal(calls[1].options.method, "DELETE");
  assert.deepEqual(JSON.parse(calls[1].options.body), { prefixes: [storagePath] });
  assert.equal(calls[2].options.method, "DELETE");
  for (const call of calls) {
    assert.equal(call.options.headers.apikey, "public-test-key");
    assert.equal(call.options.headers.authorization, "Bearer verified-user-token");
  }
});

test("source video deletion refuses a record not found for the authenticated owner", async () => {
  let calls = 0;
  const store = createSupabaseProjectStore({
    supabaseUrl: "https://example.supabase.co",
    anonKey: "public-test-key",
    fetchImpl: async () => { calls += 1; return new Response("[]", { status: 200 }); }
  });
  await assert.rejects(
    store.deleteSourceVideo({
      userId, accessToken: "verified-user-token", projectId: projectRow.id,
      sourceVideoId: "33333333-3333-4333-8333-333333333333"
    }),
    error => error.message === "SOURCE_VIDEO_NOT_FOUND" && error.statusCode === 404
  );
  assert.equal(calls, 1);
});

test("source video deletion keeps its database record when storage deletion fails", async () => {
  let calls = 0;
  const videoId = "33333333-3333-4333-8333-333333333333";
  const storagePath = `${userId}/${projectRow.id}/44444444-4444-4444-8444-444444444444.mp4`;
  const store = createSupabaseProjectStore({
    supabaseUrl: "https://example.supabase.co",
    anonKey: "public-test-key",
    fetchImpl: async () => {
      calls += 1;
      if (calls === 1) return new Response(JSON.stringify([{ id: videoId, storage_path: storagePath }]), { status: 200 });
      return new Response(JSON.stringify({ message: "unavailable" }), { status: 503 });
    }
  });
  await assert.rejects(
    store.deleteSourceVideo({
      userId, accessToken: "verified-user-token", projectId: projectRow.id, sourceVideoId: videoId
    }),
    error => error.message === "SOURCE_VIDEO_STORAGE_DELETE_FAILED" && error.statusCode === 503
  );
  assert.equal(calls, 2);
});

test("source video deletion rejects invalid identifiers before contacting Supabase", async () => {
  let calls = 0;
  const store = createSupabaseProjectStore({
    supabaseUrl: "https://example.supabase.co",
    anonKey: "public-test-key",
    fetchImpl: async () => { calls += 1; return new Response("[]", { status: 200 }); }
  });
  await assert.rejects(
    store.deleteSourceVideo({
      userId, accessToken: "verified-user-token", projectId: "invalid",
      sourceVideoId: "33333333-3333-4333-8333-333333333333"
    }),
    error => error.message === "INVALID_SOURCE_VIDEO_REFERENCE" && error.statusCode === 400
  );
  assert.equal(calls, 0);
});


test("source video metadata accepts MOV and 3GP with matching MIME types and paths", async () => {
  const accepted = [
    { extension: "mov", mimeType: "video/quicktime", fileName: "clip.mov" },
    { extension: "3gp", mimeType: "video/3gpp", fileName: "clip.3gp" }
  ];
  for (const item of accepted) {
    const sourceRow = {
      id: "a28e6d2a-9308-48db-8d2f-1d87d21e1a2a",
      project_id: projectRow.id,
      file_name: item.fileName,
      mime_type: item.mimeType,
      size_bytes: 1024,
      purpose: "topic-analysis-only",
      created_at: "2026-12-24T10:00:00.000Z"
    };
    const store = createSupabaseProjectStore({
      supabaseUrl: "https://example.supabase.co",
      anonKey: "public-test-key",
      fetchImpl: async (url, options) => {
        const body = JSON.parse(options.body);
        assert.equal(body.mime_type, item.mimeType);
        assert.ok(body.storage_path.endsWith("." + item.extension));
        return new Response(JSON.stringify([sourceRow]), { status: 201 });
      }
    });
    const result = await store.registerSourceVideo({
      userId, accessToken: "verified-user-token", projectId: projectRow.id,
      storagePath: `${userId}/${projectRow.id}/a28e6d2a-9308-48db-8d2f-1d87d21e1a2a.${item.extension}`,
      fileName: item.fileName, mimeType: item.mimeType, sizeBytes: 1024
    });
    assert.equal(result.mimeType, item.mimeType);
  }
});

test("source video metadata rejects mismatched extensions and unsupported MIME types", async () => {
  const store = createSupabaseProjectStore({
    supabaseUrl: "https://example.supabase.co",
    anonKey: "public-test-key",
    fetchImpl: async () => { throw new Error("must not call upstream"); }
  });
  await assert.rejects(store.registerSourceVideo({
    userId, accessToken: "token", projectId: projectRow.id,
    storagePath: `${userId}/${projectRow.id}/a28e6d2a-9308-48db-8d2f-1d87d21e1a2a.mov`,
    fileName: "clip.mov", mimeType: "video/mp4", sizeBytes: 100
  }), /INVALID_SOURCE_VIDEO_METADATA/);
  await assert.rejects(store.registerSourceVideo({
    userId, accessToken: "token", projectId: projectRow.id,
    storagePath: `${userId}/${projectRow.id}/a28e6d2a-9308-48db-8d2f-1d87d21e1a2a.avi`,
    fileName: "clip.avi", mimeType: "video/x-msvideo", sizeBytes: 100
  }), /INVALID_SOURCE_VIDEO_METADATA/);
});


test("production plans are saved as private English drafts without source footage", async () => {
  let call;
  const plan = {
    title: "Test project", language: "en", durationSeconds: 60,
    narration: "A draft narration.", scenes: [{ number: 1, title: "Opening", startSeconds: 0, endSeconds: 60, visualPrompt: "Original scene." }]
  };
  const store = createSupabaseProjectStore({
    supabaseUrl: "https://example.supabase.co", anonKey: "public-test-key",
    fetchImpl: async (url, options) => {
      call = { url, options, body: JSON.parse(options.body) };
      return new Response(JSON.stringify([{
        id: "55555555-5555-4555-8555-555555555555", project_id: projectRow.id,
        ...call.body, created_at: "2026-12-24T12:00:00.000Z"
      }]), { status: 201 });
    }
  });
  const analysis = {
    id: "44444444-4444-4444-8444-444444444444",
    dialogueSegments: [{ segmentIndex: 1, speakerId: "speaker-1", speakerType: "man",
      reviewRequired: false, text: "Hello.", startSeconds: 0, endSeconds: 2 }],
    speakers: [{ id: "speaker-1", type: "man", reviewRequired: false }]
  };
  const saved = await store.saveProductionPlan({
    userId, accessToken: "verified-user-token", projectId: projectRow.id, plan, analysis
  });
  assert.equal(call.url, "https://example.supabase.co/rest/v1/production_plans");
  assert.equal(call.options.headers.authorization, "Bearer verified-user-token");
  assert.equal(call.body.owner_id, userId);
  assert.equal(call.body.project_id, projectRow.id);
  assert.equal(call.body.source_video_used, false);
  assert.equal(call.body.analysis_id, analysis.id);
  assert.deepEqual(call.body.dialogue_segments, analysis.dialogueSegments);
  assert.deepEqual(call.body.speakers, analysis.speakers);
  assert.equal(call.body.status, "draft");
  assert.equal(saved.status, "draft");
  assert.equal(saved.sourceVideoUsed, false);
});

test("production plan approval updates only the authenticated owner's selected project plan", async () => {
  let call;
  const planId = "55555555-5555-4555-8555-555555555555";
  const store = createSupabaseProjectStore({
    supabaseUrl: "https://example.supabase.co", anonKey: "public-test-key",
    fetchImpl: async (url, options) => {
      call = { url: new URL(url), options, body: JSON.parse(options.body) };
      return new Response(JSON.stringify([{ id: planId, project_id: projectRow.id, status: "approved" }]), { status: 200 });
    }
  });
  const result = await store.approveProductionPlan({ userId, accessToken: "verified-user-token", projectId: projectRow.id, planId });
  assert.equal(call.url.pathname, "/rest/v1/production_plans");
  assert.equal(call.url.searchParams.get("owner_id"), `eq.${userId}`);
  assert.equal(call.url.searchParams.get("project_id"), `eq.${projectRow.id}`);
  assert.deepEqual(call.body.status, "approved");
  assert.equal(call.options.method, "PATCH");
  assert.equal(result.status, "approved");
});

test("production plan persistence rejects invalid plan data before contacting Supabase", async () => {
  let calls = 0;
  const store = createSupabaseProjectStore({
    supabaseUrl: "https://example.supabase.co", anonKey: "public-test-key",
    fetchImpl: async () => { calls += 1; throw new Error("must not call upstream"); }
  });
  await assert.rejects(store.saveProductionPlan({
    userId, accessToken: "token", projectId: projectRow.id,
    plan: { title: "bad", language: "en", durationSeconds: 60, narration: "", scenes: [] }
  }), /INVALID_PRODUCTION_PLAN/);
  assert.equal(calls, 0);
});


test("production job creation requires an approved plan and queues without source footage", async () => {
  const planId = "55555555-5555-4555-8555-555555555555";
  const jobId = "66666666-6666-4666-8666-666666666666";
  const calls = [];
  const store = createSupabaseProjectStore({
    supabaseUrl: "https://example.supabase.co", anonKey: "public-test-key",
    fetchImpl: async (url, options = {}) => {
      calls.push({ url: new URL(url), options, body: options.body ? JSON.parse(options.body) : null });
      if (calls.length === 1) return new Response(JSON.stringify([{ id: planId }]), { status: 200 });
      return new Response(JSON.stringify([{
        id: jobId, project_id: projectRow.id, plan_id: planId, status: "queued",
        current_step: "queued", progress: 0, source_video_used: false, created_at: "2026-12-24T12:00:00.000Z"
      }]), { status: 201 });
    }
  });
  const job = await store.createProductionJob({ userId, accessToken: "verified-user-token", projectId: projectRow.id, planId });
  assert.equal(calls.length, 2);
  assert.equal(calls[0].url.pathname, "/rest/v1/production_plans");
  assert.equal(calls[0].url.searchParams.get("owner_id"), `eq.${userId}`);
  assert.equal(calls[0].url.searchParams.get("project_id"), `eq.${projectRow.id}`);
  assert.equal(calls[0].url.searchParams.get("status"), "eq.approved");
  assert.equal(calls[0].url.searchParams.get("source_video_used"), "eq.false");
  assert.equal(calls[1].url.pathname, "/rest/v1/production_jobs");
  assert.equal(calls[1].options.method, "POST");
  assert.deepEqual(calls[1].body, {
    owner_id: userId, project_id: projectRow.id, plan_id: planId, status: "queued",
    current_step: "queued", progress: 0, source_video_used: false
  });
  assert.equal(job.id, jobId);
  assert.equal(job.status, "queued");
  assert.equal(job.sourceVideoUsed, false);
});

test("production job creation refuses a missing approved plan without inserting a job", async () => {
  let calls = 0;
  const store = createSupabaseProjectStore({
    supabaseUrl: "https://example.supabase.co", anonKey: "public-test-key",
    fetchImpl: async () => { calls += 1; return new Response("[]", { status: 200 }); }
  });
  await assert.rejects(
    store.createProductionJob({
      userId, accessToken: "verified-user-token", projectId: projectRow.id,
      planId: "55555555-5555-4555-8555-555555555555"
    }),
    error => error.message === "APPROVED_PRODUCTION_PLAN_REQUIRED" && error.statusCode === 409
  );
  assert.equal(calls, 1);
});

test("production job listing is scoped to the verified owner and project", async () => {
  const jobId = "66666666-6666-4666-8666-666666666666";
  let requestedUrl;
  const store = createSupabaseProjectStore({
    supabaseUrl: "https://example.supabase.co", anonKey: "public-test-key",
    fetchImpl: async url => {
      requestedUrl = new URL(url);
      return new Response(JSON.stringify([{
        id: jobId, project_id: projectRow.id, plan_id: "55555555-5555-4555-8555-555555555555",
        status: "queued", current_step: "queued", progress: 0, source_video_used: false,
        created_at: "2026-12-24T12:00:00.000Z", updated_at: "2026-12-24T12:00:00.000Z"
      }]), { status: 200 });
    }
  });
  const jobs = await store.listProductionJobs({ userId, accessToken: "verified-user-token", projectId: projectRow.id });
  assert.equal(requestedUrl.pathname, "/rest/v1/production_jobs");
  assert.equal(requestedUrl.searchParams.get("owner_id"), `eq.${userId}`);
  assert.equal(requestedUrl.searchParams.get("project_id"), `eq.${projectRow.id}`);
  assert.equal(jobs.length, 1);
  assert.equal(jobs[0].id, jobId);
  assert.equal(jobs[0].currentStep, "queued");
});
