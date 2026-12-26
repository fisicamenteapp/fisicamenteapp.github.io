// «Carrucole e funi»: la fune inestensibile lega gli spostamenti, la tensione lega le forze.
// Un solo grado di libertà x (spostamento del corpo 1, o corda tirata nel paranco): tutta la geometria si ricava da x,
// quindi la fune ha lunghezza costante per costruzione. Forze costanti a tratti: ogni passo è esatto.
// Scene: atwood (carrucola ideale o con massa), table (attrito statico e dinamico), mobile (a₂ = 2a₁), hoist (paranco con n tratti).

import { clamp, tn } from '../core/math.js';
import { blockM, pulleyM, ropeM, tex, texBox, palette } from '../core/manim.js';
import { forceScale, scaleBar } from '../core/forces.js';
import { camera3d, background3d, orbit3d } from '../core/view3d.js';
import { solidScene } from '../core/solid3d.js';
import { Stage, C, CT, brace, rate01, symVal } from '../core/annot.js';
import { wallM } from '../core/osc.js';
import { sceneStrip, hint } from '../core/strip.js';
import { uq } from '../core/units.js';

const stage = new Stage(), back = background3d('pulleys', { default3d: true, labels: false });
const lessonOn = () => ['guided', 'lesson', 'deriving', 'clean-capture'].some(c => document.body.classList.contains(c));
let view3 = null, ink = null;      // ultima camera 3D e palette, per toccare e trascinare a camera girata
// Forze spente finché non si toccano i simboli: sul tavolo peso e reazione si annullano e non decidono il moto; la somma si accende a richiesta.
const off = new Set(['table:P1', 'table:N', 'sum1', 'sum2']);
const forceId = (p, id) => (is(p, 'table') && (id === 'P1' || id === 'N') ? 'table:' + id : id);
const lit = (p, id) => (id.startsWith('sum') ? !lessonOn() && !off.has(id) : lessonOn() || !off.has(forceId(p, id)));
const G = 9.81, PI = Math.PI, T = s => `\\text{${s}}`;
const is = (p, s) => p.scene === s;
const guided = () => document.body.classList.contains('guided');
const lab = (P, x, y, s, color, dx = 0, dy = 0, o = {}) => { const [a, b] = P.S(x, y); tex(P, a + dx, b + dy, s, { size: 16, color, halo: P.M.bg, ...o }); };
const side = m => clamp(0.42 * Math.cbrt(m), 0.38, 0.88);

/* ---------------- Geometria (metri): tutto in funzione di x ---------------- */

const TOP = 5.2;                                                    // soffitto
const AT = { y: 4.2, R: 0.5, y0: 1.9 };                             // Atwood
const TB = { top: 2.8, edge: 0.9, R: 0.28, h: 0.24, x0: -2.4, y0: 1.95 };   // tavolo: bordo, carrucola, quota della fune
const MO = { y: 4.4, R: 0.4, yc0: 2.55, y20: 2, hook: 0.25 };       // carrucola mobile
const HO = { w: 0.5, up: 4.5, low: 1.65, hand: 3.95, max: 3.5 };    // paranco: passo dei tratti, assi delle carrucole, mano

const arc = (cx, cy, R, a0, a1, n = 24) => Array.from({ length: n + 1 }, (_, i) => { const a = a0 + (a1 - a0) * i / n; return [cx + R * Math.cos(a), cy + R * Math.sin(a)]; });
const strand = (p, j) => (j - (p.n + 2) / 2) * HO.w;                // ascissa del tratto j = 1 … n+1 (l'ultimo va alla mano)

function geo(p, x) {
  const h1 = side(p.m1), h2 = side(p.m2);
  if (is(p, 'atwood')) {
    const y1 = AT.y0 - x, y2 = AT.y0 + x;
    return { h1, h2, b1: [-AT.R, y1], b2: [AT.R, y2], rope: [[-AT.R, y1 + h1 / 2], ...arc(0, AT.y, AT.R, PI, 0), [AT.R, y2 + h2 / 2]], wheels: [[0, AT.y, AT.R, x / AT.R]] };
  }
  if (is(p, 'table')) {
    const xb = TB.x0 + x, y2 = TB.y0 - x, cx = TB.edge + TB.R, cy = TB.top + TB.h - TB.R;
    return { h1, h2, b1: [xb, TB.top + h1 / 2], b2: [cx + TB.R, y2], rope: [[xb + h1 / 2, TB.top + TB.h], ...arc(cx, cy, TB.R, PI / 2, 0, 14), [cx + TB.R, y2 + h2 / 2]], wheels: [[cx, cy, TB.R, -x / TB.R]] };
  }
  if (is(p, 'mobile')) {
    const yc = MO.yc0 - x, y2 = MO.y20 + 2 * x, R = MO.R;
    return { h1, h2, yc, b1: [-1.5 * R, yc - R - MO.hook - h1 / 2], b2: [1.5 * R, y2], rope: [[-2.5 * R, TOP], ...arc(-1.5 * R, yc, R, PI, 2 * PI), ...arc(0.5 * R, MO.y, R, PI, 0), [1.5 * R, y2 + h2 / 2]], wheels: [[-1.5 * R, yc, R, -x / R], [0.5 * R, MO.y, R, 2 * x / R]] };
  }
  const n = p.n, up = x / n, yl = HO.low + up, R = HO.w / 2, X = j => strand(p, j), even = n % 2 === 0, rope = [[X(1), even ? TOP : yl]], wheels = [];
  for (let j = 1; j <= n; j++) {
    const top = (j % 2 === 0) === even, cx = X(j) + R;              // carrucola fissa sopra o mobile sotto, fra i tratti j e j+1
    rope.push(...arc(cx, top ? HO.up : yl, R, PI, top ? 0 : 2 * PI, 14));
    wheels.push([cx, top ? HO.up : yl, R, (top ? -1 : 1) * j * up / R, top]);
  }
  rope.push([X(n + 1), HO.hand - x]);
  const hl = clamp(0.16 * Math.cbrt(p.mL), 0.4, 0.95);
  return { hl, up, yl, xl: (X(1) + X(n)) / 2, load: [(X(1) + X(n)) / 2, yl - 0.45 - hl / 2], hand: [X(n + 1), HO.hand - x], rope, wheels };
}
const ropeLen = r => r.slice(1).reduce((L, q, i) => L + Math.hypot(q[0] - r[i][0], q[1] - r[i][1]), 0);

// Fine corsa: un corpo tocca terra oppure arriva alla carrucola.
function limits(p) {
  const h1 = side(p.m1) / 2, h2 = side(p.m2) / 2, e = 0.08;
  if (is(p, 'atwood')) { const top = AT.y - AT.R - e; return [-Math.min(AT.y0 - h2, top - h1 - AT.y0), Math.min(AT.y0 - h1, top - h2 - AT.y0)]; }
  if (is(p, 'table')) return [-Math.min(1.2, TB.top + TB.h - 2 * TB.R - e - h2 - TB.y0), Math.min(TB.y0 - h2, TB.edge - e - TB.x0 - h1)];
  if (is(p, 'mobile')) return [-Math.min(MO.y - MO.R - MO.yc0, (MO.y20 - h2) / 2), Math.min(MO.yc0 - MO.R - MO.hook - 2 * h1, (MO.y - MO.R - e - h2 - MO.y20) / 2)];
  return [0, Math.min(p.s, HO.max)];
}
const start = p => { const [a, b] = limits(p); return is(p, 'hoist') ? clamp(p.x0, 0, b) : clamp(p.x0, a, b); };

/* ---------------- Dinamica ---------------- */

// Accelerazione di x, tensioni e attrito; v decide fra attrito statico e dinamico. x cresce quando scende m₁ (sul tavolo: quando scende m₂).
const mud = p => Math.min(p.mud, p.mus);
function dyn(p, v) {
  const P1 = p.m1 * G, P2 = p.m2 * G;
  if (is(p, 'atwood')) { const a = (P1 - P2) / (p.m1 + p.m2 + p.Mp / 2); return { a, a1: a, a2: a, T1: p.m1 * (G - a), T2: p.m2 * (G + a), P1, P2 }; }
  if (is(p, 'mobile')) { const a = (P1 - 2 * P2) / (p.m1 + 4 * p.m2), t = p.m2 * (G + 2 * a); return { a, a1: a, a2: 2 * a, T1: 2 * t, T2: t, P1, P2 }; }
  if (is(p, 'table')) {
    const lim = p.mus * P1;
    if (v <= 1e-9 && P2 <= lim + 1e-9) return { a: 0, a1: 0, a2: 0, T1: P2, T2: P2, f: P2, lim, rest: true, P1, P2 };
    const f = mud(p) * P1, a = (P2 - f) / (p.m1 + p.m2), t = p.m2 * (G - a);
    return { a, a1: a, a2: a, T1: t, T2: t, f, lim, P1, P2 };
  }
  const W = p.mL * G; return { a: 0, W, F: W / p.n };
}
const HOIST_T = p => 1.2 + 0.7 * Math.min(p.s, HO.max);              // il paranco si tira piano: partenza e arrivo dolci
const soft = q => q ** 3 * (10 - 15 * q + 6 * q * q);
const energy = (s, p) => {
  const g = geo(p, s.x), v2 = is(p, 'mobile') ? 4 * s.v * s.v : s.v * s.v;
  return { K: (p.m1 * s.v * s.v + p.m2 * v2 + (is(p, 'atwood') ? p.Mp / 2 : 0) * s.v * s.v) / 2, U: G * ((is(p, 'table') ? 0 : p.m1 * g.b1[1]) + p.m2 * g.b2[1]) };
};

