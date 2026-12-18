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
export const TYPES = ['fruit', 'heard', 'bush', 'explore', 'wander', 'sleep', 'idle', 'mate', 'shelter', 'gather', 'crack', 'build'];
export const WEATHER_INPUTS = ['rain', 'storm', 'heat', 'cold']; // sunny = all zero
export const ITEM_KINDS = ['stick', 'leaf', 'stone'];
// option type, 9 basics, weather, sheltered, what he carries, which item an option is about, beak gene, practice, hut progress
export const N_FEATURES = TYPES.length + 9 + WEATHER_INPUTS.length + 1 + ITEM_KINDS.length * 2 + 3;
// Chance of a random choice, so he keeps trying new things: high when young, settling to 8%.
export const exploreRate = d => Math.max(0.08, 0.35 - d.L.decisions / 300);
const GAMMA = 0.9, LR = 0.01, BATCH = 32, BUFFER = 3000;
// Innate signals, not decisions: pain from hunger, the taste of food, and the
// drive to breed. What to do about them is up to the network.
// The nesting drive is a small reward for adding to a hut, like a bird's urge to build.
export const REWARD = { death: -5, collapse: -1, mate: 2, bite: 0.3, hungerPain: 0.3 /* per second below 15 food */, nest: 0.4, built: 1 };

export function newLearner(net) {
  return { net, buffer: [], pending: null, decisions: 0, avgReward: 0, avgLoss: 0, bonus: 0, lastOpts: [] };
}

// How good his state is: 0 when fed and rested, more negative as either runs low.
// Hunger weighs double: an empty stomach kills, tiredness only slows him down.
const wellbeing = d => -2 * ((1 - d.food / 100) ** 2) - ((1 - d.energy / 100) ** 2);

function remember(d, next) {
  const L = d.L, p = L.pending;
  if (!p) return;
  const r = (wellbeing(d) - p.wb) * 10 + (d.mem.seen.size - p.seen) * 0.01 + L.bonus;
  L.bonus = 0;
  L.buffer.push({ x: p.x, r, next });
  if (L.buffer.length > BUFFER) L.buffer.splice(0, L.buffer.length - BUFFER);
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

function replay(L) {
  const n = Math.min(BATCH, L.buffer.length);
  let loss = 0;
  for (let i = 0; i < n; i++) {
    const e = L.buffer[(Math.random() * L.buffer.length) | 0];
    let best = -Infinity;
    for (const f of e.next) best = Math.max(best, L.net.forward(f));
    const target = e.r + GAMMA * (e.next.length ? best : 0);
    loss += L.net.train(e.x, target, LR);
  }
  L.avgLoss += 0.05 * (loss / n - L.avgLoss);
}
