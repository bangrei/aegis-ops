import { getServerSession } from "next-auth";
import { getToken } from "next-auth/jwt";
import { NextRequest, NextResponse } from "next/server";
import { authOptions, getKeycloakLogoutUrl } from "@/lib/auth";

/**
 * Clears the NextAuth session cookie, then redirects to Keycloak end-session
 * so the IdP SSO session ends too.
 *
 * Session/JWT read failures (missing NEXTAUTH_SECRET, stale cookie encrypted
 * with another secret) must not block logout — still clear cookies and send
 * the browser to Keycloak with client_id + post_logout_redirect_uri.
 */
export async function GET(req: NextRequest) {
  let idToken: string | undefined;

  try {
    // Warm NextAuth internals; ignore result — JWT decrypt may fail.
    await getServerSession(authOptions);
  } catch {
    /* ignore */
  }

  try {
    const jwt = await getToken({
      req,
      secret: process.env.NEXTAUTH_SECRET,
    });
    if (typeof jwt?.idToken === "string") {
      idToken = jwt.idToken;
    }
  } catch {
    /* ignore — proceed without id_token_hint */
  }

  const origin = process.env.NEXTAUTH_URL ?? req.nextUrl.origin;
  const logoutUrl = getKeycloakLogoutUrl(idToken, origin);
  const response = NextResponse.redirect(logoutUrl);

  // Expire NextAuth session cookies (secure + non-secure variants).
  const cookieNames = [
    "next-auth.session-token",
    "__Secure-next-auth.session-token",
    "next-auth.callback-url",
    "__Secure-next-auth.callback-url",
    "next-auth.csrf-token",
    "__Host-next-auth.csrf-token",
  ];
  for (const name of cookieNames) {
    response.cookies.set(name, "", { expires: new Date(0), path: "/" });
  }

  return response;
}
