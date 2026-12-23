// Every sound is synthesised, so there is nothing to download.
let ac = null, master, sfx, mus, crowdG, noise, on = { sfx: true, music: true }, crowdT = 0, tune = null, step = 0, nextT = 0;
export const audio = {
  unlock() {
    try {
      if (!ac) {
        const A = window.AudioContext || window.webkitAudioContext; if (!A) return; ac = new A();
        master = ac.createGain(); master.gain.value = .8; const cp = ac.createDynamicsCompressor(); master.connect(cp); cp.connect(ac.destination);
        sfx = ac.createGain(); sfx.connect(master); mus = ac.createGain(); mus.gain.value = .30; mus.connect(master); sfx.gain.value = on.sfx ? 1 : 0;
        const n = ac.sampleRate * 2, b = ac.createBuffer(1, n, ac.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1; noise = b;
        const s = ac.createBufferSource(); s.buffer = noise; s.loop = true; const f = ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 620; f.Q.value = .5; crowdG = ac.createGain(); crowdG.gain.value = 0; s.connect(f); f.connect(crowdG); crowdG.connect(sfx); s.start();
      }
      if (ac.state !== 'running') ac.resume().catch(() => {});
    } catch { ac = null; }
  },
  fx(n) { this.play(n); },
  set(o) { Object.assign(on, o); if (ac) { sfx.gain.value = on.sfx ? 1 : 0; } if (!on.music) this.music(null); },
  pause(p) { if (ac) (p ? ac.suspend() : ac.resume()).catch?.(() => {}); },
  crowd(v) { if (ac) crowdG.gain.setTargetAtTime(v * .16, ac.currentTime, .25); },
  tone(f, t0, len, type = 'square', vol = .2, to = null, out = null) { if (!ac) return; const t = ac.currentTime + t0, o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + len); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .006); g.gain.setValueAtTime(vol, t + len * .6); g.gain.exponentialRampToValueAtTime(.0008, t + len); o.connect(g); g.connect(out || sfx); o.start(t); o.stop(t + len + .02); },
  hiss(t0, len, fr, q, vol, type = 'bandpass') { if (!ac) return; const t = ac.currentTime + t0, s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = noise; f.type = type; f.frequency.value = fr; f.Q.value = q; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0008, t + len); s.connect(f); f.connect(g); g.connect(sfx); s.start(t, Math.random()); s.stop(t + len); },
  play(n, v = 1) {
    if (!ac || !on.sfx) return; const T = (...a) => this.tone(...a), H = (...a) => this.hiss(...a);
    switch (n) {
      case 'pass': H(0, .05, 1900, 3, .35 * v); T(420, 0, .035, 'square', .07); break;
      case 'take': H(0, .035, 1300, 3, .22); break;
      case 'shot': H(0, .11, 1100 + v * 500, 1.2, .5 + v * .4); T(190, 0, .08, 'square', .16, 70); break;
      case 'boards': H(0, .13, 260, 1, .8 * v); T(95, 0, .1, 'sine', .4 * v, 55); break;
      case 'post': T(1760, 0, .5, 'triangle', .3); T(2637, 0, .35, 'sine', .2); T(4100, 0, .2, 'sine', .08); break;
      case 'save': H(0, .09, 420, 1, .8); T(140, 0, .09, 'sine', .35, 70); break;
      case 'glove': H(0, .06, 700, 1, .7); break;
      case 'hit': H(0, .18, 190, .8, 1.1 * v, 'lowpass'); T(88, 0, .16, 'sine', .6 * v, 38); H(.01, .1, 1500, 1, .22); break;
      case 'poke': H(0, .04, 2300, 4, .3); break;
      case 'deke': H(0, .13, 3300, 2, .16); break;
      case 'lunge': H(0, .1, 2600, 1, .13); break;
      case 'whistle': for (const t of [0, .19]) { T(2350, t, .15, 'square', .06); T(2420, t, .15, 'sine', .16); } break;
      case 'horn': for (const f of [147, 185, 220]) T(f, 0, 1.0, 'sawtooth', .11); break;
      case 'goal': for (const f of [110, 138.6, 164.8, 220]) { T(f, 0, 1.7, 'sawtooth', .12); T(f, 1.9, .8, 'sawtooth', .1); } H(0, 2.2, 900, .4, .5); break;
      case 'against': T(196, 0, .3, 'square', .1); T(165, .28, .3, 'square', .1); T(131, .56, .6, 'square', .1); break;
      case 'drop': H(0, .05, 900, 2, .4); T(300, 0, .05, 'square', .08); break;
      case 'tap': T(660, 0, .035, 'square', .06); break;
      case 'ok': T(523, 0, .06, 'square', .08); T(784, .06, .1, 'square', .08); break;
      case 'bad': T(220, 0, .12, 'square', .09); T(175, .1, .18, 'square', .09); break;
      case 'coin': T(988, 0, .06, 'square', .09); T(1319, .06, .2, 'square', .09); break;
      case 'level': [523, 659, 784, 1047].forEach((f, i) => T(f, i * .07, .12, 'square', .08)); break;
      case 'win': [392, 523, 659, 784, 659, 784, 1047].forEach((f, i) => T(f, i * .12, .16, 'square', .1)); break;
      case 'punch': H(0, .09, 320, 1, .9); T(120, 0, .07, 'sine', .4, 60); break;
      case 'charge': [392, 523, 659, 784, 659, 784].forEach((f, i) => { const t = [0, .13, .26, .39, .65, .78][i]; T(f, t, i === 5 ? .5 : .12, 'triangle', .22); T(f * 2, t, i === 5 ? .5 : .12, 'sine', .1); }); break;
      case 'organ': [262, 330, 392, 523, 392, 523].forEach((f, i) => { T(f, i * .17, .16, 'triangle', .18); T(f / 2, i * .17, .16, 'sine', .14); }); break;
    }
  },
  music(name) { if (name && !on.music) name = null; if (tune === name) return; tune = name; step = 0; nextT = ac ? ac.currentTime + .05 : 0; },
  tick() {   // schedule music a little ahead
    if (!ac || !tune || ac.state !== 'running') return; const S = TUNES[tune], spb = 60 / S.bpm / 2; if (nextT < ac.currentTime - .5) nextT = ac.currentTime + .05;
    while (nextT < ac.currentTime + .18) { const d = nextT - ac.currentTime, i = step % S.len; const m = S.lead[i], b = S.bass[i % S.bass.length]; if (m) { this.tone(440 * 2 ** ((m - 69) / 12), d, spb * .9, 'square', .16, null, mus); this.tone(440 * 2 ** ((m - 57) / 12), d, spb * .5, 'triangle', .07, null, mus); } if (b) this.tone(440 * 2 ** ((b - 69) / 12), d, spb * .85, 'triangle', .42, null, mus); if (i % 4 === 2) this.click(d); step++; nextT += spb; }
  },
  click(d) { const t = ac.currentTime + Math.max(0, d), s = ac.createBufferSource(), g = ac.createGain(), f = ac.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 5000; s.buffer = noise; g.gain.setValueAtTime(.12, t); g.gain.exponentialRampToValueAtTime(.001, t + .05); s.connect(f); f.connect(g); g.connect(mus); s.start(t, 0); s.stop(t + .06); },
};
const _ = 0, bar = (r, n = 8) => Array.from({ length: n }, (_, i) => i % 2 ? r + 12 : r);
const TUNES = {
  menu: { bpm: 132, len: 64, lead: [72, _, 76, _, 79, 76, 72, _, 74, _, 77, _, 81, 77, 74, _, 76, _, 79, _, 84, _, 83, 81, 79, _, 77, 76, 74, _, _, _, 72, _, 76, _, 79, 76, 72, _, 74, _, 77, _, 81, _, 83, 81, 79, 77, 76, 74, 76, _, 74, _, 72, _, 67, _, 72, _, _, _], bass: [...bar(48), ...bar(50), ...bar(52), ...bar(43), ...bar(48), ...bar(53), ...bar(43), ...bar(48)] },
};
