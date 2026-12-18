// Reinforcement learning for action choice (Q-learning with experience replay).
// The goal is survival: staying fed and rested, and above all not dying.
//
// For every option the brain lists, the network predicts Q: how much reward
// will follow if he picks it. Reward is the change in wellbeing (food and
// energy kept up) plus a small bonus for seeing new ground, minus penalties for
// collapsing from exhaustion and a large one for dying. After each decision
// the previous one becomes an experience: (what he picked, reward since,
// options he had next). Replaying experiences teaches the network
//   Q(picked) ≈ reward + GAMMA * best Q of the next options.
import { MLP } from './nn.js';
import { S } from './state.js';
import { M } from './memory.js';

export const TYPES = ['fruit', 'heard', 'bush', 'explore', 'wander', 'sleep', 'idle'];
export const N_FEATURES = TYPES.length + 9;
const GAMMA = 0.9, LR = 0.01, BATCH = 48, BUFFER = 5000;
export const DEATH_PENALTY = 5, COLLAPSE_PENALTY = 1;

export const L = {
  mode: 'mixed',  // 'mixed' | 'neural' | 'instinct'
  net: null, buffer: [], pending: null,
  decisions: 0, byNet: 0, avgReward: 0, avgLoss: 0,
  penalty: 0,     // penalties since the last decision
  lives: 1, lifeStart: 0, bestLife: 0, deaths: 0,
  lastOpts: [],   // options weighed at the last decision, for the panel
};

export function resetLearner() {
  Object.assign(L, { net: new MLP(N_FEATURES, 24), buffer: [], pending: null, decisions: 0, byNet: 0, avgReward: 0, avgLoss: 0,
    lastOpts: [], penalty: 0, lives: 1, lifeStart: 0, bestLife: 0, deaths: 0 });
}
resetLearner();

// Chance of following instinct instead of the network in mixed mode:
// starts at 1 and fades to 0.1 as experience builds.
export function instinctShare() {
  if (L.mode === 'instinct') return 1;
  if (L.mode === 'neural') return 0;
  return Math.max(0.1, 1 - L.decisions / 600);
}

// How good his state is: 0 when fed and rested, more negative as either runs low.
function wellbeing() {
  return -((1 - S.food / 100) ** 2) - ((1 - S.energy / 100) ** 2);
}

function remember(next) {
  const p = L.pending;
  if (!p) return;
  const r = (wellbeing() - p.wb) * 10 + (M.seen.size - p.seen) * 0.01 - L.penalty;
  L.penalty = 0;
  L.buffer.push({ x: p.x, r, next });
  if (L.buffer.length > BUFFER) L.buffer.splice(0, L.buffer.length - BUFFER);
  L.avgReward += 0.05 * (r - L.avgReward);
  replay();
}

// Call when the brain picks `pick` from `opts` (every option has .f features).
export function record(pick, opts) {
  remember(opts.map(o => o.f));
  L.pending = { x: pick.f, wb: wellbeing(), seen: M.seen.size };
  L.decisions++;
  if (pick.by === 'net') L.byNet++;
}

export function penalise(amount) { L.penalty += amount; }

// He died: the last decision ends his life (no next options), then a new life starts.
export function died(now) {
  L.penalty += DEATH_PENALTY;
  remember([]);
  L.pending = null;
  L.deaths++; L.lives++;
  L.bestLife = Math.max(L.bestLife, now - L.lifeStart);
  L.lifeStart = now;
}

function replay() {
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
