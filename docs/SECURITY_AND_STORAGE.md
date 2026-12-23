# Security and storage baseline

## Current exposure warning

The current API has no authentication, authorization, upload endpoint, per-user isolation, rate limiting, or production-grade database. It is for local development and CI only. Do not deploy it to a public host or store real personal videos in it.

## Required before accepting real uploads

1. Authenticate every user and authorize every project/job/object access on the server.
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
