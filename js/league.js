// Franchise mode. Pure logic: state is one plain object that is saved as JSON.
import { makeRng, clamp } from './util.js';
import { TEAMS, FIRST, LAST, TRAITS, COACH_TRAITS, DIALOGS, GOALS, ATTR } from './data.js';
import { DIFFS } from './match.js';
export const DLEVELS = ['rookie', 'semi', 'pro', 'allstar', 'legend'];
export const short = p => p.name[0] + '. ' + p.name.slice(p.name.indexOf(' ') + 1);

export const GAMES = 20, DEADLINE = 14, ROSTER = 14, FACMAX = 8;
const W = { F: [.27, .33, .25, .15], D: [.24, .14, .24, .38], G: [.4, .34, .16, .1] };
export const ovr = p => p.a.reduce((s, v, i) => s + v * W[p.pos][i], 0);
export const stars = p => clamp(Math.round(ovr(p)) / 2, .5, 5);
export const potStars = p => clamp(Math.round(p.pot) / 2, .5, 5);
export const last = p => p.name.slice(p.name.indexOf(' ') + 1);
export const need = p => 90 + p.lv * 14;
const blank = () => ({ gp: 0, g: 0, a: 0, h: 0, sv: 0, sa: 0, ga: 0, so: 0 });

export class League {
  constructor(s) { this.s = s; this.rng = makeRng((s.seed = (s.seed * 1103515245 + 12345) >>> 0) || 1); if (s.dynOn === undefined) this.mendDyn(); }
  static create({ team, diff = 'dynamic', seed = Date.now() }) {
    const L = new League({ v: 1, seed: seed >>> 0 || 1, nid: 1, year: 1, week: 0, phase: 'season', user: team, diff, dyn: 0.9, sys: 0, asks: null, teams: [], fans: 45, ched: 12, trust: 60, cap: 52, fac: { arena: 1, train: 1, rehab: 1 }, coaches: {}, market: [], fa: [], picks: [1, 1, 1], train: 1, news: [], hist: [], ach: {}, cups: 0, totals: { w: 0, l: 0, gf: 0 }, custom: {}, inbox: null, offers: null, hof: [] });
    const r = L.rng, s = L.s;
    for (let i = 0; i < 32; i++) { const lvl = i === team ? 4.6 : 4.4 + r() * 1.9; s.teams.push({ i, lvl, roster: L.newRoster(lvl), ...L.rec0() }); }
    s.coaches = { off: L.newCoach(1), def: L.newCoach(1), goal: L.newCoach(1) }; L.refreshMarket(); L.refreshFA(); L.startSeason(true); return L;
  }
  meta(i) { const t = TEAMS[i], c = this.s.custom[i]; return c ? { ...t, ...c } : t; }
  get me() { return this.s.teams[this.s.user]; }
  rec0() { return { w: 0, l: 0, o: 0, gf: 0, ga: 0, strk: 0 }; }
  rec(t) { return `${t.w}-${t.l}-${t.o}`; }
  pts(t) { return t.w * 2 + t.o; }

  // ---------- people ----------
  newPlayer(pos, lvl, age, pot) {
    const r = this.rng, a = [0, 1, 2, 3].map(() => clamp(Math.round(lvl + r.gauss() * 1.25), 1, 10)); age ??= Math.round(clamp(26 + r.gauss() * 4.2, 19, 37));
    if (pos === 'D' && a[3] < a[1]) [a[3], a[1]] = [a[1], a[3]]; if (pos === 'F' && r() < .5 && a[1] < a[3]) [a[1], a[3]] = [a[3], a[1]];
    const p = { id: this.s.nid++, name: r.pick(FIRST) + ' ' + r.pick(LAST), pos, age, num: pos === 'G' ? r.pick([1, 30, 31, 33, 35, 29]) : r.int(2, 98), look: r.int(0, 9999), a, xp: 0, lv: Math.round(lvl), mor: r.int(60, 85), con: 100, inj: 0, tr: r() < .42 ? r.pick(Object.keys(TRAITS)) : '', st: blank(), car: blank(), yrs: r.int(1, 4) };
    const o = ovr(p); p.pot = pot ?? clamp(o + Math.max(0, (27 - age) * .32) * (.5 + r()) + r() * .6, o, 10); p.sal = this.ask(p); return p;
  }
  ask(p) { const o = ovr(p); let v = .5 + .115 * Math.pow(o, 2.08); if (p.age > 32) v *= .82; if (p.age < 22) v *= .6; return Math.max(.6, Math.round(v * 10) / 10); }
  newRoster(l) { const r = this.rng, out = []; for (let i = 0; i < 6; i++) out.push(this.newPlayer('F', l + (i < 3 ? .55 : -.75))); for (let i = 0; i < 4; i++) out.push(this.newPlayer('D', l + (i < 2 ? .5 : -.7))); out.push(this.newPlayer('G', l + r.gauss() * .5)); return out; }
  newCoach(st) { const r = this.rng; return { id: this.s.nid++, name: r.pick(FIRST) + ' ' + r.pick(LAST), st: st ?? r.pick([1, 2, 2, 3, 3, 4, 5]), tr: r.pick(Object.keys(COACH_TRAITS)), look: r.int(0, 9999), age: 55, yrs: 2 }; }
  upkeep() { const f = this.s.fac; return f.arena + f.train + f.rehab - 3; }
  coachCost(c) { return 3 + c.st * 4; }
  coachSum(tr) { return Object.values(this.s.coaches).reduce((a, c) => a + (c && c.tr === tr ? c.st : 0), 0); }
  refreshMarket() { this.s.market = [0, 1, 2].map(() => this.newCoach()); }
  refreshFA() { const r = this.rng, s = this.s; s.fa = s.fa.filter(() => r() < .55); while (s.fa.length < 10) { const p = this.newPlayer(r.pick(['F', 'F', 'F', 'D', 'D', 'G']), r.range(2.6, 6.2) + (r() < .1 ? 1.6 : 0)); p.yrs = r.int(1, 3); p.sal = Math.round(this.ask(p) * r.range(.9, 1.25) * 10) / 10; s.fa.push(p); } s.fa.sort((a, b) => ovr(b) - ovr(a)); }
  payroll(t = this.me) { return Math.round(t.roster.reduce((a, p) => a + p.sal, 0) * 10) / 10; }
  space() { return Math.round((this.s.cap - this.payroll()) * 10) / 10; }

