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
export const TYPES = ['fruit', 'heard', 'bush', 'explore', 'wander', 'sleep', 'idle', 'mate', 'shelter', 'gather', 'crack', 'build', 'fight'];
export const WEATHER_INPUTS = ['rain', 'storm', 'heat', 'cold']; // sunny = all zero
export const ITEM_KINDS = ['stick', 'leaf', 'stone'];
// option type, 9 basics, weather, sheltered, what he carries, which item an option is about, beak gene, practice, hut progress,
// and for a fight: rival's size relative to his, rival's energy, whether that rival beat him before, whether it's over food
export const N_FEATURES = TYPES.length + 9 + WEATHER_INPUTS.length + 1 + ITEM_KINDS.length * 2 + 3 + 4;
// Chance of a random choice, so he keeps trying new things: high when young, settling to 8%.
export const exploreRate = d => Math.max(0.08, 0.35 - d.L.decisions / 300);
const GAMMA = 0.9, LR = 0.01, BATCH = 32, BUFFER = 3000;
// Innate signals, not decisions: pain from hunger, the taste of food, and the
// drive to breed. What to do about them is up to the network.
// The nesting drive is a small reward for adding to a hut, like a bird's urge to build.
// Being alive is worth something in itself: without that, a life of hunger and
// tiredness penalties makes dying (which ends them) look almost as good as living.
export const REWARD = {
  alive: 0.05,       // per second alive
  death: -12, collapse: -1.5, mate: 2, bite: 0.3, nest: 0.4, built: 1,
  beaten: -1,        // pain of losing a fight
  brawl: -0.2,       // effort of fighting, even when he wins
  hungerPain: 0.5,   // per second, growing as food falls below 30
  tiredPain: 0.2,    // per second, growing as energy falls below 20
};

// `heritage`: experiences passed down from parents (what they lived through),
// so a chick learns from them as well as from its own life.
export function newLearner(net, heritage = []) {
  return { net, buffer: heritage.slice(), pending: null, decisions: 0, avgReward: 0, avgLoss: 0, bonus: 0, lastOpts: [] };
}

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
