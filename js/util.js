// Small shared helpers.
export const THREE = globalThis.THREE;

export const rand = (a, b) => a + Math.random() * (b - a);
export const dist = (ax, az, bx, bz) => Math.hypot(ax - bx, az - bz);
export const avg = a => a.length ? a.reduce((s, v) => s + v, 0) / a.length : null;
export const esc = s => String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);

// Random point in a ring around the island centre.
export function spot(minR, maxR) {
  const a = rand(0, Math.PI * 2), r = rand(minR, maxR);
  return [Math.cos(a) * r, Math.sin(a) * r];
}
