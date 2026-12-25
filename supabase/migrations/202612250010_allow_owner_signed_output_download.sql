-- Allow project owners to create signed download links for their completed MP4 only.
drop policy if exists "Owners can read their completed production outputs" on storage.objects;
create policy "Owners can read their completed production outputs"
on storage.objects for select
to authenticated
using (
  bucket_id = 'production-outputs'
  and exists (
    select 1
    from public.production_jobs job
    where job.owner_id = (select auth.uid())
      and job.status = 'completed'
      and job.source_video_used = false
      and job.output_storage_path = storage.objects.name
  )
);
