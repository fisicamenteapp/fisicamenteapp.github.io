// Modulo «Limiti e continuità» (Matematica — Analisi 1, Cap. 6 del Compendio):
// 4 scenari in stile 3Blue1Brown / Manim:
//   1. epsdelta    — Definizione ε–δ viva (banda δ gialla, banda ε verde, proiezione reale dell'immagine su y, maniglie ≥ 44 px)
//   2. bolzano     — Esistenza degli zeri (Bolzano & bisezione animata passo-passo fino allo zero c)
//   3. weierstrass — Teorema di Weierstrass (max M e min m su [a, b] chiuso vs aperto/discontinuo)
//   4. uniform     — Continuità uniforme vs semplice (scatola mobile 2δ × 2ε che scorre lungo la curva)

import { clamp, tn } from '../core/math.js';
import { palette, drawPlaneGrid, drawPlaneAxes, tex, texWidth, reducedMotion } from '../core/manim.js';
import { Stage, C as Ccol, CT } from '../core/annot.js';

const stage = new Stage();
let lastState = null;
let lastParams = null;
let lastCam = null;

// Coordinate schermo delle maniglie interattive (bersagli ≥ 44×44 px)
const HIT = {
  deltaPos: null,   // { x, y, y0, y1 } bordo x₀ + δ
  deltaNeg: null,   // { x, y, y0, y1 } bordo x₀ − δ
  epsTop: null,     // { x, y, x0, x1 } bordo L + ε
  epsBot: null,     // { x, y, x0, x1 } bordo L − ε
  a: null,          // { x, y }
  b: null,          // { x, y }
  x0: null,         // { x, y }
};
let hoverKind = null;
let dragKind = null;

/* ================= Definizioni matematiche ================= */

const FN_DEFS = {
  quad: {
    id: 'quad',
    name: 'x² / 2 (continua)',
    tex: 'f(x) = \\frac{x^2}{2}',
    x0: 1.0,
    L: 0.5,
    x0Tex: '1',
    LTex: '0{,}5',
    continuousAtX0: true,
    hasLimit: true,
    fn: x => 0.5 * x * x,
    view: { xmin: -0.9, xmax: 3.1, ymin: -0.45, ymax: 2.75 },
    maxDelta(eps) {
      return Math.sqrt(2 * (0.5 + eps)) - 1.0;
    },
    note: 'Continua in x₀ = 1: per ogni ε > 0 esiste δ = √(1 + 2ε) − 1.',
  },
  hole: {
    id: 'hole',
    name: '(x² − 1)/(x − 1) (buco)',
    tex: 'f(x) = \\frac{x^2 - 1}{x - 1}',
    x0: 1.0,
    L: 2.0,
    x0Tex: '1',
    LTex: '2',
    continuousAtX0: false,
    hasLimit: true,
    hole: { x: 1.0, y: 2.0 },
    fn: x => (Math.abs(x - 1.0) < 1e-6 ? NaN : x + 1.0),
    view: { xmin: -1.0, xmax: 3.1, ymin: -0.35, ymax: 4.15 },
    maxDelta(eps) {
      return eps;
    },
    note: 'Discontinuità eliminabile: f(1) non esiste, ma il limite è L = 2 (conta x ≠ x₀).',
  },
  cubic: {
    id: 'cubic',
    name: 'x³/4 − x + 1 (continua)',
    tex: 'f(x) = \\frac{x^3}{4} - x + 1',
    x0: 1.6,
    L: 0.424,
    x0Tex: '1{,}6',
    LTex: '0{,}424',
    continuousAtX0: true,
    hasLimit: true,
    fn: x => 0.25 * x * x * x - x + 1.0,
    view: { xmin: -1.9, xmax: 3.6, ymin: -1.1, ymax: 2.7 },
    maxDelta(eps) {
      // Stima numerica del massimo δ tale che |f(x) − L| < ε su (x₀ − δ, x₀ + δ)
      let lo = 0, hi = 2.0;
      const L = 0.424;
      for (let i = 0; i < 24; i++) {
        const mid = (lo + hi) * 0.5;
        let ok = true;
        for (let k = 0; k <= 80; k++) {
          const x = 1.6 - mid + (2 * mid * k) / 80;
          const y = 0.25 * x * x * x - x + 1.0;
          if (Math.abs(y - L) >= eps) { ok = false; break; }
        }
        if (ok) lo = mid; else hi = mid;
      }
      return lo;
    },
    note: 'Continua vicino a un minimo locale: in x₀ = 1,6 la curva si appiattisce leggermente.',
  },
  jump: {
    id: 'jump',
    name: 'Salto in x₀ = 0',
    tex: 'f(x) = \\begin{cases} 0{,}5 & x < 0 \\\\ 1{,}5 & x \\ge 0 \\end{cases}',
    canvasTex: 'f(x) = 0{,}5\\ (x<0),\\ 1{,}5\\ (x \\ge 0)',
    x0: 0.0,
    L: 1.0,
    x0Tex: '0',
    LTex: '1',
    continuousAtX0: false,
    hasLimit: false,
    fn: x => (x < 0 ? 0.5 : 1.5),
    view: { xmin: -2.3, xmax: 2.3, ymin: -0.35, ymax: 2.45 },
    maxDelta(eps) {
      return eps > 0.5001 ? Infinity : 0;
    },
    note: 'Salto di ampiezza 1: per ε ≤ 0,5 nessun δ > 0 può contenere sia 0,5 sia 1,5.',
  },
  osc: {
    id: 'osc',
    name: 'sin(1/x) in x₀ = 0',
    tex: 'f(x) = \\sin\\left(\\frac{1}{x}\\right)',
    x0: 0.0,
    L: 0.0,
    x0Tex: '0',
    LTex: '0',
    continuousAtX0: false,
    hasLimit: false,
    fn: x => (Math.abs(x) < 1e-6 ? NaN : Math.sin(1 / x)),
    view: { xmin: -1.8, xmax: 1.8, ymin: -1.55, ymax: 1.55 },
    maxDelta(eps) {
      return eps > 1.0001 ? Infinity : 0;
    },
    note: 'Oscilla infinite volte tra −1 e +1 in ogni intorno (0 − δ, 0 + δ): il limite non esiste.',
  },
};

const BOLZ_DEFS = {
  cubic: {
    id: 'cubic',
    name: 'x³ − x − 1',
    tex: 'f(x) = x^3 - x - 1',
    continuous: true,
    defA: 0.5,
    defB: 2.0,
    dom: [-0.25, 2.35],
    fn: x => x * x * x - x - 1.0,
    view: { xmin: -0.45, xmax: 2.75, ymin: -2.25, ymax: 6.2 },
    exactRoot: 1.324717957244746,
    note: 'Continua su [a, b] con cambio di segno: la bisezione restringe l’intervallo a c ≈ 1,325.',
  },
  cosx: {
    id: 'cosx',
    name: 'cos(x) − x',
    tex: 'f(x) = \\cos x - x',
    continuous: true,
    defA: 0.0,
    defB: 1.5,
    dom: [-0.3, 1.95],
    fn: x => Math.cos(x) - x,
    view: { xmin: -0.45, xmax: 2.1, ymin: -1.55, ymax: 1.55 },
    exactRoot: 0.7390851332151607,
    note: 'Punto fisso del coseno (numero di Dottie): f(0) = 1 > 0, f(1,5) < 0.',
  },
  expx: {
    id: 'expx',
    name: 'eˣ − 3x',
    tex: 'f(x) = e^x - 3x',
    continuous: true,
    defA: 0.0,
    defB: 1.2,
    dom: [-0.25, 1.85],
    fn: x => Math.exp(x) - 3 * x,
    view: { xmin: -0.35, xmax: 1.95, ymin: -1.25, ymax: 1.85 },
    exactRoot: 0.6190612867359451,
    note: 'Equazione trascendente: la bisezione trova c ≈ 0,619 con errore (b − a) / 2ᵏ.',
  },
  jump: {
    id: 'jump',
    name: 'Controesempio a salto',
    tex: 'f(x) = \\begin{cases} -1 + 0{,}4(x-1) & x < 1 \\\\ 1 + 0{,}4(x-1) & x \\ge 1 \\end{cases}',
    canvasTex: 'f(x) = \\pm 1 + 0{,}4(x-1)',
    continuous: false,
    jumpX: 1.0,
    defA: 0.2,
    defB: 1.8,
    dom: [-0.15, 2.15],
    fn: x => (x < 1.0 ? -1.0 + 0.4 * (x - 1.0) : 1.0 + 0.4 * (x - 1.0)),
    view: { xmin: -0.25, xmax: 2.25, ymin: -1.9, ymax: 1.9 },
    exactRoot: null,
    note: 'Ipotesi di continuità violata in x = 1: f(a) < 0 e f(b) > 0 ma nessuno zero!',
  },
};

const WEIER_DEFS = {
  poly: {
    id: 'poly',
    name: 'Polinomio con max e min interni',
    tex: 'f(x) = 0{,}3x^3 - 0{,}9x^2 + 0{,}1x + 1{,}8',
    continuous: true,
    defA: -0.4,
    defB: 3.1,
    dom: [-1.0, 3.6],
    fn: x => 0.3 * x * x * x - 0.9 * x * x + 0.1 * x + 1.8,
    view: { xmin: -1.2, xmax: 3.8, ymin: -0.55, ymax: 3.05 },
    note: 'Continua sul compatto [a, b]: per Weierstrass assume sempre massimo M e minimo m.',
  },
  sinmix: {
    id: 'sinmix',
    name: 'sin(1,8x) + 0,25x + 1,1',
    tex: 'f(x) = \\sin(1{,}8x) + 0{,}25x + 1{,}1',
    continuous: true,
    defA: 0.2,
    defB: 3.8,
    dom: [-0.6, 4.2],
    fn: x => Math.sin(1.8 * x) + 0.25 * x + 1.1,
    view: { xmin: -0.8, xmax: 4.4, ymin: -0.45, ymax: 3.25 },
    note: 'Estremi raggiunti sia in punti stazionari interni sia eventualmente agli estremi a, b.',
  },
  disc: {
    id: 'disc',
    name: 'Controesempio discontinuo',
    tex: 'f(x) = \\begin{cases} 0{,}6 + 1{,}2x & x < 1{,}5 \\\\ 0{,}8 + 0{,}4(x - 1{,}5) & x \\ge 1{,}5 \\end{cases}',
    canvasTex: 'f(x) = \\text{salto in } x = 1{,}5',
    continuous: false,
    jumpX: 1.5,
    defA: 0.2,
    defB: 2.8,
    dom: [0.0, 3.2],
    fn: x => (x < 1.5 ? 0.6 + 1.2 * x : 0.8 + 0.4 * (x - 1.5)),
    view: { xmin: -0.35, xmax: 3.35, ymin: -0.35, ymax: 3.05 },
    note: 'Salto in x = 1,5: il valore sup = 2,4 non è mai raggiunto da f(x).',
  },
};

const UNIF_DEFS = {
  quad: {
    id: 'quad',
    name: 'x² (NON unif. continua su ℝ)',
    tex: 'f(x) = x^2',
    uniform: false,
    defEps: 0.55,
    defDelta: 0.25,
    defX0: 1.45,
    xMin: 0.05,
    xMax: 2.35,
    fn: x => x * x,
    view: { xmin: -1.1, xmax: 3.3, ymin: -0.55, ymax: 5.55 },
    note: 'La pendenza 2x cresce senza limite: per qualsiasi δ > 0, prima o poi la curva taglia sopra/sotto.',
  },
  sqrt: {
    id: 'sqrt',
    name: '√x (uniformemente continua)',
    tex: 'f(x) = \\sqrt{x}',
    uniform: true,
    defEps: 0.55,
    defDelta: 0.25,
    defX0: 0.85,
    xMin: 0.02,
    xMax: 5.4,
    fn: x => (x < 0 ? NaN : Math.sqrt(x)),
    view: { xmin: -0.45, xmax: 6.1, ymin: -0.55, ymax: 3.25 },
    note: 'La pendenza è massima in x = 0: se δ < ε², la scatola 2δ × 2ε resta sempre verde su [0, +∞).',
  },
  inv: {
    id: 'inv',
    name: '1/x su (0, +∞) (NON unif. continua)',
    tex: 'f(x) = \\frac{1}{x}',
    uniform: false,
    defEps: 0.50,
    defDelta: 0.22,
    defX0: 1.65,
    xMin: 0.26,
    xMax: 3.6,
    fn: x => (x <= 1e-4 ? NaN : 1 / x),
    view: { xmin: -0.35, xmax: 4.15, ymin: -0.35, ymax: 3.85 },
    note: 'Avvicinandosi a 0 la curva si impenna: nessuna coppia (ε, δ) regge vicino all’asintoto.',
  },
};

