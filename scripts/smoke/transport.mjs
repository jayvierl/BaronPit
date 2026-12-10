// Private test transport for "next start". The app still uses its production Neon client,
// SQL queries, schema, signed cookies and route handlers. No test hooks are present in src/.
import { createHash } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import championRoster from "../../src/lib/champion-catalog.json" with { type: "json" };
import { clearFixturePhoto, fixturePhotoEnv } from "./photo-scanner.mjs";
import { seedPlayerDepth } from "./profile-depth-fixture.mjs";

const fixtureDsn = "postgresql://fixture:fixture@ep-fixture.invalid/ward_smoke";
if (process.env.DATABASE_URL !== fixtureDsn || !/^[a-f0-9]{64}$/.test(process.env.SMOKE_SESSION || "")) {
  throw new Error("Smoke transport needs the isolated smoke runner.");
}

const db = new PGlite();
// The first feed request can establish its cutoff before the lazy fixture transaction.
const feedSeededAt = new Date(Date.now() - 60_000).toISOString();
// Ballots sit a little older than the feed posts so they never reorder it.
const ballotSeededAt = new Date(Date.now() - 120_000).toISOString();
const realFetch = globalThis.fetch;
const availableChampionIds = new Set(process.env.SMOKE_MATCH_DISCUSSION === "1" ? ["Ashe", "Nami", "Lulu"] : ["Ashe"]);
const allChampions = process.env.SMOKE_FULL_CHAMPION_CATALOG === "1";
const fixtureChampions = Object.fromEntries(championRoster.list
  .filter(champion => allChampions || availableChampionIds.has(champion.id))
  .map(champion => [champion.id, champion]));
fixtureChampions.Ashe = { ...fixtureChampions.Ashe, tags: ["Marksman", "Support"] };
const rawParsers = Object.fromEntries(
  [
    16, 17, 18, 19, 20, 21, 23, 25, 26, 114, 700, 701, 1043, 1082, 1114, 1184, 1700, 2950, 3802, 1000, 1005,
    1007, 1009, 1014, 1015, 1016, 1115, 1185, 1231, 2951, 3807,
  ].map((oid) => [oid, (value) => value]),
);
let seeded = false;

