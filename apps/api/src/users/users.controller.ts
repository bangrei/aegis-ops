import { Controller, Get, Req, UseGuards } from "@nestjs/common";
import { Request } from "express";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { TenantUserService } from "../auth/tenant-user";
import { DbService } from "../db/db.service";
import type { AuthUser } from "../me/me.service";

@Controller("users")
@UseGuards(JwtAuthGuard)
export class UsersController {
  constructor(
    private readonly tenants: TenantUserService,
    private readonly db: DbService,
  ) {}

  @Get()
  async list(@Req() req: Request) {
    const ctx = await this.tenants.resolve(req.user as AuthUser);
    return this.db.withTenant(ctx.tenantId, async (client) => {
      const result = await client.query<{
        id: string;
        email: string;
        display_name: string | null;
        role: string;
      }>(
        `SELECT id, email, display_name, role
         FROM users
         WHERE tenant_id = $1
         ORDER BY email`,
        [ctx.tenantId],
      );
      return {
        users: result.rows.map((u) => ({
          id: u.id,
          email: u.email,
          displayName: u.display_name,
          role: u.role,
        })),
      };
    });
  }
}
