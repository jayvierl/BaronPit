import { describe, expect, it, vi, afterEach, beforeEach } from "vitest";
const riot = vi.hoisted(() => ({championCatalog:vi.fn(),confirmedPatch:vi.fn(),getCachedPlayer:vi.fn()}));
const match = vi.hoisted(() => ({ resolveQuestionMatch: vi.fn() }));
vi.mock("./riot", () => riot);
vi.mock("./question-match", () => match);
import { preparePost, scoreSubmission } from "./post-input";
import { BARON_CALL_OPTIONS } from "./poll";
afterEach(() => {vi.clearAllMocks();vi.unstubAllGlobals();});
describe("public post payloads", () => {
  it("discards unrecognised fields and checks every poll answer", async () => {
    const post = await preparePost({kind:"poll",body:"Pick a build",data:{options:[" One ", "Two"],unsafe:"skip"}});
    expect(post).toMatchObject({ok:true,fields:["Pick a build","One","Two"],data:{options:["One","Two"]}});
    if (post.ok) expect(post.data).not.toHaveProperty("unsafe");
    expect(scoreSubmission(["A normal question","kill yourself"],false).action).toBe("block");
  });
  it("rejects malformed types, duplicate choices and arbitrary room ids",async()=>{
    for (const options of [[{},1], ["Same","same"], ["","hi"]]) {
      expect((await preparePost({kind:"poll",body:"What's next?",data:{options}})).ok).toBe(false);
    }
    expect((await preparePost({kind:"text",body:"Hello",roomId:-2})).ok).toBe(false);
    expect(await preparePost({kind:"text",body:"Hello",data:{url:"external"}})).toMatchObject({ok:true,data:{}});
  });
  it("keeps only a boolean Baron call on a poll with the original choices in order", async () => {
    const poll = {kind: "poll" as const, body: "Which call fits this replay?"};
    const options = [...BARON_CALL_OPTIONS];
    const result = await preparePost({...poll, data: {call: true, options, owner: "extra"}});
    expect(result.ok && result.data).toEqual({options, call: true});
    expect(result.ok && result.fields).toEqual([poll.body, ...options]);
    const ordinary = await preparePost({...poll, data: {call: "true", options}});
    expect(ordinary.ok && ordinary.data).toEqual({options});
    expect((await preparePost({...poll, data: {call: true, options: [...options].reverse()}})).ok).toBe(false);
    const text = await preparePost({...poll, kind: "text", data: {call: true, options}});
    expect(text.ok && text.data).toEqual({});
  });
  it("only stamps builds using the confirmed patch and current champion and item catalogs",async()=>{
    riot.confirmedPatch.mockResolvedValue("16.23.1");
    riot.championCatalog.mockResolvedValue({current:true,patch:"16.23.1",list:[{name:"Ashe",id:"Ashe"}]});
    vi.stubGlobal("fetch",async()=>Response.json({data:{"3006":{name:"Boots"}}}));
    const data = {champion:"ashe",items:[3006],offMeta:true,keystoneId:8465,keystone:{id:1,name:"Injected"}};
    const draft = {kind:"build" as const,body:"Early boots"};
    expect(await preparePost({...draft,data:{...data,patch:"16.23.1"}})).toMatchObject({ok:true,data:{patch:"16.23.1",champion:"Ashe",offMeta:true,keystone:{id:8465,name:"Guardian"}}});
    expect(await preparePost({...draft,data})).toMatchObject({ok:true,data:{patch:"16.23.1"}});
    expect(await preparePost({...draft,data:{...data,patch:"35.9"}})).toMatchObject({ok:false,error:expect.stringContaining("The patch changed")});
    expect(await preparePost({...draft,data:{...data,keystoneId:1}})).toMatchObject({ok:false});
    expect(await preparePost({...draft,body:"   ",data})).toMatchObject({ok:false,error:expect.stringContaining("Explain")});
    expect((await preparePost({kind:"build",body:"Unknown item",data:{champion:"Ashe",items:[99999]}})).ok).toBe(false);
    riot.championCatalog.mockResolvedValue({current:false,patch:"16.22.1",list:[{name:"Ashe",id:"Ashe"}]});
    expect((await preparePost({kind:"build",body:"Catalog expired",data:{champion:"Ashe",items:[3006]}})).ok).toBe(false);
  });
  it.each([[true, "victory", "defeat"], [false, "defeat", "victory"]] as const)(
    "derives %s cards and motion from the snapshot without persisting client overrides", async (win, motion, supplied) => {
    match.resolveQuestionMatch.mockResolvedValue({sourcePuuid:"player",preview:{platform:"na1",riotId:"Example#NA1",matchId:"NA1_1",
      kills:3,deaths:2,assists:5,cs:93,champion:"Ashe",win,items:[],authorRole:"spectator"},baron:{teamBaronKills:2}});
    const result = await preparePost({kind:"card",body:"Last match",data:{puuid:"player",matchId:"NA1_1",motion:supplied,match:{win:!win,kills:100,teamBaronKills:99},extra:"private"}});
    expect(result).toMatchObject({ok:true,data:{riotId:"Example#NA1",motion,match:{win,kills:3,teamBaronKills:2}}});
    if(result.ok) expect(result.data).not.toHaveProperty("extra");
  });
  it("does not assign motion to an incomplete match record", async () => {
    match.resolveQuestionMatch.mockResolvedValue(null);
    expect(await preparePost({kind:"card",body:"Last match",data:{puuid:"player",matchId:"NA1_1",motion:"victory"}})).toMatchObject({ok:false});
  });
});

