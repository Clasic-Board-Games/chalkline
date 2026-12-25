import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client, type Room } from 'colyseus.js';
import { createServer } from 'node:http';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { config } from '../src/config.js';
import { PRIVATE_KEYS, QUICK, QUICK_PLAYERS } from './game.js';

let port = 0;
let shutdown: () => Promise<void>;
let launcherHits: any[] = [];

/** One cup match: Ana and Cy against Ben, whose partner is a computer. */
const CUP = {
  cup: { id: 'c1', name: 'Friday Cup', status: 'live' }, matchId: 'm1', roundName: 'Final', rounds: ['Final'],
  matches: [{ id: 'm1', round: 0, pos: 0, a: { name: 'Ana & Cy', players: [{ id: 'dev-ana', name: 'Ana' }, { id: 'dev-cy', name: 'Cy' }] }, b: { name: 'Ben', players: [{ id: 'dev-ben', name: 'Ben' }] }, winner: null, score: '' }],
};

beforeAll(async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-'));
  // A fake launcher that records results.
  const fake = createServer((req, res) => {
    let body = '';
    req.on('data', c => (body += c));
    req.on('end', () => {
      const data = JSON.parse(body || '{}');
      launcherHits.push({ url: req.url, headers: req.headers, body: data });
      if (req.url === '/v1/cup-match') {
        res.writeHead(data.matchId === 'm1' ? 200 : 404, { 'content-type': 'application/json' });
        return res.end(JSON.stringify(data.matchId === 'm1' ? CUP : { error: 'No such cup match' }));
      }
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ratings: [] }));
    });
  });
  await new Promise<void>(r => fake.listen(0, r));
  Object.assign(config, { devAuth: true, dataDir: dir, botDelayMs: 0, pace: 0 });
  Object.assign(config.launcher, { apiUrl: `http://127.0.0.1:${(fake.address() as any).port}`, resultSecret: 'test-secret' });
  const { Outbox } = await import('../src/outbox.js');
  const ob = await import('../src/outbox.js');
  // rebind the shared outbox to the test settings
  Object.assign((ob.outbox as any).opts, { dataDir: dir, apiUrl: config.launcher.apiUrl, secret: 'test-secret' });
  (ob.outbox as any).dir = path.join(dir, 'outbox');
  await ob.outbox.start(200);
  void Outbox;
  const { createApp } = await import('../src/app.js');
  const { gameServer } = createApp();
  port = 30000 + Math.floor(Math.random() * 20000);
  await gameServer.listen(port);
  shutdown = async () => { ob.outbox.stop(); await gameServer.gracefullyShutdown(false); fake.close(); };
});

afterAll(async () => { await shutdown?.(); });

function client(name: string) {
  const c = new Client(`ws://127.0.0.1:${port}`);
  c.auth.token = `dev:${name}`;
  return c;
}

