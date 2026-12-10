import { queueProgress } from "./queue-progress";
import { harborChart } from "./motion-games";
import { describe, expect, it } from "vitest";
import { gameIds, isQueueGame, queueHref, queueSeed, readMoves, storeMoves } from "./queue-arcade";

describe("the queue arcade", () => {
  it("pins daily and practice challenges to a specific game and board", () => {
    const clock = new Date("2026-12-11T01:05:00Z");
    for (const game of gameIds) for (const seed of ["2026-12-09", "practice-deadbeef"]) {
      const url = new URL(queueHref(game,seed,true), "https://example.test");
      expect(url.searchParams.get("game")).toBe(game);
      expect(url.searchParams.get("via")).toBe("duo-share");
      expect(queueSeed(url.searchParams.get("day"), url.searchParams.get("practice"), clock)).toBe(seed);
    }
    for (const bad of ["toString", "__proto__", ["signal-sweep"], null]) expect(isQueueGame(bad)).toBe(false);
    expect(queueSeed("2026-02-30", "xyz", clock)).toBe("2026-12-11");
    expect(queueSeed(["2026-01-01"], ["aaaaaaaa"], clock)).toBe("2026-12-11");
  });
  it("recovers corrupt storage, validates moves, and bounds saved rounds", () => {
    let data = "broken";
    for (let i=0; i<30; i++) data = storeMoves(data, "game/" + i, [i]);
    expect(Object.keys(JSON.parse(data))).toHaveLength(24);
    expect(readMoves(data, "game/29", () => true)).toEqual([29]);
    expect(readMoves(data, "game/0", () => true)).toEqual([]);
    expect(readMoves(data, "game/29", () => false)).toEqual([]);
    expect(readMoves('{"game/2":["4"]}', "game/2", () => true)).toEqual([]);
    expect(readMoves("[]", "game/2", () => true)).toEqual([]);
  });
});


it("labels the local daily progress for the exact game, distinguishing finished and corrupted rounds", () => {
  const seed = "2026-12-10";
  const board = harborChart(seed);
  const miss = board.target === 0 ? 1 : 0;
  const stored = JSON.stringify({
    ["harbor-guess/" + seed]: [miss],
    ["harbor-call/" + seed]: [0,-1],
    ["crew-sort/" + seed]: [-1],
    ["channel-run/" + seed]: [99],
    ["cargo-clues/practice-aabbccdd"]: [0],
  });
  expect(queueProgress("harbor-guess", seed, stored, null)).toBe("Continue · 1 move played");
  expect(queueProgress("harbor-call", seed, stored, null)).toBe("Daily round complete");
  expect(queueProgress("crew-sort", seed, stored, null)).toBe("Continue · Selection saved");
  expect(queueProgress("channel-run", seed, stored, null)).toBeNull();
  expect(queueProgress("cargo-clues", seed, stored, null)).toBeNull();
  expect(queueProgress("signal-sweep", seed, null, "{")).toBeNull();
});
