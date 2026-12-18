// Weather: what it does to the dodos, and how it looks.
//
// Each kind changes survival in its own way, so it favours different genes:
//   rain       berries regrow faster, but he sees less and the mud tires him
//   storm      he sees much less, moving is exhausting, napping in the open barely works
//   heatwave   moving and even standing in the sun drain energy; berries regrow slowly
//   cold snap  saps warmth, and being cold burns food (big dodos cope better); berries grow slowly
// Shelter under a palm (within 2.7 m) or in a hut softens storm, rain and heat, and a little cold.
import { THREE, dist } from './util.js';
import { scene } from './scene.js';
import { things, bushes, thingsNear, biomeAt, BIOMES, BIOME_KEYS } from './world.js';
import { hutTierOf, nearFire, nearWater } from './crafts.js';
import { daylight, dayPhase } from './daynight.js';
import { sim } from './state.js';
import { heatFactor, sat, capabilities } from './genes.js';

export const KINDS = {
  sunny: { label: 'Sunny', sky: 0x8fd3e8, sun: 0.6, hemi: 0.55, regrow: 1 },
  rain:  { label: 'Rain', sky: 0x7f97a3, sun: 0.25, hemi: 0.5, regrow: 1.6 },
  storm: { label: 'Storm', sky: 0x4a5a66, sun: 0.1, hemi: 0.42, regrow: 1 },
  heat:  { label: 'Heatwave', sky: 0xf2c58a, sun: 0.95, hemi: 0.6, regrow: 0.7 },
  cold:  { label: 'Cold snap', sky: 0xc9dce6, sun: 0.4, hemi: 0.6, regrow: 0.6 },
};
export const ORDER = Object.keys(KINDS);

// Each biome has its own weather, with odds that suit it, changing on its own
// random timer (most spells a minute or two, some half a minute, a few six).
// Dodos feel the weather where they stand.
export const CLIMATE = {
  grass:   { sunny: 3, rain: 1,   storm: 1,   heat: 1,   cold: 1 },
  forest:  { sunny: 2, rain: 3,   storm: 1,   heat: 0.5, cold: 1 },
  desert:  { sunny: 3, rain: 0.08, storm: 0.4, heat: 4.5, cold: 0.4 }, // rain is rare and short; storms are sandstorms
  tundra:  { sunny: 1.5, rain: 0.3, storm: 2, heat: 0,   cold: 4 },  // storms here are blizzards
  wetland: { sunny: 2, rain: 4,   storm: 2,   heat: 0.5, cold: 0.5 },
};
const spell = () => Math.min(360, 30 + -Math.log(1 - Math.random()) * 90);
function pick(b, not) {
  const w = CLIMATE[b], ks = ORDER.filter(k => k !== not && w[k] > 0), total = ks.reduce((s, k) => s + w[k], 0);
  let r = Math.random() * total;
  for (const k of ks) { r -= w[k]; if (r <= 0) return k; }
  return ks[0];
}
export const weather = { byBiome: {} }; // biome -> { kind, nextChange }
// Each biome's starting weather (also used to start over: the timers count from the clock, which goes back to 0).
export function resetWeather() {
  for (const b of BIOME_KEYS) weather.byBiome[b] = { kind: b === 'tundra' ? 'cold' : b === 'wetland' ? 'rain' : 'sunny', nextChange: spell() };
}
resetWeather();
export const weatherIn = b => weather.byBiome[b].kind;
export const weatherAt = (x, z) => weatherIn(biomeAt(x, z));
// A storm in the desert is a sandstorm: it blows and blinds like any storm, but brings no water, so it
// doesn't soak anyone, give a sip of rain, or put fires out. Use this, not the kind, for anything wet.
export const sandstorm = b => b === 'desert' && weatherIn(b) === 'storm';
export const wetAt = (x, z) => { const b = biomeAt(x, z), k = weatherIn(b); return k === 'rain' || (k === 'storm' && b !== 'desert'); };
// What to call the weather in a biome (for the clock and the mind panel).
export const weatherLabel = b => sandstorm(b) ? 'Sandstorm' : weatherIn(b) === 'storm' && b === 'tundra' ? 'Blizzard' : KINDS[weatherIn(b)].label;

