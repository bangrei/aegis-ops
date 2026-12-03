# Partner demo runbook

Short path for a **cold Docker Compose** design-partner walkthrough (~20 minutes). Dev credentials only — never use these outside local Compose.

## 0. Bring the stack up

```bash
cp .env.example .env
docker compose down -v   # fresh volume so db/init (incl. demo pack) runs
docker compose up --build -d
```

Wait until Keycloak + API are healthy, then open http://localhost:3000.

If Compose bridge networking cannot pass container↔container TCP (DNS resolves, connects time out), use the host-network override instead:

```bash
docker compose -f docker-compose.yml -f docker-compose.host.yml down -v
docker compose -f docker-compose.yml -f docker-compose.host.yml up --build -d
```

| Service | URL |
|---------|-----|
| Web / workspace | http://localhost:3000 → `/app` |
| API health | http://localhost:4000/health |
| Keycloak | http://localhost:8080 |
| Mailhog | http://localhost:8025 |

### Keycloak users (realm `aegis-ops`)

| Role | Username | Password |
|------|----------|----------|
| Owner (read/write) | `admin` | `admin` |
| Auditor (read-only) | `auditor` | `auditor` |

Both map to seed tenant **Acme Compliance Co** (`acme`).

Stripe keys are optional for the story; Checkout needs test keys in `.env` (see README). Without them, show the Billing page entitlements table and note “test mode next”.

## 1. Walkthrough script

Sign in as **`admin` / `admin`**.

1. **Coverage** (`/app`) — seeded GDPR + ISO packs; one **done** control, overdue items, demo callout. Point at % complete and overdue pressure.
2. **Controls** (`/app/controls`) — filter by framework; open **GDPR-03** (done) and an overdue control (e.g. GDPR-05). Assign owner / due / status on an open item.
3. **Evidence** (`/app/evidence`) — seed file **Privacy notice (Acme 2026)** is linked to GDPR-03 (SHA-256 + retention). Optionally upload a second file live.
4. **Export** (`/app/exports`) — queue a **GDPR** ZIP; wait for `ready`; download via signed URL. Mention Growth for multi-framework export.
5. **Vendors** (`/app/vendors`) — open **CloudHost EU** (active) and **PayRail Billing** (review). Attach evidence / edit questionnaire URL if useful.
6. **Billing** (`/app/billing`) — Free plan entitlements; Starter €149 / Growth €399 cards. With Stripe test keys + `stripe listen`, run Checkout; otherwise narrate test-mode only.

Optional: sign out, sign in as **`auditor` / `auditor`**, show read-only (writes → 403).

## 2. What the demo pack seeds

On first DB init (`db/init/006_demo_pack.sql` + API file bootstrap):

- **GDPR-03** marked `done` with sample privacy-notice evidence (file metadata + downloadable blob)
- Vendors **CloudHost EU** + **PayRail Billing** (from Phase 3 seed)
- Mix of `open` / `in_progress` / `evidence_needed` (overdue) controls for dashboard realism

If the UI looks empty, recreate volumes (`docker compose down -v`) so init scripts re-run.

## 3. Known gaps (say these out loud)

- Stripe is **test mode** only until real keys + products exist
- Reminder emails hit **Mailhog**, not real inboxes
- No SSO beyond Keycloak realm users; no Drive/SharePoint/Slack yet
- Free plan blocks multi-framework ZIP and caps vendors/evidence
- No AI assist; evidence never invents proof
- Seed evidence is illustrative, not a real legal privacy notice

## 4. After the call

Capture questionnaire gaps and missing controls the partner asked for. Point them at the repo README for self-serve Compose. Production Stripe + partner intros stay outside this MVP slice.
