import { Inject, Injectable } from "@nestjs/common";
import { Queue } from "bullmq";

export type AuditExportJobData = {
  exportId: string;
  tenantId: string;
};

@Injectable()
export class ExportJobsService {
  constructor(
    @Inject("EXPORT_QUEUE") private readonly exportQueue: Queue,
  ) {}

  async enqueueAuditExport(data: AuditExportJobData) {
    const job = await this.exportQueue.add("export", data, {
      attempts: 3,
      backoff: { type: "exponential", delay: 2000 },
      removeOnComplete: 100,
      removeOnFail: 50,
    });
    return { id: job.id, name: job.name, queue: "audit-export" };
  }
}
