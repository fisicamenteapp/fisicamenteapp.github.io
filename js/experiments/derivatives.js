// Modulo «Derivata e teoremi» (Matematica — Analisi 1, Cap. 7 del Compendio):
// Manifesto 3Blue1Brown (Essence of Calculus) in 4 scenari sincronizzati:
//   1. tangent    — Secante → Tangente & Funzione derivata f'(x) (doppio piano impilato e sincronizzato)
//   2. microscope — Microscopio 1× → 40×: linearità locale vs punti non derivabili (angoloso, cuspide, tang. verticale)
//   3. lagrange   — Teoremi di Rolle e Lagrange (corda AB trascinabile + tangente parallela traslante in c)
//   4. concavity  — Derivata seconda f''(x), concavità/convessità e punti di flesso (doppio piano sincronizzato)

import { clamp, niceStep, tn } from '../core/math.js';
import { palette, isGrid2d, setGrid2d, drawPlaneGrid, drawPlaneAxes, tex, texWidth, reducedMotion } from '../core/manim.js';
import { Stage, C as Ccol, CT } from '../core/annot.js';
import { compileExpr, exprToTex, sampleCurve } from './functions-math.js';

const stage = new Stage();
let curParams = null;
let curState = null;
let curCam = null;

// Cache espressione compilata (zero ricompilazioni ridondanti per fotogramma)
const exprCache = { raw: null, res: null };

function getCompiledF(raw) {
  const s = String(raw ?? '').trim();
  if (exprCache.raw !== s || !exprCache.res) {
    exprCache.raw = s;
    exprCache.res = compileExpr(s);
  }
  return exprCache.res;
}

// Chip rapidi per scegliere istantaneamente le funzioni da esercizio
const QUICK_FNS = [
  ['x^2', 'x²'],
  ['x^3 - 3x', 'x³−3x'],
  ['sin(x)', 'sin(x)'],
  ['e^x', 'eˣ'],
  ['ln(x+3)', 'ln(x+3)'],
  ['|x|', '|x|'],
  ['cbrt(x)', '∛x'],
  ['cbrt(x^2)', '∛(x²)'],
];

// Inquadrature curate per le funzioni più frequenti (x range e y range opzionale)
const CURATED_VIEWS = {
  'x^2':        { xmin: -3.2, xmax: 3.2, ymin: -1.2, ymax: 6.2 },
  'x^3-3x':     { xmin: -2.8, xmax: 2.8, ymin: -3.8, ymax: 3.8 },
  'sin(x)':     { xmin: -5.2, xmax: 5.2, ymin: -1.9, ymax: 1.9 },
  'cos(x)':     { xmin: -5.2, xmax: 5.2, ymin: -1.9, ymax: 1.9 },
  'e^x':        { xmin: -3.2, xmax: 2.6, ymin: -1.0, ymax: 7.5 },
  'exp(x)':     { xmin: -3.2, xmax: 2.6, ymin: -1.0, ymax: 7.5 },
  'ln(x+3)':    { xmin: -3.4, xmax: 4.4, ymin: -2.6, ymax: 2.8 },
  '|x|':        { xmin: -3.4, xmax: 3.4, ymin: -0.9, ymax: 3.6 },
  'abs(x)':     { xmin: -3.4, xmax: 3.4, ymin: -0.9, ymax: 3.6 },
  'cbrt(x)':    { xmin: -3.4, xmax: 3.4, ymin: -2.2, ymax: 2.2 },
  'cbrt(x^2)':  { xmin: -3.4, xmax: 3.4, ymin: -0.9, ymax: 2.8 },
  'x^2-2':      { xmin: -3.4, xmax: 3.4, ymin: -2.8, ymax: 4.6 },
};

function exprKey(raw) {
  return String(raw ?? '').replace(/\s+/g, '').replace(/−/g, '-').toLowerCase();
}

function getBaseDomain(expr) {
  const k = exprKey(expr);
  const v = CURATED_VIEWS[k];
  if (v) return { ...v };
  return { xmin: -3.6, xmax: 3.6, ymin: -3.4, ymax: 3.4 };
}

function computeAutoY(fn, xmin, xmax, { fallback = [-3, 3], includeZero = true, padFrac = 0.16, cap = 18 } = {}) {
  const N = 220;
  const vals = [];
  for (let i = 0; i <= N; i++) {
    const x = xmin + (i / N) * (xmax - xmin);
    const y = fn(x);
    if (Number.isFinite(y) && Math.abs(y) <= cap) vals.push(y);
  }
  if (vals.length < 4) return { ymin: fallback[0], ymax: fallback[1] };
  vals.sort((a, b) => a - b);
  // Clip leggermente i code estreme per non schiacciare la curva su eventuali poli
  const lo = vals[Math.floor(vals.length * 0.02)];
  const hi = vals[Math.ceil(vals.length * 0.98) - 1];
  let ymin = includeZero ? Math.min(0, lo) : lo;
  let ymax = includeZero ? Math.max(0, hi) : hi;
  if (ymax - ymin < 0.8) {
    const mid = 0.5 * (ymin + ymax);
    ymin = mid - 1.2;
    ymax = mid + 1.2;
  }
  const pad = (ymax - ymin) * padFrac;
  return { ymin: ymin - pad, ymax: ymax + pad };
}

function getTopBounds(expr, fn) {
  const k = exprKey(expr);
  const cur = CURATED_VIEWS[k];
  if (cur) return { ...cur };
  const xmin = -3.6, xmax = 3.6;
  const yr = computeAutoY(fn, xmin, xmax, { fallback: [-3.2, 3.2], includeZero: true, padFrac: 0.16, cap: 16 });
  return { xmin, xmax, ymin: yr.ymin, ymax: yr.ymax };
}

/* ================= Calcolo numerico accurato di f' e f'' ================= */

const DELTA1 = 1e-4;
const DELTA2 = 1e-3;
const MAX_SLOPE = 30;

/**
 * Calcola f'(x), derivate laterali f'_-(x), f'_+(x) e classifica eventuali punti non derivabili.
 * kind: 'smooth' | 'corner' | 'cusp' | 'vert' | 'undef'
 */
function analyzeDeriv(fn, x) {
  const y0 = fn(x);
  if (!Number.isFinite(y0)) {
    return { ok: false, kind: 'undef', y: NaN, d: NaN, dL: NaN, dR: NaN };
  }
  const d = DELTA1;
  const ym1 = fn(x - d), ym2 = fn(x - 2 * d);
  const yp1 = fn(x + d), yp2 = fn(x + 2 * d);

  const hasL = Number.isFinite(ym1);
  const hasR = Number.isFinite(yp1);
  if (!hasL && !hasR) {
    return { ok: false, kind: 'undef', y: y0, d: NaN, dL: NaN, dR: NaN };
  }

  // Differenze finite unilaterali del 2° ordine per massima pulizia su punti angolosi curvi
  const dL = Number.isFinite(ym2) && hasL
    ? (3 * y0 - 4 * ym1 + ym2) / (2 * d)
    : hasL ? (y0 - ym1) / d : NaN;
  const dR = Number.isFinite(yp2) && hasR
    ? (-3 * y0 + 4 * yp1 - yp2) / (2 * d)
    : hasR ? (yp1 - y0) / d : NaN;

  // Derivata simmetrica centrale
  const dC = hasL && hasR ? (yp1 - ym1) / (2 * d) : (hasR ? dR : dL);

  // Bordo dominio (es. ln(x) o sqrt(x) nell'estremo): tratta come non derivabile bilateralmente
  if (!hasL || !hasR) {
    const one = hasR ? dR : dL;
    if (!Number.isFinite(one) || Math.abs(one) > MAX_SLOPE) {
      return { ok: false, kind: 'vert', y: y0, d: NaN, dL, dR };
    }
    return { ok: false, kind: 'edge', y: y0, d: one, dL, dR };
  }

  // Rilevamento tangente verticale o cuspide (es. cbrt(x), cbrt(x^2) in 0)
  const blowL = !Number.isFinite(dL) || Math.abs(dL) > MAX_SLOPE;
  const blowR = !Number.isFinite(dR) || Math.abs(dR) > MAX_SLOPE;
  if (blowL || blowR || !Number.isFinite(dC) || Math.abs(dC) > MAX_SLOPE) {
    if (dL * dR < 0) {
      return { ok: false, kind: 'cusp', y: y0, d: NaN, dL, dR };
    }
    return { ok: false, kind: 'vert', y: y0, d: NaN, dL, dR };
  }

  // Rilevamento punto angoloso (es. |x| in 0: dL = -1, dR = +1)
  const scale = 1 + 0.08 * Math.max(Math.abs(dL), Math.abs(dR));
  const gap = Math.abs(dR - dL);
  if (gap > 0.14 * scale) {
    // Controllo aggiuntivo con passo più piccolo per evitare falsi positivi su curvature fortissime
    const ds = 2e-5;
    const sL = (y0 - fn(x - ds)) / ds;
    const sR = (fn(x + ds) - y0) / ds;
    if (Number.isFinite(sL) && Number.isFinite(sR) && Math.abs(sR - sL) > 0.14 * scale) {
      if (Math.abs(sL) > MAX_SLOPE || Math.abs(sR) > MAX_SLOPE) {
        return { ok: false, kind: sL * sR < 0 ? 'cusp' : 'vert', y: y0, d: NaN, dL: sL, dR: sR };
      }
      return { ok: false, kind: 'corner', y: y0, d: NaN, dL: sL, dR: sR };
    }
  }

  return { ok: true, kind: 'smooth', y: y0, d: dC, dL, dR };
}

function numDeriv(fn, x) {
  const ym = fn(x - DELTA1);
  const yp = fn(x + DELTA1);
  if (!Number.isFinite(ym) || !Number.isFinite(yp)) return NaN;
  const v = (yp - ym) / (2 * DELTA1);
  return Math.abs(v) > MAX_SLOPE ? NaN : v;
}

function numDeriv2(fn, x) {
  const ym = fn(x - DELTA2);
  const y0 = fn(x);
  const yp = fn(x + DELTA2);
  if (!Number.isFinite(ym) || !Number.isFinite(y0) || !Number.isFinite(yp)) return NaN;
  const v = (yp - 2 * y0 + ym) / (DELTA2 * DELTA2);
  return Math.abs(v) > 45 ? NaN : v;
}

function bisectSmoothRoot(g, a, b, ga, gb, maxErr = 0.05) {
  let lo = a, hi = b, glo = ga;
  for (let i = 0; i < 30; i++) {
    const m = 0.5 * (lo + hi);
    const gm = g(m);
    if (!Number.isFinite(gm)) return null;
    if (Math.abs(gm) < 1e-8 || hi - lo < 1e-7) { lo = hi = m; break; }
    if (glo * gm <= 0) { hi = m; } else { lo = m; glo = gm; }
  }
  const r = 0.5 * (lo + hi);
  const gr = g(r);
  if (!Number.isFinite(gr) || Math.abs(gr) > maxErr) return null;
  return r;
}

// Trova gli zeri di f'(x) (punti stazionari di f) in [xmin, xmax]
function findDerivZeros(fn, xmin, xmax, { samples = 240, max = 10 } = {}) {
  const roots = [];
  const minSep = (xmax - xmin) * 0.025;
  const push = x => {
    if (!Number.isFinite(x) || x <= xmin + 1e-4 || x >= xmax - 1e-4) return;
    const clean = Math.abs(x) < 1e-5 ? 0 : x;
    const info = analyzeDeriv(fn, clean);
    if (!info.ok || Math.abs(info.d) > 0.08) return;
    if (roots.some(r => Math.abs(r - clean) < minSep)) return;
    roots.push(clean);
  };
  let px = xmin, pd = numDeriv(fn, px);
  for (let i = 1; i <= samples; i++) {
    const x = xmin + (i / samples) * (xmax - xmin);
    const d = numDeriv(fn, x);
    if (Number.isFinite(pd) && Number.isFinite(d)) {
      // Esclude salti dovuti a punti angolosi (|x| cambia segno da -1 a +1 con gradino!)
      if (Math.abs(d) < 1e-6) {
        push(x);
      } else if (pd * d < 0 && Math.abs(d - pd) < 14) {
        const r = bisectSmoothRoot(t => numDeriv(fn, t), px, x, pd, d, 0.05);
        if (r != null) push(r);
      }
    }
    px = x;
    pd = d;
  }
  roots.sort((a, b) => a - b);
  return roots.slice(0, max);
}

// Trova punti di flesso (cambi di segno continui di f''(x)) in [xmin, xmax]
function findInflections(fn, xmin, xmax, { samples = 220, max = 8 } = {}) {
  const pts = [];
  const minSep = (xmax - xmin) * 0.03;
  const push = x => {
    if (!Number.isFinite(x) || x <= xmin + 1e-3 || x >= xmax - 1e-3) return;
    const clean = Math.abs(x) < 1e-5 ? 0 : x;
    const info = analyzeDeriv(fn, clean);
    if (!info.ok) return;
    // Verifica reale cambio di segno di f'' con magnitudine non banale su entrambi i lati
    // (evita falsi flessi da rumore floating-point su rette o parabole, es. f(x) = 3x o x^2).
    const h = 0.04;
    const l2 = numDeriv2(fn, clean - h), r2 = numDeriv2(fn, clean + h);
    if (!Number.isFinite(l2) || !Number.isFinite(r2) || l2 * r2 >= 0 || Math.abs(l2) <= 5e-3 || Math.abs(r2) <= 5e-3) return;
    if (pts.some(p => Math.abs(p - clean) < minSep)) return;
    pts.push(clean);
  };
  let px = xmin, p2 = numDeriv2(fn, px);
  for (let i = 1; i <= samples; i++) {
    const x = xmin + (i / samples) * (xmax - xmin);
    const d2 = numDeriv2(fn, x);
    if (Number.isFinite(p2) && Number.isFinite(d2)) {
      if (Math.abs(d2) < 1e-5) {
        push(x);
      } else if (p2 * d2 < 0 && Math.abs(d2 - p2) < 25) {
        const r = bisectSmoothRoot(t => numDeriv2(fn, t), px, x, p2, d2, 0.25);
        if (r != null) push(r);
      }
    }
    px = x;
    p2 = d2;
  }
  pts.sort((a, b) => a - b);
  return pts.slice(0, max);
}

