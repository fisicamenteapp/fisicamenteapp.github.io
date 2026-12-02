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
  waveSpecs, planeField, dipoleChargeState, dipoleFieldAt, hertzStreamG, hertzField2D, fieldAtProbe,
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

function drawLoopEdges3D(corners, sg, color, alpha) {
  for (let i = 0; i < 4; i++) {
    const u0 = corners[sg > 0 ? i : (i + 1) % 4];
    const u1 = corners[sg > 0 ? (i + 1) % 4 : i];
    const mx = 0.5 * (u0[0] + u1[0]), my = 0.5 * (u0[1] + u1[1]), mz = 0.5 * (u0[2] + u1[2]);
    const dx = (u1[0] - u0[0]) * 0.23, dy = (u1[1] - u0[1]) * 0.23, dz = (u1[2] - u0[2]) * 0.23;
    m3.arrow([mx - dx, my - dy, mz - dz], [mx + dx, my + dy, mz + dz],
      { color, widthPx: 2.0, tipPx: 8.0, alpha, halo: false });
  }
}

function drawLoopEdges2D(P, corners, sg, color, alpha) {
  for (let i = 0; i < 4; i++) {
    const u0 = corners[sg > 0 ? i : (i + 1) % 4];
    const u1 = corners[sg > 0 ? (i + 1) % 4 : i];
    const mx = 0.5 * (u0[0] + u1[0]), my = 0.5 * (u0[1] + u1[1]);
    const dx = (u1[0] - u0[0]) * 0.23, dy = (u1[1] - u0[1]) * 0.23;
    const [a, b] = P.S(mx - dx, my - dy), [c, d] = P.S(mx + dx, my + dy);
    if (Math.hypot(c - a, d - b) > 5) arrowS(P.ctx, a, b, c, d, color, { width: 1.85, tip: 7.4, alpha });
  }
}

