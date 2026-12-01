import { afterEach, expect, it, vi } from "vitest";
import { deriveViewer, distillTimeline, readMatchTimeline, rosterFromDetail } from "./match-timeline";
import { resolveQuestionMatch, type ResolvedQuestionMatch } from "./question-match";
import { readRiotMatchDetail, readRiotTimeline } from "./riot";

vi.mock("./riot", () => ({ readRiotTimeline: vi.fn(), readRiotMatchDetail: vi.fn() }));
vi.mock("./question-match", () => ({ resolveQuestionMatch: vi.fn() }));
vi.mock("./db", () => {
  const store = new Map<string, { summary: unknown; fetched_at: Date }>();
  const q = async (strings: TemplateStringsArray, ...values: unknown[]) => {
    const sql = strings.join("?");
    if (sql.includes("FROM wp_match_timelines")) {
      const row = store.get(String(values[0]));
      return row ? [{ summary: row.summary, fetched_at: row.fetched_at }] : [];
    }
    if (sql.includes("INSERT INTO wp_match_timelines")) {
      if (!store.has(String(values[0]))) {
        store.set(String(values[0]), { summary: JSON.parse(String(values[2])), fetched_at: new Date() });
      }
      return [];
    }
    return [];
  };
  return { q };
});
afterEach(() => vi.clearAllMocks());

const reference = { platform: "na1" as const, riotId: "Player#NA1", matchId: "NA1_50" };
const champions = ["Ahri", "Vi", "Nami", "Ashe", "Garen", "Lulu", "Jinx", "Katarina", "Warwick", "Darius"];

function rawTimeline(matchId: string) {
  const participants = champions.map((_, index) => ({ participantId: index + 1, teamId: index < 5 ? 100 : 200 }));
  const frames = [0, 1, 2].map(minute => ({
    timestamp: minute * 60_000,
    participantFrames: Object.fromEntries(champions.map((_, index) => [String(index + 1), {
      totalGold: 250 + minute * (index < 5 ? 275 : 250),
    }])),
    events: minute === 1
      ? [{ type: "CHAMPION_KILL", timestamp: 70_000, killerId: 6, victimId: 1, assistingParticipantIds: [7], position: { x: 5000, y: 6000 } }]
      : minute === 2
        ? [{ type: "ELITE_MONSTER_KILL", monsterType: "DRAGON", killerTeamId: 100, timestamp: 100_000 }]
        : [],
  }));
  return { metadata: { matchId, participants: champions.map((_, i) => `puuid-${i + 1}`) }, info: { participants, frames } };
}

function rawDetail(matchId: string) {
  return { metadata: { matchId }, info: {
    participants: champions.map((championName, index) => ({
      participantId: index + 1, puuid: `puuid-${index + 1}`, teamId: index < 5 ? 100 : 200, championName,
    })),
    teams: [{ teamId: 100, win: true }, { teamId: 200, win: false }],
  } };
}

const entitled = (matchId: string, champion = "Ahri", win = true) => ({
  sourcePuuid: "puuid-1",
  preview: { matchId, champion, win, platform: "na1" },
}) as unknown as ResolvedQuestionMatch;

it("distills gold diff, kills and objectives, and rejects malformed frames wholesale", () => {
  const summary = distillTimeline(rawTimeline("NA1_50"), "NA1_50");
  // Minute gold: team 100 gains a 25-gold-per-player edge each minute.
  expect(summary?.goldDiffByMinute).toEqual([0, 125, 250]);
  expect(summary?.kills).toEqual([{ t: 70, killerId: 6, victimId: 1, assists: [7], x: 5000, y: 6000 }]);
  expect(summary?.objectives).toEqual([{ seconds: 100, objective: "Dragon", side: "Blue" }]);
  expect(summary?.roster[0]).toEqual({ participantId: 1, champion: null, teamId: 100 });
  expect(summary?.winningTeamId).toBeNull();

  expect(distillTimeline(rawTimeline("NA1_50"), "NA1_51")).toBeNull();
  const missingGold = rawTimeline("NA1_50");
  delete (missingGold.info.frames[1].participantFrames as Record<string, unknown>)["4"];
  expect(distillTimeline(missingGold, "NA1_50")).toBeNull();
  const badKill = rawTimeline("NA1_50");
  (badKill.info.frames[1].events[0] as Record<string, unknown>).timestamp = "70000";
  expect(distillTimeline(badKill, "NA1_50")).toBeNull();
});