async function seed(tx) {
  const discussionDemo = process.env.SMOKE_MATCH_DISCUSSION === "1";
  const digest = createHash("sha256").update(process.env.SMOKE_SESSION).digest("hex");
  await tx.exec(`
    INSERT INTO wp_users (id,email,display_name,age_band,terms_version,terms_accepted_at,created_at) VALUES
      (501,'viewer@example.invalid','Fixture Viewer','adult','2026-11-26',now(),now()-interval '3 days'),
      (502,'followed@example.invalid','Fixture Teammate','adult','2026-11-26',now(),now()-interval '3 days'),
      (503,'blocked@example.invalid','Fixture Blocked','adult','2026-11-26',now(),now()-interval '3 days'),
      (504,'other@example.invalid','Fixture Other','adult','2026-11-26',now(),now()-interval '3 days');
    INSERT INTO wp_rooms (id,slug,name,description) VALUES(541,'general','General','General discussion');
    INSERT INTO wp_posts (id,author_id,kind,body,room_id,created_at) VALUES
      (521,502,'text','Fixture win condition',541,'${feedSeededAt}'),
      (522,503,'text','Fixture blocked discussion',541,'${feedSeededAt}'),
      (523,504,'text','Fixture offrole question',541,'${feedSeededAt}');
    INSERT INTO wp_posts (id,author_id,kind,body,room_id,created_at,data) VALUES
      (524,502,'poll','Fixture Daily Call',541,'${ballotSeededAt}','{"options":["Fixture call A","Fixture call B","Fixture call C","Fixture call D"]}'),
      (525,502,'poll','Fixture Closed Call',541,'${ballotSeededAt}','{"options":["Fixture call A","Fixture call B","Fixture call C","Fixture call D"]}');
    INSERT INTO wp_daily_calls (day,post_id,title,opens_at,closes_at) VALUES
      (CURRENT_DATE,524,'Fixture Daily Call',now()-interval '1 hour',now()+interval '1 hour'),
      (CURRENT_DATE-1,525,'Fixture Closed Call',now()-interval '2 days',now()-interval '1 day');
    INSERT INTO wp_comments (id,post_id,author_id,body,created_at) VALUES
      (531,521,502,'Fixture followup','${feedSeededAt}'),
      (532,521,503,'Fixture blocked reply','${feedSeededAt}'),
      (550,521,501,'Fixture avatar reply','${feedSeededAt}');
    INSERT INTO wp_follows(follower_id,followee_id) VALUES (501,502);
    INSERT INTO wp_blocks(blocker_id,blocked_id) VALUES (503,501);
  `);
  if (process.env.SMOKE_FEED_PAGES === "1") {
    await tx.exec(`INSERT INTO wp_posts(id,author_id,kind,body,room_id,created_at)
      SELECT 1000+i,502,'text','Earlier conversation ' || i,541,now()-interval '60 days'-(i*interval '1 minute')
      FROM generate_series(1,39) i`);
  }
  if (discussionDemo) {
    await tx.exec(`INSERT INTO wp_users (id,email,display_name,age_band,terms_version,terms_accepted_at,created_at) VALUES
      (551,'demo-river@example.invalid','Demo River','adult','2026-11-26',now(),now()-interval '3 days'),
      (552,'demo-lane@example.invalid','Demo Lane','adult','2026-11-26',now(),now()-interval '3 days')`);
  }
  await tx.query(
    "INSERT INTO wp_sessions(user_id,token_hash,expires_at) VALUES($1,$2,now()+interval '1 hour')",
    [discussionDemo ? 551 : 501, digest],
  );
  const helperDigest = createHash("sha256").update(process.env.SMOKE_HELPER_SESSION).digest("hex");
  await tx.query(
    "INSERT INTO wp_sessions(user_id,token_hash,expires_at) VALUES($1,$2,now()+interval '1 hour')",
    [discussionDemo ? 552 : 502, helperDigest],
  );
  // An already-expired sign-in link for the expired-link smoke journey. The
  // token is fixture-known ("e7" x32) so the run can present it; only its
  // sha256 hash is stored, exactly like a real issued link.
  await tx.query(
    "INSERT INTO wp_magic_links(email,token_hash,expires_at) VALUES($1,$2,now()-interval '1 minute')",
    ["viewer@example.invalid", createHash("sha256").update("e7".repeat(32)).digest("hex")],
  );
  const snapshot = {
    games: 1,
    wins: 1,
    losses: 0,
    kda: 9,
    mainChamp: "Ashe",
    roles: { BOTTOM: 1 },
    champPool: [{ champion: "Ashe", games: 1, wins: 1, kda: 9 }],
    matches: [
      {
        matchId: "NA1_999999",
        champion: "Ashe",
        win: true,
        kills: 6,
        deaths: 1,
        assists: 3,
        cs: 160,
        durationSec: 1900,
        playedAt: Date.parse(feedSeededAt),
        queueId: 420,
        role: "BOTTOM",
        items: [],
        teammates: [{ champion: "Nami", name: "Fixture Support", tag: "WAVE" }],
      },
    ],
  };
  await tx.query(
    `INSERT INTO wp_players(puuid,platform,game_name,tag_line,profile_icon,rank_tier,rank_div,rank_lp,rank_wins,rank_losses,snapshot)
    VALUES ('fixture-owner','na1','Fixture Archer','NA1',17,'GOLD','IV',23,62,38,$1::jsonb)`,
    [JSON.stringify(snapshot)],
  );
  await tx.exec(
    "INSERT INTO wp_links(user_id,puuid,is_primary,verified) VALUES(502,'fixture-owner',true,false)",
  );
  // This verified player has a 30-game ranked record and a different, mixed-queue recent sample.
  const supportSnapshot = {
    games: 3, wins: 2, losses: 1, kda: 9, mainChamp: "Nami",
    roles: { UTILITY: 2, JUNGLE: 1 },
    champPool: [{ champion: "Nami", games: 2, wins: 1, kda: 9 }, { champion: "Vi", games: 1, wins: 1, kda: 9 }],
    rankedEntries: [
      { queueType: "RANKED_SOLO_5x5", tier: "PLATINUM", rank: "III", leaguePoints: 64, wins: 16, losses: 4 },
      { queueType: "RANKED_FLEX_SR", tier: "SILVER", rank: "IV", leaguePoints: 11, wins: 1, losses: 9 },
    ],
    matches: [
      { ...snapshot.matches[0], champion: "Nami", role: "UTILITY",
        teammates: [{ champion: "Ashe", name: "Fixture Archer", tag: "NA1" }] },
      { ...snapshot.matches[0], matchId: "NA1_777002", champion: "Nami", role: "UTILITY", queueId: 400,
        playedAt: Date.now() - 3_600_000, win: false, teammates: [] },
      { ...snapshot.matches[0], matchId: "NA1_777001", champion: "Vi", role: "JUNGLE", queueId: 440,
        playedAt: Date.now() - 7_200_000, teammates: [] },
    ],
  };
  await tx.query(
    `INSERT INTO wp_players(puuid,platform,game_name,tag_line,rank_tier,rank_div,rank_lp,rank_wins,rank_losses,snapshot)
    VALUES ('fixture-support','na1','Fixture Support','WAVE','PLATINUM','III',64,16,4,$1::jsonb)`,
    [JSON.stringify(supportSnapshot)],
  );
  await tx.exec("INSERT INTO wp_links(user_id,puuid,is_primary,verified) VALUES(504,'fixture-support',true,true)");
  // Two stored identities share one game name on na1: the name-only lookup
  // journeys exercise the disambiguation chooser against them. Their
  // snapshots hold no games, so they add nothing to any aggregate sample.
  const emptySnapshot = { games: 0, wins: 0, losses: 0, kda: 0, roles: {}, champPool: [], matches: [] };
  await tx.query(
    `INSERT INTO wp_players(puuid,platform,game_name,tag_line,rank_tier,rank_div,rank_lp,rank_wins,rank_losses,snapshot)
    VALUES ('fixture-twin-one','na1','Twin Lantern','ONE','SILVER','II',40,10,10,$1::jsonb),
           ('fixture-twin-two','na1','Twin Lantern','TWO','BRONZE','I',15,4,12,$1::jsonb)`,
    [JSON.stringify(emptySnapshot)],
  );
  // A snapshot stored 30 minutes ago is past the 10-minute freshness window:
  // the profile-perf journeys exercise stale-while-revalidate against it.
  // Riot has no stub for this player, so any live refresh attempt fails —
  // which is exactly what lets the journeys tell "served from storage, refresh
  // deferred" apart from "refresh attempted and failed".
  const veteranSnapshot = {
    games: 1, wins: 1, losses: 0, kda: 7.5, mainChamp: "Jinx",
    roles: { BOTTOM: 1 },
    champPool: [{ champion: "Jinx", games: 1, wins: 1, kda: 7.5 }],
    rankedEntries: [
      { queueType: "RANKED_SOLO_5x5", tier: "DIAMOND", rank: "I", leaguePoints: 75, wins: 30, losses: 20 },
    ],
    matches: [
      { matchId: "NA1_888001", champion: "Jinx", win: true, kills: 9, deaths: 2, assists: 6, cs: 230,
        durationSec: 1750, playedAt: Date.now() - 31 * 60_000, queueId: 420, role: "BOTTOM", items: [], teammates: [] },
    ],
  };
  await tx.query(
    `INSERT INTO wp_players(puuid,platform,game_name,tag_line,rank_tier,rank_div,rank_lp,rank_wins,rank_losses,snapshot,fetched_at)
    VALUES ('fixture-veteran','na1','Fixture Veteran','OLD','DIAMOND','I',75,30,20,$1::jsonb, now() - interval '30 minutes')`,
    [JSON.stringify(veteranSnapshot)],
  );
  await seedPlayerDepth(tx);
  if (process.env.SMOKE_WORKFLOWS === "1") {
    await tx.exec("INSERT INTO wp_links(user_id,puuid,is_primary,verified) VALUES(551,'fixture-profile-depth',true,true)");
    await tx.exec(`INSERT INTO wp_players(puuid,platform,game_name,tag_line) VALUES
      ('fixture-jade-na','na1','Jade Lantern','TEST'), ('fixture-jade-eu','euw1','Jade Lantern','WEST')`);
  }
}

