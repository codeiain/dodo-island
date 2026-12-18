// The panels: the colony (roster, evolution chart, news) and the selected dodo's mind.
import { esc, avg } from './util.js';
import { sim, events } from './state.js';
import { R, things, cells, CELL, BIOMES, biomeAt } from './world.js';
import { explored } from './memory.js';
import { weatherAt, KINDS, sheltered, weatherLabel } from './weather.js';
import { cam } from './controls.js';
import { shelters, fires, powers, capacity, designName } from './crafts.js';
import { TRAITS, norm, bodyType, partRole } from './genes.js';
const PART_NAMES = { horn: 'horn', claw: 'claws', grip: 'gripping limb', flipper: 'flipper', armour: 'armour plates', fur: 'fur', eyes: 'big eyes', nose: 'a keen nose', store: 'a food store' };
import { speciesTree, speciesOf } from './species.js';
import { age, averageTraits, colonyOf, membersOf } from './colony.js';
import { SKILLS } from './behaviour.js';
import { days, dayNumber, clockLabel } from './daynight.js';

const $ = id => document.getElementById(id);
const hsl = (h, l = 56) => `hsl(${Math.round(h * 360)} 28% ${l}%)`;

if (innerWidth > 900) { $('mind').open = true; $('colonyPanel').open = true; }

// The body types alive now, most common first (e.g. "plain dodo ×12, upright dodo ×3").
function bodyTypes() {
  const n = new Map();
  for (const d of sim.colony) { const t = bodyType(d.genes); n.set(t, (n.get(t) || 0) + 1); }
  return [...n].sort((a, b) => b[1] - a[1]).map(([t, k]) => `${t} ×${k}`).join(', ') || 'none';
}

