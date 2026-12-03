import { Module } from "@nestjs/common";
import { DbModule } from "../db/db.module";
import { MeModule } from "../me/me.module";
import { BillingModule } from "../billing/billing.module";
import { DemoSeedService } from "./demo-seed.service";
import { EvidenceController } from "./evidence.controller";
import { EvidenceService } from "./evidence.service";

@Module({
  imports: [DbModule, MeModule, BillingModule],
  controllers: [EvidenceController],
  providers: [EvidenceService, DemoSeedService],
})
export class EvidenceModule {}

