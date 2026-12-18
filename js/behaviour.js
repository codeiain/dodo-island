// Carrying out actions (walking, eating, foraging, sleeping, courting), the
// body's needs, and death. Every function works on one dodo `d`.
import { rand, dist } from './util.js';
import { sim, note, MATURE, MATE_COOLDOWN, BALANCE, pace } from './state.js';
import { thingsNear, blocked, biomeAt, BIOMES, MAX_BERRIES, freeNear, plantBush, canPlant, cellAt } from './world.js';
import { learn, perceive, avoid } from './memory.js';
import { choose, busyAtBush } from './brain.js';
import { record, reward, lifeEnded, study, tagSkill, wellbeing, REWARD, CARE } from './learner.js';
import { eatFruit } from './fruit.js';
import { effects, weatherAt, shelterLevel, wetAt } from './weather.js';
import { daylight, days, DAY } from './daynight.js';
import { addItem, makeItem, items, takeItem, onGround, shelters, startShelter, deposit, work, combine, wear, scatter, hutTierOf, hasRoom, takes, designName, role, POWER, MATERIALS, bestPower, fires, feedFire, nearFire, nearWater } from './crafts.js';
const PROPS0 = { hard: 0, sharp: 0, long: 0, heavy: 0, bind: 0 }; // an empty beak
import { canMate, layEgg, removeDodo, age, grown, kin, colonyOf } from './colony.js';
import { coldFactor, muscle, poisonFactor, upkeep, sat, capabilities } from './genes.js';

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
  d.heard = { x: f.x, z: f.z };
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
  // Never past the target, and in pieces of at most half a metre so an obstacle still stops him even with the
  // bigger time steps of fast mode (see fastStep in BALANCE).
  let left = Math.min(speed * dt, Math.hypot(tx - d.x, tz - d.z));
  while (left > 1e-6) {
    const s = Math.min(0.5, left), nx = d.x + Math.sin(d.dir) * s, nz = d.z + Math.cos(d.dir) * s;
    if (blocked(nx, nz)) break;
    d.x = nx; d.z = nz; left -= s;
  }
}

// ---- Beak work ----
// Chance a beak task succeeds: mostly the beak-skill gene, plus practice in life.
// Grasping feet (a body feature) steady the work.
const skill = d => Math.min(1, d.genes.beak * 0.7 + d.practice * 0.5 + 0.5 * sat(d.genes.hands));
// With grasping feet he holds his tool in a foot while he eats, instead of putting it down.
const freeBeak = d => { if (d.genes.hands < 0.5) dropCarry(d); };
const practise = d => { d.practice = Math.min(1, d.practice + 0.03); };

// Put down whatever is in his beak (he needs it free to eat).
export function dropCarry(d) {
  if (!d.carry) return;
  addItem(d.carry, d.x + Math.sin(d.dir + 1.5) * 0.6, d.z + Math.cos(d.dir + 1.5) * 0.6);
  d.carry = null;
}

// A tool wears with use; if it breaks, it's gone.
function use(d, amount) {
  if (d.carry && d.carry.made && wear(d.carry, amount)) { d.thought = `My ${d.carry.name} broke!`; learn(d, `My ${d.carry.name} broke`); d.carry = null; }
}

// ---- Skills and culture ----
export const SKILLS = { crack: 'crack coconuts with a tool', chop: 'chop branches', cut: 'cut fibre', tinker: 'make better tools',
  fire: 'make fire', stoke: 'keep a fire going', build: 'build a shelter that stands', upgrade: 'make shelters better', farm: 'grow berry bushes from seeds', quarry: 'quarry stones from rocks',
  dig: 'dig up roots', climb: 'climb trees for food', fish: 'catch fish',
  keepWarm: 'keep warm in the cold (huddling, by a fire)', keepDry: 'take shelter from rain and storms' };

// He just pulled something off: it becomes (or reinforces) a skill he can
// teach, and dodos who can see him learn a little just by watching.
function succeed(d, skill) {
  const sk = d.mem.skills;
  if (!sk.has(skill)) { sk.set(skill, []); learn(d, `New skill: how to ${SKILLS[skill]}`); }
  const watchers = sim.colony.filter(o => o !== d && !asleep(o) && dist(o.x, o.z, d.x, d.z) < o.genes.sight);
  tagSkill(d, skill, watchers); // the experience is filed (and shared) once its outcome is known
  sim.stats.taught += watchers.length;
}

// Skills the teacher has that the student lacks.
export const teachable = (t, s) => [...t.mem.skills.keys()].filter(k => !s.mem.skills.has(k) && t.mem.skills.get(k).length);

// A lesson: the student takes in the teacher's experiences of each skill it
// lacks (as if it had lived them, a few times over), gets a little practice,
// and now has the skill to pass on itself.
function lesson(d, a) {
  d.anim = 'peck';
  const s = a.ref;
  if (!sim.colony.includes(s)) { finish(d); return; }
  if (d.pt < 3) return;
  const skills = teachable(d, s);
  for (const k of skills) {
    const exps = d.mem.skills.get(k);
    for (let i = 0; i < 2; i++) s.L.buffer.push(...exps);
    s.mem.skills.set(k, exps.slice());
    learn(s, `${d.name} taught me how to ${SKILLS[k]}`);
    sim.stats.lessons++;
    if (!sim.stats.taughtSkills.includes(k)) { sim.stats.taughtSkills.push(k); note(`${d.name} taught ${s.name} how to ${SKILLS[k]}, the first lesson of its kind`); }
  }
  s.practice = Math.min(1, s.practice + 0.05);
  // A builder also passes on what he knows works in a shelter (and what makes it fall in).
  if (d.mem.skills.has('build') || d.mem.skills.has('upgrade'))
    for (const k of Object.keys(s.mem.partValue)) s.mem.partValue[k] += 0.5 * (d.mem.partValue[k] - s.mem.partValue[k]);
  if (skills.length) {
    reward(d, REWARD.teach * (kin(d, s) ? 2 : 1));
    learn(d, `Taught ${s.name} how to ${SKILLS[skills[0]]}`);
    d.thought = `There, ${s.name}. Now you know how to ${SKILLS[skills[0]]}.`;
  }
  finish(d); if (s.act && s.act.type === 'lesson') finish(s);
}

