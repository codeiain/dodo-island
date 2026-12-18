// A dodo's decision-making: list every option, value it, pick one.
//
// Pure decision code: it reads the dodo, its memory and the world, and returns
// the chosen option without acting on it (behaviour.js does that).
// The brain lists what he could do; his neural network values each option
// (its estimate of future reward, see learner.js) and he picks the best, or now
// and then something random so he keeps learning. There are no hand-written
// instincts: everything he prefers, he learned or inherited.
//
// Option shape: { type, x, z, stop, run, ref, why, ... }
//   type  'fruit' | 'heard' | 'bush' | 'explore' | 'wander' | 'sleep' | 'idle' | 'mate' | 'shelter'
//         | 'gather' (pick up an item) | 'crack' (a coconut) | 'build' (add to a hut)
//         | 'fight' (challenge a rival who is eating at a bush or carrying something)
//         | 'combine' (what's in his beak with an item on the ground) | 'harvest' (branches from a palm)
//         | 'strip' (fibre from a bush) | 'work' (raise a stocked hut a tier, with a tool)
//         | 'huddle' (rest close to another dodo, or by a fire, to keep warm) | 'stoke' (feed a fire)
//         | 'teach' (show a nearby dodo a skill it lacks)
//   x, z  target to walk to (x = null to act where he stands)
//   stop  how close counts as arrived
//   run   run instead of walk
//   ref   the thing the option is about (fruit mesh, bush memory, cell, palm, partner)
//   why   the thought shown in the mind panel
//   f, q  network features and value
import { rand, spot, dist, avg } from './util.js';
import { sim } from './state.js';
import { R, cells, freeNear, MAX_BERRIES, BIOMES, biomeAt } from './world.js';
import { explored, avoided } from './memory.js';
import { TYPES, N_FEATURES, WEATHER_INPUTS, exploreRate } from './learner.js';
import { weatherAt, sheltered, shelterLevel, effects } from './weather.js';
import { items, shelters, fires, needs, progress, stockFull, toolNeed, PROPS, POWER, powers, MATERIALS } from './crafts.js';
import { canMate, grown, kin } from './colony.js';
import { daylight, sunHeight } from './daynight.js';
import { teachable, SKILLS } from './behaviour.js';

// Expected berries on a remembered bush right now.
export function bushGuess(k) {
  if (k.fruitful) return Math.min(MAX_BERRIES, k.left + (sim.time - k.last) / k.rate);
  return k.v;
}

function nearestSeenFruit(d) {
  let best = null, bd = 1e9;
  for (const f of sim.fruit) if (f.userData.seenBy.has(d.id) && !avoided(d, f)) {
    const dd = dist(f.position.x, f.position.z, d.x, d.z);
    if (dd < bd) { bd = dd; best = f; }
  }
  return best;
}

function exploreTarget(d) {
  let best = null, bs = 1e9;
  for (const c of cells) if (!d.mem.seen.has(c.k) && !avoided(d, c)) {
    const s = dist(c.x, c.z, d.x, d.z) + Math.random() * 4;
    if (s < bs) { bs = s; best = c; }
  }
  return best;
}

// Nearest dodo that is also ready to mate: mating calls carry across the whole island.
function partner(d) {
  let best = null, bd = 1e9;
  for (const o of sim.colony) if (o !== d && canMate(o) && !avoided(d, o)) {
    const dd = dist(o.x, o.z, d.x, d.z);
    if (dd < bd) { bd = dd; best = o; } // mating calls carry across the island
  }
  return best;
}

