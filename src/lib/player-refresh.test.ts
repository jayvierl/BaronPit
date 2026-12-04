import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { lookupPlayerIdentity, refreshPlayerSnapshot, type PlayerSnapshot } from "./riot";

const mocked = vi.hoisted(() => ({ q: vi.fn(), queryRows: vi.fn(async () => []) }));
vi.mock("./db", () => ({ ...mocked, dbAvailable: () => true }));

const row = (fetched_at: Date) => ({
  platform: "na1",
  puuid: "ref",
  game_name: "Fixture",
  tag_line: "NA1",
  summoner_level: 25,
  profile_icon: 3,
  fetched_at,
  snapshot: {
    matches: [],
    champPool: [],
    roles: {},
    kda: 0,
    games: 0,
    wins: 0,
    losses: 0,
  } satisfies PlayerSnapshot,
});
const staleRow = () => row(new Date(Date.now() - 30 * 60_000));
const freshRow = () => row(new Date());

const sqlOf = (strings: TemplateStringsArray) => strings.join(" ");
let claimResult: unknown[] = [{ bucket: "claimed" }];
let cacheRows: unknown[] = [];
let profileRows: unknown[] = [];

let fixtureKey = 0;
beforeEach(() => {
  vi.stubEnv("RIOT_API_KEY", `dev-fixture-${++fixtureKey}`);
  claimResult = [{ bucket: "claimed" }];
  cacheRows = [];
  profileRows = [];
  mocked.q.mockReset();
  mocked.q.mockImplementation(async (strings: TemplateStringsArray) => {
    const sql = sqlOf(strings);
    if (sql.includes("INSERT INTO wp_action_windows")) return claimResult;
    if (sql.includes("WITH profile AS")) return profileRows;
    if (sql.includes("FROM wp_players")) return cacheRows;
    return [];
  });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("refreshPlayerSnapshot (stale-while-revalidate background refresh)", () => {
  it("does nothing when the stored snapshot is still fresh", async () => {
    cacheRows = [freshRow()];
    const transport = vi.fn();
    vi.stubGlobal("fetch", transport);
    await refreshPlayerSnapshot("na1", "Fixture", "NA1");
    expect(transport).not.toHaveBeenCalled();
    const claims = mocked.q.mock.calls.filter(([strings]) => sqlOf(strings).includes("INSERT INTO wp_action_windows"));
    expect(claims).toHaveLength(0);
    expect(sqlOf(mocked.q.mock.calls[0][0])).toMatch(/^SELECT puuid, fetched_at FROM wp_players/);
  });

  it("does nothing when no snapshot exists", async () => {
    cacheRows = [];
    const transport = vi.fn();
    vi.stubGlobal("fetch", transport);
    await refreshPlayerSnapshot("na1", "Fixture", "NA1");
    expect(transport).not.toHaveBeenCalled();
  });

  it("skips the fetch when another instance holds the refresh lease", async () => {
    cacheRows = [staleRow()];
    claimResult = [];
    const transport = vi.fn();
    vi.stubGlobal("fetch", transport);
    await refreshPlayerSnapshot("na1", "Fixture", "NA1");
    expect(transport).not.toHaveBeenCalled();
  });

  it("runs the ordinary profile lookup when the snapshot is stale and the lease is claimed", async () => {
    cacheRows = [staleRow()];
    profileRows = [staleRow()];
    const transport = vi.fn(async (url: string) => {
      if (url.includes("/riot/account/")) return new Response(null, { status: 404 });
      throw new Error("unexpected fetch " + url);
    });
    vi.stubGlobal("fetch", transport);
    await refreshPlayerSnapshot("na1", "Fixture", "NA1");
    expect(transport).toHaveBeenCalledTimes(1);
    expect(String(transport.mock.calls[0][0])).toContain("/riot/account/v1/accounts/by-riot-id/Fixture/NA1");
  });
});

describe("lookupPlayerIdentity (cheap first-lookup phase)", () => {
  it("answers from a stored snapshot with no Riot call", async () => {
    profileRows = [freshRow()];
    const transport = vi.fn();
    vi.stubGlobal("fetch", transport);
    const result = await lookupPlayerIdentity("na1", "Fixture", "NA1");
    expect(result).toEqual({
      ok: true,
      identity: { puuid: "ref", platform: "na1", gameName: "Fixture", tagLine: "NA1", summonerLevel: 25, profileIcon: 3 },
    });
    expect(transport).not.toHaveBeenCalled();
  });

  it("reports not_found from the account call alone", async () => {
    profileRows = [{}];
    const transport = vi.fn(async () => new Response(null, { status: 404 }));
    vi.stubGlobal("fetch", transport);
    expect(await lookupPlayerIdentity("na1", "Ghost", "NA1")).toEqual({ ok: false, code: "not_found" });
    expect(transport).toHaveBeenCalledTimes(1);
  });

  it("resolves identity from account + summoner only — no league or match calls", async () => {
    profileRows = [{}];
    const transport = vi.fn(async (url: string) => {
      if (url.includes("/riot/account/")) return Response.json({ puuid: "new-player", gameName: "Rookie", tagLine: "ROOK" });
      if (url.includes("/summoner/")) return Response.json({ summonerLevel: 42, profileIconId: 7 });
      throw new Error("identity phase must not fetch " + url);
    });
    vi.stubGlobal("fetch", transport);
    const result = await lookupPlayerIdentity("na1", "Rookie", "ROOK");
    expect(result).toEqual({
      ok: true,
      identity: { puuid: "new-player", platform: "na1", gameName: "Rookie", tagLine: "ROOK", summonerLevel: 42, profileIcon: 7 },
    });
    expect(transport).toHaveBeenCalledTimes(2);
  });

  it("reports key_unavailable when no Riot key is configured", async () => {
    vi.stubEnv("RIOT_API_KEY", "");
    profileRows = [{}];
    const transport = vi.fn();
    vi.stubGlobal("fetch", transport);
    expect(await lookupPlayerIdentity("na1", "Rookie", "ROOK")).toEqual({ ok: false, code: "key_unavailable" });
    expect(transport).not.toHaveBeenCalled();
  });
});
