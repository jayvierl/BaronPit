import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
vi.mock("@neondatabase/serverless", async () => ({ neon: (await import("../../test/postgres")).neonForTests }));
import { postgres } from "../../test/postgres";
import { q } from "./db";
import { foldChampionSeason, foldableRankedMatches, readChampionSeason, seasonForTimestamp } from "./champion-season";
import type { MatchSummary } from "./pure";

const PUUID = "season-test-puuid";
const JAN_2026 = Date.UTC(2026, 0, 8); // Season 2026 begins 2026-01-08 UTC.
const DEC_2025 = Date.UTC(2025, 11, 20);

let seq = 0;
function match(partial: Partial<MatchSummary>): MatchSummary {
  seq++;
  return {
    matchId: `NA1_${3000 + seq}`,
    champion: "Ashe",
    win: true,
    kills: 5, deaths: 2, assists: 7,
    cs: 180, durationSec: 1800, queueId: 420, role: "BOTTOM",
    playedAt: JAN_2026 + seq * 3_600_000,
    startedAt: JAN_2026 + seq * 3_600_000 - 1_800_000,
    items: [],
    ...partial,
  };
}

describe("seasonForTimestamp", () => {
  it("starts Season 2026 exactly at 2026-01-08 UTC", () => {
    expect(seasonForTimestamp(JAN_2026)).toBe(2026);
    expect(seasonForTimestamp(JAN_2026 - 1)).toBe(2025);
  });

  it("starts Season 2025 exactly at 2025-01-08 UTC", () => {
    expect(seasonForTimestamp(Date.UTC(2025, 0, 8))).toBe(2025);
    expect(seasonForTimestamp(Date.UTC(2025, 6, 1))).toBe(2025);
  });

  it("maps dates before the earliest boundary to the earliest season", () => {
    expect(seasonForTimestamp(Date.UTC(2024, 5, 1))).toBe(2025);
    expect(seasonForTimestamp(0)).toBe(2025);
  });

  it("keeps later dates in the newest known season", () => {
    expect(seasonForTimestamp(Date.UTC(2026, 10, 29))).toBe(2026);
  });
});

describe("foldableRankedMatches", () => {
  it("keeps only ranked queues, dedupes by match id, and derives season from game creation", () => {
    const ranked = match({ matchId: "NA1_A" });
    const rows = foldableRankedMatches([
      ranked, ranked, // duplicate id folds once
      match({ matchId: "NA1_B", queueId: 400 }), // normal draft: excluded
      match({ matchId: "NA1_C", queueId: 450 }), // ARAM: excluded
      match({ matchId: "NA1_D", queueId: 440, win: false, startedAt: DEC_2025, playedAt: DEC_2025 + 1_800_000 }),
    ]);
    expect(rows).toEqual([
      { matchId: "NA1_A", champion: "Ashe", season: 2026, won: 1 },
      { matchId: "NA1_D", champion: "Ashe", season: 2025, won: 0 },
    ]);
  });

  it("recovers game creation from end time minus duration for older summaries", () => {
    const rows = foldableRankedMatches([
      match({ matchId: "NA1_E", startedAt: undefined, playedAt: JAN_2026 + 900_000, durationSec: 1800 }),
    ]);
    // End 15 minutes into Jan 8 minus a 30-minute game starts Jan 7: Season 2025.
    expect(rows[0]?.season).toBe(2025);
  });
});

describe("foldChampionSeason (database)", () => {
  beforeAll(async () => {
    vi.stubEnv("DATABASE_URL", "postgresql://fixture:fixture@ep-fixture.invalid/ward_test");
    vi.stubEnv("VERCEL_ENV", "development");
    await q`INSERT INTO wp_players (puuid, platform, game_name, tag_line) VALUES (${PUUID}, 'na1', 'Season Tester', 'TST')`;
  });
  afterAll(async () => { vi.unstubAllEnvs(); await postgres.close(); });

  const batch = () => [
    match({ matchId: "NA1_S1", champion: "Ashe", win: true }),
    match({ matchId: "NA1_S2", champion: "Ashe", win: false }),
    match({ matchId: "NA1_S3", champion: "Vi", win: true, queueId: 440 }),
    match({ matchId: "NA1_S4", champion: "Vi", win: true, queueId: 400 }), // not ranked: never counted
    match({ matchId: "NA1_S5", champion: "Ashe", win: true, startedAt: DEC_2025, playedAt: DEC_2025 + 1_800_000 }),
  ];

  it("folds wins and losses per champion and season exactly once", async () => {
    expect(await foldChampionSeason(PUUID, batch())).toBe(4);
    const season2026 = await readChampionSeason(PUUID, 2026);
    expect(season2026.rows).toEqual([
      { champion: "Ashe", name: "Ashe", wins: 1, losses: 1, games: 2 },
      { champion: "Vi", name: "Vi", wins: 1, losses: 0, games: 1 },
    ]);
    expect(season2026.totalGames).toBe(3);
    const season2025 = await readChampionSeason(PUUID, 2025);
    expect(season2025.rows).toEqual([{ champion: "Ashe", name: "Ashe", wins: 1, losses: 0, games: 1 }]);

    // Refolding the same stored snapshot (every refresh does this) changes nothing.
    expect(await foldChampionSeason(PUUID, batch())).toBe(0);
    expect((await readChampionSeason(PUUID, 2026)).totalGames).toBe(3);
    expect((await readChampionSeason(PUUID, 2025)).totalGames).toBe(1);
  });

  it("counts only genuinely new matches on a later refresh", async () => {
    expect(await foldChampionSeason(PUUID, [
      ...batch(),
      match({ matchId: "NA1_S6", champion: "Ashe", win: true }),
    ])).toBe(1);
    const season2026 = await readChampionSeason(PUUID, 2026);
    expect(season2026.rows[0]).toMatchObject({ champion: "Ashe", wins: 2, losses: 1, games: 3 });
    expect(season2026.totalGames).toBe(4);
  });
});
