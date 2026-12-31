# Slimani AI Videos Factory

A mobile-first, cloud-based AI video production platform. The Android experience is intended to be delivered through a web app/PWA; a separate Windows client is planned to use the same API.

## Product rules

- The uploaded source video is for topic understanding only.
- The final video must use newly generated scenes/assets, not clips from the source upload.
- English narration is the initial output language.
- Users will be able to preview and download completed MP4 files.
- Nothing is automatically published to YouTube or other platforms.
- Production must require explicit user approval before expensive generation stages.
- Paid services and infrastructure must not be provisioned or used without the owner's explicit cost approval.

## Current implementation status

This repository is being rebuilt on the `rebuild/phase-1-foundation-home-2026-12-31` branch. It is an early engineering foundation, **not a usable AI video factory yet**.

Implemented in the current branch:
- Production state-machine contracts and validation.
- Node.js API health and project create/list endpoints.
- Supabase Auth signup/sign-in and bearer-token validation adapters.
- Supabase Postgres project adapter using the authenticated user's token.
- Owner-scoped Row Level Security migration for project records.
- Local JSON persistence only for development when Supabase is not configured.
- Automated contract and API smoke tests in GitHub Actions.

Not implemented or not verified:
- Real two-account authorization/RLS isolation tests against the configured Supabase project.
- Production-grade rate limiting, abuse controls, monitoring and operational alerting.
- Secure video upload endpoint, private object storage and deletion lifecycle.
- Deployed durable background worker/queue and job recovery. Worker source code exists in the repository, but no Render background-worker service is currently configured by this repository's deployment files.
- AI provider orchestration, script/storyboard generation, generated visual assets, voiceover, rendering and media quality checks.
- Complete browser production UI, preview/download flow and Windows client.
- End-to-end testing on a physical Android device.

**Deployment and cost warning:** The repository's `render.yaml` worker Blueprint has been removed. Do not assume that a background worker is deployed or provisioned. Worker source code in the repository is not a running service. Any future worker or other paid infrastructure must be reviewed for its actual plan and estimated cost, then explicitly approved by the owner before creation, configuration, or deployment. Existing Render services are managed separately and are not removed by deleting a repository Blueprint.

Do not use this service for real users or upload personal videos. Any temporary staging deployment is only for a limited health/authentication smoke test and is not approval for production use. Do not expose real user data until the security release gates in [Security and storage baseline](docs/SECURITY_AND_STORAGE.md) are completed.

## Requirements

- Node.js 20 or newer
- npm

## Run locally

```bash
npm run check
npm start
```

The API listens on port `8080` by default.

Health check:

```bash
curl http://localhost:8080/api/health
```

## Configuration

Set `SUPABASE_URL` and `SUPABASE_ANON_KEY` together to enable Supabase authentication and project storage. The publishable/anon key is intended for client-side use; never use a Supabase `service_role` or secret key in this API configuration.

Production startup refuses to run unless both Supabase settings are configured. The local JSON fallback is for development only.

## Architecture and acceptance criteria

- [Rebuild blueprint](docs/REBUILD_BLUEPRINT.md)
- [Acceptance checklist](docs/REBUILD_ACCEPTANCE.md)
- [Security and storage baseline](docs/SECURITY_AND_STORAGE.md)
- [Supabase authentication and database setup](docs/SUPABASE_AUTH_AND_DATABASE_SETUP.md)

## Development policy

Use deterministic mock providers for CI. Add real providers behind adapters, with readiness checks and explicit error handling. A production stage must not be marked successful unless its output exists and passes validation. The renderer must receive only generated assets and narration—not the original source-video path or bytes.
