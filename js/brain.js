// A dodo's decision-making: list every option, value it, pick one.
//
// Pure decision code: it reads the dodo, its memory and the world, and returns
// the chosen option without acting on it (behaviour.js does that).
// Each option has two values:
//   s  instinct: a hand-written utility formula
//   q  learned: the neural network's estimate of future reward (learner.js)
// In mixed mode he follows instinct at first and hands decisions to the
// network as it gains experience.
//
// Option shape: { type, x, z, stop, run, ref, why, s, ... }
//   type  'fruit' | 'heard' | 'bush' | 'explore' | 'wander' | 'sleep' | 'idle' | 'mate'
//   x, z  target to walk to (x = null to act where he stands)
//   stop  how close counts as arrived
//   run   run instead of walk
//   ref   the thing the option is about (fruit mesh, bush memory, cell, palm, partner)
//   why   the thought shown in the mind panel
//   s     instinct score
//   f, q  network features and value
//   by    'instinct' or 'net': who picked it
import { rand, spot, dist, avg } from './util.js';
import { sim } from './state.js';
import { R, cells, freeNear } from './world.js';
import { explored, avoided } from './memory.js';
import { TYPES, N_FEATURES, instinctShare } from './learner.js';
import { canMate } from './colony.js';

// Expected berries on a remembered bush right now.
export function bushGuess(k) {
  if (k.fruitful) return Math.min(3, k.left + (sim.time - k.last) / k.rate);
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

// Nearest dodo he can see that is also ready to mate.
function partner(d) {
  let best = null, bd = 1e9;
  for (const o of sim.colony) if (o !== d && canMate(o) && !avoided(d, o)) {
    const dd = dist(o.x, o.z, d.x, d.z);
    if (dd < d.genes.sight * 2 && dd < bd) { bd = dd; best = o; }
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

// Every option available right now, each with an instinct score.
export function options(d) {
  const m = d.mem;
  const nf = 1 - d.food / 100, ns = 1 - d.energy / 100, opts = [];
  const fr = nearestSeenFruit(d);
  if (fr) opts.push({ type: 'fruit', ref: fr, x: fr.position.x, z: fr.position.z, stop: 0.85, run: nf > 0.3,
    s: 0.45 + nf, why: 'I can see fruit. Want it!' });
  if (d.heard) opts.push({ type: 'heard', x: d.heard.x, z: d.heard.z, stop: 1.2, run: m.trust > 0.6,
    s: 0.2 + m.trust * (0.4 + nf), why: m.trust > 0.6 ? 'A thud! That means fruit. Hurry!' : 'Something fell over there… what was it?' });
  let bestBush = 0;
  for (const k of m.known.values()) if (k.t.kind === 'bush') {
    const g = bushGuess(k), dd = dist(k.t.x, k.t.z, d.x, d.z);
    bestBush = Math.max(bestBush, g);
    // Offered whenever a bush might have berries; instinct only rates it when hungry.
    if (g > 0.15 && !avoided(d, k)) opts.push({ type: 'bush', ref: k, x: k.t.x, z: k.t.z, stop: k.t.r + 1.1, run: nf > 0.75,
      s: nf > 0.2 ? 0.05 + nf * 1.2 * Math.min(1, g / 1.5) - dd / 60 : -1,
      why: !k.visits ? `Hungry. Haven't checked ${k.t.name} yet. Berries?`
        : k.fruitful ? `Hungry. ${k.t.name} should have about ${g.toFixed(1)} berries by now.`
        : `Maybe ${k.t.name} has berries this time?` });
  }
  const u = 1 - explored(d);
  const c = u > 0.01 && exploreTarget(d);
  if (c) {
    opts.push({ type: 'explore', cell: c, ref: c, x: c.x, z: c.z, stop: 0.4,
      s: 0.12 + 0.6 * u * (1 - ns) + (bestBush < 0.5 ? nf * 0.5 : 0),
      why: nf > 0.5 ? 'Hungry, and I don\'t know where food is. Better search.' : 'What\'s over there? I\'ve never been.' });
  } else {
    const w = freeNear(...spot(0, R - 2));
    opts.push({ type: 'wander', x: w.x, z: w.z, stop: 0.4, s: 0.15, why: 'Strolling around my island.' });
  }
  // Offered whenever he isn't fully rested; instinct only rates it once he's fairly tired.
  if (d.energy < 90) opts.push({ type: 'sleep', ...napPlan(d), stop: 0.4,
    s: ns > 0.3 ? ns * 1.2 - 0.1 + (d.energy < 15 ? 0.5 : 0) - (nf > 0.75 ? 0.4 : 0) : -1 });
  if (canMate(d)) {
    const p = partner(d);
    if (p) opts.push({ type: 'mate', ref: p, x: p.x, z: p.z, stop: 1.4,
      s: 0.5 + (d.food > 80 ? 0.1 : 0) - dist(p.x, p.z, d.x, d.z) / 80, why: `${p.name} looks like a fine match.` });
  }
  opts.push({ type: 'idle', x: null, s: 0.12, dur: rand(2, 4), why: 'Just looking around.' });
  return opts;
}

// Network inputs for one option: which kind it is, his needs, and facts about it.
function features(d, o) {
  const f = new Float32Array(N_FEATURES);
  f[TYPES.indexOf(o.type)] = 1;
  let i = TYPES.length;
  f[i++] = d.food / 100;
  f[i++] = d.energy / 100;
  f[i++] = o.x == null ? 0 : dist(o.x, o.z, d.x, d.z) / 20;
  f[i++] = o.type === 'bush' ? bushGuess(o.ref) / 3 : 0;
  f[i++] = o.type === 'bush' && o.ref.visits ? 1 : 0;
  f[i++] = o.run ? 1 : 0;
  f[i++] = o.type === 'sleep' && o.ref ? 1 : 0;
  f[i++] = d.mem.trust;
  f[i++] = explored(d);
  return f;
}

const names = { fruit: 'Eat fruit', heard: 'Check the noise', explore: 'Explore', wander: 'Wander', idle: 'Rest a moment' };
function label(o) {
  if (o.type === 'bush') return 'Forage at ' + o.ref.t.name;
  if (o.type === 'sleep') return o.ref ? 'Nap by ' + o.ref.name : 'Nap here';
  if (o.type === 'mate') return 'Court ' + o.ref.name;
  return names[o.type];
}

const same = (o, a) => a && o.type === a.type && o.ref === a.ref;

// Returns { pick, opts } for a new option to start, or null to keep the current one.
// Periodic re-checks (not forced) only revisit instinct-led actions; once the
// network commits to something he sees it through unless something happens.
export function choose(d, force) {
  const a = d.act;
  if (a && a.lock && !force) return null;
  const periodic = a && !force;
  if (periodic && a.by === 'net') return null;
  d.lastDecide = sim.time;
  const opts = options(d);
  for (const o of opts) { o.f = features(d, o); o.q = d.L.net.forward(o.f); }

  let best;
  if (periodic || Math.random() < instinctShare(d)) {
    // Instinct, with a small bonus for sticking with the current plan so he doesn't dither.
    if (a) for (const o of opts) if (same(o, a)) {
      const s = o.s + 0.15, f = o.f, q = o.q;
      if (a.type === 'explore' || a.type === 'wander' || a.type === 'idle') Object.assign(o, a);
      Object.assign(o, { s, f, q });
    }
    best = opts.reduce((p, o) => o.s > p.s ? o : p);
    best.by = 'instinct';
  } else {
    // Network: best predicted value, with an occasional random try (5%) to keep learning.
    best = Math.random() < 0.05 ? opts[(Math.random() * opts.length) | 0] : opts.reduce((p, o) => o.q > p.q ? o : p);
    best.by = 'net';
  }
  d.L.lastOpts = opts.map(o => ({ label: label(o), q: o.q, picked: o === best })).sort((x, y) => y.q - x.q);
  return same(best, a) ? null : { pick: best, opts };
}
