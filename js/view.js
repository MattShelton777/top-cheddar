// Draws a match. Everything on screen comes from snapshots, so live play and replays share one path.
import { R, DT, SLOTS } from './match.js';
import { clamp, lerp, hyp, angDiff, sign } from './util.js';
import { text, skaterFrame, goalieFrame, buildRink, drawNet, SK, RM, mk, shade, lum, logo, colorGap } from './art.js';
import { audio } from './audio.js';

let kid = 0;
export function makeKits(home, away) {
  const h = { id: 'h' + (++kid), j: home.c1, k: home.c2, p: shade(home.c1, -.55), h: shade(home.c1, -.15), s: home.c1, c: home.c2 };
  const a = { id: 'a' + kid, j: '#f3f1ea', k: away.c1, p: lum(away.c1) > .6 ? shade(away.c1, -.45) : away.c1, h: colorGap(away.c1, home.c1) < 90 ? '#f3f1ea' : away.c1, s: '#f3f1ea', c: away.c2 };
  if (lum(home.c1) > .72) { h.j = shade(home.c1, -.25); }
  return [h, a];
}
const PHASE = ['a', 'g', 'b', 'g'];
export class View {
  constructor(cv, m, o) {
    this.cv = cv; this.x = cv.getContext('2d', { alpha: false }); this.m = m; this.o = o;
    this.home = o.homeIdx; const H = o.meta[this.home], A = o.meta[1 - this.home]; const k = makeKits(H, A);
    this.kits = this.home === 0 ? [k[0], k[1]] : [k[1], k[0]]; this.rink = buildRink(...(o.rink || [H, A]), o.crowd ?? .8);
    this.marks = mk(R.L * 2, R.W * 2); this.mx = this.marks.getContext('2d');
    this.cam = { x: 0, y: 0, shake: 0 }; this.parts = []; this.ban = null; this.buf = []; this.rep = null; this.cheer = 0; this.excite = .35; this.time = 0; this.hold = 0; this.trail = []; this.zam = null; this.fade = 1;
    this.snap = this.take(); this.prevSnap = this.snap; this.floats = []; this.seq = 0; this.warm = null; this.snow = o.outdoor ? Array.from({ length: 90 }, () => [Math.random(), Math.random(), .5 + Math.random()]) : null;
  }
  resize(W, H, ins) {
    this.W = W; this.H = H; this.ins = ins; this.x.imageSmoothingEnabled = false; const L = this.o.left, r = Math.max(ins.r, 4), l = Math.max(ins.l, 4); const fx = v => L ? W - v : v; const E = L ? l : r; const b = Math.max(0, ins.b - 6);
    this.layout = { W, H, shoot: { x: fx(W - E - 31), y: H - b - 34, r: 25 }, pass: { x: fx(W - E - 83), y: H - b - 26, r: 21 }, turbo: { x: fx(W - E - 27), y: H - b - 87, r: 19 }, ...(this.m.manual ? { swap: { x: fx(W - E - 79), y: H - b - 76, r: 18 } } : {}), pause: { x: W - r - 12, y: 14, r: 9 }, stick: { x: fx(l + 52), y: H - b - 52 } };
  }
  take() {
    const m = this.m, f = (s, i) => ({ r: s, x: s.x, y: s.y, f: s.face, st: s.stride, dn: s.down, sw: s.swing, wd: s.winding, wv: s.wind, v: hyp(s.vx, s.vy), chk: s.chk, pk: s.poke, jb: s.jab > 0, dk: s.dekeT > 0 });
    return { s: m.sk.map(f), g: m.g.map(g => ({ r: g, x: g.x, y: g.y, f: g.face, sv: g.save, sd: g.saveDir, h: g.hold, dn: g.down, out: g.out })), p: [m.puck.x, m.puck.y, m.puck.z], c: m.car, u: m.ctl, st: m.state, w: m.state === 'goal' ? m.log.at(-1)?.t : -1, t: m.time };
  }
  record() { this.prevSnap = this.snap; this.snap = this.take(); this.buf.push(this.snap); this.seq++; if (this.buf.length > 300) this.buf.shift(); this.fxStep(); }
  banner(t, sub = '', col = '#fff', life = 1.3, big = 2) { this.ban = { t, sub, col, life, max: life, big }; }
  spark(x, y, n, col, v = 60, up = 40, life = .5) { for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, q = Math.random() * v; this.parts.push({ x, y, z: 2 + Math.random() * 4, vx: Math.cos(a) * q, vy: Math.sin(a) * q * .7, vz: Math.random() * up, l: life * (.5 + Math.random()), col: Array.isArray(col) ? col[Math.random() * col.length | 0] : col }); } if (this.parts.length > 260) this.parts.splice(0, this.parts.length - 260); }
  fxStep() {
    const m = this.m;
    for (const s of m.sk) { const v = hyp(s.vx, s.vy); if (s.down <= 0 && v > 40) { const turn = Math.abs(angDiff(Math.atan2(s.vy, s.vx), s.face)); if (turn > .9 && Math.random() < .5) this.spark(s.x, s.y, 1, '#ffffff', 40, 26, .3); if (Math.random() < .5) { this.mx.fillStyle = 'rgba(120,150,175,.16)'; this.mx.fillRect(s.x + R.L + (Math.random() * 4 - 2) | 0, s.y + R.W | 0, 2, 1); } } if (s.turbo && v > 100 && Math.random() < .35) this.spark(s.x - s.vx * .04, s.y - s.vy * .04, 1, '#cfe6f5', 14, 12, .28); }
    const p = m.puck; this.trail.push([p.x, p.y, p.z, hyp(p.vx, p.vy) > 190 && !m.car]); if (this.trail.length > 9) this.trail.shift();
  }
  name(p) { return p.name.split(' ').slice(1).join(' ').toUpperCase() || p.name.toUpperCase(); }
  on(e) {      // sound and spectacle for engine events
    const m = this.m, U = m.user; const near = e => clamp(1 - Math.abs((e.x ?? m.puck.x) - this.cam.x) / 420, .35, 1);
    switch (e.type) {
      case 'pass': audio.play('pass', .8); break;
      case 'take': if (e.turnover || !m.car) audio.play('take'); break;
      case 'shot': audio.play('shot', e.charge); this.excite = Math.min(1, this.excite + .12); if (e.oneT && e.s.t === U) this.banner('ONE-TIMER!', '', '#ffd23f', .7, 1); if (e.charge > .6) this.cam.shake = 1.5; break;
      case 'boards': audio.play('boards', clamp(e.v / 260, .2, 1)); if (e.v > 150) this.spark(e.x, e.y, 3, '#fff', 40, 30, .3); break;
      case 'post': audio.play('post'); this.banner('PING!', 'Off the iron', '#ff6a72', .9, 2); this.excite = 1; this.cam.shake = 2; break;
      case 'save': audio.play('save'); this.excite = Math.min(1, this.excite + .2); if (e.big) this.banner(e.g.t === U ? 'BIG SAVE!' : 'ROBBED!', this.name(e.g.p), e.g.t === U ? '#7ee081' : '#ff8d7a', .8, 1); break;
      case 'glove': audio.play('glove'); break;
      case 'hit': audio.play('hit', e.big ? 1 : .7); this.spark(e.x, e.y, e.big ? 16 : 9, ['#fff', '#ffe08a', '#cfe6f5'], 95, 80, .5); this.cam.shake = e.big ? 5 : 2.5; this.hold = e.big ? .075 : .035; this.excite = Math.min(1, this.excite + .15); if (e.big) this.floats.push({ x: e.x, y: e.y - 26, t: 'BOOM!', l: .8, c: '#ffd23f' }); break;
      case 'bump': audio.play('boards', .35); break; case 'swap': audio.play('tap', .5); break; case 'jab': audio.play('lunge'); break; case 'poke': audio.play('poke'); if (e.jab) { this.spark(m.puck.x, m.puck.y, 6, ['#fff', '#cfe6f5'], 60, 40, .35); this.floats.push({ x: m.puck.x, y: m.puck.y - 22, t: 'POKED!', l: .6, c: '#7ee081' }); } break; case 'steal': audio.play('poke', .7); break; case 'deke': audio.play('deke'); break; case 'lunge': audio.play('lunge'); break; case 'block': audio.play('save', .6); break;
      case 'drop': audio.play('drop'); break;
      case 'whistle': audio.play('whistle'); break; case 'horn': audio.play('horn'); break;
      case 'foWin': if (U >= 0) { const w = e.t === U; if (e.user === -.3) this.banner('TOO EARLY', w ? 'Won it anyway' : 'Faceoff lost', w ? '#7ee081' : '#ff8d7a', .8, 1); else if (e.user > .3) this.banner(w ? 'CLEAN WIN!' : 'TIED UP', '', w ? '#7ee081' : '#ffd23f', .7, 1); else this.banner(w ? 'FACEOFF WON' : 'FACEOFF LOST', '', w ? '#7ee081' : '#ff8d7a', .7, 1); } break;
      case 'freeze': this.banner('COVERED', this.name(e.g.p), '#fff', .9, 1); break;
      case 'offside': this.banner('OFFSIDE', '', '#ffd23f', 1.1); break; case 'icing': this.banner('ICING', '', '#ffd23f', 1.1); break;
      case 'penalty': this.banner('PENALTY', this.name(e.s.p) + ' - ' + e.why.toUpperCase(), e.s.t === U ? '#ff8d7a' : '#ffd23f', 1.7); break;
      case 'penOver': this.banner('FULL STRENGTH', '', '#fff', .8, 1); break;
      case 'pull': if (e.on) { audio.play('organ'); this.banner(e.t === U ? 'GOALIE PULLED' : 'THEIR NET IS EMPTY!', 'EXTRA ATTACKER', '#ffd23f', 1.4, 1); } break;
      case 'goal': { this.goalSeq = this.seq; const good = U < 0 || e.t === U; audio.play(e.t === this.home || good ? 'goal' : 'against'); this.cheer = e.t === this.home ? 4 : good ? 2 : 0; this.excite = 1; this.cam.shake = 5; const M = this.o.meta[e.t]; this.spark((e.t ? -1 : 1) * R.GL, 0, 70, [M.c1, M.c2, '#fff', '#ffd23f'], 150, 150, 1.4); this.flash = .5; break; }
    }
  }
  // about two seconds up to the goal, slowing down for the shot, and out just after it goes in
  startReplay() { const g = this.buf.length - (this.seq - (this.goalSeq || this.seq)), b = this.buf.slice(Math.max(0, g - 118), g + 26); if (b.length < 50) return false; this.rep = { b, i: 0, slow: b.length - 26 - 48 }; return true; }
  *warmer() { for (const s of [...this.m.teams[0].lines, ...this.m.teams[1].lines].flatMap((l, i) => [...l.F, ...l.D].map(p => [p, i < this.m.teams[0].lines.length ? 0 : 1]))) for (let d = 0; d < 8; d++) { for (const p of ['g', 'a', 'b', 'down', 'cel', 'wind', 'swing']) skaterFrame(this.kits[s[1]], s[0].look || 0, d, p); yield; } for (const t of [0, 1]) for (const p of ['ready', 'hold', 'up', 'dn', 'fly']) { goalieFrame(this.kits[t], this.m.teams[t].G.look || 0, t === 0, p); yield; } }
  prewarm(ms) { this.warm ||= this.warmer(); const t = performance.now(); while (performance.now() - t < ms) if (this.warm.next().done) return true; return false; }
  update(dt) {
    this.time += dt; this.cheer = Math.max(0, this.cheer - dt); this.excite = lerp(this.excite, .3, dt * .35); this.cam.shake *= Math.exp(-dt * 7); this.flash = Math.max(0, (this.flash || 0) - dt); this.fade = Math.max(0, this.fade - dt * 2);
    const m = this.m; const dz = Math.max(0, Math.abs(m.puck.x) - 130) / 150; audio.crowd(m.state === 'play' ? clamp(this.excite + dz * .35, 0, 1) : this.cheer > 0 ? 1.4 : this.excite * .7);
    for (const p of this.parts) { p.l -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.vz -= 190 * dt; if (p.z < 0) { p.z = 0; p.vx *= .8; p.vy *= .8; } } this.parts = this.parts.filter(p => p.l > 0);
    if (this.ban && (this.ban.life -= dt) <= 0) this.ban = null; for (const f of this.floats) { f.l -= dt; f.y -= 14 * dt; } this.floats = this.floats.filter(f => f.l > 0);
    if (this.zam) { this.zam.x += dt * 95 * this.zam.d; const z = this.zam; this.mx.clearRect(z.x + R.L - 14, z.y + R.W - 26, 28, 40); if (Math.abs(z.x) > R.L + 20) { z.d *= -1; z.y += 38; if (z.y > R.W) z.y = -R.W + 25; } }
  }
  follow(px, py, vx, dt) {
    const c = this.cam, lim = Math.max(0, R.L + RM.x - this.W / 2); const tx = clamp(px + clamp(vx * .28, -46, 46), -lim, lim); const up = -R.W - 46 + this.H / 2, dn = R.W + 34 - this.H / 2; const ty = up > dn ? (up + dn) / 2 : clamp(py * .55 - 6, up, dn);
    const k = 1 - Math.exp(-dt * 5.5); c.x += (tx - c.x) * k; c.y += (ty - c.y) * (1 - Math.exp(-dt * 4));
  }
  draw(alpha, dt) {
    const x = this.x, m = this.m; let S = this.snap, P = this.prevSnap, al = alpha; let rep = this.rep;
    if (rep) { const i = Math.min(rep.b.length - 1, Math.floor(rep.i)); S = rep.b[Math.min(i + 1, rep.b.length - 1)]; P = rep.b[i]; al = rep.i - i; }
    const same = P.s.length === S.s.length && P.s.every((q, i) => q.r === S.s[i].r); if (!same) P = S; const L = (a, b) => Math.abs(a - b) > 40 ? b : a + (b - a) * al;
    const px = L(P.p[0], S.p[0]), py = L(P.p[1], S.p[1]), pz = L(P.p[2], S.p[2]);
    const u = m.ctl; this.follow(this.zam ? 0 : px, this.zam ? 0 : py, rep ? 0 : (m.car || m.puck).vx, dt);
    const sh = this.cam.shake; const ox = Math.round(this.W / 2 - this.cam.x + (Math.random() - .5) * sh), oy = Math.round(this.H / 2 - this.cam.y + (Math.random() - .5) * sh); const X = v => Math.round(v + ox), Y = v => Math.round(v + oy);
    x.fillStyle = '#17131c'; x.fillRect(0, 0, this.W, this.H); const K = this.rink; x.drawImage(K.ice, ox - K.CX, oy - K.CY);
    const up = this.cheer > 0 ? Math.floor(this.time * 6) % 2 : this.excite > .75 ? Math.floor(this.time * 3) % 2 : 0; x.drawImage(up ? K.f2 : K.f1, ox - K.CX, oy - K.CY); x.drawImage(this.marks, ox - R.L, oy - R.W);
    // aim helpers sit on the ice, under the players
    const d = m.user === 1 ? -1 : 1; const mine = !rep && u && m.state !== 'goal' && m.user >= 0 && (m.state === 'play' || m.state === 'shootout' || m.state === 'faceoff');
    if (mine) {
      const cx = X(u.x), cy = Y(u.y); this.ellipse(cx, cy, 11, 6, '#ffd23f'); if (m.car === u && u.winding) { const a = m.userAim(u, m.inp); x.fillStyle = 'rgba(210,52,63,.55)'; const n = 26, gx = d * R.GL; for (let i = 2; i < n; i++) if ((i + (this.time * 14 | 0)) % 3) x.fillRect(X(lerp(px, gx, i / n)), Y(lerp(py, a.y, i / n)), 2, 1); }
      if (m.car === u && m.state === 'play') { const t = m.passTarget(u, m.inp); if (t) { this.ellipse(X(t.x), Y(t.y), 9, 5, 'rgba(45,98,196,.8)'); } }
    }
    // everything that stands up, sorted by depth
    this.ground?.(X, Y); const D = []; this.extra?.(D, X, Y); S.s.forEach((q, i) => { const o = P.s[i] || q; D.push([L(o.y, q.y), () => this.skater(q, X(L(o.x, q.x)), Y(L(o.y, q.y)), S)]); }); S.g.forEach((q, i) => { if (q.out) return; const o = P.g[i] || q; D.push([L(o.y, q.y), () => this.goalie(q, X(L(o.x, q.x)), Y(L(o.y, q.y)))]); });
    for (const s of [1, -1]) { D.push([-R.GM - 1, () => drawNet(x, X(s * R.GL), Y(0), s, true)]); D.push([R.GM + 1, () => drawNet(x, X(s * R.GL), Y(0), s, false)]); }
    if (m.state === 'faceoff' && !rep) D.push([m.fo.y - 6, () => this.ref(X(m.fo.x), Y(m.fo.y - 15), m.t < m.fo.drop)]); if (this.zam) D.push([this.zam.y, () => this.zamboni(X(this.zam.x), Y(this.zam.y), this.zam.d)]);
    const held = m.state === 'faceoff' && m.t < m.fo.drop && !rep;
    D.push([py + .5, () => { const zz = held ? 13 : pz; if (!rep) this.trail.forEach((t, i) => { if (t[3]) { x.fillStyle = `rgba(23,21,28,${i * .035})`; x.fillRect(X(t[0]) - 1, Y(t[1] - t[2]) - 1, 3, 2); } }); x.fillStyle = 'rgba(30,40,70,.35)'; x.fillRect(X(px) - 2, Y(py), 4, 2); x.fillStyle = '#0c0b10'; x.fillRect(X(px) - 2, Y(py - zz) - 2, 5, 3); x.fillRect(X(px) - 1, Y(py - zz) - 3, 3, 5); x.fillStyle = '#4c4a58'; x.fillRect(X(px) - 1, Y(py - zz) - 2, 2, 1); }]);
    D.sort((a, b) => a[0] - b[0]); for (const q of D) q[1]();
    for (const p of this.parts) { x.globalAlpha = clamp(p.l * 3, 0, 1); x.fillStyle = p.col; x.fillRect(X(p.x), Y(p.y - p.z), 2, 2); } x.globalAlpha = 1;
    if (mine) this.markers(u, X, Y, d); for (const f of this.floats) text(x, f.t, X(f.x), Y(f.y), f.c, { al: 'c', sh: '#17151c' });
    if (this.flash > 0 && Math.floor(this.time * 14) % 2) { x.fillStyle = 'rgba(255,70,60,.20)'; x.fillRect(0, 0, this.W, this.H); }
    if (this.snow) { x.fillStyle = 'rgba(40,60,110,.10)'; x.fillRect(0, 0, this.W, this.H); x.fillStyle = '#ffffff'; for (const f of this.snow) { const sx = (((f[0] * 1.3 + Math.sin(this.time * .6 + f[1] * 9) * .02 + this.time * .03 * f[2]) * this.W - this.cam.x * .4 * f[2]) % this.W + this.W) % this.W, sy = ((f[1] + this.time * .11 * f[2]) % 1) * this.H; x.fillRect(sx | 0, sy | 0, f[2] > 1.1 ? 2 : 1, f[2] > 1.1 ? 2 : 1); } }
    if (rep) { x.fillStyle = '#17131c'; x.fillRect(0, 0, this.W, 20); x.fillRect(0, this.H - 20, this.W, 20); if (Math.floor(this.time * 2) % 2) text(x, 'REPLAY', this.W / 2, 7, '#ffd23f', { al: 'c' }); text(x, 'TAP TO SKIP', this.W / 2, this.H - 13, '#9a93a8', { al: 'c' }); return; }
    this.hud(); if (this.fade > 0) { x.fillStyle = `rgba(23,19,28,${this.fade})`; x.fillRect(0, 0, this.W, this.H); }
  }
  ellipse(cx, cy, a, b, col) { const x = this.x; x.fillStyle = col; for (let i = 0; i < 40; i++) { const t = i / 40 * 6.283; x.fillRect(Math.round(cx + Math.cos(t) * a), Math.round(cy + Math.sin(t) * b), 1, 1); } }
  shadow(cx, cy, w) { const x = this.x; x.fillStyle = 'rgba(40,60,95,.22)'; x.fillRect(cx - w, cy - 1, w * 2, 3); x.fillRect(cx - w + 2, cy - 2, w * 2 - 4, 5); }
  skater(q, X, Y, S) {
    const x = this.x, s = q.r, kit = this.kits[s.t]; const dir = ((Math.round(q.f / (Math.PI / 4)) % 8) + 8) % 8; const cel = S.st === 'goal' && S.w === s.t && q.dn <= 0;
    const pose = q.dn > 0 ? 'down' : cel ? 'cel' : q.wd ? 'wind' : q.sw > .12 ? 'swing' : q.v > 16 ? PHASE[Math.floor(q.st / 11) % 4] : 'g';
    const f = skaterFrame(kit, s.p.look || 0, dir, pose); this.shadow(X, Y, q.dn > 0 ? 12 : 7); const hop = cel ? Math.abs(Math.sin(this.time * 9 + s.seed * 6)) * 4 | 0 : 0;
    x.save(); x.globalAlpha = .10; x.translate(X, Y + 2); x.scale(1, -.7); x.drawImage(f, -SK.OX, -SK.OY); x.restore();
    const back = dir >= 5; if (q.dn <= 0 && back) this.stick(q, X, Y - hop, cel); x.drawImage(f, X - SK.OX, Y - SK.OY - hop); if (q.dn <= 0 && !back) this.stick(q, X, Y - hop, cel); else if (q.dn > 0) this.line(X - 4, Y + 3, X + 13, Y + 4, '#7a5530');
    if (q.dn > .2) { const t = this.time * 5; for (let i = 0; i < 3; i++) { x.fillStyle = '#ffd23f'; x.fillRect(Math.round(X + 7 + Math.cos(t + i * 2.1) * 6), Math.round(Y - 12 + Math.sin(t + i * 2.1) * 2), 2, 2); } }
  }
  line(a, b, c, d, col) { const x = this.x; x.fillStyle = col; const n = Math.max(Math.abs(c - a), Math.abs(d - b), 1); for (let i = 0; i <= n; i++) x.fillRect(Math.round(a + (c - a) * i / n), Math.round(b + (d - b) * i / n), 1, 1); }
  stick(q, X, Y, cel) {
    let a = q.f, up = 0, r = 11; if (cel) { this.line(X + 6, Y - 26, X + 12, Y - 40, '#7a5530'); return; }
    if (q.wd) { a += 2.3 * Math.min(1, q.wv * 2 + .3); up = 9 * Math.min(1, q.wv * 2 + .3); } else if (q.sw > 0) { a += (q.sw - .15) * 7; } else if (q.jb) r = 23; else if (q.pk > 0) r = 15; if (q.dk) a += Math.sin(this.time * 22) * .7; if (q.chk > 0) { a += 1.2; up = 6; }
    const hx = X + Math.cos(q.f) * 4, hy = Y - 12, bx = X + Math.cos(a) * r, by = Y + Math.sin(a) * r * .95 - up; this.line(hx, hy, bx, by, '#6b4522'); this.line(hx, hy - 1, bx, by - 1, '#d9a963'); const s = Math.cos(a) >= 0 ? 1 : -1; const x = this.x; x.fillStyle = '#17151c'; x.fillRect(Math.round(bx) - (s < 0 ? 3 : 0), Math.round(by) - 1, 4, 2);
  }
  goalie(q, X, Y) {
    const g = q.r, right = g.t === 0; let pose = 'ready'; if (q.h > 0) pose = 'hold'; else if (q.sv > 0) pose = Math.abs(q.sd) && q.sv > .05 ? (q.sd < 0 ? 'up' : 'dn') : 'fly'; else if (q.dn > 0) pose = 'fly';
    this.shadow(X, Y, 9); this.x.drawImage(goalieFrame(this.kits[g.t], g.p.look || 0, right, pose), X - (right ? 20 : 24), Y - 34);
  }
  ref(X, Y, hold) { const x = this.x, r = (a, b, w, h, c) => { x.fillStyle = c; x.fillRect(X + a, Y + b, w, h); }; this.shadow(X, Y, 6); r(-4, -2, 3, 2, '#111'); r(1, -2, 3, 2, '#111'); r(-4, -10, 8, 8, '#17151c'); r(-5, -20, 10, 10, '#f4f4f4'); for (let i = -4; i < 5; i += 3) r(i, -20, 1, 10, '#17151c'); r(-3, -26, 6, 6, '#e9b98c'); r(-4, -28, 8, 3, '#17151c'); if (hold) r(-1, -14, 3, 7, '#f4f4f4'); else r(-7, -18, 3, 7, '#f4f4f4'); }
  zamboni(X, Y, d) { const x = this.x, r = (a, b, w, h, c) => { x.fillStyle = c; x.fillRect(X + (d > 0 ? a : -a - w), Y + b, w, h); }; this.shadow(X, Y, 22); r(-22, -18, 44, 16, '#17151c'); r(-21, -17, 42, 13, '#ffb52e'); r(-21, -24, 24, 8, '#f4f5f7'); r(4, -17, 17, 6, '#ffd98a'); r(6, -26, 7, 9, '#c8323c'); r(7, -31, 5, 5, '#e9b98c'); r(6, -33, 7, 2, '#17151c'); r(-16, -5, 8, 7, '#17151c'); r(8, -5, 8, 7, '#17151c'); r(-14, -3, 4, 3, '#888'); r(10, -3, 4, 3, '#888'); r(-27, -5, 7, 6, '#8fa3b5'); }
  markers(u, X, Y, d) {
    const x = this.x, m = this.m, cx = X(u.x), cy = Y(u.y) - 32 + Math.round(Math.sin(this.time * 7)); x.fillStyle = '#17151c'; x.fillRect(cx - 5, cy - 3, 11, 4); x.fillRect(cx - 3, cy + 1, 7, 2); x.fillRect(cx - 1, cy + 3, 3, 2); x.fillStyle = '#ffd23f'; x.fillRect(cx - 4, cy - 2, 9, 2); x.fillRect(cx - 2, cy, 5, 2); x.fillRect(cx, cy + 2, 1, 2);
    const sw = m.time - (m.swA ?? -9); if (sw >= 0 && sw < .3) this.ellipse(cx, Y(u.y), 24 - sw * 40, 15 - sw * 25, '#ffd23f');   // you were just switched to him
    if (u.winding) { const w = 22; x.fillStyle = '#17151c'; x.fillRect(cx - 12, cy - 11, w + 2, 6); x.fillStyle = u.wind > .85 ? '#ff5a4f' : u.wind > .45 ? '#ffd23f' : '#fff'; x.fillRect(cx - 11, cy - 10, Math.round(w * u.wind), 4); }
    if ((m.car === u && u.winding) || (m.recv && m.recv.s === u && !m.car && Math.abs(u.x * d) > 0 && u.x * d > 90)) { const a = m.userAim(u, m.inp), gx = X(d * R.GL), gy = Y(a.y) - 5; const c = Math.floor(this.time * 10) % 2 ? '#fff' : '#ff5a4f'; for (const [i, j, w, h] of [[-6, -1, 4, 2], [3, -1, 4, 2], [-1, -6, 2, 4], [-1, 3, 2, 4]]) { x.fillStyle = '#17151c'; x.fillRect(gx + i - 1, gy + j - 1, w + 2, h + 2); x.fillStyle = c; x.fillRect(gx + i, gy + j, w, h); } }
    // teammates and the puck when they are off the screen
    if (m.state === 'play') for (const s of m.sk) if (s.t === m.user && s !== u) { const sx = X(s.x); if (sx < 2 || sx > this.W - 2) { const l = sx < 2, yy = clamp(Y(s.y) - 10, 26, this.H - 10), xx = l ? this.ins.l + 3 : this.W - this.ins.r - 6; x.fillStyle = '#17151c'; x.fillRect(xx - 1, yy - 3, 6, 7); x.fillStyle = '#5aa0ff'; for (let i = 0; i < 3; i++) x.fillRect(l ? xx + i : xx + 3 - i, yy - i, 1, 1 + i * 2); } }
  }
  hud() {
    const x = this.x, m = this.m, W = this.W, c = W / 2 | 0, M = this.o.meta; const w = 232, y = 3, L = c - w / 2; const so = m.so;
    x.fillStyle = '#17131c'; x.fillRect(L - 2, y - 2, w + 4, 20); x.fillStyle = '#3b3346'; x.fillRect(L, y, w, 16);
    const [a, b] = [0, 1]; const side = (t, bx, al) => { const T = M[t]; x.fillStyle = T.c1; x.fillRect(bx, y, 56, 16); x.fillStyle = T.c2; x.fillRect(bx, y + 14, 56, 2); const ink = lum(T.c1) > .55 ? '#17131c' : '#fff'; x.drawImage(logo(T, 16), al ? bx + 39 : bx + 1, y - 1); text(x, T.abbr, al ? bx + 13 : bx + 19, y + 4, ink); }; side(a, L, 0); side(b, L + w - 56, 1);
    text(x, m.score[0], L + 68, y + 4, '#fff', { al: 'c' }); text(x, m.score[1], L + w - 67, y + 4, '#fff', { al: 'c' });
    const s = Math.ceil(m.clock), tm = so ? 'SO' : `${s / 60 | 0}:${String(s % 60).padStart(2, '0')}`, per = so ? '' : m.period > 3 ? 'OT' : 'P' + m.period; x.fillStyle = '#17131c'; x.fillRect(c - 36, y, 72, 16); if (so) text(x, 'SHOOT', c, y + 4, '#ffd23f', { al: 'c' }); else if (this.o.practice) text(x, 'DRILL', c, y + 4, '#ffd23f', { al: 'c' }); else { text(x, tm, c + 12, y + 4, m.clock < 10 && Math.floor(this.time * 3) % 2 ? '#ff5a4f' : '#ffd23f', { al: 'c' }); text(x, per, c - 32, y + 4, '#9a93a8', { sp: 7 }); }
    if (!so && !this.o.practice) { const q = Math.round(m.mom * 34); x.fillStyle = '#17131c'; x.fillRect(c - 36, y + 17, 72, 4); x.fillStyle = q > 0 ? '#7ee081' : '#ff5a4f'; x.fillRect(q > 0 ? c : c + q, y + 18, Math.abs(q), 2); x.fillStyle = '#fff'; x.fillRect(c, y + 17, 1, 4); }
    if (so) { for (const t of [0, 1]) so.marks[t].slice(-5).forEach((v, i) => { x.fillStyle = v ? '#7ee081' : '#ff5a4f'; x.fillRect((t ? L + w - 54 : L + 4) + i * 10, y + 20, 7, 5); }); }
    else { const p0 = m.pen[0].length, p1 = m.pen[1].length; if (p0 !== p1) { const t = p0 < p1 ? 0 : 1, q = Math.ceil(m.pen[1 - t][0].left); const bx = t ? L + w - 74 : L; x.fillStyle = '#ffd23f'; x.fillRect(bx, y + 18, 74, 11); text(x, `PP 0:${String(q).padStart(2, '0')}`, bx + 37, y + 20, '#17131c', { al: 'c' }); } }
    // who you are skating as
    const u = m.ctl; if (u && m.user >= 0 && m.state !== 'over' && !this.zam) { const nx = this.o.left ? W - this.ins.r - 34 : this.ins.l + 6, al = this.o.left ? 'r' : 'l'; const n = `${u.p.num} ${this.name(u.p)}`.slice(0, Math.max(6, Math.floor((W / 2 - 122 - this.ins.l) / 8))); x.fillStyle = 'rgba(23,19,28,.86)'; const nw = n.length * 8 + 6; x.fillRect(al === 'r' ? nx - nw + 3 : nx - 3, 3, nw, 21); text(x, n, nx, 6, '#fff', { al }); const bx = this.o.left ? nx - 62 : nx; x.fillStyle = '#17131c'; x.fillRect(bx - 1, 17, 64, 6); x.fillStyle = '#3b3346'; x.fillRect(bx, 18, 62, 4); x.fillStyle = u.en > .5 ? '#7ee081' : u.en > .22 ? '#ffd23f' : '#ff5a4f'; x.fillRect(bx, 18, Math.round(62 * u.en), 4); }
    if (this.ban && this.ban.big < 2) { const B = this.ban, t = B.t + (B.sub ? '  ' + B.sub : ''), tw = t.length * 8 + 14; x.fillStyle = 'rgba(23,19,28,.86)'; x.fillRect(c - tw / 2 | 0, 27, tw, 14); text(x, t, c, 30, B.col, { al: 'c' }); }
    else if (this.ban) { const B = this.ban, t = B.max - B.life, sl = t < .1 ? (1 - t / .1) * 60 : B.life < .1 ? -(1 - B.life / .1) * 60 : 0, by = 48, h = B.big * 9 + (B.sub ? 12 : 0) + 10; x.fillStyle = 'rgba(23,19,28,.82)'; x.fillRect(0, by - 5, W, h); x.fillStyle = B.col; x.fillRect(0, by - 6, W, 1); x.fillRect(0, by - 5 + h, W, 1); text(x, B.t, c + sl, by, B.col, { al: 'c', sc: B.big, sh: '#17131c' }); if (B.sub) text(x, B.sub, c - sl, by + B.big * 9 + 2, '#e8e4f0', { al: 'c' }); }
    if (m.user >= 0 && this.o.showPad !== false && !this.zam && m.state !== 'over') this.pad();
  }
  pad() {
    const x = this.x, m = this.m, u = m.ctl; const has = m.car && m.car === u, fly = m.recv && m.recv.s === u && !m.car, gh = m.user >= 0 && m.g[m.user].hold > 0;
    const def = m.state === 'shootout' && !u; const lab = m.state === 'faceoff' ? { shoot: '', pass: 'DRAW', turbo: '' } : gh ? { shoot: 'COVER', pass: 'PASS', turbo: '' } : has ? { shoot: 'SHOOT', pass: m.state === 'shootout' ? '' : 'PASS', turbo: 'DEKE' } : fly ? { shoot: '1-TIME', pass: '', turbo: '' } : def ? { shoot: '', pass: '', turbo: '' } : { shoot: 'HIT', pass: 'POKE', turbo: 'BURST', swap: 'SWAP' };
    this.buttons(lab); this.stickPause();
    if (m.state === 'faceoff' && this.o.hints) text(x, m.t < m.fo.drop ? 'WAIT FOR THE DROP...' : 'PASS!', this.W / 2, this.H - 40, m.t < m.fo.drop ? '#fff' : '#ffd23f', { al: 'c', sh: '#17131c' });
  }
  buttons(lab) {
    const x = this.x, L = this.layout, I = this.o.input, col = { shoot: '#d2343f', pass: '#2d62c4', turbo: '#e59a1b', swap: '#1f7a4d' };
    if (I.used !== 'key') for (const k of ['shoot', 'pass', 'turbo', 'swap']) if (L[k]) { const b = L[k], on = I[k], t = lab[k]; x.globalAlpha = t ? (on ? .95 : .62) : .16; this.disc(b.x, b.y, b.r, '#17131c'); this.disc(b.x, b.y - (on ? 0 : 2), b.r - 2, col[k]); x.globalAlpha = t ? .95 : 0; if (t) text(x, t, b.x + 1, b.y - 5 + (on ? 2 : 0), '#fff', { al: 'c', sp: t.length > 5 ? 7 : 8, sh: '#17131c' }); }
    x.globalAlpha = 1;
  }
  stickPause() {
    const x = this.x, L = this.layout, I = this.o.input, s = I.stick; if (I.used !== 'key') { const bx = s ? s.ox : L.stick.x, by = s ? s.oy : L.stick.y; x.globalAlpha = s ? .5 : .28; this.ringP(bx, by, I.R, '#17131c'); this.ringP(bx, by, I.R - 1, '#ffffff'); x.globalAlpha = s ? .8 : .35; let kx = bx, ky = by; if (s) { const dx = s.x - s.ox, dy = s.y - s.oy, dd = hyp(dx, dy) || 1, q = Math.min(dd, I.R); kx += dx / dd * q; ky += dy / dd * q; } this.disc(kx, ky, 11, '#17131c'); this.disc(kx, ky - 1, 9, '#f4f5f7'); x.globalAlpha = 1; }
    const p = L.pause; x.fillStyle = '#17131c'; x.fillRect(p.x - 9, p.y - 9, 18, 18); x.fillStyle = '#fff'; x.fillRect(p.x - 5, p.y - 5, 4, 10); x.fillRect(p.x + 1, p.y - 5, 4, 10);
  }
  disc(cx, cy, r, col) { const x = this.x; x.fillStyle = col; cx = Math.round(cx); cy = Math.round(cy); for (let j = -r; j <= r; j++) { const w = Math.round(Math.sqrt(r * r - j * j)); x.fillRect(cx - w, cy + j, w * 2 + 1, 1); } }
  ringP(cx, cy, r, col) { const x = this.x; x.fillStyle = col; const n = r * 6; for (let i = 0; i < n; i++) { const a = i / n * 6.2832; x.fillRect(Math.round(cx + Math.cos(a) * r), Math.round(cy + Math.sin(a) * r), 1, 1); } }
}
