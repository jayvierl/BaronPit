import { q } from "./db";
import { matchRegion, type MatchReference } from "./match-context";
import { objectiveEvents } from "./objective-timeline";
import { resolveQuestionMatch } from "./question-match";
import { readRiotMatchDetail, readRiotTimeline } from "./riot";

/**
 * Distilled match timelines (Wave 2: Key Moments, gold graph, death reviews).
 *
 * The stored summary is viewer-independent and deliberately small:
 * - goldDiffByMinute[i] is team 100's total gold minus team 200's total gold
 *   at frame i (one frame per minute, frame 0 at game start). A viewer's own
 *   perspective is derived at read time from their roster team, never stored.
 * - winningTeamId is stored so an entitled viewer's participant can be
 *   re-derived on a cache hit from facts the entitlement check already
 *   proved (their champion + whether they won) — no puuids are stored and
 *   no extra Riot call is needed to serve a stored timeline.
 * Raw Riot timelines are distilled server-side at fetch time only and are
 * never stored or shipped to the client.
 */

export type TimelineObjective = { seconds: number; objective: string; side?: "Blue" | "Red" };
export type TimelineKill = {
  t: number; killerId: number; victimId: number; assists: number[];
  x?: number; y?: number;
};
export type TimelineRosterEntry = { participantId: number; champion: string | null; teamId: 100 | 200 };
export type MatchTimelineSummary = {
  v: 1;
  goldDiffByMinute: number[];
  kills: TimelineKill[];
  objectives: TimelineObjective[];
  roster: TimelineRosterEntry[];
  winningTeamId: 100 | 200 | null;
};

export type MatchTimelineResult =
  | { status: "available"; summary: MatchTimelineSummary; viewerParticipantId: number | null;
      viewerTeamId: 100 | 200 | null; observedAt: string }
  | { status: "restricted" | "limited" | "missing" | "unavailable" };

const pending = new Map<string, Promise<MatchTimelineResult>>();

