import { expect, it } from "vitest";
import { EARLY_SURRENDER_REASON } from "./match-performance";
import { buildPlayerStrengths } from "./player-strengths";
import type { MatchSummary } from "./pure";

function game(index: number, fields: Partial<MatchSummary> = {}): MatchSummary {
  return { matchId: `NA1_${index}`, champion: "Nami", role: "UTILITY", queueId: 420, playedAt: 100_000 - index,
    durationSec: 1800, win: false, kills: 2, assists: 10, deaths: 3, cs: 0, items: [], ...fields };
}

const history = (count: number, fields: Partial<MatchSummary> = {}) =>
  Array.from({ length: count }, (_, index) => game(index, fields));

it("shows the five most repeated strengths and reports their supporting figures", () => {
  const sample = history(10, { cs: 210, damageVersion: 1, teamDamageShare: .25, killParticipation: .6, vision: 30, win: true });
  const result = buildPlayerStrengths(sample);
  expect(result.games).toBe(10);
  expect(result.strengths.map(s => s.key)).toEqual(["participation", "vision", "farming", "kda", "damage"]);
  expect(result.strengths[1].evidence).toBe("1+ vision score/min in 10/10 games");
  expect(buildPlayerStrengths([...sample, game(11, { cs: 210 })]).strengths[0].key).toBe("farming");
});

it("omits tiny samples, one-off peaks, losing champion records and missing measurements", () => {
  expect(buildPlayerStrengths(history(4, { win: true })).strengths).toEqual([]);
  const weak = history(10, { kills: 0, assists: 0, deaths: 0, cs: 0 });
  weak[0] = game(0, { win: true, vision: 100, killParticipation: 1, cs: 250, damageVersion: 1, teamDamageShare: .9 });
  expect(buildPlayerStrengths(weak)).toEqual({ games: 10, strengths: [] });
});

it("uses the measured denominator and requires coverage of at least half of the sample", () => {
  const sample = history(10, { damageVersion: undefined, teamDamageShare: .9 });
  for (const game of sample.slice(0, 5)) game.vision = 40;
  sample[0].vision = 0;
  sample[1].vision = 0;
  const strengths = () => buildPlayerStrengths(sample).strengths;
  expect(strengths().find(s => s.key === "vision")?.evidence).toBe("1+ vision score/min in 3/5 measured games");
  expect(strengths().some(s => s.key === "damage")).toBe(false);
  sample[2].vision = undefined;
  expect(strengths().some(s => s.key === "vision")).toBe(false);
});

it("counts repeated champion and multirole success without claiming credit for a team objective", () => {
  const sample = history(5, { champion: "MissFortune", role: "BOTTOM", win: true });
  sample.push(...[5, 6, 7].map(i => game(i, { win: i !== 7 })));
  const { strengths } = buildPlayerStrengths(sample);
  expect(strengths.find(s => s.key === "champion")).toMatchObject({ label: "Winning on Miss Fortune", evidence: "5 wins in 5 games" });
  expect(strengths.find(s => s.key === "roles")?.evidence).toBe("Bot 5W–0L · Support 2W–1L");
});

it("counts distinct public Rift games and excludes short, flagged, unknown and older matches", () => {
  const sample = history(20);
  const excluded = [
    game(20, { queueId: 0 }), game(21, { queueId: 450 }), game(22, { queueId: 8888 }),
    game(23, { durationSec: 899 }), game(24, { ratingReason: EARLY_SURRENDER_REASON }),
    game(25, { durationSec: Infinity }), game(26, { matchId: "" }),
  ];
  expect(buildPlayerStrengths(excluded)).toEqual({ games: 0, strengths: [] });
  expect(buildPlayerStrengths([sample[0], sample[0]])).toEqual({ games: 1, strengths: [] });
  const older = Array.from({ length: 8 }, (_, i) => game(30 + i, { win: true }));
  expect(buildPlayerStrengths([...excluded, sample[0], ...sample, ...older]))
    .toEqual(buildPlayerStrengths(sample));
});
