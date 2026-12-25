import { expect, it } from 'vitest';
import { rng, type BotLevel } from '../src/index.js';
import { game, play } from './helpers.js';

it('bots finish 24 racks at every level, and the balls add up', () => {
  const wins = [0, 0];
  for (let n = 0; n < 24; n++) {
    const s = game({}, n + 1, (n % 2) as 0 | 1);
    expect(play(s, (n % 4) as BotLevel, rng(n + 50))).toBeLessThan(600);
    expect(s.phase.k).toBe('over');
    wins[s.final![0].place - 1]++;
    const gone = s.bs.filter(b => !b.on && b.id && b.id !== 8).length;
    expect(s.tally.reduce((a, t) => a + t.potted, 0)).toBeLessThanOrEqual(gone);
    expect(s.tally.reduce((a, t) => a + t.shots, 0)).toBe(s.shots);
  }
  expect(Math.min(...wins)).toBeGreaterThan(2);
}, 60000);
