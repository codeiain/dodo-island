// The island: biomes, terrain, landmarks the dodos can perceive, berry regrowth and walkability.
import { THREE, rand, dist, seeded } from './util.js';
import { scene, mesh } from './scene.js';
import { BALANCE, sim } from './state.js';

// The island is laid out from a seed kept in the browser, so it comes back the same after a reload (saved
// dodos remember where bushes and ponds are). Everything random below, until the layout is done, uses it.
const store = globalThis.localStorage;
export const SEED = (store && +store.getItem('dodo-island-seed')) || (1 + Math.floor(Math.random() * 2 ** 30));
if (store) store.setItem('dodo-island-seed', SEED);
const realRandom = Math.random;
Math.random = seeded(SEED);

// Island radius. It was 60; at 100 the colonies start about 70–100 m apart (they were 40–57), so they meet
// far less often. Landmarks are scaled up by DENSITY so each biome is just as rich as before, only bigger.
export const R = 100;
const DENSITY = 2.75; // (100/60)² ≈ 2.8: the area grew this much
const n = k => Math.round(k * DENSITY);
export const MAX_BERRIES = 3; // per bush: still worth competing for, but enough to live on

// ---- Biomes ----
// Grassland in the middle, four biomes around it. Each has its own climate,
// added on top of the island-wide weather (see effects() in weather.js):
//   heat   0..1  hot all the time: moving and sun are tiring, thirst is worse
//   cold   0..1  saps warmth all the time
//   damp   0..1  slowly soaks dodos who aren't under cover
//   thirst       how fast water runs out
//   regrow       how fast berries come back
//   shade        trees soften sun and wind, but it's harder to see far
//   poison       share of the fruiting bushes whose berries are poisonous (see poisoned() in behaviour.js)
export const BIOMES = {
  grass:   { label: 'Grassland', ground: 0x5fae45, heat: 0,   cold: 0,   damp: 0,   thirst: 1,   regrow: 1,   shade: 0,
    trees: 8, tree: 'palm', bushes: 22, fruitful: 0.6, poison: 0.12, rocks: 8, ponds: 2, flowers: 60 },
  forest:  { label: 'Forest',    ground: 0x3c7f37, heat: 0,   cold: 0,   damp: 0.1, thirst: 0.9, regrow: 1.1, shade: 1,
    trees: 24, tree: 'pine', bushes: 20, fruitful: 0.6, poison: 0.25, rocks: 6, ponds: 1, flowers: 20 },
  desert:  { label: 'Desert',    ground: 0xd9c07c, heat: 0.6, cold: 0,   damp: 0,   thirst: 1.8, regrow: 0.7, shade: 0,
    trees: 3, tree: 'palm', bushes: 12, fruitful: 0.65, poison: 0.15, bush: 'cactus', rocks: 18, ponds: 1, flowers: 0 },
  tundra:  { label: 'Tundra',    ground: 0xe6edf0, heat: 0,   cold: 0.4, damp: 0,   thirst: 0.8, regrow: 0.6, shade: 0,
    trees: 10, tree: 'snowpine', bushes: 12, fruitful: 0.6, poison: 0.1, rocks: 12, ponds: 2, flowers: 0 },
  wetland: { label: 'Wetland',   ground: 0x6c9a55, heat: 0,   cold: 0,   damp: 0.5, thirst: 0.6, regrow: 1.2, shade: 0,
    trees: 6, tree: 'palm', bushes: 24, fruitful: 0.6, poison: 0.2, rocks: 4, ponds: 7, flowers: 40 },
};
export const BIOME_KEYS = Object.keys(BIOMES);
const RING = ['forest', 'desert', 'tundra', 'wetland'];
const INNER = 33; // radius of the central grassland
function biomeExact(x, z) {
  const r = Math.hypot(x, z), a = Math.atan2(z, x);
  if (r < INNER + 5 * Math.sin(a * 3)) return 'grass';
  const wobble = 0.22 * Math.sin(r * 0.078) + 0.1 * Math.sin(a * 5);
  return RING[Math.floor(((a + wobble + Math.PI * 2) % (Math.PI * 2)) / (Math.PI / 2)) % 4];
}
// The biome at a point, from a half-metre grid worked out once (the exact formula does trigonometry, and this is
// asked constantly: it was a tenth of all the simulation's work). Off the grid (the sea), the exact formula.
const GRID_RES = 0.5, GN = Math.ceil(2 * R / GRID_RES) + 1, biomeGrid = new Uint8Array(GN * GN);
for (let iz = 0; iz < GN; iz++) for (let ix = 0; ix < GN; ix++) biomeGrid[iz * GN + ix] = BIOME_KEYS.indexOf(biomeExact(ix * GRID_RES - R, iz * GRID_RES - R));
export function biomeAt(x, z) {
  const ix = Math.round((x + R) / GRID_RES), iz = Math.round((z + R) / GRID_RES);
  return ix >= 0 && iz >= 0 && ix < GN && iz < GN ? BIOME_KEYS[biomeGrid[iz * GN + ix]] : biomeExact(x, z);
}
// The heart of each biome, where its colony starts.
export const biomeCentre = b => {
  if (b === 'grass') return { x: 0, z: 0 };
  const a = (RING.indexOf(b) + 0.5) * Math.PI / 2;
  return { x: Math.cos(a) * 70, z: Math.sin(a) * 70 };
};