function drawPlaneWave3D(S, V, t, p, still, k) {
  const { P, M } = S;
  const hMax = visAmp(p), scVis = hMax / Math.max(p.E0, 1);
  const scB = scVis * C0 * 0.80;
  const gl = m3.is3dActive() && !still;
  const xpProbe = clamp(p.xp, -1.6, 1.6);
  const dxL = clamp(p.lambda * 0.16, 0.18, 0.28);
  const showLoops = p.pol === 'linear' && p.showCurl !== false;

  // Onda piana come pura serie di vettori ortogonali E (oro) e B (verde acqua), senza contorno né veli.
  const eA = (M.dark ? 0.86 : 0.90) * k, bA = (M.dark ? 0.80 : 0.84) * k;
  for (let i = 1; i < N_COMB; i++) {
    const x = -X_EXT + (2 * X_EXT * i) / N_COMB;
    const ef = endFade(x);
    if (ef < 0.06) continue;
    const hole = (showLoops && Math.abs(x - xpProbe) < dxL + 0.03) ? 0.26 : 1;
    const f = planeField(x, t, p);
    const ey = f.Ey * scVis, ez = f.Ez * scVis;
    const by = f.By * scB, bz = f.Bz * scB;
    const eL = Math.hypot(ey, ez), bL = Math.hypot(by, bz);
    if (gl) {
      if (p.showE && eL > 0.015) {
        m3.arrow([x, 0, 0], [x, ey, ez], { color: M.field, widthPx: 1.45, tipPx: 6.8, alpha: eA * ef * hole * smooth01(0.015, 0.09, eL), halo: false });
      }
      if (p.showB && bL > 0.015) {
        m3.arrow([x, 0, 0], [x, by, bz], { color: M.vec.spring, widthPx: 1.45, tipPx: 6.8, alpha: bA * ef * hole * smooth01(0.015, 0.09, bL), halo: false });
      }
    } else {
      const draw2 = (v0, v1, col, a) => {
        const [a0, b0] = P.S(...V.p(...v0)), [c0, d0] = P.S(...V.p(...v1));
        if (Math.hypot(c0 - a0, d0 - b0) > 4) arrowS(P.ctx, a0, b0, c0, d0, col, { width: 1.45, tip: 6.4, alpha: a * ef * hole });
      };
      if (p.showE) draw2([x, 0, 0], [x, ey, ez], M.field, eA);
      if (p.showB) draw2([x, 0, 0], [x, by, bz], M.vec.spring, bA);
    }
  }

  // Spire rettangolari "a libro aperto" di Faraday (xy) e Ampère-Maxwell (xz) sulla sonda x = xp.
  const loopLabels = [];
  if (showLoops && (p.showE || p.showB)) {
    const sp = waveSpecs(p), x0 = xpProbe - dxL, x1 = xpProbe + dxL, hL = hMax * 0.56;
    const ph = sp.k * xpProbe - sp.omegaVis * t, sPh = Math.sin(ph), rate = Math.abs(sPh);
    const w = 0.24 + 0.76 * rate, aLen = 0.07 + 0.11 * rate;
    const sgF = -sPh >= 0 ? 1 : -1, sgA = sPh >= 0 ? 1 : -1;
    const aLoop = (0.32 + 0.65 * rate) * k;

    if (p.showE) {
      if (gl) {
        const rectF = [[x0, 0, 0], [x1, 0, 0], [x1, hL, 0], [x0, hL, 0]];
        m3.plane(rectF, { color: M.vec.spring, alpha: (M.dark ? 0.15 : 0.12) * w * k, borderColor: M.field, borderAlpha: 0.58 * w * k });
        drawLoopEdges3D(rectF, sgF, M.field, aLoop);
        if (p.showB && rate > 0.10) {
          m3.arrow([xpProbe, hL * 0.5, -sgF * aLen], [xpProbe, hL * 0.5, sgF * aLen],
            { color: M.vec.spring, widthPx: 1.9, tipPx: 7.5, alpha: (0.35 + 0.62 * rate) * k, halo: false });
        }
      }
      if (!still && k > 0.25) {
        const [lx, ly] = P.S(...V.p(x0 - 0.04, hL + 0.08, 0));
        loopLabels.push({ x: lx - 18, y: ly - 10, text: '\\oint \\vec E\\cdot d\\vec l = -\\dot\\Phi_B', color: M.field, size: 13.5, alpha: (0.62 + 0.38 * rate) * k });
      }
    }

    if (p.showB) {
      if (gl) {
        const rectA = [[x0, 0, 0], [x0, 0, hL], [x1, 0, hL], [x1, 0, 0]];
        m3.plane(rectA, { color: M.field, alpha: (M.dark ? 0.14 : 0.11) * w * k, borderColor: M.vec.spring, borderAlpha: 0.58 * w * k });
        drawLoopEdges3D(rectA, sgA, M.vec.spring, aLoop);
        if (p.showE && rate > 0.10) {
          m3.arrow([xpProbe, -sgA * aLen, hL * 0.5], [xpProbe, sgA * aLen, hL * 0.5],
            { color: M.field, widthPx: 1.9, tipPx: 7.5, alpha: (0.35 + 0.62 * rate) * k, halo: false });
        }
      }
      if (!still && k > 0.25) {
        const [lx, ly] = P.S(...V.p(x1 + 0.08, -0.06, hL + 0.08));
        loopLabels.push({ x: lx + 24, y: ly + 12, text: '\\oint \\vec B\\cdot d\\vec l = \\mu_0\\varepsilon_0\\dot\\Phi_E', color: M.vec.spring, size: 13.5, alpha: (0.62 + 0.38 * rate) * k });
      }
    }
  }

  // Livello 3 — Sonda Hero sulla sezione x = xp (nessun rettangolo coprente).
  const probeLabels = [];
  if (p.showProbe !== false) {
    const xp = xpProbe;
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
  if (!still && k > 0.25) labelAvoid(P, M, [...probeLabels, ...loopLabels]);
}

function drawPlaneWave2D(S, t, p, still) {
  const { P, M } = S;
  const hMax = visAmp(p), scVis = hMax / Math.max(p.E0, 1);
  const xpProbe = clamp(p.xp, -1.6, 1.6);
  const dxL = clamp(p.lambda * 0.16, 0.18, 0.28);
  const showLoops = p.pol === 'linear' && p.showCurl !== false;

  // Solo vettori verticali nitidi di E: le punte disegnano la sinusoide senza contorno né velo.
  if (p.showE) {
    const eA = M.dark ? 0.86 : 0.90;
    for (let i = 1; i < N_COMB; i++) {
      const x = -X_EXT + (2 * X_EXT * i) / N_COMB;
      const hole = (showLoops && Math.abs(x - xpProbe) < dxL + 0.03) ? 0.26 : 1;
      const ef = endFade(x), y = planeField(x, t, p).Ey * scVis;
      const [a, b] = P.S(x, 0), [c, d] = P.S(x, y);
      if (Math.abs(d - b) > 4 && ef > 0.06) arrowS(P.ctx, a, b, c, d, M.field, { width: 1.5, tip: 6.6, alpha: eA * ef * hole });
    }
  }

  // Campo B entrante/uscente (⊙ / ⊗) con alone opaco che evita il taglio dell'asse x.
  if (p.showB) {
    for (let i = 2; i < N_COMB; i += 2) {
      const x = -X_EXT + (2 * X_EXT * i) / N_COMB;
      if (p.showProbe !== false && Math.abs(x - xpProbe) < 0.10) continue;
      const hole = (showLoops && Math.abs(x - xpProbe) < dxL + 0.03) ? 0.26 : 1;
      const f = planeField(x, t, p), ef = endFade(x);
      const frac = Math.abs(f.Bz * C0) / Math.max(p.E0, 1);
      if (frac < 0.10 || ef < 0.08) continue;
      const [cx, cy] = P.S(x, 0);
      drawBSymbol(P.ctx, cx, cy, 3.8 + 3.6 * Math.sqrt(frac), f.Bz >= 0, M, (0.34 + 0.60 * frac) * ef * hole, 1.55);
    }
  }

  // Spira rettangolare di Faraday nel piano xy attorno alla sonda x = xp.
  const loop2Labels = [];
  if (showLoops && p.showE) {
    const sp = waveSpecs(p), ctx = P.ctx, x0 = xpProbe - dxL, x1 = xpProbe + dxL, hL = hMax * 0.56;
    const ph = sp.k * xpProbe - sp.omegaVis * t, sPh = Math.sin(ph), rate = Math.abs(sPh);
    const w = 0.24 + 0.76 * rate, sgF = -sPh >= 0 ? 1 : -1;
    const [sx0, sy0] = P.S(x0, 0), [sx1, sy1] = P.S(x1, hL);
    ctx.save();
    ctx.fillStyle = M.vec.spring; ctx.globalAlpha = (M.dark ? 0.14 : 0.11) * w;
    ctx.fillRect(Math.min(sx0, sx1), Math.min(sy0, sy1), Math.abs(sx1 - sx0), Math.abs(sy1 - sy0));
    ctx.strokeStyle = M.field; ctx.lineWidth = 1.5; ctx.globalAlpha = 0.64 * w;
    ctx.strokeRect(Math.min(sx0, sx1), Math.min(sy0, sy1), Math.abs(sx1 - sx0), Math.abs(sy1 - sy0));
    ctx.restore();
    drawLoopEdges2D(P, [[x0, 0], [x1, 0], [x1, hL], [x0, hL]], sgF, M.field, 0.32 + 0.65 * rate);
    if (p.showB && rate > 0.08) {
      const [cx, cy] = P.S(xpProbe, hL * 0.5);
      drawBSymbol(ctx, cx, cy, 4.5 + 3.2 * rate, sgF > 0, M, 0.35 + 0.62 * rate, 1.65);
    }
    if (!still) {
      const [lx, ly] = P.S(x0 - 0.04, hL);
      loop2Labels.push({ x: lx - 26, y: ly - 14, text: '\\oint \\vec E\\cdot d\\vec l = -\\dot\\Phi_B', color: M.field, size: 13.5, alpha: 0.62 + 0.38 * rate });
    }
  }

  // Livello 3: Sonda sulla sezione x = xp con E, B e S.
  const probe2Labels = [];
  if (p.showProbe !== false) {
    const xp = xpProbe, fp = planeField(xp, t, p);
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
  if (!still) labelAvoid(P, M, [...probe2Labels, ...loop2Labels]);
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

// Calcola gli anelli chiusi (e i lobi vicini) della funzione di flusso Λ(r,θ,t) = sin²θ · g(r,t) di Hertz.
function buildHertzLoops(t, p) {
  const LEVELS = [0.24, 0.54, 0.82];
  const rMin = 0.14, rMaxScan = R_MAX_DIP + 0.45, N_SCAN = 240, nHalf = 28;
  const rs = new Float64Array(N_SCAN + 1), gs = new Float64Array(N_SCAN + 1);
  for (let i = 0; i <= N_SCAN; i++) {
    const r = rMin + ((rMaxScan - rMin) * i) / N_SCAN;
    rs[i] = r;
    gs[i] = hertzStreamG(r, t, p);
  }
  const bisect = (ra, rb, sgC, lvl) => {
    let lo = ra, hi = rb, fLo = sgC * hertzStreamG(lo, t, p) - lvl;
    for (let k = 0; k < 6; k++) {
      const mid = 0.5 * (lo + hi);
      if ((sgC * hertzStreamG(mid, t, p) - lvl) * fLo >= 0) lo = mid;
      else hi = mid;
    }
    return 0.5 * (lo + hi);
  };
  const loops = [];
  for (const lvl of LEVELS) {
    for (const sgC of [1, -1]) {
      const intervals = [];
      let inSpan = sgC * gs[0] >= lvl, rStart = inSpan ? rMin : 0, attached = inSpan;
      for (let i = 1; i <= N_SCAN; i++) {
        const now = sgC * gs[i] >= lvl;
        if (!inSpan && now) {
          rStart = bisect(rs[i - 1], rs[i], sgC, lvl);
          attached = false;
          inSpan = true;
        } else if (inSpan && !now) {
          const rEnd = bisect(rs[i - 1], rs[i], sgC, lvl);
          intervals.push({ rA: rStart, rB: rEnd, attached });
          inSpan = false;
        }
      }
      for (const { rA, rB, attached: isAtt } of intervals) {
        if (rB - rA < 0.03) continue;
        const rMid = 0.5 * (rA + rB);
        if (rMid > R_MAX_DIP) continue;
        const upper = [];
        for (let j = 0; j <= nHalf; j++) {
          const u = j / nHalf, s = 0.5 * (1 - Math.cos(Math.PI * u)), r = rA + (rB - rA) * s;
          let rho, y;
          if ((!isAtt && j === 0) || j === nHalf) {
            rho = r; y = 0;
          } else {
            const gv = sgC * hertzStreamG(r, t, p);
            const ratio = clamp(lvl / Math.max(gv, 1e-6), 0, 1);
            const sinTh = Math.sqrt(ratio), cosTh = Math.sqrt(Math.max(0, 1 - ratio));
            rho = r * sinTh; y = r * cosTh;
          }
          upper.push([rho, y]);
        }
        const pts = [];
        if (isAtt) {
          for (let j = 0; j <= nHalf; j++) pts.push([upper[j][0], -upper[j][1]]);
          for (let j = nHalf - 1; j >= 0; j--) pts.push([upper[j][0], upper[j][1]]);
        } else {
          for (let j = 0; j <= nHalf; j++) pts.push(upper[j]);
          for (let j = nHalf - 1; j >= 0; j--) pts.push([upper[j][0], -upper[j][1]]);
        }
        loops.push({ pts, closed: !isAtt, rMid, rA, rB, sgC, level: lvl });
      }
    }
  }
  return loops;
}

function drawDipoleSource3D(P, M, V, t, p, gl, k) {
  const qy = dipoleChargeState(t, p, HAND.hist).y;
  if (p.drive === 'hand') {
    if (gl) {
      m3.line([[0, -0.55, 0], [0, 0.55, 0]], { color: M.muted, width: 1.1, dashed: true, alpha: 0.38 * k });
      m3.sphere([0, qy, 0], 0.056, { color: M.pos, glow: true, alpha: 0.96 * k });
    }
    const [qx, qyS] = P.S(...V.p(0, qy, 0));
    if (!gl) chargeDisk(P.ctx, qx, qyS, Math.max(11, 0.056 * P.cam.scale), 1, M, true);
    else {
      P.ctx.save();
      P.ctx.strokeStyle = '#ffffff'; P.ctx.lineWidth = 2;
      P.ctx.beginPath(); P.ctx.moveTo(qx - 5, qyS); P.ctx.lineTo(qx + 5, qyS); P.ctx.moveTo(qx, qyS - 5); P.ctx.lineTo(qx, qyS + 5); P.ctx.stroke();
      P.ctx.restore();
    }
    return;
  }
  const qOff = qy * 0.42;
  if (gl) {
    m3.rod([0, -0.10, 0], [0, 0.10, 0], 0.011, { color: M.muted, alpha: 0.65 * k });
    m3.sphere([0, qOff, 0], 0.036, { color: M.pos, glow: true, alpha: 0.96 * k });
    m3.sphere([0, -qOff, 0], 0.036, { color: M.neg, glow: true, alpha: 0.96 * k });
  } else {
    const [x0, y0] = P.S(...V.p(0, qOff, 0)), [x1, y1] = P.S(...V.p(0, -qOff, 0));
    chargeDisk(P.ctx, x0, y0, 9, 1, M, false);
    chargeDisk(P.ctx, x1, y1, 9, -1, M, false);
  }
}

function drawDipoleProbe3D(S, V, t, p, still, k) {
  if (p.showProbe === false) return;
  const { P, M } = S;
  const xp = clamp(p.xp, -1.6, 1.6);
  const fp = dipoleFieldAt(xp, t, p, HAND.hist);
  const scVis = (1.15 * visAmp(p)) / Math.max(p.E0, 1);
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
  const fronts = magneticWaveFronts(t, p);

  if (p.drive !== 'hand' && gl) {
    // Mix scelto: griglia equatoriale di vettori 3B1B + anelli chiusi di Hertz (E) concatenati con anelli di B.
    if (p.showGrid !== false && p.showE) {
      const rGrid = [0.46, 0.86, 1.26, 1.66];
      const xpProbe = p.showProbe !== false ? clamp(p.xp, -1.6, 1.6) : 99;
      for (const r of rGrid) {
        const env = 1 - smooth01(1.48, R_MAX_DIP, r);
        const f = hertzField2D(r, 0, t, p);
        const len = Math.sign(f.E_y) * clamp(Math.abs(f.E_y) * 0.26, 0, 0.34);
        if (Math.abs(len) < 0.03) continue;
        for (let j = 0; j < 8; j++) {
          const phi = (j + 0.5) * (Math.PI / 4), gx = r * Math.cos(phi), gz = r * Math.sin(phi);
          if (Math.hypot(gx - xpProbe, gz) < 0.18) continue;
          m3.arrow([gx, 0, gz], [gx, len, gz], { color: M.field, widthPx: 1.45, tipPx: 6.2, alpha: 0.62 * env * k, halo: false });
        }
      }
    }

    if (p.showFronts !== false && p.showE) {
      const loops = buildHertzLoops(t, p);
      for (const lp of loops) {
        const env = (1 - smooth01(1.55, R_MAX_DIP, lp.rMid)) * (0.55 + 0.45 * (1 - lp.level * 0.4));
        if (env < 0.05) continue;
        for (const [plane, alphaMul, wPx] of [['xy', 1.0, 1.75], ['yz', 0.52, 1.35]]) {
          for (const sgX of [1, -1]) {
            const pts3 = lp.pts.map(([rho, y]) => (plane === 'xy' ? [sgX * rho, y, 0] : [0, y, sgX * rho]));
            m3.tube(pts3, { color: M.field, widthPx: wPx, alpha: 0.88 * env * alphaMul * k, fadeTail: false });
          }
        }
        if (Math.abs(lp.level - 0.54) < 0.05 && lp.rB < 1.80) {
          const dA = 0.055;
          for (const sgX of [1, -1]) {
            const dOuter = -lp.sgC;
            m3.arrow([sgX * lp.rB, -dOuter * dA, 0], [sgX * lp.rB, dOuter * dA, 0],
              { color: M.field, widthPx: 1.5, tipPx: 6.5, alpha: 0.90 * env * k, halo: false });
            if (lp.closed && lp.rA > 0.22) {
              const dInner = lp.sgC;
              m3.arrow([sgX * lp.rA, -dInner * dA, 0], [sgX * lp.rA, dInner * dA, 0],
                { color: M.field, widthPx: 1.5, tipPx: 6.5, alpha: 0.90 * env * k, halo: false });
            }
          }
        }
      }
    }

    if (p.showB) {
      for (const fr of fronts) {
        const a = fr.alpha * k;
        if (a < 0.05 || fr.r < 0.24) continue;
        wireCircle3D(fr.r, 'xz', M.vec.spring, 1.35, a * 0.42);
        const spanA = 64 * deg;
        for (const aMid of [45 * deg, 225 * deg]) {
          m3.arcArrow([0, 0, 0], fr.r, aMid - fr.sg * spanA * 0.5, aMid + fr.sg * spanA * 0.5,
            { axis: 'y', color: M.vec.spring, widthPx: 2.1, tipPx: 8.8, alpha: a * 0.90 });
        }
      }
    }
  } else if (gl) {
    // Scuoti la carica a mano: linee di campo ritardate morbide + griglia equatoriale opzionale + B.
    if (p.showE !== false) {
      const l3 = buildDipoleLines(t, p, 3);
      m3.fieldLines(l3, { alpha: 0.90 * k, fog: k, fogR: 1.95, ramp: rampE(M), widthPx: 1.65 });
    }
    if (p.showGrid !== false && p.showE) {
      const scVis = (1.15 * visAmp(p)) / Math.max(p.E0, 1);
      for (const r of [0.55, 1.05, 1.55]) {
        const ey = dipoleFieldAt(r, t, p, HAND.hist).Ey * scVis;
        if (Math.abs(ey) < 0.03) continue;
        const env = 1 - smooth01(1.48, R_MAX_DIP, r);
        for (let j = 0; j < 8; j++) {
          const phi = (j + 0.5) * (Math.PI / 4);
          m3.arrow([r * Math.cos(phi), 0, r * Math.sin(phi)], [r * Math.cos(phi), ey, r * Math.sin(phi)],
            { color: M.field, widthPx: 1.4, tipPx: 6.0, alpha: 0.58 * env * k, halo: false });
        }
      }
    }
    if (p.showB) {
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

  drawDipoleSource3D(P, M, V, t, p, gl, k);
  drawDipoleProbe3D(S, V, t, p, still, k);
}

function drawDipole2D(S, t, p, still) {
  const { P, M } = S;
  const ctx = P.ctx;
  const qy = dipoleChargeState(t, p, HAND.hist).y;
  const fronts = magneticWaveFronts(t, p);
  const scVis = (1.15 * visAmp(p)) / Math.max(p.E0, 1);
  const xpProbe = p.showProbe !== false ? clamp(p.xp, -1.6, 1.6) : 99;

  if (p.drive !== 'hand') {
    // Livello 1 — Griglia regolare di vettori E stile 3Blue1Brown.
    if (p.showGrid !== false && p.showE) {
      for (let gx = -1.85; gx <= 1.86; gx += 0.37) {
        for (let gy = -1.10; gy <= 1.11; gy += 0.36) {
          const r = Math.hypot(gx, gy);
          if (r < 0.28 || r > R_MAX_DIP) continue;
          if (Math.abs(gx - xpProbe) < 0.16 && Math.abs(gy) < 0.18) continue;
          const f = hertzField2D(Math.abs(gx), gy, t, p);
          if (f.Emag < 1e-3) continue;
          const ex = (gx >= 0 ? 1 : -1) * f.E_rho, ey = f.E_y, mag = f.Emag;
          const sat = mag / (mag + 0.85), len = 0.21 * sat;
          const vx = (ex / mag) * len * 0.5, vy = (ey / mag) * len * 0.5;
          const alpha = (0.18 + 0.46 * sat) * (1 - smooth01(1.65, 2.08, r));
          const [a, b] = P.S(gx - vx, gy - vy), [c, d] = P.S(gx + vx, gy + vy);
          if (Math.hypot(c - a, d - b) > 3.5) arrowS(ctx, a, b, c, d, M.field, { width: 1.25, tip: 5.2, alpha });
        }
      }
    }

    // Livello 2 — Anelli chiusi di Hertz (E) su entrambi i lati.
    if (p.showFronts !== false && p.showE) {
      const loops = buildHertzLoops(t, p);
      for (const lp of loops) {
        const env = (1 - smooth01(1.55, R_MAX_DIP, lp.rMid)) * (0.55 + 0.45 * (1 - lp.level * 0.4));
        if (env < 0.05) continue;
        const alpha = (M.dark ? 0.88 : 0.90) * env;
        for (const side of [1, -1]) {
          ctx.save();
          ctx.strokeStyle = M.field; ctx.lineWidth = 1.75; ctx.globalAlpha = alpha;
          ctx.beginPath();
          lp.pts.forEach(([rho, y], idx) => {
            const [sx, sy] = P.S(side * rho, y);
            if (idx === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
          });
          if (lp.closed) ctx.closePath();
          ctx.stroke();
          ctx.restore();
          if (Math.abs(lp.level - 0.54) < 0.05 && lp.rB < 1.80) {
            const dA = 0.055, dOuter = -lp.sgC;
            const [o0, o1] = P.S(side * lp.rB, -dOuter * dA), [o2, o3] = P.S(side * lp.rB, dOuter * dA);
            arrowS(ctx, o0, o1, o2, o3, M.field, { width: 1.65, tip: 6.4, alpha });
            if (lp.closed && lp.rA > 0.22) {
              const dInner = lp.sgC;
              const [i0, i1] = P.S(side * lp.rA, -dInner * dA), [i2, i3] = P.S(side * lp.rA, dInner * dA);
              arrowS(ctx, i0, i1, i2, i3, M.field, { width: 1.65, tip: 6.4, alpha });
            }
          }
        }
      }
    }

    // Livello 3 — Campo magnetico B_φ (⊙ / ⊗) lungo i massimi di flusso.
    if (p.showB) {
      const elevs = [-32 * deg, 0, 32 * deg];
      for (const fr of fronts) {
        if (fr.alpha < 0.05 || fr.r < 0.22) continue;
        for (const side of [1, -1]) {
          for (const al of elevs) {
            const sinTh = Math.cos(al), wx = side * fr.r * sinTh, wy = fr.r * Math.sin(al);
            if (Math.abs(wx - xpProbe) < 0.14 && Math.abs(wy) < 0.14) continue;
            const [cx, cy] = P.S(wx, wy);
            drawBSymbol(ctx, cx, cy, (3.8 + 3.2 * fr.frac) * (0.65 + 0.35 * sinTh), side * fr.sg > 0, M, fr.alpha * 0.88, 1.55);
          }
        }
      }
    }

    const qOff = qy * 0.42;
    P.line([[0, -0.10], [0, 0.10]], { color: M.muted, width: 3.0, alpha: 0.72 });
    const [px0, py0] = P.S(0, qOff), [px1, py1] = P.S(0, -qOff);
    chargeDisk(ctx, px0, py0, 9.5, 1, M, false);
    chargeDisk(ctx, px1, py1, 9.5, -1, M, false);
  } else {
    if (p.showGrid !== false && p.showE) {
      for (let gx = -1.85; gx <= 1.86; gx += 0.37) {
        for (let gy = -1.10; gy <= 1.11; gy += 0.36) {
          const r = Math.hypot(gx, gy);
          if (r < 0.30 || r > R_MAX_DIP) continue;
          if (Math.abs(gx - xpProbe) < 0.16 && Math.abs(gy) < 0.18) continue;
          const sinTh = Math.abs(gx) / r, ey = dipoleFieldAt(r, t, p, HAND.hist).Ey * sinTh * scVis;
          const sat = clamp(Math.abs(ey) / 0.35, 0, 1);
          if (sat < 0.08) continue;
          const tx = -Math.sign(gx) * (gy / r), ty = Math.abs(gx) / r, sgn = Math.sign(ey), hL = 0.10 * sat * sgn;
          const [a, b] = P.S(gx - tx * hL, gy - ty * hL), [c, d] = P.S(gx + tx * hL, gy + ty * hL);
          arrowS(ctx, a, b, c, d, M.field, { width: 1.25, tip: 5.2, alpha: (0.16 + 0.44 * sat) * (1 - smooth01(1.65, 2.08, r)) });
        }
      }
    }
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
            const wx = side * fr.r * Math.cos(al), wy = fr.r * Math.sin(al);
            if (Math.abs(wx - xpProbe) < 0.14 && Math.abs(wy) < 0.14) continue;
            const [cx, cy] = P.S(wx, wy);
            drawBSymbol(ctx, cx, cy, 3.8 + 3.4 * fr.frac, side * fr.sg > 0, M, fr.alpha * 0.88, 1.5);
          }
        }
      }
    }
    P.line([[0, -0.55], [0, 0.55]], { color: M.muted, width: 1.1, dash: [4, 5], alpha: 0.42 });
    const [qx, qyS] = P.S(0, qy);
    chargeDisk(ctx, qx, qyS, Math.max(12, 0.055 * P.cam.scale), 1, M, true);
  }

  if (p.showProbe !== false) {
    const xp = xpProbe, fp = dipoleFieldAt(xp, t, p, HAND.hist);
    const [ox, oy] = P.S(xp, 0), [ex, eyS] = P.S(xp, fp.Ey * scVis);
    if (p.showE && Math.abs(eyS - oy) > 5) arrowS(ctx, ox, oy, ex, eyS, M.field, { width: 3.0, tip: 11, halo: M.bg });
    if (p.showS && fp.Emag > 1e-3) {
      const sgx = xp >= 0 ? 1 : -1;
      const sLen = 0.24 + 0.24 * clamp(fp.Emag / Math.max(p.E0 * 0.22, 1), 0, 1.2);
      const [sxP, syP] = P.S(xp + sgx * sLen, 0);
      arrowS(ctx, ox, oy, sxP, syP, M.force, { width: 2.7, tip: 10.5, halo: M.bg });
      if (!still) tex(P, sxP + sgx * 13, syP - 13, '\\vec S', { size: 16, color: M.force, halo: M.bg });
    }
    if (p.showB && fp.Bmag > 1e-18) {
      drawBSymbol(ctx, ox, oy, 9.2, fp.Bz >= 0, M, 0.94, 1.9);
      if (!still) tex(P, ox - 16, oy + 16, '\\vec B', { size: 16, color: M.vec.spring, halo: M.bg });
    } else {
      drawProbeDot2D(ctx, ox, oy, M);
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
