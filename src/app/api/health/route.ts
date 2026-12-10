import { NextResponse } from "next/server";
import { communityReadable } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  if (new URL(req.url).searchParams.get("ready") === "1") {
    return (await communityReadable())
      ? NextResponse.json({ ok: true, db: true })
      : NextResponse.json({ ok: false, db: false }, { status: 503 });
  }
  return NextResponse.json({ ok: true });
}
