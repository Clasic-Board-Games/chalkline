import { Room, matchMaker, updateLobby, type Client, type AuthContext } from '@colyseus/core';
import {
  BOT_LEVELS, OFFICIAL, PRESETS, REST_MS, SEATS, STROKE_MS, apply, botShot, canAct, createGame, freeSpot, ladderFor, nextRack, rulesSummary, sanitizeTable, seatUp, settle, shoot, viewFor,
  type Action, type BotLevel, type BotShot, type GameState, type TableSettings,
} from '@chalkline/rules';
import { randomUUID } from 'node:crypto';
import { verifyPlayerToken, type Player } from '../auth.js';
import { config } from '../config.js';
import { cupInfo, type CupInfo } from '../cups.js';
import { outbox, type DeliveryReply } from '../outbox.js';
import { seatRegistry } from '../registry.js';
import { buildResult } from '../results.js';

const BOT_NAMES = ['Marisol', 'Teo', 'Aiko', 'Ruth', 'Dev', 'Lars', 'Noor', 'Quinn', 'Bea', 'Sam', 'Iris', 'Otto'];
const MAX_SPECTATORS = 30;
const CHEERS = 4;
/** The bracket is asked for again at most this often. */
const CUP_REFRESH_MS = 4000;
// A dropped player's seat waits 5 minutes before a bot covers it (Cade, 2026-12-17; Game-Launcher docs/COUCH.md).
const RECONNECT_SECONDS = 300;

interface Seat {
  id: string;
  name: string;
  bot: boolean;
  level: BotLevel;
  sessionId: string | null;
  connected: boolean;
  /** A bot is playing for this person (they left or were kicked). */
  autopilot: boolean;
  left: boolean;
  /** A cup player who hasn't turned up yet: a bot covers them until they do. */
  absent?: boolean;
}

/** Where the shooter is pointing right now. Sent many times a second and never stored in the game. */
export interface Live { n: number; a: number; p: number; s: [number, number]; view: number; cue: [number, number] }

interface ChatLine { at: number; id: string; name: string; text: string; spectator?: boolean; sys?: boolean }

export interface TableMeta {
  name: string;
  ladder: string | null;
  ranked: boolean;
  status: 'waiting' | 'playing' | 'over';
  players: number;
  seated: { name: string; bot: boolean }[];
  host: string;
  summary: string[];
  round: number;
  quick: boolean;
  /** The cup match played here. */
  cup: string | null;
}

export interface CreateOptions { settings?: Partial<TableSettings>; quickLadder?: string; botLevel?: BotLevel | 'mix'; cup?: string }

export class TableRoom extends Room {
  settings!: TableSettings;
  /** Four places: 0 and 2 against 1 and 3. */
  seats: (Seat | null)[] = Array(SEATS).fill(null);
  hostId = '';
  status: TableMeta['status'] = 'waiting';
  game: GameState | null = null;
  matchId = '';
  chat: ChatLine[] = [];
  spectators = new Map<string, Player>();
  kicked = new Set<string>();
  private lastMeta = '';
  botLevel: BotLevel | 'mix' = 1;
  quick = false;
  cup: CupInfo | null = null;
  private live: Live | null = null;
  private plan: BotShot | null = null;
  private cupAt = 0;
  private turnTimer: { clear(): void } | null = null;
  private lastChat = new Map<string, number>();
  private onDelivered = (r: DeliveryReply) => { if (r.matchId !== this.matchId) return; this.broadcast('ratings', r); void this.refreshCup(true); };

