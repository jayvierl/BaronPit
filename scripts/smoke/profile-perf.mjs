import assert from "node:assert/strict";

// Profile performance: a stored snapshot renders immediately whether it is
// fresh or stale (the refresh moves behind the response), and a first-ever
// lookup streams — loading shell and identity header first, match history
// when the fetch lands. Fixture Veteran's snapshot is 30 minutes old (past
// the 10-minute freshness window) and Riot has no stub for the account, so
// any blocking refresh attempt visibly fails; Fixture Rookie has no stored
// row at all and a deliberately delayed match-detail stub.
export async function checkProfilePerf(journey) {
  // (a) Stale snapshot: served from storage with its true fetch time and no
  // failed-refresh notices — those notices mean a refresh was attempted and
  // failed, which is no longer what a stale view does.
  await journey("/player?platform=na1&riotId=Fixture+Veteran%23OLD", {
    includes: ["Fixture Veteran", "Diamond I · 75 LP", "Last updated"],
    excludes: ["Riot couldn’t update this profile", "Riot couldn’t refresh this record"],
  });
  // (b) force=1 keeps the blocking contract: the refresh is attempted, the
  // fixture Riot stub cannot answer for this account, and the stored record
  // returns carrying the failed-refresh notice, exactly as before.
  await journey("/player?platform=na1&riotId=Fixture+Veteran%23OLD&force=1", {
    includes: ["Fixture Veteran", "Riot couldn’t update this profile"],
  });
  // (c) First-ever lookup: the streamed response carries the route's loading
  // shell and the identity header ahead of the sections' own loading state,
  // and the match history (with the rank the league stub reported) only in
  // the streamed-in sections at the end.
  const rookie = await journey("/player?platform=na1&riotId=Fixture+Rookie%23ROOK", {
    html: true,
    includes: ["Fixture Rookie", "Loading player profile", "Loading match history and insights", "Silver II", "40 LP", "Jinx"],
  });
  const shellAt = rookie.indexOf("Loading player profile");
  const identityAt = rookie.indexOf("Fixture Rookie");
  const sectionsLoadingAt = rookie.indexOf("Loading match history and insights");
  const historyAt = rookie.indexOf("Silver II");
  assert.ok(shellAt >= 0 && shellAt < identityAt, "loading shell should stream ahead of the identity header");
  assert.ok(sectionsLoadingAt > identityAt, "sections loading state should follow the identity header");
  assert.ok(historyAt > sectionsLoadingAt, "match history should stream in after the sections loading state");
}
