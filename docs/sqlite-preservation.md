# SQLite retirement, 15 December 2026

The owner selected the existing Supabase catalog. All eight SQLite files and the derived admin export were removed from the workspace via the Windows Recycle Bin. No legacy records were imported. The following information is historical.

# Historical SQLite Data Preservation Note

This is a preservation record, not an approval to import, repair, archive, or delete data.

## Identified files

The working database `backend/ecommerce.sqlite` is 1,708,032 bytes and contains business records (previous read-only inspection found 65 users, 144 orders, 269 order items, 342 order events, 168 inventory records, 61 products, and 401 reviews). That inspection also found 633 foreign-key violations: 269 `order_items`, 22 `order_items_legacy`, and 342 `order_events` rows reference the missing `orders_old` table. No row values were copied into this note.

Other SQLite files identified in the repository:

- `backend/backups/ecommerce_pre_migration_2026-10-28T18-21-07-075Z.sqlite`
- `backend/backups/ecommerce_pre_migration_2026-10-28T18-21-23-398Z.sqlite`
- `backend/backups/ecommerce-20260614-165339.sqlite`
- `backend/backups/ecommerce-migration-20260614-170507.sqlite`
- `backend/backups/ecommerce.pre-phase4-seed.2026-07-10T17-02-41-010Z.sqlite`
- `backend/tests/auth_regression_test.sqlite`
- `backend/auth_regression_test.sqlite` (empty when inspected)
- `backend/ecommerce.sqbpro` is a SQLite Browser project sidecar, not a database.

The local file has not been compared with Supabase. The Supabase database was not contacted, so whether these records exist there is unknown.

## Handling and next safe step

Application startup no longer opens these files or creates a local database. SQLite drivers have been moved from production dependencies to development dependencies so offline import/audit tools remain available outside the production image. Legacy SQLite-backed feature tests remain in the repository for historical reference but were removed from package test aliases and are excluded from the default runtime regression command. Do not run a legacy importer against production. Before any future import or archive, make a verified read-only copy, compare table counts and stable IDs against a dedicated isolated Supabase test project, reconcile orphan references, document conflict policy, and request explicit approval for the actual import. Do not repair or remove the source file as part of that work without separate approval.

## Repository SQLite reference classification

| Reference group | Purpose | Runtime/deployment status |
| --- | --- | --- |
| `backend/config.js` references to `USE_POSTGRES` and `DATABASE_PATH` | Reject obsolete settings with a clear startup error | Validation only; no mode switch or path access |
| `backend/scripts/auditMediaInventory.js`, `dbAudit.js`, `schema_check.js` | Local SQLite inspection; media inventory opens the database read-only and can write only a requested new report file | Never imported by application startup or default tests |
| `backend/scripts/compareSqlitePostgres.js`, `verify_migration.js`, `auditMigration.js` | SQLite source inspection plus PostgreSQL comparison/audit; access mode differs by script | Parity scripts require explicit dedicated-non-production target settings; verify each script before use; never use production credentials |
| `backend/scripts/migrate_to_supabase.js` | Reads SQLite source and can insert legacy rows into PostgreSQL | Requires a dedicated project reference, explicit non-production approval, and `--confirm-import-to-non-production`; do not run until a separately reviewed import plan is approved |
| `backend/scripts/backup.js`, `phase2_admin_backup.js` | Creates local database backups; phase-2 safeguard also writes a JSON manifest containing raw admin password hashes and reads its PostgreSQL target | Writes sensitive files; the phase-2 script requires an isolated target approval. Do not run casually or commit its outputs |
| `backend/scripts/restore.js` | Replaces the configured local SQLite file with a selected backup | Destructive local restore utility; never run as part of Phase 0 verification |
| `backend/scripts/seedPhase4DiscoveryDataset.js` | Historical script would seed synthetic rows into the protected SQLite database and create local uploaded media | Disabled at module entry before database imports; source is retained for historical context |
| `backend/scripts/source_grocery_images.py`, `source_additional_grocery_images.py` | Historical utilities downloaded demo images into persistent `backend/uploads` and wrote attribution metadata | Disabled before network or file setup; existing assets and attribution metadata remain preserved for migration |
| `backend/scripts/apply_supabase_security.js` | Former direct PostgreSQL DDL path | Now intentionally refuses execution; lockdown is available only in tracked migration `006_public_schema_lockdown` |
| `backend/scripts/apply_supabase_schema.js` | Former untracked direct bootstrap DDL path | Now intentionally refuses execution; use the reviewed versioned migration runner |
| `backend/scripts/append_grocery_demo_products.js`, `attach_grocery_images.js`, `fix_grocery_svg_paths.js` | Legacy demo catalog/image writes that created local `/uploads` references | Apply/update operations are disabled with explicit errors; use the reviewed Supabase Storage workflow before creating demo media references |
| `backend/scripts/reset_demo_catalog.js` | Demo catalog reset against PostgreSQL | Requires a separate `PG_DEMO_*` URL/project reference/approval, rejects the configured application project, and requires explicit confirmation; destructive only to the isolated demo target |
| `backend/scripts/migrate_images_to_supabase.js`, `test_bucket.js` | Storage upload/bucket setup | Require a separate `SUPABASE_TEST_*` target/key/project reference/approval and reject the configured application project; upload or bucket creation additionally requires a command flag |
| `backend/migrations/*.sql` and `migrations/supabase/01_init_supabase_schema.sql` compatibility view/functions | Historical SQLite migration plans and SQL compatibility during database transition | Not application startup; don't execute without migration review |
| `backend/tests/*` that import `sqlite`/`sqlite3` or copy `.sqlite` snapshots | 21 dormant application feature-test files still use SQLite fixtures | Excluded from default runner; not valid PostgreSQL behavior evidence. Preserve coverage while migrating these suites to isolated PostgreSQL tests before retiring the SQLite fixtures |
| `backend/ecommerce.sqbpro` | SQLite Browser workspace sidecar | Not an application database or runtime input |
| `backend/package.json` dev dependencies `sqlite`, `sqlite3` | Offline audit/legacy test tooling only | Excluded by production `npm ci --omit=dev`; dependency removal waits until historical tools are retired |
| `backend/ecommerce.sqlite` and `backend/backups/*.sqlite` | Historical source records and backups | Preserved; never loaded by the API or Docker runtime |

The Compose file has no local PostgreSQL service/database volume. A legacy uploads volume is separate and remains temporarily for existing `/uploads` references; it is a media-cutover blocker, not a SQLite database fallback.

The demo tools require `PG_DEMO_DATABASE_URL`, `PG_DEMO_PROJECT_REF`, and `PG_DEMO_APPROVED=dedicated-non-production`. Storage tools require `SUPABASE_TEST_URL`, `SUPABASE_TEST_SECRET_KEY`, `SUPABASE_TEST_PROJECT_REF`, and `SUPABASE_STORAGE_APPROVED=dedicated-non-production`; the Storage URL must be HTTPS. The target project must differ from the project's configured `DATABASE_URL` and `SUPABASE_URL`. No production values should be copied into these test-only variables.
