import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { BuildSituationalSwaps } from "@/components/build-situational-swaps";
import { championBuildGuides } from "./champion-build-guides";
import { championBuildSwaps } from "./champion-build-swaps";
import roster from "./champion-catalog.json";
import shop from "./build-catalog.json";

const listedItems = new Set(shop.items.filter(item => item.shop && !("variant" in item && item.variant)).map(item => item.id));
// Don't propose combining two Lifelines, two group-exclusive penetration
// items, or a second Spellblade instead of replacing the relevant slot.
const itemFamilies = [
  [3053, 3156, 6673],
  [3033, 3036, 6694, 3302],
  [3135, 3137, 8010, 3302],
  [2510, 3078, 3508, 6662, 3100],
];

it("gives every champion core a real single-item substitution compatible with its remaining item", () => {
  for (const { id } of roster.list) {
    for (const guide of championBuildGuides(id)) {
      const swaps = championBuildSwaps(guide);
      expect(swaps.length, id + "/" + guide.slug).toBeGreaterThan(0);
      expect(new Set(swaps.map(swap => swap.item)).size).toBe(swaps.length);
      for (const { replace, item, when, tradeoff } of swaps) {
        expect(guide.items, id + "/" + guide.slug).toContain(replace);
        expect(guide.items, id + "/" + guide.slug).not.toContain(item);
        expect(listedItems.has(item), id + "/" + guide.slug).toBe(true);
        expect(when).not.toBe("");
        expect(tradeoff).not.toBe("");
        const pair = guide.items.map(core => core === replace ? item : core);
        for (const family of itemFamilies) expect(pair.filter(entry => family.includes(entry)).length).toBeLessThanOrEqual(1);
      }
    }
  }
});

it("keeps form-specific and support-specific swaps distinct in the native disclosure", () => {
  const regular = championBuildGuides("Kayn");
  expect(championBuildSwaps(regular[0])).toMatchObject([{ replace: 2520, item: 3814 }, { replace: 2520, item: 6694 }]);
  expect(championBuildSwaps(regular[1])).toMatchObject([{ replace: 3161, item: 3065 }, { replace: 3161, item: 6609 }]);
  const [pick] = championBuildGuides("Nami");
  const html = renderToStaticMarkup(createElement(BuildSituationalSwaps, { guide: pick, champion: "Nami" }));
  expect(html).toContain("<summary>Situational swaps</summary>");
  expect(html).toContain('href="/items/2065"');
  expect(html).toContain('href="/items/3222"');
  expect(html).toContain("cannot remove effects such as airborne or suppression");
});
