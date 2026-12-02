import Link from "next/link";

export default function HomePage() {
  return (
    <div className="shell">
      <header className="nav">
        <div className="brand">Aegis Ops</div>
        <Link className="btn btn-ghost" href="/login">
          Sign in
        </Link>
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
        <aside className="panel">
          <h2>Local scaffold</h2>
          <p className="mono">
            {`Web → Keycloak OIDC
API → NestJS + Postgres RLS + BullMQ
Compose → Postgres · Redis · Keycloak · Mailhog`}
          </p>
        </aside>
      </main>
    </div>
  );
}
