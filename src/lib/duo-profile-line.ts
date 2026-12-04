import { TERMS_VERSION } from "./account-policy";
import { queryRows } from "./db";
import { duoEligibilityCte, duoEnabled } from "./duo";

// Copy only the fields confirmed by the owner. Later private plan edits do not change the published line.
export async function shareDuoLine(userId: number, role: string, blocks: string[]) {
  if (!duoEnabled()) return false;
  const rows = await queryRows(duoEligibilityCte + `
    INSERT INTO wp_duo_profile_lines(user_id,role,blocks)
    SELECT f.user_id,f.role,f.blocks FROM wp_duo_fit f JOIN me ON me.id=f.user_id
    WHERE me.platform='na1' AND f.role=$3 AND f.blocks=$4::text[]
    ON CONFLICT(user_id) DO UPDATE SET role=excluded.role,blocks=excluded.blocks RETURNING user_id`,
  [userId, TERMS_VERSION, role, blocks]);
  return rows.length > 0;
}

export async function hideDuoLine(userId: number) {
  await queryRows("DELETE FROM wp_duo_profile_lines WHERE user_id=$1", [userId]);
}

export async function myDuoLine(userId: number) {
  const [row] = await queryRows("SELECT role,blocks FROM wp_duo_profile_lines WHERE user_id=$1", [userId]);
  return row ? {role: String(row.role), blocks: row.blocks as string[]} : null;
}

export async function visibleDuoLine(viewerId: number | null, ownerId: number) {
  if (!viewerId || !duoEnabled()) return null;
  const [row] = await queryRows(duoEligibilityCte + `
    SELECT f.role,f.blocks FROM wp_duo_profile_lines f JOIN me ON me.platform='na1'
    JOIN LATERAL (SELECT e.platform,e.age_band FROM eligible e WHERE e.id=f.user_id
      ORDER BY e.is_primary DESC,e.puuid LIMIT 1) owner ON owner.platform=me.platform AND owner.age_band=me.age_band
    WHERE f.user_id=$3 AND NOT EXISTS (SELECT 1 FROM wp_blocks b WHERE
      (b.blocker_id,b.blocked_id) IN (($1,$3),($3,$1))) AND NOT EXISTS (SELECT 1 FROM wp_mutes m WHERE
      (m.muter_id,m.muted_id) IN (($1,$3),($3,$1)))`, [viewerId, TERMS_VERSION, ownerId]);
  return row ? {role: String(row.role), blocks: row.blocks as string[]} : null;
}
