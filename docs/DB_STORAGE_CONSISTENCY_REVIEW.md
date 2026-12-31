# Storage and Database Consistency Review

**Scope:** Static review of the development branch source and migrations. No live Supabase query, upload, deletion, backup, or restore was performed.

## Verified design facts

- The source-video bucket is intended to be private, with a 50 MiB object limit.
- The source-video metadata table stores owner, project, object path, file name, MIME type, size, and an analysis-only purpose.
- API and database access use the authenticated owner's JWT for owner-scoped operations; the worker uses a service-role credential server-side.
- Final MP4 files use a separate private `production-outputs` bucket, with a 500 MiB object limit.
- Output paths are deterministic: `outputs/{project UUID}/{job UUID}.mp4`.
- Project deletion reserves the project row, rejects active work, lists objects in both buckets, deletes objects before deleting the project record, and retains the reservation if cleanup fails.
- Existing tests cover source-video metadata validation, MOV/3GP metadata registration, storage-first deletion, and keeping the metadata row when source object deletion fails.

## Finding 1 — Source-video format contract mismatch

The upload API and metadata validation accept MP4, WebM, MOV (`video/quicktime`), and 3GP (`video/3gpp`). The original bucket migration and original metadata check constraint allowed only MP4 and WebM. Therefore MOV/3GP could pass application validation but be rejected by Storage or PostgreSQL.

**Branch correction:** migration `202612310004_align_source_video_storage_formats.sql` updates the private bucket allow-list and the metadata MIME constraint to the four formats accepted by the API, retaining the 50 MiB limit. This is a migration file only; it has not been applied to any database.

## Finding 2 — Upload metadata is not proof of object integrity

The current flow obtains a signed upload URL, the browser uploads directly to Storage, then the API registers metadata. The registration endpoint validates the supplied path, extension, MIME label, and declared size, but the static code path does not independently read the uploaded object's actual size/content type or checksum before recording it.

**Required hardening before production:** after upload, verify the object exists in the expected private bucket and exact owner/project path; compare Storage-reported size and content type against policy; where practical, calculate/verify a content hash. Only then create the database metadata row. If registration fails after object upload, provide a safe cleanup/retry path and record orphan candidates.

## Finding 3 — Database and Storage are not one transaction

PostgreSQL metadata and Storage object operations are separate service calls. The project deletion implementation correctly removes objects before deleting the project row and preserves the deletion reservation on partial failure, but this means manual or automated retry/reconciliation is needed after partial cleanup. Source-video deletion can also remove the object and then fail to delete its metadata row.

**Required hardening:** add a reconciliation report that compares source-video metadata paths with source bucket objects and completed-job output paths with output bucket objects. Classify (a) metadata with missing object, (b) object without metadata, (c) completed job with missing output, and (d) unreferenced output. Make the first version read-only. Any cleanup must require owner approval and a fresh recheck.

## Finding 4 — Output completion must be verified end-to-end

The worker uploads the MP4 to the private output bucket and the job completion flow records its path. The application exposes a signed link only for completed jobs with the expected deterministic path. A successful upload alone does not prove that the database completion record and object remain consistent.

**Required checks:** verify object existence, size, MIME type, MP4 signature, and expected path before marking a job complete; then periodically reconcile completed job rows against Storage. Never expose a public bucket or a permanent public URL.

## Backup/recovery consistency requirements

A recoverable set must include PostgreSQL data and schema plus both Storage buckets' object bytes and metadata. Capture a manifest with bucket, object path, size, content type, checksum, capture time, migration version, and application commit. A database-only dump is insufficient. Restore database and objects to isolated staging, compare manifests, test signed access, and invalidate all restored owner sessions.

## Staging verification plan — not executed

1. Create a separate staging Supabase project and isolated Storage buckets; confirm plan, region, quotas, and any cost first.
2. Apply migrations in order to staging only, including the new source format alignment migration.
3. Verify bucket privacy, 50 MiB source limit, 500 MiB output limit, and the four accepted source MIME types.
4. Test one valid upload per supported format and reject unsupported MIME, path traversal, wrong owner/project path, empty file, and over-limit file.
5. Verify metadata registration only after object existence and actual object metadata checks are implemented.
6. Test source and output listing, signed downloads, individual deletion, project deletion, and retry after simulated partial Storage/DB failures.
7. Compare DB-to-Storage manifests, including orphan and missing-object cases.
8. Restore a database backup and both buckets into a second isolated staging target; compare checksums and core records.
9. Confirm restored sessions cannot authenticate and require a fresh owner login.
10. Record measured recovery time and data-loss window before adopting RPO/RTO targets.

## Current boundary

No staging project was created, no live migration was applied, no Storage object was uploaded or deleted, no scheduled backup was enabled, and no restore drill was performed. The findings are based on repository code and migration review only.
