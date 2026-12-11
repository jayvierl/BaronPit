"use client";
import { GameAssetIcon } from "@/components/game-asset-icon";
import { itemIconUrl } from "@/lib/game-tags";
import { ItemPreview } from "@/components/item-preview";
import { buildsHref } from "@/lib/build-sharing";
import { publicPatch } from "@/lib/patch-notes";
import { useId, useState } from "react";
import Link from "next/link";
import type { RuneChoice, ShopItem } from "@/lib/build-catalog";
import { comparisonItemOptions, pathCost, type BuildPath } from "@/lib/build-comparison";
import styles from "./build-compare.module.css";

function RuneEditor({
  path,
  options,
  onChange,
}: {
  path: BuildPath;
  options: RuneChoice[];
  onChange: (patch: Partial<BuildPath>) => void;
}) {
  const chosen = options.filter((r) => path.runes.includes(r.id));
  const keystone = chosen.find((r) => r.slot === 0);
  function setKeystone(id: number) {
    const next = options.find((r) => r.id === id);
    const kept = next?.tree === keystone?.tree ? path.runes.filter((id) => id !== keystone?.id) : [];
    onChange({
      runes: id ? [id, ...kept] : [],
      secondaryTree: next?.tree === keystone?.tree ? path.secondaryTree : "",
    });
  }
  return (
    <details className={styles.runes}>
      <summary>
        {keystone?.name || (path.runeNotes ? "Author’s rune notes" : "Choose runes")}
        {chosen.length > 1 && ` + ${chosen.length - 1}`}
      </summary>
      {path.runeNotes && (
        <p>
          <strong>Author’s rune notes</strong>
          <br />
          {path.runeNotes}
        </p>
      )}
      {path.unavailableKeystone && <p className="meta">The author chose {path.unavailableKeystone}, which is unavailable in this comparison catalog.</p>}
      <label className="field">
        Keystone
        <select value={keystone?.id ?? ""} onChange={(e) => setKeystone(Number(e.target.value))}>
          <option value="">Choose a keystone</option>
          {options
            .filter((r) => r.slot === 0)
            .map((r) => (
              <option key={r.id} value={r.id}>
                {r.tree} · {r.name}
              </option>
            ))}
        </select>
      </label>
      {keystone && (
        <>
          <p className="meta">{keystone.effect}</p>
          {[1, 2, 3].map((slot) => {
            const group = options.filter((r) => r.tree === keystone.tree && r.slot === slot);
            const selected = chosen.find((r) => group.includes(r));
            return (
              <label className="field" key={slot}>
                {keystone.tree} · row {slot}
                <select
                  value={selected?.id ?? ""}
                  onChange={(e) =>
                    onChange({
                      runes: [
                        ...path.runes.filter((id) => id !== selected?.id),
                        ...(e.target.value ? [Number(e.target.value)] : []),
                      ],
                    })
                  }
                >
                  <option value="">Choose a rune</option>
                  {group.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
                {selected && <span className="meta">{selected.effect}</span>}
              </label>
            );
          })}
          <label className="field">
            Secondary path
            <select
              value={path.secondaryTree}
              onChange={(e) =>
                onChange({
                  secondaryTree: e.target.value,
                  runes: chosen.filter((r) => r.tree === keystone.tree).map((r) => r.id),
                })
              }
            >
              <option value="">Choose a secondary path</option>
              {[...new Set(options.map((r) => r.tree))]
                .filter((tree) => tree !== keystone.tree)
                .map((tree) => (
                  <option key={tree}>{tree}</option>
                ))}
            </select>
          </label>
          {path.secondaryTree && (
            <fieldset className={styles.secondary}>
              <legend>Up to two different rows</legend>
              {options
                .filter((r) => r.tree === path.secondaryTree && r.slot > 0)
                .map((r) => {
                  const active = path.runes.includes(r.id),
                    other = chosen.filter((c) => c.tree === path.secondaryTree && c.slot !== r.slot);
                  return (
                    <label key={r.id}>
                      <input
                        type="checkbox"
                        checked={active}
                        disabled={!active && other.length >= 2}
                        onChange={() =>
                          onChange({
                            runes: [
                              ...chosen
                                .filter((c) => c.tree !== r.tree || c.slot !== r.slot)
                                .map((c) => c.id),
                              ...(active ? [] : [r.id]),
                            ],
                          })
                        }
                      />
                      {r.name}
                      {active && <span className="meta"> · {r.effect}</span>}
                    </label>
                  );
                })}
            </fieldset>
          )}
        </>
      )}
    </details>
  );
}
function PathEditor({
  label,
  shopPatch,
  path,
  choices,
  itemOptions,
  runes,
  catalog,
  change,
  listId,
}: {
  label: string;
  shopPatch: string;
  path: BuildPath;
  choices: BuildPath[];
  itemOptions: ReturnType<typeof comparisonItemOptions>;
  runes: RuneChoice[];
  catalog: Map<number, ShopItem>;
  change: (p: BuildPath) => void;
  listId: string;
}) {
  const [query, setQuery] = useState("");
  const [customized, setCustomized] = useState(false);
  const candidate = itemOptions.find(({ label }) => label.toLowerCase() === query.trim().toLowerCase())?.item;
  function edit(patch: Partial<BuildPath>) {
    setCustomized(true);
    change({ ...path, ...patch, when: undefined });
  }
  return (
    <section className={styles.panel} aria-label={label}>
      <h2>{label}</h2>
      <label className="field">
        Starting build
        <select
          value={path.key}
          onChange={(e) => {
            const selected = choices.find((c) => c.key === e.target.value);
            if (selected) {
              change(selected);
              setQuery("");
              setCustomized(false);
            }
          }}
        >
          {choices.map((c) => (
            <option key={c.key} value={c.key}>
              {c.title}
            </option>
          ))}
        </select>
      </label>
      <p>{path.rationale || "The author shared no rationale."}</p>
      {path.post && (
        <Link href={`/post/${path.post}`}>Read the original build{publicPatch(path.patch) ? ` · Patch ${publicPatch(path.patch)}` : ""}</Link>
      )}
      <p className={styles.cost}>
        <strong>{pathCost(path.items, catalog).toLocaleString("en-US")}g</strong> · {path.items.length}/6
        items{customized && " · Edited"}
      </p>
      <ol className={styles.selections}>
        {path.items.map((id, index) => {
          const item = catalog.get(id);
          return (
            item && (
              <li key={`${id}-${index}`}>
                <div>
                  <ItemPreview id={id} name={item.name} details={{effect:item.effect,statsLength:item.statsLength,gold:item.gold,patch:shopPatch}}/>
                  <span className="meta"> · {item.gold.toLocaleString("en-US")}g</span>
                </div>
                <details>
                  <summary>Item effect</summary>
                  <p className={styles.effect}>{item.effect || "Riot lists no effect text for this item."}</p>
                </details>
                <button
                  type="button"
                  className="text-btn"
                  aria-label={`Remove ${item.name} from ${label}`}
                  onClick={() => edit({ items: path.items.filter((_, i) => i !== index) })}
                >
                  Remove
                </button>
              </li>
            )
          );
        })}
      </ol>
      {path.items.length < 6 && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (candidate) {
              edit({ items: [...path.items, candidate.id] });
              setQuery("");
            }
          }}
        >
          <label className="field">
            Add an item
            <input
              list={listId}
              placeholder="Search the shop"
              autoComplete="off"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          <button type="submit" className="btn secondary small" disabled={!candidate}>
            Add item
          </button>
        </form>
      )}
      <RuneEditor path={path} options={runes} onChange={edit} />
    </section>
  );
}
export function BuildCompare({
  shopPatch, items,
  runes,
  choices,
  initial, champion, compactEditors = false,
}: {
  shopPatch: string;
  items: ShopItem[];
  runes: RuneChoice[];
  choices: BuildPath[];
  initial?: string;
  champion?: string;
  compactEditors?: boolean;
}) {
  const initialA = choices.find((c) => c.key === initial) ?? choices[0];
  const [left, setLeft] = useState<BuildPath>(initialA);
  const [right, setRight] = useState<BuildPath>(choices.find((c) => c.key !== initialA.key) ?? initialA);
  const [matchup, setMatchup] = useState("");
  const listId = useId();
  const catalog = new Map(items.map((i) => [i.id, i]));
  const itemOptions = comparisonItemOptions(items);
  const leftName = left.key.startsWith("guide-") ? left.title.split(" · ")[0] : "Path A";
  const rightName = right.key.startsWith("guide-") ? right.title.split(" · ")[0] : "Path B";
  const distinctNames = leftName !== rightName;
  const labelA = distinctNames ? leftName : left.title !== right.title ? left.title.replace(/^.*? · /, "") : "Path A";
  const labelB = distinctNames ? rightName : left.title !== right.title ? right.title.replace(/^.*? · /, "") : "Path B";
  const difference = pathCost(left.items, catalog) - pathCost(right.items, catalog);
  return (
    <>
      <section className={styles.totals} aria-label="Gold comparison">
        {[left, right].map((path, index) => <div key={index}>
          <h2>{index === 0 ? labelA : labelB}</h2>
          <strong>{pathCost(path.items, catalog).toLocaleString("en-US")}g</strong>
          {path.when && <p>{path.when}</p>}
          <ol aria-label={`Path ${index === 0 ? "A" : "B"} items in order`}>
            {path.items.map((id, slot) => {
              const item = catalog.get(id);
              return item && <li key={slot}>
                <GameAssetIcon name={item.name} src={itemIconUrl(shopPatch, id)} size={24}/>
                {item.name}
              </li>;
            })}
          </ol>
          {path.items.length === 0 && <small>No items selected</small>}
        </div>)}
      </section>
      <p className={styles.summary} role="status">
        {difference === 0
          ? "Both paths cost the same."
          : `${difference > 0 ? labelA : labelB} costs ${Math.abs(difference).toLocaleString("en-US")}g more than ${difference > 0 ? labelB : labelA}.`}
        {matchup.trim() && ` Matchup note: ${matchup.trim()}.`}
      </p>
      {left.items.length > 0 && right.items.length > 0 && (left.items.length !== right.items.length || left.items.some((id, i) => id !== right.items[i])) && <details><summary>Compare item slots</summary><ul className={styles.differences} aria-label="Item changes from the first path to the second">
        {Array.from({length: Math.max(left.items.length,right.items.length)}, (_, index) => {
          const a = catalog.get(left.items[index]), b = catalog.get(right.items[index]);
          if (a?.id === b?.id) return null;
          return <li key={index}><span className="meta">Slot {index + 1}</span>{" "}
            {a && b ? <><strong>{b.name}</strong> replaces {a.name}</> : b ? <>Adds {b.name}</> : <>Removes {a?.name}</>}</li>;
        })}
      </ul></details>}
      <details className={styles.editorTools} open={!compactEditors}>
        <summary>Edit builds and runes</summary>
      <label className="field">
        Matchup note (optional)
        <input
          maxLength={160}
          placeholder="e.g. Leona and Kai’Sa"
          value={matchup}
          onChange={(e) => setMatchup(e.target.value)}
        />
      </label>
      <datalist id={listId}>
        {itemOptions.map(({ item, label }) => (
          <option key={item.id} value={label} />
        ))}
      </datalist>
      <div className={styles.grid}>
        <PathEditor
          label="Path A"
          path={left}
          change={setLeft}
          choices={choices}
          itemOptions={itemOptions}
          runes={runes}
          shopPatch={shopPatch} catalog={catalog}
          listId={listId}
        />
        <PathEditor
          label="Path B"
          path={right}
          change={setRight}
          choices={choices}
          itemOptions={itemOptions}
          runes={runes}
          shopPatch={shopPatch} catalog={catalog}
          listId={listId}
        />
      </div>
      </details>
      {champion && left.when && left.key.startsWith("guide-") && <Link className={styles.discuss} href={buildsHref({
        champion, compose: true, swap: left.key.slice("guide-".length),
      })}>Discuss an item swap <span aria-hidden="true">→</span></Link>}
    </>
  );
}