describe("public guide item swaps", () => {
  const guideSwap = { guideSlug: "kayn-rhaast", originalId: 3071, replacementId: 1001 };
  const draft = { kind: "build" as const, body: "Early Boots help me catch up to ranged targets." };
  const loadout = { champion: "Kayn", items: [1001, 3161], patch: "16.23.1" };

  beforeEach(() => {
    riot.confirmedPatch.mockResolvedValue(loadout.patch);
    riot.championCatalog.mockResolvedValue({ current: true, patch: loadout.patch, list: [
      { name: "Kayn", id: "Kayn" }, { name: "Ashe", id: "Ashe" },
    ] });
  });

  it("keeps one slot replacement and derives the persisted guide and item names on the server", async () => {
    const result = await preparePost({ ...draft, data: { ...loadout, offMeta: true, swap: {
      ...guideSwap, guideTitle: "Client title", original: { id: 3071, name: "Client name" },
      replacement: { id: 1001, name: "Other client name" }, privateNote: "Do not persist",
    } } });
    expect(result).toMatchObject({ ok: true, fields: [draft.body, ""], data: { ...loadout, offMeta: true } });
    expect(result.ok && result.data.swap).toEqual({
      guideSlug: "kayn-rhaast", guideTitle: "Rhaast · Fight through the frontline",
      original: { id: 3071, name: "Black Cleaver" }, replacement: { id: 1001, name: "Boots" },
    });
  });

  it.each([
    { name: "another champion's guide", changes: { champion: "Ashe" } },
    { name: "an unknown guide", changes: { swap: { ...guideSwap, guideSlug: "missing-guide" } } },
    { name: "the other Kayn form", changes: { swap: { ...guideSwap, guideSlug: "kayn-shadow-assassin" } } },
    { name: "an original item outside the guide", changes: { swap: { ...guideSwap, originalId: 3142 } } },
    { name: "reordering", changes: { items: [3161, 1001] } },
    { name: "a second replacement", changes: { items: [1001, 1036] } },
    { name: "an extra slot", changes: { items: [1001, 3161, 1036] } },
    { name: "a no-op replacement", changes: { items: [3071, 3161], swap: { ...guideSwap, replacementId: 3071 } } },
    { name: "an item already in the guide", changes: { items: [3161, 3161], swap: { ...guideSwap, replacementId: 3161 } } },
    { name: "an unknown shop item", changes: { items: [99999, 3161], swap: { ...guideSwap, replacementId: 99999 } } },
    { name: "a catalog item not sold in the shop", changes: { items: [1104, 3161], swap: { ...guideSwap, replacementId: 1104 } } },
    { name: "a mode-variant shop item", changes: { items: [323075, 3161], swap: { ...guideSwap, replacementId: 323075 } } },
    { name: "an extra keystone", changes: { keystoneId: 8465 } },
    { name: "extra rune notes", changes: { runes: "Take Guardian too" } },
    { name: "malformed swap metadata", changes: { swap: [] } },
  ])("rejects $name", async ({ changes }) => {
    const result = await preparePost({ ...draft, data: { ...loadout, swap: guideSwap, ...changes } });
    expect(result).toMatchObject({ ok: false });
  });

  it("rejects swaps sent from a stale patch and still accepts ordinary builds with runes", async () => {
    const stale = await preparePost({ ...draft, data: { ...loadout, patch: "16.22.1", swap: guideSwap } });
    expect(stale).toMatchObject({ ok: false, error: expect.stringContaining("The patch changed") });
    const standard = await preparePost({ ...draft, data: { ...loadout, keystoneId: 8465, runes: "Guardian when peeling" } });
    expect(standard.ok && standard.data).toEqual({
      ...loadout, offMeta: false, keystone: { id: 8465, name: "Guardian" }, runes: "Guardian when peeling",
    });
  });
});
