import { isEarlySurrender } from "./match-performance";
import type { MatchSummary } from "./pure";

/** The newest completed ranked game in a stored snapshot (newest first).
 * Remakes and early surrenders are not completed games, so they never become
 * the review target. */
export function latestRankedMatch(matches: readonly MatchSummary[]): MatchSummary | null {
  return matches.find(match =>
    (match.queueId === 420 || match.queueId === 440) && !isEarlySurrender(match)) ?? null;
}
