"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { useSearchParams } from "next/navigation";
import { RequireAuth } from "@/components/require-auth";
import { apiFetch } from "@/lib/api";

type PlanEntitlements = {
  plan: string;
  multiFramework: boolean;
  maxFrameworks: number;
  maxVendors: number;
  maxEvidenceFiles: number;
};

type PlanCard = {
  id: "starter" | "growth";
  name: string;
  priceEurMonthly: number;
  description: string;
  highlights: string[];
  entitlements: PlanEntitlements;
  priceConfigured: boolean;
};

type BillingStatus = {
  plan: string;
  subscriptionStatus: string;
  entitlements: PlanEntitlements;
  stripeCustomerId: string | null;
  stripeConfigured: boolean;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  subscription: {
    id: string;
    stripeSubscriptionId: string;
    plan: string;
    status: string;
    currentPeriodEnd: string | null;
    cancelAtPeriodEnd: boolean;
  } | null;
  plans: PlanCard[];
};

export default function BillingPage() {
  return (
    <RequireAuth>
      <Suspense
        fallback={
          <div className="page">
            <p className="muted">Loading billing…</p>
          </div>
        }
      >
        <BillingPanel />
      </Suspense>
    </RequireAuth>
  );
}

function BillingPanel() {
  const { data: session } = useSession();
  const searchParams = useSearchParams();
  const [status, setStatus] = useState<BillingStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyPlan, setBusyPlan] = useState<string | null>(null);
  const [portalBusy, setPortalBusy] = useState(false);

  const checkoutFlag = searchParams.get("checkout");

  const refresh = useCallback(async () => {
    if (!session?.accessToken) return;
    const body = await apiFetch<BillingStatus>("/billing", session.accessToken);
    setStatus(body);
  }, [session?.accessToken]);

  useEffect(() => {
    if (!session?.accessToken) return;
    let cancelled = false;
    setLoading(true);
    refresh()
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load billing");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [session?.accessToken, refresh]);

  useEffect(() => {
    if (checkoutFlag === "success") {
      setMessage("Checkout completed — subscription syncs via Stripe webhook.");
    } else if (checkoutFlag === "canceled") {
      setMessage("Checkout canceled — no charge was made.");
    }
  }, [checkoutFlag]);

  async function startCheckout(plan: "starter" | "growth") {
    if (!session?.accessToken) return;
    setBusyPlan(plan);
    setError(null);
    setMessage(null);
    try {
      const body = await apiFetch<{ url: string }>(
        "/billing/checkout",
        session.accessToken,
        {
          method: "POST",
          body: JSON.stringify({ plan }),
        },
      );
      window.location.href = body.url;
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Checkout failed");
      setBusyPlan(null);
    }
  }

  async function openPortal() {
    if (!session?.accessToken) return;
    setPortalBusy(true);
    setError(null);
    setMessage(null);
    try {
      const body = await apiFetch<{ url: string }>(
        "/billing/portal",
        session.accessToken,
        { method: "POST", body: JSON.stringify({}) },
      );
      window.location.href = body.url;
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Portal failed");
      setPortalBusy(false);
    }
  }

  if (loading) {
    return (
      <div className="page">
        <p className="muted">Loading billing…</p>
      </div>
    );
  }

  const entitlements = status?.entitlements;
  const currentPlan = status?.plan ?? "none";

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <p className="eyebrow">Billing</p>
          <h1>Plans & entitlements</h1>
          <p className="lede">
            Stripe Starter (€149) and Growth (€399). Subscription status mirrors
            into the tenant; Growth unlocks multi-framework export and higher
            limits.
          </p>
        </div>
        {status?.stripeCustomerId && (
          <button
            type="button"
            className="btn btn-ghost"
            disabled={portalBusy || !status.stripeConfigured}
            onClick={() => void openPortal()}
          >
            {portalBusy ? "Opening…" : "Customer Portal"}
          </button>
        )}
      </header>

      {error && <p className="error">{error}</p>}
      {message && <p className="ok">{message}</p>}

      {!status?.stripeConfigured && (
        <div className="panel wide notice">
          <h2>Test mode setup</h2>
          <p className="muted">
            Set <code>STRIPE_SECRET_KEY</code>,{" "}
            <code>STRIPE_PRICE_STARTER</code>,{" "}
            <code>STRIPE_PRICE_GROWTH</code>, and{" "}
            <code>STRIPE_WEBHOOK_SECRET</code> in <code>.env</code>. Forward
            events with Stripe CLI:
          </p>
          <pre className="mono">{`stripe listen --forward-to localhost:4000/billing/webhook`}</pre>
        </div>
      )}

      <div className="metric-row">
        <div className="metric">
          <p className="metric-label">Current plan</p>
          <p className="metric-value">
            <span className="metric-num plan-name">{labelPlan(currentPlan)}</span>
          </p>
          <p className="muted">
            Status: {status?.subscriptionStatus ?? "none"}
            {status?.cancelAtPeriodEnd ? " · cancels at period end" : ""}
          </p>
        </div>
        <div className="metric">
          <p className="metric-label">Entitlements</p>
          <ul className="entitlement-list">
            <li>
              Frameworks: {entitlements?.maxFrameworks ?? "—"}
              {entitlements?.multiFramework ? " (multi)" : " (single)"}
            </li>
            <li>Vendors: up to {entitlements?.maxVendors ?? "—"}</li>
            <li>Evidence: up to {entitlements?.maxEvidenceFiles ?? "—"}</li>
          </ul>
        </div>
        <div className="metric">
          <p className="metric-label">Period end</p>
          <p className="metric-value">
            <span className="metric-num period-end">
              {status?.currentPeriodEnd
                ? formatDate(status.currentPeriodEnd)
                : "—"}
            </span>
          </p>
          {status?.subscription && (
            <p className="muted mono tiny">
              {status.subscription.stripeSubscriptionId}
            </p>
          )}
        </div>
      </div>

      <div className="plan-grid">
        {(status?.plans ?? []).map((plan) => {
          const isCurrent =
            currentPlan === plan.id &&
            (status?.subscriptionStatus === "active" ||
              status?.subscriptionStatus === "trialing");
          return (
            <article
              key={plan.id}
              className={`panel plan-card ${isCurrent ? "plan-current" : ""}`}
            >
              <div className="plan-card-head">
                <h2>{plan.name}</h2>
                <p className="plan-price">
                  <span className="plan-amount">€{plan.priceEurMonthly}</span>
                  <span className="muted"> / mo</span>
                </p>
              </div>
              <p className="muted">{plan.description}</p>
              <ul className="plan-highlights">
                {plan.highlights.map((h) => (
                  <li key={h}>{h}</li>
                ))}
              </ul>
              <button
                type="button"
                className={isCurrent ? "btn btn-ghost" : "btn btn-primary"}
                disabled={
                  !status?.stripeConfigured ||
                  !plan.priceConfigured ||
                  busyPlan !== null ||
                  isCurrent
                }
                onClick={() => void startCheckout(plan.id)}
              >
                {isCurrent
                  ? "Current plan"
                  : busyPlan === plan.id
                    ? "Redirecting…"
                    : `Subscribe to ${plan.name}`}
              </button>
            </article>
          );
        })}
      </div>
    </div>
  );
}

function labelPlan(plan: string) {
  if (plan === "starter") return "Starter";
  if (plan === "growth") return "Growth";
  if (plan === "business") return "Business";
  return "Free";
}

function formatDate(iso: string) {
  try {
    return new Intl.DateTimeFormat("en-GB", {
      dateStyle: "medium",
      timeZone: "Asia/Jakarta",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}
