-- Extend authenticated translation queueing to the supported English <-> Arabic directions.
-- Keep owner checks and require the source analysis language/transcript to match exactly.

alter table public.video_translations
  drop constraint if exists video_translations_source_language_check,
  drop constraint if exists video_translations_target_language_check;

alter table public.video_translations
  add constraint video_translations_source_language_check
    check (source_language in ('ar', 'en')),
  add constraint video_translations_target_language_check
    check (target_language in ('ar', 'en') and target_language <> source_language);

drop policy if exists "Owners can queue translations for completed Arabic analyses"
  on public.video_translations;

create policy "Owners can queue translations for completed supported analyses"
  on public.video_translations for insert to authenticated
  with check (
    (select auth.uid()) = owner_id
    and status = 'queued'
    and translated_text is null
    and translated_segments is null
    and error_code is null
    and (
      (source_language = 'ar' and target_language = 'en')
      or (source_language = 'en' and target_language = 'ar')
    )
    and exists (
      select 1 from public.video_analyses a
      where a.id = video_translations.analysis_id
        and a.project_id = video_translations.project_id
        and a.owner_id = (select auth.uid())
        and a.status = 'completed'
        and a.transcript = video_translations.original_text
        and (
          (video_translations.source_language = 'ar' and a.detected_language like 'ar%')
          or (video_translations.source_language = 'en' and a.detected_language like 'en%')
        )
    )
  );
