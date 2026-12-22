// Modulo «Numeri complessi» (Matematica, dopo le serie di Taylor).
// Ogni situazione si apre sul CASO GENERALE (gen: lettere al posto dei numeri); gli esempi numerici stanno nel menu dei casi.
// Situazioni e sottoscene (pl, pr, ek nascosti: li scelgono i casi):
//   plane — pl: 'num' z = a + bi, punto e freccia, con modulo e angolo · 'sum' somma con w · 'conj' coniugato
//   prod  — z·w: stesso triangolo di 0, 1, w, girato e ingrandito (twice, solo in lezione: due volte lo stesso giro)
//   roots — pr: 'pow' potenze di z · 'root' radici ennesime di w · 'quad' soluzioni di x² + px + q = 0
//   exp   — ek: 'move' il moto z = e^{(α+iβ)t}, con la velocità · 'series' i termini di e^{iθ} messi in fila
// In prod e roots i numeri sono dati da modulo e angolo (gradi): z = (rz, tz), w = (rw, tw).

import { clamp, tn } from '../core/math.js';
import { palette, drawPlaneGrid, tex, texBox } from '../core/manim.js';
import { Stage, C, CT, angleMark } from '../core/annot.js';
import { sceneStrip, hint } from '../core/strip.js';
import { lab, axes, guided } from './explog.js';

const stage = new Stage();
const T = s => `\\text{${s}}`;
const PI = Math.PI, RAD = PI / 180;
const K = { z: 'vel', w: 'acc', res: 'applied', re: 'friction', im: 'normal', ang: 'tension', v: 'acc' };
const ANGLES = Array.from({ length: 49 }, (_, k) => k * 7.5).filter(a => a % 30 === 0 || a % 45 === 0);
const ARCS = ANGLES.map(a => a * RAD);
const pol = (r, a) => [r * Math.cos(a), r * Math.sin(a)];
const Z = p => pol(p.rz, p.tz * RAD), W = p => pol(p.rw, p.tw * RAD);
const zero = v => Math.abs(v) < 1e-6;

// Numero senza zeri inutili: 10 → 10, 1,50 → 1{,}5.
const num = (v, d = 2) => tn(v, d).replace(/(\{,\}\d*?)0+$/, '$1').replace(/\{,\}$/, '');
// a + bi in TeX, senza parti nulle né coefficienti 1.
function cx(a, b, d = 2) {
  const A = num(Math.abs(a), d), B = num(Math.abs(b), d), re = A === '0' ? '' : (a < 0 ? '-' : '') + A;
  return B === '0' ? re || '0' : `${re}${b < 0 ? '-' : re ? '+' : ''}${B === '1' ? '' : B}i`;
}
// «=» se le due cifre decimali bastano, altrimenti «≈».
const eq = (...v) => (v.every(x => Math.abs(x * 100 - Math.round(x * 100)) < 1e-7) ? '=' : '\\approx ');
const dg = a => `${num(a, 1)}^\\circ`;
function arcTeX(t) {
  const k = Math.round(t / (PI / 12));
  if (!k || Math.abs(t - k * PI / 12) > 1e-6) return tn(t, 2);
  let g = 12, a = k; while (a) [g, a] = [a, g % a];
  const n = k / g, d = 12 / g, top = `${n === 1 ? '' : n}\\pi`;
  return d === 1 ? top : `\\frac{${top}}{${d}}`;
}

/* ---------------- Pezzi di scena ---------------- */

function plane(P, X, Y) {
  axes(P, -X, X, -Y, Y, { yn: false, xl: '\\text{Re}', yl: '\\text{Im}' });
  for (let y = Math.ceil(-Y); y < Y - 0.2; y++) if (y) lab(P, 0, y, `${y === 1 ? '' : y === -1 ? '-' : y}i`, P.M.muted, -9, 0, { size: 12, align: 'right' });
}
const ring = (P, r, o) => P.line(Array.from({ length: 121 }, (_, i) => pol(r, i * PI / 60)), o);
const arr = (P, a, b, color, key, o = {}) => { if (Math.hypot(b[0] - a[0], b[1] - a[1]) * P.cam.scale > 6) P.arrow(a[0], a[1], b[0], b[1], { color, width: 3.6, key, ...o }); };
// Arco da a0 ad a1 (gradi) col nome lungo l'arco, nel punto più lontano dalle direzioni da evitare.
function arc(P, r, a0, a1, src, color, avoid = [], full = a1) {
  if (Math.abs(a1 - a0) < 8) return;
  angleMark(P, 0, 0, r, a0 * RAD, a1 * RAD, '', { color });
  if (!src || Math.abs(full - a0) < 14) return;
  const away = a => Math.min(90, ...avoid.map(b => Math.abs(((a - b) % 360 + 540) % 360 - 180))), m = [0.5, 0.35, 0.65, 0.22, 0.78].map(k => a0 + (full - a0) * k).reduce((b, a) => (away(a) > away(b) + 6 ? a : b));
  lab(P, 0, 0, src, color, Math.cos(m * RAD) * (r + 14), -Math.sin(m * RAD) * (r + 14), { size: 15 });
}
// Nomi accanto ai punti: [{ q, src, color, from, gap, size, alpha }]. Ognuno sta dalla parte opposta rispetto a from (di solito l'origine);
// se lì copre un altro nome, un altro punto, una freccia o i numeri degli assi, gira attorno al suo punto fino al posto più libero.
function names(P, list, { pts = [], segs = [] } = {}) {
  const px = q => P.S(q[0], q[1]), done = [], k = P.cam.scale;
  const dots = [...list.map(n => n.q), ...pts].map(px), lines = segs.map(([a, b]) => [px(a), px(b)]);
  for (const n of list) {
    if ((n.alpha ?? 1) <= 0.01) continue;
    const size = n.size ?? 18, B = texBox(P, n.src, size), [x, y] = px(n.q), f = n.from ?? [0, 0], u = n.q[0] - f[0], v = n.q[1] - f[1];
    const a0 = Math.hypot(u, v) * k > 3 ? Math.atan2(v, u) : PI / 4, gap = n.gap ?? 20;
    let best = null;
    for (const turn of [0, 35, -35, 70, -70, 105, -105, 140, -140, 180]) {
      const a = a0 + turn * RAD, g = gap + Math.abs(Math.cos(a)) * Math.max(0, B.w / 2 - 6), cx0 = x + Math.cos(a) * g, cy = y - Math.sin(a) * g;
      const b = [cx0 - B.w / 2, cy + B.top, cx0 + B.w / 2, cy + B.bot], hit = (q, m) => q[0] > b[0] - m && q[0] < b[2] + m && q[1] > b[1] - m && q[1] < b[3] + m;
      let cost = Math.abs(turn) / 60;
      for (const o of done) if (b[0] < o[2] + 3 && b[2] > o[0] - 3 && b[1] < o[3] + 2 && b[3] > o[1] - 2) cost += 20;
      for (const q of dots) if (hit(q, 6)) cost += 8;
      for (const [p, q] of lines) for (let i = 1; i < 24; i++) if (hit([p[0] + (q[0] - p[0]) * i / 24, p[1] + (q[1] - p[1]) * i / 24], 1)) { cost += 3; break; }
      const [ox, oy] = P.S(0, 0), tx = Math.round((cx0 - ox) / k), ty = Math.round((oy - cy) / k);
      if (tx && hit([ox + tx * k, oy + 17], 6)) cost += 5;
      if (ty && hit([ox - 14, oy - ty * k], 6)) cost += 5;
      if (!best || cost < best.cost) best = { cost, x: cx0, y: cy, b };
      if (!turn && cost < 0.01) break;
    }
    done.push(best.b);
    tex(P, best.x, best.y, n.src, { size, color: n.color, halo: P.M.bg, alpha: n.alpha ?? 1 });
  }
}

/* ---------------- Scene ---------------- */

function drawPlane(P, S, p, ui) {
  const M = P.M, cz = M.vec[K.z], cw = M.vec[K.w], cr = M.vec[K.res], g = S.grow('plane', 0.9), O = [0, 0];
  const [a, b, c, d] = S.smooth('pl', [p.a, p.b, p.c, p.d], 0.08, !!ui.active), z = [a, b];
  plane(P, 5, 3.4);
  if (p.pl === 'sum') {
    // La freccia di w ripartita dalla punta di z: si arriva a z + w. Il parallelogramma dice che l'ordine non conta.
    const w = [c, d], s = [a + c, b + d], t = S.grow('sum', 0.9, 0.5), len = Math.hypot(...s);
    P.line([w, [w[0] + a * t, w[1] + b * t]], { color: cz, width: 1.8, dash: [5, 6], alpha: 0.7 });
    P.line([z, [a + c * t, b + d * t]], { color: cw, width: 2.4, dash: [5, 6], alpha: 0.9 });
    arr(P, O, z, cz, 'z'); arr(P, O, w, cw, 'w'); arr(P, O, s, cr, 's', { delay: 0.9 });
    if (len * P.cam.scale <= 6) P.circle(0, 0, 6, { fill: cr, alpha: t });
    names(P, [{ q: z, src: 'z', color: cz }, { q: w, src: 'w', color: cw }, { q: s, src: 'z+w', color: cr, alpha: t, gap: len < 0.1 ? 30 : 22 }], { segs: [[O, z], [O, w], [O, s], [w, s], [z, s]] });
    P.handle(c, d, ui.active === 'w'); P.handle(a, b, ui.active === 'z');
    return;
  }
  const conj = p.pl === 'conj', up = b >= 0, far = a >= 0 ? 1 : -1, r = Math.hypot(a, b), th = Math.atan2(b, a);
  P.line([O, [a * g, 0]], { color: M.vec[K.re], width: 5 }); P.line([[a, 0], [a, b * g]], { color: M.vec[K.im], width: 5 });
  // Sotto l'asse ci sono i numeri: la a sta più in basso, oppure sopra se z è sotto l'asse.
  if (Math.abs(a) > 0.35) lab(P, a / 2, 0, p.gen ? 'a' : num(a), M.vec[K.re], 0, up && !conj ? 36 : up ? -14 : -15, { size: 17 });
  if (Math.abs(b) > 0.35) lab(P, a, b * (Math.abs(a) < 0.7 ? 0.75 : 0.5), p.gen ? 'b' : num(b), M.vec[K.im], far * (a < 0 && a > -0.7 ? 34 : 12), 0, { size: 17, align: far > 0 ? 'left' : 'right' });
  const list = [];
  if (conj) {
    const t = S.grow('conj', 0.8, 0.3), flat = Math.abs(b) <= 0.2;
    P.line([[a, b], [a, -b * t]], { color: M.text, width: 1.3, dash: [4, 5], alpha: 0.6 });
    ring(P, r, { color: M.text, width: 1.3, dash: [4, 6], alpha: 0.4 * t });
    arr(P, O, [a, -b], cr, 'conj', { delay: 0.4 });
    list.push({ q: z, src: flat ? 'z=\\bar{z}' : 'z', color: cz, gap: 22 });
    if (!flat) list.push({ q: [a, -b], src: '\\bar{z}', color: cr, alpha: t });
  } else {
    list.push({ q: z, src: 'z', color: cz });
    if (p.pol && r > 0.7) {
      const s = Math.sign(b) || 1;
      if (Math.abs(th) > 0.12) angleMark(P, 0, 0, 34, 0, th, Math.abs(th) > 0.3 ? '\\theta' : '', { color: M.vec[K.ang], size: 15, alpha: g });
      if (Math.abs(b) > 0.35 && Math.abs(a) > 0.35) lab(P, a * 0.6, b * 0.6, p.gen ? 'r' : num(r), cz, -Math.sin(th) * s * 15 * far, -Math.cos(th) * s * 15 * far, { size: 17, alpha: g });
    }
  }
  // In lezione il valore dell'angolo sta accanto all'origine, dalla parte libera.
  if (guided() && !conj && p.pol && a > 0) lab(P, 0, 0, `\\theta${eq(th / RAD)}${dg(th / RAD)}`, M.vec[K.ang], -26, up ? -18 : 20, { size: 17, align: 'right' });
  arr(P, O, z, cz, 'z');
  names(P, list, { segs: [[O, z]] });
  P.handle(a, b, ui.active === 'z');
}

