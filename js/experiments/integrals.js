// Modulo «Integrale di Riemann e TFC» (Matematica — Analisi 1, Cap. 8 del Compendio):
// Culmine visivo di Essence of Calculus (3Blue1Brown / Manim) in 4 scenari interattivi:
//   1. darboux — Somme di Darboux s(P) ≤ I ≤ S(P) e somme di Riemann (sinistra, destra, punto medio, trapezi)
//   2. ftc     — Teorema Fondamentale del Calcolo A'(x) = f(x) (doppio piano sincronizzato con striscia dA)
//   3. mean    — Teorema della media integrale (rettangolo equivalente di altezza f̄ e livellamento animato)
//   4. area2   — Area tra due curve ∫|f(x) − g(x)| dx con campi liberi f(x), g(x) e intersezioni

import { clamp, niceStep, tn } from '../core/math.js';
import { palette, isGrid2d, setGrid2d, drawPlaneGrid, drawPlaneAxes, tex, texWidth, reducedMotion } from '../core/manim.js';
import { Stage, C as Ccol, CT } from '../core/annot.js';
import { compileExpr, exprToTex, sampleCurve, findRoots, findIntersections } from './functions-math.js';

const stage = new Stage();
let curParams = null;
let curState = null;

/* ================= Cache espressioni & integrazione numerica ================= */

const cacheF = { raw: null, res: null };
const cacheG = { raw: null, res: null };
const ftcTableCache = { key: '', xs: null, As: null, ymin: -2, ymax: 2 };

function getCompiled(cache, raw) {
  const s = String(raw ?? '').trim();
  if (cache.raw !== s || !cache.res) {
    cache.raw = s;
    cache.res = compileExpr(s);
  }
  return cache.res;
}

const getCompiledF = raw => getCompiled(cacheF, raw);
const getCompiledG = raw => getCompiled(cacheG, raw);

function exprKey(raw) {
  return String(raw ?? '').replace(/\s+/g, '').replace(/−/g, '-').toLowerCase();
}

// Chip rapidi di funzioni tipiche degli esercizi di Analisi 1
const QUICK_FNS = [
  ['x^2/2', 'x²/2'],
  ['sin(x)', 'sin(x)'],
  ['x^3/4 - x', 'x³/4−x'],
  ['e^(x/2)', 'e^(x/2)'],
  ['sqrt(x+2)', '√(x+2)'],
  ['1/(1+x^2)', '1/(1+x²)'],
  ['cos(x)', 'cos(x)'],
];

const QUICK_GS = [
  ['x/2 + 1', 'x/2+1'],
  ['x/2', 'x/2'],
  ['cos(x)', 'cos(x)'],
  ['1', '1'],
  ['x^2/4', 'x²/4'],
  ['0', '0'],
];

// Inquadrature curate per le funzioni più usate
const CURATED_VIEWS = {
  'x^2/2':     { xmin: -2.6, xmax: 4.2, ymin: -1.4, ymax: 6.4 },
  'sin(x)':    { xmin: -1.2, xmax: 7.0, ymin: -1.7, ymax: 1.7 },
  'cos(x)':    { xmin: -1.2, xmax: 7.0, ymin: -1.7, ymax: 1.7 },
  'x^3/4-x':   { xmin: -3.2, xmax: 3.4, ymin: -2.6, ymax: 2.8 },
  'e^(x/2)':   { xmin: -3.0, xmax: 3.8, ymin: -0.9, ymax: 6.8 },
  'exp(x/2)':  { xmin: -3.0, xmax: 3.8, ymin: -0.9, ymax: 6.8 },
  'sqrt(x+2)': { xmin: -2.4, xmax: 5.4, ymin: -0.9, ymax: 3.5 },
  '1/(1+x^2)': { xmin: -4.2, xmax: 4.2, ymin: -0.45, ymax: 1.45 },
};

function computeAutoY(fn, xmin, xmax, { fallback = [-3, 3], includeZero = true, padFrac = 0.16, cap = 16 } = {}) {
  const N = 220;
  const vals = [];
  for (let i = 0; i <= N; i++) {
    const x = xmin + (i / N) * (xmax - xmin);
    const y = fn(x);
    if (Number.isFinite(y) && Math.abs(y) <= cap) vals.push(y);
  }
  if (vals.length < 4) return { ymin: fallback[0], ymax: fallback[1] };
  vals.sort((a, b) => a - b);
  const lo = vals[Math.floor(vals.length * 0.02)];
  const hi = vals[Math.ceil(vals.length * 0.98) - 1];
  let ymin = includeZero ? Math.min(0, lo) : lo;
  let ymax = includeZero ? Math.max(0, hi) : hi;
  if (ymax - ymin < 0.8) {
    const mid = 0.5 * (ymin + ymax);
    ymin = mid - 1.1;
    ymax = mid + 1.1;
  }
  const pad = (ymax - ymin) * padFrac;
  return { ymin: ymin - pad, ymax: ymax + pad };
}

function getBaseView(p) {
  if (p.scene === 'area2') {
    const cf = getCompiledF(p.exprF);
    const cg = getCompiledG(p.exprG);
    const xmin = -3.4, xmax = 4.2;
    const yf = cf.ok ? computeAutoY(cf.fn, xmin, xmax, { fallback: [-2.5, 4.5], cap: 12 }) : { ymin: -2.5, ymax: 4.5 };
    const yg = cg.ok ? computeAutoY(cg.fn, xmin, xmax, { fallback: [-2.5, 4.5], cap: 12 }) : { ymin: -2.5, ymax: 4.5 };
    const ymin = Math.min(-1.5, yf.ymin, yg.ymin);
    const ymax = Math.max(2.5, yf.ymax, yg.ymax);
    return { xmin, xmax, ymin: clamp(ymin, -8, -0.5), ymax: clamp(ymax, 1.5, 10) };
  }
  const k = exprKey(p.exprF);
  const cur = CURATED_VIEWS[k];
  if (cur) return { ...cur };
  const cf = getCompiledF(p.exprF);
  const xmin = -3.4, xmax = 4.2;
  const yr = cf.ok ? computeAutoY(cf.fn, xmin, xmax, { fallback: [-3, 4], includeZero: true, padFrac: 0.16, cap: 14 }) : { ymin: -3, ymax: 4 };
  return { xmin, xmax, ymin: yr.ymin, ymax: yr.ymax };
}

function getTopBounds(p, fn) {
  const k = exprKey(p.exprF);
  const cur = CURATED_VIEWS[k];
  if (cur) {
    // Se a o b superano di poco il range curato, allarga dolcemente in x
    const lo = Math.min(cur.xmin, (p.a ?? 0) - 0.6, (p.scene === 'ftc' ? (p.xPos ?? 0) : (p.b ?? 0)) - 0.6);
    const hi = Math.max(cur.xmax, (p.b ?? 3) + 0.6, (p.scene === 'ftc' ? (p.xPos ?? 0) : (p.a ?? 0)) + 0.6);
    return { xmin: lo, xmax: hi, ymin: cur.ymin, ymax: cur.ymax };
  }
  const xmin = Math.min(-3.4, (p.a ?? 0) - 0.6);
  const xmax = Math.max(4.2, (p.b ?? 3) + 0.6);
  const yr = computeAutoY(fn, xmin, xmax, { fallback: [-3, 4], includeZero: true, padFrac: 0.16, cap: 14 });
  return { xmin, xmax, ymin: yr.ymin, ymax: yr.ymax };
}

// Regola di Simpson composita (gestisce gracefully a > b, a = b e bordi dominio)
function simpson(fn, a, b, n = 128) {
  if (!Number.isFinite(a) || !Number.isFinite(b)) return NaN;
  if (Math.abs(b - a) < 1e-12) return 0;
  const sign = b < a ? -1 : 1;
  const lo = Math.min(a, b);
  const hi = Math.max(a, b);
  const N = Math.max(4, n % 2 === 0 ? n : n + 1);
  const h = (hi - lo) / N;

  const evalSafe = x => {
    const v = fn(x);
    if (Number.isFinite(v) && Math.abs(v) < 1e6) return v;
    return NaN;
  };

  let sum = 0;
  let validPairs = 0;
  for (let i = 0; i < N; i += 2) {
    const x0 = lo + i * h;
    const x1 = x0 + h;
    const x2 = x0 + 2 * h;
    const y0 = evalSafe(x0 === lo ? x0 + h * 1e-4 : x0);
    const y1 = evalSafe(x1);
    const y2 = evalSafe(x2 === hi ? x2 - h * 1e-4 : x2);
    if (Number.isFinite(y0) && Number.isFinite(y1) && Number.isFinite(y2)) {
      sum += (y0 + 4 * y1 + y2) * (h / 3);
      validPairs++;
    } else if (Number.isFinite(y1)) {
      sum += y1 * (2 * h);
      validPairs++;
    }
  }
  return validPairs > 0 ? sign * sum : NaN;
}

// Integrale con alta precisione (e opzionalmente spezzato sulle radici per |f - g|)
function integrateExact(fn, a, b, n = 200) {
  return simpson(fn, a, b, n);
}

// Integrale di |f - g| spezzato sulle intersezioni per evitare l'errore di Simpson sullo spigolo
function integrateAbsDiff(fFn, gFn, a, b) {
  if (!Number.isFinite(a) || !Number.isFinite(b)) return { signed: NaN, area: NaN };
  if (!(b > a + 1e-9)) {
    if (Math.abs(b - a) < 1e-9) return { signed: 0, area: 0 };
    const rev = integrateAbsDiff(fFn, gFn, b, a);
    return { signed: -rev.signed, area: rev.area };
  }
  const diff = x => {
    const u = fFn(x), v = gFn(x);
    return Number.isFinite(u) && Number.isFinite(v) ? u - v : NaN;
  };
  const roots = findRoots(diff, a, b, { samples: 240, max: 20 });
  const cuts = [a, ...roots.filter(r => r > a + 1e-5 && r < b - 1e-5), b];
  let signed = 0;
  let area = 0;
  for (let i = 0; i < cuts.length - 1; i++) {
    const s = simpson(diff, cuts[i], cuts[i + 1], 96);
    if (Number.isFinite(s)) {
      signed += s;
      area += Math.abs(s);
    }
  }
  return { signed, area };
}

// Tabella cached della funzione integrale A(t) = ∫_a^t f(u) du per il doppio piano FTC
function getFTCTable(exprF, fn, a, xmin, xmax) {
  const key = `${exprKey(exprF)}|${a.toFixed(3)}|${xmin.toFixed(2)}|${xmax.toFixed(2)}`;
  if (ftcTableCache.key === key && ftcTableCache.xs) return ftcTableCache;

  const N = 220;
  const xs = new Array(N + 1);
  const As = new Array(N + 1);
  for (let i = 0; i <= N; i++) xs[i] = xmin + (i / N) * (xmax - xmin);

  // Trova l'indice più vicino ad a e integra in avanti e all'indietro con Simpson a 4 sottopassi
  let ia = 0;
  let bestD = Infinity;
  for (let i = 0; i <= N; i++) {
    const d = Math.abs(xs[i] - a);
    if (d < bestD) { bestD = d; ia = i; }
  }
  As[ia] = simpson(fn, a, xs[ia], 8);
  if (!Number.isFinite(As[ia])) As[ia] = 0;

  for (let i = ia + 1; i <= N; i++) {
    const ds = simpson(fn, xs[i - 1], xs[i], 6);
    As[i] = Number.isFinite(ds) ? As[i - 1] + ds : NaN;
  }
  for (let i = ia - 1; i >= 0; i--) {
    const ds = simpson(fn, xs[i + 1], xs[i], 6);
    As[i] = Number.isFinite(ds) ? As[i + 1] + ds : NaN;
  }

  let lo = 0, hi = 0;
  let any = false;
  for (let i = 0; i <= N; i++) {
    const v = As[i];
    if (!Number.isFinite(v) || Math.abs(v) > 25) continue;
    if (!any) { lo = Math.min(0, v); hi = Math.max(0, v); any = true; }
    else { if (v < lo) lo = v; if (v > hi) hi = v; }
  }
  if (!any || hi - lo < 0.8) {
    const mid = 0.5 * (lo + hi);
    lo = mid - 1.4;
    hi = mid + 1.4;
  }
  const pad = (hi - lo) * 0.18;
  ftcTableCache.key = key;
  ftcTableCache.xs = xs;
  ftcTableCache.As = As;
  ftcTableCache.ymin = lo - pad;
  ftcTableCache.ymax = hi + pad;
  return ftcTableCache;
}

// Calcola somme di Darboux (s, S) e Riemann (left, right, mid, trap) su [a, b] con n suddivisioni
function computeRiemann(fn, a, b, n) {
  const N = clamp(Math.round(n), 2, 60);
  if (!(b > a + 1e-6)) {
    return { n: N, dx: 0, lower: 0, upper: 0, left: 0, right: 0, mid: 0, trap: 0, bins: [] };
  }
  const dx = (b - a) / N;
  const sub = N > 30 ? 12 : 20;
  let lower = 0, upper = 0, left = 0, right = 0, mid = 0, trap = 0;
  const bins = new Array(N);

  for (let i = 0; i < N; i++) {
    const x0 = a + i * dx;
    const x1 = x0 + dx;
    const xm = 0.5 * (x0 + x1);
    const yL = fn(x0);
    const yR = fn(x1);
    const yM = fn(xm);

    let lo = Infinity, hi = -Infinity;
    for (let k = 0; k <= sub; k++) {
      const t = x0 + (k / sub) * dx;
      const y = fn(t);
      if (!Number.isFinite(y)) continue;
      if (y < lo) lo = y;
      if (y > hi) hi = y;
    }
    if (!Number.isFinite(lo) || !Number.isFinite(hi)) { lo = 0; hi = 0; }
    const lVal = Number.isFinite(yL) ? yL : 0;
    const rVal = Number.isFinite(yR) ? yR : 0;
    const mVal = Number.isFinite(yM) ? yM : 0;

    lower += lo * dx;
    upper += hi * dx;
    left += lVal * dx;
    right += rVal * dx;
    mid += mVal * dx;
    trap += 0.5 * (lVal + rVal) * dx;

    bins[i] = { x0, x1, xm, lo, hi, yL: lVal, yR: rVal, yM: mVal };
  }

  return { n: N, dx, lower, upper, left, right, mid, trap, bins };
}

