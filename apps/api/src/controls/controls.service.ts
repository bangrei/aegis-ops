import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { DbService } from "../db/db.service";
import type { TenantContext } from "../auth/tenant-user";

const CONTROL_STATUSES = new Set([
  "open",
  "in_progress",
  "evidence_needed",
  "done",
]);

export type ControlRow = {
  id: string;
  tenant_id: string;
  framework_id: string;
  code: string;
  title: string;
  description: string | null;
  owner_user_id: string | null;
  due_at: Date | null;
  status: string;
  created_at: Date;
  framework_code: string;
  framework_name: string;
  owner_email: string | null;
  owner_display_name: string | null;
  evidence_count: string;
};

@Injectable()
export class ControlsService {
  constructor(private readonly db: DbService) {}

  private mapControl(row: ControlRow) {
    const dueAt = row.due_at ? new Date(row.due_at) : null;
    const overdue =
      !!dueAt &&
      dueAt.getTime() < Date.now() &&
      row.status !== "done";
    return {
      id: row.id,
      code: row.code,
      title: row.title,
      description: row.description,
      status: row.status,
      dueAt: dueAt?.toISOString() ?? null,
      overdue,
      createdAt: new Date(row.created_at).toISOString(),
      framework: {
        id: row.framework_id,
        code: row.framework_code,
        name: row.framework_name,
      },
      owner: row.owner_user_id
        ? {
            id: row.owner_user_id,
            email: row.owner_email,
            displayName: row.owner_display_name,
          }
        : null,
      evidenceCount: Number(row.evidence_count ?? 0),
    };
  }

  private listSql(whereExtra = "") {
    return `
      SELECT c.*,
             f.code AS framework_code,
             f.name AS framework_name,
             u.email AS owner_email,
             u.display_name AS owner_display_name,
             (SELECT COUNT(*)::text FROM evidence e WHERE e.control_id = c.id) AS evidence_count
      FROM controls c
      JOIN frameworks f ON f.id = c.framework_id
      LEFT JOIN users u ON u.id = c.owner_user_id
      WHERE c.tenant_id = $1
      ${whereExtra}
      ORDER BY f.code, c.code
    `;
  }

  async list(
    ctx: TenantContext,
    filters?: { framework?: string; status?: string },
  ) {
    return this.db.withTenant(ctx.tenantId, async (client) => {
      const params: unknown[] = [ctx.tenantId];
      let extra = "";
      if (filters?.framework) {
        params.push(filters.framework);
        extra += ` AND f.code = $${params.length}`;
      }
      if (filters?.status) {
        params.push(filters.status);
        extra += ` AND c.status = $${params.length}`;
      }
      const result = await client.query<ControlRow>(
        this.listSql(extra),
        params,
      );
      return { controls: result.rows.map((r) => this.mapControl(r)) };
    });
  }

  async get(ctx: TenantContext, id: string) {
    return this.db.withTenant(ctx.tenantId, async (client) => {
      const result = await client.query<ControlRow>(
        this.listSql(" AND c.id = $2"),
        [ctx.tenantId, id],
      );
      const row = result.rows[0];
      if (!row) throw new NotFoundException("Control not found");

      const evidence = await client.query<{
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
        created_at: Date;
        created_by: string | null;
        creator_email: string | null;
      }>(
        `SELECT e.*, u.email AS creator_email
         FROM evidence e
         LEFT JOIN users u ON u.id = e.created_by
         WHERE e.tenant_id = $1 AND e.control_id = $2
         ORDER BY e.created_at DESC`,
        [ctx.tenantId, id],
      );

      return {
        control: this.mapControl(row),
        evidence: evidence.rows.map((e) => ({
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
          createdAt: new Date(e.created_at).toISOString(),
          createdBy: e.created_by
            ? { id: e.created_by, email: e.creator_email }
            : null,
        })),
      };
    });
  }

  async update(
    ctx: TenantContext,
    id: string,
    body: {
      ownerUserId?: string | null;
      status?: string;
      dueAt?: string | null;
    },
  ) {
    if (body.status !== undefined && !CONTROL_STATUSES.has(body.status)) {
      throw new BadRequestException(`Invalid status: ${body.status}`);
    }

    return this.db.withTenant(ctx.tenantId, async (client) => {
      const existing = await client.query(
        `SELECT id FROM controls WHERE tenant_id = $1 AND id = $2`,
        [ctx.tenantId, id],
      );
      if (!existing.rows[0]) throw new NotFoundException("Control not found");

      if (body.ownerUserId) {
        const owner = await client.query(
          `SELECT id FROM users WHERE tenant_id = $1 AND id = $2`,
          [ctx.tenantId, body.ownerUserId],
        );
        if (!owner.rows[0]) {
          throw new BadRequestException("Owner user not found in tenant");
        }
      }

      const sets: string[] = [];
      const params: unknown[] = [ctx.tenantId, id];

      if (body.status !== undefined) {
        params.push(body.status);
        sets.push(`status = $${params.length}`);
      }
      if (body.dueAt !== undefined) {
        params.push(body.dueAt);
        sets.push(`due_at = $${params.length}`);
      }
      if (body.ownerUserId !== undefined) {
        params.push(body.ownerUserId);
        sets.push(`owner_user_id = $${params.length}`);
      }

      if (sets.length === 0) {
        throw new BadRequestException("No fields to update");
      }

      await client.query(
        `UPDATE controls SET ${sets.join(", ")}
         WHERE tenant_id = $1 AND id = $2`,
        params,
      );

      await client.query(
        `INSERT INTO audit_events (tenant_id, actor_user_id, action, entity_type, entity_id, payload)
         VALUES ($1, $2, 'control.update', 'control', $3, $4::jsonb)`,
        [ctx.tenantId, ctx.userId, id, JSON.stringify(body)],
      );
    });

    return this.get(ctx, id);
  }
}
