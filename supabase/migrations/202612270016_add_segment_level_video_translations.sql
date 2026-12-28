-- Store translations per timed dialogue segment without losing speaker identity.
alter table public.video_translations
  add column if not exists translated_segments jsonb;

alter table public.video_translations
  drop constraint if exists video_translations_completed_segments_check;

-- Keep legacy completed transcript rows readable; the API blocks them from new plans.
alter table public.video_translations
  add constraint video_translations_completed_segments_check
  check (
    status <> 'completed'
    or translated_segments is null
    or case when jsonb_typeof(translated_segments) = 'array'
      then jsonb_array_length(translated_segments) > 0
      else false end
  );
