"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { RequireAuth } from "@/components/require-auth";
import { apiFetch } from "@/lib/api";

type ControlDetail = {
  control: {
    id: string;
    code: string;
    title: string;
    description: string | null;
    status: string;
    dueAt: string | null;
    overdue: boolean;
    framework: { code: string; name: string };
    owner: {
      id: string;
      email: string | null;
      displayName: string | null;
    } | null;
  };
  evidence: Array<{
    id: string;
    kind: string;
    title: string;
    contentSha256: string | null;
    originalFilename: string | null;
    retentionPolicy: string;
    retainedUntil: string | null;
    createdAt: string;
  }>;
};

type UserRow = {
  id: string;
  email: string;
  displayName: string | null;
  role: string;
};

export default function ControlDetailPage() {
  return (
    <RequireAuth>
      <ControlDetail />
    </RequireAuth>
  );
}

function ControlDetail() {
  const params = useParams<{ id: string }>();
  const { data: session } = useSession();
  const [detail, setDetail] = useState<ControlDetail | null>(null);
  const [users, setUsers] = useState<UserRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const [status, setStatus] = useState("");
  const [ownerUserId, setOwnerUserId] = useState("");
  const [dueAt, setDueAt] = useState("");

  const [uploadTitle, setUploadTitle] = useState("");
  const [retentionPolicy, setRetentionPolicy] = useState("7y");
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);

  const load = useCallback(async () => {
    if (!session?.accessToken || !params.id) return;
    const [body, userBody] = await Promise.all([
      apiFetch<ControlDetail>(`/controls/${params.id}`, session.accessToken),
      apiFetch<{ users: UserRow[] }>("/users", session.accessToken),
    ]);
    setDetail(body);
    setUsers(userBody.users);
    setStatus(body.control.status);
    setOwnerUserId(body.control.owner?.id ?? "");
    setDueAt(
      body.control.dueAt
        ? new Date(body.control.dueAt).toISOString().slice(0, 10)
        : "",
    );
  }, [session?.accessToken, params.id]);

  useEffect(() => {
    let cancelled = false;
    load()
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [load]);

  async function onSave(e: FormEvent) {
    e.preventDefault();
    if (!session?.accessToken || !params.id) return;
    setSaving(true);
    setMessage(null);
    setError(null);
    try {
      const body = await apiFetch<ControlDetail>(
        `/controls/${params.id}`,
        session.accessToken,
        {
          method: "PATCH",
          body: JSON.stringify({
            status,
            ownerUserId: ownerUserId || null,
            dueAt: dueAt ? new Date(`${dueAt}T00:00:00.000Z`).toISOString() : null,
          }),
        },
      );
      setDetail(body);
      setMessage("Control saved");
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Save failed");
    } finally {
      setSaving(false);
    }
  }

  async function onUpload(e: FormEvent) {
    e.preventDefault();
    if (!session?.accessToken || !params.id || !file) return;
    setUploading(true);
    setError(null);
    setMessage(null);
    try {
      const form = new FormData();
      form.set("file", file);
      form.set("title", uploadTitle || file.name);
      form.set("controlId", params.id);
      form.set("retentionPolicy", retentionPolicy);
      await apiFetch(`/evidence/upload`, session.accessToken, {
        method: "POST",
        body: form,
      });
      setFile(null);
      setUploadTitle("");
      setMessage("Evidence uploaded (SHA-256 stored)");
      await load();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="page">
      <p>
        <Link href="/app/controls" className="muted">
          ← Controls
        </Link>
      </p>

      {error && <p className="error">{error}</p>}
      {message && <p className="toast">{message}</p>}
      {!detail && !error && <p className="muted">Loading…</p>}

      {detail && (
        <>
          <header className="page-header">
            <div>
              <p className="eyebrow">
                {detail.control.framework.code} · {detail.control.code}
              </p>
              <h1>{detail.control.title}</h1>
              {detail.control.description && (
                <p className="lede">{detail.control.description}</p>
              )}
              {detail.control.overdue && (
                <p className="error">This control is overdue.</p>
              )}
            </div>
          </header>

          <div className="split">
            <form className="panel" onSubmit={onSave}>
              <h2>Assignment</h2>
              <label>
                Status
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                >
                  <option value="open">open</option>
                  <option value="in_progress">in_progress</option>
                  <option value="evidence_needed">evidence_needed</option>
                  <option value="done">done</option>
                </select>
              </label>
              <label>
                Owner
                <select
                  value={ownerUserId}
                  onChange={(e) => setOwnerUserId(e.target.value)}
                >
                  <option value="">Unassigned</option>
                  {users.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.displayName || u.email} ({u.role})
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Due date
                <input
                  type="date"
                  value={dueAt}
                  onChange={(e) => setDueAt(e.target.value)}
                />
              </label>
              <button
                className="btn btn-primary"
                type="submit"
                disabled={saving}
              >
                {saving ? "Saving…" : "Save control"}
              </button>
            </form>

            <form className="panel" onSubmit={onUpload}>
              <h2>Upload evidence</h2>
              <p className="muted">
                Files are hashed with SHA-256 and retained per policy metadata.
              </p>
              <label>
                Title
                <input
                  value={uploadTitle}
                  onChange={(e) => setUploadTitle(e.target.value)}
                  placeholder="Policy PDF, screenshot, …"
                />
              </label>
              <label>
                Retention
                <select
                  value={retentionPolicy}
                  onChange={(e) => setRetentionPolicy(e.target.value)}
                >
                  <option value="1y">1y</option>
                  <option value="3y">3y</option>
                  <option value="7y">7y</option>
                  <option value="10y">10y</option>
                  <option value="indefinite">indefinite</option>
                </select>
              </label>
              <label>
                File
                <input
                  type="file"
                  onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                  required
                />
              </label>
              <button
                className="btn btn-primary"
                type="submit"
                disabled={uploading || !file}
              >
                {uploading ? "Uploading…" : "Upload file"}
              </button>
            </form>
          </div>

          <section className="panel wide">
            <h2>Linked evidence</h2>
            {detail.evidence.length === 0 ? (
              <p className="muted">No evidence linked yet.</p>
            ) : (
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Title</th>
                    <th>Kind</th>
                    <th>SHA-256</th>
                    <th>Retention</th>
                    <th>Created</th>
                  </tr>
                </thead>
                <tbody>
                  {detail.evidence.map((e) => (
                    <tr key={e.id}>
                      <td>
                        <Link
                          href="/app/evidence"
                          className="table-link"
                        >
                          {e.title}
                        </Link>
                        {e.originalFilename && (
                          <div className="muted">{e.originalFilename}</div>
                        )}
                      </td>
                      <td>{e.kind}</td>
                      <td className="mono hash">
                        {e.contentSha256
                          ? `${e.contentSha256.slice(0, 12)}…`
                          : "—"}
                      </td>
                      <td>
                        {e.retentionPolicy}
                        {e.retainedUntil
                          ? ` · until ${new Date(e.retainedUntil).toLocaleDateString()}`
                          : ""}
                      </td>
                      <td>{new Date(e.createdAt).toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        </>
      )}
    </div>
  );
}
