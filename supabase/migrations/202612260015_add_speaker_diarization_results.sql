-- Preserve timestamped speech and speaker diarization separately from the flattened transcript.
alter table public.video_analyses
  add column if not exists dialogue_segments jsonb not null default '[]'::jsonb,
  add column if not exists speakers jsonb not null default '[]'::jsonb,
  add column if not exists diarization_status text not null default 'pending'
    check (diarization_status in ('pending','available','needs_setup','failed'));

alter table public.video_analyses
  add constraint video_analyses_dialogue_segments_array
    check (jsonb_typeof(dialogue_segments) = 'array'),
  add constraint video_analyses_speakers_array
    check (jsonb_typeof(speakers) = 'array');
