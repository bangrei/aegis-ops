# Aegis Ops

Monorepo for **Aegis Ops** — the operating system for SME compliance evidence (collect, prove, renew).

## Stack

| Piece | Tech |
|-------|------|
| Web | Next.js App Router + NextAuth (Keycloak OIDC) |
| API | NestJS + Passport JWT (JWKS) |
| DB | PostgreSQL 16 with row-level security stubs |
| Jobs | Redis + BullMQ (`audit-export` sample queue) |
| IdP | Keycloak realm `aegis-ops` (Compose import) |
| Local mail | Mailhog |

## Quick start

```bash
cp .env.example .env
docker compose up --build -d
```

If container-to-container TCP fails on your host, retry with host networking (same ports):

```bash
docker compose down
docker compose up --build -d --network host   # or configure daemon/host networking per your OS
```

### Ports

| Service | URL |
|---------|-----|
| Web | http://localhost:3000 |
| API health | http://localhost:4000/health |
| Keycloak | http://localhost:8080 |
| Mailhog UI | http://localhost:8025 |
| Postgres | `localhost:5432` |
| Redis | `localhost:6379` |

### Local credentials (dev only)

Defined in `.env.example` / Keycloak realm import — **not for production**:

| Who | Where | Username | Password |
|-----|-------|----------|----------|
| Keycloak admin console | http://localhost:8080 | `KEYCLOAK_ADMIN` (default `admin`) | `KEYCLOAK_ADMIN_PASSWORD` (default `admin`) |
| Realm owner | web login | `admin` | `admin` |
| Realm auditor | web login | `auditor` | `auditor` |

Realm users map to seed tenant `acme` via the `tenant_id` user attribute.

### Login flow (end-to-end)

1. Open http://localhost:3000/login (or **Open workspace**).
2. NextAuth redirects to Keycloak realm `aegis-ops` (OIDC authorization code).
3. Sign in as `admin` / `admin` (or `auditor` / `auditor`).
4. Keycloak redirects to `/api/auth/callback/keycloak` → session cookie → home.
5. Home calls Nest `GET /me` with the Keycloak **access token**; API upserts a local `users` row and returns membership + tenant.
6. **Sign out** hits `/api/auth/federated-logout` (clears NextAuth cookie + Keycloak end-session).

### JWT audience & issuer (API)

| Claim | Env | Dev value |
|-------|-----|-----------|
| `iss` | `JWT_ISSUER` | `http://localhost:8080/realms/aegis-ops` |
| `aud` | `JWT_AUDIENCE` | `aegis-ops-api` |
| JWKS | `KEYCLOAK_JWKS_URI` | Compose: `http://keycloak:8080/realms/aegis-ops/protocol/openid-connect/certs` |

Audience `aegis-ops-api` is added to access tokens by the realm protocol mapper `audience-aegis-ops-api` on client `aegis-ops-web`.

Web uses `KEYCLOAK_ISSUER` (browser) and optional `KEYCLOAK_INTERNAL_URL` (server-side token exchange inside Compose).

### Smoke checks

```bash
curl -s http://localhost:4000/health
curl -s http://localhost:3000/api/health
curl -s http://localhost:8080/realms/aegis-ops/.well-known/openid-configuration | head

# After browser login, copy the access token from the session panel / Network tab:
curl -s -H "Authorization: Bearer $ACCESS_TOKEN" http://localhost:4000/me
```

Without Docker on this machine, install deps and typecheck/build:

```bash
npm install
npm run typecheck
npm run build -w @aegis-ops/api
```

## Repo layout

```
apps/web          Next.js UI + OIDC (login, callback, federated logout)
apps/api          NestJS API, JWT guard, GET /me (user sync), BullMQ stub
db/init           Schema + RLS policies + seed tenant
infra/keycloak    Realm export (aegis-ops) — imported by Compose
packages/shared   Shared types
```

## Local development (without Compose for apps)

```bash
npm install
# start infra only
docker compose up -d postgres redis keycloak mailhog
# unset KEYCLOAK_INTERNAL_URL (or set it equal to KEYCLOAK_ISSUER) for host Node
npm run dev:api
npm run dev:web
```

## What’s in / out of scope

**Included:** Keycloak OIDC login/logout, Nest JWT validation + `/me` user sync, Compose realm import, README/env docs, CI typecheck.

**Later:** controls/evidence MVP, Stripe, AI agents, full GRC UI.
