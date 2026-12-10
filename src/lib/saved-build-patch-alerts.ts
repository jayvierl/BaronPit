import { buildCatalog, currentBuildCatalog, shopListed, type BuildCatalog, type ShopItem } from "./build-catalog";
import { championBuildGuides } from "./champion-build-guides";
import { validId } from "./ids";

export type SavedBuildPatchAlertSource = {
  champion: string;
  guideSlug: string;
  items: readonly number[];
  patch: string;
};

type StatChange = { label: string; before: string; after: string };
type ItemChange = {
  id: number;
  name: string;
  previousName?: string;
  removed?: boolean;
  cost?: readonly [number, number];
  stats: readonly StatChange[];
};
type PatchAlert = {
  champion: string;
  guideSlug: string;
  title: string;
  savedPatch: string;
  latestPatch: string;
  changes: readonly ItemChange[];
};
type PatchAlertReport = { currentPatch: string | null; incomplete: boolean; alerts: PatchAlert[] };

// Compare game patches by release, while fetching each exact Data Dragon version.
// The last segment can change between Data Dragon builds of the same game patch.
function gamePatchOrder(version: string) {
  const match = /^([1-9]\d{0,2})\.([1-9]\d{0,2})\.\d{1,3}$/.exec(version);
  return match ? Number(match[1]) * 1000 + Number(match[2]) : null;
}

const listedStat = /^([+-]?\d+(?:\.\d+)?%?) (Ability Haste|Ability Power|Armor|Armor Penetration|Attack Damage|Attack Speed|Base Health Regen|Base Mana Regen|Critical Strike Chance|Heal and Shield Power|Health|Health Regen|Lethality|Life Steal|Lifesteal|Magic Penetration|Magic Resist|Mana|Move Speed|Movement Speed|Omnivamp|Tenacity)$/i;
const equivalentLabels: Record<string, string> = { "life steal": "lifesteal", "movement speed": "move speed" };

function printedStats(item: ShopItem) {
  const stats = new Map<string, { label: string; value: string; unit: string }>();
  for (const line of item.effect.split("\n\n", 1)[0].split("\n")) {
    const match = listedStat.exec(line.trim());
    if (!match) continue;
    const [, text, label] = match;
    const unit = text.endsWith("%") ? "%" : "";
    const amount = Number.parseFloat(text);
    if (!Number.isFinite(amount)) continue;
    const key = label.toLowerCase();
    stats.set(equivalentLabels[key] ?? key, { label, value: String(amount) + unit, unit });
  }
  return stats;
}

export function compareSavedBuildItems(ids: readonly number[], previous: BuildCatalog, current: BuildCatalog): ItemChange[] {
  const oldShop = new Map(previous.items.filter(shopListed).map(item => [item.id, item]));
  const newShop = new Map(current.items.filter(shopListed).map(item => [item.id, item]));
  return [...new Set(ids)].flatMap<ItemChange>(id => {
    const before = oldShop.get(id);
    if (!before) return [];
    const after = newShop.get(id);
    if (!after) return [{ id, name: before.name, removed: true, stats: [] }];
    const beforeStats = printedStats(before);
    const stats = [...printedStats(after)].flatMap<StatChange>(([key, stat]) => {
      const old = beforeStats.get(key);
      return old && old.unit === stat.unit && old.value !== stat.value
        ? [{ label: stat.label, before: old.value, after: stat.value }] : [];
    });
    const previousName = before.name !== after.name ? before.name : undefined;
    const cost = before.gold === after.gold ? undefined : [before.gold, after.gold] as const;
    return previousName || cost || stats.length ? [{ id, name: after.name, previousName, cost, stats }] : [];
  });
}

// Release tags are immutable. Keep historical work bounded even if a playbook
// contains builds saved at many different review editions.
const historicalPatchLimit = 3;

export async function readSavedBuildPatchAlerts(builds: readonly SavedBuildPatchAlertSource[]): Promise<PatchAlertReport> {
  if (builds.length === 0) return { currentPatch: null, incomplete: false, alerts: [] };
  const latest = await currentBuildCatalog();
  const latestOrder = latest.current ? gamePatchOrder(latest.catalog.patch) : null;
  if (latestOrder === null) return { currentPatch: null, incomplete: true, alerts: [] };
  const seen = new Set<string>();
  const tracked = builds.flatMap(build => {
    const guide = championBuildGuides(build.champion).find(entry => entry.slug === build.guideSlug);
    const savedOrder = gamePatchOrder(build.patch);
    if (!guide || savedOrder === null || savedOrder >= latestOrder || build.items.length < 1 ||
      build.items.length > 6 || !build.items.every(validId)) return [];
    const key = build.champion + "/" + build.guideSlug + "/" + build.patch;
    if (seen.has(key)) return [];
    seen.add(key);
    return [{ ...build, title: guide.title }];
  });
  const versions = [...new Set(tracked.map(build => build.patch))];
  const history = await Promise.all(versions.slice(0, historicalPatchLimit).map(async version => {
    const catalog = await buildCatalog(version).catch(() => null);
    return [version, catalog?.patch === version ? catalog : null] as const;
  }));
  const historical = new Map(history);
  const alerts = tracked.flatMap<PatchAlert>(build => {
    const before = historical.get(build.patch);
    if (!before) return [];
    const changes = compareSavedBuildItems(build.items, before, latest.catalog);
    return changes.length ? [{ champion: build.champion, guideSlug: build.guideSlug, title: build.title,
      savedPatch: build.patch, latestPatch: latest.catalog.patch, changes }] : [];
  });
  return { currentPatch: latest.catalog.patch, incomplete: versions.some(version => !historical.get(version)), alerts };
}
