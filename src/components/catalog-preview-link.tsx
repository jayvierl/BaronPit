"use client";

import Link from "next/link";
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import styles from "./item-preview.module.css";

type Props = {
  href: string;
  label?: string;
  className?: string;
  children: ReactNode;
  preview: ReactNode;
  touchLabel?: string;
};

export function CatalogPreviewLink({ href, label, className, children, preview, touchLabel }: Props) {
  const anchor = useRef<HTMLSpanElement>(null);
  const panel = useRef<HTMLSpanElement>(null);
  const closeTimer = useRef<number | undefined>(undefined);
  const [open, setOpen] = useState(false);
  const id = useId();

  function cancelClose() {
    window.clearTimeout(closeTimer.current);
  }

  function show() {
    cancelClose();
    document.dispatchEvent(new CustomEvent("catalog-preview-open", { detail: anchor.current }));
    setOpen(true);
  }

  function leave() {
    cancelClose();
    if (!anchor.current?.contains(document.activeElement)) {
      closeTimer.current = window.setTimeout(() => setOpen(false), 160);
    }
  }

  useEffect(() => () => window.clearTimeout(closeTimer.current), []);
  useLayoutEffect(() => {
    const trigger = anchor.current;
    const tip = panel.current;
    if (!open || !tip || !trigger) return;
    const viewport = window.visualViewport;

    const position = () => {
      const rect = trigger.getBoundingClientRect();
      const x = viewport?.offsetLeft ?? 0;
      const y = viewport?.offsetTop ?? 0;
      const width = viewport?.width ?? document.documentElement.clientWidth;
      const height = viewport?.height ?? window.innerHeight;
      if (rect.bottom <= y || rect.top >= y + height || rect.right <= x || rect.left >= x + width) {
        setOpen(false);
        return;
      }
      tip.style.maxWidth = Math.max(0, width - 16) + "px";
      tip.style.maxHeight = Math.max(0, height - 16) + "px";
      const box = tip.getBoundingClientRect();
      const below = rect.bottom + 6;
      const top = below + box.height <= y + height - 8 ? below : rect.top - box.height - 6;
      tip.style.left = Math.max(x + 8, Math.min(rect.left, x + width - box.width - 8)) + "px";
      tip.style.top = Math.max(y + 8, top) + "px";
    };
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !trigger.contains(event.target) && !tip.contains(event.target)) setOpen(false);
    };
    const otherPreview = (event: Event) => {
      if ((event as CustomEvent).detail !== trigger) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };

    position();
    const resize = new ResizeObserver(position);
    resize.observe(tip);
    resize.observe(trigger);
    document.addEventListener("catalog-preview-open", otherPreview);
    document.addEventListener("keydown", escape);
    document.addEventListener("pointerdown", outside);
    window.addEventListener("scroll", position, true);
    window.addEventListener("resize", position);
    viewport?.addEventListener("resize", position);
    viewport?.addEventListener("scroll", position);
    return () => {
      resize.disconnect();
      document.removeEventListener("catalog-preview-open", otherPreview);
      document.removeEventListener("keydown", escape);
      document.removeEventListener("pointerdown", outside);
      window.removeEventListener("scroll", position, true);
      window.removeEventListener("resize", position);
      viewport?.removeEventListener("resize", position);
      viewport?.removeEventListener("scroll", position);
    };
  }, [open]);

  return <span ref={anchor}
    onPointerEnter={event => { if (event.pointerType !== "touch") show(); }}
    onPointerLeave={event => { if (event.pointerType !== "touch") leave(); }}
    onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); }}>
    <Link href={href} className={className} prefetch={false} onFocus={show}
      aria-label={label} aria-describedby={open ? id : undefined}>{children}</Link>
    {touchLabel && <button type="button" className={styles.peek} aria-label={touchLabel} aria-expanded={open}
      aria-describedby={open ? id : undefined} onClick={() => open ? setOpen(false) : show()}>ⓘ</button>}
    {open && createPortal(<span id={id} role="tooltip" ref={panel} className={styles.panel}
      onPointerEnter={cancelClose} onPointerLeave={event => { if (event.pointerType !== "touch") leave(); }}>
      {preview}
    </span>, document.body)}
  </span>;
}
