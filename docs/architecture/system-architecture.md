# Phase 0 system architecture

## Current runtime boundary

The React website and React Native/Expo app call the Express API. They do not initialize a Supabase client; the service credential and PostgreSQL URL stay on the backend. The backend validates requests, authenticates JWTs, authorizes customer/admin/supplier operations, owns business rules, and connects to Supabase-hosted PostgreSQL through `pg`. Supabase Storage receives permanent uploads through backend controllers. Email, push and the optional Razorpay integration are outbound services.

```mermaid
flowchart LR
  Web[React website] -->|HTTPS JSON / JWT| API[Express API]
  Mobile[React Native / Expo] -->|HTTPS JSON / JWT| API
  Admin[Admin screens in website] -->|same API, admin authorization| API
  API -->|pg TLS, bounded pool| DB[(Supabase PostgreSQL)]
  API -->|server-side secret, scoped upload code| Storage[(Supabase Storage)]
  API --> Email[Email provider]
  API --> Push[Expo push service]
  API -. optional, disabled until merchant setup .-> Razorpay[Razorpay]
```

The admin dashboard is currently part of the React website, not a separate deployed application. Both clients use configured API origins (`VITE_API_BASE_URL`, `EXPO_PUBLIC_API_URL`). Storage URLs are returned by the API and rendered by clients; clients do not receive the Storage secret key.

## Component responsibilities and boundaries

| Component | Responsibility | Boundary |
| --- | --- | --- |
| Website | Storefront, account/admin screens, forms, display | Calls Express; no direct business-table access |
| Mobile | Customer flows, secure token storage, navigation | Calls Express; API origin is build-time configured |
| Express | Authentication/authorization, validation, pricing, stock, orders, coupons, credit ledger, suppliers, payments, delivery, notifications | Sole application business-data API |
| Supabase PostgreSQL | Durable business records, constraints and transaction state | Reached from backend pool; no local DB fallback |
| Supabase Storage | Durable media objects | Backend-only upload credential; currently public URLs for product/review/video assets |
| Email/Expo push | External notification delivery | Best-effort integrations; never source of business truth |
| Razorpay | Future online-payment provider | Feature disabled until merchant configuration; webhook verification remains server-side |

## Security model

- Backend JWT authentication identifies the user; route middleware enforces admin/supplier/customer roles. Authorization belongs in the API, including object ownership checks.
- `SUPABASE_SECRET_KEY`, `DATABASE_URL`, JWT signing key and payment secrets are server-only. Never add them to Vite/Expo variables or client bundles.
- `03_lock_down_public_api.sql` revokes `PUBLIC`, `anon`, and `authenticated` access to public schema objects, enables RLS on public tables, and asserts the lock-down. This protects PostgREST roles; it is not a substitute for authorization in the Express API.
- Runtime direct PostgreSQL role privilege scope has not been verified in a dedicated project. Confirm it is least-privilege before production rollout; `postgres`/owner credentials would bypass RLS.
- Current product and review objects are exposed via public URLs. No supplier-document upload endpoint was found. Private document access, signed URLs, object deletion/replacement and orphan cleanup are not implemented yet.

## Critical transaction boundaries

`pgAdapter` uses `AsyncLocalStorage` to bind one checked-out client to a callback context. `BEGIN`, SQL operations and `COMMIT`/`ROLLBACK` must remain inside `database.withContext`. It uses serializable isolation and releases/destroys the client on transaction failure. Order placement, stock operations, Udhari ledger changes and purchase-order receiving include explicit transaction scopes in current code; some individual workflows need dedicated PostgreSQL integration tests before their atomicity is certified.

```mermaid
sequenceDiagram
  participant Client
  participant API as Express controller
  participant Context as AsyncLocalStorage + pg client
  participant PG as Supabase PostgreSQL
  Client->>API: submit operation + idempotency key
  API->>Context: withContext(callback)
  Context->>PG: BEGIN SERIALIZABLE
  API->>PG: validate and write business rows on same client
  alt all writes succeed
    API->>PG: COMMIT
    PG-->>Client: success response
  else any write fails
    API->>PG: ROLLBACK (best effort)
    PG-->>Client: controlled error
  end
```

| Workflow | Atomicity / concurrency contract |
| --- | --- |
| Order creation + stock deduction | Order header/items, payment intent state, stock reservation/deduction, coupon redemption and audit rows commit together; lock or conditional-update stock and enforce idempotency |
| Cancellation + stock restoration | Status transition and exactly-once inventory restoration commit together; reject duplicate transitions |
| Coupon redemption | Validate limits and create redemption atomically with order; use constraints/locks to prevent concurrent over-redemption |
| Udhari debit/repayment | Ledger entry and customer balance projection (if retained) commit together; immutable ledger and idempotency protect retries |
| Purchase-order receiving | Receiving event, received quantities, stock movements and inventory update commit together |
| Stock adjustment | Authorized adjustment, movement audit and available quantity update commit together |
| Pickup-slot reservation | Capacity check and reservation need a row lock/atomic conditional update to prevent oversubscription |

These contracts describe required behavior. Integration evidence against an isolated PostgreSQL project is still required to certify workflows that currently have only mock coverage.

## Payment boundary

Cash-on-delivery and configured payment records are backend-owned. Razorpay is optional and `RAZORPAY_ENABLED` defaults false in Compose. When merchant setup is approved later, API-created provider orders, signature/webhook validation, idempotency and reconciled payment state remain server-side. Phase 0 does not enable online payments or redesign checkout.
