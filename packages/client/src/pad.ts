import { GROUP_NAMES, PH, freeSpot, partnerOf, teamOf, type Action, type GameView } from '@chalkline/rules';
import { badge, face } from './faces.js';
import { drawFlat, flatPoint } from './flat.js';
import { CHEERS } from './hud.js';
import type { Live } from './net.js';
import type { Playback } from './playback.js';
import { esc } from './ui.js';

const VIEWS = ['Behind cue', 'Whole table', 'From above'];
/** Pull this many pixels for full power. */
const FULL_PULL = 135;
/** At most this many aim messages a second. */
const LIVE_MS = 66;

/** Track one finger or the mouse from press to release. */
function drag(el: HTMLElement, down: (e: PointerEvent) => void, move: (e: PointerEvent) => void, up?: (ok: boolean) => void) {
  let id: number | null = null;
  el.addEventListener('pointerdown', e => { if (id !== null) return; id = e.pointerId; try { el.setPointerCapture(id); } catch { /* already gone */ } down(e); e.preventDefault(); });
  el.addEventListener('pointermove', e => { if (e.pointerId === id) move(e); });
  for (const n of ['pointerup', 'pointercancel'] as const) el.addEventListener(n, e => { if (e.pointerId === id) { id = null; up?.(n === 'pointerup'); } });
}

/** The remote: aim, spin and shoot on your turn; point out a ball or cheer while you wait. */
export class Pad {
  private key = '';
  private turn = '';
  private roll = 0;
  private sentAt = 0;
  private timer = 0;
  private seat = 0;

  constructor(private root: HTMLElement, private p: Playback, private send: { act(a: Action): void; live(l: Omit<Live, 'n'>): void; cheer(i: number): void }) {}

  private get v(): GameView | null { return this.p.T?.view ?? null; }
  /** My shot, with the balls at rest. */
  get mine() { const v = this.v; return !!v && !this.p.rolling && (v.phase.k === 'aim' || v.phase.k === 'place') && v.up === this.seat && this.p.T?.you === this.seat; }
  private $<T extends HTMLElement = HTMLElement>(q: string) { return this.root.querySelector<T>(q); }

  clear() { this.key = this.turn = ''; this.root.innerHTML = ''; }

  /* ---------------------------------------------------------------- aiming */

  setAim(a: number) {
    if (!this.mine) return;
    this.p.setAim(Math.atan2(Math.sin(a), Math.cos(a)));
    this.share();
  }
  private setPull(n: number) { if (this.mine) { this.p.setPull(Math.max(0, Math.min(1, n))); this.share(); } }
  private nudge(d: number, by: number) { this.roll += d * 6; this.setAim(this.p.aim + d * by); }
  private shoot() {
    const p = this.p.pull;
    if (!this.mine || p <= 0.05) return this.setPull(0);
    clearTimeout(this.timer); this.timer = 0;
    const c = this.p.bs[0];
    if (this.v!.phase.k === 'place') this.send.act({ t: 'cue', x: c.x, z: c.z });
    this.send.act({ t: 'shoot', a: this.p.aim, p, s: this.p.spin });
  }
  /** Tell the TV and the other phones, a few times a second at most, always ending on the newest. */
  private share() {
    if (this.timer) return;
    this.timer = window.setTimeout(() => {
      this.timer = 0; this.sentAt = performance.now();
      if (!this.mine) return;
      const c = this.p.bs[0];
      this.send.live({ a: this.p.aim, p: this.p.pull, s: this.p.spin, view: this.p.view, cue: [c.x, c.z] });
    }, Math.max(0, LIVE_MS - (performance.now() - this.sentAt)));
  }
  /** Arrow keys aim and pull, Enter shoots. */
  onKey(k: string) {
    if (!this.mine) return false;
    if (k === 'ArrowLeft' || k === 'ArrowRight') this.nudge(k === 'ArrowLeft' ? -1 : 1, 0.004);
    else if (k === 'ArrowDown' || k === 'ArrowUp') this.setPull(this.p.pull + (k === 'ArrowDown' ? 0.05 : -0.05));
    else if (k === 'Enter' && this.p.pull > 0.05) this.shoot();
    else return false;
    return true;
  }

