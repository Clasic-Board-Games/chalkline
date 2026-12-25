import { OFFICIAL, botShot, createGame, freeSpot, nextRack, settle, shoot, type BotLevel, type GameState, type Rules } from '../src/index.js';

export const people = () => ['Ana', 'Ben', 'Cy', 'Dee'].map((name, i) => ({ id: `p${i}`, name, bot: false, level: 1 as BotLevel }));
export const game = (rules: Partial<Rules> = {}, seed = 5, breaker: 0 | 1 = 0) => createGame({ rules: { ...OFFICIAL, ...rules }, ladder: null, players: people(), seed, breaker });
export function play(s: GameState, level: BotLevel, rnd: () => number, max = 600) {
  let n = 0;
  while (s.phase.k !== 'over' && n++ < max) {
    if (s.phase.k === 'rack') { nextRack(s); continue; }
    const b = botShot(s, level, rnd);
    if (b.from) Object.assign(s.bs[0], freeSpot(s.bs, b.from.x, b.from.z));
    s.call = b.call;
    shoot(s, b.aim, b.speed, b.side, b.top);
    settle(s);
  }
  return n;
}

