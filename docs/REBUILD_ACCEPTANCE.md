# Rebuild acceptance gates

A milestone is not complete because a project compiles. It must pass its gate.

## Gate 1 — foundation
- Contract schemas validate valid and invalid payloads.
- State machine rejects illegal transitions.
- Unit tests pass on a clean checkout.
- Health endpoint reports service and dependency status separately.

## Gate 2 — upload and analysis
- Upload works from a mobile browser on a real Android device.
- File type, size, ownership, and upload integrity are checked server-side.
- Interrupted uploads can be retried without creating corrupt projects.
- Analysis uses the source video only as input to understanding.
- Source file is not exposed as a render asset.

## Gate 3 — plan approval and production
- User sees a real analysis and editable production plan.
- No generation begins before explicit approval.
- Every stage persists status, output references, timestamps, and structured errors.
- Retry does not duplicate completed outputs.

## Gate 4 — render integrity
- Renderer accepts only generated scene assets and narration.
- Final MP4 passes ffprobe validation and can be decoded end-to-end.
- Duration, dimensions, frame rate, audio presence, and file size are checked.
- A source-marker test proves original footage/audio was not reused.

## Gate 5 — user journey
- Mobile browser can create, monitor, preview, and download a completed project.
- Download URL is authorized and expires or is access-controlled.
- No automatic publishing is present.
- Empty, failed, cancelled, and retry states have clear UI.

## Gate 6 — platform clients
- Windows client is independently packaged and tested against the versioned API.
- Android PWA install and file selection are tested on physical Android.
- Native APK is considered only if browser/PWA limitations block a required workflow.

## CI requirements
- All unit and integration tests run with deterministic mock providers.
- E2E tests must report a non-zero test count.
- Upload/render integrity tests must execute, not merely compile.
- CI artifacts include test reports and a sample generated MP4.
- A cancelled or skipped job is never reported as a pass.
