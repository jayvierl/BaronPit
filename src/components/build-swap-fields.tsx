"use client";

import type { BuildSwapGuide } from "@/lib/build-swap";
import type { PostDraft } from "@/lib/composer-draft";
import { publicPatch } from "@/lib/patch-notes";
import { BuildItemSearch, type BuildShop } from "./build-fields";
import styles from "./composer.module.css";

export function BuildSwapFields({ guide, draft, edit, shop, shopError, retry }: {
  guide: BuildSwapGuide; draft: PostDraft; edit: (changes: Partial<PostDraft>) => void;
  shop: BuildShop | null; shopError: boolean; retry: () => void;
}) {
  const original = guide.items.find(item => item.id === draft.swapOriginalId);
  const available = shop?.choices.filter(choice => !guide.items.some(item => item.id === choice.id));
  const replacement = available?.find(item => item.id === draft.swapReplacementId);
  const sourceUnavailable = !!shop && guide.items.some(item => !shop.choices.some(choice => choice.id === item.id));

  return <div className={styles.buildFields}>
    {shop && <p className="meta">Current patch {publicPatch(shop.patch) ?? shop.patch} · Summoner’s Rift shop</p>}
    {!shop && !shopError && <p role="status" className="meta">Checking Riot’s current item catalog…</p>}
    {shopError && <p role="alert" className="meta">Riot’s current item catalog is unavailable. Your draft is kept. <button type="button" className="text-btn" onClick={retry}>Retry</button></p>}
    {sourceUnavailable && <p role="status" className="meta">This guide includes an item that is unavailable in the current shop.</p>}
    <label>Item to replace
      <select className="inline" value={original?.id ?? ""} disabled={!shop || sourceUnavailable}
        onChange={event => edit({ swapOriginalId: Number(event.target.value) || null, swapReplacementId: null, itemQuery: "" })}>
        <option value="">Select an item from the guide</option>
        {guide.items.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select>
    </label>
    <BuildItemSearch label="Search replacement items" value={draft.itemQuery} choices={available}
      disabled={!original || sourceUnavailable} onChange={itemQuery => edit({ itemQuery })}
      onSelect={id => edit({ swapReplacementId: id, itemQuery: "" })}/>
    {original && replacement && <p role="status"><strong>Replace {original.name}</strong> with <strong>{replacement.name}</strong>.</p>}
    {shop && draft.swapReplacementId && !replacement && <p className="meta" role="status">The previous replacement is unavailable. Choose a different item.</p>}
    <label className={styles.offMeta}><input type="checkbox" checked={draft.offMeta}
      onChange={event => edit({ offMeta: event.target.checked })}/> Off-meta build</label>
  </div>;
}
