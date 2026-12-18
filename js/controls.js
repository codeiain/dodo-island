// Camera orbit, taps on the world, the roster, and the footer buttons.
import { THREE } from './util.js';
import { camera, renderer } from './scene.js';
import { R, ground, freeNear } from './world.js';
import { sim, events } from './state.js';
import { dropFruit } from './fruit.js';
import { start, asleep } from './behaviour.js';
import { foundColony, addDodo } from './colony.js';
import { CAP } from './state.js';
import { weather, KINDS, ORDER, setWeather } from './weather.js';

export const cam = { yaw: 0.6, pitch: 0.6, dist: 20, fx: 0, fz: 0 };
let moved = 0;
const pointers = new Map();
const el = renderer.domElement;

el.addEventListener('pointerdown', e => { el.setPointerCapture(e.pointerId); pointers.set(e.pointerId, { x: e.clientX, y: e.clientY }); moved = 0; });
el.addEventListener('pointermove', e => {
  if (!pointers.has(e.pointerId)) return;
  const prev = pointers.get(e.pointerId);
  if (pointers.size === 2) { // pinch zoom
    const [p1, p2] = [...pointers.values()];
    const before = Math.hypot(p1.x - p2.x, p1.y - p2.y);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const [c, d] = [...pointers.values()];
    cam.dist = Math.min(80, Math.max(8, cam.dist * before / Math.max(1, Math.hypot(c.x - d.x, c.y - d.y))));
    moved += 10; return;
  }
  const dx = e.clientX - prev.x, dy = e.clientY - prev.y;
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  moved += Math.abs(dx) + Math.abs(dy);
  cam.yaw -= dx * 0.006;
  cam.pitch = Math.min(1.4, Math.max(0.15, cam.pitch + dy * 0.004));
});

// Tap a dodo to follow it (and give it a pat); tap the ground to drop fruit.
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
el.addEventListener('pointerup', e => {
  pointers.delete(e.pointerId);
  if (moved > 8 || pointers.size) return;
  ndc.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  let hitDodo = null, best = Infinity;
  for (const d of sim.colony) {
    const h = ray.intersectObject(d.model.group, true)[0];
    if (h && h.distance < best) { best = h.distance; hitDodo = d; }
  }
  if (hitDodo) {
    sim.selected = hitDodo;
    if (!(hitDodo.act && hitDodo.act.type === 'court')) start(hitDodo, { type: 'pet', x: null, lock: true, why: asleep(hitDodo) ? 'Huh? Oh, a pat. Nice.' : 'Yay, a pat!' });
    return;
  }
  const hit = ray.intersectObject(ground)[0];
  if (hit && Math.hypot(hit.point.x, hit.point.z) < R - 1) dropFruit(hit.point.x, hit.point.z);
});
el.addEventListener('pointercancel', e => pointers.delete(e.pointerId));
el.addEventListener('wheel', e => { e.preventDefault(); cam.dist = Math.min(80, Math.max(8, cam.dist * (1 + e.deltaY * 0.001))); }, { passive: false });

document.getElementById('roster').addEventListener('click', e => {
  const b = e.target.closest('button[data-id]');
  if (b) sim.selected = sim.colony.find(d => d.id === +b.dataset.id) || sim.selected;
});

document.getElementById('call').onclick = () => {
  const d = sim.selected;
  if (!d) return;
  const p = new THREE.Vector3(); camera.getWorldDirection(p);
  const t = freeNear(cam.fx - p.x * 3, cam.fz - p.z * 3);
  start(d, { type: 'call', x: t.x, z: t.z, stop: 0.4, run: true, lock: true, why: 'You called me? Coming!' });
};
const speeds = [1, 3, 8, 20];
const speedBtn = document.getElementById('speed');
speedBtn.onclick = () => { sim.speed = speeds[(speeds.indexOf(sim.speed) + 1) % speeds.length]; speedBtn.textContent = 'Speed ×' + sim.speed; };
// Weather: one button per kind, plus Auto (changes by itself every 1–3 minutes).
const wx = document.getElementById('weather');
wx.innerHTML = ORDER.map(k => `<button data-w="${k}">${KINDS[k].label}</button>`).join('') + '<button data-w="auto">Auto</button>';
function showWeather() {
  for (const b of wx.children) b.setAttribute('aria-pressed', b.dataset.w === 'auto' ? weather.auto : !weather.auto && b.dataset.w === weather.kind);
}
wx.addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.w === 'auto') { weather.auto = !weather.auto; weather.nextChange = sim.time; }
  else { weather.auto = false; setWeather(b.dataset.w); }
  showWeather();
});
showWeather();
// Start over with four new random founders.
// Add a dodo where you're looking, and follow it.
const addBtn = document.getElementById('add');
addBtn.onclick = () => {
  const d = addDodo(cam.fx, cam.fz);
  if (d) { sim.selected = d; return; }
  addBtn.textContent = `Island full (${CAP})`;
  setTimeout(() => { addBtn.textContent = 'Add dodo'; }, 2000);
};
document.getElementById('forget').onclick = () => { events.length = 0; foundColony(); };

// Camera follows the selected dodo softly.
export function updateCamera(dt) {
  const d = sim.selected;
  if (d) {
    cam.fx += (d.x - cam.fx) * dt * 1.5;
    cam.fz += (d.z - cam.fz) * dt * 1.5;
  }
  camera.position.set(
    cam.fx + Math.sin(cam.yaw) * Math.cos(cam.pitch) * cam.dist,
    Math.sin(cam.pitch) * cam.dist,
    cam.fz + Math.cos(cam.yaw) * Math.cos(cam.pitch) * cam.dist
  );
  camera.lookAt(cam.fx, 0.8, cam.fz);
}
