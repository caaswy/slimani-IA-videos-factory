-- Store the recovered, extensible production form without changing existing projects.
alter table public.projects
  add column if not exists production_config jsonb not null default '{}'::jsonb;

comment on column public.projects.production_config is
  'Project inputs: topic, TXT source text and dialect, source/output languages, category, aspect ratio, visual style and production instructions. Subtitles and auto-publishing remain disabled.';
