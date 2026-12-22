// Modulo «Superfici z = f(x, y)» (Matematica — Analisi 2):
// Graficatore 3D/2D interattivo per funzioni di due variabili in stile 3Blue1Brown / Manim.
// 100% offline, vanilla ES modules, zero eval, zero CDN.

import { clamp, deg, tn, niceStep } from '../core/math.js';
import { el } from '../core/ui.js';
import {
  palette, drawPlaneGrid, drawPlaneAxes, arrowS, tex, texWidth, reducedMotion,
} from '../core/manim.js';
import { C as Ccol, CT } from '../core/annot.js';
import { camera3d, orbit3d, axes3d } from '../core/view3d.js';
import { space3d } from '../core/space3d.js';
import * as m3 from '../core/manim3d.js';
import {
  compileSurface, surfaceExprToTex, partials, sampleGrid, extractContours,
  niceLevels, rampRGB, rampHex, SURFACE_PRESETS, SURFACE_RAMP_DARK, SURFACE_RAMP_LIGHT,
} from './surfaces-math.js';

const GRID_N = 54;
const HEAT_N = 88;
const Z_CLIP = 6.5;

// Stato locale di cache e interazione (nessuna allocazione inutile per fotogramma)
const S = {
  exprRaw: null,
  compiled: null,
  gridKey: '',
  grid: null,
  levels: [],
  contours: [],
  cKey: '',
  cContours: [],
  pKey: '',
  pContours: [],
  heatKey: '',
  heatCanvas: null,
  V: null,
  is3: true,
  k3: 1,
  bgK: 1,
  curParams: null,
  curState: null,
  draggingP: false,
  panelSync: null,
  lastPanelSig: '',
  warmTimer: null,
  zBase: -1.5,
  pScreen: null,
  p0Screen: null,
  pHitZ: 0,
};

function getCompiled(raw) {
  const s = String(raw ?? '').trim();
  if (S.exprRaw !== s || !S.compiled) {
    S.exprRaw = s;
    S.compiled = compileSurface(s);
    S.gridKey = '';
    S.cKey = '';
    S.pKey = '';
    S.heatKey = '';
  }
  return S.compiled;
}

function getGrid(p) {
  const cf = getCompiled(p.expr);
  const R = clamp(Number(p.range) || 3.5, 2, 6);
  const key = `${S.exprRaw}|${R.toFixed(2)}`;
  if (S.gridKey !== key || !S.grid) {
    S.gridKey = key;
    S.grid = sampleGrid(cf.ok ? cf.fn : () => NaN, -R, R, -R, R, GRID_N, GRID_N, Z_CLIP);
    S.levels = S.grid.valid ? niceLevels(S.grid.zLo, S.grid.zHi, 10) : [];
    S.contours = S.grid.valid ? extractContours(S.grid, S.levels) : [];
    S.cKey = '';
    S.pKey = '';
    S.heatKey = '';
    S.zBase = S.grid.valid
      ? clamp(Math.floor((S.grid.zLo - 0.55) * 2) / 2, -4.2, -0.6)
      : -1.5;
  }
  return S.grid;
}

function getHighlightContour(grid, level, slot) {
  if (!grid?.valid || !Number.isFinite(level)) return [];
  const kKey = slot === 'c' ? 'cKey' : 'pKey';
  const dKey = slot === 'c' ? 'cContours' : 'pContours';
  const key = `${S.gridKey}|${level.toFixed(3)}`;
  if (S[kKey] !== key) {
    S[kKey] = key;
    S[dKey] = extractContours(grid, [level]);
  }
  return S[dKey];
}

function getHeatmap(grid, dark) {
  if (!grid?.valid) return null;
  const key = `${S.gridKey}|${dark ? 1 : 0}`;
  if (S.heatKey === key && S.heatCanvas) return S.heatCanvas;
  S.heatKey = key;

  const cv = S.heatCanvas ?? (S.heatCanvas = document.createElement('canvas'));
  if (cv.width !== HEAT_N || cv.height !== HEAT_N) {
    cv.width = HEAT_N;
    cv.height = HEAT_N;
  }
  const ctx = cv.getContext('2d');
  const img = ctx.createImageData(HEAT_N, HEAT_N);
  const data = img.data;
  const cf = S.compiled;
  const fn = cf?.ok ? cf.fn : () => NaN;
  const { xmin, xmax, ymin, ymax, zLo, zHi } = grid;
  const span = Math.max(1e-4, zHi - zLo);
  const alphaVal = dark ? 200 : 184;

  for (let py = 0; py < HEAT_N; py++) {
    // py = 0 corrisponde a ymax (alto del piano)
    const y = ymax - (py / (HEAT_N - 1)) * (ymax - ymin);
    for (let px = 0; px < HEAT_N; px++) {
      const x = xmin + (px / (HEAT_N - 1)) * (xmax - xmin);
      const zv = fn(x, y);
      const idx = (py * HEAT_N + px) * 4;
      if (!Number.isFinite(zv) || Math.abs(zv) > Z_CLIP) {
        data[idx + 3] = 0;
        continue;
      }
      const t = (zv - zLo) / span;
      const [r, g, b] = rampRGB(t, dark);
      data[idx] = r;
      data[idx + 1] = g;
      data[idx + 2] = b;
      data[idx + 3] = alphaVal;
    }
  }
  ctx.putImageData(img, 0, 0);
  return cv;
}

function exprNormKey(raw) {
  return String(raw ?? '').replace(/\s+/g, '').replace(/−/g, '-').toLowerCase();
}

function gradArrowScale(gn, R) {
  if (!Number.isFinite(gn) || gn < 1e-4) return 0;
  // Lunghezza leggibile e limitata così il vettore non esce mai dal dominio
  return clamp(0.65 * Math.pow(gn, 0.72), 0.35, Math.max(0.8, R * 0.56));
}

/* ---------------- Configurazione scenari ---------------- */

const SCENARIO_DEFAULTS = {
  graph: {
    expr: '2*sin(r)/(r+0.4)',
    cLevel: 0.5,
    x0: 1.0,
    y0: 0.8,
    opacity: 0.86,
    range: 3.5,
    grid: true,
    contours: true,
    plane: false,
    tangent: false,
    sections: false,
  },
  contours: {
    expr: '(x^2-y^2)/3',
    cLevel: 0.5,
    x0: 1.2,
    y0: 0.6,
    opacity: 0.84,
    range: 3.5,
    grid: true,
    contours: true,
    plane: true,
    tangent: false,
    sections: false,
  },
  tangent: {
    expr: '2.4*exp(-(x^2+y^2)/4)',
    cLevel: 1.2,
    x0: 1.1,
    y0: 0.9,
    opacity: 0.86,
    range: 3.5,
    grid: true,
    contours: true,
    plane: false,
    tangent: true,
    sections: true,
  },
};

function applyScenarioToParams(p, sceneId) {
  const def = SCENARIO_DEFAULTS[sceneId];
  if (!def) return;
  Object.assign(p, def, { scene: sceneId });
}

/* ---------------- Disegno 3D ---------------- */

