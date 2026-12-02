import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Query,
  Req,
  UseGuards,
} from "@nestjs/common";
import { Request } from "express";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { TenantUserService } from "../auth/tenant-user";
import type { AuthUser } from "../me/me.service";
import { ControlsService } from "./controls.service";

@Controller("controls")
@UseGuards(JwtAuthGuard)
export class ControlsController {
  constructor(
    private readonly controls: ControlsService,
    private readonly tenants: TenantUserService,
  ) {}

  @Get()
  async list(
    @Req() req: Request,
    @Query("framework") framework?: string,
    @Query("status") status?: string,
  ) {
    const ctx = await this.tenants.resolve(req.user as AuthUser);
    return this.controls.list(ctx, { framework, status });
  }

  @Get(":id")
  async get(@Req() req: Request, @Param("id") id: string) {
    const ctx = await this.tenants.resolve(req.user as AuthUser);
    return this.controls.get(ctx, id);
  }

  @Patch(":id")
  async update(
    @Req() req: Request,
    @Param("id") id: string,
    @Body()
    body: {
      ownerUserId?: string | null;
      status?: string;
      dueAt?: string | null;
    },
  ) {
    const ctx = await this.tenants.resolve(req.user as AuthUser);
    this.tenants.assertCanWrite(ctx);
    return this.controls.update(ctx, id, body);
  }
}
