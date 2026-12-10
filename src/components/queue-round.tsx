"use client";

import { useState } from "react";
import { queueGames, queueHref, readMoves, storeMoves, type QueueGame } from "@/lib/queue-arcade";
import { recordQueueEvent } from "./queue-pilot";

const storageKey = "queue-rounds/v1";

// Called inside a client-mounted round, keyed by mode and puzzle in the shell.
export function useQueueMoves(key: string, valid: (moves: number[]) => boolean): [number[], (next: number[]) => void, boolean] {
  const [moves, setMoves] = useState<number[]>(() => {
    try { return readMoves(localStorage.getItem(storageKey), key, valid); } catch { return []; }
  });
  const [saveFailed, setSaveFailed] = useState(false);
  function commit(next: number[]) {
    if (!valid(next)) return;
    setMoves(next);
    try {
      localStorage.setItem(storageKey, storeMoves(localStorage.getItem(storageKey), key, next));
      setSaveFailed(false);
    } catch { setSaveFailed(true); }
  }
  return [moves, commit, saveFailed];
}

export function QueueShare({game, seed, result}: {game: QueueGame; seed: string; result?: string}) {
  const [copied, setCopied] = useState(false);
  const [manual, setManual] = useState("");
  async function share() {
    const url = new URL(queueHref(game, seed, true), window.location.href);
    const label = seed.startsWith("practice-") ? "Practice" : seed;
    const text = result ? [queueGames[game].name + " · " + label, result, url.href].join("\n") : url.href;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      recordQueueEvent(game, "share", seed);
    } catch { setManual(text); }
  }
  return <div className="queue-share">
    {result && <div className="queue-result-card" aria-label="Share card"><strong>{queueGames[game].name}</strong><small>{seed.startsWith("practice-") ? "Practice" : seed + " UTC"}</small><span>{result}</span></div>}
    <button type="button" className="btn small" onClick={share}>{result ? "Copy spoiler-free result" : "Copy challenge link"}</button>
    {copied && <span role="status" className="meta">{result ? "Result copied." : "Challenge link copied."}</span>}
    {manual && <label>Copy manually<textarea readOnly value={manual} onFocus={e => e.target.select()}/></label>}
  </div>;
}
