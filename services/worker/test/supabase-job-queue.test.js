import test from "node:test";
import assert from "node:assert/strict";
import { createSupabaseJobQueue } from "../src/supabase-job-queue.js";

const job = {
  id: "11111111-1111-4111-8111-111111111111",
  project_id: "22222222-2222-4222-8222-222222222222",
  plan_id: "33333333-3333-4333-8333-333333333333",
  status: "preparing",
  current_step: "preparing",
  progress: 1,
  attempts: 1,
  claimed_by: "worker-a",
  source_video_used: false
};

test("worker claims one job through the privileged atomic RPC", async () => {
  let call;
  const queue = createSupabaseJobQueue({
    supabaseUrl: "https://example.supabase.co",
    serviceRoleKey: "server-only-test-secret",
    fetchImpl: async (url, options) => {
      call = { url, options, body: JSON.parse(options.body) };
      return new Response(JSON.stringify([job]), { status: 200 });
    }
  });

  const result = await queue.claimNext("worker-a");

  assert.equal(call.url, "https://example.supabase.co/rest/v1/rpc/claim_next_production_job");
  assert.equal(call.options.method, "POST");
  assert.equal(call.options.headers.apikey, "server-only-test-secret");
  assert.equal(call.options.headers.authorization, "Bearer server-only-test-secret");
  assert.deepEqual(call.body, { p_worker_id: "worker-a" });
  assert.deepEqual(result, {
    id: job.id,
    projectId: job.project_id,
    planId: job.plan_id,
    status: "preparing",
    currentStep: "preparing",
    progress: 1,
    attempts: 1,
    sourceVideoUsed: false
  });
});

test("worker returns null when the queue is empty", async () => {
  const queue = createSupabaseJobQueue({
    supabaseUrl: "https://example.supabase.co",
    serviceRoleKey: "server-only-test-secret",
    fetchImpl: async () => new Response("[]", { status: 200 })
  });
  assert.equal(await queue.claimNext("worker-a"), null);
});

test("worker rejects invalid IDs and never accepts a claim that uses source footage", async () => {
  let calls = 0;
  const queue = createSupabaseJobQueue({
    supabaseUrl: "https://example.supabase.co",
    serviceRoleKey: "server-only-test-secret",
    fetchImpl: async () => {
      calls += 1;
      return new Response(JSON.stringify([{ ...job, source_video_used: true }]), { status: 200 });
    }
  });
  await assert.rejects(queue.claimNext("../bad"), /INVALID_WORKER_ID/);
  await assert.rejects(queue.claimNext("worker-a"), /WORKER_INVALID_CLAIMED_JOB/);
  assert.equal(calls, 1);
});

test("worker queue hides upstream errors and requires HTTPS", async () => {
  assert.throws(() => createSupabaseJobQueue({
    supabaseUrl: "http://example.supabase.co",
    serviceRoleKey: "secret"
  }), /SUPABASE_URL_MUST_USE_HTTPS/);

  const queue = createSupabaseJobQueue({
    supabaseUrl: "https://example.supabase.co",
    serviceRoleKey: "secret",
    fetchImpl: async () => new Response("private upstream details", { status: 500 })
  });
  await assert.rejects(queue.claimNext("worker-a"),
    error => error.statusCode === 503 && !error.message.includes("private"));
});

test("worker updates progress only through its ownership-checked RPC", async () => {
  let call;
  const queue = createSupabaseJobQueue({
    supabaseUrl: "https://example.supabase.co",
    serviceRoleKey: "server-only-test-secret",
    fetchImpl: async (url, options) => {
      call = { url, body: JSON.parse(options.body), options };
      return new Response(JSON.stringify([{
        id: job.id,
        status: "preparing",
        current_step: "generating_visuals",
        progress: 35,
        claimed_by: "worker-a",
        source_video_used: false
      }]), { status: 200 });
    }
  });
  const result = await queue.updateProgress({
    jobId: job.id,
    workerId: "worker-a",
    currentStep: "generating_visuals",
    progress: 35
  });
  assert.equal(call.url, "https://example.supabase.co/rest/v1/rpc/update_production_job_progress");
  assert.deepEqual(call.body, {
    p_job_id: job.id,
    p_worker_id: "worker-a",
    p_current_step: "generating_visuals",
    p_progress: 35
  });
  assert.equal(result.progress, 35);
  assert.equal(result.sourceVideoUsed, false);
});

test("worker rejects progress updates for jobs it does not own", async () => {
  const queue = createSupabaseJobQueue({
    supabaseUrl: "https://example.supabase.co",
    serviceRoleKey: "secret",
    fetchImpl: async () => new Response("[]", { status: 200 })
  });
  await assert.rejects(queue.updateProgress({
    jobId: job.id,
    workerId: "worker-a",
    currentStep: "rendering",
    progress: 80
  }), /WORKER_JOB_UPDATE_NOT_OWNED/);
});
