// Carrying out actions (walking, eating, foraging, sleeping, courting), the
// body's needs, and death. Every function works on one dodo `d`.
import { rand, dist } from './util.js';
import { sim, note, CAP, MATE_COOLDOWN, STARVE_LIMIT } from './state.js';
import { things, blocked, MAX_BERRIES } from './world.js';
import { learn, perceive, avoid } from './memory.js';
import { choose, busyAtBush } from './brain.js';
import { record, reward, lifeEnded, study, REWARD } from './learner.js';
import { eatFruit } from './fruit.js';
import { effects } from './weather.js';
import { addItem, takeItem, onGround, shelters, startShelter, addMaterial, inShelter } from './crafts.js';
import { canMate, layEgg, removeDodo, age, grown } from './colony.js';

export function start(d, o) {
  d.act = o; o.t0 = sim.time; d.phase = 'go'; d.pt = 0; d.side = Math.random() < 0.5 ? 1 : -1;
  d.thought = o.random ? o.why + ' (trying something new)' : o.why;
}
function finish(d) { d.act = null; }

// Ask the brain, and start whatever it picks.
export function think(d, force) {
  const c = choose(d, force);
  if (c) { record(d, c.pick, c.opts); start(d, c.pick); }
}

export const asleep = d => d.act && d.act.type === 'sleep' && d.phase === 'do';

// A fruit landed nearby: he hears it (unless asleep) and reconsiders.
export function hearThud(d, f) {
  if (asleep(d) || (d.act && d.act.lock)) return;
  d.heard = { x: f.position.x, z: f.position.z };
  perceive(d); think(d, true);
}

function resolveHeard(d, found) {
  if (!d.heard) return;
  const m = d.mem, before = m.trust;
  m.trust += found ? 0.35 * (1 - m.trust) : -0.3 * m.trust;
  if (found && before < 0.5 && m.trust >= 0.5) learn(d, 'A thud from the sky means fruit!');
  else if (found) learn(d, 'Thud led to fruit again');
  else learn(d, 'Heard a thud but found nothing');
  d.heard = null;
}

// Steer round obstacles toward a target.
function stepToward(d, tx, tz, speed, dt) {
  const want = Math.atan2(tx - d.x, tz - d.z);
  let go = null;
  for (const off of [0, 0.4, -0.4, 0.8, -0.8, 1.2, -1.2, 1.7, -1.7, 2.4, -2.4]) {
    const a = want + off * d.side;
    if (!blocked(d.x + Math.sin(a) * 0.7, d.z + Math.cos(a) * 0.7)) { go = a; break; }
  }
  if (go === null) return;
  let diff = go - d.dir; diff = Math.atan2(Math.sin(diff), Math.cos(diff));
  d.dir += diff * Math.min(1, dt * 7);
  const nx = d.x + Math.sin(d.dir) * speed * dt, nz = d.z + Math.cos(d.dir) * speed * dt;
  if (!blocked(nx, nz)) { d.x = nx; d.z = nz; }
}

// ---- Beak work ----
// Chance a beak task succeeds: mostly the beak-skill gene, plus practice in life.
const skill = d => Math.min(1, d.genes.beak * 0.7 + d.practice * 0.5);
const practise = d => { d.practice = Math.min(1, d.practice + 0.03); };

// Put down whatever is in his beak (he needs it free to eat).
export function dropCarry(d) {
  if (!d.carry) return;
  addItem(d.carry, d.x + Math.sin(d.dir + 1.5) * 0.6, d.z + Math.cos(d.dir + 1.5) * 0.6);
  d.carry = null;
}

function gather(d, a) {
  d.anim = 'peck';
  if (d.pt < 0.6) return;
  const it = a.ref;
  if (onGround(it)) {
    dropCarry(d);
    takeItem(it); d.carry = it.kind;
    if (!d.mem.picked) { d.mem.picked = true; learn(d, `Picked up a ${it.kind} with my beak`); }
  } else d.thought = 'Someone else took it.';
  finish(d);
}

