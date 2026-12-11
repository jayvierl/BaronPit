import { formatGold } from "@/lib/item-presentation";
import { publicPatch } from "@/lib/patch-notes";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { GameAssetIcon } from "@/components/game-asset-icon";
import { BuildsLink } from "@/components/builds-link";
import { buildCatalog, shopListed } from "@/lib/build-catalog";
import { buildItemId, buildsHref } from "@/lib/build-sharing";
import { readSearchReturn } from "@/lib/search-scopes";
import { readItemDirectoryReturn } from "@/lib/item-navigation";
import styles from "@/app/builds/builds.module.css";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const itemId = buildItemId(id);
  if (!itemId) return {};
  const catalog = await buildCatalog();
  const item = catalog.items.find((i) => i.id === itemId);
  if (!item) return {};
  const patch = publicPatch(catalog.patch);
  const effect = item.effect.replace(/\s+/g, " ").trim().slice(0, 150);
  const title = `${item.name} — ${formatGold(item.gold)} Gold, Effects & Builds`;
  const description = `${item.name} costs ${formatGold(item.gold)} gold${patch ? ` on patch ${patch}` : ""}. ` +
    `${effect ? `${effect} ` : ""}See community builds with ${item.name} on Baron Pit.`;
  return {
    title,
    description,
    alternates: { canonical: `/items/${item.id}` },
    openGraph: { title, description },
    twitter: { title, description },
  };
}

export default async function ItemPage({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ from?: string }>;
}) {
  const [{ id }, { from }] = await Promise.all([params, searchParams]);
  const itemId = buildItemId(id);
  if (!itemId) notFound();
  const searchReturn = readSearchReturn(from);
  const directoryReturn = readItemDirectoryReturn(from);
  const itemOrigin = searchReturn ?? directoryReturn;
  const catalog = await buildCatalog();
  const item = catalog.items.find((i) => i.id === itemId);
  if (!item) notFound();
  const ingredients = (item.components ?? []).map(id => catalog.items.find(part => part.id === id));
  const recipe = item.combineGold != null && ingredients.length > 0 && ingredients.every(part => part != null) &&
    ingredients.reduce((sum, part) => sum + part.gold, item.combineGold) === item.gold;
  return (
    <div>
      <nav aria-label="Item navigation" className={styles.links}>
        {searchReturn && <Link className={styles.inlineLink} href={searchReturn}>← Back to search</Link>}
        <Link className={styles.inlineLink} href={directoryReturn ?? "/items"}>{searchReturn ? "Browse items" : "← Back to items"}</Link>
      </nav>
      <section className="card">
        <header className={styles.itemIdentity}>
          <GameAssetIcon size={56} name={item.name}
            src={`https://ddragon.leagueoflegends.com/cdn/${catalog.patch}/img/item/${item.id}.png`}/>
          <div>
            <h1 className="page-title">{item.name}</h1>
            <p className="meta">Total price · <strong>{formatGold(item.gold)} gold</strong> · Patch {publicPatch(catalog.patch) ?? "unavailable"}</p>
          </div>
        </header>
        <p style={{ whiteSpace: "pre-line" }}>
          {item.statsLength ? <><strong>{item.effect.slice(0, item.statsLength)}</strong>{item.effect.slice(item.statsLength)}</>
            : item.effect || "Riot lists no effect text for this item on this patch."}
        </p>
        {recipe && <details><summary>Item recipe</summary>
          <ul aria-label="Components">{ingredients.map((part, index) => part && <li key={index}>
            <Link href={`/items/${part.id}`}>{part.name}</Link> · {formatGold(part.gold)} gold
          </li>)}</ul>
          <p>Combine cost · {item.combineGold?.toLocaleString("en-US")} gold</p>
        </details>}
        <small className="meta">Data Dragon · Item ID {item.id}</small>
        {!shopListed(item) && <p className="meta">Outside the standard Summoner’s Rift shop.</p>}
      </section>
      <div className={styles.links}>
        <BuildsLink className="btn" href={buildsHref({ item: item.id, from: itemOrigin })}>See builds with this item</BuildsLink>
        {item.shop && <BuildsLink className="btn secondary" href={buildsHref({ item: item.id, compose: true, from: itemOrigin })}>Share a build with {item.name}</BuildsLink>}
        {item.shop && <BuildsLink className={styles.inlineLink} href={`/builds/compare?item=${item.id}`}>Compare this item in a build</BuildsLink>}
      </div>
    </div>
  );
}
