"use client";

import { useSession } from "next-auth/react";
import Link from "next/link";

export function RequireAuth({ children }: { children: React.ReactNode }) {
  const { status, data } = useSession();

  if (status === "loading") {
    return <p className="muted">Checking session…</p>;
  }

  if (status !== "authenticated" || !data?.accessToken || data.error) {
    return (
      <section className="panel narrow">
        <h2>Sign in required</h2>
        <p className="muted">
          Controls and evidence need a Keycloak session so the API can scope
          data with tenant RLS.
        </p>
        <Link className="btn btn-primary" href="/login">
          Sign in
        </Link>
      </section>
    );
  }

  return <>{children}</>;
}