  // ---------- lineup ----------
  depth(t) {   // F x6, D x4, G: user order first, healthy bodies only, call-ups fill holes
    const ok = p => !p.inj, by = pos => t.roster.filter(p => p.pos === pos && ok(p)); let F = by('F'), D = by('D'), G = by('G');
    if (t.i !== this.s.user || this.s.auto !== false) { const f = p => -ovr(p) * (.75 + .25 * p.con / 100); F.sort((a, b) => f(a) - f(b)); D.sort((a, b) => f(a) - f(b)); G.sort((a, b) => f(a) - f(b)); }
    const fill = (l, n, pos) => { l = l.slice(0, n); while (l.length < n) l.push(this.callup(pos, l.length)); return l; };
    return { F: fill(F, 6, 'F'), D: fill(D, 4, 'D'), G: fill(G, 1, 'G')[0] };
  }
  callup(pos, k) { return { id: -(pos.charCodeAt(0) * 10 + k), name: 'Call Up', pos, num: 60 + k, look: 7 + k * 5, a: [3, 3, 3, 3], pot: 3, age: 20, mor: 60, con: 100, inj: 0, tr: '', st: blank(), car: blank(), lv: 1, xp: 0, call: true, sal: 0, yrs: 1 }; }
  matchTeam(i, big) {
    const t = this.s.teams[i], d = this.depth(t), u = i === this.s.user, tac = u ? this.coachSum('tactician') * .1 : 0;
    const f = p => ({ id: p.id, name: p.name, num: p.num, pos: p.pos, look: p.look, a: p.a.map(v => clamp(v * (.80 + .20 * p.con / 100) * (.93 + .1 * p.mor / 100) + tac + (big && p.tr === 'clutch' ? .7 : 0), .5, 11)), clutch: p.tr === 'clutch' });
    const F = d.F.map(f), D = d.D.map(f); return { lines: [{ F: [F[0], F[1], F[2]], D: [D[0], D[1]] }, { F: [F[3], F[4], F[5]], D: [D[2], D[3]] }], G: f(d.G) };
  }
  rating(t) { const d = this.depth(t), m = p => ovr(p) * (.85 + .15 * p.con / 100); return { off: d.F.reduce((a, p, i) => a + m(p) * (i < 3 ? .2 : .1), 0) + d.D.reduce((a, p) => a + m(p) * .025, 0), def: d.D.reduce((a, p, i) => a + m(p) * (i < 2 ? .15 : .09), 0) + m(d.G) * .42 + d.F.reduce((a, p) => a + m(p) * .0166, 0) }; }
  teamStars(t) { const r = this.rating(t); return { off: clamp(Math.round(r.off) / 2, .5, 5), def: clamp(Math.round(r.def) / 2, .5, 5), all: clamp(Math.round((r.off + r.def) / 2) / 2, .5, 5) }; }
  // How far one result moves Dynamic, in levels. Lopsided scores move it more, and so does a third straight win or loss.
  // A win counts only for the share of the game played against full-speed opponents (easy: 0 none slowed, 1 all of it).
  // g is a line of the season log, run is how many games in a row went the same way, this one included
  dynStep(g, run) { const m = Math.min(5, Math.abs(g.my - g.op)); return (g.w ? (.12 + m * .08) * (1 - (+g.easy || 0)) : g.ot ? -.16 : -.18 - m * .07) * (run >= 3 ? 1.4 : 1); }
  runTo(l, i) { let n = 1; while (i - n >= 0 && l[i - n].w === l[i].w) n++; return n; }
  // Where Dynamic starts after games at a fixed level: that level, moved by the last five games there (older saves did not note the level)
  dynFrom(diff, log) { const l = log.filter(g => g.d === undefined || g.d === diff); let f = 0; for (let i = Math.max(0, l.length - 5); i < l.length; i++) f += this.dynStep(l[i], this.runTo(l, i)); return clamp(Math.max(0, DLEVELS.indexOf(diff)) + clamp(f, -1, 1.5), 0, 4); }
  // dynOn: Dynamic was the last level actually played, so trying another setting and coming back keeps what it earned
  setDiff(d) { const s = this.s; if (d === 'dynamic' && s.diff !== 'dynamic' && !s.dynOn) s.dyn = this.dynFrom(s.diff, s.log); s.diff = d; }
  // Up to version 13, tapping another level and back threw away every Dynamic result. Spot that in an old save and replay the games.
  mendDyn() {
    const s = this.s, l = s.log || [], i0 = l.findIndex(g => g.d === 'dynamic'); s.dynOn = s.diff === 'dynamic'; if (!s.dynOn || i0 < 0 || l.some(g => DLEVELS.includes(g.d))) return;
    const run = (d, k) => { for (let i = k; i < l.length; i++) if (l[i].d === 'dynamic') d = clamp(d + this.dynStep(l[i], this.runTo(l, i)), 0, 4); return d; };
    for (let k = i0; k <= l.length; k++) for (const b of DLEVELS) if (Math.abs(run(this.dynFrom(b, l.slice(0, k)), k) - s.dyn) < 1e-9) { if (k > i0) s.dyn = run(this.dynFrom(b, l.slice(0, i0)), i0); return; }
  }
  dynName(d = this.s.dyn) { d = clamp(d, 0, 4); const i = Math.floor(d); return DIFFS[DLEVELS[i]].name + (d - i >= .5 ? '+' : ''); }
  diffFor() {
    if (this.s.diff !== 'dynamic') return this.s.diff; const L = DLEVELS.map(k => DIFFS[k]), d = clamp(this.s.dyn, 0, 4), i = Math.min(3, Math.floor(d)), f = d - i, o = { name: 'Dynamic' };
    for (const k in L[0]) if (k !== 'name') o[k] = L[i][k] + (L[i + 1][k] - L[i][k]) * f; return o;
  }

