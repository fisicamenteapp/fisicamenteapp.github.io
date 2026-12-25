// Modulo «Cicli termici e Carnot» (area Termodinamica): Carnot, Carnot inverso, ciclo rettangolare.
// Modello pieno in 3D (cilindro di vetro, blocco caldo e blocco freddo che lo toccano a turno, manica isolante nelle adiabatiche) col piano p-V
// e il bilancio delle energie; a vista 3D spenta, cilindro piatto + piano p-V + schema dei flussi.

import { clamp, deg, tn, fmt, niceStep } from '../core/math.js';
import { palette, mixHex, drawPlaneGrid, tex, arrowS, reducedMotion } from '../core/manim.js';
import { Stage, C as Ccol, CT } from '../core/annot.js';
import { camera3d, orbit3d } from '../core/view3d.js';
import { line as line3, arrow as arrow3, is3dActive } from '../core/manim3d.js';
import { solidScene } from '../core/solid3d.js';
import { createGas, stepGas, countOf, gasScene, glassTube, speedLut, pistonSet, PIST, R as RCYL } from '../core/gas3d.js';
import {
  R_GAS, KPA_PER_ATM, N_PARTICLES, CYCLE_DURATION, KIND_LABEL,
  gasProps, computeCycle, evalAtPhase, cycleBounds,
  createParticles, stepParticles, particleSpeed, toC,
} from './cycles-phys.js';

const stage = new Stage();
let lastState = null;
let lastParams = null;
let cam3 = false;   // il modello 3D è sul canvas sottostante

// Geometria 2D fissa in coordinate mondo (m)
const CYL = {
  cx: -3.35,
  halfW: 0.92,
  yBot: -1.30,
  hMax: 2.75,
  pistonH: 0.21,
  rodH: 0.50,
};

// Piano di Clapeyron p-V al centro
const PV_BOX = {
  x0: -1.25,
  x1: 2.65,
  y0: -1.25,
  y1: 2.45,
};

// Schema flussi termici (Sankey semplificato) a destra
const FLOW_BOX = {
  cx: 3.98,
  yTop: 1.55,
  yBot: -1.15,
};

const isCarnotOrFridge = p => p.scene === 'carnot' || p.scene === 'fridge';
const isRect = p => p.scene === 'rect';

// Colore della trasformazione coerente con gas.js
function kindColor(kind, M) {
  if (kind === 'isothermal') return M.vec.vel;
  if (kind === 'isobaric') return M.vec.acc;
  if (kind === 'isochoric') return M.pos;
  return M.vec.tension; // adiabatica
}

// Colore termico della particella dal blu (lenta) al rosso (veloce)
function thermalColor(speedNorm, M, enabled) {
  if (!enabled) return M.dark ? '#58C4DD' : '#1f86ad';
  const u = clamp((speedNorm - 0.35) / 1.55, 0, 1);
  const c0 = M.dark ? '#3B9EFF' : '#1668b3';
  const c1 = M.dark ? '#5CD0B3' : '#12876c';
  const c2 = M.dark ? '#F7C948' : '#c98a00';
  const c3 = M.dark ? '#FC6255' : '#d9443a';
  if (u < 0.36) return mixHex(c0, c1, u / 0.36);
  if (u < 0.68) return mixHex(c1, c2, (u - 0.36) / 0.32);
  return mixHex(c2, c3, (u - 0.68) / 0.32);
}

// Scala cromatica della temperatura
function tempColor(T, M) {
  const cBlue = M.dark ? '#3B82F6' : '#1D4ED8';
  const cCyan = M.dark ? '#22D3EE' : '#0891B2';
  const cAmber = M.dark ? '#F59E0B' : '#D97706';
  const cRed = M.dark ? '#FF4D4D' : '#DC2626';
  if (T <= 240) return mixHex(cBlue, cCyan, clamp((T - 120) / 120, 0, 1));
  if (T <= 380) return mixHex(cCyan, cAmber, (T - 240) / 140);
  if (T <= 520) return mixHex(cAmber, cRed, (T - 380) / 140);
  return cRed;
}

// Badge pill traslucido coerente col tema (evita halo nero grezzo sulle viste 3D)
function drawPillBadge(ctx, M, x, y, w, h, alpha = 1, radius = 999) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = M.dark ? 'rgba(18,20,26,0.88)' : 'rgba(255,253,248,0.93)';
  ctx.strokeStyle = M.dark ? 'rgba(255,255,255,0.14)' : 'rgba(35,33,28,0.15)';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x - w / 2, y - h / 2, w, h, radius);
  else ctx.rect(x - w / 2, y - h / 2, w, h);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

// Formatta energia in mini-TeX (J o kJ)
function texJ(J, dec = 0) {
  const a = Math.abs(J);
  if (a >= 1000) return `${tn(J / 1000, 2)}\\ \\mathrm{kJ}`;
  return `${tn(Math.abs(J) < 0.5 ? 0 : J, dec)}\\ \\mathrm{J}`;
}

// Formatta energia compatta in testo semplice
function txtJ(J) {
  const a = Math.abs(J);
  if (a >= 1000) return `${fmt(J / 1000, 2)} kJ`;
  return `${fmt(a < 0.5 ? 0 : J, 0)} J`;
}

// Altezza relativa della camera dal volume V rispetto al volume massimo del ciclo
function chamberH(V, cyc, maxH = CYL.hMax) {
  const vTop = Math.max(cyc.vMax * 1.12, 1e-3);
  return clamp(V / vTop, 0.14, 0.96) * maxH;
}

// Rettangolo sicuro per la card inferiore (rendimento/COP), evitando #inkDock («✎ Annota») e bordi
function safeBottomCardRect(P, desiredY, preferredCenterX, maxW, h = 68) {
  const pad = P.cam.padFn?.() ?? { top: 76, right: 24, bottom: 112, left: 24 };
  let leftBound = Math.max(14, pad.left - 6);
  const rightBound = Math.min(P.cam.w - 14, P.cam.w - pad.right + 6);
  let y0 = desiredY;

  const inkEl = document.getElementById('inkDock');
  if (inkEl && !document.body.classList.contains('deriving')) {
    const r = inkEl.getBoundingClientRect();
    if (r.width > 0 && r.height > 0 && y0 + h > r.top - 6 && y0 < r.bottom + 6) {
      if (rightBound - (r.right + 12) >= 290) {
        leftBound = Math.max(leftBound, r.right + 12);
      } else {
        y0 = Math.max(pad.top + 8, r.top - h - 10);
      }
    }
  }
  const availW = Math.max(260, rightBound - leftBound);
  const w = Math.min(clamp(maxW, 280, 560), availW);
  const cx = clamp(preferredCenterX, leftBound + w / 2, rightBound - w / 2);
  y0 = clamp(y0, pad.top + 8, Math.max(pad.top + 8, P.cam.h - pad.bottom - h - 6));
  return { x0: cx - w / 2, y0, w, h, cx };
}

// Riquadro di un pannello del DOM se è visibile e copre la parte alta della scena (cursori, pulsanti della lezione).
function topPanel(id, cam) {
  const el = typeof document !== 'undefined' ? document.getElementById(id) : null;
  if (!el || el.classList.contains('hidden')) return null;
  const cs = getComputedStyle(el), r = el.getBoundingClientRect();
  if (cs.visibility === 'hidden' || Number(cs.opacity) < 0.05 || r.width < 4 || r.height < 4 || r.top > cam.h * 0.5) return null;
  return r;
}

// Cilindro sotto il pannello dei cursori: se in alto non c'è posto scende e, quando non basta, rimpicciolisce.
function cylinderPainter(P, yMaxPx) {
  const top = CYL.yBot + CYL.hMax + 0.14 + 0.56, [sL] = P.S(CYL.cx - CYL.halfW - 0.3, 0), [cx, base] = P.S(CYL.cx, CYL.yBot);
  const dock = topPanel('keyParams', P.cam);
  if (!dock || dock.right < sL) return P;
  const lim = dock.bottom + 42, hPx = (top - CYL.yBot) * P.cam.scale;   // 0,56 m e 42 px: fase in corso, T e p
  if (base - hPx >= lim) return P;
  const b = Math.max(base, Math.min(yMaxPx - 0.28 * P.cam.scale - 28, lim + hPx)), scale = P.cam.scale * clamp((b - lim) / hPx, 0.45, 1);
  return { ...P, cam: { ...P.cam, scale }, S: (x, y) => [cx + (x - CYL.cx) * scale, b - (y - CYL.yBot) * scale] };
}

/* ================= Disegno 2D Manim ================= */

function isMobileSheet() {
  return typeof document !== 'undefined'
    && document.body.classList.contains('insp-open')
    && !document.body.classList.contains('lesson')
    && !document.body.classList.contains('guided');   // in lezione guidata il foglio è nascosto
}

const guided = () => typeof document !== 'undefined' && document.body.classList.contains('guided');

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

// Proxy leggero di Painter per mappare una sotto-regione mondo in un rettangolo schermo (solo mobile <= 680px).
function makeSubPainter(P, worldBox, screenRect) {
  const ww = worldBox.x1 - worldBox.x0;
  const wh = worldBox.y1 - worldBox.y0;
  const rw = screenRect.x1 - screenRect.x0;
  const rh = screenRect.y1 - screenRect.y0;
  const scale = Math.max(10, Math.min(rw / ww, rh / wh));
  const wcx = (worldBox.x0 + worldBox.x1) * 0.5;
  const wcy = (worldBox.y0 + worldBox.y1) * 0.5;
  const scx = (screenRect.x0 + screenRect.x1) * 0.5;
  const scy = (screenRect.y0 + screenRect.y1) * 0.5;
  const S = (wx, wy) => [scx + (wx - wcx) * scale, scy - (wy - wcy) * scale];
  return { ...P, S, cam: { ...P.cam, scale } };
}

