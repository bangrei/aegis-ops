import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { randomUUID } from "crypto";
import { DbService } from "../db/db.service";
import type { TenantContext } from "../auth/tenant-user";
import { EntitlementsService } from "../billing/entitlements.service";

const VENDOR_STATUSES = new Set([
  "prospect",
  "active",
  "review",
  "offboarded",
]);

@Injectable()
export class VendorsService {
  constructor(
    private readonly db: DbService,
    private readonly entitlements: EntitlementsService,
  ) {}

  private mapRow(v: {
    id: string;
    name: string;
    status: string;
    contact_email: string | null;
    website: string | null;
    notes: string | null;
    questionnaire_uri: string | null;
    created_at: Date;
    updated_at: Date;
    links?: Array<{
      id: string;
      evidence_id: string;
      label: string | null;
      evidence_title: string | null;
    }>;
  }) {
    return {
      id: v.id,
      name: v.name,
      status: v.status,
      contactEmail: v.contact_email,
      website: v.website,
      notes: v.notes,
      questionnaireUri: v.questionnaire_uri,
      evidenceLinks: (v.links ?? []).map((l) => ({
        id: l.id,
        evidenceId: l.evidence_id,
        label: l.label,
        evidenceTitle: l.evidence_title,
      })),
      createdAt: new Date(v.created_at).toISOString(),
      updatedAt: new Date(v.updated_at).toISOString(),
    };
  }

  async list(ctx: TenantContext, status?: string) {
    return this.db.withTenant(ctx.tenantId, async (client) => {
      const params: unknown[] = [ctx.tenantId];
      let filter = "";
      if (status) {
        if (!VENDOR_STATUSES.has(status)) {
          throw new BadRequestException("Invalid vendor status");
        }
        params.push(status);
        filter = ` AND v.status = $${params.length}`;
      }
      const result = await client.query(
        `SELECT v.* FROM vendors v
         WHERE v.tenant_id = $1 ${filter}
         ORDER BY v.name ASC`,
        params,
      );
      const vendors = [];
      for (const row of result.rows) {
        const links = await client.query(
          `SELECT l.id, l.evidence_id, l.label, e.title AS evidence_title
           FROM vendor_evidence_links l
           LEFT JOIN evidence e ON e.id = l.evidence_id
           WHERE l.vendor_id = $1 AND l.tenant_id = $2
           ORDER BY l.created_at`,
          [row.id, ctx.tenantId],
        );
        vendors.push(this.mapRow({ ...row, links: links.rows }));
      }
      return { vendors };
    });
  }

  async get(ctx: TenantContext, id: string) {
    return this.db.withTenant(ctx.tenantId, async (client) => {
      const result = await client.query(
        `SELECT * FROM vendors WHERE tenant_id = $1 AND id = $2`,
        [ctx.tenantId, id],
      );
      const row = result.rows[0];
      if (!row) throw new NotFoundException("Vendor not found");
      const links = await client.query(
        `SELECT l.id, l.evidence_id, l.label, e.title AS evidence_title
         FROM vendor_evidence_links l
         LEFT JOIN evidence e ON e.id = l.evidence_id
         WHERE l.vendor_id = $1 AND l.tenant_id = $2
         ORDER BY l.created_at`,
        [id, ctx.tenantId],
      );
      return { vendor: this.mapRow({ ...row, links: links.rows }) };
    });
  }

