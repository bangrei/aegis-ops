import { Controller, Get, Req, UseGuards } from "@nestjs/common";
import { Request } from "express";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { MeService, type AuthUser } from "../me/me.service";

/**
 * @deprecated Prefer GET /me. Kept as a thin alias for the scaffold.
 */
@Controller("tenants")
export class TenantsController {
  constructor(private readonly meService: MeService) {}

  @Get("me")
  @UseGuards(JwtAuthGuard)
  async getTenantMe(@Req() req: Request) {
    return this.meService.syncAndGet(req.user as AuthUser);
  }
}
