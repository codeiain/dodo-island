// A helper thread that trains dodos' brains (see trainer.mjs). Each network it's given lives in shared memory,
// so training here changes the very weights the simulation uses: nothing is copied back. The training step is
// the same as MLP.train in js/nn.js (tanh hidden layer, clipped error, only the non-zero inputs).
import { parentPort } from 'node:worker_threads';

const nets = new Map(); // id -> { nIn, nH, w1, b1, w2, tail, h }
parentPort.on('message', m => {
  if (m.type === 'reg') {
    const all = new Float32Array(m.buf), n1 = m.nIn * m.nH;
    nets.set(m.id, { nIn: m.nIn, nH: m.nH, w1: all.subarray(0, n1), b1: all.subarray(n1, n1 + m.nH), w2: all.subarray(n1 + m.nH, n1 + 2 * m.nH), tail: all.subarray(n1 + 2 * m.nH), h: new Float32Array(m.nH) });
  } else if (m.type === 'unreg') nets.delete(m.id);
  else if (m.type === 'jobs') {
    for (const job of m.jobs) { const net = nets.get(job.id); if (net) train(net, job); }
    parentPort.postMessage({ type: 'done', n: m.jobs.length });
  }
});

const nz = new Int32Array(4096);
// The network's output for the input at `off` in `arr` (only its non-zero inputs), leaving the hidden layer in h.
function forward(net, arr, off) {
  const { nIn, nH, w1, b1, w2, tail, h } = net;
  let n = 0;
  for (let i = 0; i < nIn; i++) if (arr[off + i] !== 0) nz[n++] = i;
  let y = tail[0];
  for (let j = 0; j < nH; j++) {
    let a = b1[j]; const row = j * nIn;
    for (let k = 0; k < n; k++) { const i = nz[k]; a += w1[row + i] * arr[off + i]; }
    h[j] = Math.tanh(a); y += w2[j] * h[j];
  }
  return n;
}
function train(net, { xs, rs, ids, counts, nexts, gamma, lr, count }) {
  const { nIn, nH, w1, b1, w2, tail, h } = net;
  const cache = net.cache || (net.cache = new Map()); // experience id -> value of its best next option
  if (cache.size > 40000) cache.clear(); // (rare; a cleared entry just teaches with a plain reward once)
  let loss = 0, o = 0;
  for (let s = 0; s < count; s++) {
    // The target: the reward, plus the value of the best option that came next (as targetOf in js/learner.js),
    // worked out here or remembered from the last 15 seconds (counts -1).
    let best;
    if (counts[s] < 0) best = cache.has(ids[s]) ? cache.get(ids[s]) : 0;
    else if (counts[s] === 0) best = 0;
    else {
      best = -Infinity;
      for (let k = 0; k < counts[s]; k++, o++) { forward(net, nexts, o * nIn); let y = tail[0]; for (let j = 0; j < nH; j++) y += w2[j] * h[j]; if (y > best) best = y; }
      cache.set(ids[s], best);
    }
    const target = rs[s] + gamma * best;
    // Forward on the experience itself, then the gradient step.
    const off = s * nIn, n = forward(net, xs, off);
    let y = tail[0];
    for (let j = 0; j < nH; j++) y += w2[j] * h[j];
    const err = y - target, g = Math.max(-1, Math.min(1, err));
    for (let j = 0; j < nH; j++) {
      const gh = g * w2[j] * (1 - h[j] * h[j]);
      w2[j] -= lr * g * h[j];
      b1[j] -= lr * gh;
      const row = j * nIn, st = lr * gh;
      for (let k = 0; k < n; k++) { const i = nz[k]; w1[row + i] -= st * xs[off + i]; }
    }
    tail[0] -= lr * g;
    loss += err * err;
  }
  if (count) tail[1] += 0.05 * (loss / count - tail[1]); // recent training error, shown in the mind panel
}
