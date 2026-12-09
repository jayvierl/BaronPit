"use client";

import { useEffect, useRef } from "react";
import { QueueShare, useQueueMoves } from "@/components/queue-round";
import { deadHeat, dockTimes, ferryNames, harborRace, revealMove, validHarborCalls, winningCall } from "@/lib/harbor-call";
import "./harbor-call.css";

const choices = [...ferryNames, "Tie for first"];

export function HarborCall({seed, onStart, onFinish}: {seed: string; onStart: () => void; onFinish: (summary: string) => void}) {
  const race = harborRace(seed);
  const times = dockTimes(race.ferries, race.gatePeriod);
  const winner = winningCall(times);
  const [moves, saveMoves, saveFailed] = useQueueMoves("harbor-call/" + seed, validHarborCalls);
  const choice = moves[0];
  const revealed = moves.length === 2;
  const correct = choice === winner;
  const summary = correct ? "Called the finish." : "Missed the finish.";

  const revealButton = useRef<HTMLButtonElement>(null);
  const finishHeading = useRef<HTMLHeadingElement>(null);
  const advanceFocus = useRef(false);
  useEffect(() => {
    if (!advanceFocus.current) return;
    advanceFocus.current = false;
    (revealed ? finishHeading.current : revealButton.current)?.focus();
  }, [moves.length, revealed]);

  function predict(index: number) {
    if (moves.length > 0) return;
    advanceFocus.current = true;
    saveMoves([index]);
    onStart();
  }

  function reveal() {
    if (moves.length !== 1) return;
    advanceFocus.current = true;
    saveMoves([choice, revealMove]);
    onFinish(summary);
  }

  return <section className="harbor-call" aria-labelledby="race-question">
    <h2 id="race-question">Which ferry docks first?</h2>
    <p>Three ferries leave together. Each reaches a gate, waits for it to open, then sails to the quay. All times are in beats.</p>
    <p className="harbor-tide">The gates open on beats <strong>{race.gatePeriod}, {race.gatePeriod * 2}, {race.gatePeriod * 3}, …</strong> A ferry arriving on an opening beat sails straight through.</p>
    <table>
      <caption className="sr-only">Travel time for each ferry in beats</caption>
      <thead><tr><th scope="col">Ferry</th><th scope="col">To gate</th><th scope="col">Gate to quay</th></tr></thead>
      <tbody>{race.ferries.map(ferry => <tr key={ferry.name}>
        <th scope="row">{ferry.name}</th><td>{ferry.toGate}</td><td>{ferry.toQuay}</td>
      </tr>)}</tbody>
    </table>
    <div aria-live="polite">
      {moves.length === 0 && <fieldset>
        <legend>Lock your call</legend>
        <div className="harbor-picks">{choices.map((label, i) =>
          <button key={label} type="button" onClick={() => predict(i)}>{label}</button>)}</div>
      </fieldset>}
      {moves.length === 1 && <div>
        <p><strong>Your call is locked.</strong> {choices[choice]}. Let your duo or chat make their pick before the reveal.</p>
        <button ref={revealButton} className="btn" type="button" onClick={reveal}>Reveal the finish</button>
      </div>}
      {revealed && <div>
        <h3 ref={finishHeading} tabIndex={-1}>{correct ? "You called it." : "Missed this call."}</h3>
        <p>Your call was <strong>{choices[choice]}</strong>. {winner === deadHeat
          ? "The lead ferries tied on beat " + Math.min(...times.map(t => t.dock)) + "."
          : choices[winner] + " docked first on beat " + times[winner].dock + "."}</p>
        <ul className="harbor-finish">{[...times].sort((a, b) => a.dock - b.dock).map(t =>
          <li key={t.name}><strong>{t.name} · beat {t.dock}</strong><span>
            {t.wait ? "Waited " + t.wait + (t.wait === 1 ? " beat" : " beats") : "Caught the opening"} · passed the gate on {t.pass}
          </span></li>)}</ul>
        <QueueShare game="harbor-call" seed={seed} result={summary}/>
      </div>}
    </div>
    {saveFailed && <p role="status">Your browser couldn’t save this call. You can finish it in this tab.</p>}
  </section>;
}
