import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { postgres } from "../../test/postgres";
import { q } from "./db";
import { TERMS_VERSION } from "./account-policy";
import { duoThanksCounts, readDuoBoard } from "./duo";
import { readPastDuos } from "./duo-activity";
import { RANKED_QUEUE, sessionOptions } from "./duo-session";

vi.mock("@neondatabase/serverless", async () => ({
  neon: (await import("../../test/postgres")).neonForTests,
}));

beforeAll(async () => {
  vi.stubEnv("DATABASE_URL", "postgresql://fixture.invalid/duo-discovery");
  vi.stubEnv("VERCEL_ENV", "development");
  vi.stubEnv("DUO_MATCHING_ENABLED", "true");
  await q`INSERT INTO wp_users (id,email,display_name,age_band,terms_version,terms_accepted_at,created_at)
    SELECT n,'discovery-'||n||'@fixture.invalid','Player','adult',${TERMS_VERSION},now(),now()-interval '2 days'
    FROM generate_series(1,8) n`;
  await q`INSERT INTO wp_players(puuid,platform,game_name,tag_line,rank_tier,rank_div,snapshot)
    SELECT 'discovery-'||n,'na1','Private' || n,'TAG','GOLD','III','{"matches":[{"matchId":"NA1_1"}]}'
    FROM generate_series(1,8) n`;
  await q`INSERT INTO wp_links (user_id,puuid,verified,is_primary)
    SELECT n,'discovery-'||n,true,true FROM generate_series(1,8) n`;
}, 30000);
afterAll(async () => {
  vi.unstubAllEnvs();
  await postgres.close();
});

async function boardListing(owner: number, roles: string[], champs: string[], start: number) {
  const [row] = await q`INSERT INTO wp_lfg (user_id,puuid,roles,champs,safe_listing,status,partner_role,session_queue,session_start,expires_at)
    VALUES (${owner},${"discovery-" + owner},${roles}::text[],${champs}::text[],true,'open','Any',${RANKED_QUEUE},
      ${new Date(start).toISOString()},${new Date(start + 60 * 60_000).toISOString()})
    RETURNING id`;
  return Number(row.id);
}

async function playedPair(owner: number, sender: number, acceptedDaysAgo: number, flags: {
  senderThanked?: boolean; ownerThanked?: boolean; senderRequeue?: boolean; ownerRequeue?: boolean;
  played?: boolean; listing?: "past" | "open";
} = {}) {
  const start = Date.now() + 2 * 60 * 60_000;
  const [listing] = await q`INSERT INTO wp_lfg (user_id,puuid,safe_listing,status,partner_role,session_queue,session_start,expires_at)
    VALUES (${owner},${"discovery-" + owner},true,${flags.listing === "open" ? "open" : "closed"},'Any',${RANKED_QUEUE},
      ${flags.listing === "open" ? new Date(start).toISOString() : new Date(Date.now() - 3 * 24 * 60 * 60_000).toISOString()},
      ${flags.listing === "open" ? new Date(start + 60 * 60_000).toISOString() : new Date(Date.now() - 3 * 24 * 60 * 60_000 + 60 * 60_000).toISOString()})
    RETURNING id`;
  const [request] = await q`INSERT INTO wp_duo_requests (listing_id,sender_id,sender_puuid,status,accepted_at,offered_role,offered_vibe,
      sender_thanked,owner_thanked,sender_requeue,owner_requeue)
    VALUES (${Number(listing.id)},${sender},${"discovery-" + sender},'accepted',now()-make_interval(days => ${acceptedDaysAgo}),'ADC','chill',
      ${!!flags.senderThanked},${!!flags.ownerThanked},${!!flags.senderRequeue},${!!flags.ownerRequeue})
    RETURNING id`;
  if (flags.played !== false) {
    await q`INSERT INTO wp_duo_game_checks(request_id,attempted_at,checked_at,first_game_at,expires_at)
      VALUES (${Number(request.id)},now(),now(),now()-interval '1 hour',now()+interval '1 day')`;
  }
  return { listingId: Number(listing.id), requestId: Number(request.id) };
}

it("filters the board by the roles a lister plays and by champion prefix, on top of eligibility", async () => {
  const asOf = Date.now();
  const starts = sessionOptions(asOf);
  const support = await boardListing(2, ["Support"], ["Ashe", "Jinx"], starts[2]);
  const mid = await boardListing(3, ["Mid"], ["Ahri"], starts[0]);
  const fill = await boardListing(4, ["Fill"], ["Jinx"], starts[1]);
  const ids = (listings: { id: number }[]) => listings.map(l => l.id);

  // A Fill listing matches every role filter; a played-role filter is not a wanted-role filter.
  expect(ids((await readDuoBoard(1, false, asOf, { role: "Support" })).listings)).toEqual(expect.arrayContaining([support, fill]));
  expect(ids((await readDuoBoard(1, false, asOf, { role: "Support" })).listings)).not.toContain(mid);
  expect(ids((await readDuoBoard(1, false, asOf, { role: "Mid" })).listings)).toEqual(expect.arrayContaining([mid, fill]));
  expect(ids((await readDuoBoard(1, false, asOf, { role: "Mid" })).listings)).not.toContain(support);
  expect(ids((await readDuoBoard(1, false, asOf, { role: "Jungle" })).listings)).toEqual([fill]);

  // Champion search is a case-insensitive prefix over the listing's recent champions.
  expect(ids((await readDuoBoard(1, false, asOf, { champ: "ash" })).listings)).toEqual([support]);
  expect(ids((await readDuoBoard(1, false, asOf, { champ: "JIN" })).listings)).toEqual(expect.arrayContaining([support, fill]));
  expect(ids((await readDuoBoard(1, false, asOf, { champ: "zzz" })).listings)).toEqual([]);
  const combined = ids((await readDuoBoard(1, false, asOf, { role: "Support", champ: "jinx" })).listings);
  expect(combined).toEqual(expect.arrayContaining([support, fill]));
  expect(combined).toHaveLength(2);
});