export function updateWeather(dt) {
  for (const b of BIOME_KEYS) {
    const w = weather.byBiome[b];
    // (Desert rain, when it comes at all, is a short shower.)
    if (sim.time >= w.nextChange) { w.kind = pick(b, w.kind); w.nextChange = sim.time + spell() * (b === 'desert' && w.kind === 'rain' ? 0.3 : 1); }
  }
  // Storms knock berries off the bushes now and then.
  for (const t of bushes) if (t.fruitful && t.berries > 0 && weatherIn(t.biome) === 'storm' && Math.random() < dt * 0.01) t.berries--;
}

// How well sheltered he is: 0 in the open, 1 under a palm or in a tier-1 hut, higher in better huts.
// A hut only counts if he has a place in it (see hutTierOf in crafts.js).
export const shelterLevel = d => Math.max(hutTierOf(d), thingsNear(d.x, d.z, 3).some(t => t.kind === 'palm' && dist(t.x, t.z, d.x, d.z) < 2.7) ? 1 : 0);
export const sheltered = d => shelterLevel(d) > 0;

// Multipliers for one dodo right now.
//   food   hunger rate     move   energy cost of moving
//   still  energy cost of standing about    nap   how fast sleep restores energy
//   sight  how far he sees
export function effects(d) {
  const lvl = shelterLevel(d), s = lvl > 0, k = weatherAt(d.x, d.z);
  let e;
  if (k === 'rain') e = { food: 1, move: 1.15, still: 1, nap: s ? 1 : 0.6, sight: 0.75 };
  else if (k === 'storm') e = { food: s ? 1 : 1.2, move: 1.4, still: s ? 1 : 1.4, nap: s ? 1 : 0.4, sight: 0.5 };
  else if (k === 'heat') e = { food: 0.9, move: 1.4, still: s ? 0.8 : 1.5, nap: s ? 1.1 : 0.7, sight: 1 };
  // Cold costs food only through his warmth (see updateWarmth in behaviour.js),
  // so it isn't counted twice. Bigger bodies lose heat more slowly.
  else if (k === 'cold') e = { food: 1, move: 1, still: 1, nap: 0.9, sight: 1 };
  else e = { food: 1, move: 1, still: 1, nap: 1, sight: 1 };
  // Better huts (tier 2+) shelter more: less hunger and strain, deeper sleep, in any weather.
  if (lvl > 1) { const b = Math.max(0.7, 1 - 0.06 * (lvl - 1)); e.food *= b; e.still *= b; e.nap *= 1 + 0.12 * (lvl - 1); }
  // Heat tolerance (a gene) softens what the sun and hot ground do to him; cold hardiness makes it a bit worse.
  const hf = heatFactor(d.genes);
  if (k === 'heat') { e.move = 1 + (e.move - 1) * hf; if (e.still > 1) e.still = 1 + (e.still - 1) * hf; }
  // His biome's own climate, on top of the weather.
  const b = BIOMES[biomeAt(d.x, d.z)];
  if (b.heat && !s) { e.move *= 1 + 0.3 * b.heat * hf; e.still *= 1 + 0.4 * b.heat * hf; }
  if (b.shade) { e.move = 1 + (e.move - 1) * 0.5; e.still = 1 + (e.still - 1) * 0.5; e.sight *= 0.8; } // trees soften sun and wind
  // Thirst: dry biomes and heatwaves dry him out, less so if he's heat tolerant (like a camel).
  e.thirst = (b.thirst > 1 ? 1 + (b.thirst - 1) * hf : b.thirst) * (k === 'heat' ? 1 + 0.5 * hf : 1);
  // Water is cold: in the heat (a heatwave or a hot biome), being by a pond takes most of the edge off.
  if ((k === 'heat' || b.heat) && nearWater(d.x, d.z)) { e.move = 1 + (e.move - 1) * 0.4; e.still = 1 + (e.still - 1) * 0.4; e.thirst *= 0.8; }
  // Body features (see genes.js): standing upright sees further and walks cheaper; grasping feet, a pouch
  // and a fat hump make walking harder; webbed feet are great in wet places and poor on hot dry ground;
  // a fat hump also stores water.
  const g = d.genes;
  // (Benefits level off with sat(); costs keep growing, so no feature runs away.)
  e.sight *= 1 + 0.6 * sat(g.upright);
  e.move *= (1 + 0.15 * g.hands) * (1 + 0.1 * g.pouch) * (1 + 0.25 * g.fat) / (1 + 0.6 * sat(g.upright)) * (1 + 0.1 * g.upright);
  if (b.damp || wetAt(d.x, d.z) || nearWater(d.x, d.z)) e.move /= 1 + sat(g.webbed) + 0.5 * capabilities(g).flipper;
  else if (b.heat) e.move *= 1 + 0.3 * g.webbed;
  e.thirst /= 1 + 1.2 * sat(g.fat);
  // Night: he sees far less (unless by a fire), and sleep restores more.
  const dark = 1 - daylight();
  // (Big eyes, a body part, see in the dark.)
  if (!nearFire(d.x, d.z)) e.sight *= 1 - 0.55 * dark * (1 - capabilities(g).eyes);
  e.nap *= 1 + 0.3 * dark;
  return e;
}

