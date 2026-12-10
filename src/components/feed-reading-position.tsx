"use client";

import { useSearchParams } from "next/navigation";
import { useEffect } from "react";

type Reading = { path: string; viewer: number | null; open: number[]; closed?: Record<number, number[]>; row: number; offset: number };
function position(viewer: number | null): Reading | null {
  const saved = window.history.state?.pitReading;
  return saved?.path === location.pathname + location.search && saved.viewer === viewer &&
    Number.isInteger(saved.row) && Number.isFinite(saved.offset) && Array.isArray(saved.open) ? saved : null;
}
export function previouslyExpanded(viewer: number | null, id: number) {
  return position(viewer)?.open.includes(id) === true;
}

export function previouslyClosed(viewer: number | null, id: number): number[] {
  const closed = position(viewer)?.closed?.[id];
  return Array.isArray(closed) ? closed.filter(Number.isSafeInteger) : [];
}

// A history entry owns its scroll anchor and expanded post IDs. Visiting the feed
// afresh uses a new entry. Only publicly rendered rows are eligible for restoration.
export function FeedReadingPosition({ viewerId }: { viewerId: number | null }) {
  const route = useSearchParams().toString();
  useEffect(() => {
    const feed = document.getElementById("home-feed");
    if (!feed) return;
    function remember(event: MouseEvent) {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (!(link instanceof HTMLAnchorElement) || link.target === "_blank" || link.origin !== location.origin) return;
      const rows = Array.from(feed!.querySelectorAll<HTMLElement>("[data-feed-post]"));
      const anchor = rows.find(el => el.getBoundingClientRect().bottom > 54);
      if (!anchor) return;
      const reading: Reading = { viewer: viewerId, path: location.pathname + location.search,
        row: Number(anchor.dataset.feedPost), offset: anchor.getBoundingClientRect().top,
        closed: Object.fromEntries(rows.map(row => [
          row.dataset.feedPost, Array.from(row.querySelectorAll<HTMLElement>("details[data-reply-branch]:not([open])"))
            .map(el => Number(el.dataset.replyBranch)),
        ]).filter(([,ids]) => Array.isArray(ids) && ids.length)),
        open: rows.filter(el => el.querySelector('[aria-controls^="thread-replies-"][aria-expanded="true"]'))
          .map(el => Number(el.dataset.feedPost)) };
      history.replaceState({ ...history.state, pitReading: reading }, "");
    }
    const saved = position(viewerId);
    const observer = new ResizeObserver(() => {
      const target = saved && feed.querySelector<HTMLElement>(`[data-feed-post="${saved.row}"]`);
      if (target) {
        const delta = target.getBoundingClientRect().top - saved.offset;
        if (Math.abs(delta) > 1) window.scrollBy({ top: delta, behavior: "instant" });
      }
    });
    if (saved) observer.observe(feed);
    const stop = () => observer.disconnect();
    const timeout = window.setTimeout(stop, 2500);
    for (const ev of ["wheel","touchstart","keydown","pointerdown"]) window.addEventListener(ev, stop, { passive: true });
    feed.addEventListener("click", remember, true);
    return () => {
      stop(); clearTimeout(timeout);
      for (const ev of ["wheel","touchstart","keydown","pointerdown"]) window.removeEventListener(ev, stop);
      feed.removeEventListener("click", remember, true);
    };
  }, [viewerId, route]);
  return null;
}
