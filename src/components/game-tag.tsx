"use client";

import { formatGold } from "@/lib/item-presentation";
import Link from "next/link";
import { playerStatsHref } from "@/lib/platforms";
import { CatalogPreviewLink } from "./catalog-preview-link";
import { GameAssetIcon } from "./game-asset-icon";
import {
  FALLBACK_PATCH,
  championIconUrl,
  findTagChampion,
  findTagItem,
  itemIconUrl,
  parseBodySegments,
  type TagRef,
} from "@/lib/game-tags";
import { useTagCatalog } from "@/lib/game-tags-client";
import styles from "./game-tag.module.css";

export function GameTagChip({ tag }: { tag: TagRef }) {
  if (tag.kind === "player") {
    return <Link className={styles.player} prefetch={false} href={playerStatsHref(tag.id, tag.name.slice(1)) + "&via=mention&playerKey=" + tag.key}
      aria-label={`${tag.name}, ${tag.id.toUpperCase()} player`}>{tag.name}</Link>;
  }
  return <CatalogTag tag={tag}/>;
}

function CatalogTag({ tag }: { tag: Exclude<TagRef, { kind: "player" }> }) {
  const catalog = useTagCatalog();
  const champion = tag.kind === "champion" && catalog ? findTagChampion(catalog, tag.id) : undefined;
  const item = tag.kind === "item" && catalog ? findTagItem(catalog, tag.id) : undefined;
  const name = champion?.name ?? item?.name ?? tag.name;
  const patch = tag.kind === "champion" ? (catalog?.championPatch ?? FALLBACK_PATCH) : (catalog?.itemPatch ?? FALLBACK_PATCH);
  const icon = tag.kind === "champion" ? championIconUrl(patch, tag.id) : itemIconUrl(patch, tag.id);
  const kindLabel = tag.kind === "champion" ? "Champion" : "Item";

  return (
    <CatalogPreviewLink href={tag.kind === "item" ? `/items/${encodeURIComponent(tag.id)}` : `/champions/${encodeURIComponent(tag.id)}`}
      className={`${styles.chip} ${tag.kind === "champion" ? styles.champion : styles.item}`}
      label={`${name}, ${kindLabel.toLowerCase()}`} preview={<>
        <span className={styles.cardHead}>
          <GameAssetIcon src={icon} name={name} size={44}/>
          <span>
            <span className={styles.cardName}>{name}</span>
            {champion && <span className={styles.cardSub}>{champion.title}</span>}
            {item && (
              <span className={styles.cardSub}>
                <strong>{formatGold(item.gold)} gold</strong>
                {!item.shop && " · Not in the current shop"}
              </span>
            )}
            {!champion && !item && <span className={styles.cardSub}>{kindLabel}</span>}
          </span>
        </span>
        {champion && champion.tags.length > 0 && <span className={styles.cardEffect}>{champion.tags.join(" · ")}</span>}
        {item?.effect && <span className={styles.cardEffect}>{item.effect}</span>}
        {catalog && !champion && !item && (
          <span className={styles.cardEffect}>Not in the current patch catalog.</span>
        )}
      </>}>
      <GameAssetIcon src={icon} name={name} size={18}/>
      <span>{name}</span>
    </CatalogPreviewLink>
  );
}

/** Render a body with tag tokens as chips and everything else as plain text. */
export function TaggedText({ body }: { body: string }) {
  const segments = parseBodySegments(body);
  return (
    <>
      {segments.map((segment, i) =>
        segment.type === "text" ? (
          <span key={i}>{segment.text}</span>
        ) : (
          <GameTagChip key={i} tag={segment.tag} />
        ),
      )}
    </>
  );
}
