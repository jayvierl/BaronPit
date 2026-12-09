import {describe, expect, it} from "vitest";
import {deadHeat, dockTimes, harborRace, revealMove, validHarborCalls, winningCall} from "./harbor-call";

describe("Harbor Call", () => {
  it("shares one stable schedule and varies the next rounds", () => {
    expect(harborRace("2026-12-09")).toEqual(harborRace("2026-12-09"));
    expect(harborRace("2026-12-09")).not.toEqual(harborRace("practice-00a1d039"));
  });

  it("computes an exact opening, a just-missed opening and joint first", () => {
    const ferries = [
      {name:"A",toGate:4,toQuay:5}, {name:"B",toGate:5,toQuay:1}, {name:"C",toGate:2,toQuay:6},
    ];
    const times = dockTimes(ferries, 4);
    expect(times.map(t => [t.wait,t.pass,t.dock])).toEqual([[0,4,9],[3,8,9],[2,4,10]]);
    expect(winningCall(times)).toBe(deadHeat);
    expect(winningCall(dockTimes([{...ferries[0],toQuay:4},ferries[1],ferries[2]],4))).toBe(0);
  });

  it("derives every answer from the displayed schedule alone", () => {
    const winners = new Set<number>();
    for (let day=0; day<366; day++) {
      const {ferries,gatePeriod} = harborRace(new Date(Date.UTC(2027,0,day+1)).toISOString().slice(0,10));
      const arrivals = ferries.map(f => {
        let tick=f.toGate;
        while (tick%gatePeriod !== 0) tick++;
        return tick+f.toQuay;
      });
      const earliest = Math.min(...arrivals);
      const expected = arrivals.indexOf(earliest) === arrivals.lastIndexOf(earliest) ? arrivals.indexOf(earliest) : deadHeat;
      expect(winningCall(dockTimes(ferries,gatePeriod))).toBe(expected);
      winners.add(expected);
    }
    expect([...winners].sort()).toEqual([0,1,2,deadHeat]);
  });

  it("restores only a legal choice followed by the deliberate reveal", () => {
    for(const valid of [[],[0],[deadHeat],[2,revealMove]]) expect(validHarborCalls(valid)).toBe(true);
    for(const invalid of [[2.2],[-1],[99],[1,0],[1,revealMove,2],[revealMove,revealMove],[NaN]]) {
      expect(validHarborCalls(invalid)).toBe(false);
    }
  });
});
