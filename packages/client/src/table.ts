import type { Room } from 'colyseus.js';
import { BOT_LEVELS, LADDERS, partnerOf, teamOf } from '@chalkline/rules';
import { AvDock } from './av-dock.js';
import { bracketHtml, champion, isIn, nextFor, thisMatch } from './cup.js';
import { badge, face, teamName } from './faces.js';
import { drawFlat } from './flat.js';
import { Hud } from './hud.js';
import { bridge } from './launcher-bridge.js';
import { turnAlerts } from './launcher-turn.js';
import { ranksOf } from './launcher.js';
import { forget, net, remember, type ChatLine, type CupInfo, type MatchResult, type Ratings, type SeatInfo, type TableInfo } from './net.js';
import { Pad } from './pad.js';
import { Playback } from './playback.js';
import { rankDelta } from './rank-badge.js';
import type { Camera, PoolScene } from './scene/scene.js';
import { sound } from './sound.js';
import { $, ask, closeModal, esc, toast } from './ui.js';
import { voice } from './voice.js';

const CAMERAS: Camera[] = ['cue', 'wide', 'top'];
/** Keep trying to get back to a table for as long as the server holds the seat. */
const RETRY_MS = 5 * 60_000;
/** After the last ball: the winning message, then the results, then (in a cup) the bracket. */
const WIN_MS = 3200, RESULT_MS = 9000;

let room: Room | null = null;
/** The newest word from the server. play.T is what's on screen, which waits for the balls. */
let T: TableInfo | null = null;
let chat: ChatLine[] = [];
let result: MatchResult | null = null;
let ratings: Ratings | null = null;
let cup: CupInfo | null = null;
let voiceTried = '';
let overAt = 0;
let cupAsked = 0;
let watching = false;

const play = new Playback({
  change: () => render(),
  drop: (b, p) => scene?.drop(b, p),
  cut: () => { scene?.clear(); scene?.cut(); },
});
const hud = new Hud(play);
const pad = new Pad($('#pad'), play, { act: a => room?.send('act', a), live: l => room?.send('live', l), cheer: i => room?.send('cheer', { i }) });

export const inTable = () => !!room;

/* ------------------------------------------------------------------ joining */

export async function enter(r: Room, spectate = false) {
  if (room && room !== r) await leave(false);
  T = null; chat = []; result = null; ratings = null; cup = null; voiceTried = ''; overAt = 0;
  play.reset(); hud.clear(); pad.clear();
  adopt(r, spectate);
  location.hash = 'play';
}

function adopt(r: Room, spectate: boolean) {
  room = r; watching = spectate;
  $('#backing').hidden = true;
  remember(r);
  r.onMessage('table', (t: TableInfo) => {
    if (t.matchId !== T?.matchId || t.status === 'waiting') { result = null; ratings = null; overAt = 0; }
    T = t;
    play.take(t);
    render();
  });
  r.onMessage('live', l => play.point(l));
  r.onMessage('cheer', (c: { seat: number; i: number }) => hud.cheer(c.seat, c.i));
  r.onMessage('chat', (l: ChatLine) => { chat.push(l); chat = chat.slice(-200); renderChat(); });
  r.onMessage('chatHistory', (ls: ChatLine[]) => { chat = ls; renderChat(); });
  r.onMessage('error', (m: string) => toast(m));
  r.onMessage('notice', (m: string) => toast(m));
  r.onMessage('result', (x: MatchResult) => { result = x; render(); });
  r.onMessage('ratings', (x: Ratings) => { ratings = x; render(); });
  r.onMessage('cup', (c: CupInfo) => { cup = c; render(); followCup(); });
  r.onMessage('pong', () => {});
  r.onLeave(code => {
    if (room !== r) return;
    if (code === 4001) { drop(); toast('The host removed you from the table.'); return; }
    if (code > 1000) void reconnect(r);
    else drop();
  });
  void stayAwake();
}

/** Phones sleep and Wi-Fi drops: knock until the table lets us back in. */
async function reconnect(r: Room) {
  $('#backing').hidden = false;
  const until = Date.now() + RETRY_MS;
  let gone = 0;
  while (room === r && Date.now() < until) {
    try {
      const back = await net.rejoin(r.reconnectionToken, r.roomId, watching);
      if (room !== r) return void back.leave(true); // they left while we were knocking
      return adopt(back, watching);
    } catch (e: any) {
      const m = String(e?.message ?? '');
      if (/removed you/.test(m) || (/not found/i.test(m) && ++gone >= 3)) break;
    }
    await new Promise(ok => setTimeout(ok, 2000));
  }
  if (room !== r) return;
  drop();
  toast('Lost the connection to the table.');
}

