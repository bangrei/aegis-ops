import { Controller, Get, Post, Req, UseGuards } from "@nestjs/common";
import { Request } from "express";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { TenantUserService } from "../auth/tenant-user";
import type { AuthUser } from "../me/me.service";
import { RemindersService } from "./reminders.service";
import { ReminderJobsService } from "../jobs/reminder-jobs.service";

@Controller("reminders")
@UseGuards(JwtAuthGuard)
export class RemindersController {
  constructor(
    private readonly reminders: RemindersService,
    private readonly jobs: ReminderJobsService,
    private readonly tenants: TenantUserService,
  ) {}

  @Get()
  async list(@Req() req: Request) {
    const ctx = await this.tenants.resolve(req.user as AuthUser);
    return this.reminders.listRecent(ctx.tenantId);
  }

  @Post("sweep")
  async sweep(@Req() req: Request) {
    const ctx = await this.tenants.resolve(req.user as AuthUser);
    this.tenants.assertCanWrite(ctx);
    const job = await this.jobs.enqueueSweep({ tenantId: ctx.tenantId });
    return { queued: true, job };
  }
}
