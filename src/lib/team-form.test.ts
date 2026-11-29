import { describe, expect, it } from "vitest";
import { lastTenWinRate, teamFormFigure } from "./team-form";
import { EARLY_SURRENDER_REASON } from "./match-performance";
import type { MatchSummary } from "./pure";

let seq = 0;
function match(partial: Partial<MatchSummary>): MatchSummary {
  seq++;
  return {
    matchId: `NA1_${2000 + seq}`,
    champion: "Ashe",
    win: true,
    kills: 5, deaths: 2, assists: 7,
    cs: 180, durationSec: 1800, queueId: 420, role: "BOTTOM",
    playedAt: 1_700_000_000_000 - seq * 3_600_000,
    items: [],
    ...partial,
  };
}

describe("lastTenWinRate", () => {
  it("uses only the last 10 counted public games", () => {
    const matches = [
      ...Array.from({ length: 10 }, (_, i) => match({ win: i < 5 })),
      match({ win: true }), match({ win: true }), // older than the window: ignored
    ];
    expect(lastTenWinRate(matches)).toBe(50);
  });

  it("skips non-public queues and early surrenders instead of counting them", () => {
    const matches = [
      match({ queueId: 0, win: false }), // custom game: not public evidence
      match({ ratingReason: EARLY_SURRENDER_REASON, win: false }),
      match({ win: true }), match({ win: true }), match({ win: false }), match({ win: false }),
    ];
    expect(lastTenWinRate(matches)).toBe(50);
  });

  it("returns null with no counted games — unavailable, never zero", () => {
    expect(lastTenWinRate([])).toBeNull();
    expect(lastTenWinRate([match({ queueId: 0 })])).toBeNull();
  });
});

describe("teamFormFigure", () => {
  it("omits the figure below 3 of 5 coverage", () => {
    expect(teamFormFigure([60, 40, null, null, null], 5)).toBeNull();
    expect(teamFormFigure([null, null, null, null, null], 5)).toBeNull();
  });

  it("shows the figure at exactly 3 of 5 with the correct average", () => {
    expect(teamFormFigure([60, 40, 50, null, null], 5)).toEqual({ avgWinRate: 50, covered: 3, of: 5 });
  });

  it("averages all five rates when fully covered", () => {
    expect(teamFormFigure([100, 0, 50, 50, 25], 5)).toEqual({ avgWinRate: 45, covered: 5, of: 5 });
  });
});