/** Forget the table on this screen. */
function drop() {
  room = null; T = null;
  forget(); bridge.setTable(null); turnAlerts.report(null);
  $('#backing').hidden = true;
  play.reset(); hud.clear(); pad.clear();
  void voice.leave();
  dock?.render();
  render();
}

export async function leave(goLobby = true) {
  const r = room;
  drop();
  closeModal();
  if (r) await r.leave(true).catch(() => {});
  if (goLobby) location.hash = 'lobby';
}

export async function tryResume() {
  const r = await net.resume();
  if (r) await enter(r, bridge.isTv);
  return !!r;
}

let awake: { released: boolean } | null = null;
/** Keep the screen on at a table, so a phone doesn't lock while its owner waits. */
async function stayAwake() {
  if (!room || document.visibilityState !== 'visible' || (awake && !awake.released)) return;
  try { awake = await (navigator as any).wakeLock.request('screen'); } catch { awake = null; /* not on this browser */ }
}

/* ------------------------------------------------------------------ voice */

const voiceSeat = () => (T && !T.spectator && T.you !== null && T.status === 'playing' ? `table:${T.roomId}` : null);
let dock: AvDock | null = null;

async function syncVoice() {
  const key = voiceSeat();
  if (!key) { if (voice.key.startsWith('table:') && T?.status !== 'over') await voice.leave(); dock?.render(); return; }
  // One attempt per table, so a server without voice isn't asked on every shot. A phone in the room with the TV
  // stays out until its owner taps MIC or CAM.
  if (voice.key !== key && voiceTried !== key) { voiceTried = key; if (!bridge.quiet) await dock?.connect(false); }
  dock?.render();
}

/* ------------------------------------------------------------------ the 3D screen */

let scene: PoolScene | null = null;
let sceneState: 'none' | 'loading' | 'ready' | 'flat' = 'none';

/** 3D is only fetched by screens that show it: a phone used as a remote never loads it. */
async function needScene() {
  if (sceneState !== 'none') return;
  sceneState = 'loading';
  try {
    const { createScene } = await import('./scene/scene.js');
    scene = createScene($('#screen'));
    wireScene(scene.canvas);
    sceneState = 'ready';
  } catch (e) {
    console.warn('No 3D on this screen, showing the table from above instead', e);
    sceneState = 'flat';
  }
  $('#flat').hidden = sceneState !== 'flat';
}

/** On a computer, dragging across the 3D table turns the shot. */
function wireScene(cv: HTMLElement) {
  let x: number | null = null;
  cv.addEventListener('pointerdown', e => { x = e.clientX; cv.setPointerCapture(e.pointerId); });
  cv.addEventListener('pointermove', e => { if (x === null) return; pad.setAim(play.aim + (e.clientX - x) * 0.0016); x = e.clientX; });
  for (const n of ['pointerup', 'pointercancel']) cv.addEventListener(n, () => { x = null; });
}

/** tv: the shared screen. watch: a spectator. remote: an upright phone, controls only. wide: table and controls side by side. */
const layout = () => (bridge.isTv ? 'tv' : !T || T.spectator ? 'watch' : innerHeight > innerWidth && innerWidth < 820 ? 'remote' : 'wide');