/* ---------------- Disegno ---------------- */

// Fune con dei segni fissati alla corda: scorrono con lei, e la loro distanza non cambia.
function drawRope(P, r) {
  const M = P.M, step = 0.4;
  ropeM(P, M, r);
  for (let i = 1, L = 0, next = step; i < r.length; i++) {
    const [a, b] = [r[i - 1], r[i]], d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    for (; next <= L + d; next += step) { const q = (next - L) / d; P.circle(a[0] + (b[0] - a[0]) * q, a[1] + (b[1] - a[1]) * q, 2.6, { fill: M.rope }); }
    L += d;
  }
}
// Ingombro verticale sullo schermo [alto, basso] di un blocco cubico (anche a camera 3D ruotata).
function boxY(P, V, [bx, by], h) {
  if (!V) return [P.S(bx, by + h / 2)[1], P.S(bx, by - h / 2)[1]];
  let lo = Infinity, hi = -Infinity;
  for (const sx of [-0.5, 0.5]) for (const sy of [-0.5, 0.5]) for (const sz of [-0.45, 0.45]) {
    const y = P.flat(...V.p(bx + sx * h, by + sy * h, sz * h))[1];
    if (y < lo) lo = y; if (y > hi) hi = y;
  }
  return [lo, hi];
}
// Forza verticale o orizzontale con il nome di fianco (sx = −1 a sinistra, +1 a destra, 0 sopra); span evita che frecce corte spingano la scritta sul blocco.
function force(P, S, key, x, y, dx, dy, color, label, sx, span = null) {
  if (Math.hypot(dx, dy) * P.cam.scale < 3) return;
  P.arrow(x, y, x + dx, y + dy, { color, key, width: 3.6 });
  if (S.snap) return;
  const [a0, b0] = P.S(x, y), [a, b] = P.S(x + dx, y + dy), B = texBox(P, label, 16), al = rate01(S.grow('arr:' + key));
  const tx = sx ? a + sx * (B.w / 2 + 15) : dx >= 0 ? Math.max(a + Math.max(0, B.w / 2 - 12), a0 + B.w / 2 + 6) : Math.min(a - Math.max(0, B.w / 2 - 12), a0 - B.w / 2 - 6);
  const ty = sx ? (span ? (dy > 0 ? Math.min(b + 8, span[0] - B.bot - 5) : Math.max(b - 8, span[1] - B.top + 5)) : (dy > 0 ? Math.min(b + 8, b0 - 4) : Math.max(b - 8, b0 + 4))) : b - 18;
  tex(P, tx, ty, label, { size: 16, color: P.M.vec[color], halo: P.M.bg, alpha: al });
}
const val = (P, p, sym, u, v, d) => (p.num ? symVal(P, sym, uq(u, v, d)) : sym);
function body(P, S, p, key, [x, y], h, color, name, ui, V) {
  const sz = clamp(Math.round(h * P.cam.scale * 0.45), 10, V ? 16 : 14), B = texBox(P, name, sz), dy = -(B.top + B.bot) / 2;
  if (V) { const [a, b] = P.flat(...V.p(x, y, h * 0.45)); tex(P, a, b + dy - 1, name, { size: sz, color: '#fff', halo: null }); return; }   // sulla faccia davanti
  blockM(P, P.M, x, y, { w: h, h, color, grow: S.born(key), selected: ui.active === key });
  lab(P, x, y, name, P.M.text, 0, dy, { size: sz, halo: null });
}

// Gli oggetti pieni: supporti, ruote, fune e masse. La fune parte dal corpo 1 (o dal soffitto): `from` tiene i segni attaccati alla corda.
const DZ = 0.17, plate = (x, y0, y1) => [-DZ, DZ].map(z => ({ c: [x, (y0 + y1) / 2, z], s: [0.09, Math.abs(y1 - y0), 0.045], color: 'solid', cast: false }));
const beam = (x0, x1) => ({ c: [(x0 + x1) / 2, TOP + 0.13, 0], s: [x1 - x0, 0.26, 0.9], color: 'solid' });
const rodY = (x, y0, y1, w = 0.07) => ({ c: [x, (y0 + y1) / 2, 0], s: [w, Math.abs(y1 - y0), w], color: 'steel', cast: false });
const cube = ([x, y], h, color) => ({ c: [x, y, 0], s: [h, h, h * 0.9], color });
function solids(p, g, s) {
  const wheels = g.wheels.map(w => ({ c: [w[0], w[1]], r: w[2], spin: w[3] })), boxes = [], first = g.rope[0];
  if (is(p, 'hoist')) {
    const X = j => strand(p, j), odd = p.n % 2 === 1, low = g.wheels.filter(w => !w[4]), xs = [...low.map(w => w[0]), g.xl, ...(odd ? [X(1)] : [])], a = Math.min(...xs) - 0.06, b = Math.max(...xs) + 0.06, yb = g.yl - 0.33;
    boxes.push({ ...cube(g.load, g.hl, 'red') }, beam(X(1) - 0.45, X(p.n + 1) + 0.35));
    for (const z of [-DZ, DZ]) boxes.push({ c: [(a + b) / 2, g.yl, z], s: [b - a, 0.1, 0.045], color: 'solid', cast: false });
    boxes.push(...plate(g.xl, yb, g.yl), { c: [g.xl, yb, 0], s: [0.16, 0.08, 2 * DZ + 0.05], color: 'solid', cast: false }, rodY(g.xl, yb, g.load[1] + g.hl / 2));
    if (odd) boxes.push({ c: [X(1), g.yl, 0], s: [0.12, 0.1, 2 * DZ], color: 'solid', cast: false });
    g.wheels.forEach(w => { if (w[4]) boxes.push(...plate(w[0], w[1] - 0.06, TOP)); });
    boxes.push({ c: [g.hand[0], g.hand[1], 0], s: [0.3, 0.09, 0.09], color: 'pink', cast: false });
    return { boxes, wheels, rope: { pts: g.rope, from: 0 }, cx: g.xl, wheelW: 0.17 };
  }
  boxes.push(cube(g.b1, g.h1, 'blue'), cube(g.b2, g.h2, 'red'));
  if (is(p, 'table')) {
    const x0 = -3.6, x1 = TB.edge, b = TB.top, [wx, wy] = g.wheels[0];
    boxes.push({ c: [(x0 + x1) / 2, b - 0.09, 0], s: [x1 - x0, 0.18, 1.7], color: 'solid', mu: p.mus });
    for (const x of [x0 + 0.2, x1 - 0.2]) for (const z of [-0.68, 0.68]) boxes.push({ c: [x, (b - 0.18) / 2, z], s: [0.15, b - 0.18, 0.15], color: 'solid' });
    for (const z of [-DZ, DZ]) boxes.push({ c: [(x1 - 0.12 + wx + 0.05) / 2, wy, z], s: [wx + 0.17 - x1, 0.09, 0.045], color: 'steel', cast: false });
    return { boxes, wheels, rope: { pts: g.rope, from: 0 }, cx: -0.8, far: 10 };
  }
  const top = g.wheels.at(-1); boxes.push(beam(-1.7, 1.7), ...plate(top[0], top[1] - 0.07, TOP));
  if (is(p, 'mobile')) {
    const x = g.b1[0], yb = g.yc - MO.R - 0.12;
    boxes.push(...plate(x, yb, g.yc + 0.07), { c: [x, yb, 0], s: [0.16, 0.08, 2 * DZ + 0.05], color: 'solid', cast: false }, rodY(x, yb, g.b1[1] + g.h1 / 2));
  }
  return { boxes, wheels, rope: { pts: g.rope, from: 0 } };
}