// ---- Colony panel ----
let rosterKey = '';
function renderColony() {
  const s = sim.stats;
  $('pop').textContent = `${sim.colony.length} dodo${sim.colony.length === 1 ? '' : 's'} in ${sim.colonies.length} colonies, ${sim.eggs.length} egg${sim.eggs.length === 1 ? '' : 's'}. `
    + `Generation ${s.maxGen} reached. ${s.born} hatched, ${s.starved} starved, ${s.thirst || 0} died of thirst, ${s.old} died of old age`
    + (s.newcomers ? `, ${s.newcomers} newcomer${s.newcomers > 1 ? 's' : ''}` : '') + '. '
    + `Shelters: ${s.huts} made, ${s.collapses || 0} fell in while building, best level ${s.maxTier || 0}. `
    + (shelters.length ? 'Standing now: ' + shelters.map(h => h.tier >= 1
      ? `${designName(h)} (level ${h.tier}, ${h.d.poles} poles, roof ${Math.round(h.d.roof * 100)}%, ${h.occupants.size}/${capacity(h)} inside)`
      : `${designName(h)} (${h.parts.length} parts, no shelter yet)`).join('; ') : 'No shelters yet') + '. '
    + `Best tool: ${s.bestTool ? `${s.bestTool.name} (${s.bestTool.q.toFixed(2)}, by ${s.bestTool.by})` : 'none yet'}. `
    + `Coconuts cracked: ${s.cracked} (${s.stoneCracks} with a tool). Fires made: ${s.fires}, burning now: ${fires.length}. `
    + `Seeds planted: ${s.planted || 0}, grown into fruiting bushes: ${s.crops || 0}. `
    + `Food from evolved body parts: ${s.dug || 0} roots dug, ${s.climbed || 0} trees climbed, ${s.fished || 0} fish caught. `
    + `Species: ${sim.species ? sim.species.filter(x => !x.extinct).length : 1} living, ${s.speciations || 0} new so far; ${s.infertile || 0} eggs didn't hatch (parents too distantly related). `
    + 'Body types: ' + bodyTypes() + '. '
    + `Fights: ${s.fights}. Froze: ${s.froze}. Died of poison berries: ${s.poisoned || 0} (${s.poisonedBushes || 0} bush warnings given). Lessons taught: ${s.lessons}; things learned by watching: ${s.taught}. `
    + 'Skills in the colony: ' + (Object.keys(SKILLS).map(k => [k, sim.colony.filter(d => d.mem.skills.has(k)).length]).filter(([, n]) => n).map(([k, n]) => `${SKILLS[k]} (${n})`).join(', ') || 'none yet') + '.';

  // Rebuild the roster only when its members change, so buttons keep focus.
  const key = sim.colony.map(d => d.id).join() + '|' + (sim.selected && sim.selected.id);
  if (key !== rosterKey) {
    rosterKey = key;
    // Grouped by colony, each under a heading with its size.
    $('roster').innerHTML = sim.colonies.map(c => {
      const ds = membersOf(c);
      return `<h3 class="col" style="border-color:${hsl(c.hue)}">${esc(c.name)} · ${ds.length}</h3>` + ds.map(d => `<button role="listitem" data-id="${d.id}" aria-pressed="${d === sim.selected}">
      <span class="sw" style="background:${hsl(d.genes.hue)}"></span>
      <span>${esc(d.name)}<small data-k="info"></small></span>
      <span class="mini"><i data-k="food" style="background:#f2a43a"></i><i data-k="energy" style="background:#4aa3c7"></i><i data-k="water" style="background:#3c8fd6"></i></span></button>`).join('');
    }).join('');
  }
  for (const btn of $('roster').querySelectorAll('button')) {
    const d = sim.colony.find(x => x.id === +btn.dataset.id);
    if (!d) continue;
    btn.querySelector('[data-k=info]').textContent = `gen ${d.gen} · ${days(age(d)).toFixed(1)} days` + (d.children ? ` · ${d.children} egg${d.children > 1 ? 's' : ''}` : '');
    btn.querySelector('[data-k=food]').style.width = d.food + '%';
    btn.querySelector('[data-k=energy]').style.width = d.energy + '%';
    btn.querySelector('[data-k=water]').style.width = d.water + '%';
  }

  // Traits and chart for the colony of the dodo you're following.
  const col = sim.selected ? colonyOf(sim.selected) : sim.colonies[0];
  $('evoTitle').textContent = 'Evolution: ' + (col ? col.name : '');
  const now = averageTraits(col ? membersOf(col) : sim.colony), f = sim.founders || now;
  $('traits').innerHTML = Object.entries(TRAITS).map(([k, t]) =>
    `<li style="color:${COLORS[k]}"><b>${t.label} ${now[k] == null ? '–' : now[k].toFixed(2)}</b> <span style="color:#16323a">(founders ${f[k] == null ? '–' : f[k].toFixed(2)}): ${t.help}</span></li>`).join('');
  // The family tree of species: each indented under the one it branched off, living ones with how many there are.
  $('species').innerHTML = speciesTree().map(({ s, depth }) => `<li style="margin-left:${depth * 14}px${s.extinct ? ';opacity:.55' : ''}">`
    + `${depth ? '└ ' : ''}<b><i>${esc(s.name)}</i></b> · ${s.extinct ? `died out day ${dayNumber(s.extinct)}` : `${s.count} living, mostly in the ${s.biome === 'grass' ? 'grassland' : s.biome}`}`
    + (s.parent ? ` · branched off day ${dayNumber(s.born)}` : '') + '</li>').join('') || '<li>One species so far</li>';
  $('news').innerHTML = events.map(e => `<li>Day ${dayNumber(e.t)}: ${esc(e.msg)}</li>`).join('') || '<li>Nothing yet</li>';
  drawEvolution();
}

// Line chart of each trait's living average over time, 0 = trait minimum, 1 = maximum.
const COLORS = { speed: '#e2562f', sight: '#2f86ad', metabolism: '#c27a12', size: '#6b4fc0', strength: '#8a4b2a', beak: '#2f8f5b', brain: '#c2397a',
  heat: '#d9822b', cold: '#3b9fd8', toxin: '#7a2fc0', hands: '#5c6b2a', upright: '#1f6f6f', pouch: '#c25a3a', fat: '#a0892a', webbed: '#2a5fa0' };
