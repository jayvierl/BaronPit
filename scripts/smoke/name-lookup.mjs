// Name-only player lookup: a bare game name resolves against stored players
// on the server — one stored identity opens directly, several render the
// chooser, and an unknown name falls through to the default-tag lookup whose
// not-found state explains why a first-time lookup needs the #tag.
export async function checkNameLookup(journey) {
  // (a) Unique stored name → canonical full-ID profile URL.
  await journey("/player?" + new URLSearchParams({ platform: "na1", riotId: "Fixture Support" }), {
    redirectTo: "/player?platform=na1&riotId=Fixture+Support%23WAVE",
  });
  // (b) Shared name → chooser listing both stored identities...
  await journey("/player?" + new URLSearchParams({ platform: "na1", riotId: "Twin Lantern" }), {
    includes: ["More than one player uses the name", "Twin+Lantern%23ONE", "Twin+Lantern%23TWO"],
  });
  // ...and a chooser link lands on that identity's own profile.
  await journey("/player?" + new URLSearchParams({ platform: "na1", riotId: "Twin Lantern#ONE" }), {
    includes: ["Twin Lantern", "#ONE"],
    excludes: ["More than one player uses the name"],
  });
  // (c) An explicit Name#TAG goes straight through: no redirect, no chooser.
  await journey("/player?" + new URLSearchParams({ platform: "na1", riotId: "Fixture Support#WAVE" }), {
    includes: ["Fixture Support"],
    excludes: ["More than one player uses the name"],
  });
  // (d) Unknown bare name → the default-tag lookup misses, and the not-found
  // state says plainly why a first-time lookup needs the #tag.
  await journey("/player?" + new URLSearchParams({ platform: "na1", riotId: "Ghost Lantern" }), {
    includes: ["No saved player uses the name", "A first-time lookup needs the full Riot ID", "Riot offers no name-only search"],
  });
}
