import type { NextConfig } from "next";
import { loadEnvConfig } from "@next/env";
import { existsSync } from "fs";
import path from "path";

// Monorepo: Compose / README use the repo-root `.env`. Next only auto-loads
// env files under apps/web, so pull the root file first (web-local overrides win).
const monorepoRoot = path.join(__dirname, "../..");
loadEnvConfig(monorepoRoot);
loadEnvConfig(__dirname);

// Host `npm run dev:web`: root `.env` may still set Compose-only KEYCLOAK_INTERNAL_URL
// (http://keycloak:…). Strip it outside Docker so NextAuth token exchange uses
// KEYCLOAK_ISSUER / localhost. auth.ts also guards this; Compose injects the var
// into the web container when the bridge hostname is needed.
if (
  !existsSync("/.dockerenv") &&
  process.env.KEYCLOAK_INTERNAL_URL &&
  /^https?:\/\/keycloak(?::\d+)?(?:\/|$)/i.test(process.env.KEYCLOAK_INTERNAL_URL)
) {
  delete process.env.KEYCLOAK_INTERNAL_URL;
}

const nextConfig: NextConfig = {
  output: "standalone",
};

export default nextConfig;
