// Speed benchmark: the same island and the same events every time (randomness is seeded), so timings before and
// after a change are comparable. Grows a colony for `warm` days, then times `days` more.
//   node tools/bench.mjs [days=3] [warm=4] [seed=12345]
// Prints seconds per game day, and per dodo per game day (the cost grows with the number of dodos).
const [days = 3, warm = 4, seed = 12345] = process.argv.slice(2).map(Number);
const stub = () => new Proxy(function () {}, { get: (t, k) => k === Symbol.toPrimitive ? () => 0 : k === Symbol.iterator ? function* () {} : k === 'then' ? undefined : stub(), set: () => true, apply: () => stub(), construct: () => stub(), has: () => true });
Object.assign(globalThis, { THREE: stub(), document: stub(), window: globalThis, innerWidth: 1, innerHeight: 1, devicePixelRatio: 1, addEventListener() {}, matchMedia: () => ({ matches: true }), requestAnimationFrame() {} });
globalThis.localStorage = { getItem: () => String(seed), setItem() {} };
const { seeded } = await import('../js/util.js');
Math.random = seeded(seed);
// THREADS=n: train brains on n helper threads, as the server does (server/trainer.mjs).
const THREADS = +(process.env.THREADS || 0);
let trainer = null;
if (THREADS) { (await import('../js/nn.js')).MLP.shared = true; trainer = (await import('../server/trainer.mjs')).startTrainer(THREADS); globalThis.__trainer = trainer; }
await import('../js/main.js');
const { sim, foundColony, BALANCE } = globalThis.__dodo;
// B_<setting>=<value> overrides a BALANCE setting, e.g. B_maxPerColony=12 B_lifePace=2. FAST=1 uses fastStep.
for (const [k, v] of Object.entries(process.env)) if (k.startsWith('B_') && k.slice(2) in BALANCE) BALANCE[k.slice(2)] = +v;
const FAST = process.env.FAST === '1';
const step = globalThis.__dodo.update;
let stepsSinceFlush = 0;
const update = dt => { step(dt); if (trainer && ++stepsSinceFlush >= 5) { trainer.flush(); stepsSinceFlush = 0; } };
foundColony();
const DT = FAST ? BALANCE.fastStep : 0.1, DAY = 120;
// (Pauses briefly every ~25 ms, as the server does, so helper threads' replies are received.)
let lastYield = Date.now();
const breathe = async () => { if (Date.now() - lastYield > 25) { await new Promise(r => setImmediate(r)); lastYield = Date.now(); } };
for (let t = 0; t < warm * DAY; t += DT) { update(DT); await breathe(); }
let dodoSteps = 0, steps = 0;
const t0 = process.hrtime.bigint();
for (let t = 0; t < days * DAY; t += DT) { update(DT); dodoSteps += sim.colony.length; steps++; await breathe(); }
const secs = Number(process.hrtime.bigint() - t0) / 1e9, avgPop = dodoSteps / steps;
if (trainer) { trainer.stop(); const st = globalThis.__trainStats || {}; console.log(`  practice batches: ${st.helper || 0} on helper threads, ${st.here || 0} on the main thread`); }
console.log(`${THREADS ? `[${THREADS} helper threads] ` : ''}${FAST ? `[fast step ${DT}] ` : ''}${days} days with ~${avgPop.toFixed(0)} dodos: ${secs.toFixed(1)} s  →  ${(secs / days).toFixed(2)} s per day, ${(secs / days / avgPop * 1000).toFixed(0)} ms per dodo-day  (end: ${sim.colony.length} dodos, gen ${sim.stats.maxGen})`);
