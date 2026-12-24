-- Expand private source-video uploads to common mobile video formats.
update storage.buckets
set allowed_mime_types = array['video/mp4','video/webm','video/quicktime','video/3gpp']
where id = 'source-videos';

alter table public.source_videos
  drop constraint if exists source_videos_mime_type_check;

alter table public.source_videos
  add constraint source_videos_mime_type_check
  check (mime_type in ('video/mp4','video/webm','video/quicktime','video/3gpp'));
