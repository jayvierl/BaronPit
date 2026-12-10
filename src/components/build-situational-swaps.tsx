import { ItemPreview } from "@/components/item-preview";
import { ShareLink } from "./share-link";
import { shareGuideHref } from "@/lib/build-sharing";
import type { BuildGuide } from "@/lib/champion-build-guides";
import { championBuildSwaps } from "@/lib/champion-build-swaps";
import shop from "@/lib/build-catalog.json";
import styles from "./build-situational-swaps.module.css";

const names = new Map(shop.items.map(item => [item.id, item.name]));

export function BuildSituationalSwaps({ champion, guide, choice }: { champion: string; guide: BuildGuide; choice?: number }) {
  const swaps = championBuildSwaps(guide);
  if (!swaps.length) return null;
  return <details className={styles.details} open={swaps.some(s => s.item === choice) || undefined}>
    <summary>Situational swaps</summary>
    <ul className={styles.swaps}>
      {swaps.map(({ replace, item, when, tradeoff }) => <li key={item} id={`swap-${guide.slug}-${item}`}>
        <strong>{when}</strong>
        <p>Replace <ItemPreview id={replace} name={names.get(replace) ?? "Item "+replace}/> with{" "}
          <ItemPreview id={item} name={names.get(item) ?? "Item "+item}/>.</p>
        <p className="meta">{tradeoff}</p><ShareLink kind="swap" path={shareGuideHref(champion,guide.slug,item)}/>
      </li>)}
    </ul>
  </details>;
}
