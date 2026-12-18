// Species: dodos split into species on their own, the way living things do.
//
// Nothing assigns species. Two things make them:
//   1. The more two dodos' genomes differ, the less likely their egg is to hatch (fertility()), and dodos prefer
//      mates that look like them (see partner() in brain.js). Close relatives breed freely; distant ones rarely.
//   2. Colonies live apart in different climates, so they drift and adapt in different directions.
// Together these can split one species into two that can no longer breed together, with no line drawn by us.
//
// Species are *detected*: every half a game day the living dodos are grouped by genetic distance (dodos closer
// than SPLIT to someone in a group belong to it). Groups are matched to the species their members belonged to, so
// a species keeps its name as it changes. When one species' members fall into two separate groups, the bigger
// keeps the name and the other is a new species, branching off it: a speciation event. A species with no living
// members is extinct. The family tree of every species that ever lived is kept (sim.species).
//
// Everyone starts as one species: Raphus cucullatus, the real dodo's name.
import { sim, note } from './state.js';
import { TRAITS, capabilities, CAPABILITIES } from './genes.js';

// (Measured: after 20 game days dodos in one colony differ by ~0.09 on average and colonies by ~0.12, at most
// ~0.23, so a split takes many generations of drifting apart.)
export const SPLIT = 0.28;        // genetic distance that separates groups (see distance())
const FERTILE = 0.35;             // distance at which an egg's chance of hatching has dropped to 37%
const EVERY = 60;                 // seconds between species checks (half a game day)
const KEYS = Object.keys(TRAITS);

// How different two genomes are: the root-mean-square of trait differences, each on its usual scale (0 = the
// same; a whole trait's usual range apart in every trait = 1). Body features count the same as other traits.
// Evolved body parts count through what they do (horns, claws, flippers, …): a lineage that grows horns moves
// away from one that doesn't.
export function distance(a, b) {
  let s = 0;
  for (const k of KEYS) { const t = TRAITS[k], d = ((a[k] || 0) - (b[k] || 0)) / (t.max - t.min); s += d * d; }
  const ca = capabilities(a), cb = capabilities(b);
  for (const k of CAPABILITIES) { const d = ca[k] - cb[k]; s += d * d; }
  return Math.sqrt(s / (KEYS.length + CAPABILITIES.length));
}
// Chance that an egg of these two parents hatches: 1 for close relatives, falling off with distance.
export const fertility = (a, b) => Math.exp(-((distance(a, b) / FERTILE) ** 2));

