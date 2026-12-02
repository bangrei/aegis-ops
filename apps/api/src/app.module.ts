import { Module } from "@nestjs/common";
import { HealthController } from "./health/health.controller";
import { HealthService } from "./health/health.service";
import { DbModule } from "./db/db.module";
import { AuthModule } from "./auth/auth.module";
import { JobsModule } from "./jobs/jobs.module";
import { MeModule } from "./me/me.module";

@Module({
  imports: [DbModule, AuthModule, JobsModule, MeModule],
  controllers: [HealthController],
  providers: [HealthService],
})
export class AppModule {}
