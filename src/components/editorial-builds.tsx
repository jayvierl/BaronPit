import { ItemPreview } from "@/components/item-preview";
import { TryBuild } from "./try-build";
import Link from "next/link";
import { BuildsLink } from "./builds-link";
import { championBuildGuides, dailyBuildGuide, GUIDE_VERSION, type BuildGuide } from "@/lib/champion-build-guides";
import { ThreadIcon } from "./thread-icon";
import { ShareLink } from "./share-link";
import { GameAssetIcon } from "./game-asset-icon";
import { itemIconUrl } from "@/lib/game-tags";
import { pathCost } from "@/lib/build-comparison";
import type { BuildCatalog } from "@/lib/build-catalog";
import { buildsHref, shareGuideHref } from "@/lib/build-sharing";
import { publicPatch } from "@/lib/patch-notes";
import roster from "@/lib/champion-catalog.json";
import shop from "@/lib/build-catalog.json";
import { BuildBanner } from "./build-banner";
import { BuildSituationalSwaps } from "./build-situational-swaps";
import styles from "./editorial-builds.module.css";

const itemNames = new Map(shop.items.map(item => [item.id, item.name]));
// Edition verified against the Riot shop for all published cores. Updating the live shop alone does not re-review a guide.
const guidePatch = publicPatch(GUIDE_VERSION);

function guideHref(champion: string, guide: BuildGuide) {
  return buildsHref({champion}) + "#guide-" + guide.slug;
}

export function DailyBuild({day, browse = false}: {day: Date; browse?: boolean}) {
  const {champion, guide} = dailyBuildGuide(day);
  const name = roster.list.find(entry => entry.id === champion)?.name ?? champion;
  const title = guide.title.startsWith(name + " · ") ? guide.title : name + " · " + guide.title;
  const iso = day.toISOString().slice(0, 10);
  const date = day.toLocaleDateString("en-US", {month: "short", day: "numeric", timeZone: "UTC"});
  return <section className={styles.feature} aria-label="Build of the day">
    <BuildBanner champion={champion}>
      <div className={styles.kicker}><h2>Build of the day</h2><time dateTime={iso}>{date} UTC</time></div>
      <BuildsLink className={styles.title} href={`/builds/compare?${new URLSearchParams({ champ: champion, guide: guide.slug })}`}>
        {title} <ThreadIcon name="forward"/>
      </BuildsLink>
    </BuildBanner>
    <p className={styles.useCase}>{guide.when}</p>
    <ol className={styles.sequence} aria-label="Featured item order">{guide.items.map(id => {
      const name = itemNames.get(id) ?? "Item " + id;
      return <li key={id}><ItemPreview id={id} name={name} label={name} className={styles.itemLink}>
        <GameAssetIcon size={26} name={name} src={itemIconUrl(shop.patch, id)}/>{name}
      </ItemPreview></li>;
    })}</ol>
    <div className={styles.foot}>
      <small>Editorial pick · <span className="keep-together">Guide patch {guidePatch}</span></small>
      <BuildsLink href={guideHref(champion, guide)}>Full guide</BuildsLink>
      {!browse && <TryBuild champion={champion} slug={guide.slug}/>}</div>
  </section>;
}

export function ChampionGuideLinks({id, name}: {id: string; name: string}) {
  const guides = championBuildGuides(id);
  if (!guides.length) return null;
  return <nav className={styles.quick} aria-label={name + " build paths"}>
    <h2>Build paths for {name}</h2>
    {guides.map(guide => <Link key={guide.slug} href={guideHref(id, guide)} prefetch={false}>{guide.title} <ThreadIcon name="forward"/></Link>)}
  </nav>;
}

export function ChampionGuides({id, name, catalog, saved, selectedSlug, choice}: {id: string; name: string; catalog: BuildCatalog; saved?: ReadonlyMap<string,number>; selectedSlug?: string; choice?: number}) {
  const guides = championBuildGuides(id);
  if (!guides.length) return null;
  const shopItems = new Map(catalog.items.map(item => [item.id, item]));
  return <section className={styles.guides} aria-label={name + " build paths"}>
    <h2>Build paths for {name}</h2>
    <p className="meta">Editorial core items · Summoner’s Rift · {catalog.patch === GUIDE_VERSION ? <span className="keep-together">Guide patch {guidePatch}</span> : <>
      <span className="keep-together">Reviewed on {guidePatch}</span> · <span className="keep-together">Priced on {publicPatch(catalog.patch)}</span>
    </>}</p>
    {guides.map(guide => <article className={styles.path} key={id + guide.slug} id={"guide-" + guide.slug}>
      <h3>{guide.title}</h3>
      <p>{guide.when}</p>
      <ol aria-label="Core item order">{guide.items.map(id => {
        const item = shopItems.get(id);
        const name = item?.name ?? itemNames.get(id) ?? "Item " + id;
        return <li key={id}><ItemPreview id={id} name={name} label={name} className={styles.itemLink} details={item && {effect:item.effect,gold:item.gold,statsLength:item.statsLength,patch:catalog.patch}}>
          <GameAssetIcon size={32} name={name} src={itemIconUrl(catalog.patch,id)}/>{name}
        </ItemPreview></li>;
      })}</ol>
      {guide.items.every(id => shopItems.has(id)) && <small className="meta">
        Core cost · <span className="keep-together">{pathCost(guide.items,shopItems).toLocaleString("en-US")} gold</span>
      </small>}
      <p><strong>Trade-off</strong> · {guide.tradeoff}</p>
      <BuildSituationalSwaps champion={id} guide={guide} choice={selectedSlug === guide.slug ? choice : undefined}/>
      <div className={styles.actions}><TryBuild champion={id} slug={guide.slug} initialId={saved?.get(guide.slug)}/>
        <Link href={buildsHref({champion:id,compose:true,swap:guide.slug})}>Discuss an item swap</Link><ShareLink kind="guide" path={shareGuideHref(id,guide.slug)}/></div>
    </article>)}
    <Link className={styles.compare} href={`/builds/compare?champ=${encodeURIComponent(id)}`} prefetch={false}>Compare these paths <ThreadIcon name="forward"/></Link>
  </section>;
}
