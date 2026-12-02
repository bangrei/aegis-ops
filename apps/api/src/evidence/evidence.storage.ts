import { createHash } from "crypto";
import { mkdir, writeFile } from "fs/promises";
import path from "path";

export function evidenceRoot(): string {
  return (
    process.env.EVIDENCE_STORAGE_PATH ??
    path.join(process.cwd(), ".data", "evidence")
  );
}

export function retentionUntil(
  policy: string,
  from: Date = new Date(),
): Date | null {
  const years: Record<string, number | null> = {
    "1y": 1,
    "3y": 3,
    "7y": 7,
    "10y": 10,
    indefinite: null,
  };
  const y = years[policy];
  if (y === undefined) return null;
  if (y === null) return null;
  const d = new Date(from);
  d.setUTCFullYear(d.getUTCFullYear() + y);
  return d;
}

export function sha256(buffer: Buffer): string {
  return createHash("sha256").update(buffer).digest("hex");
}

export async function storeEvidenceFile(opts: {
  tenantId: string;
  evidenceId: string;
  originalFilename: string;
  buffer: Buffer;
}): Promise<{ storageKey: string; contentSha256: string }> {
  const safeName = opts.originalFilename
    .replace(/[^a-zA-Z0-9._-]+/g, "_")
    .slice(0, 180);
  const storageKey = path.posix.join(
    opts.tenantId,
    opts.evidenceId,
    safeName || "upload.bin",
  );
  const abs = path.join(evidenceRoot(), storageKey);
  await mkdir(path.dirname(abs), { recursive: true });
  await writeFile(abs, opts.buffer);
  return { storageKey, contentSha256: sha256(opts.buffer) };
}

export function absoluteEvidencePath(storageKey: string): string {
  const root = path.resolve(evidenceRoot());
  const abs = path.resolve(path.join(root, storageKey));
  if (!abs.startsWith(root + path.sep) && abs !== root) {
    throw new Error("Invalid storage key");
  }
  return abs;
}
