import { clamp, deg, niceStep, tn } from '../core/math.js';
import { tex, texBox, arrowS, chargeDisk, drawPlaneAxes, mixHex, flatFill, isAxesShown, reducedMotion } from '../core/manim.js';
import { uq, unitView } from '../core/units.js';
import { Stage, arrowPx, arrowMag, brace, rate01, symVal, CT } from '../core/annot.js';
import { camera3d, background3d, orbit3d, axes3d, prism, sphere } from '../core/view3d.js';
import * as m3 from '../core/manim3d.js';
import { space3d } from '../core/space3d.js';
import { keyRoom } from '../core/keyroom.js';
import {
  SEL_L, SEL_H, SLIT_H, PARAMS, PRESETS, GRAPHS, THEORY,
  particleOf, timeUnitOf, timeScale, fieldAt, lorentzForces, analytics, fmtCmTeX,
  init, step, done, snapshot, stateAt, resumeFrom, sample, formulas, retune, setBase, baseKey,
} from './lorentz-phys.js';

const stage = new Stage();
const V0_CFG = { min: 42, max: 140 };
const V_CFG = { min: 36, max: 118 };
const F_CFG = { min: 32, max: 108 };
const Z_APP = 3.2;     // semiprofondità in z dell'apparato 3D (cm)
const PLATE_T = 0.48;  // spessore delle armature del selettore (cm)
const WALL_T = 0.42;   // spessore dello schermo con fenditura (cm)

let CAM = null;
let SC = 25;
let bLinesKey = '', bLinesCache = [];

const ptOf = q => (Array.isArray(q) ? [q[0] ?? 0, q[1] ?? 0, q[2] ?? 0] : [q?.x ?? 0, q?.y ?? 0, q?.z ?? 0]);
const paramDef = key => PARAMS.find(d => d.key === key);
const resolveCol = (P, M, k) => M.vec?.[k] ?? M[k] ?? M.body?.[k] ?? P.col(k);
const stepDec = stepVal => Math.max(0, Math.min(10, (String(stepVal ?? 1).split('.')[1] || '').length + 1));

function snapToDef(val, def) {
  if (!def) return val;
  const lo = def.min ?? -Infinity, hi = def.max ?? Infinity;
  if (!(def.step > 0)) return clamp(val, lo, hi);
  const v = Math.round(val / def.step) * def.step;
  return clamp(+v.toFixed(stepDec(def.step)), lo, hi);
}

function v0Range(p) {
  const def = paramDef('v0') ?? { min: 0, max: 1e7, step: 1e4 };
  const maxV = def.max ?? 1e7;
  const qMax = init({ ...p, v0: maxV });
  const maxMs = Math.max(Math.hypot(qMax.vx, qMax.vy, qMax.vz), 1);
  return { def, maxV, maxMs };
}

// Elica: la camera guarda di fianco, con il campo B che corre da sinistra a destra, e tutti i giri stanno nel quadro.
const HYAW = 70 * deg, HPIT = 16 * deg;
const isHelix = p => p.show3d && p.region === 'all' && Math.abs(p.vz) > 1e-6 && !p.E && !!p.B;
const helixSpan = (p, an) => an.pitch_cm * (p.cycles ?? 3);
const helixFits = (p, an) => isHelix(p) && Number.isFinite(an.pitch_cm) && Math.abs(helixSpan(p, an)) < 12 * an.R_cm;

// Isotopo di confronto nello spettrometro: 2 u più leggero, stessa carica e stessa velocità (il selettore lascia passare solo quella).
function isotope(p, an, s) {
  if (p.region !== 'spectrometer' || p.particle !== 'custom' || !(p.mA > 2.5) || !p.B || !an.centerCm) return null;
  if (p.theta || p.vz || Math.abs(p.v0 - p.E / p.B) > 0.011 * p.v0) return null;
  const R = an.R_cm * (p.mA - 2) / p.mA, dir = Math.sign(ptOf(an.centerCm)[1]) || -1, v = p.v0 * 1e8;   // cm/s
  const t = (s.tSec ?? 0) + ptOf(an.startCm ?? [-SEL_L, 0, 0])[0] / v, a = clamp(v * t / R, 0, Math.PI);
  const at = u => [R * Math.sin(u), dir * R * (1 - Math.cos(u))];
  return { R, dir, a, in: t < 0, at, m: p.mA - 2, landed: a >= Math.PI - 1e-6 };
}
function drawIsotope(P, S, M, p, an, s) {
  const q = isotope(p, an, s);
  if (!q) return;
  const col = M.vec.acc, name = m => `${tn(m, Number.isInteger(m) ? 0 : 1)}\\ \\mathrm{u}`, g = S.grow('iso', 0.8), path = b => Array.from({ length: 61 }, (_, i) => q.at(b * i / 60));
  P.line(path(Math.PI), { color: col, width: 1.3, dash: [5, 5], alpha: 0.5 * g });
  if (!q.in && q.a > 0.01) P.line(path(q.a), { color: col, width: 2.4, alpha: 0.9 * g });
  if (!q.in) {
    const [x, y] = P.S(...q.at(q.a));
    chargeDisk(P.ctx, x, y, 9, 1, { ...M, pos: col }, false);
    const [ox, oy] = P.S(0, q.dir * q.R), d = Math.hypot(ox - x, oy - y) || 1;   // il nome sta verso il centro della curva
    if (!q.landed) tex(P, x + (ox - x) / d * 28, y + (oy - y) / d * 28, name(q.m), { size: 14, color: col, halo: M.bg, alpha: g });
    if (!s.hit) { const [a, b] = P.S(s.x, s.y); tex(P, a + 30, b + 16, name(p.mA), { size: 14, color: M.vec.weight, halo: M.bg, alpha: g }); }
  }
  // Punti d'arrivo sul rivelatore.
  for (const [R, m, c, on] of [[q.R, q.m, col, q.landed], [an.R_cm, p.mA, M.vec.weight, !!s.hit]]) {
    if (!on) continue;
    const [x, y] = P.S(0, q.dir * 2 * R);
    P.ctx.save(); P.ctx.strokeStyle = c; P.ctx.lineWidth = 4; P.ctx.lineCap = 'round'; P.ctx.beginPath(); P.ctx.moveTo(x - 9, y); P.ctx.lineTo(x + 9, y); P.ctx.stroke(); P.ctx.restore();
    const lb = texBox(P, name(m), 15), ly = y + (m === q.m ? -9 : 10);
    P.ctx.save(); P.ctx.globalAlpha = 0.85; P.ctx.fillStyle = M.bg; P.ctx.fillRect(x + 14, ly - 9, lb.w + 8, 18); P.ctx.restore();
    tex(P, x + 18, ly, name(m), { size: 15, color: c, halo: M.bg, align: 'left', alpha: 0.95 });
  }
  const [rx, ry] = P.S(-WALL_T, q.dir * (2 * an.R_cm + 1.6));
  tex(P, rx - 8, ry, '\\text{rivelatore}', { size: 14, color: M.muted, halo: M.bg, align: 'right', alpha: g });
}

function viewBox(p) {
  const an = analytics(p);
  if (helixFits(p, an) && an.centerCm) {
    // Centro del quadro a metà dell'elica (cz); mezza larghezza e mezza altezza del cilindro proiettato, più il margine per la prospettiva.
    const [cx, cy] = ptOf(an.centerCm), Z = helixSpan(p, an), R = an.R_cm;
    const w = 1.3 * (Math.abs(Z) / 2 * Math.sin(HYAW) + R * Math.cos(HYAW)), h = R * Math.cos(HPIT) + Math.abs(Z) / 2 * Math.cos(HYAW) * Math.sin(HPIT);
    return { xmin: cx - w, xmax: cx + w, ymin: cy - 1.7 * h, ymax: cy + 2.1 * h, cz: Z / 2 };
  }
  const [sx, sy] = ptOf(an.startCm ?? [0, 0, 0]);
  const hasR = Number.isFinite(an.R_cm) && an.R_cm > 0;
  const Rcap = hasR ? Math.min(an.R_cm, 42) : 0;
  const center = an.centerCm ? ptOf(an.centerCm) : null;

  if (p.region === 'spectrometer') {
    let xmin = Math.min(-SEL_L - 2.5, sx - 2.5);
    let xmax = 12;
    let ymin = -SEL_H - 3.6;
    let ymax = SEL_H + 3.6;
    if (hasR) {
      const fSlit = lorentzForces(1, 0, 0, 0.5, 0, 0, p);
      const dirY = center && Math.abs(center[1]) > 1e-6
        ? Math.sign(center[1])
        : (Math.sign(fSlit.FB[1]) || 1);
      const cx = center && Number.isFinite(center[0]) ? clamp(center[0], -4, 4) : 0;
      const cy = center && Number.isFinite(center[1]) ? clamp(center[1], -42, 42) : dirY * Rcap;
      xmax = Math.max(xmax, cx + Rcap + 3.5);
      ymin = Math.min(ymin, Math.min(0, cy - Rcap) - 3.0);
      ymax = Math.max(ymax, Math.max(0, cy + Rcap) + 3.0);
    }
    if (p.show3d) {
      xmin -= 2.5; xmax += 2.5; ymin -= 2; ymax += 2;
    }
    return { xmin, xmax, ymin, ymax };
  }

  if (p.region === 'half') {
    let xmin = Math.min(sx - 3, -6);
    let xmax = Math.max(sx + 16, 14);
    let ymin = -9;
    let ymax = 9;
    if (hasR && center) {
      const dx = center[0] - sx, dy = center[1] - sy, d = Math.hypot(dx, dy) || 1;
      const scale = d > 42 ? 42 / d : 1;
      const cx = sx + dx * scale, cy = sy + dy * scale;
      xmax = Math.max(xmax, cx + Rcap + 3.5);
      ymin = Math.min(ymin, cy - Rcap - 2.5);
      ymax = Math.max(ymax, cy + Rcap + 2.5);
    }
    return { xmin, xmax, ymin, ymax };
  }

  // Regime 'all': campo uniforme in tutto lo spazio.
  if (hasR && center && an.R_cm <= 48) {
    const [cx, cy] = center;
    const hasE = Math.abs(fieldAt(sx, sy, 0, p).Ey) > 1e-6;
    const pad = Math.max(Rcap * 0.35, hasE ? 3 : 1e-5);
    let x0 = Math.min(sx, cx - Rcap) - pad, x1 = Math.max(sx, cx + Rcap) + pad;
    let y0 = Math.min(sy, cy - Rcap) - pad, y1 = Math.max(sy, cy + Rcap) + pad;
    if (p.show3d && Number.isFinite(an.pitch_cm) && Math.abs(an.pitch_cm) > 1e-5) {
      // Inquadratura iniziale sul primo giro (~1,3 giri): la camera segue poi l'elica in pan3d.
      const zSpan = clamp(an.pitch_cm * Math.min(p.cycles ?? 3, 1.3), -22, 22);
      const dx = zSpan * Math.sin(-34 * deg), dy = -zSpan * Math.cos(-34 * deg) * Math.sin(22 * deg);
      x0 = Math.min(x0, cx - Rcap + dx - pad);
      x1 = Math.max(x1, cx + Rcap + dx + pad);
      y0 = Math.min(y0, cy - Rcap + dy - pad);
      y1 = Math.max(y1, cy + Rcap + dy + pad);
    }
    const minSpan = hasE ? 12 : Math.max(Rcap * 2.8, 1e-5);
    const w = Math.max(minSpan, x1 - x0), h = Math.max(minSpan, y1 - y0);
    const mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
    const drift = hasE ? Math.max(w, 2.2 * Rcap) : w;
    return { xmin: mx - drift / 2, xmax: mx + drift / 2, ymin: my - h / 2, ymax: my + h / 2 };
  }
  return { xmin: sx - 8, xmax: sx + 20, ymin: sy - 11, ymax: sy + 11 };
}

