import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from "@nestjs/common";
import { createReadStream } from "fs";
import { randomBytes, randomUUID } from "crypto";
import { DbService } from "../db/db.service";
import type { TenantContext } from "../auth/tenant-user";
import { EntitlementsService } from "../billing/entitlements.service";
import { absoluteExportPath } from "./export.storage";
import { buildAuditZip } from "./export.builder";

const DOWNLOAD_TTL_MS = 24 * 60 * 60 * 1000;

@Injectable()
export class ExportsService {
  constructor(
    private readonly db: DbService,
    private readonly entitlements: EntitlementsService,
  ) {}

  private publicApiBase(): string {
    return process.env.API_PUBLIC_URL ?? "http://localhost:4000";
  }

  private mapRow(row: {
    id: string;
    status: string;
    framework_code: string | null;
    content_sha256: string | null;
    byte_size: string | null;
    download_token: string | null;
    download_expires_at: Date | null;
    error_message: string | null;
    created_at: Date;
    completed_at: Date | null;
  }) {
    const expires = row.download_expires_at
      ? new Date(row.download_expires_at)
      : null;
    const tokenValid =
      row.status === "ready" &&
      row.download_token &&
      expires &&
      expires.getTime() > Date.now();

    return {
      id: row.id,
      status: row.status,
      frameworkCode: row.framework_code,
      contentSha256: row.content_sha256,
      byteSize: row.byte_size ? Number(row.byte_size) : null,
      downloadUrl: tokenValid
        ? `${this.publicApiBase()}/exports/download?token=${row.download_token}`
        : null,
      downloadExpiresAt: expires ? expires.toISOString() : null,
      errorMessage: row.error_message,
      createdAt: new Date(row.created_at).toISOString(),
      completedAt: row.completed_at
        ? new Date(row.completed_at).toISOString()
        : null,
    };
  }

  async list(ctx: TenantContext) {
    return this.db.withTenant(ctx.tenantId, async (client) => {
      const result = await client.query(
        `SELECT id, status, framework_code, content_sha256, byte_size,
                download_token, download_expires_at, error_message,
                created_at, completed_at
         FROM audit_exports
         WHERE tenant_id = $1
         ORDER BY created_at DESC
         LIMIT 50`,
        [ctx.tenantId],
      );
      return { exports: result.rows.map((r) => this.mapRow(r)) };
    });
  }

  async get(ctx: TenantContext, id: string) {
    return this.db.withTenant(ctx.tenantId, async (client) => {
      const result = await client.query(
        `SELECT id, status, framework_code, content_sha256, byte_size,
                download_token, download_expires_at, error_message,
                created_at, completed_at
         FROM audit_exports
         WHERE tenant_id = $1 AND id = $2`,
        [ctx.tenantId, id],
      );
      const row = result.rows[0];
      if (!row) throw new NotFoundException("Export not found");
      return { export: this.mapRow(row) };
    });
  }

  async create(
    ctx: TenantContext,
    body: { frameworkCode?: string | null },
  ): Promise<{ export: ReturnType<ExportsService["mapRow"]>; exportId: string }> {
    const exportId = randomUUID();
    const frameworkCode = body.frameworkCode?.trim() || null;
    await this.entitlements.assertMultiFrameworkExport(ctx, frameworkCode);

    await this.db.withTenant(ctx.tenantId, async (client) => {
      if (frameworkCode) {
        const fw = await client.query(
          `SELECT id FROM frameworks WHERE tenant_id = $1 AND code = $2`,
          [ctx.tenantId, frameworkCode],
        );
        if (!fw.rows[0]) {
          throw new BadRequestException(`Unknown framework: ${frameworkCode}`);
        }
      }

      await client.query(
        `INSERT INTO audit_exports (
           id, tenant_id, status, framework_code, created_by
         ) VALUES ($1, $2, 'pending', $3, $4)`,
        [exportId, ctx.tenantId, frameworkCode, ctx.userId],
      );

      await client.query(
        `INSERT INTO audit_events (tenant_id, actor_user_id, action, entity_type, entity_id, payload)
         VALUES ($1, $2, 'export.enqueue', 'audit_export', $3, $4::jsonb)`,
        [
          ctx.tenantId,
          ctx.userId,
          exportId,
          JSON.stringify({ frameworkCode }),
        ],
      );
    });

    const result = await this.get(ctx, exportId);
    return { export: result.export, exportId };
  }

