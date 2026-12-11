import { participantKey } from "./pure";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { MatchParticipantSummary, MatchSummary } from "./pure";

const mocked = vi.hoisted(() => ({ queryRows: vi.fn() }));
vi.mock("./db", () => ({ queryRows: mocked.queryRows }));

import {
  closestRank, loadParticipantRanks, rankForParticipant, OWNER_RANK_KEY,
  type RankCandidate,
} from "./participant-ranks";

const day = 24 * 3600_000;
const t0 = Date.UTC(2026, 10, 20); // Nov 20, 2026

function participant(partial: Partial<MatchParticipantSummary>): MatchParticipantSummary {
  return { champion: "Ashe", ...partial };
}

function match(partial: Partial<MatchSummary>): MatchSummary {
  return {
    matchId: "NA1_1", champion: "Ashe", win: true, kills: 1, deaths: 1, assists: 1,
    cs: 100, durationSec: 1800, queueId: 420, role: "BOTTOM", playedAt: t0, items: [],
    teams: {
      allies: [participant({ isPlayer: true, name: "Owner", tag: "NA1" })],
      opponents: [],
    },
    ...partial,
  };
}

describe("participantKey", () => {
  it("keys on the full Riot ID, lowercased; nameless rows have no key", () => {
    expect(participantKey(participant({ name: "Ally", tag: "WAVE" }))).toBe("ally#wave");
    expect(participantKey(participant({ name: "Ally" }))).toBeNull();
    expect(participantKey(participant({}))).toBeNull();
  });
});

describe("closestRank", () => {
  const gold: RankCandidate = { tier: "GOLD", division: "IV", at: t0 - 10 * day };
  const silver: RankCandidate = { tier: "SILVER", division: "I", at: t0 + 2 * day };

  it("picks the observation closest to the match, in either direction", () => {
    expect(closestRank([gold, silver], t0)).toEqual({ tier: "SILVER", division: "I" });
    expect(closestRank([gold, silver], t0 - 9 * day)).toEqual({ tier: "GOLD", division: "IV" });
  });

  it("breaks an exact tie toward the fresher observation", () => {
    const before: RankCandidate = { tier: "GOLD", division: "II", at: t0 - day };
    const after: RankCandidate = { tier: "GOLD", division: "I", at: t0 + day };
    expect(closestRank([before, after], t0)).toEqual({ tier: "GOLD", division: "I" });
  });

  it("returns null on empty or undated evidence — no rank is invented", () => {
    expect(closestRank([], t0)).toBeNull();
    expect(closestRank([{ tier: "GOLD", division: "I", at: Number.NaN }], t0)).toBeNull();
  });
});

describe("rankForParticipant", () => {
  it("resolves the owner by marker and others by Riot ID; absent stays absent", () => {
    const ranks = new Map([
      [OWNER_RANK_KEY, { tier: "SILVER" as const, division: "I" }],
      ["ally#wave", { tier: "GOLD" as const, division: "IV" }],
    ]);
    expect(rankForParticipant(ranks, participant({ isPlayer: true }))).toEqual({ tier: "SILVER", division: "I" });
    expect(rankForParticipant(ranks, participant({ name: "Ally", tag: "WAVE" }))).toEqual({ tier: "GOLD", division: "IV" });
    expect(rankForParticipant(ranks, participant({ name: "Ghost", tag: "NA1" }))).toBeNull();
    expect(rankForParticipant(undefined, participant({ isPlayer: true }))).toBeNull();
  });
});

describe("loadParticipantRanks", () => {
  beforeEach(() => mocked.queryRows.mockReset());

  it("resolves stored ranks per match, choosing the observation nearest each match date", async () => {
    const roster = {
      allies: [participant({ isPlayer: true, name: "Owner", tag: "NA1" }), participant({ champion: "Nami", name: "Ally", tag: "WAVE" })],
      opponents: [participant({ champion: "Vi", name: "Rival", tag: "NA1" })],
    };
    const older = match({ matchId: "NA1_old", playedAt: t0 - 30 * day, teams: roster });
    const newer = match({ matchId: "NA1_new", playedAt: t0, teams: roster });
    mocked.queryRows
      .mockResolvedValueOnce([
        // wp_players: owner by puuid (current rank, fetched at t0), ally by name.
        { puuid: "owner-puuid", game_name: "Owner", tag_line: "NA1", rank_tier: "SILVER", rank_div: "I", fetched_at: new Date(t0).toISOString() },
        { puuid: "ally-puuid", game_name: "Ally", tag_line: "WAVE", rank_tier: null, rank_div: null, fetched_at: new Date(t0).toISOString() },
        // The rival has never been looked up: no row at all.
      ])
      .mockResolvedValueOnce([
        // wp_rank_history (solo): the ally was Gold IV a month before t0, Gold II near t0.
        { puuid: "ally-puuid", tier: "GOLD", division: "IV", day: "2026-10-21" },
        { puuid: "ally-puuid", tier: "GOLD", division: "II", day: "2026-11-19" },
      ]);
    const ranks = await loadParticipantRanks([older, newer], "na1", "owner-puuid");

    const oldRanks = ranks.get("NA1_old")!;
    expect(oldRanks.get(OWNER_RANK_KEY)).toEqual({ tier: "SILVER", division: "I" }); // owner's only evidence
    expect(oldRanks.get("ally#wave")).toEqual({ tier: "GOLD", division: "IV" }); // nearest the older match
    expect(oldRanks.has("rival#na1")).toBe(false); // never looked up: no rank, no placeholder

    const newRanks = ranks.get("NA1_new")!;
    expect(newRanks.get("ally#wave")).toEqual({ tier: "GOLD", division: "II" }); // nearest the newer match
  });

  it("runs no queries when no match has a stored roster", async () => {
    const ranks = await loadParticipantRanks([match({ teams: undefined })], "na1", "owner-puuid");
    expect(ranks.size).toBe(0);
    expect(mocked.queryRows).not.toHaveBeenCalled();
  });
});