// A new best tool for the colony is news.
function invention(d, it) {
  if (!it.made) return;
  const q = bestPower(it), b = sim.stats.bestTool;
  if (q > (b ? b.q : 0.3) + 0.03) {
    sim.stats.bestTool = { name: it.name, q, by: d.name };
    note(`${d.name} made a ${it.name}, the colony's best tool yet (${q.toFixed(2)})`);
  }
}

function gather(d, a) {
  d.anim = 'peck';
  if (d.pt < 0.6) return;
  const it = a.ref;
  if (onGround(it)) {
    dropCarry(d);
    d.carry = takeItem(it);
    // Nesting urge: picking up building material feels good while his colony has a hut going up.
    if (MATERIALS.includes(it.kind) && !it.made && shelters.some(s => s.colony === d.colony && s.tier < 1)) reward(d, REWARD.gatherNest);
    if (!d.mem.picked) { d.mem.picked = true; learn(d, `Picked up a ${it.name} with my beak`); }
  } else d.thought = 'Someone else took it.';
  finish(d);
}

function crack(d, a) {
  d.anim = 'peck';
  if (d.pt < 1.6) return;
  const co = a.ref, tool = d.carry, power = POWER.crack(tool ? tool.props : { hard: 0, heavy: 0 });
  if (!onGround(co)) { d.thought = 'Gone. Someone got there first.'; finish(d); return; }
  practise(d);
  // With nothing hard and heavy in his beak, a coconut almost never opens.
  if (Math.random() < Math.min(0.95, skill(d) * muscle(d.genes) * (0.08 + power * 1.1))) {
    takeItem(co);
    addItem('shell', co.x, co.z); // the empty shell stays: hard, a little sharp
    sim.stats.cracked++; if (power > 0.3) sim.stats.stoneCracks++;
    d.food = Math.min(100, d.food + 35);
    d.water = Math.min(100, d.water + 20); // coconut water
    reward(d, REWARD.bite);
    if (power > 0.3) succeed(d, 'crack');
    if (power > 0.3 && !d.mem.cracked) { d.mem.cracked = true; learn(d, `A ${tool.name} cracks coconuts open!`); }
    d.thought = 'Coconut! Delicious.';
  } else d.thought = tool ? 'Missed. Try again.' : 'Can\'t get into it with just my beak…';
  use(d, 0.03);
  finish(d);
}

function build(d, a) {
  d.anim = 'peck';
  if (d.pt < 1.2) return;
  const it = d.carry;
  let s = a.ref && shelters.includes(a.ref) ? a.ref : null;
  if (!it || (s ? !takes(s, it) : it.kind === 'coconut' || it.kind === 'seed')) { finish(d); return; }
  practise(d);
  if (Math.random() > 0.3 + 0.7 * skill(d)) { dropCarry(d); d.thought = 'Oops, dropped it.'; finish(d); return; }
  if (!s) {
    s = startShelter(a.x, a.z);
    s.colony = d.colony;
    // The whole colony learns where the new site is, so they bring parts to the same place.
    for (const o of sim.colony) if (o.colony === d.colony) o.mem.huts.add(s.id);
    learn(d, `Put a ${it.name} down to start a shelter`);
  }
  const before = s.tier, res = deposit(s, it);
  d.carry = null;
  // He remembers what this kind of part did (see partValue in memory.js), so he works out what's worth adding.
  const r = role(it.props), pv = d.mem.partValue;
  const score = res === 'built' ? 2 : res === 'better' ? 1 + (s.tier - before) * 0.5 : res === 'collapsed' ? -2 : res === 'repaired' ? 0.3 : 0;
  pv[r] += 0.3 * (score - pv[r]);
  s.builders.add(d.id);
  reward(d, REWARD.nest); // the nesting urge: putting parts together feels good, whatever comes of it
  const name = designName(s);
  if (res === 'built') {
    sim.stats.huts++;
    sim.stats.maxTier = Math.max(sim.stats.maxTier || 0, s.tier);
    reward(d, REWARD.built);
    succeed(d, 'build');
    learn(d, `Made a ${name} that keeps the weather off!`);
    if (sim.stats.huts === 1) note(`${d.name} made the island's first shelter: a ${name}`);
    else note(`${d.name} made a ${name} for the ${colonyOf(d).name}` + (s.builders.size > 1 ? ` (${s.builders.size} dodos helped)` : ''));
    d.thought = `It stands, and it keeps the rain off! A ${name}.`;
  } else if (res === 'better') {
    sim.stats.maxTier = Math.max(sim.stats.maxTier || 0, s.tier);
    reward(d, REWARD.built * s.tier); succeed(d, 'upgrade');
    learn(d, `Adding a ${it.name} made the ${name} better`);
    if (s.tier > (sim.stats.bestShelter || 1)) { sim.stats.bestShelter = s.tier; note(`${d.name}'s colony now has a level-${s.tier} ${name}, the best shelter yet`); }
    d.thought = `The ${name} is better now (level ${s.tier}).`;
  } else if (res === 'collapsed') {
    reward(d, REWARD.collapse);
    sim.stats.collapses = (sim.stats.collapses || 0) + 1;
    learn(d, 'Too much roof for the frame: it fell in. More poles, or tie them.');
    d.thought = 'Oh no, the roof fell in!';
  } else d.thought = res === 'repaired' ? `Patched up the ${name}.` : `Added a ${it.name} to the ${name}.`;
  finish(d);
}

