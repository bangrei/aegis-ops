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

@Module({
  imports: [
    DbModule,
    AuthModule,
    JobsModule,
    MeModule,
    ControlsModule,
    EvidenceModule,
    DashboardModule,
    UsersModule,
  ],
  controllers: [HealthController],
  providers: [HealthService],
})
export class AppModule {}
