import catalog from "./champion-catalog.json";
import { isEarlySurrender, validRating } from "./match-performance";
import type { MatchSummary } from "./pure";

const MAX_MATCHES = 100;
const RECENT_MATCHES = 20;
const WEEK_MS = 7 * 86_400_000;
const roleNames = new Map([
  ["TOP", "Top"], ["JUNGLE", "Jungle"], ["MIDDLE", "Mid"], ["BOTTOM", "Bot"], ["UTILITY", "Support"],
]);
const classes = new Set(["Assassin", "Fighter", "Mage", "Marksman", "Support", "Tank"]);
const weekdayNames = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const champKey = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, "");
const championsByName = new Map(catalog.list.flatMap(champion => [[champKey(champion.id), champion], [champKey(champion.name), champion]] as const));

export type GameRecord = { games: number; wins: number; losses: number };
type Share = { name: string; count: number };
export type Metric = { value: number | null; count: number };
type Performance = {
  games: number;
  winRate: Metric;
  kda: Metric;
  killParticipation: Metric;
  gameLength: Metric;
};

function gameRecord(wins: number, games: number): GameRecord {
  return { games, wins, losses: games - wins };
}

function average(values: readonly number[]): Metric {
  return { value: values.length ? values.reduce((total, value) => total + value, 0) / values.length : null, count: values.length };
}