const turned = p => pol(p.rz * p.rw, (p.tz + p.tw) * RAD);   // z dopo un giro di φ
function drawProd(P, S, p, ui) {
  const M = P.M, cz = M.vec[K.z], cw = M.vec[K.w], cr = M.vec[K.res], ca = M.vec[K.ang];
  const [r, th, q, ph] = S.smooth('pr', [p.rz, p.tz, p.rw, p.tw], 0.08, !!ui.active), z = pol(r, th * RAD), w = pol(q, ph * RAD);
  // z si trasforma in zw girando di φ e allungandosi di |w|.
  const t = S.grow('turn', 1.1, 0.6), at = (k, m = 1) => pol(r * q ** (m - 1 + k), (th + ph * (m - 1 + k)) * RAD);
  plane(P, 5, 3.4);
  const sweep = (m, k) => P.line(Array.from({ length: 61 }, (_, i) => at(k * i / 60, m)), { color: cr, width: 1.8, dash: [5, 6], alpha: 0.75 });
  if (p.twice) {
    const t2 = S.grow('turn2', 1.1, 1.7);
    sweep(1, t); sweep(2, t2);
    arr(P, [0, 0], z, cz, 'z');
    if (t > 0.01) P.line([[0, 0], at(t)], { color: cr, width: 2.4, alpha: 0.6 });
    if (t2 > 0.01) { P.line([[0, 0], at(t2, 2)], { color: cr, width: 4 }); P.circle(...at(t2, 2), 6, { fill: cr }); }
    arc(P, 40, th, th + ph * t, '', cw);
    lab(P, 2.4, 0.9, `\\varphi=${dg(p.tw)}`, cw, 0, 0, { size: 18, align: 'left' });
    P.circle(-z[0], -z[1], 8, { stroke: M.text, width: 1.6, alpha: 0.8 }); 
    names(P, [{ q: z, src: 'z', color: cz, from: [z[0], z[1] - 1], gap: 22 }, { q: [-z[0], -z[1]], src: '-z', color: M.text, size: 16, from: [-z[0], -z[1] - 1], gap: 24 },
      // Il numero del giro si scrive solo lontano da z e −z: accanto a «−z» l'1 si leggerebbe «−1».
      ...[[at(t), '1', t], [at(t2, 2), '2', t2]].filter(([q]) => Math.abs(q[1]) > 0.45).map(([q, src, alpha]) => ({ q, src, color: cr, size: 15, alpha, gap: 26 }))]);
    P.handle(...at(t), ui.active === 'm');
    return;
  }
  const zw = at(t);
  P.poly([[0, 0], [1, 0], w], { fill: cw, stroke: cw, width: 1.4, alpha: 0.2 });
  P.poly([[0, 0], z, zw], { fill: cr, stroke: cr, width: 1.4, alpha: 0.2 * t });
  P.line([[1, 0], w], { color: cw, width: 1.6, alpha: 0.7 }); P.line([z, zw], { color: cr, width: 1.6, alpha: 0.7 * t });
  arc(P, 30, 0, th, '\\theta', ca, [th, ph, th + ph]);
  arc(P, 52, th, th + ph * t, '\\varphi', cw, [th, ph, th + ph], th + ph);
  P.circle(1, 0, 4, { fill: M.text });
  arr(P, [0, 0], w, cw, 'w'); arr(P, [0, 0], z, cz, 'z');
  if (t > 0.02) { P.line([[0, 0], zw], { color: cr, width: 3.6 }); P.circle(...zw, 5.5, { fill: cr }); }
  names(P, [{ q: z, src: 'z', color: cz }, { q: w, src: 'w', color: cw }, { q: zw, src: 'zw', color: cr, alpha: t, gap: 24 }], { pts: [[1, 0]], segs: [[[0, 0], z], [[0, 0], w], [[0, 0], zw], [z, zw], [[1, 0], w]] });
  P.handle(...w, ui.active === 'w'); P.handle(...z, ui.active === 'z');
}

function drawPow(P, S, p, ui) {
  const M = P.M, cz = M.vec[K.z], cr = M.vec[K.res], n = Math.round(p.np), [r, th] = S.smooth('pw', [p.rz, p.tz], 0.08, !!ui.active);
  const at = k => pol(r ** k, k * th * RAD), inside = q => Math.abs(q[0]) < 5.2 && Math.abs(q[1]) < 3.3 && (q[1] > -2.3 || q[0] > -1.2), t = S.grow('pow', 1.6, 0.3) * n;
  plane(P, 5, 3.4); ring(P, 1, { color: M.text, width: 1.3, alpha: 0.35 });
  const way = []; for (let i = 0; i <= 40 * n; i++) { const k = i / 40, q = at(k); if (k > t || !inside(q)) break; way.push(q); }
  if (way.length > 1) P.line(way, { color: cr, width: 1.8, dash: [5, 6], alpha: 0.7 });
  let last = null; const list = [{ q: at(1), src: 'z', color: cz }];
  for (let k = 0; k <= Math.min(n, t + 1e-9); k++) {
    const q = at(k); if (!inside(q)) break;
    P.line([[0, 0], q], { color: k === 1 ? cz : cr, width: 1.4, alpha: 0.35 });
    if (k !== 1) P.circle(...q, 5.5, { fill: k ? cr : M.text });
    const far = !last || Math.hypot(q[0] - last[0], q[1] - last[1]) * P.cam.scale > 24;
    // Dopo un giro intero un punto può cadere su uno già scritto: vale il primo nome.
    const twin = Array.from({ length: k }, (_, j) => at(j)).some(o => Math.hypot(q[0] - o[0], q[1] - o[1]) * P.cam.scale < 22);
    if (k > 1 && far && !twin) { list.push({ q, src: `z^{${k}}`, color: cr, size: 16 }); last = q; }
  }
  arr(P, [0, 0], at(1), cz, 'z'); names(P, list);
  arc(P, 34, 0, th, '\\theta', M.vec[K.ang], [th, 2 * th]);
  P.handle(...at(1), ui.active === 'z');
}

function drawRoot(P, S, p, ui) {
  const M = P.M, cz = M.vec[K.z], cw = M.vec[K.w], n = Math.round(p.nr), [q, ph] = S.smooth('rt', [p.rw, p.tw], 0.08, !!ui.active), R = q ** (1 / n);
  const at = k => pol(R, (ph + 360 * k) / n * RAD), g = S.grow('ring', 0.9), t = S.grow('poly' + n, 0.9, 0.3), w = pol(q, ph * RAD);
  plane(P, 3.6, 2.4); ring(P, R, { color: M.text, width: 1.4, alpha: 0.45 * g });
  P.poly(Array.from({ length: n }, (_, k) => at(k)), { fill: cz, stroke: cz, width: 1.4, alpha: 0.13 * t });
  P.line(Array.from({ length: n + 1 }, (_, k) => at(k)), { color: cz, width: 2, alpha: 0.8 * t });
  arr(P, [0, 0], w, cw, 'w');
  arc(P, 56, 0, ph, '\\varphi', cw, [0, ph, ph / n]); arc(P, 32, 0, ph / n, '', cz);
  arr(P, [0, 0], at(0), cz, 'z0' + n);
  for (let k = 0; k < n; k++) P.circle(...at(k), k ? 5.5 : 7.5, { fill: cz, alpha: t });
  names(P, [{ q: w, src: 'w', color: cw, gap: 22 }, ...Array.from({ length: n }, (_, k) => ({ q: at(k), src: `z_${k}`, color: cz, size: 16, alpha: t }))], { segs: [[[0, 0], w]] });
  P.handle(...w, ui.active === 'w');
}

