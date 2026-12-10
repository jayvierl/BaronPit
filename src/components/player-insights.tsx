import Link from "next/link";
import type { ReactElement } from "react";
import type { buildPlayerStrengths } from "@/lib/player-strengths";
import { matchSectionId } from "@/lib/match-history";
import type { EnemyChampionRecords, FormComparison, PersonalTierList } from "@/lib/player-analytics";
import type { DimensionScore, DuoPartner, FormCurve, PerformanceIndex, PersonalBest, RatingTrend } from "@/lib/performance-index";
import styles from "./player-insights.module.css";

const DIMENSION_FORMAT: Record<DimensionScore["key"], (value: number) => string> = {
  farming: value => `${value.toFixed(1)} CS/min`,
  aggression: value => `${Math.round(value * 100)}% kill participation`,
  survival: value => `${value.toFixed(2)} KDA`,
  vision: value => `${value.toFixed(1)} vision/min`,
  consistency: value => `${value.toFixed(1)} rating spread`,
};

export function RecentStrengths({ summary }: { summary: ReturnType<typeof buildPlayerStrengths> }) {
  const { games, strengths } = summary;
  return (
    <section className={styles.strengths} aria-labelledby="recent-strengths">
      <header>
        <h2 id="recent-strengths">Recent strengths</h2>
        {games > 0 && <span>{games} recent Rift {games === 1 ? "game" : "games"} · 15+ min</span>}
      </header>
      {strengths.length > 0 ? (
        <ul>
          {strengths.map(strength => <li key={strength.key}>
            <strong>{strength.label}</strong>
            <span>{strength.evidence}</span>
          </li>)}
        </ul>
      ) : <p>No repeated strengths to highlight in the available games yet.</p>}
    </section>
  );
}

function Radar({ index }: { index: PerformanceIndex }) {
  const size = 230;
  const center = size / 2;
  const radius = 78;
  const dimensions = index.dimensions;
  const point = (i: number, fraction: number) => {
    const angle = -Math.PI / 2 + (i * 2 * Math.PI) / dimensions.length;
    return [center + radius * fraction * Math.cos(angle), center + radius * fraction * Math.sin(angle)] as const;
  };
  const polygon = (fraction: (dimension: DimensionScore) => number) =>
    dimensions.map((dimension, i) => point(i, fraction(dimension)).map(n => n.toFixed(1)).join(",")).join(" ");
  const summary = `Performance Index ${index.score} out of 100. ${dimensions.map(d => `${d.label} ${d.score}`).join(", ")}.`;
  return (
    <svg role="img" aria-label={summary} viewBox={`0 0 ${size} ${size}`} className={styles.radar}>
      {[0.25, 0.5, 0.75, 1].map(ring => (
        <polygon key={ring} points={polygon(() => ring)} className={styles.radarGrid} />
      ))}
      {dimensions.map((dimension, i) => {
        const [x, y] = point(i, 1);
        return <line key={dimension.key} x1={center} y1={center} x2={x} y2={y} className={styles.radarGrid} />;
      })}
      <polygon points={polygon(dimension => dimension.score / 100)} className={styles.radarShape} />
      {dimensions.map((dimension, i) => {
        const [x, y] = point(i, dimension.score / 100);
        return <circle key={dimension.key} cx={x} cy={y} r="3" className={styles.radarDot} />;
      })}
      {dimensions.map((dimension, i) => {
        const [x, y] = point(i, 1.22);
        return (
          <text key={dimension.key} x={x} y={y} textAnchor="middle" dominantBaseline="middle" className={styles.radarLabel}>
            {dimension.label}
          </text>
        );
      })}
    </svg>
  );
}

export function PersonalBestsStrip({ bests, bestBaseHref }: { bests: PersonalBest[]; bestBaseHref: string }) {
  if (!bests.length) return null;
  return (
    <ul className={styles.bests}>
      {bests.map(best => {
        const section = matchSectionId(best.matchId);
        const content = (
          <>
            <small>{best.label}</small>
            <strong>{best.value}</strong>
            <span>{best.champion} · {best.win ? "Victory" : "Defeat"}</span>
            {best.coverage && best.coverage.measured < best.coverage.sample && (
              <span>across {best.coverage.measured} of your {best.coverage.sample} stored {best.coverage.basis}</span>
            )}
          </>
        );
        return (
          <li key={best.key}>
            {section
              ? <Link href={`${bestBaseHref}${bestBaseHref.includes("?") ? "&" : "?"}match=${encodeURIComponent(best.matchId)}#${section}`} prefetch={false}>{content}</Link>
              : content}
          </li>
        );
      })}
    </ul>
  );
}

