import { expect, it } from "vitest";
import { isBareRiotId, splitRiotId } from "./platforms";

it("treats only hash-free input as a bare name", () => {
  expect(isBareRiotId("JvY")).toBe(true);
  expect(isBareRiotId("  Jay Lewis  ")).toBe(true);
  // An explicit Name#TAG is never a bare name, so it can never be resolved
  // or redirected by the name-only flow.
  expect(isBareRiotId("JvY#8512")).toBe(false);
  expect(isBareRiotId("Jay Lewis#NA1")).toBe(false);
  expect(isBareRiotId("JvY#")).toBe(false);
  expect(isBareRiotId("")).toBe(false);
  expect(isBareRiotId("   ")).toBe(false);
});

it("keeps the explicit-tag split unchanged", () => {
  expect(splitRiotId("JvY#8512", "na1")).toEqual({ gameName: "JvY", tagLine: "8512" });
  expect(splitRiotId("JvY", "na1")).toEqual({ gameName: "JvY", tagLine: "NA1" });
  expect(splitRiotId("JvY", "euw1")).toEqual({ gameName: "JvY", tagLine: "" });
});