function activeMethodSum(res, method) {
  if (method === 'left') return res.left;
  if (method === 'right') return res.right;
  if (method === 'mid') return res.mid;
  if (method === 'trap') return res.trap;
  return 0.5 * (res.lower + res.upper);
}

/* ================= Valori animati quando ▶ Play è attivo ================= */

function activeN(st, p) {
  const base = clamp(Math.round(p.n ?? 8), 2, 60);
  if (p.scene !== 'darboux' || !st || st.t <= 1e-4 || st.nAnimActive === false) return base;
  const f = clamp(st.t / 4.8, 0, 1);
  // Progressione morbida 2 → 50
  const e = f < 0.5 ? 2 * f * f : 1 - Math.pow(-2 * f + 2, 2) / 2;
  return Math.round(2 + 48 * e);
}

function activeXPos(st, p) {
  const a = p.a ?? 0;
  const b = p.b ?? 3.14;
  const base = clamp(p.xPos ?? 2.2, -5.5, 6.8);
  if (p.scene !== 'ftc' || !st || st.t <= 1e-4 || st.xAnimActive === false) return base;
  const f = clamp(st.t / 5.2, 0, 1);
  const e = f * f * (3 - 2 * f);
  return a + (b - a) * e;
}

function activeLevel(st, p) {
  if (p.scene !== 'mean' || !st || st.t <= 1e-4 || st.meanAnimActive === false) return 0;
  // Anima 0 → 1 (livella l'area nel rettangolo), tiene la pausa e resta al rettangolo equivalente
  const f = clamp(st.t / 3.0, 0, 1);
  return f * f * (3 - 2 * f);
}

function activeScanFrac(st, p) {
  if (p.scene !== 'area2' || !st || st.t <= 1e-4 || st.areaAnimActive === false) return 1;
  const f = clamp(st.t / 3.0, 0, 1);
  return f * f * (3 - 2 * f);
}

/* ================= Pannelli grafici sincronizzati ================= */

