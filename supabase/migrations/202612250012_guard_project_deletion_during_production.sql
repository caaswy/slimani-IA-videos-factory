-- Serialize project deletion against job creation and worker claims.
alter table public.projects
  add column if not exists deletion_requested boolean not null default false;

create or replace function public.guard_production_job_project()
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

drop trigger if exists production_jobs_guard_project on public.production_jobs;
create trigger production_jobs_guard_project
  before insert or update of project_id on public.production_jobs
  for each row execute function public.guard_production_job_project();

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

create or replace function public.release_project_deletion(p_project_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  changed integer;
begin
  update public.projects
     set deletion_requested = false,
         updated_at = now()
   where id = p_project_id
     and owner_id = auth.uid()
     and deletion_requested = true;
  get diagnostics changed = row_count;
  return changed = 1;
end;
$$;

revoke all on function public.reserve_project_deletion(uuid) from public, anon;
revoke all on function public.release_project_deletion(uuid) from public, anon;
grant execute on function public.reserve_project_deletion(uuid) to authenticated;
grant execute on function public.release_project_deletion(uuid) to authenticated;

-- Worker claims lock the parent project row in the same transaction as the job.
-- This makes reservation wait for an in-flight claim, then see its active status.
create or replace function public.claim_next_production_job(p_worker_id text)
returns setof public.production_jobs
language plpgsql
security definer
set search_path = public
as $$
declare
  claimed_job public.production_jobs;
begin
  if p_worker_id is null or length(btrim(p_worker_id)) = 0 or length(p_worker_id) > 120 then
    raise exception 'INVALID_WORKER_ID';
  end if;

  update public.production_jobs
     set status = 'failed',
         current_step = 'failed',
         error_code = 'WORKER_LEASE_EXPIRED',
         claimed_by = null,
         claimed_at = null,
         updated_at = now()
   where status = 'preparing'
     and claimed_at < now() - interval '15 minutes'
     and attempts >= 3;

  with candidate as (
    select job.id
      from public.production_jobs job
      join public.projects project on project.id = job.project_id
     where project.deletion_requested = false
       and (
         job.status = 'queued'
         or (job.status = 'preparing'
             and job.claimed_at < now() - interval '15 minutes'
             and job.attempts < 3)
       )
     order by job.created_at asc
     for update of project, job skip locked
     limit 1
  )
  update public.production_jobs as job
     set status = 'preparing',
         current_step = 'preparing',
         progress = greatest(job.progress, 1),
         attempts = job.attempts + 1,
         claimed_by = p_worker_id,
         claimed_at = now(),
         updated_at = now()
    from candidate
   where job.id = candidate.id
  returning job.* into claimed_job;

  if found then
    return next claimed_job;
  end if;
  return;
end;
$$;

revoke all on function public.claim_next_production_job(text) from public, anon, authenticated;
grant execute on function public.claim_next_production_job(text) to service_role;