// Where to sleep, based on how restful past naps were.
function napPlan(d) {
  const m = d.mem;
  const palms = [...m.known.values()].filter(k => k.t.kind === 'palm' && !avoided(d, k.t) && dist(k.t.x, k.t.z, d.x, d.z) < 6 + d.energy / 5);
  const palmQ = avg(m.naps.filter(n => n.palm).map(n => n.q));
  const openQ = avg(m.naps.filter(n => !n.palm).map(n => n.q));
  if (palms.length && openQ !== null && (palmQ === null || palmQ > openQ * 1.15)) {
    let p = palms[0].t;
    for (const k of palms) if (dist(k.t.x, k.t.z, d.x, d.z) < dist(p.x, p.z, d.x, d.z)) p = k.t;
    const a = Math.atan2(d.z - p.z, d.x - p.x);
    const spotP = freeNear(p.x + Math.cos(a) * 1.7, p.z + Math.sin(a) * 1.7);
    return { ...spotP, ref: p, why: palmQ === null
      ? `My last nap in the open wasn't great. Let's try the shade by ${p.name}.`
      : `Sleepy. Naps under palms are the best, so off to ${p.name}.` };
  }
  return { x: null, ref: null, why: openQ === null && palmQ === null ? 'So sleepy… I\'ll nap right here.' : 'Too sleepy to walk far. Napping here.' };
}

const shelterWhy = { sunny: 'Resting in the shade.', rain: 'Too wet out here. Under the palm!', storm: 'Storm! Take cover!',
  heat: 'So hot. Shade, please.', cold: 'Brr. Huddle under the palm.' };
// Wait out the weather under a palm or in a hut: where he stands if he's
// already sheltered, otherwise at the nearest palm or finished hut he knows.
function shelterPlan(d) {
  const why = shelterWhy[weatherAt(d.x, d.z)];
  if (sheltered(d)) return { type: 'shelter', x: null, dur: 8, why };
  let best = null, bd = 25;
  for (const k of d.mem.known.values()) if (k.t.kind === 'palm' && !avoided(d, k.t)) {
    const dd = dist(k.t.x, k.t.z, d.x, d.z);
    if (dd < bd) { bd = dd; best = { ref: k.t, palm: true }; }
  }
  for (const s of knownHuts(d)) if (s.tier >= 1 && !avoided(d, s)) {
    const dd = dist(s.x, s.z, d.x, d.z);
    if (dd < bd) { bd = dd; best = { ref: s, palm: false }; }
  }
  if (!best) return null;
  const p = best.ref;
  if (!best.palm) return { type: 'shelter', ref: p, x: p.x, z: p.z, stop: 0.6, dur: 8, why };
  const a = Math.atan2(d.z - p.z, d.x - p.x), at = freeNear(p.x + Math.cos(a) * 1.7, p.z + Math.sin(a) * 1.7);
  return { type: 'shelter', ref: p, x: at.x, z: at.z, stop: 0.4, dur: 8, why };
}

// Huts he has seen that are still standing.
const knownHuts = d => shelters.filter(s => d.mem.huts.has(s.id));

// Nearest item of a kind that he can see right now (made things count as 'tool').
const kindOf = it => it.made && it.kind !== 'fiber' && it.kind !== 'stone' ? 'tool' : it.kind;
function nearestItem(d, kind, skip, max = 10) {
  const range = Math.min(max, d.genes.sight * effects(d).sight);
  let best = null, bd = range;
  for (const it of items) if (kindOf(it) === kind && it !== skip && !avoided(d, it)) {
    const dd = dist(it.x, it.z, d.x, d.z);
    if (dd < bd) { bd = dd; best = it; }
  }
  return best;
}

// Where to put the material he's carrying: the nearest known hut that needs
// it, or a new hut right here (not too close to another) if it's a stick or leaf.
function buildSite(d) {
  const kind = d.carry.kind;
  let best = null, bd = 25;
  for (const s of knownHuts(d)) if (needs(s, kind) && !avoided(d, s)) {
    const dd = dist(s.x, s.z, d.x, d.z);
    if (dd < bd) { bd = dd; best = s; }
  }
  if (best) return { ref: best, x: best.x, z: best.z,
    why: best.tier >= 1 && best.health < 0.8 ? 'This hut needs patching up.' : best.tier >= 1 ? `Saving ${d.carry.name} to make the hut better.` : `Bring my ${d.carry.name} to the hut.` };
  if (kind === 'fiber' || shelters.some(s => dist(s.x, s.z, d.x, d.z) < 10)) return null; // one site at a time around here
  const at = freeNear(d.x + Math.sin(d.dir) * 1.5, d.z + Math.cos(d.dir) * 1.5);
  return { ref: null, x: at.x, z: at.z, why: `What if I put this ${d.carry.name} here… and started something?` };
}