function makePane(x, y, w, h, xmin, xmax, ymin, ymax) {
  const sx = w / Math.max(1e-6, xmax - xmin);
  const sy = h / Math.max(1e-6, ymax - ymin);
  return {
    x, y, w, h, xmin, xmax, ymin, ymax, sx, sy,
    toX: wx => x + (wx - xmin) * sx,
    toY: wy => y + h - (wy - ymin) * sy,
    toS: (wx, wy) => [x + (wx - xmin) * sx, y + h - (wy - ymin) * sy],
    fromX: px => xmin + (px - x) / sx,
    fromY: py => ymin + (y + h - py) / sy,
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
  const yStep = niceStep(56 / pane.sy);
  pane.clip(ctx, () => {
    ctx.save();
    ctx.strokeStyle = M.plane;
    ctx.globalAlpha = M.planeA[1] * 0.9;
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    for (let gx = Math.ceil(pane.xmin / (xStep / 2)) * (xStep / 2); gx <= pane.xmax; gx += xStep / 2) {
      const sx = Math.round(pane.toX(gx)) + 0.5;
      ctx.moveTo(sx, pane.y); ctx.lineTo(sx, pane.y + pane.h);
    }
    for (let gy = Math.ceil(pane.ymin / (yStep / 2)) * (yStep / 2); gy <= pane.ymax; gy += yStep / 2) {
      const sy = Math.round(pane.toY(gy)) + 0.5;
      ctx.moveTo(pane.x, sy); ctx.lineTo(pane.x + pane.w, sy);
    }
    ctx.stroke();

    ctx.globalAlpha = M.planeA[0] * 0.85;
    ctx.lineWidth = 1.15;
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

function drawPaneAxes(P, M, pane, { xLabel = 'x', yLabel = 'y', yColor = M.axis } = {}) {
  const { ctx } = P;
  const xStep = niceStep(76 / pane.sx);
  const yStep = niceStep(56 / pane.sy);
  const ox = clamp(pane.toX(0), pane.x + 2, pane.x + pane.w - 2);
  const oy = clamp(pane.toY(0), pane.y + 2, pane.y + pane.h - 2);
  const axisXIn = pane.ymin <= 0 && pane.ymax >= 0;
  const axisYIn = pane.xmin <= 0 && pane.xmax >= 0;

  const isTallYLabel = Boolean(yLabel && yLabel.includes('\\int'));
  pane.clip(ctx, () => {
    ctx.save();
    ctx.strokeStyle = M.axis;
    ctx.globalAlpha = M.dark ? 0.58 : 0.48;
    ctx.lineWidth = 1.4;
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
      const ly = oy + 13 > pane.y + pane.h - 6 ? oy - 12 : oy + 13;
      for (let gx = Math.ceil(pane.xmin / xStep) * xStep; gx <= pane.xmax; gx += xStep) {
        if (Math.abs(gx) < 1e-7) continue;
        const sx = pane.toX(gx);
        if (sx < pane.x + 18 || sx > pane.x + pane.w - 22) continue;
        tex(P, sx, ly, formatTick(gx), { size: 10.2, color: M.muted, halo: M.bg });
      }
    }
    if (axisYIn) {
      const lx = ox - 8 < pane.x + 22 ? ox + 8 : ox - 8;
      const al = ox - 8 < pane.x + 22 ? 'left' : 'right';
      const yMinClear = isTallYLabel ? pane.y + 42 : pane.y + 26;
      for (let gy = Math.ceil(pane.ymin / yStep) * yStep; gy <= pane.ymax; gy += yStep) {
        if (Math.abs(gy) < 1e-7) continue;
        const sy = pane.toY(gy);
        if (sy < yMinClear || sy > pane.y + pane.h - 12) continue;
        tex(P, lx, sy, formatTick(gy), { size: 10.2, color: M.muted, align: al, halo: M.bg });
      }
    }
  });

  if (xLabel && axisXIn) {
    tex(P, pane.x + pane.w - 11, clamp(oy - 12, pane.y + 12, pane.y + pane.h - 14), xLabel, { size: 12, color: M.axis, align: 'right', halo: M.bg });
  }
  if (yLabel) {
    const labelY = isTallYLabel ? pane.y + 18 : pane.y + 14;
    if (isTallYLabel) {
      const lw = texWidth(P, yLabel, 11.4) + 12;
      ctx.save();
      ctx.fillStyle = M.bg;
      ctx.globalAlpha = 0.88;
      if (ctx.roundRect) { ctx.beginPath(); ctx.roundRect(pane.x + 6, pane.y + 4, lw, 30, 6); ctx.fill(); }
      else ctx.fillRect(pane.x + 6, pane.y + 4, lw, 30);
      ctx.restore();
    }
    tex(P, pane.x + 12, labelY, yLabel, { size: isTallYLabel ? 11.4 : 12.2, color: yColor, align: 'left', halo: M.bg });
  }
}

function drawPaneSegs(ctx, pane, segs, color, { width = 2.6, alpha = 1, dash = null, glow = false, dark = false } = {}) {
  if (!segs.length || alpha <= 0.005) return;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (dash) ctx.setLineDash(dash);
  const trace = () => {
    ctx.beginPath();
    for (const seg of segs) {
      if (seg.length < 2) continue;
      ctx.moveTo(pane.toX(seg[0][0]), pane.toY(seg[0][1]));
      for (let i = 1; i < seg.length; i++) ctx.lineTo(pane.toX(seg[i][0]), pane.toY(seg[i][1]));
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

function drawPaneLine(ctx, pane, x0, y0, slope, color, { width = 2.2, alpha = 1, dash = null, glow = false, dark = false } = {}) {
  if (!Number.isFinite(slope)) return;
  const xa = pane.xmin - 1;
  const xb = pane.xmax + 1;
  drawPaneSegs(ctx, pane, [[[xa, y0 + slope * (xa - x0)], [xb, y0 + slope * (xb - x0)]]], color, { width, alpha, dash, glow, dark });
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

function isMobileSheet() {
  return typeof document !== 'undefined'
    && document.body.classList.contains('insp-open')
    && !document.body.classList.contains('lesson');
}

function mobileTopClear(cam, fallback = 70) {
  let y = fallback;
  if (typeof document !== 'undefined' && !isMobileSheet()) {
    for (const id of ['keyParams', 'inspector', 'pins', 'teachRow']) {
      const el = document.getElementById(id);
      if (!el || el.classList.contains('hidden')) continue;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) < 0.05) continue;
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0 && r.bottom < cam.h * 0.52) {
        y = Math.max(y, r.bottom + 8);
      }
    }
  }
  return y;
}

function drawTopBadge(P, M, textTex, borderCol, color = M.text) {
  const { ctx, cam } = P;
  const pad = cam.padFn?.() ?? { top: 70, left: 20, right: 20 };
  if (cam.w <= 680) {
    const maxW = cam.w - 20;
    const cx = cam.w * 0.5;
    const cy = (isMobileSheet() ? Math.max(60, pad.top) : mobileTopClear(cam, pad.top)) + 16;
    let size = 10.4;
    let tw = texWidth(P, textTex, size);
    if (tw > maxW - 22) {
      size = Math.max(8.2, size * (maxW - 22) / tw);
      tw = texWidth(P, textTex, size);
    }
    const w = clamp(tw + 22, 120, maxW);
    drawBadge(ctx, M, cx, cy, w, 28, borderCol, 0.99);
    tex(P, cx, cy + 0.5, textTex, { size, color, halo: null });
    return;
  }
  const freeW = cam.w - pad.left - pad.right;
  const cx = pad.left + freeW * 0.5;
  const cy = pad.top + 18;
  const size = freeW < 580 ? 10.6 : 11.8;
  const w = clamp(texWidth(P, textTex, size) + 28, 170, Math.max(180, freeW - 18));
  drawBadge(ctx, M, cx, cy, w, 30, borderCol, 0.99);
  tex(P, cx, cy + 0.5, textTex, { size, color, halo: null });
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

// Helper: riempie l'area con segno tra la curva fn(x) e y = 0 (o tra due funzioni) in coordinate mondo
function fillSignedRegionWorld(P, M, fn, x0, x1, { posCol = M.neg, negCol = M.pos, alpha = 0.30, steps = 160 } = {}) {
  if (Math.abs(x1 - x0) < 1e-6) return;
  const { ctx } = P;
  const lo = Math.min(x0, x1);
  const hi = Math.max(x0, x1);
  const N = Math.max(12, steps);
  const dx = (hi - lo) / N;

  const paintChunk = (pts, sign) => {
    if (pts.length < 2) return;
    ctx.save();
    ctx.fillStyle = sign >= 0 ? posCol : negCol;
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    const [sx0, sy0] = P.S(pts[0][0], 0);
    ctx.moveTo(sx0, sy0);
    for (const [px, py] of pts) {
      const [sx, sy] = P.S(px, py);
      ctx.lineTo(sx, sy);
    }
    const [sxe, sye] = P.S(pts[pts.length - 1][0], 0);
    ctx.lineTo(sxe, sye);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  };

  let chunk = [];
  let curSign = 0;
  let prevX = lo, prevY = fn(lo);
  if (!Number.isFinite(prevY)) prevY = 0;
  curSign = prevY >= 0 ? 1 : -1;
  chunk.push([prevX, prevY]);

  for (let i = 1; i <= N; i++) {
    const x = lo + i * dx;
    const raw = fn(x);
    if (!Number.isFinite(raw) || Math.abs(raw) > 50) {
      paintChunk(chunk, curSign);
      chunk = [];
      prevX = x;
      prevY = NaN;
      continue;
    }
    if (!Number.isFinite(prevY)) {
      curSign = raw >= 0 ? 1 : -1;
      chunk = [[x, raw]];
      prevX = x; prevY = raw;
      continue;
    }
    const sgn = raw >= 0 ? 1 : -1;
    if (sgn !== curSign && prevY !== raw) {
      const t = Math.abs(prevY) / (Math.abs(prevY) + Math.abs(raw));
      const xz = prevX + t * (x - prevX);
      chunk.push([xz, 0]);
      paintChunk(chunk, curSign);
      chunk = [[xz, 0], [x, raw]];
      curSign = sgn;
    } else {
      chunk.push([x, raw]);
    }
    prevX = x; prevY = raw;
  }
  paintChunk(chunk, curSign);
}

// Helper: riempie l'area con segno su un pannello sincronizzato (topPane di FTC)
function fillSignedRegionPane(ctx, pane, fn, x0, x1, { posCol, negCol, alpha = 0.30, steps = 140 } = {}) {
  if (Math.abs(x1 - x0) < 1e-6) return;
  const lo = Math.min(x0, x1);
  const hi = Math.max(x0, x1);
  const N = Math.max(12, steps);
  const dx = (hi - lo) / N;

  const paintChunk = (pts, sign) => {
    if (pts.length < 2) return;
    ctx.save();
    ctx.fillStyle = sign >= 0 ? posCol : negCol;
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.moveTo(pane.toX(pts[0][0]), pane.toY(0));
    for (const [px, py] of pts) ctx.lineTo(pane.toX(px), pane.toY(py));
    ctx.lineTo(pane.toX(pts[pts.length - 1][0]), pane.toY(0));
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  };

  let chunk = [];
  let prevX = lo, prevY = fn(lo);
  if (!Number.isFinite(prevY)) prevY = NaN;
  let curSign = Number.isFinite(prevY) && prevY >= 0 ? 1 : -1;
  if (Number.isFinite(prevY)) chunk.push([prevX, prevY]);

  for (let i = 1; i <= N; i++) {
    const x = lo + i * dx;
    const raw = fn(x);
    if (!Number.isFinite(raw) || Math.abs(raw) > 50) {
      paintChunk(chunk, curSign);
      chunk = [];
      prevX = x; prevY = NaN;
      continue;
    }
    if (!Number.isFinite(prevY)) {
      curSign = raw >= 0 ? 1 : -1;
      chunk = [[x, raw]];
      prevX = x; prevY = raw;
      continue;
    }
    const sgn = raw >= 0 ? 1 : -1;
    if (sgn !== curSign && prevY !== raw) {
      const t = Math.abs(prevY) / (Math.abs(prevY) + Math.abs(raw));
      const xz = prevX + t * (x - prevX);
      chunk.push([xz, 0]);
      paintChunk(chunk, curSign);
      chunk = [[xz, 0], [x, raw]];
      curSign = sgn;
    } else {
      chunk.push([x, raw]);
    }
    prevX = x; prevY = raw;
  }
  paintChunk(chunk, curSign);
}

// Helper: riempie la regione tra f(x) e g(x) cambiando colore dove f > g vs g > f
function fillBetweenCurvesWorld(P, M, fFn, gFn, x0, x1, { fgCol = M.neg, gfCol = M.pos, alpha = 0.30, steps = 180 } = {}) {
  if (!(x1 > x0 + 1e-6)) return;
  const { ctx } = P;
  const N = Math.max(16, steps);
  const dx = (x1 - x0) / N;

  const paintChunk = (ptsF, ptsG, fAbove) => {
    if (ptsF.length < 2) return;
    ctx.save();
    ctx.fillStyle = fAbove ? fgCol : gfCol;
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    const [s0, t0] = P.S(ptsF[0][0], ptsF[0][1]);
    ctx.moveTo(s0, t0);
    for (let i = 1; i < ptsF.length; i++) {
      const [si, ti] = P.S(ptsF[i][0], ptsF[i][1]);
      ctx.lineTo(si, ti);
    }
    for (let i = ptsG.length - 1; i >= 0; i--) {
      const [si, ti] = P.S(ptsG[i][0], ptsG[i][1]);
      ctx.lineTo(si, ti);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  };

  let ptsF = [], ptsG = [];
  let prevX = x0, prevF = fFn(x0), prevG = gFn(x0);
  let prevD = Number.isFinite(prevF) && Number.isFinite(prevG) ? prevF - prevG : NaN;
  let fAbove = Number.isFinite(prevD) ? prevD >= 0 : true;
  if (Number.isFinite(prevD)) {
    ptsF.push([prevX, prevF]);
    ptsG.push([prevX, prevG]);
  }

  for (let i = 1; i <= N; i++) {
    const x = x0 + i * dx;
    const yf = fFn(x), yg = gFn(x);
    const d = Number.isFinite(yf) && Number.isFinite(yg) && Math.abs(yf) < 50 && Math.abs(yg) < 50 ? yf - yg : NaN;
    if (!Number.isFinite(d)) {
      paintChunk(ptsF, ptsG, fAbove);
      ptsF = []; ptsG = [];
      prevX = x; prevF = yf; prevG = yg; prevD = NaN;
      continue;
    }
    if (!Number.isFinite(prevD)) {
      fAbove = d >= 0;
      ptsF = [[x, yf]]; ptsG = [[x, yg]];
      prevX = x; prevF = yf; prevG = yg; prevD = d;
      continue;
    }
    const above = d >= 0;
    if (above !== fAbove && prevD !== d) {
      const t = Math.abs(prevD) / (Math.abs(prevD) + Math.abs(d));
      const xc = prevX + t * (x - prevX);
      const yc = prevF + t * (yf - prevF);
      ptsF.push([xc, yc]);
      ptsG.push([xc, yc]);
      paintChunk(ptsF, ptsG, fAbove);
      ptsF = [[xc, yc], [x, yf]];
      ptsG = [[xc, yc], [x, yg]];
      fAbove = above;
    } else {
      ptsF.push([x, yf]);
      ptsG.push([x, yg]);
    }
    prevX = x; prevF = yf; prevG = yg; prevD = d;
  }
  paintChunk(ptsF, ptsG, fAbove);
}

/* ================= Hit testing e layout attivo ================= */

const LAYOUT = {
  top: null,
  bot: null,
  world: false,
};

const HIT = {
  a: null,
  b: null,
  x: null,
};

let hoverKind = null;
let dragKind = null;

function computeDualLayout(cam) {
  const pad = cam.padFn?.() ?? { top: 70, right: 20, bottom: 72, left: 20 };
  if (cam.w <= 680) {
    const sheetOpen = isMobileSheet();
    const x = 10;
    const w = cam.w - 20;
    const y0 = (sheetOpen ? Math.max(60, pad.top) : mobileTopClear(cam, pad.top)) + 36;
    const availH = Math.max(180, cam.h - y0 - pad.bottom - 6);
    const gap = sheetOpen ? 10 : 12;
    const topH = Math.round(availH * (sheetOpen ? 0.54 : 0.56));
    const botH = Math.max(78, availH - topH - gap);
    return { x, w, topY: y0, topH, botY: y0 + topH + gap, botH };
  }
  const marginX = 14;
  const x = pad.left + marginX;
  const w = Math.max(260, cam.w - pad.left - pad.right - marginX * 2);
  const badgeH = 42;
  const y0 = pad.top + badgeH;
  const availH = Math.max(260, cam.h - y0 - pad.bottom - 8);
  const topH = Math.round(availH * 0.56);
  const gap = Math.max(14, Math.round(availH * 0.045));
  const botH = Math.max(100, availH - topH - gap);
  return { x, w, topY: y0, topH, botY: y0 + topH + gap, botH };
}

/* ================= Scenario 1: Somme di Darboux & Riemann ================= */

function drawDarboux(P, M, st, p) {
  const { ctx, cam } = P;
  const bnd = cam.bounds();
  const cf = getCompiledF(p.exprF);
  const fn = cf.ok ? cf.fn : (() => NaN);
  const showGrid = isGrid2d() && p.grid !== false;
  const showExact = p.showExact !== false;
  const showProj = p.showProj !== false;

  LAYOUT.top = LAYOUT.bot = null;
  LAYOUT.world = true;
  HIT.x = null;

  if (showGrid) drawPlaneGrid(ctx, cam, M);
  drawPlaneAxes(P, M, { unit: '', xLabel: 'x', yLabel: 'y' });

  const a = clamp(p.a ?? 0, bnd.x0 + 0.1, bnd.x1 - 0.35);
  const bEnd = clamp(p.b ?? 3, a + 0.25, bnd.x1 - 0.1);
  const n = activeN(st, p);
  const method = p.method ?? 'darboux';

  // Area esatta di riferimento (sottile, dietro ai rettangoli)
  if (cf.ok && showExact) {
    fillSignedRegionWorld(P, M, fn, a, bEnd, {
      posCol: M.neg, negCol: M.pos, alpha: M.dark ? 0.14 : 0.12, steps: 160,
    });
  }

  const rs = cf.ok ? computeRiemann(fn, a, bEnd, n) : null;
  const exactI = cf.ok ? integrateExact(fn, a, bEnd, 220) : NaN;

  // Disegno rettangoli o trapezi
  if (rs && rs.bins.length) {
    const drawRect = (x0, x1, y, col, fillA, strokeCol, strokeA, lw = 1.15, dash = null) => {
      const [sx0, sy0] = P.S(x0, 0);
      const [sx1, sy1] = P.S(x1, y);
      const rx = Math.min(sx0, sx1);
      const rw = Math.max(1, Math.abs(sx1 - sx0));
      const ry = Math.min(sy0, sy1);
      const rh = Math.abs(sy1 - sy0);
      ctx.save();
      if (fillA > 0) {
        ctx.fillStyle = col;
        ctx.globalAlpha = fillA;
        ctx.fillRect(rx, ry, rw, rh);
      }
      if (strokeCol && strokeA > 0) {
        ctx.strokeStyle = strokeCol;
        ctx.globalAlpha = strokeA;
        ctx.lineWidth = lw;
        if (dash) ctx.setLineDash(dash);
        ctx.strokeRect(rx, ry, rw, rh);
      }
      ctx.restore();
    };

    const drawBand = (x0, x1, yLo, yHi, col, fillA, strokeA) => {
      const [sx0, syLo] = P.S(x0, yLo);
      const [sx1, syHi] = P.S(x1, yHi);
      const rx = Math.min(sx0, sx1);
      const rw = Math.max(1, Math.abs(sx1 - sx0));
      const ry = Math.min(syLo, syHi);
      const rh = Math.max(1, Math.abs(syHi - syLo));
      ctx.save();
      ctx.fillStyle = col;
      ctx.globalAlpha = fillA;
      ctx.fillRect(rx, ry, rw, rh);
      // Tratteggio diagonale leggero per identificare la «tenaglia» S(P) − s(P)
      if (rw >= 6 && rh >= 4) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(rx, ry, rw, rh);
        ctx.clip();
        ctx.strokeStyle = col;
        ctx.globalAlpha = strokeA * 0.65;
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let k = -rh; k < rw + rh; k += 7) {
          ctx.moveTo(rx + k, ry + rh);
          ctx.lineTo(rx + k + rh, ry);
        }
        ctx.stroke();
        ctx.restore();
      }
      ctx.strokeStyle = col;
      ctx.globalAlpha = strokeA;
      ctx.lineWidth = 1.1;
      ctx.setLineDash([4, 3]);
      ctx.strokeRect(rx, ry, rw, rh);
      ctx.restore();
    };

    const strokeA = n > 35 ? 0.35 : 0.78;
    const fillA = M.dark ? (n > 35 ? 0.36 : 0.30) : (n > 35 ? 0.32 : 0.25);

    for (const bin of rs.bins) {
      if (method === 'darboux') {
        if (bin.lo >= 0) {
          // Tutto sopra l'asse: inferiore s(P) pieno blu, scarto [lo, hi] in oro/giallo tratteggiato
          drawRect(bin.x0, bin.x1, bin.lo, M.neg, fillA + 0.04, M.neg, strokeA, 1.1);
          if (bin.hi - bin.lo > 1e-4) drawBand(bin.x0, bin.x1, bin.lo, bin.hi, M.vec.acc, M.dark ? 0.22 : 0.20, n > 35 ? 0.38 : 0.78);
        } else if (bin.hi <= 0) {
          // Tutto sotto l'asse: somma superiore (meno negativa, [hi, 0]) piena rossa, scarto [lo, hi] tratteggiato
          drawRect(bin.x0, bin.x1, bin.hi, M.pos, fillA + 0.04, M.pos, strokeA, 1.1);
          if (bin.hi - bin.lo > 1e-4) drawBand(bin.x0, bin.x1, bin.lo, bin.hi, M.vec.acc, M.dark ? 0.22 : 0.20, n > 35 ? 0.38 : 0.78);
        } else {
          // Attraversa l'asse x: intera tenaglia [lo, hi] evidenziata
          drawBand(bin.x0, bin.x1, bin.lo, bin.hi, M.vec.acc, M.dark ? 0.24 : 0.22, n > 35 ? 0.42 : 0.85);
        }
      } else if (method === 'trap') {
        const avg = 0.5 * (bin.yL + bin.yR);
        const col = avg >= 0 ? M.neg : M.pos;
        const [sx0, sy0] = P.S(bin.x0, 0);
        const [sx1, sy1] = P.S(bin.x1, 0);
        const [, pyL] = P.S(bin.x0, bin.yL);
        const [, pyR] = P.S(bin.x1, bin.yR);
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(sx0, sy0);
        ctx.lineTo(sx0, pyL);
        ctx.lineTo(sx1, pyR);
        ctx.lineTo(sx1, sy1);
        ctx.closePath();
        ctx.fillStyle = col;
        ctx.globalAlpha = fillA + 0.04;
        ctx.fill();
        ctx.strokeStyle = col;
        ctx.globalAlpha = strokeA;
        ctx.lineWidth = 1.15;
        ctx.stroke();
        ctx.restore();
      } else {
        const h = method === 'left' ? bin.yL : method === 'right' ? bin.yR : bin.yM;
        const xSample = method === 'left' ? bin.x0 : method === 'right' ? bin.x1 : bin.xm;
        const col = h >= 0 ? M.neg : M.pos;
        drawRect(bin.x0, bin.x1, h, col, fillA + 0.05, col, strokeA, 1.15);
        if (n <= 24) {
          const [px, py] = P.S(xSample, h);
          drawDotS(ctx, M, px, py, M.vec.acc, 3.3);
        }
      }
    }
  }

  // Guide verticali sugli estremi a, b
  if (showProj) {
    for (const ex of [a, bEnd]) {
      const [sx, sy0] = P.S(ex, 0);
      const ey = fn(ex);
      const [, sy1] = P.S(ex, Number.isFinite(ey) ? ey : 0);
      ctx.save();
      ctx.strokeStyle = M.vec.acc;
      ctx.globalAlpha = 0.65;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 4]);
      ctx.beginPath(); ctx.moveTo(sx, sy0); ctx.lineTo(sx, sy1); ctx.stroke();
      ctx.restore();
    }
  }

  // Curva f(x) luminosa sopra i rettangoli
  if (cf.ok) {
    const segs = sampleCurve(fn, bnd.x0, bnd.x1, bnd.y0, bnd.y1, { samples: 280 });
    drawWorldSegs(P, segs, M.neg, { width: 2.0, alpha: 0.36 });
    const inSegs = sampleCurve(fn, a, bEnd, bnd.y0, bnd.y1, { samples: 200 });
    drawWorldSegs(P, inSegs, M.vec.acc, { width: 3.1, alpha: 0.98, glow: true, dark: M.dark });
  }

  // Maniglie trascinabili a e b sull'asse x (≥ 44 px di bersaglio)
  const [haX, haY] = P.S(a, 0);
  const [hbX, hbY] = P.S(bEnd, 0);
  HIT.a = { x: haX, y: haY };
  HIT.b = { x: hbX, y: hbY };
  const aAct = hoverKind === 'a' || dragKind === 'a';
  const bAct = hoverKind === 'b' || dragKind === 'b';
  drawDotS(ctx, M, haX, haY, M.vec.acc, 5.8, { active: aAct, halo: true });
  drawDotS(ctx, M, hbX, hbY, M.vec.acc, 5.8, { active: bAct, halo: true });
  const padD = cam.padFn?.() ?? { top: 70, bottom: 72 };
  const pMinYD = cam.w <= 680 ? ((isMobileSheet() ? Math.max(60, padD.top) : mobileTopClear(cam, padD.top)) + 44) : 92;
  const pMaxYD = cam.w <= 680 ? (cam.h - padD.bottom - 16) : (cam.h - 26);
  const pyA = clamp(haY + 24, pMinYD, Math.max(pMinYD, pMaxYD));
  const pyB = clamp(hbY + 24, pMinYD, Math.max(pMinYD, pMaxYD));
  const pAx = cam.w <= 680 ? clamp(haX, 32, cam.w - 32) : haX;
  const pBx = cam.w <= 680 ? clamp(hbX, 32, cam.w - 32) : hbX;
  drawPill(P, M, pAx, pyA, `a=${tn(a, 1)}`, M.vec.acc, M.dark ? '#111' : '#fff', aAct);
  drawPill(P, M, pBx, Math.abs(pAx - pBx) < 64 ? clamp(pyB + 26, pMinYD, Math.max(pMinYD, pMaxYD)) : pyB, `b=${tn(bEnd, 1)}`, M.vec.acc, M.dark ? '#111' : '#fff', bAct);

  // Badge superiore live
  let badgeTex, badgeCol;
  if (!cf.ok) {
    badgeTex = `✗\\ \\text{Errore in } f(x)`;
    badgeCol = M.pos;
  } else if (method === 'darboux' && rs) {
    const gap = Math.abs(rs.upper - rs.lower);
    badgeCol = gap < 0.25 ? M.fy : M.vec.acc;
    badgeTex = cam.w <= 680
      ? `s=${tn(rs.lower, 2)} \\le I=${tn(exactI, 2)} \\le S=${tn(rs.upper, 2)}`
      : `s(P) = ${tn(rs.lower, 2)} \\le I = ${tn(exactI, 3)} \\le ${tn(rs.upper, 2)} = S(P)\\quad (S - s = ${tn(gap, 2)})`;
  } else if (rs) {
    const In = activeMethodSum(rs, method);
    const err = Math.abs(In - exactI);
    const sym = method === 'left' ? 'L_n' : method === 'right' ? 'R_n' : method === 'mid' ? 'M_n' : 'T_n';
    badgeCol = err < 0.08 ? M.fy : M.neg;
    badgeTex = cam.w <= 680
      ? `${sym}=${tn(In, 2)},\\ I=${tn(exactI, 2)},\\ |\\Delta|=${tn(err, 2)}`
      : `${sym} = ${tn(In, 3)},\\quad I = ${tn(exactI, 3)},\\quad |${sym} - I| = ${tn(err, 3)}`;
  } else {
    badgeTex = `\\text{Definisci } f(x)`;
    badgeCol = M.muted;
  }
  drawTopBadge(P, M, badgeTex, badgeCol, badgeCol);

  const pad = cam.padFn?.() ?? { right: 20, bottom: 72 };
  if (cf.ok) {
    tex(P, cam.w - pad.right - 16, cam.h - pad.bottom - 14, `n = ${n},\\quad f(x) = ${exprToTex(p.exprF)}`, { size: 11.8, color: M.text, align: 'right', halo: M.bg });
  }
}

/* ================= Scenario 2: Teorema Fondamentale del Calcolo (Doppio piano) ================= */

function drawFTC(P, M, st, p) {
  const { ctx, cam } = P;
  const cf = getCompiledF(p.exprF);
  const fn = cf.ok ? cf.fn : (() => NaN);
  const topB = getTopBounds(p, fn);
  const lay = computeDualLayout(cam);
  const showGrid = isGrid2d() && p.grid !== false;
  const showStrip = p.showStrip !== false;
  const showProj = p.showProj !== false;
  const showTan = p.showTan !== false;

  const a = clamp(p.a ?? 0, topB.xmin + 0.1, topB.xmax - 0.15);
  const xCur = clamp(activeXPos(st, p), topB.xmin + 0.08, topB.xmax - 0.08);
  const dxStep = clamp(p.dx ?? 0.25, 0.05, 0.7);

  const topPane = makePane(lay.x, lay.topY, lay.w, lay.topH, topB.xmin, topB.xmax, topB.ymin, topB.ymax);
  const tbl = cf.ok ? getFTCTable(p.exprF, fn, a, topB.xmin, topB.xmax) : { xs: [], As: [], ymin: -2, ymax: 2 };
  const botPane = makePane(lay.x, lay.botY, lay.w, lay.botH, topB.xmin, topB.xmax, tbl.ymin, tbl.ymax);

  LAYOUT.top = topPane;
  LAYOUT.bot = botPane;
  LAYOUT.world = false;

  const Acur = cf.ok ? integrateExact(fn, a, xCur, 180) : NaN;
  const fx = cf.ok ? fn(xCur) : NaN;
  const dir = xCur >= a ? 1 : -1;

  drawPaneFrame(ctx, M, topPane, showGrid);
  drawPaneFrame(ctx, M, botPane, showGrid);
  drawPaneAxes(P, M, topPane, { xLabel: 't', yLabel: 'f(t)', yColor: M.neg });
  drawPaneAxes(P, M, botPane, { xLabel: 'x', yLabel: (cam.w <= 680 || botPane.h < 120) ? 'A(x)' : 'A(x) = \\int_a^x f(t)\\,dt', yColor: M.fy });

  // Guide verticali sincronizzate a e x
  if (showProj) {
    const sxA = topPane.toX(a);
    const sxX = topPane.toX(xCur);
    ctx.save();
    ctx.strokeStyle = M.muted;
    ctx.globalAlpha = 0.45;
    ctx.lineWidth = 1.2;
    ctx.setLineDash([3, 5]);
    ctx.beginPath(); ctx.moveTo(sxA, topPane.y + 4); ctx.lineTo(sxA, botPane.y + botPane.h - 4); ctx.stroke();

    ctx.strokeStyle = M.vec.acc;
    ctx.globalAlpha = 0.58;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 4]);
    ctx.beginPath(); ctx.moveTo(sxX, topPane.y + 4); ctx.lineTo(sxX, botPane.y + botPane.h - 4); ctx.stroke();
    ctx.restore();
  }

  // === PIANO SUPERIORE: f(t), area da a a x, strisciolina dA ≈ f(x)·dx ===
  topPane.clip(ctx, () => {
    if (cf.ok) {
      // Area colorata da a a x (blu sopra l'asse, rosso sotto; se x < a è leggermente tratteggiata/più tenue per segno opposto)
      fillSignedRegionPane(ctx, topPane, fn, a, xCur, {
        posCol: M.neg, negCol: M.pos,
        alpha: M.dark ? (dir >= 0 ? 0.34 : 0.22) : (dir >= 0 ? 0.28 : 0.18),
        steps: 140,
      });

      // Strisciolina incrementale luminosa dA ≈ f(x) · dx (oro/giallo!)
      if (showStrip && Number.isFinite(fx)) {
        const xR = xCur + dxStep <= topB.xmax - 0.02 ? xCur + dxStep : xCur - dxStep;
        const px0 = topPane.toX(Math.min(xCur, xR));
        const px1 = topPane.toX(Math.max(xCur, xR));
        const py0 = topPane.toY(0);
        const py1 = topPane.toY(fx);
        ctx.save();
        ctx.fillStyle = M.vec.acc;
        ctx.globalAlpha = M.dark ? 0.48 : 0.42;
        ctx.fillRect(px0, Math.min(py0, py1), Math.max(2, px1 - px0), Math.abs(py1 - py0));
        ctx.strokeStyle = M.vec.acc;
        ctx.globalAlpha = 0.96;
        ctx.lineWidth = 1.8;
        ctx.strokeRect(px0, Math.min(py0, py1), Math.max(2, px1 - px0), Math.abs(py1 - py0));
        ctx.restore();
        if (Math.abs(py1 - py0) > 22 && Math.abs(px1 - px0) > 12) {
          tex(P, (px0 + px1) * 0.5, (py0 + py1) * 0.5, 'dA', { size: 10.6, color: M.dark ? '#111' : '#222', halo: null });
        }
        tex(P, (px0 + px1) * 0.5, clamp(py0 + (fx >= 0 ? 14 : -14), topPane.y + 14, topPane.y + topPane.h - 14),
          'dx', { size: 10.0, color: M.vec.acc, halo: M.bg });
      }

      // Curva f(t)
      const segs = sampleCurve(fn, topB.xmin, topB.xmax, topB.ymin, topB.ymax, { samples: 280 });
      drawPaneSegs(ctx, topPane, segs, M.neg, { width: 2.8, alpha: 0.96, glow: true, dark: M.dark });
    }

    // Punto (x, f(x)) sulla curva
    if (Number.isFinite(fx)) {
      const [px, py] = topPane.toS(xCur, fx);
      drawDotS(ctx, M, px, py, M.vec.acc, 6.2, { active: hoverKind === 'x' || dragKind === 'x', halo: true });
      tex(P, px + (px > topPane.x + topPane.w - 110 ? -12 : 12), clamp(py - 12, topPane.y + 14, topPane.y + topPane.h - 14),
        `f(${tn(xCur, 2)}) = ${tn(fx, 2)}`,
        { size: 10.8, color: M.vec.acc, align: px > topPane.x + topPane.w - 110 ? 'right' : 'left', halo: M.bg });
    }
  });

  // Pillole trascinabili a e x sull'asse t del piano superiore (sotto i numeri delle tacche)
  const axY = clamp(topPane.toY(0) + (cam.w <= 680 ? 31 : 26), topPane.y + 24, topPane.y + topPane.h - 14);
  const pxA = topPane.toX(a);
  const pxX = topPane.toX(xCur);
  HIT.a = { x: pxA, y: axY };
  HIT.x = { x: pxX, y: Number.isFinite(fx) ? topPane.toY(fx) : axY, axY };
  HIT.b = null;

  drawDotS(ctx, M, pxA, clamp(topPane.toY(0), topPane.y + 4, topPane.y + topPane.h - 4), M.field, 5.2, { active: hoverKind === 'a' || dragKind === 'a' });
  const pxAC = clamp(pxA, topPane.x + 22, topPane.x + topPane.w - 22);
  const pxXC = clamp(pxX, topPane.x + 22, topPane.x + topPane.w - 22);
  drawPill(P, M, pxAC, Math.abs(pxAC - pxXC) < 56 ? clamp(axY + 23, topPane.y + 24, topPane.y + topPane.h - 12) : axY,
    `a`, M.field, M.dark ? '#111' : '#fff', hoverKind === 'a' || dragKind === 'a');
  drawPill(P, M, pxXC, axY, `x`, M.vec.acc, M.dark ? '#111' : '#fff', hoverKind === 'x' || dragKind === 'x');

  // === PIANO INFERIORE: Funzione integrale A(x) e retta tangente di pendenza f(x) ===
  botPane.clip(ctx, () => {
    if (cf.ok && tbl.xs.length >= 2) {
      // Costruisce la polilinea completa attenuata e quella «dipinta» tra a e xCur luminosa
      const fullSegs = [];
      const litSegs = [];
      let curF = [], curL = [];
      const loX = Math.min(a, xCur), hiX = Math.max(a, xCur);
      for (let i = 0; i < tbl.xs.length; i++) {
        const tx = tbl.xs[i], ty = tbl.As[i];
        if (!Number.isFinite(ty)) {
          if (curF.length >= 2) fullSegs.push(curF);
          if (curL.length >= 2) litSegs.push(curL);
          curF = []; curL = [];
          continue;
        }
        curF.push([tx, ty]);
        if (tx >= loX && tx <= hiX) curL.push([tx, ty]);
        else if (curL.length >= 2) { litSegs.push(curL); curL = []; }
      }
      if (curF.length >= 2) fullSegs.push(curF);
      if (curL.length >= 2) litSegs.push(curL);
      drawPaneSegs(ctx, botPane, fullSegs, M.fy, { width: 2.0, alpha: 0.42, dash: [5, 4] });
      drawPaneSegs(ctx, botPane, litSegs, M.fy, { width: 3.1, alpha: 0.98, glow: true, dark: M.dark });
    }

    // Punto radice (a, 0) dove A(a) = 0
    drawDotS(ctx, M, botPane.toX(a), botPane.toY(0), M.field, 5.0, { halo: true });

    // Tangente ad A(x) con pendenza ESATTA f(x)! + triangolino dx, dA
    if (cf.ok && Number.isFinite(Acur) && Number.isFinite(fx)) {
      if (showTan) {
        drawPaneLine(ctx, botPane, xCur, Acur, fx, M.vec.acc, { width: 2.3, alpha: 0.94, glow: true, dark: M.dark });
        // Triangolo differenziale dx, dA = f(x) dx
        if (showStrip) {
          const x2 = xCur + (xCur + dxStep <= topB.xmax - 0.05 ? dxStep : -dxStep);
          const dX = x2 - xCur;
          const dA = fx * dX;
          const [p0x, p0y] = botPane.toS(xCur, Acur);
          const [p1x, p1y] = botPane.toS(x2, Acur);
          const [p2x, p2y] = botPane.toS(x2, Acur + dA);
          ctx.save();
          ctx.strokeStyle = M.vec.acc;
          ctx.lineWidth = 2.0;
          ctx.beginPath(); ctx.moveTo(p0x, p0y); ctx.lineTo(p1x, p1y); ctx.stroke();
          ctx.strokeStyle = M.fy;
          ctx.lineWidth = 2.0;
          ctx.beginPath(); ctx.moveTo(p1x, p1y); ctx.lineTo(p2x, p2y); ctx.stroke();
          ctx.restore();
        }
      }
      const [axS, ayS] = botPane.toS(xCur, Acur);
      drawDotS(ctx, M, axS, ayS, M.fy, 6.2, { active: hoverKind === 'x' || dragKind === 'x', halo: true });
      const aAlign = axS > botPane.x + botPane.w - 135 ? 'right' : 'left';
      const aLblX = axS + (aAlign === 'right' ? -12 : 12);
      const nearTopRight = ayS < botPane.y + 44 && (aAlign === 'left' ? aLblX + 95 > botPane.x + botPane.w - 105 : true);
      const aLblY = nearTopRight
        ? clamp(ayS + 20, botPane.y + 34, botPane.y + botPane.h - 14)
        : clamp(ayS - 12, botPane.y + 14, botPane.y + botPane.h - 14);
      tex(P, aLblX, aLblY,
        `A(${tn(xCur, 2)}) = ${tn(Acur, 2)}`,
        { size: 10.8, color: M.fy, align: aAlign, halo: M.bg });
    }
  });

  // Etichette negli angoli
  if (cf.ok) {
    tex(P, topPane.x + topPane.w - 14, topPane.y + 16, `f(t) = ${exprToTex(p.exprF)}`, { size: cam.w <= 680 ? 10.2 : 11.4, color: M.neg, align: 'right', halo: M.bg });
    tex(P, botPane.x + botPane.w - 14, botPane.y + 16, cam.w <= 680 ? `A'(x)=${tn(fx, 2)}` : `\\text{pendenza } A'(x) = f(x) = ${tn(fx, 2)}`, { size: cam.w <= 680 ? 10.0 : 10.8, color: M.vec.acc, align: 'right', halo: M.bg });
  }

  // Badge superiore
  let badgeTex, badgeCol;
  if (!cf.ok) {
    badgeTex = `✗\\ \\text{Errore in } f(x)`;
    badgeCol = M.pos;
  } else {
    badgeCol = M.fy;
    const dACalc = Number.isFinite(fx) ? fx * dxStep : NaN;
    badgeTex = cam.w <= 680
      ? `A(${tn(xCur, 1)})=${tn(Acur, 2)}\\ |\\ A'=${tn(fx, 2)}\\ (dA\\approx${tn(dACalc, 2)})`
      : `A(${tn(xCur, 2)}) = ${tn(Acur, 3)}\\quad|\\quad A'(${tn(xCur, 2)}) = f(${tn(xCur, 2)}) = ${tn(fx, 3)}\\quad (dA \\approx ${tn(dACalc, 3)})`;
  }
  drawTopBadge(P, M, badgeTex, badgeCol, badgeCol);
}

