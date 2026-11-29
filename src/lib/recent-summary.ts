import catalog from "./champion-catalog.json";
import { isEarlySurrender } from "./match-performance";
import { MATCH_ROLE_ORDER, matchRoleLabel } from "./match-history";
import type { MatchSummary } from "./pure";

/**
 * "Recent summary" panel math: the player's last 10 stored public games,
 * remakes and early surrenders excluded (the same counting rule as every
 * other record on the page). The panel is deliberately NOT tied to the
 * history filters — its label always reads "last N games" of the full
 * stored sample, with N the real count when fewer than 10 are stored.
 */

export const RECENT_SUMMARY_LIMIT = 10;

export type RecentSummarySplit = {
  games: number;
  wins: number;
  losses: number;
  winRate: number;
  kda: number;
};

export type RecentSummary = {
  games: number;
  wins: number;
  losses: number;
  winRate: number;
  avgKills: number;
  avgDeaths: number;
  avgAssists: number;
  kda: number;
  roles: (RecentSummarySplit & { role: string; label: string })[];
  champions: (RecentSummarySplit & { champion: string; name: string })[];
};

const champKey = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, "");
const championNames = new Map(catalog.list.flatMap(champion => [[champKey(champion.id), champion.name], [champKey(champion.name), champion.name]] as const));

function split(matches: readonly MatchSummary[]): RecentSummarySplit {
  const wins = matches.filter(match => match.win).length;
  const kills = matches.reduce((total, match) => total + match.kills, 0);
  const deaths = matches.reduce((total, match) => total + match.deaths, 0);
  const assists = matches.reduce((total, match) => total + match.assists, 0);
  return {
    games: matches.length,
    wins,
    losses: matches.length - wins,
    winRate: matches.length ? Math.round(100 * wins / matches.length) : 0,
    kda: (kills + assists) / Math.max(1, deaths),
  };
}

export function buildRecentSummary(matches: readonly MatchSummary[]): RecentSummary | null {
  const sample = matches
    .filter(match => match && typeof match.win === "boolean" && !isEarlySurrender(match))
    .slice(0, RECENT_SUMMARY_LIMIT);
  if (!sample.length) return null;
  const base = split(sample);
  const kills = sample.reduce((total, match) => total + match.kills, 0);
  const deaths = sample.reduce((total, match) => total + match.deaths, 0);
  const assists = sample.reduce((total, match) => total + match.assists, 0);

  const byRole = new Map<string, MatchSummary[]>();
  for (const match of sample) {
    if (!(MATCH_ROLE_ORDER as readonly string[]).includes(match.role)) continue;
    const list = byRole.get(match.role) ?? [];
    list.push(match);
    byRole.set(match.role, list);
  }
  const roles = [...byRole.entries()]
    .map(([role, games]) => ({ role, label: matchRoleLabel(role), ...split(games) }))
    .sort((a, b) => b.games - a.games || MATCH_ROLE_ORDER.indexOf(a.role as typeof MATCH_ROLE_ORDER[number]) - MATCH_ROLE_ORDER.indexOf(b.role as typeof MATCH_ROLE_ORDER[number]));

  const byChampion = new Map<string, MatchSummary[]>();
  for (const match of sample) {
    if (typeof match.champion !== "string" || !match.champion) continue;
    const list = byChampion.get(match.champion) ?? [];
    list.push(match);
    byChampion.set(match.champion, list);
  }
  const champions = [...byChampion.entries()]
    .map(([champion, games]) => ({ champion, name: championNames.get(champKey(champion)) ?? champion, ...split(games) }))
    .sort((a, b) => b.games - a.games || a.name.localeCompare(b.name));

  return {
    ...base,
    avgKills: kills / sample.length,
    avgDeaths: deaths / sample.length,
    avgAssists: assists / sample.length,
    roles,
    champions,
  };
}
