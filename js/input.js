// Touch, keyboard. Positions are reported in game pixels; the view tells us where the buttons are.
import { clamp, hyp } from './util.js';
const BTN = ['shoot', 'pass', 'turbo', 'swap'];   // swap is only in the layout when switching is manual
export const input = {
  x: 0, y: 0, shoot: false, pass: false, turbo: false, swap: false, tapped: false, pause: false,
  stick: null, btn: {}, keys: {}, ptr: new Map(), layout: null, left: false, R: 24, toGame: null, used: 'touch', enabled: false,
  reset() { this.ptr.clear(); this.stick = null; this.keys = {}; this.sync(); this.tapped = false; },
  attach(el) {
    const pos = e => this.toGame(e.clientX, e.clientY);
    const down = e => {
      if (!this.enabled) return; e.preventDefault(); this.used = e.pointerType === 'mouse' ? 'mouse' : 'touch'; const p = pos(e), L = this.layout; this.tapped = true;
      try { el.setPointerCapture(e.pointerId); } catch { }
      if (L) {
        if (hyp(p.x - L.pause.x, p.y - L.pause.y) < L.pause.r + 6) { this.pause = true; this.ptr.set(e.pointerId, { k: 'none' }); return; }
        // the nearest button wins; the whole right side counts as buttons
        let b = null, m = 1e9; for (const k of BTN) if (L[k]) { const d = hyp(p.x - L[k].x, p.y - L[k].y) - L[k].r; if (d < m) { m = d; b = k; } }
        const side = this.left ? p.x > L.W * .5 : p.x < L.W * .5;
        if (m < 14 || !side) { if (m < 46) { this.ptr.set(e.pointerId, { k: b }); this.sync(); return; } this.ptr.set(e.pointerId, { k: 'none' }); return; }
        if (!this.stick) { this.stick = { id: e.pointerId, ox: p.x, oy: p.y, x: p.x, y: p.y }; this.ptr.set(e.pointerId, { k: 'stick' }); this.sync(); }
      }
    };
    const move = e => { const q = this.ptr.get(e.pointerId); if (!q) return; e.preventDefault(); const p = pos(e), L = this.layout;
      if (q.k === 'stick' && this.stick) { const s = this.stick; s.x = p.x; s.y = p.y; const dx = s.x - s.ox, dy = s.y - s.oy, d = hyp(dx, dy); if (d > this.R * 1.25) { const k = (d - this.R * 1.25) / d; s.ox += dx * k; s.oy += dy * k; } this.sync(); }
      else if (q.k !== 'none' && L?.[q.k]) { let b = q.k, m = hyp(p.x - L[b].x, p.y - L[b].y) - L[b].r; if (m > 10) for (const k of BTN) if (L[k]) { const d = hyp(p.x - L[k].x, p.y - L[k].y) - L[k].r; if (d < 0) { q.k = k; this.sync(); } } } };
    const up = e => { const q = this.ptr.get(e.pointerId); if (!q) return; if (q.k === 'stick') this.stick = null; this.ptr.delete(e.pointerId); this.sync(); };
    el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move); for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(n, up);
    for (const n of ['touchstart', 'touchmove', 'touchend']) el.addEventListener(n, e => { if (this.enabled) e.preventDefault(); }, { passive: false });
    window.addEventListener('keydown', e => { if (!this.enabled || e.repeat) return; this.used = 'key'; this.keys[e.code] = 1; if (/Arrow|Space/.test(e.code)) e.preventDefault(); if (e.code === 'Escape' || e.code === 'KeyP') this.pause = true; this.tapped = true; this.sync(); });
    window.addEventListener('keyup', e => { delete this.keys[e.code]; this.sync(); }); window.addEventListener('blur', () => this.reset());
  },
  sync() {
    const k = this.keys, has = b => [...this.ptr.values()].some(p => p.k === b); let x = 0, y = 0;
    if (this.stick) { const s = this.stick, dx = s.x - s.ox, dy = s.y - s.oy, d = hyp(dx, dy); if (d > this.R * .16) { const m = clamp(d / (this.R * .8), 0, 1); x = dx / d * m; y = dy / d * m; } }
    const kx = (k.ArrowRight || k.KeyD ? 1 : 0) - (k.ArrowLeft || k.KeyA ? 1 : 0), ky = (k.ArrowDown || k.KeyS ? 1 : 0) - (k.ArrowUp || k.KeyW ? 1 : 0); if (kx || ky) { const n = hyp(kx, ky); x = kx / n; y = ky / n; }
    this.x = x; this.y = y; this.shoot = !!(k.KeyL || k.Space || k.KeyX) || has('shoot'); this.pass = !!(k.KeyK || k.KeyC) || has('pass'); this.turbo = !!(k.KeyJ || k.ShiftLeft || k.ShiftRight || k.KeyZ) || has('turbo'); this.swap = !!k.KeyI || has('swap');
  },
};
