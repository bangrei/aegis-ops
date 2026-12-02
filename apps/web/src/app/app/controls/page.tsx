"use client";

import { useEffect, useMemo, useState } from "react";
import { useSession } from "next-auth/react";
import Link from "next/link";
import { RequireAuth } from "@/components/require-auth";
import { apiFetch } from "@/lib/api";

type Control = {
  id: string;
  code: string;
  title: string;
  status: string;
  dueAt: string | null;
  overdue: boolean;
  framework: { code: string; name: string };
  owner: { id: string; email: string | null; displayName: string | null } | null;
  evidenceCount: number;
};

export default function ControlsPage() {
  return (
    <RequireAuth>
      <ControlsList />
    </RequireAuth>
  );
}

function ControlsList() {
  const { data: session } = useSession();
  const [controls, setControls] = useState<Control[]>([]);
  const [framework, setFramework] = useState("");
  const [status, setStatus] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!session?.accessToken) return;
    let cancelled = false;
    setLoading(true);
    const qs = new URLSearchParams();
    if (framework) qs.set("framework", framework);
    if (status) qs.set("status", status);
    const q = qs.toString();
    apiFetch<{ controls: Control[] }>(
      `/controls${q ? `?${q}` : ""}`,
      session.accessToken,
    )
      .then((body) => {
        if (!cancelled) setControls(body.controls);
      })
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
  }, [session?.accessToken, framework, status]);

  const frameworks = useMemo(() => {
    const set = new Set(controls.map((c) => c.framework.code));
    return Array.from(set).sort();
  }, [controls]);

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <p className="eyebrow">Control library</p>
          <h1>Controls</h1>
          <p className="lede">
            Assign owners, track status and due dates for the GDPR + ISO pack.
          </p>
        </div>
      </header>

      <div className="filter-row">
        <label>
          Framework
          <select
            value={framework}
            onChange={(e) => setFramework(e.target.value)}
          >
            <option value="">All</option>
            {(frameworks.length
              ? frameworks
              : ["GDPR", "ISO27001"]
            ).map((code) => (
              <option key={code} value={code}>
                {code}
              </option>
            ))}
          </select>
        </label>
        <label>
          Status
          <select value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">All</option>
            <option value="open">open</option>
            <option value="in_progress">in_progress</option>
            <option value="evidence_needed">evidence_needed</option>
            <option value="done">done</option>
          </select>
        </label>
      </div>

      {error && <p className="error">{error}</p>}
      {loading && <p className="muted">Loading controls…</p>}

      {!loading && !error && (
        <section className="panel wide">
          <table className="data-table">
            <thead>
              <tr>
                <th>Code</th>
                <th>Title</th>
                <th>Status</th>
                <th>Owner</th>
                <th>Due</th>
                <th>Evidence</th>
              </tr>
            </thead>
            <tbody>
              {controls.map((c) => (
                <tr key={c.id}>
                  <td>
                    <Link href={`/app/controls/${c.id}`} className="table-link">
                      {c.code}
                    </Link>
                    <div className="muted">{c.framework.code}</div>
                  </td>
                  <td>{c.title}</td>
                  <td>
                    <span className={`status-pill status-${c.status}`}>
                      {c.status}
                    </span>
                  </td>
                  <td>
                    {c.owner?.displayName || c.owner?.email || (
                      <span className="muted">Unassigned</span>
                    )}
                  </td>
                  <td className={c.overdue ? "error" : undefined}>
                    {c.dueAt
                      ? new Date(c.dueAt).toLocaleDateString()
                      : "—"}
                    {c.overdue ? " · overdue" : ""}
                  </td>
                  <td>{c.evidenceCount}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {controls.length === 0 && (
            <p className="muted">
              No controls yet. Ensure the demo tenant seed migration ran
              (`db/init/003_controls_evidence.sql`).
            </p>
          )}
        </section>
      )}
    </div>
  );
}
