# Aegis Ops

Monorepo for **Aegis Ops** — the operating system for SME compliance evidence (collect, prove, renew).

## Stack

| Piece | Tech |
|-------|------|
| Web | Next.js App Router + NextAuth (Keycloak OIDC) |
| API | NestJS + Passport JWT (JWKS) |
| DB | PostgreSQL 16 with `tenant_id` + RLS policies |
| Jobs | Redis + BullMQ (`audit-export`, `reminders`) |
| Files | Local/volume evidence + export stores (SHA-256) |
| Billing | Stripe Checkout + Customer Portal + webhooks |
| IdP | Keycloak realm `aegis-ops` (Compose import) |
| Local mail | Mailhog (overdue reminder stubs) |

## Partner demo

Design-partner walkthrough (Compose up → Keycloak users → controls → evidence → export → vendors → billing, plus known gaps): **[docs/partner-demo.md](./docs/partner-demo.md)**.

## Quick start

```bash
cp .env.example .env
docker compose up --build -d
```

If you already had a Postgres volume from earlier phases, recreate it so `db/init` (through `006_demo_pack.sql`) runs:

```bash
docker compose down -v
docker compose up --build -d
```

If Compose bridge networking cannot pass container↔container TCP (DNS resolves, `nc`/`curl` to `postgres`/`redis`/`keycloak` time out — common on some nested/cloud VMs), use the host-network override:

```bash
docker compose -f docker-compose.yml -f docker-compose.host.yml down -v
docker compose -f docker-compose.yml -f docker-compose.host.yml up --build -d
```

With that override, leave `KEYCLOAK_INTERNAL_URL` unset or set it equal to `KEYCLOAK_ISSUER` (loopback). Service ports below are unchanged.

### Ports

| Service | URL |
|---------|-----|
| Web | http://localhost:3000 |
| Workspace | http://localhost:3000/app |
| API health | http://localhost:4000/health |
| Keycloak | http://localhost:8080 |
| Mailhog UI | http://localhost:8025 |
| Postgres | `localhost:5432` |
| Redis | `localhost:6379` |

### Local credentials (dev only)

| Who | Where | Username | Password |
|-----|-------|----------|----------|
| Keycloak admin console | http://localhost:8080 | `KEYCLOAK_ADMIN` (default `admin`) | `KEYCLOAK_ADMIN_PASSWORD` (default `admin`) |
| Realm owner | web login | `admin` | `admin` |
| Realm auditor | web login | `auditor` | `auditor` |

Realm users map to seed tenant `acme` via the `tenant_id` user attribute.

`/login` starts Keycloak via NextAuth’s client `signIn` (CSRF POST). The realm client includes the Keycloak 26 **`basic`** scope so access tokens carry `sub` for API upserts.

## Controls & evidence (Phase 2)

### Seed pack

On first DB init, `db/init/003_controls_evidence.sql` + `006_demo_pack.sql` load for tenant `acme`:

- **GDPR** — 10 practical controls (GDPR-03 seeded `done` with sample privacy-notice evidence)
- **ISO27001** — 10 ISO-mapped info-sec controls
- Overdue + in-progress controls for dashboard realism
- Vendors CloudHost EU + PayRail Billing (see Phase 3)

### Workspace UI

1. Sign in at http://localhost:3000/login (`admin` / `admin`).
2. **Coverage** (`/app`) — % complete, overdue, per-framework bars.
3. **Controls** (`/app/controls`) — filter, assign owner/status/due, upload evidence.
4. **Evidence** (`/app/evidence`) — library upload with retention + SHA-256.

Auditors can read; writes return 403.

## Audit export & vendors (Phase 3)

### Audit ZIP export

1. Open **Exports** (`/app/exports`).
2. Queue a ZIP (pick a framework; **All frameworks** needs Growth).
3. BullMQ worker builds the pack under `EXPORT_STORAGE_PATH`:
   - `manifest.json` — tenant, controls, evidence metadata
   - `controls.tsv` / `hashes.tsv` — tabular control + SHA-256 index
   - `evidence/<id>/…` — file blobs linked to controls
