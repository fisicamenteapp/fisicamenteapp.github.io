// Onde elettromagnetiche: onda piana 3D (lineare, circolare, ellittica) e radiazione da carica/dipolo oscillante.
import { clamp, deg, niceStep } from '../core/math.js';
import {
  palette, drawPlaneAxes, drawFieldLinesM, chargeDisk, arrowS,
  tex, texBox, isAxesShown,
} from '../core/manim.js';
import { Stage, CT } from '../core/annot.js';
import { camera3d, background3d, orbit3d, axes3d } from '../core/view3d.js';
import { space3d } from '../core/space3d.js';
import * as m3 from '../core/manim3d.js';
import {
  C0, C_VIS, PARAMS, PRESETS, GRAPHS, THEORY,
  waveSpecs, planeField, dipoleChargeState, dipoleFieldAt, fieldAtProbe, sampleHand,
  init, step, done, snapshot, stateAt, resumeFrom, sample, formulas,
} from './emwave-phys.js';

const stage = new Stage();
const X_EXT = 1.80;      // semilunghezza visibile dell'asse di propagazione (m)
const N_COMB = 24;       // numero di frecce lungo il pettine in 3D/2D
const N_CURVE = 112;     // punti per la curva inviluppo continua
const R_MAX_DIP = 2.05;  // raggio massimo delle linee del dipolo radiante (m)

let CAM = null;
let HAND = { y: 0, v: 0, lastT: 0, hist: [], dragging: false };

function resetHand() {
  HAND = { y: 0, v: 0, lastT: 0, hist: [], dragging: false };
}

function recordHand(nowT) {
  if (!HAND.hist.length) {
    HAND.hist.push({ t: nowT, y: HAND.y, v: 0 });
    HAND.lastT = nowT;
    return;
  }
  const last = HAND.hist[HAND.hist.length - 1];
  const dt = nowT - last.t;
  if (dt < 1 / 240) return;
  const rv = (HAND.y - last.y) / dt;
  const kv = 1 - Math.exp(-dt / 0.045);
  HAND.v += (rv - HAND.v) * kv;
  HAND.hist.push({ t: nowT, y: HAND.y, v: HAND.v });
  if (HAND.hist.length > 420) HAND.hist.shift();
  HAND.lastT = nowT;
}

const waveClock = (s, p, still) => {
  if (p.mode === 'dipole' && p.drive === 'hand' && !still) {
    return performance.now() / 1000;
  }
  return s.t;
};

// Scala visiva dell'ampiezza (m sullo schermo) in funzione di E₀.
const visAmp = p => 0.20 + 0.46 * (clamp(p.E0, 10, 300) / 300);

/* ---------------- Etichette e proiezioni ---------------- */

function planePainter(P, V) {
  const PP = Object.create(P);
  PP.S = (x, y) => P.cam.toScreen(...V.p(x, y, 0));
  return PP;
}

function labelAvoid(P, M, candidates) {
  const placed = [];
  for (const c of candidates) {
    if (!c) continue;
    const B = texBox(P, c.text, c.size ?? 16);
    const hw = B.w / 2 + 5, hh = (B.bot - B.top) / 2 + 5;
    if (placed.some(q => Math.abs(q.x - c.x) < q.hw + hw && Math.abs(q.y - c.y) < q.hh + hh)) continue;
    placed.push({ x: c.x, y: c.y, hw, hh });
    tex(P, c.x, c.y, c.text, { size: c.size ?? 16, color: c.color, halo: M.bg, alpha: c.alpha ?? 1 });
  }
}

/* ---------------- Onda piana ---------------- */