function crack(d, a) {
  d.anim = 'peck';
  if (d.pt < 1.6) return;
  const co = a.ref, stone = d.carry === 'stone';
  if (!onGround(co)) { d.thought = 'Gone. Someone got there first.'; finish(d); return; }
  practise(d);
  // Without a stone, a coconut almost never opens.
  if (Math.random() < skill(d) * (stone ? 1 : 0.08)) {
    takeItem(co);
    sim.stats.cracked++; if (stone) sim.stats.stoneCracks++;
    d.food = Math.min(100, d.food + 35);
    reward(d, REWARD.bite);
    if (stone && !d.mem.cracked) { d.mem.cracked = true; learn(d, 'A stone cracks coconuts open!'); note(`${d.name} cracked a coconut with a stone`); }
    else if (!stone) learn(d, 'Got a coconut open with just my beak!');
    d.thought = 'Coconut! Delicious.';
  } else d.thought = stone ? 'Missed. Try again.' : 'Can\'t get into it with just my beak…';
  finish(d);
}

function build(d, a) {
  d.anim = 'peck';
  if (d.pt < 1.2) return;
  const kind = d.carry;
  if (kind !== 'stick' && kind !== 'leaf') { finish(d); return; }
  practise(d);
  if (Math.random() > 0.3 + 0.7 * skill(d)) { dropCarry(d); d.thought = 'Oops, dropped it.'; finish(d); return; }
  let s = a.ref && shelters.includes(a.ref) ? a.ref : null;
  if (!s) { s = startShelter(a.x, a.z); d.mem.huts.add(s.id); learn(d, `Started building a hut`); }
  const res = addMaterial(s, kind);
  d.carry = null;
  s.builders.add(d.id);
  reward(d, REWARD.nest);
  if (res === 'built') {
    sim.stats.huts++;
    reward(d, REWARD.built);
    learn(d, 'Finished a hut!');
    note(`${d.name} finished a hut` + (s.builders.size > 1 ? ` (${s.builders.size} dodos helped)` : ''));
    d.thought = 'Done! A roof over our heads.';
  } else d.thought = res === 'repaired' ? 'Patched up the hut.' : `Added a ${kind} to the hut.`;
  finish(d);
}

// ---- Fighting ----
// Strength: mostly size, then how rested he is, less if still hurt, plus luck.
const power = x => x.genes.size * (0.5 + x.energy / 200) * (x.hurtUntil > sim.time ? 0.7 : 1) * rand(0.6, 1.4);
function tally(a, b, aWon) {
  const ra = a.mem.rivals.get(b.id) || { won: 0, lost: 0 }, rb = b.mem.rivals.get(a.id) || { won: 0, lost: 0 };
  ra[aWon ? 'won' : 'lost']++; rb[aWon ? 'lost' : 'won']++;
  a.mem.rivals.set(b.id, ra); b.mem.rivals.set(a.id, rb);
  a.fights[aWon ? 'won' : 'lost']++; b.fights[aWon ? 'lost' : 'won']++;
}
function brawl(d, a) {
  d.anim = 'fight';
  const o = a.ref;
  if (!sim.colony.includes(o)) { finish(d); return; }
  if (d.pt < 1.5) return;
  sim.stats.fights++;
  const won = power(d) > power(o), winner = won ? d : o, loser = won ? o : d;
  winner.energy = Math.max(0, winner.energy - 5); reward(winner, REWARD.brawl);
  loser.energy = Math.max(0, loser.energy - 15); loser.hurtUntil = sim.time + 30; reward(loser, REWARD.beaten);
  tally(d, o, won);
  if (a.prize === 'food') {
    // The loser is driven off: the defender leaves its bush, or the attacker gives up on it.
    if (won) { const k = o.act && o.act.prev; if (k) avoid(o, k, 40); note(`${d.name} chased ${o.name} off ${a.bush}`); }
    else avoid(d, o, 60);
  } else if (won && o.carry) { dropCarry(d); d.carry = o.carry; o.carry = null; }
  else if (!won) avoid(d, o, 60);
  learn(loser, `${winner.name} beat me in a fight. Better steer clear.`);
  learn(winner, `Won a fight against ${loser.name}`);
  d.thought = won ? (a.prize === 'food' ? `Ha! ${a.bush} is mine now.` : `Got ${o.name}'s ${d.carry}!`) : `Ow. ${o.name} is too strong for me.`;
  o.thought = won ? `Ow. ${d.name} drove me off.` : `I saw off ${d.name}!`;
  finish(d); if (o.act && o.act.type === 'brawl') o.act = null;
}

