// Reinforcement learning for action choice (Q-learning with experience replay).
// The goal is survival: staying fed and rested, not dying, and having chicks.
//
// The network is the whole brain: every decision comes from it. Every dodo has
// its own network (from its genes) and keeps training it in life.
// For every option the brain lists, the network predicts Q: how much reward
// will follow if he picks it. Reward is the change in wellbeing (food and
// energy kept up), a small bonus for seeing new ground and for mating, minus
// penalties for collapsing from exhaustion and a large one for dying. After
// each decision the previous one becomes an experience: (what he picked,
// reward since, options he had next). Replaying experiences teaches the network
//   Q(picked) ≈ reward + GAMMA * best Q of the next options.
import { sim } from './state.js';
export const TYPES = ['fruit', 'heard', 'bush', 'explore', 'wander', 'sleep', 'idle', 'mate', 'shelter', 'gather', 'crack', 'build', 'fight', 'combine', 'harvest', 'strip', 'work', 'huddle', 'stoke', 'teach', 'drink', 'plant', 'dig', 'climb', 'fish'];
// (New option types are only ever added at the end of TYPES: older saved brains are upgraded by migrate() in save.js.)
export const WEATHER_INPUTS = ['rain', 'storm', 'heat', 'cold']; // sunny = all zero
// option type, 9 basics, weather, shelter level, the properties of what he holds and of the item an option is
// about (5 each), what his held item is good for (4), beak gene, practice, hut progress, hut tier, tool fit,
// and for a fight: rival's size relative to his, rival's energy, whether that rival beat him before, whether it's over food
// plus warmth, wetness, whether the other dodo is family, and how much fuel a fire has
// plus daylight and whether the sun is rising or setting
// plus his longing to breed
// plus water, whether the other dodo is from his colony, and his biome's heat, cold and damp
// plus how sick he is, whether a bush is known to be poisonous, and his own strength, heat, cold and poison genes
// plus his five body features (grasping feet, upright stance, throat pouch, fat hump, webbed feet) and how full his pouch is
export const N_FEATURES = TYPES.length + 9 + WEATHER_INPUTS.length + 1 + 5 + 5 + 4 + 2 + 3 + 4 + 4 + 2 + 1 + 5 + 6 + 6 + 3 + 9;
// (and the last nine: what his body parts make him good at, see capabilities() in genes.js)
// (the last three: how much room is left in a shelter he might go to, whether an option leaves his home
// range, and what the part he'd add to a shelter has done before)
// Chance of a random choice, so he keeps trying new things: high when young, settling to 8%.
export const exploreRate = d => Math.max(0.06, 0.35 - d.L.decisions / 250);
const GAMMA = 0.9, LR = 0.01, BATCH = 32, BUFFER = 3000;
// Innate signals, not decisions: pain from hunger, the taste of food, and the
// drive to breed. What to do about them is up to the network.
// The nesting drive is a small reward for adding to a hut, like a bird's urge to build.
// Being alive is worth something in itself: without that, a life of hunger and
// tiredness penalties makes dying (which ends them) look almost as good as living.
export const REWARD = {
  alive: 0.05,       // per second alive
  // The urge to breed has to outweigh what an egg costs him (food), as in real animals.
  // nest/built/gatherNest: the nesting urge, as in real birds: collecting material, adding it, finishing a hut.
  death: -12, collapse: -1.5, mate: 5, bite: 0.3, nest: 0.8, built: 2, gatherNest: 0.2, // built: × the hut's new tier
  tinker: 0.3,       // making something better than what he started with (an urge to play and improve)
  fire: 1,           // making or capturing fire (it feels good: warm, bright)
  teach: 0.15,       // showing another dodo a skill; doubled for family (like a parent's drive)
  coldPain: 0.4,     // per second, growing as warmth falls below 0.6
  wetMisery: 0.1,    // per second × wetness
  longing: 0.15,     // per second × longing: the urge to breed, relieved by mating
  beaten: -1,        // pain of losing a fight
  brawl: -0.2,       // effort of fighting, even when he wins
  hungerPain: 0.5,   // per second, growing as food falls below 30
  tiredPain: 0.2,    // per second, growing as energy falls below 20
  thirstPain: 0.5,   // per second, growing as water falls below 30
  plant: 0.5,        // the gardening urge: putting a seed in the ground
  crop: 3,           // his planted seed grew into a fruiting bush
  home: 0.04,      // per second per tier, resting in a hut on a cold, wet or dark night
  sickPain: 0.6,     // per second × how sick (poison)
  poisonShock: 6,    // at once, × the poison that just went in
};
// How much he feels for others, by closeness: himself first, then family, then the colony.
export const CARE = { family: 0.5, colony: 0.1 };

// `heritage`: experiences passed down from parents (what they lived through),
// so a chick learns from them as well as from its own life.
// A bigger brain learns more from each round of practice.
export function newLearner(net, heritage = []) {
  return { net, buffer: heritage.slice(), pending: null, decisions: 0, avgReward: 0, avgLoss: 0, bonus: 0, lastOpts: [],
    batch: Math.max(8, Math.round(net.nH * 1.4)) };
}

// Culture: when a dodo pulls something off, the real experience (what he chose,
// the reward it actually brought, what he could do next) is filed under that
// skill once it completes, and dodos who watched it get a copy, as if they'd
// lived it. Real outcomes, so a lesson teaches what something is truly worth.
export function tagSkill(d, skill, watchers) { d.L.tag = { skill, watchers }; }