let last = 0;
function frame(at: number) {
  requestAnimationFrame(frame);
  const ms = Math.min(5000, at - last);
  last = at;
  if (!room || !play.T?.view) return;
  play.tick(ms);
  const v = play.T.view, kind = layout();
  if (kind !== 'remote') {
    const still = !play.rolling && (v.phase.k === 'aim' || v.phase.k === 'place'), bot = v.players[v.up].bot || play.T.seats[v.up]?.autopilot;
    // Computer players get the whole-table camera, people the view behind the cue.
    const view: Camera = v.phase.k === 'over' || v.phase.k === 'rack' || play.struck || (bot && play.view === 0) ? (play.view === 2 ? 'top' : 'wide') : CAMERAS[play.view] ?? 'cue';
    const aiming = still || (play.rolling && !play.struck);
    if (scene) scene.draw({ bs: play.bs, aim: play.aim, pull: play.pull, showCue: aiming, guide: still ? v.rules.guide : 'off', view, ping: v.ping, call: play.call, sdt: play.sdt }, Math.min(0.25, ms / 1000));
    else if (sceneState === 'flat') drawFlat($<HTMLCanvasElement>('#flat'), { bs: play.bs, aiming: still, aim: play.aim, guide: v.rules.guide, can: v.can, ping: v.ping, call: play.call, placing: false });
    const since = overAt ? performance.now() - overAt : 0;
    hud.render({ cup, result, ratings, brief: since < WIN_MS, showCup: kind === 'tv' && since > WIN_MS + RESULT_MS });
  }
  if (kind !== 'tv' && kind !== 'watch' && T?.you !== null && T?.you !== undefined && v.phase.k !== 'over') pad.render(T.you);
  if (cup && overAt && performance.now() - cupAsked > 6000) { cupAsked = performance.now(); room.send('cup'); }
}

/** The TV moves on by itself when this table's players start their next cup match. */
function followCup() {
  if (!bridge.isTv || !cup?.rooms || !overAt || !T || performance.now() - overAt < WIN_MS + RESULT_MS + 4000) return;
  const next = nextFor(cup, T.seats.flatMap(s => (s && !s.bot ? [s.id] : []))), id = next && cup.rooms[next.id];
  if (id && id !== T.roomId) void net.joinTable(id, true).then(r => enter(r, true)).catch(() => { /* tried again on the next word from the cup */ });
}

/* ------------------------------------------------------------------ render */

function put(sel: string, html: string) { const el = $(sel); if (el.dataset.html !== html) { el.innerHTML = html; el.dataset.html = html; } }

function render() {
  const g = $('#game'), shown = play.T, kind = layout();
  g.className = `is-${kind}`;
  $('#empty').hidden = !!room;
  $('#waiting').hidden = !T || T.status !== 'waiting';
  $('#talkBtn').hidden = !room;
  if (!room || !T) return;
  if (kind !== 'remote' && T.status !== 'waiting') void needScene();
  if (T.status === 'waiting') renderWaiting();
  reportTable();
  void syncVoice();
  const v = shown?.view;
  if (v?.phase.k === 'over' && !overAt && T.status === 'over') overAt = performance.now();
  if (v && T.you !== null) {
    const up = !play.rolling && (v.phase.k === 'aim' || v.phase.k === 'place');
    turnAlerts.report(up ? { key: `${T.matchId}/${v.round}/${v.shots}`, isMe: v.up === T.you, name: v.players[v.up].name } : null);
    if (v.phase.k === 'over') renderEnd();
  } else turnAlerts.report(null);
}

function renderChat() {
  const f = $('#gchat');
  f.innerHTML = chat.map(m => m.sys ? `<div class="sys">${esc(m.text)}</div>` : voice.blocked.has(m.id) ? '<div class="sys">Message from a blocked player hidden.</div>' : `<div><b>${esc(m.name)}${m.spectator ? ' (watching)' : ''}</b> ${esc(m.text)}</div>`).join('');
  f.scrollTop = f.scrollHeight;
}

/** Tell the launcher which table you sit at, so friends you invite land here and the TV can pick it up. */
function reportTable() {
  const t = T;
  if (!t || t.spectator || t.you === null) { bridge.setTable(null); return; }
  const people = t.seats.filter(s => s && !s.bot).length;
  bridge.setTable({ id: t.roomId, name: t.settings.name, ...(t.ladder ? { ladder: t.ladder } : {}), status: t.status, host: !!t.seats[t.you]?.host, openSeats: t.cup ? 0 : t.settings.players - people });
}

/* ------------------------------------------------------------------ waiting room */

