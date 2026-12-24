// All-Star Skills: the rules and physics of the three events. No drawing and no DOM, so bots can play them in node.
import { R, DT, rinkPush } from './match.js';
import { clamp, lerp, hyp, angDiff, sign, makeRng } from './util.js';
import { FIRST, LAST, TEAMS } from './data.js';

export const EVENTS = {
  skate: { n: 'Fastest Skater', s: 'One lap. Fastest time wins.', low: true, how: ['ONE LAP AROUND THE RINK, BEHIND BOTH NETS', 'STEER WITH THE STICK', 'TAP STRIDE WHEN THE BAR IS GREEN'] },
  pass: { n: 'Passing Challenge', s: '30 seconds. Most points wins.', low: false, how: ['POINT AT A LIT TARGET AND TAP PASS', 'CENTER 5   MIDDLE 3   EDGE 1', 'GET CLOSE AND TAP SAUCER TO CLEAR A BARRIER'] },
  aim: { n: 'Accuracy Shooting', s: 'Break four targets. Fastest time wins.', low: true, how: ['MOVE THE SIGHT ONTO A TARGET', 'HOLD SHOOT, LET GO IN THE GREEN', 'WEAK SHOTS DIP AND ONLY CRACK THE FOAM'] },
};
export const ORDER = ['skate', 'pass', 'aim'];
export const show = (ev, v) => v == null ? '--' : EVENTS[ev].low ? (v >= 99 ? 'DNF' : v.toFixed(3)) : String(v);
export const better = (ev, a, b) => b == null || (EVENTS[ev].low ? a < b : a > b);

// five invented all-stars, each a little better at some things than others
export function makeField(seed, mine = 21) {
  const r = makeRng(seed), used = new Set([mine]), f = [];
  while (f.length < 5) { const t = r.int(0, 31); if (used.has(t)) continue; used.add(t); f.push({ t, name: r.pick(FIRST) + ' ' + r.pick(LAST), look: r.int(0, 9999), res: { skate: +clamp(13.95 + r.gauss() * .4, 13.1 + r() * .2, 15.2).toFixed(3), pass: Math.round(clamp(102 + r.gauss() * 13, 70, 134)), aim: +clamp(9 + r.gauss() * 1.2, 6.9 + r() * .5, 13).toFixed(3) } }); }
  return f;
}
export function rank(ev, field, mine) { const l = [...field.map((p, i) => ({ i, v: p.res[ev] })), { i: -1, v: mine }]; return l.sort((a, b) => (EVENTS[ev].low ? a.v - b.v : b.v - a.v) || a.i - b.i); }

const none = { x: 0, y: 0, shoot: false, pass: false, turbo: false };
class Base {
  constructor() { this.t = 0; this.wait = 3; this.on = false; this.over = false; this.ev = []; this.prev = none; }
  step(i) {
    const p = this.prev; this.hit = k => i[k] && !p[k]; this.rel = k => !i[k] && p[k];
    if (!this.on && !this.over) { const a = Math.ceil(this.wait); this.wait -= DT; if (this.wait <= 0) { this.on = true; this.ev.push(['go']); } else if (Math.ceil(this.wait) < a) this.ev.push(['count']); }
    else if (this.on) this.t += DT;
    this.play(i); this.prev = { x: i.x, y: i.y, shoot: !!i.shoot, pass: !!i.pass, turbo: !!i.turbo };
  }
  end(v) { if (this.over) return; this.over = true; this.on = false; this.result = v; this.ev.push(['end']); }
}

