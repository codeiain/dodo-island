// The island: terrain, landmarks the dodo can perceive, berry regrowth and walkability.
import { THREE, rand, spot, dist } from './util.js';
import { scene, mesh } from './scene.js';

export const R = 26; // island radius
export const MAX_BERRIES = 2; // per bush: food is scarce, so dodos compete for it

// Sea and island
export const sea = mesh(new THREE.CircleGeometry(220, 64), 0x2a9bc0, false);
sea.rotation.x = -Math.PI / 2; sea.position.y = -0.35;
scene.add(sea);
const sand = mesh(new THREE.CylinderGeometry(R + 2.6, R + 3.8, 1, 64), 0xe8cf86, false);
sand.position.y = -0.62; scene.add(sand);
export const ground = mesh(new THREE.CylinderGeometry(R, R + 0.6, 0.6, 64, 1), 0x5fae45, false);
ground.position.y = -0.3; scene.add(ground);

// ---- Landmarks ----
// Each thing: { id, kind, name, x, z, r } plus berry fields for bushes.
export const things = [];
const counts = {};
const label = { palm: 'Palm', bush: 'Bush', rock: 'Rock', pond: 'Pond' };
function addThing(kind, x, z, r, extra = {}) {
  counts[kind] = (counts[kind] || 0) + 1;
  const t = { id: things.length, kind, x, z, r, name: label[kind] + ' ' + counts[kind], ...extra };
  things.push(t); return t;
}
function freeSpot(minR, maxR, r) {
  for (let i = 0; i < 200; i++) {
    const [x, z] = spot(minR, maxR);
    if (dist(x, z, 0, 0) < 3) continue;
    if (things.every(t => dist(x, z, t.x, t.z) > t.r + r + 1.4)) return [x, z];
  }
  return spot(minR, maxR);
}

// Ponds
for (const [x, z, r] of [[-3, 9, 2.4], [12, -10, 3]]) {
  const pond = mesh(new THREE.CircleGeometry(r - 0.2, 28), 0x58c4e0, false);
  pond.rotation.x = -Math.PI / 2; pond.position.set(x, 0.02, z); scene.add(pond);
  addThing('pond', x, z, r);
}

// Palm trees
function palm(x, z) {
  const g = new THREE.Group();
  const lean = rand(-0.25, 0.25);
  for (let i = 0; i < 6; i++) {
    const s = mesh(new THREE.CylinderGeometry(0.22 - i * 0.015, 0.28 - i * 0.015, 0.7, 7), i % 2 ? 0x9a6b3e : 0x8a5d34);
    s.position.set(lean * i * 0.6, 0.35 + i * 0.65, 0); g.add(s);
  }
  const top = new THREE.Vector3(lean * 3.6, 4.2, 0);
  for (let i = 0; i < 7; i++) {
    const leaf = mesh(new THREE.ConeGeometry(0.35, 3, 4), 0x3f9a3a);
    leaf.geometry.translate(0, 1.5, 0);
    leaf.position.copy(top);
    leaf.rotation.set(0, (i / 7) * Math.PI * 2, 0);
    leaf.rotateX(Math.PI / 2 - 0.35);
    leaf.scale.set(1, 1, 0.35);
    g.add(leaf);
  }
  for (let i = 0; i < 3; i++) {
    const nut = mesh(new THREE.SphereGeometry(0.22, 6, 5), 0x6b4423);
    nut.position.set(top.x + Math.cos(i * 2) * 0.3, top.y - 0.2, Math.sin(i * 2) * 0.3); g.add(nut);
  }
  g.position.set(x, 0, z); g.rotation.y = rand(0, Math.PI * 2);
  scene.add(g); addThing('palm', x, z, 0.9);
}
for (let i = 0; i < 14; i++) palm(...freeSpot(5, R - 2, 1.5));

// Bushes: a third of them grow berries, which regrow slowly, so food is scarce
// once the colony grows and the dodos compete for it.
for (let i = 0; i < 30; i++) {
  const [x, z] = freeSpot(3.5, R - 1.8, 1);
  const b = new THREE.Group();
  for (let j = 0; j < 3; j++) {
    const s = mesh(new THREE.IcosahedronGeometry(rand(0.5, 0.85), 0), [0x4fa04a, 0x5cb04e, 0x449040][j]);
    s.position.set(rand(-0.4, 0.4), 0.4, rand(-0.4, 0.4)); b.add(s);
  }
  const fruitful = i % 3 === 0;
  const berryMeshes = [];
  if (fruitful) for (let j = 0; j < MAX_BERRIES; j++) {
    const a = j * 2.1 + rand(0, 0.5);
    const berry = mesh(new THREE.SphereGeometry(0.16, 6, 5), 0xd2234a);
    berry.position.set(Math.cos(a) * 0.62, 0.75 + j * 0.12, Math.sin(a) * 0.62); b.add(berry); berryMeshes.push(berry);
  }
  b.position.set(x, 0, z); scene.add(b);
  addThing('bush', x, z, 1, { fruitful, berries: fruitful ? 1 + (i % 2) : 0, rate: rand(28, 50), timer: 0, berryMeshes });
}
for (let i = 0; i < 18; i++) {
  const [x, z] = freeSpot(4, R - 1.5, 0.8);
  const r = mesh(new THREE.DodecahedronGeometry(rand(0.4, 0.9), 0), 0x9aa3a6);
  r.position.set(x, 0.1, z); r.rotation.set(rand(0, 3), rand(0, 3), 0); r.scale.y = 0.7;
  scene.add(r); addThing('rock', x, z, 0.9);
}
const flowerCols = [0xffffff, 0xffd34e, 0xff7aa8, 0xe2562f];
for (let i = 0; i < 130; i++) {
  const [x, z] = spot(2, R - 0.8);
  const f = mesh(new THREE.SphereGeometry(0.12, 5, 4), flowerCols[i % 4], false);
  f.position.set(x, 0.12, z); scene.add(f);
}

// ---- Exploration grid (cells the dodo can mark as seen) ----
export const CELL = 2;
export const cells = [];
for (let x = -R; x <= R; x += CELL) for (let z = -R; z <= R; z += CELL)
  if (Math.hypot(x, z) < R - 0.8) cells.push({ x, z, k: x + ',' + z });

// ---- Walkability ----
export function blocked(x, z) {
  if (Math.hypot(x, z) > R - 1) return true;
  return things.some(o => dist(x, z, o.x, o.z) < o.r + 0.45);
}
export function freeNear(x, z) {
  if (!blocked(x, z)) return { x, z };
  for (let r = 0.5; r < 6; r += 0.5) for (let a = 0; a < 6.28; a += 0.5) {
    const nx = x + Math.cos(a) * r, nz = z + Math.sin(a) * r;
    if (!blocked(nx, nz)) return { x: nx, z: nz };
  }
  return { x: 0, z: 0 };
}

// ---- World simulation: berries regrow ----
// `regrow` speeds up or slows down regrowth (weather).
export function updateWorld(dt, regrow = 1) {
  for (const t of things) if (t.fruitful && t.berries < MAX_BERRIES) {
    t.timer += dt * regrow;
    if (t.timer > t.rate) { t.berries++; t.timer = 0; }
  }
  for (const t of things) if (t.berryMeshes) t.berryMeshes.forEach((m, i) => m.visible = i < t.berries);
}
