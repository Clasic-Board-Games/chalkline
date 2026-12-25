import { OK, fail, newSeed, rng, type FinalSeat, type LogLine, type PlayerInfo, type Result } from './kit.js';
import { SEATS, partnerOf, teamOf, type LadderId, type Rules } from './modes.js';
import { HX, HZ, R, STEP, dist, kick, look, newBall, newEvents, pockets, step, strike, type Ball, type Kick, type ShotEvents } from './physics.js';

export type Group = 0 | 1;
export const GROUP_NAMES = ['solids', 'stripes'] as const;
export const groupOf = (id: number): Group => (id < 8 ? 0 : 1);

/** The cue swings for this long before it meets the ball, and the table rests this long before the next turn. */
export const STROKE_MS = 220, REST_MS = 500;
/** The winning 8 slows down as it reaches a pocket. */
const SLOW = 0.22, SLOW_NEAR = 0.26;

export type Phase =
  | { k: 'aim' }
  /** Ball in hand: the shooter places the cue ball first. */
  | { k: 'place' }
  | { k: 'roll' }
  /** Between racks, in a best of 3 or 5. */
  | { k: 'rack' }
  | { k: 'over'; reason: string };

/** Everything a screen needs to play a shot again. from: the balls on the table when the cue hit, as [id, x, z]. */
export interface Shot { n: number; seat: number; aim: number; speed: number; kick: Kick; was8: boolean; brk: boolean; call: number | null; from: [number, number, number][]; ms: number }

export interface SeatTally { potted: number; fouls: number; shots: number; eights: number; bestRun: number }

export interface GameState {
  seed: number;
  rules: Rules;
  ladder: LadderId | null;
  players: PlayerInfo[];
  /** bs[id] is always ball id; 0 is the cue ball. */
  bs: Ball[];
  team: 0 | 1;
  /** Which partner is up for each team: 0 is the first seat, 1 the second. */
  idx: [number, number];
  group: [Group | null, Group | null];
  phase: Phase;
  brk: boolean;
  /** Where the cue starts pointing this turn. */
  aim: number;
  /** The pocket the shooter picked for the 8. Without one, it's the pocket they aim at. */
  call: number | null;
  /** A ball the shooter's partner pointed out. */
  ping: number | null;
  shots: number;
  shot: Shot | null;
  msg: string;
  racks: [number, number];
  round: number;
  breaker: 0 | 1;
  run: number;
  tally: SeatTally[];
  log: LogLine[];
  final: FinalSeat[] | null;
  startedAt: number;
  endedAt: number | null;
  /** How the shot now rolling ends. Kept on the server until it has played out. */
  pending: { bs: Ball[]; ev: ShotEvents } | null;
}

export type Action =
  /** a: angle, p: how far the cue was pulled back (0 to 1), s: side and top spin (-1 to 1). */
  | { t: 'shoot'; a: number; p: number; s?: [number, number] }
  | { t: 'cue'; x: number; z: number }
  | { t: 'call'; i: number }
  | { t: 'ping'; id: number };

export const seatUp = (s: Pick<GameState, 'team' | 'idx'>) => s.team + 2 * s.idx[s.team];
/** Who shoots for the other team when this turn ends. */
export const seatNext = (s: Pick<GameState, 'team' | 'idx'>) => (1 - s.team) + 2 * s.idx[1 - s.team];
export const speedOf = (pull: number, brk: boolean) => (brk ? 2 + pull * 8 : 0.35 + pull * Math.sqrt(pull) * 5.6);

export function createGame(o: { rules: Rules; ladder: LadderId | null; players: PlayerInfo[]; seed?: number; breaker?: 0 | 1; now?: number }): GameState {
  if (o.players.length !== SEATS) throw new Error('Chalkline needs four seats');
  const seed = o.seed ?? newSeed();
  const breaker = o.breaker ?? (rng(seed)() < 0.5 ? 0 : 1);
  const s: GameState = {
    seed, rules: { ...o.rules }, ladder: o.ladder, players: o.players,
    bs: [], team: breaker, idx: [0, 0], group: [null, null], phase: { k: 'aim' }, brk: true, aim: 0, call: null, ping: null, shots: 0, shot: null, msg: '',
    racks: [0, 0], round: 0, breaker, run: 0, tally: o.players.map(() => ({ potted: 0, fouls: 0, shots: 0, eights: 0, bestRun: 0 })),
    log: [], final: null, startedAt: o.now ?? Date.now(), endedAt: null, pending: null,
  };
  rack(s);
  return s;
}