// Verifica ipotesi di continuità e derivabilità su (a, b) e cerca punti c di Lagrange: f'(c) = m_AB
function analyzeLagrange(fn, a, b) {
  const fa = fn(a), fb = fn(b);
  if (!Number.isFinite(fa) || !Number.isFinite(fb) || b - a < 0.05) {
    return { valid: false, reason: 'undef', fa, fb, mAB: NaN, cs: [], badX: null };
  }
  const mAB = (fb - fa) / (b - a);
  const N = 220;
  let badX = null;
  let badKind = null;
  const g = x => numDeriv(fn, x) - mAB;

  // Controllo continuità e derivabilità interna
  let prevY = fn(a);
  for (let i = 1; i < N; i++) {
    const x = a + (i / N) * (b - a);
    const y = fn(x);
    if (!Number.isFinite(y) || Math.abs(y - prevY) > 12) {
      badX = x; badKind = 'discont'; break;
    }
    prevY = y;
    const info = analyzeDeriv(fn, x);
    if (!info.ok && (info.kind === 'corner' || info.kind === 'cusp' || info.kind === 'vert')) {
      badX = x; badKind = info.kind; break;
    }
  }
  // Controllo fine attorno a punti interi e allo 0 (spesso |x|, cbrt(x), ecc. cadono lì)
  if (badX == null) {
    const suspects = [0];
    for (let k = Math.ceil(a + 1e-4); k <= Math.floor(b - 1e-4); k++) suspects.push(k);
    for (const sx of suspects) {
      if (sx <= a + 1e-4 || sx >= b - 1e-4) continue;
      const info = analyzeDeriv(fn, sx);
      if (!info.ok && (info.kind === 'corner' || info.kind === 'cusp' || info.kind === 'vert')) {
        badX = sx; badKind = info.kind; break;
      }
    }
  }

  // Ricerca dei punti c in (a, b) dove f'(c) = m_AB
  const cs = [];
  const minSep = (b - a) * 0.03;
  const pushC = x => {
    if (!Number.isFinite(x) || x <= a + 1e-4 || x >= b - 1e-4) return;
    const clean = Math.abs(x) < 1e-5 ? 0 : x;
    const info = analyzeDeriv(fn, clean);
    if (!info.ok || Math.abs(info.d - mAB) > 0.08) return;
    if (cs.some(v => Math.abs(v - clean) < minSep)) return;
    cs.push(clean);
  };
  let px = a + 1e-4, pg = g(px);
  for (let i = 1; i <= N; i++) {
    const x = Math.min(b - 1e-4, a + (i / N) * (b - a));
    const gv = g(x);
    if (Number.isFinite(pg) && Number.isFinite(gv)) {
      if (Math.abs(gv) < 1e-5) {
        pushC(x);
      } else if (pg * gv < 0 && Math.abs(gv - pg) < 14) {
        const r = bisectSmoothRoot(g, px, x, pg, gv, 0.05);
        if (r != null) pushC(r);
      }
    }
    px = x;
    pg = gv;
  }
  cs.sort((u, v) => u - v);

  const isRolle = Math.abs(fb - fa) < 0.045;
  return {
    valid: badX == null,
    reason: badKind,
    fa, fb, mAB, cs, badX, isRolle,
  };
}

// Campiona f'(x) o f''(x) spezzando automaticamente su punti angolosi / cuspidi / asintoti
function sampleDerivCurve(fn, derivFn, x0, x1, y0, y1, { n = 280, jumpTol = 1.6 } = {}) {
  const segs = [];
  let cur = [];
  const yPad = (y1 - y0) * 1.4;
  const yLo = y0 - yPad, yHi = y1 + yPad;
  const flush = () => { if (cur.length >= 2) segs.push(cur); cur = []; };

  let prevY = NaN, prevX = x0;
  for (let i = 0; i <= n; i++) {
    const x = x0 + (i / n) * (x1 - x0);
    const y = derivFn(x);
    if (!Number.isFinite(y) || y < yLo || y > yHi) {
      flush();
      prevY = NaN;
      prevX = x;
      continue;
    }
    if (Number.isFinite(prevY) && Math.abs(y - prevY) > jumpTol) {
      // Controllo rapido se c'è un vero gradino (punto angoloso, es. |x| -> sign(x))
      const ym = derivFn(0.5 * (prevX + x));
      if (!Number.isFinite(ym) || Math.abs(y - prevY) > (y1 - y0) * 0.25 || Math.abs(ym - 0.5 * (prevY + y)) > Math.abs(y - prevY) * 0.32) {
        flush();
      }
    }
    cur.push([x, y]);
    prevY = y;
    prevX = x;
  }
  flush();
  return segs;
}

/* ================= Pannello libero e stili UI ================= */

let panelSync = null;
let lastPanelSig = '';

function ensurePanelStyle() {
  if (typeof document === 'undefined') return;
  if (document.getElementById('dv-panel-style')) return;
  const st = document.createElement('style');
  st.id = 'dv-panel-style';
  st.textContent = `
    .dv-expr-box { display: flex; flex-direction: column; gap: 6px; margin-bottom: 8px; }
    .dv-expr-row { display: flex; align-items: center; gap: 8px; }
    .dv-tag { font: 600 13px/1 KaTeX_Math, "Times New Roman", serif; font-style: italic; min-width: 38px; text-align: right; color: var(--c-vel); }
    .dv-inp-wrap { flex: 1; display: flex; align-items: center; border: 1px solid var(--panel-border); border-left: 3px solid var(--c-vel); border-radius: 9px; background: var(--c-bg); overflow: hidden; }
    .dv-inp-wrap.is-err { border-color: var(--danger); border-left-color: var(--danger); }
    .dv-inp { flex: 1; min-width: 0; border: 0; background: transparent; color: var(--c-text); padding: 9px 10px; font: 500 14px/1.2 ui-monospace, SFMono-Regular, Menlo, monospace; outline: none; -webkit-user-select: text; user-select: text; }
    .dv-clr { border: 0; background: transparent; color: var(--c-muted); width: 36px; height: 38px; cursor: pointer; font-size: 16px; display: grid; place-items: center; }
    .dv-clr:hover { color: var(--c-text); background: var(--ui-hover); }
    .dv-err { font-size: 12px; color: var(--danger); padding-left: 44px; line-height: 1.3; }
    .dv-chips { display: flex; flex-wrap: wrap; gap: 5px; margin: 2px 0 6px; }
    .dv-chip { border: 1px solid var(--panel-border); background: var(--ui-hover); color: var(--c-text); border-radius: 8px; padding: 6px 9px; font: 500 12.5px/1 var(--ui-font); min-height: 32px; cursor: pointer; transition: background 0.12s, border-color 0.12s; }
    .dv-chip:hover { border-color: var(--c-vel); }
    .dv-chip.on { background: var(--accent-soft); border-color: var(--c-vel); color: var(--c-text); }
    .dv-hint { font-size: 11.8px; color: var(--c-muted); margin: 0 0 8px; line-height: 1.35; }
    .dv-reset-row { margin-bottom: 8px; }
  `;
  document.head.appendChild(st);
}

