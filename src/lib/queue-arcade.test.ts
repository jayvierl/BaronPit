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