// ---- Sea, sand and ground (coloured by biome) ----
export const sea = mesh(new THREE.CircleGeometry(400, 64), 0x2a9bc0, false);
sea.rotation.x = -Math.PI / 2; sea.position.y = -0.35;
scene.add(sea);
const sand = mesh(new THREE.CylinderGeometry(R + 3, R + 4.5, 1, 96), 0xe8cf86, false);
sand.position.y = -0.62; scene.add(sand);
const base = mesh(new THREE.CylinderGeometry(R, R + 0.6, 0.6, 96, 1), 0x5fae45, false);
base.position.y = -0.3; scene.add(base);
const groundGeo = new THREE.RingGeometry(0.01, R, 160, 72);
{
  const pos = groundGeo.attributes.position, col = [], c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = -pos.getY(i); // the ring is rotated flat below, so its y becomes -z
    c.setHex(BIOMES[biomeAt(x, z)].ground).offsetHSL(0, 0, (Math.random() - 0.5) * 0.04);
    col.push(c.r, c.g, c.b);
  }
  groundGeo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
}
export const ground = new THREE.Mesh(groundGeo, new THREE.MeshLambertMaterial({ vertexColors: true }));
ground.rotation.x = -Math.PI / 2; ground.position.y = 0.002; ground.receiveShadow = true;
scene.add(ground);

// ---- Landmarks ----
// Each thing: { id, kind, name, x, z, r, biome } plus berry fields for bushes.
// Trees of every look count as kind 'palm' (shade, shelter, branches).
export const things = [];
const counts = {};
const label = { palm: 'Palm', pine: 'Pine', snowpine: 'Pine', bush: 'Bush', cactus: 'Cactus', rock: 'Rock', pond: 'Pond' };
function addThing(kind, x, z, r, extra = {}, look = kind) {
  counts[look] = (counts[look] || 0) + 1;
  const t = { id: things.length, kind, x, z, r, biome: biomeAt(x, z), name: label[look] + ' ' + counts[look], ...extra };
  things.push(t); return t;
}
// A free spot inside a biome.
function freeSpot(biome, r) {
  for (let i = 0; i < 400; i++) {
    const a = rand(0, Math.PI * 2), d = Math.sqrt(Math.random()) * (R - 2.5);
    const x = Math.cos(a) * d, z = Math.sin(a) * d;
    if (biomeAt(x, z) !== biome) continue;
    if (Math.hypot(x - biomeCentre(biome).x, z - biomeCentre(biome).z) < 3) continue;
    if (things.every(t => dist(x, z, t.x, t.z) > t.r + r + 1.4)) return [x, z];
  }
  return null;
}