function measuredCount(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function performance(matches: readonly MatchSummary[]): Performance {
  let kills = 0, assists = 0, deaths = 0, kdaGames = 0;
  const participation: number[] = [];
  const duration: number[] = [];
  for (const game of matches) {
    if (measuredCount(game.kills) && measuredCount(game.deaths) && measuredCount(game.assists)) {
      kills += game.kills;
      assists += game.assists;
      deaths += game.deaths;
      kdaGames++;
    }
    if (typeof game.killParticipation === "number" && game.killParticipation >= 0 && game.killParticipation <= 1) {
      participation.push(game.killParticipation * 100);
    }
    if (measuredCount(game.durationSec) && game.durationSec > 0) duration.push(game.durationSec);
  }
  const wins = matches.filter(game => game.win).length;
  return {
    games: matches.length,
    winRate: { value: matches.length ? wins * 100 / matches.length : null, count: matches.length },
    kda: { value: deaths > 0 ? (kills + assists) / deaths : null, count: kdaGames },
    killParticipation: average(participation), gameLength: average(duration),
  };
}

function championRecord(id: string, name: string, matches: readonly MatchSummary[]) {
  const validCS = matches.filter(match => measuredCount(match.cs) && measuredCount(match.durationSec) && match.durationSec > 0);
  const minions = validCS.reduce((total, match) => total + match.cs, 0);
  const minutes = validCS.reduce((total, match) => total + match.durationSec / 60, 0);
  const ratings = matches.flatMap(match => validRating(match.performanceRating) ? [match.performanceRating] : []);
  const shares = matches.flatMap(match => typeof match.teamDamageShare === "number" && Number.isFinite(match.teamDamageShare) &&
    match.teamDamageShare >= 0 && match.teamDamageShare <= 1 ? [match.teamDamageShare] : []);
  return { id, name, ...gameRecord(matches.filter(match => match.win).length, matches.length),
    kda: performance(matches).kda, csPerMinute: { value: minutes ? minions / minutes : null, count: validCS.length },
    rating: { value: ratings.length ? ratings.reduce((total, rating) => total + rating, 0) / ratings.length : null, count: ratings.length },
    // Newest-first input: keep the last 20 rated games, displayed oldest to newest.
    ratingSeries: ratings.slice(0, 20).reverse(),
    damageShare: { value: shares.length ? shares.reduce((total, share) => total + share, 0) / shares.length : null, count: shares.length } };
}

export type FormSide = {
  games: number;
  winRate: Metric;
  kda: Metric;
  csPerMinute: Metric;
  rating: Metric;
};

function formSide(matches: readonly MatchSummary[]): FormSide {
  const validCS = matches.filter(match => measuredCount(match.cs) && measuredCount(match.durationSec) && match.durationSec > 0);
  const minutes = validCS.reduce((total, match) => total + match.durationSec / 60, 0);
  const ratings = matches.flatMap(match => validRating(match.performanceRating) ? [match.performanceRating] : []);
  const base = performance(matches);
  return {
    games: matches.length, winRate: base.winRate, kda: base.kda,
    csPerMinute: { value: minutes ? validCS.reduce((total, match) => total + match.cs, 0) / minutes : null, count: validCS.length },
    rating: { value: ratings.length ? ratings.reduce((total, rating) => total + rating, 0) / ratings.length : null, count: ratings.length },
  };
}

/** Recent form vs the previous block of the same size, remakes excluded.
 * With 40+ counted games this is last 20 vs previous 20; below that it splits
 * what is available into two halves so both sides stay comparable. */
export function formComparison(matches: readonly MatchSummary[]) {
  const counted = matches.filter(match => !isEarlySurrender(match));
  const half = counted.length >= 40 ? 20 : Math.ceil(counted.length / 2);
  const latest = formSide(counted.slice(0, half));
  const earlier = formSide(counted.slice(half, half * 2));
  return { latest, earlier };
}

export type FormComparison = ReturnType<typeof formComparison>;

function sortedShares(counts: Map<string, number>): Share[] {
  return [...counts].map(([name, count]) => ({ name, count })).sort((a,b) => b.count - a.count || a.name.localeCompare(b.name));
}

function addShare(counts: Map<string, number>, name: string, amount: number) {
  counts.set(name, (counts.get(name) ?? 0) + amount);
}

export type ActivityBin = GameRecord & { kda: Metric; rating: Metric };

/** Per-bin performance beside the W/L record: aggregate KDA over the games
 * that carry a scoreline, and the average match rating over rated games.
 * Unmeasured stays null — never a zero dressed up as a measurement. */
function binPerformance(binMatches: readonly MatchSummary[]): { kda: Metric; rating: Metric } {
  const ratings = binMatches.flatMap(match => validRating(match.performanceRating) ? [match.performanceRating] : []);
  return { kda: performance(binMatches).kda, rating: average(ratings) };
}

function activityCounts(matches: readonly MatchSummary[], now: number) {
  const dayMatches: MatchSummary[][] = weekdayNames.map(() => []);
  const hourMatches: MatchSummary[][] = Array.from({ length: 24 }, () => []);
  let knownTimes = 0;
  for (const match of matches) {
    if (!timeKnown(match.playedAt, now)) continue;
    const date = new Date(match.playedAt);
    knownTimes++;
    dayMatches[(date.getUTCDay() + 6) % 7].push(match);
    hourMatches[date.getUTCHours()].push(match);
  }
  const toBin = (binMatches: MatchSummary[]) => ({
    ...gameRecord(binMatches.filter(match => match.win).length, binMatches.length),
    ...binPerformance(binMatches),
  });
  const days = weekdayNames.map((name, index) => ({ name, ...toBin(dayMatches[index]) }));
  const hours = hourMatches.map((binMatches, hour) => ({ hour, ...toBin(binMatches) }));
  return { days, hours, knownTimes };
}

const SESSION_GAP_MS = 4 * 60 * 60 * 1000;

export type SessionBucketKey = "first" | "early" | "deep";
export type SessionBucket = ActivityBin & { key: SessionBucketKey; label: string };
export type SessionPositions = { buckets: SessionBucket[]; sessions: number; timedGames: number };

/** Where each game sat inside its sitting: game 1, games 2–3, or game 4+ of
 * a session. Sessions split when more than four hours pass between one
 * game's end and the next game's start. Start is Riot's startedAt when the
 * snapshot carries it, else the end time minus the game length; games with
 * neither a usable start nor end are left out and reported via timedGames. */
export function sessionPositions(matches: readonly MatchSummary[], now = Date.now()): SessionPositions {
  const timed: { start: number; end: number; match: MatchSummary }[] = [];
  for (const match of matches) {
    const durationMs = measuredCount(match.durationSec) && match.durationSec > 0 ? match.durationSec * 1000 : null;
    let start: number | null = null;
    if (timeKnown(match.startedAt, now)) start = match.startedAt;
    else if (timeKnown(match.playedAt, now) && durationMs !== null) start = match.playedAt - durationMs;
    if (start === null) continue;
    const end = timeKnown(match.playedAt, now) ? match.playedAt : start + (durationMs ?? 0);
    timed.push({ start, end: Math.max(end, start), match });
  }
  timed.sort((a, b) => a.start - b.start || a.end - b.end);
  const groups: Record<SessionBucketKey, MatchSummary[]> = { first: [], early: [], deep: [] };
  let sessions = 0, position = 0, previousEnd = -Infinity;
  for (const entry of timed) {
    if (entry.start - previousEnd > SESSION_GAP_MS) { sessions++; position = 0; }
    position++;
    groups[position === 1 ? "first" : position <= 3 ? "early" : "deep"].push(entry.match);
    previousEnd = Math.max(previousEnd, entry.end);
  }
  const labels: Record<SessionBucketKey, string> = { first: "Game 1", early: "Games 2–3", deep: "Game 4+" };
  const buckets = (Object.keys(labels) as SessionBucketKey[]).map(key => {
    const binMatches = groups[key];
    return { key, label: labels[key],
      ...gameRecord(binMatches.filter(match => match.win).length, binMatches.length), ...binPerformance(binMatches) };
  });
  return { buckets, sessions, timedGames: timed.length };
}

function timeKnown(value: unknown, now: number): value is number {
  return measuredCount(value) && value > 0 && value <= Math.min(now, 8.64e15);
}

export type ActivityDay = { date: string; games: number; wins: number; losses: number };

const DAY_MS = 86_400_000;
/** The grid never renders more than a year plus a week of daily cells; with a
 * bounded match sample this only guards against corrupt timestamps. Totals
 * and the labelled range always describe exactly the rendered days. */
const MAX_CALENDAR_DAYS = 371;

function utcDayKey(time: number) {
  const date = new Date(time);
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-${String(date.getUTCDate()).padStart(2, "0")}`;
}

/** One cell per UTC calendar day across the date range the dated matches in
 * the sample actually cover — never a claimed fixed window. Days without a
 * dated match are present as empty cells so gaps stay visible. */
function activityCalendar(matches: readonly MatchSummary[], now: number) {
  const byDay = new Map<string, ActivityDay>();
  const secondsByDay = new Map<string, number>();
  const timedByDay = new Map<string, number>();
  let first = Infinity, last = -Infinity;
  for (const match of matches) {
    if (!timeKnown(match.playedAt, now)) continue;
    const date = new Date(match.playedAt);
    const dayStart = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
    first = Math.min(first, dayStart);
    last = Math.max(last, dayStart);
    const key = utcDayKey(dayStart);
    const day = byDay.get(key) ?? { date: key, games: 0, wins: 0, losses: 0 };
    day.games++;
    if (match.win) day.wins++;
    else day.losses++;
    byDay.set(key, day);
    if (measuredCount(match.durationSec) && match.durationSec > 0) {
      secondsByDay.set(key, (secondsByDay.get(key) ?? 0) + match.durationSec);
      timedByDay.set(key, (timedByDay.get(key) ?? 0) + 1);
    }
  }
  const empty = { days: [] as ActivityDay[], start: null as string | null, end: null as string | null, totalGames: 0, totalHours: 0, timedGames: 0 };
  if (!byDay.size) return empty;
  const start = Math.max(first, last - (MAX_CALENDAR_DAYS - 1) * DAY_MS);
  const days: ActivityDay[] = [];
  let totalGames = 0, totalSeconds = 0, timedGames = 0;
  for (let time = start; time <= last; time += DAY_MS) {
    const key = utcDayKey(time);
    const day = byDay.get(key) ?? { date: key, games: 0, wins: 0, losses: 0 };
    days.push(day);
    totalGames += day.games;
    totalSeconds += secondsByDay.get(key) ?? 0;
    timedGames += timedByDay.get(key) ?? 0;
  }
  return { days, start: utcDayKey(start), end: utcDayKey(last), totalGames, totalHours: totalSeconds / 3600, timedGames };
}

export type ActivityCalendar = ReturnType<typeof activityCalendar>;

export function buildPlayerAnalytics(matches: readonly MatchSummary[], now = Date.now(),
  options?: { excludeEarlySurrenders?: boolean }) {
  // Keep chronology from Riot's newest-first list. A malformed row or duplicate should never inflate a metric.
  const ids = new Set<string>();
  const sample = matches.slice(0, MAX_MATCHES).filter(match => {
    if (!match || typeof match.matchId !== "string" || !match.matchId || typeof match.win !== "boolean" || ids.has(match.matchId)) return false;
    ids.add(match.matchId);
    // Opt-in: remakes and early surrenders flagged by the rating evidence do
    // not count toward form, win rates or per-champion records.
    if (options?.excludeEarlySurrenders && isEarlySurrender(match)) return false;
    return true;
  });
  const roles = new Map<string, number>();
  const roleGames = new Map<string, MatchSummary[]>();
  const matchupGames = new Map<string, { wins: number; games: number }>();
  const classShares = new Map<string, number>();
  const championGames = new Map<string, { name: string; matches: MatchSummary[] }>();
  const rankedWeek = new Map<string, { id: string; name: string; wins: number; games: number }>();
  let knownRoles = 0, knownClasses = 0;
  const weekStart = now - WEEK_MS;

  for (const match of sample) {
    const role = roleNames.get(match.role);
    if (role) {
      knownRoles++;
      addShare(roles, role, 1);
      const list = roleGames.get(role) ?? [];
      list.push(match);
      roleGames.set(role, list);
    }
    if (typeof match.opponentChampion === "string" && match.opponentChampion) {
      const matchup = matchupGames.get(match.opponentChampion) ?? { wins: 0, games: 0 };
      matchup.games++;
      if (match.win) matchup.wins++;
      matchupGames.set(match.opponentChampion, matchup);
    }
    if (typeof match.champion !== "string" || !match.champion || match.champion.length > 64) continue;
    const info = championsByName.get(champKey(match.champion));
    if (!info && !/^[A-Za-z0-9]+$/.test(match.champion)) continue;
    const id = info?.id ?? match.champion;
    const name = info?.name ?? match.champion;
    const tags = [...new Set(info?.tags.filter(tag => classes.has(tag)) ?? [])];
    if (tags.length) {
      knownClasses++;
      for (const tag of tags) addShare(classShares, tag, 1 / tags.length);
    }
    const champion = championGames.get(id) ?? { name, matches: [] };
    champion.matches.push(match);
    championGames.set(id, champion);
    if ((match.queueId === 420 || match.queueId === 440) && timeKnown(match.playedAt, now) && match.playedAt >= weekStart) {
      const record = rankedWeek.get(id) ?? { id, name, wins: 0, games: 0 };
      record.games++;
      if (match.win) record.wins++;
      rankedWeek.set(id, record);
    }
  }

  const byGames = (a: { games: number; name: string }, b: { games: number; name: string }) => b.games - a.games || a.name.localeCompare(b.name);
  const roleRecords = [...roleGames].map(([name, games]) => {
    const ratings = games.flatMap(match => validRating(match.performanceRating) ? [match.performanceRating] : []);
    return { name, ...gameRecord(games.filter(match => match.win).length, games.length),
      rating: { value: ratings.length ? ratings.reduce((total, rating) => total + rating, 0) / ratings.length : null, count: ratings.length } };
  }).sort(byGames).map((record, index) => ({ ...record, preferred: index === 0 && record.games > 0 }));
  return {
    sampleGames: sample.length,
    roles: sortedShares(roles), knownRoles, roleRecords,
    // Head-to-head mini-records need at least two meetings to say anything.
    matchups: [...matchupGames].map(([name, record]) => ({ name, ...gameRecord(record.wins, record.games) }))
      .filter(record => record.games >= 2).sort(byGames),
    classes: sortedShares(classShares), knownClasses,
    champions: [...championGames].map(([id, champion]) => championRecord(id, champion.name, champion.matches)).sort(byGames),
    rankedWeek: [...rankedWeek.values()].map(({ id, name, wins, games }) => ({ id, name, ...gameRecord(wins, games) })).sort(byGames),
    weekStart, asOf: now,
    performance: { latest: performance(sample.slice(0, RECENT_MATCHES)), earlier: performance(sample.slice(RECENT_MATCHES)) },
    activity: activityCounts(sample, now),
    sessions: sessionPositions(sample, now),
    calendar: activityCalendar(sample, now),
  };
}

export type PlayerAnalytics = ReturnType<typeof buildPlayerAnalytics>;

/** The same bounded, de-duplicated sample buildPlayerAnalytics counts over:
 * newest first, at most MAX_MATCHES, one row per match id. */
function storedSample(matches: readonly MatchSummary[]): MatchSummary[] {
  const ids = new Set<string>();
  return matches.slice(0, MAX_MATCHES).filter(match => {
    if (!match || typeof match.matchId !== "string" || !match.matchId || typeof match.win !== "boolean" || ids.has(match.matchId)) return false;
    ids.add(match.matchId);
    return true;
  });
}

export type EnemyChampionRecord = GameRecord & { id: string; name: string };
export type EnemyChampionRecords = {
  records: EnemyChampionRecord[];
  /** Sample games whose stored scoreboard names the full enemy team. */
  coveredGames: number;
  sampleGames: number;
};

/** Record against each champion seen on the ENEMY TEAM, from the stored
 * scoreboard rosters (match.teams). This is not a lane-matchup record: the
 * lane opponent is a separate stored field and is never used here. A game
 * counts once per enemy champion no matter how the roster lists it, and
 * only games whose roster survived storage count toward coverage — games
 * without a stored roster are unavailable evidence, not zero appearances.
 * Custom games (queue 0) are excluded, matching the other roster features. */
export function enemyChampionRecords(matches: readonly MatchSummary[], minGames = 3): EnemyChampionRecords {
  const sample = storedSample(matches);
  const tally = new Map<string, { name: string; wins: number; games: number }>();
  let coveredGames = 0;
  for (const match of sample) {
    if (match.queueId === 0) continue;
    const opponents = match.teams?.opponents;
    if (!Array.isArray(opponents) || !opponents.length) continue;
    const seen = new Set<string>();
    for (const opponent of opponents) {
      if (typeof opponent?.champion !== "string" || !opponent.champion) continue;
      const info = championsByName.get(champKey(opponent.champion));
      const id = info?.id ?? opponent.champion;
      if (seen.has(id)) continue;
      seen.add(id);
      const record = tally.get(id) ?? { name: info?.name ?? opponent.champion, wins: 0, games: 0 };
      record.games++;
      if (match.win) record.wins++;
      tally.set(id, record);
    }
    if (seen.size) coveredGames++;
  }
  const records = [...tally].map(([id, record]) => ({ id, name: record.name, ...gameRecord(record.wins, record.games) }))
    .filter(record => record.games >= minGames)
    .sort((a, b) => b.games - a.games || b.wins - a.wins || a.name.localeCompare(b.name));
  return { records, coveredGames, sampleGames: sample.length };
}

export type PersonalTierEntry = {
  id: string; name: string; games: number; wins: number; losses: number;
  winRate: Metric; kda: Metric; rating: Metric;
};
export type PersonalTierList = { entries: PersonalTierEntry[]; sampleGames: number };

/** The player's own champions ranked by their own results across the full
 * stored sample — a description of this player's history only, never a
 * meta tier list. Champions below the game minimum are omitted rather than
 * ranked on one or two games. Ordering is win rate, then games played. */
export function personalTierList(matches: readonly MatchSummary[], minGames = 3): PersonalTierList {
  const sample = storedSample(matches);
  const championGames = new Map<string, { name: string; matches: MatchSummary[] }>();
  for (const match of sample) {
    if (typeof match.champion !== "string" || !match.champion || match.champion.length > 64) continue;
    const info = championsByName.get(champKey(match.champion));
    if (!info && !/^[A-Za-z0-9]+$/.test(match.champion)) continue;
    const id = info?.id ?? match.champion;
    const champion = championGames.get(id) ?? { name: info?.name ?? match.champion, matches: [] };
    champion.matches.push(match);
    championGames.set(id, champion);
  }
  const entries = [...championGames].map(([id, champion]) => {
    const record = championRecord(id, champion.name, champion.matches);
    return {
      id, name: champion.name, games: record.games, wins: record.wins, losses: record.losses,
      winRate: { value: record.games ? record.wins * 100 / record.games : null, count: record.games },
      kda: record.kda, rating: record.rating,
    };
  }).filter(entry => entry.games >= minGames)
    .sort((a, b) => (b.winRate.value ?? -1) - (a.winRate.value ?? -1) || b.games - a.games || a.name.localeCompare(b.name));
  return { entries, sampleGames: sample.length };
}
