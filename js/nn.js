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
}