export function PerformanceIndexCard({ index, bests, bestBaseHref, partial, bestsSampleGames }: {
  index: PerformanceIndex;
  bests: PersonalBest[];
  bestBaseHref: string;
  partial?: boolean;
  /** Stored games the bests were counted over — wider than the index window. */
  bestsSampleGames?: number;
}) {
  const scope = partial ? "recent available games" : `last ${index.games} games`;
  return (
    <section className={styles.panel} aria-labelledby="performance-index">
      <div className={styles.heading}>
        <h2 id="performance-index">Performance Index</h2>
        <p className={styles.headline}><strong>{index.score}</strong><span> / 100</span></p>
      </div>
      <p className={styles.meta}>
        Scored against {index.roleLabel ? `${index.roleLabel} games` : "games"} sampled from other Baron Pit players, across the {scope}.
        Aggression measures kill participation.
      </p>
      <div className={styles.layout}>
        <Radar index={index} />
        <ul className={styles.dimensions}>
          {index.dimensions.map(dimension => (
            <li key={dimension.key}>
              <span>{dimension.label}</span>
              <span className={styles.track} aria-hidden="true"><i style={{ width: `${dimension.score}%` }} /></span>
              <strong>{dimension.score}</strong>
              <small>{DIMENSION_FORMAT[dimension.key](dimension.playerAvg)} · sample {DIMENSION_FORMAT[dimension.key](dimension.poolAvg)} from {dimension.poolGames} sampled games · better than {dimension.percentile}%</small>
            </li>
          ))}
        </ul>
      </div>
      <div className={styles.calls}>
        <div>
          <h3>Strengths</h3>
          <ul>{index.strengths.map(call => <li key={call.key}>{call.sentence}</li>)}</ul>
        </div>
        <div>
          <h3>Focus areas</h3>
          <ul>{index.focus.map(call => <li key={call.key}>{call.sentence}</li>)}</ul>
        </div>
      </div>
      {bests.length > 0 && (
        <>
          <h3>Personal bests</h3>
          {bestsSampleGames !== undefined && bestsSampleGames > index.games && (
            <p className={styles.meta}>Counted across all {bestsSampleGames} stored games, not just the index window above.</p>
          )}
          <PersonalBestsStrip bests={bests} bestBaseHref={bestBaseHref} />
        </>
      )}
    </section>
  );
}

const DELTA_MIN_GAMES = 5;

export function FormDeltas({ comparison }: { comparison: FormComparison }) {
  const { latest, earlier } = comparison;
  const metrics = [
    { label: "Win rate", latest: latest.winRate, earlier: earlier.winRate, format: (v: number) => `${Math.round(v)}%`, delta: (v: number) => `${Math.abs(Math.round(v))} pp` },
    { label: "KDA", latest: latest.kda, earlier: earlier.kda, format: (v: number) => v.toFixed(2), delta: (v: number) => Math.abs(v).toFixed(2) },
    { label: "CS/min", latest: latest.csPerMinute, earlier: earlier.csPerMinute, format: (v: number) => v.toFixed(1), delta: (v: number) => Math.abs(v).toFixed(1) },
    { label: "Avg rating", latest: latest.rating, earlier: earlier.rating, format: (v: number) => v.toFixed(1), delta: (v: number) => Math.abs(v).toFixed(1) },
  ];
  const chips = metrics.flatMap(metric => {
    if (metric.latest.value === null || metric.earlier.value === null) return [];
    if (metric.latest.count < DELTA_MIN_GAMES || metric.earlier.count < DELTA_MIN_GAMES) return [];
    const change = metric.latest.value - metric.earlier.value;
    const sign = change > 0 ? "+" : change < 0 ? "−" : "";
    return [{ label: metric.label, text: `${metric.format(metric.latest.value)} (${sign}${metric.delta(change)})` }];
  });
  if (!chips.length) return null;
  return (
    <section className={styles.panel} aria-labelledby="form-deltas">
      <h2 id="form-deltas">Recent vs previous</h2>
      <p className={styles.meta}>
        Last {latest.games} games vs the previous {earlier.games} in the stored sample · remakes and early surrenders excluded.
      </p>
      <ul className={styles.deltas}>
        {chips.map(chip => <li key={chip.label}><span>{chip.label}</span><strong>{chip.text}</strong></li>)}
      </ul>
    </section>
  );
}

