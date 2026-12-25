import { expect, it } from 'vitest';
import { botShot, freeSpot, rng, settle, shoot } from '../src/index.js';
import { game, play } from './helpers.js';

it('better bots win more', () => {
  let expert = 0;
  for (let n = 0; n < 16; n++) {
    const s = game({}, n + 200, (n % 2) as 0 | 1), rnd = rng(n);
    for (let i = 0; s.phase.k !== 'over' && i < 600; i++) {
      const b = botShot(s, s.team === 0 ? 3 : 0, rnd);
      if (b.from) Object.assign(s.bs[0], freeSpot(s.bs, b.from.x, b.from.z));
      s.call = b.call; shoot(s, b.aim, b.speed, b.side, b.top); settle(s);
    }
    if (s.final![0].place === 1) expert++;
  }
  expect(expert).toBeGreaterThan(9);
}, 60000);
it('a best of 3 swaps the break and ends at two racks', () => {
  const s = game({ firstTo: 2 }, 9);
  play(s, 2, rng(4));
  expect(Math.max(...s.racks)).toBe(2); expect(s.round).toBe(s.racks[0] + s.racks[1]);
}, 30000);
