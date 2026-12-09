import { NextResponse } from "next/server";
import { dbReady } from "@/lib/db";

export const dynamic = "force-dynamic";

// Liveness checks the process. Readiness also checks the expected database schema.
export async function GET(req: Request) {
  const headers = { "Cache-Control": "no-store" };
  if (new URL(req.url).searchParams.get("ready") === "1") {
    return await dbReady()
      ? NextResponse.json({ ok: true, db: true }, { headers })
      : NextResponse.json({ ok: false, db: false }, { status: 503, headers });
  }
  return NextResponse.json({ ok: true }, { headers });
}
