// Carrying out actions: walking, eating, foraging, sleeping, and the body's needs.
import { rand, dist } from './util.js';
import { S, sim } from './state.js';
import { things, blocked, freeNear } from './world.js';
import { M, learn, perceive, resetMemory } from './memory.js';
import { choose } from './brain.js';
import { record, penalise, died, COLLAPSE_PENALTY } from './learner.js';
import { eatFruit } from './fruit.js';

export function start(o) {
  S.act = o; o.t0 = sim.time; S.phase = 'go'; S.pt = 0; S.side = Math.random() < 0.5 ? 1 : -1;
  S.thought = o.by === 'net' ? o.why + ' (learned)' : o.why;
}
function finish() { S.act = null; }

// Ask the brain, and start whatever it picks.
export function think(force) {
  const c = choose(force);
  if (c) { record(c.pick, c.opts); start(c.pick); }
}

// A fruit landed: he hears it (unless asleep) and reconsiders.
export function hearThud(f) {
  if (S.act && S.act.type === 'sleep') return;
  S.heard = { x: f.position.x, z: f.position.z };
  perceive(); think(true);
}

function resolveHeard(found) {
  if (!S.heard) return;
  const before = M.trust;
  M.trust += found ? 0.35 * (1 - M.trust) : -0.3 * M.trust;
  if (found && before < 0.5 && M.trust >= 0.5) learn('A thud from the sky means fruit!');
  else if (found) learn('Thud led to fruit again');
  else learn('Heard a thud but found nothing');
  S.heard = null;
}

// Steer round obstacles toward a target.
function stepToward(tx, tz, speed, dt) {
  const want = Math.atan2(tx - S.x, tz - S.z);
  let go = null;
  for (const off of [0, 0.4, -0.4, 0.8, -0.8, 1.2, -1.2, 1.7, -1.7, 2.4, -2.4]) {
    const a = want + off * S.side;
    if (!blocked(S.x + Math.sin(a) * 0.7, S.z + Math.cos(a) * 0.7)) { go = a; break; }
  }
  if (go === null) return;
  let diff = go - S.dir; diff = Math.atan2(Math.sin(diff), Math.cos(diff));
  S.dir += diff * Math.min(1, dt * 7);
  const nx = S.x + Math.sin(S.dir) * speed * dt, nz = S.z + Math.cos(S.dir) * speed * dt;
  if (!blocked(nx, nz)) { S.x = nx; S.z = nz; }
}

function arrive(a) {
  if (a.type === 'heard') {
    const f = S.fruit.find(f => dist(f.position.x, f.position.z, S.x, S.z) < 2.5);
    if (f) { f.userData.seen = true; start({ type: 'fruit', ref: f, x: f.position.x, z: f.position.z, stop: 0.85, why: 'Fruit! Just as I hoped.' }); }
    else { resolveHeard(false); finish(); }
  }
  if (a.type === 'sleep') {
    const p = things.find(t => t.kind === 'palm' && dist(t.x, t.z, S.x, S.z) < 2.7);
    S.sleepPalm = !!p;
    S.sleepRate = (p ? 4 : 2) * rand(0.9, 1.1);
    S.sleepE0 = S.energy; S.sleepT0 = sim.time;
  }
}

// Bush foraging: check for berries, update what he believes about the bush, eat.
function forage(a) {
  const k = a.ref, t = k.t;
  if (!a.checked) {
    S.anim = 'peck';
    if (S.pt < 1.2) return;
    a.checked = true; a.ate = 0;
    const b = t.berries;
    if (k.fruitful && b < 3) {
      const grown = b - k.left, gap = sim.time - k.last;
      if (grown > 0) {
        const old = k.rate; k.rate += 0.5 * (gap / grown - k.rate);
        if (Math.abs(old - k.rate) > 3) learn(`${t.name} regrows a berry every ~${Math.round(k.rate)}s`);
      }
    }
    k.v += 0.5 * (b - k.v); k.visits++;
    if (b > 0 && !k.fruitful) { k.fruitful = true; learn(`${t.name} grows berries!`); }
    if (b === 0 && !k.fruitful && k.visits === 2) learn(`${t.name} never seems to have berries`);
    if (b === 0) S.thought = k.fruitful ? 'Empty. Too soon, I guess.' : 'Nothing here.';
    a.next = S.pt;
  }
  if (t.berries > 0 && S.food < 92) {
    S.anim = 'eat';
    if (S.pt - a.next > 0.8) { t.berries--; S.food = Math.min(100, S.food + 18); a.next = S.pt; a.ate++; }
  } else if (S.pt - a.next > 0.4) {
    k.left = t.berries; k.last = sim.time;
    if (a.ate) S.thought = `Ate ${a.ate} berr${a.ate > 1 ? 'ies' : 'y'}. Yum.`;
    finish();
  }
}