function arrive(d, a) {
  if (a.type === 'fight') {
    const o = a.ref;
    if (!sim.colony.includes(o) || (a.prize === 'food' ? !busyAtBush(o) : !o.carry)) { d.thought = 'Never mind.'; finish(d); return; }
    if (a.prize === 'food') a.bush = o.act.ref.t.name;
    // The rival has to stand and fight.
    start(o, { type: 'brawl', x: null, lock: true, ref: d, prev: o.act && o.act.ref, why: `${d.name} is attacking me!` });
  }
  if (a.type === 'heard') {
    const f = sim.fruit.find(f => dist(f.position.x, f.position.z, d.x, d.z) < 2.5);
    if (f) { f.userData.seenBy.add(d.id); start(d, { type: 'fruit', ref: f, x: f.position.x, z: f.position.z, stop: 0.85, why: 'Fruit! Just as I hoped.' }); }
    else { resolveHeard(d, false); finish(d); }
  }
  if (a.type === 'sleep') {
    const p = inShelter(d.x, d.z) || things.find(t => t.kind === 'palm' && dist(t.x, t.z, d.x, d.z) < 2.7);
    d.sleepPalm = !!p; // palm shade or a hut
    // Faster metabolism recovers faster.
    d.sleepRate = (p ? 4 : 2) * d.genes.metabolism * rand(0.9, 1.1);
    d.sleepE0 = d.energy; d.sleepT0 = sim.time;
  }
  if (a.type === 'mate') {
    const p = a.ref;
    if (canMate(d) && canMate(p) && sim.colony.includes(p)) {
      start(p, { type: 'court', x: null, lock: true, ref: d, why: `${d.name} is courting me!` });
      d.thought = `${p.name} likes me too!`;
    } else {
      avoid(d, p, 30);
      d.thought = `${p.name} isn't interested right now.`;
      finish(d);
    }
  }
}

// Bush foraging: check for berries, update what he believes about the bush, eat.
function forage(d, a) {
  const k = a.ref, t = k.t;
  dropCarry(d);
  // One dodo per bush: if someone's already eating here, he can't just join in.
  if (!a.checked && d.pt < 0.1) {
    const occ = sim.colony.find(o => o !== d && busyAtBush(o) && o.act.ref.t === t && o.pt > d.pt);
    if (occ) { d.thought = `${occ.name} is already eating at ${t.name}!`; finish(d); return; }
  }
  if (!a.checked) {
    d.anim = 'peck';
    if (d.pt < 1.2) return;
    a.checked = true; a.ate = 0;
    const b = t.berries;
    if (k.fruitful && b < MAX_BERRIES) {
      const grown = b - k.left, gap = sim.time - k.last;
      if (grown > 0) {
        const old = k.rate; k.rate += 0.5 * (gap / grown - k.rate);
        if (Math.abs(old - k.rate) > 3) learn(d, `${t.name} regrows a berry every ~${Math.round(k.rate)}s`);
      }
    }
    k.v += 0.5 * (b - k.v); k.visits++;
    if (b > 0 && !k.fruitful) { k.fruitful = true; learn(d, `${t.name} grows berries!`); }
    if (b === 0 && !k.fruitful && k.visits === 2) learn(d, `${t.name} never seems to have berries`);
    if (b === 0) d.thought = k.fruitful ? 'Empty. Someone beat me to it, or too soon.' : 'Nothing here.';
    a.next = d.pt;
  }
  if (t.berries > 0 && d.food < 92) {
    d.anim = 'eat';
    if (d.pt - a.next > 0.8) { t.berries--; d.food = Math.min(100, d.food + 18); a.next = d.pt; a.ate++; reward(d, REWARD.bite); }
  } else if (d.pt - a.next > 0.4) {
    k.left = t.berries; k.last = sim.time;
    if (a.ate) d.thought = `Ate ${a.ate} berr${a.ate > 1 ? 'ies' : 'y'}. Yum.`;
    finish(d);
  }
}

