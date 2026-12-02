import { Module } from "@nestjs/common";
import { HealthController } from "./health/health.controller";
import { HealthService } from "./health/health.service";
import { DbModule } from "./db/db.module";
import { AuthModule } from "./auth/auth.module";
import { JobsModule } from "./jobs/jobs.module";
import { MeModule } from "./me/me.module";
import { ControlsModule } from "./controls/controls.module";
import { EvidenceModule } from "./evidence/evidence.module";
import { DashboardModule } from "./dashboard/dashboard.module";
import { UsersModule } from "./users/users.module";
import { ExportsModule } from "./exports/exports.module";
import { VendorsModule } from "./vendors/vendors.module";
import { RemindersModule } from "./reminders/reminders.module";
import { BillingModule } from "./billing/billing.module";

@Module({
  imports: [
    DbModule,
    AuthModule,
    MeModule,
    JobsModule,
    ControlsModule,
    EvidenceModule,
    DashboardModule,
    UsersModule,
    ExportsModule,
    VendorsModule,
    RemindersModule,
    BillingModule,
  ],
  controllers: [HealthController],
  providers: [HealthService],
})
export class AppModule {}
