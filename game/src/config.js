// Ember Circuit: configuration. Every tunable number for the track, the cars,
// the race and the presentation lives here so the rest of the game reads like rules.
export const STEP = 1 / 60;
export const BEST_KEY = 'ember-circuit-best-ms';
export const LAPS = 3;

// The circuit: control points for a closed Catmull-Rom loop (world units).
// A long start straight, a fast right-hand sweeper, a tight infield section
// and a flowing left-hander back onto the straight.
export const TRACK_POINTS = [
  [450, 1300],
  [1000, 1350],
  [1550, 1320],
  [2050, 1180],
  [2280, 850],
  [2150, 520],
  [1750, 360],
  [1300, 400],
  [1080, 620],
  [860, 920],
  [620, 720],
  [420, 560],
  [300, 860],
  [300, 1150],
];
export const TRACK_WIDTH = 116;
export const WORLD = { width: 2600, height: 1750 };

// Samples along the centreline: one every ~8 px.
export const SAMPLE_SPACING = 8;
// One checkpoint every N centreline samples; a lap counts only after every
// checkpoint has been passed in order, so cutting a corner gains nothing.
export const CHECKPOINT_EVERY = 60;

export const CAR = {
  length: 34,
  width: 18,
  accel: 400,
  brake: 720,
  reverseAccel: 300,
  maxSpeed: 470,
  maxReverse: 170,
  steerRate: 3.3,
  grip: 9.0,
  driftGrip: 3.4,
  drag: 0.12,
  grassDrag: 1.15,
  grassGrip: 5.0,
  grassMaxSpeed: 300,
};

// The four drivers: the player plus three AI rivals with different pace and
// racing lines. Names and colours are the game's own.
export const DRIVERS = [
  { name: 'YOU', colour: '#ff6b35', dark: '#c23d12', isPlayer: true, pace: 1.0, offset: 0 },
  { name: 'NOVA', colour: '#35a7ff', dark: '#1c6fc4', isPlayer: false, pace: 0.985, offset: -26 },
  { name: 'JUNO', colour: '#ffd23f', dark: '#c79a12', isPlayer: false, pace: 0.965, offset: 24 },
  { name: 'ORIN', colour: '#9b5cff', dark: '#6a32c4', isPlayer: false, pace: 0.945, offset: -10 },
];

export const COUNTDOWN_MS = 3000;
export const VIEW = { width: 1280, height: 720 };

// Presentation: the sunset palette the whole game is drawn in.
export const PALETTE = {
  grassA: '#4d7a35',
  grassB: '#557f3a',
  grassDry: '#7d8a3f',
  asphalt: '#3a3f47',
  asphaltEdge: '#e8e4d8',
  curbRed: '#d8402e',
  curbWhite: '#f2efe6',
  sand: '#c9a86a',
};