function sleep(d, dt) {
  d.anim = 'sleep';
  d.energy = Math.min(100, d.energy + d.sleepRate * effects(d).nap * dt);
  const hungry = d.food < 6;
  if (d.energy >= 98 || hungry) {
    const dur = sim.time - d.sleepT0;
    if (dur > 2) {
      d.mem.naps.push({ x: d.x, z: d.z, palm: d.sleepPalm, q: (d.energy - d.sleepE0) / dur });
      learn(d, `Nap ${d.sleepPalm ? 'in palm shade' : 'in the open'}: ${d.sleepPalm ? 'very restful' : 'so-so'}`);
    }
    d.thought = hungry ? 'Too hungry to sleep!' : 'What a good nap.';
    finish(d);
  }
}

function court(d, a) {
  d.anim = 'court';
  const p = a.ref;
  if (!sim.colony.includes(p)) { finish(d); return; }
  if (d.pt > 2.5) {
    if (sim.colony.length + sim.eggs.length >= CAP) {
      d.thought = 'No room on the island for another chick.';
      finish(d); if (p.act && p.act.type === 'court') finish(p);
      return;
    }
    layEgg(d, p);
    for (const x of [d, p]) {
      x.food = Math.max(0, x.food - 15);
      x.mateReadyAt = sim.time + MATE_COOLDOWN;
      reward(x, REWARD.mate);
    }
    learn(d, `Laid an egg with ${p.name}`); learn(p, `Laid an egg with ${d.name}`);
    note(`${d.name} and ${p.name} laid an egg`);
    d.thought = 'An egg! Our family grows.';
    finish(d); if (p.act && p.act.type === 'court') finish(p);
  }
}

function doing(d, a, dt) {
  d.pt += dt;
  if (a.type === 'fruit') {
    d.anim = 'eat'; dropCarry(d);
    const f = a.ref;
    if (d.pt > 1.2 && f.parent) {
      eatFruit(f);
      d.food = Math.min(100, d.food + 30);
      reward(d, REWARD.bite);
      if (!d.mem.ateFruit++) learn(d, 'Fruit from the sky is delicious');
      if (d.heard && dist(d.heard.x, d.heard.z, f.position.x, f.position.z) < 2.5) resolveHeard(d, true);
    }
    if (d.pt > 1.6 || !f.parent) finish(d);
  } else if (a.type === 'bush') forage(d, a);
  else if (a.type === 'sleep') sleep(d, dt);
  else if (a.type === 'mate') court(d, a);
  else if (a.type === 'court') { d.anim = 'court'; if (d.pt > 4) finish(d); }
  else if (a.type === 'idle') { d.anim = 'idle'; if (d.pt > a.dur) finish(d); }
  else if (a.type === 'shelter') { d.anim = 'idle'; if (d.pt > a.dur) finish(d); }
  else if (a.type === 'gather') gather(d, a);
  else if (a.type === 'crack') crack(d, a);
  else if (a.type === 'build') build(d, a);
  else if (a.type === 'fight') brawl(d, a);
  else if (a.type === 'brawl') { d.anim = 'fight'; if (d.pt > 3) finish(d); } // the attacker settles it; this is a safety net
  else if (a.type === 'pet') { d.anim = 'hop'; if (d.pt > 1.6) finish(d); }
  else { d.anim = a.type === 'call' ? 'hop' : 'peck'; if (d.pt > 1.6) finish(d); }
}

function die(d, cause) {
  dropCarry(d);
  lifeEnded(d, cause === 'starved' ? REWARD.death : 0);
  if (cause === 'starved') sim.stats.starved++; else sim.stats.old++;
  note(`${d.name} (gen ${d.gen}) ${cause === 'starved' ? 'starved' : 'died of old age'} at ${Math.round(age(d))}s`
    + (d.children ? `, leaving ${d.children} egg${d.children > 1 ? 's' : ''}` : ''));
  removeDodo(d);
}

