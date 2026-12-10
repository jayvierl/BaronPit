import { ChampionPortrait } from "@/components/champion-portrait";
import type { RecentSummary as RecentSummaryData } from "@/lib/recent-summary";
import styles from "./recent-summary.module.css";

function oneDecimal(value: number) {
  return value.toFixed(1);
}

/** Mobalytics-style "recent summary" over the stored last 10 public games:
 * record with a win/loss bar, average K/D/A, then role and champion splits.
 * The sample never follows the history filters, so the heading always
 * carries the exact count it covers. */
export function RecentSummary({ summary, patch }: { summary: RecentSummaryData; patch: string }) {
  const comparison = summary.outcomeComparison;
  return <section className={styles.panel} aria-labelledby="player-recent-summary">
    <h2 id="player-recent-summary" className={styles.heading}>
      Recent summary <span className={styles.scope}>· last {summary.games} {summary.games === 1 ? "game" : "games"}</span>
    </h2>
    <div className={styles.headline}>
      <div className={styles.record}>
        <strong><span className={styles.winText}>{summary.wins}W</span>–<span className={styles.lossText}>{summary.losses}L</span></strong>
        <span className={styles.winRate}>{summary.winRate}% win rate</span>
        <span className={styles.track} aria-hidden="true">
          <i className={styles.wins} style={{ width: `${summary.games ? summary.wins * 100 / summary.games : 0}%` }} />
          <i className={styles.losses} style={{ width: `${summary.games ? summary.losses * 100 / summary.games : 0}%` }} />
        </span>
      </div>
      <div className={styles.kda}>
        <strong>{oneDecimal(summary.avgKills)} / {oneDecimal(summary.avgDeaths)} / {oneDecimal(summary.avgAssists)}</strong>
        <span>avg K/D/A · {summary.kda.toFixed(2)} KDA</span>
      </div>
    </div>
    {comparison && <details className={styles.breakdown}>
      <summary>Compare wins and losses</summary>
      <table className={styles.comparison}>
        <caption>{comparison.role} · {comparison.queue} · Patch {comparison.patch} · From the latest {comparison.window} games</caption>
        <thead><tr><th scope="col">Per-game average</th><th scope="col">{comparison.wins} wins</th><th scope="col">{comparison.losses} losses</th></tr></thead>
        <tbody>{comparison.rows.map(row => <tr key={row.label}><th scope="row">{row.label}</th><td>{row.wins}</td><td>{row.losses}</td></tr>)}</tbody>
      </table>
    </details>}
    {(summary.roles.length > 0 || summary.champions.length > 0) && <details className={styles.breakdown}>
      <summary>Role and champion breakdown</summary>
      <div className={styles.splits}>
        {summary.roles.length > 0 && <div>
          <h3 className={styles.splitTitle}>By role</h3>
          <ul className={styles.rows}>
            {summary.roles.map(role => <li key={role.role}>
              <span className={styles.splitName}>{role.label}</span>
              <span className={styles.splitRecord}>{role.wins}W–{role.losses}L · {role.winRate}%</span>
              <span className={styles.splitKda}>{role.kda.toFixed(2)} KDA</span>
            </li>)}
          </ul>
        </div>}
        {summary.champions.length > 0 && <div>
          <h3 className={styles.splitTitle}>By champion</h3>
          <ul className={styles.rows}>
            {summary.champions.map(champion => <li key={champion.champion}>
              <span className={styles.splitName}>
                <ChampionPortrait compact id={champion.champion} patch={patch} size={22} />
                {champion.name}
              </span>
              <span className={styles.splitRecord}>{champion.wins}W–{champion.losses}L · {champion.winRate}%</span>
              <span className={styles.splitKda}>{champion.kda.toFixed(2)} KDA</span>
            </li>)}
          </ul>
        </div>}
      </div>
    </details>}
  </section>;
}
