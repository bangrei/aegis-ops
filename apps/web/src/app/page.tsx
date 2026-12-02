import Link from "next/link";
import { AuthNav, SessionPanel } from "@/components/auth-status";

export default function HomePage() {
  return (
    <div className="shell">
      <header className="nav">
        <div className="brand">Aegis Ops</div>
        <AuthNav />
      </header>
      <main>
        <section className="hero">
          <h1>Aegis Ops</h1>
          <p>
            Collect, prove, and renew compliance evidence for EU SMEs — without
            a full-time GRC team.
          </p>
          <div className="cta-row">
            <Link className="btn btn-primary" href="/login">
              Open workspace
            </Link>
            <a className="btn btn-ghost" href="/api/health">
              System health
            </a>
          </div>
        </section>
        <SessionPanel />
      </main>
    </div>
  );
}
