import { QueueProgressList } from "./queue-progress-list";
import "./queue-arcade.css";

export function QueueArcadeIndex() {
  return <section className="queue-index">
    <h1>Queue games</h1>
    <p>Pick a daily puzzle or send a practice round to your duo. Your moves save as you play.</p>
    <QueueProgressList/>
  </section>;
}
