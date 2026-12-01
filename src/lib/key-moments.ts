import type { MatchTimelineSummary, TimelineKill, TimelineObjective } from "./match-timeline";

/**
 * Pure Key Moments math over a distilled match timeline. Everything here is
 * factual bookkeeping — kill clusters, gold differences, objective times.
 * Nothing scores a player's decisions and nothing estimates win probability.
 */

export type Fight = {
  startSec: number;
  endSec: number;
  kills: TimelineKill[];
  /** Every participant who killed, died, or assisted in the fight, sorted. */
  participants: number[];
};

function killParticipants(kill: TimelineKill): number[] {
  return kill.killerId > 0 ? [kill.killerId, kill.victimId, ...kill.assists] : [kill.victimId, ...kill.assists];
}

/**
 * Group kills into fights: a kill joins the open fight when it lands within
 * `windowSec` of the fight's latest kill and shares at least one participant
 * with the fight so far. A lone kill is a fight of one (a pick).
 */
export function clusterFights(kills: TimelineKill[], windowSec = 30): Fight[] {
  const sorted = [...kills].sort((a, b) => a.t - b.t);
  const fights: Fight[] = [];
  let open: { kills: TimelineKill[]; participants: Set<number> } | null = null;
  const close = () => {
    if (!open) return;
    fights.push({
      startSec: open.kills[0].t, endSec: open.kills[open.kills.length - 1].t,
      kills: open.kills, participants: [...open.participants].sort((a, b) => a - b),
    });
    open = null;
  };
  for (const kill of sorted) {
    const mine = killParticipants(kill);
    if (open && kill.t - open.kills[open.kills.length - 1].t <= windowSec &&
        mine.some(id => open!.participants.has(id))) {
      open.kills.push(kill);
      for (const id of mine) open.participants.add(id);
    } else {
      close();
      open = { kills: [kill], participants: new Set(mine) };
    }
  }
  close();
  return fights;
}

export type ScoredFight = Fight & {
  killCount: number;
  /** Ranking only: kill count dominates, gold swing breaks toward the bigger swing. */
  score: number;
  /**
   * Change in gold lead over the minute following the fight, from the
   * viewer's team perspective when viewerTeamId is known, otherwise from
   * team 100's perspective (the stored orientation).
   */
  goldSwing: number;
  /** The objective event nearest the fight within ±30s, when one exists. */
  objective: TimelineObjective | null;
  involvesViewer: boolean;
  /** Kills credited to each team (executes, killerId 0, count for neither). */
  teamKills: { blue: number; red: number } | null;
};

function minuteIndex(seconds: number, length: number): number {
  return Math.min(Math.max(Math.floor(seconds / 60), 0), length - 1);
}

export function scoreFights(summary: MatchTimelineSummary,
  opts: { viewerParticipantId?: number | null; viewerTeamId?: 100 | 200 | null } = {}): ScoredFight[] {
  const teamOf = new Map(summary.roster.map(entry => [entry.participantId, entry.teamId]));
  const diff = summary.goldDiffByMinute;
  const sign = opts.viewerTeamId === 200 ? -1 : 1;
  const scored = clusterFights(summary.kills).map((fight): ScoredFight => {
    const swing = diff.length
      ? sign * (diff[minuteIndex(fight.endSec + 60, diff.length)] - diff[minuteIndex(fight.startSec, diff.length)])
      : 0;
    let objective: TimelineObjective | null = null;
    let bestDistance = Infinity;
    for (const event of summary.objectives) {
      if (event.seconds < fight.startSec - 30 || event.seconds > fight.endSec + 30) continue;
      const distance = event.seconds < fight.startSec ? fight.startSec - event.seconds
        : event.seconds > fight.endSec ? event.seconds - fight.endSec : 0;
      if (distance < bestDistance) { bestDistance = distance; objective = event; }
    }
    let teamKills: { blue: number; red: number } | null = null;
    if (summary.roster.length) {
      teamKills = { blue: 0, red: 0 };
      for (const kill of fight.kills) {
        const team = kill.killerId > 0 ? teamOf.get(kill.killerId) : undefined;
        if (team === 100) teamKills.blue += 1;
        else if (team === 200) teamKills.red += 1;
      }
    }
    return { ...fight, killCount: fight.kills.length,
      score: fight.kills.length * 10_000 + Math.min(Math.abs(swing), 9_999),
      goldSwing: swing, objective,
      involvesViewer: opts.viewerParticipantId != null && fight.participants.includes(opts.viewerParticipantId),
      teamKills };
  });
  return scored.sort((a, b) => b.score - a.score || a.startSec - b.startSec);
}

export type DeathReview = {
  t: number;
  killerId: number;
  /** Null when the killer was not a champion (killerId 0, an execute) or the roster has no champion labels. */
  killerChampion: string | null;
  assists: number;
  /** Killer had help (an assist) or the same fight claimed at least two kills for the enemy team. */
  outnumbered: boolean;
  /** Total kills in the fight this death belonged to (1 for a solo pick). */
  fightKillCount: number;
  x?: number;
  y?: number;
  /** Objective events in the 60 seconds after the death — what the map gave up next, stated as fact. */
  cost: { objective: string; side?: "Blue" | "Red"; secondsAfter: number }[];
};

export function deathsFor(summary: MatchTimelineSummary, myParticipantId: number): DeathReview[] {
  const roster = new Map(summary.roster.map(entry => [entry.participantId, entry]));
  const myTeam = roster.get(myParticipantId)?.teamId ?? null;
  const fights = clusterFights(summary.kills);
  const fightOf = new Map<TimelineKill, Fight>();
  for (const fight of fights) for (const kill of fight.kills) fightOf.set(kill, fight);
  return summary.kills.filter(kill => kill.victimId === myParticipantId).map(kill => {
    const fight = fightOf.get(kill);
    const enemyKills = fight ? fight.kills.filter(other =>
      other.killerId > 0 && other.killerId !== myParticipantId &&
      (myTeam === null || roster.get(other.killerId)?.teamId !== myTeam)).length : 0;
    return {
      t: kill.t,
      killerId: kill.killerId,
      killerChampion: kill.killerId > 0 ? roster.get(kill.killerId)?.champion ?? null : null,
      assists: kill.assists.length,
      outnumbered: kill.assists.length >= 1 || enemyKills >= 2,
      fightKillCount: fight?.kills.length ?? 1,
      ...(kill.x !== undefined ? { x: kill.x } : {}),
      ...(kill.y !== undefined ? { y: kill.y } : {}),
      cost: summary.objectives
        .filter(event => event.seconds > kill.t && event.seconds <= kill.t + 60)
        .map(event => ({ objective: event.objective, ...(event.side ? { side: event.side } : {}),
          secondsAfter: event.seconds - kill.t })),
    };
  });
}

export function championFor(summary: MatchTimelineSummary, participantId: number): string | null {
  return summary.roster.find(entry => entry.participantId === participantId)?.champion ?? null;
}
