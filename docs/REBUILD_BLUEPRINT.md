# Clean rebuild blueprint

## Product goal

Slimani AI Videos Factory is a mobile-first web product backed by cloud processing. A user can upload a source video, receive an analysis of its subject, approve a production plan, generate a new English script and storyboard, create original visual scenes, generate narration, render an MP4, preview it in the web app, and download it. There is no automatic publishing.

The source video is analysis-only input. It must never be passed to the renderer, used as a scene asset, or included in the final timeline. Only newly generated or explicitly licensed assets may enter the render stage.

## Rebuild principles

1. Build a single cloud production API first; keep Android and Windows as independent clients.
2. Make every production stage explicit, persisted, observable, retryable, and idempotent.
3. Use provider adapters so free/local and later paid providers can be swapped without rewriting orchestration.
4. Never claim an AI stage succeeded unless its output exists and passes validation.
5. No secrets in client apps, source control, logs, or job payloads.
6. Test the actual user journey and generated media, not only compilation.
7. Keep the first usable path free-first, while clearly exposing compute/storage constraints.

## Target architecture

- `apps/web`: responsive mobile-first web client, including upload, project status, plan approval, preview, and download.
- `apps/windows`: independent Windows desktop client that consumes the same versioned API.
- `services/api`: authentication boundary, upload sessions, project/job API, validation, and download authorization.
- `services/worker`: asynchronous production orchestration and job recovery.
- `packages/contracts`: versioned request/response schemas and job state machine shared by clients and services.
- `packages/providers`: adapters for video understanding, script generation, image/video generation, TTS, and rendering.
- `infra`: local development and deployment configuration.
- `tests/e2e`: API, browser, worker, media-integrity, and end-to-end acceptance tests.

## Production state machine

`created -> uploaded -> analyzing -> plan_ready -> awaiting_approval -> scripting -> storyboard_ready -> generating_assets -> voiceover_ready -> rendering -> quality_check -> completed`

Every active state can transition to `failed` with a structured error and safe retry metadata. User cancellation is a separate terminal state. Approval is required before expensive generation begins.

## Non-negotiable media-integrity rule

The original upload is stored in a separate source-input area. The renderer receives only a generated-asset manifest and narration/audio tracks. It must not receive the source-video path or source-video bytes. An automated test must place a unique visual/audio marker in a source fixture and prove it is absent from the final output.

## First implementation sequence

1. Contracts and state machine, with unit tests.
2. API health, project creation, upload session, and secure source storage.
3. Worker queue and durable job transitions.
4. Deterministic mock providers for complete offline CI.
5. Browser upload-to-preview E2E using mock providers.
6. Real provider adapters, one at a time, with explicit readiness checks.
7. Cloud deployment, storage lifecycle, authentication, quotas, and monitoring.
8. Windows client against the same API.
9. Android-friendly installable web experience (PWA); native Android only if a proven requirement remains.

## Explicit non-goals for the first milestone

- No Android APK or Windows installer before the API and browser journey are stable.
- No dependency on a paid API key for CI or first-run demo.
- No automatic YouTube/social publishing.
- No promise of cinematic AI motion until a real provider adapter produces and validates it.