// ---------- fastest skater ----------
export const LANE = { X: 221, R: 62 };                       // the inside line: two straights and a half circle behind each net
export function lanePush(o, r) { const cx = clamp(o.x, -LANE.X, LANE.X), dx = o.x - cx, d = hyp(dx, o.y) || 1, m = LANE.R + r; if (d >= m) return null; const nx = dx / d, ny = o.y / d || 1; o.x = cx + nx * m; o.y = ny * m; return [nx, ny]; }
const PR = LANE.R + 13, ARC = Math.PI * PR, LAP = 4 * LANE.X + 2 * ARC;
// a point on the racing line, d from the start line (bottom straight, heading right)
export function racePoint(d) {
  d = ((d % LAP) + LAP) % LAP; const X = LANE.X;
  if (d < X) return [d, PR, 0]; d -= X;
  if (d < ARC) { const a = Math.PI / 2 - d / PR; return [X + Math.cos(a) * PR, Math.sin(a) * PR, a - Math.PI / 2]; } d -= ARC;
  if (d < 2 * X) return [X - d, -PR, Math.PI]; d -= 2 * X;
  if (d < ARC) { const a = -Math.PI / 2 - d / PR; return [-X + Math.cos(a) * PR, Math.sin(a) * PR, a - Math.PI / 2]; } d -= ARC;
  return [-X + d, PR, 0];
}
const TAU = 1.7;
export const ghostAt = (t, T) => LAP * (t - TAU * (1 - Math.exp(-t / TAU))) / (T - TAU * (1 - Math.exp(-T / TAU)));
export class Skate extends Base {
  constructor(o = {}) { super(); this.rival = o.rival || 14; this.x = -8; this.y = PR + 3; this.h = 0; this.v = 0; this.ph = 0; this.cp = 0; this.stride = 0; this.T = .6; this.perfect = 0; this.split = null; }
  play(i) {
    const m = hyp(i.x, i.y);
    if (!this.on) { if (this.over) { this.v *= .985; this.x += Math.cos(this.h) * this.v * DT; this.y += Math.sin(this.h) * this.v * DT; rinkPush(this, 6); lanePush(this, 3); this.stride += this.v * DT; } else if (this.wait < .6 && this.hit('shoot')) { this.jump = true; this.ev.push(['stride', 'EARLY']); } return; }
    if (this.t > 45) return this.end(99);
    if (!this.off) { const tap = this.hit('shoot'); if (tap && this.t < .32 && !this.jump) { this.off = true; this.v = 44; this.ph = 0; this.ev.push(['stride', 'GREAT START']); } else if (tap || (m > .25 && this.t > .32)) { this.off = true; this.v = 18; } else return; }
    else if (this.hit('shoot')) {
      const p = this.ph; if (p < .55) { this.v = Math.max(20, this.v - 5); this.ev.push(['stride', 'EARLY']); } else if (p >= .8 && p <= 1.14) { this.v += 8.2; this.perfect++; this.ev.push(['stride', 'PERFECT']); } else { this.v += 4; this.ev.push(['stride', 'GOOD']); } this.ph = 0;
    }
    this.T = lerp(.64, .46, clamp(this.v / 120, 0, 1)); this.ph += DT / this.T; if (this.ph > 1.4) this.ph = .3;
    if (m > .25) { const d = angDiff(Math.atan2(i.y, i.x), this.h), q = clamp(d, -3.3 * DT, 3.3 * DT); this.h += q; this.v *= 1 - Math.abs(q) * .085; if (Math.abs(d) > 1.2) this.v *= 1 - .9 * DT; }
    this.v += (m > .25 ? 53 : 16) * DT - this.v * .55 * DT;
    const px = this.x; this.x += Math.cos(this.h) * this.v * DT; this.y += Math.sin(this.h) * this.v * DT; this.stride += this.v * DT;
    for (const [n, s, soft] of [[rinkPush(this, 6), 1, .5], [lanePush(this, 3), -1, .9]]) if (n) { const c = Math.cos(this.h), q = Math.sin(this.h), d = (c * n[0] + q * n[1]) * s; if (d > 0) { const tx = c - d * n[0] * s, ty = q - d * n[1] * s; if (hyp(tx, ty) > .05) this.h = Math.atan2(ty, tx); this.v *= 1 - d * .5; if (d * this.v > 25) this.ev.push(['bump', s]); } this.v *= 1 - soft * DT; if (s < 0) this.ev.push(['cone']); }
    const c = this.cp; if (c === 0 && this.x > 270 && this.y < 0) this.cp = 1; else if (c === 1 && this.x < 0 && this.y < 0) { this.cp = 2; let lo = 0, hi = this.rival; for (let k = 0; k < 20; k++) { const md = (lo + hi) / 2; if (ghostAt(md, this.rival) < LAP / 2) lo = md; else hi = md; } this.split = this.t - lo; this.ev.push(['split', this.split]); } else if (c === 2 && this.x < -270 && this.y > 0) this.cp = 3;
    else if (c === 3 && px < 0 && this.x >= 0 && this.y > 0) this.end(+(this.t - DT * this.x / Math.max(this.x - px, .01)).toFixed(3));
  }
}