function drawPair(P, S, s, p, ui, V) {
  const M = P.M, g = geo(p, s.x), d = dyn(p, s.v), g0 = geo(p, s.xs), tb = is(p, 'table'), mo = is(p, 'mobile'), at = is(p, 'atwood');
  const fs = forceScale(S, [d.P1, d.P2, d.T1, d.T2]), kf = fs.k / P.cam.scale, moved = Math.abs(s.x - s.xs) > 0.12;
  if (V) solidScene(solids(p, g, s));
  else {
    P.ground(0);
    if (tb) {
      const x0 = -3.6, b = TB.top;
      for (const x of [x0 + 0.25, TB.edge - 0.35]) P.poly([[x - 0.07, 0], [x + 0.07, 0], [x + 0.07, b - 0.1], [x - 0.07, b - 0.1]], { fill: M.solid, stroke: M.solidEdge });
      P.poly([[x0, b], [TB.edge, b], [TB.edge, b - 0.16], [x0, b - 0.16]], { fill: M.solid, stroke: M.solidEdge });
      P.line([[TB.edge - 0.05, b - 0.08], [g.wheels[0][0], g.wheels[0][1]]], { color: M.solidEdge, width: 3 });
    } else {
      wallM(P, [-1.7, TOP], [1.7, TOP], { nx: 0, ny: -1 });
      const w = g.wheels.at(-1); P.line([[w[0], TOP], [w[0], w[1]]], { color: M.solidEdge, width: 3 });
    }
    if (mo) P.line([[g.b1[0], g.yc], [g.b1[0], g.b1[1] + g.h1 / 2]], { color: M.solidEdge, width: 3 });
    drawRope(P, g.rope);
    g.wheels.forEach(w => pulleyM(P, M, w[0], w[1], w[2], w[3], {}));
  }
  if (at && p.Mp > 0) lab(P, 0, AT.y, 'M', M.vec.friction, 0, V ? 5 : -16, { size: 15 });
  body(P, S, p, 'm1', g.b1, g.h1, 'blue', 'm_1', ui, V); body(P, S, p, 'm2', g.b2, g.h2, 'red', 'm_2', ui, V);
  // Quanto si è spostato ciascuno, dalla posizione di partenza.
  if (mo && moved && !p.showF) for (const [k, sg, col, l] of [['b1', -1, 'vel', 'h'], ['b2', 1, 'weight', '2h']]) {
    const x = g[k][0] + sg * (g[k === 'b1' ? 'h1' : 'h2'] / 2 + 0.12), y0 = g0[k][1], y1 = g[k][1];
    P.line([[g[k][0], y0], [x, y0]], { color: M.vec[col], width: 1.4, dash: [4, 5], alpha: 0.8 });
    brace(P, [x, Math.min(y0, y1)], [x, Math.max(y0, y1)], val(P, p, l, 'm', Math.abs(y1 - y0)), { side: -sg, gap: 4, color: M.vec[col] });
  }
  if (p.showF) {
    const [x1, y1] = g.b1, [x2, y2] = g.b2, sp1 = boxY(P, V, g.b1, g.h1), sp2 = boxY(P, V, g.b2, g.h2), one = !at || p.Mp === 0, t = i => (mo ? (i === 1 ? '2\\vec T' : '\\vec T') : one ? '\\vec T' : `\\vec T_${i}`);
    // Nome della freccia: con il corpo toccato (o con «Valori») c'è anche quanto vale.
    const f = (id, x, y, dx, dy, color, name, F, sx, sp = null, key = id) => { if (lit(p, id)) force(P, S, key, x, y, dx * F * kf, dy * F * kf, color, ui.sel || p.num ? `${name.replace('\\vec ', '')}=${uq('N', F, 1)}` : name, sx, sp); };
    if (tb) {
      f('P1', x1, y1, 0, -1, 'weight', '\\vec P_1', d.P1, -1, sp1); f('N', x1, y1, 0, 1, 'normal', '\\vec N', d.P1, -1, sp1);
      f('T1', x1 + g.h1 / 2, TB.top + TB.h, 1, 0, 'tension', '\\vec T', d.T1, 0);
      if (d.f > 0.02) f('f', x1 - g.h1 / 2, TB.top + 0.1, -1, 0, 'friction', d.rest ? '\\vec f_s' : '\\vec f_d', d.f, 0, null, 'f' + !!d.rest);
    } else {
      f('P1', x1, y1 - g.h1 / 2, 0, -1, 'weight', '\\vec P_1', d.P1, -1, sp1); f('T1', x1, y1 + g.h1 / 2, 0, 1, 'tension', t(1), d.T1, -1, sp1);
    }
    f('P2', x2, y2 - g.h2 / 2, 0, -1, 'weight', '\\vec P_2', d.P2, 1, sp2); if (tb && lit(p, 'T2')) force(P, S, 'T2', x2, y2 + g.h2 / 2, 0, d.T2 * kf, 'tension', '\\vec T', 1, sp2);   // il valore è già sull'altro capo
    else if (!tb) f('T2', x2, y2 + g.h2 / 2, 0, 1, 'tension', t(2), d.T2, 1, sp2);
    // Somma delle forze: di fianco al corpo, nel verso dell'accelerazione.
    for (const [id, m, a, [x, y], h, sg] of [['sum1', p.m1, d.a1, g.b1, g.h1, -1], ['sum2', p.m2, d.a2, g.b2, g.h2, 1]]) {
      const F = m * Math.abs(a); if (!lit(p, id) || F < 1e-6 || s.end) continue;
      const name = ui.sel || p.num ? `\\Sigma F=${uq('N', F, 1)}` : '\\Sigma\\vec F', L = F * kf;
      if (tb && sg < 0) force(P, S, id, x, y + h / 2 + 0.55, L * Math.sign(a), 0, 'acc', name, 0);
      else force(P, S, id, x + sg * (h / 2 + 0.25), y, 0, L * (tb || sg < 0 ? -1 : 1) * Math.sign(a), 'acc', name, sg);
    }
    if (!S.snap && !lessonOn()) scaleBar(P, fs, { alpha: 0.9 });
  }
  if (p.showVel && Math.abs(s.v) > 0.03) {
    const v = s.v, k = Math.min(0.35, 1.1 / ((mo ? 2 : 1) * Math.abs(v))), l1 = mo ? 'v_1' : 'v', l2 = mo ? 'v_2' : 'v', far = p.num && p.showF ? 1.45 : 0.62;   // coi valori accesi le scritte delle forze sono più larghe
    const ar = (x, y, dx, dy, key, l) => P.arrow(x, y, x + dx, y + dy, { color: 'vel', key, width: 3.2, label: l });
    if (tb) { ar(g.b1[0] + g.h1 / 2 + 0.1, TB.top + g.h1 + 0.22, k * v, 0, 'v1', l1); ar(g.b2[0] - g.h2 / 2 - 0.16, g.b2[1], 0, -k * v, 'v2', l2); }
    else { ar(g.b1[0] - g.h1 / 2 - far - (lit(p, 'sum1') ? 0.3 : 0), g.b1[1], 0, -k * v, 'v1', l1); ar(g.b2[0] + g.h2 / 2 + far + (lit(p, 'sum2') ? 0.3 : 0), g.b2[1], 0, (mo ? 2 : 1) * k * v, 'v2', l2); }
  }
  if (!V && s.t === 0) for (const h of grips(s, p)) P.handle(h.x, h.y, ui.active === h.id);   // in 3D le masse si prendono e basta
}

