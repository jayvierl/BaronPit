import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { postgres } from "../../test/postgres";
import { q } from "./db";
import { resolvePlayerName } from "./player-name-resolution";

vi.mock("@neondatabase/serverless", async () => ({ neon: (await import("../../test/postgres")).neonForTests }));

beforeAll(async () => {
  vi.stubEnv("DATABASE_URL", "postgresql://fixture:fixture@ep-fixture.invalid/ward_test");
  vi.stubEnv("VERCEL_ENV", "development");
  await q`SELECT 1`;
  await postgres.exec(`INSERT INTO wp_users(id,email,display_name) VALUES
    (1,'viewer@example.invalid','Viewer'),(9,'held@example.invalid','Held Owner');
    UPDATE wp_users SET safety_status='held' WHERE id=9;
    INSERT INTO wp_players(puuid,platform,game_name,tag_line) VALUES
      ('jvy-away','euw1','JvY','8512'),
      ('twin-one','na1','Twin Lantern','ONE'),('twin-two','na1','Twin Lantern','TWO'),
      ('held-player','na1','Held Lantern','HOLD');
    INSERT INTO wp_players(puuid,platform,game_name,tag_line,fetched_at) VALUES
      ('jvy-old','na1','JvY','8512','2020-11-26 08:00:00Z');
    INSERT INTO wp_players(puuid,platform,game_name,tag_line,rank_tier,rank_div,fetched_at) VALUES
      ('jvy-new','na1','JVY','8512','GOLD','IV','2021-01-05 08:00:00Z');
    INSERT INTO wp_links(user_id,puuid,verified) VALUES (9,'held-player',true);`);
}, 30_000);
afterAll(async () => { await postgres.close(); vi.unstubAllEnvs(); });

it("resolves a bare name to its one stored identity, case-insensitively", async () => {
  // Two rows store the same identity with different casing; the freshest
  // row wins, exactly like a normal profile read.
  expect(await resolvePlayerName("na1", "jvy")).toEqual([
    { gameName: "JVY", tagLine: "8512", riotId: "JVY#8512", rank: "Gold IV · as of Jan 5, 2021" },
  ]);
  expect(await resolvePlayerName("na1", "JVY")).toHaveLength(1);
});

it("returns every stored identity sharing a name, ordered by tag", async () => {
  expect(await resolvePlayerName("na1", "twin lantern")).toEqual([
    { gameName: "Twin Lantern", tagLine: "ONE", riotId: "Twin Lantern#ONE", rank: null },
    { gameName: "Twin Lantern", tagLine: "TWO", riotId: "Twin Lantern#TWO", rank: null },
  ]);
});

it("scopes candidates to the requested platform", async () => {
  expect((await resolvePlayerName("euw1", "JvY")).map(c => c.riotId)).toEqual(["JvY#8512"]);
  expect(await resolvePlayerName("kr", "JvY")).toEqual([]);
});

it("returns nothing for unknown names and never surfaces hidden owners", async () => {
  expect(await resolvePlayerName("na1", "Nobody Here")).toEqual([]);
  expect(await resolvePlayerName("na1", "Held Lantern")).toEqual([]);
  expect(await resolvePlayerName("na1", "Held Lantern", 1)).toEqual([]);
});

it("rejects explicit IDs and malformed input before any lookup", async () => {
  // An explicit Name#TAG is never resolved: the gate that keeps tagged
  // lookups on their existing path.
  expect(await resolvePlayerName("na1", "JvY#8512")).toEqual([]);
  expect(await resolvePlayerName("na1", "")).toEqual([]);
  expect(await resolvePlayerName("na1", "   ")).toEqual([]);
  expect(await resolvePlayerName("na1", "N".repeat(33))).toEqual([]);
  expect(await resolvePlayerName("not-a-platform", "JvY")).toEqual([]);
});
