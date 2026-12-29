// Dynamic difficulty: where it starts and how results move it. Usage: node test/form.mjs
import { League } from '../js/league.js'; import { Match } from '../js/match.js'; import { makeRng } from '../js/util.js'; import { team } from './bot.mjs';
let bad = 0; const ok = (n, c, x) => { console.log(c ? 'ok  ' : 'FAIL', n, x ?? ''); if (!c) bad++; };
const mk = (diff, games) => { const L = League.create({ team: 3, seed: 5, diff }); L.s.log = games.map(([my, op, d = diff, easy = false]) => ({ my, op, w: my > op, ot: false, d, easy })); L.setDiff('dynamic'); return L.s.dyn; };
ok('no games yet: starts at the level you were on', mk('semi', []) === 1);
const hot = mk('semi', [[5, 1], [4, 1], [7, 0]]); ok('three blowouts on Semi-Pro start above Pro', hot > 2 && hot <= 2.5, hot.toFixed(2));
ok('close wins move it less', mk('semi', [[2, 1], [2, 1], [2, 1]]) < hot);
ok('losing form starts it lower', mk('pro', [[0, 4], [1, 3], [1, 5]]) < 2);
ok('games at another level, simulated or slowed do not count', mk('semi', [[9, 0, 'rookie'], [9, 0, 'sim'], [9, 0, 'semi', true]]) === 1);
const L = League.create({ team: 3, seed: 5, diff: 'semi' }); L.s.log = [{ my: 5, op: 1, w: true }]; L.setDiff('dynamic'); const a = L.s.dyn; L.setDiff('semi'); L.setDiff('dynamic'); ok('switching back and forth does not add up', L.s.dyn === a && a > 1, a.toFixed(2));
// A real save's season: four games before Dynamic, seven on it, then Rookie tapped and Dynamic again
const G = (my, op, d, ot = false, easy = false) => ({ my, op, w: my > op, ot, d, easy }), real = () => [G(1, 2, undefined, true), G(5, 1), G(4, 1), G(7, 0), G(3, 2, 'dynamic', true), G(7, 3, 'dynamic'), G(5, 2, 'dynamic'), G(0, 4, 'dynamic'), G(1, 5, 'dynamic'), G(5, 1, 'dynamic'), G(6, 2, 'dynamic', false, true)];
const old = (dyn, log) => { const Q = League.create({ team: 3, seed: 5, diff: 'dynamic' }); Object.assign(Q.s, { dyn, log }); delete Q.s.dynOn; return new League(Q.s); }, near = (x, y) => Math.abs(x - y) < 1e-9;
const M = old(1.3679999999999999, real()); ok('a save that lost its Dynamic results gets them back', near(M.s.dyn, 2.288), M.s.dyn.toFixed(3));
M.setDiff('rookie'); M.setDiff('dynamic'); ok('trying another level and coming back keeps Dynamic', near(M.s.dyn, 2.288), M.s.dyn.toFixed(3));
ok('also if a game was played after the loss', near(old(1.368 + .44, real().slice(0, 9).concat(G(5, 1, 'dynamic'))).s.dyn, 2.288));
ok('a healthy old save is left alone', near(old(2.288, real()).s.dyn, 2.288) && near(old(1.234, real()).s.dyn, 1.234));
const st = e => L.dynStep(G(6, 2, 'dynamic', false, e), 1); ok('a win counts by the share at full speed', near(st(0), .44) && near(st(.25), .33) && st(1) === 0 && st(true) === 0);
{ const P = League.create({ team: 3, seed: 9, diff: 'dynamic' }), play = () => { const n = P.next(), r = P.simGame(n.h, n.a), me = n.home ? 0 : 1, x = me ? 1 : 6, y = me ? 6 : 1; P.playWeek({ ...r, x, y, ot: false, so: false, played: true, st: [P.box(P.s.teams[n.h], x, y), P.box(P.s.teams[n.a], y, x)] }); }; play(); const a = P.s.dyn; ok('a played win raises Dynamic', a > .9, a.toFixed(2)); P.setDiff('rookie'); P.setDiff('dynamic'); ok('and survives a visit to Rookie', P.s.dyn === a); P.setDiff('rookie'); play(); P.setDiff('dynamic'); ok('playing a game on Rookie does restart it from Rookie', P.s.dyn < 1, P.s.dyn.toFixed(2)); }
{ const r = makeRng(4), m = new Match({ teams: [team(r, 5), team(r, 5)], user: 0, seed: 2, diff: 'semi', oppSpd: .75 }); m.begin(); const go = n => { for (let i = 0; i < n; i++) m.step({ x: 0, y: 0 }); }; go(300); m.setOpp(1); go(900); const f = m.slowT / m.time; ok('slowing the first quarter of a game marks a quarter of it', Math.abs(f - .25) < .01, f.toFixed(3)); const q = new Match({ teams: m.teams, user: 0, seed: 3 }); q.restore(JSON.parse(JSON.stringify(m.save()))); ok('and that survives leaving and resuming', q.slowT === m.slowT && q.slowed && q.oppSpd === 1); }
process.exit(bad ? 1 : 0);
