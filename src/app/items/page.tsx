import { formatGold } from "@/lib/item-presentation";
import { ItemPreview } from "@/components/item-preview";
import type { Metadata } from "next";
import Link from "next/link";
import { GameAssetIcon } from "@/components/game-asset-icon";
import { currentBuildCatalog, shopListed } from "@/lib/build-catalog";
import { itemIconUrl, normalizeTagName } from "@/lib/game-tags";
import { itemDirectoryFilters, itemDirectoryHref } from "@/lib/item-navigation";
import { publicPatch } from "@/lib/patch-notes";
import { withSearchReturn } from "@/lib/search-scopes";
import styles from "./items.module.css";

const pageSize = 24;

export async function generateMetadata(): Promise<Metadata> {
  const { catalog } = await currentBuildCatalog();
  const patch = publicPatch(catalog.patch);
  const shopCount = catalog.items.filter(shopListed).length;
  const title = "League of Legends Items — Item Directory, Costs & Effects";
  const description = `Browse ${shopCount} Summoner's Rift items${patch ? ` on patch ${patch}` : ""}: ` +
    "gold costs, effects and community builds for every item in the shop.";
  return {
    title,
    description,
    alternates: { canonical: "/items" },
    openGraph: { title, description },
    twitter: { title, description },
  };
}

export default async function ItemsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [{ catalog, current }, params] = await Promise.all([currentBuildCatalog(), searchParams]);
  const filters = itemDirectoryFilters(params);
  const query = normalizeTagName(filters.query);
  const items = catalog.items.filter(item => {
    if (!filters.allItems && !shopListed(item)) return false;
    return !filters.query || String(item.id) === filters.query || (query.length > 0 && normalizeTagName(item.name).includes(query));
  }).sort((a, b) => a.name.localeCompare(b.name, "en") || a.id - b.id);
  const pages = Math.ceil(items.length / pageSize);
  const page = Math.min(filters.page, Math.max(1, pages));
  const start = (page - 1) * pageSize;
  const directory = itemDirectoryHref({ ...filters, page });

  return <div>
    <h1 className="page-title">Items</h1>
    <p className="meta">{current ? "Current patch" : "Last available Data Dragon catalog"} {publicPatch(catalog.patch) ?? catalog.patch}</p>
    <form key={directory} className={styles.filters} action="/items" method="get" role="search" aria-label="Filter items">
      <input className="inline" type="search" aria-label="Item name or ID" name="q" placeholder="Item name or ID" maxLength={80} defaultValue={filters.query}/>
      <select className="inline" id="item-scope" name="scope" aria-label="Item catalog" defaultValue={filters.allItems ? "all" : "shop"}>
        <option value="shop">Summoner’s Rift shop</option>
        <option value="all">All game items</option>
      </select>
      <button className="btn secondary small" type="submit">Apply</button>
    </form>
    {items.length ? <>
      <p className="meta" role="status">Showing {start + 1}–{Math.min(start + pageSize, items.length)} of {items.length} items · <a className={styles.scope} href="#item-scope">{filters.allItems ? "All game items" : "Summoner’s Rift shop"}</a></p>
      <ul className={styles.grid} role="list">
        {items.slice(start, start + pageSize).map(item => <li key={item.id}>
          <ItemPreview id={item.id} name={item.name} details={{effect:item.effect,statsLength:item.statsLength,gold:item.gold,patch:catalog.patch}}
            href={withSearchReturn(`/items/${item.id}`, directory === "/items" ? undefined : directory)}>
            <GameAssetIcon size={36} name={item.name} src={itemIconUrl(catalog.patch, item.id)}/>
            <span className={styles.identity}><strong>{item.name}</strong>{item.category && <small>{item.category}</small>}</span>
            <span className={styles.price}>{formatGold(item.gold)} gold</span>
          </ItemPreview>
        </li>)}
      </ul>
      {pages > 1 && <nav className={styles.pages} aria-label="Item pages">
        {page > 1 && <Link rel="prev" href={itemDirectoryHref({ ...filters, page: page - 1 })}>← Previous</Link>}
        <span>Page {page} of {pages}</span>
        {page < pages && <Link rel="next" href={itemDirectoryHref({ ...filters, page: page + 1 })}>Next <span>{start + pageSize + 1}–{Math.min(start + 2 * pageSize, items.length)}</span> →</Link>}
      </nav>}
    </> : <p role="status">No items match these filters. <Link href="/items">Clear filters</Link></p>}
  </div>;
}
