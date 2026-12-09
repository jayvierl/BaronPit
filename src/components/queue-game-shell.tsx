"use client";

import dynamic from "next/dynamic";
import { useState, useSyncExternalStore } from "react";
import { queueGames, queueHref, type QueueGame } from "@/lib/queue-arcade";
import { utcDay } from "@/lib/signal-sweep";
import { QueueShare } from "./queue-round";
import { QueuePilotControls, recordQueueEvent } from "./queue-pilot";
import "./signal-sweep.css";
import "./queue-arcade.css";

const loading = () => <p role="status">Opening the game…</p>;
const CargoGames = dynamic(() => import("./cargo-games").then(m => m.CargoGames), {loading});
const MotionGames = dynamic(() => import("./motion-games").then(m => m.MotionGames), {loading});
const HarborCall = dynamic(() => import("./harbor-call").then(m => m.HarborCall), {loading});
const SignalSweepRound = dynamic(() => import("./signal-sweep").then(m => m.SignalSweepRound), {loading});
const subscribe = () => () => {};

export function QueueGameShell({game, seed}: {game: QueueGame; seed: string}) {
  const mounted = useSyncExternalStore(subscribe, () => true, () => false);
  return <section className="sweep queue-play">
    <h1>{queueGames[game].name}</h1>
    <p className="sweep-intro">{queueGames[game].intro}</p>
    {mounted ? <Game key={game + "/" + seed} game={game} seed={seed}/> : <p role="status">Opening the game…</p>}
    <noscript>Enable JavaScript to play.</noscript>
  </section>;
}

function Game({game, seed}: {game: QueueGame; seed: string}) {
  const [nextPractice] = useState(() => "practice-" + crypto.getRandomValues(new Uint32Array(1))[0].toString(16).padStart(8, "0"));
  const practice = seed.startsWith("practice-");
  const props = {seed, onStart: () => recordQueueEvent(game, "start", seed), onFinish: () => recordQueueEvent(game, "finish", seed)};
  return <>
    <div className="sweep-heading queue-heading"><span>{practice ? "Practice chart" : "Daily chart"}</span><span>{practice ? seed.slice(9) : seed + " UTC"}</span></div>
    {game === "signal-sweep" && <SignalSweepRound puzzle={seed} onStart={props.onStart} onFinish={props.onFinish}/>}
    {(game === "crew-sort" || game === "cargo-clues") && <CargoGames mode={game} {...props}/>}
    {(game === "harbor-guess" || game === "channel-run") && <MotionGames mode={game} {...props}/>}
    {game === "harbor-call" && <HarborCall {...props}/>}
    <div className="queue-tools">
      <QueueShare game={game} seed={seed}/>
      <a href={queueHref(game,nextPractice)}>Play a practice chart</a>
      {(practice || seed !== utcDay(new Date())) && <a href={queueHref(game)}>Today’s chart</a>}
    </div>
    <QueuePilotControls game={game} seed={seed}/>
  </>;
}
