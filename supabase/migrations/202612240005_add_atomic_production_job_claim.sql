-- Add an atomic, lease-based claim operation for the future cloud worker.
-- A claim is performed in one database transaction so two workers cannot take
-- the same queued job. Expired claims can be retried up to three attempts.
alter table public.production_jobs
  add column if not exists attempts integer not null default 0
    check (attempts between 0 and 3),
  add column if not exists claimed_by text,
  add column if not exists claimed_at timestamptz;

alter table public.production_jobs
  drop constraint if exists production_jobs_current_step_check;

alter table public.production_jobs
  add constraint production_jobs_current_step_check
  check (current_step in ('queued','preparing','visuals','audio','render','complete','failed'));

create index if not exists production_jobs_claim_queue_idx
  on public.production_jobs (status, created_at)
  where status in ('queued','preparing');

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

  -- A worker that disappeared must not leave a job locked forever.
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
    select id
      from public.production_jobs
     where status = 'queued'
        or (status = 'preparing'
            and claimed_at < now() - interval '15 minutes'
            and attempts < 3)
     order by created_at asc
     for update skip locked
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

revoke all on function public.claim_next_production_job(text) from public;
revoke all on function public.claim_next_production_job(text) from anon;
revoke all on function public.claim_next_production_job(text) from authenticated;
grant execute on function public.claim_next_production_job(text) to service_role;
