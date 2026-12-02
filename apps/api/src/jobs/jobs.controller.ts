import { Body, Controller, Post, Req, UseGuards } from "@nestjs/common";
import { Request } from "express";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { TenantUserService } from "../auth/tenant-user";
import type { AuthUser } from "../me/me.service";
import { ExportsService } from "../exports/exports.service";
import { ExportJobsService } from "./export-jobs.service";
import { ReminderJobsService } from "./reminder-jobs.service";

/**
 * Compatibility + ops endpoints. Prefer POST /exports for new clients.
 */
@Controller("jobs")
@UseGuards(JwtAuthGuard)
export class JobsController {
  constructor(
    private readonly exports: ExportsService,
    private readonly exportJobs: ExportJobsService,
    private readonly reminderJobs: ReminderJobsService,
    private readonly tenants: TenantUserService,
  ) {}

  @Post("audit-export")
  async enqueueExport(
    @Req() req: Request,
    @Body() body: { frameworkCode?: string | null },
  ) {
    const ctx = await this.tenants.resolve(req.user as AuthUser);
    const created = await this.exports.create(ctx, body);
    const job = await this.exportJobs.enqueueAuditExport({
      exportId: created.exportId,
      tenantId: ctx.tenantId,
    });
    return {
      id: job.id,
      name: job.name,
      queue: job.queue,
      export: created.export,
    };
  }

  @Post("reminders/sweep")
  async enqueueReminderSweep(@Req() req: Request) {
    const ctx = await this.tenants.resolve(req.user as AuthUser);
    this.tenants.assertCanWrite(ctx);
    return this.reminderJobs.enqueueSweep({ tenantId: ctx.tenantId });
  }
}