it("builds the roster from the detail's explicit fields and refuses contradictions", () => {
  const teams = new Map([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(id => [id, id <= 5 ? 100 as const : 200 as const]));
  const built = rosterFromDetail(rawDetail("NA1_50"), "NA1_50", teams);
  expect(built?.winningTeamId).toBe(100);
  expect(built?.roster[5]).toEqual({ participantId: 6, champion: "Lulu", teamId: 200 });
  const conflict = rawDetail("NA1_50");
  (conflict.info.participants[0] as Record<string, unknown>).teamId = 200;
  expect(rosterFromDetail(conflict, "NA1_50", teams)).toBeNull();
});

it("derives the viewer by champion plus winning team, including mirror champions", () => {
  const base = distillTimeline(rawTimeline("NA1_50"), "NA1_50", rosterFromDetail(rawDetail("NA1_50"), "NA1_50",
    new Map([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(id => [id, id <= 5 ? 100 as const : 200 as const]))))!;
  expect(deriveViewer(base, "Ahri", true)?.participantId).toBe(1);
  expect(deriveViewer(base, "Ahri", false)).toBeNull();
  const mirror = { ...base, roster: base.roster.map(entry =>
    entry.participantId === 6 ? { ...entry, champion: "Ahri" } : entry) };
  expect(deriveViewer(mirror, "Ahri", true)?.participantId).toBe(1);
  expect(deriveViewer(mirror, "Ahri", false)?.participantId).toBe(6);
});

it("gates on entitlement, stores on first read and serves the stored summary after", async () => {
  vi.mocked(resolveQuestionMatch).mockResolvedValue(entitled("NA1_50"));
  vi.mocked(readRiotTimeline).mockResolvedValue({ status: 200, body: rawTimeline("NA1_50") });
  vi.mocked(readRiotMatchDetail).mockResolvedValue({ status: 200, body: rawDetail("NA1_50") });
  const first = await readMatchTimeline(reference, 1);
  expect(first.status).toBe("available");
  if (first.status === "available") {
    expect(first.viewerParticipantId).toBe(1);
    expect(first.viewerTeamId).toBe(100);
    expect(first.summary.roster[0].champion).toBe("Ahri");
  }
  const second = await readMatchTimeline(reference, 2);
  expect(second.status).toBe("available");
  if (second.status === "available" && first.status === "available") {
    expect(second.summary).toEqual(first.summary);
    expect(second.viewerParticipantId).toBe(1);
    expect(second.viewerTeamId).toBe(100);
  }
  expect(readRiotTimeline).toHaveBeenCalledTimes(1);
  expect(readRiotMatchDetail).toHaveBeenCalledTimes(1);

  vi.mocked(resolveQuestionMatch).mockResolvedValue(null);
  expect(await readMatchTimeline(reference, 3)).toEqual({ status: "restricted" });
});

it("degrades to a team-only roster when the detail call fails, and maps vendor statuses", async () => {
  const r = { ...reference, matchId: "NA1_52" };
  vi.mocked(resolveQuestionMatch).mockResolvedValue(entitled("NA1_52"));
  vi.mocked(readRiotTimeline).mockResolvedValue({ status: 200, body: rawTimeline("NA1_52") });
  vi.mocked(readRiotMatchDetail).mockResolvedValue({ status: 502, body: null });
  const degraded = await readMatchTimeline(r, 1);
  expect(degraded.status).toBe("available");
  if (degraded.status === "available") {
    expect(degraded.summary.roster.every(entry => entry.champion === null)).toBe(true);
    expect(degraded.viewerParticipantId).toBeNull();
    expect(degraded.viewerTeamId).toBeNull();
    expect(degraded.summary.kills).toHaveLength(1);
  }

  const limited = { ...reference, matchId: "NA1_53" };
  vi.mocked(resolveQuestionMatch).mockResolvedValue(entitled("NA1_53"));
  vi.mocked(readRiotTimeline).mockResolvedValue({ status: 429, body: null });
  expect(await readMatchTimeline(limited, 1)).toEqual({ status: "limited" });
  const missing = { ...reference, matchId: "NA1_54" };
  vi.mocked(resolveQuestionMatch).mockResolvedValue(entitled("NA1_54"));
  vi.mocked(readRiotTimeline).mockResolvedValue({ status: 404, body: null });
  expect(await readMatchTimeline(missing, 1)).toEqual({ status: "missing" });
});