function drawPlaneWave3D(S, V, t, p, still, k) {
  const { P, M } = S;
  const scVis = visAmp(p) / Math.max(p.E0, 1);
  const scB = scVis * C0 * 0.78;
  const gl = m3.is3dActive() && !still;

  // Pettine di frecce E e B + curve inviluppo continue lungo l'asse x.
  const ePts = [], bPts = [];
  for (let i = 0; i <= N_CURVE; i++) {
    const x = -X_EXT + (2 * X_EXT * i) / N_CURVE;
    const f = planeField(x, t, p);
    if (p.showE) ePts.push([x, f.Ey * scVis, f.Ez * scVis]);
    if (p.showB) bPts.push([x, f.By * scB, f.Bz * scB]);
  }
  if (gl) {
    if (p.showE) m3.tube(ePts, { color: M.field, widthPx: 2.7, alpha: 0.96 * k, fadeTail: false });
    if (p.showB) m3.tube(bPts, { color: M.vec.spring, widthPx: 2.7, alpha: 0.94 * k, fadeTail: false });
  } else {
    const PP = planePainter(P, V);
    const proj = pts => pts.map(([x, y, z]) => V.p(x, y, z));
    if (p.showE) P.line(proj(ePts), { color: M.field, width: 2.2, alpha: 0.9 * k });
    if (p.showB) P.line(proj(bPts), { color: M.vec.spring, width: 2.2, alpha: 0.88 * k });
    void PP;
  }

  for (let i = 0; i <= N_COMB; i++) {
    const x = -X_EXT + (2 * X_EXT * i) / N_COMB;
    const f = planeField(x, t, p);
    const ey = f.Ey * scVis, ez = f.Ez * scVis;
    const by = f.By * scB, bz = f.Bz * scB;
    if (gl) {
      if (p.showE && Math.hypot(ey, ez) > 0.025) {
        m3.arrow([x, 0, 0], [x, ey, ez], { color: M.field, widthPx: 1.85, tipPx: 7.2, alpha: 0.78 * k, halo: false });
      }
      if (p.showB && Math.hypot(by, bz) > 0.025) {
        m3.arrow([x, 0, 0], [x, by, bz], { color: M.vec.spring, widthPx: 1.85, tipPx: 7.2, alpha: 0.74 * k, halo: false });
      }
    } else {
      const draw2 = (v0, v1, col) => {
        const [a, b] = P.S(...V.p(...v0)), [c, d] = P.S(...V.p(...v1));
        if (Math.hypot(c - a, d - b) > 5) arrowS(P.ctx, a, b, c, d, col, { width: 1.6, tip: 6.5, alpha: 0.72 * k });
      };
      if (p.showE) draw2([x, 0, 0], [x, ey, ez], M.field);
      if (p.showB) draw2([x, 0, 0], [x, by, bz], M.vec.spring);
    }
  }

  // Piano trasversale della sonda, ellisse di polarizzazione e terna (E, B, S) dal vivo.
  if (p.showProbe !== false) {
    const xp = clamp(p.xp, -X_EXT, X_EXT);
    const fp = planeField(xp, t, p);
    const rP = visAmp(p) * 1.15;
    if (gl) {
      m3.plane([[xp, -rP, -rP], [xp, rP, -rP], [xp, rP, rP], [xp, -rP, rP]],
        { color: M.sel, alpha: 0.09 * k, borderColor: M.sel, borderAlpha: 0.34 * k });
      if (p.pol !== 'linear') {
        const loop = [], kPol = waveSpecs(p).kPol, r0 = visAmp(p);
        for (let i = 0; i <= 48; i++) {
          const ph = (i / 48) * 2 * Math.PI;
          loop.push([xp, r0 * Math.cos(ph), r0 * kPol * Math.sin(ph)]);
        }
        m3.tube(loop, { color: M.field, widthPx: 1.6, alpha: 0.48 * k, fadeTail: false });
      }
      const ev = [xp, fp.Ey * scVis, fp.Ez * scVis];
      const bv = [xp, fp.By * scB, fp.Bz * scB];
      const sLen = 0.22 + 0.26 * (fp.Emag / Math.max(p.E0, 1));
      if (p.showE && Math.hypot(ev[1], ev[2]) > 0.03) {
        m3.arrow([xp, 0, 0], ev, { color: M.field, widthPx: 3.1, tipPx: 10.5, alpha: 0.98 * k, halo: true });
      }
      if (p.showB && Math.hypot(bv[1], bv[2]) > 0.03) {
        m3.arrow([xp, 0, 0], bv, { color: M.vec.spring, widthPx: 3.1, tipPx: 10.5, alpha: 0.98 * k, halo: true });
      }
      if (p.showS && fp.Emag > 1e-3) {
        m3.arrow([xp, 0, 0], [xp + sLen, 0, 0], { color: M.force, widthPx: 3.1, tipPx: 10.5, alpha: 0.98 * k, halo: true });
      }
    }

    // Punto sonda e etichette anti-sovrapposizione in Computer Modern.
    const [ox, oy] = P.S(...V.p(xp, 0, 0));
    P.ctx.save();
    P.ctx.fillStyle = M.sel; P.ctx.strokeStyle = M.bg; P.ctx.lineWidth = 2;
    P.ctx.beginPath(); P.ctx.arc(ox, oy, 5.5, 0, Math.PI * 2); P.ctx.fill(); P.ctx.stroke();
    P.ctx.restore();

    if (!still && k > 0.25) {
      const [ex, eyS] = P.S(...V.p(xp, fp.Ey * scVis, fp.Ez * scVis));
      const [bx, byS] = P.S(...V.p(xp, fp.By * scB, fp.Bz * scB));
      const sLen = 0.22 + 0.26 * (fp.Emag / Math.max(p.E0, 1));
      const [sxP, syP] = P.S(...V.p(xp + sLen, 0, 0));
      const nudge = (ax, ay) => {
        const dx = ax - ox, dy = ay - oy, d = Math.hypot(dx, dy);
        return d < 12 ? null : { x: ax + (dx / d) * 16, y: ay + (dy / d) * 16 };
      };
      const ePos = p.showE ? nudge(ex, eyS) : null;
      const bPos = p.showB ? nudge(bx, byS) : null;
      const sPos = p.showS ? nudge(sxP, syP) : null;
      labelAvoid(P, M, [
        ePos && { ...ePos, text: '\\vec E', color: M.field, alpha: k },
        bPos && { ...bPos, text: '\\vec B', color: M.vec.spring, alpha: k },
        sPos && { ...sPos, text: '\\vec S', color: M.force, alpha: k },
      ]);
    }
  }
}

