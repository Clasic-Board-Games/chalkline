import { describe, expect, it } from 'vitest';
import {
  OFFICIAL, PH, apply, botShot, createGame, freeSpot, groupOf, isFree, isOfficial, ladderFor, layShot, legal, nextRack, onEight, rng, sanitizeTable, seatStats, seatUp, settle, shoot, tempo, viewFor,
  type BotLevel, type GameState, type Rules,
} from '../src/index.js';
import { game } from './helpers.js';

/** Clear the table and put down only these balls. */
function lay(s: GameState, spots: Record<number, [number, number]>, group: GameState['group'] = [0, 1]) {
  s.bs = Array.from({ length: 16 }, (_, id) => ({ ...PH.newBall(id, spots[id]?.[0] ?? 0, spots[id]?.[1] ?? 0), on: id in spots }));
  s.brk = false; s.group = group; s.phase = { k: 'aim' };
  return s;
}
const toward = (s: GameState, id: number) => Math.atan2(s.bs[id].z - s.bs[0].z, s.bs[id].x - s.bs[0].x);
describe('physics', () => {
  it('gives the same result every time, to the last digit', () => {
    const s = game();
    shoot(s, 0.011, 8, 0.2, 0.3);
    const again = layShot(JSON.parse(JSON.stringify(s.shot)));
    while (PH.step(again, PH.STEP));
    expect(again.map(b => [b.on, b.x, b.z])).toEqual(s.pending!.bs.map(b => [b.on, b.x, b.z]));
  });
  it('only uses arithmetic every browser rounds the same way while balls roll', () => {
    const src = PH.step.toString() + PH.run.toString() + tempo.toString();
    expect(src).not.toMatch(/Math\.(sin|cos|tan|atan2|hypot|pow|exp)/);
  });
  it('spreads the rack and keeps every ball on the table or in a pocket', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const s = game({}, seed);
      shoot(s, 0.012, 9, 0, 0);
      const { bs, ev } = s.pending!;
      for (const b of bs) if (b.on) { expect(Math.abs(b.x)).toBeLessThan(PH.HX + 0.03); expect(Math.abs(b.z)).toBeLessThan(PH.HZ + 0.05); }
      expect(bs.filter(b => !b.on).length).toBe(ev.potted.length);
      expect(s.shot!.ms).toBeGreaterThan(1500);
    }
  });
  it('pots a straight shot, and draw brings the cue ball back', () => {
    const at = (top: number) => { const s = lay(game(), { 0: [0.5, 0.25], 3: [0.88, 0.44], 8: [-1, 0] }); shoot(s, Math.atan2(PH.pockets[3].mz - 0.25, PH.pockets[3].mx - 0.5), 2.2, 0, top); return s.pending!; };
    // Line the object ball up with the corner first.
    const s = lay(game(), { 0: [0.9, 0.27], 3: [1.07, 0.44], 8: [-1, 0] });
    shoot(s, toward(s, 3), 2, 0, 0);
    expect(s.pending!.ev.potted).toContainEqual([3, 3]);
    expect(at(-0.9).bs[0].x).toBeLessThan(at(0.9).bs[0].x);
  });
});

