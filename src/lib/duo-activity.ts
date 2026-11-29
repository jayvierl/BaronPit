import { TERMS_VERSION } from "./account-policy";
import { q, queryRows } from "./db";
import { duoActivityPairsCte, duoEnabled, duoPairsCte } from "./duo";
import { placedRank } from "./player-summary";
import type { LeagueTier } from "./rank";

export interface DuoActivityItem {
  id: number;
  incoming: boolean;
  state: "pending" | "accepted" | "expired" | "cancelled";
  listingEnded: boolean;
  expiresAt: string;
  canCancel?: true;
  reminderStart?: string;
}

export async function hasIncomingDuoRequest(userId: number): Promise<boolean> {
  if (!duoEnabled()) return false;
  const rows = await queryRows(
    duoPairsCte +
      `
    SELECT 1 FROM pairs WHERE status='pending' AND sender_id<>$1 AND (session_start IS NULL OR session_start>now()) LIMIT 1`,
    [userId, TERMS_VERSION],
  );
  return rows.length > 0;
}

export interface PastDuo {
  requestId: number;
  // The partner's Riot ID exactly when the pair scope grants contact for this pair; otherwise null.
  riotId: string | null;
  rank: string;
  rankTier: LeagueTier | null;
  requeue: "available" | "waiting" | "mutual" | null;
  matchedAt: string | null;
  openListingId: number | null;
}

/**
 * Distinct partners from accepted sessions in the last 30 days with a verified shared game.
 * Names come only from the pair scope's contact field, so this never widens Riot ID exposure:
 * a pair whose contact window has closed still appears, just without the name.
 */
export async function readPastDuos(userId: number): Promise<PastDuo[]> {
  if (!duoEnabled()) return [];
  const rows = await queryRows(
    duoPairsCte +
      `
    SELECT id, sender_id, owner_id, contact, rank_tier, rank_div, accepted_at, can_requeue, my_choice, mutual
    FROM pairs
    WHERE status='accepted' AND cancelled_at IS NULL AND played AND accepted_at>now()-interval '30 days'
    ORDER BY accepted_at DESC, id DESC LIMIT 40`,
    [userId, TERMS_VERSION],
  );
  const seen = new Set<number>();
  const past: PastDuo[] = [];
  const partnerIds: number[] = [];
  for (const row of rows) {
    const partnerId = Number(row.sender_id) === userId ? Number(row.owner_id) : Number(row.sender_id);
    if (seen.has(partnerId)) continue;
    seen.add(partnerId);
    partnerIds.push(partnerId);
    const rank = placedRank({
      rankTier: typeof row.rank_tier === "string" ? row.rank_tier : null,
      rankDiv: typeof row.rank_div === "string" ? row.rank_div : null,
    });
    past.push({
      requestId: Number(row.id),
      riotId: typeof row.contact === "string" ? row.contact : null,
      rank: rank.rank,
      rankTier: rank.tier,
      requeue: !row.can_requeue ? null : row.mutual ? "mutual" : row.my_choice ? "waiting" : "available",
      matchedAt: row.accepted_at ? new Date(String(row.accepted_at)).toISOString() : null,
      openListingId: null,
    });
    if (past.length >= 10) break;
  }
  if (past.length) {
    const open = await q`SELECT user_id, id FROM wp_lfg
      WHERE user_id = ANY(${partnerIds}::int[]) AND status='open' AND safe_listing AND expires_at>now()
      ORDER BY session_start ASC NULLS LAST, id DESC`;
    const byUser = new Map(open.map(r => [Number(r.user_id), Number(r.id)]));
    past.forEach((entry, i) => { entry.openListingId = byUser.get(partnerIds[i]) ?? null; });
  }
  return past;
}

/** Derive notices from the current relationship. No copied identities, notification records, or extended retention. */
export async function privateDuoActivity(userId: number): Promise<DuoActivityItem[]> {
  if (!duoEnabled()) return [];
  const rows = await queryRows(
    duoActivityPairsCte +
      `
    SELECT p.id,p.sender_id<>$1 AS incoming,p.can_cancel,
      CASE WHEN p.can_cancel AND p.session_start>now() THEN p.session_start END AS reminder_start,
      CASE WHEN p.status='pending' THEN coalesce(p.session_start,p.expires_at) ELSE p.expires_at END AS expires_at,
      p.cancelled_at IS NOT NULL OR (p.status='pending' AND coalesce(p.session_start,p.expires_at)<=now()) OR p.expires_at<=now() OR l.status='closed' AS listing_ended,
      CASE WHEN p.cancelled_at IS NOT NULL THEN 'cancelled'
        WHEN p.status='pending' AND coalesce(p.session_start,p.expires_at)<=now() THEN 'expired' ELSE p.status END AS state
    FROM pairs p JOIN wp_lfg l ON l.id=p.listing_id WHERE p.expires_at>now()-interval '24 hours'
    ORDER BY (p.status='pending' AND p.sender_id<>$1 AND coalesce(p.session_start,p.expires_at)>now()) DESC,
      CASE WHEN p.status='pending' AND coalesce(p.session_start,p.expires_at)<=now() THEN p.expires_at
        ELSE coalesce(p.cancelled_at,p.accepted_at,p.created_at) END DESC,p.id DESC LIMIT 30`,
    [userId, TERMS_VERSION],
  );
  return rows.map((row) => ({
    id: Number(row.id),
    incoming: row.incoming === true,
    state: row.state as DuoActivityItem["state"],
    listingEnded: row.listing_ended === true,
    expiresAt: new Date(String(row.expires_at)).toISOString(),
    ...(row.reminder_start ? { reminderStart: new Date(String(row.reminder_start)).toISOString() } : {}),
    ...(row.can_cancel === true ? { canCancel: true as const } : {}),
  }));
}
