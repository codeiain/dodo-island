// The genetic algorithm: genomes, crossover and mutation.
//
// A genome is a set of body traits (including brain size), a colour, and a
// brain (neural network, `net`).
// There is no fitness formula: selection is natural. Dodos that stay fed long
// enough to mate pass their genes on; those that starve or die young don't.
//
// No upper caps: a trait can evolve as far as it pays. Every trait costs food (or has another drawback) that
// grows with it, while its benefit levels off, so natural selection decides where it stops. `min` is a real
// floor (no negative sizes); `max` is not a limit, only the scale used for mutation sizes and the chart.
import { MLP, gauss } from './nn.js';
import { N_FEATURES } from './learner.js';

// Each trait has a cost as well as a benefit, so no value is simply best.
export const TRAITS = {
  speed:      { min: 0.3,  max: 1.4, label: 'Speed',      help: 'moves faster, but moving costs more energy (speed²)', start: [0.85, 1.25] },
  sight:      { min: 1,    max: 9,   label: 'Sight',      help: 'sees further, but burns more food', start: [5, 7.6] },
  metabolism: { min: 0.3,  max: 1.3, label: 'Metabolism', help: 'recovers faster asleep, but gets hungry faster', start: [0.85, 1.15] },
  size:       { min: 0.4,  max: 1.35, label: 'Size',      help: 'survives starving longer and keeps heat better, but needs more food', start: [0.9, 1.2] },
  strength:   { min: 0.3,  max: 1.3,  label: 'Strength',  help: 'wins fights and works branches and coconuts better, but needs more food', start: [0.85, 1.15] },
  // Climate and poison traits: founders start with little of them, so they have to evolve where the climate demands it.
  heat:       { min: 0,    max: 1,    label: 'Heat tolerance', help: 'copes with sun and desert, but loses warmth faster and burns a little more food', start: [0.05, 0.25] },
  cold:       { min: 0,    max: 1,    label: 'Cold hardiness', help: 'keeps warmth in the cold, but overheats more and burns a little more food', start: [0.05, 0.25] },
  toxin:      { min: 0,    max: 0.9,  label: 'Poison resistance', help: 'shrugs off poison berries, but burns a little more food', start: [0, 0.2] },
  // Founders start clumsy (0.2–0.45): skill has to evolve.
  beak:       { min: 0.05, max: 1,   label: 'Beak skill', help: 'better at fine beak work, but costs extra food', start: [0.2, 0.45] },
  // Founders are small-brained (10–18 neurons). Bigger brains learn more from every experience.
  // (Brains stop at 256 neurons, only so the page stays fast; the food cost stops them long before.)
  brain:      { min: 4,    max: 64,  label: 'Brain size', help: 'learns more from each experience, but burns more food', start: [10, 18], ceiling: 256 },
  // ---- Body features: new body types ----
  // Nobody starts with these. Each first appears by a rare mutation in a chick, and from then on it is
  // inherited and selected like any other trait: where it pays it spreads and grows, otherwise it dies out.
  hands:      { min: 0, max: 1, label: 'Grasping feet', novel: true, help: 'feet that hold things: keeps a tool while eating and does beak work better, but walking costs more' },
  upright:    { min: 0, max: 1, label: 'Upright stance', novel: true, help: 'stands tall: sees further and walks cheaper, but feels the wind and cold more' },
  pouch:      { min: 0, max: 1, label: 'Throat pouch', novel: true, help: 'stores berries to eat later when hungry, but costs a little food and slows him a bit' },
  fat:        { min: 0, max: 1, label: 'Fat hump', novel: true, help: 'stores fat and water: lasts longer starving and thirsty, keeps warm, but heavy to carry and hot' },
  webbed:     { min: 0, max: 1, label: 'Webbed feet', novel: true, help: 'wades easily in wet places and rain, but clumsy on hot dry ground' },
};
const KEYS = Object.keys(TRAITS);
export const NOVEL = KEYS.filter(k => TRAITS[k].novel);
const clamp = (k, v) => Math.min(TRAITS[k].ceiling || Infinity, Math.max(TRAITS[k].min, v));
const scale = k => TRAITS[k].max - TRAITS[k].min;