function rack(s: GameState) {
  const r = rng(s.seed + s.round * 7919);
  const d = R * 2.004, order = [1, 9, 2, 10, 8, 3, 11, 4, 12, 13, 5, 14, 6, 15, 7];
  s.bs = [newBall(0, -HX / 2, 0)];
  let n = 0;
  // Tiny gaps between the balls, so no two breaks are the same.
  for (let row = 0; row < 5; row++) for (let c = 0; c <= row; c++) {
    const id = order[n++];
    s.bs[id] = newBall(id, HX / 2 + row * d * 0.866, (c - row / 2) * d + (r() - 0.5) * 2e-4);
  }
  s.round++;
  s.brk = true; s.group = [null, null]; s.phase = { k: 'aim' }; s.aim = 0.012; s.call = null; s.ping = null; s.team = s.breaker; s.run = 0; s.shot = null;
}

/* ---------------------------------------------------------------- who may hit what */

type Table = Pick<GameState, 'bs' | 'group' | 'brk' | 'team'>;
export const left = (s: Table, t: number) => (s.group[t] === null ? 7 : s.bs.filter(b => b.on && b.id && b.id !== 8 && groupOf(b.id) === s.group[t]).length);
export const onEight = (s: Table, t: number = s.team) => s.group[t] !== null && !left(s, t);
export function legal(s: Table, id: number, t: number = s.team): boolean {
  if (!id) return false;
  if (s.group[t] === null) return id !== 8 || s.brk;
  return onEight(s, t) ? id === 8 : id !== 8 && groupOf(id) === s.group[t];
}
export function isFree(bs: Ball[], x: number, z: number) {
  return Math.abs(x) <= HX - R && Math.abs(z) <= HZ - R && !bs.some(b => b.id && b.on && dist(b, { x, z }) < 2 * R + 0.001);
}
/** The nearest open place for the cue ball. */
export function freeSpot(bs: Ball[], x: number, z: number): { x: number; z: number } {
  x = Math.max(R - HX, Math.min(HX - R, x)); z = Math.max(R - HZ, Math.min(HZ - R, z));
  for (let r = 0; r < 0.5; r += 0.01) for (let a = 0; a < 6.28; a += 0.5) {
    const p = { x: x + r * Math.cos(a), z: z + r * Math.sin(a) };
    if (isFree(bs, p.x, p.z)) return p;
  }
  return { x: -HX / 2, z: 0 };
}
/** The pocket the 8 is heading for along this line, or null when the cue ball doesn't meet the 8 first. */
export function aimedPocket(bs: Ball[], aim: number): number | null {
  const l = look(bs, aim);
  if (l.ball?.id !== 8) return null;
  let best = 0, most = -2;
  for (const p of pockets) {
    const x = p.x - l.ball.x, z = p.z - l.ball.z, d = (x * l.nx + z * l.nz) / Math.sqrt(x * x + z * z);
    if (d > most) { most = d; best = p.i; }
  }
  return best;
}

/* ---------------------------------------------------------------- a shot */

/** How fast time runs right now: the 8 crawls into the pocket when it can win the rack. */
export const tempo = (bs: Ball[], was8: boolean) => {
  const b = bs[8];
  return was8 && b?.on && b.mv && pockets.some(p => dist(p, b) < SLOW_NEAR) ? SLOW : 1;
};

/** Put the balls where a shot started, ready to step. Balls already potted are off. */
export function layShot(shot: Shot): Ball[] {
  const bs = Array.from({ length: 16 }, (_, id) => ({ ...newBall(id, 0, 0), on: false }));
  for (const [id, x, z] of shot.from) bs[id] = newBall(id, x, z);
  kick(bs[0], shot.kick);
  return bs;
}

