-- Slimani AI Videos Factory: authenticated, owner-scoped project records.
-- Apply this migration in the Supabase SQL Editor or through the Supabase CLI.

create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 120),
  language text not null default 'en' check (language = 'en'),
  duration_seconds integer not null default 60 check (duration_seconds between 15 and 900),
  status text not null default 'created'
    check (status in ('created','uploaded','analyzing','plan_ready','awaiting_approval',
      'scripting','storyboard_ready','generating_assets','voiceover_ready','rendering',
      'quality_check','completed','failed','cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists projects_owner_created_idx
  on public.projects (owner_id, created_at desc);

alter table public.projects enable row level security;

revoke all on table public.projects from anon;
revoke all on table public.projects from authenticated;
grant select, insert, update, delete on table public.projects to authenticated;

drop policy if exists "Users can read their own projects" on public.projects;
create policy "Users can read their own projects"
  on public.projects for select to authenticated
  using ((select auth.uid()) = owner_id);

drop policy if exists "Users can create their own projects" on public.projects;
create policy "Users can create their own projects"
  on public.projects for insert to authenticated
  with check ((select auth.uid()) = owner_id);

drop policy if exists "Users can update their own projects" on public.projects;
create policy "Users can update their own projects"
  on public.projects for update to authenticated
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);

drop policy if exists "Users can delete their own projects" on public.projects;
create policy "Users can delete their own projects"
  on public.projects for delete to authenticated
  using ((select auth.uid()) = owner_id);

create or replace function public.set_project_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists projects_set_updated_at on public.projects;
create trigger projects_set_updated_at
  before update on public.projects
  for each row execute function public.set_project_updated_at();
