import { config } from './config.js';
import { signBody } from './outbox.js';

export interface CupPlayer { id: string; name: string }
/** One side of the bracket. A side with one person gets a computer partner. */
export interface CupSide { name: string; players: CupPlayer[] }
export interface CupMatch { id: string; round: number; pos: number; a: CupSide | null; b: CupSide | null; winner: 'a' | 'b' | null; score: string; bye?: boolean }
/** What the launcher tells the game about a cup match. */
export interface CupInfo { cup: { id: string; name: string; status: string }; matchId: string; roundName: string; rounds: string[]; matches: CupMatch[] }

/** Ask the launcher about a cup match: who plays whom, and the whole bracket. */
export async function cupInfo(matchId: string): Promise<CupInfo> {
  const { apiUrl, resultSecret } = config.launcher;
  if (!apiUrl || !resultSecret) throw new Error('Cups need the launcher');
  const body = JSON.stringify({ matchId });
  const res = await fetch(`${apiUrl.replace(/\/$/, '')}/v1/cup-match`, {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-game-id': config.gameId, 'x-game-signature': signBody(body, resultSecret) }, body, signal: AbortSignal.timeout(8000),
  });
  const out: any = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(typeof out.error === 'string' ? out.error : 'That cup match could not be opened');
  return out as CupInfo;
}
