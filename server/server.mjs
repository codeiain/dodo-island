// Dodo island server: runs the simulation around the clock (on a Raspberry Pi, say) and serves the page, so
// you can watch the island live from any device on the network. No packages needed, just Node.js 18+.
//
//   node server/server.mjs [--port 8080] [--speed max|<n>] [--data ./data] [--save-every 5]
//
//   --port        the web port (open http://<the Pi's address>:<port> on another device)
//   --speed       how fast the island runs: max (as fast as the computer can, the default) or a multiple of real
//                 time (1 = real time, 20 = twenty times). Viewers can change it from the page.
//   --data        where the island is kept: its seed and its save (checkpoints), so it carries on after a restart
//   --save-every  minutes between checkpoints (also saved when the server is stopped)
//
// The page is the same one as without a server; served from here it becomes a viewer: it draws what the server
// sends (Server-Sent Events, /api/stream) and sends its buttons and taps to the server (/api/cmd).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import v8 from 'node:v8';
import { fileURLToPath } from 'node:url';
import os from 'node:os';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (name, dflt) => { const i = process.argv.indexOf('--' + name); return i > 0 ? process.argv[i + 1] : dflt; };
const PORT = +arg('port', 8080), DATA = path.resolve(arg('data', path.join(ROOT, 'data'))), SAVE_EVERY = +arg('save-every', 5) * 60000;
let speed = arg('speed', 'max'); // 'max' or a number
// Settings for long runs (see BALANCE in js/state.js): --life-pace 2, --max-per-colony 40, --fast-step 0.25
const SETTINGS = { lifePace: arg('life-pace'), maxPerColony: arg('max-per-colony'), fastStep: arg('fast-step') };
fs.mkdirSync(DATA, { recursive: true });
const SEED_FILE = path.join(DATA, 'seed'), SAVE_FILE = path.join(DATA, 'island.save');
const log = (...a) => console.log(new Date().toISOString().slice(0, 19).replace('T', ' '), ...a);

// ---- The simulation, headless (three.js and the page are stubbed: nothing is drawn here) ----
const stub = () => new Proxy(function () {}, { get: (t, k) => k === Symbol.toPrimitive ? () => 0 : k === Symbol.iterator ? function* () {} : k === 'then' ? undefined : stub(), set: () => true, apply: () => stub(), construct: () => stub(), has: () => true });
Object.assign(globalThis, { THREE: stub(), document: stub(), window: globalThis, innerWidth: 1, innerHeight: 1, devicePixelRatio: 1, addEventListener() {}, matchMedia: () => ({ matches: true }), requestAnimationFrame() {} });
// The island's layout comes from its seed, kept in the data folder (the page gets it too, so it builds the same island).
let seed = fs.existsSync(SEED_FILE) ? +fs.readFileSync(SEED_FILE, 'utf8') : 0;
if (!seed) { seed = 1 + Math.floor(Math.random() * 2 ** 30); fs.writeFileSync(SEED_FILE, String(seed)); }
globalThis.localStorage = { getItem: k => k === 'dodo-island-seed' ? String(seed) : null, setItem() {} };
globalThis.__server = true; // main.js: don't run the browser's frame loop or storage

// Multi-core: brains live in shared memory and helper threads on the other CPU cores train them (trainer.mjs).
// --threads 0 turns it off.
const THREADS = +arg('threads', Math.max(0, os.cpus().length - 1));
let trainer = null;
if (THREADS > 0) {
  (await import('../js/nn.js')).MLP.shared = true;
  trainer = (await import('./trainer.mjs')).startTrainer(THREADS);
  globalThis.__trainer = trainer;
}

await import('../js/main.js');
const { sim, update, foundColony, BALANCE } = globalThis.__dodo;
const save = await import('../js/save.js');
const world = await import('../js/world.js');
const crafts = await import('../js/crafts.js');
const { weather } = await import('../js/weather.js');
const { events, note } = await import('../js/state.js');
const { dropFruit } = await import('../js/fruit.js');
const { start, asleep } = await import('../js/behaviour.js');
const { addDodo } = await import('../js/colony.js');
const { TRAITS } = await import('../js/genes.js');

