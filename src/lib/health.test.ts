import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { GET } from "../app/api/health/route";
import { neonForTests, postgres, testQueries } from "../../test/postgres";
import { getSql, q } from "./db";

const client = vi.hoisted(() => vi.fn());
vi.mock("@neondatabase/serverless", () => ({ neon: client }));

const warnings = vi.spyOn(console, "warn").mockImplementation(() => undefined);
const health = (ready = true) => GET(new Request(`https://app.test/api/health${ready ? "?ready=1" : ""}`));
const message = "Community database readiness unavailable";
let fixture = 0;

beforeAll(async () => { await postgres.query("SELECT 1"); }, 30_000);
beforeEach(() => {
  vi.stubEnv("VERCEL_ENV", "development");
  vi.stubEnv("DATABASE_URL", `postgresql://health-fixture.invalid/check-${++fixture}`);
  client.mockReset().mockImplementation(neonForTests);
  warnings.mockClear();
  testQueries.length = 0;
});
afterAll(async () => { vi.unstubAllEnvs(); vi.restoreAllMocks(); await postgres.close(); });

it("keeps liveness independent and never connects to production storage in an unconfigured preview", async () => {
  vi.stubEnv("VERCEL_ENV", "preview");
  vi.stubEnv("WARD_PREVIEW_DATABASE_URL", "");
  const live = await health(false);
  expect(live.status).toBe(200);
  expect(live.headers.get("cache-control")).toBe("no-store");
  expect(await live.json()).toEqual({ ok: true });
  const ready = await health();
  expect(ready.status).toBe(503);
  expect(await ready.json()).toEqual({ ok: false, db: false });
  expect(client).not.toHaveBeenCalled();
});

it("rejects an empty configured database and shares a single read-only probe across concurrent requests", async () => {
  const responses = await Promise.all(Array.from({ length: 5 }, () => health()));
  expect(responses.map(res => res.status)).toEqual([503,503,503,503,503]);
  expect(await responses[0].json()).toEqual({ ok: false, db: false });
  expect(client).toHaveBeenCalledOnce();
  expect(client.mock.calls[0][1].fetchOptions.signal).toBeInstanceOf(AbortSignal);
  expect(testQueries).toHaveLength(1);
  expect(await postgres.query("SELECT to_regclass('wp_meta') IS NULL AS empty")).toMatchObject({ rows: [{ empty: true }] });
  expect(warnings).toHaveBeenCalledExactlyOnceWith(message, { category: "schema", sqlState: "42P01" });
});

it("recognizes an initialized schema, including an explicitly configured preview database", async () => {
  await getSql();
  const preview = "postgresql://health-fixture.invalid/preview";
  vi.stubEnv("VERCEL_ENV", "preview");
  vi.stubEnv("WARD_PREVIEW_DATABASE_URL", preview);
  client.mockClear();
  testQueries.length = 0;
  const ready = await health();
  expect(ready.status).toBe(200);
  expect(ready.headers.get("cache-control")).toBe("no-store");
  expect(await ready.json()).toEqual({ ok: true, db: true });
  expect(client.mock.calls[0][0]).toBe(preview);
  expect(testQueries).toHaveLength(1);
  expect(warnings).not.toHaveBeenCalled();
});

it("reports an older schema without applying migrations and rejects missing core tables even with a current marker", async () => {
  const [prior] = await q`SELECT value FROM wp_meta WHERE key='schema_generation'`;
  await q`UPDATE wp_meta SET value='11' WHERE key='schema_generation'`;
  expect((await health()).status).toBe(503);
  expect(await q`SELECT value FROM wp_meta WHERE key='schema_generation'`).toEqual([{ value: "11" }]);
  await q`UPDATE wp_meta SET value=${prior.value} WHERE key='schema_generation'`;
  await postgres.exec("ALTER TABLE wp_review_hour_hosts RENAME TO original_review_hour_hosts");
  vi.stubEnv("DATABASE_URL", "postgresql://health-fixture.invalid/drift");
  expect((await health()).status).toBe(503);
  expect(warnings).toHaveBeenNthCalledWith(1, message, { category: "schema" });
  expect(warnings).toHaveBeenNthCalledWith(2, message, { category: "schema" });
  await postgres.exec("ALTER TABLE original_review_hour_hosts RENAME TO wp_review_hour_hosts");
});

it.each([
  [Object.assign(new Error("connection refused for private fixture"), { code: "08006" }), { category: "connectivity", sqlState: "08006" }],
  [Object.assign(new Error("role password is private"), { code: "28P01" }), { category: "access", sqlState: "28P01" }],
  [Object.assign(new Error("Server error (HTTP status 402): secret provider detail"), { name: "NeonDbError" }), { category: "billing_or_quota", httpStatus: 402 }],
  [Object.assign(new Error("Server error (HTTP status 423): endpoint disabled"), { name: "NeonDbError" }), { category: "provider_locked", httpStatus: 423 }],
  [Object.assign(new Error("Server error (HTTP status 429): slow down"), { name: "NeonDbError" }), { category: "rate_limit", httpStatus: 429 }],
  [Object.assign(new Error("Your project has exceeded the data transfer quota on private server"), { name: "NeonDbError" }), { category: "quota", reason: "data_transfer" }],
  [Object.assign(new Error("do not emit the raw error"), { code: "private" }), { category: "unknown" }],
])("keeps provider error details out of both the response and diagnostic %#", async (error, diagnostic) => {
  client.mockReturnValue(vi.fn().mockRejectedValue(error));
  const result = await health();
  expect(result.status).toBe(503);
  expect(await result.json()).toEqual({ ok: false, db: false });
  expect(warnings).toHaveBeenCalledExactlyOnceWith(message, diagnostic);
});

it("retries after the brief shared cache so a recovered database can become ready", async () => {
  const clock = vi.spyOn(Date, "now");
  const start = Date.now();
  const read = vi.fn().mockRejectedValueOnce(new Error("temporary fixture failure"))
    .mockResolvedValueOnce([{ current: true, complete: true, readable: true }]);
  client.mockReturnValue(read);
  try {
    clock.mockReturnValue(start);
    expect((await health()).status).toBe(503);
    clock.mockReturnValue(start + 10_000);
    expect((await health()).status).toBe(503);
    expect(read).toHaveBeenCalledOnce();
    clock.mockReturnValue(start + 20_000);
    expect((await health()).status).toBe(200);
    expect(read).toHaveBeenCalledTimes(2);
    expect(warnings).toHaveBeenCalledOnce();
  } finally { clock.mockRestore(); }
});