it("sorts by session start on request and keeps the newest-first default", async () => {
  const asOf = Date.now();
  const soon = await readDuoBoard(1, false, asOf, { sort: "soon" });
  expect(soon.listings.map(l => l.roles[0])).toEqual(["Mid", "Fill", "Support"]);
  const fresh = await readDuoBoard(1, false, asOf, { sort: "new" });
  expect(fresh.listings.map(l => l.roles[0])).toEqual(["Fill", "Mid", "Support"]);
  expect(fresh.hasMore).toBe(false);
});

it("pages the board forty at a time and reports whether more remain", async () => {
  const asOf = Date.now();
  const start = sessionOptions(asOf)[1];
  for (let i = 0; i < 45; i++) await boardListing(5, ["Top"], ["Zyra"], start);
  const page0 = await readDuoBoard(1, false, asOf, { champ: "zyr", page: 0 });
  expect(page0.listings).toHaveLength(40);
  expect(page0.hasMore).toBe(true);
  const page1 = await readDuoBoard(1, false, asOf, { champ: "zyr", page: 1 });
  expect(page1.listings).toHaveLength(5);
  expect(page1.hasMore).toBe(false);
  expect(new Set([...page0.listings, ...page1.listings].map(l => l.id)).size).toBe(45);
});

it("counts distinct thanked partners only after a verified shared game", async () => {
  // sender_thanked credits the listing owner; owner_thanked credits the sender.
  await playedPair(6, 2, 2, { senderThanked: true }); // 2 thanked 6
  await playedPair(2, 6, 2, { senderThanked: true }); // 6 thanked 2
  await playedPair(2, 7, 3, { senderThanked: true }); // 7 thanked 2
  await playedPair(2, 6, 4, { senderThanked: true }); // 6 thanked 2 again: still one partner
  await playedPair(3, 6, 2, { senderThanked: true, played: false }); // thanked but never played
  await playedPair(3, 7, 2, { played: true }); // played but never thanked

  const counts = await duoThanksCounts([2, 3, 6]);
  expect(counts.get(2)).toBe(2);
  expect(counts.get(6)).toBe(1);
  expect(counts.get(3) ?? 0).toBe(0);

  const asOf = Date.now();
  await boardListing(2, ["Support"], ["Ashe"], sessionOptions(asOf)[3]);
  await boardListing(3, ["Mid"], ["Ahri"], sessionOptions(asOf)[3]);
  const board = await readDuoBoard(1, false, asOf, {});
  expect(board.listings.find(l => l.roles[0] === "Support" && !l.own)?.thanksCount).toBe(2);
  expect(board.listings.filter(l => l.thanksCount > 0).map(l => l.thanksCount)).toEqual([2]);
});

it("lists past duos from verified games inside 30 days without widening contact visibility", async () => {
  const asOf = Date.now();
  // Partner 6: two played pairs; the newer one is a mutual requeue, so contact stays visible.
  await playedPair(6, 1, 3, {});
  const mutual = await playedPair(6, 1, 2, { senderRequeue: true, ownerRequeue: true });
  const freshSix = await boardListing(6, ["Support"], ["Ashe"], sessionOptions(asOf)[4]);
  // Partner 7: played pair on a still-open listing, so contact is visible and the listing is current.
  const openSeven = await playedPair(7, 1, 5, { listing: "open" });
  // Partner 8: the viewer hosted; the pair played but contact has closed.
  await playedPair(1, 8, 3, {});
  // Outside the window and never played: neither appears.
  await playedPair(5, 1, 40, {});
  await playedPair(4, 1, 2, { played: false });

  const past = await readPastDuos(1);
  expect(past).toHaveLength(3);
  const byPartner = new Map(past.map(p => [p.riotId ?? p.rank + p.requestId, p]));
  const six = past.find(p => p.openListingId === freshSix);
  expect(six).toMatchObject({ riotId: "Private6#TAG", requeue: "mutual", requestId: mutual.requestId });
  const seven = past.find(p => p.openListingId === openSeven.listingId);
  expect(seven).toMatchObject({ riotId: "Private7#TAG", requeue: "available" });
  const eight = past.find(p => p.riotId === null);
  expect(eight).toMatchObject({ requeue: "available", openListingId: null });
  expect(byPartner.size).toBe(3);
});
