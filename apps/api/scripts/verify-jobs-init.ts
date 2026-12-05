/**
 * Proves JobsWorkersService receives constructor deps under `tsx` via explicit
 * `@Inject` (tsx/esbuild does not emit design:paramtypes). App `start:dev`
 * itself uses tsc-watch → node so controllers do not need that workaround.
 * Does not require Redis/Postgres: onModuleInit is stubbed after DI is checked
 * so BullMQ never connects.
 *
 * Full listen still needs Redis + Postgres (see README / docker compose).
 */
import "reflect-metadata";
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ExportsService } from "../src/exports/exports.service";
import { RemindersService } from "../src/reminders/reminders.service";
import { ReminderJobsService } from "../src/jobs/reminder-jobs.service";
import { JobsWorkersService } from "../src/jobs/jobs-workers.service";

@Module({
  providers: [
    {
      provide: ExportsService,
      useValue: { processExport: async () => undefined },
    },
    {
      provide: RemindersService,
      useValue: { sweepOverdue: async () => ({ notified: 0 }) },
    },
    {
      provide: ReminderJobsService,
      useValue: { ensureRepeatableSweep: async () => undefined },
    },
    JobsWorkersService,
  ],
})
class VerifyJobsModule {}

async function main() {
  const originalInit = JobsWorkersService.prototype.onModuleInit;
  JobsWorkersService.prototype.onModuleInit = async function (
    this: JobsWorkersService,
  ) {
    const self = this as unknown as {
      exportsService?: unknown;
      remindersService?: unknown;
      reminderJobs?: unknown;
    };
    if (!self.exportsService || !self.remindersService || !self.reminderJobs) {
      throw new Error(
        "VERIFY_FAIL JobsWorkersService missing injected deps (tsx DI broken)",
      );
    }
    console.log("VERIFY_OK JobsWorkersService deps injected; skipping Redis workers");
  };

  try {
    const app = await NestFactory.createApplicationContext(VerifyJobsModule, {
      logger: ["error", "warn"],
    });
    await app.close();
    console.log("VERIFY_OK jobs module init path completed");
  } finally {
    JobsWorkersService.prototype.onModuleInit = originalInit;
  }
}

main().catch((err) => {
  console.error("VERIFY_FAIL", err);
  process.exit(1);
});