/* ================= Helper geometrici e calcolo ================= */

function getBolzInterval(p) {
  const def = BOLZ_DEFS[p.bolzType] ?? BOLZ_DEFS.cubic;
  const rawA = Number.isFinite(p.a) ? p.a : def.defA;
  const rawB = Number.isFinite(p.b) ? p.b : def.defB;
  const a = clamp(rawA, def.dom[0], def.dom[1] - 0.15);
  const b = clamp(Math.max(a + 0.15, rawB), a + 0.15, def.dom[1]);
  return { def, a, b };
}

function getWeierInterval(p) {
  const def = WEIER_DEFS[p.weierType] ?? WEIER_DEFS.poly;
  const rawA = Number.isFinite(p.a) ? p.a : def.defA;
  const rawB = Number.isFinite(p.b) ? p.b : def.defB;
  const a = clamp(rawA, def.dom[0], def.dom[1] - 0.2);
  const b = clamp(Math.max(a + 0.2, rawB), a + 0.2, def.dom[1]);
  return { def, a, b };
}

function getUnifX0(st, p) {
  const def = UNIF_DEFS[p.unifType] ?? UNIF_DEFS.quad;
  if (st && st.t > 1e-4 && st.x0AnimActive !== false) {
    const span = def.xMax - def.xMin;
    const base = clamp(p.x0 ?? def.defX0, def.xMin, def.xMax);
    const phase0 = Math.asin(clamp((2 * (base - def.xMin)) / span - 1, -1, 1));
    const u = 0.5 + 0.5 * Math.sin(phase0 + st.t * 0.72);
    return def.xMin + u * span;
  }
  return clamp(p.x0 ?? def.defX0, def.xMin, def.xMax);
}

function activeDelta(st, p) {
  const base = clamp(p.delta ?? 0.55, 0.02, 1.5);
  if (p.scene !== 'epsdelta' || !st || st.t <= 1e-4 || st.deltaAnimActive === false) return base;
  const def = FN_DEFS[p.fnType] ?? FN_DEFS.quad;
  const eps = clamp(p.eps ?? 0.4, 0.05, 1.2);
  const dMax = def.maxDelta(eps);
  const target = Number.isFinite(dMax) && dMax > 0.04 ? clamp(dMax * 0.80, 0.04, 1.2) : 0.04;
  const start = base > target + 0.06 ? base : Math.min(1.4, Math.max(target * 2.1, 0.9));
  const f = clamp(st.t / 3.4, 0, 1);
  // Ease cubic smooth
  const e = f * f * (3 - 2 * f);
  return start + (target - start) * e;
}

function activeBisectK(st, p) {
  const base = clamp(Math.round(p.bisectK ?? 0), 0, 10);
  if (!st || st.t <= 1e-4 || st.bisectAnimActive === false) return base;
  const k = base + Math.floor(st.t * 1.65);
  return clamp(k, 0, 10);
}

function evalEpsDelta(def, eps, delta) {
  const x0 = def.x0, L = def.L;
  const lo = x0 - delta, hi = x0 + delta;
  if (def.id === 'osc') {
    const inside = eps > 1.0001;
    return {
      yMin: -1.0,
      yMax: 1.0,
      valid: inside,
      existsDelta: eps > 1.0001,
      disjoint: null,
    };
  }
  if (def.id === 'jump') {
    const inside = Math.abs(0.5 - L) < eps && Math.abs(1.5 - L) < eps;
    return {
      yMin: 0.5,
      yMax: 1.5,
      valid: inside,
      existsDelta: eps > 0.5001,
      disjoint: [0.5, 1.5],
    };
  }
  let yMin = Infinity, yMax = -Infinity;
  const N = 260;
  for (let i = 1; i < N; i++) {
    const x = lo + (i / N) * (hi - lo);
    if (Math.abs(x - x0) < 1e-6) continue;
    const y = def.fn(x);
    if (!Number.isFinite(y)) continue;
    if (y < yMin) yMin = y;
    if (y > yMax) yMax = y;
  }
  const margin = 1e-4;
  const valid = Number.isFinite(yMin) && Number.isFinite(yMax) && yMin >= L - eps + margin && yMax <= L + eps - margin;
  return { yMin, yMax, valid, existsDelta: true, disjoint: null };
}

function computeBisection(def, a0, b0, kSteps) {
  const fa0 = def.fn(a0), fb0 = def.fn(b0);
  const opposite = fa0 * fb0 < 0;
  const steps = [{ a: a0, b: b0, fa: fa0, fb: fb0, m: 0.5 * (a0 + b0), fm: def.fn(0.5 * (a0 + b0)) }];
  let a = a0, b = b0, fa = fa0, fb = fb0;
  if (opposite) {
    for (let k = 1; k <= kSteps; k++) {
      const m = 0.5 * (a + b);
      const fm = def.fn(m);
      if (fa * fm <= 0) { b = m; fb = fm; }
      else { a = m; fa = fm; }
      steps.push({ a, b, fa, fb, m: 0.5 * (a + b), fm: def.fn(0.5 * (a + b)) });
    }
  }
  return { opposite, steps, cur: steps[steps.length - 1] };
}

function analyzeWeierstrass(def, a, b, domainType) {
  const closed = domainType !== 'open';
  const N = 400;
  let yMin = Infinity, yMax = -Infinity, xMin = a, xMax = a;
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const x = a + t * (b - a);
    if (!def.continuous && def.jumpX != null && Math.abs(x - def.jumpX) < 1e-5) continue;
    const y = def.fn(x);
    if (!Number.isFinite(y)) continue;
    if (y < yMin) { yMin = y; xMin = x; }
    if (y > yMax) { yMax = y; xMax = x; }
  }
  // Controlla se l'estremo superiore cade su un buco o estremo aperto
  let supMissing = false, infMissing = false;
  let supPt = { x: xMax, y: yMax }, infPt = { x: xMin, y: yMin };
  if (!def.continuous && def.jumpX != null && def.jumpX > a + 1e-3 && def.jumpX < b - 1e-3) {
    const yLeft = def.fn(def.jumpX - 1e-4);
    if (yLeft >= yMax - 0.02) {
      supMissing = true;
      supPt = { x: def.jumpX, y: yLeft };
      yMax = yLeft;
    }
  }
  if (!closed) {
    if (Math.abs(xMax - a) < (b - a) * 0.015 || Math.abs(xMax - b) < (b - a) * 0.015) supMissing = true;
    if (Math.abs(xMin - a) < (b - a) * 0.015 || Math.abs(xMin - b) < (b - a) * 0.015) infMissing = true;
  }
  return { closed, yMin, yMax, xMin, xMax, supPt, infPt, supMissing, infMissing };
}

function evalUniformBox(def, x0, eps, delta) {
  const y0 = def.fn(x0);
  if (!Number.isFinite(y0)) return { valid: false, y0: 0, overflowLeft: false, overflowRight: false, crossings: [] };
  const lo = Math.max(def.id === 'sqrt' ? 0 : def.id === 'inv' ? 0.01 : -10, x0 - delta);
  const hi = x0 + delta;
  let valid = true;
  const crossings = [];
  const N = 160;
  let prevX = lo, prevY = def.fn(lo);
  if (Number.isFinite(prevY) && Math.abs(prevY - y0) >= eps) valid = false;
  for (let i = 1; i <= N; i++) {
    const x = lo + (i / N) * (hi - lo);
    const y = def.fn(x);
    if (!Number.isFinite(y)) continue;
    if (Math.abs(y - y0) >= eps) valid = false;
    // Intersezioni con y = y0 + eps e y = y0 - eps
    for (const bound of [y0 + eps, y0 - eps]) {
      if ((prevY - bound) * (y - bound) <= 0 && Math.abs(y - prevY) > 1e-9) {
        const u = (bound - prevY) / (y - prevY);
        crossings.push({ x: prevX + u * (x - prevX), y: bound });
      }
    }
    prevX = x; prevY = y;
  }
  return { valid, y0, lo, hi, crossings };
}

/* ================= Helper di disegno Manim ================= */

function drawBadge(ctx, M, cx, cy, w, h, borderCol, alpha = 0.94) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = M.dark ? '#141418' : '#faf7f0';
  ctx.strokeStyle = borderCol;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(cx - w / 2, cy - h / 2, w, h, 8);
  else ctx.rect(cx - w / 2, cy - h / 2, w, h);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawDashed(P, x0, y0, x1, y1, color, alpha = 0.7, dash = [5, 5], width = 1.4) {
  const { ctx } = P;
  const [a, b] = P.S(x0, y0), [c, d] = P.S(x1, y1);
  ctx.save();
  ctx.strokeStyle = color;
  ctx.globalAlpha = alpha;
  ctx.lineWidth = width;
  ctx.setLineDash(dash);
  ctx.beginPath();
  ctx.moveTo(a, b);
  ctx.lineTo(c, d);
  ctx.stroke();
  ctx.restore();
}