function drawHoist(P, S, s, p, ui, V) {
  const M = P.M, g = geo(p, s.x), g0 = geo(p, 0), d = dyn(p, 0), fs = forceScale(S, [d.W, d.F], { ticks: 3 }), kf = fs.k / P.cam.scale, X = j => strand(p, j), xs = [...g.wheels.filter(w => !w[4]).map(w => w[0]), g.xl, ...(p.n % 2 ? [X(1)] : [])];
  if (V) solidScene(solids(p, g, s));
  else {
    P.ground(0);
    wallM(P, [X(1) - 0.5, TOP], [X(p.n + 1) + 0.5, TOP], { nx: 0, ny: -1 });
    g.wheels.forEach(w => { if (w[4]) P.line([[w[0], TOP], [w[0], w[1]]], { color: M.solidEdge, width: 3 }); });
    drawRope(P, g.rope);
    P.line([[g.xl, g.yl], [g.xl, g.yl - 0.45]], { color: M.solidEdge, width: 3 });
    g.wheels.forEach(w => pulleyM(P, M, w[0], w[1], w[2], w[3]));
    P.line([[Math.min(...xs), g.yl], [Math.max(...xs), g.yl]], { color: M.solidEdge, width: 4 });
    blockM(P, M, ...g.load, { w: g.hl, h: g.hl, color: 'red', grow: S.born('load') });
  }
  if (V) body(P, S, p, 'load', g.load, g.hl, 'red', 'm', ui, V); else lab(P, ...g.load, 'm', P.M.text, 0, 0, { size: 14, halo: null });
  if (p.showF) {
    const L = d.F * kf, v = (sym, F) => (ui.sel || p.num ? `${sym}=${uq('N', F, 0)}` : '\\vec ' + sym);
    if (lit(p, 'T1')) { for (let j = 1; j <= p.n; j++) P.arrow(X(j), g.yl + 0.35, X(j), g.yl + 0.35 + L, { color: 'tension', key: 'T' + j, width: 3 }); lab(P, X(1), g.yl + 0.35 + L / 2, v('T', d.F), M.vec.tension, -14, 0, { align: 'right' }); }
    if (lit(p, 'P1')) force(P, S, 'W', g.load[0], g.load[1] - g.hl / 2, 0, -d.W * kf, 'weight', v('P', d.W), 1, boxY(P, V, g.load, g.hl));
    force(P, S, 'F', g.hand[0], g.hand[1] - 0.06, 0, -L, 'applied', v('F', d.F), 1);
    if (!S.snap && !lessonOn()) scaleBar(P, fs, { alpha: 0.9 });
  }
  if (!V) P.circle(...g.hand, 6, { fill: M.vec.applied });
  if (s.x > 0.25) {
    const xh = X(p.n + 1), xl = g.load[0] - g.hl / 2, yb = g.load[1] - g.hl / 2, y0 = g0.load[1] - g0.hl / 2;
    brace(P, [xh, g.hand[1]], [xh, HO.hand], val(P, p, 's', 'm', s.x), { side: -1, gap: 8, color: M.vec.applied });
    if (yb - y0 > 0.12) brace(P, [xl, y0], [xl, yb], val(P, p, 'h', 'm', g.up), { side: 1, gap: 8, color: M.vec.weight });
  }
  if (!V && s.t === 0) P.handle(...g.hand, ui.active === 'hand');
}

const at3 = (p, x, y) => (p.show3d && view3 ? view3.p(x, y, 0) : [x, y]);
const handles = (s, p) => grips(s, p).map(h => { const [x, y] = at3(p, h.x, h.y); return { ...h, x, y }; });
function grips(s, p) {
  if (s.t > 0) return [];
  const g = geo(p, s.x);
  return is(p, 'hoist') ? [{ id: 'hand', x: g.hand[0], y: g.hand[1], r: 34 }] : [{ id: 'm1', x: g.b1[0], y: g.b1[1], r: 34 }, { id: 'm2', x: g.b2[0], y: g.b2[1], r: 34 }];
}

/* ---------------- Dimostrazioni ---------------- */

const W = x => CT('weight', x), Te = x => CT('tension', x), A = x => CT('acc', x), Fr = x => CT('friction', x), Ap = x => CT('applied', x);
const DERIV = {
  atw: { title: 'Accelerazione e tensione', result: 'a=\\frac{m_1-m_2}{m_1+m_2}g', steps: [
    { tex: `${W('m_1g')}-${Te('T')}=m_1${A('a')}`, note: 'Newton per m₁, verso positivo in giù' },
    { tex: `${Te('T')}-${W('m_2g')}=m_2${A('a')}`, note: 'Newton per m₂, verso positivo in su: fune inestensibile, stessa accelerazione' },
    { tex: `${W('m_1g')}-${W('m_2g')}=(m_1+m_2)${A('a')}`, note: 'Sommando, la tensione sparisce' },
    { tex: `${A('a')}=\\frac{m_1-m_2}{m_1+m_2}g`, note: 'La differenza dei pesi muove la somma delle masse' },
    { tex: `${Te('T')}=m_2(g+${A('a')})`, note: 'Dalla seconda equazione' },
    { tex: `${Te('T')}=\\frac{2m_1m_2}{m_1+m_2}g`, note: 'Sostituiamo a e raccogliamo' },
    { box: `${Te('T')}=\\frac{2m_1m_2}{m_1+m_2}g`, note: 'La tensione è sempre compresa fra i due pesi' },
  ] },
  atwM: { title: 'Quando la carrucola ha massa', result: 'a=\\frac{m_1-m_2}{m_1+m_2+M/2}g', steps: [
    { tex: `(${Te('T_1')}-${Te('T_2')})R=I\\alpha`, note: 'Per far girare la carrucola serve un momento: le due tensioni devono essere diverse' },
    { tex: `${Te('T_1')}-${Te('T_2')}=\\frac{1}{2}M${A('a')}`, note: 'Disco: I = ½MR². La fune non slitta: a = αR' },
    { tex: `${W('m_1g')}-${Te('T_1')}=m_1${A('a')}\\ ,\\ \\ ${Te('T_2')}-${W('m_2g')}=m_2${A('a')}`, note: 'Le due masse, come prima' },
    { tex: `(m_1-m_2)g=(m_1+m_2+\\frac{1}{2}M)${A('a')}`, note: 'Sommando le tre equazioni le tensioni spariscono' },
    { tex: `${A('a')}=\\frac{m_1-m_2}{m_1+m_2+\\frac{1}{2}M}g`, note: 'La carrucola conta come mezza massa in più' },
    { box: `${A('a')}=\\frac{m_1-m_2}{m_1+m_2+\\frac{1}{2}M}g`, note: 'Con M = 0 le tensioni tornano uguali' },
  ] },
  thr: { title: 'Quando il blocco si muove', result: 'm_2>\\mu_s m_1', steps: [
    { tex: `${Te('T')}=${W('m_2g')}\\ ,\\ \\ ${Fr('f_s')}=${Te('T')}`, note: 'Tutto fermo: ogni corpo è in equilibrio' },
    { tex: `${Fr('f_s')}=${W('m_2g')}`, note: 'L’attrito statico si adatta al peso appeso' },
    { tex: `${Fr('f_s')}\\le\\mu_s N=\\mu_s m_1g`, note: 'Ma solo fino a una soglia' },
    { tex: `m_2\\le\\mu_s m_1`, note: 'Mettendo insieme, g si semplifica' },
    { box: `m_2\\le\\mu_s m_1`, note: 'Finché vale, resta fermo; oltre, si muove' },
  ] },
  tab: { title: 'Accelerazione con attrito', result: 'a=\\frac{m_2-\\mu_d m_1}{m_1+m_2}g', steps: [
    { tex: `${W('m_2g')}-${Te('T')}=m_2${A('a')}`, note: 'La massa appesa scende' },
    { tex: `${Te('T')}-${Fr('\\mu_d m_1g')}=m_1${A('a')}`, note: 'Il blocco: la fune tira, l’attrito dinamico frena' },
    { tex: `${W('m_2g')}-${Fr('\\mu_d m_1g')}=(m_1+m_2)${A('a')}`, note: 'Sommando, la tensione sparisce' },
    { tex: `${A('a')}=\\frac{m_2-\\mu_d m_1}{m_1+m_2}g`, note: 'Dividiamo per la massa totale' },
    { box: `${A('a')}=\\frac{m_2-\\mu_d m_1}{m_1+m_2}g`, note: 'La tensione è minore di m₂g, altrimenti la massa non accelererebbe' },
  ] },
  vinc: { title: 'Perché una va al doppio dell’altra', result: 'a_2=2a_1', steps: [
    { tex: `L=y_1+y_1+y_2+\\text{costante}`, note: 'Distanze dal soffitto: due tratti reggono la carrucola mobile, uno regge m₂' },
    { tex: `2\\Delta y_1+\\Delta y_2=0`, note: 'La fune non si allunga: L non cambia' },
    { tex: `\\Delta y_2=-2\\Delta y_1`, note: 'Se m₁ scende di un metro, m₂ sale di due' },
    { tex: `v_2=2v_1\\ ,\\ \\ ${A('a_2')}=2${A('a_1')}`, note: 'Vale in ogni intervallo, quindi anche per velocità e accelerazioni (in modulo)' },
    { box: `${A('a_2')}=2${A('a_1')}`, note: 'È il vincolo della fune: geometria, non forze' },
  ] },
  mob: { title: 'Accelerazione con la carrucola mobile', result: 'a_1=\\frac{m_1-2m_2}{m_1+4m_2}g', steps: [
    { tex: `${W('m_1g')}-2${Te('T')}=m_1${A('a_1')}`, note: 'La carrucola mobile, senza massa, è retta da due tratti di fune' },
    { tex: `${Te('T')}-${W('m_2g')}=m_2\\cdot 2${A('a_1')}`, note: 'm₂ sale con accelerazione doppia' },
    { tex: `${W('m_1g')}-2${W('m_2g')}=(m_1+4m_2)${A('a_1')}`, note: 'Prima equazione più il doppio della seconda' },
    { tex: `${A('a_1')}=\\frac{m_1-2m_2}{m_1+4m_2}g`, note: 'Equilibrio quando m₂ è metà di m₁' },
    { box: `${A('a_1')}=\\frac{m_1-2m_2}{m_1+4m_2}g`, note: 'Metà forza, doppio spostamento' },
  ] },
  hoist: { title: 'Il guadagno del paranco', result: 'F=\\frac{P}{n}\\ ,\\ s=nh', steps: [
    { tex: `n${Te('T')}=${W('P')}`, note: 'n tratti della stessa fune reggono il carico; la tensione è la stessa in tutti' },
    { tex: `${Ap('F')}=${Te('T')}=\\frac{${W('P')}}{n}`, note: 'Chi tira deve solo tenere tesa la fune' },
    { tex: `s=n\\,h`, note: 'Per salire di h ognuno degli n tratti si accorcia di h' },
    { tex: `${Ap('F')}s=\\frac{${W('P')}}{n}\\,nh`, note: 'E il lavoro? Sostituiamo tutte e due' },
    { tex: `${Ap('F')}s=${W('P')}h`, note: 'n si semplifica: il lavoro speso è lo stesso' },
    { box: `${Ap('F')}s=${W('P')}h`, note: 'Si risparmia forza, non lavoro' },
  ] },
};