const disc = p => p.pp * p.pp - 4 * p.qq;
function solve(p) {
  const D = disc(p), m = -p.pp / 2;
  if (Math.abs(D) < 1e-6) return [[m, 0], [m, 0]];
  const h = Math.sqrt(Math.abs(D)) / 2;
  return D > 0 ? [[m + h, 0], [m - h, 0]] : [[m, h], [m, -h]];
}
function drawQuad(P, S, p, ui) {
  const M = P.M, D = disc(p), [u, v] = solve(p), cz = M.vec[K.z], cr = M.vec[K.res], m = -p.pp / 2, g = S.grow('quad', 0.9);
  plane(P, 5, 3.4);
  P.line([[-5, 0], [5, 0]], { color: M.vec[K.re], width: 3, alpha: 0.75 * g });
  // Le due soluzioni stanno sempre alla stessa distanza dal centro −p/2: sulla retta, oppure in verticale.
  const top = 3.2 * g;
  P.line([[m, -top], [m, top]], { color: M.text, width: 1.4, dash: [5, 6], alpha: 0.55 });
  lab(P, m, -3.05, '-\\frac{p}{2}', M.text, 24, 0, { size: 14 });
  P.line([u, v], { color: M.text, width: 2, alpha: 0.6 });
  const one = zero(D);
  P.circle(...v, 7, { fill: cr }); if (!one) P.circle(...u, 7, { fill: cz });
  names(P, one ? [{ q: u, src: 'x_1=x_2', color: cz, from: [u[0] - 1, -0.7], gap: 26 }]
    : D > 0 ? [{ q: u, src: 'x_1', color: cz, from: [u[0] - 0.3, -1], gap: 24 }, { q: v, src: 'x_2', color: cr, from: [v[0] + 0.3, -1], gap: 24 }]
      : [{ q: u, src: 'x_1', color: cz, from: [m - 1, 0], gap: 22 }, { q: v, src: 'x_2', color: cr, from: [m - 1, 0], gap: 22 }]);
  P.handle(...u, ui.active === 'u');
}
const drawRoots = (P, S, p, ui) => ({ pow: drawPow, root: drawRoot, quad: drawQuad })[p.pr](P, S, p, ui);

const expo = (p, t = p.t) => pol(Math.exp(p.al * t), p.be * t);
const still = p => zero(p.al) && zero(p.be);
function drawMove(P, S, p, ui) {
  const M = P.M, [al, be, t] = S.smooth('mv', [p.al, p.be, p.t], 0.08, !!ui.active), at = u => pol(Math.exp(al * u), be * u), z = at(t), cz = M.vec[K.z], cv = M.vec[K.v], g = S.grow('mv', 1);
  const path = (a, b) => Array.from({ length: 161 }, (_, i) => at(a + (b - a) * i / 160)), turns = Math.abs(be) > 0.02;
  plane(P, 3.4, 2.2);
  if (Math.abs(al) > 1e-3) ring(P, 1, { color: M.text, width: 1.2, dash: [4, 6], alpha: 0.35 });
  P.line(path(0, 2 * PI * g), { color: M.text, width: 1.6, alpha: 0.45 });
  if (t > 0.01) P.line(path(0, t), { color: cz, width: 4 });
  if (turns) {
    P.line([[0, 0], [z[0], 0]], { color: M.vec[K.re], width: 5 }); P.line([[z[0], 0], z], { color: M.vec[K.im], width: 5 });
    // Senza parte reale il punto sta sul cerchio unitario: le coordinate sono coseno e seno.
    if (zero(p.al)) {
      const u = p.gen || !zero(p.be - 1) ? '\\beta t' : 't';
      if (Math.abs(z[0]) > 0.3) lab(P, z[0] / 2, 0, `\\cos ${u}`, M.vec[K.re], 0, z[1] >= 0 ? 17 : -17, { size: 14 });
      if (Math.abs(z[1]) > 0.25) lab(P, z[0], z[1] / 2, `\\sin ${u}`, M.vec[K.im], z[0] >= 0 ? 10 : -10, 0, { size: 14, align: z[0] >= 0 ? 'left' : 'right' });
    }
  }
  arr(P, [0, 0], z, cz, 'z', { width: 2.6 });
  const v = [al * z[0] - be * z[1], al * z[1] + be * z[0]], tip = [z[0] + v[0], z[1] + v[1]], fast = Math.hypot(...v) * P.cam.scale > 14;
  if (fast) arr(P, z, tip, cv, 'v', { delay: 0.6 });
  names(P, [{ q: z, src: 'z', color: cz, from: [z[0] * 0.5 + v[0] * 0.5, z[1] * 0.5 + v[1] * 0.5] }, ...(fast ? [{ q: tip, src: "z'", color: cv, from: z, gap: 16, alpha: S.grow('vl', 0.5, 1.2) }] : [])], { segs: [[[0, 0], z], [z, tip], [[z[0], 0], z]] });
  P.handle(...z, ui.active === 't');
}

// Termini di e^{iθ}: 1, iθ, (iθ)²/2!, … Ognuno è girato di 90° rispetto al precedente.
function terms(th, n) { const pts = [[0, 0]]; let m = 1; for (let k = 0; k < n; k++) { const [x, y] = pts[k], d = [[1, 0], [0, 1], [-1, 0], [0, -1]][k % 4]; pts.push([x + m * d[0], y + m * d[1]]); m *= th / (k + 1); } return pts; }
const miss = p => { const q = terms(p.th, Math.round(p.ns)).pop(), e = pol(1, p.th); return Math.hypot(q[0] - e[0], q[1] - e[1]); };
function drawSeries(P, S, p, ui) {
  const M = P.M, [th] = S.smooth('se', [p.th], 0.08, !!ui.active), n = Math.round(p.ns), pts = terms(th, n), e = pol(1, th);
  plane(P, 5, 3.6); ring(P, 1, { color: M.text, width: 1.8, alpha: 0.6 });
  P.line(Array.from({ length: 61 }, (_, i) => pol(1, th * i / 60)), { color: M.vec[K.ang], width: 4 });
  const NAME = ['1', 'i\\theta', '\\frac{(i\\theta)^2}{2!}', '\\frac{(i\\theta)^3}{3!}', '\\frac{(i\\theta)^4}{4!}'];
  for (let k = 0; k < n; k++) {
    const a = pts[k], b = pts[k + 1], col = M.vec[k % 2 ? K.im : K.re], px = Math.hypot(b[0] - a[0], b[1] - a[1]) * P.cam.scale;
    if (px < 14) { P.line([a, b], { color: col, width: 3 }); continue; }
    arr(P, a, b, col, 't' + k, { delay: 0.08 * k, width: 3.2 });
    if (NAME[k] && px > 44) { const o = [[0, 17], [18, 0], [0, -26], [-32, 0], [0, 30]][k]; lab(P, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, NAME[k], col, o[0], o[1], { size: 14, alpha: S.grow('tl' + k, 0.5, 0.08 * k + 0.3) }); }
  }
  P.circle(...pts[n], 5.5, { fill: M.vec[K.res] });
  P.handle(...e, ui.active === 'th');
  lab(P, ...e, 'e^{i\\theta}', M.vec[K.ang], e[0] < -0.9 ? 24 : 26, 20, { size: 16 });
}
const drawExp = (P, S, p, ui) => (p.ek === 'series' ? drawSeries : drawMove)(P, S, p, ui);

const DRAW = { plane: drawPlane, prod: drawProd, roots: drawRoots, exp: drawExp };

/* ---------------- Condizione sulla scena ---------------- */

const kindOf = p => (p.scene === 'roots' ? p.pr : p.scene === 'exp' ? p.ek : p.scene);
const POLY = { 2: 'Due punti opposti', 3: 'Triangolo equilatero', 4: 'Quadrato', 5: 'Pentagono regolare', 6: 'Esagono regolare', 7: 'Ettagono regolare', 8: 'Ottagono regolare' };
const NOTE = {
  plane(p) {
    const sum = p.pl === 'sum', a = sum ? p.a + p.c : p.a, b = sum ? p.b + p.d : p.b, up = t => (sum ? 'La somma è ' + t : t[0].toUpperCase() + t.slice(1));
    if (zero(a) && zero(b)) return { key: '0' + p.pl, color: 'applied', title: T(sum ? 'Opposti: la somma è zero' : 'Zero'), why: sum ? 'w=-z' : 'a=b=0' };
    if (zero(b)) return { key: 're' + p.pl, color: K.re, title: T(up('un numero reale')), why: `${T('parte immaginaria')}=0` };
    if (zero(a)) return { key: 'im' + p.pl, color: K.im, title: T(up('un immaginario puro')), why: `${T('parte reale')}=0` };
    if (sum) return { key: 'sum', color: 'applied', title: T('Una freccia dopo l’altra'), why: `${T('reali con reali,')}\\ \\ i\\ ${T('con')}\\ i` };
    return p.pl === 'conj' ? { key: 'conj', color: 'applied', title: T('Specchio rispetto alla retta reale'), why: 'b\\to-b' } : { key: 'z', color: 'vel', title: T('Fuori dalla retta reale'), why: 'b\\ne0' };
  },
  prod(p) {
    if (p.twice) return { key: 'twice', color: 'applied', title: T('Due volte lo stesso giro'), why: `${dg(p.tw)}+${dg(p.tw)}=${dg(2 * p.tw)}` };
    const still = zero(p.tw % 360), one = Math.abs(p.rw - 1) < 1e-6, w = `|w|${eq(p.rw)}${num(p.rw)}`;
    if (still) return one ? { key: 'id', title: T('Non cambia niente'), why: 'w=1' } : { key: 'k' + (p.rw > 1), color: 'acc', title: T(p.rw > 1 ? 'Allunga senza girare' : 'Accorcia senza girare'), why: w };
    return one ? { key: 'rot', color: 'normal', title: T('Gira senza cambiare lunghezza'), why: w } : { key: 'g' + (p.rw > 1), color: 'applied', title: T(p.rw > 1 ? 'Gira e allunga' : 'Gira e accorcia'), why: w };
  },
  pow: p => (Math.abs(p.rz - 1) < 1e-6 ? { key: 'one', color: 'normal', title: T('Gira sul cerchio'), why: '|z|=1' } : p.rz > 1 ? { key: 'out', color: 'applied', title: T('Spirale che si allarga'), why: `|z|=${num(p.rz)}>1` } : { key: 'in', color: 'weight', title: T('Spirale verso lo zero'), why: `|z|=${num(p.rz)}<1` }),
  root: p => ({ key: 'r' + Math.round(p.nr), color: 'vel', title: T(POLY[Math.round(p.nr)]), why: `${T('una ogni')}\\ \\ 360^\\circ/${Math.round(p.nr)}` }),
  quad(p) {
    const D = disc(p);
    if (zero(D)) return { key: '0', color: 'acc', title: T('Due soluzioni coincidenti'), why: '\\Delta=0' };
    return D > 0 ? { key: '+', color: K.re, title: T('Due soluzioni reali'), why: `\\Delta=${num(D)}>0` } : { key: '-', color: 'applied', title: T('Due soluzioni coniugate'), why: `\\Delta=${num(D)}<0` };
  },
  move(p) {
    if (zero(p.be)) return zero(p.al) ? { key: 's', title: T('Resta fermo in 1'), why: '\\alpha=\\beta=0' }
      : p.al < 0 ? { key: 'r-', color: K.re, title: T('Verso lo zero senza girare'), why: `\\alpha=${num(p.al)}<0,\\ \\ \\beta=0` } : { key: 'r+', color: K.re, title: T('Si allontana senza girare'), why: `\\alpha=${num(p.al)}>0,\\ \\ \\beta=0` };
    if (zero(p.al)) return { key: '0', color: 'normal', title: T('Velocità perpendicolare: si gira'), why: `z'=i${zero(p.be - 1) && !p.gen ? '' : '\\beta'}\\,z` };
    return p.al < 0 ? { key: '-', color: 'weight', title: T('Gira e si smorza'), why: `\\alpha=${num(p.al)}<0` } : { key: '+', color: 'applied', title: T('Gira e si allontana'), why: `\\alpha=${num(p.al)}>0` };
  },
  series: p => { const e = miss(p); return e < 0.05 ? { key: 'ok', color: 'normal', title: T('La spezzata arriva sul cerchio'), why: `${T('distanza')}<0{,}05` } : { key: 'no', color: 'weight', title: T('Mancano ancora termini'), why: `${T('distanza')}${eq(e)}${num(e)}` }; },
};

