import { Module } from "@nestjs/common";
import { DbModule } from "../db/db.module";
import { MeModule } from "../me/me.module";
import { VendorsController } from "./vendors.controller";
import { VendorsService } from "./vendors.service";

@Module({
  imports: [DbModule, MeModule],
  controllers: [VendorsController],
  providers: [VendorsService],
  exports: [VendorsService],
})
export class VendorsModule {}
