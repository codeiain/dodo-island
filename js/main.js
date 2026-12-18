// Entry point: wires the modules together and runs the frame loop.
import { THREE } from './util.js';
import { scene, camera, renderer } from './scene.js';
import { sea, updateWorld } from './world.js';
import { S, sim } from './state.js';
import { M } from './memory.js';
import { L } from './learner.js';
import { pose } from './dodo-model.js';
import { updateFruit } from './fruit.js';
import { updateDodo, hearThud } from './behaviour.js';
import { renderPanel } from './ui.js';
import { updateCamera } from './controls.js';

document.getElementById('loading').remove();

// One simulation step: world, falling fruit, then the dodo.
function update(dt) {
  sim.time += dt;
  updateWorld(dt);
  for (const f of updateFruit(dt)) hearThud(f);
  updateDodo(dt);
}

const clock = new THREE.Clock();
let frame = 0;
function tick() {
  const dt = Math.min(clock.getDelta(), 0.05);
  for (let i = 0; i < sim.speed; i++) update(dt);
  pose(S, dt, sim.speed);
  sea.position.y = -0.35 + Math.sin(S.animT * 0.8) * 0.05;
  updateCamera(dt);
  if (frame++ % 10 === 0) renderPanel();
  renderer.render(scene, camera);
  requestAnimationFrame(tick);
}

// Debug/test hook: lets tests step the simulation and inspect state.
window.__dodo = { S, M, L, sim, update };
tick();
