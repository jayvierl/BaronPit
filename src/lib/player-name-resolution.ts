import { queryRows } from "./db";
import { HIDDEN_AUTHORS } from "./community-queries";
import { isPlatform } from "./platforms";
import { placedRank, readRankedEntries, socialRankLabel } from "./player-summary";

export interface PlayerNameCandidate {
  gameName: string;
  tagLine: string;
  riotId: string;
  /** Stored rank summary (e.g. "Gold IV · as of Nov 26, 2020"), or null when
   * no rank has ever been recorded for the stored identity. */
  rank: string | null;
}

/**
 * Name-only lookup against stored players — the database half of the
 * bare-name flow. Riot offers no name-only search, so a bare game name can
 * only resolve to players Baron Pit has already stored: every distinct
 * stored identity using the name on the platform (the freshest row per tag,
 * case-insensitive), ordered by tag. Players verified-linked to hidden
 * accounts stay hidden, exactly as on the other stored-player surfaces.
 * No Riot calls are made.
 */
export async function resolvePlayerName(
  platform: string,
  gameName: string,
  viewerId: number | null = null,
): Promise<PlayerNameCandidate[]> {
  const name = gameName.trim();
  if (!isPlatform(platform) || !name || name.length > 32 || name.includes("#")) return [];
  const rows = await queryRows(`WITH ${HIDDEN_AUTHORS}, identities AS (
      SELECT DISTINCT ON (lower(p.tag_line)) p.game_name, p.tag_line, p.rank_tier, p.rank_div,
        p.snapshot->'rankedEntries' AS ranked_entries, p.fetched_at
      FROM wp_players p
      WHERE p.platform = $2 AND lower(p.game_name) = lower($3) AND p.tag_line <> ''
        AND NOT EXISTS (
          SELECT 1 FROM wp_links l WHERE l.puuid = p.puuid AND l.verified
            AND l.user_id IN (SELECT id FROM hidden)
        )
      ORDER BY lower(p.tag_line), p.fetched_at DESC, p.puuid
    ) SELECT * FROM identities ORDER BY lower(tag_line)`, [viewerId, platform, name]);
  return rows.map(row => {
    const fields = {
      rankTier: row.rank_tier as string | null,
      rankDiv: row.rank_div as string | null,
      rankedEntries: readRankedEntries(row.ranked_entries),
      fetchedAt: String(row.fetched_at),
    };
    const storedName = String(row.game_name), tagLine = String(row.tag_line);
    return {
      gameName: storedName,
      tagLine,
      riotId: `${storedName}#${tagLine}`,
      rank: placedRank(fields).rankStatus === "unavailable" ? null : socialRankLabel(fields),
    };
  });
}
