-- Phase 2: evidence retention metadata + GDPR / ISO control pack seed
-- Fresh Compose volumes run all db/init/*.sql. Existing volumes: docker compose down -v

ALTER TABLE evidence
  ADD COLUMN IF NOT EXISTS original_filename TEXT,
  ADD COLUMN IF NOT EXISTS mime_type TEXT,
  ADD COLUMN IF NOT EXISTS byte_size BIGINT,
  ADD COLUMN IF NOT EXISTS storage_key TEXT,
  ADD COLUMN IF NOT EXISTS retention_policy TEXT NOT NULL DEFAULT '7y'
    CHECK (retention_policy IN ('1y', '3y', '7y', '10y', 'indefinite')),
  ADD COLUMN IF NOT EXISTS retained_until TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS legal_hold BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_evidence_control ON evidence(control_id);
CREATE INDEX IF NOT EXISTS idx_controls_status ON controls(tenant_id, status);
CREATE INDEX IF NOT EXISTS idx_controls_due ON controls(tenant_id, due_at);

-- ISO 27001 framework for demo tenant
INSERT INTO frameworks (tenant_id, code, name, version)
VALUES (
  '11111111-1111-1111-1111-111111111111',
  'ISO27001',
  'ISO/IEC 27001 Information Security',
  '2022'
)
ON CONFLICT (tenant_id, code) DO NOTHING;

-- GDPR practical control pack
INSERT INTO controls (tenant_id, framework_id, code, title, description, status, due_at)
SELECT
  f.tenant_id,
  f.id,
  c.code,
  c.title,
  c.description,
  'open',
  now() + (c.due_offset || ' days')::interval
FROM frameworks f
CROSS JOIN (
  VALUES
    ('GDPR-01', 'Lawful basis register', 'Maintain a register of processing activities with documented lawful basis (Art. 6).', 30),
    ('GDPR-02', 'Records of processing (Art. 30)', 'Document categories of data subjects, personal data, recipients, and retention.', 45),
    ('GDPR-03', 'Privacy notice', 'Publish and maintain privacy notices for website, customers, and employees.', 30),
    ('GDPR-04', 'Data subject rights procedure', 'Procedure and SLA for access, rectification, erasure, and portability requests.', 60),
    ('GDPR-05', 'Breach notification procedure', '72-hour supervisory authority notification playbook and incident log.', 21),
    ('GDPR-06', 'DPIA process', 'Trigger criteria and template for data protection impact assessments (Art. 35).', 90),
    ('GDPR-07', 'Data retention schedule', 'Retention periods per data category with deletion / anonymisation evidence.', 60),
    ('GDPR-08', 'Processor agreements (Art. 28)', 'Signed DPAs with subprocessors; maintain current subprocessor list.', 45),
    ('GDPR-09', 'International transfers', 'SCCs / adequacy assessment for transfers outside the EEA.', 90),
    ('GDPR-10', 'Consent management', 'Where consent is used: capture, withdraw, and evidence of affirmative action.', 45)
) AS c(code, title, description, due_offset)
WHERE f.tenant_id = '11111111-1111-1111-1111-111111111111'
  AND f.code = 'GDPR'
ON CONFLICT (tenant_id, framework_id, code) DO NOTHING;

-- ISO-mapped information security subset
INSERT INTO controls (tenant_id, framework_id, code, title, description, status, due_at)
SELECT
  f.tenant_id,
  f.id,
  c.code,
  c.title,
  c.description,
  'open',
  now() + (c.due_offset || ' days')::interval
FROM frameworks f
CROSS JOIN (
  VALUES
    ('ISO-A5.1', 'Information security policies', 'Approved info-sec policy set, communicated to personnel (ISO 27001:2022 A.5.1).', 30),
    ('ISO-A5.10', 'Acceptable use of assets', 'Acceptable use rules for systems, data, and devices (A.5.10).', 45),
    ('ISO-A5.15', 'Access control', 'Access control policy: least privilege, joiner/mover/leaver (A.5.15).', 30),
    ('ISO-A5.19', 'Supplier relationships', 'Security requirements in supplier agreements; inventory of critical vendors (A.5.19).', 60),
    ('ISO-A6.3', 'Security awareness', 'Periodic awareness training with attendance evidence (A.6.3).', 90),
    ('ISO-A8.1', 'User endpoint devices', 'Endpoint hardening / MDM baseline for company devices (A.8.1).', 45),
    ('ISO-A8.8', 'Vulnerability management', 'Patch cadence and vulnerability triage process (A.8.8).', 30),
    ('ISO-A8.13', 'Information backup', 'Backup policy, restore tests, and off-site / immutable copies (A.8.13).', 60),
    ('ISO-A8.15', 'Logging', 'Centralised logging of security-relevant events with retention (A.8.15).', 45),
    ('ISO-A8.24', 'Cryptography', 'Encryption at rest / in transit standards and key management notes (A.8.24).', 60)
) AS c(code, title, description, due_offset)
WHERE f.tenant_id = '11111111-1111-1111-1111-111111111111'
  AND f.code = 'ISO27001'
ON CONFLICT (tenant_id, framework_id, code) DO NOTHING;

-- Mark a couple of controls overdue for dashboard demo realism
UPDATE controls
SET due_at = now() - interval '7 days',
    status = 'evidence_needed'
WHERE tenant_id = '11111111-1111-1111-1111-111111111111'
  AND code IN ('GDPR-05', 'ISO-A8.8');

UPDATE controls
SET status = 'in_progress',
    due_at = now() + interval '14 days'
WHERE tenant_id = '11111111-1111-1111-1111-111111111111'
  AND code IN ('GDPR-01', 'ISO-A5.1');
