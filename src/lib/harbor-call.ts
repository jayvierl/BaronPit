import { rotationIndex } from "./pure";

// This schedule is part of the v1 shared-round format. All values are in beats.
export type Ferry = {name: string; toGate: number; toQuay: number};
export const ferryNames = ["Gull", "Tern", "Kite"] as const;
export const deadHeat = ferryNames.length;
export const revealMove = -1;

export function harborRace(seed: string) {
  const pick = (key: string, count: number) => rotationIndex("harbor-call/v1/" + seed + "/" + key, count);
  const gatePeriod = 3 + pick("tide", 2);
  const ferries = ferryNames.map(name => ({
    name,
    toGate: 1 + pick(name + "/in", 7),
    toQuay: 1 + pick(name + "/out", 5),
  }));
  return {gatePeriod, ferries};
}

export function dockTimes(ferries: Ferry[], gatePeriod: number) {
  return ferries.map(ferry => {
    const pass = Math.ceil(ferry.toGate / gatePeriod) * gatePeriod;
    return {name: ferry.name, wait: pass - ferry.toGate, pass, dock: pass + ferry.toQuay};
  });
}

export function winningCall(times: ReturnType<typeof dockTimes>) {
  const firstDock = Math.min(...times.map(time => time.dock));
  const first = times.filter(time => time.dock === firstDock);
  return first.length > 1 ? deadHeat : times.findIndex(time => time.dock === firstDock);
}

export function validHarborCalls(moves: number[]) {
  if (!Array.isArray(moves)) return false;
  if (moves.length === 0) return true;
  if (!Number.isInteger(moves[0]) || moves[0] < 0 || moves[0] > deadHeat) return false;
  return moves.length === 1 || (moves.length === 2 && moves[1] === revealMove);
}
