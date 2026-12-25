// Modulo «Funzioni e grafici» (Matematica — Analisi 1, Cap. 3–4 del Compendio):
// 4 scenari personalizzabili in stile 3Blue1Brown / Manim:
//   1. grapher — Graficatore libero f(x), g(x), h(x) stile Desmos/GeoGebra con toggle, tastierino iPad, zeri, intersezioni e punto tracciabile
//   2. elem    — Funzioni elementari o f(x) libera con trasformazioni a·f(b(x − c)) + d, frecce di traslazione e punto chiave
//   3. inverse — Iniettività (test retta orizzontale y = y₀ trascinabile) e funzione inversa su qualsiasi f(x) libera riflessa rispetto a y = x
//   4. compose — Composizione g(f(x)) per qualsiasi coppia f, g libera con percorso visivo in 3 frecce

import { clamp, fmt, tn } from '../core/math.js';
import { palette, mixHex, drawPlaneGrid, drawPlaneAxes, tex, texWidth, arrowS, glowStroke, reducedMotion } from '../core/manim.js';
import { Stage, C as Ccol } from '../core/annot.js';
import { freeStrip } from '../core/strip.js';
import {
  compileExpr,
  exprToTex,
  sampleCurve,
  findRoots,
  findIntersections,
  findPreimages,
  ELEMENTARY,
  ELEMENTARY_LIST,
} from './functions-math.js';

const stage = new Stage();
let curParams = null;
let curState = null;
let curCam = null;

// Cache espressioni compilate per evitare ricompilazioni a ogni fotogramma
const exprCache = new Map();

function getCompiled(key, raw, allowEmpty = false) {
  const s = String(raw ?? '').trim();
  const prev = exprCache.get(key);
  if (prev && prev.raw === s && prev.allowEmpty === allowEmpty) return prev.res;
  const res = allowEmpty && !s
    ? { ok: true, empty: true, raw: '', fn: () => NaN }
    : compileExpr(s);
  exprCache.set(key, { raw: s, allowEmpty, res });
  return res;
}

// Cache per la stima di iniettività sul viewport nello scenario inverse
const injCache = { key: '', value: true };

// Stato geometrico per trascinamento diretto e hover (coordinate schermo)
const HIT = {
  x0: null,   // { x, y }
  y0: null,   // { x, y, x0, x1 }
  cd: null,   // { x, y }
};
let hoverKind = null;
let dragKind = null;

// Riferimento ai controlli del pannello custom per sincronizzare presets / ScenarioMenu / lezione
let panelSync = null;
let lastPanelSig = '';

const DEFAULT_VIEWS = {
  grapher: { xmin: -5.4, xmax: 5.4, ymin: -3.8, ymax: 3.8 },
  compose: { xmin: -3.8, xmax: 3.8, ymin: -2.8, ymax: 3.2 },
  elemCustom: { xmin: -5.4, xmax: 5.4, ymin: -3.8, ymax: 3.8 },
  invCustom: { xmin: -4.8, xmax: 4.8, ymin: -3.8, ymax: 3.8 },
};

const QUICK_CHIPS = [
  ['x^2', 'x²'],
  ['sqrt(', '√'],
  ['abs(', '|x|'],
  ['sin(', 'sin'],
  ['cos(', 'cos'],
  ['tan(', 'tan'],
  ['ln(', 'ln'],
  ['exp(', 'eˣ'],
  ['pi', 'π'],
  ['1/(', '1/x'],
];

const GRAPHER_EXAMPLES = [
  ['x^2 - 2', 'x² − 2'],
  ['sin(x)', 'sin(x)'],
  ['e^x', 'eˣ'],
  ['ln(x)', 'ln(x)'],
  ['1/x', '1/x'],
  ['|x|', '|x|'],
];

const INVERSE_EXAMPLES = [
  ['x^2', 'x²'],
  ['x^3', 'x³'],
  ['e^x', 'eˣ'],
  ['sin(x)', 'sin(x)'],
  ['sqrt(x)', '√x'],
  ['2x - 1', '2x − 1'],
];

const COMPOSE_EXAMPLES = [
  ['x^2', 'sin(x)', 'sin(x²)'],
  ['x^2 - 1', 'sqrt(x)', '√(x²−1)'],
  ['x^2 + 1', 'ln(x)', 'ln(x²+1)'],
  ['-x^2', 'e^x', 'e^(−x²)'],
  ['x + 1', 'x^2', '(x+1)²'],
  ['sin(x)', '|x|', '|sin(x)|'],
];

const INV_NOTE_CLEAN = {
  linear: '\\text{biiettiva su } \\mathrm{R}',
  quad: '\\text{su } x \\ge 0',
  cubic: '\\text{biiettiva su } \\mathrm{R}',
  abs: '\\text{solo su } x \\ge 0',
  recip: '\\text{involuzione}',
  sqrt: '\\text{su } x \\ge 0',
  exp: '\\text{su } x > 0',
  ln: '\\text{su } \\mathrm{R}',
  sin: '\\text{su } [-\\pi/2,\\,\\pi/2]',
  cos: '\\text{su } [0,\\,\\pi]',
  tan: '\\text{su } (-\\pi/2,\\,\\pi/2)',
};

// Restrizione su cui le elementari non iniettive diventano invertibili.
const INV_RESTR = { quad: 'x\\ge 0', abs: 'x\\ge 0', sin: '|x|\\le \\pi/2', cos: '0\\le x\\le \\pi', tan: '|x|<\\pi/2' };

/* ================= Normalizzazione e riconoscimento elementari ================= */

