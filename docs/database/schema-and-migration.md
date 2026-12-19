# Database foundation

## Runtime database

Supabase-hosted PostgreSQL is the only application database. `backend/db.js` validates/connects a `pg.Pool`, installs idle-client error logging, sets TLS and bounded pool/query timeouts, validates expected tables/columns/migration version, then serves requests. It no longer runs schema DDL at application startup. There is no local PostgreSQL service or SQLite fallback in the application startup path.

The current startup migration gate expects `app_schema_migrations` to contain `007_order_notes`, which adds the nullable `orders.notes` text column used at checkout. Migrations are explicit, ordered JavaScript modules under `backend/migrations/runtime`; `000_supabase_baseline` runs the existing Supabase bootstrap only when all three core tables are absent and refuses a partially initialized schema. Existing schemas keep their data and go through the ordered upgrade steps. `006_public_schema_lockdown` applies the reviewed Supabase public-schema lockdown after runtime tables are created. The command `npm run db:migrate --prefix backend` requires a separate `PG_MIGRATION_DATABASE_URL`, matching `PG_MIGRATION_PROJECT_REF`, and `PG_MIGRATION_APPROVED=dedicated-non-production`; it rejects the configured application project and never falls back to `DATABASE_URL`. The runner hashes migration source and helper/SQL source, rejects drift/unknown recorded IDs, takes a PostgreSQL transaction advisory lock, applies pending versions and tracking rows in one transaction, and rolls back on failure. The former standalone `apply_supabase_security.js` path now refuses execution so it cannot bypass migration tracking. The migration modules were applied to the approved development project and tested on clean PostgreSQL 18. Production migrations require a separately reviewed deployment operation and are outside this local non-production runner.

Current migrations capture the schema work and normalization that previously ran at each startup. The first revision uses the Supabase bootstrap SQL for a fresh empty public schema; for an existing database it preserves the current schema/data and requires all three core tables to be present. A partial core schema is rejected. The migration runner then applies the ordered runtime upgrades and public-schema lockdown. Historical SQL files in `backend/migrations/` include old SQLite cutover plans and Supabase bootstrap/security files; do not run them by filename order or against production. The baseline logic has mock coverage but has not been validated on PostgreSQL; fresh-install and upgrade-path database tests remain outstanding.

## Current schema inventory

The fresh-install SQL baseline is `backend/migrations/supabase/01_init_supabase_schema.sql`, applied by runtime migration `000_supabase_baseline`; the schema is extended by `backend/migrations/runtime/001`–`005`. `backend/migrations/000_bootstrap.sql` is a historical SQLite bootstrap and is not used by the runtime migration runner. The table groups below are reconstructed from the Supabase baseline and runtime migration sources, not from a live target database. The actual target-project table/column/index/constraint inventory remains unverified because no isolated database inspection was performed.

| Domain | Current table names evidenced in SQL/runtime |
| --- | --- |
| Identity and settings | `users`, `refresh_tokens`, `platform_settings`, `schema_versions` |
| Catalog | `categories`, `products`, `product_variants`, `product_attributes`, `product_images`, `product_media`, `product_shipping`, `product_warranty` |
| Inventory | `inventory`, `inventory_movements`, `alerts` |
| Customer activity | `cart`, `cart_items`, `saved_items`, `reviews`, `review_images`, `review_helpful_votes`, `review_moderation_logs` |
| Orders and returns | `orders`, `order_items`, `order_events`, `order_requests`, `returns`, `return_events`, `return_policies` |
| Finance | `payments`, `payment_events`, `refunds`, `refund_disbursements`, `wallet_transactions`, `financial_events`, `coupon_redemptions` |
| Coupons | `coupons`, `coupon_categories`, `coupon_products` |
| Store credit | `store_customers`, `udhari_entries`, `udhari_audit_log`, `udhari_requests`, `udhari_payment_intents` |
| Delivery | `delivery_areas`, `delivery_discount_tiers`, `delivery_run_slots` |
| Procurement | `suppliers`, `purchase_orders`, `purchase_order_items`, `supplier_payouts` |
| Notifications and telemetry | `notifications`, `expo_push_tokens`, `api_metrics`, `daily_api_metrics`, `daily_event_metrics`, `analytics_events` |
| Provider events | `razorpay_webhook_events` |