const DEF = { atwood: { m1: 3, m2: 2, Mp: 0, v0: 0, x0: 0 }, table: { m1: 3, m2: 2.5, mus: 0.5, mud: 0.3, x0: 0 }, mobile: { m1: 5, m2: 2, v0: 0, x0: 0 }, hoist: { mL: 60, n: 4, s: 3.2, x0: 0 } };
const pr = (label, scene, values, num = true) => ({ label, values: { scene, ...DEF[scene], num, ...values } });
const num = (key, label, short, unit, min, max, step, value, sc, o = {}) => ({ key, label, short, unit, min, max, step, value, quick: true, showIf: p => sc.includes(p.scene), ...o });
const pair = ['atwood', 'table', 'mobile'];

export default {
  id: 'pulleys',
  title: 'Carrucole e funi',
  subtitle: 'Macchina di Atwood, massa appesa, carrucola mobile e paranco',
  dt: 1 / 240,
  gridLabels: false,
  drawBackground(ctx, cam, colors) {
    if (ctx.canvas.isConnected) { back(ctx, cam, colors); return; }
    ctx.fillStyle = palette(colors).bg; ctx.fillRect(0, 0, cam.w, cam.h);   // istantanee: disegno piatto su fondo pieno
  },
  orbit(dx, dy, p) { return orbit3d('pulleys', !!p.show3d, dx, dy); },

  params: [
    { key: 'scene', type: 'select', label: 'Situazione', value: 'atwood', refit: true, options: [
      { value: 'atwood', label: 'Macchina di Atwood' }, { value: 'table', label: 'Blocco sul tavolo' },
      { value: 'mobile', label: 'Carrucola mobile' }, { value: 'hoist', label: 'Paranco' } ] },
    num('m1', 'Massa m₁', 'm₁', 'kg', 0.5, 10, 0.1, 3, pair, { tune: true, inView: true, snap: p => (is(p, 'mobile') ? [2 * p.m2] : [p.m2]), snapR: 0.12 }),
    num('m2', 'Massa m₂', 'm₂', 'kg', 0.5, 10, 0.1, 2, pair, { tune: true, inView: true, snap: p => (is(p, 'mobile') ? [p.m1 / 2] : is(p, 'table') ? [] : [p.m1]), snapR: 0.12 }),
    num('Mp', 'Massa della carrucola M', 'M', 'kg', 0, 10, 0.1, 0, ['atwood'], { tune: true, snap: [0], snapR: 0.1 }),
    num('mus', 'Attrito statico μs', 'μₛ', '', 0, 1, 0.01, 0.5, ['table'], { tune: true, inView: true }),
    num('mud', 'Attrito dinamico μd', 'μ_d', '', 0, 1, 0.01, 0.3, ['table'], { tune: true }),
    num('v0', 'Velocità iniziale di m₁ (+ giù)', 'v₀', 'm/s', -1.5, 1.5, 0.05, 0, ['atwood', 'mobile'], { snap: [0], snapR: 0.08 }),
    num('n', 'Tratti di fune n', 'n', '', 1, 6, 1, 4, ['hoist'], { refit: true, inView: true }),
    num('mL', 'Massa del carico m', 'm', 'kg', 10, 200, 5, 60, ['hoist'], { inView: true }),
    num('s', 'Corda da tirare s', 's', 'm', 0.6, HO.max, 0.1, 3.2, ['hoist']),
    { key: 'x0', label: 'Posizione iniziale', unit: 'm', min: -2, max: 4, step: 0.01, value: 0, hidden: true },
    { key: 'show3d', type: 'toggle', label: 'Vista 3D', value: true, live: true, refit: true },
    { key: 'num', type: 'toggle', label: 'Valori', value: false, live: true },
    { key: 'showF', type: 'toggle', label: 'Forze', value: true, live: true },
    { key: 'showVel', type: 'toggle', label: 'Velocità', value: true, live: true, showIf: p => !is(p, 'hoist') },
  ],

  presets: [
    pr('Caso generale', 'atwood', {}, false),
    pr('Masse quasi uguali', 'atwood', { m1: 2.2, m2: 2 }),
    pr('Masse uguali, ferme', 'atwood', { m1: 3, m2: 3 }),
    pr('Masse uguali, già in moto', 'atwood', { m1: 3, m2: 3, v0: 0.6, x0: -1 }),
    pr('Una molto più grande', 'atwood', { m1: 10, m2: 0.5, x0: -1 }),
    pr('Carrucola con massa', 'atwood', { m1: 3, m2: 2, Mp: 4 }),
    pr('Caso generale', 'table', {}, false),
    pr('L’attrito statico tiene', 'table', { m1: 4, m2: 1.5 }),
    pr('Appena oltre la soglia', 'table', { m1: 4, m2: 2.1 }),
    pr('Senza attrito', 'table', { m1: 4, m2: 1, mus: 0, mud: 0 }),
    pr('Caso generale', 'mobile', {}, false),
    pr('Equilibrio con metà massa', 'mobile', { m1: 6, m2: 3 }),
    pr('La più leggera solleva l’altra', 'mobile', { m1: 5, m2: 4, x0: 0.6 }),
    pr('Equilibrio in movimento', 'mobile', { m1: 6, m2: 3, v0: 0.4, x0: -0.6 }),
    pr('Caso generale: quattro tratti', 'hoist', {}, false),
    pr('Un tratto: carrucola fissa', 'hoist', { n: 1, s: 1.8 }),
    pr('Due tratti: carrucola mobile', 'hoist', { n: 2 }),
    pr('Tre tratti', 'hoist', { n: 3 }),
    pr('Sei tratti', 'hoist', { n: 6, mL: 120 }),
  ],

  // Con una dimostrazione aperta e il pannello chiuso la scena sta fra la colonna dei passaggi e le formule chiave.
  view(p) {
    const low = p.show3d ? -1.05 : -1.6, room = typeof innerWidth === 'number' && innerWidth <= 680 && (guided() || !document.body.classList.contains('insp-open')) ? (is(p, 'hoist') ? { top: 170, bottom: 60 } : { top: 125 }) : null;   // schermo stretto: le formule stanno sopra la scena
       // piatta: il suolo resta sotto la condizione
    const mid = innerWidth > 680 && innerWidth < 1180 && !['insp-open', 'lesson', 'deriving', 'guided'].some(c => document.body.classList.contains(c));   // iPad: la scena si scosta dalle formule
    if (is(p, 'table')) return { xmin: -5.1, xmax: mid ? 4.5 : 3.7, ymin: low, ymax: mid ? 6 : 5.1 };
    const c = typeof document === 'undefined' ? null : document.body.classList, x0 = is(p, 'hoist') ? strand(p, 1) - 0.7 : -1.9;
    return c?.contains('deriving') && !c.contains('insp-params-open') ? { xmin: x0, xmax: x0 + 7.4, ymin: -1.6, ymax: 6.1, room } : { xmin: -4.7, xmax: mid ? (is(p, 'hoist') ? 5.6 : 4.4) : 3, ymin: low, ymax: 6.2, room }   // spostata a destra: a sinistra in basso c'è la condizione;
  },

  init(p) { const x = start(p); return { t: 0, x, xs: x, v: is(p, 'atwood') || is(p, 'mobile') ? p.v0 : 0, Q: 0, end: false }; },
  step(s, dt, p) {
    const [lo, hi] = limits(p);
    if (is(p, 'hoist')) {
      s.t += dt; const q = clamp(s.t / HOIST_T(p), 0, 1);
      s.x = s.xs + (hi - s.xs) * soft(q); if (q >= 1) s.end = true;
      return;
    }
    const d = dyn(p, s.v);
    let h = dt, v = s.v + d.a * h;
    if (is(p, 'table') && s.v > 0 && v <= 0) { h = -s.v / d.a; v = 0; }        // si ferma: al passo dopo decide l'attrito statico
    let x = s.x + s.v * h + d.a * h * h / 2;
    const wall = x >= hi && v > 0 ? hi : x <= lo && v < 0 ? lo : null;
    if (wall != null) {                                                        // fine corsa nell'istante esatto
      v = Math.sign(v) * Math.sqrt(Math.max(0, s.v ** 2 + 2 * d.a * (wall - s.x)));
      h = Math.abs(s.v + v) > 1e-9 ? 2 * (wall - s.x) / (s.v + v) : 0; x = wall; s.end = true;
    }
    if (is(p, 'table') && !d.rest) s.Q += d.f * Math.abs(x - s.x);
    s.x = x; s.v = v; s.t += wall != null ? h : dt;
  },
  retune(s, p) { const [lo, hi] = limits(p); s.x = clamp(s.x, lo, hi); },
  done(s, p) { return s.end || (is(p, 'hoist') ? false : s.t >= 12 || (s.t > 2.5 && s.v === 0 && dyn(p, 0).a === 0)); },
  // La corsa dura circa sei secondi: più in fretta non si fa in tempo a guardare le due masse.
  timeScale(s, p) { if (is(p, 'hoist')) return 0.55; const a = Math.abs(dyn(p, s.v || 1e-6).a); return a < 1e-3 ? 0.7 : clamp(Math.sqrt(3 / a) / 6.5, 0.1, 0.7); },

  sample(s, p) {
    const L = ropeLen(geo(p, s.x).rope);
    if (is(p, 'hoist')) { const d = dyn(p, 0); return { t: s.t, h: (s.x - s.xs) / p.n, s: s.x - s.xs, Wf: d.F * (s.x - s.xs), Wp: d.W * (s.x - s.xs) / p.n, L }; }
    const d = dyn(p, s.v), e = energy(s, p);
    return { t: s.t, x1: s.x - s.xs, x2: (is(p, 'mobile') ? 2 : 1) * (s.x - s.xs), v1: s.v, v2: (is(p, 'mobile') ? 2 : 1) * s.v, T1: d.T1, T2: d.T2, ...e, Q: s.Q, E: e.K + e.U + s.Q, L };
  },
  graphs: (s, p) => (is(p, 'hoist') ? [
    { title: 'Spostamenti', series: [{ key: 's', label: 'corda s (m)', color: 'applied' }, { key: 'h', label: 'carico h (m)', color: 'weight' }] },
    { title: 'Lavoro', series: [{ key: 'Wf', label: 'F·s (J)', color: 'applied' }, { key: 'Wp', label: 'P·h (J)', color: 'weight', dash: [5, 4] }] }] : [
    { title: 'Spostamento', series: [{ key: 'x1', label: 'm₁ (m)', color: 'vel' }, { key: 'x2', label: 'm₂ (m)', color: 'weight' }] },
    { title: 'Velocità', series: [{ key: 'v1', label: 'v₁ (m/s)', color: 'vel' }, { key: 'v2', label: 'v₂ (m/s)', color: 'weight' }] },
    { title: 'Energia', series: [{ key: 'K', label: 'K (J)', color: 'vel' }, { key: 'U', label: 'U (J)', color: 'normal' }, ...(is(p, 'table') ? [{ key: 'Q', label: 'calore Q (J)', color: 'weight' }] : []), { key: 'E', label: 'totale (J)', color: 'friction', dash: [5, 4] }] }]),

  bodies(s, p, { scale }) {
    const g = geo(p, s.x), d = dyn(p, s.v), f = (name, fx, fy, color) => ({ name, fx, fy, color }), o = { noResize: true };
    const pick = (id, tex, c) => ({ id, tex, color: ink?.vec[c], on: lit(p, id), run: () => { const k = forceId(p, id); off.has(k) ? off.delete(k) : off.add(k); } });
    const at = (x, y) => { const [a, b] = at3(p, x, y); return { x: a, y: b }; };
    if (is(p, 'hoist')) return [{ ...o, key: 'load', title: '\\text{il carico}', ...at(...g.load), pickAt: [-g.hl * scale / 2 - 90, 10], picks: [pick('P1', 'P', 'weight'), pick('T1', 'T', 'tension')], rPx: g.hl * scale / 2, m: p.mL, color: 'weight', params: ['mL', 'n'], a: [0, 0], v: [0, 0], forces: [f('P', 0, -d.W, 'weight'), f('nT', 0, d.W, 'tension')] }];
    const tb = is(p, 'table'), v2 = (is(p, 'mobile') ? 2 : 1) * s.v, one = !is(p, 'atwood') || p.Mp === 0;
    return [
      { ...o, key: 'b1', title: '\\text{la massa } m_1', ...at(...g.b1), pickAt: tb ? [120, -g.h1 * scale / 2 - 26] : [-g.h1 * scale / 2 - 150, 10],
        picks: [pick('P1', 'P_1', 'weight'), ...(tb ? [pick('N', 'N', 'normal'), pick('f', 'f', 'friction')] : []), pick('T1', is(p, 'mobile') ? '2T' : one ? 'T' : 'T_1', 'tension'), pick('sum1', '\\Sigma F', 'acc')], rPx: g.h1 * scale / 2, m: p.m1, color: 'vel', params: ['m1'], a: tb ? [d.a1, 0] : [0, -d.a1], v: tb ? [s.v, 0] : [0, -s.v],
        forces: tb ? [f('P_1', 0, -d.P1, 'weight'), f('N', 0, d.P1, 'normal'), f('T', d.T1, 0, 'tension'), f(d.rest ? 'f_s' : 'f_d', -d.f, 0, 'friction')] : [f('P_1', 0, -d.P1, 'weight'), f(is(p, 'mobile') ? '2T' : one ? 'T' : 'T_1', 0, d.T1, 'tension')] },
      { ...o, key: 'b2', title: '\\text{la massa } m_2', ...at(...g.b2), pickAt: [g.h2 * scale / 2 + 150, 10], picks: [pick('P2', 'P_2', 'weight'), pick('T2', one ? 'T' : 'T_2', 'tension'), pick('sum2', '\\Sigma F', 'acc')], rPx: g.h2 * scale / 2, m: p.m2, color: 'weight', params: ['m2'], a: [0, tb ? -d.a2 : d.a2], v: [0, tb ? -v2 : v2],
        forces: [f('P_2', 0, -d.P2, 'weight'), f(one ? 'T' : 'T_2', 0, d.T2, 'tension')] },
    ];
  },

  handles,
  // Si trascina una massa e l'altra segue, come vuole la fune.
  drag(id, wx, wy, p) {
    if (p.show3d && view3) [wx, wy] = view3.unproject(wx, wy, 0);
    const [lo, hi] = limits(p), r = v => clamp(Math.round(v * 20) / 20, lo, hi);
    if (id === 'hand') p.x0 = clamp(Math.round((HO.hand - wy) * 20) / 20, 0, Math.max(0, hi - 0.4));
    else if (id === 'm1') p.x0 = r(is(p, 'table') ? wx - TB.x0 : is(p, 'mobile') ? MO.yc0 - MO.R - MO.hook - side(p.m1) / 2 - wy : AT.y0 - wy);
    else p.x0 = r(is(p, 'table') ? TB.y0 - wy : is(p, 'mobile') ? (wy - MO.y20) / 2 : wy - AT.y0);
  },

  mount() { stage.reset(); },

  draw(P, s, p, ui = {}) {
    const S = stage.begin(P, ui), c = P.M.vec, deg = PI / 180;
    const V3 = S.snap ? null : camera3d(S, 'pulleys', !!p.show3d, 8 * deg, -20 * deg, { up: 'y' }), V = V3?.tilt() > 0.001 ? V3 : null, S0 = P.S;
    if (!S.snap) view3 = V;
    ink = P.M; P.flat = S0.bind(P);
    if (V) P.S = (x, y) => P.flat(...V.p(x, y, 0));
    (is(p, 'hoist') ? drawHoist : drawPair)(P, S, s, p, ui, V);
    P.S = S0;
    if (ui.deriving || guided() || (ui.sel && is(p, 'table'))) return;   // sul tavolo i simboli delle forze stanno lì
    sceneStrip(P, S, [], [{ atwood: () => hint(P, 'T', c.tension, p.Mp > 0 ? 'diversa ai due lati se la carrucola ha massa' : 'la stessa ai due capi della fune'), table: () => hint(P, '\\mu_s', c.friction, 'decide se si parte; in moto conta quello dinamico'),
      mobile: () => hint(P, 'm_1', c.vel, 'si sposta della metà di m₂'), hoist: () => hint(P, 'n', c.tension, 'tratti di fune che reggono il carico') }[p.scene]()]);
  },

  regime(s, p) { return { up: guided() ? 0 : p.show3d ? 36 : 14, ...this.state(s, p) }; },
  state(s, p) {
    const d = dyn(p, s.v), kg = m => uq('kg', m, 1);
    if (is(p, 'hoist')) return { key: 'n' + p.n, color: 'applied', title: T(p.n === 1 ? 'Nessun risparmio di forza' : `Forza divisa per ${p.n}`), why: `s=${p.n === 1 ? '' : p.n}h` };
    if (is(p, 'table')) {
      if (d.rest) return { key: 'rest', color: 'friction', title: T('Resta fermo'), why: guided() ? 'f_s=m_2g' : `m_2=${kg(p.m2)}\\le\\mu_s m_1=${kg(p.mus * p.m1)}` };
      return Math.abs(d.a) < 1e-9 ? { key: 'const', color: 'vel', title: T('Velocità costante'), why: 'm_2=\\mu_d m_1' } : d.a > 0 ? { key: 'go', color: 'acc', title: T('L’attrito statico non basta'), why: s.v > 0 && p.m2 <= p.mus * p.m1 ? 'm_2>\\mu_d m_1' : `m_2=${kg(p.m2)}>\\mu_s m_1=${kg(p.mus * p.m1)}` } : { key: 'brake', color: 'friction', title: T('Rallenta'), why: 'm_2<\\mu_d m_1' };
    }
    const k = is(p, 'mobile') ? 2 : 1, D = p.m1 - k * p.m2, kk = k === 2 ? '2' : '', gu = guided() ? `a${k === 2 ? '_1' : ''}=${uq('m/s²', Math.abs(d.a))}` : null;   // in lezione la condizione è la risposta della prova
    if (Math.abs(D) < 1e-9) return s.v ? { key: 'uni', color: 'vel', title: T('Velocità costante'), why: `m_1=${kk}m_2` } : { key: 'eq', color: 'tension', title: T('Equilibrio'), why: `m_1=${kk}m_2` };
    return D > 0 ? { key: 'd1', color: 'vel', title: 'm_1\\ ' + T('accelera verso il basso'), why: gu ?? `m_1>${kk}m_2` } : { key: 'd2', color: 'weight', title: 'm_2\\ ' + T('accelera verso il basso'), why: gu ?? `m_1<${kk}m_2` };
  },

  formulas(s, p) {
    const d = dyn(p, s.v), a = x => C('acc', x), t = x => C('tension', x), f = x => C('friction', x), w = x => C('weight', x), n = p.num, v = (u, x, k) => (n ? `=${uq(u, x, k)}` : '');
    if (is(p, 'hoist')) {
      const hh = (s.x - s.xs) / p.n;
      return [
        { h: 'Equilibrio del carico' }, { key: true, tex: `n\\,${t('T')}=${w('P')}\\qquad ${C('applied', 'F')}=${t('T')}=\\dfrac{${w('P')}}{n}${v('N', d.F, 0)}` }, n && { tex: `${w('P')}=mg=${uq('N', d.W, 0)}` },
        { h: 'Vincolo della fune' }, { key: true, tex: `s=n\\,h` }, { tex: `s=${uq('m', s.x - s.xs)}\\qquad h=${uq('m', hh)}` },
        { h: 'Lavoro' }, { key: true, tex: `${C('applied', 'F')}\\,s=${w('P')}\\,h` }, { tex: `${C('applied', 'F')}\\,s=${uq('J', d.F * (s.x - s.xs), 0)}` },
      ].filter(Boolean);
    }
    const now = [{ h: 'Adesso' }, { tex: `t=${uq('s', s.t)}\\qquad ${C('vel', is(p, 'mobile') ? 'v_1' : 'v')}=${uq('m/s', s.v)}${is(p, 'mobile') ? `\\qquad ${C('vel', 'v_2')}=${uq('m/s', 2 * s.v)}` : ''}` }, { tex: `\\text{lunghezza della fune}=${uq('m', ropeLen(geo(p, s.x).rope))}` }];
    if (is(p, 'atwood')) {
      const M = p.Mp > 0;
      return [
        { h: M ? 'Carrucola con massa (disco)' : 'Fune e carrucola ideali' },
        { key: true, tex: `${a('a')}=\\dfrac{m_1-m_2}{m_1+m_2${M ? '+\\frac{1}{2}M' : ''}}g${v('m/s²', d.a)}` },
        M ? { key: true, tex: `${t('T_1')}=m_1(g-${a('a')})${v('N', d.T1, 1)}\\qquad ${t('T_2')}=m_2(g+${a('a')})${v('N', d.T2, 1)}` } : { key: true, tex: `${t('T')}=\\dfrac{2m_1m_2}{m_1+m_2}g${v('N', d.T1, 1)}` },
        { h: 'Newton per ogni corpo' }, { tex: `${w('m_1g')}-${t(M ? 'T_1' : 'T')}=m_1${a('a')}` }, { tex: `${t(M ? 'T_2' : 'T')}-${w('m_2g')}=m_2${a('a')}` }, M && { tex: `(${t('T_1')}-${t('T_2')})R=\\tfrac12MR^2\\,\\dfrac{${a('a')}}{R}` },
        { tex: `${w('P_1')}=${uq('N', d.P1, 1)}\\qquad ${w('P_2')}=${uq('N', d.P2, 1)}` }, ...now,
      ].filter(Boolean);
    }
    if (is(p, 'table')) return [
      { h: 'Si muove?' }, { key: true, tex: `m_2\\ \\text{ferma se}\\ \\ m_2\\le${f('\\mu_s')}\\,m_1${guided() ? '' : v('kg', p.mus * p.m1, 1)}` },
      { h: d.rest ? 'Fermo' : 'In moto' },
      d.rest ? { key: true, tex: `${f('f_s')}=${t('T')}=${w('m_2g')}${v('N', d.f, 1)}` } : { key: true, tex: `${a('a')}=\\dfrac{m_2-${f('\\mu_d')}m_1}{m_1+m_2}g${v('m/s²', d.a)}` },
      !d.rest && { key: true, tex: `${t('T')}=m_2(g-${a('a')})${v('N', d.T1, 1)}` },
      { tex: `${f('f_{s,\\max}')}=\\mu_s m_1g=${uq('N', d.lim, 1)}` }, { tex: `${f('f_d')}=\\mu_d m_1g=${uq('N', mud(p) * d.P1, 1)}` },
      p.mud > p.mus && { tex: '\\mu_d\\ \\text{non può superare}\\ \\mu_s:\\ \\text{si usa}\\ \\mu_d=\\mu_s', cls: 'warn' }, ...now, { tex: `K+U+Q=${uq('J', energy(s, p).K + energy(s, p).U + s.Q, 1)}` },
    ].filter(Boolean);
    return [
      { h: 'Vincolo della fune' }, { key: true, tex: `${a('a_2')}=2\\,${a('a_1')}` },
      { h: 'Accelerazione e tensione' }, { key: true, tex: `${a('a_1')}=\\dfrac{m_1-2m_2}{m_1+4m_2}g${v('m/s²', d.a)}` }, { key: true, tex: `${t('T')}=\\dfrac{3m_1m_2}{m_1+4m_2}g${v('N', d.T2, 1)}` },
      { h: 'Newton per ogni corpo' }, { tex: `${w('m_1g')}-2${t('T')}=m_1${a('a_1')}` }, { tex: `${t('T')}-${w('m_2g')}=m_2${a('a_2')}` }, ...now,
    ];
  },

  derivation: p => ({ atwood: p.Mp > 0 ? ['atwM', 'atw'] : ['atw', 'atwM'], table: ['thr', 'tab'], mobile: ['vinc', 'mob'], hoist: ['hoist'] })[p.scene].map(id => ({ id, ...DERIV[id] })),
  lesson: LESSON(),
  theory: THEORY(),
};