function draw3D(P, V, p, ui) {
  const M = P.M ?? palette(P.c);
  const dark = !!M.dark;
  const gl = m3.is3dActive() && !ui?.snapshot;
  const still = !!ui?.snapshot;
  const clean = typeof document !== 'undefined' && document.body.classList.contains('clean-capture');
  const R = clamp(Number(p.range) || 3.5, 2, 6);
  const grid = getGrid(p);
  const cf = getCompiled(p.expr);
  const fn = cf.ok ? cf.fn : () => NaN;
  const zBase = S.zBase;
  const cLevel = Number(p.cLevel) || 0;
  const x0 = clamp(Number(p.x0) || 0, -R, R);
  const y0 = clamp(Number(p.y0) || 0, -R, R);
  const opacity = clamp(Number(p.opacity) || 0.86, 0.25, 1);
  const ramp = dark ? SURFACE_RAMP_DARK : SURFACE_RAMP_LIGHT;
  const colCut = M.force;       // Oro per taglio z = c
  const colGrad = M.vec.applied; // Magenta per gradiente ∇f e piano tangente
  const colFx = M.vec.normal;   // Verde per sezione y = y0 (varia x -> ∂f/∂x)
  const colFy = M.vec.vel;      // Ciano per sezione x = x0 (varia y -> ∂f/∂y)

  space3d(P, V, { origin: [0, 0, 0], up: 'z', step: niceStep(R / 3) });

  // 1) Piano base traslucido z = zBase con cornice e reticolo leggero
  const baseCorners = [[-R, -R, zBase], [R, -R, zBase], [R, R, zBase], [-R, R, zBase]];
  if (gl) {
    m3.plane(baseCorners, {
      color: dark ? '#162130' : '#e8e2d2',
      alpha: dark ? 0.34 : 0.42,
      borderColor: M.plane,
      borderAlpha: dark ? 0.55 : 0.45,
    });
    // Sottili linee di riferimento sul piano base (nascoste in clean-capture)
    if (!clean) {
      const bStep = niceStep(R / 2);
      for (let v = Math.ceil(-R / bStep) * bStep; v <= R + 1e-6; v += bStep) {
        if (Math.abs(v) >= R - 0.05) continue;
        const isAxis = Math.abs(v) < 1e-6;
        m3.line([[v, -R, zBase + 0.003], [v, R, zBase + 0.003]], {
          color: isAxis ? M.axis : M.plane,
          width: isAxis ? 1.15 : 0.85,
          alpha: isAxis ? 0.35 : 0.18,
        });
        m3.line([[-R, v, zBase + 0.003], [R, v, zBase + 0.003]], {
          color: isAxis ? M.axis : M.plane,
          width: isAxis ? 1.15 : 0.85,
          alpha: isAxis ? 0.35 : 0.18,
        });
      }
    }
  } else {
    V.poly(P, baseCorners, { fill: dark ? '#162130' : '#e8e2d2', stroke: M.plane, alpha: 0.3 });
  }

  // 2) Curve di livello proiettate sul piano base z = zBase
  if (p.contours && grid.valid) {
    const zSpan = Math.max(1e-4, grid.zHi - grid.zLo);
    for (const grp of S.contours) {
      const t = (grp.level - grid.zLo) / zSpan;
      const col = rampHex(t, dark);
      const zProj = zBase + 0.011;
      for (const poly of grp.polylines) {
        if (poly.length < 2) continue;
        const pts = poly.map(([x, y]) => [x, y, zProj]);
        if (gl) m3.line(pts, { color: col, width: 1.5, alpha: dark ? 0.78 : 0.72 });
        else V.line(P, pts, { color: col, width: 1.2, alpha: 0.7 });
      }
    }
  }

  // 3) Superficie z = f(x, y) con colori per quota e griglia UV pulita
  if (grid.valid) {
    if (gl) {
      m3.surface(grid, {
        opacity,
        wire: !!p.grid,
        wireStep: 4,
        wireColor: dark ? '#f0f4f8' : '#23211c',
        wireAlpha: dark ? 0.22 : 0.16,
        ramp,
        zClip: Z_CLIP,
        cacheKey: S.gridKey,
      });
    } else {
      // Fallback leggero se WebGL non è attivo (es. snapshot headless senza GPU)
      const step = 4;
      for (let i = 0; i < grid.nx; i += step) {
        const pts = [];
        for (let j = 0; j < grid.ny; j++) {
          const z = grid.z[j * grid.nx + i];
          if (Number.isFinite(z)) pts.push([grid.xs[i], grid.ys[j], z]);
          else { if (pts.length > 1) V.line(P, pts, { color: M.plane, width: 1, alpha: 0.55 }); pts.length = 0; }
        }
        if (pts.length > 1) V.line(P, pts, { color: M.plane, width: 1, alpha: 0.55 });
      }
      for (let j = 0; j < grid.ny; j += step) {
        const pts = [];
        for (let i = 0; i < grid.nx; i++) {
          const z = grid.z[j * grid.nx + i];
          if (Number.isFinite(z)) pts.push([grid.xs[i], grid.ys[j], z]);
          else { if (pts.length > 1) V.line(P, pts, { color: M.plane, width: 1, alpha: 0.55 }); pts.length = 0; }
        }
        if (pts.length > 1) V.line(P, pts, { color: M.plane, width: 1, alpha: 0.55 });
      }
    }
  }

  // 4) Piano di taglio traslucido z = c e curva di livello evidenziata in oro (sia su superficie che sul piano base)
  if (p.plane) {
    const cutPts = [[-R, -R, cLevel], [R, -R, cLevel], [R, R, cLevel], [-R, R, cLevel]];
    if (gl) {
      m3.plane(cutPts, {
        color: colCut,
        alpha: dark ? 0.14 : 0.15,
        borderColor: colCut,
        borderAlpha: dark ? 0.78 : 0.72,
      });
    } else {
      V.poly(P, cutPts, { fill: colCut, stroke: colCut, alpha: 0.16 });
    }
  }

  if ((p.contours || p.plane) && grid.valid) {
    const cGrps = getHighlightContour(grid, cLevel, 'c');
    for (const grp of cGrps) {
      for (const poly of grp.polylines) {
        if (poly.length < 2) continue;
        const ptsBase = poly.map(([x, y]) => [x, y, zBase + 0.022]);
        const ptsSurf = poly.map(([x, y]) => [x, y, cLevel + 0.018]);
        if (gl) {
          m3.line(ptsBase, { color: colCut, width: 2.9, alpha: 0.96 });
          m3.line(ptsSurf, { color: colCut, width: 3.1, alpha: 0.98 });
        } else {
          V.line(P, ptsBase, { color: colCut, width: 2.4, alpha: 0.9 });
          V.line(P, ptsSurf, { color: colCut, width: 2.6, alpha: 0.95 });
        }
      }
    }
  }

  // 5) Sezioni parziali x = x0 e y = y0 sulla superficie
  const ptInfo = cf.ok ? partials(fn, x0, y0) : { ok: false, z0: NaN, fx: NaN, fy: NaN, gradNorm: NaN };
  const pOnSurface = Number.isFinite(ptInfo.z0) && Math.abs(ptInfo.z0) <= Z_CLIP;

  if (p.sections && cf.ok) {
    const NS = 64;
    const secX = [];
    const secY = [];
    const flush = (arr, color) => {
      if (arr.length < 2) { arr.length = 0; return; }
      if (gl) m3.line(arr, { color, width: 2.9, alpha: 0.95 });
      else V.line(P, arr, { color, width: 2.4, alpha: 0.9 });
      arr.length = 0;
    };
    for (let i = 0; i <= NS; i++) {
      const y = -R + (i / NS) * (2 * R);
      const zv = fn(x0, y);
      if (Number.isFinite(zv) && Math.abs(zv) <= Z_CLIP) secX.push([x0, y, zv + 0.022]);
      else flush(secX, colFy);
    }
    flush(secX, colFy);

    for (let i = 0; i <= NS; i++) {
      const x = -R + (i / NS) * (2 * R);
      const zv = fn(x, y0);
      if (Number.isFinite(zv) && Math.abs(zv) <= Z_CLIP) secY.push([x, y0, zv + 0.022]);
      else flush(secY, colFx);
    }
    flush(secY, colFx);
  }

  // 6) Punto P(x0, y0, z0), piano tangente e gradiente ∇f
  if (p.tangent || p.sections) {
    const z0 = pOnSurface ? ptInfo.z0 : zBase;
    S.pHitZ = z0;
    S.pScreen = V.S(P, x0, y0, z0);
    S.p0Screen = V.S(P, x0, y0, zBase);

    if (pOnSurface) {
      // Proiezione verticale tratteggiata
      if (gl) {
        m3.line([[x0, y0, zBase + 0.02], [x0, y0, z0]], {
          color: M.muted, width: 1.5, alpha: 0.85, dashed: true, dashPx: 6,
        });
        m3.sphere([x0, y0, zBase + 0.02], 0.09, { color: colGrad, mesh: false, alpha: 0.92 });
        m3.sphere([x0, y0, z0], 0.125, { color: colCut, mesh: false, glow: dark, alpha: 0.98 });
      } else {
        V.line(P, [[x0, y0, zBase], [x0, y0, z0]], { color: M.muted, width: 1.4, dash: [5, 5], alpha: 0.8 });
      }

      if (p.tangent && ptInfo.ok) {
        const { fx, fy, gradNorm } = ptInfo;
        // Patch del piano tangente centrata in P
        const d = clamp(R * 0.27, 0.7, 1.25);
        const zT = (dx, dy) => clamp(z0 + fx * dx + fy * dy, zBase - 1.5, Z_CLIP + 1.5);
        const patch = [
          [x0 - d, y0 - d, zT(-d, -d)],
          [x0 + d, y0 - d, zT(d, -d)],
          [x0 + d, y0 + d, zT(d, d)],
          [x0 - d, y0 + d, zT(-d, d)],
        ];
        if (gl) {
          m3.plane(patch, {
            color: colGrad,
            alpha: dark ? 0.20 : 0.18,
            borderColor: colGrad,
            borderAlpha: dark ? 0.85 : 0.75,
          });
          // Due vettori tangenti parziali in P
          const vLen = clamp(R * 0.28, 0.65, 1.1);
          const zLift = 0.035;
          const vFx = [x0 + vLen, y0, z0 + fx * vLen + zLift];
          const vFy = [x0, y0 + vLen, z0 + fy * vLen + zLift];
          const l1 = Math.hypot(vLen, 0, fx * vLen);
          const l2 = Math.hypot(0, vLen, fy * vLen);
          if (l1 > 0.1 && Math.abs(vFx[2]) <= Z_CLIP + 1.5) {
            m3.arrow([x0, y0, z0 + zLift], vFx, { color: colFx, widthPx: 3.4, tipPx: 13, alpha: 0.98, halo: false });
          }
          if (l2 > 0.1 && Math.abs(vFy[2]) <= Z_CLIP + 1.5) {
            m3.arrow([x0, y0, z0 + zLift], vFy, { color: colFy, widthPx: 3.4, tipPx: 13, alpha: 0.98, halo: false });
          }
        } else {
          V.poly(P, patch, { fill: colGrad, stroke: colGrad, alpha: 0.2 });
        }

        // Curva di livello passante per P sul piano base (tratteggiata) per mostrare ∇f ⊥ curva
        if (grid.valid) {
          const pGrps = getHighlightContour(grid, z0, 'p');
          for (const grp of pGrps) {
            for (const poly of grp.polylines) {
              if (poly.length < 2) continue;
              const ptsP = poly.map(([x, y]) => [x, y, zBase + 0.028]);
              if (gl) m3.line(ptsP, { color: M.text, width: 1.6, alpha: 0.55, dashed: true, dashPx: 5 });
            }
          }
        }

        // Freccia 3D del gradiente ∇f sul piano base
        const gLen = gradArrowScale(gradNorm, R);
        if (gLen > 0.05) {
          const gx = (fx / gradNorm) * gLen;
          const gy = (fy / gradNorm) * gLen;
          const tip = [x0 + gx, y0 + gy, zBase + 0.032];
          if (gl) {
            m3.arrow([x0, y0, zBase + 0.032], tip, { color: colGrad, widthPx: 3.4, tipPx: 13, alpha: 0.98 });
          } else {
            V.arrow(P, [x0, y0, zBase + 0.032], tip, { color: colGrad, width: 3 });
          }
          if (!still) {
            const [lx, ly] = V.S(P, tip[0], tip[1], tip[2]);
            const [bx, by] = V.S(P, x0, y0, zBase + 0.032);
            const dl = Math.hypot(lx - bx, ly - by) || 1;
            tex(P, lx + ((lx - bx) / dl) * 20, ly + ((ly - by) / dl) * 18, '\\nabla f', {
              size: 16, color: colGrad, halo: M.bg,
            });
          }
        }
      }

      if (!still) {
        const [px, py] = S.pScreen;
        tex(P, px + 14, py - 14, 'P', { size: 15, color: colCut, halo: M.bg, align: 'left' });
      }
    }
  } else {
    S.pScreen = null;
    S.p0Screen = null;
  }

  // 7) Assi 3D x, y, z puliti con etichette Computer Modern
  if (!clean) {
    const lz = Math.max(2.6, grid.valid ? grid.zHi + 0.55 : 2.6);
    axes3d(P, V, { origin: [0, 0, 0], lx: R * 1.12, ly: R * 1.12, lz, size: 17, snap: still });
  }
}

