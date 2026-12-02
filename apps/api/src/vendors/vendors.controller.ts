import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from "@nestjs/common";
import { Request } from "express";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { TenantUserService } from "../auth/tenant-user";
import type { AuthUser } from "../me/me.service";
import { VendorsService } from "./vendors.service";

@Controller("vendors")
@UseGuards(JwtAuthGuard)
export class VendorsController {
  constructor(
    private readonly vendors: VendorsService,
    private readonly tenants: TenantUserService,
  ) {}

  @Get()
  async list(@Req() req: Request, @Query("status") status?: string) {
    const ctx = await this.tenants.resolve(req.user as AuthUser);
    return this.vendors.list(ctx, status);
  }

  @Get(":id")
  async get(@Req() req: Request, @Param("id") id: string) {
    const ctx = await this.tenants.resolve(req.user as AuthUser);
    return this.vendors.get(ctx, id);
  }

  @Post()
  async create(
    @Req() req: Request,
    @Body()
    body: {
      name: string;
      status?: string;
      contactEmail?: string | null;
      website?: string | null;
      notes?: string | null;
      questionnaireUri?: string | null;
    },
  ) {
    const ctx = await this.tenants.resolve(req.user as AuthUser);
    this.tenants.assertCanWrite(ctx);
    return this.vendors.create(ctx, body);
  }

  @Patch(":id")
  async update(
    @Req() req: Request,
    @Param("id") id: string,
    @Body()
    body: {
      name?: string;
      status?: string;
      contactEmail?: string | null;
      website?: string | null;
      notes?: string | null;
      questionnaireUri?: string | null;
    },
  ) {
    const ctx = await this.tenants.resolve(req.user as AuthUser);
    this.tenants.assertCanWrite(ctx);
    return this.vendors.update(ctx, id, body);
  }

  @Delete(":id")
  async remove(@Req() req: Request, @Param("id") id: string) {
    const ctx = await this.tenants.resolve(req.user as AuthUser);
    this.tenants.assertCanWrite(ctx);
    return this.vendors.remove(ctx, id);
  }

  @Post(":id/evidence")
  async attachEvidence(
    @Req() req: Request,
    @Param("id") id: string,
    @Body() body: { evidenceId: string; label?: string | null },
  ) {
    const ctx = await this.tenants.resolve(req.user as AuthUser);
    this.tenants.assertCanWrite(ctx);
    return this.vendors.attachEvidence(ctx, id, body);
  }

  @Delete(":id/evidence/:evidenceId")
  async detachEvidence(
    @Req() req: Request,
    @Param("id") id: string,
    @Param("evidenceId") evidenceId: string,
  ) {
    const ctx = await this.tenants.resolve(req.user as AuthUser);
    this.tenants.assertCanWrite(ctx);
    return this.vendors.detachEvidence(ctx, id, evidenceId);
  }
}
