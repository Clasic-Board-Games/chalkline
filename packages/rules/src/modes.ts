import { cleanName, oneOf, type BotLevel, type LadderInfo, type RuleField, type RuleSet } from './kit.js';

export const GAME_TITLE = 'Chalkline';
/** Always two against two. Seats 0 and 2 are partners, and so are 1 and 3. */
export const SEATS = 4;
export const teamOf = (seat: number): 0 | 1 => (seat % 2) as 0 | 1;
export const partnerOf = (seat: number) => (seat + 2) % SEATS;

export interface Rules {
  /** alternate: partners swap after every shot, even a good one. miss: you keep shooting until you miss. */
  order: 'alternate' | 'miss';
  /** The aim line on the table and the phone. */
  guide: 'long' | 'short' | 'off';
  /** Racks needed to win: 1 (one rack), 2 (best of 3) or 3 (best of 5). */
  firstTo: 1 | 2 | 3;
}
export interface TableSettings extends Rules { name: string; players: number; ranked: boolean }

export const OFFICIAL: Rules = { order: 'alternate', guide: 'long', firstTo: 1 };
export const MIN_PLAYERS = SEATS;
export const MAX_PLAYERS = SEATS;

export type LadderId = 'doubles';
export const LADDERS: Record<LadderId, LadderInfo> = {
  doubles: { label: '2v2', desc: 'Two against two', blurb: 'Eight-ball, one rack. Partners alternate every shot.', color: '#0b6f8c', min: SEATS, max: SEATS, quick: SEATS },
};
export const PRESETS: Record<LadderId, { label: string; desc: string; players: number; rules: Rules }> = {
  doubles: { label: '2v2', desc: 'Two against two', players: SEATS, rules: OFFICIAL },
};

export const RULE_SETS: RuleSet<Rules>[] = [
  { id: 'official', label: 'Official 2v2', blurb: 'One rack, partners alternate every shot. Can be ranked.', color: '#0b6f8c', rules: OFFICIAL },
  { id: 'bo3', label: 'Best of 3', blurb: 'First team to win two racks. The break swaps each rack.', color: '#7c3aed', rules: { ...OFFICIAL, firstTo: 2 } },
  { id: 'run', label: 'Run the table', blurb: 'Keep shooting until you miss.', color: '#c2410c', rules: { ...OFFICIAL, order: 'miss' } },
  { id: 'sharp', label: 'No aim line', blurb: 'For players who can already see the angle.', color: '#334155', rules: { ...OFFICIAL, guide: 'off' } },
];
export const RULE_FIELDS: RuleField[] = [
  { k: 'firstTo', label: 'How long', opts: [[1, 'One rack'], [2, 'Best of 3'], [3, 'Best of 5']] },
  { k: 'order', label: 'Shooting order', opts: [['alternate', 'Partners alternate every shot'], ['miss', 'Shoot until you miss']] },
  { k: 'guide', label: 'Aim line', opts: [['long', 'Long'], ['short', 'Short'], ['off', 'Off']] },
];

export const BOT_BLURB: Record<BotLevel, string> = {
  0: 'Easy: misses a lot',
  1: 'Normal: makes the simple shots',
  2: 'Hard: steady, rarely fouls',
  3: 'Expert: hard to stop',
};

export function sanitizeRules(i: any): Rules {
  const f = Number(i?.firstTo);
  return {
    order: oneOf(i?.order, ['alternate', 'miss'] as const, 'alternate'),
    guide: oneOf(i?.guide, ['long', 'short', 'off'] as const, 'long'),
    firstTo: f === 2 || f === 3 ? f : 1,
  };
}
export function sanitizeTable(input: any): TableSettings {
  return { ...sanitizeRules(input), name: cleanName(input?.name, 'My table'), players: SEATS, ranked: input?.ranked !== false };
}
export const isOfficial = (r: Rules) => r.order === OFFICIAL.order && r.guide === OFFICIAL.guide && r.firstTo === OFFICIAL.firstTo;
export const ladderFor = (r: Rules): LadderId | null => (isOfficial(r) ? 'doubles' : null);

export function rulesSummary(r: Rules): string[] {
  return [
    'Two teams of two. One team clears the solids (1 to 7), the other the stripes (9 to 15), then the 8. The first ball potted after the break decides which.',
    r.order === 'alternate' ? 'Partners take turns: after every shot your partner is up, even when you pot one.' : 'Keep shooting until you miss. Your partner takes your team\'s next turn.',
    'Any foul gives the other team the cue ball to place anywhere.',
    'Call the pocket for the 8. The 8 in the wrong pocket, too early, or with a scratch loses the rack.',
    r.firstTo === 1 ? 'One rack.' : `First team to ${r.firstTo} racks wins. The other team breaks the next one.`,
  ];
}
