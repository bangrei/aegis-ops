import { mkdir } from "fs/promises";
import path from "path";

export function exportRoot(): string {
  return (
    process.env.EXPORT_STORAGE_PATH ??
    path.join(process.cwd(), ".data", "exports")
  );
}

export function absoluteExportPath(storageKey: string): string {
  const root = path.resolve(exportRoot());
  const abs = path.resolve(path.join(root, storageKey));
  if (!abs.startsWith(root + path.sep) && abs !== root) {
    throw new Error("Invalid export storage key");
  }
  return abs;
}

export async function ensureExportDir(
  tenantId: string,
  exportId: string,
): Promise<{ storageKey: string; absPath: string }> {
  const storageKey = path.posix.join(tenantId, exportId, "audit-pack.zip");
  const absPath = absoluteExportPath(storageKey);
  await mkdir(path.dirname(absPath), { recursive: true });
  return { storageKey, absPath };
}
