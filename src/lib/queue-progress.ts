import { cargoProgress, cargoPuzzle, crewProgress, crewPuzzle } from "./cargo-games";
import { harborChart, channelCourse, maxPins, validPassage, validPins } from "./motion-games";
import { validHarborCalls } from "./harbor-call";
import { chart, outcome, restore } from "./signal-sweep";
import { readMoves, type QueueGame } from "./queue-arcade";

export function queueProgress(game: QueueGame, seed: string, rounds: string | null, sweep: string | null) {
  let count: number, complete: boolean;
  if (game === "signal-sweep") {
    let entry;
    try { entry = JSON.parse(sweep ?? "{}")?.[seed]; } catch { return null; }
    const board = chart(seed);
    const saved = restore(board, entry);
    count = saved.scans.length + Number(saved.call !== null);
    complete = outcome(board, saved) !== "playing";
  } else {
    const moves = readMoves(rounds, game + "/" + seed, () => true);
    if (!moves.length) return null;
    count = moves.length;
    switch (game) {
      case "crew-sort": {
        const result = crewProgress(crewPuzzle(seed), moves);
        if (!result) return null;
        complete = result.done;
        if (!complete && result.pending && !result.submitted.length) return "Continue · Selection saved";
        count = result.submitted.length;
        break;
      }
      case "cargo-clues": {
        const result = cargoProgress(cargoPuzzle(seed), moves);
        if (!result) return null;
        complete = result.done;
        break;
      }
      case "channel-run": {
        const course = channelCourse(seed);
        if (!validPassage(moves, course)) return null;
        complete = count === course.length;
        break;
      }
      case "harbor-guess": {
        const board = harborChart(seed);
        if (!validPins(moves, board)) return null;
        complete = moves.includes(board.target) || count === maxPins;
        break;
      }
      case "harbor-call":
        if (!validHarborCalls(moves)) return null;
        complete = count === 2;
    }
  }
  return count ? complete ? "Daily round complete" : `Continue · ${count} ${count === 1 ? "move" : "moves"} played` : null;
}
