// Saving and restoring the whole island, so a reload (or restarting the browser) carries on where it was.
//
// The save goes in the browser's IndexedDB (it can hold the dodos' brains and memories; localStorage is
// too small). It is written automatically every minute, when you switch to another tab or close the page,
// and right after "New colony". On start-up the last save is restored if there is one.
//
// What's saved: the clock, every dodo (genes, brain, memories, skills, needs, what it holds), eggs, the
// colonies' halls of fame, huts, fires, items on the ground, planted bushes, berries on every bush, the
// weather, stats, the evolution chart and the news. The island's layout isn't saved: it is rebuilt from
// its seed (see SEED in world.js), which gives the same island.
//
// Not saved, to keep saves small: each dodo keeps only its 20 latest experiences for replay (its trained
// brain holds what it has learned), what it was doing at that moment (it decides again), and fruit you dropped.
import { sim, events, BALANCE } from './state.js';
import { MLP } from './nn.js';
import { N_FEATURES, newLearner, TYPES } from './learner.js';
import { TRAITS } from './genes.js';
import { things, bushes, plantBush, resetPlanted, SEED } from './world.js';
import { weather } from './weather.js';
import { items, addItem, makeItem, shelters, startShelter, showShelter, fires, lightFire, clearCrafts, craftIds } from './crafts.js';
import { buildModel, removeModel } from './dodo-model.js';
import { newMemory } from './memory.js';
import { dodoIds, eggMesh } from './colony.js';
import { scene } from './scene.js';

const DB = 'dodo-island', STORE = 'saves', KEY = 'auto', KEEP_EXPERIENCES = 20, KEEP_HERITAGE = 60;
export { version as saveVersion };
// A save fits the island and genome it was made with. Brains are different: when a newer version of the game
// gives dodos more to sense (inputs are only ever added at the end), saved brains and experiences are upgraded.
const wild = () => things.filter(t => !t.planted).length;
const version = () => `v2|${Object.keys(TRAITS).join(',')}|${SEED}|${wild()}`;
// Reads either format: v1 was `v1|inputs|traits|seed|wild`, v2 keeps the input count apart.
function fits(s) {
  const p = s.version.split('|');
  const v = p[0] === 'v1' ? { inputs: +p[1], rest: p.slice(2).join('|') } : { inputs: s.inputs, rest: p.slice(1).join('|') };
  return v.rest === version().split('|').slice(1).join('|') && v.inputs <= N_FEATURES ? v.inputs : 0;
}

// ---- Upgrading older saves: more brain inputs ----
// Inputs start with one per option type (TYPES), then everything else. Newer versions add option types at the
// end of TYPES (so those inputs slot in after the old types) and other inputs at the very end. Saved brains get
// the new inputs with zero weights, so they choose exactly as before and then learn to use them; saved
// experiences get zeros for the inputs they didn't have. (Saves from before this was recorded had 22 types.)
let oldTypes = TYPES.length;
const remap = x => {
  if (x.length >= N_FEATURES) return x;
  const y = new Float32Array(N_FEATURES), add = TYPES.length - oldTypes;
  for (let i = 0; i < x.length; i++) y[i < oldTypes ? i : i + add] = x[i];
  return y;
};
function widen(o) {
  if (!o || o.nIn >= N_FEATURES) return o;
  const w1 = new Float32Array(N_FEATURES * o.nH);
  for (let j = 0; j < o.nH; j++) w1.set(remap(o.w1.subarray(j * o.nIn, (j + 1) * o.nIn)), j * N_FEATURES);
  return { ...o, nIn: N_FEATURES, w1 };
}
function migrate(s) {
  oldTypes = s.types || 22;
  const pad = remap;
  const seen = new Set(); // experiences are shared between dodos (lessons, watching, heritage): upgrade each once
  const exp = e => { if (!e || seen.has(e)) return; seen.add(e); e.x = pad(e.x); e.next = e.next.map(pad); e.qNet = undefined; };
  for (const d of s.dodos) {
    d.genes.net = widen(d.genes.net);
    d.L.buffer.forEach(exp);
    for (const list of d.mem.skills.values()) list.forEach(exp);
    if (!d.stash) d.stash = [];
    if (!d.genes.parts) d.genes.parts = []; // saved before body parts existed
  }
  for (const e of s.eggs) if (!e.genes.parts) e.genes.parts = [];
  for (const c of s.sim.colonies) { c.best.net = widen(c.best.net); (c.best.heritage || []).forEach(exp); }
  for (const e of s.eggs) { e.genes.net = widen(e.genes.net); e.heritage.forEach(exp); }
}

