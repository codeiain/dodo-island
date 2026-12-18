// Colonies: one per biome. Creating dodos, eggs and hatching, deaths, and newcomers.
import { THREE, rand } from './util.js';
import { scene, mesh } from './scene.js';
import { freeNear, biomeAt, biomeCentre, BIOMES, BIOME_KEYS, resetPlanted } from './world.js';
import { sim, START_DODOS, MATURE, HATCH_TIME, BALANCE, pace } from './state.js';
import { randomGenes, breed, TRAITS, traitsOf, fromTraits } from './genes.js';
import { buildModel, removeModel } from './dodo-model.js';
import { newMemory, learn } from './memory.js';
import { newLearner, heritageOf, HERITAGE } from './learner.js';
import { note } from './state.js';
import { resetCrafts } from './crafts.js';
import { resetWeather } from './weather.js';
import { fertility, speciesForNew, resetSpecies } from './species.js';

const NAMES = ['Pip', 'Moss', 'Fig', 'Bramble', 'Clover', 'Pebble', 'Tansy', 'Wren', 'Juniper', 'Sorrel', 'Basil', 'Nutmeg',
  'Thistle', 'Hazel', 'Rowan', 'Poppy', 'Quill', 'Sage', 'Tumble', 'Dill', 'Acorn', 'Briar', 'Cobble', 'Fennel'];
let nextId = 1, named = 0;
// Dodo ids and the name counter, for saving and restoring.
export const dodoIds = { get: () => ({ nextId, named }), set: o => { nextId = Math.max(nextId, o.nextId); named = Math.max(named, o.named); } };
const nextName = () => NAMES[named % NAMES.length] + (named++ >= NAMES.length ? ' ' + Math.ceil(named / NAMES.length) : '');

export const age = d => sim.time - d.born;
// Parent, child or sibling.
export const kin = (a, b) => a.parentIds.includes(b.id) || b.parentIds.includes(a.id) || a.parentIds.some(id => b.parentIds.includes(id));
export const grown = d => Math.min(1, age(d) * pace() / MATURE);

// Each colony: { id, biome, name, hue, best: hall-of-fame record }.
const HUES = { grass: 0.3, forest: 0.4, desert: 0.07, tundra: 0.58, wetland: 0.78 };
export const colonyOf = d => sim.colonies[d.colony];
export const membersOf = c => sim.colony.filter(d => d.colony === c.id);
const colonyAt = (x, z) => sim.colonies.find(c => c.biome === biomeAt(x, z)) || sim.colonies[0];

export function createDodo(genes, x, z, gen = 1, parents = null, heritage = [], parentIds = [], colony = 0) {
  const d = {
    id: nextId++, name: nextName(), gen, parents, genes, born: sim.time, lifespan: rand(540, 780) / pace(), children: 0,
    x, z, dir: rand(0, 6.28), side: 1,
    food: 70, energy: 80, water: 80, parched: 0,
    stash: [],        // berries saved in a throat pouch (each: its poison, 0 if safe)
    toxic: 0,         // poison in his body (see poisoned() in behaviour.js): sick above 0.1, dies above 1.3
    colony,           // index into sim.colonies
    act: null,        // current action chosen by the brain
    phase: 'go',      // 'go' = walking to the action's target, 'do' = performing it
    pt: 0,            // seconds spent in the 'do' phase
    anim: 'idle', animT: rand(0, 4),
    thought: 'Where am I?',
    heard: null,      // last thud position he heard
    sleepRate: 0, sleepE0: 0, sleepT0: 0, sleepPalm: false,
    lastDecide: 0, starving: 0, mateReadyAt: 0,
    carry: null,      // the item in his beak (see crafts.js), or null
    practice: 0,      // 0..1, how practised his beak is (learned in life, not inherited)
    hurtUntil: 0,     // after losing a fight he's slowed for a while
    warmth: 1,        // 1 = warm; cold weather draws it down, and too cold for too long kills
    wet: 0,           // 0 = dry; rain soaks him, which makes the cold much worse
    chilled: 0,       // seconds spent dangerously cold
    longing: 0,       // 0..1: grows while he's grown up and free to breed, eased by mating
    parentIds,
    fights: { won: 0, lost: 0 },
    mem: newMemory(),
    L: newLearner(genes.net, heritage),
    studyAt: 0,
    model: buildModel(genes),
  };
  sim.colony.push(d);
  sim.stats.maxGen = Math.max(sim.stats.maxGen, gen);
  if (!sim.selected) sim.selected = d;
  return d;
}

