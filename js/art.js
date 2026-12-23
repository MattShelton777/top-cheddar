// All artwork is drawn in code: pixel font, skaters, goalies, rink, logos, faces.
import { R } from './match.js';
import { makeRng, clamp } from './util.js';

export const mk = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h)); return c; };
const cx2 = c => { const x = c.getContext('2d'); x.imageSmoothingEnabled = false; return x; };
export const shade = (hex, f) => { const n = parseInt(hex.slice(1), 16); const m = v => clamp(Math.round(f < 0 ? v * (1 + f) : v + (255 - v) * f), 0, 255); return '#' + ((m(n >> 16) << 16) | (m(n >> 8 & 255) << 8) | m(n & 255)).toString(16).padStart(6, '0'); };
export const lum = hex => { const n = parseInt(hex.slice(1), 16); return (0.3 * (n >> 16) + 0.59 * (n >> 8 & 255) + 0.11 * (n & 255)) / 255; };
export const colorGap = (a, b) => { const x = parseInt(a.slice(1), 16), y = parseInt(b.slice(1), 16); return Math.abs((x >> 16) - (y >> 16)) + Math.abs((x >> 8 & 255) - (y >> 8 & 255)) + Math.abs((x & 255) - (y & 255)); };

// ---------- pixel font (thresholded from the bundled typeface so it stays crisp) ----------
let base = null; const tint = new Map();
const CH = ' !"#$%&\'()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[\\]^_`abcdefghijklmnopqrstuvwxyz{|}~';
export function buildFont() {
  base = mk(CH.length * 8, 9); const x = base.getContext('2d', { willReadFrequently: true }); x.font = '8px PS2P, monospace'; x.textBaseline = 'alphabetic'; x.fillStyle = '#fff';
  [...CH].forEach((c, i) => x.fillText(c, i * 8, 8));
  const d = x.getImageData(0, 0, base.width, 9); for (let i = 0; i < d.data.length; i += 4) { const on = d.data[i + 3] > 110; d.data[i] = d.data[i + 1] = d.data[i + 2] = 255; d.data[i + 3] = on ? 255 : 0; } x.putImageData(d, 0, 0); tint.clear();
}
function fontOf(col) { let c = tint.get(col); if (!c) { c = mk(base.width, 9); const x = cx2(c); x.drawImage(base, 0, 0); x.globalCompositeOperation = 'source-in'; x.fillStyle = col; x.fillRect(0, 0, c.width, 9); tint.set(col, c); } return c; }
export function text(x, s, px, py, col = '#fff', { al = 'l', sc = 1, sh = null, sp = 8 } = {}) {
  s = String(s); const w = s.length * sp * sc; px = Math.round(al === 'c' ? px - w / 2 : al === 'r' ? px - w : px); py = Math.round(py);
  const put = (c, dx, dy) => { const f = fontOf(c); for (let i = 0; i < s.length; i++) { const k = CH.indexOf(s[i]); if (k > 0) x.drawImage(f, k * 8, 0, 8, 9, px + dx + i * sp * sc, py + dy, 8 * sc, 9 * sc); } };
  if (sh) put(sh, sc, sc); put(col, 0, 0); return w;
}

// ---------- skaters ----------
const SKIN = ['#f2c79b', '#d99b6c', '#a9693f', '#6f4226'];
// kit: {j jersey, k trim, p pants, h helmet, s socks}
const FW = 30, FH = 32, OX = 15, OY = 27;
const cache = new Map();
// sprites are built on a readable canvas, then copied to a plain one the GPU can keep
const bake = c => { const d = mk(c.width, c.height); d.getContext('2d').drawImage(c, 0, 0); return d; };
export function skaterFrame(kit, look, dir, pose) {
  const key = kit.id + '|' + (look & 3) + '|' + dir + '|' + pose; let c = cache.get(key); if (!c) { c = bake(drawSkater(kit, SKIN[look & 3], dir, pose)); cache.set(key, c); } return c;
}
export const clearKits = () => cache.clear();
function outline(c, col) { const w = c.width, h = c.height, x = c.getContext('2d'), a = x.getImageData(0, 0, w, h), s = a.data, o = new Uint8ClampedArray(s); const n = parseInt(col.slice(1), 16);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const k = (j * w + i) * 4; if (s[k + 3]) continue; const f = (a, b) => a >= 0 && b >= 0 && a < w && b < h && s[(b * w + a) * 4 + 3] > 0; if (f(i - 1, j) || f(i + 1, j) || f(i, j - 1) || f(i, j + 1)) { o[k] = n >> 16; o[k + 1] = n >> 8 & 255; o[k + 2] = n & 255; o[k + 3] = 255; } }
  a.data.set(o); x.putImageData(a, 0, 0); }
