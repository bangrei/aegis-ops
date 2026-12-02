export type BillingPlan = "none" | "starter" | "growth" | "business";

export type SubscriptionStatus =
  | "none"
  | "trialing"
  | "active"
  | "past_due"
  | "canceled"
  | "incomplete"
  | "incomplete_expired"
  | "unpaid"
  | "paused";

export type PlanEntitlements = {
  plan: BillingPlan;
  multiFramework: boolean;
  maxFrameworks: number;
  maxVendors: number;
  maxEvidenceFiles: number;
};

export type PaidPlanId = "starter" | "growth";

export type PlanCatalogItem = {
  id: PaidPlanId;
  name: string;
  priceEurMonthly: number;
  description: string;
  highlights: string[];
  entitlements: PlanEntitlements;
};

export const FREE_ENTITLEMENTS: PlanEntitlements = {
  plan: "none",
  multiFramework: false,
  maxFrameworks: 1,
  maxVendors: 10,
  maxEvidenceFiles: 50,
};

export const PLAN_CATALOG: PlanCatalogItem[] = [
  {
    id: "starter",
    name: "Starter",
    priceEurMonthly: 149,
    description: "Solo ops / small teams chasing security questionnaires.",
    highlights: [
      "1 framework pack",
      "Up to 50 vendors",
      "Audit ZIP export",
      "Evidence library",
    ],
    entitlements: {
      plan: "starter",
      multiFramework: false,
      maxFrameworks: 1,
      maxVendors: 50,
      maxEvidenceFiles: 500,
    },
  },
  {
    id: "growth",
    name: "Growth",
    priceEurMonthly: 399,
    description: "Multi-framework coverage with higher limits.",
    highlights: [
      "Multi-framework packs",
      "Up to 200 vendors",
      "Cross-framework audit ZIP",
      "Higher evidence limits",
    ],
    entitlements: {
      plan: "growth",
      multiFramework: true,
      maxFrameworks: 10,
      maxVendors: 200,
      maxEvidenceFiles: 5000,
    },
  },
];

export function entitlementsForPlan(plan: BillingPlan): PlanEntitlements {
  if (plan === "starter") return { ...PLAN_CATALOG[0].entitlements };
  if (plan === "growth") return { ...PLAN_CATALOG[1].entitlements };
  if (plan === "business") {
    return {
      plan: "business",
      multiFramework: true,
      maxFrameworks: 50,
      maxVendors: 1000,
      maxEvidenceFiles: 25000,
    };
  }
  return { ...FREE_ENTITLEMENTS };
}

export function isPaidPlan(value: string): value is PaidPlanId {
  return value === "starter" || value === "growth";
}

export function priceIdForPlan(plan: PaidPlanId): string | null {
  const envKey =
    plan === "starter" ? "STRIPE_PRICE_STARTER" : "STRIPE_PRICE_GROWTH";
  const value = process.env[envKey]?.trim();
  return value || null;
}

export function planFromPriceId(priceId: string | null | undefined): BillingPlan {
  if (!priceId) return "none";
  const starter = process.env.STRIPE_PRICE_STARTER?.trim();
  const growth = process.env.STRIPE_PRICE_GROWTH?.trim();
  if (starter && priceId === starter) return "starter";
  if (growth && priceId === growth) return "growth";
  return "none";
}

export function isSubscriptionActive(status: string): boolean {
  return status === "active" || status === "trialing";
}
