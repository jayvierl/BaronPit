import { PLATFORMS } from "@/lib/platforms";
import { LookupForm } from "./lookup-form";
import styles from "./home-player-search.module.css";

export function HomePlayerSearch() {
  return (
    <section className={styles.panel} aria-labelledby="home-player-search">
      <h2 id="home-player-search">Player search</h2>
      <p>Find rank, recent games and champion stats. For a first lookup, include the #tag.</p>
      <LookupForm platforms={PLATFORMS.map(({ id, label }) => ({ id, label }))} homepage />
    </section>
  );
}
