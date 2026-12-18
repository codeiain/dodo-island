// A dodo's 3D body (coloured by its genes) and its per-frame animation pose.
import { THREE } from './util.js';
import { scene, mesh } from './scene.js';
import { itemMesh } from './crafts.js';
import { partRole } from './genes.js';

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
  // The body shows the genes: strong dodos are broad, cold-hardy ones are fluffy and paler, heat-tolerant ones
  // have big wings (to shed heat), skilled beaks are longer. (Overall size is applied in pose().)
  // (Traits have no caps, so the looks are limited to stay recognisable.)
  const lim = v => Math.max(-2, Math.min(2.5, v));
  const st = lim((genes.strength - 1) / 0.3), fluff = lim(genes.cold), vent = lim(genes.heat);
  const up = lim(genes.upright), hands = lim(genes.hands), web = lim(genes.webbed);
  const grey = hsl(genes.hue, 0.28, 0.56 + 0.08 * fluff), light = hsl(genes.hue, 0.2, 0.8 + 0.1 * fluff), dark = hsl(genes.hue, 0.25, 0.44);
  const group = new THREE.Group();
  const body = new THREE.Group(); group.add(body);

  const torso = mesh(new THREE.SphereGeometry(0.7, 12, 10), grey);
  torso.scale.set(1 + 0.18 * st + 0.2 * fluff, 0.9 + 0.12 * fluff, 1.15 + 0.1 * st + 0.12 * fluff); torso.position.y = 0.95; body.add(torso);
  const belly = mesh(new THREE.SphereGeometry(0.55, 10, 8), light);
  belly.scale.set(1 + 0.15 * st + 0.2 * fluff, 1, 1);
  belly.position.set(0, 0.82, 0.35); body.add(belly);
  for (let i = -1; i <= 1; i++) { // tail tuft
    const t = mesh(new THREE.ConeGeometry(0.14, 0.55, 5), 0xf2efe6);
    t.position.set(i * 0.15, 1.25, -0.8); t.rotation.x = -2.3 + Math.abs(i) * 0.2; t.rotation.z = i * 0.4; body.add(t);
  }
  const wings = [];
  for (const s of [-1, 1]) {
    const w = mesh(new THREE.SphereGeometry(0.32, 8, 6), dark);
    w.scale.set(0.35, 0.8 + 0.5 * vent, 1.2 + 0.3 * vent); w.position.set(s * (0.66 + 0.12 * st + 0.1 * fluff), 1.0, -0.05);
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
  beak.rotation.x = Math.PI / 2; beak.position.set(0, -0.05, 0.55); beak.scale.set(1, 1, 1.0 + 0.4 * genes.beak); head.add(beak);
  const hook = mesh(new THREE.SphereGeometry(0.14, 6, 5), 0x6b5a2a);
  hook.position.set(0, -0.08, 0.86); hook.scale.set(0.9, 0.8, 1); head.add(hook);
  // ---- Body features (new body types) ----
  if (genes.pouch > 0.05) { // a throat pouch: an orange sac under the beak
    const p = mesh(new THREE.SphereGeometry(0.18, 8, 6), 0xe0893a);
    const s = 0.6 + lim(genes.pouch) * 0.8; p.scale.set(s, s * 0.8, s * 1.3); p.position.set(0, -0.28, 0.4); head.add(p);
  }
  if (genes.fat > 0.05) { // a fat hump on the back, standing up above the shoulders, and a rounder body
    const f = lim(genes.fat), h = mesh(new THREE.SphereGeometry(0.45, 9, 7), dark);
    h.scale.set(0.6 + 0.5 * f, 0.5 + 0.6 * f, 0.7 + 0.4 * f); h.position.set(0, 1.5 + 0.25 * f, -0.4); body.add(h);
    torso.scale.x *= 1 + 0.15 * f; torso.scale.z *= 1 + 0.1 * f; belly.scale.x *= 1 + 0.15 * f;
  }
  const eyes = [];
  for (const s of [-1, 1]) {
    const e = mesh(new THREE.SphereGeometry(0.07, 6, 5), 0x1a1a1a, false);
    e.position.set(s * 0.25, 0.08, 0.22); head.add(e); eyes.push(e);
    const shine = mesh(new THREE.SphereGeometry(0.025, 4, 3), 0xffffff, false);
    shine.position.set(s * 0.28, 0.11, 0.26); head.add(shine);
  }
  const legs = [];
  for (const s of [-1, 1]) {
    // Upright dodos stand on longer legs; grasping feet have long toes and a back claw; webbed feet have paddles.
    const legLen = 0.5 * (1 + 0.5 * up);
    const leg = new THREE.Group(); leg.position.set(s * 0.28, legLen, 0.05);
    const shin = mesh(new THREE.CylinderGeometry(0.07 + 0.015 * st, 0.07 + 0.015 * st, legLen, 6), legC);
    shin.position.y = -legLen / 2; leg.add(shin);
    // Grasping feet: long, splayed toes that curl up at the tips, with dark claws, and a back toe.
    const h = Math.max(0, hands), toeLen = 0.28 * (1 + 0.8 * h), spread = 0.5 + 0.35 * Math.min(1, h);
    for (let t = -1; t <= (h > 0.3 ? 2 : 1); t++) {
      const back = t === 2, toe = new THREE.Group();
      const bone = mesh(new THREE.CylinderGeometry(0.035 + 0.02 * h, 0.04 + 0.02 * h, toeLen, 4), h > 0.3 ? 0x9a6a2a : legC);
      bone.rotation.x = Math.PI / 2; bone.position.z = toeLen / 2; toe.add(bone);
      if (h > 0.3) { const claw = mesh(new THREE.ConeGeometry(0.035, 0.12, 4), 0x3a2a1a); claw.position.set(0, 0.04, toeLen); claw.rotation.x = -0.6; toe.add(claw); }
      toe.rotation.y = back ? Math.PI : t * spread; toe.rotation.x = -0.25 * Math.min(1, h); // curled up a little
      toe.position.set(0, -legLen + 0.03, 0.02); leg.add(toe);
    }
    if (web > 0.05) { // webbed feet: a broad orange paddle spread between the toes
      const pad = mesh(new THREE.CircleGeometry(0.16 + 0.18 * web, 10), 0xf08a1a, false);
      pad.rotation.x = -Math.PI / 2; pad.position.set(0, -legLen + 0.03, 0.14 + 0.08 * web); leg.add(pad);
    }
    group.add(leg); legs.push(leg);
  }
  // ---- Evolved body parts (see capabilities() in genes.js): each drawn by what it does and where it is ----
  const clampP = v => Math.min(2, v);
  (genes.parts || []).forEach((p, i) => {
    const role = partRole(p), sz = clampP(p.size), ln = clampP(p.length), side = i % 2 ? -1 : 1;
    if (role === 'horn') { // a horn (or a pair) on the head, longer as the part is longer
      for (const s of sz > 0.3 ? [-1, 1] : [0]) {
        const h = mesh(new THREE.ConeGeometry(0.05 + 0.12 * sz, 0.2 + 0.9 * ln * (0.5 + sz), 6), 0xe8e0c8);
        h.position.set(s * 0.18, 0.32, 0.05); h.rotation.set(-0.5, 0, -s * 0.35); head.add(h);
      }
    } else if (role === 'claw') {
      if (p.site === 'beak') { const c = mesh(new THREE.ConeGeometry(0.05 + 0.06 * sz, 0.2 + 0.4 * ln, 5), 0x3a2a1a); c.position.set(0, -0.15, 0.85); c.rotation.x = 2.2; head.add(c); }
      else for (const leg of legs) for (let t = -1; t <= 1; t++) {
        const c = mesh(new THREE.ConeGeometry(0.03 + 0.04 * sz, 0.12 + 0.3 * ln * (0.5 + sz), 4), 0x2a1f15);
        c.rotation.x = Math.PI / 2; c.position.set(t * 0.09, -leg.position.y + 0.04, 0.35 + 0.1 * ln); leg.add(c);
      }
    } else if (role === 'grip') {
      if (p.site === 'body') for (const s of [-1, 1]) { // little arms
        const arm = mesh(new THREE.CylinderGeometry(0.05, 0.04, 0.3 + 0.6 * ln, 5), legC);
        arm.position.set(s * 0.72, 0.85, 0.3); arm.rotation.set(0.9, 0, s * 0.4); body.add(arm);
      } else for (const leg of legs) { const t = mesh(new THREE.TorusGeometry(0.12 + 0.1 * ln, 0.03, 4, 8, Math.PI), 0x9a6a2a); t.position.set(0, -leg.position.y + 0.12, 0.25); leg.add(t); }
    } else if (role === 'flipper') {
      if (p.site === 'body') for (const s of [-1, 1]) { // side fins
        const f = mesh(new THREE.CircleGeometry(0.25 + 0.3 * sz, 8), 0x4a7a9a, false); f.material.side = THREE.DoubleSide;
        f.position.set(s * 0.75, 0.75, 0); f.rotation.set(0, s * Math.PI / 2, 0.4); body.add(f);
      } else for (const leg of legs) {
        const f = mesh(new THREE.CircleGeometry(0.25 + 0.35 * sz, 10), 0x4a7a9a, false);
        f.rotation.x = -Math.PI / 2; f.position.set(0, -leg.position.y + 0.035, 0.2 + 0.15 * sz); f.scale.set(1, 1.6, 1); leg.add(f);
      }
    } else if (role === 'armour') { // plates down the back
      for (let k = 0; k < 4; k++) {
        const plate = mesh(new THREE.BoxGeometry(0.5 + 0.3 * sz, 0.06 + 0.06 * sz, 0.28), 0x6e6a5e);
        plate.position.set(0, 1.55 - k * 0.05, 0.25 - k * 0.3); plate.rotation.x = -0.3 - k * 0.25; body.add(plate);
      }
    } else if (role === 'fur') { // a shaggy coat
      for (let k = 0; k < 14; k++) {
        const a = k / 14 * Math.PI * 2, tuft = mesh(new THREE.ConeGeometry(0.1, 0.18 + 0.3 * ln * (0.5 + sz), 4), light);
        tuft.position.set(Math.cos(a) * 0.68, 0.95 + Math.sin(k * 1.7) * 0.3, Math.sin(a) * 0.78);
        tuft.lookAt(tuft.position.x * 3, tuft.position.y, tuft.position.z * 3); tuft.rotateX(Math.PI / 2); body.add(tuft);
      }
    } else if (role === 'eyes') { for (const e of eyes) e.scale.multiplyScalar(1 + 1.5 * sz); }
    else if (role === 'nose') { const n = mesh(new THREE.SphereGeometry(0.1 + 0.12 * sz, 7, 5), 0xc98a7a); n.position.set(0, 0.02, 0.95 + 0.1 * ln); head.add(n); }
    else if (role === 'store') { belly.scale.multiplyScalar(1 + 0.5 * sz); belly.position.y -= 0.1 * sz; }
    else { // vestigial: a little nub where the part is
      const nub = mesh(new THREE.SphereGeometry(0.05 + 0.05 * sz, 5, 4), dark);
      if (p.site === 'head' || p.site === 'beak') { nub.position.set(side * 0.2, 0.3, 0); head.add(nub); } else { nub.position.set(side * 0.6, 1.1, -0.3); body.add(nub); }
    }
  });
  // Whatever he holds in his beak goes here (rebuilt when it changes).
  const holder = new THREE.Group(); holder.position.set(0, -0.12, 0.85); head.add(holder);
  const zzz = new THREE.Sprite(zzzMat); zzz.scale.set(0.9, 0.9, 1); zzz.visible = false;
  const heart = new THREE.Sprite(heartMat); heart.scale.set(0.7, 0.7, 1); heart.visible = false;
  scene.add(group, zzz, heart);
  // An upright dodo stands taller and leans back.
  body.rotation.x = -0.35 * Math.min(1.2, Math.max(0, up));
  return { group, body, head, wings, legs, eyes, zzz, heart, holder, heldId: null, lift: 0.5 * 0.5 * Math.max(0, up) };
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
  body.position.y = d.model.lift - crouch;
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