// Try the item in his beak on an item on the ground.
function tinker(d, a) {
  d.anim = 'peck';
  if (d.pt < 1.4) return;
  const t = a.ref;
  if (!d.carry || !onGround(t)) { finish(d); return; }
  practise(d);
  const r = combine(d.carry, t, skill(d), !wetAt(d.x, d.z)); // sparks only catch in dry weather (a sandstorm is dry)
  if (r.fire) {
    sim.stats.fires++;
    reward(d, REWARD.fire); succeed(d, 'fire');
    d.thought = 'Sparks… and the tinder caught! FIRE!';
    if (!d.mem.madeFire) { d.mem.madeFire = true; learn(d, 'Striking stones near dry leaves makes fire!'); }
    if (sim.stats.fires === 1) note(`${d.name} made fire by striking stones!`);
    use(d, 0.04); finish(d); return;
  }
  if (r.result) { d.carry = r.result; d.thought = `I made a ${r.result.name}!`; }
  else if (r.changed) d.thought = `The ${t.name} is getting sharper.`;
  else if (r.broke) d.thought = 'It shattered.';
  else d.thought = r.failed || 'Nothing useful happens.';
  if (r.better) {
    reward(d, REWARD.tinker); succeed(d, 'tinker');
    const made = r.result || t;
    learn(d, `Made a ${made.name}`);
    invention(d, made);
  }
  if (!r.nothing) use(d, 0.04);
  finish(d);
}

// Branches from a palm: far easier with something sharp and heavy.
function harvest(d, a) {
  d.anim = 'peck';
  if (d.pt < 2) return;
  const t = a.ref, chop = POWER.chop(d.carry ? d.carry.props : PROPS0);
  if (t.kind === 'rock') { quarry(d, t); return; }
  practise(d);
  if (Math.random() < Math.min(0.95, skill(d) * muscle(d.genes) * (0.15 + chop * 1.5))) {
    scatter(t, 'stick', 1 + Math.floor(chop * 4)); scatter(t, 'leaf', 1);
    t.bareUntil = sim.time + 60;
    d.thought = chop > 0.2 ? `Chopped branches off ${t.name}.` : `Tugged a branch loose.`;
    if (chop > 0.2) succeed(d, 'chop');
    if (chop > 0.2 && !d.mem.chopped) { d.mem.chopped = true; learn(d, `A ${d.carry.name} chops branches off palms`); }
  } else d.thought = 'Too tough to tear off.';
  use(d, 0.06);
  finish(d);
}

// Stones from a rock: with a bare beak it almost never works; something hard and heavy (a hammerstone)
// breaks them off, and a strong dodo does better. This is how a colony gets enough stone to build in stone.
function quarry(d, t) {
  const crack = POWER.crack(d.carry ? d.carry.props : PROPS0);
  practise(d);
  if (Math.random() < Math.min(0.9, skill(d) * muscle(d.genes) * (0.03 + crack * 0.9))) {
    scatter(t, 'stone', crack > 0.6 ? 2 : 1);
    t.bareUntil = sim.time + 50;
    sim.stats.quarried = (sim.stats.quarried || 0) + 1;
    d.thought = 'Broke a stone off!';
    if (crack > 0.3) succeed(d, 'quarry');
    if (crack > 0.3 && !d.mem.quarried) { d.mem.quarried = true; learn(d, `A ${d.carry.name} breaks stones off rocks`); }
    if (sim.stats.quarried === 1) note(`${d.name} broke a stone off a rock: the island's first quarrying`);
  } else d.thought = d.carry ? 'Chipped it, nothing came off.' : 'Ow. My beak can\'t break rock.';
  use(d, 0.08);
  finish(d);
}

// ---- What body parts make possible ----
// Anyone can try these, but without the right body part they almost never work: digging needs claws, climbing
// needs grip, fishing needs flippers (see capabilities() in genes.js). Once a lineage has evolved the part, a
// whole new way of eating opens up, and its dodos can learn it and teach it.
const ROOTS = { grass: 1, forest: 0.8, wetland: 0.6, tundra: 0.4, desert: 0.3 }; // how rich each biome's soil is in roots
function dig(d, a) {
  d.anim = 'peck';
  if (d.pt < 2) return;
  const c = cellAt(d.x, d.z), claw = capabilities(d.genes).claw;
  if (!c || c.dugUntil > sim.time) { d.thought = 'Already dug up here.'; finish(d); return; }
  practise(d);
  if (Math.random() < ROOTS[biomeAt(d.x, d.z)] * Math.min(0.9, (0.03 + claw * 0.8) * muscle(d.genes))) {
    d.food = Math.min(100, d.food + 15); d.water = Math.min(100, d.water + 2); reward(d, REWARD.bite);
    c.dugUntil = sim.time + 300;
    d.thought = 'Dug up a juicy root!';
    if (claw > 0.15) succeed(d, 'dig');
    sim.stats.dug = (sim.stats.dug || 0) + 1;
    if (claw > 0.15 && !sim.stats.firstDig) { sim.stats.firstDig = true; note(`${d.name} dug up roots with its claws, a new way to eat`); }
  } else { c.dugUntil = sim.time + 60; d.thought = claw > 0.15 ? 'Nothing here.' : 'Scratching at the ground with my beak… nothing.'; }
  finish(d);
}
function climb(d, a) {
  d.anim = 'hop';
  if (d.pt < 2.5) return;
  const t = a.ref, grip = capabilities(d.genes).grip;
  practise(d);
  if (Math.random() < Math.min(0.9, 0.02 + grip * 0.85)) {
    d.food = Math.min(100, d.food + 12); reward(d, REWARD.bite);
    if (t.name.startsWith('Palm') && items.filter(i => i.kind === 'coconut').length < 66) { const p = freeNear(t.x + rand(-1.5, 1.5), t.z + rand(-1.5, 1.5)); addItem('coconut', p.x, p.z); }
    t.climbUntil = sim.time + 60;
    d.thought = `Climbed ${t.name} and ate what was up there!`;
    if (grip > 0.15) succeed(d, 'climb');
    sim.stats.climbed = (sim.stats.climbed || 0) + 1;
    if (grip > 0.15 && !sim.stats.firstClimb) { sim.stats.firstClimb = true; note(`${d.name} climbed ${t.name} for food, a new way to eat`); }
  } else { d.energy = Math.max(0, d.energy - 4); d.thought = 'Slipped back down.'; }
  finish(d);
}
function fish(d, a) {
  d.anim = 'peck';
  if (d.pt < 3) return;
  const t = a.ref, flip = capabilities(d.genes).flipper;
  practise(d);
  d.water = 100;
  if (Math.random() < Math.min(0.9, 0.02 + flip * 0.8)) {
    d.food = Math.min(100, d.food + 25); reward(d, REWARD.bite * 2);
    t.fishUntil = sim.time + 40;
    d.thought = `Caught a fish in ${t.name}!`;
    if (flip > 0.15) succeed(d, 'fish');
    sim.stats.fished = (sim.stats.fished || 0) + 1;
    if (flip > 0.15 && !sim.stats.firstFish) { sim.stats.firstFish = true; note(`${d.name} swam out and caught a fish, a new way to eat`); }
  } else d.thought = flip > 0.15 ? 'It got away.' : 'Splashing about. The fish are far too quick for me.';
  finish(d);
}

