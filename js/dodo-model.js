// The dodo's 3D body and its per-frame animation pose.
import { THREE } from './util.js';
import { scene, mesh } from './scene.js';

// ---- Body ----
export const dodo = new THREE.Group();
const body = new THREE.Group(); dodo.add(body);
const grey = 0x8b8f9c, light = 0xc9cbd3, beakC = 0xd9c35a, legC = 0xe7b23a;

const torso = mesh(new THREE.SphereGeometry(0.7, 12, 10), grey);
torso.scale.set(1, 0.9, 1.15); torso.position.y = 0.95; body.add(torso);
const belly = mesh(new THREE.SphereGeometry(0.55, 10, 8), light);
belly.position.set(0, 0.82, 0.35); body.add(belly);
// tail tuft
for (let i = -1; i <= 1; i++) {
  const t = mesh(new THREE.ConeGeometry(0.14, 0.55, 5), 0xf2efe6);
  t.position.set(i * 0.15, 1.25, -0.8); t.rotation.x = -2.3 + Math.abs(i) * 0.2; t.rotation.z = i * 0.4; body.add(t);
}
// wings
const wings = [];
for (const s of [-1, 1]) {
  const w = mesh(new THREE.SphereGeometry(0.32, 8, 6), 0x737785);
  w.scale.set(0.35, 0.8, 1.2); w.position.set(s * 0.66, 1.0, -0.05);
  w.geometry.translate(0, -0.2, 0);
  body.add(w); wings.push(w);
}
// head
const head = new THREE.Group(); head.position.set(0, 1.55, 0.55); body.add(head);
const neck = mesh(new THREE.CylinderGeometry(0.25, 0.35, 0.6, 8), grey);
neck.position.set(0, -0.25, -0.1); neck.rotation.x = 0.4; head.add(neck);
const skull = mesh(new THREE.SphereGeometry(0.36, 10, 8), grey); head.add(skull);
const face = mesh(new THREE.SphereGeometry(0.3, 10, 8), 0xe8d9b0);
face.position.set(0, 0, 0.12); face.scale.set(1.05, 0.9, 1); head.add(face);
const beak = mesh(new THREE.ConeGeometry(0.2, 0.7, 6), beakC);
beak.rotation.x = Math.PI / 2; beak.position.set(0, -0.05, 0.55); beak.scale.set(1, 1, 1.2); head.add(beak);
const hook = mesh(new THREE.SphereGeometry(0.14, 6, 5), 0x6b5a2a);
hook.position.set(0, -0.08, 0.86); hook.scale.set(0.9, 0.8, 1); head.add(hook);
const eyes = [];
for (const s of [-1, 1]) {
  const e = mesh(new THREE.SphereGeometry(0.07, 6, 5), 0x1a1a1a, false);
  e.position.set(s * 0.25, 0.08, 0.22); head.add(e); eyes.push(e);
  const shine = mesh(new THREE.SphereGeometry(0.025, 4, 3), 0xffffff, false);
  shine.position.set(s * 0.28, 0.11, 0.26); head.add(shine);
}
// legs
const legs = [];
for (const s of [-1, 1]) {
  const leg = new THREE.Group(); leg.position.set(s * 0.28, 0.5, 0.05);
  const shin = mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.5, 6), legC);
  shin.position.y = -0.25; leg.add(shin);
  for (let t = -1; t <= 1; t++) {
    const toe = mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.28, 4), legC);
    toe.rotation.x = Math.PI / 2; toe.rotation.z = t * 0.5;
    toe.position.set(t * 0.07, -0.48, 0.1); leg.add(toe);
  }
  dodo.add(leg); legs.push(leg);
}
// Zzz bubble for naps
const zzz = document.createElement('canvas'); zzz.width = zzz.height = 128;
{ const c = zzz.getContext('2d'); c.font = '600 72px Fredoka, sans-serif'; c.fillStyle = '#fff'; c.strokeStyle = '#3a8aa3'; c.lineWidth = 6; c.strokeText('z', 30, 90); c.fillText('z', 30, 90); c.font = '600 44px Fredoka, sans-serif'; c.strokeText('z', 80, 48); c.fillText('z', 80, 48); }
const zSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(zzz), transparent: true }));
zSprite.scale.set(0.9, 0.9, 1); zSprite.visible = false; scene.add(zSprite);

dodo.scale.setScalar(1.1);
scene.add(dodo);

const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

// Pose the model from the body state. dt is real seconds; speed is the sim speed.
export function pose(S, dt, speed) {
  S.animT += dt;
  let walkPhase = 0, bob = 0, headPitch = 0, wingFlap = 0, crouch = 0;
  const an = S.anim;
  if (an === 'walk' || an === 'run') {
    walkPhase = S.animT * (an === 'run' ? 16 : 10) * Math.sqrt(speed);
    bob = Math.abs(Math.sin(walkPhase)) * 0.08;
    wingFlap = an === 'run' ? Math.sin(S.animT * 30) * 0.5 : 0;
  } else if (an === 'idle') {
    headPitch = Math.sin(S.animT * 0.8) * 0.15;
    head.rotation.y = Math.sin(S.animT * 0.6) * 0.5;
  } else if (an === 'peck' || an === 'eat') {
    headPitch = Math.max(0, Math.sin(S.animT * (an === 'eat' ? 10 : 9))) * 1.0; crouch = 0.1;
  } else if (an === 'sleep') {
    crouch = 0.35; headPitch = 0.6;
  } else if (an === 'hop') {
    bob = Math.abs(Math.sin(S.animT * 8)) * 0.5;
    wingFlap = Math.sin(S.animT * 35) * 0.8;
  }
  if (an !== 'idle') head.rotation.y *= 0.9;
  if (reduceMotion) { bob *= 0.3; wingFlap *= 0.3; }
  zSprite.visible = an === 'sleep';
  zSprite.position.set(S.x + 0.3, 2.2 + Math.sin(S.animT * 2) * 0.1, S.z);

  dodo.position.set(S.x, bob, S.z);
  dodo.rotation.y = S.dir;
  body.position.y = -crouch;
  body.rotation.z = Math.sin(walkPhase) * 0.08;
  head.rotation.x = headPitch;
  legs[0].rotation.x = Math.sin(walkPhase) * 0.6;
  legs[1].rotation.x = -Math.sin(walkPhase) * 0.6;
  legs.forEach(l => l.scale.y = 1 - crouch * 1.2);
  wings[0].rotation.z = -0.1 - Math.max(0, wingFlap);
  wings[1].rotation.z = 0.1 + Math.max(0, wingFlap);
  const closed = an === 'sleep' || (S.animT % 4 < 0.12);
  eyes.forEach(e => e.scale.y = closed ? 0.15 : 1);
}
