// Draws and runs the All-Star Skills events. Rink events reuse the match view; accuracy shooting has its own first-person scene.
import { R, DT } from './match.js';
import { View } from './view.js';
import { audio } from './audio.js';
import { text, mk, skaterFrame, shade, buildRink } from './art.js';
import { clamp, lerp, hyp } from './util.js';
import { make, EVENTS, LANE, ghostAt, racePoint, PASS_TIME, ZONES, NET, SWEET, show } from './skills.js';

const HOST = { city: 'All-Star', nick: 'Skills', abbr: 'ALL', c1: '#b3231f', c2: '#ffb52e', icon: 'cheese', shape: 0 };
const body = (t, p) => ({ t, p, x: 0, y: 0, vx: 0, vy: 0, face: 0, stride: 0, down: 0, swing: 0, winding: false, wind: 0, seed: 0 });
const ZC = { 5: '#d2343f', 3: '#ffd23f', 1: '#f4f5f7' };

export class SkillGame {
  // o: {cv, input, ev, left, team, me, rival, seed, onEnd}
  constructor(o) {
    this.o = o; this.s = make(o.ev, { rival: o.rival?.res.skate, seed: o.seed }); this.phase = 'intro'; this.pt = 0; this.acc = 0; this.paused = false; this.done = false;
    this.me = body(0, o.me); this.gh = o.ev === 'skate' ? Object.assign(body(1, o.rival), { ghost: true }) : null;
    this.m = { sk: this.gh ? [this.gh, this.me] : [this.me], g: [], puck: { x: 9e4, y: 0, z: 0, vx: 0, vy: 0 }, car: null, ctl: null, recv: null, state: 'skill', t: 0, time: 0, user: -1, log: [], pen: [[], []], setOpp() { } };
    this.v = new SkillView(o.cv, this.m, { meta: [o.team, o.rivalTeam], homeIdx: 0, left: o.left, input: o.input, crowd: 1, rink: [HOST, o.team] }, this); audio.play('charge');
  }
  resize(W, H, ins) { this.v.resize(W, H, ins); this.o.input.layout = this.v.layout; this.o.input.left = !!this.v.o.left; }
  frame(dt) {
    if (this.paused || this.done) return; dt = Math.min(dt, .1); const I = this.o.input, tap = I.tapped, v = this.v, s = this.s; I.tapped = false; this.pt += dt;
    if (this.phase === 'intro') { if (tap && this.pt > .4) { this.phase = 'live'; this.pt = 0; audio.play('drop'); I.shoot = I.pass = false; } }
    else {
      this.acc += dt; let n = 0; while (this.acc >= DT && n++ < 6) { this.acc -= DT; this.m.time += DT; s.step(I); this.sync(); v.record(); for (const e of s.ev) v.fx(e); s.ev.length = 0; } if (n >= 6) this.acc = 0;
      if (s.over) { this.fin = (this.fin || 0) + dt; if (this.fin > 2.1 || (this.fin > .8 && tap)) { this.done = true; audio.crowd(0); this.o.onEnd(s.result); return; } }
    }
    v.update(dt); v.draw(clamp(this.acc / DT, 0, 1), dt); if (this.phase === 'intro') v.card();
  }
  sync() {
    const s = this.s, u = this.me, ev = this.o.ev; if (ev === 'aim') return; Object.assign(u, { x: s.x, y: s.y, face: s.h, stride: s.stride });
    if (ev === 'skate') { u.vx = Math.cos(s.h) * s.v; u.vy = Math.sin(s.h) * s.v; u.turbo = s.v > 108; const T = s.rival, d = s.on || s.over ? ghostAt(Math.min(s.t, T), T) : 0, p = racePoint(d), g = this.gh; const mv = (s.on || s.over) && s.t < T; g.vx = Math.cos(p[2]) * (mv ? 90 : 0); g.vy = Math.sin(p[2]) * (mv ? 90 : 0); g.x = p[0]; g.y = p[1] - 7; g.face = p[2]; g.stride = d; }
    else { u.vx = s.vx; u.vy = s.vy; u.swing = s.swing; const p = this.m.puck; if (s.load <= .35 && !s.over) { p.x = s.x + Math.cos(s.h) * 10; p.y = s.y + Math.sin(s.h) * 10; } else p.x = 9e4; }
  }
}

