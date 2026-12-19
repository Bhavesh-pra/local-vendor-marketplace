# Deployment Guide

## Live HariOm deployment

| Component | Project | Production setting |
| --- | --- | --- |
| Storefront | [hariom-kirana](https://hariom-kirana.vercel.app) | Deploy the `frontend` directory with Vite and `VITE_API_BASE_URL=/api`. |
| Express API | [hariom-kirana-api](https://hariom-kirana-api.vercel.app/api/ready) | Deploy the `backend` directory with Express in Frankfurt. Set `FRONTEND_URL=https://hariom-kirana.vercel.app`. |
| Database and media | Supabase | Keep database credentials, the Storage secret and the CA certificate on the API project. Use `PG_CA_CERT` instead of a local file path. |
| Android | HariOm Kirana | The EAS preview and production profiles use the public API origin directly. Local development can still use a LAN address. |

These projects were deployed from local files. Link each directory to its corresponding Vercel project with `vercel link` before running `vercel deploy --prod` there. Git pushes do not trigger deployments.

The storefront strips the first `/api` prefix when forwarding requests. After deployment check that `/api/products/?limit=1` returns JSON and `/login` returns the app. Check the API's `/api/ready` separately. The API's in-process telemetry retention timer is unreliable on serverless instances. Schedule retention separately for predictable cleanup.

The [Android app](../mobile/README.md) is linked to Expo. Use the `release-apk` profile for signed APKs and `production` for Play bundles. After verifying a new release, update the temporary redirect for `/downloads/hariom-kirana.apk` in `frontend/vercel.json` to its Expo artifact URL and redeploy the storefront. An explicit `VITE_ANDROID_APK_URL` overrides this link.

## Alternative hosting

## Deployment Architecture

* **Frontend**: React (Vite) static build hosted on **Vercel** or Nginx.
* **Backend**: Node.js Express server hosted on **Railway**, **Render**, or Docker. Supabase PostgreSQL is the only application database.

---

## 1. Backend Deployment (Railway)

Railway automatically detects the backend `package.json` or `Dockerfile` and deploys it.

### Required Environment Variables
You must set the following environment variables on the Railway project dashboard:

| Variable | Description | Example / Recommended Value |
| --- | --- | --- |
| `NODE_ENV` | Environment mode | `production` |
| `PORT` | Listening Port | `3000` |
| `JWT_SECRET` | Secret key for signing session tokens | Generate a unique random value of at least 32 characters |
| `DATABASE_URL` | Supabase PostgreSQL connection URL | Use the Supabase Session Pooler URL where appropriate |
| `SUPABASE_URL` | Supabase project HTTPS URL for Storage | Copy from the Supabase project settings |
| `SUPABASE_SECRET_KEY` | Backend-only Storage write credential | Store only in the backend secret manager |
| `FRONTEND_URL` | Normalized URL of the deployed frontend | `https://your-frontend-domain.vercel.app` |
| `GMAIL_USER` | Gmail address for sending emails | `example@gmail.com` |
| `GMAIL_PASS` | App password generated from Gmail settings | `xxxx xxxx xxxx xxxx` |
| `MAIL_RECEIVER` | Target email for notification copies | `example@gmail.com` |

### Database Configuration

Set `DATABASE_URL` to the Supabase PostgreSQL connection URL using `postgres://` or `postgresql://`, and set `SUPABASE_URL` to that same project's `https://<project-ref>.supabase.co` URL. Startup validates both URLs and rejects mismatched project references, including regional shared-pooler URLs. It always requires PostgreSQL; there is no local database fallback. Use Supabase's Session Pooler (typically port 5432) for long-running Node.js servers where supported. TLS certificate validation remains enabled; configure `PG_CA_CERT_PATH` or `PG_CA_CERT` when the provider requires a custom CA. Never place database or Supabase secret keys in frontend/mobile environment variables.

Timeouts are configurable in milliseconds:

| Variable | Default | Purpose |
| --- | ---: | --- |
| `PG_CONNECTION_TIMEOUT_MS` | `10000` | Bounds both new PostgreSQL connection establishment and pool client acquisition (`pg` uses the same `connectionTimeoutMillis` setting for both). |
| `PG_POOL_MAX` | `10` | Maximum simultaneous pooled clients; valid range is 1–100. |
| `PG_STATEMENT_TIMEOUT_MS` | `120000` | Server-side limit; PostgreSQL cancels a statement that exceeds it. |
| `PG_QUERY_TIMEOUT_MS` | `130000` | Client-side fallback for a query whose result cannot be read; set it higher than the server statement timeout so PostgreSQL gets the first chance to cancel the work. |

Values must be whole numbers of at least 1000 ms and no greater than `2147483647` ms. The query timeout must be greater than the statement timeout. The client fallback discards a timed-out connection so it cannot be reused while a query may still be active.

The backend listens for idle pool client errors and logs safe error context. Readiness is reported at `/api/ready`; it verifies PostgreSQL/schema and lists each required Storage bucket with a 15-second overall deadline. `/api/health` and `/api/live` indicate process responsiveness. Database readiness applies a five-second timeout to each PostgreSQL query; PostgreSQL timed-out clients are discarded. Compose gates frontend startup on backend readiness and limits backend restart retries so invalid configuration does not loop forever. API request metrics exclude health probes and static files. Raw API metrics are aggregated and pruned at startup and once daily (30-day retention); analytics events use 90-day retention. Daily aggregates remain available.

### Schema migration gate

Application startup validates the latest recorded runtime migration and will not serve API traffic when it is missing. DDL is not run by API startup. The migration chain includes a fresh empty-schema baseline and an existing-schema upgrade path, but neither path has been validated against a dedicated PostgreSQL project. Before a deployment that uses this version, review the target schema and a verified backup, then run the explicit migration step in the approved release environment:

If startup validation fails, the structured `DATABASE_SCHEMA_VALIDATION_FAILED` log includes `startup_stage` and a safe `error_code` (for example `DATABASE_SCHEMA_MISSING_TABLES`, `DATABASE_SCHEMA_MISSING_COLUMNS`, or `DATABASE_MIGRATION_REQUIRED`). Actual connection failures remain `DB_CONNECTION_ERROR`. A missing migration record is reported only for PostgreSQL's missing-relation error; connection and permission errors retain their original safe code. Startup still fails closed until the reviewed schema is present.

```bash
export PG_MIGRATION_DATABASE_URL='your-dedicated-non-production-supabase-url'
export PG_MIGRATION_PROJECT_REF='your-dedicated-non-production-project-ref'
export PG_MIGRATION_APPROVED='dedicated-non-production'
npm run db:migrate --prefix backend
```

Do not run historical files in `backend/migrations/` by numeric order. This local runner rejects the configured application project and accepts only a separately configured dedicated non-production target. Production schema migrations require a separate reviewed release procedure; this command cannot perform them. Do not set the approval variable in API or Compose service configuration.

The runtime does not accept `USE_POSTGRES` or `DATABASE_PATH`; remove these obsolete variables from deployment settings. SQLite files are historical data/import artifacts and are not opened by the application runtime. New admin product/video and review image uploads go to Supabase Storage buckets `products`, `videos`, and `reviews`, using the backend-only secret key. Configure these buckets as public because current product and review APIs expose media URLs publicly. The active development catalog uses public Storage URLs. The API no longer serves local uploads and the container excludes them. See [verification and recovery](phase-0-completion-checklist.md).

---

## 2. Frontend Deployment (Vercel)

Vercel hosts the static frontend application.

### Build Configuration
Set these configurations on the Vercel project setup page:
* **Framework Preset**: `Vite`
* **Build Command**: `npm run build`
* **Output Directory**: `dist`
* **Install Command**: `npm install`

### Environment Variables
Configure the following variable on Vercel:

| Variable | Description | Example Value |
| --- | --- | --- |
| `VITE_API_BASE_URL` | Absolute URL of your Railway backend service | `https://your-backend-service.railway.app` |

---

## 3. Containerized Deployment (Docker)

Compose requires `DATABASE_URL`, `JWT_SECRET`, `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, and `FRONTEND_URL` during interpolation and has no local database volume or PostgreSQL service. Set them in a protected shell or root Compose `.env` file before startup. `FRONTEND_URL` must be the normalized browser-visible website origin without a trailing slash, path, query, or fragment so production CORS matches the browser's `Origin` header. The backend validates the URLs and verifies live database/schema readiness before serving traffic.

To run the entire system locally or on a VPS using Docker:

1. Build and start containers:
   ```bash
   docker-compose up --build -d
   ```
2. Verify running containers:
   ```bash
   docker ps
   ```
3. Stop containers:
   ```bash
   docker-compose down
   ```
