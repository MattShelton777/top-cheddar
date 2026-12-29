// Boot, layout, saving, and the glue between menus and matches.
import { buildFont, clearKits } from './art.js';
import { audio } from './audio.js';
import { input } from './input.js';
import { Game } from './game.js';
import { League, GAMES, DLEVELS } from './league.js';
import { UI } from './ui.js';
import { SkillGame } from './skillview.js';
import { makeField, rank, better, ORDER } from './skills.js';
import { TEAMS } from './data.js';
import { makeRng } from './util.js';

const cv = document.getElementById('cv'), $ = s => document.querySelector(s);
const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); return true; } catch { return false; } } };
const app = {
  ver: 14,   // keep in step with V in sw.js
  L: null, fit: {}, game: null, ui: null, rotated: false, set: { speed: 1, manual: false, diff: 'dynamic', len: 60, rules: 'arcade', pen: true, fight: true, rep: true, qdiff: 'semi', sfx: true, music: true, left: false, hints: true },
  ios: /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1), standalone: matchMedia('(display-mode: standalone),(display-mode: fullscreen)').matches || navigator.standalone === true,
  get hasSave() { return !!(this.L || store.get('tc.save')); },
  save() { if (this.L && !store.set('tc.save', JSON.stringify(this.L.s))) this.ui.toast('Could not save. Storage is full or blocked.', 1); },
  saveSet() { store.set('tc.set', JSON.stringify(this.set)); audio.set({ sfx: this.set.sfx, music: this.set.music }); if (this.set.music && !this.game?.kind) audio.music('menu'); },
  valid(s) { return s && s.v === 1 && Array.isArray(s.teams) && s.teams.length === 32 && s.teams.every(t => Array.isArray(t.roster) && t.roster.every(p => Array.isArray(p.a) && p.a.length === 4 && p.a.every(Number.isFinite) && typeof p.name === 'string' && 'FDG'.includes(p.pos) && Number.isFinite(p.id) && Number.isFinite(p.look))) && Number.isInteger(s.user) && s.teams[s.user] && Object.values(s.custom || {}).every(c => /^#[0-9a-f]{6}$/i.test(c.c1) && /^#[0-9a-f]{6}$/i.test(c.c2) && /^[\x20-\x7e]{0,4}$/.test(c.abbr) && !/[<>&"]/.test(c.abbr)); },
  loadSave() { if (this.L) return true; try { const s = JSON.parse(store.get('tc.save')); if (this.valid(s)) { this.L = new League(s); return true; } } catch { } return false; },
  exportSave() { this.loadSave(); return btoa(unescape(encodeURIComponent(JSON.stringify(this.L.s)))); },
  importSave(t) { try { const s = JSON.parse(decodeURIComponent(escape(atob(t.trim())))); if (!this.valid(s)) return 'That is not a Top Cheddar save'; this.L = new League(s); store.set('tc.live', ''); this.save(); return ''; } catch { return 'That is not a Top Cheddar save'; } },

  // ---------- layout ----------
  // iPhone Home Screen apps can report a page shorter than the glass, which leaves a black strip. Trust the screen size
  // there, but only when the safe-area insets show that the page really reaches both ends of the phone. Stretching the page
  // makes the phone report the right size, so once a direction (tall or wide) has needed the stretch it keeps it for good. Undoing it made the strip flash.
  size() {
    let w = innerWidth, h = innerHeight; if (!this.standalone || !/iPhone|iPod/.test(navigator.userAgent)) return [w, h, false];
    const c = getComputedStyle($('#probe')), p = k => parseFloat(c['padding' + k]) || 0, A = Math.min(screen.width, screen.height), B = Math.max(screen.width, screen.height), por = h > w, [sw, sh] = por ? [A, B] : [B, A];
    const full = por ? p('Top') > 0 : p('Left') > 0 && p('Right') > 0; if (full && sw >= w && sh >= h && sw - w < 130 && sh - h < 130) this.fit[por] = true; return this.fit[por] ? [sw, sh, true] : [w, h, false];
  },
  layout() {
    const [iw, ih, big] = this.size(); this.seen = innerWidth + 'x' + innerHeight; for (const e of [document.documentElement, document.body]) { e.style.position = big ? (e === document.body ? 'absolute' : 'static') : ''; e.style.width = big ? iw + 'px' : ''; e.style.height = big ? ih + 'px' : ''; }
    const por = ih > iw; if (!por) this.rotated = false; const rot = por && this.rotated; $('#turn').hidden = !por || rot; const W = rot ? ih : iw, H = rot ? iw : ih, a = $('#app'); a.style.width = W + 'px'; a.style.height = H + 'px'; a.style.transform = rot ? `translateX(${iw}px) rotate(90deg)` : '';
    const c = getComputedStyle($('#probe')), p = k => parseFloat(c['padding' + k]) || 0; let t = p('Top'), r = p('Right'), b = p('Bottom'), l = p('Left'); if (rot) [l, t, r, b] = [t, r, b, l]; const R = document.documentElement.style; for (const [k, v] of [['l', l], ['r', r], ['t', t], ['b', b]]) R.setProperty('--' + k, v + 'px');
    const dpr = Math.min(3, devicePixelRatio || 1), sc = Math.max(1, Math.round(H * dpr / 232)), f = sc / dpr; const w = Math.ceil(W / f), h = Math.ceil(H / f); if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; } cv.style.width = w * f + 'px'; cv.style.height = h * f + 'px';
    input.toGame = (x, y) => rot ? { x: y / f, y: (iw - x) / f } : { x: x / f, y: y / f }; this.dim = [w, h, { l: l / f, r: r / f, t: t / f, b: b / f }]; this.game?.resize(...this.dim); if (por && !rot && this.game?.kind && !this.game.paused) this.pause();
  },

  // ---------- matches ----------
  run(o) { clearKits(); const S = this.set; o.cfg = { oppSpd: S.speed, manual: S.manual, periodLen: S.len, rules: { pen: S.pen, offside: S.rules === 'pro', icing: S.rules === 'pro', fight: S.fight }, seed: (Math.random() * 1e9) | 0, ...o.cfg }; const g = new Game({ cv, input, left: S.left, hints: S.hints, replays: S.rep, ...o }); g.kind = o.kind; this.game = g; g.resize(...this.dim); return g; },
  attract() { const L = League; const r = makeRng(Date.now() & 0xffff), a = r.int(0, 31), b = (a + r.int(1, 31)) % 32; const mk = i => this.demoTeam(i, 6); input.enabled = false; const g = this.run({ meta: [TEAMS[a], TEAMS[b]], homeIdx: 0, cfg: { teams: [mk(a), mk(b)], user: -1 }, replays: false, onEnd: () => { if (!this.game.kind) this.attract(); } }); g.phase = 'live'; g.m.begin(); g.mute = true; },
  demoTeam(i, lvl) { const L = this.demoL ||= League.create({ team: 0, seed: 77 }); const t = L.s.teams[i]; if (lvl) { t.roster = L.newRoster(lvl); } return L.matchTeam(i); },
  begin(o) { this.ui.show(''); this.ui.close(); this.ui.cur = 'game'; audio.music(null); input.reset(); input.enabled = true; return this.run(o); },
  quick(a, b, so) { const g = this.begin({ kind: 'quick', meta: [TEAMS[a], TEAMS[b]], homeIdx: 0, title: so ? 'SHOOTOUT' : 'EXHIBITION', cfg: { teams: [this.demoTeam(a, 5.8), this.demoTeam(b, 5.8)], user: 0, diff: this.set.qdiff, sys: [0, 0] }, onEnd: m => { this.toTitle(); this.ui.toast(m.score[0] > m.score[1] ? 'You win!' : 'You lose. Run it back?'); } }); if (so) { g.phase = 'live'; g.m.startShootout(); } },
  playLeague() {
    const L = this.L, n = L.next(); if (!n) return; const s = L.s, po = !!n.series, ot = s.teams[n.opp], M = i => ({ ...L.meta(i), rec: L.rec(s.teams[i]) }); let down = 0; const once = { one: 0 };
    this.begin({ kind: 'league', meta: [M(s.user), M(n.opp)], homeIdx: n.home ? 0 : 1, title: n.opp === L.rival() ? 'RIVALRY NIGHT' : L.outdoor() ? 'OUTDOOR GAME' : n.label, outdoor: L.outdoor(), crowd: n.home ? .35 + s.fans / 160 : .8, cfg: { teams: [L.matchTeam(s.user, po), L.matchTeam(n.opp, po)], user: 0, diff: L.diffFor(), playoff: po, sys: [s.sys || 0, (n.opp % 3) - 1] },
      onEvent: (e, m) => { if (e.type === 'goal') { down = Math.max(down, m.score[1] - m.score[0]); if (e.t === 0 && e.oneT) once.one++; } },
      onSave: m => { if (L === this.L && !this.over) store.set('tc.live', JSON.stringify({ k: this.liveKey(), m: m.save() })); },
      onEnd: () => { const r = this.over; this.over = null; this.showWeek(r); },
      onOver: m => { const res = L.fromMatch(m, n.h, n.a); res.played = true; res.easy = m.time ? Math.round(m.slowT / m.time * 100) / 100 : 0; const win = m.score[0] > m.score[1], diffName = s.diff; const rep = L.playWeek(res); this.over = null; for (const [id, q] of m.stats) if (q.g >= 3 && L.me.roster.some(p => p.id === id)) this.ach('hat'); if (win) { this.ach('first'); if (m.score[1] === 0) this.ach('shut'); if (m.so) this.ach('so'); else if (m.period > 3) this.ach('ot'); if (down >= 3) this.ach('back'); if (!m.slowed && (diffName === 'legend' || (diffName === 'dynamic' && s.dyn >= 3.8))) this.ach('leg'); } if (once.one >= 3) this.ach('one'); if (m.hits[0] >= 15) this.ach('hits'); if (m.score[0] >= 10) this.ach('ten'); if (rep) { rep.fight = m.fight; if (m.fight != null) for (const p of L.me.roster) p.mor = Math.min(100, Math.max(0, p.mor + (m.fight ? 2 : -1))); } this.commit(); this.over = { rep }; } });
    const g = this.game, live = this.live(); if (live) { g.m.restore(live.m); g.phase = 'live'; }
  },
  liveKey() { const s = this.L.s; return [s.year, s.week, s.phase, s.user, s.bracket ? s.bracket.rounds.flat().reduce((a, q) => a + q.wa + q.wb, 0) : 0].join('-'); },
  live() { try { const o = JSON.parse(store.get('tc.live')); return o && this.L && o.k === this.liveKey() ? o : null; } catch { return null; } },
  simLeague() { const rep = this.L.playWeek(); this.afterWeek(rep); },
  afterWeek(rep) { this.commit(); this.showWeek({ rep }); },
  showWeek({ rep }) { this.endGame(); if (rep) this.ui.report(rep); else this.ui.go('hub'); },
  commit() { store.set('tc.live', ''); const s = this.L.s; if (s.phase === 'playoffs' && s.madePO) this.ach('po'); if (s.phase === 'awards' && s.champ === s.user) { this.ach('cup'); if (s.cups >= 3) this.ach('dyn'); } if (s.week === GAMES && this.L.me.l + this.L.me.o === 0) this.ach('perfect'); this.save(); },
  ach(k) { const s = this.L?.s; if (!s || s.ach[k]) return; s.ach[k] = 1; s.ched += 2; this.save(); setTimeout(() => { this.ui.toast('Trophy unlocked! +2 cheddar'); audio.play('coin'); }, 700); },
  endGame() { input.enabled = false; input.reset(); audio.crowd(0); this.game = null; clearTimeout(this.mt); this.mt = setTimeout(() => !this.game?.kind && audio.music('menu'), 900); },
  toTitle() { this.endGame(); this.attract(); this.ui.go('title'); },
  resume() { if (this.loadSave()) { this.endGame(); this.ui.go('hub'); } else this.ui.toast('That save could not be read', 1); },
  newLeague(t) { this.L = League.create({ team: t, diff: this.set.diff }); store.set('tc.live', ''); this.save(); this.endGame(); this.ui.go('hub'); this.ui.modal(`<h2>Welcome, coach</h2><p>You run the bench and the front office. Win games to earn cheddar, then spend it on coaches, facilities and pep talks.</p><p class="sm">New to the controls? Take two minutes in Learn to play on the main menu.</p><button data-act="close" class="go">Let us play</button>`); },
  pause() { const g = this.game; if (!g?.kind || g.done || g.paused || g.phase === 'final' || g.m.state === 'over') return; if (g.kind === 'league' && g.m.state === 'play') g.o.onSave(g.m); g.paused = true; input.enabled = false; input.reset(); audio.crowd(0); this.ui.pause(); },
  unpause() { this.ui.close(); this.ui.show(''); this.ui.cur = 'game'; if (this.drill) this.drillUI(); const g = this.game; if (!g) return; g.o.left = g.v.o.left = this.set.left; g.o.replays = this.set.rep; g.m.setOpp(this.set.speed); g.m.manual = this.set.manual; if (g.kind === 'league') g.m.setDiff(this.L.diffFor()); g.resize(...this.dim); g.paused = false; input.reset(); input.enabled = true; audio.music(null); audio.unlock(); },
  quitGame() { const g = this.game; if (this.drill) return this.endDrill(); if (g?.kind === 'skill') return this.quitSkill(); if (g?.kind === 'league') { const L = this.L, n = L.next(), z = L.simGame(n.h, n.a, !!n.series), me = n.home ? 0 : 1; const res = { ...z, x: me ? 5 : 0, y: me ? 0 : 5, ot: false, so: false, played: true }; res.st = [L.box(L.s.teams[n.h], res.x, res.y), L.box(L.s.teams[n.a], res.y, res.x)]; const rep = L.playWeek(res); this.afterWeek(rep); } else this.toTitle(); },

  // ---------- all-star skills ----------
  get best() { try { return JSON.parse(store.get('tc.skills')) || {}; } catch { return {}; } },
  newSkills(night) { const seed = (Math.random() * 1e9) | 0, me = this.L ? this.L.s.user : 21; this.sk = { seed, me, team: this.L ? this.L.meta(me) : TEAMS[me], field: makeField(seed, me), night, mine: {}, ev: 'skate' }; },
  skill(ev) {
    const K = this.sk, l = rank(ev, K.field, null).filter(q => q.i >= 0), rival = K.field[l[0].i]; K.ev = ev; K.newBest = false; clearKits(); this.ui.show(''); this.ui.close(); this.ui.cur = 'game'; audio.music(null); input.reset(); input.enabled = true;
    const place = v => { const p = rank(ev, K.field, v).findIndex(q => q.i < 0) + 1; return (better(ev, v, this.best[ev]) && v && v !== 99 ? 'NEW BEST!  ' : '') + ['1ST', '2ND', '3RD', '4TH', '5TH', '6TH'][p - 1] + ' PLACE'; };
    const g = new SkillGame({ cv, input, ev, left: this.set.left, team: K.team, me: { name: 'The You', look: 5, num: 9 }, rival, rivalTeam: TEAMS[rival.t], beat: place, onEnd: v => { K.mine[ev] = v; const b = this.best; if (v && v !== 99 && better(ev, v, b[ev])) { K.newBest = true; b[ev] = v; store.set('tc.skills', JSON.stringify(b)); } this.endGame(); this.attract(); this.ui.go('skillEnd'); } });
    g.kind = 'skill'; this.game = g; g.resize(...this.dim);
  },
  quitSkill() { this.endGame(); this.attract(); this.ui.go('skills'); },

  // ---------- tutorial ----------
  startDrill() { const A = TEAMS[21], B = TEAMS[24]; this.drill = { i: 0, n: 0 }; this.begin({ kind: 'drill', meta: [A, B], homeIdx: 0, cfg: { teams: [this.demoTeam(21, 7), this.demoTeam(24, 3)], user: 0, diff: 'rookie', practice: true }, onEvent: (e, m) => this.drillEv(e, m), onEnd() { } }); const g = this.game; g.phase = 'live'; g.m.setPractice(); this.drillUI(); },
  drills: [['Drag your left thumb to skate. Reach the other blue line.', 1], ['Tap <b>PASS</b>. It goes to the blue ring, where you point.', 2, 'pass'], ['Hold <b>SHOOT</b> to wind up, push up or down for a corner, release to fire.', 2, 'shot'], ['Now score. Aim where the goalie is not.', 1, 'goal'], ['One-timer: tap <b>PASS</b>, then <b>SHOOT</b> while the puck is moving.', 1, 'oneT'], ['Tap <b>DEKE</b> to dangle around a check. Hold it for a burst.', 2, 'deke'], ['No puck? Get close and tap <b>POKE</b> to knock it loose.', 1, 'poke'], ['Or skate at him and tap <b>HIT</b>.', 1, 'hit']],
  drillUI() { const d = this.drill, q = this.drills[d.i]; this.ui.show(q ? `<div class="drill">${d.i + 1}/${this.drills.length} ${q[2] === 'poke' && this.set.manual ? 'No puck? <b>SWAP</b> changes players. Get close and tap <b>POKE</b>.' : q[0]}${q[1] > 1 ? ` (${d.n}/${q[1]})` : ''}</div><button class="drillx" data-act="dskip">Skip</button>` : ''); },
  drillEv(e, m) { const d = this.drill, q = d && this.drills[d.i]; if (!q) return; const ok = q[2] === 'oneT' ? e.type === 'shot' && e.oneT && e.s.t === 0 : q[2] && e.type === q[2] && (e.s ? e.s.t === 0 : true); if (ok) this.drillStep(m); },
  drillStep(m) { const d = this.drill, q = this.drills[d.i]; d.n++; if (d.n >= q[1]) { d.i++; d.n = 0; audio.play('coin'); const n = this.drills[d.i]; if (!n) { m.drill = ''; this.ui.show(''); this.game.v.banner('YOU ARE READY', '', '#ffd23f', 1.8, 2); setTimeout(() => this.drill && this.endDrill(), 1900); return; } m.drill = n[2] === 'hit' || n[2] === 'poke' ? 'hit' : ''; if (m.drill) m.setPractice(); } this.drillUI(); },
  endDrill() { this.drill = null; this.toTitle(); },
};
globalThis.TC = app;