// A sample of a dodo's experiences to hand down, favouring the most recent.
export const HERITAGE = 600;
export function heritageOf(d, n = HERITAGE) {
  const b = d.L.buffer, out = [];
  for (let i = 0; i < Math.min(n, b.length); i++) out.push(b[b.length - 1 - ((Math.random() * Math.min(b.length, n * 2)) | 0)]);
  return out;
}

// Extra practice between decisions (called every couple of seconds).
export function study(d) { if (d.L.buffer.length) replay(d.L); }

// How good his state is: 0 when fed and rested, more negative as either runs low.
// Hunger weighs double: an empty stomach kills, tiredness only slows him down.
export const wellbeing = d => -2 * ((1 - d.food / 100) ** 2) - ((1 - d.energy / 100) ** 2) - 1.5 * ((1 - d.water / 100) ** 2);

function remember(d, next) {
  const L = d.L, p = L.pending;
  if (!p) return;
  const r = (wellbeing(d) - p.wb) * 10 + (d.mem.seen.size - p.seen) * 0.01 + L.bonus;
  L.bonus = 0;
  const e = { x: p.x, r, next };
  L.buffer.push(e);
  if (L.buffer.length > BUFFER) L.buffer.splice(0, L.buffer.length - BUFFER);
  if (L.tag) {
    const list = d.mem.skills.get(L.tag.skill);
    if (list) { list.push(e); if (list.length > 15) list.shift(); }
    for (const o of L.tag.watchers) o.L.buffer.push(e);
    L.tag = null;
  }
  L.avgReward += 0.05 * (r - L.avgReward);
  replay(L);
}

// Call when the brain picks `pick` from `opts` (every option has .f features).
export function record(d, pick, opts) {
  remember(d, opts.map(o => o.f));
  d.L.pending = { x: pick.f, wb: wellbeing(d), seen: d.mem.seen.size };
  d.L.decisions++;
}

export function reward(d, amount) { d.L.bonus += amount; }

// His life ended: the last decision leads nowhere (no next options).
export function lifeEnded(d, penalty) {
  d.L.bonus += penalty;
  remember(d, []);
  d.L.pending = null;
}

// Practice: replay a batch of remembered experiences. Working out what each should teach (the target) happens
// here; the training itself, the heaviest part, is done here too, or on the server by helper threads on other
// CPU cores (globalThis.__trainer, see server/trainer.mjs), which train the network in shared memory.
let expIds = 0; // experiences get an id when a helper first sees them (for its cache of targets)
function replay(L) {
  const n = Math.min(L.batch || BATCH, L.buffer.length), trainer = globalThis.__trainer;
  const stats = globalThis.__trainStats || (globalThis.__trainStats = { helper: 0, here: 0 });
  if (trainer && n && trainer.ready(L.net)) {
    // The helper works out the targets too (it has the network): it gets each experience's id, input and reward,
    // and the inputs of the options that came next, unless it worked that experience's target out for this
    // network in the last 15 seconds and still has it (the same cache as targetOf). Here it's only copying.
    const nIn = L.net.nIn, batch = [], id = L.net.id;
    let next = 0;
    for (let i = 0; i < n; i++) {
      const e = L.buffer[(Math.random() * L.buffer.length) | 0];
      if (!e.id) e.id = ++expIds;
      const cached = e.hNet === id && sim.time - e.hAt < 15;
      if (!cached) { e.hNet = id; e.hAt = sim.time; next += e.next.length; }
      batch.push([e, cached]);
    }
    const xs = new Float32Array(n * nIn), rs = new Float32Array(n), ids = new Float64Array(n), counts = new Int32Array(n), nexts = new Float32Array(next * nIn);
    let o = 0;
    batch.forEach(([e, cached], i) => {
      xs.set(e.x, i * nIn); rs[i] = e.r; ids[i] = e.id;
      counts[i] = cached ? -1 : e.next.length; // -1: use the cached target
      if (!cached) for (const f of e.next) { nexts.set(f, o * nIn); o++; }
    });
    trainer.train(L.net, { xs, rs, ids, counts, nexts, gamma: GAMMA, lr: LR, count: n, now: sim.time });
    L.avgLoss = L.net.tail[1]; // (the helper keeps it up to date)
    stats.helper++;
    return;
  }
  stats.here++;
  let loss = 0;
  for (let i = 0; i < n; i++) {
    const e = L.buffer[(Math.random() * L.buffer.length) | 0];
    loss += L.net.train(e.x, targetOf(L, e), LR);
  }
  L.avgLoss += 0.05 * (loss / n - L.avgLoss);
}
// What an experience should teach: the reward it brought plus the value of the best option he had next.
// That value is the slow part (one network pass per option), so it's cached for 15 simulated seconds per
// network, like a DQN "target network". Experiences can be shared between dodos (heritage, watching, lessons),
// so the cache is only used by the network that filled it.
function targetOf(L, e) {
  let best;
  if (e.qNet === L.net.id && sim.time - e.qAt < 15) best = e.q;
  else {
    best = -Infinity;
    for (const f of e.next) best = Math.max(best, L.net.forward(f));
    e.qNet = L.net.id; e.qAt = sim.time; e.q = best;
  }
  return e.r + GAMMA * (e.next.length ? best : 0);
}