// ---------- passing challenge ----------
export const PASS_TIME = 30;
export const ZONES = [[3.5, 5], [9, 3], [16, 1]];
export class Pass extends Base {
  constructor() {
    super(); this.x = 0; this.y = 0; this.vx = 0; this.vy = 0; this.h = 0; this.aim = 0; this.pts = 0; this.load = 0; this.pucks = []; this.stride = 0; this.swing = 0; this.n = 0; this.made = 0;
    // v: the board runs up and down the rink; otherwise it runs along it. bar: a barrier in front that only a saucer pass clears
    this.tg = [{ x: 185, y: -14, v: 1, bar: 1 }, { x: 104, y: -70, mv: 1 }, { x: -104, y: -70, mv: -1 }, { x: -185, y: -14, v: 1, bar: 1 }, { x: -62, y: 86 }, { x: 62, y: 86 }].map(q => ({ ...q, bx: q.x, lit: true, fl: 0 }));
  }
  play(i) {
    for (const q of this.tg) { q.fl = Math.max(0, q.fl - DT); if (q.mv) { q.px = q.x; q.x = q.bx + Math.sin(this.t * 1.5) * 30 * q.mv; q.sp = (q.x - q.px) / DT; } }
    const m = this.over ? 0 : hyp(i.x, i.y), k = this.on ? 1 : 0; this.vx += ((m > .25 ? i.x * 92 * k : 0) - this.vx) * 6 * DT; this.vy += ((m > .25 ? i.y * 92 * k : 0) - this.vy) * 6 * DT; this.x = clamp(this.x + this.vx * DT, -100, 100); this.y = clamp(this.y + this.vy * DT, -30, 44); this.stride += hyp(this.vx, this.vy) * DT; this.swing = Math.max(0, this.swing - DT); this.load = Math.max(0, this.load - DT);
    if (m > .25) this.aim += clamp(angDiff(Math.atan2(i.y, i.x), this.aim), -10 * DT, 10 * DT); this.h = this.aim; this.line = this.assist();
    if (this.on && this.load <= 0) for (const [b, up] of [['pass', false], ['turbo', true]]) if (this.hit(b)) { const s = up ? 185 : 285, a = this.line.a; this.pucks.push({ x: this.x + Math.cos(a) * 9, y: this.y + Math.sin(a) * 9, vx: Math.cos(a) * s, vy: Math.sin(a) * s, up, t: 0, z: 0, l: 2.2 }); this.load = .8; this.swing = .2; this.n++; this.ev.push(['pass', up]); break; }
    for (const p of this.pucks) this.fly(p); this.pucks = this.pucks.filter(p => p.l > 0);
    if (this.on && this.t >= PASS_TIME) { this.on = false; this.closing = 1; } if (this.closing > 0 && !this.over) { this.closing -= DT; if (!this.pucks.some(p => !p.dead) || this.closing <= 0) this.end(this.pts); }
  }
  // a thumb is coarser than a stick blade, so the pass leans toward the middle of the target you are pointing at
  assist() {
    let b = null, bd = .22; for (const q of this.tg) if (q.lit) { const lead = q.mv ? (q.sp || 0) * hyp(q.x - this.x, q.y - this.y) / 285 : 0, a = Math.atan2(q.y - this.y, q.x + lead - this.x), d = Math.abs(angDiff(a, this.aim)); if (d < bd) { bd = d; b = { q, a }; } }
    return b ? { a: this.aim + angDiff(b.a, this.aim) * .3, q: b.q } : { a: this.aim, q: null };
  }
  fly(p) {
    const ox = p.x, oy = p.y; p.t += DT; p.l -= DT; p.x += p.vx * DT; p.y += p.vy * DT; if (p.up) { const k = p.t / .66; if (k < 1) p.z = 64 * k * (1 - k); else { p.z = 0; p.up = false; } }
    if (p.dead) { p.vx *= .95; p.vy *= .95; rinkPush(p, 2); return; }
    for (const q of this.tg) {
      if (q.bar && p.z < 5) { const bx = q.x - sign(q.x) * 38; if ((ox - bx) * (p.x - bx) <= 0 && ox !== p.x && Math.abs(p.y - q.y) < 21) { p.x = ox; p.vx *= -.35; p.dead = true; p.l = .8; this.ev.push(['bar', q]); return; } }
      const cross = q.v ? (ox - q.x) * (p.x - q.x) <= 0 : (oy - q.y) * (p.y - q.y) <= 0; if (!cross) continue; const o = Math.abs(q.v ? p.y - q.y : p.x - q.x); if (o > ZONES[2][0]) continue;
      p.dead = true; p.l = .5; p.x = ox; p.y = oy; p.vx *= -.2; p.vy *= -.2; p.z = 0;
      if (!q.lit) { this.ev.push(['dark', q]); return; } const pt = ZONES.find(z => o <= z[0])[1]; q.lit = false; q.fl = .5; this.pts += pt; this.made++; this.ev.push(['score', q, pt]);
      if (this.tg.every(z => !z.lit)) { this.pts += 5; for (const z of this.tg) z.lit = true; this.ev.push(['clear']); } return;
    }
    const e = rinkPush(p, 2); if (e) { const d = p.vx * e[0] + p.vy * e[1]; p.vx = (p.vx - 1.6 * d * e[0]) * .5; p.vy = (p.vy - 1.6 * d * e[1]) * .5; p.dead = true; p.l = .7; this.ev.push(['wide']); }
  }
}

