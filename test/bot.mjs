// Scripted stand-ins for a person on the controls, shared by human.mjs and dynamic.mjs
import { R } from '../js/match.js'; import { makeRng, hyp, clamp, sign } from '../js/util.js';
let id = 1; const mk = (r, k, n) => ({ id: id++, name: 'P P', num: 1, pos: k, a: [0, 0, 0, 0].map(() => clamp(Math.round(n + r.gauss()), 1, 10)), look: 0 }); export const team = (r, n) => ({ lines: [0, 1].map(() => ({ F: [0, 1, 2].map(() => mk(r, 'F', n)), D: [0, 1].map(() => mk(r, 'D', n)) })), G: mk(r, 'G', n) });
// each bot sees the game with a delay and only re-decides every so often, like a person
export function bot(kind, r) {
  const B = { casual: { d: .34, e: .5, sh: 80 }, good: { d: .2, e: .2, sh: 95 }, rush: { d: .2, e: .25, sh: 70 }, neutral: { d: .2, e: .2, sh: 95 }, slap: { d: .2, e: .2, sh: 190 }, tuck: { d: .15, e: .1, sh: 0 }, oneT: { d: .2, e: .2, sh: 60 }, stall: { d: .2, e: .2, sh: 0 }, idle: { d: 1, e: 0, sh: 0 }, hitspam: { d: .1, e: .2, sh: 90 } }[kind]; let t = 0, o = { x: 0, y: 0, shoot: false, pass: false, turbo: false }, hold = 0, tap = {};
  return m => {
    const u = m.ctl; if (kind === 'idle' || !u) return { x: 0, y: 0 }; for (const k of ['pass', 'shoot', 'turbo', 'swap']) if (tap[k] > 0) { tap[k] -= 1 / 60; o[k] = tap[k] > 0; }
    if (m.state === 'faceoff') { const w = m.fo.drop + .24 + r() * .12; if (m.t > w && !(tap.pass > 0)) tap.pass = .08, o.pass = true; return { ...o }; }
    t -= 1 / 60; if (t > 0) return { ...o }; t = B.d * (.7 + r() * .6); const n = () => r.gauss() * B.e; const go = (x, y) => { const a = Math.atan2(y - u.y, x - u.x) + n(); o.x = Math.cos(a); o.y = Math.sin(a); }; const G = R.GL, has = m.car === u, g = m.g[1];
    if (has) {
      const d = hyp(G - u.x, u.y), op = Math.min(...m.sk.filter(s => s.t === 1 && s.down <= 0).map(s => hyp(s.x - u.x, s.y - u.y)));
      if (kind === 'stall') { go(u.x > -200 ? -260 : u.x - 5, u.y > 0 ? 95 : -95); if (op < 30) tap.pass = .08, o.pass = true; return { ...o }; }
      if (kind === 'tuck') { if (d > 60) go(G - 34, sign(u.y || 1) * 30); else { go(G - 5, -sign(u.y) * 14); if (!(tap.turbo > 0) && r() < .5) tap.turbo = .08, o.turbo = true; } if (u.x > G - 12) go(G, 0); return { ...o }; }
      if (kind === 'oneT' && u.x > 110) { const mt = m.sk.filter(s => s.t === 0 && s !== u && s.x > 150).sort((a, b) => hyp(G - a.x, a.y) - hyp(G - b.x, b.y))[0]; if (mt) { go(mt.x, mt.y); tap.pass = .08; o.pass = true; wantOne = .12; return { ...o }; } }
      if (d < B.sh && u.x < G - 12) { const y = kind === 'neutral' ? 0 : (kind === 'casual' ? r() - .5 : -g.y) || 1; o.x = kind === 'neutral' ? 0 : .3; o.y = kind === 'neutral' ? 0 : sign(y); tap.shoot = kind === 'slap' ? .62 : kind === 'casual' ? .3 : .16; o.shoot = true; t = tap.shoot + .05; return { ...o }; }
      go(d < 130 ? G - 40 : G - 30, kind === 'rush' ? 0 : clamp(u.y * .7, -60, 60)); if (op < 30 && kind !== 'rush' && r() < (kind === 'casual' ? .4 : .7)) { if (r() < .7) tap.pass = .08, o.pass = true; else tap.turbo = .08, o.turbo = true; } else if (kind !== 'casual' && op > 45) o.turbo = true, tap.turbo = .5; return { ...o };
    }
    if (m.recv && m.recv.s === u) { o.x = .2; o.y = -sign(g.y || 1); if ((kind === 'oneT' || kind === 'good') && u.x > 130 && r() < .9) tap.shoot = .08, o.shoot = true; return { ...o }; }
    if (m.g[0].hold > 0) { if (r() < .5) tap.pass = .08, o.pass = true; return { ...o }; }
    const c = m.car || m.puck; if (+process.env.MAN && !(tap.swap > 0) && m.sk.some(s => s.t === 0 && s.down <= 0 && hyp(s.x - c.x, s.y - c.y) + 25 < hyp(u.x - c.x, u.y - c.y)) && r() < +process.env.MAN) tap.swap = .08, o.swap = true; go(c.x + (c.vx || 0) * .25 - (m.car ? 8 : 0), c.y + (c.vy || 0) * .25); const dd = hyp(c.x - u.x, c.y - u.y); if (dd > 60 && kind !== 'casual') tap.turbo = .3, o.turbo = true;
    if (m.car && dd < (kind === 'hitspam' ? 60 : 30) && r() < (kind === 'casual' ? .4 : .65)) { if (r() < (+process.env.POKE || 0)) tap.pass = .08, o.pass = true; else tap.shoot = .08, o.shoot = true; } return { ...o };
  };
} let wantOne = 0;
