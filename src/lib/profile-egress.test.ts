import { afterAll, beforeAll, expect, it, vi } from "vitest";
vi.mock("@neondatabase/serverless", async () => ({ neon: (await import("../../test/postgres")).neonForTests }));
import { postgres } from "../../test/postgres";
import { q } from "./db";
import { getCachedPlayer, getCachedPlayerByRiotId } from "./riot";
import { performancePool } from "./performance-pool";
import { championRoomPulse, trendingChampions } from "./player-insights";

/**
 * Per-view database egress battery (transfer-diet measurement harness).
 *
 * Seeds one fully-stored profile (20 recent + 80 older matches, full team
 * rosters) plus a 59-player corpus, then measures the JSON byte size of
 * every database row the anonymous profile view reads through the same
 * exported functions the page itself calls. Neon meters exactly this
 * direction (rows out of the database), so the totals are the per-view
 * egress the diet is judged on. Numbers are printed with an EGRESS prefix
 * so CI logs carry them; assertions stay sanity-only.
 */

const HERO_PUUID = "egress-hero-puuid";
const HERO_CHAMPION = "Thresh";
const CHAMPS = ["Ahri", "Jinx", "LeeSin", "Thresh", "Yasuo", "Lux", "Ezreal", "KaiSa", "Viego", "Sylas"];
const NOW = Date.parse("2026-12-05T12:00:00.000Z");

function participant(champion: string, name: string, tag: string, isPlayer: boolean, rating: number) {
  return { champion, name, tag, isPlayer, performanceRating: rating, ratingBadge: "B",
    damage: 15000 + Math.round(rating * 100), damageTaken: 18000, damageShare: 0.2 };
}

function match(id: number, owner: string, champion: string) {
  const playedAt = NOW - id * 3_600_000;
  const allies = [0, 1, 2, 3, 4].map(i => participant(CHAMPS[(id + i) % CHAMPS.length],
    i === 0 ? owner : `Ally Name ${id}-${i}`, "NA1", i === 0, 6.5));
  const opponents = [0, 1, 2, 3, 4].map(i => participant(CHAMPS[(id + i + 5) % CHAMPS.length],
    `Opponent Name ${id}-${i}`, "NA1", false, 5.5));
  return {
    matchId: `NA1_${5_000_000_000 + id}`, champion, win: id % 2 === 0, kills: 5, deaths: 3, assists: 9,
    cs: 210, durationSec: 1800, queueId: 420, role: "UTILITY", playedAt, startedAt: playedAt - 1_800_000,
    gamePatch: "15.23", opponentChampion: CHAMPS[(id + 3) % CHAMPS.length],
    items: [3157, 3111, 2065, 3011, 6620, 3364], gold: 12345, damage: 18234, damageTaken: 20110,
    teamDamageShare: 0.21, damageVersion: 1, teamGold: 61234, teamBaronKills: 1,
    teammates: allies.slice(1).map(p => ({ champion: p.champion, name: p.name, tag: p.tag })),
    championLevel: 16, spellIds: [4, 14], runes: { keystone: 8465, primaryStyle: 8300, secondaryStyle: 8400 },
    teamKills: 28, killParticipation: 0.5, performanceRating: 6.8, ratingBadge: "A", detailsVersion: 3, vision: 42,
    teams: { allies, opponents },
  };
}

function snapshot(owner: string, champion: string, withOlder: boolean) {
  const matches = Array.from({ length: 20 }, (_, i) => match(i + 1, owner, champion));
  return {
    matches,
    ...(withOlder ? { olderMatches: Array.from({ length: 80 }, (_, i) => match(21 + i, owner, champion)) } : {}),
    rankedEntries: [
      { queueType: "RANKED_SOLO_5x5", tier: "SILVER", rank: "I", leaguePoints: 75, wins: 60, losses: 55 },
      { queueType: "RANKED_FLEX_SR", tier: "GOLD", rank: "IV", leaguePoints: 12, wins: 20, losses: 19 },
    ],
    rankObservedAt: new Date(NOW).toISOString(), matchObservedAt: NOW, historyComplete: withOlder,
    coverageFrom: NOW - 100 * 3_600_000, coverageThrough: NOW - 3_600_000,
    championMastery: { champions: [{ championId: 412, level: 7, points: 250000 }], fetchedAt: new Date(NOW).toISOString() },
    champPool: CHAMPS.map((champion, i) => ({ champion, games: 10 - (i % 5), wins: 5 })),
  };
}

