import { readFileSync } from "node:fs";
import { afterAll, beforeAll, expect, it } from "vitest";
import { postgres } from "../../test/postgres";
import { storedMatchWindowSql } from "./match-window";

beforeAll(async () => { await postgres.waitReady; }, 30_000);
afterAll(() => postgres.close());

it("bounds attachment and build lookups before filtering and physically trims only oversized legacy arrays", async () => {
  const cleanup = readFileSync("scripts/db/trim-player-history.sql", "utf8");
  const core = Array.from({ length: 20 }, (_, i) => i + 1);
  const older = Array.from({ length: 80 }, (_, i) => i + 21);
  const legacy = { matches: core, olderMatches: older, historyComplete: true, rankedEntries: [{ tier: "GOLD" }] };
  await postgres.exec("CREATE TABLE wp_players(puuid text PRIMARY KEY, snapshot jsonb)");
  await postgres.query("INSERT INTO wp_players VALUES ('legacy',$1), ('small',$2), ('missing',$3), ('corrupt',$4), ('uncertain',$5)", [
    JSON.stringify(legacy), JSON.stringify({ matches: [1], matchWindow: 25, historyComplete: false, olderMatches: [21, 22, 23, 24, 25, 26] }),
    JSON.stringify({ label: "missing" }), JSON.stringify({ matches: {}, olderMatches: "invalid" }),
    JSON.stringify({ matches: [1], historyComplete: false, olderMatches: [60, 71] }),
  ]);
  const read = () => postgres.query<{ puuid: string; games: number[] }>(
    `SELECT puuid,${storedMatchWindowSql("p.snapshot")} AS games FROM wp_players p ORDER BY puuid`);
  const expected = [
    { puuid: "corrupt", games: [] }, { puuid: "legacy", games: [...core, ...older.slice(0, 5)] },
    { puuid: "missing", games: [] }, { puuid: "small", games: [1, 21, 22, 23, 24, 25] }, { puuid: "uncertain", games: [1] },
  ];
  expect((await read()).rows).toEqual(expected);
  expect((await postgres.query(cleanup)).rows).toEqual([{ trimmed_profiles: 3 }]);
  expect((await read()).rows).toEqual(expected);
  expect((await postgres.query("SELECT snapshot FROM wp_players WHERE puuid='legacy'")).rows)
    .toEqual([{ snapshot: { ...legacy, olderMatches: older.slice(0, 5) } }]);
  expect((await postgres.query(cleanup)).rows).toEqual([{ trimmed_profiles: 0 }]);
});
