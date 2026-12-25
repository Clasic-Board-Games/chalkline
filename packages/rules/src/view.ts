import type { FinalSeat, LogLine } from './kit.js';
import { canAct, legal, onEight, seatNext, seatUp, type GameState, type Group, type Phase, type SeatTally, type Shot } from './engine.js';
import type { LadderId, Rules } from './modes.js';

export interface SeatView { id: string; name: string; bot: boolean; level: number }

export interface GameView {
  rules: Rules;
  ladder: LadderId | null;
  players: SeatView[];
  /** Your seat, or null when watching. */
  you: { seat: number; canAct: boolean } | null;
  /** Balls on the table, as [id, x, z]. While a shot rolls this is still where it started. */
  balls: [number, number, number][];
  team: 0 | 1;
  up: number;
  /** Who shoots next for the other team. */
  next: number;
  group: [Group | null, Group | null];
  eight: [boolean, boolean];
  /** Balls the shooter may hit first. */
  can: number[];
  phase: Phase;
  brk: boolean;
  aim: number;
  call: number | null;
  ping: number | null;
  shots: number;
  shot: Shot | null;
  msg: string;
  racks: [number, number];
  round: number;
  tally: SeatTally[];
  log: LogLine[];
  final: FinalSeat[] | null;
}

/** Everyone sees the whole table. How a rolling shot ends stays on the server until it has played out. */
export function viewFor(s: GameState, seat: number | null): GameView {
  return {
    rules: s.rules, ladder: s.ladder,
    players: s.players.map(p => ({ id: p.id, name: p.name, bot: p.bot, level: p.level })),
    you: seat === null ? null : { seat, canAct: canAct(s, seat) },
    balls: s.bs.filter(b => b.on).map(b => [b.id, b.x, b.z]),
    team: s.team, up: seatUp(s), next: seatNext(s), group: [...s.group], eight: [onEight(s, 0), onEight(s, 1)],
    can: s.bs.filter(b => b.on && legal(s, b.id)).map(b => b.id),
    phase: s.phase, brk: s.brk, aim: s.aim, call: s.call, ping: s.ping, shots: s.shots, shot: s.shot, msg: s.msg,
    racks: [...s.racks], round: s.round, tally: s.tally, log: s.log.slice(-40), final: s.final,
  };
}
