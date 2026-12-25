/**
 * Pool physics: sliding and rolling friction, spin, cushions and pocket jaws. Metres and seconds, y is up.
 *
 * The game server works out every shot, and every screen plays the same shot again from the same start. Both have to
 * land on exactly the same table, so a step only uses + - * / and Math.sqrt, which every browser rounds the same way.
 * Sines and cosines happen once, on the server, in strike().
 */
export const R = 0.0286;
/** Half the playing surface: a 9-foot table is 2.54 by 1.27 metres. */
export const HX = 1.27, HZ = 0.635;
/** How deep the cushions are. */
export const D = 0.05;
export const STEP = 0.001;

const G = 9.81, MU_SLIDE = 0.2, MU_ROLL = 0.0105, E_BALL = 0.95, E_RAIL = 0.74, MU_RAIL = 0.16;
/** From the corner to the cushion's nose, and half the gap at a side pocket. */
const CORNER = 0.0884, SIDE = 0.07;
/** The jaws open at 38 degrees in the corners and 14 at the sides: D / tan(38), D * tan(14). */
const JAW_CORNER = 0.06399708160965395, JAW_SIDE = 0.012466400142159035;

export interface Ball { id: number; x: number; z: number; vx: number; vz: number; wx: number; wy: number; wz: number; on: boolean; mv: boolean; sp?: number }
export interface Pocket { i: number; x: number; z: number; r: number; cap: number; mx: number; mz: number }
/** What happened during a shot. first: the first ball the cue ball met. potted: [ball, pocket] in order. */
export interface ShotEvents {
  potted: [number, number][];
  first: number;
  rail: boolean;
  hit?(speed: number, a: Ball, b: Ball): void;
  cushion?(speed: number): void;
  drop?(b: Ball, p: Pocket): void;
}
/** The cue ball's speed and spin just after the tip leaves it. */
export type Kick = [vx: number, vz: number, wx: number, wy: number, wz: number];

const len = (x: number, z: number) => Math.sqrt(x * x + z * z);
export const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => len(a.x - b.x, a.z - b.z);

export const pockets: Pocket[] = ([[-1, -1], [0, -1], [1, -1], [1, 1], [0, 1], [-1, 1]] as const).map(([x, z], i) => (x
  ? { i, x: x * (HX + 0.024), z: z * (HZ + 0.024), r: 0.066, cap: 0.057, mx: x * (HX - 0.03), mz: z * (HZ - 0.03) }
  : { i, x: 0, z: z * (HZ + 0.05), r: 0.061, cap: 0.051, mx: 0, mz: z * HZ }));

/** Each cushion is a jaw, a nose and a jaw, as four points. */
export const cushions: [number, number][][] = [];
for (const z of [-1, 1]) for (const x of [-1, 1]) {
  cushions.push([[x * (SIDE - JAW_SIDE), z * (HZ + D)], [x * SIDE, z * HZ], [x * (HX - CORNER), z * HZ], [x * (HX - CORNER + JAW_CORNER), z * (HZ + D)]]);
}
for (const x of [-1, 1]) {
  cushions.push([[x * (HX + D), -(HZ - CORNER + JAW_CORNER)], [x * HX, -(HZ - CORNER)], [x * HX, HZ - CORNER], [x * (HX + D), HZ - CORNER + JAW_CORNER]]);
}
const edges = cushions.flatMap(c => [[c[0], c[1]], [c[1], c[2]], [c[2], c[3]]]).map(([a, b]) => {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  return { x: a[0], z: a[1], dx, dz, l2: dx * dx + dz * dz };
});

export const newBall = (id: number, x: number, z: number): Ball => ({ id, x, z, vx: 0, vz: 0, wx: 0, wy: 0, wz: 0, on: true, mv: false });
export const nearestPocket = (x: number, z: number) => pockets.reduce((m, p) => (len(x - p.x, z - p.z) < len(x - m.x, z - m.z) ? p : m));

function roll(b: Ball, dt: number) {
  // How fast the bottom of the ball slides over the cloth.
  const ux = b.vx + R * b.wz, uz = b.vz - R * b.wx, slip = len(ux, uz);
  if (slip > MU_SLIDE * G * dt * 3.6) {
    const ax = (-MU_SLIDE * G * ux) / slip, az = (-MU_SLIDE * G * uz) / slip, c = (5 / (2 * R)) * dt;
    b.vx += ax * dt; b.vz += az * dt;
    b.wz += c * ax; b.wx -= c * az;
  } else {
    const v = len(b.vx, b.vz), slow = MU_ROLL * G * dt;
    if (v <= slow) { b.vx = b.vz = b.wx = b.wy = b.wz = 0; b.mv = false; return; }
    b.vx *= 1 - slow / v; b.vz *= 1 - slow / v;
    b.wx = b.vz / R; b.wz = -b.vx / R;
  }
  const s = 9 * dt;
  b.wy = Math.abs(b.wy) < s ? 0 : b.wy - Math.sign(b.wy) * s;
  b.x += b.vx * dt; b.z += b.vz * dt;
}

function collide(a: Ball, b: Ball, ev?: ShotEvents) {
  const dx = b.x - a.x, dz = b.z - a.z, d2 = dx * dx + dz * dz;
  if (d2 >= 4 * R * R || !d2) return;
  const d = Math.sqrt(d2), nx = dx / d, nz = dz / d, overlap = (2 * R - d) / 2;
  a.x -= nx * overlap; a.z -= nz * overlap; b.x += nx * overlap; b.z += nz * overlap;
  const vn = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz;
  if (vn <= 0) return;
  const j = ((1 + E_BALL) / 2) * vn;
  a.vx -= j * nx; a.vz -= j * nz; b.vx += j * nx; b.vz += j * nz;
  a.mv = b.mv = true;
  if (!ev) return;
  if (!ev.first && (a.id === 0 || b.id === 0)) ev.first = a.id || b.id;
  ev.hit?.(vn, a, b);
}

