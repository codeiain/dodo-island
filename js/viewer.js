// Viewer mode: when the page is served by the island server (server/server.mjs, e.g. on a Raspberry Pi), the
// simulation runs there, not here. This page builds the same island from the same seed, then mirrors what the
// server streams: where every dodo is and what it's doing (10 times a second), their details, the land, the
// colonies and the news (once a second), and the mind of the dodo you're looking at (twice a second). Taps and
// buttons are sent to the server as commands.
import { sim, events, BALANCE } from './state.js';
import { things, bushes, cells, plantBush, resetPlanted } from './world.js';
import { items, addItem, takeItem, shelters, startShelter, showShelter, fires, lightFire } from './crafts.js';
import { weather } from './weather.js';
import { buildModel, removeModel } from './dodo-model.js';
import { eggMesh } from './colony.js';
import { newMemory } from './memory.js';
import { scene, mesh } from './scene.js';
import { THREE } from './util.js';

export const viewing = () => !!globalThis.__viewer;
let client = null;
export const server = { speed: 'max', actual: 0, lastSaved: null, connected: false };

// Send a command to the server (see command() in server.mjs).
export function cmd(c) {
  return fetch('api/cmd', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...c, client }) }).then(r => r.json()).catch(() => ({ ok: false }));
}
export const select = d => { sim.selected = d; if (d) cmd({ cmd: 'select', id: d.id }); };

const ANIMS = ['idle', 'walk', 'run', 'peck', 'eat', 'sleep', 'huddle', 'fight', 'hop', 'court'];
const byId = new Map(); // dodo id -> shadow dodo

// A dodo as the viewer knows it: what the panels and the 3D model need. Its mind is filled in when selected.
function shadow(info) {
  const mem = newMemory(); mem.skills = new Map();
  return { ...info, x: 0, z: 0, dir: 0, anim: 'idle', animT: Math.random() * 4, mem, L: { decisions: 0, avgReward: 0, avgLoss: 0, lastOpts: [] }, model: buildModel(info.genes) };
}

function onFrame(m) {
  sim.time = m.t; server.speed = m.speed; server.actual = m.actual;
  for (const [b, k] of Object.entries(m.w)) if (weather.byBiome[b]) weather.byBiome[b].kind = k;
  for (const [id, x, z, dir, anim] of m.d) { const d = byId.get(id); if (d) { d.x = x; d.z = z; d.dir = dir; d.anim = ANIMS[anim] || 'idle'; } }
  drawFruit(m.fruit);
}

let fruitMeshes = [];
function drawFruit(list) {
  while (fruitMeshes.length > list.length) scene.remove(fruitMeshes.pop());
  while (fruitMeshes.length < list.length) { const f = mesh(new THREE.SphereGeometry(0.22, 8, 6), 0xe2562f); f.position.y = 0.22; scene.add(f); fruitMeshes.push(f); }
  list.forEach(([x, z], i) => fruitMeshes[i].position.set(x, 0.22, z));
}

