import { afterEach, expect, it, vi } from "vitest";
import { POST } from "./route";
import { getCurrentUser, type User } from "@/lib/auth";
import { joinQueuePilot, leaveQueuePilot, writeQueueEvent } from "@/lib/queue-pilot";
vi.mock("@/lib/auth", async (load) => ({
  ...(await load<typeof import("@/lib/auth")>()), getCurrentUser: vi.fn(), rateLimit: vi.fn(async () => true),
}));
vi.mock("@/lib/queue-pilot", async (load) => ({
  ...(await load<typeof import("@/lib/queue-pilot")>()), joinQueuePilot: vi.fn(), leaveQueuePilot: vi.fn(), writeQueueEvent: vi.fn(),
}));
const player = {id:11, email:"one@players.tld", termsCurrent:true, bannedUntil:null} as User;
const send = (body: object, origin = "https://ward.test") => POST(new Request("https://ward.test/api/pilot/queue",
  {method:"POST", headers:{origin,"Content-Type":"application/json"},body:JSON.stringify(body)}));
afterEach(() => {vi.resetAllMocks();});

it("requires same-origin, session and explicit versioned consent", async () => {
  const data = {action:"join",version:1,consent:true,userId:99};
  vi.mocked(getCurrentUser).mockResolvedValue(null);
  expect((await send(data)).status).toBe(401);
  vi.mocked(getCurrentUser).mockResolvedValue(player);
  expect((await send(data,"https://other.test")).status).toBe(403);
  expect((await send({...data,consent:false})).status).toBe(400);
  expect(joinQueuePilot).not.toHaveBeenCalled();
  vi.mocked(joinQueuePilot).mockResolvedValue({token:crypto.randomUUID(),until:"2027-01-01",closed:false});
  expect((await send(data)).status).toBe(200);
  expect(joinQueuePilot).toHaveBeenCalledWith(11);
});
it("validates game, seed date, tag and bearer shape; restriction still allows deletion", async () => {
  vi.mocked(getCurrentUser).mockResolvedValue(player);
  const token = crypto.randomUUID();
  const event = {action:"event",event:"start",token,fromShare:true,dailyDay:null,game:"cargo-clues",userId:99};
  for (const patch of [{game:"toString"},{event:"code"},{token:"123"},{fromShare:"yes"},{dailyDay:"2026-02-30"}])
    expect((await send({...event,...patch})).status).toBe(400);
  expect((await send(event)).status).toBe(200);
  expect(writeQueueEvent).toHaveBeenCalledWith(11,token,"cargo-clues","start",true,null);
  vi.mocked(getCurrentUser).mockResolvedValue({...player,bannedUntil:"2099-01-01"});
  expect((await send(event)).status).toBe(403);
  expect((await send({action:"leave",userId:99})).status).toBe(200);
  expect(leaveQueuePilot).toHaveBeenCalledWith(11);
});
