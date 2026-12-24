-- Private bucket for final MP4 files produced by the worker.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'production-outputs',
  'production-outputs',
  false,
  524288000,
  array['video/mp4']::text[]
)
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;
