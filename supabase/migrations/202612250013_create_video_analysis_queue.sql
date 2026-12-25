-- Source-video analysis queue. Source files remain analysis-only and are never passed to the renderer.
create table if not exists public.video_analyses (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  source_video_id uuid not null references public.source_videos(id) on delete cascade,
  status text not null default 'queued' check (status in ('queued','processing','completed','failed')),
  transcript text,
  detected_language text,
  visual_summary text,
  frames jsonb not null default '[]'::jsonb,
  error_code text,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  completed_at timestamptz,
  check (
    (status <> 'completed') or
    (transcript is not null and char_length(trim(transcript)) > 0
      and visual_summary is not null and char_length(trim(visual_summary)) > 0
      and case when jsonb_typeof(frames) = 'array' then jsonb_array_length(frames) > 0 else false end)
  )
);

create index if not exists video_analyses_owner_project_idx
  on public.video_analyses (owner_id, project_id, created_at desc);
create unique index if not exists video_analyses_one_pending_per_source_idx
  on public.video_analyses (source_video_id)
  where status in ('queued','processing');

alter table public.video_analyses enable row level security;
revoke all on table public.video_analyses from anon;
revoke all on table public.video_analyses from authenticated;
grant select, insert on table public.video_analyses to authenticated;

drop policy if exists "Owners can read their video analyses" on public.video_analyses;
create policy "Owners can read their video analyses"
  on public.video_analyses for select to authenticated
  using ((select auth.uid()) = owner_id);

drop policy if exists "Owners can queue analysis for their source videos" on public.video_analyses;
create policy "Owners can queue analysis for their source videos"
  on public.video_analyses for insert to authenticated
  with check (
    (select auth.uid()) = owner_id
    and status = 'queued'
    and transcript is null
    and visual_summary is null
    and error_code is null
    and exists (
      select 1 from public.source_videos sv
      where sv.id = source_video_id
        and sv.project_id = project_id
        and sv.owner_id = (select auth.uid())
    )
  );
