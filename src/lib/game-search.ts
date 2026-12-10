import { buildCatalog, shopListed, storedBuildCatalog } from "./build-catalog";
import { championCatalog, storedChampionCatalog } from "./riot";
import type { CatalogSuggestion } from "./search-suggestions";
import { visibleChampionRoomSlugs } from "./rooms";

function normalized(value: string): string {
  return value.toLowerCase().normalize("NFKD").replace(/[\p{M}\p{P}\s]/gu, "");
}

function catalogMatches<T extends { id: string | number; name: string }>(entries: T[], term: string, limit: number): T[] {
  const query = normalized(term);
  if (!query) return [];
  const matches = entries.map(entry => {
    const name = normalized(entry.name);
    const id = normalized(String(entry.id));
    const priority = name === query || id === query ? 0 : name.startsWith(query) ? 1 : name.includes(query) ? 2 : 3;
    return { entry, priority };
  });
  return matches.filter(result => result.priority < 3)
    .sort((a, b) => a.priority - b.priority || a.entry.name.localeCompare(b.entry.name) || String(a.entry.id).localeCompare(String(b.entry.id)))
    .slice(0, limit).map(result => result.entry);
}

export async function searchGameData(term: string, limit: 3 | 20) {
  const [champions, shop] = await Promise.all([championCatalog(), buildCatalog()]);
  const roster = catalogMatches(champions.list, term, limit);
  const roomSlugs = new Set(await visibleChampionRoomSlugs(roster.map(c => c.id)).catch(() => []));
  const items = catalogMatches(shop.items.filter(shopListed), term, limit);
  return {
    championPatch: champions.patch, itemPatch: shop.patch,
    champions: roster.map(c => ({ ...c, hasRoom: roomSlugs.has("champ-" + c.id.toLowerCase()) })),
    items,
  };
}

/** Small public projections, using the same cached catalogs and matching rules as full search. */
export async function gameSuggestions(term: string, includeItems: boolean): Promise<CatalogSuggestion[]> {
  const champions = storedChampionCatalog();
  const shop = includeItems ? storedBuildCatalog() : null;
  const roster: CatalogSuggestion[] = catalogMatches(champions.list, term, 3).map(champion => ({
    kind: "champion", id: champion.id, name: champion.name, classes: champion.tags, patch: champions.patch,
  }));
  if (!shop) return roster;
  const items: CatalogSuggestion[] = catalogMatches(shop.items.filter(shopListed), term, 5).map(item => ({
    kind: "item", id: item.id, name: item.name, gold: item.gold, patch: shop.patch,
  }));
  return [...roster, ...items].sort((a, b) =>
    Number(normalized(b.name) === normalized(term)) - Number(normalized(a.name) === normalized(term)));
}
