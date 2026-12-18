// Day and night. A day is DAY simulated seconds; it starts at sunrise.
// Night is dark (dodos see less), colder (warmth drains even in fine weather)
// and the best time to sleep (sleep restores more).
import { sim } from './state.js';

export const DAY = 120; // seconds of simulated time per day

export const dayPhase = (t = sim.time) => (t % DAY) / DAY;             // 0 sunrise, .25 noon, .5 sunset, .75 midnight
export const sunHeight = (t = sim.time) => Math.sin(dayPhase(t) * Math.PI * 2); // -1..1
// 0 at night, 1 in full day, with dawn and dusk in between.
export const daylight = (t = sim.time) => Math.max(0, Math.min(1, sunHeight(t) * 2.5 + 0.35));
export const isNight = (t = sim.time) => daylight(t) < 0.1;
export const dayNumber = (t = sim.time) => Math.floor(t / DAY) + 1;
export const days = secs => secs / DAY;

const PARTS = [[0.05, 'dawn'], [0.2, 'morning'], [0.32, 'midday'], [0.45, 'afternoon'], [0.55, 'dusk'], [0.95, 'night'], [1, 'dawn']];
export const partOfDay = (t = sim.time) => PARTS.find(([end]) => dayPhase(t) < end)[1];
export const clockLabel = (t = sim.time) => `Day ${dayNumber(t)}, ${partOfDay(t)}`;
