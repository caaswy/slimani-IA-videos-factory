-- Keep project deletion serialized against queued and active source-video analysis.
create or replace function public.guard_video_analysis_project()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  project_is_deleting boolean;
begin
  select p.deletion_requested
    into project_is_deleting
    from public.projects p
   where p.id = new.project_id
   for update;

  if not found or project_is_deleting then
    raise exception 'PROJECT_DELETION_IN_PROGRESS';
  end if;
  return new;
end;
$$;

drop trigger if exists video_analyses_guard_project on public.video_analyses;
create trigger video_analyses_guard_project
  before insert on public.video_analyses
  for each row execute function public.guard_video_analysis_project();

create or replace function public.reserve_project_deletion(p_project_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  project_owner uuid;
begin
  select p.owner_id
    into project_owner
    from public.projects p
   where p.id = p_project_id
   for update;

  if not found or project_owner <> auth.uid() then
    return false;
  end if;

  if exists (
    select 1
      from public.production_jobs job
     where job.project_id = p_project_id
       and job.owner_id = auth.uid()
       and job.status in ('queued','preparing','generating_visuals','generating_audio','rendering')
  ) or exists (
    select 1
      from public.video_analyses analysis
     where analysis.project_id = p_project_id
       and analysis.owner_id = auth.uid()
       and analysis.status in ('queued','processing')
  ) then
    return false;
  end if;

  update public.projects
     set deletion_requested = true,
         updated_at = now()
   where id = p_project_id
     and owner_id = auth.uid();

  return true;
end;
$$;

revoke all on function public.reserve_project_deletion(uuid) from public, anon;
grant execute on function public.reserve_project_deletion(uuid) to authenticated;
