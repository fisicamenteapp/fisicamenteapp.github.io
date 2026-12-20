// Modulo «Funzioni e graficatore» (Matematica — Analisi 1, Cap. 3–4 del Compendio):
// 4 scenari in stile 3Blue1Brown / Manim:
//   1. grapher — Graficatore libero f(x) e g(x) stile Desmos/GeoGebra con zeri, intersezioni e punto tracciabile
//   2. elem    — Funzioni elementari e trasformazioni a·f(b(x − c)) + d con vettori di traslazione e punto chiave
//   3. inverse — Iniettività (test retta orizzontale y = y₀ trascinabile) e funzione inversa simmetrica rispetto a y = x
//   4. compose — Composizione g(f(x)) passo-passo con percorso visivo in 3 frecce

import { clamp, fmt, tn } from '../core/math.js';
import { palette, mixHex, drawPlaneGrid, drawPlaneAxes, tex, texWidth, arrowS, glowStroke, reducedMotion } from '../core/manim.js';
import { Stage, C as Ccol, CT } from '../core/annot.js';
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
const exprCache = {
  fRaw: null, fRes: null,
  gRaw: null, gRes: null,
};

function getCompiledF(raw) {
  const s = String(raw ?? '').trim();
  if (exprCache.fRaw !== s || !exprCache.fRes) {
    exprCache.fRaw = s;
    exprCache.fRes = compileExpr(s);
  }
  return exprCache.fRes;
}

function getCompiledG(raw) {
  const s = String(raw ?? '').trim();
  if (exprCache.gRaw !== s || !exprCache.gRes) {
    exprCache.gRaw = s;
    exprCache.gRes = s ? compileExpr(s) : { ok: true, empty: true, raw: '', fn: () => NaN };
  }
  return exprCache.gRes;
}

// Stato geometrico per trascinamento diretto e hover (coordinate schermo)
const HIT = {
  x0: null,   // { x, y }
  y0: null,   // { x, y, x0, x1 }
  cd: null,   // { x, y }
};
let hoverKind = null;
let dragKind = null;

// Riferimento ai controlli del pannello custom per mantenerli sincronizzati con presets / ScenarioMenu / lezione
let panelSync = null;
let lastPanelSig = '';

