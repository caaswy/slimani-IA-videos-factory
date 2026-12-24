-- Private source-video uploads. Source footage is retained only as analysis input.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('source-videos', 'source-videos', false, 52428800, array['video/mp4','video/webm'])
on conflict (id) do update
set public = false, file_size_limit = 52428800,
    allowed_mime_types = array['video/mp4','video/webm'];

create table if not exists public.source_videos (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  storage_path text not null unique,
  file_name text not null check (char_length(file_name) between 1 and 180),
  mime_type text not null check (mime_type in ('video/mp4','video/webm')),
  size_bytes bigint not null check (size_bytes between 1 and 52428800),
  purpose text not null default 'topic-analysis-only' check (purpose = 'topic-analysis-only'),
  created_at timestamptz not null default now()
);

create index if not exists source_videos_owner_project_idx
  on public.source_videos (owner_id, project_id, created_at desc);

alter table public.source_videos enable row level security;
revoke all on table public.source_videos from anon;
revoke all on table public.source_videos from authenticated;
grant select, insert, delete on table public.source_videos to authenticated;

drop policy if exists "Owners can read their source videos" on public.source_videos;
create policy "Owners can read their source videos"
  on public.source_videos for select to authenticated
  using ((select auth.uid()) = owner_id);

drop policy if exists "Owners can register source videos for their projects" on public.source_videos;
create policy "Owners can register source videos for their projects"
  on public.source_videos for insert to authenticated
  with check (
    (select auth.uid()) = owner_id
    and exists (
      select 1 from public.projects p
      where p.id = project_id and p.owner_id = (select auth.uid())
    )
    and storage_path like (owner_id::text || '/' || project_id::text || '/%')
  );

drop policy if exists "Owners can delete their source video records" on public.source_videos;
create policy "Owners can delete their source video records"
  on public.source_videos for delete to authenticated
  using ((select auth.uid()) = owner_id);

drop policy if exists "Owners can upload source videos to their projects" on storage.objects;
create policy "Owners can upload source videos to their projects"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'source-videos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and exists (
      select 1 from public.projects p
      where p.id::text = (storage.foldername(name))[2]
        and p.owner_id = (select auth.uid())
    )
  );

drop policy if exists "Owners can read source videos in their projects" on storage.objects;
create policy "Owners can read source videos in their projects"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'source-videos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and exists (
      select 1 from public.projects p
      where p.id::text = (storage.foldername(name))[2]
        and p.owner_id = (select auth.uid())
    )
  );

drop policy if exists "Owners can delete source videos in their projects" on storage.objects;
create policy "Owners can delete source videos in their projects"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'source-videos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and exists (
      select 1 from public.projects p
      where p.id::text = (storage.foldername(name))[2]
        and p.owner_id = (select auth.uid())
    )
  );
