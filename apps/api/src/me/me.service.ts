import { Injectable } from "@nestjs/common";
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

@Injectable()
export class MeService {
  constructor(private readonly db: DbService) {}

  /**
   * Upsert local user/membership stub for the Keycloak subject on first login
   * (and refresh email/role/display name on later calls).
   */
  async syncAndGet(user: AuthUser) {
    const tenantId = user.tenantId || DEMO_TENANT_ID;
    const role = mapRealmRolesToTenantRole(user.roles);
    const email = user.email ?? `${user.sub}@users.local`;
    const displayName = displayNameFromUser(user);

    return this.db.withTenant(tenantId, async (client) => {
      const existing = await client.query<{
        id: string;
        keycloak_sub: string;
        email: string;
        display_name: string | null;
        role: string;
      }>(
        `SELECT id, keycloak_sub, email, display_name, role
         FROM users
         WHERE tenant_id = $1 AND keycloak_sub = $2`,
        [tenantId, user.sub],
      );

      let created = false;
      let row = existing.rows[0];

      if (!row) {
        created = true;
        const inserted = await client.query<{
          id: string;
          keycloak_sub: string;
          email: string;
          display_name: string | null;
          role: string;
        }>(
          `INSERT INTO users (tenant_id, keycloak_sub, email, display_name, role)
           VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT (tenant_id, keycloak_sub) DO UPDATE
             SET email = EXCLUDED.email,
                 display_name = EXCLUDED.display_name,
                 role = EXCLUDED.role
           RETURNING id, keycloak_sub, email, display_name, role`,
          [tenantId, user.sub, email, displayName, role],
        );
        row = inserted.rows[0];
      } else {
        const updated = await client.query<{
          id: string;
          keycloak_sub: string;
          email: string;
          display_name: string | null;
          role: string;
        }>(
          `UPDATE users
           SET email = $3, display_name = $4, role = $5
           WHERE tenant_id = $1 AND keycloak_sub = $2
           RETURNING id, keycloak_sub, email, display_name, role`,
          [tenantId, user.sub, email, displayName, role],
        );
        row = updated.rows[0] ?? row;
      }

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
}