// ---- IndexedDB ----
const available = () => typeof indexedDB !== 'undefined';
function db() {
  return new Promise((ok, fail) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => ok(r.result); r.onerror = () => fail(r.error);
  });
}
async function put(value) {
  const d = await db();
  await new Promise((ok, fail) => { const tx = d.transaction(STORE, 'readwrite'); tx.objectStore(STORE).put(value, KEY); tx.oncomplete = ok; tx.onerror = () => fail(tx.error); });
  d.close();
}
async function get() {
  const d = await db();
  const v = await new Promise((ok, fail) => { const r = d.transaction(STORE).objectStore(STORE).get(KEY); r.onsuccess = () => ok(r.result); r.onerror = () => fail(r.error); });
  d.close(); return v;
}
export async function clearSave() {
  if (!available()) return;
  const d = await db();
  await new Promise((ok, fail) => { const tx = d.transaction(STORE, 'readwrite'); tx.objectStore(STORE).delete(KEY); tx.oncomplete = ok; tx.onerror = () => fail(tx.error); });
  d.close(); lastSaved = null;
}

// ---- Snapshot ----
// (Copies: a network's numbers may be in shared memory on the server, which can't go into a save as it is.)
const netData = n => n && { nIn: n.nIn, nH: n.nH, w1: n.w1.slice(), b1: n.b1.slice(), w2: n.w2.slice(), b2: n.b2 };
function netFrom(o) {
  if (!o) return null;
  const m = new MLP(o.nIn, o.nH);
  m.w1.set(o.w1); m.b1.set(o.b1); m.w2.set(o.w2); m.b2 = o.b2;
  return m;
}
const genesData = g => ({ ...g, net: netData(g.net) });
const itemData = it => it && { id: it.id, kind: it.kind, props: { ...it.props }, parts: it.parts, made: it.made, dur: it.dur, name: it.name, poison: it.poison, x: it.x, z: it.z };
const SKIP = new Set(['model', 'act', 'L', 'mem', 'genes', 'carry', 'heard', 'phase', 'pt', 'anim']);

function dodoData(d) {
  const o = {};
  for (const [k, v] of Object.entries(d)) if (!SKIP.has(k)) o[k] = v;
  const m = d.mem, mem = {};
  for (const [k, v] of Object.entries(m)) if (k !== 'known' && k !== 'avoid') mem[k] = v;
  mem.known = [...m.known].map(([id, e]) => [id, { ...e, t: undefined }]);
  o.mem = mem;
  o.genes = genesData(d.genes);
  o.carry = itemData(d.carry);
  const L = d.L;
  o.L = { buffer: L.buffer.slice(-KEEP_EXPERIENCES), decisions: L.decisions, avgReward: L.avgReward, avgLoss: L.avgLoss };
  return o;
}

