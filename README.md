# Aegis Ops

Monorepo scaffold for **Aegis Ops** — the operating system for SME compliance evidence (collect, prove, renew).

## Stack

| Piece | Tech |
|-------|------|
| Web | Next.js App Router + NextAuth (Keycloak OIDC) |
| API | NestJS + Passport JWT (JWKS) |
| DB | PostgreSQL 16 with row-level security stubs |
| Jobs | Redis + BullMQ (`audit-export` sample queue) |
| IdP | Keycloak realm `aegis-ops` |
| Local mail | Mailhog |

## Quick start

```bash
cp .env.example .env
docker compose up --build -d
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

Defined in `.env.example` / Keycloak realm import — not for production:

- Keycloak admin console: see `KEYCLOAK_ADMIN` / `KEYCLOAK_ADMIN_PASSWORD`
- Realm users: `admin` (owner/admin), `auditor` (auditor) — passwords match usernames in the imported realm JSON

### Smoke checks

```bash
curl -s http://localhost:4000/health
curl -s http://localhost:3000/api/health
# Login flow: open /login → Keycloak OIDC → callback on localhost:3000
```

## Repo layout

```
apps/web          Next.js UI + OIDC
apps/api          NestJS API, JWT guard, BullMQ stub
db/init           Schema + RLS policies + seed tenant
infra/keycloak    Realm export (aegis-ops)
packages/shared   Shared types
```

## Local development (without Compose for apps)

```bash
npm install
# start infra only
docker compose up -d postgres redis keycloak mailhog
npm run dev:api
npm run dev:web
```

## What’s in / out of this PR

**Included:** monorepo web/api, Compose, Keycloak realm, Postgres RLS schema, JWT guard, BullMQ sample job, README, CI typecheck.

**Later:** full GRC UI, Stripe, AI agents, evidence upload/export product flows.
