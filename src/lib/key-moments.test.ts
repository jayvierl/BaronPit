import { expect, it } from "vitest";
import { clusterFights, deathsFor, scoreFights } from "./key-moments";
import type { MatchTimelineSummary, TimelineKill } from "./match-timeline";

const roster = [
  ...[1, 2, 3, 4, 5].map(participantId => ({ participantId, champion: `Champ${participantId}`, teamId: 100 as const })),
  ...[6, 7, 8, 9, 10].map(participantId => ({ participantId, champion: `Champ${participantId}`, teamId: 200 as const })),
];
const kill = (t: number, killerId: number, victimId: number, assists: number[] = []): TimelineKill =>
  ({ t, killerId, victimId, assists });
const summary = (partial: Partial<MatchTimelineSummary>): MatchTimelineSummary => ({
  v: 1, goldDiffByMinute: [], kills: [], objectives: [], roster, winningTeamId: 100, ...partial,
});

it("clusters kills that chain within 30 seconds through shared participants", () => {
  const fights = clusterFights([
    kill(150, 7, 3),          // shares 7 with the open fight, 25s after its last kill
    kill(100, 6, 1, [7]),     // opens the fight
    kill(125, 2, 6),          // shares 6, extends the chain
    kill(181, 8, 4),          // 31s after the last kill: a new fight even with fresh participants
    kill(400, 9, 5),          // unrelated pick
  ]);
  expect(fights.map(fight => [fight.startSec, fight.endSec, fight.kills.length])).toEqual([
    [100, 150, 3], [181, 181, 1], [400, 400, 1],
  ]);
  expect(fights[0].participants).toEqual([1, 2, 3, 6, 7]);
});

it("does not merge simultaneous kills that share no participant", () => {
  const fights = clusterFights([kill(100, 6, 1), kill(105, 9, 4)]);
  expect(fights).toHaveLength(2);
});

it("scores fights biggest-first with objective tags, team kills and a viewer-perspective swing", () => {
  const data = summary({
    goldDiffByMinute: [0, 0, 1000, -500, -500, -500],
    kills: [
      kill(130, 6, 1, [7]), kill(140, 7, 2), kill(150, 3, 6), // 3-kill fight at 2:10-2:30
      kill(260, 9, 4),                                        // solo pick at 4:20
    ],
    objectives: [{ seconds: 165, objective: "Dragon", side: "Red" }],
  });
  const [first, second] = scoreFights(data, { viewerParticipantId: 3, viewerTeamId: 100 });
  expect(first.killCount).toBe(3);
  expect(first.objective).toEqual({ seconds: 165, objective: "Dragon", side: "Red" });
  expect(first.involvesViewer).toBe(true);
  expect(first.teamKills).toEqual({ blue: 1, red: 2 });
  // Swing reads the diff at the fight's start minute (+1000 at 2:00) against
  // the minute after it ends (-500 at 3:00): a 1500-gold swing to team 200.
  expect(first.goldSwing).toBe(-1500);
  expect(second.killCount).toBe(1);
  expect(second.objective).toBeNull();
  const flipped = scoreFights(data, { viewerTeamId: 200 });
  expect(flipped[0].goldSwing).toBe(1500);
});

it("reviews deaths factually: assists and multi-kill fights mark outnumbered, objectives within 60s are the cost", () => {
  const data = summary({
    kills: [
      kill(100, 6, 1, [7]),       // my death with an assist, inside a 2-kill enemy fight
      kill(110, 8, 7),            // second enemy kill in the same cluster (victim assisted the first)
      kill(500, 9, 1),            // solo death, no assist, its own fight
      kill(800, 0, 1),            // executed
    ],
    objectives: [
      { seconds: 150, objective: "Dragon", side: "Red" },   // 50s after the first death
      { seconds: 561, objective: "Tower", side: "Red" },    // 61s after the second death: not counted
      { seconds: 559, objective: "Rift Herald", side: "Red" }, // 59s after: counted
    ],
  });
  const deaths = deathsFor(data, 1);
  expect(deaths).toHaveLength(3);
  expect(deaths[0]).toMatchObject({ t: 100, killerChampion: "Champ6", assists: 1, outnumbered: true, fightKillCount: 2 });
  expect(deaths[0].cost).toEqual([{ objective: "Dragon", side: "Red", secondsAfter: 50 }]);
  expect(deaths[1]).toMatchObject({ t: 500, killerChampion: "Champ9", assists: 0, outnumbered: false, fightKillCount: 1 });
  expect(deaths[1].cost).toEqual([{ objective: "Rift Herald", side: "Red", secondsAfter: 59 }]);
  expect(deaths[2]).toMatchObject({ t: 800, killerId: 0, killerChampion: null, outnumbered: false });
});
