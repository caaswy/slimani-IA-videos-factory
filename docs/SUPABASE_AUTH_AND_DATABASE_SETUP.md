# Supabase setup: authentication and private projects

This stage uses Supabase Auth for identity and Supabase Postgres for project records. The API validates each access token with Supabase Auth's `/auth/v1/user` endpoint, then forwards that same user's token to PostgREST. The database applies Row Level Security (RLS); the API does not use a service-role key and does not trust an owner ID supplied by the browser.

## 1. Create the free Supabase project

1. Create a Supabase account and a project at https://supabase.com/dashboard.
2. Choose a strong database password and keep it private.
3. In Project Settings / API, copy the Project URL and the publishable key (or legacy anon key).
4. Do not copy or use the `service_role` or secret key in this application.

Free-tier projects are suitable for initial testing, not a production availability guarantee. They have limited database/storage/egress quotas and may pause after inactivity. Review current plan limits before accepting real user data.

## 2. Create the projects table

Open the Supabase SQL Editor and run the complete migration:

`supabase/migrations/202612230001_create_projects.sql`

It creates the projects table, owner index, update timestamp trigger, and RLS policies. Each row references `auth.users`; authenticated users can only select, insert, update, or delete rows whose `owner_id` equals `auth.uid()`.

Do not disable RLS. Do not add policies that allow anonymous access.

## 3. Configure email authentication

In Authentication settings:
- Enable Email provider.
- Choose whether email confirmation is required.
- Configure the allowed site URL and email templates for the eventual hosted domain.
- Keep the provider's abuse/rate limits enabled.

The current browser flow supports email/password sign-up and sign-in. If confirmation is enabled, a new account must confirm its email before it can sign in.

## 4. Configure the API environment

Set these environment variables in the API host's secret/configuration panel:

- `SUPABASE_URL`: the project URL.
- `SUPABASE_ANON_KEY`: the publishable/anon key.

The names are retained for compatibility with both current publishable keys and legacy anon keys. Both values must be set together. In `NODE_ENV=production`, the API refuses to start if either is missing.

Never set a service-role key in this project. The user's access token is used for database requests so RLS remains active.

For local development, copy `.env.example` to `.env` and set your own values. Do not commit `.env`.

## 5. Current security behavior and limitations

- The API validates the bearer token with Supabase Auth on each protected request.
- Project owner IDs come from the validated Supabase user, never from request JSON.
- PostgREST receives the user's JWT, and RLS enforces row ownership.
- The web page keeps the access token in memory only; refreshing the page signs the user out. This avoids persistent browser token storage in this early build but means users must sign in again after refresh.
- Email/password sign-up and sign-in are implemented. Password reset, MFA enrollment, OAuth, account deletion, and persistent secure sessions are not implemented.
- No production hosting, real Supabase project, migration execution, or end-to-end account test has been performed by CI.
- The existing JSON job store is still a local single-process development adapter. It is not yet migrated to Postgres and must not be used as a production distributed queue.
- Video upload, object storage, AI analysis, rendering, and download remain unimplemented.

## Release gate

Do not accept real video uploads or expose the service publicly until the migration is applied to a real project, deployment secrets are configured, HTTPS and host-level rate limiting are enabled, account/project isolation is tested against two real users, and the remaining upload/storage/worker security controls are complete.
