// A tiny neural network: inputs -> one tanh hidden layer -> one linear output.
// Trained one sample at a time with plain gradient descent. No libraries.

let nextNet = 0;
// The positions of an input vector's non-zero values, worked out once and kept on the vector. (Input vectors
// aren't changed after they're made; one that is, like a padded save, is a new vector.)
function nonZero(x) {
  if (x._nz && x._nzLen === x.length) return x._nz;
  const out = [];
  for (let i = 0; i < x.length; i++) if (x[i] !== 0) out.push(i);
  x._nz = Int32Array.from(out); x._nzLen = x.length;
  return x._nz;
}
export class MLP {
  // All of a network's numbers live in one block of memory: w1, then b1, then w2, then b2 and its recent training
  // error. On the server that block is shared memory (MLP.shared), so helper threads can train the network in
  // place while the simulation uses it (see server/trainer.mjs).
  static shared = false;
  constructor(nIn, nHidden) {
    this.id = ++nextNet; // identifies this network (cached learning targets belong to one network)
    this.nIn = nIn; this.nH = nHidden;
    const n1 = nIn * nHidden, size = n1 + nHidden * 2 + 2;
    this.buf = MLP.shared ? new SharedArrayBuffer(size * 4) : new ArrayBuffer(size * 4);
    const all = new Float32Array(this.buf);
    this.w1 = all.subarray(0, n1);
    this.b1 = all.subarray(n1, n1 + nHidden);
    this.w2 = all.subarray(n1 + nHidden, n1 + 2 * nHidden);
    this.tail = all.subarray(n1 + 2 * nHidden); // [b2, recent training error]
    // Xavier-style random start
    const s1 = Math.sqrt(1 / nIn), s2 = Math.sqrt(1 / nHidden);
    for (let i = 0; i < n1; i++) this.w1[i] = (Math.random() * 2 - 1) * s1;
    for (let j = 0; j < nHidden; j++) this.w2[j] = (Math.random() * 2 - 1) * s2;
    this.h = new Float32Array(nHidden); // hidden activations from the last forward pass
  }
  get b2() { return this.tail[0]; }
  set b2(v) { this.tail[0] = v; }

  // Most inputs are zero for any one option (one-hot option types, inputs that only apply to some options), and
  // a zero input adds nothing and gets no weight change. So both passes only visit the non-zero inputs, listed
  // once per input vector (cached on it). Exactly the same results, a fraction of the work.
  forward(x) {
    const { nIn, nH, w1, b1, w2, h } = this, nz = nonZero(x), n = nz.length;
    let out = this.b2;
    for (let j = 0; j < nH; j++) {
      let a = b1[j];
      const row = j * nIn;
      for (let k = 0; k < n; k++) { const i = nz[k]; a += w1[row + i] * x[i]; }
      h[j] = Math.tanh(a);
      out += w2[j] * h[j];
    }
    return out;
  }

  // One gradient step toward `target`. Returns the squared error before the step.
  train(x, target, lr) {
    const { nIn, nH, w1, b1, w2, h } = this, nz = nonZero(x), n = nz.length;
    const y = this.forward(x);
    const err = y - target;
    const g = Math.max(-1, Math.min(1, err)); // clipped (Huber-like) so one surprise can't wreck the weights
    for (let j = 0; j < nH; j++) {
      const gh = g * w2[j] * (1 - h[j] * h[j]);
      w2[j] -= lr * g * h[j];
      b1[j] -= lr * gh;
      const row = j * nIn, s = lr * gh;
      for (let k = 0; k < n; k++) { const i = nz[k]; w1[row + i] -= s * x[i]; }
    }
    this.b2 -= lr * g;
    return err * err;
  }

  clone() {
    const m = new MLP(this.nIn, this.nH);
    m.w1.set(this.w1); m.b1.set(this.b1); m.w2.set(this.w2); m.b2 = this.b2;
    return m;
  }

  // Child brain with `nH` hidden neurons (brain size is inherited and can
  // evolve): each neuron (its incoming weights, bias and outgoing weight) comes
  // whole from a parent that has one in that place; extra neurons start out
  // small and random, so a bigger brain doesn't scramble what was inherited.
  static cross(a, b, nH = a.nH) {
    const c = new MLP(a.nIn, nH), n = a.nIn;
    for (let j = 0; j < nH; j++) {
      const from = [a, b].filter(m => j < m.nH), src = from[(Math.random() * from.length) | 0];
      if (src) { for (let i = 0; i < n; i++) c.w1[j * n + i] = src.w1[j * n + i]; c.b1[j] = src.b1[j]; c.w2[j] = src.w2[j]; }
      else { for (let i = 0; i < n; i++) c.w1[j * n + i] *= 0.3; c.w2[j] *= 0.1; }
    }
    c.b2 = (a.b2 + b.b2) / 2;
    return c;
  }

  // Nudge a fraction `rate` of the weights by random amounts of size ~`amount`.
  mutate(rate, amount) {
    const m = arr => { for (let i = 0; i < arr.length; i++) if (Math.random() < rate) arr[i] += gauss() * amount; };
    m(this.w1); m(this.b1); m(this.w2);
    if (Math.random() < rate) this.b2 += gauss() * amount;
    return this;
  }
}

// Standard normal random number.
export function gauss() {
  let u = 0;
  while (!u) u = Math.random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * Math.random());
}
