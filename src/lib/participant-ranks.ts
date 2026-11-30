import { queryRows } from "./db";
import { leagueTier, type LeagueTier } from "./rank";
import type { MatchParticipantSummary, MatchSummary } from "./pure";

/**
 * Scoreboard ranks for every participant of a stored match, resolved ONLY
 * from stored data — no Riot API calls, no estimates.
 *
 * Match snapshots carry names and tags for the other nine participants,
 * never puuids and never ranks. A participant can therefore show a rank only
 * when they have themselves been looked up before: their wp_players row
 * (current solo-queue rank as of fetched_at) and their wp_rank_history rows
 * (dated daily solo-queue observations) are the candidate evidence. For each
 * match, the candidate closest to the match's played-at time wins — the
 * dated observation nearest the game, not today's rank projected backwards.
 * Participants with no stored observation render no rank at all: absence is
 * shown as absence, never as "Unranked".
 */

export type ParticipantRank = { tier: LeagueTier; division: string | null };

/** Per-match rank lookup: participant key -> rank. The profile owner is
 * filed under OWNER_RANK_KEY because their roster row is identified by the
 * isPlayer marker, not by name matching. */
export type MatchParticipantRanks = Map<string, ParticipantRank>;

export const OWNER_RANK_KEY = "player";

export function participantRankKey(player: MatchParticipantSummary): string | null {
  return player.name && player.tag ? `${player.name.toLowerCase()}#${player.tag.toLowerCase()}` : null;
}

export function rankForParticipant(
  ranks: MatchParticipantRanks | undefined,
  player: MatchParticipantSummary,
): ParticipantRank | null {
  if (!ranks) return null;
  if (player.isPlayer) return ranks.get(OWNER_RANK_KEY) ?? null;
  const key = participantRankKey(player);
  return key ? ranks.get(key) ?? null : null;
}

export type RankCandidate = { tier: LeagueTier; division: string | null; at: number };

/** The candidate observed closest to the match; an exact tie goes to the
 * fresher observation. Empty evidence yields null — no rank is invented. */
export function closestRank(candidates: readonly RankCandidate[], playedAt: number): ParticipantRank | null {
  let best: RankCandidate | null = null;
  for (const candidate of candidates) {
    if (!Number.isFinite(candidate.at)) continue;
    if (!best) { best = candidate; continue; }
    const distance = Math.abs(candidate.at - playedAt);
    const bestDistance = Math.abs(best.at - playedAt);
    if (distance < bestDistance || (distance === bestDistance && candidate.at > best.at)) best = candidate;
  }
  return best ? { tier: best.tier, division: best.division } : null;
}

/** Rank history is fetched only within this window of the match span; the
 * wp_players current-rank candidate is not windowed, so a player whose only
 * evidence is a lookup still resolves. */
const HISTORY_WINDOW_MS = 92 * 24 * 3600_000;

function dayMs(day: string): number {
  return Date.parse(`${day}T00:00:00Z`);
}

function timeMs(value: unknown): number {
  if (value instanceof Date) return value.valueOf();
  return typeof value === "string" ? Date.parse(value) : Number.NaN;
}

/**
 * Load scoreboard ranks for the given matches (only ones with stored team
 * rosters). Two bounded queries: one resolves every identifiable participant
 * (plus the owner, by puuid) to a wp_players row; one fetches those players'
 * solo-queue rank-history observations around the match span.
 */
export async function loadParticipantRanks(
  matches: readonly MatchSummary[],
  platform: string,
  ownerPuuid: string,
): Promise<Map<string, MatchParticipantRanks>> {
  const targets = matches.filter(match => match.teams && match.queueId !== 0);
  const result = new Map<string, MatchParticipantRanks>();
  if (!targets.length) return result;

  const keys = new Set<string>();
  let earliest = Number.POSITIVE_INFINITY;
  let latest = Number.NEGATIVE_INFINITY;
  for (const match of targets) {
    earliest = Math.min(earliest, match.playedAt);
    latest = Math.max(latest, match.playedAt);
    for (const player of [...match.teams!.allies, ...match.teams!.opponents]) {
      if (player.isPlayer) continue;
      const key = participantRankKey(player);
      if (key) keys.add(key);
    }
  }

  const playerRows = await queryRows(
    `SELECT puuid, game_name, tag_line, rank_tier, rank_div, fetched_at FROM wp_players
     WHERE platform = $1 AND ((lower(game_name) || '#' || lower(tag_line)) = ANY($2::text[]) OR puuid = $3)`,
    [platform, [...keys], ownerPuuid],
  );
  const puuidByKey = new Map<string, string>();
  const candidates = new Map<string, RankCandidate[]>();
  const addCandidate = (puuid: string, candidate: RankCandidate) => {
    const list = candidates.get(puuid);
    if (list) list.push(candidate);
    else candidates.set(puuid, [candidate]);
  };
  for (const row of playerRows) {
    const puuid = String(row.puuid);
    puuidByKey.set(`${String(row.game_name).toLowerCase()}#${String(row.tag_line).toLowerCase()}`, puuid);
    if (puuid === ownerPuuid) puuidByKey.set(OWNER_RANK_KEY, puuid);
    const tier = leagueTier(row.rank_tier);
    if (tier) {
      addCandidate(puuid, {
        tier,
        division: typeof row.rank_div === "string" ? row.rank_div : null,
        at: timeMs(row.fetched_at),
      });
    }
  }

  const puuids = [...new Set(puuidByKey.values())];
  if (puuids.length) {
    const from = new Date(earliest - HISTORY_WINDOW_MS).toISOString().slice(0, 10);
    const to = new Date(latest + HISTORY_WINDOW_MS).toISOString().slice(0, 10);
    const historyRows = await queryRows(
      `SELECT puuid, tier, division, observed_day::text AS day FROM wp_rank_history
       WHERE queue = 'RANKED_SOLO_5x5' AND puuid = ANY($1::text[]) AND observed_day BETWEEN $2 AND $3`,
      [puuids, from, to],
    );
    for (const row of historyRows) {
      const tier = leagueTier(row.tier);
      if (!tier) continue;
      addCandidate(String(row.puuid), {
        tier,
        division: typeof row.division === "string" ? row.division : null,
        at: dayMs(String(row.day)),
      });
    }
  }

  for (const match of targets) {
    const perMatch = new Map<string, ParticipantRank>();
    const assign = (key: string | null, puuid: string | undefined) => {
      if (!key || !puuid) return;
      const rank = closestRank(candidates.get(puuid) ?? [], match.playedAt);
      if (rank) perMatch.set(key, rank);
    };
    for (const player of [...match.teams!.allies, ...match.teams!.opponents]) {
      if (player.isPlayer) assign(OWNER_RANK_KEY, ownerPuuid);
      else {
        const key = participantRankKey(player);
        assign(key, key ? puuidByKey.get(key) : undefined);
      }
    }
    if (perMatch.size) result.set(match.matchId, perMatch);
  }
  return result;
}