  // ---------- season ----------
  startSeason(first) {
    const s = this.s, r = this.rng; s.week = 0; s.phase = 'season'; s.bracket = null; s.log = []; s.offers = null; s.inbox = null; s.usedDlg = [];
    for (const t of s.teams) { Object.assign(t, this.rec0()); for (const p of t.roster) { p.st = blank(); delete p.ps; p.con = 100; p.inj = 0; } }
    s.sched = []; const count = {};
    for (let w = 0; w < GAMES; w++) {   // everyone plays once a week, mostly inside the conference
      let g; for (let tries = 0; tries < 40; tries++) { g = []; const cross = w % 4 === 3; const A = r.shuffle([...Array(16).keys()]), B = r.shuffle([...Array(16).keys()].map(x => x + 16)); if (cross) for (let i = 0; i < 16; i++) g.push(r() < .5 ? [A[i], B[i]] : [B[i], A[i]]); else for (const Q of [A, B]) for (let i = 0; i < 16; i += 2) g.push([Q[i], Q[i + 1]]); if (!g.some(([a, b]) => (count[Math.min(a, b) + '-' + Math.max(a, b)] || 0) >= 2)) break; }
      for (const [a, b] of g) { const k = Math.min(a, b) + '-' + Math.max(a, b); count[k] = (count[k] || 0) + 1; } s.sched.push(g);
    }
    let h = 0; for (const wk of s.sched) for (const g of wk) if (g.includes(s.user)) { const want = h % 2 === 0 ? 0 : 1; if (g[want] !== s.user) g.reverse(); h++; }
    const str = this.teamStars(this.me).all, rank = [...s.teams].sort((a, b) => this.teamStars(b).all - this.teamStars(a).all).indexOf(this.me); const id = rank < 3 ? 'cup' : rank < 9 ? 'r2' : rank < 16 ? 'win12' : rank < 25 ? 'po' : 'dev'; s.goal = { ...GOALS.find(g => g.id === id), done: false };
    this.news(first ? `Welcome to the ${this.meta(s.user).nick}. The owner wants you to: ${s.goal.t.toLowerCase()}.` : `Year ${s.year} begins. The owner wants you to: ${s.goal.t.toLowerCase()}.`);
  }
  news(t) { this.s.news.unshift({ y: this.s.year, w: this.s.week, t }); this.s.news.length = Math.min(this.s.news.length, 30); }
  next() {     // the user's next game: {h, a, opp, home, series?}
    const s = this.s; if (s.phase === 'season') { const g = s.sched[s.week]?.find(g => g.includes(s.user)); return g ? { h: g[0], a: g[1], home: g[0] === s.user, opp: g[0] === s.user ? g[1] : g[0], label: `GAME ${s.week + 1} OF ${GAMES}` } : null; }
    if (s.phase === 'playoffs') { const q = this.mySeries(); if (!q) return null; const home = (q.wa + q.wb) % 2 === 0 ? q.a : q.b; return { h: home, a: home === q.a ? q.b : q.a, home: home === s.user, opp: q.a === s.user ? q.b : q.a, series: q, label: `${ROUND[s.bracket.round]} GAME ${q.wa + q.wb + 1}` }; } return null;
  }
  mySeries() { const b = this.s.bracket; return b && b.rounds[b.round].find(q => !q.done && (q.a === this.s.user || q.b === this.s.user)); }

