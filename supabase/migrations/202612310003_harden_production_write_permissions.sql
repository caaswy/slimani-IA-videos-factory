-- Harden client write permissions for production state.
-- Authenticated users may draft/approve their own plans, but must never mutate
-- worker-owned production job state, progress, output paths, or error fields.

revoke update on table public.production_plans from authenticated;
grant update (status, updated_at) on table public.production_plans to authenticated;

revoke update on table public.production_jobs from authenticated;
drop policy if exists "Owners can update their production jobs" on public.production_jobs;

-- The worker uses the service role for claims and state transitions.
grant all on table public.production_jobs to service_role;
