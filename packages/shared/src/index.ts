export type TenantRole = "owner" | "admin" | "contributor" | "auditor";

export type HealthStatus = {
  status: "ok" | "degraded";
  postgres: "ok" | "error";
  redis: "ok" | "error";
  timestamp: string;
};

export const DEMO_TENANT_ID = "11111111-1111-1111-1111-111111111111";
