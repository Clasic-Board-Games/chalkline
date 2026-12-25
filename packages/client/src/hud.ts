import { type GameView, type Group } from '@chalkline/rules';
import { bracketHtml } from './cup.js';
import { badge, face, teamName } from './faces.js';
import { ballColor } from './flat.js';
import type { CupInfo, MatchResult, Ratings } from './net.js';
import type { Playback } from './playback.js';
import { rankDelta } from './rank-badge.js';
import { $, esc } from './ui.js';

export const CHEERS = ['Nice shot', 'Wow', 'Ha', 'GG'];
const ball = (id: number, on: boolean) => `<span class="b${id > 8 ? ' st' : ''}${on ? '' : ' off'}" style="--b:${ballColor(id)}"><i>${id}</i></span>`;
const ids = (g: Group) => Array.from({ length: 7 }, (_, i) => i + (g ? 9 : 1));

export interface HudData { cup: CupInfo | null; result: MatchResult | null; ratings: Ratings | null; showCup: boolean; brief: boolean }

/** The score panels, messages and end screens drawn over the 3D table. */
export class Hud {
  private cheers: { seat: number; i: number; until: number }[] = [];
  private toast = '';
  private toastUntil = 0;
  private msgAt = '';
  private html = '';

  constructor(private p: Playback) {}

  cheer(seat: number, i: number) { this.cheers = [...this.cheers, { seat, i, until: performance.now() + 2600 }].slice(-3); }
  clear() { this.cheers = []; this.toast = ''; this.html = ''; $('#hud').innerHTML = ''; }

  render(d: HudData) {
    const T = this.p.T, v = T?.view, now = performance.now();
    if (!T || !v) { if (this.html) this.clear(); return; }
    this.cheers = this.cheers.filter(c => c.until > now);
    const at = `${v.round}/${v.shots}/${v.phase.k}`;
    if (at !== this.msgAt) {
      this.msgAt = at;
      if (v.phase.k !== 'roll') { this.toast = v.phase.k === 'place' ? v.msg.split('.')[0] : v.msg; this.toastUntil = v.phase.k === 'over' ? Infinity : now + 2200; }
    }
    if (this.p.rolling || now > this.toastUntil) this.toast = '';
    const over = v.phase.k === 'over' && d.result && !d.brief;
    const h = over ? (d.showCup && d.cup ? bracketHtml(d.cup, v.players.filter(p => !p.bot).map(p => p.id)) : this.results(v, d)) : this.match(v, d);
    if (h !== this.html) { this.html = h; $('#hud').innerHTML = h; }
    const pw = document.getElementById('pwr'), sp = document.getElementById('spn');
    if (pw) pw.style.height = `${this.p.pull * 100}%`;
    if (sp) { sp.style.left = `${50 + this.p.spin[0] * 34}%`; sp.style.top = `${50 - this.p.spin[1] * 34}%`; }
  }

  private match(v: GameView, d: HudData) {
    const on = new Set(this.p.bs.filter(b => b.on).map(b => b.id)), rolling = this.p.rolling, best = v.rules.firstTo > 1;
    const team = (t: 0 | 1) => {
      const g = v.group[t], what = g === null ? 'Open table' : v.eight[t] ? 'On the 8' : g ? 'Stripes' : 'Solids';
      return `<div class="team ${t ? 'r' : 'l'}"><h2><span>${what}</span>${best ? `<b>${v.racks[t]}</b>` : ''}</h2>${[t, t + 2].map(i => {
        const p = v.players[i], s = this.p.T!.seats[i], away = !p.bot && (s?.autopilot ? 'Computer playing' : s?.connected === false ? 'Reconnecting' : '');
        return `<div class="pl${v.phase.k !== 'over' && i === v.up ? ' on' : ''}">${face(p)}<span>${esc(p.name)}${away ? `<small>${away}</small>` : ''}</span>${badge(p, '1.4em')}</div>`;
      }).join('')}<div class="left">${g === null ? '' : ids(g).map(i => ball(i, on.has(i))).join('') + (v.eight[t] ? ball(8, on.has(8)) : '')}</div></div>`;
    };
    const who = esc(v.players[v.up].name), t = v.team;
    const line = v.phase.k === 'rack' ? 'Next rack coming up' : rolling || v.phase.k === 'over' || v.phase.k === 'roll' ? '' : v.phase.k === 'place' ? `${who} has the ball in hand` : `${who} to shoot`;
    const sub = v.phase.k === 'rack' ? `${v.racks[0]} to ${v.racks[1]}` : v.brk ? 'Break shot' : v.eight[t] && this.p.call !== null ? 'The 8 in the marked pocket' : `${esc(v.players[v.next].name)} is next for the other team`;
    const event = d.cup ? `${esc(d.cup.cup.name)}, ${esc(d.cup.roundName.toLowerCase())}` : v.ladder ? 'Ranked 2v2' : esc(this.p.T!.settings.name);
    return team(0) + team(1)
      + `<div class="say"><small>${event}</small>${line ? `${line}<small>${sub}</small>` : ''}</div>`
      + (line && v.phase.k !== 'rack' ? '<div class="pow"><b><i id="pwr"></i></b><div class="spn"><i id="spn"></i></div></div>' : '')
      + (this.toast ? `<div class="toast">${esc(this.toast)}</div>` : '')
      + `<div class="cheer">${this.cheers.map(c => `<div>${face(v.players[c.seat])}${CHEERS[c.i] ?? ''}</div>`).join('')}</div>`;
  }

  private results(v: GameView, d: HudData) {
    const win = v.final?.find(f => f.place === 1)?.seat ?? 0, a = win % 2, b = 1 - a;
    const row = (i: number) => {
      const p = v.players[i], t = v.tally[i], n = rankDelta(d.ratings?.ratings?.find(r => r.playerId === p.id));
      return `<div class="row">${face(p)}<div><strong>${esc(p.name)}</strong><small>${t.potted} potted, ${t.fouls} foul${t.fouls === 1 ? '' : 's'}</small></div>${badge(p, '3.4em')}<em class="${n === null ? '' : n >= 0 ? 'up' : 'dn'}">${n === null ? '' : `${n >= 0 ? '+' : ''}${n}`}</em></div>`;
    };
    const names = (t: number) => teamName([v.players[t], v.players[t + 2]]);
    return `<div class="veil res"><div class="tab"><p class="sub">${esc(v.msg)}</p><h2>${names(a)} win</h2>${row(a)}${row(a + 2)}<h3>${names(b)}</h3>${row(b)}${row(b + 2)}${v.ladder ? '<p class="sub small">Partners win or lose the same points. Beating a higher team pays more.</p>' : ''}</div></div>`;
  }
}