function LESSON() {
  const st = (scene, v) => ({ scene, ...DEF[scene], ...v });
  return { base: {}, steps: [
    { title: 'Due pesi, una fune', play: true, derive: 'atw',
      say: 'La fune non si allunga: quanto scende una massa, tanto sale l’altra. Hanno la stessa velocità, la stessa accelerazione e, se la carrucola è ideale, la stessa tensione $[tension T]$.' },
    { title: 'Trovare l’equilibrio', set: st('atwood', { m1: 5, m2: 2, num: true }),
      say: 'A muovere tutto è la differenza dei pesi; a opporsi è la somma delle masse.',
      goal: { ask: 'Prova tu: cambia $m_1$ finché l’accelerazione è zero.', only: ['m1'], test: p => Math.abs(p.m1 - p.m2) <= 0.25,
        ok: 'Con masse uguali nessuna delle due vince: ferme restano ferme, e se già si muovono proseguono a velocità costante.' } },
    { title: 'La tensione sta nel mezzo', play: true, set: st('atwood', { m1: 6, m2: 2, num: true }),
      say: '$m_1$ accelera in giù, quindi per lei la fune tira meno del peso; $m_2$ accelera in su, quindi per lei tira di più. Perciò $[tension T]$ è sempre compresa fra i due pesi.' },
    { title: 'Una carrucola che pesa', play: true, set: st('atwood', { Mp: 6, num: true }), derive: 'atwM',
      say: 'Anche la carrucola va messa in rotazione. Serve un momento, quindi le tensioni ai due lati diventano diverse: $[tension T_1]$ è maggiore di $[tension T_2]$ e il moto è più lento.' },
    { title: 'Il tavolo trattiene', set: st('table', { m1: 4, m2: 1, num: true }), derive: 'thr',
      say: 'La massa appesa tira, ma l’attrito statico $[friction f_s]$ si adatta e annulla la trazione. Può farlo solo fino a $[friction \\mu_s] m_1 g$.',
      goal: { ask: 'Prova tu: aumenta $m_2$ finché il blocco parte.', only: ['m2'], test: (p, s) => p.m2 > p.mus * p.m1 + 1e-9,
        ok: 'La soglia è $m_2 = [friction \\mu_s] m_1$: 2 kg. Il peso del blocco conta solo attraverso l’attrito.' } },
    { title: 'Partito, frena meno', play: true, set: st('table', { m1: 4, m2: 2.1, num: true }), derive: 'tab',
      say: 'Appena oltre la soglia il blocco non parte piano: in moto l’attrito scende da $[friction \\mu_s]$ a $[friction \\mu_d]$ e l’accelerazione salta subito a un valore ben diverso da zero.' },
    { title: 'La carrucola che si muove', play: true, set: st('mobile', { showF: false, x0: -0.5 }), derive: 'vinc',
      say: 'Due tratti di fune reggono la carrucola mobile. Se scende di $[vel h]$, ognuno si allunga di $[vel h]$ e quei due pezzi di corda arrivano dall’altra parte: $m_2$ sale di $[weight 2h]$.' },
    { title: 'Metà basta', set: st('mobile', { m1: 6, m2: 1, num: true }), derive: 'mob',
      say: 'Su $m_1$ la fune tira due volte, su $m_2$ una volta sola.',
      goal: { ask: 'Prova tu: trova la massa $m_2$ che tiene in equilibrio 6 kg.', only: ['m2'], test: p => Math.abs(p.m2 - p.m1 / 2) <= 0.25,
        ok: 'Bastano 3 kg: metà della forza. In cambio $m_2$ deve muoversi del doppio.' } },
    { title: 'Più tratti, meno forza', play: true, set: st('hoist', {}), derive: 'hoist',
      say: 'Nel paranco la stessa fune passa più volte. Qui quattro tratti reggono il carico, quindi la mano tira con un quarto del peso, ma la corda da tirare è quattro volte la salita.' },
    { title: 'Scegliere il paranco', set: st('hoist', { mL: 120, n: 2, num: true }),
      say: 'Il carico è di 120 kg, circa 1177 N.',
      goal: { ask: 'Prova tu: scegli quanti tratti servono per sollevarlo con meno di 300 N.', only: ['n'], test: p => p.mL * G / p.n < 300,
        ok: 'Servono almeno quattro tratti. Il lavoro resta lo stesso: meno forza per più strada.' } },
  ] };
}