  // quick simulation used for every game you do not play
  pois(l) { const L = Math.exp(-l); let k = 0, p = 1; do { k++; p *= this.rng(); } while (p > L); return k - 1; }
  simGame(h, a, po) {
    const T = this.s.teams, A = this.rating(T[h]), B = this.rating(T[a]), base = 2.85; const la = base * Math.exp((A.off - B.def) * .17 + .04), lb = base * Math.exp((B.off - A.def) * .17 - .04); let x = this.pois(la), y = this.pois(lb), ot = false, so = false;
    if (x === y) { ot = true; so = !po && this.rng() < .45; if (this.rng() < .5 + (A.off + A.def - B.off - B.def) * .03) x++; else y++; }
    return { h, a, x, y, ot, so, st: [this.box(T[h], x - (so && x > y ? 1 : 0), y - (so && y > x ? 1 : 0)), this.box(T[a], y - (so && y > x ? 1 : 0), x - (so && x > y ? 1 : 0))] };
  }
  box(t, gf, ga) {     // spread the goals around by skill
    const r = this.rng, d = this.depth(t), m = {}, S = [...d.F.map((p, i) => [p, (p.a[1] * 1.3 + p.a[2]) ** 1.7 * (i < 3 ? 1.5 : 1)]), ...d.D.map(p => [p, (p.a[1] + p.a[2]) ** 1.7 * .35])]; const get = p => m[p.id] ||= { g: 0, a: 0, h: 0 }; for (const [p] of S) get(p).h = this.pois(p.a[3] * (p.pos === 'D' ? .22 : .15));
    const pick = no => { let tot = 0; for (const [p, w] of S) if (!no.includes(p)) tot += w; let k = r() * tot; for (const [p, w] of S) if (!no.includes(p) && (k -= w) <= 0) return p; return S[0][0]; };
    for (let i = 0; i < gf; i++) { const s = pick([]); get(s).g++; const n = r() < .62 ? 2 : r() < .75 ? 1 : 0, u = [s]; for (let k = 0; k < n; k++) { const q = pick(u); u.push(q); get(q).a++; } } const sa = ga + 8 + this.pois(5); m[d.G.id] = { sv: sa - ga, sa, ga }; return m;
  }
  apply(res, po) {     // record one result everywhere
    const s = this.s, H = s.teams[res.h], A = s.teams[res.a], hw = res.x > res.y;
    if (!po) { for (const [t, f, g, w] of [[H, res.x, res.y, hw], [A, res.y, res.x, !hw]]) { t.gf += f; t.ga += g; if (w) { t.w++; t.strk = Math.max(1, t.strk + 1); } else { if (res.ot) t.o++; else t.l++; t.strk = Math.min(-1, t.strk - 1); } } }
    for (const [t, st, ga] of [[H, res.st[0], res.y], [A, res.st[1], res.x]]) for (const p of t.roster) { const q = st[p.id]; if (!q) continue; const S = po ? (p.ps ||= blank()) : p.st; S.gp++; for (const k of ['g', 'a', 'h', 'sv', 'sa', 'ga']) S[k] += q[k] || 0; if (p.pos === 'G' && ga === 0) S.so++; }
  }
  fromMatch(m, h, a) { // turn a played match into the same shape as a simulated one
    const s = this.s, ut = h === s.user ? 0 : 1; const st = [{}, {}]; for (const [side, i] of [[0, s.user], [1, h === s.user ? a : h]]) { const ids = new Set(s.teams[i].roster.map(p => p.id)); const T = m.teams[side]; for (const p of [...T.lines.flatMap(l => [...l.F, ...l.D]), T.G]) { if (!ids.has(p.id)) continue; const q = m.stats.get(p.id) || {}; st[side === 0 ? ut : 1 - ut][p.id] = { g: q.g || 0, a: q.a || 0, h: q.h || 0, sv: q.sv || 0, sa: q.sa || 0, ga: q.ga || 0, toi: q.toi || 0 }; } }
    const u = m.score[0], o = m.score[1]; return { h, a, x: ut === 0 ? u : o, y: ut === 0 ? o : u, ot: m.period > 3, so: !!m.so, st };
  }
  // advance one week with the user's result (or a simulated one)
  playWeek(res) {
    const s = this.s, n = this.next(), po = s.phase === 'playoffs'; let rep = null;
    if (n) { res ||= this.simGame(n.h, n.a, po); this.apply(res, po); rep = this.afterUserGame(res, n, po); }
    if (!po) { for (const [h, a] of s.sched[s.week]) if (h !== s.user && a !== s.user) this.apply(this.simGame(h, a), false); s.week++; this.weekly(); if (s.week >= GAMES) this.startPlayoffs(); }
    else { const b = s.bracket, q = n && n.series; if (q) this.serWin(q, (res.x > res.y ? res.h : res.a) === q.a); for (const z of b.rounds[b.round]) if (z !== q && !z.done) { const home = (z.wa + z.wb) % 2 ? [z.b, z.a] : [z.a, z.b], g = this.simGame(home[0], home[1], true); this.apply(g, true); this.serWin(z, (g.x > g.y ? g.h : g.a) === z.a); } this.weekly(); this.advanceBracket(); }
    return rep;
  }
  rival() { return this.s.user ^ 1; }
  wonLast() { const b = this.s.bracket; return !!b && b.rounds[b.round].some(q => q.done && q.win === this.s.user); }
  outdoor() { const s = this.s; if (s.phase !== 'season') return false; const w = [9, 10].find(w => s.sched[w]?.some(g => g[0] === s.user)); return s.week === w; }
  serWin(q, a) { if (a) q.wa++; else q.wb++; if (q.wa === 2 || q.wb === 2) { q.done = true; q.win = q.wa === 2 ? q.a : q.b; } }
  recover(p, lite) { const s = this.s; p.con = clamp(p.con + 8.4 + s.fac.rehab * .5 + this.coachSum('physio') * .7 + [4, 0, -3][s.train] + (lite ? 14 : 0), 5, 100); }
  weekly() {
    const s = this.s, r = this.rng;
    for (const t of s.teams) for (const p of t.roster) if (p.inj > 0) { p.inj--; if (t.i === s.user && !p.inj) this.news(`${p.name} is healthy again.`); }
    for (const t of s.teams) if (t.i !== s.user) for (const p of t.roster) p.con = clamp(p.con + (78 - p.con) * .3 + r.gauss() * 4, 40, 100);
    const mot = this.coachSum('motivator') * .6; for (const p of this.me.roster) p.mor = clamp(p.mor + mot + (p.mor < 50 ? .5 : -.2), 0, 100); s.fans = clamp(s.fans + this.coachSum('showman') * .3 + (s.fac.arena - 1) * .12, 0, 100);
    this.refreshFA(); if (s.week % 4 === 0) this.refreshMarket();
    if (s.phase === 'season' && s.week < DEADLINE && r() < .16) this.incoming();
  }
  afterUserGame(res, n, po) {
    const s = this.s, r = this.rng, me = this.me, ut = res.h === s.user ? 0 : 1, my = ut ? res.y : res.x, op = ut ? res.x : res.y, win = my > op, st = res.st[ut], rep = { win, my, op, ot: res.ot, so: res.so, lv: [], xp: {}, inj: [], ched: 0, opp: n.opp, notes: [] };
    const xpM = (1 + (s.fac.train - 1) * .07 + this.coachSum('teacher') * .05) * [.65, 1, 1.35][s.train]; const d = this.depth(me); const lead = me.roster.some(p => p.tr === 'leader' && !p.inj);
    for (const p of me.roster) {
      const q = st[p.id]; let dm = win ? 2.5 : -2.5; if (lead) dm += .6;
      if (q) { const top = d.F.indexOf(p) >= 0 ? d.F.indexOf(p) < 3 : d.D.indexOf(p) >= 0 ? d.D.indexOf(p) < 2 : true; if (p.pos === 'G') { const pct = q.sa ? q.sv / q.sa : .8; dm += (pct - .76) * 14; } else dm += (q.g || 0) * 1.6 + (q.a || 0) * .8;
        const gain = Math.round((16 + (win ? 5 : 0) + (p.pos === 'G' ? (q.sv || 0) * .9 : (q.g || 0) * 7 + (q.a || 0) * 5 + (q.h || 0) * 1.2)) * xpM * (p.tr === 'raw' ? 1.35 : 1) * (p.age < 24 ? 1.15 : p.age > 31 ? .6 : 1)); rep.xp[p.id] = gain; this.addXP(p, gain, rep);
        const wear = (top ? 11.5 : 8.5) * (.25 + .75 * p.con / 100) * (p.tr === 'iron' ? .6 : 1) * (p.pos === 'G' ? 1.25 - p.a[3] * .05 : 1) * (p.age > 31 ? 1.2 : 1); p.con = clamp(p.con - wear, 5, 100); this.recover(p);
        const risk = .010 * (1.9 - p.con / 100) * (1 - (s.fac.rehab - 1) * .06) * (p.tr === 'iron' ? .4 : 1) * [.8, 1, 1.3][s.train]; if (r() < risk) { p.inj = Math.max(1, r.int(1, 5) - Math.floor(s.fac.rehab / 4)); rep.inj.push(p.id); this.news(`${p.name} is out ${p.inj} game${p.inj > 1 ? 's' : ''} (${r.pick(['upper body', 'lower body', 'ankle', 'wrist', 'shoulder', 'ribs'])}).`); }
      } else { this.recover(p, true); if (!p.inj) dm -= 1.5; }
      if (dm < 0 && p.tr === 'hothead') dm *= 2; p.mor = clamp(p.mor + dm, 0, 100); if (p.tr === 'star' && q && q.g) s.fans = clamp(s.fans + .5 * q.g, 0, 100);
    }
    if (n.opp === this.rival() && !po) { s.fans = clamp(s.fans + (win ? 3 : -2), 0, 100); if (win) for (const p of me.roster) p.mor = clamp(p.mor + 2, 0, 100); }
    s.fans = clamp(s.fans + (win ? 2.2 : -2.0) + clamp((my - op) * .25, -1, 1) + (po ? (win ? 1.5 : 0) : 0), 0, 100); s.trust = clamp(s.trust + (win ? 1.6 : -1.5), 0, 100);
    rep.ched = 1 + (r() < s.fans / 100 ? 1 : 0) + (n.home && r() < s.fac.arena * .09 ? 1 : 0) + (po && win ? 1 : 0); s.ched += rep.ched;
    if (win) s.totals.w++; else s.totals.l++; s.totals.gf += my;
    const G = Object.entries(st).map(([id, q]) => [me.roster.find(p => p.id == id), q]).filter(x => x[0]); const hat = G.find(x => x[1].g >= 3); if (hat) rep.notes.push(`${last(hat[0])} hat trick!`); rep.st = Object.fromEntries(G.map(([p, q]) => [p.id, { g: q.g || 0, a: q.a || 0, h: q.h || 0, sv: q.sv || 0, sa: q.sa || 0 }]));
    { const all = []; for (const [i, side] of [[res.h, 0], [res.a, 1]]) for (const p of s.teams[i].roster) { const q = res.st[side][p.id]; if (q) { const ga = side ? res.x : res.y, w = side ? res.y > res.x : res.x > res.y; all.push([(p.pos === 'G' ? (q.sv || 0) * .22 - ga * .7 : (q.g || 0) * 3 + (q.a || 0) * 2 + (q.h || 0) * .15) + (w ? .8 : 0), { n: p.name, look: p.look, age: p.age, t: i, l: p.pos === 'G' ? `${q.sv || 0} saves` : `${q.g || 0} G ${q.a || 0} A` }]); } } rep.stars = all.sort((a, b) => b[0] - a[0]).slice(0, 3).map(x => x[1]); }
    const opp = this.meta(n.opp); s.log.push({ o: n.opp, w: win, my, op, ot: res.ot, home: n.home, d: res.played ? s.diff : 'sim', easy: +res.easy || 0 }); if (res.played) s.dynOn = s.diff === 'dynamic'; if (s.diff === 'dynamic' && res.played) { const was = s.dyn; s.dyn = clamp(was + this.dynStep(s.log.at(-1), this.runTo(s.log, s.log.length - 1)), 0, 4); rep.dyn = [was, s.dyn]; } this.news(`${win ? 'Beat' : 'Lost to'} ${opp.nick} ${Math.max(my, op)}-${Math.min(my, op)}${res.so ? ' in a shootout' : res.ot ? ' in overtime' : ''}.`);
    const g = s.goal; if (!g.done && ((g.id === 'win12' && me.w >= 12) || (g.id === 'dev' && me.w >= 8))) this.goalDone();
    if (!s.inbox && r() < .42) this.dialog(win ? 'win' : 'loss'); return rep;
  }
  goalDone() { const g = this.s.goal; if (g.done) return; g.done = true; this.s.ched += g.r; this.s.trust = clamp(this.s.trust + 12, 0, 100); this.news(`Owner's goal met: ${g.t}. +${g.r} cheddar.`); }
  addXP(p, n, rep) { if (p.call || ovr(p) >= p.pot - .05) { p.xp = 0; return; } p.xp += n; while (p.xp >= need(p)) { p.xp -= need(p); p.lv++; p.up = (p.up || 0) + 1; rep?.lv.push(p.id); if (ovr(p) + p.up * .25 >= p.pot) { p.xp = 0; break; } } }
  canRaise(p, i) { return p.up > 0 && p.a[i] < 10; }
  raise(p, i) { if (!this.canRaise(p, i)) return false; p.a[i]++; p.up--; return true; }
  autoRaise(p) { while (p.up > 0) { const w = W[p.pos]; let b = -1, v = -1; p.a.forEach((x, i) => { const q = w[i] * (11 - x); if (x < 10 && q > v) { v = q; b = i; } }); if (b < 0) { p.up = 0; break; } this.raise(p, b); } }