  async processExport(exportId: string, tenantId: string) {
    await this.db.withTenant(tenantId, async (client) => {
      const current = await client.query<{
        id: string;
        status: string;
        framework_code: string | null;
      }>(
        `SELECT id, status, framework_code
         FROM audit_exports WHERE tenant_id = $1 AND id = $2`,
        [tenantId, exportId],
      );
      const row = current.rows[0];
      if (!row) throw new Error(`Export ${exportId} not found`);
      if (row.status === "ready") return;

      await client.query(
        `UPDATE audit_exports SET status = 'processing' WHERE id = $1 AND tenant_id = $2`,
        [exportId, tenantId],
      );

      try {
        const built = await buildAuditZip({
          client,
          tenantId,
          exportId,
          frameworkCode: row.framework_code,
        });
        const token = randomBytes(32).toString("hex");
        const expires = new Date(Date.now() + DOWNLOAD_TTL_MS);

        await client.query(
          `UPDATE audit_exports SET
             status = 'ready',
             storage_key = $3,
             content_sha256 = $4,
             byte_size = $5,
             download_token = $6,
             download_expires_at = $7,
             manifest = $8::jsonb,
             error_message = NULL,
             completed_at = now()
           WHERE id = $1 AND tenant_id = $2`,
          [
            exportId,
            tenantId,
            built.storageKey,
            built.contentSha256,
            built.byteSize,
            token,
            expires,
            JSON.stringify(built.manifest),
          ],
        );

        await client.query(
          `INSERT INTO audit_events (tenant_id, actor_user_id, action, entity_type, entity_id, payload)
           VALUES ($1, NULL, 'export.ready', 'audit_export', $2, $3::jsonb)`,
          [
            tenantId,
            exportId,
            JSON.stringify({
              sha256: built.contentSha256,
              byteSize: built.byteSize,
            }),
          ],
        );
      } catch (err) {
        const message = err instanceof Error ? err.message : "Export failed";
        await client.query(
          `UPDATE audit_exports SET
             status = 'failed',
             error_message = $3,
             completed_at = now()
           WHERE id = $1 AND tenant_id = $2`,
          [exportId, tenantId, message],
        );
        throw err;
      }
    });
  }

  async openDownloadByToken(token: string) {
    // Token lookup spans tenants — use pool without RLS GUC first, then set.
    const lookup = await this.db.pool.query<{
      id: string;
      tenant_id: string;
      storage_key: string | null;
      download_expires_at: Date | null;
      status: string;
      content_sha256: string | null;
    }>(
      `SELECT id, tenant_id, storage_key, download_expires_at, status, content_sha256
       FROM audit_exports
       WHERE download_token = $1`,
      [token],
    );
    const row = lookup.rows[0];
    if (!row || row.status !== "ready" || !row.storage_key) {
      throw new NotFoundException("Export download not found");
    }
    if (
      !row.download_expires_at ||
      new Date(row.download_expires_at).getTime() < Date.now()
    ) {
      throw new BadRequestException("Download link expired");
    }

    const abs = absoluteExportPath(row.storage_key);
    return {
      stream: createReadStream(abs),
      filename: `aegis-audit-${row.id.slice(0, 8)}.zip`,
      mimeType: "application/zip",
      contentSha256: row.content_sha256,
    };
  }

  async openDownloadAuthed(ctx: TenantContext, id: string) {
    return this.db.withTenant(ctx.tenantId, async (client) => {
      const result = await client.query<{
        storage_key: string | null;
        status: string;
        content_sha256: string | null;
      }>(
        `SELECT storage_key, status, content_sha256
         FROM audit_exports WHERE tenant_id = $1 AND id = $2`,
        [ctx.tenantId, id],
      );
      const row = result.rows[0];
      if (!row) throw new NotFoundException("Export not found");
      if (row.status !== "ready" || !row.storage_key) {
        throw new BadRequestException("Export is not ready for download");
      }
      return {
        stream: createReadStream(absoluteExportPath(row.storage_key)),
        filename: `aegis-audit-${id.slice(0, 8)}.zip`,
        mimeType: "application/zip",
        contentSha256: row.content_sha256,
      };
    });
  }
}