/* ================= Scenario 3: Teorema della media integrale ================= */

function drawMean(P, M, st, p) {
  const { ctx, cam } = P;
  const bnd = cam.bounds();
  const cf = getCompiledF(p.exprF);
  const fn = cf.ok ? cf.fn : (() => NaN);
  const showGrid = isGrid2d() && p.grid !== false;
  const showProj = p.showProj !== false;

  LAYOUT.top = LAYOUT.bot = null;
  LAYOUT.world = true;
  HIT.x = null;

  if (showGrid) drawPlaneGrid(ctx, cam, M);
  drawPlaneAxes(P, M, { unit: '', xLabel: 'x', yLabel: 'y' });

  const a = clamp(p.a ?? 0, bnd.x0 + 0.1, bnd.x1 - 0.35);
  const bEnd = clamp(p.b ?? 3, a + 0.25, bnd.x1 - 0.1);
  const level = activeLevel(st, p);

  const I = cf.ok ? integrateExact(fn, a, bEnd, 220) : NaN;
  const fBar = Number.isFinite(I) ? I / (bEnd - a) : NaN;
  const cs = cf.ok && Number.isFinite(fBar) ? findRoots(x => fn(x) - fBar, a, bEnd, { samples: 240, max: 6 }) : [];

  // Funzione che "livella" progressivamente l'area verso f̄ conservando ESATTAMENTE l'integrale!
  const morphed = x => {
    const y = fn(x);
    if (!Number.isFinite(y) || !Number.isFinite(fBar)) return y;
    return y * (1 - level) + fBar * level;
  };

  if (cf.ok && Number.isFinite(fBar)) {
    // 1. Area sotto la curva (o in livellamento animato)
    fillSignedRegionWorld(P, M, morphed, a, bEnd, {
      posCol: M.neg, negCol: M.pos, alpha: M.dark ? 0.28 : 0.24, steps: 160,
    });

    // 2. Evidenzia eccesso sopra f̄ (verde tenue) e difetto sotto f̄ (oro/rosso tenue)
    if (level < 0.05) {
      const N = 120;
      const dx = (bEnd - a) / N;
      for (let i = 0; i < N; i++) {
        const x0 = a + i * dx, x1 = x0 + dx;
        const ym = morphed(0.5 * (x0 + x1));
        if (!Number.isFinite(ym) || Math.abs(ym - fBar) < 0.01) continue;
        const [sx0, syBar] = P.S(x0, fBar);
        const [sx1, syM] = P.S(x1, ym);
        ctx.save();
        ctx.fillStyle = ym > fBar ? M.fy : M.field;
        ctx.globalAlpha = M.dark ? 0.14 : 0.12;
        ctx.fillRect(sx0, Math.min(syBar, syM), Math.max(1, sx1 - sx0 + 0.5), Math.abs(syM - syBar));
        ctx.restore();
      }
    }

    // 3. Bordo del rettangolo equivalente [a, b] × f̄
    const [rx0, ry0] = P.S(a, 0);
    const [rx1, ryBar] = P.S(bEnd, fBar);
    ctx.save();
    ctx.strokeStyle = M.vec.acc;
    ctx.lineWidth = 2.4;
    ctx.setLineDash([7, 5]);
    ctx.strokeRect(rx0, Math.min(ry0, ryBar), rx1 - rx0, Math.abs(ryBar - ry0));
    ctx.restore();

    // Etichetta f̄ sul lato sinistro o destro del rettangolo
    const fBarRight = cam.w <= 680 && rx1 + 10 > cam.w - 64;
    tex(P, fBarRight ? rx1 - 8 : rx1 + 10, ryBar, `\\bar{f} = ${tn(fBar, 2)}`, { size: cam.w <= 680 ? 10.4 : 11.4, color: M.vec.acc, align: fBarRight ? 'right' : 'left', halo: M.bg });
  }

  // Curva originale f(x)
  if (cf.ok) {
    const full = sampleCurve(fn, bnd.x0, bnd.x1, bnd.y0, bnd.y1, { samples: 260 });
    drawWorldSegs(P, full, M.neg, { width: 2.0, alpha: 0.35 });
    const inSeg = sampleCurve(fn, a, bEnd, bnd.y0, bnd.y1, { samples: 200 });
    drawWorldSegs(P, inSeg, M.neg, { width: 3.1, alpha: 0.96, glow: true, dark: M.dark });
  }

  // Punti c dove f(c) = f̄
  for (let i = 0; i < cs.length; i++) {
    const c = cs[i];
    const [cxS, cyS] = P.S(c, fBar);
    const [, cy0] = P.S(c, 0);
    if (showProj) {
      ctx.save();
      ctx.strokeStyle = M.fy;
      ctx.globalAlpha = 0.72;
      ctx.lineWidth = 1.6;
      ctx.setLineDash([4, 4]);
      ctx.beginPath(); ctx.moveTo(cxS, cy0); ctx.lineTo(cxS, cyS); ctx.stroke();
      ctx.restore();
    }
    drawDotS(ctx, M, cxS, cyS, M.fy, 6.4, { halo: true });
    drawDotS(ctx, M, cxS, cy0, M.fy, 4.6);
    const lab = cs.length > 1 ? `c_{${i + 1}}=${tn(c, 2)}` : `c=${tn(c, 2)}`;
    tex(P, cxS, cyS - 18, lab, { size: 11.2, color: M.fy, halo: M.bg });
  }

  // Maniglie trascinabili a e b
  const [haX, haY] = P.S(a, 0);
  const [hbX, hbY] = P.S(bEnd, 0);
  HIT.a = { x: haX, y: haY };
  HIT.b = { x: hbX, y: hbY };
  const aAct = hoverKind === 'a' || dragKind === 'a';
  const bAct = hoverKind === 'b' || dragKind === 'b';
  drawDotS(ctx, M, haX, haY, M.vec.acc, 5.8, { active: aAct, halo: true });
  drawDotS(ctx, M, hbX, hbY, M.vec.acc, 5.8, { active: bAct, halo: true });
  const padM = cam.padFn?.() ?? { top: 70, bottom: 72 };
  const pMinYM = cam.w <= 680 ? ((isMobileSheet() ? Math.max(60, padM.top) : mobileTopClear(cam, padM.top)) + 44) : 92;
  const pMaxYM = cam.w <= 680 ? (cam.h - padM.bottom - 16) : (cam.h - 26);
  drawPill(P, M, cam.w <= 680 ? clamp(haX, 32, cam.w - 32) : haX, clamp(haY + 24, pMinYM, Math.max(pMinYM, pMaxYM)), `a=${tn(a, 1)}`, M.vec.acc, M.dark ? '#111' : '#fff', aAct);
  drawPill(P, M, cam.w <= 680 ? clamp(hbX, 32, cam.w - 32) : hbX, clamp(hbY + 24, pMinYM, Math.max(pMinYM, pMaxYM)), `b=${tn(bEnd, 1)}`, M.vec.acc, M.dark ? '#111' : '#fff', bAct);

  // Badge superiore
  let badgeTex, badgeCol;
  if (!cf.ok) {
    badgeTex = `✗\\ \\text{Errore in } f(x)`;
    badgeCol = M.pos;
  } else {
    badgeCol = M.fy;
    const cList = cs.slice(0, 2).map(c => tn(c, 2)).join(',\\, ');
    badgeTex = cam.w <= 680
      ? `\\bar{f}=${tn(fBar, 2)}\\ |\\ f(${cList || 'c'})=\\bar{f}`
      : `\\bar{f} = \\frac{1}{b-a}\\int_a^b f = ${tn(fBar, 3)}\\quad|\\quad f(${cList || 'c'}) = \\bar{f}`;
  }
  drawTopBadge(P, M, badgeTex, badgeCol, badgeCol);

  const pad = cam.padFn?.() ?? { right: 20, bottom: 72 };
  tex(P, cam.w - pad.right - 16, cam.h - pad.bottom - 14,
    `\\text{Area} = (b - a)\\bar{f} = ${tn(I, 3)}`, { size: 11.8, color: M.vec.acc, align: 'right', halo: M.bg });
}

