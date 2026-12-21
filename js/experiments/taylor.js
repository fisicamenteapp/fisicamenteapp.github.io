// Modulo «Serie e polinomi di Taylor» (Matematica — Analisi 1, Cap. 9 del Compendio):
// Visualizzazione stile 3Blue1Brown / Manim in 4 scenari interattivi:
//   1. taylor  — Polinomi di Taylor T_n(x), resto R_n(x) e raggio di convergenza R (con f(x) libera)
//   2. geom    — Serie geometrica Σ q^k: barre dei termini, somme parziali S_n e limite 1/(1−q)
//   3. pseries — Serie armonica generalizzata Σ 1/n^p e criterio integrale (soglia critica p = 1)
//   4. leibniz — Serie a segni alterni (Criterio di Leibniz): zig-zag attorno a S e tenaglia |S − S_n| ≤ a_{n+1}

import { clamp, niceStep, tn } from '../core/math.js';
import { palette, isGrid2d, setGrid2d, drawPlaneGrid, drawPlaneAxes, tex, texWidth, texBox, reducedMotion } from '../core/manim.js';
import { rate } from '../core/anim.js';
import { Stage, C as Ccol, CT } from '../core/annot.js';
import { freeStrip, stripLines, hint } from '../core/strip.js';
import { compileExpr, exprToTex, sampleCurve } from './functions-math.js';

const stage = new Stage();
let curParams = null;
let curState = null;

/* ================= Costanti e fattoriali ================= */

const MAX_DEG = 15;
const FACT = new Float64Array(MAX_DEG + 1);
FACT[0] = 1;
for (let k = 1; k <= MAX_DEG; k++) FACT[k] = FACT[k - 1] * k;

// Somma parziale ad alta precisione di ζ(p) per la linea asintotica quando p > 1
const ZETA_CACHE = new Map();
function approxZeta(pExp) {
  const key = pExp.toFixed(2);
  if (ZETA_CACHE.has(key)) return ZETA_CACHE.get(key);
  if (pExp <= 1) return Infinity;
  if (Math.abs(pExp - 2) < 1e-6) {
    const z2 = (Math.PI * Math.PI) / 6;
    ZETA_CACHE.set(key, z2);
    return z2;
  }
  const M = 2500;
  let sum = 0;
  for (let k = 1; k <= M; k++) sum += Math.pow(k, -pExp);
  // Correzione di coda tramite integrale ∫_{M+0.5}^∞ x^{-p} dx
  sum += Math.pow(M + 0.5, 1 - pExp) / (pExp - 1);
  ZETA_CACHE.set(key, sum);
  return sum;
}

/* ================= Cache espressioni e chip rapidi ================= */

const cacheF = { raw: null, res: null };

function getCompiledF(raw) {
  const s = String(raw ?? '').trim();
  if (cacheF.raw !== s || !cacheF.res) {
    cacheF.raw = s;
    cacheF.res = compileExpr(s);
  }
  return cacheF.res;
}

function exprKey(raw) {
  return String(raw ?? '')
    .replace(/\s+/g, '')
    .replace(/[−–—]/g, '-')
    .toLowerCase();
}

const QUICK_FNS = [
  ['sin(x)', 'sin(x)'],
  ['cos(x)', 'cos(x)'],
  ['e^x', 'eˣ'],
  ['ln(1+x)', 'ln(1+x)'],
  ['1/(1+x^2)', '1/(1+x²)'],
  ['1/(1-x)', '1/(1−x)'],
  ['sqrt(1+x)', '√(1+x)'],
];

const CURATED_VIEWS = {
  'sin(x)':    { xmin: -6.8, xmax: 6.8, ymin: -2.4, ymax: 2.4 },
  'sen(x)':    { xmin: -6.8, xmax: 6.8, ymin: -2.4, ymax: 2.4 },
  'cos(x)':    { xmin: -6.8, xmax: 6.8, ymin: -2.4, ymax: 2.4 },
  'e^x':       { xmin: -3.8, xmax: 3.8, ymin: -1.6, ymax: 6.2 },
  'exp(x)':    { xmin: -3.8, xmax: 3.8, ymin: -1.6, ymax: 6.2 },
  'ln(1+x)':   { xmin: -2.2, xmax: 3.2, ymin: -2.8, ymax: 2.2 },
  '1/(1+x^2)': { xmin: -3.2, xmax: 3.2, ymin: -1.2, ymax: 2.0 },
  '1/(1-x)':   { xmin: -2.6, xmax: 2.6, ymin: -2.2, ymax: 4.0 },
  'sqrt(1+x)': { xmin: -2.2, xmax: 3.6, ymin: -1.4, ymax: 2.8 },
};

function computeAutoY(fn, xmin, xmax, { fallback = [-3, 3], cap = 10 } = {}) {
  const N = 160;
  const vals = [];
  for (let i = 0; i <= N; i++) {
    const x = xmin + (i / N) * (xmax - xmin);
    const y = fn(x);
    if (Number.isFinite(y) && Math.abs(y) <= cap) vals.push(y);
  }
  if (vals.length < 4) return { ymin: fallback[0], ymax: fallback[1] };
  vals.sort((a, b) => a - b);
  const lo = vals[Math.floor(vals.length * 0.04)];
  const hi = vals[Math.ceil(vals.length * 0.96) - 1];
  let ymin = Math.min(-0.8, lo);
  let ymax = Math.max(0.8, hi);
  if (ymax - ymin < 1.6) {
    const mid = 0.5 * (ymin + ymax);
    ymin = mid - 1.4;
    ymax = mid + 1.4;
  }
  const pad = (ymax - ymin) * 0.22;
  return { ymin: clamp(ymin - pad, -8, -0.4), ymax: clamp(ymax + pad, 0.4, 10) };
}

function getBaseView(p) {
  if (p.scene !== 'taylor') {
    return { xmin: -5, xmax: 5, ymin: -3, ymax: 3 };
  }
  const k = exprKey(p.exprF);
  if (CURATED_VIEWS[k]) return { ...CURATED_VIEWS[k] };
  const cf = getCompiledF(p.exprF);
  const xmin = -4.2, xmax = 4.2;
  const yr = cf.ok ? computeAutoY(cf.fn, xmin, xmax) : { ymin: -3, ymax: 3 };
  return { xmin, xmax, ymin: yr.ymin, ymax: yr.ymax };
}

/* ================= Coefficienti di Taylor (esatti + Chebyshev stabile) ================= */

// Ritorna { coeffs: Float64Array, maxOrder, exact, radius, singPoints, err? }
// coeffs[k] è il coefficiente di (x − x0)^k in T_n(x) = Σ c_k (x − x0)^k.
function exactTaylor(key, x0, maxOrder) {
  const c = new Float64Array(maxOrder + 1);
  if (key === 'sin(x)' || key === 'sen(x)') {
    for (let k = 0; k <= maxOrder; k++) c[k] = Math.sin(x0 + k * Math.PI * 0.5) / FACT[k];
    return { coeffs: c, maxOrder, exact: true, radius: Infinity, singPoints: [] };
  }
  if (key === 'cos(x)') {
    for (let k = 0; k <= maxOrder; k++) c[k] = Math.cos(x0 + k * Math.PI * 0.5) / FACT[k];
    return { coeffs: c, maxOrder, exact: true, radius: Infinity, singPoints: [] };
  }
  if (key === 'e^x' || key === 'exp(x)') {
    const e0 = Math.exp(x0);
    for (let k = 0; k <= maxOrder; k++) c[k] = e0 / FACT[k];
    return { coeffs: c, maxOrder, exact: true, radius: Infinity, singPoints: [] };
  }
  if (key === 'ln(1+x)') {
    const s = 1 + x0;
    if (s <= 1e-4) return { coeffs: c, maxOrder, exact: true, radius: 0, singPoints: [-1], err: 'x_0 \\le -1 \\text{ fuori dominio}' };
    c[0] = Math.log(s);
    let pow = s;
    for (let k = 1; k <= maxOrder; k++) {
      c[k] = ((k % 2 === 1 ? 1 : -1) / k) / pow;
      pow *= s;
    }
    return { coeffs: c, maxOrder, exact: true, radius: s, singPoints: [-1] };
  }
  if (key === '1/(1-x)') {
    const s = 1 - x0;
    if (Math.abs(s) <= 1e-4) return { coeffs: c, maxOrder, exact: true, radius: 0, singPoints: [1], err: '\\text{Polo in } x = 1' };
    let pow = s;
    for (let k = 0; k <= maxOrder; k++) {
      c[k] = 1 / pow;
      pow *= s;
    }
    return { coeffs: c, maxOrder, exact: true, radius: Math.abs(s), singPoints: [1] };
  }
  if (key === '1/(1+x^2)') {
    const d = 1 + x0 * x0;
    c[0] = 1 / d;
    if (maxOrder >= 1) c[1] = -2 * x0 * c[0] / d;
    for (let k = 2; k <= maxOrder; k++) {
      c[k] = -(2 * x0 * c[k - 1] + c[k - 2]) / d;
    }
    const R = Math.sqrt(d);
    return { coeffs: c, maxOrder, exact: true, radius: R, singPoints: [x0 - R, x0 + R], complexPoles: true };
  }
  if (key === 'sqrt(1+x)') {
    const s = 1 + x0;
    if (s <= 1e-4) return { coeffs: c, maxOrder, exact: true, radius: 0, singPoints: [-1], err: 'x_0 \\le -1 \\text{ fuori dominio}' };
    const root = Math.sqrt(s);
    c[0] = root;
    let binom = 1;
    let pow = 1;
    for (let k = 1; k <= maxOrder; k++) {
      binom *= (0.5 - (k - 1)) / k;
      pow *= s;
      c[k] = root * binom / pow;
    }
    return { coeffs: c, maxOrder, exact: true, radius: s, singPoints: [-1] };
  }
  return null;
}

// Per funzioni libere: proiezione su polinomi di Chebyshev su [-h, h] attorno a x0
// e conversione esatta nei coefficienti monomi Σ c_k (x − x0)^k.
// Molto più stabile delle differenze finite per ordini fino a k = 6..8.
function chebyshevTaylor(fn, x0, reqOrder) {
  const maxOrder = Math.min(reqOrder, 6);
  const f0 = fn(x0);
  if (!Number.isFinite(f0)) {
    return { coeffs: new Float64Array(reqOrder + 1), maxOrder: 0, exact: false, radius: Infinity, singPoints: [], err: 'f(x_0) \\text{ non definita}' };
  }

  // Sceglie il raggio h più comodo su cui fn è finita e regolare
  const M = 16;
  const candidates = [0.55, 0.35, 0.22, 0.14, 0.08, 0.04];
  let h = null;
  let ys = null;
  for (const cand of candidates) {
    const vals = new Float64Array(M);
    let ok = true;
    for (let j = 0; j < M; j++) {
      const th = ((2 * j + 1) * Math.PI) / (2 * M);
      const y = fn(x0 + cand * Math.cos(th));
      if (!Number.isFinite(y) || Math.abs(y) > 1e6 || Math.abs(y - f0) > 1e4 * (1 + Math.abs(f0))) {
        ok = false;
        break;
      }
      vals[j] = y;
    }
    if (ok) { h = cand; ys = vals; break; }
  }

  const out = new Float64Array(reqOrder + 1);
  if (h == null || !ys) {
    out[0] = f0;
    return { coeffs: out, maxOrder: 0, exact: false, radius: Infinity, singPoints: [], err: 'f \\text{ non regolare vicino a } x_0' };
  }

  // Coefficienti di Chebyshev a_m
  const a = new Float64Array(maxOrder + 1);
  for (let m = 0; m <= maxOrder; m++) {
    let sum = 0;
    for (let j = 0; j < M; j++) {
      const th = ((2 * j + 1) * Math.PI) / (2 * M);
      sum += ys[j] * Math.cos(m * th);
    }
    a[m] = (2 / M) * sum;
  }
  a[0] *= 0.5;

  // Costruisce i polinomi di Chebyshev T_m(t) = Σ poly[m][k] t^k
  const poly = Array.from({ length: maxOrder + 1 }, () => new Float64Array(maxOrder + 1));
  poly[0][0] = 1;
  if (maxOrder >= 1) poly[1][1] = 1;
  for (let m = 2; m <= maxOrder; m++) {
    for (let k = 0; k < m; k++) poly[m][k + 1] += 2 * poly[m - 1][k];
    for (let k = 0; k <= m - 2; k++) poly[m][k] -= poly[m - 2][k];
  }

  // Somma Σ a_m T_m((x − x0)/h) e riscala per h^k
  let powH = 1;
  for (let k = 0; k <= maxOrder; k++) {
    let ck = 0;
    for (let m = k; m <= maxOrder; m++) ck += a[m] * poly[m][k];
    out[k] = Math.abs(ck / powH) < 1e-11 ? 0 : ck / powH;
    powH *= h;
  }
  out[0] = f0; // garantisce T_n(x0) = f(x0) esatto
  return { coeffs: out, maxOrder, exact: false, radius: Infinity, singPoints: [] };
}

const taylorCache = { key: '', data: null };
function getTaylorData(exprF, fn, x0, reqOrder) {
  const k = exprKey(exprF);
  const sig = `${k}|${x0.toFixed(4)}|${reqOrder}`;
  if (taylorCache.key === sig && taylorCache.data) return taylorCache.data;
  const ex = exactTaylor(k, x0, reqOrder);
  const data = ex ?? chebyshevTaylor(fn, x0, reqOrder);
  taylorCache.key = sig;
  taylorCache.data = data;
  return data;
}

function evalTaylor(coeffs, deg, x0, x) {
  const d = Math.min(deg, coeffs.length - 1);
  const u = x - x0;
  let val = coeffs[d];
  for (let k = d - 1; k >= 0; k--) val = val * u + coeffs[k];
  return val;
}

function formatTaylorTex(coeffs, deg, x0, maxTerms = 5) {
  const parts = [];
  const xZero = Math.abs(x0) < 1e-3;
  const uTex = xZero ? 'x' : `(x ${x0 > 0 ? '-' : '+'} ${tn(Math.abs(x0), 2)})`;
  const d = Math.min(deg, coeffs.length - 1);
  for (let k = 0; k <= d; k++) {
    const c = coeffs[k];
    if (!Number.isFinite(c) || Math.abs(c) < 1e-6) continue;
    const absC = Math.abs(c);
    const sgn = c < 0 ? '-' : '+';
    let term = '';
    if (k === 0) {
      term = tn(absC, 2);
    } else {
      const coeffStr = Math.abs(absC - 1) < 1e-3 ? '' : `${tn(absC, absC < 0.05 ? 3 : 2)}`;
      const powStr = k === 1 ? uTex : `${uTex}^{${k}}`;
      term = coeffStr + powStr;
    }
    if (parts.length === 0) parts.push(c < 0 ? `-${term}` : term);
    else parts.push(` ${sgn} ${term}`);
    if (parts.length >= maxTerms) {
      if (k < d) parts.push(' + \\cdots');
      break;
    }
  }
  return parts.length ? parts.join('') : '0';
}

