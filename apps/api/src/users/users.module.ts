import { Module } from "@nestjs/common";
import { DbModule } from "../db/db.module";
import { MeModule } from "../me/me.module";
import { UsersController } from "./users.controller";

@Module({
  imports: [DbModule, MeModule],
  controllers: [UsersController],
})
export class UsersModule {}