// Fibre from a bush: needs something sharp.
function strip(d, a) {
  d.anim = 'peck';
  if (d.pt < 1.6) return;
  const t = a.ref, cut = POWER.cut(d.carry ? d.carry.props : PROPS0);
  practise(d);
  if (Math.random() < Math.min(0.95, skill(d) * (0.1 + cut * 2))) {
    scatter(t, 'fiber', cut > 0.4 ? 2 : 1);
    t.bareUntil = sim.time + 45;
    d.thought = 'Got some fibre.';
    if (cut > 0.2) succeed(d, 'cut');
    if (cut > 0.2 && !d.mem.stripped) { d.mem.stripped = true; learn(d, `A ${d.carry.name} cuts fibre from bushes`); }
  } else d.thought = 'Can\'t get the fibre off.';
  use(d, 0.04);
  finish(d);
}

// ---- Farming ----
// Plant the seed in his beak. Nothing comes of it for about 4 minutes, so a gardening urge (a small reward,
// like the nesting urge) gets him started; the real payoff is a new bush that he and his colony can eat from.
// When it first fruits the planter feels it (see cropReady) and it becomes a skill he can teach.
function plant(d, a) {
  d.anim = 'peck';
  if (d.pt < 2) return;
  const s = d.carry;
  if (!s || s.kind !== 'seed') { finish(d); return; }
  // He plants the spot just in front of him (a.px, a.pz), never where anyone stands: a bush blocks walking.
  if (!canPlant(a.px, a.pz) || sim.colony.some(o => dist(o.x, o.z, a.px, a.pz) < 1.6)) { d.thought = 'No room for a bush here.'; finish(d); return; }
  practise(d);
  const t = plantBush(a.px, a.pz, s.poison);
  t.planter = d.id; t.colony = d.colony;
  d.carry = null;
  d.mem.known.set(t.id, { t, v: 0, visits: 0, fruitful: true, left: 0, last: t.grownAt, rate: t.rate }); // he knows where it is
  reward(d, REWARD.plant);
  sim.stats.planted = (sim.stats.planted || 0) + 1;
  if (sim.stats.planted === 1) note(`${d.name} planted a seed, the first on the island`);
  learn(d, 'Planted a seed');
  d.thought = 'In you go, little seed. Grow!';
  finish(d);
}
// A planted bush just grew up: its planter (if still alive) is rewarded and gains the farming skill.
export function cropReady(t) {
  sim.stats.crops = (sim.stats.crops || 0) + 1;
  const d = sim.colony.find(o => o.id === t.planter);
  if (sim.stats.crops === 1) note(`The first planted bush is fruiting${d ? `: ${d.name} grew it` : ''}!`);
  if (!d) return;
  reward(d, REWARD.crop);
  succeed(d, 'farm');
  learn(d, `The seed I planted grew into ${t.name}!`);
  if (!d.mem.farmed) { d.mem.farmed = true; d.thought = 'My seed grew into a bush with berries! I can grow food!'; }
}

// Raise a stocked hut a tier with the tool in his beak. Others nearby helping makes it easier.
function workHut(d, a) {
  d.anim = 'peck';
  if (d.pt < 3) return;
  const s = a.ref;
  if (!d.carry || !shelters.includes(s)) { finish(d); return; }
  practise(d);
  // Many beaks make light work: each dodo close by adds to the odds.
  const helpers = sim.colony.filter(o => o !== d && dist(o.x, o.z, s.x, s.z) < 3);
  const res = work(s, d.carry, Math.min(1, skill(d) + 0.15 * helpers.length));
  const name = designName(s);
  if (res === 'better' || res === 'improved') {
    s.builders.add(d.id);
    if (res === 'better') {
      sim.stats.maxTier = Math.max(sim.stats.maxTier || 1, s.tier);
      reward(d, REWARD.built * s.tier); succeed(d, 'upgrade');
      for (const h of helpers) { reward(h, REWARD.built); s.builders.add(h.id); }
      learn(d, `Fitting the poles with a ${d.carry.name} made the ${name} better`);
      note(`${d.name} fitted the poles of a ${name} with a ${d.carry.name}: now level ${s.tier}` + (helpers.length ? `, helped by ${helpers.map(h => h.name).join(' & ')}` : ''));
      d.thought = `Level ${s.tier}! Tighter joints, stronger frame.`;
    } else { reward(d, REWARD.nest); d.thought = 'The poles fit a bit better now.'; }
  } else d.thought = res === 'weak' ? `My ${d.carry.name} can't cut wood. I need something sharp and heavy.` : 'Not quite. Keep at it.';
  if (res === 'weak' && !d.mem.needTool) { d.mem.needTool = true; learn(d, 'Fitting poles needs a cutting tool'); }
  use(d, 0.08);
  finish(d);
}

