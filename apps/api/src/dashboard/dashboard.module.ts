import { Module } from "@nestjs/common";
import { DbModule } from "../db/db.module";
import { MeModule } from "../me/me.module";
import { DashboardController } from "./dashboard.controller";
import { DashboardService } from "./dashboard.service";

@Module({
  imports: [DbModule, MeModule],
  controllers: [DashboardController],
  providers: [DashboardService],
})
export class DashboardModule {}

