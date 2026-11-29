import catalog from "./champion-catalog.json";
import { queryRows } from "./db";
import type { MatchSummary } from "./pure";

/**
 * Season ranked champion aggregates, folded incrementally from stored
 * snapshots at refresh time. These counts only ever cover games Baron Pit
 * itself has stored for the player — they are NOT the player's complete
 * Riot season record, and every surface that shows them says so.
 */

export const RANKED_QUEUES = [420, 440] as const;

/** Ranked season start boundaries (UTC). A season runs from its start until
 * the next season's start; timestamps before the earliest known boundary
 * map to that earliest season rather than inventing an older one. */
const SEASON_STARTS: readonly (readonly [season: number, startMs: number])[] = [
  [2026, Date.UTC(2026, 0, 8)],
  [2025, Date.UTC(2025, 0, 8)],
];

export function seasonForTimestamp(timestampMs: number): number {
  for (const [season, start] of SEASON_STARTS) {
    if (timestampMs >= start) return season;
  }
  return SEASON_STARTS[SEASON_STARTS.length - 1][0];
}

export function currentSeason(now = Date.now()): number {
  return seasonForTimestamp(now);
}

/** Riot gameCreation is the season clock. Older stored summaries only carry
 * the game end (`playedAt`); subtracting the duration recovers the start,
 * and with neither available the end time is the honest fallback. */
export function gameCreationOf(match: Pick<MatchSummary, "startedAt" | "playedAt" | "durationSec">): number {
  if (typeof match.startedAt === "number" && Number.isFinite(match.startedAt) && match.startedAt > 0) return match.startedAt;
  if (typeof match.playedAt === "number" && Number.isFinite(match.playedAt) && match.playedAt > 0) {
    const durationMs = typeof match.durationSec === "number" && Number.isFinite(match.durationSec) && match.durationSec > 0
      ? match.durationSec * 1000 : 0;
    return match.playedAt - durationMs;
  }
  return 0;
}

type FoldRow = { matchId: string; champion: string; season: number; won: 0 | 1 };

/** The ranked rows of a stored snapshot that are eligible to fold, deduped
 * by match id (a snapshot lists each game once; never trust that blindly). */
export function foldableRankedMatches(matches: readonly MatchSummary[]): FoldRow[] {
  const byId = new Map<string, FoldRow>();
  for (const match of matches) {
    if (!match || typeof match.matchId !== "string" || !match.matchId) continue;
    if (!(RANKED_QUEUES as readonly number[]).includes(match.queueId)) continue;
    if (typeof match.win !== "boolean" || typeof match.champion !== "string" || !match.champion) continue;
    if (byId.has(match.matchId)) continue;
    const created = gameCreationOf(match);
    if (!created) continue;
    byId.set(match.matchId, { matchId: match.matchId, champion: match.champion, season: seasonForTimestamp(created), won: match.win ? 1 : 0 });
  }
  return [...byId.values()];
}

/**
 * Fold stored ranked matches into the season aggregates exactly once per
 * (puuid, match_id). One statement keeps the dedupe ledger and the aggregate
 * increments atomic: concurrent refreshes race on the ledger insert, and
 * only the winner's rows reach the aggregate. Returns how many matches were
 * newly counted.
 */
export async function foldChampionSeason(puuid: string, matches: readonly MatchSummary[]): Promise<number> {
  const rows = foldableRankedMatches(matches);
  if (!rows.length) return 0;
  const result = await queryRows(
    `WITH input AS (
       SELECT unnest($2::text[]) AS match_id, unnest($3::text[]) AS champion,
              unnest($4::int[]) AS season, unnest($5::int[]) AS won
     ),
     fresh AS (
       INSERT INTO wp_player_counted_matches (puuid, match_id)
       SELECT $1, match_id FROM input
       ON CONFLICT DO NOTHING
       RETURNING match_id
     ),
     folded AS (
       INSERT INTO wp_player_champ_season (puuid, season, champion, wins, losses)
       SELECT $1, i.season, i.champion, sum(i.won)::int, (count(*) - sum(i.won))::int
       FROM input i JOIN fresh f ON f.match_id = i.match_id
       GROUP BY i.season, i.champion
       ON CONFLICT (puuid, season, champion) DO UPDATE SET
         wins = wp_player_champ_season.wins + EXCLUDED.wins,
         losses = wp_player_champ_season.losses + EXCLUDED.losses
       RETURNING 1
     )
     SELECT (SELECT count(*)::int AS n FROM fresh) AS counted`,
    [puuid, rows.map(r => r.matchId), rows.map(r => r.champion), rows.map(r => r.season), rows.map(r => r.won)],
  );
  return Number(result[0]?.counted ?? 0);
}

const champKey = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, "");
const championNames = new Map(catalog.list.flatMap(champion => [[champKey(champion.id), champion.name], [champKey(champion.name), champion.name]] as const));

export type ChampionSeasonRow = { champion: string; name: string; wins: number; losses: number; games: number };
export type ChampionSeason = { season: number; rows: ChampionSeasonRow[]; totalGames: number; totalWins: number };

/** The tracked season record for one player and season, most-played first. */
export async function readChampionSeason(puuid: string, season: number): Promise<ChampionSeason> {
  const rows = await queryRows(
    `SELECT champion, wins, losses FROM wp_player_champ_season
     WHERE puuid = $1 AND season = $2 ORDER BY (wins + losses) DESC, champion ASC`,
    [puuid, season],
  );
  const records: ChampionSeasonRow[] = rows.map(row => {
    const wins = Number(row.wins ?? 0), losses = Number(row.losses ?? 0);
    const champion = String(row.champion);
    return { champion, name: championNames.get(champKey(champion)) ?? champion, wins, losses, games: wins + losses };
  });
  return {
    season,
    rows: records,
    totalGames: records.reduce((total, row) => total + row.games, 0),
    totalWins: records.reduce((total, row) => total + row.wins, 0),
  };
}
