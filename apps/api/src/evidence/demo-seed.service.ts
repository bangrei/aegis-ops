import { Injectable, Logger, OnModuleInit } from "@nestjs/common";
import { access, mkdir, writeFile } from "fs/promises";
import path from "path";
import { absoluteEvidencePath, evidenceRoot, sha256 } from "./evidence.storage";

/** Must match db/init/006_demo_pack.sql + infra/demo-evidence sample. */
const DEMO_STORAGE_KEY =
  "11111111-1111-1111-1111-111111111111/22222222-2222-2222-2222-222222222201/privacy-notice-acme-2026.md";

const DEMO_CONTENT = `# Acme Compliance Co — Privacy Notice (demo)

Last updated: 2026-01-15

This sample document is seed data for Aegis Ops design-partner demos.
It stands in for a published customer/employee privacy notice (GDPR-03).

## Controller

Acme Compliance Co (demo tenant)

## Categories of data

- Account and contact details for customers
- Employee HR records (limited set)
- Website analytics (pseudonymised)

## Lawful bases

Contract performance, legitimate interests, and consent where required.

## Retention

See the internal retention schedule (GDPR-07). Default customer records: 7 years.

## Contact

privacy@acme.example
`;

@Injectable()
export class DemoSeedService implements OnModuleInit {
  private readonly logger = new Logger(DemoSeedService.name);

  async onModuleInit() {
    const buffer = Buffer.from(DEMO_CONTENT, "utf8");
    const digest = sha256(buffer);
    const expected =
      "03cfc0ab91d009795d619b266b3f133ab0e93b975f95fbddf066dc8256800a30";
    if (digest !== expected) {
      this.logger.warn(
        `Demo evidence content hash drifted (got ${digest}); update 006_demo_pack.sql`,
      );
    }

    const abs = absoluteEvidencePath(DEMO_STORAGE_KEY);
    try {
      await access(abs);
      return;
    } catch {
      // write below
    }

    await mkdir(path.dirname(abs), { recursive: true });
    await writeFile(abs, buffer);
    this.logger.log(
      `Wrote demo evidence blob under ${evidenceRoot()} (${DEMO_STORAGE_KEY})`,
    );
  }
}
