import { deg, tn, clamp } from '../core/math.js';
import { tex, chargeDisk, drawFieldLinesM, mixHex } from '../core/manim.js';
import { uq } from '../core/units.js';
import { Stage, brace, formula, C, CT, symVal } from '../core/annot.js';
import { traceLine } from '../core/electric.js';
import { miniPlot } from '../core/rays.js';
import { camera3d, background3d, orbit3d } from '../core/view3d.js';
import * as m3 from '../core/manim3d.js';
import { extractContours } from './surfaces-math.js';
import { KN, potPoints, fieldPoints, scaleAt, energy, pathAt, workAlong, potCap, sphereAt, gridOf } from './potential-phys.js';
import { drawRadial, drawNormal, derivations } from './potential-derive.js';

const stage = new Stage();
let deriving = null, warm = 0;

const is = s => p => p.scene === s;
const isP = is('points'), isW = is('work'), isC = is('cap'), isS = is('sphere');
// Un colore per ogni grandezza, uguale sulla scena e nelle formule. Rosso e blu restano al segno (di q e di V).
const K = { V: 'tension', E: 'friction', L: 'normal', F: 'applied' };
const T = s => `\\text{${s}}`;
const volt = v => uq('V', v, Math.abs(v) < 10 && Math.abs(v) > 1e-9 ? 1 : 0), vm = e => uq('V/m', e, 0), cm = v => uq('cm', v * 100, 1);
const micro = j => uq('µJ', j * 1e6, 2);
const near = (a, b, e = 1e-9) => Math.abs(a - b) < e;

const START = {   // valori di partenza di ogni situazione (posizioni in cm)
  points: { n: '2', q1: 5, q2: -5, q3: 5, x1: -15, y1: 0, x2: 15, y2: 0, x3: 0, y3: 17, xp: 5, yp: 12, step: 100 },
  work: { n: '1', q1: 5, q2: -5, q3: 5, x1: -10, y1: 0, x2: 15, y2: 0, x3: 0, y3: 17, xa: 0, ya: 0, xb: 25, yb: 0, xm: 12, ym: 15, q0: 1, step: 100 },
  cap: { U: 400, d: 10, xc: -2, step: 50 },
  sphere: { kind: 'cond', Q: 5, R: 10, r: 16, step: 50 },
};
function sync(p) { if (p.forScene !== p.scene) Object.assign(p, START[p.scene], { forScene: p.scene }); }

const chargesOf = p => [1, 2, 3].slice(0, +p.n).map(k => ({ q: p['q' + k], x: p['x' + k] / 100, y: p['y' + k] / 100, k }));
const S_ANG = 10 * deg;   // direzione in cui si legge la sfera
const PLATE = 0.105;       // semialtezza delle armature (m)

// Potenziale della situazione come funzione del piano, e il valore oltre cui non si disegnano più linee.
function model(p) {
  if (isC(p)) return { V: x => potCap(p.U, p.d / 100, x), cap: Math.abs(p.U), cs: [] };
  if (isS(p)) { const R = p.R / 100; return { V: (x, y) => sphereAt(p.kind, p.Q, R, Math.hypot(x, y)).V, cap: Math.abs(sphereAt(p.kind, p.Q, R, 0).V), cs: [] }; }
  // Tetto: il potenziale a pochi centimetri dalla carica più forte, contando anche le altre.
  const cs = chargesOf(p), top = r => Math.max(5, ...cs.filter(c => c.q).map(c => Math.abs(potPoints(cs, c.x + r, c.y))));
  return { V: (x, y) => potPoints(cs, x, y), cap: Math.min(top(0.045), 26 * p.step), cap3: top(0.034), cs };
}

/* ---------------- Linee di livello e colori ---------------- */

const mem = { key: '', grid: null, lines: [], heat: null, k3: '', g3: null, l3: [] };
const sigOf = p => [p.scene, p.n, p.q1, p.q2, p.q3, p.x1, p.y1, p.x2, p.y2, p.x3, p.y3, p.step, p.U, p.d, p.kind, p.Q, p.R].join('|');
// Livelli a passo costante di ΔV, zero compreso: dove sono fitti il campo è intenso.
function levelsOf(p, cap) {
  const out = [], n = Math.min(40, Math.floor(cap / p.step - (isC(p) || isS(p) ? 1e-6 : 0)));
  for (let k = -n; k <= n; k++) out.push(k * p.step);
  return out;
}
const tint = (M, v, cap) => (v === 0 ? M.text : mixHex(M.muted, v > 0 ? M.pos : M.neg, 0.55 + 0.45 * Math.min(1, Math.abs(v) / cap)));

