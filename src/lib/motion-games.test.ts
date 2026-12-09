import { describe, expect, it } from "vitest";
import { channelCourse, fragmentAt, fragmentOrigins, harborChart, matchingLandmarks, maxPins, passageScore, passageSummary, pinFeedback, pinSummary, validPassage, validPins } from "./motion-games";

describe("queue arcade harbor games", () => {
  it("makes reproducible and varied challenges with an achievable perfect route and one exact fragment", () => {
    const layouts = new Set<string>();
    for (let day = 0; day < 365; day++) {
      const seed = "day-" + day;
      const gates = channelCourse(seed);
      expect(channelCourse(seed)).toEqual(gates);
      const perfect = gates.map(gate => gate.flare);
      expect(gates).toHaveLength(6);
      expect(validPassage(perfect, gates)).toBe(true);
      expect(passageScore(perfect, gates)).toEqual({ flares: 6, reefs: 0 });
      const board = harborChart(seed);
      expect(harborChart(seed)).toEqual(board);
      expect(fragmentOrigins.filter(tile => matchingLandmarks(board, tile) === 4)).toEqual([board.target]);
      expect(fragmentAt(board.map, board.target)).toEqual(board.clue);
      layouts.add(board.map.join(""));
    }
    expect(layouts.size).toBeGreaterThan(300);
  });

  it("checks movement history and counts every gate once, including reefs", () => {
    const gates = channelCourse("check");
    for (const bad of [[0, 2], [3], [-1], [1.5], Array(7).fill(1)]) expect(validPassage(bad, gates)).toBe(false);
    const lead = gates[0].reef;
    expect(validPassage([lead], gates)).toBe(true);
    expect(passageScore([lead], gates)).toEqual({ flares: 0, reefs: 1 });
    expect(passageSummary([lead], gates)).toContain("1 reef hit");
  });

  it("keeps pins inside the map and stops after a win or three pins", () => {
    const board = harborChart("pin");
    const miss = fragmentOrigins.filter(tile => tile !== board.target);
    expect(validPins([board.target], board)).toBe(true);
    for (const bad of [[3], [12], [0.5], [miss[0], miss[0]], [board.target, miss[0]], miss.slice(0, maxPins + 1)]) {
      expect(validPins(bad, board)).toBe(false);
    }
    expect(pinFeedback([board.target], board)).toMatch(/found.*1 pin/);
    expect(pinFeedback(miss.slice(0, 1), board)).toContain("of 4 landmarks");
    expect(pinFeedback(miss.slice(0, maxPins), board)).toContain("Out of pins");
    expect(pinSummary([board.target], board)).toBe("Fragment found in 1/3 pins");
    expect(pinSummary(miss.slice(0, maxPins), board)).toBe("Used all 3 pins");
  });
});
