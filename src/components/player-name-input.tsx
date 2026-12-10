"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { PLATFORMS } from "@/lib/platforms";
import type { SearchSuggestion } from "@/lib/search-suggestions";
import { ChampionPortrait } from "./champion-portrait";
import { GameAssetIcon } from "./game-asset-icon";
import { MatchedName } from "./matched-name";
import styles from "./player-name-input.module.css";

type Props = {
  name: string;
  label: string;
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
  scope: "all" | "league" | "players" | "people";
  region?: string;
  onSelect: (suggestion: SearchSuggestion) => void;
  required?: boolean;
  maxLength?: number;
  visibleLabel?: boolean;
};

type Reply = { key: string; suggestions: SearchSuggestion[]; failed?: boolean; unavailable?: "names" | "catalog" };

export function PlayerNameInput({ name, label, placeholder, value, onChange, scope, region, onSelect, required, maxLength = 80, visibleLabel }: Props) {
  const listId = useId();
  const inputId = useId();
  const list = useRef<HTMLUListElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const hydrated = useRef(false);
  const [open, setOpen] = useState(false);
  const [composing, setComposing] = useState(false);
  const [active, setActive] = useState(-1);
  const [reply, setReply] = useState<Reply | null>(null);
  const query = value.trim();
  const params = new URLSearchParams({ scope, q: query });
  if (region) params.set("region", region);
  const key = open && !composing && Array.from(query).length >= 2 && !query.startsWith("#") ? params.toString() : "";
  const current = key && reply?.key === key ? reply : null;
  const options = current?.suggestions ?? [];
  const expanded = Boolean(current);

  useEffect(() => {
    if (hydrated.current || !input.current) return;
    hydrated.current = true;
    // The browser accepts text in the server-rendered field before React attaches.
    if (input.current.value !== value) onChange(input.current.value);
    if (document.activeElement === input.current) setOpen(true);
  }, [onChange, value]);

  useEffect(() => {
    if (!key) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch(`/api/search/suggestions?${key}`, { signal: controller.signal, cache: "no-store" });
        if (!response.ok) throw new Error("Suggestions unavailable");
        const { suggestions, unavailable } = await response.json();
        if (!Array.isArray(suggestions)) throw new Error("Invalid suggestions");
        if (!controller.signal.aborted) setReply({ key, suggestions, unavailable });
      } catch {
        if (!controller.signal.aborted) setReply({ key, suggestions: [], failed: true });
      }
    }, 160);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [key]);

  function close() {
    setOpen(false);
    setActive(-1);
    setReply(null);
  }

  function choose(option: SearchSuggestion) {
    close();
    onSelect(option);
  }

  function keyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (composing || event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
    if (event.key === "Escape" && open && query) {
      event.preventDefault();
      close();
    } else if (event.key === "Enter" && options[active]) {
      event.preventDefault();
      choose(options[active]);
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      setOpen(true);
      if (!options.length) return;
      event.preventDefault();
      const next = event.key === "ArrowDown" ? (active + 1) % options.length
        : active <= 0 ? options.length - 1 : active - 1;
      setActive(next);
      list.current?.children[next]?.scrollIntoView({ block: "nearest" });
    }
  }

  const warning = current?.failed ? "Suggestions are temporarily unavailable."
    : current?.unavailable === "names" ? "Player and profile suggestions are temporarily unavailable."
    : current?.unavailable === "catalog" ? "Game suggestions are temporarily unavailable." : "";
  const empty = scope === "all" ? "No matching champions, stored players or community profiles. To look up a new player, use Player Stats with their full Riot ID and region."
    : scope === "players" ? "No matching stored players. For a first-time player lookup, enter the full Riot ID and region."
    : scope === "people" ? "No matching community profiles." : "No matching champions or shop items.";
  const message = warning || (current && !options.length ? empty : "");
  const announcement = [options.length ? `${options.length} suggestion${options.length === 1 ? "" : "s"} available.` : "", message].filter(Boolean).join(" ");
  return <div className={styles.field}>
    {visibleLabel && <label className={styles.visibleLabel} htmlFor={inputId}>{label}</label>}
    <input ref={input} id={inputId} type="search" role="combobox" name={name} value={value} placeholder={placeholder} aria-label={label}
      aria-autocomplete="list" aria-expanded={expanded} aria-controls={listId}
      aria-activedescendant={options[active] ? `${listId}-${active}` : undefined}
      autoComplete="off" spellCheck={false} enterKeyHint="search" required={required} maxLength={maxLength}
      onChange={event => {
        const next = event.target.value;
        onChange(next);
        setActive(-1);
        if (next.trim() !== query) setReply(null);
        setOpen(true);
      }}
      onFocus={() => setOpen(true)} onClick={() => setOpen(true)} onBlur={close} onKeyDown={keyDown}
      onCompositionStart={() => { setComposing(true); setActive(-1); }} onCompositionEnd={() => setComposing(false)}/>
    <div className={styles.popup} hidden={!expanded}>
      <ul id={listId} ref={list} role="listbox" aria-label={scope === "all" || scope === "league" ? "Search suggestions" : "Name suggestions"} className={styles.list}>
        {options.map((item, index) => {
          const text = item.kind === "player" ? item.riotId : item.name;
          const tag = item.kind === "player" ? text.lastIndexOf("#") : -1;
          const detail = item.kind === "player"
            ? ["Stored Riot player", PLATFORMS.find(p => p.id === item.platform)?.label ?? item.platform, item.rank].filter(Boolean).join(" · ")
            : item.kind === "champion" ? ["Champion", ...item.classes].join(" · ")
            : item.kind === "item" ? `Item · ${item.gold.toLocaleString("en-US")} gold` : "Community profile";
          const key = item.kind === "player" ? `player/${item.platform}/${item.riotId}` : `${item.kind}/${item.id}`;
          return <li key={key} id={`${listId}-${index}`}
            role="option" aria-selected={active === index} className={styles.option}
            onPointerDown={event => { if (event.button === 0) event.preventDefault(); }} onClick={() => choose(item)}>
            {item.kind === "champion" && <ChampionPortrait id={item.id} patch={item.patch} size={32} compact/>}
            {item.kind === "item" && <GameAssetIcon size={32} name={item.name} src={`https://ddragon.leagueoflegends.com/cdn/${item.patch}/img/item/${item.id}.png`}/>}
            <span className={styles.identity}><strong><MatchedName name={tag < 0 ? text : text.slice(0, tag)} query={query}/></strong>{tag >= 0 && <span>{text.slice(tag)}</span>}</span>{" "}
            <small>{detail}</small>
          </li>;
        })}
      </ul>
      {message && <p className={styles.message} aria-hidden="true">{message}</p>}
    </div>
    <span role="status" className="sr-only">{announcement}</span>
  </div>;
}
