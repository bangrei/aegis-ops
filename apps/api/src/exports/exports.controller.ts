import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from "@nestjs/common";
import { Request, Response } from "express";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { TenantUserService } from "../auth/tenant-user";
import type { AuthUser } from "../me/me.service";
import { ExportsService } from "./exports.service";
import { ExportJobsService } from "../jobs/export-jobs.service";

@Controller("exports")
export class ExportsController {
  constructor(
    private readonly exports: ExportsService,
    private readonly jobs: ExportJobsService,
    private readonly tenants: TenantUserService,
  ) {}

  @Get()
  @UseGuards(JwtAuthGuard)
  async list(@Req() req: Request) {
    const ctx = await this.tenants.resolve(req.user as AuthUser);
    return this.exports.list(ctx);
  }

  @Get("download")
  async downloadByToken(
    @Query("token") token: string | undefined,
    @Res() res: Response,
  ) {
    if (!token?.trim()) {
      res.status(400).json({ message: "token is required" });
      return;
    }
    const file = await this.exports.openDownloadByToken(token.trim());
    res.setHeader("Content-Type", file.mimeType);
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${file.filename}"`,
    );
    if (file.contentSha256) {
      res.setHeader("X-Content-SHA256", file.contentSha256);
    }
    file.stream.pipe(res);
  }

  @Get(":id")
  @UseGuards(JwtAuthGuard)
  async get(@Req() req: Request, @Param("id") id: string) {
    const ctx = await this.tenants.resolve(req.user as AuthUser);
    return this.exports.get(ctx, id);
  }

  @Get(":id/download")
  @UseGuards(JwtAuthGuard)
  async downloadAuthed(
    @Req() req: Request,
    @Param("id") id: string,
    @Res() res: Response,
  ) {
    const ctx = await this.tenants.resolve(req.user as AuthUser);
    const file = await this.exports.openDownloadAuthed(ctx, id);
    res.setHeader("Content-Type", file.mimeType);
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${file.filename}"`,
    );
    if (file.contentSha256) {
      res.setHeader("X-Content-SHA256", file.contentSha256);
    }
    file.stream.pipe(res);
  }

  @Post()
  @UseGuards(JwtAuthGuard)
  async create(
    @Req() req: Request,
    @Body() body: { frameworkCode?: string | null },
  ) {
    const ctx = await this.tenants.resolve(req.user as AuthUser);
    // Auditors may export (read-only + export per blueprint)
    const created = await this.exports.create(ctx, body);
    await this.jobs.enqueueAuditExport({
      exportId: created.exportId,
      tenantId: ctx.tenantId,
    });
    return this.exports.get(ctx, created.exportId);
  }
}
