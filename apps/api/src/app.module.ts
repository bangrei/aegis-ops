import { Module } from "@nestjs/common";
import { HealthController } from "./health/health.controller";
import { HealthService } from "./health/health.service";
import { DbModule } from "./db/db.module";
import { AuthModule } from "./auth/auth.module";
import { TenantsController } from "./tenants/tenants.controller";
import { JobsModule } from "./jobs/jobs.module";

@Module({
  imports: [DbModule, AuthModule, JobsModule],
  controllers: [HealthController, TenantsController],
  providers: [HealthService],
})
export class AppModule {}
