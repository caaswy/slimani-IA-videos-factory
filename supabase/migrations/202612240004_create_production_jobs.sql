-- Track real production jobs separately from approved plans.
-- Jobs remain queued until a configured worker/provider is deployed.
create table if not exists public.production_jobs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  plan_id uuid not null references public.production_plans(id) on delete cascade,
  status text not null default 'queued'
    check (status in ('queued','preparing','generating_visuals','generating_audio','rendering','completed','failed')),
  current_step text not null default 'queued'
    check (current_step in ('queued','preparing','visuals','audio','render','complete','failed')),
  progress integer not null default 0 check (progress between 0 and 100),
  source_video_used boolean not null default false check (source_video_used = false),
  output_storage_path text,
  error_code text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz,
  unique (plan_id)
);

create index if not exists production_jobs_owner_created_idx
  on public.production_jobs (owner_id, created_at desc);
create index if not exists production_jobs_project_idx
  on public.production_jobs (owner_id, project_id, created_at desc);

alter table public.production_jobs enable row level security;
revoke all on table public.production_jobs from anon;
revoke all on table public.production_jobs from authenticated;
grant select, insert, update on table public.production_jobs to authenticated;

drop policy if exists "Owners can read their production jobs" on public.production_jobs;
create policy "Owners can read their production jobs"
  on public.production_jobs for select to authenticated
  using ((select auth.uid()) = owner_id);

drop policy if exists "Owners can queue jobs for approved plans" on public.production_jobs;
create policy "Owners can queue jobs for approved plans"
  on public.production_jobs for insert to authenticated
  with check (
    (select auth.uid()) = owner_id
    and source_video_used = false
    and status = 'queued'
    and current_step = 'queued'
    and progress = 0
    and exists (
      select 1 from public.projects p
      where p.id = project_id and p.owner_id = (select auth.uid())
    )
    and exists (
      select 1 from public.production_plans plan
      where plan.id = plan_id
        and plan.project_id = production_jobs.project_id
        and plan.owner_id = (select auth.uid())
        and plan.status = 'approved'
        and plan.source_video_used = false
    )
  );

drop policy if exists "Owners can update their production jobs" on public.production_jobs;
create policy "Owners can update their production jobs"
  on public.production_jobs for update to authenticated
  using ((select auth.uid()) = owner_id)
  with check (
    (select auth.uid()) = owner_id
    and source_video_used = false
    and exists (
      select 1 from public.projects p
      where p.id = project_id and p.owner_id = (select auth.uid())
    )
  );
