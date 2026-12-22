// Modulo «Successioni numeriche» (Matematica — Analisi 1, Cap. 5 del Compendio):
// 4 scenari in stile 3Blue1Brown / Manim:
//   1. limit   — Definizione di limite (banda L±ε trascinabile e soglia gialla N(ε))
//   2. squeeze — Teorema dei carabinieri (b_n ≤ a_n ≤ c_n con fascia a imbuto)
//   3. geom    — Successione geometrica q^n (i 4 regimi al variare di q)
//   4. cobweb  — Successione ricorsiva a ragnatela (a₀ trascinabile sull'asse x)

import { clamp, tn, fmt, niceStep } from '../core/math.js';
import { palette, mixHex, drawPlaneGrid, drawPlaneAxes, isGrid2d, isAxesShown, tex, texWidth, arrowS, reducedMotion } from '../core/manim.js';
import { Stage, C as Ccol, CT } from '../core/annot.js';
import { rate } from '../core/anim.js';
import { freeStrip, stripLines, hint } from '../core/strip.js';

const stage = new Stage();
let lastState = null;
let lastParams = null;
let lastCam = null;

// Rettangolo mondo del grafico cartesiano per limit / squeeze / geom
const PLOT = { x0: -4.45, x1: 4.55, y0: -2.05, y1: 1.95 };

// Stato per trascinamento / hover sulle maniglie interattive
let handleInfo = { eps: null, a0: null };   // coordinate schermo { x, y, x0, x1 } o { x, y }
let hoverKind = null;                       // 'eps' | 'a0' | null
let dragKind = null;

const E_CONST = Math.E;
const SQRT2 = Math.SQRT2;
const COS_FIX = 0.7390851332151607;

/* ================= Definizioni matematiche ================= */

const SEQ_DEFS = {
  inv: {
    name: 'Armonica',
    tex: 'a_n = \\frac{1}{n}',
    labelTex: '\\frac{1}{n}',
    L: 0,
    LTex: '0',
    regular: true,
    fn: n => 1 / n,
    env: x => 1 / x,
    yRange: [-0.45, 1.35],
    threshold(eps) { return Math.floor(1 / eps) + 1; },
    note: 'Monotona decrescente e limitata in (0, 1].',
  },
  rat: {
    name: 'Razionale',
    tex: 'a_n = \\frac{2n+1}{n+1}',
    labelTex: '\\frac{2n+1}{n+1}',
    L: 2,
    LTex: '2',
    regular: true,
    fn: n => (2 * n + 1) / (n + 1),
    env: x => (2 * x + 1) / (x + 1),
    yRange: [1.15, 2.75],
    threshold(eps) { return Math.max(1, Math.floor(1 / eps)); },
    note: 'Si riscrive come 2 − 1/(n+1): cresce verso 2.',
  },
  alt: {
    name: 'Alternante smorzata',
    tex: 'a_n = \\frac{(-1)^n}{n}',
    labelTex: '\\frac{(-1)^n}{n}',
    L: 0,
    LTex: '0',
    regular: true,
    fn: n => ((n % 2 === 0 ? 1 : -1) / n),
    env: x => 1 / x,
    yRange: [-1.25, 1.25],
    threshold(eps) { return Math.floor(1 / eps) + 1; },
    note: 'Oscilla cambiando segno ma l’ampiezza 1/n tende a 0.',
  },
  euler: {
    name: 'Numero di Nepero',
    tex: 'a_n = \\left(1 + \\frac{1}{n}\\right)^n',
    labelTex: '(1+1/n)^n',
    L: E_CONST,
    LTex: 'e \\approx 2{,}718',
    regular: true,
    fn: n => Math.pow(1 + 1 / n, n),
    env: x => Math.pow(1 + 1 / x, x),
    yRange: [1.80, 3.15],
    threshold(eps) {
      for (let n = 1; n <= 6000; n++) {
        if (Math.abs(Math.pow(1 + 1 / n, n) - E_CONST) < eps) return n;
      }
      return Infinity;
    },
    note: 'Strettamente crescente e limitata (aₙ < 3): converge.',
  },
  osc: {
    name: 'Oscillante non regolare',
    tex: 'a_n = (-1)^n',
    labelTex: '(-1)^n',
    L: 0,
    LTex: '\\text{non esiste}',
    bandCenter: 0,
    regular: false,
    fn: n => (n % 2 === 0 ? 1 : -1),
    env: null,
    yRange: [-1.65, 1.65],
    threshold(eps) { return eps > 1 ? 1 : null; },
    note: 'Limitata ma senza limite: vale sempre −1 o 1.',
  },
};

const SQ_DEFS = {
  sin: {
    tex: '-\\frac{1}{n} \\le \\frac{\\sin n}{n} \\le \\frac{1}{n}',
    aTex: 'a_n = \\frac{\\sin n}{n}',
    bTex: 'b_n = -\\frac{1}{n}',
    cTex: 'c_n = \\frac{1}{n}',
    L: 0,
    LTex: '0',
    aFn: n => Math.sin(n) / n,
    bFn: n => -1 / n,
    cFn: n => 1 / n,
    yRange: [-1.25, 1.25],
  },
  cos2: {
    tex: '2 - \\frac{1}{n} \\le 2 + \\frac{\\cos n}{n} \\le 2 + \\frac{1}{n}',
    aTex: 'a_n = 2 + \\frac{\\cos n}{n}',
    bTex: 'b_n = 2 - \\frac{1}{n}',
    cTex: 'c_n = 2 + \\frac{1}{n}',
    L: 2,
    LTex: '2',
    aFn: n => 2 + Math.cos(n) / n,
    bFn: n => 2 - 1 / n,
    cFn: n => 2 + 1 / n,
    yRange: [0.75, 3.25],
  },
};

function geomRegime(q) {
  if (Math.abs(q) < 1 - 1e-9) {
    return {
      key: 'conv',
      label: q < 0 ? '|q| < 1 : converge a 0 (oscillando)' : '|q| < 1 : converge a 0',
      badgeTex: q < 0 ? '|q| < 1 :\\ \\text{converge a } 0\\ \\text{(oscilla)}' : '|q| < 1 :\\ \\text{converge a } 0',
      LTex: '0',
      L: 0,
      colorKey: 'fy',
    };
  }
  if (Math.abs(q - 1) <= 1e-9) {
    return {
      key: 'const',
      label: 'q = 1 : costante (aₙ = 1)',
      badgeTex: 'q = 1 :\\ \\text{costante } (a_n = 1)',
      LTex: '1',
      L: 1,
      colorKey: 'neg',
    };
  }
  if (q > 1) {
    return {
      key: 'div',
      label: 'q > 1 : diverge a +∞',
      badgeTex: 'q > 1 :\\ \\text{diverge a } +\\infty',
      LTex: '+\\infty',
      L: null,
      colorKey: 'acc',
    };
  }
  return {
    key: 'irr',
    label: Math.abs(q + 1) <= 1e-9 ? 'q = −1 : irregolare (oscilla ±1)' : 'q < −1 : irregolare (illimitata)',
    badgeTex: Math.abs(q + 1) <= 1e-9 ? 'q = -1 :\\ \\text{irregolare } (\\pm 1)' : 'q < -1 :\\ \\text{irregolare (illimitata)}',
    LTex: '\\text{non esiste}',
    L: null,
    colorKey: 'pos',
  };
}

function recDef(p) {
  const type = p.recType ?? 'heron';
  if (type === 'cos') {
    return {
      type: 'cos',
      name: 'Punto fisso del coseno',
      gTex: 'g(x) = \\cos x',
      g: x => Math.cos(x),
      xMin: 0.02,
      xMax: 1.55,
      fixed: COS_FIX,
      fixedTex: 'L \\approx 0{,}739',
      domain: [-0.05, 1.85],
    };
  }
  if (type === 'logistic') {
    const r = p.r ?? 2.8;
    const fx = r > 1 ? 1 - 1 / r : 0;
    return {
      type: 'logistic',
      name: 'Mappa logistica',
      gTex: `g(x) = ${tn(r, 2)}\\,x(1-x)`,
      g: x => r * x * (1 - x),
      xMin: 0.03,
      xMax: 0.97,
      fixed: fx,
      fixedTex: r <= 1 ? 'L = 0' : r <= 3 ? `L = 1 - 1/r \\approx ${tn(fx, 3)}` : (r < 3.45 ? '\\text{ciclo di periodo 2}' : '\\text{ciclo lungo o caos}'),
      domain: [0, 1],
    };
  }
  return {
    type: 'heron',
    name: 'Metodo di Erone',
    gTex: 'g(x) = \\frac{1}{2}\\left(x + \\frac{2}{x}\\right)',
    g: x => 0.5 * (x + 2 / Math.max(0.08, x)),
    xMin: 0.25,
    xMax: 3.15,
    fixed: SQRT2,
    fixedTex: 'L = \\sqrt{2} \\approx 1{,}414',
    domain: [0.22, 3.65],
  };
}

function clampA0(p) {
  const rd = recDef(p);
  return clamp(p.a0 ?? 0.4, rd.xMin, rd.xMax);
}

function computeCobweb(p, nSteps) {
  const rd = recDef(p);
  const a0 = clampA0(p);
  const vals = [a0];
  let x = a0;
  for (let i = 0; i < nSteps; i++) {
    x = rd.g(x);
    if (!Number.isFinite(x)) break;
    vals.push(clamp(x, -20, 20));
  }
  return { rd, a0, vals };
}

/* ================= Mappatura coordinate per i grafici (n, a_n) ================= */

