export type TenantRole = "owner" | "admin" | "contributor" | "auditor";

export type ControlStatus =
  | "open"
  | "in_progress"
  | "evidence_needed"
  | "done";

export type EvidenceKind = "file" | "link" | "note";

export type RetentionPolicy = "1y" | "3y" | "7y" | "10y" | "indefinite";

export type VendorStatus = "prospect" | "active" | "review" | "offboarded";

export type AuditExportStatus =
  | "pending"
  | "processing"
  | "ready"
  | "failed";

export type ReminderChannel = "log" | "email";

export type ReminderStatus = "pending" | "sent" | "skipped" | "failed";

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

export type PlanCatalogItem = {
  id: Exclude<BillingPlan, "none">;
  name: string;
  priceEurMonthly: number;
  description: string;
  highlights: string[];
  entitlements: PlanEntitlements;
  priceEnvVar: string;
};

export type BillingStatus = {
  plan: BillingPlan;
  subscriptionStatus: SubscriptionStatus;
  entitlements: PlanEntitlements;
  stripeCustomerId: string | null;
  stripeConfigured: boolean;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  subscription: {
    id: string;
    stripeSubscriptionId: string;
    plan: BillingPlan;
    status: string;
    currentPeriodEnd: string | null;
    cancelAtPeriodEnd: boolean;
  } | null;
  plans: PlanCatalogItem[];
};

export type HealthStatus = {
  status: "ok" | "degraded";
  postgres: "ok" | "error";
  redis: "ok" | "error";
  timestamp: string;
};

export type CoverageSummary = {
  total: number;
  done: number;
  overdue: number;
  inProgress: number;
  open: number;
  evidenceNeeded: number;
  percentComplete: number;
  byFramework: Array<{
    code: string;
    name: string;
    total: number;
    done: number;
    overdue: number;
    percentComplete: number;
  }>;
};

export type AuditExportSummary = {
  id: string;
  status: AuditExportStatus;
  frameworkCode: string | null;
  contentSha256: string | null;
  byteSize: number | null;
  downloadUrl: string | null;
  downloadExpiresAt: string | null;
  errorMessage: string | null;
  createdAt: string;
  completedAt: string | null;
};

export type VendorSummary = {
  id: string;
  name: string;
  status: VendorStatus;
  contactEmail: string | null;
  website: string | null;
  notes: string | null;
  questionnaireUri: string | null;
  evidenceLinks: Array<{
    id: string;
    evidenceId: string;
    label: string | null;
    evidenceTitle: string | null;
  }>;
  createdAt: string;
  updatedAt: string;
};

export const DEMO_TENANT_ID = "11111111-1111-1111-1111-111111111111";

export const CONTROL_STATUSES: ControlStatus[] = [
  "open",
  "in_progress",
  "evidence_needed",
  "done",
];

export const RETENTION_POLICIES: RetentionPolicy[] = [
  "1y",
  "3y",
  "7y",
  "10y",
  "indefinite",
];

export const VENDOR_STATUSES: VendorStatus[] = [
  "prospect",
  "active",
  "review",
  "offboarded",
];

export const AUDIT_EXPORT_STATUSES: AuditExportStatus[] = [
  "pending",
  "processing",
  "ready",
  "failed",
];

export const BILLING_PLANS: BillingPlan[] = [
  "none",
  "starter",
  "growth",
  "business",
];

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
    priceEnvVar: "STRIPE_PRICE_STARTER",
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
    priceEnvVar: "STRIPE_PRICE_GROWTH",
  },
];

export const FREE_ENTITLEMENTS: PlanEntitlements = {
  plan: "none",
  multiFramework: false,
  maxFrameworks: 1,
  maxVendors: 10,
  maxEvidenceFiles: 50,
};

export function entitlementsForPlan(plan: BillingPlan): PlanEntitlements {
  if (plan === "starter") return PLAN_CATALOG[0].entitlements;
  if (plan === "growth" || plan === "business") {
    return {
      ...PLAN_CATALOG[1].entitlements,
      plan,
      maxFrameworks: plan === "business" ? 50 : 10,
      maxVendors: plan === "business" ? 1000 : 200,
      maxEvidenceFiles: plan === "business" ? 25000 : 5000,
    };
  }
  return FREE_ENTITLEMENTS;
}
