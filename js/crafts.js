// Materials, open-ended tools and tiered shelters.
//
// Every item is a bundle of five properties, each 0..1:
//   hard, sharp, long, heavy, bind
// There are no recipes. A dodo holding one item can combine it with another on
// the ground, and general rules decide what happens:
//   strike  two hard things: the one being hit gets sharper (knapping); it can shatter
//   bind    something that binds (fibre) joins another part: a composite that keeps
//           the best of both, can bind again while it still holds enough binding
//   twist   two light, binding things: stronger, longer cord
//   (anything else does nothing)
// What an item is good for also comes only from its properties (see POWER), and
// names like "crude axe" are labels worked out from the numbers afterwards.
//
// Fire: striking two very hard things together (stone on stone) in dry weather
// can throw sparks; if tinder (a leaf, fibre or stick) lies close by, it catches.
// Lightning in storms and dry heatwaves sometimes start fires by themselves.
// A fire warms and dries everyone near it, burns through its fuel, and is put
// out faster by rain. Dodos can feed it sticks, leaves or fibre.
//
// Shelters have unlimited tiers. A tier-1 hut is sticks and leaves. Each tier
// above needs more materials (including fibre) and a tool whose chopping power
// meets a bar that keeps rising (0.20, 0.36, 0.49, 0.59, …). Better huts protect
// more, restore more sleep and last longer. Huts belong to the whole colony.
import { THREE, rand, dist } from './util.js';
import { scene, mesh } from './scene.js';
import { R, things, freeNear, biomeAt } from './world.js';

export const PROPS = ['hard', 'sharp', 'long', 'heavy', 'bind'];
const RAW = {
  stick:   { hard: 0.3,  sharp: 0.05, long: 0.8, heavy: 0.2,  bind: 0.1 },
  leaf:    { hard: 0,    sharp: 0,    long: 0.3, heavy: 0,    bind: 0.3 },
  stone:   { hard: 0.9,  sharp: 0.1,  long: 0.1, heavy: 0.8,  bind: 0 },
  shell:   { hard: 0.6,  sharp: 0.35, long: 0.2, heavy: 0.2,  bind: 0 },
  fiber:   { hard: 0,    sharp: 0,    long: 0.6, heavy: 0,    bind: 0.9 },
  coconut: { hard: 0.5,  sharp: 0,    long: 0.2, heavy: 0.6,  bind: 0 },
};
export const MATERIALS = ['stick', 'leaf', 'fiber']; // what huts are built from (unworked)

// What an item is good for, from its properties alone.
export const POWER = {
  crack: p => p.hard * (0.4 + p.heavy * 0.6),                        // coconuts
  chop: p => p.sharp * (0.3 + p.heavy * 0.4 + p.long * 0.3),         // branches, hut timber
  cut: p => p.sharp * (0.5 + p.long * 0.2),                          // fibre from bushes
  fight: p => (p.sharp * 0.6 + p.heavy * 0.4) * (0.5 + p.long * 0.5), // a weapon
};
export const powers = it => Object.fromEntries(Object.entries(POWER).map(([k, f]) => [k, it ? f(it.props) : 0]));
export const bestPower = it => Math.max(...Object.values(powers(it)));
// Is `it` better than both inputs at something (any use)? Returns how much.
const gain = (it, x, y) => Math.max(...Object.keys(POWER).map(k => POWER[k](it.props) - Math.max(POWER[k](x.props), POWER[k](y.props))));

let nextId = 1;
export function makeItem(kind, props = RAW[kind], parts = [kind]) {
  const it = { id: nextId++, kind, props: { ...props }, parts, made: false, dur: kind === 'leaf' || kind === 'fiber' ? 0.6 : 1 };
  it.name = nameFor(it);
  return it;
}
export const isMaterial = (it, kind) => it && !it.made && it.kind === kind && MATERIALS.includes(kind);

