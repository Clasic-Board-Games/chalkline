import { PRESETS, type LadderId } from '@chalkline/rules';
import { av } from './launcher-av.js';
import { loadStats } from './launcher.js';
import { app } from './state.js';
import { $, initials } from './ui.js';

export function fillProfile() {
  $('#pName').textContent = app.me?.name ?? '';
  $('#pAv').textContent = initials(app.me?.name ?? '?');
}

export async function enterProfile() {
  fillProfile();
  try {
    const st = await loadStats();
    const cell = (l: string, x?: { rating: number; wins: number; losses: number } | null) => `<div><span>${l}</span><b>${x ? x.rating : 1200}</b><span>${x ? `${x.wins} W · ${x.losses} L` : 'no games yet'}</span></div>`;
    $('#pStats').innerHTML = (Object.keys(PRESETS) as LadderId[]).map(k => cell(PRESETS[k].label, st.ladders[k])).join('') + cell('Family overall', st.overall);
  } catch { $('#pStats').innerHTML = '<p class="note" style="margin:0">Stats load from your launcher.</p>'; }
}

export function initProfile() {
  av.showSummary($('#avSum'));
  $('#avOpen').addEventListener('click', () => av.open());
  document.addEventListener('settings-saved', e => { $('#saveState').textContent = (e as CustomEvent).detail ? 'Saved to your launcher account.' : 'Could not save to the launcher. Changes apply on this device for now.'; });
}
