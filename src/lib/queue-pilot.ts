import { getSql, q, queryRows } from "./db";
import { excludedDuoPilotEmails } from "./duo-pilot";
import type { QueueGame } from "./queue-arcade";

const startKey = "queue_pilot_start_v1";
const utc = "(now() AT TIME ZONE 'UTC')::date";
const independent = `u.safety_status='visible' AND (u.banned_until IS NULL OR u.banned_until <= now())
  AND NOT(lower(u.email)=ANY($1::text[]))
  AND lower(u.email) !~ '(@example[.](com|net|org)$|[.](test|example|invalid|local)$)'
  AND NOT EXISTS(SELECT 1 FROM wp_pilot_members h WHERE h.user_id=u.id AND h.kind='host')`;

export async function queueConsent(id: number) {
  const [row] = await q`SELECT m.consent::text AS token, (w.value::date + 14)::text AS until,
    coalesce(w.value::date + 14 <= (now() AT TIME ZONE 'UTC')::date, false) AS closed
    FROM (VALUES (1)) base(n) LEFT JOIN wp_meta w ON w.key=${startKey}
    LEFT JOIN wp_queue_pilot_members m ON m.user_id=${id}`;
  return { token: typeof row.token === "string" ? row.token : null, until: row.until as string | null, closed: row.closed === true };
}

export async function joinQueuePilot(id: number) {
  // One shared 14-UTC-day window, starting with the first eligible volunteer.
  // Concurrent joiners read the winning clock row in the transaction's next statement.
  const sql = await getSql();
  const args = [excludedDuoPilotEmails(), id, startKey];
  await sql.transaction([
    sql(`INSERT INTO wp_meta(key,value) SELECT $3, ${utc}::text FROM wp_users u
      WHERE u.id=$2 AND ${independent} ON CONFLICT(key) DO NOTHING`, args),
    sql(`INSERT INTO wp_queue_pilot_members(user_id) SELECT u.id FROM wp_users u CROSS JOIN wp_meta w
      WHERE u.id=$2 AND ${independent} AND w.key=$3 AND ${utc} >= w.value::date AND ${utc} < w.value::date+14
      ON CONFLICT(user_id) DO NOTHING`, args),
  ]);
  return queueConsent(id);
}

export async function leaveQueuePilot(id: number) {
  await q`DELETE FROM wp_queue_pilot_members WHERE user_id=${id}`;
}

export const queueEvents = ["open", "start", "finish", "share"] as const;
export type QueueEvent = typeof queueEvents[number];

export async function writeQueueEvent(id: number, token: string, game: QueueGame, event: QueueEvent, fromShare: boolean, dailyDay: string | null) {
  // The token binds this browser's opt-in to the current authenticated membership.
  // All dates use the server clock. Duplicates and out-of-order requests only turn flags on.
  const sql = await getSql();
  await sql(`INSERT INTO wp_queue_pilot_days AS d(user_id,day,game,started,finished,shared,shared_open,shared_start,daily_start)
    SELECT m.user_id,${utc},$4,$5='start',$5='finish',$5='share',$6::boolean,$6::boolean AND $5='start',
      $5='start' AND $7::text=${utc}::text
    FROM wp_queue_pilot_members m JOIN wp_users u ON u.id=m.user_id CROSS JOIN wp_meta w
    WHERE ${independent} AND m.user_id=$2 AND m.consent=$3::uuid AND w.key=$8
      AND ${utc} >= w.value::date AND ${utc}<w.value::date+14
    ON CONFLICT(user_id,day,game) DO UPDATE SET started=d.started OR excluded.started,
      finished=d.finished OR excluded.finished, shared=d.shared OR excluded.shared,
      shared_open=d.shared_open OR excluded.shared_open, shared_start=d.shared_start OR excluded.shared_start,
      daily_start=d.daily_start OR excluded.daily_start
    WHERE (excluded.started AND NOT d.started) OR (excluded.finished AND NOT d.finished)
      OR (excluded.shared AND NOT d.shared) OR (excluded.shared_open AND NOT d.shared_open)
      OR (excluded.shared_start AND NOT d.shared_start) OR (excluded.daily_start AND NOT d.daily_start)`,
    [excludedDuoPilotEmails(), id, token, game, event, fromShare, dailyDay ?? "", startKey]);
}

export async function queuePilotReport() {
  const [row] = await queryRows(`WITH study AS (SELECT value::date AS start FROM wp_meta WHERE key=$2),
    members AS (SELECT m.user_id FROM wp_queue_pilot_members m JOIN wp_users u ON u.id=m.user_id WHERE ${independent}),
    days AS (SELECT d.* FROM wp_queue_pilot_days d JOIN members USING(user_id) CROSS JOIN study
      WHERE day>=start AND day<start+14 AND day<=${utc} AND ${utc}<start+28),
    first_daily AS (SELECT user_id,min(day) AS first FROM days WHERE daily_start GROUP BY user_id),
    mature AS (SELECT f.* FROM first_daily f CROSS JOIN study WHERE f.first+8<=least(${utc},start+14))
    SELECT (SELECT start::text FROM study) AS start, (SELECT (start+14)::text FROM study) AS until,
      coalesce((SELECT ${utc}>=start+28 FROM study),false) AS expired,
      (SELECT count(*)::int FROM members) AS members, count(*)::int AS opens,
      count(*) FILTER(WHERE started)::int AS starts, count(*) FILTER(WHERE started AND finished)::int AS finishes,
      count(*) FILTER(WHERE shared)::int AS shares, count(DISTINCT user_id) FILTER(WHERE shared_open)::int AS recipients,
      count(DISTINCT user_id) FILTER(WHERE shared_start)::int AS arrivals,
      (SELECT count(*)::int FROM mature) AS mature,
      (SELECT count(*)::int FROM mature f WHERE EXISTS(SELECT 1 FROM days d WHERE d.user_id=f.user_id
        AND d.daily_start AND d.day BETWEEN f.first+1 AND f.first+7)) AS returned FROM days`,
    [excludedDuoPilotEmails(), startKey]);
  return {start: row.start as string | null, until: row.until as string | null, expired: row.expired === true,
    members: Number(row.members), opens: Number(row.opens), starts: Number(row.starts), finishes: Number(row.finishes),
    shares: Number(row.shares), recipients: Number(row.recipients), arrivals: Number(row.arrivals), mature: Number(row.mature), returned: Number(row.returned)};
}