  async onCreate(options: CreateOptions) {
    if (options.cup) this.cup = await cupInfo(String(options.cup));
    const q = options.quickLadder && options.quickLadder in PRESETS ? (options.quickLadder as keyof typeof PRESETS) : null;
    this.settings = this.cup ? { ...OFFICIAL, name: this.cup.cup.name, players: SEATS, ranked: true }
      : q ? { ...PRESETS[q].rules, name: `${PRESETS[q].label} quick match`, players: SEATS, ranked: true }
        : sanitizeTable(options.settings ?? {});
    this.quick = !!q;
    if (this.settings.ranked && !ladderFor(this.settings)) this.settings.ranked = false;
    this.botLevel = options.botLevel === 'mix' ? 'mix' : ([0, 1, 2, 3].includes(Number(options.botLevel)) ? (Number(options.botLevel) as BotLevel) : 1);
    this.maxClients = SEATS + MAX_SPECTATORS;
    this.autoDispose = true;
    outbox.on('delivered', this.onDelivered);

    this.onMessage('start', client => this.hostOnly(client, () => this.start()));
    this.onMessage('addBot', (client, m: { level?: number; seat?: number }) => this.hostOnly(client, () => this.addBot(m?.level, m?.seat)));
    this.onMessage('removeSeat', (client, m: { seat: number }) => this.hostOnly(client, () => this.removeSeat(m?.seat)));
    this.onMessage('kick', (client, m: { playerId: string }) => this.hostOnly(client, () => this.kick(m?.playerId)));
    this.onMessage('rematch', client => this.hostOnly(client, () => this.rematch()));
    this.onMessage('sit', (client, m: { seat: number }) => this.sit(client, m?.seat));
    this.onMessage('arrange', (client, m: { ids: (string | null)[] }) => this.hostOnly(client, () => this.arrange(m?.ids)));
    this.onMessage('live', (client, m: Partial<Live>) => this.aiming(client, m));
    this.onMessage('cheer', (client, m: { i: number }) => this.cheer(client, m?.i));
    this.onMessage('cup', () => void this.refreshCup());
    this.onMessage('act', (client, a: Action) => this.act(client, a));
    this.onMessage('chat', (client, m: { text: string }) => this.say(client, m?.text));
    this.onMessage('report', (client, m: { playerId: string; reason?: string }) => this.report(client, m));
    this.onMessage('ping', client => client.send('pong', Date.now()));

    void this.publishMeta();
  }

  async onAuth(_client: Client, _options: any, context: AuthContext): Promise<Player> {
    const player = await verifyPlayerToken(context.token);
    if (this.kicked.has(player.id)) throw new Error('The host removed you from this table');
    return player;
  }

  onJoin(client: Client, options: { spectate?: boolean }, player: Player) {
    const existing = this.people().find(s => s.id === player.id);
    // Watching on a second screen (a laptop, say) must not take the seat from the phone that is playing.
    const watching = !!options?.spectate && !!existing?.connected;
    if (existing && !watching && (!existing.left || this.status !== 'over')) {
      // Same person rejoining (new tab, or after a drop): take the seat back from autopilot.
      existing.sessionId = client.sessionId;
      existing.connected = true;
      existing.autopilot = existing.left = existing.absent = false;
      this.plan = null;
      this.system(`${existing.name} is back at the table.`);
    } else {
      const at = options?.spectate || this.status !== 'waiting' ? -1 : this.placeFor(player);
      if (at < 0) {
        if (!options?.spectate && this.status === 'waiting' && !this.cup) throw new Error('This table is full');
        if (this.spectators.size >= MAX_SPECTATORS) throw new Error('Too many spectators');
        this.spectators.set(client.sessionId, player);
      } else {
        this.seats[at] = { id: player.id, name: this.uniqueName(player.name), bot: false, level: 0, sessionId: client.sessionId, connected: true, autopilot: false, left: false };
        if (!this.hostId) this.hostId = player.id;
        this.system(`${player.name} sat down.`);
      }
    }
    client.send('chatHistory', this.chat.slice(-100));
    if (this.cup) client.send('cup', this.cup);
    this.changed();
  }