// `novelChance`: chance per chick that a body feature it lacks appears; `novelAmount`: how strongly it first shows.
export const MUTATION = { trait: 0.4, traitAmount: 0.08, jitter: 0.02, novelChance: 0.03, novelAmount: 0.15, brain: 0.1, brainAmount: 0.05 }; // brain*: network weights

// How much of the island's heat and cold a body feels (1 = fully, lower = copes better). Diminishing returns,
// so there's no ceiling but each extra bit helps less. Heat tolerance and cold hardiness pull against each
// other, and a fat hump keeps cold out but heat in; standing upright catches the wind.
// Fur (a body part) keeps cold out and heat in; armour keeps a little cold out.
export const heatFactor = g => { const c = capabilities(g); return (1 + 0.4 * g.cold + 0.4 * g.fat + 0.6 * c.fur + 0.2 * c.armour) / (1 + 1.6 * g.heat); };
export const coldFactor = g => { const c = capabilities(g); return (1 + 0.35 * g.heat + 0.25 * g.upright) / (1 + 1.6 * g.cold + 0.6 * sat(g.fat) + 1.2 * c.fur + 0.3 * c.armour); };
// Body features help less and less as they grow (sat: 0 → 0, 1 → 0.5, large → 1), while their costs keep
// growing, so each settles where it pays instead of running away (the time skip showed humps growing forever).
export const sat = x => x / (1 + x);
// Muscle: 1 for an average dodo, more for a strong one, a multiplier on beak and body work.
export const muscle = g => 0.8 + 0.4 * (g.strength - 0.7) / 0.6;
// How much poison builds up per bite (1 = all of it).
export const poisonFactor = g => 1 / (1 + 2.3 * g.toxin);
// The food a body costs to run each second on top of its basic burn (metabolism × size): longer sight, a
// skilled beak, a bigger brain, strength, the climate and poison traits and the body features all cost.
export const upkeep = g => Math.max(0, g.sight - 5.5) * 0.03 + Math.max(0, g.beak - 0.2) * 0.12 + Math.max(0, g.brain - 10) * 0.005
  + Math.max(0, g.strength - 1) * 0.15 + Math.max(0, g.cold - 0.15) * 0.07 + Math.max(0, g.heat - 0.15) * 0.04 + Math.max(0, g.toxin - 0.1) * 0.08
  + g.hands * 0.03 + g.upright * 0.02 + g.pouch * 0.02 + g.webbed * 0.01 + partsUpkeep(g);

export function randomGenes() {
  const g = { hue: Math.random() };
  for (const k of KEYS) {
    const t = TRAITS[k];
    g[k] = t.novel ? 0 : t.start[0] + Math.random() * (t.start[1] - t.start[0]);
  }
  g.parts = []; // no extra body parts to begin with
  g.net = new MLP(N_FEATURES, Math.round(g.brain));
  return g;
}

// Child genome from two parents (their genomes and current networks). Traits: a random blend of the two (blend
// crossover), then maybe a mutation. Brain: built from the parents' brains as
// they are now, including what they learned in life, then mutated a little.
export function breed(a, b, netA, netB) {
  const g = breedTraits(a, b);
  g.net = MLP.cross(netA, netB, Math.round(g.brain)).mutate(MUTATION.brain, MUTATION.brainAmount);
  return g;
}
// The body half of breeding (traits and colour, no brain): also used by the time skip.
export function breedTraits(a, b) {
  const g = {};
  for (const k of KEYS) {
    const t = TRAITS[k], w = Math.random();
    let v = (a[k] || 0) * w + (b[k] || 0) * (1 - w);
    if (t.novel && v < 0.01) {
      // A body feature neither parent really has: now and then it appears, as a new mutation.
      v = Math.random() < MUTATION.novelChance ? Math.abs(gauss()) * MUTATION.novelAmount : 0;
    } else {
      // Every chick is a little different from its parents (like people), and now and then a bigger mutation.
      v += gauss() * MUTATION.jitter * scale(k);
      if (Math.random() < MUTATION.trait) v += gauss() * MUTATION.traitAmount * scale(k);
    }
    g[k] = clamp(k, v);
  }
  // Colour: mid-way round the colour wheel between the parents, plus drift.
  let dh = b.hue - a.hue; dh -= Math.round(dh);
  g.hue = (a.hue + dh * Math.random() + gauss() * 0.07 + 1) % 1;
  g.parts = breedParts(a.parts, b.parts);
  return g;
}

