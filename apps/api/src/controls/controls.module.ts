import { Module } from "@nestjs/common";
import { DbModule } from "../db/db.module";
import { MeModule } from "../me/me.module";
import { ControlsController } from "./controls.controller";
import { ControlsService } from "./controls.service";

@Module({
  imports: [DbModule, MeModule],
  controllers: [ControlsController],
  providers: [ControlsService],
})
export class ControlsModule {}