// Carry on from the last checkpoint, or start a new island.
let restored = false;
if (fs.existsSync(SAVE_FILE)) {
  try { restored = save.restoreSnapshot(v8.deserialize(fs.readFileSync(SAVE_FILE))); }
  catch (e) { log('Could not read the save:', e.message); }
}
if (!restored) { foundColony(); log('Started a new island (seed ' + seed + ')'); }
else log(`Carrying on: day ${Math.floor(sim.time / 120) + 1}, ${sim.colony.length} dodos, generation ${sim.stats.maxGen}`);
// Settings given when starting the server win over those saved with the island (set from the page's controls).
for (const [k, v] of Object.entries(SETTINGS)) if (v !== undefined) BALANCE[k] = +v;
log(`Life pace ×${BALANCE.lifePace}, colony cap ${BALANCE.maxPerColony || 'none'}`);

function checkpoint() {
  const t0 = Date.now(), tmp = SAVE_FILE + '.tmp';
  fs.writeFileSync(tmp, v8.serialize(save.snapshot()));
  if (fs.existsSync(SAVE_FILE)) fs.copyFileSync(SAVE_FILE, SAVE_FILE + '.bak'); // keep the one before, just in case
  fs.renameSync(tmp, SAVE_FILE);
  lastCheckpoint = Date.now();
  log(`Saved: day ${Math.floor(sim.time / 120) + 1}, ${sim.colony.length} dodos, generation ${sim.stats.maxGen} (${Date.now() - t0} ms)`);
}
let lastCheckpoint = Date.now();
setInterval(checkpoint, SAVE_EVERY);
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { try { checkpoint(); } finally { process.exit(0); } });

const clients = new Set(); // viewers connected to the live stream

// ---- Running it: in slices of ~25 ms, so the web server stays responsive ----
let simReal = Date.now(), actual = 0, simStart = sim.time, realStart = Date.now();
function run() {
  // Fast mode: with nobody watching, bigger steps (BALANCE.fastStep) mean less work per game day.
  const fast = speed === 'max' || +speed >= 20;
  const t0 = Date.now(), dt = fast && !clients.size && BALANCE.fastStep ? BALANCE.fastStep : fast ? 0.1 : 0.05;
  // How much simulated time is due: all it can do at max, otherwise real time × speed (never catching up more than 2 s).
  let due = speed === 'max' ? Infinity : Math.min(2 * speed, (t0 - simReal) / 1000 * speed);
  simReal = t0;
  while (due > 0 && Date.now() - t0 < 25) { update(dt); due -= dt; }
  if (trainer) trainer.flush(); // hand this slice's brain training to the helper threads
  setImmediate(run);
}
run();
setInterval(() => { // speed actually reached, over the last few seconds
  const now = Date.now(); actual = (sim.time - simStart) / ((now - realStart) / 1000); simStart = sim.time; realStart = now;
}, 5000);

// ---- What viewers get ----
const r2 = v => Math.round(v * 100) / 100;
const itemData = it => it && { id: it.id, kind: it.kind, props: it.props, made: it.made, name: it.name, poison: it.poison, x: it.x, z: it.z, dur: it.dur };
const ANIMS = ['idle', 'walk', 'run', 'peck', 'eat', 'sleep', 'huddle', 'fight', 'hop', 'court'];
// Fast frame (10 a second): where everyone is and what they're doing.
const frame = () => ({
  type: 'frame', t: r2(sim.time), speed, actual: r2(actual),
  d: sim.colony.map(d => [d.id, r2(d.x), r2(d.z), r2(d.dir), ANIMS.indexOf(d.anim), d.carry ? d.carry.id : 0]),
  fruit: sim.fruit.map(f => [r2(f.position.x), r2(f.position.z)]),
  w: Object.fromEntries(Object.entries(weather.byBiome).map(([b, w]) => [b, w.kind])),
});
// Slower state (once a second): every dodo's details, the land and the colonies.
const dodoInfo = d => ({ id: d.id, name: d.name, gen: d.gen, born: d.born, lifespan: d.lifespan, colony: d.colony, children: d.children, parents: d.parents, parentIds: d.parentIds, origin: d.origin,
  food: r2(d.food), energy: r2(d.energy), water: r2(d.water), warmth: r2(d.warmth), wet: r2(d.wet), toxic: r2(d.toxic), starving: r2(d.starving), parched: r2(d.parched), chilled: r2(d.chilled),
  species: d.species, practice: r2(d.practice), thought: d.thought, act: d.act ? { type: d.act.type } : null, phase: d.phase, fights: d.fights, stash: d.stash, carry: itemData(d.carry),
  genes: { ...Object.fromEntries(Object.keys(TRAITS).concat('hue').map(k => [k, d.genes[k]])), parts: d.genes.parts || [] } });
