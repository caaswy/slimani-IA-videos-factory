-- Align the private source-video bucket and metadata constraint with the
-- formats accepted by the owner upload API (MP4, WebM, MOV, and 3GP).
update storage.buckets
   set public = false,
       file_size_limit = 52428800,
       allowed_mime_types = array[
         'video/mp4',
         'video/webm',
         'video/quicktime',
         'video/3gpp'
       ]::text[]
 where id = 'source-videos';

alter table public.source_videos
  drop constraint if exists source_videos_mime_type_check;

alter table public.source_videos
  add constraint source_videos_mime_type_check
  check (mime_type in ('video/mp4', 'video/webm', 'video/quicktime', 'video/3gpp'));

alter table public.source_videos
  drop constraint if exists source_videos_size_bytes_check;

alter table public.source_videos
  add constraint source_videos_size_bytes_check
  check (size_bytes between 1 and 52428800);
