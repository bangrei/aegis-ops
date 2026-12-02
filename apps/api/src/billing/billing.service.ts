import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from "@nestjs/common";
import type Stripe from "stripe";
import { DbService } from "../db/db.service";
import type { TenantContext } from "../auth/tenant-user";
import { EntitlementsService } from "./entitlements.service";
import {
  entitlementsForPlan,
  isPaidPlan,
  isSubscriptionActive,
  PLAN_CATALOG,
  planFromPriceId,
  priceIdForPlan,
  type BillingPlan,
  type PaidPlanId,
  type SubscriptionStatus,
} from "./plans";
import {
  getStripe,
  isStripeConfigured,
  webAppBaseUrl,
} from "./stripe.client";

const BILLING_ADMIN_ROLES = new Set(["owner", "admin"]);

@Injectable()
export class BillingService {
  private readonly logger = new Logger(BillingService.name);

  constructor(
    private readonly db: DbService,
    private readonly entitlements: EntitlementsService,
  ) {}

  assertBillingAdmin(ctx: TenantContext) {
    if (!BILLING_ADMIN_ROLES.has(ctx.role)) {
      throw new ForbiddenException(
        "Only owner or admin can manage billing",
      );
    }
  }

  async getStatus(ctx: TenantContext) {
    const tenant = await this.entitlements.getTenantBilling(ctx.tenantId);
    const sub = await this.db.pool.query<{
      id: string;
      stripe_subscription_id: string;
      plan: BillingPlan;
      status: string;
      current_period_end: Date | null;
      cancel_at_period_end: boolean;
    }>(
      `SELECT id, stripe_subscription_id, plan, status,
              current_period_end, cancel_at_period_end
       FROM subscriptions
       WHERE tenant_id = $1
       ORDER BY updated_at DESC
       LIMIT 1`,
      [ctx.tenantId],
    );
    const latest = sub.rows[0] ?? null;

    return {
      plan: tenant.plan,
      subscriptionStatus: tenant.subscription_status,
      entitlements: tenant.entitlements,
      stripeCustomerId: tenant.stripe_customer_id,
      stripeConfigured: isStripeConfigured(),
      currentPeriodEnd: latest?.current_period_end
        ? new Date(latest.current_period_end).toISOString()
        : null,
      cancelAtPeriodEnd: latest?.cancel_at_period_end ?? false,
      subscription: latest
        ? {
            id: latest.id,
            stripeSubscriptionId: latest.stripe_subscription_id,
            plan: latest.plan,
            status: latest.status,
            currentPeriodEnd: latest.current_period_end
              ? new Date(latest.current_period_end).toISOString()
              : null,
            cancelAtPeriodEnd: latest.cancel_at_period_end,
          }
        : null,
      plans: PLAN_CATALOG.map((p) => ({
        ...p,
        priceConfigured: Boolean(priceIdForPlan(p.id)),
      })),
    };
  }