function drawPlaneWave2D(S, t, p, still) {
  const { P, M } = S;
  const scVis = visAmp(p) / Math.max(p.E0, 1);

  // Curva continua E_y(x) e pettine di frecce.
  if (p.showE) {
    const pts = [];
    for (let i = 0; i <= N_CURVE; i++) {
      const x = -X_EXT + (2 * X_EXT * i) / N_CURVE;
      pts.push([x, planeField(x, t, p).Ey * scVis]);
    }
    P.line(pts, { color: M.field, width: 2.3, alpha: 0.94 });
    for (let i = 0; i <= N_COMB; i++) {
      const x = -X_EXT + (2 * X_EXT * i) / N_COMB;
      const y = planeField(x, t, p).Ey * scVis;
      const [a, b] = P.S(x, 0), [c, d] = P.S(x, y);
      if (Math.abs(d - b) > 5) arrowS(P.ctx, a, b, c, d, M.field, { width: 1.7, tip: 7, alpha: 0.78 });
    }
  }

  // Campo B entrante/uscente (⊙ / ⊗) lungo l'asse x.
  if (p.showB) {
    const ctx = P.ctx;
    ctx.save();
    for (let i = 0; i <= N_COMB; i++) {
      const x = -X_EXT + (2 * X_EXT * i) / N_COMB;
      const f = planeField(x, t, p);
      const frac = Math.abs(f.Bz * C0) / Math.max(p.E0, 1);
      if (frac < 0.08) continue;
      const [cx, cy] = P.S(x, 0), r = 3.5 + 4.5 * frac;
      ctx.globalAlpha = 0.28 + 0.68 * frac;
      ctx.strokeStyle = ctx.fillStyle = M.vec.spring;
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
      if (f.Bz >= 0) {
        ctx.beginPath(); ctx.arc(cx, cy, Math.max(1.4, r * 0.3), 0, Math.PI * 2); ctx.fill();
      } else {
        const d = r * 0.62;
        ctx.beginPath(); ctx.moveTo(cx - d, cy - d); ctx.lineTo(cx + d, cy + d);
        ctx.moveTo(cx + d, cy - d); ctx.lineTo(cx - d, cy + d); ctx.stroke();
      }
    }
    ctx.restore();
  }

  // Sonda mobile lungo l'asse x.
  if (p.showProbe !== false) {
    const xp = clamp(p.xp, -X_EXT, X_EXT), fp = planeField(xp, t, p);
    const ey = fp.Ey * scVis, hG = visAmp(p) * 1.1;
    P.line([[xp, -hG], [xp, hG]], { color: M.sel, width: 1.3, dash: [4, 4], alpha: 0.65 });
    const [ox, oy] = P.S(xp, 0), [ex, eyS] = P.S(xp, ey);
    if (p.showE && Math.abs(eyS - oy) > 5) arrowS(P.ctx, ox, oy, ex, eyS, M.field, { width: 3.1, tip: 10.5, halo: M.bg });
    if (p.showS && fp.Emag > 1e-3) {
      const sLen = 0.24 + 0.25 * (fp.Emag / Math.max(p.E0, 1));
      const [sxP, syP] = P.S(xp + sLen, 0);
      arrowS(P.ctx, ox, oy, sxP, syP, M.force, { width: 3.1, tip: 10.5, halo: M.bg });
      if (!still) tex(P, sxP + 12, syP - 12, '\\vec S', { size: 16, color: M.force, halo: M.bg });
    }
    if (!still && p.showE && Math.abs(eyS - oy) > 10) {
      tex(P, ex + 14, eyS, '\\vec E', { size: 16, color: M.field, halo: M.bg });
    }
    P.ctx.save();
    P.ctx.fillStyle = M.sel; P.ctx.strokeStyle = M.bg; P.ctx.lineWidth = 2;
    P.ctx.beginPath(); P.ctx.arc(ox, oy, 5.5, 0, Math.PI * 2); P.ctx.fill(); P.ctx.stroke();
    P.ctx.restore();
  }
}