// ---- Keeping warm ----
// Waiting out the weather: if it worked (warmer or drier than when he started,
// in bad weather or at night), that's a weather skill he can teach.
const rough = d => { const k = weatherAt(d.x, d.z); return k === 'cold' || k === 'storm' || k === 'rain' || daylight() < 0.1; };
function weatherLesson(d, a) {
  if (a.w0 === undefined) return;
  if (!rough(d)) return;
  if (d.warmth > a.w0 + 0.03) succeed(d, 'keepWarm');
  else if (d.wet < a.wet0 - 0.03 || (weatherAt(d.x, d.z) !== 'cold' && d.wet < 0.1 && a.type === 'shelter')) succeed(d, 'keepDry');
}
function huddle(d, a) {
  d.anim = 'huddle';
  if (a.w0 === undefined) { a.w0 = d.warmth; a.wet0 = d.wet; }
  const gone = a.fire ? !fires.includes(a.ref) : !sim.colony.includes(a.ref) || dist(a.ref.x, a.ref.z, d.x, d.z) > 2.5;
  if (gone || d.pt > a.dur) { weatherLesson(d, a); finish(d); }
}
function stoke(d, a) {
  d.anim = 'peck';
  if (d.pt < 1) return;
  if (fires.includes(a.ref) && d.carry && !d.carry.made && MATERIALS.includes(d.carry.kind)) {
    feedFire(a.ref, d.carry.kind);
    d.thought = 'Keep it burning.';
    if (!d.mem.stoked) { d.mem.stoked = true; learn(d, 'Fires need feeding'); }
    d.carry = null;
    reward(d, REWARD.fire * 0.2); succeed(d, 'stoke');
  }
  finish(d);
}

// ---- Fighting ----
// Strength: mostly size, then how rested he is, less if still hurt, plus luck.
// A weapon in the beak helps.
// Horns and armour (body parts) count too.
const power = x => x.genes.size * x.genes.strength * (0.5 + x.energy / 200) * (x.hurtUntil > sim.time ? 0.7 : 1) * (1 + (x.carry ? POWER.fight(x.carry.props) * 0.8 : 0))
  * (1 + 0.8 * capabilities(x.genes).horn + 0.4 * capabilities(x.genes).armour) * rand(0.6, 1.4);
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
  use(d, 0.1); use(o, 0.1);
  d.thought = won ? (a.prize === 'food' ? `Ha! ${a.bush} is mine now.` : `Got ${o.name}'s ${d.carry ? d.carry.name : 'prize'}!`) : `Ow. ${o.name} is too strong for me.`;
  o.thought = won ? `Ow. ${d.name} drove me off.` : `I saw off ${d.name}!`;
  finish(d); if (o.act && o.act.type === 'brawl') o.act = null;
}