// A label from the numbers.
function nameFor(it) {
  if (!it.made) return it.kind === 'fiber' ? 'fibre' : it.kind;
  // The noun comes from its shape; the grade from how well it does that job.
  const p = it.props, pw = powers(it);
  let noun, use;
  if (it.kind === 'fiber') { noun = 'cord'; use = p.bind; }
  else if (p.long > 0.5 && p.sharp > 0.35 && p.heavy > 0.5) { noun = 'axe'; use = pw.chop; }
  else if (p.long > 0.5 && p.sharp > 0.35) { noun = 'spear'; use = pw.fight; }
  else if (p.long > 0.5 && p.heavy > 0.6) { noun = 'club'; use = pw.fight; }
  else if (p.long > 0.5) { noun = p.bind > 0.4 ? 'bound stick' : 'stick bundle'; use = p.bind; }
  else if (p.sharp > 0.35) { noun = pw.chop > pw.cut ? 'hand axe' : 'blade'; use = Math.max(pw.chop, pw.cut); }
  else if (pw.crack > 0.5) { noun = 'hammerstone'; use = pw.crack; }
  else { noun = 'lump'; use = 0; }
  const grade = use < 0.25 ? 'crude ' : use < 0.5 ? '' : use < 0.75 ? 'fine ' : 'masterwork ';
  return grade + noun;
}

// ---- Item meshes: built from the properties, so a better tool looks it ----
const brown = 0x7a4f2a, grey = 0x8d969a;
export function itemMesh(it) {
  const g = new THREE.Group(), p = it.props;
  if (it.kind === 'leaf') { const m = mesh(new THREE.ConeGeometry(0.22, 0.6, 4), 0x4f9a3a, false); m.rotation.z = Math.PI / 2; m.scale.y = 0.25; m.position.y = 0.04; g.add(m); return g; }
  if (it.kind === 'fiber') { const m = mesh(new THREE.TorusGeometry(0.14, 0.03 + (it.made ? 0.02 : 0), 4, 10), 0xb8a26a, false); m.rotation.x = Math.PI / 2; m.position.y = 0.04; g.add(m); return g; }
  if (it.kind === 'coconut') { const m = mesh(new THREE.SphereGeometry(0.22, 7, 6), 0x6b4423); m.position.y = 0.2; g.add(m); return g; }
  if (it.kind === 'shell' && !it.made) { const m = mesh(new THREE.SphereGeometry(0.2, 7, 4, 0, 6.3, 0, 1.6), 0x8a5a33); m.material.side = THREE.DoubleSide; m.rotation.x = Math.PI; m.position.y = 0.12; g.add(m); return g; }
  // Sticks, stones and anything made: a shaft if it's long, a head if it's hard and heavy.
  const shaft = p.long > 0.5 ? 0.5 + p.long * 0.6 : 0;
  if (shaft) { const s = mesh(new THREE.CylinderGeometry(0.04, 0.05, shaft, 5), brown); s.rotation.z = Math.PI / 2; s.position.y = 0.06; g.add(s); }
  if (p.heavy > 0.35 || !shaft) {
    const size = 0.08 + p.heavy * 0.12;
    const geo = p.sharp > 0.45 ? new THREE.TetrahedronGeometry(size * 1.3, 0) : new THREE.DodecahedronGeometry(size, 0);
    const h = mesh(geo, p.hard > 0.7 ? grey : it.kind === 'shell' ? 0x8a5a33 : brown);
    h.position.set(shaft ? shaft / 2 : 0, 0.1, 0);
    if (p.sharp > 0.45) h.scale.set(1.4, 0.6, 0.6);
    g.add(h);
  }
  if (it.made && p.bind > 0.2 && shaft) { const w = mesh(new THREE.TorusGeometry(0.06, 0.02, 4, 8), 0xb8a26a, false); w.rotation.y = Math.PI / 2; w.position.set(shaft / 2 - 0.12, 0.06, 0); g.add(w); }
  return g;
}