// The body traits of a genome (no brain), to remember in a colony's hall of fame.
export const traitsOf = g => ({ ...Object.fromEntries(KEYS.map(k => [k, g[k]])), parts: (g.parts || []).map(p => ({ ...p })) });
// A newcomer's traits: those of the colony's hall-of-fame dodo with a little variation, so a colony that has
// adapted to its biome keeps what it has gained even when it dies back to nearly nothing.
export function fromTraits(t) {
  const g = { hue: Math.random() };
  for (const k of KEYS) g[k] = clamp(k, (t[k] || 0) + (TRAITS[k].novel && !t[k] ? 0 : gauss() * 0.04 * scale(k)));
  g.parts = breedParts(t.parts, t.parts);
  return g;
}

// ---- Body parts: new parts evolve ----
// Besides its traits, a genome has a list of body parts (`g.parts`, at most MAX_PARTS). Founders have none.
// A part is { kind, site, size, length, hard, flex }:
//   kind   limb | covering | organ | sense          site   head | beak | feet | back | body
//   size, length, hard, flex: properties (no upper limit; size 0 means gone)
// Parts arise by mutation (a tiny new part sprouts, or an existing one is copied, maybe somewhere else), change
// a little in every chick, and shrink away if they don't pay. What a part does comes only from its properties
// and where it is, like tools (see capabilities()): nobody designed horns or flippers, they're what a hard, long
// part on the head or a flat, flexible part on the feet turns out to be good for.
export const MAX_PARTS = 8;
export const PART_KINDS = { limb: ['head', 'beak', 'feet', 'body'], covering: ['back', 'body'], organ: ['body'], sense: ['head', 'beak'] };
const PART_PROPS = ['size', 'length', 'hard', 'flex'];
export const PART_MUTATION = { sprout: 0.02, copy: 0.015, jitter: 0.06 };
function sproutPart() {
  const kinds = Object.keys(PART_KINDS), kind = kinds[(Math.random() * kinds.length) | 0], sites = PART_KINDS[kind];
  return { kind, site: sites[(Math.random() * sites.length) | 0], size: 0.08 + Math.random() * 0.12, length: Math.random(), hard: Math.random(), flex: Math.random() };
}
// Parts of a chick: matching parts (same kind and place) blend, others come from one parent or the other,
// then every part changes a little and maybe a part is copied, or a new one sprouts. A part that shrinks to
// nothing is lost.
export function breedParts(a = [], b = []) {
  const out = [], used = new Set();
  for (const p of a) {
    const j = b.findIndex((q, i) => !used.has(i) && q.kind === p.kind && q.site === p.site);
    if (j >= 0) { used.add(j); const q = b[j], w = Math.random(); out.push({ kind: p.kind, site: p.site, ...Object.fromEntries(PART_PROPS.map(k => [k, p[k] * w + q[k] * (1 - w)])) }); }
    else if (Math.random() < 0.5) out.push({ ...p });
  }
  b.forEach((q, i) => { if (!used.has(i) && Math.random() < 0.5) out.push({ ...q }); });
  for (const p of out) for (const k of PART_PROPS) p[k] = Math.max(0, p[k] + gauss() * PART_MUTATION.jitter * (k === 'size' ? 0.5 : 1));
  if (out.length && out.length < MAX_PARTS && Math.random() < PART_MUTATION.copy) {
    const p = { ...out[(Math.random() * out.length) | 0] }, sites = PART_KINDS[p.kind];
    if (Math.random() < 0.5) p.site = sites[(Math.random() * sites.length) | 0]; // a copy can turn up somewhere else
    out.push(p);
  }
  if (out.length < MAX_PARTS && Math.random() < PART_MUTATION.sprout) out.push(sproutPart());
  return out.filter(p => p.size > 0.02);
}

