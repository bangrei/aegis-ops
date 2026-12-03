"use client";

import { FormEvent, useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import Link from "next/link";
import { RequireAuth } from "@/components/require-auth";
import { apiBase, apiFetch } from "@/lib/api";

type EvidenceRow = {
  id: string;
  kind: string;
  title: string;
  contentSha256: string | null;
  originalFilename: string | null;
  mimeType: string | null;
  byteSize: number | null;
  retentionPolicy: string;
  retainedUntil: string | null;
  legalHold: boolean;
  control: { id: string; code: string | null; title: string | null } | null;
  createdAt: string;
};

type ControlOption = { id: string; code: string; title: string };

export default function EvidencePage() {
  return (
    <RequireAuth>
      <EvidenceLibrary />
    </RequireAuth>
  );
}

function EvidenceLibrary() {
  const { data: session } = useSession();
  const [rows, setRows] = useState<EvidenceRow[]>([]);
  const [controls, setControls] = useState<ControlOption[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const [title, setTitle] = useState("");
  const [controlId, setControlId] = useState("");
  const [retentionPolicy, setRetentionPolicy] = useState("7y");
  const [legalHold, setLegalHold] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);

  async function refresh() {
    if (!session?.accessToken) return;
    const [evidenceBody, controlsBody] = await Promise.all([
      apiFetch<{ evidence: EvidenceRow[] }>("/evidence", session.accessToken),
      apiFetch<{ controls: ControlOption[] }>(
        "/controls",
        session.accessToken,
      ),
    ]);
    setRows(evidenceBody.evidence);
    setControls(
      controlsBody.controls.map((c) => ({
        id: c.id,
        code: c.code,
        title: c.title,
      })),
    );
  }

  useEffect(() => {
    if (!session?.accessToken) return;
    let cancelled = false;
    setLoading(true);
    refresh()
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.accessToken]);

  async function onUpload(e: FormEvent) {
    e.preventDefault();
    if (!session?.accessToken || !file) return;
    setUploading(true);
    setError(null);
    setMessage(null);
    try {
      const form = new FormData();
      form.set("file", file);
      form.set("title", title || file.name);
      form.set("retentionPolicy", retentionPolicy);
      form.set("legalHold", legalHold ? "true" : "false");
      if (controlId) form.set("controlId", controlId);
      await apiFetch("/evidence/upload", session.accessToken, {
        method: "POST",
        body: form,
      });
      setFile(null);
      setTitle("");
      setMessage("Upload complete — SHA-256 stored with retention metadata");
      await refresh();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploading(false);
    }
  }

  function downloadUrl(id: string) {
    return `${apiBase()}/evidence/${id}/download`;
  }

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <p className="eyebrow">Proof artifacts</p>
          <h1>Evidence</h1>
          <p className="lede">
            Upload files linked to controls. Content is hashed (SHA-256) and
            tagged with retention policy.
          </p>
        </div>
      </header>

      {error && <p className="error">{error}</p>}
      {message && <p className="toast">{message}</p>}

      <form className="panel" onSubmit={onUpload}>
        <h2>Upload file</h2>
        <div className="form-grid">
          <label>
            Title
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Optional display title"
            />
          </label>
          <label>
            Link to control
            <select
              value={controlId}
              onChange={(e) => setControlId(e.target.value)}
            >
              <option value="">None</option>
              {controls.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code} — {c.title}
                </option>
              ))}
            </select>
          </label>
          <label>
            Retention
            <select
              value={retentionPolicy}
              onChange={(e) => setRetentionPolicy(e.target.value)}
            >
              <option value="1y">1 year</option>
              <option value="3y">3 years</option>
              <option value="7y">7 years</option>
              <option value="10y">10 years</option>
              <option value="indefinite">Indefinite</option>
            </select>
          </label>
          <label className="checkbox">
            <input
              type="checkbox"
              checked={legalHold}
              onChange={(e) => setLegalHold(e.target.checked)}
            />
            Legal hold
          </label>
          <label>
            File
            <input
              type="file"
              required
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            />
          </label>
        </div>
        <button
          className="btn btn-primary"
          type="submit"
          disabled={uploading || !file}
        >
          {uploading ? "Uploading…" : "Upload evidence"}
        </button>
      </form>

      <section className="panel wide">
        <h2>Library</h2>
        {loading && <p className="muted">Loading…</p>}
        {!loading && rows.length === 0 && (
          <div className="empty-state">
            <p className="muted">
              No evidence yet. Fresh Compose seeds a sample privacy-notice file
              for Acme (GDPR-03). If this library is empty, recreate volumes (
              <span className="mono">docker compose down -v</span>) or upload a
              file above.
            </p>
          </div>
        )}
        {rows.length > 0 && (
          <table className="data-table">
            <thead>
              <tr>
                <th>Title</th>
                <th>Control</th>
                <th>SHA-256</th>
                <th>Retention</th>
                <th>Size</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((e) => (
                <tr key={e.id}>
                  <td>
                    <strong>{e.title}</strong>
                    <div className="muted">
                      {e.kind}
                      {e.legalHold ? " · legal hold" : ""}
                    </div>
                  </td>
                  <td>
                    {e.control ? (
                      <Link
                        href={`/app/controls/${e.control.id}`}
                        className="table-link"
                      >
                        {e.control.code}
                      </Link>
                    ) : (
                      <span className="muted">—</span>
                    )}
                  </td>
                  <td className="mono hash">
                    {e.contentSha256
                      ? `${e.contentSha256.slice(0, 16)}…`
                      : "—"}
                  </td>
                  <td>
                    {e.retentionPolicy}
                    {e.retainedUntil
                      ? ` · ${new Date(e.retainedUntil).toLocaleDateString()}`
                      : ""}
                  </td>
                  <td>
                    {e.byteSize != null
                      ? `${Math.round(e.byteSize / 1024)} KB`
                      : "—"}
                  </td>
                  <td>
                    {e.kind === "file" && session?.accessToken && (
                      <a
                        className="btn btn-ghost btn-small"
                        href={downloadUrl(e.id)}
                        onClick={async (ev) => {
                          ev.preventDefault();
                          const res = await fetch(downloadUrl(e.id), {
                            headers: {
                              Authorization: `Bearer ${session.accessToken}`,
                            },
                          });
                          if (!res.ok) {
                            setError(`Download failed (${res.status})`);
                            return;
                          }
                          const blob = await res.blob();
                          const url = URL.createObjectURL(blob);
                          const a = document.createElement("a");
                          a.href = url;
                          a.download = e.originalFilename || e.title;
                          a.click();
                          URL.revokeObjectURL(url);
                        }}
                      >
                        Download
                      </a>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
