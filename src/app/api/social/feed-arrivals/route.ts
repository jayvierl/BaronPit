import { getCurrentUser } from "@/lib/auth";
import { countNewFeedPosts } from "@/lib/post-reader";
import { NextResponse } from "next/server";

const headers = { "Cache-Control": "private, no-store" };

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const since = params.get("since") ?? "";
  const tab = params.get("tab");
  const ms = Date.parse(since);
  if (!Number.isFinite(ms) || new Date(ms).toISOString() !== since ||
      (tab !== "everyone" && tab !== "following")) {
    return NextResponse.json({ ok: false }, { status: 400, headers });
  }
  try {
    const viewer = await getCurrentUser();
    if (request.headers.get("x-expected-viewer") !== String(viewer?.id ?? "guest")) {
      return NextResponse.json({ ok: false }, { status: 409, headers });
    }
    return NextResponse.json({ count: await countNewFeedPosts(viewer?.id ?? null, tab, since) }, { headers });
  } catch {
    return NextResponse.json({ ok: false }, { status: 503, headers });
  }
}