/* ---------------- Dipolo oscillante (radiazione EM) ---------------- */

// Linee di campo elettriche ritardate di una carica che oscilla verticalmente lungo y:
// ogni raggio parte attaccato alla carica (0, yq(t), 0) e si incurva trasversalmente con t_ret = t - r / C_VIS.
function buildDipoleLines(t, p, dim = 3) {
  const sp = waveSpecs(p);
  const qNow = dipoleChargeState(t, p, HAND.hist).y;
  const ampScale = p.drive === 'hand' ? 1 : (0.65 + 0.55 * (p.E0 / 120));
  const nR = 54, rMin = 0.065;
  const az = dim === 3 ? [0, Math.PI / 3, 2 * Math.PI / 3] : [0];
  const elevs = [-0.62, -0.32, 0, 0.32, 0.62];
  const sides = dim === 3 ? [1, -1] : [1, -1];
  const lines = [];

  for (let aIdx = 0; aIdx < az.length; aIdx++) {
    const phi = az[aIdx], cP = Math.cos(phi), sP = Math.sin(phi);
    for (const sg of sides) {
      const sideAz = sg === 1 ? 1 : -1;
      for (const alpha of elevs) {
        const ca = Math.cos(alpha), sa = Math.sin(alpha);
        if (dim === 3) {
          const P = new Float32Array(3 * nR), R = new Float32Array(nR);
          for (let i = 0; i < nR; i++) {
            const f = i / (nR - 1), r = rMin + (R_MAX_DIP - rMin) * f;
            const yRet = dipoleChargeState(t - r / C_VIS, p, HAND.hist).y;
            const shift = (yRet - qNow) * ca * ampScale;
            const rx = r * ca * cP * sideAz, ry = qNow + r * sa + shift, rz = r * ca * sP * sideAz;
            P[3 * i] = rx; P[3 * i + 1] = ry; P[3 * i + 2] = rz;
            const rad = 0.25 + 0.75 * ca * (1 - 0.65 * f);
            R[i] = clamp(rad, 0.08, 1);
          }
          lines.push({ pts: P, ramp: R, dir: 1 });
        } else {
          const pts = [];
          for (let i = 0; i < nR; i++) {
            const f = i / (nR - 1), r = rMin + (R_MAX_DIP - rMin) * f;
            const yRet = dipoleChargeState(t - r / C_VIS, p, HAND.hist).y;
            const shift = (yRet - qNow) * ca * ampScale;
            pts.push([r * ca * sideAz, qNow + r * sa + shift]);
          }
          lines.push({ pts, dir: 1 });
        }
      }
    }
  }
  void sp;
  return lines;
}

