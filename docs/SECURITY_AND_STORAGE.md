# Security and storage baseline

## Current exposure warning

The project API now has a Supabase Auth validation adapter, a Supabase Postgres project adapter, and owner-based RLS migration. The local JSON fallback remains available only outside production. Production startup fails closed when Supabase configuration is missing. However, no real Supabase project has been configured or tested, and the app is not yet safe for public production use. Do not accept real personal videos until the release gates below are satisfied.

## Required before accepting real uploads

1. Configure Supabase Auth and apply the RLS migration; test two real accounts and verify every project/job/object access is owner-scoped on the server and in the database.
2. Use short-lived upload credentials or a controlled streaming upload endpoint with strict byte limits.
3. Validate file signatures (not only filename or browser MIME), duration, codec, and media container using a maintained media inspection tool.
4. Generate server-side object names; never trust user-supplied paths.
5. Store original uploads in a private source-input bucket/prefix, separate from generated assets and outputs.
6. Encrypt data in transit and at rest; keep credentials in the hosting platform's secret manager.
7. Enforce per-user storage/compute quotas, request rate limits, and upload timeouts.
8. Record checksums, ownership, size, media metadata, lifecycle timestamps, and deletion state.
9. Make deletion propagate to source, generated assets, rendered output, temporary files, and backups according to a documented retention policy.
10. Keep audit events free of raw video, tokens, signed URLs, and other secrets.

## Source-video isolation invariant

The source upload is analysis-only. The analysis worker may read it, but the rendering worker must not be given its object key, filesystem path, or bytes. It may receive only a validated manifest of newly generated/approved assets and narration/audio tracks. Enforce this with separate worker credentials and automated tests—not merely a comment or UI restriction.

## Persistence and job execution

The JSON file store is a local bootstrap only. Before multi-user or multi-instance deployment, replace it with a transactional database. Use a durable queue with idempotency keys, bounded retries, dead-letter handling, lease/heartbeat recovery, and explicit cancellation semantics. A worker must be safe to restart without duplicating paid provider calls or corrupting job state.

## Release gate

A public deployment is blocked until authentication, authorization, upload validation, private object storage, source/render isolation, quotas, deletion, and end-to-end tests are implemented and reviewed.
