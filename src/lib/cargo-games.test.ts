import { describe, expect, it } from "vitest";
import { cargoProgress, cargoPuzzle, crewItems, crewProgress, crewPuzzle } from "./cargo-games";

describe("cargo clues", () => {
  it("deals six distinct shipments and one guessable answer for both partners", () => {
    const answers = new Set<string>();
    for (let n = 0; n < 100; n++) {
      const seed = "practice-" + n;
      const puzzle = cargoPuzzle(seed);
      expect(puzzle).toEqual(cargoPuzzle(seed));
      expect(new Set(puzzle.options).size).toBe(6);
      answers.add(puzzle.options[puzzle.answer]);
      expect(puzzle.clues).toHaveLength(3);
      expect(cargoProgress(puzzle, [puzzle.answer])).toEqual({won:true, done:true});
    }
    expect(answers.size).toBeGreaterThan(12);
  });

  it("caps wrong guesses, refuses repeats and refuses saved guesses after a win", () => {
    const p = cargoPuzzle("2026-12-09");
    const wrong = [0, 1, 2, 3, 4, 5].filter(i => i !== p.answer);
    expect(cargoProgress(p, wrong.slice(0, 2))).toEqual({won:false, done:false});
    expect(cargoProgress(p, wrong.slice(0, 3))).toEqual({won:false, done:true});
    for (const bad of [[-1], [1.5], [wrong[0], wrong[0]], [p.answer, wrong[0]], wrong]) expect(cargoProgress(p,bad)).toBeNull();
  });
});

describe("crew sort", () => {
  const puzzle = crewPuzzle("2026-12-09");
  const masks = puzzle.groups.map(x => x.mask);
  const trios = Array.from({length:511}, (_, i) => i+1).filter(n => crewItems(puzzle,n).length === 3 && !masks.includes(n));

  it("deals three nonoverlapping crews and can submit all three exactly once", () => {
    for (let i = 0; i < 100; i++) {
      const p = crewPuzzle("practice-" + i);
      expect(crewPuzzle("practice-" + i)).toEqual(p);
      expect(new Set(p.tiles).size).toBe(9);
      expect(p.groups.every(g => crewItems(p,g.mask).length === 3)).toBe(true);
      expect(crewProgress(p, p.groups.map(g => g.mask))).toMatchObject({done:true, mistakes:0, locked:511});
    }
  });

  it("restores partial selections and never charges an already tried trio twice", () => {
    expect(crewProgress(puzzle, [-1])).toMatchObject({done:false, pending:1, mistakes:0});
    expect(crewProgress(puzzle, [trios[0], -trios[0]])).toMatchObject({mistakes:1, pending:trios[0]});
    expect(crewProgress(puzzle, [trios[0], trios[0]])).toBeNull();
    expect(crewProgress(puzzle, trios.slice(0,3))).toMatchObject({mistakes:3, done:true});
  });

  it("rejects impossible selections, regrouping assigned supplies, and extra moves after terminal states", () => {
    for (const bad of [[0], [512], [-15], [7.5], [-1, -2], [masks[0], -masks[0]], [...masks, -1], [...trios.slice(0,3), masks[0]]]) {
      expect(crewProgress(puzzle,bad)).toBeNull();
    }
  });
});