export function PersonalBestsSection({ bests, bestBaseHref, partial, sampleGames }: {
  bests: PersonalBest[];
  bestBaseHref: string;
  partial?: boolean;
  /** Stored games the records were counted over (recent + older sample). */
  sampleGames?: number;
}) {
  if (!bests.length) return null;
  return (
    <section className={styles.panel} aria-labelledby="personal-bests">
      <h2 id="personal-bests">Personal bests</h2>
      <p className={styles.meta}>{sampleGames !== undefined
        ? `Records across ${partial ? "the" : "all"} ${sampleGames} stored ${sampleGames === 1 ? "game" : "games"} in this record.`
        : `Records inside the ${partial ? "recent available games" : "last 20 games"}.`}</p>
      <PersonalBestsStrip bests={bests} bestBaseHref={bestBaseHref} />
    </section>
  );
}

function ShortRecordList({ children, className, noun }: {
  children: ReactElement[]; className: string; noun: "champion" | "partner";
}) {
  const visible = 3;
  const remaining = children.length - visible;
  return <>
    <ul className={className}>{children.slice(0, visible)}</ul>
    {remaining > 0 && <details className={styles.moreRecords}>
      <summary>{remaining} more {noun}{remaining === 1 ? "" : "s"}</summary>
      <ul className={className}>{children.slice(visible)}</ul>
    </details>}
  </>;
}

export function DuoSynergySection({ partners, identifiedGames, sampleGames }: {
  partners: DuoPartner[];
  /** Stored games where at least one teammate is identified by name and tag. */
  identifiedGames: number;
  sampleGames: number;
}) {
  if (!partners.length) return null;
  return (
    <section className={styles.panel} aria-labelledby="duo-synergy">
      <h2 id="duo-synergy">Duo synergy</h2>
      <p className={styles.meta}>
        {identifiedGames < sampleGames
          ? `2+ games together · teammates identified in ${identifiedGames} of ${sampleGames} stored games.`
          : `2+ games together · teammates identified in all ${sampleGames} stored games.`}
      </p>
      <ShortRecordList className={styles.deltas} noun="partner">
        {partners.map(partner => (
          <li key={`${partner.name}#${partner.tag}`}>
            <span>{partner.name}#{partner.tag}</span>
            <strong>{partner.wins}W–{partner.losses}L · {partner.games} games together</strong>
          </li>
        ))}
      </ShortRecordList>
    </section>
  );
}