const ex = $('evo').getContext('2d');
function drawEvolution() {
  const col = sim.selected ? colonyOf(sim.selected) : sim.colonies[0];
  const W = 560, H = 260, P = { l: 10, r: 110, t: 14, b: 26 }, h = sim.history.filter(p => !col || p.colony === col.id);
  ex.clearRect(0, 0, W, H);
  ex.font = '500 20px Fredoka, sans-serif'; ex.textBaseline = 'middle';
  if (h.length < 2) { ex.fillStyle = '#16323a'; ex.fillText('Trait averages appear here over time', P.l + 6, H / 2); return; }
  const t0 = h[0].t, t1 = h[h.length - 1].t;
  // Traits have no caps, so the chart's top grows to fit the highest one (1 = the usual top of a trait).
  let top = 1;
  for (const p of h) for (const k of Object.keys(TRAITS)) if (p[k] != null) top = Math.max(top, norm(k, p[k]));
  const X = t => P.l + (t - t0) / Math.max(1, t1 - t0) * (W - P.l - P.r), Y = v => P.t + (1 - v / top) * (H - P.t - P.b);
  ex.strokeStyle = 'rgba(22,50,58,.15)'; ex.lineWidth = 1;
  for (const v of [0, 0.5, 1, top > 1.5 ? top : null].filter(v => v != null)) { ex.beginPath(); ex.moveTo(P.l, Y(v)); ex.lineTo(W - P.r, Y(v)); ex.stroke(); }
  const ends = [];
  for (const k of Object.keys(TRAITS)) {
    if (TRAITS[k].novel && !h.some(p => p[k] > 0.01)) continue; // a body feature only shows once it has appeared
    ex.strokeStyle = COLORS[k]; ex.lineWidth = 3; ex.beginPath();
    h.forEach((p, i) => { if (p[k] == null) return; const x = X(p.t), y = Y(norm(k, p[k])); i ? ex.lineTo(x, y) : ex.moveTo(x, y); });
    ex.stroke();
    const last = h[h.length - 1][k];
    if (last != null) ends.push({ k, y: Y(norm(k, last)) });
  }
  // Labels at the line ends, nudged apart so they don't overlap.
  ends.sort((a, b) => a.y - b.y);
  for (let i = 1; i < ends.length; i++) ends[i].y = Math.max(ends[i].y, ends[i - 1].y + 22);
  for (const e of ends) { ex.fillStyle = COLORS[e.k]; ex.fillText(TRAITS[e.k].label, W - P.r + 8, Math.min(H - P.b, e.y)); }
  ex.fillStyle = '#16323a'; ex.fillText(`Day ${dayNumber(t0)}`, P.l, H - 12);
  ex.textAlign = 'right'; ex.fillText(`Day ${dayNumber(t1)}`, W - P.r, H - 12); ex.textAlign = 'left';
}

// ---- Selected dodo's mind ----
const doingText = { drink: 'going for a drink', fruit: 'going for fruit', heard: 'investigating a noise', bush: 'foraging', explore: 'exploring', wander: 'wandering',
  sleep: 'getting ready for a nap', idle: 'looking around', call: 'coming to you', pet: 'enjoying a pat', mate: 'looking for love', court: 'courting',
  shelter: 'heading for shelter', teach: 'going to teach someone', lesson: 'being taught', huddle: 'going to keep warm', stoke: 'bringing fuel to the fire', gather: 'fetching something', crack: 'going for a coconut', build: 'carrying building material', combine: 'tinkering', harvest: 'going for branches or stone', strip: 'going for fibre', work: 'going to improve a hut', plant: 'going to plant a seed', climb: 'going to climb a tree', fish: 'going fishing', dig: 'digging',
  fight: 'squaring up to a rival', brawl: 'fighting' };
