"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import { chart, coordinate, fresh, maxScans, move, outcome, possibleTiles, restore, tiles, utcDay, validDay } from "../lib/signal-sweep";
import "./signal-sweep.css";

const storeKey = "signal-sweep/v1";
const subscribe = () => () => {};
const gamePath = "?game=signal-sweep";

function savedRounds(): Record<string, unknown> {
  const value: unknown = JSON.parse(localStorage.getItem(storeKey) || "{}");
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

export function SignalSweep({day, practice}: {day?: string; practice?: string}) {
  const mounted = useSyncExternalStore(subscribe, () => true, () => false);
  const date = validDay(day ?? null) ? day! : mounted ? utcDay(new Date()) : "";
  const practiceId = practice && /^[a-f0-9]{8}$/.test(practice) ? practice : null;
  return <section className="sweep">
    <h1>Signal Sweep</h1>
    <p className="sweep-intro">Find the hidden harbor beacon before your duo does.</p>
    {mounted ? <Round key={practiceId ?? date} puzzle={practiceId ? "practice-" + practiceId : date} practice={Boolean(practiceId)}/>
      : <p role="status">Opening the chart…</p>}
    <noscript>Enable JavaScript to play the puzzle.</noscript>
  </section>;
}

function Round({puzzle, practice}: {puzzle: string; practice: boolean}) {
  const board = useMemo(() => chart(puzzle), [puzzle]);
  const [moves, setMoves] = useState(() => {
    try { return restore(board, savedRounds()[puzzle]); } catch { return fresh(); }
  });
  const [selected, select] = useState<number | null>(null);
  const [hint, showHint] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [copy, setCopy] = useState("");
  const [shareFallback, setShareFallback] = useState("");
  const [nextPractice] = useState(() => crypto.getRandomValues(new Uint32Array(1))[0].toString(16).padStart(8, "0"));
  const state = outcome(board, moves);
  const playing = state === "playing";
  const possible = possibleTiles(board, moves);
  const probes = [board.origin, ...moves.scans];
  const canScan = playing && selected !== null && !probes.includes(selected) && moves.scans.length < maxScans;
  const canCall = playing && selected !== null && possible.includes(selected);
  const roundQuery = gamePath + (practice ? "&practice=" + puzzle.slice(9) : "&day=" + puzzle);

  function act(kind: "scan" | "call") {
    if (selected === null) return;
    const next = move(board, moves, kind, selected);
    if (next === moves) return;
    setMoves(next);
    select(null);
    try {
      const entries = Object.entries(savedRounds()).filter(([key]) => key !== puzzle).slice(-11);
      localStorage.setItem(storeKey, JSON.stringify(Object.fromEntries([...entries, [puzzle, next]])));
      setSaveFailed(false);
    } catch { setSaveFailed(true); }
  }

  async function share() {
    const label = practice ? "Practice" : puzzle;
    const score = state === "found" ? "Beacon found in " + moves.scans.length + "/2 extra sweeps." : "My call missed. Can you find it?";
    const result = "Signal Sweep · " + label + " · " + score;
    const url = new URL(roundQuery, window.location.href);
    const text = url.protocol === "file:" ? result : result + "\n" + url.href;
    try { await navigator.clipboard.writeText(text); setCopy("Copied. The solution stays hidden."); }
    catch { setShareFallback(text); }
  }

  const last = probes[probes.length - 1];
  const steps = board.range[last][board.beacon];
  return <>
    <div className="sweep-chart">
      <div className="sweep-heading"><span>{practice ? "Practice chart" : "Daily chart"}</span><span>{practice ? puzzle.slice(9) : puzzle + " UTC"}</span></div>
      <p className="sweep-reading" role="status">{playing ? <><strong>{coordinate(last)}</strong> picks up the beacon <strong>{steps} {steps === 1 ? "step" : "steps"}</strong> away.</> :
        <><strong>{state === "found" ? "Beacon found." : "Call missed."}</strong> It was at {coordinate(board.beacon)}.</>}</p>
      <p className="sweep-help">Count horizontal or vertical water steps around the reefs. Pick a tile to sweep or make your final call.</p>
      <div role="group" aria-label="Harbor chart" className="sweep-grid">
        {tiles.map(tile => {
          const reef = board.reefs.includes(tile);
          const ping = probes.includes(tile);
          const found = !playing && tile === board.beacon;
          const missed = state === "missed" && tile === moves.call;
          const marked = hint && possible.includes(tile);
          const label = found ? "Beacon" : reef ? "Reef" : missed ? "Miss" : ping ? board.range[tile][board.beacon] + " steps" : marked ? "Possible" : "Water";
          return <button key={tile} type="button" aria-label={coordinate(tile) + ", " + label}
            aria-pressed={selected === tile} disabled={reef || !playing} data-terrain={reef ? "reef" : "water"}
            data-mark={found ? "beacon" : ping ? "ping" : marked ? "possible" : undefined}
            onClick={() => select(tile)}>
            <span className="sweep-coord">{coordinate(tile)}</span>
            <span className="sweep-symbol" aria-hidden="true">{found ? "◉" : reef ? "▧" : missed ? "×" : ping ? board.range[tile][board.beacon] : marked ? "◇" : "·"}</span>
          </button>;
        })}
      </div>
      {playing && <div className="sweep-actions"><button type="button" disabled={!canScan} onClick={() => act("scan")}>Sweep {selected === null ? "a tile" : coordinate(selected)}</button>
        <button type="button" disabled={!canCall} onClick={() => act("call")}>Call {selected === null ? "the beacon" : coordinate(selected)}</button></div>}
      <div className="sweep-foot"><span>{maxScans - moves.scans.length} {moves.scans.length === 1 ? "sweep" : "sweeps"} left · {playing ? "1 final call" : "Round over"}</span>
        {playing && <label><input type="checkbox" checked={hint} onChange={e => showHint(e.target.checked)}/> Highlight possibilities</label>}</div>
    </div>
    {saveFailed && <p role="status">This browser couldn’t save your move. You can still finish this round here.</p>}
    <details className="sweep-rules"><summary>How to read the chart</summary>
      <p>The first reading is free. A number is the shortest sailing distance to the hidden beacon. Diagonals and striped reef tiles are impassable. A sweep on the beacon finds it immediately.</p>
      <p>Compare readings to narrow the search. You have two extra sweeps and one final call. Tap a tile, then choose an action. A wrong call ends the round.</p>
      <p>Every player gets the same daily chart at midnight UTC. Moves save in this browser for your twelve most recently played charts.</p></details>
    <div className="sweep-links">
      {!playing && <button className="btn" type="button" onClick={share}>Copy spoiler-free result</button>}
      {(!playing || !practice) && <a href={gamePath + "&practice=" + nextPractice}>Play a practice chart</a>}
      {(practice || puzzle !== utcDay(new Date())) && <a href={gamePath}>Today’s chart</a>}
    </div>
    {copy && <p role="status">{copy}</p>}
    {shareFallback && <label>Copy your result<textarea readOnly value={shareFallback} onFocus={e => e.target.select()}/></label>}
  </>;
}
