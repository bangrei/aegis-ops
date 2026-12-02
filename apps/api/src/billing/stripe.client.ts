import Stripe from "stripe";

let stripeSingleton: Stripe | null | undefined;

/** Returns Stripe SDK when STRIPE_SECRET_KEY is set; otherwise null (local/CI without billing). */
export function getStripe(): Stripe | null {
  if (stripeSingleton !== undefined) return stripeSingleton;
  const key = process.env.STRIPE_SECRET_KEY?.trim();
  if (!key) {
    stripeSingleton = null;
    return null;
  }
  stripeSingleton = new Stripe(key);
  return stripeSingleton;
}

export function isStripeConfigured(): boolean {
  return Boolean(
    process.env.STRIPE_SECRET_KEY?.trim() &&
      process.env.STRIPE_PRICE_STARTER?.trim() &&
      process.env.STRIPE_PRICE_GROWTH?.trim(),
  );
}

export function webAppBaseUrl(): string {
  return (
    process.env.WEB_PUBLIC_URL?.trim() ||
    process.env.NEXTAUTH_URL?.trim() ||
    "http://localhost:3000"
  );
}
