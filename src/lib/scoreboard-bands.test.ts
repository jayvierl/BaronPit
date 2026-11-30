import { describe, expect, it } from "vitest";
import { damageShareBand, ratingBand } from "./scoreboard-bands";

describe("damageShareBand", () => {
  it("bands around the 20% even share of a five-player team", () => {
    expect(damageShareBand(0.36)).toBe("good");
    expect(damageShareBand(0.25)).toBe("good"); // boundary: a quarter of team damage
    expect(damageShareBand(0.249)).toBe("neutral");
    expect(damageShareBand(0.20)).toBe("neutral");
    expect(damageShareBand(0.12)).toBe("neutral"); // boundary: weak is strictly under 12%
    expect(damageShareBand(0.119)).toBe("weak");
    expect(damageShareBand(0.06)).toBe("weak");
  });

  it("returns null for unavailable or impossible shares — never a band", () => {
    expect(damageShareBand(null)).toBeNull();
    expect(damageShareBand(undefined)).toBeNull();
    expect(damageShareBand(Number.NaN)).toBeNull();
    expect(damageShareBand(-0.1)).toBeNull();
    expect(damageShareBand(1.5)).toBeNull();
  });
});

describe("ratingBand", () => {
  it("bands around the rating's own 5.5 even mark", () => {
    expect(ratingBand(9.1)).toBe("good");
    expect(ratingBand(7)).toBe("good"); // boundary
    expect(ratingBand(6.99)).toBe("neutral");
    expect(ratingBand(5.5)).toBe("neutral");
    expect(ratingBand(4)).toBe("neutral"); // boundary: weak is strictly under 4
    expect(ratingBand(3.99)).toBe("weak");
    expect(ratingBand(3.7)).toBe("weak");
  });

  it("returns null when the participant is unrated", () => {
    expect(ratingBand(undefined)).toBeNull();
    expect(ratingBand(Number.NaN)).toBeNull();
  });
});
