// Things dodos can handle with their beaks, and what they can make.
//
// Items lie on the ground: sticks and leaves drop under palms and bushes,
// stones sit near rocks, and coconuts fall from palms. A dodo carries one item
// in its beak at a time.
//   - Coconuts are food, but almost impossible to open without a stone to crack them.
//   - Sticks and leaves build shelters: 3 sticks and 2 leaves make a hut that
//     protects like a palm. Huts slowly fall apart (faster in storms) unless
//     repaired with more material. They belong to the whole colony and outlast
//     their builders, so later generations inherit them.
// Whether any of this gets used is up to each dodo's network and the colony's
// evolution: success depends on the beak-skill gene and on practice.
import { THREE, rand, dist } from './util.js';
import { scene, mesh } from './scene.js';
import { R, things, freeNear } from './world.js';

export const NEED = { stick: 3, leaf: 2 };
// Scarce on purpose: not every dodo can have a stone or build a hut.
const CAP = { stick: 8, leaf: 6, coconut: 8 };
const STONES = 8;
export const SHELTER_RADIUS = 2.2;

export const items = [];    // { id, kind, x, z, mesh }
export const shelters = []; // { id, x, z, stick, leaf, done, health, group, ... }
let nextId = 1;

// ---- Item meshes ----
const looks = {
  stick: () => { const m = mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.9, 5), 0x7a4f2a); m.rotation.z = Math.PI / 2; m.position.y = 0.05; return m; },
  leaf: () => { const m = mesh(new THREE.ConeGeometry(0.22, 0.6, 4), 0x4f9a3a, false); m.rotation.z = Math.PI / 2; m.scale.y = 0.25; m.position.y = 0.04; return m; },
  stone: () => { const m = mesh(new THREE.DodecahedronGeometry(0.16, 0), 0x8d969a); m.position.y = 0.1; return m; },
  coconut: () => { const m = mesh(new THREE.SphereGeometry(0.22, 7, 6), 0x6b4423); m.position.y = 0.2; return m; },
};
export function itemMesh(kind) { return looks[kind](); }

export function addItem(kind, x, z) {
  const g = new THREE.Group(); g.add(looks[kind]());
  g.position.set(x, 0, z); g.rotation.y = rand(0, 6.28);
  scene.add(g);
  const it = { id: nextId++, kind, x, z, mesh: g };
  items.push(it); return it;
}
export function takeItem(it) {
  scene.remove(it.mesh);
  const i = items.indexOf(it); if (i >= 0) items.splice(i, 1);
}
export const onGround = it => items.includes(it);
const count = kind => items.reduce((n, it) => n + (it.kind === kind), 0);
const near = (t, min, max) => { const a = rand(0, 6.28), r = rand(min, max); return freeNear(t.x + Math.cos(a) * r, t.z + Math.sin(a) * r); };

// ---- Shelters ----
function shelterMesh() {
  const group = new THREE.Group(), sticks = [];
  for (let i = 0; i < NEED.stick; i++) { // poles leaning together into a teepee
    const a = i / NEED.stick * Math.PI * 2;
    const s = mesh(new THREE.CylinderGeometry(0.05, 0.07, 2.6, 5), 0x7a4f2a);
    s.position.set(Math.cos(a) * 0.55, 1.1, Math.sin(a) * 0.55);
    s.lookAt(0, 3.2, 0); s.rotateX(Math.PI / 2);
    s.visible = false; group.add(s); sticks.push(s);
  }
  const roof = mesh(new THREE.ConeGeometry(1.35, 1.6, 7, 1, true), 0x4f9a3a);
  roof.material.side = THREE.DoubleSide; roof.position.y = 1.5; roof.visible = false;
  group.add(roof);
  scene.add(group);
  return { group, sticks, roof };
}

