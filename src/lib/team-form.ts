import { queryRows } from "./db";
import { isEarlySurrender } from "./match-performance";
import { isPublicMatchQueue } from "./public-match-queues";
import { readStoredMatches } from "./riot-match";
import type { MatchParticipantSummary, MatchSummary } from "./pure";

/**
 * Team form for an expanded scoreboard: each participant's win rate over
 * their own last 10 stored public games, averaged per team. Stored
 * snapshots ONLY — participants are matched to wp_players rows by Riot ID
 * (the stored match JSON carries names and tags, never puuids, for anyone
 * but the profile owner, who is matched by their isPlayer marker). No Riot
 * API calls, no estimates: a team's figure appears only when at least
 * MIN_COVERAGE of its 5 players have stored games, and the coverage is
 * always printed next to the figure.
 */

export const TEAM_FORM_WINDOW = 10;
export const TEAM_FORM_MIN_COVERAGE = 3;

/** Win rate (0–100) over the last 10 counted stored public games, or null
 * when the player has no counted stored games at all. */
export function lastTenWinRate(matches: readonly MatchSummary[]): number | null {
  const counted = matches
    .filter(match => match && typeof match.win === "boolean" && isPublicMatchQueue(match.queueId) && !isEarlySurrender(match))
    .slice(0, TEAM_FORM_WINDOW);
  if (!counted.length) return null;
  return counted.filter(match => match.win).length * 100 / counted.length;
}

export type TeamFormFigure = { avgWinRate: number; covered: number; of: number };

/** Average the known rates; below the coverage floor the figure is omitted
 * entirely rather than estimated from too little evidence. */
export function teamFormFigure(rates: readonly (number | null)[], of: number): TeamFormFigure | null {
  const known = rates.filter((rate): rate is number => rate !== null);
  if (known.length < TEAM_FORM_MIN_COVERAGE) return null;
  return {
    avgWinRate: Math.round(known.reduce((total, rate) => total + rate, 0) / known.length),
    covered: known.length,
    of,
  };
}

export type MatchTeamForms = { allies?: TeamFormFigure; opponents?: TeamFormFigure };

function participantKey(player: MatchParticipantSummary): string | null {
  return player.name && player.tag ? `${player.name.toLowerCase()}#${player.tag.toLowerCase()}` : null;
}

/**
 * Load team-form figures for the given matches (only ones with stored team
 * rosters). One bounded query fetches every identifiable participant's
 * stored snapshot; the owner's rate comes from the page's own sample.
 */
export async function loadTeamForms(
  matches: readonly MatchSummary[],
  platform: string,
  ownerMatches: readonly MatchSummary[],
): Promise<Map<string, MatchTeamForms>> {
  const targets = matches.filter(match => match.teams && match.queueId !== 0);
  const forms = new Map<string, MatchTeamForms>();
  if (!targets.length) return forms;
  const ownerRate = lastTenWinRate(ownerMatches);
  const keys = new Set<string>();
  for (const match of targets) {
    for (const player of [...match.teams!.allies, ...match.teams!.opponents]) {
      if (player.isPlayer) continue;
      const key = participantKey(player);
      if (key) keys.add(key);
    }
  }
  const rates = new Map<string, number | null>();
  if (keys.size) {
    const rows = await queryRows(
      `SELECT game_name, tag_line, snapshot FROM wp_players
       WHERE platform = $1 AND (lower(game_name) || '#' || lower(tag_line)) = ANY($2::text[])`,
      [platform, [...keys]],
    );
    for (const row of rows) {
      const key = `${String(row.game_name).toLowerCase()}#${String(row.tag_line).toLowerCase()}`;
      const stored = row.snapshot as { matches?: unknown } | null;
      rates.set(key, lastTenWinRate(readStoredMatches(stored?.matches, TEAM_FORM_WINDOW * 3)));
    }
  }
  const rateOf = (player: MatchParticipantSummary): number | null => {
    if (player.isPlayer) return ownerRate;
    const key = participantKey(player);
    return key ? rates.get(key) ?? null : null;
  };
  for (const match of targets) {
    const allies = teamFormFigure(match.teams!.allies.map(rateOf), match.teams!.allies.length);
    const opponents = teamFormFigure(match.teams!.opponents.map(rateOf), match.teams!.opponents.length);
    if (allies || opponents) {
      forms.set(match.matchId, {
        ...(allies ? { allies } : {}),
        ...(opponents ? { opponents } : {}),
      });
    }
  }
  return forms;
}
