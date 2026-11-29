import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { authError, isSameOriginWrite, readObject, requireUser } from "@/lib/auth-http";
import { validId } from "@/lib/ids";
import { consumeWindow } from "@/lib/rate-window";
import { castGuestPollVote, castPollVote } from "@/lib/social";
import {
  GUEST_VOTER_COOKIE, GUEST_VOTER_COOKIE_MAX_AGE, currentGuestKey, guestRateDigest,
  guestVotingEnabled, issueGuestVoter,
} from "@/lib/guest-vote";

// Same client-IP convention as the sign-in routes (request-link).
function clientIp(req: Request): string {
  return process.env.VERCEL
    ? (req.headers.get("x-vercel-forwarded-for") || req.headers.get("x-real-ip") || "unknown").split(",")[0].trim()
    : "local";
}

function voteResult(result: "recorded" | "closed" | "unavailable") {
  if (result === "recorded") return NextResponse.json({ ok: true });
  if (result === "closed") return NextResponse.json({ ok: false, error: "Daily Call voting has closed." }, { status: 409 });
  return NextResponse.json({ ok: false, error: "This poll option is unavailable." }, { status: 400 });
}

export async function POST(req: Request) {
  const { postId, optionIdx } = (await readObject(req)) as { postId?: number; optionIdx?: number };
  const badVote = () => NextResponse.json({ ok: false, error: "Bad vote." }, { status: 400 });
  const invalidVote = !validId(postId) || typeof optionIdx !== "number" || !Number.isSafeInteger(optionIdx);

  let user = null;
  try { user = await getCurrentUser(); } catch { user = null; }
  if (user) {
    const access = await requireUser(req);
    if (!access.ok) return access.response;
    if (invalidVote) return badVote();
    // If this browser also holds a guest identity, an account vote
    // supersedes its guest vote on the same poll (see castPollVote).
    const guestKey = await currentGuestKey().catch(() => null);
    return voteResult(await castPollVote(access.user, postId, optionIdx, guestKey));
  }

  // Guest path: server-authoritative votes keyed by a signed anonymous
  // cookie. Fails closed to the signed-in-only behavior when no signing
  // secret is configured (guestVotingEnabled).
  if (!isSameOriginWrite(req)) return authError("Please submit this action from the app.", 403);
  if (process.env.SAFETY_PAUSE_PUBLICATION === "true") {
    return authError("New participation is paused while the safety team responds. Reports, blocks and appeals remain open.", 503);
  }
  if (!guestVotingEnabled()) return authError("Sign in first.", 401);
  if (invalidVote) return badVote();

  let guestKey = await currentGuestKey().catch(() => null);
  let issuedCookie: string | null = null;
  if (!guestKey) {
    const issued = issueGuestVoter();
    if (!issued) return authError("Sign in first.", 401);
    guestKey = issued.guestKey;
    issuedCookie = issued.cookieValue;
  }
  // Guests get a stricter bucket than accounts' community-write limit, plus
  // an IP bucket so discarding the cookie does not reset the allowance.
  const keyDigest = guestRateDigest(guestKey);
  const ipDigest = guestRateDigest(clientIp(req));
  if (!keyDigest || !ipDigest
    || !await consumeWindow("guest-vote:" + keyDigest, 30, 15)
    || !await consumeWindow("guest-vote-ip:" + ipDigest, 60, 15)) {
    return authError("Too many votes. Please try again in a few minutes.", 429);
  }
  // The per-ballot cap (distinct guest identities per connection on one
  // poll) is enforced inside castGuestPollVote, which alone can tell a new
  // vote from a replay, a change, or an ineligible attempt.
  const result = await castGuestPollVote(guestKey, postId, optionIdx, ipDigest);
  if (result === "capped") {
    return authError("Too many guest votes from this connection on this poll — sign in to vote instead.", 429);
  }
  const response = voteResult(result);
  if (issuedCookie && response.status === 200) {
    response.cookies.set(GUEST_VOTER_COOKIE, issuedCookie, {
      httpOnly: true,
      secure: !!process.env.VERCEL || new URL(req.headers.get("origin") || req.url).protocol === "https:",
      sameSite: "lax", path: "/", maxAge: GUEST_VOTER_COOKIE_MAX_AGE,
    });
  }
  return response;
}