  async onLeave(client: Client, consented: boolean) {
    if (this.spectators.delete(client.sessionId)) return this.changed();
    const seat = this.people().find(s => s.sessionId === client.sessionId);
    if (!seat) return;
    seat.connected = false;
    if (this.status === 'waiting') {
      this.seats[this.seats.indexOf(seat)] = null;
      this.system(`${seat.name} left.`);
      if (seat.id === this.hostId) this.hostId = this.people()[0]?.id ?? '';
      return this.changed();
    }
    if (this.status === 'playing' && !consented) {
      this.system(`${seat.name} lost connection. Saving the seat for ${RECONNECT_SECONDS / 60} minutes.`);
      this.changed();
      try {
        const back = await this.allowReconnection(client, RECONNECT_SECONDS);
        seat.sessionId = back.sessionId;
        seat.connected = true;
        this.system(`${seat.name} reconnected.`);
        return this.changed();
      } catch { /* timed out */ }
    }
    if (this.status === 'playing') {
      seat.autopilot = true;
      seat.left = true;
      this.system(`${seat.name} left. An Easy bot finishes the game for them.`);
    }
    if (seat.id === this.hostId) this.hostId = this.people().find(s => s.connected)?.id ?? this.hostId;
    this.changed();
  }

  onDispose() {
    outbox.off('delivered', this.onDelivered);
    seatRegistry.remove(this.roomId);
    this.turnTimer?.clear();
  }

  /** The people at the table, without bots. */
  private people() { return this.seats.filter((s): s is Seat => !!s && !s.bot); }

  /** The seat a new player gets: their own in a cup, otherwise the first that is empty or held by a bot. -1 when there is none. */
  private placeFor(player: Player): number {
    if (!this.cup) {
      const empty = this.seats.indexOf(null);
      return empty >= 0 ? empty : this.seats.findIndex(s => s?.bot);
    }
    return this.cupSeats().findIndex(p => p?.id === player.id);
  }

  /** Who the cup puts in each seat: one side in 0 and 2, the other in 1 and 3. */
  private cupSeats() {
    const m = this.cup!.matches.find(x => x.id === this.cup!.matchId);
    return [m?.a?.players[0], m?.b?.players[0], m?.a?.players[1], m?.b?.players[1]];
  }

  /* ---------------------------------------------------------------- host actions */

  private hostOnly(client: Client, fn: () => void) {
    const seat = this.people().find(s => s.sessionId === client.sessionId);
    if (!seat || seat.id !== this.hostId) return client.send('error', 'Only the host can do that');
    fn();
  }

  private uniqueName(name: string) {
    let n = name, k = 2;
    while (this.seats.some(s => s?.name === n)) n = `${name} ${k++}`;
    return n;
  }

  private nextBotLevel(): BotLevel {
    if (this.botLevel !== 'mix') return this.botLevel;
    return ([3, 2, 1, 0] as BotLevel[])[this.seats.filter(s => s?.bot).length % 4];
  }

  private addBot(level?: number, seat?: number) {
    const at = seat !== undefined && this.seats[seat] === null ? seat : this.seats.indexOf(null);
    if (this.status !== 'waiting' || this.cup || at < 0) return;
    this.seats[at] = this.newBot(level);
    this.changed();
  }

  private newBot(level?: number): Seat {
    const lv = ([0, 1, 2, 3].includes(Number(level)) ? Number(level) : this.nextBotLevel()) as BotLevel;
    const used = new Set(this.seats.map(s => s?.name));
    const base = BOT_NAMES.find(n => !used.has(n)) ?? 'Bot';
    return { id: `bot-${randomUUID().slice(0, 8)}`, name: this.uniqueName(base), bot: true, level: lv, sessionId: null, connected: true, autopilot: false, left: false };
  }

  private removeSeat(i: number) {
    if (this.status !== 'waiting' || !this.seats[i]?.bot) return;
    this.seats[i] = null;
    this.changed();
  }

  /** Move to an empty seat, or trade places with a bot. */
  private sit(client: Client, to: number) {
    const from = this.seatOf(client);
    if (this.status !== 'waiting' || this.cup || from < 0 || !(to in this.seats)) return;
    const there = this.seats[to];
    if (there && !there.bot) return client.send('error', 'Someone is sitting there');
    this.seats[to] = this.seats[from];
    this.seats[from] = there;
    this.changed();
  }

