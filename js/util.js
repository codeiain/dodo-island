// Small shared helpers.
export const THREE = globalThis.THREE;

export const rand = (a, b) => a + Math.random() * (b - a);
export const dist = (ax, az, bx, bz) => Math.hypot(ax - bx, az - bz);
export const avg = a => a.length ? a.reduce((s, v) => s + v, 0) / a.length : null;
export const esc = s => String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);

// A seeded random number generator (mulberry32): the same seed gives the same island every time.
export function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Random point in a ring around the island centre.
export function spot(minR, maxR) {
  const a = rand(0, Math.PI * 2), r = rand(minR, maxR);
  return [Math.cos(a) * r, Math.sin(a) * r];
}
