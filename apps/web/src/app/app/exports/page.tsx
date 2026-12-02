"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { RequireAuth } from "@/components/require-auth";
import { apiFetch } from "@/lib/api";

type ExportRow = {
  id: string;
  status: string;
  frameworkCode: string | null;
  contentSha256: string | null;
  byteSize: number | null;
  downloadUrl: string | null;
  downloadExpiresAt: string | null;
  errorMessage: string | null;
  createdAt: string;
  completedAt: string | null;
};

export default function ExportsPage() {
  return (
    <RequireAuth>
      <ExportsPanel />
    </RequireAuth>
  );
}

function ExportsPanel() {
  const { data: session } = useSession();
  const [rows, setRows] = useState<ExportRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  // Default to a single framework — cross-framework ZIP needs Growth entitlements
  const [frameworkCode, setFrameworkCode] = useState("GDPR");
  const [sweeping, setSweeping] = useState(false);

  const refresh = useCallback(async () => {
    if (!session?.accessToken) return;
    const body = await apiFetch<{ exports: ExportRow[] }>(
      "/exports",
      session.accessToken,
    );
    setRows(body.exports);
  }, [session?.accessToken]);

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
  }, [session?.accessToken, refresh]);

  // Poll while any export is in flight
  useEffect(() => {
    if (!session?.accessToken) return;
    const pending = rows.some(
      (r) => r.status === "pending" || r.status === "processing",
    );
    if (!pending) return;
    const timer = setInterval(() => {
      refresh().catch(() => undefined);
    }, 2000);
    return () => clearInterval(timer);
  }, [rows, session?.accessToken, refresh]);

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    if (!session?.accessToken) return;
    setSubmitting(true);
    setError(null);
    setMessage(null);
    try {
      await apiFetch("/exports", session.accessToken, {
        method: "POST",
        body: JSON.stringify({
          frameworkCode: frameworkCode || null,
        }),
      });
      setMessage("Export queued — ZIP builds asynchronously via BullMQ");
      await refresh();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Export failed");
    } finally {
      setSubmitting(false);
    }
  }

  async function onSweep() {
    if (!session?.accessToken) return;
    setSweeping(true);
    setError(null);
    setMessage(null);
    try {
      await apiFetch("/reminders/sweep", session.accessToken, {
        method: "POST",
        body: JSON.stringify({}),
      });
      setMessage(
        "Overdue reminder sweep queued — check Mailhog if owners have email",
      );
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Sweep failed");
    } finally {
      setSweeping(false);
    }
  }

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <p className="eyebrow">Audit packs</p>
          <h1>Exports</h1>
          <p className="lede">
            Async ZIP of control metadata, evidence files, and SHA-256 hashes.
            Download links expire after 24 hours.
          </p>
        </div>
      </header>

      {error && <p className="error">{error}</p>}
      {message && <p className="toast">{message}</p>}

      <div className="split">
        <form className="panel" onSubmit={onCreate}>
          <h2>New audit export</h2>
          <label>
            Framework filter
            <select
              value={frameworkCode}
              onChange={(e) => setFrameworkCode(e.target.value)}
            >
              <option value="GDPR">GDPR</option>
              <option value="ISO27001">ISO27001</option>
              <option value="">All frameworks (Growth)</option>
            </select>
          </label>
          <p className="muted">
            Free/Starter plans must pick one framework. Growth unlocks
            cross-framework packs on Billing.
          </p>
          <button className="btn btn-primary" type="submit" disabled={submitting}>
            {submitting ? "Queuing…" : "Queue ZIP export"}
          </button>
        </form>

        <section className="panel">
          <h2>Overdue reminders</h2>
          <p className="muted">
            Stub BullMQ job that logs (and optionally emails via Mailhog)
            owners of past-due controls. Hourly sweep is registered on API
            boot.
          </p>
          <button
            className="btn"
            type="button"
            onClick={onSweep}
            disabled={sweeping}
          >
            {sweeping ? "Queuing…" : "Run reminder sweep now"}
          </button>
        </section>
      </div>

      <section className="panel wide">
        <h2>Recent exports</h2>
        {loading && <p className="muted">Loading…</p>}
        {!loading && rows.length === 0 && (
          <p className="muted">No exports yet — queue one above.</p>
        )}
        {rows.length > 0 && (
          <table className="data-table">
            <thead>
              <tr>
                <th>Created</th>
                <th>Framework</th>
                <th>Status</th>
                <th>SHA-256</th>
                <th>Size</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td>
                    {new Date(row.createdAt).toLocaleString()}
                    {row.errorMessage && (
                      <div className="error">{row.errorMessage}</div>
                    )}
                  </td>
                  <td>{row.frameworkCode ?? "All"}</td>
                  <td>
                    <span className={`status-pill status-${row.status}`}>
                      {row.status}
                    </span>
                  </td>
                  <td className="hash">
                    {row.contentSha256
                      ? `${row.contentSha256.slice(0, 12)}…`
                      : "—"}
                  </td>
                  <td>
                    {row.byteSize != null
                      ? `${Math.round(row.byteSize / 1024)} KB`
                      : "—"}
                  </td>
                  <td>
                    {row.downloadUrl ? (
                      <a className="btn btn-small" href={row.downloadUrl}>
                        Download
                      </a>
                    ) : row.status === "pending" ||
                      row.status === "processing" ? (
                      <span className="muted">Building…</span>
                    ) : (
                      "—"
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
