// Runs one match on screen: fixed-step loop, goal sequence, intermissions, finish.
import { Match, DT, R } from './match.js';
import { View } from './view.js';
import { audio } from './audio.js';
import { text, logo, skaterFrame, shade } from './art.js';
import { clamp } from './util.js';

export class Game {
  // o: {cv, input, meta:[teamA,teamB], homeIdx, cfg, left, hints, crowd, onEnd, onCard}
  constructor(o) {
    this.o = o; this.m = new Match(o.cfg); this.v = new View(o.cv, this.m, { meta: o.meta, homeIdx: o.homeIdx, left: o.left, input: o.input, hints: o.hints, crowd: o.crowd, practice: o.cfg.practice });
    this.acc = 0; this.phase = 'intro'; this.pt = 0; this.paused = false; this.done = false; this.slow = 1; audio.play('charge');
  }
  resize(W, H, ins) { this.v.resize(W, H, ins); this.o.input.layout = this.v.layout; }
  frame(dt) {
    if (this.paused || this.done) return; dt = Math.min(dt, .1); const { m, v } = this, I = this.o.input; const tap = I.tapped; I.tapped = false; this.pt += dt;
    if (this.phase === 'intro' && (this.pt > 2.6 || (tap && this.pt > .5))) { this.phase = 'live'; m.begin(); if (m.practice) m.setPractice(); }
    if (this.phase === 'replay') { const r = v.rep; r.i += dt * 60 * (r.i > r.b.length - 130 ? .5 : 1.15); if (r.i >= r.b.length - 1 || (tap && this.pt > .35)) { v.rep = null; v.buf = []; this.phase = 'live'; v.fade = .7; m.t = 3.01; } }
    else if (this.phase === 'live') {
      if (v.hold > 0) v.hold -= dt; else this.acc += dt; let n = 0;
      while (this.acc >= DT && n++ < 6) { this.acc -= DT; m.step(m.user >= 0 ? I : null); v.record(); for (const e of m.events) { this.event(e); if (this.o.onEvent) this.o.onEvent(e, m); } m.events.length = 0; if (this.next) { this.phase = this.next; this.next = null; this.pt = 0; this.v.ban = null; I.reset(); audio.play('whistle'); } if (this.phase !== 'live') break; } if (n >= 6) this.acc = 0;
      if (m.state === 'goal' && m.t > 1.7 && this.replayFor !== m.log.at(-1) && !m.practice) { this.replayFor = m.log.at(-1); if (this.o.replays !== false && v.startReplay()) { this.phase = 'replay'; this.pt = 0; } }
      if (m.state === 'goal' && tap && m.t > .8 && !m.practice && this.o.replays === false) m.t = 3.01;
      if (m.state === 'periodEnd' && m.t > 1.2) { this.phase = 'break'; this.pt = 0; v.zam = { x: -R.L - 10, y: -R.W + 25, d: 1 }; audio.play('organ'); }
      if (m.state === 'over' && m.t > 1.6) { this.phase = 'final'; this.pt = 0; const u = m.user; audio.play(u >= 0 && m.score[u] < m.score[1 - u] ? 'against' : 'win'); }
    } else if (this.phase === 'fight') this.fight(dt, I, tap);
    else if (this.phase === 'break' && ((tap && this.pt > .6) || (m.user < 0 && this.pt > 2.5))) { this.phase = 'live'; v.zam = null; v.fade = 1; v.buf = []; m.nextPeriod(); }
    else if (this.phase === 'final' && ((tap && this.pt > 1) || (m.user < 0 && this.pt > 4))) { this.done = true; audio.crowd(0); this.o.onEnd(m); return; }
    v.update(dt); v.draw(clamp(this.acc / DT, 0, 1), dt); if (this.phase === 'fight') this.drawFight(); else if (this.phase !== 'live' && this.phase !== 'replay') this.card();
  }
  event(e) {
    this.v.on(e); const m = this.m, U = m.user;
    if (e.type === 'hit' && e.big && U >= 0 && m.rules.fight && !m.practice && !this.fought && m.state === 'play' && (e.s === m.ctl || e.o.t === U) && Math.random() < .13) { this.fought = true; const me = e.s.t === U ? e.s : e.o, op = me === e.s ? e.o : e.s; this.F = { me: me.p, op: op.p, t: 0, st: 'ask', hp: [100, 100], a: 0, b: 0, cd: 0, bcd: 1.1, tel: 0, hit: [0, 0], guard: false, x: e.x, y: e.y, end: 0 }; this.next = 'fight'; }
    if (e.type === 'goal' && !m.practice) { const M = this.o.meta[e.t], as = e.as.map(p => this.v.name(p)); this.v.banner(U < 0 || e.t === U ? 'GOAL!!!' : 'GOAL ' + M.abbr, this.v.name(e.s) + (as.length ? ' FROM ' + as.join(', ') : e.tuck ? ' - WHAT A MOVE' : ' UNASSISTED') + (e.pp ? ' (PP)' : e.sh ? ' (SH)' : ''), U < 0 || e.t === U ? '#ffd23f' : '#ff8d7a', 2.6, 3); }
    else if (e.type === 'goal') this.v.banner('GOAL!', '', '#ffd23f', 1.2, 3);
    if (e.type === 'over') { const w = m.score[0] > m.score[1] ? 0 : 1; this.v.cheer = w === this.v.home ? 6 : 1; audio.play('horn'); }
    if (e.type === 'horn') this.v.banner(m.period >= 3 ? 'TIED UP!' : 'END OF PERIOD ' + m.period, m.period >= 3 ? 'HEADING TO OVERTIME' : '', '#ffd23f', 1.2);
    if (e.type === 'shootout') { audio.play('horn'); this.v.banner('SHOOTOUT', '', '#ffd23f', 1.4, 3); }
    if (e.type === 'soTurn') this.v.banner(e.t === U ? 'YOUR SHOT' : this.o.meta[e.t].abbr + ' SHOOTS', this.v.name(e.p) + (e.t === U ? '' : ' - SLIDE YOUR GOALIE'), e.t === U ? '#ffd23f' : '#fff', 1.5);
    if (e.type === 'soGoal') { this.v.cheer = 1.5; audio.play(e.t === U ? 'goal' : 'against'); this.v.banner('SCORES!', '', e.t === U ? '#7ee081' : '#ff8d7a', 1.5, 3); } if (e.type === 'soMiss') this.v.banner(e.t === U ? 'NO GOAL' : 'STOPPED!', '', e.t === U ? '#ff8d7a' : '#7ee081', 1.5, 3);
  }
  // ---------- dropping the gloves ----------
  fight(dt, I, tap) {
    const F = this.F, hit = k => I[k] && !F['p' + k]; const sh = hit('shoot'), pa = hit('pass'); F.pshoot = I.shoot; F.ppass = I.pass; F.t += dt; for (const i of [0, 1]) F.hit[i] = Math.max(0, F.hit[i] - dt); this.v.cheer = 1;
    if (F.st === 'ask') { if (F.t > .4 && sh) { F.st = 'go'; F.t = 0; audio.play('charge'); } else if ((F.t > .4 && pa) || F.t > 6) this.endFight(null); return; }
    if (F.st === 'end') { if (F.t > 1.5) this.endFight(F.win); return; }
    F.a = Math.max(0, F.a - dt); F.b = Math.max(0, F.b - dt); F.cd -= dt; F.guard = I.pass && F.a <= 0; F.og = Math.max(0, (F.og || 0) - dt); const S = p => p.a[3];
    if (sh && F.cd <= 0) { F.a = .18; F.cd = .34; F.guard = false; if (F.og > 0) audio.play('save', .5); else { const d = 7 + S(F.me) * .6 + Math.random() * 4 + (F.tel > 0 ? 5 : 0); F.hp[1] -= d; F.hit[1] = .16; this.v.cam.shake = 2.5; audio.play('punch'); if (F.tel > 0 && Math.random() < .4) F.tel = 0, F.bcd = .7; F.og = Math.random() < .3 ? .45 : 0; } }
    F.bcd -= dt; if (F.tel > 0) { F.tel -= dt; if (F.tel <= 0) { F.b = .2; F.bcd = .45 + Math.random() * .8 - S(F.op) * .02; if (F.guard) { audio.play('save', .6); F.og = 0; F.cd = 0; F.bcd += .35; } else { F.hp[0] -= 14 + S(F.op) * 1.1 + Math.random() * 5; F.hit[0] = .2; F.cd = Math.max(F.cd, .22); this.v.cam.shake = 4; audio.play('punch'); } } } else if (F.bcd <= 0) F.tel = .42;
    if (F.hp[0] <= 0 || F.hp[1] <= 0 || F.t > 15) { F.win = F.hp[1] <= F.hp[0] ? 1 : 0; F.st = 'end'; F.t = 0; audio.play('hit'); audio.play(F.win ? 'goal' : 'against'); }
  }
  endFight(w) { const m = this.m, F = this.F; if (w !== null) { m.addMom(w ? m.user : 1 - m.user, .55); m.fight = w; this.v.banner(w ? 'YOU WON THE FIGHT' : 'LOST THE FIGHT', w ? 'MOMENTUM IS YOURS' : 'THEY HAVE THE MOMENTUM', w ? '#7ee081' : '#ff8d7a', 1.5); m.stop(clamp(F.x, -1, 1) * 0, 0, 1.2); } this.phase = 'live'; this.o.input.reset(); this.acc = 0; }
  drawFight() {
    const x = this.v.x, W = this.v.W, H = this.v.H, F = this.F, c = W / 2 | 0, m = this.m; x.fillStyle = 'rgba(23,19,28,.62)'; x.fillRect(0, 0, W, H); const by = H - 58; const K = this.v.kits;
    for (const i of [1, 0]) { const p = i ? F.op : F.me, kit = K[i ? 1 - m.user : m.user], ko = F.st === 'end' && F.win === (i ? 1 : 0); const punch = i ? F.b : F.a, hurt = F.hit[i], d = i ? -1 : 1; const X = c + (i ? 38 : -38) + (hurt > 0 ? -d * 7 : 0) + (punch > 0 ? d * 8 : 0) + Math.round(Math.sin(this.v.time * 7 + i * 2) * 2);
      x.save(); x.translate(X, by + (ko ? 8 : 0)); x.scale(d, 1); const fr = skaterFrame(kit, p.look || 0, 0, ko ? 'down' : 'g'); x.drawImage(fr, 0, 0, 30, 32, -60, -108, 120, 128); if (!ko) { const sk = ['#f2c79b', '#d99b6c', '#a9693f', '#6f4226'][(p.look || 0) & 3]; const arm = (yy, len) => { x.fillStyle = '#17151c'; x.fillRect(4, yy - 2, len + 18, 16); x.fillStyle = kit.j; x.fillRect(6, yy, len, 12); x.fillStyle = kit.k; x.fillRect(len, yy, 5, 12); x.fillStyle = sk; x.fillRect(len + 5, yy - 1, 14, 13); }; const g = i ? F.og > 0 : F.guard; if (g) { arm(-92, 16); arm(-78, 18); } else { arm(-62, 14); if (punch > 0) arm(-88, 44); else if (i && F.tel > 0) { x.save(); x.translate(-26, -4); arm(-88, 10); x.restore(); } else arm(-74, 20); } } if (hurt > 0) { x.fillStyle = '#fff'; for (let k = 0; k < 8; k++) { const a = k / 8 * 6.28; x.fillRect(16 + Math.cos(a) * 22, -90 + Math.sin(a) * 18, 5, 5); } } x.restore();
      const bx = i ? c + 12 : c - 142; x.fillStyle = '#17131c'; x.fillRect(bx - 1, 27, 132, 11); x.fillStyle = '#5a2030'; x.fillRect(bx, 28, 130, 9); const w = Math.max(0, Math.round(F.hp[i] * 1.3)); x.fillStyle = F.hp[i] > 35 ? '#ffd23f' : '#ff5a4f'; x.fillRect(i ? bx + 130 - w : bx, 28, w, 9); text(x, this.v.name(p).slice(0, 14), i ? bx + 130 : bx, 41, '#fff', { al: i ? 'r' : 'l', sh: '#17131c' }); }
    if (F.st === 'ask') { text(x, 'DROP THE GLOVES?', c, 58, '#ffd23f', { al: 'c', sc: 2, sh: '#17131c' }); } else if (F.st === 'go' && F.tel > 0) text(x, '!', c + 40, by - 128, '#ff5a4f', { sc: 3, sh: '#17131c' }); if (F.st === 'end') text(x, F.win ? 'DOWN HE GOES!' : 'OUCH!', c, 58, F.win ? '#7ee081' : '#ff8d7a', { al: 'c', sc: 2, sh: '#17131c' });
    const L = this.v.layout; for (const [k, t, col] of F.st === 'ask' ? [['shoot', 'FIGHT', '#d2343f'], ['pass', 'NO', '#2d62c4']] : [['shoot', 'PUNCH', '#d2343f'], ['pass', 'BLOCK', '#2d62c4']]) { const b = L[k], on = this.o.input[k]; this.v.disc(b.x, b.y, b.r, '#17131c'); this.v.disc(b.x, b.y - (on ? 0 : 2), b.r - 2, col); text(x, t, b.x + 1, b.y - 5, '#fff', { al: 'c', sh: '#17131c' }); }
  }
  card() {
    const x = this.v.x, W = this.v.W, H = this.v.H, m = this.m, M = this.o.meta, c = W / 2 | 0; const intro = this.phase === 'intro', fin = this.phase === 'final';
    const w = 300, h = intro ? 112 : 150, X = c - w / 2, Y = (H - h) / 2 + 6 | 0; x.fillStyle = 'rgba(23,19,28,.45)'; x.fillRect(0, 0, W, H); x.fillStyle = '#17131c'; x.fillRect(X - 3, Y - 3, w + 6, h + 6); x.fillStyle = '#ffb52e'; x.fillRect(X, Y, w, h); x.fillStyle = '#fff4d8'; x.fillRect(X + 3, Y + 17, w - 6, h - 20);
    const hm = this.o.homeIdx; const title = intro ? (this.o.title || 'TONIGHT') : fin ? (m.so ? 'FINAL (SO)' : m.period > 3 ? 'FINAL (OT)' : 'FINAL') : m.period >= 3 ? 'OVERTIME NEXT' : `AFTER PERIOD ${m.period}`; text(x, title, c, Y + 5, '#17131c', { al: 'c' });
    for (const t of [0, 1]) { const bx = t ? X + w - 62 : X + 14; x.drawImage(logo(M[t]), bx, Y + 23, 48, 48); text(x, M[t].abbr, bx + 24, Y + 75, '#17131c', { al: 'c' }); }
    if (intro) { text(x, hm === 1 ? 'AT' : 'VS', c, Y + 44, '#c8323c', { al: 'c', sc: 2 }); text(x, (M[0].rec || '') + '', X + 38, Y + 87, '#7a5a2a', { al: 'c' }); text(x, (M[1].rec || '') + '', X + w - 38, Y + 87, '#7a5a2a', { al: 'c' }); text(x, M[hm].arena || '', c, Y + 100, '#17131c', { al: 'c' }); return; }
    text(x, m.score[0], c - 34, Y + 36, '#17131c', { al: 'c', sc: 3 }); text(x, '-', c, Y + 40, '#c8323c', { al: 'c', sc: 2 }); text(x, m.score[1], c + 36, Y + 36, '#17131c', { al: 'c', sc: 3 });
    const row = (n, a, b, y) => { text(x, a, X + 100, y, '#17131c', { al: 'r' }); text(x, n, c, y, '#7a5a2a', { al: 'c' }); text(x, b, X + w - 100, y, '#17131c'); }; const T = m.poss[0] + m.poss[1] || 1;
    row('SHOTS', m.shots[0], m.shots[1], Y + 88); row('HITS', m.hits[0], m.hits[1], Y + 99); row('FACEOFFS', m.fow[0], m.fow[1], Y + 110); row('PUCK %', Math.round(m.poss[0] / T * 100), Math.round(m.poss[1] / T * 100), Y + 121); if (Math.floor(this.v.time * 2) % 2) text(x, 'TAP TO CONTINUE', c, Y + 135, '#c8323c', { al: 'c' });
  }
}
