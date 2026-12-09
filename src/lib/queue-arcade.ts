import { utcDay, validDay } from "./signal-sweep";

export const queueGames = {
  "signal-sweep": {name: "Signal Sweep", intro: "Find the hidden harbor beacon before your duo does."},
  "channel-run": {name: "Channel Run", intro: "Read the next gate and steer your boat through the opening."},
  "cargo-clues": {name: "Cargo Clues", intro: "Identify the mystery cargo before the final clue."},
  "harbor-guess": {name: "Harbor Guess", intro: "Find where a small piece of coastline fits on the chart."},
  "crew-sort": {name: "Crew Sort", intro: "Sort nine cargo pieces into the three crews that need them."},
  "harbor-call": {name: "Harbor Call", intro: "Predict the outcome with your duo before the reveal."},
} as const;
export type QueueGame = keyof typeof queueGames;
export const gameIds = Object.keys(queueGames) as QueueGame[];
export const isQueueGame = (value: unknown): value is QueueGame =>
  typeof value === "string" && Object.prototype.hasOwnProperty.call(queueGames, value);

export function queueSeed(day: unknown, practice: unknown, today = new Date()) {
  if (typeof practice === "string" && /^[a-f0-9]{8}$/.test(practice)) return "practice-" + practice;
  return typeof day === "string" && validDay(day) ? day : utcDay(today);
}

export function queueHref(game: QueueGame, seed?: string, shared = false) {
  const params = new URLSearchParams({game});
  if (seed?.startsWith("practice-")) params.set("practice", seed.slice(9));
  else if (seed) params.set("day", seed);
  if (shared) params.set("via", "duo-share");
  return "/lfg?" + params;
}

// Fixed-size, browser-only store. An invalid entry affects only its own round.
export function readMoves(data: string | null, key: string, valid: (moves: number[]) => boolean): number[] {
  const moves: unknown = roundEntries(data)[key];
  if (!Array.isArray(moves) || moves.length > 256 || !moves.every(Number.isSafeInteger) || !valid(moves)) return [];
  return moves;
}
function roundEntries(data: string | null): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(data ?? "{}");
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed as Record<string, unknown>;
  } catch { /* Recover from incomplete or obsolete local storage. */ }
  return {};
}
export function storeMoves(data: string | null, key: string, moves: number[]) {
  const recent = Object.entries(roundEntries(data)).filter(([k]) => k !== key).slice(-23);
  return JSON.stringify(Object.fromEntries([...recent, [key, moves]]));
}
