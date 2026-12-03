"use client";

import { useEffect, useState } from "react";
import { signIn } from "next-auth/react";

/**
 * NextAuth v4 requires a CSRF-backed POST to start an OAuth provider.
 * A server redirect to GET /api/auth/signin/keycloak returns error=keycloak.
 */
export function LoginClient() {
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        await signIn("keycloak", { callbackUrl: "/app" });
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Sign-in failed");
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <main
      style={{
        minHeight: "100vh",
        display: "grid",
        placeItems: "center",
        fontFamily: "system-ui, sans-serif",
        padding: "2rem",
      }}
    >
      <p style={{ margin: 0, opacity: 0.8 }}>
        {error ? `Could not start Keycloak login: ${error}` : "Redirecting to Keycloak…"}
      </p>
    </main>
  );
}
