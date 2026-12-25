import './style.css';
import './game.css';
import { takeCup } from './cup.js';
import { devLogin, readLaunchToken, type Me } from './auth.js';
import { DEV_LOGIN } from './config.js';
import { loadSettings } from './launcher.js';
import { net } from './net.js';
import { bridge } from './launcher-bridge.js';
import { connectLobby, initLobby, joinRoom, renderRatings } from './lobby.js';
import { enterProfile, initProfile } from './profile.js';
import { initRanks, renderRanks } from './ranks.js';
import { initSetup, renderPresets } from './setup.js';
import { app } from './state.js';
import { initTable, tryResume } from './table.js';
import { $, $$ } from './ui.js';
import { av } from './launcher-av.js';

const VIEWS = ['play', 'lobby', 'setup', 'ranks', 'player'];

function route() {
  const h = location.hash.slice(1);
  const v = VIEWS.includes(h) ? h : 'lobby';
  $$('.view').forEach(s => s.classList.toggle('on', s.id === v));
  $$('nav a').forEach(a => a.classList.toggle('on', a.dataset.v === v));
  document.body.classList.toggle('playing', v === 'play');
  if (v === 'player') void enterProfile();
  if (v === 'ranks') void renderRanks();
  if (v === 'lobby' && app.me) void renderRatings();
  if (v !== 'play') document.body.classList.remove('talk');
}

async function signIn(): Promise<Me> {
  const me = readLaunchToken();
  if (me) return me;
  const box = $('#login');
  box.hidden = false;
  if (!DEV_LOGIN) return new Promise(() => {});
  $('#devLogin').hidden = false;
  $('#loginMsg').textContent = 'No launcher sign-in found. This build allows a quick dev sign-in with just a name.';
  return new Promise(res => {
    $('#devLogin').addEventListener('submit', async e => {
      e.preventDefault();
      const n = $<HTMLInputElement>('#devName').value.trim();
      if (!n) return;
      try { const m = await devLogin(n); box.hidden = true; res(m); }
      catch (err: any) { $('#loginMsg').textContent = err.message; }
    });
  });
}

async function boot() {
  document.body.classList.toggle('in-launcher', bridge.inLauncher);
  app.me = await signIn();
  try { app.settings = await loadSettings(); } catch { app.offline = true; }
  av.useAccount(app.settings.shared);
  initTable(); initLobby(); initSetup(); initRanks(); initProfile();
  renderPresets();
  addEventListener('hashchange', route);
  addEventListener('auth-expired', () => { $('#login').hidden = false; $('#loginMsg').textContent = 'Your sign-in expired. Open the game from your launcher again.'; });
  route();
  void connectLobby();
  // Opened for a cup match, from a friend's invite, or to watch (a friend's Watch button, or a TV): go straight there.
  const cup = takeCup(), invited = bridge.takeJoin(), watch = bridge.takeWatch();
  if (cup) await joinRoom(net.joinCup(cup));
  else if (invited) await joinRoom(net.joinTable(invited));
  else if (watch) await joinRoom(net.joinTable(watch, true), true);
  else if (await tryResume()) location.hash = 'play';
  if ('serviceWorker' in navigator && import.meta.env.PROD) navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, { scope: import.meta.env.BASE_URL }).catch(() => {});
}

void boot();