  // ---------- locker room ----------
  dialog(when) { const s = this.s, r = this.rng; let l = DIALOGS.filter(d => (!d.when || d.when === when) && !s.usedDlg.includes(d.id)); if (!l.length) { s.usedDlg = []; l = DIALOGS.filter(d => !d.when || d.when === when); } const d = r.pick(l); s.usedDlg.push(d.id); s.inbox = { k: 'dlg', id: d.id, p: r.pick(this.me.roster).id }; }
  answer(i) {
    const s = this.s, b = s.inbox, d = DIALOGS.find(x => x.id === b.id), e = d.o[i][1], p = this.me.roster.find(x => x.id === b.p) || this.me.roster[0], c = v => clamp(v, 0, 100); if (e.ched < 0 && s.ched < -e.ched) return null; s.inbox = null;
    if (e.mor) for (const q of this.me.roster) q.mor = c(q.mor + e.mor); if (e.p) p.mor = c(p.mor + e.p * (e.p < 0 && p.tr === 'hothead' ? 1.6 : 1)); if (e.fans) s.fans = c(s.fans + e.fans); if (e.trust) s.trust = c(s.trust + e.trust); if (e.ched) s.ched += e.ched; if (e.con) for (const q of this.me.roster) q.con = clamp(q.con + e.con, 5, 100); if (e.conP) p.con = clamp(p.con + e.conP, 5, 100); if (e.xp) for (const q of this.me.roster) this.addXP(q, Math.max(0, e.xp)); if (e.xpP) this.addXP(p, e.xpP);
    const L = { mor: 'team morale', p: last(p) + ' morale', fans: 'fans', trust: 'owner trust', ched: 'cheddar', con: 'condition', conP: last(p) + ' condition', xp: 'XP', xpP: last(p) + ' XP' }; return { t: d.o[i][2].replaceAll('{P}', last(p)), fx: Object.entries(e).filter(([k, v]) => !(k === 'xp' && v < 0)).map(([k, v]) => [L[k], v]) };
  }
  pep(p) { const s = this.s, cost = p.mor < 25 ? 3 : p.mor < 55 ? 2 : 1; if (s.ched < cost || p.mor >= 95) return false; s.ched -= cost; p.mor = clamp(p.mor + 25, 0, 100); return true; }
  pepCost(p) { return p.mor < 25 ? 3 : p.mor < 55 ? 2 : 1; }
  facCost(k) { return 3 + this.s.fac[k] * 3; }
  upgrade(k) { const s = this.s, c = this.facCost(k); if (s.fac[k] >= FACMAX || s.ched < c) return false; s.ched -= c; s.fac[k]++; if (k === 'arena') s.fans = clamp(s.fans + 4, 0, 100); return true; }
  capCost() { return 15 + Math.round((this.s.cap - 52) / 5) * 4; }
  raiseCap() { const c = this.capCost(); if (this.s.ched < c || this.s.cap >= 92) return false; this.s.ched -= c; this.s.cap += 5; return true; }
  hire(slot, id) { const s = this.s, c = s.market.find(x => x.id === id); if (!c || s.ched < this.coachCost(c)) return false; s.ched -= this.coachCost(c); s.market = s.market.filter(x => x !== c); s.coaches[slot] = c; return true; }