function plotRange(p) {
  const nMax = Math.round(p.nMax ?? 24);
  if (p.scene === 'limit') {
    const def = SEQ_DEFS[p.seqType] ?? SEQ_DEFS.inv;
    const center = def.regular ? def.L : (def.bandCenter ?? 0);
    const eps = p.eps ?? 0.25;
    const y0 = Math.min(def.yRange[0], center - eps - 0.14);
    const y1 = Math.max(def.yRange[1], center + eps + 0.18);
    return { n0: 0, n1: nMax + 1.1, y0, y1, nMax };
  }
  if (p.scene === 'squeeze') {
    const def = SQ_DEFS[p.sqType] ?? SQ_DEFS.sin;
    return { n0: 0, n1: nMax + 1.1, y0: def.yRange[0], y1: def.yRange[1], nMax };
  }
  // geom
  const q = p.q ?? 0.78;
  let maxAbs = 1.25;
  if (Math.abs(q) > 1 + 1e-9) {
    // Adatta ymax fino a 35 così si vedono molti più termini crescere esponenzialmente
    const full = Math.pow(Math.abs(q), nMax);
    maxAbs = Math.min(35, Math.max(4, full * 1.08));
  }
  const y0 = q < 0 ? -1.5 * maxAbs : -0.18 * maxAbs;
  const y1 = maxAbs;
  return { n0: -0.7, n1: nMax + 1.1, y0, y1, nMax };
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

function makeMapper(P, r) {
  const cam = P.cam;
  if (cam && cam.w <= 680) {
    const pad = cam.padFn?.() ?? { top: 76, right: 24, bottom: 124, left: 24 };
    const topC = isMobileSheet() ? Math.max(60, pad.top) : mobileTopClear(cam, pad.top);
    const lx = 46, rx = cam.w - 16;
    const ty = topC + 38, by = Math.max(ty + 110, cam.h - pad.bottom - 28);
    const toS = (n, y) => [
      lx + ((n - r.n0) / (r.n1 - r.n0)) * (rx - lx),
      by - ((y - r.y0) / (r.y1 - r.y0)) * (by - ty),
    ];
    const yFromScreen = sy => r.y0 + ((by - sy) / Math.max(1, by - ty)) * (r.y1 - r.y0);
    return { toS, yFromWorld: wy => wy, yFromScreen, mobileRect: { lx, rx, ty, by, topC } };
  }
  const toW = (n, y) => [
    PLOT.x0 + ((n - r.n0) / (r.n1 - r.n0)) * (PLOT.x1 - PLOT.x0),
    PLOT.y0 + ((y - r.y0) / (r.y1 - r.y0)) * (PLOT.y1 - PLOT.y0),
  ];
  const toS = (n, y) => {
    const [wx, wy] = toW(n, y);
    return P.S(wx, wy);
  };
  const yFromWorld = wy => r.y0 + ((wy - PLOT.y0) / (PLOT.y1 - PLOT.y0)) * (r.y1 - r.y0);
  return { toW, toS, yFromWorld };
}

// Quanti termini sono visibili dato il tempo di animazione st.t
// A t = 0 mostra tutto così la scena è immediatamente leggibile e manipolabile.
function visibleProgress(st, total, speed) {
  if (!st || st.t <= 1e-6) return total;
  return Math.min(total, 1 + st.t * speed);
}

/* ================= Elementi grafici Manim condivisi ================= */

function drawBadge(ctx, M, x, y, w, h, borderColor = null, alpha = 0.94) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = M.dark ? 'rgba(18,20,26,0.90)' : 'rgba(255,253,248,0.94)';
  ctx.strokeStyle = borderColor ?? (M.dark ? 'rgba(255,255,255,0.16)' : 'rgba(35,33,28,0.16)');
  ctx.lineWidth = borderColor ? 1.4 : 1.1;
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x - w / 2, y - h / 2, w, h, 999);
  else ctx.rect(x - w / 2, y - h / 2, w, h);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawGlowDot(ctx, sx, sy, r, color, M, alpha = 1) {
  ctx.save();
  ctx.globalAlpha = alpha * (M.dark ? 0.30 : 0.22);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(sx, sy, r * 2.15, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(sx, sy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = M.bg;
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.restore();
}

function drawPlotAxes(P, M, r, map, { xLabel = 'n', yLabel = 'a_n', zeroY = 0, showN0 = false } = {}) {
  const { ctx } = P;
  const [sxL, syB] = map.toS(r.n0, r.y0);
  const [sxR, syT] = map.toS(r.n1, r.y1);
  const axisYVal = clamp(zeroY, r.y0, r.y1);
  const [, sy0] = map.toS(0, axisYVal);
  const [sx0] = map.toS(0, 0);
  const yStep = niceStep((r.y1 - r.y0) / 5);
  const nStep = r.nMax > 30 ? 5 : r.nMax > 18 ? 4 : 2;

  // Griglia leggera Manim all'interno della cornice
  if (isGrid2d()) {
    ctx.save();
    ctx.strokeStyle = M.plane;
    ctx.globalAlpha = M.dark ? 0.28 : 0.17;
    ctx.lineWidth = 0.95;
    ctx.beginPath();
    for (let n = showN0 ? 0 : 1; n <= r.nMax; n += 1) {
      if (n % nStep !== 0 && n !== 1 && n !== 0) continue;
      const [sx] = map.toS(n, 0);
      ctx.moveTo(Math.round(sx) + 0.5, syT);
      ctx.lineTo(Math.round(sx) + 0.5, syB);
    }
    for (let y = Math.ceil(r.y0 / yStep) * yStep; y <= r.y1 + 1e-9; y += yStep) {
      const [, sy] = map.toS(0, y);
      ctx.moveTo(sxL, Math.round(sy) + 0.5);
      ctx.lineTo(sxR, Math.round(sy) + 0.5);
    }
    ctx.stroke();
    ctx.restore();
  }

  if (!isAxesShown()) return;

  // Assi principali con punta piena
  ctx.save();
  ctx.strokeStyle = ctx.fillStyle = M.axis;
  ctx.globalAlpha = M.dark ? 0.86 : 0.78;
  ctx.lineWidth = 1.65;
  ctx.beginPath();
  ctx.moveTo(sxL, sy0); ctx.lineTo(sxR - 3, sy0);
  ctx.moveTo(sx0, syB); ctx.lineTo(sx0, syT + 3);
  ctx.stroke();

  const head = (x, y, dx, dy) => {
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x - dx * 11.5 - dy * 4.6, y - dy * 11.5 + dx * 4.6);
    ctx.lineTo(x - dx * 9.8, y - dy * 9.8);
    ctx.lineTo(x - dx * 11.5 + dy * 4.6, y - dy * 11.5 - dx * 4.6);
    ctx.closePath();
    ctx.fill();
  };
  head(sxR, sy0, 1, 0);
  head(sx0, syT, 0, -1);

  // Tacche
  const xs = [];
  const ys = [];
  const dec = Math.max(0, -Math.floor(Math.log10(yStep) + 1e-9));
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  for (let n = showN0 ? 0 : 1; n <= r.nMax; n++) {
    const [sx] = map.toS(n, 0);
    const big = n % nStep === 0 || n === (showN0 ? 0 : 1);
    ctx.moveTo(sx, sy0 - (big ? 5 : 2.5));
    ctx.lineTo(sx, sy0 + (big ? 5 : 2.5));
    if (big && Math.abs(sx - sx0) > 8 && sx < sxR - 22) xs.push([sx, String(n)]);
  }
  for (let y = Math.ceil(r.y0 / yStep) * yStep; y <= r.y1 + 1e-9; y += yStep) {
    const [, sy] = map.toS(0, y);
    if (sy < syT + 18 || sy > syB - 2 || Math.abs(y - axisYVal) < yStep * 0.12) continue;
    ctx.moveTo(sx0 - 5, sy);
    ctx.lineTo(sx0 + 5, sy);
    const v = Math.abs(y) < 1e-9 ? 0 : y;
    const t = (v < 0 ? '−' : '') + Math.abs(v).toFixed(dec).replace('.', ',');
    ys.push([sy, t]);
  }
  ctx.stroke();
  ctx.restore();

  const labelY = sy0 > syB - 22 ? sy0 + 16 : sy0 + 16;
  const mobAx = (P.cam?.w ?? 1280) <= 680;
  for (const [sx, t] of xs) tex(P, sx, labelY, t, { size: mobAx ? 10.2 : 12.5, color: M.muted, halo: M.bg });
  for (const [sy, t] of ys) tex(P, sx0 - (mobAx ? 7 : 10), sy, t, { size: mobAx ? 10.2 : 12.5, color: M.muted, align: 'right', halo: M.bg });
  tex(P, sxR - 4, sy0 - (mobAx ? 13 : 16), xLabel, { size: mobAx ? 13 : 16, color: M.text, align: 'right', halo: M.bg });
  tex(P, sx0 + (mobAx ? 8 : 12), syT + (mobAx ? 8 : 10), yLabel, { size: mobAx ? 13 : 16, color: M.text, align: 'left', halo: M.bg });
}

// Che cosa cambia ogni parametro: in alto al centro, solo se tra cursori e formule c'è posto.
function drawHints(P, M, S, p) {
  const Z = freeStrip(P.cam, S.snap);
  if (S.snap || Z.x1 - Z.x0 < 300 || document.body.classList.contains('clean-capture') || document.body.classList.contains('guided')) return;
  const n = hint(P, 'N_{\\mathrm{max}}', M.muted, 'quanti termini si vedono');
  const rows = {
    limit: [hint(P, '\\varepsilon', M.fy, 'quanto è stretta la fascia attorno a L'), hint(P, 'N(\\varepsilon)', M.force, 'da qui in poi tutti i punti sono dentro'), n],
    squeeze: [{ tex: '\\text{i punti verdi restano chiusi tra le due curve}', size: 13 }, n],
    geom: [hint(P, 'q', M.vec.acc, 'ogni punto è q volte il precedente'), n],
    cobweb: [hint(P, 'a_0', M.vec.acc, 'da dove parte la ragnatela'), ...(p.recType === 'logistic' ? [hint(P, 'r', M.vec.acc, 'quanto è alta la parabola')] : [])],
  }[p.scene] ?? [];
  stripLines(P, S, Z, rows);
}

/* ================= Disegno Scenario 1: Limite ε e soglia N(ε) ================= */

function drawLimitScene(P, M, st, p, still) {
  const { ctx } = P;
  const def = SEQ_DEFS[p.seqType] ?? SEQ_DEFS.inv;
  const r = plotRange(p);
  const map = makeMapper(P, r);
  const eps = p.eps ?? 0.25;
  const center = def.regular ? def.L : (def.bandCenter ?? 0);
  const N = def.threshold(eps);
  const bandOk = def.regular || (N !== null && N !== Infinity);
  const bandCol = bandOk ? M.fy : M.pos;
  const thrCol = M.force;

  const [sxL, syB] = map.toS(r.n0, r.y0);
  const [sxR, syT] = map.toS(r.n1, r.y1);
  const [sx0] = map.toS(0, 0);
  const [sxMax] = map.toS(r.nMax, 0);

  // 1) Banda orizzontale (L − ε, L + ε)
  if (p.showBand !== false) {
    const [, syBandTop] = map.toS(0, center + eps);
    const [, syBandBot] = map.toS(0, center - eps);
    const [, syCenter] = map.toS(0, center);
    const clampedTop = Math.max(syT, syBandTop);
    const clampedBot = Math.min(syB, syBandBot);

    ctx.save();
    ctx.fillStyle = bandCol;
    ctx.globalAlpha = M.dark ? 0.14 : 0.12;
    ctx.fillRect(sx0, clampedTop, sxR - sx0, Math.max(0, clampedBot - clampedTop));

    // Zona "definitivamente dentro" (n ≥ N(ε)) leggermente più luminosa
    if (bandOk && Number.isFinite(N) && N <= r.nMax) {
      const [sxN] = map.toS(N - 0.35, 0);
      ctx.globalAlpha = M.dark ? 0.12 : 0.10;
      ctx.fillRect(Math.max(sx0, sxN), clampedTop, sxR - Math.max(sx0, sxN), Math.max(0, clampedBot - clampedTop));
    }

    // Bordi tratteggiati L + ε e L − ε
    ctx.strokeStyle = bandCol;
    ctx.globalAlpha = 0.85;
    ctx.lineWidth = hoverKind === 'eps' || dragKind === 'eps' ? 2.4 : 1.65;
    ctx.setLineDash([7, 5]);
    ctx.beginPath();
    ctx.moveTo(sx0, syBandTop); ctx.lineTo(sxR, syBandTop);
    ctx.moveTo(sx0, syBandBot); ctx.lineTo(sxR, syBandBot);
    ctx.stroke();

    // Linea centrale del limite L
    ctx.setLineDash([3, 4]);
    ctx.strokeStyle = def.regular ? M.text : M.muted;
    ctx.globalAlpha = 0.7;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(sx0, syCenter); ctx.lineTo(sxR, syCenter);
    ctx.stroke();
    ctx.restore();

    // Etichette della banda
    const mobL = (P.cam?.w ?? 1280) <= 680;
    tex(P, sx0 - (mobL ? 6 : 10), syBandTop, `L+\\varepsilon`, { size: mobL ? 10.2 : 12, color: bandCol, align: 'right', halo: M.bg });
    if (Math.abs(syBandBot - syBandTop) > 26) {
      tex(P, sx0 - (mobL ? 6 : 10), syBandBot, `L-\\varepsilon`, { size: mobL ? 10.2 : 12, color: bandCol, align: 'right', halo: M.bg });
    }
    if (def.regular) {
      const [, syAxis] = map.toS(0, clamp(0, r.y0, r.y1));
      const nearAxis = Math.abs(syCenter - syAxis) < 28;
      tex(P, nearAxis ? sxR - 28 : sxR - 8, nearAxis ? syCenter - 20 : syCenter - 13, `L = ${def.LTex}`, { size: mobL ? 10.6 : 12.2, color: M.text, align: 'right', halo: M.bg });
    }

    // Maniglia trascinabile sul bordo superiore della banda (bersaglio ≥ 44 px!)
    const hx = (sx0 + Math.min(sxR, sxMax)) * 0.56;
    const hy = clamp(syBandTop, syT + 14, syB - 14);
    handleInfo.eps = { x: hx, y: hy, x0: sx0, x1: sxR, center, mobileRect: map.mobileRect ?? null };
    const active = hoverKind === 'eps' || dragKind === 'eps';
    const pw = 88, ph = 24;
    ctx.save();
    drawBadge(ctx, M, hx, hy, pw, ph, bandCol, active ? 0.99 : 0.90);
    // Due tacche verticali di presa a sinistra/destra
    ctx.strokeStyle = bandCol;
    ctx.globalAlpha = active ? 1 : 0.85;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(hx - pw / 2 + 10, hy - 5); ctx.lineTo(hx - pw / 2 + 10, hy + 5);
    ctx.moveTo(hx + pw / 2 - 10, hy - 5); ctx.lineTo(hx + pw / 2 - 10, hy + 5);
    ctx.stroke();
    ctx.restore();
    tex(P, hx, hy + 0.5, `\\varepsilon = ${tn(eps, 2)}`, { size: 11.8, color: bandCol, halo: null });
  } else {
    handleInfo.eps = null;
  }

  // 2) Assi cartesiani puri (n, a_n)
  drawPlotAxes(P, M, r, map, { xLabel: 'n', yLabel: 'a_n', zeroY: 0 });

  // 3) Linea verticale gialla della soglia N(ε)
  if (p.showBand !== false) {
    const mobN = !!map.mobileRect;
    const nBadgeY = mobN ? map.mobileRect.topC + 16 : syT + 14;
    if (bandOk && Number.isFinite(N) && N <= r.nMax) {
      const [sxN] = map.toS(N - 0.35, 0);
      ctx.save();
      ctx.strokeStyle = thrCol;
      ctx.globalAlpha = 0.92;
      ctx.lineWidth = 2.0;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(sxN, mobN ? syT : syT + 14);
      ctx.lineTo(sxN, syB);
      ctx.stroke();
      ctx.restore();

      const bx = mobN ? clamp(sxN, 58, (P.cam?.w ?? 390) - 58) : clamp(sxN, sx0 + 48, sxR - 50);
      drawBadge(ctx, M, bx, nBadgeY, 92, 24, thrCol, 0.94);
      tex(P, bx, nBadgeY + 0.5, `N(\\varepsilon) = ${N}`, { size: mobN ? 10.8 : 12, color: thrCol, halo: null });
    } else if (bandOk && Number.isFinite(N)) {
      const bx = mobN ? (P.cam.w * 0.5) : (sxR - 64);
      drawBadge(ctx, M, bx, mobN ? nBadgeY : syT + 16, 122, 26, thrCol, 0.94);
      tex(P, bx, (mobN ? nBadgeY : syT + 16) + 0.5, `N(\\varepsilon) = ${N}\\ \\rightarrow`, { size: mobN ? 10.8 : 11.8, color: thrCol, halo: null });
    } else if (bandOk && !Number.isFinite(N)) {
      const bx = mobN ? (P.cam.w * 0.5) : (sxR - 72);
      drawBadge(ctx, M, bx, mobN ? nBadgeY : syT + 16, 134, 26, thrCol, 0.94);
      tex(P, bx, (mobN ? nBadgeY : syT + 16) + 0.5, `N(\\varepsilon) > 6000\\ \\rightarrow`, { size: mobN ? 10.6 : 11.6, color: thrCol, halo: null });
    } else {
      const txt = `\\text{Non regolare: nessun } N(\\varepsilon)`;
      const bw = Math.min(mobN ? P.cam.w - 24 : 999, Math.max(176, texWidth(P, txt, mobN ? 10.4 : 11.4) + 26));
      const bx = mobN ? (P.cam.w * 0.5) : (sxR - bw / 2);
      drawBadge(ctx, M, bx, mobN ? nBadgeY : syT + 16, bw, 26, M.pos, 0.94);
      tex(P, bx, (mobN ? nBadgeY : syT + 16) + 0.5, txt, { size: mobN ? 10.4 : 11.4, color: M.pos, halo: null });
    }
  }

  // 4) Curva inviluppo continua opzionale
  if (p.showEnv && def.env) {
    ctx.save();
    ctx.strokeStyle = M.neg;
    ctx.globalAlpha = 0.42;
    ctx.lineWidth = 1.6;
    ctx.setLineDash([5, 5]);
    const drawCurve = sign => {
      ctx.beginPath();
      let started = false;
      for (let i = 0; i <= 160; i++) {
        const x = 1 + (i / 160) * (r.nMax - 1);
        const y = sign * def.env(x);
        if (y < r.y0 - 0.1 || y > r.y1 + 0.1) continue;
        const [sx, sy] = map.toS(x, y);
        if (!started) { ctx.moveTo(sx, sy); started = true; }
        else ctx.lineTo(sx, sy);
      }
      ctx.stroke();
    };
    drawCurve(1);
    if (p.seqType === 'alt') drawCurve(-1);
    ctx.restore();
  }

  // 5) Punti della successione a_n
  const prog = still && st?.t <= 1e-6 ? r.nMax : visibleProgress(st, r.nMax, 4.2);
  const maxShow = Math.min(r.nMax, Math.ceil(prog));
  const [, syZero] = map.toS(0, clamp(0, r.y0, r.y1));

  for (let n = 1; n <= maxShow; n++) {
    const an = def.fn(n);
    const localT = clamp(prog - (n - 1), 0, 1);
    const pop = n === maxShow && prog < r.nMax ? (0.35 + 0.65 * rate.easeOutCubic(localT)) : 1;
    const [sx, sy] = map.toS(n, an);
    const inside = Math.abs(an - center) < eps;
    const afterN = bandOk && Number.isFinite(N) && n >= N;
    const col = !def.regular
      ? (inside ? M.fy : M.pos)
      : (afterN && inside ? M.fx : (inside ? M.fy : M.vec.friction));

    // Stelo sottile verticale
    ctx.save();
    ctx.strokeStyle = col;
    ctx.globalAlpha = (M.dark ? 0.24 : 0.20) * localT;
    ctx.lineWidth = 1.15;
    ctx.beginPath();
    ctx.moveTo(sx, syZero);
    ctx.lineTo(sx, sy);
    ctx.stroke();
    ctx.restore();

    drawGlowDot(ctx, sx, sy, (afterN ? 5.2 : 4.7) * pop, col, M, localT);
  }

  // Badge formula corrente in basso a destra del plot
  if (!stage.snap) return;   // sullo schermo è già la prima formula chiave
  const fw = Math.max(136, texWidth(P, def.tex, 12.2) + 28);
  const bx = sxR - fw / 2 - 4, by = syB - 20;
  drawBadge(ctx, M, bx, by, fw, 32, null, 0.88);
  tex(P, bx, by + 0.5, def.tex, { size: 12.2, color: M.text, halo: null });
}

/* ================= Disegno Scenario 2: Teorema dei carabinieri ================= */

function drawSqueezeScene(P, M, st, p, still) {
  const { ctx } = P;
  const def = SQ_DEFS[p.sqType] ?? SQ_DEFS.sin;
  const r = plotRange(p);
  const map = makeMapper(P, r);
  const prog = still && st?.t <= 1e-6 ? r.nMax : visibleProgress(st, r.nMax, 4.0);
  const maxShow = Math.min(r.nMax, Math.ceil(prog));
  const [sx0] = map.toS(0, 0);
  const [sxR, syT] = map.toS(r.n1, r.y1);

  // 1) Fascia traslucida a imbuto tra b_n e c_n
  if (p.showBand !== false) {
    ctx.save();
    const ptsC = [], ptsB = [];
    const steps = 120;
    const xEnd = Math.max(1.05, Math.min(r.nMax, prog));
    for (let i = 0; i <= steps; i++) {
      const x = 1 + (i / steps) * (xEnd - 1);
      ptsC.push(map.toS(x, def.cFn(x)));
      ptsB.push(map.toS(x, def.bFn(x)));
    }
    ctx.beginPath();
    ctx.moveTo(ptsC[0][0], ptsC[0][1]);
    for (let i = 1; i < ptsC.length; i++) ctx.lineTo(ptsC[i][0], ptsC[i][1]);
    for (let i = ptsB.length - 1; i >= 0; i--) ctx.lineTo(ptsB[i][0], ptsB[i][1]);
    ctx.closePath();
    ctx.fillStyle = M.neg;
    ctx.globalAlpha = M.dark ? 0.14 : 0.11;
    ctx.fill();

    // Curve contorno c_n e b_n
    ctx.lineWidth = 1.85;
    ctx.globalAlpha = 0.85;
    ctx.strokeStyle = M.vec.acc;
    ctx.beginPath();
    ptsC.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.stroke();

    ctx.strokeStyle = M.neg;
    ctx.beginPath();
    ptsB.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.stroke();
    ctx.restore();
  }

  // Linea del limite comune L
  const [, syL] = map.toS(0, def.L);
  ctx.save();
  ctx.strokeStyle = M.fy;
  ctx.globalAlpha = 0.72;
  ctx.lineWidth = 1.5;
  ctx.setLineDash([6, 5]);
  ctx.beginPath();
  ctx.moveTo(sx0, syL); ctx.lineTo(sxR, syL);
  ctx.stroke();
  ctx.restore();
  tex(P, sxR - 34, syL - 13, `L = ${def.LTex}`, { size: 12.5, color: M.fy, align: 'right', halo: M.bg });

  // 2) Assi
  drawPlotAxes(P, M, r, map, { xLabel: 'n', yLabel: 'a_n', zeroY: 0 });

  // 3) Punti b_n, c_n, a_n
  for (let n = 1; n <= maxShow; n++) {
    const localT = clamp(prog - (n - 1), 0, 1);
    const pop = n === maxShow && prog < r.nMax ? (0.35 + 0.65 * rate.easeOutCubic(localT)) : 1;
    const bn = def.bFn(n), cn = def.cFn(n), an = def.aFn(n);
    const [sx, syA] = map.toS(n, an);
    const [, syB] = map.toS(n, bn);
    const [, syC] = map.toS(n, cn);

    // Segmento verticale che "schiaccia" a_n tra b_n e c_n
    ctx.save();
    ctx.strokeStyle = M.muted;
    ctx.globalAlpha = 0.25 * localT;
    ctx.lineWidth = 1.0;
    ctx.beginPath(); ctx.moveTo(sx, syB); ctx.lineTo(sx, syC); ctx.stroke();
    ctx.restore();

    drawGlowDot(ctx, sx, syC, 3.6 * pop, M.vec.acc, M, localT * 0.92);
    drawGlowDot(ctx, sx, syB, 3.6 * pop, M.neg, M, localT * 0.92);
    drawGlowDot(ctx, sx, syA, 5.1 * pop, M.fy, M, localT);
  }

  // Legenda compatta in alto a destra (o centrata sotto HUD su mobile)
  const legTex = `\\color{${M.neg}}{b_n} \\le \\color{${M.fy}}{a_n} \\le \\color{${M.vec.acc}}{c_n}`;
  const mobSq = !!map.mobileRect;
  const legSize = mobSq ? 10.8 : 12.2;
  const lw = Math.min(mobSq ? P.cam.w - 24 : 999, Math.max(150, texWidth(P, legTex, legSize) + 28));
  const lCx = mobSq ? P.cam.w * 0.5 : (sxR - lw / 2);
  const lCy = mobSq ? map.mobileRect.topC + 16 : syT + 16;
  drawBadge(ctx, M, lCx, lCy, lw, 26, null, 0.90);
  tex(P, lCx, lCy + 0.5, legTex, { size: legSize, color: M.text, halo: null });
}

/* ================= Disegno Scenario 3: Successione geometrica q^n ================= */

function formatGeomOut(v) {
  const av = Math.abs(v);
  const sgn = v < 0 ? '−' : '';
  if (av < 1000) return sgn + String(Math.round(av));
  if (av < 10000) return sgn + (av / 1000).toFixed(1).replace('.', ',') + 'k';
  if (av < 1e6) return sgn + Math.round(av / 1000) + 'k';
  if (av < 1e9) return sgn + (av / 1e6).toFixed(av < 1e7 ? 1 : 0).replace('.', ',') + 'M';
  return sgn + av.toExponential(0).replace('+', '');
}

function drawGeomScene(P, M, st, p, still) {
  const { ctx } = P;
  const q = p.q ?? 0.78;
  const reg = geomRegime(q);
  const regCol = reg.colorKey === 'fy' ? M.fy : reg.colorKey === 'neg' ? M.neg : reg.colorKey === 'acc' ? M.vec.acc : M.pos;
  const r = plotRange(p);
  const map = makeMapper(P, r);
  const prog = still && st?.t <= 1e-6 ? r.nMax + 1 : visibleProgress(st, r.nMax + 1, 4.5);
  const maxIdx = Math.min(r.nMax, Math.floor(prog - 1e-6));
  const [sx0] = map.toS(0, 0);
  const [sxR, syT] = map.toS(r.n1, r.y1);
  const [, syB] = map.toS(0, r.y0);
  const [, syZero] = map.toS(0, 0);

  // Calcola posizione del badge regime in alto al centro tra #keyParams e #pins / #teachRow / #inspector
  const camW = P.cam?.w ?? 1280;
  let safeL = 16, safeR = camW - 16, topSafe = Math.max(20, syT - 26);
  let rightGuardL = camW, rightGuardBot = 0;
  if (map.mobileRect) {
    safeL = 12;
    safeR = camW - 12;
    topSafe = map.mobileRect.topC + 2;
  } else {
    if (typeof document !== 'undefined') {
      const bar = document.querySelector('.topbar');
      if (bar) {
        const br = bar.getBoundingClientRect();
        if (br.height > 0) topSafe = Math.max(topSafe, br.bottom + 12);
      }
      const kp = document.getElementById('keyParams');
      if (kp && !kp.classList.contains('hidden') && !document.body.classList.contains('insp-params-open')) {
        const kr = kp.getBoundingClientRect();
        if (kr.width > 0) safeL = Math.max(safeL, kr.right + 16);
      }
      for (const id of ['pins', 'teachRow', 'inspector']) {
        const el = document.getElementById(id);
        if (!el || el.classList.contains('hidden')) continue;
        const er = el.getBoundingClientRect();
        if (er.width > 0 && er.top < topSafe + 80) safeR = Math.min(safeR, er.left - 16);
      }
    }
    // Rettangolo delle formule/pulsanti in alto a destra da non invadere con frecce ed etichette fuori scala
    if (typeof document !== 'undefined') {
      for (const el of document.querySelectorAll('#pins, #teachRow, #inspector .insp-key')) {
        if (el.classList.contains('hidden')) continue;
        const er = el.getBoundingClientRect();
        if (er.width > 0 && er.height > 0 && er.left > camW * 0.45 && er.top < camW * 0.4 && er.bottom < (P.cam?.h ?? 800) * 0.65) {
          rightGuardL = Math.min(rightGuardL, er.left);
          rightGuardBot = Math.max(rightGuardBot, er.bottom);
        }
      }
    }
  }
  const availW = Math.max(130, safeR - safeL);
  const bwRaw = texWidth(P, reg.badgeTex, map.mobileRect ? 10.6 : 11.8) + 28;
  let badgeSize = map.mobileRect ? 10.6 : (availW < bwRaw + 8 ? 10.6 : 11.8);
  if (map.mobileRect && bwRaw > availW) {
    badgeSize = Math.max(8.4, badgeSize * (availW - 22) / Math.max(1, bwRaw - 28));
  }
  const bw = Math.min(availW, Math.max(140, texWidth(P, reg.badgeTex, badgeSize) + 24));
  const badgeCx = (safeL + safeR) * 0.5;
  const badgeCy = topSafe + (map.mobileRect ? 14 : 15);
  const badgeBot = badgeCy + 15;

  // Linea di riferimento L se esiste
  if (reg.L !== null) {
    const [, syL] = map.toS(0, reg.L);
    ctx.save();
    ctx.strokeStyle = regCol;
    ctx.globalAlpha = 0.65;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 5]);
    ctx.beginPath(); ctx.moveTo(sx0, syL); ctx.lineTo(sxR, syL); ctx.stroke();
    ctx.restore();
  }

  // Assi con n = 0
  drawPlotAxes(P, M, r, map, { xLabel: 'n', yLabel: 'q^n', zeroY: 0, showN0: true });

  // Inviluppo ±|q|^n se acceso
  if (p.showEnv && Math.abs(q) > 0.01) {
    ctx.save();
    ctx.strokeStyle = regCol;
    ctx.globalAlpha = 0.36;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 5]);
    const drawEnv = sign => {
      ctx.beginPath();
      let started = false;
      for (let i = 0; i <= 140; i++) {
        const x = (i / 140) * r.nMax;
        const y = sign * Math.pow(Math.abs(q), x);
        if (y < r.y0 || y > r.y1) continue;
        const [sx, sy] = map.toS(x, y);
        if (!started) { ctx.moveTo(sx, sy); started = true; }
        else ctx.lineTo(sx, sy);
      }
      ctx.stroke();
    };
    drawEnv(1);
    if (q < 0) drawEnv(-1);
    ctx.restore();
  }

  // Termini a_n = q^n per n = 0..N_max (disegna tutti gli steli, con freccia e valore se oltre il bordo)
  let lastTopLblX = -Infinity, topRow = 0;
  let lastBotLblX = -Infinity, botRow = 0;
  for (let n = 0; n <= maxIdx; n++) {
    const val = Math.pow(q, n);
    const localT = clamp(prog - n, 0, 1);
    const pop = n === maxIdx && prog < r.nMax + 1 ? (0.35 + 0.65 * rate.easeOutCubic(localT)) : 1;
    const outTop = val > r.y1;
    const outBot = val < r.y0;

    if (outTop || outBot) {
      const [sx] = map.toS(n, 0);
      const dir = outTop ? -1 : 1;
      const underBadge = outTop && sx > badgeCx - bw / 2 - 14 && sx < badgeCx + bw / 2 + 14;
      const underRight = outTop && rightGuardBot > 0 && sx > rightGuardL - 22;
      let syEdge = outTop
        ? Math.max(syT + 22, underBadge ? badgeBot + 34 : syT + 22, underRight ? rightGuardBot + 36 : syT + 22)
        : syB - 22;
      if (outTop) syEdge = Math.min(syEdge, syZero - 18);
      const sySolid = outTop ? Math.min(syZero, syEdge + 22) : Math.max(syZero, syEdge - 22);

      // Stelo pieno fino vicino al bordo + tratto tratteggiato che prosegue oltre scala
      ctx.save();
      ctx.strokeStyle = regCol;
      ctx.globalAlpha = 0.34 * localT;
      ctx.lineWidth = 1.35;
      ctx.beginPath(); ctx.moveTo(sx, syZero); ctx.lineTo(sx, sySolid); ctx.stroke();

      ctx.globalAlpha = 0.72 * localT;
      ctx.setLineDash([4, 3]);
      ctx.beginPath(); ctx.moveTo(sx, sySolid); ctx.lineTo(sx, syEdge - dir * 2); ctx.stroke();
      ctx.setLineDash([]);

      // Punta di freccia al bordo
      ctx.fillStyle = regCol;
      ctx.globalAlpha = 0.92 * localT;
      ctx.beginPath();
      ctx.moveTo(sx, syEdge);
      ctx.lineTo(sx - 4.4, syEdge - dir * 8.5);
      ctx.lineTo(sx + 4.4, syEdge - dir * 8.5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // Etichetta discreta sfalsata se gli steli sono ravvicinati
      const lbl = formatGeomOut(val);
      const lastX = outTop ? lastTopLblX : lastBotLblX;
      const prevRow = outTop ? topRow : botRow;
      const dist = sx - lastX;
      if (dist >= 18) {
        const useAlt = dist < 38 && prevRow === 0;
        const rowNow = useAlt ? 1 : 0;
        const ly = syEdge + dir * (11 + rowNow * 12);
        tex(P, sx, ly, lbl, { size: 9.8, color: regCol, halo: M.bg });
        if (outTop) { lastTopLblX = sx; topRow = rowNow; }
        else { lastBotLblX = sx; botRow = rowNow; }
      }
      continue;
    }

    const [sx, sy] = map.toS(n, val);

    ctx.save();
    ctx.strokeStyle = regCol;
    ctx.globalAlpha = 0.30 * localT;
    ctx.lineWidth = 1.3;
    ctx.beginPath(); ctx.moveTo(sx, syZero); ctx.lineTo(sx, sy); ctx.stroke();
    ctx.restore();

    drawGlowDot(ctx, sx, sy, 4.9 * pop, regCol, M, localT);
  }

  // Regime attuale: sullo schermo lo scrive regime(), nelle istantanee resta qui
  if (!stage.snap) return;
  drawBadge(ctx, M, badgeCx, badgeCy, bw, 28, regCol, 0.95);
  tex(P, badgeCx, badgeCy + 0.5, reg.badgeTex, { size: badgeSize, color: regCol, halo: null });
}

