// Onde elettromagnetiche: onda piana 3D (lineare, circolare, ellittica) e radiazione da carica/dipolo oscillante.
import { clamp, deg, niceStep } from '../core/math.js';
import { fibonacciSphere } from '../core/electric.js';
import {
  drawPlaneAxes, drawFieldLinesM, chargeDisk, arrowS,
  tex, texBox, isAxesShown,
} from '../core/manim.js';
import { Stage, CT } from '../core/annot.js';
import { camera3d, background3d, orbit3d, axes3d } from '../core/view3d.js';
import { space3d } from '../core/space3d.js';
import * as m3 from '../core/manim3d.js';
import {
  C0, C_VIS, PARAMS, PRESETS,
  waveSpecs, planeField, dipoleChargeState, dipoleFieldAt, fieldAtProbe,
  init, step, done, snapshot, stateAt, resumeFrom, sample, formulas, graphs, THEORY,
} from './emwave-phys.js';

const stage = new Stage();
const X_EXT = 2.10;      // semilunghezza dell'onda lungo x (ampia e leggibile)
const N_COMB = 46;       // vettori equispaziati che disegnano la sinusoide (niente contorno)
const N_DIP_R = 104;     // campioni radiali lungo ciascuna linea del dipolo
const R_MAX_DIP = 2.05;  // raggio massimo delle linee del dipolo radiante (m)
const DIP_DIRS_3D = fibonacciSphere(24);

let CAM = null;
let HAND = { rawY: 0, y: 0, v: 0, hist: [], lastT: 0 };

function resetHand() {
  HAND = { rawY: 0, y: 0, v: 0, hist: [], lastT: 0 };
}

function recordHand(nowT) {
  if (!HAND.hist.length) {
    HAND.hist.push({ t: nowT, y: HAND.y, v: 0 });
    HAND.lastT = nowT;
    return;
  }
  const dt = nowT - HAND.lastT;
  if (dt < 1 / 240) return;
  const ky = 1 - Math.exp(-dt / 0.024);
  const prevY = HAND.y;
  HAND.y += (HAND.rawY - HAND.y) * ky;
  const rv = (HAND.y - prevY) / dt;
  const kv = 1 - Math.exp(-dt / 0.045);
  HAND.v += (rv - HAND.v) * kv;
  HAND.hist.push({ t: nowT, y: HAND.y, v: HAND.v });
  const keepFrom = nowT - (R_MAX_DIP / C_VIS + 0.7);
  while (HAND.hist.length > 2 && HAND.hist[1].t < keepFrom) HAND.hist.shift();
  HAND.lastT = nowT;
}

const waveClock = (s, p, still) => (p.mode === 'dipole' && p.drive === 'hand' && !still ? performance.now() / 1000 : s.t);
const visAmp = p => 0.44 + 0.56 * (clamp(p.E0, 10, 300) / 300);
const smooth01 = (a, b, x) => { const u = clamp((x - a) / (b - a), 0, 1); return u * u * (3 - 2 * u); };
const endFade = x => smooth01(0, 0.28, X_EXT - Math.abs(x));

// Rampa cromatica oro/ambra dedicata al campo elettrico E (distinta dal teal B e da elettrostatica).
function rampE(M) {
  return M.dark
    ? ['#4f3314', '#8f5c22', '#C9843B', M.field, '#FFE2AD']
    : ['#dfc39b', '#cf9452', M.field, '#9c4308', '#752c04'];
}

/* ---------------- Etichette, simbolo B e punto sonda neutri ---------------- */

function labelAvoid(P, M, candidates) {
  const placed = [];
  for (const c of candidates) {
    if (!c) continue;
    const B = texBox(P, c.text, c.size ?? 16);
    const hw = B.w / 2 + 5, hh = (B.bot - B.top) / 2 + 5;
    if (placed.some(q => Math.abs(q.x - c.x) < rBoxOverlap(q.hw, hw) && Math.abs(q.y - c.y) < rBoxOverlap(q.hh, hh))) continue;
    placed.push({ x: c.x, y: c.y, hw, hh });
    tex(P, c.x, c.y, c.text, { size: c.size ?? 16, color: c.color, halo: M.bg, alpha: c.alpha ?? 1 });
  }
}
const rBoxOverlap = (a, b) => a + b;

function drawBSymbol(ctx, cx, cy, r, out, M, alpha = 1, lineWidth = 1.55) {
  if (alpha <= 0.02 || r < 2.2) return;
  ctx.save();
  // Disco pieno del colore di fondo sotto al simbolo: impedisce all'asse o al fronte d'onda di tagliare dot/cross.
  ctx.globalAlpha = Math.min(1, alpha * 1.15);
  ctx.fillStyle = M.bg;
  ctx.beginPath(); ctx.arc(cx, cy, r + 1.2, 0, Math.PI * 2); ctx.fill();

  ctx.globalAlpha = alpha;
  ctx.strokeStyle = ctx.fillStyle = M.vec.spring;
  ctx.lineWidth = lineWidth;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
  if (out) {
    ctx.beginPath(); ctx.arc(cx, cy, Math.max(1.5, r * 0.32), 0, Math.PI * 2); ctx.fill();
  } else {
    const d = r * 0.56;
    ctx.beginPath(); ctx.moveTo(cx - d, cy - d); ctx.lineTo(cx + d, cy + d);
    ctx.moveTo(cx + d, cy - d); ctx.lineTo(cx - d, cy + d); ctx.stroke();
  }
  ctx.restore();
}

