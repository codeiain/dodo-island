// What the dodo knows and has learned, and how he perceives the world.
import { dist } from './util.js';
import { S, SIGHT } from './state.js';
import { things, cells } from './world.js';

// M is mutated in place (never reassigned) so every module keeps the same reference.
export const M = {};
export function resetMemory() {
  Object.assign(M, {
    known: new Map(), // thing id -> { t, v, visits, fruitful, left, last, rate, avoid }
    seen: new Set(),  // exploration cell keys
    naps: [],         // { x, z, palm, q } where q = energy gained per second
    trust: 0.15,      // belief that a thud from the sky means fruit
    log: [],          // latest things learned, newest first
    ateFruit: 0,
  });
}
resetMemory();

export const explored = () => M.seen.size / cells.length;

export function learn(msg) {
  if (M.log.includes(msg)) return;
  M.log.unshift(msg);
  M.log.length = Math.min(M.log.length, 5);
}

// Mark nearby cells, landmarks and fruit as known.
export function perceive() {
  for (const c of cells) if (!M.seen.has(c.k) && dist(c.x, c.z, S.x, S.z) < SIGHT) M.seen.add(c.k);
  for (const t of things) if (!M.known.has(t.id) && dist(t.x, t.z, S.x, S.z) < SIGHT + t.r) {
    M.known.set(t.id, { t, v: 1, visits: 0, fruitful: false, left: 0, last: 0, rate: 40 });
    learn('Found ' + t.name);
  }
  for (const f of S.fruit) if (f.userData.landed && !f.userData.seen && dist(f.position.x, f.position.z, S.x, S.z) < SIGHT) f.userData.seen = true;
}
