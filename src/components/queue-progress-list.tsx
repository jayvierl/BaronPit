"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { gameIds, queueGames, queueHref, type QueueGame } from "@/lib/queue-arcade";
import { utcDay } from "@/lib/signal-sweep";

const marks = {
  "signal-sweep": "◎", "channel-run": "≋", "cargo-clues": "◇",
  "harbor-guess": "⌖", "crew-sort": "⠿", "harbor-call": "⇄",
};
const format = {
  "signal-sweep": "Two scans and a call", "channel-run": "Turn-based · Optional auto-sail",
  "cargo-clues": "Up to three guesses", "harbor-guess": "Up to three pins",
  "crew-sort": "One group at a time", "harbor-call": "One prediction",
};
export function QueueProgressList() {
  const [labels, setLabels] = useState<Partial<Record<QueueGame, string | null>>>({});
  useEffect(() => {
    let live = true;
    let sequence = 0;
    async function sync() {
      if (document.hidden) return;
      const token = ++sequence;
      try {
        const day = utcDay(new Date());
        const rounds = localStorage.getItem("queue-rounds/v1"), sweep = localStorage.getItem("signal-sweep/v1");
        if (!(rounds || sweep)) { setLabels({}); return; }
        const { queueProgress } = await import("@/lib/queue-progress");
        if (live && token === sequence)
          setLabels(Object.fromEntries(gameIds.map(game => [game, queueProgress(game, day, rounds, sweep)])));
      } catch { if (live && token === sequence) setLabels({}); }
    }
    void sync();
    const tick = window.setInterval(sync, 60_000);
    window.addEventListener("pageshow", sync);
    window.addEventListener("storage", sync);
    document.addEventListener("visibilitychange", sync);
    return () => {
      live = false; clearInterval(tick);
      window.removeEventListener("pageshow", sync); window.removeEventListener("storage", sync);
      document.removeEventListener("visibilitychange", sync);
    };
  }, []);
  return <ul>{gameIds.map(id => <li key={id}><Link href={queueHref(id)} prefetch={false}>
    <span className="queue-mark" aria-hidden="true">{marks[id]}</span>
    <span><strong>{queueGames[id].name}</strong><small>{queueGames[id].intro}</small>
      <small className="queue-commitment">{labels[id] ?? format[id]}</small></span>
    <span className="queue-chevron" aria-hidden="true">›</span>
  </Link></li>)}</ul>;
}
