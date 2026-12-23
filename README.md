# Slimani AI Videos Factory

A mobile-first, cloud-based AI video production platform. The Android experience is delivered through the web app/PWA; a separate Windows client will use the same API.

## Product rules

- The uploaded source video is used only to understand the topic.
- The final video must use newly generated scenes/assets, not clips from the source upload.
- English narration is the initial output language.
- Users can preview and download completed MP4 files.
- Nothing is automatically published to YouTube or other platforms.
- Production requires explicit user approval before expensive generation stages.

## Current implementation status

This repository is being rebuilt on the `rebuild/clean-foundation` branch. The current code is an early engineering foundation, **not a usable AI video factory yet**.

Implemented:
- Production state-machine contracts and validation.
- Initial Node.js API health and project create/list endpoints.
- Basic JSON-file persistence for local development.
- Automated contract and API smoke tests in GitHub Actions.

Not implemented yet:
- User authentication and authorization.
- Secure video upload and object storage.
- Background worker/queue and job recovery.
- Real or mock AI provider orchestration.
- Script/storyboard generation, generated visual assets, voiceover, rendering and media quality checks.
- Browser production UI, preview/download flow and Windows client.
- Cloud deployment and operational monitoring.

Do not expose the current API publicly yet. Production startup now fails closed unless Supabase is configured, but live deployment, migration execution, HTTPS hosting, host-level rate limiting and real two-account isolation tests are still release blockers.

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

Create a project:

```bash
curl -X POST http://localhost:8080/api/projects \
  -H "content-type: application/json" \
  -d '{"title":"A new story","durationSeconds":60}'
```

List projects:

```bash
curl http://localhost:8080/api/projects
```

## Configuration

Copy `.env.example` to `.env` for local reference. The current API reads `PORT` and `DATA_DIR` from the process environment. No AI provider credentials are required at this stage. Never commit real secrets.

## Architecture and acceptance criteria

- [Rebuild blueprint](docs/REBUILD_BLUEPRINT.md)
- [Acceptance checklist](docs/REBUILD_ACCEPTANCE.md)
- [Security and storage baseline](docs/SECURITY_AND_STORAGE.md)\n- [Supabase authentication and database setup](docs/SUPABASE_AUTH_AND_DATABASE_SETUP.md)

## Development policy

Use deterministic mock providers for CI. Add real providers behind adapters, with readiness checks and explicit error handling. A production stage must not be marked successful unless its output exists and passes validation. The renderer must receive only generated assets and narration—not the original source-video path or bytes.