/* ================= Scenario 4: Area tra due curve ∫|f − g| dx ================= */

function drawArea2(P, M, st, p) {
  const { ctx, cam } = P;
  const bnd = cam.bounds();
  const cf = getCompiledF(p.exprF);
  const cg = getCompiledG(p.exprG);
  const fFn = cf.ok ? cf.fn : (() => NaN);
  const gFn = cg.ok ? cg.fn : (() => NaN);
  const showGrid = isGrid2d() && p.grid !== false;
  const showProj = p.showProj !== false;

  LAYOUT.top = LAYOUT.bot = null;
  LAYOUT.world = true;
  HIT.x = null;

  if (showGrid) drawPlaneGrid(ctx, cam, M);
  drawPlaneAxes(P, M, { unit: '', xLabel: 'x', yLabel: 'y' });

  const a = clamp(p.a ?? -1, bnd.x0 + 0.1, bnd.x1 - 0.35);
  const bEnd = clamp(p.b ?? 2, a + 0.25, bnd.x1 - 0.1);
  const scan = activeScanFrac(st, p);
  const xScan = a + (bEnd - a) * scan;

  const hits = cf.ok && cg.ok ? findIntersections(fFn, gFn, bnd.x0, bnd.x1, { samples: 260, max: 8 }) : [];
  const res = cf.ok && cg.ok ? integrateAbsDiff(fFn, gFn, a, bEnd) : { signed: NaN, area: NaN };

  // Regione colorata tra f(x) e g(x) fino a xScan
  if (cf.ok && cg.ok) {
    fillBetweenCurvesWorld(P, M, fFn, gFn, a, xScan, {
      fgCol: M.neg, gfCol: M.pos, alpha: M.dark ? 0.34 : 0.28, steps: 180,
    });
  }

  // Guide verticali sugli estremi
  if (showProj) {
    for (const ex of [a, bEnd]) {
      const [sx, syTop] = P.S(ex, bnd.y1);
      const [, syBot] = P.S(ex, bnd.y0);
      ctx.save();
      ctx.strokeStyle = M.vec.acc;
      ctx.globalAlpha = 0.42;
      ctx.lineWidth = 1.3;
      ctx.setLineDash([4, 5]);
      ctx.beginPath(); ctx.moveTo(sx, syTop); ctx.lineTo(sx, syBot); ctx.stroke();
      ctx.restore();
    }
  }

  // Fronte di scansione animato
  if (scan > 0.01 && scan < 0.99 && cf.ok && cg.ok) {
    const [sx, syF] = P.S(xScan, fFn(xScan));
    const [, syG] = P.S(xScan, gFn(xScan));
    ctx.save();
    ctx.strokeStyle = M.vec.acc;
    ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.moveTo(sx, syF); ctx.lineTo(sx, syG); ctx.stroke();
    ctx.restore();
  }

  // Curve f(x) (blu) e g(x) (rosso/oro)
  if (cf.ok) {
    const segF = sampleCurve(fFn, bnd.x0, bnd.x1, bnd.y0, bnd.y1, { samples: 260 });
    drawWorldSegs(P, segF, M.neg, { width: 2.9, alpha: 0.96, glow: true, dark: M.dark });
  }
  if (cg.ok) {
    const segG = sampleCurve(gFn, bnd.x0, bnd.x1, bnd.y0, bnd.y1, { samples: 260 });
    drawWorldSegs(P, segG, M.pos, { width: 2.9, alpha: 0.96, glow: true, dark: M.dark });
  }

  // Punti di intersezione f(x) = g(x) evidenziati in oro
  for (const pt of hits) {
    const [px, py] = P.S(pt.x, pt.y);
    drawDotS(ctx, M, px, py, M.vec.acc, 6.0, { halo: true });
    tex(P, px, py - 18, `(${tn(pt.x, 2)},\\, ${tn(pt.y, 2)})`, { size: 10.2, color: M.vec.acc, halo: M.bg });
  }

  // Maniglie trascinabili a e b
  const [haX, haY] = P.S(a, 0);
  const [hbX, hbY] = P.S(bEnd, 0);
  HIT.a = { x: haX, y: haY };
  HIT.b = { x: hbX, y: hbY };
  const aAct = hoverKind === 'a' || dragKind === 'a';
  const bAct = hoverKind === 'b' || dragKind === 'b';
  drawDotS(ctx, M, haX, haY, M.vec.acc, 5.8, { active: aAct, halo: true });
  drawDotS(ctx, M, hbX, hbY, M.vec.acc, 5.8, { active: bAct, halo: true });
  const padA2 = cam.padFn?.() ?? { top: 70, bottom: 72 };
  const pMinYA2 = cam.w <= 680 ? ((isMobileSheet() ? Math.max(60, padA2.top) : mobileTopClear(cam, padA2.top)) + 44) : 92;
  const pMaxYA2 = cam.w <= 680 ? (cam.h - padA2.bottom - 16) : (cam.h - 26);
  drawPill(P, M, cam.w <= 680 ? clamp(haX, 32, cam.w - 32) : haX, clamp(haY + 24, pMinYA2, Math.max(pMinYA2, pMaxYA2)), `a=${tn(a, 1)}`, M.vec.acc, M.dark ? '#111' : '#fff', aAct);
  drawPill(P, M, cam.w <= 680 ? clamp(hbX, 32, cam.w - 32) : hbX, clamp(hbY + 24, pMinYA2, Math.max(pMinYA2, pMaxYA2)), `b=${tn(bEnd, 1)}`, M.vec.acc, M.dark ? '#111' : '#fff', bAct);

  // Badge superiore
  let badgeTex, badgeCol;
  if (!cf.ok || !cg.ok) {
    badgeTex = `✗\\ \\text{Errore in } ${!cf.ok ? 'f(x)' : 'g(x)'}`;
    badgeCol = M.pos;
  } else {
    badgeCol = M.fy;
    badgeTex = cam.w <= 680
      ? `\\text{Area}=${tn(res.area, 2)}\\ |\\ \\int(f-g)=${tn(res.signed, 2)}`
      : `\\text{Area } = \\int_a^b |f - g|\\,dx = ${tn(res.area, 3)}\\quad|\\quad \\int_a^b (f - g)\\,dx = ${tn(res.signed, 3)}`;
  }
  drawTopBadge(P, M, badgeTex, badgeCol, badgeCol);

  const pad = cam.padFn?.() ?? { right: 20, bottom: 72 };
  tex(P, cam.w - pad.right - 16, cam.h - pad.bottom - 14,
    `\\text{blu: } f>g\\quad \\text{rosso: } g>f`, { size: 10.6, color: M.muted, align: 'right', halo: M.bg });
}