function tree(x, z, look) {
  const g = new THREE.Group();
  if (look === 'palm') {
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
  } else { // a pine, snow-tipped in the tundra
    const trunk = mesh(new THREE.CylinderGeometry(0.2, 0.28, 1.4, 6), 0x6b4a2a); trunk.position.y = 0.7; g.add(trunk);
    const h = rand(0.9, 1.25);
    for (let i = 0; i < 3; i++) {
      const c = mesh(new THREE.ConeGeometry(1.5 - i * 0.4, 1.6, 7), look === 'snowpine' && i === 2 ? 0xeef4f6 : 0x2f6b34);
      c.position.y = 1.6 + i * 0.9; g.add(c);
    }
    g.scale.setScalar(h);
  }
  g.position.set(x, 0, z); g.rotation.y = rand(0, Math.PI * 2);
  scene.add(g);
  addThing('palm', x, z, 0.9, {}, look);
}

function bush(x, z, fruitful, look, poison = 0) {
  const b = new THREE.Group();
  if (look === 'cactus') {
    const body = mesh(new THREE.CylinderGeometry(0.3, 0.35, 1.6, 7), 0x5b8f4a); body.position.y = 0.8; b.add(body);
    for (const s of [-1, 1]) { const arm = mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.7, 6), 0x5b8f4a); arm.position.set(s * 0.42, 1.0, 0); b.add(arm); }
  } else {
    for (let j = 0; j < 3; j++) {
      const s = mesh(new THREE.IcosahedronGeometry(rand(0.5, 0.85), 0), [0x4fa04a, 0x5cb04e, 0x449040][j]);
      s.position.set(rand(-0.4, 0.4), 0.4, rand(-0.4, 0.4)); b.add(s);
    }
  }
  const berryMeshes = [];
  if (fruitful) for (let j = 0; j < MAX_BERRIES; j++) {
    const a = j * 2.1 + rand(0, 0.5);
    const berry = mesh(new THREE.SphereGeometry(0.16, 6, 5), poison ? 0x7a2fc0 : look === 'cactus' ? 0xe0457b : 0xd2234a); // poisonous berries are purple
    berry.position.set(Math.cos(a) * (look === 'cactus' ? 0.35 : 0.62), (look === 'cactus' ? 1.5 : 0.75) + j * 0.12, Math.sin(a) * (look === 'cactus' ? 0.35 : 0.62));
    b.add(berry); berryMeshes.push(berry);
  }
  b.position.set(x, 0, z); scene.add(b);
  return addThing('bush', x, z, 1, { fruitful, poison, berries: fruitful ? 1 + ((Math.random() * 3) | 0) : 0, rate: rand(22, 40), timer: 0, berryMeshes, group: b }, look);
}

const pondColor = { tundra: 0xb8dcea, desert: 0x5fc8d8 };
for (const b of BIOME_KEYS) {
  const B = BIOMES[b];
  for (let i = 0; i < n(B.ponds); i++) {
    const r = b === 'wetland' ? rand(1.6, 2.8) : rand(2.2, 3);
    const p = freeSpot(b, r + 1); if (!p) continue;
    const m = mesh(new THREE.CircleGeometry(r - 0.2, 28), pondColor[b] || 0x58c4e0, false);
    m.rotation.x = -Math.PI / 2; m.position.set(p[0], 0.02, p[1]); scene.add(m);
    addThing('pond', p[0], p[1], r);
  }
  for (let i = 0; i < n(B.trees); i++) { const p = freeSpot(b, 1.5); if (p) tree(p[0], p[1], B.tree); }
  for (let i = 0; i < n(B.bushes); i++) {
    const p = freeSpot(b, 1); if (!p) continue;
    const fruitful = Math.random() < B.fruitful;
    bush(p[0], p[1], fruitful, B.bush || 'bush', fruitful && Math.random() < B.poison ? rand(0.5, 1) : 0);
  }
  for (let i = 0; i < n(B.rocks); i++) {
    const p = freeSpot(b, 0.8); if (!p) continue;
    const r = mesh(new THREE.DodecahedronGeometry(rand(0.4, 0.9), 0), b === 'desert' ? 0xb89a72 : 0x9aa3a6);
    r.position.set(p[0], 0.1, p[1]); r.rotation.set(rand(0, 3), rand(0, 3), 0); r.scale.y = 0.7;
    scene.add(r); addThing('rock', p[0], p[1], 0.9);
  }
}
const flowerCols = [0xffffff, 0xffd34e, 0xff7aa8, 0xe2562f];
for (const b of BIOME_KEYS) for (let i = 0; i < n(BIOMES[b].flowers); i++) {
  const p = freeSpot(b, 0.1); if (!p) continue;
  const f = mesh(new THREE.SphereGeometry(0.12, 5, 4), flowerCols[i % 4], false);
  f.position.set(p[0], 0.12, p[1]); scene.add(f);
}
Math.random = realRandom; // the layout is done: back to ordinary randomness