function drawSkater(kit, skin, dir, pose) {
  const c = mk(FW, FH), x = c.getContext('2d', { willReadFrequently: true }); const mir = dir >= 3 && dir <= 5; const v = [0, 1, 2, 1, 0, 3, 4, 3][dir]; // E SE S SW W NW N NE
  if (mir) { x.translate(FW, 0); x.scale(-1, 1); }
  const r = (a, b, w, h, col) => { x.fillStyle = col; x.fillRect(OX + a, OY + b, w, h); };
  const J = kit.j, Jd = shade(J, -0.25), Jl = shade(J, 0.22), K = kit.k, P = kit.p, H = kit.h, Hd = shade(H, -0.28), S = kit.s, G = '#2b2730', B = '#1d1b22', M = '#d7dee6';
  if (pose === 'down') {                                    // flat on the ice
    r(-11, -5, 7, 3, S); r(-13, -5, 3, 4, B); r(-10, -2, 6, 2, S); r(-13, -1, 3, 2, B); r(-5, -7, 4, 6, P); r(-2, -8, 8, 7, J); r(-2, -3, 8, 2, Jd); r(0, -8, 2, 7, K); r(6, -8, 5, 5, H); r(9, -6, 2, 3, skin); r(4, -2, 5, 2, J); r(8, -2, 2, 2, G); outline(c, '#17151c'); return c;
  }
  const st = { g: [0, 0], a: [3, -3], b: [-3, 3], c: [1, -1], cel: [2, -2], wind: [2, -2], swing: [3, -2] }[pose] || [0, 0]; const lift = pose === 'a' || pose === 'b' ? 1 : 0;
  // legs
  if (v === 0) { r(-2 + st[1], -7, 3, 5, shade(S, -0.2)); r(-2 + st[1], -5, 3, 1, K); r(-3 + st[1], -2 - (pose === 'a' ? 1 : 0), 5, 2, B); r(-3 + st[1], 0 - (pose === 'a' ? 1 : 0), 5, 1, M); r(-1 + st[0], -7, 3, 5, S); r(-1 + st[0], -5, 3, 1, K); r(-2 + st[0], -2 - (pose === 'b' ? 1 : 0), 5, 2, B); r(-2 + st[0], 0 - (pose === 'b' ? 1 : 0), 5, 1, M); }
  else { const s2 = st[0]; const ly = s2 > 1 ? 1 : 0, ry = s2 < -1 ? 1 : 0; const sp = v === 2 || v === 4 ? 0 : 1; r(-5 + (s2 < 0 ? -1 : 0), -7 - ly, 3, 5, S); r(-5 + (s2 < 0 ? -1 : 0), -5 - ly, 3, 1, K); r(-5 - (s2 < 0 ? 2 : 0), -2 - ly, 4, 2, B); r(-5 - (s2 < 0 ? 2 : 0), 0 - ly, 4, 1, M); r(1 + sp + (s2 > 0 ? 1 : 0), -7 - ry, 3, 5, S); r(1 + sp + (s2 > 0 ? 1 : 0), -5 - ry, 3, 1, K); r(1 + sp + (s2 > 0 ? 1 : 0), -2 - ry, 4, 2, B); r(1 + sp + (s2 > 0 ? 1 : 0), 0 - ry, 4, 1, M); }
  const y = -lift, W = v === 0 ? 8 : 10, X = -(W >> 1);
  r(X, -11 + y, W, 5, P); r(X, -11 + y, 1, 5, shade(P, -0.3)); if (v === 0) r(X + 3, -11 + y, 1, 5, K);
  // jersey
  r(X, -20 + y, W, 10, J); r(X + W - 2, -20 + y, 2, 10, v === 4 || v === 3 ? J : Jl); r(X, -20 + y, 2, 10, Jd); r(X, -13 + y, W, 2, K); r(X, -11 + y, W, 1, Jd); r(X + 1, -21 + y, W - 2, 1, J); r(X + 1, -20 + y, W - 2, 1, K);
  if (v === 2) { r(-2, -18 + y, 4, 3, kit.c || K); } if (v === 1) r(0, -18 + y, 3, 3, kit.c || K); if (v === 4 || v === 3) { r(-3, -18 + y, 2, 4, K); r(1, -18 + y, 2, 4, K); r(-2, -18 + y, 1, 1, K); }
  // arms
  if (pose === 'cel') { r(X - 2, -27 + y, 3, 9, J); r(X + W - 1, -27 + y, 3, 9, J); r(X - 2, -29 + y, 3, 3, G); r(X + W - 1, -29 + y, 3, 3, G); }
  else if (v === 0) { const back = pose === 'wind' ? -5 : 0; r(-1 + back, -18 + y, 5, 3, Jl); r(3 + back, -16 + y, 3, 3, J); r(3 + back, -15 + y, 1, 2, K); r(5 + back, -14 + y, 3, 3, G); }
  else if (v === 2) { r(X - 2, -19 + y, 3, 6, J); r(X + W - 1, -19 + y, 3, 6, J); r(X - 2, -14 + y, 3, 1, K); r(X + W - 1, -14 + y, 3, 1, K); r(X - 1, -13 + y, 3, 3, G); r(X + W - 2, -13 + y, 3, 3, G); }
  else if (v === 1) { r(X - 1, -19 + y, 3, 6, Jd); r(X + W - 2, -19 + y, 4, 5, Jl); r(X + W - 1, -14 + y, 3, 1, K); r(X + W - 2, -13 + y, 3, 3, G); r(X, -13 + y, 3, 2, G); }
  else { r(X - 1, -19 + y, 2, 6, Jd); r(X + W - 1, -19 + y, 3, 6, J); r(X + W, -14 + y, 2, 3, G); r(X - 1, -14 + y, 2, 3, G); }
  // head
  const hy = -27 + y, hx = v === 0 ? -2 : -3; r(hx, hy, 7, 4, H); r(hx + 1, hy - 1, 5, 1, H); r(hx + 1, hy, 2, 1, shade(H, 0.45)); r(hx, hy + 3, 7, 1, Hd);
  if (v === 0) { r(hx + 2, hy + 4, 5, 3, skin); r(hx, hy + 4, 2, 2, H); r(hx + 5, hy + 4, 1, 1, '#1d1b22'); r(hx + 4, hy + 3, 3, 1, '#bfe4f5'); } else if (v === 1) { r(hx + 1, hy + 4, 6, 3, skin); r(hx, hy + 4, 1, 2, H); r(hx + 3, hy + 4, 1, 1, B); r(hx + 5, hy + 4, 1, 1, B); r(hx + 2, hy + 3, 5, 1, '#bfe4f5'); } else if (v === 2) { r(hx + 1, hy + 4, 5, 3, skin); r(hx, hy + 4, 1, 2, H); r(hx + 6, hy + 4, 1, 2, H); r(hx + 2, hy + 4, 1, 1, B); r(hx + 4, hy + 4, 1, 1, B); r(hx + 1, hy + 3, 5, 1, '#bfe4f5'); } else { r(hx, hy + 4, 7, 2, Hd); r(hx + 1, hy + 6, 5, 1, skin); if (v === 3) r(hx + 6, hy + 4, 1, 2, skin); }
  outline(c, '#17151c'); return c;
}
export const SK = { FW, FH, OX, OY };

