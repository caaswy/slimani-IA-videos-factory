-- Worker-owned progress updates. The worker can only update a job it currently holds.
create or replace function public.update_production_job_progress(
  p_job_id uuid,
  p_worker_id text,
  p_current_step text,
  p_progress integer
)
returns setof public.production_jobs
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_worker_id is null or p_worker_id !~ '^[a-zA-Z0-9._:-]{1,120}$' then
    raise exception 'INVALID_WORKER_ID' using errcode = '22023';
  end if;

  if p_current_step not in ('preparing', 'generating_visuals', 'generating_audio', 'rendering') then
    raise exception 'INVALID_PRODUCTION_STEP' using errcode = '22023';
  end if;

  if p_progress is null or p_progress < 1 or p_progress > 99 then
    raise exception 'INVALID_PRODUCTION_PROGRESS' using errcode = '22023';
  end if;

  return query
    update public.production_jobs as job
       set current_step = p_current_step,
           progress = greatest(job.progress, p_progress),
           updated_at = now()
     where job.id = p_job_id
       and job.status = 'preparing'
       and job.claimed_by = p_worker_id
       and job.source_video_used = false
    returning job.*;
end;
$$;

revoke all on function public.update_production_job_progress(uuid, text, text, integer) from public, anon, authenticated;
grant execute on function public.update_production_job_progress(uuid, text, text, integer) to service_role;