  async createCheckoutSession(ctx: TenantContext, planRaw: string) {
    this.assertBillingAdmin(ctx);
    if (!isPaidPlan(planRaw)) {
      throw new BadRequestException("plan must be starter or growth");
    }
    const plan: PaidPlanId = planRaw;
    const stripe = getStripe();
    if (!stripe || !isStripeConfigured()) {
      throw new ServiceUnavailableException(
        "Stripe is not configured. Set STRIPE_SECRET_KEY and price IDs (see .env.example).",
      );
    }
    const priceId = priceIdForPlan(plan);
    if (!priceId) {
      throw new ServiceUnavailableException(
        `Missing Stripe price ID for ${plan}`,
      );
    }

    const tenant = await this.entitlements.getTenantBilling(ctx.tenantId);
    const customerId = await this.ensureStripeCustomer(
      stripe,
      tenant,
      ctx.email,
    );

    const base = webAppBaseUrl();
    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      customer: customerId,
      client_reference_id: ctx.tenantId,
      line_items: [{ price: priceId, quantity: 1 }],
      success_url: `${base}/app/billing?checkout=success`,
      cancel_url: `${base}/app/billing?checkout=canceled`,
      allow_promotion_codes: true,
      metadata: {
        tenantId: ctx.tenantId,
        plan,
      },
      subscription_data: {
        metadata: {
          tenantId: ctx.tenantId,
          plan,
        },
      },
    });

    if (!session.url) {
      throw new ServiceUnavailableException(
        "Stripe Checkout did not return a URL",
      );
    }

    await this.db.pool.query(
      `INSERT INTO audit_events (tenant_id, actor_user_id, action, entity_type, payload)
       VALUES ($1, $2, 'billing.checkout_start', 'subscription', $3::jsonb)`,
      [ctx.tenantId, ctx.userId, JSON.stringify({ plan, sessionId: session.id })],
    );

    return { url: session.url, sessionId: session.id, plan };
  }

  async createPortalSession(ctx: TenantContext) {
    this.assertBillingAdmin(ctx);
    const stripe = getStripe();
    if (!stripe) {
      throw new ServiceUnavailableException(
        "Stripe is not configured. Set STRIPE_SECRET_KEY (see .env.example).",
      );
    }
    const tenant = await this.entitlements.getTenantBilling(ctx.tenantId);
    if (!tenant.stripe_customer_id) {
      throw new BadRequestException(
        "No Stripe customer yet — subscribe to a plan first.",
      );
    }
    const session = await stripe.billingPortal.sessions.create({
      customer: tenant.stripe_customer_id,
      return_url: `${webAppBaseUrl()}/app/billing`,
    });
    return { url: session.url };
  }

  async handleWebhook(rawBody: Buffer, signature: string | undefined) {
    const stripe = getStripe();
    const secret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
    if (!stripe || !secret) {
      throw new ServiceUnavailableException(
        "Stripe webhook secret is not configured",
      );
    }
    if (!signature) {
      throw new BadRequestException("Missing stripe-signature header");
    }

    let event: Stripe.Event;
    try {
      event = stripe.webhooks.constructEvent(rawBody, signature, secret);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Invalid signature";
      throw new BadRequestException(`Webhook signature failed: ${message}`);
    }

    switch (event.type) {
      case "checkout.session.completed":
        await this.onCheckoutCompleted(
          event.data.object as Stripe.Checkout.Session,
        );
        break;
      case "customer.subscription.created":
      case "customer.subscription.updated":
        await this.syncSubscription(event.data.object as Stripe.Subscription);
        break;
      case "customer.subscription.deleted":
        await this.onSubscriptionDeleted(
          event.data.object as Stripe.Subscription,
        );
        break;
      case "invoice.paid":
      case "invoice.payment_failed":
      case "invoice.finalized":
        await this.mirrorInvoice(event.data.object as Stripe.Invoice);
        break;
      default:
        this.logger.debug(`Ignoring Stripe event ${event.type}`);
    }

    return { received: true, type: event.type };
  }

  private async ensureStripeCustomer(
    stripe: Stripe,
    tenant: {
      id: string;
      name: string;
      slug: string;
      stripe_customer_id: string | null;
    },
    email: string,
  ): Promise<string> {
    if (tenant.stripe_customer_id) return tenant.stripe_customer_id;

    const customer = await stripe.customers.create({
      email,
      name: tenant.name,
      metadata: {
        tenantId: tenant.id,
        tenantSlug: tenant.slug,
      },
    });

    await this.db.pool.query(
      `UPDATE tenants SET stripe_customer_id = $2 WHERE id = $1`,
      [tenant.id, customer.id],
    );
    return customer.id;
  }

  private async onCheckoutCompleted(session: Stripe.Checkout.Session) {
    const tenantId =
      session.metadata?.tenantId || session.client_reference_id || null;
    const customerId =
      typeof session.customer === "string"
        ? session.customer
        : session.customer?.id;

    if (tenantId && customerId) {
      await this.db.pool.query(
        `UPDATE tenants
         SET stripe_customer_id = COALESCE(stripe_customer_id, $2)
         WHERE id = $1`,
        [tenantId, customerId],
      );
    }

    if (typeof session.subscription === "string") {
      const stripe = getStripe();
      if (!stripe) return;
      const sub = await stripe.subscriptions.retrieve(session.subscription);
      await this.syncSubscription(sub, tenantId ?? undefined);
    }
  }

  private async resolveTenantId(
    subscription: Stripe.Subscription,
    hint?: string,
  ): Promise<string | null> {
    if (hint) return hint;
    if (subscription.metadata?.tenantId) return subscription.metadata.tenantId;

    const customerId =
      typeof subscription.customer === "string"
        ? subscription.customer
        : subscription.customer?.id;
    if (!customerId) return null;

    const found = await this.db.pool.query<{ id: string }>(
      `SELECT id FROM tenants WHERE stripe_customer_id = $1 LIMIT 1`,
      [customerId],
    );
    return found.rows[0]?.id ?? null;
  }

  private priceIdFromSubscription(subscription: Stripe.Subscription): string | null {
    const item = subscription.items?.data?.[0];
    const price = item?.price;
    if (!price) return null;
    return typeof price === "string" ? price : price.id;
  }

  private periodFromSubscription(subscription: Stripe.Subscription): {
    start: Date | null;
    end: Date | null;
  } {
    // Stripe API 2025+: period lives on subscription items, not the subscription root.
    const item = subscription.items?.data?.[0] as
      | { current_period_start?: number; current_period_end?: number }
      | undefined;
    const startSec = item?.current_period_start;
    const endSec = item?.current_period_end;
    return {
      start: startSec ? new Date(startSec * 1000) : null,
      end: endSec ? new Date(endSec * 1000) : null,
    };
  }

  async syncSubscription(subscription: Stripe.Subscription, tenantHint?: string) {
    const tenantId = await this.resolveTenantId(subscription, tenantHint);
    if (!tenantId) {
      this.logger.warn(
        `No tenant for subscription ${subscription.id}; skipping sync`,
      );
      return;
    }

    const priceId = this.priceIdFromSubscription(subscription);
    let plan = planFromPriceId(priceId);
    if (plan === "none" && subscription.metadata?.plan) {
      const metaPlan = subscription.metadata.plan;
      if (isPaidPlan(metaPlan)) plan = metaPlan;
    }

    const status = subscription.status as SubscriptionStatus;
    const active = isSubscriptionActive(status);
    const effectivePlan: BillingPlan = active ? plan : "none";
    const entitlements = entitlementsForPlan(effectivePlan);
    const period = this.periodFromSubscription(subscription);
    const periodStart = period.start;
    const periodEnd = period.end;
    const canceledAt = subscription.canceled_at
      ? new Date(subscription.canceled_at * 1000)
      : null;

    const customerId =
      typeof subscription.customer === "string"
        ? subscription.customer
        : subscription.customer?.id;

    await this.db.pool.query("BEGIN");
    try {
      if (customerId) {
        await this.db.pool.query(
          `UPDATE tenants
           SET stripe_customer_id = COALESCE(stripe_customer_id, $2)
           WHERE id = $1`,
          [tenantId, customerId],
        );
      }

      await this.db.pool.query(
        `INSERT INTO subscriptions (
           tenant_id, stripe_subscription_id, stripe_price_id, plan, status,
           current_period_start, current_period_end, cancel_at_period_end,
           canceled_at, raw, updated_at
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb, now())
         ON CONFLICT (stripe_subscription_id) DO UPDATE SET
           stripe_price_id = EXCLUDED.stripe_price_id,
           plan = EXCLUDED.plan,
           status = EXCLUDED.status,
           current_period_start = EXCLUDED.current_period_start,
           current_period_end = EXCLUDED.current_period_end,
           cancel_at_period_end = EXCLUDED.cancel_at_period_end,
           canceled_at = EXCLUDED.canceled_at,
           raw = EXCLUDED.raw,
           updated_at = now()`,
        [
          tenantId,
          subscription.id,
          priceId,
          plan === "none" ? effectivePlan : plan,
          status,
          periodStart,
          periodEnd,
          subscription.cancel_at_period_end ?? false,
          canceledAt,
          JSON.stringify(subscription),
        ],
      );

      await this.db.pool.query(
        `UPDATE tenants
         SET plan = $2,
             subscription_status = $3,
             entitlements = $4::jsonb
         WHERE id = $1`,
        [
          tenantId,
          effectivePlan,
          status,
          JSON.stringify(entitlements),
        ],
      );

      await this.db.pool.query(
        `INSERT INTO audit_events (tenant_id, action, entity_type, entity_id, payload)
         VALUES ($1, 'billing.subscription_sync', 'subscription', NULL, $2::jsonb)`,
        [
          tenantId,
          JSON.stringify({
            stripeSubscriptionId: subscription.id,
            plan: effectivePlan,
            status,
          }),
        ],
      );

      await this.db.pool.query("COMMIT");
    } catch (error) {
      await this.db.pool.query("ROLLBACK");
      throw error;
    }
  }

  private async onSubscriptionDeleted(subscription: Stripe.Subscription) {
    const tenantId = await this.resolveTenantId(subscription);
    if (!tenantId) return;

    const entitlements = entitlementsForPlan("none");
    await this.db.pool.query("BEGIN");
    try {
      await this.db.pool.query(
        `UPDATE subscriptions
         SET status = 'canceled',
             canceled_at = COALESCE(canceled_at, now()),
             cancel_at_period_end = false,
             raw = $2::jsonb,
             updated_at = now()
         WHERE stripe_subscription_id = $1`,
        [subscription.id, JSON.stringify(subscription)],
      );

      await this.db.pool.query(
        `UPDATE tenants
         SET plan = 'none',
             subscription_status = 'canceled',
             entitlements = $2::jsonb
         WHERE id = $1`,
        [tenantId, JSON.stringify(entitlements)],
      );

      await this.db.pool.query(
        `INSERT INTO audit_events (tenant_id, action, entity_type, payload)
         VALUES ($1, 'billing.subscription_canceled', 'subscription', $2::jsonb)`,
        [
          tenantId,
          JSON.stringify({ stripeSubscriptionId: subscription.id }),
        ],
      );

      await this.db.pool.query("COMMIT");
    } catch (error) {
      await this.db.pool.query("ROLLBACK");
      throw error;
    }
  }

  private invoiceSubscriptionId(invoice: Stripe.Invoice): string | null {
    const legacy = (invoice as { subscription?: string | { id: string } | null })
      .subscription;
    if (typeof legacy === "string") return legacy;
    if (legacy && typeof legacy === "object" && "id" in legacy) return legacy.id;

    const parentSub = invoice.parent?.subscription_details?.subscription;
    if (typeof parentSub === "string") return parentSub;
    if (parentSub && typeof parentSub === "object" && "id" in parentSub) {
      return parentSub.id;
    }
    return null;
  }

  private async mirrorInvoice(invoice: Stripe.Invoice) {
    const customerId =
      typeof invoice.customer === "string"
        ? invoice.customer
        : invoice.customer?.id;
    if (!customerId) return;

    const tenant = await this.db.pool.query<{ id: string }>(
      `SELECT id FROM tenants WHERE stripe_customer_id = $1 LIMIT 1`,
      [customerId],
    );
    const tenantId = tenant.rows[0]?.id;
    if (!tenantId) return;

    const subscriptionId = this.invoiceSubscriptionId(invoice);

    await this.db.pool.query(
      `INSERT INTO invoices (
         tenant_id, stripe_invoice_id, stripe_subscription_id, status, currency,
         amount_due, amount_paid, hosted_invoice_url, invoice_pdf,
         period_start, period_end, raw
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::jsonb)
       ON CONFLICT (stripe_invoice_id) DO UPDATE SET
         status = EXCLUDED.status,
         amount_due = EXCLUDED.amount_due,
         amount_paid = EXCLUDED.amount_paid,
         hosted_invoice_url = EXCLUDED.hosted_invoice_url,
         invoice_pdf = EXCLUDED.invoice_pdf,
         raw = EXCLUDED.raw`,
      [
        tenantId,
        invoice.id,
        subscriptionId,
        invoice.status,
        invoice.currency,
        invoice.amount_due,
        invoice.amount_paid,
        invoice.hosted_invoice_url,
        invoice.invoice_pdf,
        invoice.period_start
          ? new Date(invoice.period_start * 1000)
          : null,
        invoice.period_end ? new Date(invoice.period_end * 1000) : null,
        JSON.stringify(invoice),
      ],
    );
  }
}