// ---- Looks ----
const hemi = scene.children.find(o => o.isHemisphereLight);
const sun = scene.children.find(o => o.isDirectionalLight);
const skyColor = new THREE.Color(KINDS.sunny.sky), target = new THREE.Color(), NIGHT_SKY = new THREE.Color(0x141c33);

// Falling rain or snow: points in a box around the camera's focus.
const N = 2500, BOX = 40, H = 22;
const pos = new Float32Array(N * 3);
for (let i = 0; i < N; i++) { pos[i * 3] = (Math.random() - 0.5) * BOX; pos[i * 3 + 1] = Math.random() * H; pos[i * 3 + 2] = (Math.random() - 0.5) * BOX; }
const geo = new THREE.BufferGeometry();
geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
const dropMat = new THREE.PointsMaterial({ color: 0xcfe3ee, size: 0.12, transparent: true, opacity: 0.75, depthWrite: false });
const drops = new THREE.Points(geo, dropMat);
drops.frustumCulled = false; drops.visible = false;
scene.add(drops);

let flash = 0;
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

// Called each frame with real seconds and the point the camera looks at.
export function drawWeather(dt, fx, fz) {
  // The sky shows the weather where you're looking.
  const here = weatherAt(fx, fz), k = KINDS[here], blend = Math.min(1, dt * 1.5);
  // Day and night: the sun arcs over (rising in the east), the sky darkens to navy at night.
  const L = daylight(), a = dayPhase() * Math.PI * 2;
  sun.position.set(fx + Math.cos(a) * 40, Math.max(4, Math.sin(a) * 40), fz + 12);
  sun.target.position.set(fx, 0, fz); sun.target.updateMatrixWorld();
  const sand = sandstorm(biomeAt(fx, fz));
  target.setHex(sand ? 0xc9a46a : k.sky).lerp(NIGHT_SKY, (1 - L) * 0.9); skyColor.lerp(target, blend);
  scene.background.copy(skyColor); scene.fog.color.copy(skyColor);
  sun.intensity += (k.sun * L - sun.intensity) * blend;
  hemi.intensity += (k.hemi * (0.3 + 0.7 * L) - hemi.intensity) * blend;
  if (here === 'storm' && !sand && !reduceMotion && Math.random() < dt * 0.15) flash = 1; // lightning (not in a sandstorm)
  if (flash > 0) { hemi.intensity += flash * 1.4; flash = Math.max(0, flash - dt * 5); }

  // Rain, snow (cold snaps and tundra blizzards) or blowing sand (desert sandstorms).
  const wet = here === 'rain' || (here === 'storm' && !sand), snow = here === 'cold' || (here === 'storm' && biomeAt(fx, fz) === 'tundra');
  drops.visible = wet || snow || sand;
  if (!drops.visible) return;
  dropMat.color.setHex(sand ? 0xd8b878 : snow ? 0xffffff : 0xcfe3ee);
  dropMat.size = sand ? 0.1 : snow ? 0.16 : 0.06;
  const fall = sand ? 1.5 : snow ? (here === 'storm' ? 6 : 2) : here === 'storm' ? 26 : 16, drift = sand ? 14 : here === 'storm' ? 6 : snow ? 0.6 : 1;
  const shown = here === 'rain' ? N * 0.6 : N;
  geo.setDrawRange(0, shown);
  for (let i = 0; i < shown; i++) {
    let y = pos[i * 3 + 1] - fall * dt;
    pos[i * 3] += drift * dt;
    if (y < 0) { y += H; pos[i * 3] = (Math.random() - 0.5) * BOX; }
    if (pos[i * 3] > BOX / 2) pos[i * 3] -= BOX;
    pos[i * 3 + 1] = y;
  }
  geo.attributes.position.needsUpdate = true;
  drops.position.set(fx, 0, fz);
}