function edgesAndPockets(b: Ball, ev?: ShotEvents) {
  let gone: Pocket | null = null;
  for (const p of pockets) if (len(b.x - p.x, b.z - p.z) < p.cap) gone = p;
  if (!gone && (Math.abs(b.x) > HX + 0.09 || Math.abs(b.z) > HZ + 0.11)) gone = nearestPocket(b.x, b.z);
  if (gone) {
    b.on = b.mv = false;
    b.sp = len(b.vx, b.vz);
    b.vx = b.vz = 0;
    ev?.potted.push([b.id, gone.i]);
    ev?.drop?.(b, gone);
    return;
  }
  for (const s of edges) {
    const t = Math.max(0, Math.min(1, ((b.x - s.x) * s.dx + (b.z - s.z) * s.dz) / s.l2));
    const dx = b.x - s.x - t * s.dx, dz = b.z - s.z - t * s.dz, d = len(dx, dz);
    if (d >= R || !d) continue;
    const nx = dx / d, nz = dz / d;
    b.x += nx * (R - d); b.z += nz * (R - d);
    const vn = b.vx * nx + b.vz * nz;
    if (vn >= 0) continue;
    b.vx -= (1 + E_RAIL) * vn * nx; b.vz -= (1 + E_RAIL) * vn * nz;
    // Side spin grips the cushion and changes the angle.
    const tx = -nz, tz = nx, vt = b.vx * tx + b.vz * tz + R * b.wy, most = -MU_RAIL * (1 + E_RAIL) * vn;
    const jt = Math.max(-most, Math.min(most, (-vt * 2) / 7));
    b.vx += jt * tx; b.vz += jt * tz;
    b.wy += (5 / (2 * R)) * jt;
    b.wx *= 0.55; b.wz *= 0.55;
    if (ev) { if (ev.first) ev.rail = true; ev.cushion?.(-vn); }
  }
}

/** Move everything on by dt. False once every ball has stopped. */
export function step(bs: Ball[], dt: number, ev?: ShotEvents): boolean {
  let moving = false;
  for (const b of bs) if (b.on && b.mv) { roll(b, dt); moving ||= b.mv; }
  if (!moving) return false;
  for (let i = 0; i < bs.length; i++) {
    const a = bs[i];
    if (!a.on) continue;
    for (let j = i + 1; j < bs.length; j++) { const b = bs[j]; if (b.on && (a.mv || b.mv)) collide(a, b, ev); }
  }
  for (const b of bs) if (b.on && b.mv && (Math.abs(b.x) >= HX - R || Math.abs(b.z) >= HZ - R)) edgesAndPockets(b, ev);
  return true;
}

/** side and top run from -1 to 1 across the safe part of the cue ball. */
export function strike(ang: number, v: number, side: number, top: number): Kick {
  const dx = Math.cos(ang), dz = Math.sin(ang), k = ((2.5 * v) / R) * 0.5;
  return [dx * v, dz * v, dz * k * top, k * side, -dx * k * top];
}
export function kick(b: Ball, k: Kick) { [b.vx, b.vz, b.wx, b.wy, b.wz] = k; b.mv = true; }

export const newEvents = (): ShotEvents => ({ potted: [], first: 0, rail: false });
export function run(bs: Ball[], dt = 1 / 500, max = 14) {
  const c = bs.map(b => ({ ...b })), ev = newEvents();
  for (let t = 0; t < max && step(c, dt, ev); t += dt);
  return { bs: c, ev };
}

export interface Look { x: number; z: number; t: number; ball: Ball | null; nx: number; nz: number; full: number; sx: number; sz: number }
/** What the cue ball meets first along a line. nx, nz: where the ball it hits will go; sx, sz: where the cue ball goes. */
export function look(bs: Ball[], ang: number): Look {
  const c = bs.find(b => b.id === 0)!, dx = Math.cos(ang), dz = Math.sin(ang);
  let t = 9, hit: Ball | null = null;
  for (const b of bs) {
    if (!b.on || !b.id) continue;
    const ex = b.x - c.x, ez = b.z - c.z, p = ex * dx + ez * dz, o = ex * ex + ez * ez - p * p;
    if (p > 0 && o < 4 * R * R) { const s = p - Math.sqrt(4 * R * R - o); if (s < t) { t = s; hit = b; } }
  }
  const wx = dx ? ((dx > 0 ? HX - R : R - HX) - c.x) / dx : 9, wz = dz ? ((dz > 0 ? HZ - R : R - HZ) - c.z) / dz : 9, w = Math.min(wx, wz);
  if (!hit || w < t) return { x: c.x + dx * w, z: c.z + dz * w, t: w, ball: null, nx: 0, nz: 0, full: 0, sx: 0, sz: 0 };
  const x = c.x + dx * t, z = c.z + dz * t, nx = (hit.x - x) / (2 * R), nz = (hit.z - z) / (2 * R), full = dx * nx + dz * nz;
  const sx = dx - full * nx, sz = dz - full * nz, sl = len(sx, sz) || 1;
  return { x, z, t, ball: hit, nx, nz, full, sx: sx / sl, sz: sz / sl };
}
