# Storage Integrity & Reconciliation

## Purpose and safety boundary

This module compares PostgreSQL metadata with the two private Supabase Storage buckets and emits an inventory report. It is **read-only by design**: it contains no Storage delete, database insert/update/delete, repair, or cleanup operation. A scan must never be interpreted as permission to remove an object.

The scanner is adapter-driven. The API now includes an owner-scoped Supabase adapter and a protected `GET /api/admin/storage-integrity` endpoint. It uses the authenticated owner's access token and public anon key for PostgREST reads and recursive Storage listings; it does not use the service-role key. Its adapters must use authenticated, least-privilege read-only access and return pages for:
- `source_videos` metadata (including `id`, `owner_id`, `project_id`, `storage_path`, `mime_type`, `size_bytes`);
- `production_jobs` (including `id`, `project_id`, `status`, `output_storage_path`);
- Storage object listings from `source-videos` and `production-outputs`, including an adapter-resolved **full bucket-relative path** (`path`), and, when available, trusted size/content-type metadata. The adapter is responsible for recursively traversing Storage folders and must not synthesize a path from an ambiguous leaf name.

Do not pass a service-role key to a browser or expose it in reports. If the current owner's JWT cannot list all required records and objects under RLS, run the scanner only in a protected server/worker environment with a dedicated read-only credential. Never broaden access by changing live RLS policies as part of this feature.

## Findings

- `source_metadata_object_missing`: a valid source metadata path has no listed object.
- `source_object_orphan`: a valid source object has no metadata row.
- `completed_job_output_missing`: a completed job's expected output object is absent.
- `completed_job_output_path_missing`: completed job has no output path recorded.
- `output_object_unreferenced`: output object is not referenced by a completed job.
- `source_size_mismatch` / `source_content_type_mismatch`: trusted Storage metadata differs from the database metadata.
- malformed/foreign path and duplicate metadata findings are reported separately.

A scan is `complete: false` if any data source errors, returns an invalid page, or reaches the configured pagination ceiling without a short final page. Incomplete reports must not be used to infer that an object is orphaned or missing.

## Path rules

Source objects must match `{owner UUID}/{project UUID}/{file UUID}.{mp4|webm|mov|3gp}`. Output objects must match `outputs/{project UUID}/{job UUID}.mp4`. The scanner reports paths outside these forms; it does not normalize or follow them.

## Staging runbook (not executed)

1. Obtain explicit approval for a separate staging project and confirm any quota or cost implications.
2. Create isolated staging buckets and apply the branch migrations to staging only.
3. Seed known-good source metadata/objects and completed-job/output pairs.
4. Seed controlled test cases: missing source object, orphan source object, missing completed output, unreferenced output, MIME/size mismatch, duplicate metadata, and malformed path.
5. Run the scanner with bounded page size and page ceiling; verify complete pagination and all expected classifications.
6. Simulate Storage and database read failures and pagination ceiling exhaustion; verify the report is incomplete and no absence/orphan conclusion is emitted.
7. Verify credentials are server-only and least-privilege; confirm no write/delete request is issued.
8. Preserve the report, scan timestamp, app commit, migration version, and staging dataset manifest.

## Current implementation boundary

The scanner core, owner-scoped Supabase read adapter, protected API endpoint, and mock tests are repository code only. No owner-facing report UI, live database scan, staging project, new migration, scheduled scan, or cleanup/repair workflow has been executed or enabled. Storage list permissions and the exact deployed schema must be verified in staging first. No live data is changed.


## Owner-facing report UI

The authenticated owner workspace includes a **Storage Integrity** panel with a manual
"Run Storage Integrity Scan" action. It calls the protected read-only API endpoint and
renders the scan timestamp, complete/incomplete state, record/object counts, and
findings grouped by source videos, generated outputs, production jobs, and paths or
metadata. Values are inserted as text (not HTML); the UI caps rendered findings at
250 to keep mobile rendering responsive.

An incomplete scan is explicitly marked as inconclusive. The UI warns that missing or
orphan findings must not be acted on until a complete scan succeeds. There are no
cleanup, repair, delete, or write controls in this panel. The panel is hidden with the
workspace until the owner signs in; the API independently enforces owner authentication.

This is repository UI only. It has not been deployed or run against a live database.


## Isolated Supabase staging execution

A manually triggered GitHub Actions workflow, `.github/workflows/storage-integrity-staging.yml`,
runs the real adapter against a **separate Supabase staging project**. It is not part
of normal CI and cannot select the production URL through its inputs. The runner
requires these GitHub Actions secrets:

- `SUPABASE_STAGING_URL`
- `SUPABASE_STAGING_ANON_KEY`
- `SUPABASE_STAGING_OWNER_EMAIL`
- `SUPABASE_STAGING_OWNER_PASSWORD`
- `SUPABASE_STAGING_OWNER_ID`

Use a dedicated staging-only test owner and staging-only password. Never reuse the
production owner's credentials. The runner verifies the authenticated user ID matches
the configured staging owner ID. It accepts only the staging project's HTTPS
`*.supabase.co` URL and enforces an allowlist of operations: password sign-in,
GET reads from `source_videos` and `production_jobs`, and POST requests to the
read-only Storage object-list endpoint for `source-videos` and
`production-outputs`. Any other URL, bucket, table, or HTTP method is blocked.
The workflow uses only the public anon key and the staging user's access token; it
does not accept or use a service-role key.

The workflow reports aggregate counts and issue-type totals only; it does not print
object paths, record identifiers, tokens, passwords, or response bodies. Enable
`require_clean` only after seeding a known-good staging fixture. A complete report
with findings is still a successful read of the system, but indicates the fixture
needs investigation. An incomplete report always fails the workflow.

### Staging setup boundary

The workflow and runner are repository code only. No Supabase project has been
created, no secrets have been configured, and no real staging scan has run. Before
running it, create a separate staging project, apply reviewed migrations there only,
configure a dedicated test owner, and seed known-good records/objects. Do not point
these secrets at production. Staging project creation may have quota or billing
implications and is intentionally left to the owner.