// ---- Items on the ground ----
export const items = []; // item objects with x, z and a mesh
export function addItem(kindOrItem, x, z) {
  const it = typeof kindOrItem === 'string' ? makeItem(kindOrItem) : kindOrItem;
  it.x = x; it.z = z;
  it.mesh = itemMesh(it); it.mesh.position.set(x, 0, z); it.mesh.rotation.y = rand(0, 6.28);
  scene.add(it.mesh);
  items.push(it); return it;
}
export function takeItem(it) {
  scene.remove(it.mesh); it.mesh = null;
  const i = items.indexOf(it); if (i >= 0) items.splice(i, 1);
  return it;
}
function refresh(it) { // re-draw an item on the ground after it changed
  if (!it.mesh) return;
  const { x, z } = it, rot = it.mesh.rotation.y;
  scene.remove(it.mesh); it.mesh = itemMesh(it); it.mesh.position.set(x, 0, z); it.mesh.rotation.y = rot; scene.add(it.mesh);
}
export const onGround = it => items.includes(it);
const count = kind => items.reduce((n, it) => n + (it.kind === kind && !it.made), 0);
const near = (t, min, max) => { const a = rand(0, 6.28), r = rand(min, max); return freeNear(t.x + Math.cos(a) * r, t.z + Math.sin(a) * r); };
export const scatter = (t, kind, n = 1) => { for (let i = 0; i < n; i++) { const p = near(t, 1.3, 2.6); addItem(kind, p.x, p.z); } };

// Wear an item down; returns true if it broke.
export function wear(it, amount) { it.dur -= amount; return it.dur <= 0; }

// ---- Combining ----
// `held` is in the beak, `target` on the ground. Returns what happened:
// { result } a new item for the beak (both inputs used up), or { changed } the
// target was reworked, or { broke }, or { failed } / { nothing }; plus `better`
// when the outcome beats both inputs (the tinkering drive rewards that).
export function combine(held, target, skill, dry = true) {
  const a = held.props, b = target.props, before = { props: { ...b } }, heldCopy = { props: { ...a } };
  if (target.kind === 'coconut') return { nothing: true };
  const ok = Math.random() < 0.25 + 0.65 * skill;
  // Bind: exactly one of the two holds things together.
  if ((a.bind >= 0.6) !== (b.bind >= 0.6)) {
    if (!ok) return { failed: 'The binding slipped.' };
    const p = {};
    for (const k of ['hard', 'sharp', 'long']) p[k] = Math.max(a[k], b[k]);
    p.heavy = Math.min(1, Math.max(a.heavy, b.heavy) + Math.min(a.heavy, b.heavy) * 0.3);
    p.bind = Math.max(a.bind, b.bind) * 0.75;
    const it = makeItem('tool', p, [...held.parts, ...target.parts]);
    it.made = true; it.dur = 1 + p.bind; it.name = nameFor(it);
    takeItem(target);
    return { result: it, better: gain(it, heldCopy, before) > 0.02 };
  }
  // Twist: two light, binding things make cord.
  if (a.bind >= 0.4 && b.bind >= 0.4 && a.heavy < 0.3 && b.heavy < 0.3) {
    if (!ok) return { failed: 'It came apart.' };
    const p = { hard: 0, sharp: 0, heavy: 0, bind: Math.min(1, Math.max(a.bind, b.bind) + 0.1), long: Math.min(1, Math.max(a.long, b.long) + Math.min(a.long, b.long) * 0.4) };
    const it = makeItem('fiber', p, [...held.parts, ...target.parts]);
    it.made = true; it.dur = 1; it.name = nameFor(it);
    takeItem(target);
    return { result: it, better: false };
  }
  // Strike: knap the target with the held item.
  if (a.hard >= 0.5 && b.hard >= 0.5) {
    if (!ok) return { failed: 'Missed.' };
    // Very hard on very hard throws sparks; dry tinder close by can catch.
    if (a.hard >= 0.8 && b.hard >= 0.8 && dry && Math.random() < 0.3) {
      const tinder = items.find(t => !t.made && ['leaf', 'fiber', 'stick'].includes(t.kind) && dist(t.x, t.z, target.x, target.z) < 1.5);
      if (tinder) { takeItem(tinder); const f = lightFire(tinder.x, tinder.z, FUEL[tinder.kind]); return { fire: f, better: true }; }
    }
    if (Math.random() < 0.12) { takeItem(target); return { broke: true }; }
    b.sharp = Math.min(1, b.sharp + a.hard * a.heavy * rand(0.15, 0.35) * (1 - b.sharp));
    b.heavy = Math.max(0.1, b.heavy * 0.96);
    target.made = true; target.name = nameFor(target); refresh(target);
    return { changed: true, better: gain(target, heldCopy, before) > 0.02 };
  }
  return { nothing: true };
}

