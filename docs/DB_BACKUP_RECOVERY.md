# Database Backup and Recovery Policy

**Status:** Design policy only. This document does not enable backups, change a provider setting, create credentials, or run a restore.

## 1. Recovery objectives

The following are initial planning targets, not service guarantees:

- **RPO target:** up to 24 hours of data loss in a worst-case recovery scenario.
- **RTO target:** restore essential service within 8 hours.

These targets must be reviewed against actual storage volume, provider capabilities, budget, and recovery-drill results before being treated as operational commitments. A zero-cost starting budget does not guarantee that the required backup frequency or retention is available.

## 2. What must be protected

A complete recovery set must account for all of the following:

1. **PostgreSQL:** schema, migration history, required data, indexes, constraints, functions, triggers, and relevant database configuration. Use a consistent logical export or a provider-supported backup mechanism.
2. **Storage objects:** every required bucket and its objects, including object paths, content, metadata, MIME types, and relevant access configuration. A database dump alone does not back up the object bytes.
3. **Non-secret configuration and metadata:** service configuration, bucket definitions, migration version, application version/commit, and documented provider resource identifiers. Exclude credentials and tokens.
4. **Secrets:** maintain a separate, controlled inventory and recovery procedure for secrets such as database credentials, API keys, encryption keys, and auth configuration. Never place secret values in Git, this document, logs, or ordinary backup manifests.

The recovery set should record capture time, source environment, application commit, migration version, and checksums without exposing secret values.

## 3. Protection and retention

- Encrypt backups in transit and at rest using provider-supported encryption or a separately managed encryption process.
- Restrict backup creation, reading, deletion, and key access to the owner or a dedicated least-privilege recovery identity.
- Keep backup storage separate from the primary database failure domain where practical.
- Define retention only after confirming actual storage limits and costs. A proposed starting policy is 7 daily, 4 weekly, and 3 monthly recovery points, subject to cost and provider capability review.
- Protect against accidental deletion where the selected provider supports immutable or versioned retention.
- Verify each backup after creation: check command/provider completion, non-zero expected size, manifest, checksums, and ability to read the archive. A successful export command alone is not proof of recoverability.
- Periodically perform a full restore drill; do not rely only on backup status indicators.

## 4. Restore procedure

1. Declare the incident and select a known-good recovery point. Record its timestamp, checksums, source commit, and migration version.
2. Create or select an **isolated staging environment**. Never test restoration by overwriting production.
3. Restore PostgreSQL schema and data into staging. Confirm extensions, roles/permissions, functions, constraints, indexes, and migration history.
4. Restore storage buckets and objects into staging. Compare object counts, paths, sizes, metadata, and checksums against the backup manifest.
5. Apply only the configuration needed for staging. Keep production secrets out of staging and use separate staging credentials.
6. Validate application startup and core flows, including owner authentication, project records, production jobs, source files, output files, and database-to-object references.
7. Treat restored owner sessions as invalid: revoke or expire all restored sessions and require the owner to sign in again. Do not revive copied refresh/access tokens or session cookies.
8. Record discrepancies and elapsed recovery time. Obtain explicit owner approval before any production cutover.

## 5. Supabase and provider capability checks

Do not assume that point-in-time recovery (PITR), automatic backups, storage-object backups, retention periods, or one-click restore are included in the current Supabase plan. Before selecting a production procedure, verify the actual project plan, region, available backup features, retention window, export limitations, storage backup approach, and any charges in the provider dashboard and current documentation.

Database backups and Storage object backups must be evaluated separately. A database restore may restore object metadata while leaving the actual files unavailable.

## 6. Restore-drill schedule

Proposed schedule, subject to owner approval and operational setup:

- Before first production use: one complete staging restore drill.
- Monthly: restore the latest database backup and verify a representative storage-object sample.
- Quarterly: full database plus Storage restore, application smoke test, and session invalidation check.
- After major schema/storage changes: an additional targeted drill.

Track the recovery point, checksums, schema/migration result, object verification, session invalidation, issues, and measured RPO/RTO for every drill.

## 7. Current implementation boundary

This policy is documentation only. No live backup schedule, PITR setting, provider plan, storage replication, secret export, database restore, or production cutover has been configured or tested by adding this document.