function arrive(d, a) {
  if (a.type === 'teach') {
    const s = a.ref;
    if (!sim.colony.includes(s) || asleep(s) || (s.act && s.act.lock) || !teachable(d, s).length) { finish(d); return; }
    start(s, { type: 'lesson', x: null, lock: true, ref: d, why: `${d.name} is showing me something.` });
  }
  if (a.type === 'fight') {
    const o = a.ref;
    if (!sim.colony.includes(o) || (a.prize === 'food' ? !busyAtBush(o) : !o.carry)) { d.thought = 'Never mind.'; finish(d); return; }
    if (a.prize === 'food') a.bush = o.act.ref.t.name;
    // The rival has to stand and fight.
    start(o, { type: 'brawl', x: null, lock: true, ref: d, prev: o.act && o.act.ref, why: `${d.name} is attacking me!` });
  }
  if (a.type === 'heard') {
    const f = sim.fruit.find(f => dist(f.x, f.z, d.x, d.z) < 2.5);
    if (f) { f.seenBy.add(d.id); start(d, { type: 'fruit', ref: f, x: f.x, z: f.z, stop: 0.85, why: 'Fruit! Just as I hoped.' }); }
    else { resolveHeard(d, false); finish(d); }
  }
  if (a.type === 'sleep') {
    if (a.ref && a.ref.tier !== undefined && !hasRoom(a.ref, d) && hutTierOf(d) < a.ref.tier) { d.thought = 'The hut is full. I\'ll sleep out here.'; avoid(d, a.ref, 60); }
    const hutT = hutTierOf(d), p = hutT > 0 || thingsNear(d.x, d.z, 3).find(t => t.kind === 'palm' && dist(t.x, t.z, d.x, d.z) < 2.7);
    d.sleepPalm = !!p; // palm shade or a hut
    // Faster metabolism recovers faster. A hut beats a palm's shade, and better huts add more (see effects() in weather.js).
    d.sleepRate = (hutT ? 4.5 : p ? 4 : 2) * d.genes.metabolism * rand(0.9, 1.1);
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

// ---- Poison berries ----
// Some bushes grow poisonous berries (`t.poison`, 0.5..1). They taste fine and feed him, but the poison
// builds up in his body (`d.toxic`) and makes him sick: he loses food and energy for a while, and too much
// kills. Poison resistance (a gene) cuts how much builds up. When he feels ill he remembers that bush is bad,
// and so do colony mates close enough to see him retching. (Berries look purple to us, but dodos don't see that.)
function poisoned(d, t) {
  const load = 0.28 * t.poison * poisonFactor(d.genes);
  d.toxic += load;
  reward(d, -REWARD.poisonShock * load);
  if (d.toxic < 0.1 || d.mem.poisonous.has(t.id)) return; // a resistant dodo may not even notice
  d.mem.poisonous.add(t.id);
  avoid(d, d.mem.known.get(t.id) || t, 600);
  d.thought = `Urgh, ${t.name}'s berries made me sick!`;
  learn(d, `${t.name}'s berries are poisonous`);
  for (const o of sim.colony) if (o !== d && o.colony === d.colony && !asleep(o) && dist(o.x, o.z, d.x, d.z) < 10 && !o.mem.poisonous.has(t.id)) {
    o.mem.poisonous.add(t.id);
    avoid(o, o.mem.known.get(t.id) || t, 600);
    learn(o, `${d.name} got sick on ${t.name}'s berries. Stay away.`);
  }
  if (sim.stats.poisonedBushes === undefined) sim.stats.poisonedBushes = 0;
  sim.stats.poisonedBushes++;
}

// Bush foraging: check for berries, update what he believes about the bush, eat.
function forage(d, a) {
  const k = a.ref, t = k.t;
  freeBeak(d);
  // One dodo per bush: if someone's already eating here, he can't just join in.
  if (!a.checked && d.pt < 0.1) {
    // ...unless it's family: family can share.
    const occ = sim.colony.find(o => o !== d && !kin(d, o) && busyAtBush(o) && o.act.ref.t === t && o.pt > d.pt);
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
  // A throat pouch (a body feature) holds up to 3 berries at full size, to eat later when hungry.
  const room = d.stash.length < Math.floor(6 * sat(d.genes.pouch) + 0.2); // up to 6 berries in a huge pouch
  if (t.berries > 0 && (d.food < 92 || room)) {
    d.anim = 'eat';
    if (d.pt - a.next > 0.8) {
      t.berries--; a.next = d.pt; a.ate++;
      // Eating spreads seed: now and then a seed drops by the bush, which a dodo could plant (see plant()).
      if (Math.random() < 0.12 && items.filter(i => i.kind === 'seed').length < 25) {
        const p = freeNear(t.x + rand(-2.2, 2.2), t.z + rand(-2.2, 2.2)), s = makeItem('seed');
        s.poison = t.poison || 0; addItem(s, p.x, p.z);
      }
      if (d.food >= 92) { d.stash.push(t.poison || 0); d.thought = 'Saving this one in my pouch for later.'; return; }
      d.food = Math.min(100, d.food + 22); d.water = Math.min(100, d.water + 4); reward(d, REWARD.bite);
      if (t.planted) t.eaten = (t.eaten || 0) + 1;
      if (t.poison) { poisoned(d, t); if (d.mem.poisonous.has(t.id)) { k.left = t.berries; k.last = sim.time; finish(d); return; } }
    }
  } else if (d.pt - a.next > 0.4) {
    k.left = t.berries; k.last = sim.time;
    if (a.ate) d.thought = `Ate ${a.ate} berr${a.ate > 1 ? 'ies' : 'y'}. Yum.`;
    finish(d);
  }
}

// He got to a hut and it's full: no shelter for him there. He remembers for a while and thinks again.
function hutFull(d, s) {
  if (!s || s.tier === undefined || !shelters.includes(s) || hutTierOf(d) >= s.tier || hasRoom(s, d)) return false;
  d.thought = `The hut's full (${s.occupants.size} inside). No room for me.`;
  if (!d.mem.hutFull) { d.mem.hutFull = true; learn(d, 'Huts only hold so many. Bigger huts hold more.'); }
  avoid(d, s, 60);
  finish(d);
  return true;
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
    layEgg(d, p);
    for (const x of [d, p]) {
      x.food = Math.max(0, x.food - 10); // making an egg costs food
      x.mateReadyAt = sim.time + MATE_COOLDOWN / pace();
      x.longing = 0;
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
    d.anim = 'eat'; freeBeak(d);
    const f = a.ref;
    if (d.pt > 1.2 && !f.eaten) {
      eatFruit(f);
      d.food = Math.min(100, d.food + 30);
      reward(d, REWARD.bite);
      if (!d.mem.ateFruit++) learn(d, 'Fruit from the sky is delicious');
      if (d.heard && dist(d.heard.x, d.heard.z, f.x, f.z) < 2.5) resolveHeard(d, true);
    }
    if (d.pt > 1.6 || f.eaten) finish(d);
  } else if (a.type === 'bush') forage(d, a);
  else if (a.type === 'sleep') sleep(d, dt);
  else if (a.type === 'mate') court(d, a);
  else if (a.type === 'court') { d.anim = 'court'; if (d.pt > 4) finish(d); }
  else if (a.type === 'idle') { d.anim = 'idle'; if (d.pt > a.dur) finish(d); }
  else if (a.type === 'shelter') {
    d.anim = 'idle';
    if (a.w0 === undefined) {
      a.w0 = d.warmth; a.wet0 = d.wet;
      if (hutFull(d, a.ref)) return;
    }
    if (d.pt > a.dur) { weatherLesson(d, a); finish(d); }
  }
  else if (a.type === 'gather') gather(d, a);
  else if (a.type === 'crack') crack(d, a);
  else if (a.type === 'build') build(d, a);
  else if (a.type === 'fight') brawl(d, a);
  else if (a.type === 'combine') tinker(d, a);
  else if (a.type === 'huddle') huddle(d, a);
  else if (a.type === 'drink') {
    d.anim = 'peck';
    if (d.pt > 2) {
      // The taste of water is worth as much as he was thirsty: drinking when full is no treat
      // (otherwise wetland dodos, with a pond everywhere, learned to drink all day and starved).
      reward(d, REWARD.bite * 2 * Math.min(1, (100 - d.water) / 50)); d.water = 100;
      if (!d.mem.drank) { d.mem.drank = true; learn(d, `There's water at ${a.ref.name}`); }
      d.thought = 'Ahh, water.'; finish(d);
    }
  }
  else if (a.type === 'teach') lesson(d, a);
  else if (a.type === 'lesson') { d.anim = 'idle'; if (d.pt > 5) finish(d); } // the teacher ends it; this is a safety net
  else if (a.type === 'stoke') stoke(d, a);
  else if (a.type === 'harvest') harvest(d, a);
  else if (a.type === 'strip') strip(d, a);
  else if (a.type === 'work') workHut(d, a);
  else if (a.type === 'plant') plant(d, a);
  else if (a.type === 'dig') dig(d, a);
  else if (a.type === 'climb') climb(d, a);
  else if (a.type === 'fish') fish(d, a);
  else if (a.type === 'brawl') { d.anim = 'fight'; if (d.pt > 3) finish(d); } // the attacker settles it; this is a safety net
  else if (a.type === 'pet') { d.anim = 'hop'; if (d.pt > 1.6) finish(d); }
  else { d.anim = a.type === 'call' ? 'hop' : 'peck'; if (d.pt > 1.6) finish(d); }
}

function die(d, cause) {
  dropCarry(d);
  lifeEnded(d, cause === 'old' ? 0 : REWARD.death);
  // Grief: family feel an untimely death deeply, the colony a little.
  if (cause !== 'old') for (const o of sim.colony) if (o !== d && (kin(o, d) || o.colony === d.colony)) {
    const family = kin(o, d);
    reward(o, REWARD.death * (family ? CARE.family : CARE.colony));
    if (family) learn(o, `${d.name} ${cause === 'starved' ? 'starved' : cause === 'thirst' ? 'died of thirst' : cause === 'poison' ? 'ate poison berries and died' : 'froze'}. I miss them.`);
  }
  if (cause === 'starved') sim.stats.starved++; else if (cause === 'froze') sim.stats.froze++; else if (cause === 'thirst') sim.stats.thirst = (sim.stats.thirst || 0) + 1; else if (cause === 'poison') sim.stats.poisoned = (sim.stats.poisoned || 0) + 1; else sim.stats.old++;
  note(`${d.name} (gen ${d.gen}) ${cause === 'starved' ? 'starved' : cause === 'froze' ? 'froze to death' : cause === 'thirst' ? 'died of thirst' : cause === 'poison' ? 'died of poison berries' : 'died of old age'} aged ${days(age(d)).toFixed(1)} days`
    + (d.children ? `, leaving ${d.children} egg${d.children > 1 ? 's' : ''}` : ''));
  removeDodo(d);
}

// Warmth and wetness. Cold weather (and wind and rain) draws warmth away, more
// so when wet; a bigger body keeps heat better. Shelter, huddling close to
// others and sitting by a fire all help. Rain and storms soak him unless he's
// under cover; he dries off in shelter, in the sun and by a fire.
const clamp01 = v => Math.max(0, Math.min(1, v));
function updateWarmth(d, dt, a) {
  const k = weatherAt(d.x, d.z), lvl = shelterLevel(d), fire = nearFire(d.x, d.z), still = !a || d.phase === 'do';
  const hut = hutTierOf(d); // 0 = not in a hut, or the hut is full (a palm's shade is only level 1)
  let close = 0; // dodos huddled within 1.6 m (from the grid, not by checking every dodo)
  for (const o of dodosNear(d.x, d.z)) if (o !== d && (!o.act || o.phase === 'do') && Math.abs(o.x - d.x) < 1.6 && Math.abs(o.z - d.z) < 1.6) close++;
  const bio = BIOMES[biomeAt(d.x, d.z)];
  // Rain soaks him, and so does a damp biome (the wetland), unless he's under cover.
  const wetSky = wetAt(d.x, d.z); // a desert sandstorm is dry
  let soak = (wetSky ? (k === 'rain' ? 0.02 : 0.045) : 0) + bio.damp * 0.008;
  soak *= lvl >= 2 ? 0 : hut ? 0.2 : lvl === 1 ? 0.4 : 1;
  const dry = soak ? 0 : 0.008 + (k === 'heat' ? 0.03 : 0) + (lvl ? 0.01 : 0);
  d.wet = clamp01(d.wet + dt * (soak - dry - (fire ? 0.05 : 0)));
  // Nights are chilly even in fine weather.
  // Cold biomes (the tundra) are always chilly; trees break the wind.
  // Water is cold: the air off a pond chills him, unless it's hot (then it just cools him, see weather.js).
  const hot = k === 'heat' || bio.heat > 0, pond = nearWater(d.x, d.z);
  const chill = ((k === 'cold' ? 0.007 : k === 'storm' ? 0.004 : k === 'rain' ? 0.002 : 0) + 0.002 * (1 - daylight()) + bio.cold * 0.006 + (pond && !hot ? 0.002 : 0)) * (bio.shade ? 0.8 : 1) * BALANCE.chill;
  // A palm's shade cuts heat loss a quarter; a hut cuts it much more, and each tier holds the warmth in better
  // (tier 1 keeps 65%, tier 2 42%, tier 3 27%, tier 4 18%). Cold hardiness (a gene) cuts it further.
  const keep = hut ? Math.max(0.1, 0.65 ** hut) : lvl ? 0.75 : 1;
  const loss = chill * (1 + 1.5 * d.wet) / d.genes.size * keep * coldFactor(d.genes) / (1 + 0.7 * (still ? close : 0));
  // He warms up whenever the weather itself isn't cold or wet (nights included,
  // so a soaked dodo can recover once the sky clears), and a dry hut warms him in any weather.
  // In a cold biome (the tundra) only the daytime sun warms him; at night it's harsh even in fine weather.
  const harsh = k === 'cold' || k === 'storm' || k === 'rain' || (bio.cold > 0 && daylight() < 0.3);
  // Fire supplies heat: a strong warmth within 4.5 m, enough to beat a cold snap.
  // A hut also holds in body heat while he rests: +0.006 a second per tier (a fire still beats it).
  const gain = (harsh ? 0 : 0.01) + (lvl ? 0.004 * lvl : 0) + (hut && still ? 0.006 * hut : 0) + (fire ? 0.09 : 0) + (still ? close * 0.004 : 0);
  d.warmth = clamp01(d.warmth + dt * (gain - loss));
  d.chilled = d.warmth < 0.25 ? d.chilled + dt : Math.max(0, d.chilled - dt);
  if (d.warmth < 0.6) reward(d, -REWARD.coldPain * (0.6 - d.warmth) / 0.6 * dt);
  reward(d, -REWARD.wetMisery * d.wet * dt);
  // Home comfort: a hut feels good on a cold, wet or dark night, more so the better it is.
  if (hut && still && (harsh || daylight() < 0.15)) reward(d, REWARD.home * hut * dt);
}

// ---- Where everyone is: a grid of 4 m squares, rebuilt each step, so "who's next to me" doesn't mean
// checking every dodo on the island (that grew with the square of the population).
const GRID = 4, dodoGrid = new Map();
const gkey = (ix, iz) => ix * 1000 + iz;
export function indexDodos() {
  dodoGrid.clear();
  for (const d of sim.colony) { const k = gkey(Math.floor(d.x / GRID), Math.floor(d.z / GRID)); let a = dodoGrid.get(k); if (!a) dodoGrid.set(k, a = []); a.push(d); }
}
// Dodos in the 3×3 squares around (x, z): everyone within 4 m, and some a little further.
function* dodosNear(x, z) {
  const ix = Math.floor(x / GRID), iz = Math.floor(z / GRID);
  for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const l = dodoGrid.get(gkey(ix + a, iz + b)); if (l) yield* l; }
}

// Caring: each dodo feels how others are doing, weighted by closeness: family
// at half his own weight, the rest of his colony at a tenth, other colonies not at all. So a family member
// eating or getting warm feels good to him, and their hunger feels bad.
export function care() {
  const now = new Map(sim.colony.map(d => [d, wellbeing(d) - (1 - d.warmth) * 0.5]));
  const change = new Map(sim.colony.map(d => [d, d.wbLast === undefined ? 0 : now.get(d) - d.wbLast]));
  for (const d of sim.colony) {
    let felt = 0;
    for (const o of sim.colony) if (o !== d) felt += change.get(o) * (kin(d, o) ? CARE.family : o.colony === d.colony ? CARE.colony : 0);
    if (felt) reward(d, felt * 10);
  }
  for (const d of sim.colony) d.wbLast = now.get(d);
}

// One simulation step for one dodo.
export function updateDodo(d, dt) {
  const g = d.genes, a = d.act, w = effects(d);
  updateWarmth(d, dt, a);
  const cold = 1 - d.warmth; // being cold burns food and saps energy
  const moving = a && d.phase === 'go' && a.x != null;
  const running = moving && a.run;
  const sleeping = asleep(d);
  // Food: faster metabolism, bigger body and longer sight all burn more.
  // Weather multiplies both (see weather.js).
  // A skilled beak costs food too (the brain power and muscle behind it).
  // Poison (see forage) wears off slowly; while it's in him he's sick.
  d.toxic = Math.max(0, d.toxic - dt * 0.01);
  const sick = Math.max(0, d.toxic - 0.1);
  // (upkeep() in genes.js: what his body costs to run, also used by the time skip.)
  d.food = Math.max(0, d.food - dt * w.food * ((sleeping ? 0.22 : running ? 0.75 : 0.5) * g.metabolism * g.size + upkeep(g)) * (1 + 0.8 * cold)
    - dt * sick * 2); // poison makes him throw up what he has eaten
  // Energy: moving costs more the faster he's built.
  if (!sleeping) d.energy = Math.max(0, d.energy - dt * (running ? 1.3 : moving ? 0.65 : 0.25)
    * (moving ? g.speed ** 2 * w.move : w.still) * (d.food === 0 ? 2 : 1) * (1 + 0.8 * cold + 1.5 * sick));
  if (sick) reward(d, -REWARD.sickPain * sick * dt);
  if (d.toxic > 1.3) { die(d, 'poison'); return; }
  if (d.energy === 0 && !sleeping) {
    reward(d, REWARD.collapse);
    start(d, { type: 'sleep', x: null, lock: true, why: 'Too tired… can\'t… walk…' });
  }
  // Water: runs out faster in heat, in dry biomes and when running; rain gives a sip if he's out in it.
  d.water = Math.max(0, d.water - dt * 0.3 * w.thirst * (running ? 1.5 : 1) * (sleeping ? 0.5 : 1));
  if (wetAt(d.x, d.z) && shelterLevel(d) === 0) d.water = Math.min(100, d.water + dt * 0.25);
  reward(d, REWARD.alive * dt);
  if (d.food < 30) reward(d, -REWARD.hungerPain * (1 - d.food / 30) * dt);
  if (d.water < 30) reward(d, -REWARD.thirstPain * (1 - d.water / 30) * dt);
  // The urge to breed builds over about a day once he's grown and free to.
  if (age(d) >= MATURE / pace() && sim.time >= d.mateReadyAt) d.longing = Math.min(1, d.longing + dt * pace() / DAY);
  if (d.longing > 0) reward(d, -REWARD.longing * d.longing * dt);
  if (d.energy < 20 && !sleeping) reward(d, -REWARD.tiredPain * (1 - d.energy / 20) * dt);
  d.starving = d.food === 0 ? d.starving + dt : 0;
  // Hungry with berries in his pouch: eat one.
  if (d.food < 30 && d.stash.length && !sleeping) {
    const p = d.stash.shift();
    d.food = Math.min(100, d.food + 22); reward(d, REWARD.bite);
    if (p) { d.toxic += 0.28 * p * poisonFactor(g); reward(d, -REWARD.poisonShock * 0.28 * p * poisonFactor(g)); }
    if (!d.mem.usedPouch) { d.mem.usedPouch = true; learn(d, 'Ate a berry I saved in my pouch'); }
  }
  // A fat hump (a body feature) lets him go longer without food.
  // (A store organ, a body part, also helps.)
  if (d.starving > BALANCE.starve * g.size * (1 + 1.6 * sat(g.fat) + 1.2 * capabilities(g).store)) { die(d, 'starved'); return; }
  if (d.chilled > BALANCE.freezeAfter) { die(d, 'froze'); return; }
  d.parched = d.water === 0 ? d.parched + dt : 0;
  if (d.parched > 40) { die(d, 'thirst'); return; }
  if (age(d) > d.lifespan) { die(d, 'old'); return; }

  // Looking around 4 times a second is plenty (it was every step, the third-biggest cost of the simulation).
  if (!(sim.time < d.lookAt)) { d.lookAt = sim.time + 0.25; perceive(d); }
  if (sim.time >= d.studyAt) { d.studyAt = sim.time + BALANCE.studyEvery; study(d); }
  if (!d.act) think(d);

  const b = d.act;
  if (!b) return;
  if (d.phase === 'do') { doing(d, b, dt); return; }
  if (b.x == null) { d.phase = 'do'; arrive(d, b); return; }
  if (b.type === 'fruit' && b.ref.eaten) { finish(d); return; }
  if ((b.type === 'gather' || b.type === 'crack' || b.type === 'combine') && !onGround(b.ref)) { finish(d); return; }
  if (b.type === 'teach' || (b.type === 'huddle' && !b.fire)) { // follow the dodo he's going to
    if (!sim.colony.includes(b.ref)) { finish(d); return; }
    b.x = b.ref.x; b.z = b.ref.z;
  }
  if ((b.type === 'huddle' && b.fire) || b.type === 'stoke') { if (!fires.includes(b.ref)) { d.thought = 'The fire went out.'; finish(d); return; } }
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