describe('table room', () => {
  it('rejects players without a token', async () => {
    const c = new Client(`ws://127.0.0.1:${port}`);
    await expect(c.create('table', {})).rejects.toBeTruthy();
  });

  it('plays a full ranked quick game with two people, hides private info from a spectator, and reports the result', async () => {
    const a = await client('Ana').create('table', { quickLadder: QUICK, settings: { players: QUICK_PLAYERS }, botLevel: 'mix' });
    const b = await client('Ben').joinById(a.roomId);
    const spec = await client('Cy').joinById(a.roomId, { spectate: true });
    const errors: string[] = [];
    [a, b].forEach(r => r.onMessage('error', (e: string) => errors.push(e)));
    let specView: any = null;
    spec.onMessage('table', (t: any) => (specView = t));
    for (const r of [a, b, spec]) { r.onMessage('chat', () => {}); r.onMessage('chatHistory', () => {}); r.onMessage('ratings', () => {}); }
    const done = new Promise<any>(res => spec.onMessage('result', res));
    a.onMessage('result', () => {}); b.onMessage('result', () => {});
    let lastA: any = null;
    a.onMessage('table', (t: any) => (lastA = t));
    b.onMessage('table', () => {});
    await new Promise(r => setTimeout(r, 200));
    expect(lastA.hostId).toBe('dev-ana');
    b.send('start'); // not host: ignored
    await new Promise(r => setTimeout(r, 100));
    expect(errors).toContain('Only the host can do that');
    a.send('start');
    await new Promise(r => setTimeout(r, 300));
    expect(specView.status).toBe('playing');
    expect(specView.spectator).toBe(true);
    expect(specView.view.you).toBeNull();
    for (const k of PRIVATE_KEYS) expect(JSON.stringify(specView.view)).not.toContain(`"${k}"`);
    // Both people leave: an Easy bot finishes for each of them, and the result still goes out.
    await Promise.all([a.leave(), b.leave()]);
    const result = await done;
    expect(result.ranked).toBe(true);
    expect(result.ladder).toBe(QUICK);
    expect(result.seats).toHaveLength(QUICK_PLAYERS);
    expect(result.seats.every((s: any) => typeof s.finalCash === 'number' && typeof s.stats.won === 'number')).toBe(true);
    const ben = result.seats.find((s: any) => s.playerId === 'dev-ben');
    expect(ben.leftEarly).toBe(true);
    for (let i = 0; i < 50 && !launcherHits.length; i++) await new Promise(r => setTimeout(r, 100));
    const hit = launcherHits.find(h => h.url === '/v1/matches');
    expect(hit.body.matchId).toBe(result.matchId);
    expect(hit.headers['idempotency-key']).toBe(result.matchId);
    expect(hit.headers['x-game-signature']).toMatch(/^t=\d+,v1=[0-9a-f]{64}$/);
    expect(hit.body.seats.map((x: any) => x.team)).toEqual([0, 1, 0, 1]);
    await spec.leave();
  }, 60000);

  /** Join a table and keep the newest state and messages. */
  async function sit(name: string, join: (c: Client) => Promise<Room>) {
    const room = await join(client(name)), got = { room, table: null as any, live: [] as any[], cheers: [] as any[], errors: [] as string[], cup: null as any, result: null as any };
    room.onMessage('table', t => (got.table = t)); room.onMessage('live', l => got.live.push(l)); room.onMessage('cheer', c => got.cheers.push(c));
    room.onMessage('error', e => got.errors.push(e)); room.onMessage('cup', c => (got.cup = c)); room.onMessage('result', r => (got.result = r));
    for (const k of ['chat', 'chatHistory', 'ratings', 'notice']) room.onMessage(k, () => {});
    return got;
  }
  const until = async (ok: () => unknown) => { for (let i = 0; i < 200 && !ok(); i++) await new Promise(r => setTimeout(r, 25)); expect(ok()).toBeTruthy(); };

  it('seats partners across from each other, and lets people move and the host reorder', async () => {
    const a = await sit('Ana', c => c.create('table', { settings: { name: 'Seats' } })), b = await sit('Ben', c => c.joinById(a.room.roomId));
    const names = () => a.table.seats.map((s: any) => s?.name ?? null);
    await until(() => a.table?.seats[1]);
    expect(names()).toEqual(['Ana', 'Ben', null, null]);
    b.room.send('sit', { seat: 2 });
    await until(() => a.table.seats[2]);
    expect(names()).toEqual(['Ana', null, 'Ben', null]);
    b.room.send('sit', { seat: 0 });
    await until(() => b.errors.length);
    a.room.send('arrange', { ids: ['dev-ana', 'dev-ben', null, null] });
    await until(() => a.table.seats[1]?.name === 'Ben');
    a.room.send('arrange', { ids: ['dev-ana', 'dev-ana', null, null] }); // not the same people: ignored
    b.room.send('arrange', { ids: ['dev-ben', 'dev-ana', null, null] }); // not the host
    await until(() => b.errors.length > 1);
    expect(names()).toEqual(['Ana', 'Ben', null, null]);
    await Promise.all([a.room.leave(), b.room.leave()]);
  });

  it('lets a player watch on a second screen without losing the seat on their phone', async () => {
    const a = await sit('Ana', c => c.create('table', { settings: { name: 'Two screens' } })), big = await sit('Ana', c => c.joinById(a.room.roomId, { spectate: true }));
    await until(() => big.table && a.table);
    expect([a.table.you, a.table.spectator, big.table.you, big.table.spectator]).toEqual([0, false, null, true]);
    await big.room.leave();
    await until(() => a.table.spectators === 0);
    expect(a.table.seats[0].connected).toBe(true);
    await a.room.leave();
  });

  it('passes the shooter\'s aim to the other screens, and nobody else can move the cue', async () => {
    const a = await sit('Ana', c => c.create('table', { settings: { name: 'Aim' } }));
    const all = [a, await sit('Ben', c => c.joinById(a.room.roomId)), await sit('Cy', c => c.joinById(a.room.roomId)), await sit('Dee', c => c.joinById(a.room.roomId))];
    const tv = await sit('TV', c => c.joinById(a.room.roomId, { spectate: true }));
    await until(() => tv.table?.seats.every(Boolean));
    a.room.send('start');
    await until(() => tv.table.view);
    const up = tv.table.view.up, other = all[(up + 1) % 4];
    other.room.send('live', { a: 3, p: 1, s: [0, 0], view: 0 });
    other.room.send('act', { t: 'shoot', a: 0, p: 1 });
    await until(() => other.errors.length);
    all[up].room.send('live', { a: 0.25, p: 0.5, s: [9, 'x'], view: 7 });
    await until(() => tv.live.length);
    expect(tv.live).toEqual([{ n: 0, a: 0.25, p: 0.5, s: [1, 0], view: 0, cue: [-0.635, 0] }]);
    expect(all[up].live).toEqual([]);
    other.room.send('cheer', { i: 2 }); other.room.send('cheer', { i: 99 });
    await until(() => tv.cheers.length);
    expect(tv.cheers).toEqual([{ seat: (up + 1) % 4, i: 2 }]);
    all[up].room.send('act', { t: 'shoot', a: 0.01, p: 1 });
    await until(() => tv.table.view.shots === 1 && tv.table.view.phase.k !== 'roll');
    expect(tv.table.view.shot.from).toHaveLength(16);
    await Promise.all([...all, tv].map(x => x.room.leave()));
  }, 20000);

  it('a cup match seats the drawn teams, covers whoever is missing, and reports the match id', async () => {
    await expect(client('Ana').joinOrCreate('cup', { cup: 'nope' })).rejects.toBeTruthy();
    const join = (c: Client) => c.joinOrCreate('cup', { cup: 'm1' });
    const a = await sit('Ana', join), z = await sit('Zed', join);
    a.room.send('start');
    await new Promise(r => setTimeout(r, 150));
    expect(a.table.status).toBe('waiting'); // nobody from the other team yet
    const b = await sit('Ben', join);
    expect(b.room.roomId).toBe(a.room.roomId);
    await until(() => a.table.seats[1]);
    expect(z.table.spectator).toBe(true);
    expect(a.table.expected.map((p: any) => p?.name ?? null)).toEqual(['Ana', 'Ben', 'Cy', null]);
    a.room.send('start');
    await until(() => a.table.status === 'playing');
    expect(a.table.seats.map((s: any) => [s.name, s.bot, s.autopilot]).slice(0, 3)).toEqual([['Ana', false, false], ['Ben', false, false], ['Cy', false, true]]);
    await Promise.all([a.room.leave(), b.room.leave()]);
    await until(() => z.result);
    expect(z.result.cupMatch).toBe('m1');
    expect(z.result.seats[2]).toMatchObject({ playerId: null, bot: true, displayName: 'Cy' });
    await until(() => z.cup?.rooms);
    await z.room.leave();
  }, 30000);

  it('voice tokens are refused to non-seated players', async () => {
    const res = await fetch(`http://127.0.0.1:${port}/api/voice-token`, { method: 'POST', headers: { authorization: 'Bearer dev:Zed', 'content-type': 'application/json' }, body: JSON.stringify({ room: 'table:nope' }) });
    expect([403, 503]).toContain(res.status);
  });
});