function normalizeKey(raw) {
  return String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '')
    .replace(/[−–—]/g, '-')
    .replace(/²/g, '^2')
    .replace(/³/g, '^3')
    .replace(/√\(([^)]+)\)/g, 'sqrt($1)')
    .replace(/√([a-z0-9.]+)/g, 'sqrt($1)')
    .replace(/\|([^|]+)\|/g, 'abs($1)')
    .replace(/\bsen\(/g, 'sin(')
    .replace(/\btg\(/g, 'tan(');
}

const ELEM_BY_EXPR = new Map();
for (const e of ELEMENTARY_LIST) {
  ELEM_BY_EXPR.set(normalizeKey(e.expr), e);
}
ELEM_BY_EXPR.set('e^x', ELEMENTARY.exp);
ELEM_BY_EXPR.set('e^(x)', ELEMENTARY.exp);
ELEM_BY_EXPR.set('x^-1', ELEMENTARY.recip);
ELEM_BY_EXPR.set('x^(-1)', ELEMENTARY.recip);
ELEM_BY_EXPR.set('1/(x)', ELEMENTARY.recip);

function matchElementary(raw) {
  const k = normalizeKey(raw);
  return k ? (ELEM_BY_EXPR.get(k) ?? null) : null;
}

function elemObj(p) {
  return ELEMENTARY[p.elemType] ?? ELEMENTARY.quad;
}

function effectiveInvExpr(p) {
  return p.invExpr === undefined ? elemObj(p).expr : String(p.invExpr);
}

function effectiveElemExpr(p) {
  return p.elemExpr === undefined ? elemObj(p).expr : String(p.elemExpr);
}

/* ================= Stili del pannello custom ================= */

function ensurePanelStyle() {
  if (document.getElementById('fn-panel-style')) return;
  const st = document.createElement('style');
  st.id = 'fn-panel-style';
  st.textContent = `
    .fn-expr-box { display: flex; flex-direction: column; gap: 4px; margin-bottom: 7px; }
    .fn-expr-box.is-off .fn-inp-wrap { opacity: .48; }
    .fn-expr-row { display: flex; align-items: stretch; gap: 6px; }
    .fn-tag-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 5px;
      min-width: 62px;
      min-height: 44px;
      padding: 0 7px;
      border: 1px solid var(--panel-border);
      border-radius: 9px;
      background: var(--ui-hover);
      color: var(--c-text);
      cursor: pointer;
      font: 600 12.5px/1 KaTeX_Math, "Times New Roman", serif;
      font-style: italic;
      flex-shrink: 0;
    }
    .fn-tag-btn.static { cursor: default; }
    .fn-tag-btn.is-off { opacity: .48; }
    .fn-tag-btn.is-off .fn-dot { background: transparent !important; }
    .fn-dot {
      width: 10px;
      height: 10px;
      border-radius: 50%;
      border: 2px solid currentColor;
      background: currentColor;
      flex-shrink: 0;
    }
    .fn-tag-btn.is-f { color: var(--c-vel); }
    .fn-tag-btn.is-g { color: var(--c-normal); }
    .fn-tag-btn.is-h { color: var(--c-acc); }
    .fn-inp-wrap {
      flex: 1;
      min-width: 0;
      display: flex;
      align-items: center;
      border: 1px solid var(--panel-border);
      border-left: 3px solid var(--c-vel);
      border-radius: 9px;
      background: var(--c-bg);
      overflow: hidden;
      min-height: 44px;
    }
    .fn-inp-wrap.is-g { border-left-color: var(--c-normal); }
    .fn-inp-wrap.is-h { border-left-color: var(--c-acc); }
    .fn-inp-wrap.is-err { border-color: var(--danger); border-left-color: var(--danger); }
    .fn-inp {
      flex: 1;
      min-width: 0;
      border: 0;
      background: transparent;
      color: var(--c-text);
      padding: 8px 8px;
      font: 500 14px/1.2 ui-monospace, SFMono-Regular, Menlo, monospace;
      outline: none;
      -webkit-user-select: text;
      user-select: text;
      min-height: 42px;
    }
    .fn-clr {
      border: 0;
      background: transparent;
      color: var(--c-muted);
      width: 40px;
      min-height: 44px;
      cursor: pointer;
      font-size: 18px;
      display: grid;
      place-items: center;
      flex-shrink: 0;
    }
    .fn-clr:hover { color: var(--c-text); background: var(--ui-hover); }
    .fn-err { font-size: 12px; color: var(--danger); padding-left: 68px; line-height: 1.3; }
    .fn-sub-lbl {
      font: 600 11px/1.2 var(--ui-font);
      text-transform: uppercase;
      letter-spacing: .04em;
      color: var(--c-muted);
      margin: 8px 0 5px;
    }
    .fn-ex-grid {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 5px;
      margin: 0 0 8px;
    }
    .fn-ex-chip {
      border: 1px solid var(--panel-border);
      background: var(--ui-hover);
      color: var(--c-text);
      border-radius: 8px;
      padding: 4px 6px;
      font: 500 12.5px/1.1 var(--ui-font);
      min-height: 44px;
      cursor: pointer;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .fn-ex-chip:hover { border-color: var(--accent); }
    .fn-ex-chip:active { background: var(--accent-soft); }
    .fn-keypad {
      display: grid;
      grid-template-columns: repeat(5, 1fr);
      gap: 4px;
      margin: 0 0 8px;
    }
    .fn-chip {
      border: 1px solid var(--panel-border);
      background: var(--c-bg);
      color: var(--c-text);
      border-radius: 8px;
      padding: 4px 2px;
      font: 600 13px/1 var(--ui-font);
      min-height: 44px;
      cursor: pointer;
    }
    .fn-chip:hover { background: var(--ui-hover); }
    .fn-chip:active { background: var(--accent-soft); }
    .fn-hint { font-size: 11.5px; color: var(--c-muted); margin: 0 0 8px; line-height: 1.35; }
    .fn-sec-sep { height: 1px; background: var(--panel-border); margin: 10px 0; }
    .fn-reset-row { margin-top: 10px; min-height: 44px; width: 100%; }
  `;
  document.head.appendChild(st);
}

/* ================= Helper di disegno ================= */

function drawBadge(ctx, M, cx, cy, w, h, borderCol, alpha = 0.94) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = M.dark ? '#141418' : '#faf7f0';
  ctx.strokeStyle = borderCol;
  ctx.lineWidth = 1.35;
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(cx - w / 2, cy - h / 2, w, h, 8);
  else ctx.rect(cx - w / 2, cy - h / 2, w, h);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawSegments(P, segs, color, opts = {}) {
  const { ctx } = P;
  const width = opts.width ?? 2.7;
  const alpha = opts.alpha ?? 1;
  const dash = opts.dash ?? null;
  const dark = P.M ? P.M.dark : false;
  const glow = opts.glow ?? true;
  if (!segs.length || alpha <= 0.005) return;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (dash) ctx.setLineDash(dash);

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

  if (dark && glow && !dash) {
    trace();
    ctx.globalAlpha = alpha * 0.2;
    ctx.strokeStyle = color;
    ctx.lineWidth = width + 5.2;
    ctx.stroke();
  }
  trace();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
  ctx.restore();
}

function drawReflectedSegments(P, segs, color, opts = {}) {
  const reflected = segs.map(seg => seg.map(([x, y]) => [y, x]));
  drawSegments(P, reflected, color, opts);
}

function drawDot(P, M, wx, wy, color, r = 5.5, { active = false, ring = false, stroke = M.bg } = {}) {
  const { ctx } = P;
  const [sx, sy] = P.S(wx, wy);
  ctx.save();
  if (ring || active) {
    ctx.fillStyle = color;
    ctx.globalAlpha = active ? 0.3 : 0.16;
    ctx.beginPath();
    ctx.arc(sx, sy, r + (active ? 10 : 7), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(sx, sy, active ? r + 1.5 : r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 1.7;
  ctx.stroke();
  ctx.restore();
}

function drawDashedSeg(P, x0, y0, x1, y1, color, alpha = 0.65, dash = [5, 5], width = 1.4) {
  const { ctx } = P;
  const [a, b] = P.S(x0, y0);
  const [c, d] = P.S(x1, y1);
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

function drawBisector(P, M, { x0, x1, y0, y1 }) {
  const lo = Math.max(x0, y0) - 0.2;
  const hi = Math.min(x1, y1) + 0.2;
  if (!(hi > lo)) return;
  drawDashedSeg(P, lo, lo, hi, hi, M.muted, 0.72, [7, 6], 1.5);
  const Z = freeStrip(P.cam, stage.snap);
  const top = (P.S(hi - 0.65, 0)[0] > Z.x1 ? Z.clear : P.cam.padFn?.().top ?? 72) + 26;   // sotto la barra e le formule chiave
  const lx = clamp(Math.min(hi - 0.65, P.cam.toWorld(0, top)[1]), lo + 0.4, hi - 0.2);
  const [sx, sy] = P.S(lx, lx);
  tex(P, sx - 16, sy - 16, 'y = x', { size: 13.5, color: M.muted, align: 'right', halo: M.bg });
}

function coordLabel(x, y, d = 2) {
  return `(${tn(x, d)};\\,${tn(y, d)})`;
}

function activeX0(st, p) {
  if (st?.xAnim != null && Number.isFinite(st.xAnim)) return st.xAnim;
  return p.x0 ?? 1.0;
}

function transformFn(baseFn, p) {
  const a = p.a ?? 1, b = p.b ?? 1, c = p.c ?? 0, d = p.d ?? 0;
  return x => a * baseFn(b * (x - c)) + d;
}

function invColorOf(M) {
  return M.dark ? '#CAA3E8' : '#7d55b0';
}

function transformTex(el, p) {
  const a = p.a ?? 1, b = p.b ?? 1, c = p.c ?? 0, d = p.d ?? 0;
  const fmtSigned = v => (v >= 0 ? ` + ${tn(v, 2)}` : ` - ${tn(-v, 2)}`);
  const aStr = Math.abs(a - 1) < 1e-3 ? '' : Math.abs(a + 1) < 1e-3 ? '-' : `${tn(a, 2)}\\,`;
  const arg = Math.abs(c) < 1e-3
    ? (Math.abs(b - 1) < 1e-3 ? 'x' : Math.abs(b + 1) < 1e-3 ? '-x' : `${tn(b, 2)}x`)
    : (Math.abs(b - 1) < 1e-3
      ? `(x${c > 0 ? ` - ${tn(c, 2)}` : ` + ${tn(-c, 2)}`})`
      : `${tn(b, 2)}(x${c > 0 ? ` - ${tn(c, 2)}` : ` + ${tn(-c, 2)}`})`);
  const dStr = Math.abs(d) < 1e-3 ? '' : fmtSigned(d);
  if (!el) return `y = ${aStr}f(${arg.replace(/^\((.*)\)$/, '$1')})${dStr}`;
  let body = '';
  switch (el.id) {
    case 'quad': body = `${arg}^{2}`; break;
    case 'cubic': body = `${arg}^{3}`; break;
    case 'abs': body = `|${arg.replace(/^\((.*)\)$/, '$1')}|`; break;
    case 'recip': body = `\\frac{1}{${arg.replace(/^\((.*)\)$/, '$1')}}`; break;
    case 'sqrt': body = `\\sqrt{${arg.replace(/^\((.*)\)$/, '$1')}}`; break;
    case 'exp': body = `e^{${arg.replace(/^\((.*)\)$/, '$1')}}`; break;
    case 'ln': body = `\\ln(${arg.replace(/^\((.*)\)$/, '$1')})`; break;
    case 'sin': body = `\\sin(${arg.replace(/^\((.*)\)$/, '$1')})`; break;
    case 'cos': body = `\\cos(${arg.replace(/^\((.*)\)$/, '$1')})`; break;
    case 'tan': body = `\\tan(${arg.replace(/^\((.*)\)$/, '$1')})`; break;
    default: body = arg; break;
  }
  return `y = ${aStr}${body}${dStr}`;
}

function isInjectiveApprox(raw, fn, x0, x1) {
  const key = `${raw}|${x0.toFixed(2)}|${x1.toFixed(2)}`;
  if (injCache.key === key) return injCache.value;

  const N = 160;
  const pts = [];
  let minY = Infinity, maxY = -Infinity;
  for (let i = 0; i <= N; i++) {
    const x = x0 + (i / N) * (x1 - x0);
    const y = fn(x);
    if (Number.isFinite(y)) {
      pts.push({ i, x, y });
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  let ok = true;
  if (pts.length >= 4) {
    const ySpan = Math.max(1e-6, maxY - minY);
    if (ySpan < 1e-4) {
      ok = false; // costante
    } else {
      const sorted = pts.slice().sort((a, b) => a.y - b.y);
      const xSep = (x1 - x0) * 0.045;
      const yTol = ySpan * 0.018;
      const yGap = ySpan * 0.025;
      for (let k = 0; k < sorted.length - 1; k++) {
        const a = sorted[k], b = sorted[k + 1];
        if (Math.abs(b.y - a.y) < yTol && Math.abs(b.x - a.x) > xSep) {
          const iLo = Math.min(a.i, b.i);
          const iHi = Math.max(a.i, b.i);
          const yRef = 0.5 * (a.y + b.y);
          for (const q of pts) {
            if (q.i > iLo && q.i < iHi && Math.abs(q.y - yRef) > yGap) {
              ok = false;
              break;
            }
          }
          if (!ok) break;
        }
      }
    }
  }
  injCache.key = key;
  injCache.value = ok;
  return ok;
}

/* ================= Disegno dei 4 scenari ================= */

function drawGrapher(P, M, st, p) {
  const { cam } = P;
  const { x0, x1, y0, y1 } = cam.bounds();
  const cf = getCompiled('f', p.exprF, true);
  const cg = getCompiled('g', p.exprG, true);
  const ch = getCompiled('h', p.exprH, true);
  const showF = p.onF !== false;
  const showG = p.onG !== false;
  const showH = p.onH !== false;
  const hasF = showF && !cf.empty && cf.ok;
  const hasG = showG && !cg.empty && cg.ok;
  const hasH = showH && !ch.empty && ch.ok;
  const hIntCol = invColorOf(M);

  drawPlaneAxes(P, M, { unit: '', xLabel: 'x', yLabel: 'y' });

  // Curve (ordine dal fondo verso f così f resta più nitida)
  if (hasH) {
    const segsH = sampleCurve(ch.fn, x0, x1, y0, y1, { samples: 280 });
    if (segsH.length) drawSegments(P, segsH, M.force, { width: 2.3, alpha: 0.9 });
  }
  if (hasG) {
    const segsG = sampleCurve(cg.fn, x0, x1, y0, y1, { samples: 280 });
    if (segsG.length) drawSegments(P, segsG, M.fy, { width: 2.4, alpha: 0.92 });
  }
  if (hasF) {
    const segsF = sampleCurve(cf.fn, x0, x1, y0, y1, { samples: 320 });
    if (segsF.length) drawSegments(P, segsF, M.neg, { width: 2.85, alpha: 1 });
  }

  // Zeri di f(x) = 0 e intersezioni f(x) = g(x), f(x) = h(x) (con anti-collisione etichette)
  if (p.showZeros !== false && hasF) {
    const roots = findRoots(cf.fn, x0, x1, { max: 12 });
    const intersG = hasG ? findIntersections(cf.fn, cg.fn, x0, x1, { max: 12 }).filter(pt => pt.y >= y0 - 0.5 && pt.y <= y1 + 0.5) : [];
    const intersH = hasH ? findIntersections(cf.fn, ch.fn, x0, x1, { max: 12 }).filter(pt => pt.y >= y0 - 0.5 && pt.y <= y1 + 0.5) : [];
    const placed = [];
    // Niente etichette per i punti finiti sotto la barra o sotto i cursori.
    const Z = freeStrip(cam, stage.snap), covered = (sx, sy) => sy < Z.top || (sy < Z.clear && (sx < Z.x0 || sx > Z.x1));
    // Prenota uno spazio attorno a tutti i pallini per evitare etichette appoggiate sopra i punti
    for (const rx of roots) { const [sx, sy] = P.S(rx, 0); placed.push([sx - 8, sy - 8, sx + 8, sy + 8]); }
    for (const pt of intersG) { const [sx, sy] = P.S(pt.x, pt.y); placed.push([sx - 9, sy - 9, sx + 9, sy + 9]); }
    for (const pt of intersH) { const [sx, sy] = P.S(pt.x, pt.y); placed.push([sx - 9, sy - 9, sx + 9, sy + 9]); }

    const placeLabel = (sx, sy, label, size, preferredDy, preferredDx = 0) => {
      const w = texWidth(P, label, size) + 12;
      const h = size + 8;
      const candidates = [
        [preferredDx, preferredDy],
        [preferredDx, -preferredDy],
        [-w * 0.55 - 8, preferredDy * 0.6],
        [w * 0.55 + 8, preferredDy * 0.6],
        [0, preferredDy + (preferredDy < 0 ? -22 : 22)],
        [0, -preferredDy + (preferredDy < 0 ? 22 : -22)],
      ];
      const padT = cam.padFn?.().top ?? 72;
      const padB = cam.padFn?.().bottom ?? 32;
      const padR = cam.padFn?.().right ?? 24;
      const padL = cam.padFn?.().left ?? 24;
      let best = [sx + preferredDx, sy + preferredDy];
      for (const [ox, oy] of candidates) {
        const cx = sx + ox;
        const cy = sy + oy;
        const box = [cx - w * 0.5, cy - h * 0.5, cx + w * 0.5, cy + h * 0.5];
        if (box[0] < padL + 4 || box[2] > cam.w - padR - 4 || box[1] < padT + 4 || box[3] > cam.h - padB - 4) continue;
        const hit = placed.some(b => !(box[2] < b[0] || box[0] > b[2] || box[3] < b[1] || box[1] > b[3]));
        if (!hit) { best = [cx, cy]; placed.push(box); return best; }
      }
      placed.push([best[0] - w * 0.5, best[1] - h * 0.5, best[0] + w * 0.5, best[1] + h * 0.5]);
      return best;
    };

    for (const rx of roots) {
      drawDot(P, M, rx, 0, M.field, 5.0);
      if (roots.length <= 5) {
        const [sx, sy] = P.S(rx, 0);
        if (covered(sx, sy)) continue;
        const lbl = tn(rx, 2);
        const [lx, ly] = placeLabel(sx, sy, lbl, 11.5, 19);
        tex(P, lx, ly, lbl, { size: 11.5, color: M.field, halo: M.bg });
      }
    }
    for (const pt of intersG) {
      drawDot(P, M, pt.x, pt.y, M.pos, 5.8, { ring: true });
      if (intersG.length <= 4) {
        const [sx, sy] = P.S(pt.x, pt.y);
        if (covered(sx, sy)) continue;
        const lbl = coordLabel(pt.x, pt.y, 2);
        const [lx, ly] = placeLabel(sx, sy, lbl, 11.5, -20);
        tex(P, lx, ly, lbl, { size: 11.5, color: M.pos, halo: M.bg });
      }
    }
    for (const pt of intersH) {
      drawDot(P, M, pt.x, pt.y, hIntCol, 5.4, { ring: true });
      if (intersH.length <= 4) {
        const [sx, sy] = P.S(pt.x, pt.y);
        if (covered(sx, sy)) continue;
        const lbl = coordLabel(pt.x, pt.y, 2);
        const [lx, ly] = placeLabel(sx, sy, lbl, 11.2, 22);
        tex(P, lx, ly, lbl, { size: 11.2, color: hIntCol, halo: M.bg });
      }
    }
  }

  // Punto tracciabile (x0, f(x0))
  const tx = activeX0(st, p);
  const ty = hasF ? cf.fn(tx) : NaN;
  HIT.x0 = null;
  if (hasF && Number.isFinite(ty) && ty >= y0 - 2 && ty <= y1 + 2) {
    if (p.showProj !== false) {
      drawDashedSeg(P, tx, 0, tx, ty, M.neg, 0.55);
      drawDashedSeg(P, 0, ty, tx, ty, M.neg, 0.45);
      drawDot(P, M, tx, 0, M.neg, 3.2);
    }
    const active = hoverKind === 'x0' || dragKind === 'x0';
    drawDot(P, M, tx, ty, M.neg, 6.6, { active, ring: true });
    const [sx, sy] = P.S(tx, ty);
    HIT.x0 = { x: sx, y: sy };
    const offY = sy < (cam.padFn?.().top ?? 76) + 34 ? 22 : -22;
    tex(P, sx + 10, sy + offY, `P${coordLabel(tx, ty, 2)}`, { size: 13, color: M.neg, align: 'left', halo: M.bg });
  }

  // Legenda compatta in alto a sinistra
  const pad = cam.padFn?.() ?? { top: 76, left: 24 };
  const lx = pad.left + 14;
  let ly = pad.top + 16;
  const legendRow = (name, raw, compiled, shown, color) => {
    if (!shown) return;
    if (compiled.empty) return;
    if (compiled.ok) {
      tex(P, lx, ly, `${name}(x) = ${exprToTex(raw)}`, { size: 13.8, color, align: 'left', halo: M.bg });
    } else {
      tex(P, lx, ly, `\\text{${name}(x): sintassi non valida}`, { size: 12.2, color: M.pos, align: 'left', halo: M.bg });
    }
    ly += 21;
  };
  // Con i pannelli sullo schermo le espressioni si leggono già nei campi e nelle formule chiave.
  if (stage.snap) {
    legendRow('f', p.exprF, cf, showF, M.neg);
    legendRow('g', p.exprG, cg, showG, M.fy);
    legendRow('h', p.exprH, ch, showH, M.force);
  }
}

function drawElem(P, M, st, p) {
  const { cam } = P;
  const { x0, x1, y0, y1 } = cam.bounds();
  const baseRaw = effectiveElemExpr(p);
  const elMatch = matchElementary(baseRaw);
  const compiled = getCompiled('elem', baseRaw, true);
  const ok = !compiled.empty && compiled.ok;
  const baseFn = elMatch ? elMatch.fn : (ok ? compiled.fn : null);
  const c = p.c ?? 0, d = p.d ?? 0;

  drawPlaneAxes(P, M, { unit: '', xLabel: 'x', yLabel: 'y' });

  if (baseFn) {
    const fTrans = transformFn(baseFn, p);
    // Curva base tratteggiata di riferimento
    const segsBase = sampleCurve(baseFn, x0, x1, y0, y1, { samples: 240 });
    drawSegments(P, segsBase, M.muted, { width: 1.9, alpha: 0.65, dash: [7, 6], glow: false });

    // Curva trasformata luminosa
    const segsT = sampleCurve(fTrans, x0, x1, y0, y1, { samples: 300 });
    drawSegments(P, segsT, M.neg, { width: 2.85, alpha: 1 });
  }

  // Frecce di traslazione (0,0) -> (c,0) -> (c,d)
  const [ox, oy] = P.S(0, 0);
  const [cx, cy] = P.S(c, 0);
  const [dx, dy] = P.S(c, d);
  if (Math.hypot(cx - ox, cy - oy) > 10) {
    arrowS(P.ctx, ox, oy, cx, cy, M.force, { width: 2.2, tip: 10, halo: M.bg, glow: false });
    tex(P, (ox + cx) / 2, oy + (d >= 0 ? 18 : -16), `c = ${tn(c, 2)}`, { size: 12.5, color: M.force, halo: M.bg });
  }
  if (Math.hypot(dx - cx, dy - cy) > 10) {
    arrowS(P.ctx, cx, cy, dx, dy, M.fy, { width: 2.2, tip: 10, halo: M.bg, glow: false });
    tex(P, dx + (c >= 0 ? 10 : -10), (cy + dy) / 2, `d = ${tn(d, 2)}`, { size: 12.5, color: M.fy, align: c >= 0 ? 'left' : 'right', halo: M.bg });
  }

  // Punto chiave (c, d) trascinabile
  const active = hoverKind === 'cd' || dragKind === 'cd';
  drawDot(P, M, c, d, M.force, 6.8, { active, ring: true });
  HIT.cd = { x: dx, y: dy };
  const labelOff = d >= 0 ? -20 : 20;
  tex(P, dx, dy + labelOff, `(${tn(c, 2)};\\,${tn(d, 2)})`, { size: 12.5, color: M.force, halo: M.bg });

  // Badge formula trasformata in alto a sinistra
  const pad = cam.padFn?.() ?? { top: 76, left: 24 };
  if (!stage.snap) return;
  if (ok || elMatch) {
    tex(P, pad.left + 14, pad.top + 16, transformTex(elMatch, p), { size: 15, color: M.neg, align: 'left', halo: M.bg });
    const baseTex = elMatch ? elMatch.shortTex : exprToTex(baseRaw);
    tex(P, pad.left + 14, pad.top + 38, `\\text{base: } f(x) = ${baseTex}`, { size: 12.5, color: M.muted, align: 'left', halo: M.bg });
  } else {
    tex(P, pad.left + 14, pad.top + 16, '\\text{Inserisci una f(x) valida}', { size: 13.5, color: M.pos, align: 'left', halo: M.bg });
  }
}

function drawInverse(P, M, st, p) {
  const { ctx, cam } = P;
  const { x0, x1, y0, y1 } = cam.bounds();
  const raw = effectiveInvExpr(p);
  const elMatch = matchElementary(raw);
  const compiled = getCompiled('inv', raw, true);
  const ok = !compiled.empty && compiled.ok;
  const fn = elMatch ? elMatch.fn : (ok ? compiled.fn : null);
  const invCol = invColorOf(M);
  const yLine = clamp(p.y0 ?? 1.5, y0 + 0.15, y1 - 0.15);

  drawPlaneAxes(P, M, { unit: '', xLabel: 'x', yLabel: 'y' });
  drawBisector(P, M, { x0, x1, y0, y1 });

  const pad = cam.padFn?.() ?? { top: 76, left: 24, right: 24 };
  const [lx0, lyPx] = P.S(x0, yLine);
  const [lx1] = P.S(x1, yLine);

  if (!fn) {
    HIT.x0 = null;
    HIT.y0 = null;
    tex(P, pad.left + 14, pad.top + 16, compiled.empty ? '\\text{Scrivi o scegli } f(x)' : '\\text{f(x): sintassi non valida}', {
      size: 13.5, color: M.pos, align: 'left', halo: M.bg,
    });
    return;
  }

  // Curva f(x)
  const segsF = sampleCurve(fn, x0, x1, y0, y1, { samples: 280 });
  drawSegments(P, segsF, M.neg, { width: 2.75, alpha: 1 });

  // Controllo iniettività (analitico se nota, numerico sul piano se libera)
  const pre = findPreimages(fn, yLine, x0, x1, { max: 12 });
  const globallyInj = elMatch ? elMatch.injective : isInjectiveApprox(raw, fn, x0, x1);

  // Funzione inversa f⁻¹: riflessione esatta rispetto a y = x per qualsiasi f(x)!
  if (p.showInv !== false) {
    const rMin = Math.min(x0, y0) - 2;
    const rMax = Math.max(x1, y1) + 2;
    const refSegs = sampleCurve(fn, rMin, rMax, x0, x1, { samples: 280 });
    if (elMatch && !elMatch.injective) {
      drawReflectedSegments(P, refSegs, invCol, { width: 1.55, alpha: 0.36, dash: [5, 5], glow: false });
      const segsInv = sampleCurve(elMatch.invFn, x0, x1, y0, y1, { samples: 260 });
      drawSegments(P, segsInv, invCol, { width: 2.6, alpha: 0.96 });
    } else if (elMatch) {
      const segsInv = sampleCurve(elMatch.invFn, x0, x1, y0, y1, { samples: 260 });
      drawSegments(P, segsInv, invCol, { width: 2.6, alpha: 0.96 });
    } else if (globallyInj) {
      drawReflectedSegments(P, refSegs, invCol, { width: 2.6, alpha: 0.96 });
    } else {
      drawReflectedSegments(P, refSegs, invCol, { width: 2.0, alpha: 0.62, dash: [6, 5], glow: false });
    }
  }

  // Test della retta orizzontale y = y₀ trascinabile
  const multi = pre.length >= 2;
  const lineCol = multi ? M.pos : pre.length === 1 ? M.fy : M.muted;

  ctx.save();
  ctx.strokeStyle = lineCol;
  ctx.globalAlpha = hoverKind === 'y0' || dragKind === 'y0' ? 0.95 : 0.78;
  ctx.lineWidth = hoverKind === 'y0' || dragKind === 'y0' ? 2.6 : 1.9;
  ctx.setLineDash([8, 6]);
  ctx.beginPath();
  ctx.moveTo(lx0, lyPx);
  ctx.lineTo(lx1, lyPx);
  ctx.stroke();
  ctx.restore();

  // Pillola maniglia della retta orizzontale (bersaglio ≥ 44 px)
  // In alto la maniglia si sposta a destra dei cursori, senza salti.
  const Z = freeStrip(cam, stage.snap), u = clamp((Z.clear + 60 - lyPx) / 40, 0, 1);
  const pillX = pad.left + 64 + (Z.x0 + 52 - pad.left - 64) * u * u * (3 - 2 * u);
  drawBadge(ctx, M, pillX, lyPx, 92, 26, lineCol, 0.95);
  tex(P, pillX, lyPx + 0.5, `y = ${tn(yLine, 2)}`, { size: 12.2, color: lineCol, halo: null });
  HIT.y0 = { x: pillX, y: lyPx, x0: lx0, x1: lx1 };

  // Controimmagini evidenziate
  for (let i = 0; i < pre.length; i++) {
    const xk = pre[i];
    drawDashedSeg(P, xk, 0, xk, yLine, lineCol, 0.65, [4, 4], 1.4);
    drawDot(P, M, xk, yLine, lineCol, 5.8, { ring: multi });
    drawDot(P, M, xk, 0, lineCol, 3.6);
    if (pre.length <= 4) {
      const [sx, sy] = P.S(xk, 0);
      const lab = pre.length > 1 ? `x_${i + 1}` : 'x_1';
      tex(P, sx, sy + 21, `${lab}=${tn(xk, 2)}`, { size: 11.2, color: lineCol, halo: M.bg });
    }
  }

  // Punto speculare (x0, f(x0)) <-> (f(x0), x0)
  const tx = activeX0(st, p);
  const ty = fn(tx);
  HIT.x0 = null;
  if (p.showInv !== false && Number.isFinite(ty) && ty >= y0 - 1 && ty <= y1 + 1 && tx >= x0 - 1 && tx <= x1 + 1) {
    drawDashedSeg(P, tx, ty, ty, tx, M.force, 0.72, [4, 4], 1.5);
    const mx = 0.5 * (tx + ty);
    drawDot(P, M, mx, mx, M.force, 3.0);
    const active = hoverKind === 'x0' || dragKind === 'x0';
    drawDot(P, M, tx, ty, M.neg, 6.2, { active, ring: true });
    drawDot(P, M, ty, tx, invCol, 5.8);
    const [sx, sy] = P.S(tx, ty);
    HIT.x0 = { x: sx, y: sy };
    tex(P, sx + 10, sy - 20, coordLabel(tx, ty, 2), { size: 11.5, color: M.neg, align: 'left', halo: M.bg });
    const [isx, isy] = P.S(ty, tx);
    if (Math.hypot(isx - sx, isy - sy) > 36) {
      tex(P, isx + 10, isy + 14, coordLabel(ty, tx, 2), { size: 11.5, color: invCol, align: 'left', halo: M.bg });
    }
  }

  // Legenda curve in alto a sinistra (solo nelle istantanee, senza pannelli)
  if (!stage.snap) return;
  const fTex = elMatch ? elMatch.shortTex : exprToTex(raw);
  tex(P, pad.left + 14, pad.top + 16, `f(x) = ${fTex}`, { size: 14, color: M.neg, align: 'left', halo: M.bg });
  if (p.showInv !== false) {
    if (elMatch) {
      const invNote = INV_NOTE_CLEAN[elMatch.id] ?? '';
      tex(P, pad.left + 14, pad.top + 38, `f^{-1}(x) = ${elMatch.invTex}\\;\\;(${invNote})`, {
        size: 12.5, color: invCol, align: 'left', halo: M.bg,
      });
    } else {
      const label = globallyInj
        ? '\\text{riflesso di } f \\text{ su } y = x'
        : '\\text{riflesso su } y = x \\text{ (non iniettiva)}';
      tex(P, pad.left + 14, pad.top + 38, label, { size: 12.5, color: invCol, align: 'left', halo: M.bg });
    }
  }
}

function drawCompose(P, M, st, p) {
  const { ctx, cam } = P;
  const { x0, x1, y0, y1 } = cam.bounds();
  const cf = getCompiled('f', p.exprF, true);
  const cg = getCompiled('g', p.exprG, true);
  const hasF = !cf.empty && cf.ok;
  const hasG = !cg.empty && cg.ok;
  const hFn = x => {
    if (!hasF || !hasG) return NaN;
    const u = cf.fn(x);
    return Number.isFinite(u) ? cg.fn(u) : NaN;
  };

  drawPlaneAxes(P, M, { unit: '', xLabel: 'x', yLabel: 'y' });
  drawBisector(P, M, { x0, x1, y0, y1 });

  // Curve f (blu), g (verde), h = g(f(x)) (oro luminoso)
  if (hasF) drawSegments(P, sampleCurve(cf.fn, x0, x1, y0, y1, { samples: 260 }), M.neg, { width: 2.3, alpha: 0.88 });
  if (hasG) drawSegments(P, sampleCurve(cg.fn, x0, x1, y0, y1, { samples: 260 }), M.fy, { width: 2.3, alpha: 0.88 });
  if (p.showComp !== false && hasF && hasG) {
    drawSegments(P, sampleCurve(hFn, x0, x1, y0, y1, { samples: 320 }), M.force, { width: 3.0, alpha: 1 });
  }

  // Percorso visivo in 3 frecce: x₀ -> (x₀, y₁) -> (y₁, y₁) -> (y₁, y₂)
  const tx = activeX0(st, p);
  const y1v = hasF ? cf.fn(tx) : NaN;
  const y2v = Number.isFinite(y1v) && hasG ? cg.fn(y1v) : NaN;

  const [px0, py0] = P.S(tx, 0);
  HIT.x0 = { x: px0, y: py0 };

  if (Number.isFinite(y1v)) {
    const [p1x, p1y] = P.S(tx, y1v);
    const [p2x, p2y] = P.S(y1v, y1v);

    arrowS(ctx, px0, py0, p1x, p1y, M.neg, { width: 2.4, tip: 10, halo: M.bg, glow: false });
    drawDot(P, M, tx, y1v, M.neg, 5.2);

    if (Math.hypot(p2x - p1x, p2y - p1y) > 8) {
      arrowS(ctx, p1x, p1y, p2x, p2y, M.muted, { width: 2.0, tip: 9, dash: [6, 4], halo: M.bg, glow: false });
    }
    drawDot(P, M, y1v, y1v, M.text, 4.4);

    if (Number.isFinite(y2v)) {
      const [p3x, p3y] = P.S(y1v, y2v);
      const [phx, phy] = P.S(tx, y2v);

      arrowS(ctx, p2x, p2y, p3x, p3y, M.fy, { width: 2.4, tip: 10, halo: M.bg, glow: false });
      drawDot(P, M, y1v, y2v, M.fy, 5.2);

      if (p.showComp !== false) {
        drawDashedSeg(P, y1v, y2v, tx, y2v, M.force, 0.72, [5, 4], 1.5);
        drawDot(P, M, tx, y2v, M.force, 6.6, { ring: true });
        tex(P, phx - 10, phy + (y2v < 0 ? 18 : -16), `g(f(x_0))=${tn(y2v, 2)}`, { size: 11.8, color: M.force, align: 'right', halo: M.bg });
      }
    }

    tex(P, p1x + 8, (py0 + p1y) / 2, `y_1=${tn(y1v, 2)}`, { size: 11.2, color: M.neg, align: 'left', halo: M.bg });
  }

  // Maniglia x₀ sull'asse x
  const active = hoverKind === 'x0' || dragKind === 'x0';
  drawDot(P, M, tx, 0, M.force, 7.0, { active, ring: true });
  // Dalla parte opposta di y₁: vicino allo zero le tre misure non si accavallano.
  tex(P, px0, py0 + (y1v < 0 ? -20 : 20), `x_0=${tn(tx, 2)}`, { size: 12.2, color: M.force, halo: M.bg });

  // Legenda compatta in alto a sinistra
  const pad = cam.padFn?.() ?? { top: 76, left: 24 };
  if (!stage.snap) return;
  const lx = pad.left + 14;
  tex(P, lx, pad.top + 16, `f(x) = ${hasF ? exprToTex(p.exprF) : '?'}`, { size: 13.5, color: M.neg, align: 'left', halo: M.bg });
  tex(P, lx, pad.top + 37, `g(x) = ${hasG ? exprToTex(p.exprG) : '?'}`, { size: 13.5, color: M.fy, align: 'left', halo: M.bg });
  if (p.showComp !== false) {
    tex(P, lx, pad.top + 58, 'h(x) = g(f(x))', { size: 13.5, color: M.force, align: 'left', halo: M.bg });
  }
}

/* ================= Hit testing ================= */

function hitTest(sx, sy, p) {
  if (!p) return null;
  if (p.scene === 'inverse' && HIT.y0) {
    const h = HIT.y0;
    const onPill = Math.abs(sx - h.x) <= 56 && Math.abs(sy - h.y) <= 24;
    const onLine = sx >= h.x0 - 8 && sx <= h.x1 + 8 && Math.abs(sy - h.y) <= 20;
    if (onPill || onLine) return 'y0';
  }
  if (p.scene === 'elem' && HIT.cd) {
    if (Math.hypot(sx - HIT.cd.x, sy - HIT.cd.y) <= 28) return 'cd';
  }
  if ((p.scene === 'grapher' || p.scene === 'inverse' || p.scene === 'compose') && HIT.x0) {
    if (Math.hypot(sx - HIT.x0.x, sy - HIT.x0.y) <= 28) return 'x0';
  }
  return null;
}

/* ================= Pannello custom (input espressioni offline) ================= */

function buildExprField(container, { label, cls, placeholder, get, set, getOn, setOn, onErr, onFocus }) {
  const box = document.createElement('div');
  box.className = 'fn-expr-box';
  const row = document.createElement('div');
  row.className = 'fn-expr-row';

  const hasToggle = typeof getOn === 'function' && typeof setOn === 'function';
  const tagBtn = document.createElement(hasToggle ? 'button' : 'div');
  if (hasToggle) {
    tagBtn.type = 'button';
    tagBtn.title = `Mostra o nascondi ${label}`;
  }
  tagBtn.className = `fn-tag-btn ${cls || ''}${hasToggle ? '' : ' static'}`;
  const dot = document.createElement('span');
  dot.className = 'fn-dot';
  const lbl = document.createElement('span');
  lbl.textContent = label;
  tagBtn.append(dot, lbl);

  const wrap = document.createElement('div');
  wrap.className = `fn-inp-wrap ${cls || ''}`;
  const inp = document.createElement('input');
  inp.type = 'text';
  inp.className = 'fn-inp';
  inp.placeholder = placeholder;
  inp.spellcheck = false;
  inp.autocomplete = 'off';
  inp.autocapitalize = 'off';
  inp.value = get() ?? '';

  const clr = document.createElement('button');
  clr.type = 'button';
  clr.className = 'fn-clr';
  clr.title = 'Svuota';
  clr.setAttribute('aria-label', `Svuota ${label}`);
  clr.textContent = '×';

  const err = document.createElement('div');
  err.className = 'fn-err';
  err.hidden = true;

  const validate = val => {
    const res = onErr(val);
    const bad = !!res;
    wrap.classList.toggle('is-err', bad);
    err.hidden = !bad;
    err.textContent = res || '';
  };

  const syncOn = () => {
    if (!hasToggle) return;
    const on = getOn() !== false;
    box.classList.toggle('is-off', !on);
    tagBtn.classList.toggle('is-off', !on);
    tagBtn.setAttribute('aria-pressed', String(on));
  };

  if (hasToggle) {
    tagBtn.onclick = () => {
      setOn(!(getOn() !== false));
      syncOn();
    };
  }

  inp.addEventListener('focus', () => onFocus?.(inp));
  inp.addEventListener('input', () => {
    set(inp.value);
    if (hasToggle && inp.value.trim() && getOn() === false) {
      setOn(true);
      syncOn();
    }
    validate(inp.value);
  });
  inp.addEventListener('keydown', e => {
    if (e.key === 'Enter') inp.blur();
    e.stopPropagation();
  });
  clr.onclick = () => {
    inp.value = '';
    set('');
    validate('');
    inp.focus();
  };

  wrap.append(inp, clr);
  row.append(tagBtn, wrap);
  box.append(row, err);
  container.appendChild(box);
  validate(inp.value);
  syncOn();

  return {
    el: box,
    inp,
    sync() {
      const v = get() ?? '';
      if (document.activeElement !== inp && inp.value !== v) {
        inp.value = v;
      }
      validate(v);
      syncOn();
    },
  };
}

function insertAtCursor(inp, snippet) {
  if (!inp) return;
  const start = inp.selectionStart ?? inp.value.length;
  const end = inp.selectionEnd ?? inp.value.length;
  const text = inp.value;
  inp.value = text.slice(0, start) + snippet + text.slice(end);
  const pos = start + snippet.length;
  try { inp.setSelectionRange(pos, pos); } catch {}
  inp.dispatchEvent(new Event('input', { bubbles: true }));
  inp.focus();
}

function buildExampleGrid(parent, title, items, onPick) {
  const wrap = document.createElement('div');
  const lbl = document.createElement('div');
  lbl.className = 'fn-sub-lbl';
  lbl.textContent = title;
  const grid = document.createElement('div');
  grid.className = 'fn-ex-grid';
  for (const item of items) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'fn-ex-chip';
    b.textContent = item.label;
    b.onpointerdown = e => e.preventDefault();
    b.onclick = () => onPick(item);
    grid.appendChild(b);
  }
  wrap.append(lbl, grid);
  parent.appendChild(wrap);
  return wrap;
}

/* ================= Esperimento esportato ================= */

export default {
  id: 'functions',
  title: 'Funzioni e grafici',
  subtitle: 'Graficatore libero, trasformazioni, inversa e composizione',
  timeUnit: '',
  keepPanels: ['formulas', 'graphs'],

  params: [
    { key: 'scene', type: 'select', label: 'Scenario', value: 'grapher', refit: true, options: [
      { value: 'grapher', label: 'Graficatore libero' },
      { value: 'elem', label: 'Elementari e trasformazioni' },
      { value: 'inverse', label: 'Iniettività e inversa' },
      { value: 'compose', label: 'Composizione g(f(x))' },
    ] },
    { key: 'exprF', hidden: true, value: 'x^2 - 2', live: true },
    { key: 'exprG', hidden: true, value: 'x', live: true },
    { key: 'exprH', hidden: true, value: '', live: true },
    { key: 'onF', hidden: true, value: true, live: true },
    { key: 'onG', hidden: true, value: true, live: true },
    { key: 'onH', hidden: true, value: true, live: true },
    { key: 'invExpr', hidden: true, value: 'x^3', live: true },
    { key: 'elemExpr', hidden: true, value: 'x^2', live: true },
    { key: 'elemType', type: 'select', label: 'Funzione elementare', value: 'quad', refit: true, tune: true,
      showIf: p => p.scene === 'elem',
      options: ELEMENTARY_LIST.map(e => ({ value: e.id, label: e.label })),
    },
    { key: 'a', label: 'Scala verticale a', short: 'a', unit: '', min: -3, max: 3, step: 0.1, value: 1, tune: true, showIf: p => p.scene === 'elem' },
    { key: 'b', label: 'Scala orizzontale b', short: 'b', unit: '', min: -3, max: 3, step: 0.1, value: 1, tune: true, showIf: p => p.scene === 'elem' },
    { key: 'c', label: 'Traslazione x (c)', short: 'c', unit: '', min: -4, max: 4, step: 0.1, value: 0, tune: true, showIf: p => p.scene === 'elem' },
    { key: 'd', label: 'Traslazione y (d)', short: 'd', unit: '', min: -4, max: 4, step: 0.1, value: 0, tune: true, showIf: p => p.scene === 'elem' },
    { key: 'x0', label: 'Punto x₀', short: 'x₀', unit: '', min: -5, max: 5, step: 0.05, value: 1.0, tune: true, showIf: p => p.scene !== 'elem' },
    { key: 'y0', label: 'Retta orizzontale y₀', short: 'y₀', unit: '', min: -4, max: 4, step: 0.05, value: 1.5, tune: true, showIf: p => p.scene === 'inverse' },
    { key: 'showZeros', type: 'toggle', label: 'Zeri e intersezioni', short: 'Zeri e inters.', icon: 'dots', value: true, live: true, showIf: p => p.scene === 'grapher' },
    { key: 'showProj', type: 'toggle', label: 'Proiezioni sugli assi', short: 'Proiezioni', icon: 'axesProj', value: true, live: true, showIf: p => p.scene === 'grapher' },
    { key: 'showInv', type: 'toggle', label: 'Funzione inversa f⁻¹', short: 'Inversa f⁻¹', icon: 'symHoles', value: true, live: true, showIf: p => p.scene === 'inverse' },
    { key: 'showComp', type: 'toggle', label: 'Curva composta g∘f', short: 'Curva g∘f', icon: 'trace', value: true, live: true, showIf: p => p.scene === 'compose' },
  ],

  toggles() {
    const p = () => curParams ?? {};
    const mk = (key, label, short, icon, showIf) => ({
      key,
      label,
      short,
      icon,
      showIf,
      get: () => p()[key] !== false,
      set: v => { if (curParams) curParams[key] = v; },
    });
    return [
      mk('showZeros', 'Zeri e intersezioni', 'Zeri e inters.', 'dots', q => q.scene === 'grapher'),
      mk('showProj', 'Proiezioni sugli assi', 'Proiezioni', 'axesProj', q => q.scene === 'grapher'),
      mk('showInv', 'Funzione inversa f⁻¹', 'Inversa f⁻¹', 'symHoles', q => q.scene === 'inverse'),
      mk('showComp', 'Curva composta g∘f', 'Curva g∘f', 'trace', q => q.scene === 'compose'),
    ];
  },

  presets: [
    { label: 'Grafici: parabola e retta (intersezioni)', values: { scene: 'grapher', exprF: 'x^2 - 2', exprG: 'x', exprH: '', onF: true, onG: true, onH: true, x0: 1.0, showZeros: true, showProj: true } },
    { label: 'Grafici: una parabola e due rette', values: { scene: 'grapher', exprF: 'x^2 - 2', exprG: 'x', exprH: '2 - x', onF: true, onG: true, onH: true, x0: 1.0, showZeros: true, showProj: true } },
    { label: 'Grafici: cubica e retta (3 intersezioni)', values: { scene: 'grapher', exprF: 'x^3 - 3x', exprG: 'x', exprH: '', onF: true, onG: true, onH: true, x0: 1.4, showZeros: true, showProj: true } },
    { label: 'Trasformazioni: −2|x − 1| + 3', values: { scene: 'elem', elemType: 'abs', elemExpr: '|x|', a: -2, b: 1, c: 1, d: 3 } },
    { label: 'Inversa: x³ ↔ radice cubica', values: { scene: 'inverse', elemType: 'cubic', invExpr: 'x^3', y0: 1.5, x0: 1.3, showInv: true } },
    { label: 'Non iniettiva: x² (test retta orizzontale)', values: { scene: 'inverse', elemType: 'quad', invExpr: 'x^2', y0: 1.8, x0: 1.2, showInv: true } },
    { label: 'Inversa libera: 2x − 1', values: { scene: 'inverse', elemType: 'linear', invExpr: '2x - 1', y0: 1.0, x0: 1.2, showInv: true } },
    { label: 'Composizione: √(x² − 1) e il suo dominio', values: { scene: 'compose', exprF: 'x^2 - 1', exprG: 'sqrt(x)', x0: 1.5, showComp: true } },
  ],

  buildPanel(body, api) {
    ensurePanelStyle();
    const getP = () => curParams ?? {
      scene: 'grapher', exprF: 'x^2 - 2', exprG: 'x', exprH: '',
      onF: true, onG: true, onH: true,
      elemType: 'quad', elemExpr: 'x^2', invExpr: 'exp(x)',
      a: 1, b: 1, c: 0, d: 0, x0: 1, y0: 1.5,
    };
    const setField = (k, v, refit = false) => {
      const p = getP();
      p[k] = v;
      if (curState) curState.xAnim = null;
      if (refit) api.fit();
      api.refresh();
      syncVis();
    };
    const setMulti = (patch, refit = false) => {
      const p = getP();
      Object.assign(p, patch);
      if (curState) curState.xAnim = null;
      if (refit) api.fit();
      api.refresh();
      syncVis();
    };

    const defs = Object.fromEntries(this.params.map(d => [d.key, d]));

    let activeInp = null;
    const onFocusInp = inp => { activeInp = inp; };
    const optErr = v => {
      if (!String(v ?? '').trim()) return '';
      const c = compileExpr(v);
      return c.ok ? '' : c.error;
    };

    // Campi liberi: grapher & compose (f, g, h — h solo in grapher)
    const multiBox = document.createElement('div');
    const fField = buildExprField(multiBox, {
      label: 'f(x)',
      cls: 'is-f',
      placeholder: 'es. x^2 - 2',
      get: () => getP().exprF,
      set: v => setField('exprF', v),
      getOn: () => getP().onF,
      setOn: v => setField('onF', v),
      onErr: optErr,
      onFocus: onFocusInp,
    });
    const gField = buildExprField(multiBox, {
      label: 'g(x)',
      cls: 'is-g',
      placeholder: 'es. x',
      get: () => getP().exprG,
      set: v => setField('exprG', v),
      getOn: () => getP().onG,
      setOn: v => setField('onG', v),
      onErr: optErr,
      onFocus: onFocusInp,
    });
    const hField = buildExprField(multiBox, {
      label: 'h(x)',
      cls: 'is-h',
      placeholder: 'es. sin(x)',
      get: () => getP().exprH,
      set: v => setField('exprH', v),
      getOn: () => getP().onH,
      setOn: v => setField('onH', v),
      onErr: optErr,
      onFocus: onFocusInp,
    });
    body.appendChild(multiBox);

    // Campo libero per inverse
    const invBox = document.createElement('div');
    const invField = buildExprField(invBox, {
      label: 'f(x)=',
      cls: 'is-f',
      placeholder: 'es. x^2, e^x, 2x - 1',
      get: () => effectiveInvExpr(getP()),
      set: v => {
        const m = matchElementary(v);
        setMulti(m ? { invExpr: v, elemType: m.id } : { invExpr: v }, false);
      },
      onErr: optErr,
      onFocus: onFocusInp,
    });
    body.appendChild(invBox);

    // Campo libero + selettore elementare per elem
    const elemBox = document.createElement('div');
    const elemEl = api.control(defs.elemType, () => getP().elemType, v => {
      const e = ELEMENTARY[v] ?? ELEMENTARY.quad;
      setMulti({ elemType: v, elemExpr: e.expr }, true);
    });
    const elemField = buildExprField(elemBox, {
      label: 'f(x)=',
      cls: 'is-f',
      placeholder: 'o scrivi una f(x) libera',
      get: () => effectiveElemExpr(getP()),
      set: v => {
        const m = matchElementary(v);
        setMulti(m ? { elemExpr: v, elemType: m.id } : { elemExpr: v }, false);
      },
      onErr: optErr,
      onFocus: onFocusInp,
    });
    elemBox.append(elemField.el, elemEl);
    body.appendChild(elemBox);

    // Chip rapidi di esempio (specifici per scenario)
    const exGrapher = buildExampleGrid(body, 'Esempi rapidi per f(x)',
      GRAPHER_EXAMPLES.map(([expr, label]) => ({ expr, label })),
      it => setMulti({ exprF: it.expr, onF: true }));

    const exInverse = buildExampleGrid(body, 'Funzioni da invertire',
      INVERSE_EXAMPLES.map(([expr, label]) => ({ expr, label })),
      it => {
        const m = matchElementary(it.expr);
        setMulti(m ? { invExpr: it.expr, elemType: m.id } : { invExpr: it.expr }, true);
      });

    const exCompose = buildExampleGrid(body, 'Coppie rapide g(f(x))',
      COMPOSE_EXAMPLES.map(([f, g, label]) => ({ f, g, label })),
      it => setMulti({ exprF: it.f, exprG: it.g }, true));

    // Tastierino matematico compatto per iPad (inserisce nel campo con focus)
    const kpWrap = document.createElement('div');
    const kpLbl = document.createElement('div');
    kpLbl.className = 'fn-sub-lbl';
    kpLbl.textContent = 'Tastierino matematico';
    const keypad = document.createElement('div');
    keypad.className = 'fn-keypad';
    const defaultInpForScene = sc => {
      if (sc === 'inverse') return invField.inp;
      if (sc === 'elem') return elemField.inp;
      return fField.inp;
    };
    const isVisibleInp = inp => inp && !inp.closest('[hidden]');
    for (const [snip, lab] of QUICK_CHIPS) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'fn-chip';
      b.textContent = lab;
      b.onpointerdown = e => e.preventDefault();
      b.onclick = () => {
        const sc = getP().scene;
        const target = isVisibleInp(activeInp) ? activeInp : defaultInpForScene(sc);
        insertAtCursor(target, snip);
      };
      keypad.appendChild(b);
    }
    const hint = document.createElement('p');
    hint.className = 'fn-hint';
    hint.textContent = 'Moltiplicazione implicita (2x, 3sin(x)). Nessuna eval: calcolo 100% offline.';
    kpWrap.append(kpLbl, keypad, hint);
    body.appendChild(kpWrap);

    const sep = document.createElement('div');
    sep.className = 'fn-sec-sep';
    body.appendChild(sep);

    // Slider a, b, c, d (elem)
    const abcdBox = document.createElement('div');
    for (const k of ['a', 'b', 'c', 'd']) {
      abcdBox.appendChild(api.control(defs[k], () => getP()[k], v => setField(k, v)));
    }
    body.appendChild(abcdBox);

    // Slider x0 e y0
    const x0El = api.control(defs.x0, () => getP().x0, v => setField('x0', v));
    const y0El = api.control(defs.y0, () => getP().y0, v => setField('y0', v));
    body.append(x0El, y0El);

    // Pulsante ripristino discreto in fondo
    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.className = 'btn reset-params fn-reset-row';
    resetBtn.textContent = 'Ripristina valori dello scenario';
    resetBtn.onclick = () => {
      const sc = getP().scene;
      if (sc === 'grapher') {
        setMulti({ exprF: 'x^2 - 2', exprG: 'x', exprH: '', onF: true, onG: true, onH: true, x0: 1.0, showZeros: true, showProj: true }, true);
      } else if (sc === 'elem') {
        setMulti({ elemType: 'quad', elemExpr: 'x^2', a: 1, b: 1, c: 0, d: 0 }, true);
      } else if (sc === 'inverse') {
        setMulti({ elemType: 'exp', invExpr: 'exp(x)', y0: 1.5, x0: 0.6, showInv: true }, true);
      } else if (sc === 'compose') {
        setMulti({ exprF: 'x^2', exprG: 'sin(x)', x0: 1.1, showComp: true }, true);
      }
    };
    body.appendChild(resetBtn);

    const syncVis = () => {
      const p = getP();
      const sc = p.scene;
      multiBox.hidden = !(sc === 'grapher' || sc === 'compose');
      hField.el.hidden = sc !== 'grapher';
      invBox.hidden = sc !== 'inverse';
      elemBox.hidden = sc !== 'elem';
      exGrapher.hidden = sc !== 'grapher';
      exInverse.hidden = sc !== 'inverse';
      exCompose.hidden = sc !== 'compose';
      abcdBox.hidden = sc !== 'elem';
      x0El.hidden = sc === 'elem';
      y0El.hidden = sc !== 'inverse';

      fField.sync();
      gField.sync();
      hField.sync();
      invField.sync();
      elemField.sync();
      gField.inp.placeholder = sc === 'compose' ? 'es. sin(x)' : 'es. x';

      if (!isVisibleInp(activeInp)) activeInp = defaultInpForScene(sc);
    };

    activeInp = fField.inp;
    panelSync = syncVis;
    syncVis();
  },

  view(p) {
    if (p.scene === 'elem') {
      const m = matchElementary(effectiveElemExpr(p));
      return { ...(m ? m.defaultView : DEFAULT_VIEWS.elemCustom) };
    }
    if (p.scene === 'inverse') {
      const m = matchElementary(effectiveInvExpr(p));
      const v = m ? m.defaultView : DEFAULT_VIEWS.invCustom;
      const lo = Math.min(v.xmin, v.ymin);
      const hi = Math.max(v.xmax, v.ymax);
      return { xmin: lo, xmax: hi, ymin: lo * 0.78, ymax: hi * 0.78 };
    }
    return { ...(DEFAULT_VIEWS[p.scene] ?? DEFAULT_VIEWS.grapher) };
  },

  drawBackground(ctx, cam, colors) {
    const M = palette(colors);
    ctx.fillStyle = M.bg;
    ctx.fillRect(0, 0, cam.w, cam.h);
    drawPlaneGrid(ctx, cam, M);
  },

  init(p) {
    curParams = p;
    const st = { t: 0, xAnim: null };
    curState = st;
    if (panelSync) panelSync();
    return st;
  },

  step(st, dt, p) {
    curParams = p;
    st.t += dt;
    if (p.scene === 'compose') {
      st.xAnim = -2.0 + 4.0 * (0.5 - 0.5 * Math.cos(st.t * 0.9));
    } else if (p.scene === 'grapher' || p.scene === 'inverse') {
      st.xAnim = -2.8 + 5.6 * (0.5 - 0.5 * Math.cos(st.t * 0.75));
    }
  },

  retune(st, p) {
    curParams = p;
    if (panelSync) panelSync();
  },

  done(st) {
    return st.t >= 8.5;
  },

  sample(st, p) {
    const x = activeX0(st, p);
    if (p.scene === 'elem') {
      const raw = effectiveElemExpr(p);
      const m = matchElementary(raw);
      const c = getCompiled('elem', raw, true);
      const baseFn = m ? m.fn : (c.ok && !c.empty ? c.fn : null);
      const y = baseFn ? transformFn(baseFn, p)(x) : NaN;
      const yb = baseFn ? baseFn(x) : NaN;
      return { t: st.t, fx: Number.isFinite(y) ? y : 0, gx: Number.isFinite(yb) ? yb : 0, hx: 0 };
    }
    if (p.scene === 'inverse') {
      const raw = effectiveInvExpr(p);
      const m = matchElementary(raw);
      const c = getCompiled('inv', raw, true);
      const fn = m ? m.fn : (c.ok && !c.empty ? c.fn : null);
      const y = fn ? fn(x) : NaN;
      const inv = m ? m.invFn(x) : NaN;
      return { t: st.t, fx: Number.isFinite(y) ? y : 0, gx: Number.isFinite(inv) ? inv : 0, hx: 0 };
    }
    const cf = getCompiled('f', p.exprF, true);
    const cg = getCompiled('g', p.exprG, true);
    const ch = getCompiled('h', p.exprH, true);
    const fx = p.onF !== false && !cf.empty && cf.ok ? cf.fn(x) : NaN;
    const gx = p.onG !== false && !cg.empty && cg.ok ? cg.fn(x) : NaN;
    const hx = p.scene === 'compose'
      ? (Number.isFinite(fx) && !cg.empty && cg.ok ? cg.fn(fx) : NaN)
      : (p.onH !== false && !ch.empty && ch.ok ? ch.fn(x) : NaN);
    return {
      t: st.t,
      fx: Number.isFinite(fx) ? fx : 0,
      gx: Number.isFinite(gx) ? gx : 0,
      hx: Number.isFinite(hx) ? hx : 0,
    };
  },

  graphs(st, p) {
    if (p.scene === 'compose') {
      return [
        { title: 'Composta g(f(x))', series: [{ key: 'hx', label: 'g(f(x))', color: 'acc' }, { key: 'fx', label: 'f(x)', color: 'vel' }] },
        { title: 'Interne f e g', series: [{ key: 'fx', label: 'f(x)', color: 'vel' }, { key: 'gx', label: 'g(x)', color: 'normal' }] },
      ];
    }
    if (p.scene === 'inverse') {
      const m = matchElementary(effectiveInvExpr(p));
      const series = [{ key: 'fx', label: 'f(x)', color: 'vel' }];
      if (m) series.push({ key: 'gx', label: 'f⁻¹(x)', color: 'tension' });
      return [{ title: m ? 'f(x) e f⁻¹(x)' : 'Valore di f(x)', series }];
    }
    if (p.scene === 'elem') {
      return [
        { title: 'Trasformata e base', series: [{ key: 'fx', label: 'trasf.', color: 'vel' }, { key: 'gx', label: 'base', color: 'normal' }] },
      ];
    }
    const series = [
      { key: 'fx', label: 'f(x)', color: 'vel' },
      { key: 'gx', label: 'g(x)', color: 'normal' },
    ];
    if (p.onH !== false && String(p.exprH ?? '').trim()) {
      series.push({ key: 'hx', label: 'h(x)', color: 'acc' });
    }
    return [{ title: 'Valori f(x), g(x), h(x)', series }];
  },

  pointerHover({ sx, sy }) {
    hoverKind = hitTest(sx, sy, curParams);
  },

  cursorAt({ sx, sy }) {
    const h = hitTest(sx, sy, curParams);
    if (h === 'y0') return 'ns-resize';
    if (h === 'x0' || h === 'cd') return 'grab';
    return null;
  },

  pointerDown({ sx, sy, api }) {
    const p = curParams;
    const h = hitTest(sx, sy, p);
    if (!h || !p) return null;
    dragKind = h;
    if (curState) curState.xAnim = null;

    if (h === 'y0') {
      return {
        move({ wy }) {
          const b = curCam?.bounds?.() ?? { y0: -4, y1: 4 };
          p.y0 = Math.round(clamp(wy, Math.max(-4, b.y0 + 0.1), Math.min(4, b.y1 - 0.1)) * 20) / 20;
          api.refresh();
        },
        up() { dragKind = null; },
      };
    }

    if (h === 'cd') {
      return {
        move({ wx, wy }) {
          p.c = Math.round(clamp(wx, -4, 4) * 10) / 10;
          p.d = Math.round(clamp(wy, -4, 4) * 10) / 10;
          api.refresh();
        },
        up() { dragKind = null; },
      };
    }

    if (h === 'x0') {
      return {
        move({ wx }) {
          p.x0 = Math.round(clamp(wx, -5, 5) * 20) / 20;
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
    lastPanelSig = '';
  },

  unmount() {
    panelSync = null;
  },

  draw(P, st, p, ui = {}) {
    curState = st;
    curParams = p;
    curCam = P.cam;
    const sig = `${p.scene}|${p.exprF}|${p.exprG}|${p.exprH}|${p.onF !== false}|${p.onG !== false}|${p.onH !== false}|${p.elemType}|${p.elemExpr}|${p.invExpr}`;
    if (panelSync && sig !== lastPanelSig) {
      lastPanelSig = sig;
      panelSync();
    }
    const S = stage.begin(P, ui), M = S.M;

    if (p.scene === 'elem') drawElem(P, M, st, p);
    else if (p.scene === 'inverse') drawInverse(P, M, st, p);
    else if (p.scene === 'compose') drawCompose(P, M, st, p);
    else drawGrapher(P, M, st, p);
    void reducedMotion;
    void glowStroke;
    void mixHex;
    void fmt;
  },

  // Quante controimmagini ha y₀: il conto decide l'iniettività.
  regime(st, p) {
    if (p.scene !== 'inverse') return null;
    const m = matchElementary(effectiveInvExpr(p)), c = getCompiled('inv', effectiveInvExpr(p), true);
    const fn = m ? m.fn : (!c.empty && c.ok ? c.fn : null);
    if (!fn) return null;
    const b = curCam?.bounds?.() ?? DEFAULT_VIEWS.invCustom, n = findPreimages(fn, p.y0 ?? 1.5, b.x0 ?? b.xmin, b.x1 ?? b.xmax, { max: 12 }).length;
    const up = document.body.classList.contains('guided') ? 0 : 66;
    if (n >= 2) return { key: 'multi', up, color: 'weight', title: '\\text{Non è iniettiva}', why: `\\text{la retta } y=y_0\\text{ taglia il grafico in }${n}\\text{ punti}` + (INV_RESTR[m?.id] ? `\\text{: serve }${INV_RESTR[m.id]}` : '') };
    if (n === 1) return { key: 'one', up, color: 'normal', title: '\\text{Una sola controimmagine}', why: '' };
    return { key: 'none', up, title: '\\text{Nessuna controimmagine}', why: '\\text{nella parte di piano visibile}' };
  },

  formulas(st, p) {
    const x = activeX0(st, p);
    const bounds = curCam?.bounds?.() ?? DEFAULT_VIEWS.grapher;

    if (p.scene === 'elem') {
      const baseRaw = effectiveElemExpr(p);
      const elMatch = matchElementary(baseRaw);
      const a = p.a ?? 1, b = p.b ?? 1, c = p.c ?? 0, d = p.d ?? 0;
      const baseTex = elMatch ? elMatch.shortTex : (String(baseRaw).trim() ? exprToTex(baseRaw) : '?');
      return [
        { h: 'Trasformazioni del grafico' },
        { key: true, tex: `y = ${Ccol('normal', 'a')}\\,f\\big(${Ccol('vel', 'b')}(x - ${Ccol('acc', 'c')})\\big) + ${Ccol('friction', 'd')}` },
        { key: true, tex: Ccol('vel', transformTex(elMatch, p)) },
        { tex: `\\text{base: } f(x) = ${baseTex}` },
        { tex: `${Ccol('normal', `a = ${tn(a, 1)}`)} \\quad ${Ccol('vel', `b = ${tn(b, 1)}`)} \\quad ${Ccol('acc', `c = ${tn(c, 1)}`)} \\quad ${Ccol('friction', `d = ${tn(d, 1)}`)}` },
        { tex: `\\text{Vettore di traslazione: } \\vec{v} = (${tn(c, 1)};\\,${tn(d, 1)})` },
      ];
    }

    if (p.scene === 'inverse') {
      const raw = effectiveInvExpr(p);
      const elMatch = matchElementary(raw);
      const compiled = getCompiled('inv', raw, true);
      const ok = !compiled.empty && compiled.ok;
      const fn = elMatch ? elMatch.fn : (ok ? compiled.fn : null);
      if (!fn) {
        return [
          { h: 'Iniettività e funzione inversa' },
          { key: true, tex: Ccol('weight', compiled.empty ? '\\text{Inserisci } f(x)' : '\\text{f(x): sintassi non valida}') },
        ];
      }
      const y0 = p.y0 ?? 1.5;
      const pre = findPreimages(fn, y0, bounds.x0, bounds.x1, { max: 12 });
      const col = pre.length >= 2 ? 'weight' : pre.length === 1 ? 'normal' : 'vel';
      const preStr = pre.length === 0
        ? '\\text{nessuna}'
        : pre.slice(0, 4).map(v => tn(v, 2)).join(',\\; ') + (pre.length > 4 ? ',\\,\\ldots' : '');
      const fx = fn(x);
      const fTex = elMatch ? elMatch.shortTex : exprToTex(raw);
      const invLine = elMatch
        ? Ccol('tension', `f^{-1}(x) = ${elMatch.invTex}`)
        : Ccol('tension', '\\text{riflesso su } y = x');
      return [
        { h: 'Iniettività e funzione inversa' },
        { key: true, tex: `${Ccol('vel', `f(x) = ${fTex}`)} \\qquad ${invLine}` },
        { key: true, tex: `f(x) = ${tn(y0, 2)} \\Longrightarrow x = ${Ccol(col, preStr)}` },
        { tex: pre.length >= 2
          ? Ccol('weight', `\\text{${pre.length} controimmagini: non iniettiva su } \\mathbb{R}`)
          : pre.length === 1
            ? Ccol('normal', '\\text{Una sola controimmagine}')
            : '\\text{Nessuna controimmagine nel piano visibile}' },
        { tex: Number.isFinite(fx)
          ? `(${tn(x, 2)};\\,${tn(fx, 2)}) \\leftrightarrow (${tn(fx, 2)};\\,${tn(x, 2)})`
          : `\\text{Punto } x_0 = ${tn(x, 2)} \\text{ fuori dominio}` },
      ];
    }

    if (p.scene === 'compose') {
      const cf = getCompiled('f', p.exprF, true);
      const cg = getCompiled('g', p.exprG, true);
      const hasF = !cf.empty && cf.ok;
      const hasG = !cg.empty && cg.ok;
      const y1 = hasF ? cf.fn(x) : NaN;
      const y2 = Number.isFinite(y1) && hasG ? cg.fn(y1) : NaN;
      const chain = Number.isFinite(y2)
        ? `${Ccol('acc', tn(x, 2))} \\to ${Ccol('vel', tn(y1, 2))} \\to ${Ccol('friction', tn(y2, 2))}`
        : Number.isFinite(y1)
          ? `${Ccol('acc', tn(x, 2))} \\to ${Ccol('vel', tn(y1, 2))} \\to \\text{n.d.}`
          : `${Ccol('acc', tn(x, 2))} \\to \\text{n.d.}`;
      return [
        { h: 'Composizione g∘f' },
        { key: true, tex: 'h(x) = (g \\circ f)(x) = g(f(x))' },
        { key: true, tex: chain },
        { tex: Ccol('vel', `f(x) = ${hasF ? exprToTex(p.exprF) : '\\text{?}'}`) },
        { tex: Ccol('normal', `g(x) = ${hasG ? exprToTex(p.exprG) : '\\text{?}'}`) },
      ];
    }

    // grapher
    const cf = getCompiled('f', p.exprF, true);
    const cg = getCompiled('g', p.exprG, true);
    const ch = getCompiled('h', p.exprH, true);
    const hasF = p.onF !== false && !cf.empty && cf.ok;
    const hasG = p.onG !== false && !cg.empty && cg.ok;
    const hasH = p.onH !== false && !ch.empty && ch.ok;
    const fx = hasF ? cf.fn(x) : NaN;
    const roots = hasF ? findRoots(cf.fn, bounds.x0, bounds.x1, { max: 8 }) : [];
    const intersG = hasF && hasG ? findIntersections(cf.fn, cg.fn, bounds.x0, bounds.x1, { max: 6 }) : [];
    const intersH = hasF && hasH ? findIntersections(cf.fn, ch.fn, bounds.x0, bounds.x1, { max: 6 }) : [];
    const rTex = roots.length ? roots.slice(0, 5).map(v => tn(v, 2)).join(',\\; ') + (roots.length > 5 ? ',\\ldots' : '') : '\\text{nessuno nel piano}';
    const iGTex = intersG.length ? intersG.slice(0, 3).map(q => coordLabel(q.x, q.y, 2)).join(',\\; ') + (intersG.length > 3 ? ',\\ldots' : '') : '\\text{nessuna nel piano}';
    const iHTex = intersH.length ? intersH.slice(0, 3).map(q => coordLabel(q.x, q.y, 2)).join(',\\; ') + (intersH.length > 3 ? ',\\ldots' : '') : '\\text{nessuna nel piano}';

    const lines = [{ h: 'Graficatore libero' }];
    if (p.onF !== false) {
      lines.push({ key: true, tex: hasF ? Ccol('vel', `f(x) = ${exprToTex(p.exprF)}`) : (cf.empty ? '\\text{f(x) vuota}' : Ccol('weight', '\\text{f(x): sintassi non valida}')) });
    }
    if (hasG) lines.push({ key: true, tex: Ccol('normal', `g(x) = ${exprToTex(p.exprG)}`) });
    if (hasH) lines.push({ key: true, tex: Ccol('acc', `h(x) = ${exprToTex(p.exprH)}`) });
    if (hasF) {
      lines.push({ tex: Number.isFinite(fx) ? `f(${tn(x, 2)}) = ${Ccol('vel', tn(fx, 3))}` : `f(${tn(x, 2)}) \\text{ non definito}` });
      lines.push({ tex: `\\text{Zeri } f(x)=0:\\; ${Ccol('friction', rTex)}` });
    }
    if (hasF && hasG) lines.push({ tex: `\\text{Inters. } f=g:\\; ${Ccol('weight', iGTex)}` });
    if (hasF && hasH) lines.push({ tex: `\\text{Inters. } f=h:\\; ${Ccol('tension', iHTex)}` });
    return lines;
  },

  derivation(p) {
    if (p.scene === 'elem') {
      const res = 'y = f(x - c)';
      return {
        id: 'trans_shift',
        title: 'Perché f(x − c) trasla verso destra?',
        steps: [
          { tex: 'y = f(x)', note: 'La curva base passa per (0, f(0)), se 0 è nel dominio' },
          { tex: 'u = x - c', note: 'Sostituiamo x con x − c nell’argomento di f' },
          { tex: 'u = 0 \\Leftrightarrow x = c', note: 'Per ritrovare lo stesso valore f(0) serve x = c' },
          { tex: res, note: 'Se c > 0 il grafico si sposta di c unità verso destra' },
          { box: res, note: 'Analogamente y − d = f(x − c) sposta il grafico del vettore (c; d)' },
        ],
      };
    }

    if (p.scene === 'inverse') {
      const res = '(x,\\, y) \\to (y,\\, x)';
      return {
        id: 'inv_sym',
        title: 'Simmetria della funzione inversa',
        steps: [
          { tex: 'y = f(x)', note: 'Un punto (x, y) appartiene al grafico di f' },
          { tex: 'x = f^{-1}(y)', note: 'Se f è iniettiva, a ogni y dell’immagine corrisponde un solo x' },
          { tex: res, note: 'Scambiando le variabili, (y, x) sta sul grafico di f⁻¹' },
          { tex: 'M = \\left(\\frac{x+y}{2},\\, \\frac{x+y}{2}\\right)', note: 'Il punto medio tra (x, y) e (y, x) sta sulla bisettrice y = x' },
          { box: res, note: 'Il segmento è perpendicolare a y = x: i grafici sono speculari' },
        ],
      };
    }

    if (p.scene === 'compose') {
      const res = 'h(x) = g(f(x))';
      return {
        id: 'compose_dom',
        title: 'Dominio e catena di g∘f',
        steps: [
          { tex: 'x \\to y_1 = f(x)', note: 'Primo passo: x deve stare nel dominio di f' },
          { tex: 'y_1 \\to y_2 = g(y_1)', note: 'Secondo passo: l’uscita y₁ deve stare nel dominio di g' },
          { tex: 'f(x) \\text{ nel dominio di } g', note: 'Condizione di esistenza della funzione composta' },
          { tex: res, note: 'La composizione in generale non è commutativa: g∘f ≠ f∘g' },
          { box: res, note: 'Sul grafico: la bisettrice y = x riporta l’uscita y₁ sull’asse delle ascisse' },
        ],
      };
    }

    const res = 'f(x) - g(x) = 0';
    return {
      id: 'inter_zero',
      title: 'Intersezioni e zeri: retta e parabola',
      steps: [
        { tex: 'y = f(x),\\quad y = g(x)', note: 'Un punto comune ai due grafici soddisfa entrambe le equazioni' },
        { tex: res, note: 'Le ascisse dei punti comuni sono gli zeri della differenza f − g' },
        { tex: 'x^2 - 2 - (mx + q) = 0', note: 'Esempio: la parabola y = x² − 2 e una retta y = mx + q' },
        { tex: '\\Delta = m^2 + 4(q + 2)', note: 'Discriminante di x² − mx − (q + 2) = 0' },
        { box: '\\Delta > 0:\\ 2 \\qquad \\Delta = 0:\\ 1 \\qquad \\Delta < 0:\\ 0', note: 'Numero di intersezioni; con Δ = 0 la retta è tangente' },
      ],
    };
  },

  lesson: {
    base: { scene: 'grapher', exprF: 'x^2 - 2', exprG: 'x', exprH: '', onF: true, onG: true, onH: true, x0: 1.0, showZeros: true, showProj: true },
    steps: [
      { title: 'Graficatore libero e intersezioni',
        say: 'Nei campi in alto puoi scrivere fino a tre funzioni, $[vel f(x)]$, $[normal g(x)]$ e $[acc h(x)]$. I pallini arancioni sono gli zeri $f(x)=0$, quelli rossi le intersezioni $f(x)=g(x)$.' },
      { title: 'Trasla la parabola a destra', set: { scene: 'elem', elemType: 'quad', elemExpr: 'x^2', a: 1, b: 1, c: 0, d: 0 },
        say: 'In $y = a\\,f(b(x - c)) + d$ ogni parametro cambia il grafico in un modo solo. Il parametro $[acc c]$ lo sposta lungo l’asse $x$.',
        goal: { ask: 'Prova tu: trascina il vertice giallo (o cambia $c$) fino a $c \\ge 2$.', only: ['c'], test: p => p.c >= 1.95,
          ok: 'Con $c = 2$ la parabola diventa $(x - 2)^2$: il vertice si è spostato di $2$ unità a destra.' } },
      { title: 'Test della retta orizzontale', derive: 'inv_sym', set: { scene: 'inverse', elemType: 'quad', invExpr: 'x^2', y0: -0.8, x0: 1.2, showInv: true },
        say: 'Una funzione è iniettiva se ogni retta orizzontale $y = y_0$ incontra il grafico al massimo una volta. Qui la retta sta sotto la parabola $y = x^2$ e non la incontra.',
        goal: { ask: 'Prova tu: sposta la retta finché incontra il grafico in due punti.', only: ['y0'], test: p => p.y0 >= 0.1,
          ok: 'Per $y_0 > 0$ ci sono due controimmagini $\\pm\\sqrt{y_0}$, quindi $x^2$ non è iniettiva su $\\mathbb{R}$: serve restringerla a $x \\ge 0$.' } },
      { title: 'Il grafico dell’inversa', set: { scene: 'inverse', elemType: 'cubic', invExpr: 'x^3', y0: 1.5, x0: 1.3, showInv: true },
        say: 'La funzione $x^3$ è strettamente crescente su tutto $\\mathbb{R}$, quindi iniettiva. La sua inversa è la radice cubica: il grafico è il riflesso rispetto alla bisettrice $y = x$.' },
      { title: 'Composizione g(f(x))', play: true, set: { scene: 'compose', exprF: 'x^2 - 1', exprG: 'sqrt(x)', x0: 1.5, showComp: true },
        say: 'Segui le tre frecce: da $x_0$ si sale a $[vel f(x_0)]$, la bisettrice $y = x$ riporta quel valore sull’asse $x$, poi si applica $[normal g]$. Dove $f(x) < 0$ la radice non esiste e la curva $[acc g(f(x))]$ si interrompe. La prossima tappa è Esponenziali e logaritmi.' },
    ],
  },

  theory: `
<h2>Funzioni, trasformazioni e composizione</h2>
<p>Una <b>funzione</b> $f : D \\to \\mathbb{R}$ associa a ogni elemento $x \\in D$ (il <i>dominio</i>) uno e un solo numero reale $y = f(x)$ (l'<i>immagine</i>).</p>

<h3>Trasformazioni elementari del grafico</h3>
<div class="box">$$y = a\\,f\\big(b(x - c)\\big) + d$$
<ul>
  <li><b>$c$:</b> traslazione orizzontale ($c &gt; 0$ verso destra).</li>
  <li><b>$d$:</b> traslazione verticale ($d &gt; 0$ verso l'alto).</li>
  <li><b>$a$:</b> dilatazione verticale (e ribaltamento rispetto all'asse $x$ se $a &lt; 0$).</li>
  <li><b>$b$:</b> dilatazione orizzontale di fattore $1/|b|$, cioè compressione se $|b| &gt; 1$ (e ribaltamento orizzontale se $b &lt; 0$).</li>
</ul></div>

<h3>Iniettività e funzione inversa</h3>
<p>Una funzione è <b>iniettiva</b> se $f(x_1) = f(x_2) \\implies x_1 = x_2$, cioè se ogni retta orizzontale $y = y_0$ interseca il grafico in <i>al più un punto</i>. In tal caso è invertibile sulla sua immagine: la funzione inversa $f^{-1} : f(D) \\to D$ associa a ogni $y$ l'unico $x$ con $f(x) = y$. Il suo grafico è simmetrico di quello di $f$ rispetto alla bisettrice $y = x$. Una funzione strettamente monotona è sempre iniettiva; il viceversa non vale (per esempio $1/x$).</p>

<h3>Composizione di funzioni</h3>
<p>Date $f$ e $g$, la funzione composta $(g \\circ f)(x) = g(f(x))$ è definita per le $x \\in D_f$ tali che $f(x) \\in D_g$. In generale la composizione non è commutativa ($g \\circ f \\neq f \\circ g$).</p>

<h3>Esercizi</h3>
<details><summary>1. Trova le intersezioni tra $f(x) = x^2 - 2$ e $g(x) = x$.</summary>
<p>Si risolve $x^2 - 2 = x \\implies x^2 - x - 2 = 0 \\implies (x - 2)(x + 1) = 0$. I punti sono $(-1;\\,-1)$ e $(2;\\,2)$.</p></details>
<details><summary>2. Perché $f(x) = x^2$ non ammette inversa su $\\mathbb{R}$, ma sì su $[0, +\\infty)$?</summary>
<p>Perché per ogni $y_0 &gt; 0$ l'equazione $x^2 = y_0$ ha due soluzioni opposte $\\pm\\sqrt{y_0}$, violando l'iniettività. Restringendo il dominio a $[0, +\\infty)$, l'inversa è $f^{-1}(x) = \\sqrt{x}$, definita su $[0, +\\infty)$.</p></details>
<details><summary>3. Determina il dominio di $h(x) = \\sqrt{x^2 - 4}$ vista come composizione $g(f(x))$.</summary>
<p>Con $f(x) = x^2 - 4$ (definita su $\\mathbb{R}$) e $g(u) = \\sqrt{u}$ (definita per $u \\ge 0$), occorre $x^2 - 4 \\ge 0$, quindi $x \\le -2$ oppure $x \\ge 2$.</p></details>
`,
};
