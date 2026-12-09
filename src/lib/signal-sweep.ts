import { fnvHash } from "./pure";

// Version 1 seeds are part of the shared puzzle URL contract.
export const tiles = Array.from({length: 16}, (_, i) => i);
export const maxScans = 2;
export const coordinate = (i: number) => String.fromCharCode(65 + i % 4) + (1 + Math.floor(i / 4));
export const utcDay = (date: Date) => date.toISOString().slice(0, 10);
export function validDay(value: string | null): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && utcDay(date) === value;
}

function randomSource(key: string) {
  let state = fnvHash("signal-sweep/v1/" + key) || 1;
  return (limit: number) => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) % limit;
  };
}

function distances(start: number, reefs: number[]) {
  const dist = tiles.map(() => -1);
  if (reefs.includes(start)) return dist;
  const frontier = [start];
  dist[start] = 0;
  for (const cell of frontier) {
    for (const next of [cell - 4, cell + 4, cell % 4 > 0 ? cell - 1 : -1, cell % 4 < 3 ? cell + 1 : -1]) {
      if (next < 0 || next > 15 || dist[next] !== -1 || reefs.includes(next)) continue;
      dist[next] = dist[cell] + 1;
      frontier.push(next);
    }
  }
  return dist;
}

function distanceGroups(cells: number[], ranges: number[]) {
  const groups = new Map<number, number[]>();
  for (const cell of cells) {
    const distance = ranges[cell];
    const group = groups.get(distance);
    if (group) group.push(cell);
    else groups.set(distance, [cell]);
  }
  return [...groups.values()];
}

export function chart(key: string) {
  const random = randomSource(key);
  const patterns = [[1, 9], [5, 10], [6, 13], [3, 8], [7, 9], [2, 11], [5, 14]];
  const turns = random(4);
  const flip = random(2);
  const reefs = patterns[random(patterns.length)].map(i => {
    let x = i % 4, y = Math.floor(i / 4);
    if (flip) x = 3 - x;
    for (let t = 0; t < turns; t++) [x, y] = [3 - y, x];
    return x + 4 * y;
  });
  const range = tiles.map(i => distances(i, reefs));
  const water = tiles.filter(i => !reefs.includes(i));
  const openings: {origin: number; candidates: number[]}[] = [];
  for (const origin of water) {
    for (const candidates of distanceGroups(water, range[origin])) {
      if (candidates.length < 3) continue;
      // A separating probe leaves at most two possibilities. One further sweep
      // of either candidate then identifies the beacon even if it misses.
      if (water.some(probe => distanceGroups(candidates, range[probe]).every(group => group.length <= 2))) {
        openings.push({origin, candidates});
      }
    }
  }
  const {origin, candidates} = openings[random(openings.length)];
  return {reefs, range, origin, beacon: candidates[random(candidates.length)]};
}
export type Chart = ReturnType<typeof chart>;
export type Moves = {scans: number[]; call: number | null};
export const fresh = (): Moves => ({scans: [], call: null});
export function outcome(board: Chart, moves: Moves) {
  if (moves.scans.includes(board.beacon) || moves.call === board.beacon) return "found";
  return moves.call === null ? "playing" : "missed";
}
export function possibleTiles(board: Chart, moves: Moves) {
  return tiles.filter(tile => !board.reefs.includes(tile) && [board.origin, ...moves.scans].every(probe =>
    board.range[probe][tile] === board.range[probe][board.beacon]));
}
export function move(board: Chart, moves: Moves, kind: "scan" | "call", tile: number): Moves {
  if (!tiles.includes(tile) || board.reefs.includes(tile) || outcome(board, moves) !== "playing") return moves;
  if (kind === "call") return {...moves, call: tile};
  if (moves.scans.length >= maxScans || tile === board.origin || moves.scans.includes(tile)) return moves;
  return {...moves, scans: [...moves.scans, tile]};
}
export function restore(board: Chart, value: unknown): Moves {
  if (!value || typeof value !== "object" || !("scans" in value) || !Array.isArray(value.scans) ||
      value.scans.length > maxScans || !("call" in value)) return fresh();
  let moves = fresh();
  for (const tile of value.scans) {
    const next = move(board, moves, "scan", tile);
    if (moves === next) return fresh();
    moves = next;
  }
  if (value.call === null) return moves;
  if (typeof value.call !== "number") return fresh();
  const ended = move(board, moves, "call", value.call);
  return ended === moves ? fresh() : ended;
}
