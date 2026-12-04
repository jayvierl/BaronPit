import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mock = vi.hoisted(() => ({ query: vi.fn(), neon: vi.fn() }));
vi.mock("@neondatabase/serverless", () => ({ neon: mock.neon }));

describe("community storage readiness", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.resetAllMocks();
    mock.neon.mockReturnValue(mock.query);
    vi.stubEnv("VERCEL_ENV", "preview");
    vi.stubEnv("DATABASE_URL", "production-fixture");
    vi.stubEnv("WARD_PREVIEW_DATABASE_URL", "preview-fixture");
  });
  afterEach(() => vi.unstubAllEnvs());

  it("never falls through to production for an unconfigured preview", async () => {
    vi.stubEnv("WARD_PREVIEW_DATABASE_URL", "");
    const { communityStorageReady } = await import("./db");
    expect(await communityStorageReady()).toBe(false);
    expect(mock.neon).not.toHaveBeenCalled();
  });

  it("coalesces probes into a bounded read without running bootstrap", async () => {
    mock.query.mockResolvedValue([{ generation: "12" }]);
    const { communityStorageReady } = await import("./db");
    expect(await Promise.all([communityStorageReady(), communityStorageReady()])).toEqual([true, true]);
    expect(mock.neon).toHaveBeenCalledWith("preview-fixture");
    expect(mock.query).toHaveBeenCalledTimes(1);
    expect(mock.query).toHaveBeenCalledWith("SELECT value::bigint AS generation FROM wp_meta WHERE key='schema_generation'", [],
      { fetchOptions: { signal: expect.any(AbortSignal), cache: "no-store" } });
  });

  it("recovers after a failed read and rejects a missing or obsolete generation", async () => {
    const clock = vi.spyOn(Date, "now");
    try {
      mock.query.mockRejectedValueOnce(new Error("unavailable")).mockResolvedValueOnce([])
        .mockResolvedValueOnce([{generation: "1"}]).mockResolvedValueOnce([{generation: "999"}]);
      const { communityStorageReady } = await import("./db");
      for (const [i, ready] of [false, false, false, true].entries()) {
        clock.mockReturnValue(10000 * i);
        expect(await communityStorageReady()).toBe(ready);
      }
    } finally {
      clock.mockRestore();
    }
  });
});
