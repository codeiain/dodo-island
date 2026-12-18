// What each dodo knows and has learned in its own life, and how it perceives the world.
// Memories are not inherited: every chick starts out knowing nothing about the island.
import { dist } from './util.js';
import { sim } from './state.js';
import { cells, cellsNear, thingsNear } from './world.js';
import { effects } from './weather.js';
import { shelters } from './crafts.js';
import { capabilities } from './genes.js';

export function newMemory() {
  return {
    known: new Map(), // thing id -> { t, v, visits, fruitful, left, last, rate }
    seen: new Set(),  // exploration cell keys
    naps: [],         // { x, z, palm, q } where q = energy gained per second
    trust: 0.15,      // belief that a thud from the sky means fruit
    log: [],          // latest things learned, newest first
    ateFruit: 0,
    avoid: new Map(), // target object -> time until which it's given up on
    huts: new Set(),  // ids of huts he has seen
    poisonous: new Set(), // ids of bushes whose berries made him (or someone he saw) sick
    // Building know-how: what adding each kind of part to a shelter has done, in his experience (and what he
    // was taught): positive if it made shelters stand or get better, negative if it made them fall in.
    partValue: { pole: 0, tie: 0, block: 0, cover: 0 },
    rivals: new Map(), // dodo id -> { won, lost }: fights with that dodo
    skills: new Map(), // skill -> experiences that taught it (learned himself or taught by others)
  };
}

export const explored = d => d.mem.seen.size / cells.length;
export const avoided = (d, o) => (d.mem.avoid.get(o) || 0) > sim.time;
export const avoid = (d, o, secs) => d.mem.avoid.set(o, sim.time + secs);

export function learn(d, msg) {
  const log = d.mem.log;
  if (log.includes(msg)) return;
  log.unshift(msg);
  log.length = Math.min(log.length, 5);
}

// Mark nearby cells, landmarks and fruit as known.
export function perceive(d) {
  const m = d.mem, s = d.genes.sight * effects(d).sight; // rain and storms cut visibility
  for (const c of cellsNear(d.x, d.z, s)) m.seen.add(c.k);
  // A nose (a body part) smells berry bushes beyond what he can see: up to 6 m further.
  const smell = 6 * capabilities(d.genes).nose;
  for (const t of thingsNear(d.x, d.z, s + smell)) if (!m.known.has(t.id) && dist(t.x, t.z, d.x, d.z) < s + t.r + (t.kind === 'bush' ? smell : 0)) {
    m.known.set(t.id, { t, v: 1, visits: 0, fruitful: false, left: 0, last: 0, rate: 40 });
    learn(d, 'Found ' + t.name);
  }
  for (const h of shelters) if (!m.huts.has(h.id) && dist(h.x, h.z, d.x, d.z) < s) { m.huts.add(h.id); if (h.tier >= 1) learn(d, 'Found a hut'); }
  for (const f of sim.fruit) if (f.landed && dist(f.x, f.z, d.x, d.z) < s) f.seenBy.add(d.id);
}