function levels2d(P, p, D) {
  const { x0, x1, y0, y1 } = P.cam.bounds(), M = P.M, key = sigOf(p) + [x0, x1, y0, y1].map(v => v.toFixed(3)) + M.dark;
  if (mem.key === key) return;
  const nx = 170, ny = Math.max(60, Math.round(nx * (y1 - y0) / (x1 - x0)));
  const g = gridOf(D.V, x0, x1, y0, y1, nx, ny, D.cap * 1.5 + 1);
  mem.key = key; mem.grid = g; mem.lines = extractContours(g, levelsOf(p, D.cap));
  const cv = mem.heat ??= document.createElement('canvas'); cv.width = nx; cv.height = ny;
  const c2 = cv.getContext('2d'), im = c2.createImageData(nx, ny), rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)), pos = rgb(M.pos), neg = rgb(M.neg);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const v = g.z[(ny - 1 - j) * nx + i], c = v >= 0 ? pos : neg, o = 4 * (j * nx + i);
    im.data[o] = c[0]; im.data[o + 1] = c[1]; im.data[o + 2] = c[2];
    im.data[o + 3] = 255 * (M.dark ? 0.42 : 0.34) * Math.min(1, Math.abs(v) / Math.max(1, D.cap)) ** 0.6;
  }
  c2.putImageData(im, 0, 0);
}
function drawMap(P, S, p, D) {
  levels2d(P, p, D);
  const { x0, x1, y0, y1 } = P.cam.bounds(), [a, b] = P.S(x0, y1), [c, d] = P.S(x1, y0), { ctx } = P, M = P.M, g = S.grow('map', 0.8);
  if (p.showMap) { ctx.save(); ctx.globalAlpha = g; ctx.imageSmoothingEnabled = true; ctx.drawImage(mem.heat, a, b, c - a, d - b); ctx.restore(); }
}
// Una linea chiusa più piccola del disegno della carica non serve: si salta.
const big = (P, poly) => { let a = Infinity, b = -Infinity; for (const q of poly) { a = Math.min(a, q[0]); b = Math.max(b, q[0]); } let c = Infinity, d = -Infinity; for (const q of poly) { c = Math.min(c, q[1]); d = Math.max(d, q[1]); } return Math.hypot(b - a, d - c) * P.cam.scale > 62; };
function drawLevels(P, S, p, D) {
  if (!p.showEq) return;
  const M = P.M, g = S.grow('lev', 0.9, 0.2), used = [], A = area(P), many = mem.lines.length > 26;
  for (const L of mem.lines) for (const poly of L.polylines) {
    if (poly.length < 2 || !big(P, poly)) continue;
    P.line(poly, { color: tint(M, L.level, D.cap), width: L.level === 0 ? 2.2 : 1.5, alpha: (L.level === 0 ? 0.95 : 0.8) * g });
  }
  // Etichette: sul punto più alto di ogni linea che resta nell'area libera, senza ammucchiarle.
  for (const L of [...mem.lines].sort((a, b) => Math.abs(a.level) - Math.abs(b.level))) {
    if (many && Math.round(L.level / p.step) % 2) continue;
    for (const poly of L.polylines) {
      if (poly.length < 6 || !big(P, poly)) continue;
      let best = null;
      for (let i = 0; i < poly.length; i += 3) { const [x, y] = P.S(...poly[i]); if (x > A.l + 180 && x < A.r - 30 && y > A.clear + 8 && y < A.b - 90 && (!best || y < best[1])) best = [x, y]; }
      if (!best || used.some(u => Math.abs(u[0] - best[0]) < 46 && Math.abs(u[1] - best[1]) < 30)) continue;
      used.push(best);
      tex(P, best[0], best[1], volt(L.level), { size: 11, color: tint(M, L.level, D.cap), halo: M.bg, alpha: g });
    }
  }
}
const area = P => { const q = P.cam.padFn?.() ?? { top: 76, right: 24, bottom: 72, left: 24 }; return { l: q.left, r: P.cam.w - q.right, t: q.top, b: P.cam.h - q.bottom, clear: q.top + 60 }; };

/* ---------------- Linee di campo ---------------- */

const fl = { key: '', lines: [] };
function drawLines(P, S, p, cs) {
  if (!p.showE) return;
  const { x0, x1, y0, y1 } = P.cam.bounds(), w = x1 - x0, key = sigOf(p) + x0.toFixed(2) + y0.toFixed(2) + w.toFixed(2);
  const F = (x, y) => fieldPoints(cs, x, y);
  if (fl.key !== key) {
    fl.key = key; fl.lines = [];
    const box = [x0 - w, y0 - w, x1 + w, y1 + w], live = cs.filter(c => c.q), top = Math.max(1, ...live.map(c => Math.abs(c.q))), sum = live.reduce((a, c) => a + c.q, 0);
    // Si parte dalle cariche del segno prevalente; dalle altre si tengono solo le linee che vengono da lontano.
    for (const c of live) {
      const main = sum === 0 ? c.q > 0 : Math.sign(c.q) === Math.sign(sum), dir = Math.sign(c.q), n = Math.max(4, Math.round(16 * Math.abs(c.q) / top));
      for (let i = 0; i < n; i++) {
        const a = (i + 0.5) / n * 2 * Math.PI; let hit = false;
        const pts = traceLine(F, c.x + 0.012 * Math.cos(a), c.y + 0.012 * Math.sin(a), dir, { box, max: 900,
          step: (x, y) => Math.min(0.02, 0.12 * Math.min(...live.map(o => Math.hypot(x - o.x, y - o.y))) + 0.0012),
          // Ci si ferma anche dove il campo si annulla: lì la direzione non è definita.
          stop: (x, y, k) => (k > 6 && Math.hypot(...F(x, y)) < 0.03 * scaleAt(live, x, y).e) || (hit = k > 6 && live.some(o => o.q * c.q < 0 && Math.hypot(x - o.x, y - o.y) < 0.011)) });
        if (main || !hit) fl.lines.push({ pts, dir });
      }
    }
  }
  const E0 = KN * Math.max(1, ...cs.map(c => Math.abs(c.q)));
  drawFieldLinesM(P, fl.lines, P.M, { mag: (x, y) => Math.hypot(...F(x, y)), lo: E0 / 0.16, hi: E0 / 0.0025, width: 1.4, alpha: 0.6, ramp: Array(5).fill(P.M.vec[K.E]), progress: () => S.grow('fl', 1.1, 0.4) });
}

/* ---------------- Oggetti ---------------- */

const rad = q => 12 + 0.6 * Math.abs(q);
function drawCharges(P, cs, ui) {
  for (const c of cs) {
    const [a, b] = P.S(c.x, c.y), r = rad(c.q);
    if (c.q) chargeDisk(P.ctx, a, b, r, c.q > 0 ? 1 : 0, P.M, ui.active === 'q' + c.k); else P.circle(c.x, c.y, r, { stroke: P.M.muted, width: 2 });
    if (cs.length > 1) tex(P, a, b + r + 13, `q_${c.k}`, { size: 14, color: P.M.text, halo: P.M.bg });
  }
}
// Linea equipotenziale che passa per un punto: in viola, il colore di V.
function levelThrough(P, S, D, v, key) {
  for (const L of extractContours(mem.grid, [v])) for (const poly of L.polylines) if (poly.length > 1) P.line(poly, { color: K.V, width: 3, alpha: 0.95 * S.grow(key, 0.6) });
}
function dotLabel(P, x, y, lab, { dx = 12, dy = -16, align = 'left', color = P.M.text } = {}) {
  const [a, b] = P.S(x, y);
  P.circle(x, y, 6, { fill: color, stroke: P.M.bg, width: 2 });
  formula(P, a + dx, b + dy, lab, { size: 15, color, align });
}

/* ---------------- 1 · Cariche puntiformi ---------------- */

