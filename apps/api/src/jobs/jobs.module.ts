import { Module, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { Queue, Worker } from "bullmq";
import IORedis from "ioredis";
import { JobsController } from "./jobs.controller";

@Module({
  controllers: [JobsController],
  providers: [
    {
      provide: "REDIS_CONNECTION",
      useFactory: () =>
        new IORedis(process.env.REDIS_URL ?? "redis://localhost:6379", {
          maxRetriesPerRequest: null,
        }),
    },
    {
      provide: "EXPORT_QUEUE",
      inject: ["REDIS_CONNECTION"],
      useFactory: (connection: IORedis) =>
        new Queue("audit-export", { connection }),
    },
  ],
  exports: ["EXPORT_QUEUE"],
})
export class JobsModule implements OnModuleInit, OnModuleDestroy {
  private worker?: Worker;

  constructor() {}

  onModuleInit() {
    const connection = new IORedis(
      process.env.REDIS_URL ?? "redis://localhost:6379",
      { maxRetriesPerRequest: null },
    );
    this.worker = new Worker(
      "audit-export",
      async (job) => {
        // Scaffold stub: real ZIP + signed URL lands in a later PR
        return {
          jobId: job.id,
          tenantId: job.data.tenantId,
          status: "queued-stub",
          message: "Export worker scaffold received job",
        };
      },
      { connection },
    );
  }

  async onModuleDestroy() {
    await this.worker?.close();
  }
}
