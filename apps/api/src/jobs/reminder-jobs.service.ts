import { Inject, Injectable } from "@nestjs/common";
import { Queue } from "bullmq";

export type ReminderSweepJobData = {
  tenantId?: string;
};

@Injectable()
export class ReminderJobsService {
  constructor(
    @Inject("REMINDER_QUEUE") private readonly reminderQueue: Queue,
  ) {}

  async enqueueSweep(data: ReminderSweepJobData = {}) {
    const job = await this.reminderQueue.add("overdue-sweep", data, {
      attempts: 2,
      removeOnComplete: 50,
      removeOnFail: 25,
    });
    return { id: job.id, name: job.name, queue: "reminders" };
  }

  async ensureRepeatableSweep() {
    await this.reminderQueue.add(
      "overdue-sweep",
      {},
      {
        repeat: { every: 60 * 60 * 1000 },
        jobId: "overdue-sweep-hourly",
        removeOnComplete: 20,
        removeOnFail: 20,
      },
    );
  }
}