function drawPoints(P, S, p, ui) {
  const M = S.M, D = model(p), x = p.xp / 100, y = p.yp / 100, V = potPoints(D.cs, x, y), [ex, ey] = fieldPoints(D.cs, x, y), E = Math.hypot(ex, ey), sc = P.cam.scale;
  drawMap(P, S, p, D); drawLines(P, S, p, D.cs); drawLevels(P, S, p, D);
  const flat = E < 0.02 * scaleAt(D.cs, x, y).e;
  if (Math.abs(V) < D.cap * 1.5 && !flat) levelThrough(P, S, D, V, 'vp');
  if (!flat) {
    // Il vettore E è perpendicolare alla linea viola: l'angolo retto lo segna.
    const ux = ex / E, uy = ey / E, len = clamp(26 + 16 * Math.log10(1 + E / 100), 30, 90) / sc, k = 9 / sc;
    P.line([[x + ux * k, y + uy * k], [x + (ux - uy) * k, y + (uy + ux) * k], [x - uy * k, y + ux * k]], { color: M.text, width: 1.5 });
    P.arrow(x, y, x + ux * len, y + uy * len, { color: K.E, width: 3.5, key: 'E' });
    const [a, b] = P.S(x + ux * len, y + uy * len);
    formula(P, a + ux * 16, b - uy * 16, '\\vec E', { size: 16, color: M.vec[K.E] });
  }
  drawCharges(P, D.cs, ui);
  dotLabel(P, x, y, symVal(P, 'V', volt(V)), { color: M.vec[K.V], dx: ex > 0 && !flat ? -14 : 14, align: ex > 0 && !flat ? 'right' : 'left', dy: ey > 0 ? 18 : -18 });
  P.handle(x, y, ui.active === 'P');
}

/* ---------------- 2 · Lavoro da A a B ---------------- */

const ends = p => ({ A: [p.xa / 100, p.ya / 100], B: [p.xb / 100, p.yb / 100], M: [p.xm / 100, p.ym / 100] });
function drawWork(P, S, p, ui) {
  const M = S.M, D = model(p), { A, B, M: Q } = ends(p), va = potPoints(D.cs, ...A), vb = potPoints(D.cs, ...B), sc = P.cam.scale;
  drawMap(P, S, p, D); drawLines(P, S, p, D.cs); drawLevels(P, S, p, D);
  if (Math.abs(va) < D.cap * 1.5) levelThrough(P, S, D, va, 'va');
  if (Math.abs(vb) < D.cap * 1.5) levelThrough(P, S, D, vb, 'vb');
  const g = S.grow('path', 0.9, 0.3), pts = [];
  for (let i = 0; i <= 60 * g; i++) pts.push(pathAt(A, Q, B, i / 60));
  P.line([A, [A[0] + (B[0] - A[0]) * g, A[1] + (B[1] - A[1]) * g]], { color: M.text, width: 2.2, dash: [7, 6] });
  if (pts.length > 1) P.line(pts, { color: K.L, width: 3.4 });
  drawCharges(P, D.cs, ui);
  // La carica di prova va avanti e indietro sul percorso, con la forza del campo.
  const t = S.still ? 0.35 : 0.5 - 0.5 * Math.cos(S.R.now * 0.7), z = pathAt(A, Q, B, t), [ex, ey] = fieldPoints(D.cs, ...z), E = Math.hypot(ex, ey);
  if (p.q0 && E > 0) {
    const s = Math.sign(p.q0), len = clamp(26 + 16 * Math.log10(1 + E * Math.abs(p.q0) / 100), 26, 80) / sc, e = [z[0] + s * ex / E * len, z[1] + s * ey / E * len];
    P.arrow(...z, ...e, { color: K.F, width: 3.2, key: 'F' });
    const [a, b] = P.S(...e); tex(P, a + s * ex / E * 14, b - s * ey / E * 14, '\\vec F', { size: 15, color: M.vec[K.F], halo: M.bg });
  }
  { const [a, b] = P.S(...z); if (p.q0) chargeDisk(P.ctx, a, b, 9, p.q0 > 0 ? 1 : 0, M, false, false); }
  dotLabel(P, ...A, 'A', { color: M.vec[K.V], dy: 20, dx: 0, align: 'center' });
  dotLabel(P, ...B, 'B', { color: M.vec[K.V], dy: 20, dx: 0, align: 'center' });
  P.circle(...Q, 5, { fill: M.vec[K.L], stroke: M.bg, width: 2 });
  for (const [id, q] of [['A', A], ['B', B], ['M', Q]]) P.handle(...q, ui.active === id);
}

/* ---------------- 3 · Condensatore piano ---------------- */

function drawCap(P, S, p, ui) {
  const M = S.M, d = p.d / 100, U = p.U, x = p.xc / 100, V = potCap(U, d, x), H = PLATE, g = S.grow('cap', 0.8), { ctx } = P;
  // Mappa solo tra le armature: fuori il campo ideale è nullo.
  if (p.showMap && U) {
    const [a, b] = P.S(-d / 2, H), [c, e] = P.S(d / 2, -H), G = ctx.createLinearGradient(a, 0, c, 0), col = U > 0 ? M.pos : M.neg;
    ctx.save(); G.addColorStop(0, col); G.addColorStop(1, M.bg); ctx.globalAlpha = 0.32 * g; ctx.fillStyle = G; ctx.fillRect(a, b, c - a, e - b); ctx.restore();
  }
  if (p.showE && U) for (let k = -4; k <= 4; k++) {
    const y = k * H / 5, s = Math.sign(U), a = -s * d / 2, b = s * d / 2;
    P.line([[a, y], [a + (b - a) * g, y]], { color: K.E, width: 1.5, alpha: 0.7 });
    const [mx, my] = P.S((b - a) * 0.22 * (k % 2 ? 1 : -1), y); ctx.save(); ctx.fillStyle = M.vec[K.E]; ctx.globalAlpha = g; ctx.beginPath(); ctx.moveTo(mx + 6 * s, my); ctx.lineTo(mx - 5 * s, my - 4.5); ctx.lineTo(mx - 5 * s, my + 4.5); ctx.fill(); ctx.restore();
  }
  if (p.showEq && U) {
    const n = Math.floor(Math.abs(U) / p.step - 1e-6), gap = d / (Math.abs(U) / p.step) * P.cam.scale, sk = Math.max(1, Math.ceil(48 / gap));
    for (let k = 1; k <= n; k++) {
      const v = Math.sign(U) * k * p.step, xv = d * (0.5 - v / U);
      P.line([[xv, -H * g], [xv, H * g]], { color: tint(M, v, Math.abs(U)), width: 1.7, alpha: 0.9 });
      if (k % sk === 0) tex(P, P.S(xv, 0)[0], P.S(0, H)[1] - 13, volt(v), { size: 12, color: tint(M, v, Math.abs(U)), halo: M.bg, alpha: g });
    }
  }
  for (const [s, v] of [[-1, U], [1, 0]]) {
    const [a, b] = P.S(s * d / 2, H), h = 2 * H * P.cam.scale, q = U ? -s * Math.sign(U) : 0;
    ctx.save(); ctx.fillStyle = q ? (q > 0 ? M.pos : M.neg) : M.muted; ctx.fillRect(s < 0 ? a - 9 : a, b, 9, h); ctx.restore();
    for (let k = -4; q && k <= 4; k += 2) tex(P, a + s * 20, P.S(0, k * H / 5)[1], q > 0 ? '+' : '-', { size: 17, color: q > 0 ? M.pos : M.neg, halo: M.bg });
    tex(P, a + s * 34, P.S(0, H)[1] - 12, volt(v), { size: 15, color: M.vec[K.V], align: s < 0 ? 'right' : 'left', halo: M.bg });
  }
  brace(P, [-d / 2, -H], [d / 2, -H], symVal(P, 'd', cm(d)), { side: -1, gap: 6, color: M.text, grow: S.grow('bd', 0.7) });
  P.line([[x, -H], [x, H]], { color: K.V, width: 3 });
  dotLabel(P, x, 0, symVal(P, 'V', volt(V)), { color: M.vec[K.V] });
  P.handle(x, 0, ui.active === 'xc');
  // V(x) sotto le armature: una retta, perché il campo è uniforme.
  const A = area(P), w = 210, left = A.r - w - 40;
  if (left > P.S(d / 2, 0)[0] + 90) miniPlot(P, { left, top: A.b - 170, w, h: 100, x0: 0, x1: p.d, y0: Math.min(0, U), y1: Math.max(1, U, 0), cur: (x + d / 2) * 100, grow: S.grow('plot', 0.8, 0.4),
    curves: [{ f: q => U * (1 - q / p.d), color: M.vec[K.V] }], xLab: 'x', yLab: `\\color{${M.vec[K.V]}}{V(x)}` });
}

