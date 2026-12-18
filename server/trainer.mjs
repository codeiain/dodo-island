// Multi-core training for the server: the simulation runs on one CPU core and hands the dodos' brain training,
// about half of all its work, to helper threads on the other cores (train-worker.mjs).
//
// Networks are made in shared memory (MLP.shared), so a helper trains the very weights the simulation decides
// with: no copying back. Each network always goes to the same helper (by its id), so two helpers never train the
// same network at once. The simulation may decide with weights from just before the latest practice landed; a
// usual, harmless effect of training in parallel. If the helpers fall behind, the simulation trains that batch
// itself rather than letting work pile up.
import { Worker } from 'node:worker_threads';
import os from 'node:os';

export function startTrainer(count = Math.max(1, os.cpus().length - 1)) {
  const workers = Array.from({ length: count }, () => new Worker(new URL('./train-worker.mjs', import.meta.url)));
  const pending = workers.map(() => []), outstanding = workers.map(() => 0), registered = new Set();
  const MAX_OUTSTANDING = 400; // batches sent but not yet done, per helper, before the simulation trains itself
  workers.forEach((w, i) => w.on('message', m => { if (m.type === 'done') outstanding[i] -= m.n; }));
  // When a network is no longer used (its dodo died), its helper forgets it.
  const gone = new FinalizationRegistry(id => { registered.delete(id); workers[id % count].postMessage({ type: 'unreg', id }); });
  const which = net => net.id % count;
  return {
    count,
    // Can a helper take this network's practice now? (Only shared-memory networks, and only if it's keeping up.)
    ready: net => net.buf instanceof SharedArrayBuffer && outstanding[which(net)] < MAX_OUTSTANDING,
    // job: { xs, rs, counts, nexts, gamma, lr, count } (see replay() in js/learner.js)
    train(net, job) {
      const i = which(net);
      if (!registered.has(net.id)) { registered.add(net.id); gone.register(net, net.id); workers[i].postMessage({ type: 'reg', id: net.id, nIn: net.nIn, nH: net.nH, buf: net.buf }); }
      pending[i].push({ id: net.id, ...job });
    },
    // Send what's waiting, one message per helper (called after each slice of simulation).
    flush() {
      pending.forEach((jobs, i) => {
        if (!jobs.length) return;
        outstanding[i] += jobs.length;
        workers[i].postMessage({ type: 'jobs', jobs }, jobs.flatMap(j => [j.xs.buffer, j.rs.buffer, j.ids.buffer, j.counts.buffer, j.nexts.buffer]));
        pending[i] = [];
      });
    },
    stop() { for (const w of workers) w.terminate(); },
  };
}
