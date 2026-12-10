import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { postgres } from "../../test/postgres";
import { q } from "./db";
import type { User } from "./auth";
import { searchAll } from "./social";
import { isExactRiotId, readSearchReturn, searchHref, searchScope, withSearchReturn } from "./search-scopes";
import { playerStatsHref } from "./platforms";

vi.mock("@neondatabase/serverless", async () => ({ neon: (await import("../../test/postgres")).neonForTests }));
vi.mock("./riot", async original => ({
  ...await original<typeof import("./riot")>(),
  confirmedPatch: async () => "16.23.1",
  championCatalog: async () => ({ patch: "16.23.1", current: true, list: [
    { id: "Ashe", name: "Ashe", title: "The Frost Archer", tags: ["Marksman"] },
    { id: "Nami", name: "Nami", title: "The Tidecaller", tags: ["Support"] },
  ] }),
}));
const fixtureDatabase = "postgresql://fixture.invalid/search";
beforeAll(async () => {
  vi.stubEnv("VERCEL_ENV", "development");
  vi.stubEnv("DATABASE_URL", fixtureDatabase);
  await q`SELECT 1`;
  await postgres.exec(`INSERT INTO wp_users(id,email,display_name) VALUES
    (1,'searcher@example.invalid','Searcher'),(2,'one@example.invalid','Écho River'),(3,'two@example.invalid','Écho River');
    UPDATE wp_users SET avatar_ref='{"kind":"champion","id":"Nami"}'::jsonb WHERE id=2;
    UPDATE wp_users SET avatar_ref='{"kind":"champion","id":"Ashe"}'::jsonb WHERE id=3;
    INSERT INTO wp_blocks(blocker_id,blocked_id) VALUES (3,1);
    INSERT INTO wp_posts(id,author_id,kind,body,status) VALUES
      (21,2,'text','Which Écho River build works for support?','visible'),
      (22,2,'text','Discuss #Support','visible'),
      (23,3,'text','Another support build','visible'),
      (24,2,'text','Held support comment','held');
    INSERT INTO wp_players(puuid,platform,game_name,tag_line) VALUES
      ('echo1','na1','Écho River','NA1'),('echo2','euw1','Écho River','WAVE');
    UPDATE wp_players SET rank_tier='GOLD',rank_div='IV',fetched_at='2020-11-26 08:00:00Z' WHERE puuid='echo2';`);
}, 30_000);
afterAll(async () => { await postgres.close(); vi.unstubAllEnvs(); });

it("keeps duplicate names on their own platform and treats a full Riot ID as a player lookup", async () => {
  const results = await searchAll("Écho River", { id: 1 } as User);
  expect(results.users.map(person => [person.id, person.avatar])).toEqual([[2, {kind:"champion", id:"Nami"}]]);
  expect(results.players.map(p => [p.riotId, p.platform])).toEqual([["Écho River#WAVE", "euw1"], ["Écho River#NA1", "na1"]]);
  const exact = await searchAll("Écho River#wave", null);
  expect(exact.users).toEqual([]);
  expect(exact.players).toHaveLength(1);
  expect(exact.players[0].rank).toBe("Gold IV · as of Nov 26, 2020");
  const url = new URL(playerStatsHref(exact.players[0].platform, exact.players[0].riotId), "https://example.invalid");
  expect(url.pathname).toBe("/player");
  expect(url.searchParams.get("riotId")).toBe("Écho River#WAVE");
  expect(url.searchParams.get("platform")).toBe("euw1");
  expect((await searchAll("#NA1", null)).players).toEqual([]);
});

it("filters before querying unrelated categories and scopes cached names to their region", async () => {
  const viewer = {id:1} as User;
  const matches = await searchAll("Écho River", viewer, "players", "euw1");
  expect(matches.players.map(p => p.platform)).toEqual(["euw1"]);
  expect(matches.users).toEqual([]);
  expect(matches.posts).toEqual([]);
  const profiles = await searchAll("Écho River", viewer, "people");
  expect(profiles.users.map(u => u.id)).toEqual([2]);
  expect(profiles.players).toEqual([]);
});

it("finds plain words and explicit hashtags while respecting moderation and blocks", async () => {
  const viewer = {id:1} as User;
  expect((await searchAll("support", viewer, "posts")).posts.map(p => p.id)).toEqual([22,21]);
  expect((await searchAll("#support", viewer, "posts")).posts.map(p => p.id)).toEqual([22]);
  expect((await searchAll("support", null, "posts")).posts.map(p => p.id)).toEqual([23,22,21]);
});

it("queries real room rows before limiting and excludes held rooms", async () => {
  expect((await searchAll("Ashe", null, "rooms")).rooms.map(room => room.slug)).toContain("champ-ashe");
  const sanitized = await searchAll("Ashe\u0000", null, "rooms");
  expect(sanitized.rooms.map(room => room.slug)).toContain("champ-ashe");
  expect(sanitized.unavailable).toEqual([]);
  await q`UPDATE wp_rooms SET safety_status='held' WHERE slug='champ-ashe'`;
  try {
    expect((await searchAll("Ashe", null, "rooms")).rooms).toEqual([]);
  } finally {
    await q`UPDATE wp_rooms SET safety_status='visible' WHERE slug='champ-ashe'`;
  }
});

