import { redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { LoginClient } from "./login-client";

/**
 * /login kicks off Keycloak OIDC via NextAuth (client CSRF POST).
 * Already-authenticated users land in the workspace.
 */
export default async function LoginPage() {
  const session = await getServerSession(authOptions);
  if (session?.user && !session.error) {
    redirect("/app");
  }

  return <LoginClient />;
}