type PgQuery = (text: string, params?: unknown[]) => Promise<{ rows: unknown[] }>;
const pg = postgres as unknown as { query: PgQuery };
const rawQuery = pg.query.bind(postgres);
let counting = false;
let bytesRead = 0;
pg.query = async (text, params) => {
  const result = await rawQuery(text, params);
  if (counting) bytesRead += Buffer.byteLength(JSON.stringify(result.rows));
  return result;
};

async function measured<T>(label: string, run: () => Promise<T>): Promise<{ value: T; bytes: number }> {
  bytesRead = 0;
  counting = true;
  try {
    const value = await run();
    return { value, bytes: bytesRead };
  } finally {
    counting = false;
  }
}

beforeAll(async () => {
  vi.stubEnv("DATABASE_URL", "postgresql://egress.invalid/db");
  vi.stubEnv("VERCEL_ENV", "development");
  await q`SELECT 1`; // schema init, outside every measurement
  const hero = snapshot("Egress Hero", HERO_CHAMPION, true);
  await q`INSERT INTO wp_players (puuid, platform, game_name, tag_line, summoner_level, profile_icon,
      rank_tier, rank_div, rank_lp, rank_wins, rank_losses, snapshot, fetched_at)
    VALUES (${HERO_PUUID}, 'na1', 'Egress Hero', 'NA1', 651, 29, 'SILVER', 'I', 75, 60, 55,
      ${JSON.stringify(hero)}::jsonb, ${new Date(NOW).toISOString()})`;
  for (let i = 0; i < 59; i++) {
    const name = `Pool Player ${i}`;
    await q`INSERT INTO wp_players (puuid, platform, game_name, tag_line, summoner_level, profile_icon,
        rank_tier, rank_div, rank_lp, rank_wins, rank_losses, snapshot, fetched_at)
      VALUES (${`egress-pool-${i}`}, 'na1', ${name}, 'NA1', 300, 7, 'GOLD', 'II', 40, 30, 28,
        ${JSON.stringify(snapshot(name, CHAMPS[i % CHAMPS.length], false))}::jsonb,
        ${new Date(NOW - (i + 1) * 60_000).toISOString()})`;
  }
}, 300_000);

afterAll(async () => {
  vi.unstubAllEnvs();
  await postgres.close();
});

it("reports the database bytes one anonymous profile view reads", async () => {
  const [stored] = await q`SELECT octet_length(snapshot::text)::int AS bytes FROM wp_players WHERE puuid = ${HERO_PUUID}`;
  const serve = await measured("serve", () => getCachedPlayerByRiotId("na1", "Egress Hero", "NA1"));
  const full = await measured("full", () => getCachedPlayer(HERO_PUUID, { profile: true }));
  const pool = await measured("pool", () => performancePool(null));
  const trends = await measured("trends", () => trendingChampions(null));
  const pulse = await measured("pulse", () => championRoomPulse(HERO_CHAMPION, null));
  const total = serve.bytes + full.bytes + pool.bytes + trends.bytes + pulse.bytes;
  console.log(`EGRESS storedSnapshotBytes=${stored.bytes}`);
  console.log(`EGRESS serve=${serve.bytes} full=${full.bytes} pool=${pool.bytes} trends=${trends.bytes} pulse=${pulse.bytes}`);
  console.log(`EGRESS total=${total}`);
  expect(serve.value?.puuid).toBe(HERO_PUUID);
  expect(full.value?.puuid).toBe(HERO_PUUID);
  expect(pool.value.length).toBeGreaterThan(0);
  expect(trends.value.length).toBeGreaterThan(0);
  expect(total).toBeGreaterThan(0);
}, 300_000);
