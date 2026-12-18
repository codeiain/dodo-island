// The dodo's decision-making: list every option, score it, pick the best.
//
// Pure decision code: it reads the body (S), memory (M) and world, and returns
// the chosen option without acting on it (behaviour.js does that). This is the
// module to replace or extend with a neural network: an option's score `s`
// is currently a hand-written utility formula.
//
// Option shape: { type, x, z, stop, run, ref, why, s, ... }
//   type  'fruit' | 'heard' | 'bush' | 'explore' | 'wander' | 'sleep' | 'idle'
//   x, z  target to walk to (x = null to act where he stands)
//   stop  how close counts as arrived
//   run   run instead of walk
//   ref   the thing the option is about (fruit mesh, bush memory, palm)
//   why   the thought shown in the mind panel
//   s     score; highest wins
import { rand, spot, dist, avg } from './util.js';
import { S, sim } from './state.js';
import { R, cells, freeNear } from './world.js';
import { M, explored } from './memory.js';

// Expected berries on a remembered bush right now.
export function bushGuess(k) {
  if (k.fruitful) return Math.min(3, k.left + (sim.time - k.last) / k.rate);
  return k.v;
}

function nearestSeenFruit() {
  let best = null, bd = 1e9;
  for (const f of S.fruit) if (f.userData.seen) {
    const d = dist(f.position.x, f.position.z, S.x, S.z);
    if (d < bd) { bd = d; best = f; }
  }
  return best;
}

function exploreTarget() {
  let best = null, bs = 1e9;
  for (const c of cells) if (!M.seen.has(c.k) && !(c.avoid > sim.time)) {
    const s = dist(c.x, c.z, S.x, S.z) + Math.random() * 4;
    if (s < bs) { bs = s; best = c; }
  }
  return best;
}

// Where to sleep, based on how restful past naps were.
function napPlan() {
  const palms = [...M.known.values()].filter(k => k.t.kind === 'palm' && !(k.t.avoid > sim.time) && dist(k.t.x, k.t.z, S.x, S.z) < 6 + S.energy / 5);
  const palmQ = avg(M.naps.filter(n => n.palm).map(n => n.q));
  const openQ = avg(M.naps.filter(n => !n.palm).map(n => n.q));
  if (palms.length && openQ !== null && (palmQ === null || palmQ > openQ * 1.15)) {
    let p = palms[0].t;
    for (const k of palms) if (dist(k.t.x, k.t.z, S.x, S.z) < dist(p.x, p.z, S.x, S.z)) p = k.t;
    const a = Math.atan2(S.z - p.z, S.x - p.x);
    const spotP = freeNear(p.x + Math.cos(a) * 1.7, p.z + Math.sin(a) * 1.7);
    return { ...spotP, ref: p, why: palmQ === null
      ? `My last nap in the open wasn't great. Let's try the shade by ${p.name}.`
      : `Sleepy. Naps under palms are the best, so off to ${p.name}.` };
  }
  return { x: null, ref: null, why: openQ === null && palmQ === null ? 'So sleepy… I\'ll nap right here.' : 'Too sleepy to walk far. Napping here.' };
}

// Every option available right now, each with a score.
export function options() {
  const t = sim.time;
  const nf = 1 - S.food / 100, ns = 1 - S.energy / 100, opts = [];
  const fr = nearestSeenFruit();
  if (fr && !(fr.avoid > t)) opts.push({ type: 'fruit', ref: fr, x: fr.position.x, z: fr.position.z, stop: 0.85, run: nf > 0.3,
    s: 0.45 + nf, why: 'I can see fruit. Want it!' });
  if (S.heard) opts.push({ type: 'heard', x: S.heard.x, z: S.heard.z, stop: 1.2, run: M.trust > 0.6,
    s: 0.2 + M.trust * (0.4 + nf), why: M.trust > 0.6 ? 'A thud! That means fruit. Hurry!' : 'Something fell over there… what was it?' });
  let bestBush = 0;
  for (const k of M.known.values()) if (k.t.kind === 'bush') {
    const g = bushGuess(k), d = dist(k.t.x, k.t.z, S.x, S.z);
    bestBush = Math.max(bestBush, g);
    if (nf > 0.2 && g > 0.15 && !(k.avoid > t)) opts.push({ type: 'bush', ref: k, x: k.t.x, z: k.t.z, stop: k.t.r + 1.1, run: nf > 0.75,
      s: 0.05 + nf * 1.2 * Math.min(1, g / 1.5) - d / 60,
      why: !k.visits ? `Hungry. Haven't checked ${k.t.name} yet. Berries?`
        : k.fruitful ? `Hungry. ${k.t.name} should have about ${g.toFixed(1)} berries by now.`
        : `Maybe ${k.t.name} has berries this time?` });
  }
  const u = 1 - explored();
  const c = u > 0.01 && exploreTarget();
  if (c) {
    opts.push({ type: 'explore', cell: c, x: c.x, z: c.z, stop: 0.4,
      s: 0.12 + 0.6 * u * (1 - ns) + (bestBush < 0.5 ? nf * 0.5 : 0),
      why: nf > 0.5 ? 'Hungry, and I don\'t know where food is. Better search.' : 'What\'s over there? I\'ve never been.' });
  } else {
    const w = freeNear(...spot(0, R - 2));
    opts.push({ type: 'wander', x: w.x, z: w.z, stop: 0.4, s: 0.15, why: 'Strolling around my island.' });
  }
  if (ns > 0.3) opts.push({ type: 'sleep', ...napPlan(), stop: 0.4, s: ns * 1.2 - 0.1 + (S.energy < 15 ? 0.5 : 0) - (nf > 0.75 ? 0.4 : 0) });
  opts.push({ type: 'idle', x: null, s: 0.12, dur: rand(2, 4), why: 'Just looking around.' });
  return opts;
}

// Returns a new option to start, or null to keep doing the current one.
export function choose(force) {
  const a = S.act;
  if (a && a.lock && !force) return null;
  S.lastDecide = sim.time;
  const opts = options();
  // Small bonus for sticking with the current plan, so he doesn't dither.
  if (a) for (const o of opts) if (o.type === a.type && o.ref === a.ref) {
    const s = o.s + 0.15;
    if (a.type === 'explore' || a.type === 'wander' || a.type === 'idle') Object.assign(o, a);
    o.s = s;
  }
  const best = opts.reduce((p, o) => o.s > p.s ? o : p);
  return !a || best.type !== a.type || best.ref !== a.ref ? best : null;
}
