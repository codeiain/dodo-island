// A dodo's 3D body (coloured by its genes) and its per-frame animation pose.
import { THREE } from './util.js';
import { scene, mesh } from './scene.js';
import { itemMesh } from './crafts.js';

const beakC = 0xd9c35a, legC = 0xe7b23a;
const hsl = (h, s, l) => new THREE.Color().setHSL(h, s, l).getHex();

function spriteMaterial(draw) {
  const cv = document.createElement('canvas'); cv.width = cv.height = 128;
  draw(cv.getContext('2d'));
  return new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), transparent: true });
}
// Shared by every dodo: "z z" over a sleeper, a heart over a courting pair.
const zzzMat = spriteMaterial(c => {
  c.font = '600 72px Fredoka, sans-serif'; c.fillStyle = '#fff'; c.strokeStyle = '#3a8aa3'; c.lineWidth = 6;
  c.strokeText('z', 30, 90); c.fillText('z', 30, 90);
  c.font = '600 44px Fredoka, sans-serif'; c.strokeText('z', 80, 48); c.fillText('z', 80, 48);
});
const heartMat = spriteMaterial(c => {
  c.fillStyle = '#ff4f7a'; c.strokeStyle = '#fff'; c.lineWidth = 6;
  c.beginPath(); c.moveTo(64, 110);
  c.bezierCurveTo(10, 70, 14, 20, 64, 42); c.bezierCurveTo(114, 20, 118, 70, 64, 110);
  c.fill(); c.stroke();
});

// Build a model for a genome. Returns the parts the pose function moves.
export function buildModel(genes) {
  const grey = hsl(genes.hue, 0.28, 0.56), light = hsl(genes.hue, 0.2, 0.8), dark = hsl(genes.hue, 0.25, 0.44);
  const group = new THREE.Group();
  const body = new THREE.Group(); group.add(body);

  const torso = mesh(new THREE.SphereGeometry(0.7, 12, 10), grey);
  torso.scale.set(1, 0.9, 1.15); torso.position.y = 0.95; body.add(torso);
  const belly = mesh(new THREE.SphereGeometry(0.55, 10, 8), light);
  belly.position.set(0, 0.82, 0.35); body.add(belly);
  for (let i = -1; i <= 1; i++) { // tail tuft
    const t = mesh(new THREE.ConeGeometry(0.14, 0.55, 5), 0xf2efe6);
    t.position.set(i * 0.15, 1.25, -0.8); t.rotation.x = -2.3 + Math.abs(i) * 0.2; t.rotation.z = i * 0.4; body.add(t);
  }
  const wings = [];
  for (const s of [-1, 1]) {
    const w = mesh(new THREE.SphereGeometry(0.32, 8, 6), dark);
    w.scale.set(0.35, 0.8, 1.2); w.position.set(s * 0.66, 1.0, -0.05);
    w.geometry.translate(0, -0.2, 0);
    body.add(w); wings.push(w);
  }
  const head = new THREE.Group(); head.position.set(0, 1.55, 0.55); body.add(head);
  const neck = mesh(new THREE.CylinderGeometry(0.25, 0.35, 0.6, 8), grey);
  neck.position.set(0, -0.25, -0.1); neck.rotation.x = 0.4; head.add(neck);
  head.add(mesh(new THREE.SphereGeometry(0.36, 10, 8), grey));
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
    group.add(leg); legs.push(leg);
  }
  // Whatever he holds in his beak goes here (rebuilt when it changes).
  const holder = new THREE.Group(); holder.position.set(0, -0.12, 0.85); head.add(holder);
  const zzz = new THREE.Sprite(zzzMat); zzz.scale.set(0.9, 0.9, 1); zzz.visible = false;
  const heart = new THREE.Sprite(heartMat); heart.scale.set(0.7, 0.7, 1); heart.visible = false;
  scene.add(group, zzz, heart);
  return { group, body, head, wings, legs, eyes, zzz, heart, holder, heldId: null };
}

export function removeModel(m) { scene.remove(m.group, m.zzz, m.heart); }

const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

// Pose a dodo's model from its state. dt is real seconds; speed is the sim speed.
// `grown` is 0..1 (chicks start small).
export function pose(d, dt, speed, grown) {
  const { group, body, head, wings, legs, eyes, zzz, heart, holder } = d.model;
  const held = d.carry ? d.carry.id + ':' + d.carry.name : null;
  if (d.model.heldId !== held) {
    d.model.heldId = held;
    holder.clear();
    if (d.carry) { const m = itemMesh(d.carry); m.rotation.y = Math.PI / 2; m.scale.setScalar(0.8); holder.add(m); }
  }
  d.animT += dt;
  let walkPhase = 0, bob = 0, headPitch = 0, wingFlap = 0, crouch = 0;
  const an = d.anim, t = d.animT;
  if (an === 'walk' || an === 'run') {
    walkPhase = t * (an === 'run' ? 16 : 10) * Math.sqrt(speed);
    bob = Math.abs(Math.sin(walkPhase)) * 0.08;
    wingFlap = an === 'run' ? Math.sin(t * 30) * 0.5 : 0;
  } else if (an === 'idle') {
    headPitch = Math.sin(t * 0.8) * 0.15;
    head.rotation.y = Math.sin(t * 0.6) * 0.5;
  } else if (an === 'peck' || an === 'eat') {
    headPitch = Math.max(0, Math.sin(t * (an === 'eat' ? 10 : 9))) * 1.0; crouch = 0.1;
  } else if (an === 'huddle') {
    crouch = 0.3; headPitch = 0.3; bob = Math.sin(t * 20) * (d.warmth < 0.4 ? 0.02 : 0); // shivers when cold
  } else if (an === 'sleep') {
    crouch = 0.35; headPitch = 0.6;
  } else if (an === 'fight') {
    bob = Math.abs(Math.sin(t * 11)) * 0.3; wingFlap = Math.sin(t * 40); headPitch = 0.35 + Math.sin(t * 13) * 0.35;
  } else if (an === 'hop' || an === 'court') {
    bob = Math.abs(Math.sin(t * (an === 'court' ? 5 : 8))) * (an === 'court' ? 0.25 : 0.5);
    wingFlap = Math.sin(t * 35) * 0.8;
  }
  if (an !== 'idle') head.rotation.y *= 0.9;
  if (reduceMotion) { bob *= 0.3; wingFlap *= 0.3; }
  const scale = 1.1 * d.genes.size * (0.55 + 0.45 * grown);
  zzz.visible = an === 'sleep';
  zzz.position.set(d.x + 0.3, 2.2 * scale + Math.sin(t * 2) * 0.1, d.z);
  heart.visible = an === 'court';
  heart.position.set(d.x, 2.3 * scale + Math.sin(t * 3) * 0.15, d.z);

  group.scale.setScalar(scale);
  group.position.set(d.x, bob, d.z);
  group.rotation.y = d.dir;
  body.position.y = -crouch;
  body.rotation.z = Math.sin(walkPhase) * 0.08;
  head.rotation.x = headPitch;
  legs[0].rotation.x = Math.sin(walkPhase) * 0.6;
  legs[1].rotation.x = -Math.sin(walkPhase) * 0.6;
  legs.forEach(l => l.scale.y = 1 - crouch * 1.2);
  wings[0].rotation.z = -0.1 - Math.max(0, wingFlap);
  wings[1].rotation.z = 0.1 + Math.max(0, wingFlap);
  const closed = an === 'sleep' || ((t + d.id) % 4 < 0.12);
  eyes.forEach(e => e.scale.y = closed ? 0.15 : 1);
}
