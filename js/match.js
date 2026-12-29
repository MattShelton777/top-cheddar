// The on-ice game. Pure logic, fixed 60 Hz steps, no DOM.
// Team 0 always attacks right (+x), team 1 always attacks left (-x).
import { clamp, lerp, hyp, sign, angDiff, makeRng } from './util.js';

export const DT = 1 / 60;
export const R = { L: 310, W: 115, C: 62, GL: 266, GM: 15, ND: 15, BLUE: 78, DOTX: 200, DOTY: 62, BAR: 11 };
const dirOf = t => t === 0 ? 1 : -1;
export const SLOTS = ['C', 'LW', 'RW', 'LD', 'RD'];

export const DIFFS = {
  rookie: { name: 'Rookie', spd: 0.84, think: 0.46, poke: 0.35, gk: -2.4, ugk: 2.4, shot: 2.0, check: 0.2 },
  semi: { name: 'Semi-Pro', spd: 0.88, think: 0.38, poke: 0.52, gk: -1.5, ugk: 1.8, shot: 1.7, check: 0.45 },
  pro: { name: 'Pro', spd: 0.92, think: 0.33, poke: 0.62, gk: -0.8, ugk: 1.5, shot: 1.5, check: 0.58 },
  allstar: { name: 'All-Star', spd: 0.965, think: 0.22, poke: 0.88, gk: 0.1, ugk: 0.5, shot: 1.12, check: 0.8 },
  legend: { name: 'Legend', spd: 1.01, think: 0.14, poke: 1.15, gk: 0.9, ugk: 0, shot: 0.92, check: 1.1 },
};
const EVEN = { name: 'Even', spd: 1, think: 0.18, poke: 1, gk: 0, ugk: 0, shot: 1, check: 1 };

// keep a point inside the rounded rink; returns the outward normal if it was pushed
export function rinkPush(o, r) {
  const L = R.L - r, W = R.W - r, C = R.C - r;
  const ax = Math.abs(o.x), ay = Math.abs(o.y);
  if (ax > R.L - R.C && ay > R.W - R.C) {
    const cx = sign(o.x) * (R.L - R.C), cy = sign(o.y) * (R.W - R.C);
    const dx = o.x - cx, dy = o.y - cy, d = hyp(dx, dy);
    if (d > C) { const nx = dx / d, ny = dy / d; o.x = cx + nx * C; o.y = cy + ny * C; return [nx, ny]; }
    return null;
  }
  if (ax > L) { const n = sign(o.x); o.x = n * L; return [n, 0]; }
  if (ay > W) { const n = sign(o.y); o.y = n * W; return [0, n]; }
  return null;
}
const segDist = (px, py, ax, ay, bx, by) => {
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1;
  const t = clamp(((px - ax) * dx + (py - ay) * dy) / l2, 0, 1);
  return [hyp(px - ax - dx * t, py - ay - dy * t), t];
};

