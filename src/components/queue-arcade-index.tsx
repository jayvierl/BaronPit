import Link from "next/link";
import { gameIds, queueGames, queueHref } from "@/lib/queue-arcade";
import "./queue-arcade.css";

const marks = {
  "signal-sweep": "◎", "channel-run": "≋", "cargo-clues": "◇",
  "harbor-guess": "⌖", "crew-sort": "⠿", "harbor-call": "⇄",
};

export function QueueArcadeIndex() {
  return <section className="queue-index">
    <h1>Queue games</h1>
    <p>Pick a daily puzzle or send a practice round to your duo. Your moves save as you play.</p>
    <ul>{gameIds.map(id => <li key={id}><Link href={queueHref(id)} prefetch={false}>
      <span className="queue-mark" aria-hidden="true">{marks[id]}</span>
      <span><strong>{queueGames[id].name}</strong><small>{queueGames[id].intro}</small></span>
      <span className="queue-chevron" aria-hidden="true">›</span>
    </Link></li>)}</ul>
  </section>;
}
