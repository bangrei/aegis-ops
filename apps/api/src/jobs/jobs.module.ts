import { Module, forwardRef } from "@nestjs/common";
import { Queue } from "bullmq";
import IORedis from "ioredis";
import { JobsController } from "./jobs.controller";
import { ExportJobsService } from "./export-jobs.service";
import { ReminderJobsService } from "./reminder-jobs.service";
import { JobsWorkersService } from "./jobs-workers.service";
import { ExportsModule } from "../exports/exports.module";
import { RemindersModule } from "../reminders/reminders.module";
import { MeModule } from "../me/me.module";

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
    JobsWorkersService,
  ],
  exports: [
    "EXPORT_QUEUE",
    "REMINDER_QUEUE",
    ExportJobsService,
    ReminderJobsService,
  ],
})
export class JobsModule {}
