-- Additional encrypted access-token state lets the API validate sessions without
-- rotating Supabase refresh tokens on every request.
alter table public.owner_sessions
  add column if not exists encrypted_access_token text,
  add column if not exists access_expires_at timestamptz;

comment on column public.owner_sessions.encrypted_access_token is
  'Supabase access token encrypted by the API; never stored in plaintext.';
comment on column public.owner_sessions.access_expires_at is
  'Expiry time for the encrypted Supabase access token.';