function sleep(dt) {
  S.anim = 'sleep';
  S.energy = Math.min(100, S.energy + S.sleepRate * dt);
  const hungry = S.food < 6;
  if (S.energy >= 98 || hungry) {
    const dur = sim.time - S.sleepT0;
    if (dur > 2) {
      const q = (S.energy - S.sleepE0) / dur;
      M.naps.push({ x: S.x, z: S.z, palm: S.sleepPalm, q });
      learn(`Nap ${S.sleepPalm ? 'in palm shade' : 'in the open'}: ${S.sleepPalm ? 'very restful' : 'so-so'}`);
    }
    S.thought = hungry ? 'Too hungry to sleep!' : 'What a good nap.';
    finish();
  }
}

function doing(a, dt) {
  S.pt += dt;
  if (a.type === 'fruit') {
    S.anim = 'eat';
    const f = a.ref;
    if (S.pt > 1.2 && f.parent) {
      eatFruit(f);
      S.food = Math.min(100, S.food + 30);
      if (!M.ateFruit++) learn('Fruit from the sky is delicious');
      if (S.heard && dist(S.heard.x, S.heard.z, f.position.x, f.position.z) < 2.5) resolveHeard(true);
    }
    if (S.pt > 1.6) finish();
  } else if (a.type === 'bush') forage(a);
  else if (a.type === 'sleep') sleep(dt);
  else if (a.type === 'idle') { S.anim = 'idle'; if (S.pt > a.dur) finish(); }
  else if (a.type === 'pet') { S.anim = 'hop'; if (S.pt > 1.6) finish(); }
  else { S.anim = a.type === 'call' ? 'hop' : 'peck'; if (S.pt > 1.6) finish(); }
}

// Starved for too long: this dodo dies and a new one hatches. The new dodo
// knows nothing about the island, but inherits the neural network.
export const STARVE_LIMIT = 30;
function die() {
  died(sim.time);
  const p = freeNear(...[Math.random() * 6 - 3, Math.random() * 6 - 3]);
  Object.assign(S, { x: p.x, z: p.z, food: 70, energy: 80, act: null, heard: null, starving: 0, phase: 'go' });
  resetMemory();
  learn('A new dodo hatched. He inherits the brain, but not the memories.');
  S.thought = 'Where am I?';
}

// One simulation step for the dodo.
export function updateDodo(dt) {
  // Needs drain
  const a = S.act;
  const moving = a && S.phase === 'go' && a.x != null;
  const running = moving && a.run;
  const sleeping = a && a.type === 'sleep' && S.phase === 'do';
  S.food = Math.max(0, S.food - dt * (sleeping ? 0.22 : running ? 0.75 : 0.5));
  if (!sleeping) S.energy = Math.max(0, S.energy - dt * ((running ? 1.3 : moving ? 0.65 : 0.25) * (S.food === 0 ? 2 : 1)));
  if (S.energy === 0 && !sleeping) {
    penalise(COLLAPSE_PENALTY);
    start({ type: 'sleep', x: null, lock: true, why: 'Too tired… can\'t… walk…' });
  }
  S.starving = S.food === 0 ? S.starving + dt : 0;
  if (S.starving > STARVE_LIMIT) { die(); return; }

  perceive();
  if (!S.act) think();
  else if (!S.act.lock && sim.time - S.lastDecide > 1 && (S.phase === 'go' || S.act.type === 'idle')) think();

  const b = S.act;
  if (!b) return;
  if (S.phase === 'do') { doing(b, dt); return; }
  if (b.x == null) { S.phase = 'do'; arrive(b); return; }
  if (b.type === 'fruit' && !b.ref.parent) { finish(); return; }
  if (b.type === 'sleep' && S.energy < 8) { b.x = null; S.thought = 'Can\'t make it… napping here.'; return; }
  const d = dist(b.x, b.z, S.x, S.z);
  if (d <= b.stop) { S.phase = 'do'; S.pt = 0; arrive(b); return; }
  // Stuck? Try the other way round, then give up on this target for a while.
  if (!b.prog || d < b.prog.d - 0.5) b.prog = { d, t: sim.time };
  else if (sim.time - b.prog.t > 2.5 && !b.flipped) { S.side *= -1; b.flipped = true; b.prog.t = sim.time; }
  else if (sim.time - b.prog.t > 3) {
    const r = b.ref || b.cell; if (r) r.avoid = sim.time + 45;
    S.thought = 'Can\'t get there from here. I\'ll try something else.';
    finish(); return;
  }
  stepToward(b.x, b.z, b.run ? 3.2 : 1.6, dt);
  S.anim = b.run ? 'run' : 'walk';
  if (sim.time - b.t0 > 30) finish();
}
