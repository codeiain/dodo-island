// What each dodo knows and has learned in its own life, and how it perceives the world.
// Memories are not inherited: every chick starts out knowing nothing about the island.
import { dist } from './util.js';
import { sim } from './state.js';
import { things, cells } from './world.js';
import { effects } from './weather.js';
import { shelters } from './crafts.js';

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
  for (const c of cells) if (!m.seen.has(c.k) && Math.abs(c.x - d.x) < s && Math.abs(c.z - d.z) < s && dist(c.x, c.z, d.x, d.z) < s) m.seen.add(c.k);
  for (const t of things) if (!m.known.has(t.id) && dist(t.x, t.z, d.x, d.z) < s + t.r) {
    m.known.set(t.id, { t, v: 1, visits: 0, fruitful: false, left: 0, last: 0, rate: 40 });
    learn(d, 'Found ' + t.name);
  }
  for (const h of shelters) if (!m.huts.has(h.id) && dist(h.x, h.z, d.x, d.z) < s) { m.huts.add(h.id); if (h.tier >= 1) learn(d, 'Found a hut'); }
  for (const f of sim.fruit) if (f.userData.landed && dist(f.position.x, f.position.z, d.x, d.z) < s) f.userData.seenBy.add(d.id);
}
