import { ItemPreview } from "@/components/item-preview";
import { TryBuild } from "./try-build";
import Link from "next/link";
import { championBuildGuides, dailyBuildGuide, GUIDE_VERSION, type BuildGuide } from "@/lib/champion-build-guides";
import { buildsHref } from "@/lib/build-sharing";
import { publicPatch } from "@/lib/patch-notes";
import roster from "@/lib/champion-catalog.json";
import shop from "@/lib/build-catalog.json";
import { ChampionPortrait } from "./champion-portrait";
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
    <div className={styles.kicker}><h2>Build of the day</h2><time dateTime={iso}>{date} UTC</time></div>
    <div className={styles.identity}>
      <ChampionPortrait id={champion} patch={roster.patch} size={52}/>
      <div>
        <Link className={styles.title} href={guideHref(champion, guide)} prefetch={false}>{title}</Link>
        <p className={styles.sequence}>{guide.items.map((id,index) => <span key={id}>{index>0 && " → "}<ItemPreview id={id} name={itemNames.get(id) ?? "Item "+id}/></span>)}</p>
      </div>
    </div>
    <p className={styles.reason}>{guide.when}</p>
    <div className={styles.foot}><TryBuild champion={champion} slug={guide.slug}/><small>Editorial pick · Guide patch {guidePatch}</small>
      <Link href={browse ? "/builds" : guideHref(champion, guide)} prefetch={false}>{browse ? "Browse all builds" : "Open build"} <span aria-hidden="true">→</span></Link></div>
  </section>;
}

export function ChampionGuideLinks({id, name}: {id: string; name: string}) {
  const guides = championBuildGuides(id);
  if (!guides.length) return null;
  return <nav className={styles.quick} aria-label={name + " build paths"}>
    <h2>Build paths for {name}</h2>
    {guides.map(guide => <Link key={guide.slug} href={guideHref(id, guide)} prefetch={false}>{guide.title} <span aria-hidden="true">→</span></Link>)}
  </nav>;
}

export function ChampionGuides({id, name}: {id: string; name: string}) {
  const guides = championBuildGuides(id);
  if (!guides.length) return null;
  return <section className={styles.guides} aria-label={name + " build paths"}>
    <h2>Build paths for {name}</h2>
    <p className="meta">Editorial core items · Summoner’s Rift · Guide patch {guidePatch}</p>
    {guides.map(guide => <article className={styles.path} key={guide.slug} id={"guide-" + guide.slug}>
      <h3>{guide.title}</h3>
      <ol aria-label="Core item order">{guide.items.map(id => <li key={id}><ItemPreview id={id} name={itemNames.get(id) ?? "Item "+id}/></li>)}</ol>
      <p>{guide.when}</p>
      <p><strong>Trade-off</strong> · {guide.tradeoff}</p>
      <BuildSituationalSwaps guide={guide}/>
      <div className={styles.actions}><TryBuild champion={id} slug={guide.slug}/>
        <Link href={buildsHref({champion:id,compose:true,swap:guide.slug})}>Discuss an item swap</Link></div>
    </article>)}
    <Link className={styles.compare} href={`/builds/compare?champ=${encodeURIComponent(id)}`} prefetch={false}>Compare these paths <span aria-hidden="true">→</span></Link>
  </section>;
}