/* ---------------- Disegno 2D (mappa a curve di livello) ---------------- */

function drawColorbar(P, M, grid, cLevel) {
  if (typeof document !== 'undefined' && document.body.classList.contains('deriving')) return;
  const cam = P.cam;
  const kpEl = typeof document !== 'undefined' ? document.getElementById('keyParams') : null;
  const kpRect = kpEl && !kpEl.classList.contains('hidden') ? kpEl.getBoundingClientRect() : null;
  const pad = cam.padFn?.() ?? { top: 68, bottom: 72, left: 20, right: 20 };

  const x = 18;
  // Il riquadro della colorbar parte da top - 22: lasciamo un margine netto sotto .kp-dock
  const top = Math.max(pad.top + 30, kpRect ? Math.ceil(kpRect.bottom) + 36 : pad.top + 30);
  const availH = cam.h - pad.bottom - 20 - top;
  if (availH < 64) return;
  const h = Math.min(200, availH);
  const w = 14;
  const ctx = P.ctx;
  const dark = !!M.dark;

  ctx.save();
  // Sfondo card opaco quanto basta per evitare che le tacche dell'asse traspaiano
  ctx.fillStyle = dark ? 'rgba(14, 16, 22, 0.90)' : 'rgba(246, 243, 234, 0.95)';
  ctx.strokeStyle = dark ? 'rgba(255,255,255,0.12)' : 'rgba(35,33,28,0.14)';
  ctx.lineWidth = 1;
  if (ctx.roundRect) {
    ctx.beginPath();
    ctx.roundRect(x - 6, top - 22, w + 56, h + 44, 10);
    ctx.fill();
    ctx.stroke();
  }

  // Barra gradiente verticale
  const grad = ctx.createLinearGradient(0, top + h, 0, top);
  const ramp = dark ? SURFACE_RAMP_DARK : SURFACE_RAMP_LIGHT;
  ramp.forEach((hex, i) => grad.addColorStop(i / (ramp.length - 1), hex));
  ctx.fillStyle = grad;
  ctx.fillRect(x, top, w, h);
  ctx.strokeStyle = dark ? 'rgba(255,255,255,0.28)' : 'rgba(35,33,28,0.32)';
  ctx.lineWidth = 1;
  ctx.strokeRect(x, top, w, h);

  // Tacca quota z = c
  const span = Math.max(1e-4, grid.zHi - grid.zLo);
  const uc = clamp((cLevel - grid.zLo) / span, 0, 1);
  const yc = top + h - uc * h;
  ctx.strokeStyle = M.force;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(x - 3, yc);
  ctx.lineTo(x + w + 5, yc);
  ctx.stroke();
  ctx.restore();

  tex(P, x + w + 8, top + 2, tn(grid.zHi, 1), { size: 12, color: M.text, align: 'left' });
  tex(P, x + w + 8, top + h - 2, tn(grid.zLo, 1), { size: 12, color: M.text, align: 'left' });
  tex(P, x + w * 0.5, top - 11, 'z', { size: 13, color: M.muted });
  if (Math.abs(yc - top) > 16 && Math.abs(yc - (top + h)) > 16) {
    tex(P, x + w + 8, yc, `c=${tn(cLevel, 1)}`, { size: 11.5, color: M.force, align: 'left' });
  }
}