describe('turns and fouls', () => {
  const straightIn = (rules: Partial<Rules> = {}) => {
    const s = lay(game(rules), { 0: [0.9, 0.27], 3: [1.07, 0.44], 4: [-0.5, 0.2], 8: [-1, 0], 9: [-0.6, -0.3] });
    shoot(s, toward(s, 3), 1.6, 0, -0.3); settle(s);
    return s;
  };
  it('partners alternate even after a pot', () => { const s = straightIn(); expect(s.team).toBe(0); expect(seatUp(s)).toBe(2); expect(s.tally[0].potted).toBe(1); });
  it('shoot until you miss keeps the same player', () => { expect(seatUp(straightIn({ order: 'miss' }))).toBe(0); });
  it('a miss passes to the other team, and the partner is next for yours', () => {
    const s = lay(game(), { 0: [0, 0], 3: [0.4, 0], 9: [-0.6, -0.3], 8: [-1, 0] });
    shoot(s, 0, 1.6, 0, 0); settle(s);
    expect(s.phase.k).toBe('aim'); expect(seatUp(s)).toBe(1); expect(viewFor(s, null).next).toBe(2);
  });
  it('hitting the wrong ball first, or nothing, is ball in hand', () => {
    const wrong = lay(game(), { 0: [0, 0], 9: [0.4, 0], 3: [-0.6, -0.3], 8: [-1, 0] });
    shoot(wrong, 0, 1.6, 0, 0); settle(wrong);
    expect(wrong.phase.k).toBe('place'); expect(wrong.msg).toMatch(/wrong ball first.*Ben/); expect(wrong.tally[0].fouls).toBe(1);
    const air = lay(game(), { 0: [0, 0.3], 3: [-0.6, -0.3], 8: [-1, 0], 9: [1, -0.5] });
    shoot(air, 0, 1, 0, 0); settle(air);
    expect(air.msg).toMatch(/Missed every ball/);
  });
  it('a scratch puts the cue ball back on the table for the other team', () => {
    const s = lay(game(), { 0: [1.1, 0.47], 3: [-0.6, 0], 8: [-1, 0], 9: [0, 0] });
    shoot(s, Math.PI / 4, 2, 0, 0); settle(s);
    expect(s.msg).toMatch(/Scratch/); expect(s.bs[0].on).toBe(true); expect(seatUp(s)).toBe(1);
    expect(apply(s, 1, { t: 'cue', x: 9, z: 0 }).ok).toBe(true);
    expect(isFree(s.bs, s.bs[0].x, s.bs[0].z)).toBe(true);
    apply(s, 1, { t: 'cue', x: 0, z: 0 }); // on top of the 9: moves beside it
    expect(isFree(s.bs, s.bs[0].x, s.bs[0].z)).toBe(true);
  });
  it('the first ball potted after the break decides solids and stripes', () => {
    const s = lay(game(), { 0: [0.9, 0.27], 12: [1.07, 0.44], 3: [-0.5, 0.2], 8: [-1, 0] }, [null, null]);
    expect(legal(s, 8)).toBe(false);
    shoot(s, toward(s, 12), 1.6, 0, -0.3); settle(s);
    expect(s.group).toEqual([1, 0]); expect(groupOf(12)).toBe(1);
  });
  it('only the shooter can shoot, and only their partner can point out a ball', () => {
    const s = lay(game(), { 0: [0, 0], 3: [0.4, 0], 9: [-0.6, -0.3], 8: [-1, 0] });
    expect(apply(s, 1, { t: 'shoot', a: 0, p: 0.5 }).ok).toBe(false);
    expect(apply(s, 1, { t: 'ping', id: 3 }).ok).toBe(false);
    expect(apply(s, 2, { t: 'ping', id: 3 }).ok).toBe(true); expect(s.ping).toBe(3);
    expect(apply(s, 0, { t: 'cue', x: 0, z: 0 }).ok).toBe(false);
    expect(apply(s, 0, { t: 'shoot', a: NaN, p: 0.5 } as any).ok).toBe(false);
    expect(apply(s, 0, { t: 'shoot', a: 0, p: 0.5, s: [9, 'x' as any] }).ok).toBe(true);
    expect(apply(s, 0, { t: 'shoot', a: 0, p: 0.5 }).ok).toBe(false); // still rolling
    expect(viewFor(s, 0).balls.find(b => b[0] === 0)).toEqual([0, 0, 0]); // no peeking at the end
    expect(JSON.stringify(viewFor(s, 0))).not.toContain('pending');
  });
});

describe('the 8', () => {
  const eight = (call: number | null, group: GameState['group'] = [0, 1], extra: Record<number, [number, number]> = {}) => {
    const s = lay(game(), { 0: [0.9, 0.27], 8: [1.07, 0.44], 9: [-0.5, 0], ...extra }, group);
    s.call = call;
    shoot(s, toward(s, 8), 1.6, 0, -0.3); settle(s);
    return s;
  };
  it('wins in the called pocket, and without a call the pocket you aim at counts', () => {
    for (const s of [eight(3), eight(null)]) {
      expect(s.phase.k).toBe('over'); expect(s.final!.map(f => f.place)).toEqual([1, 2, 1, 2]); expect(s.tally[0].eights).toBe(1);
      expect(seatStats(s, 2)).toMatchObject({ racksWon: 1, eights: 0, cleanMatch: 1 });
    }
  });
  it('loses in the wrong pocket or too early', () => {
    expect(eight(0).final![0].place).toBe(2);
    const early = eight(null, [0, 1], { 2: [-0.9, 0.3] });
    expect(onEight(early, 0)).toBe(false); expect(early.final![1].place).toBe(1);
  });
  it('slows down on the way in, and the clock knows', () => {
    const s = lay(game(), { 0: [0.9, 0.27], 8: [1.07, 0.44], 9: [-0.5, 0] });
    shoot(s, toward(s, 8), 1.6, 0, -0.3); const slow = s.shot!.ms;
    const f = lay(game(), { 0: [0.9, 0.27], 3: [1.07, 0.44], 9: [-0.5, 0] });
    shoot(f, toward(f, 3), 1.6, 0, -0.3);
    expect(slow).toBeGreaterThan(f.shot!.ms + 200);
  });
});

it('only the official rules are ranked', () => {
  expect(ladderFor(sanitizeTable({}))).toBe('doubles');
  expect(isOfficial(sanitizeTable({ order: 'miss' }))).toBe(false);
  expect(sanitizeTable({ firstTo: 99, guide: 'x', players: 9 })).toMatchObject({ firstTo: 1, guide: 'long', players: 4 });
});
