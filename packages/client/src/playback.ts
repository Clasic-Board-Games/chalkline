import { PH, STROKE_MS, aimedPocket, layShot, tempo, type Ball, type GameView, type Pocket, type Shot } from '@chalkline/rules';
import type { Live, TableInfo } from './net.js';
import { sound } from './sound.js';

/** The balls as [id, x, z], put back on a table where bs[id] is ball id. */
export const layBalls = (balls: [number, number, number][]): Ball[] => {
  const bs = Array.from({ length: 16 }, (_, id) => ({ ...PH.newBall(id, 0, 0), on: false }));
  for (const [id, x, z] of balls) bs[id] = PH.newBall(id, x, z);
  return bs;
};
const turnTo = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

/**
 * What this screen shows right now. The server sends each shot as "the cue ball leaves like this"; the screen plays it
 * with the same physics, and only then moves on to what the server said happened next. So the score never gives a
 * shot away before the balls have dropped.
 */
export class Playback {
  /** The table as shown. Behind the server while a shot plays. */
  T: TableInfo | null = null;
  bs: Ball[] = layBalls([]);
  aim = 0;
  pull = 0;
  spin: [number, number] = [0, 0];
  view = 0;
  /** Game time that passed in the last step, in seconds. */
  sdt = 0;
  /** This screen's own player is aiming, so messages about aiming are ignored. */
  mine = false;
  private aimTo = 0;
  private pullTo = 0;
  private next: TableInfo | null = null;
  private shot: { s: Shot; at: number; left: number; from: number } | null = null;
  private seen = -1;
  private match = '';

  constructor(private on: { change(): void; drop(b: Ball, p: Pocket): void; cut(): void }) {}

  reset() { this.T = this.next = this.shot = null; this.seen = -1; this.match = ''; this.bs = layBalls([]); }
  get rolling() { return !!this.shot; }
  /** Rolling, and the cue has already hit. */
  get struck() { return !!this.shot && this.shot.at >= STROKE_MS; }

  take(t: TableInfo) {
    const v = t.view, fresh = t.matchId !== this.match || !this.T?.view || !v;
    if (fresh) { this.shot = this.next = null; this.match = t.matchId; this.seen = v ? (v.phase.k === 'roll' ? v.shots - 1 : v.shots) : -1; this.show(t); this.on.cut(); }
    if (this.shot) { this.next = t; return; }
    if (v && v.phase.k === 'roll' && v.shot && v.shots > this.seen) {
      this.seen = v.shots;
      if (!fresh) this.show(t);
      this.shot = { s: v.shot, at: 0, left: 0, from: Math.max(this.pull, 0.12) };
      this.aim = this.aimTo = v.shot.aim;
      this.bs[0].x = v.shot.from[0][1]; this.bs[0].z = v.shot.from[0][2];
      return;
    }
    if (!fresh) this.show(t);
  }

  private show(t: TableInfo) {
    const was = this.T?.view, v = t.view;
    this.T = t;
    if (v) {
      const turn = !was || was.shots !== v.shots || was.round !== v.round || was.phase.k !== v.phase.k;
      this.seen = Math.max(this.seen, v.phase.k === 'roll' ? this.seen : v.shots);
      // A player dragging the cue ball is ahead of the server: leave it where their finger is.
      const keep = this.mine && !turn ? { ...this.bs[0] } : null;
      this.bs = layBalls(v.balls);
      if (keep && v.phase.k === 'place') this.bs[0] = keep;
      if (turn) { this.aim = this.aimTo = v.aim; this.pull = this.pullTo = 0; this.spin = [0, 0]; this.view = 0; this.mine = false; }
      if (t.live && t.live.n === v.shots && !this.mine) this.point(t.live);
    }
    this.on.change();
  }

  /** Someone is lining up a shot on another screen. */
  point(l: Live) {
    const v = this.T?.view;
    if (!v || this.shot || this.mine || l.n !== v.shots) return;
    this.aimTo = l.a; this.pullTo = l.p; this.spin = l.s; this.view = l.view;
    [this.bs[0].x, this.bs[0].z] = l.cue;
  }
  /** This screen's player is aiming. */
  setAim(a: number) { this.mine = true; this.aim = this.aimTo = a; }
  setPull(p: number) { this.mine = true; this.pull = this.pullTo = p; }

  /** The pocket ringed for the 8: the one that was called, or the one this line is heading for. */
  get call(): number | null {
    const v = this.T?.view;
    if (!v) return null;
    if (this.shot) return this.shot.s.call;
    return v.eight[v.team] && (v.phase.k === 'aim' || v.phase.k === 'place') ? v.call ?? aimedPocket(this.bs, this.aim) : null;
  }

  tick(ms: number) {
    this.sdt = 0;
    const sh = this.shot;
    if (!sh) {
      const k = 1 - Math.exp(-ms / 90);
      this.aim += turnTo(this.aim, this.aimTo) * k;
      this.pull += (this.pullTo - this.pull) * k;
      return;
    }
    if (sh.at < STROKE_MS) {
      sh.at += ms;
      // Back a little, then through the ball.
      this.pull = sh.from * Math.max(0, 1 - (sh.at / STROKE_MS) ** 2);
      if (sh.at < STROKE_MS) return;
      this.pull = this.pullTo = 0;
      this.bs = layShot(sh.s);
      sound.play(sh.s.speed / 8 + 0.15, 1300, 0.06);
      return;
    }
    // A screen that was asleep, or slow, skips ahead once the result is in.
    if (this.next && ms > 1000) return this.done();
    const ev = PH.newEvents();
    ev.hit = v => sound.play(v / 3.2, 2600, 0.05);
    ev.cushion = v => sound.play(v / 6, 240, 0.1);
    ev.drop = (b, p) => { this.on.drop(b, p); sound.play(0.7, 170, 0.25); };
    sh.left += ms;
    let moving = true;
    while (moving) {
      const cost = (PH.STEP * 1000) / tempo(this.bs, sh.s.was8);
      if (sh.left < cost) break;
      sh.left -= cost;
      this.sdt += PH.STEP;
      moving = PH.step(this.bs, PH.STEP, ev);
    }
    // Hold the last picture until the server says what it counted for.
    if (!moving && this.next) this.done();
  }

  private done() {
    const t = this.next!;
    this.shot = this.next = null;
    this.take(t);
  }
}
/** The people seated on a team, in shooting order. */
export const pair = (v: GameView, t: number) => [v.players[t], v.players[t + 2]];
