import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
import { SavedBuildPatchAlerts } from "@/components/saved-build-patch-alerts";
import { GUIDE_VERSION } from "./champion-build-guides";
import type { BuildCatalog, ShopItem } from "./build-catalog";
import { compareSavedBuildItems, readSavedBuildPatchAlerts } from "./saved-build-patch-alerts";

const { latest, lookup } = vi.hoisted(() => ({ latest: vi.fn(), lookup: vi.fn() }));
vi.mock("./build-catalog", async original => ({
  ...await original<typeof import("./build-catalog")>(),
  currentBuildCatalog: latest, buildCatalog: lookup,
}));

const item = (id: number, name: string, gold: number, effect: string, shop = true): ShopItem => ({ id, name, gold, effect, shop });
const before: BuildCatalog = {
  patch: GUIDE_VERSION, runes: [],
  items: [item(3032, "Yun Tal Wildarrows", 2900, "50 Attack Damage\n45% Attack Speed\n\nTooltip old text."),
    item(3085, "Runaan's Hurricane", 2600, "40% Attack Speed\n\n40 Attack Damage."),
    item(3091, "Wit's End", 2800, "20% Tenacity\n\nOld passive text.")],
};
const after: BuildCatalog = {
  patch: "17.1.1", runes: [],
  items: [item(3032, "Yun Tal Wildarrows", 2950, "55 Attack Damage\n45.0% Attack Speed\n\nTooltip changed."),
    item(3085, "Runaan's Hurricane", 2600, "40% Attack Speed\n\n50 Attack Damage.", false),
    item(3091, "Wit's End", 2800, "20.0% Tenacity\n\nNew passive text without a comparable stat change.")],
};
const saved = { champion: "Ashe", guideSlug: "ashe-front-to-back", items: [3032, 3085], patch: GUIDE_VERSION };

beforeEach(() => {
  latest.mockReset().mockResolvedValue({ current: true, catalog: after });
  lookup.mockReset().mockResolvedValue(before);
});

it("uses exact prices, like-for-like printed stat changes, and shop listing changes", () => {
  expect(compareSavedBuildItems([3032, 3032, 3085, 3091, 1], before, after)).toEqual([
    { id: 3032, name: "Yun Tal Wildarrows", previousName: undefined, cost: [2900, 2950],
      stats: [{ label: "Attack Damage", before: "50", after: "55" }] },
    { id: 3085, name: "Runaan's Hurricane", removed: true, stats: [] },
  ]);
});

it("recognizes Iceborn Gauntlet’s real Riot stat change between 16.22.1 and 16.24.1", async () => {
  // Values from the two versioned en_US item.json catalogs, item 6662.
  const iceborn = (haste: number) => item(6662, "Iceborn Gauntlet", 2900, "300 Health\n50 Armor\n" + haste + " Ability Haste\n\nSpellblade");
  lookup.mockResolvedValueOnce({ patch: "16.22.1", items: [iceborn(15)], runes: [] });
  latest.mockResolvedValueOnce({ current: true, catalog: { patch: GUIDE_VERSION, items: [iceborn(20)], runes: [] } });
  const result = await readSavedBuildPatchAlerts([{ champion: "Ezreal", guideSlug: "ezreal-armor-and-spacing",
    items: [6662, 3004], patch: "16.22.1" }]);
  expect(result.alerts[0]).toMatchObject({ savedPatch: "16.22.1", latestPatch: GUIDE_VERSION,
    changes: [{ id: 6662, cost: undefined, stats: [{ label: "Ability Haste", before: "15", after: "20" }] }] });
});

it("issues a single notice for each saved core in a later game patch and uses the saved items", async () => {
  const result = await readSavedBuildPatchAlerts([saved, saved,
    { ...saved, guideSlug: "ashe-magic-pressure", items: [3091] },
    { ...saved, guideSlug: "ashe-magic-pressure", patch: "17.1.1" }]);
  expect(result).toMatchObject({ currentPatch: "17.1.1", incomplete: false, alerts: [{ champion: "Ashe",
    guideSlug: "ashe-front-to-back", savedPatch: GUIDE_VERSION, latestPatch: "17.1.1" }] });
  expect(result.alerts).toHaveLength(1);
  expect(lookup).toHaveBeenCalledExactlyOnceWith(GUIDE_VERSION);
});

it("never sends alerts for the saved game patch, future baselines, or fallback catalogs", async () => {
  latest.mockResolvedValueOnce({ current: true, catalog: { ...after, patch: "16.24.2" } });
  expect(await readSavedBuildPatchAlerts([saved])).toEqual({ currentPatch: "16.24.2", incomplete: false, alerts: [] });
  latest.mockResolvedValueOnce({ current: false, catalog: before });
  expect(await readSavedBuildPatchAlerts([saved])).toEqual({ currentPatch: null, incomplete: true, alerts: [] });
  expect(await readSavedBuildPatchAlerts([{ ...saved, patch: "17.10.1" }])).toEqual({ currentPatch: "17.1.1", incomplete: false, alerts: [] });
  expect(lookup).not.toHaveBeenCalled();
  lookup.mockResolvedValueOnce(after);
  expect(await readSavedBuildPatchAlerts([saved])).toEqual({ currentPatch: "17.1.1", incomplete: true, alerts: [] });
});

it("checks a bounded number of distinct historical editions per render", async () => {
  lookup.mockImplementation(async (patch: string) => ({ ...before, patch }));
  const versions = [GUIDE_VERSION, "16.23.1", "16.22.1", "16.21.1"];
  const report = await readSavedBuildPatchAlerts(versions.map(patch => ({ ...saved, patch })));
  expect(lookup.mock.calls.map(([patch]) => patch)).toEqual(versions.slice(0, 3));
  expect(report.alerts.map(alert => alert.savedPatch)).toEqual(versions.slice(0, 3));
  expect(report.incomplete).toBe(true);
});

it("renders review and item-data patch labels separately with both exact Riot sources", async () => {
  const html = renderToStaticMarkup(await SavedBuildPatchAlerts({ builds: [saved] }));
  expect(html).toContain("Item changes since saved patch 26.24 · Latest patch 27.1");
  expect(html).toContain("Current guide reviewed for patch 26.24.");
  expect(html).toContain('href="/builds?champ=Ashe#guide-ashe-front-to-back"');
  expect(html).toContain("Cost 2,900 → 2,950 gold");
  expect(html).toContain("No longer listed in Riot’s Summoner’s Rift shop data");
  expect(html).toContain("https://ddragon.leagueoflegends.com/cdn/16.24.1/data/en_US/item.json");
  expect(html).toContain("https://ddragon.leagueoflegends.com/cdn/17.1.1/data/en_US/item.json");
  latest.mockResolvedValueOnce({ current: false, catalog: before });
  const outage = renderToStaticMarkup(await SavedBuildPatchAlerts({ builds: [saved] }));
  expect(outage).toContain("Riot’s item patch check is temporarily unavailable.");
  expect(outage).not.toContain("No tracked item changes");
  expect(await SavedBuildPatchAlerts({ builds: [] })).toBeNull();
});