/** Hit the cue ball. The whole shot is worked out now; settle() counts it once the screens have played it. */
export function shoot(s: GameState, aim: number, speed: number, side: number, top: number) {
  const seat = seatUp(s), was8 = onEight(s);
  if (was8) s.call ??= aimedPocket(s.bs, aim);
  const shot: Shot = {
    n: ++s.shots, seat, aim, speed, kick: strike(aim, speed, side, top), was8, brk: s.brk, call: was8 ? s.call : null,
    from: s.bs.filter(b => b.on).map(b => [b.id, b.x, b.z]), ms: 0,
  };
  const bs = layShot(shot), ev = newEvents();
  let ms = 0, slow = tempo(bs, was8);
  for (let i = 0; i < 40000 && step(bs, STEP, ev); i++) { ms += (STEP * 1000) / slow; slow = tempo(bs, was8); }
  shot.ms = Math.round(ms);
  s.shot = shot; s.aim = aim;
  s.pending = { bs, ev };
  s.phase = { k: 'roll' };
}

const say = (s: GameState, seat: number, text: string) => { s.log.push({ at: s.log.length + 1, seat, text }); if (s.log.length > 200) s.log.shift(); };
const teamName = (s: GameState, t: number) => `${s.players[t].name} and ${s.players[t + 2].name}`;

/** Count a shot that has finished rolling, and say who is up next. */
export function settle(s: GameState, now = Date.now()) {
  if (s.phase.k !== 'roll' || !s.pending || !s.shot) return;
  const { bs, ev } = s.pending, shot = s.shot, t = s.team, o = (1 - t) as 0 | 1, tally = s.tally[shot.seat], who = s.players[shot.seat].name;
  s.bs = bs; s.pending = null; s.ping = null;
  const pots = ev.potted.map(p => p[0]), scratch = pots.includes(0), open = s.group[t] === null;
  const ours = (id: number) => id !== 0 && id !== 8 && (open || groupOf(id) === s.group[t]);
  const mayHit = shot.brk || (open ? ev.first !== 8 : shot.was8 ? ev.first === 8 : ours(ev.first));

  let foul = '';
  if (scratch) foul = 'Scratch';
  else if (!ev.first) foul = 'Missed every ball';
  else if (!mayHit) foul = ev.first === 8 ? 'Hit the 8 first' : 'Hit the wrong ball first';
  else if (!pots.length && !ev.rail && !shot.brk) foul = 'Nothing reached a cushion';

  const made = pots.filter(ours).length;
  tally.shots++; tally.potted += made;
  if (foul) tally.fouls++;

  if (pots.includes(8)) {
    if (shot.brk) respotEight(s);
    else {
      const pocket = ev.potted.find(p => p[0] === 8)![1], good = shot.was8 && !foul && (shot.call === null || shot.call === pocket);
      if (good) tally.eights++;
      const why = good ? `${who} sinks the 8!` : !shot.was8 ? 'The 8 went in early' : foul ? 'Scratched on the 8' : 'The 8 went in the wrong pocket';
      return rackWon(s, good ? t : o, why, shot.seat, now);
    }
  }

  s.msg = '';
  if (!shot.brk && open && !foul) {
    const first = pots.find(id => id && id !== 8);
    if (first) {
      s.group[t] = groupOf(first); s.group[o] = (1 - groupOf(first)) as Group;
      s.msg = `${teamName(s, t)} are ${GROUP_NAMES[s.group[t]!]}`;
    }
  }
  const stay = made > 0 && !foul;
  s.run = stay ? s.run + made : 0;
  tally.bestRun = Math.max(tally.bestRun, stay ? s.run : made);
  if (!stay || s.rules.order === 'alternate') s.idx[t] ^= 1;
  if (!stay) s.team = o;
  s.brk = false; s.call = null;
  s.phase = { k: foul ? 'place' : 'aim' };
  const next = s.players[seatUp(s)].name;
  if (foul) {
    s.msg = `${foul}. Ball in hand for ${next}`;
    if (!s.bs[0].on) s.bs[0] = { ...newBall(0, 0, 0), ...freeSpot(s.bs, -HX / 2, 0) };
  }
  say(s, shot.seat, foul ? `${who}: ${foul.toLowerCase()}. ${next} has the ball in hand.` : made ? `${who} pots ${made === 1 ? 'a ball' : `${made} balls`}. ${next} is up.` : `${who} misses. ${next} is up.`);
  if (s.msg && !foul) say(s, -1, `${s.msg}.`);
  aimNear(s);
}

