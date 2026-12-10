"use client";

import { formatGold } from "@/lib/item-presentation";
import Link from "next/link";
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { loadTagCatalog } from "@/lib/game-tags-client";
import { publicPatch } from "@/lib/patch-notes";
import { GameAssetIcon } from "./game-asset-icon";
import styles from "./item-preview.module.css";

type ItemDetails = { effect: string; gold: number; patch: string; statsLength?: number };
type Props = { id: number; name: string; href?: string; children?: ReactNode; label?: string; className?: string; details?: ItemDetails };

function PreviewContents({id,name,details}: Pick<Props,"id"|"name"|"details">) {
  const [loaded,setLoaded] = useState<ItemDetails | null | undefined>(undefined);
  useEffect(() => {
    if (details) return;
    let active = true;
    void loadTagCatalog().then(catalog => {
      const item = catalog?.items.find(entry => entry.id === id);
      if (active) setLoaded(item && catalog ? { effect:item.effect,statsLength:item.statsLength,gold:item.gold,patch:catalog.itemPatch } : null);
    });
    return () => { active = false; };
  }, [id,details]);
  const item = details ?? loaded;
  return <>
    <span className={styles.heading}>
      {item && <GameAssetIcon size={44} name={name} src={`https://ddragon.leagueoflegends.com/cdn/${item.patch}/img/item/${id}.png`}/>}
      <span><strong>{name}</strong>{item && <small>{formatGold(item.gold)} gold · Patch {publicPatch(item.patch) ?? item.patch}</small>}</span>
    </span>
    <span data-item-description="" className={styles.description}>{item?.statsLength ? <><b>{item.effect.slice(0,item.statsLength)}</b>{item.effect.slice(item.statsLength)}</> : item === undefined ? "Loading item details…" : item === null
      ? "Item details are unavailable." : item.effect.trim() || "Riot lists no description for this item."}</span>
  </>;
}

export function ItemPreview({id,name,details,href,children,label,className}: Props) {
  const anchor = useRef<HTMLSpanElement>(null);
  const panel = useRef<HTMLSpanElement>(null);
  const timeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [open,setOpen] = useState(false);
  const tooltipId = useId();
  function cancelClose() {
    if (timeout.current !== null) clearTimeout(timeout.current);
    timeout.current = null;
  }
  function show() {
    cancelClose();
    document.dispatchEvent(new CustomEvent("item-preview-open", {detail:anchor.current}));
    setOpen(true);
  }
  function leave() {
    cancelClose();
    if (!anchor.current?.contains(document.activeElement)) timeout.current = setTimeout(()=>setOpen(false),160);
  }
  useEffect(()=>()=>{ if (timeout.current !== null) clearTimeout(timeout.current); },[]);
  useLayoutEffect(()=>{
    if (!open || !panel.current || !anchor.current) return;
    const tip = panel.current, trigger = anchor.current;
    function position() {
      const rect = trigger.getBoundingClientRect(), box = tip.getBoundingClientRect();
      const width = document.documentElement.clientWidth, height = window.innerHeight;
      if (rect.bottom < 0 || rect.top > height) { setOpen(false); return; }
      const left = Math.min(Math.max(8,rect.left),width-box.width-8);
      const below = rect.bottom+6;
      const top = below+box.height <= height-8 ? below : Math.max(8,rect.top-box.height-6);
      tip.style.left = left+"px"; tip.style.top = top+"px";
    }
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !trigger.contains(event.target) && !tip.contains(event.target)) setOpen(false);
    };
    const otherPreview = (event: Event) => { if ((event as CustomEvent).detail !== trigger) setOpen(false); };
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    position();
    const observer = new ResizeObserver(position);
    observer.observe(tip);
    document.addEventListener("item-preview-open",otherPreview);
    document.addEventListener("keydown",escape);
    document.addEventListener("pointerdown",outside);
    window.addEventListener("scroll",position,true);
    window.addEventListener("resize",position);
    return ()=>{
      document.removeEventListener("item-preview-open",otherPreview);
      observer.disconnect(); document.removeEventListener("keydown",escape);
      document.removeEventListener("pointerdown",outside); window.removeEventListener("scroll",position,true);
      window.removeEventListener("resize",position);
    };
  },[open]);
  return <span ref={anchor} className={styles.anchor}
    onPointerEnter={e=>{if(e.pointerType!=="touch") show();}} onPointerLeave={e=>{if(e.pointerType!=="touch") leave();}}
    onBlur={e=>{if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);}}>
    <Link className={className} href={href ?? "/items/"+id} prefetch={false} onFocus={show}
      aria-label={label} aria-describedby={open ? tooltipId : undefined}>{children ?? name}</Link>
    <button className={styles.peek} type="button" aria-label={"Preview "+name} aria-expanded={open} aria-describedby={open ? tooltipId : undefined}
      onClick={()=>{if(open) setOpen(false); else show();}}>ⓘ</button>
    {open && createPortal(<span ref={panel} role="tooltip" id={tooltipId} className={styles.panel}
      onPointerEnter={cancelClose} onPointerLeave={e=>{if(e.pointerType!=="touch") leave();}}>
      <PreviewContents key={id} id={id} name={name} details={details}/>
    </span>,document.body)}
  </span>;
}
