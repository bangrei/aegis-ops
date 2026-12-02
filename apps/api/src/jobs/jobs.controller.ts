import { Body, Controller, Inject, Post, UseGuards } from "@nestjs/common";
import { Queue } from "bullmq";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";

@Controller("jobs")
export class JobsController {
  constructor(@Inject("EXPORT_QUEUE") private readonly exportQueue: Queue) {}

  @Post("audit-export")
  @UseGuards(JwtAuthGuard)
  async enqueueExport(@Body() body: { tenantId?: string }) {
    const tenantId = body.tenantId ?? "11111111-1111-1111-1111-111111111111";
    const job = await this.exportQueue.add("export", { tenantId });
    return { id: job.id, name: job.name, queue: "audit-export" };
  }
}
