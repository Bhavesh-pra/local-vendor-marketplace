# Architecture Decision Log - Local Vendor Marketplace

This document serves as a chronological record of architectural decisions, justifications, and trade-offs made during the development of the **Local Vendor Marketplace** project.

## Current foundation status (2026-12-14)

The intended product direction is a **single-store HariOm Kirana grocery application**, not a multi-vendor marketplace. The intended runtime is React website (including admin), React Native/Expo, Express, Supabase PostgreSQL and Supabase Storage. Phase 0 remains **incomplete**: runtime safeguards and source-grounded design docs are present, but PostgreSQL migration execution/parity, deployed-role review, Storage migration and client verification are not complete. See [the Phase 0 checklist](docs/phase-0-completion-checklist.md). This status supersedes older roadmap language that says the product or foundation is complete.

---

## ADR-001: Database Engine - Supabase PostgreSQL

### Decision
Use **Supabase-hosted PostgreSQL** as the only application runtime database. Express is the sole application-facing business API. SQLite is retained only in historical migration/import utilities and local archives; it is not a supported runtime or test database.

### Context & Justification
*   **Managed PostgreSQL:** Supabase provides the hosted database endpoint and managed backups.
*   **Shared production architecture:** Deployments use PostgreSQL URL and pool/TLS configuration matching the backend runtime.
*   **Transaction Guarantee:** PostgreSQL transactions, constraints, and indexes protect e-commerce integrity.

### Trade-offs
*   *Connectivity Dependency:* Backend startup and readiness require Supabase PostgreSQL availability; no SQLite fallback is permitted.
*   *Historical Data:* Existing SQLite files may contain records requiring a separately approved preservation/import plan before archival.

---

## ADR-002: State Management - React Context

### Decision
Use React Context (`AuthContext`, `CartContext`, `ToastContext`) for global state management instead of state libraries like Redux or server-cache query managers like React Query.

### Context & Justification
*   **Minimal Setup Overhead:** React Context is built into React 19, keeping bundle size low and avoiding extra library dependencies.
*   **Current State Complexity:** The application's global state (logged-in user session, items count in cart, and toast messages) is simple and easily managed via context values.

### Trade-offs
*   *Re-render Risks:* Any consumer of a context re-renders when the context value object changes.
*   *Data Fetching Redundancy:* Context lacks built-in request deduplication, cache stale invalidation, and background synchronization.
*   *Future Mitigation:* If profiling shows excessive re-renders or redundant endpoint queries, we will review the data layer and migrate to a server-state caching manager (Phase 3.5: Performance & UX Foundation).

---

## ADR-003: Database Schema Design - Variant-based Inventory

### Decision
Migrate from a product-level inventory schema to a variant-level inventory schema (`product_variants`, `inventory`, `cart_items`, `order_items`).

### Context & Justification
*   **Real-world Marketplace Needs:** Products naturally have variations in sizes, colors, and models. Each variant can have its own price overrides, cost metrics, and stock levels.
*   **Data Integrity:** Restructuring cart items and order items to reference specific `variant_id` values instead of general `product_id` values ensures order history accuracy.

### Trade-offs
*   *Migration Complexity:* Required structured data migrations to split existing product rows into default variant structures and rebuild tables.
*   *API Updates:* Controllers and queries required refactoring to join on `product_variants` and resolve default variants when cart additions omit specific IDs.

---

## ADR-004: Backend Design - Controller-to-Route DB Injection Pattern

### Decision
Instantiate controllers as factory functions that take a database instance as a dependency, registering route middlewares inside standard routing handlers.

### Context & Justification
*   **Testability:** Allows for easy unit and integration testing where mock databases or test database connections can be injected into controllers.
*   **Isolation of Concerns:** Separation of express router definitions from business logic code inside controllers.

### Trade-offs
*   *Boilerplate:* Requires factory declarations and manual controller initialization inside server bootstrap scripts.

---

## ADR-005: Storage and schema changes are explicit backend operations

### Decision
Use Supabase Storage for new permanent product, review and video uploads. Keep the Storage credential on the backend. Keep the existing local media route/volume only as a transition path until database references and object hashes are reconciled. Runtime schema changes are applied through explicit ordered migrations; API startup validates the recorded version and does not mutate schema.

### Confirmed
- New media uploads return Supabase bucket/object references and do not overwrite an existing object.
- Runtime startup no longer executes schema DDL/data normalization.
- Ordered upgrade migrations, checksums, an advisory lock, transaction and explicit approval gate exist in the repository.

### Unresolved
- Whether all existing PostgreSQL media references are represented in the local inventory.
- Public/private bucket policies, signed access for private files, safe replacement/deletion lifecycle and orphan cleanup.
- PostgreSQL evidence for the fresh-install baseline, upgrade path and real migration rollback.
- Actual backend PostgreSQL role grants/RLS bypass behavior in a dedicated test project.

Do not remove local media serving or run a migration/cutover until the corresponding reconciliation and rollback evidence has been reviewed.