  // ---------- roster moves ----------
  sign(id) { const s = this.s, p = s.fa.find(x => x.id === id); if (!p) return 'Gone'; if (this.me.roster.length >= ROSTER) return 'Roster is full'; if (p.sal > this.space() + .001) return 'Not enough cap space'; s.fa = s.fa.filter(x => x !== p); p.st = blank(); p.lock = s.year * 100 + (s.phase === 'season' ? s.week : 0) + 8; this.me.roster.push(p); this.news(`Signed ${p.name}.`); return ''; }
  release(id) { const s = this.s, p = this.me.roster.find(x => x.id === id); if (!p) return; if (this.me.roster.length <= 8) return 'You need at least 8 players'; this.me.roster = this.me.roster.filter(x => x !== p); for (const q of this.me.roster) q.mor = clamp(q.mor - 2, 0, 100); this.news(`Released ${p.name}.`); return ''; }
  extAsk(p) { let v = this.ask(p) * (1.12 - p.mor * .002) * (p.tr === 'loyal' ? .82 : 1) * (1 - this.coachSum('agent') * .02); if (p.pot - ovr(p) > 1) v *= 1.08; return Math.max(.6, Math.round(v * 10) / 10); }
  extend(p, yrs) { const a = this.extAsk(p); if (p.mor < 30) return 'He will not talk until he is happier'; if (a - p.sal > this.space() + .001) return 'Not enough cap space'; if (p.extY === this.s.year) return 'He has already signed this year'; p.extY = this.s.year; p.sal = a; p.yrs = yrs + (this.s.phase === 'resign' ? 0 : 1); p.mor = clamp(p.mor + 8, 0, 100); this.news(`${p.name} re-signed for ${yrs} year${yrs > 1 ? 's' : ''}.`); return ''; }
  canExt(p) { return p.yrs <= 1 && p.extY !== this.s.year; }
  // private skills camp: a paid level-up, once a year per player
  camp(p) { const s = this.s, c = this.campCost(p); if (s.ched < c || p.campY === s.year || ovr(p) + .2 >= p.pot) return false; s.ched -= c; p.campY = s.year; p.up = (p.up || 0) + 1; return true; }
  campCost(p) { return 6 + Math.round(ovr(p)); }
  value(p) { const o = ovr(p); let v = Math.pow(Math.max(0, o - 1.5), 2.1) * (p.age < 25 ? 1 + (p.pot - o) * .13 : p.age > 30 ? Math.max(.35, 1 - (p.age - 30) * .11) : 1); v *= clamp(1.12 - (p.sal - this.ask(p)) * .05, .6, 1.25); return v; }
  pickVal(r) { return [13, 6, 2.5][r]; }
  locked(p) { return p.lock && p.lock > this.s.year * 100 + this.s.week; }
  // one answer per player per week, three players a week, remembered in the save
  ask4(id) { const s = this.s, k = s.year * 100 + s.week; if (!s.asks || s.asks.k !== k) s.asks = { k, o: {} }; if (s.asks.o[id]) return s.asks.o[id].filter(o => !o.get || s.teams[o.t].roster.some(q => q.id === o.get)); if (Object.keys(s.asks.o).length >= 3) return null; return s.asks.o[id] = this.shop(id); }
  shop(id) {     // ask around the league about one of your players
    const s = this.s, r = this.rng, p = this.me.roster.find(x => x.id === id), v = this.value(p), out = []; if (s.phase === 'season' && s.week >= DEADLINE || s.phase === 'playoffs' || this.locked(p)) return []; const okPick = k => s.picks[k] < 2;
    for (const t of r.shuffle(s.teams.filter(t => t.i !== s.user)).slice(0, 14)) { if (out.length >= 3) break; const c = t.roster.filter(q => !q.inj && (q.pos === 'G') === (p.pos === 'G')).map(q => [q, this.value(q)]).filter(([q, w]) => w > v * .62 && w < v * .97); if (c.length && r() < .75) { const [q, w] = r.pick(c); const o = { t: t.i, get: q.id, give: p.id, pick: -1, ched: 0 }; const gap = v * .97 - w; const k = gap > 13 ? 0 : gap > 6 ? 1 : gap > 2.5 ? 2 : -1; if (k >= 0 && okPick(k)) o.pick = k; else if (gap > 1.2) o.ched = 1; out.push(o); } else if (p.pos !== 'G' && r() < .5 && v > 3) { const k = v > 15 ? 0 : v > 7 ? 1 : 2; if (okPick(k)) out.push({ t: t.i, get: 0, give: p.id, pick: k, ched: Math.min(3, Math.max(0, Math.round((v - this.pickVal(k)) / 6))) }); } } return out;
  }
  incoming() { const s = this.s, r = this.rng; if (s.inbox) return; const p = r.pick(this.me.roster.filter(x => !x.inj && !this.locked(x))); if (!p) return; const o = this.shop(p.id); if (o.length) s.inbox = { k: 'trade', o: o[0] }; }
  trade(o) {
    const s = this.s, me = this.me, T = s.teams[o.t], p = me.roster.find(x => x.id === o.give), q = o.get ? T.roster.find(x => x.id === o.get) : null; if (!p || (o.get && !q)) return 'That deal fell through'; if (q && q.sal - p.sal > this.space() + .001) return 'Not enough cap space'; if (!q && me.roster.length <= 8) return 'You need at least 8 players';
    me.roster = me.roster.filter(x => x !== p); if (q) { T.roster = T.roster.filter(x => x !== q); T.roster.push(p); q.mor = 70; q.lock = s.year * 100 + s.week + 3; me.roster.push(q); } else { let w = null; for (const x of T.roster) if (x.pos === p.pos && (!w || ovr(x) < ovr(w))) w = x; if (w) T.roster = T.roster.filter(x => x !== w); T.roster.push(p); } if (o.pick >= 0) s.picks[o.pick]++; s.ched += o.ched || 0;
    this.news(`Traded ${p.name} to the ${this.meta(o.t).nick}${q ? ' for ' + q.name : ''}${o.pick >= 0 ? (q ? ' and a ' : ' for a ') + ['1st', '2nd', '3rd'][o.pick] + '-round pick' : ''}.`); return '';
  }

