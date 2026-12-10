import type { User } from "./auth";
import { publicAvatar } from "./avatar";
import { HIDDEN_AUTHORS } from "./community-queries";
import { dbAvailable, queryRows } from "./db";
import type { PlatformId } from "./platforms";
import { placedRank, readRankedEntries, socialRankLabel } from "./player-summary";
import { readPosts } from "./post-reader";
import { listRooms } from "./rooms";
import { searchTerm, type SearchScope } from "./search-scopes";

function rows<T>(outcome: PromiseSettledResult<T[]>) {
  return outcome.status === "fulfilled" ? outcome.value : [];
}

export async function searchAll(term: string, viewer: User | null, scope: SearchScope = "all", platform?: PlatformId, guestKey: string | null = null) {
  const t = searchTerm(term);
  const tag = t.startsWith("#") ? t.slice(1) : null;
  const includes = (section: SearchScope) => scope === "all" || scope === section;
  const limit = scope === "all" ? 8 : 24;
  const outcomes = await Promise.allSettled([
    includes("people") && t.length >= 2 ? queryRows(`WITH ${HIDDEN_AUTHORS} SELECT id, display_name, avatar_hue, avatar_ref FROM wp_users
      WHERE safety_status = 'visible' AND id NOT IN (SELECT id FROM hidden) AND strpos(lower(display_name), lower($2)) > 0
      ORDER BY display_name, id LIMIT $3`, [viewer?.id ?? null, t, limit]) : [],
    includes("players") && t.length >= 2 && tag === null ? queryRows(`WITH ${HIDDEN_AUTHORS}, matches AS (
      SELECT DISTINCT ON (platform,lower(game_name),lower(tag_line)) puuid,platform,game_name,tag_line,rank_tier,
        rank_div,fetched_at,snapshot->'rankedEntries' AS ranked_entries FROM wp_players
      WHERE strpos(lower(game_name || '#' || tag_line),lower($2)) > 0 AND ($3::text IS NULL OR platform=$3)
      ORDER BY platform,lower(game_name),lower(tag_line),fetched_at DESC,puuid
    ) SELECT platform,game_name,tag_line,rank_tier,rank_div,fetched_at,ranked_entries FROM matches p
      WHERE NOT EXISTS(SELECT 1 FROM wp_links l WHERE l.puuid=p.puuid AND l.verified AND l.user_id IN (SELECT id FROM hidden))
      ORDER BY (lower(game_name || '#' || tag_line)=lower($2)) DESC,game_name,platform,tag_line LIMIT $4`,
      [viewer?.id ?? null,t,platform ?? null,limit]) : [],
    includes("rooms") && t ? listRooms(viewer?.id, limit, t) : [],
    (includes("posts") || scope === "builds") && (tag ?? t).length >= 2
      ? readPosts(viewer?.id ?? null, { ...(tag === null ? { text: t } : { tag }),
          ...(scope === "builds" ? { kind: "build" } : {}) }, limit, guestKey) : [],
  ] as const);
  const sections = ["people", "players", "rooms", scope === "builds" ? "builds" : "posts"] as const;
  const failures = sections.flatMap((section, index) => {
    const outcome = outcomes[index];
    if (outcome.status === "fulfilled") return [];
    const code = (outcome.reason as { code?: unknown } | null)?.code;
    return [{ section, code: typeof code === "string" && /^[A-Z0-9]{5}$/.test(code) ? code : undefined }];
  });
  if (failures.length) {
    console.warn("Community search sections unavailable", { scope, failures, storageConfigured: dbAvailable() });
  }
  const [users, players, rooms, posts] = outcomes;
  return {
    users: rows(users).map(user => ({ id: Number(user.id), name: String(user.display_name), hue: Number(user.avatar_hue), avatar: publicAvatar(user.avatar_ref) })),
    players: rows(players).map(player => {
      const fields = { rankTier: player.rank_tier as string | null, rankDiv: player.rank_div as string | null,
        rankedEntries: readRankedEntries(player.ranked_entries), fetchedAt: String(player.fetched_at) };
      return { platform: String(player.platform), riotId: `${player.game_name}#${player.tag_line}`, rank: socialRankLabel(fields), tier: placedRank(fields).tier };
    }),
    rooms: rows(rooms),
    posts: rows(posts),
    unavailable: failures.map(failure => failure.section),
  };
}
