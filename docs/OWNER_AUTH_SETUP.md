# Owner-only authentication setup

This branch expects one existing Supabase Auth account for the owner. Public signup is disabled. The web interface asks only for the owner password; the account email stays in server configuration.

## Required API environment variables

- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `DATABASE_URL`: PostgreSQL connection string for the database that contains the Supabase `public.owner_sessions` table. Keep it private.
- `OWNER_EMAIL`: the existing owner's Supabase Auth email.
- `OWNER_PASSWORD_HASH`: Argon2id hash of the same password used for that Supabase account.
- `OWNER_SESSION_SECRET`: private random secret of at least 32 bytes. Rotating it makes existing encrypted database tokens unreadable; users must sign in again.

Generate the hash in a trusted environment after installing project dependencies:

```sh
read -s OWNER_PASSWORD
printf '%s' "$OWNER_PASSWORD" | npm run hash:owner-password
unset OWNER_PASSWORD
```

Copy only the resulting Argon2id hash into the protected server environment variable. Never send the password, hash, database URL, or secret in chat or commit any of them to Git.

## Database migration

Apply these migrations in order to a **non-production test database first**:

1. `supabase/migrations/202612310001_create_owner_sessions.sql`
2. `supabase/migrations/202612310002_add_owner_session_access_token.sql`

The API uses the PostgreSQL `pg` driver and the `DATABASE_URL` connection. The database table stores only a SHA-256 hash of the opaque browser session token. Supabase access and refresh tokens are encrypted by the API before being stored. The browser receives only the opaque token in an HttpOnly, SameSite=Strict cookie (Secure in production).

## Device sessions

- Every successful login creates a separate device session, so phone and computer can remain signed in at the same time.
- Sessions idle-expire after eight hours and have a seven-day absolute lifetime.
- Refresh-token rotation and session checks run while holding a PostgreSQL row lock for that session.
- `GET /api/sessions` lists active sessions for the owner.
- `DELETE /api/sessions/:sessionId` revokes one session. The next request using that device's cookie is rejected.
- `POST /api/sessions/revoke-all` revokes all owner sessions and clears the current cookie.
- `POST /api/auth/logout` revokes only the current device session. It deliberately does not call Supabase global logout, which would affect other devices.
- The signed-in account area includes a device panel that lists active sessions, marks the current device, refreshes the list, and provides individual or all-device sign-out controls.

Device labels are derived coarsely from the user-agent string. A keyed IP fingerprint may be stored for security context; raw IP addresses are not stored in this table.

## Identity compatibility and rollout

The Argon2id-verified password must also authenticate the configured Supabase owner account. This preserves the existing Supabase identity and row-level security while the personal login is introduced; it is not yet a standalone identity provider.

No live database migration, Render environment variable, or deployment is performed by these code commits. Do not deploy until the migrations, database connection, environment variables, and tests have been reviewed and approved.
