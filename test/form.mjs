// Dynamic difficulty: where it starts and how results move it. Usage: node test/form.mjs
import { League } from '../js/league.js';
let bad = 0; const ok = (n, c, x) => { console.log(c ? 'ok  ' : 'FAIL', n, x ?? ''); if (!c) bad++; };
const mk = (diff, games) => { const L = League.create({ team: 3, seed: 5, diff }); L.s.log = games.map(([my, op, d = diff, easy = false]) => ({ my, op, w: my > op, ot: false, d, easy })); L.setDiff('dynamic'); return L.s.dyn; };
ok('no games yet: starts at the level you were on', mk('semi', []) === 1);
const hot = mk('semi', [[5, 1], [4, 1], [7, 0]]); ok('three blowouts on Semi-Pro start above Pro', hot > 2 && hot <= 2.5, hot.toFixed(2));
ok('close wins move it less', mk('semi', [[2, 1], [2, 1], [2, 1]]) < hot);
ok('losing form starts it lower', mk('pro', [[0, 4], [1, 3], [1, 5]]) < 2);
ok('games at another level, simulated or slowed do not count', mk('semi', [[9, 0, 'rookie'], [9, 0, 'sim'], [9, 0, 'semi', true]]) === 1);
const L = League.create({ team: 3, seed: 5, diff: 'semi' }); L.s.log = [{ my: 5, op: 1, w: true }]; L.setDiff('dynamic'); const a = L.s.dyn; L.setDiff('semi'); L.setDiff('dynamic'); ok('switching back and forth does not add up', L.s.dyn === a && a > 1, a.toFixed(2));
process.exit(bad ? 1 : 0);
