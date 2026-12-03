-- Design-partner demo pack: one completed control + sample file evidence metadata.
-- Fresh Compose volumes run all db/init/*.sql. Existing volumes: docker compose down -v
-- The API DemoSeedService writes the matching blob under EVIDENCE_STORAGE_PATH on boot.

-- Mark privacy notice control complete for coverage realism
UPDATE controls
SET status = 'done',
    due_at = now() + interval '180 days'
WHERE tenant_id = '11111111-1111-1111-1111-111111111111'
  AND code = 'GDPR-03';

-- Sample evidence file metadata linked to GDPR-03 (blob bootstrap uses this id + storage_key)
INSERT INTO evidence (
  id,
  tenant_id,
  control_id,
  kind,
  title,
  uri,
  content_sha256,
  original_filename,
  mime_type,
  byte_size,
  storage_key,
  retention_policy,
  retained_until,
  legal_hold,
  created_by
)
SELECT
  '22222222-2222-2222-2222-222222222201'::uuid,
  c.tenant_id,
  c.id,
  'file',
  'Privacy notice (Acme 2026)',
  NULL,
  '03cfc0ab91d009795d619b266b3f133ab0e93b975f95fbddf066dc8256800a30',
  'privacy-notice-acme-2026.md',
  'text/markdown',
  627,
  '11111111-1111-1111-1111-111111111111/22222222-2222-2222-2222-222222222201/privacy-notice-acme-2026.md',
  '7y',
  now() + interval '7 years',
  false,
  NULL
FROM controls c
WHERE c.tenant_id = '11111111-1111-1111-1111-111111111111'
  AND c.code = 'GDPR-03'
  AND NOT EXISTS (
    SELECT 1 FROM evidence e
    WHERE e.id = '22222222-2222-2222-2222-222222222201'::uuid
  );

-- Link sample evidence to CloudHost EU for vendor register demos
INSERT INTO vendor_evidence_links (tenant_id, vendor_id, evidence_id)
SELECT
  v.tenant_id,
  v.id,
  '22222222-2222-2222-2222-222222222201'::uuid
FROM vendors v
WHERE v.tenant_id = '11111111-1111-1111-1111-111111111111'
  AND v.name = 'CloudHost EU'
  AND EXISTS (
    SELECT 1 FROM evidence e
    WHERE e.id = '22222222-2222-2222-2222-222222222201'::uuid
  )
  AND NOT EXISTS (
    SELECT 1 FROM vendor_evidence_links vel
    WHERE vel.vendor_id = v.id
      AND vel.evidence_id = '22222222-2222-2222-2222-222222222201'::uuid
  );
