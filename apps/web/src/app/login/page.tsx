import { redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";

/**
 * /login kicks off Keycloak OIDC via NextAuth.
 * Already-authenticated users land back on home.
 */
export default async function LoginPage() {
  const session = await getServerSession(authOptions);
  if (session?.user && !session.error) {
    redirect("/app");
  }

  redirect(
    `/api/auth/signin/keycloak?callbackUrl=${encodeURIComponent("/app")}`,
  );
}
