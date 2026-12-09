"use client";

import { useMemo } from "react";
import { QueueShare, useQueueMoves } from "./queue-round";
import { cargoProgress, cargoPuzzle, crewItems, crewMistakeLimit, crewProgress, crewPuzzle } from "@/lib/cargo-games";
import "./cargo-games.css";

type RoundProps = {seed: string; onStart: () => void; onFinish: (summary: string) => void};
type GameProps = RoundProps & {mode: "cargo-clues" | "crew-sort"};

export function CargoGames({mode, ...props}: GameProps) {
  return mode === "cargo-clues" ? <CargoClues key={props.seed} {...props}/> : <CrewSort key={props.seed} {...props}/>;
}

function cargoResult(won: boolean, guesses: number) {
  return won ? "Cargo identified in " + guesses + "/3 guesses." : "The cargo got past me.";
}

function crewResult(found: number, mistakes: number) {
  return "Sorted " + found + "/3 crews with " + mistakes + " misses.";
}

function CargoClues({seed, onStart, onFinish}: RoundProps) {
  const puzzle = useMemo(() => cargoPuzzle(seed), [seed]);
  const [moves, save, writeFailed] = useQueueMoves("cargo-clues/" + seed, values => cargoProgress(puzzle, values) !== null);
  const round = cargoProgress(puzzle, moves)!;
  const last = moves.at(-1);
  const answer = puzzle.options[puzzle.answer];

  function guess(index: number) {
    const next = [...moves, index];
    const result = cargoProgress(puzzle, next);
    if (!result) return;
    save(next);
    if (!moves.length) onStart();
    if (result.done) onFinish(cargoResult(result.won, next.length));
  }

  return <section className="cargo-round" aria-label="Cargo manifest">
    <p>Read the dispatch and guess what’s in the crate. Each wrong guess opens another clue. You get three guesses.</p>
    <ol className="cargo-clues">{puzzle.clues.slice(0, Math.min(moves.length + 1, 3)).map(clue => <li key={clue}>{clue}</li>)}</ol>
    <div role="group" aria-label="Guess the cargo" className="cargo-picks">
      {puzzle.options.map((name, i) => <button key={name} type="button" disabled={round.done || moves.includes(i)} onClick={() => guess(i)}>
        {name}{moves.includes(i) && (puzzle.answer === i ? " ✓" : " ×")}
      </button>)}
    </div>
    <p role="status">{round.done ? (round.won ? "Cargo identified" : "Manifest revealed") + " — " + answer + "."
      : last !== undefined ? puzzle.options[last] + " ruled out. Clue " + (moves.length + 1) + " is open." : "Six possible shipments."}</p>
    {round.done && <QueueShare game="cargo-clues" seed={seed} result={cargoResult(round.won, moves.length)}/>}
    {writeFailed && <p className="meta">Your browser couldn’t save this round. You can keep playing here.</p>}
  </section>;
}

function CrewSort({seed, onStart, onFinish}: RoundProps) {
  const puzzle = useMemo(() => crewPuzzle(seed), [seed]);
  const [moves, save, writeFailed] = useQueueMoves("crew-sort/" + seed, values => crewProgress(puzzle, values) !== null);
  const round = crewProgress(puzzle, moves)!;
  const selected = crewItems(puzzle, round.pending);
  const duplicate = round.submitted.includes(round.pending);
  const last = round.submitted.at(-1);
  const assigned = puzzle.groups.find(group => group.mask === last);

  function toggle(bit: number) {
    const pending = round.pending ^ bit;
    const next = pending ? [...round.submitted, -pending] : round.submitted;
    if (crewProgress(puzzle, next)) save(next);
  }

  function assign() {
    const next = [...round.submitted, round.pending];
    const result = crewProgress(puzzle, next);
    if (!result) return;
    save(next);
    if (!round.submitted.length) onStart();
    if (result.done) onFinish(crewResult(result.found.length, result.mistakes));
  }

  return <section className="cargo-round" aria-label="Crew assignments">
    <p>Pick three supplies used by the same crew, then assign them. Find all three crews before your third miss.</p>
    <div role="group" aria-label="Supplies on the quay" className="cargo-picks">
      {puzzle.tiles.map((name, i) => {
        const bit = 1 << i;
        const picked = Boolean(round.pending & bit);
        const locked = Boolean(round.locked & bit);
        return <button type="button" key={name} aria-pressed={picked} disabled={locked || round.done || (!picked && selected.length === 3)}
          onClick={() => toggle(bit)}>{name}{locked ? " ✓" : ""}</button>;
      })}
    </div>
    {!round.done && <button type="button" className="btn" disabled={selected.length !== 3 || duplicate} onClick={assign}>
      Assign three supplies ({selected.length}/3)
    </button>}
    <p role="status">{round.done ? (round.found.length === 3 ? "All three crews are ready." : "Out of attempts. Here are the crew assignments.")
      : duplicate ? "You already tried that trio. Pick a different combination."
      : last === undefined ? "Three crews are waiting."
      : assigned ? assigned.name + " assigned." : "Those supplies serve different crews."}
      {" "}{round.found.length}/3 assigned · {round.mistakes}/{crewMistakeLimit} misses</p>
    <ul className="cargo-assignments">{(round.done ? puzzle.groups : round.found).map(group => <li key={group.name}>
      <strong>{group.name}</strong><span>{group.items.join(" · ")}</span>
    </li>)}</ul>
    {round.done && <QueueShare game="crew-sort" seed={seed} result={crewResult(round.found.length, round.mistakes)}/>}
    {writeFailed && <p className="meta">Your browser couldn’t save this round. You can keep playing here.</p>}
  </section>;
}
