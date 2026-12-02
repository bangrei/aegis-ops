import { Module, forwardRef } from "@nestjs/common";
import { DbModule } from "../db/db.module";
import { MeModule } from "../me/me.module";
import { JobsModule } from "../jobs/jobs.module";
import { RemindersController } from "./reminders.controller";
import { RemindersService } from "./reminders.service";

@Module({
  imports: [DbModule, MeModule, forwardRef(() => JobsModule)],
  controllers: [RemindersController],
  providers: [RemindersService],
  exports: [RemindersService],
})
export class RemindersModule {}