/* ---------------- 4 · Sfera carica ---------------- */

function drawSphere(P, S, p, ui) {
  const M = S.M, D = model(p), R = p.R / 100, r = p.r / 100, Z = sphereAt(p.kind, p.Q, R, r), ux = Math.cos(S_ANG), uy = Math.sin(S_ANG), sc = P.cam.scale, col = p.Q >= 0 ? M.pos : M.neg;
  drawMap(P, S, p, D);
  if (p.showE && p.Q) for (let k = 0; k < 16; k++) {
    const a = (k + 0.5) / 16 * 2 * Math.PI, c = [Math.cos(a), Math.sin(a)], s = p.kind === 'cond' ? R : 0.012, e = 0.9, g = S.grow('fl', 1.1, 0.4), m = R + 0.07;
    P.line([[c[0] * s, c[1] * s], [c[0] * (s + (e - s) * g), c[1] * (s + (e - s) * g)]], { color: K.E, width: 1.4, alpha: 0.55 });
    const [x, y] = P.S(c[0] * m, c[1] * m), t = Math.sign(p.Q), { ctx } = P; ctx.save(); ctx.globalAlpha = g; ctx.fillStyle = M.vec[K.E]; ctx.translate(x, y); ctx.rotate(-a); ctx.beginPath(); ctx.moveTo(6 * t, 0); ctx.lineTo(-5 * t, -4.5); ctx.lineTo(-5 * t, 4.5); ctx.fill(); ctx.restore();
  }
  drawLevels(P, S, p, D);
  // Conduttore: carica solo sulla superficie. Isolante: carica in tutto il volume.
  P.circle(0, 0, R * sc, { stroke: col, width: p.kind === 'cond' ? 5 : 2.2 });
  if (p.Q) for (let k = 0; k < (p.kind === 'cond' ? 12 : 19); k++) {
    const a = k * 2.39996, q = p.kind === 'cond' ? [Math.cos(k * Math.PI / 6), Math.sin(k * Math.PI / 6)].map(v => v * (R - 0.011)) : [Math.cos(a), Math.sin(a)].map(v => v * R * 0.9 * Math.sqrt((k + 0.5) / 19));
    tex(P, ...P.S(...q), p.Q > 0 ? '+' : '-', { size: 14, color: col, halo: M.bg });
  }
  P.circle(0, 0, r * sc, { stroke: M.vec[K.V], width: 2.6 });
  const x = r * ux, y = r * uy, E = Math.abs(Z.E);
  P.line([[0, 0], [x, y]], { color: 'muted', width: 1.4, dash: [4, 4] });
  if (E > 0) { const t = Math.sign(p.Q), len = clamp(26 + 16 * Math.log10(1 + E / 100), 30, 80) / sc; P.arrow(x, y, x + t * ux * len, y + t * uy * len, { color: K.E, width: 3.5, key: 'E' }); }
  dotLabel(P, x, y, symVal(P, 'V', volt(Z.V)), { color: M.vec[K.V], dx: 0, align: 'center', dy: -22 });
  P.handle(x, y, ui.active === 'r');
  const A = area(P), h = 96, top = A.b - h - 62, x0 = Math.max(P.S(R, 0)[0] + 62, A.r - 470), w = Math.min(190, (A.r - x0 - 90) / 2), rm = 30;
  if (w > 80) {
    const f = q => sphereAt(p.kind, Math.abs(p.Q) || 1, R, q / 100), s = p.Q < 0 ? -1 : 1, k = p.Q ? 1 : 0, eM = f(p.R + 1e-6).E, vM = f(0).V;
    const o = { top, h, w, x0: 0, x1: rm, cur: p.r, marks: [{ x: p.R, label: 'R', color: M.muted }], xLab: 'r', grow: S.grow('plot', 0.8, 0.4) }, yr = m => (s > 0 ? { y0: 0, y1: m * 1.12 } : { y0: -m * 1.12, y1: 0 });
    // Nel conduttore E salta in R: due curve separate, senza un falso tratto verticale.
    miniPlot(P, { ...o, left: x0, ...yr(eM), curves: [{ f: q => (q < p.R ? s * k * f(q).E : null), color: M.vec[K.E] }, { f: q => (q >= p.R ? s * k * f(q).E : null), color: M.vec[K.E] }], yLab: `\\color{${M.vec[K.E]}}{E(r)}` });
    miniPlot(P, { ...o, left: x0 + w + 62, ...yr(vM), curves: [{ f: q => s * k * f(q).V, color: M.vec[K.V] }], yLab: `\\color{${M.vec[K.V]}}{V(r)}` });
  }
}

/* ---------------- Vista 3D: V come altezza ---------------- */

