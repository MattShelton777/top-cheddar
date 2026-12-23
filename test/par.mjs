// Runs simulated games across CPU cores (two left free). Usage: node test/par.mjs <gamesPerMatchup>
import { Worker, isMainThread, workerData, parentPort } from 'node:worker_threads';
import os from 'node:os'; import { fileURLToPath } from 'node:url';
import { Match } from '../js/match.js'; import { makeRng } from '../js/util.js';
let id = 1;
const mk = (r, k, n) => ({ id: id++, name: 'P', num: 1, pos: k, a: [0, 0, 0, 0].map(() => Math.max(1, Math.min(10, Math.round(n + r.gauss())))), look: 0 });
const team = (r, n) => ({ lines: [0, 1].map(() => ({ F: [0, 1, 2].map(() => mk(r, 'F', n)), D: [0, 1].map(() => mk(r, 'D', n)) })), G: mk(r, 'G', n) });
function play(T, seed, o) { const m = new Match({ teams: T, user: -1, seed }); m.begin(); let i = 0; while (m.state !== 'over') { m.step(); if (++i > 90000) { o.stuck++; break; } if (m.state === 'periodEnd') { if (m.period === 3) o.ot++; m.nextPeriod(); }
  for (const e of m.events) { if (e.type === 'penalty') o.pen++; if (e.type === 'freeze') o.fr++; if (e.type === 'shootout') o.so++; if (e.type === 'poke') o.poke++; if (e.type === 'steal') o.steal++; if (e.type === 'pass') o.pass++; } m.events.length = 0; }
  o.n++; o.min += m.time / 60; o.w += m.score[0] > m.score[1]; for (const t of [0, 1]) { o['g' + t] += m.score[t]; o['s' + t] += m.shots[t]; o['h' + t] += m.hits[t]; o['p' + t] += m.poss[t]; o['ppg'] += m.pp[t][0]; }
  for (const l of m.shotsLog) { const k = l.oneT ? 'oneT' : l.dist < 60 ? 'close' : l.dist < 120 ? 'mid' : 'far'; o['r_' + l.r] = (o['r_' + l.r] || 0) + 1; o['att_' + k] = (o['att_' + k] || 0) + 1; if (l.r === 'goal') o['goal_' + k] = (o['goal_' + k] || 0) + 1; if (l.r === 'goal' || l.r === 'save') o['on_' + k] = (o['on_' + k] || 0) + 1; } }
const zero = () => ({ n: 0, stuck: 0, ot: 0, so: 0, pen: 0, fr: 0, poke: 0, steal: 0, pass: 0, min: 0, w: 0, ppg: 0, g0: 0, g1: 0, s0: 0, s1: 0, h0: 0, h1: 0, p0: 0, p1: 0 });
if (!isMainThread) { const { a, b, from, to } = workerData, o = zero(); for (let k = from; k < to; k++) { const r = makeRng(k * 77 + 5), A = team(r, a), B = team(r, b); if (a === b) { play([A, B], k * 2 + 1, o); play([B, A], k * 2 + 2, o); } else play([A, B], k + 1, o); } parentPort.postMessage(o); }
else {
  const N = +process.argv[2] || 200, cpu = Math.max(2, os.cpus().length - 2), sets = [[5, 5], [7, 4], [9, 9]], per = Math.max(1, Math.floor(cpu / sets.length)), t0 = Date.now();
  await Promise.all(sets.map(async ([a, b]) => { const parts = await Promise.all([...Array(per)].map((_, i) => new Promise((ok, no) => { const w = new Worker(fileURLToPath(import.meta.url), { workerData: { a, b, from: Math.floor(N * i / per), to: Math.floor(N * (i + 1) / per) } }); w.on('message', ok); w.on('error', no); })));
    const o = {}; for (const p of parts) for (const k in p) o[k] = (o[k] || 0) + p[k]; const f = k => (o[k] / o.n).toFixed(2), z = k => `${k} ${((o['att_' + k] || 0) / o.n).toFixed(1)}att ${(100 * (o['goal_' + k] || 0) / (o['on_' + k] || 1)).toFixed(0)}%`;
    console.log(`${a}v${b} n=${o.n} stuck=${o.stuck}\n  goals ${f('g0')}-${f('g1')} shots ${f('s0')}-${f('s1')} hits ${f('h0')}-${f('h1')} poss ${f('p0')}-${f('p1')} win0 ${f('w')}\n  min ${f('min')} pen ${f('pen')} ppg ${f('ppg')} freeze ${f('fr')} poke ${f('poke')} steal ${f('steal')} pass ${f('pass')} OT ${f('ot')} SO ${f('so')}\n  ${['oneT', 'close', 'mid', 'far'].map(z).join(' | ')} | ${['save', 'goal', 'miss', 'block', 'post'].map(k => k + ' ' + ((o['r_' + k] || 0) / o.n).toFixed(1)).join(' ')}`); }));
  console.log(((Date.now() - t0) / 1000).toFixed(1) + 's on', per * sets.length, 'workers');
}
