import { Controller, Get, Req, UseGuards } from "@nestjs/common";
import { Request } from "express";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { DbService } from "../db/db.service";

const DEMO_TENANT_ID = "11111111-1111-1111-1111-111111111111";

@Controller("tenants")
export class TenantsController {
  constructor(private readonly db: DbService) {}

  @Get("me")
  @UseGuards(JwtAuthGuard)
  async me(@Req() req: Request) {
    const user = req.user as
      | { tenantId?: string; sub: string; email?: string; roles: string[] }
      | undefined;
    const tenantId = user?.tenantId || DEMO_TENANT_ID;

    const tenant = await this.db.withTenant(tenantId, async (client) => {
      const result = await client.query(
        "SELECT id, slug, name, created_at FROM tenants WHERE id = $1",
        [tenantId],
      );
      return result.rows[0] ?? null;
    });

    return {
      user: {
        sub: user?.sub,
        email: user?.email,
        roles: user?.roles ?? [],
      },
      tenant,
    };
  }
}
