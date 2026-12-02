import { Injectable } from "@nestjs/common";
import { PassportStrategy } from "@nestjs/passport";
import { ExtractJwt, Strategy } from "passport-jwt";
import jwksRsa from "jwks-rsa";

/**
 * Keycloak access-token validation.
 *
 * Issuer (iss):  JWT_ISSUER  → http://localhost:8080/realms/aegis-ops
 * Audience (aud): JWT_AUDIENCE → aegis-ops-api
 *   (injected by realm protocol mapper `audience-aegis-ops-api` on client aegis-ops-web)
 * JWKS: KEYCLOAK_JWKS_URI (use http://keycloak:8080/... inside Compose)
 */
export type JwtPayload = {
  sub: string;
  email?: string;
  preferred_username?: string;
  name?: string;
  given_name?: string;
  family_name?: string;
  realm_access?: { roles?: string[] };
  tenant_id?: string;
  azp?: string;
  aud?: string | string[];
};

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor() {
    const jwksUri =
      process.env.KEYCLOAK_JWKS_URI ??
      "http://localhost:8080/realms/aegis-ops/protocol/openid-connect/certs";
    const audience = process.env.JWT_AUDIENCE ?? "aegis-ops-api";
    const issuer =
      process.env.JWT_ISSUER ?? "http://localhost:8080/realms/aegis-ops";

    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      audience,
      issuer,
      algorithms: ["RS256"],
      secretOrKeyProvider: jwksRsa.passportJwtSecret({
        cache: true,
        rateLimit: true,
        jwksRequestsPerMinute: 10,
        jwksUri,
      }),
    });
  }

  validate(payload: JwtPayload) {
    return {
      sub: payload.sub,
      email: payload.email,
      username: payload.preferred_username,
      name: payload.name,
      givenName: payload.given_name,
      familyName: payload.family_name,
      roles: payload.realm_access?.roles ?? [],
      tenantId: payload.tenant_id,
    };
  }
}