const HINT = {
  plane: ['z', K.z, 'è un punto e anche una freccia, e si trascina'],
  prod: ['w', K.w, 'dice a z di quanto girare e di quanto allungarsi'],
  pow: ['z', K.z, 'ogni passo ripete lo stesso giro'],
  root: ['w', K.w, 'le sue radici stanno tutte su un cerchio'],
  quad: ['q', K.z, 'alzalo: le soluzioni si incontrano e lasciano la retta'],
  move: ['t', K.z, 'la velocità è la posizione moltiplicata per l’esponente'],
  series: ['n', K.res, 'ogni termine gira di 90° rispetto al precedente'],
};
const HINT_AB = { move: ['\\alpha,\\ \\beta', K.z, 'α allontana o avvicina, β fa girare'] };

/* ---------------- Dimostrazioni ---------------- */

function derivations() {
  const z = CT(K.z, 'z'), a = CT(K.re, 'a'), b = CT(K.im, 'b'), th = CT(K.ang, '\\theta'), ph = CT(K.w, '\\varphi');
  return [
    { id: 'mod', on: 'plane', title: 'Un numero per il suo coniugato', result: 'z\\,\\bar{z}=|z|^2', steps: [
      { tex: `(${a}+${b}i)(${a}-${b}i)`, note: 'Scriviamo z e il suo coniugato' },
      { tex: `${a}^2-${a}${b}i+${a}${b}i-${b}^2i^2`, note: 'Moltiplichiamo come con le lettere' },
      { tex: `${a}^2-${b}^2i^2`, note: 'I termini con i si cancellano' },
      { tex: `${a}^2+${b}^2`, note: 'Perché i² = −1. Per Pitagora è il quadrato della distanza da zero' },
      { tex: 'z\\,\\bar{z}=|z|^2', note: 'Il prodotto è un numero reale: per questo si divide moltiplicando sopra e sotto per il coniugato' },
      { box: 'z\\,\\bar{z}=|z|^2', note: 'Quindi 1/z è il coniugato diviso per |z|²' },
    ] },
    { id: 'alg', on: 'prod', title: 'Il prodotto in forma algebrica', result: 'zw=(ac-bd)+(ad+bc)\\,i', steps: [
      { tex: `(${a}+${b}i)(c+di)`, note: 'Scriviamo z = a + bi e w = c + di' },
      { tex: `${a}c+${a}d\\,i+${b}c\\,i+${b}d\\,i^2`, note: 'Moltiplichiamo come con le lettere' },
      { tex: `(${a}c-${b}d)+(${a}d+${b}c)\\,i`, note: 'i² = −1, poi raccogliamo reali con reali e i con i' },
      { box: `(${a}c-${b}d)+(${a}d+${b}c)\\,i`, note: 'Per calcolare è comodo così; per vedere che cosa succede servono modulo e angolo' },
    ] },
    { id: 'polar', on: 'prod', title: 'Perché gli angoli si sommano', result: '|zw|=|z|\\,|w|', steps: [
      { tex: `z=r(\\cos ${th}+i\\sin ${th})`, note: 'Ogni numero si scrive con modulo e angolo. Per w sono s e φ' },
      { tex: `\\cos ${th}\\cos ${ph}-\\sin ${th}\\sin ${ph}`, note: 'Moltiplicando, questa è la parte reale divisa per rs: il segno meno viene da i² = −1' },
      { tex: `\\sin ${th}\\cos ${ph}+\\cos ${th}\\sin ${ph}`, note: 'E questa è la parte immaginaria divisa per rs' },
      { tex: `zw=rs\\,(\\cos(${th}+${ph})+i\\sin(${th}+${ph}))`, note: 'Sono le formule di addizione di coseno e seno' },
      { box: `zw=rs\\,(\\cos(${th}+${ph})+i\\sin(${th}+${ph}))`, note: 'I moduli si moltiplicano, gli angoli si sommano' },
    ] },
    { id: 'moivre', on: 'pow', title: 'La formula di De Moivre', result: 'z^n=r^n(\\cos n\\theta+i\\sin n\\theta)', steps: [
      { tex: `${z}=r(\\cos ${th}+i\\sin ${th})`, note: 'Partiamo da modulo e angolo' },
      { tex: `${z}^2=r^2(\\cos 2${th}+i\\sin 2${th})`, note: 'Per moltiplicare: moduli moltiplicati, angoli sommati' },
      { tex: `r^n\\cdot r=r^{n+1}\\qquad n${th}+${th}=(n+1)${th}`, note: 'Se la formula vale per n, un altro fattore aggiunge un altro θ: vale per n + 1' },
      { tex: `${z}^n=r^n(\\cos n${th}+i\\sin n${th})`, note: 'Per induzione vale per ogni n' },
      { box: `${z}^n=r^n(\\cos n${th}+i\\sin n${th})`, note: 'È la formula di De Moivre' },
    ] },
    { id: 'roots', on: 'root', title: 'Le n radici', result: 'z_k=\\sqrt[n]{s}\\,e^{i(\\varphi+2k\\pi)/n}', steps: [
      { tex: `${z}^n=w`, note: 'Cerchiamo z = r(cos θ + i sin θ); w ha modulo s e angolo φ' },
      { tex: `r^n=s\\qquad n${th}=${ph}+2k\\pi`, note: 'Moduli uguali, e angoli uguali a meno di giri interi' },
      { tex: `r=s^{1/n}\\qquad ${th}_k=\\frac{${ph}+2k\\pi}{n}`, note: 'Un solo modulo, ma n angoli: k va da 0 a n − 1, perché con k = n si ritrova la prima' },
      { box: `r=s^{1/n}\\qquad ${th}_k=\\frac{${ph}+2k\\pi}{n}`, note: 'Sono n numeri sullo stesso cerchio, a distanza di 360°/n' },
    ] },
    { id: 'quad', on: 'quad', title: 'La formula con Δ negativo', result: 'x=\\frac{-p\\pm i\\sqrt{-\\Delta}}{2}', steps: [
      { tex: 'x^2+px+q=0', note: 'Coefficienti p e q reali' },
      { tex: '\\left(x+\\frac{p}{2}\\right)^2=\\frac{p^2-4q}{4}', note: 'Completiamo il quadrato' },
      { tex: '\\left(x+\\frac{p}{2}\\right)^2=\\frac{\\Delta}{4}', note: 'Se Δ è negativo nessun numero reale ha questo quadrato' },
      { tex: 'x+\\frac{p}{2}=\\pm\\frac{i\\sqrt{-\\Delta}}{2}', note: 'Ma i² = −1, quindi il quadrato di i√(−Δ) è proprio Δ' },
      { tex: 'x=\\frac{-p\\pm i\\sqrt{-\\Delta}}{2}', note: 'Stessa parte reale, parti immaginarie opposte' },
      { box: 'x=\\frac{-p\\pm i\\sqrt{-\\Delta}}{2}', note: 'Con p e q reali sono sempre coniugate' },
    ] },
    { id: 'move', on: 'move', title: 'Una sola funzione gira così', result: 'e^{it}=\\cos t+i\\sin t', steps: [
      { tex: "z'=i\\,z\\qquad z(0)=1", note: 'È ciò che chiediamo a e^(it): derivata uguale a i volte sé stessa, e valore 1 in t = 0' },
      { tex: "(\\cos t+i\\sin t)'=-\\sin t+i\\cos t", note: 'Deriviamo il punto che gira sul cerchio' },
      { tex: '=i\\,(\\cos t+i\\sin t)', note: 'Raccogliamo i, ricordando che i² = −1' },
      { tex: 'e^{it}=\\cos t+i\\sin t', note: 'Stessa equazione e stesso punto di partenza: per l’unicità sono la stessa funzione' },
      { box: 'e^{it}=\\cos t+i\\sin t', note: 'È la formula di Eulero' },
    ] },
    { id: 'damp', on: 'move', title: 'Con una parte reale nell’esponente', result: 'e^{(\\alpha+i\\beta)t}=e^{\\alpha t}(\\cos\\beta t+i\\sin\\beta t)', steps: [
      { tex: "z'=(\\alpha+i\\beta)\\,z\\qquad z(0)=1", note: 'La richiesta è la stessa: la derivata è l’esponente per la funzione' },
      { tex: 'z=e^{\\alpha t}\\,e^{i\\beta t}', note: 'Proviamo con il prodotto di un esponenziale reale e di un punto che gira' },
      { tex: "z'=\\alpha\\,e^{\\alpha t}e^{i\\beta t}+e^{\\alpha t}\\,i\\beta\\,e^{i\\beta t}", note: 'Derivata di un prodotto' },
      { tex: "z'=(\\alpha+i\\beta)\\,z", note: 'Raccogliamo z: è proprio l’equazione, e in t = 0 vale 1' },
      { tex: 'z=e^{\\alpha t}(\\cos\\beta t+i\\sin\\beta t)', note: 'Scriviamo il punto che gira con la formula di Eulero' },
      { box: 'z=e^{\\alpha t}(\\cos\\beta t+i\\sin\\beta t)', note: 'α decide la distanza da zero, β la velocità con cui si gira' },
    ] },
    { id: 'real', on: 'move', title: 'Da Δ < 0 a seno e coseno', result: 'y=e^{\\alpha x}(A\\cos\\beta x+B\\sin\\beta x)', steps: [
      { tex: '\\lambda_1=\\alpha+i\\beta\\qquad\\lambda_2=\\alpha-i\\beta', note: 'Con y″ + py′ + qy = 0 e Δ < 0 l’equazione caratteristica ha due soluzioni coniugate' },
      { tex: 'y=c_1\\,e^{\\lambda_1x}+c_2\\,e^{\\lambda_2x}', note: 'Il metodo dell’esponenziale vale anche tra i complessi. Però y deve essere reale' },
      { tex: 'c_2=\\bar{c}_1', note: 'Succede quando le due costanti sono coniugate: i due termini sono uno lo specchio dell’altro' },
      { tex: 'y=2\\,\\text{Re}\\,(c_1\\,e^{\\lambda_1x})', note: 'Un numero più il suo coniugato è il doppio della parte reale' },
      { tex: 'y=e^{\\alpha x}(A\\cos\\beta x+B\\sin\\beta x)', note: 'Con Eulero, chiamando A = 2 Re c₁ e B = −2 Im c₁' },
      { box: 'y=e^{\\alpha x}(A\\cos\\beta x+B\\sin\\beta x)', note: 'È la soluzione già usata per la molla con attrito' },
    ] },
    { id: 'series', on: 'series', title: 'Eulero dalle serie', result: 'e^{i\\theta}=\\cos\\theta+i\\sin\\theta', steps: [
      { tex: `e^{i${th}}=1+i${th}+\\frac{(i${th})^2}{2!}+...`, note: 'La serie di eˣ con x = iθ' },
      { tex: 'i^2=-1\\qquad i^3=-i\\qquad i^4=1', note: 'Le potenze di i si ripetono ogni quattro' },
      { tex: `\\left(1-\\frac{${th}^2}{2!}+...\\right)+i\\left(${th}-\\frac{${th}^3}{3!}+...\\right)`, note: 'Termini pari da una parte, dispari dall’altra: la convergenza assoluta permette di riordinare' },
      { tex: `e^{i${th}}=\\cos ${th}+i\\sin ${th}`, note: 'Sono le serie di coseno e seno' },
      { box: `e^{i${th}}=\\cos ${th}+i\\sin ${th}`, note: 'Con θ = π si ottiene −1' },
    ] },
  ];
}