/* ================= Stili e pannello libero ================= */

let panelSync = null;
let lastPanelSig = '';

function ensurePanelStyle() {
  if (typeof document === 'undefined') return;
  if (document.getElementById('ig-panel-style')) return;
  const st = document.createElement('style');
  st.id = 'ig-panel-style';
  st.textContent = `
    .ig-expr-box { display: flex; flex-direction: column; gap: 6px; margin-bottom: 8px; }
    .ig-expr-box[hidden], .ig-btn-row[hidden] { display: none; }
    .ig-expr-row { display: flex; align-items: center; gap: 8px; }
    .ig-tag { font: 600 13px/1 KaTeX_Math, "Times New Roman", serif; font-style: italic; min-width: 38px; text-align: right; color: var(--c-vel); }
    .ig-tag.is-g { color: var(--c-weight); }
    .ig-inp-wrap { flex: 1; display: flex; align-items: center; border: 1px solid var(--panel-border); border-left: 3px solid var(--c-vel); border-radius: 9px; background: var(--c-bg); overflow: hidden; }
    .ig-inp-wrap.is-g { border-left-color: var(--c-weight); }
    .ig-inp-wrap.is-err { border-color: var(--danger); border-left-color: var(--danger); }
    .ig-inp { flex: 1; min-width: 0; border: 0; background: transparent; color: var(--c-text); padding: 9px 10px; font: 500 14px/1.2 ui-monospace, SFMono-Regular, Menlo, monospace; outline: none; -webkit-user-select: text; user-select: text; }
    .ig-clr { border: 0; background: transparent; color: var(--c-muted); width: 36px; height: 38px; cursor: pointer; font-size: 16px; display: grid; place-items: center; }
    .ig-clr:hover { color: var(--c-text); background: var(--ui-hover); }
    .ig-err { font-size: 12px; color: var(--danger); padding-left: 44px; line-height: 1.3; }
    .ig-chips { display: flex; flex-wrap: wrap; gap: 5px; margin: 2px 0 6px; }
    .ig-chip { border: 1px solid var(--panel-border); background: var(--ui-hover); color: var(--c-text); border-radius: 8px; padding: 6px 9px; font: 500 12.5px/1 var(--ui-font); min-height: 32px; cursor: pointer; transition: background 0.12s, border-color 0.12s; }
    .ig-chip:hover { border-color: var(--c-vel); }
    .ig-chip.on { background: var(--accent-soft); border-color: var(--c-vel); color: var(--c-text); }
    .ig-chip.is-g.on { border-color: var(--c-weight); }
    .ig-hint { font-size: 11.8px; color: var(--c-muted); margin: 0 0 8px; line-height: 1.35; }
    .ig-btn-row { margin-bottom: 8px; }
  `;
  document.head.appendChild(st);
}

/* ================= Hit testing ================= */

function hitTest(sx, sy, p) {
  if (!p) return null;
  if (p.scene === 'ftc') {
    if (HIT.a) {
      const d = Math.hypot(sx - HIT.a.x, sy - HIT.a.y);
      if (d <= 32) return 'a';
    }
    if (HIT.x) {
      const dC = Math.hypot(sx - HIT.x.x, sy - HIT.x.y);
      const dP = HIT.x.axY != null ? Math.hypot(sx - HIT.x.x, sy - HIT.x.axY) : Infinity;
      if (Math.min(dC, dP) <= 32) return 'x';
    }
    if ((LAYOUT.top && LAYOUT.top.contains(sx, sy)) || (LAYOUT.bot && LAYOUT.bot.contains(sx, sy))) return 'x';
    return null;
  }
  const da = HIT.a ? Math.hypot(sx - HIT.a.x, sy - (HIT.a.y + 12)) : Infinity;
  const db = HIT.b ? Math.hypot(sx - HIT.b.x, sy - (HIT.b.y + 12)) : Infinity;
  const da0 = HIT.a ? Math.hypot(sx - HIT.a.x, sy - HIT.a.y) : Infinity;
  const db0 = HIT.b ? Math.hypot(sx - HIT.b.x, sy - HIT.b.y) : Infinity;
  const mA = Math.min(da, da0), mB = Math.min(db, db0);
  if (mA <= 32 || mB <= 32) return mA <= mB ? 'a' : 'b';
  return null;
}

/* ================= Esperimento esportato ================= */