// The nearest landmark of a kind he knows, not recently stripped bare.
function nearestKnown(d, kind) {
  let best = null, bd = 12;
  for (const k of d.mem.known.values()) if (k.t.kind === kind && !(k.t.bareUntil > sim.time) && !avoided(d, k.t)) {
    const dd = dist(k.t.x, k.t.z, d.x, d.z);
    if (dd < bd) { bd = dd; best = k.t; }
  }
  return best;
}
const beside = (d, t) => { const a = Math.atan2(d.z - t.z, d.x - t.x); return freeNear(t.x + Math.cos(a) * (t.r + 0.8), t.z + Math.sin(a) * (t.r + 0.8)); };

// Every option available right now.
export function options(d) {
  const m = d.mem;
  const nf = 1 - d.food / 100, opts = [];
  const fr = nearestSeenFruit(d);
  if (fr) opts.push({ type: 'fruit', ref: fr, x: fr.position.x, z: fr.position.z, stop: 0.85, run: nf > 0.3,
    why: 'I can see fruit. Want it!' });
  if (d.heard) opts.push({ type: 'heard', x: d.heard.x, z: d.heard.z, stop: 1.2, run: m.trust > 0.6,
    why: m.trust > 0.6 ? 'A thud! That means fruit. Hurry!' : 'Something fell over there… what was it?' });
  for (const k of m.known.values()) if (k.t.kind === 'bush') {
    const g = bushGuess(k), dd = dist(k.t.x, k.t.z, d.x, d.z);
    if (g > 0.15 && !avoided(d, k) && dd < 40) opts.push({ type: 'bush', ref: k, x: k.t.x, z: k.t.z, stop: k.t.r + 1.1, run: nf > 0.75,
      why: !k.visits ? `Hungry. Haven't checked ${k.t.name} yet. Berries?`
        : k.fruitful ? `Hungry. ${k.t.name} should have about ${g.toFixed(1)} berries by now.`
        : `Maybe ${k.t.name} has berries this time?` });
  }
  const u = 1 - explored(d);
  const c = u > 0.01 && exploreTarget(d);
  if (c) {
    opts.push({ type: 'explore', cell: c, ref: c, x: c.x, z: c.z, stop: 0.4,
      why: nf > 0.5 ? 'Hungry, and I don\'t know where food is. Better search.' : 'What\'s over there? I\'ve never been.' });
  } else {
    const w = freeNear(...spot(0, R - 2));
    opts.push({ type: 'wander', x: w.x, z: w.z, stop: 0.4, why: 'Strolling around my island.' });
  }
  if (d.energy < 90 && d.food >= 10) opts.push({ type: 'sleep', ...napPlan(d), stop: 0.4 }); // too hungry to sleep below 10
  const sh = shelterPlan(d);
  if (sh) opts.push(sh);
  if (canMate(d)) {
    const p = partner(d);
    if (p) opts.push({ type: 'mate', ref: p, x: p.x, z: p.z, stop: 1.4, why: `${p.name} looks like a fine match.` });
  }
  // Beak work, all close by. Pick up the nearest thing of each kind within 10 m
  // (with an empty beak, or to swap for a made tool).
  for (const kind of d.carry ? ['tool'] : ['stick', 'leaf', 'stone', 'shell', 'fiber', 'tool']) {
    const it = nearestItem(d, kind, d.carry);
    if (it) opts.push({ type: 'gather', ref: it, x: it.x, z: it.z, stop: 0.7, why: `That ${it.name} looks useful.` });
  }
  const co = nearestItem(d, 'coconut', null, 20);
  if (co) opts.push({ type: 'crack', ref: co, x: co.x, z: co.z, stop: 0.8,
    why: d.carry ? `Can I crack that coconut with my ${d.carry.name}?` : 'A coconut! Can I get into it?' });
  if (d.carry) {
    // Try what's in his beak against something nearby.
    const near = items.filter(it => it.kind !== 'coconut' && dist(it.x, it.z, d.x, d.z) < 5 && !avoided(d, it))
      .sort((p, q) => dist(p.x, p.z, d.x, d.z) - dist(q.x, q.z, d.x, d.z)).slice(0, 2);
    for (const it of near) opts.push({ type: 'combine', ref: it, x: it.x, z: it.z, stop: 0.7, why: `What happens if I use my ${d.carry.name} on that ${it.name}?` });
    if (MATERIALS.includes(d.carry.kind) && !d.carry.made) {
      const site = buildSite(d);
      if (site) opts.push({ type: 'build', ...site, stop: 1.0 });
    }
    // Work a stocked hut up a tier.
    let hut = null, hd = 25;
    for (const s of knownHuts(d)) if (stockFull(s) && !avoided(d, s) && dist(s.x, s.z, d.x, d.z) < hd) { hd = dist(s.x, s.z, d.x, d.z); hut = s; }
    if (hut) opts.push({ type: 'work', ref: hut, x: hut.x, z: hut.z, stop: 1.0, why: `Use my ${d.carry.name} to make the hut better.` });
  }
  const palm = nearestKnown(d, 'palm');
  if (palm) { const at = beside(d, palm); opts.push({ type: 'harvest', ref: palm, x: at.x, z: at.z, stop: 0.5,
    why: d.carry ? `Cut some branches off ${palm.name} with my ${d.carry.name}.` : `Tug some branches off ${palm.name}.` }); }
  const bush = nearestKnown(d, 'bush');
  if (bush) { const at = beside(d, bush); opts.push({ type: 'strip', ref: bush, x: at.x, z: at.z, stop: 0.5,
    why: d.carry ? `Strip fibre from ${bush.name} with my ${d.carry.name}.` : `Pull fibre off ${bush.name}.` }); }
  // Keeping warm together: rest beside the nearest dodo, or by the nearest fire.
  const buddy = sim.colony.filter(o => o !== d && !(o.act && (o.act.type === 'fight' || o.act.type === 'brawl')) && dist(o.x, o.z, d.x, d.z) < 8)
    .sort((p, q) => dist(p.x, p.z, d.x, d.z) - dist(q.x, q.z, d.x, d.z))[0];
  if (buddy) opts.push({ type: 'huddle', ref: buddy, x: buddy.x, z: buddy.z, stop: 0.9, dur: 10, why: `Snuggle up with ${buddy.name}.` });
  const fire = fires.filter(f => dist(f.x, f.z, d.x, d.z) < 20).sort((p, q) => dist(p.x, p.z, d.x, d.z) - dist(q.x, q.z, d.x, d.z))[0];
  if (fire) {
    const a = Math.atan2(d.z - fire.z, d.x - fire.x), at = freeNear(fire.x + Math.cos(a) * 1.5, fire.z + Math.sin(a) * 1.5);
    opts.push({ type: 'huddle', ref: fire, fire: true, x: at.x, z: at.z, stop: 0.5, dur: 10, why: 'Sit by the fire and get warm.' });
    if (d.carry && !d.carry.made && MATERIALS.includes(d.carry.kind))
      opts.push({ type: 'stoke', ref: fire, x: at.x, z: at.z, stop: 0.6, why: `Feed my ${d.carry.name} to the fire.` });
  }
  // Teaching: show the nearest dodo (within 8 m) a skill it lacks.
  if (d.mem.skills.size) {
    const pupil = sim.colony.filter(o => o !== d && !avoided(d, o) && !(o.act && o.act.lock) && dist(o.x, o.z, d.x, d.z) < 8 && teachable(d, o).length)
      .sort((p, q) => dist(p.x, p.z, d.x, d.z) - dist(q.x, q.z, d.x, d.z))[0];
    if (pupil) opts.push({ type: 'teach', ref: pupil, x: pupil.x, z: pupil.z, stop: 1.0,
      why: `Show ${pupil.name} how to ${SKILLS[teachable(d, pupil)[0]]}.` });
  }
  // Rivals worth challenging: grown dodos he can see that are eating at a bush
  // or carrying something. At most the two nearest.
  const range = d.genes.sight * effects(d).sight;
  sim.colony.filter(o => o !== d && grown(o) >= 1 && !avoided(d, o) && dist(o.x, o.z, d.x, d.z) < range && (busyAtBush(o) || o.carry))
    .sort((a, b) => dist(a.x, a.z, d.x, d.z) - dist(b.x, b.z, d.x, d.z)).slice(0, 2)
    .forEach(o => opts.push({ type: 'fight', ref: o, x: o.x, z: o.z, stop: 1.2, prize: busyAtBush(o) ? 'food' : 'item',
      why: busyAtBush(o) ? `${o.name} is eating at ${o.act.ref.t.name}. Chase them off!` : `${o.name} has a ${o.carry.name}. I want it.` }));
  // Water: the nearest pond he knows of.
  let pond = null;
  for (const k of d.mem.known.values()) if (k.t.kind === 'pond' && !avoided(d, k.t) && (!pond || dist(k.t.x, k.t.z, d.x, d.z) < dist(pond.x, pond.z, d.x, d.z))) pond = k.t;
  if (pond) {
    const a = Math.atan2(d.z - pond.z, d.x - pond.x), at = freeNear(pond.x + Math.cos(a) * (pond.r + 0.6), pond.z + Math.sin(a) * (pond.r + 0.6));
    opts.push({ type: 'drink', ref: pond, x: at.x, z: at.z, stop: 0.6, run: d.water < 20, why: d.water < 40 ? `So thirsty. Off to ${pond.name}.` : `A drink at ${pond.name}.` });
  }
  opts.push({ type: 'idle', x: null, dur: rand(2, 4), why: 'Just looking around.' });
  return opts;
}