export function goalieFrame(kit, look, right, pose) {   // right = facing right
  const key = 'G' + kit.id + (look & 3) + right + pose; let c = cache.get(key); if (c) return c;
  c = mk(44, 48); const x = c.getContext('2d', { willReadFrequently: true }); if (!right) { x.translate(44, 0); x.scale(-1, 1); }
  const r = (a, b, w, h, col) => { x.fillStyle = col; x.fillRect(20 + a, 34 + b, w, h); }; const J = kit.j, Jd = shade(J, -0.25), K = kit.k, W = '#f4f1e6', Wd = '#cfc9b6', B = '#1d1b22', skin = SKIN[look & 3];
  if (pose === 'ready' || pose === 'hold') {
    r(-5, -10, 5, 10, Wd); r(-5, -8, 5, 1, K); r(-5, -1, 6, 2, B); r(0, -9, 6, 10, W); r(0, -7, 6, 1, K); r(0, -4, 6, 1, K); r(5, -9, 1, 10, Wd); r(0, 1, 7, 1, B);
    r(-6, -21, 11, 12, J); r(-6, -21, 2, 12, Jd); r(-6, -13, 11, 2, K); r(-5, -22, 9, 1, J); r(-3, -11, 7, 2, kit.p);
    if (pose === 'hold') { r(2, -19, 7, 6, '#8a4b22'); r(3, -18, 4, 4, '#b06a34'); r(5, -17, 3, 2, B); } else { r(3, -17, 6, 3, J); r(7, -18, 5, 6, '#8a4b22'); r(8, -17, 3, 3, '#b06a34'); r(-3, -15, 4, 6, W); r(-3, -13, 4, 1, K); r(2, -10, 1, 9, '#e6c88b'); r(2, -2, 9, 2, '#e6c88b'); r(6, -2, 3, 2, K); }
  } else {                                                  // stretched save: up, down, or butterfly
    const u = pose === 'up' ? -1 : pose === 'dn' ? 1 : 0;
    if (u === 0) { r(-6, -5, 8, 6, Wd); r(-1, -6, 10, 7, W); r(2, -6, 1, 7, K); r(6, -6, 1, 7, K); r(-6, -17, 11, 12, J); r(-6, -9, 11, 2, K); r(4, -14, 6, 3, J); r(8, -15, 5, 6, '#8a4b22'); r(-2, -10, 4, 6, W); }
    else if (u < 0) { r(-3, -17, 7, 12, W); r(-3, -14, 7, 1, K); r(-3, -10, 7, 1, K); r(-3, -20, 7, 3, B); r(-4, -5, 7, 6, Wd); r(-5, -20, 11, 13, J); r(-5, -11, 11, 2, K); r(1, -30, 4, 11, J); r(0, -34, 7, 6, '#8a4b22'); r(2, -33, 4, 3, '#b06a34'); r(3, -9, 4, 6, W); }
    else { r(-3, -3, 7, 12, W); r(-3, 0, 7, 1, K); r(-3, 4, 7, 1, K); r(-3, 9, 7, 3, B); r(-5, -7, 8, 6, Wd); r(-6, -18, 11, 12, J); r(-6, -10, 11, 2, K); r(2, -10, 4, 11, J); r(1, -1, 7, 6, '#8a4b22'); r(3, 0, 4, 3, '#b06a34'); r(-7, -14, 4, 6, W); }
  }
  const hy = pose === 'ready' || pose === 'hold' ? -29 : pose === 'up' ? -27 : -25; r(-4, hy, 8, 5, kit.h); r(-3, hy - 1, 6, 1, kit.h); r(-2, hy, 2, 1, shade(kit.h, 0.4)); r(-1, hy + 4, 6, 4, '#e9edf2'); r(1, hy + 5, 1, 2, B); r(3, hy + 5, 1, 2, B); r(-1, hy + 7, 6, 1, K); r(-4, hy + 4, 3, 3, kit.h);
  outline(c, '#17151c'); c = bake(c); cache.set(key, c); return c;
}