  async create(
    ctx: TenantContext,
    body: {
      name: string;
      status?: string;
      contactEmail?: string | null;
      website?: string | null;
      notes?: string | null;
      questionnaireUri?: string | null;
    },
  ) {
    if (!body.name?.trim()) {
      throw new BadRequestException("Name is required");
    }
    const status = body.status ?? "prospect";
    if (!VENDOR_STATUSES.has(status)) {
      throw new BadRequestException("Invalid vendor status");
    }
    const id = randomUUID();

    await this.db.withTenant(ctx.tenantId, async (client) => {
      await this.entitlements.assertCanCreateVendor(ctx, client);
      await client.query(
        `INSERT INTO vendors (
           id, tenant_id, name, status, contact_email, website, notes,
           questionnaire_uri, created_by
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [
          id,
          ctx.tenantId,
          body.name.trim(),
          status,
          body.contactEmail?.trim() || null,
          body.website?.trim() || null,
          body.notes?.trim() || null,
          body.questionnaireUri?.trim() || null,
          ctx.userId,
        ],
      );
      await client.query(
        `INSERT INTO audit_events (tenant_id, actor_user_id, action, entity_type, entity_id, payload)
         VALUES ($1, $2, 'vendor.create', 'vendor', $3, $4::jsonb)`,
        [
          ctx.tenantId,
          ctx.userId,
          id,
          JSON.stringify({ name: body.name.trim(), status }),
        ],
      );
    });

    return this.get(ctx, id);
  }

  async update(
    ctx: TenantContext,
    id: string,
    body: {
      name?: string;
      status?: string;
      contactEmail?: string | null;
      website?: string | null;
      notes?: string | null;
      questionnaireUri?: string | null;
    },
  ) {
    return this.db.withTenant(ctx.tenantId, async (client) => {
      const existing = await client.query(
        `SELECT id FROM vendors WHERE tenant_id = $1 AND id = $2`,
        [ctx.tenantId, id],
      );
      if (!existing.rows[0]) throw new NotFoundException("Vendor not found");

      if (body.status !== undefined && !VENDOR_STATUSES.has(body.status)) {
        throw new BadRequestException("Invalid vendor status");
      }

      await client.query(
        `UPDATE vendors SET
           name = COALESCE($3, name),
           status = COALESCE($4, status),
           contact_email = CASE WHEN $5::boolean THEN $6 ELSE contact_email END,
           website = CASE WHEN $7::boolean THEN $8 ELSE website END,
           notes = CASE WHEN $9::boolean THEN $10 ELSE notes END,
           questionnaire_uri = CASE WHEN $11::boolean THEN $12 ELSE questionnaire_uri END,
           updated_at = now()
         WHERE tenant_id = $1 AND id = $2`,
        [
          ctx.tenantId,
          id,
          body.name?.trim() ?? null,
          body.status ?? null,
          body.contactEmail !== undefined,
          body.contactEmail === null || body.contactEmail === undefined
            ? null
            : body.contactEmail.trim() || null,
          body.website !== undefined,
          body.website === null || body.website === undefined
            ? null
            : body.website.trim() || null,
          body.notes !== undefined,
          body.notes === null || body.notes === undefined
            ? null
            : body.notes.trim() || null,
          body.questionnaireUri !== undefined,
          body.questionnaireUri === null || body.questionnaireUri === undefined
            ? null
            : body.questionnaireUri.trim() || null,
        ],
      );

      await client.query(
        `INSERT INTO audit_events (tenant_id, actor_user_id, action, entity_type, entity_id, payload)
         VALUES ($1, $2, 'vendor.update', 'vendor', $3, $4::jsonb)`,
        [ctx.tenantId, ctx.userId, id, JSON.stringify(body)],
      );
    });

    return this.get(ctx, id);
  }

  async remove(ctx: TenantContext, id: string) {
    await this.db.withTenant(ctx.tenantId, async (client) => {
      const result = await client.query(
        `DELETE FROM vendors WHERE tenant_id = $1 AND id = $2 RETURNING id`,
        [ctx.tenantId, id],
      );
      if (!result.rows[0]) throw new NotFoundException("Vendor not found");
      await client.query(
        `INSERT INTO audit_events (tenant_id, actor_user_id, action, entity_type, entity_id, payload)
         VALUES ($1, $2, 'vendor.delete', 'vendor', $3, '{}'::jsonb)`,
        [ctx.tenantId, ctx.userId, id],
      );
    });
    return { ok: true };
  }

  async attachEvidence(
    ctx: TenantContext,
    vendorId: string,
    body: { evidenceId: string; label?: string | null },
  ) {
    if (!body.evidenceId) {
      throw new BadRequestException("evidenceId is required");
    }
    const linkId = randomUUID();

    await this.db.withTenant(ctx.tenantId, async (client) => {
      const vendor = await client.query(
        `SELECT id FROM vendors WHERE tenant_id = $1 AND id = $2`,
        [ctx.tenantId, vendorId],
      );
      if (!vendor.rows[0]) throw new NotFoundException("Vendor not found");

      const evidence = await client.query(
        `SELECT id FROM evidence WHERE tenant_id = $1 AND id = $2`,
        [ctx.tenantId, body.evidenceId],
      );
      if (!evidence.rows[0]) {
        throw new BadRequestException("Evidence not found");
      }

      await client.query(
        `INSERT INTO vendor_evidence_links (id, tenant_id, vendor_id, evidence_id, label)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (vendor_id, evidence_id) DO UPDATE SET label = EXCLUDED.label`,
        [
          linkId,
          ctx.tenantId,
          vendorId,
          body.evidenceId,
          body.label?.trim() || null,
        ],
      );

      await client.query(
        `UPDATE vendors SET updated_at = now() WHERE id = $1 AND tenant_id = $2`,
        [vendorId, ctx.tenantId],
      );

      await client.query(
        `INSERT INTO audit_events (tenant_id, actor_user_id, action, entity_type, entity_id, payload)
         VALUES ($1, $2, 'vendor.attach_evidence', 'vendor', $3, $4::jsonb)`,
        [
          ctx.tenantId,
          ctx.userId,
          vendorId,
          JSON.stringify({ evidenceId: body.evidenceId }),
        ],
      );
    });

    return this.get(ctx, vendorId);
  }

  async detachEvidence(
    ctx: TenantContext,
    vendorId: string,
    evidenceId: string,
  ) {
    await this.db.withTenant(ctx.tenantId, async (client) => {
      const result = await client.query(
        `DELETE FROM vendor_evidence_links
         WHERE tenant_id = $1 AND vendor_id = $2 AND evidence_id = $3
         RETURNING id`,
        [ctx.tenantId, vendorId, evidenceId],
      );
      if (!result.rows[0]) {
        throw new NotFoundException("Evidence link not found");
      }
      await client.query(
        `UPDATE vendors SET updated_at = now() WHERE id = $1 AND tenant_id = $2`,
        [vendorId, ctx.tenantId],
      );
    });
    return this.get(ctx, vendorId);
  }
}
