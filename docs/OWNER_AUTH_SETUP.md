# Owner-only authentication setup

This branch expects one existing Supabase Auth account for the owner. Public signup is disabled. The web interface asks only for the owner password; the account email stays in server configuration.

Required API environment variables:
- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `OWNER_EMAIL`: the existing owner's Supabase Auth email.
- `OWNER_PASSWORD_HASH`: Argon2id hash of the same password used by that Supabase account.
- `OWNER_SESSION_SECRET`: private random secret of at least 32 bytes. Rotating it invalidates encrypted browser sessions.

Generate the hash in a trusted environment after installing project dependencies:

```sh
read -s OWNER_PASSWORD
printf '%s' "$OWNER_PASSWORD" | npm run hash:owner-password
unset OWNER_PASSWORD
```

Copy only the resulting Argon2id hash into the protected server environment variable. Never send the password or hash in chat or commit either value to Git.

The API encrypts Supabase access and refresh tokens in an HttpOnly, SameSite=Strict cookie; production cookies are Secure. Sessions idle-expire after eight hours and have a seven-day absolute lifetime. Refresh happens server-side. Sign-out requests global Supabase logout.

The password checked against the Argon2id hash must also authenticate the configured Supabase owner account. This preserves the existing Supabase identity and row-level security while the personal login is introduced; it is not yet a standalone identity provider.

No live environment variables or services are changed by this code commit. Do not deploy until configuration is prepared and reviewed.
