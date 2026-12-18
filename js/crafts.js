// Materials, open-ended tools and open-ended shelters.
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
// Shelters have no recipe either (see "Shelters" below): a shelter is whatever parts dodos bring to a site,
// and simple physics decides whether it stands, how much it protects and how many it holds. Many designs
// don't work. Shelters belong to the whole colony.
import { THREE, rand, dist } from './util.js';
import { scene, mesh } from './scene.js';
import { R, things, ponds, freeNear, biomeAt } from './world.js';
import { sim } from './state.js';

export const PROPS = ['hard', 'sharp', 'long', 'heavy', 'bind'];
const RAW = {
  stick:   { hard: 0.3,  sharp: 0.05, long: 0.8, heavy: 0.2,  bind: 0.1 },
  leaf:    { hard: 0,    sharp: 0,    long: 0.3, heavy: 0,    bind: 0.3 },
  stone:   { hard: 0.9,  sharp: 0.1,  long: 0.1, heavy: 0.8,  bind: 0 },
  shell:   { hard: 0.6,  sharp: 0.35, long: 0.2, heavy: 0.2,  bind: 0 },
  fiber:   { hard: 0,    sharp: 0,    long: 0.6, heavy: 0,    bind: 0.9 },
  coconut: { hard: 0.5,  sharp: 0,    long: 0.2, heavy: 0.6,  bind: 0 },
  seed:    { hard: 0.1,  sharp: 0,    long: 0,   heavy: 0.05, bind: 0 }, // plant it and a bush grows (see plantBush in world.js)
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
  if (it.kind === 'seed') { const m = mesh(new THREE.SphereGeometry(0.09, 5, 4), it.poison ? 0x5a2a7a : 0x6b4a1e, false); m.scale.y = 0.6; m.position.y = 0.05; g.add(m); return g; }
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

// ---- Shelters: designs the dodos have to work out ----
// There is no recipe. A shelter site is a heap of whatever parts dodos bring (any item but coconuts and
// seeds), and what each part does comes only from its properties, like tools:
//   pole   long and stiff (a stick, a bound stick, a spear): holds things up
//   tie    binds (fibre, cord): holds the frame together
//   block  heavy or hard and short (a stone, a shell): a low wall that stops wind and steadies the frame
//   cover  light and not stiff (a leaf): keeps rain and wind off, but has to be held up
// Then simple physics decides what the design is worth (see design()):
//   - It stands only with 2+ poles, and only if the frame can carry the roof: poles untied by fibre carry
//     half as much, and piling on more roof than the frame holds makes it fall in (the roof is lost).
//   - Protection comes from how much of the frame is roofed, how much is walled, and how sound it is.
//     It has no top: more and better parts, tied and walled, protect more.
//   - Room grows with the frame (more poles, more space) and the roof over it.
//   - Soundness (ties, walls, enough poles, well-fitted joints) decides how well it stands up to storms.
//   - Working a standing shelter with a sharp, heavy tool notches and fits the poles (`joints`), which makes
//     the frame stronger and the whole thing better.
// So 2 sticks and a leaf make a poor lean-to for one; 2 sticks and 2 leaves fall in; 4 poles, 2 ties, 4
// leaves and a ring of stones make a warm hut for two. Nobody tells the dodos any of this: they find out
// from what keeps them warm and dry and from what falls down, and they teach each other what worked.
// `s.tier` is the design's protection level (0 = not a shelter yet, then 1, 2, 3, … with no top).
export const shelters = [];
export const MAX_PARTS = 40; // one site can't hold more parts than this
export function role(p) {
  if (p.long >= 0.5 && p.hard >= 0.25) return 'pole';
  if (p.bind >= 0.6) return 'tie';
  if (p.heavy >= 0.5 || p.hard >= 0.5) return 'block';
  if (p.hard < 0.3 && p.heavy < 0.3) return 'cover';
  return 'block';
}
export function design(s) {
  let poles = 0, strength = 0, cover = 0, load = 0, tie = 0, block = 0;
  for (const part of s.parts) {
    const p = part.props, r = role(p);
    if (r === 'pole') { poles++; strength += p.hard * (0.5 + 0.5 * p.long) * (0.7 + 0.6 * p.heavy) * (part.made ? 1.2 : 1); }
    else if (r === 'tie') tie += p.bind;
    // Blocks stack into walls; worked (knapped) stones have flatter faces and fit a wall better.
    else if (r === 'block') block += 0.4 + p.heavy + (part.made && p.hard > 0.5 ? 0.3 : 0);
    else { cover += 0.5 + p.long; load += 0.15 + p.heavy + 0.1 * p.long; }
  }
  const joints = s.joints || 0;
  const bound = poles ? Math.min(1, tie / (poles / 2)) : 0;      // about one tie per two poles holds a frame together
  // Walls: blocks laid round the site. Enough for a ring makes a low wall (`walls` 1); keep stacking and they
  // rise to full height (`masonry` 1 = 3 rings). Full stone walls carry the roof themselves, so a stone house
  // needs few or no poles, and its size comes from its walls.
  const ring = 1 + 0.8 * Math.max(poles, 2);
  const walls = Math.min(1, block / ring), masonry = Math.min(1, Math.max(0, block / ring - 1) / 2);
  const frame = strength * (0.5 + 0.5 * bound) * (1 + joints) + masonry * block * 0.15; // what the frame (and walls) can carry
  const stands = (poles >= 2 || masonry >= 0.5) && frame >= load;
  const span = Math.max(1, Math.max(poles, masonry * block / 2.5) * 0.6);
  const roof = stands ? Math.min(1, cover / (span * 1.6)) : 0;   // share of it that's roofed
  const sturdy = Math.min(1.5, 0.3 * Math.min(1, poles / 3) + 0.4 * bound + 0.3 * Math.min(1, block / 3) + 0.3 * joints + 0.5 * masonry);
  const prot = stands ? roof * (1 + 1.5 * walls + 2.5 * masonry) * (0.6 + 0.6 * sturdy) * (1 + joints) * 1.6 : 0;
  const size = Math.max(poles * 0.7, masonry * block * 0.12);
  return { poles, cover, tie, block, frame, load, stands, roof, walls, masonry, sturdy, joints, prot,
    level: prot >= 0.25 ? Math.max(1, Math.round(prot)) : 0,
    room: stands && roof > 0.2 ? Math.max(1, Math.floor(size * roof + 0.5)) : 0 };
}
// A name for a design, from its numbers (like tools).
export function designName(s) {
  const d = s.d;
  if (!d.stands) return d.poles >= 2 ? 'fallen frame' : 'pile of parts';
  if (d.masonry >= 0.6) return d.room >= 5 ? 'stone hall' : 'stone house';
  const noun = d.poles <= 3 ? 'lean-to' : d.poles <= 6 ? 'hut' : 'longhouse';
  return (d.masonry > 0.2 ? 'stone-walled ' : d.walls > 0.5 ? 'walled ' : '') + (d.tie && d.tie >= d.poles / 2 ? 'tied ' : '') + noun;
}
export const radius = s => 1.6 + 0.2 * (s.d ? Math.max(s.d.poles, s.d.masonry * s.d.block / 2.5) : 0); // bigger frames cover more ground

export function startShelter(x, z) {
  const group = new THREE.Group(); group.position.set(x, 0, z); scene.add(group);
  const s = { id: nextId++, x, z, tier: 0, parts: [], joints: 0, health: 1, idle: 0, builders: new Set(), occupants: new Set(), group };
  shelters.push(s); refresh_(s); return s;
}
// Recompute the design after a change (and redraw it).
function refresh_(s) { s.d = design(s); s.tier = s.d.level; show(s); }

// Does this site take this item? Any part but food, while there's space (or it needs repair).
export const takes = (s, it) => it && it.kind !== 'coconut' && it.kind !== 'seed' && (s.parts.length < MAX_PARTS || (s.tier >= 1 && s.health < 0.8));
export const progress = s => s.d.roof; // how much of the frame is roofed (a network input)

// Add one part. Returns what happened:
//   'built'     it now protects for the first time   'better'   its protection level went up
//   'collapsed' too much roof for the frame: it fell in (roof parts scattered, some ruined)
//   'repaired'  patched up a worn shelter             'added'    in place, no change worth noting
export function deposit(s, item) {
  s.idle = 0;
  if (s.tier >= 1 && s.health < 0.8) s.health = Math.min(1, s.health + 0.3);
  const before = s.tier, stood = s.d.stands;
  s.parts.push({ kind: item.kind, props: { ...item.props }, made: item.made, name: item.name });
  refresh_(s);
  if (!s.d.stands && s.d.poles >= 2 && s.d.load > s.d.frame) return collapse(s, stood);
  if (before === 0 && s.tier >= 1) { s.health = 1; return 'built'; }
  if (s.tier > before) return 'better';
  return before >= 1 && s.health < 1 ? 'repaired' : 'added';
}
// The roof falls in: the cover comes down around the site, and some of it is ruined.
function collapse(s) {
  const covers = s.parts.filter(p => role(p.props) === 'cover');
  s.parts = s.parts.filter(p => role(p.props) !== 'cover');
  for (const p of covers) if (Math.random() < 0.5) { const q = near(s, 1, 2.2); addItem(Object.assign(makeItem(p.kind, p.props), { made: p.made, name: p.name }), q.x, q.z); }
  refresh_(s);
  return 'collapsed';
}

// Work a standing shelter with the tool in his beak: notching and fitting the poles. Better with a sharp,
// heavy tool; each go helps less as the joints get better. Returns 'better' (level up), 'improved', 'weak'
// (the tool can't cut wood), or 'failed'.
export function work(s, tool, skill) {
  s.idle = 0;
  const chop = POWER.chop(tool.props);
  if (!s.d.stands) return 'failed';
  if (chop < 0.1) return 'weak';
  if (Math.random() > 0.3 + 0.6 * skill) return 'failed';
  const before = s.tier;
  s.joints = Math.min(2, s.joints + 0.25 * chop * (1 - s.joints / 2)); s.health = Math.min(1, s.health + 0.2);
  refresh_(s);
  return s.tier > before ? 'better' : 'improved';
}
// Worth working? (A standing frame whose joints could still be better.)
export const workable = s => s.d.stands && s.joints < 1.9;

// ---- Looks: drawn from the design ----
// Poles lean together over a ring as wide as the frame, the roof covers as much of it as is roofed,
// stones make a low wall, ties show as bands. A pile that doesn't stand lies on the ground.
function show(s) {
  const g = s.group, d = s.d;
  for (const c of g.children.slice()) g.remove(c);
  s.roof = null;
  const n = d.poles, ring = 0.45 + 0.13 * Math.max(n, d.masonry * d.block / 2.5), h = 2 + 0.12 * n + 0.6 * d.masonry;
  if (!d.stands) { // a heap: poles lying about, leaves in a pile
    s.parts.forEach((p, i) => {
      const a = i * 2.4, r = 0.3 + (i % 3) * 0.25;
      const m = role(p.props) === 'pole' ? mesh(new THREE.CylinderGeometry(0.05, 0.06, 1.6, 5), brown) : mesh(new THREE.SphereGeometry(0.18, 5, 4), role(p.props) === 'cover' ? 0x4f9a3a : grey);
      if (role(p.props) === 'pole') { m.rotation.z = Math.PI / 2; m.rotation.y = a; }
      m.position.set(Math.cos(a) * r, 0.08, Math.sin(a) * r); g.add(m);
    });
    return;
  }
  for (let i = 0; i < n; i++) {
    const a = i / n * Math.PI * 2, m = mesh(new THREE.CylinderGeometry(0.05, 0.07, h * 1.1, 5), brown);
    m.position.set(Math.cos(a) * ring / 2, h / 2, Math.sin(a) * ring / 2);
    m.lookAt(0, h + 0.4, 0); m.rotateX(Math.PI / 2); g.add(m);
  }
  if (d.tie) { const b = mesh(new THREE.TorusGeometry(0.12, 0.04, 4, 8), 0xb8a26a, false); b.rotation.x = Math.PI / 2; b.position.y = h * 0.9; g.add(b); }
  if (d.roof > 0) {
    const roof = mesh(new THREE.ConeGeometry(ring + 0.35, h * 0.75, Math.max(5, n + 2), 1, true, 0, Math.PI * 2 * Math.max(0.25, d.roof)), 0x4f9a3a);
    roof.material.side = THREE.DoubleSide; roof.position.y = h * 0.62; g.add(roof); s.roof = roof;
  }
  if (d.walls > 0) { // a low wall, rising to full stone walls as more blocks are laid (with a doorway gap)
    const wh = 0.25 + 0.6 * d.walls + 1.3 * d.masonry;
    const w = mesh(new THREE.CylinderGeometry(ring + 0.3, ring + 0.4, wh, Math.max(8, n * 2), 1, true, 0.5, Math.PI * 2 - (d.masonry > 0.3 ? 0.8 : 0)), d.masonry > 0.3 ? 0xa8a49a : 0x8d8a80);
    w.material.side = THREE.DoubleSide; w.position.y = wh / 2; g.add(w);
    if (s.roof) s.roof.position.y = Math.max(s.roof.position.y, wh + h * 0.3);
  }
  showWear(s);
}
// Worn shelters look it: the roof browns as it wears.
function showWear(s) { if (s.roof && s.d.roof > 0) s.roof.material.color.setHex(s.health > 0.6 ? 0x4f9a3a : s.health > 0.3 ? 0x9a9a3a : 0x8a6a3a); }

// Best shelter tier at a point (0 = none), whether or not there's room (for the map and looks).
export const shelterTier = (x, z) => shelters.reduce((m, s) => s.tier >= 1 && dist(s.x, s.z, x, z) < radius(s) ? Math.max(m, s.tier) : m, 0);

// ---- Room inside a shelter ----
// Room comes from the design: a bigger frame with a roof over it holds more (a 2-pole lean-to holds 1,
// a roofed 4-pole hut 2–3, a roofed 8-pole longhouse 5–6). First come, first in: a dodo standing in a
// shelter takes a place if there's one free, and keeps it until it steps out. A dodo by a full shelter
// gets no shelter from it.
export const capacity = s => s.tier >= 1 ? s.d.room : 0;
export const inside = (s, d) => s.occupants.has(d.id);
export const hasRoom = (s, d) => s.tier >= 1 && (inside(s, d) || s.occupants.size < capacity(s));
// The tier of the hut a dodo is inside (taking a place if he's in one with room), or 0.
export function hutTierOf(d) {
  let best = 0;
  for (const s of shelters) {
    if (s.tier < 1 || dist(s.x, s.z, d.x, d.z) >= radius(s)) continue;
    if (!inside(s, d) && s.occupants.size < capacity(s)) s.occupants.add(d.id);
    if (inside(s, d)) best = Math.max(best, s.tier);
  }
  return best;
}
// Free the places of dodos who have stepped out (or died).
function vacate(s, alive) {
  for (const id of s.occupants) { const d = alive.get(id); if (!d || dist(s.x, s.z, d.x, d.z) >= radius(s)) s.occupants.delete(id); }
}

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
export const nearWater = (x, z) => ponds.some(t => dist(t.x, t.z, x, z) < t.r + 2);
export function feedFire(f, kind) { f.fuel = Math.min(600, f.fuel + FUEL[kind]); }
function updateFires(dt, weatherAt) {
  for (const f of fires.slice()) {
    // Rain and storms put fires out faster; a desert sandstorm only fans them a little.
    const k = weatherAt(f.x, f.z), sand = k === 'storm' && biomeAt(f.x, f.z) === 'desert';
    const burn = sand ? 1.5 : k === 'storm' ? 4 : k === 'rain' ? 2 : 1;
    f.fuel -= dt * burn;
    const s = Math.max(0.3, Math.min(1.3, f.fuel / 120));
    f.flame.scale.set(s, s * (0.9 + Math.random() * 0.2), s); f.core.scale.setScalar(s);
    if (f.fuel <= 0) { scene.remove(f.group); fires.splice(fires.indexOf(f), 1); }
  }
}

// ---- Simulation ----
// Island-wide caps on loose materials (scarce for a big island with five colonies).
// Scaled ×2.75 with the island's area (it was radius 60, now 100), so materials are as thick on the ground as before.
const CAP = { stick: 82, leaf: 66, coconut: 66, fiber: 33, stone: 82 };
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
  spawnT += dt;
  // Every 2 s, maybe new materials: three tries each, for an island 2.75× the area it was.
  if (spawnT > 2) for (let round = 0; round < 3; round++) {
    spawnT = 0;
    const storm = things.some(t => t.kind === 'palm' && weatherAt(t.x, t.z) === 'storm');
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
  const alive = new Map(sim.colony.map(d => [d.id, d]));
  for (const s of shelters) vacate(s, alive);
  for (const s of shelters.slice()) {
    if (s.tier >= 1) {
      // Shelters are lasting homes, not one-off: a sound one stands for hours, a shaky one (untied, unwalled,
      // few poles) wears out in about 40 minutes, and storms wear the shaky ones much faster. Dodos who bring
      // parts repair it (+30% each time it is below 80%).
      const storm = weatherAt(s.x, s.z) === 'storm' ? 1 + 4 * Math.max(0, 1 - s.d.sturdy) : 1; // stone barely notices
      const was = s.health;
      s.health -= dt / (2400 * (0.5 + 1.5 * s.d.sturdy)) * storm;
      if (Math.floor(was * 10) !== Math.floor(s.health * 10)) showWear(s);
      if (s.health <= 0) {
        news.push(`A ${designName(s)} ${storm > 2 ? 'blew down in the storm' : 'fell apart'}`);
        for (const p of s.parts) if (role(p.props) === 'pole' && Math.random() < 0.5) { const q = near(s, 1, 2.5); addItem(Object.assign(makeItem(p.kind, p.props), { made: p.made, name: p.name }), q.x, q.z); }
        scene.remove(s.group); shelters.splice(shelters.indexOf(s), 1);
      }
    } else if ((s.idle += dt) > 1800) { // a heap nobody has added to for 30 minutes
      scene.remove(s.group); shelters.splice(shelters.indexOf(s), 1);
    }
  }
  return news;
}

// Remove every item, hut and fire (used when starting over and before restoring a save).
export function clearCrafts() {
  for (const it of items.slice()) takeItem(it);
  for (const s of shelters) scene.remove(s.group);
  shelters.length = 0;
  for (const f of fires) scene.remove(f.group);
  fires.length = 0;
}
// Ids for items, huts and fires: saved and restored, so memories of huts still match.
export const craftIds = { get: () => nextId, set: n => { nextId = Math.max(nextId, n); } };
export const showShelter = s => refresh_(s); // after its parts were set directly (restoring a save)

export function resetCrafts() {
  clearCrafts();
  const rocks = things.filter(t => t.kind === 'rock');
  for (let i = 0; i < CAP.stone; i++) { const p = near(rocks[(i * 7) % rocks.length], 1.3, 2.5); addItem('stone', p.x, p.z); }
  for (let i = 0; i < 55; i++) { const t = things[(Math.random() * things.length) | 0], p = near(t, 1.4, 3); addItem(i % 2 ? 'stick' : 'leaf', p.x, p.z); }
}
