// Fruit the player drops from the sky.
// A fruit is plain data (where it is, how fast it's falling, who has seen it) with its 3D model in `mesh`, so the
// simulation doesn't depend on the pictures (it also runs on a server with nothing drawn).
import { THREE } from './util.js';
import { scene, mesh } from './scene.js';
import { freeNear } from './world.js';
import { sim } from './state.js';

export function dropFruit(x, z) {
  ({ x, z } = freeNear(x, z));
  const g = new THREE.Group();
  const ball = mesh(new THREE.SphereGeometry(0.22, 8, 6), [0xe2562f, 0xf2a43a, 0xb84bd1][sim.fruit.length % 3]);
  ball.position.y = 0.22; g.add(ball);
  const stem = mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.15, 4), 0x4f7a2a); stem.position.y = 0.48; g.add(stem);
  g.position.set(x, 4, z);
  scene.add(g);
  const f = { x, y: 4, z, vy: 0, landed: false, eaten: false, seenBy: new Set(), mesh: g }; // seenBy: ids of dodos that have seen it
  sim.fruit.push(f);
  return f;
}

export function eatFruit(f) {
  scene.remove(f.mesh);
  f.eaten = true;
  sim.fruit = sim.fruit.filter(x => x !== f);
}

// Moves falling fruit; returns the fruit that landed this step (each makes a thud).
export function updateFruit(dt) {
  const landed = [];
  for (const f of sim.fruit) if (!f.landed) {
    f.vy -= 20 * dt; f.y = Math.max(0, f.y + f.vy * dt);
    f.mesh.position.y = f.y;
    if (f.y === 0) { f.landed = true; landed.push(f); }
  }
  return landed;
}
