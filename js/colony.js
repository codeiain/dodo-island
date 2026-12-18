// The colony: creating dodos, eggs and hatching, deaths, and newcomers.
import { THREE, rand, spot } from './util.js';
import { scene, mesh } from './scene.js';
import { freeNear } from './world.js';
import { sim, START_DODOS, MATURE, HATCH_TIME } from './state.js';
import { randomGenes, breed, TRAITS } from './genes.js';
import { buildModel, removeModel } from './dodo-model.js';
import { newMemory, learn } from './memory.js';
import { newLearner, heritageOf, HERITAGE } from './learner.js';
import { note } from './state.js';
import { resetCrafts } from './crafts.js';

const NAMES = ['Pip', 'Moss', 'Fig', 'Bramble', 'Clover', 'Pebble', 'Tansy', 'Wren', 'Juniper', 'Sorrel', 'Basil', 'Nutmeg',
  'Thistle', 'Hazel', 'Rowan', 'Poppy', 'Quill', 'Sage', 'Tumble', 'Dill', 'Acorn', 'Briar', 'Cobble', 'Fennel'];
let nextId = 1, named = 0;
const nextName = () => NAMES[named % NAMES.length] + (named++ >= NAMES.length ? ' ' + Math.ceil(named / NAMES.length) : '');

export const age = d => sim.time - d.born;
// Parent, child or sibling.
export const kin = (a, b) => a.parentIds.includes(b.id) || b.parentIds.includes(a.id) || a.parentIds.some(id => b.parentIds.includes(id));
export const grown = d => Math.min(1, age(d) / MATURE);

export function createDodo(genes, x, z, gen = 1, parents = null, heritage = [], parentIds = []) {
  const d = {
    id: nextId++, name: nextName(), gen, parents, genes, born: sim.time, lifespan: rand(540, 780), children: 0,
    x, z, dir: rand(0, 6.28), side: 1,
    food: 70, energy: 80,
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
  return age(d) >= MATURE && d.food > 45 && d.energy > 35 && sim.time >= d.mateReadyAt
    && !(d.act && d.act.type === 'sleep' && d.phase === 'do');
}

export function removeDodo(d) {
  removeModel(d.model);
  sim.colony = sim.colony.filter(o => o !== d);
  // Hall of fame: remember the brain and experiences of the most successful
  // dodo so far (chicks count most, then days lived), for newcomers to inherit.
  const fitness = d.children * 2 + (sim.time - d.born) / 120;
  if (fitness > (sim.bestFitness || 0)) { sim.bestFitness = fitness; sim.lastBrain = d.L.net; sim.lastHeritage = heritageOf(d); sim.bestName = d.name; }
  if (sim.selected === d) sim.selected = sim.colony[0] || null;
}

// ---- Eggs ----
export function layEgg(a, b) {
  const genes = breed(a.genes, b.genes, a.L.net, b.L.net);
  const p = freeNear((a.x + b.x) / 2 + rand(-1, 1), (a.z + b.z) / 2 + rand(-1, 1));
  const g = new THREE.Group();
  const nest = mesh(new THREE.TorusGeometry(0.42, 0.12, 6, 14), 0x9a6b3e);
  nest.rotation.x = Math.PI / 2; nest.position.y = 0.08; g.add(nest);
  const shell = mesh(new THREE.SphereGeometry(0.28, 10, 8), 0xf6f0e0);
  shell.scale.y = 1.3; shell.position.y = 0.34; g.add(shell);
  g.position.set(p.x, 0, p.z); scene.add(g);
  sim.eggs.push({ x: p.x, z: p.z, mesh: g, shell, hatchAt: sim.time + HATCH_TIME, genes, gen: Math.max(a.gen, b.gen) + 1, parents: [a.name, b.name], parentIds: [a.id, b.id],
    heritage: [...heritageOf(a, HERITAGE / 2), ...heritageOf(b, HERITAGE / 2)] });
  a.children++; b.children++;
}

export function updateEggs() {
  for (const e of sim.eggs.slice()) {
    const left = e.hatchAt - sim.time;
    e.shell.rotation.z = left < 5 ? Math.sin(sim.time * 12) * 0.25 : 0;
    if (left > 0) continue;
    scene.remove(e.mesh);
    sim.eggs = sim.eggs.filter(x => x !== e);
    const d = createDodo(e.genes, e.x, e.z, e.gen, e.parents, e.heritage, e.parentIds);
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

export function foundColony() {
  for (const d of sim.colony.slice()) removeModel(d.model);
  for (const e of sim.eggs) scene.remove(e.mesh);
  Object.assign(sim, { colony: [], eggs: [], selected: null, history: [], lastBrain: null, lastHeritage: [], bestFitness: 0, bestName: null,
    stats: { born: 0, starved: 0, old: 0, maxGen: 1, newcomers: 0, cracked: 0, stoneCracks: 0, huts: 0, fights: 0, maxTier: 0, bestTool: null, froze: 0, fires: 0, taught: 0, lessons: 0, taughtSkills: [] } });
  resetCrafts();
  for (let i = 0; i < START_DODOS; i++) {
    const p = freeNear(...spot(1, 5));
    createDodo(randomGenes(), p.x, p.z);
  }
  sim.founders = averageTraits(sim.colony);
}

// With fewer than two dodos left nobody can breed, so a newcomer washes ashore.
// Its traits are random, but its brain and experiences are copied (brain with
// mutations) from the most successful dodo so far, so the colony's best learning isn't lost.
// You add a dodo near (x, z). It has random traits, and a brain copied (with
// mutations) from a random member of the colony, with some of that dodo's
// experiences, so it has a fair chance. No memories of the island, no skills.
export function addDodo(x, z) {
  const g = randomGenes(), model = sim.colony[(Math.random() * sim.colony.length) | 0];
  if (model) { g.brain = model.L.net.nH; g.net = model.L.net.clone().mutate(0.1, 0.05); }
  const p = freeNear(x, z);
  const d = createDodo(g, p.x, p.z, sim.stats.maxGen, null, model ? heritageOf(model) : []);
  d.origin = 'added';
  learn(d, 'Arrived on the island');
  note(`${d.name} joined the colony`);
  sim.stats.added = (sim.stats.added || 0) + 1;
  return d;
}

export function newcomers() {
  while (sim.colony.length + sim.eggs.length < 2) {
    const g = randomGenes();
    if (sim.lastBrain) { g.brain = sim.lastBrain.nH; g.net = sim.lastBrain.clone().mutate(0.1, 0.05); }
    const p = freeNear(...spot(2, 8));
    const d = createDodo(g, p.x, p.z, sim.stats.maxGen, null, sim.lastHeritage || []);
    d.origin = 'newcomer';
    learn(d, 'Washed ashore on a strange island');
    sim.stats.newcomers++;
  }
}