  /** The host reorders the seats: the same people and bots, in new places. */
  private arrange(ids: unknown) {
    if (this.status !== 'waiting' || this.cup || !Array.isArray(ids) || ids.length !== SEATS) return;
    const now = this.seats.map(s => s?.id ?? null);
    if ([...ids].map(String).sort().join() !== now.map(String).sort().join()) return;
    const by = new Map(this.seats.map(s => [s?.id ?? null, s]));
    this.seats = ids.map(id => by.get(id ?? null) ?? null);
    this.changed();
  }

  private kick(playerId: string) {
    const seat = this.people().find(s => s.id === playerId);
    if (!seat || seat.id === this.hostId) return;
    this.kicked.add(playerId);
    const client = this.clients.find(c => c.sessionId === seat.sessionId);
    if (this.status === 'waiting') this.seats[this.seats.indexOf(seat)] = null;
    else { seat.autopilot = true; seat.left = true; seat.sessionId = null; seat.connected = false; }
    this.system(`The host removed ${seat.name}${this.status === 'playing' ? '. An Easy bot takes over their seat' : ''}.`);
    client?.leave(4001, 'The host removed you from this table');
    this.changed();
  }

  private start() {
    if (this.status !== 'waiting') return;
    if (this.cup) {
      const drawn = this.cupSeats();
      if (![0, 1].every(t => this.people().some(p => this.seats.indexOf(p) % 2 === t))) return this.broadcast('notice', 'Wait for someone from the other team');
      drawn.forEach((p, i) => { if (p) this.seats[i] ??= { id: p.id, name: this.uniqueName(p.name), bot: false, level: 0, sessionId: null, connected: false, autopilot: true, left: false, absent: true }; });
    }
    for (let i = 0; i < SEATS; i++) this.seats[i] ??= this.newBot();
    const ladder = this.settings.ranked ? ladderFor(this.settings) : null;
    this.matchId = randomUUID();
    this.game = createGame({
      rules: this.settings, ladder,
      players: this.sat().map(s => ({ id: s.id, name: s.name, bot: s.bot, level: s.level })),
    });
    this.live = this.plan = null;
    this.status = 'playing';
    seatRegistry.set(this.roomId, this.people().map(s => s.id));
    this.system(`Game on. ${rulesSummary(this.settings).slice(0, 2).join(' ')}`);
    this.changed();
  }

  private rematch() {
    if (this.status !== 'over' || this.cup) return;
    this.seats = this.seats.map(s => (s && (s.bot || (s.connected && !s.left)) ? { ...s, autopilot: false } : null));
    this.game = null;
    this.status = 'waiting';
    this.system('The host set up a rematch.');
    this.changed();
  }

  /* ---------------------------------------------------------------- play */

  /** Every seat, once the game has started and none are empty. */
  private sat() { return this.seats as Seat[]; }
  private seatOf(client: Client) { return this.seats.findIndex(s => s?.sessionId === client.sessionId); }

  private act(client: Client, a: Action) {
    if (!this.game || this.status !== 'playing') return client.send('error', 'The game has not started');
    const seat = this.seatOf(client);
    if (seat < 0) return client.send('error', 'Spectators cannot move');
    // apply() checks whose shot it is.
    const r = apply(this.game, seat, a);
    if (!r.ok) return client.send('error', r.error);
    this.changed();
  }

  /** The shooter is lining up: pass it on to every other screen, without a full update. */
  private aiming(client: Client, m: Partial<Live>) {
    const g = this.game, seat = this.seatOf(client);
    if (!g || seat < 0 || !canAct(g, seat) || !Number.isFinite(m?.a)) return;
    if (g.phase.k === 'place' && Array.isArray(m.cue)) apply(g, seat, { t: 'cue', x: m.cue[0], z: m.cue[1] });
    const unit = (v: unknown) => Math.max(-1, Math.min(1, Number(v) || 0));
    g.aim = Number(m.a);
    this.point({ a: g.aim, p: Math.max(0, unit(m.p)), s: [unit(m.s?.[0]), unit(m.s?.[1])], view: [0, 1, 2].includes(Number(m.view)) ? Number(m.view) : 0 }, client);
  }

  private point(l: Omit<Live, 'n' | 'cue'>, except?: Client) {
    const g = this.game!;
    this.live = { ...l, n: g.shots, cue: [g.bs[0].x, g.bs[0].z] };
    this.broadcast('live', this.live, except ? { except } : undefined);
  }

