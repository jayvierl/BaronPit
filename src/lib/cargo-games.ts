import { fnvHash } from "./pure";

type Cargo = { name: string; clues: [string, string] };
type Crew = { name: string; dispatch: string; cargo: Cargo[] };

const crews: Crew[] = [
  {
    name: "Galley crew", dispatch: "The ship’s cook signed for this crate.",
    cargo: [
      {name: "Whisk", clues: ["The working end is mostly empty space.", "My wire loops beat air into eggs."]},
      {name: "Grater", clues: ["Something comes out smaller on the other side.", "Drag cheese across my sharp little teeth."]},
      {name: "Ladle", clues: ["I move a little of a large batch at a time.", "My deep bowl serves soup over the rim of a pot."]},
      {name: "Rolling pin", clues: ["I work best on a flat surface.", "I turn a ball of dough into a thin sheet."]},
    ],
  },
  {
    name: "Chartmakers", dispatch: "The chart room is waiting for this delivery.",
    cargo: [
      {name: "Dividers", clues: ["My two ends work as a pair.", "I step distances across a paper chart on two sharp legs."]},
      {name: "Ruler", clues: ["I help put a course on paper.", "A straight edge and numbered marks run down my side."]},
      {name: "Protractor", clues: ["I turn a corner into a number.", "My half circle measures angles in degrees."]},
      {name: "Eraser", clues: ["I get smaller the more I help.", "A wrong pencil line vanishes under my rubber tip."]},
    ],
  },
  {
    name: "Bandstand", dispatch: "A musician put in the order before the ferry left.",
    cargo: [
      {name: "Drum", clues: ["Both hands can play me.", "Sticks bounce off my stretched skin."]},
      {name: "Flute", clues: ["My player’s fingers cover holes.", "Breath crosses an opening near one end as I’m held sideways."]},
      {name: "Triangle", clues: ["I’m played while hanging in the air.", "Strike my three-sided metal frame for one bright note."]},
      {name: "Fiddle", clues: ["I travel with a second piece in my case.", "My player tucks me under their chin and draws a bow across four strings."]},
    ],
  },
  {
    name: "Glassblowers", dispatch: "This crate is going to the harbor glassworks.",
    cargo: [
      {name: "Blowpipe", clues: ["I send something through a hollow channel.", "A glassblower breathes through me to inflate molten glass."]},
      {name: "Cullet", clues: ["I come from things that already broke.", "I’m scrap glass ready to melt into a fresh batch."]},
      {name: "Marver", clues: ["I stay flat while the piece rolls.", "Roll hot glass across my smooth table to shape it."]},
      {name: "Annealing kiln", clues: ["My job takes patience after the shaping is done.", "I cool glass slowly enough to keep it from cracking."]},
    ],
  },
  {
    name: "Lightkeepers", dispatch: "A keeper at the lighthouse sent this order.",
    cargo: [
      {name: "Lamp wick", clues: ["I drink something I can’t hold in a cup.", "Oil climbs my woven strands to feed a flame."]},
      {name: "Fresnel lens", clues: ["I bend light in rings.", "My stepped glass focuses the lighthouse lamp into a beam."]},
      {name: "Fog bell", clues: ["My signal still reaches boats in thick mist.", "My clapper strikes a hollow metal body."]},
      {name: "Oil flask", clues: ["I travel full and return empty.", "My narrow spout refills the lamp’s fuel tank."]},
    ],
  },
  {
    name: "Sail loft", dispatch: "The sailmakers need this before their next repair.",
    cargo: [
      {name: "Sail needle", clues: ["One end leads and the other carries.", "My point pierces canvas and my eye carries the thread."]},
      {name: "Seaming twine", clues: ["I leave the spool one length at a time.", "I hold sailcloth panels together stitch by stitch."]},
      {name: "Sailmaker’s palm", clues: ["My owner wears me while working.", "My leather strap and metal pad let a hand push a needle through canvas."]},
      {name: "Canvas bolt", clues: ["The loft cuts pieces off my roll.", "I’m a broad roll of woven cloth waiting to become a sail."]},
    ],
  },
  {
    name: "Print shop", dispatch: "The quay’s little print shop reserved this shipment.",
    cargo: [
      {name: "Ink roller", clues: ["I leave a thin coat behind me.", "I roll printing ink over raised type."]},
      {name: "Type case", clues: ["I keep small things in separate compartments.", "Each drawer holds loose metal letters for the press."]},
      {name: "Composing stick", clues: ["I keep a line together before it goes to work.", "A typesetter arranges metal letters in my adjustable tray."]},
      {name: "Proof sheet", clues: ["I’m the one the editor reads first.", "A test impression on my paper exposes mistakes before a print run."]},
    ],
  },
  {
    name: "Garden crew", dispatch: "The keepers of the quay garden sent for this.",
    cargo: [
      {name: "Trowel", clues: ["I fit in one hand and carry a little earth.", "My pointed scoop digs planting holes for seedlings."]},
      {name: "Seed packet", clues: ["My contents may look like crumbs.", "The planting date on my envelope tells when to sow what’s inside."]},
      {name: "Pruning shears", clues: ["My handles work as a pair.", "My short blades snip branches to shape the harbor hedges."]},
      {name: "Watering can", clues: ["I leave the tap heavy and return light.", "My perforated spout gives the harbor flowers a gentle shower."]},
    ],
  },
];