const weatherWord = { rain: 'rain', storm: 'storm', heat: 'heat', cold: 'cold' };
const atText = { drink: 'drinking', fruit: 'eating fruit', bush: 'checking a bush', sleep: 'napping', explore: 'sniffing around', wander: 'pecking at seeds', mate: 'courting',
  shelter: 'sheltering', teach: 'teaching', huddle: 'huddling to keep warm', stoke: 'feeding the fire', gather: 'picking something up', crack: 'cracking a coconut', build: 'building', fight: 'fighting', combine: 'tinkering', harvest: 'getting branches', strip: 'stripping fibre', work: 'improving a hut', plant: 'planting a seed', dig: 'digging for roots', climb: 'climbing a tree', fish: 'fishing' };

function renderMind(d) {
  if (!d) { $('mindTitle').textContent = sim.colony.length ? 'Tap a dodo to see its mind' : 'No dodos left'; return; }
  const m = d.mem, a = d.act, g = d.genes;
  $('mindTitle').textContent = d.name + "'s mind";
  const sp = speciesOf(d);
  $('genes').textContent = `${sp ? sp.name + ': a' : 'A'} ${bodyType(g)}. Generation ${d.gen}, ${d.parents ? 'child of ' + d.parents.join(' & ') : d.origin === 'added' ? 'added by you' : d.origin === 'newcomer' ? 'washed ashore' : 'a founder'}. `
    + `${days(age(d)).toFixed(1)} days old (lifespan about ${days(d.lifespan).toFixed(1)}). `
    + Object.entries(TRAITS).map(([k, t]) => `${t.label} ${g[k].toFixed(2)}`).join(', ') + '. '
    + ((g.parts || []).length ? 'Evolved parts: ' + g.parts.map(p => `${PART_NAMES[partRole(p)] || 'a little nub'} (${p.kind} on the ${p.site}, size ${p.size.toFixed(2)})`).join(', ') + '. ' : '')
    + `Beak practice ${Math.round(d.practice * 100)}%. ` + (d.carry ? `Holding a ${d.carry.name} (` + Object.entries(powers(d.carry)).map(([k, v]) => `${k} ${v.toFixed(2)}`).join(', ') + ').' : 'Beak empty.');
  $('status').innerHTML = esc(d.name) + ' is <b>' + (!a ? 'thinking' : d.phase === 'do' && atText[a.type] ? atText[a.type] : doingText[a.type]) + '</b>'
    + (d.toxic > 0.5 ? ' · badly poisoned!' : d.toxic > 0.1 ? ' · sick from poison' : '')
    + (d.starving ? ' · starving!' : d.food < 25 ? ' · hungry' : '') + (d.parched ? ' · parched!' : d.water < 25 ? ' · thirsty' : '') + (d.energy < 25 ? ' · tired' : '')
    + (d.chilled ? ' · freezing!' : d.warmth < 0.5 ? ' · cold' : '') + (d.wet > 0.5 ? ' · soaked' : '')
    + (weatherAt(d.x, d.z) !== 'sunny' ? (sheltered(d) ? ' · sheltered' : ' · out in the ' + weatherLabel(biomeAt(d.x, d.z)).toLowerCase().replace('cold snap', 'cold')) : '');
  $('thought').textContent = d.thought;
  $('food').style.width = d.food + '%'; $('energy').style.width = d.energy + '%'; $('water').style.width = d.water + '%';
  $('warmth').style.width = d.warmth * 100 + '%'; $('wet').style.width = d.wet * 100 + '%';
  const ks = [...m.known.values()];
  const bushes = ks.filter(k => k.t.kind === 'bush');
  const palmQ = avg(m.naps.filter(n => n.palm).map(n => n.q)), openQ = avg(m.naps.filter(n => !n.palm).map(n => n.q));
  const huts = shelters.filter(h => m.huts.has(h.id));
  const facts = [
    `Explored ${Math.round(explored(d) * 100)}% of the island`,
    `Lives in the ${colonyOf(d).name}, now in the ${BIOMES[biomeAt(d.x, d.z)].label.toLowerCase()}`,
    `Knows ${ks.length} of ${things.length} landmarks`,
    `Berry bushes found: ${bushes.filter(k => k.fruitful).length} (checked ${bushes.filter(k => k.visits).length} of ${bushes.length} bushes seen)`,
    palmQ && openQ ? `Palm-shade naps are ${(palmQ / openQ).toFixed(1)}× more restful`
      : m.naps.length ? `Has napped ${m.naps.length} time${m.naps.length > 1 ? 's' : ''}, still comparing spots` : 'Hasn\'t found a good nap spot yet',
    `“Thud from the sky = fruit”: ${Math.round(m.trust * 100)}% sure`,
    huts.length ? `Knows ${huts.length} shelter site${huts.length > 1 ? 's' : ''} (best level ${Math.max(...huts.map(h => h.tier))})`
      + (shelters.some(h => h.occupants.has(d.id)) ? '; inside one now' : '') : 'Hasn\'t seen a hut',
    Object.values(m.partValue).some(v => Math.abs(v) > 0.05)
      ? 'Building know-how: ' + Object.entries(m.partValue).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${{ pole: 'poles', tie: 'ties', block: 'stones', cover: 'leaves' }[k]} ${v >= 0.3 ? 'help' : v <= -0.3 ? 'cause collapses' : 'unsure'}`).join(', ')
      : 'Hasn\'t built anything yet',
    m.poisonous.size ? `Knows ${m.poisonous.size} poisonous bush${m.poisonous.size > 1 ? 'es' : ''}` : 'Hasn\'t found poison berries',
    m.cracked ? 'Knows a tool cracks coconuts' : 'Hasn\'t cracked a coconut with a tool',
    d.mem.skills.size ? 'Skills: ' + [...d.mem.skills.keys()].map(k => SKILLS[k]).join(', ') : 'No skills yet',
    d.fights.won + d.fights.lost ? `Fights: won ${d.fights.won}, lost ${d.fights.lost}` : 'Hasn\'t fought anyone',
  ];
  $('facts').innerHTML = facts.map(f => '<li>' + esc(f) + '</li>').join('');
  $('log').innerHTML = m.log.map(l => '<li>' + esc(l) + '</li>').join('') || '<li>Nothing yet</li>';

  const L = d.L;
  $('brain').textContent = `Every choice comes from the network. ${L.decisions} decisions this life. `
    + `Avg reward ${L.avgReward >= 0 ? '+' : ''}${L.avgReward.toFixed(2)}, error ${L.avgLoss.toFixed(3)}.`;
  const top = L.lastOpts.slice(0, 5), qs = top.map(o => o.q);
  const lo = Math.min(...qs, 0), hi = Math.max(...qs, lo + 1e-6);
  $('weigh').innerHTML = top.map(o => {
    const w = Math.round((o.q - lo) / (hi - lo) * 100);
    const name = o.picked ? `<b>${esc(o.label)}</b>` : esc(o.label);
    return `<li><span>${name}</span><span class="meter"><i style="width:${w}%"></i></span><span>${o.q.toFixed(2)}</span></li>`;
  }).join('') || '<li>No decisions yet</li>';
  drawMap(d);
}

const mx = $('map').getContext('2d');
// Each map cell's biome colour, and a darkened version for fog.
for (const c of cells) {
  const hex = BIOMES[biomeAt(c.x, c.z)].ground, r = hex >> 16, g = (hex >> 8) & 255, b = hex & 255;
  c.color = `rgb(${r},${g},${b})`; c.fog = `rgb(${r * 0.3 | 0},${g * 0.3 | 0},${b * 0.35 | 0})`;
}
function drawMap(d) {
  const W = 300, sc = W / ((R + 2) * 2), P = (x, z) => [W / 2 + x * sc, W / 2 + z * sc], m = d.mem;
  mx.clearRect(0, 0, W, W);
  mx.fillStyle = '#2a9bc0'; mx.fillRect(0, 0, W, W);
  mx.fillStyle = '#e8cf86'; mx.beginPath(); mx.arc(W / 2, W / 2, (R + 1.5) * sc, 0, 7); mx.fill();
  // Biomes, then fog over cells this dodo hasn't seen
  for (const c of cells) {
    const [px, pz] = P(c.x - CELL / 2, c.z - CELL / 2);
    mx.fillStyle = m.seen.has(c.k) ? c.color : c.fog;
    mx.fillRect(px - .5, pz - .5, CELL * sc + 1, CELL * sc + 1);
  }
  for (const k of m.known.values()) {
    const t = k.t, [px, pz] = P(t.x, t.z);
    mx.beginPath();
    if (t.kind === 'pond') { mx.fillStyle = '#58c4e0'; mx.arc(px, pz, (t.r - 0.2) * sc, 0, 7); }
    else if (t.kind === 'palm') { mx.fillStyle = '#2f6b2a'; mx.arc(px, pz, 4, 0, 7); }
    else if (t.kind === 'rock') { mx.fillStyle = '#9aa3a6'; mx.arc(px, pz, 3, 0, 7); }
    else { mx.fillStyle = k.fruitful ? '#d2234a' : k.visits ? '#3c7a36' : '#8fd18a'; mx.arc(px, pz, 4, 0, 7); }
    mx.fill();
  }
  mx.font = '600 14px Fredoka, sans-serif'; mx.textAlign = 'center'; mx.textBaseline = 'middle';
  for (const n of m.naps) { const [px, pz] = P(n.x, n.z); mx.fillStyle = '#fff'; mx.fillText('z', px, pz); }
  if (d.heard) { const [px, pz] = P(d.heard.x, d.heard.z); mx.fillStyle = '#ffd34e'; mx.fillText('?', px, pz); }
  for (const h of shelters) if (m.huts.has(h.id)) {
    const [px, pz] = P(h.x, h.z);
    mx.fillStyle = h.tier >= 1 ? '#7a4f2a' : 'rgba(122,79,42,.5)';
    mx.beginPath(); mx.moveTo(px, pz - 6); mx.lineTo(px + 6, pz + 5); mx.lineTo(px - 6, pz + 5); mx.closePath(); mx.fill();
  }
  for (const f of fires) { const [px, pz] = P(f.x, f.z); mx.fillStyle = '#ff8a1e'; mx.beginPath(); mx.arc(px, pz, 5, 0, 7); mx.fill(); }
  for (const e of sim.eggs) { const [px, pz] = P(e.x, e.z); mx.fillStyle = '#f6f0e0'; mx.beginPath(); mx.ellipse(px, pz, 3, 4, 0, 0, 7); mx.fill(); }
  // Other dodos as coloured dots, this one as an arrow
  for (const o of sim.colony) if (o !== d) {
    const [px, pz] = P(o.x, o.z);
    mx.fillStyle = hsl(o.genes.hue); mx.strokeStyle = '#fff'; mx.lineWidth = 1.5;
    mx.beginPath(); mx.arc(px, pz, 4, 0, 7); mx.fill(); mx.stroke();
  }
  const [dx, dz] = P(d.x, d.z);
  mx.save(); mx.translate(dx, dz); mx.rotate(-d.dir);
  mx.fillStyle = hsl(d.genes.hue, 70); mx.strokeStyle = '#16323a'; mx.lineWidth = 2;
  mx.beginPath(); mx.moveTo(0, 8); mx.lineTo(6, -6); mx.lineTo(-6, -6); mx.closePath(); mx.fill(); mx.stroke();
  mx.restore();
}

export function renderPanel() {
  // The weather where you're looking, and which biome that is.
  $('clock').textContent = `${clockLabel()} · ${BIOMES[biomeAt(cam.fx, cam.fz)].label}: ${weatherLabel(biomeAt(cam.fx, cam.fz))}`;
  renderColony();
  renderMind(sim.selected);
}
