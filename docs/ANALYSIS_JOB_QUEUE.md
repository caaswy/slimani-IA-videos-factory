# Analysis job queue: current boundary

## Implemented

- Durable JSON-backed analysis-job store for the development foundation.
- Idempotent enqueue scoped by owner ID and idempotency key.
- Validation of source-input storage references; client filenames are never accepted.
- Worker leases with expiry so a crashed worker's job can be reclaimed after restart.
- Worker identity checks before completion or retry.
- Owner-filtered job lookup/list methods.
- Tests for persistence across store instances, duplicate requests, conflicting idempotency keys, cross-owner visibility, worker lease ownership, and lease recovery.

## Critical limitations

This is a single-process development adapter, not a production distributed queue. Its in-process serialization does not coordinate multiple server processes or machines. Before production, replace it with a transactional database and a durable queue (for example PostgreSQL plus a managed queue or Redis-backed worker system), with atomic claims, retry backoff, dead-letter handling, metrics, and cancellation semantics.

The owner ID must come from a verified authentication session/token. Never accept an owner ID supplied by the browser. The current HTTP API does not yet authenticate users or enforce project ownership, so this job store is not exposed through an HTTP route and must not be treated as a security boundary by itself.

The job type is deliberately analysis-only. No renderer job accepts a source-video reference. The eventual renderer must receive generated asset references only, with separate storage credentials and workspace access.