function onState(m) {
  // Dodos: new ones get a body, gone ones are removed, the rest updated.
  const seen = new Set();
  for (const info of m.dodos) {
    seen.add(info.id);
    let d = byId.get(info.id);
    if (!d) { d = shadow(info); byId.set(info.id, d); }
    const { genes, ...rest } = info;
    Object.assign(d, rest);
  }
  for (const [id, d] of byId) if (!seen.has(id)) { removeModel(d.model); byId.delete(id); }
  sim.colony = [...byId.values()];
  if (sim.selected && !byId.has(sim.selected.id)) sim.selected = null;
  sim.selected = sim.selected && byId.get(sim.selected.id);

  Object.assign(sim, { stats: m.stats, founders: m.founders, species: m.species });
  sim.colonies = m.colonies.map(c => ({ ...c, best: { ...c.best } }));
  events.length = 0; events.push(...m.events);
  Object.assign(BALANCE, m.balance);
  server.lastSaved = m.lastSaved;
  if (m.history) sim.history = m.history;
  if (m.historyTail) { const last = sim.history.length ? sim.history[sim.history.length - 1].t : -1; sim.history.push(...m.historyTail.filter(p => p.t > last)); }

  // Eggs (few, so simply redrawn when they change).
  const ekey = m.eggs.map(e => e.x.toFixed(1) + e.z.toFixed(1)).join();
  if (ekey !== eggKey) { for (const e of sim.eggs) scene.remove(e.mesh); sim.eggs = m.eggs.map(e => ({ ...e, ...eggMesh(e.x, e.z) })); eggKey = ekey; }

  // Fires, by id.
  const want = new Map(m.fires.map(f => [f.id, f]));
  for (const f of fires.slice()) if (!want.has(f.id)) { scene.remove(f.group); fires.splice(fires.indexOf(f), 1); }
  for (const f of m.fires) { const have = fires.find(x => x.id === f.id); if (have) have.fuel = f.fuel; else lightFire(f.x, f.z, f.fuel).id = f.id; }

  // Berries on every bush.
  m.berries.forEach((n, i) => { if (bushes[i]) bushes[i].berries = n; });
  for (const t of bushes) if (t.berryMeshes && t.shown !== t.berries) { t.shown = t.berries; t.berryMeshes.forEach((b, i) => b.visible = i < t.berries); }

  if (m.planted) { // planted bushes, in the server's order (so their ids match)
    resetPlanted();
    for (const p of m.planted.sort((a, b) => a.id - b.id)) {
      const t = plantBush(p.x, p.z, p.poison);
      Object.assign(t, { plantedAt: p.plantedAt, grownAt: p.grownAt, planter: p.planter, colony: p.colony });
      t.group.scale.setScalar(t.grownAt ? 0.3 + 0.7 * Math.min(1, (sim.time - p.plantedAt) / Math.max(1, p.grownAt - p.plantedAt)) : 1);
    }
  }
  if (m.items) syncItems(m.items);
  if (m.shelters) syncShelters(m.shelters);
}
let eggKey = '';

function syncItems(list) {
  const want = new Map(list.map(it => [it.id, it]));
  for (const it of items.slice()) { const w = want.get(it.id); if (!w || w.name !== it.name || w.x !== it.x || w.z !== it.z) takeItem(it); }
  const have = new Set(items.map(it => it.id));
  for (const it of list) if (!have.has(it.id)) addItem({ ...it, parts: [it.kind] }, it.x, it.z);
}

function syncShelters(list) {
  const want = new Map(list.map(s => [s.id, s]));
  for (const s of shelters.slice()) if (!want.has(s.id)) { scene.remove(s.group); shelters.splice(shelters.indexOf(s), 1); }
  for (const o of list) {
    let s = shelters.find(x => x.id === o.id);
    if (!s) { s = startShelter(o.x, o.z); s.id = o.id; }
    const changed = s.parts.length !== o.parts.length || s.joints !== o.joints || Math.round(s.health * 10) !== Math.round(o.health * 10);
    Object.assign(s, { parts: o.parts, joints: o.joints, health: o.health, colony: o.colony, occupants: new Set(o.occupants) });
    if (changed) showShelter(s);
  }
}

// The selected dodo's mind: what it knows (as landmark ids and map cells) and how it's deciding.
function onMind(m) {
  const d = byId.get(m.id); if (!d) return;
  const mem = d.mem;
  mem.known = new Map(m.known.filter(([id]) => things[id]).map(([id, fruitful, visits]) => [id, { t: things[id], fruitful, visits }]));
  mem.seen = new Set(m.seen.filter(i => cells[i]).map(i => cells[i].k));
  Object.assign(mem, { naps: m.naps, trust: m.trust, huts: new Set(m.huts), poisonous: new Set(m.poisonous), partValue: m.partValue, log: m.log, cracked: m.cracked });
  mem.skills = new Map(m.skills.map(k => [k, [1]]));
  d.heard = m.heard;
  Object.assign(d.L, m.L);
}

// Connect, and reconnect if the server restarts.
export function startViewer() {
  sim.viewer = true;
  const connect = () => {
    const es = new EventSource('api/stream' + (sim.selected ? '?sel=' + sim.selected.id : ''));
    es.onopen = () => { server.connected = true; };
    es.onerror = () => { server.connected = false; };
    es.onmessage = e => {
      const m = JSON.parse(e.data);
      if (m.type === 'hello') { client = m.client; if (sim.selected) cmd({ cmd: 'select', id: sim.selected.id }); }
      else if (m.type === 'frame') onFrame(m);
      else if (m.type === 'state') onState(m);
      else if (m.type === 'mind') onMind(m);
    };
  };
  connect();
}
