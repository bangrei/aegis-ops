import { NextResponse } from "next/server";

export async function GET() {
  const apiBase =
    process.env.API_INTERNAL_URL ??
    process.env.NEXT_PUBLIC_API_URL ??
    "http://localhost:4000";

  let api: "ok" | "error" = "error";
  try {
    const res = await fetch(`${apiBase}/health`, { cache: "no-store" });
    api = res.ok ? "ok" : "error";
  } catch {
    api = "error";
  }

  return NextResponse.json({
    status: api === "ok" ? "ok" : "degraded",
    web: "ok",
    api,
    timestamp: new Date().toISOString(),
  });
}
