import {
  Module,
  OnModuleDestroy,
  OnModuleInit,
  forwardRef,
  Logger,
} from "@nestjs/common";
import { ModuleRef } from "@nestjs/core";
import { Queue, Worker } from "bullmq";
import IORedis from "ioredis";
import { JobsController } from "./jobs.controller";
import { ExportJobsService } from "./export-jobs.service";
import { ReminderJobsService } from "./reminder-jobs.service";
import { ExportsModule } from "../exports/exports.module";
import { RemindersModule } from "../reminders/reminders.module";
import { MeModule } from "../me/me.module";
import { ExportsService } from "../exports/exports.service";
import { RemindersService } from "../reminders/reminders.service";

function redisConnection() {
  return new IORedis(process.env.REDIS_URL ?? "redis://localhost:6379", {
    maxRetriesPerRequest: null,
  });
}

@Module({
  imports: [
    MeModule,
    forwardRef(() => ExportsModule),
    forwardRef(() => RemindersModule),
  ],
  controllers: [JobsController],
  providers: [
    {
      provide: "REDIS_CONNECTION",
      useFactory: () => redisConnection(),
    },
    {
      provide: "EXPORT_QUEUE",
      inject: ["REDIS_CONNECTION"],
      useFactory: (connection: IORedis) =>
        new Queue("audit-export", { connection }),
    },
    {
      provide: "REMINDER_QUEUE",
      inject: ["REDIS_CONNECTION"],
      useFactory: (connection: IORedis) =>
        new Queue("reminders", { connection }),
    },
    ExportJobsService,
    ReminderJobsService,
  ],
  exports: [
    "EXPORT_QUEUE",
    "REMINDER_QUEUE",
    ExportJobsService,
    ReminderJobsService,
  ],
})
export class JobsModule implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(JobsModule.name);
  private exportWorker?: Worker;
  private reminderWorker?: Worker;
  private redis?: IORedis;

  constructor(private readonly moduleRef: ModuleRef) {}

  async onModuleInit() {
    this.redis = redisConnection();
    const exportsService = this.moduleRef.get(ExportsService, {
      strict: false,
    });
    const remindersService = this.moduleRef.get(RemindersService, {
      strict: false,
    });
    const reminderJobs = this.moduleRef.get(ReminderJobsService, {
      strict: false,
    });

    this.exportWorker = new Worker(
      "audit-export",
      async (job) => {
        const { exportId, tenantId } = job.data as {
          exportId: string;
          tenantId: string;
        };
        this.logger.log(`Processing audit export ${exportId}`);
        await exportsService.processExport(exportId, tenantId);
        return { exportId, tenantId, status: "ready" };
      },
      { connection: this.redis },
    );

    this.reminderWorker = new Worker(
      "reminders",
      async (job) => {
        const data = (job.data ?? {}) as { tenantId?: string };
        this.logger.log(`Processing reminder sweep job ${job.id}`);
        return remindersService.sweepOverdue(data.tenantId);
      },
      { connection: this.redis.duplicate() },
    );

    this.exportWorker.on("failed", (job, err) => {
      this.logger.error(
        `Export job ${job?.id} failed: ${err.message}`,
        err.stack,
      );
    });
    this.reminderWorker.on("failed", (job, err) => {
      this.logger.error(
        `Reminder job ${job?.id} failed: ${err.message}`,
        err.stack,
      );
    });

    try {
      await reminderJobs.ensureRepeatableSweep();
    } catch (err) {
      this.logger.warn(
        `Could not register repeatable reminder sweep: ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
    }
  }

  async onModuleDestroy() {
    await this.exportWorker?.close();
    await this.reminderWorker?.close();
    await this.redis?.quit();
  }
}
