-- Queue grounded Arabic-to-English transcript translation using the free Argos Translate model.
create table if not exists public.video_translations (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  analysis_id uuid not null references public.video_analyses(id) on delete cascade,
  source_language text not null default 'ar' check (source_language = 'ar'),
  target_language text not null default 'en' check (target_language = 'en'),
  status text not null default 'queued' check (status in ('queued','processing','completed','failed')),
  original_text text not null check (char_length(trim(original_text)) > 0),
  translated_text text,
  engine text not null default 'argos-translate',
  error_code text,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  completed_at timestamptz,
  check (status <> 'completed' or (translated_text is not null and char_length(trim(translated_text)) > 0))
);

create index if not exists video_translations_owner_project_idx
  on public.video_translations (owner_id, project_id, created_at desc);
create unique index if not exists video_translations_one_pending_per_analysis_idx
  on public.video_translations (analysis_id)
  where status in ('queued','processing');

alter table public.video_translations enable row level security;
revoke all on table public.video_translations from anon;
revoke all on table public.video_translations from authenticated;
grant select, insert on table public.video_translations to authenticated;
grant all on table public.video_translations to service_role;

drop policy if exists "Owners can read their video translations" on public.video_translations;
create policy "Owners can read their video translations"
  on public.video_translations for select to authenticated
  using ((select auth.uid()) = owner_id);

drop policy if exists "Owners can queue translations for completed Arabic analyses" on public.video_translations;
create policy "Owners can queue translations for completed Arabic analyses"
  on public.video_translations for insert to authenticated
  with check (
    (select auth.uid()) = owner_id
    and status = 'queued'
    and translated_text is null
    and error_code is null
    and exists (
      select 1 from public.video_analyses a
      where a.id = video_translations.analysis_id
        and a.project_id = video_translations.project_id
        and a.owner_id = (select auth.uid())
        and a.status = 'completed'
        and a.detected_language like 'ar%'
        and a.transcript = video_translations.original_text
    )
  );

create or replace function public.guard_video_translation_project()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  project_is_deleting boolean;
begin
  select p.deletion_requested into project_is_deleting
    from public.projects p where p.id = new.project_id for update;
  if not found or project_is_deleting then
    raise exception 'PROJECT_DELETION_IN_PROGRESS';
  end if;
  return new;
end;
$$;

drop trigger if exists video_translations_guard_project on public.video_translations;
create trigger video_translations_guard_project
  before insert on public.video_translations
  for each row execute function public.guard_video_translation_project();

-- Prevent project deletion while translation work is queued or running.
create or replace function public.reserve_project_deletion(p_project_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  project_owner uuid;
begin
  select p.owner_id into project_owner
    from public.projects p where p.id = p_project_id for update;
  if not found or project_owner <> auth.uid() then return false; end if;

  if exists (
    select 1 from public.production_jobs job
     where job.project_id = p_project_id and job.owner_id = auth.uid()
       and job.status in ('queued','preparing','generating_visuals','generating_audio','rendering')
  ) or exists (
    select 1 from public.video_analyses analysis
     where analysis.project_id = p_project_id and analysis.owner_id = auth.uid()
       and analysis.status in ('queued','processing')
  ) or exists (
    select 1 from public.video_translations translation
     where translation.project_id = p_project_id and translation.owner_id = auth.uid()
       and translation.status in ('queued','processing')
  ) then
    return false;
  end if;

  update public.projects set deletion_requested = true, updated_at = now()
   where id = p_project_id and owner_id = auth.uid();
  return true;
end;
$$;
revoke all on function public.reserve_project_deletion(uuid) from public, anon;
grant execute on function public.reserve_project_deletion(uuid) to authenticated;
