"use client";

import { formatGold } from "@/lib/item-presentation";
import { useEffect, useState, type ReactNode } from "react";
import { CatalogPreviewLink } from "./catalog-preview-link";
import { loadTagCatalog } from "@/lib/game-tags-client";
import { publicPatch } from "@/lib/patch-notes";
import { GameAssetIcon } from "./game-asset-icon";
import styles from "./item-preview.module.css";

type ItemDetails = { effect: string; gold: number; patch: string; statsLength?: number };
type Props = { id: number; name: string; href?: string; children?: ReactNode; label?: string; className?: string; details?: ItemDetails };

function PreviewContents({ id, name, details }: Pick<Props, "id" | "name" | "details">) {
  const [loaded, setLoaded] = useState<ItemDetails | null | undefined>(undefined);
  useEffect(() => {
    if (details) return;
    let active = true;
    void loadTagCatalog().then(catalog => {
      const item = catalog?.items.find(entry => entry.id === id);
      if (active) setLoaded(item && catalog ? { ...item, patch: catalog.itemPatch } : null);
    });
    return () => { active = false; };
  }, [id, details]);
  const item = details ?? loaded;
  let description: ReactNode = "Loading item details…";
  if (item === null) description = "Item details are unavailable.";
  if (item) {
    description = item.statsLength
      ? <><b>{item.effect.slice(0, item.statsLength)}</b>{item.effect.slice(item.statsLength)}</>
      : item.effect.trim() || "Riot lists no description for this item.";
  }
  return <>
    <span className={styles.heading}>
      <span className={styles.art}>{item && <GameAssetIcon size={44} name={name} src={`https://ddragon.leagueoflegends.com/cdn/${item.patch}/img/item/${id}.png`}/>}</span>
      <span><strong>{name}</strong>{item && <small>{formatGold(item.gold)} gold · Patch {publicPatch(item.patch) ?? item.patch}</small>}</span>
    </span>
    <span data-item-description="" className={styles.description}>{description}</span>
  </>;
}

export function ItemPreview({ id, name, details, href, children, label, className }: Props) {
  return <CatalogPreviewLink href={href ?? "/items/" + id} label={label} className={className}
    touchLabel={"Preview " + name} preview={<PreviewContents key={id} id={id} name={name} details={details}/>}>
    {children ?? name}
  </CatalogPreviewLink>;
}