export const busyAtBush = o => o.act && o.act.type === 'bush' && o.phase === 'do';

// Network inputs for one option: which kind it is, his needs, and facts about it.
function features(d, o) {
  const f = new Float32Array(N_FEATURES);
  f[TYPES.indexOf(o.type)] = 1;
  let i = TYPES.length;
  f[i++] = d.food / 100;
  f[i++] = d.energy / 100;
  f[i++] = o.x == null ? 0 : dist(o.x, o.z, d.x, d.z) / 20;
  f[i++] = o.type === 'bush' ? bushGuess(o.ref) / MAX_BERRIES : 0;
  f[i++] = o.type === 'bush' && o.ref.visits ? 1 : 0;
  f[i++] = o.run ? 1 : 0;
  f[i++] = o.type === 'sleep' && o.ref ? 1 : 0;
  f[i++] = d.mem.trust;
  f[i++] = explored(d);
  const wk = weatherAt(d.x, d.z); // the weather where he stands
  for (const w of WEATHER_INPUTS) f[i++] = wk === w ? 1 : 0;
  f[i++] = shelterLevel(d) / 5;
  const held = d.carry && d.carry.props, tgt = (o.type === 'gather' || o.type === 'combine') && o.ref.props;
  for (const k of PROPS) f[i++] = held ? held[k] : 0;  // what's in his beak
  for (const k of PROPS) f[i++] = tgt ? tgt[k] : 0;    // the item this option is about
  const pw = powers(d.carry);
  for (const k of Object.keys(POWER)) f[i++] = pw[k];  // what his held item is good for
  f[i++] = d.genes.beak;
  f[i++] = d.practice;
  const hut = (o.type === 'build' || o.type === 'work' || o.type === 'shelter') && o.ref && o.ref.tier !== undefined ? o.ref : null;
  f[i++] = o.type === 'build' && hut ? progress(hut) : 0;
  f[i++] = hut ? hut.tier / 5 : 0;
  f[i++] = o.type === 'work' && hut ? Math.min(2, pw.chop / toolNeed(hut.tier + 1)) / 2 : 0; // is his tool up to it?
  const rival = o.type === 'fight' ? o.ref : null, rec = rival && d.mem.rivals.get(rival.id);
  f[i++] = rival ? (rival.genes.size - d.genes.size) / 0.35 : 0;
  f[i++] = rival ? rival.energy / 100 : 0;
  f[i++] = rec && rec.lost > rec.won ? 1 : 0;
  f[i++] = rival && o.prize === 'food' ? 1 : 0;
  const other = o.type === 'fight' || o.type === 'mate' || o.type === 'teach' || (o.type === 'huddle' && !o.fire) ? o.ref : null;
  f[i++] = d.warmth;
  f[i++] = d.wet;
  f[i++] = daylight();
  f[i++] = sunHeight();
  f[i++] = d.longing;
  f[i++] = d.water / 100;
  f[i++] = other && other.colony === d.colony ? 1 : 0;              // same colony?
  const bio = BIOMES[biomeAt(d.x, d.z)];
  f[i++] = bio.heat; f[i++] = bio.cold; f[i++] = bio.damp;
  f[i++] = other && kin(d, other) ? 1 : 0;                                       // family?
  f[i++] = (o.type === 'huddle' && o.fire) || o.type === 'stoke' ? Math.min(1, o.ref.fuel / 300) : 0; // how lively the fire is
  if (i !== N_FEATURES) throw new Error(`features() filled ${i} inputs but N_FEATURES is ${N_FEATURES}`);
  return f;
}