// ---------- logos: a team emblem from a 12x12 pixel icon ----------
export const ICONS = {
  beacon: ['.....##.....', '#...####...#', '.#..####..#.', '....####....', '...######...', '....#..#....', '....####....', '....#..#....', '...######...', '...#....#...', '..########..', '..########..'],
  snow: ['.....##.....', '..#..##..#..', '...#.##.#...', '.#..####..#.', '..##.##.##..', '############', '############', '..##.##.##..', '.#..####..#.', '...#.##.#...', '..#..##..#..', '.....##.....'],
  crown: ['............', '#....##....#', '##...##...##', '##..####..##', '###.####.###', '############', '############', '############', '.##########.', '............', '.##########.', '.##########.'],
  tower: ['.....##.....', '.....##.....', '.....##.....', '...######...', '..########..', '...######...', '.....##.....', '.....##.....', '....####....', '....#..#....', '...##..##...', '..##....##..'],
  owl: ['##........##', '###......###', '############', '##..####..##', '#.##.##.##.#', '#.##.##.##.#', '##..####..##', '#####..#####', '.####..####.', '.##########.', '..########..', '...##..##...'],
  gear: ['....####....', '.##.####.##.', '.##########.', '..###..###..', '####....####', '###......###', '###......###', '####....####', '..###..###..', '.##########.', '.##.####.##.', '....####....'],
  torpedo: ['............', '..........##', '........###.', '.......####.', '......####..', '.....####...', '....####....', '#..####.....', '######......', '.####.......', '.#####......', '#...##......'],
  bird: ['....####....', '...######...', '...##..###..', '.......###..', '......###...', '....####....', '..######....', '.#########..', '##########..', '.########...', '....#.#.....', '....#.#.....'],
  skyline: ['.....#......', '.....#......', '....###.....', '....###..##.', '.##.###..##.', '.##.###..##.', '.##.###.####', '######..####', '############', '#.#.##.#.#.#', '############', '#.#.##.#.#.#'],
  bolt: ['.......###..', '......###...', '.....###....', '....###.....', '...#######..', '..#######...', '.....###....', '....###.....', '...###......', '..###.......', '..##........', '..#.........'],
  bell: ['.....##.....', '....####....', '...######...', '...######...', '..########..', '..########..', '..########..', '..########..', '.##########.', '############', '.....##.....', '.....##.....'],
  hammer: ['.#########..', '.##########.', '.##########.', '.#########..', '....###.....', '....###.....', '....###.....', '....###.....', '....###.....', '....###.....', '....###.....', '....###.....'],
  star: ['.....##.....', '.....##.....', '....####....', '....####....', '############', '.##########.', '..########..', '...######...', '...######...', '..########..', '..###..###..', '.##......##.'],
  wheel: ['...######...', '..##.##.##..', '.##..##..##.', '##...##...##', '#....##....#', '############', '############', '#....##....#', '##...##...##', '.##..##..##.', '..##.##.##..', '...######...'],
  comet: ['#...........', '.#..#.......', '..##..#.....', '#.###..#....', '.#.####.....', '...#######..', '....#######.', '.....#######', '.....#######', '.....#######', '......#####.', '.......###..'],
  moon: ['....####....', '..#####.....', '.####.......', '.####....#..', '####....###.', '####.....#..', '####........', '####........', '.####.....#.', '.#####...##.', '..########..', '....####....'],
  wind: ['.......###..', '......#...#.', '..........#.', '##########..', '............', '############', '............', '#########...', '.........#..', '.........#..', '.....#...#..', '......###...'],
  fish: ['............', '.....###....', '....####...#', '..########.#', '.###########', '#.##########', '############', '.##########.', '..#######.##', '.....##....#', '............', '............'],
  arrow: ['......######', '.......#####', '........####', '.......#####', '......###.##', '.....###...#', '....###.....', '#..###......', '##.##.......', '####........', '.####.......', '...##.......'],
  guitar: ['.........###', '.........###', '........##..', '.......##...', '......##....', '..##.##.....', '.######.....', '#######.....', '###..###....', '###..###....', '.######.....', '..####......'],
  horns: ['#..........#', '##........##', '##........##', '###......###', '.####..####.', '..########..', '...######...', '...#.##.#...', '...######...', '....####....', '....####....', '.....##.....'],
  peak: ['............', '.....#......', '....###.....', '....#.##....', '...#..##.#..', '...##.#####.', '..########.#', '..##########', '.###########', '############', '############', '............'],
  bison: ['............', '#..###......', '##.######...', '.#########..', '.###########', '####.#######', '############', '.###########', '.##.####.##.', '..#.##...##.', '....##...##.', '....##...##.'],
  scorp: ['.....####...', '....##..##..', '.........##.', '##.......##.', '#.#......##.', '..#.....##..', '#######.##..', '.#########..', '#######.....', '..#.#.#.....', '#.#..#.#....', '##..........'],
  foot: ['.##.........', '.##.##......', '....##.##...', '.##....##.#.', '#####.....#.', '#######.....', '.########...', '..#######...', '...######...', '...######...', '...#####....', '....###.....'],
  axe: ['....#####...', '...#######..', '..########..', '..######.#..', '...####.##..', '....##.##...', '......##....', '.....##.....', '....##......', '...##.......', '..##........', '.##.........'],
  horse: ['......#.#...', '.....####...', '....######..', '...###.####.', '..#########.', '..######.##.', '.######.....', '.#####......', '.######.....', '.#######....', '.########...', '.########...'],
  aurora: ['..#...#...#.', '..#..##..##.', '.##..##..##.', '.##.###.###.', '.######.###.', '.##########.', '#####.######', '####..###.##', '##.#..##...#', '#..#...#....', '............', '############'],
  chip: ['..#.#..#.#..', '..#.#..#.#..', '.##########.', '##........##', '.#.######.#.', '##.#....#.##', '##.#....#.##', '.#.######.#.', '##........##', '.##########.', '..#.#..#.#..', '..#.#..#.#..'],
  palm: ['..###..###..', '.##########.', '##..####..##', '#..######..#', '...#.##.#...', '..#..##..#..', '.....##.....', '....##......', '....##......', '....##......', '...####.....', '.##########.'],
  wave: ['............', '....#####...', '..#######.#.', '.####...##..', '.###.....#..', '###.........', '###.........', '####......##', '#####...####', '############', '############', '............'],
  dice: ['..#########.', '..#.......#.', '..#.##....#.', '..#.##....#.', '..#.......#.', '..#...##..#.', '..#...##..#.', '..#.......#.', '..#....##.#.', '..#....##.#.', '..#.......#.', '..#########.'],
  cheese: ['............', '.......###..', '.....#####..', '...######.#.', '.########..#', '############', '##..#######.', '##..####..##', '########..##', '###..#######', '###..#######', '############'],
};
const logos = new Map();
export function logo(team, size = 24) {
  const key = [team.icon, team.c1, team.c2, team.shape, size].join(); let o = logos.get(key); if (o) return o;
  const c = mk(24, 24), x = cx2(c); const f = (col, ins) => { x.fillStyle = col; for (let j = ins; j < 24 - ins; j++) { let w; const t = (j - ins + .5) / (24 - 2 * ins); const half = 12 - ins; switch (team.shape) { case 1: w = t < .55 ? half : half * Math.sqrt(Math.max(0, 1 - Math.pow((t - .55) / .45, 2))) * .98 + .5; break; case 2: w = half * (1 - Math.abs(t - .5) * 1.0) * 1.25; w = Math.min(half, w); break; case 3: w = half - (j < ins + 2 || j > 21 - ins ? 1 : 0); break; default: w = half * Math.sqrt(Math.max(0, 1 - Math.pow(t * 2 - 1, 2))) + .3; } w = Math.round(w); x.fillRect(12 - w, j, w * 2, 1); } };
  f('#17151c', 0); f(team.c2, 1); f(team.c1, 3);
  const ink = colorGap(team.c1, team.c2) > 160 ? team.c2 : lum(team.c1) > .55 ? '#17151c' : '#ffffff', ic = ICONS[team.icon] || ICONS.cheese; x.fillStyle = shade(team.c1, -.45); ic.forEach((r, j) => [...r].forEach((q, i) => q === '#' && x.fillRect(6 + i + 1, 6 + j + 1, 1, 1))); x.fillStyle = ink; ic.forEach((r, j) => [...r].forEach((q, i) => q === '#' && x.fillRect(6 + i, 6 + j, 1, 1)));
  if (size !== 24) { const d = mk(size, size); cx2(d).drawImage(c, 0, 0, size, size); o = d; } else o = c; logos.set(key, o); return o;
}

