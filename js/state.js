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
export const STARVE_LIMIT = 30; // seconds with an empty stomach before dying (× size)

// Colony news shown in the panel, newest first.
export const events = [];
export function note(msg) {
  events.unshift({ t: sim.time, msg });
  events.length = Math.min(events.length, 6);
}