const names = { fruit: 'Eat fruit', heard: 'Check the noise', explore: 'Explore', wander: 'Wander', idle: 'Rest a moment' };
function label(o) {
  if (o.type === 'bush') return 'Forage at ' + o.ref.t.name;
  if (o.type === 'sleep') return o.ref ? 'Nap by ' + o.ref.name : 'Nap here';
  if (o.type === 'mate') return 'Court ' + o.ref.name;
  if (o.type === 'shelter') return !o.ref ? 'Stay sheltered' : o.ref.name ? 'Shelter by ' + o.ref.name : 'Shelter in a hut';
  if (o.type === 'gather') return 'Pick up the ' + o.ref.name;
  if (o.type === 'combine') return 'Use it on the ' + o.ref.name;
  if (o.type === 'harvest') return 'Get branches from ' + o.ref.name;
  if (o.type === 'strip') return 'Get fibre from ' + o.ref.name;
  if (o.type === 'work') return `Raise a hut to tier ${o.ref.tier + 1}`;
  if (o.type === 'crack') return 'Crack a coconut';
  if (o.type === 'huddle') return o.fire ? 'Sit by the fire' : 'Huddle with ' + o.ref.name;
  if (o.type === 'stoke') return 'Feed the fire';
  if (o.type === 'teach') return 'Teach ' + o.ref.name;
  if (o.type === 'drink') return 'Drink at ' + o.ref.name;
  if (o.type === 'fight') return (o.prize === 'food' ? 'Chase off ' : 'Rob ') + o.ref.name;
  if (o.type === 'build') return o.ref ? (o.ref.tier >= 1 ? 'Stock or repair a hut' : 'Add to a hut') : 'Start a hut';
  return names[o.type];
}

const same = (o, a) => a && o.type === a.type && o.ref === a.ref;

// Returns { pick, opts } for a new option to start, or null to keep the current one.
// He decides when he has nothing to do, or when something happens (`force`:
// a thud, or the weather changing).
export function choose(d, force) {
  const a = d.act;
  if (a && (a.lock || !force)) return null;
  d.lastDecide = sim.time;
  const opts = options(d);
  for (const o of opts) { o.f = features(d, o); o.q = d.L.net.forward(o.f); }
  const top = opts.reduce((p, o) => o.q > p.q ? o : p);
  // A random try picks a kind of action first, so kinds with many options
  // (like picking up three different items) don't crowd out rare ones like courting.
  let best = top;
  if (Math.random() < exploreRate(d)) {
    const kinds = [...new Set(opts.map(o => o.type))], k = kinds[(Math.random() * kinds.length) | 0];
    const of = opts.filter(o => o.type === k);
    best = of[(Math.random() * of.length) | 0];
  }
  best.random = best !== top;
  d.L.lastOpts = opts.map(o => ({ label: label(o), q: o.q, picked: o === best })).sort((x, y) => y.q - x.q);
  return same(best, a) ? null : { pick: best, opts };
}
