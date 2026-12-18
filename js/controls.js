// Camera orbit, taps on the world, the roster, and the footer buttons.
import { THREE } from './util.js';
import { camera, renderer } from './scene.js';
import { R, ground, freeNear } from './world.js';
import { sim, events } from './state.js';
import { dropFruit } from './fruit.js';
import { start, asleep } from './behaviour.js';
import { foundColony, addDodo } from './colony.js';
import { save, clearSave } from './save.js';
import { viewing, cmd, select, server } from './viewer.js';

// The camera starts free (it doesn't follow anyone) so you can watch a group. Tapping a dodo, or picking one in
// the Colony panel, follows it; Esc, the "Stop following" button or moving with the keys stops.
export const cam = { yaw: 0.6, pitch: 0.6, dist: 20, fx: 0, fz: 0, follow: false };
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
    cam.follow = true;
    if (viewing()) { select(hitDodo); cmd({ cmd: 'pet', id: hitDodo.id }); return; } // (on the server)
    sim.selected = hitDodo;
    if (!(hitDodo.act && hitDodo.act.type === 'court')) start(hitDodo, { type: 'pet', x: null, lock: true, why: asleep(hitDodo) ? 'Huh? Oh, a pat. Nice.' : 'Yay, a pat!' });
    return;
  }
  const hit = ray.intersectObject(ground)[0];
  if (hit && Math.hypot(hit.point.x, hit.point.z) < R - 1) {
    if (viewing()) cmd({ cmd: 'fruit', x: hit.point.x, z: hit.point.z }); else dropFruit(hit.point.x, hit.point.z);
  }
});
el.addEventListener('pointercancel', e => pointers.delete(e.pointerId));
el.addEventListener('wheel', e => { e.preventDefault(); cam.dist = Math.min(80, Math.max(8, cam.dist * (1 + e.deltaY * 0.001))); }, { passive: false });

document.getElementById('roster').addEventListener('click', e => {
  const b = e.target.closest('button[data-id]');
  if (b) { const d = sim.colony.find(d => d.id === +b.dataset.id); if (d) { if (viewing()) select(d); else sim.selected = d; } cam.follow = true; }
});

document.getElementById('call').onclick = () => {
  const d = sim.selected;
  if (!d) return;
  const p = new THREE.Vector3(); camera.getWorldDirection(p);
  const t = freeNear(cam.fx - p.x * 3, cam.fz - p.z * 3);
  if (viewing()) return cmd({ cmd: 'call', id: d.id, x: t.x, z: t.z });
  start(d, { type: 'call', x: t.x, z: t.z, stop: 0.4, run: true, lock: true, why: 'You called me? Coming!' });
};
// ×100 and ×1000 run as fast as the computer allows: the button shows the speed actually reached.
// On a server there's also "max": as fast as it can go, all the time (the best setting for long runs).
const speeds = [1, 3, 8, 20, 100, 1000], serverSpeeds = [1, 3, 8, 20, 100, 1000, 'max'];
const speedBtn = document.getElementById('speed');
speedBtn.onclick = () => {
  if (viewing()) { const next = serverSpeeds[(serverSpeeds.indexOf(server.speed === 'max' ? 'max' : +server.speed) + 1) % serverSpeeds.length]; server.speed = next; cmd({ cmd: 'speed', speed: next }); showSpeed(); return; }
  sim.speed = speeds[(speeds.indexOf(sim.speed) + 1) % speeds.length]; sim.actualSpeed = sim.speed; showSpeed();
};
export function showSpeed() {
  if (viewing()) {
    const real = Math.round(server.actual);
    speedBtn.textContent = (server.speed === 'max' ? 'Speed max' : 'Speed ×' + server.speed) + (real && (server.speed === 'max' || real < +server.speed * 0.9) ? ` (×${real})` : '');
    return;
  }
  const real = Math.round(sim.actualSpeed || sim.speed);
  speedBtn.textContent = 'Speed ×' + sim.speed + (sim.speed >= 20 && real < sim.speed * 0.9 ? ` (really ×${real})` : '');
}
// Add a dodo where you're looking, and follow it.
const addBtn = document.getElementById('add');
addBtn.onclick = async () => {
  if (viewing()) { const r = await cmd({ cmd: 'add', x: cam.fx, z: cam.fz }); if (r.id) pendingSelect = r.id; cam.follow = true; return; }
  sim.selected = addDodo(cam.fx, cam.fz); cam.follow = true;
};
// (A dodo added on the server appears with the next update; select it then.)
let pendingSelect = 0;
export function selectPending() { if (pendingSelect) { const d = sim.colony.find(o => o.id === pendingSelect); if (d) { select(d); pendingSelect = 0; } } }
// Stop following: the camera stays where it is (the dodo stays selected, so its mind panel still shows).
const unfollowBtn = document.getElementById('unfollow');
unfollowBtn.onclick = () => { cam.follow = false; };
export function showFollow() {
  unfollowBtn.hidden = !(cam.follow && sim.selected);
  if (!unfollowBtn.hidden) unfollowBtn.textContent = `Stop following ${sim.selected.name}`;
}