  // ---------- playoffs ----------
  standings(conf) { return this.s.teams.filter(t => conf == null || TEAMS[t.i].conf === conf).sort((a, b) => this.pts(b) - this.pts(a) || b.w - a.w || (b.gf - b.ga) - (a.gf - a.ga) || a.i - b.i); }
  startPlayoffs() {
    for (const t of this.s.teams) for (const p of t.roster) p.con = clamp(p.con + 18, 0, 100);
    const s = this.s; s.final = this.standings().map(t => t.i); const R = []; for (const c of [0, 1]) { const q = this.standings(c).slice(0, 8).map(t => t.i); for (const [a, b] of [[0, 7], [3, 4], [1, 6], [2, 5]]) R.push({ a: q[a], b: q[b], wa: 0, wb: 0 }); }
    s.phase = 'playoffs'; s.bracket = { round: 0, rounds: [R] }; const inn = R.some(q => q.a === s.user || q.b === s.user); if (inn) { this.news('You are in the playoffs. Every series is best of three.'); if (s.goal.id === 'po') this.goalDone(); } else this.news('Season over. You missed the playoffs.'); s.madePO = inn;
  }
  advanceBracket() {
    const s = this.s, b = s.bracket, R = b.rounds[b.round]; if (!R.every(q => q.done)) return; for (const q of R) if (q.win === s.user && s.goal.id === 'r2') this.goalDone();
    if (R.length === 1) { s.champ = R[0].win; if (s.champ === s.user) { s.cups++; s.ched += 15; s.fans = clamp(s.fans + 15, 0, 100); if (s.goal.id === 'cup') this.goalDone(); this.news('YOU WON THE CHEDDAR CUP!'); } else this.news(`The ${this.meta(s.champ).nick} win the Cheddar Cup.`); s.phase = 'awards'; this.awards(); return; }
    const N = []; for (let i = 0; i < R.length; i += 2) { const x = R[i].win, y = R[i + 1].win, f = s.final; N.push(f.indexOf(x) < f.indexOf(y) ? { a: x, b: y, wa: 0, wb: 0 } : { a: y, b: x, wa: 0, wb: 0 }); } b.rounds.push(N); b.round++;
  }
  simRest() { let g = 0; while (this.s.phase === 'playoffs' && !this.mySeries() && g++ < 60) this.playWeek(); }
  leaders(k, pos) { const l = []; for (const t of this.s.teams) for (const p of t.roster) if (!pos || p.pos === pos) l.push([p, t.i, k(p)]); return l.sort((a, b) => b[2] - a[2]); }
  awards() {
    const s = this.s, sc = this.leaders(p => p.st.g + p.st.a), gl = this.leaders(p => p.st.g), gk = this.leaders(p => p.st.sa > 80 ? p.st.sv / p.st.sa : 0, 'G'), d = this.leaders(p => p.st.g + p.st.a + p.st.h * .35, 'D'), rk = this.leaders(p => p.age <= 21 ? p.st.g + p.st.a : -1); const f = (n, x, v) => ({ n, p: x[0].name, id: x[0].id, look: x[0].look, age: x[0].age, t: x[1], v, me: x[1] === s.user });
    s.aw = [f('MVP', sc[0], `${sc[0][0].st.g} G ${sc[0][0].st.a} A`), f('Top Sniper', gl[0], `${gl[0][2]} goals`), f('Best Goalie', gk[0], `.${Math.round(gk[0][2] * 1000)}`), f('Top Defender', d[0], `${d[0][0].st.g + d[0][0].st.a} pts, ${d[0][0].st.h} hits`), f('Top Rookie', rk[0], `${Math.max(0, rk[0][2])} pts`)]; const pm = this.leaders(p => p.ps ? p.ps.g * 1.2 + p.ps.a : 0).filter(x => x[1] === s.champ)[0]; if (pm) s.aw.unshift(f('Playoff MVP', pm, `${pm[0].ps.g} G ${pm[0].ps.a} A`)); for (const a of s.aw) if (a.me) { s.ched += 2; const p = this.me.roster.find(x => x.id === a.id); if (p) p.mor = 100; }
    const me = this.me; s.hist.unshift({ y: s.year, t: s.user, rec: this.rec(me), pts: this.pts(me), place: s.final.indexOf(s.user) + 1, res: s.champ === s.user ? 'CHAMPIONS' : !s.madePO ? 'Missed playoffs' : this.exitRound(), champ: s.champ }); s.trust = clamp(s.trust + (s.goal.done ? 5 : -14) + (s.champ === s.user ? 25 : 0), 0, 100); s.fired = s.trust < 15; s.bonus = 0; if (s.trust >= 75) { s.bonus = 6; s.ched += 6; } if (s.fired) s.jobs = [...s.teams].filter(t => t.i !== s.user).sort((a, b) => this.pts(a) - this.pts(b)).slice(0, 3).map(t => t.i);
  }
  exitRound() { const b = this.s.bracket; let r = 0; b.rounds.forEach((R, i) => { if (R.some(q => q.a === this.s.user || q.b === this.s.user)) r = i; }); return 'Lost in ' + ['round 1', 'round 2', 'the semis', 'the final'][r]; }