function drawDipoleProbe3D(S, V, t, p, still, k) {
  if (p.showProbe === false) return;
  const { P, M } = S;
  const xp = clamp(p.xp, -X_EXT, X_EXT);
  const fp = dipoleFieldAt(xp, t, p, HAND.hist);
  const scVis = visAmp(p) / Math.max(p.E0, 1);
  const scB = scVis * C0 * 0.78;
  const gl = m3.is3dActive() && !still;
  const sgx = xp >= 0 ? 1 : -1;

  if (gl) {
    if (p.showE && Math.abs(fp.Ey * scVis) > 0.025) {
      m3.arrow([xp, 0, 0], [xp, fp.Ey * scVis, 0], { color: M.field, widthPx: 3.0, tipPx: 10.5, alpha: 0.98 * k, halo: true });
    }
    if (p.showB && Math.abs(fp.Bz * scB) > 0.025) {
      m3.arrow([xp, 0, 0], [xp, 0, fp.Bz * scB], { color: M.vec.spring, widthPx: 3.0, tipPx: 10.5, alpha: 0.98 * k, halo: true });
    }
    if (p.showS && fp.Emag > 1e-3) {
      const sLen = 0.22 + 0.24 * clamp(fp.Emag / Math.max(p.E0, 1), 0, 1.2);
      m3.arrow([xp, 0, 0], [xp + sgx * sLen, 0, 0], { color: M.force, widthPx: 3.0, tipPx: 10.5, alpha: 0.98 * k, halo: true });
    }
  }
  const [ox, oy] = P.S(...V.p(xp, 0, 0));
  P.ctx.save();
  P.ctx.fillStyle = M.sel; P.ctx.strokeStyle = M.bg; P.ctx.lineWidth = 2;
  P.ctx.beginPath(); P.ctx.arc(ox, oy, 5.5, 0, Math.PI * 2); P.ctx.fill(); P.ctx.stroke();
  P.ctx.restore();

  if (!still && k > 0.25) {
    const [ex, eyS] = P.S(...V.p(xp, fp.Ey * scVis, 0));
    const [bx, byS] = P.S(...V.p(xp, 0, fp.Bz * scB));
    const sLen = 0.22 + 0.24 * clamp(fp.Emag / Math.max(p.E0, 1), 0, 1.2);
    const [sxP, syP] = P.S(...V.p(xp + sgx * sLen, 0, 0));
    const nudge = (ax, ay) => {
      const dx = ax - ox, dy = ay - oy, d = Math.hypot(dx, dy);
      return d < 12 ? null : { x: ax + (dx / d) * 16, y: ay + (dy / d) * 16 };
    };
    const ePos = p.showE ? nudge(ex, eyS) : null;
    const bPos = p.showB ? nudge(bx, byS) : null;
    const sPos = p.showS ? nudge(sxP, syP) : null;
    labelAvoid(P, M, [
      ePos && { ...ePos, text: '\\vec E', color: M.field, alpha: k },
      bPos && { ...bPos, text: '\\vec B', color: M.vec.spring, alpha: k },
      sPos && { ...sPos, text: '\\vec S', color: M.force, alpha: k },
    ]);
  }
}