function draw2D(P, p, ui) {
  const M = P.M ?? palette(P.c);
  const ctx = P.ctx;
  const dark = !!M.dark;
  const still = !!ui?.snapshot;
  const clean = typeof document !== 'undefined' && document.body.classList.contains('clean-capture');
  const R = clamp(Number(p.range) || 3.5, 2, 6);
  const grid = getGrid(p);
  const cf = getCompiled(p.expr);
  const fn = cf.ok ? cf.fn : () => NaN;
  const cLevel = Number(p.cLevel) || 0;
  const x0 = clamp(Number(p.x0) || 0, -R, R);
  const y0 = clamp(Number(p.y0) || 0, -R, R);
  const colCut = M.force;
  const colGrad = M.vec.applied;

  drawPlaneGrid(ctx, P.cam, M);

  // 1) Mappa di calore morbida in [-R, R] × [-R, R]
  const heat = getHeatmap(grid, dark);
  if (heat) {
    const [sx0, syTop] = P.S(-R, R);
    const [sx1, syBot] = P.S(R, -R);
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(heat, sx0, syTop, sx1 - sx0, syBot - syTop);
    ctx.strokeStyle = dark ? 'rgba(255,255,255,0.28)' : 'rgba(35,33,28,0.32)';
    ctx.lineWidth = 1.4;
    ctx.strokeRect(sx0, syTop, sx1 - sx0, syBot - syTop);
    ctx.restore();
  }

  // 2) Curve di livello Marching Squares
  if (p.contours && grid.valid) {
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.strokeStyle = dark ? 'rgba(11, 11, 13, 0.56)' : 'rgba(255, 255, 255, 0.65)';
    ctx.lineWidth = 1.35;
    for (const grp of S.contours) {
      ctx.beginPath();
      for (const poly of grp.polylines) {
        if (poly.length < 2) continue;
        poly.forEach(([x, y], i) => {
          const [sx, sy] = P.S(x, y);
          if (i === 0) ctx.moveTo(sx, sy);
          else ctx.lineTo(sx, sy);
        });
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  // 3) Curva evidenziata z = cLevel (oro)
  if ((p.contours || p.plane) && grid.valid) {
    const cGrps = getHighlightContour(grid, cLevel, 'c');
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    for (const grp of cGrps) {
      // Halo morbido
      ctx.strokeStyle = dark ? 'rgba(11,11,13,0.65)' : 'rgba(255,255,255,0.75)';
      ctx.lineWidth = 5.0;
      ctx.beginPath();
      for (const poly of grp.polylines) {
        if (poly.length < 2) continue;
        poly.forEach(([x, y], i) => {
          const [sx, sy] = P.S(x, y);
          if (i === 0) ctx.moveTo(sx, sy);
          else ctx.lineTo(sx, sy);
        });
      }
      ctx.stroke();
      ctx.strokeStyle = colCut;
      ctx.lineWidth = 2.6;
      ctx.stroke();
    }
    ctx.restore();
  }

  // Assi cartesiani adimensionali sopra la mappa
  if (!still && !clean) drawPlaneAxes(P, M, { unit: '' });

  // 4) Punto P(x0, y0) trascinabile + curva di livello per P + gradiente ∇f perpendicolare
  const ptInfo = cf.ok ? partials(fn, x0, y0) : { ok: false, z0: NaN, fx: NaN, fy: NaN, gradNorm: NaN };
  if (Number.isFinite(ptInfo.z0) && Math.abs(ptInfo.z0) <= Z_CLIP && grid.valid) {
    const pGrps = getHighlightContour(grid, ptInfo.z0, 'p');
    ctx.save();
    ctx.setLineDash([5, 5]);
    ctx.lineWidth = 1.8;
    ctx.strokeStyle = dark ? 'rgba(255,255,255,0.82)' : 'rgba(25,22,18,0.75)';
    ctx.beginPath();
    for (const grp of pGrps) {
      for (const poly of grp.polylines) {
        if (poly.length < 2) continue;
        poly.forEach(([x, y], i) => {
          const [sx, sy] = P.S(x, y);
          if (i === 0) ctx.moveTo(sx, sy);
          else ctx.lineTo(sx, sy);
        });
      }
    }
    ctx.stroke();
    ctx.restore();
  }

  const [px, py] = P.S(x0, y0);
  S.pScreen = [px, py];
  S.p0Screen = null;

  if (ptInfo.ok && ptInfo.gradNorm > 1e-4) {
    const gLen = gradArrowScale(ptInfo.gradNorm, R);
    const gx = (ptInfo.fx / ptInfo.gradNorm) * gLen;
    const gy = (ptInfo.fy / ptInfo.gradNorm) * gLen;
    const [tx, ty] = P.S(x0 + gx, y0 + gy);
    const tip = arrowS(ctx, px, py, tx, ty, colGrad, { width: 3.2, tip: 12, halo: M.bg });
    if (!still && tip && tip.len > 14) {
      const lbl = '\\nabla f';
      const lw = texWidth(P, lbl, 16);
      const lx = clamp(tip.x + tip.ux * 20, lw / 2 + 8, P.cam.w - lw / 2 - 8);
      const ly = clamp(tip.y + tip.uy * 20, 68, P.cam.h - 70);
      tex(P, lx, ly, lbl, { size: 16, color: colGrad, halo: M.bg });
    }
  }

  // Maniglia del punto P
  ctx.save();
  if (S.draggingP) {
    ctx.fillStyle = colGrad;
    ctx.globalAlpha = 0.25;
    ctx.beginPath();
    ctx.arc(px, py, 20, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.fillStyle = colCut;
  ctx.strokeStyle = dark ? '#0b0b0d' : '#ffffff';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(px, py, 7.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  if (!still && !clean) {
    tex(P, px - 14, py - 14, 'P', { size: 15, color: M.text, halo: M.bg, align: 'right' });
    if (grid.valid) drawColorbar(P, M, grid, cLevel);
  }
}

/* ---------------- Stile pannello ispettore ---------------- */

function ensurePanelStyle() {
  if (typeof document === 'undefined' || document.getElementById('sf-panel-style')) return;
  const st = document.createElement('style');
  st.id = 'sf-panel-style';
  st.textContent = `
    .sf-expr-box { display: flex; flex-direction: column; gap: 6px; margin-bottom: 10px; }
    .sf-expr-row { display: flex; align-items: center; gap: 8px; }
    .sf-tag { font: 600 13px/1 KaTeX_Math, "Times New Roman", serif; font-style: italic; white-space: nowrap; color: var(--c-vel); }
    .sf-inp-wrap { flex: 1; display: flex; align-items: center; border: 1px solid var(--panel-border); border-left: 3px solid var(--c-vel); border-radius: 9px; background: var(--c-bg); overflow: hidden; }
    .sf-inp-wrap.is-err { border-color: var(--danger); border-left-color: var(--danger); }
    .sf-inp { flex: 1; min-width: 0; border: 0; background: transparent; color: var(--c-text); padding: 9px 10px; font: 500 14px/1.2 ui-monospace, SFMono-Regular, Menlo, monospace; outline: none; -webkit-user-select: text; user-select: text; }
    .sf-clr { border: 0; background: transparent; color: var(--c-muted); width: 34px; height: 38px; cursor: pointer; font-size: 16px; display: grid; place-items: center; }
    .sf-clr:hover { color: var(--c-text); background: var(--ui-hover); }
    .sf-err { font-size: 12px; color: var(--danger); padding-left: 52px; line-height: 1.3; }
    .sf-chips { display: flex; flex-wrap: wrap; gap: 5px; margin: 2px 0 4px; }
    .sf-chip { border: 1px solid var(--panel-border); background: var(--ui-hover); color: var(--c-text); border-radius: 8px; padding: 6px 10px; font: 500 12.5px/1 var(--ui-font); min-height: 34px; cursor: pointer; transition: background 0.12s, border-color 0.12s; }
    .sf-chip:hover { border-color: var(--c-vel); }
    .sf-chip.on { background: var(--accent-soft); border-color: var(--c-vel); color: var(--c-text); }
    .sf-hint { font-size: 11.8px; color: var(--c-muted); margin: 0 0 4px; line-height: 1.35; }
  `;
  document.head.appendChild(st);
}

/* ---------------- Parametri ---------------- */

const PARAM_DEFS = [
  {
    key: 'scene',
    type: 'select',
    label: 'Scenario',
    value: 'graph',
    tune: true,
    options: [
      { value: 'graph', label: 'Graficatore libero' },
      { value: 'contours', label: 'Curve di livello e taglio z = c' },
      { value: 'tangent', label: 'Piano tangente e gradiente ∇f' },
    ],
  },
  {
    key: 'expr',
    type: 'text',
    label: 'f(x, y) =',
    value: '2*sin(r)/(r+0.4)',
    placeholder: 'es. (x^2-y^2)/3',
    hidden: true,
    tune: true,
  },
  { key: 'cLevel', label: 'Quota taglio z = c', short: 'c', unit: '', min: -2.5, max: 2.5, step: 0.05, value: 0.5, quick: true, live: true, tune: true, snap: [0] },
  { key: 'x0', label: 'Punto x₀', short: 'x₀', unit: '', min: -3, max: 3, step: 0.05, value: 1.0, quick: true, live: true, tune: true, snap: [0] },
  { key: 'y0', label: 'Punto y₀', short: 'y₀', unit: '', min: -3, max: 3, step: 0.05, value: 0.8, quick: true, live: true, tune: true, snap: [0] },
  { key: 'opacity', label: 'Opacità superficie', short: 'α', unit: '', min: 0.25, max: 1.0, step: 0.01, value: 0.86, live: true, tune: true },
  { key: 'range', label: 'Dominio [-R, R]', short: 'R', unit: '', min: 2, max: 6, step: 0.25, value: 3.5, live: true, tune: true },
  // Toggle memorizzati in p (esposti in quickbar e in #btn3d)
  { key: 'grid', type: 'toggle', label: 'Griglia UV', value: true, hidden: true, tune: true },
  { key: 'contours', type: 'toggle', label: 'Curve di livello', value: true, hidden: true, tune: true },
  { key: 'plane', type: 'toggle', label: 'Piano z = c', value: false, hidden: true, tune: true },
  { key: 'tangent', type: 'toggle', label: 'Piano tangente & ∇f', value: false, hidden: true, tune: true },
  { key: 'sections', type: 'toggle', label: 'Sezioni parziali', value: false, hidden: true, tune: true },
  { key: 'show3d', type: 'toggle', label: 'Vista 3D', value: true, hidden: true, tune: true },
];

const byKey = Object.fromEntries(PARAM_DEFS.map(d => [d.key, d]));

/* ---------------- Esportazione esperimento ---------------- */

export default {
  id: 'surfaces',
  subject: 'matematica',
  title: 'Superfici z = f(x, y)',
  short: 'Superfici 3D',
  subtitle: 'Graficatore 3D/2D, curve di livello, piano tangente e gradiente',
  panelTitle: 'Superfici z = f(x, y)',
  axes: true,
  noSim: true,
  keepPanels: ['formulas'],
  params: PARAM_DEFS,
  graphs: [],

  get presets() {
    return [
      {
        label: 'Graficatore libero (Onde)',
        values: { scene: 'graph', ...SCENARIO_DEFAULTS.graph },
      },
      {
        label: 'Curve di livello e taglio z = c (Sella)',
        values: { scene: 'contours', ...SCENARIO_DEFAULTS.contours },
      },
      {
        label: 'Piano tangente e gradiente ∇f (Gaussiana)',
        values: { scene: 'tangent', ...SCENARIO_DEFAULTS.tangent },
      },
    ];
  },

  toggles() {
    const p = () => S.curParams;
    const set = (k, v) => {
      if (!S.curParams) return;
      S.curParams[k] = !!v;
      S.api?.refresh?.();
    };
    return [
      { key: 'grid', label: 'Griglia UV sulla superficie', short: 'Griglia UV', icon: 'grid2d', get: () => !!p()?.grid, set: v => set('grid', v) },
      { key: 'contours', label: 'Curve di livello', short: 'Curve di livello', icon: 'contours', get: () => !!p()?.contours, set: v => set('contours', v) },
      { key: 'plane', label: 'Piano orizzontale z = c', short: 'Piano z = c', icon: 'epsBand', get: () => !!p()?.plane, set: v => set('plane', v) },
      { key: 'tangent', label: 'Piano tangente e gradiente ∇f', short: 'Piano tangente & ∇f', icon: 'vel', get: () => !!p()?.tangent, set: v => set('tangent', v) },
      { key: 'sections', label: 'Sezioni parziali x = x₀ e y = y₀', short: 'Sezioni parziali', icon: 'trace', get: () => !!p()?.sections, set: v => set('sections', v) },
      { key: 'show3d', label: 'Vista 3D: superficie nello spazio', short: 'Vista 3D', icon: 'cube', get: () => !!p()?.show3d, set: v => set('show3d', v) },
    ];
  },

  mount(api) {
    S.api = api;
    S.frame = 0;
    S.draggingP = false;
    clearTimeout(S.warmTimer);
    S.warmTimer = setTimeout(() => m3.warm3d(), 1200);
  },

  unmount() {
    clearTimeout(S.warmTimer);
    S.draggingP = false;
  },

  buildPanel(body, api) {
    ensurePanelStyle();
    body.innerHTML = '';
    const getP = () => S.curParams ?? {};
    const update = (k, v) => {
      const p = getP();
      p[k] = v;
      if (k === 'expr') getCompiled(v);
      api.refresh();
      S.panelSync?.();
    };

    // Input espressione f(x, y)
    const box = el('div', 'sf-expr-box');
    const row = el('div', 'sf-expr-row');
    const tag = el('span', 'sf-tag', 'f(x, y) =');
    const wrap = el('div', 'sf-inp-wrap');
    const inp = document.createElement('input');
    inp.type = 'text';
    inp.className = 'sf-inp';
    inp.placeholder = 'es. (x^2-y^2)/3';
    inp.autocomplete = 'off';
    inp.autocapitalize = 'off';
    inp.autocorrect = 'off';
    inp.spellcheck = false;
    const clr = el('button', 'sf-clr', '×');
    clr.type = 'button';
    clr.title = 'Svuota espressione';
    clr.setAttribute('aria-label', 'Svuota espressione');
    wrap.append(inp, clr);
    row.append(tag, wrap);

    const errEl = el('div', 'sf-err');
    errEl.hidden = true;

    const chips = el('div', 'sf-chips');
    const chipBtns = [];
    for (const pr of SURFACE_PRESETS) {
      const b = el('button', 'sf-chip', pr.label);
      b.type = 'button';
      b.onclick = () => {
        const p = getP();
        p.expr = pr.expr;
        if (pr.range != null) p.range = pr.range;
        if (pr.cLevel != null) p.cLevel = pr.cLevel;
        if (pr.x0 != null) p.x0 = pr.x0;
        if (pr.y0 != null) p.y0 = pr.y0;
        inp.value = pr.expr;
        getCompiled(pr.expr);
        api.refresh();
        S.panelSync?.();
      };
      chipBtns.push([pr.expr, b]);
      chips.appendChild(b);
    }

    const hint = el('p', 'sf-hint', 'Supporta x, y, r = √(x²+y²), sin/sen, cos, tan/tg, exp, ln, sqrt, abs, |…|, 0,5 e prodotti impliciti come 2xy.');
    box.append(row, errEl, chips, hint);
    body.appendChild(box);

    inp.addEventListener('input', () => update('expr', inp.value));
    clr.onclick = () => { inp.value = ''; update('expr', ''); inp.focus(); };

    // Slider
    const sliders = ['cLevel', 'x0', 'y0', 'opacity', 'range'].map(k =>
      api.control(byKey[k], () => Number(getP()[k] ?? byKey[k].value), v => update(k, v))
    );
    sliders.forEach(s => body.appendChild(s));

    const syncVis = () => {
      const p = getP();
      if (document.activeElement !== inp && inp.value !== (p.expr ?? '')) {
        inp.value = p.expr ?? '';
      }
      const cf = getCompiled(p.expr);
      wrap.classList.toggle('is-err', !cf.ok);
      errEl.hidden = cf.ok;
      errEl.textContent = cf.ok ? '' : (cf.error ?? 'Espressione non valida');
      const ek = exprNormKey(p.expr);
      for (const [val, b] of chipBtns) b.classList.toggle('on', exprNormKey(val) === ek);
    };
    S.panelSync = syncVis;
    syncVis();
  },

  init(p) {
    S.curParams = p;
    const st = { t: 0 };
    S.curState = st;
    getCompiled(p.expr);
    S.panelSync?.();
    return st;
  },

  step() {},
  done: () => true,
  sample: s => ({ t: s.t }),

  retune(_st, p, old) {
    S.curParams = p;
    if (old && old.scene !== p.scene) {
      applyScenarioToParams(p, p.scene);
    }
    if (old && old.expr !== p.expr) {
      getCompiled(p.expr);
    }
    S.panelSync?.();
  },

  view(p) {
    const R = clamp(Number(p?.range) || 3.5, 2, 6);
    const pad = R * 0.42;
    return { xmin: -R - pad, xmax: R + pad, ymin: -R - pad, ymax: R + pad };
  },

  drawBackground(ctx, cam, c) {
    const M = palette(c);
    if (S.bgK > 0.001 && S.curParams?.show3d !== false) {
      ctx.clearRect(0, 0, cam.w, cam.h);
      return;
    }
    ctx.fillStyle = M.bg;
    ctx.fillRect(0, 0, cam.w, cam.h);
  },

  orbit(dx, dy, p) {
    return orbit3d('surfaces', !!p?.show3d, dx, dy);
  },

  draw(P, st, p, ui = {}) {
    S.curParams = p;
    S.curState = st;
    const still = !!ui?.snapshot;
    const rm = reducedMotion();
    if (!still) {
      const now = performance.now() / 1000;
      S.dt = Math.min(0.1, now - (S.last || now));
      S.last = S.now = now;
      S.frame = (S.frame || 0) + 1;
    }

    const sig = `${p.scene}|${p.expr}|${p.cLevel}|${p.x0}|${p.y0}|${p.opacity}|${p.range}`;
    if (S.panelSync && sig !== S.lastPanelSig) {
      S.lastPanelSig = sig;
      S.panelSync();
    }

    const M = P.M = palette(P.c);
    const want3d = p.show3d !== false;
    const S3 = { P, snap: still, still: still || rm, R: { now: S.now || 0, dt: S.dt || 0, frame: S.frame || 0 } };
    const V = camera3d(S3, 'surfaces', want3d, -58 * deg, -38 * deg, { up: 'z' });
    const k3 = V.k ?? 0;
    if (!still) { S.V = V; S.is3 = k3 > 0.001; S.k3 = k3; S.bgK = k3; }

    if (k3 > 0.001) {
      if (still) P.ctx.clearRect(0, 0, P.cam.w, P.cam.h);
      draw3D(P, V, p, ui);
    } else {
      P.ctx.fillStyle = M.bg;
      P.ctx.fillRect(0, 0, P.cam.w, P.cam.h);
      draw2D(P, p, ui);
    }
  },

  pointerDown({ wx, wy, sx, sy, api }) {
    const p = S.curParams;
    if (!p) return null;
    const R = clamp(Number(p.range) || 3.5, 2, 6);

    if (S.is3 && S.V && (p.tangent || p.sections)) {
      const hitP = S.pScreen && Math.hypot(sx - S.pScreen[0], sy - S.pScreen[1]) < 28;
      const hitP0 = S.p0Screen && Math.hypot(sx - S.p0Screen[0], sy - S.p0Screen[1]) < 28;
      if (hitP || hitP0) {
        const zPlane = hitP ? S.pHitZ : S.zBase;
        S.draggingP = true;
        return {
          move: ({ wx: nwx, wy: nwy }) => {
            const [ux, uy] = S.V.unproject(nwx, nwy, zPlane);
            p.x0 = Math.round(clamp(ux, -R, R) * 20) / 20;
            p.y0 = Math.round(clamp(uy, -R, R) * 20) / 20;
            api.refresh();
          },
          up: () => { S.draggingP = false; api.refresh(); },
          cancel: () => { S.draggingP = false; },
        };
      }
      return null; // Lascia orbitare la camera 3D
    }

    if (!S.is3 && S.pScreen && Math.hypot(sx - S.pScreen[0], sy - S.pScreen[1]) < 28) {
      S.draggingP = true;
      return {
        move: ({ wx: nwx, wy: nwy }) => {
          p.x0 = Math.round(clamp(nwx, -R, R) * 20) / 20;
          p.y0 = Math.round(clamp(nwy, -R, R) * 20) / 20;
          api.refresh();
        },
        up: () => { S.draggingP = false; api.refresh(); },
        cancel: () => { S.draggingP = false; },
      };
    }

    return S.is3 ? null : { pan: true };
  },

  cursorAt({ sx, sy }) {
    const p = S.curParams;
    if (!p) return null;
    if (S.is3 && !(p.tangent || p.sections)) return 'grab';
    if (S.pScreen && Math.hypot(sx - S.pScreen[0], sy - S.pScreen[1]) < 28) return 'move';
    if (S.is3 && S.p0Screen && Math.hypot(sx - S.p0Screen[0], sy - S.p0Screen[1]) < 28) return 'move';
    return S.is3 ? 'grab' : null;
  },

  // Gradiente nullo in P: il piano tangente diventa orizzontale.
  regime(_st, p) {
    const cf = getCompiled(p.expr), pt = cf.ok ? partials(cf.fn, Number(p.x0) || 0, Number(p.y0) || 0) : null;
    if (!pt?.ok || !(pt.gradNorm < 0.01)) return null;
    return { key: 'stat', up: document.body.classList.contains('guided') ? 0 : 82, color: 'applied', title: '\\text{Punto stazionario}', why: '\\nabla f=(0,\\,0)\\text{: piano tangente orizzontale}' };
  },

  formulas(_st, p) {
    const cf = getCompiled(p.expr);
    const x0 = Number(p.x0) || 0;
    const y0 = Number(p.y0) || 0;
    const cLevel = Number(p.cLevel) || 0;
    const fTex = cf.ok ? surfaceExprToTex(p.expr) : '\\text{espressione non valida}';
    const pt = cf.ok ? partials(cf.fn, x0, y0) : { ok: false, z0: NaN, fx: NaN, fy: NaN, gradNorm: NaN };

    const out = [
      { h: 'Superficie e punto di lavoro' },
      { key: true, tex: `z = f(x, y) = ${fTex}` },
      {
        key: true,
        tex: `f(${tn(x0, 2)};\\, ${tn(y0, 2)}) = ${Number.isFinite(pt.z0) ? Ccol('force', tn(pt.z0, 3)) : '—'}`,
      },
      {
        key: true,
        tex: `${Ccol('applied', '\\nabla f')} = \\left(\\frac{\\partial f}{\\partial x},\\, \\frac{\\partial f}{\\partial y}\\right) = \\left(${pt.ok ? Ccol('normal', tn(pt.fx, 2)) : '—'},\\, ${pt.ok ? Ccol('vel', tn(pt.fy, 2)) : '—'}\\right)`,
      },
      {
        tex: `\\|${Ccol('applied', '\\nabla f')}\\| = ${pt.ok ? Ccol('applied', tn(pt.gradNorm, 3)) : '—'}`,
      },
    ];

    if (p.plane || p.contours) {
      out.push({ tex: `\\text{Curva di livello: } f(x, y) = ${Ccol('force', tn(cLevel, 2))}` });
    }
    if (p.tangent && pt.ok && Number.isFinite(pt.z0)) {
      const sfx = pt.fx >= 0 ? '+' : '-';
      const sfy = pt.fy >= 0 ? '+' : '-';
      out.push({ h: 'Piano tangente in P' });
      out.push({
        tex: `z = ${tn(pt.z0, 2)} ${sfx} ${tn(Math.abs(pt.fx), 2)}(x ${x0 < 0 ? '+' : '-'} ${tn(Math.abs(x0), 2)}) ${sfy} ${tn(Math.abs(pt.fy), 2)}(y ${y0 < 0 ? '+' : '-'} ${tn(Math.abs(y0), 2)})`,
      });
    }
    return out;
  },

  derivation() {
    const grad = CT('applied', '\\nabla f');
    const fx = CT('normal', 'f_x');
    const fy = CT('vel', 'f_y');
    const planeEq = `z = f(x_0, y_0) + ${fx}\\,(x - x_0) + ${fy}\\,(y - y_0)`;
    const orthoEq = `${grad}(x_0, y_0) \\perp \\gamma'(0)`;
    return [
      {
        id: 'tangent_plane',
        title: 'Equazione del piano tangente',
        result: planeEq,
        steps: [
          { tex: 'z = f(x_0, y_0) + a(x - x_0) + b(y - y_0)', note: 'Se f è differenziabile in (x₀, y₀), il piano tangente passa per P e ha due pendenze a e b' },
          { tex: `y = y_0 \\to \\frac{\\partial z}{\\partial x} = a = ${fx}(x_0, y_0)`, note: 'Sezionando con y = y₀ otteniamo la derivata parziale rispetto a x' },
          { tex: `x = x_0 \\to \\frac{\\partial z}{\\partial y} = b = ${fy}(x_0, y_0)`, note: 'Sezionando con x = x₀ otteniamo la derivata parziale rispetto a y' },
          { tex: planeEq, note: 'Sostituiamo a e b: è la migliore approssimazione lineare di f vicino a P' },
          { box: planeEq, note: 'Piano tangente al grafico di f nel punto P' },
        ],
      },
      {
        id: 'grad_ortho',
        title: 'Gradiente ortogonale alle curve di livello',
        result: orthoEq,
        steps: [
          { tex: 'f(\\gamma(t)) = c', note: 'f differenziabile; γ(t) = (x(t), y(t)) è una curva derivabile dentro il livello c' },
          { tex: '\\frac{\\mathrm{d}}{\\mathrm{d}t} f(\\gamma(t)) = 0', note: 'Derivando entrambi i membri rispetto a t la costante si annulla' },
          { tex: `${fx}\\,x'(t) + ${fy}\\,y'(t) = 0`, note: 'Applichiamo la regola della catena in due variabili' },
          { tex: `${grad}(\\gamma(t)) \\cdot \\gamma'(t) = 0`, note: 'Il primo membro è il prodotto scalare tra gradiente e tangente' },
          { tex: orthoEq, note: 'Prodotto scalare nullo significa ortogonalità' },
          { box: orthoEq, note: 'Se ∇f ≠ 0 è perpendicolare alla curva di livello e indica la direzione di massima crescita' },
        ],
      },
    ];
  },

  lesson: {
    base: { ...SCENARIO_DEFAULTS.graph, scene: 'graph', show3d: true },
    steps: [
      {
        title: 'Leggere la superficie in 3D',
        say: 'Il colore codifica la quota $z$: dal blu in basso all’oro e al corallo in alto. Le linee sul piano base sono le **curve di livello** $f(x, y) = c$ proiettate dall’alto.',
      },
      {
        title: 'Tagliare la sella con il piano z = c',
        set: { ...SCENARIO_DEFAULTS.contours, scene: 'contours', show3d: true },
        say: 'Nella sella $z = (x^2 - y^2)/3$ l’intersezione con il piano orizzontale $z = c$ è un’iperbole. Con $c > 0$ i due rami si aprono lungo l’asse $x$.',
        goal: {
          ask: 'Prova tu: porta la quota $c$ sotto $-0{,}4$ e guarda da che parte si aprono i rami.',
          only: ['cLevel'],
          test: p => (p.cLevel ?? 0) <= -0.4,
          ok: 'Per $c < 0$ i rami si aprono lungo l’asse $y$. Per $c = 0$ l’iperbole diventa una coppia di rette, $y = \\pm x$.',
        },
      },
      {
        title: 'Piano tangente e sezioni parziali',
        derive: 'tangent_plane',
        set: { ...SCENARIO_DEFAULTS.tangent, scene: 'tangent', show3d: true },
        say: 'Si fissa una variabile alla volta. La sezione $y = y_0$ (verde) ha in $P$ pendenza $\\partial f/\\partial x$, la sezione $x = x_0$ (ciano) ha pendenza $\\partial f/\\partial y$: insieme determinano il piano tangente.',
      },
      {
        title: 'Gradiente ∇f sulla mappa 2D',
        derive: 'grad_ortho',
        set: { ...SCENARIO_DEFAULTS.tangent, scene: 'tangent', show3d: false },
        say: 'Dall’alto si vede che il vettore $[applied \\nabla f]$ esce da $P$ perpendicolare alla curva di livello tratteggiata e punta verso i valori più alti. Trascina $P$ sulla mappa: succede in ogni punto in cui $\\nabla f \\neq 0$.',
      },
    ],
  },

  theory: `
<h2>Superfici $z = f(x, y)$ e curve di livello</h2>
<p>Una funzione reale di due variabili $f : D \\subset \\mathbb{R}^2 \\to \\mathbb{R}$ si rappresenta nello spazio tramite il suo grafico: la superficie $z = f(x, y)$.</p>

<h3>Curve di livello</h3>
<div class="box">$$\\Gamma_c = \\{(x, y) \\in D : f(x, y) = c\\}$$
Geometricamente, $\\Gamma_c$ è la proiezione sul piano $xy$ dell’intersezione tra la superficie e il piano orizzontale $z = c$. Se i livelli $c$ sono equidistanti, dove le curve sono più fitte la superficie è più ripida.</div>

<h3>Derivate parziali e gradiente</h3>
<p>Fissando $y = y_0$ si ottiene la sezione $x \\mapsto f(x, y_0)$, la cui derivata in $x_0$ è $\\frac{\\partial f}{\\partial x}$. Analogamente, fissando $x = x_0$ si ottiene $\\frac{\\partial f}{\\partial y}$. I due valori formano il <b>vettore gradiente</b>:</p>
<div class="box">$$\\nabla f(x_0, y_0) = \\left(\\frac{\\partial f}{\\partial x}(x_0, y_0),\\; \\frac{\\partial f}{\\partial y}(x_0, y_0)\\right)$$
Se $f$ è differenziabile e $\\nabla f \\neq 0$, il gradiente è <b>ortogonale</b> alla curva di livello passante per $(x_0, y_0)$ e indica la direzione di massima crescita di $f$ (con pendenza pari a $\\|\\nabla f\\|$).</div>

<h3>Piano tangente</h3>
<p>Se $f$ è differenziabile in $(x_0, y_0)$, il piano tangente alla superficie in $P(x_0, y_0, f(x_0, y_0))$ ha equazione:</p>
<div class="box">$$z = f(x_0, y_0) + f_x(x_0, y_0)(x - x_0) + f_y(x_0, y_0)(y - y_0)$$</div>

<h3>Esercizi</h3>
<details><summary>1. Descrivi le curve di livello di $f(x, y) = (x^2 + y^2)/4$.</summary>
<p>Per $c &gt; 0$ si ha $x^2 + y^2 = 4c$: circonferenze concentriche di raggio $2\\sqrt{c}$. Per $c = 0$ solo l’origine $(0, 0)$; per $c &lt; 0$ l’insieme è vuoto.</p></details>
<details><summary>2. Calcola $\\nabla f(1, 2)$ per la sella $f(x, y) = (x^2 - y^2)/3$.</summary>
<p>Le derivate parziali sono $f_x = \\frac{2x}{3}$ e $f_y = -\\frac{2y}{3}$. In $(1, 2)$ si ottiene $\\nabla f(1, 2) = \\left(\\frac{2}{3}, -\\frac{4}{3}\\right)$, di norma $\\frac{2\\sqrt{5}}{3}$.</p></details>
<details><summary>3. Perché il gradiente si annulla nell’origine sia per il paraboloide che per la sella?</summary>
<p>Perché $(0, 0)$ è un <b>punto stazionario</b> ($\\nabla f = (0, 0)$) con piano tangente orizzontale $z = 0$: nel paraboloide è un minimo globale, nella sella un punto di sella.</p></details>
`,
};
