# Phase 0 test strategy

## Test layers

| Layer | What it proves | Current command / status |
| --- | --- | --- |
| Unit and mock tests | Config parsing, request behavior, adapter cleanup, health responses, Storage adapter contract | `npm test --prefix backend`; real run results are in the Phase 0 verification log |
| SQLite legacy inspection | Reads historical source for audit/import only | Separate opt-in tools; never a default application feature-test database |
| PostgreSQL integration | Actual TLS/pool/schema/transactions/constraints/timeout behavior on an isolated project | `npm run test:postgres-integration --prefix backend`; all cases skip unless dedicated test URL/project approval is configured |
| Migration integration | Fresh baseline, ordered migrations, rollback, constraints and data preservation | Not yet executed; dedicated PostgreSQL project required |
| Storage integration | Upload/download, access policy, invalid type, replacement/delete and hash verification | Mock uploader and staging-migration tests cover upload, no-overwrite retry, SHA-256 match/mismatch; live test project is required for real buckets/policies. Staging does not update DB references or delete local files |
| Web/mobile | Lint/build/export plus API origin and asset/auth smoke checks | Run from each client root; no production services required for builds |
| Deployment | Compose interpolation, health gate and startup failure behavior | `node --test backend/tests/dockerRuntimeConfig.test.js`; Docker CLI validation when available |

Mock tests are not evidence of PostgreSQL or Supabase Storage behavior. Never point test configuration at production.

## Dedicated PostgreSQL project setup

Create a disposable Supabase project or isolated PostgreSQL database with no production credentials/data. Set `PG_TEST_DATABASE_URL`, `PG_TEST_PROJECT_REF` and `PG_TEST_DATABASE_APPROVED=dedicated-non-production`; the project guard accepts a direct host containing the reference or a regional shared-pooler host whose username is `role.<project-ref>`. Integration tests must refuse unrelated hosts. Apply the reviewed runtime migrations only to that dedicated database. Destroy the disposable project through its own approved lifecycle after retaining sanitized logs.

For migration validation, run the baseline against an empty dedicated project, then run every migration in order; separately run the upgrade path against a representative disposable schema. Assert one tracking row/checksum per file, inject a controlled failure to prove rollback, rerun to prove idempotent tracking behavior, then verify required tables, indexes, constraints and foreign keys. Seed synthetic records only and compare before/after business values. Test forward-recovery and target-backup restoration; do not experiment against production.

## Storage verification matrix

| Check | Required evidence |
| --- | --- |
| Upload | Correct bucket/object key, content type, size limit and returned path |
| Read/access | Public catalog image is reachable; private asset is denied without authorization and works via a bounded signed URL |
| Authorization | Admin/supplier route roles and review ownership are enforced before upload |
| Invalid media | MIME/extension mismatch, malformed base64, empty/oversized payload rejected |
| Replacement/deletion | New object and DB reference transition safely; old object removed only after successful reference update and rollback window |
| Existing-media migration | Original file hash matches stored object; every DB ref maps to object; web and mobile render; rollback tested |

Current uploader tests mock Supabase and prove only upload adapter behavior. Read/download policy, replacement/deletion and migration parity remain unverified.

## Regression boundaries

The default backend runner includes tests that do not connect to a database. `backend/tests/runtimeDatabaseBoundary.test.js` guards against SQLite driver imports in runtime modules, SQLite-importing fixtures in the default suite, and accidental enabling of PostgreSQL integration access. Seven dormant application feature tests still open SQLite fixtures; they are not executed by the default runner and do not prove current PostgreSQL runtime compatibility. Preserve their coverage while converting them to isolated PostgreSQL tests or equivalent database-free tests; do not silently remove them. Discovery/search-quality, admin analytics, and coupon checks have dedicated-project-gated PostgreSQL fixtures; operational metrics, COD authorization, and coupon rule checks also have database-free or PostgreSQL-shaped cases. The PostgreSQL integration runner loads the backend runtime environment for project comparison but only enables integration tests in its child process; each database test also requires explicit dedicated-target approval. Run frontend lint/build and mobile Expo export without installing packages. Record skipped tests, missing tooling and exact command output in `docs/testing/phase-0-verification-log.md`.
