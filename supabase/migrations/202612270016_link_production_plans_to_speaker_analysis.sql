-- Link each source-free production plan to the exact analysis that grounded it.
-- Keep a snapshot so later speaker review or source cleanup cannot silently change an approved plan.
alter table public.production_plans
  add column if not exists analysis_id uuid references public.video_analyses(id) on delete set null,
  add column if not exists dialogue_segments jsonb not null default '[]'::jsonb,
  add column if not exists speakers jsonb not null default '[]'::jsonb;

alter table public.production_plans
  add constraint production_plans_dialogue_segments_array
    check (jsonb_typeof(dialogue_segments) = 'array'),
  add constraint production_plans_speakers_array
    check (jsonb_typeof(speakers) = 'array');

create index if not exists production_plans_analysis_idx
  on public.production_plans (analysis_id)
  where analysis_id is not null;
