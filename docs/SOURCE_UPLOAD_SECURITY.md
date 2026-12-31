# Source video intake: security boundary

## Current implementation status

The API has Supabase bearer-token authentication for project and source-video metadata operations. It does **not** accept the video bytes through an API multipart-upload route. The intended byte-transfer path is direct upload to the private Supabase Storage `source-videos` bucket using the authenticated user's token and Storage RLS policies.

The API's `POST /api/projects/:projectId/source-video` route registers metadata only; it is not an upload endpoint. Production startup is blocked when Supabase authentication/database configuration is absent. Local JSON project storage and disabled authentication are development-only.

## Implemented safeguards

- The `source-videos` bucket is private and limits objects to 50 MiB with MP4/WebM MIME types.
- Storage insert, read and delete policies require the first path segment to match the authenticated user and the second segment to identify a project owned by that user.
- Source-video metadata is owner-scoped with RLS and is marked `topic-analysis-only`.
- The API validates UUID-shaped references, filename length, MIME type, extension, and declared byte count before registering metadata.
- The API passes the user's access token to Supabase rather than using a service-role key for user-owned project operations.
- Final production outputs use a separate private bucket and owner-scoped policies.
- Authenticated users cannot update worker-owned production-job state after the hardening migration; worker transitions are reserved for the service role.
- Authenticated users may change only the approval status and update timestamp of their own production plans.

## Remaining requirements before public production use

1. Implement and verify the client-side direct-to-Storage upload flow, including progress, cancellation, retries and cleanup of orphaned objects.
2. Verify actual media content with a maintained media probe in a resource-limited analysis worker; MIME and container signatures alone do not prove a file is healthy or safe.
3. Add malware scanning, per-user quotas, rate limits, audit events, retention controls and operational alerts.
4. Run the live two-account integration test against the configured Supabase project after applying every migration. The test must cover project rows, plan approval, worker-owned job state and private source-object access.
5. Confirm storage lifecycle deletion, encryption and backup/restore procedures for the deployed Supabase project.

## Data flow

Browser -> authenticated direct upload -> private source-video bucket -> analysis-only worker

Generated assets + approved narration -> renderer -> separate private final-output bucket

The source-video and final-output namespaces and worker permissions must remain separate. The renderer must accept generated asset references only and must never receive source-video bytes or source-video references.
