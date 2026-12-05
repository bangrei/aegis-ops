import {
  Inject,
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
  forwardRef,
} from "@nestjs/common";
import { Worker } from "bullmq";
import IORedis from "ioredis";
import { ExportsService } from "../exports/exports.service";
import { RemindersService } from "../reminders/reminders.service";
import { ReminderJobsService } from "./reminder-jobs.service";

function redisConnection() {
  return new IORedis(process.env.REDIS_URL ?? "redis://localhost:6379", {
    maxRetriesPerRequest: null,
  });
}

/** BullMQ workers: injectable provider so ctor deps resolve under tsx (no design:paramtypes). */
@Injectable()
export class JobsWorkersService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(JobsWorkersService.name);
  private exportWorker?: Worker;
  private reminderWorker?: Worker;
  private redis?: IORedis;

  constructor(
    @Inject(forwardRef(() => ExportsService))
    private readonly exportsService: ExportsService,
    @Inject(forwardRef(() => RemindersService))
    private readonly remindersService: RemindersService,
    @Inject(ReminderJobsService)
    private readonly reminderJobs: ReminderJobsService,
  ) {}

  async onModuleInit() {
    this.redis = redisConnection();

    this.exportWorker = new Worker(
      "audit-export",
      async (job) => {
        const { exportId, tenantId } = job.data as {
          exportId: string;
          tenantId: string;
        };
        this.logger.log(`Processing audit export ${exportId}`);
        await this.exportsService.processExport(exportId, tenantId);
        return { exportId, tenantId, status: "ready" };
      },
      { connection: this.redis },
    );

    this.reminderWorker = new Worker(
      "reminders",
      async (job) => {
        const data = (job.data ?? {}) as { tenantId?: string };
        this.logger.log(`Processing reminder sweep job ${job.id}`);
        return this.remindersService.sweepOverdue(data.tenantId);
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
      await this.reminderJobs.ensureRepeatableSweep();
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