  private cheer(client: Client, i: unknown) {
    const seat = this.seatOf(client), now = Date.now();
    if (seat < 0 || !Number.isInteger(i) || Number(i) < 0 || Number(i) >= CHEERS || now - (this.lastChat.get(`c${client.sessionId}`) ?? 0) < 900) return;
    this.lastChat.set(`c${client.sessionId}`, now);
    this.broadcast('cheer', { seat, i });
  }

  /** A bot walks up, shows where it is aiming, then shoots. */
  private botTurn() {
    const g = this.game;
    if (!g || this.status !== 'playing') return;
    const i = seatUp(g), seat = this.sat()[i];
    if (!canAct(g, i) || !(seat.bot || seat.autopilot)) return;
    if (!this.plan) {
      const p = this.plan = botShot(g, seat.bot ? seat.level : 0);
      if (p.from) Object.assign(g.bs[0], freeSpot(g.bs, p.from.x, p.from.z));
      if (p.call !== null) g.call = p.call;
      g.aim = p.aim;
      this.point({ a: p.aim, p: 0, s: [p.side, p.top], view: 0 });
      this.turnTimer = this.clock.setTimeout(() => this.botTurn(), config.botDelayMs);
      return this.pushViews();
    }
    const { aim, speed, side, top } = this.plan;
    shoot(g, aim, speed, side, top);
    this.changed();
  }

  /** Called after every change: time the shot that is rolling, wake a bot, finish the game, push views. */
  private changed() {
    this.turnTimer?.clear();
    this.turnTimer = null;
    this.plan = null;
    const g = this.game;
    const after = (ms: number, fn: () => void) => { this.turnTimer = this.clock.setTimeout(fn, ms); };
    if (g && this.status === 'playing') {
      if (g.phase.k === 'over') this.finish();
      // The shot is already worked out. Wait for every screen to play it before anyone learns how it ended.
      else if (g.phase.k === 'roll') after((STROKE_MS + g.shot!.ms + REST_MS) * config.pace, () => { settle(g); this.live = null; this.changed(); });
      else if (g.phase.k === 'rack') after(5000 * config.pace, () => { nextRack(g); this.changed(); });
      // No turn timers: a person takes as long as they like. Bots and autopilot seats move on their own.
      else if (this.sat()[seatUp(g)].bot || this.sat()[seatUp(g)].autopilot) after(config.botDelayMs * (0.6 + Math.random() * 0.6), () => this.botTurn());
    }
    this.pushViews();
    void this.publishMeta();
  }

  private finish() {
    this.status = 'over';
    const result = buildResult({ matchId: this.matchId, game: config.gameId, tableName: this.settings.name, state: this.game!, seats: this.sat(), cupMatch: this.cup?.matchId ?? null });
    void outbox.enqueue(result).catch(err => console.error('[outbox] enqueue failed', err));
    this.broadcast('result', result);
    seatRegistry.remove(this.roomId);
  }

  /** Ask the launcher for the bracket again, and find the tables where its other matches are being played. */
  private async refreshCup(now = false) {
    if (!this.cup || (!now && Date.now() - this.cupAt < CUP_REFRESH_MS)) return;
    this.cupAt = Date.now();
    try {
      this.cup = await cupInfo(this.cup.matchId);
      const open = await matchMaker.query({ name: 'cup' }), ids = new Set(this.cup.matches.map(m => m.id));
      const rooms = Object.fromEntries(open.filter(r => ids.has((r.metadata as TableMeta | undefined)?.cup ?? '')).map(r => [(r.metadata as TableMeta).cup, r.roomId]));
      this.broadcast('cup', { ...this.cup, rooms });
    } catch (err) { console.warn('[cup] refresh failed:', (err as Error).message); }
  }

