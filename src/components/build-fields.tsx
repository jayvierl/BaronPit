"use client";

import { useId } from "react";
import type { PostDraft } from "@/lib/composer-draft";
import { publicPatch } from "@/lib/patch-notes";
import { GameAssetIcon } from "./game-asset-icon";
import styles from "./composer.module.css";

export type BuildShop = { patch: string; current: boolean; choices: { id: number; name: string }[]; keystones: { id: number; name: string; tree: string }[] };

export function BuildItemSearch({ value, choices, onChange, onSelect, disabled, label = "Search items" }: {
  value: string; choices?: BuildShop["choices"]; onChange: (value: string) => void; onSelect: (id: number) => void;
  disabled?: boolean; label?: string;
}) {
  const query = value.trim().toLowerCase();
  const matches = query && choices ? choices.filter(({ name }) => name.toLowerCase().includes(query)).slice(0, 8) : [];
  return <>
    <label>{label}
      <input className="inline" type="search" maxLength={120} placeholder="Search the item shop" value={value}
        disabled={!choices || disabled} onChange={event => onChange(event.target.value)}/>
    </label>
    {!!choices && query && <div role="status" className="meta">{matches.length ? null : "No purchasable items match that name."}</div>}
    {matches.length > 0 && <ul className={styles.buildChoices} aria-label="Matching items">
      {matches.map(({ name, id }) => <li key={id}><button className="chip" type="button" disabled={disabled}
        onClick={() => onSelect(id)}>{name}{matches.some(other => other.id !== id && other.name === name) ? ` (${id})` : ""}</button></li>)}
    </ul>}
  </>;
}

export function BuildFields({ draft, edit, champions, lockedChampion, patch, shop, shopError, retry }: {
  draft: PostDraft; edit: (changes: Partial<PostDraft>) => void; champions: string[]; lockedChampion?: string;
  patch: string; shop: BuildShop | null; shopError: boolean; retry: () => void;
}) {
  const listId = useId();
  const { champion, items, itemQuery, runes, offMeta, keystoneId } = draft;
  const available = shop?.choices ?? [];
  const selected = items.map(id => [id, available.find(item => item.id === id)?.name] as const);
  const unavailableKeystone = keystoneId !== null && !shop?.keystones.some(rune => rune.id === keystoneId);

  return <div className={styles.buildFields}>
    <p className="meta">
      {shop ? `Current patch ${publicPatch(patch) ?? patch} · Summoner’s Rift shop` : !shopError && "Checking Riot’s current item and rune catalog…"}
    </p>
    <div className={styles.buildRow}>
      <label>Champion
        <input className="inline" maxLength={64} placeholder="Choose a champion" value={champion} readOnly={!!lockedChampion}
          list={lockedChampion ? undefined : listId} onChange={event => edit({ champion: event.target.value })}/>
        {!lockedChampion && <datalist id={listId}>{champions.map(id => <option key={id} value={id}/>)}</datalist>}
      </label>
      <label>Keystone <span className="meta">(optional)</span>
        <select className="inline" value={keystoneId ?? ""} disabled={!shop} onChange={event => edit({ keystoneId: Number(event.target.value) || null })}>
          <option value="">Choose a keystone</option>
          {unavailableKeystone && <option value={keystoneId}>Previously selected keystone is unavailable</option>}
          {shop?.keystones.map(rune => <option key={rune.id} value={rune.id}>{rune.name} · {rune.tree}</option>)}
        </select>
      </label>
    </div>
    <BuildItemSearch value={itemQuery} choices={shop?.choices} onChange={itemQuery => edit({ itemQuery })} disabled={items.length >= 6}
      onSelect={id => edit({ items: [...items, id], itemQuery: "" })}/>
    {shopError && <p role="alert" className="meta">Riot’s current catalog is unavailable. Your choices and draft are kept. <button type="button" className="text-btn" onClick={retry}>Retry</button></p>}
    <div className={styles.buildItems}>
      <p className="meta" aria-live="polite">{items.length} of 6 item slots used</p>
      {selected.length > 0 && <ol className={styles.buildChoices} aria-label="Selected items in build order">
        {selected.map(([id, name], index) => <li key={`${id}:${index}`}>
          <button type="button" className="chip" aria-label={`Remove ${name ?? `item ${id}`}, slot ${index + 1}`} onClick={() => edit({ items: items.filter((_, i) => i !== index) })}>
            {name && <GameAssetIcon src={`https://ddragon.leagueoflegends.com/cdn/${patch}/img/item/${id}.png`} name={name} size={22}/>}
            <span>{name ?? `Item ${id}${shop ? " unavailable" : ""}`}</span><span aria-hidden="true">×</span>
          </button>
        </li>)}
      </ol>}
    </div>
    <label>Rune notes <span className="meta">(optional)</span>
      <input className="inline" maxLength={240} placeholder="Secondary tree or situational choices" value={runes} onChange={event => edit({ runes: event.target.value })}/>
    </label>
    <label className={styles.offMeta}><input type="checkbox" checked={offMeta} onChange={event => edit({ offMeta: event.target.checked })}/> Off-meta build</label>
  </div>;
}