4. When status is `ready`, use the **signed download URL** (token, 24h TTL) or JWT `GET /exports/:id/download`.
5. Job rows live in `audit_exports`.

### Vendors (light)

1. **Vendors** (`/app/vendors`) — CRUD register with status (`prospect` / `active` / `review` / `offboarded`).
2. Attach questionnaire URL + link existing evidence artifacts.
3. Seed includes CloudHost EU + PayRail Billing for `acme`.

### Overdue reminders (stub)

- Hourly BullMQ sweep on API boot; manual **Run reminder sweep** on Exports page.
- Creates `reminders` rows; emails owner via SMTP when set (Mailhog locally), otherwise logs.
- `SMTP_ENABLED=false` forces log-only channel.

## Billing (Phase 4)

Stripe **Starter €149/mo** and **Growth €399/mo** (test mode).

### Configure test keys

1. In [Stripe Dashboard (test mode)](https://dashboard.stripe.com/test/apikeys) copy the secret key into `STRIPE_SECRET_KEY`.
2. Create two recurring EUR prices (or Products) and paste IDs:
   - `STRIPE_PRICE_STARTER` → €149 / month
   - `STRIPE_PRICE_GROWTH` → €399 / month
3. Set `STRIPE_WEBHOOK_SECRET` from the Stripe CLI listen output (or a Dashboard endpoint secret).
4. Keep `WEB_PUBLIC_URL=http://localhost:3000` for Checkout return URLs.

### Local webhook forward

```bash
stripe listen --forward-to localhost:4000/billing/webhook
# paste the whsec_… value into STRIPE_WEBHOOK_SECRET, restart API
```

Events handled: `checkout.session.completed`, `customer.subscription.created|updated|deleted`, plus invoice mirror stubs.

### Workspace

1. **Billing** (`/app/billing`) — plan cards, entitlements, Checkout, Customer Portal.
2. Owner/admin can start Checkout or open the portal; auditors get 403 on those writes.
3. Webhooks update `tenants.plan` / `subscription_status` / `entitlements` and upsert `subscriptions` (+ `invoices`).

### Light entitlements

| Plan | Multi-framework export | Max vendors | Max evidence |
|------|------------------------|-------------|--------------|
| Free (`none`) | No | 10 | 50 |
| Starter | No | 50 | 500 |
| Growth | Yes | 200 | 5000 |

Over-limit vendor/evidence creates and cross-framework ZIP return 403 with an upgrade hint.

### API (JWT required unless noted)

| Method | Path | Notes |
|--------|------|-------|
| `GET` | `/me` | Upsert local user + tenant |
| `GET` | `/users` | Tenant members |
| `GET` | `/controls` | `?framework=&status=` |
| `GET`/`PATCH` | `/controls/:id` | Detail / assign |
| `GET`/`POST` | `/evidence` | List / link-or-note |
| `POST` | `/evidence/upload` | multipart file |
| `GET` | `/evidence/:id/download` | Stream file |
| `GET` | `/dashboard/coverage` | Coverage summary |
| `GET`/`POST` | `/exports` | List / enqueue ZIP |
| `GET` | `/exports/:id` | Export job status |
| `GET` | `/exports/:id/download` | JWT download |
| `GET` | `/exports/download?token=` | **Signed URL** (no JWT) |
| `GET`/`POST`/`PATCH`/`DELETE` | `/vendors` | Vendor CRUD |
| `POST`/`DELETE` | `/vendors/:id/evidence` | Attach / detach evidence |
| `GET` | `/reminders` | Recent reminder stubs |
| `POST` | `/reminders/sweep` | Queue overdue sweep |
| `POST` | `/jobs/audit-export` | Compat enqueue (same as `POST /exports`) |
| `GET` | `/billing` | Plan + entitlements + catalog |
| `POST` | `/billing/checkout` | `{ plan: "starter" \| "growth" }` → Checkout URL |
| `POST` | `/billing/portal` | Customer Portal URL |
| `POST` | `/billing/webhook` | **Stripe signature** (no JWT) |

### Smoke checks

```bash
curl -s http://localhost:4000/health
curl -s http://localhost:3000/api/health

# After browser login, copy the access token:
curl -s -H "Authorization: Bearer $ACCESS_TOKEN" http://localhost:4000/me
curl -s -H "Authorization: Bearer $ACCESS_TOKEN" http://localhost:4000/billing
curl -s -X POST -H "Authorization: Bearer $ACCESS_TOKEN" \
  -H "Content-Type: application/json" -d '{"plan":"starter"}' \
  http://localhost:4000/billing/checkout
curl -s -H "Authorization: Bearer $ACCESS_TOKEN" http://localhost:4000/exports
curl -s -H "Authorization: Bearer $ACCESS_TOKEN" http://localhost:4000/vendors
```

Without Docker on this machine:

```bash
npm install
npm run typecheck
npm run build -w @aegis-ops/api
npm run build -w @aegis-ops/web
```

## Repo layout

```
apps/web          Next.js UI (coverage, controls, evidence, vendors, exports, billing)
apps/api          NestJS API (JWT, domain, BullMQ workers, Stripe)
db/init           Schema + RLS + seeds (001–006)
docs              Partner demo runbook
infra/keycloak    Realm export (aegis-ops)
infra/demo-evidence  Sample privacy-notice blob (mirrored by API bootstrap)
packages/shared   Shared types
```

## Local development (without Compose for apps)

```bash
cp .env.example .env   # must include NEXTAUTH_URL + NEXTAUTH_SECRET
npm install
docker compose up -d postgres redis keycloak mailhog
# unset KEYCLOAK_INTERNAL_URL (or set it equal to KEYCLOAK_ISSUER) for host Node
# EVIDENCE_STORAGE_PATH=./.data/evidence EXPORT_STORAGE_PATH=./.data/exports
npm run dev:api
npm run dev:web
# optional: stripe listen --forward-to localhost:4000/billing/webhook
```

`npm run dev:api` compiles with `tsc` (`emitDecoratorMetadata`) via `tsc-watch`, then runs `node dist/main.js`. Do **not** run the API under bare `tsx` / `tsx watch`: esbuild does not emit `design:paramtypes`, Nest leaves controller deps `undefined`, and authenticated routes such as `GET /dashboard/coverage` return `{"statusCode":500,"message":"Internal server error"}` (web `/app` shows that message after login). Compose images already use compiled `dist/`, so they are unaffected.

`npm run dev:web` loads the **repo-root** `.env` (via `apps/web/next.config.ts`) so NextAuth sees `NEXTAUTH_URL` / `NEXTAUTH_SECRET`. Without those, login may appear to work while logout hits Keycloak with no `id_token_hint` and NextAuth logs `NO_SECRET` / `JWT_SESSION_ERROR` (decryption failed). After setting the secret, clear site cookies for `localhost:3000` once (stale cookies were encrypted with a different key).

Do **not** point `KEYCLOAK_INTERNAL_URL` at the Compose DNS name `keycloak` when running Next on the host — the OAuth code exchange cannot reach it and you get `/login?error=OAuthCallback`. Leave it unset (or equal to `KEYCLOAK_ISSUER`); Compose sets the internal URL inside the web container.

## What’s in / out of scope

**Included:** Keycloak OIDC, JWT APIs, GDPR + ISO pack, evidence upload + hash, coverage, async audit ZIP export, vendor register, overdue reminder stubs (Mailhog), Stripe Starter/Growth Checkout + Portal + webhook entitlements, Compose volumes, partner demo runbook + richer Acme seed.

**Later:** Business tier polish, AI agents, full GRC, Drive/SharePoint integrations, production Stripe account setup, live partner outreach.
