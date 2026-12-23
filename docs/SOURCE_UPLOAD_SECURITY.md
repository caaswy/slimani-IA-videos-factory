# Source video intake: security boundary

## Status

This commit adds a tested upload-policy module and a local private-storage adapter. It does **not** expose an HTTP upload route and does not make the API safe for public deployment. The API currently has no user authentication or project ownership checks.

## Current safeguards in the foundation

- Accept only MP4 (ftyp container signature) and WebM (EBML signature).
- Reject empty, unsupported, MIME-mismatched, and over-500-MiB files.
- Generate opaque UUID storage keys; never use a client filename as a path.
- Calculate SHA-256 and retain the detected MIME type and byte count.
- Store source inputs under a dedicated source-inputs/ namespace with restrictive local permissions.
- Create files exclusively (wx) to prevent accidental overwrite.
- Mark source inputs as topic-analysis-only in metadata.

## Required before enabling upload over HTTP

1. Add authentication and authorization, including project ownership checks, before accepting bytes.
2. Use streaming multipart parsing with byte limits, request timeouts, abort handling, and bounded concurrent uploads. Do not buffer a 500-MiB file in RAM.
3. Validate the actual container with a maintained media probe in a resource-limited worker; a short signature check is only an initial filter, not proof that the video is healthy or safe.
4. Store originals in a private object-storage bucket with encryption, lifecycle deletion, and no public URLs.
5. Persist upload metadata transactionally and make retries idempotent.
6. Pass only an analysis-scoped source reference to the topic-analysis worker.
7. Make the renderer accept generated asset references only. Its interface must not accept source-video references or source bytes.
8. Add malware scanning, quota/rate limits, audit events, retention controls, and tests for unauthorized access and cross-project isolation.

## Data flow

Browser -> authenticated upload gateway -> private source-input storage -> analysis worker

Generated assets + approved narration -> renderer -> private final-output storage

The two storage namespaces and worker permissions must remain separate. No source input may be copied into the renderer workspace.