class SkillView extends View {
  constructor(cv, m, o, g) { super(cv, m, o); this.q = g; this.ev = g.o.ev; this.bits = []; this.cones = []; if (this.ev === 'skate') for (let i = 0; i < 26; i++) { const a = i / 26 * 6.283; this.cones.push([Math.sign(Math.cos(a) || 1) * LANE.X + Math.cos(a) * LANE.R, Math.sin(a) * LANE.R, 0]); } if (this.ev === 'skate') for (let x = -180; x <= 180; x += 45) if (x) this.cones.push([x, LANE.R, 0], [x, -LANE.R, 0]); if (this.ev === 'aim') this.stands = this.buildStands(); }
  resize(W, H, ins) { super.resize(W, H, ins); const L = this.layout; delete L.swap; if (this.ev !== 'pass') { delete L.pass; delete L.turbo; L.shoot.r = 29; } else { const a = L.shoot; L.turbo = { ...L.pass, r: 23 }; L.pass = { ...a }; delete L.shoot; } }
  follow(px, py, vx, dt) {
    const s = this.q.s, c = this.cam; let tx = 0, ty = 0; const up = -R.W - 46 + this.H / 2, dn = R.W + 34 - this.H / 2;
    if (this.ev === 'skate') { const l = Math.max(0, R.L + 60 - this.W / 2); tx = clamp(s.x + Math.cos(s.h) * 60, -l, l); ty = s.y * .55; } else ty = -14;
    ty = up > dn ? (up + dn) / 2 : clamp(ty, up, dn); const k = 1 - Math.exp(-dt * 5); c.x += (tx - c.x) * k; c.y += (ty - c.y) * k;
  }
  skater(q, X, Y, S) { const x = this.x; if (!q.r.ghost) return super.skater(q, X, Y, S); x.save(); x.globalAlpha = .5; x.drawImage(skaterFrame(this.kits[1], q.r.p.look, ((Math.round(q.f / (Math.PI / 4)) % 8) + 8) % 8, q.v > 16 ? ['a', 'g', 'b', 'g'][Math.floor(q.st / 11) % 4] : 'g'), X - 15, Y - 27); x.restore(); text(x, this.name(q.r.p), X, Y - 40, '#cfe6f5', { al: 'c', sh: '#17131c' }); }
  float(x, y, t, c, l = .7) { this.floats.push({ x, y, t, l, c }); }
  fx(e) {
    const s = this.q.s, [k, a, b] = e;
    switch (k) {
      case 'count': audio.play('tap', 1); break;
      case 'go': audio.play('horn'); this.excite = 1; this.banner('GO!', '', '#7ee081', .6, 3); break;
      case 'end': { const win = this.q.o.beat(s.result); audio.play(s.result === 99 ? 'against' : 'goal'); this.cheer = 3; this.cam.shake = 3; this.banner(s.result === 99 ? 'OUT OF TIME' : show(this.ev, s.result) + (this.ev === 'pass' ? ' POINTS' : ''), win, s.result === 99 ? '#ff8d7a' : '#ffd23f', 9, 3); break; }
      case 'stride': this.float(s.x, s.y - 34, a, { PERFECT: '#7ee081', GOOD: '#ffd23f', EARLY: '#ff8d7a' }[a] || '#7ee081', .5); audio.play(a === 'EARLY' ? 'bad' : 'deke'); if (a === 'PERFECT' || a === 'GREAT START') { this.spark(s.x, s.y, 6, ['#fff', '#cfe6f5'], 50, 40, .35); this.excite = Math.min(1, this.excite + .04); } break;
      case 'bump': audio.play('boards', .5); this.cam.shake = 1.5; break;
      case 'cone': for (const c of this.cones) if (!c[2] && hyp(c[0] - s.x, c[1] - s.y) < 12) { c[2] = 1; audio.play('poke'); this.spark(c[0], c[1], 4, '#f08a24', 50, 50, .4); } break;
      case 'split': this.banner(a <= 0 ? 'AHEAD' : 'BEHIND', (a <= 0 ? '-' : '+') + Math.abs(a).toFixed(2), a <= 0 ? '#7ee081' : '#ff8d7a', 1.3, 1); break;
      case 'pass': audio.play('pass'); break; case 'wide': if (this.ev === 'pass') audio.play('boards', .5); else { audio.play('boards', 1); this.word('WIDE', '#ff8d7a'); } break; case 'dark': audio.play('boards', .4); break;
      case 'bar': audio.play('boards', .7); this.float(a.x - Math.sign(a.x) * 38, a.y - 24, 'BLOCKED', '#ff8d7a'); break;
      case 'score': audio.play(b === 5 ? 'coin' : 'ok'); this.float(a.x, a.y - 24, b === 5 ? 'BULLSEYE +5' : '+' + b, b === 5 ? '#7ee081' : '#ffd23f', .9); this.spark(a.x, a.y, b * 4, ['#ffd23f', '#fff', '#d2343f'], 80, 70, .5); this.excite = Math.min(1, this.excite + .1); break;
      case 'clear': audio.play('level'); this.cheer = 1.5; this.banner('ALL SIX! +5', '', '#7ee081', 1, 2); break;
      case 'take': audio.play('take'); break; case 'wait': this.word('WAIT FOR THE PUCK', '#ffd23f'); break;
      case 'shot': audio.play('shot', a); this.cam.shake = a * 2; break;
      case 'crack': audio.play('save'); this.chunks(a, 6); this.word('CRACKED - MORE POWER', '#ffd23f'); break;
      case 'break': audio.play('hit'); audio.play('coin'); this.chunks(a, 34); this.cam.shake = 5; this.cheer = 1; this.excite = 1; this.word('SMASHED!', '#7ee081'); break;
      case 'post': audio.play('post'); this.cam.shake = 2; this.word('PING!', '#ff8d7a'); break; case 'net': audio.play('glove'); this.bulge = .25; this.word('MISSED THE FOAM', '#ff8d7a'); break;
    }
  }
  word(t, c) { this.msg = { t, c, l: .9 }; }
  update(dt) { super.update(dt); if (this.msg && (this.msg.l -= dt) <= 0) this.msg = null; this.bulge = Math.max(0, (this.bulge || 0) - dt); for (const b of this.bits) { b.l -= dt; b.x += b.vx * dt; b.y += b.vy * dt; b.vy += 420 * dt; } this.bits = this.bits.filter(b => b.l > 0); }
  // ---------- on the ice, under the players ----------
  ground(X, Y) {
    const x = this.x, s = this.q.s;
    if (this.ev === 'skate') { x.fillStyle = 'rgba(240,138,36,.55)'; for (let i = 0; i < 200; i++) { const a = i / 200; let p; const st = 4 * LANE.X, ar = Math.PI * LANE.R, d = a * (st + 2 * ar); p = d < 2 * LANE.X ? [-LANE.X + d, LANE.R] : d < 2 * LANE.X + ar ? (t => [LANE.X + Math.sin(t) * LANE.R, Math.cos(t) * LANE.R])((d - 2 * LANE.X) / LANE.R) : d < st + ar ? [LANE.X - (d - 2 * LANE.X - ar), -LANE.R] : (t => [-LANE.X - Math.sin(t) * LANE.R, -Math.cos(t) * LANE.R])((d - st - ar) / LANE.R); x.fillRect(X(p[0]) - 1, Y(p[1]), 4, 2); }
      for (let j = 0; j < 12; j++) for (let i = 0; i < 2; i++) { x.fillStyle = (i + j) % 2 ? '#17131c' : '#fff'; x.fillRect(X(0) - 4 + i * 4, Y(LANE.R + 3 + j * 4), 4, 4); } this.ellipse(X(s.x), Y(s.y), 11, 6, '#ffd23f'); return; }
    if (s.on && s.line) { const a = s.line.a, col = s.line.q ? 'rgba(210,52,63,.7)' : 'rgba(45,98,196,.6)'; x.fillStyle = col; const D = s.line.q ? hyp(s.line.q.x - s.x, s.line.q.y - s.y) : 150; for (let d = 16; d < D; d += 7) x.fillRect(X(s.x + Math.cos(a) * d), Y(s.y + Math.sin(a) * d), 3, 2); }
    this.ellipse(X(s.x), Y(s.y), 11, 6, '#ffd23f');
    for (const q of s.tg) { for (const [w, p] of [...ZONES].reverse()) { x.globalAlpha = q.lit ? .8 : .18; x.fillStyle = ZC[p]; if (q.v) x.fillRect(X(q.x - Math.sign(q.x) * 14), Y(q.y - w), 14, w * 2 | 0); else x.fillRect(X(q.x - w), Y(q.y) - (q.y > 0 ? 12 : 0), w * 2 | 0, 12); } x.globalAlpha = 1; }
  }
  // ---------- standing things, depth sorted with the players ----------
  extra(D, X, Y) {
    const x = this.x, s = this.q.s; const bx = (a, b, w, h, c) => { x.fillStyle = c; x.fillRect(a, b, w, h); };
    if (this.ev === 'skate') { for (const c of this.cones) D.push([c[1], () => { const a = X(c[0]), b = Y(c[1]); if (c[2]) { bx(a - 6, b - 3, 11, 5, '#17131c'); bx(a - 5, b - 2, 9, 3, '#f08a24'); } else { bx(a - 5, b - 2, 10, 4, '#17131c'); bx(a - 4, b - 1, 8, 2, '#c4601b'); bx(a - 3, b - 9, 6, 8, '#17131c'); bx(a - 2, b - 8, 4, 7, '#f08a24'); bx(a - 2, b - 6, 4, 2, '#fff'); } }]); return; }
    for (const q of s.tg) {
      const up = q.fl > 0 && Math.floor(this.time * 16) % 2;
      D.push([q.y - (q.v ? 20 : 0), () => { const a = X(q.x), b = Y(q.y); x.globalAlpha = q.lit || up ? 1 : .45; if (q.v) { const t = Math.sign(q.x) > 0 ? 0 : -6; bx(a + t - 1, b - 33, 8, 51, '#17131c'); for (const [w, p] of [...ZONES].reverse()) bx(a + t, b - 14 - w, 6, w * 2 | 0, up ? '#fff' : ZC[p]); bx(a + t, b + 2, 6, 14, '#8a4b22'); } else { bx(a - 18, b - 20, 36, 21, '#17131c'); bx(a - 17, b - 19, 34, 19, '#8a4b22'); for (const [w, p] of [...ZONES].reverse()) bx(a - w | 0, b - 18, w * 2 | 0, 16, up ? '#fff' : ZC[p]); } x.globalAlpha = 1; if (q.lit && s.on) { const h = Math.sin(this.time * 6 + q.bx) * 2 | 0, c = a, y = b - (q.v ? 42 : 30) + h; bx(c - 4, y, 9, 2, '#7ee081'); bx(c - 2, y + 2, 5, 2, '#7ee081'); bx(c, y + 4, 1, 2, '#7ee081'); } }]);
      if (q.bar) D.push([q.y + 21, () => { const a = X(q.x - Math.sign(q.x) * 38), b = Y(q.y); bx(a - 4, b - 28, 8, 50, '#17131c'); bx(a - 3, b - 27, 6, 40, '#5aa0ff'); bx(a - 3, b + 13, 6, 8, '#2d62c4'); for (let i = -22; i < 12; i += 9) bx(a - 3, b + i, 6, 3, '#fff'); }]);
    }
    for (const p of s.pucks) D.push([p.y, () => { x.globalAlpha = clamp(p.l * 3, 0, 1); bx(X(p.x) - 2, Y(p.y), 5, 2, 'rgba(30,40,70,.35)'); bx(X(p.x) - 2, Y(p.y - p.z) - 2, 5, 3, '#0c0b10'); bx(X(p.x) - 1, Y(p.y - p.z) - 3, 3, 5, '#0c0b10'); x.globalAlpha = 1; }]);
  }
  // ---------- heads-up display ----------
  hud() {
    const x = this.x, s = this.q.s, c = this.W / 2 | 0, ev = this.ev, o = this.q.o; const w = 180, L = c - w / 2; x.fillStyle = '#17131c'; x.fillRect(L - 2, 1, w + 4, 32); x.fillStyle = '#ffb52e'; x.fillRect(L, 3, w, 11); text(x, EVENTS[ev].n.toUpperCase(), c, 5, '#17131c', { al: 'c' });
    if (ev === 'pass') { const l = Math.max(0, PASS_TIME - s.t); text(x, s.pts + ' PTS', L + 8, 20, '#fff'); text(x, l.toFixed(1), L + w - 8, 20, l < 6 && Math.floor(this.time * 4) % 2 ? '#ff5a4f' : '#ffd23f', { al: 'r' }); }
    else { text(x, (s.over && s.result < 99 ? s.result : s.t).toFixed(ev === 'skate' || s.over ? 3 : 2), ev === 'aim' ? L + 8 : c, 20, '#ffd23f', { al: ev === 'aim' ? 'l' : 'c' }); if (ev === 'aim') s.tg.forEach((q, i) => { const a = L + w - 50 + i * 12; x.fillStyle = q.hp <= 0 ? '#3b3346' : q.hp === 1 ? '#c4601b' : '#ffd23f'; x.fillRect(a, 19, 9, 9); }); }
    const lead = `${this.name(o.rival).slice(0, 8)} ${show(ev, o.rival.res[ev])}`, nx = this.ins.l + 5, al = 'l'; if (this.phaseOk()) { const tw = Math.max(lead.length * 7, 80) + 6; x.fillStyle = 'rgba(23,19,28,.86)'; x.fillRect(nx - 3, 3, tw, 23); text(x, 'TO BEAT', nx, 5, '#9a93a8', { al, sp: 7 }); text(x, lead, nx, 15, '#fff', { al, sp: 7 }); }
    if (!s.on && !s.over && this.q.phase === 'live') { const n = Math.ceil(s.wait); text(x, n > 0 ? n : '', c, this.H / 2 - 30, '#ffd23f', { al: 'c', sc: 6, sh: '#17131c' }); }
    if (this.ban) { const B = this.ban, h = B.big * 9 + (B.sub ? 12 : 0) + 10, by = 44; x.fillStyle = 'rgba(23,19,28,.84)'; x.fillRect(0, by - 5, this.W, h); x.fillStyle = B.col; x.fillRect(0, by - 6, this.W, 1); x.fillRect(0, by - 5 + h, this.W, 1); text(x, B.t, c, by, B.col, { al: 'c', sc: B.big, sh: '#17131c' }); if (B.sub) text(x, B.sub, c, by + B.big * 9 + 2, '#e8e4f0', { al: 'c' }); }
    if (ev === 'skate' && s.on) this.meter(c - 50, this.H - 24, 100, s.ph / 1.4, .8 / 1.4, 1.14 / 1.4, .55 / 1.4);
    if (!s.over && this.q.phase === 'live') { this.buttons(ev === 'skate' ? { shoot: 'STRIDE' } : ev === 'aim' ? { shoot: 'SHOOT' } : { pass: 'PASS', turbo: 'SAUCER' }); if (ev === 'skate' && s.on && s.ph >= .8 && s.ph <= 1.14) { const b = this.layout.shoot; this.ringP(b.x, b.y, b.r + 2, '#7ee081'); this.ringP(b.x, b.y, b.r + 3, '#7ee081'); } }
    this.stickPause();
  }
  phaseOk() { return this.W > 380; }
  meter(a, y, w, v, g0, g1, y0) { const x = this.x; x.fillStyle = '#17131c'; x.fillRect(a - 2, y - 2, w + 4, 12); x.fillStyle = '#3b3346'; x.fillRect(a, y, w, 8); if (y0 != null) { x.fillStyle = '#8a6a1a'; x.fillRect(a + w * y0 | 0, y, w * (1 - y0) | 0, 8); } x.fillStyle = '#2f9a5a'; x.fillRect(a + w * g0 | 0, y, w * (g1 - g0) | 0, 8); const p = a + clamp(v, 0, 1) * w | 0; x.fillStyle = '#fff'; x.fillRect(p - 1, y - 3, 3, 14); }
  card() {
    const x = this.x, c = this.W / 2 | 0, E = EVENTS[this.ev], how = E.how, w = Math.min(this.W - 16, 396), h = 118, X = c - w / 2 | 0, Y = (this.H - h) / 2 + 8 | 0; x.fillStyle = 'rgba(23,19,28,.5)'; x.fillRect(0, 0, this.W, this.H); x.fillStyle = '#17131c'; x.fillRect(X - 3, Y - 3, w + 6, h + 6); x.fillStyle = '#ffb52e'; x.fillRect(X, Y, w, h); x.fillStyle = '#fff4d8'; x.fillRect(X + 3, Y + 26, w - 6, h - 29);
    text(x, E.n.toUpperCase(), c, Y + 5, '#17131c', { al: 'c', sc: 2 }); how.forEach((l, i) => text(x, l, c, Y + 38 + i * 16, i ? '#17131c' : '#c8323c', { al: 'c' })); if (Math.floor(this.time * 2) % 2) text(x, 'TAP TO START', c, Y + 98, '#2d62c4', { al: 'c' });
  }
  // ---------- first person ----------
  draw(al, dt) { if (this.ev !== 'aim') return super.draw(al, dt); this.fp(); this.hud(); }
  buildStands() {
    const c = mk(900, 110), x = c.getContext('2d'), H = this.o.meta[0], col = [HOST.c1, HOST.c2, H.c1, H.c2, '#d8d2c8', '#6b5a7a', '#3f6a8a', '#9a4a42'], sk = ['#f2c79b', '#d99b6c', '#a9693f', '#6f4226'], P = a => a[Math.random() * a.length | 0]; x.fillStyle = '#1c1622'; x.fillRect(0, 0, 900, 110);
    for (let r = 0; r < 8; r++) { const y = r * 13 + 2, d = -.55 + r * .05; x.fillStyle = r % 2 ? '#2c2434' : '#332a3d'; x.fillRect(0, y, 900, 13); for (let u = (r % 2) * 6; u < 900; u += 12) if (Math.random() < .9) { const k = P(col), s = P(sk); x.fillStyle = shade(k, d); x.fillRect(u, y + 7, 10, 7); x.fillStyle = shade(s, d); x.fillRect(u + 3, y + 1, 5, 6); x.fillStyle = shade(P(['#2a1c14', '#6a4326', '#c99a4b', H.c1]), d); x.fillRect(u + 3, y, 5, 2); } } return c;
  }
  P(X, Y, Z) { const f = 616 * this.k / Z; return [this.ox + (X - this.pan) * f, this.hz + (1.5 - Y) * f, f]; }
  bar3(a, b, w, col) { const x = this.x, p = this.P(...a), q = this.P(...b), n = Math.max(Math.abs(p[0] - q[0]), Math.abs(p[1] - q[1]), 1) | 0; x.fillStyle = col; const W = Math.max(1, Math.round(w * (p[2] + q[2]) / 2)); for (let i = 0; i <= n; i++) x.fillRect(Math.round(lerp(p[0], q[0], i / n) - W / 2), Math.round(lerp(p[1], q[1], i / n) - W / 2), W, W); }
  chunks(q, n) { const [a, b, f] = this.P(q.x, q.y, NET.d); for (let i = 0; i < n; i++) { const t = Math.random() * 6.28, r = Math.random(); this.bits.push({ x: a + Math.cos(t) * r * NET.r * f, y: b + Math.sin(t) * r * NET.r * f, vx: Math.cos(t) * 130 * Math.random(), vy: Math.sin(t) * 130 * Math.random() - 70, s: 2 + Math.random() * 4 | 0, l: .5 + Math.random() * .7, c: ['#ffd23f', '#ffb52e', '#f29a12', '#fff4d8', '#d2343f'][Math.random() * 5 | 0] }); } }
  limb(a, b, c, d, w, col) { const x = this.x, n = Math.max(Math.abs(c - a), Math.abs(d - b), 1) | 0; x.fillStyle = col; for (let i = 0; i <= n; i++) x.fillRect(Math.round(a + (c - a) * i / n - w / 2), Math.round(b + (d - b) * i / n - w / 2), w, w); }
  fp() {
    const x = this.x, W = this.W, H = this.H, s = this.q.s, sh = this.cam.shake; this.k = H / 232; this.pan = s.cx * .16; this.ox = W / 2 + (Math.random() - .5) * sh; this.hz = Math.round(50 * this.k + s.cy * 7 + Math.sin(this.time * 1.7) * 1 + (Math.random() - .5) * sh); const B = (a, b, w, h, c) => { x.fillStyle = c; x.fillRect(Math.round(a), Math.round(b), Math.round(w), Math.round(h)); };
    const zb = 10.6, base = this.P(0, 0, zb), top = this.P(0, 1.07, zb), glass = this.P(0, 2.7, zb), off = Math.round(this.ox - this.pan * base[2] * .8 - 450), hop = this.cheer > 0 ? Math.floor(this.time * 7) % 2 * 2 : 0;
    B(0, 0, W, H, '#17131c'); const sy = Math.round(top[1]) - 108; x.drawImage(this.stands, off, sy - hop); if (sy > 0) B(0, 0, W, sy - hop, '#1c1622');
    // glass, then boards with ads
    B(0, glass[1], W, top[1] - glass[1], 'rgba(190,220,240,.13)'); B(0, glass[1], W, 1, 'rgba(255,255,255,.4)'); for (let i = -7; i <= 7; i++) { const p = this.P(i * 1.8, 2.7, zb); B(p[0], glass[1], 1, top[1] - glass[1], 'rgba(255,255,255,.35)'); if (i % 3 === 0) for (let j = 0; j < 14; j++) B(p[0] + 22 - j, glass[1] + 8 + j * 3, 5, 3, 'rgba(255,255,255,.10)'); }
    const bh = base[1] - top[1]; B(0, top[1], W, bh, '#eef1f5'); B(0, top[1] - 2, W, 4, '#c5402f'); B(0, base[1] - bh * .2, W, bh * .2 + 1, '#f2c230');
    for (const [m, t, c1, c2] of [[-5.2, 'STICK TAPE CO', '#22252e', '#fff'], [-2.7, 'ICY POP', '#3aa7dc', '#0f2740'], [0, 'TOP CHEDDAR', '#ffb52e', '#3a2410'], [2.8, 'PUCK STOP', '#fff', '#c8323c'], [5.2, 'ZAMBRONI PIZZA', '#c8323c', '#fff']]) { const p = this.P(m, .72, zb), w = t.length * 8 + 12; B(p[0] - w / 2, p[1] - 9, w, 19, c1); text(x, t, p[0], p[1] - 4, c2, { al: 'c' }); }
    // ice
    B(0, base[1], W, H, '#dfeaf2'); for (let y = Math.round(base[1]); y < H; y++) { const z = 1.5 * 616 * this.k / (y - this.hz), v = clamp((zb - z) / 7, 0, 1); B(0, y, W, 1, `rgba(255,255,255,${(v * .5).toFixed(2)})`); }
    for (let i = 0; i < 46; i++) { const z = 3.4 + (i * 37 % 71) / 10, p = this.P(((i * 53 % 97) / 97 - .5) * z * 1.5, 0, z); B(p[0], p[1], 5 + i % 4 * 9, 1, i % 3 ? 'rgba(150,180,200,.45)' : 'rgba(255,255,255,.8)'); }
    for (const m of [-3, 0, 3]) for (let j = 0; j < 12; j++) { const p = this.P(m, 0, 9.6 - j * .42); B(p[0] - 16 + j, p[1], 32 - j * 2, 2, 'rgba(255,255,255,.35)'); }
    // crease and goal line
    const gl = this.P(0, 0, NET.d), cr = this.P(0, 0, 5.35); for (let y = Math.round(gl[1]); y <= cr[1]; y++) { const z = 1.5 * 616 * this.k / Math.max(1, y - this.hz), u = clamp((NET.d - z) / 1.65, 0, 1), w = 1.75 * Math.sqrt(1 - u * u) * 616 * this.k / z, c = this.ox - this.pan * 616 * this.k / z; B(c - w, y, w * 2, 1, '#8fc7ea'); B(c - w, y, 3, 1, '#d2343f'); B(c + w - 3, y, 3, 1, '#d2343f'); if (u > .985) B(c - w, y, w * 2, 1, '#d2343f'); } B(0, gl[1] - 1, W, 3, '#d2343f');
    // two teammates feeding pucks
    const ps = this.P(0, 0, 7.4), hS = Math.max(3, Math.round(ps[2] * 1.75 / 27)); const pas = [-1, 1].map(d => { const p = this.P(d * 2.15, 0, 7.4), f = skaterFrame(this.kits[0], 5 + d, d < 0 ? 1 : 3, s.side === d && s.feed > -.1 && s.feed < .3 && s.on ? 'swing' : 'g'); B(p[0] - 9 * hS, p[1] - 2, 18 * hS, 4, 'rgba(40,60,95,.22)'); x.drawImage(f, Math.round(p[0] - 15 * hS), Math.round(p[1] - 27 * hS), 30 * hS, 32 * hS); this.limb(p[0] - d * 4 * hS, p[1] - 12 * hS, p[0] - d * 12 * hS, p[1], hS, '#b9854a'); return [p[0] - d * 13 * hS, p[1]]; });
    // net: mesh, back frame, then the posts
    const n = NET.w, h = NET.h, z0 = NET.d, z1 = 8.05, bg = this.bulge > 0 ? Math.sin(this.bulge * 40) * .08 : 0, mc = 'rgba(255,255,255,.62)'; const a0 = this.P(-n, h, z0), a1 = this.P(n, 0, z0); B(a0[0], a0[1], a1[0] - a0[0], a1[1] - a0[1], 'rgba(40,50,75,.34)');
    for (let i = -8; i <= 8; i++) this.bar3([i / 8 * .8, 0, z1], [i / 8 * .8 + bg, .95, z1 - .2], .004, mc); for (let j = 0; j <= 8; j++) this.bar3([-.8, j * .115, z1], [.8, j * .115, z1], .004, mc);
    for (const d of [-1, 1]) { for (let j = 0; j <= 7; j++) this.bar3([d * n, j * h / 7, z0], [d * .8, j * .135, z1], .004, mc); for (let j = 1; j < 5; j++) this.bar3([d * lerp(n, .8, j / 5), 0, lerp(z0, z1, j / 5)], [d * lerp(n, .8, j / 5), lerp(h, .95, j / 5), lerp(z0, z1, j / 5)], .004, mc); } for (let i = -7; i <= 7; i++) this.bar3([i / 8 * n, h, z0], [i / 8 * .8, .95, z1], .004, mc);
    this.bar3([-.8, 0, z1], [.8, 0, z1], .05, '#e6e9ee'); for (const d of [-1, 1]) this.bar3([d * n, 0, z0], [d * .8, 0, z1], .05, '#a82833');
    for (const [w, c, o] of [[.085, '#17131c', 0], [.06, '#d2343f', 0], [.02, '#ff8a90', -.012]]) { for (const d of [-1, 1]) this.bar3([d * n + o, .0, z0], [d * n + o, h, z0], w, c); this.bar3([-n, h - o, z0], [n, h - o, z0], w, c); }
    const shot = s.shot, fly = shot && !shot.done; if (shot && shot.done) this.fpPuck(shot, 1);
    for (const q of s.tg) if (q.hp > 0) this.foam(q);
    // sight
    const [ax, ay, f] = this.P(s.sx, s.sy, z0);
    for (const b of this.bits) B(b.x, b.y, b.s, b.s, b.c);
    // your stick, gloves and the waiting puck
    const px = W / 2 + 26, py = H - 24; if (s.on && !s.ready && s.feed > 0) { const u = s.feed, p = pas[s.side < 0 ? 0 : 1], e = u * u * .75 + u * .25, r = lerp(3, 11, e); this.puck2(lerp(p[0], px, e), lerp(p[1], py, e), r); } else if (s.ready) this.puck2(px, py, 11);
    const pw = s.wind ? Math.min(1, s.pow * 1.5) : 0, sw = s.sw > 0 ? s.sw / .22 : 0, bx = px + 14 + pw * 74 - sw * 62, by = py + 2 - pw * 46 - sw * 34, gx = W / 2 + 92 + pw * 26 - sw * 20, gy = H - 14 - pw * 8;
    this.limb(gx + 50, gy + 40, gx, gy - 14, 12, '#17131c'); this.limb(gx + 6, gy + 6, bx + 6, by, 8, '#17131c'); this.limb(gx + 6, gy + 6, bx + 6, by, 5, '#d9a963'); this.limb(bx + 6, by, bx - 22, by + 3, 13, '#17131c'); this.limb(bx + 5, by, bx - 21, by + 3, 9, '#3b3346'); for (let i = 0; i < 3; i++) this.limb(bx - 2 - i * 7, by - 4, bx - 3 - i * 7, by + 5, 2, '#6b6476');
    const kit = this.kits[0]; this.limb(gx + 44, gy + 30, gx + 12, gy + 8, 30, '#17131c'); this.limb(gx + 44, gy + 30, gx + 14, gy + 9, 26, kit.j); this.limb(gx + 12, gy + 6, gx + 6, gy, 24, '#17131c'); this.limb(gx + 12, gy + 6, gx + 6, gy, 20, kit.p); this.limb(gx + 22, gy - 6, gx + 28, gy + 14, 4, kit.k);
    if (fly) this.fpPuck(shot, shot.t / shot.T); if (s.over) return;
    const on = s.tg.some(q => q.hp > 0 && hyp(q.x - s.sx, q.y - s.sy) < NET.r), c = on ? '#7ee081' : '#fff', g = 7 + (s.wind && s.pow > SWEET[1] ? 5 : 0); for (const [i, j, w, hh] of [[-g - 6, -1, 7, 2], [g, -1, 7, 2], [-1, -g - 6, 2, 7], [-1, g, 2, 7]]) { B(ax + i - 1, ay + j - 1, w + 2, hh + 2, '#17131c'); B(ax + i, ay + j, w, hh, c); } B(ax - 1, ay - 1, 2, 2, c);
    if (s.wind) { const mx = ax + (ax > W / 2 ? -38 : 28), my = ay - 30; B(mx - 2, my - 2, 12, 64, '#17131c'); B(mx, my, 8, 60, '#3b3346'); B(mx, my + 60 * (1 - SWEET[1]), 8, 60 * (SWEET[1] - SWEET[0]), '#2f9a5a'); B(mx, my, 8, 60 * (1 - SWEET[1]), '#8f2a2a'); B(mx - 3, my + 60 * (1 - s.pow) - 1, 14, 3, '#fff'); }
    if (this.msg) text(x, this.msg.t, W / 2, 54 * this.k - 6, this.msg.c, { al: 'c', sc: 1, sh: '#17131c' });
  }
  puck2(a, b, r) { const x = this.x; a = Math.round(a); b = Math.round(b); const h = Math.max(1, Math.round(r * .42)), t = Math.max(1, Math.round(r * .4)); const e = (y, c, k = 0) => { x.fillStyle = c; for (let j = -h; j <= h; j++) { const w = Math.round((r - k) * Math.sqrt(Math.max(0, 1 - j * j / (h * h + .5)))); x.fillRect(a - w, y + j, w * 2 + 1, 1); } }; e(b + t + 1, 'rgba(40,60,95,.25)'); for (let i = t; i > 0; i--) e(b + i, '#0c0b10'); e(b, '#3a3846', 0); }
  fpPuck(q, u) { const p = this.P(q.x, q.y, NET.d), z = lerp(1.35, NET.d, clamp(u, 0, 1)), w = (1 / 1.35 - 1 / z) / (1 / 1.35 - 1 / NET.d), k = lerp(11, 3.4, w); if (q.done) { if (q.r === 'target') return; const d = clamp((q.t - q.T) / .3, 0, 1), g = this.P(q.x, 0, q.r === 'wide' ? 10 : 7.8); return this.puck2(lerp(p[0], g[0], d), lerp(p[1], g[1], d * d), 3); } this.puck2(lerp(this.W / 2 + 26, p[0], w), lerp(this.H - 24, p[1], w), k); }
  foam(q) { const [a, b, f] = this.P(q.x, q.y, NET.d), r = NET.r * f | 0; this.disc(a + 2, b + 2, r, 'rgba(23,19,28,.4)'); this.disc(a, b, r, '#17131c'); this.disc(a, b, r - 1, '#f29a12'); this.disc(a - 1, b - 1, r - 2, '#ffd23f'); this.disc(a, b, r * .62 | 0, '#d2343f'); this.disc(a, b, r * .36 | 0, '#fff4d8'); const x = this.x; x.fillStyle = '#f29a12'; for (const [i, j, w] of [[-.72, -.3, 3], [.55, -.6, 3], [.3, .7, 2], [-.5, .62, 3]]) x.fillRect(a + i * r | 0, b + j * r | 0, w, w); if (q.hp === 1) { this.limb(a - r * .7, b - r * .5, a, b + 1, 2, '#17131c'); this.limb(a, b, a + r * .3, b - r * .8, 2, '#17131c'); this.limb(a, b, a + r * .5, b + r * .7, 2, '#17131c'); } }
}
