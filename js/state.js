// Shared simulation state: the clock, settings and the colony.

export const sim = {
  time: 0,          // simulated seconds since start
  speed: 1,         // simulation steps per frame
  colony: [],       // every living dodo, all colonies
  colonies: [],     // one per biome (see colony.js)
  eggs: [],         // eggs waiting to hatch
  fruit: [],        // fruit dropped by the player
  selected: null,   // the dodo the camera follows and the mind panel shows
  stats: { born: 0, starved: 0, old: 0, maxGen: 1, newcomers: 0, cracked: 0, stoneCracks: 0, huts: 0, fights: 0, maxTier: 0, bestTool: null, froze: 0, fires: 0, taught: 0, lessons: 0, taughtSkills: [] },
  history: [],      // periodic trait averages per colony: { t, colony, ...traits }
  founders: null,   // average traits of the first dodos
};

export const START_DODOS = 5;   // founders per colony (one colony per biome)
export const MATURE = 90;       // seconds old before a dodo can mate
export const MATE_COOLDOWN = 120;
export const HATCH_TIME = 20;
// The island's difficulty dials, in one place. Mutable on purpose, so you can try settings from the console
// (window.__dodo.BALANCE) before changing them here.
//   regrow       multiplies how fast every berry bush regrows
//   chill        multiplies how fast cold, wind, rain and night draw warmth away
//   freezeAfter  seconds spent dangerously cold (below a quarter warmth) before freezing to death
//   starve       seconds with an empty stomach before starving (× size)
// Tested: with these, colonies mostly sustain themselves (9 newcomers in 26 minutes, against about 40 with the
// old 1 / 1 / 60 / 30), so there are enough generations for adaptation to show. The tundra is still the hardest.
//   studyEvery   seconds between a dodo's extra practice sessions (brain training between decisions). Training
//                is about half of all the computing; raising this (e.g. to 4 on a Raspberry Pi) runs faster
//                but dodos learn a little more slowly.
//   lifePace     how fast lives go: 2 halves the age to breed, the wait between eggs, hatching and lifespan, so
//                twice the generations per game day (faster evolution), but each dodo has half as long to learn,
//                teach and build. Safe up to about 3; beyond that lives get too short for culture.
//   maxPerColony how many dodos (and eggs) a colony can hold before it stops laying (0 = no limit). Keeps a long
//                run fast: the cost of simulating grows faster than the number of dodos.
//   fastStep     time step (seconds) on a server when nobody is watching: bigger steps, less work per game day
//                (movement is a little rougher; nobody sees it). 0 = always the normal step.
export const BALANCE = { regrow: 2, chill: 0.8, freezeAfter: 90, starve: 45, studyEvery: 2, lifePace: 1, maxPerColony: 0, fastStep: 0.25 };
// Life's timings at the current pace (see lifePace).
export const pace = () => Math.max(0.1, BALANCE.lifePace || 1);
export const STARVE_LIMIT = 30; // kept for reference: BALANCE.starve is what's used

// Colony news shown in the panel, newest first.
export const events = [];
export function note(msg) {
  events.unshift({ t: sim.time, msg });
  events.length = Math.min(events.length, 10);
}
