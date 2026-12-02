import { Module } from "@nestjs/common";
import { DbModule } from "../db/db.module";
import { MeModule } from "../me/me.module";
import { EvidenceController } from "./evidence.controller";
import { EvidenceService } from "./evidence.service";

@Module({
  imports: [DbModule, MeModule],
  controllers: [EvidenceController],
  providers: [EvidenceService],
})
export class EvidenceModule {}