export function snapshot() {
  return {
    version: version(), inputs: N_FEATURES, types: TYPES.length, savedAt: Date.now(),
    // The island's life pace and colony cap (set from the page's controls) go with it.
    settings: { lifePace: BALANCE.lifePace, maxPerColony: BALANCE.maxPerColony },
    sim: { time: sim.time, species: sim.species, speciesAt: sim.speciesAt, stats: sim.stats, history: sim.history, founders: sim.founders, careAt: sim.careAt, selected: sim.selected && sim.selected.id,
      colonies: sim.colonies.map(c => ({ ...c, best: { ...c.best, net: netData(c.best.net), heritage: (c.best.heritage || []).slice(-KEEP_HERITAGE) } })) },
    dodos: sim.colony.map(dodoData),
    eggs: sim.eggs.map(e => ({ ...e, mesh: undefined, shell: undefined, genes: genesData(e.genes), heritage: e.heritage.slice(-KEEP_HERITAGE) })),
    events: events.slice(),
    weather: JSON.parse(JSON.stringify(weather.byBiome)),
    ids: { dodo: dodoIds.get(), craft: craftIds.get() },
    bushes: bushes.filter(t => !t.planted).map(t => [t.id, t.berries, t.timer]),
    planted: things.filter(t => t.planted).map(t => ({ id: t.id, x: t.x, z: t.z, poison: t.poison, plantedAt: t.plantedAt, grownAt: t.grownAt, rate: t.rate, berries: t.berries, timer: t.timer, planter: t.planter, colony: t.colony, eaten: t.eaten })),
    items: items.map(itemData),
    shelters: shelters.map(s => ({ id: s.id, x: s.x, z: s.z, parts: s.parts, joints: s.joints, health: s.health, idle: s.idle, builders: [...s.builders], colony: s.colony })),
    fires: fires.map(f => ({ id: f.id, x: f.x, z: f.z, fuel: f.fuel })),
  };
}

// One save at a time; a save asked for while one is being written runs straight after it (so a quick second
// change isn't lost).
let saving = null, again = false;
export async function save() {
  if (!available()) return false;
  if (saving) { again = true; return saving; }
  saving = (async () => {
    try { do { again = false; await put(snapshot()); lastSaved = { day: sim.time, at: Date.now() }; } while (again); return true; }
    catch (e) { console.warn('Saving failed', e); return false; }
    finally { saving = null; }
  })();
  return saving;
}
export let lastSaved = null;