// Grown up, well fed, rested, not recently a parent. No limit on colony size: food is the only limit.
export function canMate(d) {
  // (A full colony lays no more eggs until some die: see maxPerColony in BALANCE.)
  const cap = BALANCE.maxPerColony;
  if (cap && (sim.colonySize?.[d.colony] || 0) >= cap) return false;
  return age(d) * pace() >= MATURE && d.food > 45 && d.energy > 35 && sim.time >= d.mateReadyAt
    && !(d.act && d.act.type === 'sleep' && d.phase === 'do');
}

export function removeDodo(d) {
  removeModel(d.model);
  sim.colony = sim.colony.filter(o => o !== d);
  // Hall of fame: remember the brain and experiences of the most successful
  // dodo so far (chicks count most, then days lived), for newcomers to inherit.
  // (one hall of fame per colony).
  const c = colonyOf(d), fitness = d.children * 2 + (sim.time - d.born) / 120;
  if (c && fitness > c.best.fitness) c.best = { fitness, net: d.L.net, heritage: heritageOf(d), name: d.name, traits: traitsOf(d.genes) };
  if (sim.selected === d) sim.selected = sim.colony[0] || null;
}

// ---- Eggs ----
export function eggMesh(x, z) {
  const g = new THREE.Group();
  const nest = mesh(new THREE.TorusGeometry(0.42, 0.12, 6, 14), 0x9a6b3e);
  nest.rotation.x = Math.PI / 2; nest.position.y = 0.08; g.add(nest);
  const shell = mesh(new THREE.SphereGeometry(0.28, 10, 8), 0xf6f0e0);
  shell.scale.y = 1.3; shell.position.y = 0.34; g.add(shell);
  g.position.set(x, 0, z); scene.add(g);
  return { mesh: g, shell };
}
export function layEgg(a, b) {
  const genes = breed(a.genes, b.genes, a.L.net, b.L.net);
  const p = freeNear((a.x + b.x) / 2 + rand(-1, 1), (a.z + b.z) / 2 + rand(-1, 1));
  // Whether it will hatch depends on how closely related the parents are (see fertility() in species.js):
  // distant parents' eggs often don't, which is what lets species split apart.
  const fertile = Math.random() < fertility(a.genes, b.genes);
  sim.eggs.push({ x: p.x, z: p.z, ...eggMesh(p.x, p.z), hatchAt: sim.time + HATCH_TIME / pace(), genes, gen: Math.max(a.gen, b.gen) + 1, parents: [a.name, b.name], parentIds: [a.id, b.id], colony: a.colony, // chicks join the colony of the parent who courted
    heritage: [...heritageOf(a, HERITAGE / 2), ...heritageOf(b, HERITAGE / 2)], fertile, species: speciesForNew({ genes }, [a, b]) });
  a.children++; b.children++;
  if (a.colony !== b.colony) sim.stats.mixed = (sim.stats.mixed || 0) + 1; // eggs with parents from two colonies
  if (a.species !== b.species) sim.stats.crossSpecies = (sim.stats.crossSpecies || 0) + 1;
}

export function updateEggs() {
  for (const e of sim.eggs.slice()) {
    const left = e.hatchAt - sim.time;
    e.shell.rotation.z = left < 5 ? Math.sin(sim.time * 12) * 0.25 : 0;
    if (left > 0) continue;
    scene.remove(e.mesh);
    sim.eggs = sim.eggs.filter(x => x !== e);
    if (e.fertile === false) { sim.stats.infertile = (sim.stats.infertile || 0) + 1; continue; } // the parents were too distantly related
    const d = createDodo(e.genes, e.x, e.z, e.gen, e.parents, e.heritage, e.parentIds, e.colony);
    d.species = e.species;
    d.food = 60; d.energy = 70;
    learn(d, `Hatched! Parents: ${e.parents.join(' & ')}`);
    sim.stats.born++;
  }
}