// ---- Shelters ----
// A site starts at tier 0 (being built) and becomes a tier-1 hut. To go up a
// tier it needs a stock of materials and then a dodo working it with a tool.
export const needFor = t => t <= 1 ? { stick: 2, leaf: 1, fiber: 0 } : { stick: t + 2, leaf: t + 1, fiber: t - 1 };
export const toolNeed = t => t <= 1 ? 0 : 1 - 0.8 ** (t - 1); // chopping power needed to reach tier t
export const radius = s => 2.2 + 0.3 * Math.max(0, s.tier - 1);
export const shelters = [];

function shelterMesh() {
  const group = new THREE.Group(), poles = [];
  for (let i = 0; i < 3; i++) { // poles leaning together into a teepee
    const a = i / 3 * Math.PI * 2;
    const s = mesh(new THREE.CylinderGeometry(0.05, 0.07, 2.6, 5), brown);
    s.position.set(Math.cos(a) * 0.55, 1.1, Math.sin(a) * 0.55);
    s.lookAt(0, 3.2, 0); s.rotateX(Math.PI / 2);
    s.visible = false; group.add(s); poles.push(s);
  }
  const roof = mesh(new THREE.ConeGeometry(1.35, 1.6, 7, 1, true), 0x4f9a3a);
  roof.material.side = THREE.DoubleSide; roof.visible = false; group.add(roof);
  const walls = mesh(new THREE.CylinderGeometry(1.25, 1.3, 0.9, 9, 1, true), 0x8a6a3a);
  walls.material.side = THREE.DoubleSide; walls.position.y = 0.45; walls.visible = false; group.add(walls);
  scene.add(group);
  return { group, poles, roof, walls };
}

export function startShelter(x, z) {
  const s = { id: nextId++, x, z, tier: 0, stock: { stick: 0, leaf: 0, fiber: 0 }, health: 1, idle: 0, builders: new Set(), ...shelterMesh() };
  s.group.position.set(x, 0, z);
  shelters.push(s); return s;
}

const full = s => { const n = needFor(s.tier + 1); return ['stick', 'leaf', 'fiber'].every(k => s.stock[k] >= n[k]); };
export const stockFull = s => s.tier >= 1 && full(s);
// Does this site want a material of this kind?
export const needs = (s, kind) => (s.tier >= 1 && s.health < 0.8) || s.stock[kind] < needFor(s.tier + 1)[kind];
export const progress = s => { const n = needFor(s.tier + 1), tot = n.stick + n.leaf + n.fiber; return (Math.min(s.stock.stick, n.stick) + Math.min(s.stock.leaf, n.leaf) + Math.min(s.stock.fiber, n.fiber)) / tot; };