/* ================= Sistema a pannelli grafici sincronizzati ================= */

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
  // Fondo leggero della cornice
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
    // Suddivisioni fini
    ctx.globalAlpha = M.planeA[1] * 0.9;
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    for (let gx = Math.ceil(pane.xmin / (xStep / 2)) * (xStep / 2); gx <= pane.xmax; gx += xStep / 2) {
      const sx = Math.round(pane.toX(gx)) + 0.5;
      ctx.moveTo(sx, pane.y);
      ctx.lineTo(sx, pane.y + pane.h);
    }
    for (let gy = Math.ceil(pane.ymin / (yStep / 2)) * (yStep / 2); gy <= pane.ymax; gy += yStep / 2) {
      const sy = Math.round(pane.toY(gy)) + 0.5;
      ctx.moveTo(pane.x, sy);
      ctx.lineTo(pane.x + pane.w, sy);
    }
    ctx.stroke();

    // Linee principali
    ctx.globalAlpha = M.planeA[0] * 0.85;
    ctx.lineWidth = 1.15;
    ctx.beginPath();
    for (let gx = Math.ceil(pane.xmin / xStep) * xStep; gx <= pane.xmax; gx += xStep) {
      const sx = Math.round(pane.toX(gx)) + 0.5;
      ctx.moveTo(sx, pane.y);
      ctx.lineTo(sx, pane.y + pane.h);
    }
    for (let gy = Math.ceil(pane.ymin / yStep) * yStep; gy <= pane.ymax; gy += yStep) {
      const sy = Math.round(pane.toY(gy)) + 0.5;
      ctx.moveTo(pane.x, sy);
      ctx.lineTo(pane.x + pane.w, sy);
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

function drawPaneAxes(P, M, pane, { xLabel = 'x', yLabel = 'y', yColor = M.axis, showXLabels = true } = {}) {
  const { ctx } = P;
  const xStep = niceStep(76 / pane.sx);
  const yStep = niceStep(56 / pane.sy);
  const ox = clamp(pane.toX(0), pane.x + 2, pane.x + pane.w - 2);
  const oy = clamp(pane.toY(0), pane.y + 2, pane.y + pane.h - 2);
  const axisXIn = pane.ymin <= 0 && pane.ymax >= 0;
  const axisYIn = pane.xmin <= 0 && pane.xmax >= 0;

  pane.clip(ctx, () => {
    ctx.save();
    ctx.strokeStyle = M.axis;
    ctx.globalAlpha = M.dark ? 0.58 : 0.48;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    if (axisXIn) { ctx.moveTo(pane.x, oy); ctx.lineTo(pane.x + pane.w, oy); }
    if (axisYIn) { ctx.moveTo(ox, pane.y); ctx.lineTo(ox, pane.y + pane.h); }
    ctx.stroke();

    // Tacche e numeri
    ctx.globalAlpha = M.dark ? 0.65 : 0.6;
    ctx.beginPath();
    for (let gx = Math.ceil(pane.xmin / xStep) * xStep; gx <= pane.xmax; gx += xStep) {
      if (Math.abs(gx) < 1e-7) continue;
      const sx = pane.toX(gx);
      if (axisXIn) { ctx.moveTo(sx, oy - 3.5); ctx.lineTo(sx, oy + 3.5); }
    }
    for (let gy = Math.ceil(pane.ymin / yStep) * yStep; gy <= pane.ymax; gy += yStep) {
      if (Math.abs(gy) < 1e-7) continue;
      const sy = pane.toY(gy);
      if (axisYIn) { ctx.moveTo(ox - 3.5, sy); ctx.lineTo(ox + 3.5, sy); }
    }
    ctx.stroke();
    ctx.restore();

    if (showXLabels && axisXIn) {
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
      for (let gy = Math.ceil(pane.ymin / yStep) * yStep; gy <= pane.ymax; gy += yStep) {
        if (Math.abs(gy) < 1e-7) continue;
        const sy = pane.toY(gy);
        if (sy < pane.y + 14 || sy > pane.y + pane.h - 12) continue;
        tex(P, lx, sy, formatTick(gy), { size: 10.2, color: M.muted, align: al, halo: M.bg });
      }
    }
  });

  // Etichette degli assi in angoli puliti
  if (xLabel && axisXIn) {
    tex(P, pane.x + pane.w - 11, clamp(oy - 12, pane.y + 12, pane.y + pane.h - 14), xLabel, { size: 12, color: M.axis, align: 'right', halo: M.bg });
  }
  if (yLabel) {
    tex(P, pane.x + 12, pane.y + 14, yLabel, { size: 12.2, color: yColor, align: 'left', halo: M.bg });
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
      for (let i = 1; i < seg.length; i++) {
        ctx.lineTo(pane.toX(seg[i][0]), pane.toY(seg[i][1]));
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

function drawPaneLine(ctx, pane, x0, y0, slope, color, { width = 2.2, alpha = 1, dash = null, glow = false, dark = false } = {}) {
  if (!Number.isFinite(slope)) {
    // Retta verticale x = x0
    const sx = pane.toX(x0);
    ctx.save();
    ctx.strokeStyle = color;
    ctx.globalAlpha = alpha;
    ctx.lineWidth = width;
    if (dash) ctx.setLineDash(dash);
    ctx.beginPath();
    ctx.moveTo(sx, pane.y);
    ctx.lineTo(sx, pane.y + pane.h);
    ctx.stroke();
    ctx.restore();
    return;
  }
  const xa = pane.xmin - 1;
  const xb = pane.xmax + 1;
  drawPaneSegs(ctx, pane, [[[xa, y0 + slope * (xa - x0)], [xb, y0 + slope * (xb - x0)]]], color, { width, alpha, dash, glow, dark });
}

function drawPaneRay(ctx, pane, x0, y0, slope, dir, color, { width = 2.4, alpha = 0.95, dash = null } = {}) {
  const xb = dir > 0 ? pane.xmax + 1 : pane.xmin - 1;
  const yb = y0 + slope * (xb - x0);
  drawPaneSegs(ctx, pane, [[[x0, y0], [xb, yb]]], color, { width, alpha, dash });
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

function drawHollowDotS(ctx, M, sx, sy, color, r = 5.8, lw = 2.2) {
  ctx.save();
  ctx.fillStyle = M.bg;
  ctx.strokeStyle = color;
  ctx.lineWidth = lw;
  ctx.beginPath();
  ctx.arc(sx, sy, r, 0, Math.PI * 2);
  ctx.fill();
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

function mobileTopClear(cam, fallback = 76) {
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
  const pad = cam.padFn?.() ?? { top: 76, left: 20, right: 20 };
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
    drawBadge(ctx, M, cx, cy, w, 28, borderCol, 0.95);
    tex(P, cx, cy + 0.5, textTex, { size, color, halo: null });
    return;
  }
  const freeW = cam.w - pad.left - pad.right;
  const cx = pad.left + freeW * 0.5;
  // Abbassato di 14 px per evitare che il badge venga tagliato sotto la topbar / safe-area
  const cy = pad.top + 32;
  const size = freeW < 560 ? 11.0 : 12.0;
  const w = clamp(texWidth(P, textTex, size) + 28, 170, Math.max(180, freeW - 18));
  drawBadge(ctx, M, cx, cy, w, 32, borderCol, 0.94);
  tex(P, cx, cy + 1, textTex, { size, color, halo: null });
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

/* ================= Hit testing e layout attivo ================= */

const LAYOUT = {
  top: null,
  bot: null,
  micro: null,
  mini: null,
  lagrange: false,
};

const HIT = {
  x0: null,
  x0h: null,
  a: null,
  b: null,
  micro: null,
};

let hoverKind = null;
let dragKind = null;

function computeDualLayout(cam) {
  const pad = cam.padFn?.() ?? { top: 76, right: 20, bottom: 72, left: 20 };
  if (cam.w <= 680) {
    const sheetOpen = isMobileSheet();
    const x = 10;
    const w = cam.w - 20;
    const y0 = (sheetOpen ? Math.max(60, pad.top) : mobileTopClear(cam, pad.top)) + 36;
    const availH = Math.max(180, cam.h - y0 - pad.bottom - 6);
    const gap = sheetOpen ? 10 : 12;
    const topH = Math.round(availH * (sheetOpen ? 0.56 : 0.60));
    const botH = Math.max(76, availH - topH - gap);
    return { x, w, topY: y0, topH, botY: y0 + topH + gap, botH };
  }
  const marginX = 14;
  const x = pad.left + marginX;
  const w = Math.max(260, cam.w - pad.left - pad.right - marginX * 2);
  const badgeH = 56;
  const y0 = pad.top + badgeH;
  const availH = Math.max(260, cam.h - y0 - pad.bottom - 8);
  const topH = Math.round(availH * 0.62);
  const gap = Math.max(14, Math.round(availH * 0.04));
  const botH = Math.max(96, availH - topH - gap);
  return { x, w, topY: y0, topH, botY: y0 + topH + gap, botH };
}

/* ================= Valori animati quando Play è attivo ================= */

function activeX0(st, p) {
  const base = clamp(p.x0 ?? 1.0, -4.5, 4.5);
  if (!st || st.t <= 1e-4) return base;
  if (p.scene === 'tangent' && (p.animMode ?? 'h') === 'sweep' && st.sweepActive !== false) {
    const dom = getBaseDomain(p.exprF);
    const lo = dom.xmin + (dom.xmax - dom.xmin) * 0.12;
    const hi = dom.xmax - (dom.xmax - dom.xmin) * 0.12;
    const u = 0.5 - 0.5 * Math.cos(st.t * 0.68);
    return lo + u * (hi - lo);
  }
  if (p.scene === 'concavity' && st.sweepActive !== false) {
    const dom = getBaseDomain(p.exprF);
    const lo = dom.xmin + (dom.xmax - dom.xmin) * 0.12;
    const hi = dom.xmax - (dom.xmax - dom.xmin) * 0.12;
    const u = 0.5 - 0.5 * Math.cos(st.t * 0.62);
    return lo + u * (hi - lo);
  }
  return base;
}

function activeH(st, p) {
  const base = clamp(p.h ?? 1.2, -2.5, 2.5);
  if (p.scene !== 'tangent' || (p.animMode ?? 'h') !== 'h' || !st || st.t <= 1e-4 || st.hAnimActive === false) {
    return Math.abs(base) < 0.01 ? (base < 0 ? -0.01 : 0.01) : base;
  }
  const f = clamp(st.t / 3.6, 0, 1);
  // Ease cubic smooth fino a 0,02 per mostrare la secante adagiarsi sulla tangente
  const e = f * f * (3 - 2 * f);
  const start = Math.abs(base) > 0.15 ? base : (base < 0 ? -1.4 : 1.4);
  const target = start < 0 ? -0.015 : 0.015;
  return start + (target - start) * e;
}

function activeZoom(st, p) {
  const base = clamp(p.zoom ?? 1.0, 1, 40);
  if (p.scene !== 'microscope' || !st || st.t <= 1e-4 || st.zoomAnimActive === false) return base;
  const f = clamp(st.t / 4.2, 0, 1);
  const e = f * f * (3 - 2 * f);
  // Progressione esponenziale 1× → 40×: ogni decennio ha la stessa durata percettiva
  return Math.exp(Math.log(Math.max(1, base > 30 ? 1 : base)) * (1 - e) + Math.log(40) * e);
}

function activeLagrangeShift(st, p) {
  if (p.scene !== 'lagrange' || !st || st.t <= 1e-4 || st.lagAnimActive === false) return 0;
  // Anima dolcemente da 0 (corda AB) → 1 (tangente in c) e tiene la pausa
  const f = clamp(st.t / 2.8, 0, 1);
  return f * f * (3 - 2 * f);
}

/* ================= Scenario 1: Secante → Tangente & f'(x) ================= */

function drawTangent(P, M, st, p) {
  const { ctx, cam } = P;
  const cf = getCompiledF(p.exprF);
  const fn = cf.ok ? cf.fn : (() => NaN);
  const topB = getTopBounds(p.exprF, fn);
  const lay = computeDualLayout(cam);
  const showGrid = isGrid2d() && p.grid !== false;
  const showTri = p.showTri !== false;
  const showZeros = p.showZeros !== false;
  const showProj = p.showProj !== false;
  const showTrace = p.showTrace !== false;

  const topPane = makePane(lay.x, lay.topY, lay.w, lay.topH, topB.xmin, topB.xmax, topB.ymin, topB.ymax);
  const dRange = computeAutoY(x => numDeriv(fn, x), topB.xmin, topB.xmax, { fallback: [-4, 4], includeZero: true, padFrac: 0.22, cap: 12 });
  const botPane = makePane(lay.x, lay.botY, lay.w, lay.botH, topB.xmin, topB.xmax, dRange.ymin, dRange.ymax);
  LAYOUT.top = topPane;
  LAYOUT.bot = botPane;
  LAYOUT.micro = null;
  LAYOUT.mini = null;
  LAYOUT.lagrange = false;
  HIT.a = HIT.b = HIT.micro = null;

  const x0 = clamp(activeX0(st, p), topB.xmin + 0.05, topB.xmax - 0.05);
  const h = activeH(st, p);
  const x1 = clamp(x0 + h, topB.xmin + 0.02, topB.xmax - 0.02);
  const effH = x1 - x0;
  const d0 = analyzeDeriv(fn, x0);
  const y0 = d0.y;
  const y1 = fn(x1);
  const mSec = Number.isFinite(y0) && Number.isFinite(y1) && Math.abs(effH) > 1e-6 ? (y1 - y0) / effH : NaN;

  // Registra scia dei punti (x, f'(x)) dipinti durante lo sweep
  if (st && showTrace && d0.ok && Number.isFinite(d0.d)) {
    if (!st.trace) st.trace = [];
    const last = st.trace[st.trace.length - 1];
    if (!last || Math.abs(last[0] - x0) > 0.015) {
      st.trace.push([x0, d0.d]);
      if (st.trace.length > 420) st.trace.shift();
    }
  }

  // Cornici e assi
  drawPaneFrame(ctx, M, topPane, showGrid);
  drawPaneFrame(ctx, M, botPane, showGrid);
  drawPaneAxes(P, M, topPane, { xLabel: 'x', yLabel: 'f(x)', yColor: M.neg, showXLabels: true });
  drawPaneAxes(P, M, botPane, { xLabel: 'x', yLabel: "f'(x)", yColor: M.fy, showXLabels: true });

  // Zeri di f'(x) (punti stazionari di f!)
  const zeros = showZeros && cf.ok ? findDerivZeros(fn, topB.xmin, topB.xmax) : [];

  // Guida verticale sincronizzata x = x0 tra piano superiore e inferiore
  if (showProj) {
    const sx0 = topPane.toX(x0);
    ctx.save();
    ctx.strokeStyle = M.vec.acc;
    ctx.globalAlpha = 0.48;
    ctx.lineWidth = 1.4;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(sx0, topPane.y + 4);
    ctx.lineTo(sx0, botPane.y + botPane.h - 4);
    ctx.stroke();
    ctx.restore();

    // Guide verticali sugli zeri di f'(x)
    for (const z of zeros) {
      const sz = topPane.toX(z);
      ctx.save();
      ctx.strokeStyle = M.field;
      ctx.globalAlpha = 0.25;
      ctx.lineWidth = 1.1;
      ctx.setLineDash([3, 5]);
      ctx.beginPath();
      ctx.moveTo(sz, topPane.y + 6);
      ctx.lineTo(sz, botPane.y + botPane.h - 6);
      ctx.stroke();
      ctx.restore();
    }
  }

  // === PIANO SUPERIORE: f(x), triangolo incrementale, secante, tangente ===
  topPane.clip(ctx, () => {
    if (cf.ok) {
      const segs = sampleCurve(fn, topB.xmin, topB.xmax, topB.ymin, topB.ymax, { samples: 280 });
      drawPaneSegs(ctx, topPane, segs, M.neg, { width: 2.9, alpha: 0.96, glow: true, dark: M.dark });
    }

    // Mini tangenti orizzontali sugli estremi relativi
    for (const z of zeros) {
      const yz = fn(z);
      if (!Number.isFinite(yz)) continue;
      const sx = topPane.toX(z), sy = topPane.toY(yz);
      ctx.save();
      ctx.strokeStyle = M.field;
      ctx.lineWidth = 1.8;
      ctx.globalAlpha = 0.72;
      ctx.beginPath();
      ctx.moveTo(sx - 18, sy);
      ctx.lineTo(sx + 18, sy);
      ctx.stroke();
      ctx.restore();
    }

    // Retta tangente luminosa (oppure due semirette su punto angoloso!)
    if (d0.ok && Number.isFinite(d0.d)) {
      drawPaneLine(ctx, topPane, x0, y0, d0.d, M.fy, { width: 2.5, alpha: 0.92, glow: true, dark: M.dark });
    } else if (d0.kind === 'corner' && Number.isFinite(d0.dL) && Number.isFinite(d0.dR)) {
      drawPaneRay(ctx, topPane, x0, y0, d0.dL, -1, M.field, { width: 2.2, alpha: 0.85, dash: [5, 4] });
      drawPaneRay(ctx, topPane, x0, y0, d0.dR, +1, M.pos, { width: 2.2, alpha: 0.85, dash: [5, 4] });
    } else if (d0.kind === 'vert') {
      drawPaneLine(ctx, topPane, x0, y0, Infinity, M.pos, { width: 2.0, alpha: 0.78, dash: [5, 4] });
    }

    // Triangolo incrementale (Δx giallo, Δy verde)
    if (showTri && Number.isFinite(y0) && Number.isFinite(y1) && Math.abs(effH) > 0.015) {
      const [ax, ay] = topPane.toS(x0, y0);
      const [bx, by] = topPane.toS(x1, y1);
      const [cx, cy] = [bx, ay];

      ctx.save();
      ctx.fillStyle = M.vec.acc;
      ctx.globalAlpha = M.dark ? 0.11 : 0.12;
      ctx.beginPath();
      ctx.moveTo(ax, ay); ctx.lineTo(cx, cy); ctx.lineTo(bx, by); ctx.closePath();
      ctx.fill();
      ctx.restore();

      // Lato Δx = h (giallo)
      ctx.save();
      ctx.strokeStyle = M.vec.acc;
      ctx.lineWidth = 2.6;
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(cx, cy); ctx.stroke();
      // Lato Δy (verde)
      ctx.strokeStyle = M.fy;
      ctx.lineWidth = 2.6;
      ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(bx, by); ctx.stroke();
      // Simbolino angolo retto
      const sxDir = effH >= 0 ? -1 : 1;
      const syDir = y1 >= y0 ? -1 : 1;
      if (Math.abs(cx - ax) > 14 && Math.abs(by - cy) > 14) {
        ctx.strokeStyle = M.muted;
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(cx + sxDir * 8, cy);
        ctx.lineTo(cx + sxDir * 8, cy + syDir * 8);
        ctx.lineTo(cx, cy + syDir * 8);
        ctx.stroke();
      }
      ctx.restore();

      if (Math.abs(cx - ax) > 36) {
        tex(P, (ax + cx) * 0.5, ay + (y1 >= y0 ? 15 : -15), `h = ${tn(effH, 2)}`, { size: 10.6, color: M.vec.acc, halo: M.bg });
      }
      if (Math.abs(by - cy) > 26) {
        const dyTex = `\\Delta y = ${tn(y1 - y0, 2)}`;
        const estW = 62;
        let dyAlign = effH >= 0 ? 'left' : 'right';
        if (dyAlign === 'left' && cx + 8 + estW > topPane.x + topPane.w - 6) dyAlign = 'right';
        else if (dyAlign === 'right' && cx - 8 - estW < topPane.x + 6) dyAlign = 'left';
        const dyX = dyAlign === 'left' ? cx + 8 : cx - 8;
        tex(P, dyX, (cy + by) * 0.5, dyTex, { size: 10.6, color: M.fy, align: dyAlign, halo: M.bg });
      }
    }

    // Retta secante tratteggiata oro
    if (Number.isFinite(mSec) && Math.abs(effH) > 0.012) {
      drawPaneLine(ctx, topPane, x0, y0, mSec, M.field, { width: 2.0, alpha: 0.90, dash: [7, 5] });
    }

    // Pallini sugli estremi relativi
    for (const z of zeros) {
      const yz = fn(z);
      if (Number.isFinite(yz)) drawDotS(ctx, M, topPane.toX(z), topPane.toY(yz), M.field, 4.6, { halo: true });
    }

    // Maniglie x0 e x0 + h sulla curva
    if (Number.isFinite(y1) && Math.abs(effH) > 0.01) {
      const [hpx, hpy] = topPane.toS(x1, y1);
      const actH = hoverKind === 'x0h' || dragKind === 'x0h';
      drawDotS(ctx, M, hpx, hpy, M.field, 5.8, { active: actH, halo: true });
      HIT.x0h = { x: hpx, y: hpy };
    } else {
      HIT.x0h = null;
    }

    if (Number.isFinite(y0)) {
      const [p0x, p0y] = topPane.toS(x0, y0);
      const act0 = hoverKind === 'x0' || dragKind === 'x0';
      drawDotS(ctx, M, p0x, p0y, M.vec.acc, 6.4, { active: act0, halo: true });
      HIT.x0 = { x: p0x, y: p0y };
    } else {
      HIT.x0 = null;
    }
  });

  // === PIANO INFERIORE: Funzione derivata f'(x) ===
  botPane.clip(ctx, () => {
    if (cf.ok) {
      const dSegs = sampleDerivCurve(fn, x => numDeriv(fn, x), topB.xmin, topB.xmax, botPane.ymin, botPane.ymax, { n: 260, jumpTol: 1.4 });
      drawPaneSegs(ctx, botPane, dSegs, M.fy, { width: 2.5, alpha: showTrace && (st?.trace?.length ?? 0) > 2 ? 0.58 : 0.94, glow: true, dark: M.dark });
    }

    // Scia dipinta mentre si muove x0
    if (showTrace && st?.trace && st.trace.length >= 2) {
      // Disegna solo i segmenti vicini (evita salti su punti angolosi)
      const segs = [];
      let cur = [st.trace[0]];
      for (let i = 1; i < st.trace.length; i++) {
        const prev = st.trace[i - 1], pt = st.trace[i];
        if (Math.abs(pt[0] - prev[0]) > 0.25 || Math.abs(pt[1] - prev[1]) > 1.8) {
          if (cur.length >= 2) segs.push(cur);
          cur = [pt];
        } else {
          cur.push(pt);
        }
      }
      if (cur.length >= 2) segs.push(cur);
      drawPaneSegs(ctx, botPane, segs, M.vec.acc, { width: 2.8, alpha: 0.95, glow: true, dark: M.dark });
    }

    // Zeri di f'(x) evidenziati in oro
    for (const z of zeros) {
      drawDotS(ctx, M, botPane.toX(z), botPane.toY(0), M.field, 5.2, { halo: true });
    }

    // Punto live (x0, f'(x0)) oppure due pallini vuoti per derivate laterali!
    if (d0.ok && Number.isFinite(d0.d)) {
      const [dx, dy] = botPane.toS(x0, d0.d);
      drawDotS(ctx, M, dx, dy, M.fy, 6.0, { halo: true });
      const nearRight = dx > botPane.x + botPane.w - 135;
      const lblY = clamp(dy + (Math.abs(dy - botPane.toY(0)) < 24 ? 18 : -16), botPane.y + 18, botPane.y + botPane.h - 16);
      const lblX = nearRight ? dx - 14 : dx + 14;
      const lbl = `f'(${tn(x0, 2)}) = ${tn(d0.d, 2)}`;
      const lw = texWidth(P, lbl, 10.8) + 12;
      const lcx = nearRight ? lblX - lw * 0.5 + 4 : lblX + lw * 0.5 - 4;
      drawBadge(ctx, M, lcx, lblY, lw, 21, M.fy, 0.88);
      tex(P, lcx, lblY + 0.5, lbl, { size: 10.8, color: M.fy, halo: null });
    } else if (d0.kind === 'corner') {
      if (Number.isFinite(d0.dL)) drawHollowDotS(ctx, M, botPane.toX(x0), botPane.toY(d0.dL), M.field, 5.6, 2.3);
      if (Number.isFinite(d0.dR)) drawHollowDotS(ctx, M, botPane.toX(x0), botPane.toY(d0.dR), M.pos, 5.6, 2.3);
    }
  });

  // Pillole trascinabili sull'asse x del piano superiore (x0 e x0+h ≥ 44 px)
  const axisY = clamp(topPane.toY(0) + 22, topPane.y + 24, topPane.y + topPane.h - 14);
  const p0ax = clamp(topPane.toX(x0), topPane.x + 24, topPane.x + topPane.w - 24);
  drawPill(P, M, p0ax, axisY, 'x_0', M.vec.acc, M.dark ? '#111' : '#fff', hoverKind === 'x0' || dragKind === 'x0');
  if (HIT.x0) HIT.x0.axY = axisY;
  if (Math.abs(effH) > 0.08 && Number.isFinite(y1)) {
    const p1ax = clamp(topPane.toX(x1), topPane.x + 28, topPane.x + topPane.w - 28);
    const sameSide = Math.abs(p1ax - p0ax) < 52;
    const hPillY = sameSide ? clamp(axisY + 24, topPane.y + 26, topPane.y + topPane.h - 12) : axisY;
    drawPill(P, M, p1ax, hPillY, 'x_0+h', M.field, M.dark ? '#111' : '#fff', hoverKind === 'x0h' || dragKind === 'x0h');
    if (HIT.x0h) HIT.x0h.axY = hPillY;
  }

  // Etichetta rapida funzione nel piano superiore
  const fTex = cf.ok ? `f(x) = ${exprToTex(p.exprF)}` : '\\text{Espressione non valida}';
  tex(P, topPane.x + topPane.w - 14, topPane.y + 18, fTex, { size: 11.8, color: cf.ok ? M.neg : M.pos, align: 'right', halo: M.bg });

  // Badge superiore live
  let badgeTex, badgeCol;
  if (!cf.ok) {
    badgeTex = `✗\\ \\text{Errore in } f(x)`;
    badgeCol = M.pos;
  } else if (d0.ok) {
    const close = Math.abs(effH) <= 0.16;
    badgeCol = close ? M.fy : M.field;
    badgeTex = cam.w <= 680
      ? `m_{\\text{sec}}=${tn(mSec, 2)}\\ \\to\\ f'(${tn(x0, 1)})=${tn(d0.d, 2)}`
      : `m_{\\text{sec}} = ${tn(mSec, 3)}\\quad \\to \\quad f'(${tn(x0, 2)}) = ${tn(d0.d, 3)}`;
  } else if (d0.kind === 'corner') {
    badgeCol = M.pos;
    badgeTex = cam.w <= 680
      ? `\\text{Angoloso: } f'_-=${tn(d0.dL, 1)} \\neq ${tn(d0.dR, 1)}=f'_+`
      : `\\text{Punto angoloso: } f'_- = ${tn(d0.dL, 2)} \\neq ${tn(d0.dR, 2)} = f'_+`;
  } else if (d0.kind === 'cusp') {
    badgeCol = M.pos;
    badgeTex = cam.w <= 680
      ? `\\text{Cuspide in } x_0=${tn(x0, 2)}`
      : `\\text{Cuspide in } x_0 = ${tn(x0, 2)} :\\ \\text{non derivabile}`;
  } else if (d0.kind === 'vert') {
    badgeCol = M.pos;
    badgeTex = cam.w <= 680
      ? `\\text{Tang. verticale in } x_0=${tn(x0, 2)}`
      : `\\text{Tangente verticale in } x_0 = ${tn(x0, 2)}`;
  } else {
    badgeCol = M.muted;
    badgeTex = `\\text{Punto fuori dal dominio di } f`;
  }
  drawTopBadge(P, M, badgeTex, badgeCol, badgeCol);
}

/* ================= Scenario 2: Microscopio 1× → 40× ================= */

function drawMicroscope(P, M, st, p) {
  const { ctx, cam } = P;
  const cf = getCompiledF(p.exprF);
  const fn = cf.ok ? cf.fn : (() => NaN);
  const topB = getTopBounds(p.exprF, fn);
  const showGrid = isGrid2d() && p.grid !== false;
  const showTan = p.showTan !== false;

  const pad = cam.padFn?.() ?? { top: 70, right: 20, bottom: 72, left: 20 };
  const freeW = cam.w - pad.left - pad.right;
  const freeH = cam.h - pad.top - pad.bottom;

  const x0 = clamp(p.x0 ?? 0, topB.xmin + 0.05, topB.xmax - 0.05);
  const d0 = analyzeDeriv(fn, x0);
  const y0 = Number.isFinite(d0.y) ? d0.y : 0;
  const zoom = activeZoom(st, p);

  const isMob = cam.w <= 680;
  // Finestra del microscopio centrata su (x0, f(x0))
  const halfBaseX = 1.85;
  const halfX = halfBaseX / zoom;
  const mainX = isMob ? 10 : pad.left + 14;
  const mainY = isMob ? ((isMobileSheet() ? Math.max(60, pad.top) : mobileTopClear(cam, pad.top)) + 36) : pad.top + 56;
  const mainW = isMob ? cam.w - 20 : Math.max(240, freeW - 28);
  const mainH = isMob ? Math.max(150, cam.h - mainY - pad.bottom - 6) : Math.max(240, freeH - 64);
  // Mantiene proporzione 1:1 tra x e y nel microscopio per percepire la vera pendenza!
  const halfY = halfX * (mainH / mainW);

  const microPane = makePane(mainX, mainY, mainW, mainH, x0 - halfX, x0 + halfX, y0 - halfY, y0 + halfY);
  LAYOUT.top = null;
  LAYOUT.bot = null;
  LAYOUT.micro = microPane;
  LAYOUT.lagrange = false;
  HIT.x0 = HIT.x0h = HIT.a = HIT.b = null;

  drawPaneFrame(ctx, M, microPane, showGrid);
  drawPaneAxes(P, M, microPane, { xLabel: 'x', yLabel: 'y', showXLabels: true });

  microPane.clip(ctx, () => {
    // Cerchio/mirino della lente (atmosfera *Essence of Calculus*)
    const cx = microPane.toX(x0);
    const cy = microPane.toY(y0);
    const lensR = Math.min(mainW, mainH) * 0.44;
    ctx.save();
    const g = ctx.createRadialGradient(cx, cy, lensR * 0.55, cx, cy, lensR * 1.12);
    g.addColorStop(0, M.dark ? 'rgba(92,208,179,0.03)' : 'rgba(18,135,108,0.03)');
    g.addColorStop(1, M.dark ? 'rgba(11,11,13,0.42)' : 'rgba(246,243,234,0.38)');
    ctx.fillStyle = g;
    ctx.fillRect(mainX, mainY, mainW, mainH);

    // Anello della lente centrato su (x0, f(x0))
    ctx.strokeStyle = d0.ok ? M.fy : M.pos;
    ctx.globalAlpha = 0.28;
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.arc(cx, cy, lensR, 0, Math.PI * 2);
    ctx.stroke();

    // Croce tenue al centro
    ctx.globalAlpha = 0.18;
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(cx - lensR, cy); ctx.lineTo(cx + lensR, cy);
    ctx.moveTo(cx, cy - lensR); ctx.lineTo(cx, cy + lensR);
    ctx.stroke();
    ctx.restore();

    // Retta tangente o semirette laterali per confronto
    if (showTan && cf.ok && Number.isFinite(d0.y)) {
      if (d0.ok && Number.isFinite(d0.d)) {
        drawPaneLine(ctx, microPane, x0, y0, d0.d, M.fy, { width: 2.2, alpha: 0.72, dash: [7, 5] });
      } else if (d0.kind === 'corner') {
        drawPaneRay(ctx, microPane, x0, y0, d0.dL, -1, M.field, { width: 2.4, alpha: 0.85, dash: [6, 4] });
        drawPaneRay(ctx, microPane, x0, y0, d0.dR, +1, M.pos, { width: 2.4, alpha: 0.85, dash: [6, 4] });
      } else if (d0.kind === 'vert') {
        drawPaneLine(ctx, microPane, x0, y0, Infinity, M.pos, { width: 2.2, alpha: 0.82, dash: [6, 4] });
      }
    }

    // Curva ingrandita ad alta risoluzione
    if (cf.ok) {
      const segs = sampleCurve(fn, microPane.xmin, microPane.xmax, microPane.ymin, microPane.ymax, { samples: 340, maxDepth: 4 });
      drawPaneSegs(ctx, microPane, segs, M.neg, { width: 3.3, alpha: 0.98, glow: true, dark: M.dark });
    }

    // Punto focale al centro della lente
    if (Number.isFinite(d0.y)) {
      drawDotS(ctx, M, cx, cy, d0.ok ? M.vec.acc : M.pos, 6.2, { halo: true });
    }
  });

  // Mini-mappa di contesto 1× nell'angolo in alto a sinistra
  const miniW = isMob ? (mainH < 240 ? 86 : 108) : (freeW < 620 ? 136 : 168);
  const miniH = Math.round(miniW * 0.68);
  const miniX = mainX + 12;
  const miniY = mainY + 12;
  const miniPane = makePane(miniX, miniY, miniW, miniH, topB.xmin, topB.xmax, topB.ymin, topB.ymax);
  LAYOUT.mini = miniPane;
  HIT.micro = { x: miniX, y: miniY, w: miniW, h: miniH };

  ctx.save();
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(miniX, miniY, miniW, miniH, 9);
  else ctx.rect(miniX, miniY, miniW, miniH);
  ctx.fillStyle = M.dark ? 'rgba(13, 14, 18, 0.92)' : 'rgba(250, 247, 240, 0.94)';
  ctx.fill();
  ctx.strokeStyle = M.dark ? 'rgba(255,255,255,0.22)' : 'rgba(35,33,28,0.22)';
  ctx.lineWidth = 1.25;
  ctx.stroke();
  ctx.restore();

  miniPane.clip(ctx, () => {
    // Mini assi
    ctx.save();
    ctx.strokeStyle = M.muted;
    ctx.globalAlpha = 0.36;
    ctx.lineWidth = 1;
    ctx.beginPath();
    if (miniPane.ymin <= 0 && miniPane.ymax >= 0) {
      ctx.moveTo(miniX, miniPane.toY(0)); ctx.lineTo(miniX + miniW, miniPane.toY(0));
    }
    if (miniPane.xmin <= 0 && miniPane.xmax >= 0) {
      ctx.moveTo(miniPane.toX(0), miniY); ctx.lineTo(miniPane.toX(0), miniY + miniH);
    }
    ctx.stroke();
    ctx.restore();

    if (cf.ok) {
      const mSegs = sampleCurve(fn, topB.xmin, topB.xmax, topB.ymin, topB.ymax, { samples: 120 });
      drawPaneSegs(ctx, miniPane, mSegs, M.neg, { width: 1.9, alpha: 0.9 });
    }
    // Finestra dello zoom disegnata sulla mini-mappa
    const rx0 = miniPane.toX(microPane.xmin), rx1 = miniPane.toX(microPane.xmax);
    const ry0 = miniPane.toY(microPane.ymax), ry1 = miniPane.toY(microPane.ymin);
    const rw = Math.max(8, rx1 - rx0), rh = Math.max(8, ry1 - ry0);
    const rcx = 0.5 * (rx0 + rx1), rcy = 0.5 * (ry0 + ry1);
    ctx.save();
    ctx.strokeStyle = d0.ok ? M.fy : M.pos;
    ctx.lineWidth = 1.6;
    ctx.strokeRect(rcx - rw * 0.5, rcy - rh * 0.5, rw, rh);
    ctx.restore();
    drawDotS(ctx, M, miniPane.toX(x0), miniPane.toY(y0), d0.ok ? M.vec.acc : M.pos, 3.8);
  });
  tex(P, miniX + miniW * 0.5, miniY + miniH + 12, '\\text{Panoramica } 1\\times', { size: 9.8, color: M.muted, halo: M.bg });

  // Badge zoom nell'angolo in alto a destra del microscopio
  const zTex = `\\text{Zoom } ${tn(zoom, zoom >= 10 ? 0 : 1)}\\times`;
  drawBadge(ctx, M, mainX + mainW - 64, mainY + 22, 108, 28, d0.ok ? M.fy : M.pos, 0.92);
  tex(P, mainX + mainW - 64, mainY + 22.5, zTex, { size: 11.6, color: d0.ok ? M.fy : M.pos, halo: null });

  // Etichetta esito linearità locale in basso a destra
  let footTex = '';
  let footCol = M.fy;
  if (d0.ok) {
    footTex = `\\text{Linearità locale: } f(x) \\approx f(x_0) + ${tn(d0.d, 2)}(x - x_0)`;
  } else if (d0.kind === 'corner') {
    footCol = M.pos;
    footTex = `f'_-(${tn(x0, 2)}) = ${tn(d0.dL, 2)} \\neq ${tn(d0.dR, 2)} = f'_+(${tn(x0, 2)})`;
  } else if (d0.kind === 'cusp') {
    footCol = M.pos;
    footTex = `\\text{Cuspide: pendenze } \\mp\\infty \\text{ opposte}`;
  } else if (d0.kind === 'vert') {
    footCol = M.pos;
    footTex = `\\text{Tangente verticale: } |f'| \\to +\\infty`;
  }
  if (footTex) {
    let fSize = isMob ? 10.0 : 11.4;
    let ftw = texWidth(P, footTex, fSize);
    const maxFW = mainW - 24;
    if (isMob && ftw > maxFW - 14) {
      fSize = Math.max(8.4, fSize * (maxFW - 14) / ftw);
      ftw = texWidth(P, footTex, fSize);
    }
    const fw = clamp(ftw + 16, 80, maxFW);
    const fcx = clamp(mainX + mainW - 12 - fw * 0.5, mainX + 8 + fw * 0.5, mainX + mainW - 8 - fw * 0.5);
    const fcy = mainY + mainH - 22;
    drawBadge(ctx, M, fcx, fcy, fw, 24, footCol, 0.90);
    tex(P, fcx, fcy + 0.5, footTex, { size: fSize, color: footCol, halo: null });
  }

  // Badge superiore
  let badgeTex, badgeCol;
  if (!cf.ok) {
    badgeTex = `✗\\ \\text{Errore in } f(x)`;
    badgeCol = M.pos;
  } else if (d0.ok) {
    badgeCol = M.fy;
    badgeTex = isMob
      ? (zoom >= 8 ? `✓\\ \\text{Lineare! } f'=${tn(d0.d, 2)}` : `\\text{Zoom } ${tn(zoom, 1)}\\times\\ \\text{(linearità)}`)
      : (zoom >= 8
        ? `✓\\ \\text{La curva si raddrizza nella tangente! (} f' = ${tn(d0.d, 3)} \\text{)}`
        : `\\text{Ingrandisci } (${tn(zoom, 1)}\\times) \\text{ per verificare la linearità locale}`);
  } else if (d0.kind === 'corner') {
    badgeCol = M.pos;
    badgeTex = isMob
      ? `✗\\ \\text{Angoloso: non liscio a } 40\\times`
      : `✗\\ \\text{Punto angoloso: lo spigolo resta spezzato anche a } 40\\times!`;
  } else if (d0.kind === 'cusp') {
    badgeCol = M.pos;
    badgeTex = isMob
      ? `✗\\ \\text{Cuspide: non derivabile}`
      : `✗\\ \\text{Cuspide: non derivabile a nessun ingrandimento!}`;
  } else {
    badgeCol = M.pos;
    badgeTex = `✗\\ \\text{Non derivabile in } x_0 = ${tn(x0, 2)}`;
  }
  drawTopBadge(P, M, badgeTex, badgeCol, badgeCol);
}

/* ================= Scenario 3: Rolle e Lagrange ================= */

function drawLagrange(P, M, st, p) {
  const { ctx, cam } = P;
  const b = cam.bounds();
  const cf = getCompiledF(p.exprF);
  const fn = cf.ok ? cf.fn : (() => NaN);
  const showProj = p.showProj !== false;

  LAYOUT.top = LAYOUT.bot = LAYOUT.micro = LAYOUT.mini = null;
  LAYOUT.lagrange = true;
  HIT.x0 = HIT.x0h = HIT.micro = null;

  if (isGrid2d() && p.grid !== false) drawPlaneGrid(ctx, cam, M);
  drawPlaneAxes(P, M, { unit: '', xLabel: 'x', yLabel: 'y' });

  let a = clamp(p.a ?? -1.5, b.x0 + 0.15, b.x1 - 0.35);
  let bEnd = clamp(p.b ?? 1.8, a + 0.25, b.x1 - 0.15);
  const res = cf.ok ? analyzeLagrange(fn, a, bEnd) : { valid: false, reason: 'undef', cs: [], mAB: NaN, fa: NaN, fb: NaN, isRolle: false };

  // Fascia verticale [a, b]
  const [sxA, syTop] = P.S(a, b.y1);
  const [sxB, syBot] = P.S(bEnd, b.y0);
  ctx.save();
  ctx.fillStyle = res.valid ? M.vec.acc : M.pos;
  ctx.globalAlpha = M.dark ? 0.08 : 0.07;
  ctx.fillRect(sxA, syTop, sxB - sxA, syBot - syTop);
  ctx.restore();

  const drawDashedW = (x0, y0, x1, y1, col, al = 0.65, dash = [5, 5], w = 1.4) => {
    const [p0, q0] = P.S(x0, y0), [p1, q1] = P.S(x1, y1);
    ctx.save();
    ctx.strokeStyle = col;
    ctx.globalAlpha = al;
    ctx.lineWidth = w;
    ctx.setLineDash(dash);
    ctx.beginPath(); ctx.moveTo(p0, q0); ctx.lineTo(p1, q1); ctx.stroke();
    ctx.restore();
  };

  if (showProj) {
    drawDashedW(a, b.y0, a, b.y1, M.vec.acc, 0.35, [4, 5], 1.2);
    drawDashedW(bEnd, b.y0, bEnd, b.y1, M.vec.acc, 0.35, [4, 5], 1.2);
  }

  // Curva esterna attenuata e curva su [a, b] luminosa
  if (cf.ok) {
    const fullSegs = sampleCurve(fn, b.x0, b.x1, b.y0, b.y1, { samples: 280 });
    const inSegs = sampleCurve(fn, a, bEnd, b.y0, b.y1, { samples: 220 });
    const traceWorld = (segs, col, lw, al, glow) => {
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      const path = () => {
        ctx.beginPath();
        for (const s of segs) {
          if (s.length < 2) continue;
          const [p0, q0] = P.S(s[0][0], s[0][1]);
          ctx.moveTo(p0, q0);
          for (let i = 1; i < s.length; i++) {
            const [pi, qi] = P.S(s[i][0], s[i][1]);
            ctx.lineTo(pi, qi);
          }
        }
      };
      if (M.dark && glow) {
        path(); ctx.strokeStyle = col; ctx.globalAlpha = al * 0.22; ctx.lineWidth = lw + 5.5; ctx.stroke();
      }
      path(); ctx.strokeStyle = col; ctx.globalAlpha = al; ctx.lineWidth = lw; ctx.stroke();
      ctx.restore();
    };
    traceWorld(fullSegs, M.neg, 2.0, 0.38, false);
    traceWorld(inSegs, M.neg, 3.2, 0.98, true);
  }

  // Corda secante AB (oro)
  if (Number.isFinite(res.fa) && Number.isFinite(res.fb)) {
    const drawLineW = (x0, y0, m, col, lw, al, dash = null) => {
      const xa = b.x0 - 1, xb = b.x1 + 1;
      const [p0, q0] = P.S(xa, y0 + m * (xa - x0));
      const [p1, q1] = P.S(xb, y0 + m * (xb - x0));
      ctx.save();
      ctx.strokeStyle = col;
      ctx.globalAlpha = al;
      ctx.lineWidth = lw;
      if (dash) ctx.setLineDash(dash);
      ctx.beginPath(); ctx.moveTo(p0, q0); ctx.lineTo(p1, q1); ctx.stroke();
      ctx.restore();
    };

    // Linea estesa tratteggiata + segmento AB pieno
    drawLineW(a, res.fa, res.mAB, M.field, 1.5, 0.42, [6, 5]);
    const [axS, ayS] = P.S(a, res.fa);
    const [bxS, byS] = P.S(bEnd, res.fb);
    ctx.save();
    ctx.strokeStyle = M.field;
    ctx.lineWidth = 2.8;
    ctx.beginPath(); ctx.moveTo(axS, ayS); ctx.lineTo(bxS, byS); ctx.stroke();
    ctx.restore();

    // Punti c e rette tangenti parallele alla corda
    if (res.valid && res.cs.length) {
      const shift = activeLagrangeShift(st, p);
      // Linea parallela che trasla dolcemente dalla corda AB verso il primo punto c con ▶ Play
      if (shift > 0.005 && shift < 0.995) {
        const c0 = res.cs[0];
        const yc0 = fn(c0);
        const yCordAtC = res.fa + res.mAB * (c0 - a);
        const yAnim = yCordAtC + (yc0 - yCordAtC) * shift;
        drawLineW(c0, yAnim, res.mAB, M.fy, 2.8, 0.92);
      }

      for (let i = 0; i < res.cs.length; i++) {
        const c = res.cs[i];
        const yc = fn(c);
        if (!Number.isFinite(yc)) continue;
        drawLineW(c, yc, res.mAB, M.fy, 2.4, 0.92);
        if (showProj) drawDashedW(c, 0, c, yc, M.fy, 0.65, [4, 4], 1.4);
        const [cxS, cyS] = P.S(c, yc);
        drawDotS(ctx, M, cxS, cyS, M.fy, 6.4, { halo: true });
        drawDotS(ctx, M, cxS, P.S(c, 0)[1], M.fy, 4.8);
        const lab = res.cs.length > 1 ? `c_{${i + 1}}=${tn(c, 2)}` : `c=${tn(c, 2)}`;
        tex(P, cxS, cyS + (yc >= res.fa + res.mAB * (c - a) ? -18 : 20), lab, { size: 11.4, color: M.fy, halo: M.bg });
      }
    }

    // Punto di non derivabilità / discontinuità che invalida il teorema
    if (!res.valid && res.badX != null) {
      const by = fn(res.badX);
      if (Number.isFinite(by)) {
        const [kx, ky] = P.S(res.badX, by);
        drawHollowDotS(ctx, M, kx, ky, M.pos, 8.2, 2.6);
        tex(P, kx, ky - 20, '\\text{ipotesi violata!}', { size: 11.0, color: M.pos, halo: M.bg });
      }
    }

    // Punti A e B sulla curva
    drawDotS(ctx, M, axS, ayS, M.vec.acc, 6.2, { active: hoverKind === 'a' || dragKind === 'a', halo: true });
    drawDotS(ctx, M, bxS, byS, M.vec.acc, 6.2, { active: hoverKind === 'b' || dragKind === 'b', halo: true });
    tex(P, axS - 10, ayS - 14, 'A', { size: 12.2, color: M.vec.acc, align: 'right', halo: M.bg });
    tex(P, bxS + 10, byS - 14, 'B', { size: 12.2, color: M.vec.acc, align: 'left', halo: M.bg });
  }

  // Maniglie trascinabili a e b sull'asse x
  const [haX, haY] = P.S(a, 0);
  const [hbX, hbY] = P.S(bEnd, 0);
  HIT.a = { x: haX, y: haY, cx: Number.isFinite(res.fa) ? P.S(a, res.fa)[0] : haX, cy: Number.isFinite(res.fa) ? P.S(a, res.fa)[1] : haY };
  HIT.b = { x: hbX, y: hbY, cx: Number.isFinite(res.fb) ? P.S(bEnd, res.fb)[0] : hbX, cy: Number.isFinite(res.fb) ? P.S(bEnd, res.fb)[1] : hbY };
  const aAct = hoverKind === 'a' || dragKind === 'a';
  const bAct = hoverKind === 'b' || dragKind === 'b';
  drawDotS(ctx, M, haX, haY, M.vec.acc, 5.4, { active: aAct });
  drawDotS(ctx, M, hbX, hbY, M.vec.acc, 5.4, { active: bAct });
  const padL = cam.padFn?.() ?? { top: 76, right: 20, bottom: 72 };
  const pMinY = cam.w <= 680 ? ((isMobileSheet() ? Math.max(60, padL.top) : mobileTopClear(cam, padL.top)) + 44) : 90;
  const pMaxY = cam.w <= 680 ? (cam.h - padL.bottom - 16) : (cam.h - 28);
  drawPill(P, M, clamp(haX, 24, cam.w - 24), clamp(haY + 24, pMinY, Math.max(pMinY, pMaxY)), 'a', M.vec.acc, M.dark ? '#111' : '#fff', aAct);
  drawPill(P, M, clamp(hbX, 24, cam.w - 24), clamp(hbY + 24, pMinY, Math.max(pMinY, pMaxY)), 'b', M.vec.acc, M.dark ? '#111' : '#fff', bAct);

  // Badge superiore: distingue Rolle vs Lagrange vs ipotesi violata
  let badgeTex, badgeCol;
  if (!cf.ok) {
    badgeTex = `✗\\ \\text{Errore in } f(x)`;
    badgeCol = M.pos;
  } else if (!res.valid) {
    badgeCol = M.pos;
    badgeTex = cam.w <= 680
      ? (res.reason === 'discont' ? `✗\\ \\text{Discontinuità in } (${tn(a, 1)},${tn(bEnd, 1)})` : `✗\\ \\text{Non deriv. in } x\\approx${tn(res.badX, 2)}`)
      : (res.reason === 'discont'
        ? `✗\\ \\text{Discontinuità in } (${tn(a, 1)}, ${tn(bEnd, 1)}): \\text{ il teorema non si applica}`
        : `✗\\ \\text{Non derivabile in } x \\approx ${tn(res.badX, 2)} : \\text{ ipotesi violata}`);
  } else if (res.isRolle) {
    badgeCol = M.fy;
    badgeTex = cam.w <= 680
      ? `✓\\ \\text{Rolle: } f(a)=f(b),\\ f'(c)=0`
      : `✓\\ \\text{Teorema di Rolle: } f(a) = f(b) \\text{ e } f'(c) = 0`;
  } else {
    badgeCol = M.fy;
    const cList = res.cs.slice(0, 2).map(c => tn(c, 2)).join(',\\, ');
    badgeTex = `✓\\ \\text{Lagrange: } f'(${cList || 'c'}) = m_{AB} = ${tn(res.mAB, 3)}`;
  }
  drawTopBadge(P, M, badgeTex, badgeCol, badgeCol);

  const pad = cam.padFn?.() ?? { right: 20, bottom: 72 };
  tex(P, cam.w - pad.right - 16, cam.h - pad.bottom - 14, cf.ok ? `f(x) = ${exprToTex(p.exprF)}` : '', { size: 12.2, color: M.neg, align: 'right', halo: M.bg });
}

/* ================= Scenario 4: Derivata seconda f'', concavità e flessi ================= */

function drawConcavity(P, M, st, p) {
  const { ctx, cam } = P;
  const cf = getCompiledF(p.exprF);
  const fn = cf.ok ? cf.fn : (() => NaN);
  const topB = getTopBounds(p.exprF, fn);
  const lay = computeDualLayout(cam);
  const showGrid = isGrid2d() && p.grid !== false;
  const showTan = p.showTan !== false;
  const showZeros = p.showZeros !== false;
  const showProj = p.showProj !== false;

  const topPane = makePane(lay.x, lay.topY, lay.w, lay.topH, topB.xmin, topB.xmax, topB.ymin, topB.ymax);
  const d1Range = computeAutoY(x => numDeriv(fn, x), topB.xmin, topB.xmax, { fallback: [-4, 4], includeZero: true, padFrac: 0.2, cap: 12 });
  const d2Range = computeAutoY(x => numDeriv2(fn, x), topB.xmin, topB.xmax, { fallback: [-4, 4], includeZero: true, padFrac: 0.2, cap: 14 });
  const botMin = Math.min(d1Range.ymin, d2Range.ymin);
  const botMax = Math.max(d1Range.ymax, d2Range.ymax);
  const botPane = makePane(lay.x, lay.botY, lay.w, lay.botH, topB.xmin, topB.xmax, botMin, botMax);

  LAYOUT.top = topPane;
  LAYOUT.bot = botPane;
  LAYOUT.micro = LAYOUT.mini = null;
  LAYOUT.lagrange = false;
  HIT.x0h = HIT.a = HIT.b = HIT.micro = null;

  const x0 = clamp(activeX0(st, p), topB.xmin + 0.05, topB.xmax - 0.05);
  const d0 = analyzeDeriv(fn, x0);
  const y0 = d0.y;
  const d20 = cf.ok ? numDeriv2(fn, x0) : NaN;
  const infls = showZeros && cf.ok ? findInflections(fn, topB.xmin, topB.xmax) : [];

  drawPaneFrame(ctx, M, topPane, showGrid);
  drawPaneFrame(ctx, M, botPane, showGrid);
  drawPaneAxes(P, M, topPane, { xLabel: 'x', yLabel: 'f(x)', yColor: M.text, showXLabels: true });
  drawPaneAxes(P, M, botPane, { xLabel: 'x', yLabel: "f'(x),\\, f''(x)", yColor: M.vec.acc, showXLabels: true });

  // Guide verticali sincronizzate
  if (showProj) {
    const sx0 = topPane.toX(x0);
    ctx.save();
    ctx.strokeStyle = M.vec.acc;
    ctx.globalAlpha = 0.45;
    ctx.lineWidth = 1.4;
    ctx.setLineDash([4, 4]);
    ctx.beginPath(); ctx.moveTo(sx0, topPane.y + 4); ctx.lineTo(sx0, botPane.y + botPane.h - 4); ctx.stroke();
    ctx.restore();
    for (const xf of infls) {
      const sxf = topPane.toX(xf);
      ctx.save();
      ctx.strokeStyle = M.field;
      ctx.globalAlpha = 0.30;
      ctx.lineWidth = 1.2;
      ctx.setLineDash([3, 5]);
      ctx.beginPath(); ctx.moveTo(sxf, topPane.y + 4); ctx.lineTo(sxf, botPane.y + botPane.h - 4); ctx.stroke();
      ctx.restore();
    }
  }

  // === PIANO SUPERIORE: f(x) colorata a tratti per concavità (verde = convessa f''>0, rosso = concava f''<0) ===
  topPane.clip(ctx, () => {
    if (cf.ok) {
      const N = 260;
      const posSegs = [], negSegs = [], flatSegs = [];
      let cur = [], curSign = 0;
      const flush = () => {
        if (cur.length >= 2) {
          if (curSign > 0) posSegs.push(cur);
          else if (curSign < 0) negSegs.push(cur);
          else flatSegs.push(cur);
        }
        cur = [];
      };
      for (let i = 0; i <= N; i++) {
        const x = topB.xmin + (i / N) * (topB.xmax - topB.xmin);
        const y = fn(x);
        if (!Number.isFinite(y) || Math.abs(y) > 40) { flush(); curSign = 0; continue; }
        const d2 = numDeriv2(fn, x);
        const sgn = !Number.isFinite(d2) ? 0 : d2 > 0.04 ? 1 : d2 < -0.04 ? -1 : 0;
        if (cur.length && sgn !== curSign) {
          cur.push([x, y]);
          flush();
          cur = [[x, y]];
          curSign = sgn;
        } else {
          cur.push([x, y]);
          curSign = sgn;
        }
      }
      flush();
      drawPaneSegs(ctx, topPane, flatSegs, M.neg, { width: 3.0, alpha: 0.92, glow: true, dark: M.dark });
      drawPaneSegs(ctx, topPane, posSegs, M.fy, { width: 3.3, alpha: 0.98, glow: true, dark: M.dark });
      drawPaneSegs(ctx, topPane, negSegs, M.pos, { width: 3.3, alpha: 0.98, glow: true, dark: M.dark });
    }

    // Tangente in x0 (si vede subito che sta SOTTO la curva convessa e SOPRA la concava!)
    if (showTan && d0.ok && Number.isFinite(d0.d)) {
      const tanCol = Number.isFinite(d20) ? (d20 > 0.04 ? M.fx : d20 < -0.04 ? M.field : M.neg) : M.neg;
      drawPaneLine(ctx, topPane, x0, y0, d0.d, tanCol, { width: 2.0, alpha: 0.85, dash: [6, 4] });
    }

    // Punti di flesso dorati
    for (const xf of infls) {
      const yf = fn(xf);
      if (!Number.isFinite(yf)) continue;
      const [fx, fy] = topPane.toS(xf, yf);
      drawDotS(ctx, M, fx, fy, M.vec.acc, 6.2, { halo: true });
      tex(P, fx, fy - 16, '\\text{flesso}', { size: 10.2, color: M.vec.acc, halo: M.bg });
    }

    // Maniglia x0
    if (Number.isFinite(y0)) {
      const [px0, py0] = topPane.toS(x0, y0);
      const act0 = hoverKind === 'x0' || dragKind === 'x0';
      drawDotS(ctx, M, px0, py0, Number.isFinite(d20) && d20 < -0.04 ? M.pos : M.fy, 6.4, { active: act0, halo: true });
      HIT.x0 = { x: px0, y: py0 };
    } else {
      HIT.x0 = null;
    }
  });

  // Pillola x0 sull'asse x superiore
  const axisY = clamp(topPane.toY(0) + 22, topPane.y + 24, topPane.y + topPane.h - 14);
  drawPill(P, M, clamp(topPane.toX(x0), topPane.x + 24, topPane.x + topPane.w - 24), axisY, 'x_0', M.vec.acc, M.dark ? '#111' : '#fff', hoverKind === 'x0' || dragKind === 'x0');
  if (HIT.x0) HIT.x0.axY = axisY;

  // === PIANO INFERIORE: f'(x) (blu tenue) e f''(x) (oro/ambra bold) ===
  botPane.clip(ctx, () => {
    if (cf.ok) {
      const d1Segs = sampleDerivCurve(fn, x => numDeriv(fn, x), topB.xmin, topB.xmax, botMin, botMax, { n: 220, jumpTol: 1.5 });
      const d2Segs = sampleDerivCurve(fn, x => numDeriv2(fn, x), topB.xmin, topB.xmax, botMin, botMax, { n: 220, jumpTol: 2.2 });
      drawPaneSegs(ctx, botPane, d1Segs, M.neg, { width: 1.9, alpha: 0.56, dash: [5, 4] });
      drawPaneSegs(ctx, botPane, d2Segs, M.vec.acc, { width: 2.6, alpha: 0.96, glow: true, dark: M.dark });
    }
    for (const xf of infls) {
      drawDotS(ctx, M, botPane.toX(xf), botPane.toY(0), M.vec.acc, 5.4, { halo: true });
    }
    if (Number.isFinite(d20)) {
      const [sx, sy] = botPane.toS(x0, d20);
      drawDotS(ctx, M, sx, sy, d20 > 0.04 ? M.fy : d20 < -0.04 ? M.pos : M.vec.acc, 5.8, { halo: true });
    }
  });

  // Mini legenda colori f' / f''
  tex(P, botPane.x + botPane.w - 14, botPane.y + 15, "f''(x)", { size: 11.2, color: M.vec.acc, align: 'right', halo: M.bg });
  tex(P, botPane.x + botPane.w - 64, botPane.y + 15, "f'(x)", { size: 10.6, color: M.neg, align: 'right', halo: M.bg });

  // Badge superiore
  let badgeTex, badgeCol;
  if (!cf.ok) {
    badgeTex = `✗\\ \\text{Errore in } f(x)`;
    badgeCol = M.pos;
  } else if (!Number.isFinite(d20)) {
    badgeTex = `\\text{Derivata seconda non definita in } x_0 = ${tn(x0, 2)}`;
    badgeCol = M.muted;
  } else if (d20 > 0.04) {
    badgeCol = M.fy;
    badgeTex = cam.w <= 680
      ? `f''(${tn(x0, 1)})=${tn(d20, 2)}>0\\ \\text{convessa}`
      : `f''(${tn(x0, 2)}) = ${tn(d20, 2)} > 0\\quad \\text{convessa (tangente sotto)}`;
  } else if (d20 < -0.04) {
    badgeCol = M.pos;
    badgeTex = cam.w <= 680
      ? `f''(${tn(x0, 1)})=${tn(d20, 2)}<0\\ \\text{concava}`
      : `f''(${tn(x0, 2)}) = ${tn(d20, 2)} < 0\\quad \\text{concava (tangente sopra)}`;
  } else {
    badgeCol = M.vec.acc;
    badgeTex = cam.w <= 680
      ? `f''(${tn(x0, 1)})\\approx 0\\ \\text{flesso}`
      : `f''(${tn(x0, 2)}) \\approx 0\\quad \\text{possibile punto di flesso}`;
  }
  drawTopBadge(P, M, badgeTex, badgeCol, badgeCol);

  // Legenda convessa/concava in basso a sinistra nel piano superiore (libera da formule chiave e dock)
  tex(P, topPane.x + 14, topPane.y + topPane.h - 14, '\\text{verde } f\'\'>0\\quad \\text{rosso } f\'\'<0', { size: 10.4, color: M.muted, align: 'left', halo: M.bg });
}

/* ================= Hit testing ================= */

function hitTest(sx, sy, p) {
  if (!p) return null;
  if (p.scene === 'tangent') {
    if (HIT.x0h) {
      const dCurve = Math.hypot(sx - HIT.x0h.x, sy - HIT.x0h.y);
      const dPill = HIT.x0h.axY != null ? Math.hypot(sx - HIT.x0h.x, sy - HIT.x0h.axY) : Infinity;
      if (Math.min(dCurve, dPill) <= 28) return 'x0h';
    }
    if (HIT.x0) {
      const dCurve = Math.hypot(sx - HIT.x0.x, sy - HIT.x0.y);
      const dPill = HIT.x0.axY != null ? Math.hypot(sx - HIT.x0.x, sy - HIT.x0.axY) : Infinity;
      if (Math.min(dCurve, dPill) <= 30) return 'x0';
    }
    // Toccare qualsiasi punto nel piano superiore sposta x0 direttamente
    if (LAYOUT.top && LAYOUT.top.contains(sx, sy)) return 'x0';
    if (LAYOUT.bot && LAYOUT.bot.contains(sx, sy)) return 'x0';
  }
  if (p.scene === 'concavity') {
    if (HIT.x0) {
      const dCurve = Math.hypot(sx - HIT.x0.x, sy - HIT.x0.y);
      const dPill = HIT.x0.axY != null ? Math.hypot(sx - HIT.x0.x, sy - HIT.x0.axY) : Infinity;
      if (Math.min(dCurve, dPill) <= 30) return 'x0';
    }
    if ((LAYOUT.top && LAYOUT.top.contains(sx, sy)) || (LAYOUT.bot && LAYOUT.bot.contains(sx, sy))) return 'x0';
  }
  if (p.scene === 'microscope') {
    if (HIT.micro && sx >= HIT.micro.x && sx <= HIT.micro.x + HIT.micro.w && sy >= HIT.micro.y && sy <= HIT.micro.y + HIT.micro.h) {
      return 'micro';
    }
    if (LAYOUT.micro && LAYOUT.micro.contains(sx, sy)) return 'microPan';
  }
  if (p.scene === 'lagrange') {
    const da = HIT.a ? Math.min(Math.hypot(sx - HIT.a.x, sy - HIT.a.y - 12), Math.hypot(sx - HIT.a.cx, sy - HIT.a.cy)) : Infinity;
    const db = HIT.b ? Math.min(Math.hypot(sx - HIT.b.x, sy - HIT.b.y - 12), Math.hypot(sx - HIT.b.cx, sy - HIT.b.cy)) : Infinity;
    if (da <= 32 || db <= 32) return da <= db ? 'a' : 'b';
  }
  return null;
}

/* ================= Esperimento esportato ================= */

export default {
  id: 'derivatives',
  title: 'Derivata e teoremi',
  subtitle: 'Secante → tangente, funzione f\'(x), microscopio, Rolle, Lagrange e concavità',
  timeUnit: '',

  params: [
    { key: 'scene', type: 'select', label: 'Scenario', value: 'tangent', refit: true, options: [
      { value: 'tangent', label: "Secante → Tangente & f'(x)" },
      { value: 'microscope', label: 'Microscopio: linearità locale' },
      { value: 'lagrange', label: 'Teoremi di Rolle e Lagrange' },
      { value: 'concavity', label: "Derivata seconda f''(x) e flessi" },
    ] },
    { key: 'exprF', type: 'text', label: 'f(x)', value: 'x^2', hidden: true, tune: true },
    { key: 'animMode', showIf: p => p.scene === 'tangent', type: 'select', label: 'Animazione Play', value: 'h', tune: true, options: [
      { value: 'h', label: 'Chiudi secante (h → 0)' },
      { value: 'sweep', label: "Spazza x₀ (dipingi f'(x))" },
    ] },
    { key: 'x0', showIf: p => p.scene !== 'lagrange', label: 'Punto x₀', short: 'x₀', unit: '', min: -4.0, max: 4.0, step: 0.02, value: 1.0, quick: true, tune: true },
    { key: 'h', showIf: p => p.scene === 'tangent', label: 'Incremento h', short: 'h', unit: '', min: -2.0, max: 2.0, step: 0.01, value: 1.2, quick: true, tune: true },
    { key: 'zoom', showIf: p => p.scene === 'microscope', label: 'Ingrandimento lente', short: 'zoom', unit: '×', min: 1, max: 40, step: 0.5, value: 1, quick: true, tune: true },
    { key: 'a', showIf: p => p.scene === 'lagrange', label: 'Estremo sinistro a', short: 'a', unit: '', min: -4.0, max: 3.5, step: 0.05, value: -1.5, quick: true, tune: true },
    { key: 'b', showIf: p => p.scene === 'lagrange', label: 'Estremo destro b', short: 'b', unit: '', min: -3.5, max: 4.0, step: 0.05, value: 1.8, quick: true, tune: true },
    { key: 'showTri', type: 'toggle', value: true, hidden: true, live: true },
    { key: 'showZeros', type: 'toggle', value: true, hidden: true, live: true },
    { key: 'showProj', type: 'toggle', value: true, hidden: true, live: true },
    { key: 'showTrace', type: 'toggle', value: true, hidden: true, live: true },
    { key: 'showTan', type: 'toggle', value: true, hidden: true, live: true },
    { key: 'grid', type: 'toggle', value: true, hidden: true, live: true },
  ],

  toggles() {
    const p = () => curParams ?? {};
    return [
      { key: 'showTri', label: 'Triangolo incrementale Δx, Δy', short: 'Triangolo', icon: 'comp',
        showIf: q => q.scene === 'tangent', get: () => p().showTri !== false, set: v => { if (curParams) curParams.showTri = v; } },
      { key: 'showZeros', label: 'Evidenzia zeri / flessi', short: 'Zeri e flessi', icon: 'dots',
        showIf: q => q.scene === 'tangent' || q.scene === 'concavity', get: () => p().showZeros !== false, set: v => { if (curParams) curParams.showZeros = v; } },
      { key: 'showProj', label: 'Guide verticali sincronizzate', short: 'Guide', icon: 'axesProj',
        showIf: q => q.scene !== 'microscope', get: () => p().showProj !== false, set: v => { if (curParams) curParams.showProj = v; } },
      { key: 'showTrace', label: "Scia dipinta di f'(x)", short: "Scia f'", icon: 'trace',
        showIf: q => q.scene === 'tangent', get: () => p().showTrace !== false, set: v => { if (curParams) { curParams.showTrace = v; if (!v && curState) curState.trace = []; } } },
      { key: 'showTan', label: 'Retta tangente di riferimento', short: 'Tangente', icon: 'vel',
        showIf: q => q.scene === 'microscope' || q.scene === 'concavity', get: () => p().showTan !== false, set: v => { if (curParams) curParams.showTan = v; } },
      { key: 'grid', label: 'Griglia cartesiana', short: 'Griglia', icon: 'grid2d',
        get: () => isGrid2d() && p().grid !== false, set: v => { setGrid2d(v); if (curParams) curParams.grid = v; } },
    ];
  },

  presets: [
    { label: 'Secante → Tangente su x²', values: { scene: 'tangent', exprF: 'x^2', x0: 1.0, h: 1.2, animMode: 'h' } },
    { label: "Cubica x³ − 3x: estremi e f'(x)", values: { scene: 'tangent', exprF: 'x^3 - 3x', x0: 0.2, h: 0.9, animMode: 'sweep' } },
    { label: 'Microscopio: liscia (sin x)', values: { scene: 'microscope', exprF: 'sin(x)', x0: 0.6, zoom: 1 } },
    { label: 'Punto angoloso (|x| in 0)', values: { scene: 'microscope', exprF: '|x|', x0: 0.0, zoom: 1 } },
    { label: 'Lagrange su x³ − 3x', values: { scene: 'lagrange', exprF: 'x^3 - 3x', a: -1.5, b: 1.8 } },
    { label: 'Rolle su x² − 2 ([−2, 2])', values: { scene: 'lagrange', exprF: 'x^2 - 2', a: -2.0, b: 2.0 } },
  ],

  buildPanel(body, api) {
    ensurePanelStyle();
    const getP = () => curParams ?? { scene: 'tangent', exprF: 'x^2', x0: 1.0, h: 1.2, zoom: 1, a: -1.5, b: 1.8, animMode: 'h' };
    const defs = Object.fromEntries(this.params.map(d => [d.key, d]));

    const setField = (k, v, refit = false) => {
      const p = getP();
      p[k] = v;
      if (k === 'exprF' && curState) curState.trace = [];
      if (k === 'x0' && curState) curState.sweepActive = false;
      if (k === 'h' && curState) curState.hAnimActive = false;
      if (k === 'zoom' && curState) curState.zoomAnimActive = false;
      if (k === 'a' || k === 'b') { if (curState) curState.lagAnimActive = false; }
      if (refit) api.fit();
      api.refresh();
      syncVis();
    };

    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.className = 'btn reset-params dv-reset-row';
    resetBtn.textContent = 'Ripristina valori dello scenario';
    resetBtn.onclick = () => {
      const p = getP();
      if (p.scene === 'tangent') Object.assign(p, { exprF: 'x^2', x0: 1.0, h: 1.2, animMode: 'h' });
      else if (p.scene === 'microscope') Object.assign(p, { exprF: 'sin(x)', x0: 0.6, zoom: 1 });
      else if (p.scene === 'lagrange') Object.assign(p, { exprF: 'x^3 - 3x', a: -1.5, b: 1.8 });
      else Object.assign(p, { exprF: 'x^3 - 3x', x0: 0.3 });
      if (curState) { curState.trace = []; curState.t = 0; curState.hAnimActive = true; curState.sweepActive = true; curState.zoomAnimActive = true; curState.lagAnimActive = true; }
      api.fit();
      api.refresh();
      syncVis();
    };
    body.appendChild(resetBtn);

    // Scenario
    body.appendChild(api.control(defs.scene, () => getP().scene, v => setField('scene', v, true)));

    // Campo libero f(x) = ... + chip rapidi
    const exprBox = document.createElement('div');
    exprBox.className = 'dv-expr-box';
    const row = document.createElement('div');
    row.className = 'dv-expr-row';
    const tag = document.createElement('span');
    tag.className = 'dv-tag';
    tag.textContent = 'f(x)=';
    const wrap = document.createElement('div');
    wrap.className = 'dv-inp-wrap';
    const inp = document.createElement('input');
    inp.type = 'text';
    inp.className = 'dv-inp';
    inp.autocomplete = 'off';
    inp.spellcheck = false;
    inp.setAttribute('autocapitalize', 'off');
    inp.placeholder = 'es. x^3 - 3x';
    inp.setAttribute('aria-label', 'Funzione f(x)');
    const clr = document.createElement('button');
    clr.type = 'button';
    clr.className = 'dv-clr';
    clr.title = 'Svuota espressione';
    clr.textContent = '×';
    const errEl = document.createElement('div');
    errEl.className = 'dv-err';
    errEl.hidden = true;
    wrap.append(inp, clr);
    row.append(tag, wrap);
    exprBox.append(row, errEl);

    const chips = document.createElement('div');
    chips.className = 'dv-chips';
    const chipBtns = [];
    for (const [val, lab] of QUICK_FNS) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'dv-chip';
      b.textContent = lab;
      b.onclick = () => {
        inp.value = val;
        // Per le funzioni con singolarità in 0 nel microscopio centra automaticamente x0 = 0
        const p = getP();
        if (p.scene === 'microscope' && (val === '|x|' || val === 'cbrt(x)' || val === 'cbrt(x^2)')) {
          p.x0 = 0;
        }
        setField('exprF', val, p.scene === 'lagrange');
      };
      chipBtns.push([val, b]);
      chips.appendChild(b);
    }
    const hint = document.createElement('p');
    hint.className = 'dv-hint';
    hint.textContent = 'Scrivi qualsiasi f(x) (sin, cos, exp, ln, sqrt, cbrt, abs, |x|). Calcolo offline senza eval.';
    exprBox.append(chips, hint);
    body.appendChild(exprBox);

    inp.addEventListener('input', () => {
      setField('exprF', inp.value);
    });
    clr.onclick = () => {
      inp.value = '';
      setField('exprF', '');
      inp.focus();
    };

    // Slider dello scenario attivo
    const animEl = api.control(defs.animMode, () => getP().animMode ?? 'h', v => setField('animMode', v));
    const x0El = api.control(defs.x0, () => getP().x0 ?? 1.0, v => setField('x0', v));
    const hEl = api.control(defs.h, () => getP().h ?? 1.2, v => setField('h', v));
    const zoomEl = api.control(defs.zoom, () => getP().zoom ?? 1, v => setField('zoom', v));
    const aEl = api.control(defs.a, () => getP().a ?? -1.5, v => setField('a', v));
    const bEl = api.control(defs.b, () => getP().b ?? 1.8, v => setField('b', v));
    body.append(animEl, x0El, hEl, zoomEl, aEl, bEl);

    const syncVis = () => {
      const p = getP();
      const sc = p.scene;
      if (document.activeElement !== inp && inp.value !== (p.exprF ?? '')) {
        inp.value = p.exprF ?? '';
      }
      const c = getCompiledF(p.exprF);
      wrap.classList.toggle('is-err', !c.ok);
      errEl.hidden = c.ok;
      errEl.textContent = c.ok ? '' : (c.error ?? 'Espressione non valida');
      const ek = exprKey(p.exprF);
      for (const [val, b] of chipBtns) {
        b.classList.toggle('on', exprKey(val) === ek);
      }
      animEl.hidden = sc !== 'tangent';
      x0El.hidden = sc === 'lagrange';
      hEl.hidden = sc !== 'tangent';
      zoomEl.hidden = sc !== 'microscope';
      aEl.hidden = sc !== 'lagrange';
      bEl.hidden = sc !== 'lagrange';
    };

    panelSync = syncVis;
    syncVis();
  },

  view(p) {
    return getBaseDomain(p.exprF);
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
      trace: [],
      hAnimActive: true,
      sweepActive: true,
      zoomAnimActive: true,
      lagAnimActive: true,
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
    if (old && old.exprF !== p.exprF) st.trace = [];
    if (old && old.h !== p.h) st.hAnimActive = false;
    if (old && old.x0 !== p.x0) st.sweepActive = false;
    if (old && old.zoom !== p.zoom) st.zoomAnimActive = false;
    if (old && (old.a !== p.a || old.b !== p.b)) st.lagAnimActive = false;
    if (panelSync) panelSync();
  },

  done(st, p) {
    if (p.scene === 'tangent') return (p.animMode ?? 'h') === 'h' ? st.t >= 4.0 : st.t >= 9.6;
    if (p.scene === 'microscope') return st.t >= 4.6;
    if (p.scene === 'lagrange') return st.t >= 3.4;
    return st.t >= 10.5;
  },

  sample(st, p) {
    const cf = getCompiledF(p.exprF);
    const fn = cf.ok ? cf.fn : (() => NaN);
    if (p.scene === 'lagrange') {
      const a = p.a ?? -1.5, b = p.b ?? 1.8;
      const res = analyzeLagrange(fn, a, b);
      return { t: st.t, v1: Number.isFinite(res.mAB) ? res.mAB : 0, v2: res.cs.length ? fn(res.cs[0]) : 0 };
    }
    const x0 = activeX0(st, p);
    const d0 = analyzeDeriv(fn, x0);
    const d20 = numDeriv2(fn, x0);
    return {
      t: st.t,
      v1: d0.ok && Number.isFinite(d0.d) ? d0.d : 0,
      v2: Number.isFinite(d20) ? d20 : 0,
    };
  },

  graphs(st, p) {
    if (p.scene === 'lagrange') {
      return [
        { title: 'Pendenza corda m_AB', series: [{ key: 'v1', label: 'm_AB', color: 'friction' }] },
      ];
    }
    if (p.scene === 'concavity') {
      return [
        { title: "Derivata f'(x₀)", series: [{ key: 'v1', label: "f'(x₀)", color: 'vel' }] },
        { title: "Derivata seconda f''(x₀)", series: [{ key: 'v2', label: "f''(x₀)", color: 'acc' }] },
      ];
    }
    return [
      { title: "Derivata f'(x₀)", series: [{ key: 'v1', label: "f'(x₀)", color: 'normal' }] },
    ];
  },

  pointerHover({ sx, sy }) {
    hoverKind = hitTest(sx, sy, curParams);
  },

  cursorAt({ sx, sy }) {
    const h = hitTest(sx, sy, curParams);
    if (h === 'x0' || h === 'x0h' || h === 'a' || h === 'b') return 'ew-resize';
    if (h === 'micro' || h === 'microPan') return 'grab';
    return null;
  },

  pointerDown({ sx, sy, api }) {
    const p = curParams;
    const h = hitTest(sx, sy, p);
    if (!h || !p) return null;
    dragKind = h;

    if (h === 'x0' && (LAYOUT.top || LAYOUT.bot)) {
      if (curState) curState.sweepActive = false;
      const pane = LAYOUT.top ?? LAYOUT.bot;
      const setX0 = px => {
        const raw = pane.fromX(px);
        p.x0 = Math.round(clamp(raw, pane.xmin + 0.04, pane.xmax - 0.04) * 50) / 50;
        api.refresh();
      };
      setX0(sx);
      return {
        move({ sx: nx }) { setX0(nx); },
        up() { dragKind = null; },
      };
    }

    if (h === 'x0h' && LAYOUT.top) {
      if (curState) curState.hAnimActive = false;
      const pane = LAYOUT.top;
      return {
        move({ sx: nx }) {
          const x1 = clamp(pane.fromX(nx), pane.xmin + 0.02, pane.xmax - 0.02);
          let hv = Math.round((x1 - (p.x0 ?? 0)) * 100) / 100;
          if (Math.abs(hv) < 0.02) hv = hv < 0 ? -0.02 : 0.02;
          p.h = clamp(hv, -2.0, 2.0);
          api.refresh();
        },
        up() { dragKind = null; },
      };
    }

    if (h === 'micro' && LAYOUT.mini) {
      const mini = LAYOUT.mini;
      const setX = px => {
        p.x0 = Math.round(clamp(mini.fromX(px), mini.xmin + 0.04, mini.xmax - 0.04) * 50) / 50;
        api.refresh();
      };
      setX(sx);
      return {
        move({ sx: nx }) { setX(nx); },
        up() { dragKind = null; },
      };
    }

    if (h === 'microPan' && LAYOUT.micro) {
      const startX0 = p.x0 ?? 0;
      const startSx = sx;
      const scaleX = LAYOUT.micro.sx;
      return {
        move({ sx: nx }) {
          const dx = (nx - startSx) / scaleX;
          p.x0 = Math.round(clamp(startX0 - dx, -4.0, 4.0) * 100) / 100;
          api.refresh();
        },
        up() { dragKind = null; },
      };
    }

    if (h === 'a' || h === 'b') {
      if (curState) curState.lagAnimActive = false;
      return {
        move({ wx }) {
          const minGap = 0.25;
          if (h === 'a') p.a = Math.round(clamp(wx, -4.0, (p.b ?? 1.8) - minGap) * 20) / 20;
          else p.b = Math.round(clamp(wx, (p.a ?? -1.5) + minGap, 4.0) * 20) / 20;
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
    curCam = P.cam;
    const sig = `${p.scene}|${p.exprF}|${p.animMode}|${p.x0}|${p.h}|${p.zoom}|${p.a}|${p.b}`;
    if (panelSync && sig !== lastPanelSig) {
      lastPanelSig = sig;
      panelSync();
    }
    stage.begin(P, ui);
    const M = P.M ?? palette(P.c);
    void reducedMotion;

    if (p.scene === 'microscope') drawMicroscope(P, M, st, p);
    else if (p.scene === 'lagrange') drawLagrange(P, M, st, p);
    else if (p.scene === 'concavity') drawConcavity(P, M, st, p);
    else drawTangent(P, M, st, p);
  },

  formulas(st, p) {
    const cf = getCompiledF(p.exprF);
    const fTex = cf.ok ? `f(x) = ${exprToTex(p.exprF)}` : '\\text{Espressione non valida}';
    const fn = cf.ok ? cf.fn : (() => NaN);

    if (p.scene === 'lagrange') {
      const a = p.a ?? -1.5, b = p.b ?? 1.8;
      const res = cf.ok ? analyzeLagrange(fn, a, b) : { valid: false, fa: NaN, fb: NaN, mAB: NaN, cs: [], isRolle: false };
      return [
        { h: res.isRolle ? 'Teorema di Rolle' : 'Teorema di Lagrange (valor medio)' },
        { key: true, tex: fTex },
        { key: true, tex: `m_{AB} = \\frac{f(b) - f(a)}{b - a} = ${Ccol('friction', Number.isFinite(res.mAB) ? tn(res.mAB, 3) : '—')}` },
        { tex: `[a,\\, b] = [${tn(a, 2)},\\, ${tn(b, 2)}],\\quad f(a) = ${Number.isFinite(res.fa) ? tn(res.fa, 2) : '—'},\\quad f(b) = ${Number.isFinite(res.fb) ? tn(res.fb, 2) : '—'}` },
        { tex: res.valid
          ? `\\text{Punto/i } c :\\ ${Ccol('normal', res.cs.map(c => tn(c, 3)).join(',\\; ') || '—')}`
          : Ccol('weight', '\\text{Ipotesi non verificata su } [a, b]') },
      ];
    }

    const x0 = activeX0(st, p);
    const d0 = analyzeDeriv(fn, x0);

    if (p.scene === 'microscope') {
      const zoom = activeZoom(st, p);
      return [
        { h: 'Linearità locale e derivabilità' },
        { key: true, tex: fTex },
        { key: true, tex: `\\text{Zoom } = ${Ccol('acc', tn(zoom, 1) + '\\times')},\\quad x_0 = ${tn(x0, 2)}` },
        { tex: d0.ok
          ? `f'(${tn(x0, 2)}) = ${Ccol('normal', tn(d0.d, 3))}\\quad \\text{(curva liscia)}`
          : d0.kind === 'corner'
            ? Ccol('weight', `\\text{Angoloso: } f'_- = ${tn(d0.dL, 2)} \\neq ${tn(d0.dR, 2)} = f'_+`)
            : Ccol('weight', d0.kind === 'cusp' ? '\\text{Cuspide (non derivabile)}' : '\\text{Tangente verticale / non derivabile}') },
        { tex: `f(x) = f(x_0) + f'(x_0)(x - x_0) + o(x - x_0)` },
      ];
    }

    if (p.scene === 'concavity') {
      const d20 = numDeriv2(fn, x0);
      const state = !Number.isFinite(d20) ? '—' : d20 > 0.04 ? '\\text{convessa } (\\cup)' : d20 < -0.04 ? '\\text{concava } (\\cap)' : '\\text{possibile flesso}';
      const col = d20 > 0.04 ? 'normal' : d20 < -0.04 ? 'weight' : 'acc';
      return [
        { h: "Derivata seconda f''(x) e concavità" },
        { key: true, tex: fTex },
        { key: true, tex: `f''(${tn(x0, 2)}) = ${Ccol(col, Number.isFinite(d20) ? tn(d20, 3) : '—')}` },
        { tex: `f'(${tn(x0, 2)}) = ${Ccol('vel', d0.ok ? tn(d0.d, 3) : '—')}` },
        { tex: `\\text{Comportamento locale: } ${Ccol(col, state)}` },
      ];
    }

    // tangent
    const h = activeH(st, p);
    const y1 = fn(x0 + h);
    const mSec = Number.isFinite(d0.y) && Number.isFinite(y1) && Math.abs(h) > 1e-6 ? (y1 - d0.y) / h : NaN;
    return [
      { h: 'Rapporto incrementale e derivata' },
      { key: true, tex: fTex },
      { key: true, tex: `\\frac{f(x_0 + h) - f(x_0)}{h} = ${Ccol('friction', Number.isFinite(mSec) ? tn(mSec, 3) : '—')}` },
      { key: true, tex: d0.ok
        ? `f'(${tn(x0, 2)}) = ${Ccol('normal', tn(d0.d, 3))}`
        : Ccol('weight', d0.kind === 'corner' ? `f'_-=${tn(d0.dL, 2)} \\neq ${tn(d0.dR, 2)}=f'_+` : '\\text{non derivabile}') },
      { tex: `x_0 = ${Ccol('acc', tn(x0, 2))},\\quad h = ${Ccol('acc', tn(h, 2))}` },
      { tex: d0.ok ? `\\text{Tangente: } y = ${tn(d0.y, 2)} + ${tn(d0.d, 2)}(x - ${tn(x0, 2)})` : '\\text{Nessuna tangente unica in } x_0' },
    ];
  },

  derivation() {
    const hC = CT('acc', 'h');
    const fp = CT('normal', "f'(x)");
    const mC = CT('friction', 'm_{AB}');
    const res1 = `${fp} = 2x`;
    const res2 = `f'_-(0) = -1 \\neq +1 = f'_+(0)`;
    const res3 = `f'(c) = \\frac{f(b) - f(a)}{b - a}`;
    return [
      {
        id: 'diff_quad',
        title: 'Rapporto incrementale di x²',
        result: res1,
        steps: [
          { tex: `\\frac{f(x + ${hC}) - f(x)}{${hC}} = \\frac{(x + ${hC})^2 - x^2}{${hC}}`, note: 'Scriviamo la pendenza della retta secante tra x e x + h' },
          { tex: `= \\frac{x^2 + 2x${hC} + ${hC}^2 - x^2}{${hC}}`, note: 'Sviluppiamo il quadrato del binomio' },
          { tex: `= \\frac{${hC}(2x + ${hC})}{${hC}} = 2x + ${hC}`, note: 'Per h ≠ 0 semplifichiamo h al numeratore e denominatore' },
          { tex: `\\lim_{${hC} \\to 0} (2x + ${hC}) = 2x`, note: 'Facendo tendere h a 0 la secante diventa la tangente' },
          { box: res1, note: 'La derivata di x² è esattamente 2x in ogni punto reale!' },
        ],
      },
      {
        id: 'abs_nondiff',
        title: 'Non derivabilità di |x| in 0',
        result: res2,
        steps: [
          { tex: `f'_+(0) = \\lim_{${hC} \\to 0^+} \\frac{|${hC}| - 0}{${hC}} = \\lim_{${hC} \\to 0^+} \\frac{${hC}}{${hC}} = +1`, note: 'A destra di 0 si ha |h| = h, pendenza costante +1' },
          { tex: `f'_-(0) = \\lim_{${hC} \\to 0^-} \\frac{|${hC}| - 0}{${hC}} = \\lim_{${hC} \\to 0^-} \\frac{-${hC}}{${hC}} = -1`, note: 'A sinistra di 0 si ha |h| = −h, pendenza costante −1' },
          { tex: `f'_-(0) = -1 \\neq +1 = f'_+(0)`, note: 'I due limiti unilaterali esistono finiti ma sono diversi' },
          { box: res2, note: 'In x = 0 c’è un punto angoloso: lo spigolo non si raddrizza mai al microscopio' },
        ],
      },
      {
        id: 'lagrange_rolle',
        title: 'Dimostrazione di Lagrange via Rolle',
        result: res3,
        steps: [
          { tex: `${mC} = \\frac{f(b) - f(a)}{b - a}`, note: 'Definiamo la pendenza costante della corda secante AB' },
          { tex: `g(x) = f(x) - f(a) - ${mC}(x - a)`, note: 'g(x) misura la distanza verticale tra la curva e la corda AB' },
          { tex: `g(a) = 0, \\quad g(b) = f(b) - f(a) - (f(b) - f(a)) = 0`, note: 'g è continua su [a, b], derivabile su (a, b) e g(a) = g(b)' },
          { tex: `\\text{Per Rolle } \\exists\\, c \\in (a, b) :\\ g'(c) = 0`, note: 'Esiste almeno un punto interno dove g ha tangente orizzontale' },
          { tex: `g'(c) = f'(c) - ${mC} = 0`, note: 'Deriviamo g(x) e valutiamola in c' },
          { box: res3, note: 'In c la tangente alla curva è parallela alla corda AB!' },
        ],
      },
    ];
  },

  lesson: {
    base: { scene: 'tangent', exprF: 'x^2', x0: 1.0, h: 1.2, animMode: 'h', showTri: true, showZeros: true, showProj: true, showTrace: true, grid: true },
    steps: [
      { title: 'Dalla secante alla tangente',
        say: 'Il triangolo giallo–verde misura $[acc h] = \\Delta x$ e $[normal \\Delta y] = f(x_0+h)-f(x_0)$. La retta tratteggiata oro è la secante: la sua pendenza è il rapporto incrementale.' },
      { title: 'Chiudi h fino alla tangente', derive: 'diff_quad',
        say: 'Trascina il punto $x_0+h$ verso $x_0$ (oppure muovi lo slider $h$) finché $|h| \\le 0{,}15$ per osservare la secante adagiarsi sulla retta tangente verde.',
        goal: { ask: 'Prova tu: porta $|h| \\le 0{,}15$.', only: ['h'],
          test: p => Math.abs(p.h ?? 1.2) <= 0.15,
          ok: 'Perfetto! Quando $h \\to 0$ il rapporto incrementale converge a $f\'(1) = 2$.' } },
      { title: 'Trova un punto stazionario', set: { scene: 'tangent', exprF: 'x^3 - 3x', x0: -0.2, h: 0.7, animMode: 'sweep' },
        say: 'Guarda i due piani sincronizzati: dove $f(x) = x^3 - 3x$ ha un massimo o minimo relativo, la derivata $[normal f\'(x)]$ nel piano inferiore attraversa lo zero!',
        goal: { ask: 'Prova tu: sposta $x_0$ su un massimo o minimo relativo ($x = -1$ oppure $x = 1$).', only: ['x0'],
          test: p => {
            const x = p.x0 ?? 0;
            const d = analyzeDeriv(getCompiledF(p.exprF).fn, x);
            return d.ok && Math.abs(d.d) < 0.28 && Math.abs(x) > 0.45;
          },
          ok: 'Esatto! Per il teorema di Fermat, nei massimi e minimi interni derivabili si ha $f\'(c) = 0$.' } },
      { title: 'Al microscopio: il punto angoloso |x|', play: true, derive: 'abs_nondiff',
        set: { scene: 'microscope', exprF: '|x|', x0: 0, zoom: 1, showTan: true },
        say: 'Premi Play per ingrandire $|x|$ in $x_0 = 0$ fino a $40\\times$: una curva liscia diventerebbe una retta, ma lo spigolo resta spezzato con $f\'_- = -1 \\neq +1 = f\'_+$.' },
      { title: 'Teorema di Lagrange in azione', play: true, derive: 'lagrange_rolle',
        set: { scene: 'lagrange', exprF: 'x^3 - 3x', a: -1.5, b: 1.8, showProj: true },
        say: 'Una parallela alla corda $AB$ trasla dolcemente fino a tangere la curva in $c \\in (a, b)$: in quel punto $f\'(c) = m_{AB}$. Prova poi a trascinare $a$ e $b$ per ottenere Rolle!' },
    ],
  },

  theory: `
<h2>Derivata e teoremi del calcolo differenziale (Cap. 7)</h2>
<p>La <b>derivata</b> misura il tasso di variazione istantaneo di $f(x)$ in $x_0$ e, geometricamente, è il coefficiente angolare della retta tangente al grafico.</p>

<h3>Definizione e linearità locale</h3>
<div class="box">$$f'(x_0) = \\lim_{h \\to 0} \\frac{f(x_0 + h) - f(x_0)}{h}$$
Una funzione è derivabile in $x_0$ se e solo se, ingrandendone il grafico attorno a $(x_0, f(x_0))$, la curva <b>si raddrizza</b> nella retta $y = f(x_0) + f'(x_0)(x - x_0)$.</div>

<h3>Punti di non derivabilità</h3>
<ul>
  <li><b>Punto angoloso:</b> $f'_-(x_0)$ e $f'_+(x_0)$ esistono finiti ma sono diversi (es. $|x|$ in $0$: $-1 \\neq +1$).</li>
  <li><b>Cuspide:</b> le derivate laterali divergono con segni opposti ($\\mp\\infty$, es. $\\sqrt[3]{x^2}$ in $0$).</li>
  <li><b>Flesso a tangente verticale:</b> le derivate laterali divergono con lo stesso segno ($+\\infty$ o $-\\infty$, es. $\\sqrt[3]{x}$ in $0$).</li>
</ul>

<h3>Teoremi di Fermat, Rolle e Lagrange</h3>
<ul>
  <li><b>Fermat:</b> se $c$ è un estremo relativo interno e $f$ è derivabile in $c$, allora $f'(c) = 0$.</li>
  <li><b>Rolle:</b> se $f$ è continua su $[a, b]$, derivabile su $(a, b)$ e $f(a) = f(b)$, esiste $c \\in (a, b)$ con $f'(c) = 0$.</li>
  <li><b>Lagrange:</b> nelle stesse ipotesi di regolarità, esiste $c \\in (a, b)$ tale che $f'(c) = \\frac{f(b) - f(a)}{b - a}$ (tangente parallela alla corda $AB$).</li>
</ul>

<h3>Derivata seconda, concavità e flessi</h3>
<p>Dove $f''(x) &gt; 0$ la funzione è <b>convessa</b> (concavità verso l'alto, tangente sotto il grafico); dove $f''(x) &lt; 0$ è <b>concava</b> (tangente sopra). I punti in cui $f''$ cambia segno in modo continuo sono <b>punti di flesso</b>.</p>

<h3>Esercizi</h3>
<details><summary>1. Applica il teorema di Lagrange a $f(x) = x^3 - 3x$ su $[0, 2]$.</summary>
<p>$f(0) = 0$ e $f(2) = 8 - 6 = 2$, dunque $m_{AB} = \\frac{2 - 0}{2 - 0} = 1$. Risolviamo $f'(c) = 3c^2 - 3 = 1 \\Rightarrow c^2 = \\frac{4}{3} \\Rightarrow c = \\frac{2}{\\sqrt{3}} \\approx 1{,}155 \\in (0, 2)$.</p></details>
<details><summary>2. Perché non si può applicare Rolle a $f(x) = |x|$ su $[-2, 2]$ anche se $f(-2) = f(2) = 2$?</summary>
<p>Perché manca la <b>derivabilità</b> nell'intervallo aperto $(-2, 2)$: in $x = 0$ la funzione ha un punto angoloso ($f'_-(0) = -1 \\neq +1 = f'_+(0)$), e infatti in nessun punto si ha $f'(c) = 0$.</p></details>
<details><summary>3. Trova i punti di flesso e la concavità di $f(x) = x^3 - 3x$.</summary>
<p>$f'(x) = 3x^2 - 3$ e $f''(x) = 6x$. Si ha $f''(x) &gt; 0$ per $x &gt; 0$ (convessa), $f''(x) &lt; 0$ per $x &lt; 0$ (concava) e un flesso in $(0, 0)$.</p></details>
`,
};
