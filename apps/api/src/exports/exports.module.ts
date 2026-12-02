import { Module, forwardRef } from "@nestjs/common";
import { DbModule } from "../db/db.module";
import { MeModule } from "../me/me.module";
import { JobsModule } from "../jobs/jobs.module";
import { BillingModule } from "../billing/billing.module";
import { ExportsController } from "./exports.controller";
import { ExportsService } from "./exports.service";

@Module({
  imports: [DbModule, MeModule, BillingModule, forwardRef(() => JobsModule)],
  controllers: [ExportsController],
  providers: [ExportsService],
  exports: [ExportsService],
})
export class ExportsModule {}