// New colony: deletes the save and starts again from day 1 (same island), after asking.
document.getElementById('forget').onclick = async () => {
  if (!confirm('Start a new colony from day 1?\n\nThis deletes your saved island: every dodo, shelter, farm and everything that has happened.' + (viewing() ? '\n\n(It restarts the island on the server, for everyone watching.)' : ''))) return;
  if (viewing()) { cam.follow = false; sim.selected = null; return cmd({ cmd: 'new' }); }
  await clearSave();
  events.length = 0; foundColony(); cam.follow = false;
  await save();
};

// Camera follows the selected dodo softly.
// Keyboard: W/A/S/D or arrows move around the island (relative to where the
// camera faces), Shift goes faster, Q/E turn. Moving stops following a dodo;
// tapping one (or picking it in the colony list) follows again.
const keys = new Set();
const MOVE = { KeyW: [0, 1], ArrowUp: [0, 1], KeyS: [0, -1], ArrowDown: [0, -1], KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0] };
addEventListener('keydown', e => {
  if (e.target.closest && e.target.closest('input, textarea, select')) return;
  if (e.key === 'Escape') { cam.follow = false; return; }
  if (MOVE[e.code] || e.code === 'KeyQ' || e.code === 'KeyE') { keys.add(e.code); e.preventDefault(); }
  if (e.key === 'Shift') keys.add('Shift');
});
addEventListener('keyup', e => { keys.delete(e.code); if (e.key === 'Shift') keys.delete('Shift'); });
addEventListener('blur', () => keys.clear());

export function updateCamera(dt) {
  let mx = 0, mz = 0;
  for (const k of keys) if (MOVE[k]) { mx += MOVE[k][0]; mz += MOVE[k][1]; }
  if (keys.has('KeyQ')) cam.yaw += dt * 1.6;
  if (keys.has('KeyE')) cam.yaw -= dt * 1.6;
  if (mx || mz) {
    cam.follow = false;
    const speed = (keys.has('Shift') ? 40 : 15) * dt / Math.hypot(mx, mz);
    // Forward is from the camera towards where it looks; right is across.
    const fx = -Math.sin(cam.yaw), fz = -Math.cos(cam.yaw), rx = Math.cos(cam.yaw), rz = -Math.sin(cam.yaw);
    cam.fx += (fx * mz + rx * mx) * speed;
    cam.fz += (fz * mz + rz * mx) * speed;
    const r = Math.hypot(cam.fx, cam.fz), lim = R + 10; // stay over the island
    if (r > lim) { cam.fx *= lim / r; cam.fz *= lim / r; }
  }
  const d = sim.selected;
  if (d && cam.follow) {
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
