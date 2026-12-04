import { NextResponse } from "next/server";
import { communityStorageReady } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const headers = new Headers({ "Cache-Control": "no-store" });
  if (new URL(req.url).searchParams.get("ready") !== "1") {
    return NextResponse.json({ ok: true }, { headers });
  }
  const db = await communityStorageReady();
  if (!db) headers.set("Retry-After", "5");
  return NextResponse.json({ ok: db, db }, { status: db ? 200 : 503, headers });
}