// Base termica sotto il cilindro: sorgente calda (rossa), fredda (blu) o isolante (viola, Q=0).
function drawThermalBase2D(P, M, cyc, ev, st, still, compact = false) {
  const { ctx } = P;
  const xL = CYL.cx - CYL.halfW - 0.14, xR = CYL.cx + CYL.halfW + 0.14;
  const yT = CYL.yBot - 0.04, yB = CYL.yBot - 0.28;
  const [sxL, syT] = P.S(xL, yT);
  const [sxR, syB] = P.S(xR, yB);
  const w = sxR - sxL, h = syB - syT;
  const res = ev.branch.reservoir; // 'hot' | 'cold' | 'none'
  const hot = res === 'hot';
  const cold = res === 'cold';
  const adiab = res === 'none';

  ctx.save();
  if (adiab) {
    ctx.fillStyle = M.dark ? '#232030' : '#d8d2e2';
    ctx.strokeStyle = M.vec.tension;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(sxL, syT, w, h, 4); else ctx.rect(sxL, syT, w, h);
    ctx.fill(); ctx.stroke();
    ctx.save();
    ctx.clip();
    ctx.strokeStyle = M.dark ? 'rgba(202,163,232,0.34)' : 'rgba(125,85,176,0.34)';
    ctx.lineWidth = 1.3;
    for (let x = sxL - h; x < sxR + h; x += 9) {
      ctx.beginPath(); ctx.moveTo(x, syB); ctx.lineTo(x + h, syT); ctx.stroke();
    }
    ctx.restore();
    tex(P, (sxL + sxR) / 2, syB + (compact ? 12 : 15), compact ? 'Q = 0' : 'Q = 0\\ (\\text{isolato})', { size: compact ? 10.2 : 11.8, color: M.vec.tension, halo: M.bg });
    ctx.restore();
    return;
  }

  const baseCol = hot
    ? mixHex(M.dark ? '#2c2123' : '#e0d2cc', M.pos, 0.72)
    : mixHex(M.dark ? '#1d2735' : '#cddbe6', M.neg, 0.72);
  const strokeCol = hot ? M.pos : M.neg;

  ctx.fillStyle = baseCol;
  ctx.strokeStyle = strokeCol;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(sxL, syT, w, h, 4); else ctx.rect(sxL, syT, w, h);
  ctx.fill(); ctx.stroke();

  // Fiammelle (hot) o cristalli di freddo (cold) animati
  if (!still) {
    const nFl = 6;
    const ph = st?.t ?? 0;
    for (let i = 0; i < nFl; i++) {
      const fx = sxL + (w * (i + 0.5)) / nFl;
      if (hot) {
        const fh = (5 + 5) * (0.76 + 0.24 * Math.sin(ph * 7.5 + i * 1.4));
        ctx.fillStyle = mixHex(M.pos, '#F7D060', 0.45);
        ctx.globalAlpha = 0.78;
        ctx.beginPath();
        ctx.moveTo(fx - 4, syT + 1);
        ctx.quadraticCurveTo(fx, syT - fh, fx + 4, syT + 1);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.strokeStyle = M.neg;
        ctx.lineWidth = 1.4;
        ctx.globalAlpha = 0.72;
        const ch = 4 + 2.5 * Math.sin(ph * 4 + i * 1.2);
        ctx.beginPath();
        ctx.moveTo(fx - 3.5, syT - 2);
        ctx.lineTo(fx, syT - 2 - ch);
        ctx.lineTo(fx + 3.5, syT - 2);
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  }

  // Nel ciclo rettangolare la temperatura cambia lungo il ramo: non c'è una sola sorgente, resta il segno di Q.
  const sign = ev.branch.Q >= 0 ? 'Q > 0' : 'Q < 0';
  const label = cyc.scene === 'rect' ? sign : (hot ? 'T_H' : 'T_C') + (compact ? '' : `\\ (${sign})`);
  tex(P, (sxL + sxR) / 2, syB + (compact ? 12 : 15), label, { size: compact ? 10.2 : 11.6, color: strokeCol, halo: M.bg });
  ctx.restore();
}

// Cilindro 2D + molecole + frecce p + camicia isolante (adiabatiche) + indicatore fase attiva.
function drawCylinder2D(P, M, cyc, ev, p, st, still, compact = false) {
  const { ctx } = P;
  const xL = CYL.cx - CYL.halfW, xR = CYL.cx + CYL.halfW;
  const yBot = CYL.yBot;
  const yTopMax = yBot + CYL.hMax + 0.14;
  const hCh = chamberH(ev.V, cyc);
  const yP = yBot + hCh;

  const [sxL, syBot] = P.S(xL, yBot);
  const [sxR, syTopMax] = P.S(xR, yTopMax);
  const [, syP] = P.S(xL, yP);
  const [, syPTop] = P.S(xL, yP + CYL.pistonH);
  const [, syRodTop] = P.S(CYL.cx, yP + CYL.pistonH + CYL.rodH);
  const sxMid = (sxL + sxR) / 2;
  const cylW = sxR - sxL;

  const isAdiab = ev.branch.kind === 'adiabatic';
  const isIsoch = ev.branch.kind === 'isochoric';
  const isIsob = ev.branch.kind === 'isobaric';

  // 1) Base termica sotto il cilindro
  drawThermalBase2D(P, M, cyc, ev, st, still, compact);

  // 2) Riempimento gas con tinta termica coerente
  const tNorm = clamp((ev.T - 150) / 650, 0, 1);
  const gasTint = mixHex(M.neg, M.pos, tNorm);
  ctx.save();
  ctx.fillStyle = gasTint;
  ctx.globalAlpha = M.dark ? 0.08 + 0.08 * tNorm : 0.07 + 0.07 * tNorm;
  ctx.fillRect(sxL, syP, cylW, syBot - syP);
  ctx.restore();

  // 3) Tacche di volume interne (senza affollare la zona delle frecce p)
  const vStep = niceStep(cyc.vMax / 4);
  ctx.save();
  ctx.strokeStyle = M.muted;
  ctx.lineWidth = 1;
  ctx.globalAlpha = 0.50;
  for (let v = vStep; v <= cyc.vMax * 1.05; v += vStep) {
    const [, vy] = P.S(xL, yBot + chamberH(v, cyc));
    if (vy < syTopMax + 8 || vy > syBot - 6) continue;
    ctx.beginPath();
    ctx.moveTo(sxL, vy);
    ctx.lineTo(sxL + 5.5, vy);
    ctx.stroke();
  }
  ctx.restore();

  // 4) ~100 molecole piccole con colore per velocità termica
  const rMono = clamp(cylW * 0.017, 2.3, 3.0);
  const rAtom = clamp(rMono * 0.78, 1.8, 2.3);
  const halfBond = rAtom * 1.05;
  const parts = st?.particles ?? [];
  const xSpan = CYL.halfW * 2;
  ctx.save();
  for (const q of parts) {
    const px = CYL.cx + q.x * (xSpan * 0.49);
    const py = yBot + q.y * hCh;
    const [sx, sy] = P.S(px, py);
    const col = thermalColor(particleSpeed(q, ev.T), M, p.showSpeed);
    const depthAlpha = 0.56 + 0.44 * clamp((q.z + 1) * 0.5, 0, 1);
    ctx.globalAlpha = depthAlpha;
    if (p.gasType === 'di') {
      const dx = Math.cos(q.phi) * halfBond;
      const dy = Math.sin(q.phi) * halfBond;
      if (M.dark) {
        ctx.fillStyle = col;
        ctx.globalAlpha = depthAlpha * 0.14;
        ctx.beginPath(); ctx.arc(sx, sy, rMono * 1.75, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = depthAlpha;
      }
      ctx.strokeStyle = col;
      ctx.lineWidth = Math.max(1.1, rAtom * 0.52);
      ctx.beginPath(); ctx.moveTo(sx - dx, sy - dy); ctx.lineTo(sx + dx, sy + dy); ctx.stroke();
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.arc(sx - dx, sy - dy, rAtom, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(sx + dx, sy + dy, rAtom, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.fillStyle = col;
      ctx.globalAlpha = depthAlpha * (M.dark ? 0.22 : 0.10);
      ctx.beginPath(); ctx.arc(sx, sy, rMono * (M.dark ? 1.8 : 1.5), 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = depthAlpha;
      ctx.beginPath(); ctx.arc(sx, sy, rMono, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.restore();

  // 5) Pareti del cilindro (isolanti viola tratteggiate in adiabatica!)
  ctx.save();
  if (isAdiab) {
    const wallT = 8;
    ctx.fillStyle = M.dark ? '#252134' : '#ddd6e8';
    ctx.fillRect(sxL - wallT, syTopMax, wallT, syBot - syTopMax + 4);
    ctx.fillRect(sxR, syTopMax, wallT, syBot - syTopMax + 4);
    ctx.strokeStyle = M.dark ? 'rgba(202,163,232,0.52)' : 'rgba(125,85,176,0.48)';
    ctx.lineWidth = 1.2;
    for (let yy = syTopMax + 6; yy < syBot; yy += 9) {
      ctx.beginPath(); ctx.moveTo(sxL - wallT, yy); ctx.lineTo(sxL, yy - 5); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(sxR, yy); ctx.lineTo(sxR + wallT, yy - 5); ctx.stroke();
    }
    ctx.strokeStyle = M.vec.tension;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(sxL, syTopMax); ctx.lineTo(sxL, syBot);
    ctx.lineTo(sxR, syBot); ctx.lineTo(sxR, syTopMax);
    ctx.stroke();
    ctx.setLineDash([4, 4]);
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(sxL - wallT, syTopMax); ctx.lineTo(sxL - wallT, syBot + 4);
    ctx.moveTo(sxR + wallT, syTopMax); ctx.lineTo(sxR + wallT, syBot + 4);
    ctx.stroke();
    ctx.setLineDash([]);
  } else {
    ctx.strokeStyle = M.dark ? '#d4dae4' : '#2d2b26';
    ctx.lineWidth = 3.0;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(sxL, syTopMax); ctx.lineTo(sxL, syBot);
    ctx.lineTo(sxR, syBot); ctx.lineTo(sxR, syTopMax);
    ctx.stroke();
  }
  ctx.restore();

  // 6) Pistone + asta + tappo (fermi rossi in isocora, pesetti in isobara)
  ctx.save();
  ctx.strokeStyle = M.dark ? '#c7ced9' : '#3d3a33';
  ctx.lineWidth = 5.5;
  ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(sxMid, syPTop); ctx.lineTo(sxMid, syRodTop); ctx.stroke();

  ctx.fillStyle = M.dark ? '#3d4352' : '#cfc7b5';
  ctx.strokeStyle = isIsoch ? M.pos : (M.dark ? '#e2e8f0' : '#2d2b26');
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(sxL + 2, syPTop, cylW - 4, syP - syPTop, 3);
  else ctx.rect(sxL + 2, syPTop, cylW - 4, syP - syPTop);
  ctx.fill(); ctx.stroke();

  ctx.fillStyle = M.dark ? '#64748b' : '#78716c';
  ctx.fillRect(sxL + 2, syPTop + 3, 3.5, Math.max(3, syP - syPTop - 6));
  ctx.fillRect(sxR - 5.5, syPTop + 3, 3.5, Math.max(3, syP - syPTop - 6));

  // T-bar in cima all'asta
  const hW = 34;
  ctx.strokeStyle = isIsoch ? M.pos : (M.dark ? '#e2e8f0' : '#2d2b26');
  ctx.lineWidth = 3.2;
  ctx.beginPath(); ctx.moveTo(sxMid - hW / 2, syRodTop); ctx.lineTo(sxMid + hW / 2, syRodTop); ctx.stroke();

  if (isIsoch) {
    for (const [side, wx] of [[-1, sxL], [1, sxR]]) {
      ctx.fillStyle = M.pos;
      ctx.strokeStyle = M.dark ? '#111' : '#fff';
      ctx.lineWidth = 1.1;
      for (const py of [syPTop - 5, syP + 5]) {
        ctx.beginPath();
        ctx.moveTo(wx + side * 12, py - 4);
        ctx.lineTo(wx - side * 9, py);
        ctx.lineTo(wx + side * 12, py + 4);
        ctx.closePath();
        ctx.fill(); ctx.stroke();
      }
    }
  } else if (isIsob) {
    const ww = clamp(cylW * 0.19, 13, 21);
    const wh = clamp(ww * 0.60, 8, 12);
    ctx.fillStyle = mixHex(M.vec.acc, M.dark ? '#94a3b8' : '#78716c', 0.28);
    ctx.strokeStyle = M.dark ? '#f6d57a' : '#854d0e';
    ctx.lineWidth = 1.2;
    for (const side of [-1, 1]) {
      const cxW = sxMid + side * (ww * 0.72 + 4);
      ctx.beginPath();
      ctx.moveTo(cxW - ww / 2, syPTop - 0.5);
      ctx.lineTo(cxW - ww * 0.38, syPTop - wh);
      ctx.lineTo(cxW + ww * 0.38, syPTop - wh);
      ctx.lineTo(cxW + ww / 2, syPTop - 0.5);
      ctx.closePath();
      ctx.fill(); ctx.stroke();
    }
  }
  ctx.restore();

  // 7) Frecce di pressione p sotto il pistone (evitando la tacca interna sinistra)
  const chHpx = Math.max(0, syBot - syP);
  const pLen = clamp(12 + (ev.p / Math.max(250, cyc.pMax)) * 20, 10, Math.max(10, Math.min(30, chHpx - 16)));
  const fColor = M.vec.weight;
  const arrowL = sxL + clamp(cylW * 0.24, 18, 32);
  const arrowR = sxR - clamp(cylW * 0.18, 14, 24);
  const arrowXs = (arrowR - arrowL >= 36) ? [arrowL, (arrowL + arrowR) * 0.5, arrowR] : [sxMid - 10, sxMid + 16];
  const yHead = syP + 4;
  const yTail = Math.min(syBot - 3, yHead + pLen);
  if (yTail - yHead >= 8) {
    for (const ax of arrowXs) {
      arrowS(ctx, ax, yTail, ax, yHead, fColor, {
        width: 2.0,
        tip: clamp((yTail - yHead) * 0.44, 5.5, 8.5),
        halo: M.bg,
        glow: !still,
      });
    }
  }
  if (yTail + 16 <= syBot) {
    const pxLbl = (arrowXs[0] + arrowXs[arrowXs.length - 1]) * 0.5;
    const pyLbl = yTail + 9;
    drawPillBadge(ctx, M, pxLbl, pyLbl, 20, 17, 0.88, 6);
    tex(P, pxLbl, pyLbl, 'p', { size: 12.2, color: fColor });
  }

  // 8) Mini-indicatore della fase attiva sopra il cilindro (es. A → B · isoterma)
  const br = ev.branch;
  const bCol = kindColor(br.kind, M);
  const [, syBadgeBase] = P.S(CYL.cx, yTopMax + 0.56);
  const badgeW = compact ? clamp(cylW * 1.45, 112, 146) : clamp(cylW * 1.38, 148, 206);
  const badgeX = compact ? clamp(sxMid, badgeW * 0.5 + 8, P.cam.w - badgeW * 0.5 - 8) : sxMid;
  const badgeY = Math.min(syBadgeBase, syTopMax - (compact ? 22 : 28));
  drawPillBadge(ctx, M, badgeX, badgeY, badgeW, compact ? 22 : 26, 0.96);
  const tag = `${br.from.name} \\to ${br.to.name}\\ \\cdot\\ \\text{${KIND_LABEL[br.kind]}}`;
  tex(P, badgeX, badgeY, tag, { size: compact ? 9.8 : 11.8, color: bCol });

  // Lettura compatta T, p, V sotto la fascia fase (non sovrapposta all'asta)
  if (!compact) {
    const yStats = badgeY - 22;
    tex(P, sxMid, yStats, `T=${tn(ev.T, 0)}\\ \\mathrm{K}\\ \\ \\ p=${tn(ev.p, ev.p >= 100 ? 0 : 1)}\\ \\mathrm{kPa}`, {
      size: 11.0,
      color: M.muted,
      halo: M.bg,
    });
  } else {
    tex(P, badgeX, badgeY - 17, `${tn(ev.T, 0)}\\ \\mathrm{K}\\ \\cdot\\ ${tn(ev.p, ev.p >= 100 ? 0 : 1)}\\ \\mathrm{kPa}`, {
      size: 9.6,
      color: M.muted,
      halo: M.bg,
    });
  }
}

// Disegna una freccia di direzione nitida lungo la polilinea del ramo.
function drawDirArrow(ctx, M, pts, sx, sy, color, size = 8.5) {
  if (pts.length < 6) return;
  const mid = Math.floor(pts.length * 0.52);
  const p0 = pts[Math.max(0, mid - 3)];
  const p1 = pts[Math.min(pts.length - 1, mid + 3)];
  const ax0 = sx(p0.V), ay0 = sy(p0.p);
  const ax1 = sx(p1.V), ay1 = sy(p1.p);
  const segLen = Math.hypot(ax1 - ax0, ay1 - ay0);
  if (segLen < 1.5) return;
  const ux = (ax1 - ax0) / segLen, uy = (ay1 - ay0) / segLen;
  const nx = -uy, ny = ux;
  const xm = (ax0 + ax1) * 0.5;
  const ym = (ay0 + ay1) * 0.5;
  const tip = size, wing = size * 0.58;
  ctx.fillStyle = color;
  ctx.strokeStyle = M.bg;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(xm + ux * tip * 0.62, ym + uy * tip * 0.62);
  ctx.lineTo(xm - ux * tip * 0.58 + nx * wing, ym - uy * tip * 0.58 + ny * wing);
  ctx.lineTo(xm - ux * tip * 0.22, ym - uy * tip * 0.22);
  ctx.lineTo(xm - ux * tip * 0.58 - nx * wing, ym - uy * tip * 0.58 - ny * wing);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
}

// Diagramma di Clapeyron (p-V) con rami colorati, frecce di verso, area W e punto di stato live.
function drawPVChart(P, M, cyc, ev, p, rect, { card = false, compact = false } = {}) {
  const { ctx } = P;
  const { lx, rx, ty, by } = rect;
  const W = rx - lx, H = by - ty;
  if (W < 95 || H < 80) return;

  const { vMin, vMax, pMin, pMax } = cycleBounds(cyc);
  const sx = v => lx + ((v - vMin) / (vMax - vMin)) * W;
  const sy = pr => by - ((pr - pMin) / (pMax - pMin)) * H;

  ctx.save();
  if (card) {
    ctx.fillStyle = M.dark ? 'rgba(13,15,20,0.91)' : 'rgba(250,247,240,0.95)';
    ctx.strokeStyle = M.dark ? 'rgba(255,255,255,0.13)' : 'rgba(35,33,28,0.14)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(lx - 44, ty - 28, W + 60, H + 68, 12);
    else ctx.rect(lx - 44, ty - 28, W + 60, H + 68);
    ctx.fill(); ctx.stroke();
  }

  // Griglia discreta
  const vStep = niceStep((vMax - vMin) / 4);
  const pStep = niceStep((pMax - pMin) / 4);
  ctx.strokeStyle = M.plane;
  ctx.globalAlpha = M.dark ? 0.26 : 0.18;
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  for (let v = vStep; v <= vMax; v += vStep) {
    const x = sx(v); ctx.moveTo(x, ty); ctx.lineTo(x, by);
  }
  for (let pr = pStep; pr <= pMax; pr += pStep) {
    const y = sy(pr); ctx.moveTo(lx, y); ctx.lineTo(rx, y);
  }
  ctx.stroke();
  ctx.globalAlpha = 1;

  // Clip interno
  ctx.save();
  ctx.beginPath(); ctx.rect(lx, ty, W, H); ctx.clip();

  // 1) Isoterme tratteggiate di riferimento T_H (rossa) e T_C (blu)
  if (p.showCarnot) {
    const isoSpecs = [
      [cyc.TH, M.pos, cyc.scene === 'rect' ? 'T_{\\max}' : 'T_H'],
      [cyc.TC, M.neg, cyc.scene === 'rect' ? 'T_{\\min}' : 'T_C'],
    ];
    const isoLabels = [];
    ctx.setLineDash([4, 4]);
    ctx.lineWidth = 1.15;
    for (const [Tr, col, lbl] of isoSpecs) {
      ctx.strokeStyle = col;
      ctx.globalAlpha = M.dark ? 0.44 : 0.36;
      ctx.beginPath();
      let started = false;
      for (let i = 0; i <= 70; i++) {
        const v = Math.max(cyc.vMin * 0.35, vMax * 0.02) + ((vMax * 1.02 - Math.max(cyc.vMin * 0.35, vMax * 0.02)) * i) / 70;
        const pr = (cyc.gas.n * R_GAS * Tr) / v;
        const x = sx(v), y = sy(pr);
        if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y);
      }
      ctx.stroke();
      // Raccoglie posizione etichetta sul margine destro (con anti-collisione verticale)
      const vLab = vMax * 0.985;
      const pLab = (cyc.gas.n * R_GAS * Tr) / vLab;
      const yLab = sy(pLab) - 3;
      if (yLab > ty + 14 && yLab < by - 8 && !compact) {
        isoLabels.push({ x: sx(vLab), y: yLab, col, lbl });
      }
    }
    ctx.setLineDash([]);
    if (isoLabels.length === 2) {
      const gap = isoLabels[1].y - isoLabels[0].y;
      if (gap < 14) {
        const midY = (isoLabels[0].y + isoLabels[1].y) * 0.5;
        isoLabels[0].y = clamp(midY - 8, ty + 14, by - 26);
        isoLabels[1].y = clamp(isoLabels[0].y + 14, ty + 28, by - 12);
      }
      // Evita sovrapposizione con i vertici vicini al bordo destro (es. B nel frigo, C in Carnot)
      for (const v of cyc.verts) {
        const vx = sx(v.V), vy = sy(v.p);
        if (vx > rx - 68 && Math.abs(vy - isoLabels[1].y) < 18) {
          isoLabels[1].y = clamp(vy - 18, ty + 28, by - 12);
          if (isoLabels[1].y - isoLabels[0].y < 14) {
            isoLabels[0].y = clamp(isoLabels[1].y - 14, ty + 14, by - 26);
          }
        }
      }
    }
    if (isoLabels.length > 0) {
      for (const it of isoLabels) tex(P, it.x, it.y - 6, it.lbl, { size: 11, color: it.col, align: 'right', halo: M.bg, alpha: 0.9 });
    }
    ctx.globalAlpha = 1;
  }

  // 2) Area interna del ciclo ombreggiata (W > 0 verde per motore, W < 0 arancio/blu per frigo)
  const wCol = cyc.clockwise ? M.vec.normal : M.vec.friction;
  ctx.fillStyle = wCol;
  ctx.globalAlpha = M.dark ? 0.22 : 0.17;
  ctx.beginPath();
  cyc.curves.forEach((pts, bi) => {
    pts.forEach((pt, i) => {
      const px = sx(pt.V), py = sy(pt.p);
      if (bi === 0 && i === 0) ctx.moveTo(px, py);
      else if (i > 0) ctx.lineTo(px, py);
    });
  });
  ctx.closePath();
  ctx.fill();
  ctx.globalAlpha = 1;

  // Valore lavoro W: centrato nel rettangolo, oppure callout pulito per Carnot/Frigo (zero collisioni coi rami)
  const wBox = sx(cyc.vMax) - sx(cyc.vMin);
  if (wBox > 70 && !compact) {
    const lbl = cyc.clockwise ? 'W' : '|W|';   // il valore è nello schema dei flussi e nelle formule
    if (cyc.scene === 'rect') {
      const cxA = (sx(cyc.vMin) + sx(cyc.vMax)) * 0.5;
      const cyA = (sy(cyc.pMin) + sy(cyc.pMax)) * 0.5;
      tex(P, cxA, cyA, lbl, { size: 11.8, color: wCol, halo: M.bg });
    } else {
      // Punto interno nel ventre del ciclo (tra i vertici intermedi B/D o A/C)
      const [v1, v2] = cyc.scene === 'carnot' ? [cyc.verts[1], cyc.verts[3]] : [cyc.verts[0], cyc.verts[2]];
      const anchorX = (sx(v1.V) + sx(v2.V)) * 0.5;
      const anchorY = (sy(v1.p) + sy(v2.p)) * 0.5;
      // Posiziona il badge nello spazio libero in alto a destra con micro-linea guida
      const bxLbl = clamp(Math.max(anchorX + 68, lx + W * 0.58), lx + 64, rx - 48);
      const byLbl = clamp(Math.min(anchorY - 58, ty + H * 0.36), ty + 28, by - 46);
      ctx.save();
      ctx.strokeStyle = wCol;
      ctx.globalAlpha = 0.52;
      ctx.lineWidth = 1.15;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(bxLbl - 14, byLbl + 9);
      ctx.lineTo(anchorX, anchorY);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = wCol;
      ctx.globalAlpha = 0.85;
      ctx.beginPath(); ctx.arc(anchorX, anchorY, 2.5, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
      drawPillBadge(ctx, M, bxLbl, byLbl, 38, 22, 0.92, 999);
      tex(P, bxLbl, byLbl, lbl, { size: 10.9, color: wCol });
    }
  }

  // 3) I 4 rami colorati + freccia direzionale al centro di ciascun ramo
  cyc.curves.forEach((pts, bi) => {
    const br = cyc.branches[bi];
    const col = kindColor(br.kind, M);
    const active = bi === ev.idx;
    ctx.strokeStyle = col;
    ctx.lineWidth = active ? 3.5 : 2.3;
    ctx.globalAlpha = active ? 1.0 : 0.80;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    pts.forEach((pt, i) => (i ? ctx.lineTo(sx(pt.V), sy(pt.p)) : ctx.moveTo(sx(pt.V), sy(pt.p))));
    ctx.stroke();
    ctx.globalAlpha = 1;
    drawDirArrow(ctx, M, pts, sx, sy, col, active ? 9.5 : 7.5);
  });

  // Tratteggio discreto delle proiezioni del punto corrente
  ctx.setLineDash([3, 4]);
  ctx.lineWidth = 1.0;
  ctx.strokeStyle = M.muted;
  ctx.globalAlpha = 0.55;
  ctx.beginPath();
  ctx.moveTo(sx(ev.V), sy(ev.p)); ctx.lineTo(sx(ev.V), by);
  ctx.moveTo(sx(ev.V), sy(ev.p)); ctx.lineTo(lx, sy(ev.p));
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.globalAlpha = 1;

  ctx.restore(); // fine clip interno

  // Assi cartesiani p-V
  ctx.strokeStyle = M.axis;
  ctx.lineWidth = 1.7;
  ctx.beginPath();
  ctx.moveTo(lx, ty - 6); ctx.lineTo(lx, by); ctx.lineTo(rx + 6, by);
  ctx.stroke();
  ctx.fillStyle = M.axis;
  ctx.beginPath(); ctx.moveTo(lx, ty - 11); ctx.lineTo(lx - 3.8, ty - 2); ctx.lineTo(lx + 3.8, ty - 2); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(rx + 11, by); ctx.lineTo(rx + 2, by - 3.8); ctx.lineTo(rx + 2, by + 3.8); ctx.closePath(); ctx.fill();

  // Tacche e numeri
  ctx.lineWidth = 1.0;
  ctx.fillStyle = M.muted;
  ctx.font = '10px -apple-system, system-ui, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'top';
  for (let v = 0; v <= vMax + 1e-6; v += vStep) {
    const x = sx(v);
    if (x > rx + 2) continue;
    ctx.beginPath(); ctx.moveTo(x, by); ctx.lineTo(x, by + 4); ctx.stroke();
    if (v > 0) ctx.fillText(`${fmt(v, vStep < 1 ? 1 : 0)}`, x, by + 5);
  }
  ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
  for (let pr = 0; pr <= pMax + 1e-6; pr += pStep) {
    const y = sy(pr);
    if (y < ty - 2) continue;
    ctx.beginPath(); ctx.moveTo(lx - 4, y); ctx.lineTo(lx, y); ctx.stroke();
    if (pr > 0) ctx.fillText(`${fmt(pr, 0)}`, lx - 6, y);
  }

  // Titoli assi e senso di percorrenza
  tex(P, rx + 4, by + (compact ? 21 : 26), 'V\\ (\\mathrm{L})', { size: compact ? 10.6 : 12.2, color: M.text, align: 'right', halo: M.bg });
  tex(P, lx + (compact ? 5 : 7), ty - (compact ? 11 : 13), 'p\\ (\\mathrm{kPa})', { size: compact ? 10.6 : 12.2, color: M.text, align: 'left', halo: M.bg });
  const dirLbl = compact
    ? (cyc.clockwise ? '\\text{↻ orario}' : '\\text{↺ frigo}')
    : (cyc.clockwise ? '\\text{↻ orario (motore)}' : '\\text{↺ antiorario (frigo)}');
  tex(P, rx - (compact ? 0 : 14), ty - (compact ? 11 : 13), dirLbl, { size: compact ? 10.0 : 11.4, color: wCol, align: 'right', halo: M.bg });

  // Vertici A, B, C, D posizionati verso l'esterno rispetto al centroide
  const cX = cyc.verts.reduce((a, v) => a + sx(v.V), 0) / 4;
  const cY = cyc.verts.reduce((a, v) => a + sy(v.p), 0) / 4;
  for (const v of cyc.verts) {
    const px = sx(v.V), py = sy(v.p);
    ctx.fillStyle = M.bg;
    ctx.strokeStyle = M.text;
    ctx.lineWidth = 2.0;
    ctx.beginPath(); ctx.arc(px, py, 4.2, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

    const dx = px - cX, dy = py - cY;
    const len = Math.hypot(dx, dy) || 1;
    const ox = clamp(px + (dx / len) * 14, lx + 8, rx - 8);
    const oy = clamp(py + (dy / len) * 13, ty + 8, by - 8);
    tex(P, ox, oy, v.name, { size: 11.8, color: M.text, halo: M.bg });
  }

  // Punto di stato luminoso live
  const curCol = kindColor(ev.branch.kind, M);
  const cxP = sx(ev.V), cyP = sy(ev.p);
  if (M.dark) {
    ctx.fillStyle = curCol;
    ctx.globalAlpha = 0.28;
    ctx.beginPath(); ctx.arc(cxP, cyP, 11.5, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
  }
  ctx.fillStyle = curCol;
  ctx.strokeStyle = M.bg;
  ctx.lineWidth = 2.0;
  ctx.beginPath(); ctx.arc(cxP, cyP, 5.6, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

  ctx.restore();
}

// Schema a flussi termici semplificato (Sankey Manim): T_H ↔ Macchina ↔ T_C e freccia laterale W.
function drawSankeyFlows2D(P, M, cyc, ev, compactRect = null, minTop = 0) {
  const { ctx } = P;
  const cx = compactRect ? compactRect.cx : P.S(FLOW_BOX.cx, FLOW_BOX.yTop)[0];
  const syTop = compactRect ? compactRect.y0 : Math.max(minTop, P.S(FLOW_BOX.cx, FLOW_BOX.yTop)[1]);
  const syBot = compactRect ? compactRect.y1 : P.S(FLOW_BOX.cx, FLOW_BOX.yBot)[1];
  const H = syBot - syTop;
  if (H < (compactRect ? 95 : 120)) return;

  const isEngine = cyc.clockwise;
  const absQH = Math.abs(cyc.QH);
  const absQC = Math.abs(cyc.QC);
  const absW = Math.abs(cyc.Wnet);
  const qRef = Math.max(1e-3, absQH);

  const wQH = compactRect ? clamp(4 + 10 * (absQH / qRef), 4, 14) : clamp(5 + 15 * (absQH / qRef), 5, 20);
  const wQC = compactRect ? clamp(3 + 10 * (absQC / qRef), 3, 14) : clamp(4 + 15 * (absQC / qRef), 4, 20);
  const wW = compactRect ? clamp(3 + 10 * (absW / qRef), 3, 14) : clamp(4 + 15 * (absW / qRef), 4, 20);

  const boxW = compactRect ? clamp(H * 0.50, 74, 96) : clamp(H * 0.48, 86, 128);
  const boxH = compactRect ? 24 : 30;
  const syMid = (syTop + syBot) * 0.5;
  const rMac = compactRect ? clamp(H * 0.16, 22, 26) : clamp(H * 0.145, 24, 34);

  const hotY = syTop + boxH * 0.5;
  const coldY = syBot - boxH * 0.5;

  const drawFlowArrow = (x0, y0, x1, y1, width, color, active) => {
    const dx = x1 - x0, dy = y1 - y0;
    const len = Math.hypot(dx, dy);
    if (len < 12) return;
    const ux = dx / len, uy = dy / len;
    const nx = -uy, ny = ux;
    const headL = Math.max(10, Math.min(16, width * 0.95));
    const headW = Math.max(width * 0.88, 10);
    const sxEnd = x1 - ux * headL, syEnd = y1 - uy * headL;

    ctx.save();
    ctx.globalAlpha = active ? 0.95 : 0.72;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x0 + nx * (width * 0.5), y0 + ny * (width * 0.5));
    ctx.lineTo(sxEnd + nx * (width * 0.5), syEnd + ny * (width * 0.5));
    ctx.lineTo(sxEnd + nx * headW, syEnd + ny * headW);
    ctx.lineTo(x1, y1);
    ctx.lineTo(sxEnd - nx * headW, syEnd - ny * headW);
    ctx.lineTo(sxEnd - nx * (width * 0.5), syEnd - ny * (width * 0.5));
    ctx.lineTo(x0 - nx * (width * 0.5), y0 - ny * (width * 0.5));
    ctx.closePath();
    ctx.fill();
    if (active) {
      ctx.strokeStyle = M.bg;
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }
    ctx.restore();
  };

  // Sorgente calda T_H (in alto)
  ctx.save();
  ctx.fillStyle = M.dark ? '#382023' : '#f4dfd9';
  ctx.strokeStyle = M.pos;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(cx - boxW / 2, syTop, boxW, boxH, 7); else ctx.rect(cx - boxW / 2, syTop, boxW, boxH);
  ctx.fill(); ctx.stroke();
  tex(P, cx, hotY, `${cyc.scene === 'rect' ? 'T_{\\max}' : 'T_H'} = ${tn(cyc.TH, 0)}\\ \\mathrm{K}`, { size: 11.4, color: M.pos });

  // Sorgente fredda T_C (in basso)
  ctx.fillStyle = M.dark ? '#1c2b3d' : '#dce8f2';
  ctx.strokeStyle = M.neg;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(cx - boxW / 2, syBot - boxH, boxW, boxH, 7); else ctx.rect(cx - boxW / 2, syBot - boxH, boxW, boxH);
  ctx.fill(); ctx.stroke();
  tex(P, cx, coldY, `${cyc.scene === 'rect' ? 'T_{\\min}' : 'T_C'} = ${tn(cyc.TC, 0)}\\ \\mathrm{K}`, { size: 11.4, color: M.neg });

  // Frecce Q_H e Q_C (spessore proporzionale all'energia!)
  const hotActive = ev.branch.reservoir === 'hot';
  const coldActive = ev.branch.reservoir === 'cold';
  if (isEngine) {
    drawFlowArrow(cx, syTop + boxH + 3, cx, syMid - rMac - 3, wQH, M.pos, hotActive);
    drawFlowArrow(cx, syMid + rMac + 3, cx, syBot - boxH - 3, wQC, M.neg, coldActive);
  } else {
    // Frigorifero / pompa: assorbe Q_C da T_C (verso l'alto) e cede Q_H a T_H (verso l'alto)
    drawFlowArrow(cx, syMid - rMac - 3, cx, syTop + boxH + 3, wQH, M.pos, hotActive);
    drawFlowArrow(cx, syBot - boxH - 3, cx, syMid + rMac + 3, wQC, M.neg, coldActive);
  }

  // Etichette Q_H e Q_C accanto alle frecce
  const yQH = (syTop + boxH + syMid - rMac) * 0.5;
  const yQC = (syMid + rMac + syBot - boxH) * 0.5;
  const qSize = compactRect ? 9.4 : 10.6;
  const qOffH = Math.max(wQH, compactRect ? 9 : 14) + (compactRect ? 5 : 6);
  const qOffC = Math.max(wQC, compactRect ? 9 : 14) + (compactRect ? 5 : 6);
  tex(P, cx + qOffH, yQH, compactRect ? `Q_H=${texJ(absQH, 0)}` : `|Q_H| = ${texJ(absQH, 0)}`, { size: qSize, color: M.pos, align: 'left', halo: M.bg });
  tex(P, cx + qOffC, yQC, compactRect ? `Q_C=${texJ(absQC, 0)}` : `|Q_C| = ${texJ(absQC, 0)}`, { size: qSize, color: M.neg, align: 'left', halo: M.bg });

  // Freccia laterale lavoro W (destra = prodotto dal motore, sinistra = fornito al frigo)
  const wCol = isEngine ? M.vec.normal : M.vec.friction;
  const wLen = compactRect ? clamp(boxW * 0.34, 24, 32) : clamp(boxW * 0.50, 38, 54);
  if (isEngine) {
    drawFlowArrow(cx + rMac + 3, syMid, cx + rMac + 3 + wLen, syMid, wW, wCol, true);
    tex(P, cx + rMac + (compactRect ? 4 : 9), syMid - Math.max(compactRect ? 12 : 15, wW * 0.9), compactRect ? `W=${texJ(absW, 0)}` : `W = ${texJ(absW, 0)}`, { size: qSize, color: wCol, align: 'left', halo: M.bg });
  } else {
    drawFlowArrow(cx + rMac + 3 + wLen, syMid, cx + rMac + 3, syMid, wW, wCol, true);
    tex(P, cx + rMac + (compactRect ? 4 : 9), syMid - Math.max(compactRect ? 12 : 15, wW * 0.9), compactRect ? `|W|=${texJ(absW, 0)}` : `|W| = ${texJ(absW, 0)}`, { size: qSize, color: wCol, align: 'left', halo: M.bg });
  }

  // Cerchio centrale Macchina / Frigorifero
  ctx.fillStyle = M.dark ? 'rgba(20,23,30,0.96)' : 'rgba(255,253,248,0.98)';
  ctx.strokeStyle = isEngine ? M.vec.normal : M.vec.friction;
  ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.arc(cx, syMid, rMac, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = M.text;
  ctx.font = compactRect ? '600 8.6px -apple-system, system-ui, sans-serif' : '600 10.5px -apple-system, system-ui, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const macLbl = isEngine ? (compactRect && rMac < 26 ? 'Motore' : 'Macchina') : 'Frigo';
  ctx.fillText(macLbl, cx, syMid - (compactRect ? 4 : 5));
  ctx.fillStyle = M.muted;
  ctx.font = compactRect ? '500 8.5px -apple-system, system-ui, sans-serif' : '500 9.5px -apple-system, system-ui, sans-serif';
  ctx.fillText(cyc.scene === 'rect' ? '2+2' : 'Carnot', cx, syMid + (compactRect ? 7 : 8));
  ctx.restore();
}

// Ciclo rettangolare: rendimento accanto al limite di Carnot. Negli altri cicli η e COP sono già nelle formule chiave.
function drawEfficiencyCard(P, M, cyc, rect, bare = false) {   // bare: sul modello in 3D niente riquadro
  const { ctx } = P;
  const { x0, y0, w, h } = rect;
  ctx.save();
  ctx.fillStyle = M.dark ? 'rgba(18,20,26,0.91)' : 'rgba(255,253,248,0.95)';
  ctx.strokeStyle = M.dark ? 'rgba(255,255,255,0.13)' : 'rgba(35,33,28,0.14)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x0, y0, w, h, 12); else ctx.rect(x0, y0, w, h);
  if (!bare) { ctx.fill(); ctx.stroke(); }

  // Motore: confronto barra η vs limite teorico η_Carnot
  const pct = cyc.eta * 100;
  const pctC = cyc.etaCarnot * 100;
  ctx.fillStyle = M.muted;
  ctx.font = '600 10px -apple-system, system-ui, sans-serif';
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillText('CONFRONTO CON CARNOT', x0 + 14, y0 + 15);

  // Doppia barra comparativa su scala 0..100%
  const bL = x0 + 14, bR = x0 + w - 14, bW = bR - bL;
  const drawBar = (yy, frac, col, lbl, valTxt) => {
    const labelW = 72;
    const trL = bL + labelW, trW = Math.max(60, bW - labelW - 46);
    tex(P, bL, yy, lbl, { size: 11.0, color: M.muted, align: 'left' });
    ctx.fillStyle = M.dark ? 'rgba(255,255,255,0.07)' : 'rgba(35,33,28,0.07)';
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(trL, yy - 5, trW, 10, 4); else ctx.rect(trL, yy - 5, trW, 10);
    ctx.fill();
    const fillW = clamp(frac, 0, 1) * trW;
    if (fillW > 1) {
      ctx.fillStyle = col;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(trL, yy - 5, fillW, 10, 4); else ctx.rect(trL, yy - 5, fillW, 10);
      ctx.fill();
    }
    ctx.fillStyle = col;
    ctx.font = '600 10.5px -apple-system, system-ui, sans-serif';
    ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    ctx.fillText(valTxt, bR, yy);
  };

  drawBar(y0 + 35, cyc.eta, M.vec.normal, '\\eta', `${fmt(pct, 1)}%`);
  drawBar(y0 + 54, cyc.etaCarnot, M.pos, '\\eta_{\\text{Carnot}}', `${fmt(pctC, 1)}%`);
  ctx.restore();
}

/* ================= Modello pieno in 3D ================= */

// Il cilindro sta fermo sulla staffa, col fondo che conduce. Le sorgenti sono due blocchi che scorrono a turno sotto il fondo e salgono a toccarlo:
// il calore passa solo a contatto. Nelle adiabatiche nessun blocco tocca, il fondo si chiude con un disco isolante e una manica sale attorno al vetro.
const CX = -2.6, YB = -1.25, HC = 2.70, BASE = 0.12;                    // asse, fondo della camera, altezza a V massimo, spessore del fondo
const BLK = { w: 2.0, h: 0.68, d: 1.9 }, PARK = 2.42, DROP = 0.20;      // blocco, distanza a riposo, quanto scende prima di scorrere
const FLOOR = YB - BASE - BLK.h - DROP, ROD = 0.74;
const TUBE = { x: -1.84, y0: YB + 0.22, y1: YB + 1.92 };                // termometro
const SWAP = 0.18;                                                      // ciclo rettangolare: mezza durata del cambio di blocco (in rami)
const height3 = (V, cyc) => Math.max(0.10, V / cyc.vMax) * HC;          // proporzionale a V: il fondo scala è il volume massimo del ciclo
const ease = (x, a, b) => { const u = clamp((x - a) / (b - a), 0, 1); return u * u * u * (u * (6 * u - 15) + 10); };

// Dove stanno i blocchi alla fase φ: off = 0 sotto il cilindro, 1 a riposo; low = 0 a contatto, 1 abbassato; wrap = quanto è salita la manica.
// Carnot: i blocchi si muovono solo durante le adiabatiche, quindi nelle isoterme il contatto c'è dall'inizio alla fine.
// Rettangolo: tra riscaldamento e raffreddamento non c'è un'adiabatica; il cambio, rapido, sta a cavallo dei vertici A e C.
function contacts(cyc, ev, t) {
  const c = { hot: { off: 1, low: 1 }, cold: { off: 1, low: 1 }, wrap: 0 }, res = ev.branch.reservoir;
  if (cyc.scene !== 'rect') {
    if (res !== 'none') { c[res] = { off: 0, low: 0 }; return c; }
    const u = ev.u, before = cyc.branches[(ev.idx + 3) % 4].reservoir, after = cyc.branches[(ev.idx + 1) % 4].reservoir;
    c[before] = { off: ease(u, 0.09, 0.47), low: ease(u, 0, 0.12) };
    c[after] = { off: 1 - ease(u, 0.53, 0.91), low: 1 - ease(u, 0.88, 1) };
    c.wrap = ease(u, 0.05, 0.28) * (1 - ease(u, 0.72, 0.95));
    return c;
  }
  const near = ev.phase > 3 ? ev.phase - 4 : ev.phase < 1 ? ev.phase : ev.phase - 2, x = near / SWAP;   // distanza dal vertice del cambio
  const [out, inn] = ev.phase >= 1 && ev.phase <= 3 ? ['hot', 'cold'] : ['cold', 'hot'], first = ev.phase < 1 && t < 1;   // alla partenza il blocco caldo è già a posto
  const k = first ? 1 : ease(x, -0.7, 0.7);
  c[out] = { off: k, low: first ? 1 : ease(x, -1, -0.6) }; c[inn] = { off: 1 - k, low: first ? 0 : 1 - ease(x, 0.6, 1) };
  return c;
}

function drawModel3D(P, V, S, st, p, cyc, ev, M) {
  const dark = M.dark, narrow = P.cam.w <= 680, h = height3(ev.V, cyc), yP = YB + h, rect = isRect(p), di = p.gasType === 'di', still = S.still || reducedMotion();
  // L'asse del cilindro resta fermo sullo schermo anche girando la camera: si sposta lungo la destra di chi guarda.
  const [fx] = V.focusPt(), dock = narrow ? null : topPanel('keyParams', P.cam), under = (y, x) => (dock && dock.bottom + 22 > P.S(0, y)[1] ? dock.right + 16 - P.S(CX + x, 0)[0] : 0);
  const [push] = S.smooth('cycPush', [Math.max(0, under(TUBE.y1 + 0.4, TUBE.x - 0.4), under(YB + HC + PIST, -RCYL - 0.12), narrow ? 0 : 84 - P.S(CX + TUBE.x, 0)[0])], 0.15);   // libera dai cursori e, col pannello aperto, dal bordo
  const off = CX + push / P.cam.scale - fx, C = [fx + off * V.r[0], 0, off * V.r[2]], at = (x, y, z = 0) => [C[0] + x, y, C[2] + z];
  const R3 = V.r, F3 = [-V.sy, 0, V.cy];   // destra e verso chi guarda, in orizzontale
  const seen = (r, a, y) => [C[0] + r * (F3[0] * Math.cos(a) + R3[0] * Math.sin(a)), y, C[2] + r * (F3[2] * Math.cos(a) + R3[2] * Math.sin(a))];
  const lab = (q, dx, dy, s, o) => { const [a, b] = V.S(P, ...q); tex(P, a + dx, b + dy, s, { halo: M.bg, ...o }); };
  const steel = dark ? '#8b93a6' : '#a89f8d', foam = dark ? '#6b6382' : '#c2b8d2', jack = dark ? '#3a3f4b' : '#8f8674', yR = yP + PIST, load = clamp(ev.p / cyc.pMax, 0, 1);

  const k = contacts(cyc, ev, st.t), src = {};
  for (const [name, side, color] of [['hot', -1, mixHex(M.pos, dark ? '#2c2123' : '#e0d2cc', 0.12)], ['cold', 1, mixHex(M.neg, dark ? '#1d2735' : '#cddbe6', 0.12)]]) {
    const x = side * PARK * k[name].off, y = YB - BASE - DROP * k[name].low;   // y = faccia di sopra
    src[name] = { x, y, box: { c: at(x, y - BLK.h / 2), s: [BLK.w, BLK.h, BLK.d], color, mat: 'metal' } };
  }
  // Il martinetto e il disco isolante escono dal blocco e dal fondo in cui stanno nascosti: le forme sono sempre le stesse e lo shader non si ricompila.
  const boxes = ['hot', 'cold'].flatMap(n => [src[n].box, { c: at(src[n].x, FLOOR + 0.2), s: [BLK.w - 0.5, 0.4, BLK.d - 0.5], color: jack, cast: false }]);
  const posts = [
    { c: at(0, YB - BASE / 2), r: 1.24, h: BASE, color: dark ? '#b07a4c' : '#b98352', mat: 'metal' },
    { c: at(0, YB - BASE / 2 - 0.10 * k.wrap), r: 1.225, h: BASE - 0.02, color: foam, cast: false },
    ...pistonSet({ at, yP, top: YB + HC + PIST, load, M }),
  ];
  const T0 = cyc.tMin - 0.45 * (cyc.tMax - cyc.tMin), yT = T => TUBE.y0 + clamp((T - T0) / (1.55 * (cyc.tMax - cyc.tMin)), 0, 1) * (TUBE.y1 - TUBE.y0 - 0.12), tCol = tempColor(ev.T, M);
  const bars = [
    { a: at(-1.02, FLOOR, -1.32), b: at(-1.02, YB + HC + PIST + 0.03, -1.32), r: 0.055, color: steel },
    { a: at(1.02, FLOOR, -1.32), b: at(1.02, YB + HC + PIST + 0.03, -1.32), r: 0.055, color: steel },
    { a: at(0, yR), b: at(0, yR + ROD), r: 0.055, color: steel },
    { a: at(-0.36, yR + ROD), b: at(0.36, yR + ROD), r: 0.07, color: steel },
    ...[-1.02, 1.02].flatMap(x => [YB - BASE / 2, YB + HC + PIST + 0.03].map(y => ({ a: at(x, y, -1.32), b: at(x * 0.72, y, -0.80), r: 0.045, color: steel, cast: false }))),
    { a: at(-1.15, YB - BASE / 2), b: at(TUBE.x, YB - BASE / 2), r: 0.035, color: steel, cast: false },
    { a: at(TUBE.x, YB - BASE / 2), b: at(TUBE.x, TUBE.y0 - 0.1), r: 0.035, color: steel, cast: false },
    { a: at(TUBE.x, TUBE.y0 - 0.1), b: at(TUBE.x, yT(ev.T)), r: 0.04, color: tCol, cast: false },
  ];
  solidScene({
    boxes, posts, bars, floor: FLOOR, cx: C[0], cz: C[2], far: 6.4, bound: [C[0] - 3.5, C[0] + 3.5, C[2] - 1.4, C[2] + 1.3],
    balls: [{ c: at(TUBE.x, TUBE.y0 - 0.08), r: 0.12, color: tCol, cast: false }],
    jacket: { c: at(0, YB + (HC + PIST) / 2 - 0.01), r: 1.26, ri: RCYL + 0.05, h: HC + PIST - 0.02, yaw: V.yaw, color: foam, grow: k.wrap },
  });
  gasScene({ g: st.gas, N: countOf(p.n), T: ev.T, h, di, c: at(0, YB), t: st.t, lut: speedLut(M, p.showSpeed), hit: null });
  glassTube({ c: at(0, YB), r: RCYL + 0.02, h: HC + PIST });
  glassTube({ c: at(TUBE.x, TUBE.y0 - 0.02), r: 0.075, h: TUBE.y1 - TUBE.y0 });

  // Tacche dei volumi estremi sul vetro e delle due temperature sul termometro, coi soli nomi: il valore sta sui blocchi.
  const ink = dark ? '#dfe7ee' : '#3a372f', size = narrow ? 12.5 : 15;
  for (const [T, name, col] of [[cyc.TH, rect ? 'T_{\\max}' : 'T_H', M.pos], [cyc.TC, rect ? 'T_{\\min}' : 'T_C', M.neg]]) {
    const y = yT(T), a = at(TUBE.x, y), e = d => [a[0] - R3[0] * d, y, a[2] - R3[2] * d];
    line3([e(0.09), e(0.19)], { color: col, width: 1.8, alpha: 0.9 }); lab(e(0.24), -2, 0, name, { size: size - 2, color: col, align: 'right' });
  }
  lab(at(TUBE.x, TUBE.y1), narrow ? 14 : 0, -16, `T = ${tn(ev.T, 0)}\\ \\mathrm{K}`, { size, color: tCol, align: narrow ? 'right' : 'center' });

  // Calore: frecce che attraversano il fondo solo quando il blocco lo tocca, larghe in proporzione a |Q| del ramo.
  const res = ev.branch.reservoir, touch = res === 'none' ? 0 : 1 - k[res].low, qMax = Math.max(...cyc.branches.map(b => Math.abs(b.Q)));
  if (touch > 0.02) {
    const col = res === 'hot' ? M.pos : M.neg, up = ev.branch.Q > 0 ? 1 : -1, s = still ? 0.5 : (st.t * 0.9) % 1, w = (narrow ? 2.4 : 3) + (narrow ? 3 : 4.5) * Math.abs(ev.branch.Q) / qMax, y0 = YB - BASE + (up > 0 ? 0.40 * s - 0.36 : 0.42 - 0.40 * s);
    for (const a of [-0.55, 0, 0.55]) arrow3(seen(1.34, a, y0), seen(1.34, a, y0 + up * 0.42), { color: col, widthPx: w, tipPx: 7 + 1.7 * w, alpha: touch * Math.min(1, 3 * Math.sin(Math.PI * s)) });
  }
  // Nome e temperatura scritti sul blocco. Nel ciclo rettangolare la sorgente cambia temperatura insieme al gas: resta solo il suo compito.
  const tiny = P.cam.scale < 46;   // foglio dei parametri aperto sullo schermo stretto
  for (const n of ['hot', 'cold']) {
    const hot = n === 'hot', s = rect ? (hot ? '\\text{riscalda}' : '\\text{raffredda}') : `${hot ? 'T_H' : 'T_C'}` + (tiny ? '' : ` = ${tn(hot ? cyc.TH : cyc.TC, 0)}\\ \\mathrm{K}`);
    if (V.f[2] > 0.35 && !(rect && tiny)) lab(at(src[n].x, src[n].y - BLK.h * 0.76, BLK.d / 2), 0, 0, s, { size: narrow ? 12.5 : 16, color: dark ? '#ffffff' : '#fffdf6', halo: null });
  }
  // Volume accanto al pistone, pressione accanto alla zavorra che la equilibra.
  const [vx, vy0] = V.S(P, ...seen(1.28, Math.PI / 2, yP + PIST / 2)), btn = guided() ? null : topPanel('teachRow', P.cam), vX = Math.max(vx, V.S(P, ...at(1.08, yP, -1.32))[0]) + 10;   // oltre la colonna della staffa
  const vy = btn && vX + 100 > btn.left && vX < btn.right ? Math.max(vy0, btn.bottom + (narrow ? 32 : 40)) : vy0;   // mai sotto i pulsanti
  tex(P, vX, vy, `V = ${tn(ev.V, 1)}\\ \\mathrm{L}`, { size, align: 'left', color: M.text, halo: M.bg });
  tex(P, vX, vy - (narrow ? 19 : 24), `p = ${tn(ev.p, ev.p >= 100 ? 0 : 1)}\\ \\mathrm{kPa}`, { size, align: 'left', color: M.vec.weight, halo: M.bg });

  // Ramo in corso e verso del calore, sotto il modello.
  const br = ev.branch, foot = seen(1.5, 0, FLOOR), step = narrow ? 17 : 21;
  lab(foot, 0, step * 0.8, `${br.from.name} \\to ${br.to.name}\\ \\cdot\\ \\text{${KIND_LABEL[br.kind]}}`, { size: size + 0.5, color: kindColor(br.kind, M) });
  lab(foot, 0, step * 1.85, res === 'none' ? '\\text{isolato}\\quad Q = 0' : br.Q > 0 ? '\\text{entra calore}\\quad Q > 0' : '\\text{esce calore}\\quad Q < 0', { size, color: res === 'none' ? M.vec.tension : res === 'hot' ? M.pos : M.neg });
  const edge = Math.max(...[-1, 1].map(s => V.S(P, ...at(PARK + BLK.w / 2, FLOOR, s * BLK.d / 2))[0]));   // spigolo destro del blocco freddo a riposo
  return { read: vX + (narrow ? 84 : 112), blocks: Math.max(edge, P.S(CX + PARK + BLK.w / 2 + 0.2, 0)[0] + push) + 22, blockTop: V.S(P, ...at(PARK, YB - BASE - DROP, -BLK.d / 2))[1], foot: V.S(P, ...foot)[1] + step * 1.85 + 10 };
}

// Bilancio di un ciclo: due barre lunghe uguali, ciò che entra e ciò che esce. Ogni tratto è lungo quanto la sua energia; i calori si riempiono
// mentre passano. I valori già scritti nelle formule chiave non si ripetono.
function drawBalance(P, M, cyc, ev, { x, y, w }, narrow = false) {
  const { ctx } = P, QH = Math.abs(cyc.QH), QC = Math.abs(cyc.QC), W = Math.abs(cyc.Wnet), engine = cyc.clockwise, rect = cyc.scene === 'rect';
  const done = r => { let a = 0, b = 0; cyc.branches.forEach((q, i) => { if (q.reservoir !== r) return; b += Math.abs(q.Q); a += Math.abs(q.Q) * (i < ev.idx ? 1 : i === ev.idx ? ev.Qbr / q.Q : 0); }); return b ? clamp(a / b, 0, 1) : 0; };
  const nH = rect ? 'Q_{\\text{ass}}' : 'Q_H', nC = rect ? 'Q_{\\text{ced}}' : 'Q_C', bars = v => (v ? `|${v}|` : v), head = narrow ? 44 : 52, total = Math.max(QH, 1e-6), bw = w - head, size = narrow ? 11.5 : 13;
  const hot = { E: QH, name: engine ? nH : bars(nH), val: !rect, col: M.pos, k: done('hot') }, cold = { E: QC, name: engine ? bars(nC) : nC, val: true, col: M.neg, k: done('cold') }, work = { E: W, name: engine ? 'W' : '|W|', val: !engine, col: engine ? M.vec.normal : M.vec.friction, k: 1 };
  const row = (yy, title, parts) => {
    tex(P, x, yy + 6, `\\text{${title}}`, { size, align: 'left', color: M.muted, halo: M.bg });
    let x0 = x + head;
    parts.forEach((q, i) => {
      const L = bw * q.E / total, last = parts.length > 1 && i === parts.length - 1;
      for (const [a, len] of [[0.28, L], [1, L * q.k]]) { ctx.save(); ctx.globalAlpha = a; ctx.fillStyle = q.col; ctx.fillRect(x0 + (i ? 1.5 : 0), yy, Math.max(0, len - (i ? 1.5 : 0)), 12); ctx.restore(); }
      tex(P, last ? x + w : x0, yy - 11, q.name + (q.val ? ` = ${texJ(q.E, 0)}` : ''), { size, align: last ? 'right' : 'left', color: q.col, halo: M.bg });
      x0 += L;
    });
  };
  row(y + 18, 'entra', engine ? [hot] : [cold, work]); row(y + (narrow ? 52 : 58), 'esce', engine ? [cold, work] : [hot]);
}

function drawScene3D(P, V, S, st, p, cyc, ev, M) {
  const pad = P.cam.padFn?.() ?? { top: 76, right: 24, bottom: 112, left: 24 }, { read, blocks, blockTop, foot } = drawModel3D(P, V, S, st, p, cyc, ev, M), rect = isRect(p), W = P.cam.w, bot = P.cam.h - pad.bottom - 6;
  if (W <= 680) {
    // Schermo stretto: sopra il modello, il piano p-V a sinistra e il bilancio a destra sotto le formule; senza formule (lezione) si dividono la fascia.
    const sheet = isMobileSheet(), box = id => (sheet ? null : topPanel(id, P.cam)), kp = box('keyParams'), row = box('teachRow'), ins = box('inspector');
    const top = Math.max(pad.top + 24, kp ? kp.bottom + 28 : 0), by = P.S(0, YB + HC + PIST + ROD + 0.1)[1] - 24, flows = p.showFlows && !sheet;
    const beside = ins && ins.left > 240, xR = sheet ? W * 0.44 : beside ? ins.left : W * 0.6, yR = !beside ? top - 10 : guided() || !row ? ins.bottom + 1 : row.bottom + 8;
    if (sheet || by - top >= 70) drawPVChart(P, M, cyc, ev, p, { lx: 52, rx: beside || flows || sheet ? xR - 20 : W - 22, ty: top, by: sheet ? bot - 26 : by }, { compact: true });
    if (flows && by + 26 - yR >= 64) drawBalance(P, M, cyc, ev, { x: xR, y: yR, w: W - 16 - xR }, true);
    return;
  }
  const row = topPanel('teachRow', P.cam), rx = W - pad.right - 12, tight = rx - blocks - 32 < 230, lx = tight ? read + 46 : Math.max(read + 46, blocks + 32), x = blocks, w = rx - x;
  const ty = Math.max(pad.top + 34, row && row.left < rx ? (guided() ? row.top : row.bottom) + 36 : 0);   // in lezione i due pulsanti non ci sono
  let y = Math.min(bot, foot + 6);
  if (rect && w > 170) { y -= 66; drawEfficiencyCard(P, M, cyc, { x0: x - 14, y0: y, w: w + 28, h: 66 }, true); y -= 4; }
  if (p.showFlows && w > 170 && y - ty >= 76 + 4 + 36 + (rect ? 84 : 110)) { y -= 76; drawBalance(P, M, cyc, ev, { x, y, w }); y -= 4; }
  drawPVChart(P, M, cyc, ev, p, { lx, rx, ty, by: tight ? Math.min(y - 36, blockTop - 40) : y - 36 }, { compact: rx - lx < 260 });   // col pannello aperto il piano sta sopra il blocco freddo
}

/* ================= Esperimento esportato ================= */

export default {
  id: 'cycles',
  title: 'Cicli termici e Carnot',
  subtitle: 'Macchina di Carnot, frigorifero/pompa di calore e ciclo rettangolare su piano p-V',

  params: [
    { key: 'scene', type: 'select', label: 'Ciclo termodinamico', value: 'carnot', refit: true, options: [
      { value: 'carnot', label: 'Macchina di Carnot (motore)' },
      { value: 'fridge', label: 'Frigorifero / Pompa (Carnot inverso)' },
      { value: 'rect', label: 'Ciclo rettangolare (isobare + isocore)' },
    ] },
    { key: 'gasType', type: 'select', label: 'Tipo di gas', value: 'mono', tune: true, options: [
      { value: 'mono', label: 'Monoatomico (f = 3, γ = 5/3)' },
      { value: 'di', label: 'Biatomico (f = 5, γ = 7/5)' },
    ] },
    { key: 'n', label: 'Numero di moli n', unit: 'mol', min: 0.2, max: 4.0, step: 0.1, value: 1.0, tune: true },
    { key: 'TH', showIf: isCarnotOrFridge, label: 'Temperatura calda T_H', short: 'T_H', unit: 'K', min: 290, max: 950, step: 5, value: 600, quick: true, tune: true },
    { key: 'TC', showIf: isCarnotOrFridge, label: 'Temperatura fredda T_C', short: 'T_C', unit: 'K', min: 150, max: 550, step: 5, value: 300, quick: true, tune: true },
    { key: 'rIso', showIf: isCarnotOrFridge, label: 'Rapporto espansione V_B/V_A', short: 'r_iso', unit: '', min: 1.4, max: 4.5, step: 0.1, value: 2.5, quick: true, tune: true },
    { key: 'V1', showIf: isRect, label: 'Volume minimo V₁', short: 'V₁', unit: 'L', min: 3, max: 18, step: 0.5, value: 8, quick: true, tune: true },
    { key: 'V2', showIf: isRect, label: 'Volume massimo V₂', short: 'V₂', unit: 'L', min: 6, max: 28, step: 0.5, value: 16, quick: true, tune: true },
    { key: 'p1', showIf: isRect, label: 'Pressione minima p₁', short: 'p₁', unit: 'kPa', min: 80, max: 450, step: 10, value: 200, quick: true, tune: true },
    { key: 'p2', showIf: isRect, label: 'Pressione massima p₂', short: 'p₂', unit: 'kPa', min: 160, max: 850, step: 10, value: 400, quick: true, tune: true },
    { key: 'show3d', type: 'toggle', label: 'Vista 3D', value: true, live: true, refit: true },
    { key: 'showFlows', type: 'toggle', label: 'Bilancio delle energie (Q e W)', short: 'Flussi Q / W', value: true, live: true, refit: true },
    { key: 'showCarnot', type: 'toggle', label: 'Isoterme di riferimento T_H e T_C', short: 'Isoterme', value: true, live: true },
    { key: 'showSpeed', type: 'toggle', label: 'Colore per velocità termica', short: 'Colore termico', value: true, live: true },
  ],

  presets: [
    { label: 'Carnot classico (600 K → 300 K, η = 50%)', values: { scene: 'carnot', gasType: 'mono', n: 1.0, TH: 600, TC: 300, rIso: 2.5 } },
    { label: 'Carnot alta efficienza (900 K → 300 K, η = 66,7%)', values: { scene: 'carnot', gasType: 'mono', n: 1.0, TH: 900, TC: 300, rIso: 2.2 } },
    { label: 'Centrale termoelettrica (750 K → 310 K)', values: { scene: 'carnot', gasType: 'di', n: 1.0, TH: 750, TC: 310, rIso: 2.0 } },
    { label: 'Frigorifero domestico (275 K → 305 K, COP ≈ 9,2)', values: { scene: 'fridge', gasType: 'di', n: 1.0, TH: 305, TC: 275, rIso: 2.5 } },
    { label: 'Pompa di calore invernale (268 K → 295 K)', values: { scene: 'fridge', gasType: 'di', n: 1.0, TH: 295, TC: 268, rIso: 2.5 } },
    { label: 'Ciclo rettangolare (p₂ = 2p₁, V₂ = 2V₁)', values: { scene: 'rect', gasType: 'mono', n: 1.0, V1: 8, V2: 16, p1: 200, p2: 400 } },
  ],

  view(p) {
    const mob = typeof window !== 'undefined' && window.innerWidth <= 680;
    if (p.show3d) {   // sullo schermo stretto il piano p-V sta sopra il modello e il bilancio sotto
      const sheet = isMobileSheet();
      if (mob) return { xmin: CX - 3.75, xmax: CX + 3.75, ymin: FLOOR - 0.62, ymax: YB + HC + PIST + ROD + 0.1, room: sheet ? { top: 8, left: 236, bottom: 14 } : { top: 222, bottom: 4 } };
      return { xmin: -6.15, xmax: 4.95, ymin: -2.85, ymax: 2.55, room: { bottom: 30 } };
    }
    return {
      xmin: -4.70,
      xmax: p.showFlows ? 5.95 : 3.05,
      ymin: isRect(p) ? -2.4 : -1.85,
      ymax: isRect(p) ? 3.1 : 3.5,
    };
  },

  drawBackground(ctx, cam, colors) {
    const M = palette(colors);
    if (ctx.canvas.isConnected && (cam3 || lastParams?.show3d)) {   // il modello sta sul canvas sottostante; le istantanee invece hanno il fondo pieno
      ctx.clearRect(0, 0, cam.w, cam.h);
      return;
    }
    ctx.fillStyle = M.bg;
    ctx.fillRect(0, 0, cam.w, cam.h);
    drawPlaneGrid(ctx, cam, M);
  },

  orbit(dx, dy, p) {
    return orbit3d('cycles', !!p.show3d, dx, dy);
  },

  init(p) {
    const st = {
      t: 0,
      phase: 0,
      particles: createParticles(N_PARTICLES),   // vista piatta
      gas: createGas(),                          // modello in 3D
    };
    lastState = st;
    lastParams = p;
    return st;
  },

  step(st, dt, p) {
    st.t += dt;
    st.phase = (st.phase + (dt * 4) / CYCLE_DURATION) % 4;
    const cyc = computeCycle(p);
    const ev = evalAtPhase(cyc, st.phase);
    stepParticles(st.particles, dt, ev.T, (ev.V / Math.max(1e-3, cyc.vMax)) * 28);
    stepGas(st.gas, { dt, t: st.t, N: countOf(p.n), T: ev.T, h: height3(ev.V, cyc), di: p.gasType === 'di' });
  },

  retune(st, p) {
    lastParams = p;
    // Mantiene la fase continua; il ciclo si aggiorna in tempo reale
    if (p.scene === 'carnot' || p.scene === 'fridge') {
      if (p.TC >= p.TH - 10) p.TC = Math.max(150, p.TH - 10);
    } else if (p.scene === 'rect') {
      if (p.V2 <= p.V1 + 2) p.V2 = Math.min(28, p.V1 + 2);
      if (p.p2 <= p.p1 + 40) p.p2 = Math.min(850, p.p1 + 40);
    }
  },

  done: () => false,

  sample(st, p) {
    const cyc = computeCycle(p);
    const ev = evalAtPhase(cyc, st.phase);
    return {
      t: st.t,
      p: ev.p,
      T: ev.T,
      Wcum: ev.Wcum,
      Qcum: ev.Qcum,
    };
  },

  graphs: [
    { title: 'Pressione p(t)', series: [{ key: 'p', label: 'p (kPa)', color: 'weight' }] },
    { title: 'Temperatura T(t)', series: [{ key: 'T', label: 'T (K)', color: 'acc' }] },
    { title: 'Lavoro & Calore cumulati', series: [
      { key: 'Qcum', label: 'Q cumulato (J)', color: 'weight' },
      { key: 'Wcum', label: 'W cumulato (J)', color: 'normal' },
    ] },
  ],

  mount() { stage.reset(); },

  draw(P, st, p, ui = {}) {
    lastState = st;
    lastParams = p;
    const S = stage.begin(P, ui), M = S.M;
    const cyc = computeCycle(p);
    const ev = evalAtPhase(cyc, st.phase);
    const still = S.still || reducedMotion();

    const V = S.snap ? null : camera3d(S, 'cycles', !!p.show3d, 9 * deg, -13 * deg, { up: 'y' }), on = V?.k > 0.001 && is3dActive();
    if (!S.snap) cam3 = on;
    if (on) {
      drawScene3D(P, V, S, st, p, cyc, ev, M);
      return;
    }
    if (S.snap && p.show3d) {   // istantanea: tutta la scena piatta, a qualunque misura
      const b = this.view({ ...p, show3d: false });
      P = makeSubPainter(P, { x0: b.xmin, x1: b.xmax, y0: b.ymin, y1: b.ymax }, { x0: 6, x1: P.cam.w - 6, y0: 6, y1: P.cam.h - 6 });
    }

    // Layout compatto dedicato a smartphone (<= 680 px)
    if (!(S.snap && p.show3d) && P.cam.w <= 680) {
      const pad = P.cam.padFn?.() ?? { top: 76, right: 24, bottom: 124, left: 24 };
      const sheetOpen = isMobileSheet();
      const topY = sheetOpen ? Math.max(60, pad.top) : mobileTopClear(P.cam, pad.top);
      const botY = P.cam.h - pad.bottom - 6;
      const availH = Math.max(170, botY - topY);

      if (sheetOpen) {
        // Bottom sheet aperto: solo p-V a sinistra e cilindro compatto a destra nella fascia alta
        const pvLx = 46, pvRx = Math.round(P.cam.w * 0.62);
        const pvTy = topY + 24, pvBy = botY - 28;
        drawPVChart(P, M, cyc, ev, p, { lx: pvLx, rx: pvRx, ty: pvTy, by: pvBy }, { card: false, compact: true });

        const cylRect = { x0: pvRx + 14, x1: P.cam.w - 10, y0: topY + 38, y1: botY - 18 };
        const cylP = makeSubPainter(P, { x0: CYL.cx - CYL.halfW - 0.25, x1: CYL.cx + CYL.halfW + 0.25, y0: CYL.yBot - 0.35, y1: CYL.yBot + CYL.hMax + 1.0 }, cylRect);
        drawCylinder2D(cylP, M, cyc, ev, p, st, still, true);
        return;
      }

      // Smartphone normale: p-V in alto full-width, cilindro + Sankey sotto, card rendimento/COP in basso
      const showEff = isRect(p) && !S.snap && availH >= 360;
      const effH = showEff ? 66 : 0;
      const effGap = showEff ? 10 : 0;
      const pvTy = topY + 22;
      const pvH = clamp(Math.round((availH - effH - effGap) * 0.38), 115, 190);
      const pvBy = pvTy + pvH;
      drawPVChart(P, M, cyc, ev, p, { lx: 46, rx: P.cam.w - 16, ty: pvTy, by: pvBy }, { card: false, compact: true });

      const midTop = pvBy + 36;
      const midBot = botY - effH - effGap - 10;
      if (p.showFlows) {
        const cylRect = { x0: 12, x1: Math.round(P.cam.w * 0.44), y0: midTop + 34, y1: Math.max(midTop + 115, midBot - 14) };
        const cylP = makeSubPainter(P, { x0: CYL.cx - CYL.halfW - 0.25, x1: CYL.cx + CYL.halfW + 0.25, y0: CYL.yBot - 0.35, y1: CYL.yBot + CYL.hMax + 0.95 }, cylRect);
        drawCylinder2D(cylP, M, cyc, ev, p, st, still, true);

        const sLeft = Math.round(P.cam.w * 0.48);
        const sCx = sLeft + 56;
        drawSankeyFlows2D(P, M, cyc, ev, { cx: sCx, y0: midTop + 6, y1: Math.max(midTop + 120, midBot - 4) });
      } else {
        const cylRect = { x0: 60, x1: P.cam.w - 60, y0: midTop + 34, y1: Math.max(midTop + 115, midBot - 14) };
        const cylP = makeSubPainter(P, { x0: CYL.cx - CYL.halfW - 0.25, x1: CYL.cx + CYL.halfW + 0.25, y0: CYL.yBot - 0.35, y1: CYL.yBot + CYL.hMax + 0.95 }, cylRect);
        drawCylinder2D(cylP, M, cyc, ev, p, st, still, true);
      }

      if (showEff) {
        const rect = { x0: 12, y0: botY - effH, w: P.cam.w - 24, h: effH, cx: P.cam.w * 0.5 };
        drawEfficiencyCard(P, M, cyc, rect);
      }
      return;
    }

    // 2D Manim: Cilindro a sinistra, Piano p-V al centro, Sankey a destra (desktop / iPad)
    const ink = S.snap ? null : document.getElementById('inkDock')?.getBoundingClientRect();
    drawCylinder2D(S.snap ? P : cylinderPainter(P, ink?.height ? ink.top : P.cam.h - 130), M, cyc, ev, p, st, still);

    const [lx, ty] = P.S(PV_BOX.x0, PV_BOX.y1);
    const [rx, by] = P.S(PV_BOX.x1, PV_BOX.y0);
    drawPVChart(P, M, cyc, ev, p, { lx, rx, ty, by }, { card: false });

    if (p.showFlows) {
      drawSankeyFlows2D(P, M, cyc, ev, null, S.snap ? 0 : (topPanel('teachRow', P.cam)?.bottom ?? 0) + 14);
    }

    if (isRect(p) && !S.snap) {
      const [, yBaseBot] = P.S(0, CYL.yBot - 0.30);
      const pad = P.cam.padFn?.() ?? { top: 76, right: 24, bottom: 112, left: 24 };
      const yDesired = Math.max(by + 42, yBaseBot + 32);
      const yMax = P.cam.h - pad.bottom - 72;
      const yCard = Math.min(yDesired, Math.max(yBaseBot + 24, yMax));
      const [xL] = P.S(PV_BOX.x0 - 0.2, 0);
      const [xR] = P.S(p.showFlows ? FLOW_BOX.cx + 0.9 : PV_BOX.x1 + 0.2, 0);
      const rect = safeBottomCardRect(P, yCard, (xL + xR) * 0.5, Math.min(500, xR - xL + 40), 68);
      drawEfficiencyCard(P, M, cyc, rect);
    }
  },

  formulas(st, p) {
    const cyc = computeCycle(p);
    const ev = evalAtPhase(cyc, st?.phase ?? 0);
    const g = cyc.gas;
    const br = ev.branch;
    const Pc = s => Ccol('weight', s);
    const Tc = s => Ccol('acc', s);
    const Wc = s => Ccol(cyc.clockwise ? 'normal' : 'friction', s);

    const head = [
      { h: `Stato istantaneo — ramo ${br.from.name}→${br.to.name} (${KIND_LABEL[br.kind]})` },
      { tex: `p = ${Pc(tn(ev.p, ev.p >= 100 ? 0 : 1) + '\\ \\mathrm{kPa}')}\\qquad V = ${tn(ev.V, 2)}\\ \\mathrm{L}` },
      { tex: `T = ${Tc(tn(ev.T, 0) + '\\ \\mathrm{K}')}\\ \\ (${tn(toC(ev.T), 0)}^\\circ\\mathrm{C})` },
      { tex: `\\text{Gas } ${g.label}\\ (f=${g.fTex},\\ \\gamma=${g.gammaTex}),\\ n=${tn(g.n, 1)}\\ \\mathrm{mol}` },
    ];

    if (p.scene === 'fridge') {
      return [
        ...head,
        { h: 'Ciclo di Carnot inverso (frigo / pompa)' },
        { key: true, tex: `\\mathrm{COP}_{\\text{frigo}} = \\frac{|Q_C|}{|W|} = \\frac{T_C}{T_H - T_C} = ${Ccol('vel', tn(cyc.copFridge, 2))}` },
        { key: true, tex: `\\mathrm{COP}_{\\text{pompa}} = \\frac{|Q_H|}{|W|} = \\frac{T_H}{T_H - T_C} = ${Ccol('weight', tn(cyc.copPump, 2))}` },
        { tex: `|Q_C| = ${Ccol('vel', texJ(Math.abs(cyc.QC), 0))}\\qquad |Q_H| = ${Pc(texJ(Math.abs(cyc.QH), 0))}` },
        { tex: `|W| = |Q_H| - |Q_C| = ${Wc(texJ(Math.abs(cyc.Wnet), 0))}` },
        { tex: `\\Delta U_{\\text{ciclo}} = 0\\qquad \\Delta S_{\\text{ciclo}} = 0` },
      ];
    }

    if (p.scene === 'rect') {
      return [
        ...head,
        { h: 'Ciclo rettangolare (bilancio)' },
        { key: true, tex: `W = (p_2 - p_1)(V_2 - V_1) = ${Wc(texJ(cyc.Wnet, 0))}` },
        { key: true, tex: `Q_{\\text{ass}} = Q_{AB} + Q_{BC} = ${Pc(texJ(cyc.QH, 0))}` },
        { key: true, tex: `\\eta = \\frac{W}{Q_{\\text{ass}}} = ${Ccol('normal', tn(cyc.eta * 100, 1) + '\\%')}` },
        { tex: `\\eta_{\\text{Carnot}} = 1 - \\frac{T_{\\min}}{T_{\\max}} = ${Pc(tn(cyc.etaCarnot * 100, 1) + '\\%')}` },
        { tex: `T_{\\min} = ${tn(cyc.TC, 0)}\\ \\mathrm{K}\\qquad T_{\\max} = ${tn(cyc.TH, 0)}\\ \\mathrm{K}` },
        { tex: `Q_{\\text{ced}} = ${Ccol('vel', texJ(Math.abs(cyc.QC), 0))}\\qquad \\Delta U_{\\text{ciclo}} = 0` },
      ];
    }

    return [
      ...head,
      { h: 'Macchina di Carnot (bilancio)' },
      { key: true, tex: `\\eta = 1 - \\frac{T_C}{T_H} = ${Ccol('normal', tn(cyc.eta * 100, 1) + '\\%')}` },
      { key: true, tex: `W = Q_H - |Q_C| = ${Wc(texJ(cyc.Wnet, 0))}` },
      { tex: `Q_H = nRT_H\\ln\\left(\\frac{V_B}{V_A}\\right) = ${Pc(texJ(cyc.QH, 0))}` },
      { tex: `|Q_C| = nRT_C\\ln\\left(\\frac{V_C}{V_D}\\right) = ${Ccol('vel', texJ(Math.abs(cyc.QC), 0))}` },
      { tex: `\\Delta U_{\\text{ciclo}} = 0\\qquad \\Delta S_{\\text{ciclo}} = \\frac{Q_H}{T_H} + \\frac{Q_C}{T_C} = 0` },
    ];
  },

  derivation(p) {
    const T = CT('acc', 'T');
    const QH = CT('weight', 'Q_H');
    const QC = CT('vel', 'Q_C');
    const W = CT('normal', 'W');
    const eta = CT('normal', '\\eta');

    if (p.scene === 'fridge') {
      const resFrigo = `\\mathrm{COP}_{\\text{frigo}} = \\frac{${T}_C}{${T}_H - ${T}_C}`;
      const resPompa = `\\mathrm{COP}_{\\text{pompa}} = \\frac{${T}_H}{${T}_H - ${T}_C}`;
      return [
        {
          id: 'cop_fridge',
          title: 'COP del frigorifero di Carnot',
          result: resFrigo,
          steps: [
            { tex: `\\mathrm{COP}_{\\text{frigo}} = \\frac{|${QC}|}{|${W}|}`, note: 'Calore sottratto alla cella fredda diviso lavoro speso' },
            { tex: `|${W}| = |${QH}| - |${QC}|`, note: 'Dal 1° Principio su un ciclo chiuso (ΔU = 0)' },
            { tex: `\\frac{|${QC}|}{|${QH}|} = \\frac{${T}_C}{${T}_H}`, note: 'Condizione reversibile di Carnot (ΔS = 0)' },
            { tex: `\\mathrm{COP}_{\\text{frigo}} = \\frac{|${QC}|}{|${QH}| - |${QC}|} = \\frac{1}{|${QH}|/|${QC}| - 1}`, note: 'Dividiamo numeratore e denominatore per |Q_C|' },
            { tex: resFrigo, note: 'Sostituiamo |Q_H|/|Q_C| = T_H/T_C' },
            { box: resFrigo, note: 'Più T_C è vicina a T_H, maggiore è il COP' },
          ],
        },
        {
          id: 'cop_pump',
          title: 'COP della pompa di calore',
          result: resPompa,
          steps: [
            { tex: `\\mathrm{COP}_{\\text{pompa}} = \\frac{|${QH}|}{|${W}|} = \\frac{|${QH}|}{|${QH}| - |${QC}|}`, note: 'Calore ceduto all’ambiente caldo diviso lavoro speso' },
            { tex: `\\mathrm{COP}_{\\text{pompa}} = \\frac{${T}_H}{${T}_H - ${T}_C} = \\mathrm{COP}_{\\text{frigo}} + 1`, note: 'È sempre maggiore di 1: a parità di lavoro scalda più di una stufa elettrica' },
            { box: resPompa, note: 'Con ΔT = 27 K si ottengono COP teorici oltre 10' },
          ],
        },
      ];
    }

    if (p.scene === 'rect') {
      const res = `${eta} = \\frac{(p_2 - p_1)(V_2 - V_1)}{Q_{AB} + Q_{BC}}`;
      return {
        id: 'rect_eta',
        title: 'Rendimento del ciclo rettangolare',
        steps: [
          { tex: `${W}_{AB} = 0,\\quad ${W}_{CD} = 0`, note: 'Lungo le isocore il volume non cambia' },
          { tex: `${W} = p_2(V_2 - V_1) + p_1(V_1 - V_2) = (p_2 - p_1)(V_2 - V_1)`, note: 'Area del rettangolo sul piano p-V' },
          { tex: `Q_{\\text{ass}} = Q_{AB} + Q_{BC} = c_V n(${T}_B - ${T}_A) + c_p n(${T}_C - ${T}_B)`, note: 'Solo nei rami in cui il gas assorbe calore' },
          { tex: res, note: 'Definizione di rendimento termico' },
          { box: res, note: 'Sempre minore del limite η_Carnot = 1 − T_min / T_max' },
        ],
      };
    }

    const res = `${eta}_{\\text{Carnot}} = 1 - \\frac{${T}_C}{${T}_H}`;
    return {
      id: 'carnot_eta',
      title: 'Rendimento della macchina di Carnot',
      steps: [
        { tex: `${eta} = \\frac{${W}}{${QH}} = \\frac{${QH} - |${QC}|}{${QH}} = 1 - \\frac{|${QC}|}{${QH}}`, note: 'Dal 1° Principio su un ciclo chiuso: ΔU = 0' },
        { tex: `${QH} = nR${T}_H\\ln\\left(\\frac{V_B}{V_A}\\right)`, note: 'Espansione isoterma reversibile A → B' },
        { tex: `|${QC}| = nR${T}_C\\ln\\left(\\frac{V_C}{V_D}\\right)`, note: 'Compressione isoterma reversibile C → D' },
        { tex: `${T}_H V_B^{\\gamma-1} = ${T}_C V_C^{\\gamma-1},\\quad ${T}_H V_A^{\\gamma-1} = ${T}_C V_D^{\\gamma-1}`, note: 'Leggi adiabatiche sui rami B → C e D → A' },
        { tex: `\\frac{V_B}{V_A} = \\frac{V_C}{V_D} \\Longrightarrow \\frac{|${QC}|}{${QH}} = \\frac{${T}_C}{${T}_H}`, note: 'Dividendo le due relazioni i logaritmi si semplificano' },
        { tex: res, note: 'Teorema di Carnot: dipende solo dalle due temperature' },
        { box: res, note: 'Nessuna macchina tra T_H e T_C può superarlo' },
      ],
    };
  },

  lesson: {
    base: { scene: 'carnot', gasType: 'mono', n: 1.0, TH: 600, TC: 300, rIso: 2.5, V1: 8, V2: 16, p1: 200, p2: 400, show3d: true, showFlows: true, showCarnot: true, showSpeed: true },
    steps: [
      { title: 'Le 4 fasi del ciclo di Carnot', play: true,
        say: 'Una macchina di Carnot alterna due isoterme (a $[weight T_H]$ e $[vel T_C]$) e due adiabatiche, quando il cilindro è isolato ($Q = 0$). Il calore passa solo se una sorgente tocca il fondo del cilindro. Osserva il punto che percorre il ciclo in senso orario.' },
      { title: 'Il lavoro è l’area interna', play: true, derive: 'carnot_eta',
        say: 'L’area verde racchiusa nel diagramma $p$-$V$ è il lavoro netto $[normal W] = Q_H - |Q_C|$. Nel bilancio ciò che entra è uguale a ciò che esce, e ogni tratto è proporzionale alla sua energia.' },
      { title: 'Raggiungi il 60% di rendimento', set: { scene: 'carnot', TH: 600, TC: 300 },
        say: 'Con $T_H = 600\\ \\mathrm{K}$ e $T_C = 300\\ \\mathrm{K}$ il rendimento è $50\\%$.',
        goal: { ask: 'Prova tu: porta il rendimento $\\eta_{\\text{Carnot}}$ almeno al $60\\%$ alzando $T_H$ (con $T_C = 300\\ \\mathrm{K}$).', only: ['TH'], test: p => (1 - p.TC / p.TH) >= 0.599,
          ok: 'Per arrivare al 60% con $T_C = 300\\ \\mathrm{K}$ serve almeno $T_H = 750\\ \\mathrm{K}$.' } },
      { title: 'Carnot inverso: il frigorifero', play: true, set: { scene: 'fridge', TH: 305, TC: 275 },
        say: 'Invertendo il verso (antiorario) il ciclo assorbe calore $|Q_C|$ dalla sorgente fredda grazie al lavoro esterno $|W|$ e cede $|Q_H| = |Q_C| + |W|$ all’ambiente.' },
      { title: 'Confronta con il ciclo rettangolare', set: { scene: 'rect', V1: 8, V2: 16, p1: 200, p2: 400 },
        say: 'Nel ciclo rettangolare (2 isocore + 2 isobare) il lavoro è immediato: $W = (p_2 - p_1)(V_2 - V_1)$. Nota quanto $\\eta$ resti lontano dal limite di Carnot.',
        goal: { ask: 'Prova tu: porta la pressione superiore $p_2$ da $400$ a $600\\ \\mathrm{kPa}$ e osserva il rendimento.', only: ['p2'], test: p => Math.abs(p.p2 - 600) <= 15,
          ok: 'Aumentando il salto di pressione il lavoro cresce più in fretta del calore assorbito, ma $\\eta$ resta sempre inferiore a $\\eta_{\\text{Carnot}}$.' } },
    ],
  },

  theory: `
<h2>Cicli termodinamici e Teorema di Carnot</h2>
<p>In un <b>ciclo termodinamico</b> il gas ritorna esattamente allo stato iniziale dopo una sequenza chiusa di trasformazioni. Poiché l'energia interna $U$ e l'entropia $S$ sono funzioni di stato:</p>
$$\\Delta U_{\\text{ciclo}} = 0 \\qquad \\Delta S_{\\text{ciclo}} = 0 \\qquad W_{\\text{net}} = Q_H - |Q_C|$$
<p>Sul piano di Clapeyron $(p, V)$ il lavoro netto è l'<b>area racchiusa dal ciclo</b>: positivo ($W > 0$, <b>motore</b>) se percorso in senso orario, negativo ($W < 0$, <b>frigorifero o pompa di calore</b>) se percorso in senso antiorario.</p>

<h3>Il ciclo di Carnot (motore ideale reversibile)</h3>
<ul>
  <li><b>$A \\to B$</b>: espansione isoterma a $T_H$, assorbe $Q_H = nRT_H\\ln(V_B/V_A) &gt; 0$.</li>
  <li><b>$B \\to C$</b>: espansione adiabatica ($Q = 0$) da $T_H$ a $T_C$.</li>
  <li><b>$C \\to D$</b>: compressione isoterma a $T_C$, cede $|Q_C| = nRT_C\\ln(V_C/V_D)$.</li>
  <li><b>$D \\to A$</b>: compressione adiabatica ($Q = 0$) da $T_C$ a $T_H$.</li>
</ul>
<div class="box">$$\\eta_{\\text{Carnot}} = \\frac{W}{Q_H} = 1 - \\frac{T_C}{T_H}$$
È il <b>massimo rendimento teorico</b> possibile fra due sorgenti a temperature $T_H$ e $T_C$ (in kelvin).</div>

<h3>Frigorifero e pompa di calore (Carnot inverso)</h3>
$$\\mathrm{COP}_{\\text{frigo}} = \\frac{|Q_C|}{|W|} = \\frac{T_C}{T_H - T_C} \\qquad \\mathrm{COP}_{\\text{pompa}} = \\frac{|Q_H|}{|W|} = \\frac{T_H}{T_H - T_C} = \\mathrm{COP}_{\\text{frigo}} + 1$$

<h3>Ciclo rettangolare (isocore + isobare)</h3>
<p>Con volumi $V_1, V_2$ e pressioni $p_1, p_2$ il lavoro netto è subito $W = (p_2 - p_1)(V_2 - V_1)$, mentre il calore assorbito è la somma dei soli rami con $Q &gt; 0$ ($Q_{AB} + Q_{BC}$). Poiché gli scambi termici avvengono a temperatura variabile, risulta sempre $\\eta &lt; \\eta_{\\text{Carnot}}$.</p>

<h3>Esercizi</h3>
<details><summary>1. Una macchina di Carnot lavora tra $600\\ \\mathrm{K}$ e $300\\ \\mathrm{K}$ assorbendo $2{,}0\\ \\mathrm{kJ}$ per ciclo. Quanto lavoro produce e quanto calore cede?</summary>
<p>$\\eta = 1 - 300/600 = 0{,}50$ ($50\\%$). Quindi $W = \\eta Q_H = 1{,}0\\ \\mathrm{kJ}$ e $|Q_C| = Q_H - W = 1{,}0\\ \\mathrm{kJ}$.</p></details>
<details><summary>2. Un frigorifero ideale mantiene $275\\ \\mathrm{K}$ in una cucina a $305\\ \\mathrm{K}$. Qual è il suo $\\mathrm{COP}$ massimo?</summary>
<p>$\\mathrm{COP}_{\\text{frigo}} = \\frac{275}{305 - 275} = \\frac{275}{30} \\approx 9{,}17$. Per ogni joule di lavoro elettrico sottrae oltre $9\\ \\mathrm{J}$ di calore dalla cella.</p></details>
<details><summary>3. Un ciclo rettangolare su una mole di gas monoatomico ha $V_1 = 8\\ \\mathrm{L}, V_2 = 16\\ \\mathrm{L}, p_1 = 200\\ \\mathrm{kPa}, p_2 = 400\\ \\mathrm{kPa}$. Calcola $W$ e il rendimento $\\eta$.</summary>
<p>$W = (400 - 200)(16 - 8) = 1600\\ \\mathrm{J}$. I calori assorbiti sono $Q_{AB} = \\frac{3}{2}V_1(p_2-p_1) = 2400\\ \\mathrm{J}$ e $Q_{BC} = \\frac{5}{2}p_2(V_2-V_1) = 8000\\ \\mathrm{J}$, quindi $Q_{\\text{ass}} = 10{,}4\\ \\mathrm{kJ}$ e $\\eta = 1600/10400 \\approx 15{,}4\\%$ (contro $\\eta_{\\text{Carnot}} = 75\\%$ fra $T_{\\min}$ e $T_{\\max}$).</p></details>
`,
};
