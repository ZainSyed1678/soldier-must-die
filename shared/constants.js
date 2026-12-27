// Every number that shapes a round lives here. Both the server and the browser import it.

export const TICK = 1 / 60;          // simulation step, seconds
export const SNAP_EVERY = 2;         // send a snapshot every N ticks (30 Hz)
export const MAX_PLAYERS = 5;

// Maze (metres)
export const N = 17;                 // cells per side
export const CELL = 4;
export const WALL_T = 0.36;
export const WALL_H = 3.2;
export const SIZE = N * CELL;

// Round (seconds)
export const COUNTDOWN = 3;
export const ROUND_TIME = 180;
export const BELL_EVERY = 45;        // rings at 45, 90 and 135 s
export const BELL_ERROR = [[14, 22], [7, 12], [0, 0]]; // how far each ring may be from the real exit
export const MONSTER_AT = 90;        // ... or the first kill, whichever comes first
export const REVEAL_TIME = 1.5;      // seen through walls after taking a rifle

// Players
export const PLAYER_R = 0.34;
export const EYE = 1.62;
export const RUN = 4.4;
export const SNEAK = 2.0;
export const HP = 100;
export const SEE = 7.5;              // how far the dark lets you see a person
export const HEAR_RUN = 17;          // how far footsteps carry to other players
export const HEAR_SNEAK = 3.5;
export const HEAR_SHOT = 60;

// Monster: slightly slower than a running player
export const MON = {
  hunt: 3.9,
  wander: 1.7,
  hearRun: 9,
  hearSneak: 2.6,
  hearShot: 20,
  reach: 1.55,
  hitReach: 1.95,
  windup: 0.55,
  recover: 0.95,
  listen: 2.4,
};

// Weapons. 0 = pistol everyone starts with, 1 = rifle found in the maze.
export const GUNS = [
  { id: 'M1911', dmg: 36, head: 2, rate: 5.5, auto: false, mag: 7, reserve: Infinity, reload: 1.45,
    spread: 0.004, bloom: 0.012, maxSpread: 0.045, kick: 0.021, side: 0.006 },
  { id: 'M16A2', dmg: 27, head: 2, rate: 11.5, auto: true, mag: 30, reserve: 30, reload: 2.1,
    spread: 0.006, bloom: 0.0045, maxSpread: 0.04, kick: 0.0105, side: 0.0045 },
];
export const RIFLES = 5;

// Input button bits
export const B_FIRE = 1, B_RELOAD = 2, B_SNEAK = 4, B_SWAP = 8;

export const COLORS = ['#e4572e', '#4aa8d8', '#e8c547', '#7bc96f', '#c77dd6'];