// ---- Starting a colony, and keeping it from dying out ----
export function averageTraits(list) {
  const out = {};
  for (const k of Object.keys(TRAITS)) out[k] = list.length ? list.reduce((s, d) => s + d.genes[k], 0) / list.length : null;
  return out;
}

// Start the island over: one colony per biome, each with START_DODOS founders
// in its own colour family, starting near the heart of its biome.
export function foundColony() {
  for (const d of sim.colony.slice()) removeModel(d.model);
  for (const e of sim.eggs) scene.remove(e.mesh);
  // Back to day 1: the clock and every timer start again.
  Object.assign(sim, { time: 0, careAt: 0, nextSample: 0, colony: [], eggs: [], selected: null, history: [],
    colonies: BIOME_KEYS.map((b, id) => ({ id, biome: b, name: BIOMES[b].label + ' colony', hue: HUES[b], best: { fitness: 0, net: null, heritage: [], name: null, traits: null } })),
    stats: { born: 0, starved: 0, old: 0, maxGen: 1, newcomers: 0, cracked: 0, stoneCracks: 0, huts: 0, fights: 0, maxTier: 0, bestTool: null, froze: 0, fires: 0, taught: 0, lessons: 0, taughtSkills: [], thirst: 0, poisoned: 0, poisonedBushes: 0 } });
  resetCrafts(); resetPlanted(); resetWeather();
  for (const c of sim.colonies) for (let i = 0; i < START_DODOS; i++) {
    const o = biomeCentre(c.biome), p = freeNear(o.x + rand(-4, 4), o.z + rand(-4, 4));
    const g = randomGenes(); g.hue = (c.hue + rand(-0.04, 0.04) + 1) % 1;
    createDodo(g, p.x, p.z, 1, null, [], [], c.id);
  }
  sim.founders = averageTraits(sim.colony);
  resetSpecies(); // everyone starts as one species
}

// With fewer than two dodos left nobody can breed, so a newcomer washes ashore.
// Its traits are random, but its brain and experiences are copied (brain with
// mutations) from the most successful dodo so far, so the colony's best learning isn't lost.
// You add a dodo near (x, z). It has random traits, and a brain copied (with
// mutations) from a random member of the colony, with some of that dodo's
// experiences, so it has a fair chance. No memories of the island, no skills.
// It joins the colony of the biome it's placed in.
export function addDodo(x, z) {
  const c = colonyAt(x, z), kin = membersOf(c), pool = kin.length ? kin : sim.colony;
  const g = randomGenes(), model = pool[(Math.random() * pool.length) | 0];
  g.hue = (c.hue + rand(-0.04, 0.04) + 1) % 1;
  if (model) { g.brain = model.L.net.nH; g.net = model.L.net.clone().mutate(0.1, 0.05); }
  const p = freeNear(x, z);
  const d = createDodo(g, p.x, p.z, sim.stats.maxGen, null, model ? heritageOf(model) : [], [], c.id);
  d.origin = 'added';
  d.species = speciesForNew(d);
  learn(d, 'Arrived on the island');
  note(`${d.name} joined the ${c.name}`);
  sim.stats.added = (sim.stats.added || 0) + 1;
  return d;
}

// Per colony: with fewer than two members (and eggs) left, a newcomer arrives
// in its biome with that colony's hall-of-fame brain and experiences.
export function newcomers() {
  for (const c of sim.colonies) {
    while (membersOf(c).length + sim.eggs.filter(e => e.colony === c.id).length < 2) {
      // Traits (including heat, cold and poison resistance) come from the colony's hall of fame, so a colony
      // that has adapted to its biome doesn't lose that when it dies back; with no history they're random.
      const g = c.best.traits ? fromTraits(c.best.traits) : randomGenes(); g.hue = (c.hue + rand(-0.04, 0.04) + 1) % 1;
      if (c.best.net) { g.brain = c.best.net.nH; g.net = c.best.net.clone().mutate(0.1, 0.05); }
      const o = biomeCentre(c.biome), p = freeNear(o.x + rand(-6, 6), o.z + rand(-6, 6));
      const d = createDodo(g, p.x, p.z, sim.stats.maxGen, null, c.best.heritage || [], [], c.id);
      d.origin = 'newcomer';
      d.species = speciesForNew(d);
      learn(d, 'Washed ashore on a strange island');
      sim.stats.newcomers++;
    }
  }
}