const BOX = { points: [-0.42, 0.42, -0.3, 0.3], work: [-0.42, 0.42, -0.3, 0.3], cap: [-0.16, 0.16, -PLATE, PLATE], sphere: [-0.32, 0.32, -0.32, 0.32] };
function draw3D(P, V3, p) {
  const M = P.M, D = model(p), [x0, x1, y0, y1] = BOX[p.scene], hgt = (x1 - x0) * (isC(p) ? 0.34 : 0.26), cap = Math.max(1, D.cap3 ?? D.cap), zs = hgt / cap;
  const lift = (x, y) => clamp(D.V(x, y), -cap, cap) * zs, key = sigOf(p) + M.dark;
  if (mem.k3 !== key) {
    const g = gridOf((x, y) => D.V(x, y) * zs, x0, x1, y0, y1, 97, 73, hgt);
    mem.k3 = key; mem.g3 = { ...g, zClip: 10, zLo: -hgt, zHi: hgt }; mem.l3 = extractContours(g, levelsOf(p, cap * 0.999).map(v => v * zs));
  }
  const base = [[x0, y0, 0], [x1, y0, 0], [x1, y1, 0], [x0, y1, 0]], mid = M.dark ? '#6f7480' : '#b9b3a2', gl = m3.is3dActive();
  if (gl) {
    m3.plane(base, { color: M.muted, alpha: 0.1, borderColor: M.muted, borderAlpha: 0.6 });
    m3.surface(mem.g3, { opacity: 0.88, wire: false, ramp: [M.neg, mixHex(mid, M.neg, 0.5), mid, mixHex(mid, M.pos, 0.5), M.pos], cacheKey: key });
  } else V3.poly(P, base, { stroke: M.muted, alpha: 0.4 });
  const line = (pts, o) => (gl ? m3.line(pts, o) : V3.line(P, pts, o));
  if (p.showEq) for (const L of mem.l3) for (const poly of L.polylines) if (poly.length > 1) line(poly.map(([x, y]) => [x, y, L.level + 0.0015]), { color: L.level ? M.text : M.vec[K.V], width: L.level ? 1.3 : 2.6, alpha: L.level ? 0.6 : 1 });
  const at = (x, y, lab, col) => { const [a, b] = V3.S(P, x, y, lift(x, y)); P.ctx.save(); P.ctx.fillStyle = col; P.ctx.strokeStyle = M.bg; P.ctx.lineWidth = 2; P.ctx.beginPath(); P.ctx.arc(a, b, 6, 0, 7); P.ctx.fill(); P.ctx.stroke(); P.ctx.restore(); tex(P, a + 12, b - 14, lab, { size: 15, color: col, align: 'left', halo: M.bg }); };
  for (const c of D.cs) if (c.q) { const [a, b] = V3.S(P, c.x, c.y, lift(c.x, c.y)); chargeDisk(P.ctx, a, b, 11, c.q > 0 ? 1 : 0, M, false, false); }
  const v = M.vec[K.V];
  if (isP(p)) at(p.xp / 100, p.yp / 100, `V=${volt(D.V(p.xp / 100, p.yp / 100))}`, v);
  if (isW(p)) {
    const { A, B, M: Q } = ends(p), up = q => [q[0], q[1], lift(...q) + 0.003], c = [], s = [];
    for (let i = 0; i <= 80; i++) { c.push(up(pathAt(A, Q, B, i / 80))); s.push(up([A[0] + (B[0] - A[0]) * i / 80, A[1] + (B[1] - A[1]) * i / 80])); }
    line(c, { color: M.vec[K.L], width: 3.4 }); line(s, { color: M.text, width: 2.2, dashed: true });
    at(...A, 'A', v); at(...B, 'B', v);
  }
  if (isC(p)) at(p.xc / 100, 0, `V=${volt(D.V(p.xc / 100))}`, v);
  if (isS(p)) at(p.r / 100 * Math.cos(S_ANG), p.r / 100 * Math.sin(S_ANG), `V=${volt(sphereAt(p.kind, p.Q, p.R / 100, p.r / 100).V)}`, v);
}

const DRAW = { points: drawPoints, work: drawWork, cap: drawCap, sphere: drawSphere };

/* ---------------- Esperimento ---------------- */

const pos = (k, v) => ({ key: k, hidden: true, value: v });
const pr = (label, scene, values) => ({ label, values: { scene, forScene: scene, ...START[scene], ...values } });
const twoQ = p => isP(p) || isW(p);

