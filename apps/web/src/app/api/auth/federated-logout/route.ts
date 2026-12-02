import { getServerSession } from "next-auth";
import { getToken } from "next-auth/jwt";
import { NextRequest, NextResponse } from "next/server";
import { authOptions, getKeycloakLogoutUrl } from "@/lib/auth";

/**
 * Clears the NextAuth session cookie, then redirects to Keycloak end-session
 * so the IdP SSO session ends too.
 */
export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  const jwt = await getToken({
    req,
    secret: process.env.NEXTAUTH_SECRET,
  });

  const origin = process.env.NEXTAUTH_URL ?? req.nextUrl.origin;
  const logoutUrl = getKeycloakLogoutUrl(
    typeof jwt?.idToken === "string" ? jwt.idToken : undefined,
    origin,
  );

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

  void session;
  return response;
}
