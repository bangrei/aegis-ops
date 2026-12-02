import { createWriteStream } from "fs";
import { readFile } from "fs/promises";
import path from "path";
import archiver from "archiver";
import type { PoolClient } from "pg";
import { absoluteEvidencePath, sha256 } from "../evidence/evidence.storage";
import { ensureExportDir } from "./export.storage";

export type ExportBuildResult = {
  storageKey: string;
  contentSha256: string;
  byteSize: number;
  manifest: Record<string, unknown>;
};

type ControlRow = {
  id: string;
  code: string;
  title: string;
  description: string | null;
  status: string;
  due_at: Date | null;
  framework_code: string;
  framework_name: string;
  owner_email: string | null;
};

type EvidenceRow = {
  id: string;
  control_id: string | null;
  kind: string;
  title: string;
  uri: string | null;
  content_sha256: string | null;
  original_filename: string | null;
  mime_type: string | null;
  storage_key: string | null;
  retention_policy: string;
  legal_hold: boolean;
  created_at: Date;
};

export async function buildAuditZip(opts: {
  client: PoolClient;
  tenantId: string;
  exportId: string;
  frameworkCode?: string | null;
}): Promise<ExportBuildResult> {
  const { client, tenantId, exportId, frameworkCode } = opts;

  const tenant = await client.query<{ slug: string; name: string }>(
    `SELECT slug, name FROM tenants WHERE id = $1`,
    [tenantId],
  );
  const tenantRow = tenant.rows[0];
  if (!tenantRow) {
    throw new Error("Tenant not found");
  }

  const controlParams: unknown[] = [tenantId];
  let controlFilter = "";
  if (frameworkCode) {
    controlParams.push(frameworkCode);
    controlFilter = ` AND f.code = $${controlParams.length}`;
  }

  const controls = await client.query<ControlRow>(
    `SELECT c.id, c.code, c.title, c.description, c.status, c.due_at,
            f.code AS framework_code, f.name AS framework_name,
            u.email AS owner_email
     FROM controls c
     JOIN frameworks f ON f.id = c.framework_id
     LEFT JOIN users u ON u.id = c.owner_user_id
     WHERE c.tenant_id = $1 ${controlFilter}
     ORDER BY f.code, c.code`,
    controlParams,
  );

  const controlIds = controls.rows.map((c) => c.id);
  let evidenceRows: EvidenceRow[] = [];

  if (frameworkCode) {
    if (controlIds.length > 0) {
      const evidence = await client.query<EvidenceRow>(
        `SELECT e.id, e.control_id, e.kind, e.title, e.uri, e.content_sha256,
                e.original_filename, e.mime_type, e.storage_key,
                e.retention_policy, e.legal_hold, e.created_at
         FROM evidence e
         WHERE e.tenant_id = $1 AND e.control_id = ANY($2::uuid[])
         ORDER BY e.created_at`,
        [tenantId, controlIds],
      );
      evidenceRows = evidence.rows;
    }
  } else {
    const evidence = await client.query<EvidenceRow>(
      `SELECT e.id, e.control_id, e.kind, e.title, e.uri, e.content_sha256,
              e.original_filename, e.mime_type, e.storage_key,
              e.retention_policy, e.legal_hold, e.created_at
       FROM evidence e
       WHERE e.tenant_id = $1
       ORDER BY e.created_at`,
      [tenantId],
    );
    evidenceRows = evidence.rows;
  }

  const controlsManifest = controls.rows.map((c) => ({
    id: c.id,
    code: c.code,
    title: c.title,
    description: c.description,
    status: c.status,
    dueAt: c.due_at ? new Date(c.due_at).toISOString() : null,
    frameworkCode: c.framework_code,
    frameworkName: c.framework_name,
    ownerEmail: c.owner_email,
  }));

  const fileEntries: Array<{
    evidenceId: string;
    archivePath: string;
    sha256: string | null;
    storageKey: string;
  }> = [];

  const evidenceManifest = evidenceRows.map((e) => {
    let archivePath: string | null = null;
    if (e.kind === "file" && e.storage_key) {
      const safe =
        (e.original_filename ?? "evidence.bin")
          .replace(/[^a-zA-Z0-9._-]+/g, "_")
          .slice(0, 120) || "evidence.bin";
      archivePath = path.posix.join("evidence", e.id, safe);
      fileEntries.push({
        evidenceId: e.id,
        archivePath,
        sha256: e.content_sha256,
        storageKey: e.storage_key,
      });
    }
    return {
      id: e.id,
      controlId: e.control_id,
      kind: e.kind,
      title: e.title,
      uri: e.uri,
      contentSha256: e.content_sha256,
      originalFilename: e.original_filename,
      mimeType: e.mime_type,
      retentionPolicy: e.retention_policy,
      legalHold: e.legal_hold,
      createdAt: new Date(e.created_at).toISOString(),
      archivePath,
    };
  });

  const { storageKey, absPath } = await ensureExportDir(tenantId, exportId);

  await new Promise<void>((resolve, reject) => {
    const output = createWriteStream(absPath);
    const archive = archiver("zip", { zlib: { level: 9 } });

    output.on("close", () => resolve());
    output.on("error", reject);
    archive.on("error", reject);
    archive.pipe(output);

    const packManifest = {
      generatedAt: new Date().toISOString(),
      tenant: {
        id: tenantId,
        slug: tenantRow.slug,
        name: tenantRow.name,
      },
      frameworkFilter: frameworkCode ?? null,
      controls: controlsManifest,
      evidence: evidenceManifest,
      hashes: fileEntries.map((f) => ({
        evidenceId: f.evidenceId,
        archivePath: f.archivePath,
        sha256: f.sha256,
      })),
    };

    archive.append(JSON.stringify(packManifest, null, 2), {
      name: "manifest.json",
    });
    archive.append(
      [
        "framework\tcode\ttitle\tstatus\tdueAt\towner",
        ...controlsManifest.map((c) =>
          [
            c.frameworkCode,
            c.code,
            c.title.replace(/\t/g, " "),
            c.status,
            c.dueAt ?? "",
            c.ownerEmail ?? "",
          ].join("\t"),
        ),
      ].join("\n"),
      { name: "controls.tsv" },
    );
    archive.append(
      [
        "evidenceId\tarchivePath\tsha256",
        ...fileEntries.map(
          (f) => `${f.evidenceId}\t${f.archivePath}\t${f.sha256 ?? ""}`,
        ),
      ].join("\n"),
      { name: "hashes.tsv" },
    );

    for (const entry of fileEntries) {
      try {
        const abs = absoluteEvidencePath(entry.storageKey);
        archive.file(abs, { name: entry.archivePath });
      } catch {
        archive.append(`Missing evidence blob for ${entry.evidenceId}\n`, {
          name: path.posix.join(
            "evidence",
            entry.evidenceId,
            "MISSING.txt",
          ),
        });
      }
    }

    void archive.finalize();
  });

  const zipBuffer = await readFile(absPath);
  const contentSha256 = sha256(zipBuffer);

  return {
    storageKey,
    contentSha256,
    byteSize: zipBuffer.length,
    manifest: {
      generatedAt: new Date().toISOString(),
      tenant: {
        id: tenantId,
        slug: tenantRow.slug,
        name: tenantRow.name,
      },
      frameworkFilter: frameworkCode ?? null,
      controlCount: controls.rows.length,
      evidenceCount: evidenceRows.length,
      fileCount: fileEntries.length,
      zipSha256: contentSha256,
    },
  };
}