// What a body's parts are good for, each 0 (nothing) up towards 1 (as good as it gets: benefits level off):
//   horn    hard, long limbs on the head: fighting           claw    hard limbs on the feet or beak: digging
//   grip    flexible limbs on the feet or body: climbing     flipper flat, flexible, soft limbs on the feet or body: swimming
//   armour  hard coverings: fighting, weather                fur     soft coverings: warmth (and heat)
//   eyes    senses on the head: seeing in the dark           nose    senses on the beak: smelling food
//   store   organs in the body: lasting out hunger
// Grasping feet and webbed feet (body features) count towards grip and flipper too. Worked out once per genome.
export function capabilities(g) {
  if (g._caps) return g._caps;
  if (g.caps) return g.caps; // a species' average (see centroidOf in species.js)
  const c = { horn: 0, claw: 0, grip: 0, flipper: 0, armour: 0, fur: 0, eyes: 0, nose: 0, store: 0 };
  for (const p of g.parts || []) {
    const v = p.size * (0.5 + p.length);
    if (p.kind === 'limb') {
      if (p.site === 'head' && p.hard > 0.5) c.horn += v * p.hard;
      if ((p.site === 'feet' || p.site === 'beak') && p.hard > 0.4) c.claw += v * p.hard;
      if ((p.site === 'feet' || p.site === 'body') && p.flex > 0.5) {
        if (p.hard < 0.4 && p.length < 1) c.flipper += p.size * p.flex * (1 - p.hard) * 1.5; else c.grip += v * p.flex;
      }
    } else if (p.kind === 'covering') { if (p.hard > 0.5) c.armour += p.size * p.hard; else if (p.hard < 0.35) c.fur += p.size * (1 - p.hard) * (0.5 + p.length); }
    else if (p.kind === 'sense') c[p.site === 'head' ? 'eyes' : 'nose'] += p.size * 1.5;
    else if (p.kind === 'organ') c.store += p.size * 1.5;
  }
  c.grip += 0.5 * (g.hands || 0); c.flipper += 0.5 * (g.webbed || 0);
  for (const k in c) c[k] = sat(c[k]);
  Object.defineProperty(g, '_caps', { value: c, enumerable: false }); // not saved: worked out again when loaded
  return c;
}
export const CAPABILITIES = ['horn', 'claw', 'grip', 'flipper', 'armour', 'fur', 'eyes', 'nose', 'store'];
// Growing and carrying parts costs food: bigger and longer parts cost more.
export const partsUpkeep = g => (g.parts || []).reduce((s, p) => s + p.size * (0.5 + p.length) * 0.04, 0);
// The part's most useful role, for its looks and the mind panel.
export function partRole(p) {
  const c = capabilities({ parts: [p] });
  const best = CAPABILITIES.reduce((m, k) => c[k] > c[m] ? k : m, 'horn');
  return c[best] > 0.01 ? best : 'vestigial';
}

// Position of a trait value on its usual scale (0 = min, 1 = the usual top; can go above 1 now there are no caps).
export const norm = (k, v) => (v - TRAITS[k].min) / scale(k);

// ---- Body types ----
// A name for the kind of body a dodo has, from its body features and build, so you can see new types appear
// and spread (e.g. "upright pouch-billed dodo", "fluffy webbed giant").
const PART_WORDS = { horn: 'horned', claw: 'clawed', grip: 'climbing', flipper: 'flippered', armour: 'armoured', fur: 'furry', eyes: 'big-eyed', nose: 'long-nosed', store: 'pot-bellied' };
const FEATURE_WORDS = { hands: 'grasping', upright: 'upright', pouch: 'pouch-billed', fat: 'humped', webbed: 'webbed' };
export function bodyType(g) {
  const words = [];
  if (g.cold > 0.6) words.push('fluffy');
  if (g.heat > 0.6) words.push('sand');
  if (g.strength > 1.3) words.push('burly');
  const c = capabilities(g); // evolved body parts
  for (const [k, w] of Object.entries(PART_WORDS)) if (c[k] >= 0.3) words.push(w);
  for (const k of NOVEL) if (g[k] >= 0.35) words.push(FEATURE_WORDS[k]);
  const noun = g.size > 1.4 ? 'giant' : g.size < 0.8 ? 'dwarf dodo' : 'dodo';
  return words.length ? words.join(' ') + ' ' + noun : noun === 'dodo' ? 'plain dodo' : noun;
}