async function query(tx, statement) {
  const result = await tx.query(statement.query, statement.params, { rowMode: "array", parsers: rawParsers });
  return {
    command: statement.query.trim().split(/\s/)[0].toUpperCase(),
    rows: result.rows,
    fields: result.fields,
    rowCount: result.affectedRows ?? result.rows.length,
  };
}

globalThis.fetch = async function fixtureFetch(input, init) {
  const req = new Request(input, init);
  const url = new URL(req.url);
  if (url.href === "https://api.resend.com/emails" && process.send && process.env.RESEND_API_KEY === "fixture-only") {
    const { to, text } = await req.json();
    const link = text.split("\n").find(line => line.startsWith(process.env.SMOKE_ORIGIN + "/signin/confirm#"));
    const code = text.match(/^([0-9]{6})$/m)?.[1];
    if (!link || !code || !to.endsWith("@example.invalid")) throw new Error("Unexpected fixture sign-in email");
    process.send({ type: "fixture-mail", to, link, code });
    return Response.json({ id: "local-fixture-mail" });
  }
  if (req.url === fixturePhotoEnv.PROFILE_PHOTO_SCANNER_URL) return clearFixturePhoto(req);
  if (req.headers.get("neon-connection-string") === fixtureDsn && url.pathname === "/sql") {
    if (process.env.SMOKE_STORAGE_OFFLINE === "1") return new Response("Storage unavailable", {status: 503});
    try {
      const input = await req.json();
      if (!Array.isArray(input.queries)) return Response.json(await query(db, input));
      const results = await db.transaction(async (tx) => {
        const output = [];
        for (const statement of input.queries) output.push(await query(tx, statement));
        if (
          !seeded &&
          input.queries.some(
            (s) => s.query.includes("schema_revision") && s.query.includes("INSERT INTO wp_meta"),
          )
        ) {
          await seed(tx);
          seeded = true;
        }
        return output;
      });
      return Response.json({ results });
    } catch (error) {
      return Response.json({ message: error.message, code: error.code ?? "XX000" }, { status: 400 });
    }
  }
  if (url.origin === "https://americas.api.riotgames.com" && url.pathname === "/lol/match/v5/matches/NA1_910000/timeline") {
    // Wave 2 fixture timeline: 27 minute frames with participant gold, one
    // clustered teamfight (10:00), one objective fight at the dragon (12:34),
    // and two deaths of participant 1 (10:00 outnumbered, 15:00 solo with a
    // tower falling 40s later). The dragon/baron events keep the timestamps
    // the objective-timeline demo journey asserts (12:34 Blue, 24:15).
    const kill = (timestamp, killerId, victimId, assistingParticipantIds = []) =>
      ({ type: "CHAMPION_KILL", timestamp, killerId, victimId, assistingParticipantIds, position: { x: 7000, y: 7000 } });
    const eventsByFrame = new Map([
      [10, [kill(600000, 6, 1, [7, 8]), kill(606000, 7, 3), kill(614000, 2, 6), kill(622000, 8, 4, [9]), kill(629000, 5, 8, [2])]],
      [12, [kill(738000, 3, 9, [1]), kill(746000, 10, 2),
        { type: "ELITE_MONSTER_KILL", monsterType: "DRAGON", killerTeamId: 100, timestamp: 754000 }]],
      [15, [kill(900000, 9, 1),
        { type: "BUILDING_KILL", buildingType: "TOWER_BUILDING", teamId: 100, timestamp: 940000 }]],
      [24, [{ type: "ELITE_MONSTER_KILL", monsterType: "BARON_NASHOR", killerTeamId: 200, timestamp: 1455000 }]],
    ]);
    const frames = Array.from({ length: 27 }, (_, minute) => ({
      timestamp: minute * 60000,
      participantFrames: Object.fromEntries(Array.from({ length: 10 }, (_, index) => {
        const participant = index + 1;
        const teamBonus = participant <= 5 ? Math.max(0, 150 - Math.max(0, minute - 10) * 12) : Math.max(0, minute - 10) * 16;
        return [String(participant), { totalGold: 250 + minute * 262 + participant * 9 + teamBonus }];
      })),
      events: eventsByFrame.get(minute) ?? [],
    }));
    return Response.json({ metadata: { matchId: "NA1_910000", participants: ["fixture-profile-depth",
      ...Array.from({ length: 9 }, (_, i) => `fixture-p${i + 2}`)] },
      info: { participants: Array.from({ length: 10 }, (_, index) => ({
        participantId: index + 1, teamId: index < 5 ? 100 : 200 })), frames } });
  }
  if (url.origin === "https://americas.api.riotgames.com" && url.pathname === "/lol/match/v5/matches/NA1_910000") {
    // Match-V5 detail for the Wave 2 roster map: participant 1 is the seeded
    // depth player (Nami, team 100); champions mirror the stored snapshot.
    const champions = ["Nami", "Ashe", "Ahri", "Amumu", "Garen", "Lulu", "Jinx", "Katarina", "Warwick", "Darius"];
    return Response.json({ metadata: { matchId: "NA1_910000", participants: ["fixture-profile-depth",
      ...Array.from({ length: 9 }, (_, i) => `fixture-p${i + 2}`)] },
      info: { participants: champions.map((championName, index) => ({
        participantId: index + 1, puuid: index === 0 ? "fixture-profile-depth" : `fixture-p${index + 1}`,
        teamId: index < 5 ? 100 : 200, championName })),
        teams: [{ teamId: 100, win: true }, { teamId: 200, win: false }] } });
  }
  // A first-ever lookup, fully stubbed: "Fixture Rookie" has no wp_players
  // row, so the profile-perf journeys can watch the page stream — identity
  // from the cheap account/summoner calls first, the match history only once
  // the deliberately delayed match detail lands.
  if (url.origin === "https://americas.api.riotgames.com" &&
      decodeURIComponent(url.pathname) === "/riot/account/v1/accounts/by-riot-id/Fixture Rookie/ROOK") {
    return Response.json({ puuid: "fixture-rookie", gameName: "Fixture Rookie", tagLine: "ROOK" });
  }
  if (url.origin === "https://na1.api.riotgames.com" &&
      url.pathname === "/lol/summoner/v4/summoners/by-puuid/fixture-rookie") {
    return Response.json({ summonerLevel: 42, profileIconId: 7 });
  }
  if (url.origin === "https://na1.api.riotgames.com" &&
      url.pathname === "/lol/league/v4/entries/by-puuid/fixture-rookie") {
    return Response.json([
      { queueType: "RANKED_SOLO_5x5", tier: "SILVER", rank: "II", leaguePoints: 40, wins: 10, losses: 10 },
    ]);
  }
  if (url.origin === "https://americas.api.riotgames.com" &&
      url.pathname === "/lol/match/v5/matches/by-puuid/fixture-rookie/ids") {
    return Response.json(["NA1_880001"]);
  }
  if (url.origin === "https://americas.api.riotgames.com" && url.pathname === "/lol/match/v5/matches/NA1_880001") {
    await new Promise(resolve => setTimeout(resolve, 400));
    const participant = (puuid, name, championName, teamId, teamPosition, win, line) => ({
      puuid, riotIdGameName: name, riotIdTagline: "MATE", championName, teamId, teamPosition, win,
      kills: line[0], deaths: line[1], assists: line[2], totalMinionsKilled: 150, neutralMinionsKilled: 10,
      goldEarned: 12000, totalDamageDealtToChampions: 15000, totalDamageTaken: 11000, champLevel: 15,
      summoner1Id: 4, summoner2Id: 12, visionScore: 18,
      item0: 3031, item1: 3094, item2: 3006, item3: 0, item4: 0, item5: 0, item6: 3363,
    });
    const allies = [["Ashe", "TOP", [4, 3, 8]], ["Amumu", "JUNGLE", [3, 4, 11]], ["Ahri", "MIDDLE", [7, 2, 6]], ["Lulu", "UTILITY", [1, 3, 14]]];
    const enemies = [["Garen", "TOP", [3, 5, 4]], ["Warwick", "JUNGLE", [4, 6, 5]], ["Katarina", "MIDDLE", [6, 7, 3]], ["Lux", "BOTTOM", [5, 6, 6]], ["Darius", "UTILITY", [2, 8, 5]]];
    const participants = [
      { puuid: "fixture-rookie", riotIdGameName: "Fixture Rookie", riotIdTagline: "ROOK", championName: "Jinx",
        teamId: 100, teamPosition: "BOTTOM", win: true, kills: 8, deaths: 2, assists: 9,
        totalMinionsKilled: 210, neutralMinionsKilled: 12, goldEarned: 13500,
        totalDamageDealtToChampions: 21000, totalDamageTaken: 12000, champLevel: 16,
        summoner1Id: 4, summoner2Id: 12, visionScore: 24,
        item0: 3031, item1: 3094, item2: 3006, item3: 0, item4: 0, item5: 0, item6: 3363 },
      ...allies.map(([championName, teamPosition, line], i) => participant(`fixture-r${i + 1}`, `Rookie Ally ${i + 1}`, championName, 100, teamPosition, true, line)),
      ...enemies.map(([championName, teamPosition, line], i) => participant(`fixture-r${i + 5}`, `Rookie Foe ${i + 1}`, championName, 200, teamPosition, false, line)),
    ];
    const endedAt = Date.now() - 3_600_000;
    return Response.json({
      metadata: { matchId: "NA1_880001", participants: participants.map(p => p.puuid) },
      info: {
        gameDuration: 1750, queueId: 420, gameVersion: "16.23.1", mapId: 11,
        gameStartTimestamp: endedAt - 1_750_000, gameEndTimestamp: endedAt,
        teams: [
          { teamId: 100, objectives: { champion: { kills: 23 }, baron: { kills: 1 }, dragon: { kills: 2 }, tower: { kills: 8 } } },
          { teamId: 200, objectives: { champion: { kills: 20 }, baron: { kills: 0 }, dragon: { kills: 1 }, tower: { kills: 3 } } },
        ],
        participants,
      },
    });
  }
  // The one account Riot has never heard of: the bare-name not-found journey
  // needs a real 404 from Account-V1, not a transport error.
  if (url.origin === "https://americas.api.riotgames.com" &&
      decodeURIComponent(url.pathname) === "/riot/account/v1/accounts/by-riot-id/Ghost Lantern/NA1") {
    return Response.json({ status: { status_code: 404, message: "Data not found" } }, { status: 404 });
  }
  if (url.hostname === "ddragon.leagueoflegends.com") {
    if (url.pathname === "/api/versions.json") return Response.json(["16.23.1"]);
    if (url.pathname === "/cdn/16.23.1/data/en_US/champion/Ashe.json")
      return Response.json({ version: "16.23.1", data: { Ashe: {
        id: "Ashe", passive: { name: "Frost Shot", description: "A fixture slow." },
        spells: ["Ranger’s Focus", "Volley", "Hawkshot", "Enchanted Crystal Arrow"].map(name => ({ name, description: "Fixture ability description." })),
      } } });
    if (url.pathname === "/cdn/16.23.1/data/en_US/champion.json")
      return Response.json({ data: fixtureChampions });
  }
  if (url.origin === process.env.SMOKE_ORIGIN) return realFetch(input, init);
  throw new Error("A fixture attempted an unconfigured external request.");
};
