import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { createReadStream } from "fs";
import { DbService } from "../db/db.service";
import type { TenantContext } from "../auth/tenant-user";
import { EntitlementsService } from "../billing/entitlements.service";
import {
  absoluteEvidencePath,
  retentionUntil,
  storeEvidenceFile,
} from "./evidence.storage";
import { randomUUID } from "crypto";

const RETENTION = new Set(["1y", "3y", "7y", "10y", "indefinite"]);
const MAX_BYTES = Number(process.env.EVIDENCE_MAX_BYTES ?? 15 * 1024 * 1024);

@Injectable()
export class EvidenceService {
  constructor(
    private readonly db: DbService,
    private readonly entitlements: EntitlementsService,
  ) {}

  private mapRow(e: {
    id: string;
    kind: string;
    title: string;
    uri: string | null;
    content_sha256: string | null;
    original_filename: string | null;
    mime_type: string | null;
    byte_size: string | null;
    retention_policy: string;
    retained_until: Date | null;
    legal_hold: boolean;
    control_id: string | null;
    control_code: string | null;
    control_title: string | null;
    created_at: Date;
    created_by: string | null;
    creator_email: string | null;
  }) {
    return {
      id: e.id,
      kind: e.kind,
      title: e.title,
      uri: e.uri,
      contentSha256: e.content_sha256,
      originalFilename: e.original_filename,
      mimeType: e.mime_type,
      byteSize: e.byte_size ? Number(e.byte_size) : null,
      retentionPolicy: e.retention_policy,
      retainedUntil: e.retained_until
        ? new Date(e.retained_until).toISOString()
        : null,
      legalHold: e.legal_hold,
      control: e.control_id
        ? {
            id: e.control_id,
            code: e.control_code,
            title: e.control_title,
          }
        : null,
      createdAt: new Date(e.created_at).toISOString(),
      createdBy: e.created_by
        ? { id: e.created_by, email: e.creator_email }
        : null,
    };
  }

  async list(ctx: TenantContext, controlId?: string) {
    return this.db.withTenant(ctx.tenantId, async (client) => {
      const params: unknown[] = [ctx.tenantId];
      let extra = "";
      if (controlId) {
        params.push(controlId);
        extra = ` AND e.control_id = $${params.length}`;
      }
      const result = await client.query(
        `SELECT e.*, c.code AS control_code, c.title AS control_title,
                u.email AS creator_email
         FROM evidence e
         LEFT JOIN controls c ON c.id = e.control_id
         LEFT JOIN users u ON u.id = e.created_by
         WHERE e.tenant_id = $1 ${extra}
         ORDER BY e.created_at DESC`,
        params,
      );
      return { evidence: result.rows.map((r) => this.mapRow(r)) };
    });
  }

  async get(ctx: TenantContext, id: string) {
    return this.db.withTenant(ctx.tenantId, async (client) => {
      const result = await client.query(
        `SELECT e.*, c.code AS control_code, c.title AS control_title,
                u.email AS creator_email
         FROM evidence e
         LEFT JOIN controls c ON c.id = e.control_id
         LEFT JOIN users u ON u.id = e.created_by
         WHERE e.tenant_id = $1 AND e.id = $2`,
        [ctx.tenantId, id],
      );
      const row = result.rows[0];
      if (!row) throw new NotFoundException("Evidence not found");
      return { evidence: this.mapRow(row) };
    });
  }

