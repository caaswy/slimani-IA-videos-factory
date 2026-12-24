-- Persist draft production plans and explicit owner approval.
create table if not exists public.production_plans (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  language text not null default 'en' check (language = 'en'),
  duration_seconds integer not null check (duration_seconds between 15 and 900),
  narration text not null check (char_length(narration) between 1 and 20000),
  scenes jsonb not null check (jsonb_typeof(scenes) = 'array' and jsonb_array_length(scenes) between 1 and 10),
  status text not null default 'draft' check (status in ('draft','approved')),
  source_video_used boolean not null default false check (source_video_used = false),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists production_plans_owner_project_idx
  on public.production_plans (owner_id, project_id, created_at desc);

alter table public.production_plans enable row level security;
revoke all on table public.production_plans from anon;
revoke all on table public.production_plans from authenticated;
grant select, insert, update on table public.production_plans to authenticated;

drop policy if exists "Owners can read their production plans" on public.production_plans;
create policy "Owners can read their production plans"
  on public.production_plans for select to authenticated
  using ((select auth.uid()) = owner_id);

drop policy if exists "Owners can create plans for their projects" on public.production_plans;
create policy "Owners can create plans for their projects"
  on public.production_plans for insert to authenticated
  with check (
    (select auth.uid()) = owner_id
    and exists (
      select 1 from public.projects p
      where p.id = project_id and p.owner_id = (select auth.uid())
    )
    and source_video_used = false
    and status = 'draft'
  );

drop policy if exists "Owners can approve their production plans" on public.production_plans;
create policy "Owners can approve their production plans"
  on public.production_plans for update to authenticated
  using ((select auth.uid()) = owner_id)
  with check (
    (select auth.uid()) = owner_id
    and source_video_used = false
    and status in ('draft','approved')
    and exists (
      select 1 from public.projects p
      where p.id = project_id and p.owner_id = (select auth.uid())
    )
  );