const DEFAULT_VIEWS = {
  grapher: { xmin: -5.4, xmax: 5.4, ymin: -3.8, ymax: 3.8 },
  compose: { xmin: -3.8, xmax: 3.8, ymin: -2.8, ymax: 3.2 },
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

/* ================= Helper di disegno ================= */

function ensurePanelStyle() {
  if (document.getElementById('fn-panel-style')) return;
  const st = document.createElement('style');
  st.id = 'fn-panel-style';
  st.textContent = `
    .fn-expr-box { display: flex; flex-direction: column; gap: 6px; margin-bottom: 8px; }
    .fn-expr-row { display: flex; align-items: center; gap: 8px; }
    .fn-tag { font: 600 13px/1 KaTeX_Math, "Times New Roman", serif; font-style: italic; min-width: 36px; text-align: right; padding-right: 1px; }
    .fn-inp-wrap { flex: 1; display: flex; align-items: center; border: 1px solid var(--panel-border); border-left: 3px solid var(--c-vel); border-radius: 9px; background: var(--c-bg); overflow: hidden; }
    .fn-inp-wrap.is-g { border-left-color: var(--c-normal); }
    .fn-inp-wrap.is-err { border-color: var(--danger); border-left-color: var(--danger); }
    .fn-inp { flex: 1; min-width: 0; border: 0; background: transparent; color: var(--c-text); padding: 9px 10px; font: 500 14px/1.2 ui-monospace, SFMono-Regular, Menlo, monospace; outline: none; -webkit-user-select: text; user-select: text; }
    .fn-clr { border: 0; background: transparent; color: var(--c-muted); width: 32px; height: 34px; cursor: pointer; font-size: 16px; display: grid; place-items: center; }
    .fn-clr:hover { color: var(--c-text); background: var(--ui-hover); }
    .fn-err { font-size: 12px; color: var(--danger); padding-left: 40px; line-height: 1.3; }
    .fn-chips { display: flex; flex-wrap: wrap; gap: 5px; margin: 2px 0 10px; }
    .fn-chip { border: 1px solid var(--panel-border); background: var(--ui-hover); color: var(--c-text); border-radius: 7px; padding: 5px 8px; font: 500 12.5px/1 var(--ui-font); min-height: 30px; cursor: pointer; }
    .fn-chip:active { background: var(--accent-soft); }
    .fn-hint { font-size: 12px; color: var(--c-muted); margin: 0 0 8px; line-height: 1.35; }
    .fn-sec-sep { height: 1px; background: var(--panel-border); margin: 8px 0 10px; }
    .fn-reset-row { margin-bottom: 8px; }
  `;
  document.head.appendChild(st);
}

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
  const lx = clamp(hi - 0.65, lo + 0.4, hi - 0.2);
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

function elemObj(p) {
  return ELEMENTARY[p.elemType] ?? ELEMENTARY.quad;
}

function transformTex(el, p) {
  const a = p.a ?? 1, b = p.b ?? 1, c = p.c ?? 0, d = p.d ?? 0;
  const fmtSigned = v => (v >= 0 ? ` + ${tn(v, 2)}` : ` - ${tn(-v, 2)}`);
  const aStr = Math.abs(a - 1) < 1e-3 ? '' : Math.abs(a + 1) < 1e-3 ? '-' : `${tn(a, 2)}\\,`;
  const arg = Math.abs(c) < 1e-3
    ? (Math.abs(b - 1) < 1e-3 ? 'x' : Math.abs(b + 1) < 1e-3 ? '-x' : `${tn(b, 2)}x`)
    : (Math.abs(b - 1) < 1e-3 ? `(x${c > 0 ? ` - ${tn(c, 2)}` : ` + ${tn(-c, 2)}`})` : `${tn(b, 2)}(x${c > 0 ? ` - ${tn(c, 2)}` : ` + ${tn(-c, 2)}`})`);
  const dStr = Math.abs(d) < 1e-3 ? '' : fmtSigned(d);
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

/* ================= Disegno dei 4 scenari ================= */

function drawGrapher(P, M, st, p) {
  const { ctx, cam } = P;
  const { x0, x1, y0, y1 } = cam.bounds();
  const cf = getCompiledF(p.exprF);
  const cg = getCompiledG(p.exprG);
  const hasG = !cg.empty && cg.ok;

  drawPlaneAxes(P, M, { unit: '', xLabel: 'x', yLabel: 'y' });

  // Curve
  const segsF = cf.ok ? sampleCurve(cf.fn, x0, x1, y0, y1, { samples: 320 }) : [];
  const segsG = hasG ? sampleCurve(cg.fn, x0, x1, y0, y1, { samples: 280 }) : [];

  if (segsG.length) drawSegments(P, segsG, M.fy, { width: 2.35, alpha: 0.92 });
  if (segsF.length) drawSegments(P, segsF, M.neg, { width: 2.8, alpha: 1 });

  // Zeri di f(x) = 0 e intersezioni f(x) = g(x)
  if (p.showZeros !== false && cf.ok) {
    const roots = findRoots(cf.fn, x0, x1, { max: 12 });
    for (const rx of roots) {
      drawDot(P, M, rx, 0, M.force, 5.0);
      if (roots.length <= 5) {
        const [sx, sy] = P.S(rx, 0);
        tex(P, sx, sy + 18, tn(rx, 2), { size: 11.5, color: M.force, halo: M.bg });
      }
    }
    if (hasG) {
      const inters = findIntersections(cf.fn, cg.fn, x0, x1, { max: 12 });
      for (const pt of inters) {
        if (pt.y < y0 - 0.5 || pt.y > y1 + 0.5) continue;
        drawDot(P, M, pt.x, pt.y, M.pos, 5.8, { ring: true });
        if (inters.length <= 4) {
          const [sx, sy] = P.S(pt.x, pt.y);
          tex(P, sx, sy - 18, coordLabel(pt.x, pt.y, 2), { size: 11.5, color: M.pos, halo: M.bg });
        }
      }
    }
  }

  // Punto tracciabile (x0, f(x0))
  const tx = activeX0(st, p);
  const ty = cf.ok ? cf.fn(tx) : NaN;
  HIT.x0 = null;
  if (Number.isFinite(ty) && ty >= y0 - 2 && ty <= y1 + 2) {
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
  const fTxt = cf.ok ? `f(x) = ${exprToTex(p.exprF)}` : '\\text{f(x): sintassi non valida}';
  tex(P, lx, ly, fTxt, { size: 14, color: cf.ok ? M.neg : M.pos, align: 'left', halo: M.bg });
  if (hasG) {
    ly += 22;
    tex(P, lx, ly, `g(x) = ${exprToTex(p.exprG)}`, { size: 14, color: M.fy, align: 'left', halo: M.bg });
  } else if (!cg.empty && !cg.ok) {
    ly += 22;
    tex(P, lx, ly, '\\text{g(x): sintassi non valida}', { size: 12.5, color: M.pos, align: 'left', halo: M.bg });
  }
  void ctx;
}

function drawElem(P, M, st, p) {
  const { cam } = P;
  const { x0, x1, y0, y1 } = cam.bounds();
  const el = elemObj(p);
  const fTrans = transformFn(el.fn, p);
  const c = p.c ?? 0, d = p.d ?? 0;

  drawPlaneAxes(P, M, { unit: '', xLabel: 'x', yLabel: 'y' });

  // Curva base tratteggiata di riferimento
  const segsBase = sampleCurve(el.fn, x0, x1, y0, y1, { samples: 240 });
  drawSegments(P, segsBase, M.muted, { width: 1.9, alpha: 0.65, dash: [7, 6], glow: false });

  // Curva trasformata luminosa
  const segsT = sampleCurve(fTrans, x0, x1, y0, y1, { samples: 300 });
  drawSegments(P, segsT, M.neg, { width: 2.85, alpha: 1 });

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
  tex(P, pad.left + 14, pad.top + 16, transformTex(el, p), { size: 15, color: M.neg, align: 'left', halo: M.bg });
  tex(P, pad.left + 14, pad.top + 38, `\\text{base: } y = ${el.shortTex}`, { size: 12.5, color: M.muted, align: 'left', halo: M.bg });
}

function drawInverse(P, M, st, p) {
  const { ctx, cam } = P;
  const { x0, x1, y0, y1 } = cam.bounds();
  const el = elemObj(p);
  const invCol = M.dark ? '#CAA3E8' : '#7d55b0';
  const yLine = clamp(p.y0 ?? 1.5, y0 + 0.15, y1 - 0.15);

  drawPlaneAxes(P, M, { unit: '', xLabel: 'x', yLabel: 'y' });
  drawBisector(P, M, { x0, x1, y0, y1 });

  // Curva f(x)
  const segsF = sampleCurve(el.fn, x0, x1, y0, y1, { samples: 280 });
  drawSegments(P, segsF, M.neg, { width: 2.75, alpha: 1 });

  // Funzione inversa f⁻¹: riflessione esatta rispetto a y = x
  if (p.showInv !== false) {
    // Ramo riflesso tenue (utile per vedere quando NON è una funzione!)
    if (!el.injective) {
      const refSegs = sampleCurve(el.fn, Math.min(x0, y0) - 2, Math.max(x1, y1) + 2, x0, x1, { samples: 260 });
      drawReflectedSegments(P, refSegs, invCol, { width: 1.55, alpha: 0.36, dash: [5, 5], glow: false });
    }
    // Ramo principale dell'inversa
    const segsInv = sampleCurve(el.invFn, x0, x1, y0, y1, { samples: 260 });
    drawSegments(P, segsInv, invCol, { width: 2.55, alpha: 0.96 });
  }

  // Test della retta orizzontale y = y₀ trascinabile
  const pre = findPreimages(el.fn, yLine, x0, x1, { max: 12 });
  const multi = pre.length >= 2;
  const lineCol = multi ? M.pos : pre.length === 1 ? M.fy : M.muted;
  const [lx0, lyPx] = P.S(x0, yLine);
  const [lx1] = P.S(x1, yLine);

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

  // Pillola maniglia della retta orizzontale (bersaglio ≥ 44 px!)
  const pad = cam.padFn?.() ?? { top: 76, left: 24, right: 24 };
  const pillX = pad.left + 64;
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
  const ty = el.fn(tx);
  HIT.x0 = null;
  if (p.showInv !== false && Number.isFinite(ty) && ty >= y0 - 1 && ty <= y1 + 1 && tx >= x0 - 1 && tx <= x1 + 1) {
    drawDashedSeg(P, tx, ty, ty, tx, M.force, 0.72, [4, 4], 1.5);
    // Punto medio sulla bisettrice y = x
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

  // Badge diagnostico iniettività in alto a destra
  const msg = pre.length === 0
    ? '0 controimmagini nel piano visibile'
    : pre.length === 1
      ? '1 controimmagine (iniettiva qui)'
      : `${pre.length} controimmagini \\to \\text{non iniettiva!}`;
  const bTxt = pre.length >= 2
    ? `${pre.length}\\text{ controimmagini} \\to \\text{non iniettiva!}`
    : pre.length === 1
      ? '\\text{1 controimmagine (iniettiva qui)}'
      : '\\text{0 controimmagini nel piano}';
  void msg;
  const rx = cam.w - pad.right - 14;
  const ry = pad.top + 18;
  const bw = Math.max(220, texWidth(P, bTxt, 12.2) + 26);
  drawBadge(ctx, M, rx - bw / 2, ry, bw, 28, lineCol, 0.94);
  tex(P, rx - bw / 2, ry + 0.5, bTxt, { size: 12.2, color: lineCol, halo: null });

  // Legenda curve in alto a sinistra
  const invNoteClean = {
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
  }[el.id] ?? '';
  tex(P, pad.left + 14, pad.top + 16, `f(x) = ${el.shortTex}`, { size: 14, color: M.neg, align: 'left', halo: M.bg });
  if (p.showInv !== false) {
    tex(P, pad.left + 14, pad.top + 38, `f^{-1}(x) = ${el.invTex}\\;\\;(${invNoteClean})`, { size: 12.5, color: invCol, align: 'left', halo: M.bg });
  }
}

function drawCompose(P, M, st, p) {
  const { ctx, cam } = P;
  const { x0, x1, y0, y1 } = cam.bounds();
  const cf = getCompiledF(p.exprF);
  const cg = getCompiledG(p.exprG);
  const hFn = x => {
    if (!cf.ok || !cg.ok) return NaN;
    const u = cf.fn(x);
    return Number.isFinite(u) ? cg.fn(u) : NaN;
  };

  drawPlaneAxes(P, M, { unit: '', xLabel: 'x', yLabel: 'y' });
  drawBisector(P, M, { x0, x1, y0, y1 });

  // Curve f (azzurro), g (verde), h = g(f(x)) (oro luminoso)
  if (cf.ok) drawSegments(P, sampleCurve(cf.fn, x0, x1, y0, y1, { samples: 260 }), M.neg, { width: 2.3, alpha: 0.88 });
  if (cg.ok) drawSegments(P, sampleCurve(cg.fn, x0, x1, y0, y1, { samples: 260 }), M.fy, { width: 2.3, alpha: 0.88 });
  if (p.showComp !== false && cf.ok && cg.ok) {
    drawSegments(P, sampleCurve(hFn, x0, x1, y0, y1, { samples: 320 }), M.force, { width: 3.0, alpha: 1 });
  }

  // Percorso visivo in 3 frecce: x₀ -> (x₀, y₁) -> (y₁, y₁) -> (y₁, y₂)
  const tx = activeX0(st, p);
  const y1v = cf.ok ? cf.fn(tx) : NaN;
  const y2v = Number.isFinite(y1v) && cg.ok ? cg.fn(y1v) : NaN;

  const [px0, py0] = P.S(tx, 0);
  HIT.x0 = { x: px0, y: py0 };

  if (Number.isFinite(y1v)) {
    const [p1x, p1y] = P.S(tx, y1v);
    const [p2x, p2y] = P.S(y1v, y1v);

    // Freccia 1: (x0, 0) -> (x0, f(x0))
    arrowS(ctx, px0, py0, p1x, p1y, M.neg, { width: 2.4, tip: 10, halo: M.bg, glow: false });
    drawDot(P, M, tx, y1v, M.neg, 5.2);

    // Freccia 2: (x0, f(x0)) -> (f(x0), f(x0)) su y = x
    if (Math.hypot(p2x - p1x, p2y - p1y) > 8) {
      arrowS(ctx, p1x, p1y, p2x, p2y, M.muted, { width: 2.0, tip: 9, dash: [6, 4], halo: M.bg, glow: false });
    }
    drawDot(P, M, y1v, y1v, M.text, 4.4);

    if (Number.isFinite(y2v)) {
      const [p3x, p3y] = P.S(y1v, y2v);
      const [phx, phy] = P.S(tx, y2v);

      // Freccia 3: (y1, y1) -> (y1, g(y1))
      arrowS(ctx, p2x, p2y, p3x, p3y, M.fy, { width: 2.4, tip: 10, halo: M.bg, glow: false });
      drawDot(P, M, y1v, y2v, M.fy, 5.2);

      // Ritorno tratteggiato al punto (x0, g(f(x0))) sulla curva composta
      if (p.showComp !== false) {
        drawDashedSeg(P, y1v, y2v, tx, y2v, M.force, 0.72, [5, 4], 1.5);
        drawDot(P, M, tx, y2v, M.force, 6.6, { ring: true });
        tex(P, phx - 10, phy - 16, `g(f(x_0))=${tn(y2v, 2)}`, { size: 11.8, color: M.force, align: 'right', halo: M.bg });
      }
      void p3x; void p3y;
    }

    tex(P, p1x + 8, (py0 + p1y) / 2, `y_1=${tn(y1v, 2)}`, { size: 11.2, color: M.neg, align: 'left', halo: M.bg });
  }

  // Maniglia x₀ sull'asse x
  const active = hoverKind === 'x0' || dragKind === 'x0';
  drawDot(P, M, tx, 0, M.force, 7.0, { active, ring: true });
  tex(P, px0, py0 + 20, `x_0=${tn(tx, 2)}`, { size: 12.2, color: M.force, halo: M.bg });

  // Legenda compatta in alto a sinistra
  const pad = cam.padFn?.() ?? { top: 76, left: 24 };
  const lx = pad.left + 14;
  tex(P, lx, pad.top + 16, `f(x) = ${cf.ok ? exprToTex(p.exprF) : '?'}`, { size: 13.5, color: M.neg, align: 'left', halo: M.bg });
  tex(P, lx, pad.top + 37, `g(x) = ${cg.ok ? exprToTex(p.exprG) : '?'}`, { size: 13.5, color: M.fy, align: 'left', halo: M.bg });
  if (p.showComp !== false) {
    tex(P, lx, pad.top + 58, 'h(x) = g(f(x))', { size: 13.5, color: M.force, align: 'left', halo: M.bg });
  }
}

/* ================= Hit testing ================= */

function hitTest(sx, sy, p) {
  if (!p) return null;
  if (p.scene === 'inverse' && HIT.y0) {
    const h = HIT.y0;
    const onPill = Math.abs(sx - h.x) <= 52 && Math.abs(sy - h.y) <= 24;
    const onLine = sx >= h.x0 - 8 && sx <= h.x1 + 8 && Math.abs(sy - h.y) <= 18;
    if (onPill || onLine) return 'y0';
  }
  if (p.scene === 'elem' && HIT.cd) {
    if (Math.hypot(sx - HIT.cd.x, sy - HIT.cd.y) <= 26) return 'cd';
  }
  if ((p.scene === 'grapher' || p.scene === 'inverse' || p.scene === 'compose') && HIT.x0) {
    if (Math.hypot(sx - HIT.x0.x, sy - HIT.x0.y) <= 26) return 'x0';
  }
  return null;
}

/* ================= Pannello custom (input espressioni offline) ================= */

function buildExprField(container, { label, cls, placeholder, get, set, onErr }) {
  const box = document.createElement('div');
  box.className = 'fn-expr-box';
  const row = document.createElement('div');
  row.className = 'fn-expr-row';
  const tag = document.createElement('span');
  tag.className = 'fn-tag';
  tag.style.color = cls === 'is-g' ? 'var(--c-normal)' : 'var(--c-vel)';
  tag.textContent = label;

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

  inp.addEventListener('input', () => {
    set(inp.value);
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
  row.append(tag, wrap);
  box.append(row, err);
  container.appendChild(box);
  validate(inp.value);

  return {
    el: box,
    inp,
    sync() {
      const v = get() ?? '';
      if (document.activeElement !== inp && inp.value !== v) {
        inp.value = v;
      }
      validate(v);
    },
  };
}

function insertAtCursor(inp, snippet) {
  const start = inp.selectionStart ?? inp.value.length;
  const end = inp.selectionEnd ?? inp.value.length;
  const text = inp.value;
  inp.value = text.slice(0, start) + snippet + text.slice(end);
  const pos = start + snippet.length;
  try { inp.setSelectionRange(pos, pos); } catch {}
  inp.dispatchEvent(new Event('input', { bubbles: true }));
  inp.focus();
}

/* ================= Esperimento esportato ================= */

export default {
  id: 'functions',
  title: 'Funzioni e graficatore',
  subtitle: 'Graficatore libero f(x), elementari e trasformazioni, inversa e composizione g∘f',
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
    { key: 'elemType', type: 'select', label: 'Funzione base', value: 'quad', refit: true, tune: true,
      showIf: p => p.scene === 'elem' || p.scene === 'inverse',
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
      set: v => { if (curParams) { curParams[key] = v; } },
    });
    return [
      mk('showZeros', 'Zeri e intersezioni', 'Zeri e inters.', 'dots', q => q.scene === 'grapher'),
      mk('showProj', 'Proiezioni sugli assi', 'Proiezioni', 'axesProj', q => q.scene === 'grapher'),
      mk('showInv', 'Funzione inversa f⁻¹', 'Inversa f⁻¹', 'symHoles', q => q.scene === 'inverse'),
      mk('showComp', 'Curva composta g∘f', 'Curva g∘f', 'trace', q => q.scene === 'compose'),
    ];
  },

  presets: [
    { label: 'Graficatore: parabola e retta (intersezioni)', values: { scene: 'grapher', exprF: 'x^2 - 2', exprG: 'x', x0: 1.0, showZeros: true, showProj: true } },
    { label: 'Graficatore: sin(x) e x/2', values: { scene: 'grapher', exprF: 'sin(x)', exprG: 'x/2', x0: 1.4, showZeros: true, showProj: true } },
    { label: 'Trasformazioni: 2sin(x − 1) + 0,5', values: { scene: 'elem', elemType: 'sin', a: 2, b: 1, c: 1, d: 0.5 } },
    { label: 'Inversa: eˣ ↔ ln(x)', values: { scene: 'inverse', elemType: 'exp', y0: 1.5, x0: 0.6, showInv: true } },
    { label: 'Non iniettiva: x² (test retta orizzontale)', values: { scene: 'inverse', elemType: 'quad', y0: 1.8, x0: 1.2, showInv: true } },
    { label: 'Composizione: sin(x²)', values: { scene: 'compose', exprF: 'x^2', exprG: 'sin(x)', x0: 1.1, showComp: true } },
  ],

  buildPanel(body, api) {
    ensurePanelStyle();
    const getP = () => curParams ?? { scene: 'grapher', exprF: 'x^2 - 2', exprG: 'x', elemType: 'quad', a: 1, b: 1, c: 0, d: 0, x0: 1, y0: 1.5 };
    const setField = (k, v, refit = false) => {
      const p = getP();
      p[k] = v;
      if (curState) curState.xAnim = null;
      if (refit) api.fit();
      api.refresh();
      syncVis();
    };

    const defs = Object.fromEntries(this.params.map(d => [d.key, d]));

    // Pulsante ripristino
    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.className = 'btn reset-params fn-reset-row';
    resetBtn.textContent = 'Ripristina valori dello scenario';
    resetBtn.onclick = () => {
      const p = getP();
      if (p.scene === 'grapher') Object.assign(p, { exprF: 'x^2 - 2', exprG: 'x', x0: 1.0, showZeros: true, showProj: true });
      else if (p.scene === 'elem') Object.assign(p, { elemType: 'quad', a: 1, b: 1, c: 0, d: 0 });
      else if (p.scene === 'inverse') Object.assign(p, { elemType: 'exp', y0: 1.5, x0: 0.6, showInv: true });
      else if (p.scene === 'compose') Object.assign(p, { exprF: 'x^2', exprG: 'sin(x)', x0: 1.1, showComp: true });
      if (curState) curState.xAnim = null;
      api.fit();
      api.refresh();
      syncVis();
    };
    body.appendChild(resetBtn);

    // Scenario
    const sceneEl = api.control(defs.scene, () => getP().scene, v => {
      setField('scene', v, true);
    });
    body.appendChild(sceneEl);

    // Sezione espressioni f(x) e g(x) (grapher & compose)
    const exprBox = document.createElement('div');
    let activeInp = null;
    const fField = buildExprField(exprBox, {
      label: 'f(x)=',
      cls: 'is-f',
      placeholder: 'es. x^2 - 2',
      get: () => getP().exprF,
      set: v => setField('exprF', v),
      onErr: v => {
        const c = compileExpr(v);
        return c.ok ? '' : c.error;
      },
    });
    const gField = buildExprField(exprBox, {
      label: 'g(x)=',
      cls: 'is-g',
      placeholder: 'opzionale, es. x',
      get: () => getP().exprG,
      set: v => setField('exprG', v),
      onErr: v => {
        if (!String(v ?? '').trim()) return '';
        const c = compileExpr(v);
        return c.ok ? '' : c.error;
      },
    });
    activeInp = fField.inp;
    fField.inp.addEventListener('focus', () => { activeInp = fField.inp; });
    gField.inp.addEventListener('focus', () => { activeInp = gField.inp; });

    const chips = document.createElement('div');
    chips.className = 'fn-chips';
    for (const [snip, lab] of QUICK_CHIPS) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'fn-chip';
      b.textContent = lab;
      b.onpointerdown = e => e.preventDefault();
      b.onclick = () => insertAtCursor(activeInp ?? fField.inp, snip);
      chips.appendChild(b);
    }
    const hint = document.createElement('p');
    hint.className = 'fn-hint';
    hint.textContent = 'Moltiplicazione implicita supportata (2x, 3sin(x)). Nessuna eval: calcolo 100% offline.';
    exprBox.append(chips, hint);
    body.appendChild(exprBox);

    // Selettore funzione elementare (elem & inverse)
    const elemEl = api.control(defs.elemType, () => getP().elemType, v => setField('elemType', v, true));
    body.appendChild(elemEl);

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

    const syncVis = () => {
      const p = getP();
      const sc = p.scene;
      exprBox.hidden = !(sc === 'grapher' || sc === 'compose');
      elemEl.hidden = !(sc === 'elem' || sc === 'inverse');
      abcdBox.hidden = sc !== 'elem';
      x0El.hidden = sc === 'elem';
      y0El.hidden = sc !== 'inverse';
      fField.sync();
      gField.sync();
      gField.inp.placeholder = sc === 'compose' ? 'es. sin(x)' : 'opzionale, es. x';
    };

    panelSync = syncVis;
    syncVis();
  },

  view(p) {
    if (p.scene === 'elem' || p.scene === 'inverse') {
      const el = elemObj(p);
      if (p.scene === 'inverse') {
        const v = el.defaultView;
        const lo = Math.min(v.xmin, v.ymin);
        const hi = Math.max(v.xmax, v.ymax);
        return { xmin: lo, xmax: hi, ymin: lo * 0.78, ymax: hi * 0.78 };
      }
      return { ...el.defaultView };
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
    // Animazione fluida di x₀ lungo il dominio quando si preme Play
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
      const el = elemObj(p);
      const y = transformFn(el.fn, p)(x);
      return { t: st.t, fx: Number.isFinite(y) ? y : 0, gx: el.fn(x), hx: 0 };
    }
    if (p.scene === 'inverse') {
      const el = elemObj(p);
      const y = el.fn(x);
      const inv = el.invFn(x);
      return { t: st.t, fx: Number.isFinite(y) ? y : 0, gx: Number.isFinite(inv) ? inv : 0, hx: 0 };
    }
    const cf = getCompiledF(p.exprF);
    const cg = getCompiledG(p.exprG);
    const fx = cf.ok ? cf.fn(x) : NaN;
    const gx = !cg.empty && cg.ok ? cg.fn(x) : NaN;
    const hx = Number.isFinite(fx) && !cg.empty && cg.ok ? cg.fn(fx) : NaN;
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
        { title: 'Composta g(f(x))', series: [{ key: 'hx', label: 'g(f(x))', color: 'friction' }, { key: 'fx', label: 'f(x)', color: 'vel' }] },
        { title: 'Interne f e g', series: [{ key: 'fx', label: 'f(x)', color: 'vel' }, { key: 'gx', label: 'g(x)', color: 'normal' }] },
      ];
    }
    if (p.scene === 'inverse') {
      return [
        { title: 'f(x) e f⁻¹(x)', series: [{ key: 'fx', label: 'f(x)', color: 'vel' }, { key: 'gx', label: 'f⁻¹(x)', color: 'tension' }] },
      ];
    }
    return [
      { title: 'Valori f(x) e g(x)', series: [{ key: 'fx', label: 'f(x)', color: 'vel' }, { key: 'gx', label: 'g(x)', color: 'normal' }] },
    ];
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
    const sig = `${p.scene}|${p.exprF}|${p.exprG}|${p.elemType}`;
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

  formulas(st, p) {
    const x = activeX0(st, p);
    const bounds = curCam?.bounds?.() ?? DEFAULT_VIEWS.grapher;

    if (p.scene === 'elem') {
      const el = elemObj(p);
      const a = p.a ?? 1, b = p.b ?? 1, c = p.c ?? 0, d = p.d ?? 0;
      return [
        { h: 'Trasformazioni del grafico' },
        { key: true, tex: `y = ${Ccol('normal', 'a')}\\,f\\big(${Ccol('vel', 'b')}(x - ${Ccol('acc', 'c')})\\big) + ${Ccol('friction', 'd')}` },
        { key: true, tex: Ccol('vel', transformTex(el, p)) },
        { tex: `${Ccol('normal', `a = ${tn(a, 1)}`)} \\quad ${Ccol('vel', `b = ${tn(b, 1)}`)} \\quad ${Ccol('acc', `c = ${tn(c, 1)}`)} \\quad ${Ccol('friction', `d = ${tn(d, 1)}`)}` },
        { tex: `\\text{Vettore di traslazione: } \\vec{v} = (${tn(c, 1)};\\,${tn(d, 1)})` },
      ];
    }

    if (p.scene === 'inverse') {
      const el = elemObj(p);
      const y0 = p.y0 ?? 1.5;
      const pre = findPreimages(el.fn, y0, bounds.x0, bounds.x1, { max: 12 });
      const col = pre.length >= 2 ? 'weight' : pre.length === 1 ? 'normal' : 'vel';
      const preStr = pre.length === 0
        ? '\\text{nessuna}'
        : pre.slice(0, 4).map(v => tn(v, 2)).join(',\\; ') + (pre.length > 4 ? ',\\,\\ldots' : '');
      const fx = el.fn(x);
      return [
        { h: 'Iniettività e funzione inversa' },
        { key: true, tex: `${Ccol('vel', `f(x) = ${el.shortTex}`)} \\qquad ${Ccol('tension', `f^{-1}(x) = ${el.invTex}`)}` },
        { key: true, tex: `f(x) = ${tn(y0, 2)} \\Longrightarrow x = ${Ccol(col, preStr)}` },
        { tex: pre.length >= 2
          ? Ccol('weight', `\\text{${pre.length} controimmagini: non iniettiva su } \\mathbb{R}`)
          : pre.length === 1
            ? Ccol('normal', '\\text{1 controimmagine: iniettiva qui}')
            : '\\text{Nessuna controimmagine nel piano visibile}' },
        { tex: Number.isFinite(fx)
          ? `(${tn(x, 2)};\\,${tn(fx, 2)}) \\leftrightarrow (${tn(fx, 2)};\\,${tn(x, 2)})`
          : `\\text{Punto } x_0 = ${tn(x, 2)} \\text{ fuori dominio}` },
      ];
    }

    if (p.scene === 'compose') {
      const cf = getCompiledF(p.exprF);
      const cg = getCompiledG(p.exprG);
      const y1 = cf.ok ? cf.fn(x) : NaN;
      const y2 = Number.isFinite(y1) && cg.ok ? cg.fn(y1) : NaN;
      const chain = Number.isFinite(y2)
        ? `${Ccol('acc', tn(x, 2))} \\to ${Ccol('vel', tn(y1, 2))} \\to ${Ccol('friction', tn(y2, 2))}`
        : Number.isFinite(y1)
          ? `${Ccol('acc', tn(x, 2))} \\to ${Ccol('vel', tn(y1, 2))} \\to \\text{n.d.}`
          : `${Ccol('acc', tn(x, 2))} \\to \\text{n.d.}`;
      return [
        { h: 'Composizione g∘f' },
        { key: true, tex: `h(x) = (g \\circ f)(x) = g(f(x))` },
        { key: true, tex: chain },
        { tex: `${Ccol('vel', `f(x) = ${cf.ok ? exprToTex(p.exprF) : '\\text{errore}'}`)}` },
        { tex: `${Ccol('normal', `g(x) = ${cg.ok ? exprToTex(p.exprG) : '\\text{errore}'}`)}` },
      ];
    }

    // grapher
    const cf = getCompiledF(p.exprF);
    const cg = getCompiledG(p.exprG);
    const hasG = !cg.empty && cg.ok;
    const fx = cf.ok ? cf.fn(x) : NaN;
    const roots = cf.ok ? findRoots(cf.fn, bounds.x0, bounds.x1, { max: 8 }) : [];
    const inters = cf.ok && hasG ? findIntersections(cf.fn, cg.fn, bounds.x0, bounds.x1, { max: 6 }) : [];
    const rTex = roots.length ? roots.slice(0, 5).map(v => tn(v, 2)).join(',\\; ') + (roots.length > 5 ? ',\\ldots' : '') : '\\text{nessuno nel piano}';
    const iTex = inters.length ? inters.slice(0, 3).map(q => coordLabel(q.x, q.y, 2)).join(',\\; ') + (inters.length > 3 ? ',\\ldots' : '') : '\\text{nessuna nel piano}';

    const lines = [
      { h: 'Graficatore libero' },
      { key: true, tex: cf.ok ? Ccol('vel', `f(x) = ${exprToTex(p.exprF)}`) : Ccol('weight', '\\text{f(x): sintassi non valida}') },
      { key: true, tex: Number.isFinite(fx) ? `f(${tn(x, 2)}) = ${Ccol('vel', tn(fx, 3))}` : `f(${tn(x, 2)}) \\text{ non definito}` },
    ];
    if (hasG) lines.push({ key: true, tex: Ccol('normal', `g(x) = ${exprToTex(p.exprG)}`) });
    lines.push({ tex: `\\text{Zeri } f(x)=0:\\; ${Ccol('acc', rTex)}` });
    if (hasG) lines.push({ tex: `\\text{Inters. } f=g:\\; ${Ccol('weight', iTex)}` });
    return lines;
  },

  derivation(p) {
    if (p.scene === 'elem') {
      const res = 'y = f(x - c)';
      return {
        id: 'trans_shift',
        title: 'Perché f(x − c) trasla verso destra?',
        steps: [
          { tex: 'y = f(x)', note: 'Supponiamo che la curva base passi per (0, f(0))' },
          { tex: 'u = x - c', note: 'Sostituiamo x con x − c nell’argomento di f' },
          { tex: 'u = 0 \\Leftrightarrow x = c', note: 'Per ritrovare lo stesso valore f(0) serve x = c' },
          { tex: res, note: 'Se c > 0 il grafico si sposta di c unità verso destra' },
          { box: res, note: 'Analogamente y − d = f(x − c) sposta il grafico del vettore (c; d)' },
        ],
      };
    }

    if (p.scene === 'inverse') {
      const res = '(x, y) \\leftrightarrow (y, x)';
      return {
        id: 'inv_sym',
        title: 'Simmetria della funzione inversa',
        steps: [
          { tex: 'y = f(x)', note: 'Un punto (x, y) appartiene al grafico di f' },
          { tex: 'x = f^{-1}(y)', note: 'Se f è biiettiva applichiamo l’inversa a entrambi i membri' },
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
          { box: res, note: 'La bisettrice y = x riporta l’uscita y₁ sull’asse delle ascisse' },
        ],
      };
    }

    // grapher
    const res = 'f(x) - g(x) = 0';
    return {
      id: 'inter_zero',
      title: 'Zeri e intersezioni col metodo di bisezione',
      steps: [
        { tex: 'f(x) = g(x)', note: 'Cerchiamo le ascisse dei punti comuni tra i due grafici' },
        { tex: res, note: 'Riduciamo il problema alla ricerca degli zeri di h(x) = f(x) − g(x)' },
        { tex: 'h(a) \\cdot h(b) < 0', note: 'Teorema degli zeri: se h è continua e cambia segno su [a, b]…' },
        { tex: 'm = \\frac{a + b}{2}', note: '…dimezziamo l’intervallo conservando la metà col cambio di segno' },
        { box: res, note: 'Dopo 40 iterazioni l’errore scende sotto 10⁻¹¹' },
      ],
    };
  },

  lesson: {
    base: { scene: 'grapher', exprF: 'x^2 - 2', exprG: 'x', x0: 1.0, showZeros: true, showProj: true },
    steps: [
      { title: 'Graficatore libero e intersezioni',
        say: 'In questo scenario $[vel f(x)]$ e $[normal g(x)]$ sono disegnate dal motore offline: i pallini dorati sono gli zeri $f(x)=0$, i pallini rossi le intersezioni $f(x)=g(x)$.' },
      { title: 'Trasla la parabola a destra', set: { scene: 'elem', elemType: 'quad', a: 1, b: 1, c: 0, d: 0 },
        say: 'In $y = a\\,f(b(x - c)) + d$, il parametro $[acc c]$ sposta il grafico lungo l’asse $x$.',
        goal: { ask: 'Prova tu: trascina il vertice giallo (o lo slider $c$) fino a $c \\ge 2$.', only: ['c'], test: p => p.c >= 1.95,
          ok: 'Perfetto! Con $c = 2$ la parabola diventa $(x - 2)^2$: il vertice si è spostato di $2$ unità a destra.' } },
      { title: 'Test della retta orizzontale', derive: 'inv_sym', set: { scene: 'inverse', elemType: 'quad', y0: -0.8, x0: 1.2, showInv: true },
        say: 'Una funzione è iniettiva se ogni retta orizzontale $y = y_0$ incontra il grafico al massimo una volta. Ora la retta non incontra $x^2$.',
        goal: { ask: 'Prova tu: trascina la retta orizzontale sopra l’asse $x$ ($y_0 \\ge 0{,}5$) per trovare 2 controimmagini.', only: ['y0'], test: p => p.y0 >= 0.5,
          ok: 'Esatto! Per $y_0 > 0$ ci sono due controimmagini $\\pm\\sqrt{y_0}$, quindi $x^2$ non è iniettiva su $\\mathbb{R}$: serve restringerla a $x \\ge 0$.' } },
      { title: 'Esponenziale e logaritmo', set: { scene: 'inverse', elemType: 'exp', y0: 1.5, x0: 0.6, showInv: true },
        say: 'La funzione $e^x$ è strettamente crescente su tutto $\\mathbb{R}$: la sua inversa $\\ln x$ è il riflesso esatto rispetto alla bisettrice $y = x$.' },
      { title: 'Composizione g(f(x))', play: true, set: { scene: 'compose', exprF: 'x^2', exprG: 'sin(x)', x0: 1.1, showComp: true },
        say: 'Premi Play per seguire le 3 frecce: da $x_0$ si sale a $[vel f(x_0)]$, si rimbalza sulla bisettrice $y = x$ e si entra in $[normal g]$ ottenendo la curva oro $[friction g(f(x))]$.' },
    ],
  },

  theory: `
<h2>Funzioni, trasformazioni e composizione (Cap. 3–4)</h2>
<p>Una <b>funzione</b> $f : D \\to \\mathbb{R}$ associa a ogni elemento $x \\in D$ (il <i>dominio</i>) uno e un solo numero reale $y = f(x)$ (l'<i>immagine</i>).</p>

<h3>Trasformazioni elementari del grafico</h3>
<div class="box">$$y = a\\,f\\big(b(x - c)\\big) + d$$
<ul>
  <li><b>$c$:</b> traslazione orizzontale ($c &gt; 0$ verso destra).</li>
  <li><b>$d$:</b> traslazione verticale ($d &gt; 0$ verso l'alto).</li>
  <li><b>$a$:</b> dilatazione verticale (e ribaltamento rispetto all'asse $x$ se $a &lt; 0$).</li>
  <li><b>$b$:</b> compressione orizzontale di fattore $1/|b|$ (e simmetria rispetto all'asse $y$ se $b &lt; 0$).</li>
</ul></div>

<h3>Iniettività e funzione inversa</h3>
<p>Una funzione è <b>iniettiva</b> se $f(x_1) = f(x_2) \\implies x_1 = x_2$, cioè se ogni retta orizzontale $y = y_0$ interseca il grafico in <i>al più un punto</i>. In tal caso esiste la funzione inversa $f^{-1}$, il cui grafico è simmetrico di quello di $f$ rispetto alla bisettrice $y = x$.</p>

<h3>Composizione di funzioni</h3>
<p>Date $f$ e $g$, la funzione composta $(g \\circ f)(x) = g(f(x))$ è definita per le $x \\in D_f$ tali che $f(x) \\in D_g$. In generale la composizione non è commutativa ($g \\circ f \\neq f \\circ g$).</p>

<h3>Esercizi</h3>
<details><summary>1. Trova le intersezioni tra $f(x) = x^2 - 2$ e $g(x) = x$.</summary>
<p>Si risolve $x^2 - 2 = x \\implies x^2 - x - 2 = 0 \\implies (x - 2)(x + 1) = 0$. I punti sono $(-1;\\,-1)$ e $(2;\\,2)$.</p></details>
<details><summary>2. Perché $f(x) = x^2$ non ammette inversa su $\\mathbb{R}$, ma sì su $[0, +\\infty)$?</summary>
<p>Perché per ogni $y_0 &gt; 0$ l'equazione $x^2 = y_0$ ha due soluzioni opposte $\\pm\\sqrt{y_0}$, violando l'iniettività. Restringendo il dominio a $[0, +\\infty)$, l'inversa è $f^{-1}(x) = \\sqrt{x}$.</p></details>
<details><summary>3. Determina il dominio di $h(x) = \\ln(x^2 - 1)$ vista come composizione $g(f(x))$.</summary>
<p>Con $f(x) = x^2 - 1$ (definita su $\\mathbb{R}$) e $g(u) = \\ln u$ (definita per $u &gt; 0$), occorre $x^2 - 1 &gt; 0$, quindi $x &lt; -1$ oppure $x &gt; 1$.</p></details>
`,
};
