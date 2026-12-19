# Database Parity and Schema Management Readiness

## Data parity status

Parity is **unverified**. This workspace did not connect to Supabase. The local SQLite snapshot contains business records and 633 known foreign-key violations involving the missing `orders_old` relation (269 `order_items`, 22 `order_items_legacy`, 342 `order_events`). Its counts and media references are not evidence of Supabase contents.

Run any comparison only from a verified copy and a dedicated non-production Supabase project. The script derives its table list from `REQUIRED_RUNTIME_TABLES`, covering all runtime tables, including admins/customers, catalog and variants, orders/items/events/returns, inventory/movements, suppliers/purchase orders, Udhari records, coupons/redemptions, payments/payment events/refunds, and remaining runtime tables. It produces per-table source/target counts, column types, primary-key intersection and missing-ID counts, duplicate source and target primary keys, FK orphan counts, and mismatch counts for shared fields. Shared JSON, boolean and numeric values are normalized across SQLite/PostgreSQL representations before comparison. It does not emit row contents, tokens, passwords, or personal data. The target connection sets default PostgreSQL transactions to read-only. Reconcile the order-family orphan rows manually; do not auto-import or repair them.

`backend/scripts/compareSqlitePostgres.js` provides a gated read-only comparison. It uses only `PG_PARITY_DATABASE_URL` (never `DATABASE_URL`), requires `PG_PARITY_APPROVED=dedicated-non-production`, rejects the configured application project when its identity is provided to the process, sets PostgreSQL default transactions to read-only, and writes a new output report without row values. Explicit target approval and independent verification of the project identity are still required. Example invocation after provisioning an isolated target:

```powershell
# Set PG_PARITY_DATABASE_URL and PG_PARITY_PROJECT_REF from the dedicated test project connection settings.
$env:PG_PARITY_APPROVED = 'dedicated-non-production'
node backend/scripts/compareSqlitePostgres.js --output docs/parity-report.json
```

This script has not been run because no dedicated non-production project was provided. Matching a supplied URL to a supplied project reference is a guardrail, not proof that the project is non-production; review its identity before setting the approval variable. No comparable business-data parity has been performed.

## Integration testing

`backend/tests/postgresIntegration.test.js` is an opt-in PostgreSQL suite. It requires `PG_TEST_DATABASE_URL`, matching `PG_TEST_PROJECT_REF`, and `PG_TEST_DATABASE_APPROVED=dedicated-non-production`. The project guard supports direct Supabase hosts and shared-pooler hosts where the reference is encoded in the username. Tests use a one-client pool, temporary tables, transaction rollback, and read-only schema inspection. The default suite never runs this integration file; run `npm run test:postgres-integration` deliberately after verifying the project reference. Connection failure, live schema validation, order/inventory/Udhari workflows, and provider-specific pool behavior remain unverified until a dedicated test project is provisioned.

Never point `PG_TEST_DATABASE_URL` at the production URL. The integration tests do not create or migrate persistent business tables.

## Startup DDL inventory and disposition

`backend/db.js` no longer runs `ALTER TABLE`, `CREATE TABLE`, index creation, RLS changes, seed inserts or order normalization during application startup. The pre-existing startup work is represented by ordered `backend/migrations/runtime/001_...` through `005_...` modules with source checksums and an `app_schema_migrations` tracking table. The explicit runner uses a transaction advisory lock and a single transaction; the API validates the latest recorded version and fails fast if migrations are absent. It is not wired into Docker/API startup.

The migration framework includes a clean baseline path for an empty Supabase schema and a preserve-in-place path for an existing schema. Existing-schema detection and partial-schema rejection have mock tests; neither path has been run on PostgreSQL. Runtime revision files call the existing Sprint 2–5 schema helpers, so those helpers are checksum inputs and must be treated as immutable after deployment. No migration was applied to any database. Fresh install, failure/rollback on PostgreSQL, migration of the actual target, and production version discovery remain blockers; see [database architecture](database/schema-and-migration.md) and [test strategy](testing/phase-0-test-strategy.md).