function renderWaiting() {
  const t = T!, host = t.you !== null && !!t.seats[t.you]?.host;
  const seat = (i: number) => {
    const s = t.seats[i], due = t.expected?.[i];
    if (!s) {
      const inner = due ? `<strong>${esc(due.name)}</strong><small>Not here yet. A computer plays until they arrive.</small>` : `<strong>${t.cup ? 'Computer partner' : 'Empty seat'}</strong><small>${t.cup ? 'Plays for the odd one out' : 'A computer plays here at the start'}</small>`;
      return `<div class="wseat open"><span class="av none"></span><div>${inner}</div>${!t.cup && t.you !== null ? `<button data-sit="${i}">Sit here</button>` : ''}</div>`;
    }
    const act = s.bot ? (host ? `<button data-rm="${i}">Remove</button>` : t.you !== null ? `<button data-sit="${i}">Sit here</button>` : '') : host && !s.host && !t.cup ? `<button data-kick="${esc(s.id)}">Remove</button>` : '';
    return `<div class="wseat">${face(s)}<div><strong>${esc(s.name)}${i === t.you ? ' (you)' : ''}</strong><small>${s.bot ? `${s.level} computer` : s.host ? 'Host' : 'Ready'}</small></div>${badge(s, '38px')}${act}</div>`;
  };
  const m = cup && thisMatch(cup), side = (k: 0 | 1) => `<div class="side${k ? ' r' : ''}"><h3>${m ? esc((k ? m.b : m.a)?.name ?? '') : `Team ${k + 1}`}</h3>${seat(k)}${seat(k + 2)}</div>`;
  put('#wTitle', cup ? `${esc(cup.cup.name)}<small>${esc(cup.roundName)}</small>` : `${esc(t.settings.name)}<small>${t.ladder ? `Ranked ${LADDERS[t.ladder].label}` : 'Casual game'}</small>`);
  put('#wTeams', `${side(0)}<b>vs</b>${side(1)}`);
  put('#wInvited', bridge.invitedHtml(t.roomId, t.seats.flatMap(s => (s ? [s.id] : []))));
  $('#wRules').innerHTML = t.summary.map(x => `<li>${esc(x)}</li>`).join('');
  const people = t.seats.filter(s => s && !s.bot).length;
  put('#wHost', host ? `<button class="pri" data-a="start">Start the match</button>${t.cup || people < 2 ? '' : '<button data-a="even">Make the teams even</button><button data-a="swap">Switch partners</button>'}` : '');
  put('#wInvite', t.spectator || t.cup ? '' : bridge.inviteButtonHtml('Invite friends'));
  $('#wNote').textContent = host ? (t.cup ? 'You can start once someone from each team is here.' : 'Computers fill any empty seats.') : t.spectator ? 'You will watch once the host starts.' : 'Waiting for the host to start.';
}

/** Seat order for the closest teams by rank. Computer players count by how strong they are. */
async function evenTeams(seats: (SeatInfo | null)[]) {
  const people = seats.flatMap(s => (s && !s.bot ? [s.id] : [])), ranks = await ranksOf(people);
  const strength = (s: SeatInfo | null) => (s && !s.bot ? ranks[s.id] ?? 0 : 200 + 500 * Math.max(0, s ? BOT_LEVELS.indexOf(s.level as (typeof BOT_LEVELS)[number]) : 1));
  const p = seats.map(s => ({ id: s?.id ?? null, r: strength(s) }));
  const gap = (o: typeof p) => Math.abs(o[0].r + o[2].r - o[1].r - o[3].r);
  return [[p[0], p[1], p[2], p[3]], [p[0], p[2], p[1], p[3]], [p[0], p[1], p[3], p[2]]].sort((a, b) => gap(a) - gap(b))[0].map(x => x.id);
}

/* ------------------------------------------------------------------ after the match */