/* ---------------- Esperimento ---------------- */

const box = (x, y0, y1) => ({ xmin: -x, xmax: x, ymin: y0, ymax: y1 });
const V = { plane: box(6, -3.6, 4), prod: box(6, -3.6, 4), pow: box(6, -3.6, 4), root: box(4.2, -2.6, 2.8), quad: box(6, -3.6, 4), move: box(4, -2.4, 2.6), series: box(6.6, -4, 4.7) };
const on = (...l) => p => l.includes(kindOf(p));

// Caso generale con cui si apre ogni situazione.
const START = {
  plane: { gen: true, pl: 'num', a: 3, b: 2 },
  prod: { gen: true, rz: 1.5, tz: 30, rw: 1.4, tw: 75 },
  roots: { gen: true, pr: 'pow', rz: 1.12, tz: 30, np: 10 },
  exp: { gen: true, ek: 'move', al: -0.15, be: 1, t: 1 },
};
const pr = (label, scene, values) => ({ label, values: { scene, gen: false, ...values } });
// Parametri visti all'ultimo fotogramma: se cambia solo la situazione, è stata scelta dal menu.
let seen = null;

export default {
  id: 'complex',
  title: 'Numeri complessi',
  subtitle: 'Uscire dalla retta: somme come spostamenti, prodotti come rotazioni, radici ed esponenziale',
  noSim: true,
  keepPanels: ['formulas'],

  params: [
    { key: 'scene', type: 'select', label: 'Situazione', value: 'plane', refit: true, options: [
      { value: 'plane', label: 'Piano e somma' }, { value: 'prod', label: 'Prodotto come rotazione' },
      { value: 'roots', label: 'Potenze e radici' }, { value: 'exp', label: 'Esponenziale complesso' },
    ] },
    // Generale o esempio, e sottoscena: li scelgono i casi del menu in alto.
    { key: 'gen', hidden: true, value: true },
    { key: 'pl', hidden: true, value: 'num' },
    { key: 'pr', hidden: true, value: 'pow' },
    { key: 'ek', hidden: true, value: 'move' },
    { key: 'pol', hidden: true, value: true },
    { key: 'twice', hidden: true, value: false },
    { key: 'a', showIf: on('plane'), label: 'Parte reale a', short: 'a', unit: '', min: -3, max: 3, step: 0.1, value: 3, quick: true, snap: [0], snapR: 0.12 },
    { key: 'b', showIf: on('plane'), label: 'Parte immaginaria b', short: 'b', unit: '', min: -2, max: 2, step: 0.1, value: 2, quick: true, snap: [0], snapR: 0.12 },
    { key: 'c', showIf: p => p.scene === 'plane' && p.pl === 'sum', label: 'Parte reale di w', short: 'c', unit: '', min: -2, max: 2, step: 0.1, value: -1, quick: true, snap: p => [0, clamp(-p.a, -2, 2)], snapR: 0.12 },
    { key: 'd', showIf: p => p.scene === 'plane' && p.pl === 'sum', label: 'Parte immaginaria di w', short: 'd', unit: '', min: -1.5, max: 1.5, step: 0.1, value: 1, quick: true, snap: p => [0, clamp(-p.b, -1.5, 1.5)], snapR: 0.12 },
    { key: 'rz', showIf: on('prod', 'pow'), label: 'Modulo di z', short: 'r', unit: '', min: 0.6, max: 1.6, step: 0.01, value: 1.5, quick: true, snap: [1, 1.5], snapR: 0.025 },
    { key: 'tz', showIf: on('prod', 'pow'), label: 'Angolo di z', short: 'θ', unit: '°', min: 0, max: 360, step: 1, value: 30, quick: true, snap: ANGLES, snapR: 3 },
    { key: 'np', showIf: on('pow'), label: 'Esponente n', short: 'n', unit: '', min: 1, max: 12, step: 1, value: 8, quick: true },
    { key: 'rw', showIf: on('prod', 'root'), label: 'Modulo di w', short: 's', unit: '', min: 0.25, max: 2, step: 0.01, value: 1.4, quick: true, snap: [0.5, 1, 1.5], snapR: 0.03 },
    { key: 'tw', showIf: on('prod', 'root'), label: 'Angolo di w', short: 'φ', unit: '°', min: 0, max: 360, step: 1, value: 75, quick: true, snap: ANGLES, snapR: 3 },
    { key: 'nr', showIf: on('root'), label: 'Indice n', short: 'n', unit: '', min: 2, max: 8, step: 1, value: 3, quick: true },
    { key: 'pp', showIf: on('quad'), label: 'Coefficiente p', short: 'p', unit: '', min: -4, max: 4, step: 0.1, value: -2, quick: true, snap: [0], snapR: 0.12 },
    { key: 'qq', showIf: on('quad'), label: 'Termine noto q', short: 'q', unit: '', min: -3, max: 6, step: 0.05, value: 2, quick: true, snap: p => [0, p.pp * p.pp / 4], snapR: 0.12 },
    { key: 'al', showIf: on('move'), label: 'Parte reale α', short: 'α', unit: '', min: -0.4, max: 0.1, step: 0.01, value: -0.15, quick: true, snap: [0], snapR: 0.015 },
    { key: 'be', showIf: on('move'), label: 'Parte immaginaria β', short: 'β', unit: '', min: 0, max: 1.5, step: 0.01, value: 1, quick: true, snap: [0, 1], snapR: 0.04 },
    { key: 't', showIf: on('move'), label: 'Tempo t', short: 't', unit: '', min: 0, max: 2 * PI, step: 0.01, value: 1, quick: true, snap: ARCS, snapR: 0.05 },
    { key: 'th', showIf: on('series'), label: 'Angolo θ', short: 'θ', unit: '', min: 0, max: PI, step: 0.01, value: 2, quick: true, snap: ARCS, snapR: 0.03 },
    { key: 'ns', showIf: on('series'), label: 'Numero di termini n', short: 'n', unit: '', min: 1, max: 16, step: 1, value: 4, quick: true },
  ],

  presets: [
    { label: 'Caso generale: $z=a+bi$', values: { scene: 'plane', ...START.plane } },
    { label: 'Caso generale: somma', values: { scene: 'plane', gen: true, pl: 'sum', a: 2, b: 0.7, c: -1, d: 1.5 } },
    { label: 'Caso generale: coniugato', values: { scene: 'plane', gen: true, pl: 'conj', a: 2, b: 1.5 } },
    pr('Esempio: $2+1{,}5i$', 'plane', { pl: 'num', a: 2, b: 1.5 }),
    pr('Esempio: $1{,}5i$, immaginario puro', 'plane', { pl: 'num', a: 0, b: 1.5 }),
    pr('Esempio: $(3-i)+(-1+1{,}5i)$', 'plane', { pl: 'sum', a: 3, b: -1, c: -1, d: 1.5 }),
    pr('Esempio: due opposti', 'plane', { pl: 'sum', a: 2, b: 1, c: -2, d: -1 }),
    { label: 'Caso generale', values: { scene: 'prod', ...START.prod } },
    pr('Esempio: per $i$', 'prod', { rz: 1.5, tz: 30, rw: 1, tw: 90 }),
    pr('Esempio: per $-1$', 'prod', { rz: 1.5, tz: 30, rw: 1, tw: 180 }),
    pr('Esempio: per $2$', 'prod', { rz: 1.5, tz: 30, rw: 2, tw: 0 }),
    pr('Esempio: $(1+0{,}5i)(1+i)$', 'prod', { rz: Math.hypot(1, 0.5), tz: Math.atan2(0.5, 1) / RAD, rw: Math.SQRT2, tw: 45 }),
    pr('Esempio: $1+i$ per il suo inverso', 'prod', { rz: Math.SQRT2, tz: 45, rw: Math.SQRT1_2, tw: 315 }),
    { label: 'Caso generale: potenze $z^n$', values: { scene: 'roots', ...START.roots } },
    { label: 'Caso generale: radici, $z^n=w$', values: { scene: 'roots', gen: true, pr: 'root', rw: 1.6, tw: 75, nr: 5 } },
    { label: 'Caso generale: $x^2+px+q=0$', values: { scene: 'roots', gen: true, pr: 'quad', pp: -3, qq: 4 } },
    pr('Esempio: potenze con modulo 1', 'roots', { pr: 'pow', rz: 1, tz: 45, np: 8 }),
    pr('Esempio: radici cubiche di $1$', 'roots', { pr: 'root', rw: 1, tw: 0, nr: 3 }),
    pr('Esempio: radici quadrate di $-1$', 'roots', { pr: 'root', rw: 1, tw: 180, nr: 2 }),
    pr('Esempio: $x^2-2x+5=0$', 'roots', { pr: 'quad', pp: -2, qq: 5 }),
    { label: 'Caso generale: $e^{(\\alpha+i\\beta)t}$', values: { scene: 'exp', ...START.exp } },
    { label: 'Caso generale: la serie di $e^{i\\theta}$', values: { scene: 'exp', gen: true, ek: 'series', th: 2, ns: 5 } },
    pr('Esempio: $e^{i\\pi/2}=i$', 'exp', { ek: 'move', al: 0, be: 1, t: PI / 2 }),
    pr('Esempio: $e^{i\\pi}=-1$', 'exp', { ek: 'move', al: 0, be: 1, t: PI }),
    pr('Esempio: $e^{(-0{,}25+i)t}$, si smorza', 'exp', { ek: 'move', al: -0.25, be: 1, t: 2.5 }),
    pr('Esempio: serie, $\\theta=2$ con 4 termini', 'exp', { ek: 'series', th: 2, ns: 4 }),
    pr('Esempio: serie, $\\theta=\\pi$ con 16 termini', 'exp', { ek: 'series', th: PI, ns: 16 }),
  ],

  // Fuori dalla lezione in basso non c'è la didascalia: si lascia più aria sotto, per la condizione.
  view: p => { const v = V[kindOf(p)]; return guided() ? v : { ...v, ymin: v.ymin - (v.ymax - v.ymin) * 0.12 }; },

  // Cambiando situazione dal menu si riparte dal suo caso generale.
  init(p) {
    if (!guided()) {
      p.twice = false; p.pol = true;
      if (seen && seen.scene !== p.scene && Object.keys(p).every(k => k === 'scene' || p[k] === seen[k])) Object.assign(p, START[p.scene]);
      seen = { ...p };
    }
    return { t: 0 };
  },
  step() {},
  sample: () => ({ t: 0 }),
  graphs: [],

  drawBackground(ctx, cam, colors) {
    const M = palette(colors);
    ctx.fillStyle = M.bg; ctx.fillRect(0, 0, cam.w, cam.h);
    drawPlaneGrid(ctx, cam, M);
  },

  handles(s, p) {
    const h = (id, [x, y]) => ({ id, x, y, r: 34 });
    switch (kindOf(p)) {
      case 'plane': return p.pl === 'sum' ? [h('z', [p.a, p.b]), h('w', [p.c, p.d])] : [h('z', [p.a, p.b])];
      case 'prod': return p.twice ? [h('m', turned(p))] : [h('z', Z(p)), h('w', W(p))];
      case 'pow': return [h('z', Z(p))];
      case 'root': return [h('w', W(p))];
      case 'quad': return [h('u', solve(p)[0])];
      case 'move': return still(p) ? [] : [h('t', expo(p))];
      default: return [h('th', pol(1, p.th))];
    }
  },

  drag(id, x, y, p) {
    const r = (v, k) => Math.round(v * k) / k, k = kindOf(p), a = Math.atan2(y, x);
    // Dopo 360° l'angolo ricomincia da 0. Nel passo della lezione sulle radici invece si ferma, così il giro completo resta visibile.
    const turn = (old, q) => { const c = q + 360 * Math.round((old - q) / 360); return k === 'root' && guided() ? clamp(c, 0, 360) : ((c % 360) + 360) % 360; };
    if (k === 'plane') { const [u, v, m, n] = id === 'z' ? ['a', 'b', 3, 2] : ['c', 'd', 2, 1.5]; p[u] = clamp(r(x, 10), -m, m); p[v] = clamp(r(y, 10), -n, n); return; }
    if (id === 'z') { p.rz = clamp(r(Math.hypot(x, y), 100), 0.6, 1.6); p.tz = turn(p.tz, r(a / RAD, 1)); }
    // Due volte lo stesso giro: si trascina la punta del primo giro, che si aggancia agli angoli notevoli.
    if (id === 'm') { const f = turn(p.tw, r(a / RAD, 1) - p.tz), n = ANGLES.find(q => Math.abs(q - f) <= 4); p.tw = n ?? f; return; }
    if (id === 'w') { p.rw = clamp(r(Math.hypot(x, y), 100), 0.25, 2); p.tw = turn(p.tw, r(a / RAD, 1)); }
    // Il punto del percorso più vicino al dito; a parità di distanza, l'istante più vicino a quello attuale.
    if (id === 't') {
      let best = Infinity, t = p.t;
      for (let i = 0; i <= 628; i++) { const u = Math.min(i / 100, 2 * PI), q = expo(p, u), c = Math.hypot(q[0] - x, q[1] - y) + 0.02 * Math.abs(u - p.t); if (c < best) { best = c; t = u; } }
      p.t = t;
    }
    if (id === 'th') p.th = clamp(r(a < -PI / 2 ? PI : a, 100), 0, PI);
    if (id === 'u') {
      // Fuori dalla retta l'altra soluzione è la coniugata; sulla retta l'altra resta ferma.
      const D = disc(p), m = clamp(r(x, 20), -2, 2);
      if (Math.abs(y) > 0.2) { p.pp = -2 * m; p.qq = clamp(r(m * m + y * y, 100), m * m, 6); return; }
      const v = D < -1e-6 ? m : solve(p)[1][0], hi = Math.min(3, 4 - v, v < 0 ? -3 / v : v > 0 ? 6 / v : 3), u = clamp(r(x, 20), Math.min(hi, Math.max(v, -4 - v)), hi);
      p.pp = -(u + v); p.qq = u * v;
    }
  },

  mount() { stage.reset(); seen = null; },

  draw(P, s, p, ui = {}) {
    const S = stage.begin(P, ui);
    if (!guided() && !ui.snapshot) seen = { ...p };
    (DRAW[p.scene] ?? drawPlane)(P, S, p, ui);
    if (!ui.deriving && !guided()) { const [q, col, txt] = (p.gen && HINT_AB[kindOf(p)]) || HINT[kindOf(p)]; sceneStrip(P, S, [], [hint(P, q, P.M.vec[col], txt)]); }
  },

  regime(s, p) { const k = kindOf(p), n = NOTE[k](p); return { ...n, key: k + n.key, up: guided() ? 0 : 82 }; },

  // Caso generale: la legge in lettere. Esempi: gli stessi conti con i numeri.
  formulas(s, p) {
    const z = C(K.z, 'z'), w = C(K.w, 'w'), r = C(K.z, 'r'), a = C(K.re, 'a'), b = C(K.im, 'b'), th = C(K.ang, '\\theta'), ph = C(K.w, '\\varphi'), key = (h, ...l) => [{ h }, ...l.map(tex => ({ key: true, tex }))];
    const X1 = C(K.z, 'x_1'), X2 = C(K.res, 'x_2');
    switch (kindOf(p)) {
      case 'plane': {
        const zw = C(K.res, 'z+w'), zc = C(K.res, '\\bar{z}'), m = Math.hypot(p.a, p.b);
        if (p.pl === 'sum') return p.gen ? [...key('I due numeri', `${z}=${a}+${b}\\,i\\qquad ${w}=c+d\\,i`), ...key('Somma', `${zw}=(${a}+c)+(${b}+d)\\,i`)]
          : [...key('I due numeri', `${z}=${cx(p.a, p.b)}\\qquad ${w}=${cx(p.c, p.d)}`), ...key('Somma', `${zw}=${cx(p.a + p.c, p.b + p.d)}`)];
        if (p.pl === 'conj') return p.gen ? [...key('Coniugato', `${z}=${a}+${b}\\,i\\qquad ${zc}=${a}-${b}\\,i`), ...key('Prodotto dei due', `${z}\\,${zc}=${a}^2+${b}^2=|${z}|^2`)]
          : [...key('Coniugato', `${z}=${cx(p.a, p.b)}\\qquad ${zc}=${cx(p.a, -p.b)}`), ...key('Prodotto dei due', `${z}\\,${zc}=${num(m * m)}`)];
        return p.gen ? [...key('Forma algebrica', `${z}=${a}+${b}\\,i`), ...(p.pol ? key('Modulo e angolo', `${r}=|${z}|=\\sqrt{${a}^2+${b}^2}`, `${z}=${r}\\,(\\cos${th}+i\\sin${th})`) : [])]
          : [...key('Forma algebrica', `${z}=${cx(p.a, p.b)}`), ...key('Modulo e angolo', `|${z}|${eq(m)}${num(m)}`, ...(m > 1e-6 ? [`${th}${eq(Math.atan2(p.b, p.a) / RAD)}${dg(Math.atan2(p.b, p.a) / RAD)}`] : []))];
      }
      case 'prod': {
        if (p.twice) return key('Che cosa vuol dire', '(-1)\\cdot(-1)=1');
        const zw = C(K.res, 'zw'), sw = C(K.w, 's');
        if (p.gen) return [...key('I moduli si moltiplicano', `|${zw}|=|${z}|\\,|${w}|=${r}\\,${sw}`), ...key('Gli angoli si sommano', `${zw}=${r}${sw}\\,(\\cos(${th}+${ph})+i\\sin(${th}+${ph}))`)];
        const [u, v] = [Z(p), W(p)], q = pol(p.rz * p.rw, (p.tz + p.tw) * RAD), full = p.tz + p.tw, m = p.rz * p.rw;
        return [...key('Moduli', `|${z}|\\,|${w}|${eq(p.rz, p.rw, m)}${num(p.rz)}\\cdot${num(p.rw)}${eq(p.rz, p.rw, m)}${num(m)}`), ...key('Angoli', `${th}+${ph}=${dg(p.tz)}+${dg(p.tw)}=${dg(full)}`, ...(full > 360 - 1e-6 ? [`${dg(full)}\\to${dg(full - 360 * Math.floor((full + 1e-6) / 360))}`] : [])),
          ...key('Prodotto', `${zw}${eq(...u, ...v, ...q)}${cx(...q)}`)];
      }
      case 'pow': {
        const n = Math.round(p.np), q = pol(p.rz ** n, n * p.tz * RAD);
        return p.gen ? key('De Moivre', `${z}^n=${r}^n(\\cos n${th}+i\\sin n${th})`)
          : [...key('Modulo e angolo', `|${z}|^{${n}}=${num(p.rz)}^{${n}}${eq(p.rz ** n)}${num(p.rz ** n)}`, `${n}\\cdot${dg(p.tz)}=${dg(n * p.tz)}`), ...key('Ultima potenza', `${C(K.res, `z^{${n}}`)}${eq(...q)}${cx(...q)}`)];
      }
      case 'root': {
        const n = Math.round(p.nr), R = p.rw ** (1 / n), at = k => pol(R, (p.tw + 360 * k) / n * RAD), sw = C(K.w, 's');
        if (p.gen) return [...key('Si cercano', `${z}^n=${w}\\qquad |${w}|=${sw}`), ...key('Modulo e angoli', `|${z}|=${sw}^{1/n}`, `${C(K.ang, '\\theta_k')}=\\frac{${ph}+k\\cdot360^\\circ}{n}`)];
        return [...key('Si cercano', `${z}^{${n}}${eq(...W(p))}${cx(...W(p))}`), ...(n <= 4 ? key('Radici', ...Array.from({ length: n }, (_, k) => `${C(K.z, `z_${k}`)}${eq(...at(k))}${cx(...at(k))}`))
          : key('Modulo e angoli', `|${z}|=${num(p.rw)}^{1/${n}}${eq(R)}${num(R)}`, `${C(K.ang, '\\theta_k')}=\\frac{${dg(p.tw)}+k\\cdot360^\\circ}{${n}}`))];
      }
      case 'quad': {
        if (p.gen) return [...key('Equazione', 'x^2+p\\,x+q=0'), ...key('Discriminante', '\\Delta=p^2-4q'), ...key('Soluzioni', disc(p) < -1e-6 ? 'x=\\frac{-p\\pm i\\sqrt{-\\Delta}}{2}' : 'x=\\frac{-p\\pm\\sqrt{\\Delta}}{2}')];
        const [u, v] = solve(p), P1 = num(Math.abs(p.pp)), Q = num(Math.abs(p.qq));
        return [...key('Equazione', `x^2${P1 === '0' ? '' : `${p.pp < 0 ? '-' : '+'}${P1 === '1' ? '' : P1}x`}${Q === '0' ? '' : `${p.qq < 0 ? '-' : '+'}${Q}`}=0`), ...key('Soluzioni', `${X1}${eq(...u)}${cx(...u)}`, `${X2}${eq(...v)}${cx(...v)}`)];
      }
      case 'move': {
        const q = expo(p), al = num(p.al), m = Math.exp(p.al * p.t);
        if (p.gen) return [...key('Forma generale', `${z}=e^{(\\alpha+i\\beta)t}=e^{\\alpha t}(\\cos\\beta t+i\\sin\\beta t)`), ...key('Velocità', `${C(K.v, "z'")}=(\\alpha+i\\beta)\\,${z}`)];
        if (zero(p.al) && zero(p.be - 1)) return [...key('Formula di Eulero', `e^{it}=${C(K.re, '\\cos t')}+i\\,${C(K.im, '\\sin t')}`), ...key('In questo istante', p.t < 1e-6 ? 'e^{0}=1' : `e^{i${arcTeX(p.t)}}${eq(...q)}${cx(...q)}`)];
        return [...key('Esponente', `${z}=e^{${zero(p.be) ? al : zero(p.be - 1) && !zero(p.al) ? `(${al}+i)` : `${zero(p.al) ? '' : `(${al}+`}${num(p.be)}\\,i${zero(p.al) ? '' : ')'}`}\\,t}`), ...key('In questo istante', `t${eq(p.t)}${num(p.t)}\\qquad |${z}|=e^{\\alpha t}${eq(m)}${num(m)}`)];
      }
      default: {
        const n = Math.round(p.ns), q = terms(p.th, n).pop(), e = pol(1, p.th);
        return p.gen ? [...key('Serie', 'e^{i\\theta}=\\sum_{k=0}^{\\infty}\\frac{(i\\theta)^k}{k!}'), ...key('Punto sul cerchio', `e^{i\\theta}=${C(K.re, '\\cos\\theta')}+i\\,${C(K.im, '\\sin\\theta')}`)]
          : [...key('Somma dei termini', `${C(K.res, `S_{${n}}`)}${eq(...q)}${cx(...q)}`), ...key('Punto sul cerchio', `${C(K.ang, 'e^{i\\theta}')}${eq(...e)}${cx(...e)}`)];
      }
    }
  },

  derivation: p => derivations().filter(d => d.on === kindOf(p)),

  lesson: {
    base: {},
    steps: [
      { title: 'Cambiare segno è girare', set: { scene: 'prod', twice: true, rz: 1.5, tz: 0, rw: 1, tw: 180 },
        say: 'Sulla retta, moltiplicare per $-1$ porta un numero dall’altra parte dello zero: è mezzo giro. Farlo due volte riporta al punto di partenza, e infatti $(-1)(-1) = 1$.',
        goal: { ask: 'Prova tu: trascina il punto sul cerchio. Quale angolo $[acc \\varphi]$, ripetuto due volte, porta $[vel z]$ in $-z$?', only: ['tw'], test: p => Math.abs(p.tw - 90) < 9 || Math.abs(p.tw - 270) < 9,
          ok: 'Un quarto di giro. Lo chiamiamo $i$: fatto due volte cambia segno, cioè $i^2 = -1$. Sulla retta non esiste, perché a metà strada si passa fuori.' } },
      { title: 'Un numero con due coordinate', set: { scene: 'plane', pol: false, a: 2, b: 1.5 },
        say: 'Fuori dalla retta servono due numeri: $[friction a]$ passi in orizzontale e $[normal b]$ passi nella direzione di $i$. Il punto si scrive $[vel z] = [friction a] + [normal b]\\,i$, un numero complesso.',
        goal: { ask: 'Prova tu: porta $[vel z]$ sull’asse verticale.', only: ['a'], test: p => Math.abs(p.a) < 0.25,
          ok: 'Resta solo un multiplo di $i$: è un immaginario puro. Sull’asse orizzontale ci sono invece tutti i numeri reali, che quindi sono anche complessi.' } },
      { title: 'Sommare è spostarsi', set: { scene: 'plane', pl: 'sum', a: 2, b: 1, c: -1, d: 1 },
        say: 'Per sommare si fa partire la freccia di $[acc w]$ dalla punta di $[vel z]$. In formule: reali con reali, $i$ con $i$.',
        goal: { ask: 'Prova tu: cambia $d$ finché la somma cade sulla retta reale.', only: ['d'], test: p => Math.abs(p.b + p.d) < 0.25,
          ok: 'Le parti immaginarie si cancellano: una sale quanto l’altra scende.' } },
      { title: 'Distanza e specchio', set: { scene: 'plane', pl: 'conj', a: 2, b: 1.5 }, derive: 'mod',
        say: 'La distanza da zero è il modulo $|z|$, e si trova con Pitagora. Cambiando segno a $[normal b]$ si ottiene il coniugato $[applied \\bar{z}]$, riflesso nella retta reale: stesso modulo.',
        goal: { ask: 'Prova tu: fai coincidere $[vel z]$ e $[applied \\bar{z}]$.', only: ['b'], test: p => Math.abs(p.b) < 0.2,
          ok: 'Succede solo per i numeri reali. E il prodotto $z\\,\\bar{z} = |z|^2$ è sempre reale: serve per dividere.' } },
      { title: 'Modulo e angolo', set: { scene: 'plane', a: 1.5, b: 0.5 },
        say: 'Lo stesso punto si trova anche dicendo quanto è lontano da zero e in che direzione: modulo $[vel r]$ e angolo $[tension \\theta]$, che si chiama argomento. Come sul cerchio, $a = r\\cos\\theta$ e $b = r\\sin\\theta$.',
        goal: { ask: 'Prova tu: cambia $[normal b]$ finché l’angolo è di 45°.', only: ['b'], test: p => Math.abs(p.b - p.a) < 0.13,
          ok: 'Parte reale e parte immaginaria sono uguali. L’angolo è definito a meno di giri interi: 45° e 405° sono la stessa direzione.' } },
      { title: 'Moltiplicare: girare e allungare', set: { scene: 'prod', rz: 1.5, tz: 30, rw: 1, tw: 60 }, derive: 'polar',
        say: 'Moltiplicare per $i$ è un quarto di giro. E per un $[acc w]$ qualsiasi? Il triangolo di $0$, $1$ e $[acc w]$ si ritrova, girato, sopra $[vel z]$: ciò che $[acc w]$ è per 1, $[applied zw]$ lo è per $[vel z]$.',
        goal: { ask: 'Prova tu: fai diventare $[applied zw]$ lungo il doppio di $[vel z]$.', only: ['rw'], test: p => p.rw >= 1.9,
          ok: 'I moduli si moltiplicano e gli angoli si sommano, qualunque siano $z$ e $w$.' } },
      { title: 'Un esempio: tornare a 1', set: { scene: 'prod', gen: false, rz: Math.SQRT2, tz: 45, rw: Math.SQRT1_2, tw: 180 },
        say: 'Qui $[vel z] = 1 + i$ ha modulo $\\sqrt{2}$, mentre $[acc w]$ ha modulo $1/\\sqrt{2}$: il prodotto è sempre lungo 1.',
        goal: { ask: 'Prova tu: gira $[acc w]$ finché il prodotto è proprio 1.', only: ['tw'], test: p => Math.abs(p.tw - 315) < 9,
          ok: '315° è come dire $-45°$. L’inverso di $z$ ha modulo $1/r$ e angolo opposto, e dividere per $z$ è moltiplicare per il suo inverso.' } },
      { title: 'Ripetere lo stesso passo', set: { scene: 'roots', pr: 'pow', rz: 1.15, tz: 40, np: 8 }, derive: 'moivre',
        say: 'Le potenze di $[vel z]$ ripetono ogni volta lo stesso giro e lo stesso allungamento: si forma una spirale.',
        goal: { ask: 'Prova tu: trova il modulo per cui la spirale diventa un cerchio.', only: ['rz'], test: p => Math.abs(p.rz - 1) < 0.03,
          ok: 'Con modulo 1 si gira soltanto. In generale $z^n$ ha modulo $r^n$ e angolo $n\\theta$: è la formula di De Moivre.' } },
      { title: 'Tornare indietro: le radici', set: { scene: 'roots', pr: 'root', rw: 1.5, tw: 60, nr: 3 }, derive: 'roots',
        say: 'Quali numeri, elevati alla $n$, danno $[acc w]$? Il modulo è la radice di quello di $w$. L’angolo, moltiplicato per $n$, deve dare $\\varphi$ più un certo numero di giri interi: le possibilità sono più di una.',
        goal: { ask: 'Prova tu: porta l’indice a $n = 6$.', only: ['nr'], test: p => Math.round(p.nr) === 6,
          ok: 'Le radici di indice $n$ sono sempre $n$, a $360^\\circ/n$ una dall’altra: formano un poligono regolare.' } },
      { title: 'Un esempio: radici cubiche', set: { scene: 'roots', gen: false, pr: 'root', rw: 1, tw: 0, nr: 3 },
        say: 'Le radici cubiche di 1 hanno modulo 1 e angoli 0°, 120° e 240°. Sulla retta se ne vede una sola.',
        goal: { ask: 'Prova tu: gira $[acc w]$ finché una delle radici cade in $-1$.', only: ['tw'], test: p => Math.abs(p.tw - 180) < 9,
          ok: 'È $w = -1$, perché $(-1)^3 = -1$. Le altre due sono coniugate, una sopra e una sotto la retta.' } },
      { title: 'Una radice cambia posto', set: { scene: 'roots', pr: 'root', rw: 1.5, tw: 0, nr: 3 },
        say: 'Segui la radice $[vel z_0]$, quella con la freccia, mentre $[acc w]$ si muove: gira tre volte più piano.',
        goal: { ask: 'Prova tu: fai fare a $[acc w]$ un giro completo.', only: ['tw'], test: p => p.tw >= 342,
          ok: '$[acc w]$ è tornato al suo posto, $[vel z_0]$ no: è finita dov’era la radice successiva. Per questo tra i complessi non si parla di «la» radice, ma delle radici.' } },
      { title: 'Le equazioni senza soluzioni', set: { scene: 'roots', pr: 'quad', pp: -2, qq: 0 }, derive: 'quad',
        say: 'L’equazione $x^2 + px + q = 0$ ha qui due soluzioni reali, sulla retta. Che cosa succede quando $\\Delta$ diventa negativo?',
        goal: { ask: 'Prova tu: alza $q$ fino a superare 1,5.', only: ['qq'], test: p => p.qq >= 1.5,
          ok: 'Le soluzioni si incontrano e poi escono dalla retta, una sopra e una sotto: sono coniugate. Tra i complessi ogni polinomio di grado $n \\ge 1$ ha $n$ soluzioni, contate con la loro molteplicità.' } },
      { title: 'Che cosa vuol dire elevare a i', set: { scene: 'exp', gen: false, ek: 'move', al: 0, be: 1, t: PI / 4 }, derive: 'move',
        say: 'La funzione $e^{kt}$ ha derivata $k$ volte sé stessa. Con $k = i$ la velocità $[acc z\']$ è la posizione $[vel z]$ girata di 90°: non ci si allontana mai, si gira.',
        goal: { ask: 'Prova tu: porta il punto a mezzo giro.', only: ['t'], test: p => Math.abs(p.t - PI) < 0.16,
          ok: 'A $t = \\pi$ il punto è in $-1$, quindi $e^{i\\pi}$ vale $-1$. In generale $e^{it} = \\cos t + i \\sin t$ e si chiama formula di Eulero.' } },
      { title: 'La stessa cosa con le serie', set: { scene: 'exp', ek: 'series', th: 2, ns: 3 }, derive: 'series',
        say: 'Mettiamo $i\\theta$ nella serie di $e^x$. Ogni termine contiene una $i$ in più, quindi gira di 90° rispetto al precedente.',
        goal: { ask: 'Prova tu: aggiungi termini finché la spezzata arriva sul punto del cerchio.', only: ['ns'], test: p => miss(p) < 0.05,
          ok: 'I termini orizzontali sono la serie del coseno, quelli verticali la serie del seno.' } },
      { title: 'Il caso generale: girare e smorzarsi', set: { scene: 'exp', ek: 'move', al: 0, be: 1, t: 5 }, derive: 'damp',
        say: 'Un esponente qualsiasi ha anche una parte reale: $(\\alpha + i\\beta)\\,t$. Con $\\alpha$ diverso da zero la velocità non è più perpendicolare alla posizione.',
        goal: { ask: 'Prova tu: porta $\\alpha$ sotto $-0{,}1$.', only: ['al'], test: p => p.al <= -0.1,
          ok: 'Il punto gira e si avvicina a zero. La sua parte reale, in arancione, oscilla e si spegne come la molla con attrito: $\\alpha$ è lo smorzamento, $\\beta$ il ritmo.' } },
      { title: 'Un piano di numeri', set: { scene: 'prod', rz: 1.5, tz: 30, rw: 1.4, tw: 75 },
        say: 'Siamo partiti da un’equazione senza soluzione, $x^2 = -1$, e abbiamo trovato un piano dove sommare è spostarsi e moltiplicare è girare. Prossima tappa: le superfici, dove il piano diventa il punto di partenza di una funzione.' },
    ],
  },

  theory: `
<h2>Numeri complessi</h2>
<p>Un numero complesso è $z = a + b\\,i$ con $a, b$ reali e $i^2 = -1$. $a$ è la parte reale, $b$ la parte immaginaria. L'insieme si indica con $\\mathbb{C}$ e contiene $\\mathbb{R}$ (i numeri con $b = 0$).</p>

<h3>Operazioni</h3>
$$(a + bi) + (c + di) = (a + c) + (b + d)\\,i$$
$$(a + bi)(c + di) = (ac - bd) + (ad + bc)\\,i$$
<p><b>Coniugato</b> $\\bar{z} = a - bi$, <b>modulo</b> $|z| = \\sqrt{a^2 + b^2}$. Vale $z\\,\\bar{z} = |z|^2$, quindi per $z \\ne 0$:</p>
$$\\frac{1}{z} = \\frac{\\bar{z}}{|z|^2}$$

<h3>Forma trigonometrica ed esponenziale</h3>
$$z = r(\\cos\\theta + i\\sin\\theta) = r\\,e^{i\\theta} \\qquad r = |z|$$
<p>L'angolo $\\theta$ (l'<b>argomento</b>) è definito a meno di giri interi, e per $z = 0$ non è definito. Nel prodotto i moduli si moltiplicano e gli argomenti si sommano; nel quoziente si dividono e si sottraggono.</p>

<h3>Potenze e radici</h3>
$$z^n = r^n(\\cos n\\theta + i\\sin n\\theta)$$
<p>Se $w \\ne 0$ ha modulo $s$ e argomento $\\varphi$, l'equazione $z^n = w$ ha esattamente $n$ soluzioni:</p>
$$z_k = \\sqrt[n]{s}\\; e^{i(\\varphi + 2k\\pi)/n} \\qquad k = 0, 1, \\ldots, n-1$$

<h3>Teorema fondamentale dell'algebra</h3>
<p>Ogni polinomio di grado $n \\ge 1$ a coefficienti complessi ha $n$ radici in $\\mathbb{C}$, contate con la loro molteplicità. Se i coefficienti sono reali, le radici non reali sono a coppie coniugate.</p>
<div class="box"><b>Attenzione:</b> in $\\mathbb{C}$ non c'è un ordine compatibile con le operazioni: scrivere $z &gt; w$ non ha senso. Si confrontano solo i moduli.</div>

<h3>Formula di Eulero</h3>
$$e^{i\\theta} = \\cos\\theta + i\\sin\\theta \\qquad e^{(\\alpha + i\\beta)t} = e^{\\alpha t}(\\cos\\beta t + i\\sin\\beta t)$$
<p>Ne seguono $\\cos\\theta = \\dfrac{e^{i\\theta} + e^{-i\\theta}}{2}$ e $\\sin\\theta = \\dfrac{e^{i\\theta} - e^{-i\\theta}}{2i}$.</p>

<h3>Ritorno alle equazioni differenziali</h3>
<p>Se $y'' + p\\,y' + q\\,y = 0$ ha $\\Delta &lt; 0$, l'equazione caratteristica ha soluzioni coniugate $\\lambda = \\alpha \\pm i\\beta$. Una soluzione reale è la somma di un esponenziale complesso e del suo coniugato, cioè il doppio di una parte reale:</p>
$$y = 2\\,\\mathrm{Re}\\left(c\\,e^{(\\alpha + i\\beta)x}\\right) = e^{\\alpha x}(A\\cos\\beta x + B\\sin\\beta x)$$
<p>Il segno di $\\alpha$ dice se le oscillazioni si spengono, restano uguali o crescono. In elettrotecnica l'unità immaginaria si scrive $j$, perché $i$ è la corrente.</p>

<h3>Esercizi</h3>
<details><summary>1. Scrivi $\\dfrac{3 + i}{1 - i}$ in forma algebrica.</summary><p>Moltiplichiamo sopra e sotto per $1 + i$: $\\dfrac{(3 + i)(1 + i)}{2} = \\dfrac{2 + 4i}{2} = 1 + 2i$.</p></details>
<details><summary>2. Calcola $(1 + i)^8$.</summary><p>$1 + i$ ha modulo $\\sqrt{2}$ e argomento $\\pi/4$. Quindi $(1 + i)^8 = 2^4\\,e^{2\\pi i} = 16$.</p></details>
<details><summary>3. Trova le radici cubiche di $-8$.</summary><p>Modulo 2, argomenti $\\pi/3$, $\\pi$, $5\\pi/3$: $1 + i\\sqrt{3}$, $-2$ e $1 - i\\sqrt{3}$.</p></details>
<details><summary>4. Risolvi $x^2 - 4x + 13 = 0$.</summary><p>$\\Delta = 16 - 52 = -36$, quindi $x = \\dfrac{4 \\pm 6i}{2} = 2 \\pm 3i$.</p></details>
<details><summary>5. Ricava $\\cos 2\\theta$ e $\\sin 2\\theta$ con De Moivre.</summary><p>$(\\cos\\theta + i\\sin\\theta)^2 = \\cos^2\\theta - \\sin^2\\theta + 2i\\sin\\theta\\cos\\theta$. Parte reale: $\\cos 2\\theta = \\cos^2\\theta - \\sin^2\\theta$. Parte immaginaria: $\\sin 2\\theta = 2\\sin\\theta\\cos\\theta$.</p></details>
`,
};