// ---- Restore ----
// Returns true if a save was restored; false if there is none or it doesn't fit this version of the game.
export async function restore() {
  if (!available()) return false;
  let s;
  try { s = await get(); } catch (e) { console.warn('Reading the save failed', e); return false; }
  if (!s) return false;
  return restoreSnapshot(s);
}
// Put the island back as a snapshot (from snapshot()) describes it: from the browser's storage, or from a save
// file on the server. Returns false if it doesn't fit this version of the game.
export function restoreSnapshot(s) {
  const inputs = fits(s);
  if (!inputs) { console.warn('The saved island is from an older version of the game; starting a new one.'); restoreNote = 'Your save was from an older version of the game, so a new island started.'; return false; }
  if (inputs < N_FEATURES) { migrate(s); upgradeNote = `Upgraded your saved dodos' brains: they can now sense ${N_FEATURES - inputs} new thing${N_FEATURES - inputs > 1 ? 's' : ''}.`; }

  // Clear the stage.
  for (const d of sim.colony) removeModel(d.model);
  for (const e of sim.eggs) scene.remove(e.mesh);
  clearCrafts(); resetPlanted();

  // The world: planted bushes (their ids can shift, so memories are mapped to the new ones), then berries.
  const idMap = new Map();
  for (const p of s.planted.sort((a, b) => a.id - b.id)) {
    const t = plantBush(p.x, p.z, p.poison);
    Object.assign(t, { plantedAt: p.plantedAt, grownAt: p.grownAt, rate: p.rate, berries: p.berries, timer: p.timer, planter: p.planter, colony: p.colony, eaten: p.eaten });
    if (!t.grownAt) t.group.scale.setScalar(1);
    idMap.set(p.id, t.id);
  }
  for (const [id, berries, timer] of s.bushes) { const t = things[id]; if (t) { t.berries = berries; t.timer = timer; } }
  const thing = id => things[idMap.has(id) ? idMap.get(id) : id];
  Object.assign(weather.byBiome, s.weather);

  // Items, huts, fires.
  for (const it of s.items) addItem({ ...it }, it.x, it.z);
  for (const o of s.shelters) {
    const sh = startShelter(o.x, o.z);
    Object.assign(sh, { id: o.id, parts: o.parts || oldHutParts(o), joints: o.joints || 0, health: o.health, idle: o.idle, builders: new Set(o.builders), colony: o.colony });
    showShelter(sh);
  }
  for (const o of s.fires) lightFire(o.x, o.z, o.fuel).id = o.id;

  // The colonies and their dodos.
  if (s.settings) Object.assign(BALANCE, s.settings);
  Object.assign(sim, { time: s.sim.time, species: s.sim.species, speciesAt: s.sim.speciesAt, stats: s.sim.stats, history: s.sim.history, founders: s.sim.founders, careAt: s.sim.careAt, eggs: [], colony: [],
    colonies: s.sim.colonies.map(c => ({ ...c, best: { ...c.best, net: netFrom(c.best.net) } })) });
  for (const o of s.dodos) {
    const genes = { ...o.genes, net: netFrom(o.genes.net) };
    const mem = Object.assign(newMemory(), o.mem, { avoid: new Map(), known: new Map() });
    for (const [id, e] of o.mem.known) { const t = thing(id); if (t) mem.known.set(t.id, { ...e, t }); }
    mem.poisonous = new Set([...o.mem.poisonous].map(id => idMap.get(id) ?? id));
    const L = Object.assign(newLearner(genes.net, o.L.buffer), { decisions: o.L.decisions, avgReward: o.L.avgReward, avgLoss: o.L.avgLoss });
    const d = { ...o, genes, mem, L, carry: o.carry ? { ...o.carry } : null, act: null, phase: 'go', pt: 0, anim: 'idle', heard: null, thought: 'Where was I? Oh yes.', model: buildModel(genes) };
    sim.colony.push(d);
  }
  for (const e of s.eggs) sim.eggs.push({ ...e, ...eggMesh(e.x, e.z), genes: { ...e.genes, net: netFrom(e.genes.net) } });
  sim.selected = sim.colony.find(d => d.id === s.sim.selected) || sim.colony[0] || null;
  events.length = 0; events.push(...s.events);
  dodoIds.set(s.ids.dodo); craftIds.set(s.ids.craft);
  lastSaved = { day: sim.time, at: s.savedAt };
  return true;
}
export let restoreNote = null, upgradeNote = null;

// Saves from before shelters were open-ended stored a recipe tier and a stock of sticks, leaves and fibre.
// Turn that into parts: what such a hut was built from (tier 1: 2 sticks and a leaf; each tier t above it
// took t+2 sticks, t+1 leaves and t-1 fibre), plus its stock. It is then judged like any other design.
function oldHutParts(o) {
  const n = { stick: o.stock ? o.stock.stick : 0, leaf: o.stock ? o.stock.leaf : 0, fiber: o.stock ? o.stock.fiber : 0 };
  for (let t = 1; t <= (o.tier || 0); t++) { n.stick += t === 1 ? 2 : t + 2; n.leaf += t === 1 ? 1 : t + 1; n.fiber += t === 1 ? 0 : t - 1; }
  const parts = [];
  for (const k of ['stick', 'leaf', 'fiber']) for (let i = 0; i < n[k]; i++) { const it = makeItem(k); parts.push({ kind: k, props: it.props, made: false, name: it.name }); }
  return parts;
}

// ---- Autosave ----
export function startAutosave() {
  if (!available()) return;
  setInterval(save, 60000);
  // Switching tabs, minimising or closing the page: save now (the browser may not wait for anything later).
  addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') save(); });
  addEventListener('pagehide', () => save());
}
