import { Controller, Get, Req, UseGuards } from "@nestjs/common";
import { Request } from "express";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { TenantUserService } from "../auth/tenant-user";
import type { AuthUser } from "../me/me.service";
import { DashboardService } from "./dashboard.service";

@Controller("dashboard")
@UseGuards(JwtAuthGuard)
export class DashboardController {
  constructor(
    private readonly dashboard: DashboardService,
    private readonly tenants: TenantUserService,
  ) {}

  @Get("coverage")
  async coverage(@Req() req: Request) {
    const ctx = await this.tenants.resolve(req.user as AuthUser);
    return this.dashboard.coverage(ctx);
  }
}
