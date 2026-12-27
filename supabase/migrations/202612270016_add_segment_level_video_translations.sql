-- Store translations per timed dialogue segment without losing speaker identity.
alter table public.video_translations
  add column if not exists translated_segments jsonb;

alter table public.video_translations
  drop constraint if exists video_translations_completed_segments_check;

alter table public.video_translations
  add constraint video_translations_completed_segments_check
  check (
    status <> 'completed'
    or (jsonb_typeof(translated_segments) = 'array'
        and jsonb_array_length(translated_segments) > 0)
  );
