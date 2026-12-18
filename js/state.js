// Shared simulation state: the clock and the dodo's body.

// Simulated seconds since start, and how many simulation steps run per frame.
export const sim = { time: 0, speed: 1 };

// How far the dodo can see, in metres.
export const SIGHT = 5.5;

// The dodo's body and current action.
export const S = {
  x: 0, z: 0, dir: 0, side: 1,
  food: 70, energy: 80,
  act: null,        // current action chosen by the brain
  phase: 'go',      // 'go' = walking to the action's target, 'do' = performing it
  pt: 0,            // seconds spent in the 'do' phase
  anim: 'idle', animT: 0,
  thought: 'Where am I?',
  heard: null,      // last thud position the dodo heard
  fruit: [],        // fruit meshes dropped by the player
  sleepRate: 0, sleepE0: 0, sleepT0: 0, sleepPalm: false,
  lastDecide: 0,
  starving: 0,      // seconds spent with an empty stomach; too long and he dies
};