export default {
  id: 'potential',
  title: 'Potenziale ed equipotenziali',
  subtitle: 'Equipotenziali, lavoro del campo, condensatore piano e sfera carica',
  noSim: true,
  keepPanels: ['formulas'],
  gridLabels: false,

  params: [
    { key: 'scene', type: 'select', label: 'Situazione', value: 'points', refit: true, options: [
      { value: 'points', label: 'Cariche puntiformi' }, { value: 'work', label: 'Lavoro da A a B' },
      { value: 'cap', label: 'Condensatore piano' }, { value: 'sphere', label: 'Sfera carica' },
    ] },
    { key: 'forScene', hidden: true, value: 'points' },
    { key: 'n', showIf: twoQ, type: 'select', label: 'Quante cariche', value: '2', options: ['1', '2', '3'].map(v => ({ value: v, label: v })) },
    ...[1, 2, 3].map(k => ({ key: 'q' + k, showIf: p => twoQ(p) && +p.n >= k, label: `Carica q${'₁₂₃'[k - 1]}`, short: `q${'₁₂₃'[k - 1]}`, unit: 'nC', min: -10, max: 10, step: 0.5, value: [5, -5, 5][k - 1], quick: true })),
    { key: 'q0', showIf: isW, label: 'Carica di prova q₀', short: 'q₀', unit: 'nC', min: -5, max: 5, step: 0.5, value: 1, quick: true },
    { key: 'U', showIf: isC, label: 'Differenza di potenziale ΔV', short: 'ΔV', unit: 'V', min: -500, max: 500, step: 10, value: 400, quick: true },
    { key: 'd', showIf: isC, label: 'Distanza tra le armature d', short: 'd', unit: 'cm', min: 4, max: 20, step: 0.5, value: 10, quick: true },
    { key: 'xc', showIf: isC, label: 'Posizione del punto', unit: 'cm', min: -10, max: 10, step: 0.5, value: -2 },
    { key: 'kind', showIf: isS, type: 'select', label: 'Sfera', value: 'cond', options: [{ value: 'cond', label: 'Conduttrice' }, { value: 'ins', label: 'Isolante, carica uniforme' }] },
    { key: 'Q', showIf: isS, label: 'Carica Q', short: 'Q', unit: 'nC', min: -10, max: 10, step: 0.5, value: 5, quick: true },
    { key: 'R', showIf: isS, label: 'Raggio della sfera R', short: 'R', unit: 'cm', min: 4, max: 15, step: 0.5, value: 10, quick: true },
    { key: 'r', showIf: isS, label: 'Distanza dal centro r', short: 'r', unit: 'cm', min: 0, max: 28, step: 0.5, value: 16, quick: true },
    { key: 'step', label: 'Passo tra le linee', short: 'passo', unit: 'V', min: 20, max: 200, step: 10, value: 100, quick: true },
    ...[['x1', -15], ['y1', 0], ['x2', 15], ['y2', 0], ['x3', 0], ['y3', 17], ['xp', 5], ['yp', 12], ['xa', 0], ['ya', 0], ['xb', 25], ['yb', 0], ['xm', 12], ['ym', 15]].map(([k, v]) => pos(k, v)),
    { key: 'showEq', type: 'toggle', label: 'Equipotenziali', icon: 'contours', value: true, live: true },
    { key: 'showE', type: 'toggle', label: 'Linee di campo', icon: 'field', value: true, live: true },
    { key: 'showMap', type: 'toggle', label: 'Colore del potenziale', icon: 'potential', value: true, live: true },
    { key: 'show3d', type: 'toggle', label: 'Vista 3D', icon: 'cube', value: false, live: true },
  ],

  presets: [
    pr('Una carica', 'points', { n: '1', x1: 0, xp: 15, yp: 10 }),
    pr('Dipolo', 'points', {}),
    pr('Dipolo: V = 0 ma E ≠ 0', 'points', { xp: 0, yp: 0 }),
    pr('Due cariche uguali: E = 0 ma V ≠ 0', 'points', { q2: 5, xp: 0, yp: 0 }),
    pr('Energia di tre cariche', 'points', { n: '3', q2: 5, x1: -10, y1: -6, x2: 10, y2: -6, x3: 0, y3: 11.3, xp: 22, yp: 8 }),
    pr('Lavoro: due strade da A a B', 'work', {}),
    pr('Lavoro nullo su un’equipotenziale', 'work', { x1: 0, y1: -5, xa: 20, ya: -5, xb: 0, yb: 15, xm: 14.1, ym: 9.1 }),
    pr('Lavoro nel campo di un dipolo', 'work', { n: '2', x1: -15, x2: 15, xa: -8, ya: 6, xb: 8, yb: 6, xm: 0, ym: 18 }),
    pr('Condensatore piano', 'cap', {}),
    pr('Sfera conduttrice', 'sphere', {}),
    pr('Sfera isolante', 'sphere', { kind: 'ins', r: 6 }),
  ],

  view: p => (p.show3d ? { points: { xmin: -0.5, xmax: 0.5, ymin: -0.35, ymax: 0.31 }, work: { xmin: -0.5, xmax: 0.5, ymin: -0.35, ymax: 0.31 }, cap: { xmin: -0.24, xmax: 0.24, ymin: -0.16, ymax: 0.2 }, sphere: { xmin: -0.44, xmax: 0.44, ymin: -0.33, ymax: 0.29 } } : {
    points: { xmin: -0.42, xmax: 0.42, ymin: -0.22, ymax: 0.26 }, work: { xmin: -0.36, xmax: 0.44, ymin: -0.2, ymax: 0.26 },
    cap: { xmin: -0.26, xmax: 0.34, ymin: -0.16, ymax: 0.19 }, sphere: { xmin: -0.32, xmax: 0.46, ymin: -0.2, ymax: 0.24 },
  })[p.scene],

  init(p) { sync(p); return { t: 0 }; },
  step() {},
  sample: () => ({ t: 0 }),
  graphs: [],

  handles(s, p) {
    if (deriving || p.show3d) return [];
    const h = (id, x, y, r = 28) => ({ id, x, y, r });
    if (isC(p)) return [h('xc', p.xc / 100, 0)];
    if (isS(p)) return [h('r', p.r / 100 * Math.cos(S_ANG), p.r / 100 * Math.sin(S_ANG))];
    const qs = chargesOf(p).map(c => h('q' + c.k, c.x, c.y));
    if (isP(p)) return [h('P', p.xp / 100, p.yp / 100), ...qs];
    const { A, B, M } = ends(p);
    return [h('A', ...A), h('B', ...B), h('M', ...M), ...qs];
  },

  drag(id, wx, wy, p) {
    const c = (v, m) => clamp(Math.round(v * 200) / 2, -m, m), k = { P: 'p', A: 'a', B: 'b', M: 'm' }[id] ?? (/^q\d$/.test(id) ? id[1] : null);
    if (id === 'xc') p.xc = c(wx, p.d / 2);
    else if (id === 'r') p.r = clamp(Math.round((wx * Math.cos(S_ANG) + wy * Math.sin(S_ANG)) * 200) / 2, 0, 28);
    else if (k) { p['x' + k] = c(wx, 38); p['y' + k] = c(wy, 24); }
  },

  mount() { stage.reset(); deriving = null; mem.key = mem.k3 = fl.key = ''; clearTimeout(warm); warm = setTimeout(() => m3.warm3d(), 1500); },
  unmount() { clearTimeout(warm); },
  drawBackground: background3d('potential', { labels: false }),
  orbit: (dx, dy, p) => orbit3d('potential', !!p.show3d, dx, dy),

  draw(P, s, p, ui) {
    const S = stage.begin(P, ui);
    if (!ui.snapshot) deriving = ui.deriving ?? null;
    if (isC(p)) p.xc = clamp(p.xc, -p.d / 2, p.d / 2);
    const V = camera3d(S, 'potential', !!p.show3d && !ui.deriving, -56 * deg, -32 * deg, { up: 'z' });
    if (ui.deriving) {
      const F = { radial: drawRadial, normal: drawNormal }[ui.deriving.id];
      if (F) { F(P, S, ui.deriving.step, area(P), K); return; }
    }
    if ((V.k ?? 0) > 0.001) draw3D(P, V, p); else DRAW[p.scene](P, S, p, ui);
  },

  // Senza simulazione «Annota» sta più in alto: la scritta sale di altrettanto.
  regime(s, p) { const c = this.note(p); return c && { up: document.body.classList.contains('guided') ? 0 : 30, ...c }; },
  note(p) {
    if (isP(p)) {
      const cs = chargesOf(p), x = p.xp / 100, y = p.yp / 100, V = potPoints(cs, x, y), E = Math.hypot(...fieldPoints(cs, x, y)), Z = scaleAt(cs, x, y), w = `V=${volt(V)}\\quad E=${vm(E)}`;
      if (!Z.v) return { key: 'none', title: T('Nessuna carica: niente campo'), why: w };
      const v0 = Math.abs(V) < 0.01 * Z.v, e0 = E < 0.02 * Z.e;
      if (e0 && v0) return { key: 'both', title: T('Campo e potenziale nulli'), why: w };
      if (e0) return { key: 'e0', color: K.E, title: T('Campo nullo, ma il potenziale c’è'), why: w };
      if (v0) return { key: 'v0', color: K.V, title: T('Potenziale nullo, ma il campo c’è'), why: w };
      return V > 0 ? { key: 'pos', color: K.V, title: T('Potenziale positivo'), why: w } : { key: 'neg', color: K.V, title: T('Potenziale negativo'), why: w };
    }
    if (isW(p)) {
      const cs = chargesOf(p), { A, B } = ends(p), va = potPoints(cs, ...A), vb = potPoints(cs, ...B), L = p.q0 * 1e-9 * (va - vb), w = `V_A=${volt(va)}\\quad V_B=${volt(vb)}`;
      if (!p.q0) return { key: 'q0', title: T('Senza carica di prova non c’è lavoro'), why: 'q_0=0' };
      if (Math.abs(va - vb) < 0.004 * (Math.abs(va) + Math.abs(vb)) + 1e-9) return { key: 'zero', color: K.V, title: T('Stesso potenziale: lavoro nullo'), why: w };
      return L > 0 ? { key: 'plus', color: K.L, title: T('Lavoro positivo: il campo spinge verso B'), why: w } : { key: 'minus', color: K.F, title: T('Lavoro negativo: il campo si oppone'), why: w };
    }
    if (isC(p)) return p.U ? { key: 'cap', color: K.E, title: T('Campo uniforme: linee equidistanti'), why: `E=${vm(Math.abs(p.U) / p.d * 100)}` } : { key: 'cap0', title: T('Stesso potenziale: campo nullo'), why: '\\Delta V=0' };
    const r = `r=${cm(p.r / 100)}`, R = `R=${cm(p.R / 100)}`;
    if (near(p.r, p.R)) return { key: 'on', color: K.E, title: T(p.kind === 'cond' ? 'Sulla superficie: qui il campo salta' : 'Sulla superficie: campo massimo'), why: `${r}=R` };
    if (p.r > p.R) return { key: 'out', color: K.V, title: T('Fuori: come una carica puntiforme'), why: `${r}>${R}` };
    return p.kind === 'cond' ? { key: 'inC', color: K.V, title: T('Dentro il conduttore: campo nullo, V costante'), why: `${r}<${R}` } : { key: 'inI', color: K.E, title: T('Dentro la sfera: il campo cresce con r'), why: `${r}<${R}` };
  },

  formulas(s, p) {
    const V = C(K.V, 'V'), E = C(K.E, 'E'), L = C(K.L, 'L');
    if (isC(p)) {
      const d = p.d / 100, e = Math.abs(p.U) / d, x = p.xc / 100 + d / 2;
      return [
        { h: 'Campo tra le armature' }, { key: true, tex: `${E}=\\dfrac{|\\Delta ${V}|}{d}=${vm(e)}` },
        { h: 'Potenziale nel punto' }, { key: true, tex: `${V}(x)=\\Delta V\\left(1-\\dfrac{x}{d}\\right)=${volt(potCap(p.U, d, p.xc / 100))}` },
        { tex: `x=${cm(x)}\\ \\text{ dall’armatura di sinistra}` }, { tex: `\\text{distanza tra due linee: }\\dfrac{${tn(p.step, 0)}\\ \\mathrm{V}}{${E}}=${p.U ? cm(p.step / e) : '\\infty'}` },
      ];
    }
    if (isS(p)) {
      const R = p.R / 100, r = p.r / 100, Z = sphereAt(p.kind, p.Q, R, r), out = r >= R, cond = p.kind === 'cond';
      return [
        { h: out ? 'Fuori dalla sfera' : 'Dentro la sfera' },
        { key: true, tex: out ? `${E}=k\\,\\dfrac{Q}{r^2}=${vm(Z.E)}` : cond ? `${E}=0` : `${E}=k\\,\\dfrac{Q\\,r}{R^3}=${vm(Z.E)}` },
        { key: true, tex: out ? `${V}=k\\,\\dfrac{Q}{r}=${volt(Z.V)}` : cond ? `${V}=k\\,\\dfrac{Q}{R}=${volt(Z.V)}` : `${V}=k\\,\\dfrac{Q\\,(3R^2-r^2)}{2R^3}=${volt(Z.V)}` },
        { h: 'Sulla superficie' }, { tex: `${V}(R)=k\\,\\dfrac{Q}{R}=${volt(sphereAt(p.kind, p.Q, R, R).V)}\\qquad ${E}(R)=${vm(sphereAt(p.kind, p.Q, R, R).E)}` },
      ];
    }
    const cs = chargesOf(p), one = cs.length === 1, vt = one ? `${V}=k\\,\\dfrac{q}{r}` : `${V}=k\\left(${cs.map(c => `\\dfrac{q_${c.k}}{r_${c.k}}`).join('+')}\\right)`;
    if (isW(p)) {
      const { A, B, M } = ends(p), va = potPoints(cs, ...A), vb = potPoints(cs, ...B), F = (x, y) => fieldPoints(cs, x, y), q = p.q0;
      const s1 = workAlong(F, t => pathAt(A, M, B, t), q), s2 = workAlong(F, t => [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t], q), hit = Math.abs(s2 - q * 1e-9 * (va - vb)) > 1e-3 * Math.abs(s1) + 1e-12;
      return [
        { h: 'Lavoro del campo da A a B' }, { key: true, tex: `${L}=q_0\\,(${C(K.V, 'V_A')}-${C(K.V, 'V_B')})=${micro(q * 1e-9 * (va - vb))}` },
        { h: 'Sommando F·Δs lungo la strada' }, { key: true, tex: `${C(K.L, 'L_{\\text{curva}}')}=${micro(s1)}` },
        { key: true, tex: hit ? `L_{\\text{retta}}:\\ \\text{passa su una carica}` : `L_{\\text{retta}}=${micro(s2)}` },
        { h: 'Potenziali' }, { tex: vt }, { tex: `${C(K.V, 'V_A')}=${volt(va)}\\qquad ${C(K.V, 'V_B')}=${volt(vb)}` },
      ];
    }
    const x = p.xp / 100, y = p.yp / 100, v = potPoints(cs, x, y), e = Math.hypot(...fieldPoints(cs, x, y)), names = cs.length === 2 ? 'k\\,\\dfrac{q_1q_2}{r_{12}}' : 'k\\left(\\dfrac{q_1q_2}{r_{12}}+\\dfrac{q_1q_3}{r_{13}}+\\dfrac{q_2q_3}{r_{23}}\\right)';
    return [
      { h: 'Potenziale nel punto' }, { key: true, tex: vt }, { tex: `${V}=${volt(v)}` },
      { tex: cs.map(c => `r_${c.k}=${cm(Math.hypot(x - c.x, y - c.y))}`).join('\\quad ') },
      { h: 'Campo nel punto' }, { tex: `${C(K.E, '|\\vec E|')}=${vm(e)}` }, { tex: `${C(K.E, '\\vec E')}=-\\nabla ${V}\\ \\text{: perpendicolare all’equipotenziale}` },
      !one && { h: 'Energia del sistema di cariche' }, !one && { tex: `U=${names}` }, !one && { key: true, tex: `U_{\\text{sistema}}=${micro(energy(cs))}` },
    ].filter(Boolean);
  },

  derivation: () => derivations(K, CT),

  theory: `
<h2>Potenziale ed equipotenziali</h2>
<p>La forza elettrica è <b>conservativa</b>: il lavoro che compie su una carica $q_0$ dipende solo dal punto di partenza e da quello di arrivo. Si può quindi dare a ogni punto un numero, il <b>potenziale</b>:</p>
$$L_{AB} = q_0\\,(V_A - V_B) \\qquad V = k\\,\\frac{q}{r}$$
<p>$V$ si misura in volt (1 V = 1 J/C) e vale zero all'infinito. È uno <b>scalare</b> con il segno della carica: con più cariche i potenziali si sommano come numeri, non come vettori.</p>

<h3>Le linee equipotenziali</h3>
<p>Uniscono i punti con lo stesso potenziale. Qui sono disegnate a passo costante, per esempio ogni 100 V: dove sono <b>fitte</b> il potenziale cambia in fretta e il campo è <b>intenso</b>.</p>
$$\\vec E = -\\nabla V$$
<p>Il campo è sempre <b>perpendicolare</b> alle equipotenziali e punta verso i potenziali più bassi. Muovendosi lungo una di esse il lavoro è nullo.</p>
<div class="box"><b>Attenzione:</b> campo nullo e potenziale nullo sono cose diverse. A metà tra due cariche uguali $E = 0$ ma $V \\ne 0$; a metà di un dipolo $V = 0$ ma $E \\ne 0$.</div>
<p>In tre dimensioni le equipotenziali sono <b>superfici</b>: sulla scena se ne vede il taglio con il piano delle cariche. Vicino a una carica $V$ cresce senza limite, quindi le ultime linee non si disegnano.</p>

<h3>Vista 3D</h3>
<p>L'altezza è il potenziale: le cariche positive sono montagne, le negative buche. Una carica positiva libera «rotola» verso il basso. Le cime sono tagliate, perché sarebbero infinite.</p>

<h3>Energia di un sistema di cariche</h3>
<p>È il lavoro necessario per portare le cariche dall'infinito alle loro posizioni. Si conta una volta ogni coppia:</p>
$$U = k\\,\\frac{q_1 q_2}{r_{12}} + k\\,\\frac{q_1 q_3}{r_{13}} + k\\,\\frac{q_2 q_3}{r_{23}}$$

<h3>Condensatore piano</h3>
<p>Tra le armature il campo è uniforme, quindi $V$ scende in linea retta e le equipotenziali sono equidistanti:</p>
$$E = \\frac{\\Delta V}{d}$$
<p>Si trascurano gli effetti ai bordi: il campo vero esce un poco dalle armature.</p>

<h3>Sfera carica</h3>
<p>Fuori, ogni sfera carica si comporta come una carica puntiforme nel centro. Dentro dipende dal materiale:</p>
<ul>
  <li><b>Conduttore</b>: la carica sta sulla superficie, $E = 0$ e $V = kQ/R$ in tutto il volume.</li>
  <li><b>Isolante</b> con carica uniforme: $E = kQr/R^3$ cresce con $r$ e $V = kQ(3R^2 - r^2)/(2R^3)$.</li>
</ul>
<p>Il potenziale non salta mai, nemmeno dove salta il campo.</p>

<h3>Prova con la simulazione</h3>
<ol>
  <li>Trascina il punto viola attorno a una carica: la freccia del campo resta perpendicolare alla sua equipotenziale.</li>
  <li>In «Lavoro da A a B» sposta il punto verde: la strada cambia, il lavoro no.</li>
  <li>Nel condensatore avvicina le armature: le linee si stringono e il campo cresce.</li>
</ol>

<h3>Esercizi</h3>
<details><summary>1. Quanto vale il potenziale a 15 cm da una carica di 5 nC?</summary>
<p>$V = 9 \\cdot 10^9 \\cdot 5 \\cdot 10^{-9}/0{,}15 \\approx 300$ V.</p></details>
<details><summary>2. Una carica di 1 nC va da 10 cm a 35 cm da una carica di 5 nC. Che lavoro compie il campo?</summary>
<p>$V_A \\approx 449$ V, $V_B \\approx 128$ V. $L = 10^{-9} \\cdot (449 - 128) \\approx 0{,}32$ µJ, qualunque sia la strada.</p></details>
<details><summary>3. Tra due armature distanti 10 cm ci sono 400 V. Quanto vale il campo? E il potenziale a 3 cm dalla positiva?</summary>
<p>$E = 400/0{,}10 = 4000$ V/m. $V = 400 \\cdot (1 - 3/10) = 280$ V.</p></details>
<details><summary>4. Due cariche da +5 nC e −5 nC distano 30 cm. Quanto valgono $V$ ed $E$ nel punto medio?</summary>
<p>$V = 0$. I due campi hanno lo stesso verso: $E = 2 \\cdot 9 \\cdot 10^9 \\cdot 5 \\cdot 10^{-9}/0{,}15^2 \\approx 4000$ V/m.</p></details>
<details><summary>5. Tre cariche da 5 nC stanno ai vertici di un triangolo equilatero di lato 20 cm. Qual è l'energia del sistema?</summary>
<p>Tre coppie uguali: $U = 3 \\cdot 9 \\cdot 10^9 \\cdot (5 \\cdot 10^{-9})^2/0{,}20 \\approx 3{,}4$ µJ.</p></details>
`,
};
