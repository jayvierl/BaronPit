import { q, queryRows } from "./db";
import { championBuildGuides, GUIDE_VERSION, type BuildGuide } from "./champion-build-guides";
import { matchContextHref, matchRegion } from "./match-context";
import { MATCH_SOURCE_MAX_AGE_MS, matchObservedMs } from "./match-observation";
import { questionHref } from "./decisions-input";
import { publicQueueSql } from "./public-match-queues";
import { isPlatform } from "./platforms";
import shop from "./build-catalog.json";
import { excludedDuoPilotEmails } from "./duo-pilot";

export type Reflection = { id: number; verdict: "again" | "change" | "note"; note: string; matchId: string | null };
export type SavedCore = { id: number; champion: string; patch: string; guide: BuildGuide & { itemNames?: string[] }; reflections: Reflection[]; olderNotes: number | null };
export type TrialMatch = { id: string; champion: string; win: boolean; items: number[] | null; patch: string; time: number; href: string; discuss: string | null };

export async function saveCore(userId: number, champion: string, slug: string) {
  const guide = championBuildGuides(champion).find(entry => entry.slug === slug);
  if (!guide) return null;
  const snapshot = {...guide, itemNames: guide.items.map(id=>shop.items.find(item=>item.id===id)?.name ?? "Item "+id)};
  const [row] = await q`INSERT INTO wp_build_trials(user_id,champion,slug,edition,guide)
    VALUES (${userId},${champion},${slug},${GUIDE_VERSION},${JSON.stringify(snapshot)}::jsonb)
    ON CONFLICT (user_id,champion,slug,edition) DO UPDATE SET slug=excluded.slug RETURNING id`;
  return Number(row.id);
}

export async function savedGuideIds(userId: number, champion: string) {
  const rows = await q`SELECT id,slug FROM wp_build_trials
    WHERE user_id=${userId} AND champion=${champion} AND edition=${GUIDE_VERSION}
    AND slug=ANY(${championBuildGuides(champion).map(guide => guide.slug)}::text[])`;
  return new Map(rows.map(row => [String(row.slug), Number(row.id)]));
}

export async function savedCores(userId: number, before: number | null, notePage?: {trial:number;before:number}) {
  const rows = await q`SELECT t.id,t.champion,t.edition,t.guide,coalesce((
    SELECT jsonb_agg(to_jsonb(r) ORDER BY r.id DESC) FROM (
      SELECT id,verdict,note,match_id AS "matchId" FROM wp_build_reflections
      WHERE trial_id=t.id AND (t.id IS DISTINCT FROM ${notePage?.trial ?? null}::int OR id<${notePage?.before ?? null}::int) ORDER BY id DESC LIMIT 6) r),'[]'::jsonb) AS reflections
    FROM wp_build_trials t WHERE t.user_id=${userId} AND (${before}::int IS NULL OR t.id<${before})
    ORDER BY t.id DESC LIMIT 9`;
  const cores: SavedCore[] = rows.slice(0,8).map(row => ({id:Number(row.id), champion:String(row.champion),
    patch:String(row.edition), guide:row.guide as BuildGuide, reflections:(row.reflections as Reflection[]).slice(0,5),
    olderNotes:(row.reflections as Reflection[]).length>5 ? (row.reflections as Reflection[])[4].id : null}));
  return { cores, older: rows.length > 8 ? cores.at(-1)!.id : null };
}

// Project a single verified account and only the match fields this screen needs.
// Keep the same ownership and eligible queue checks on reads and attachment writes.
const recentGames = `WITH player AS (
  SELECT p.platform,p.game_name,p.tag_line,p.snapshot,p.fetched_at FROM wp_links l JOIN wp_players p USING(puuid)
  WHERE l.user_id=$1 AND l.verified AND NOT EXISTS (SELECT 1 FROM wp_links other
    WHERE other.puuid=l.puuid AND other.user_id<>l.user_id AND other.verified)
  ORDER BY l.is_primary DESC,l.created_at,l.puuid LIMIT 1
), games AS (
  SELECT p.platform,p.game_name,p.tag_line,m FROM player p CROSS JOIN LATERAL (
    SELECT m FROM jsonb_array_elements(
      (CASE WHEN jsonb_typeof(p.snapshot->'matches')='array' THEN p.snapshot->'matches' ELSE '[]'::jsonb END) ||
      (CASE WHEN jsonb_typeof(p.snapshot->'olderMatches')='array' THEN p.snapshot->'olderMatches' ELSE '[]'::jsonb END)
    ) WITH ORDINALITY a(m,ord) ORDER BY ord LIMIT 100
  ) sample WHERE ${publicQueueSql('m')} AND m->'queueId' IN ('400','420','430','440','480','490') AND jsonb_typeof(m->'win')='boolean'
    AND m->>'matchId' ~ '^[A-Z][A-Z0-9]{1,7}_[0-9]{1,20}$'
    AND lower(split_part(m->>'matchId','_',1))=p.platform
)`;