export default {
  id: 'integrals',
  title: 'Integrale di Riemann e TFC',
  subtitle: 'Somme di Darboux, Teorema Fondamentale del Calcolo, valor medio e area tra due curve',
  timeUnit: '',

  params: [
    { key: 'scene', type: 'select', label: 'Scenario', value: 'darboux', refit: true, options: [
      { value: 'darboux', label: 'Somme di Darboux & Riemann' },
      { value: 'ftc', label: "Teorema Fondamentale (A'(x) = f(x))" },
      { value: 'mean', label: 'Teorema della media integrale' },
      { value: 'area2', label: 'Area tra due curve' },
    ] },
    { key: 'exprF', type: 'text', label: 'f(x)', value: 'x^2/2', hidden: true, tune: true },
    { key: 'exprG', type: 'text', label: 'g(x)', value: 'x/2 + 1', hidden: true, tune: true },
    { key: 'method', showIf: p => p.scene === 'darboux', type: 'select', label: 'Metodo di somma', value: 'darboux', tune: true, options: [
      { value: 'darboux', label: 'Darboux: inferiori s(P) e superiori S(P)' },
      { value: 'left', label: 'Riemann a sinistra (Lₙ)' },
      { value: 'right', label: 'Riemann a destra (Rₙ)' },
      { value: 'mid', label: 'Punto medio (Mₙ)' },
      { value: 'trap', label: 'Trapezi (Tₙ)' },
    ] },
    { key: 'n', showIf: p => p.scene === 'darboux', label: 'Suddivisioni n', short: 'n', unit: '', min: 2, max: 60, step: 1, value: 8, quick: true, tune: true },
    { key: 'a', label: 'Estremo sinistro a', short: 'a', unit: '', min: -4.0, max: 5.5, step: 0.05, value: 0.0, quick: true, tune: true },
    { key: 'b', showIf: p => p.scene !== 'ftc', label: 'Estremo destro b', short: 'b', unit: '', min: -3.5, max: 6.8, step: 0.05, value: 3.0, quick: true, tune: true },
    { key: 'xPos', showIf: p => p.scene === 'ftc', label: 'Estremo variabile x', short: 'x', unit: '', min: -3.5, max: 6.8, step: 0.02, value: 2.2, quick: true, tune: true },
    { key: 'dx', showIf: p => p.scene === 'ftc', label: 'Larghezza striscia dx', short: 'dx', unit: '', min: 0.05, max: 0.7, step: 0.01, value: 0.25, tune: true },
    { key: 'showExact', type: 'toggle', value: true, hidden: true, live: true },
    { key: 'showStrip', type: 'toggle', value: true, hidden: true, live: true },
    { key: 'showTan', type: 'toggle', value: true, hidden: true, live: true },
    { key: 'showProj', type: 'toggle', value: true, hidden: true, live: true },
    { key: 'grid', type: 'toggle', value: true, hidden: true, live: true },
  ],

  toggles() {
    const p = () => curParams ?? {};
    return [
      { key: 'showExact', label: 'Area esatta di sfondo', short: 'Area esatta', icon: 'balance',
        showIf: q => q.scene === 'darboux', get: () => p().showExact !== false, set: v => { if (curParams) curParams.showExact = v; } },
      { key: 'showStrip', label: 'Striscia incrementale dA = f(x)dx', short: 'Striscia dA', icon: 'comp',
        showIf: q => q.scene === 'ftc', get: () => p().showStrip !== false, set: v => { if (curParams) curParams.showStrip = v; } },
      { key: 'showTan', label: "Retta tangente ad A(x) (pendenza f(x))", short: 'Tangente A′', icon: 'vel',
        showIf: q => q.scene === 'ftc', get: () => p().showTan !== false, set: v => { if (curParams) curParams.showTan = v; } },
      { key: 'showProj', label: 'Guide verticali e proiezioni', short: 'Guide', icon: 'axesProj',
        get: () => p().showProj !== false, set: v => { if (curParams) curParams.showProj = v; } },
      { key: 'grid', label: 'Griglia cartesiana', short: 'Griglia', icon: 'grid2d',
        get: () => isGrid2d() && p().grid !== false, set: v => { setGrid2d(v); if (curParams) curParams.grid = v; } },
    ];
  },

  presets: [
    { label: 'Darboux: s(P) ≤ I ≤ S(P) su x²/2', values: { scene: 'darboux', exprF: 'x^2/2', method: 'darboux', a: 0, b: 3, n: 8 } },
    { label: 'Riemann punto medio su sin(x)', values: { scene: 'darboux', exprF: 'sin(x)', method: 'mid', a: 0, b: 6.28, n: 12 } },
    { label: 'TFC: area di sin(x) → −cos(x)', values: { scene: 'ftc', exprF: 'sin(x)', a: 1.57, b: 6.28, xPos: 3.14, dx: 0.28 } },
    { label: 'TFC: area con segno di x³/4 − x', values: { scene: 'ftc', exprF: 'x^3/4 - x', a: -2.0, b: 2.8, xPos: 1.2, dx: 0.22 } },
    { label: 'Teorema della media su x²/2', values: { scene: 'mean', exprF: 'x^2/2', a: 0, b: 3 } },
    { label: 'Area tra parabola e retta', values: { scene: 'area2', exprF: 'x^2/2', exprG: 'x/2 + 1', a: -1.0, b: 2.0 } },
  ],

  buildPanel(body, api) {
    ensurePanelStyle();
    const getP = () => curParams ?? { scene: 'darboux', exprF: 'x^2/2', exprG: 'x/2 + 1', method: 'darboux', n: 8, a: 0, b: 3, xPos: 2.2, dx: 0.25 };
    const defs = Object.fromEntries(this.params.map(d => [d.key, d]));

    const setField = (k, v, refit = false) => {
      const p = getP();
      p[k] = v;
      if (k === 'n' && curState) curState.nAnimActive = false;
      if (k === 'xPos' && curState) curState.xAnimActive = false;
      if (k === 'a' || k === 'b') {
        if (curState) { curState.meanAnimActive = false; curState.areaAnimActive = false; }
      }
      if (refit) api.fit();
      api.refresh();
      syncVis();
    };

    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.className = 'btn reset-params ig-btn-row';
    resetBtn.textContent = 'Ripristina valori dello scenario';
    resetBtn.onclick = () => {
      const p = getP();
      if (p.scene === 'darboux') Object.assign(p, { exprF: 'x^2/2', method: 'darboux', a: 0, b: 3, n: 8 });
      else if (p.scene === 'ftc') Object.assign(p, { exprF: 'sin(x)', a: 1.57, b: 6.28, xPos: 3.14, dx: 0.25 });
      else if (p.scene === 'mean') Object.assign(p, { exprF: 'x^2/2', a: 0, b: 3 });
      else Object.assign(p, { exprF: 'x^2/2', exprG: 'x/2 + 1', a: -1.0, b: 2.0 });
      if (curState) {
        curState.t = 0;
        curState.nAnimActive = true;
        curState.xAnimActive = true;
        curState.meanAnimActive = true;
        curState.areaAnimActive = true;
      }
      api.fit();
      api.refresh();
      syncVis();
    };
    body.appendChild(resetBtn);

    body.appendChild(api.control(defs.scene, () => getP().scene, v => setField('scene', v, true)));

    // Campo libero f(x) = ...
    const makeExprBlock = (key, label, isG, placeholder, quickList) => {
      const box = document.createElement('div');
      box.className = 'ig-expr-box';
      const row = document.createElement('div');
      row.className = 'ig-expr-row';
      const tag = document.createElement('span');
      tag.className = 'ig-tag' + (isG ? ' is-g' : '');
      tag.textContent = label;
      const wrap = document.createElement('div');
      wrap.className = 'ig-inp-wrap' + (isG ? ' is-g' : '');
      const inp = document.createElement('input');
      inp.type = 'text';
      inp.className = 'ig-inp';
      inp.autocomplete = 'off';
      inp.spellcheck = false;
      inp.setAttribute('autocapitalize', 'off');
      inp.placeholder = placeholder;
      inp.setAttribute('aria-label', `Funzione ${label}`);
      const clr = document.createElement('button');
      clr.type = 'button';
      clr.className = 'ig-clr';
      clr.title = 'Svuota espressione';
      clr.textContent = '×';
      const errEl = document.createElement('div');
      errEl.className = 'ig-err';
      errEl.hidden = true;
      wrap.append(inp, clr);
      row.append(tag, wrap);
      box.append(row, errEl);

      const chips = document.createElement('div');
      chips.className = 'ig-chips';
      const chipBtns = [];
      for (const [val, lab] of quickList) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'ig-chip' + (isG ? ' is-g' : '');
        b.textContent = lab;
        b.onclick = () => {
          inp.value = val;
          setField(key, val, true);
        };
        chipBtns.push([val, b]);
        chips.appendChild(b);
      }
      box.appendChild(chips);

      inp.addEventListener('input', () => setField(key, inp.value));
      clr.onclick = () => {
        inp.value = '';
        setField(key, '');
        inp.focus();
      };
      return { box, wrap, inp, errEl, chipBtns };
    };

    const fBlock = makeExprBlock('exprF', 'f(x)=', false, 'es. x^2/2', QUICK_FNS);
    const gBlock = makeExprBlock('exprG', 'g(x)=', true, 'es. x/2 + 1', QUICK_GS);
    const hint = document.createElement('p');
    hint.className = 'ig-hint';
    hint.textContent = 'Scrivi qualsiasi f(x) (sin, cos, exp, e^x, ln, sqrt, abs, |x|). Calcolo offline senza eval.';
    body.append(fBlock.box, gBlock.box, hint);

    // Bottone comodo per agganciare [a, b] alle intersezioni di f e g
    const snapBtn = document.createElement('button');
    snapBtn.type = 'button';
    snapBtn.className = 'btn ig-btn-row';
    snapBtn.textContent = 'Aggancia [a, b] alle intersezioni';
    snapBtn.onclick = () => {
      const p = getP();
      const cf = getCompiledF(p.exprF);
      const cg = getCompiledG(p.exprG);
      if (!cf.ok || !cg.ok) return;
      const hits = findIntersections(cf.fn, cg.fn, -6, 6, { samples: 300, max: 10 });
      if (hits.length >= 2) {
        p.a = Math.round(hits[0].x * 20) / 20;
        p.b = Math.round(hits[hits.length - 1].x * 20) / 20;
        api.refresh();
        syncVis();
      }
    };
    body.appendChild(snapBtn);

    const methodEl = api.control(defs.method, () => getP().method ?? 'darboux', v => setField('method', v));
    const nEl = api.control(defs.n, () => getP().n ?? 8, v => setField('n', v));
    const aEl = api.control(defs.a, () => getP().a ?? 0, v => setField('a', v));
    const bEl = api.control(defs.b, () => getP().b ?? 3, v => setField('b', v));
    const xEl = api.control(defs.xPos, () => getP().xPos ?? 2.2, v => setField('xPos', v));
    const dxEl = api.control(defs.dx, () => getP().dx ?? 0.25, v => setField('dx', v));
    body.append(methodEl, nEl, aEl, bEl, xEl, dxEl);

    const syncVis = () => {
      const p = getP();
      const sc = p.scene;
      if (document.activeElement !== fBlock.inp && fBlock.inp.value !== (p.exprF ?? '')) fBlock.inp.value = p.exprF ?? '';
      if (document.activeElement !== gBlock.inp && gBlock.inp.value !== (p.exprG ?? '')) gBlock.inp.value = p.exprG ?? '';

      const cf = getCompiledF(p.exprF);
      fBlock.wrap.classList.toggle('is-err', !cf.ok);
      fBlock.errEl.hidden = cf.ok;
      fBlock.errEl.textContent = cf.ok ? '' : (cf.error ?? 'Espressione non valida');
      const ekF = exprKey(p.exprF);
      for (const [val, b] of fBlock.chipBtns) b.classList.toggle('on', exprKey(val) === ekF);

      const cg = getCompiledG(p.exprG);
      gBlock.wrap.classList.toggle('is-err', !cg.ok);
      gBlock.errEl.hidden = cg.ok;
      gBlock.errEl.textContent = cg.ok ? '' : (cg.error ?? 'Espressione non valida');
      const ekG = exprKey(p.exprG);
      for (const [val, b] of gBlock.chipBtns) b.classList.toggle('on', exprKey(val) === ekG);

      gBlock.box.hidden = sc !== 'area2';
      snapBtn.hidden = sc !== 'area2';
      methodEl.hidden = sc !== 'darboux';
      nEl.hidden = sc !== 'darboux';
      bEl.hidden = sc === 'ftc';
      xEl.hidden = sc !== 'ftc';
      dxEl.hidden = sc !== 'ftc';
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
      nAnimActive: true,
      xAnimActive: true,
      meanAnimActive: true,
      areaAnimActive: true,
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
    if (old && old.n !== p.n) st.nAnimActive = false;
    if (old && old.xPos !== p.xPos) st.xAnimActive = false;
    if (old && (old.a !== p.a || old.b !== p.b)) {
      st.meanAnimActive = false;
      st.areaAnimActive = false;
    }
    if (panelSync) panelSync();
  },

  done(st, p) {
    if (p.scene === 'darboux') return st.t >= 5.2;
    if (p.scene === 'ftc') return st.t >= 5.6;
    return st.t >= 3.6;
  },

  sample(st, p) {
    const cf = getCompiledF(p.exprF);
    const fn = cf.ok ? cf.fn : (() => NaN);
    if (p.scene === 'darboux') {
      const a = p.a ?? 0, b = Math.max(a + 0.1, p.b ?? 3);
      const rs = computeRiemann(fn, a, b, activeN(st, p));
      const I = integrateExact(fn, a, b, 160);
      return {
        t: st.t,
        v1: Number.isFinite(rs.lower) ? rs.lower : 0,
        v2: Number.isFinite(rs.upper) ? rs.upper : 0,
        v3: Number.isFinite(I) ? I : 0,
      };
    }
    if (p.scene === 'ftc') {
      const a = p.a ?? 0;
      const x = activeXPos(st, p);
      const A = integrateExact(fn, a, x, 140);
      const f = fn(x);
      return { t: st.t, v1: Number.isFinite(A) ? A : 0, v2: Number.isFinite(f) ? f : 0 };
    }
    if (p.scene === 'area2') {
      const cg = getCompiledG(p.exprG);
      const a = p.a ?? -1, b = Math.max(a + 0.1, p.b ?? 2);
      const r = cf.ok && cg.ok ? integrateAbsDiff(fn, cg.fn, a, b) : { area: 0, signed: 0 };
      return { t: st.t, v1: r.area, v2: r.signed };
    }
    const a = p.a ?? 0, b = Math.max(a + 0.1, p.b ?? 3);
    const I = integrateExact(fn, a, b, 160);
    return { t: st.t, v1: Number.isFinite(I) ? I / (b - a) : 0, v2: Number.isFinite(I) ? I : 0 };
  },

  graphs(st, p) {
    if (p.scene === 'darboux') {
      return [
        { title: 'Convergenza di s(P) e S(P) verso I', series: [
          { key: 'v1', label: 's(P)', color: 'vel' },
          { key: 'v2', label: 'S(P)', color: 'acc' },
          { key: 'v3', label: 'I esatto', color: 'normal' },
        ] },
      ];
    }
    if (p.scene === 'ftc') {
      return [
        { title: "Funzione integrale A(x) e derivata A'(x) = f(x)", series: [
          { key: 'v1', label: 'A(x)', color: 'normal' },
          { key: 'v2', label: 'f(x)', color: 'vel' },
        ] },
      ];
    }
    if (p.scene === 'area2') {
      return [
        { title: 'Area geometrica vs integrale con segno', series: [
          { key: 'v1', label: '∫|f−g|', color: 'normal' },
          { key: 'v2', label: '∫(f−g)', color: 'weight' },
        ] },
      ];
    }
    return [
      { title: 'Valore medio f̄ e integrale I', series: [
        { key: 'v1', label: 'f̄', color: 'acc' },
        { key: 'v2', label: 'I', color: 'vel' },
      ] },
    ];
  },

  pointerHover({ sx, sy }) {
    hoverKind = hitTest(sx, sy, curParams);
  },

  cursorAt({ sx, sy }) {
    const h = hitTest(sx, sy, curParams);
    return h ? 'ew-resize' : null;
  },

  pointerDown({ sx, sy, api }) {
    const p = curParams;
    const h = hitTest(sx, sy, p);
    if (!h || !p) return null;
    dragKind = h;

    if (p.scene === 'ftc' && (LAYOUT.top || LAYOUT.bot)) {
      const pane = LAYOUT.top ?? LAYOUT.bot;
      if (h === 'x') {
        if (curState) curState.xAnimActive = false;
        const setX = px => {
          const val = clamp(pane.fromX(px), pane.xmin + 0.08, pane.xmax - 0.08);
          p.xPos = Math.round(val * 50) / 50;
          api.refresh();
        };
        setX(sx);
        return { move({ sx: nx }) { setX(nx); }, up() { dragKind = null; } };
      }
      if (h === 'a') {
        const setA = px => {
          const val = clamp(pane.fromX(px), pane.xmin + 0.1, pane.xmax - 0.15);
          p.a = Math.round(val * 20) / 20;
          api.refresh();
        };
        setA(sx);
        return { move({ sx: nx }) { setA(nx); }, up() { dragKind = null; } };
      }
    }

    if (h === 'a' || h === 'b') {
      if (curState) { curState.meanAnimActive = false; curState.areaAnimActive = false; }
      return {
        move({ wx }) {
          const minGap = 0.25;
          if (h === 'a') p.a = Math.round(clamp(wx, -4.0, (p.b ?? 3) - minGap) * 20) / 20;
          else p.b = Math.round(clamp(wx, (p.a ?? 0) + minGap, 6.8) * 20) / 20;
          api.refresh();
        },
        up() { dragKind = null; },
      };
    }

    return null;
  },

  mount() {
    stage.reset();
    hoverKind = null;
    dragKind = null;
  },

  draw(P, st, p, ui = {}) {
    curState = st;
    curParams = p;
    const sig = `${p.scene}|${p.exprF}|${p.exprG}|${p.method}|${p.n}|${p.a}|${p.b}|${p.xPos}|${p.dx}`;
    if (panelSync && sig !== lastPanelSig) {
      lastPanelSig = sig;
      panelSync();
    }
    stage.begin(P, ui);
    const M = P.M ?? palette(P.c);
    void reducedMotion;

    if (p.scene === 'ftc') drawFTC(P, M, st, p);
    else if (p.scene === 'mean') drawMean(P, M, st, p);
    else if (p.scene === 'area2') drawArea2(P, M, st, p);
    else drawDarboux(P, M, st, p);
  },

  formulas(st, p) {
    const cf = getCompiledF(p.exprF);
    const fTex = cf.ok ? `f(x) = ${exprToTex(p.exprF)}` : '\\text{Espressione non valida}';
    const fn = cf.ok ? cf.fn : (() => NaN);

    if (p.scene === 'ftc') {
      const a = p.a ?? 0;
      const x = activeXPos(st, p);
      const dx = p.dx ?? 0.25;
      const A = cf.ok ? integrateExact(fn, a, x, 180) : NaN;
      const fx = cf.ok ? fn(x) : NaN;
      return [
        { h: 'Teorema Fondamentale del Calcolo' },
        { key: true, tex: fTex },
        { key: true, tex: `A(${tn(x, 2)}) = \\int_{${tn(a, 2)}}^{${tn(x, 2)}} f(t)\\,dt = ${Ccol('normal', Number.isFinite(A) ? tn(A, 3) : '—')}` },
        { key: true, tex: `A'(${tn(x, 2)}) = f(${tn(x, 2)}) = ${Ccol('acc', Number.isFinite(fx) ? tn(fx, 3) : '—')}` },
        { tex: `dA \\approx f(x)\\,dx = ${Number.isFinite(fx) ? tn(fx * dx, 3) : '—'}\\quad (dx = ${tn(dx, 2)})` },
      ];
    }

    if (p.scene === 'mean') {
      const a = p.a ?? 0, b = Math.max(a + 0.1, p.b ?? 3);
      const I = cf.ok ? integrateExact(fn, a, b, 200) : NaN;
      const fBar = Number.isFinite(I) ? I / (b - a) : NaN;
      const cs = cf.ok && Number.isFinite(fBar) ? findRoots(x => fn(x) - fBar, a, b, { samples: 240, max: 4 }) : [];
      return [
        { h: 'Teorema della media integrale' },
        { key: true, tex: fTex },
        { key: true, tex: `\\bar{f} = \\frac{1}{b - a}\\int_{a}^{b} f(x)\\,dx = ${Ccol('acc', Number.isFinite(fBar) ? tn(fBar, 3) : '—')}` },
        { tex: `\\int_{${tn(a, 2)}}^{${tn(b, 2)}} f(x)\\,dx = ${Ccol('vel', Number.isFinite(I) ? tn(I, 3) : '—')}` },
        { tex: `\\text{Punto/i } c :\\ ${Ccol('normal', cs.map(c => tn(c, 3)).join(',\\; ') || '—')}` },
      ];
    }

    if (p.scene === 'area2') {
      const cg = getCompiledG(p.exprG);
      const gTex = cg.ok ? `g(x) = ${exprToTex(p.exprG)}` : '\\text{Espressione non valida}';
      const a = p.a ?? -1, b = Math.max(a + 0.1, p.b ?? 2);
      const res = cf.ok && cg.ok ? integrateAbsDiff(fn, cg.fn, a, b) : { signed: NaN, area: NaN };
      return [
        { h: 'Area compresa tra due curve' },
        { key: true, tex: `${fTex},\\quad ${gTex}` },
        { key: true, tex: `\\text{Area} = \\int_{${tn(a, 2)}}^{${tn(b, 2)}} |f(x) - g(x)|\\,dx = ${Ccol('normal', Number.isFinite(res.area) ? tn(res.area, 3) : '—')}` },
        { tex: `\\int_{${tn(a, 2)}}^{${tn(b, 2)}} (f(x) - g(x))\\,dx = ${Ccol('weight', Number.isFinite(res.signed) ? tn(res.signed, 3) : '—')}` },
        { tex: `[a,\\, b] = [${tn(a, 2)},\\, ${tn(b, 2)}]` },
      ];
    }

    // darboux
    const a = p.a ?? 0, b = Math.max(a + 0.1, p.b ?? 3);
    const n = activeN(st, p);
    const method = p.method ?? 'darboux';
    const rs = cf.ok ? computeRiemann(fn, a, b, n) : null;
    const I = cf.ok ? integrateExact(fn, a, b, 220) : NaN;
    const In = rs ? activeMethodSum(rs, method) : NaN;
    const sym = method === 'left' ? 'L_n' : method === 'right' ? 'R_n' : method === 'mid' ? 'M_n' : method === 'trap' ? 'T_n' : 's(P)';
    return [
      { h: 'Somme di Darboux & Riemann' },
      { key: true, tex: fTex },
      { key: true, tex: `I = \\int_{${tn(a, 2)}}^{${tn(b, 2)}} f(x)\\,dx = ${Ccol('normal', Number.isFinite(I) ? tn(I, 4) : '—')}` },
      ...(rs && method === 'darboux'
        ? [
          { tex: `${Ccol('vel', `s(P) = ${tn(rs.lower, 3)}`)} \\le I \\le ${Ccol('acc', `${tn(rs.upper, 3)} = S(P)`)}` },
          { tex: `S(P) - s(P) = ${Ccol('acc', tn(rs.upper - rs.lower, 3))},\\quad n = ${n}` },
        ]
        : [
          { tex: `${sym} = ${Ccol('vel', Number.isFinite(In) ? tn(In, 4) : '—')},\\quad |${sym} - I| = ${Ccol('acc', Number.isFinite(In) && Number.isFinite(I) ? tn(Math.abs(In - I), 4) : '—')}` },
          { tex: `n = ${n},\\quad \\Delta x = \\frac{b - a}{n} = ${tn((b - a) / n, 3)}` },
        ]),
    ];
  },

  derivation() {
    const aC = CT('normal', 'A(x)');
    const fC = CT('vel', 'f(x)');
    const hC = CT('acc', 'h');
    const barC = CT('acc', '\\bar{f}');
    const res1 = `${aC}' = ${fC}`;
    const res2 = `\\exists\\, c \\in [a, b] : f(c) = \\frac{1}{b - a} \\int_{a}^{b} f(x)\\,dx`;
    const res3 = `\\int_{a}^{b} f(x)\\,dx = F(b) - F(a)`;
    return [
      {
        id: 'ftc_proof',
        title: "Dimostrazione del TFC: A'(x) = f(x)",
        result: res1,
        steps: [
          { tex: `${aC} = \\int_{a}^{x} f(t)\\,dt`, note: 'Definiamo la funzione integrale come area con segno da a a x' },
          { tex: `A(x + ${hC}) - ${aC} = \\int_{x}^{x + ${hC}} f(t)\\,dt`, note: 'La variazione d’area è la sola strisciolina compresa tra x e x + h' },
          { tex: `m_h \\cdot ${hC} \\le \\int_{x}^{x + ${hC}} f(t)\\,dt \\le M_h \\cdot ${hC}`, note: 'Inquadriamo la striscia tra il minimo m_h e il massimo M_h di f su [x, x+h]' },
          { tex: `m_h \\le \\frac{A(x + ${hC}) - ${aC}}{${hC}} \\le M_h`, note: 'Dividiamo per h (per h < 0 le disuguaglianze si invertono in modo analogo)' },
          { tex: `\\lim_{${hC} \\to 0} m_h = \\lim_{${hC} \\to 0} M_h = ${fC}`, note: 'Per continuità di f in x, sia il minimo sia il massimo convergono a f(x)' },
          { box: res1, note: 'Per il teorema dei carabinieri, la derivata dell’area è proprio l’altezza f(x)!' },
        ],
      },
      {
        id: 'mean_value',
        title: 'Teorema della media integrale',
        result: res2,
        steps: [
          { tex: `m \\le f(x) \\le M \\quad \\forall\\, x \\in [a, b]`, note: 'Per Weierstrass, f continua su [a, b] ammette minimo m e massimo M' },
          { tex: `m(b - a) \\le \\int_{a}^{b} f(x)\\,dx \\le M(b - a)`, note: 'Per monotonia dell’integrale confrontiamo con i due rettangoli estremi' },
          { tex: `m \\le \\frac{1}{b - a} \\int_{a}^{b} f(x)\\,dx \\le M`, note: 'Dividiamo per la lunghezza (b − a) > 0: il valore medio è tra m e M' },
          { tex: `${barC} = \\frac{1}{b - a} \\int_{a}^{b} f(x)\\,dx`, note: 'Applichiamo il teorema dei valori intermedi (Bolzano–Darboux) a f' },
          { box: res2, note: 'Esiste almeno un punto c in [a, b] in cui il rettangolo ha la stessa area!' },
        ],
      },
      {
        id: 'torricelli_barrow',
        title: 'Formula fondamentale (Torricelli–Barrow)',
        result: res3,
        steps: [
          { tex: `${aC}' = ${fC} = F'(x)`, note: 'Sia F una qualsiasi primitiva di f: allora A(x) e F(x) hanno la stessa derivata' },
          { tex: `${aC} = F(x) + k`, note: 'Due funzioni con la stessa derivata su un intervallo differiscono di una costante k' },
          { tex: `A(a) = \\int_{a}^{a} f(t)\\,dt = 0 \\Rightarrow k = -F(a)`, note: 'Valutiamo in x = a dove l’area da a ad a è nulla' },
          { tex: `${aC} = F(x) - F(a)`, note: 'Otteniamo l’espressione esplicita della funzione integrale' },
          { box: res3, note: 'Ponendo x = b si calcola l’integrale definito conoscendo una sola primitiva!' },
        ],
      },
    ];
  },

  lesson: {
    base: { scene: 'darboux', exprF: 'x^2/2', method: 'darboux', a: 0, b: 3, n: 6, showExact: true, showProj: true, grid: true },
    steps: [
      { title: 'La tenaglia di Darboux',
        say: 'I rettangoli blu formano la somma inferiore $[vel s(P)] \\le I$; la banda gialla tratteggiata porta fino alla somma superiore $[acc S(P)] \\ge I$. L’integrale esatto è sempre imprigionato tra le due.' },
      { title: 'Schiaccia l’errore crescendo n',
        say: 'Aumenta le suddivisioni $n$ fino a $n \\ge 30$ (oppure premi Play) per osservare la banda gialla $S(P) - s(P)$ rimpicciolirsi fino a sparire nell’area esatta.',
        goal: { ask: 'Prova tu: porta $n \\ge 30$.', only: ['n'],
          test: p => (p.n ?? 6) >= 30,
          ok: 'Ottimo! Al crescere di $n$, sia $s(P)$ sia $S(P)$ convergono all’area esatta $I = 4{,}5$.' } },
      { title: 'Dal grafico di f all’area A(x)', derive: 'ftc_proof',
        set: { scene: 'ftc', exprF: 'sin(x)', a: 1.57, b: 6.28, xPos: 3.14, dx: 0.28, showStrip: true, showTan: true, showProj: true },
        say: 'Sopra vedi $f(t) = \\sin(t)$ con la strisciolina $[acc dA \\approx f(x)\\,dx]$; sotto vedi l’area accumulata $[normal A(x) = -\\cos(x)]$. La pendenza della tangente ad $A$ in ogni punto è esattamente l’altezza $f(x)$!' },
      { title: 'Dove A(x) cambia pendenza',
        set: { scene: 'ftc', exprF: 'sin(x)', a: 1.57, b: 6.28, xPos: 2.2, dx: 0.28, showStrip: true, showTan: true, showProj: true },
        say: 'Trascina la maniglia $x$ fino al punto in cui $\\sin(x) = 0$ (vicino a $x = 3{,}14 = \\pi$ oppure $x = 6{,}28$): lì la tangente ad $A(x)$ diventa orizzontale perché la funzione integrale tocca un massimo o minimo.',
        goal: { ask: 'Prova tu: porta $x$ vicino a $\\pi \\approx 3{,}14$ (tra $2{,}95$ e $3{,}35$).', only: ['xPos'],
          test: p => {
            const x = p.xPos ?? 0;
            return x >= 2.95 && x <= 3.35;
          },
          ok: 'Esatto! Poiché $A\'(\\pi) = \\sin(\\pi) = 0$, la primitiva $-\\cos(x)$ raggiunge in $\\pi$ il massimo $+1$.' } },
      { title: 'Media integrale e area tra curve', play: true, derive: 'torricelli_barrow',
        set: { scene: 'mean', exprF: 'x^2/2', a: 0, b: 3, showProj: true },
        say: 'Premi Play per vedere l’area curva livellarsi nel rettangolo equivalente di altezza $\\bar{f} = 1{,}5$! Poi apri lo scenario «Area tra due curve» per provare con due funzioni libere $f(x)$ e $g(x)$.' },
    ],
  },

  theory: `
<h2>Integrale di Riemann e Teorema Fondamentale (Cap. 8)</h2>
<p>L'<b>integrale definito</b> traduce l'idea intuitiva di <i>area con segno</i> sotto il grafico di $f(x)$ su $[a, b]$ come limite comune delle somme inferiori e superiori di Darboux.</p>

<h3>Somme di Darboux e criterio di integrabilità</h3>
<div class="box">$$s(P) = \\sum_{i=1}^{n} m_i\\,\\Delta x_i \\;\\le\\; \\int_{a}^{b} f(x)\\,dx \\;\\le\\; \\sum_{i=1}^{n} M_i\\,\\Delta x_i = S(P)$$
Una funzione limitata è integrabile secondo Riemann su $[a, b]$ se $\\sup_P s(P) = \\inf_P S(P)$, cioè se la banda $S(P) - s(P)$ si può rendere piccola a piacere raffinando la partizione. Ogni funzione continua (o continua a tratti) è integrabile.</div>

<h3>Teorema della media integrale</h3>
<p>Se $f$ è continua su $[a, b]$, esiste almeno un punto $c \\in [a, b]$ tale che il rettangolo di base $(b - a)$ e altezza $f(c)$ abbia la stessa area con segno:</p>
<div class="box">$$\\bar{f} = \\frac{1}{b - a}\\int_{a}^{b} f(x)\\,dx = f(c)$$</div>

<h3>Teorema Fondamentale del Calcolo e Torricelli–Barrow</h3>
<ul>
  <li><b>Derivata dell'area:</b> se $f$ è continua e $A(x) = \\int_a^x f(t)\\,dt$, allora $A$ è derivabile e $A'(x) = f(x)$. Geometricamente, un piccolo passo $dx$ aggiunge la striscia $dA \\approx f(x)\\,dx$.</li>
  <li><b>Formula fondamentale:</b> data una qualsiasi primitiva $F$ di $f$ ($F' = f$), vale $\\int_a^b f(x)\\,dx = F(b) - F(a)$.</li>
  <li><b>Area tra due curve:</b> l'area geometrica compresa tra $f$ e $g$ su $[a, b]$ è $\\int_a^b |f(x) - g(x)|\\,dx$, spezzando l'integrale nei punti di intersezione dove $f - g$ cambia segno.</li>
</ul>

<h3>Esercizi</h3>
<details><summary>1. Calcola $\\int_0^3 \\frac{x^2}{2}\\,dx$ e verifica il teorema della media.</summary>
<p>Una primitiva è $F(x) = \\frac{x^3}{6}$, quindi $I = F(3) - F(0) = \\frac{27}{6} = 4{,}5$. Il valor medio è $\\bar{f} = \\frac{4{,}5}{3} = 1{,}5$. Imponendo $\\frac{c^2}{2} = 1{,}5$ otteniamo $c = \\sqrt{3} \\approx 1{,}732 \\in [0, 3]$.</p></details>
<details><summary>2. Perché $\\int_0^{2\\pi} \\sin(x)\\,dx = 0$ mentre l'area geometrica è $4$?</summary>
<p>L'integrale calcola l'<b>area con segno</b>: la gobba positiva $[0, \\pi]$ vale $+2$ e quella negativa $[\\pi, 2\\pi]$ vale $-2$, quindi si annullano. Per l'area geometrica si integra $|\\sin(x)|$, ottenendo $2 + 2 = 4$.</p></details>
<details><summary>3. Trova l'area racchiusa tra $f(x) = \\frac{x^2}{2}$ e $g(x) = \\frac{x}{2} + 1$.</summary>
<p>Le intersezioni risolvono $\\frac{x^2}{2} = \\frac{x}{2} + 1 \\Rightarrow x^2 - x - 2 = 0 \\Rightarrow x = -1$ e $x = 2$. Su $[-1, 2]$ si ha $g(x) \\ge f(x)$, dunque l'area è $\\int_{-1}^{2} \\left(\\frac{x}{2} + 1 - \\frac{x^2}{2}\\right) dx = \\left[\\frac{x^2}{4} + x - \\frac{x^3}{6}\\right]_{-1}^{2} = \\frac{9}{4} = 2{,}25$.</p></details>
`,
};