// A round's seed and these permanent item names determine its layout independently
// of local time or the browser’s locale.
function deal<T extends {name: string}>(entries: T[], seed: string) {
  return [...entries].sort((a, b) => fnvHash(seed + "/" + a.name) - fnvHash(seed + "/" + b.name)
    || Number(a.name > b.name) - Number(a.name < b.name));
}

export function cargoPuzzle(seed: string) {
  const groups = deal(crews, "cargo-clues/v1/" + seed);
  const shipper = groups[0];
  const home = deal(shipper.cargo, seed + "/home").slice(0, 3);
  const decoys = groups.slice(1, 4).map(crew => deal(crew.cargo, seed + "/decoys")[0]);
  const options = deal([...home, ...decoys], seed + "/manifest").map(item => item.name);
  const answer = options.indexOf(home[0].name);
  return {options, answer, clues: [shipper.dispatch, ...home[0].clues]};
}
export type CargoPuzzle = ReturnType<typeof cargoPuzzle>;

export function cargoProgress(puzzle: CargoPuzzle, moves: number[]) {
  if (!Array.isArray(moves) || moves.length > puzzle.clues.length || new Set(moves).size !== moves.length ||
      !moves.every(id => Number.isInteger(id) && id >= 0 && id < puzzle.options.length) ||
      moves.slice(0, -1).includes(puzzle.answer)) return null;
  const won = moves.includes(puzzle.answer);
  return {won, done: won || moves.length === puzzle.clues.length};
}

export function crewPuzzle(seed: string) {
  const groups = deal(crews, "crew-sort/v1/" + seed).slice(0, 3).map(crew => ({
    name: crew.name, items: deal(crew.cargo, seed + "/load").slice(0, 3).map(item => item.name),
  }));
  const tiles = deal(groups.flatMap(group => group.items.map(name => ({name}))), seed + "/quay").map(item => item.name);
  return {tiles, groups: groups.map(group => ({...group, mask: group.items.reduce((mask, name) => mask | (1 << tiles.indexOf(name)), 0)}))};
}
export type CrewPuzzle = ReturnType<typeof crewPuzzle>;
export const crewMistakeLimit = 3;
export function crewItems(puzzle: CrewPuzzle, mask: number) {
  return puzzle.tiles.filter((_, i) => mask & (1 << i));
}

// Positive masks are submitted trios. A negative final mask is the current
// selection so a queue pop between tile taps preserves the unfinished trio.
export function crewProgress(puzzle: CrewPuzzle, moves: number[]) {
  if (!Array.isArray(moves) || moves.length > puzzle.groups.length + crewMistakeLimit) return null;
  const submitted: number[] = [];
  let locked = 0, mistakes = 0, pending = 0;
  for (const [i, move] of moves.entries()) {
    const mask = Math.abs(move);
    if (!Number.isInteger(move) || mask < 1 || mask >= 1 << puzzle.tiles.length ||
        (locked & mask) !== 0 || mistakes === crewMistakeLimit || locked === (1 << puzzle.tiles.length) - 1) return null;
    const count = crewItems(puzzle, mask).length;
    if (move < 0) {
      if (i !== moves.length - 1 || count > 3) return null;
      pending = mask;
    } else {
      if (count !== 3 || submitted.includes(mask)) return null;
      submitted.push(mask);
      if (puzzle.groups.some(group => group.mask === mask)) locked |= mask;
      else mistakes++;
    }
  }
  const found = puzzle.groups.filter(group => (locked & group.mask) === group.mask);
  return {submitted, locked, mistakes, pending, found, done: found.length === puzzle.groups.length || mistakes === crewMistakeLimit};
}
