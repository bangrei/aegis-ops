/**
 * Proves MeService rebinds keycloak_sub when email already exists for the tenant
 * (users_tenant_id_email_key) instead of throwing on INSERT.
 *
 * Requires Postgres with schema (Compose). Uses DEMO_TENANT_ID.
 *
 *   DATABASE_URL=postgresql://aegis:aegis@127.0.0.1:5432/aegis_ops \
 *     npx tsx apps/api/scripts/verify-user-email-upsert.ts
 */
import "reflect-metadata";
import { randomUUID } from "crypto";
import { MeService } from "../src/me/me.service";
import { DbService } from "../src/db/db.service";
import { DEMO_TENANT_ID } from "../src/me/me.service";

async function main() {
  const db = new DbService();
  const me = new MeService(db);
  const email = `upsert-verify-${randomUUID().slice(0, 8)}@acme.example`;
  const sub1 = randomUUID();
  const sub2 = randomUUID();

  try {
    const first = await me.syncAndGet({
      sub: sub1,
      email,
      name: "Upsert One",
      roles: ["owner"],
      tenantId: DEMO_TENANT_ID,
    });
    if (!first.user.created) {
      throw new Error("expected first sync to create user");
    }

    const second = await me.syncAndGet({
      sub: sub2,
      email,
      name: "Upsert Two",
      roles: ["owner"],
      tenantId: DEMO_TENANT_ID,
    });
    if (second.user.created) {
      throw new Error("expected second sync to rebind, not create");
    }
    if (second.user.id !== first.user.id) {
      throw new Error("expected same local user id after email rebind");
    }
    if (second.user.keycloakSub !== sub2) {
      throw new Error(`expected keycloak_sub rebound to ${sub2}`);
    }

    // eslint-disable-next-line no-console
    console.log("VERIFY_OK user email upsert / keycloak_sub rebind");
  } finally {
    await db.withTenant(DEMO_TENANT_ID, async (client) => {
      await client.query(
        `DELETE FROM users WHERE tenant_id = $1 AND email = $2`,
        [DEMO_TENANT_ID, email],
      );
    });
    await db.onModuleDestroy();
  }
}

main().catch((err) => {
  // eslint-disable-next-line no-console
  console.error(err);
  process.exit(1);
});