// ---------- faces for the management screens ----------
export function face(p, col = '#888', S = 24) {
  const c = mk(S, S), x = cx2(c), r = makeRng((p.look || 1) * 7919 + 13), skin = SKIN[(p.look || 0) & 3], sd = shade(skin, -.2); const hair = r.pick(['#2a1c14', '#4a2e1b', '#7a4a23', '#c99a4b', '#a8431f', '#16141a']); const old = p.age > 33; const H = old && r() < .5 ? '#9b9894' : hair;
  const q = (a, b, w, h, k) => { x.fillStyle = k; x.fillRect(a, b, w, h); };
  q(4, 19, 16, 5, col); q(3, 21, 18, 3, col); q(9, 16, 6, 4, sd); q(7, 5, 10, 12, skin); q(6, 9, 1, 4, skin); q(17, 9, 1, 4, skin); q(15, 6, 2, 11, sd); q(8, 17, 8, 1, sd);
  const st = r.int(0, 4); if (st !== 4) { q(6, 3, 12, 3, H); q(7, 2, 10, 1, H); if (st > 0) { q(6, 5, 1, 5, H); q(17, 5, 1, 5, H); } if (st === 2) { q(5, 6, 2, 11, H); q(17, 6, 2, 11, H); } if (st === 3) q(7, 6, 6, 1, H); } else q(7, 4, 10, 1, sd);
  q(9, 9, 2, 1, H); q(13, 9, 2, 1, H); q(9, 10, 2, 2, '#fff'); q(13, 10, 2, 2, '#fff'); const e = r.pick(['#2c4a7a', '#3b2a1a', '#2f5a3a']); q(10, 10, 1, 2, e); q(13, 10, 1, 2, e); q(11, 12, 2, 2, sd);
  const b = r.int(0, 4); if (b === 1) q(8, 14, 8, 3, H); if (b === 1 || b === 2) q(9, 13, 6, 1, H); if (b === 3) { q(7, 13, 10, 5, H); q(8, 18, 8, 1, H); } const mo = r.int(0, 2); q(10, 15, 4, 1, b === 3 || b === 1 ? '#e9d9d0' : '#8a3b32'); if (mo === 0) q(11, 15, 1, 1, '#17151c'); if (r() < .15) q(8, 12, 2, 1, '#b34a3c');
  return c;
}

