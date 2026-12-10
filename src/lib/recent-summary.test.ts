import { describe, expect, it } from "vitest";
import { buildRecentSummary } from "./recent-summary";
import { EARLY_SURRENDER_REASON } from "./match-performance";
import type { MatchSummary } from "./pure";

let seq = 0;
function match(partial: Partial<MatchSummary>): MatchSummary {
  seq++;
  return {
    matchId: `NA1_${1000 + seq}`,
    champion: "Ashe",
    win: true,
    kills: 5, deaths: 2, assists: 7,
    cs: 180, durationSec: 1800, queueId: 420, role: "BOTTOM",
    playedAt: 1_700_000_000_000 - seq * 3_600_000,
    items: [],
    ...partial,
  };
}

describe("buildRecentSummary", () => {
  it("summarizes wins, losses, win rate and average K/D/A over the last 10", () => {
    const matches = Array.from({ length: 10 }, (_, i) => match({ win: i < 6, kills: 4, deaths: 2, assists: 6 }));
    const summary = buildRecentSummary(matches)!;
    expect(summary.games).toBe(10);
    expect(summary.wins).toBe(6);
    expect(summary.losses).toBe(4);
    expect(summary.winRate).toBe(60);
    expect(summary.avgKills).toBe(4);
    expect(summary.avgDeaths).toBe(2);
    expect(summary.avgAssists).toBe(6);
    expect(summary.kda).toBeCloseTo(5); // (40 + 60) / 20
  });

  it("caps the sample at 10 games, newest first", () => {
    const matches = Array.from({ length: 14 }, (_, i) => match({ win: i >= 4 }));
    const summary = buildRecentSummary(matches)!;
    expect(summary.games).toBe(10);
    expect(summary.wins).toBe(6); // games 5..14 of the input are wins; the first 10 hold 6
  });

  it("labels honestly with fewer than 10 stored games", () => {
    const summary = buildRecentSummary([match({}), match({ win: false }), match({})])!;
    expect(summary.games).toBe(3);
    expect(summary.wins).toBe(2);
    expect(summary.winRate).toBe(67);
  });

  it("excludes remakes and early surrenders from the record", () => {
    const summary = buildRecentSummary([
      match({ win: false, ratingReason: EARLY_SURRENDER_REASON }),
      match({ win: true }),
    ])!;
    expect(summary.games).toBe(1);
    expect(summary.wins).toBe(1);
  });

  it("splits by role with games, record, win rate and KDA, hiding absent roles", () => {
    const summary = buildRecentSummary([
      match({ role: "UTILITY", win: true, kills: 2, deaths: 1, assists: 12 }),
      match({ role: "UTILITY", win: false, kills: 1, deaths: 3, assists: 9 }),
      match({ role: "JUNGLE", win: true, kills: 8, deaths: 2, assists: 4 }),
    ])!;
    expect(summary.roles.map(r => r.label)).toEqual(["Support", "Jungle"]);
    const support = summary.roles[0];
    expect(support).toMatchObject({ games: 2, wins: 1, losses: 1, winRate: 50 });
    expect(support.kda).toBeCloseTo((3 + 21) / 4);
    expect(summary.roles[1]).toMatchObject({ games: 1, wins: 1, winRate: 100 });
  });

  it("splits by champion ordered by games, with display names", () => {
    const summary = buildRecentSummary([
      match({ champion: "Ashe" }), match({ champion: "Ashe", win: false }),
      match({ champion: "Vi" }), match({ champion: "Vi" }), match({ champion: "Vi", win: false }),
      match({ champion: "Nami", win: false }),
    ])!;
    expect(summary.champions.map(c => c.champion)).toEqual(["Vi", "Ashe", "Nami"]);
    expect(summary.champions[0]).toMatchObject({ name: "Vi", games: 3, wins: 2, losses: 1, winRate: 67 });
    expect(summary.champions[2]).toMatchObject({ games: 1, wins: 0, winRate: 0 });
  });

  it("returns null when nothing countable is stored", () => {
    expect(buildRecentSummary([])).toBeNull();
    expect(buildRecentSummary([match({ ratingReason: EARLY_SURRENDER_REASON })])).toBeNull();
  });
});

describe("outcomes in comparable games", () => {
  const games = (wins: number, losses: number) => Array.from({ length: wins + losses }, (_, i) => match({
    win: i < wins, killParticipation: i < wins ? .61 : .4, deaths: i < wins ? 3 : 6, gamePatch: "16.23",
  }));

  it("compares per-game averages for one role, queue and patch", () => {
    const sample = games(4, 3);
    const result = buildRecentSummary([...sample, sample[0], ...games(3, 3).map(m => ({ ...m, queueId: 440 }))])!.outcomeComparison;
    expect(result).toMatchObject({ role: "Bot", queue: "Ranked Solo/Duo", wins: 4, losses: 3,
      rows: [{ wins: "61%", losses: "40%" }, { wins: "1.0", losses: "2.0" }] });
  });

  it("requires three measured wins and losses within the same window", () => {
    const sample = games(3, 2);
    const loss = games(0, 1)[0];
    const ineligible = [{ ...loss, gamePatch: "16.22" }, { ...loss, matchId: "NA1_291", role: "TOP" },
      { ...loss, matchId: "NA1_292", killParticipation: undefined }, { ...loss, matchId: "NA1_293", ratingReason: EARLY_SURRENDER_REASON }];
    expect(buildRecentSummary([...sample, ...ineligible, ...games(16, 0), ...games(0, 1)])!.outcomeComparison).toBeNull();
  });
});