// ---- Names ----
// Raphus is the dodo's genus. A new species is named for where it lives and what's most striking about it.
const PLACE = { grass: 'pratensis', forest: 'silvaticus', desert: 'arenarius', tundra: 'glacialis', wetland: 'palustris' };
const LOOK = [
  [g => g.size > 1.6, 'gigas'], [g => g.size < 0.8, 'minor'], [g => g.fat > 0.6, 'gibbosus'], [g => g.webbed > 0.6, 'palmatus'],
  [g => g.upright > 0.6, 'erectus'], [g => g.pouch > 0.6, 'saccatus'], [g => g.hands > 0.6, 'prehensilis'], [g => g.cold > 0.8, 'lanatus'],
  [g => g.heat > 0.8, 'solaris'], [g => g.strength > 1.3, 'robustus'], [g => g.brain > 30, 'sapiens'], [g => g.toxin > 0.6, 'toxicophagus'],
];
function nameFor(centroid, biome) {
  const taken = new Set(sim.species.map(s => s.name));
  const options = LOOK.filter(([test]) => test(centroid)).map(([, n]) => n).concat(PLACE[biome] || 'novus');
  for (const o of options) if (!taken.has('Raphus ' + o)) return 'Raphus ' + o;
  // All taken: number it, as in "Raphus gigas II".
  for (let i = 2; ; i++) { const n = `Raphus ${options[0]} ${roman(i)}`; if (!taken.has(n)) return n; }
}
const roman = n => [[10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']].reduce((s, [v, r]) => { while (n >= v) { s += r; n -= v; } return s; }, '');

// A species' typical genome: its members' average traits, and their average body-part capabilities.
function centroidOf(list) {
  const c = Object.fromEntries(KEYS.map(k => [k, list.reduce((s, d) => s + (d.genes[k] || 0), 0) / list.length]));
  c.caps = Object.fromEntries(CAPABILITIES.map(k => [k, list.reduce((s, d) => s + capabilities(d.genes)[k], 0) / list.length]));
  Object.defineProperty(c, '_caps', { value: c.caps, enumerable: false });
  return c;
}
const mostCommon = arr => { const n = new Map(); for (const v of arr) n.set(v, (n.get(v) || 0) + 1); return [...n].sort((a, b) => b[1] - a[1])[0]?.[0]; };
const biomeOf = list => mostCommon(list.map(d => sim.colonies[d.colony]?.biome));

// Start of a new island: everyone is the one original species.
export function resetSpecies() {
  sim.species = [{ id: 1, name: 'Raphus cucullatus', parent: 0, born: sim.time, extinct: null, count: sim.colony.length, biome: 'grass', centroid: sim.colony.length ? centroidOf(sim.colony) : null }];
  for (const d of sim.colony) d.species = 1;
  sim.speciesAt = sim.time + EVERY;
}

// A newborn or newcomer takes the species of its parents (or of the dodos it most resembles); the next check
// sorts out any that have drifted.
export function speciesForNew(d, parents) {
  if (parents && parents.length && parents[0].species === parents[1]?.species) return parents[0].species;
  let best = 0, bd = Infinity;
  for (const s of sim.species) if (!s.extinct && s.centroid) { const dd = distance(d.genes, s.centroid); if (dd < bd) { bd = dd; best = s.id; } }
  return best || 1;
}

// Group the living dodos (single linkage: a dodo joins every group it's within SPLIT of), then match groups to
// species. Called from the simulation step; does the work every EVERY seconds.
export function updateSpecies() {
  if (!sim.species) resetSpecies();
  if (sim.time < sim.speciesAt) return;
  sim.speciesAt = sim.time + EVERY;
  const ds = sim.colony, n = ds.length;
  if (!n) return markExtinct(new Set());
  // Union-find over pairs closer than SPLIT.
  const root = ds.map((_, i) => i), find = i => root[i] === i ? i : (root[i] = find(root[i]));
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (distance(ds[i].genes, ds[j].genes) < SPLIT) root[find(i)] = find(j);
  const groups = new Map();
  ds.forEach((d, i) => { const r = find(i); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(d); });
  // Biggest groups pick first: each takes the species most of its members belonged to, if no bigger group took it.
  const used = new Set();
  for (const g of [...groups.values()].sort((a, b) => b.length - a.length)) {
    const was = mostCommon(g.map(d => d.species));
    let sp = sim.species.find(s => s.id === was);
    if (!sp || used.has(sp.id) || sp.extinct) {
      // A new species, branching off the one most of these dodos came from.
      const centroid = centroidOf(g), biome = biomeOf(g);
      sp = { id: Math.max(0, ...sim.species.map(s => s.id)) + 1, name: '', parent: was || 0, born: sim.time, extinct: null, count: 0, biome, centroid };
      sp.name = nameFor(centroid, biome);
      sim.species.push(sp);
      const from = sim.species.find(s => s.id === was);
      sim.stats.speciations = (sim.stats.speciations || 0) + 1;
      note(`A new species: ${sp.name}, ${g.length} dodos${from ? ` branching off ${from.name}` : ''}, living mostly in the ${biome === 'grass' ? 'grassland' : biome}`);
    }
    used.add(sp.id);
    for (const d of g) d.species = sp.id;
    sp.count = g.length; sp.centroid = centroidOf(g); sp.biome = biomeOf(g);
  }
  markExtinct(used);
}
function markExtinct(alive) {
  for (const s of sim.species) if (!s.extinct && !alive.has(s.id)) {
    s.extinct = sim.time; s.count = 0;
    note(`${s.name} has died out`);
  }
}

export const speciesOf = d => sim.species && sim.species.find(s => s.id === d.species);
// The family tree as lines of text, oldest first, children indented under their parent.
export function speciesTree() {
  if (!sim.species) return []; // (an older save, before its first species check)
  const out = [], kids = p => sim.species.filter(s => s.parent === p).sort((a, b) => a.born - b.born);
  const walk = (s, depth) => { out.push({ s, depth }); for (const k of kids(s.id)) walk(k, depth + 1); };
  for (const r of kids(0)) walk(r, 0);
  return out;
}
