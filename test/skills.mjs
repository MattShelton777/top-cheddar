// Bots of different skill play the three All-Star events. Usage: node test/skills.mjs [runs]
import { make, racePoint, makeField, show, ORDER } from '../js/skills.js'; import { makeRng, hyp, angDiff, sign, clamp } from '../js/util.js';
const N = +process.argv[2] || 200, LV = { mash: { d: .25, e: .3, tap: .15 }, beginner: { d: .3, e: .28, tap: .13 }, casual: { d: .2, e: .16, tap: .085 }, good: { d: .12, e: .08, tap: .045 }, best: { d: .07, e: .03, tap: .02 } };
function run(ev, k, seed) {
  const r = makeRng(seed * 31 + 7), B = LV[k], s = make(ev, { seed, rival: 14 }); let o = { x: 0, y: 0 }, t = 0, tg = null, nextTap = 0, goal = 1, seen = 0; let f = 0; const rel = {};
  while (!s.over && f++ < 60 * 70) {
    for (const b in rel) if ((rel[b] -= 1 / 60) <= 0) { o[b] = false; delete rel[b]; } t -= 1 / 60;
    if (ev === 'skate') {
      if (t <= 0) { t = B.d; let bd = 1e9, at = 0; for (let d = 0; d < 1400; d += 12) { const p = racePoint(d), q = hyp(p[0] - s.x, p[1] - s.y); if (q < bd) { bd = q; at = d; } } const p = racePoint(at + 34 + s.v * B.d * .6), a = Math.atan2(p[1] - s.y, p[0] - s.x) + r.gauss() * B.e * .7; o.x = Math.cos(a); o.y = Math.sin(a); }
      if (s.on) { if (k === 'mash') { if (f % 9 === 0) { o.shoot = true; rel.shoot = .05; } } else if (!s.off) { if (s.t > .2 + r.gauss() * B.tap) { o.shoot = true; rel.shoot = .06; goal = .97 + r.gauss() * B.tap / .5; } } else if (s.ph > goal && !rel.shoot) { o.shoot = true; rel.shoot = .06; goal = .97 + r.gauss() * B.tap / .5; } }
    } else if (ev === 'pass') {
      if (t <= 0 && s.on) { t = B.d; if (!tg || !tg.lit) { tg = s.tg.filter(q => q.lit).sort((a, b) => hyp(a.x - s.x, a.y - s.y) - hyp(b.x - s.x, b.y - s.y))[0]; seen = s.t + B.d; } const a = Math.atan2(tg.y - s.y, tg.x - s.x) + r.gauss() * B.e * .7; o.x = Math.cos(a); o.y = Math.sin(a); const near = !tg.bar || Math.abs(s.x) > 52 && sign(s.x) === sign(tg.x); if (k === 'mash') { o.pass = true; rel.pass = .05; } else if (s.t > seen && s.load <= 0 && near && Math.abs(angDiff(a, s.aim)) < .35) { const b = tg.bar ? 'turbo' : 'pass'; o[b] = true; rel[b] = .06; } }
    } else {
      if (!s.on) { o = { x: 0, y: 0 }; s.step(o); continue; } if (!tg || tg.hp <= 0) tg = s.tg.filter(q => q.hp > 0).sort((a, b) => hyp(a.x - s.cx, a.y - s.cy) - hyp(b.x - s.cx, b.y - s.cy))[0];
      if (t <= 0) { t = B.d; const dx = tg.x - s.sx, dy = tg.y - s.sy, d = hyp(dx, dy), g = clamp(d * 2.6, 0, 1), a = Math.atan2(-dy, dx) + r.gauss() * B.e; o.x = d < .05 ? 0 : Math.cos(a) * g; o.y = d < .05 ? 0 : Math.sin(a) * g; if (k === 'mash' && !o.shoot) { o.shoot = true; rel.shoot = .1; } else if (d < .45 && !o.shoot && s.feed > .3) { o.shoot = true; goal = Math.min(.96, .74 + r.gauss() * B.tap * 1.2); } }
      if (k !== 'mash' && o.shoot && s.pow >= goal && s.ready && (hyp(tg.x - s.sx, tg.y - s.sy) < .13 + B.e * .3 || s.pow > .93)) o.shoot = false;
    }
    s.step({ ...o }); s.ev.length = 0;
  }
  return s;
}
const q = (a, p) => a[Math.min(a.length - 1, a.length * p | 0)];
for (const ev of ORDER) for (const k in LV) { const S = Array.from({ length: N }, (_, i) => run(ev, k, i + 1)), a = S.map(s => s.result ?? 99).sort((x, y) => x - y), beat = S.map((s, i) => makeField(i + 1).filter(p => ev === 'pass' ? p.res.pass < s.result : p.res[ev] > s.result).length); console.log(ev.padEnd(6), k.padEnd(9), 'p10', show(ev, q(a, .1)), ' median', show(ev, q(a, .5)), ' p90', show(ev, q(a, .9)), ' average place', (6 - beat.reduce((x, y) => x + y, 0) / N).toFixed(1), ' wins', (beat.filter(b => b === 5).length / N * 100).toFixed(0) + '%', ev === 'aim' ? 'shots ' + (S.reduce((x, s) => x + s.n, 0) / N).toFixed(1) : ev === 'pass' ? 'passes ' + (S.reduce((x, s) => x + s.n, 0) / N).toFixed(1) + ' made ' + (S.reduce((x, s) => x + s.made, 0) / N).toFixed(1) : 'perfect ' + (S.reduce((x, s) => x + s.perfect, 0) / N).toFixed(1)); }