function drawProbeDot2D(ctx, ox, oy, M) {
  ctx.save();
  ctx.fillStyle = M.bg; ctx.strokeStyle = M.text; ctx.lineWidth = 1.8;
  ctx.beginPath(); ctx.arc(ox, oy, 5.2, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = M.text;
  ctx.beginPath(); ctx.arc(ox, oy, 2.0, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

/* ---------------- Onda piana (gerarchia Manim a 3 livelli) ---------------- */

function drawPlaneWave3D(S, V, t, p, still, k) {
  const { P, M } = S;
  const hMax = visAmp(p), scVis = hMax / Math.max(p.E0, 1);
  const scB = scVis * C0 * 0.80;
  const gl = m3.is3dActive() && !still;

  // Onda piana come pura serie di vettori ortogonali E (oro) e B (verde acqua), senza contorno né veli.
  const eA = (M.dark ? 0.86 : 0.90) * k, bA = (M.dark ? 0.80 : 0.84) * k;
  for (let i = 1; i < N_COMB; i++) {
    const x = -X_EXT + (2 * X_EXT * i) / N_COMB;
    const ef = endFade(x);
    if (ef < 0.06) continue;
    const f = planeField(x, t, p);
    const ey = f.Ey * scVis, ez = f.Ez * scVis;
    const by = f.By * scB, bz = f.Bz * scB;
    const eL = Math.hypot(ey, ez), bL = Math.hypot(by, bz);
    if (gl) {
      if (p.showE && eL > 0.015) {
        m3.arrow([x, 0, 0], [x, ey, ez], { color: M.field, widthPx: 1.45, tipPx: 6.8, alpha: eA * ef * smooth01(0.015, 0.09, eL), halo: false });
      }
      if (p.showB && bL > 0.015) {
        m3.arrow([x, 0, 0], [x, by, bz], { color: M.vec.spring, widthPx: 1.45, tipPx: 6.8, alpha: bA * ef * smooth01(0.015, 0.09, bL), halo: false });
      }
    } else {
      const draw2 = (v0, v1, col, a) => {
        const [a0, b0] = P.S(...V.p(...v0)), [c0, d0] = P.S(...V.p(...v1));
        if (Math.hypot(c0 - a0, d0 - b0) > 4) arrowS(P.ctx, a0, b0, c0, d0, col, { width: 1.45, tip: 6.4, alpha: a * ef });
      };
      if (p.showE) draw2([x, 0, 0], [x, ey, ez], M.field, eA);
      if (p.showB) draw2([x, 0, 0], [x, by, bz], M.vec.spring, bA);
    }
  }

  const curlLabels = [];
  if (p.pol === 'linear' && p.showCurl !== false && (p.showE || p.showB)) {
    const sp = waveSpecs(p), xLim = X_EXT - 0.30;
    const xpProbe = p.showProbe !== false ? clamp(p.xp, -1.6, 1.6) : 99;
    const mMin = Math.ceil((-xLim * sp.k - sp.omegaVis * t - Math.PI / 2) / Math.PI);
    const mMax = Math.floor((xLim * sp.k - sp.omegaVis * t - Math.PI / 2) / Math.PI);
    const rC = clamp(0.14 + 0.14 * hMax, 0.17, 0.25), aC = rC * 0.72;
    let bestAmp = null, bestFar = null, dAmp = 99, dFar = 99;
    for (let m = mMin; m <= mMax; m++) {
      const xm = (sp.omegaVis * t + Math.PI / 2 + m * Math.PI) / sp.k;
      const isEven = (((m % 2) + 2) % 2) === 0;
      const pFade = p.showProbe !== false ? (0.45 + 0.55 * smooth01(0.08, 0.34, Math.abs(xm - xpProbe))) : 1;
      const cA = endFade(xm) * pFade * k;
      if (cA < 0.08) continue;
      if (isEven && p.showB) {
        if (gl) {
          // Ampère-Maxwell: ∂E/∂t (+y) genera rotore ∇×B in senso orario da +y (cos a, 0, sin a con a decrescente).
          m3.arcArrow([xm, 0, 0], rC, 165 * deg, 25 * deg, { axis: 'y', color: M.vec.spring, widthPx: 2.0, tipPx: 8.2, alpha: 0.86 * cA });
          m3.arcArrow([xm, 0, 0], rC, 345 * deg, 205 * deg, { axis: 'y', color: M.vec.spring, widthPx: 2.0, tipPx: 8.2, alpha: 0.86 * cA });
          m3.arrow([xm, -aC, 0], [xm, aC, 0], { color: M.field, widthPx: 1.85, tipPx: 7.5, alpha: 0.88 * cA, halo: false });
        }
        const score = Math.abs(xm + 0.25) + (Math.abs(xm - xpProbe) < 0.36 ? 2.5 : 0);
        if (score < dAmp) { dAmp = score; bestAmp = { x: xm, a: cA }; }
      } else if (!isEven && p.showE) {
        if (gl) {
          // Faraday-Lenz: −∂B/∂t (+z) genera rotore ∇×E nel piano xy (a crescente).
          m3.arcArrow([xm, 0, 0], rC, 25 * deg, 165 * deg, { axis: 'z', color: M.field, widthPx: 2.0, tipPx: 8.2, alpha: 0.86 * cA });
          m3.arcArrow([xm, 0, 0], rC, 205 * deg, 345 * deg, { axis: 'z', color: M.field, widthPx: 2.0, tipPx: 8.2, alpha: 0.86 * cA });
          m3.arrow([xm, 0, -aC], [xm, 0, aC], { color: M.vec.spring, widthPx: 1.85, tipPx: 7.5, alpha: 0.88 * cA, halo: false });
        }
        const score = Math.abs(xm - 0.15) + (Math.abs(xm - xpProbe) < 0.36 ? 2.5 : 0);
        if (score < dFar) { dFar = score; bestFar = { x: xm, a: cA }; }
      }
    }
    if (bestAmp && bestAmp.a > 0.35) {
      const [lx, ly] = P.S(...V.p(bestAmp.x, -rC * 0.55, rC * 0.95));
      curlLabels.push({ x: lx, y: ly + 12, text: '\\nabla\\times\\vec B', color: M.vec.spring, alpha: bestAmp.a });
    }
    if (bestFar && bestFar.a > 0.35) {
      const [lx, ly] = P.S(...V.p(bestFar.x, rC * 0.95, 0));
      curlLabels.push({ x: lx, y: ly - 14, text: '\\nabla\\times\\vec E', color: M.field, alpha: bestFar.a });
    }
  }

  // Livello 3 — Sonda Hero sulla sezione x = xp (nessun rettangolo coprente).
  const probeLabels = [];
  if (p.showProbe !== false) {
    const xp = clamp(p.xp, -1.6, 1.6);
    const fp = planeField(xp, t, p);
    const rG = hMax * 1.08;
    const ev = [xp, fp.Ey * scVis, fp.Ez * scVis];
    const bv = [xp, fp.By * scB, fp.Bz * scB];

    if (gl) {
      if (p.pol === 'linear') {
        m3.line([[xp, -rG, 0], [xp, rG, 0]], { color: M.muted, width: 1.0, dashed: true, alpha: 0.28 * k });
        m3.line([[xp, 0, -rG], [xp, 0, rG]], { color: M.muted, width: 1.0, dashed: true, alpha: 0.28 * k });
        if (p.showE && p.showB) {
          const sy = Math.sign(fp.Ey) || 1, sz = Math.sign(fp.Bz) || 1, sq = 0.07;
          m3.line([[xp, sy * sq, 0], [xp, sy * sq, sz * sq], [xp, 0, sz * sq]], { color: M.muted, width: 1.0, alpha: 0.42 * k });
        }
      } else {
        const loop = [], sp = waveSpecs(p);
        for (let i = 0; i <= 48; i++) {
          const ph = (i / 48) * 2 * Math.PI;
          loop.push([xp, hMax * Math.cos(ph), hMax * sp.kPol * Math.sin(ph)]);
        }
        m3.tube(loop, { color: M.field, widthPx: 1.45, alpha: 0.42 * k, fadeTail: false });
        // Scia a cometa sugli ultimi 75° dietro alla punta rotante di E.
        const ph0 = sp.k * xp - sp.omegaVis * t, trail = [];
        for (let i = 0; i <= 18; i++) {
          const ph = ph0 + (75 * deg) * (1 - i / 18);
          trail.push([xp, hMax * Math.cos(ph), hMax * sp.kPol * Math.sin(ph)]);
        }
        m3.tube(trail, { color: M.field, widthPx: 2.4, alpha: 0.86 * k, fadeTail: true });
        if (p.showE) m3.sphere(ev, 0.018, { color: M.field, mesh: false, glow: true, alpha: 0.96 * k });
      }

      const sLen = 0.22 + 0.25 * (fp.Emag / Math.max(p.E0, 1));
      if (p.showE && Math.hypot(ev[1], ev[2]) > 0.03) {
        m3.arrow([xp, 0, 0], ev, { color: M.field, widthPx: 3.0, tipPx: 12, alpha: 0.98 * k, halo: true });
      }
      if (p.showB && Math.hypot(bv[1], bv[2]) > 0.03) {
        m3.arrow([xp, 0, 0], bv, { color: M.vec.spring, widthPx: 3.0, tipPx: 12, alpha: 0.98 * k, halo: true });
      }
      if (p.showS && fp.Emag > 1e-3) {
        m3.arrow([xp, 0, 0], [xp + sLen, 0, 0], { color: M.force, widthPx: 2.6, tipPx: 11, alpha: 0.92 * k, halo: true });
      }
    }

    const [ox, oy] = P.S(...V.p(xp, 0, 0));
    drawProbeDot2D(P.ctx, ox, oy, M);

    if (!still && k > 0.25) {
      const [ex, eyS] = P.S(...V.p(ev[0], ev[1], ev[2]));
      const [bx, byS] = P.S(...V.p(bv[0], bv[1], bv[2]));
      const sLen = 0.22 + 0.25 * (fp.Emag / Math.max(p.E0, 1));
      const [sxP, syP] = P.S(...V.p(xp + sLen, 0, 0));
      const nudge = (ax, ay) => {
        const dx = ax - ox, dy = ay - oy, d = Math.hypot(dx, dy);
        return d < 12 ? null : { x: ax + (dx / d) * 16, y: ay + (dy / d) * 16 };
      };
      if (p.showE && nudge(ex, eyS)) probeLabels.push({ ...nudge(ex, eyS), text: '\\vec E', color: M.field, alpha: k });
      if (p.showB && nudge(bx, byS)) probeLabels.push({ ...nudge(bx, byS), text: '\\vec B', color: M.vec.spring, alpha: k });
      if (p.showS && nudge(sxP, syP)) probeLabels.push({ ...nudge(sxP, syP), text: '\\vec S', color: M.force, alpha: k });
    }
  }
  if (!still && k > 0.25) labelAvoid(P, M, [...probeLabels, ...curlLabels]);
}

function drawPlaneWave2D(S, t, p, still) {
  const { P, M } = S;
  const hMax = visAmp(p), scVis = hMax / Math.max(p.E0, 1);

  // Solo vettori verticali nitidi di E: le punte disegnano la sinusoide senza contorno né velo.
  if (p.showE) {
    const eA = M.dark ? 0.86 : 0.90;
    for (let i = 1; i < N_COMB; i++) {
      const x = -X_EXT + (2 * X_EXT * i) / N_COMB;
      const ef = endFade(x), y = planeField(x, t, p).Ey * scVis;
      const [a, b] = P.S(x, 0), [c, d] = P.S(x, y);
      if (Math.abs(d - b) > 4 && ef > 0.06) arrowS(P.ctx, a, b, c, d, M.field, { width: 1.5, tip: 6.6, alpha: eA * ef });
    }
  }

  // Campo B entrante/uscente (⊙ / ⊗) con alone opaco che evita il taglio dell'asse x.
  if (p.showB) {
    const xp = clamp(p.xp, -1.6, 1.6);
    for (let i = 2; i < N_COMB; i += 2) {
      const x = -X_EXT + (2 * X_EXT * i) / N_COMB;
      if (p.showProbe !== false && Math.abs(x - xp) < 0.10) continue;
      const f = planeField(x, t, p), ef = endFade(x);
      const frac = Math.abs(f.Bz * C0) / Math.max(p.E0, 1);
      if (frac < 0.10 || ef < 0.08) continue;
      const [cx, cy] = P.S(x, 0);
      drawBSymbol(P.ctx, cx, cy, 3.8 + 3.6 * Math.sqrt(frac), f.Bz >= 0, M, (0.34 + 0.60 * frac) * ef, 1.55);
    }
  }

  // Rotori di Maxwell ai nodi dell'onda lineare in 2D (Faraday ∇×E e Ampère-Maxwell ∇×B).
  const curl2Labels = [];
  if (p.pol === 'linear' && p.showCurl !== false && (p.showE || p.showB)) {
    const sp = waveSpecs(p), xLim = X_EXT - 0.30, ctx = P.ctx;
    const xpProbe = p.showProbe !== false ? clamp(p.xp, -1.6, 1.6) : 99;
    const mMin = Math.ceil((-xLim * sp.k - sp.omegaVis * t - Math.PI / 2) / Math.PI);
    const mMax = Math.floor((xLim * sp.k - sp.omegaVis * t - Math.PI / 2) / Math.PI);
    const rC = clamp(0.12 + 0.11 * hMax, 0.14, 0.21), rPx = rC * P.cam.scale;
    let bestAmp = null, bestFar = null, dAmp = 99, dFar = 99;
    for (let m = mMin; m <= mMax; m++) {
      const xm = (sp.omegaVis * t + Math.PI / 2 + m * Math.PI) / sp.k;
      const isEven = (((m % 2) + 2) % 2) === 0;
      const pFade = p.showProbe !== false ? (0.42 + 0.58 * smooth01(0.10, 0.36, Math.abs(xm - xpProbe))) : 1;
      const cA = endFade(xm) * pFade;
      if (cA < 0.08) continue;
      if (!isEven && p.showE) {
        // Faraday: −∂B/∂t (+z, ⊙) induce rotore antiorario di E nel piano xy.
        const [cx, cy] = P.S(xm, 0);
        drawBSymbol(ctx, cx, cy, 4.8, true, M, 0.84 * cA, 1.6);
        for (const aStart of [22 * deg, 202 * deg]) {
          ctx.save();
          ctx.strokeStyle = M.field; ctx.lineWidth = 1.75; ctx.globalAlpha = 0.85 * cA;
          ctx.beginPath();
          for (let j = 0; j <= 16; j++) {
            const a = aStart + (132 * deg) * (j / 16);
            const [px, py] = P.S(xm + rC * Math.cos(a), rC * Math.sin(a));
            if (j === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
          }
          ctx.stroke();
          ctx.restore();
          const a1 = aStart + 114 * deg, a2 = aStart + 136 * deg;
          const [tx0, ty0] = P.S(xm + rC * Math.cos(a1), rC * Math.sin(a1));
          const [tx1, ty1] = P.S(xm + rC * Math.cos(a2), rC * Math.sin(a2));
          arrowS(ctx, tx0, ty0, tx1, ty1, M.field, { width: 1.75, tip: 7.2, alpha: 0.88 * cA });
        }
        const score = Math.abs(xm - 0.15) + (xm < -0.85 ? 1.2 : 0) + (Math.abs(xm - xpProbe) < 0.36 ? 2.0 : 0);
        if (score < dFar) { dFar = score; bestFar = { x: xm, cx, cy, a: cA }; }
      } else if (isEven && p.showB) {
        // Ampère-Maxwell: ∂E/∂t (+y) genera B uscente a sinistra (⊙) e entrante a destra (⊗).
        const aC = rC * 0.72;
        const [bx0, by0] = P.S(xm, -aC), [bx1, by1] = P.S(xm, aC);
        arrowS(ctx, bx0, by0, bx1, by1, M.field, { width: 1.75, tip: 7.2, alpha: 0.84 * cA });
        const [lx, ly] = P.S(xm - rC * 0.58, 0), [rx, ry] = P.S(xm + rC * 0.58, 0);
        drawBSymbol(ctx, lx, ly, 4.4, true, M, 0.82 * cA, 1.5);
        drawBSymbol(ctx, rx, ry, 4.4, false, M, 0.82 * cA, 1.5);
        const score = Math.abs(xm + 0.15) + (xm < -0.85 ? 1.2 : 0) + (Math.abs(xm - xpProbe) < 0.36 ? 2.0 : 0);
        if (score < dAmp) { dAmp = score; bestAmp = { cx: (lx + rx) * 0.5, cy: ly - rPx * 0.85, a: cA }; }
      }
    }
    if (bestFar && bestFar.a > 0.35) curl2Labels.push({ x: bestFar.cx, y: bestFar.cy - rPx - 14, text: '\\nabla\\times\\vec E', color: M.field, alpha: bestFar.a });
    if (bestAmp && bestAmp.a > 0.35) curl2Labels.push({ x: bestAmp.cx, y: bestAmp.cy - 12, text: '\\nabla\\times\\vec B', color: M.vec.spring, alpha: bestAmp.a });
  }

  // Livello 3: Sonda sulla sezione x = xp con E, B e S.
  const probe2Labels = [];
  if (p.showProbe !== false) {
    const xp = clamp(p.xp, -1.6, 1.6), fp = planeField(xp, t, p);
    const ey = fp.Ey * scVis, hG = hMax * 1.1;
    P.line([[xp, -hG], [xp, hG]], { color: M.muted, width: 1.1, dash: [4, 5], alpha: 0.45 });
    const [ox, oy] = P.S(xp, 0), [ex, eyS] = P.S(xp, ey);
    if (p.showE && Math.abs(eyS - oy) > 5) arrowS(P.ctx, ox, oy, ex, eyS, M.field, { width: 3.0, tip: 11.5, halo: M.bg });
    if (p.showS && fp.Emag > 1e-3) {
      const sLen = 0.24 + 0.25 * (fp.Emag / Math.max(p.E0, 1));
      const [sxP, syP] = P.S(xp + sLen, 0);
      arrowS(P.ctx, ox, oy, sxP, syP, M.force, { width: 2.7, tip: 10.5, halo: M.bg });
      if (!still) probe2Labels.push({ x: sxP + 13, y: syP - 13, text: '\\vec S', color: M.force, alpha: 1 });
    }
    if (p.showB && Math.abs(fp.Bz * C0) > 1e-3 * Math.max(p.E0, 1)) {
      drawBSymbol(P.ctx, ox, oy, 9.5, fp.Bz >= 0, M, 0.96, 2.0);
      if (!still) probe2Labels.push({ x: ox - 16, y: oy + 16, text: '\\vec B', color: M.vec.spring, alpha: 1 });
    } else {
      drawProbeDot2D(P.ctx, ox, oy, M);
    }
    if (!still && p.showE && Math.abs(eyS - oy) > 10) {
      probe2Labels.push({ x: ex + 14, y: eyS, text: '\\vec E', color: M.field, alpha: 1 });
    }
  }
  if (!still) labelAvoid(P, M, [...probe2Labels, ...curl2Labels]);
}

/* ---------------- Dipolo oscillante (copertura completa 360°/4π + B radiante) ---------------- */

const _dipShifts = new Float64Array(N_DIP_R);

function buildDipoleLines(t, p, dim = 3) {
  const qNow = dipoleChargeState(t, p, HAND.hist).y;
  const ampScale = p.drive === 'hand' ? 1 : (0.72 + 0.50 * (p.E0 / 120));
  const rMin = 0.062, lines = [];

  for (let i = 0; i < N_DIP_R; i++) {
    const f = i / (N_DIP_R - 1), r = rMin + (R_MAX_DIP - rMin) * f, u = (r - rMin) / 0.16;
    const nearW = 1 - Math.exp(-(u * u));
    const yRet = dipoleChargeState(t - r / C_VIS, p, HAND.hist).y;
    _dipShifts[i] = (yRet - qNow) * nearW * ampScale;
  }

  if (dim === 3) {
    const nDirs = DIP_DIRS_3D.length / 3;
    for (let k = 0; k < nDirs; k++) {
      // Ruotiamo la sfera di Fibonacci così l'asse polare coincida con y (asse di oscillazione della carica).
      const ux = DIP_DIRS_3D[3 * k], uy = DIP_DIRS_3D[3 * k + 2], uz = DIP_DIRS_3D[3 * k + 1];
      const sinTh = Math.hypot(ux, uz);
      const P = new Float32Array(3 * N_DIP_R), R = new Float32Array(N_DIP_R);
      for (let i = 0; i < N_DIP_R; i++) {
        const f = i / (N_DIP_R - 1), r = rMin + (R_MAX_DIP - rMin) * f;
        P[3 * i] = r * ux;
        P[3 * i + 1] = qNow + r * uy + _dipShifts[i] * sinTh;
        P[3 * i + 2] = r * uz;
        R[i] = clamp(0.18 + 0.82 * (0.28 + 0.72 * sinTh) * (1 - 0.72 * f), 0.06, 1);
      }
      lines.push({ pts: P, ramp: R, dir: 1 });
    }
    return lines;
  }

  const N2 = 20;
  for (let k = 0; k < N2; k++) {
    const th = ((k + 0.5) / N2) * 2 * Math.PI;
    const ux = Math.sin(th), uy = Math.cos(th), sinTh = Math.abs(ux);
    const pts = [];
    for (let i = 0; i < N_DIP_R; i++) {
      const f = i / (N_DIP_R - 1), r = rMin + (R_MAX_DIP - rMin) * f;
      pts.push([r * ux, qNow + r * uy + _dipShifts[i] * sinTh]);
    }
    lines.push({ pts, dir: 1 });
  }
  return lines;
}

// Restituisce i fronti d'onda radiali concentrici (in metri) e intensità/segno di B_z sul lato +x.
function magneticWaveFronts(t, p) {
  const sp = waveSpecs(p), out = [];
  if (p.drive === 'hand') {
    const dtGrid = 0.18, mMax = Math.floor(t / dtGrid);
    for (let m = mMax; m >= 0; m--) {
      const tEmit = m * dtGrid, r = C_VIS * (t - tEmit);
      if (r < 0.12) continue;
      if (r > R_MAX_DIP) break;
      const fp = dipoleFieldAt(r, t, p, HAND.hist);
      const frac = Math.min(1, fp.Bmag / Math.max(sp.B0 * 0.65, 1e-18));
      if (frac < 0.07) continue;
      const env = smooth01(0.12, 0.28, r) * (1 - smooth01(1.55, R_MAX_DIP, r));
      out.push({ r, sg: fp.Bz >= 0 ? 1 : -1, alpha: env * (0.28 + 0.68 * frac), frac });
    }
    return out;
  }
  const Thalf = p.lambda / (2 * C_VIS);
  const mMax = Math.floor(t / Thalf + 0.5);
  for (let m = mMax; m >= -4; m--) {
    const tEmit = (m + 0.5) * Thalf, r = C_VIS * (t - tEmit);
    if (r < 0.12) continue;
    if (r > R_MAX_DIP) break;
    const sg = Math.sin(sp.omegaVis * tEmit) >= 0 ? 1 : -1;
    const env = smooth01(0.12, 0.28, r) * (1 - smooth01(1.55, R_MAX_DIP, r));
    out.push({ r, sg, alpha: env * 0.82, frac: env });
  }
  return out;
}

function wireCircle3D(r, plane, color, widthPx, alpha) {
  const pts = [];
  for (let i = 0; i <= 56; i++) {
    const a = (i / 56) * 2 * Math.PI, c = r * Math.cos(a), s = r * Math.sin(a);
    pts.push(plane === 'xz' ? [c, 0, s] : plane === 'xy' ? [c, s, 0] : [0, c, s]);
  }
  m3.tube(pts, { color, widthPx, alpha, fadeTail: false });
}

function drawDipoleProbe3D(S, V, t, p, still, k) {
  if (p.showProbe === false) return;
  const { P, M } = S;
  const xp = clamp(p.xp, -1.6, 1.6);
  const fp = dipoleFieldAt(xp, t, p, HAND.hist);
  const scVis = (2.6 * visAmp(p)) / Math.max(p.E0, 1);
  const scB = scVis * C0 * 0.82;
  const gl = m3.is3dActive() && !still;
  const sgx = xp >= 0 ? 1 : -1;

  if (gl) {
    if (p.showE && Math.abs(fp.Ey * scVis) > 0.025) {
      m3.arrow([xp, 0, 0], [xp, fp.Ey * scVis, 0], { color: M.field, widthPx: 3.0, tipPx: 11.5, alpha: 0.98 * k, halo: true });
    }
    if (p.showB && Math.abs(fp.Bz * scB) > 0.025) {
      m3.arrow([xp, 0, 0], [xp, 0, fp.Bz * scB], { color: M.vec.spring, widthPx: 3.0, tipPx: 11.5, alpha: 0.98 * k, halo: true });
    }
    if (p.showS && fp.Emag > 1e-3) {
      const sLen = 0.22 + 0.24 * clamp(fp.Emag / Math.max(p.E0 * 0.22, 1), 0, 1.2);
      m3.arrow([xp, 0, 0], [xp + sgx * sLen, 0, 0], { color: M.force, widthPx: 2.6, tipPx: 11, alpha: 0.92 * k, halo: true });
    }
  }
  const [ox, oy] = P.S(...V.p(xp, 0, 0));
  drawProbeDot2D(P.ctx, ox, oy, M);

  if (!still && k > 0.25) {
    const [ex, eyS] = P.S(...V.p(xp, fp.Ey * scVis, 0));
    const [bx, byS] = P.S(...V.p(xp, 0, fp.Bz * scB));
    const sLen = 0.22 + 0.24 * clamp(fp.Emag / Math.max(p.E0 * 0.22, 1), 0, 1.2);
    const [sxP, syP] = P.S(...V.p(xp + sgx * sLen, 0, 0));
    const nudge = (ax, ay) => {
      const dx = ax - ox, dy = ay - oy, d = Math.hypot(dx, dy);
      return d < 12 ? null : { x: ax + (dx / d) * 16, y: ay + (dy / d) * 16 };
    };
    labelAvoid(P, M, [
      p.showE && nudge(ex, eyS) && { ...nudge(ex, eyS), text: '\\vec E', color: M.field, alpha: k },
      p.showB && nudge(bx, byS) && { ...nudge(bx, byS), text: '\\vec B', color: M.vec.spring, alpha: k },
      p.showS && nudge(sxP, syP) && { ...nudge(sxP, syP), text: '\\vec S', color: M.force, alpha: k },
    ]);
  }
}

function drawDipole3D(S, V, t, p, still, k) {
  const { P, M } = S;
  const gl = m3.is3dActive() && !still;
  const qy = dipoleChargeState(t, p, HAND.hist).y;
  const showFronts = p.showFronts !== false;
  const fronts = magneticWaveFronts(t, p);

  if (showFronts && gl) {
    // Fronti d'onda sferici puliti a reticolo wireframe (zero gusci blu opachi, zero gomitolo di linee).
    const ths = [52 * deg, 90 * deg, 128 * deg];
    for (const fr of fronts) {
      const a = fr.alpha * k;
      if (a < 0.06 || fr.r < 0.20) continue;
      wireCircle3D(fr.r, 'xz', M.sel, 1.25, a * (M.dark ? 0.42 : 0.36));
      wireCircle3D(fr.r, 'xy', M.sel, 1.20, a * (M.dark ? 0.38 : 0.32));
      wireCircle3D(fr.r, 'yz', M.sel, 1.00, a * 0.20);
      if (p.showE) {
        // E_θ tangente lungo i 4 meridiani cardinali (∝ sinθ / r).
        for (let m = 0; m < 4; m++) {
          const phi = (m / 4) * 2 * Math.PI, cP = Math.cos(phi), sP = Math.sin(phi);
          for (const th of ths) {
            const sT = Math.sin(th), cT = Math.cos(th);
            const len = clamp(0.24 * (0.72 / Math.max(0.35, fr.r)) * sT, 0.06, 0.28);
            const px = fr.r * sT * cP, py = fr.r * cT, pz = fr.r * sT * sP;
            const tx = -fr.sg * cT * cP, ty = fr.sg * sT, tz = -fr.sg * cT * sP;
            m3.arrow([px, py, pz], [px + tx * len, py + ty * len, pz + tz * len],
              { color: M.field, widthPx: 1.55, tipPx: 6.8, alpha: a * 0.92, halo: false });
          }
        }
      }
      if (p.showB) {
        const spanA = 68 * deg;
        for (let q = 0; q < 4; q++) {
          const aMid = q * (Math.PI / 2), a0 = aMid - fr.sg * spanA * 0.5, a1 = aMid + fr.sg * spanA * 0.5;
          m3.arcArrow([0, 0, 0], fr.r, a0, a1, { axis: 'y', color: M.vec.spring, widthPx: 2.2, tipPx: 9.0, alpha: a * 0.90 });
        }
      }
    }

    // Treno radiale equatoriale lungo +x che evidenzia il decadimento 1/r fino alla sonda.
    const scVis = (2.6 * visAmp(p)) / Math.max(p.E0, 1), scB = scVis * C0 * 0.82;
    const xpProbe = p.showProbe !== false ? clamp(p.xp, -1.6, 1.6) : 99;
    const r0 = 0.24, r1 = 1.88, nTrain = 18;
    for (let i = 0; i < nTrain; i++) {
      const rx = r0 + ((r1 - r0) * i) / (nTrain - 1);
      if (Math.abs(rx - xpProbe) < 0.07) continue;
      const env = smooth01(r0 - 0.04, 0.36, rx) * (1 - smooth01(1.55, r1 + 0.06, rx));
      if (env < 0.06) continue;
      const fr = dipoleFieldAt(rx, t, p, HAND.hist);
      const ey = fr.Ey * scVis, bz = fr.Bz * scB;
      if (p.showE && Math.abs(ey) > 0.025) {
        m3.arrow([rx, 0, 0], [rx, ey, 0], { color: M.field, widthPx: 1.4, tipPx: 6.2, alpha: 0.78 * env * k, halo: false });
      }
      if (p.showB && Math.abs(bz) > 0.025) {
        m3.arrow([rx, 0, 0], [rx, 0, bz], { color: M.vec.spring, widthPx: 1.3, tipPx: 5.8, alpha: 0.62 * env * k, halo: false });
      }
    }
  } else {
    // Modalità linee di campo (ideale per "Scuoti la carica a mano").
    if (p.showE !== false && gl) {
      const l3 = buildDipoleLines(t, p, 3);
      m3.fieldLines(l3, { alpha: 0.90 * k, fog: k, fogR: 1.95, ramp: rampE(M), widthPx: 1.65 });
    }
    if (p.showB && gl) {
      for (const fr of fronts) {
        const a = fr.alpha * k;
        if (a < 0.05) continue;
        wireCircle3D(fr.r, 'xz', M.vec.spring, 1.25, a * 0.34);
        const spanA = 62 * deg;
        for (const aMid of [45 * deg, 225 * deg]) {
          m3.arcArrow([0, 0, 0], fr.r, aMid - fr.sg * spanA * 0.5, aMid + fr.sg * spanA * 0.5,
            { axis: 'y', color: M.vec.spring, widthPx: 2.0, tipPx: 8.5, alpha: a * 0.86 });
        }
      }
    }
  }

  if (p.drive === 'hand' && gl) {
    m3.line([[0, -0.55, 0], [0, 0.55, 0]], { color: M.muted, width: 1.1, dashed: true, alpha: 0.38 * k });
  }

  if (gl) m3.sphere([0, qy, 0], 0.056, { color: M.pos, glow: true, alpha: 0.96 * k });
  const [qx, qyS] = P.S(...V.p(0, qy, 0));
  if (!gl) chargeDisk(P.ctx, qx, qyS, Math.max(11, 0.056 * P.cam.scale), 1, M, p.drive === 'hand');
  else {
    P.ctx.save();
    P.ctx.strokeStyle = '#ffffff'; P.ctx.lineWidth = 2;
    P.ctx.beginPath(); P.ctx.moveTo(qx - 5, qyS); P.ctx.lineTo(qx + 5, qyS); P.ctx.moveTo(qx, qyS - 5); P.ctx.lineTo(qx, qyS + 5); P.ctx.stroke();
    P.ctx.restore();
  }

  drawDipoleProbe3D(S, V, t, p, still, k);
}

function drawDipole2D(S, t, p, still) {
  const { P, M } = S;
  const qy = dipoleChargeState(t, p, HAND.hist).y;
  const showFronts = p.showFronts !== false;
  const fronts = magneticWaveFronts(t, p);
  const scVis = (2.6 * visAmp(p)) / Math.max(p.E0, 1);

  if (showFronts) {
    const elevs = [-42 * deg, 0, 42 * deg], ctx = P.ctx, [ox, oy] = P.S(0, 0);
    for (const fr of fronts) {
      if (fr.alpha < 0.06 || fr.r < 0.20) continue;
      ctx.save();
      ctx.strokeStyle = M.sel; ctx.lineWidth = 1.25; ctx.setLineDash([5, 5]); ctx.globalAlpha = fr.alpha * 0.42;
      ctx.beginPath(); ctx.arc(ox, oy, fr.r * P.cam.scale, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
      for (const side of [1, -1]) {
        for (const al of elevs) {
          const sinTh = Math.cos(al), wx = side * fr.r * sinTh, wy = fr.r * Math.sin(al);
          if (p.showE) {
            const len = clamp(0.24 * (0.72 / Math.max(0.35, fr.r)) * sinTh, 0.06, 0.28);
            const tx = -fr.sg * side * Math.sin(al), ty = fr.sg * sinTh;
            const [a, b] = P.S(wx, wy), [c, d] = P.S(wx + tx * len, wy + ty * len);
            if (Math.hypot(c - a, d - b) > 5) arrowS(ctx, a, b, c, d, M.field, { width: 1.55, tip: 6.6, alpha: fr.alpha * 0.90 });
          }
          if (p.showB) {
            const [cx, cy] = P.S(wx, wy);
            drawBSymbol(ctx, cx, cy, (3.8 + 3.4 * fr.frac) * (0.65 + 0.35 * sinTh), side * fr.sg > 0, M, fr.alpha * 0.88, 1.55);
          }
        }
      }
    }

    // Treno radiale 1/r lungo +x in 2D.
    if (p.showE) {
      const xpProbe = p.showProbe !== false ? clamp(p.xp, -1.6, 1.6) : 99;
      const r0 = 0.24, r1 = 1.88, nTrain = 18;
      for (let i = 0; i < nTrain; i++) {
        const rx = r0 + ((r1 - r0) * i) / (nTrain - 1);
        if (Math.abs(rx - xpProbe) < 0.07) continue;
        const env = smooth01(r0 - 0.04, 0.36, rx) * (1 - smooth01(1.55, r1 + 0.06, rx));
        const ey = dipoleFieldAt(rx, t, p, HAND.hist).Ey * scVis;
        const [a, b] = P.S(rx, 0), [c, d] = P.S(rx, ey);
        if (Math.abs(d - b) > 4 && env > 0.06) arrowS(ctx, a, b, c, d, M.field, { width: 1.45, tip: 6.2, alpha: 0.82 * env });
      }
    }
  } else {
    if (p.showE !== false) {
      const l2 = buildDipoleLines(t, p, 2);
      drawFieldLinesM(P, l2, M, {
        mag: (x, y) => 2.6e5 / Math.max(0.08, Math.hypot(x, y - qy)),
        lo: 1.8e4, hi: 2.8e6, ramp: rampE(M), width: 1.65, alpha: 0.90, smooth: true,
      });
    }
    if (p.showB) {
      const elevs = [-28 * deg, 0, 28 * deg];
      for (const fr of fronts) {
        if (fr.alpha < 0.05) continue;
        for (const side of [1, -1]) {
          for (const al of elevs) {
            const [cx, cy] = P.S(side * fr.r * Math.cos(al), fr.r * Math.sin(al));
            drawBSymbol(P.ctx, cx, cy, 3.8 + 3.4 * fr.frac, side * fr.sg > 0, M, fr.alpha * 0.88, 1.5);
          }
        }
      }
    }
  }

  if (p.drive === 'hand') {
    P.line([[0, -0.55], [0, 0.55]], { color: M.muted, width: 1.1, dash: [4, 5], alpha: 0.42 });
  }

  const [qx, qyS] = P.S(0, qy);
  chargeDisk(P.ctx, qx, qyS, Math.max(12, 0.055 * P.cam.scale), 1, M, p.drive === 'hand');

  if (p.showProbe !== false) {
    const xp = clamp(p.xp, -1.6, 1.6);
    const fp = dipoleFieldAt(xp, t, p, HAND.hist);
    const [ox, oy] = P.S(xp, 0), [ex, eyS] = P.S(xp, fp.Ey * scVis);
    if (p.showE && Math.abs(eyS - oy) > 5) arrowS(P.ctx, ox, oy, ex, eyS, M.field, { width: 3.0, tip: 11, halo: M.bg });
    if (p.showS && fp.Emag > 1e-3) {
      const sgx = xp >= 0 ? 1 : -1;
      const sLen = 0.24 + 0.24 * clamp(fp.Emag / Math.max(p.E0 * 0.22, 1), 0, 1.2);
      const [sxP, syP] = P.S(xp + sgx * sLen, 0);
      arrowS(P.ctx, ox, oy, sxP, syP, M.force, { width: 2.7, tip: 10.5, halo: M.bg });
      if (!still) tex(P, sxP + sgx * 13, syP - 13, '\\vec S', { size: 16, color: M.force, halo: M.bg });
    }
    if (p.showB && fp.Bmag > 1e-18) {
      drawBSymbol(P.ctx, ox, oy, 9.2, fp.Bz >= 0, M, 0.94, 1.9);
      if (!still) tex(P, ox - 16, oy + 16, '\\vec B', { size: 16, color: M.vec.spring, halo: M.bg });
    } else {
      drawProbeDot2D(P.ctx, ox, oy, M);
    }
    if (!still && p.showE && Math.abs(eyS - oy) > 10) {
      tex(P, ex + 14, eyS, '\\vec E', { size: 16, color: M.field, halo: M.bg });
    }
  }
}

/* ---------------- Esportazione esperimento ---------------- */

export default {
  id: 'emwave',
  title: 'Onde elettromagnetiche',
  subtitle: 'Onda piana 3D (E ⟂ B), polarizzazione, Poynting e dipolo oscillante',
  axes: true,
  autoPlay: true,
  dt: 1 / 120,
  params: PARAMS,
  presets: PRESETS,
  graphs,
  theory: THEORY,

  view() {
    return { xmin: -2.15, xmax: 2.15, ymin: -1.25, ymax: 1.25 };
  },

  drawBackground: background3d('emwave', { default3d: true, labels: false }),
  orbit(dx, dy, p) { return orbit3d('emwave', !!p?.show3d, dx, dy); },

  mount() {
    stage.reset();
    resetHand();
    setTimeout(() => m3.warm3d(), 800);
  },
  unmount() { resetHand(); },

  init(p) { return init(p); },
  step(s, dt, p) { step(s, dt, p); },
  done(s) { return done(s); },
  snapshot(s) { return snapshot(s); },
  stateAt(a, b, f) { return stateAt(a, b, f); },
  resumeFrom(s) { return resumeFrom(s); },
  sample(s, p) { return sample(s, p, HAND.hist); },
  formulas(s, p) { return formulas(s, p, HAND.hist, waveClock(s, p, false)); },

  derivation() {
    return {
      title: 'Campi, velocità della luce e vettore di Poynting',
      steps: [
        { tex: `${CT('friction', 'E')} = c\\,${CT('spring', 'B')}`, note: 'Nell\'onda piana nel vuoto E e B oscillano in fase e ortogonali' },
        { tex: 'c = \\lambda\\,f = \\frac{1}{\\sqrt{\\varepsilon_0\\,\\mu_0}}', note: 'La velocità di propagazione c vale per tutte le frequenze nel vuoto' },
        { tex: `${CT('acc', 'S')} = \\frac{1}{\\mu_0}\\,|\\vec E \\times \\vec B| = \\frac{${CT('friction', 'E')}\\,${CT('spring', 'B')}}{\\mu_0}`, note: 'Il vettore di Poynting esprime il flusso di energia (W/m²)' },
        { tex: `${CT('acc', 'S')} = \\frac{${CT('friction', 'E')}^2}{\\mu_0\\,c} = c\\,\\varepsilon_0\\,${CT('friction', 'E')}^2`, note: 'Sostituendo B = E / c e c² ε₀ μ₀ = 1' },
        { tex: `${CT('acc', 'I')} = ${CT('acc', 'S_{\\mathrm{medio}}')} = \\frac{1}{2}\\,c\\,\\varepsilon_0\\,${CT('friction', 'E_0')}^2`, note: 'Media temporale su un periodo di un\'onda sinusoidale' },
        { box: `${CT('acc', 'I')} = \\frac{1}{2}\\,c\\,\\varepsilon_0\\,${CT('friction', 'E_0')}^2\\qquad ${CT('spring', 'B_0')} = \\frac{${CT('friction', 'E_0')}}{c}`, note: 'Intensità media e legame tra le ampiezze E₀ e B₀' },
      ],
    };
  },

  handles(s, p) {
    const out = [];
    const pt = (x, y, z) => (CAM && p.show3d ? CAM.p(x, y, z) : [x, y]);
    if (p.showProbe !== false) {
      const [px, py] = pt(clamp(p.xp, -1.6, 1.6), 0, 0);
      out.push({ id: 'xp', x: px, y: py });
    }
    if (p.mode === 'dipole' && p.drive === 'hand') {
      const t = waveClock(s, p, false);
      const qy = dipoleChargeState(t, p, HAND.hist).y;
      const [qx, qy2] = pt(0, qy, 0);
      out.push({ id: 'q', x: qx, y: qy2 });
    }
    return out;
  },

  drag(id, wx, wy, p) {
    const [ux, uy] = CAM && p.show3d ? CAM.unproject(wx, wy, 0) : [wx, wy];
    if (id === 'xp') {
      p.xp = clamp(Math.round(ux * 20) / 20, -1.6, 1.6);
      return 'live';
    }
    if (id === 'q') {
      HAND.rawY = clamp(uy, -0.55, 0.55);
      recordHand(performance.now() / 1000);
      return 'live';
    }
  },

  draw(P0, s, p, ui) {
    const S = stage.begin(P0, ui), M = S.M, still = !!ui?.snapshot;
    const t = waveClock(s, p, still);
    if (p.mode === 'dipole' && p.drive === 'hand' && !still) recordHand(t);

    const V = camera3d(S, 'emwave', !!p.show3d, 22 * deg, -28 * deg, { up: 'y' });
    CAM = p.show3d ? V : null;
    const k3 = V.k ?? 0;

    if (k3 > 0.001) {
      const { x0, x1 } = P0.cam.bounds(), span = Math.max(x1 - x0, 1);
      space3d(S.P, V, { origin: [0, 0, 0], up: 'y', step: niceStep(span / 8) });
      if (p.mode === 'dipole') drawDipole3D(S, V, t, p, still, k3);
      else drawPlaneWave3D(S, V, t, p, still, k3);
      if (isAxesShown() && k3 > 0.15) {
        const fade = Math.min(1, (k3 - 0.15) / 0.35);
        axes3d(S.P, V, { origin: [0, 0, 0], lx: 2.05, ly: 0.95, lz: 0.95, step: 0.5, labels: ['x\\ (\\mathrm{m})', 'y', 'z'], size: 15, alpha: fade, snap: still });
      }
      return;
    }

    if (p.mode === 'dipole') drawDipole2D(S, t, p, still);
    else drawPlaneWave2D(S, t, p, still);
    if (!still) drawPlaneAxes(S.P, M, { unit: 'm', k: 1 });
  },
};