// ---- Spatial index: landmarks bucketed by 6 m squares, so lookups stay local ----
const B = 6, buckets = new Map();
const bkey = (ix, iz) => ix * 1000 + iz;
function index(t) {
  const k = bkey(Math.floor(t.x / B), Math.floor(t.z / B));
  if (!buckets.has(k)) buckets.set(k, []);
  buckets.get(k).push(t);
}
for (const t of things) index(t);

// ---- Farming: bushes the dodos plant ----
// A seed (dropped when berries are eaten, see forage() in behaviour.js) planted in open ground grows into a
// fruiting bush in about 4 minutes (3 by water). It's the same kind as the bush the seed came from, poison
// included. Planted bushes regrow a little faster than wild ones (they're in good, open ground).
export const MAX_PLANTED = 120, GROW_TIME = 240;
let nPlanted = 0;
export const planted = () => nPlanted;
// Open ground: on the island, and clear of every landmark by 1.5 m.
export function canPlant(x, z) {
  if (Math.hypot(x, z) > R - 3 || planted() >= MAX_PLANTED) return false;
  return thingsNear(x, z, 4).every(t => dist(x, z, t.x, t.z) > t.r + 2.5);
}
export function plantBush(x, z, poison = 0) {
  const look = biomeAt(x, z) === 'desert' ? 'cactus' : 'bush';
  const t = bush(x, z, true, look, poison);
  Object.assign(t, { planted: true, berries: 0, plantedAt: sim.time, grownAt: sim.time + GROW_TIME / (nearPond(x, z) ? 1.33 : 1), rate: rand(18, 32), name: 'Planted ' + t.name });
  t.group.scale.setScalar(0.3);
  index(t); nPlanted++; growing.push(t); bushes.push(t);
  return t;
}
// Starting over: planted bushes go (wild ones stay).
export function resetPlanted() {
  for (const t of things) if (t.planted) scene.remove(t.group);
  const wild = things.filter(t => !t.planted);
  things.length = 0; things.push(...wild);
  buckets.clear(); for (const t of things) index(t);
  nPlanted = 0; growing.length = 0; bushes.length = 0; bushes.push(...things.filter(t => t.berryMeshes));
}
// Short lists so the per-step loops don't walk every landmark on the (now much bigger) island.
export const ponds = things.filter(t => t.kind === 'pond');
export const bushes = things.filter(t => t.berryMeshes);
const growing = [];
const nearPond = (x, z) => ponds.some(t => dist(t.x, t.z, x, z) < t.r + 4);
// Landmarks within `r` of (x, z) (roughly: callers check exact distances).
export function thingsNear(x, z, r) {
  const out = [], x0 = Math.floor((x - r - 3) / B), x1 = Math.floor((x + r + 3) / B), z0 = Math.floor((z - r - 3) / B), z1 = Math.floor((z + r + 3) / B);
  for (let ix = x0; ix <= x1; ix++) for (let iz = z0; iz <= z1; iz++) { const a = buckets.get(bkey(ix, iz)); if (a) out.push(...a); }
  return out;
}

