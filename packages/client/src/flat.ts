import { GROUP_NAMES, PH, type Ball } from '@chalkline/rules';

const { HX, HZ, R } = PH;
/** Half the drawn table, with its rails. */
export const FLAT_X = HX + 0.13, FLAT_Z = HZ + 0.13;
/** Ball colours: 9 to 15 are striped in the colours of 1 to 7. */
export const BALL_COLORS = ['#f8f1e0', '#f3b80e', '#1a49ad', '#d3241c', '#57268c', '#ee6512', '#0e7a44', '#7c1720', '#121212'];
export const ballColor = (id: number) => BALL_COLORS[id > 8 ? id - 8 : id];
export const ballName = (id: number) => (id === 8 ? 'the 8' : `the ${id} (${GROUP_NAMES[id < 8 ? 0 : 1]})`);

export interface FlatTable {
  bs: Ball[];
  /** Draw the aim line. */
  aiming: boolean;
  aim: number;
  guide: 'long' | 'short' | 'off';
  /** Balls the shooter may hit; the rest are faded. */
  can: number[];
  ping: number | null;
  /** Ring the pocket called for the 8. */
  call: number | null;
  /** Ball in hand: ring the cue ball so it's clear it can be dragged. */
  placing: boolean;
}

/** The table from above, for the phone, and for a TV without 3D. Keeps the canvas as tall as its width needs. */
export function drawFlat(cv: HTMLCanvasElement, t: FlatTable) {
  const w = cv.clientWidth, dpr = Math.min(3, devicePixelRatio || 1), h = (w * FLAT_Z) / FLAT_X;
  if (!w) return;
  if (cv.width !== Math.round(w * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
  const g = cv.getContext('2d')!, k = (dpr * w) / (2 * FLAT_X);
  g.setTransform(k, 0, 0, k, cv.width / 2, cv.height / 2);
  const rect = (c: string, x: number, z: number) => { g.fillStyle = c; g.fillRect(-x, -z, 2 * x, 2 * z); };
  const circle = (x: number, z: number, r: number) => { g.beginPath(); g.arc(x, z, r, 0, 7); };
  const stroke = (c: string, width: number) => { g.strokeStyle = c; g.lineWidth = width; g.stroke(); };
  const line = (x1: number, z1: number, x2: number, z2: number) => { g.beginPath(); g.moveTo(x1, z1); g.lineTo(x2, z2); };
  rect('#5b2a16', FLAT_X, FLAT_Z); rect('#095a72', HX + 0.05, HZ + 0.05); rect('#0b6f8c', HX, HZ);
  g.lineCap = 'round';
  for (const p of PH.pockets) {
    g.fillStyle = '#0d0606'; circle(p.x, p.z, p.r); g.fill();
    if (t.call === p.i) stroke('#ffc94d', 0.022);
  }
  const cue = t.bs[0];
  if (t.aiming && cue.on) {
    const l = PH.look(t.bs, t.aim);
    line(cue.x, cue.z, l.x, l.z); stroke('#ffffffd0', 0.009);
    if (t.guide !== 'off') {
      circle(l.x, l.z, R); stroke('#ffffffd0', 0.009);
      if (l.ball) { const n = t.guide === 'long' ? 0.1 + 0.6 * l.full : 0.1; line(l.ball.x, l.ball.z, l.ball.x + l.nx * n, l.ball.z + l.nz * n); stroke('#ffd97a', 0.012); }
    }
  }
  // Drawn bigger than life, so a thumb can find them.
  const r = R * 1.5;
  for (const b of t.bs) {
    if (!b.on) continue;
    const c = ballColor(b.id), striped = b.id > 8;
    g.globalAlpha = !b.id || t.can.includes(b.id) ? 1 : 0.55;
    g.fillStyle = striped ? BALL_COLORS[0] : c; circle(b.x, b.z, r); g.fill();
    if (striped) { g.save(); g.clip(); g.fillStyle = c; g.fillRect(b.x - r, b.z - r * 0.52, 2 * r, r * 1.04); g.restore(); }
    circle(b.x, b.z, r); stroke('#fff4e4', 0.006);
    g.globalAlpha = 1;
    if (b.id && b.id === t.ping) { circle(b.x, b.z, r * 1.6); stroke('#ffc94d', 0.014); }
    if (!b.id && t.placing) { g.setLineDash([0.02, 0.02]); circle(b.x, b.z, 0.085); stroke('#fff', 0.008); g.setLineDash([]); }
  }
}
/** Table position of a pointer on a flat table. */
export function flatPoint(cv: HTMLCanvasElement, e: PointerEvent): [number, number] {
  const r = cv.getBoundingClientRect();
  return [((e.clientX - r.left) / r.width) * 2 * FLAT_X - FLAT_X, ((e.clientY - r.top) / r.height) * 2 * FLAT_Z - FLAT_Z];
}
