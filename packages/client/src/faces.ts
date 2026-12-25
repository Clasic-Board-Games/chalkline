import type { SeatView } from '@chalkline/rules';
import { bridge } from './launcher-bridge.js';
import { rankTag } from './rank-badge.js';
import { esc } from './ui.js';

type Who = { id: string; name: string; bot?: boolean };
export const face = (p: Who) => `<img class="av" src="${bridge.avatar(p.id, p.name)}" alt="">`;
export const badge = (p: Who, size = '') => rankTag(p.bot ? null : p.id, size);
export const teamName = (ps: Pick<SeatView, 'name'>[]) => ps.map(p => esc(p.name)).join(' &amp; ');
