import { useEffect, useState, type RefObject } from "react";
import type { CommentView } from "@/lib/post-types";

const ledgerKey = "pit-reply-visits/v1";

function visits(): Record<string, string> {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(ledgerKey) || "{}");
    if (raw && typeof raw === "object" && !Array.isArray(raw))
      return Object.fromEntries(Object.entries(raw).filter(([,v]) => typeof v === "string"));
  } catch { /* Private browsing can disable storage. */ }
  return {};
}

function mark(key: string, point: string) {
  try {
    const ledger = visits();
    if (Object.hasOwn(ledger, key) && ledger[key] >= point) return;
    localStorage.setItem(ledgerKey, JSON.stringify(Object.fromEntries([
      ...Object.entries(ledger).filter(([k]) => k !== key).slice(-79), [key, point],
    ])));
  } catch { /* Reading works without a local marker. */ }
}

function positions(comments: CommentView[], viewer: number | null) {
  const ordered: { id: number; point: string }[] = [];
  function collect(comment: CommentView) {
    const time = Date.parse(comment.createdAt);
    if (comment.status === "visible" && comment.authorId !== viewer && Number.isFinite(time)) {
      ordered.push({ id: comment.id, point: new Date(time).toISOString() + "/" + String(comment.id).padStart(12, "0") });
    }
    comment.replies.forEach(collect);
  }
  comments.forEach(collect);
  return ordered;
}

export function useReplyReturnPoint(comments: CommentView[] | undefined, postId: number, viewer: number | null, section: RefObject<HTMLElement | null>) {
  const [marker, setMarker] = useState<{ key: string; id: number } | null>(null);
  const key = `${viewer ?? "guest"}/${postId}`;
  useEffect(() => {
    if (!comments || !section.current) return;
    const ordered = positions(comments, viewer);
    const previous = visits()[key];
    if (previous === undefined) {
      mark(key, ordered.reduce((latest, {point}) => point > latest ? point : latest, ""));
      return;
    }
    const fresh = ordered.filter(({point}) => point > previous);
    if (!fresh.length) return;
    const pending = new Set(fresh.map(row => row.id));
    const chronological = [...fresh].sort((a,b) => a.point.localeCompare(b.point));
    let first = 0;
    let clear: number | undefined;
    const frame = requestAnimationFrame(() => setMarker({ key, id: fresh[0].id }));
    const timers = new Map<number, number>();
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        const id = Number(entry.target.id.slice(6));
        clearTimeout(timers.get(id));
        if (!entry.isIntersecting) continue;
        timers.set(id, window.setTimeout(() => {
          if (document.hidden) return;
          pending.delete(id);
          observer.unobserve(entry.target);
          while (first < chronological.length && !pending.has(chronological[first].id)) first++;
          if (first > 0) mark(key, chronological[first - 1].point);
          if (!pending.size) clear = window.setTimeout(() => setMarker(null), 1200);
        }, 1000));
      }
    }, { rootMargin: "-48px 0px -56px 0px" });
    for (const {id} of fresh) {
      const element = document.getElementById(`reply-${id}`);
      if (element && section.current.contains(element)) observer.observe(element);
    }
    return () => {
      observer.disconnect(); timers.forEach(clearTimeout);
      cancelAnimationFrame(frame); clearTimeout(clear);
    };
  }, [comments, key, section, viewer]);
  return marker?.key === key ? marker.id : null;
}
