// Journey edges the main gate previously left uncovered (Audit A, F-3):
// (a) an expired sign-in link lands on an understandable expired-link state;
// (b) publishing a match discussion for a stored match WITHOUT timeline data
//     succeeds and renders (only NA1_910000 has a stubbed timeline in the
//     fixture transport; the stored NA1_999999 below has none).

// Fixture-only expired token, seeded as a hash in transport.mjs with an
// expiry in the past. It is not a credential; it exists so this journey can
// present a real expired link row rather than an unknown token.
const EXPIRED_TOKEN = "e7".repeat(32);

export async function checkJourneyEdges(journey) {
  // (a) The emailed-link entry point hands the token to the confirm page,
  // which renders its shell with a way to request a fresh link...
  await journey("/api/auth/verify?token=" + EXPIRED_TOKEN, {
    redirectTo: "/signin/confirm#" + EXPIRED_TOKEN,
  });
  await journey("/signin/confirm", { includes: ["Confirm sign-in", "Request a fresh link"] });
  // ...and both link checks answer with the expired state the page shows,
  // never a dead end or a partial sign-in.
  await journey("/api/auth/verify", {
    method: "POST", status: 410,
    body: { action: "inspect", token: EXPIRED_TOKEN },
    includes: ["That link expired or was already used."],
  });
  await journey("/api/auth/verify", {
    method: "POST", status: 410,
    body: { action: "confirm", token: EXPIRED_TOKEN, ageBand: "adult", accepted: true, termsVersion: "2026-11-26" },
    includes: ["That link expired or was already used."],
  });

  // (b) A second author publishes a discussion for the timeline-less stored
  // match; the summary attachment is built from scoreboard facts only, so
  // the missing timeline cannot block it, and the thread renders.
  const question = await journey("/api/questions", {
    session: "helper", method: "POST", status: 201,
    body: {
      action: "ask", role: "Bot", topic: "Objective", champion: "Ashe",
      platform: "na1", riotId: "Fixture Archer#NA1", matchId: "NA1_999999",
      body: "Should Ashe rotate before the next dragon?",
      confirmPublicMatch: true,
    },
    includes: ['"status":"visible"'],
  });
  await journey("/post/" + question.postId, {
    includes: ["Should Ashe rotate before the next dragon?", "Public match"],
  });
}
