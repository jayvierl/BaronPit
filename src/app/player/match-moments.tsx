import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import type { MatchReference } from "@/lib/match-context";
import { readMatchTimeline } from "@/lib/match-timeline";
import { championFor, deathsFor, scoreFights } from "@/lib/key-moments";
import styles from "./history.module.css";

const unavailable = {
  restricted: "This match needs a recent, public player record to open its key moments.",
  missing: "Riot has no timeline available for this match.",
  limited: "Timeline requests are temporarily limited. Try again later.",
  unavailable: "Key moments are temporarily unavailable for this match.",
};

function clock(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

function signed(value: number) {
  return `${value > 0 ? "+" : value < 0 ? "−" : ""}${Math.abs(value).toLocaleString("en-US")}`;
}

/** Gold-lead graph from the distilled per-minute diff, flipped to the
 * viewer's team when their roster team is known and labelled either way. */
function GoldGraph({ diff, viewerTeamId }: { diff: number[]; viewerTeamId: 100 | 200 | null }) {
  if (diff.length < 2) return null;
  const values = viewerTeamId === 200 ? diff.map(value => -value) : diff;
  const label = viewerTeamId ? "Your team's gold lead" : "Blue team's gold lead";
  const width = 600, height = 176, padX = 8, padTop = 18, padBottom = 22;
  const plotW = width - padX * 2, plotH = height - padTop - padBottom;
  const maxAbs = Math.max(500, ...values.map(value => Math.abs(value)));
  const x = (index: number) => padX + (index / (values.length - 1)) * plotW;
  const y = (value: number) => padTop + ((maxAbs - value) / (2 * maxAbs)) * plotH;
  const line = values.map((value, index) => `${index === 0 ? "M" : "L"}${x(index).toFixed(1)},${y(value).toFixed(1)}`).join(" ");
  const area = `${line} L${x(values.length - 1).toFixed(1)},${y(0).toFixed(1)} L${x(0).toFixed(1)},${y(0).toFixed(1)} Z`;
  const peak = values.reduce((best, value, index) => Math.abs(value) > Math.abs(values[best]) ? index : best, 0);
  const summary = `${label} by minute. Peak ${signed(values[peak])} gold at ${peak}:00. Ended ${signed(values[values.length - 1])} gold at ${values.length - 1}:00.`;
  return <figure className={styles.goldGraph}>
    <figcaption>{label}</figcaption>
    <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={summary}>
      <line x1={padX} x2={width - padX} y1={y(0)} y2={y(0)} className={styles.goldZero}/>
      <path d={area} className={styles.goldArea}/>
      <path d={line} className={styles.goldLine}/>
      <text x={padX} y={padTop - 6}>{signed(maxAbs)}</text>
      <text x={padX} y={height - padBottom + 14}>0:00</text>
      <text x={width - padX} y={height - padBottom + 14} textAnchor="end">{values.length - 1}:00</text>
      <text x={padX} y={height - 4}>{signed(-maxAbs)}</text>
    </svg>
  </figure>;
}

export async function MatchMoments({ reference, returnHref }: { reference: MatchReference; returnHref: string }) {
  const user = await getCurrentUser();
  const result = await readMatchTimeline(reference, user?.id ?? null);
  return <section className={styles.timeline} aria-label="Key moments">
    <h4>Key moments</h4>
    {result.status !== "available" ? <p role="status">{unavailable[result.status]}</p> : (() => {
      const { summary, viewerParticipantId, viewerTeamId } = result;
      const fights = scoreFights(summary, { viewerParticipantId, viewerTeamId }).slice(0, 8);
      const deaths = viewerParticipantId != null ? deathsFor(summary, viewerParticipantId) : null;
      const perspective = viewerTeamId ? "your team" : "Blue team";
      return <>
        <small>Riot match timeline · Retrieved <time dateTime={result.observedAt}>{new Date(result.observedAt).toLocaleString("en-US", { timeZone: "UTC", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })} UTC</time></small>
        <GoldGraph diff={summary.goldDiffByMinute} viewerTeamId={viewerTeamId}/>
        {fights.length ? <ol>{fights.map((fight, index) => {
          const champions = [...new Set(fight.participants
            .map(id => championFor(summary, id)).filter((name): name is string => Boolean(name)))];
          return <li key={index}>
            <span>{clock(fight.startSec)}</span>
            <strong>{fight.killCount === 1 ? "1 kill" : `${fight.killCount} kills`}</strong>
            {fight.teamKills && <small>{fight.teamKills.blue}–{fight.teamKills.red} by team</small>}
            {champions.length > 0 && <small>{champions.join(", ")}</small>}
            {fight.objective && <small>{fight.objective.objective}{fight.objective.side ? ` · ${fight.objective.side} team` : ""}</small>}
            <small>Gold swing {signed(fight.goldSwing)} · {perspective}</small>
            {fight.involvesViewer && <small className={styles.tag}>You were in this fight</small>}
          </li>;
        })}</ol> : <p>Riot recorded no champion kills in this timeline.</p>}
        <h5>Your deaths</h5>
        {deaths === null
          ? <p>Death details are unavailable for this match.</p>
          : deaths.length ? <ol>{deaths.map((death, index) => <li key={index}>
            <span>{clock(death.t)}</span>
            <strong>{death.killerId === 0 ? "Executed" : death.killerChampion ? `Killed by ${death.killerChampion}` : "Killed by an unknown champion"}</strong>
            {death.assists > 0 && <small>{death.assists} assist{death.assists === 1 ? "" : "s"}</small>}
            {death.outnumbered && <small className={styles.tag}>Outnumbered</small>}
            {death.fightKillCount > 1 && <small>Part of a {death.fightKillCount}-kill fight</small>}
            {death.cost.map((cost, costIndex) => <small key={costIndex}>
              Then: {cost.objective}{cost.side ? ` (${cost.side} team)` : ""} {cost.secondsAfter}s later
            </small>)}
          </li>)}</ol> : <p>You did not die in this match.</p>}
      </>;
    })()}
    <Link href={returnHref} className={styles.timelineLink} prefetch={false}>Back to match</Link>
  </section>;
}
