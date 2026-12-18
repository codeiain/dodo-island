// A tiny neural network: inputs -> one tanh hidden layer -> one linear output.
// Trained one sample at a time with plain gradient descent. No libraries.

export class MLP {
  constructor(nIn, nHidden) {
    this.nIn = nIn; this.nH = nHidden;
    // Xavier-style random start
    const s1 = Math.sqrt(1 / nIn), s2 = Math.sqrt(1 / nHidden);
    this.w1 = Float32Array.from({ length: nIn * nHidden }, () => (Math.random() * 2 - 1) * s1);
    this.b1 = new Float32Array(nHidden);
    this.w2 = Float32Array.from({ length: nHidden }, () => (Math.random() * 2 - 1) * s2);
    this.b2 = 0;
    this.h = new Float32Array(nHidden); // hidden activations from the last forward pass
  }

  forward(x) {
    const { nIn, nH, w1, b1, w2, h } = this;
    let out = this.b2;
    for (let j = 0; j < nH; j++) {
      let a = b1[j];
      for (let i = 0; i < nIn; i++) a += w1[j * nIn + i] * x[i];
      h[j] = Math.tanh(a);
      out += w2[j] * h[j];
    }
    return out;
  }

  // One gradient step toward `target`. Returns the squared error before the step.
  train(x, target, lr) {
    const { nIn, nH, w1, b1, w2, h } = this;
    const y = this.forward(x);
    const err = y - target;
    const g = Math.max(-1, Math.min(1, err)); // clipped (Huber-like) so one surprise can't wreck the weights
    for (let j = 0; j < nH; j++) {
      const gh = g * w2[j] * (1 - h[j] * h[j]);
      w2[j] -= lr * g * h[j];
      b1[j] -= lr * gh;
      for (let i = 0; i < nIn; i++) w1[j * nIn + i] -= lr * gh * x[i];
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
