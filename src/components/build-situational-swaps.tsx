import { GameAssetIcon } from "./game-asset-icon";
import { itemIconUrl } from "@/lib/game-tags";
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
        <p className={styles.exchange}>{[replace, item].map((id, index) => {
          const name = names.get(id) ?? "Item " + id;
          return <span key={id}>{index === 1 && <span aria-label="replaced by"> → </span>}
            <ItemPreview id={id} name={name}><GameAssetIcon size={24} name={name} src={itemIconUrl(shop.patch, id)}/>{name}</ItemPreview>
          </span>;
        })}</p>
        <strong>{when}</strong>
        <p className="meta">{tradeoff}</p><ShareLink kind="swap" path={shareGuideHref(champion,guide.slug,item)}/>
      </li>)}
    </ul>
  </details>;
}
