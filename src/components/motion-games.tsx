"use client";

import { useEffect, useEffectEvent, useMemo, useState, type KeyboardEvent } from "react";
import { QueueShare, useQueueMoves } from "@/components/queue-round";
import { coordinate, tiles } from "@/lib/signal-sweep";
import {
  channelCourse, fragmentOrigins, harborChart, landmarks, laneNames, maxPins,
  passageScore, passageSummary, pinFeedback, pinSummary, startingLane, validPassage, validPins,
  type Landmark,
} from "@/lib/motion-games";
import "./motion-games.css";

type Events = { seed: string; onStart: () => void; onFinish: (summary: string) => void };
type Mode = "channel-run" | "harbor-guess";
export function MotionGames({ mode, ...props }: Events & { mode: Mode }) {
  return mode === "channel-run" ? <ChannelRun key={props.seed} {...props}/> : <HarborGuess key={props.seed} {...props}/>;
}

function ChannelRun({ seed, onStart, onFinish }: Events) {
  const gates = useMemo(() => channelCourse(seed), [seed]);
  const [moves, save, saveFailed] = useQueueMoves("channel-run/" + seed, reads => validPassage(reads, gates));
  const [rolling, setRolling] = useState(false);
  const [interrupted, setInterrupted] = useState(false);
  const lane = moves.at(-1) ?? startingLane;
  const finished = moves.length === gates.length;
  const index = moves.length;
  const score = passageScore(moves, gates);

  function advance(delta: number) {
    if (finished) return;
    const next = [...moves, lane + delta];
    if (!validPassage(next, gates)) return;
    save(next);
    if (moves.length === 0) onStart();
    if (next.length === gates.length) {
      setRolling(false);
      onFinish(passageSummary(next, gates));
    }
  }

  // Every deliberate move resets the beat. A hidden or unfocused tab never
  // advances the course. Only player input can restart the rhythm.
  const coast = useEffectEvent(() => {
    if (document.hidden || !document.hasFocus()) { setRolling(false); setInterrupted(true); }
    else advance(0);
  });
  useEffect(() => {
    if (!rolling || finished) return;
    const pause = () => { setRolling(false); setInterrupted(true); };
    const hide = () => { if (document.hidden) pause(); };
    const timer = window.setTimeout(() => coast(), 2000);
    function stop() {
      window.clearTimeout(timer);
      pause();
    }
    window.addEventListener("blur", stop);
    document.addEventListener("visibilitychange", hide);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("blur", stop);
      document.removeEventListener("visibilitychange", hide);
    };
  }, [index, rolling, finished]);

  function steer(event: KeyboardEvent<HTMLElement>) {
    if (finished || event.altKey || event.ctrlKey || event.metaKey) return;
    const direction = { ArrowLeft: -1, ArrowUp: 0, ArrowRight: 1 }[event.key];
    if (direction === undefined) return;
    event.preventDefault();
    if (!event.repeat) advance(direction);
  }

  const next = gates[index];
  const status = finished ? "Dock reached. " + passageSummary(moves, gates) + "." :
    `Gate ${index + 1} of ${gates.length}. Boat in ${laneNames[lane].toLowerCase()} lane. Flare ${laneNames[next.flare].toLowerCase()}, reef ${laneNames[next.reef].toLowerCase()}.`;

  return <div className="motion-game">
    <p>Steer one lane per gate. Collect flares and avoid reefs. The channel waits for your move.</p>
    <div className="run-console" role="group" tabIndex={0} aria-label="Steer your boat with left, up or right arrow" onKeyDown={steer}>
      <div className="run-readout" aria-hidden="true">
        <span>{finished ? "Dock" : `Gate ${index + 1} / ${gates.length}`}</span>
        <span>✦ {score.flares} / {gates.length}</span>
      </div>
      <div className="run-channel" aria-hidden="true">
        {gates.slice(index, index + 2).reverse().map((gate, i, preview) => <div className="run-gate" data-distant={i !== preview.length - 1} key={index + preview.length - 1 - i}>
          {laneNames.map((name, l) => <span key={name} data-tile={gate.flare === l ? "flare" : gate.reef === l ? "reef" : "water"}>
            {gate.flare === l ? "✦" : gate.reef === l ? "▧" : "·"}
          </span>)}
        </div>)}
        <div className="run-boat">{laneNames.map((name, l) => <span key={name}>{lane === l ? "▲" : "·"}</span>)}</div>
      </div>
      <p className="motion-status" role="status">{status}</p>
      {!finished && <>
        <div className="run-controls">
          <button type="button" disabled={lane === 0} onClick={() => advance(-1)}>← Left</button>
          <button type="button" onClick={() => advance(0)}>↑ Hold</button>
          <button type="button" disabled={lane === 2} onClick={() => advance(1)}>Right →</button>
        </div>
        <p className="motion-sub">Tap a direction or use the arrow keys. Hold sails straight.</p>
        <button type="button" className="motion-secondary" aria-pressed={rolling} onClick={() => { setRolling(!rolling); setInterrupted(false); }}>
          {rolling ? "Pause auto-sail" : interrupted ? "Resume auto-sail" : "Auto-sail every 2 seconds"}
        </button>
        {interrupted && <small role="status">Auto-sail paused while you were away. Your boat is at gate {index + 1}.</small>}
      </>}
    </div>
    {saveFailed && <p role="status">This browser couldn’t save your passage. You can still finish here.</p>}
    {finished && <QueueShare game="channel-run" seed={seed} result={passageSummary(moves, gates)}/>}
  </div>;
}