  async createFile(
    ctx: TenantContext,
    opts: {
      title: string;
      controlId?: string;
      retentionPolicy?: string;
      legalHold?: boolean;
      file: { originalname: string; mimetype: string; buffer: Buffer; size: number };
    },
  ) {
    if (!opts.file?.buffer?.length) {
      throw new BadRequestException("File is required");
    }
    if (opts.file.size > MAX_BYTES) {
      throw new BadRequestException(
        `File exceeds max size of ${MAX_BYTES} bytes`,
      );
    }
    const retentionPolicy = opts.retentionPolicy ?? "7y";
    if (!RETENTION.has(retentionPolicy)) {
      throw new BadRequestException(`Invalid retention policy`);
    }
    const evidenceId = randomUUID();
    const stored = await storeEvidenceFile({
      tenantId: ctx.tenantId,
      evidenceId,
      originalFilename: opts.file.originalname,
      buffer: opts.file.buffer,
    });
    const retained = retentionUntil(retentionPolicy);

    return this.db.withTenant(ctx.tenantId, async (client) => {
      await this.entitlements.assertCanCreateEvidence(ctx, client);
      if (opts.controlId) {
        const control = await client.query(
          `SELECT id FROM controls WHERE tenant_id = $1 AND id = $2`,
          [ctx.tenantId, opts.controlId],
        );
        if (!control.rows[0]) {
          throw new BadRequestException("Control not found");
        }
      }

      await client.query(
        `INSERT INTO evidence (
           id, tenant_id, control_id, kind, title, uri, content_sha256,
           original_filename, mime_type, byte_size, storage_key,
           retention_policy, retained_until, legal_hold, created_by
         ) VALUES (
           $1,$2,$3,'file',$4,NULL,$5,$6,$7,$8,$9,$10,$11,$12,$13
         )`,
        [
          evidenceId,
          ctx.tenantId,
          opts.controlId ?? null,
          opts.title || opts.file.originalname,
          stored.contentSha256,
          opts.file.originalname,
          opts.file.mimetype || "application/octet-stream",
          opts.file.size,
          stored.storageKey,
          retentionPolicy,
          retained,
          opts.legalHold === true,
          ctx.userId,
        ],
      );

      await client.query(
        `INSERT INTO audit_events (tenant_id, actor_user_id, action, entity_type, entity_id, payload)
         VALUES ($1, $2, 'evidence.upload', 'evidence', $3, $4::jsonb)`,
        [
          ctx.tenantId,
          ctx.userId,
          evidenceId,
          JSON.stringify({
            controlId: opts.controlId ?? null,
            sha256: stored.contentSha256,
            retentionPolicy,
          }),
        ],
      );

      if (opts.controlId) {
        await client.query(
          `UPDATE controls
           SET status = CASE WHEN status = 'open' THEN 'in_progress' ELSE status END
           WHERE tenant_id = $1 AND id = $2 AND status IN ('open', 'evidence_needed')`,
          [ctx.tenantId, opts.controlId],
        );
      }
    });

    return this.get(ctx, evidenceId);
  }

  async createLinkOrNote(
    ctx: TenantContext,
    body: {
      kind: "link" | "note";
      title: string;
      uri?: string;
      controlId?: string;
      retentionPolicy?: string;
      legalHold?: boolean;
    },
  ) {
    if (!body.title?.trim()) {
      throw new BadRequestException("Title is required");
    }
    if (body.kind === "link" && !body.uri?.trim()) {
      throw new BadRequestException("URI is required for link evidence");
    }
    const retentionPolicy = body.retentionPolicy ?? "7y";
    if (!RETENTION.has(retentionPolicy)) {
      throw new BadRequestException(`Invalid retention policy`);
    }
    const retained = retentionUntil(retentionPolicy);
    const evidenceId = randomUUID();

    return this.db.withTenant(ctx.tenantId, async (client) => {
      await this.entitlements.assertCanCreateEvidence(ctx, client);
      if (body.controlId) {
        const control = await client.query(
          `SELECT id FROM controls WHERE tenant_id = $1 AND id = $2`,
          [ctx.tenantId, body.controlId],
        );
        if (!control.rows[0]) {
          throw new BadRequestException("Control not found");
        }
      }

      await client.query(
        `INSERT INTO evidence (
           id, tenant_id, control_id, kind, title, uri, content_sha256,
           retention_policy, retained_until, legal_hold, created_by
         ) VALUES ($1,$2,$3,$4,$5,$6,NULL,$7,$8,$9,$10)`,
        [
          evidenceId,
          ctx.tenantId,
          body.controlId ?? null,
          body.kind,
          body.title.trim(),
          body.uri?.trim() ?? null,
          retentionPolicy,
          retained,
          body.legalHold === true,
          ctx.userId,
        ],
      );

      await client.query(
        `INSERT INTO audit_events (tenant_id, actor_user_id, action, entity_type, entity_id, payload)
         VALUES ($1, $2, 'evidence.create', 'evidence', $3, $4::jsonb)`,
        [
          ctx.tenantId,
          ctx.userId,
          evidenceId,
          JSON.stringify({ kind: body.kind, controlId: body.controlId ?? null }),
        ],
      );
    });

    return this.get(ctx, evidenceId);
  }

  async openDownload(ctx: TenantContext, id: string) {
    return this.db.withTenant(ctx.tenantId, async (client) => {
      const result = await client.query<{
        storage_key: string | null;
        original_filename: string | null;
        mime_type: string | null;
        kind: string;
      }>(
        `SELECT storage_key, original_filename, mime_type, kind
         FROM evidence WHERE tenant_id = $1 AND id = $2`,
        [ctx.tenantId, id],
      );
      const row = result.rows[0];
      if (!row) throw new NotFoundException("Evidence not found");
      if (row.kind !== "file" || !row.storage_key) {
        throw new BadRequestException("Evidence is not a downloadable file");
      }
      const abs = absoluteEvidencePath(row.storage_key);
      return {
        stream: createReadStream(abs),
        filename: row.original_filename ?? "evidence.bin",
        mimeType: row.mime_type ?? "application/octet-stream",
      };
    });
  }
}