const signature = list => list.length + ':' + list.reduce((s, o) => s + o.id * 7 + (o.parts ? o.parts.length * 13 + Math.round(o.health * 10) : 0), 0);
let sentItems = '', sentShelters = '', sentPlanted = '';
function state(full) {
  const items = signature(crafts.items), shel = signature(crafts.shelters), planted = signature(world.things.filter(t => t.planted));
  const msg = { type: 'state', t: sim.time, dodos: sim.colony.map(dodoInfo), stats: sim.stats, events: events.slice(), colonies: sim.colonies.map(c => ({ id: c.id, biome: c.biome, name: c.name, hue: c.hue, best: { name: c.best.name, fitness: c.best.fitness } })),
    founders: sim.founders, eggs: sim.eggs.map(e => ({ x: e.x, z: e.z, hatchAt: e.hatchAt, colony: e.colony })),
    fires: crafts.fires.map(f => ({ id: f.id, x: f.x, z: f.z, fuel: f.fuel })), berries: world.bushes.map(t => t.berries), balance: BALANCE,
    lastSaved: lastCheckpoint, species: sim.species };
  if (full || items !== sentItems) { msg.items = crafts.items.map(itemData); sentItems = items; }
  if (full || shel !== sentShelters) { msg.shelters = crafts.shelters.map(s => ({ id: s.id, x: s.x, z: s.z, parts: s.parts, joints: s.joints, health: s.health, colony: s.colony, occupants: [...s.occupants] })); sentShelters = shel; }
  if (full || planted !== sentPlanted) { msg.planted = world.things.filter(t => t.planted).map(t => ({ id: t.id, x: t.x, z: t.z, poison: t.poison, plantedAt: t.plantedAt, grownAt: t.grownAt, planter: t.planter, colony: t.colony })); sentPlanted = planted; }
  if (full) msg.history = sim.history; else msg.historyTail = sim.history.slice(-10);
  return msg;
}
// The mind of the dodo a viewer is looking at (twice a second): what it knows and how it's deciding.
function mind(id) {
  const d = sim.colony.find(o => o.id === id); if (!d) return null;
  const m = d.mem, cellIndex = new Map(world.cells.map((c, i) => [c.k, i]));
  return { type: 'mind', id, known: [...m.known].map(([tid, k]) => [tid, k.fruitful, k.visits]), seen: [...m.seen].map(k => cellIndex.get(k)), naps: m.naps.slice(-30),
    trust: m.trust, huts: [...m.huts], poisonous: [...m.poisonous], partValue: m.partValue, log: m.log, skills: [...m.skills.keys()], cracked: m.cracked,
    heard: d.heard, L: { decisions: d.L.decisions, avgReward: d.L.avgReward, avgLoss: d.L.avgLoss, lastOpts: d.L.lastOpts } };
}

