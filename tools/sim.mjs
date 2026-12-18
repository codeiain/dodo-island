// Headless simulation runner: runs the real game code in Node with three.js and the page stubbed out,
// so long evolution runs don't need a browser (and don't stall a tab).
//
//   node tools/sim.mjs [minutes=60] [reportEvery=10] [key=value ...]
//   node tools/sim.mjs 120 20 regrow=1.5 chill=1        (key=value overrides BALANCE in js/state.js)
//
// Prints one line per report: colony sizes (grassland, forest, desert, tundra, wetland), deaths by cause,
// generations, and each colony's average for the climate traits, so you can watch biomes adapt.

// ---- Stubs: anything three.js or the page asks for is a do-nothing object ----
const stub = () => new Proxy(function () {}, {
  get: (t, k) => k === Symbol.toPrimitive ? () => 0 : k === Symbol.iterator ? function* () {} : k === 'then' ? undefined : stub(),
  set: () => true,
  apply: () => stub(),
  construct: () => stub(),
  has: () => true,
});
Object.assign(globalThis, {
  THREE: stub(), document: stub(), window: globalThis, innerWidth: 1200, innerHeight: 800, devicePixelRatio: 1,
  addEventListener() {}, matchMedia: () => ({ matches: true }), requestAnimationFrame() {},
});

const [minutes = 60, every = 10, ...overrides] = process.argv.slice(2);
await import('../js/main.js');
const { sim, update, BALANCE } = globalThis.__dodo;
for (const o of overrides) { const [k, v] = o.split('='); if (k in BALANCE) BALANCE[k] = +v; else console.warn('Unknown setting', k); }
globalThis.__dodo.foundColony();

const { bodyType, NOVEL } = await import('../js/genes.js');
const DT = +(process.env.DT || 0.05), t0 = sim.time, wall = Date.now(); // DT=0.1 is what ×100 and ×1000 use
const avg = (list, k) => list.length ? (list.reduce((s, d) => s + d.genes[k], 0) / list.length).toFixed(2) : ' -- ';
console.log(`BALANCE ${JSON.stringify(BALANCE)}`);
for (let m = +every; m <= +minutes; m += +every) {
  while (sim.time - t0 < m * 60) update(DT);
  const s = sim.stats, cols = sim.colonies.map(c => sim.colony.filter(d => d.colony === c.id));
  const per = k => cols.map(l => avg(l, k)).join('/');
  console.log(`${String(m).padStart(4)}min pop ${cols.map(l => l.length).join(',').padEnd(14)} gen ${s.maxGen} born ${s.born} mixed ${s.mixed || 0} newc ${s.newcomers} `
    + `| starved ${s.starved} froze ${s.froze} thirst ${s.thirst || 0} poison ${s.poisoned || 0} old ${s.old} `
    + `| huts ${s.huts} tier ${s.maxTier} planted ${s.planted || 0} crops ${s.crops || 0} farmers ${sim.colony.filter(d => d.mem.skills.has('farm')).length} `
    + `| heat ${per('heat')} cold ${per('cold')} toxin ${per('toxin')} size ${per('size')} `
    + `| ${Math.round((Date.now() - wall) / 1000)}s`);
  // Where dodos actually are (by biome), against which colony they belong to.
  const { biomeAt, BIOME_KEYS } = await import('../js/world.js');
  const where = BIOME_KEYS.map(b => sim.colony.filter(d => biomeAt(d.x, d.z) === b).length);
  const home = sim.colony.filter(d => biomeAt(d.x, d.z) === sim.colonies[d.colony].biome).length;
  console.log(`       standing in biome (grass,forest,desert,tundra,wetland): ${where.join(',')} | at home: ${home}/${sim.colony.length} | shelters: ${s.huts} made, ${s.collapses || 0} fell in, best level ${s.maxTier || 0}, stones quarried ${s.quarried || 0}`);
  const { shelters, designName } = await import('../js/crafts.js');
  console.log(`       standing shelters: ${shelters.filter(h => h.tier >= 1).map(h => `${designName(h)} L${h.tier} (${h.d.poles}p ${Math.round(h.d.block)}b ${Math.round(h.d.roof * 100)}% roof)`).join(', ') || 'none'}`);
  const types = new Map();
  for (const d of sim.colony) { const t = bodyType(d.genes); types.set(t, (types.get(t) || 0) + 1); }
  const feats = NOVEL.map(k => `${k} ${(Math.max(0, ...sim.colony.map(d => d.genes[k]))).toFixed(2)}`).join(' ');
  console.log(`       body types: ${[...types].sort((a, b) => b[1] - a[1]).map(([t, n]) => `${t} ×${n}`).join(', ')} | highest: ${feats}`);
}