function drawDot(P, M, wx, wy, color, r = 5.5, { active = false, halo = false, stroke = M.bg } = {}) {
  const { ctx } = P;
  const [sx, sy] = P.S(wx, wy);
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

function drawHollowDot(P, M, wx, wy, color, r = 5.8, lw = 2.2) {
  const { ctx } = P;
  const [sx, sy] = P.S(wx, wy);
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

function sampleFunction(fn, x0, x1, yMin, yMax, { n = 360, jumpAt = null, denseAt = null } = {}) {
  const segs = [];
  let cur = [];
  const xs = [];
  if (denseAt != null) {
    // Campionamento adattivo più fitto vicino a x = denseAt (es. sin(1/x))
    for (let i = 0; i <= n; i++) {
      const u = -1 + (2 * i) / n;
      const s = u < 0 ? -Math.pow(-u, 2.2) : Math.pow(u, 2.2);
      const x = denseAt + s * Math.max(Math.abs(x0 - denseAt), Math.abs(x1 - denseAt));
      if (x >= x0 && x <= x1) xs.push(x);
    }
    xs.sort((a, b) => a - b);
  } else {
    for (let i = 0; i <= n; i++) xs.push(x0 + (i / n) * (x1 - x0));
  }
  let prevX = null;
  for (const x of xs) {
    if (jumpAt != null && prevX != null && (prevX - jumpAt) * (x - jumpAt) <= 0) {
      if (cur.length >= 2) segs.push(cur);
      cur = [];
    }
    prevX = x;
    const y = fn(x);
    if (!Number.isFinite(y) || y < yMin - 2.0 || y > yMax + 2.0) {
      if (cur.length >= 2) segs.push(cur);
      cur = [];
      continue;
    }
    cur.push([x, y]);
  }
  if (cur.length >= 2) segs.push(cur);
  return segs;
}

function drawSegments(P, segs, color, { width = 2.6, alpha = 1, glow = false } = {}) {
  const { ctx } = P;
  if (!segs.length || alpha <= 0.005) return;
  const dark = P.M ? P.M.dark : false;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const trace = () => {
    ctx.beginPath();
    for (const seg of segs) {
      if (seg.length < 2) continue;
      const [sx0, sy0] = P.S(seg[0][0], seg[0][1]);
      ctx.moveTo(sx0, sy0);
      for (let i = 1; i < seg.length; i++) {
        const [sx, sy] = P.S(seg[i][0], seg[i][1]);
        ctx.lineTo(sx, sy);
      }
    }
  };
  if (dark && glow) {
    trace();
    ctx.globalAlpha = alpha * 0.24;
    ctx.strokeStyle = color;
    ctx.lineWidth = width + 5.8;
    ctx.stroke();
  }
  trace();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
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
  const pad = cam.padFn?.() ?? { top: 76, left: 24, right: 24 };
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
  const cy = pad.top + 20;
  const size = freeW < 560 ? 11.2 : 12.2;
  const w = clamp(texWidth(P, textTex, size) + 28, 180, freeW - 18);
  drawBadge(ctx, M, cx, cy, w, 31, borderCol, 0.94);
  tex(P, cx, cy + 0.5, textTex, { size, color, halo: null });
}

function drawAxisPill(P, M, cx, cy, label, bgCol, textCol = M.bg, active = false) {
  const { ctx } = P;
  const size = 11.2;
  const w = Math.max(46, texWidth(P, label, size) + 16);
  const h = 24;
  ctx.save();
  if (active) {
    ctx.fillStyle = bgCol;
    ctx.globalAlpha = 0.25;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(cx - w / 2 - 5, cy - h / 2 - 5, w + 10, h + 10, 14);
    else ctx.rect(cx - w / 2 - 5, cy - h / 2 - 5, w + 10, h + 10);
    ctx.fill();
  }
  ctx.globalAlpha = 0.96;
  ctx.fillStyle = bgCol;
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(cx - w / 2, cy - h / 2, w, h, 11);
  else ctx.rect(cx - w / 2, cy - h / 2, w, h);
  ctx.fill();
  ctx.restore();
  tex(P, cx, cy + 0.5, label, { size, color: textCol, halo: null });
  return { w, h };
}

/* ================= Scenario 1: Definizione ε–δ viva ================= */

function drawEpsDelta(P, M, st, p) {
  const { ctx, cam } = P;
  const b = cam.bounds();
  const def = FN_DEFS[p.fnType] ?? FN_DEFS.quad;
  const eps = clamp(p.eps ?? 0.40, 0.05, 1.20);
  const delta = activeDelta(st, p);
  const x0 = def.x0, L = def.L;
  const showBand = p.showBand !== false;

  const ev = evalEpsDelta(def, eps, delta);
  const statusCol = ev.valid ? M.fy : M.pos;

  drawPlaneAxes(P, M, { unit: '', xLabel: 'x', yLabel: 'y' });

  // Reset hit targets
  HIT.deltaPos = HIT.deltaNeg = HIT.epsTop = HIT.epsBot = null;

  // 1) Bande ε (orizzontale verde) e δ (verticale gialla)
  if (showBand) {
    // Banda orizzontale ε: (L − ε, L + ε)
    const [sxL, syTop] = P.S(b.x0, L + eps);
    const [sxR, syBot] = P.S(b.x1, L - eps);
    ctx.save();
    ctx.fillStyle = M.fy;
    ctx.globalAlpha = M.dark ? 0.12 : 0.10;
    ctx.fillRect(sxL, syTop, sxR - sxL, syBot - syTop);
    ctx.restore();
    drawDashed(P, b.x0, L + eps, b.x1, L + eps, M.fy, 0.78, [6, 5], 1.5);
    drawDashed(P, b.x0, L - eps, b.x1, L - eps, M.fy, 0.78, [6, 5], 1.5);

    // Banda verticale δ: (x₀ − δ, x₀ + δ)
    const [dxL, dyT] = P.S(x0 - delta, b.y1);
    const [dxR, dyB] = P.S(x0 + delta, b.y0);
    ctx.save();
    ctx.fillStyle = M.vec.acc;
    ctx.globalAlpha = M.dark ? 0.10 : 0.11;
    ctx.fillRect(dxL, dyT, dxR - dxL, dyB - dyT);
    ctx.restore();
    drawDashed(P, x0 - delta, b.y0, x0 - delta, b.y1, M.vec.acc, 0.80, [6, 5], 1.5);
    drawDashed(P, x0 + delta, b.y0, x0 + delta, b.y1, M.vec.acc, 0.80, [6, 5], 1.5);

    // Rettangolo bersaglio (x₀ − δ, x₀ + δ) × (L − ε, L + ε)
    ctx.save();
    ctx.strokeStyle = statusCol;
    ctx.globalAlpha = 0.88;
    ctx.lineWidth = 2.0;
    ctx.strokeRect(dxL, syTop, dxR - dxL, syBot - syTop);
    ctx.restore();
  }

  // Linea orizzontale del limite L e linea verticale di x₀
  drawDashed(P, b.x0, L, b.x1, L, M.fy, 0.45, [3, 4], 1.2);
  drawDashed(P, x0, 0, x0, L, M.muted, 0.48, [3, 4], 1.2);

  // 2) Curva di base f(x)
  const jumpAt = def.id === 'jump' ? 0 : def.id === 'osc' ? 0 : null;
  const denseAt = def.id === 'osc' ? 0 : null;
  const baseSegs = sampleFunction(def.fn, b.x0, b.x1, b.y0, b.y1, {
    n: def.id === 'osc' ? 900 : 320,
    jumpAt,
    denseAt,
  });
  drawSegments(P, baseSegs, M.neg, { width: 2.3, alpha: showBand ? 0.50 : 0.92, glow: false });

  // 3) Tratto evidenziato di f(x) dentro (x₀ − δ, x₀ + δ) \ {x₀} — verde dentro ε, rosso fuori!
  if (def.id === 'jump') {
    drawSegments(P, [[[x0 - delta, 0.5], [x0 - 0.005, 0.5]]], Math.abs(0.5 - L) < eps ? M.fy : M.pos, { width: 4.0, alpha: 1, glow: true });
    drawSegments(P, [[[x0, 1.5], [x0 + delta, 1.5]]], Math.abs(1.5 - L) < eps ? M.fy : M.pos, { width: 4.0, alpha: 1, glow: true });
  } else if (def.id === 'osc') {
    // Disegna con alta densità e separa segmenti dentro / fuori dalla banda ε
    const lo = Math.max(b.x0, x0 - delta), hi = Math.min(b.x1, x0 + delta);
    const inSegs = [], outSegs = [];
    let curIn = [], curOut = [];
    const nOsc = 1200;
    for (let i = 0; i <= nOsc; i++) {
      const u = -1 + (2 * i) / nOsc;
      const s = u < 0 ? -Math.pow(-u, 2.3) : Math.pow(u, 2.3);
      const x = x0 + s * delta;
      if (Math.abs(x) < 0.004 || x < lo || x > hi) {
        if (curIn.length >= 2) inSegs.push(curIn);
        if (curOut.length >= 2) outSegs.push(curOut);
        curIn = []; curOut = [];
        continue;
      }
      const y = Math.sin(1 / x);
      const ok = Math.abs(y - L) < eps;
      if (ok) {
        curIn.push([x, y]);
        if (curOut.length >= 2) outSegs.push(curOut);
        curOut = [];
      } else {
        curOut.push([x, y]);
        if (curIn.length >= 2) inSegs.push(curIn);
        curIn = [];
      }
    }
    if (curIn.length >= 2) inSegs.push(curIn);
    if (curOut.length >= 2) outSegs.push(curOut);
    drawSegments(P, inSegs, M.fy, { width: 3.1, alpha: 0.95, glow: true });
    drawSegments(P, outSegs, M.pos, { width: 3.1, alpha: 0.98, glow: true });
  } else {
    const lo = Math.max(b.x0, x0 - delta), hi = Math.min(b.x1, x0 + delta);
    const inSegs = [], outSegs = [];
    let curIn = [], curOut = [];
    const N = 260;
    for (let i = 0; i <= N; i++) {
      const x = lo + (i / N) * (hi - lo);
      if (Math.abs(x - x0) < 1e-4 && def.hole) {
        if (curIn.length >= 2) inSegs.push(curIn);
        if (curOut.length >= 2) outSegs.push(curOut);
        curIn = []; curOut = [];
        continue;
      }
      const y = def.fn(x);
      if (!Number.isFinite(y)) continue;
      const ok = Math.abs(y - L) < eps;
      if (ok) {
        curIn.push([x, y]);
        if (curOut.length >= 2) { curOut.push([x, y]); outSegs.push(curOut); curOut = []; }
      } else {
        curOut.push([x, y]);
        if (curIn.length >= 2) { curIn.push([x, y]); inSegs.push(curIn); curIn = []; }
      }
    }
    if (curIn.length >= 2) inSegs.push(curIn);
    if (curOut.length >= 2) outSegs.push(curOut);
    drawSegments(P, inSegs, M.fy, { width: 3.9, alpha: 1, glow: true });
    drawSegments(P, outSegs, M.pos, { width: 4.1, alpha: 1, glow: true });
  }

  // 4) Proiezione reale dell'immagine f((x₀ − δ, x₀ + δ) \ {x₀}) sull'asse y!
  const [ayX] = P.S(0, 0);
  if (showBand) {
    const barX = clamp(ayX, 24, cam.w - 24);
    if (ev.disjoint) {
      for (const yVal of ev.disjoint) {
        const ok = Math.abs(yVal - L) < eps;
        drawDot(P, M, 0, yVal, ok ? M.fy : M.pos, 6.4, { halo: true });
      }
      drawDashed(P, x0 - delta * 0.5, 0.5, 0, 0.5, Math.abs(0.5 - L) < eps ? M.fy : M.pos, 0.55, [3, 4], 1.2);
      drawDashed(P, x0 + delta * 0.5, 1.5, 0, 1.5, Math.abs(1.5 - L) < eps ? M.fy : M.pos, 0.55, [3, 4], 1.2);
    } else if (Number.isFinite(ev.yMin) && Number.isFinite(ev.yMax)) {
      const [, yTopS] = P.S(0, ev.yMax);
      const [, yBotS] = P.S(0, ev.yMin);
      const [, limTopS] = P.S(0, L + eps);
      const [, limBotS] = P.S(0, L - eps);

      // Bagliore della barra immagine reale sull'asse y
      ctx.save();
      ctx.lineCap = 'round';
      const drawBarSeg = (sy0, sy1, col) => {
        if (sy1 - sy0 < 0.5) return;
        if (M.dark) {
          ctx.globalAlpha = 0.30;
          ctx.strokeStyle = col;
          ctx.lineWidth = 14;
          ctx.beginPath(); ctx.moveTo(barX, sy0); ctx.lineTo(barX, sy1); ctx.stroke();
        }
        ctx.globalAlpha = 0.96;
        ctx.strokeStyle = col;
        ctx.lineWidth = 7.2;
        ctx.beginPath(); ctx.moveTo(barX, sy0); ctx.lineTo(barX, sy1); ctx.stroke();
      };
      // Parte sopra L + ε (rossa)
      if (yTopS < limTopS) drawBarSeg(yTopS, Math.min(yBotS, limTopS), M.pos);
      // Parte dentro (L − ε, L + ε) (verde)
      const in0 = Math.max(yTopS, limTopS);
      const in1 = Math.min(yBotS, limBotS);
      if (in1 > in0) drawBarSeg(in0, in1, M.fy);
      // Parte sotto L − ε (rossa)
      if (yBotS > limBotS) drawBarSeg(Math.max(yTopS, limBotS), yBotS, M.pos);
      ctx.restore();

      // Linee guida tratteggiate verso gli estremi dell'immagine
      drawDashed(P, x0, ev.yMax, 0, ev.yMax, ev.yMax > L + eps ? M.pos : M.fy, 0.45, [3, 4], 1.1);
      drawDashed(P, x0, ev.yMin, 0, ev.yMin, ev.yMin < L - eps ? M.pos : M.fy, 0.45, [3, 4], 1.1);
    }
  }

  // 5) Punti speciali: buco eliminabile / salto / punto (x₀, L)
  if (def.hole) {
    drawHollowDot(P, M, def.hole.x, def.hole.y, M.neg, 6.2, 2.5);
    const [hx, hy] = P.S(def.hole.x, def.hole.y);
    tex(P, hx + 16, hy - 14, '\\text{buco } (x \\neq 1)', { size: 11.2, color: M.muted, align: 'left', halo: M.bg });
  } else if (def.id === 'jump') {
    drawHollowDot(P, M, 0, 0.5, M.neg, 5.8, 2.3);
    drawDot(P, M, 0, 1.5, M.neg, 5.5, { halo: false });
    drawHollowDot(P, M, 0, L, M.fy, 5.2, 2.0);
  } else if (def.id === 'osc') {
    drawHollowDot(P, M, 0, 0, M.fy, 5.2, 2.0);
  } else {
    drawDot(P, M, x0, L, ev.valid ? M.fy : M.field, 5.6, { halo: true });
  }

  // Buco sull'asse x per l'intorno bucato x ≠ x₀
  drawHollowDot(P, M, x0, 0, M.vec.acc, 4.8, 2.1);

  // 6) Maniglie trascinabili ≥ 44 px: δ su x₀ + δ, ε su L + ε
  if (showBand) {
    const padE = cam.padFn?.() ?? { top: 76, left: 20, right: 20, bottom: 32 };
    const isMobE = cam.w <= 680;
    const minYE = isMobE ? ((isMobileSheet() ? Math.max(60, padE.top) : mobileTopClear(cam, padE.top)) + 44) : 80;
    const maxYE = isMobE ? (cam.h - padE.bottom - 14) : (cam.h - 24);
    const [, axisYS] = P.S(0, 0);
    const [dpx, dpy] = P.S(x0 + delta, 0);
    const [dnx] = P.S(x0 - delta, 0);
    const [, dyTop] = P.S(0, b.y1);
    const [, dyBot] = P.S(0, b.y0);
    const dActive = hoverKind === 'delta' || dragKind === 'delta';
    HIT.deltaPos = { x: dpx, y: dpy, y0: dyTop, y1: dyBot };
    HIT.deltaNeg = { x: dnx, y: dpy, y0: dyTop, y1: dyBot };

    drawDot(P, M, x0 + delta, 0, M.vec.acc, 6.2, { active: dActive, halo: true });
    drawAxisPill(P, M, isMobE ? clamp(dpx, 34, cam.w - 34) : dpx, clamp(axisYS + 26, minYE, Math.max(minYE, maxYE)), `x_0+\\delta`, M.vec.acc, M.dark ? '#111' : '#fff', dActive);

    // Maniglia ε su L + ε (posizionata sul lato sinistro dell'asse y oppure destra se fuori bordo)
    const epsX = isMobE
      ? clamp(ayX < 70 ? ayX + 46 : ayX - 42, 34, cam.w - 34)
      : clamp(ayX < padE.left + 90 ? ayX + 52 : ayX - 48, padE.left + 40, cam.w - padE.right - 46);
    const [, ety] = P.S(0, L + eps);
    const [, eby] = P.S(0, L - eps);
    const [ex0] = P.S(b.x0, 0);
    const [ex1] = P.S(b.x1, 0);
    const eActive = hoverKind === 'eps' || dragKind === 'eps';
    HIT.epsTop = { x: epsX, y: ety, x0: ex0, x1: ex1 };
    HIT.epsBot = { x: epsX, y: eby, x0: ex0, x1: ex1 };

    drawDot(P, M, 0, L + eps, M.fy, 6.2, { active: eActive, halo: true });
    drawAxisPill(P, M, epsX, isMobE ? clamp(ety, minYE, Math.max(minYE, maxYE)) : ety, `L+\\varepsilon`, M.fy, M.dark ? '#0b0b0d' : '#fff', eActive);
  }

  // 7) Badge stato live
  const badgeTex = ev.valid
    ? (cam.w <= 680
      ? `✓\\ |f(x)-L|<\\varepsilon\\ \\text{in } (x_0\\pm\\delta)`
      : `✓\\ |f(x) - L| < \\varepsilon\\ \\text{per ogni } x ∈ (x_0 - \\delta,\\, x_0 + \\delta) ∖ \\{x_0\\}`)
    : !ev.existsDelta
      ? `✗\\ \\text{Nessun } \\delta > 0 \\text{ funziona!}`
      : (cam.w <= 680
        ? `✗\\ \\delta\\ \\text{troppo grande (esce da } L\\pm\\varepsilon)`
        : `✗\\ \\delta \\text{ troppo grande: l’immagine esce da } (L - \\varepsilon,\\, L + \\varepsilon)`);
  drawTopBadge(P, M, badgeTex, statusCol, ev.valid ? M.fy : M.pos);

  // Etichetta funzione in basso a destra
  const pad = cam.padFn?.() ?? { right: 24, bottom: 24 };
  tex(P, cam.w - pad.right - 16, cam.h - pad.bottom - 20, `${def.canvasTex ?? def.tex}`, { size: cam.w <= 680 ? 11.0 : 12.6, color: M.neg, align: 'right', halo: M.bg });
}

/* ================= Scenario 2: Teorema di Bolzano e bisezione ================= */

function drawBolzano(P, M, st, p) {
  const { ctx, cam } = P;
  const b = cam.bounds();
  const { def, a, b: bEnd } = getBolzInterval(p);
  const k = activeBisectK(st, p);
  const bis = computeBisection(def, a, bEnd, k);

  drawPlaneAxes(P, M, { unit: '', xLabel: 'x', yLabel: 'y' });
  HIT.a = HIT.b = HIT.deltaPos = HIT.deltaNeg = HIT.epsTop = HIT.epsBot = HIT.x0 = null;

  // 1) Fascia verticale dell'intervallo attuale [a_k, b_k]
  const cur = bis.cur;
  const [sxA, syTop] = P.S(cur.a, b.y1);
  const [sxB, syBot] = P.S(cur.b, b.y0);
  ctx.save();
  ctx.fillStyle = bis.opposite && def.continuous ? M.field : M.pos;
  ctx.globalAlpha = M.dark ? 0.11 : 0.09;
  ctx.fillRect(sxA, syTop, sxB - sxA, syBot - syTop);
  ctx.restore();

  // Passi precedenti della bisezione (sfumati a tenaglia sull'asse x)
  for (let i = 0; i < bis.steps.length - 1; i++) {
    const s = bis.steps[i];
    const [pA, pY] = P.S(s.a, 0);
    const [pB] = P.S(s.b, 0);
    ctx.save();
    ctx.strokeStyle = M.muted;
    ctx.globalAlpha = 0.25 + 0.35 * (i / Math.max(1, bis.steps.length - 1));
    ctx.lineWidth = 3.0;
    ctx.beginPath(); ctx.moveTo(pA, pY); ctx.lineTo(pB, pY); ctx.stroke();
    ctx.restore();
  }

  // Segmento evidenziato [a_k, b_k] sull'asse x
  const [cAx, axisY] = P.S(cur.a, 0);
  const [cBx] = P.S(cur.b, 0);
  ctx.save();
  ctx.strokeStyle = bis.opposite && def.continuous ? M.field : M.pos;
  ctx.lineWidth = 5.5;
  ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(cAx, axisY); ctx.lineTo(cBx, axisY); ctx.stroke();
  ctx.restore();

  // 2) Curva f(x)
  const segs = sampleFunction(def.fn, b.x0, b.x1, b.y0, b.y1, {
    n: 360,
    jumpAt: def.jumpX ?? null,
  });
  drawSegments(P, segs, M.neg, { width: 2.6, alpha: 0.92, glow: true });

  // 3) Estremi a e b iniziali (f(a) e f(b) colorati per segno)
  const fa = def.fn(a), fb = def.fn(bEnd);
  const colA = fa < 0 ? M.neg : M.pos;
  const colB = fb < 0 ? M.neg : M.pos;
  drawDashed(P, a, 0, a, fa, colA, 0.72, [4, 4], 1.5);
  drawDashed(P, bEnd, 0, bEnd, fb, colB, 0.72, [4, 4], 1.5);
  drawDot(P, M, a, fa, colA, 6.0, { halo: true });
  drawDot(P, M, bEnd, fb, colB, 6.0, { halo: true });

  const padTopB = cam.w <= 680 ? ((isMobileSheet() ? Math.max(60, cam.padFn?.().top ?? 64) : mobileTopClear(cam, cam.padFn?.().top ?? 76)) - 6) : (cam.padFn?.().top ?? 76);
  const padBotB = cam.padFn?.().bottom ?? 32;
  const [faX, faY] = P.S(a, fa);
  const [fbX, fbY] = P.S(bEnd, fb);
  const faLabY = clamp(faY + (fa < 0 ? 18 : -18), padTopB + 52, Math.max(padTopB + 52, cam.h - padBotB - 18));
  const fbLabY = clamp(fbY + (fb < 0 ? 18 : -18), padTopB + 52, Math.max(padTopB + 52, cam.h - padBotB - 18));
  tex(P, cam.w <= 680 ? clamp(faX - 8, 66, cam.w - 16) : faX - 8, faLabY, `f(a)=${tn(fa, 2)}`, { size: cam.w <= 680 ? 10.2 : 11.4, color: colA, align: 'right', halo: M.bg });
  tex(P, cam.w <= 680 ? clamp(fbX + 8, 16, cam.w - 66) : fbX + 8, fbLabY, `f(b)=${tn(fb, 2)}`, { size: cam.w <= 680 ? 10.2 : 11.4, color: colB, align: 'left', halo: M.bg });

  // Punto salto nel controesempio discontinuo
  if (!def.continuous && def.jumpX != null) {
    drawHollowDot(P, M, def.jumpX, def.fn(def.jumpX - 1e-4), M.neg, 6.0, 2.3);
    drawDot(P, M, def.jumpX, def.fn(def.jumpX + 1e-4), M.pos, 5.4, { halo: false });
    drawDashed(P, def.jumpX, def.fn(def.jumpX - 1e-4), def.jumpX, def.fn(def.jumpX + 1e-4), M.pos, 0.65, [4, 4], 1.4);
  }

  // 4) Punto medio corrente m_k e zero esatto c
  if (bis.opposite && def.continuous) {
    drawDashed(P, cur.m, 0, cur.m, cur.fm, M.field, 0.85, [4, 3], 1.5);
    drawDot(P, M, cur.m, cur.fm, M.field, 5.4, { halo: false });
    drawDot(P, M, cur.m, 0, M.field, 6.6, { halo: true });
    if (def.exactRoot != null && def.exactRoot > a && def.exactRoot < bEnd) {
      drawHollowDot(P, M, def.exactRoot, 0, M.fy, 8.2, 2.1);
    }
    const [mx, my] = P.S(cur.m, 0);
    tex(P, mx, my - 22, `m_{${k}} = ${tn(cur.m, 3)}`, { size: 11.8, color: M.field, halo: M.bg });
  }

  // 5) Maniglie trascinabili a e b sull'asse x
  const [haX, haY] = P.S(a, 0);
  const [hbX, hbY] = P.S(bEnd, 0);
  HIT.a = { x: haX, y: haY };
  HIT.b = { x: hbX, y: hbY };
  const aAct = hoverKind === 'a' || dragKind === 'a';
  const bAct = hoverKind === 'b' || dragKind === 'b';
  drawDot(P, M, a, 0, M.vec.acc, 6.0, { active: aAct, halo: true });
  drawDot(P, M, bEnd, 0, M.vec.acc, 6.0, { active: bAct, halo: true });
  drawAxisPill(P, M, cam.w <= 680 ? clamp(haX, 24, cam.w - 24) : haX, clamp(axisY + 26, padTopB + 46, Math.max(padTopB + 46, cam.h - padBotB - 14)), `a`, M.vec.acc, M.dark ? '#111' : '#fff', aAct);
  drawAxisPill(P, M, cam.w <= 680 ? clamp(hbX, 24, cam.w - 24) : hbX, clamp(axisY + 26, padTopB + 46, Math.max(padTopB + 46, cam.h - padBotB - 14)), `b`, M.vec.acc, M.dark ? '#111' : '#fff', bAct);

  // 6) Badge superiore
  const ok = def.continuous && bis.opposite;
  const badgeTex = !def.continuous
    ? (cam.w <= 680 ? `✗\\ \\text{Discontinua: nessuno zero}` : `✗\\ \\text{Funzione discontinua: } f(a)f(b)<0 \\text{ ma nessuno zero!}`)
    : !bis.opposite
      ? (cam.w <= 680 ? `✗\\ f(a)f(b)\\ge 0:\\ \\text{sposta } a\\text{ o } b` : `✗\\ f(a) \\cdot f(b) \\ge 0 :\\ \\text{sposta } a \\text{ o } b \\text{ per cambiare segno}`)
      : (cam.w <= 680
        ? `✓\\ k=${k}:\\ [${tn(cur.a, 2)},${tn(cur.b, 2)}]\\ \\Delta=${tn(cur.b - cur.a, 2)}`
        : `✓\\ k = ${k}:\\ [a_{${k}},\\, b_{${k}}] = [${tn(cur.a, 3)},\\, ${tn(cur.b, 3)}]\\quad \\text{ampiezza } = ${tn(cur.b - cur.a, 3)}`);
  drawTopBadge(P, M, badgeTex, ok ? M.fy : M.pos, ok ? M.fy : M.pos);

  const pad = cam.padFn?.() ?? { right: 24, bottom: 24 };
  tex(P, cam.w - pad.right - 16, cam.h - pad.bottom - 20, def.canvasTex ?? def.tex, { size: cam.w <= 680 ? 11.0 : 12.6, color: M.neg, align: 'right', halo: M.bg });
}

/* ================= Scenario 3: Teorema di Weierstrass ================= */

function drawWeierstrass(P, M, st, p) {
  const { ctx, cam } = P;
  const b = cam.bounds();
  const { def, a, b: bEnd } = getWeierInterval(p);
  const res = analyzeWeierstrass(def, a, bEnd, p.domainType ?? 'closed');

  drawPlaneAxes(P, M, { unit: '', xLabel: 'x', yLabel: 'y' });
  HIT.deltaPos = HIT.deltaNeg = HIT.epsTop = HIT.epsBot = HIT.x0 = null;

  // 1) Fascia verticale del dominio [a, b]
  const [sxA, syT] = P.S(a, b.y1);
  const [sxB, syB] = P.S(bEnd, b.y0);
  ctx.save();
  ctx.fillStyle = M.vec.acc;
  ctx.globalAlpha = M.dark ? 0.08 : 0.08;
  ctx.fillRect(sxA, syT, sxB - sxA, syB - syT);
  ctx.restore();
  drawDashed(P, a, b.y0, a, b.y1, M.vec.acc, 0.55, [5, 5], 1.3);
  drawDashed(P, bEnd, b.y0, bEnd, b.y1, M.vec.acc, 0.55, [5, 5], 1.3);

  // Curva esterna attenuata
  const fullSegs = sampleFunction(def.fn, b.x0, b.x1, b.y0, b.y1, { n: 320, jumpAt: def.jumpX ?? null });
  drawSegments(P, fullSegs, M.neg, { width: 1.9, alpha: 0.34, glow: false });

  // Curva dentro [a, b] luminosa
  const inSegs = sampleFunction(def.fn, a, bEnd, b.y0, b.y1, { n: 260, jumpAt: def.jumpX ?? null });
  drawSegments(P, inSegs, M.neg, { width: 3.6, alpha: 1, glow: true });

  // 2) Barra immagine [m, M] sull'asse y
  const [ayX] = P.S(0, 0);
  const [, maxY] = P.S(0, res.yMax);
  const [, minY] = P.S(0, res.yMin);
  ctx.save();
  ctx.strokeStyle = M.fx;
  ctx.globalAlpha = 0.85;
  ctx.lineWidth = 6.5;
  ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(ayX, maxY); ctx.lineTo(ayX, minY); ctx.stroke();
  ctx.restore();

  // 3) Linee orizzontali e punti di massimo M / minimo m
  drawDashed(P, b.x0, res.yMax, b.x1, res.yMax, M.pos, 0.65, [6, 4], 1.4);
  drawDashed(P, b.x0, res.yMin, b.x1, res.yMin, M.fx, 0.65, [6, 4], 1.4);
  drawDashed(P, res.supPt.x, 0, res.supPt.x, res.supPt.y, M.pos, 0.45, [3, 4], 1.2);
  drawDashed(P, res.infPt.x, 0, res.infPt.x, res.infPt.y, M.fx, 0.45, [3, 4], 1.2);

  if (res.supMissing) drawHollowDot(P, M, res.supPt.x, res.supPt.y, M.pos, 6.8, 2.6);
  else drawDot(P, M, res.supPt.x, res.supPt.y, M.pos, 6.6, { halo: true });

  if (res.infMissing) drawHollowDot(P, M, res.infPt.x, res.infPt.y, M.fx, 6.8, 2.6);
  else drawDot(P, M, res.infPt.x, res.infPt.y, M.fx, 6.6, { halo: true });

  const padW = cam.padFn?.() ?? { top: 76, right: 24, bottom: 24 };
  const minYW = cam.w <= 680 ? ((isMobileSheet() ? Math.max(60, padW.top) : mobileTopClear(cam, padW.top)) + 44) : 40;
  const maxYW = cam.w <= 680 ? (cam.h - padW.bottom - 14) : (cam.h - 20);
  const [mxX, mxY] = P.S(res.supPt.x, res.supPt.y);
  const [mnX, mnY] = P.S(res.infPt.x, res.infPt.y);
  tex(P, cam.w <= 680 ? clamp(mxX, 46, cam.w - 46) : mxX, clamp(mxY - 22, minYW, Math.max(minYW, maxYW)), `${res.supMissing ? 'sup' : 'M'} = ${tn(res.yMax, 2)}`, { size: cam.w <= 680 ? 10.8 : 12.2, color: M.pos, halo: M.bg });
  tex(P, cam.w <= 680 ? clamp(mnX, 46, cam.w - 46) : mnX, clamp(mnY + 22, minYW, Math.max(minYW, maxYW)), `${res.infMissing ? 'inf' : 'm'} = ${tn(res.yMin, 2)}`, { size: cam.w <= 680 ? 10.8 : 12.2, color: M.fx, halo: M.bg });

  // Estremi a e b sulla curva (pieni se chiuso, vuoti se aperto)
  const fa = def.fn(a), fb = def.fn(bEnd);
  if (res.closed) {
    drawDot(P, M, a, fa, M.vec.acc, 4.8, { halo: false });
    drawDot(P, M, bEnd, fb, M.vec.acc, 4.8, { halo: false });
  } else {
    drawHollowDot(P, M, a, fa, M.vec.acc, 5.6, 2.2);
    drawHollowDot(P, M, bEnd, fb, M.vec.acc, 5.6, 2.2);
  }

  // Punto di salto se discontinuo
  if (!def.continuous && def.jumpX != null) {
    drawDot(P, M, def.jumpX, def.fn(def.jumpX + 1e-4), M.neg, 5.0, { halo: false });
  }

  // 4) Maniglie trascinabili a e b sull'asse x
  const [haX, haY] = P.S(a, 0);
  const [hbX, hbY] = P.S(bEnd, 0);
  HIT.a = { x: haX, y: haY };
  HIT.b = { x: hbX, y: hbY };
  const aAct = hoverKind === 'a' || dragKind === 'a';
  const bAct = hoverKind === 'b' || dragKind === 'b';
  if (res.closed) {
    drawDot(P, M, a, 0, M.vec.acc, 6.0, { active: aAct, halo: true });
    drawDot(P, M, bEnd, 0, M.vec.acc, 6.0, { active: bAct, halo: true });
  } else {
    drawHollowDot(P, M, a, 0, M.vec.acc, 6.2, 2.5);
    drawHollowDot(P, M, bEnd, 0, M.vec.acc, 6.2, 2.5);
  }
  drawAxisPill(P, M, cam.w <= 680 ? clamp(haX, 24, cam.w - 24) : haX, clamp(haY + 26, minYW, Math.max(minYW, maxYW)), `a`, M.vec.acc, M.dark ? '#111' : '#fff', aAct);
  drawAxisPill(P, M, cam.w <= 680 ? clamp(hbX, 24, cam.w - 24) : hbX, clamp(hbY + 26, minYW, Math.max(minYW, maxYW)), `b`, M.vec.acc, M.dark ? '#111' : '#fff', bAct);

  // 5) Badge stato
  const ok = !res.supMissing && !res.infMissing;
  const badgeTex = ok
    ? (cam.w <= 680
      ? `✓\\ M=${tn(res.yMax, 2)},\\ m=${tn(res.yMin, 2)}\\ \\text{raggiunti}`
      : `✓\\ \\text{Massimo } M = ${tn(res.yMax, 2)}\\ \\text{e minimo } m = ${tn(res.yMin, 2)}\\ \\text{raggiunti}`)
    : !def.continuous
      ? (cam.w <= 680 ? `✗\\ \\text{Discontinua: estremo mancante}` : `✗\\ \\text{Discontinuità: estremo non raggiunto (pallino vuoto)}`)
      : (cam.w <= 680 ? `✗\\ (a,b)\\ \\text{aperto: estremo escluso}` : `✗\\ \\text{Intervallo aperto } (a, b):\\ \\text{estremo escluso!}`);
  drawTopBadge(P, M, badgeTex, ok ? M.fy : M.pos, ok ? M.fy : M.pos);

  const pad = cam.padFn?.() ?? { right: 24, bottom: 24 };
  tex(P, cam.w - pad.right - 16, cam.h - pad.bottom - 20, def.canvasTex ?? def.tex, { size: cam.w <= 680 ? 11.0 : 12.6, color: M.neg, align: 'right', halo: M.bg });
}

/* ================= Scenario 4: Continuità uniforme vs semplice ================= */

function drawUniform(P, M, st, p) {
  const { ctx, cam } = P;
  const b = cam.bounds();
  const def = UNIF_DEFS[p.unifType] ?? UNIF_DEFS.quad;
  const eps = clamp(p.eps ?? def.defEps, 0.08, 1.2);
  const delta = clamp(p.delta ?? def.defDelta, 0.04, 1.2);
  const x0 = getUnifX0(st, p);
  const ev = evalUniformBox(def, x0, eps, delta);
  const boxCol = ev.valid ? M.fy : M.pos;

  drawPlaneAxes(P, M, { unit: '', xLabel: 'x', yLabel: 'y' });
  HIT.deltaPos = HIT.deltaNeg = HIT.epsTop = HIT.epsBot = HIT.a = HIT.b = null;

  // 1) Curva f(x)
  const domMin = def.id === 'sqrt' ? 0 : def.id === 'inv' ? 0.02 : b.x0;
  const baseSegs = sampleFunction(def.fn, Math.max(b.x0, domMin), b.x1, b.y0, b.y1, { n: 360 });
  drawSegments(P, baseSegs, M.neg, { width: 2.5, alpha: 0.72, glow: false });

  // 2) Scatola rettangolare mobile 2δ × 2ε centrata in (x₀, f(x₀))
  const [bxL, byT] = P.S(x0 - delta, ev.y0 + eps);
  const [bxR, byB] = P.S(x0 + delta, ev.y0 - eps);
  ctx.save();
  ctx.fillStyle = boxCol;
  ctx.globalAlpha = M.dark ? 0.14 : 0.12;
  ctx.fillRect(bxL, byT, bxR - bxL, byB - byT);
  ctx.globalAlpha = 0.94;
  ctx.strokeStyle = boxCol;
  ctx.lineWidth = 2.4;
  ctx.strokeRect(bxL, byT, bxR - bxL, byB - byT);
  ctx.restore();

  // Tratto della curva dentro la fascia x₀ ± δ
  const lo = Math.max(domMin, x0 - delta), hi = x0 + delta;
  const inSegs = [], outSegs = [];
  let cIn = [], cOut = [];
  const N = 180;
  for (let i = 0; i <= N; i++) {
    const x = lo + (i / N) * (hi - lo);
    const y = def.fn(x);
    if (!Number.isFinite(y)) continue;
    if (Math.abs(y - ev.y0) < eps) {
      cIn.push([x, y]);
      if (cOut.length >= 2) { cOut.push([x, y]); outSegs.push(cOut); cOut = []; }
    } else {
      cOut.push([x, y]);
      if (cIn.length >= 2) { cIn.push([x, y]); inSegs.push(cIn); cIn = []; }
    }
  }
  if (cIn.length >= 2) inSegs.push(cIn);
  if (cOut.length >= 2) outSegs.push(cOut);
  drawSegments(P, inSegs, M.fy, { width: 3.8, alpha: 1, glow: true });
  drawSegments(P, outSegs, M.pos, { width: 4.1, alpha: 1, glow: true });

  // Punti in cui la curva taglia i bordi superiore/inferiore
  for (const cr of ev.crossings) {
    drawDot(P, M, cr.x, cr.y, M.pos, 5.2, { halo: true });
  }

  // Etichette dimensioni scatola
  const epsOnLeft = cam.w <= 680 && bxR + 10 > cam.w - 66;
  tex(P, cam.w <= 680 ? clamp((bxL + bxR) * 0.5, 44, cam.w - 44) : (bxL + bxR) * 0.5, byB + 16, `2\\delta = ${tn(2 * delta, 2)}`, { size: cam.w <= 680 ? 10.2 : 11.2, color: M.vec.acc, halo: M.bg });
  tex(P, epsOnLeft ? bxL - 8 : bxR + 10, (byT + byB) * 0.5, `2\\varepsilon = ${tn(2 * eps, 2)}`, { size: cam.w <= 680 ? 10.2 : 11.2, color: boxCol, align: epsOnLeft ? 'right' : 'left', halo: M.bg });

  // Proiezione x₀ sull'asse x
  drawDashed(P, x0, 0, x0, ev.y0, M.vec.acc, 0.55, [4, 4], 1.3);

  // Maniglia centrale trascinabile (x₀, f(x₀))
  const [hx, hy] = P.S(x0, ev.y0);
  HIT.x0 = { x: hx, y: hy };
  const active = hoverKind === 'x0' || dragKind === 'x0';
  drawDot(P, M, x0, ev.y0, boxCol, 6.6, { active, halo: true });

  // Badge superiore
  const badgeTex = ev.valid
    ? (cam.w <= 680
      ? (def.uniform ? `✓\\ \\text{Scatola verde (} x_0=${tn(x0, 2)} \\text{)}` : `✓\\ \\text{Regge in } x_0=${tn(x0, 2)}\\ \\text{(trascina } x_0\\text{)}`)
      : (def.uniform
        ? `✓\\ \\text{Scatola verde: la curva esce solo dai lati (} x_0 = ${tn(x0, 2)} \\text{)}`
        : `✓\\ \\text{Qui regge (} x_0 = ${tn(x0, 2)} \\text{), ma trascina } x_0 \\text{ per romperla!}`))
    : (cam.w <= 680
      ? `✗\\ \\text{Taglia sopra/sotto (} x_0=${tn(x0, 2)} \\text{)}`
      : `✗\\ \\text{La curva taglia sopra/sotto in } x_0 = ${tn(x0, 2)} :\\ \\delta \\text{ non basta!}`);
  drawTopBadge(P, M, badgeTex, boxCol, boxCol);

  const pad = cam.padFn?.() ?? { right: 24, bottom: 24 };
  tex(P, cam.w - pad.right - 16, cam.h - pad.bottom - 20, def.tex, { size: cam.w <= 680 ? 11.0 : 12.6, color: M.neg, align: 'right', halo: M.bg });
}

/* ================= Hit testing per trascinamento diretto ================= */

function hitTest(sx, sy, p) {
  if (!p) return null;
  if (p.scene === 'epsdelta' && p.showBand !== false) {
    // Prima le pillole ≥ 44×44 px
    if (HIT.deltaPos && Math.hypot(sx - HIT.deltaPos.x, sy - HIT.deltaPos.y) <= 28) return 'delta';
    if (HIT.epsTop && Math.abs(sx - HIT.epsTop.x) <= 44 && Math.abs(sy - HIT.epsTop.y) <= 24) return 'eps';
    // Poi le intere linee verticali δ o orizzontali ε
    if (HIT.deltaPos && Math.abs(sx - HIT.deltaPos.x) <= 18 && sy >= HIT.deltaPos.y0 && sy <= HIT.deltaPos.y1) return 'delta';
    if (HIT.deltaNeg && Math.abs(sx - HIT.deltaNeg.x) <= 18 && sy >= HIT.deltaNeg.y0 && sy <= HIT.deltaNeg.y1) return 'delta';
    if (HIT.epsTop && Math.abs(sy - HIT.epsTop.y) <= 16 && sx >= HIT.epsTop.x0 && sx <= HIT.epsTop.x1) return 'eps';
    if (HIT.epsBot && Math.abs(sy - HIT.epsBot.y) <= 16 && sx >= HIT.epsBot.x0 && sx <= HIT.epsBot.x1) return 'eps';
  }
  if (p.scene === 'bolzano' || p.scene === 'weierstrass') {
    const da = HIT.a ? Math.hypot(sx - HIT.a.x, sy - (HIT.a.y + 12)) : Infinity;
    const db = HIT.b ? Math.hypot(sx - HIT.b.x, sy - (HIT.b.y + 12)) : Infinity;
    if (da <= 34 || db <= 34) return da <= db ? 'a' : 'b';
  }
  if (p.scene === 'uniform' && HIT.x0) {
    if (Math.hypot(sx - HIT.x0.x, sy - HIT.x0.y) <= 32) return 'x0';
  }
  return null;
}

/* ================= Esperimento esportato ================= */

export default {
  id: 'limits',
  title: 'Limiti e continuità',
  subtitle: 'Definizione ε–δ viva, Bolzano con bisezione, Weierstrass e continuità uniforme',
  timeUnit: '',

  params: [
    { key: 'scene', type: 'select', label: 'Scenario', value: 'epsdelta', refit: true, options: [
      { value: 'epsdelta', label: 'Definizione ε–δ viva' },
      { value: 'bolzano', label: 'Bolzano e bisezione' },
      { value: 'weierstrass', label: 'Teorema di Weierstrass' },
      { value: 'uniform', label: 'Continuità uniforme' },
    ] },
    { key: 'fnType', showIf: p => p.scene === 'epsdelta', type: 'select', label: 'Funzione f(x)', value: 'quad', refit: true, tune: true, options: [
      { value: 'quad', label: 'x² / 2  (continua in x₀ = 1)' },
      { value: 'hole', label: '(x² − 1)/(x − 1)  (buco in x₀ = 1)' },
      { value: 'cubic', label: 'x³/4 − x + 1  (x₀ = 1,6)' },
      { value: 'jump', label: 'Salto di ampiezza 1  (x₀ = 0)' },
      { value: 'osc', label: 'sin(1/x)  (oscillazione in x₀ = 0)' },
    ] },
    { key: 'eps', showIf: p => p.scene === 'epsdelta' || p.scene === 'uniform', label: 'Tolleranza ε', short: 'ε', unit: '', min: 0.05, max: 1.20, step: 0.01, value: 0.45, quick: true, tune: true },
    { key: 'delta', showIf: p => p.scene === 'epsdelta' || p.scene === 'uniform', label: 'Intorno δ', short: 'δ', unit: '', min: 0.02, max: 1.50, step: 0.01, value: 0.55, quick: true, tune: true },
    { key: 'bolzType', showIf: p => p.scene === 'bolzano', type: 'select', label: 'Funzione f(x)', value: 'cubic', refit: true, tune: true, options: [
      { value: 'cubic', label: 'x³ − x − 1' },
      { value: 'cosx', label: 'cos(x) − x' },
      { value: 'expx', label: 'eˣ − 3x' },
      { value: 'jump', label: 'Controesempio a salto' },
    ] },
    { key: 'bisectK', showIf: p => p.scene === 'bolzano', label: 'Passo bisezione k', short: 'k', unit: '', min: 0, max: 10, step: 1, value: 0, quick: true, tune: true },
    { key: 'weierType', showIf: p => p.scene === 'weierstrass', type: 'select', label: 'Funzione f(x)', value: 'poly', refit: true, tune: true, options: [
      { value: 'poly', label: '0,3x³ − 0,9x² + 0,1x + 1,8' },
      { value: 'sinmix', label: 'sin(1,8x) + 0,25x + 1,1' },
      { value: 'disc', label: 'Controesempio discontinuo' },
    ] },
    { key: 'domainType', showIf: p => p.scene === 'weierstrass', type: 'select', label: 'Intervallo', value: 'closed', tune: true, options: [
      { value: 'closed', label: 'Chiuso [a, b]' },
      { value: 'open', label: 'Aperto (a, b)' },
    ] },
    { key: 'a', showIf: p => p.scene === 'bolzano' || p.scene === 'weierstrass', label: 'Estremo sinistro a', short: 'a', unit: '', min: -0.9, max: 3.4, step: 0.05, value: 0.5, tune: true },
    { key: 'b', showIf: p => p.scene === 'bolzano' || p.scene === 'weierstrass', label: 'Estremo destro b', short: 'b', unit: '', min: 0.1, max: 4.1, step: 0.05, value: 2.0, tune: true },
    { key: 'unifType', showIf: p => p.scene === 'uniform', type: 'select', label: 'Funzione f(x)', value: 'quad', refit: true, tune: true, options: [
      { value: 'quad', label: 'x²  (non unif. continua)' },
      { value: 'sqrt', label: '√x  (unif. continua)' },
      { value: 'inv', label: '1/x su (0, +∞)' },
    ] },
    { key: 'x0', showIf: p => p.scene === 'uniform', label: 'Centro x₀', short: 'x₀', unit: '', min: 0.05, max: 5.4, step: 0.02, value: 1.45, quick: true, tune: true },
    { key: 'showBand', showIf: p => p.scene === 'epsdelta', type: 'toggle', label: 'Banda ε e proiezioni', short: 'Banda ε', value: true, live: true },
    { key: 'grid', type: 'toggle', label: 'Griglia', value: true, live: true },
  ],

  presets: [
    { label: 'ε–δ su x²/2 (verifica)', values: { scene: 'epsdelta', fnType: 'quad', eps: 0.45, delta: 0.35, showBand: true } },
    { label: 'Buco eliminabile (x²−1)/(x−1)', values: { scene: 'epsdelta', fnType: 'hole', eps: 0.45, delta: 0.65, showBand: true } },
    { label: 'Salto: nessun δ funziona', values: { scene: 'epsdelta', fnType: 'jump', eps: 0.35, delta: 0.45, showBand: true } },
    { label: 'Bolzano: bisezione su x³ − x − 1', values: { scene: 'bolzano', bolzType: 'cubic', a: 0.5, b: 2.0, bisectK: 4 } },
    { label: 'Weierstrass: massimo e minimo su [a,b]', values: { scene: 'weierstrass', weierType: 'poly', domainType: 'closed', a: -0.4, b: 3.1 } },
    { label: 'Continuità uniforme: x² vs √x', values: { scene: 'uniform', unifType: 'quad', eps: 0.55, delta: 0.25, x0: 1.45 } },
  ],

  buildPanel(body, api) {
    const getP = () => lastParams ?? { scene: 'epsdelta', fnType: 'quad', eps: 0.45, delta: 0.55, bolzType: 'cubic', bisectK: 0, weierType: 'poly', domainType: 'closed', a: 0.5, b: 2.0, unifType: 'quad', x0: 1.45, showBand: true, grid: true };
    const defs = this.params.filter(d => d.type !== 'toggle');
    const rows = [];
    const syncVis = () => {
      const p = getP();
      for (const { def, el } of rows) {
        el.hidden = !!(def.showIf && !def.showIf(p));
      }
    };
    this._panelSync = syncVis;
    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.className = 'btn reset-params';
    resetBtn.style.cssText = 'width:100%;margin-bottom:8px;';
    resetBtn.textContent = 'Ripristina valori iniziali';
    resetBtn.onclick = () => {
      const p = getP();
      for (const d of this.params) p[d.key] = d.value;
      if (lastState) { lastState.t = 0; lastState.deltaAnimActive = true; lastState.bisectAnimActive = true; lastState.x0AnimActive = true; }
      api.fit();
      api.refresh();
      syncVis();
    };
    body.appendChild(resetBtn);
    for (const def of defs) {
      const el = api.control(def, () => getP()[def.key], v => {
        const p = getP();
        const prev = { ...p };
        p[def.key] = v;
        if (lastState) this.retune?.(lastState, p, prev);
        if (def.refit) api.fit();
        api.refresh();
        syncVis();
      });
      body.appendChild(el);
      rows.push({ def, el });
    }
    syncVis();
  },

  view(p) {
    if (p.scene === 'bolzano') return (BOLZ_DEFS[p.bolzType] ?? BOLZ_DEFS.cubic).view;
    if (p.scene === 'weierstrass') return (WEIER_DEFS[p.weierType] ?? WEIER_DEFS.poly).view;
    if (p.scene === 'uniform') return (UNIF_DEFS[p.unifType] ?? UNIF_DEFS.quad).view;
    return (FN_DEFS[p.fnType] ?? FN_DEFS.quad).view;
  },

  drawBackground(ctx, cam, colors) {
    const M = palette(colors);
    ctx.fillStyle = M.bg;
    ctx.fillRect(0, 0, cam.w, cam.h);
    drawPlaneGrid(ctx, cam, M);
  },

  init(p) {
    const st = { t: 0, deltaAnimActive: true, bisectAnimActive: true, x0AnimActive: true };
    lastState = st;
    lastParams = p;
    return st;
  },

  step(st, dt) {
    st.t += dt;
  },

  retune(st, p, old) {
    lastParams = p;
    if (old && old.delta !== p.delta) st.deltaAnimActive = false;
    if (old && old.eps !== p.eps) st.deltaAnimActive = false;
    if (old && old.bisectK !== p.bisectK) st.bisectAnimActive = false;
    if (old && old.x0 !== p.x0) st.x0AnimActive = false;
    if (old && old.scene !== p.scene) this._panelSync?.();
  },

  done(st, p) {
    if (p.scene === 'epsdelta') return st.t >= 3.6;
    if (p.scene === 'bolzano') return activeBisectK(st, p) >= 10 && st.t >= 0.6;
    if (p.scene === 'uniform') return st.t >= 18;
    return st.t >= 1.5;
  },

  sample(st, p) {
    if (p.scene === 'bolzano') {
      const { def, a, b } = getBolzInterval(p);
      const k = activeBisectK(st, p);
      const bis = computeBisection(def, a, b, k);
      return { t: k, v1: bis.cur.m, v2: bis.cur.b - bis.cur.a };
    }
    if (p.scene === 'weierstrass') {
      const { def, a, b } = getWeierInterval(p);
      const res = analyzeWeierstrass(def, a, b, p.domainType ?? 'closed');
      return { t: st.t, v1: res.yMax, v2: res.yMin };
    }
    if (p.scene === 'uniform') {
      const def = UNIF_DEFS[p.unifType] ?? UNIF_DEFS.quad;
      const x0 = getUnifX0(st, p);
      const eps = clamp(p.eps ?? def.defEps, 0.08, 1.2);
      const delta = clamp(p.delta ?? def.defDelta, 0.04, 1.2);
      const ev = evalUniformBox(def, x0, eps, delta);
      return { t: st.t, v1: ev.y0, v2: ev.valid ? 1 : 0 };
    }
    const def = FN_DEFS[p.fnType] ?? FN_DEFS.quad;
    const eps = clamp(p.eps ?? 0.4, 0.05, 1.2);
    const delta = activeDelta(st, p);
    const ev = evalEpsDelta(def, eps, delta);
    return { t: st.t, v1: delta, v2: Number.isFinite(ev.yMax) && Number.isFinite(ev.yMin) ? Math.max(Math.abs(ev.yMax - def.L), Math.abs(ev.yMin - def.L)) : 0 };
  },

  graphs(st, p) {
    if (p.scene === 'bolzano') {
      return [
        { title: 'Punto medio m_k', series: [{ key: 'v1', label: 'm_k', color: 'friction' }] },
        { title: 'Ampiezza b_k − a_k', series: [{ key: 'v2', label: 'b_k − a_k', color: 'normal' }] },
      ];
    }
    if (p.scene === 'weierstrass') {
      return [
        { title: 'Estremi su [a, b]', series: [{ key: 'v1', label: 'M / sup', color: 'weight' }, { key: 'v2', label: 'm / inf', color: 'normal' }] },
      ];
    }
    if (p.scene === 'uniform') {
      return [
        { title: 'Valore f(x₀)', series: [{ key: 'v1', label: 'f(x₀)', color: 'vel' }] },
      ];
    }
    return [
      { title: 'Scarto max |f(x) − L|', series: [{ key: 'v2', label: 'max |f − L|', color: 'normal' }] },
      { title: 'Raggio δ', series: [{ key: 'v1', label: 'δ', color: 'acc' }] },
    ];
  },

  pointerHover({ sx, sy }) {
    hoverKind = hitTest(sx, sy, lastParams);
  },

  cursorAt({ sx, sy }) {
    const h = hitTest(sx, sy, lastParams);
    if (h === 'delta' || h === 'a' || h === 'b') return 'ew-resize';
    if (h === 'eps') return 'ns-resize';
    if (h === 'x0') return 'grab';
    return null;
  },

  pointerDown({ sx, sy, api }) {
    const p = lastParams;
    const h = hitTest(sx, sy, p);
    if (!h || !p) return null;
    dragKind = h;

    if (h === 'delta') {
      const def = FN_DEFS[p.fnType] ?? FN_DEFS.quad;
      if (lastState) lastState.deltaAnimActive = false;
      return {
        move({ wx }) {
          p.delta = Math.round(clamp(Math.abs(wx - def.x0), 0.02, 1.50) * 100) / 100;
          api.refresh();
        },
        up() { dragKind = null; },
      };
    }

    if (h === 'eps') {
      const def = FN_DEFS[p.fnType] ?? FN_DEFS.quad;
      if (lastState) lastState.deltaAnimActive = false;
      return {
        move({ wy }) {
          p.eps = Math.round(clamp(Math.abs(wy - def.L), 0.05, 1.20) * 100) / 100;
          api.refresh();
        },
        up() { dragKind = null; },
      };
    }

    if (h === 'a' || h === 'b') {
      return {
        move({ wx }) {
          const isBolz = p.scene === 'bolzano';
          const info = isBolz ? getBolzInterval(p) : getWeierInterval(p);
          const minGap = isBolz ? 0.15 : 0.20;
          if (h === 'a') {
            p.a = Math.round(clamp(wx, info.def.dom[0], info.b - minGap) * 20) / 20;
          } else {
            p.b = Math.round(clamp(wx, info.a + minGap, info.def.dom[1]) * 20) / 20;
          }
          api.refresh();
        },
        up() { dragKind = null; },
      };
    }

    if (h === 'x0') {
      if (lastState) lastState.x0AnimActive = false;
      return {
        move({ wx }) {
          const def = UNIF_DEFS[p.unifType] ?? UNIF_DEFS.quad;
          p.x0 = Math.round(clamp(wx, def.xMin, def.xMax) * 50) / 50;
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
    lastState = st;
    lastParams = p;
    lastCam = P.cam;
    stage.begin(P, ui);
    const M = P.M ?? palette(P.c);
    void reducedMotion;

    if (p.scene === 'bolzano') drawBolzano(P, M, st, p);
    else if (p.scene === 'weierstrass') drawWeierstrass(P, M, st, p);
    else if (p.scene === 'uniform') drawUniform(P, M, st, p);
    else drawEpsDelta(P, M, st, p);
  },

  formulas(st, p) {
    if (p.scene === 'bolzano') {
      const { def, a, b } = getBolzInterval(p);
      const k = activeBisectK(st, p);
      const bis = computeBisection(def, a, b, k);
      const fa = def.fn(a), fb = def.fn(b);
      const col = def.continuous && bis.opposite ? 'normal' : 'weight';
      return [
        { h: 'Teorema di Bolzano e bisezione' },
        { key: true, tex: def.tex },
        { key: true, tex: `f(a) = ${tn(fa, 2)},\\quad f(b) = ${tn(fb, 2)} \\quad (a=${tn(a, 2)},\\, b=${tn(b, 2)})` },
        { tex: def.continuous && bis.opposite
          ? `k = ${k}:\\quad m_{${k}} = ${Ccol('acc', tn(bis.cur.m, 4))},\\quad b_{${k}} - a_{${k}} = ${tn(bis.cur.b - bis.cur.a, 4)}`
          : Ccol('weight', def.continuous ? '\\text{Serve } f(a) \\cdot f(b) < 0' : '\\text{Discontinuità: Bolzano non vale}') },
        { tex: `\\text{Errore max bisezione: } \\frac{b - a}{2^{${k}}} = ${Ccol(col, tn((b - a) / Math.pow(2, k), 4))}` },
        { tex: `\\text{${def.note}}` },
      ];
    }

    if (p.scene === 'weierstrass') {
      const { def, a, b } = getWeierInterval(p);
      const res = analyzeWeierstrass(def, a, b, p.domainType ?? 'closed');
      const domTex = res.closed ? `[${tn(a, 2)},\\, ${tn(b, 2)}]` : `(${tn(a, 2)},\\, ${tn(b, 2)})`;
      return [
        { h: 'Teorema di Weierstrass' },
        { key: true, tex: def.tex },
        { key: true, tex: `I = ${Ccol('acc', domTex)}` },
        { tex: `${res.supMissing ? '\\sup' : 'M'} = ${Ccol('weight', tn(res.yMax, 3))}\\quad (x = ${tn(res.supPt.x, 2)})${res.supMissing ? '\\ \\text{non raggiunto}' : ''}` },
        { tex: `${res.infMissing ? '\\inf' : 'm'} = ${Ccol('normal', tn(res.yMin, 3))}\\quad (x = ${tn(res.infPt.x, 2)})${res.infMissing ? '\\ \\text{non raggiunto}' : ''}` },
        { tex: `\\text{${def.note}}` },
      ];
    }

    if (p.scene === 'uniform') {
      const def = UNIF_DEFS[p.unifType] ?? UNIF_DEFS.quad;
      const eps = clamp(p.eps ?? def.defEps, 0.08, 1.2);
      const delta = clamp(p.delta ?? def.defDelta, 0.04, 1.2);
      const x0 = getUnifX0(st, p);
      const ev = evalUniformBox(def, x0, eps, delta);
      const col = ev.valid ? 'normal' : 'weight';
      return [
        { h: 'Continuità uniforme (Heine–Cantor)' },
        { key: true, tex: def.tex },
        { key: true, tex: `∀\\,\\varepsilon > 0\\;∃\\,\\delta(\\varepsilon) > 0 :\\ |x - x_0| < \\delta \\Longrightarrow |f(x) - f(x_0)| < \\varepsilon` },
        { tex: `x_0 = ${Ccol('acc', tn(x0, 2))}\\quad \\varepsilon = ${Ccol('normal', tn(eps, 2))}\\quad \\delta = ${Ccol('acc', tn(delta, 2))}` },
        { tex: `\\text{Stato scatola: } ${Ccol(col, ev.valid ? '\\text{dentro i bordi laterali}' : '\\text{taglia sopra o sotto!}')}` },
        { tex: `\\text{${def.note}}` },
      ];
    }

    // epsdelta
    const def = FN_DEFS[p.fnType] ?? FN_DEFS.quad;
    const eps = clamp(p.eps ?? 0.45, 0.05, 1.20);
    const delta = activeDelta(st, p);
    const ev = evalEpsDelta(def, eps, delta);
    const dMax = def.maxDelta(eps);
    const col = ev.valid ? 'normal' : 'weight';
    const dMaxTex = !def.hasLimit && dMax === 0
      ? Ccol('weight', '\\text{non esiste}')
      : Number.isFinite(dMax) ? Ccol('acc', tn(dMax, 3)) : '\\text{qualsiasi}';
    return [
      { h: `Definizione ε–δ — ${def.name}` },
      { key: true, tex: def.tex },
      { key: true, tex: `\\lim_{x \\to ${def.x0Tex}} f(x) = ${def.hasLimit ? Ccol('normal', def.LTex) : Ccol('weight', '\\text{non esiste}')}` },
      { key: true, tex: `\\varepsilon = ${Ccol('normal', tn(eps, 2))}\\quad \\delta = ${Ccol('acc', tn(delta, 2))}\\quad \\delta_{\\max}(\\varepsilon) = ${dMaxTex}` },
      { tex: `\\text{Immagine su } (x_0\\pm\\delta)\\setminus\\{x_0\\}:\\ ${Ccol(col, ev.valid ? '\\text{contenuta in } (L-\\varepsilon, L+\\varepsilon)' : '\\text{esce dalla banda } \\varepsilon')}` },
      { tex: `\\text{${def.note}}` },
    ];
  },

  derivation() {
    const eps = CT('normal', '\\varepsilon');
    const del = CT('acc', '\\delta');
    const res1 = `${del}(\\varepsilon) = \\sqrt{1 + 2${eps}} - 1`;
    const res2 = `\\lim_{k \\to \\infty} a_k = \\lim_{k \\to \\infty} b_k = c`;
    const res3 = `f(x) \\text{ ha lo stesso segno di } L \\text{ in } (x_0 - ${del},\\, x_0 + ${del})`;
    return [
      {
        id: 'eps_delta_quad',
        title: 'Verifica ε–δ per x²/2 → 1/2',
        result: res1,
        steps: [
          { tex: `\\left|\\frac{x^2}{2} - \\frac{1}{2}\\right| < ${eps}`, note: 'Richiediamo che f(x) stia nella banda verde (L − ε, L + ε)' },
          { tex: `\\frac{1}{2}|x^2 - 1| < ${eps} \\Leftrightarrow 1 - 2${eps} < x^2 < 1 + 2${eps}`, note: 'Moltiplichiamo per 2 ed esplicitiamo il valore assoluto' },
          { tex: `x > 0 :\\ \\sqrt{1 - 2${eps}} < x < \\sqrt{1 + 2${eps}}`, note: 'Vicino a x₀ = 1 abbiamo x > 0 (assumendo ε < 1/2)' },
          { tex: `${del} = \\min\\left(1 - \\sqrt{1 - 2${eps}},\\; \\sqrt{1 + 2${eps}} - 1\\right)`, note: 'Per concavità verso l’alto il ramo destro è il più stretto' },
          { tex: res1, note: 'Per ogni |x − 1| < δ si ottiene |x²/2 − 1/2| < ε' },
          { box: res1, note: 'Esiste per ogni ε > 0: il limite è dimostrato!' },
        ],
      },
      {
        id: 'bolzano_bisect',
        title: 'Dimostrazione di Bolzano per bisezione',
        result: res2,
        steps: [
          { tex: `f(a_0) < 0, \\quad f(b_0) > 0, \\quad m_k = \\frac{a_k + b_k}{2}`, note: 'Si dimezza l’intervallo mantenendo sempre segno opposto agli estremi' },
          { tex: `b_k - a_k = \\frac{b_0 - a_0}{2^k} \\to 0`, note: 'L’ampiezza si dimezza a ogni passo: successioni incapsulate' },
          { tex: `a_0 \\le a_k \\le b_k \\le b_0`, note: 'a_k è crescente e limitata, b_k è decrescente e limitata' },
          { tex: res2, note: 'Per completezza di ℝ convergono allo stesso numero c ∈ [a, b]' },
          { box: res2, note: 'Per continuità f(c) ≤ 0 e f(c) ≥ 0, dunque f(c) = 0!' },
        ],
      },
      {
        id: 'sign_persist',
        title: 'Teorema della permanenza del segno',
        result: res3,
        steps: [
          { tex: `\\lim_{x \\to x_0} f(x) = L > 0`, note: 'Ipotesi: supponiamo il limite strettamente positivo (caso L < 0 analogo)' },
          { tex: `${eps} = \\frac{L}{2} > 0`, note: 'Scegliamo un raggio ε pari esattamente alla metà di L' },
          { tex: `∃\\,${del} > 0 :\\ L - \\frac{L}{2} < f(x) < L + \\frac{L}{2}`, note: 'Dalla definizione ε–δ sull’intorno bucato di x₀' },
          { tex: `f(x) > \\frac{L}{2} > 0`, note: 'La banda verde resta interamente sopra l’asse x' },
          { tex: res3, note: 'In tutto l’intorno bucato la funzione conserva il segno del limite' },
          { box: res3, note: 'Stesso argomento per dimostrare l’unicità del limite' },
        ],
      },
    ];
  },

  lesson: {
    base: { scene: 'epsdelta', fnType: 'quad', eps: 0.40, delta: 0.85, showBand: true, grid: true },
    steps: [
      { title: 'La banda verde ε e l’intorno giallo δ',
        say: 'Vogliamo costringere l’immagine evidenziata di $[neg f(x)]$ (barra verticale sull’asse $y$) dentro la banda verde $[normal (L-\\varepsilon,\\, L+\\varepsilon)]$. Adesso $\\delta = 0{,}85$ è troppo grande: il tratto rosso esce!' },
      { title: 'Riduci δ finché diventa verde', derive: 'eps_delta_quad',
        say: 'Trascina la maniglia gialla $x_0 + \\delta$ (o usa lo slider $\\delta$) finché l’intera curva dentro la fascia resta verde.',
        goal: { ask: 'Prova tu: stringi $\\delta$ fino a far entrare tutta l’immagine dentro $(L - \\varepsilon, L + \\varepsilon)$.', only: ['delta'],
          test: p => evalEpsDelta(FN_DEFS[p.fnType] ?? FN_DEFS.quad, p.eps ?? 0.40, p.delta ?? 0.85).valid,
          ok: 'Perfetto! Per $\\varepsilon = 0{,}40$ ogni $\\delta \\le \\sqrt{1{,}8} - 1 \\approx 0{,}342$ verifica la definizione!' } },
      { title: 'Perché conta x ≠ x₀', set: { scene: 'epsdelta', fnType: 'hole', eps: 0.45, delta: 0.38, showBand: true },
        say: 'In $f(x) = (x^2 - 1)/(x - 1)$ il punto $x_0 = 1$ ha un buco: $f(1)$ non esiste! Ma il limite esiste ed è $L = 2$, perché la definizione controlla solo l’intorno bucato $(x_0 - \\delta,\\, x_0 + \\delta) \\setminus \\{x_0\\}$.' },
      { title: 'Esistenza degli zeri (Bolzano)', play: true, derive: 'bolzano_bisect', set: { scene: 'bolzano', bolzType: 'cubic', a: 0.5, b: 2.0, bisectK: 0 },
        say: 'Premi Play per vedere la bisezione chiudersi a tenaglia sullo zero $c \\approx 1{,}325$ di $x^3 - x - 1$: l’errore si dimezza a ogni passo $k$.' },
      { title: 'Continuità uniforme: rompi la scatola di x²', set: { scene: 'uniform', unifType: 'quad', eps: 0.55, delta: 0.25, x0: 0.35 },
        say: 'La scatola $2\\delta \\times 2\\varepsilon$ è verde vicino a $x_0 = 0{,}35$, perché $x^2$ ha pendenza bassa.',
        goal: { ask: 'Prova tu: trascina $x_0$ verso destra (o usa lo slider) finché $x^2$ taglia i bordi superiore e inferiore della scatola.', only: ['x0'],
          test: p => !evalUniformBox(UNIF_DEFS.quad, p.x0 ?? 0.35, p.eps ?? 0.55, p.delta ?? 0.25).valid,
          ok: 'Esatto! Per $x^2$ nessun $\\delta$ vale su tutto $\\mathbb{R}$: serve restringersi a un compatto o scegliere una funzione come $\\sqrt{x}$.' } },
    ],
  },

  theory: `
<h2>Limiti e continuità (Cap. 6)</h2>
<p>I limiti formalizzano il comportamento di $f(x)$ quando $x$ si avvicina a $x_0$ <b>senza necessariamente coincidere con $x_0$</b>.</p>

<h3>Definizione ε–δ di limite finito</h3>
<div class="box">$$\\lim_{x \\to x_0} f(x) = L \\iff \\forall\\,\\varepsilon &gt; 0\\;\\exists\\,\\delta &gt; 0 :\\ 0 &lt; |x - x_0| &lt; \\delta \\implies |f(x) - L| &lt; \\varepsilon$$
Geometricamente: per qualsiasi banda orizzontale $(L-\\varepsilon,\\, L+\\varepsilon)$ esiste una striscia verticale $(x_0-\\delta,\\, x_0+\\delta)$ tale che l'immagine dell'intorno bucato cada interamente nella banda.</div>
<p>Una funzione è <b>continua in $x_0$</b> se $\\lim_{x \\to x_0} f(x) = f(x_0)$: sparisce il requisito $x \\neq x_0$.</p>

<h3>Teoremi sulle funzioni continue su $[a, b]$</h3>
<ul>
  <li><b>Bolzano (esistenza degli zeri):</b> se $f$ è continua su $[a, b]$ e $f(a)\\cdot f(b) &lt; 0$, esiste $c \\in (a, b)$ tale che $f(c) = 0$. Il metodo di bisezione riduce l'errore come $(b-a)/2^k$.</li>
  <li><b>Valori intermedi:</b> $f$ assume tutti i valori compresi tra $f(a)$ e $f(b)$.</li>
  <li><b>Weierstrass:</b> se $f$ è continua su un intervallo <i>chiuso e limitato</i> $[a, b]$, assume massimo assoluto $M$ e minimo assoluto $m$.</li>
</ul>

<h3>Continuità uniforme (Heine–Cantor)</h3>
<p>Una funzione è <b>uniformemente continua</b> su $D$ se il $\\delta$ dipende solo da $\\varepsilon$ e non dal punto $x_0$: una scatola $2\\delta \\times 2\\varepsilon$ scorre lungo tutto il grafico uscendo solo dai lati destro e sinistro. Su un compatto $[a, b]$ ogni funzione continua è uniformemente continua.</p>

<h3>Esercizi</h3>
<details><summary>1. Per $f(x) = x^2/2$ in $x_0 = 1$, trova il massimo $\\delta$ per $\\varepsilon = 0{,}40$.</summary>
<p>Serve $|x^2/2 - 1/2| &lt; 0{,}40 \\iff 0{,}20 &lt; x^2 &lt; 1{,}80 \\iff \\sqrt{0{,}20} &lt; x &lt; \\sqrt{1{,}80}$. Il ramo più stretto è a destra: $\\delta_{\\max} = \\sqrt{1{,}80} - 1 \\approx 0{,}342$.</p></details>
<details><summary>2. Quanti passi di bisezione servono su $[0{,}5;\\, 2{,}0]$ per avere errore minore di $0{,}01$?</summary>
<p>Serve $\\frac{1{,}5}{2^k} &lt; 0{,}01 \\iff 2^k &gt; 150$. Poiché $2^7 = 128$ e $2^8 = 256$, occorrono $k = 8$ passi.</p></details>
<details><summary>3. Perché $f(x) = x^2$ non è uniformemente continua su $\\mathbb{R}$, mentre lo è $\\sqrt{x}$ su $[0, +\\infty)$?</summary>
<p>Per $x^2$ la pendenza $2x$ diverge: fissato $\\delta &gt; 0$, scegliendo $x_0$ abbastanza grande l'incremento $|f(x_0+\\delta) - f(x_0)| = 2x_0\\delta + \\delta^2$ supera qualsiasi $\\varepsilon$. Per $\\sqrt{x}$ vale $|\\sqrt{x}-\\sqrt{x_0}| \\le \\sqrt{|x-x_0|}$, quindi basta $\\delta = \\varepsilon^2$ ovunque.</p></details>
`,
};