// Drop off one material. Returns 'repaired', 'built' (a new tier-1 hut) or 'added'.
export function deposit(s, kind) {
  s.idle = 0;
  if (s.tier >= 1 && s.health < 0.8) { s.health = Math.min(1, s.health + 0.3); show(s); return 'repaired'; }
  s.stock[kind]++;
  if (s.tier === 0 && full(s)) { s.tier = 1; s.health = 1; s.stock = { stick: 0, leaf: 0, fiber: 0 }; show(s); return 'built'; }
  show(s); return 'added';
}

// Work a stocked hut with a tool to raise its tier. Returns 'upgraded',
// 'weak' (tool not good enough) or 'failed'.
export function work(s, tool, skill) {
  s.idle = 0;
  if (!stockFull(s)) return 'failed';
  if (POWER.chop(tool.props) < toolNeed(s.tier + 1)) return 'weak';
  if (Math.random() > 0.3 + 0.6 * skill) return 'failed';
  s.tier++; s.health = 1; s.stock = { stick: 0, leaf: 0, fiber: 0 }; show(s);
  return 'upgraded';
}

const roofColor = t => t <= 1 ? 0x4f9a3a : t === 2 ? 0xc9a45c : 0x8a6a3a;
function show(s) {
  const t = s.tier;
  s.poles.forEach((m, i) => m.visible = t >= 1 || i < s.stock.stick);
  s.roof.visible = t >= 1 || s.stock.leaf > 0;
  const fill = t >= 1 ? Math.max(0.15, s.health) : Math.max(0.15, s.stock.leaf / 2);
  s.roof.scale.set(1, fill, 1);
  s.roof.position.y = 2.3 - 0.8 * fill;
  s.roof.material.color.setHex(roofColor(t));
  s.walls.visible = t >= 3;
  s.group.scale.setScalar(1 + 0.18 * Math.max(0, t - 1));
}

// Best shelter tier at a point (0 = none).
export const shelterTier = (x, z) => shelters.reduce((m, s) => s.tier >= 1 && dist(s.x, s.z, x, z) < radius(s) ? Math.max(m, s.tier) : m, 0);

// ---- Fire ----
export const FUEL = { stick: 120, leaf: 40, fiber: 40 }; // seconds of burning each adds
export const FIRE_RADIUS = 4.5;
export const fires = [];
export function lightFire(x, z, fuel) {
  const group = new THREE.Group();
  const flame = new THREE.Mesh(new THREE.ConeGeometry(0.35, 0.9, 6), new THREE.MeshBasicMaterial({ color: 0xff8a1e }));
  flame.position.y = 0.5; group.add(flame);
  const core = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.55, 5), new THREE.MeshBasicMaterial({ color: 0xffe066 }));
  core.position.y = 0.35; group.add(core);
  for (let i = 0; i < 4; i++) { const l = mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.8, 5), 0x4a2f18); l.rotation.set(Math.PI / 2, i * 0.8, 0); l.position.y = 0.06; group.add(l); }
  group.position.set(x, 0, z); scene.add(group);
  const f = { id: nextId++, x, z, fuel, group, flame, core };
  fires.push(f); return f;
}
export const nearFire = (x, z) => fires.some(f => dist(f.x, f.z, x, z) < FIRE_RADIUS);
// Close to a pond (within 2 m of its edge): water cools the air around it.
export const nearWater = (x, z) => things.some(t => t.kind === 'pond' && dist(t.x, t.z, x, z) < t.r + 2);
export function feedFire(f, kind) { f.fuel = Math.min(600, f.fuel + FUEL[kind]); }
function updateFires(dt, weatherAt) {
  for (const f of fires.slice()) {
    const k = weatherAt(f.x, f.z), burn = k === 'storm' ? 4 : k === 'rain' ? 2 : 1;
    f.fuel -= dt * burn;
    const s = Math.max(0.3, Math.min(1.3, f.fuel / 120));
    f.flame.scale.set(s, s * (0.9 + Math.random() * 0.2), s); f.core.scale.setScalar(s);
    if (f.fuel <= 0) { scene.remove(f.group); fires.splice(fires.indexOf(f), 1); }
  }
}