export function EnemyCountersSection({ counters }: { counters: EnemyChampionRecords }) {
  if (!counters.records.length) return null;
  return (
    <section className={styles.panel} aria-labelledby="enemy-counters">
      <h2 id="enemy-counters">Most-faced enemy champions</h2>
      <p className={styles.meta}>
        Enemy-team picks from {counters.coveredGames < counters.sampleGames
          ? `${counters.coveredGames} of ${counters.sampleGames}`
          : counters.sampleGames} stored games · 3+ appearances each
      </p>
      <ul className={styles.deltas}>
        {counters.records.slice(0, 5).map(record => (
          <li key={record.id}>
            <span>{record.name}</span>
            <strong>{record.wins}W–{record.losses}L · {record.games} games</strong>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function PersonalTierListSection({ tier }: { tier: PersonalTierList }) {
  if (!tier.entries.length) return null;
  return (
    <section className={styles.panel} aria-labelledby="personal-tier-list">
      <h2 id="personal-tier-list">Your champions by your results</h2>
      <p className={styles.meta}>
        Highest personal win rates · 3+ games per champion · {tier.sampleGames} stored games.
      </p>
      <ShortRecordList className={styles.bests} noun="champion">
        {tier.entries.map(entry => (
          <li key={entry.id}>
            <div className={styles.card}>
            <small>{entry.name}</small>
            <strong>{entry.winRate.value !== null ? `${Math.round(entry.winRate.value)}% win rate` : "—"}</strong>
            <span>{entry.wins}W–{entry.losses}L · {entry.games} games</span>
            {(entry.kda.value !== null || entry.rating.value !== null) && (
              <span>
                {entry.kda.value !== null && `${entry.kda.value.toFixed(2)} KDA`}
                {entry.kda.value !== null && entry.rating.value !== null && " · "}
                {entry.rating.value !== null && `${entry.rating.value.toFixed(1)} avg rating (${entry.rating.count} rated)`}
              </span>
            )}
            </div>
          </li>
        ))}
      </ShortRecordList>
    </section>
  );
}

const trendDateFormat = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

export function RatingTrendSection({ trend }: { trend: RatingTrend }) {
  const width = 360;
  const height = 64;
  const gutter = 6;
  const bins = trend.bins;
  const x = (i: number) => gutter + ((width - 2 * gutter) * i) / Math.max(1, bins.length - 1);
  const y = (rating: number) => height - gutter - ((height - 2 * gutter) * (rating - 1)) / 9;
  const line = bins.map((bin, i) => `${x(i).toFixed(1)},${y(bin.average).toFixed(1)}`).join(" ");
  const label = `Average Baron Match Rating by week across ${trend.ratedGames} rated games, oldest to newest.`;
  return (
    <section className={styles.panel} aria-labelledby="rating-trend">
      <h2 id="rating-trend">Rating trend</h2>
      <figure className={styles.form}>
        <svg role="img" aria-label={label} viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" className={styles.formPlot}>
          {bins.length > 1 && <polyline points={line} className={styles.formLine} />}
          {bins.map((bin, i) => (
            <circle key={bin.weekStart} cx={x(i)} cy={y(bin.average)} r="3" className={styles.formWin}>
              <title>{`Week of ${trendDateFormat.format(new Date(`${bin.weekStart}T00:00:00Z`))} · ${bin.average.toFixed(1)} average across ${bin.games} rated ${bin.games === 1 ? "game" : "games"}`}</title>
            </circle>
          ))}
        </svg>
        <figcaption className={styles.meta}>
          Average match rating by week across {trend.ratedGames} rated games of your {trend.sampleGames} stored games.
          {trend.unratedGames > 0 && ` ${trend.unratedGames} stored ${trend.unratedGames === 1 ? "game has" : "games have"} no rating and ${trend.unratedGames === 1 ? "is" : "are"} not counted.`}
        </figcaption>
      </figure>
    </section>
  );
}

export function FormCurveSparkline({ form }: { form: FormCurve }) {
  const width = 360;
  const height = 64;
  const gutter = 6;
  const points = form.points;
  const x = (i: number) => gutter + ((width - 2 * gutter) * i) / Math.max(1, points.length - 1);
  const y = (rating: number) => height - gutter - ((height - 2 * gutter) * (rating - 1)) / 9;
  const line = points.map((point, i) => `${x(i).toFixed(1)},${y(point.rating).toFixed(1)}`).join(" ");
  const label = `Baron Match Rating across the last ${points.length} rated games, oldest to newest. Average ${form.average.toFixed(1)}. ${form.sentence}`;
  return (
    <figure className={styles.form}>
      <svg role="img" aria-label={label} viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" className={styles.formPlot}>
        <polyline points={line} className={styles.formLine} />
        {points.map((point, i) => (
          <circle key={point.matchId} cx={x(i)} cy={y(point.rating)} r="3" className={point.win ? styles.formWin : styles.formLoss}>
            <title>{`${point.champion} · ${point.rating.toFixed(1)} · ${point.win ? "Victory" : "Defeat"}`}</title>
          </circle>
        ))}
      </svg>
      <figcaption className={styles.meta}>{form.sentence}</figcaption>
    </figure>
  );
}
