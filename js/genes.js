// The genetic algorithm: genomes, crossover and mutation.
//
// A genome is a set of body traits (including brain size), a colour, and a
// brain (neural network, `net`).
// There is no fitness formula: selection is natural. Dodos that stay fed long
// enough to mate pass their genes on; those that starve or die young don't.
import { MLP, gauss } from './nn.js';
import { N_FEATURES } from './learner.js';

// Each trait has a cost as well as a benefit, so no value is simply best.
export const TRAITS = {
  speed:      { min: 0.7,  max: 1.4, label: 'Speed',      help: 'moves faster, but moving costs more energy' },
  sight:      { min: 3.5,  max: 9,   label: 'Sight',      help: 'sees further, but burns more food' },
  metabolism: { min: 0.7,  max: 1.3, label: 'Metabolism', help: 'recovers faster asleep, but gets hungry faster' },
  size:       { min: 0.85, max: 1.2, label: 'Size',       help: 'survives starving longer, but needs more food' },
  // Founders start clumsy (0.2–0.45): skill has to evolve.
  beak:       { min: 0.1,  max: 1,   label: 'Beak skill', help: 'better at fine beak work, but costs extra food', start: [0.2, 0.45] },
  // Founders are small-brained (10–18 neurons). Bigger brains learn more from every experience.
  brain:      { min: 6,    max: 64,  label: 'Brain size', help: 'learns more from each experience, but burns more food', start: [10, 18] },
};
const KEYS = Object.keys(TRAITS);
const clamp = (k, v) => Math.min(TRAITS[k].max, Math.max(TRAITS[k].min, v));

export const MUTATION = { trait: 0.4, traitAmount: 0.08, brain: 0.1, brainAmount: 0.05 }; // brain*: network weights

export function randomGenes() {
  const g = { hue: Math.random() };
  for (const k of KEYS) {
    const t = TRAITS[k], mid = (t.min + t.max) / 2;
    g[k] = t.start ? t.start[0] + Math.random() * (t.start[1] - t.start[0])
      : clamp(k, mid + (Math.random() - 0.5) * (t.max - t.min) * 0.5);
  }
  g.net = new MLP(N_FEATURES, Math.round(g.brain));
  return g;
}

// Child genome from two parents (their genomes and current networks). Traits: a random blend of the two (blend
// crossover), then maybe a mutation. Brain: built from the parents' brains as
// they are now, including what they learned in life, then mutated a little.
export function breed(a, b, netA, netB) {
  const g = {};
  for (const k of KEYS) {
    const t = TRAITS[k], w = Math.random();
    let v = a[k] * w + b[k] * (1 - w);
    if (Math.random() < MUTATION.trait) v += gauss() * MUTATION.traitAmount * (t.max - t.min);
    g[k] = clamp(k, v);
  }
  // Colour: mid-way round the colour wheel between the parents, plus drift.
  let dh = b.hue - a.hue; dh -= Math.round(dh);
  g.hue = (a.hue + dh * Math.random() + gauss() * 0.07 + 1) % 1;
  g.net = MLP.cross(netA, netB, Math.round(g.brain)).mutate(MUTATION.brain, MUTATION.brainAmount);
  return g;
}

// Normalised 0..1 position of a trait value in its range (for bars and charts).
export const norm = (k, v) => (v - TRAITS[k].min) / (TRAITS[k].max - TRAITS[k].min);