function renderEnd() {
  const t = T!, v = play.T!.view!, me = t.you!, won = v.final?.find(f => f.seat === me)?.place === 1, p = v.players[me], pal = v.players[partnerOf(me)];
  const n = rankDelta(ratings?.ratings?.find(r => r.playerId === p.id)), host = !!t.seats[me]?.host;
  let more = '', act = '';
  if (cup) {
    const next = nextFor(cup, [p.id]), win = champion(cup), mine = thisMatch(cup);
    if (win && isIn(win, p.id)) more = '<h3>Your team won the cup</h3>';
    else if (next) {
      const foe = isIn(next.a, p.id) ? next.b : next.a;
      more = `<h3>${esc(cup.rounds[next.round] ?? 'Next match')}</h3><p>${foe ? `You play ${esc(foe.name)}.` : 'Waiting for the other match to finish.'}</p>`;
      if (foe) act = `<button class="pri" data-next="${esc(next.id)}">Play your next match</button>`;
    } else if (mine?.winner && !won) more = `<h3>Out in the ${esc(cup.roundName.toLowerCase())}</h3><p>You keep the rank points you won on the way.</p>`;
    else more = '<p>Updating the bracket.</p>';
    act += '<button data-a="bracket">See the bracket</button>';
  } else act = host ? '<button class="pri" data-a="again">Play again</button>' : '<p class="hint">The host can start another game.</p>';
  put('#pad', `<div class="pd wait end"><div class="who">${face(p)}<div><strong>${won ? 'You won' : 'You lost'}</strong><span>with ${esc(pal.name)}</span></div></div>
    <div class="mid">${badge(p, '140px')}<h3>${esc(v.msg)}</h3>${n === null ? '' : `<p class="delta ${n >= 0 ? 'up' : 'dn'}">${n >= 0 ? '+' : ''}${n} points</p>`}<p>${v.tally[me].potted} potted, ${v.tally[me].fouls} foul${v.tally[me].fouls === 1 ? '' : 's'}. ${teamName([v.players[teamOf(me)], v.players[teamOf(me) + 2]])}</p>${more}</div>${act}<button data-a="leave">Leave the table</button></div>`);
}

/* ------------------------------------------------------------------ input */

async function askLeave() {
  if (T?.status === 'playing' && !T.spectator && (await ask('Leave the game?', '<p>An Easy computer finishes the game for you. In a ranked game this counts as your result.</p><div class="row"><button class="pri" data-v="go">Leave</button><button data-v="x">Stay</button></div>')) !== 'go') return;
  void leave();
}

export function initTable() {
  dock = new AvDock({
    game: 'chalkline', strip: true, foldOnPhone: true, toast,
    seat: voiceSeat,
    join: async () => { const k = voiceSeat(); if (k) await voice.join(k, { mic: false, cam: true }); },
    corner: 'tr', landCorner: 'bl', // On a phone, clear of the launcher's own buttons.
    offset: { x: 8, y: 5, px: 4, py: 64, lx: 52, ly: 0 },
  });
  bridge.onChange(render);
  voice.onChange(() => dock?.render());
  $('#game').addEventListener('click', async e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-a],[data-sit],[data-rm],[data-kick],[data-next]');
    if (!b || !room || !T) return;
    const d = b.dataset;
    if (d.sit) room.send('sit', { seat: +d.sit });
    else if (d.rm) room.send('removeSeat', { seat: +d.rm });
    else if (d.kick) { room.send('kick', { playerId: d.kick }); bridge.kicked(d.kick); }
    else if (d.next) void net.joinCup(d.next).then(r => enter(r)).catch(err => toast(err.message ?? 'Could not open that match'));
    else if (d.a === 'start') room.send('start');
    else if (d.a === 'even') room.send('arrange', { ids: await evenTeams(T.seats) });
    // Keep the host in place and move everyone else round one seat: three goes shows every pairing.
    else if (d.a === 'swap') { const i = T.seats.map(s => s?.id ?? null); room.send('arrange', { ids: [i[0], i[2], i[3], i[1]] }); }
    else if (d.a === 'again') room.send('rematch');
    else if (d.a === 'bracket' && cup) void ask(esc(cup.cup.name), `<div class="inbox">${bracketHtml(cup, T.you === null ? [] : [T.seats[T.you]?.id ?? ''])}</div><div class="row"><button data-v="x">Close</button></div>`);
    else if (d.a === 'leave') void askLeave();
    else if (d.a === 'talk') document.body.classList.toggle('talk');
    else if (d.a === 'sound') { sound.toggle(); showSound(); }
  });
  const showSound = () => { $('#soundBtn').textContent = sound.on ? 'Sound on' : 'Sound off'; };
  showSound();
  $('#gsay').addEventListener('submit', e => { e.preventDefault(); const i = $<HTMLInputElement>('#gmsg'); if (i.value.trim()) room?.send('chat', { text: i.value }); i.value = ''; });
  addEventListener('keydown', e => { if (!/INPUT|SELECT|TEXTAREA/.test((e.target as HTMLElement).tagName) && pad.onKey(e.key)) e.preventDefault(); });
  addEventListener('resize', render);
  document.addEventListener('visibilitychange', () => void stayAwake());
  requestAnimationFrame(frame);
  render();
}
