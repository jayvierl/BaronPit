import catalog from "./champion-catalog.json";
import { MATCH_ROLE_ORDER, matchRoleLabel } from "./match-history";
import { isEarlySurrender } from "./match-performance";
import { gameScalars } from "./performance-index";
import { isPublicMatchQueue } from "./public-match-queues";
import type { MatchSummary } from "./pure";

const MIN_GAMES = 5;
const MAX_GAMES = 20;
const championNames = new Map(catalog.list.map(c => [c.id, c.name]));

export interface PlayerStrength {
  key: string;
  label: string;
  evidence: string;
}

type Candidate = PlayerStrength & { count: number; measured: number };

/** Input is Riot's newest-first stored match history. Measure repeated achievements
 * on Summoner's Rift; ARAM's vision, farming and economy aren't comparable. */
export function buildPlayerStrengths(matches: readonly MatchSummary[]) {
  const seen = new Set<string>();
  const sample: MatchSummary[] = [];
  for (const game of matches) {
    if (!game || typeof game.matchId !== "string" || !game.matchId || seen.has(game.matchId) || !isPublicMatchQueue(game.queueId) || game.queueId === 450 ||
        typeof game.win !== "boolean" || !Number.isSafeInteger(game.durationSec) || game.durationSec < 900 ||
        game.durationSec > 86400 || isEarlySurrender(game)) continue;
    sample.push(game);
    seen.add(game.matchId);
    if (sample.length === MAX_GAMES) break;
  }

  const games = sample.length;
  const candidates: Candidate[] = [];
  if (games < MIN_GAMES) return { games, strengths: [] as PlayerStrength[] };

  const scalars = sample.map(gameScalars);
  function repeated(key: string, label: string, description: string, values: (number | null)[], threshold: number) {
    const measured = values.filter((value): value is number => value !== null);
    const count = measured.filter(value => value >= threshold).length;
    if (measured.length < Math.max(MIN_GAMES, games / 2) || count < 3 || count < measured.length / 2) return;
    const scope = measured.length === games ? "games" : "measured games";
    candidates.push({ key, label, evidence: `${description} in ${count}/${measured.length} ${scope}`, count, measured: measured.length });
  }

  repeated("participation", "Kill participation", "60%+ participation", scalars.map(game => game.killParticipation), 0.6);
  repeated("vision", "Map vision", "1+ vision score/min", scalars.map(game => game.visionPerMin), 1);
  repeated("farming", "Farming", "7+ CS/min", scalars.map(game => game.csPerMin), 7);
  repeated("kda", "Takedown efficiency", "3+ KDA", scalars.map(game => game.kda), 3);
  repeated("damage", "Champion damage", "25%+ of team damage", sample.map(game =>
    game.damageVersion === 1 && typeof game.teamDamageShare === "number" && game.teamDamageShare >= 0 &&
    game.teamDamageShare <= 1 ? game.teamDamageShare : null), 0.25);

  const byChampion = new Map<string, { games: number; wins: number }>();
  for (const game of sample) {
    if (!championNames.has(game.champion)) continue;
    const record = byChampion.get(game.champion) ?? { games: 0, wins: 0 };
    record.games++;
    if (game.win) record.wins++;
    byChampion.set(game.champion, record);
  }
  const bestChampion = [...byChampion].filter(([, r]) => r.games >= MIN_GAMES && r.wins / r.games >= 0.6)
    .sort((a, b) => b[1].wins - a[1].wins || a[1].games - b[1].games)[0];
  if (bestChampion) {
    const [id, record] = bestChampion;
    candidates.push({ key: "champion", label: `Winning on ${championNames.get(id)}`, evidence: `${record.wins} wins in ${record.games} games`,
      count: record.wins, measured: record.games });
  }

  const winningRoles = MATCH_ROLE_ORDER.flatMap(role => {
    const played = sample.filter(game => game.role === role);
    const wins = played.filter(game => game.win).length;
    return played.length >= 3 && wins > played.length / 2 ? [{ role, wins, games: played.length }] : [];
  });
  if (winningRoles.length >= 2) {
    candidates.push({ key: "roles", label: "Role flexibility",
      evidence: winningRoles.map(r => `${matchRoleLabel(r.role)} ${r.wins}W–${r.games - r.wins}L`).join(" · "),
      count: winningRoles.reduce((sum, r) => sum + r.wins, 0), measured: winningRoles.reduce((sum, r) => sum + r.games, 0) });
  }

  // Prefer repeatability in this player's own games; no population percentile.
  candidates.sort((a, b) => b.count - a.count || b.count / b.measured - a.count / a.measured);
  return { games, strengths: candidates.slice(0, 5).map(({ key, label, evidence }) => ({ key, label, evidence })) };
}
