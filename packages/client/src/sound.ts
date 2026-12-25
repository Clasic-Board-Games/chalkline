/** Short clicks and thuds made in code. Browsers only allow sound after a tap, so the first tap turns it on. */
const KEY = 'chalkline-sound';
let ac: AudioContext | null = null;
let on = localStorage.getItem(KEY) !== '0';
addEventListener('pointerdown', () => { try { ac ??= new AudioContext(); void ac.resume(); } catch { /* no sound here */ } }, true);

export const sound = {
  get on() { return on; },
  toggle() { on = !on; localStorage.setItem(KEY, on ? '1' : '0'); },
  /** loud: 0 to 1. pitch in Hz. seconds: how long it rings. */
  play(loud: number, pitch: number, seconds: number) {
    if (!on || !ac || ac.state !== 'running' || loud < 0.02) return;
    const n = Math.floor(ac.sampleRate * seconds), buf = ac.createBuffer(1, n, ac.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.exp((-i / n) * 7);
    const src = ac.createBufferSource(), band = ac.createBiquadFilter(), gain = ac.createGain();
    src.buffer = buf; band.type = 'bandpass'; band.frequency.value = pitch; band.Q.value = 2.2; gain.gain.value = Math.min(1, loud) * 1.6;
    src.connect(band).connect(gain).connect(ac.destination);
    src.start();
  },
};
