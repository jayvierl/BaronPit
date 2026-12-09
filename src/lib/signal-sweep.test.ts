import { describe, expect, it } from "vitest";
import { chart, coordinate, fresh, maxScans, move, outcome, possibleTiles, restore, tiles, utcDay, validDay } from "./signal-sweep";

describe("Signal Sweep", () => {
  const board = chart("2026-12-09");
  it("keeps shared charts stable and practice distinct", () => {
    expect(chart("2026-12-09")).toEqual(board);
    expect(chart("practice-01234567")).not.toEqual(board);
    expect(coordinate(0)).toBe("A1");
    expect(coordinate(15)).toBe("D4");
    expect(utcDay(new Date("2026-12-08T19:00:00-06:00"))).toBe("2026-12-09");
    expect(validDay("2024-02-29")).toBe(true);
    for (const day of [null, "", "2026-02-29", "2026-01-35", "12/01/26"]) expect(validDay(day)).toBe(false);
  });

  it("offers multiple starting possibilities and a winning strategy across a full year", () => {
    for (let day = 0; day < 365; day++) {
      const b = chart(utcDay(new Date(Date.UTC(2027, 0, day + 1))));
      const water = tiles.filter(t => !b.reefs.includes(t));
      for (const a of water) for (const c of water) {
        if (b.range[a][c] < 0 || b.range[a][c] !== b.range[c][a]) throw Error("Unreachable water");
      }
      const start = possibleTiles(b, fresh());
      expect(start).toContain(b.beacon);
      expect(start.length).toBeGreaterThan(2);
      expect(water.some(probe => start.every(target => {
        const pretend = {...b, beacon: target};
        const after = move(pretend, fresh(), "scan", probe);
        if (!after.scans.length) return false;
        const remaining = possibleTiles(pretend, after);
        return remaining.length <= 2 && remaining.includes(target);
      }))).toBe(true);
    }
  });

  it("enforces the sweep budget, blocks reefs and repeated probes, and preserves terminal states", () => {
    const [a, b, c] = tiles.filter(t => !board.reefs.includes(t) && ![board.beacon, board.origin].includes(t));
    let m = fresh();
    for (const t of [...board.reefs, -1, 16, board.origin]) expect(move(board, m, "scan", t)).toBe(m);
    m = move(board, m, "scan", a);
    expect(move(board, m, "scan", a)).toBe(m);
    m = move(board, m, "scan", b);
    expect(m.scans.length).toBe(maxScans);
    expect(move(board, m, "scan", c)).toBe(m);
    for (const [tile, result] of [[c, "missed"], [board.beacon, "found"]] as const) {
      const terminal = move(board, m, "call", tile);
      expect(outcome(board, terminal)).toBe(result);
      expect(restore(board, terminal)).toEqual(terminal);
      expect(move(board, terminal, "call", board.beacon)).toBe(terminal);
    }
    expect(outcome(board, move(board, fresh(), "scan", board.beacon))).toBe("found");
  });

  it("rejects malformed, duplicate, and post-completion moves on restore", () => {
    for (const bad of [null, "{}", {scans: ["2"], call: null}, {scans: [board.origin], call: null},
      {scans: [board.beacon, board.beacon], call: null}, {scans: [], call: board.reefs[0]},
      {scans: [board.beacon], call: board.beacon}, {scans: [], call: false}]) expect(restore(board, bad)).toEqual(fresh());
  });
});
