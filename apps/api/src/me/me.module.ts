import { Module } from "@nestjs/common";
import { DbModule } from "../db/db.module";
import { TenantsController } from "../tenants/tenants.controller";
import { MeController } from "./me.controller";
import { MeService } from "./me.service";

@Module({
  imports: [DbModule],
  controllers: [MeController, TenantsController],
  providers: [MeService],
  exports: [MeService],
})
export class MeModule {}
