# Security and storage baseline

## Current implementation and exposure warning

The current branch includes:
- Supabase Auth signup/sign-in adapter and server-side bearer-token validation.
- Supabase Postgres project adapter that forwards the authenticated user's access token.
- Owner-scoped Row Level Security policies for project records.
- Production startup blocked when Supabase URL/key configuration is missing.
- Local JSON fallback available only outside production.

These are foundational controls, not a completed security review. The configured Supabase project and migration have not yet been independently exercised through real API requests using two separate accounts. Do not accept real personal videos or onboard real users.

A temporary staging deployment may be used only for tightly limited smoke testing (health endpoint and controlled test accounts). It must not be treated as production-ready.

## Required before public production use or real uploads

1. Verify Supabase Auth settings and migration against the live project.
2. Test two real accounts and verify every project/job/object access is owner-scoped in both the API and database. Include attempts to read or modify another user's project.
3. Add and verify distributed or hosting-edge rate limits for signup, login, project creation and other costly endpoints. In-process limits alone are insufficient for multi-instance deployment.
4. Use short-lived upload credentials or a controlled streaming upload endpoint with strict byte limits.
5. Validate file signatures (not only filename or browser MIME), duration, codec and media container using a maintained media inspection tool.
6. Generate server-side object names; never trust user-supplied paths.
7. Store original uploads in a private source-input bucket/prefix, separate from generated assets and outputs.
8. Encrypt data in transit and at rest; keep credentials in the hosting platform's secret manager.
9. Enforce per-user storage/compute quotas and upload timeouts.
10. Record checksums, ownership, size, media metadata, lifecycle timestamps and deletion state.
11. Make deletion propagate to source, generated assets, rendered output, temporary files and backups according to a documented retention policy.
12. Keep audit events free of raw video, tokens, signed URLs and other secrets.
13. Add monitoring, alerting, backup/recovery checks and a documented incident response procedure.

## Source-video isolation invariant

The source upload is analysis-only. The analysis worker may read it, but the rendering worker must not be given its object key, filesystem path or bytes. It may receive only a validated manifest of newly generated/approved assets and narration/audio tracks. Enforce this with separate worker credentials and automated tests—not merely a comment or UI restriction.

## Persistence and job execution

The JSON file store is a local bootstrap only. Before multi-user or multi-instance production deployment, use a transactional database and a durable queue with idempotency keys, bounded retries, dead-letter handling, lease/heartbeat recovery and explicit cancellation semantics. A worker must be safe to restart without duplicating paid provider calls or corrupting job state.

## Release gate

Public production use is blocked until authorization isolation, rate limiting, secure upload validation, private object storage, source/render isolation, quotas, deletion, operational monitoring and end-to-end tests are implemented and reviewed.
