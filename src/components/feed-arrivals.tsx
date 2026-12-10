"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { HomeFeedTab } from "@/lib/feed-pagination";

export function FeedArrivals({ asOf, tab, viewerId }: { asOf: string; tab: HomeFeedTab; viewerId: number | null }) {
  const [count, setCount] = useState(0);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  useEffect(() => {
    const abort = new AbortController();
    let lastCheck = Date.now(), checking = false;
    async function check() {
      if (document.hidden || !document.hasFocus() || checking || Date.now() - lastCheck < 60_000) return;
      checking = true;
      lastCheck = Date.now();
      try {
        const res = await fetch("/api/social/feed-arrivals?" + new URLSearchParams({ since: asOf, tab }), {
          cache: "no-store", signal: abort.signal, headers: { "x-expected-viewer": String(viewerId ?? "guest") },
        });
        const n = res.ok ? (await res.json()).count : 0;
        if (!abort.signal.aborted) setCount(Number.isInteger(n) && n >= 0 && n <= 21 ? n : 0);
      } catch { if (!abort.signal.aborted) setCount(0); }
      finally { checking = false; }
    }
    const timer = setInterval(check, 120_000);
    window.addEventListener("focus", check);
    document.addEventListener("visibilitychange", check);
    return () => {
      abort.abort();
      clearInterval(timer);
      window.removeEventListener("focus", check);
      document.removeEventListener("visibilitychange", check);
    };
  }, [asOf, tab, viewerId]);
  if (!count) return null;
  return <button type="button" className="btn small secondary" disabled={pending}
    onClick={() => startTransition(() => router.refresh())}>
    {pending ? "Loading…" : `${count > 20 ? "20+" : count} new ${count === 1 ? "post" : "posts"}`}
  </button>;
}