// Etichette dei vettori con posizionamento anti-sovrapposizione (modello circular.js).
function labeler(S, P) {
  const placed = [];
  const hits = (x, y, hw, hh) => placed.some(r => Math.abs(r.x - x) < r.hw + hw && Math.abs(r.y - y) < r.hh + hh);
  const put = (a2d, b2d, src, color, key, { clear = 0, delay = 0, alpha = 1, side = null, at = 0.6 } = {}) => {
    if (S.snap) return;
    const la = alpha * rate01(S.grow('arr:' + key, 0.6, delay));
    const [a, b] = P.S(a2d[0], a2d[1]), [c, d] = P.S(b2d[0], b2d[1]), L = Math.hypot(c - a, d - b);
    if (la <= 0.01 || L <= 16) return;
    // Freccia del tutto fuori dall'area libera: niente etichetta (finirebbe schiacciata contro il bordo).
    const pad0 = P.cam.padFn?.() ?? { top: 70, right: 20, bottom: 20, left: 20 };
    const out = (u, v) => u < pad0.left || u > P.cam.w - pad0.right || v < pad0.top || v > P.cam.h - pad0.bottom;
    if (out(a, b) && out(c, d)) return;
    const ux = (c - a) / L, uy = (d - b) / L, B = texBox(P, src, 17);
    const hw = B.w / 2 + 3, hh = (B.bot - B.top) / 2 + 2;
    let x, y;
    if (side) {
      let nx = -uy, ny = ux;
      if (nx * side[0] + ny * side[1] < 0) { nx = -nx; ny = -ny; }
      const off = 10 + Math.abs(nx) * hw + Math.abs(ny) * hh;
      x = a + (c - a) * (L < 44 ? 1 : at) + nx * off;
      y = b + (d - b) * (L < 44 ? 1 : at) + ny * off;
    } else {
      const dd = clear + 8 + Math.abs(ux) * hw + Math.abs(uy) * hh;
      x = c + ux * dd;
      y = d + uy * dd;
    }
    // Prima si porta l'etichetta dentro l'area libera (tra barra, ispettore, quickbar e moviola),
    // poi si cerca un posto libero: così due etichette spinte contro lo stesso bordo non si toccano.
    const pad = P.cam.padFn?.() ?? { top: 70, right: 20, bottom: 20, left: 20 };
    const cx = v => clamp(v, pad.left + hw + 4, P.cam.w - pad.right - hw - 4);
    const cy = v => clamp(v, pad.top + hh + 4, P.cam.h - pad.bottom - hh - 4);
    x = cx(x); y = cy(y);
    search: if (hits(x, y, hw, hh)) {
      for (let k = 1; k <= 8; k++) {
        for (const [px, py] of [[-uy, ux], [uy, -ux], [ux, uy], [-ux, -uy], [0, -1], [0, 1], [1, 0], [-1, 0]]) {
          const qx = cx(x + px * k * 11), qy = cy(y + py * k * 11);
          if (!hits(qx, qy, hw, hh)) { x = qx; y = qy; break search; }
        }
      }
    }
    placed.push({ x, y, hw, hh });
    tex(P, x, y - (B.top + B.bot) / 2, src, { size: 17, color: resolveCol(P, S.M, color), halo: S.M.bg, alpha: la });
  };
  put.blockS = (a, b, rx, ry = rx) => placed.push({ x: a, y: b, hw: rx, hh: ry });
  put.hits = hits;
  put.block = (pt2d, r) => { const [a, b] = P.S(pt2d[0], pt2d[1]); put.blockS(a, b, r); };
  return put;
}

function drawBSymbol2D(ctx, sx, sy, sign, color, alpha) {
  const r = 7;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = ctx.fillStyle = color;
  ctx.lineWidth = 1.45;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(sx, sy, r, 0, Math.PI * 2);
  ctx.stroke();
  if (sign > 0) {
    ctx.beginPath();
    ctx.arc(sx, sy, 2.2, 0, Math.PI * 2);
    ctx.fill();
  } else {
    const q = r * 0.52;
    ctx.beginPath();
    ctx.moveTo(sx - q, sy - q); ctx.lineTo(sx + q, sy + q);
    ctx.moveTo(sx - q, sy + q); ctx.lineTo(sx + q, sy - q);
    ctx.stroke();
  }
  ctx.restore();
}

function drawFields2D(P, M, p, fade, ui) {
  if (!p.showFields || fade <= 0.01) return;
  const { ctx, cam } = P, sc = cam.scale;
  const { x0, y0, x1, y1 } = cam.bounds();
  const pad = cam.padFn?.() ?? { top: 70, right: 20, bottom: 20, left: 20 };
  const inSafe = (sx, sy) => sx > pad.left + 28 && sx < cam.w - pad.right - 44 && sy > pad.top + 28 && sy < cam.h - pad.bottom - 36;
  const bCol = M.vec.B, eCol = M.field;

  if (p.region === 'spectrometer') {
    const fSel = fieldAt(-SEL_L / 2, 0, 0, p);
    // Campo E verticale tra le armature del selettore.
    if (Math.hypot(fSel.Ex, fSel.Ey) > 1e-9) {
      const sy = Math.sign(fSel.Ey) || 1;
      const hSpan = SEL_H * 0.72;
      for (const frac of [0.14, 0.32, 0.5, 0.68, 0.86]) {
        const x = -SEL_L * (1 - frac);
        const [a, b] = P.S(x, -sy * hSpan), [c, d] = P.S(x, sy * hSpan);
        arrowS(ctx, a, b, c, d, eCol, { width: 1.8, tip: 8, alpha: 0.62 * fade });
      }
      if (!ui.snapshot) {
        const [lx, ly] = P.S(-SEL_L * 0.41, SEL_H * 0.25);
        tex(P, lx, ly, '\\vec E', { size: 15, color: eCol, halo: M.bg, alpha: 0.9 * fade });
      }
    }
    // Campo B nel selettore (sfalsato rispetto alle frecce di E).
    if (Math.abs(fSel.Bz) > 1e-12) {
      for (const frac of [0.23, 0.41, 0.59, 0.77]) {
        for (const y of [-SEL_H * 0.52, SEL_H * 0.52]) {
          const [sx, sy] = P.S(-SEL_L * (1 - frac), y);
          drawBSymbol2D(ctx, sx, sy, Math.sign(fSel.Bz), bCol, 0.56 * fade);
        }
      }
    }
    // Campo B nella camera (x > 0), centrato nelle celle della griglia.
    const step = niceStep(72 / sc);
    const k0 = Math.max(0, Math.floor(x0 / step)), k1 = Math.ceil(x1 / step);
    const j0 = Math.floor(y0 / step), j1 = Math.ceil(y1 / step);
    let bTag = null;
    for (let k = k0; k <= k1; k++) {
      const x = (k + 0.5) * step;
      if (x < 0.3 || x > x1) continue;
      for (let j = j0; j <= j1; j++) {
        const y = (j + 0.5) * step;
        if (y < y0 || y > y1) continue;
        const f = fieldAt(x, y, 0, p);
        if (Math.abs(f.Bz) <= 1e-12) continue;
        const [sx, sy] = P.S(x, y);
        drawBSymbol2D(ctx, sx, sy, Math.sign(f.Bz), bCol, 0.5 * fade * keyRoom.fade(P, sx, sy));
        if (!ui.snapshot && inSafe(sx, sy) && (!bTag || sy < bTag[1] + 2)) bTag = [sx, sy];
      }
    }
    if (bTag && !ui.snapshot) {
      tex(P, bTag[0] + 18, bTag[1] - 10, '\\vec B', { size: 15, color: bCol, halo: M.bg, alpha: 0.85 * fade });
    }
    return;
  }

  // Regimi 'all' e 'half': simboli centrati nelle celle della griglia per non toccare gli assi.
  const step = niceStep(74 / sc);
  const k0 = p.region === 'half' ? Math.max(0, Math.floor(Math.max(0, x0) / step)) : Math.floor(x0 / step);
  const k1 = Math.ceil(x1 / step);
  const j0 = Math.floor(y0 / step), j1 = Math.ceil(y1 / step);
  const eLen = Math.min(34, 0.44 * step * sc);
  const fSample = fieldAt(p.region === 'half' ? 2 : 0, 0, 0, p);
  const hasBoth = Math.abs(fSample.Bz) > 1e-12 && Math.hypot(fSample.Ex, fSample.Ey) > 1e-9;
  let bTag = null, eTag = null;

  for (let k = k0; k <= k1; k++) {
    for (let j = j0; j <= j1; j++) {
      const y = (j + 0.5) * step;
      if (y < y0 || y > y1) continue;
      const bx = (k + (hasBoth ? 0.28 : 0.5)) * step;
      if (bx >= x0 && bx <= x1 && (p.region !== 'half' || bx >= 0.25)) {
        const f = fieldAt(bx, y, 0, p);
        if (Math.abs(f.Bz) > 1e-12) {
          const [sx, sy] = P.S(bx, y);
          drawBSymbol2D(ctx, sx, sy, Math.sign(f.Bz), bCol, 0.5 * fade * keyRoom.fade(P, sx, sy));
          if (!ui.snapshot && inSafe(sx, sy) && (!bTag || sy < bTag[1] + 2)) bTag = [sx, sy];
        }
      }
      const ex = (k + (hasBoth ? 0.72 : 0.5)) * step;
      if (ex >= x0 && ex <= x1 && (p.region !== 'half' || ex >= 0.25)) {
        const fe = fieldAt(ex, y, 0, p), em = Math.hypot(fe.Ex, fe.Ey);
        if (em > 1e-9) {
          const [cx, cy] = P.S(ex, y);
          const dx = (fe.Ex / em) * eLen * 0.5, dy = -(fe.Ey / em) * eLen * 0.5;
          arrowS(ctx, cx - dx, cy - dy, cx + dx, cy + dy, eCol, { width: 1.7, tip: 7.5, alpha: 0.58 * fade * keyRoom.fade(P, cx, cy) });
          if (!ui.snapshot && inSafe(cx, cy) && (!eTag || cy < eTag[1] + 2)) eTag = [cx, cy];
        }
      }
    }
  }
  if (bTag && !ui.snapshot) tex(P, bTag[0] + 16, bTag[1] - 11, '\\vec B', { size: 15, color: bCol, halo: M.bg, alpha: 0.85 * fade });
  if (eTag && !ui.snapshot) tex(P, eTag[0] + 15, eTag[1], '\\vec E', { size: 15, color: eCol, halo: M.bg, alpha: 0.85 * fade });
}