function drawDipole3D(S, V, t, p, still, k) {
  const { P, M } = S;
  const gl = m3.is3dActive() && !still;
  const qy = dipoleChargeState(t, p, HAND.hist).y;

  if (p.showE !== false) {
    const l3 = buildDipoleLines(t, p, 3);
    const flow = still ? null : { t, k: 0.9 };
    if (gl) m3.fieldLines(l3, { alpha: 0.92 * k, fog: k, fogR: 2.1, ramp: M.ramp, flow });
  }

  // Anelli magnetici B attorno all'asse di oscillazione che si espandono insieme alle creste.
  if (p.showB && gl) {
    const lam = Math.max(0.35, p.lambda), nRings = 4;
    const phase = ((C_VIS * t) % lam + lam) % lam;
    for (let m = 0; m < nRings; m++) {
      const r = 0.18 + phase * 0.6 + m * lam * 0.52;
      if (r > R_MAX_DIP * 0.92) continue;
      const ring = [], alphaR = 0.55 * (1 - r / (R_MAX_DIP * 1.05)) * k;
      if (alphaR < 0.05) continue;
      for (let i = 0; i <= 48; i++) {
        const phi = (i / 48) * 2 * Math.PI;
        ring.push([r * Math.cos(phi), 0, r * Math.sin(phi)]);
      }
      m3.tube(ring, { color: M.vec.spring, widthPx: 1.8, alpha: alphaR, fadeTail: false });
    }
  }

  if (p.drive === 'hand') {
    const guide = [[0, -0.55, 0], [0, 0.55, 0]];
    if (gl) m3.line(guide, { color: M.muted, width: 1.2, dashed: true, alpha: 0.45 * k });
  }

  if (gl) m3.sphere([0, qy, 0], 0.058, { color: M.pos, glow: true, alpha: 0.96 * k });
  const [qx, qyS] = P.S(...V.p(0, qy, 0));
  if (!gl) chargeDisk(P.ctx, qx, qyS, Math.max(11, 0.058 * P.cam.scale), 1, M, p.drive === 'hand');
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
  if (p.showE !== false) {
    const l2 = buildDipoleLines(t, p, 2);
    const flow = still ? null : { t, k: 0.9 };
    drawFieldLinesM(P, l2, M, { mag: () => 2e5, lo: 1e4, hi: 3e6, flow });
  }
  if (p.drive === 'hand') {
    P.line([[0, -0.55], [0, 0.55]], { color: M.muted, width: 1.2, dash: [4, 5], alpha: 0.5 });
  }
  const [qx, qyS] = P.S(0, qy);
  chargeDisk(P.ctx, qx, qyS, Math.max(12, 0.055 * P.cam.scale), 1, M, p.drive === 'hand');

  if (p.showProbe !== false) {
    const xp = clamp(p.xp, -X_EXT, X_EXT);
    const fp = dipoleFieldAt(xp, t, p, HAND.hist);
    const scVis = visAmp(p) / Math.max(p.E0, 1);
    const [ox, oy] = P.S(xp, 0), [ex, eyS] = P.S(xp, fp.Ey * scVis);
    if (p.showE && Math.abs(eyS - oy) > 5) arrowS(P.ctx, ox, oy, ex, eyS, M.field, { width: 3.0, tip: 10.5, halo: M.bg });
    if (p.showS && fp.Emag > 1e-3) {
      const sgx = xp >= 0 ? 1 : -1;
      const sLen = 0.24 + 0.24 * clamp(fp.Emag / Math.max(p.E0, 1), 0, 1.2);
      const [sxP, syP] = P.S(xp + sgx * sLen, 0);
      arrowS(P.ctx, ox, oy, sxP, syP, M.force, { width: 3.0, tip: 10.5, halo: M.bg });
      if (!still) tex(P, sxP + sgx * 12, syP - 12, '\\vec S', { size: 16, color: M.force, halo: M.bg });
    }
    P.ctx.save();
    P.ctx.fillStyle = M.sel; P.ctx.strokeStyle = M.bg; P.ctx.lineWidth = 2;
    P.ctx.beginPath(); P.ctx.arc(ox, oy, 5.5, 0, Math.PI * 2); P.ctx.fill(); P.ctx.stroke();
    P.ctx.restore();
  }
}

/* ---------------- Esportazione esperimento ---------------- */

export default {
  id: 'emwave',
  title: 'Onde elettromagnetiche',
  subtitle: 'Onda piana 3D (E ⟂ B), polarizzazione, Poynting e dipolo oscillante',
  axes: true,
  dt: 1 / 120,
  params: PARAMS,
  presets: PRESETS,
  graphs: GRAPHS,
  theory: THEORY,

  view() {
    return { xmin: -2.0, xmax: 2.0, ymin: -1.15, ymax: 1.15 };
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
      const [px, py] = pt(clamp(p.xp, -X_EXT, X_EXT), 0, 0);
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
      HAND.y = clamp(uy, -0.55, 0.55);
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