// ---- Simulation ----
// Island-wide caps on loose materials (scarce for a big island with five colonies).
const CAP = { stick: 30, leaf: 24, coconut: 24, fiber: 12, stone: 30 };
let spawnT = 0;
// `weatherAt(x, z)` gives the local weather: storms speed up hut decay and knock
// coconuts down; lightning and heatwaves can start fires. Returns colony news, if any.
export function updateCrafts(dt, weatherAt) {
  const news = [];
  updateFires(dt, weatherAt);
  // Lightning (in storms) and heat (in heatwaves) now and then set a tree or bush alight, in that biome.
  if (Math.random() < dt / 120) {
    const t = things[(Math.random() * things.length) | 0], k = weatherAt(t.x, t.z);
    if ((k === 'storm' && t.kind === 'palm' && Math.random() < 0.3) || (k === 'heat' && t.kind === 'bush' && Math.random() < 0.2)) {
      const p = near(t, 1.4, 2.4); lightFire(p.x, p.z, k === 'storm' ? 240 : 150);
      news.push(k === 'storm' ? `Lightning set a fire in the ${biomeAt(t.x, t.z) === 'grass' ? 'grassland' : biomeAt(t.x, t.z)}!` : 'A bush caught fire in the heat!');
    }
  }
  const storm = things.some(t => t.kind === 'palm' && weatherAt(t.x, t.z) === 'storm');
  spawnT += dt;
  if (spawnT > 2) { // every 2 s, maybe a new material: a stick every ~40 s, a leaf every ~50 s; fibre and stones rarely
    spawnT = 0;
    const palms = things.filter(t => t.kind === 'palm'), bushes = things.filter(t => t.kind === 'bush'), rocks = things.filter(t => t.kind === 'rock');
    const pick = a => a[(Math.random() * a.length) | 0];
    const drop = (kind, from, chance) => { if (count(kind) < CAP[kind] && Math.random() < chance) { const p = near(pick(from), 1.3, 2.8); addItem(kind, p.x, p.z); } };
    // Sticks mostly fall where the trees are (the forest); wetland reeds give fibre.
    const reeds = bushes.filter(t => t.biome === 'wetland');
    drop('stick', Math.random() < 0.6 ? palms : bushes, 0.2);
    drop('leaf', Math.random() < 0.5 ? palms : bushes, 0.16);
    drop('coconut', palms.filter(t => t.name.startsWith('Palm')), storm ? 0.9 : 0.45);
    drop('fiber', Math.random() < 0.6 && reeds.length ? reeds : bushes, 0.05);
    drop('stone', rocks, 0.02);
  }
  for (const s of shelters.slice()) {
    if (s.tier >= 1) {
      s.health -= dt / (900 * s.tier) * (weatherAt(s.x, s.z) === 'storm' ? 3 : 1); // better huts last longer
      show(s);
      if (s.health <= 0) { scene.remove(s.group); shelters.splice(shelters.indexOf(s), 1); news.push(`A tier-${s.tier} hut fell apart`); }
    } else if ((s.idle += dt) > 1800) { // half-built and ignored for 30 minutes
      scene.remove(s.group); shelters.splice(shelters.indexOf(s), 1);
    }
  }
  return news;
}

export function resetCrafts() {
  for (const it of items.slice()) takeItem(it);
  for (const s of shelters) scene.remove(s.group);
  shelters.length = 0;
  for (const f of fires) scene.remove(f.group);
  fires.length = 0;
  const rocks = things.filter(t => t.kind === 'rock');
  for (let i = 0; i < CAP.stone; i++) { const p = near(rocks[(i * 7) % rocks.length], 1.3, 2.5); addItem('stone', p.x, p.z); }
  for (let i = 0; i < 20; i++) { const t = things[(Math.random() * things.length) | 0], p = near(t, 1.4, 3); addItem(i % 2 ? 'stick' : 'leaf', p.x, p.z); }
}
