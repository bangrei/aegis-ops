import {
  ForbiddenException,
  Injectable,
  ServiceUnavailableException,
} from "@nestjs/common";
import { PoolClient } from "pg";
import { DbService } from "../db/db.service";
import type { TenantContext } from "../auth/tenant-user";
import {
  entitlementsForPlan,
  type BillingPlan,
  type PlanEntitlements,
  type SubscriptionStatus,
} from "./plans";

export type TenantBillingRow = {
  id: string;
  slug: string;
  name: string;
  stripe_customer_id: string | null;
  plan: BillingPlan;
  subscription_status: SubscriptionStatus;
  entitlements: PlanEntitlements;
};

@Injectable()
export class EntitlementsService {
  constructor(private readonly db: DbService) {}

  parseEntitlements(
    plan: BillingPlan,
    raw: unknown,
  ): PlanEntitlements {
    const fallback = entitlementsForPlan(plan);
    if (!raw || typeof raw !== "object") return fallback;
    const obj = raw as Record<string, unknown>;
    return {
      plan: (typeof obj.plan === "string" ? obj.plan : plan) as BillingPlan,
      multiFramework: Boolean(obj.multiFramework ?? fallback.multiFramework),
      maxFrameworks: Number(obj.maxFrameworks ?? fallback.maxFrameworks),
      maxVendors: Number(obj.maxVendors ?? fallback.maxVendors),
      maxEvidenceFiles: Number(
        obj.maxEvidenceFiles ?? fallback.maxEvidenceFiles,
      ),
    };
  }

  async getTenantBilling(tenantId: string): Promise<TenantBillingRow> {
    const result = await this.db.pool.query<{
      id: string;
      slug: string;
      name: string;
      stripe_customer_id: string | null;
      plan: BillingPlan;
      subscription_status: SubscriptionStatus;
      entitlements: unknown;
    }>(
      `SELECT id, slug, name, stripe_customer_id, plan, subscription_status, entitlements
       FROM tenants WHERE id = $1`,
      [tenantId],
    );
    const row = result.rows[0];
    if (!row) {
      throw new ServiceUnavailableException("Tenant not found for billing");
    }
    return {
      ...row,
      entitlements: this.parseEntitlements(row.plan, row.entitlements),
    };
  }

  async getEntitlements(tenantId: string): Promise<PlanEntitlements> {
    const tenant = await this.getTenantBilling(tenantId);
    return tenant.entitlements;
  }

  async assertCanCreateVendor(ctx: TenantContext, client: PoolClient) {
    const entitlements = await this.entitlementsFromClient(client, ctx.tenantId);
    const count = await client.query<{ n: string }>(
      `SELECT COUNT(*)::text AS n FROM vendors WHERE tenant_id = $1`,
      [ctx.tenantId],
    );
    const current = Number(count.rows[0]?.n ?? 0);
    if (current >= entitlements.maxVendors) {
      throw new ForbiddenException(
        `Vendor limit reached for ${entitlements.plan} plan (${entitlements.maxVendors}). Upgrade on Billing.`,
      );
    }
  }

  async assertCanCreateEvidence(ctx: TenantContext, client: PoolClient) {
    const entitlements = await this.entitlementsFromClient(client, ctx.tenantId);
    const count = await client.query<{ n: string }>(
      `SELECT COUNT(*)::text AS n FROM evidence WHERE tenant_id = $1`,
      [ctx.tenantId],
    );
    const current = Number(count.rows[0]?.n ?? 0);
    if (current >= entitlements.maxEvidenceFiles) {
      throw new ForbiddenException(
        `Evidence limit reached for ${entitlements.plan} plan (${entitlements.maxEvidenceFiles}). Upgrade on Billing.`,
      );
    }
  }

  async assertMultiFrameworkExport(
    ctx: TenantContext,
    frameworkCode: string | null,
  ) {
    const entitlements = await this.getEntitlements(ctx.tenantId);
    if (frameworkCode) return;
    if (!entitlements.multiFramework) {
      throw new ForbiddenException(
        "Cross-framework audit export requires Growth. Pick a single framework or upgrade on Billing.",
      );
    }
  }

  private async entitlementsFromClient(
    client: PoolClient,
    tenantId: string,
  ): Promise<PlanEntitlements> {
    const result = await client.query<{
      plan: BillingPlan;
      entitlements: unknown;
    }>(`SELECT plan, entitlements FROM tenants WHERE id = $1`, [tenantId]);
    const row = result.rows[0];
    if (!row) return entitlementsForPlan("none");
    return this.parseEntitlements(row.plan, row.entitlements);
  }
}
