// Every number that shapes a round lives here. Both the server and the browser import it.

export const TICK = 1 / 60;          // simulation step, seconds
export const SNAP_EVERY = 2;         // send a snapshot every N ticks (30 Hz)

// Maze (metres)
export const CELL = 2.2;             // one tile. Corridors are 1.84 m from wall to wall
export const WALL_T = 0.36;
export const WALL_H = 3.2;
export const MIRRORS = 3;           // at most this many, at the ends of blind corridors

// The two mazes to play in, and everything that differs between them. `time` is in seconds. The bells ring at a quarter,
// a half and three quarters of it, until somebody finds the gate. The crawler wakes at half time.
// `grout` is how much of it lies in the maze, and `need` how much opens the gate: [soldiers up to, grout].
export const MODES = {
  small: { big: false, n: 17, players: 5, time: 180, scares: 10, sabbals: 0, abhisheks: 0, spectate: false, grout: 4, need: [[3, 2], [8, 3]] },
  big: { big: true, n: 27, players: 10, time: 480, scares: 24, sabbals: 5, abhisheks: 8, spectate: true, grout: 13, need: [[1, 2], [2, 3], [3, 4], [4, 5], [10, 6]] },   // n: tiles per side
};
// The bigger maze: the rules every layout in layouts.js keeps.
export const LAYOUT = {
  yard: 3,                           // tiles along each side of the open yard in the middle
  ends: 28,                          // tiles for every dead end: 26 of them ...
  deep: 8,                           // ... none with more tiles than this behind its one way in
  long: 5,                           // ... long enough to have to walk into, where there is room for it ...
  apart: 3,                          // ... and none closer together than this, in tiles
  loops: 34,                         // ways round that are left, as long as walks do not get short ...
  walk: 31,                          // ... which is under this many steps between two places, on average, before the dead ends go in
  least: 13,                         // but never fewer ways round than this
  quiet: 8,                          // nobody starts within this many steps of the middle ...
  unseen: 5,                         // ... or this many of a dead end
};
export const ONLINE_MAX = 8;         // people and bots together in an online room, in either maze

// Round (seconds)
export const COUNTDOWN = 3;
export const BELL_ERROR = [[0.206, 0.32], [0.102, 0.176], [0, 0]]; // how far each ring may be from the real exit, in maze widths
export const REVEAL_TIME = 1.5;      // seen through walls after taking the rifle

// What a soldier's one free hand can hold, and what else lies on the floor. The rifle is the item without a kind.
export const K_SABBAL = 1, K_GROUT = 2, K_BULLETS = 3;

// The gate stays shut until enough grout has been brought to it.
export const GATE = {
  reach: 1.7,                        // how close to it grout has to be brought
  siren: 10,                         // seconds of it before the gate opens
  lure: 12 * CELL,                   // how far the Abhisheks hear it. The crawler and Hod come from anywhere
};

// Dying. Everyone gets up again once, somewhere quiet, with one magazine.
export const LIVES = 2;
export const BACK = 5;               // seconds on the floor before that
export const BODY_BULLETS = 4;       // what a body holds, however many were left. Hod leaves nothing

// Players
export const PLAYER_R = 0.34;
export const EYE = 1.62;
export const WALK = 3.0;             // the ordinary pace: ghosts and Hod are measured against it
export const RUN = 4.5;              // holding Shift, while the stamina lasts
export const SLOW = 1.5;              // holding C: no sound at all
export const RUN_FOR = 4.5;          // seconds of running on full stamina
export const REST_FOR = 5;           // seconds to get all of it back
export const HP = 100;
export const HEAR_RUN = 11;          // how far footsteps carry to other players
export const HEAR_WALK = 6;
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
  hearShot: 12,
  reach: 1.45,
  hitReach: 1.85,
  windup: 0.55,
  recover: 0.95,
  listen: 2.4,
  heads: 3,                          // hits on the head before it reels ...
  stagger: 1.5,                      // ... and for how long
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
  from: 0.375,                       // the part of the round that has to pass before the dead can call it
  reach: 1.35,
  hitReach: 1.75,
  windup: 0.4,
  recover: 1.1,
  rise: 0.9,
  eat: 3.6,
  track: 12,                         // seconds it knows where a pointed-out player is
  shake: 6 * CELL,                   // who feels the ground move when it is called
  legs: 5,                           // bullets in the legs before it has to sit down ...
  sit: 2,                            // ... and for how long
  legY: 1.05,                        // a hit below this is a leg
};

// Jobbed: sheets of paper that sweep the corridors like the ghosts in Pac-Man. They never go after anyone.
export const JOBBED = {
  count: 2,
  speed: WALK * 1.1,                 // slightly faster than a player
  damage: HP / 2,                    // two touches
  reach: 0.8,
  again: 2.5,                        // seconds before the same person can be touched again
};

// Abhishek: slow, fat and stupid, and there are several. Bullets put one down, but it may not stay down.
export const ABHISHEK = {
  wander: 0.8,
  chase: 1.9,                        // a walking player gets away
  see: 3 * CELL,
  hearShot: 14,
  damage: 34,                        // three hits
  reach: 1.15,
  hitReach: 1.55,
  windup: 0.6,
  recover: 1.2,
  bullets: [3, 5],                   // to put it down. Drawn again every time it gets up
  wakes: 0.5,                        // how likely it is to get up again ...
  wakeAfter: [30, 40],               // ... and after how many seconds
  rise: 2.2,
  drops: 6,                          // bullets, the first time each one falls
};

// Varman: dances in a dead end to his own song. Nothing hunts anyone who stands with him.
export const VARMAN = {
  space: 1.35 * CELL,                // how close counts as being with him
  hear: 6 * CELL,                    // how far his music carries: about three alleys
  heal: 3,                           // health a second
  visits: 3,                         // different people, and then ...
  stay: 45,                          // ... this many seconds until he goes
  moves: 0.5,                        // how likely he is to turn up somewhere else rather than leave for good
  loud: 0.5625,                      // the part of the round after which he plays for the whole maze, if nobody has found him: 4:30 of 8
  beat: 30 / 68,                     // seconds. His dance runs on it, and his song is 68 of these long: 30 seconds, then over again
};

// The sabbal: an iron bar. Thrown at anything that hunts, it throws it back.
export const SABBAL = {
  speed: 17,
  up: 0.25,                          // as steep as it can be thrown, radians. Any more and it would clear the walls
  size: 0.3,                         // how much wider than a bullet it is
  push: 15,                          // m/s at first ...
  pushFor: 0.55,                     // ... fading to nothing over this many seconds: about two tiles
  stun: 1.6,                         // from the hit until it can do anything again
  again: 1.2,                        // seconds on the floor before anyone can pick it up
  noise: 9,                          // how far the crawler hears it land
};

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
export const B_FIRE = 1, B_RELOAD = 2, B_SLOW = 4, B_SWAP = 8, B_RUN = 16, B_ACT = 32, B_THROW = 64;

export const COLORS = ['#e4572e', '#4aa8d8', '#e8c547', '#7bc96f', '#c77dd6', '#ff8fb8', '#27d3b0', '#f1efe6', '#b07a48', '#6f74ff'];
export const BOT_NAMES = ['Rook', 'Vex', 'Moth', 'Dagger', 'Hollow', 'Crane', 'Sable', 'Tin', 'Ash', 'Flint', 'Wren', 'Pike'];