function drawFields3D(P, V, M, p, vbox, fade, ui, lab, s) {
  if (!p.showFields || fade <= 0.01) return;
  const bCol = M.vec.B, eCol = M.field;
  const cam = P.cam, sc = cam.scale;
  const span = Math.max(vbox.xmax - vbox.xmin, vbox.ymax - vbox.ymin, 1e-5);
  const pad = cam.padFn?.() ?? { top: 70, right: 20, bottom: 20, left: 20 };
  const hasKp = typeof document !== 'undefined' && document.body.classList.contains('has-kp');

  // Fascio di campo esteso su tutto il quadro visibile allo zoom corrente, lontano da barra, ispettore e moviola.
  const sMinX = pad.left + 24, sMaxX = cam.w - pad.right - 24;
  const sMinY = pad.top + (hasKp ? 50 : 34), sMaxY = cam.h - pad.bottom - 34;
  const safeTopAt = sx => (hasKp && sx < 520 ? Math.max(sMinY, pad.top + 56) : sMinY);

  const D = V.dist0(), rV = V.r, uV = V.u, fV = V.f;
  const [px0, py0, sx0, sy0] = V.focusPt();
  const pz0 = cam.cz || 0;
  const dMin = 0.62 * D, dMax = 1.56 * D;
  const depthCam = q => D - ((q[0] - px0) * fV[0] + (q[1] - py0) * fV[1] + (q[2] - pz0) * fV[2]);
  const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

  // Ritaglio proiettivo esatto sul tronco di piramide visibile: impone d ∈ [0.62*D, 1.56*D]
  // e mantiene sia la coda sia la punta finale dentro [sMinX..sMaxX] × [sMinY..sMaxY].
  const kL = (sMinX - sx0) / (D * sc), kR = (sMaxX - sx0) / (D * sc);
  const kB = (sy0 - sMaxY) / (D * sc), kT = (sy0 - sMinY) / (D * sc);
  const clipFrustumSafe = (a, b) => {
    const viewCoords = q => {
      const dx = q[0] - px0, dy = q[1] - py0, dz = q[2] - pz0;
      return [
        dx * rV[0] + dy * rV[1] + dz * rV[2],
        dx * uV[0] + dy * uV[1] + dz * uV[2],
        D - (dx * fV[0] + dy * fV[1] + dz * fV[2]),
      ];
    };
    const [vx0, vy0, d0] = viewCoords(a), [vx1, vy1, d1] = viewCoords(b);
    let t0 = 0, t1 = 1;
    const clipPlane = (g0, g1) => {
      const dg = g1 - g0;
      if (Math.abs(dg) < 1e-9) return g0 >= 0;
      const t = -g0 / dg;
      if (dg > 0) { if (t > t1) return false; if (t > t0) t0 = t; }
      else { if (t < t0) return false; if (t < t1) t1 = t; }
      return true;
    };
    if (!clipPlane(d0 - dMin, d1 - dMin) ||
        !clipPlane(dMax - d0, dMax - d1) ||
        !clipPlane(vx0 - kL * d0, vx1 - kL * d1) ||
        !clipPlane(kR * d0 - vx0, kR * d1 - vx1) ||
        !clipPlane(vy0 - kB * d0, vy1 - kB * d1) ||
        !clipPlane(kT * d0 - vy0, kT * d1 - vy1)) return null;
    if (t1 <= t0 + 1e-4) return null;
    return [lerp3(a, b, t0), lerp3(a, b, t1), t0, t1];
  };

  // Inviluppo mondo esatto degli 8 vertici del frustum visibile a qualsiasi yaw, pitch, pan e zoom.
  let fX0 = Infinity, fX1 = -Infinity, fY0 = Infinity, fY1 = -Infinity, fZ0 = Infinity, fZ1 = -Infinity;
  for (const kx of [kL, kR]) {
    for (const ky of [kB, kT]) {
      for (const d of [dMin, dMax]) {
        const vx = kx * d, vy = ky * d, vz = D - d;
        const wx = px0 + vx * rV[0] + vy * uV[0] + vz * fV[0];
        const wy = py0 + vx * rV[1] + vy * uV[1] + vz * fV[1];
        const wz = pz0 + vx * rV[2] + vy * uV[2] + vz * fV[2];
        if (wx < fX0) fX0 = wx; if (wx > fX1) fX1 = wx;
        if (wy < fY0) fY0 = wy; if (wy > fY1) fY1 = wy;
        if (wz < fZ0) fZ0 = wz; if (wz > fZ1) fZ1 = wz;
      }
    }
  }

  const vec3 = (a, b, col, width, tip, alpha) => {
    if (m3.is3dActive()) {
      m3.arrow(a, b, { color: col, widthPx: width, tipPx: tip, alpha });
      return;
    }
    const [x0, y0] = V.S(P, ...a), [x1, y1] = V.S(P, ...b);
    arrowS(P.ctx, x0, y0, x1, y1, col, { width, tip, alpha });
  };

  const fract = v => v - Math.floor(v);
  // Emette una linea di campo continua con lieve rientro organico dagli spigoli (evita la "staccionata" di punte sui bordi).
  const emitFieldLine = (a, b, col, width, tip, baseAlpha, tips, periph, seed = 0) => {
    if (baseAlpha <= 0.02) return;
    const clipped = clipFrustumSafe(a, b);
    if (!clipped) return;
    const h0 = 0.015 + 0.055 * fract(seed * 1.37 + 0.21);
    const h1 = 0.020 + 0.095 * fract(seed + 0.47);
    const p0 = lerp3(clipped[0], clipped[1], h0);
    const p1 = lerp3(clipped[0], clipped[1], 1 - h1);
    const [x0, y0] = V.S(P, ...p0), [x1, y1] = V.S(P, ...p1);
    if (Math.hypot(x1 - x0, y1 - y0) < 38) return;
    const dMid = depthCam(lerp3(p0, p1, 0.5));
    const depthFade = clamp(1.06 - 0.56 * (dMid - dMin) / Math.max(dMax - dMin, 1e-5), 0.34, 1);
    const alpha = baseAlpha * depthFade;
    if (alpha <= 0.02) return;
    vec3(p0, p1, col, width, tip, alpha);
    tips.push({ pt: p1, periph, isTip: true });
    tips.push({ pt: lerp3(p0, p1, 0.55), periph, isTip: false });
  };

  // Passo progressivo "tondo" per la griglia 3D: riducendo lo zoom i raggi di campo coprono tutto il quadro aumentando di numero.
  const nice3D = raw => {
    const p10 = 10 ** Math.floor(Math.log10(Math.max(raw, 1e-12)));
    for (const m of [1, 1.25, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (m * p10 >= raw) return m * p10;
    return 10 * p10;
  };
  const qList = (lo, hi, stp, off = 0.5) => {
    const out = [];
    const k0 = Math.floor(lo / stp - off);
    const k1 = Math.ceil(hi / stp - off);
    for (let k = k0; k <= k1; k++) {
      const v = (k + off) * stp;
      if (v >= lo && v <= hi) out.push([k, v]);
    }
    return out;
  };

  const fProbe = fieldAt(p.region === 'spectrometer' ? -SEL_L / 2 : (p.region === 'half' ? Math.max(1, px0) : px0), py0, pz0, p);
  const bothEB = Math.abs(fProbe.Bz) > 1e-12 && Math.hypot(fProbe.Ex, fProbe.Ey) > 1e-9;
  const pxGap = bothEB ? 235 : 195;
  const step = Math.max(1e-4, nice3D(pxGap / Math.max(sc, 1e-6)));
  const stepZ = step * 2.1;
  const fSpanX = Math.max(fX1 - fX0, 1e-4), fSpanY = Math.max(fY1 - fY0, 1e-4), fSpanZ = Math.max(fZ1 - fZ0, 1e-4);

  // B uniforme: frecce parallele uguali su un reticolo quadrato, con un cerchietto dove attraversano il piano del moto (z = 0).
  // Il reticolo copre lo schermo a ogni zoom: il passo resta di 100–200 px perché i livelli raddoppiano, e quello che
  // sparisce sfuma con continuità. Lunghezza e raggio visibile seguono lo zoom.
  const emitBGrid = (xMin, alphaB, periphFn) => {
    const an = analytics(p), [ox, oy] = an.centerCm ? ptOf(an.centerCm) : [0, 0];
    const sz = Math.sign(fieldAt(Math.max(px0, xMin + 1e-3), py0, 0, p).Bz);
    if (!sz) return;
    const px = bothEB ? 170 : 140, want = px / sc, n = Math.floor(Math.log2(want)), u = Math.log2(want) - n, st = 2 ** n;
    const Rv = 0.62 * Math.hypot(sMaxX - sMinX, sMaxY - sMinY) / sc, H = 0.42 * want;
    const i0 = Math.floor((px0 - Rv - ox) / st), i1 = Math.ceil((px0 + Rv - ox) / st), j0 = Math.floor((py0 - Rv - oy) / st), j1 = Math.ceil((py0 + Rv - oy) / st);
    const key = [n, sz, i0, i1, j0, j1, ox.toFixed(4), oy.toFixed(4), xMin.toFixed(3)].join('|');
    if (key !== bLinesKey) {
      bLinesKey = key; bLinesCache = [[], []];
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
        const x = ox + i * st, y = oy + j * st;
        if (x < xMin) continue;
        bLinesCache[i % 2 || j % 2 ? 1 : 0].push({ pts: new Float32Array([x, y, -sz, x, y, sz]), ramp: new Float32Array([0.55, 0.75]), dir: 1, x, y });
      }
    }
    const odd = 1 - u * u * (3 - 2 * u), ring = 4.5 / sc;
    bLinesCache.forEach((set, q) => {
      const a = alphaB * (q ? odd : 1);
      if (!set.length || a < 0.02) return;
      if (m3.is3dActive()) m3.fieldLines(set, { alpha: a, widthPx: 2, fog: 0.75, fogR: Rv * 1.2, fogMin: 0.25, ramp: M.rampB, zScale: H, fade: { x: px0, y: py0, r0: Rv * 0.45, r1: Rv } });
      for (const L of set) {
        const f = clamp((Rv - Math.hypot(L.x - px0, L.y - py0)) / (0.55 * Rv), 0, 1), [sx, sy] = V.S(P, L.x, L.y, 0), b = a * f * f * (3 - 2 * f) * keyRoom.fade(P, sx, sy);
        if (b < 0.03 || sx < 0 || sx > cam.w || sy < 0 || sy > cam.h) continue;
        if (!m3.is3dActive()) V.arrow(P, [L.x, L.y, -sz * H], [L.x, L.y, sz * H], { color: bCol, width: 1.7, alpha: b });
        V.line(P, V.ring([L.x, L.y, 0], ring, 'z', 20), { color: bCol, width: 1.3, alpha: b });
        if (q === 0) bTips.push({ pt: [L.x, L.y, sz * H], periph: periphFn(L.x, L.y), isTip: true });
      }
    });
  };

  const bTips = [], eTips = [];

  if (p.region === 'spectrometer') {
    const fSel = fieldAt(-SEL_L / 2, 0, 0, p);
    if (Math.hypot(fSel.Ex, fSel.Ey) > 1e-9) {
      const sy = Math.sign(fSel.Ey) || 1, h = SEL_H * 0.72;
      for (const x of [-8, -5, -2]) for (const z of [-1.8, 1.8]) {
        vec3([x, -sy * h, z], [x, sy * h, z], eCol, 1.8, 8.5, 0.46 * fade);
        eTips.push({ pt: [x, sy * h, z], periph: (x === -2 || x === -8) ? 1 : 0.4, isTip: true });
      }
    }
    if (Math.abs(fSel.Bz) > 1e-12) {
      const sz = Math.sign(fSel.Bz) * Math.min(Z_APP * 0.9, span * 0.08);
      for (const x of [-6.5, -3.5]) for (const y of [-2.4, 2.4]) {
        vec3([x, y, -sz], [x, y, sz], bCol, 1.6, 8, 0.36 * fade);
      }
    }
    const cxMin = 1.8, cxMax = Math.max(cxMin + step, fX1);
    emitBGrid(cxMin, 0.9 * fade,
      (x, y) => Math.max((x - cxMin) / Math.max(cxMax - cxMin, 1), Math.abs(y - py0) / fSpanY));
  } else {
    // Regimi 'all' e 'half': reticolo continuo esteso sull'intero frustum dello schermo e distribuito sullo zoom.
    const xMin = p.region === 'half' ? 0.3 : fX0;
    const xMax = Math.max(xMin + step, fX1);
    const fSample = fieldAt(p.region === 'half' ? Math.max(1, px0) : px0, py0, pz0, p);
    const hasB = Math.abs(fSample.Bz) > 1e-12;
    const emSample = Math.hypot(fSample.Ex, fSample.Ey);
    const hasE = emSample > 1e-9;

    if (hasB && isHelix(p)) {
      // Elica: poche linee di B attorno al cilindro su cui si avvolge, non un reticolo che riempie lo schermo.
      const an = analytics(p), [cx, cy] = ptOf(an.centerCm ?? [0, 0, 0]), Z = helixSpan(p, an), R = an.R_cm * 1.5, dz = Math.sign(fSample.Bz), key = ['helix', cx, cy, Z, R, dz].join('|');
      if (key !== bLinesKey) {
        bLinesKey = key;
        bLinesCache = Array.from({ length: 9 }, (_, k) => {
          const a = 2 * Math.PI * k / 8 + 0.3, x = cx + (k < 8 ? R * Math.cos(a) : 0), y = cy + (k < 8 ? R * Math.sin(a) : 0), lo = Math.min(0, Z), hi = Math.max(0, Z), e = 0.16 * (hi - lo);
          const pts = new Float32Array(15), ramp = new Float32Array(5).fill(0.6);
          for (let i = 0; i < 5; i++) { pts[3 * i] = x; pts[3 * i + 1] = y; pts[3 * i + 2] = lo - e + (hi - lo + 2 * e) * i / 4; }
          return { pts, ramp, dir: dz, x, y };
        });
      }
      bTips.push(...bLinesCache.map(L => ({ pt: [L.x, L.y, dz > 0 ? L.pts[14] : L.pts[2]], periph: 1, isTip: true })));
      if (m3.is3dActive()) m3.fieldLines(bLinesCache, { alpha: 0.62 * fade, widthPx: 1.7, fog: 0, ramp: M.rampB, flow: ui.snapshot || reducedMotion() ? null : { t: performance.now() / 1000, k: 1 } });
      else for (const L of bLinesCache) V.line(P, [[L.x, L.y, L.pts[2]], [L.x, L.y, L.pts[14]]], { color: M.rampB?.[2] ?? bCol, width: 1.4, alpha: 0.4 * fade });
    } else if (hasB) {
      emitBGrid(p.region === 'half' ? xMin : -Infinity, (hasE ? 0.75 : 0.9) * fade,
        (x, y) => Math.max(Math.abs(x - px0) / fSpanX, Math.abs(y - py0) / fSpanY));
    }

    if (hasE) {
      const ux = fSample.Ex / emSample, uy = fSample.Ey / emSample;
      const nx = -uy, ny = ux;
      const ezs = qList(fZ0, fZ1, stepZ, 0.5);
      const sMin = Math.min(xMin * nx, xMax * nx) + Math.min(fY0 * ny, fY1 * ny);
      const sMax = Math.max(xMin * nx, xMax * nx) + Math.max(fY0 * ny, fY1 * ny);

      const clipXY = (px, py) => {
        let tMin = -Infinity, tMax = Infinity;
        for (const [o, d, lo, hi] of [[px, ux, xMin, xMax], [py, uy, fY0, fY1]]) {
          if (Math.abs(d) < 1e-9) {
            if (o < lo || o > hi) return null;
          } else {
            const a = (lo - o) / d, b = (hi - o) / d;
            tMin = Math.max(tMin, Math.min(a, b));
            tMax = Math.min(tMax, Math.max(a, b));
            if (tMin > tMax) return null;
          }
        }
        return [tMin, tMax];
      };

      const baseAlphaE = (hasB ? 0.40 : 0.46) * fade;
      for (const [kz, zc] of ezs) {
        // Sfasamento aureo per piano z: elimina impilamenti lungo raggi visivi (Orchard) mantenendo E nei corridoi tra le linee B.
        const gOff = (fract(kz * 0.6180339887498949) - 0.5) * (hasB ? 0.36 : 0.72);
        const exs = Math.abs(ux) < 0.1
          ? qList(xMin, xMax, step, (hasB ? 0 : 0.5) + gOff).map(([k, xv]) => [k, xv * nx])
          : qList(sMin, sMax, step, 0.5 + gOff).map(([k, sv]) => [k, sv]);
        for (const [kx, sVal] of exs) {
          const px = sVal * nx, py = sVal * ny;
          const spanT = clipXY(px, py);
          if (!spanT) continue;
          const [tA, tB] = spanT;
          if (tB - tA <= 1e-4) continue;
          const a = [px + tA * ux, py + tA * uy, zc];
          const b = [px + tB * ux, py + tB * uy, zc];
          const mx = (a[0] + b[0]) * 0.5, my = (a[1] + b[1]) * 0.5;
          const fe = fieldAt(mx, my, zc, p);
          if (Math.hypot(fe.Ex, fe.Ey) <= 1e-9) continue;
          const periph = Math.max(Math.abs(mx - px0) / fSpanX, Math.abs(zc - pz0) / fSpanZ);
          const seed = kx * 0.6180339887 + kz * 0.7548776662;
          emitFieldLine(a, b, eCol, 1.8, 9, baseAlphaE, eTips, periph, seed);
        }
      }
    }
  }

  if (ui.snapshot) return null;

  return () => {
    // Esclusioni dinamiche attorno alla particella, ai vettori e agli assi cartesiani.
    const partS = s ? V.S(P, s.x, s.y, s.z) : null;
    const vecSegs = [];
    if (s) {
      const pos = [s.x, s.y, s.z], pS = partS;
      const addVecSeg = end3 => vecSegs.push([pS, V.S(P, ...end3)]);
      if (p.showVel !== false) {
        const { maxV, maxMs } = v0Range(p);
        if (s.t === 0) {
          const th = ('theta' in p ? p.theta : Math.atan2(s.vy, s.vx) / deg) * deg;
          const Lh = Math.max(p.v0 > 0 ? arrowPx(p.v0, maxV, V0_CFG) : 0, V0_CFG.min) / sc;
          addVecSeg([pos[0] + Math.cos(th) * Lh, pos[1] + Math.sin(th) * Lh, pos[2]]);
          const vMag = Math.hypot(s.vx, s.vy, s.vz);
          if (p.v0 > 0 && Math.abs(s.vz) > 1e-6 && vMag > 1e-6) {
            const L3 = arrowPx(vMag, Math.max(vMag, maxMs * 0.15), V_CFG) / sc;
            addVecSeg([pos[0] + s.vx / vMag * L3, pos[1] + s.vy / vMag * L3, pos[2] + s.vz / vMag * L3]);
          }
        } else {
          const vMag = Math.hypot(s.vx, s.vy, s.vz);
          if (vMag > 1e-6) {
            const q0 = init(p), v0Ms = Math.hypot(q0.vx, q0.vy, q0.vz);
            const vRef = Math.max(v0Ms * 1.5, maxMs * 0.05, vMag, 1);
            const Lv = arrowPx(vMag, vRef, V_CFG) / sc;
            addVecSeg([pos[0] + s.vx / vMag * Lv, pos[1] + s.vy / vMag * Lv, pos[2] + s.vz / vMag * Lv]);
          }
        }
      }
      const showForces = p.showForces ?? p.showForce ?? true;
      if (showForces && ui.sel !== 'particle') {
        const { FE, FB, F } = lorentzForces(s.vx, s.vy, s.vz, s.x, s.y, s.z, p);
        const feM = Math.hypot(...FE), fbM = Math.hypot(...FB), fM = Math.hypot(...F);
        const fRef = Math.max(feM, fbM, fM), tol = fRef * 1e-3;
        for (const [vec, mag] of [[FE, feM], [FB, fbM], [F, fM]]) {
          if (fRef <= 1e-30 || mag <= tol) continue;
          const Lf = arrowPx(mag, fRef, F_CFG) / sc;
          addVecSeg([pos[0] + vec[0] / mag * Lf, pos[1] + vec[1] / mag * Lf, pos[2] + vec[2] / mag * Lf]);
        }
      }
    }

    const origFront = depthCam([0, 0, 0]) >= 0.20 * D;
    const origS = origFront ? V.S(P, 0, 0, 0) : null;
    const axSpan = span * 2.5 + Math.abs(cam.cz || 0) + Math.hypot(cam.cx || 0, cam.cy || 0);
    const clipAxis = (a, b) => {
      const da = depthCam(a), db = depthCam(b), dSafe = 0.20 * D;
      if (da < dSafe && db < dSafe) return null;
      const p0 = da < dSafe ? lerp3(a, b, (dSafe - da) / (db - da)) : a;
      const p1 = db < dSafe ? lerp3(a, b, (dSafe - da) / (db - da)) : b;
      return [V.S(P, ...p0), V.S(P, ...p1)];
    };
    const posAxisSegs = [[axSpan, 0, 0], [0, axSpan, 0], [0, 0, axSpan]].map(e => clipAxis([0, 0, 0], e)).filter(Boolean);
    const negAxisSegs = [[-axSpan, 0, 0], [0, -axSpan, 0], [0, 0, -axSpan]].map(e => clipAxis([0, 0, 0], e)).filter(Boolean);
    const trailS = [];
    if (s?.trail?.length) {
      const stride = Math.max(1, Math.floor(s.trail.length / 18));
      for (let i = 0; i < s.trail.length; i += stride) trailS.push(V.S(P, ...s.trail[i]));
    }

    const distSeg = (px, py, a, b) => {
      const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
      const t = l2 > 1e-6 ? clamp(((px - a[0]) * dx + (py - a[1]) * dy) / l2, 0, 1) : 0;
      return Math.hypot(px - (a[0] + t * dx), py - (a[1] + t * dy));
    };
    const placed = [];

    const place = (cands, src, col) => {
      if (!cands.length) return;
      const B = texBox(P, src, 16), hw = B.w / 2 + 4, hh = (B.bot - B.top) / 2 + 4;
      const rBox = Math.hypot(hw, hh);
      const offsets = [[10 + hw, -4], [-10 - hw, -4], [10 + hw, 10 + hh * 0.5], [-10 - hw, 10 + hh * 0.5], [0, -12 - hh], [0, 12 + hh]];
      let best = null;
      for (const c of cands) {
        if (depthCam(c.pt) < dMin * 0.98) continue;
        const [tx, ty] = V.S(P, ...c.pt);
        for (const [ox, oy] of offsets) {
          const x = tx + ox, y = ty + oy;
          if (x - hw < pad.left + 10 || x + hw > P.cam.w - pad.right - 10 || y - hh < safeTopAt(x) || y + hh > P.cam.h - pad.bottom - 10) continue;
          if (placed.some(r => Math.abs(r.x - x) < r.hw + hw + 28 && Math.abs(r.y - y) < r.hh + hh + 20)) continue;
          if (lab?.hits?.(x, y, hw + 8, hh + 8)) continue;
          const dPart = partS ? Math.hypot(x - partS[0], y - partS[1]) : 999;
          if (dPart < 65) continue;
          const dVec = vecSegs.length ? Math.min(...vecSegs.map(seg => distSeg(x, y, seg[0], seg[1]))) - rBox : 999;
          if (dVec < 24) continue;
          const dOrig = origS ? Math.hypot(x - origS[0], y - origS[1]) : 999;
          if (dOrig < 32) continue;
          const dPosAx = posAxisSegs.length ? Math.min(...posAxisSegs.map(seg => distSeg(x, y, seg[0], seg[1]))) : 999;
          if (dPosAx < 26) continue;
          const dNegAx = negAxisSegs.length ? Math.min(...negAxisSegs.map(seg => distSeg(x, y, seg[0], seg[1]))) : 999;
          const dTrail = trailS.length ? Math.min(...trailS.map(pt => Math.hypot(x - pt[0], y - pt[1]))) : 90;
          const negAxPen = dNegAx < 20 ? 240 : 0;
          const score = (c.isTip ? 0 : 900) + negAxPen + (y + 0.28 * x) - c.periph * 180 - Math.min(dPart, 170) * 0.45 - Math.min(dTrail, 80) * 0.9;
          if (!best || score < best.score) best = { x, y, score };
        }
      }
      if (!best) return;
      placed.push({ x: best.x, y: best.y, hw, hh });
      lab?.blockS(best.x, best.y, hw + 4, hh + 4);
      tex(P, best.x, best.y - (B.top + B.bot) / 2, src, { size: 16, color: col, halo: M.bg, alpha: 0.92 * fade });
    };
    place(bTips, '\\vec B', bCol);
    place(eTips, '\\vec E', eCol);
  };
}

// Riquadro 3D (cm) dell'intera traiettoria con i parametri correnti: la si simula una volta sola
// (in memoria finché i parametri non cambiano) per stendere il reticolo dei campi su tutto il moto.
let TB_KEY = '', TB = null;
function trajBox(p) {
  const key = JSON.stringify(['particle', 'q', 'mA', 'region', 'v0', 'theta', 'vz', 'B', 'E', 'cycles'].map(k => p[k]).concat(baseKey()));
  if (key === TB_KEY && TB) return TB;
  const s = init(p);
  const box = { x0: s.x, x1: s.x, y0: s.y, y1: s.y, z0: s.z, z1: s.z };
  const grow = (x, y, z) => {
    if (!Number.isFinite(x + y + z)) return;
    box.x0 = Math.min(box.x0, x); box.x1 = Math.max(box.x1, x);
    box.y0 = Math.min(box.y0, y); box.y1 = Math.max(box.y1, y);
    box.z0 = Math.min(box.z0, z); box.z1 = Math.max(box.z1, z);
  };
  const dt = s.tEnd / 240;
  for (let i = 0; i < 400 && !done(s) && dt > 0; i++) {
    step(s, dt, p);
    for (const q of s.trail.splice(0, Math.max(0, s.trail.length - 1))) grow(...q);
    grow(s.x, s.y, s.z);
  }
  // Limite di sicurezza per moti che fuggono lontano (campo E da solo, raggi enormi).
  const cap = 120;
  box.x0 = Math.max(box.x0, -cap); box.x1 = Math.min(box.x1, cap);
  box.y0 = Math.max(box.y0, -cap); box.y1 = Math.min(box.y1, cap);
  box.z0 = Math.max(box.z0, -cap); box.z1 = Math.min(box.z1, cap);
  TB_KEY = key; TB = box;
  return box;
}

function drawBoundaryHalf(P, V, M, vbox, tilt) {
  const b = P.cam.bounds();
  const y0 = tilt < 0.08 ? Math.min(vbox.ymin, b.y0) : vbox.ymin;
  const y1 = tilt < 0.08 ? Math.max(vbox.ymax, b.y1) : vbox.ymax;
  if (tilt < 0.08) {
    V.line(P, [[0, y0, 0], [0, y1, 0]], { color: 'muted', width: 1.6, dash: [6, 5], alpha: 0.75 });
  } else {
    const z = Z_APP;
    V.poly(P, [[0, y0, -z], [0, y1, -z], [0, y1, z], [0, y0, z]], { fill: M.muted, alpha: 0.06 * tilt });
    V.line(P, [[0, y0, -z], [0, y1, -z], [0, y1, z], [0, y0, z], [0, y0, -z]], { color: 'muted', width: 1.3, dash: [5, 5], alpha: 0.65 * tilt });
  }
}

function drawSign2D(ctx, sx, sy, pos, color, alpha) {
  const q = 3.4;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.8;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(sx - q, sy); ctx.lineTo(sx + q, sy);
  if (pos) { ctx.moveTo(sx, sy - q); ctx.lineTo(sx, sy + q); }
  ctx.stroke();
  ctx.restore();
}

function drawSpectrometer(P, V, M, p, vbox, s, tilt) {
  const ctx = P.ctx, sc = P.cam.scale;
  const fSel = fieldAt(-SEL_L / 2, 0, 0, p);
  const ePol = Math.abs(fSel.Ey) > 1e-9 ? Math.sign(fSel.Ey) : (Math.sign(p.E ?? 0) || 0);
  // Ey > 0: campo dal basso (+) verso l'alto (−). Ey < 0: dall'alto (+) verso il basso (−).
  const topSign = -ePol, botSign = ePol;
  const plateColor = sg => (sg > 0 ? mixHex(M.pos, M.bg, 0.3) : sg < 0 ? mixHex(M.neg, M.bg, 0.3) : M.solid);
  const plateEdge = sg => (sg > 0 ? M.pos : sg < 0 ? M.neg : M.solidEdge);

  const b = P.cam.bounds();
  const hitY = s.hit === 'detector' && s.hitPos ? Math.abs(ptOf(s.hitPos)[1]) : 0;
  const wallTop = Math.max(SEL_H + 1.5, hitY + 2, vbox.ymax - 0.5, tilt < 0.06 ? b.y1 : -Infinity);
  const wallBot = Math.min(-SEL_H - 1.5, -hitY - 2, vbox.ymin + 0.5, tilt < 0.06 ? b.y0 : Infinity);
  const tVis2D = Math.max(PLATE_T, 9 / sc);

  const items = [
    {
      kind: 'plate', y0: -SEL_H - PLATE_T, y1: -SEL_H, y2d0: -SEL_H - tVis2D, y2d1: -SEL_H,
      sg: botSign, depth: V.depth(-SEL_L / 2, -SEL_H, 0),
    },
    {
      kind: 'plate', y0: SEL_H, y1: SEL_H + PLATE_T, y2d0: SEL_H, y2d1: SEL_H + tVis2D,
      sg: topSign, depth: V.depth(-SEL_L / 2, SEL_H, 0),
    },
    {
      kind: 'wall', y0: wallBot, y1: -SLIT_H, depth: V.depth(0, (wallBot - SLIT_H) / 2, 0),
    },
    {
      kind: 'wall', y0: SLIT_H, y1: wallTop, depth: V.depth(0, (SLIT_H + wallTop) / 2, 0),
    },
  ];
  items.sort((a, b) => a.depth - b.depth);

  for (const it of items) {
    if (it.kind === 'plate') {
      const fill = plateColor(it.sg), edge = plateEdge(it.sg);
      if (tilt < 0.06) {
        const poly = [[-SEL_L, it.y2d0], [0, it.y2d0], [0, it.y2d1], [-SEL_L, it.y2d1]];
        P.poly(poly, { fill: flatFill(edge, M.dark), stroke: edge, width: 2, alpha: 1 });
        if (it.sg !== 0) {
          const ym = (it.y2d0 + it.y2d1) / 2;
          for (let i = 0; i < 5; i++) {
            const [sx, sy] = P.S(-SEL_L * (0.12 + 0.76 * i / 4), ym);
            drawSign2D(ctx, sx, sy, it.sg > 0, M.text, 0.92);
          }
        }
      } else {
        const poly = [[-SEL_L, it.y0], [0, it.y0], [0, it.y1], [-SEL_L, it.y1]];
        prism(P, V, poly, -Z_APP, Z_APP, { fill, stroke: edge, alpha: 0.62 });
        if (it.sg !== 0) {
          const ym = (it.y0 + it.y1) / 2;
          for (let i = 0; i < 5; i++) {
            const [sx, sy] = V.S(P, -SEL_L * (0.12 + 0.76 * i / 4), ym, Z_APP);
            drawSign2D(ctx, sx, sy, it.sg > 0, '#ffffff', 0.9);
          }
        }
      }
    } else {
      const poly = [[-WALL_T, it.y0], [0, it.y0], [0, it.y1], [-WALL_T, it.y1]];
      if (tilt < 0.06) {
        P.poly(poly, { fill: M.solid, stroke: M.solidEdge, width: 1.4, alpha: 0.88 });
        // Faccia rivelatrice lungo x = 0 rivolta verso la camera magnetica con tacche graduate.
        P.line([[0, it.y0], [0, it.y1]], { color: 'text', width: 2.2, alpha: 0.85 });
        const stepT = 2;
        for (let y = Math.ceil(it.y0 / stepT) * stepT; y <= it.y1; y += stepT) {
          if (Math.abs(y) < SLIT_H + 0.2) continue;
          P.line([[-WALL_T * 0.45, y], [0, y]], { color: 'muted', width: 1, alpha: 0.6 });
        }
      } else {
        prism(P, V, poly, -Z_APP, Z_APP, { fill: M.solid, stroke: M.solidEdge, alpha: 0.5 });
        V.line(P, [[0, it.y0, Z_APP], [0, it.y1, Z_APP]], { color: 'text', width: 2, alpha: 0.75 });
      }
    }
  }
}

function drawIdealGuide(P, V, S, M, p, an, tilt, ui, lab) {
  if (!p.showIdeal) return;
  const g = S.grow('ideal', 0.85);
  if (g <= 0.01) return;
  const [sx, sy, sz] = ptOf(an.startCm ?? [0, 0, 0]);
  const R = an.R_cm, hasR = Number.isFinite(R) && R > 1e-6 && R < 500;

  if (p.region === 'spectrometer') {
    V.line(P, [[-SEL_L, 0, sz], [0, 0, sz]], { color: 'ideal', width: 1.3, dash: [5, 5], alpha: 0.65 * g });
  }
  if (!hasR || !an.centerCm) return;
  const [cx, cy] = ptOf(an.centerCm);
  if (p.region === 'all') {
    const f0 = fieldAt(sx, sy, sz, p);
    if (Math.hypot(f0.Ex, f0.Ey) > 1e-6) return;
  }

  // Semicerchio in x >= 0 per 'spectrometer'/'half', circonferenza intera in 'all' (non nell'elica 3D).
  const pitch = an.pitch_cm;
  const isHelix3d = tilt > 0.1 && p.region === 'all' && Number.isFinite(pitch) && Math.abs(pitch) > 1e-5 && Math.abs(pitch) < 60;
  if (!isHelix3d) {
    const ringPts = V.ring([cx, cy, sz], R, 'z', 120);
    if (p.region === 'all') {
      V.line(P, ringPts, { color: 'ideal', width: 1.35, dash: [5, 5], alpha: 0.65 * g });
    } else {
      let seg = [];
      for (const q of ringPts) {
        if (q[0] >= -0.05) seg.push(q);
        else if (seg.length > 1) { V.line(P, seg, { color: 'ideal', width: 1.35, dash: [5, 5], alpha: 0.68 * g }); seg = []; }
        else seg = [];
      }
      if (seg.length > 1) V.line(P, seg, { color: 'ideal', width: 1.35, dash: [5, 5], alpha: 0.68 * g });
    }
  }

  // Centro e raggio R annotato con symVal.
  const [ocx, ocy] = V.p(cx, cy, sz);
  P.circle(ocx, ocy, 3, { fill: 'muted', alpha: 0.85 * g });
  const ang = p.region === 'all'
    ? Math.atan2(sy - cy, sx - cx) + 2.15
    : (cy >= 0 ? -Math.PI / 6 : Math.PI / 6);
  const rx = cx + R * Math.cos(ang), ry = cy + R * Math.sin(ang);
  V.line(P, [[cx, cy, sz], [rx, ry, sz]], { color: 'muted', width: 1.25, dash: [3, 4], alpha: 0.8 * g });
  if (!ui.snapshot && g > 0.4 && R * P.cam.scale > 20) {
    const at = p.region === 'spectrometer' ? 0.64 : 0.5, [mx, my] = V.S(P, cx + (rx - cx) * at, cy + (ry - cy) * at, sz);
    const [p0x, p0y] = V.S(P, cx, cy, sz), [p1x, p1y] = V.S(P, rx, ry, sz);
    const len = Math.hypot(p1x - p0x, p1y - p0y) || 1;
    let nx = -(p1y - p0y) / len, ny = (p1x - p0x) / len;
    if (ny > 0) { nx = -nx; ny = -ny; }
    const src = symVal(P, 'R', fmtCmTeX(R)), B = texBox(P, src, 15);
    const tx = mx + nx * 16, ty = my + ny * 16;
    tex(P, tx, ty, src, { size: 15, color: M.text, halo: M.bg, alpha: 0.9 * g });
    lab?.blockS(tx, ty, B.w / 2 + 4, (B.bot - B.top) / 2 + 3);
  }

  // Elica guida e passo elicoidale p in 3D quando v_z != 0 (senza anelli a ogni giro).
  if (isHelix3d) {
    const th0 = Math.atan2(sy - cy, sx - cx), turns = clamp(p.cycles ?? 3, 1, 10);
    const n = Math.min(480, Math.max(96, Math.round(turns * 72))), hPts = [];
    const dir = Math.sign(an.qOverM || 1) * (Math.sign(fieldAt(sx, sy, sz, p).Bz) || 1);
    const wSign = dir ? -dir : 1;
    for (let i = 0; i <= n; i++) {
      const f = i / n, a = th0 + wSign * 2 * Math.PI * turns * f;
      hPts.push([cx + R * Math.cos(a), cy + R * Math.sin(a), sz + pitch * turns * f]);
    }
    V.line(P, [[cx, cy, sz], [cx, cy, sz + pitch * turns]], { color: 'muted', width: 1, dash: [3, 5], alpha: 0.35 * tilt * g });
    V.line(P, hPts, { color: 'ideal', width: 1.25, dash: [4, 5], alpha: 0.48 * tilt * g });
    // Segmento del passo sul bordo esterno del cerchio (lontano dall'asse z).
    const pxW = cx + R, pyW = cy;
    V.line(P, [[pxW, pyW, sz], [pxW, pyW, sz + pitch]], { color: 'B', width: 1.4, dash: [3, 4], alpha: 0.8 * tilt * g });
    if (!ui.snapshot && g > 0.4) {
      const [px, py] = V.S(P, pxW, pyW, sz + pitch * 0.5);
      const src = symVal(P, 'p', fmtCmTeX(Math.abs(pitch))), Bp = texBox(P, src, 14);
      tex(P, px + 14, py - 15, src, { size: 14, color: M.vec.B, halo: M.bg, align: 'left', alpha: 0.9 * tilt * g });
      lab?.blockS(px + 14 + Bp.w / 2, py, Bp.w / 2 + 4, (Bp.bot - Bp.top) / 2 + 3);
    }
  }
}

function drawTrail3D(P, V, M, s, p, partCol, tilt) {
  const pts = s.trail?.length ? s.trail.slice() : [[s.x, s.y, s.z]];
  const last = pts[pts.length - 1];
  if (Math.hypot(s.x - last[0], s.y - last[1], s.z - last[2]) > 1e-7) pts.push([s.x, s.y, s.z]);
  if (pts.length < 2) return;

  // Proiezione sul piano xy (z = 0) in vista 3D.
  if (p.showProj && tilt > 0.03) {
    V.line(P, pts.map(([x, y]) => [x, y, 0]), { color: 'muted', width: 1.4, dash: [4, 5], alpha: 0.65 * tilt });
    if (Math.abs(s.z) > 1e-6) {
      V.line(P, [[s.x, s.y, s.z], [s.x, s.y, 0]], { color: 'muted', width: 1.3, dash: [3, 4], alpha: 0.75 * tilt });
      const [px, py] = V.p(s.x, s.y, 0);
      P.circle(px, py, 3.8, { fill: 'muted', stroke: M.bg, width: 1, alpha: 0.85 * tilt });
    }
  }

  // Scia principale a tratti sfumati nel tempo.
  if (m3.is3dActive()) {
    m3.tube(pts, { color: partCol, widthPx: 2.5, alpha: 0.92, fadeTail: true });
    return;
  }
  const n = pts.length, chunk = Math.max(2, Math.ceil(n / 32));
  for (let i = 0; i < n - 1; i += chunk) {
    const a = 0.2 + 0.72 * (i / n);
    V.line(P, pts.slice(i, i + chunk + 1), { color: partCol, width: 2.3, alpha: a });
  }
}

function drawParticle(P, V, S, M, s, part, partCol, sc, ui, tilt) {
  const rPx = clamp(0.45 * sc, 9, 15) * (ui.size?.('particle') ?? 1) * S.born('particle');
  if (rPx <= 0.5) return;
  const [sx2d, sy2d] = V.p(s.x, s.y, s.z);
  const [ax, ay] = P.S(sx2d, sy2d);
  const selected = ui.sel === 'particle';
  const signTxt = part.sign === 0 ? '0' : Math.abs(part.qE) === 1 ? (part.sign > 0 ? '+' : '−') : `${Math.abs(part.qE)}${part.sign > 0 ? '+' : '−'}`;

  if (tilt < 0.08 && Math.abs(part.qE) === 1) {
    chargeDisk(P.ctx, ax, ay, rPx, part.sign > 0 ? 1 : 0, M, selected, true);
    return;
  }

  const ctx = P.ctx, isHex = /^#[0-9a-f]{6}$/i.test(partCol);
  const edgeCol = isHex ? mixHex(partCol, '#ffffff', 0.45) : partCol;
  ctx.save();
  if (isHex && tilt >= 0.08) {
    const g = ctx.createRadialGradient(ax, ay, rPx * 0.5, ax, ay, rPx * 2.3);
    g.addColorStop(0, partCol + (M.dark ? '55' : '33'));
    g.addColorStop(1, partCol + '00');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(ax, ay, rPx * 2.3, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();

  if (tilt >= 0.08) {
    sphere(P, V, [s.x, s.y, s.z], rPx / sc, { color: partCol, edge: edgeCol, alpha: 0.96, mesh: false, glow: true });
    if (!m3.is3dActive()) P.circle(sx2d, sy2d, rPx * 0.62, { fill: partCol, alpha: 0.6 });
  } else {
    P.circle(sx2d, sy2d, rPx, { fill: flatFill(partCol, M.dark), stroke: partCol, width: 2.2 });
  }
  if (selected) P.ringS(ax, ay, rPx + 6);

  ctx.save();
  ctx.fillStyle = tilt < 0.08 ? M.text : '#ffffff';
  ctx.font = `700 ${Math.round(rPx * (signTxt.length > 1 ? 0.9 : 1.15))}px -apple-system, BlinkMacSystemFont, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(signTxt, ax, ay + 0.5);
  ctx.restore();
}

function drawDetectorHit(P, V, M, s, partCol, tilt, ui, lab, bare) {
  if (!s.hit || !s.hitPos) return;
  const [hx, hy, hz] = ptOf(s.hitPos);
  const [px, py] = V.p(hx, hy, hz);
  P.circle(px, py, 7, { fill: partCol, alpha: 0.28 });
  P.circle(px, py, 3.8, { fill: partCol, stroke: M.bg, width: 1.2, alpha: 0.95 });
  if (bare || s.hit !== 'detector' || Math.abs(hy) < 0.05) return;

  const dTeX = symVal(P, 'd', uq('cm', Math.abs(hy), 2));
  if (tilt < 0.08) {
    const side = hy >= 0 ? -1 : 1;
    brace(P, [0, 0], [0, hy], dTeX, { side, gap: 10, size: 15, color: M.text, alpha: 0.9 });
    if (!ui.snapshot && lab) {
      const [mx, my] = P.S(0, hy / 2), B = texBox(P, dTeX, 15);
      lab.blockS(mx + 34, my, B.w / 2 + 8, (B.bot - B.top) / 2 + 4);
    }
  } else {
    V.line(P, [[0, 0, hz], [0, hy, hz]], { color: 'text', width: 1.8, dash: [3, 4], alpha: 0.8 });
    if (!ui.snapshot) {
      const [mx, my] = V.S(P, 0, hy * 0.5, hz);
      tex(P, mx + 14, my, dTeX, { size: 15, color: M.text, halo: M.bg, align: 'left', alpha: 0.9 });
    }
  }
}

function drawVectors(P, V, S, M, s, p, an, sc, ui, lab) {
  const fresh = s.t === 0;
  const pos = [s.x, s.y, s.z];
  const [px2, py2] = V.p(...pos);
  const { def: v0Def, maxV, maxMs } = v0Range(p);
  const rPart = clamp(0.45 * sc, 9, 15) * (ui.size?.('particle') ?? 1);
  lab.block([px2, py2], rPart + 4);

  if (fresh) {
    if (p.showVel !== false) {
      const th = ('theta' in p ? p.theta : Math.atan2(s.vy, s.vx) / deg) * deg, ux = Math.cos(th), uy = Math.sin(th);
      const Lh = Math.max(p.v0 > 0 ? arrowPx(p.v0, maxV, V0_CFG) : 0, V0_CFG.min) / sc;
      const h3 = [pos[0] + ux * Lh, pos[1] + uy * Lh, pos[2]];
      const [hx2, hy2] = V.p(...h3);
      if (!ui.snapshot) lab.block([hx2, hy2], 14);

      if (p.v0 > 0) {
        const vMag = Math.hypot(s.vx, s.vy, s.vz);
        if (Math.abs(s.vz) > 1e-6 && vMag > 1e-6) {
          const L3 = arrowPx(vMag, Math.max(vMag, maxMs * 0.15), V_CFG) / sc;
          const t3 = [pos[0] + s.vx / vMag * L3, pos[1] + s.vy / vMag * L3, pos[2] + s.vz / vMag * L3];
          V.arrow(P, pos, h3, { color: 'vel', key: 'v0xy', width: 2.2, dash: [4, 4], alpha: 0.7 });
          V.arrow(P, pos, t3, { color: 'vel', key: 'v0', width: 3.4 });
          const [a2, b2] = [V.p(...pos), V.p(...t3)];
          lab(a2, b2, '\\vec v_0', 'vel', 'v0', { clear: 4 });
        } else {
          V.arrow(P, pos, h3, { color: 'vel', key: 'v0', width: 3.4 });
          const [a2, b2] = [V.p(...pos), V.p(...h3)];
          lab(a2, b2, '\\vec v_0', 'vel', 'v0', { clear: 14, side: [0, -1], at: 0.65 });
        }
      }
      if (!ui.snapshot) {
        for (const hd of [{ id: 'v0', x: hx2, y: hy2 }]) P.handle(hd.x, hd.y, ui.active === hd.id);
      }
    }
  } else if (p.showVel !== false) {
    const vMag = Math.hypot(s.vx, s.vy, s.vz);
    if (vMag > 1e-6) {
      const q0 = init(p), v0Ms = Math.hypot(q0.vx, q0.vy, q0.vz);
      const vRef = Math.max(v0Ms * 1.5, maxMs * 0.05, vMag, 1);
      const Lv = arrowPx(vMag, vRef, V_CFG) / sc;
      const t3 = [pos[0] + s.vx / vMag * Lv, pos[1] + s.vy / vMag * Lv, pos[2] + s.vz / vMag * Lv];
      V.arrow(P, pos, t3, { color: 'vel', key: 'v', width: 3.4 });
      lab([px2, py2], V.p(...t3), '\\vec v', 'vel', 'v');
    }
  }

  // Vettori forza: se la particella è selezionata (ui.sel === 'particle'), parla il diagramma di corpo libero.
  const showForces = p.showForces ?? p.showForce ?? true;
  if (!showForces || ui.sel === 'particle') return;
  const { FE, FB, F } = lorentzForces(s.vx, s.vy, s.vz, s.x, s.y, s.z, p);
  const feM = Math.hypot(...FE), fbM = Math.hypot(...FB), fM = Math.hypot(...F);
  const fRef = Math.max(feM, fbM, fM);
  if (fRef <= 1e-30) return;
  const tol = fRef * 1e-3;
  const both = feM > tol && fbM > tol;
  const parallel = both && (FE[0] * FB[0] + FE[1] * FB[1] + FE[2] * FB[2]) > 0.96 * feM * fbM;
  const drawF = (vec, mag, col, key, texLbl, opts = {}) => {
    if (mag <= tol) return;
    const Lf = arrowPx(mag, fRef, F_CFG) / sc;
    const end = [pos[0] + vec[0] / mag * Lf, pos[1] + vec[1] / mag * Lf, pos[2] + vec[2] / mag * Lf];
    const [e2x, e2y] = V.p(...end);
    let ox = 0, oy = 0;
    if (opts.lat) {
      const dx = e2x - px2, dy = e2y - py2, d = Math.hypot(dx, dy) || 1;
      ox = -dy / d * opts.lat / sc; oy = dx / d * opts.lat / sc;
    }
    if (m3.is3dActive()) {
      const a3 = [pos[0] + ox, pos[1] + oy, pos[2]], b3 = [end[0] + ox, end[1] + oy, end[2]];
      m3.arrow(a3, b3, { color: col, widthPx: opts.width ?? 3, dashed: !!opts.dash });
      lab(V.p(...a3), V.p(...b3), texLbl, col, key, { side: opts.side ?? null, at: opts.at ?? 0.65 });
      return;
    }
    const [p0x, p0y] = V.p(...pos);
    P.arrow(p0x + ox, p0y + oy, e2x + ox, e2y + oy, { color: col, key, width: opts.width ?? 3, dash: opts.dash ?? null });
    lab([p0x + ox, p0y + oy], [e2x + ox, e2y + oy], texLbl, col, key, { side: opts.side ?? null, at: opts.at ?? 0.65 });
  };

  const onYAxis = Math.abs(pos[0]) < 0.25 && Math.abs(FE[0]) < 1e-30 && Math.abs(FB[0]) < 1e-30;
  const inSel = p.region === 'spectrometer' && pos[0] < 0;
  const fSide = inSel ? [1, 0] : (onYAxis ? [-1, 0] : null);
  // Direzione sullo schermo (coordinate mondo 2D) di un vettore applicato alla carica.
  const dir2 = vec => {
    const m = Math.hypot(...vec) || 1, e = 40 / sc;
    const [bx, by] = V.p(pos[0] + vec[0] / m * e, pos[1] + vec[1] / m * e, pos[2] + vec[2] / m * e);
    const dx = bx - px2, dy = by - py2, d = Math.hypot(dx, dy) || 1;
    return [dx / d, dy / d];
  };
  const showF = both && fM > fRef * 0.025;
  // Se la risultante è quasi allineata (stesso verso) con F_B o F_E, la si scosta di lato e le
  // etichette vanno sui due lati opposti della coppia di frecce.
  let fOpt = { width: 2.6, dash: [5, 4], side: [1, -1], at: 0.8 }, feOpt = {}, fbOpt = {};
  if (showF) {
    const dF = dir2(F), nW = [-dF[1], dF[0]], nS = [nW[0], -nW[1]];
    const near = v => { const d = dir2(v); return d[0] * dF[0] + d[1] * dF[1] > 0.94; };
    const partner = fbM > tol && near(FB) ? 'FB' : (feM > tol && near(FE) ? 'FE' : null);
    if (partner) {
      fOpt = { ...fOpt, lat: 7, side: nS, at: 0.7 };
      const o = { lat: -3, side: [-nS[0], -nS[1]], at: 0.5 };
      if (partner === 'FB') fbOpt = o; else feOpt = o;
    }
  }
  drawF(FE, feM, 'applied', 'FE', '\\vec F_E', { lat: parallel ? -5 : 0, side: parallel ? [-1, 0] : (inSel ? [1, 0] : (onYAxis ? [1, 0] : null)), at: 0.62, ...feOpt });
  drawF(FB, fbM, 'normal', 'FB', '\\vec F_B', { lat: parallel ? 5 : 0, side: parallel ? [1, 0] : fSide, at: 0.62, ...fbOpt });
  if (showF) drawF(F, fM, 'weight', 'F', '\\vec F', fOpt);
  void an;
  void v0Def;
}

function drawAxes3d(P, V, M, origin, lx, ly, lz, ui, uName = unitView('cm').name) {
  if (!isAxesShown()) return;
  const k = V.tilt();
  if (k < 0.15) return;
  const fade = Math.min(1, (k - 0.15) / 0.35);
  const labels = [`x\\ (\\mathrm{${uName}})`, `y\\ (\\mathrm{${uName}})`, `z\\ (\\mathrm{${uName}})`];
  if (m3.is3dActive()) {
    axes3d(P, V, { origin, lx, ly, lz, labels, size: 15, alpha: fade, snap: !!ui.snapshot });
    return;
  }
  const [ox, oy, oz] = origin;
  const pad = P.cam.padFn?.() ?? { top: 70, right: 20, bottom: 20, left: 20 };
  const sMinX = pad.left + 26, sMaxX = P.cam.w - pad.right - 34;
  const sMinY = pad.top + 22, sMaxY = P.cam.h - pad.bottom - 22;
  const ax = [
    ['x', [ox + lx, oy, oz], labels[0]],
    ['y', [ox, oy + ly, oz], labels[1]],
    ['z', [ox, oy, oz + lz], labels[2]],
  ];
  const [c, d] = V.S(P, ox, oy, oz);
  const placed = [];
  for (const [, e, lbl] of ax) {
    let [a, b] = V.S(P, ...e);
    const B = texBox(P, lbl, 15);
    let f = 1;
    const mx = B.w / 2 + 12, my = (B.bot - B.top) / 2 + 12;
    if (a > sMaxX - mx && a > c + 5) f = Math.min(f, (sMaxX - mx - c) / (a - c));
    if (a < sMinX + mx && a < c - 5) f = Math.min(f, (c - sMinX - mx) / (c - a));
    if (b < sMinY + my && b < d - 5) f = Math.min(f, (d - sMinY - my) / (d - b));
    if (b > sMaxY - my && b > d + 5) f = Math.min(f, (sMaxY - my - d) / (b - d));
    f = Math.max(0.25, f);
    a = c + (a - c) * f; b = d + (b - d) * f;
    const L = Math.hypot(a - c, b - d);
    if (L < 22) continue;
    arrowS(P.ctx, c, d, a, b, M.axis, { width: 2, tip: 10, alpha: 0.85 * fade });
    if (ui.snapshot) continue;
    const ux = (a - c) / L, uy = (b - d) / L;
    const off = 10 + Math.abs(ux) * B.w / 2 + Math.abs(uy) * (B.bot - B.top) / 2;
    const tx = a + ux * off, ty = b + uy * off, hw = B.w / 2 + 4, hh = (B.bot - B.top) / 2 + 4;
    if (placed.some(r => Math.abs(r.x - tx) < r.hw + hw && Math.abs(r.y - ty) < r.hh + hh)) continue;
    placed.push({ x: tx, y: ty, hw, hh });
    tex(P, tx, ty, lbl, { size: 15, color: M.text, halo: M.bg, alpha: fade });
  }
}

export default {
  id: 'lorentz',
  sceneVec: ['v'],   // la velocità è già sulla scena: niente simbolo doppio
  title: 'Cariche in campi E e B',
  subtitle: 'Forza di Lorentz, moto ciclotronico e selettore di velocità',
  axes: true,
  timeUnit: p => timeUnitOf(p),
  timeScale: (s, p) => timeScale(s, p),

  params: PARAMS,
  presets: PRESETS,
  graphs: GRAPHS,
  theory: THEORY,

  view(p) {
    const k = !p.show3d && (p.region === 'spectrometer' || !p.B) ? keyRoom.slide() : 0;   // selettore e punto di lancio restano a destra dei cursori
    return k ? { ...viewBox(p), room: { left: k, right: -k } } : viewBox(p);
  },
  // Carrellata 3D lungo l'elica e la deriva E×B, oppure inquadratura 2D.
  follow(s, p) {
    if (p.show3d) {
      if (!CAM) return null;
      const an = analytics(p);
      if (helixFits(p, an)) return null;   // tutta l'elica è già nel quadro: la camera resta ferma
      const [sx0, sy0, sz0] = ptOf(an.startCm ?? [0, 0, 0]);
      const f0 = fieldAt(sx0, sy0, sz0, p);
      if (p.region === 'all' && an.centerCm && Number.isFinite(an.R_cm) && an.R_cm > 0 && Math.hypot(f0.Ex, f0.Ey) <= 1e-6) {
        if (Number.isFinite(an.pitch_cm) && Math.abs(an.pitch_cm) > 1e-5) {
          const [cx, cy] = ptOf(an.centerCm);
          return { mode: 'pan3d', point: [cx, cy, s.z], V: CAM, margin: 0.28, padPx: 44 };
        }
        return null;
      }
      return { mode: 'pan3d', point: [s.x, s.y, s.z], V: CAM, margin: 0.16, padPx: 32 };
    }
    const an = analytics(p);
    const [sx0, sy0] = ptOf(an.startCm ?? [0, 0, 0]);
    return {
      mode: 'contain',
      pts: [[sx0, sy0], [s.x, s.y]],
      focus: [[s.x, s.y]],
      maxOut: 2.2,
      panOnMaxOut: true,
      padPx: { left: 24, top: 24, bottom: 24, right: p.region === 'spectrometer' ? 24 - 2 * keyRoom.slide() : 72 },   // a destra ci sta anche la freccia della velocità
    };
  },
  init(p) { setBase(null); return init(p); },
  retune(s, p, old) { retune(s, p, old); },
  step(s, dtUnit, p) { step(s, dtUnit, p); },
  done(s) { return done(s); },
  snapshot(s) { return snapshot(s); },
  stateAt(sim, snap) { return stateAt(sim, snap); },
  resumeFrom(sim, snap) { return resumeFrom(sim, snap); },
  sample(s, p) { return sample(s, p); },
  // Condizione mostrata sulla scena: quale forza vince, o quale campo agisce da solo (campi in tutto lo spazio).
  regime(s, p) {
    if (p.region !== 'all') return null;
    if (!p.E && !p.B) return { key: 'none', title: '\\text{Nessuna forza: moto rettilineo uniforme}', why: 'E=0,\\ B=0' };
    if (!p.E) return p.vz
      ? { key: 'helix', color: 'B', title: '\\text{Elica attorno al campo}', why: 'v_z\\ne 0' }
      : { key: 'circle', color: 'B', title: '\\text{Moto circolare uniforme}', why: '\\vec F\\perp\\vec v' };
    if (!p.B) return Math.abs(p.theta) === 90 && !p.vz ? null : { key: 'par', color: 'applied', title: '\\text{Traiettoria parabolica}', why: 'B=0:\\ \\vec F=q\\vec E' };
    if (p.theta !== 0) return null;
    // Lancio lungo x: F_y = q (E − v₀ B), nulla quando v₀ = E/B.
    const vs = p.E / p.B, v = `v_0=${tn(p.v0, 2)}`, q = `\\frac{E}{B}=${tn(vs, 2)}\\cdot 10^6\\ \\mathrm{m/s}`;
    if (Math.abs(p.v0 - vs) <= 0.01 * p.v0) return { key: 'sel', color: 'normal', title: '\\text{Passa dritta: le forze si annullano}', why: `${v}\\approx ${q}` };
    const mag = p.v0 * Math.abs(p.B) > Math.abs(p.E);
    return { key: mag ? 'mag' : 'el', color: mag ? 'B' : 'applied', title: `\\text{Vince la forza ${mag ? 'magnetica' : 'elettrica'}}`, why: `v_0|B|${mag ? '>' : '<'}|E|` };
  },

  formulas(s, p) { return formulas(s, p); },

  derivation() {
    return {
      title: 'Raggio di ciclotrone in campo magnetico',
      steps: [
        { tex: CT('normal', 'F_L') + ' = ' + CT('normal', 'F_c'), note: 'La forza di Lorentz fornisce la forza centripeta' },
        { tex: '|q| ' + CT('vel', 'v') + ' ' + CT('B', 'B') + ' = m \\frac{' + CT('vel', 'v') + '^2}{R}', note: 'Esplicitiamo entrambe le forze' },
        { indicate: 'v', note: 'Semplifichiamo una potenza della velocità v' },
        { tex: '|q| ' + CT('B', 'B') + ' = m \\frac{' + CT('vel', 'v') + '}{R}', note: 'Isoliamo il raggio R' },
        { tex: CT('sel', 'R') + ' = \\frac{m ' + CT('vel', 'v') + '}{|q| ' + CT('B', 'B') + '}', note: 'Raggio di ciclotrone (raggio di Larmor)' },
        { box: CT('sel', 'R') + ' = \\frac{m ' + CT('vel', 'v') + '}{|q| ' + CT('B', 'B') + '}', note: 'Base dello spettrometro di massa per separare gli isotopi' },
      ],
    };
  },

  handles(s, p) {
    if (!CAM || s.t !== 0 || p.showVel === false) return [];
    const an = analytics(p);
    const [sx, sy, sz] = ptOf(an.startCm ?? [s.x, s.y, s.z]);
    const { maxV } = v0Range(p);
    const L = Math.max(p.v0 > 0 ? arrowPx(p.v0, maxV, V0_CFG) : 0, V0_CFG.min) / SC;
    const th = ('theta' in p ? p.theta : Math.atan2(s.vy, s.vx) / deg) * deg;
    const [hx, hy] = CAM.p(sx + L * Math.cos(th), sy + L * Math.sin(th), sz);
    return [{ id: 'v0', x: hx, y: hy }];
  },

  drag(id, sx, sy, p) {
    if (id !== 'v0') return;
    const an = analytics(p);
    const [sx0, sy0, sz0] = ptOf(an.startCm ?? [0, 0, 0]);
    const [wx, wy] = CAM ? CAM.unproject(sx, sy, sz0) : [sx, sy];
    const dx = wx - sx0, dy = wy - sy0, distPx = Math.hypot(dx, dy) * SC;
    const { def: v0Def, maxV } = v0Range(p);
    p.v0 = snapToDef(arrowMag(distPx, maxV, V0_CFG), v0Def);
    const thDef = paramDef('theta');
    if (thDef && distPx > 8) {
      let ang = Math.atan2(dy, dx) / deg;
      if ((thDef.min ?? -180) >= 0 && ang < 0) ang += 360;
      p.theta = snapToDef(ang, thDef);
    }
  },

  bodies(s, p, { scale, size }) {
    if (!CAM) return [];
    const part = particleOf(p);
    const [X, Y] = CAM.p(s.x, s.y, s.z);
    const { FE, FB, F, a } = lorentzForces(s.vx, s.vy, s.vz, s.x, s.y, s.z, p);
    const feM = Math.hypot(FE[0], FE[1]), fbM = Math.hypot(FB[0], FB[1]);
    const fMax = Math.max(feM, fbM);
    const exp = fMax > 0 ? Math.floor(Math.log10(fMax)) - 1 : 0;
    const fScale = fMax > 0 ? 10 ** (-exp) : 1;
    const forces = [];
    if (feM > 0) forces.push({ name: 'F_E', fx: FE[0] * fScale, fy: FE[1] * fScale, color: 'applied' });
    if (fbM > 0) forces.push({ name: 'F_B', fx: FB[0] * fScale, fy: FB[1] * fScale, color: 'normal' });
    const { maxMs } = v0Range(p);
    const vScale = 5 / Math.max(maxMs, 1);
    const rPx = clamp(0.45 * scale, 9, 15) * size('particle');
    const note = fMax > 0
      ? `\\text{forze scalate di } 10^{${-exp}}\\ (|F_E|=${tn(feM * fScale, 2)},\\ |F_B|=${tn(fbM * fScale, 2)})`
      : '\\text{nessuna forza agente sulla particella}';
    const BODY_COL = { red: 'weight', blue: 'vel', green: 'normal', yellow: 'acc', pos: 'weight', neg: 'vel' };
    const col = BODY_COL[part.color] ?? part.color ?? 'vel';
    void a;
    return [{
      key: 'particle',
      title: `\\text{${part.name}}`,
      x: X, y: Y, wx: s.x, wy: s.y, z: s.z,
      proj: (x, y, z = 0) => CAM.p(x, y, z),
      rPx: Math.max(12, rPx),
      m: 1,
      color: col,
      forces,
      a: [F[0] * fScale, F[1] * fScale],
      v: [s.vx * vScale, s.vy * vScale],
      params: ['v0', 'B', 'E'],
      note,
    }];
  },

  mount(api) { stage.reset(); keyRoom.on(api); },
  unmount() { keyRoom.off(); },
  drawBackground: background3d('lorentz', { labels: false }),
  orbit(dx, dy, p) { return orbit3d('lorentz', p.show3d, dx, dy); },

  draw(P, s, p, ui) {
    keyRoom.begin(P);
    const S = stage.begin(P, ui), M = S.M, sc = P.cam.scale;
    const V = camera3d(S, 'lorentz', p.show3d, isHelix(p) ? HPIT : 22 * deg, isHelix(p) ? HYAW : -34 * deg, { up: 'y' });
    const tilt = V.tilt();
    if (!ui.snapshot) { SC = sc; CAM = V; }

    const vbox = viewBox(p);
    const span = Math.max(vbox.xmax - vbox.xmin, vbox.ymax - vbox.ymin, 1e-5);
    const axisUnit = span < 0.08
      ? { unit: 'µm', k: 1e4, lbl: '\\mu m' }
      : span < 0.8
        ? { unit: 'mm', k: 10, lbl: 'mm' }
        : { unit: 'cm', k: 1, lbl: unitView('cm').name };
    if (!ui.snapshot && tilt > 0.05) keyRoom.veil(P, M.bg, clamp((tilt - 0.05) / 0.22, 0, 1));
    if (!(isHelix(p) && tilt > 0.5)) space3d(P, V, { origin: [0, 0, 0], up: 'y', step: niceStep(span / 10) });
    if (!ui.snapshot && tilt < 0.05) drawPlaneAxes(P, M, { unit: axisUnit.unit, k: axisUnit.k });

    const fade2d = clamp(1 - tilt / 0.08, 0, 1);
    const fade3d = clamp((tilt - 0.05) / 0.22, 0, 1);
    drawFields2D(P, M, p, fade2d, ui);
    const lab = labeler(S, P);
    const placeFieldLabels = drawFields3D(P, V, M, p, vbox, fade3d, ui, lab, s);

    if (p.region === 'half') drawBoundaryHalf(P, V, M, vbox, tilt);
    if (p.region === 'spectrometer') drawSpectrometer(P, V, M, p, vbox, s, tilt);

    const an = analytics(p);
    drawIdealGuide(P, V, S, M, p, an, tilt, ui, lab);
    placeFieldLabels?.();

    const part = particleOf(p);
    const partCol = resolveCol(P, M, part.color ?? 'vel');
    drawTrail3D(P, V, M, s, p, partCol, tilt);
    const iso = tilt < 0.05 && !ui.snapshot && !!isotope(p, an, s);
    drawDetectorHit(P, V, M, s, partCol, tilt, ui, lab, iso);
    drawParticle(P, V, S, M, s, part, partCol, sc, ui, tilt);
    if (tilt < 0.05 && !ui.snapshot) drawIsotope(P, S, M, p, an, s);
    if (!(iso && s.hit)) drawVectors(P, V, S, M, s, p, an, sc, ui, lab);
    // Elica: la velocità si divide in v∥ (lungo B, costante) e v⊥ (che gira).
    if (isHelix(p) && tilt > 0.5 && p.showVel !== false && !ui.snapshot && s.t > 0) {
      const vm = Math.hypot(s.vx, s.vy, s.vz), k = arrowPx(vm, vm * 1.5, V_CFG) / sc / vm, o = [s.x, s.y, s.z], pr = [s.x + s.vx * k, s.y + s.vy * k, s.z], pl = [s.x, s.y, s.z + s.vz * k * 1.6];
      V.arrow(P, o, pr, { color: 'text', key: 'vperp', width: 2, dash: [4, 4], alpha: 0.75 });
      V.arrow(P, o, pl, { color: 'text', key: 'vpar', width: 2, dash: [4, 4], alpha: 0.75 });
      lab(V.p(...o), V.p(...pl), '\\vec v_{\\parallel}', 'text', 'vpar');
    }

    const lx = clamp(Math.abs(vbox.xmax) * 0.85, span * 0.3, span * 0.55);
    const ly = clamp(Math.abs(vbox.ymax) * 0.85, span * 0.3, span * 0.55);
    const lz = Math.min(lx, ly) * 0.9;
    if (!isHelix(p)) drawAxes3d(P, V, M, [0, 0, 0], lx, ly, lz, ui, axisUnit.lbl);
  },
};
