"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import Link from "next/link";
import { RequireAuth } from "@/components/require-auth";
import { apiFetch } from "@/lib/api";

type EvidenceOption = { id: string; title: string };

type VendorRow = {
  id: string;
  name: string;
  status: string;
  contactEmail: string | null;
  website: string | null;
  notes: string | null;
  questionnaireUri: string | null;
  evidenceLinks: Array<{
    id: string;
    evidenceId: string;
    label: string | null;
    evidenceTitle: string | null;
  }>;
  createdAt: string;
  updatedAt: string;
};

const STATUSES = ["prospect", "active", "review", "offboarded"] as const;

export default function VendorsPage() {
  return (
    <RequireAuth>
      <VendorsPanel />
    </RequireAuth>
  );
}

function VendorsPanel() {
  const { data: session } = useSession();
  const [rows, setRows] = useState<VendorRow[]>([]);
  const [evidence, setEvidence] = useState<EvidenceOption[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState("");

  const [name, setName] = useState("");
  const [status, setStatus] = useState<string>("prospect");
  const [createEmail, setCreateEmail] = useState("");
  const [createWebsite, setCreateWebsite] = useState("");
  const [createQuestionnaire, setCreateQuestionnaire] = useState("");
  const [createNotes, setCreateNotes] = useState("");
  const [saving, setSaving] = useState(false);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editEmail, setEditEmail] = useState("");
  const [editWebsite, setEditWebsite] = useState("");
  const [editQuestionnaire, setEditQuestionnaire] = useState("");
  const [editNotes, setEditNotes] = useState("");
  const [attachEvidenceId, setAttachEvidenceId] = useState("");
  const [attachLabel, setAttachLabel] = useState("");

  const refresh = useCallback(async () => {
    if (!session?.accessToken) return;
    const qs = statusFilter ? `?status=${encodeURIComponent(statusFilter)}` : "";
    const [vendorsBody, evidenceBody] = await Promise.all([
      apiFetch<{ vendors: VendorRow[] }>(
        `/vendors${qs}`,
        session.accessToken,
      ),
      apiFetch<{ evidence: EvidenceOption[] }>(
        "/evidence",
        session.accessToken,
      ),
    ]);
    setRows(vendorsBody.vendors);
    setEvidence(
      evidenceBody.evidence.map((e) => ({ id: e.id, title: e.title })),
    );
  }, [session?.accessToken, statusFilter]);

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

  const selected = rows.find((r) => r.id === selectedId) ?? null;

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    if (!session?.accessToken) return;
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      const created = await apiFetch<{ vendor: VendorRow }>(
        "/vendors",
        session.accessToken,
        {
          method: "POST",
          body: JSON.stringify({
            name,
            status,
            contactEmail: createEmail || null,
            website: createWebsite || null,
            questionnaireUri: createQuestionnaire || null,
            notes: createNotes || null,
          }),
        },
      );
      setName("");
      setCreateEmail("");
      setCreateWebsite("");
      setCreateQuestionnaire("");
      setCreateNotes("");
      setStatus("prospect");
      setMessage(`Vendor “${created.vendor.name}” created`);
      setSelectedId(created.vendor.id);
      await refresh();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Create failed");
    } finally {
      setSaving(false);
    }
  }

  async function onUpdateStatus(next: string) {
    if (!session?.accessToken || !selected) return;
    setError(null);
    try {
      await apiFetch(`/vendors/${selected.id}`, session.accessToken, {
        method: "PATCH",
        body: JSON.stringify({ status: next }),
      });
      setMessage("Status updated");
      await refresh();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Update failed");
    }
  }

  async function onSaveQuestionnaire(e: FormEvent) {
    e.preventDefault();
    if (!session?.accessToken || !selected) return;
    setError(null);
    try {
      await apiFetch(`/vendors/${selected.id}`, session.accessToken, {
        method: "PATCH",
        body: JSON.stringify({
          questionnaireUri: editQuestionnaire || null,
          notes: editNotes || null,
          contactEmail: editEmail || null,
          website: editWebsite || null,
        }),
      });
      setMessage("Vendor details saved");
      await refresh();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Save failed");
    }
  }

  async function onAttach(e: FormEvent) {
    e.preventDefault();
    if (!session?.accessToken || !selected || !attachEvidenceId) return;
    setError(null);
    try {
      await apiFetch(`/vendors/${selected.id}/evidence`, session.accessToken, {
        method: "POST",
        body: JSON.stringify({
          evidenceId: attachEvidenceId,
          label: attachLabel || null,
        }),
      });
      setAttachEvidenceId("");
      setAttachLabel("");
      setMessage("Evidence linked");
      await refresh();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Attach failed");
    }
  }

  async function onDetach(evidenceId: string) {
    if (!session?.accessToken || !selected) return;
    try {
      await apiFetch(
        `/vendors/${selected.id}/evidence/${evidenceId}`,
        session.accessToken,
        { method: "DELETE" },
      );
      await refresh();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Detach failed");
    }
  }

  async function onDelete() {
    if (!session?.accessToken || !selected) return;
    if (!window.confirm(`Delete vendor “${selected.name}”?`)) return;
    try {
      await apiFetch(`/vendors/${selected.id}`, session.accessToken, {
        method: "DELETE",
      });
      setSelectedId(null);
      setMessage("Vendor deleted");
      await refresh();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Delete failed");
    }
  }

  useEffect(() => {
    if (!selected) return;
    setEditQuestionnaire(selected.questionnaireUri ?? "");
    setEditNotes(selected.notes ?? "");
    setEditEmail(selected.contactEmail ?? "");
    setEditWebsite(selected.website ?? "");
  }, [selected]);

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <p className="eyebrow">Third parties</p>
          <h1>Vendors</h1>
          <p className="lede">
            Light vendor register — status, questionnaire link, and evidence
            attachments for security reviews.
          </p>
        </div>
      </header>

      {error && <p className="error">{error}</p>}
      {message && <p className="toast">{message}</p>}

      <div className="filter-row">
        <label>
          Status
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="">All</option>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="split">
        <form className="panel" onSubmit={onCreate}>
          <h2>Add vendor</h2>
          <label>
            Name
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Vendor legal / trading name"
            />
          </label>
          <label>
            Status
            <select value={status} onChange={(e) => setStatus(e.target.value)}>
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </label>
          <label>
            Contact email
            <input
              type="email"
              value={createEmail}
              onChange={(e) => setCreateEmail(e.target.value)}
            />
          </label>
          <label>
            Website
            <input
              value={createWebsite}
              onChange={(e) => setCreateWebsite(e.target.value)}
              placeholder="https://"
            />
          </label>
          <label>
            Questionnaire URL
            <input
              value={createQuestionnaire}
              onChange={(e) => setCreateQuestionnaire(e.target.value)}
              placeholder="https://… or shared drive link"
            />
          </label>
          <label>
            Notes
            <textarea
              rows={3}
              value={createNotes}
              onChange={(e) => setCreateNotes(e.target.value)}
            />
          </label>
          <button className="btn btn-primary" type="submit" disabled={saving}>
            {saving ? "Saving…" : "Create vendor"}
          </button>
        </form>

        <section className="panel wide">
          <h2>Register</h2>
          {loading && <p className="muted">Loading…</p>}
          {!loading && rows.length === 0 && (
            <p className="muted">No vendors yet.</p>
          )}
          {rows.length > 0 && (
            <table className="data-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Status</th>
                  <th>Questionnaire</th>
                  <th>Evidence</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr
                    key={row.id}
                    className={selectedId === row.id ? "row-active" : undefined}
                  >
                    <td>
                      <button
                        type="button"
                        className="table-link link-button"
                        onClick={() => setSelectedId(row.id)}
                      >
                        {row.name}
                      </button>
                      {row.contactEmail && (
                        <div className="muted">{row.contactEmail}</div>
                      )}
                    </td>
                    <td>
                      <span className={`status-pill status-${row.status}`}>
                        {row.status}
                      </span>
                    </td>
                    <td>
                      {row.questionnaireUri ? (
                        <a
                          href={row.questionnaireUri}
                          target="_blank"
                          rel="noreferrer"
                        >
                          Open
                        </a>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td>{row.evidenceLinks.length}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>

      {selected && (
        <section className="panel wide">
          <div className="page-header" style={{ marginBottom: "0.75rem" }}>
            <div>
              <h2 style={{ margin: 0 }}>{selected.name}</h2>
              <p className="muted">
                Updated {new Date(selected.updatedAt).toLocaleString()}
              </p>
            </div>
            <button className="btn btn-small" type="button" onClick={onDelete}>
              Delete
            </button>
          </div>

          <div className="form-grid">
            <label>
              Status
              <select
                value={selected.status}
                onChange={(e) => onUpdateStatus(e.target.value)}
              >
                {STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <form onSubmit={onSaveQuestionnaire}>
            <div className="form-grid">
              <label>
                Contact email
                <input
                  type="email"
                  value={editEmail}
                  onChange={(e) => setEditEmail(e.target.value)}
                />
              </label>
              <label>
                Website
                <input
                  value={editWebsite}
                  onChange={(e) => setEditWebsite(e.target.value)}
                />
              </label>
              <label>
                Questionnaire URL
                <input
                  value={editQuestionnaire}
                  onChange={(e) => setEditQuestionnaire(e.target.value)}
                />
              </label>
            </div>
            <label>
              Notes
              <textarea
                rows={3}
                value={editNotes}
                onChange={(e) => setEditNotes(e.target.value)}
              />
            </label>
            <button className="btn" type="submit">
              Save details
            </button>
          </form>

          <h3>Linked evidence</h3>
          {selected.evidenceLinks.length === 0 && (
            <p className="muted">No evidence attached yet.</p>
          )}
          <ul className="simple-list">
            {selected.evidenceLinks.map((link) => (
              <li key={link.id}>
                <span>
                  {link.label || link.evidenceTitle || link.evidenceId}
                </span>{" "}
                <Link
                  className="table-link"
                  href="/app/evidence"
                >
                  library
                </Link>{" "}
                <button
                  type="button"
                  className="btn btn-small"
                  onClick={() => onDetach(link.evidenceId)}
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>

          <form className="form-grid" onSubmit={onAttach}>
            <label>
              Attach evidence
              <select
                value={attachEvidenceId}
                onChange={(e) => setAttachEvidenceId(e.target.value)}
                required
              >
                <option value="">Select…</option>
                {evidence.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.title}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Label (optional)
              <input
                value={attachLabel}
                onChange={(e) => setAttachLabel(e.target.value)}
                placeholder="e.g. Signed DPA"
              />
            </label>
            <div style={{ alignSelf: "end" }}>
              <button className="btn btn-primary" type="submit">
                Attach
              </button>
            </div>
          </form>
        </section>
      )}
    </div>
  );
}
