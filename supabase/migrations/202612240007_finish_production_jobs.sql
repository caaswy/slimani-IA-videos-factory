-- Finalize a claimed production job without allowing a worker to update another owner's job.
create or replace function public.finish_production_job(
  p_job_id uuid,
  p_worker_id text,
  p_status text,
  p_error_code text default null,
  p_output_storage_path text default null
)
returns setof public.production_jobs
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_worker_id is null or length(trim(p_worker_id)) = 0 or length(p_worker_id) > 120 then
    raise exception 'INVALID_WORKER_ID';
  end if;
  if p_status not in ('completed', 'failed') then
    raise exception 'INVALID_TERMINAL_STATUS';
  end if;
  if p_status = 'completed' and (p_output_storage_path is null or length(trim(p_output_storage_path)) = 0) then
    raise exception 'OUTPUT_STORAGE_PATH_REQUIRED';
  end if;
  if p_status = 'failed' and (p_error_code is null or p_error_code !~ '^[A-Z0-9_]{1,80}$') then
    raise exception 'INVALID_ERROR_CODE';
  end if;

  return query
  update public.production_jobs
  set status = p_status,
      current_step = case when p_status = 'completed' then 'complete' else 'failed' end,
      progress = case when p_status = 'completed' then 100 else progress end,
      output_storage_path = case when p_status = 'completed' then p_output_storage_path else null end,
      error_code = case when p_status = 'failed' then p_error_code else null end,
      completed_at = now(),
      claimed_by = null,
      claimed_at = null,
      updated_at = now()
  where id = p_job_id
    and claimed_by = p_worker_id
    and status = 'preparing'
    and source_video_used = false
  returning *;
end;
$$;

revoke all on function public.finish_production_job(uuid, text, text, text, text) from public, anon, authenticated;
grant execute on function public.finish_production_job(uuid, text, text, text, text) to service_role;
