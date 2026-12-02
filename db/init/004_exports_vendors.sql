-- Phase 3: audit exports, vendors, reminder stubs
-- Fresh Compose volumes run all db/init/*.sql. Existing volumes: docker compose down -v

CREATE TABLE IF NOT EXISTS vendors (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'prospect'
    CHECK (status IN ('prospect', 'active', 'review', 'offboarded')),
  contact_email TEXT,
  website TEXT,
  notes TEXT,
  questionnaire_uri TEXT,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS vendor_evidence_links (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  vendor_id UUID NOT NULL REFERENCES vendors(id) ON DELETE CASCADE,
  evidence_id UUID NOT NULL REFERENCES evidence(id) ON DELETE CASCADE,
  label TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (vendor_id, evidence_id)
);

CREATE TABLE IF NOT EXISTS audit_exports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'processing', 'ready', 'failed')),
  framework_code TEXT,
  storage_key TEXT,
  content_sha256 TEXT,
  byte_size BIGINT,
  download_token TEXT UNIQUE,
  download_expires_at TIMESTAMPTZ,
  error_message TEXT,
  manifest JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS reminders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  control_id UUID REFERENCES controls(id) ON DELETE SET NULL,
  kind TEXT NOT NULL DEFAULT 'overdue_control',
  channel TEXT NOT NULL DEFAULT 'log'
    CHECK (channel IN ('log', 'email')),
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'sent', 'skipped', 'failed')),
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  sent_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_vendors_tenant ON vendors(tenant_id);
CREATE INDEX IF NOT EXISTS idx_vendors_status ON vendors(tenant_id, status);
CREATE INDEX IF NOT EXISTS idx_vendor_evidence_vendor ON vendor_evidence_links(vendor_id);
CREATE INDEX IF NOT EXISTS idx_audit_exports_tenant ON audit_exports(tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_exports_token ON audit_exports(download_token);
CREATE INDEX IF NOT EXISTS idx_reminders_tenant ON reminders(tenant_id, created_at DESC);

GRANT SELECT, INSERT, UPDATE, DELETE ON vendors TO aegis_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON vendor_evidence_links TO aegis_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON audit_exports TO aegis_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON reminders TO aegis_app;

ALTER TABLE vendors ENABLE ROW LEVEL SECURITY;
ALTER TABLE vendor_evidence_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_exports ENABLE ROW LEVEL SECURITY;
ALTER TABLE reminders ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS vendors_isolation ON vendors;
CREATE POLICY vendors_isolation ON vendors
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

DROP POLICY IF EXISTS vendor_evidence_links_isolation ON vendor_evidence_links;
CREATE POLICY vendor_evidence_links_isolation ON vendor_evidence_links
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

DROP POLICY IF EXISTS audit_exports_isolation ON audit_exports;
CREATE POLICY audit_exports_isolation ON audit_exports
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

DROP POLICY IF EXISTS reminders_isolation ON reminders;
CREATE POLICY reminders_isolation ON reminders
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

-- Seed a couple of demo vendors for acme (init scripts run once per volume)
INSERT INTO vendors (tenant_id, name, status, contact_email, website, notes, questionnaire_uri)
SELECT v.*
FROM (
  VALUES
    (
      '11111111-1111-1111-1111-111111111111'::uuid,
      'CloudHost EU',
      'active',
      'security@cloudhost.example',
      'https://cloudhost.example',
      'Primary infra provider — ISO 27001 claimed.',
      'https://example.com/questionnaires/cloudhost-2026.pdf'
    ),
    (
      '11111111-1111-1111-1111-111111111111'::uuid,
      'PayRail Billing',
      'review',
      'compliance@payrail.example',
      'https://payrail.example',
      'Payment processor under annual review.',
      NULL
    )
) AS v(tenant_id, name, status, contact_email, website, notes, questionnaire_uri)
WHERE NOT EXISTS (
  SELECT 1 FROM vendors existing
  WHERE existing.tenant_id = v.tenant_id AND existing.name = v.name
);