function respotEight(s: GameState) {
  s.bs[8] = newBall(8, HX / 2, 0);
  while (s.bs.some(b => b.id !== 8 && b.on && dist(b, s.bs[8]) < 2 * R)) s.bs[8].x += 0.01;
}

/** Start the turn pointing roughly at a ball the shooter may hit, but not lined up for them. */
function aimNear(s: GameState) {
  const c = s.bs[0], good = s.bs.filter(b => b.on && legal(s, b.id)).sort((a, b) => dist(a, c) - dist(b, c))[0];
  if (good) s.aim = Math.atan2(good.z - c.z, good.x - c.x) + (s.shots % 2 ? 0.05 : -0.05);
}

function rackWon(s: GameState, t: 0 | 1, why: string, seat: number, now: number) {
  s.racks[t]++;
  s.msg = why;
  say(s, seat, `${why}${/[!]$/.test(why) ? '' : '.'} ${teamName(s, t)} win the rack.`);
  if (s.racks[t] < s.rules.firstTo) { s.phase = { k: 'rack' }; return; }
  s.endedAt = now;
  s.phase = { k: 'over', reason: why.replace(/[!.]$/, '') };
  s.final = s.players.map((_, i) => ({ seat: i, place: teamOf(i) === t ? 1 : 2, total: s.racks[teamOf(i)] }));
}

export function nextRack(s: GameState) {
  if (s.phase.k !== 'rack') return;
  s.breaker = (1 - s.breaker) as 0 | 1;
  s.msg = '';
  rack(s);
}

/* ---------------------------------------------------------------- what players send */

export const canAct = (s: GameState, seat: number) => (s.phase.k === 'aim' || s.phase.k === 'place') && seatUp(s) === seat;
const within = (v: unknown, lo: number, hi: number) => { const n = Number(v); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : 0; };

export function apply(s: GameState, seat: number, a: Action): Result {
  if (!a || typeof a !== 'object') return fail('That move makes no sense');
  if (a.t === 'ping') {
    if (s.phase.k !== 'aim' && s.phase.k !== 'place') return fail('Wait for the balls to stop');
    if (seat !== partnerOf(seatUp(s))) return fail('Only the shooter\'s partner can point out a ball');
    if (!s.bs[a.id]?.on || !a.id) return fail('That ball is gone');
    s.ping = s.ping === a.id ? null : a.id;
    return OK;
  }
  if (!canAct(s, seat)) return fail('It is not your shot');
  if (a.t === 'cue') {
    if (s.phase.k !== 'place') return fail('You can only move the cue ball after a foul');
    Object.assign(s.bs[0], freeSpot(s.bs, within(a.x, -2, 2), within(a.z, -1, 1)));
    return OK;
  }
  if (a.t === 'call') {
    if (!onEight(s)) return fail('You only call a pocket for the 8');
    if (!pockets[a.i]) return fail('No such pocket');
    s.call = a.i;
    return OK;
  }
  if (a.t === 'shoot') {
    if (!Number.isFinite(a.a) || !(Number(a.p) > 0)) return fail('Pull back first');
    const side = within(a.s?.[0], -1, 1), top = within(a.s?.[1], -1, 1), l = Math.max(1, Math.sqrt(side * side + top * top));
    shoot(s, a.a, speedOf(within(a.p, 0.02, 1), s.brk), side / l, top / l);
    return OK;
  }
  return fail('Unknown move');
}

/** Stats sent with the result. The keys match the launcher's manifest. */
export function seatStats(s: GameState, seat: number): Record<string, number> {
  const t = s.tally[seat];
  return { potted: t.potted, fouls: t.fouls, shots: t.shots, eights: t.eights, bestRun: t.bestRun, cleanMatch: t.fouls === 0 ? 1 : 0, racksWon: s.racks[teamOf(seat)] };
}