export class Match {
  constructor(cfg) {
    this.cfg = cfg;
    this.rng = makeRng(cfg.seed ?? (Math.random() * 1e9) | 0);
    this.user = cfg.user ?? 0;                      // -1 = nobody is playing
    this.setDiff(cfg.diff);
    this.periodLen = cfg.periodLen || 60;
    this.rules = Object.assign({ pen: true, offside: false, icing: false }, cfg.rules);
    this.teams = cfg.teams;
    this.score = [0, 0]; this.period = 1; this.clock = this.periodLen; this.time = 0;
    this.shots = [0, 0]; this.hits = [0, 0]; this.fow = [0, 0]; this.pp = [[0, 0], [0, 0]]; this.poss = [0, 0];
    this.line = [0, 0]; this.pen = [[], []];
    this.events = []; this.log = []; this.stats = new Map();
    this.shotsLog = [];
    this.sk = []; this.g = [this.mkGoalie(0), this.mkGoalie(1)];
    this.puck = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 };
    this.car = null; this.ctl = null; this.state = 'intro'; this.t = 0;
    this.inp = { x: 0, y: 0, shoot: false, pass: false, turbo: false }; this.prev = { ...this.inp };
    this.last = []; this.shot = null; this.recv = null; this.pickCd = 0; this.lastCar = null; this.lastTouch = -1;
    this.energy = [[1, 1], [1, 1]];
    this.mom = 0;                                    // momentum, -1..1, positive favours team 0
    this.fo = { x: 0, y: 0, t: 0, drop: 0, press: null };
    this.so = null; this.ot = false;
    this.practice = !!cfg.practice; this.slowT = 0; this.setOpp(cfg.oppSpd || 1); this.manual = !!cfg.manual;
    this.setFaceoff(0, 0); this.state = 'intro'; this.t = 0;
  }
  setDiff(d) { this.diff = d && typeof d === 'object' ? d : DIFFS[d] || EVEN; }   // a level name, or Dynamic's blend of two levels
  setOpp(v) { this.oppSpd = v; if (v < 1) this.slowed = true; }   // the opponent speed setting: their skaters only
  ev(type, d = {}) { this.events.push({ type, ...d }); }
  st(p) { let s = this.stats.get(p.id); if (!s) { s = { g: 0, a: 0, s: 0, h: 0, toi: 0, pim: 0, sv: 0, sa: 0, ga: 0, fw: 0 }; this.stats.set(p.id, s); } return s; }

  mkGoalie(t) {
    const p = this.teams[t].G, d = dirOf(t);
    return { goalie: true, t, p, x: -d * (R.GL - 13), y: 0, vx: 0, vy: 0, lagx: 0, lagy: 0, face: d > 0 ? 0 : Math.PI, react: 0, save: 0, saveDir: 0, hold: 0, down: 0, beaten: 0 };
  }
  gAttr(g, i) { return clamp(g.p.a[i] + (this.user < 0 ? 0 : g.t === this.user ? this.diff.ugk : this.diff.gk), 0, 12); }

  spots(t) {  // which positions are on the ice right now
    const n = this.pen[t].length;
    if (this.ot) return n ? ['C', 'LD'] : ['C', 'RW', 'LD'];
    if (this.g[t].out) return [...(n >= 2 ? ['C', 'LD', 'RD'] : n === 1 ? ['C', 'RW', 'LD', 'RD'] : SLOTS), 'X'];
    return n >= 2 ? ['C', 'LD', 'RD'] : n === 1 ? ['C', 'RW', 'LD', 'RD'] : SLOTS;
  }
  personnel(t, slot) {
    if (slot === 'X') { const T = this.teams[t], o = T.lines[1 - this.line[t]] || T.lines[0]; return this.pen[t].some(q => q.id === o.F[0].id) ? o.F[1] : o.F[0]; }
    const T = this.teams[t], ln = T.lines[this.line[t]] || T.lines[0], i = SLOTS.indexOf(slot);
    let p = i < 3 ? ln.F[i] : ln.D[i - 3];
    // a penalized player sits: use the same position from the other line
    if (this.pen[t].some(q => q.id === p.id)) { const o = T.lines[1 - this.line[t]] || ln; p = i < 3 ? o.F[i] : o.D[i - 3]; }
    return p;
  }
  buildSkaters() {
    this.sk = [];
    for (let t = 0; t < 2; t++) for (const slot of this.spots(t)) {
      const p = this.personnel(t, slot);
      this.sk.push({ t, slot, p, x: 0, y: 0, vx: 0, vy: 0, face: t ? Math.PI : 0, en: this.energy[t][this.line[t]], down: 0, slow: 0, wind: 0, winding: false, swing: 0, chk: 0, chkCd: 0, dekeT: 0, dekeCd: 0, dekeD: 0, think: this.rng() * 0.2, tx: 0, ty: 0, ph: this.rng() * 6.28, stride: 0, turbo: false, poke: 0, jab: 0, jabCd: 0, seed: this.rng(), hasT: 0 });
    }
  }
  setFaceoff(x, y) {
    // line change: the fresher line comes on, with a lean toward the top line
    for (let t = 0; t < 2; t++) if (this.teams[t].lines.length > 1) {
      const e = this.energy[t]; const want = e[0] + 0.12 >= e[1] ? 0 : 1; this.line[t] = want;
    }
    for (const t of [0, 1]) if (this.g[t].out && (this.score[t] >= this.score[1 - t] || this.period < 3)) { this.g[t].out = false; if (t === this.user) this.wantPull = false; }
    this.buildSkaters();
    for (const s of this.sk) {
      const d = dirOf(s.t), h = this.foSpot(s.slot, x, y, d);
      s.x = h[0]; s.y = h[1]; const o = { x: s.x, y: s.y }; rinkPush(o, 8); s.x = o.x; s.y = o.y;
      s.face = Math.atan2(y - s.y, x - s.x);
    }
    for (const g of this.g) if (g.out) g.hold = 0; else { g.x = -dirOf(g.t) * (R.GL - 13); g.y = clamp(y * 0.06, -6, 6); g.lagx = x; g.lagy = y; g.react = 0; g.save = 0; g.hold = 0; g.down = 0; g.beaten = 0; }
    this.car = null; this.recv = null; this.shot = null; this.last = [];
    Object.assign(this.puck, { x, y, z: 0, vx: 0, vy: 0, vz: 0 });
    this.fo = { x, y, drop: 1.0 + this.rng() * 0.9, press: null };
    this.state = 'faceoff'; this.t = 0;
    if (this.user >= 0) this.ctl = this.sk.find(s => s.t === this.user && s.slot === 'C');
    this.ev('faceoff', { x, y });
  }
  foSpot(slot, x, y, d) {
    switch (slot) {
      case 'C': return [x - d * 11, y];
      case 'LW': return [x - d * 14, y - 40 * d];
      case 'RW': return [x - d * 14, y + 40 * d];
      case 'X': return [x - d * 34, y + 14 * d];
      case 'LD': return [x - d * 62, y - 26 * d];
      default: return [x - d * 62, y + 26 * d];
    }
  }

  // ---------- main step ----------
  step(inp) {
    this.prev = this.inp; this.inp = inp ? { x: inp.x, y: inp.y, shoot: !!inp.shoot, pass: !!inp.pass, turbo: !!inp.turbo, swap: !!inp.swap } : { x: 0, y: 0, shoot: false, pass: false, turbo: false };
    this.t += DT; this.time += DT; if (this.oppSpd < 1) this.slowT += DT;
    const hit = k => this.inp[k] && !this.prev[k], rel = k => !this.inp[k] && this.prev[k];
    this.hit = hit; this.rel = rel;
    switch (this.state) {
      case 'intro': break;                          // the view calls begin()
      case 'faceoff': this.stepFaceoff(); break;
      case 'play': this.stepPlay(); break;
      case 'whistle': this.coast(); if (this.t > this.wait) this.afterWhistle(); break;
      case 'goal': this.coast(); if (this.t > 3.0) { this.ev('goalDone'); this.afterGoal(); } break;
      case 'periodEnd': this.coast(); break;        // the view calls nextPeriod()
      case 'shootout': this.stepShootout(); break;
      case 'over': this.coast(); break;
    }
  }
  begin() { if (this.state === 'intro') { this.state = 'faceoff'; this.t = 0; } }

  stepFaceoff() {
    const f = this.fo;
    if (this.user >= 0 && (this.hit('pass') || this.hit('shoot')) && f.press === null) f.press = this.t;
    if (this.t < f.drop) { this.puck.z = 0; return; }
    if (!f.dropped) { f.dropped = true; this.ev('drop'); }
    const wait = this.user >= 0 ? 0.5 : 0.1;
    if (this.t < f.drop + wait && !(f.press !== null && f.press >= f.drop)) return;
    const c = [0, 1].map(t => this.sk.find(s => s.t === t && s.slot === 'C'));
    let p0 = 0.5 + (c[0].p.a[2] + c[0].p.a[3] - c[1].p.a[2] - c[1].p.a[3]) * 0.015;
    if (this.user >= 0) {
      let b = -0.12;                                // no attempt
      if (f.press !== null) { const late = f.press - f.drop; b = late < 0 ? -0.3 : late < 0.27 ? 0.40 : late < 0.38 ? 0.22 : 0.05; }
      p0 += this.user === 0 ? b : -b;
      f.result = b;
    }
    const w = this.rng() < clamp(p0, 0.06, 0.94) ? 0 : 1, d = dirOf(w);
    this.fow[w]++; this.st(c[w].p).fw++;
    const back = this.sk.filter(s => s.t === w && s.slot.endsWith('D'));
    const m = this.rng.pick(back), a = Math.atan2(m.y - f.y, m.x - f.x) + this.rng.range(-0.15, 0.15);
    Object.assign(this.puck, { x: f.x, y: f.y, vx: Math.cos(a) * 190, vy: Math.sin(a) * 190 });
    this.recv = { s: m, t: 1.0 }; this.pickCd = 0.12; this.pickBy = c[w]; this.lastTouch = w;
    c[1 - w].slow = 0.35;
    this.state = 'play'; this.t = 0; this.ev('foWin', { t: w, user: f.press !== null ? f.result : null });
    if (w === this.user) this.ctl = m; else if (this.user >= 0) this.autoSwitch(true);
  }

  stepPlay() {
    // in the hitting and poking lessons, start over if the target has lost the puck
    if (this.practice && this.drill === 'hit') { this.drT = this.car && this.car.dummy ? 0 : (this.drT || 0) + DT; if (this.drT > 1.6) { this.drT = 0; return this.setPractice(); } }
    if (!this.practice) {
      this.clock -= DT;
      for (let t = 0; t < 2; t++) for (const q of this.pen[t]) q.left -= DT;
      for (let t = 0; t < 2; t++) while (this.pen[t].length && this.pen[t][0].left <= 0) this.endPenalty(t);
      if (this.clock <= 0) { this.clock = 0; if (!(this.shot && this.shot.live && this.shotOnNetSoon())) return this.endPeriod(); }
    }
    if (this.car) this.poss[this.car.t] += DT;
    this.mom *= 1 - DT * 0.03;
    for (let t = 0; t < 2; t++) for (let l = 0; l < 2; l++) if (l !== this.line[t]) this.energy[t][l] = Math.min(1, this.energy[t][l] + DT * 0.035);
    if (this.period >= 3 && !this.practice) this.pullCheck();
    this.control();
    this.assignRoles();
    this.tick = (this.tick || 0) + 1; const S = this.sk, N = S.length;
    for (let k = 0; k < N; k++) { const s = S[this.tick & 1 ? k : N - 1 - k]; this.think(s); this.move(s); this.st(s.p).toi += DT; }
    this.collide();
    for (const g of this.g) this.moveGoalie(g);
    this.movePuck();
    for (let t = 0; t < 2; t++) { const l = this.sk.filter(s => s.t === t); if (l.length) this.energy[t][this.line[t]] = l.reduce((a, s) => a + s.en, 0) / l.length; }
  }
  shotOnNetSoon() { const p = this.puck; return !this.car && Math.abs(p.vx) > 120 && Math.abs(p.x) > 60; }

  coast() {
    for (const s of this.sk) { s.vx *= 0.96; s.vy *= 0.96; s.x += s.vx * DT; s.y += s.vy * DT; rinkPush(s, 6); this.netPush(s, 6); if (s.down > 0) s.down -= DT; s.stride += hyp(s.vx, s.vy) * DT; s.swing = Math.max(0, s.swing - DT); }
    const p = this.puck; if (!this.car) { p.vx *= 0.93; p.vy *= 0.93; const nx = p.x + p.vx * DT, inNet = Math.abs(p.x) > R.GL; p.x = inNet ? sign(nx) * clamp(Math.abs(nx), R.GL + 2, R.GL + R.ND - 3) : nx; p.y += p.vy * DT; if (inNet) p.y = clamp(p.y, -R.GM + 2, R.GM - 2); p.z = Math.max(0, p.z - 40 * DT); rinkPush(p, 2); }
    else this.carryPuck();
    for (const g of this.g) g.save = Math.max(0, g.save - DT);
  }

  // ---------- user control ----------
  timeTo(s, x, y) { return hyp(s.x + s.vx * 0.25 - x, s.y + s.vy * 0.25 - y) / (100 + s.p.a[0] * 4) + s.down; }
  // on defense you are always the skater nearest the puck (or nearest the man a pass is going to)
  autoSwitch(force) {
    if (this.user < 0 || (this.manual && this.ctl && this.sk.includes(this.ctl))) return;
    const mine = this.sk.filter(s => s.t === this.user && s.down < 0.3); if (!mine.length) return;
    const q = this.recv && !this.car ? this.recv.s : this.puck, D = s => hyp(s.x - q.x, s.y - q.y);
    let best = mine[0]; for (const s of mine) if (D(s) < D(best)) best = s;
    // a small margin stops it flickering between two skaters who are equally close
    if (best !== this.ctl && (force || !this.ctl || this.ctl.down > 0 || D(best) + 12 < D(this.ctl))) { this.ctl = best; this.swT = this.swA = this.time; }
  }
  // manual switching: the nearest other skater; quick repeat taps carry on to the next nearest
  swap() {
    if (this.time - (this.swapT ?? -9) > 1.2) this.swapSeen = [];
    const q = this.puck, D = s => hyp(s.x - q.x, s.y - q.y), all = this.sk.filter(s => s.t === this.user && s !== this.ctl && s.down < 0.3); if (!all.length) return;
    this.swapSeen.push(this.ctl); let l = all.filter(s => !this.swapSeen.includes(s)); if (!l.length) { l = all; this.swapSeen = [this.ctl]; }
    this.ctl = l.reduce((a, s) => D(s) < D(a) ? s : a); this.swT = this.swA = this.swapT = this.time; this.ev('swap', { s: this.ctl });
  }
  defending() {   // they have it, they are passing it, or it is loose and catchable
    if (this.car) return this.car.t !== this.user; if (this.recv) return this.recv.s.t !== this.user; return hyp(this.puck.vx, this.puck.vy) < 210;
  }
  interceptPoint(ahead = 0.35) { const p = this.car || this.puck; return [p.x + p.vx * ahead, p.y + p.vy * ahead]; }

  control() {
    if (this.user < 0) return;
    const U = this.user, i = this.inp, d = dirOf(U);
    const g = this.g[U];
    if (g.hold > 0) {                                // our goalie has it: pass out or freeze
      if (this.hit('pass')) return this.goaliePass(g, i);
      if (this.hit('shoot')) return this.freeze(g);
      return;
    }
    if (this.car && this.car.t === U && this.car !== this.ctl) this.ctl = this.car;
    if (!this.ctl || !this.sk.includes(this.ctl)) this.autoSwitch(true);
    const c = this.ctl; if (!c) return;
    const inFlight = this.recv && this.recv.s === c && !this.car;
    // a press just after the puck changes hands was meant for the previous button label
    const has = this.car === c; if (has !== this.had) { this.had = has; this.flipT = this.time; this.flipOk = has && this.gotPass; }
    const late = this.time - (this.flipT ?? -9) < 0.24 && !this.flipOk && !inFlight;
    if (this.car === c) {
      if (c.down > 0) return;
      if (this.hit('pass') && this.time - (this.jabT ?? -9) < 0.45) return;      // still tapping POKE when the puck came loose
      if (late && (this.hit('shoot') || this.hit('pass'))) return;
      if (this.hit('pass')) { c.winding = false; c.wind = 0; const m = this.passTarget(c, i); if (m) this.doPass(c, m); return; }
      if (this.hit('shoot')) { c.winding = true; c.wind = 0; }
      if (c.winding) { c.wind = Math.min(1, c.wind + DT / 0.62); if (!i.shoot) { this.doShot(c, this.userAim(c, i), c.wind); return; } }
      if (this.hit('turbo')) this.tbDown = this.time;
      if (this.rel('turbo') && this.time - (this.tbDown ?? -9) < 0.2) this.deke(c, i);
      c.turbo = i.turbo && this.time - (this.tbDown ?? -9) > 0.12;
    } else {
      if (this.manual && this.hit('swap') && this.state === 'play' && !inFlight) return this.swap();
      c.turbo = i.turbo;
      if (late) { /* the press was meant for the old situation */ }
      else if (inFlight) { if (this.hit('shoot')) this.recv.oneT = true; if (this.hit('pass')) this.recv.touch = true; }
      else {
        if (this.hit('shoot')) this.bodyCheck(c, i);
        if (this.hit('pass') && this.state === 'play') this.pokeCheck(c);
      }
      if (this.defending() && !(c.jab > 0 || c.chk > 0) && (c.down > 0 || this.time - (this.swT ?? -9) > 0.3)) this.autoSwitch(false);
    }
  }
  // a quick stab at the puck: shorter reach than a hit but no penalty, but a miss costs you a step
  pokeCheck(s) {
    if (s.jabCd > 0 || s.down > 0 || s.chk > 0) return; const p = this.puck, d = hyp(p.x - s.x, p.y - s.y) || 1;
    s.jab = 0.16; s.jabCd = 0.6; s.jabbed = false; this.jabT = this.time;
    if (d < 45) { s.face = Math.atan2(p.y - s.y, p.x - s.x); s.vx += (p.x - s.x) / d * 30; s.vy += (p.y - s.y) / d * 30; }
    this.ev('jab', { s });
  }
  stepJab(s) {
    s.jab -= DT; const p = this.puck, c = this.car;
    if (!s.jabbed && s.down <= 0 && c !== s && hyp(p.x - s.x, p.y - s.y) < 27 && Math.abs(angDiff(Math.atan2(p.y - s.y, p.x - s.x), s.face)) < 1.1) {
      if (c && c.t !== s.t) {
        s.jabbed = true; let k = 0.66 + (s.p.a[3] - 5) * 0.03 - (c.p.a[2] - 5) * 0.04;
        if (c.dekeT > 0) k *= 0.2; if (c.hasT < 0.3) k *= 0.6; if (c.winding) k += 0.15;
        if ((c.x - s.x) * Math.cos(c.face) + (c.y - s.y) * Math.sin(c.face) > 4) k *= 0.6;      // reaching around him from behind
        if (c.dummy || this.rng() < k) { this.release(c, 0.45); const a = s.face + this.rng.range(-0.9, 0.9); p.vx = Math.cos(a) * 75; p.vy = Math.sin(a) * 75; this.lastTouch = s.t; this.last = []; c.slow = 0.3; s.jab = 0; this.ev('poke', { s, jab: true }); return; }
      } else if (!c && !(this.shot && this.shot.live) && p.z < 7 && !(this.g[0].hold > 0 || this.g[1].hold > 0) && !(this.recv && this.recv.s.t === s.t)) {
        s.jabbed = true;
        if (this.recv) { if (this.rng() < 0.6) { this.recv = null; p.vx = p.vx * 0.3 + this.rng.range(-40, 40); p.vy = p.vy * 0.3 + this.rng.range(-40, 40); this.lastTouch = s.t; this.last = []; s.jab = 0; this.ev('poke', { s, jab: true }); return; } }
        else if (!(this.pickCd > 0 && s === this.pickBy)) { s.jab = 0; this.take(s); return; }
      }
    }
    if (s.jab <= 0) s.slow = Math.max(s.slow, 0.3);
  }
  userAim(c, i) {
    const m = hyp(i.x, i.y), gy = this.g[1 - c.t].y;
    if (m < 0.25) return { y: gy > 0 ? -9 : 9, user: true };
    return { y: clamp(i.y / 0.75, -1, 1) * 12.5, user: true };
  }
  passTarget(c, i) {
    const m = hyp(i.x, i.y), a = m > 0.25 ? Math.atan2(i.y, i.x) : c.face;
    let best = null, bs = 1e9;
    for (const s of this.sk) if (s.t === c.t && s !== c && s.down <= 0) {
      const dx = s.x + s.vx * 0.3 - c.x, dy = s.y + s.vy * 0.3 - c.y, d = hyp(dx, dy);
      const da = Math.abs(angDiff(Math.atan2(dy, dx), a));
      const sc = da * 120 + d * 0.22 + (d < 24 ? 40 : 0);
      if (sc < bs) { bs = sc; best = s; }
    }
    return best;
  }

  // ---------- puck actions ----------
  carryPos(s) { const r = 10; let a = s.face; if (s.dekeT > 0) a += s.dekeD * Math.sin(s.dekeT / 0.34 * Math.PI) * 1.1; return [s.x + Math.cos(a) * r, s.y + Math.sin(a) * r]; }
  carryPuck() { const s = this.car, p = this.puck, [x, y] = this.carryPos(s); p.x = x; p.y = y; p.z = 0; p.vx = s.vx; p.vy = s.vy; const q = { x, y }; if (rinkPush(q, 2)) { p.x = q.x; p.y = q.y; } }
  doPass(s, m, hard) {
    const p = this.puck, sp = (215 + s.p.a[2] * 9) * (hard ? 1.15 : 1);
    let t = hyp(m.x - p.x, m.y - p.y) / sp;
    for (let k = 0; k < 3; k++) t = hyp(m.x + m.vx * t * 0.85 - p.x, m.y + m.vy * t * 0.85 - p.y) / sp;
    const tx = m.x + m.vx * t * 0.85, ty = m.y + m.vy * t * 0.85;
    const err = (12 - s.p.a[2]) * 0.006 * this.rng.gauss() * (this.pressure(s) > 0.6 ? 1.6 : 1);
    const a = Math.atan2(ty - p.y, tx - p.x) + err;
    p.vx = Math.cos(a) * sp; p.vy = Math.sin(a) * sp; p.z = 0; p.vz = 0;
    s.face = a; s.swing = 0.2; this.release(s, 0.28);
    this.recv = { s: m, t: t + 0.55, from: s, oneT: false }; this.shot = null;
    if (s.t === this.user) { this.ctl = m; this.swT = this.time; }
    this.touch(s); this.ev('pass', { s });
  }
  release(s, cd) { this.car = null; this.pickCd = cd; this.pickBy = s; this.lastCar = s; this.lastCarT = this.time; s.winding = false; s.wind = 0; s.hasT = 0; }
  touch(s) { if (this.lastTouch !== s.t) this.last = []; this.lastTouch = s.t; if (this.last[0] !== s) { this.last = [s, ...this.last.filter(q => q !== s)].slice(0, 3); } }
  pressure(s) { let m = 0; for (const o of this.sk) if (o.t !== s.t && o.down <= 0) m = Math.max(m, 1 - hyp(o.x - s.x, o.y - s.y) / 40); return m; }
  doShot(s, aim, charge, oneT = false) {
    const p = this.puck, d = dirOf(s.t), gx = d * R.GL;
    const dist = hyp(gx - p.x, p.y), S = s.p.a[1];
    const behind = (gx - p.x) * d < 4;
    const sp = 285 + S * 8 + charge * 125 + (oneT ? 75 : 0);
    const press = this.pressure(s);
    let sc = (0.105 - S * 0.0072) * (0.75 + press * 0.7) * (oneT ? 1.12 : 1) * (0.85 + charge * 0.35);
    if (this.user >= 0 && s.t !== this.user) sc *= this.diff.shot;
    const a = behind ? s.face : Math.atan2(aim.y - p.y, gx - p.x) + this.rng.gauss() * sc * 0.62;
    p.vx = Math.cos(a) * sp; p.vy = Math.sin(a) * sp; p.z = 1;
    // height: harder shots rise more; flight time decides how high it is at the net
    const tt = dist / sp, hz = this.rng.range(0, 9) + charge * 3; p.vz = clamp((hz + 60 * tt * tt) / Math.max(0.08, tt), 0, 70);
    const held = s.hasT; s.face = a; s.swing = 0.3; this.release(s, 0.35); this.recv = null; this.touch(s);
    const slide = Math.abs(this.g[1 - s.t].vy);
    this.shot = { s, t: s.t, live: !behind, sp, charge, oneT, x: p.x, y: p.y, dist, slide, solo: held > 1.5, onGoal: false };
    const g = this.g[1 - s.t];
    const R0 = this.gAttr(g, 0);
    g.react = clamp((0.215 - R0 * 0.0105) + (oneT ? 0.075 : 0) - charge * 0.045, 0.04, 0.4);
    // a goalie who can't see it is late
    const lane = this.sk.filter(o => o !== s && segDist(o.x, o.y, p.x, p.y, gx, 0)[0] < 7 && Math.abs(o.x) > 190).length;
    if (lane && dist > 80) g.react += 0.045 * Math.min(2, lane);
    g.beaten = 0;
    this.ev('shot', { s, charge, oneT, power: sp });
  }
  deke(s, i) {
    if (s.dekeCd > 0 || s.en < 0.08) return;
    const side = hyp(i.x, i.y) > 0.3 ? sign(angDiff(Math.atan2(i.y, i.x), s.face) || (this.rng() - 0.5)) : (this.rng() < 0.5 ? -1 : 1);
    s.dekeT = 0.34; s.dekeCd = 1.15; s.dekeD = side; s.en -= 0.05;
    const a = s.face + side * Math.PI / 2; s.vx += Math.cos(a) * 85; s.vy += Math.sin(a) * 85;
    this.ev('deke', { s });
  }
  bodyCheck(s, i) {
    if (s.chkCd > 0 || s.down > 0) return;
    // lunge at the most sensible target in front, or in the stick direction
    let tgt = null, bd = 46;
    for (const o of this.sk) if (o.t !== s.t && o.down <= 0) { const d = hyp(o.x - s.x, o.y - s.y) - (o === this.car ? 16 : 0); if (d < bd) { bd = d; tgt = o; } }
    let a = s.face; if (i && hyp(i.x, i.y) > 0.3) a = Math.atan2(i.y, i.x);
    if (tgt) { const lead = 0.12; a = Math.atan2(tgt.y + tgt.vy * lead - s.y, tgt.x + tgt.vx * lead - s.x); }
    s.vx += Math.cos(a) * 95; s.vy += Math.sin(a) * 95; s.face = a; s.chk = 0.24; s.chkCd = 1.35; s.en = Math.max(0, s.en - 0.07); s.late = 0.24;
    this.ev('lunge', { s });
  }
  landCheck(s, o) {
    s.chk = 0;
    const rel = hyp(s.vx - o.vx, s.vy - o.vy);
    const carrying = o === this.car, near = carrying || (this.recv && this.recv.s === o) || (this.lastCar === o && this.time - this.lastCarT < 0.5) || hyp(this.puck.x - o.x, this.puck.y - o.y) < 26;
    let p = 0.34 + (s.p.a[3] - o.p.a[3]) * 0.045 + clamp((rel - 90) / 240, -0.18, 0.34);
    if (o.dekeT > 0) p -= 0.42; else if (o.turbo && carrying) p += 0.14;      // head down at full speed
    if (this.user >= 0 && s.t !== this.user) p *= clamp(this.diff.check, 0.6, 1.15);
    const n = hyp(o.x - s.x, o.y - s.y) || 1, nx = (o.x - s.x) / n, ny = (o.y - s.y) / n;
    if (this.rng() < p || o.dummy) {
      const f = 90 + s.p.a[3] * 9; o.vx = o.vx * 0.3 + nx * f; o.vy = o.vy * 0.3 + ny * f;
      o.down = 0.75 + this.rng() * 0.45; o.winding = false; o.wind = 0; s.vx *= 0.45; s.vy *= 0.45;
      this.hits[s.t]++; this.st(s.p).h++; this.addMom(s.t, 0.07);
      this.ev('hit', { s, o, big: rel > 190, x: o.x, y: o.y });
      if (carrying) { this.release(o, 0.3); this.puck.vx = nx * 60 + this.rng.range(-50, 50); this.puck.vy = ny * 60 + this.rng.range(-50, 50); this.lastTouch = s.t; }
    } else { s.slow = 0.35; o.slow = 0.15; o.vx += nx * 40; o.vy += ny * 40; this.ev('bump', { x: o.x, y: o.y }); if (carrying && this.rng() < 0.16) { this.release(o, 0.2); this.puck.vx = nx * 40; this.puck.vy = ny * 40; } }
    if (this.rules.pen && !this.practice) {
      const behind = Math.cos(angDiff(Math.atan2(ny, nx), o.face)) > 0.75;
      const pc = !near ? 0.30 : behind && carrying ? 0.09 : 0.012;
      if (this.rng() < pc) this.penalty(s, !near ? 'Interference' : behind ? 'Boarding' : this.rng.pick(['Roughing', 'Charging', 'Elbowing']));
    }
  }
  penalty(s, why) {
    if (this.pen[s.t].length >= 2) return;
    this.pen[s.t].push({ id: s.p.id, p: s.p, left: 20, why }); this.st(s.p).pim += 2; this.pp[1 - s.t][1]++;
    this.ev('penalty', { s, why });
    // offending team's end
    this.stop(-dirOf(s.t) * R.DOTX, (this.puck.y < 0 ? -1 : 1) * R.DOTY, 1.7);
  }
  endPenalty(t) {
    this.pen[t].shift(); this.ev('penOver', { t }); this.addMissing(t);
  }
  addMissing(t) {
    // bring the missing man back on from the bench side
    const want = this.spots(t), have = this.sk.filter(s => s.t === t).map(s => s.slot);
    const miss = want.find(w => !have.includes(w)); if (!miss) return;
    const all = this.sk; this.buildSkaters(); const add = this.sk.find(s => s.t === t && s.slot === miss); this.sk = all;
    add.x = -dirOf(t) * 30; add.y = -R.W + 9; add.vy = 60; this.sk.push(add);
  }
  // pull the goalie for an extra attacker when chasing the game late
  canPull(t) { return this.state === 'play' && !this.ot && !this.practice && this.period >= 3 && this.score[t] < this.score[1 - t]; }
  setPull(t, on) {
    const g = this.g[t]; if (!!g.out === on) return; g.out = on; g.hold = 0;
    if (on) { g.x = -dirOf(t) * 40; g.y = -R.W - 30; this.addMissing(t); } else { g.x = -dirOf(t) * (R.GL - 13); g.y = 0; const x = this.sk.find(s => s.t === t && s.slot === 'X'); if (x && x !== this.car) { this.sk = this.sk.filter(s => s !== x); if (this.ctl === x) this.autoSwitch(true); if (this.recv && this.recv.s === x) this.recv = null; } }
    this.ev('pull', { t, on });
  }
  pullCheck() { for (const t of [0, 1]) { if (t === this.user) { if (this.wantPull && this.canPull(t)) this.setPull(t, true); } else if (!this.g[t].out && this.canPull(t) && this.clock < 20 && this.score[1 - t] - this.score[t] <= 2 && (this.car ? this.car.t === t : this.puck.x * dirOf(t) > 0)) this.setPull(t, true); } }
  addMom(t, v) { this.mom = clamp(this.mom + (t ? -v : v), -1, 1); }

  // ---------- skater movement ----------
  move(s) {
    if (s.jab > 0) this.stepJab(s); s.jabCd -= DT;
    s.think -= DT; s.chkCd -= DT; s.dekeCd -= DT; s.slow -= DT; s.swing = Math.max(0, s.swing - DT); s.poke = Math.max(0, s.poke - DT);
    if (s.dekeT > 0) s.dekeT -= DT; if (s.chk > 0) { s.chk -= DT; if (s.chk <= 0) s.slow = Math.max(s.slow, 0.5); }
    if (s === this.car) s.hasT += DT;
    if (s.down > 0) { s.down -= DT; s.vx *= 0.955; s.vy *= 0.955; s.x += s.vx * DT; s.y += s.vy * DT; const n = rinkPush(s, 6); if (n) { s.vx *= -0.3; s.vy *= -0.3; } this.netPush(s, 6); return; }
    let dx = s.dx, dy = s.dy; const m = hyp(dx, dy); if (m > 1) { dx /= m; dy /= m; }
    let max = 101 + s.p.a[0] * 3.3;
    const boost = s.turbo && s.en > 0.05 && m > 0.2;
    if (boost) { max *= 1.24; s.en -= DT * 0.13; } else s.en += DT * (m < 0.4 ? 0.05 : 0.012);
    s.en = clamp(s.en - DT * 0.009, 0, 1);
    if (s === this.car) max *= 0.945;
    if (s.winding) max *= 0.62;
    if (s.slow > 0) max *= 0.5;
    max *= 0.86 + 0.14 * Math.min(1, s.en * 1.8);
    max *= 1 + this.mom * (s.t ? -0.03 : 0.03);
    if (this.user >= 0 && s.t !== this.user) max *= this.diff.spd * this.oppSpd;
    const acc = (s.dekeT > 0 ? 120 : 310 + s.p.a[0] * 7) * DT;
    const ex = dx * max - s.vx, ey = dy * max - s.vy, e = hyp(ex, ey);
    const lim = s.chk > 0 ? 0 : m < 0.1 ? acc * 0.42 : acc;      // letting go of the stick lets you glide
    if (e > lim) { s.vx += ex / e * lim; s.vy += ey / e * lim; } else { s.vx += ex; s.vy += ey; }
    const v = hyp(s.vx, s.vy);
    let want = m > 0.1 ? Math.atan2(dy, dx) : v > 25 ? Math.atan2(s.vy, s.vx) : s.face;
    if (s.winding || (this.recv && this.recv.s === s)) want = s.winding ? Math.atan2(-s.y, dirOf(s.t) * R.GL - s.x) : Math.atan2(this.puck.y - s.y, this.puck.x - s.x);
    s.face += clamp(angDiff(want, s.face), -11 * DT, 11 * DT);
    s.x += s.vx * DT; s.y += s.vy * DT; s.stride += v * DT;
    const n = rinkPush(s, 6); if (n) { const vn = s.vx * n[0] + s.vy * n[1]; if (vn > 0) { s.vx -= vn * n[0]; s.vy -= vn * n[1]; } }
    this.netPush(s, 6);
  }
  netPush(s, r) {   // the cage is solid, and nobody skates through a goalie
    for (const d of [1, -1]) {
      const x0 = R.GL - 1, x1 = R.GL + R.ND + r, x = s.x * d;
      if (x > x0 && x < x1 && Math.abs(s.y) < R.GM + r) {
        const px = Math.min(x - x0, x1 - x), py = R.GM + r - Math.abs(s.y);
        if (py < px) { s.y = sign(s.y) * (R.GM + r); s.vy = 0; } else { s.x = d * (x - x0 < x1 - x ? x0 : x1); s.vx = 0; }
      }
    }
    for (const g of this.g) if (!g.out) { const dx = s.x - g.x, dy = s.y - g.y, D = hyp(dx, dy) || 1, m = 12; if (D < m) { s.x = g.x + dx / D * m; s.y = g.y + dy / D * m; } }
  }
  collide() {
    const S = this.sk;
    for (let i = 0; i < S.length; i++) for (let j = i + 1; j < S.length; j++) {
      const a = S[i], b = S[j]; if (Math.abs(a.x - b.x) > 15 || Math.abs(a.y - b.y) > 15) continue; const dx = b.x - a.x, dy = b.y - a.y, d = hyp(dx, dy) || 0.01;
      if (a.t !== b.t && d < 15) { const f = this.tick & 1; if (f && a.chk > 0 && b.down <= 0) this.landCheck(a, b); else if (b.chk > 0 && a.down <= 0) this.landCheck(b, a); else if (a.chk > 0 && b.down <= 0) this.landCheck(a, b); if (this.state !== 'play') return; }
      if (d < 11 && a.down <= 0 && b.down <= 0) { const p = (11 - d) / 2, nx = dx / d, ny = dy / d; a.x -= nx * p; a.y -= ny * p; b.x += nx * p; b.y += ny * p; }
    }
    // stick checks on the puck carrier
    const c = this.car; if (!c || this.practice) return;
    for (const o of S) if (o.t !== c.t && o.down <= 0 && o.slow <= 0) {
      const d = hyp(o.x + Math.cos(o.face) * 6 - this.puck.x, o.y + Math.sin(o.face) * 6 - this.puck.y);
      if (d < 11) {
        let rate = 0.95 + (o.p.a[3] - 5) * 0.09 - (c.p.a[2] - 5) * 0.11;
        if (c.dekeT > 0) rate *= 0.08; if (c.winding) rate *= 1.25; if (c.turbo) rate *= 1.4; if (c.hasT < 0.3) rate *= 0.35;
        if (this.user >= 0) rate *= o.t === this.user ? (o === this.ctl ? 1.35 : 0.8) : this.diff.poke;
        const idle = clamp(1 - hyp(c.vx, c.vy) / 60, 0, 1); rate *= 1 + idle * 1.3 + clamp((c.hasT - 2.5) * 0.35, 0, 1.6);
        o.poke = 0.15;
        if (this.rng() < Math.max(0.15, rate) * DT) {
          this.release(c, 0.4); const a = Math.atan2(this.puck.y - o.y, this.puck.x - o.x) + this.rng.range(-0.9, 0.9);
          this.puck.vx = Math.cos(a) * 85; this.puck.vy = Math.sin(a) * 85; this.lastTouch = o.t; this.last = []; c.slow = 0.2; o.swing = 0.2; this.ev('poke', { s: o }); return;
        }
      }
    }
  }

  // ---------- goalie ----------
  moveGoalie(g) {
    if (g.out) { g.vy = 0; return; }
    const d = -dirOf(g.t), p = this.puck, REF = this.gAttr(g, 0), POS = this.gAttr(g, 1);  // d = which end he is at
    const k = 1 - Math.exp(-DT / clamp(0.15 - POS * 0.0085, 0.04, 0.2));
    g.lagx += (p.x - g.lagx) * k; g.lagy += (p.y - g.lagy) * k;
    g.save = Math.max(0, g.save - DT); g.down = Math.max(0, g.down - DT);
    if (g.hold > 0) { this.holdPuck(g); return; }
    const GX = d * R.GL; let tx, ty;
    const px = g.lagx * d;
    if (px > R.GL - 3) { tx = d * (R.GL - 5); ty = clamp(g.lagy, -1, 1) * (R.GM - 5); }
    else {
      const a = Math.atan2(g.lagy, GX - g.lagx || 1), dist = hyp(GX - g.lagx, g.lagy);
      const out = clamp(9 + dist * 0.045, 9, 17);
      const ux = (g.lagx - GX) / dist, uy = g.lagy / dist;
      tx = GX + ux * out; ty = uy * out; if ((R.GL - 5) < tx * d) tx = d * (R.GL - 5); ty = clamp(ty, -12, 12);
    }
    let sp = 62 + POS * 6.5;
    // a skater walking in alone: come across with him, square to the puck
    const cr = this.car && this.car.t !== g.t && hyp(p.x - GX, p.y) < 58 && p.x * d < R.GL + 2;
    if (cr) { const lead = 0.05 + POS * 0.006; ty = clamp(p.y + this.car.vy * lead, -R.GM + 2, R.GM - 2) * 0.92; tx = d * (R.GL - 8); sp = 92 + REF * 5.5 + POS * 3.5; if (this.car.dekeT > 0) sp *= 0.42; }
    const sh = this.shot;
    if (sh && sh.live && sh.t !== g.t) {
      if (g.react > 0) { g.react -= DT; sp *= 0.35; }
      else if (Math.abs(p.vx) > 40 && p.vx * d > 0) {
        const t = (g.x - p.x) / p.vx; if (t > 0) { ty = clamp(p.y + p.vy * t, -20, 20); tx = g.x; sp = 125 + REF * 11; if (Math.abs(ty - g.y) > 5) { g.save = Math.max(g.save, 0.12); g.saveDir = sign(ty - g.y); } }
      }
    }
    if (g.down > 0) sp *= 0.55;
    const ex = tx - g.x, ey = ty - g.y, e = hyp(ex, ey), m = Math.min(e, sp * DT);
    const oy = g.y; if (e > 0.01) { g.x += ex / e * m; g.y += ey / e * m; }
    g.vy = (g.y - oy) / DT; g.face = Math.atan2(g.lagy - g.y, g.lagx - g.x);
    // smother a loose or carried puck in the crease
    const pd = hyp(p.x - g.x, p.y - g.y), slow = hyp(p.vx, p.vy) < 110;
    if (pd < 12 && Math.abs(p.x) < R.GL && g.down <= 0.15) {
      if (!this.car && slow && this.rng() < 7 * DT) this.grab(g);
      else if (this.car && this.car.t !== g.t && this.car.dekeT <= 0 && this.rng() < (1.6 + REF * 0.2) * DT) { const c = this.car; this.release(c, 0.4); this.grab(g, true); }
    }
  }
  grab(g, fromCar) {
    this.car = null; this.recv = null; if (this.shot) this.shot.live = false;
    g.hold = 1.3; g.save = 0.4; Object.assign(this.puck, { vx: 0, vy: 0, vz: 0, z: 2 }); this.lastTouch = g.t; this.last = [];
    this.ev('glove', { g });
  }
  holdPuck(g) {
    const d = dirOf(g.t); this.puck.x = g.x + d * 5; this.puck.y = g.y; this.puck.z = 3; g.hold -= DT;
    const near = this.sk.some(s => s.t !== g.t && hyp(s.x - g.x, s.y - g.y) < 55);
    const isU = g.t === this.user;
    if (near && g.hold < 0.95) return this.freeze(g);
    if (!isU && !near && g.hold < 0.8) return this.goaliePass(g);
    if (g.hold <= 0.02) return isU ? this.goaliePass(g) : this.freeze(g);
  }
  freeze(g) { g.hold = 0; this.ev('freeze', { g }); this.stop(-dirOf(g.t) * R.DOTX, (g.y + this.rng.range(-3, 3) < 0 ? -1 : 1) * R.DOTY, 0.9); }
  goaliePass(g, i) {
    g.hold = 0; const mates = this.sk.filter(s => s.t === g.t && s.down <= 0); let best = null, bs = -1e9;
    for (const s of mates) {
      const op = this.openness(s), ln = this.lane(g.x, g.y, s.x, s.y, g.t); let v = op * 0.02 + ln * 1.5 - hyp(s.x - g.x, s.y - g.y) * 0.004;
      if (i && hyp(i.x, i.y) > 0.3) v = -Math.abs(angDiff(Math.atan2(s.y - g.y, s.x - g.x), Math.atan2(i.y, i.x)));
      if (v > bs) { bs = v; best = s; }
    }
    if (!best) return this.freeze(g);
    const p = this.puck, a = Math.atan2(best.y - p.y, best.x - p.x); p.z = 0; p.vx = Math.cos(a) * 220; p.vy = Math.sin(a) * 220;
    this.recv = { s: best, t: 1.4 }; this.pickCd = 0.1; this.pickBy = null; this.shot = null; g.down = 0.3;
    if (g.t === this.user) this.ctl = best; this.ev('pass', { s: best });
  }

  // ---------- puck ----------
  movePuck() {
    const p = this.puck; this.pickCd -= DT;
    if (this.g[0].hold > 0 || this.g[1].hold > 0) return;
    if (this.recv) { this.recv.t -= DT; if (this.recv.t <= 0 || this.recv.s.down > 0) this.recv = null; }
    if (this.car) {
      this.carryPuck();
      const c = this.car, d = dirOf(c.t);
      // tucking it in: the puck itself has to cross the line past the goalie
      const gk = this.g[1 - c.t], gx = Math.abs(p.x - gk.x), gy = Math.abs(p.y - gk.y);
      // trying to carry it through the goalie: he gets a pad or a stick on it
      if (!gk.out && gx < 8 && gy < 11.5 && gk.tryT !== c.hasId) { gk.tryT = c.hasId; const REF = this.gAttr(gk, 0), pr = 0.84 + REF * 0.013 - (c.dekeT > 0 ? 0.30 : 0) - (c.p.a[2] - 5) * 0.02 - gy * 0.012;
        if (this.rng() < pr) { this.shot = { s: c, t: c.t, live: true, sp: 250, charge: 0, x: c.x, y: c.y, dist: 12, slide: 0 }; this.release(c, 0.45); this.touch(c); c.slow = 0.35; this.saved(gk, p.y - gk.y || 1, 0); return; } }
      if (p.x * d > R.GL + 1 && Math.abs(p.y) < R.GM - 1 && c.x * d < R.GL + 2) { this.shot = { s: c, t: c.t, live: true, sp: 0, charge: 0, x: c.x, y: c.y, dist: 10, onGoal: false, tuck: true }; this.touch(c); return this.goal(c.t); }
      this.lineCheck(c.t); return;
    }
    const v = hyp(p.vx, p.vy), n = Math.max(1, Math.ceil(v * DT / 3));
    for (let k = 0; k < n; k++) {
      const ox = p.x, oy = p.y, h = DT / n; p.x += p.vx * h; p.y += p.vy * h;
      if (p.z > 0 || p.vz > 0) { p.z += p.vz * h; p.vz -= 120 * h; if (p.z <= 0) { p.z = 0; p.vz = 0; } }
      if (this.netPuck(ox, oy)) return;
      if (this.goalieBlock()) return;
      if (this.bodies(ox, oy)) return;
      const b = rinkPush(p, 2);
      if (b) { const vn = p.vx * b[0] + p.vy * b[1]; if (vn > 0) { p.vx -= 1.62 * vn * b[0]; p.vy -= 1.62 * vn * b[1]; p.vx *= 0.93; p.vy *= 0.93; if (vn > 60) this.ev('boards', { x: p.x, y: p.y, v: vn }); if (this.shot) { this.missed(); } } }
    }
    const f = Math.exp(-DT * (this.recv ? 0.28 : 0.62)); p.vx *= f; p.vy *= f;
    if (this.shot && this.shot.live && hyp(p.vx, p.vy) < 90) this.missed();
    this.lineCheck(this.lastTouch);
  }
  missed() { const s = this.shot; if (s && s.live) { s.live = false; this.shotsLog.push({ t: s.t, dist: s.dist, oneT: s.oneT, r: 'miss', y: s.y, x: s.x }); } }
  netPuck(ox, oy) {
    const p = this.puck;
    for (const d of [1, -1]) {
      const x = p.x * d, px = ox * d;
      if (px <= R.GL && x > R.GL) {                         // crossed the goal line from the front
        const f = (R.GL - px) / (x - px || 1), y = oy + (p.y - oy) * f, ay = Math.abs(y);
        if (ay < R.GM - 0.9 && p.z < R.BAR - 0.8) { p.x = d * (R.GL + 2); this.goal(d > 0 ? 0 : 1); return true; }
        if (ay < R.GM + 1.6 && p.z < R.BAR + 1) {               // iron
          p.x = d * (R.GL - 1.5); p.vx *= -0.5; p.vy = p.vy * 0.5 + sign(p.y) * this.rng.range(-20, 60); p.vz = 0; this.ev('post', { x: p.x, y: p.y });
          if (this.shot && this.shot.live) { this.shotsLog.push({ t: this.shot.t, dist: this.shot.dist, oneT: this.shot.oneT, r: 'post', x: this.shot.x, y: this.shot.y }); this.shot.live = false; } return false;
        }
      } else if (x > R.GL && x < R.GL + R.ND && Math.abs(p.y) < R.GM && p.z < R.BAR) {   // hit the outside of the cage
        if (Math.abs(oy) >= R.GM) { p.y = sign(oy) * (R.GM + 0.5); p.vy *= -0.4; } else { p.x = d * (R.GL + R.ND + 0.5); p.vx *= -0.4; }
      }
    }
    return false;
  }
  goalieBlock() {
    const p = this.puck, sh = this.shot;
    for (const g of this.g) {
      if (g.out || (g.beaten && sh && sh.live)) continue;
      const REF = this.gAttr(g, 0), POS = this.gAttr(g, 1), d = -dirOf(g.t);
      if (hyp(p.vx, p.vy) < 60 || p.vx * d < 0) continue;
      const reach = 8.3 + REF * 0.26 + (sh && sh.solo ? 1.7 : 0);      // square to a long solo rush
      const dx = Math.abs(p.x - g.x), dy = p.y - g.y;
      if (dx < 5 && Math.abs(dy) < reach) {
        if (!sh || !sh.live || sh.t === g.t) { if (this.recv && this.recv.s.t !== g.t && this.rng() < 0.5) continue; p.vx *= -0.3; p.vy = dy * 6; this.recv = null; continue; }
        // in reach: holes open up when he is moving, when it is hard, and when it is up high
        const edge = Math.abs(dy) / reach, zone = clamp((sh.sp - 300) / 200, 0, 1);
        let q = 0.90 + (POS - 5) * 0.006 - edge * 0.17 - zone * 0.09 - clamp((sh.slide - 20) / 90, 0, 1) * 0.15 - (sh.oneT ? 0.11 : 0) - (sh.dist < 45 ? 0.05 : 0);
        if (sh.dist > 130) q += 0.05; if (sh.solo) q += 0.085;            // he has read a long solo rush
        if (this.rng() > q) { g.beaten = 1; g.save = 0.5; g.saveDir = sign(dy); continue; }
        this.saved(g, dy, zone); return true;
      }
    }
    return false;
  }
  saved(g, dy, zone) {
    const p = this.puck, sh = this.shot, d = dirOf(g.t); sh.live = false;
    this.shots[sh.t]++; this.st(sh.s.p).s++; const st = this.st(g.p); st.sv++; st.sa++;
    this.shotsLog.push({ t: sh.t, dist: sh.dist, oneT: sh.oneT, r: 'save', x: sh.x, y: sh.y });
    g.save = 0.55; g.saveDir = sign(dy); g.beaten = 0; this.addMom(g.t, 0.05);
    const REB = this.gAttr(g, 2);
    this.ev('save', { g, big: sh.oneT || sh.dist < 60 });
    if (this.rng() < 0.30 + REB * 0.045 - zone * 0.16) { this.grab(g); return; }
    const a = (d > 0 ? 0 : Math.PI) + (sign(dy) * d) * this.rng.range(0.35, 1.35), v = this.rng.range(55, 150) * (1 + zone * 0.4);
    p.vx = Math.cos(a) * v; p.vy = Math.sin(a) * v * 1; p.vz = 15; p.x = g.x + d * 7; g.down = 0.28; this.pickCd = 0.08; this.pickBy = null; this.rebound = this.time;
  }
  bodies(ox, oy) {
    const p = this.puck, v = hyp(p.vx, p.vy);
    // the player the pass is meant for gets a generous catch
    if (this.recv && !this.shot) {
      const s = this.recv.s; if (s.down <= 0 && p.z < 7 && hyp(s.x + Math.cos(s.face) * 5 - p.x, s.y + Math.sin(s.face) * 5 - p.y) < 13) {
        const o = this.recv; if (o.oneT) { this.car = s; this.recv = null; this.touch(s); this.doShot(s, s === this.ctl ? this.userAim(s, this.inp) : this.aiAim(s), 0.45, true); return true; }
        this.take(s); return true;
      }
    }
    const S = this.sk, N = S.length, fl = this.rng() < 0.5;      // random order, so neither team gets first dibs
    for (let q = 0; q < N; q++) { const s = S[fl ? q : N - 1 - q];
      if (s.down > 0 || (this.pickCd > 0 && s === this.pickBy) || p.z > 9) continue;
      if (Math.abs(s.x - p.x) > 20 || Math.abs(s.y - p.y) > 20) continue;
      const bx = s.x + Math.cos(s.face) * 6, by = s.y + Math.sin(s.face) * 6;
      const d = hyp(bx - p.x, by - p.y);
      if (this.shot && this.shot.live) {                    // shot blocks and tips
        if (s === this.shot.s) continue; const db = hyp(s.x - p.x, s.y - p.y);
        if (db < 6 && this.shot.last !== s) { this.shot.last = s; const own = s.t === this.shot.t;
          if (this.rng() < (own ? 0.10 : 0.34)) { if (own) { p.vy += this.rng.range(-70, 70); this.g[1 - s.t].react = 0.12; this.shot.s = s; this.touch(s); this.ev('tip'); } else { this.shotsLog.push({ t: this.shot.t, dist: this.shot.dist, r: 'block', x: this.shot.x, y: this.shot.y }); this.shot.live = false; p.vx *= -0.25; p.vy = p.vy * 0.3 + this.rng.range(-60, 60); p.vz = 0; this.pickCd = 0.1; this.pickBy = s; this.lastTouch = s.t; this.ev('block', { s }); } return false; } }
        continue;
      }
      if (this.pickCd > 0 && !this.pickBy) continue;
      const passing = this.recv && this.recv.s.t !== s.t;
      const reach = passing ? 8.5 : v > 200 ? 8 : 11;
      if (d < reach) {
        if (passing) { if (this.recv.tried === s) continue; this.recv.tried = s; const pr = 0.40 + (s.p.a[2] - 5) * 0.03; if (this.rng() > pr * (this.user >= 0 && s.t !== this.user ? clamp(this.diff.poke, 0.5, 1.15) : 1)) { if (this.rng() < 0.4) { p.vx *= 0.6; p.vy = p.vy * 0.6 + this.rng.range(-50, 50); this.recv = null; this.ev('tip'); } continue; } this.ev('steal', { s }); }
        else if (v > 260 && this.rng() < 0.8) continue;
        this.take(s); return true;
      }
    }
    return false;
  }
  take(s) {
    const was = this.lastTouch; this.gotPass = !!(this.recv && this.recv.s === s); this.car = s; this.recv = null; this.shot = null; s.hasT = 0; s.hasId = this.holdN = (this.holdN || 0) + 1; this.puck.vz = 0; this.puck.z = 0; this.touch(s); s.think = this.think0(s); s.dekeT = 0;
    if (s.t === this.user) { if (this.ctl !== s) this.swT = this.time; this.ctl = s; s.winding = false; }
    if (this.inp.shoot && s === this.ctl && this.user >= 0) { /* button held from a check: wait for a fresh press */ }
    this.ev('take', { s, turnover: was !== s.t });
    if (this.user >= 0 && s.t !== this.user && was === this.user) this.autoSwitch(true);
    this.carryPuck();
  }
  think0(s) { return this.user >= 0 && s.t !== this.user ? this.diff.think * 1.3 : 0.2; }
  lineCheck(t) {
    const p = this.puck; const px = this.ppx ?? p.x; this.ppx = p.x;
    if (this.practice || t < 0) return;
    const d = dirOf(t);
    if (this.rules.offside && px * d < R.BLUE && p.x * d >= R.BLUE) {
      const off = this.sk.find(s => s.t === t && s !== this.car && s.x * d > R.BLUE + 8);
      if (off) { this.ev('offside', { t }); return this.stop(d * (R.BLUE - 22), sign(p.y) * R.DOTY, 1.1); }
    }
    if (p.x * d < 0) this.iceT = t; else if (this.car) this.iceT = -1;
    if (this.rules.icing && !this.car && !this.shot?.onGoal && this.iceT === t && px * d < R.GL && p.x * d >= R.GL && !this.pen[t].length && Math.abs(p.y) > R.GM + 4) { this.iceT = -1; this.ev('icing', { t }); this.stop(-d * R.DOTX, sign(p.y) * R.DOTY, 1.1); }
  }
  stop(x, y, wait) { this.state = 'whistle'; this.t = 0; this.wait = wait; this.next = [x, y]; this.car = null; this.ev('whistle'); }
  afterWhistle() { if (this.practice) return this.setPractice(); if (this.clock <= 0) return this.endPeriod(); this.setFaceoff(...this.next); }

  goal(t) {
    const sh = this.shot && this.shot.t === t ? this.shot : null;
    if (this.practice) { this.score[t]++; this.state = 'goal'; this.t = 0; this.ev('goal', { t, s: sh?.s }); return; }
    const own = !sh; const chain = this.last.filter(s => s.t === t); const s = sh ? sh.s : chain[0] || this.sk.find(q => q.t === t);
    const as = chain.filter(q => q !== s).slice(0, 2);
    this.score[t]++; this.shots[t]++; const g = this.g[1 - t]; if (!g.out) { this.st(g.p).sa++; this.st(g.p).ga++; }
    const en = !!g.out; this.st(s.p).g++; this.st(s.p).s++; for (const a of as) this.st(a.p).a++;
    if (sh) this.shotsLog.push({ t, dist: sh.dist, oneT: sh.oneT, r: 'goal', tuck: sh.tuck, x: sh.x, y: sh.y });
    const pp = this.pen[1 - t].length > this.pen[t].length, sh_ = this.pen[t].length > this.pen[1 - t].length;
    if (pp) { this.pp[t][0]++; this.pen[1 - t].shift(); }
    const e = { t, s: s.p, as: as.map(a => a.p), per: this.period, clock: this.clock, pp, sh: sh_, own, en, oneT: !!(sh && sh.oneT), tuck: !!(sh && sh.tuck), scorer: s, x: sh ? sh.x : 0, y: sh ? sh.y : 0, dist: sh ? sh.dist : 0 };
    this.log.push(e); this.addMom(t, 0.3); this.car = null; this.recv = null;
    this.state = 'goal'; this.t = 0; this.ev('goal', e);
  }
  afterGoal() {
    if (this.practice) return this.setPractice();
    if (this.period > 3) return this.finish();            // overtime is sudden death, playoffs included
    if (this.clock <= 0) return this.endPeriod(); this.setFaceoff(0, 0);
  }
  endPeriod() {
    this.car = null; this.shot = null; this.recv = null;
    if (this.period >= 3 && this.score[0] !== this.score[1]) return this.finish();
    if (this.period >= 4 && !this.cfg.playoff) return this.startShootout();
    this.state = 'periodEnd'; this.t = 0; this.ev('horn');
  }
  nextPeriod() {
    this.period++; for (const g of this.g) g.out = false; this.wantPull = false; if (this.period === 3) this.clutch(); this.ot = this.period > 3 && !this.cfg.playoff; this.clock = this.period > 3 ? (this.cfg.playoff ? this.periodLen : Math.min(45, this.periodLen)) : this.periodLen;
    if (this.period > 3) this.sudden = true;
    for (let t = 0; t < 2; t++) this.energy[t] = [1, 1];
    this.setFaceoff(0, 0);
  }
  clutch() { for (const T of this.teams) { const all = new Set([...T.lines.flatMap(l => [...l.F, ...l.D]), T.G]); for (const p of all) if (p.clutch) p.a = p.a.map(v => Math.min(11, v + .7)); } }
  // enough to carry on after the phone closes the app
  save() { return { slowT: this.slowT, slowed: this.slowed, score: this.score, period: this.period, clock: this.clock, time: this.time, shots: this.shots, hits: this.hits, fow: this.fow, pp: this.pp, poss: this.poss, energy: this.energy, mom: this.mom, over: this.state === 'over', so: this.so ? 1 : 0, between: this.state === 'periodEnd' ? 1 : 0, pen: this.pen.map(l => l.map(q => ({ id: q.id, left: q.left, why: q.why }))), stats: [...this.stats], log: this.log.map(e => ({ t: e.t, s: { id: e.s.id, name: e.s.name }, as: e.as.map(p => ({ id: p.id, name: p.name })), per: e.per, clock: e.clock, pp: e.pp, sh: e.sh, en: e.en, oneT: e.oneT })), fight: this.fight }; }
  restore(o) { for (const k of ['score', 'period', 'clock', 'time', 'shots', 'hits', 'fow', 'pp', 'poss', 'energy', 'mom', 'log', 'fight', 'slowT', 'slowed']) if (o[k] != null) this[k] = o[k]; this.stats = new Map(o.stats); const find = id => { for (const [t, T] of this.teams.entries()) for (const l of T.lines) for (const p of [...l.F, ...l.D]) if (p.id === id) return p; return null; };
    this.pen = o.pen.map(l => l.map(q => ({ ...q, p: find(q.id) })).filter(q => q.p)); if (this.period >= 3) this.clutch(); this.ot = this.period > 3 && !this.cfg.playoff; if (o.so) { this.period = Math.max(4, this.period); return this.startShootout(); } if (o.between) { this.clock = 0; this.endPeriod(); return; } this.setFaceoff(0, 0); }
  finish() { this.state = 'over'; this.t = 0; this.car = null; this.ev('over'); }

  // ---------- shootout ----------
  startShootout() {
    for (const g of this.g) g.out = false; this.so = { rnd: 0, side: 0, marks: [[], []], t: 0 }; this.pen = [[], []]; this.ot = false; this.ev('shootout'); this.soSetup();
  }
  soSetup() {
    const so = this.so, t = so.side; const all = this.teams[t].lines.flatMap(l => l.F); const u = [...new Map(all.map(p => [p.id, p])).values()].sort((a, b) => b.a[1] + b.a[2] - a.a[1] - a.a[2]);
    const p = u[so.rnd % u.length], d = dirOf(t); this.pen = [[], []];
    this.buildSkaters(); const s = this.sk[0]; Object.assign(s, { t, p, slot: 'C', x: -d * 20, y: 0, vx: 0, vy: 0, face: d > 0 ? 0 : Math.PI, en: 1 }); this.sk = [s];
    for (const g of this.g) { g.x = -dirOf(g.t) * (R.GL - 13); g.y = 0; g.lagx = 0; g.lagy = 0; g.hold = 0; g.save = 0; g.down = 0; g.beaten = 0; g.react = 0; g.vy = 0; }
    this.shot = null; this.recv = null; this.rebound = 0; this.car = s; this.ctl = t === this.user ? s : null; this.carryPuck(); so.t = 0; so.done = 0; so.aiY = this.rng.range(-26, 26); so.move = this.rng() < 0.5; this.state = 'shootout'; this.ev('soTurn', { t, p });
  }
  stepShootout() {
    const so = this.so; so.t += DT;
    if (so.done > 0) { this.coast(); so.done += DT; if (so.done > 1.9) this.soNext(); return; }
    if (so.t < 1.1) return;
    const s = this.sk[0], d = dirOf(s.t), g = this.g[1 - s.t]; const before = this.score.slice();
    if (s.t === this.user) { this.control(); if (this.car === s) { s.dx = this.inp.x; s.dy = this.inp.y; if (hyp(s.dx, s.dy) < 0.15) s.dx = d * 0.5; } }
    else if (this.car === s) {
      const rem = (d * R.GL - s.x) * d; s.dx = d; s.dy = clamp((rem > 90 ? so.aiY - s.y : -s.y * 0.3 + so.aiY * 0.5) / 30, -1, 1); s.turbo = false;
      if (so.move && rem < 62 && s.dekeCd <= 0) { this.deke(s, { x: 0, y: -sign(g.y || so.aiY) }); }
      if (rem < (so.move ? 34 : 70)) this.doShot(s, this.aiAim(s), 0.25);
    }
    if (this.car !== s && !this.shot) { s.dx = 0; s.dy = 0; }
    this.move(s);
    // you steer your own goalie in the shootout
    if (g.t === this.user && Math.abs(this.inp.y) > 0.15 && !(this.shot && g.react > 0)) { this.moveGoalie(g); g.y = clamp(g.y + this.inp.y * 95 * DT, -16, 16); } else this.moveGoalie(g);
    const st = this.state; this.movePuckSO();
    if (this.state === 'goal') { this.state = 'shootout'; this.score = before; this.log.length = this.soLog ?? this.log.length; so.done = 0.01; so.marks[s.t].push(1); this.ev('soGoal', { t: s.t }); return; }
    if (g.hold > 0 || (this.shot === null && !this.car) || (this.shot && !this.shot.live) || (this.car === s && (s.x * d > R.GL + 4)) || so.t > 12) { g.hold = 0; so.done = 0.01; so.marks[s.t].push(0); this.car = null; this.ev('soMiss', { t: s.t }); this.state = 'shootout'; }
  }
  movePuckSO() { this.soLog = this.log.length; const keep = this.stats; this.stats = new Map(); const sh = this.shots.slice(); const pr = this.practice; this.movePuck(); this.stats = keep; this.shots = sh; this.practice = pr; if (this.state === 'goal') this.events = this.events.filter(e => e.type !== 'goal'); }
  soNext() {
    const so = this.so, [a, b] = so.marks.map(m => m.reduce((x, y) => x + y, 0)), na = so.marks[0].length, nb = so.marks[1].length;
    const left = [Math.max(0, 3 - na), Math.max(0, 3 - nb)];
    let win = -1; if (na >= 3 && nb >= 3) { if (na === nb && a !== b) win = a > b ? 0 : 1; } else if (a > b + left[1]) win = 0; else if (b > a + left[0]) win = 1;
    if (win >= 0) { so.win = win; this.score[win]++; return this.finish(); }
    if (so.side === 0) so.side = 1; else { so.side = 0; so.rnd++; }
    this.soSetup();
  }

  // ---------- practice ----------
  setPractice() { this.practice = true; this.energy = [[1, 1], [1, 1]]; this.pen = [[], []]; const U = Math.max(0, this.user); this.clock = this.periodLen; this.setFaceoff(0, 0); this.state = 'play';
    const dummy = this.drill === 'hit' ? this.sk.find(s => s.t !== U && s.slot === 'C') : null; this.sk = this.sk.filter(s => s.t === U || s === dummy);
    const c = this.ctl; if (dummy) { dummy.x = 70; dummy.y = 0; dummy.dummy = true; this.car = dummy; } else this.car = c; this.carryPuck(); this.last = []; this.ev('practice'); }

  // ---------- AI ----------
  openness(s) { let m = 80; for (const o of this.sk) if (o.t !== s.t && o.down <= 0) m = Math.min(m, hyp(o.x - s.x, o.y - s.y)); return m; }
  lane(x0, y0, x1, y1, t) {   // 1 = clean passing lane, 0 = blocked
    let v = 1; for (const o of this.sk) if (o.t !== t && o.down <= 0) { const [d, k] = segDist(o.x + o.vx * 0.12, o.y + o.vy * 0.12, x0, y0, x1, y1); if (k > 0.05 && k < 0.98) v = Math.min(v, clamp((d - 5) / 15, 0, 1)); } return v;
  }
  shotQ(x, y, t) {  // rough scoring chance from a spot
    const d = dirOf(t), dx = d * R.GL - x; if (dx * d < 6) return 0; const dist = hyp(dx, y), ang = Math.abs(Math.atan2(y, dx * d));
    return Math.exp(-Math.pow(dist / 105, 2)) * Math.pow(Math.max(0, Math.cos(ang)), 1.4);
  }
  aiAim(s) { const g = this.g[1 - s.t]; if (g.out) return { y: this.rng.range(-5, 5) }; const o = g.y + g.vy * 0.05; let y = o > 0 ? -1 : 1; if (this.rng() < 0.22) y *= -1; return { y: y * this.rng.range(7, 12.5) }; }
  assignRoles() {
    // one chaser per team; the user's skater counts as the chaser when it is close enough
    const q = this.interceptPoint(0.3); this.chaser = [null, null]; this.second = [null, null];
    for (let t = 0; t < 2; t++) {
      if (this.car && this.car.t === t) continue; const d = dirOf(t);
      const l = this.sk.filter(s => s.t === t && s.down <= 0).map(s => [s, this.timeTo(s, ...q) + ((s.x - q[0]) * d > 6 ? 0.3 : 0) + (s === this.chPrev?.[t] ? -0.15 : 0)]).sort((a, b) => a[1] - b[1]);
      if (!l.length) continue;
      if (t === this.user && this.ctl) { const u = l.findIndex(z => z[0] === this.ctl); const beat = this.car && (this.ctl.x - this.car.x) * d > 4, near = u >= 0 && !beat && l[u][1] < l[0][1] + 0.35;   // if he has beaten you, a teammate steps up
        const o = l.filter(z => z[0] !== this.ctl); this.chaser[t] = near ? null : o[0]?.[0]; this.second[t] = near ? o[0]?.[0] : o[1]?.[0]; }
      else { this.chaser[t] = l[0][0]; this.second[t] = l[1]?.[0]; }
    }
    this.chPrev = this.chaser.slice();
  }
  think(s) {
    const U = this.user;
    if (s === this.ctl && s.t === U) {
      const i = this.inp;
      if (this.recv && this.recv.s === s && !this.car) return this.steerToPuck(s);
      if (this.g[U].hold > 0) { s.dx = 0; s.dy = 0; return; }
      s.dx = i.x; s.dy = i.y; return;
    }
    s.turbo = false;
    if (s.dummy) { s.dx = 0; s.dy = Math.sin(this.time * 1.2) * .3; return; }
    if (s === this.car) return this.carrierAI(s);
    if (this.recv && this.recv.s === s) { this.steerToPuck(s); if (s.t !== U && !this.recv.set) { this.recv.set = 1; const v = this.shotQ(s.x, s.y, s.t); if (v > 0.28 && this.rng() < 0.62 && this.openness(s) > 14) this.recv.oneT = true; } return; }
    const d = dirOf(s.t), p = this.puck; let tx, ty, urgent = false;
    const teamHas = this.car ? this.car.t === s.t : this.recv ? this.recv.s.t === s.t : this.g[s.t].hold > 0;
    if (!teamHas && s === this.chaser[s.t] && !(this.g[1 - s.t].hold > 0)) {
      if (this.car) {                                        // pressure the carrier from the net side
        const c = this.car, gx = -d * R.GL, dd = hyp(c.x - s.x, c.y - s.y), k = clamp(dd / 150, 0, 0.55) * clamp(-c.vx * d / 80, 0, 1);
        tx = lerp(p.x + c.vx * 0.22, gx, k * 0.5); ty = lerp(p.y + c.vy * 0.22, 0, k * 0.5); if (dd < 24) { const e = hyp(p.x - s.x, p.y - s.y) || 1; tx = p.x + (p.x - s.x) / e * 16; ty = p.y + (p.y - s.y) / e * 16; } urgent = dd < 90 || (c.x - s.x) * d < 0;
        const ck = this.user >= 0 && s.t !== U ? this.diff.check : 1;
        if (dd < 27 && s.chkCd <= 0 && this.rng() < (c.turbo ? 2.2 : 1) * (0.55 + s.p.a[3] * 0.09) * ck * DT * (0.6 + 0.35 * (this.cfg.sys ? this.cfg.sys[s.t] : 0) + clamp((c.hasT - 2) * 0.3, 0, 1.2))) this.bodyCheck(s);
      } else { const [ix, iy] = this.lead(s); tx = ix; ty = iy; urgent = true; }
    } else if (teamHas) [tx, ty] = this.attackSpot(s);
    else [tx, ty] = this.defendSpot(s);
    this.steer(s, tx, ty, urgent);
  }
  lead(s) { const p = this.puck; let t = 0.1; for (let k = 0; k < 4; k++) { const f = 1 - t * 0.25; t = Math.min(1.4, hyp(p.x + p.vx * t * f - s.x, p.y + p.vy * t * f - s.y) / (105 + s.p.a[0] * 4.2)); } const o = { x: p.x + p.vx * t * 0.85, y: p.y + p.vy * t * 0.85 }; rinkPush(o, 5); return [o.x, o.y]; }
  steerToPuck(s) {
    const p = this.puck, v = hyp(p.vx, p.vy) || 1, ux = p.vx / v, uy = p.vy / v; let k = (s.x - p.x) * ux + (s.y - p.y) * uy; k = Math.max(k, 0);
    const tx = p.x + ux * k, ty = p.y + uy * k, off = hyp(tx - s.x, ty - s.y);
    if (off < 5) { s.dx = s.vx / 160; s.dy = s.vy / 160; } else { s.dx = (tx - s.x) / Math.max(off, 12) * 1.2; s.dy = (ty - s.y) / Math.max(off, 12) * 1.2; s.turbo = off > 25; }
  }
  steer(s, tx, ty, urgent) {
    let dx = tx - s.x, dy = ty - s.y; const d = hyp(dx, dy); const k = clamp(d / 26, 0, 1); if (d > 0.1) { dx = dx / d * k; dy = dy / d * k; }
    for (const o of this.sk) if (o !== s && o.t === s.t) { const ox = s.x - o.x, oy = s.y - o.y, q = hyp(ox, oy) || 1; if (q < 26) { dx += ox / q * (26 - q) / 26 * 0.8; dy += oy / q * (26 - q) / 26 * 0.8; } }
    // go around the nets instead of into them
    for (const e of [1, -1]) { const nx = e * (R.GL + 8); if (Math.abs(s.x - nx) < 26 && Math.abs(s.y) < 24 && Math.abs(tx - nx) < 60) { if ((s.x - nx) * (tx - nx) < 0 || Math.abs(s.x - nx) < 12) dy += sign(s.y || ty) * 0.9; } }
    s.dx = dx; s.dy = dy; s.turbo = urgent && d > 30 && s.en > 0.25;
  }
  attackSpot(s) {
    const d = dirOf(s.t), p = this.car || this.puck, px = p.x * d, side = s.slot[0] === 'L' ? -d : s.slot[0] === 'R' ? d : 0; const w = Math.sin(this.time * 0.9 + s.ph) , w2 = Math.cos(this.time * 0.7 + s.ph * 2);
    const near = side && sign(p.y) === sign(side); let x, y; const isD = s.slot.endsWith('D');
    const carD = this.car && this.car.slot.endsWith('D');
    if (px > R.BLUE - 4) {
      if (isD) { x = R.BLUE + 14 + w * 6; y = side * 42 + p.y * 0.18; if (carD && !near) x += 6; }
      else if (s.slot === 'C') { x = 196 + w * 22; y = -clamp(p.y, -50, 50) * 0.35 + w2 * 12; if (hyp(p.x * d - x, p.y - y) < 34) { x -= 40; } }
      else if (near && this.car !== s) { x = 228 + w * 16; y = side * (68 + w2 * 12); if (hyp(px - x, p.y - y) < 45) { x = 172 + w * 14; y = side * 50; } }
      else { x = 236 + w * 10; y = side * (24 + w2 * 7); }
      // drift to space if covered
      const op = this.nearestOpp(s); if (op && !isD) { const q = hyp(op.x - s.x, op.y - s.y); if (q < 20) { x += (s.x - op.x) * d * 0.9; y += (s.y - op.y) * 0.9; } }
      x = Math.min(x, R.GL - 8);
    } else {
      if (isD) { x = px - 58; y = side * 36 + p.y * 0.2; if (carD) { x = px - 14; y = side * 48; } }
      else if (s.slot === 'C') { x = px + 26; y = -p.y * 0.35 + w2 * 18; }
      else { x = px + 74 + w * 14; y = side * (72 + w2 * 10); }
      if (!isD) x = clamp(x, -200, R.BLUE - 9);              // hold the line until the puck goes in
    }
    return [x * d, clamp(y, -R.W + 14, R.W - 14)];
  }
  nearestOpp(s) { let b = null, m = 1e9; for (const o of this.sk) if (o.t !== s.t) { const d = hyp(o.x - s.x, o.y - s.y); if (d < m) { m = d; b = o; } } return b; }
  defendSpot(s) {
    const d = dirOf(s.t), p = this.car || this.puck, px = p.x * d, side = s.slot[0] === 'L' ? -d : s.slot[0] === 'R' ? d : 0, isD = s.slot.endsWith('D');
    let x, y;
    if (px < -R.BLUE + 14) {                                  // our end
      if (isD) { x = -R.GL + 26; y = side * 17 + p.y * 0.16; if (s === this.second[s.t]) { x = lerp(px, -R.GL + 20, 0.45); y = lerp(p.y, 0, 0.45); } }
      if (s === this.second[s.t] && this.car && this.car.t !== s.t && hyp(px + R.GL, p.y) < 135 && px > -R.GL + 25) return [lerp(p.x + this.car.vx * 0.2, -d * R.GL, 0.30), lerp(p.y + this.car.vy * 0.2, 0, 0.30)];
      else if (s.slot === 'C') { x = lerp(px, -R.GL, 0.42) + 14; y = p.y * 0.42; }
      else { x = -148; y = side * 40 + p.y * 0.12; }
      // pick up a man in the dangerous area
      const m = this.mark(s, x * d, y); if (m) { const gx = -d * R.GL, k = isD ? 0.2 : 0.16; return [lerp(m.x + m.vx * 0.15, gx, k), lerp(m.y + m.vy * 0.15, 0, k)]; }
    } else if (px < R.BLUE + 10) {
      const sys = this.cfg.sys ? this.cfg.sys[s.t] : 0;
      if (isD) { x = Math.min(px - 74 - sys * -14, 20); y = side * 30 + p.y * 0.3; }
      else if (s.slot === 'C') { x = px - 34; y = p.y * 0.5; } else { x = px - 26; y = side * 58; }
    } else {                                                  // forecheck
      const sys = this.cfg.sys ? this.cfg.sys[s.t] : 0;
      if (sys < 0) { if (isD) { x = 20; y = side * 32; } else if (s.slot === 'C') { x = 95; y = p.y * 0.35; } else { x = 62; y = side * 50; } return [x * d, y]; }
      if (sys > 0 && !isD && s === this.second[s.t]) return [p.x, p.y * 0.9 + (p.y > 0 ? -14 : 14)];
      if (sys > 0 && isD) { x = R.BLUE + 12; y = side * 46 + p.y * 0.2; return [x * d, clamp(y, -R.W + 12, R.W - 12)]; }
      if (isD) { x = R.BLUE - 24; y = side * 38 + p.y * 0.15; }
      else if (s.slot === 'C') { x = px - 52; y = p.y * 0.4; } else { x = Math.min(px - 40, 175); y = side * 52; }
    }
    return [x * d, clamp(y, -R.W + 12, R.W - 12)];
  }
  mark(s, hx, hy) {
    let b = null, m = 62; const d = dirOf(s.t);
    for (const o of this.sk) if (o.t !== s.t && o !== this.car && o.down <= 0 && o.x * d < -110) {
      if (this.sk.some(q => q.t === s.t && q !== s && q.marking === o && q.markT > this.time - 0.05)) continue;
      const q = hyp(o.x - hx, o.y - hy) - (s.marking === o ? 14 : 0); if (q < m) { m = q; b = o; }
    }
    s.marking = b; s.markT = this.time; return b;
  }
  carrierAI(s) {
    const d = dirOf(s.t), g = this.g[1 - s.t]; const D = this.user >= 0 && s.t !== this.user ? this.diff : EVEN;
    if (s.winding) { s.wind += DT / 0.62; s.dx = d * 0.4; s.dy = 0; if (s.wind >= s.windTo || this.pressure(s) > 0.72) { this.doShot(s, this.aiAim(s), clamp(s.wind, 0, 1)); } return; }
    const op = this.nearestOpp(s), od = op ? hyp(op.x - s.x, op.y - s.y) : 99;
    if (s.think <= 0) {
      s.think = D.think * (0.8 + this.rng() * 0.6);
      const px0 = s.x * d, q = this.shotQ(s.x, s.y, s.t), ln = this.lane(this.puck.x, this.puck.y, d * R.GL, 0, s.t); let sv = (g.out && ln > 0.5 && px0 > -20 ? 0.5 : 0) + q * (0.45 + 0.55 * ln) + (Math.abs(g.vy) > 45 ? 0.1 : 0) + s.p.a[1] * 0.008;
      const px = s.x * d; const pr = clamp(1 - od / 38, 0, 1);
      let best = null, bv = 0;
      for (const m of this.sk) if (m.t === s.t && m !== s && m.down <= 0) {
        const dist = hyp(m.x - s.x, m.y - s.y); if (dist < 26 || dist > 260) continue;
        const l = this.lane(this.puck.x, this.puck.y, m.x + m.vx * 0.25, m.y + m.vy * 0.25, s.t); if (l < 0.35) continue;
        const mq = this.shotQ(m.x, m.y, s.t), o = clamp((this.openness(m) - 10) / 40, 0, 1); let v = (mq * 0.85 * (0.4 + 0.6 * o) + clamp((m.x - s.x) * d / 420, -0.25, 0.22) + o * 0.09) * (0.35 + 0.65 * l) - dist * 0.0003;
        if (px > 90 && m.x * d < R.BLUE) v -= 0.4;
        if (m === this.passBack) v -= 0.06;
        if (v > bv) { bv = v; best = m; }
      }
      const space = clamp(od / 60, 0, 1) * 0.16; const hold = Math.max(q * 0.72, 0.05) + space - pr * 0.16 - Math.min(0.12, Math.max(0, s.hasT - 1.4) * 0.05);
      sv += Math.min(0.22, Math.max(0, s.hasT - 1.2) * 0.05) * (px > 150 ? 1 : 0);
      const n = () => this.rng.range(-0.05, 0.05);
      if ((px > 120 || (g.out && px > -20)) && sv + n() > 0.29 && sv > bv - 0.02) { if (od > 34 && q < 0.55 && this.rng() < 0.55) { s.winding = true; s.wind = 0; s.windTo = this.rng.range(0.4, 0.95); } else this.doShot(s, this.aiAim(s), this.rng.range(0.05, 0.3)); return; }
      if (best && bv + n() > hold && (s.hasT > 0.25 || pr > 0.4)) { this.passBack = s; return this.doPass(s, best); }
      if (pr > 0.35 && s.dekeCd <= 0 && this.rng() < 0.10 + s.p.a[2] * 0.025) { const side = Math.sin(Math.atan2(op.y - s.y, op.x - s.x) - s.face) > 0 ? -1 : 1; const a = s.face + side; this.deke(s, { x: Math.cos(a), y: Math.sin(a) }); }
      // point shot when nothing else is there
      if (px > R.BLUE && px < 150 && s.hasT > 1.1 && ln > 0.4 && this.rng() < 0.16) { s.winding = true; s.wind = 0; s.windTo = 0.9; return; }
      // clear it if trapped deep
      if (px < -170 && pr > 0.55 && s.hasT > 0.9 && !best) { const p = this.puck, a = Math.atan2(sign(s.y) * 90 - s.y, d * 160); p.vx = Math.cos(a) * 270; p.vy = Math.sin(a) * 270; this.release(s, 0.3); this.touch(s); return; }
      // choose where to skate: sample directions and score them
      let ba = 0, bs = -1e9; const goalX = d * (R.GL - 26), wide = sign(s.y || (s.seed - 0.5)) * 20;
      for (let k = 0; k < 14; k++) {
        const a = k / 14 * Math.PI * 2, L = 42, x = s.x + Math.cos(a) * L, y = s.y + Math.sin(a) * L; const o = { x, y }; if (rinkPush(o, 9)) { if (hyp(o.x - x, o.y - y) > 14) continue; }
        const togo = hyp(goalX - x, wide * (px > 110 ? 1 : 0) - y) - hyp(goalX - s.x, wide * (px > 110 ? 1 : 0) - s.y);
        let v = -togo * 0.011; for (const e of this.sk) if (e.t !== s.t && e.down <= 0) { const q = hyp(e.x + e.vx * 0.2 - x, e.y + e.vy * 0.2 - y); if (q < 42) v -= (42 - q) / 42 * 0.85; }
        v += Math.cos(angDiff(a, s.face)) * 0.16; if (x * d > R.GL - 8) v -= 0.5; v += this.rng.range(0, 0.08); if (v > bs) { bs = v; ba = a; }
      }
      s.ax = Math.cos(ba); s.ay = Math.sin(ba); s.go = px > -60 && od > 30 && s.en > 0.35;
    }
    s.dx = s.ax ?? d; s.dy = s.ay ?? 0; s.turbo = !!s.go;
  }
}
