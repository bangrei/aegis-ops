"use client";

import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import Link from "next/link";

type MeResponse = {
  user: {
    id: string;
    keycloakSub: string;
    email: string;
    displayName: string | null;
    role: string;
    created: boolean;
  };
  tenant: {
    id: string;
    slug: string;
    name: string;
  } | null;
};

export function AuthNav() {
  const { data: session, status } = useSession();

  if (status === "loading") {
    return <span className="muted">Checking session…</span>;
  }

  if (!session?.user) {
    return (
      <Link className="btn btn-ghost" href="/login">
        Sign in
      </Link>
    );
  }

  return (
    <div className="auth-nav">
      <Link className="app-nav-link" href="/app">
        Workspace
      </Link>
      <span className="muted">{session.user.email ?? session.user.name}</span>
      <a className="btn btn-ghost" href="/api/auth/federated-logout">
        Sign out
      </a>
    </div>
  );
}

export function SessionPanel() {
  const { data: session, status } = useSession();
  const [me, setMe] = useState<MeResponse | null>(null);
  const [meError, setMeError] = useState<string | null>(null);
  const [loadingMe, setLoadingMe] = useState(false);

  useEffect(() => {
    if (!session?.accessToken || session.error) {
      setMe(null);
      return;
    }

    let cancelled = false;
    setLoadingMe(true);
    setMeError(null);

    const apiBase =
      process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

    fetch(`${apiBase}/me`, {
      headers: { Authorization: `Bearer ${session.accessToken}` },
    })
      .then(async (res) => {
        if (!res.ok) {
          throw new Error(`API /me returned ${res.status}`);
        }
        return (await res.json()) as MeResponse;
      })
      .then((body) => {
        if (!cancelled) setMe(body);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setMeError(err instanceof Error ? err.message : "Failed to load /me");
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingMe(false);
      });

    return () => {
      cancelled = true;
    };
  }, [session?.accessToken, session?.error]);

  if (status === "loading") {
    return (
      <aside className="panel">
        <h2>Session</h2>
        <p className="muted">Loading…</p>
      </aside>
    );
  }

  if (!session?.user) {
    return (
      <aside className="panel">
        <h2>Session</h2>
        <p className="muted">
          Not signed in. Use Open workspace to start Keycloak OIDC.
        </p>
      </aside>
    );
  }

  return (
    <aside className="panel">
      <h2>Authenticated session</h2>
      <p className="mono">
        {`email: ${session.user.email ?? "—"}
roles: ${(session.user.roles ?? []).join(", ") || "—"}
tenant claim: ${session.user.tenantId ?? "—"}
token: ${session.error ? `error (${session.error})` : "ok"}`}
      </p>
      <h2>API /me</h2>
      {loadingMe && <p className="muted">Calling Nest /me…</p>}
      {meError && <p className="error">{meError}</p>}
      {me && (
        <p className="mono">
          {`user id: ${me.user.id}
keycloak sub: ${me.user.keycloakSub}
role: ${me.user.role}
created this call: ${me.user.created}
tenant: ${me.tenant ? `${me.tenant.name} (${me.tenant.slug})` : "—"}`}
        </p>
      )}
    </aside>
  );
}
