import { describe, expect, it } from "vitest";
import { EARLY_SURRENDER_REASON } from "./match-performance";
import { latestRankedMatch } from "./match-review";
import type { MatchSummary } from "./pure";

function game(overrides: Partial<MatchSummary>): MatchSummary {
  return {
    matchId: "NA1_1", champion: "Ashe", win: true, kills: 5, deaths: 2, assists: 7,
    cs: 180, durationSec: 1800, queueId: 420, role: "BOTTOM", playedAt: 1000, items: [],
    ...overrides,
  };
}

describe("latestRankedMatch", () => {
  it("returns the newest completed ranked game, skipping other queues", () => {
    const ranked = game({ matchId: "NA1_R", queueId: 440 });
    expect(latestRankedMatch([game({ queueId: 450 }), ranked, game({ matchId: "NA1_OLD" })])).toBe(ranked);
  });

  it("skips remakes and early surrenders", () => {
    const completed = game({ matchId: "NA1_DONE" });
    expect(latestRankedMatch([game({ ratingReason: EARLY_SURRENDER_REASON }), completed])).toBe(completed);
  });

  it("returns null when the snapshot holds no completed ranked game", () => {
    expect(latestRankedMatch([game({ queueId: 450 }), game({ queueId: 400 })])).toBeNull();
    expect(latestRankedMatch([])).toBeNull();
  });
});
