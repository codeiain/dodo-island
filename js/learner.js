// Reinforcement learning for action choice (Q-learning with experience replay).
// The goal is survival: staying fed and rested, not dying, and having chicks.
//
// Every dodo has its own network (from its genes) and keeps training it in life.
// For every option the brain lists, the network predicts Q: how much reward
// will follow if he picks it. Reward is the change in wellbeing (food and
// energy kept up), a small bonus for seeing new ground and for mating, minus
// penalties for collapsing from exhaustion and a large one for dying. After
// each decision the previous one becomes an experience: (what he picked,
// reward since, options he had next). Replaying experiences teaches the network
//   Q(picked) ≈ reward + GAMMA * best Q of the next options.
import { sim } from './state.js';

export const TYPES = ['fruit', 'heard', 'bush', 'explore', 'wander', 'sleep', 'idle', 'mate'];
export const N_FEATURES = TYPES.length + 9;
const GAMMA = 0.9, LR = 0.01, BATCH = 32, BUFFER = 3000;
export const REWARD = { death: -5, collapse: -1, mate: 2 };

// `exp` is experience inherited with the brain: chicks of experienced parents
// trust their network sooner.
export function newLearner(net, exp = 0) {
  return { net, buffer: [], pending: null, decisions: 0, byNet: 0, exp, avgReward: 0, avgLoss: 0, bonus: 0, lastOpts: [] };
}

// Chance of following instinct instead of the network in mixed mode:
// starts at 1 and fades to 0.1 as experience builds.
export function instinctShare(d) {
  if (sim.mode === 'instinct') return 1;
  if (sim.mode === 'neural') return 0;
  return Math.max(0.1, 1 - (d.L.exp + d.L.decisions) / 600);
}

// How good his state is: 0 when fed and rested, more negative as either runs low.
const wellbeing = d => -((1 - d.food / 100) ** 2) - ((1 - d.energy / 100) ** 2);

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
  if (pick.by === 'net') d.L.byNet++;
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
