// The "Dodo's mind" panel: status, needs, map, facts and learning log.
import { esc, avg } from './util.js';
import { S } from './state.js';
import { R, things, cells, CELL } from './world.js';
import { M, explored } from './memory.js';
import { L, instinctShare } from './learner.js';
import { sim } from './state.js';

const $ = id => document.getElementById(id);
const statusEl = $('status'), thoughtEl = $('thought');
const foodEl = $('food'), energyEl = $('energy');
const factsEl = $('facts'), logEl = $('log');
const mapCv = $('map'), mx = mapCv.getContext('2d');

if (innerWidth > 700) $('mind').open = true;

const doingText = { fruit: 'going for fruit', heard: 'investigating a noise', bush: 'foraging', explore: 'exploring', wander: 'wandering',
  sleep: 'getting ready for a nap', idle: 'looking around', call: 'coming to you', pet: 'enjoying a pat' };
const atText = { fruit: 'eating fruit', bush: 'checking a bush', sleep: 'napping', explore: 'sniffing around', wander: 'pecking at seeds' };

export function renderPanel() {
  const a = S.act;
  statusEl.innerHTML = 'Dodo is <b>' + (!a ? 'thinking' : S.phase === 'do' && atText[a.type] ? atText[a.type] : doingText[a.type]) + '</b>'
    + (S.starving ? ' · starving!' : S.food < 25 ? ' · hungry' : '') + (S.energy < 25 ? ' · tired' : '');
  thoughtEl.textContent = S.thought;
  foodEl.style.width = S.food + '%'; energyEl.style.width = S.energy + '%';
  const ks = [...M.known.values()];
  const bushes = ks.filter(k => k.t.kind === 'bush');
  const palmQ = avg(M.naps.filter(n => n.palm).map(n => n.q)), openQ = avg(M.naps.filter(n => !n.palm).map(n => n.q));
  const facts = [
    `Explored ${Math.round(explored() * 100)}% of the island`,
    `Knows ${ks.length} of ${things.length} landmarks`,
    `Berry bushes found: ${bushes.filter(k => k.fruitful).length} (checked ${bushes.filter(k => k.visits).length} of ${bushes.length} bushes seen)`,
    palmQ && openQ ? `Palm-shade naps are ${(palmQ / openQ).toFixed(1)}× more restful`
      : M.naps.length ? `Has napped ${M.naps.length} time${M.naps.length > 1 ? 's' : ''}, still comparing spots` : 'Hasn\'t found a good nap spot yet',
    `“Thud from the sky = fruit”: ${Math.round(M.trust * 100)}% sure`,
  ];
  factsEl.innerHTML = facts.map(f => '<li>' + esc(f) + '</li>').join('');
  logEl.innerHTML = M.log.map(l => '<li>' + esc(l) + '</li>').join('') || '<li>Nothing yet</li>';
  renderBrain();
  drawMap();
}

const modeText = { mixed: 'Mixed', neural: 'Network only', instinct: 'Instinct only' };
function renderBrain() {
  const share = Math.round(instinctShare() * 100);
  const age = Math.round(sim.time - L.lifeStart);
  $('brain').textContent = `Dodo #${L.lives}, alive ${age}s`
    + (L.deaths ? ` (longest life ${Math.round(Math.max(L.bestLife, age))}s, ${L.deaths} starved)` : ', none have starved yet') + '. '
    + `${modeText[L.mode]}: follows instinct ${share}%, network ${100 - share}%. `
    + `${L.decisions} decisions, ${L.byNet} by the network. Avg reward ${L.avgReward >= 0 ? '+' : ''}${L.avgReward.toFixed(2)}, error ${L.avgLoss.toFixed(3)}.`;
  // Last decision's options ranked by the network's value; bar shows value relative to the best.
  const top = L.lastOpts.slice(0, 5), qs = top.map(o => o.q);
  const lo = Math.min(...qs, 0), hi = Math.max(...qs, lo + 1e-6);
  $('weigh').innerHTML = top.map(o => {
    const w = Math.round((o.q - lo) / (hi - lo) * 100);
    const name = o.picked ? `<b>${esc(o.label)}</b>` : esc(o.label);
    return `<li><span>${name}</span><span class="meter"><i style="width:${w}%"></i></span><span>${o.q.toFixed(2)}</span></li>`;
  }).join('') || '<li>No decisions yet</li>';
}

function drawMap() {
  const W = 300, sc = W / ((R + 2) * 2), P = (x, z) => [W / 2 + x * sc, W / 2 + z * sc];
  mx.clearRect(0, 0, W, W);
  mx.fillStyle = '#2a9bc0'; mx.fillRect(0, 0, W, W);
  mx.fillStyle = '#e8cf86'; mx.beginPath(); mx.arc(W / 2, W / 2, (R + 1.5) * sc, 0, 7); mx.fill();
  mx.fillStyle = '#5fae45'; mx.beginPath(); mx.arc(W / 2, W / 2, R * sc, 0, 7); mx.fill();
  // Fog over cells he hasn't seen
  mx.fillStyle = 'rgba(30,40,50,.78)';
  for (const c of cells) if (!M.seen.has(c.k)) { const [px, pz] = P(c.x - CELL / 2, c.z - CELL / 2); mx.fillRect(px - .5, pz - .5, CELL * sc + 1, CELL * sc + 1); }
  for (const k of M.known.values()) {
    const t = k.t, [px, pz] = P(t.x, t.z);
    mx.beginPath();
    if (t.kind === 'pond') { mx.fillStyle = '#58c4e0'; mx.arc(px, pz, 2.2 * sc, 0, 7); }
    else if (t.kind === 'palm') { mx.fillStyle = '#2f6b2a'; mx.arc(px, pz, 7, 0, 7); }
    else if (t.kind === 'rock') { mx.fillStyle = '#9aa3a6'; mx.arc(px, pz, 5, 0, 7); }
    else { mx.fillStyle = k.fruitful ? '#d2234a' : k.visits ? '#3c7a36' : '#8fd18a'; mx.arc(px, pz, 7, 0, 7); }
    mx.fill();
  }
  mx.font = '600 20px Fredoka, sans-serif'; mx.textAlign = 'center'; mx.textBaseline = 'middle';
  for (const n of M.naps) { const [px, pz] = P(n.x, n.z); mx.fillStyle = '#fff'; mx.fillText('z', px, pz); }
  if (S.heard) { const [px, pz] = P(S.heard.x, S.heard.z); mx.fillStyle = '#ffd34e'; mx.fillText('?', px, pz); }
  const [dx, dz] = P(S.x, S.z);
  mx.save(); mx.translate(dx, dz); mx.rotate(-S.dir);
  mx.fillStyle = '#fff'; mx.strokeStyle = '#16323a'; mx.lineWidth = 3;
  mx.beginPath(); mx.moveTo(0, 12); mx.lineTo(8, -8); mx.lineTo(-8, -8); mx.closePath(); mx.fill(); mx.stroke();
  mx.restore();
}
