"use client";

import { useEffect, useState } from "react";
import { QUEUE_STUDY_MARKER } from "@/lib/queue-study-marker";
import { validSubmissionId } from "@/lib/ids";
import { postJson } from "@/lib/client";
import { signInHref } from "@/lib/signin-return";
import { utcDay, validDay } from "@/lib/signal-sweep";
import type { QueueEvent } from "@/lib/queue-pilot";

const endpoint = "/api/pilot/queue";
let lastOpen = "";
type Marker = {token: string; until: string};
type Status = {token: string | null; until: string | null; closed: boolean};
function marker(): Marker | null {
  try {
    const value = JSON.parse(localStorage.getItem(QUEUE_STUDY_MARKER) || "null");
    return validSubmissionId(value?.token) && typeof value.until === "string" && validDay(value.until) && utcDay(new Date()) < value.until ? value : null;
  } catch { return null; }
}
function remember(value: Marker | null) {
  try {
    if (value) localStorage.setItem(QUEUE_STUDY_MARKER, JSON.stringify(value));
    else localStorage.removeItem(QUEUE_STUDY_MARKER);
    return true;
  } catch { return false; }
}
export function recordQueueEvent(game: string, event: QueueEvent, seed: string) {
  if (typeof window === "undefined" || document.visibilityState !== "visible") return;
  const consent = marker();
  if (!consent) return;
  const query = new URLSearchParams(location.search);
  const fromShare = query.get("via") === "duo-share";
  if (event === "open") {
    const signature = [consent.token, utcDay(new Date()), game, fromShare].join("/");
    if (lastOpen === signature) return;
    lastOpen = signature;
  }
  const dailyDay = validDay(seed) ? seed : null;
  void fetch(endpoint, {method: "POST", keepalive: true, headers: {"Content-Type": "application/json"},
    body: JSON.stringify({action: "event", token: consent.token, game, event, dailyDay, fromShare})})
    .catch(() => { /* Gameplay continues when measurements cannot reach the server. */ });
}

export function QueuePilotControls({game,seed}: {game: string; seed: string}) {
  const [status, setStatus] = useState<Status | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [login, setLogin] = useState("");
  useEffect(() => {
    function opened() { recordQueueEvent(game, "open", seed); }
    opened();
    document.addEventListener("visibilitychange", opened);
    return () => document.removeEventListener("visibilitychange", opened);
  }, [game,seed]);
  async function change(action: "status" | "join" | "leave") {
    setBusy(true);
    setLogin("");
    setMessage("");
    const result = await postJson(endpoint, {action, ...(action === "join" && {consent: true, version: 1})});
    if (result.ok) {
      const next: Status = {token: typeof result.data.token === "string" ? result.data.token : null,
        until: typeof result.data.until === "string" ? result.data.until : null, closed: result.data.closed === true};
      setStatus(next);
      const eligible = next.token && next.until && !next.closed ? {token: next.token, until: next.until} : null;
      const stored = remember(eligible);
      if (eligible) recordQueueEvent(game, "open", seed);
      if (action === "leave") setMessage("Your study records were deleted.");
      else if (eligible && !stored) setMessage("This browser cannot remember your study choice. Your games here won’t be counted.");
    } else {
      setMessage(result.data.error);
      setStatus(null);
      if (result.status === 401) {
        remember(null);
        setLogin(signInHref(location.pathname + location.search));
      }
    }
    setBusy(false);
  }

  return <details className="sweep-rules" onToggle={e => {
    if (e.currentTarget.open && !busy) void change("status");
  }}>
    <summary>Optional play study</summary>
    <p>Volunteer for a two-week study while signed in. Staff see totals for game opens, starts, finishes, copied challenge or result links,
      shared-link visits and later daily-chart starts. We keep your account reference and UTC day flags until the study’s
      daily cleanup after day 28. You can withdraw and delete them here.</p>
    {busy && <p role="status">Checking your study settings…</p>}
    {message && <p role="status">{message}</p>}
    {login && <a className="btn small" href={login}>Sign in to manage the study</a>}
    {status?.until && <p>Measurement {status.closed ? "ended" : "ends"} at midnight UTC on {status.until}.</p>}
    {status?.token ? <button className="btn small" disabled={busy} onClick={() => void change("leave")}>Withdraw and delete my study data</button>
      : status && !status.closed && <button className="btn small" disabled={busy} onClick={() => void change("join")}>Opt in to the study</button>}
  </details>;
}
