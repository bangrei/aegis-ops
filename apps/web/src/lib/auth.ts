import { existsSync } from "fs";
import type { NextAuthOptions } from "next-auth";
import KeycloakProvider from "next-auth/providers/keycloak";

const publicIssuer =
  process.env.KEYCLOAK_ISSUER ?? "http://localhost:8080/realms/aegis-ops";

/**
 * Server-side Keycloak base for token/userinfo/JWKS.
 * Compose bridge sets KEYCLOAK_INTERNAL_URL=http://keycloak:8080/... ; that
 * hostname does not resolve on the host. After next.config loads the repo-root
 * `.env`, host `npm run dev:web` would otherwise hit `keycloak` during the
 * OAuth code exchange and NextAuth redirects to `/login?error=OAuthCallback`.
 */
function resolveInternalIssuer(publicBase: string): string {
  const raw = process.env.KEYCLOAK_INTERNAL_URL?.trim();
  if (!raw) return publicBase;
  const inDocker = existsSync("/.dockerenv");
  if (!inDocker && /^https?:\/\/keycloak(?::\d+)?(?:\/|$)/i.test(raw)) {
    return publicBase;
  }
  return raw;
}

const internalIssuer = resolveInternalIssuer(publicIssuer);

type AccessClaims = {
  realm_access?: { roles?: string[] };
  tenant_id?: string;
  email?: string;
  preferred_username?: string;
  name?: string;
};

function decodeAccessTokenClaims(accessToken: string): AccessClaims {
  try {
    const payload = accessToken.split(".")[1];
    if (!payload) return {};
    const json = Buffer.from(payload, "base64url").toString("utf8");
    return JSON.parse(json) as AccessClaims;
  } catch {
    return {};
  }
}

async function refreshAccessToken(token: {
  refreshToken?: string;
  accessToken?: string;
  idToken?: string;
  expiresAt?: number;
  roles?: string[];
  tenantId?: string;
  error?: string;
}) {
  if (!token.refreshToken) {
    return { ...token, error: "RefreshAccessTokenError" };
  }

  try {
    const response = await fetch(
      `${internalIssuer}/protocol/openid-connect/token`,
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          client_id: process.env.KEYCLOAK_CLIENT_ID ?? "aegis-ops-web",
          client_secret:
            process.env.KEYCLOAK_CLIENT_SECRET ?? "aegis-ops-web-secret",
          grant_type: "refresh_token",
          refresh_token: token.refreshToken,
        }),
      },
    );

    const refreshed = (await response.json()) as {
      access_token?: string;
      expires_in?: number;
      refresh_token?: string;
      id_token?: string;
      error?: string;
    };

    if (!response.ok || !refreshed.access_token) {
      throw new Error(refreshed.error ?? "Failed to refresh access token");
    }

    const claims = decodeAccessTokenClaims(refreshed.access_token);

    return {
      ...token,
      accessToken: refreshed.access_token,
      idToken: refreshed.id_token ?? token.idToken,
      expiresAt: Math.floor(Date.now() / 1000) + (refreshed.expires_in ?? 300),
      refreshToken: refreshed.refresh_token ?? token.refreshToken,
      roles: claims.realm_access?.roles ?? token.roles ?? [],
      tenantId: claims.tenant_id ?? token.tenantId,
      error: undefined,
    };
  } catch {
    return { ...token, error: "RefreshAccessTokenError" };
  }
}

export function getKeycloakLogoutUrl(idToken?: string, redirectUri?: string) {
  // Keycloak 18+ returns 400 when post_logout_redirect_uri is set without
  // id_token_hint unless client_id is also present (common when the NextAuth
  // JWT cookie cannot be decrypted and we have no id token).
  const params = new URLSearchParams({
    client_id: process.env.KEYCLOAK_CLIENT_ID ?? "aegis-ops-web",
    post_logout_redirect_uri:
      redirectUri ?? process.env.NEXTAUTH_URL ?? "http://localhost:3000",
  });
  if (idToken) {
    params.set("id_token_hint", idToken);
  }
  return `${publicIssuer}/protocol/openid-connect/logout?${params.toString()}`;
}

export const authOptions: NextAuthOptions = {
  providers: [
    KeycloakProvider({
      clientId: process.env.KEYCLOAK_CLIENT_ID ?? "aegis-ops-web",
      clientSecret: process.env.KEYCLOAK_CLIENT_SECRET ?? "aegis-ops-web-secret",
      issuer: publicIssuer,
      // Discover via internal host in Compose; keep browser auth on public issuer.
      wellKnown: `${internalIssuer}/.well-known/openid-configuration`,
      authorization: {
        url: `${publicIssuer}/protocol/openid-connect/auth`,
        params: { scope: "openid email profile" },
      },
      token: `${internalIssuer}/protocol/openid-connect/token`,
      userinfo: `${internalIssuer}/protocol/openid-connect/userinfo`,
      jwks_endpoint: `${internalIssuer}/protocol/openid-connect/certs`,
    }),
  ],
  session: { strategy: "jwt" },
  pages: {
    signIn: "/login",
  },
  callbacks: {
    async jwt({ token, account }) {
      if (account?.access_token) {
        const claims = decodeAccessTokenClaims(account.access_token);
        return {
          ...token,
          accessToken: account.access_token,
          refreshToken: account.refresh_token,
          idToken: account.id_token,
          expiresAt: account.expires_at,
          roles: claims.realm_access?.roles ?? [],
          tenantId: claims.tenant_id,
        };
      }

      if (
        token.expiresAt &&
        Date.now() < token.expiresAt * 1000 - 60_000 &&
        !token.error
      ) {
        return token;
      }

      return refreshAccessToken(token);
    },
    async session({ session, token }) {
      session.accessToken = token.accessToken;
      session.error = token.error;
      session.user = {
        ...session.user,
        roles: token.roles ?? [],
        tenantId: token.tenantId,
      };
      return session;
    },
  },
};

export { publicIssuer, internalIssuer };
