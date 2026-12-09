"use client";

import { useMemo, useState } from "react";
import { chart, coordinate, fresh, maxScans, move, outcome, possibleTiles, restore, tiles } from "../lib/signal-sweep";
import { QueueShare } from "./queue-round";

const storeKey = "signal-sweep/v1";

function savedRounds(): Record<string, unknown> {
  const value: unknown = JSON.parse(localStorage.getItem(storeKey) || "{}");
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

export function SignalSweepRound({puzzle, onStart, onFinish}: {puzzle: string; onStart: () => void; onFinish: () => void}) {
  const board = useMemo(() => chart(puzzle), [puzzle]);
  const [moves, setMoves] = useState(() => {
    try { return restore(board, savedRounds()[puzzle]); } catch { return fresh(); }
  });
  const [selected, select] = useState<number | null>(null);
  const [hint, showHint] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const state = outcome(board, moves);
  const playing = state === "playing";
  const possible = possibleTiles(board, moves);
  const probes = [board.origin, ...moves.scans];
  const canScan = playing && selected !== null && !probes.includes(selected) && moves.scans.length < maxScans;
  const canCall = playing && selected !== null && possible.includes(selected);

  function act(kind: "scan" | "call") {
    if (selected === null) return;
    const next = move(board, moves, kind, selected);
    if (next === moves) return;
    setMoves(next);
    if (!moves.scans.length) onStart();
    if (outcome(board, next) !== "playing") onFinish();
    select(null);
    try {
      const entries = Object.entries(savedRounds()).filter(([key]) => key !== puzzle).slice(-11);
      localStorage.setItem(storeKey, JSON.stringify(Object.fromEntries([...entries, [puzzle, next]])));
      setSaveFailed(false);
    } catch { setSaveFailed(true); }
  }

  const last = probes[probes.length - 1];
  const steps = board.range[last][board.beacon];
  return <>
    <div className="sweep-chart">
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
    {!playing && <QueueShare game="signal-sweep" seed={puzzle} result={state === "found" ? "Beacon found in " + moves.scans.length + "/2 extra sweeps." : "My call missed. Can you find it?"}/>}
  </>;
}
