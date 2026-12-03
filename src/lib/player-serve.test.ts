import { describe, expect, it } from "vitest";
import { playerServeMode } from "./player-serve";

const base = { hasSnapshot: true, fresh: true, force: false, mention: false, review: false };

describe("playerServeMode", () => {
  it("serves a fresh snapshot with no refresh scheduled", () => {
    expect(playerServeMode(base)).toBe("serve");
  });

  it("serves a stale snapshot and schedules the refresh behind the response", () => {
    expect(playerServeMode({ ...base, fresh: false })).toBe("serve-refresh");
  });

  it("keeps force=1 blocking even with a fresh snapshot", () => {
    expect(playerServeMode({ ...base, force: true })).toBe("blocking");
    expect(playerServeMode({ ...base, force: true, fresh: false })).toBe("blocking");
  });

  it("keeps mention links on the blocking ownership-checked path", () => {
    expect(playerServeMode({ ...base, mention: true })).toBe("blocking");
    expect(playerServeMode({ ...base, mention: true, hasSnapshot: false })).toBe("blocking");
  });

  it("streams a first-ever lookup so the header paints before the full fetch", () => {
    expect(playerServeMode({ ...base, hasSnapshot: false, fresh: false })).toBe("stream");
  });

  it("keeps the review=1 redirect flow blocking when nothing is stored", () => {
    expect(playerServeMode({ ...base, hasSnapshot: false, fresh: false, review: true })).toBe("blocking");
  });

  it("serves a stored snapshot for review=1 like any other view", () => {
    expect(playerServeMode({ ...base, review: true })).toBe("serve");
    expect(playerServeMode({ ...base, review: true, fresh: false })).toBe("serve-refresh");
  });
});