function THEORY() { return `
<h2>Carrucole e funi</h2>
<p>Una <b>fune ideale</b> non ha massa e non si allunga; una <b>carrucola ideale</b> non ha massa e gira senza attrito. Allora:</p>
<ul><li>la <b>tensione</b> $T$ è la stessa in ogni punto della fune;</li><li>la lunghezza costante lega gli spostamenti dei corpi: è il <b>vincolo</b>;</li><li>una fune può solo tirare, mai spingere.</li></ul>
<div class="box"><b>Metodo.</b> 1. Per ogni corpo si disegnano le forze e si scrive $\\vec F = m\\vec a$. 2. Si scrive il vincolo della fune. 3. Si sommano le equazioni in modo da eliminare $T$.</div>
<h3>Macchina di Atwood</h3>
$$a = \\frac{m_1 - m_2}{m_1 + m_2}\\,g \\qquad T = \\frac{2m_1m_2}{m_1 + m_2}\\,g$$
<p>Se $m_1 = m_2$ si ha $a = 0$ e $T = mg$. Se la carrucola è un disco di massa $M$ e la fune non slitta, le tensioni sono diverse, $T_1 - T_2 = \\frac12 Ma$, e</p>
$$a = \\frac{m_1 - m_2}{m_1 + m_2 + \\frac12 M}\\,g$$
<h3>Blocco sul tavolo e massa appesa</h3>
<p>Da fermo l'attrito statico vale $f_s = m_2g$ e regge finché $f_s \\le \\mu_s N$, cioè $m_2 \\le \\mu_s m_1$. In moto $f_d = \\mu_d N$ e</p>
$$a = \\frac{m_2 - \\mu_d m_1}{m_1 + m_2}\\,g \\qquad T = m_2(g - a)$$
<h3>Carrucola mobile</h3>
<p>Due tratti della stessa fune reggono la carrucola: $a_2 = 2a_1$ e su $m_1$ la fune tira con $2T$.</p>
$$a_1 = \\frac{m_1 - 2m_2}{m_1 + 4m_2}\\,g \\qquad \\text{equilibrio: } m_2 = \\frac{m_1}{2}$$
<h3>Paranco</h3>
<p>Se $n$ tratti di fune reggono il carico, all'equilibrio $F = \\frac{P}{n}$ e per sollevarlo di $h$ si tira una corda lunga $s = nh$. Il lavoro non cambia: $Fs = Ph$. Nella realtà si aggiungono il peso delle carrucole mobili e gli attriti.</p>
<h3>Esercizi</h3>
<details><summary>1. In una macchina di Atwood $m_1 = 3$ kg e $m_2 = 2$ kg. Calcola accelerazione e tensione.</summary><p>$a = \\frac{1}{5}\\cdot 9{,}81 \\approx 1{,}96$ m/s², $T = \\frac{12}{5}\\cdot 9{,}81 \\approx 23{,}5$ N, compresa fra 19,6 N e 29,4 N.</p></details>
<details><summary>2. Con le stesse masse la carrucola è un disco di 4 kg. Che cosa cambia?</summary><p>$a = \\frac{9{,}81}{3 + 2 + 2} \\approx 1{,}40$ m/s²; $T_1 = 3(9{,}81 - 1{,}40) \\approx 25{,}2$ N e $T_2 = 2(9{,}81 + 1{,}40) \\approx 22{,}4$ N. La differenza, 2,8 N, è $\\frac12 Ma$.</p></details>
<details><summary>3. Un blocco di 4 kg su un tavolo con $\\mu_s = 0{,}5$ e $\\mu_d = 0{,}3$ è legato a una massa appesa. Con 1,5 kg si muove? E con 2,1 kg?</summary><p>Soglia: $\\mu_s m_1 = 2$ kg. Con 1,5 kg resta fermo e $f_s = 14{,}7$ N. Con 2,1 kg parte: $a = \\frac{2{,}1 - 1{,}2}{6{,}1}\\cdot 9{,}81 \\approx 1{,}45$ m/s².</p></details>
<details><summary>4. Alla carrucola mobile sono appesi 5 kg, all'altro capo della fune 2 kg. Trova le accelerazioni e la tensione.</summary><p>$a_1 = \\frac{5 - 4}{5 + 8}\\cdot 9{,}81 \\approx 0{,}75$ m/s² verso il basso, $a_2 \\approx 1{,}51$ m/s² verso l'alto, $T = 2(9{,}81 + 1{,}51) \\approx 22{,}6$ N.</p></details>
<details><summary>5. Con un paranco a 4 tratti si alza di 0,80 m un carico di 60 kg. Che forza serve, quanta corda si tira, quanto lavoro si compie?</summary><p>$F = \\frac{60\\cdot 9{,}81}{4} \\approx 147$ N, $s = 4\\cdot 0{,}80 = 3{,}2$ m, $L = Fs \\approx 471$ J, uguale a $Ph$.</p></details>
`; }