setInterval(() => { const f ='data: ' + JSON.stringify(frame()) + '\n\n'; for (const c of clients) c.res.write(f); }, 100);
let stateTick = 0;
setInterval(() => {
  if (!clients.size) return;
  const changed = 'data: ' + JSON.stringify(state(false)) + '\n\n';
  for (const c of clients) {
    c.res.write(c.fresh ? 'data: ' + JSON.stringify(state(true)) + '\n\n' : changed); c.fresh = false;
  }
}, 1000);
setInterval(() => { for (const c of clients) if (c.sel) { const m = mind(c.sel); if (m) c.res.write('data: ' + JSON.stringify(m) + '\n\n'); } stateTick++; }, 500);

// ---- Commands from viewers ----
function command(c, client) {
  const d = c.id && sim.colony.find(o => o.id === c.id);
  switch (c.cmd) {
    case 'select': client && (client.sel = c.id); return { ok: true };
    case 'fruit': dropFruit(c.x, c.z); return { ok: true };
    case 'pet': if (d && !(d.act && d.act.type === 'court')) start(d, { type: 'pet', x: null, lock: true, why: asleep(d) ? 'Huh? Oh, a pat. Nice.' : 'Yay, a pat!' }); return { ok: true };
    case 'call': if (d) start(d, { type: 'call', x: c.x, z: c.z, stop: 0.4, run: true, lock: true, why: 'You called me? Coming!' }); return { ok: true };
    case 'add': { const n = addDodo(c.x, c.z); return { ok: true, id: n.id }; }
    case 'speed': speed = c.speed === 'max' ? 'max' : Math.max(0, +c.speed || 1); simReal = Date.now(); log('Speed set to', speed); return { ok: true };
    // Life pace and colony cap from a viewer's controls (saved with the island).
    case 'balance': {
      if (c.lifePace !== undefined) { const v = +c.lifePace; if (!(v >= 0.5 && v <= 5)) return { ok: false, error: 'life pace must be 0.5–5' }; BALANCE.lifePace = v; log('Life pace set to', v); }
      if (c.maxPerColony !== undefined) { const v = Math.round(+c.maxPerColony); if (!(v >= 0 && v <= 1000)) return { ok: false, error: 'colony cap must be 0–1000' }; BALANCE.maxPerColony = v; log('Colony cap set to', v || 'no limit'); }
      return { ok: true };
    }
    case 'new': events.length = 0; foundColony(); checkpoint(); for (const cl of clients) cl.fresh = true; log('New colony started from a viewer'); return { ok: true };
    case 'save': checkpoint(); return { ok: true };
    default: return { ok: false, error: 'unknown command' };
  }
}

// ---- The web server: the page's files, the live stream and commands ----
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };
http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/api/hello') {
    res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    return res.end(JSON.stringify({ server: true, seed, day: Math.floor(sim.time / 120) + 1 }));
  }
  if (url.pathname === '/api/stream') {
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' });
    const client = { res, sel: +url.searchParams.get('sel') || 0, fresh: true };
    clients.add(client); client.id = Math.random().toString(36).slice(2);
    res.write(`data: ${JSON.stringify({ type: 'hello', client: client.id })}\n\n`);
    req.on('close', () => clients.delete(client));
    return;
  }
  if (url.pathname === '/api/cmd' && req.method === 'POST') {
    let body = '';
    req.on('data', ch => { body += ch; if (body.length > 1e5) req.destroy(); });
    req.on('end', () => {
      let out;
      try { const c = JSON.parse(body); out = command(c, [...clients].find(x => x.id === c.client)); } catch (e) { out = { ok: false, error: e.message }; }
      res.writeHead(out.ok ? 200 : 400, { 'content-type': 'application/json' }); res.end(JSON.stringify(out));
    });
    return;
  }
  // Static files from the game folder (never outside it, and not the data folder).
  const file = path.join(ROOT, decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname));
  if (!file.startsWith(ROOT + path.sep) || file.startsWith(DATA) || file.includes(path.sep + '.git')) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-cache' }); res.end(data);
  });
}).listen(PORT, () => log(`${trainer ? `Training brains on ${trainer.count} helper thread${trainer.count > 1 ? 's' : ''}. ` : ''}Dodo island is running. Open http://<this computer's address>:${PORT} on any device on your network.`));