// ---- Exploration grid (cells a dodo can mark as seen) ----
export const CELL = 3;
export const cells = [];
export const cellGrid = new Map(); // bkey(ix, iz) -> cell
for (let x = -R; x <= R; x += CELL) for (let z = -R; z <= R; z += CELL)
  if (Math.hypot(x, z) < R - 0.8) { const c = { x, z, k: x + ',' + z, biome: biomeAt(x, z) /* stored once: it never changes */ }; cells.push(c); cellGrid.set(bkey(Math.round(x / CELL), Math.round(z / CELL)), c); }
// The exploration cell at (x, z), if on the island.
export const cellAt = (x, z) => cellGrid.get(bkey(Math.round(x / CELL), Math.round(z / CELL)));
// The cells on the square ring `r` cells out from (x, z) (ring 0 is the cell itself), for searching outwards.
export function ringCells(x, z, r) {
  const cx = Math.round(x / CELL), cz = Math.round(z / CELL), out = [];
  const add = (ix, iz) => { const c = cellGrid.get(bkey(ix, iz)); if (c) out.push(c); };
  if (r === 0) { add(cx, cz); return out; }
  for (let i = -r; i <= r; i++) { add(cx + i, cz - r); add(cx + i, cz + r); }
  for (let i = -r + 1; i <= r - 1; i++) { add(cx - r, cz + i); add(cx + r, cz + i); }
  return out;
}
export const MAX_RING = Math.ceil(2 * R / CELL);
// Cells within `r` of (x, z).
export function cellsNear(x, z, r) {
  const out = [];
  for (let ix = Math.floor((x - r) / CELL); ix <= Math.ceil((x + r) / CELL); ix++)
    for (let iz = Math.floor((z - r) / CELL); iz <= Math.ceil((z + r) / CELL); iz++) {
      const c = cellGrid.get(bkey(ix, iz));
      if (c && dist(c.x, c.z, x, z) < r) out.push(c);
    }
  return out;
}

// ---- Walkability ----
export function blocked(x, z) {
  if (Math.hypot(x, z) > R - 1) return true;
  for (let ix = Math.floor(x / B) - 1; ix <= Math.floor(x / B) + 1; ix++) for (let iz = Math.floor(z / B) - 1; iz <= Math.floor(z / B) + 1; iz++) {
    const list = buckets.get(bkey(ix, iz));
    if (list) for (const o of list) if (dist(x, z, o.x, o.z) < o.r + 0.45) return true;
  }
  return false;
}
export function freeNear(x, z) {
  if (!blocked(x, z)) return { x, z };
  for (let r = 0.5; r < 8; r += 0.5) for (let a = 0; a < 6.28; a += 0.5) {
    const nx = x + Math.cos(a) * r, nz = z + Math.sin(a) * r;
    if (!blocked(nx, nz)) return { x: nx, z: nz };
  }
  return { x: 0, z: 0 };
}

// ---- World simulation: berries regrow (by biome; `regrow(biome)` is that biome's weather's effect) ----
// Returns planted bushes that just grew up (their first crop is ready).
export function updateWorld(dt, regrow = () => 1) {
  const ripe = [];
  for (let i = growing.length - 1; i >= 0; i--) {
    const t = growing[i];
    if (!t.grownAt) { growing.splice(i, 1); continue; } // already grown (a restored save)
    if (sim.time < t.grownAt) { t.group.scale.setScalar(0.3 + 0.7 * (sim.time - t.plantedAt) / (t.grownAt - t.plantedAt)); continue; }
    t.group.scale.setScalar(1); t.grownAt = 0; t.berries = 1; ripe.push(t); growing.splice(i, 1);
  }
  for (const t of bushes) {
    if (t.fruitful && t.berries < MAX_BERRIES && !t.grownAt) {
      t.timer += dt * regrow(t.biome) * BIOMES[t.biome].regrow * BALANCE.regrow;
      if (t.timer > t.rate) { t.berries++; t.timer = 0; }
    }
    if (t.shown !== t.berries) { t.shown = t.berries; t.berryMeshes.forEach((m, i) => m.visible = i < t.berries); }
  }
  return ripe;
}