/* ================= Disegno Scenario 4: Ricorsiva a ragnatela (cobweb) ================= */

function drawCobwebScene(P, M, st, p, still) {
  const { ctx, cam } = P;
  const rd = recDef(p);
  const totalSteps = Math.round(p.steps ?? 12);
  const { a0, vals } = computeCobweb(p, totalSteps);
  const prog = still && st?.t <= 1e-6 ? totalSteps : visibleProgress(st, totalSteps, 1.85);
  const { x0, x1, y0, y1 } = cam.bounds();

  // Assi reali 1:1 adimensionali tramite drawPlaneAxes!
  drawPlaneAxes(P, M, { unit: '', xLabel: 'x', yLabel: 'y' });

  // 1) Bisettrice y = x tratteggiata
  const dLo = Math.max(x0, y0) - 0.1, dHi = Math.min(x1, y1) + 0.1;
  if (dHi > dLo) {
    const [ax, ay] = P.S(dLo, dLo), [bx, by] = P.S(dHi, dHi);
    ctx.save();
    ctx.strokeStyle = M.muted;
    ctx.globalAlpha = 0.65;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([7, 5]);
    ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
    ctx.restore();
    const lx = rd.type === 'logistic' ? 0.92 : rd.type === 'cos' ? 1.28 : 2.55;
    const [lsx, lsy] = P.S(lx, lx);
    tex(P, lsx + 14, lsy + 8, 'y = x', { size: 12.5, color: M.muted, align: 'left', halo: M.bg });
  }

  // 2) Curva y = g(x)
  ctx.save();
  ctx.strokeStyle = M.neg;
  ctx.lineWidth = 2.5;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  const sLo = Math.max(x0, rd.domain[0]), sHi = Math.min(x1, rd.domain[1]);
  let started = false;
  for (let i = 0; i <= 180; i++) {
    const x = sLo + (i / 180) * (sHi - sLo);
    const y = rd.g(x);
    if (!Number.isFinite(y) || y < y0 - 0.4 || y > y1 + 0.4) { started = false; continue; }
    const [sx, sy] = P.S(x, y);
    if (!started) { ctx.moveTo(sx, sy); started = true; }
    else ctx.lineTo(sx, sy);
  }
  ctx.stroke();
  ctx.restore();

  // Etichetta g(x) posizionata fuori dalla ragnatela
  const gxPos = rd.type === 'logistic' ? 0.25 : rd.type === 'cos' ? 0.35 : 2.82;
  const gyPos = rd.g(gxPos);
  if (gyPos >= y0 && gyPos <= y1) {
    const [gsx, gsy] = P.S(gxPos, gyPos);
    const dx = rd.type === 'heron' ? 6 : 10;
    const dy = rd.type === 'heron' ? 28 : -18;
    tex(P, gsx + dx, gsy + dy, rd.gTex, { size: 12.2, color: M.neg, align: 'left', halo: M.bg });
  }

  // 3) Diagramma a ragnatela con gradiente temporale e frecce direzionali
  const drawSeg = (wx0, wy0, wx1, wy1, col, alpha = 1, arrow = true) => {
    const [ax, ay] = P.S(wx0, wy0), [bx, by] = P.S(wx1, wy1);
    const len = Math.hypot(bx - ax, by - ay);
    if (len < 0.8) return;
    if (arrow && len >= 20) {
      arrowS(ctx, ax, ay, bx, by, col, { width: 2.0, tip: 8.5, alpha, glow: false, halo: M.bg });
    } else {
      ctx.save();
      ctx.strokeStyle = col;
      ctx.globalAlpha = alpha;
      ctx.lineWidth = 2.0;
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
      ctx.restore();
    }
  };

  const cStart = M.vec.acc;
  const cEnd = M.fx;
  const nDraw = Math.min(vals.length - 1, Math.ceil(prog));
  for (let i = 0; i < nDraw; i++) {
    const u = i / Math.max(1, totalSteps - 1);
    const col = mixHex(cStart, cEnd, clamp(u, 0, 1));
    const x = vals[i];
    const y = vals[i + 1];
    const frac = i === nDraw - 1 && prog < totalSteps ? clamp(prog - i, 0, 1) : 1;

    // Verticale: (x, i===0 ? 0 : x) -> (x, y)
    const vStart = i === 0 ? 0 : x;
    const vFrac = clamp(frac * 2, 0, 1);
    drawSeg(x, vStart, x, vStart + (y - vStart) * vFrac, col, 0.90, true);

    // Orizzontale: (x, y) -> (y, y)
    if (frac > 0.5) {
      const hFrac = clamp((frac - 0.5) * 2, 0, 1);
      drawSeg(x, y, x + (y - x) * hFrac, y, col, 0.85, true);
    }

    // Punto d'appoggio lieve sull'asse x
    if (i > 0 && vFrac > 0.05) {
      const [px, py] = P.S(x, 0);
      ctx.save();
      ctx.fillStyle = col;
      ctx.globalAlpha = 0.55;
      ctx.beginPath(); ctx.arc(px, py, 2.7, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
  }

  // 4) Punto fisso L su y = x (se applicabile)
  const showFix = rd.type !== 'logistic' || (p.r ?? 2.8) <= 3.0;
  if (showFix && Number.isFinite(rd.fixed)) {
    const [fx, fy] = P.S(rd.fixed, rd.fixed);
    ctx.save();
    ctx.strokeStyle = M.fy;
    ctx.fillStyle = M.bg;
    ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.arc(fx, fy, 6.2, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.restore();
  }

  // 5) Maniglia trascinabile a₀ sull'asse x (bersaglio ≥ 44 px!)
  const [hx, hy] = P.S(a0, 0);
  handleInfo.a0 = { x: hx, y: hy };
  const active = hoverKind === 'a0' || dragKind === 'a0';
  ctx.save();
  ctx.strokeStyle = M.vec.acc;
  ctx.globalAlpha = active ? 0.42 : 0.24;
  ctx.lineWidth = active ? 14 : 9;
  ctx.beginPath(); ctx.arc(hx, hy, 8, 0, Math.PI * 2); ctx.stroke();
  ctx.globalAlpha = 1;
  ctx.fillStyle = M.vec.acc;
  ctx.beginPath(); ctx.arc(hx, hy, active ? 7.5 : 6.4, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = M.bg;
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.restore();
  tex(P, cam.w <= 680 ? clamp(hx, 38, cam.w - 38) : hx, clamp(hy + 34, 90, Math.max(90, cam.h - (cam.padFn?.().bottom ?? 32) - 10)), `a_0 = ${tn(a0, 2)}`, { size: cam.w <= 680 ? 10.8 : 12, color: M.vec.acc, halo: M.bg });

  // Badge riassuntivo in alto a destra (centrato sotto HUD su mobile)
  const pad = cam.padFn?.() ?? { top: 76, right: 20 };
  const kShow = Math.min(vals.length - 1, Math.max(0, Math.floor(prog)));
  const bTxt = `a_{${kShow}} = ${tn(vals[kShow], 3)}`;
  if (cam.w <= 680) {
    const maxW = cam.w - 20;
    let bSize = 10.6;
    let tw = texWidth(P, bTxt, bSize);
    if (tw > maxW - 22) {
      bSize = Math.max(8.4, bSize * (maxW - 22) / tw);
      tw = texWidth(P, bTxt, bSize);
    }
    const bw = clamp(tw + 24, 140, maxW);
    const ry = (isMobileSheet() ? Math.max(60, pad.top) : mobileTopClear(cam, pad.top)) + 16;
    drawBadge(ctx, M, cam.w * 0.5, ry, bw, 28, M.fy, 0.94);
    tex(P, cam.w * 0.5, ry + 0.5, bTxt, { size: bSize, color: M.text, halo: null });
    return;
  }
  const rx = cam.w - pad.right - 12;
  const Z = freeStrip(cam, stage.snap), ry = Math.max(Z.clear + 16, Z.top + 64);   // sotto le formule chiave e le indicazioni
  const bw = Math.max(110, texWidth(P, bTxt, 11.8) + 26);
  drawBadge(ctx, M, rx - bw / 2, ry, bw, 28, M.fy, 0.92);
  tex(P, rx - bw / 2, ry + 0.5, bTxt, { size: 11.8, color: M.text, halo: null });
}

/* ================= Hit testing per trascinamento diretto ================= */

function hitTest(sx, sy, p) {
  if (!p) return null;
  if (p.scene === 'limit' && handleInfo.eps && p.showBand !== false) {
    const h = handleInfo.eps;
    // Bersaglio pillola generoso ≥ 44×44 px oppure tutta la linea superiore della banda
    const onPill = Math.abs(sx - h.x) <= 56 && Math.abs(sy - h.y) <= 24;
    const onLine = sx >= h.x0 - 8 && sx <= h.x1 + 8 && Math.abs(sy - h.y) <= 16;
    if (onPill || onLine) return 'eps';
  }
  if (p.scene === 'cobweb' && handleInfo.a0) {
    const h = handleInfo.a0;
    if (Math.hypot(sx - h.x, sy - h.y) <= 26) return 'a0';
  }
  return null;
}

/* ================= Esperimento esportato ================= */

export default {
  id: 'sequences',
  title: 'Successioni numeriche',
  subtitle: 'Limite ε–N(ε), teorema dei carabinieri, geometrica qⁿ e ricorsiva a ragnatela',
  timeUnit: '',

  params: [
    { key: 'scene', type: 'select', label: 'Scenario', value: 'limit', refit: true, options: [
      { value: 'limit', label: 'Limite ε e soglia N(ε)' },
      { value: 'squeeze', label: 'Teorema dei carabinieri' },
      { value: 'geom', label: 'Successione geometrica qⁿ' },
      { value: 'cobweb', label: 'Ricorsiva a ragnatela' },
    ] },
    { key: 'seqType', showIf: p => p.scene === 'limit', type: 'select', label: 'Successione a_n', value: 'inv', refit: true, tune: true, options: [
      { value: 'inv', label: '1 / n  →  0' },
      { value: 'rat', label: '(2n+1)/(n+1) → 2' },
      { value: 'alt', label: '(−1)ⁿ / n  →  0' },
      { value: 'euler', label: '(1 + 1/n)ⁿ  →  e' },
      { value: 'osc', label: '(−1)ⁿ  (non regolare)' },
    ] },
    { key: 'eps', showIf: p => p.scene === 'limit', label: 'Raggio ε', short: 'ε', unit: '', min: 0.04, max: 1.20, step: 0.01, value: 0.25, quick: true, tune: true },
    { key: 'sqType', showIf: p => p.scene === 'squeeze', type: 'select', label: 'Disuguaglianza', value: 'sin', refit: true, tune: true, options: [
      { value: 'sin', label: '−1/n ≤ sin(n)/n ≤ 1/n  →  0' },
      { value: 'cos2', label: '2 − 1/n ≤ 2 + cos(n)/n ≤ 2 + 1/n  →  2' },
    ] },
    { key: 'q', showIf: p => p.scene === 'geom', label: 'Ragione q', short: 'q', unit: '', min: -1.5, max: 1.5, step: 0.02, value: 0.78, quick: true, tune: true },
    { key: 'recType', showIf: p => p.scene === 'cobweb', type: 'select', label: 'Legge ricorsiva g(x)', value: 'heron', refit: true, tune: true, options: [
      { value: 'heron', label: 'Erone: ½(x + 2/x)  →  √2' },
      { value: 'cos', label: 'cos(x)  →  0,739' },
      { value: 'logistic', label: 'Logistica: r·x(1−x)' },
    ] },
    { key: 'r', showIf: p => p.scene === 'cobweb' && p.recType === 'logistic', label: 'Parametro r', short: 'r', unit: '', min: 0.5, max: 3.8, step: 0.05, value: 2.8, quick: true, tune: true },
    { key: 'a0', showIf: p => p.scene === 'cobweb', label: 'Valore iniziale a₀', short: 'a₀', unit: '', min: 0.05, max: 3.2, step: 0.05, value: 0.4, tune: true },
    { key: 'steps', showIf: p => p.scene === 'cobweb', label: 'Passi ragnatela', short: 'Passi', unit: '', min: 2, max: 30, step: 1, value: 12, tune: true },
    { key: 'nMax', showIf: p => p.scene !== 'cobweb', label: 'Termini N_max', short: 'N_max', unit: '', min: 10, max: 40, step: 1, value: 24, quick: true, tune: true, refit: true },
    { key: 'showBand', showIf: p => p.scene === 'limit' || p.scene === 'squeeze', type: 'toggle', label: 'Banda ε / fascia carabinieri', short: 'Banda ε', value: true, live: true },
    { key: 'showEnv', showIf: p => p.scene !== 'cobweb', type: 'toggle', label: 'Curva inviluppo', short: 'Inviluppo', value: false, live: true },
    { key: 'grid', type: 'toggle', label: 'Griglia', value: true, live: true },
  ],

  presets: [
    { label: 'Armonica 1/n → 0', values: { scene: 'limit', seqType: 'inv', eps: 0.20, nMax: 24, showBand: true, showEnv: false } },
    { label: 'Numero di Nepero (1+1/n)ⁿ → e', values: { scene: 'limit', seqType: 'euler', eps: 0.12, nMax: 24, showBand: true, showEnv: true } },
    { label: 'Limitata non regolare (−1)ⁿ', values: { scene: 'limit', seqType: 'osc', eps: 0.50, nMax: 20, showBand: true, showEnv: false } },
    { label: 'Carabinieri: sin(n)/n → 0', values: { scene: 'squeeze', sqType: 'sin', nMax: 26, showBand: true } },
    { label: 'Geometrica oscillante (q = −0,8)', values: { scene: 'geom', q: -0.8, nMax: 22, showEnv: true } },
    { label: 'Ragnatela di Erone (→ √2)', values: { scene: 'cobweb', recType: 'heron', a0: 0.45, steps: 10 } },
  ],

  view(p) {
    if (p.scene === 'cobweb') {
      if (p.recType === 'logistic') return { xmin: -0.18, xmax: 1.18, ymin: -0.16, ymax: 1.14 };
      if (p.recType === 'cos') return { xmin: -0.22, xmax: 1.78, ymin: -0.22, ymax: 1.5 };
      return { xmin: -0.35, xmax: 3.65, ymin: -0.35, ymax: 3.15 };
    }
    if (document.body.classList.contains('guided')) return { xmin: -4.95, xmax: 4.95, ymin: -2.15, ymax: 4.1 };   // la didascalia spinge tutto in su
    return { xmin: -4.95, xmax: 4.95, ymin: -2.65, ymax: 3.35 };   // spazio in alto per cursori e formule chiave
  },

  drawBackground(ctx, cam, colors) {
    const M = palette(colors);
    ctx.fillStyle = M.bg;
    ctx.fillRect(0, 0, cam.w, cam.h);
    if (lastParams?.scene === 'cobweb') {
      drawPlaneGrid(ctx, cam, M);
    }
  },

  init(p) {
    const st = { t: 0 };
    lastState = st;
    lastParams = p;
    return st;
  },

  step(st, dt) {
    st.t += dt;
  },

  retune(st, p) {
    lastParams = p;
  },

  done(st, p) {
    if (p.scene === 'cobweb') {
      const total = Math.round(p.steps ?? 12);
      return 1 + st.t * 1.85 >= total + 0.6;
    }
    const total = Math.round(p.nMax ?? 24) + (p.scene === 'geom' ? 1 : 0);
    const speed = p.scene === 'geom' ? 4.5 : p.scene === 'squeeze' ? 4.0 : 4.2;
    return 1 + st.t * speed >= total + 0.9;
  },

  sample(st, p) {
    if (p.scene === 'cobweb') {
      const total = Math.round(p.steps ?? 12);
      const { rd, vals } = computeCobweb(p, total);
      const k = st.t <= 1e-6 ? vals.length - 1 : Math.min(vals.length - 1, Math.floor(1 + st.t * 1.85));
      const an = vals[k];
      return { t: k, an, dist: Math.abs(an - rd.fixed) };
    }
    const nMax = Math.round(p.nMax ?? 24);
    const speed = p.scene === 'geom' ? 4.5 : p.scene === 'squeeze' ? 4.0 : 4.2;
    const rawK = st.t <= 1e-6 ? nMax : Math.min(nMax, Math.floor(1 + st.t * speed));
    if (p.scene === 'squeeze') {
      const def = SQ_DEFS[p.sqType] ?? SQ_DEFS.sin;
      const an = def.aFn(rawK);
      return { t: rawK, an, dist: Math.abs(an - def.L) };
    }
    if (p.scene === 'geom') {
      const q = p.q ?? 0.78;
      const reg = geomRegime(q);
      const an = Math.pow(q, rawK);
      return { t: rawK, an, dist: reg.L !== null ? Math.abs(an - reg.L) : Math.abs(an) };
    }
    const def = SEQ_DEFS[p.seqType] ?? SEQ_DEFS.inv;
    const an = def.fn(rawK);
    return { t: rawK, an, dist: def.regular ? Math.abs(an - def.L) : Math.abs(an) };
  },

  graphs: [
    { title: 'Termine a_n', series: [{ key: 'an', label: 'a_n', color: 'vel' }] },
    { title: 'Distanza |a_n − L|', series: [{ key: 'dist', label: '|a_n − L|', color: 'normal' }] },
  ],

  pointerHover({ sx, sy }) {
    hoverKind = hitTest(sx, sy, lastParams);
  },

  cursorAt({ sx, sy }) {
    const h = hitTest(sx, sy, lastParams);
    if (h === 'eps') return 'ns-resize';
    if (h === 'a0') return 'ew-resize';
    return null;
  },

  pointerDown({ sx, sy, api }) {
    const p = lastParams;
    const h = hitTest(sx, sy, p);
    if (!h || !p) return null;
    dragKind = h;

    if (h === 'eps') {
      const r0 = plotRange(p);
      const def0 = SEQ_DEFS[p.seqType] ?? SEQ_DEFS.inv;
      const center = def0.regular ? def0.L : (def0.bandCenter ?? 0);
      const mr = handleInfo.eps?.mobileRect ?? null;
      return {
        move({ wy, sy: nsy }) {
          let yVal;
          if (mr) {
            yVal = r0.y0 + ((mr.by - nsy) / Math.max(1, mr.by - mr.ty)) * (r0.y1 - r0.y0);
          } else {
            const map = makeMapper({ cam: lastCam, S: (x, y) => lastCam.toScreen(x, y) }, r0);
            yVal = map.yFromWorld(wy);
          }
          p.eps = Math.round(clamp(yVal - center, 0.04, 1.20) * 100) / 100;
          api.refresh();
        },
        up() { dragKind = null; },
      };
    }

    if (h === 'a0') {
      return {
        move({ wx }) {
          const rd = recDef(p);
          p.a0 = Math.round(clamp(wx, rd.xMin, rd.xMax) * 20) / 20;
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
    const S = stage.begin(P, ui), M = S.M;
    const still = S.still || reducedMotion();

    if (p.scene === 'squeeze') drawSqueezeScene(P, M, st, p, still);
    else if (p.scene === 'geom') drawGeomScene(P, M, st, p, still);
    else if (p.scene === 'cobweb') drawCobwebScene(P, M, st, p, still);
    else drawLimitScene(P, M, st, p, still);
    drawHints(P, M, S, p);
  },

  // Condizione mostrata sulla scena: il comportamento della mappa logistica al variare di r.
  regime(st, p) {
    if (p.scene === 'geom') {
      const g = geomRegime(p.q ?? 0.78), osc = g.key === 'conv' && p.q < 0, one = Math.abs(p.q + 1) <= 1e-9;
      const [title, why] = { conv: ['Converge a 0', osc ? '-1<q<0' : '|q|<1'], const: ['Costante', 'q=1'], div: ['Diverge a +∞', 'q>1'], irr: ['Non ha limite', one ? 'q=-1' : 'q<-1'] }[g.key];
      const note = osc ? '\\text{, cambiando segno}' : g.key === 'irr' ? (one ? '\\text{: oscilla tra }1\\text{ e }-1' : '\\text{: oscilla e }|q^n|\\text{ cresce}') : '';
      return { key: g.key + osc + one, up: document.body.classList.contains('guided') ? 0 : 62, color: { conv: 'normal', const: 'vel', div: 'acc', irr: 'weight' }[g.key], title: `\\text{${title}}`, why: why + note };
    }
    if (p.scene !== 'cobweb' || p.recType !== 'logistic') return null;
    const r = `r=${tn(p.r, 2)}`;
    if (p.r <= 1) return { key: 'zero', up: 62, color: 'weight', title: '\\text{Si spegne: tende a }0', why: `${r}\\le 1` };
    if (p.r <= 3) return { key: 'fix', up: 62, color: 'normal', title: '\\text{Converge a un punto fisso}', why: `1<${r}\\le 3` };
    if (p.r < 1 + Math.sqrt(6)) return { key: 'two', up: 62, color: 'acc', title: '\\text{Oscilla tra due valori}', why: `3<${r}<1+\\sqrt{6}` };
    return p.r < 3.57
      ? { key: 'more', up: 62, color: 'acc', title: '\\text{Il ciclo raddoppia: 4, 8, 16… valori}', why: `1+\\sqrt{6}<${r}<3{,}57` }
      : { key: 'chaos', up: 62, color: 'applied', title: '\\text{Regime caotico}', why: `${r}>3{,}57` };
  },

  formulas(st, p) {
    if (p.scene === 'squeeze') {
      const def = SQ_DEFS[p.sqType] ?? SQ_DEFS.sin;
      const nMax = Math.round(p.nMax ?? 24);
      const k = !st || st.t <= 1e-6 ? nMax : Math.min(nMax, Math.floor(1 + st.t * 4.0));
      const ak = def.aFn(k), bk = def.bFn(k), ck = def.cFn(k);
      return [
        { h: 'Teorema dei carabinieri' },
        { key: true, tex: def.tex },
        { key: true, tex: `\\lim_{n\\to\\infty} a_n = ${Ccol('normal', def.LTex)}` },
        { tex: `${Ccol('vel', `b_{${k}} = ${tn(bk, 3)}`)} \\le ${Ccol('normal', `a_{${k}} = ${tn(ak, 3)}`)} \\le ${Ccol('acc', `c_{${k}} = ${tn(ck, 3)}`)}` },
        { tex: `c_{${k}} - b_{${k}} = ${tn(ck - bk, 3)}` },
      ];
    }

    if (p.scene === 'geom') {
      const q = p.q ?? 0.78;
      const reg = geomRegime(q);
      const nMax = Math.round(p.nMax ?? 24);
      const k = !st || st.t <= 1e-6 ? nMax : Math.min(nMax, Math.floor(1 + st.t * 4.5));
      const ak = Math.pow(q, k);
      const col = reg.colorKey === 'fy' ? 'normal' : reg.colorKey === 'neg' ? 'vel' : reg.colorKey === 'acc' ? 'acc' : 'weight';
      return [
        { h: 'Successione geometrica' },
        { key: true, tex: `a_n = q^n \\qquad (q = ${tn(q, 2)})` },
        { key: true, tex: `L = \\lim_{n\\to\\infty} q^n = ${Ccol(col, reg.LTex)}` },
        { tex: `a_{${k}} = (${tn(q, 2)})^{${k}} = ${Math.abs(ak) > 9999 ? tn(ak, 2) : tn(ak, 4)}` },
      ];
    }

    if (p.scene === 'cobweb') {
      const total = Math.round(p.steps ?? 12);
      const { rd, a0, vals } = computeCobweb(p, total);
      const k = !st || st.t <= 1e-6 ? vals.length - 1 : Math.min(vals.length - 1, Math.floor(1 + st.t * 1.85));
      const ak = vals[k];
      return [
        { h: `Successione ricorsiva — ${rd.name}` },
        { key: true, tex: `a_{n+1} = ${rd.gTex.replace(/^g\(x\)\s*=\s*/, '').replaceAll('x', 'a_n')}` },
        { key: true, tex: `${Ccol('normal', rd.fixedTex)}` },
        { tex: `a_0 = ${Ccol('acc', tn(a0, 2))}\\qquad a_{${k}} = ${tn(ak, 4)}` },
        { tex: `|a_{${k}} - L| = ${tn(Math.abs(ak - rd.fixed), 4)}` },
      ];
    }

    // limit
    const def = SEQ_DEFS[p.seqType] ?? SEQ_DEFS.inv;
    const eps = p.eps ?? 0.25;
    const nMax = Math.round(p.nMax ?? 24);
    const k = !st || st.t <= 1e-6 ? nMax : Math.min(nMax, Math.floor(1 + st.t * 4.2));
    const ak = def.fn(k);
    const N = def.threshold(eps);
    const nStr = !def.regular && N === null
      ? Ccol('weight', '\\text{non esiste}')
      : (Number.isFinite(N) ? Ccol('acc', String(N)) : Ccol('acc', '> 6000'));
    const lColor = def.regular ? 'normal' : 'weight';

    return [
      { h: `Definizione di limite — ${def.name}` },
      { key: true, tex: def.tex },
      { key: true, tex: `L = \\lim_{n\\to\\infty} a_n = ${Ccol(lColor, def.LTex)}` },
      { key: true, tex: `\\varepsilon = ${Ccol('normal', tn(eps, 2))}\\qquad N(\\varepsilon) = ${nStr}` },
      { tex: `a_{${k}} = ${tn(ak, 4)}\\qquad |a_{${k}} - L| = ${tn(Math.abs(ak - (def.regular ? def.L : 0)), 4)}` },
      { tex: `\\text{${def.note}}` },
    ];
  },

  derivation(p) {
    const eps = CT('normal', '\\varepsilon');
    const N = CT('acc', 'N');

    if (p.scene === 'squeeze') {
      const res = `\\lim_{n\\to\\infty} a_n = L`;
      return {
        id: 'squeeze_thm',
        title: 'Teorema dei carabinieri',
        steps: [
          { tex: `b_n \\le a_n \\le c_n \\quad (n \\ge n_0)`, note: 'Ipotesi: la successione a_n è schiacciata tra b_n e c_n' },
          { tex: `L - ${eps} < b_n \\quad \\text{per } n \\ge ${N}_b`, note: 'Perché b_n → L: definitivamente sta sopra L − ε' },
          { tex: `c_n < L + ${eps} \\quad \\text{per } n \\ge ${N}_c`, note: 'Perché c_n → L: definitivamente sta sotto L + ε' },
          { tex: `${N} = \\max(${N}_b,\\, ${N}_c)`, note: 'Scegliamo la soglia più grande tra le due' },
          { tex: `L - ${eps} < b_n \\le a_n \\le c_n < L + ${eps}`, note: 'Per ogni n ≥ N anche a_n resta intrappolata nella banda' },
          { tex: res, note: 'Dunque a_n converge allo stesso limite L' },
          { box: res, note: 'Funziona anche quando a_n oscilla come sin(n)/n' },
        ],
      };
    }

    if (p.scene === 'geom') {
      const res = `\\lim_{n\\to\\infty} q^n = 0 \\quad (|q| < 1)`;
      return {
        id: 'geom_limit',
        title: 'Limite di qⁿ con Bernoulli',
        steps: [
          { tex: `0 < |q| < 1 \\Longrightarrow |q| = \\frac{1}{1 + h}`, note: 'Poniamo h = 1/|q| − 1 > 0' },
          { tex: `(1 + h)^n \\ge 1 + nh`, note: 'Disuguaglianza di Bernoulli (per ogni n ≥ 1)' },
          { tex: `|q^n| = \\frac{1}{(1 + h)^n} \\le \\frac{1}{1 + nh} < \\frac{1}{nh}`, note: 'Invertendo il verso della disuguaglianza' },
          { tex: `\\frac{1}{nh} < ${eps} \\Leftrightarrow n > \\frac{1}{h\\,${eps}}`, note: 'Un n così grande esiste sempre (proprietà archimedea)' },
          { tex: res, note: 'Per il teorema del confronto (o carabinieri)' },
          { box: res, note: 'Se invece q > 1 si ottiene qⁿ ≥ 1 + nh → +∞' },
        ],
      };
    }

    if (p.scene === 'cobweb') {
      if (p.recType === 'logistic') {
        const res = `L = 1 - \\frac{1}{r}`;
        return {
          id: 'logistic_fix',
          title: 'Punto fisso della mappa logistica',
          steps: [
            { tex: `a_{n+1} = r\\,a_n(1 - a_n)`, note: 'Se la successione converge a L, si passa al limite' },
            { tex: `L = r\\,L(1 - L)`, note: 'Equazione di punto fisso (intersezione con y = x)' },
            { tex: `L = 0 \\quad \\text{oppure} \\quad 1 = r(1 - L)`, note: 'Per L ≠ 0 dividiamo entrambi i membri per L' },
            { tex: res, note: 'La successione ci arriva davvero per 1 < r ≤ 3' },
            { box: res, note: 'Oltre r = 3 il punto fisso c’è ancora, ma la successione oscilla tra più valori' },
          ],
        };
      }
      if (p.recType === 'cos') {
        const res = `L = \\cos L \\approx 0{,}739`;
        return {
          id: 'cos_fix',
          title: 'Punto fisso di cos(x)',
          steps: [
            { tex: `a_{n+1} = \\cos(a_n)`, note: 'Il coseno è una funzione continua' },
            { tex: `L = \\cos L`, note: 'Al limite a_{n+1} e a_n coincidono col punto fisso L' },
            { tex: `|\\cos x - \\cos L| = 2\\left|\\sin\\frac{x+L}{2}\\,\\sin\\frac{x-L}{2}\\right| \\le \\sin(1)\\,|x-L|`, note: 'Prostaferesi su [0, 1]: a ogni passo la distanza da L si riduce, perché sin(1) ≈ 0,84' },
            { tex: res, note: 'La distanza tende a 0: la successione converge a L' },
            { box: res, note: 'Vale per qualsiasi a₀: dopo due passi si è già in [0, 1]' },
          ],
        };
      }
      const res = `L = \\sqrt{2}`;
      return {
        id: 'heron_fix',
        title: 'Limite della successione di Erone',
        steps: [
          { tex: `a_{n+1} = \\frac{1}{2}\\left(a_n + \\frac{2}{a_n}\\right)`, note: 'Con a₀ > 0, da a₁ in poi aₙ ≥ √2 e la successione decresce: il limite esiste' },
          { tex: `L = \\frac{1}{2}\\left(L + \\frac{2}{L}\\right)`, note: 'Passando al limite (con L > 0)' },
          { tex: `2L = L + \\frac{2}{L} \\Longrightarrow L = \\frac{2}{L}`, note: 'Moltiplichiamo per 2 e sottraiamo L' },
          { tex: `L^2 = 2 \\Longrightarrow L = \\sqrt{2}`, note: 'Escludendo la radice negativa perché a_n > 0' },
          { tex: res, note: 'Vicino al limite le cifre esatte circa raddoppiano a ogni passo' },
          { box: res, note: 'Sul grafico è il punto in cui y = g(x) incontra la bisettrice' },
        ],
      };
    }

    // limit: esempio canonico 1/n -> 0 o (2n+1)/(n+1) -> 2
    if (p.seqType === 'rat') {
      const res = `${N}(${eps}) = \\lfloor 1/${eps} \\rfloor`;
      return {
        id: 'rat_eps',
        title: 'Soglia N(ε) per (2n+1)/(n+1) → 2',
        steps: [
          { tex: `\\left|\\frac{2n+1}{n+1} - 2\\right| < ${eps}`, note: 'Definizione di limite con L = 2' },
          { tex: `\\left|\\frac{-1}{n+1}\\right| = \\frac{1}{n+1} < ${eps}`, note: 'Portiamo al denominatore comune n + 1' },
          { tex: `n + 1 > \\frac{1}{${eps}} \\Leftrightarrow n > \\frac{1}{${eps}} - 1`, note: 'Isoliamo l’indice naturale n' },
          { tex: res, note: 'È il primo intero maggiore di 1/ε − 1 (almeno 1, perché n parte da 1)' },
          { box: res, note: 'Stringendo ε, la linea gialla N(ε) si sposta a destra' },
        ],
      };
    }

    const res = `${N}(${eps}) = \\lfloor 1/${eps} \\rfloor + 1`;
    return {
      id: 'inv_eps',
      title: 'Soglia N(ε) per aₙ = 1/n → 0',
      steps: [
        { tex: `\\left|\\frac{1}{n} - 0\\right| < ${eps}`, note: 'Vogliamo che a_n cada nella banda verde (−ε, +ε)' },
        { tex: `\\frac{1}{n} < ${eps} \\Leftrightarrow n > \\frac{1}{${eps}}`, note: 'Poiché n > 0 ed ε > 0' },
        { tex: res, note: 'Il primo numero naturale strettamente maggiore di 1/ε: esiste per ogni ε > 0' },
        { box: res, note: 'Esempio: per ε = 0,10 otteniamo N(ε) = 11' },
      ],
    };
  },

  lesson: {
    base: { scene: 'limit', seqType: 'inv', eps: 0.30, nMax: 24, showBand: true, showEnv: false, grid: true },
    steps: [
      { title: 'La sfida ε – N(ε)',
        say: 'Una successione converge a $[normal L]$ se, scelta una banda $(L-\\varepsilon,\\, L+\\varepsilon)$ comunque stretta, tutti i termini da una soglia gialla $[acc N(\\varepsilon)]$ in poi restano dentro la banda.' },
      { title: 'Stringi la banda fino a ε = 0,10', derive: 'inv_eps',
        say: 'Osserva dove si sposta la linea verticale gialla mentre riduci $[normal \\varepsilon]$ per $a_n = 1/n$.',
        goal: { ask: 'Prova tu: stringi la banda (con la maniglia sul bordo superiore o cambiando $\\varepsilon$) fino a $\\varepsilon \\le 0{,}10$.', only: ['eps'], test: p => p.eps <= 0.105,
          ok: 'Per $\\varepsilon = 0{,}10$ si ha $N(\\varepsilon) = \\lfloor 1/0{,}10 \\rfloor + 1 = 11$: dal termine $a_{11}$ in poi sono tutti dentro.' } },
      { title: 'Una successione non regolare', set: { scene: 'limit', seqType: 'osc', eps: 0.50, nMax: 20, showBand: true },
        say: 'La successione $a_n = (-1)^n$ è limitata tra $-1$ e $1$, ma salta sempre dall’uno all’altro. Una banda con $\\varepsilon < 1$, ovunque la si centri, non può contenere tutti e due i valori: $[weight N(\\varepsilon)]$ non esiste.' },
      { title: 'Teorema dei carabinieri', play: true, set: { scene: 'squeeze', sqType: 'sin', nMax: 26, showBand: true },
        say: 'I punti $a_n = \\sin(n)/n$ restano sempre tra $-1/n$ e $1/n$. Le due curve tendono a $0$, quindi anche $a_n$ tende a $0$.' },
      { title: 'La successione geometrica', set: { scene: 'geom', q: 1.18, nMax: 22, showEnv: true },
        say: 'Per $q > 1$ la successione $q^n$ diverge a $+\\infty$.',
        goal: { ask: 'Prova tu: sposta la ragione $q$ finché la successione converge a $0$.', only: ['q'], test: p => Math.abs(p.q) < 0.99,
          ok: 'Per $|q| < 1$ il termine $q^n$ tende a $0$: decrescendo se $0 < q < 1$, cambiando segno se $q < 0$. La prossima tappa è Limiti e continuità.' } },
    ],
  },

  theory: `
<h2>Successioni numeriche</h2>
<p>Una <b>successione reale</b> è una funzione $a : \\mathbb{N} \\to \\mathbb{R}$, indicata con $(a_n)_{n\\ge 1}$. A differenza delle funzioni di variabile reale, il suo grafico è formato da punti isolati $(n, a_n)$.</p>

<h3>Definizione di limite finito (ε – N)</h3>
<div class="box">$$\\lim_{n \\to \\infty} a_n = L \\iff \\forall\\,\\varepsilon &gt; 0 \\;\\exists\\,N(\\varepsilon) \\in \\mathbb{N} : \\forall\\,n \\ge N(\\varepsilon), \\quad |a_n - L| &lt; \\varepsilon$$
Più piccola è la banda $(L-\\varepsilon,\\, L+\\varepsilon)$, più in là può trovarsi la soglia $N(\\varepsilon)$, ma da quel punto in poi <b>tutti</b> i termini restano dentro la banda.</div>
<p>Una successione che ha limite, finito o infinito, si dice <b>regolare</b>: <b>convergente</b> se il limite è finito, <b>divergente</b> se è $\\pm\\infty$. Altrimenti è <b>non regolare</b> (o irregolare), come $(-1)^n$: limitata, ma senza limite.</p>
<p><b>Regolarità delle successioni monotone:</b> ogni successione monotona ha limite; se è anche limitata, converge.</p>

<h3>Teorema dei carabinieri (del confronto)</h3>
<p>Se definitivamente $b_n \\le a_n \\le c_n$ e $\\lim_{n\\to\\infty} b_n = \\lim_{n\\to\\infty} c_n = L$, allora anche $\\lim_{n\\to\\infty} a_n = L$. Un esempio classico è $-\\frac{1}{n} \\le \\frac{\\sin n}{n} \\le \\frac{1}{n} \\implies \\lim_{n\\to\\infty} \\frac{\\sin n}{n} = 0$.</p>

<h3>Successione geometrica e numero di Nepero</h3>
<ul>
  <li><b>$a_n = q^n$:</b> converge a $0$ se $|q| &lt; 1$; è costante ($1$) se $q = 1$; diverge a $+\\infty$ se $q &gt; 1$; è irregolare se $q \\le -1$.</li>
  <li><b>Numero di Nepero:</b> $a_n = \\left(1 + \\frac{1}{n}\\right)^n$ è strettamente crescente e limitata superiormente, e converge a $e \\approx 2{,}71828$.</li>
</ul>

<h3>Successioni ricorsive e ragnatela</h3>
<p>Per $a_{n+1} = g(a_n)$ con $g$ continua, se esiste il limite finito $L$, allora $L$ deve soddisfare l'equazione di <b>punto fisso</b> $L = g(L)$. Geometricamente corrisponde all'intersezione tra il grafico $y = g(x)$ e la bisettrice $y = x$.</p>

<h3>Esercizi</h3>
<details><summary>1. Determina la soglia $N(\\varepsilon)$ per $a_n = \\frac{1}{n}$ con $\\varepsilon = 0{,}05$.</summary>
<p>Serve $\\frac{1}{n} &lt; 0{,}05 \\iff n &gt; 20$. Quindi $N(0{,}05) = \\lfloor 20 \\rfloor + 1 = 21$: da $a_{21}$ in poi tutti i termini sono minori di $0{,}05$.</p></details>
<details><summary>2. Calcola $\\lim_{n\\to\\infty} \\left(2 + \\frac{\\cos n}{n}\\right)$ giustificando il passaggio.</summary>
<p>Poiché $-1 \\le \\cos n \\le 1$, per ogni $n \\ge 1$ si ha $2 - \\frac{1}{n} \\le 2 + \\frac{\\cos n}{n} \\le 2 + \\frac{1}{n}$. Entrambe le successioni esterne tendono a $2$, quindi per il teorema dei carabinieri il limite vale $2$.</p></details>
<details><summary>3. Trova il limite positivo della ricorsiva di Erone $a_{n+1} = \\frac{1}{2}\\left(a_n + \\frac{2}{a_n}\\right)$.</summary>
<p>Da $a_1$ in poi la successione è decrescente e $a_n \\ge \\sqrt{2}$, quindi converge. Imponendo il punto fisso $L = \\frac{1}{2}\\left(L + \\frac{2}{L}\\right)$ si ottiene $2L = L + \\frac{2}{L} \\implies L^2 = 2$. Poiché $a_n &gt; 0$, il limite è $L = \\sqrt{2} \\approx 1{,}414$.</p></details>
`,
};
