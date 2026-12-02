"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSession } from "next-auth/react";
import { AuthNav } from "@/components/auth-status";

const NAV = [
  { href: "/app", label: "Coverage", exact: true },
  { href: "/app/controls", label: "Controls" },
  { href: "/app/evidence", label: "Evidence" },
  { href: "/app/vendors", label: "Vendors" },
  { href: "/app/exports", label: "Exports" },
  { href: "/app/billing", label: "Billing" },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { status } = useSession();

  return (
    <div className="shell app-shell">
      <header className="nav">
        <div className="nav-left">
          <Link href="/" className="brand">
            Aegis Ops
          </Link>
          {status === "authenticated" && (
            <nav className="app-nav" aria-label="Workspace">
              {NAV.map((item) => {
                const active = item.exact
                  ? pathname === item.href
                  : pathname.startsWith(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={active ? "app-nav-link active" : "app-nav-link"}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          )}
        </div>
        <AuthNav />
      </header>
      <main className="app-main">{children}</main>
    </div>
  );
}
