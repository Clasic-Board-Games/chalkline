import type { CupInfo, CupMatch, CupSide } from './net.js';
import { badge } from './faces.js';
import { esc } from './ui.js';

/** The cup match in the address (#cup=<match id>), once. The launcher adds it when a player opens their match. */
let asked: string | null = null;
{
  const m = /(?:^#|&)cup=([A-Za-z0-9_-]{1,64})/.exec(location.hash);
  if (m) { asked = m[1]; history.replaceState(null, '', location.pathname + location.search + location.hash.replace(/(^#|&)cup=[^&]+/, '').replace(/^#?&/, '#').replace(/^#$/, '')); }
}
export const takeCup = () => { const c = asked; asked = null; return c; };

const has = (s: CupSide | null, id: string) => !!s?.players.some(p => p.id === id);
export const thisMatch = (c: CupInfo) => c.matches.find(m => m.id === c.matchId);
/** The next match for anyone in this list who is still in. */
export const nextFor = (c: CupInfo, ids: string[]) => c.matches.find(m => !m.winner && m.id !== c.matchId && ids.some(id => has(m.a, id) || has(m.b, id)));
export const champion = (c: CupInfo): CupSide | null => { const f = c.matches.reduce<CupMatch | null>((l, m) => (!l || m.round > l.round ? m : l), null); return f?.winner ? f[f.winner] : null; };
export const isIn = has;

/** The bracket for the TV. mine: player ids to highlight. */
export function bracketHtml(c: CupInfo, mine: string[]) {
  const side = (m: CupMatch, k: 'a' | 'b') => {
    const s = m[k];
    if (!s) return `<div class="tm none">${m.bye ? 'No opponent' : 'Winner of an earlier match'}</div>`;
    const state = !m.winner ? '' : m.winner === k ? ' won' : ' lost';
    return `<div class="tm${state}${mine.some(id => has(s, id)) ? ' me' : ''}"><strong>${esc(s.name)}</strong><span>${s.players.map(p => badge(p, '1.7em')).join('')}</span><b>${m.winner === k ? '✓' : ''}</b></div>`;
  };
  const cols = c.rounds.map((name, r) => {
    const ms = c.matches.filter(m => m.round === r).sort((x, y) => x.pos - y.pos);
    return `<div class="col"><h3>${esc(name)}</h3>${ms.map(m => `<div class="cell"><div class="mt${!m.winner && m.a && m.b ? ' now' : ''}">${side(m, 'a')}${side(m, 'b')}</div></div>`).join('')}</div>`;
  });
  const most = Math.max(1, ...c.rounds.map((_, r) => c.matches.filter(m => m.round === r).length)), win = champion(c);
  return `<div class="veil cup${most > 4 ? ' big' : ''}"><div class="top"><h2>${esc(c.cup.name)}</h2><p class="sub">${win ? `${esc(win.name)} win the cup` : 'Teams of 2, one rack a match'}</p></div><div class="brk" style="--cols:${c.rounds.length}">${cols.join('')}</div></div>`;
}