  private tableInfo() {
    return {
      roomId: this.roomId, matchId: this.matchId, status: this.status, hostId: this.hostId, settings: this.settings,
      ladder: this.settings.ranked ? ladderFor(this.settings) : null, summary: rulesSummary(this.settings), cup: this.cup?.matchId ?? null, live: this.live,
      botLevel: this.botLevel, spectators: this.spectators.size,
      seats: this.seats.map(s => s && ({ id: s.id, name: s.name, bot: s.bot, level: s.bot ? BOT_LEVELS[s.level] : null, connected: s.connected, autopilot: s.autopilot, host: s.id === this.hostId })),
      /** Cup players whose seat is waiting for them. */
      expected: this.cup ? this.cupSeats().map(p => p ?? null) : null,
    };
  }

  private pushViews() {
    const info = this.tableInfo();
    for (const c of this.clients) {
      const seat = this.seatOf(c);
      c.send('table', { ...info, you: seat >= 0 ? seat : null, spectator: seat < 0, view: this.game ? viewFor(this.game, seat >= 0 ? seat : null) : null });
    }
  }

  private async publishMeta() {
    const meta: TableMeta = {
      name: this.settings.name, ladder: this.settings.ranked ? ladderFor(this.settings) : null, ranked: this.settings.ranked, status: this.status,
      players: this.settings.players, seated: this.seats.filter(s => !!s).map(s => ({ name: s.name, bot: s.bot })),
      host: this.people().find(s => s.id === this.hostId)?.name ?? '', summary: rulesSummary(this.settings), round: this.game?.round ?? 0,
      quick: this.quick, cup: this.cup?.matchId ?? null,
    };
    const key = JSON.stringify(meta);
    if (key === this.lastMeta) return;
    this.lastMeta = key;
    await this.setMetadata(meta);
    updateLobby(this); // setMetadata alone does not refresh the lobby list
  }

  /* ---------------------------------------------------------------- chat and safety */

  private system(text: string) {
    const line: ChatLine = { at: Date.now(), id: '', name: '', text, sys: true };
    this.chat.push(line);
    if (this.chat.length > 300) this.chat.shift();
    this.broadcast('chat', line);
  }

  private say(client: Client, raw: unknown) {
    const text = String(raw ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 300);
    if (!text) return;
    const now = Date.now();
    if (now - (this.lastChat.get(client.sessionId) ?? 0) < 700) return client.send('error', 'Slow down a little');
    this.lastChat.set(client.sessionId, now);
    const seat = this.people().find(s => s.sessionId === client.sessionId);
    const spec = this.spectators.get(client.sessionId);
    const who = seat ? { id: seat.id, name: seat.name } : spec ? { id: spec.id, name: spec.name } : null;
    if (!who) return;
    const line: ChatLine = { at: now, id: who.id, name: who.name, text, spectator: !seat || undefined };
    this.chat.push(line);
    if (this.chat.length > 300) this.chat.shift();
    this.broadcast('chat', line);
  }

  private report(client: Client, m: { playerId: string; reason?: string }) {
    const from = this.people().find(s => s.sessionId === client.sessionId) ?? this.spectators.get(client.sessionId);
    if (!from || !m?.playerId) return;
    const entry = { at: new Date().toISOString(), room: this.roomId, matchId: this.matchId, from: from.id, about: m.playerId, reason: String(m.reason ?? '').slice(0, 500), recentChat: this.chat.filter(c => c.id === m.playerId).slice(-20) };
    console.warn('[report]', JSON.stringify(entry));
    void reportToLauncher(entry);
    client.send('notice', 'Thanks. The report was sent to the family admins.');
  }
}

async function reportToLauncher(entry: object) {
  const { apiUrl, resultSecret } = config.launcher;
  const fs = await import('node:fs/promises');
  await fs.mkdir(config.dataDir, { recursive: true });
  await fs.appendFile(`${config.dataDir}/reports.jsonl`, JSON.stringify(entry) + '\n');
  if (!apiUrl || !resultSecret) return;
  const { signBody } = await import('../outbox.js');
  const body = JSON.stringify(entry);
  await fetch(`${apiUrl.replace(/\/$/, '')}/v1/reports`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-game-id': config.gameId, 'x-game-signature': signBody(body, resultSecret) }, body }).catch(() => {});
}