async function boot() {
  try { Object.assign(app.set, JSON.parse(store.get('tc.set') || '{}')); } catch { }
  app.ui = new UI(app); await Promise.race([document.fonts.load('8px PS2P'), new Promise(r => setTimeout(r, 4000))]); buildFont(); try { if (sessionStorage.getItem('tc.rot')) { app.rotated = true; sessionStorage.removeItem('tc.rot'); } } catch { } audio.set({ sfx: app.set.sfx, music: app.set.music }); app.layout(); input.attach(cv); app.toTitle(); audio.music('menu');
  addEventListener('resize', () => { app.layout(); setTimeout(() => app.layout(), 350); }); addEventListener('orientationchange', () => setTimeout(() => app.layout(), 250)); addEventListener('pageshow', () => app.layout()); setInterval(() => { if (app.seen !== innerWidth + 'x' + innerHeight) app.layout(); if (app.stale && !app.game?.kind && $('#modal').hidden && (app.ui.cur === 'title' || app.ui.cur === 'hub')) { app.stale = false; app.save(); if (app.rotated) sessionStorage.setItem('tc.rot', '1'); location.reload(); } }, 1000);
  const wake = () => audio.unlock(); for (const e of ['pointerdown', 'touchend', 'keydown']) addEventListener(e, wake, { passive: true }); for (const e of ['gesturestart', 'dblclick', 'contextmenu']) document.addEventListener(e, x => x.preventDefault());
  document.addEventListener('visibilitychange', () => { if (document.hidden) { app.pause(); audio.pause(true); } else audio.pause(false); }); navigator.storage?.persist?.().catch(() => { });
  let last = 0; const loop = t => { requestAnimationFrame(loop); const dt = last ? (t - last) / 1000 : 0; last = t; if (app.stop) return; const g = app.game; if (g) { if (input.pause) { input.pause = false; app.pause(); } if (app.drill && app.drill.i === 0 && g.m.ctl && g.m.ctl.x > 78) app.drillStep(g.m); g.frame(dt); } audio.tick(); }; requestAnimationFrame(loop);
  if ('serviceWorker' in navigator && location.protocol === 'https:') { const had = navigator.serviceWorker.controller; navigator.serviceWorker.register('sw.js').then(r => addEventListener('visibilitychange', () => !document.hidden && r.update().catch(() => { }))).catch(() => { }); navigator.serviceWorker.addEventListener('controllerchange', () => { if (had) app.stale = true; }); }
}
boot();
