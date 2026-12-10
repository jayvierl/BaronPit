import { ItemPreview } from "@/components/item-preview";
import type { BuildGuide } from "@/lib/champion-build-guides";
import { championBuildSwaps } from "@/lib/champion-build-swaps";
import shop from "@/lib/build-catalog.json";
import styles from "./build-situational-swaps.module.css";

const names = new Map(shop.items.map(item => [item.id, item.name]));

export function BuildSituationalSwaps({ guide }: { guide: BuildGuide }) {
  const swaps = championBuildSwaps(guide);
  if (!swaps.length) return null;
  return <details className={styles.details}>
    <summary>Situational swaps</summary>
    <ul className={styles.swaps}>
      {swaps.map(({ replace, item, when, tradeoff }) => <li key={item}>
        <strong>{when}</strong>
        <p>Replace <ItemPreview id={replace} name={names.get(replace) ?? "Item "+replace}/> with{" "}
          <ItemPreview id={item} name={names.get(item) ?? "Item "+item}/>.</p>
        <p className="meta">{tradeoff}</p>
      </li>)}
    </ul>
  </details>;
}
