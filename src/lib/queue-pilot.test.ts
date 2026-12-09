import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { postgres } from "../../test/postgres";
import { q } from "./db";
import { clearExpiredPilotData } from "./pilot";
import { joinQueuePilot, leaveQueuePilot, queueConsent, queuePilotReport, writeQueueEvent } from "./queue-pilot";

vi.mock("@neondatabase/serverless", async () => ({neon: (await import("../../test/postgres")).neonForTests}));
beforeAll(async () => {
  vi.stubEnv("DATABASE_URL", "postgresql://fixture.invalid/queue");
  vi.stubEnv("VERCEL_ENV", "development");
  vi.stubEnv("PILOT_FIXTURE_EMAILS", "qa@players.tld");
  vi.stubEnv("ADMIN_EMAILS", "staff@players.tld");
  await q`SELECT 1`;
  await q`INSERT INTO wp_users(id,email,display_name) VALUES
    (1,'one@players.tld','one'),(2,'two@players.tld','two'),(3,'staff@players.tld','staff'),
    (4,'qa@players.tld','qa'),(5,'name@example.org','fixture'),(6,'team@wardparty.local','system')`;
}, 30000);
beforeEach(async () => {
  await q`DELETE FROM wp_queue_pilot_members`;
  await q`DELETE FROM wp_meta WHERE key='queue_pilot_start_v1'`;
});
afterAll(async () => { vi.unstubAllEnvs(); await postgres.close(); });
const day = () => new Date().toISOString().slice(0,10);
const game = "signal-sweep";

it("requires independent opt-in and never counts another session’s or withdrawn token", async () => {
  for (const id of [3,4,5,6]) expect((await joinQueuePilot(id)).token).toBeNull();
  expect((await queuePilotReport()).start).toBeNull();
  const a = await joinQueuePilot(1), b = await joinQueuePilot(2);
  expect((await joinQueuePilot(1)).token).toBe(a.token);
  await writeQueueEvent(2, a.token!, game, "start", true, day());
  await writeQueueEvent(3, b.token!, game, "open", true, day());
  expect((await queuePilotReport()).opens).toBe(0);
  for (const type of ["finish","start","start","share","open"] as const) await writeQueueEvent(1, a.token!, game, type, true, day());
  await writeQueueEvent(2, b.token!, game, "open", true, null);
  expect(await queuePilotReport()).toMatchObject({members:2, opens:2, starts:1, finishes:1, shares:1, recipients:2, arrivals:1, mature:0});
  await leaveQueuePilot(1);
  expect((await queueConsent(1)).token).toBeNull();
  const renewed = await joinQueuePilot(1);
  expect(renewed.token).not.toBe(a.token);
  await writeQueueEvent(1, a.token!, game, "finish", true, day());
  expect(await queuePilotReport()).toMatchObject({opens:1, starts:0, finishes:0, recipients:1});
});

it("separates shared opens from unrelated starts and counts only mature daily starters", async () => {
  const a = await joinQueuePilot(1), b = await joinQueuePilot(2);
  await q`UPDATE wp_meta SET value=(((now() AT TIME ZONE 'UTC')::date)-10)::text WHERE key='queue_pilot_start_v1'`;
  for (const [id,token] of [[1,a.token!],[2,b.token!]] as const) {
    await writeQueueEvent(id, token, game, "start", false, day());
  }
  await q`UPDATE wp_queue_pilot_days SET day=day-9 WHERE user_id=1`;
  await q`UPDATE wp_queue_pilot_days SET day=day-2 WHERE user_id=2`;
  await writeQueueEvent(1, a.token!, game, "start", false, null);
  await writeQueueEvent(2, b.token!, game, "open", true, null);
  await writeQueueEvent(2, b.token!, game, "start", false, "2020-01-01");
  expect(await queuePilotReport()).toMatchObject({mature:1, returned:0, recipients:1, arrivals:0});
  await writeQueueEvent(1, a.token!, "crew-sort", "start", false, day());
  await q`UPDATE wp_queue_pilot_days SET day=day-3 WHERE user_id=1 AND game='crew-sort'`;
  expect(await queuePilotReport()).toMatchObject({mature:1, returned:1});
  vi.stubEnv("PILOT_FIXTURE_EMAILS", "qa@players.tld,one@players.tld");
  try { expect(await queuePilotReport()).toMatchObject({members:1,mature:0,returned:0}); }
  finally { vi.stubEnv("PILOT_FIXTURE_EMAILS", "qa@players.tld"); }
});

it("stops at the half-open 14-day boundary, then deletes the cohort without restarting it", async () => {
  const a = await joinQueuePilot(1);
  await q`UPDATE wp_meta SET value=(((now() AT TIME ZONE 'UTC')::date)-14)::text WHERE key='queue_pilot_start_v1'`;
  expect((await joinQueuePilot(2)).token).toBeNull();
  expect((await queueConsent(1)).closed).toBe(true);
  await writeQueueEvent(1, a.token!, game, "start", false, day());
  expect((await queuePilotReport()).opens).toBe(0);
  await q`UPDATE wp_meta SET value=(((now() AT TIME ZONE 'UTC')::date)-28)::text WHERE key='queue_pilot_start_v1'`;
  await clearExpiredPilotData();
  expect(await queuePilotReport()).toMatchObject({members:0,expired:true});
  expect((await joinQueuePilot(1)).token).toBeNull();
});