function object(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function isId(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 1 && value <= 10;
}

function isTeam(value: unknown): value is 100 | 200 {
  return value === 100 || value === 200;
}

/** Participant -> team map from the timeline's own info.participants (explicit
 * fields on every entry; positions in any array are never interpreted). */
function timelineTeams(raw: unknown): Map<number, 100 | 200> | null {
  const participants = object(object(raw).info).participants;
  if (!Array.isArray(participants) || !participants.length) return null;
  const teams = new Map<number, 100 | 200>();
  for (const entry of participants) {
    const { participantId, teamId } = object(entry);
    if (!isId(participantId) || !isTeam(teamId) || teams.has(participantId)) return null;
    teams.set(participantId, teamId);
  }
  return teams.size >= 2 && new Set(teams.values()).size === 2 ? teams : null;
}

/**
 * Distill a raw Riot timeline into the stored summary. Strict like
 * objectiveEvents: any malformed frame, participant frame, or kill event
 * makes the whole timeline unavailable rather than partially wrong.
 * `roster`/`winningTeamId` come from the Match-V5 detail when available;
 * without it the roster keeps teams with no champion labels.
 */
export function distillTimeline(raw: unknown, matchId: string,
  detail?: { roster: TimelineRosterEntry[]; winningTeamId: 100 | 200 } | null): MatchTimelineSummary | null {
  const body = object(raw);
  if (object(body.metadata).matchId !== matchId) return null;
  const teams = timelineTeams(raw);
  if (!teams) return null;
  const frames = object(body.info).frames;
  if (!Array.isArray(frames) || !frames.length) return null;
  const objectives = objectiveEvents(raw, matchId);
  if (!objectives) return null;

  const goldDiffByMinute: number[] = [];
  const kills: TimelineKill[] = [];
  for (const frame of frames) {
    const current = object(frame);
    const participantFrames = object(current.participantFrames);
    if (Object.keys(participantFrames).length !== teams.size) return null;
    let gold100 = 0, gold200 = 0;
    for (const [key, teamId] of teams) {
      const totalGold = object(participantFrames[String(key)]).totalGold;
      if (typeof totalGold !== "number" || !Number.isSafeInteger(totalGold) || totalGold < 0) return null;
      if (teamId === 100) gold100 += totalGold; else gold200 += totalGold;
    }
    goldDiffByMinute.push(gold100 - gold200);

    const events = current.events;
    if (!Array.isArray(events)) return null;
    for (const rawEvent of events) {
      const event = object(rawEvent);
      if (event.type !== "CHAMPION_KILL") continue;
      const { timestamp, killerId, victimId } = event;
      if (typeof timestamp !== "number" || !Number.isSafeInteger(timestamp) || timestamp < 0) return null;
      if (!isId(victimId) || !(killerId === 0 || isId(killerId))) return null;
      const rawAssists = event.assistingParticipantIds ?? [];
      if (!Array.isArray(rawAssists) || !rawAssists.every(isId)) return null;
      const kill: TimelineKill = {
        t: Math.floor(timestamp / 1000), killerId, victimId, assists: [...rawAssists],
      };
      if (event.position !== undefined) {
        const { x, y } = object(event.position);
        if (typeof x !== "number" || typeof y !== "number" || !Number.isFinite(x) || !Number.isFinite(y)) return null;
        kill.x = x; kill.y = y;
      }
      kills.push(kill);
    }
  }
  kills.sort((a, b) => a.t - b.t);
  const roster = detail?.roster ?? [...teams.entries()]
    .map(([participantId, teamId]) => ({ participantId, champion: null, teamId }))
    .sort((a, b) => a.participantId - b.participantId);
  return { v: 1, goldDiffByMinute, kills, objectives, roster, winningTeamId: detail?.winningTeamId ?? null };
}

/**
 * Build the roster map from one Match-V5 detail response. Every field is
 * read from the participant objects themselves (participantId, puuid,
 * teamId, championName are explicit); nothing is inferred from ordering.
 * Returns null when the detail contradicts the timeline's team map or is
 * malformed — the caller then serves the timeline without champion labels.
 */
export function rosterFromDetail(raw: unknown, matchId: string, teams: Map<number, 100 | 200>):
  { roster: TimelineRosterEntry[]; winningTeamId: 100 | 200 } | null {
  const body = object(raw);
  if (object(body.metadata).matchId !== matchId) return null;
  const info = object(body.info);
  const participants = info.participants;
  if (!Array.isArray(participants) || participants.length !== teams.size) return null;
  const roster: TimelineRosterEntry[] = [];
  const seen = new Set<number>();
  for (const entry of participants) {
    const { participantId, teamId, championName } = object(entry);
    if (!isId(participantId) || !isTeam(teamId) || teams.get(participantId) !== teamId ||
        typeof championName !== "string" || !championName || seen.has(participantId)) return null;
    seen.add(participantId);
    roster.push({ participantId, champion: championName, teamId });
  }
  const teamRows = info.teams;
  if (!Array.isArray(teamRows)) return null;
  let winningTeamId: 100 | 200 | null = null;
  for (const entry of teamRows) {
    const { teamId, win } = object(entry);
    if (!isTeam(teamId) || typeof win !== "boolean") return null;
    if (win) {
      if (winningTeamId !== null) return null;
      winningTeamId = teamId;
    }
  }
  if (winningTeamId === null) return null;
  roster.sort((a, b) => a.participantId - b.participantId);
  return { roster, winningTeamId };
}

/**
 * Re-derive the viewer's roster entry from entitlement facts (their champion
 * and whether they won) plus the stored winning team. A champion is unique
 * within a team, so champion + team is an exact match; anything ambiguous
 * yields null rather than a guess.
 */
export function deriveViewer(summary: MatchTimelineSummary, champion: string, win: boolean):
  TimelineRosterEntry | null {
  const candidates = summary.roster.filter(entry => entry.champion === champion);
  if (!candidates.length) return null;
  if (summary.winningTeamId !== null) {
    const teamId = win ? summary.winningTeamId : summary.winningTeamId === 100 ? 200 : 100;
    return candidates.find(entry => entry.teamId === teamId) ?? null;
  }
  return candidates.length === 1 ? candidates[0] : null;
}

function validSummary(value: unknown): MatchTimelineSummary | null {
  const summary = object(value) as Partial<MatchTimelineSummary>;
  if (summary.v !== 1 || !Array.isArray(summary.goldDiffByMinute) || !summary.goldDiffByMinute.length ||
      !summary.goldDiffByMinute.every(n => typeof n === "number" && Number.isSafeInteger(n)) ||
      !Array.isArray(summary.kills) || !Array.isArray(summary.objectives) || !Array.isArray(summary.roster) ||
      !(summary.winningTeamId === null || isTeam(summary.winningTeamId))) return null;
  for (const kill of summary.kills) {
    if (!kill || typeof kill.t !== "number" || !Number.isSafeInteger(kill.t) || kill.t < 0 ||
        !isId(kill.victimId) || !(kill.killerId === 0 || isId(kill.killerId)) ||
        !Array.isArray(kill.assists) || !kill.assists.every(isId)) return null;
  }
  for (const event of summary.objectives) {
    if (!event || typeof event.seconds !== "number" || typeof event.objective !== "string") return null;
  }
  const seen = new Set<number>();
  for (const entry of summary.roster) {
    if (!entry || !isId(entry.participantId) || !isTeam(entry.teamId) ||
        !(entry.champion === null || typeof entry.champion === "string") || seen.has(entry.participantId)) return null;
    seen.add(entry.participantId);
  }
  return summary as MatchTimelineSummary;
}

function available(summary: MatchTimelineSummary, champion: string, win: boolean,
  observedAt: string): MatchTimelineResult {
  const derived = deriveViewer(summary, champion, win);
  return { status: "available", summary,
    viewerParticipantId: derived?.participantId ?? null,
    viewerTeamId: derived?.teamId ?? null, observedAt };
}

async function loadTimeline(id: string, platform: string): Promise<MatchTimelineResult> {
  const { status, body } = await readRiotTimeline(id);
  if (status === 429) return { status: "limited" };
  if (status === 404) return { status: "missing" };
  if (status !== 200) return { status: "unavailable" };
  const teams = timelineTeams(body);
  if (!teams) return { status: "unavailable" };

  // One detail call builds the champion roster from real data. Any failure
  // degrades to a team-only roster; it never blocks the timeline itself.
  let detail: { roster: TimelineRosterEntry[]; winningTeamId: 100 | 200 } | null = null;
  const detailResponse = await readRiotMatchDetail(id);
  if (detailResponse.status === 200) detail = rosterFromDetail(detailResponse.body, id, teams);
  const summary = distillTimeline(body, id, detail);
  if (!summary) return { status: "unavailable" };
  await q`INSERT INTO wp_match_timelines(match_id, platform, summary)
    VALUES (${id}, ${platform}, ${JSON.stringify(summary)}::jsonb)
    ON CONFLICT (match_id) DO NOTHING`.catch(() => []);
  return { status: "available", summary, viewerParticipantId: null, viewerTeamId: null,
    observedAt: new Date().toISOString() };
}

export async function readMatchTimeline(reference: MatchReference, viewer: number | null): Promise<MatchTimelineResult> {
  try {
    // Same entitlement gate as the objective timeline: the named source must
    // resolve for this viewer before any stored or fetched facts are served.
    const entitled = await resolveQuestionMatch(reference, viewer);
    if (!entitled) return { status: "restricted" };
    const { preview } = entitled;
    const id = preview.matchId;

    const rows = await q`SELECT summary, fetched_at FROM wp_match_timelines WHERE match_id=${id}`.catch(() => []);
    const stored = rows.length ? validSummary(rows[0].summary) : null;
    if (stored) {
      const fetchedAt = rows[0].fetched_at;
      const observedAt = fetchedAt instanceof Date ? fetchedAt.toISOString() : String(fetchedAt);
      return available(stored, preview.champion, preview.win, observedAt);
    }

    const inflight = pending.get(id);
    if (inflight) {
      const result = await inflight;
      return result.status === "available"
        ? available(result.summary, preview.champion, preview.win, result.observedAt) : result;
    }
    if (pending.size >= 4) return { status: "limited" };
    const task = loadTimeline(id, matchRegion(id) ?? preview.platform)
      .finally(() => pending.delete(id));
    pending.set(id, task);
    const result = await task;
    return result.status === "available"
      ? available(result.summary, preview.champion, preview.win, result.observedAt) : result;
  } catch { return { status: "unavailable" }; }
}