  // ---------- off-season: awards -> changes -> draft -> free agency -> new year ----------
  toOffseason() {
    const s = this.s, r = this.rng, rep = { ret: [], down: [], exp: [] }; s.phase = 'resign';
    for (const t of s.teams) { const mine = t.i === s.user, keep = []; for (const p of t.roster) { for (const k in p.st) p.car[k] += p.st[k] + (p.ps ? p.ps[k] : 0); p.age++; if (p.age >= 35 && r() < (p.age - 33) * .2) { if (mine) { rep.ret.push(p.name); if (p.car.g + p.car.a > 120 || p.car.sv > 1200) s.hof.push({ n: p.name, pos: p.pos, g: p.car.g, a: p.car.a, sv: p.car.sv, y: s.year }); } continue; } if (p.age > 31) { const n = r() < .35 + (p.age - 32) * .12 ? (r() < .35 ? 2 : 1) : 0; for (let k = 0; k < n; k++) { const i = r() < .5 ? (p.pos === 'G' ? 0 : 0) : r.int(0, 3); if (p.a[i] > 1) p.a[i]--; } if (n && mine) rep.down.push(p.name); p.pot = Math.max(ovr(p), Math.min(p.pot, ovr(p) + .3)); } p.yrs--; keep.push(p); } t.roster = keep; if (!mine) this.cpuOff(t); }
    // coaches' deals run out, and big buildings cost money to run
    rep.co = []; for (const k in s.coaches) { const c = s.coaches[k]; c.yrs = (c.yrs ?? 2) - 1; if (c.yrs <= 0) { const cost = 2 + c.st * 3; if (c.st > 1 && s.ched >= cost) { s.ched -= cost; c.yrs = 2; rep.co.push(`${c.name} renewed for 2 years (-${cost} cheddar).`); } else { rep.co.push(`Coach ${c.name} left.`); s.coaches[k] = this.newCoach(1); } } }
    const up = this.upkeep(); if (up > 0) { if (s.ched >= up) { s.ched -= up; rep.co.push(`Building upkeep: -${up} cheddar.`); } else { const k = Object.keys(s.fac).sort((a, b) => s.fac[b] - s.fac[a])[0]; s.fac[k]--; s.ched = 0; rep.co.push(`Could not pay upkeep. The ${{ arena: 'arena', train: 'training room', rehab: 'rehab room' }[k]} lost a level.`); } }
    s.rep = rep; s.exp = this.me.roster.filter(p => p.yrs <= 0).map(p => p.id); for (const p of this.me.roster) p.con = 100; return rep;
  }
  cpuOff(t) {    // keep the league healthy: teams rise and fall but never collapse
    const r = this.rng; t.lvl = clamp(t.lvl + (5.4 - t.lvl) * .22 + r.gauss() * .55, 4, 7.4); for (const p of t.roster) { if (p.age < 29 && ovr(p) < p.pot) { const n = r.int(1, 4); for (let k = 0; k < n && ovr(p) < p.pot; k++) { const i = r.int(0, 3); if (p.a[i] < 10) p.a[i]++; } } if (p.yrs <= 0) { p.yrs = r.int(1, 4); p.sal = this.ask(p); } }
    const need = { F: 6, D: 4, G: 1 }; for (const pos in need) { let l = t.roster.filter(p => p.pos === pos).sort((a, b) => ovr(b) - ovr(a)); if (l.length > need[pos]) { const cut = l.slice(need[pos]); t.roster = t.roster.filter(p => !cut.includes(p)); l = l.slice(0, need[pos]); } if (l.length === need[pos] && r() < .45) { const w = l.at(-1); t.roster = t.roster.filter(p => p !== w); l.pop(); } for (let k = l.length; k < need[pos]; k++) t.roster.push(this.newPlayer(pos, t.lvl + r.range(-.8, .7), r() < .5 ? r.int(19, 22) : undefined)); }
    const avg = t.roster.reduce((a, p) => a + ovr(p), 0) / t.roster.length; if (avg > t.lvl + .5) { const b = [...t.roster].sort((a, b) => ovr(b) - ovr(a))[r.int(0, 1)]; const i = t.roster.indexOf(b); t.roster[i] = this.newPlayer(b.pos, t.lvl); }
  }
  toDraft() {
    const s = this.s, r = this.rng; const gone = this.me.roster.filter(p => p.yrs <= 0); this.me.roster = this.me.roster.filter(p => p.yrs > 0); for (const p of gone) this.news(`${p.name} left as a free agent.`); s.phase = 'draft'; s.looks = 6 + this.coachSum('scout');
    const slot = 31 - s.final.indexOf(s.user); s.pool = []; for (let i = 0; i < 30; i++) { const q = r(), pos = r.pick(['F', 'F', 'F', 'D', 'D', 'G']), lvl = 2.6 + r() * 1.5 + (i < 8 ? .7 : 0); const p = this.newPlayer(pos, lvl, r.int(18, 20), 0); p.pot = clamp(4.4 + r.gauss() * 1.5 + (i < 8 ? 2.2 : i < 16 ? 1 : 0), ovr(p) + .4, 10); p.yrs = 3; p.sal = Math.max(.6, Math.round((.7 + (i < 8 ? .8 : .2)) * 10) / 10); p.seen = 0; p.gr = clamp(p.pot + r.gauss() * 1.3, 2, 10); s.pool.push(p); } s.pool.sort((a, b) => b.gr - a.gr);
    s.myPicks = []; for (let rd = 0; rd < 3; rd++) for (let k = 0; k < s.picks[rd]; k++) s.myPicks.push({ rd, at: rd * 10 + Math.max(0, Math.round(slot === 0 ? 0 : (31 - slot) / 31 * 9)) + k }); s.picks = [1, 1, 1]; s.pickNo = 0; this.cpuPicks();
  }
  // other clubs pick before you: strong consensus prospects go first
  cpuPicks() { const s = this.s, r = this.rng, m = s.myPicks[0]; const until = m ? m.at : s.pickNo; while (s.pickNo < until && s.pool.length > 6) { const i = Math.min(s.pool.length - 1, Math.floor(Math.abs(r.gauss()) * 1.1)); s.pool.splice(i, 1); s.pickNo++; } }
  scout(id) { const s = this.s, p = s.pool.find(x => x.id === id); if (!p || p.seen >= 2 || s.looks <= 0) return false; s.looks--; p.seen++; return true; }
  draft(id) { const s = this.s, p = s.pool.find(x => x.id === id); if (!p || !s.myPicks.length) return 'No picks left'; if (this.me.roster.length >= ROSTER) return 'Roster is full. Release someone first.'; if (p.sal > this.space() + .001) return 'Not enough cap space'; s.pool = s.pool.filter(x => x !== p); delete p.seen; delete p.gr; p.mor = 80; this.me.roster.push(p); s.myPicks.shift(); s.pickNo++; this.news(`Drafted ${p.name}.`); this.cpuPicks(); return ''; }
  passPick() { const s = this.s; s.myPicks.shift(); this.cpuPicks(); }
  toFA() { this.s.phase = 'fa'; this.s.pool = null; this.s.fa = []; this.refreshFA(); this.refreshFA(); const r = this.rng; for (let i = 0; i < 3; i++) { const p = this.newPlayer(r.pick(['F', 'D', 'G', 'F']), r.range(5.6, 7.6)); p.sal = Math.round(this.ask(p) * r.range(1.2, 1.45) * 10) / 10; this.s.fa.push(p); } this.s.fa.sort((a, b) => ovr(b) - ovr(a));
    this.s.jobs = r.shuffle(this.s.teams.filter(t => t.i !== this.s.user)).slice(0, 2).map(t => t.i); }
  takeJob(i) { const s = this.s, old = this.me; s.user = i; s.fired = false; const f = clamp(Math.round(s.teams[i].lvl - 3.6), 1, 4); s.fac = { arena: f, train: f, rehab: f }; s.coaches = { off: this.newCoach(1), def: this.newCoach(2), goal: this.newCoach(1) }; s.ched = Math.min(s.ched, 12); s.picks = [1, 1, 1]; s.asks = null; old.lvl = 5; for (const p of old.roster) { delete p.up; if (p.yrs <= 0) p.yrs = 1; } if (s.phase === 'fa') this.cpuOff(old); s.fans = 45; s.trust = 60; s.jobs = []; s.cap = Math.max(52, Math.ceil(this.payroll() / 5) * 5); for (const p of this.me.roster) { p.mor = 70; p.con = 100; } this.news(`You are the new boss of the ${this.meta(i).nick}.`); }
  newYear() { this.s.year++; this.startSeason(); }
}
export const ROUND = ['ROUND 1', 'ROUND 2', 'SEMIFINAL', 'CHEDDAR CUP FINAL'];
