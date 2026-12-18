// Camera orbit, taps on the world, and the footer buttons.
import { THREE } from './util.js';
import { camera, renderer } from './scene.js';
import { R, ground, freeNear } from './world.js';
import { S, sim } from './state.js';
import { resetMemory, learn } from './memory.js';
import { dodo } from './dodo-model.js';
import { dropFruit } from './fruit.js';
import { start } from './behaviour.js';
import { L, resetLearner } from './learner.js';

const cam = { yaw: 0.6, pitch: 0.55, dist: 15, fx: 0, fz: 0 };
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
    cam.dist = Math.min(40, Math.max(8, cam.dist * before / Math.max(1, Math.hypot(c.x - d.x, c.y - d.y))));
    moved += 10; return;
  }
  const dx = e.clientX - prev.x, dy = e.clientY - prev.y;
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  moved += Math.abs(dx) + Math.abs(dy);
  cam.yaw -= dx * 0.006;
  cam.pitch = Math.min(1.3, Math.max(0.15, cam.pitch + dy * 0.004));
});

const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
el.addEventListener('pointerup', e => {
  pointers.delete(e.pointerId);
  if (moved > 8 || pointers.size) return;
  ndc.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  if (ray.intersectObjects(dodo.children, true).length) {
    const asleep = S.act && S.act.type === 'sleep' && S.phase === 'do';
    start({ type: 'pet', x: null, lock: true, why: asleep ? 'Huh? Oh, a pat. Nice.' : 'Yay, a pat!' });
    return;
  }
  const hit = ray.intersectObject(ground)[0];
  if (hit && Math.hypot(hit.point.x, hit.point.z) < R - 1) dropFruit(hit.point.x, hit.point.z);
});
el.addEventListener('pointercancel', e => pointers.delete(e.pointerId));
el.addEventListener('wheel', e => { e.preventDefault(); cam.dist = Math.min(40, Math.max(8, cam.dist * (1 + e.deltaY * 0.001))); }, { passive: false });

document.getElementById('call').onclick = () => {
  const p = new THREE.Vector3(); camera.getWorldDirection(p);
  const t = freeNear(cam.fx - p.x * 3, cam.fz - p.z * 3);
  start({ type: 'call', x: t.x, z: t.z, stop: 0.4, run: true, lock: true, why: 'You called me? Coming!' });
};
const speeds = [1, 3, 8];
const speedBtn = document.getElementById('speed');
speedBtn.onclick = () => { sim.speed = speeds[(speeds.indexOf(sim.speed) + 1) % speeds.length]; speedBtn.textContent = 'Speed ×' + sim.speed; };
const modes = ['mixed', 'neural', 'instinct'], modeLabel = { mixed: 'mixed', neural: 'network', instinct: 'instinct' };
const modeBtn = document.getElementById('mode');
modeBtn.onclick = () => { L.mode = modes[(modes.indexOf(L.mode) + 1) % modes.length]; modeBtn.textContent = 'Brain: ' + modeLabel[L.mode]; };
// Wipes both what he knows and what his network has learned (the brain mode stays).
document.getElementById('forget').onclick = () => {
  resetMemory(); resetLearner(); L.lifeStart = sim.time; learn('Everything forgotten. Where am I?'); S.thought = 'Where am I?'; S.act = null;
};

// Camera follows the dodo softly.
export function updateCamera(dt) {
  cam.fx += (S.x * 0.6 - cam.fx) * dt * 1.2;
  cam.fz += (S.z * 0.6 - cam.fz) * dt * 1.2;
  camera.position.set(
    cam.fx + Math.sin(cam.yaw) * Math.cos(cam.pitch) * cam.dist,
    Math.sin(cam.pitch) * cam.dist,
    cam.fz + Math.cos(cam.yaw) * Math.cos(cam.pitch) * cam.dist
  );
  camera.lookAt(cam.fx, 0.8, cam.fz);
}
