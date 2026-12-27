// Every number that shapes a round lives here. Both the server and the browser import it.

export const TICK = 1 / 60;          // simulation step, seconds
export const SNAP_EVERY = 2;         // send a snapshot every N ticks (30 Hz)
export const MAX_PLAYERS = 5;

// Maze (metres)
export const N = 17;                 // tiles per side
export const CELL = 2.2;             // one tile. Corridors are 1.84 m from wall to wall
export const WALL_T = 0.36;
export const WALL_H = 3.2;
export const SIZE = N * CELL;

// Round (seconds)
export const COUNTDOWN = 3;
export const ROUND_TIME = 180;
export const BELL_EVERY = 45;        // rings at 45, 90 and 135 s
export const BELL_ERROR = [[7.7, 12], [3.8, 6.6], [0, 0]]; // how far each ring may be from the real exit
export const MONSTER_AT = 90;        // ... or the first kill, whichever comes first
export const REVEAL_TIME = 1.5;      // seen through walls after taking the rifle

// Players
export const PLAYER_R = 0.34;
export const EYE = 1.62;
export const WALK = 3.0;             // the ordinary pace: ghosts and Hod are measured against it
export const RUN = 4.5;              // holding Shift, while the stamina lasts
export const SNEAK = 1.5;
export const RUN_FOR = 4.5;          // seconds of running on full stamina
export const REST_FOR = 5;           // seconds to get all of it back
export const HP = 100;
export const HEAR_RUN = 11;          // how far footsteps carry to other players
export const HEAR_WALK = 6;
export const HEAR_SNEAK = 2.2;
export const HEAR_SHOT = 60;

// Darkness
export const SEE = 4 * CELL;         // four tiles, then nothing
export const TORCH = 8 * CELL;       // how far the rifle's flashlight reaches ...
export const TORCH_ANGLE = 0.44;     // ... and half the width of its beam, radians

// The crawler: slightly slower than a walking player
export const MON = {
  hunt: 2.7,
  wander: 1.3,
  hearRun: 8,
  hearWalk: 5.5,
  hearSneak: 1.5,
  hearShot: 12,
  reach: 1.45,
  hitReach: 1.85,
  windup: 0.55,
  recover: 0.95,
  listen: 2.4,
};

// What a killed player becomes, unless Hod ate them.
export const GHOST = {
  speed: WALK * 0.75,
  wait: 10,                          // seconds of nothing but roaming
  markEvery: 20,                     // seconds between pointing players out to Hod
  stepsEvery: 5,                     // seconds between fake footsteps
  reach: SEE,                        // how close a living player has to be to point them out
  aim: 0.4,                          // and how near the middle of the screen, radians
  throughWalls: true,
};

// Hod: stays away until a ghost calls it, then never leaves.
export const HOD = {
  speed: WALK * 1.1,                 // slightly faster than a player
  boost: WALK * 2,                   // for a moment after every call
  boostFor: 3,
  roam: 1.7,
  damage: HP / 2,                    // two hits
  reach: 1.35,
  hitReach: 1.75,
  windup: 0.4,
  recover: 1.1,
  rise: 0.9,
  eat: 3.6,
  track: 12,                         // seconds it knows where a pointed-out player is
  shake: 6 * CELL,                   // who feels the ground move when it is called
};

export const SCARES = 10;            // corners with something waiting, different every round

// Weapons. 0 = pistol everyone starts with, 1 = the only rifle in the maze.
// One magazine loaded and one spare, unless the round is set to unlimited ammo.
export const GUNS = [
  { id: 'M1911', dmg: 36, head: 2, rate: 5.5, auto: false, mag: 7, reserve: 7, reload: 1.45,
    spread: 0.004, bloom: 0.012, maxSpread: 0.045, kick: 0.021, side: 0.006 },
  { id: 'M16A2', dmg: 27, head: 2, rate: 11.5, auto: true, mag: 30, reserve: 30, reload: 2.1,
    spread: 0.006, bloom: 0.0045, maxSpread: 0.04, kick: 0.0105, side: 0.0045 },
];
export const RIFLES = 1;

// Input button bits. Ghosts use B_FIRE to point someone out and B_ACT for fake footsteps.
export const B_FIRE = 1, B_RELOAD = 2, B_SNEAK = 4, B_SWAP = 8, B_RUN = 16, B_ACT = 32;

export const COLORS = ['#e4572e', '#4aa8d8', '#e8c547', '#7bc96f', '#c77dd6'];
