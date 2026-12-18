// Entry point: wires the modules together and runs the frame loop.
import { THREE, dist } from './util.js';
import { scene, camera, renderer } from './scene.js';
import { sea, updateWorld } from './world.js';
import { sim } from './state.js';
import { pose } from './dodo-model.js';
import { updateFruit } from './fruit.js';
import { updateDodo, hearThud } from './behaviour.js';
import { foundColony, updateEggs, newcomers, averageTraits, grown } from './colony.js';
import { renderPanel } from './ui.js';
import { updateCamera } from './controls.js';

document.getElementById('loading').remove();

const HEARING = 18;    // metres a thud carries
const SAMPLE_EVERY = 20; // seconds between trait-average samples for the chart
let nextSample = 0;

// One simulation step: world, falling fruit, every dodo, eggs, then bookkeeping.
function update(dt) {
  sim.time += dt;
  updateWorld(dt);
  for (const f of updateFruit(dt))
    for (const d of sim.colony) if (dist(d.x, d.z, f.position.x, f.position.z) < HEARING) hearThud(d, f);
  for (const d of sim.colony.slice()) updateDodo(d, dt);
  updateEggs();
  newcomers();
  if (sim.time >= nextSample) {
    nextSample = sim.time + SAMPLE_EVERY;
    sim.history.push({ t: sim.time, ...averageTraits(sim.colony) });
    if (sim.history.length > 400) sim.history.splice(0, sim.history.length - 400);
  }
}

foundColony();

const clock = new THREE.Clock();
let frame = 0;
function tick() {
  const dt = Math.min(clock.getDelta(), 0.05);
  for (let i = 0; i < sim.speed; i++) update(dt);
  for (const d of sim.colony) pose(d, dt, sim.speed, grown(d));
  sea.position.y = -0.35 + Math.sin(sim.time * 0.8) * 0.05;
  updateCamera(dt);
  if (frame++ % 10 === 0) renderPanel();
  renderer.render(scene, camera);
  requestAnimationFrame(tick);
}

// Debug/test hook: lets tests step the simulation and inspect state.
window.__dodo = { sim, update };
tick();
