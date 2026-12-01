import assert from "node:assert/strict";

function matchRows(html) {
  return [...html.matchAll(/<div\b[^>]*\bid="match-([\w-]+)"[^>]*>/g)].map(([,id]) => id);
}

export async function checkMatchFilters(journey, playerUrl) {
  const filter = new URL(playerUrl, "http://fixture.invalid");
  filter.searchParams.set("queue", "400");
  filter.searchParams.set("champion", "Nami");
  const loss = await journey(filter.pathname + filter.search, {html:true});
  const playerIcon = (loss.match(/<img\b[^>]*>/g) ?? []).find(image => image.includes("profileicon"));
  assert.ok(playerIcon?.includes("/_next/image?") && /\bfetchpriority="high"/i.test(playerIcon), "The player icon should be resized and discoverable in the initial HTML");
  const summary = html => html.match(/<p[^>]*aria-live="polite"[^>]*>([\s\S]*?)<\/p>/)?.[1].replace(/<[^>]+>/g,"") ?? "";
  const record = summary(loss);
  for (const sample of ["3 public games", "0W–1L", "0% win rate"]) assert.ok(record.includes(sample), record);
  assert.deepEqual(matchRows(loss), ["NA1_777002"], "normal Nami match appears without ranked Nami or Flex Vi");
  const formLink = loss.match(/<a\b[^>]*\bhref="([^"#]+#match-NA1_999999)"/);
  const unfiltered = new URL(formLink?.[1].replaceAll("&amp;", "&") ?? "/", filter);
  assert.equal(unfiltered.pathname, "/player");
  assert.equal(unfiltered.searchParams.get("riotId"), filter.searchParams.get("riotId"));
  assert.equal(unfiltered.searchParams.has("queue") || unfiltered.searchParams.has("champion"), false);
  assert.ok(loss.includes('data-tier="PLATINUM"') && loss.includes('16W'), "rank and season stats stay intact");
  filter.searchParams.set("champion", "Vi");
  const noMatches = await journey(filter.pathname + filter.search, {html:true});
  assert.ok(summary(noMatches).includes("No matching games"));
  assert.deepEqual(matchRows(noMatches), []);
  assert.match(noMatches, /Clear filters/);
  assert.ok(loss.includes('name="patch"') && loss.includes('name="result"'), "filter form offers patch and result selects");

  // Result filter: total over the sample — wins and losses partition it.
  const byResult = new URL(playerUrl, "http://fixture.invalid");
  byResult.searchParams.set("result", "win");
  const winsOnly = await journey(byResult.pathname + byResult.search, {html:true});
  assert.deepEqual(matchRows(winsOnly), ["NA1_999999", "NA1_777001"]);
  for (const sample of ["2 of 3 public games", "2W–0L", "100% win rate"]) assert.ok(summary(winsOnly).includes(sample), summary(winsOnly));
  byResult.searchParams.set("result", "loss");
  const lossesOnly = await journey(byResult.pathname + byResult.search, {html:true});
  assert.deepEqual(matchRows(lossesOnly), ["NA1_777002"]);
  assert.ok(summary(lossesOnly).includes("0W–1L"), summary(lossesOnly));

  // This player's games predate patch capture: a patch filter matches
  // nothing and the result line says the unpatched games were excluded.
  const byPatch = new URL(playerUrl, "http://fixture.invalid");
  byPatch.searchParams.set("patch", "16.23");
  const unpatched = await journey(byPatch.pathname + byPatch.search, {html:true});
  assert.deepEqual(matchRows(unpatched), []);
  assert.ok(summary(unpatched).includes("No matching games"), summary(unpatched));
  assert.ok(summary(unpatched).includes("3 games in this sample have no patch recorded and are not shown"), summary(unpatched));

  // The depth player's games all carry patch 16.23, so the filter keeps the
  // full sample and the newest rows.
  const depth = new URL(playerUrl, "http://fixture.invalid");
  depth.searchParams.set("riotId", "Synthetic Depth#LAB");
  depth.searchParams.set("patch", "16.23");
  const patched = await journey(depth.pathname + depth.search, {html:true});
  assert.deepEqual(matchRows(patched).slice(0, 3), ["NA1_910000", "NA1_910001", "NA1_910002"]);
  assert.ok(summary(patched).includes("100 of 100 public games"), summary(patched));
  assert.ok(!summary(patched).includes("no patch recorded"), summary(patched));
}
