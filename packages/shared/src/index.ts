export type TenantRole = "owner" | "admin" | "contributor" | "auditor";

export type ControlStatus =
  | "open"
  | "in_progress"
  | "evidence_needed"
  | "done";

export type EvidenceKind = "file" | "link" | "note";

export type RetentionPolicy = "1y" | "3y" | "7y" | "10y" | "indefinite";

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