// ---------- accuracy shooting, in metres on the plane of the goal ----------
export const NET = { w: .915, h: 1.22, r: .165, d: 7 };
export const SWEET = [.6, .87];
export class Aim extends Base {
  constructor(o = {}) { super(); this.rng = makeRng(o.seed ?? (Math.random() * 1e9) | 0); this.cx = 0; this.cy = .62; this.vx = 0; this.vy = 0; this.pow = 0; this.wind = false; this.feed = 0; this.side = 1; this.ready = false; this.shot = null; this.n = 0; this.sw = 0; this.clk = this.rng() * 9; this.tg = [[-1, 1], [1, 1], [-1, 0], [1, 0]].map(([x, u]) => ({ x: x * .69, y: u ? .985 : .235, hp: 2 })); this.sx = this.cx; this.sy = this.cy; }
  play(i) {
    this.clk += DT; const over = this.tg.some(q => q.hp > 0 && hyp(q.x - this.cx, q.y - this.cy) < NET.r); const s = over ? .9 : 1.4, m = hyp(i.x, i.y), g = m > .12 ? m * m * .55 + m * .45 : 0, dx = m ? i.x / m * g : 0, dy = m ? i.y / m * g : 0;
    this.vx += (dx * s - this.vx) * 14 * DT; this.vy += (-dy * s - this.vy) * 14 * DT; this.cx = clamp(this.cx + this.vx * DT, -1.3, 1.3); this.cy = clamp(this.cy + this.vy * DT, .03, 1.5);
    const w = .038 + (this.wind ? .03 + Math.max(0, this.pow - .7) * .12 : 0); this.sx = this.cx + Math.sin(this.clk * 2.3) * w + Math.sin(this.clk * 5.1) * w * .35; this.sy = this.cy + Math.cos(this.clk * 2.9) * w * .9; this.sw = Math.max(0, this.sw - DT);
    if (this.shot) { const q = this.shot; q.t += DT; if (!q.done && q.t >= q.T) this.land(q); if (q.t > q.T + .35) this.shot = null; }
    if (!this.on) return;
    if (!this.ready) { this.feed += DT; if (this.feed >= 1) { this.ready = true; this.ev.push(['take']); } }
    if (this.hit('shoot')) { this.wind = true; this.pow = 0; } if (this.wind) { this.pow = Math.min(1, this.pow + DT / .9);
      if (!i.shoot) { this.wind = false; if (this.ready) this.fire(); else { this.ev.push(['wait']); this.pow = 0; } } }
    if (this.t > 60) this.end(99);
  }
  fire() {
    const p = this.pow, r = this.rng, sc = .022 + Math.max(0, p - SWEET[1]) * 1.5; const x = this.sx + r.gauss() * sc, y = this.sy - Math.max(0, SWEET[0] - p) * .95 + r.gauss() * sc + Math.max(0, p - SWEET[1]) * .9;
    this.shot = { x, y: Math.max(.03, y), p, t: 0, T: lerp(.46, .19, clamp(p / .8, 0, 1)) }; this.ready = false; this.feed = -.5; this.side *= -1; this.sw = .22; this.n++; this.ev.push(['shot', p]);
  }
  land(q) {
    q.done = true; const { x, y } = q; for (const g of this.tg) if (g.hp > 0 && hyp(g.x - x, g.y - y) < NET.r + .035) { const full = q.p >= SWEET[0] - .1; g.hp -= full ? 2 : 1; q.r = 'target'; this.ev.push([g.hp > 0 ? 'crack' : 'break', g]); if (this.tg.every(z => z.hp <= 0)) this.end(+this.t.toFixed(3)); return; }
    const ax = Math.abs(x); if ((Math.abs(ax - NET.w) < .045 && y < NET.h + .04) || (Math.abs(y - NET.h) < .045 && ax < NET.w)) { q.r = 'post'; this.ev.push(['post', x, y]); } else if (ax < NET.w && y < NET.h) { q.r = 'net'; this.ev.push(['net', x, y]); } else { q.r = 'wide'; this.ev.push(['wide', x, y]); }
  }
}
export const make = (ev, o) => new { skate: Skate, pass: Pass, aim: Aim }[ev](o);
export { TEAMS };
