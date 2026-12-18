// Entry point: wires the modules together and runs the frame loop.
import { THREE, dist } from './util.js';
import { scene, camera, renderer } from './scene.js';
import { sea, updateWorld, BIOME_KEYS, biomeAt } from './world.js';
import { sim, note, BALANCE, pace } from './state.js';
import { pose } from './dodo-model.js';
import { updateFruit } from './fruit.js';
import { updateDodo, hearThud, think, asleep, care, cropReady, indexDodos } from './behaviour.js';
import { weather, weatherIn, weatherAt, KINDS, updateWeather, drawWeather } from './weather.js';
import { updateCrafts } from './crafts.js';
import { foundColony, updateEggs, newcomers, averageTraits, grown } from './colony.js';
import { renderPanel } from './ui.js';
import { updateSpecies } from './species.js';
import { restore, restoreNote, upgradeNote, startAutosave, save, lastSaved } from './save.js';
import { updateCamera, cam, showLifeControls, showFollow, selectPending } from './controls.js';
import { viewing, startViewer, server } from './viewer.js';


const HEARING = 18;    // metres a thud carries
const SAMPLE_EVERY = 20; // seconds between trait-average samples for the chart
// (When the next trait sample is due is kept in sim.nextSample, so New colony can reset it.)
const lastKind = {}; // biome -> weather last step

// Advance the island by `dt` seconds of real-time-equivalent, times the life pace (BALANCE.lifePace): at pace 2
// everything happens twice as fast (days, weather, berries, hunger, walking, lives), as if time ran faster.
// Long steps are split into pieces of at most 0.3 s so nothing gets coarser.
function update(dt) {
  let left = dt * pace();
  while (left > 1e-9) { const s = Math.min(0.3, left); step(s); left -= s; }
}
// One simulation step: world, falling fruit, every dodo, eggs, then bookkeeping.
function step(dt) {
  sim.time += dt;
  updateWeather(dt);
  for (const t of updateWorld(dt, b => KINDS[weatherIn(b)].regrow)) cropReady(t);
  for (const n of updateCrafts(dt, weatherAt)) note(n);
  // When a biome's weather changes, every dodo there who's awake and free reconsiders.
  for (const b of BIOME_KEYS) {
    const k = weatherIn(b);
    if (lastKind[b] && k !== lastKind[b]) for (const d of sim.colony) if (biomeAt(d.x, d.z) === b && !asleep(d)) think(d, true);
    lastKind[b] = k;
  }
  for (const f of updateFruit(dt))
    for (const d of sim.colony) if (dist(d.x, d.z, f.x, f.z) < HEARING) hearThud(d, f);
  indexDodos(); // who is where, once per step (dodos move only a few centimetres a step)
  // Each colony's size (dodos and eggs), for the population cap (see maxPerColony in BALANCE).
  const sizes = sim.colonies.map(() => 0);
  for (const d of sim.colony) sizes[d.colony]++;
  for (const e of sim.eggs) sizes[e.colony]++;
  sim.colonySize = sizes;
  for (const d of sim.colony.slice()) updateDodo(d, dt);
  // Feeling for others compares every dodo with every other, so twice a second is enough (the changes it
  // feels add up in between, so nothing is lost).
  if (!(sim.time < sim.careAt)) { sim.careAt = sim.time + 0.5; care(); }
  updateEggs();
  newcomers();
  updateSpecies(); // every half day: who belongs to which species, new species and extinctions
  if (!(sim.time < sim.nextSample)) {
    sim.nextSample = sim.time + SAMPLE_EVERY;
    for (const c of sim.colonies) sim.history.push({ t: sim.time, colony: c.id, ...averageTraits(sim.colony.filter(d => d.colony === c.id)) });
    if (sim.history.length > 2000) sim.history.splice(0, sim.history.length - 2000);
  }
}

// Served by the island server (a Raspberry Pi, say): the simulation runs there, and this page shows it (viewer.js).
// Otherwise: carry on from the last save in this browser if there is one, or start a new island.
if (viewing()) startViewer();
else if (!globalThis.__server) {
  if (!(await restore())) { foundColony(); if (restoreNote) note(restoreNote); }
  else if (upgradeNote) note(upgradeNote);
  startAutosave();
}
document.getElementById('loading').remove();

const clock = new THREE.Clock();
const savedEl = document.getElementById('saved');
let frame = 0;
// Each frame simulates `speed` × the real time that passed. Below ×100 the island is drawn every frame and the
// simulation gets at most 40 ms of it, in steps of 0.05 s. At ×100 and above, drawing the 3D world stops (the
// panels still update a few times a second) and the simulation gets almost all the time, in fast-mode steps
// (BALANCE.fastStep); it's drawn again as soon as you slow down. Either way, if the computer can't keep up, it
// runs as fast as it can and `sim.actualSpeed` says how fast that is.
const fastNow = () => !sim.viewer && sim.speed >= 100;
const speedWindow = { sim: 0, real: 0 };
function tick() {
  const fast = fastNow(), BUDGET_MS = fast ? 220 : 40;
  const real = clock.getDelta(), dt = Math.min(real, 0.05), want = (fast ? Math.min(real, 0.5) : dt) * sim.speed;
  const step = fast ? (BALANCE.fastStep || 0.1) : 0.05, t0 = performance.now();
  let done = 0;
  // (A viewer doesn't simulate: the server does, and its positions arrive by the stream.)
  while (!sim.viewer && done < want - 1e-9 && performance.now() - t0 < BUDGET_MS) {
    const s = Math.min(step, want - done); update(s); done += s;
  }
  // Speed actually reached: simulated seconds per real second, measured over whole seconds (averaging each
  // frame's ratio over-counted short frames).
  if (!sim.viewer) {
    speedWindow.sim += done; speedWindow.real += real;
    if (speedWindow.real >= 1) { sim.actualSpeed = speedWindow.sim / speedWindow.real; speedWindow.sim = speedWindow.real = 0; }
  }
  document.body.classList.toggle('fast', fast);
  if (!fast) {
    for (const d of sim.colony) pose(d, dt, sim.speed * pace(), grown(d)); // (legs keep up with faster time)
    sea.position.y = -0.35 + Math.sin(sim.time * 0.8) * 0.05;
    updateCamera(dt);
    drawWeather(dt, cam.fx, cam.fz);
  }
  // (A problem drawing the panels must never stop the island: it's logged and the next frame tries again.)
  if (frame++ % (fast ? 1 : 10) === 0) try {
    if (sim.viewer) selectPending();
    renderPanel(); showLifeControls(); showFollow();
    const at = sim.viewer ? server.lastSaved : lastSaved && lastSaved.at, secs = at ? Math.round((Date.now() - at) / 1000) : null;
    savedEl.textContent = sim.viewer && !server.connected ? 'Reconnecting to the server…'
      : (sim.viewer ? `Running on the server${server.actual ? ` at ×${Math.round(server.actual)}` : ''} · ` : '') + (secs == null ? 'Not saved yet' : `Saved ${secs < 60 ? secs + ' s' : Math.round(secs / 60) + ' min'} ago`);
  } catch (e) { console.error('Drawing the panels failed:', e); }
  if (!fast) renderer.render(scene, camera);
  requestAnimationFrame(tick);
}

// Debug/test hook: lets tests step the simulation and inspect state.
window.__dodo = { sim, update, weather, BALANCE, foundColony, save, restore };
if (!globalThis.__server) tick(); // the server runs its own loop (server.mjs)