const symbols: Record<Landmark, string> = { Water: "≈", Reeds: "≋", Jetty: "⊢", Shoal: "∴", Beacon: "✧" };

function HarborGuess({ seed, onStart, onFinish }: Events) {
  const board = useMemo(() => harborChart(seed), [seed]);
  const [moves, save, saveFailed] = useQueueMoves("harbor-guess/" + seed, reads => validPins(reads, board));
  const [selected, select] = useState<number | null>(null);
  const finished = moves.includes(board.target) || moves.length === maxPins;
  const revealed = finished ? board.target : null;
  const active = selected ?? revealed;

  function pin() {
    if (finished || selected === null) return;
    const next = [...moves, selected];
    if (!validPins(next, board)) return;
    save(next);
    select(null);
    if (moves.length === 0) onStart();
    if (selected === board.target || next.length === maxPins) onFinish(pinSummary(next, board));
  }

  return <div className="motion-game">
    <p>Find this 2×2 fragment on the chart. Pin its top-left tile. You have three tries.</p>
    <div className="harbor-clue">
      <div className="harbor-fragment" aria-hidden="true">{board.clue.map((item, i) =>
        <span key={i} data-landmark={item}>{symbols[item]}</span>)}</div>
      <div><strong>Chart fragment</strong><div>Top · {board.clue.slice(0, 2).join(", ")}</div><div>Bottom · {board.clue.slice(2).join(", ")}</div></div>
    </div>
    <div className="harbor-atlas" role="group" aria-label="Harbor map">
      {tiles.map(tile => {
        const label = coordinate(tile) + ", " + board.map[tile];
        const content = <><span className="harbor-coordinate">{coordinate(tile)}</span><span className="harbor-symbol" aria-hidden="true">{symbols[board.map[tile]]}</span></>;
        const inside = active !== null && [active, active + 1, active + 4, active + 5].includes(tile);
        return fragmentOrigins.includes(tile) ?
          <button type="button" key={tile} data-landmark={board.map[tile]} data-patch={inside} disabled={finished || moves.includes(tile)}
            aria-pressed={active === tile} aria-label={label} onClick={() => select(tile)}>{content}</button> :
          <span key={tile} data-landmark={board.map[tile]} data-patch={inside} role="img" aria-label={label}>{content}</span>;
      })}
    </div>
    <ul className="harbor-legend" aria-label="Map legend">{landmarks.map(item => <li key={item}><b aria-hidden="true">{symbols[item]}</b> {item}</li>)}</ul>
    <p role="status" className="motion-status">{pinFeedback(moves, board)}</p>
    {!finished && <button type="button" className="motion-primary" disabled={selected === null} onClick={pin}>
      {selected === null ? "Select a tile to pin" : "Pin " + coordinate(selected)}
    </button>}
    <details className="motion-textmap"><summary>Read the map as text</summary>
      <ul>{[0, 1, 2, 3].map(row => <li key={row}>{board.map.slice(row * 4, row * 4 + 4).map((item, x) =>
        coordinate(row * 4 + x) + " " + item).join(" · ")}</li>)}</ul>
    </details>
    {saveFailed && <p role="status">This browser couldn’t save your pins. You can still finish here.</p>}
    {finished && <QueueShare game="harbor-guess" seed={seed} result={pinSummary(moves, board)}/>}
  </div>;
}
