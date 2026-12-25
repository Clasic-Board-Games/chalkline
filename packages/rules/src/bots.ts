import { isFree, freeSpot, legal, onEight, type GameState } from './engine.js';
import type { BotLevel } from './kit.js';
import { HX, HZ, R, kick, pockets, run, strike } from './physics.js';

interface Spot { x: number; z: number }
interface Line { from: Spot; aim: number; speed: number; pocket: number | null; score: number }
export interface BotShot { from: Spot | null; aim: number; speed: number; side: number; top: number; call: number | null }

/** How far off a bot's aim is, and how many lines it looks at before it picks one. */
const SKILL: Record<BotLevel, { error: number; lines: number }> = {
  0: { error: 0.0105, lines: 3 },
  1: { error: 0.0068, lines: 5 },
  2: { error: 0.0042, lines: 7 },
  3: { error: 0.0022, lines: 8 },
};

/** Straight lines to a pocket, easiest first. Without a cue ball position (ball in hand) it picks one behind each ball. */
function lines(s: GameState, cue: Spot | null): Line[] {
  const clear = (a: Spot, b: Spot, skip: number) => {
    const dx = b.x - a.x, dz = b.z - a.z, l = dx * dx + dz * dz;
    return !s.bs.some(q => {
      if (!q.on || !q.id || q.id === skip) return false;
      const t = Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.z - a.z) * dz) / l));
      return Math.hypot(q.x - a.x - t * dx, q.z - a.z - t * dz) < 2 * R * 0.98;
    });
  };
  const out: Line[] = [];
  for (const b of s.bs) {
    if (!b.on || !legal(s, b.id)) continue;
    for (const p of pockets) {
      const px = p.mx - b.x, pz = p.mz - b.z, pl = Math.hypot(px, pz) || 0.01, nx = px / pl, nz = pz / pl;
      const ghost = { x: b.x - nx * 2 * R, z: b.z - nz * 2 * R };
      if (p.i % 3 === 1 && Math.abs(nz) < 0.6 && pl > 0.12) continue; // too thin for a side pocket
      if (Math.abs(ghost.x) > HX - R || Math.abs(ghost.z) > HZ - R || !clear(b, { x: p.mx, z: p.mz }, b.id)) continue;
      const from = cue ?? { x: ghost.x - nx * 0.28, z: ghost.z - nz * 0.28 };
      if (!cue && !isFree(s.bs, from.x, from.z)) continue;
      const cx = ghost.x - from.x, cz = ghost.z - from.z, cl = Math.hypot(cx, cz) || 0.01, cut = (cx * nx + cz * nz) / cl;
      if (cut < 0.22 || !clear(from, ghost, b.id)) continue;
      const speed = Math.min(4.6, 0.75 + (Math.sqrt(2 * 0.16 * 9.81 * 0.12 * (pl + 0.25)) / Math.max(0.35, cut)) * 1.55 + cl * 0.55);
      out.push({ from, aim: Math.atan2(cz, cx), speed, pocket: p.i, score: cut * 1.6 - pl * 0.35 - cl * 0.25 + (b.id === s.ping ? 0.8 : 0) });
    }
  }
  return out.sort((a, b) => b.score - a.score);
}

/** Pick a shot: try the best lines in the real physics, keep the best outcome, then add the bot's own error. */
export function botShot(s: GameState, level: BotLevel, rnd: () => number = Math.random): BotShot {
  const { error, lines: many } = SKILL[level];
  const off = () => (rnd() + rnd() + rnd() - 1.5) * 1.15 * error;
  if (s.brk) return { from: null, aim: (rnd() - 0.5) * 0.02, speed: 7.6, side: 0, top: 0.1, call: null };
  const hand = s.phase.k === 'place', cue: Spot = { x: s.bs[0].x, z: s.bs[0].z }, eight = onEight(s);
  let best: (Line & { top: number }) | null = null;
  const attempt = (o: Line, top: number) => {
    const bs = s.bs.map(b => ({ ...b }));
    bs[0].x = o.from.x; bs[0].z = o.from.z;
    kick(bs[0], strike(o.aim, o.speed, 0, top));
    const { ev } = run(bs), pots = ev.potted.map(p => p[0]);
    let score = o.score;
    if (pots.includes(0)) score -= 9;
    if (!legal(s, ev.first)) score -= 7; else if (!pots.length && !ev.rail) score -= 5;
    if (pots.includes(8)) score += eight && ev.potted.find(p => p[0] === 8)![1] === o.pocket && !pots.includes(0) ? 20 : -30;
    score += 4 * pots.filter(id => id !== 0 && id !== 8 && legal(s, id)).length;
    if (!best || score > best.score) best = { ...o, top, score };
  };
  for (const o of lines(s, hand ? null : cue).slice(0, many)) for (const top of [0, 0.5, -0.5]) attempt(o, top);
  if (!best || (best as Line).score < 1) {
    // Nothing on: at least hit one of ours.
    const from = hand ? freeSpot(s.bs, cue.x, cue.z) : cue;
    for (const b of s.bs) if (b.on && legal(s, b.id)) for (const speed of [1.6, 3]) for (const d of [0, 0.02, -0.02]) {
      attempt({ from, aim: Math.atan2(b.z - from.z, b.x - from.x) + d, speed, pocket: null, score: -1 }, 0);
    }
  }
  const pick = best ?? { from: cue, aim: 0, speed: 2, pocket: null, score: 0, top: 0 };
  return { from: hand ? pick.from : null, aim: pick.aim + off(), speed: pick.speed * (1 + off() * 8), side: 0, top: pick.top, call: eight ? pick.pocket : null };
}
