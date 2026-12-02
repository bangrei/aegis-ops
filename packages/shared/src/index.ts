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
