import { Injectable } from "@nestjs/common";
import type { PoolClient } from "pg";
import { DbService } from "../db/db.service";
import { displayNameFromUser, mapRealmRolesToTenantRole } from "../auth/roles";

/** Seed tenant from db/init/001_schema.sql */
export const DEMO_TENANT_ID = "11111111-1111-1111-1111-111111111111";

export type AuthUser = {
  sub: string;
  email?: string;
  username?: string;
  name?: string;
  givenName?: string;
  familyName?: string;
  roles: string[];
  tenantId?: string;
};

type UserRow = {
  id: string;
  keycloak_sub: string;
  email: string;
  display_name: string | null;
  role: string;
};

const USER_COLS = "id, keycloak_sub, email, display_name, role";

function isUniqueViolation(error: unknown, constraint?: string): boolean {
  if (!error || typeof error !== "object") return false;
  const err = error as { code?: string; constraint?: string };
  if (err.code !== "23505") return false;
  if (!constraint) return true;
  return err.constraint === constraint;
}

@Injectable()
export class MeService {
  constructor(private readonly db: DbService) {}

  /**
   * Upsert local user/membership stub for the Keycloak subject on first login
   * (and refresh email/role/display name on later calls).
   *
   * Also rebinds `keycloak_sub` when the IdP was recreated (new `sub`, same
   * email) so we do not violate UNIQUE (tenant_id, email).
   */
  async syncAndGet(user: AuthUser) {
    const tenantId = user.tenantId || DEMO_TENANT_ID;
    const role = mapRealmRolesToTenantRole(user.roles);
    const email = user.email ?? `${user.sub}@users.local`;
    const displayName = displayNameFromUser(user);

    return this.db.withTenant(tenantId, async (client) => {
      const { row, created } = await this.upsertLocalUser(client, {
        tenantId,
        sub: user.sub,
        email,
        displayName,
        role,
      });

      const tenant = await client.query<{
        id: string;
        slug: string;
        name: string;
        created_at: Date;
      }>("SELECT id, slug, name, created_at FROM tenants WHERE id = $1", [
        tenantId,
      ]);

      return {
        user: {
          id: row.id,
          keycloakSub: row.keycloak_sub,
          email: row.email,
          displayName: row.display_name,
          role: row.role,
          created,
        },
        tenant: tenant.rows[0]
          ? {
              id: tenant.rows[0].id,
              slug: tenant.rows[0].slug,
              name: tenant.rows[0].name,
              createdAt: tenant.rows[0].created_at,
            }
          : null,
        claims: {
          sub: user.sub,
          roles: user.roles,
          tenantId,
        },
      };
    });
  }

  private async upsertLocalUser(
    client: PoolClient,
    args: {
      tenantId: string;
      sub: string;
      email: string;
      displayName: string | null;
      role: string;
    },
  ): Promise<{ row: UserRow; created: boolean }> {
    const { tenantId, sub, email, displayName, role } = args;

    const bySub = await client.query<UserRow>(
      `SELECT ${USER_COLS}
       FROM users
       WHERE tenant_id = $1 AND keycloak_sub = $2`,
      [tenantId, sub],
    );
    if (bySub.rows[0]) {
      const updated = await client.query<UserRow>(
        `UPDATE users
         SET email = $3, display_name = $4, role = $5
         WHERE tenant_id = $1 AND keycloak_sub = $2
         RETURNING ${USER_COLS}`,
        [tenantId, sub, email, displayName, role],
      );
      return { row: updated.rows[0] ?? bySub.rows[0], created: false };
    }

    // Same email, new Keycloak subject (common after `docker compose down -v`
    // recreates the IdP while Postgres volume is kept, or vice versa).
    const byEmail = await client.query<UserRow>(
      `SELECT ${USER_COLS}
       FROM users
       WHERE tenant_id = $1 AND email = $2`,
      [tenantId, email],
    );
    if (byEmail.rows[0]) {
      const rebound = await client.query<UserRow>(
        `UPDATE users
         SET keycloak_sub = $3, display_name = $4, role = $5
         WHERE tenant_id = $1 AND email = $2
         RETURNING ${USER_COLS}`,
        [tenantId, email, sub, displayName, role],
      );
      return { row: rebound.rows[0] ?? byEmail.rows[0], created: false };
    }

    try {
      const inserted = await client.query<UserRow>(
        `INSERT INTO users (tenant_id, keycloak_sub, email, display_name, role)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (tenant_id, keycloak_sub) DO UPDATE
           SET email = EXCLUDED.email,
               display_name = EXCLUDED.display_name,
               role = EXCLUDED.role
         RETURNING ${USER_COLS}`,
        [tenantId, sub, email, displayName, role],
      );
      return { row: inserted.rows[0], created: true };
    } catch (error) {
      // Race: another request inserted the email between our SELECT and INSERT.
      if (!isUniqueViolation(error, "users_tenant_id_email_key")) {
        throw error;
      }
      const rebound = await client.query<UserRow>(
        `UPDATE users
         SET keycloak_sub = $3, display_name = $4, role = $5
         WHERE tenant_id = $1 AND email = $2
         RETURNING ${USER_COLS}`,
        [tenantId, email, sub, displayName, role],
      );
      if (!rebound.rows[0]) {
        throw error;
      }
      return { row: rebound.rows[0], created: false };
    }
  }
}