export async function trialGames(userId: number, champions: string[]) {
  const rows = await queryRows(recentGames + ` SELECT p.game_name,p.tag_line,p.platform,
    p.fetched_at BETWEEN now()-($3::bigint * interval '1 millisecond') AND now() AS can_discuss,
    ${matchObservedMs("p.snapshot","p.fetched_at")} AS observed,
    (SELECT jsonb_agg(jsonb_build_object('id',m->>'matchId','champion',m->>'champion','items',m->'items',
      'patch',m->>'gamePatch','win',m->'win','time',m->'playedAt')) FROM games WHERE m->>'champion'=ANY($2::text[])) AS games
    FROM player p`, [userId,champions,MATCH_SOURCE_MAX_AGE_MS]);
  const player = rows[0];
  if (!player || typeof player.platform !== "string" || !isPlatform(player.platform)) return null;
  const riotId = String(player.game_name) + "#" + String(player.tag_line);
  const matches: TrialMatch[] = [];
  const seen = new Set<string>();
  for (const g of Array.isArray(player.games) ? player.games : []) {
    if (seen.has(g.id) || matchRegion(g.id) !== player.platform || typeof g.win !== "boolean") continue;
    seen.add(g.id);
    const reference = {platform:player.platform, riotId, matchId:g.id};
    const href = matchContextHref(reference);
    matches.push({id:g.id,champion:g.champion,win:g.win,patch:g.patch ?? "",time:Number(g.time) || 0,
      items:Array.isArray(g.items) && g.items.length>0 && g.items.every(Number.isInteger) ? g.items : null,
      href,discuss:player.can_discuss === true ? questionHref(reference,undefined,{discuss:true,fromMatch:href}) : null});
  }
  return {riotId, updated:new Date(Number(player.observed)).toISOString(), matches:matches.sort((a,b)=>b.time-a.time)};
}

export function coreRecord(core: SavedCore, matches: TrialMatch[]) {
  const version = core.patch.split(".").slice(0,2).join(".");
  const eligible = matches.filter(m=>m.champion===core.champion && m.patch===version && m.items!==null);
  const finished = eligible.filter(m=>core.guide.items.every(item=>m.items!.includes(item)));
  return { eligible:eligible.length, finished, wins:finished.filter(m=>m.win).length };
}

export async function addReflection(userId: number, trialId: number, submission: string, verdict: Reflection["verdict"], note: string, matchId: string | null) {
  const rows = await queryRows(recentGames + ` INSERT INTO wp_build_reflections(trial_id,submission,verdict,note,match_id)
    SELECT t.id,$3::uuid,$4,$5,$6 FROM wp_build_trials t WHERE t.id=$2 AND t.user_id=$1
    AND ($6::text IS NULL OR EXISTS(SELECT 1 FROM games WHERE m->>'matchId'=$6 AND m->>'champion'=t.champion))
    ON CONFLICT (trial_id,submission) DO UPDATE SET submission=excluded.submission RETURNING id`,
    [userId,trialId,submission,verdict,note,matchId]);
  return rows.length > 0;
}

export async function removeCore(userId: number, id: number) {
  await q`DELETE FROM wp_build_trials WHERE id=${id} AND user_id=${userId}`;
}

export async function buildReturnMetric() {
  const [row] = await q`WITH first_save AS (
    SELECT DISTINCT ON (t.user_id) t.user_id,t.saved_at FROM wp_build_trials t JOIN wp_users u ON u.id=t.user_id
    WHERE lower(u.email)<>ALL(${excludedDuoPilotEmails()}::text[])
      AND lower(u.email) !~ '(@example[.](com|net|org)$|[.](invalid|test|example)$)'
    ORDER BY t.user_id,t.saved_at,t.id
  ) SELECT count(*)::int AS eligible,count(*) FILTER (WHERE EXISTS (
    SELECT 1 FROM wp_build_reflections r JOIN wp_build_trials t ON r.trial_id=t.id WHERE t.user_id=f.user_id
      AND (r.match_id IS NOT NULL OR r.note<>'') AND r.created_at<=f.saved_at+interval '7 days'
      AND (r.created_at AT TIME ZONE 'UTC')::date>(f.saved_at AT TIME ZONE 'UTC')::date))::int AS returned
    FROM first_save f WHERE f.saved_at <= now()-interval '7 days'`;
  return { eligible:Number(row.eligible), returned:Number(row.returned) };
}
