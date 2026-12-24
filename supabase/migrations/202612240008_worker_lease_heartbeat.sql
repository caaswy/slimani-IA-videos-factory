-- Extend a worker's lease while it is actively processing its own job.
create or replace function public.heartbeat_production_job(
  p_job_id uuid,
  p_worker_id text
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

  return query
    update public.production_jobs as job
       set claimed_at = now(),
           updated_at = now()
     where job.id = p_job_id
       and job.status = 'preparing'
       and job.claimed_by = p_worker_id
       and job.source_video_used = false
    returning job.*;
end;
$$;

revoke all on function public.heartbeat_production_job(uuid, text) from public, anon, authenticated;
grant execute on function public.heartbeat_production_job(uuid, text) to service_role;