export function startShelter(x, z) {
  const s = { id: nextId++, x, z, stick: 0, leaf: 0, done: false, health: 1, builders: new Set(), ...shelterMesh() };
  s.group.position.set(x, 0, z);
  shelters.push(s); return s;
}

// Add one stick or leaf. Returns 'built' when this completes the hut.
export function addMaterial(s, kind) {
  s.abandon = 0;
  if (s.done) { s.health = Math.min(1, s.health + 0.3); return 'repaired'; }
  s[kind] = Math.min(NEED[kind], s[kind] + 1);
  showShelter(s);
  if (s.stick >= NEED.stick && s.leaf >= NEED.leaf) { s.done = true; s.health = 1; showShelter(s); return 'built'; }
  return 'added';
}
export const needs = (s, kind) => s.done ? s.health < 0.8 : s[kind] < NEED[kind];
export const progress = s => s.done ? 1 : (s.stick + s.leaf) / (NEED.stick + NEED.leaf);

function showShelter(s) {
  s.sticks.forEach((m, i) => m.visible = i < s.stick);
  s.roof.visible = s.leaf > 0;
  const roofFill = s.done ? s.health : s.leaf / NEED.leaf;
  s.roof.scale.set(1, Math.max(0.15, roofFill), 1);
  s.roof.position.y = 2.3 - 0.8 * Math.max(0.15, roofFill);
}

// Is (x, z) inside a finished hut?
export const inShelter = (x, z) => shelters.some(s => s.done && dist(s.x, s.z, x, z) < SHELTER_RADIUS);

// ---- Simulation ----
let spawnT = 0;
// `storm` speeds up decay and knocks coconuts down. Returns colony news, if any.
export function updateCrafts(dt, storm) {
  const news = [];
  spawnT += dt;
  if (spawnT > 2) { // every 2 s, maybe drop new materials: about a stick every 40 s, a leaf every 50 s
    spawnT = 0;
    const palms = things.filter(t => t.kind === 'palm'), bushes = things.filter(t => t.kind === 'bush');
    const pick = a => a[(Math.random() * a.length) | 0];
    if (count('stick') < CAP.stick && Math.random() < 0.05) { const p = near(pick(Math.random() < 0.5 ? palms : bushes), 1.4, 3); addItem('stick', p.x, p.z); }
    if (count('leaf') < CAP.leaf && Math.random() < 0.04) { const p = near(pick(Math.random() < 0.5 ? palms : bushes), 1.4, 3); addItem('leaf', p.x, p.z); }
    if (count('coconut') < CAP.coconut && Math.random() < (storm ? 0.5 : 0.12)) { const p = near(pick(palms), 1.2, 2.4); addItem('coconut', p.x, p.z); }
  }
  for (const s of shelters.slice()) {
    if (s.done) {
      s.health -= dt / 900 * (storm ? 3 : 1); // ~15 minutes, 5 in storms
      showShelter(s);
      if (s.health <= 0) {
        scene.remove(s.group); shelters.splice(shelters.indexOf(s), 1);
        news.push('A hut fell apart');
      }
    } else if ((s.abandon = (s.abandon || 0) + dt) > 1800) { // half-built and ignored for 30 minutes
      scene.remove(s.group); shelters.splice(shelters.indexOf(s), 1);
    }
  }
  return news;
}

// 8 stones lie near rocks from the start; they're never used up, only carried around.
export function resetCrafts() {
  for (const it of items.slice()) takeItem(it);
  for (const s of shelters) scene.remove(s.group);
  shelters.length = 0;
  const rocks = things.filter(t => t.kind === 'rock');
  for (let i = 0; i < STONES; i++) { const p = near(rocks[(i * 7) % rocks.length], 1.3, 2.5); addItem('stone', p.x, p.z); }
  for (let i = 0; i < 6; i++) { const p = freeNear(...[rand(-R + 3, R - 3), rand(-R + 3, R - 3)]); addItem(i % 2 ? 'stick' : 'leaf', p.x, p.z); }
}
