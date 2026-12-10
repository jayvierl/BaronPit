import { playerDisplayTime } from "@/lib/player-display-time";
import { timeAgo } from "./ui";

export function MatchTiming({ playedAt, durationSec }: { playedAt?: number; durationSec?: number }) {
  const duration = durationSec && Number.isFinite(durationSec) && durationSec >= 1 ? Math.floor(durationSec) : null;
  const end = playedAt && playedAt > 0 ? new Date(playedAt) : null;
  const stamp = end && Number.isFinite(end.valueOf()) ? playerDisplayTime(end.toISOString()) : null;
  const elapsed = stamp ? timeAgo(stamp.dateTime, true) : null;
  return <>
    <span>{duration ? `Duration ${Math.floor(duration / 60)}m ${duration % 60}s` : "Duration unavailable"}</span>
    {stamp ? <time dateTime={stamp.dateTime} title={stamp.label} aria-label={`Played ${stamp.label}`} suppressHydrationWarning>
      {elapsed === "now" ? "Played just now" : `Played ${elapsed} ago`}
    </time> : <span>Date unavailable</span>}
  </>;
}
