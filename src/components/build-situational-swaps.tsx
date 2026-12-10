import Link from "next/link";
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
        <p>Replace <Link href={"/items/" + replace} prefetch={false}>{names.get(replace)}</Link> with{" "}
          <Link href={"/items/" + item} prefetch={false}>{names.get(item)}</Link>.</p>
        <p className="meta">{tradeoff}</p>
      </li>)}
    </ul>
  </details>;
}
