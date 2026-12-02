import Link from "next/link";
import { AuthNav, SessionPanel } from "@/components/auth-status";

export default function HomePage() {
  return (
    <div className="shell">
      <header className="nav">
        <div className="brand">Aegis Ops</div>
        <div className="nav-actions">
          <Link className="app-nav-link" href="/app">
            Coverage
          </Link>
          <Link className="app-nav-link" href="/app/controls">
            Controls
          </Link>
          <AuthNav />
        </div>
      </header>
      <main>
        <section className="hero">
          <h1>Aegis Ops</h1>
          <p>
            Collect, prove, and renew compliance evidence for EU SMEs — without
            a full-time GRC team.
          </p>
          <div className="cta-row">
            <Link className="btn btn-primary" href="/app">
              Open workspace
            </Link>
            <Link className="btn btn-ghost" href="/login">
              Sign in
            </Link>
          </div>
        </section>
        <SessionPanel />
      </main>
    </div>
  );
}
