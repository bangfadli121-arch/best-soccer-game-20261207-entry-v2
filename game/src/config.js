// Night Cup — tuning numbers and colours in one place.
// The sim plays on a real-metre pitch: 84 long (x) by 52 wide (y), goals on x = +/-42.
// The renderer maps sim (x, y, z) to Three.js (x, z-height, -y) and never feeds back.
export const FIELD = { length: 84, width: 52, halfLength: 42, halfWidth: 26 };
export const GOAL = { halfWidth: 3.66, height: 2.44, depth: 2.2 };
export const STEP = 1 / 60;
export const MATCH_SECONDS = 120;

export const PLAYER = {
  maxSpeed: 7.2,
  carrySpeed: 6.8,
  sprintSpeed: 8.6,
  keeperSpeed: 6.8,
  accel: 34,
  radius: 0.55,
  pickupRadius: 1.05,
  stealRadius: 0.95,
  kickCooldown: 0.4,
  stealCooldown: 0.7,
};

export const BALL = {
  radius: 0.22,
  groundDamping: 0.85,
  airDamping: 0.06,
  gravity: 14,
  bounce: 0.45,
  maxShotSpeed: 27,
};

export const AI = {
  shootRange: 24,
  shootAngle: 0.8,
  passPressure: 3.4,
  chaseRadius: 30,
  keeperRush: 9,
};

// Home attacks +x. Formation anchors, from each team's own goal.
export const FORMATION = [
  { role: 'GK', num: 1, x: -39, y: 0 },
  { role: 'DF', num: 4, x: -22, y: -13 },
  { role: 'DF', num: 5, x: -22, y: 13 },
  { role: 'FW', num: 9, x: -4, y: -9 },
  { role: 'FW', num: 10, x: -4, y: 9 },
];
export const AWAY_NUMBERS = [1, 2, 3, 7, 11];

export const TEAMS = {
  home: { name: 'RIMBA FC', short: 'RIM', shirt: 0xd7263d, shorts: 0xf5f1e6, socks: 0xd7263d, trim: 0xffffff },
  away: { name: 'GARUDA FC', short: 'GRD', shirt: 0x1d5fd6, shorts: 0x101418, socks: 0x1d5fd6, trim: 0xffd23f },
  keeperHome: { shirt: 0xffc21a, shorts: 0x1c1c1c, socks: 0xffc21a },
  keeperAway: { shirt: 0x19c37d, shorts: 0x1c1c1c, socks: 0x19c37d },
};

export const PALETTE = {
  sky: 0x050914,
  pitchLight: '#3f9e4d',
  pitchDark: '#35873f',
  line: '#f4f8f4',
  apron: '#12351c',
  stand: '#232a35',
  standRoof: '#161b24',
  board: '#0e1420',
  text: '#f2f5f7',
  muted: '#9fb0c3',
  accent: '#ffd23f',
};