  /* ---------------------------------------------------------------- the controls */

  private build(on: boolean) {
    const me = this.v!.players[this.seat];
    this.root.innerHTML = `<div class="pd ${on ? 'mine' : 'wait'}"><div class="who">${face(me)}<div><strong>${esc(me.name)}</strong><span id="ln"></span></div>${badge(me, '34px')}</div>
      <canvas tabindex="0" aria-label="The table from above"></canvas><p class="hint" id="hint" aria-live="polite"></p>${on ? `
      <div class="dial"><button id="dl" aria-label="Aim a little left">◀</button><div id="dial"></div><button id="dr" aria-label="Aim a little right">▶</button></div>
      <div class="ctl"><div class="sp" id="sp"><i></i><b></b><label>Spin</label></div><div class="pw" id="pw"><u></u><s></s><i></i><em></em><label>Pull down, let go</label></div></div>
      <div class="vw" id="vw">${VIEWS.map((t, i) => `<button data-i="${i}">${t}</button>`).join('')}</div>`
      : `<div class="mid" id="mid"></div><div class="chr" id="chr">${CHEERS.map((c, i) => `<button data-i="${i}">${c}</button>`).join('')}</div>`}</div>`;
    this.wireTable(this.$<HTMLCanvasElement>('canvas')!, on);
    const pick = (id: string, fn: (i: number) => void) => this.$(id)!.addEventListener('click', e => { const i = (e.target as HTMLElement).dataset.i; if (i) fn(+i); });
    if (!on) return pick('#chr', i => this.send.cheer(i));
    let x0 = 0;
    drag(this.$('#dial')!, e => { x0 = e.clientX; }, e => {
      const d = e.clientX - x0;
      x0 = e.clientX; this.roll += d;
      this.setAim(this.p.aim + d * 0.0011 * (1 + Math.min(5, Math.abs(d) / 6))); // slow for fine aim, faster with a flick
    });
    this.$('#dl')!.addEventListener('click', () => this.nudge(-1, 0.0022));
    this.$('#dr')!.addEventListener('click', () => this.nudge(1, 0.0022));
    const spin = (e: PointerEvent) => {
      const r = this.$('#sp i')!.getBoundingClientRect(), x = (e.clientX - r.left - r.width / 2) / (r.width * 0.36), y = -(e.clientY - r.top - r.height / 2) / (r.height * 0.36), l = Math.hypot(x, y);
      this.p.mine = true;
      this.p.spin = l < 0.16 ? [0, 0] : l > 1 ? [x / l, y / l] : [x, y];
      this.share();
    };
    drag(this.$('#sp')!, spin, spin);
    let y0 = 0;
    drag(this.$('#pw')!, e => { y0 = e.clientY; }, e => this.setPull((e.clientY - y0) / FULL_PULL), ok => (ok ? this.shoot() : this.setPull(0)));
    pick('#vw', i => { this.p.mine = true; this.p.view = i; this.share(); });
  }

  private wireTable(cv: HTMLCanvasElement, on: boolean) {
    let how: 'aim' | 'cue' | null = null;
    const near = (a: { x: number; z: number }, x: number, z: number) => Math.hypot(a.x - x, a.z - z);
    const point = (e: PointerEvent, down: boolean) => {
      const [x, z] = flatPoint(cv, e), v = this.v!, c = this.p.bs[0];
      if (!on) {
        const b = this.p.bs.filter(q => q.on && q.id).sort((a, q) => near(a, x, z) - near(q, x, z))[0];
        if (down && b && near(b, x, z) < 0.12 && v.up === partnerOf(this.seat)) this.send.act({ t: 'ping', id: b.id });
        return;
      }
      if (!this.mine) return;
      if (down) {
        const p = v.eight[teamOf(this.seat)] && PH.pockets.find(q => near(q, x, z) < 0.12);
        how = v.phase.k === 'place' && near(c, x, z) < 0.14 ? 'cue' : p ? null : 'aim';
        if (p && !how) this.send.act({ t: 'call', i: p.i });
      }
      if (how === 'cue') { this.p.mine = true; Object.assign(c, freeSpot(this.p.bs, x, z)); this.share(); }
      if (how === 'aim' && near(c, x, z) > 0.03) this.setAim(Math.atan2(z - c.z, x - c.x));
    };
    drag(cv, e => point(e, true), e => point(e, false), () => { how = null; });
  }

