import { afterAll,beforeAll,expect,it,vi } from "vitest";
vi.mock("@neondatabase/serverless",async()=>({neon:(await import("../../test/postgres")).neonForTests}));
import { postgres } from "../../test/postgres";
import { q } from "./db";
import { saveCore,savedCores,addReflection,removeCore,trialGames,coreRecord,buildReturnMetric } from "./build-trials";

beforeAll(async()=>{
  vi.stubEnv("DATABASE_URL","postgresql://local.invalid/test");
  vi.stubEnv("VERCEL_ENV","development");
  await q`INSERT INTO wp_users(id,email,display_name) VALUES (1,'one@trial.invalid','One'),(2,'two@trial.invalid','Two')`;
  const game={matchId:"NA1_1",champion:"Kayn",gamePatch:"16.24",win:true,items:[3142,2520],queueId:420,playedAt:1796000000000};
  const snapshot={matches:[game,{...game,matchId:"NA1_2",items:[3142]},{...game,matchId:"NA1_3",queueId:0},
    {...game,matchId:"NA1_4",gamePatch:"16.23"},{...game,matchId:"NA1_5",items:null}],historyComplete:true,olderMatches:[game,game,game,game,game,{...game,matchId:"NA1_26"}]};
  await q`INSERT INTO wp_players(puuid,platform,game_name,tag_line,snapshot) VALUES ('p','na1','Player','NA1',${JSON.stringify(snapshot)}::jsonb)`;
  await q`INSERT INTO wp_links(user_id,puuid,is_primary,verified) VALUES (1,'p',true,true),(2,'p',true,false)`;
});
afterAll(async()=>{vi.unstubAllEnvs();await postgres.close();});

it("saves a frozen guide once and exposes it only to its owner",async()=>{
  const id=await saveCore(1,"Kayn","kayn-shadow-assassin");
  expect(await saveCore(1,"Kayn","kayn-shadow-assassin")).toBe(id);
  expect(await saveCore(1,"Kayn","missing")).toBeNull();
  expect((await savedCores(2,null)).cores).toEqual([]);
  expect((await savedCores(1,null)).cores[0]).toMatchObject({id,champion:"Kayn",guide:{items:[3142,2520]},patch:"16.24.1"});
});

it("counts same-patch public final inventories and keeps missing inventories outside the denominator",async()=>{
  const {cores}=await savedCores(1,null);
  const player=await trialGames(1,["Kayn"]);
  expect(player?.matches.map(m=>m.id).sort()).toEqual(["NA1_1","NA1_2","NA1_4","NA1_5"]);
  expect(await trialGames(2,["Kayn"])).toBeNull();
  const record=coreRecord(cores[0],player!.matches);
  expect([record.eligible,record.finished.length,record.wins]).toEqual([2,1,1]);
  expect(record.finished[0].href).toContain("#match-NA1_1");
  await q`UPDATE wp_players SET fetched_at=now()-interval '2 days' WHERE puuid='p'`;
  expect((await trialGames(1,["Kayn"]))?.matches[0].discuss).toBeNull();
});

it("accepts private notes independently of a link and checks attached games and ownership on the server",async()=>{
  const id=(await savedCores(1,null)).cores[0].id;
  const token=crypto.randomUUID();
  expect(await addReflection(2,id,token,"again","",null)).toBe(false);
  expect(await addReflection(1,id,token,"again","","NA1_3")).toBe(false);
  expect(await addReflection(1,id,token,"again","","NA1_26")).toBe(false);
  expect(await addReflection(1,id,token,"again","my note","NA1_1")).toBe(true);
  expect(await addReflection(1,id,token,"again","my note","NA1_1")).toBe(true);
  await q`UPDATE wp_links SET verified=false WHERE user_id=1`;
  expect(await addReflection(1,id,crypto.randomUUID(),"again","","NA1_1")).toBe(false);
  expect(await addReflection(1,id,crypto.randomUUID(),"change","Only for late game",null)).toBe(true);
  await removeCore(2,id);
  const saved=(await savedCores(1,null)).cores[0];
  expect(saved.reflections).toHaveLength(2);
  expect(await buildReturnMetric()).toEqual({eligible:0,returned:0});
  for (let i=0;i<4;i++) await addReflection(1,id,crypto.randomUUID(),"note","Follow-up "+i,null);
  const first=(await savedCores(1,null)).cores[0];
  expect(first.reflections).toHaveLength(5);
  const next=(await savedCores(1,null,{trial:id,before:first.olderNotes!})).cores[0];
  expect(next.reflections.map(r=>r.note)).toEqual(["my note"]);
  await removeCore(1,id);
  expect((await savedCores(1,null)).cores).toEqual([]);
  expect(await q`SELECT count(*)::int AS n FROM wp_build_reflections`).toEqual([{n:0}]);
});

it("reports unique mature savers who returned on a later day within seven days, excluding fixture emails",async()=>{
  await q`INSERT INTO wp_users(id,email,display_name) VALUES (3,'mature@players.localhost','Mature'),(4,'new@players.localhost','New')`;
  const mature=await saveCore(3,"Kayn","kayn-rhaast");
  const excluded=await saveCore(2,"Kayn","kayn-rhaast");
  await saveCore(4,"Kayn","kayn-rhaast");
  await q`UPDATE wp_build_trials SET saved_at=now()-interval '10 days' WHERE id IN (${mature},${excluded})`;
  for (const [uid,id] of [[3,mature!],[2,excluded!]]) {
    await addReflection(uid,id,crypto.randomUUID(),"note","Changed second item",null);
    await q`UPDATE wp_build_reflections SET created_at=now()-interval '6 days' WHERE trial_id=${id}`;
  }
  expect(await buildReturnMetric()).toEqual({eligible:1,returned:1});
});