// ---------- rink ----------
export const RM = { x: 78, top: 74, bot: 44 };   // margin around the ice in the pre-drawn image
export function buildRink(home, away, crowd = 1) {
  const W = R.L * 2 + RM.x * 2, H = R.W * 2 + RM.top + RM.bot, c = mk(W, H), x = cx2(c), CX = RM.x + R.L, CY = RM.top + R.W, rn = makeRng(home.abbr.charCodeAt(0) * 91 + home.abbr.charCodeAt(1));
  x.fillStyle = '#241d2b'; x.fillRect(0, 0, W, H);
  for (let j = 0; j < H; j += 9) for (let i = (j / 9 % 2) * 4 - 4; i < W; i += 8) { const v = rn(); x.fillStyle = v < .5 ? '#2c2434' : '#332a3d'; x.fillRect(i, j, 7, 8); if (v < crowd * .8) { x.fillStyle = shade([home.c1, home.c2, '#8a7f9a', away.c1, '#b5654a'][v * 997 % 5 | 0], -.5); x.fillRect(i + 1, j + 4, 5, 4); x.fillStyle = shade(SKIN[v * 613 % 4 | 0], -.45); x.fillRect(i + 2, j + 1, 3, 3); } }
  const path = (k, dy = 0) => { x.beginPath(); x.roundRect(CX - R.L - k, CY - R.W - k + dy, (R.L + k) * 2, (R.W + k) * 2, R.C + k); };
  path(0); x.save(); x.clip();
  x.fillStyle = '#e6eff5'; x.fillRect(0, 0, W, H);
  for (let i = 0; i < 2600; i++) { x.fillStyle = rn() < .5 ? '#dbe7ef' : '#f3f8fb'; const w = rn.int(2, 14); x.fillRect(CX + rn.range(-R.L, R.L) | 0, CY + rn.range(-R.W, R.W) | 0, w, 1); }
  // reflected arena lights
  for (let i = -3; i <= 3; i++) for (const s of [-1, 1]) { x.fillStyle = 'rgba(255,255,255,.35)'; for (let k = 0; k < 6; k++) x.fillRect(CX + i * 92 - 22 + k * 3, CY + s * 46 - 6 + k * 2, 44 - k * 6, 1); }
  const RED = '#d2343f', BLU = '#2d62c4';
  const V = (u, w, col) => { x.fillStyle = col; x.fillRect(Math.round(CX + u - w / 2), CY - R.W, w, R.W * 2); };
  V(-R.GL, 2, RED); V(R.GL, 2, RED); V(-R.BLUE, 6, BLU); V(R.BLUE, 6, BLU); V(0, 6, RED); x.fillStyle = '#f3f8fb'; for (let y = -R.W + 4; y < R.W; y += 12) x.fillRect(CX - 1, CY + y, 2, 5);
  const ring = (u, v, rad, col, w = 2) => { x.fillStyle = col; const n = Math.ceil(rad * 7); for (let i = 0; i < n; i++) { const a = i / n * 6.2832; x.fillRect(Math.round(CX + u + Math.cos(a) * rad), Math.round(CY + v + Math.sin(a) * rad), w, w); } };
  const disc = (u, v, rad, col) => { x.fillStyle = col; for (let j = -rad; j <= rad; j++) { const w = Math.round(Math.sqrt(rad * rad - j * j)); x.fillRect(CX + u - w, CY + v + j, w * 2 + 1, 1); } };
  disc(0, 0, 33, '#f1f6fa'); ring(0, 0, 34, BLU);
  const L = logo(home); x.globalAlpha = .92; x.drawImage(L, CX - 24, CY - 24, 48, 48); x.globalAlpha = 1;
  for (const s of [-1, 1]) for (const t of [-1, 1]) { const u = s * R.DOTX, v = t * R.DOTY; ring(u, v, 32, RED); disc(u, v, 4, RED); for (const e of [-1, 1]) { x.fillStyle = RED; x.fillRect(CX + u + e * 9 - 4, CY + v - 9, 9, 1); x.fillRect(CX + u + e * 9 - 4, CY + v + 8, 9, 1); x.fillRect(CX + u + e * 5 - (e < 0 ? 0 : 0), CY + v - 14, 1, 6); x.fillRect(CX + u + e * 5, CY + v + 8, 1, 6); x.fillRect(CX + u - 6, CY + v + e * 33 - (e < 0 ? 5 : 0), 1, 6); x.fillRect(CX + u + 6, CY + v + e * 33 - (e < 0 ? 5 : 0), 1, 6); } disc(s * (R.BLUE - 18), v, 3, RED); }
  for (const s of [-1, 1]) { x.fillStyle = '#8fc7ea'; for (let j = -24; j <= 24; j++) { const w = Math.round(26 * Math.sqrt(1 - (j / 25) ** 2)); x.fillRect(s > 0 ? CX + R.GL - w : CX - R.GL + 1, CY + j, w, 1); } x.fillStyle = RED; for (let j = -25; j <= 25; j++) { const w = Math.round(26 * Math.sqrt(Math.max(0, 1 - (j / 25.5) ** 2))); x.fillRect(s > 0 ? CX + R.GL - w - 1 : CX - R.GL + w, CY + j, 2, 1); } x.fillStyle = RED; x.fillRect(CX + s * R.GL - (s < 0 ? 0 : 1), CY - 25, 2, 50); for (const t of [-1, 1]) for (let k = 0; k < R.L - R.GL; k++) x.fillRect(CX + s * (R.GL + k), Math.round(CY + t * (30 + k * .25)), 1, 1); }
  x.restore();
  // boards: a tall far wall with ads, a thin near wall
  const ads = [['CHEDDAR\'S', '#ffb52e', '#3a2410'], ['ZAMBRONI PIZZA', '#c8323c', '#ffffff'], ['MOOSE JAW TIRE', '#1f6b4f', '#ffffff'], ['ICY POP', '#3aa7dc', '#0f2740'], ['PUCK STOP CAFE', '#ffffff', '#c8323c'], ['BIG RED BARN', '#8f2a2a', '#ffe9b0'], ['STICK TAPE CO', '#22252e', '#ffffff']];
  // stands
  for (let row = 0; row < 7; row++) { x.fillStyle = row % 2 ? '#2c2434' : '#332a3d'; x.fillRect(0, RM.top - 22 - row * 9, W, 9); }
  const f2 = mk(W, RM.top), y2 = cx2(f2), f1 = mk(W, RM.top), y1 = cx2(f1);
  const cols = [home.c1, home.c1, home.c2, home.c1, away.c1, '#d8d2c8', '#6b5a7a', '#3f6a8a', '#9a4a42'];
  for (let row = 6; row >= 0; row--) for (let u = -3 + (row % 2) * 3; u < W; u += 7) { if (rn() > .5 + crowd * .47) continue; const y = RM.top - 28 - row * 9 + 3, k = rn.pick(cols), s = rn.pick(SKIN), hd = rn.pick(['#2a1c14', '#6a4326', '#c99a4b', home.c1, home.c2]); const person = (g, up) => { g.fillStyle = shade(k, -.12 - row * .05); g.fillRect(u, y + 5 - up, 6, 6 + up); g.fillStyle = shade(s, -.05 - row * .05); g.fillRect(u + 1, y + 1 - up, 4, 4); g.fillStyle = shade(hd, -.1); g.fillRect(u + 1, y - up, 4, 2); if (up) { g.fillStyle = shade(k, -.12); g.fillRect(u - 1, y - 1 - up, 1, 6); g.fillRect(u + 6, y - 1 - up, 1, 6); } }; person(y1, 0); person(y2, rn() < .65 ? 3 : 1); }
  // far boards (drawn along the curved outline by stacking offset paths)
  x.save(); x.beginPath(); x.rect(0, 0, W, CY + 30); x.clip(); x.lineWidth = 2;
  for (let k = 13; k >= 0; k--) { path(2, -k); x.strokeStyle = k === 13 ? '#c5402f' : k < 3 ? '#f2c230' : '#f4f5f7'; x.stroke(); }
  let ax = CX - R.L + R.C + 4, i = rn.int(0, 6); while (ax < CX + R.L - R.C - 60) { const a = ads[i++ % ads.length], w = a[0].length * 8 + 12; if (ax + w > CX + R.L - R.C) break; x.fillStyle = a[1]; x.fillRect(ax, CY - R.W - 14, w, 10); text(x, a[0], ax + 6, CY - R.W - 13, a[2]); ax += w + 10; }
  x.restore();
  // side/near boards
  x.save(); x.beginPath(); x.rect(0, CY + 28, W, H); x.clip(); x.lineWidth = 2; for (let k = 0; k < 9; k++) { path(2, k); x.strokeStyle = k === 0 ? '#ffffff' : k < 2 ? '#c5402f' : k > 6 ? '#b8bcc6' : '#e4e6ea'; x.stroke(); } x.restore();
  // benches behind the far glass
  for (const s of [-1, 1]) { x.fillStyle = '#17151c'; x.fillRect(CX + s * 70 - 48, RM.top - 23, 96, 8); }
  return { ice: c, f1, f2, W, H, CX, CY };
}
export function drawNet(x, X, Y, s, back) {   // s = +1 right end, -1 left end; back part first, then the front bar
  const g = R.GM, d = R.ND, h = 13; X = Math.round(X); Y = Math.round(Y);
  if (back) { x.fillStyle = 'rgba(30,40,60,.18)'; x.fillRect(s > 0 ? X : X - d, Y - g, d + 1, g * 2); x.fillStyle = 'rgba(255,255,255,.75)'; for (let i = 0; i <= d; i += 3) x.fillRect(X + s * i, Y - g - h + Math.round(i * .45), 1, g * 2 + h - Math.round(i * .45)); for (let j = -g - h + 4; j <= g; j += 3) x.fillRect(s > 0 ? X : X - d, Y + j, d, 1); x.fillStyle = '#d2343f'; x.fillRect(X + s * d - (s < 0 ? 0 : 1), Y - g - 6, 2, g * 2 + 6); x.fillRect(X - 1, Y - g - h, 2, h); x.fillRect(s > 0 ? X : X - d, Y - g - h + 3, d, 1); }
  else { x.fillStyle = '#e8414d'; x.fillRect(X - 1, Y + g - h, 2, h); x.fillStyle = '#ff6a72'; x.fillRect(X - 1, Y - g - h, 2, g * 2); x.fillStyle = '#d2343f'; x.fillRect(s > 0 ? X : X - d, Y + g - 1, d, 2); }
}
