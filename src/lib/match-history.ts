import { PROFILE_MATCH_LIMIT } from "./match-window";
import { isEarlySurrender } from "./match-performance";
import type { MatchSummary } from "./pure";

export const MATCH_DETAIL_LIMIT = 3;

export function matchSectionId(matchId: string): string | undefined {
  return /^[A-Za-z0-9_-]{1,80}$/.test(matchId) ? `match-${matchId}` : undefined;
}

const queueNames: Record<number, string> = {
  0: "Custom", 400: "Normal Draft", 420: "Ranked Solo/Duo", 430: "Blind Pick",
  440: "Ranked Flex", 450: "ARAM", 480: "Swiftplay", 490: "Quickplay", 700: "Clash",
};
function queueKey(queueId: number): string {
  return Number.isSafeInteger(queueId) && queueId >= 0 ? String(queueId) : "unknown";
}
export function matchQueueName(key: string): string {
  if (key === "ranked") return "Ranked (Solo/Duo and Flex)";
  return key === "unknown" ? "Queue unavailable" : queueNames[Number(key)] ?? `Queue ${key}`;
}

/** Raw Riot positions in display order; a role filter is only offered for
 * positions actually present in the sample, so it never guesses. */
export const MATCH_ROLE_ORDER = ["TOP", "JUNGLE", "MIDDLE", "BOTTOM", "UTILITY"] as const;
export type MatchRole = (typeof MATCH_ROLE_ORDER)[number];
const roleLabels: Record<MatchRole, string> = {
  TOP: "Top", JUNGLE: "Jungle", MIDDLE: "Mid", BOTTOM: "Bot", UTILITY: "Support",
};
export function matchRoleLabel(role: string): string {
  return (roleLabels as Record<string, string>)[role] ?? role;
}
function isMatchRole(value: string): value is MatchRole {
  return (MATCH_ROLE_ORDER as readonly string[]).includes(value);
}

/** Newest patch first, compared segment by segment ("16.23" above "16.9"). */
function comparePatch(a: string, b: string): number {
  const left = a.split(".").map(Number), right = b.split(".").map(Number);
  for (let i = 0; i < Math.max(left.length, right.length); i++) {
    const diff = (left[i] ?? 0) - (right[i] ?? 0);
    if (diff) return diff;
  }
  return 0;
}

export type MatchResultFilter = "" | "win" | "loss";

/** Every count and option comes from the same bounded match sample, newest first. */
export function recentMatchHistory(matches: MatchSummary[], rawQueue?: string, rawChampion?: string, rawRole?: string,
  rawPatch?: string, rawResult?: string) {
  const sample = matches.slice(0, PROFILE_MATCH_LIMIT);
  const queues = [...new Set(sample.map(m => queueKey(m.queueId)))].sort((a,b) => matchQueueName(a).localeCompare(matchQueueName(b)));
  const champions = [...new Set(sample.map(m => m.champion))].sort((a,b) => a.localeCompare(b));
  const roles = MATCH_ROLE_ORDER.filter(role => sample.some(m => m.role === role));
  // Only patches actually present in the sample are offered; games stored
  // before patch capture have no gamePatch and can never match one.
  const patches = [...new Set(sample.flatMap(m => m.gamePatch ? [m.gamePatch] : []))].sort((a, b) => comparePatch(b, a));
  const queue = typeof rawQueue === "string" && /^(?:[0-9]{1,6}|unknown|ranked)$/.test(rawQueue) ? rawQueue : "";
  const requested = typeof rawChampion === "string" ? rawChampion.trim().slice(0,64) : "";
  const champion = champions.find(name => name.toLowerCase() === requested.toLowerCase())
    ?? (/^[a-z0-9]{1,40}$/i.test(requested) ? requested : "");
  const role = typeof rawRole === "string" && isMatchRole(rawRole) ? rawRole : "";
  const requestedPatch = typeof rawPatch === "string" ? rawPatch.trim().slice(0, 16) : "";
  const patch = patches.find(name => name === requestedPatch)
    ?? (/^\d{1,2}\.\d{1,2}$/.test(requestedPatch) ? requestedPatch : "");
  const result: MatchResultFilter = rawResult === "win" || rawResult === "loss" ? rawResult : "";
  const baseFiltered = sample.filter(match => {
    const inQueue = queue === "ranked" ? match.queueId === 420 || match.queueId === 440 : !queue || queueKey(match.queueId) === queue;
    return inQueue && (!champion || match.champion === champion) && (!role || match.role === role)
      && (!result || match.win === (result === "win"));
  });
  // Games without a recorded patch drop out under a patch filter; the count
  // is reported so the result line can say they were excluded, not absent.
  const missingPatch = patch ? baseFiltered.filter(match => !match.gamePatch).length : 0;
  const filtered = patch ? baseFiltered.filter(match => match.gamePatch === patch) : baseFiltered;
  // Remakes and early surrenders stay in the history list (their rows explain
  // why they are unrated) but never count toward the record or win rate.
  const counted = filtered.filter(match => !isEarlySurrender(match));
  const wins = counted.filter(m => m.win).length;
  return {queues, champions, roles, patches, queue, champion, role, patch, result, missingPatch, sampleSize: sample.length, matches: filtered,
    wins, losses: counted.length - wins, excluded: filtered.length - counted.length,
    winRate: counted.length ? Math.round(100 * wins / counted.length) : null};
}