// One simulation step for one dodo.
export function updateDodo(d, dt) {
  const g = d.genes, a = d.act, w = effects(d);
  const moving = a && d.phase === 'go' && a.x != null;
  const running = moving && a.run;
  const sleeping = asleep(d);
  // Food: faster metabolism, bigger body and longer sight all burn more.
  // Weather multiplies both (see weather.js).
  // A skilled beak costs food too (the brain power and muscle behind it).
  d.food = Math.max(0, d.food - dt * w.food * ((sleeping ? 0.22 : running ? 0.75 : 0.5) * g.metabolism * g.size
    + Math.max(0, g.sight - 5.5) * 0.03 + Math.max(0, g.beak - 0.2) * 0.12));
  // Energy: moving costs more the faster he's built.
  if (!sleeping) d.energy = Math.max(0, d.energy - dt * (running ? 1.3 : moving ? 0.65 : 0.25)
    * (moving ? g.speed ** 2 * w.move : w.still) * (d.food === 0 ? 2 : 1));
  if (d.energy === 0 && !sleeping) {
    reward(d, REWARD.collapse);
    start(d, { type: 'sleep', x: null, lock: true, why: 'Too tired… can\'t… walk…' });
  }
  reward(d, REWARD.alive * dt);
  if (d.food < 30) reward(d, -REWARD.hungerPain * (1 - d.food / 30) * dt);
  if (d.energy < 20 && !sleeping) reward(d, -REWARD.tiredPain * (1 - d.energy / 20) * dt);
  d.starving = d.food === 0 ? d.starving + dt : 0;
  if (d.starving > STARVE_LIMIT * g.size) { die(d, 'starved'); return; }
  if (age(d) > d.lifespan) { die(d, 'old'); return; }

  perceive(d);
  if (sim.time >= d.studyAt) { d.studyAt = sim.time + 2; study(d); }
  if (!d.act) think(d);

  const b = d.act;
  if (!b) return;
  if (d.phase === 'do') { doing(d, b, dt); return; }
  if (b.x == null) { d.phase = 'do'; arrive(d, b); return; }
  if (b.type === 'fruit' && !b.ref.parent) { finish(d); return; }
  if ((b.type === 'gather' || b.type === 'crack') && !onGround(b.ref)) { finish(d); return; }
  if (b.type === 'fight') { // rival moves, so follow; give up if the prize is gone
    const o = b.ref;
    if (!sim.colony.includes(o) || (b.prize === 'food' ? !busyAtBush(o) : !o.carry)) { d.thought = 'Never mind, they\'re done.'; finish(d); return; }
    b.x = o.x; b.z = o.z;
  }
  if (b.type === 'mate') { // partner moves, so follow; give up if they're no longer available
    if (!sim.colony.includes(b.ref) || !canMate(b.ref)) { d.thought = `${b.ref.name} has other things on their mind.`; finish(d); return; }
    b.x = b.ref.x; b.z = b.ref.z;
  }
  if (b.type === 'sleep' && d.energy < 8) { b.x = null; d.thought = 'Can\'t make it… napping here.'; return; }
  const dd = dist(b.x, b.z, d.x, d.z);
  if (dd <= b.stop) { d.phase = 'do'; d.pt = 0; arrive(d, b); return; }
  // Stuck? Try the other way round, then give up on this target for a while.
  if (!b.prog || dd < b.prog.d - 0.5) b.prog = { d: dd, t: sim.time };
  else if (sim.time - b.prog.t > 2.5 && !b.flipped) { d.side *= -1; b.flipped = true; b.prog.t = sim.time; }
  else if (sim.time - b.prog.t > 3) {
    if (b.ref) avoid(d, b.ref, 45);
    d.thought = 'Can\'t get there from here. I\'ll try something else.';
    finish(d); return;
  }
  stepToward(d, b.x, b.z, (b.run ? 3.2 : 1.6) * g.speed * (d.hurtUntil > sim.time ? 0.7 : 1), dt);
  d.anim = b.run ? 'run' : 'walk';
  if (sim.time - b.t0 > 40) finish(d);
}