/* ================= Regia termine-per-termine (stile 3Blue1Brown) ================= */

const MORPH_DUR = 0.75;   // durata transizione fluida T_{prev}(x) → T_{next}(x) in secondi
const AUTO_STEP = 1.8;    // cadenza calma in modalità «Anima termini»

// Soglia per riconoscere coefficienti nulli (es. sin(kπ/2) ≈ 1e-16) senza scartare 1/15! ≈ 7.6e-13
const COEFF_EPS = 1e-14;

function nonZeroTerms(td) {
  if (!td || td.err) return [0];
  const list = [];
  for (let k = 0; k <= td.maxOrder; k++) {
    const c = td.coeffs[k];
    if (Number.isFinite(c) && Math.abs(c) >= COEFF_EPS) list.push(k);
  }
  return list.length ? list : [0];
}

function nextNonZeroDeg(td, curDeg) {
  if (!td || td.err) return null;
  for (let k = Math.max(0, curDeg + 1); k <= td.maxOrder; k++) {
    const c = td.coeffs[k];
    if (Number.isFinite(c) && Math.abs(c) >= COEFF_EPS) return k;
  }
  return null;
}

function prevNonZeroDeg(td, curDeg) {
  if (!td || td.err) return null;
  for (let k = Math.min(td.maxOrder, curDeg - 1); k >= 0; k--) {
    const c = td.coeffs[k];
    if (Number.isFinite(c) && Math.abs(c) >= COEFF_EPS) return k;
  }
  return null;
}

function formatTermTex(key, coeffs, k, x0, withSign = true) {
  if (k < 0 || k >= coeffs.length) return '';
  const c = coeffs[k];
  if (!Number.isFinite(c) || Math.abs(c) < COEFF_EPS) return '';
  const sgn = c < 0 ? '-' : '+';
  const prefix = withSign ? `${sgn} ` : (c < 0 ? '-' : '');
  const xZero = Math.abs(x0) < 1e-3;
  const uTex = xZero ? 'x' : `(x ${x0 > 0 ? '-' : '+'} ${tn(Math.abs(x0), 2)})`;
  if (k === 0) {
    if (xZero && (key === 'cos(x)' || key === 'e^x' || key === 'exp(x)' || key === '1/(1-x)' || key === '1/(1+x^2)' || key === 'sqrt(1+x)')) {
      return withSign ? '+ 1' : '1';
    }
    return `${prefix}${tn(Math.abs(c), 2)}`;
  }
  if (xZero) {
    const pow = k === 1 ? 'x' : `x^{${k}}`;
    if (key === 'sin(x)' || key === 'sen(x)' || key === 'cos(x)' || key === 'e^x' || key === 'exp(x)') {
      return k === 1 ? `${prefix}x` : `${prefix}\\frac{${pow}}{${k}!}`;
    }
    if (key === 'ln(1+x)') {
      return k === 1 ? `${prefix}x` : `${prefix}\\frac{${pow}}{${k}}`;
    }
    if (key === '1/(1-x)' || key === '1/(1+x^2)') {
      return `${prefix}${pow}`;
    }
  }
  const absC = Math.abs(c);
  const coeffStr = Math.abs(absC - 1) < 1e-3 ? '' : `${tn(absC, absC < 0.05 ? 3 : 2)}`;
  const powStr = k === 1 ? uTex : `${uTex}^{${k}}`;
  return `${prefix}${coeffStr}${powStr}`;
}

function startTermMorph(st, fromDeg, toDeg, dir = toDeg >= fromDeg ? 1 : -1) {
  if (!st || fromDeg === toDeg) return;
  const instant = reducedMotion();
  st.morph = instant ? null : { fromDeg, toDeg, t: 0, dir };
  st.lastTermDeg = dir > 0 ? toDeg : fromDeg;
  st.lastTermDir = dir;
  st.lastTermAge = 0;
}

/* ================= Valori animati da ▶ Play ================= */

function activeDeg(st, p) {
  const base = clamp(Math.round(p.n ?? 3), 0, MAX_DEG);
  if (p.scene !== 'taylor' || !st || st.t <= 1e-4 || st.degAnimActive === false) return base;
  const cf = getCompiledF(p.exprF);
  const td = cf.ok ? getTaylorData(p.exprF, cf.fn, clamp(p.x0 ?? 0, -4.5, 4.5), MAX_DEG) : null;
  if (!td || td.err) return base;
  const nz = nonZeroTerms(td);
  const idx = clamp(Math.floor(st.t / AUTO_STEP), 0, nz.length - 1);
  return nz[idx];
}

function activeTermsN(st, p) {
  const base = clamp(Math.round(p.N ?? 12), 1, 30);
  if (p.scene === 'taylor' || !st || st.t <= 1e-4 || st.nAnimActive === false) return base;
  const speed = p.scene === 'leibniz' ? 0.42 : 0.28;
  return clamp(1 + Math.floor(st.t / speed), 1, base);
}

/* ================= Pannelli sincronizzati (riuso stile integrals.js) ================= */

function makePane(x, y, w, h, xmin, xmax, ymin, ymax) {
  const sx = w / Math.max(1e-6, xmax - xmin);
  const sy = h / Math.max(1e-6, ymax - ymin);
  return {
    x, y, w, h, xmin, xmax, ymin, ymax, sx, sy,
    toX: wx => x + (wx - xmin) * sx,
    toY: wy => y + h - (wy - ymin) * sy,
    toS: (wx, wy) => [x + (wx - xmin) * sx, y + h - (wy - ymin) * sy],
    fromX: px => xmin + (px - x) / sx,
    contains: (px, py) => px >= x && px <= x + w && py >= y && py <= y + h,
    clip(ctx, fn) {
      ctx.save();
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(x, y, w, h, 10);
      else ctx.rect(x, y, w, h);
      ctx.clip();
      fn();
      ctx.restore();
    },
  };
}

function drawPaneFrame(ctx, M, pane, showGrid) {
  ctx.save();
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(pane.x, pane.y, pane.w, pane.h, 10);
  else ctx.rect(pane.x, pane.y, pane.w, pane.h);
  ctx.fillStyle = M.dark ? 'rgba(20, 22, 28, 0.56)' : 'rgba(255, 252, 245, 0.72)';
  ctx.fill();
  ctx.strokeStyle = M.dark ? 'rgba(255,255,255,0.12)' : 'rgba(35,33,28,0.14)';
  ctx.lineWidth = 1.15;
  ctx.stroke();
  ctx.restore();

  if (!showGrid) return;
  const xStep = niceStep(76 / pane.sx);
  const yStep = niceStep(52 / pane.sy);
  pane.clip(ctx, () => {
    ctx.save();
    ctx.strokeStyle = M.plane;
    ctx.globalAlpha = M.planeA[1] * 0.9;
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    for (let gx = Math.ceil(pane.xmin / xStep) * xStep; gx <= pane.xmax; gx += xStep) {
      const sx = Math.round(pane.toX(gx)) + 0.5;
      ctx.moveTo(sx, pane.y); ctx.lineTo(sx, pane.y + pane.h);
    }
    for (let gy = Math.ceil(pane.ymin / yStep) * yStep; gy <= pane.ymax; gy += yStep) {
      const sy = Math.round(pane.toY(gy)) + 0.5;
      ctx.moveTo(pane.x, sy); ctx.lineTo(pane.x + pane.w, sy);
    }
    ctx.stroke();
    ctx.restore();
  });
}

function formatTick(v) {
  const clean = Math.abs(v) < 1e-9 ? 0 : v;
  if (Math.abs(clean - Math.round(clean)) < 1e-6) return String(Math.round(clean));
  if (Math.abs(clean * 10 - Math.round(clean * 10)) < 1e-5) return clean.toFixed(1).replace('.', '{,}');
  return clean.toFixed(2).replace('.', '{,}');
}

function drawPaneAxes(P, M, pane, { xLabel = 'n', yLabel = 'y', yColor = M.axis, intX = false, yAlign = 'left', altTick = false } = {}) {
  const { ctx } = P;
  const xStep = intX ? Math.max(1, Math.round(niceStep(58 / pane.sx))) : niceStep(72 / pane.sx);
  const yStep = niceStep(50 / pane.sy);
  const ox = clamp(pane.toX(0), pane.x + 2, pane.x + pane.w - 2);
  const oy = clamp(pane.toY(0), pane.y + 2, pane.y + pane.h - 2);
  const axisXIn = pane.ymin <= 0 && pane.ymax >= 0;
  const axisYIn = pane.xmin <= 0 && pane.xmax >= 0;

  pane.clip(ctx, () => {
    ctx.save();
    ctx.strokeStyle = M.axis;
    ctx.globalAlpha = M.dark ? 0.56 : 0.46;
    ctx.lineWidth = 1.35;
    ctx.beginPath();
    if (axisXIn) { ctx.moveTo(pane.x, oy); ctx.lineTo(pane.x + pane.w, oy); }
    if (axisYIn) { ctx.moveTo(ox, pane.y); ctx.lineTo(ox, pane.y + pane.h); }
    ctx.stroke();

    ctx.globalAlpha = M.dark ? 0.65 : 0.6;
    ctx.beginPath();
    if (axisXIn) {
      for (let gx = Math.ceil(pane.xmin / xStep) * xStep; gx <= pane.xmax; gx += xStep) {
        if (Math.abs(gx) < 1e-7) continue;
        const sx = pane.toX(gx);
        ctx.moveTo(sx, oy - 3.5); ctx.lineTo(sx, oy + 3.5);
      }
    }
    if (axisYIn) {
      for (let gy = Math.ceil(pane.ymin / yStep) * yStep; gy <= pane.ymax; gy += yStep) {
        if (Math.abs(gy) < 1e-7) continue;
        const sy = pane.toY(gy);
        ctx.moveTo(ox - 3.5, sy); ctx.lineTo(ox + 3.5, sy);
      }
    }
    ctx.stroke();
    ctx.restore();

    if (axisXIn) {
      const lyBelow = oy + 13 > pane.y + pane.h - 6 ? oy - 12 : oy + 13;
      const lyAbove = oy - 12 < pane.y + 10 ? oy + 13 : oy - 12;
      for (let gx = Math.ceil(pane.xmin / xStep) * xStep; gx <= pane.xmax; gx += xStep) {
        if (intX && gx < 0) continue;
        if (Math.abs(gx) < 1e-7) continue;
        const sx = pane.toX(gx);
        if (sx < pane.x + 22 || sx > pane.x + pane.w - 34) continue;
        const ly = altTick && Math.round(gx) % 2 === 0 ? lyAbove : lyBelow;
        tex(P, sx, ly, formatTick(gx), { size: 10.0, color: M.muted, halo: M.bg });
      }
    }
    if (axisYIn) {
      const lx = ox - 8 < pane.x + 26 ? ox + 8 : ox - 8;
      const al = ox - 8 < pane.x + 26 ? 'left' : 'right';
      for (let gy = Math.ceil(pane.ymin / yStep) * yStep; gy <= pane.ymax; gy += yStep) {
        if (Math.abs(gy) < 1e-7) continue;
        const sy = pane.toY(gy);
        if (sy < pane.y + 16 || sy > pane.y + pane.h - 14) continue;
        tex(P, lx, sy, formatTick(gy), { size: 10.0, color: M.muted, align: al, halo: M.bg });
      }
    }
  });

  if (xLabel && axisXIn) {
    tex(P, pane.x + pane.w - 11, clamp(oy - 12, pane.y + 12, pane.y + pane.h - 14), xLabel, { size: 11.8, color: M.axis, align: 'right', halo: M.bg });
  }
  if (yLabel) {
    const lx = yAlign === 'right' ? pane.x + pane.w - 12 : pane.x + 12;
    tex(P, lx, pane.y + 14, yLabel, { size: 11.8, color: yColor, align: yAlign, halo: M.bg });
  }
}

function drawWorldSegs(P, segs, color, { width = 2.8, alpha = 1, dash = null, glow = false, dark = false } = {}) {
  if (!segs.length || alpha <= 0.005) return;
  const { ctx } = P;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (dash) ctx.setLineDash(dash);
  const trace = () => {
    ctx.beginPath();
    for (const seg of segs) {
      if (seg.length < 2) continue;
      const [p0, q0] = P.S(seg[0][0], seg[0][1]);
      ctx.moveTo(p0, q0);
      for (let i = 1; i < seg.length; i++) {
        const [pi, qi] = P.S(seg[i][0], seg[i][1]);
        ctx.lineTo(pi, qi);
      }
    }
  };
  if (dark && glow && !dash) {
    trace();
    ctx.globalAlpha = alpha * 0.22;
    ctx.strokeStyle = color;
    ctx.lineWidth = width + 5.5;
    ctx.stroke();
  }
  trace();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
  ctx.restore();
}