  /* ---------------------------------------------------------------- every frame */

  render(seat: number) {
    const v = this.v;
    if (!v) return;
    this.seat = seat;
    const on = this.mine, key = `${on}/${seat}/${v.players[seat].name}/${this.p.T!.matchId}`;
    if (key !== this.key) { this.key = key; this.build(on); }
    const turn = `${v.round}/${v.shots}`;
    if (turn !== this.turn) { this.turn = turn; this.roll = 0; }

    const team = teamOf(seat), g = v.group[team], what = v.eight[team] ? 'the 8 ball' : g === null ? 'an open table' : GROUP_NAMES[g];
    const text = (q: string, t: string) => { const e = this.$(q); if (e && e.textContent !== t) e.textContent = t; };
    const partner = v.players[partnerOf(seat)], rolling = this.p.rolling;
    text('#ln', on ? `Your shot, on ${what}` : `You are on ${what}`);
    if (on) {
      text('#hint', v.eight[team] ? 'Tap a pocket to call it for the 8' : v.phase.k === 'place' ? 'Ball in hand: drag the white ball, then aim' : 'Tap the table to aim, roll the dial to fine-tune');
      this.$('#dial')!.style.setProperty('--o', `${this.roll}px`);
      this.$('#pw')!.style.setProperty('--p', String(this.p.pull));
      text('#pw em', this.p.pull > 0.01 ? `${Math.round(this.p.pull * 100)}%` : '');
      const [sx, sy] = this.p.spin;
      this.$('#sp b')!.style.translate = `${sx * 37}px ${-sy * 37}px`;
      text('#sp label', [sy > 0.15 ? 'Follow' : sy < -0.15 ? 'Draw' : '', sx > 0.15 ? 'Right' : sx < -0.15 ? 'Left' : ''].filter(Boolean).join(', ') || 'Spin');
      this.root.querySelectorAll<HTMLElement>('#vw button').forEach((b, i) => b.classList.toggle('on', i === this.p.view));
    } else {
      text('#hint', rolling || v.phase.k === 'roll' ? 'Balls are rolling' : v.phase.k === 'rack' ? 'Next rack coming up' : v.up === partnerOf(seat) ? `Tap a ball to point it out to ${partner.name}` : 'Watch the other team');
      const mid = this.$('#mid')!, mk = `${v.up}/${v.next}/${v.msg}`;
      if (mid.dataset.k !== mk) {
        mid.dataset.k = mk;
        const mineNext = v.next % 2 === team, n = v.players[v.next];
        mid.innerHTML = `<h3>${v.up === seat ? 'Nice and easy' : `${esc(v.players[v.up].name)} is shooting`}</h3>${v.msg ? `<p>${esc(v.msg)}</p>` : ''}<div class="li">${face(n)}<div><strong>${esc(n.name)}</strong><small>${v.next === seat ? 'You shoot next for your team' : mineNext ? 'Shoots next for your team' : 'Next for the other team'}</small></div>${badge(n, '34px')}</div>`;
      }
    }
    const cv = this.$<HTMLCanvasElement>('canvas')!;
    drawFlat(cv, { bs: this.p.bs, aiming: on, aim: this.p.aim, guide: v.rules.guide, can: v.can, ping: v.ping, call: this.p.call, placing: on && v.phase.k === 'place' });
  }
}
