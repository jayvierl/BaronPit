import { describe, expect, it } from "vitest";
import { rankShortLabel } from "./rank";

describe("rankShortLabel", () => {
  it("compacts divisional tiers to initial + arabic division", () => {
    expect(rankShortLabel("IRON", "IV")).toBe("I4");
    expect(rankShortLabel("BRONZE", "II")).toBe("B2");
    expect(rankShortLabel("SILVER", "I")).toBe("S1");
    expect(rankShortLabel("GOLD", "IV")).toBe("G4");
    expect(rankShortLabel("PLATINUM", "III")).toBe("P3");
    expect(rankShortLabel("EMERALD", "II")).toBe("E2");
    expect(rankShortLabel("DIAMOND", "I")).toBe("D1");
  });

  it("never puts a misleading division digit on apex tiers", () => {
    expect(rankShortLabel("MASTER", "I")).toBe("M");
    expect(rankShortLabel("GRANDMASTER", "I")).toBe("GM");
    expect(rankShortLabel("CHALLENGER", "I")).toBe("Chal");
    expect(rankShortLabel("MASTER", null)).toBe("M");
  });

  it("returns null when the stored fields do not describe a rank", () => {
    expect(rankShortLabel(null, "I")).toBeNull();
    expect(rankShortLabel("SILVER", null)).toBeNull();
    expect(rankShortLabel("SILVER", "V")).toBeNull();
  });
});
