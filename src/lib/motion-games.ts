import { seededPicker } from "./pure";
import { coordinate, tiles } from "./signal-sweep";

export const laneNames = ["Left", "Center", "Right"] as const;
export const startingLane = 1;
export type Gate = { flare: number; reef: number };

export function channelCourse(seed: string): Gate[] {
  const pick = seededPicker("channel-run/v1/" + seed);
  let lane = startingLane;
  return Array.from({ length: 6 }, () => {
    const reachable = [0, 1, 2].filter(next => Math.abs(next - lane) <= 1);
    const flare = reachable[pick(reachable.length)];
    const otherLanes = [0, 1, 2].filter(other => other !== flare);
    lane = flare;
    return { flare, reef: otherLanes[pick(otherLanes.length)] };
  });
}

export function validPassage(moves: number[], gates: Gate[]): boolean {
  return moves.length <= gates.length && moves.every((lane, index) =>
    Number.isInteger(lane) && lane >= 0 && lane <= 2 && Math.abs(lane - (index ? moves[index - 1] : startingLane)) <= 1);
}

export function passageScore(moves: number[], gates: Gate[]) {
  let flares = 0;
  let reefs = 0;
  moves.forEach((lane, index) => {
    if (lane === gates[index].flare) flares++;
    if (lane === gates[index].reef) reefs++;
  });
  return { flares, reefs };
}

export function passageSummary(moves: number[], gates: Gate[]) {
  const { flares, reefs } = passageScore(moves, gates);
  return `${flares}/${gates.length} flares · ${reefs} reef ${reefs === 1 ? "hit" : "hits"}`;
}

export const landmarks = ["Water", "Reeds", "Jetty", "Shoal", "Beacon"] as const;
export type Landmark = typeof landmarks[number];
export const fragmentOrigins = tiles.filter(tile => tile < 12 && tile % 4 < 3);

export function fragmentAt(map: Landmark[], tile: number): Landmark[] {
  return [map[tile], map[tile + 1], map[tile + 4], map[tile + 5]];
}

export function harborChart(seed: string) {
  const pick = seededPicker("harbor-guess/v1/" + seed);
  const map: Landmark[] = tiles.map(() => landmarks[pick(4)]);
  // This single landmark guarantees some unique fragments even on a very
  // repetitive chart. The chosen fragment itself need not contain the beacon.
  map[pick(16)] = "Beacon";
  const signatures = fragmentOrigins.map(tile => fragmentAt(map, tile).join("/"));
  const unique = fragmentOrigins.filter((_, i) => signatures.indexOf(signatures[i]) === signatures.lastIndexOf(signatures[i]));
  const target = unique[pick(unique.length)];
  return { map, target, clue: fragmentAt(map, target) };
}

export type HarborChart = ReturnType<typeof harborChart>;
export const maxPins = 3;

export function validPins(moves: number[], board: HarborChart): boolean {
  return moves.length <= maxPins && new Set(moves).size === moves.length &&
    moves.every((tile, i) => fragmentOrigins.includes(tile) && (tile !== board.target || i === moves.length - 1));
}

export function matchingLandmarks(board: HarborChart, tile: number): number {
  return fragmentAt(board.map, tile).filter((landmark, index) => landmark === board.clue[index]).length;
}

export function pinSummary(moves: number[], board: HarborChart) {
  if (moves.includes(board.target)) return `Fragment found in ${moves.length}/${maxPins} pins`;
  return `Used all ${maxPins} pins`;
}

export function pinFeedback(moves: number[], board: HarborChart) {
  if (!moves.length) return "Choose the top-left tile of the matching fragment.";
  const last = moves[moves.length - 1];
  if (last === board.target) return `Fragment found at ${coordinate(last)} in ${moves.length} ${moves.length === 1 ? "pin" : "pins"}.`;
  if (moves.length === maxPins) return `Out of pins. The fragment starts at ${coordinate(board.target)}.`;
  return `${coordinate(last)} matches ${matchingLandmarks(board, last)} of 4 landmarks in position.`;
}
