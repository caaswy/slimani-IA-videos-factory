-- Allow an authenticated project owner to list and remove only their own rendered MP4 objects.
-- The API deletes storage objects before deleting the project row; FK cascades then
-- remove source-video metadata, production plans, and production jobs.
drop policy if exists "Owners can list their production outputs" on storage.objects;
create policy "Owners can list their production outputs"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'production-outputs'
    and (storage.foldername(name))[1] = 'outputs'
    and exists (
      select 1
      from public.projects p
      where p.id::text = (storage.foldername(name))[2]
        and p.owner_id = (select auth.uid())
    )
  );

drop policy if exists "Owners can delete their production outputs" on storage.objects;
create policy "Owners can delete their production outputs"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'production-outputs'
    and (storage.foldername(name))[1] = 'outputs'
    and exists (
      select 1
      from public.projects p
      where p.id::text = (storage.foldername(name))[2]
        and p.owner_id = (select auth.uid())
    )
  );
