"use client";

import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import Link from "next/link";
import { RequireAuth } from "@/components/require-auth";
import { apiFetch } from "@/lib/api";

type Coverage = {
  total: number;
  done: number;
  overdue: number;
  inProgress: number;
  open: number;
  evidenceNeeded: number;
  percentComplete: number;
  byFramework: Array<{
    code: string;
    name: string;
    total: number;
    done: number;
    overdue: number;
    percentComplete: number;
  }>;
};

export default function CoveragePage() {
  return (
    <RequireAuth>
      <CoverageDashboard />
    </RequireAuth>
  );
}

function CoverageDashboard() {
  const { data: session } = useSession();
  const [coverage, setCoverage] = useState<Coverage | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!session?.accessToken) return;
    let cancelled = false;
    apiFetch<Coverage>("/dashboard/coverage", session.accessToken)
      .then((body) => {
        if (!cancelled) setCoverage(body);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [session?.accessToken]);

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <p className="eyebrow">Workspace</p>
          <h1>Coverage</h1>
          <p className="lede">
            Control completion and overdue pressure across seeded GDPR and
            ISO-mapped packs.
          </p>
        </div>
        <Link className="btn btn-primary" href="/app/controls">
          Browse controls
        </Link>
      </header>

      {error && <p className="error">{error}</p>}
      {!coverage && !error && <p className="muted">Loading coverage…</p>}

      {coverage && coverage.total === 0 && (
        <section className="panel notice" aria-label="Empty workspace">
          <h2>Start demo pack</h2>
          <p className="lede">
            No controls yet for this tenant. Fresh Compose volumes seed GDPR +
            ISO packs plus sample evidence for Acme. Recreate Postgres if the
            init scripts never ran:
          </p>
          <pre className="mono">docker compose down -v && docker compose up --build -d</pre>
          <p className="muted">
            Partner walkthrough: see{" "}
            <span className="mono">docs/partner-demo.md</span> in the repo.
          </p>
        </section>
      )}

      {coverage && coverage.total > 0 && (
        <>
          <section className="panel notice demo-pack" aria-label="Demo pack">
            <h2>Demo pack ready</h2>
            <p className="lede">
              Seeded Acme workspace: GDPR + ISO controls, one completed control
              with privacy-notice evidence, and sample vendors. Walk controls →
              evidence → export → vendors → billing (Stripe test mode).
            </p>
            <p className="muted">
              Script: <span className="mono">docs/partner-demo.md</span>
              {" · "}
              <Link className="table-link" href="/app/controls">
                Controls
              </Link>
              {" · "}
              <Link className="table-link" href="/app/evidence">
                Evidence
              </Link>
              {" · "}
              <Link className="table-link" href="/app/exports">
                Exports
              </Link>
              {" · "}
              <Link className="table-link" href="/app/vendors">
                Vendors
              </Link>
              {" · "}
              <Link className="table-link" href="/app/billing">
                Billing
              </Link>
            </p>
          </section>

          <section className="metric-row" aria-label="Coverage summary">
            <article className="metric">
              <p className="metric-label">Complete</p>
              <p className="metric-value">
                <span className="metric-num">{coverage.percentComplete}</span>
                <span className="metric-unit">%</span>
              </p>
              <div
                className="progress"
                role="progressbar"
                aria-valuenow={coverage.percentComplete}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <div
                  className="progress-bar"
                  style={{ width: `${coverage.percentComplete}%` }}
                />
              </div>
              <p className="muted">
                {coverage.done} of {coverage.total} controls done
              </p>
            </article>
            <article className="metric metric-warn">
              <p className="metric-label">Overdue</p>
              <p className="metric-value">
                <span className="metric-num">{coverage.overdue}</span>
              </p>
              <p className="muted">Past due and not done</p>
            </article>
            <article className="metric">
              <p className="metric-label">In flight</p>
              <p className="metric-value">
                <span className="metric-num">{coverage.inProgress}</span>
              </p>
              <p className="muted">
                {coverage.open} open · {coverage.evidenceNeeded} need evidence
              </p>
            </article>
          </section>

          <section className="panel wide">
            <h2>By framework</h2>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Framework</th>
                  <th>Done</th>
                  <th>Overdue</th>
                  <th>Coverage</th>
                </tr>
              </thead>
              <tbody>
                {coverage.byFramework.map((f) => (
                  <tr key={f.code}>
                    <td>
                      <strong>{f.code}</strong>
                      <div className="muted">{f.name}</div>
                    </td>
                    <td>
                      {f.done}/{f.total}
                    </td>
                    <td>{f.overdue}</td>
                    <td>
                      <div className="progress compact">
                        <div
                          className="progress-bar"
                          style={{ width: `${f.percentComplete}%` }}
                        />
                      </div>
                      <span className="muted">{f.percentComplete}%</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </>
      )}
    </div>
  );
}
