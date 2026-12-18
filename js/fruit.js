// Fruit the player drops from the sky.
import { THREE } from './util.js';
import { scene, mesh } from './scene.js';
import { freeNear } from './world.js';
import { sim } from './state.js';

export function dropFruit(x, z) {
  ({ x, z } = freeNear(x, z));
  const f = new THREE.Group();
  const ball = mesh(new THREE.SphereGeometry(0.22, 8, 6), [0xe2562f, 0xf2a43a, 0xb84bd1][sim.fruit.length % 3]);
  ball.position.y = 0.22; f.add(ball);
  const stem = mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.15, 4), 0x4f7a2a); stem.position.y = 0.48; f.add(stem);
  f.position.set(x, 4, z);
  f.userData = { vy: 0, landed: false, seenBy: new Set() }; // seenBy: ids of dodos that have seen it
  scene.add(f);
  sim.fruit.push(f);
}

export function eatFruit(f) {
  scene.remove(f);
  sim.fruit = sim.fruit.filter(x => x !== f);
}

// Moves falling fruit; returns the fruit that landed this step (each makes a thud).
export function updateFruit(dt) {
  const landed = [];
  for (const f of sim.fruit) if (!f.userData.landed) {
    f.userData.vy -= 20 * dt; f.position.y = Math.max(0, f.position.y + f.userData.vy * dt);
    if (f.position.y === 0) { f.userData.landed = true; landed.push(f); }
  }
  return landed;
}