it("keeps real room results when only post enrichment fails and reports the scoped outage", async () => {
  await postgres.exec(`INSERT INTO wp_posts(id,author_id,kind,body,status,data) VALUES
    (30,2,'poll','Ashe support build?','visible','{"options":["One","Two"]}');
    ALTER TABLE wp_guest_poll_votes RENAME TO fixture_guest_poll_votes;`);
  const log = vi.spyOn(console, "warn").mockImplementation(() => {});
  try {
    const all = await searchAll("Ashe", null);
    expect(all.rooms.map(room => room.slug)).toContain("champ-ashe");
    expect(all.posts).toEqual([]);
    expect(all.unavailable).toEqual(["posts"]);
    expect((await searchAll("Ashe", null, "posts")).unavailable).toEqual(["posts"]);
    expect(log).toHaveBeenCalledWith("Community search sections unavailable", {
      scope: "all", failures: [{ section: "posts", code: "42P01" }], storageConfigured: true,
    });
  } finally {
    log.mockRestore();
    await postgres.exec(`ALTER TABLE fixture_guest_poll_votes RENAME TO wp_guest_poll_votes;
      DELETE FROM wp_posts WHERE id=30;`);
  }
});

it("reports all requested community categories unavailable when storage is unconfigured", async () => {
  vi.stubEnv("DATABASE_URL", "");
  try {
    expect(await searchAll("Ashe", null)).toEqual({ users: [], players: [], rooms: [], posts: [],
      unavailable: ["people", "players", "rooms", "posts"] });
  } finally {
    vi.stubEnv("DATABASE_URL", fixtureDatabase);
  }
});

it("keeps the term across shareable categories and defaults unknown categories to All", () => {
  expect(searchScope(["posts", "rooms"])).toBe("all");
  expect(searchScope("players")).toBe("players");
  expect(searchHref("all","")).toBe("/search");
  const url = new URL(searchHref("posts","Écho #support"), "https://example.invalid");
  expect(url.searchParams.get("q")).toBe("Écho #support");
  expect(url.searchParams.get("scope")).toBe("posts");
});

it("keeps a selected region and safely returns from exact lookups without a redirect loop", () => {
  const exact = searchHref("players", "Écho River#WAVE", "euw1");
  const results = exact + "&results=1";
  expect(readSearchReturn(exact)).toBe(results);
  const direct = playerStatsHref("euw1", "Écho River#WAVE");
  const link = new URL(withSearchReturn(direct + "#match-history", results), "https://example.invalid");
  expect(link.searchParams.get("from")).toBe(results);
  expect(link.searchParams.get("riotId")).toBe("Écho River#WAVE");
  expect(link.hash).toBe("#match-history");
  for (const value of ["//example.invalid/search", "https://example.invalid/search", "/search/../player", "/player"]) {
    expect(readSearchReturn(value)).toBeUndefined();
  }
  expect(readSearchReturn("/search?scope=unknown&region=invalid&from=/player&q=Nami")).toBe("/search?q=Nami");
});

it("accepts display-form Riot IDs and keeps community hashtag searches on search", () => {
  for (const value of ["Jay Lewis#NA1", "Jay Lewis #NA1", "Écho River#WAVE"]) expect(isExactRiotId(value)).toBe(true);
  for (const value of ["#NA1", "discuss #support", "who plays #Ashe today?", "Jay#NA1#NA1"]) expect(isExactRiotId(value)).toBe(false);
});

it("finds a structured champion before filtering the build scope and never searches unproven match context", async () => {
  await postgres.exec(`INSERT INTO wp_posts(id,author_id,kind,body,status,data,card_validated) VALUES
    (60,2,'build','Try a different first recall','visible','{"champion":"Nami","items":[3031]}',false),
    (61,3,'build','Restricted example','visible','{"champion":"Nami"}',false),
    (62,2,'card','About a game','visible','{"matchContext":{"champion":"Nami","queueId":0}}',true),
    (63,2,'text','Another Nami discussion','visible','{}',false)`);
  expect((await searchAll("Nami",{id:1} as User,"builds")).posts.map(p=>p.id)).toEqual([60]);
  expect((await searchAll("Nami",{id:1} as User,"posts")).posts.map(p=>p.id)).toEqual([63,60]);
});

it("returns the latest named Riot identity once per shard and hides blocked verified players before discovery", async () => {
  await postgres.exec(`INSERT INTO wp_players(puuid,platform,game_name,tag_line,fetched_at) VALUES
    ('obsolete','na1','Écho River','NA1',now()-interval '100 days');
    INSERT INTO wp_links(user_id,puuid,verified) VALUES(3,'echo2',true)`);
  const results=await searchAll("Écho River",{id:1} as User,"players");
  expect(results.players.map(p=>p.riotId)).toEqual(["Écho River#NA1"]);
  expect(results.players[0]).not.toHaveProperty("puuid");
});
