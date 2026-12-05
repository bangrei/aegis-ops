import type { NextConfig } from "next";
import { loadEnvConfig } from "@next/env";
import path from "path";

// Monorepo: Compose / README use the repo-root `.env`. Next only auto-loads
// env files under apps/web, so pull the root file first (web-local overrides win).
const monorepoRoot = path.join(__dirname, "../..");
loadEnvConfig(monorepoRoot);
loadEnvConfig(__dirname);

const nextConfig: NextConfig = {
  output: "standalone",
};

export default nextConfig;
