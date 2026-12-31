-- Central, revocable owner sessions. Apply only after reviewing the migration in a non-production database.
create table if not exists public.owner_sessions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  session_token_hash bytea not null unique,
  encrypted_refresh_token text,
  device_label text not null default 'Unknown device'
    check (char_length(device_label) between 1 and 120),
  user_agent text not null default ''
    check (char_length(user_agent) <= 512),
  ip_fingerprint text,
  created_at timestamptz not null default now(),
  last_activity_at timestamptz not null default now(),
  idle_expires_at timestamptz not null,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  revoke_reason text,
  constraint owner_sessions_expiry_order
    check (idle_expires_at <= expires_at),
  constraint owner_sessions_revoke_reason_length
    check (revoke_reason is null or char_length(revoke_reason) <= 80)
);

create index if not exists owner_sessions_owner_active_idx
  on public.owner_sessions (owner_id, last_activity_at desc)
  where revoked_at is null;

create index if not exists owner_sessions_expiry_idx
  on public.owner_sessions (expires_at)
  where revoked_at is null;

alter table public.owner_sessions enable row level security;
revoke all on table public.owner_sessions from anon;
revoke all on table public.owner_sessions from authenticated;
grant select, insert, update, delete on table public.owner_sessions to service_role;

comment on table public.owner_sessions is
  'Server-managed owner login sessions. Access is restricted to the trusted API service role; browser clients must never access this table directly.';
comment on column public.owner_sessions.session_token_hash is
  'SHA-256 hash of a high-entropy opaque session token; the raw token is never stored.';
comment on column public.owner_sessions.encrypted_refresh_token is
  'Refresh token encrypted by the API using OWNER_SESSION_SECRET; never store plaintext tokens.';
comment on column public.owner_sessions.ip_fingerprint is
  'Optional keyed fingerprint for audit context; must not contain a raw IP address.';
