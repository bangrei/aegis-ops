-- Phase 4: Stripe subscription mirror + tenant entitlements
-- Fresh Compose volumes run all db/init/*.sql. Existing volumes: docker compose down -v

ALTER TABLE tenants
  ADD COLUMN IF NOT EXISTS stripe_customer_id TEXT UNIQUE,
  ADD COLUMN IF NOT EXISTS plan TEXT NOT NULL DEFAULT 'none'
    CHECK (plan IN ('none', 'starter', 'growth', 'business')),
  ADD COLUMN IF NOT EXISTS subscription_status TEXT NOT NULL DEFAULT 'none'
    CHECK (subscription_status IN (
      'none', 'trialing', 'active', 'past_due', 'canceled',
      'incomplete', 'incomplete_expired', 'unpaid', 'paused'
    )),
  ADD COLUMN IF NOT EXISTS entitlements JSONB NOT NULL DEFAULT '{
    "plan": "none",
    "multiFramework": false,
    "maxFrameworks": 1,
    "maxVendors": 10,
    "maxEvidenceFiles": 50
  }'::jsonb;

CREATE TABLE IF NOT EXISTS subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  stripe_subscription_id TEXT NOT NULL UNIQUE,
  stripe_price_id TEXT,
  plan TEXT NOT NULL DEFAULT 'none'
    CHECK (plan IN ('none', 'starter', 'growth', 'business')),
  status TEXT NOT NULL DEFAULT 'incomplete',
  current_period_start TIMESTAMPTZ,
  current_period_end TIMESTAMPTZ,
  cancel_at_period_end BOOLEAN NOT NULL DEFAULT false,
  canceled_at TIMESTAMPTZ,
  raw JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  stripe_invoice_id TEXT NOT NULL UNIQUE,
  stripe_subscription_id TEXT,
  status TEXT,
  currency TEXT,
  amount_due INTEGER,
  amount_paid INTEGER,
  hosted_invoice_url TEXT,
  invoice_pdf TEXT,
  period_start TIMESTAMPTZ,
  period_end TIMESTAMPTZ,
  raw JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_subscriptions_tenant
  ON subscriptions(tenant_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_subscriptions_status
  ON subscriptions(tenant_id, status);
CREATE INDEX IF NOT EXISTS idx_invoices_tenant
  ON invoices(tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_tenants_stripe_customer
  ON tenants(stripe_customer_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON subscriptions TO aegis_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON invoices TO aegis_app;
GRANT SELECT, UPDATE ON tenants TO aegis_app;

ALTER TABLE subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE invoices ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS subscriptions_isolation ON subscriptions;
CREATE POLICY subscriptions_isolation ON subscriptions
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

DROP POLICY IF EXISTS invoices_isolation ON invoices;
CREATE POLICY invoices_isolation ON invoices
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

-- Demo tenant starts unsubscribed (free stub limits in entitlements default)
UPDATE tenants
SET plan = 'none',
    subscription_status = 'none',
    entitlements = '{
      "plan": "none",
      "multiFramework": false,
      "maxFrameworks": 1,
      "maxVendors": 10,
      "maxEvidenceFiles": 50
    }'::jsonb
WHERE id = '11111111-1111-1111-1111-111111111111'
  AND (plan IS NULL OR plan = 'none');