function drawDotS(ctx, M, sx, sy, color, r = 5.5, { active = false, halo = false, stroke = M.bg } = {}) {
  ctx.save();
  if (halo || active) {
    ctx.fillStyle = color;
    ctx.globalAlpha = active ? 0.30 : 0.16;
    ctx.beginPath();
    ctx.arc(sx, sy, r + (active ? 11 : 7), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(sx, sy, active ? r + 1.4 : r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 1.8;
  ctx.stroke();
  ctx.restore();
}

function drawBadge(ctx, M, cx, cy, w, h, borderCol, alpha = 0.94) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = M.dark ? '#141418' : '#faf7f0';
  ctx.strokeStyle = borderCol;
  ctx.lineWidth = 1.45;
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(cx - w / 2, cy - h / 2, w, h, 8);
  else ctx.rect(cx - w / 2, cy - h / 2, w, h);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

// In alto al centro, tra cursori e formule: condizione attuale, numeri e che cosa cambia ogni parametro.
// Su schermi stretti la fascia non c'è: le righe vanno sotto i pannelli e restano solo le prime due.
// wipe: cancella con sfumatura ciò che passa sotto (assi e curve), senza riquadro.
function drawStrip(P, rows, hints, wipe = null) {
  let Z = stripOf(P);
  // Grafico sul piano: se c'è posto le scritte stanno di lato all'asse y, altrimenti si cancella l'asse sotto di loro.
  const ax = P.S(0, 0)[0];
  if (P.M && wipe != null && !Z.narrow && ax > Z.x0 && ax < Z.x1) {
    const l = ax - 26 - Z.x0, r = Z.x1 - ax - 26;
    if (Math.max(l, r) >= 260) { Z = r >= l ? { ...Z, x0: ax + 26 } : { ...Z, x1: ax - 26 }; wipe = false; }
  }
  if (wipe && !Z.narrow) {
    const { ctx } = P, h = 24 * (rows.length + hints.length) + 6;
    ctx.save(); ctx.fillStyle = P.M.bg; ctx.shadowColor = P.M.bg; ctx.shadowBlur = 18; ctx.globalAlpha = 0.9;
    ctx.fillRect(Z.x0 + 24, 0, Z.x1 - Z.x0 - 48, Z.top + h); ctx.restore();
  }
  stripLines(P, stage, Z, Z.narrow ? rows : [...rows, ...hints], Z.narrow ? Z.clear : Z.top + 2);
}
function stripOf(P) {
  const Z = freeStrip(P.cam, stage.snap);
  if (Z.x1 - Z.x0 >= 300) return Z;
  const pad = P.cam.padFn?.() ?? { left: 16, right: 16 };
  return { ...Z, x0: pad.left, x1: P.cam.w - pad.right, narrow: true };
}

function drawPill(P, M, cx, cy, label, bgCol, textCol = M.bg, active = false) {
  const { ctx } = P;
  const size = 11.0;
  const w = Math.max(40, texWidth(P, label, size) + 14);
  const h = 22;
  ctx.save();
  if (active) {
    ctx.fillStyle = bgCol;
    ctx.globalAlpha = 0.28;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(cx - w / 2 - 5, cy - h / 2 - 5, w + 10, h + 10, 14);
    else ctx.rect(cx - w / 2 - 5, cy - h / 2 - 5, w + 10, h + 10);
    ctx.fill();
  }
  ctx.globalAlpha = 0.96;
  ctx.fillStyle = bgCol;
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(cx - w / 2, cy - h / 2, w, h, 10);
  else ctx.rect(cx - w / 2, cy - h / 2, w, h);
  ctx.fill();
  ctx.restore();
  tex(P, cx, cy + 0.5, label, { size, color: textCol, halo: null });
  return { w, h };
}

// I due grafici cominciano sotto cursori, formule chiave e fascia: niente li copre.
function computeDualLayout(P, topFrac = 0.46) {
  const { cam } = P, Z = stripOf(P), pad = cam.padFn?.() ?? { top: 70, right: 20, bottom: 72, left: 20 };
  const marginX = 14;
  const x = pad.left + marginX;
  const w = Math.max(260, cam.w - pad.left - pad.right - marginX * 2);
  const y0 = Z.narrow ? Z.clear + 62 : Math.max(Z.clear, Z.top + 128);
  const availH = Math.max(230, cam.h - y0 - pad.bottom - 8);
  const topH = Math.round(availH * topFrac);
  const gap = topFrac ? 14 : 0;
  const botH = Math.max(108, availH - topH - gap);
  return { x, w, topY: y0, topH, botY: y0 + topH + gap, botH };
}
// Segna il valore dell'ultima somma accanto al suo punto, dalla parte dove c'è posto.
function lastSum(P, pane, x, y, label, color, up, left = false) {
  const B = texBox(P, label, 13), cx = clamp(pane.toX(x) - (left ? B.w / 2 + 30 : 0), pane.x + B.w / 2 + 10, pane.x + pane.w - B.w / 2 - 10);
  tex(P, cx, clamp(pane.toY(y) + (up ? -20 : 24), pane.y + 16, pane.y + pane.h - 16), label, { size: 13, color, halo: P.M.bg });
}

/* ================= Hit testing per x0, x1 e pillola regia Taylor ================= */

const HIT = { x0: null, x1: null };
const CTRL = { prev: null, play: null, next: null, meta: null };
let hoverKind = null;
let dragKind = null;

function inRect(sx, sy, r) {
  return r && sx >= r.x && sx <= r.x + r.w && sy >= r.y && sy <= r.y + r.h;
}

function hitTest(sx, sy, p) {
  if (!p || p.scene !== 'taylor') return null;
  // Priorità ai pulsanti della pillola di regia (bersagli ≥ 44×44 px)
  if (inRect(sx, sy, CTRL.prev)) return 'btnPrev';
  if (inRect(sx, sy, CTRL.play)) return 'btnPlay';
  if (inRect(sx, sy, CTRL.next)) return 'btnNext';
  let best = null;
  let bestD = 28; // diametro 56 px ≥ 44 px
  for (const [k, pt] of [['x0', HIT.x0], ['x1', HIT.x1]]) {
    if (!pt) continue;
    const d1 = Math.hypot(sx - pt.x, sy - pt.y);
    const d2 = pt.px != null ? Math.hypot(sx - pt.x, sy - pt.px) : Infinity;
    const d = Math.min(d1, d2);
    if (d <= bestD) { bestD = d; best = k; }
  }
  return best;
}

function drawTaylorControls(P, M, st, p, td, effDeg, x0, key, ui) {
  const { ctx, cam } = P;
  const pad = cam.padFn?.() ?? { top: 76, left: 20, right: 20, bottom: 124 };
  const freeW = Math.max(260, cam.w - pad.left - pad.right);
  const cx = pad.left + freeW * 0.5;
  const pillH = 52;
  const btnH = 44;
  const cy = Math.min(cam.h - pad.bottom - pillH * 0.5 - 6, cam.h - 32);

  const valid = !!td && !td.err;
  const nz = valid ? nonZeroTerms(td) : [0];
  const prevDeg = valid ? prevNonZeroDeg(td, effDeg) : null;
  const nextDeg = valid ? nextNonZeroDeg(td, effDeg) : null;
  const canPrev = prevDeg != null;
  const canNext = nextDeg != null;
  const isPlaying = !!(st?.autoPlay);
  const compact = freeW < 450;

  const wPrev = 46;
  const wPlay = compact ? 116 : 154;
  const wNext = compact ? 52 : 108;
  const gap = 6;
  const innerW = wPrev + gap + wPlay + gap + wNext;
  const pillW = innerW + 10;
  const pillX = cx - pillW * 0.5;
  const pillY = cy - pillH * 0.5;

  CTRL.prev = { x: pillX + 5, y: cy - btnH * 0.5, w: wPrev, h: btnH, disabled: !canPrev };
  CTRL.play = { x: pillX + 5 + wPrev + gap, y: cy - btnH * 0.5, w: wPlay, h: btnH, disabled: !valid || nz.length <= 1 };
  CTRL.next = { x: pillX + 5 + wPrev + gap + wPlay + gap, y: cy - btnH * 0.5, w: wNext, h: btnH, disabled: !canNext };
  CTRL.meta = { td, effDeg, prevDeg, nextDeg, firstDeg: nz[0], valid };

  // Contenitore pillola regia traslucida stile Manim
  ctx.save();
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(pillX, pillY, pillW, pillH, 999);
  else ctx.rect(pillX, pillY, pillW, pillH);
  ctx.fillStyle = M.dark ? 'rgba(18, 19, 24, 0.88)' : 'rgba(252, 249, 242, 0.92)';
  ctx.fill();
  ctx.strokeStyle = M.dark ? 'rgba(255, 255, 255, 0.14)' : 'rgba(35, 33, 28, 0.16)';
  ctx.lineWidth = 1.25;
  ctx.stroke();
  ctx.restore();

  const drawBtn = (rect, label, { active = false, disabled = false, primary = false, isHover = false } = {}) => {
    ctx.save();
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(rect.x, rect.y, rect.w, rect.h, 999);
    else ctx.rect(rect.x, rect.y, rect.w, rect.h);
    if (primary) {
      ctx.fillStyle = disabled
        ? (M.dark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)')
        : active
          ? (M.dark ? 'rgba(240, 172, 95, 0.28)' : 'rgba(196, 118, 22, 0.20)')
          : isHover
            ? (M.dark ? 'rgba(240, 172, 95, 0.26)' : 'rgba(196, 118, 22, 0.18)')
            : (M.dark ? 'rgba(240, 172, 95, 0.18)' : 'rgba(196, 118, 22, 0.12)');
      ctx.fill();
      ctx.strokeStyle = disabled ? (M.dark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.08)') : M.vec.acc;
      ctx.lineWidth = active || isHover ? 1.6 : 1.25;
      ctx.stroke();
    } else {
      ctx.fillStyle = isHover && !disabled
        ? (M.dark ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.08)')
        : (M.dark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.04)');
      ctx.fill();
      if (isHover && !disabled) {
        ctx.strokeStyle = M.dark ? 'rgba(255,255,255,0.24)' : 'rgba(35,33,28,0.22)';
        ctx.lineWidth = 1.1;
        ctx.stroke();
      }
    }
    ctx.globalAlpha = disabled ? 0.36 : 1;
    ctx.font = primary ? '600 13.5px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif' : '600 14px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = primary && !disabled ? M.vec.acc : M.text;
    ctx.fillText(label, rect.x + rect.w * 0.5, rect.y + rect.h * 0.5 + 0.5);
    ctx.restore();
  };

  drawBtn(CTRL.prev, '−', { disabled: !canPrev, isHover: hoverKind === 'btnPrev' });
  const playLabel = isPlaying
    ? (compact ? '⏸ Pausa' : '⏸ Pausa')
    : (compact ? '▶ Anima' : '▶ Anima termini');
  drawBtn(CTRL.play, playLabel, { active: isPlaying, disabled: !valid || nz.length <= 1, primary: true, isHover: hoverKind === 'btnPlay' });
  drawBtn(CTRL.next, compact ? '+' : '+ Termine', { disabled: !canNext, isHover: hoverKind === 'btnNext' });

  // Riga compatta del polinomio T_n(x) centrata subito sopra la pillola
  if (valid) {
    const polyStr = formatTaylorTex(td.coeffs, effDeg, x0, freeW < 640 ? 4 : 5);
    const pTex = `T_{${effDeg}}(x) = ${polyStr}`;
    const pSize = freeW < 640 ? 10.6 : 11.8;
    tex(P, cx, pillY - 18, pTex, { size: pSize, color: M.vec.acc, align: 'center', halo: M.bg });

    // Badge dorato del termine appena aggiunto (compare dolcemente mentre la curva si adatta)
    const termDeg = st?.lastTermDeg;
    const termAge = st?.lastTermAge ?? 99;
    const showAge = ui?.snapshot ? 0 : (isPlaying || st?.morph ? 0 : 1);
    if (termDeg != null && termDeg >= 0 && (showAge === 0 || termAge < 4.5)) {
      const fadeIn = ui?.snapshot || reducedMotion() ? 1 : rate.smooth(clamp(termAge / 0.35, 0, 1));
      const fadeOut = isPlaying || st?.morph || ui?.snapshot || termAge < 3.4 ? 1 : clamp(1 - (termAge - 3.4) / 1.1, 0, 1);
      const alpha = fadeIn * fadeOut;
      const isAdded = (st?.lastTermDir ?? 1) >= 0;
      const tStr = formatTermTex(key, td.coeffs, termDeg, x0, termDeg > nz[0] || !isAdded);
      if (tStr && alpha > 0.02) {
        const prefix = isAdded ? '\\text{aggiunto } ' : '\\text{rimosso } ';
        const badgeTex = `${prefix}${tStr}`;
        const bSize = 11.8;
        const B = texBox(P, badgeTex, bSize);
        const bh = Math.max(36, Math.ceil((B.bot - B.top) + 18));
        const bw = clamp(B.w + 28, 120, Math.max(140, freeW - 24));
        const lift = ui?.snapshot || reducedMotion() ? 0 : (1 - fadeIn) * 6;
        const bcy = pillY - 36 - bh * 0.5 + lift;
        const textCy = bcy - (B.top + B.bot) * 0.5;
        ctx.save();
        ctx.globalAlpha = alpha * 0.96;
        drawBadge(ctx, M, cx, bcy, bw, bh, isAdded ? M.vec.acc : M.muted, alpha * 0.95);
        ctx.restore();
        ctx.save();
        ctx.globalAlpha = alpha;
        tex(P, cx, textCy, badgeTex, { size: bSize, color: isAdded ? M.vec.acc : M.muted, halo: null });
        ctx.restore();
      }
    }
  }
}

/* ================= Scenario 1: Polinomi di Taylor T_n(x) e resto R_n(x) ================= */

function fillRemainderBand(P, M, fn, polyFn, x0, x1, y0, y1, { alpha = 0.22, steps = 180 } = {}) {
  const { ctx } = P;
  const dx = (x1 - x0) / steps;
  const yPad = (y1 - y0) * 1.6;
  const yLo = y0 - yPad, yHi = y1 + yPad;
  const okY = v => Number.isFinite(v) && v >= yLo && v <= yHi;

  const paintChunk = (ptsF, ptsT) => {
    if (ptsF.length < 2) return;
    ctx.save();
    ctx.fillStyle = M.pos;
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    const [sx0, sy0] = P.S(ptsF[0][0], ptsF[0][1]);
    ctx.moveTo(sx0, sy0);
    for (let i = 1; i < ptsF.length; i++) {
      const [sx, sy] = P.S(ptsF[i][0], ptsF[i][1]);
      ctx.lineTo(sx, sy);
    }
    for (let i = ptsT.length - 1; i >= 0; i--) {
      const [sx, sy] = P.S(ptsT[i][0], ptsT[i][1]);
      ctx.lineTo(sx, sy);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  };

  let ptsF = [], ptsT = [];
  for (let i = 0; i <= steps; i++) {
    const x = x0 + i * dx;
    const yf = fn(x);
    const yt = polyFn(x);
    if (okY(yf) && okY(yt)) {
      ptsF.push([x, yf]);
      ptsT.push([x, yt]);
    } else {
      paintChunk(ptsF, ptsT);
      ptsF = [];
      ptsT = [];
    }
  }
  paintChunk(ptsF, ptsT);
}

function drawTaylor(P, M, st, p, ui = {}) {
  const { ctx, cam } = P;
  const bnd = cam.bounds();
  const cf = getCompiledF(p.exprF);
  const fn = cf.ok ? cf.fn : (() => NaN);
  const clean = typeof document !== 'undefined' && document.body.classList.contains('clean-capture');
  const showGrid = !clean && isGrid2d() && p.grid !== false;
  const showRem = p.showRem !== false;
  const showRadius = p.showRadius !== false;
  const showProj = !clean && p.showProj !== false;

  if (showGrid) drawPlaneGrid(ctx, cam, M);
  if (!clean) drawPlaneAxes(P, M, { unit: '', xLabel: 'x', yLabel: 'y' });

  const key = exprKey(p.exprF);
  const x0 = clamp(p.x0 ?? 0, -4.5, 4.5);
  const x1 = clamp(p.x1 ?? 1.5, -6.2, 6.2);
  const reqDeg = activeDeg(st, p);
  const td = cf.ok ? getTaylorData(p.exprF, fn, x0, MAX_DEG) : null;
  const effDeg = td ? Math.min(reqDeg, td.maxOrder) : 0;

  // Avanzamento indipendente del clock per morph fluido e modalità «Anima termini» anche a simulazione ferma
  const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
  if (st) {
    const dtW = ui.snapshot || st.lastClock == null ? 0 : clamp((nowMs - st.lastClock) / 1000, 0, 0.05);
    st.lastClock = nowMs;

    // Cambio di funzione o centro x0: annulla morph in corso
    if (st.lastExprKey !== key || (st.lastX0 != null && Math.abs(st.lastX0 - x0) > 1e-3)) {
      st.lastExprKey = key;
      st.lastX0 = x0;
      st.morph = null;
      st.autoPlay = false;
      st.autoTimer = 0;
      st.lastTermDeg = null;
      st.lastTermAge = 99;
      st.lastKnownDeg = effDeg;
    } else if (st.lastKnownDeg != null && st.lastKnownDeg !== effDeg && !ui.snapshot) {
      // Cambio esterno a n (slider, preset, lezione o Play della topbar)
      startTermMorph(st, st.lastKnownDeg, effDeg, effDeg >= st.lastKnownDeg ? 1 : -1);
      st.lastKnownDeg = effDeg;
    } else if (st.lastKnownDeg == null) {
      st.lastKnownDeg = effDeg;
    }

    if (ui.snapshot || reducedMotion()) {
      st.morph = null;
    } else {
      if (st.morph) {
        st.morph.t += dtW;
        if (st.morph.t >= MORPH_DUR) st.morph = null;
      }
      if (st.lastTermDeg != null && st.lastTermAge < 10) {
        st.lastTermAge += dtW;
      }
      if (st.autoPlay && td && !td.err) {
        st.autoTimer += dtW;
        if (st.autoTimer >= AUTO_STEP) {
          st.autoTimer = 0;
          const next = nextNonZeroDeg(td, effDeg);
          if (next != null) {
            startTermMorph(st, effDeg, next, +1);
            p.n = next;
            st.lastKnownDeg = next;
            st.degAnimActive = false;
            ui.api?.refresh?.();
          } else {
            st.autoPlay = false;
          }
        }
      }
    }
  }

  const morph = st?.morph && td && !td.err ? st.morph : null;
  const morphAlpha = morph ? rate.smooth(clamp(morph.t / MORPH_DUR, 0, 1)) : 1;
  const polyTarget = td && !td.err ? (x => evalTaylor(td.coeffs, effDeg, x0, x)) : (() => NaN);
  const polyFrom = morph ? (x => evalTaylor(td.coeffs, Math.min(morph.fromDeg, td.maxOrder), x0, x)) : null;
  const polyFn = morph
    ? (x => {
      const a = polyFrom(x);
      const b = evalTaylor(td.coeffs, Math.min(morph.toDeg, td.maxOrder), x0, x);
      return a + (b - a) * morphAlpha;
    })
    : polyTarget;

  // Raggio di convergenza finito: ombra fuori dall'intervallo (x0 − R, x0 + R) e linee verticali tratteggiate
  if (showRadius && td && Number.isFinite(td.radius) && td.radius > 0) {
    const xL = x0 - td.radius;
    const xR = x0 + td.radius;
    const [sxL] = P.S(xL, 0);
    const [sxR] = P.S(xR, 0);
    ctx.save();
    ctx.fillStyle = M.pos;
    ctx.globalAlpha = M.dark ? 0.08 : 0.06;
    if (sxL > 0) ctx.fillRect(0, 0, Math.min(cam.w, sxL), cam.h);
    if (sxR < cam.w) ctx.fillRect(Math.max(0, sxR), 0, cam.w - Math.max(0, sxR), cam.h);

    ctx.strokeStyle = M.pos;
    ctx.globalAlpha = 0.72;
    ctx.lineWidth = 1.8;
    ctx.setLineDash([6, 5]);
    for (const [bx, sx] of [[xL, sxL], [xR, sxR]]) {
      if (sx < -4 || sx > cam.w + 4) continue;
      ctx.beginPath();
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx, cam.h);
      ctx.stroke();
      let labY = clamp(freeStrip(cam, stage.snap).clear + 12, 96, cam.h - 140);
      const axY = P.S(0, 0)[1];
      if (Math.abs(labY - axY - 14) < 44) labY = axY + 62;   // non sui numeri dell'asse né sulle pillole
      const isLeft = bx === xL;
      const labTxt = isLeft ? `x_0 - R = ${tn(bx, 2)}` : `x_0 + R = ${tn(bx, 2)}`;
      const labW = texWidth(P, labTxt, 10.6) + 12;
      const lx = sx + (isLeft ? -8 : 8);
      ctx.save();
      ctx.setLineDash([]);
      ctx.fillStyle = M.bg;
      ctx.globalAlpha = 0.86;
      const rx = isLeft ? lx - labW + 4 : lx - 4;
      if (ctx.roundRect) { ctx.beginPath(); ctx.roundRect(rx, labY - 10, labW, 20, 5); ctx.fill(); }
      else ctx.fillRect(rx, labY - 10, labW, 20);
      ctx.restore();
      tex(P, lx, labY, labTxt, { size: 10.6, color: M.pos, align: isLeft ? 'right' : 'left', halo: null });
    }
    ctx.restore();
  }

  // Fascia traslucida del resto tra f(x) e T_n(x)
  if (showRem && cf.ok && td && !td.err) {
    fillRemainderBand(P, M, fn, polyFn, bnd.x0, bnd.x1, bnd.y0, bnd.y1, {
      alpha: M.dark ? 0.16 : 0.13,
      steps: 180,
    });
  }

  // Curva originale f(x) in blu Manim
  if (cf.ok) {
    const segF = sampleCurve(fn, bnd.x0, bnd.x1, bnd.y0, bnd.y1, { samples: 280 });
    drawWorldSegs(P, segF, M.neg, { width: 3.1, alpha: 0.96, glow: true, dark: M.dark });
  }

  // Curva fantasma di T_{prev}(x) in dissolvenza durante il morphing per evidenziare il contributo del nuovo termine
  if (morph && polyFrom && morphAlpha < 0.995) {
    const segPrev = sampleCurve(polyFrom, bnd.x0, bnd.x1, bnd.y0, bnd.y1, { samples: 220 });
    drawWorldSegs(P, segPrev, M.vec.acc, { width: 1.8, alpha: 0.34 * (1 - morphAlpha), dash: [6, 5], dark: M.dark });
  }

  // Polinomio di Taylor T_n(x) in oro luminoso Manim (con interpolazione fluida T_{prev} → T_n)
  if (cf.ok && td && !td.err) {
    const segT = sampleCurve(polyFn, bnd.x0, bnd.x1, bnd.y0, bnd.y1, { samples: 280 });
    drawWorldSegs(P, segT, M.vec.acc, { width: 3.0, alpha: 0.98, glow: true, dark: M.dark });
  }

  // Punto di valutazione x1 e segmento verticale del resto |R_n(x1)| = |f(x1) − T_n(x1)|
  const fx1 = cf.ok ? fn(x1) : NaN;
  const tx1 = cf.ok && td && !td.err ? polyFn(x1) : NaN;
  const remVal = Number.isFinite(fx1) && Number.isFinite(tx1) ? Math.abs(fx1 - tx1) : NaN;
  const [px1, pyAxis1] = P.S(x1, 0);
  const pyF1 = Number.isFinite(fx1) ? P.S(x1, fx1)[1] : pyAxis1;
  const pyT1 = Number.isFinite(tx1) ? P.S(x1, tx1)[1] : pyAxis1;
  HIT.x1 = { x: px1, y: clamp(pyF1, 78, cam.h - 80), px: clamp(pyAxis1 + 22, 92, cam.h - 26) };

  if (!clean) {
    if (showProj) {
      ctx.save();
      ctx.strokeStyle = M.muted;
      ctx.globalAlpha = 0.45;
      ctx.lineWidth = 1.2;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(px1, clamp(pyAxis1, 0, cam.h));
      ctx.lineTo(px1, clamp(Math.abs(pyF1 - pyAxis1) > Math.abs(pyT1 - pyAxis1) ? pyF1 : pyT1, 0, cam.h));
      ctx.stroke();
      ctx.restore();
    }

    // Segmento verticale evidenziato del resto |R_n(x1)|
    if (Number.isFinite(remVal) && Math.abs(pyF1 - pyT1) >= 1) {
      const loS = clamp(Math.min(pyF1, pyT1), 62, cam.h - 40);
      const hiS = clamp(Math.max(pyF1, pyT1), 62, cam.h - 40);
      ctx.save();
      ctx.strokeStyle = M.pos;
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(px1, loS);
      ctx.lineTo(px1, hiS);
      ctx.stroke();
      ctx.restore();
      if (hiS - loS >= 20) {
        const side = px1 > cam.w - 380 ? -10 : 10;
        tex(P, px1 + side, (loS + hiS) * 0.5, `|R_{${effDeg}}| = ${remVal < 0.001 && remVal > 0 ? remVal.toExponential(1) : tn(remVal, 3)}`,
          { size: 10.6, color: M.pos, align: side < 0 ? 'right' : 'left', halo: M.bg });
      }
    }

    const x1Act = hoverKind === 'x1' || dragKind === 'x1';
    if (Number.isFinite(tx1) && pyT1 >= 40 && pyT1 <= cam.h - 20) drawDotS(ctx, M, px1, pyT1, M.vec.acc, 4.8, { active: x1Act });
    if (Number.isFinite(fx1) && pyF1 >= 40 && pyF1 <= cam.h - 20) drawDotS(ctx, M, px1, pyF1, M.pos, 5.4, { active: x1Act, halo: true });
    drawPill(P, M, px1, clamp(pyAxis1 + 24, 92, cam.h - 28), `x_1`, M.pos, '#fff', x1Act);

    // Centro x0 trascinabile direttamente sulla curva (x0, f(x0))
    const fx0 = cf.ok ? fn(x0) : NaN;
    const [px0, pyAxis0] = P.S(x0, 0);
    const py0 = Number.isFinite(fx0) ? P.S(x0, fx0)[1] : pyAxis0;
    HIT.x0 = { x: px0, y: clamp(py0, 72, cam.h - 70), px: clamp(pyAxis0 + 22, 92, cam.h - 26) };
    const x0Act = hoverKind === 'x0' || dragKind === 'x0';

    if (showProj && Number.isFinite(fx0)) {
      ctx.save();
      ctx.strokeStyle = M.fy;
      ctx.globalAlpha = 0.55;
      ctx.lineWidth = 1.4;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(px0, clamp(pyAxis0, 0, cam.h));
      ctx.lineTo(px0, clamp(py0, 0, cam.h));
      ctx.stroke();
      ctx.restore();
    }
    if (Number.isFinite(fx0)) drawDotS(ctx, M, px0, py0, M.fy, 7.0, { active: x0Act, halo: true });
    const x0PillY = Math.abs(px0 - px1) < 52 ? clamp(pyAxis0 + 48, 114, cam.h - 24) : clamp(pyAxis0 + 24, 92, cam.h - 28);
    drawPill(P, M, px0, x0PillY, `x_0`, M.fy, M.dark ? '#111' : '#fff', x0Act);

    // Condizione attuale e che cosa cambia ogni parametro
    if (!cf.ok || td?.err) drawStrip(P, [{ tex: cf.ok ? td.err : '\\text{Errore in } f(x)', size: 16, color: M.pos }], []);
    else {
      const rTxt = Number.isFinite(remVal) ? (remVal < 1e-4 && remVal > 0 ? '<0{,}0001' : `=${tn(remVal, 4)}`) : '';
      const dist = Math.abs(x1 - x0), out = Number.isFinite(td.radius) && dist > td.radius + 1e-9, D = `|x_1-x_0| = ${tn(dist, 2)}`;
      const rows = out ? [{ tex: '\\text{Fuori dal raggio di convergenza}', size: 18, color: M.pos }, { tex: `${D} > R = ${tn(td.radius, 2)}`, size: 14, key: 'why' }]
        : [{ tex: `\\text{Errore in }x_1\\text{: }|R_{${effDeg}}| ${rTxt}`, size: 16, key: 'err', color: Number.isFinite(remVal) && remVal < 0.02 ? M.fy : M.vec.acc },
          ...(Number.isFinite(td.radius) ? [{ tex: `${D} \\le R = ${tn(td.radius, 2)}`, size: 14, key: 'why' }] : []),
          ...(!td.exact && reqDeg > td.maxOrder ? [{ tex: `\\text{per questa funzione il grado massimo è } ${td.maxOrder}`, size: 13 }] : [])];
      drawStrip(P, rows, [
        hint(P, 'n', M.vec.acc, 'più termini, curva più aderente'),
        hint(P, 'x_0', M.fy, 'dove il polinomio tocca f'),
        hint(P, 'x_1', M.pos, 'dove si misura l’errore'),
      ], !Number.isFinite(td.radius));
    }

    // Pillola di regia termine-per-termine + formula compatta T_n(x) + badge del termine appena aggiunto
    drawTaylorControls(P, M, st, p, td, effDeg, x0, key, ui);
  } else if (td && !td.err) {
    // In clean-capture: solo il centro x0 discreto + formula simbolica pulita del polinomio in basso
    const fx0 = cf.ok ? fn(x0) : NaN;
    if (Number.isFinite(fx0)) {
      const [px0, py0] = P.S(x0, fx0);
      drawDotS(ctx, M, px0, py0, M.fy, 6.2, { halo: true });
    }
    const nz = nonZeroTerms(td).filter(k => k <= effDeg);
    let polyStr = '0';
    if (nz.length <= 4) {
      polyStr = nz.map((k, idx) => formatTermTex(key, td.coeffs, k, x0, idx > 0)).join(' ');
    } else {
      const head = nz.slice(0, 2).map((k, idx) => formatTermTex(key, td.coeffs, k, x0, idx > 0)).join(' ');
      const last = formatTermTex(key, td.coeffs, nz[nz.length - 1], x0, true);
      polyStr = `${head} + \\cdots ${last}`;
    }
    tex(P, cam.w * 0.5, cam.h - 44, `T_{${effDeg}}(x) = ${polyStr}`, { size: 17, color: M.vec.acc, align: 'center', halo: M.bg });
  }
}

/* ================= Scenario 2: Serie geometrica Σ q^k ================= */

function drawGeom(P, M, st, p) {
  const { ctx, cam } = P;
  const q = clamp(p.q ?? 0.6, -1.2, 1.2);
  const N = activeTermsN(st, p);
  const showGrid = isGrid2d() && p.grid !== false;
  const showTerms = p.showTerms !== false;

  const lay = computeDualLayout(P, showTerms ? 0.42 : 0.0);
  const terms = [];
  const partials = [];
  let sum = 0;
  for (let k = 0; k <= N; k++) {
    const ak = Math.pow(q, k);
    sum += ak;
    terms.push(ak);
    partials.push(sum);
  }
  const conv = Math.abs(q) < 1;
  const S = conv ? 1 / (1 - q) : NaN;

  let tLo = 0, tHi = 1.2;
  for (const v of terms) {
    if (v < tLo) tLo = v;
    if (v > tHi) tHi = v;
  }
  tLo = Math.max(-4, tLo - Math.max(0.25, (tHi - tLo) * 0.16));
  tHi = Math.min(4, tHi + Math.max(0.25, (tHi - tLo) * 0.16));

  let sLo = 0, sHi = 1.5;
  for (const v of partials) {
    if (v < sLo) sLo = v;
    if (v > sHi) sHi = v;
  }
  if (conv && Number.isFinite(S)) {
    sLo = Math.min(sLo, S);
    sHi = Math.max(sHi, S);
  }
  const sSpan = Math.max(1.2, sHi - sLo);
  sLo -= sSpan * 0.16;
  sHi += sSpan * 0.22;
  const xMax = Math.max(10, Math.round(p.N ?? 12) + 1);

  const { botY, botH } = lay;
  const topPane = showTerms ? makePane(lay.x, lay.topY, lay.w, lay.topH, -0.6, xMax, tLo, tHi) : null;
  const botPane = makePane(lay.x, botY, lay.w, botH, -0.6, xMax, sLo, sHi);

  if (topPane) {
    drawPaneFrame(ctx, M, topPane, showGrid);
    drawPaneAxes(P, M, topPane, { xLabel: 'k', yLabel: '\\text{termini: }a_k = q^k', yColor: M.neg, intX: true, yAlign: 'right' });
    topPane.clip(ctx, () => {
      const bw = clamp(topPane.sx * 0.62, 4, 24);
      const y0 = topPane.toY(0);
      for (let k = 0; k <= N; k++) {
        const ak = terms[k];
        const sx = topPane.toX(k);
        const sy = topPane.toY(clamp(ak, tLo - 1, tHi + 1));
        const col = ak >= 0 ? M.neg : M.pos;
        ctx.save();
        ctx.fillStyle = col;
        ctx.globalAlpha = k === N ? 0.85 : 0.45;
        ctx.fillRect(sx - bw / 2, Math.min(y0, sy), bw, Math.max(1.5, Math.abs(sy - y0)));
        ctx.strokeStyle = col;
        ctx.globalAlpha = 0.92;
        ctx.lineWidth = k === N ? 1.8 : 1.0;
        ctx.strokeRect(sx - bw / 2, Math.min(y0, sy), bw, Math.max(1.5, Math.abs(sy - y0)));
        ctx.restore();
      }
    });
  }

  drawPaneFrame(ctx, M, botPane, showGrid);
  drawPaneAxes(P, M, botPane, { xLabel: 'n', yLabel: '\\text{somma delle barre fino a }n\\text{: }S_n', yColor: conv ? M.fy : M.pos, intX: true });

  botPane.clip(ctx, () => {
    // Asintoto S = 1/(1−q) se |q| < 1
    if (conv && Number.isFinite(S)) {
      const syS = botPane.toY(S);
      ctx.save();
      ctx.strokeStyle = M.fy;
      ctx.lineWidth = 2.0;
      ctx.setLineDash([7, 5]);
      ctx.beginPath();
      ctx.moveTo(botPane.x, syS);
      ctx.lineTo(botPane.x + botPane.w, syS);
      ctx.stroke();
      ctx.restore();
      tex(P, botPane.x + botPane.w - 12, clamp(syS - 14, botPane.y + 18, botPane.y + botPane.h - 14),
        `S = ${tn(S, 3)}`, { size: 11.2, color: M.fy, align: 'right', halo: M.bg });

      // Fascia residuo |S − S_n|
      const sn = partials[N];
      const syN = botPane.toY(sn);
      const sxN = botPane.toX(N);
      ctx.save();
      ctx.strokeStyle = M.vec.acc;
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.moveTo(sxN, syS);
      ctx.lineTo(sxN, syN);
      ctx.stroke();
      ctx.restore();
    }

    // Gradini delle somme parziali
    const lineCol = conv ? M.vec.acc : M.pos;
    ctx.save();
    ctx.strokeStyle = lineCol;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    for (let k = 0; k <= N; k++) {
      const sx = botPane.toX(k);
      const sy = botPane.toY(partials[k]);
      if (k === 0) ctx.moveTo(sx, sy);
      else {
        ctx.lineTo(sx, botPane.toY(partials[k - 1]));
        ctx.lineTo(sx, sy);
      }
    }
    ctx.stroke();
    ctx.restore();

    for (let k = 0; k <= N; k++) {
      const sx = botPane.toX(k);
      const sy = botPane.toY(partials[k]);
      drawDotS(ctx, M, sx, sy, k === N ? (conv ? M.fy : M.pos) : lineCol, k === N ? 5.8 : 3.8, { halo: k === N });
    }
  });

  const sn = partials[N], Q = `q = ${tn(q, 2)}`;
  if (N < xMax) lastSum(P, botPane, N, sn, `S_{${N}} = ${tn(sn, 3)}`, conv ? M.vec.acc : M.pos, !conv, !conv);
  const err = Math.abs(S - sn), few = err < 1e-4 ? '<0{,}0001' : `=${tn(err, 4)}`;
  const [title, why, col] = conv ? ['\\text{Converge}', `-1 < ${Q} < 1\\quad S = ${tn(S, 3)},\\ \\text{manca ancora } ${few.replace('=', '')}`, M.fy]
    : Math.abs(q + 1) < 1e-6 ? ['\\text{Indeterminata: le somme saltano tra 1 e 0}', 'q = -1', M.pos]
      : q >= 1 ? ['\\text{Diverge a }+\\infty', `${Q} \\ge 1`, M.pos]
        : ['\\text{Irregolare: oscilla sempre più}', `${Q} < -1`, M.pos];
  drawStrip(P, [{ tex: title, size: 18, color: col }, { tex: why, size: 14, key: 'why' }], [
    hint(P, 'q', M.neg, 'ogni barra è q volte la precedente'),
    hint(P, 'N', M.vec.acc, 'quante barre si sommano'),
  ]);
}

/* ================= Scenario 3: Serie armonica Σ 1/n^p & Criterio integrale ================= */

function drawPSeries(P, M, st, p) {
  const { ctx, cam } = P;
  const pExp = clamp(p.pExp ?? 1.0, 0.4, 3.0);
  const N = activeTermsN(st, p);
  const showGrid = isGrid2d() && p.grid !== false;
  const showIntegral = p.showIntegral !== false;
  const maxN = Math.max(10, Math.round(p.N ?? 12));

  const conv = pExp > 1.0 + 1e-6;
  const SLim = conv ? approxZeta(pExp) : Infinity;

  const partials = [];
  let sum = 0;
  for (let k = 1; k <= N; k++) {
    sum += Math.pow(k, -pExp);
    partials.push(sum);
  }
  const intVal = Math.abs(pExp - 1) < 1e-6
    ? Math.log(N + 1)
    : (Math.pow(N + 1, 1 - pExp) - 1) / (1 - pExp);

  const lay = computeDualLayout(P, 0.50);
  const topPane = makePane(lay.x, lay.topY, lay.w, lay.topH, 0.4, maxN + 1.95, -0.08, 1.24);

  let sHi = Math.max(sum, conv && SLim < 12 ? SLim : sum, intVal, 1.6);
  const botPane = makePane(lay.x, lay.botY, lay.w, lay.botH, 0.4, maxN + 1.45, -0.08, sHi * 1.18);

  // Pannello superiore: rettangoli 1/k^p e curva continua 1/x^p con area dell'integrale
  drawPaneFrame(ctx, M, topPane, showGrid);
  drawPaneAxes(P, M, topPane, { xLabel: 'x,\\, k', yLabel: '\\text{termini: }1/k^p', yColor: M.neg, intX: true, yAlign: 'right' });

  topPane.clip(ctx, () => {
    // Area sotto la curva 1/x^p da 1 a N+1
    if (showIntegral) {
      ctx.save();
      ctx.fillStyle = M.vec.acc;
      ctx.globalAlpha = M.dark ? 0.22 : 0.18;
      ctx.beginPath();
      ctx.moveTo(topPane.toX(1), topPane.toY(0));
      const steps = 120;
      for (let i = 0; i <= steps; i++) {
        const x = 1 + (i / steps) * N;
        ctx.lineTo(topPane.toX(x), topPane.toY(Math.pow(x, -pExp)));
      }
      ctx.lineTo(topPane.toX(N + 1), topPane.toY(0));
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // Rettangoli di base 1 e altezza 1/k^p su [k, k+1]
    const y0 = topPane.toY(0);
    for (let k = 1; k <= N; k++) {
      const h = Math.pow(k, -pExp);
      const sx0 = topPane.toX(k);
      const sx1 = topPane.toX(k + 1);
      const sy = topPane.toY(h);
      ctx.save();
      ctx.fillStyle = conv ? M.fy : M.pos;
      ctx.globalAlpha = k === N ? 0.46 : 0.26;
      ctx.fillRect(sx0, sy, Math.max(1, sx1 - sx0), Math.abs(y0 - sy));
      ctx.strokeStyle = conv ? M.fy : M.pos;
      ctx.globalAlpha = 0.85;
      ctx.lineWidth = k === N ? 1.8 : 1.0;
      ctx.strokeRect(sx0, sy, Math.max(1, sx1 - sx0), Math.abs(y0 - sy));
      ctx.restore();
    }

    // Curva continua y = 1/x^p
    if (showIntegral) {
      ctx.save();
      ctx.strokeStyle = M.vec.acc;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      const steps = 180;
      for (let i = 0; i <= steps; i++) {
        const x = 0.8 + (i / steps) * (maxN + 0.6);
        const y = Math.pow(x, -pExp);
        if (i === 0) ctx.moveTo(topPane.toX(x), topPane.toY(y));
        else ctx.lineTo(topPane.toX(x), topPane.toY(y));
      }
      ctx.stroke();
      ctx.restore();
    }

    tex(P, topPane.x + topPane.w - 12, topPane.y + 42,
      `S_N \\ge \\int_1^{N+1} x^{-${tn(pExp, 1)}}\\,dx = ${tn(intVal, 3)}`,
      { size: 10.8, color: M.vec.acc, align: 'right', halo: M.bg });
  });

  // Pannello inferiore: somme parziali S_k vs integrale continuo e asintoto ζ(p)
  drawPaneFrame(ctx, M, botPane, showGrid);
  drawPaneAxes(P, M, botPane, { xLabel: 'N', yLabel: '\\text{somma delle barre fino a }N\\text{: }S_N', yColor: conv ? M.fy : M.pos, intX: true });

  botPane.clip(ctx, () => {
    // Asintoto ζ(p) se p > 1
    if (conv && SLim < 12) {
      const syL = botPane.toY(SLim);
      ctx.save();
      ctx.strokeStyle = M.fy;
      ctx.lineWidth = 2.0;
      ctx.setLineDash([7, 5]);
      ctx.beginPath();
      ctx.moveTo(botPane.x, syL);
      ctx.lineTo(botPane.x + botPane.w, syL);
      ctx.stroke();
      ctx.restore();
      const limTex = Math.abs(pExp - 2) < 1e-6
        ? `\\zeta(2) = \\frac{\\pi^2}{6} \\approx 1{,}6449`
        : `S = \\zeta(${tn(pExp, 1)}) \\approx ${tn(SLim, 3)}`;
      tex(P, botPane.x + botPane.w - 12, clamp(syL - 14, botPane.y + 16, botPane.y + botPane.h - 14),
        limTex, { size: 11.0, color: M.fy, align: 'right', halo: M.bg });
    }

    // Curva dell'integrale ∫_1^{x+1} t^{-p} dt
    if (showIntegral) {
      ctx.save();
      ctx.strokeStyle = M.vec.acc;
      ctx.lineWidth = 2.0;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      const steps = 120;
      for (let i = 0; i <= steps; i++) {
        const x = 1 + (i / steps) * (N - 1);
        const y = Math.abs(pExp - 1) < 1e-6 ? Math.log(x + 1) : (Math.pow(x + 1, 1 - pExp) - 1) / (1 - pExp);
        if (i === 0) ctx.moveTo(botPane.toX(x), botPane.toY(y));
        else ctx.lineTo(botPane.toX(x), botPane.toY(y));
      }
      ctx.stroke();
      ctx.restore();
    }

    // Spezzata delle somme parziali S_k
    const col = conv ? M.fy : M.pos;
    ctx.save();
    ctx.strokeStyle = col;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    for (let k = 1; k <= N; k++) {
      const sx = botPane.toX(k), sy = botPane.toY(partials[k - 1]);
      if (k === 1) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    }
    ctx.stroke();
    ctx.restore();

    for (let k = 1; k <= N; k++) {
      drawDotS(ctx, M, botPane.toX(k), botPane.toY(partials[k - 1]), col, k === N ? 5.6 : 3.4, { halo: k === N });
    }
  });

  lastSum(P, botPane, N, sum, `S_{${N}} = ${tn(sum, 3)}`, conv ? M.fy : M.pos, false);
  const p1 = `p = ${tn(pExp, 1)}`;
  drawStrip(P, [
    { tex: conv ? '\\text{Converge}' : '\\text{Diverge a }+\\infty', size: 18, color: conv ? M.fy : M.pos },
    { tex: conv ? `${p1} > 1${SLim < 12 ? `\\quad S \\approx ${tn(SLim, 3)}` : ''}` : `${p1} \\le 1`, size: 14, key: 'why' },
  ], [
    hint(P, 'p', M.neg, 'più è grande, più in fretta calano le barre'),
    hint(P, 'N', M.vec.acc, 'quante barre si sommano'),
  ]);
}

/* ================= Scenario 4: Serie a segni alterni — Criterio di Leibniz ================= */

function altTermMag(altType, k) {
  // k >= 1
  return altType === 'pi4' ? 1 / (2 * k - 1) : 1 / k;
}

function altLimit(altType) {
  return altType === 'pi4' ? Math.PI / 4 : Math.LN2;
}

function drawLeibniz(P, M, st, p) {
  const { ctx, cam } = P;
  const altType = p.altType === 'pi4' ? 'pi4' : 'ln2';
  const N = activeTermsN(st, p);
  const maxN = Math.max(10, Math.round(p.N ?? 12));
  const showGrid = isGrid2d() && p.grid !== false;
  const showBand = p.showBand !== false;

  const S = altLimit(altType);
  const terms = [];
  const partials = [];
  let sum = 0;
  for (let k = 1; k <= N; k++) {
    const a = altTermMag(altType, k);
    const u = k % 2 === 1 ? a : -a;
    sum += u;
    terms.push(u);
    partials.push(sum);
  }
  const aNext = altTermMag(altType, N + 1);
  const errReal = Math.abs(S - sum);

  const lay = computeDualLayout(P, 0.40);
  const topPane = makePane(lay.x, lay.topY, lay.w, lay.topH, 0.3, maxN + 0.8, -1.15, 1.15);
  const sLo = Math.min(-0.08, ...partials) - 0.08;
  const sHi = Math.max(1.08, ...partials) + 0.08;
  const botPane = makePane(lay.x, lay.botY, lay.w, lay.botH, 0.3, maxN + 1.0, sLo, sHi);

  // Pannello superiore: termini con segno u_k e inviluppo decrescente ±a_k → 0
  drawPaneFrame(ctx, M, topPane, showGrid);
  drawPaneAxes(P, M, topPane, { xLabel: 'k', yLabel: '\\text{termini con segno}', yColor: M.neg, intX: true, yAlign: 'right', altTick: true });

  topPane.clip(ctx, () => {
    // Inviluppo ±a_k
    ctx.save();
    ctx.strokeStyle = M.muted;
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = 1.3;
    ctx.setLineDash([4, 4]);
    for (const sgn of [1, -1]) {
      ctx.beginPath();
      for (let i = 0; i <= 80; i++) {
        const x = 1 + (i / 80) * (maxN - 0.5);
        const y = sgn * (altType === 'pi4' ? 1 / (2 * x - 1) : 1 / x);
        if (i === 0) ctx.moveTo(topPane.toX(x), topPane.toY(y));
        else ctx.lineTo(topPane.toX(x), topPane.toY(y));
      }
      ctx.stroke();
    }
    ctx.restore();

    const y0 = topPane.toY(0);
    const bw = clamp(topPane.sx * 0.56, 4, 22);
    for (let k = 1; k <= N; k++) {
      const u = terms[k - 1];
      const sx = topPane.toX(k);
      const sy = topPane.toY(u);
      const col = u >= 0 ? M.neg : M.pos;
      ctx.save();
      ctx.fillStyle = col;
      ctx.globalAlpha = k === N ? 0.85 : 0.48;
      ctx.fillRect(sx - bw / 2, Math.min(y0, sy), bw, Math.max(1.5, Math.abs(sy - y0)));
      ctx.strokeStyle = col;
      ctx.lineWidth = k === N ? 1.8 : 1.0;
      ctx.strokeRect(sx - bw / 2, Math.min(y0, sy), bw, Math.max(1.5, Math.abs(sy - y0)));
      ctx.restore();
    }
  });

  // Pannello inferiore: zig-zag di S_n attorno a S + fascia d'errore garantita [S_n − a_{n+1}, S_n + a_{n+1}]
  drawPaneFrame(ctx, M, botPane, showGrid);
  drawPaneAxes(P, M, botPane, { xLabel: 'n', yLabel: '\\text{somma dei termini fino a }n\\text{: }S_n', yColor: M.vec.acc, intX: true });

  botPane.clip(ctx, () => {
    // Fascia garantita di Leibniz che si stringe a tenaglia attorno a S
    if (showBand) {
      ctx.save();
      ctx.fillStyle = M.fy;
      ctx.globalAlpha = M.dark ? 0.16 : 0.14;
      ctx.beginPath();
      for (let k = 1; k <= N; k++) {
        const sNext = altTermMag(altType, k + 1);
        const hi = Math.max(partials[k - 1], partials[k - 1] + (k % 2 === 1 ? 0 : sNext));
        const sx = botPane.toX(k);
        const sy = botPane.toY(hi);
        if (k === 1) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      }
      for (let k = N; k >= 1; k--) {
        const sNext = altTermMag(altType, k + 1);
        const lo = Math.min(partials[k - 1], partials[k - 1] - (k % 2 === 1 ? sNext : 0));
        ctx.lineTo(botPane.toX(k), botPane.toY(lo));
      }
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // Barra verticale finale della stima d'errore garantita in n = N
      const sxN = botPane.toX(N);
      const syHi = botPane.toY(Math.min(sHi, sum + aNext));
      const syLo = botPane.toY(Math.max(sLo, sum - aNext));
      ctx.save();
      ctx.strokeStyle = M.fy;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(sxN, syLo);
      ctx.lineTo(sxN, syHi);
      ctx.moveTo(sxN - 6, syLo);
      ctx.lineTo(sxN + 6, syLo);
      ctx.moveTo(sxN - 6, syHi);
      ctx.lineTo(sxN + 6, syHi);
      ctx.stroke();
      ctx.restore();
    }

    // Linea esatta del limite S
    const syS = botPane.toY(S);
    ctx.save();
    ctx.strokeStyle = M.fy;
    ctx.lineWidth = 2.2;
    ctx.setLineDash([7, 5]);
    ctx.beginPath();
    ctx.moveTo(botPane.x, syS);
    ctx.lineTo(botPane.x + botPane.w, syS);
    ctx.stroke();
    ctx.restore();

    const sLabel = altType === 'pi4'
      ? `S = \\frac{\\pi}{4} \\approx ${tn(S, 4)}`
      : `S = \\ln 2 \\approx ${tn(S, 4)}`;
    tex(P, botPane.x + botPane.w - 12, clamp(syS - 14, botPane.y + 18, botPane.y + botPane.h - 14),
      sLabel, { size: 11.2, color: M.fy, align: 'right', halo: M.bg });

    // Spezzata a zig-zag delle somme parziali
    ctx.save();
    ctx.strokeStyle = M.vec.acc;
    ctx.lineWidth = 2.3;
    ctx.beginPath();
    for (let k = 1; k <= N; k++) {
      const sx = botPane.toX(k), sy = botPane.toY(partials[k - 1]);
      if (k === 1) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    }
    ctx.stroke();
    ctx.restore();

    for (let k = 1; k <= N; k++) {
      const col = k % 2 === 1 ? M.neg : M.pos;
      drawDotS(ctx, M, botPane.toX(k), botPane.toY(partials[k - 1]), col, k === N ? 5.8 : 4.0, { halo: k === N });
    }
  });

  lastSum(P, botPane, N, sum, `S_{${N}} = ${tn(sum, 3)}`, M.vec.acc, false);
  drawStrip(P, [
    { tex: '\\text{Converge a zig-zag}', size: 18, color: M.fy },
    { tex: `\\text{errore } ${tn(errReal, 4)} \\le a_{${N + 1}} = ${tn(aNext, 4)}`, size: 14, key: 'why' },
  ], [
    hint(P, 'N', M.vec.acc, 'quanti termini si sommano'),
    { tex: '\\text{ogni salto è più corto: la fascia verde si stringe attorno a }S', size: 13, key: 'h:band' },
  ]);
}

/* ================= Stili e pannello libero f(x) ================= */

let panelSync = null;
let lastPanelSig = '';

function ensurePanelStyle() {
  if (typeof document === 'undefined') return;
  if (document.getElementById('ty-panel-style')) return;
  const st = document.createElement('style');
  st.id = 'ty-panel-style';
  st.textContent = `
    .ty-expr-box { display: flex; flex-direction: column; gap: 6px; margin-bottom: 8px; }
    .ty-expr-box[hidden], .ty-btn-row[hidden] { display: none; }
    .ty-expr-row { display: flex; align-items: center; gap: 8px; }
    .ty-tag { font: 600 13px/1 KaTeX_Math, "Times New Roman", serif; font-style: italic; min-width: 38px; text-align: right; color: var(--c-vel); }
    .ty-inp-wrap { flex: 1; display: flex; align-items: center; border: 1px solid var(--panel-border); border-left: 3px solid var(--c-vel); border-radius: 9px; background: var(--c-bg); overflow: hidden; }
    .ty-inp-wrap.is-err { border-color: var(--danger); border-left-color: var(--danger); }
    .ty-inp { flex: 1; min-width: 0; border: 0; background: transparent; color: var(--c-text); padding: 9px 10px; font: 500 14px/1.2 ui-monospace, SFMono-Regular, Menlo, monospace; outline: none; -webkit-user-select: text; user-select: text; }
    .ty-clr { border: 0; background: transparent; color: var(--c-muted); width: 44px; height: 44px; cursor: pointer; font-size: 16px; display: grid; place-items: center; }
    .ty-clr:hover { color: var(--c-text); background: var(--ui-hover); }
    .ty-err { font-size: 12px; color: var(--danger); padding-left: 46px; line-height: 1.3; }
    .ty-chips { display: flex; flex-wrap: wrap; gap: 5px; margin: 2px 0 6px; }
    .ty-chip { border: 1px solid var(--panel-border); background: var(--ui-hover); color: var(--c-text); border-radius: 8px; padding: 6px 9px; font: 500 12.5px/1 var(--ui-font); min-height: 36px; cursor: pointer; transition: background 0.12s, border-color 0.12s; }
    .ty-chip:hover { border-color: var(--c-vel); }
    .ty-chip.on { background: var(--accent-soft); border-color: var(--c-vel); color: var(--c-text); }
    .ty-hint { font-size: 11.8px; color: var(--c-muted); margin: 0 0 8px; line-height: 1.35; }
    .ty-btn-row { margin-bottom: 8px; min-height: 44px; }
  `;
  document.head.appendChild(st);
}

/* ================= Esperimento esportato ================= */

export default {
  id: 'taylor',
  title: 'Serie e polinomi di Taylor',
  subtitle: 'Polinomi di Taylor, resto, raggio di convergenza, serie geometrica, armonica e Leibniz',
  timeUnit: '',

  params: [
    { key: 'scene', type: 'select', label: 'Scenario', value: 'taylor', refit: true, options: [
      { value: 'taylor', label: 'Polinomi di Taylor e resto' },
      { value: 'geom', label: 'Serie geometrica Σ qᵏ' },
      { value: 'pseries', label: 'Serie armonica Σ 1/nᵖ e criterio integrale' },
      { value: 'leibniz', label: 'Serie a segni alterni (Leibniz)' },
    ] },
    { key: 'exprF', type: 'text', label: 'f(x)', value: 'sin(x)', hidden: true, tune: true },
    { key: 'n', showIf: p => p.scene === 'taylor', label: 'Grado del polinomio n', short: 'n', unit: '', min: 0, max: 15, step: 1, value: 3, quick: true, tune: true },
    { key: 'x0', showIf: p => p.scene === 'taylor', label: 'Centro di sviluppo x₀', short: 'x₀', unit: '', min: -3.0, max: 3.0, step: 0.05, value: 0.0, quick: true, tune: true },
    { key: 'x1', showIf: p => p.scene === 'taylor', label: 'Punto di verifica x₁', short: 'x₁', unit: '', min: -4.5, max: 4.5, step: 0.05, value: 1.8, quick: true, tune: true },
    { key: 'q', showIf: p => p.scene === 'geom', label: 'Ragione q', short: 'q', unit: '', min: -1.2, max: 1.2, step: 0.05, value: 0.6, quick: true, tune: true },
    { key: 'pExp', showIf: p => p.scene === 'pseries', label: 'Esponente p', short: 'p', unit: '', min: 0.4, max: 3.0, step: 0.1, value: 1.0, quick: true, tune: true },
    { key: 'N', showIf: p => p.scene !== 'taylor', label: 'Numero di termini N', short: 'N', unit: '', min: 1, max: 30, step: 1, value: 12, quick: true, tune: true },
    { key: 'altType', showIf: p => p.scene === 'leibniz', type: 'select', label: 'Serie alternata', value: 'ln2', tune: true, options: [
      { value: 'ln2', label: 'Armonica alternata (→ ln 2)' },
      { value: 'pi4', label: 'Gregory–Leibniz (→ π/4)' },
    ] },
    { key: 'showRem', type: 'toggle', value: true, hidden: true, live: true },
    { key: 'showRadius', type: 'toggle', value: true, hidden: true, live: true },
    { key: 'showTerms', type: 'toggle', value: true, hidden: true, live: true },
    { key: 'showIntegral', type: 'toggle', value: true, hidden: true, live: true },
    { key: 'showBand', type: 'toggle', value: true, hidden: true, live: true },
    { key: 'showProj', type: 'toggle', value: true, hidden: true, live: true },
    { key: 'grid', type: 'toggle', value: true, hidden: true, live: true },
  ],

  toggles() {
    const p = () => curParams ?? {};
    return [
      { key: 'showRem', label: 'Fascia traslucida del resto Rₙ(x)', short: 'Resto Rₙ', icon: 'envelope',
        showIf: q => q.scene === 'taylor', get: () => p().showRem !== false, set: v => { if (curParams) curParams.showRem = v; } },
      { key: 'showRadius', label: 'Raggio di convergenza R', short: 'Raggio R', icon: 'dots',
        showIf: q => q.scene === 'taylor', get: () => p().showRadius !== false, set: v => { if (curParams) curParams.showRadius = v; } },
      { key: 'showTerms', label: 'Barre dei termini qᵏ', short: 'Termini qᵏ', icon: 'comp',
        showIf: q => q.scene === 'geom', get: () => p().showTerms !== false, set: v => { if (curParams) curParams.showTerms = v; } },
      { key: 'showIntegral', label: 'Curva continua e area ∫ x⁻ᵖ dx', short: 'Integrale', icon: 'trace',
        showIf: q => q.scene === 'pseries', get: () => p().showIntegral !== false, set: v => { if (curParams) curParams.showIntegral = v; } },
      { key: 'showBand', label: 'Tenaglia errore di Leibniz', short: 'Tenaglia', icon: 'balance',
        showIf: q => q.scene === 'leibniz', get: () => p().showBand !== false, set: v => { if (curParams) curParams.showBand = v; } },
      { key: 'showProj', label: 'Guide verticali e proiezioni', short: 'Guide', icon: 'axesProj',
        showIf: q => q.scene === 'taylor', get: () => p().showProj !== false, set: v => { if (curParams) curParams.showProj = v; } },
      { key: 'grid', label: 'Griglia cartesiana', short: 'Griglia', icon: 'grid2d',
        get: () => isGrid2d() && p().grid !== false, set: v => { setGrid2d(v); if (curParams) curParams.grid = v; } },
    ];
  },

  presets: [
    { label: 'Taylor: sin(x) in x₀ = 0', values: { scene: 'taylor', exprF: 'sin(x)', x0: 0, x1: 2.2, n: 3 } },
    { label: 'Taylor: eˣ in x₀ = 0', values: { scene: 'taylor', exprF: 'e^x', x0: 0, x1: 1.6, n: 4 } },
    { label: 'Raggio di convergenza: ln(1+x) (R = 1)', values: { scene: 'taylor', exprF: 'ln(1+x)', x0: 0, x1: 1.35, n: 6 } },
    { label: 'Serie geometrica (q = 0,6)', values: { scene: 'geom', q: 0.6, N: 12 } },
    { label: 'Armonica (p = 1) vs 1/n² (p = 2)', values: { scene: 'pseries', pExp: 1.0, N: 15 } },
    { label: 'Leibniz: serie armonica alternata (→ ln 2)', values: { scene: 'leibniz', altType: 'ln2', N: 14 } },
  ],

  buildPanel(body, api) {
    ensurePanelStyle();
    const getP = () => curParams ?? { scene: 'taylor', exprF: 'sin(x)', n: 3, x0: 0, x1: 1.8, q: 0.6, pExp: 1.0, N: 12, altType: 'ln2' };
    const defs = Object.fromEntries(this.params.map(d => [d.key, d]));

    const setField = (k, v, refit = false) => {
      const p = getP();
      p[k] = v;
      if (k === 'n' && curState) {
        curState.degAnimActive = false;
        curState.autoPlay = false;
      }
      if (k === 'N' && curState) curState.nAnimActive = false;
      if (refit) api.fit();
      api.refresh();
      syncVis();
    };

    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.className = 'btn reset-params ty-btn-row';
    resetBtn.textContent = 'Ripristina valori dello scenario';
    resetBtn.onclick = () => {
      const p = getP();
      if (p.scene === 'taylor') Object.assign(p, { exprF: 'sin(x)', x0: 0, x1: 1.8, n: 3 });
      else if (p.scene === 'geom') Object.assign(p, { q: 0.6, N: 12 });
      else if (p.scene === 'pseries') Object.assign(p, { pExp: 1.0, N: 12 });
      else Object.assign(p, { altType: 'ln2', N: 14 });
      if (curState) {
        curState.t = 0;
        curState.degAnimActive = true;
        curState.nAnimActive = true;
        curState.morph = null;
        curState.autoPlay = false;
        curState.autoTimer = 0;
        curState.lastTermDeg = null;
        curState.lastTermAge = 99;
        curState.lastKnownDeg = null;
      }
      api.fit();
      api.refresh();
      syncVis();
    };
    body.appendChild(resetBtn);

    body.appendChild(api.control(defs.scene, () => getP().scene, v => setField('scene', v, true)));

    // Campo libero f(x) = ... per lo scenario Taylor
    const fBox = document.createElement('div');
    fBox.className = 'ty-expr-box';
    const row = document.createElement('div');
    row.className = 'ty-expr-row';
    const tag = document.createElement('span');
    tag.className = 'ty-tag';
    tag.textContent = 'f(x)=';
    const wrap = document.createElement('div');
    wrap.className = 'ty-inp-wrap';
    const inp = document.createElement('input');
    inp.type = 'text';
    inp.className = 'ty-inp';
    inp.autocomplete = 'off';
    inp.spellcheck = false;
    inp.setAttribute('autocapitalize', 'off');
    inp.placeholder = 'es. sin(x)';
    inp.setAttribute('aria-label', 'Funzione f(x) da sviluppare in serie di Taylor');
    const clr = document.createElement('button');
    clr.type = 'button';
    clr.className = 'ty-clr';
    clr.title = 'Svuota espressione';
    clr.textContent = '×';
    const errEl = document.createElement('div');
    errEl.className = 'ty-err';
    errEl.hidden = true;
    wrap.append(inp, clr);
    row.append(tag, wrap);

    const chips = document.createElement('div');
    chips.className = 'ty-chips';
    const chipBtns = [];
    for (const [val, lab] of QUICK_FNS) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'ty-chip';
      b.textContent = lab;
      b.onclick = () => {
        inp.value = val;
        setField('exprF', val, true);
      };
      chipBtns.push([val, b]);
      chips.appendChild(b);
    }

    const hint = document.createElement('p');
    hint.className = 'ty-hint';
    hint.textContent = 'Formule esatte fino a n = 15 per le funzioni nei chip; calcolo numerico stabile (fino a n = 6) per qualsiasi f(x) libera.';
    fBox.append(row, errEl, chips, hint);
    body.appendChild(fBox);

    inp.addEventListener('input', () => setField('exprF', inp.value));
    clr.onclick = () => {
      inp.value = '';
      setField('exprF', '');
      inp.focus();
    };

    const nEl = api.control(defs.n, () => getP().n ?? 3, v => setField('n', v));
    const x0El = api.control(defs.x0, () => getP().x0 ?? 0, v => setField('x0', v));
    const x1El = api.control(defs.x1, () => getP().x1 ?? 1.8, v => setField('x1', v));
    const qEl = api.control(defs.q, () => getP().q ?? 0.6, v => setField('q', v));
    const pEl = api.control(defs.pExp, () => getP().pExp ?? 1.0, v => setField('pExp', v));
    const NEl = api.control(defs.N, () => getP().N ?? 12, v => setField('N', v));
    const altEl = api.control(defs.altType, () => getP().altType ?? 'ln2', v => setField('altType', v));
    body.append(nEl, x0El, x1El, qEl, pEl, NEl, altEl);

    const syncVis = () => {
      const p = getP();
      const sc = p.scene;
      if (document.activeElement !== inp && inp.value !== (p.exprF ?? '')) inp.value = p.exprF ?? '';
      const cf = getCompiledF(p.exprF);
      wrap.classList.toggle('is-err', !cf.ok);
      errEl.hidden = cf.ok;
      errEl.textContent = cf.ok ? '' : (cf.error ?? 'Espressione non valida');
      const ek = exprKey(p.exprF);
      for (const [val, b] of chipBtns) b.classList.toggle('on', exprKey(val) === ek);

      fBox.hidden = sc !== 'taylor';
      nEl.hidden = sc !== 'taylor';
      x0El.hidden = sc !== 'taylor';
      x1El.hidden = sc !== 'taylor';
      qEl.hidden = sc !== 'geom';
      pEl.hidden = sc !== 'pseries';
      NEl.hidden = sc === 'taylor';
      altEl.hidden = sc !== 'leibniz';
    };

    panelSync = syncVis;
    syncVis();
  },

  view(p) {
    return getBaseView(p);
  },

  drawBackground(ctx, cam, colors) {
    const M = palette(colors);
    ctx.fillStyle = M.bg;
    ctx.fillRect(0, 0, cam.w, cam.h);
  },

  init(p) {
    curParams = p;
    const st = {
      t: 0,
      degAnimActive: true,
      nAnimActive: true,
      morph: null,
      autoPlay: false,
      autoTimer: 0,
      lastTermDeg: null,
      lastTermDir: 1,
      lastTermAge: 99,
      lastClock: null,
      lastExprKey: null,
      lastX0: null,
      lastKnownDeg: null,
    };
    curState = st;
    if (panelSync) panelSync();
    return st;
  },

  step(st, dt, p) {
    curParams = p;
    st.t += dt;
  },

  retune(st, p, old) {
    curParams = p;
    if (old && old.n !== p.n) {
      st.degAnimActive = false;
      st.autoPlay = false;
    }
    if (old && old.N !== p.N) st.nAnimActive = false;
    if (panelSync) panelSync();
  },

  done(st, p) {
    if (p.scene === 'taylor') {
      const cf = getCompiledF(p.exprF);
      const td = cf.ok ? getTaylorData(p.exprF, cf.fn, clamp(p.x0 ?? 0, -4.5, 4.5), MAX_DEG) : null;
      const count = td && !td.err ? nonZeroTerms(td).length : MAX_DEG + 1;
      return st.t >= count * AUTO_STEP + 0.5;
    }
    const targetN = clamp(Math.round(p.N ?? 12), 1, 30);
    const speed = p.scene === 'leibniz' ? 0.42 : 0.28;
    return st.t >= targetN * speed + 0.5;
  },

  sample(st, p) {
    if (p.scene === 'taylor') {
      const cf = getCompiledF(p.exprF);
      const fn = cf.ok ? cf.fn : (() => NaN);
      const x0 = p.x0 ?? 0, x1 = p.x1 ?? 1.8;
      const deg = activeDeg(st, p);
      const td = cf.ok ? getTaylorData(p.exprF, fn, x0, MAX_DEG) : null;
      const fx = fn(x1);
      const tx = td && !td.err ? evalTaylor(td.coeffs, Math.min(deg, td.maxOrder), x0, x1) : NaN;
      const err = Number.isFinite(fx) && Number.isFinite(tx) ? Math.abs(fx - tx) : 0;
      return { t: st.t, v1: Number.isFinite(tx) ? tx : 0, v2: Math.min(err, 10) };
    }
    if (p.scene === 'geom') {
      const q = p.q ?? 0.6;
      const N = activeTermsN(st, p);
      let s = 0;
      for (let k = 0; k <= N; k++) s += Math.pow(q, k);
      const lim = Math.abs(q) < 1 ? 1 / (1 - q) : s;
      return { t: st.t, v1: clamp(s, -20, 20), v2: clamp(lim, -20, 20) };
    }
    if (p.scene === 'pseries') {
      const pExp = p.pExp ?? 1.0;
      const N = activeTermsN(st, p);
      let s = 0;
      for (let k = 1; k <= N; k++) s += Math.pow(k, -pExp);
      const intV = Math.abs(pExp - 1) < 1e-6 ? Math.log(N + 1) : (Math.pow(N + 1, 1 - pExp) - 1) / (1 - pExp);
      return { t: st.t, v1: s, v2: intV };
    }
    const altType = p.altType === 'pi4' ? 'pi4' : 'ln2';
    const N = activeTermsN(st, p);
    let s = 0;
    for (let k = 1; k <= N; k++) s += (k % 2 === 1 ? 1 : -1) * altTermMag(altType, k);
    return { t: st.t, v1: s, v2: altLimit(altType) };
  },

  graphs(st, p) {
    if (p.scene === 'taylor') {
      return [
        { title: 'Valore Tₙ(x₁) e resto |Rₙ(x₁)|', series: [
          { key: 'v1', label: 'Tₙ(x₁)', color: 'acc' },
          { key: 'v2', label: '|Rₙ(x₁)|', color: 'weight' },
        ] },
      ];
    }
    if (p.scene === 'geom') {
      return [
        { title: 'Somma parziale Sₙ e limite 1/(1−q)', series: [
          { key: 'v1', label: 'Sₙ', color: 'acc' },
          { key: 'v2', label: 'S', color: 'normal' },
        ] },
      ];
    }
    if (p.scene === 'pseries') {
      return [
        { title: 'Somma parziale Sₙ vs integrale', series: [
          { key: 'v1', label: 'Sₙ', color: 'normal' },
          { key: 'v2', label: '∫ x⁻ᵖ dx', color: 'acc' },
        ] },
      ];
    }
    return [
      { title: 'Oscillazione di Sₙ verso il limite S', series: [
        { key: 'v1', label: 'Sₙ', color: 'acc' },
        { key: 'v2', label: 'S', color: 'normal' },
      ] },
    ];
  },

  pointerHover({ sx, sy }) {
    hoverKind = hitTest(sx, sy, curParams);
  },

  cursorAt({ sx, sy }) {
    const h = hitTest(sx, sy, curParams);
    if (h === 'btnPrev' || h === 'btnPlay' || h === 'btnNext') {
      const r = h === 'btnPrev' ? CTRL.prev : h === 'btnPlay' ? CTRL.play : CTRL.next;
      return r?.disabled ? 'default' : 'pointer';
    }
    return h ? 'ew-resize' : null;
  },

  pointerDown({ sx, sy, api }) {
    const p = curParams;
    const h = hitTest(sx, sy, p);
    if (!h || !p || p.scene !== 'taylor') return null;
    if (h === 'btnPrev' || h === 'btnPlay' || h === 'btnNext') {
      const st = curState;
      const meta = CTRL.meta;
      if (st && meta?.valid && meta.td) {
        const td = meta.td;
        const curDeg = clamp(Math.round(p.n ?? meta.effDeg), 0, td.maxOrder);
        const prevDeg = prevNonZeroDeg(td, curDeg);
        const nextDeg = nextNonZeroDeg(td, curDeg);
        if (h === 'btnPrev' && prevDeg != null) {
          st.autoPlay = false;
          st.degAnimActive = false;
          startTermMorph(st, curDeg, prevDeg, -1);
          p.n = prevDeg;
          st.lastKnownDeg = prevDeg;
          api.refresh();
        } else if (h === 'btnNext' && nextDeg != null) {
          st.autoPlay = false;
          st.degAnimActive = false;
          st.autoTimer = 0;
          startTermMorph(st, curDeg, nextDeg, +1);
          p.n = nextDeg;
          st.lastKnownDeg = nextDeg;
          api.refresh();
        } else if (h === 'btnPlay' && !CTRL.play?.disabled) {
          st.degAnimActive = false;
          if (st.autoPlay) {
            st.autoPlay = false;
          } else {
            st.autoPlay = true;
            st.autoTimer = 0;
            if (nextDeg != null) {
              startTermMorph(st, curDeg, nextDeg, +1);
              p.n = nextDeg;
              st.lastKnownDeg = nextDeg;
            } else {
              // Riparti dal primo termine non nullo con calma
              p.n = meta.firstDeg;
              st.lastKnownDeg = meta.firstDeg;
              st.morph = null;
              st.lastTermDeg = meta.firstDeg;
              st.lastTermDir = 1;
              st.lastTermAge = 0;
            }
            api.refresh();
          }
        }
      }
      return { move() {}, up() {} };
    }
    dragKind = h;
    return {
      move({ wx }) {
        if (h === 'x0') {
          p.x0 = Math.round(clamp(wx, -3.0, 3.0) * 20) / 20;
        } else if (h === 'x1') {
          p.x1 = Math.round(clamp(wx, -4.5, 4.5) * 20) / 20;
        }
        api.refresh();
      },
      up() { dragKind = null; },
    };
  },

  mount() {
    stage.reset();
    hoverKind = null;
    dragKind = null;
    CTRL.prev = CTRL.play = CTRL.next = CTRL.meta = null;
  },

  draw(P, st, p, ui = {}) {
    curState = st;
    curParams = p;
    const sig = `${p.scene}|${p.exprF}|${p.n}|${p.x0}|${p.x1}|${p.q}|${p.pExp}|${p.N}|${p.altType}`;
    if (panelSync && sig !== lastPanelSig) {
      lastPanelSig = sig;
      panelSync();
    }
    stage.begin(P, ui);
    const M = P.M ?? palette(P.c);
    void reducedMotion;

    if (p.scene === 'geom') { CTRL.prev = CTRL.play = CTRL.next = CTRL.meta = null; drawGeom(P, M, st, p); }
    else if (p.scene === 'pseries') { CTRL.prev = CTRL.play = CTRL.next = CTRL.meta = null; drawPSeries(P, M, st, p); }
    else if (p.scene === 'leibniz') { CTRL.prev = CTRL.play = CTRL.next = CTRL.meta = null; drawLeibniz(P, M, st, p); }
    else drawTaylor(P, M, st, p, ui);
  },

  formulas(st, p) {
    if (p.scene === 'geom') {
      const q = clamp(p.q ?? 0.6, -1.2, 1.2);
      const N = activeTermsN(st, p);
      let s = 0;
      for (let k = 0; k <= N; k++) s += Math.pow(q, k);
      const conv = Math.abs(q) < 1;
      const lim = conv ? 1 / (1 - q) : NaN;
      return [
        { h: 'Serie geometrica' },
        { key: true, tex: `S_n = \\sum_{k=0}^{n} q^k = \\frac{1 - q^{n+1}}{1 - q}` },
        { key: true, tex: `S_{${N}} = ${Ccol('acc', tn(s, 4))}\\quad (q = ${tn(q, 2)})` },
        ...(conv
          ? [{ tex: `S = \\frac{1}{1 - q} = ${Ccol('normal', tn(lim, 4))},\\quad |S - S_{${N}}| = ${tn(Math.abs(lim - s), 4)}` }]
          : [{ tex: `${Ccol('weight', Math.abs(q + 1) < 1e-6 ? '\\text{Indeterminata } (q = -1)' : '\\text{Diverge } (|q| \\ge 1)')}` }]),
      ];
    }

    if (p.scene === 'pseries') {
      const pExp = clamp(p.pExp ?? 1.0, 0.4, 3.0);
      const N = activeTermsN(st, p);
      let s = 0;
      for (let k = 1; k <= N; k++) s += Math.pow(k, -pExp);
      const intV = Math.abs(pExp - 1) < 1e-6 ? Math.log(N + 1) : (Math.pow(N + 1, 1 - pExp) - 1) / (1 - pExp);
      const conv = pExp > 1;
      return [
        { h: 'Serie armonica e criterio integrale' },
        { key: true, tex: `S_{${N}} = \\sum_{k=1}^{${N}} \\frac{1}{k^{${tn(pExp, 1)}}} = ${Ccol(conv ? 'normal' : 'weight', tn(s, 4))}` },
        { tex: `\\int_{1}^{${N + 1}} x^{-${tn(pExp, 1)}}\\,dx = ${Ccol('acc', tn(intV, 4))}` },
        { tex: conv
          ? `${Ccol('normal', '\\text{Converge } (p > 1)')}${Math.abs(pExp - 2) < 1e-6 ? ',\\; \\zeta(2) = \\frac{\\pi^2}{6}' : ''}`
          : `${Ccol('weight', '\\text{Diverge a } +\\infty\\; (p \\le 1)')}` },
      ];
    }

    if (p.scene === 'leibniz') {
      const altType = p.altType === 'pi4' ? 'pi4' : 'ln2';
      const N = activeTermsN(st, p);
      let s = 0;
      for (let k = 1; k <= N; k++) s += (k % 2 === 1 ? 1 : -1) * altTermMag(altType, k);
      const S = altLimit(altType);
      const aNext = altTermMag(altType, N + 1);
      const sTex = altType === 'pi4' ? '\\frac{\\pi}{4}' : '\\ln 2';
      return [
        { h: 'Criterio di Leibniz' },
        { key: true, tex: altType === 'pi4'
          ? `\\sum_{k=0}^{\\infty} \\frac{(-1)^k}{2k+1} = \\frac{\\pi}{4}`
          : `\\sum_{k=1}^{\\infty} \\frac{(-1)^{k-1}}{k} = \\ln 2` },
        { key: true, tex: `S_{${N}} = ${Ccol('acc', tn(s, 4))},\\quad S = ${sTex} \\approx ${Ccol('normal', tn(S, 4))}` },
        { tex: `|S - S_{${N}}| = ${tn(Math.abs(S - s), 4)} \\le a_{${N + 1}} = ${Ccol('normal', tn(aNext, 4))}` },
      ];
    }

    const cf = getCompiledF(p.exprF);
    const fn = cf.ok ? cf.fn : (() => NaN);
    const x0 = p.x0 ?? 0, x1 = p.x1 ?? 1.8;
    const deg = activeDeg(st, p);
    const td = cf.ok ? getTaylorData(p.exprF, fn, x0, MAX_DEG) : null;
    const effDeg = td ? Math.min(deg, td.maxOrder) : 0;
    const fx = fn(x1);
    const tx = td && !td.err ? evalTaylor(td.coeffs, effDeg, x0, x1) : NaN;
    const err = Number.isFinite(fx) && Number.isFinite(tx) ? Math.abs(fx - tx) : NaN;
    return [
      { h: 'Polinomio di Taylor' },
      { key: true, tex: cf.ok ? `f(x) = ${exprToTex(p.exprF)}` : '\\text{Espressione non valida}' },
      { key: true, tex: `T_n(x) = \\sum_{k=0}^{n} \\frac{f^{(k)}(x_0)}{k!}\\,(x - x_0)^k` },
      ...(td && !td.err
        ? [
          { tex: `T_{${effDeg}}(x) = ${Ccol('acc', formatTaylorTex(td.coeffs, effDeg, x0, 4))}` },
          { tex: `|R_{${effDeg}}(${tn(x1, 2)})| = ${Ccol('weight', Number.isFinite(err) ? (err < 1e-4 && err > 0 ? err.toExponential(2) : tn(err, 4)) : '—')}` },
          ...(Number.isFinite(td.radius) ? [{ tex: `\\text{Raggio di convergenza: } R = ${Ccol('weight', tn(td.radius, 2))}` }] : []),
        ]
        : [{ tex: `\\text{Centro non valido: } x_0 = ${tn(x0, 2)}` }]),
    ];
  },

  derivation() {
    const fC = CT('vel', 'f');
    const tC = CT('acc', 'T_n');
    const qC = CT('acc', 'q');
    const sC = CT('normal', 'S_n');
    const res1 = `c_k = \\frac{${fC}^{(k)}(x_0)}{k!}`;
    const res2 = `${sC} = \\frac{1 - ${qC}^{n+1}}{1 - ${qC}} \\;\\xrightarrow{\\;n\\to\\infty\\;}\\; \\frac{1}{1 - ${qC}} \\quad (|${qC}| < 1)`;
    const res3 = `\\sum_{k=1}^{\\infty} \\frac{1}{k} = +\\infty`;
    return [
      {
        id: 'taylor_coeff',
        title: 'Coefficienti del polinomio di Taylor',
        result: res1,
        steps: [
          { tex: `${tC}(x) = c_0 + c_1(x - x_0) + c_2(x - x_0)^2 + \\cdots + c_n(x - x_0)^n`, note: 'Cerchiamo un polinomio centrato in x₀ che imiti f e le sue prime n derivate' },
          { tex: `${tC}(x_0) = c_0 = ${fC}(x_0)`, note: 'Valutando in x₀ tutti i termini con (x − x₀) si annullano' },
          { tex: `${tC}'(x_0) = c_1 = ${fC}'(x_0),\\quad ${tC}''(x_0) = 2\\,c_2 = ${fC}''(x_0)`, note: 'Derivando due volte, la potenza (x − x₀)² fa scendere il fattore 2' },
          { tex: `${tC}^{(k)}(x_0) = k!\\,c_k = ${fC}^{(k)}(x_0)`, note: 'Alla derivata k-esima il fattore che scende è k! = k(k−1)…1' },
          { box: res1, note: 'Dividendo per k! si ottengono i coefficienti univoci di Taylor!' },
        ],
      },
      {
        id: 'geom_sum',
        title: 'Somma della serie geometrica',
        result: res2,
        steps: [
          { tex: `${sC} = 1 + ${qC} + ${qC}^2 + \\cdots + ${qC}^n`, note: 'Scriviamo la somma parziale dei primi n + 1 termini' },
          { tex: `${qC}\\,${sC} = ${qC} + ${qC}^2 + \\cdots + ${qC}^n + ${qC}^{n+1}`, note: 'Moltiplichiamo entrambi i membri per la ragione q' },
          { tex: `(1 - ${qC})\\,${sC} = 1 - ${qC}^{n+1}`, note: 'Sottraiamo membro a membro: i termini centrali si cancellano a telescopio' },
          { tex: `${sC} = \\frac{1 - ${qC}^{n+1}}{1 - ${qC}} \\quad (${qC} \\ne 1)`, note: 'Per |q| < 1 si ha q^(n+1) → 0 quando n → ∞' },
          { box: res2, note: 'La serie geometrica converge se e solo se |q| < 1!' },
        ],
      },
      {
        id: 'harmonic_oresme',
        title: 'Divergenza della serie armonica (Oresme)',
        result: res3,
        steps: [
          { tex: `S = 1 + \\frac{1}{2} + \\left(\\frac{1}{3} + \\frac{1}{4}\\right) + \\left(\\frac{1}{5} + \\frac{1}{6} + \\frac{1}{7} + \\frac{1}{8}\\right) + \\cdots`, note: 'Raggruppiamo i termini in blocchi di lunghezza 2, 4, 8, … (potenze di 2)' },
          { tex: `\\frac{1}{3} + \\frac{1}{4} > \\frac{1}{4} + \\frac{1}{4} = \\frac{1}{2}`, note: 'Sostituiamo ogni termine del blocco con l’ultimo, che è il più piccolo' },
          { tex: `\\frac{1}{5} + \\frac{1}{6} + \\frac{1}{7} + \\frac{1}{8} > 4 \\cdot \\frac{1}{8} = \\frac{1}{2}`, note: 'Anche il blocco successivo (e ogni blocco da 2ᵐ termini) supera 1/2' },
          { tex: `S_{2^m} > 1 + \\frac{m}{2} \\;\\xrightarrow{\\;m\\to\\infty\\;}\\; +\\infty`, note: 'Sommando infiniti contributi ≥ 1/2 la somma cresce senza limite' },
          { box: res3, note: 'Anche se 1/k → 0, la serie armonica diverge!' },
        ],
      },
    ];
  },

  lesson: {
    base: { scene: 'taylor', exprF: 'sin(x)', x0: 0, x1: 2.2, n: 1, showRem: true, showRadius: true, showProj: true, grid: true },
    steps: [
      { title: 'Approssimazione lineare di sin(x)',
        say: 'Con grado $n = 1$, il polinomio di Taylor $[acc T_1(x) = x]$ è solo la retta tangente in $[normal x_0 = 0]$. Lontano da $0$ la fascia rossa del resto $|R_1(x)|$ cresce subito.' },
      { title: 'Incolla il polinomio alla curva',
        say: 'Alza il grado $n$ fino a $n \\ge 5$ (oppure premi Play): ogni termine dispari in più piega il polinomio attorno a $[vel \\sin(x)]$ e schiaccia il resto in $x_1 = 2{,}2$.',
        goal: { ask: 'Prova tu: porta $n \\ge 5$ su $\\sin(x)$.', only: ['n'],
          test: p => (p.n ?? 1) >= 5,
          ok: 'Perfetto! Con $T_5(x) = x - x^3/6 + x^5/120$ l’errore scende sotto $0{,}04$ anche a $x_1 = 2{,}2$.' } },
      { title: 'Il muro del raggio di convergenza',
        set: { scene: 'taylor', exprF: 'ln(1+x)', x0: 0, x1: 1.35, n: 7, showRem: true, showRadius: true, showProj: true },
        say: 'Su $\\ln(1+x)$ centrato in $0$ c’è un asintoto a $x = -1$: il raggio è $R = 1$. Oltre $x = +1$ il polinomio diverge esplodendo anche se la funzione è liscia!' },
      { title: 'Serie geometrica: quando converge?', play: true, derive: 'geom_sum',
        set: { scene: 'geom', q: 0.6, N: 12, showTerms: true },
        say: 'Quando $|q| < 1$ i termini si rimpiccioliscono in fretta e le somme parziali $[acc S_n]$ si adagiano su $[normal S = 1/(1-q)]$. Prova poi $q = 1{,}1$ o $q = -1$!' },
      { title: 'La soglia critica p = 1',
        set: { scene: 'pseries', pExp: 1.0, N: 15, showIntegral: true },
        say: 'Per $p = 1$ (serie armonica) l’area sotto $1/x$ è $\\ln(N+1) \\to +\\infty$, quindi la serie diverge. Porta $p \\ge 2$ per vederla fermarsi sotto $\\pi^2/6 \\approx 1{,}645$!',
        goal: { ask: 'Prova tu: porta $p \\ge 2$ nella serie armonica.', only: ['pExp'],
          test: p => (p.pExp ?? 1.0) >= 2.0,
          ok: 'Ottimo! Per $p = 2$ (problema di Basilea) la serie converge esattamente a $\\pi^2/6 \\approx 1{,}6449$.' } },
    ],
  },

  theory: `
<h2>Serie numeriche e polinomi di Taylor (Cap. 9)</h2>
<p>Un <b>polinomio di Taylor</b> approssima localmente una funzione regolare $f$ attorno a un centro $x_0$ facendo coincidere il valore e le prime $n$ derivate:</p>
<div class="box">$$T_n(x) = \\sum_{k=0}^{n} \\frac{f^{(k)}(x_0)}{k!}\\,(x - x_0)^k, \\qquad f(x) = T_n(x) + R_n(x)$$
Per il <b>resto di Peano</b> si ha $R_n(x) = o((x - x_0)^n)$ per $x \\to x_0$; per il <b>resto di Lagrange</b> esiste $\\xi$ tra $x_0$ e $x$ tale che $R_n(x) = \\frac{f^{(n+1)}(\\xi)}{(n+1)!}(x - x_0)^{n+1}$.</div>

<h3>Raggio di convergenza</h3>
<p>Una serie di potenze $\\sum c_k (x - x_0)^k$ converge assolutamente nell'intervallo $(x_0 - R,\\, x_0 + R)$ e diverge all'esterno. Per $\\ln(1+x)$ e $\\frac{1}{1-x}$ centrate in $0$ il raggio è $R = 1$; anche per $\\frac{1}{1+x^2}$ (liscia su tutto $\\mathbb{R}$) vale $R = 1$ a causa dei poli complessi in $\\pm i$.</p>

<h3>Serie notevoli e criteri</h3>
<ul>
  <li><b>Serie geometrica:</b> $\\sum_{k=0}^{\\infty} q^k$ converge a $\\frac{1}{1-q}$ se e solo se $|q| &lt; 1$; diverge per $q \\ge 1$, è indeterminata per $q = -1$ e irregolare per $q &lt; -1$.</li>
  <li><b>Serie armonica generalizzata (criterio integrale):</b> $\\sum_{n=1}^{\\infty} \\frac{1}{n^p}$ ha lo stesso carattere di $\\int_1^{\\infty} x^{-p}\\,dx$, dunque <b>converge se e solo se $p &gt; 1$</b>. Per $p = 2$ converge a $\\frac{\\pi^2}{6}$.</li>
  <li><b>Criterio di Leibniz:</b> se $a_n \\ge 0$ è decrescente e tende a $0$, la serie $\\sum (-1)^{n-1} a_n$ converge a un limite $S$ con stima d'errore garantita $|S - S_n| \\le a_{n+1}$.</li>
</ul>

<h3>Esercizi</h3>
<details><summary>1. Scrivi $T_5(x)$ di $\\sin(x)$ centrato in $x_0 = 0$ e stima l'errore in $x = 1$.</summary>
<p>$T_5(x) = x - \\frac{x^3}{6} + \\frac{x^5}{120}$. Poiché la derivata sesta è $-\\sin(x)$ (limitata da $1$), il resto di Lagrange dà $|R_5(1)| \\le \\frac{1}{6!} = \\frac{1}{720} \\approx 0{,}0014$ (l'errore reale è circa $0{,}00019$).</p></details>
<details><summary>2. Calcola la somma della serie $\\sum_{k=0}^{\\infty} \\left(\\frac{3}{5}\\right)^k$ e quanti termini servono per errore $&lt; 10^{-3}$.</summary>
<p>Con $q = 0{,}6 &lt; 1$ la somma è $S = \\frac{1}{1 - 0{,}6} = 2{,}5$. Il resto è $|S - S_n| = \\frac{0{,}6^{n+1}}{0{,}4} &lt; 10^{-3} \\Rightarrow 0{,}6^{n+1} &lt; 4 \\cdot 10^{-4} \\Rightarrow n \\ge 15$.</p></details>
<details><summary>3. Perché la serie $\\sum_{k=1}^{\\infty} \\frac{(-1)^{k-1}}{k}$ converge anche se $\\sum \\frac{1}{k}$ diverge?</summary>
<p>Non converge assolutamente, ma $a_k = \\frac{1}{k}$ è positiva, decrescente e tende a $0$: per il <b>criterio di Leibniz</b> le somme parziali oscillano a zig-zag restringendosi attorno a $\\ln 2 \\approx 0{,}6931$ (convergenza condizionata).</p></details>
`,
};
