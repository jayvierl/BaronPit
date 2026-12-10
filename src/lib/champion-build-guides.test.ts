import { expect, it } from "vitest";
import { championBuildGuides, dailyBuildGuide } from "./champion-build-guides";
import champions from "./champion-catalog.json";
import shop from "./build-catalog.json";

const canonicalItems = new Set(shop.items.filter(item => item.shop && !("variant" in item && item.variant)).map(item => item.id));
const launch = Date.UTC(2026, 11, 10);
const dayMs = 86_400_000;

it("has two distinct editorial cores in the canonical shop for every bundled champion", () => {
  for (const { id } of champions.list) {
    const guides = championBuildGuides(id);
    expect(guides, id).toHaveLength(2);
    expect(new Set(guides.map(guide => guide.slug)).size, id).toBe(2);
    expect(new Set(guides.map(guide => guide.items.join(","))).size, id).toBe(2);
    for (const guide of guides) {
      expect(guide.slug).toMatch(/^[a-z]+(?:-[a-z]+)*$/);
      expect(guide.title.length).toBeGreaterThan(0);
      expect(guide.when.length).toBeGreaterThan(0);
      expect(guide.tradeoff.length).toBeGreaterThan(0);
      expect(new Set(guide.items).size).toBe(2);
      for (const item of guide.items) expect(canonicalItems.has(item), `${id} has unlisted item ${item}`).toBe(true);
    }
  }
  for (const id of ["", "Unknown", "kayn", "constructor", "__proto__"]) expect(championBuildGuides(id)).toEqual([]);
});

it("separates Kayn’s two forms and the different fight jobs for Ashe and Nami", () => {
  expect(championBuildGuides("Kayn")).toMatchObject([
    { slug: "kayn-shadow-assassin", title: expect.stringContaining("Shadow Assassin"), items: [3142, 2520] },
    { slug: "kayn-rhaast", title: expect.stringContaining("Rhaast"), items: [3071, 3161] },
  ]);
  expect(championBuildGuides("Ashe").map(guide => guide.items)).toEqual([[3032, 3085], [3153, 3091]]);
  expect(championBuildGuides("Nami").map(guide => guide.items)).toEqual([[4005, 2065], [6617, 3107]]);
});

it("changes only at UTC midnight, with the intended opening spotlights", () => {
  expect(dailyBuildGuide(new Date(launch))).toMatchObject({ champion: "Kayn", guide: { slug: "kayn-shadow-assassin" } });
  expect(dailyBuildGuide(new Date("2026-12-10T15:59:59.999-08:00"))).toEqual(dailyBuildGuide(new Date(launch)));
  expect(dailyBuildGuide(new Date("2026-12-10T16:00:00-08:00"))).toMatchObject({ champion: "Ashe", guide: { slug: "ashe-front-to-back" } });
  expect(dailyBuildGuide(new Date(launch + 2 * dayMs))).toMatchObject({ champion: "Nami", guide: { slug: "nami-catch-and-follow-up" } });
  expect(() => dailyBuildGuide(new Date(NaN))).toThrow(RangeError);
});

it("spotlights both anchored paths for every champion once per cycle without consecutive repeats", () => {
  const expected = champions.list.flatMap(({ id }) => championBuildGuides(id).map(guide => id + "#" + guide.slug));
  const days = Array.from({ length: expected.length }, (_, index) => dailyBuildGuide(new Date(launch + dayMs * index)));
  const visited = new Set(days.map(({ champion, guide }) => champion + "#" + guide.slug));
  expect(visited).toEqual(new Set(expected));
  for (const [index, { champion, guide }] of days.entries()) {
    expect(championBuildGuides(champion)).toContain(guide);
    expect(days[(index + 1) % days.length].champion).not.toBe(champion);
  }
  expect(new Set(days.slice(0, 14).map(entry => entry.champion)).size).toBe(14);
  expect(dailyBuildGuide(new Date(launch + expected.length * dayMs))).toEqual(days[0]);
  expect(dailyBuildGuide(new Date(launch - 1))).toEqual(days.at(-1));
});