## Target logical relationships

```mermaid
erDiagram
  USERS ||--o{ ORDERS : places
  USERS ||--o{ CART : owns
  USERS ||--o{ REVIEWS : writes
  CATEGORIES ||--o{ PRODUCTS : classifies
  PRODUCTS ||--|{ PRODUCT_VARIANTS : offers
  PRODUCT_VARIANTS ||--|| INVENTORY : stocks
  PRODUCT_VARIANTS ||--o{ CART_ITEMS : selected
  CART ||--|{ CART_ITEMS : contains
  ORDERS ||--|{ ORDER_ITEMS : snapshots
  PRODUCT_VARIANTS ||--o{ ORDER_ITEMS : referenced
  ORDERS ||--o{ PAYMENTS : paid_by
  ORDERS ||--o{ ORDER_EVENTS : transitions
  ORDERS ||--o{ RETURNS : may_return
  USERS ||--o{ INVENTORY_MOVEMENTS : acts
  SUPPLIERS ||--o{ PURCHASE_ORDERS : receives
  PURCHASE_ORDERS ||--|{ PURCHASE_ORDER_ITEMS : contains
  STORE_CUSTOMERS ||--o{ UDHARI_ENTRIES : ledger
  USERS ||--o{ COUPON_REDEMPTIONS : redeems
  COUPONS ||--o{ COUPON_REDEMPTIONS : records
```

This is a logical relationship map, not a claim that every FK exists in the deployed project. Verify actual constraints before migration/cutover.

## Current-to-target mapping and decisions

| Concern | Current representation | Target rule / unresolved work |
| --- | --- | --- |
| Customer identity | `users` plus phone/email fields; store-credit customer records in `store_customers` | One verified user identity; explicit phone/email linking policy needs schema review |
| Guest checkout | `orders.user_id` may be nullable; order fields hold contact/shipping details | Guest order and immutable address/contact snapshots; verify current constraints and tracking tokens |
| Product variants | `products`, `product_variants`, variant `inventory` | Preserve SKU, variant attributes, pricing and media references; flexible attribute model needs constraint review |
| Packaged/bulk inventory | Integer/numeric stock fields and variant quantities | Future normalized base units and conversion rules; no bulk inventory feature implementation in Phase 0 |
| Order snapshots | `orders` and `order_items` | Preserve immutable buyer/address/item/price snapshots; confirm columns and prevent later catalog edits changing history |
| Udhari | `store_customers`, append-style `udhari_entries`, audit/requests/payment intents | Immutable ledger, authorization, idempotent debit/repayment; check balance consistency and transaction tests |
| Delivery/pickup | Delivery area, tier and slot tables plus order snapshot fields | Capacity-safe reservations and historical rescheduling; no new feature implementation |
| Suppliers/returns | Supplier, purchase, return tables and events | Preserve statuses/audits; verify constraints and FK parity |
| Media | URL/path columns in products/product media/reviews | Store object key + bucket; migrate references only after checksum/render verification; private files use signed access |

Future support tickets and identity-linking flows are architecture dependencies only; they are not implemented by Phase 0.

## Migration, backup and rollback

```mermaid
flowchart TD
  A[Keep SQLite source and backups read-only] --> B[Back up isolated PostgreSQL target]
  B --> C[Review migration SQL and checksums]
  C --> D[Run ordered migrations on dedicated test project]
  D --> E[Verify schema, FK, counts, IDs and field differences]
  E --> F[Upload media and compare hashes]
  F --> G[Update references in one controlled cutover]
  G --> H[Verify web/mobile render and business workflows]
  H -->|pass| I[Promote only with separately approved release]
  H -->|fail| J[Restore prior references/target snapshot; retain original files]
```

The application migration runner has no automatic down migration. Recovery is forward-fix or restore the verified target backup before application traffic, with a reviewed recovery procedure. SQLite files were retired by owner request on 15 December 2026. Do not import legacy rows.
