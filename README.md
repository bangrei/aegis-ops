# Aegis Ops

Monorepo for **Aegis Ops** — the operating system for SME compliance evidence (collect, prove, renew).

## Stack

| Piece | Tech |
|-------|------|
| Web | Next.js App Router + NextAuth (Keycloak OIDC) |
| API | NestJS + Passport JWT (JWKS) |
| DB | PostgreSQL 16 with `tenant_id` + RLS policies |
| Jobs | Redis + BullMQ (`audit-export` sample queue) |
| Files | Local/volume evidence store (SHA-256 + retention metadata) |
| IdP | Keycloak realm `aegis-ops` (Compose import) |
| Local mail | Mailhog |

## Quick start

```bash
cp .env.example .env
docker compose up --build -d
```

If you already had a Postgres volume from Phase 1, recreate it so `db/init/003_controls_evidence.sql` runs:

```bash
docker compose down -v
docker compose up --build -d
```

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

## Controls & evidence (Phase 2)

### Seed pack

On first DB init, `db/init/003_controls_evidence.sql` loads for tenant `acme`:

- **GDPR** — 10 practical controls (lawful basis, RoPA, rights, breach, DPIA, …)
- **ISO27001** — 10 ISO-mapped info-sec controls (policies, access, backup, logging, …)

A couple of controls are pre-marked overdue / in progress for the coverage dashboard.

### Workspace UI

1. Sign in at http://localhost:3000/login (`admin` / `admin`).
2. Open **Coverage** (`/app`) — % complete, overdue count, per-framework bars.
3. **Controls** (`/app/controls`) — filter by framework/status; open a control.
4. On a control: assign **owner**, **status**, **due date**; upload **evidence** file.
5. **Evidence** (`/app/evidence`) — library upload with retention policy + optional control link; download via API.

Auditors (`auditor` / `auditor`) can read; writes return 403.

### API (JWT required)

All routes below need `Authorization: Bearer <Keycloak access token>` (audience `aegis-ops-api`).

| Method | Path | Notes |
|--------|------|-------|
| `GET` | `/me` | Upsert local user + tenant |
| `GET` | `/users` | Tenant members (owner picker) |
| `GET` | `/controls` | `?framework=GDPR&status=open` |
| `GET` | `/controls/:id` | Detail + linked evidence |
| `PATCH` | `/controls/:id` | `{ ownerUserId, status, dueAt }` |
| `GET` | `/evidence` | `?controlId=` |
| `POST` | `/evidence/upload` | multipart: `file`, `title`, `controlId`, `retentionPolicy`, `legalHold` |
| `POST` | `/evidence` | JSON link/note evidence |
| `GET` | `/evidence/:id/download` | Stream stored file |
| `GET` | `/dashboard/coverage` | `%` complete + overdue |

Upload stores the blob under `EVIDENCE_STORAGE_PATH` (`/data/evidence` in Compose), computes **SHA-256**, and sets `retained_until` from retention policy (`1y`/`3y`/`7y`/`10y`/`indefinite`).

### Smoke checks

```bash
curl -s http://localhost:4000/health
curl -s http://localhost:3000/api/health

# After browser login, copy the access token:
curl -s -H "Authorization: Bearer $ACCESS_TOKEN" http://localhost:4000/me
curl -s -H "Authorization: Bearer $ACCESS_TOKEN" http://localhost:4000/dashboard/coverage
curl -s -H "Authorization: Bearer $ACCESS_TOKEN" http://localhost:4000/controls | head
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
apps/web          Next.js UI (login, coverage, controls, evidence)
apps/api          NestJS API (JWT, controls, evidence, dashboard)
db/init           Schema + RLS + GDPR/ISO seed (001–003)
infra/keycloak    Realm export (aegis-ops)
packages/shared   Shared types
```

## Local development (without Compose for apps)

```bash
npm install
docker compose up -d postgres redis keycloak mailhog
# unset KEYCLOAK_INTERNAL_URL (or set it equal to KEYCLOAK_ISSUER) for host Node
# EVIDENCE_STORAGE_PATH=./.data/evidence
npm run dev:api
npm run dev:web
```

## What’s in / out of scope

**Included:** Keycloak OIDC, JWT `/me`, GDPR + ISO control pack, control assignment, evidence upload + hash + retention, coverage dashboard, RLS `tenant_id` migrations, Compose evidence volume.

**Later:** audit ZIP export, vendors, Stripe, AI agents, full GRC.
