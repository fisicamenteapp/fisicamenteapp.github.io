// Modulo «Gas ideale» (area Termodinamica):
// 2D Manim (cilindro + manometro + termometro + piano di Clapeyron p-V + barre del 1° Principio)
// e modello pieno in 3D (cilindro di vetro, pistone con la zavorra, molecole che urtano le pareti, termometro e manometro).

import { clamp, deg, tn, fmt, niceStep } from '../core/math.js';
import { palette, mixHex, drawPlaneGrid, tex, arrowS, reducedMotion } from '../core/manim.js';
import { Stage, C as Ccol, CT } from '../core/annot.js';
import { camera3d, orbit3d } from '../core/view3d.js';
import { line as line3, is3dActive } from '../core/manim3d.js';
import { solidScene } from '../core/solid3d.js';
import { createGas, stepGas, heightOf, countOf, radiusOf, gasScene, glassTube, R as RCYL, H as HCYL } from '../core/gas3d.js';
import {
  R_GAS, KPA_PER_ATM, V_MIN, V_MAX, T_MIN, T_MAX, TRANS_DURATION,
  gasProps, stateA, stateB, currentState, sampleCurve, pvBounds, toC,
} from './gas-phys.js';

const stage = new Stage();
let lastState = null;
let lastParams = null;
let piston3 = null, thermo3 = null;   // zone di presa in 3D: { x, y, w, h, X, Z } (px e asse verticale su cui si muovono)
let cam3 = null;
let hoverHit = null;
let pistonHit2D = null;
let thermoHit2D = null;
let mobileDragMap = null;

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
  const fromSy = sy => wcy + (scy - sy) / scale;
  return {
    P: { ...P, S, cam: { ...P.cam, scale } },
    scale,
    S,
    fromSy,
  };
}

// Riquadro di un pannello del DOM se è visibile e copre la parte alta della scena (cursori, pulsanti della lezione).
function topPanel(id, cam) {
  const el = typeof document !== 'undefined' ? document.getElementById(id) : null;
  if (!el || el.classList.contains('hidden')) return null;
  const cs = getComputedStyle(el), r = el.getBoundingClientRect();
  if (cs.visibility === 'hidden' || Number(cs.opacity) < 0.05 || r.width < 4 || r.height < 4 || r.top > cam.h * 0.5) return null;
  return r;
}

// Geometria fissa del cilindro 2D in coordinate mondo (m)
const CYL = {
  cx: -2.65,
  halfW: RCYL,
  yBot: -1.55,
  hMax: HCYL,   // altezza camera a V = V_MAX = 30 L
  pistonH: 0.24,
  rodH: 0.62,
};

// Geometria del termometro 2D (spostato leggermente in basso per restare libero sotto il dock parametri)
const THM = {
  x: -4.42,
  yBot: -1.82,
  yTop: 0.30,
};

// Geometria del piano di Clapeyron p-V in 2D
const PV_BOX = {
  x0: 0.85,
  x1: 5.20,
  y0: -1.35,
  y1: 1.90,
};

const isIsochoric = p => p.scene === 'isochoric';
const isAdiabatic = p => p.scene === 'adiabatic';
const notIsochoric = p => p.scene !== 'isochoric';

// Altezza interna della camera dal volume V
const chamberH = V => clamp(V / V_MAX, 0.06, 1.0) * CYL.hMax;
const volumeFromY = y => clamp(((y - CYL.yBot) / CYL.hMax) * V_MAX, V_MIN, V_MAX);
const tempToY = T => THM.yBot + clamp((T - T_MIN) / (T_MAX - T_MIN), 0, 1) * (THM.yTop - THM.yBot);
const yToTemp = y => clamp(T_MIN + ((y - THM.yBot) / (THM.yTop - THM.yBot)) * (T_MAX - T_MIN), T_MIN, T_MAX);

// Colore della trasformazione sul diagramma p-V e nelle formule
function procColor(scene, M) {
  if (scene === 'isothermal') return M.vec.vel;
  if (scene === 'isobaric') return M.vec.acc;
  if (scene === 'isochoric') return M.pos;
  return M.vec.tension; // adiabatica
}

// Colore termico della particella dal blu freddo (lenta) al rosso caldo (veloce)
function thermalColor(speedNorm, M, enabled) {
  if (!enabled) return M.dark ? '#58C4DD' : '#1f86ad';
  // speedNorm ~ 0.35 (freddo) .. 1.0 (300 K) .. 2.1 (molto caldo)
  const u = clamp((speedNorm - 0.35) / 1.55, 0, 1);
  const c0 = M.dark ? '#3B9EFF' : '#1668b3';
  const c1 = M.dark ? '#5CD0B3' : '#12876c';
  const c2 = M.dark ? '#F7C948' : '#c98a00';
  const c3 = M.dark ? '#FC6255' : '#d9443a';
  if (u < 0.36) return mixHex(c0, c1, u / 0.36);
  if (u < 0.68) return mixHex(c1, c2, (u - 0.36) / 0.32);
  return mixHex(c2, c3, (u - 0.68) / 0.32);
}

// Scala cromatica satura del termometro: blu → ciano → ambra → rosso vivo sopra 450 K
function tempScaleColor(T, M) {
  const cBlue = M.dark ? '#3B82F6' : '#1D4ED8';
  const cCyan = M.dark ? '#22D3EE' : '#0891B2';
  const cAmber = M.dark ? '#F59E0B' : '#D97706';
  const cRed = M.dark ? '#FF4D4D' : '#DC2626';
  if (T <= 240) return mixHex(cBlue, cCyan, clamp((T - T_MIN) / (240 - T_MIN), 0, 1));
  if (T <= 360) return mixHex(cCyan, cAmber, (T - 240) / 120);
  if (T <= 480) return mixHex(cAmber, cRed, (T - 360) / 120);
  return cRed;
}

// Formatta energia in mini-TeX (J o kJ)
function texJ(J, dec = 0) {
  if (Math.abs(J) >= 1000) return `${tn(J / 1000, 2)}\\ \\mathrm{kJ}`;
  return `${tn(J, dec)}\\ \\mathrm{J}`;
}

/* ================= Disegno 2D Manim ================= */

// Riempie la base termica (sotto il cilindro): rossa se Q > 0, blu se Q < 0, spenta se adiabatica/Q=0.
function drawThermalBase2D(P, M, cur, p, st, still, compact = false) {
  const { ctx } = P;
  const xL = CYL.cx - CYL.halfW - 0.16, xR = CYL.cx + CYL.halfW + 0.16;
  const yT = CYL.yBot - 0.05, yB = CYL.yBot - 0.30;
  const [sxL, syT] = P.S(xL, yT);
  const [sxR, syB] = P.S(xR, yB);
  const w = sxR - sxL, h = syB - syT;

  ctx.save();
  if (isAdiabatic(p)) {
    // Base termoisolante spessa con tratteggio diagonale
    ctx.fillStyle = M.dark ? '#23262f' : '#d8d2c4';
    ctx.strokeStyle = M.muted;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(sxL, syT, w, h, 4); else ctx.rect(sxL, syT, w, h);
    ctx.fill(); ctx.stroke();
    ctx.save();
    ctx.clip();
    ctx.strokeStyle = M.dark ? 'rgba(200,205,215,0.28)' : 'rgba(60,55,48,0.26)';
    ctx.lineWidth = 1.4;
    for (let x = sxL - h; x < sxR + h; x += 10) {
      ctx.beginPath(); ctx.moveTo(x, syB); ctx.lineTo(x + h, syT); ctx.stroke();
    }
    ctx.restore();
    tex(P, (sxL + sxR) / 2, syB + (compact ? 12 : 15), 'Q = 0\\ (\\text{isolato})', { size: compact ? 10.2 : 12.5, color: M.vec.tension, halo: M.bg });
    ctx.restore();
    return;
  }

  const qVal = cur.Q;
  const qNorm = clamp(Math.abs(qVal) / 1800, 0, 1);
  const hot = qVal > 8, cold = qVal < -8;
  const baseCol = hot ? mixHex(M.dark ? '#2c2426' : '#ded6c8', M.pos, 0.35 + 0.55 * qNorm)
    : cold ? mixHex(M.dark ? '#1f2633' : '#d4dde4', M.neg, 0.35 + 0.55 * qNorm)
      : (M.dark ? '#262932' : '#ddd7c9');

  ctx.fillStyle = baseCol;
  ctx.strokeStyle = hot ? M.pos : cold ? M.neg : M.muted;
  ctx.lineWidth = hot || cold ? 1.8 : 1.3;
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(sxL, syT, w, h, 4); else ctx.rect(sxL, syT, w, h);
  ctx.fill(); ctx.stroke();

  // Fiammelle / onde di calore animate se Q > 0, o cristalli di freddo se Q < 0
  if ((hot || cold) && !still) {
    const nFl = compact ? 5 : 7;
    const phase = st?.t ?? 0;
    for (let i = 0; i < nFl; i++) {
      const fx = sxL + (w * (i + 0.5)) / nFl;
      if (hot) {
        const fh = (5 + 6 * qNorm) * (0.78 + 0.22 * Math.sin(phase * 7 + i * 1.4));
        ctx.fillStyle = mixHex(M.pos, '#F7D060', 0.45);
        ctx.globalAlpha = 0.72;
        ctx.beginPath();
        ctx.moveTo(fx - 4.5, syT + 1);
        ctx.quadraticCurveTo(fx, syT - fh, fx + 4.5, syT + 1);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.strokeStyle = M.neg;
        ctx.lineWidth = 1.4;
        ctx.globalAlpha = 0.65;
        ctx.beginPath();
        ctx.moveTo(fx - 4, syT - 2);
        ctx.lineTo(fx, syT - 5 - 3 * qNorm);
        ctx.lineTo(fx + 4, syT - 2);
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  }

  const labelCol = hot ? M.pos : cold ? M.neg : M.muted;
  const qTxt = compact
    ? (hot ? 'Q > 0' : cold ? 'Q < 0' : '\\text{Sorgente}')
    : (hot ? `Q > 0\\ (\\text{assorbito})` : cold ? `Q < 0\\ (\\text{ceduto})` : '\\text{Sorgente termica}');
  tex(P, (sxL + sxR) / 2, syB + (compact ? 12 : 15), qTxt, { size: compact ? 10.6 : 12.2, color: labelCol, halo: M.bg });
  ctx.restore();
}

// Disegna il cilindro 2D, il gas, le particelle, il pistone e (in isocora) i fermi meccanici.
function drawCylinder2D(P, M, cur, p, st, ui, still, compact = false) {
  const { ctx } = P;
  const xL = CYL.cx - CYL.halfW, xR = CYL.cx + CYL.halfW;
  const yBot = CYL.yBot;
  const yTopMax = yBot + CYL.hMax + 0.16;
  const hCh = chamberH(cur.V);
  const yP = yBot + hCh;

  const [sxL, syBot] = P.S(xL, yBot);
  const [sxR, syTopMax] = P.S(xR, yTopMax);
  const [, syP] = P.S(xL, yP);
  const [, syPTop] = P.S(xL, yP + CYL.pistonH);
  const sxMid = (sxL + sxR) / 2;
  const cylW = sxR - sxL;

  // 1) Base termica sotto il cilindro
  drawThermalBase2D(P, M, cur, p, st, still, compact);

  // 2) Riempimento lieve del gas (tinta termica calibrata dalla temperatura T)
  const tNorm = clamp((cur.T - T_MIN) / (T_MAX - T_MIN), 0, 1);
  const gasTint = mixHex(M.neg, M.pos, tNorm);
  ctx.save();
  ctx.fillStyle = gasTint;
  ctx.globalAlpha = M.dark ? 0.08 + 0.08 * tNorm : 0.07 + 0.07 * tNorm;
  ctx.fillRect(sxL, syP, cylW, syBot - syP);
  ctx.restore();

  // 3) Tacche di volume lungo la parete interna sinistra (5, 10, 15, 20, 25, 30 L)
  ctx.save();
  ctx.strokeStyle = M.muted;
  ctx.lineWidth = 1;
  ctx.globalAlpha = 0.58;
  for (let v = 5; v <= V_MAX; v += 5) {
    const [, vy] = P.S(xL, yBot + chamberH(v));
    const major = v % 10 === 0;
    ctx.beginPath();
    ctx.moveTo(sxL, vy);
    ctx.lineTo(sxL + (major ? 7 : 4.5), vy);
    ctx.stroke();
    if (major) {
      ctx.globalAlpha = 0.76;
      ctx.fillStyle = M.muted;
      ctx.font = '9.5px -apple-system, system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(`${v} L`, sxL + 8, vy + 1.5);
      ctx.globalAlpha = 0.58;
    }
  }
  ctx.restore();

  // 4) Particelle termiche (tante e piccole: sfera monoatomica o manubrio biatomico compatto)
  const rMono = clamp(cylW * 0.017, 2.6, 3.3);
  const rAtom = clamp(rMono * 0.78, 2.0, 2.5);
  const halfBond = rAtom * 1.05;
  // Proiezione sul piano della stessa simulazione 3D: chi sembra girarsi prima del bordo ha toccato la parete curva davanti o dietro.
  const gas = st?.gas, di = p.gasType === 'di', nMol = gas ? countOf(p.n) : 0, vK = Math.sqrt(cur.T / 300);
  ctx.save();
  for (let i = 0; i < nMol; i++) {
    const [sx, sy] = P.S(CYL.cx + gas.x[i], yBot + heightOf(gas, i, hCh, di));
    const col = thermalColor(gas.sp[i] * vK, M, p.showSpeed);
    const depthAlpha = 0.56 + 0.44 * clamp((gas.z[i] / RCYL + 1) * 0.5, 0, 1);
    ctx.globalAlpha = depthAlpha;
    if (di) {
      const dx = gas.u[3 * i] * halfBond;
      const dy = -gas.u[3 * i + 1] * halfBond;
      if (M.dark) {
        ctx.fillStyle = col;
        ctx.globalAlpha = depthAlpha * 0.14;
        ctx.beginPath(); ctx.arc(sx, sy, rMono * 1.85, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = depthAlpha;
      }
      ctx.strokeStyle = col;
      ctx.lineWidth = Math.max(1.2, rAtom * 0.52);
      ctx.beginPath(); ctx.moveTo(sx - dx, sy - dy); ctx.lineTo(sx + dx, sy + dy); ctx.stroke();
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.arc(sx - dx, sy - dy, rAtom, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(sx + dx, sy + dy, rAtom, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.fillStyle = col;
      ctx.globalAlpha = depthAlpha * (M.dark ? 0.22 : 0.10);
      ctx.beginPath(); ctx.arc(sx, sy, rMono * (M.dark ? 1.85 : 1.55), 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = depthAlpha;
      ctx.beginPath(); ctx.arc(sx, sy, rMono, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.restore();

  // 5) Pareti del cilindro (spesse e tratteggiate in adiabatica!)
  ctx.save();
  if (isAdiabatic(p)) {
    const wallT = 9;
    ctx.fillStyle = M.dark ? '#23262f' : '#d8d2c4';
    ctx.strokeStyle = M.vec.tension;
    ctx.lineWidth = 1.6;
    ctx.fillRect(sxL - wallT, syTopMax, wallT, syBot - syTopMax + 4);
    ctx.fillRect(sxR, syTopMax, wallT, syBot - syTopMax + 4);
    // Tratteggio isolante
    ctx.strokeStyle = M.dark ? 'rgba(202,163,232,0.45)' : 'rgba(125,85,176,0.45)';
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
    // Bordo esterno isolante
    ctx.setLineDash([5, 4]);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(sxL - wallT, syTopMax); ctx.lineTo(sxL - wallT, syBot + 4);
    ctx.moveTo(sxR + wallT, syTopMax); ctx.lineTo(sxR + wallT, syBot + 4);
    ctx.stroke();
    ctx.setLineDash([]);
  } else {
    ctx.strokeStyle = M.dark ? '#d4dae4' : '#2d2b26';
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(sxL, syTopMax); ctx.lineTo(sxL, syBot);
    ctx.lineTo(sxR, syBot); ctx.lineTo(sxR, syTopMax);
    ctx.stroke();
  }
  ctx.restore();

  // 6) Pistone mobile + asta + maniglia trascinabile
  const [, syRodTop] = P.S(CYL.cx, yP + CYL.pistonH + CYL.rodH);
  const locked = isIsochoric(p);
  const hovPiston = !locked && (hoverHit?.kind === 'piston' || ui?.active === 'piston');

  ctx.save();
  // Asta verticale
  ctx.strokeStyle = M.dark ? '#c7ced9' : '#3d3a33';
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(sxMid, syPTop); ctx.lineTo(sxMid, syRodTop); ctx.stroke();

  // Disco pistone
  ctx.fillStyle = M.dark ? '#3d4352' : '#cfc7b5';
  ctx.strokeStyle = hovPiston ? M.sel : (locked ? M.pos : (M.dark ? '#e2e8f0' : '#2d2b26'));
  ctx.lineWidth = hovPiston ? 2.6 : 1.9;
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(sxL + 2, syPTop, cylW - 4, syP - syPTop, 3);
  else ctx.rect(sxL + 2, syPTop, cylW - 4, syP - syPTop);
  ctx.fill(); ctx.stroke();

  // Guarnizioni laterali del pistone
  ctx.fillStyle = M.dark ? '#64748b' : '#78716c';
  ctx.fillRect(sxL + 2, syPTop + 4, 4, Math.max(4, syP - syPTop - 8));
  ctx.fillRect(sxR - 6, syPTop + 4, 4, Math.max(4, syP - syPTop - 8));

  // Maniglia T-bar in cima all'asta (se trascinabile)
  const handleW = compact ? clamp(cylW * 0.50, 26, 38) : 46;
  if (!locked) {
    ctx.strokeStyle = hovPiston ? M.sel : (M.dark ? '#e2e8f0' : '#2d2b26');
    ctx.lineWidth = hovPiston ? 4.2 : 3.4;
    ctx.beginPath(); ctx.moveTo(sxMid - handleW / 2, syRodTop); ctx.lineTo(sxMid + handleW / 2, syRodTop); ctx.stroke();

    // Freccine su/giù per invitare al trascinamento
    ctx.fillStyle = hovPiston ? M.sel : M.muted;
    ctx.globalAlpha = hovPiston ? 1 : 0.72;
    const arX = sxMid + handleW / 2 + (compact ? 9 : 12);
    ctx.beginPath(); ctx.moveTo(arX, syRodTop - 10); ctx.lineTo(arX - 4, syRodTop - 4); ctx.lineTo(arX + 4, syRodTop - 4); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(arX, syRodTop + 10); ctx.lineTo(arX - 4, syRodTop + 4); ctx.lineTo(arX + 4, syRodTop + 4); ctx.closePath(); ctx.fill();
    ctx.globalAlpha = 1;
  } else {
    // Tappo fisso + due perni meccanici di blocco laterali
    ctx.fillStyle = M.pos;
    ctx.fillRect(sxMid - 14, syRodTop - 3, 28, 6);
    for (const [side, wx] of [[-1, sxL], [1, sxR]]) {
      // Fermi meccanici triangolari/a perno sopra e sotto il pistone
      ctx.fillStyle = M.pos;
      ctx.strokeStyle = M.dark ? '#111' : '#fff';
      ctx.lineWidth = 1.2;
      for (const py of [syPTop - 6, syP + 6]) {
        ctx.beginPath();
        ctx.moveTo(wx + side * 14, py - 5);
        ctx.lineTo(wx - side * 11, py);
        ctx.lineTo(wx + side * 14, py + 5);
        ctx.closePath();
        ctx.fill(); ctx.stroke();
      }
    }
    if (!compact) {
      tex(P, sxR + 18, (syPTop + syP) / 2, '\\text{bloccato}', { size: 11.5, color: M.pos, align: 'left', halo: M.bg });
    } else {
      tex(P, sxMid, syPTop - 12, '\\text{bloccato}', { size: 10.2, color: M.pos, halo: M.bg });
    }
  }
  ctx.restore();

  // In Isobara: 3 pesetti Manim appoggiati sopra il pistone (mostrano visivamente perché p = cost)
  if (p.scene === 'isobaric') {
    const ww = clamp(cylW * 0.21, 15, 25);
    const wh = clamp(ww * 0.62, 10, 15);
    const wFill = mixHex(M.vec.acc, M.dark ? '#94a3b8' : '#78716c', 0.28);
    const wEdge = M.dark ? '#f6d57a' : '#854d0e';
    ctx.save();
    ctx.fillStyle = wFill;
    ctx.strokeStyle = wEdge;
    ctx.lineWidth = 1.4;
    // Due pesetti laterali a trapezio con maniglietta ad arco
    for (const side of [-1, 1]) {
      const cxW = sxMid + side * (ww * 0.72 + 5);
      const topW = ww * 0.76, botW = ww;
      ctx.beginPath();
      ctx.moveTo(cxW - botW / 2, syPTop - 0.5);
      ctx.lineTo(cxW - topW / 2, syPTop - wh);
      ctx.lineTo(cxW + topW / 2, syPTop - wh);
      ctx.lineTo(cxW + botW / 2, syPTop - 0.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Maniglietta superiore
      ctx.beginPath();
      ctx.arc(cxW, syPTop - wh - 2.2, Math.max(2.4, ww * 0.14), Math.PI, 0);
      ctx.stroke();
    }
    // Terzo pesetto centrale (collarino attorno all'asta)
    const cw = clamp(cylW * 0.18, 14, 22), ch = clamp(wh * 0.58, 6, 9);
    ctx.fillStyle = mixHex(M.vec.acc, M.dark ? '#e2e8f0' : '#a8a29e', 0.20);
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(sxMid - cw / 2, syPTop - ch - 0.5, cw, ch, 2);
    else ctx.rect(sxMid - cw / 2, syPTop - ch - 0.5, cw, ch);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // Hit-box generoso (≥ 44 px!) sul pistone e sull'asta
  if (!locked) {
    const hitTop = Math.min(syRodTop - 18, syPTop - 12);
    const hitBot = Math.max(syP + 12, hitTop + 44);
    pistonHit2D = { x: sxL - 8, y: hitTop, w: cylW + 16, h: hitBot - hitTop };
  } else {
    pistonHit2D = null;
  }

  // 7) Pressione p del gas: 2–3 frecce corte verso l'alto sotto la faccia inferiore del pistone
  const chHpx = Math.max(0, syBot - syP);
  const pLen = clamp(14 + (cur.p / 500) * 20, 12, Math.max(12, Math.min(34, chHpx - 18)));
  const fColor = M.vec.weight;
  // Mantiene frecce ed etichetta p sempre a destra della tacca interna «20 L» anche a zoom ridotto («✦ Dimostra»)
  const tickSafeL = sxL + 36;
  const arrowL = Math.max(tickSafeL + 6, sxMid - clamp(cylW * 0.22, 16, 36));
  const arrowR = sxR - clamp(cylW * 0.16, 12, 24);
  const arrowXs = (arrowR - arrowL >= 36)
    ? [arrowL, (arrowL + arrowR) * 0.5, arrowR]
    : [Math.min(sxR - 28, Math.max(tickSafeL + 4, sxMid)), sxR - 12];
  const yHead = syP + 4;
  const yTail = Math.min(syBot - 3, yHead + pLen);
  if (yTail - yHead >= 8) {
    for (const ax of arrowXs) {
      arrowS(ctx, ax, yTail, ax, yHead, fColor, {
        width: 2.2,
        tip: clamp((yTail - yHead) * 0.44, 6, 9),
        halo: M.bg,
        glow: !still,
      });
    }
  }
  const pLblX = (arrowXs[0] + arrowXs[arrowXs.length - 1]) * 0.5;
  if (yTail + 18 <= syBot) {
    tex(P, pLblX, yTail + 10, 'p', { size: compact ? 11.5 : 13.5, color: fColor, halo: M.bg });
  } else if (!compact) {
    tex(P, sxR + 12, syP + Math.max(4, chHpx * 0.5), 'p', { size: 13, color: fColor, align: 'left', halo: M.bg });
  }

  // Etichetta volume dal vivo sopra il cilindro (su mobile sopra il bordo alto del cilindro per non toccare T del termometro)
  const vLblY = compact ? Math.min(syRodTop, syTopMax) - 11 : syRodTop - 18;
  tex(P, sxMid, vLblY, `V = ${tn(cur.V, 1)}\\ \\mathrm{L}`, { size: compact ? 11.2 : 14, color: M.text, halo: M.bg });
}

// Termometro verticale con scala K / °C, gradiente saturo e maniglia trascinabile in modalità isocora.
function drawThermometer2D(P, M, cur, p, ui, compact = false) {
  const { ctx } = P;
  const [sx, syBot] = P.S(THM.x, THM.yBot);
  const [, syTop] = P.S(THM.x, THM.yTop);
  const H = syBot - syTop;
  const [, syVal] = P.S(THM.x, tempToY(cur.T));
  const col = tempScaleColor(cur.T, M);
  const bulbR = compact ? 8.5 : 11.5;
  const tubeW = compact ? 7.5 : 9.5;
  const canDrag = isIsochoric(p);
  const hov = canDrag && (hoverHit?.kind === 'thermo' || ui?.active === 'thermo');

  ctx.save();
  // Tubo esterno
  ctx.fillStyle = M.dark ? 'rgba(255,255,255,0.06)' : 'rgba(35,33,28,0.06)';
  ctx.strokeStyle = hov ? M.sel : (M.dark ? '#cbd5e1' : '#3a372f');
  ctx.lineWidth = hov ? 2.2 : 1.5;
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(sx - tubeW / 2, syTop, tubeW, H + 4, 4.8);
  else ctx.rect(sx - tubeW / 2, syTop, tubeW, H + 4);
  ctx.fill(); ctx.stroke();

  // Gradiente cromatico saturo lungo la colonnina (blu → ciano → ambra → rosso vivo sopra 450 K)
  const colGrad = ctx.createLinearGradient(0, syBot + 8, 0, syTop);
  const stops = [
    [T_MIN, tempScaleColor(T_MIN, M)],
    [240, tempScaleColor(240, M)],
    [360, tempScaleColor(360, M)],
    [480, tempScaleColor(480, M)],
    [T_MAX, tempScaleColor(T_MAX, M)],
  ];
  for (const [tk, sc] of stops) {
    colGrad.addColorStop(clamp((tk - T_MIN) / (T_MAX - T_MIN), 0, 1), sc);
  }
  ctx.fillStyle = colGrad;
  const colH = Math.max(4, syBot - syVal + 4);
  ctx.fillRect(sx - tubeW / 2 + 2, syVal, tubeW - 4, colH);

  // Bulbo inferiore con leggero alone e riflesso speculare
  if (M.dark) {
    ctx.fillStyle = col;
    ctx.globalAlpha = 0.20;
    ctx.beginPath(); ctx.arc(sx, syBot + 8, bulbR + 5, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
  }
  ctx.beginPath(); ctx.arc(sx, syBot + 8, bulbR, 0, Math.PI * 2);
  ctx.fillStyle = col; ctx.fill();
  ctx.strokeStyle = hov ? M.sel : (M.dark ? '#cbd5e1' : '#3a372f');
  ctx.lineWidth = 1.6; ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.36)';
  ctx.beginPath(); ctx.arc(sx - bulbR * 0.32, syBot + 8 - bulbR * 0.32, 3.0, 0, Math.PI * 2); ctx.fill();

  // Tacche T (200, 400, 600, 800 K)
  ctx.fillStyle = M.muted;
  ctx.strokeStyle = M.muted;
  ctx.font = '10px -apple-system, system-ui, sans-serif';
  ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
  for (let tk = 200; tk <= 800; tk += 200) {
    const [, ty] = P.S(THM.x, tempToY(tk));
    ctx.beginPath(); ctx.moveTo(sx - tubeW / 2 - 5, ty); ctx.lineTo(sx - tubeW / 2, ty); ctx.stroke();
    ctx.fillText(`${tk}`, sx - tubeW / 2 - 7, ty);
  }

  // Cursore trascinabile in isocora
  if (canDrag) {
    ctx.fillStyle = hov ? M.sel : M.bg;
    ctx.strokeStyle = hov ? M.sel : col;
    ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.arc(sx, syVal, 8.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = col;
    ctx.beginPath(); ctx.arc(sx, syVal, 3.8, 0, Math.PI * 2); ctx.fill();
    thermoHit2D = { x: sx - 24, y: syTop - 16, w: 48, h: H + 48 };
  } else {
    thermoHit2D = null;
  }
  ctx.restore();

  // Il valore resta sotto il pannello dei cursori anche quando la scena sale (lezione).
  const dock = compact ? null : topPanel('keyParams', P.cam);
  const yT = dock && dock.right > sx - 30 && dock.bottom < syTop ? Math.max(syTop - 18, dock.bottom + 11) : syTop - (compact ? 14 : 18);
  tex(P, compact ? sx + 10 : sx, yT, `T = ${tn(cur.T, 0)}\\ \\mathrm{K}`, { size: compact ? 10.0 : 13.5, align: compact ? 'right' : 'center', color: col, halo: M.bg });
  if (!compact) {
    tex(P, sx, syBot + 31, `(${tn(toC(cur.T), 0)}^\\circ\\mathrm{C})`, { size: 11.5, color: M.muted, halo: M.bg });
  } else {
    tex(P, sx, syBot + 24, `${tn(toC(cur.T), 0)}^\\circ\\mathrm{C}`, { size: 9.6, color: M.muted, halo: M.bg });
  }
}

// Mini manometro analogico collegato al fianco destro del cilindro.
function drawManometer2D(P, M, cur, compact = false) {
  const { ctx } = P;
  const xConn = CYL.cx + CYL.halfW;
  const yConn = CYL.yBot + 0.35;
  const xG = compact ? -0.78 : -0.82, yG = -0.82;
  const [sxC, syC] = P.S(xConn, yConn);
  const [sxG, syG] = P.S(xG, yG);
  const rPx = compact ? clamp(P.cam.scale * 0.50, 20, 26) : clamp(P.cam.scale * 0.46, 26, 36);

  const pScale = [800, 1500, 3000, 6000, 12000].find(x => cur.p <= x * 0.94) ?? 24000;   // la lancetta non va mai oltre il fondo scala
  const u = clamp(cur.p / pScale, 0, 1);
  const aStart = 0.78 * Math.PI, aEnd = 2.22 * Math.PI;
  const aNed = aStart + (aEnd - aStart) * u;
  const arcCol = u < 0.5
    ? mixHex(M.vec.vel, M.vec.acc, u * 2)
    : mixHex(M.vec.acc, M.vec.weight, (u - 0.5) * 2);

  ctx.save();
  // Tubo di collegamento
  ctx.strokeStyle = M.dark ? '#94a3b8' : '#57534e';
  ctx.lineWidth = 3.2;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(sxC, syC);
  ctx.lineTo(sxG, syC);
  ctx.lineTo(sxG, syG);
  ctx.stroke();

  // Quadrante
  ctx.fillStyle = M.dark ? 'rgba(18,20,26,0.95)' : 'rgba(255,253,248,0.96)';
  ctx.strokeStyle = M.dark ? 'rgba(255,255,255,0.22)' : 'rgba(35,33,28,0.25)';
  ctx.lineWidth = 1.8;
  ctx.beginPath(); ctx.arc(sxG, syG, rPx, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

  // Arco di sfondo (fondo scala)
  ctx.strokeStyle = M.dark ? 'rgba(255,255,255,0.16)' : 'rgba(35,33,28,0.14)';
  ctx.lineWidth = 4.6;
  ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(sxG, syG, rPx * 0.76, aStart, aEnd); ctx.stroke();

  // Arco colorato dinamico lungo la corsa dell'ago
  if (u > 0.01) {
    ctx.strokeStyle = arcCol;
    ctx.lineWidth = 4.8;
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(sxG, syG, rPx * 0.76, aStart, aNed); ctx.stroke();
  }

  // Tacche principali (pari) e secondarie (dispari) + riferimenti numerici min/mid/max
  for (let i = 0; i <= 8; i++) {
    const a = aStart + (aEnd - aStart) * (i / 8);
    const major = i % 2 === 0;
    ctx.strokeStyle = major ? (M.dark ? '#e2e8f0' : '#3a372f') : M.muted;
    ctx.lineWidth = major ? 1.5 : 0.9;
    ctx.beginPath();
    ctx.moveTo(sxG + Math.cos(a) * rPx * (major ? 0.59 : 0.65), syG + Math.sin(a) * rPx * (major ? 0.59 : 0.65));
    ctx.lineTo(sxG + Math.cos(a) * rPx * 0.80, syG + Math.sin(a) * rPx * 0.80);
    ctx.stroke();
  }
  if (!compact || rPx >= 24) {
    ctx.fillStyle = M.muted;
    ctx.font = '8px -apple-system, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const [frac, lbl] of [[0, '0'], [0.5, `${pScale / 2}`], [1, `${pScale}`]]) {
      const a = aStart + (aEnd - aStart) * frac;
      ctx.fillText(lbl, sxG + Math.cos(a) * rPx * 0.42, syG + Math.sin(a) * rPx * 0.42);
    }
  }

  // Lancetta nitida
  ctx.strokeStyle = M.dark ? '#f8fafc' : '#1f1e1a';
  ctx.lineWidth = 2.4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(sxG - Math.cos(aNed) * rPx * 0.14, syG - Math.sin(aNed) * rPx * 0.14);
  ctx.lineTo(sxG + Math.cos(aNed) * rPx * 0.65, syG + Math.sin(aNed) * rPx * 0.65);
  ctx.stroke();
  ctx.fillStyle = arcCol;
  ctx.strokeStyle = M.bg;
  ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.arc(sxG, syG, 3.6, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.restore();

  tex(P, sxG, syG + rPx + (compact ? 11 : 13), `${tn(cur.p, cur.p >= 100 ? 0 : 1)}\\ \\mathrm{kPa}`, { size: compact ? 10.2 : 12.2, color: M.vec.weight, halo: M.bg });
  if (!compact) {
    tex(P, sxG, syG + rPx + 27, `${tn(cur.p / KPA_PER_ATM, 2)}\\ \\mathrm{atm}`, { size: 10.8, color: M.muted, halo: M.bg });
  }
}

// Disegna il Piano di Clapeyron (p-V) in un rettangolo schermo [lx, rx] × [ty, by].
function drawPVChart(P, M, cur, p, rect, { card = false, compact = false } = {}) {
  const { ctx } = P;
  const { lx, rx, ty, by } = rect;
  const W = rx - lx, H = by - ty;
  if (W < 95 || H < 80) return;

  const A = stateA(p), B = stateB(p);
  const { vMin, vMax, pMin, pMax } = pvBounds(p, cur);
  const sx = v => lx + ((v - vMin) / (vMax - vMin)) * W;
  const sy = pr => by - ((pr - pMin) / (pMax - pMin)) * H;

  ctx.save();
  if (card) {
    ctx.fillStyle = M.dark ? 'rgba(13,15,20,0.90)' : 'rgba(250,247,240,0.94)';
    ctx.strokeStyle = M.dark ? 'rgba(255,255,255,0.13)' : 'rgba(35,33,28,0.14)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(lx - 46, ty - 30, W + 64, H + 70, 12);
    else ctx.rect(lx - 46, ty - 30, W + 64, H + 70);
    ctx.fill(); ctx.stroke();
  }

  // Area griglia discreta del piano p-V
  const vStep = niceStep((vMax - vMin) / 5);
  const pStep = niceStep((pMax - pMin) / 4);
  ctx.strokeStyle = M.plane;
  ctx.globalAlpha = M.dark ? 0.28 : 0.20;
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

  // Clip interno al quadrante per isoterme e curve
  ctx.save();
  ctx.beginPath(); ctx.rect(lx, ty, W, H); ctx.clip();

  // 1) Famiglia sfoltita e leggibile di isoterme di riferimento tratteggiate
  if (p.showIsotherms) {
    const Trefs = [200, 300, 450, 650];
    ctx.setLineDash([4, 4]);
    ctx.lineWidth = 1.15;
    let lastLabY = -Infinity;
    for (const Tr of Trefs) {
      ctx.strokeStyle = M.dark ? '#94a3b8' : M.muted;
      ctx.globalAlpha = M.dark ? 0.38 : 0.30;
      ctx.beginPath();
      let started = false;
      for (let i = 0; i <= 60; i++) {
        const v = V_MIN * 0.4 + ((vMax - V_MIN * 0.4) * i) / 60;
        const pr = (p.n * R_GAS * Tr) / v;
        const x = sx(v), y = sy(pr);
        if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y);
      }
      ctx.stroke();
      // Etichetta ben spaziata della temperatura dell'isoterma
      const vLab = vMax * 0.90;
      const pLab = (p.n * R_GAS * Tr) / vLab;
      const yLab = sy(pLab) - 3;
      if (pLab > pMax * 0.08 && pLab < pMax * 0.89 && Math.abs(yLab - lastLabY) >= 18) {
        ctx.globalAlpha = M.dark ? 0.72 : 0.62;
        ctx.fillStyle = M.dark ? '#cbd5e1' : M.muted;
        ctx.font = '10px -apple-system, system-ui, sans-serif';
        ctx.textAlign = 'right'; ctx.textBaseline = 'bottom';
        ctx.fillText(`${Tr} K`, sx(vLab) + 6, yLab);
        lastLabY = yLab;
      }
    }
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
  }

  // 2) Curva bersaglio fantasma (A → B) se ancora in viaggio
  const curveFull = sampleCurve(p, B.V, B.T, 68);
  const colProc = procColor(p.scene, M);
  ctx.strokeStyle = colProc;
  ctx.globalAlpha = 0.30;
  ctx.lineWidth = 1.8;
  ctx.setLineDash([5, 5]);
  ctx.beginPath();
  curveFull.forEach((pt, i) => (i ? ctx.lineTo(sx(pt.V), sy(pt.p)) : ctx.moveTo(sx(pt.V), sy(pt.p))));
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.globalAlpha = 1;

  // 3) Curva tracciata live (A → stato attuale) + Area del lavoro W ombreggiata!
  const curveCur = sampleCurve(p, cur.V, cur.T, 64);
  if (p.scene !== 'isochoric' && Math.abs(cur.V - A.V) > 0.03) {
    const wPos = cur.W >= 0;
    const wCol = wPos ? M.vec.normal : M.vec.friction;
    ctx.fillStyle = wCol;
    ctx.globalAlpha = M.dark ? 0.25 : 0.20;
    ctx.beginPath();
    ctx.moveTo(sx(A.V), sy(0));
    for (const pt of curveCur) ctx.lineTo(sx(pt.V), sy(pt.p));
    ctx.lineTo(sx(cur.V), sy(0));
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 1;

    // Etichetta W centrata sotto la curva
    const vMid = (A.V + cur.V) * 0.5;
    const pMid = curveCur[Math.floor(curveCur.length / 2)].p;
    if (Math.abs(sx(cur.V) - sx(A.V)) > 48 && sy(0) - sy(pMid) > 26) {
      tex(P, sx(vMid), (sy(0) + sy(pMid)) * 0.52, p.showEnergy && !compact ? 'W' : `W=${texJ(cur.W, 0)}`, { size: 12.2, color: wCol, halo: M.bg });
    }
  }

  // Curva viva spessa
  ctx.strokeStyle = colProc;
  ctx.lineWidth = 3.0;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  curveCur.forEach((pt, i) => (i ? ctx.lineTo(sx(pt.V), sy(pt.p)) : ctx.moveTo(sx(pt.V), sy(pt.p))));
  ctx.stroke();

  // Freccia vettoriale nitida di verso a metà del tratto percorso A → stato
  if (curveCur.length >= 4) {
    const mid = Math.floor(curveCur.length * 0.52);
    const pt0 = curveCur[Math.max(0, mid - 2)];
    const pt1 = curveCur[Math.min(curveCur.length - 1, mid + 2)];
    const ax0 = sx(pt0.V), ay0 = sy(pt0.p);
    const ax1 = sx(pt1.V), ay1 = sy(pt1.p);
    const segLen = Math.hypot(ax1 - ax0, ay1 - ay0);
    const totalPx = Math.hypot(sx(cur.V) - sx(A.V), sy(cur.p) - sy(A.p));
    if (totalPx > 26 && segLen > 0.5) {
      const ux = (ax1 - ax0) / segLen, uy = (ay1 - ay0) / segLen;
      const nx = -uy, ny = ux;
      const xm = (ax0 + ax1) * 0.5 + ux * 1.5;
      const ym = (ay0 + ay1) * 0.5 + uy * 1.5;
      const tip = 9.5, wing = 5.4;
      ctx.fillStyle = colProc;
      ctx.strokeStyle = M.bg;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(xm + ux * tip * 0.58, ym + uy * tip * 0.58);
      ctx.lineTo(xm - ux * tip * 0.58 + nx * wing, ym - uy * tip * 0.58 + ny * wing);
      ctx.lineTo(xm - ux * tip * 0.25, ym - uy * tip * 0.25);
      ctx.lineTo(xm - ux * tip * 0.58 - nx * wing, ym - uy * tip * 0.58 - ny * wing);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  }

  // Proiezioni tratteggiate dei punti A e corrente
  ctx.setLineDash([3, 4]);
  ctx.lineWidth = 1.1;
  ctx.strokeStyle = M.muted;
  ctx.globalAlpha = 0.65;
  ctx.beginPath();
  ctx.moveTo(sx(A.V), sy(A.p)); ctx.lineTo(sx(A.V), by);
  ctx.moveTo(sx(A.V), sy(A.p)); ctx.lineTo(lx, sy(A.p));
  ctx.moveTo(sx(cur.V), sy(cur.p)); ctx.lineTo(sx(cur.V), by);
  ctx.moveTo(sx(cur.V), sy(cur.p)); ctx.lineTo(lx, sy(cur.p));
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.globalAlpha = 1;

  ctx.restore(); // fine clip interno

  // Assi cartesiani del piano di Clapeyron (p-V)
  ctx.strokeStyle = M.axis;
  ctx.lineWidth = 1.7;
  ctx.beginPath();
  ctx.moveTo(lx, ty - 6); ctx.lineTo(lx, by); ctx.lineTo(rx + 6, by);
  ctx.stroke();
  // Punte degli assi
  ctx.fillStyle = M.axis;
  ctx.beginPath(); ctx.moveTo(lx, ty - 11); ctx.lineTo(lx - 4, ty - 2); ctx.lineTo(lx + 4, ty - 2); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(rx + 11, by); ctx.lineTo(rx + 2, by - 4); ctx.lineTo(rx + 2, by + 4); ctx.closePath(); ctx.fill();

  // Tacche e numeri sugli assi
  ctx.lineWidth = 1.1;
  ctx.fillStyle = M.muted;
  ctx.font = '10.5px -apple-system, system-ui, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'top';
  for (let v = 0; v <= vMax; v += vStep) {
    const x = sx(v);
    ctx.beginPath(); ctx.moveTo(x, by); ctx.lineTo(x, by + 4); ctx.stroke();
    if (v > 0) ctx.fillText(`${fmt(v, 0)}`, x, by + 6);
  }
  ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
  for (let pr = 0; pr <= pMax; pr += pStep) {
    const y = sy(pr);
    ctx.beginPath(); ctx.moveTo(lx - 4, y); ctx.lineTo(lx, y); ctx.stroke();
    if (pr > 0) ctx.fillText(`${fmt(pr, 0)}`, lx - 6, y);
  }

  // Titoli assi in Computer Modern (V (L) ben distanziato dal tick finale «30»)
  tex(P, rx + 4, by + (compact ? 22 : 29), 'V\\ (\\mathrm{L})', { size: compact ? 10.8 : 13, color: M.text, align: 'right', halo: M.bg });
  tex(P, lx + (compact ? 6 : 8), ty - (compact ? 11 : 14), 'p\\ (\\mathrm{kPa})', { size: compact ? 10.8 : 13, color: M.text, align: 'left', halo: M.bg });

  // Nome della trasformazione in alto a destra nel grafico
  const sName = { isothermal: '\\text{Isoterma}', isobaric: '\\text{Isobara}', isochoric: '\\text{Isocora}', adiabatic: '\\text{Adiabatica}' }[p.scene];
  tex(P, rx, ty - (compact ? 11 : 14), sName, { size: compact ? 10.8 : 13, color: colProc, align: 'right', halo: M.bg });

  // Punto target B vuoto (se non ci siamo ancora arrivati)
  if (Math.hypot(sx(B.V) - sx(cur.V), sy(B.p) - sy(cur.p)) > 10) {
    ctx.fillStyle = M.bg;
    ctx.strokeStyle = colProc;
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(sx(B.V), sy(B.p), 5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    tex(P, sx(B.V) + 9, sy(B.p) - 9, 'B', { size: 12.5, color: colProc, align: 'left', halo: M.bg, alpha: 0.72 });
  }

  // Punto iniziale A
  ctx.fillStyle = M.bg;
  ctx.strokeStyle = M.text;
  ctx.lineWidth = 2.2;
  ctx.beginPath(); ctx.arc(sx(A.V), sy(A.p), 4.8, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  tex(P, sx(A.V) - 8, sy(A.p) - 12, 'A', { size: 13, color: M.text, align: 'right', halo: M.bg });

  // Punto corrente (B in movimento)
  ctx.fillStyle = colProc;
  ctx.strokeStyle = M.bg;
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(sx(cur.V), sy(cur.p), 5.8, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

  ctx.restore();
}

// Calcola rettangolo sicuro per la card 1° PRINCIPIO evitando collisioni con «✎ Annota» (#inkDock).
function safeEnergyRect(P, desiredY, preferredCenterX, maxW) {
  const h = 84;
  const pad = P.cam.padFn?.() ?? { top: 76, right: 24, bottom: 124, left: 24 };
  let leftBound = Math.max(12, pad.left - 8);
  const rightBound = Math.min(P.cam.w - 12, P.cam.w - pad.right + 8);
  let y0 = desiredY;

  const inkEl = document.getElementById('inkDock');
  if (inkEl && !document.body.classList.contains('deriving')) {
    const r = inkEl.getBoundingClientRect();
    if (r.width > 0 && r.height > 0 && y0 + h > r.top - 6 && y0 < r.bottom + 6) {
      if (rightBound - (r.right + 12) >= 310) {
        leftBound = Math.max(leftBound, r.right + 12);
      } else {
        y0 = Math.max(pad.top + 8, r.top - h - 10);
      }
    }
  }
  const availW = Math.max(280, rightBound - leftBound);
  const w = Math.min(clamp(maxW, 300, 560), availW);
  const cx = clamp(preferredCenterX, leftBound + w / 2, rightBound - w / 2);
  return { x0: cx - w / 2, y0, w, h, cx };
}

// Card di bilancio energetico del 1° Principio: ΔU = Q − W (barre spesse, zero marcato, scala comune).
function drawEnergyBars(P, M, cur, yTopPx, xCenterPx, maxW, compact = false, bare = false) {
  const { ctx } = P;
  const { x0, y0, w, h: baseH } = safeEnergyRect(P, yTopPx, xCenterPx, maxW);
  const h = compact ? 70 : baseH;

  ctx.save();
  ctx.fillStyle = M.dark ? 'rgba(18,20,26,0.90)' : 'rgba(255,253,248,0.94)';
  ctx.strokeStyle = M.dark ? 'rgba(255,255,255,0.13)' : 'rgba(35,33,28,0.14)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x0, y0, w, h, 12); else ctx.rect(x0, y0, w, h);
  if (!bare) { ctx.fill(); ctx.stroke(); }   // sul modello in 3D niente riquadro

  const rawMax = Math.max(500, Math.abs(cur.Q), Math.abs(cur.dU), Math.abs(cur.W));
  const scaleMax = rawMax < 5000
    ? Math.max(1000, Math.ceil((rawMax * 1.10) / 500) * 500)
    : niceStep(rawMax * 1.10);
  const scaleLbl = scaleMax % 1000 === 0
    ? `±${scaleMax / 1000} kJ`
    : `±${fmt(scaleMax / 1000, 1)} kJ`;

  // Intestazione: titolo, scala comune e relazione del 1° Principio
  ctx.fillStyle = M.muted;
  ctx.font = compact ? '600 9.5px -apple-system, system-ui, sans-serif' : '600 10.5px -apple-system, system-ui, sans-serif';
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillText('1° PRINCIPIO', x0 + 12, y0 + (compact ? 12 : 14));
  if (w >= 340 && !compact) {
    ctx.textAlign = 'center';
    ctx.font = '500 10px -apple-system, system-ui, sans-serif';
    ctx.fillText(`scala ${scaleLbl}`, x0 + w * 0.50, y0 + 14);
  }
  tex(P, x0 + w - 12, y0 + (compact ? 12 : 14), '\\Delta U = Q - W', { size: compact ? 11.0 : 12.6, color: M.text, align: 'right' });

  // Sottile divisorio orizzontale
  ctx.strokeStyle = M.dark ? 'rgba(255,255,255,0.08)' : 'rgba(35,33,28,0.08)';
  ctx.lineWidth = 1;
  const divY = y0 + (compact ? 22 : 25);
  ctx.beginPath(); ctx.moveTo(x0 + 10, divY); ctx.lineTo(x0 + w - 10, divY); ctx.stroke();

  const items = [
    ['Q', cur.Q, cur.Q >= 0 ? M.pos : M.neg],
    ['\\Delta U', cur.dU, M.vec.vel],
    ['W', cur.W, cur.W >= 0 ? M.vec.normal : M.vec.friction],
  ];

  const colW = (w - 24) / 3;
  const barY = y0 + (compact ? 37 : 44);
  const barH = compact ? 11 : 14;
  for (let i = 0; i < 3; i++) {
    const [sym, val, col] = items[i];
    const cx = x0 + 12 + colW * i + colW / 2;
    const halfBar = colW * 0.40;

    // Binario di scala comune
    ctx.fillStyle = M.dark ? 'rgba(255,255,255,0.06)' : 'rgba(35,33,28,0.06)';
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(cx - halfBar, barY - barH / 2, halfBar * 2, barH, 4);
    else ctx.rect(cx - halfBar, barY - barH / 2, halfBar * 2, barH);
    ctx.fill();

    // Tacche di fondo scala (− / +)
    ctx.strokeStyle = M.muted;
    ctx.globalAlpha = 0.35;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx - halfBar, barY - barH / 2 - 2); ctx.lineTo(cx - halfBar, barY + barH / 2 + 2);
    ctx.moveTo(cx + halfBar, barY - barH / 2 - 2); ctx.lineTo(cx + halfBar, barY + barH / 2 + 2);
    ctx.stroke();
    ctx.globalAlpha = 1;

    // Barra solida spessa con segno (destra = +, sinistra = −)
    const frac = clamp(val / scaleMax, -1, 1);
    const bw = Math.abs(frac) * halfBar;
    if (bw > 1.2) {
      ctx.fillStyle = col;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(val >= 0 ? cx : cx - bw, barY - barH / 2, bw, barH, 3.5);
      else ctx.rect(val >= 0 ? cx : cx - bw, barY - barH / 2, bw, barH);
      ctx.fill();
    }

    // Tacca dello zero ben marcata
    ctx.strokeStyle = M.text;
    ctx.globalAlpha = 0.85;
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.moveTo(cx, barY - barH / 2 - 4);
    ctx.lineTo(cx, barY + barH / 2 + 4);
    ctx.stroke();
    ctx.globalAlpha = 1;

    // Valore in Computer Modern con segno evidente (+ / −)
    const sgn = val > 0.5 ? '+' : val < -0.5 ? '−' : '';
    const vTxt = Math.abs(val) <= 0.5 ? '0\\ \\mathrm{J}' : `${sgn}${texJ(Math.abs(val), 0)}`;
    tex(P, cx, y0 + (compact ? 57 : 68), `${sym} = ${vTxt}`, { size: compact ? 10.4 : 12, color: Math.abs(val) > 0.5 ? col : M.muted });
  }
  ctx.restore();
}

/* ================= Modello pieno in 3D ================= */

const YB = CYL.yBot, FLOOR = YB - 0.25;
const TH3 = { x: -2.02, y0: YB + 0.12, y1: YB + 2.30 };   // termometro: ascissa dall'asse del cilindro, quote di T_MIN e T_MAX
const GA3 = { x: 1.86, y: YB + 0.82, r: 0.42 };                    // manometro
const ROD = 0.86, PIST = 0.20, LOAD = 0.60;                        // asta, spessore del pistone, altezza della zavorra a fondo scala
const temp3Y = T => TH3.y0 + clamp((T - T_MIN) / (T_MAX - T_MIN), 0, 1) * (TH3.y1 - TH3.y0);

// Colori delle molecole: una tabella per tema, così a ogni fotogramma non si creano stringhe.
const luts = {};
function speedLut(M, on) {
  const key = (M.dark ? 'd' : 'l') + (on ? 1 : 0);
  if (luts[key]) return luts[key];
  const a = luts[key] = new Float32Array(64 * 3);
  for (let i = 0; i < 64; i++) { const c = thermalColor(0.35 + 1.55 * i / 63, M, on); for (let k = 0; k < 3; k++) a[3 * i + k] = parseInt(c.slice(1 + 2 * k, 3 + 2 * k), 16) / 255; }
  return a;
}

// Quota lungo la verticale per (X, Z) che sullo schermo cade all'altezza sy: serve a trascinare pistone e termometro a camera girata.
function axisY(P, V, X, Z, sy) {
  const [px0, py0] = V.focusPt(), D = V.dist0(), { u, f } = V, Y = P.cam.toWorld(0, sy)[1] - py0, dx = X - px0;
  const a = dx * f[0] + Z * f[2], b = dx * u[0] + Z * u[2];
  return py0 + (Y * (D - a) - D * b) / (D * u[1] + Y * f[1]);
}

function drawGas3D(P, V, S, st, p, cur, M, ui) {
  const dark = M.dark, h = chamberH(cur.V), yP = YB + h, di = p.gasType === 'di', adi = isAdiabatic(p), locked = isIsochoric(p), narrow = P.cam.w <= 680;
  // L'asse del cilindro resta fermo sullo schermo anche girando la camera: si sposta lungo la destra di chi guarda.
  const [fx] = V.focusPt(), dock = narrow ? null : topPanel('keyParams', P.cam), edge = P.S(CYL.cx + TH3.x - 0.25, 0)[0];
  const [push] = S.smooth('gasPush', [dock && dock.bottom + 34 > P.S(0, TH3.y1)[1] ? Math.max(0, dock.right + 14 - edge) : 0], 0.15);
  const off = CYL.cx + push / P.cam.scale - fx, C = [fx + off * V.r[0], 0, off * V.r[2]], at = (x, y, z = 0) => [C[0] + x, y, C[2] + z];
  const R3 = V.r, F3 = [-V.sy, 0, V.cy];                                   // destra e verso chi guarda, in orizzontale
  const seen = (r, a, y) => [C[0] + r * (F3[0] * Math.cos(a) + R3[0] * Math.sin(a)), y, C[2] + r * (F3[2] * Math.cos(a) + R3[2] * Math.sin(a))];
  const lab = (q, dx, dy, s, o) => { const [a, b] = V.S(P, ...q); tex(P, a + dx, b + dy, s, { halo: M.bg, ...o }); return b + dy; };
  const pMax = S.smooth('gasScale', [pvBounds(p, cur).pMax], 0.15, st.t === 0)[0], load = clamp(cur.p / pMax, 0, 1);

  // Piastra: calda se il gas assorbe calore, fredda se lo cede, isolante nell'adiabatica.
  const hot = cur.Q > 8, cold = cur.Q < -8, q = 0.30 + 0.60 * clamp(Math.abs(cur.Q) / 1800, 0, 1);
  const foam = dark ? '#6b6382' : '#c2b8d2', plain = dark ? '#4a505e' : '#b9b09c', plate = adi ? foam : hot ? mixHex(plain, M.pos, q) : cold ? mixHex(plain, M.neg, q) : plain;
  const steel = dark ? '#8b93a6' : '#a89f8d', brass = dark ? '#c9a24a' : '#c09a3e', yR = yP + PIST, grab = ui?.active === 'piston' || hoverHit?.kind === 'piston';
  const posts = [
    { c: at(0, YB - 0.125), r: adi ? 1.28 : 1.26, h: 0.25, color: plate },
    { c: at(0, yP + PIST / 2), r: RCYL - 0.012, h: PIST, color: steel, mat: 'metal' },
    { c: at(0, yP + PIST / 2), r: RCYL - 0.004, h: 0.05, color: dark ? '#23262e' : '#4d483f', cast: false },
    { c: at(0, YB + HCYL + PIST + 0.03), r: RCYL + 0.09, ri: RCYL + 0.005, h: 0.09, color: steel, mat: 'metal' },
    { c: at(TH3.x, FLOOR + 0.05), r: 0.24, h: 0.10, color: steel, mat: 'metal' },
  ];
  // Zavorra: il suo peso equilibra la spinta del gas, quindi l'altezza della pila è proporzionale a p (ogni disco vale 1/6 del fondo scala).
  if (!locked && load > 0.002) {
    const one = LOAD / 6;
    posts.push({ c: at(0, yR + load * LOAD / 2), r: 0.52, h: load * LOAD, draw: false });
    for (let i = 0; i < 6 && load * 6 - i > 0.04; i++) { const e = Math.max(0.012, Math.round(Math.min(1, load * 6 - i) * 40) / 40 * one); posts.push({ c: at(0, yR + i * one + e / 2), r: 0.52, h: e * 0.94, color: brass, mat: 'metal', cast: false }); }
  }
  const pipeY = YB + 0.34, bars = [
    { a: at(0, yR), b: at(0, yR + ROD), r: 0.055, color: steel },
    { a: at(RCYL, pipeY), b: at(GA3.x, pipeY), r: 0.045, color: steel },
    { a: at(GA3.x, FLOOR), b: at(GA3.x, GA3.y), r: 0.045, color: steel },
    { a: at(TH3.x, TH3.y0 - 0.14), b: at(TH3.x, temp3Y(cur.T)), r: 0.05, color: tempScaleColor(cur.T, M), cast: false },
  ];
  if (locked) for (const s of [-1, 1]) bars.push({ a: at(s * (RCYL - 0.1), yP + PIST / 2), b: at(s * (RCYL + 0.34), yP + PIST / 2), r: 0.06, color: M.pos, cast: false }, { a: at(s * (RCYL + 0.28), yP + PIST / 2), b: at(s * (RCYL + 0.36), yP + PIST / 2), r: 0.13, color: M.pos, cast: false });
  else bars.push({ a: at(-0.36, yR + ROD), b: at(0.36, yR + ROD), r: 0.07, color: grab ? M.sel : steel });
  if (locked) posts.push({ c: at(TH3.x, temp3Y(cur.T)), r: 0.17, ri: 0.095, h: 0.07, color: hoverHit?.kind === 'thermo' || ui?.active === 'thermo' ? M.sel : steel, cast: false });
  solidScene({
    posts, bars, floor: FLOOR, cx: C[0], cz: C[2], far: 5.2, bound: [C[0] - 2.1, C[0] + 2.4, C[2] - 1.4, C[2] + 1.4],
    balls: [{ c: at(TH3.x, TH3.y0 - 0.20), r: 0.15, color: tempScaleColor(cur.T, M) }],
    discs: [{ c: at(GA3.x, GA3.y), r: GA3.r, w: 0.16, color: steel }, { c: at(GA3.x, GA3.y, 0.085), r: GA3.r * 0.86, w: 0.02, color: dark ? '#14161c' : '#fbf8ef' }],
    jacket: adi ? { c: at(0, YB + (HCYL + PIST) / 2 - 0.01), r: 1.26, ri: RCYL + 0.05, h: HCYL + PIST - 0.02, yaw: V.yaw, color: foam } : null,
  });
  gasScene({ g: st.gas, N: countOf(p.n), T: cur.T, h, di, c: at(0, YB), t: st.t, lut: speedLut(M, p.showSpeed), hit: p.showHits ? M.vec.weight : null });
  glassTube({ c: at(0, YB), r: RCYL + 0.02, h: HCYL + PIST });
  glassTube({ c: at(TH3.x, TH3.y0 - 0.12), r: 0.09, h: TH3.y1 - TH3.y0 + 0.22 });

  // Tacche dei litri sul vetro, sempre dal lato sinistro di chi guarda; i numeri restano fuori.
  const ink = dark ? '#dfe7ee' : '#3a372f', small = { size: narrow ? 10 : 11.5, color: M.muted };
  for (let v = 5; v <= V_MAX; v += 5) {
    const major = v % 10 === 0, y = YB + chamberH(v), arc = [];
    for (let i = 0; i <= 8; i++) arc.push(seen(RCYL + 0.025, -Math.PI / 2 + (major ? 0.62 : 0.40) * i / 8, y));
    line3(arc, { color: ink, width: major ? 1.8 : 1.1, alpha: major ? 0.8 : 0.5 });
    if (major) lab(seen(adi ? 1.27 : RCYL + 0.03, -Math.PI / 2, y), -5, 0, `${v}\\ \\mathrm{L}`, { ...small, align: 'right' });
  }
  for (let k = 200; k <= 800; k += 200) {
    const y = temp3Y(k), a = at(TH3.x, y), e = d => [a[0] - R3[0] * d, y, a[2] - R3[2] * d];
    line3([e(0.10), e(0.19)], { color: ink, width: 1.4, alpha: 0.7 });
    if (!narrow || k % 400 === 0) lab(e(0.21), -4, 0, `${k}`, { ...small, align: 'right' });
  }
  // Quadrante: l'arco va da 0 al fondo scala del grafico p-V.
  const dial = (a, r) => at(GA3.x + Math.cos(a) * r, GA3.y + Math.sin(a) * r, 0.105), a0 = 1.22 * Math.PI, a1 = -0.22 * Math.PI, aN = a0 + (a1 - a0) * load, sweep = (e, n) => Array.from({ length: n + 1 }, (_, i) => dial(a0 + (e - a0) * i / n, GA3.r * 0.72));
  line3(sweep(a1, 28), { color: M.muted, width: 3, alpha: 0.35 });
  if (load > 0.01) line3(sweep(aN, 20), { color: M.vec.weight, width: 3.4 });
  for (let i = 0; i <= 8; i++) { const a = a0 + (a1 - a0) * i / 8; line3([dial(a, GA3.r * (i % 2 ? 0.58 : 0.50)), dial(a, GA3.r * 0.64)], { color: ink, width: i % 2 ? 1 : 1.6, alpha: 0.8 }); }
  line3([dial(aN + Math.PI, GA3.r * 0.14), dial(aN, GA3.r * 0.62)], { color: ink, width: 2.6 });

  // Scritte fuori dal modello.
  const big = narrow ? 12 : 14, top = at(0, Math.max(yR + ROD + 0.07, YB + HCYL + PIST + 0.08));
  const rise = Math.max(0, V.S(P, ...top)[1] - V.S(P, ...seen(RCYL + 0.09, Math.PI, YB + HCYL + PIST + 0.08))[1]);   // dall'alto il bordo lontano sale: V sta comunque sopra
  lab(top, 0, -17 - rise, locked ? `V = ${tn(cur.V, 1)}\\ \\mathrm{L}\\ \\ \\text{(bloccato)}` : `V = ${tn(cur.V, 1)}\\ \\mathrm{L}`, { size: big, color: M.text });
  lab(at(TH3.x, TH3.y1 + 0.12), Math.min(26, 0.2 * P.cam.scale), -14, `T = ${tn(cur.T, 0)}\\ \\mathrm{K}`, { size: big, align: 'right', color: tempScaleColor(cur.T, M) });
  // Se girando la camera il manometro finisce dietro il cilindro, il suo valore resta di fianco.
  const gx = V.S(P, ...at(GA3.x, FLOOR))[0], ax = V.S(P, ...at(0, FLOOR))[0], behind = GA3.x * V.f[0] < -0.2, wide = 1.36 * P.cam.scale + 44, side = gx < ax ? -1 : 1;
  lab(at(GA3.x, FLOOR), behind ? side * Math.max(0, wide - Math.abs(gx - ax)) : narrow ? 16 : 6, 18, `p = ${tn(cur.p, cur.p >= 100 ? 0 : 1)}\\ \\mathrm{kPa}`, { size: big, color: M.vec.weight });
  const yQ = lab(seen(adi ? 1.28 : 1.26, 0, FLOOR), 0, narrow ? 13 : 17, adi ? 'Q = 0\\ \\text{(isolato)}' : hot ? 'Q > 0\\ \\text{(assorbito)}' : cold ? 'Q < 0\\ \\text{(ceduto)}' : '\\text{Sorgente termica}', { size: narrow ? 11 : 12.5, color: adi ? M.vec.tension : hot ? M.pos : cold ? M.neg : M.muted });

  // Zone di presa (almeno 44 px).
  const box = (X, Z, y0, y1, half) => { const [x, a] = V.S(P, X, y1, Z), [, b] = V.S(P, X, y0, Z), w = Math.max(44, 2 * half * P.cam.scale), g = Math.max(0, 44 - (b - a)) / 2; return { x: x - w / 2, y: a - g - 6, w, h: b - a + 2 * g + 12, X, Z }; };
  piston3 = locked ? null : box(C[0], C[2], yP, yR + ROD + 0.07, RCYL);
  const [tx, , tz] = at(TH3.x, 0); thermo3 = locked ? box(tx, tz, TH3.y0 - 0.35, TH3.y1 + 0.1, 0.25) : null;
  return yQ;
}

function drawScene3D(P, V, S, st, p, cur, M, ui) {
  const pad = P.cam.padFn?.() ?? { top: 76, right: 24, bottom: 124, left: 24 }, yQ = drawGas3D(P, V, S, st, p, cur, M, ui);
  if (P.cam.w <= 680) {
    if (isMobileSheet()) return;
    const bot = P.cam.h - pad.bottom - 6;
    if (p.showPV) {   // accanto alle formule e sotto i cursori; se non c'è posto sopra il modello, si toglie
      const kp = topPanel('keyParams', P.cam), side = Math.min(...['inspector', 'teachRow'].map(id => topPanel(id, P.cam)?.left ?? P.cam.w).filter(x => x > 240), P.cam.w - 6);
      const ty = Math.max(pad.top + 26, kp ? kp.bottom + 28 : 0), by = Math.min(ty + 112, P.S(0, YB + HCYL + 1.1)[1] - 40);
      if (by - ty >= 80) drawPVChart(P, M, cur, p, { lx: 52, rx: side - 16, ty, by }, { compact: true });
    }
    if (p.showEnergy && !guided()) drawEnergyBars(P, M, cur, bot - 70, P.cam.w / 2, P.cam.w - 24, true, true);
    return;
  }
  const [lx0, ty0] = P.S(PV_BOX.x0, PV_BOX.y1), [rx, by] = P.S(PV_BOX.x1, PV_BOX.y0), row = topPanel('teachRow', P.cam);
  if (p.showPV) {
    const g = P.S(CYL.cx + GA3.x + GA3.r, 0)[0];
    drawPVChart(P, M, cur, p, { lx: Math.max(lx0, g + 66), rx, ty: row && row.left < rx ? Math.max(ty0, row.bottom + 34) : ty0, by });
  }
  if (p.showEnergy) {
    const xL = P.S(CYL.cx + TH3.x, 0)[0], xR = P.S(p.showPV ? PV_BOX.x1 : 0.2, 0)[0];
    drawEnergyBars(P, M, cur, Math.min(yQ + 16, P.cam.h - pad.bottom - 82), (xL + xR) / 2, Math.min(560, xR - xL), false, true);
  }
}
const CHART_N = 196;   // px riservati al piano p-V sopra il modello, schermo stretto

/* ================= Hit test per interazione diretta (iPad / mouse) ================= */

const inRect = (x, y, r) => r && x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;

function hitTest(sx, sy, p) {
  if (!p) return null;
  if (cam3) return inRect(sx, sy, thermo3) ? { kind: 'thermo' } : inRect(sx, sy, piston3) ? { kind: 'piston' } : null;
  if (p.show3d) return null;
  if (inRect(sx, sy, pistonHit2D) && !isIsochoric(p)) return { kind: 'piston' };
  if (inRect(sx, sy, thermoHit2D) && isIsochoric(p)) return { kind: 'thermo' };
  return null;
}

/* ================= Esperimento esportato ================= */

export default {
  id: 'gas',
  title: 'Gas ideale',
  subtitle: 'Trasformazioni termodinamiche, piano p-V, molecole che urtano le pareti e 1° Principio',

  params: [
    { key: 'scene', type: 'select', label: 'Trasformazione', value: 'isothermal', refit: true, options: [
      { value: 'isothermal', label: 'Isoterma (T = cost)' },
      { value: 'isobaric', label: 'Isobara (p = cost)' },
      { value: 'isochoric', label: 'Isocora (V = cost)' },
      { value: 'adiabatic', label: 'Adiabatica (Q = 0)' },
    ] },
    { key: 'gasType', type: 'select', label: 'Tipo di gas', value: 'mono', tune: true, options: [
      { value: 'mono', label: 'Monoatomico (f = 3, γ = 5/3)' },
      { value: 'di', label: 'Biatomico (f = 5, γ = 7/5)' },
    ] },
    { key: 'n', label: 'Numero di moli n', unit: 'mol', min: 0.2, max: 4, step: 0.1, value: 1.0, tune: true },
    { key: 'V0', label: 'Volume iniziale V₀', unit: 'L', min: 4, max: 24, step: 0.5, value: 10, quick: true },
    { key: 'T0', label: 'Temperatura iniziale T₀', unit: 'K', min: 150, max: 700, step: 5, value: 300, quick: true },
    { key: 'Vtarget', showIf: notIsochoric, label: 'Volume finale V_B', short: 'V_B', unit: 'L', min: 2, max: 30, step: 0.5, value: 20, quick: true, tune: true },
    { key: 'Ttarget', showIf: isIsochoric, label: 'Temperatura finale T_B', short: 'T_B', unit: 'K', min: 120, max: 850, step: 5, value: 550, quick: true, tune: true },
    { key: 'show3d', type: 'toggle', label: 'Vista 3D', value: true, live: true, refit: true },
    { key: 'showPV', type: 'toggle', label: 'Piano p-V (Clapeyron)', short: 'Piano p-V', value: true, live: true, refit: true },
    { key: 'showIsotherms', showIf: p => p.showPV, type: 'toggle', label: 'Isoterme di riferimento', short: 'Isoterme', value: true, live: true },
    { key: 'showSpeed', type: 'toggle', label: 'Colore per velocità termica', short: 'Colore termico', value: true, live: true },
    { key: 'showHits', showIf: p => p.show3d, type: 'toggle', label: 'Lampi degli urti sulle pareti', short: 'Urti', value: true, live: true },
    { key: 'showEnergy', type: 'toggle', label: 'Barre del 1° Principio (Q, ΔU, W)', short: '1° Principio', value: true, live: true, refit: true },
  ],

  presets: [
    { label: 'Espansione isoterma (V₀ → 2V₀)', values: { scene: 'isothermal', gasType: 'mono', n: 1.0, V0: 10, T0: 300, Vtarget: 20 } },
    { label: 'Compressione isoterma (2V₀ → V₀)', values: { scene: 'isothermal', gasType: 'mono', n: 1.0, V0: 20, T0: 300, Vtarget: 10 } },
    { label: 'Riscaldamento isobaro', values: { scene: 'isobaric', gasType: 'di', n: 1.0, V0: 8, T0: 300, Vtarget: 18 } },
    { label: 'Riscaldamento isocoro', values: { scene: 'isochoric', gasType: 'mono', n: 1.0, V0: 12, T0: 300, Ttarget: 600 } },
    { label: 'Espansione adiabatica (si raffredda)', values: { scene: 'adiabatic', gasType: 'mono', n: 1.0, V0: 8, T0: 500, Vtarget: 22 } },
    { label: 'Compressione adiabatica (motore Diesel)', values: { scene: 'adiabatic', gasType: 'di', n: 1.0, V0: 22, T0: 300, Vtarget: 6 } },
  ],

  view(p) {
    const mob = typeof window !== 'undefined' && window.innerWidth <= 680;
    if (p.show3d) {   // la piastra ha una profondità: davanti scende
      if (mob) return { xmin: -5.15, xmax: -0.15, ymin: -2.35, ymax: 2.95, room: isMobileSheet() ? null : { top: p.showPV ? CHART_N - (guided() ? 30 : 0) : 20, bottom: p.showEnergy && !guided() ? 74 : 0 } };
      return { xmin: -5.15, xmax: p.showPV ? 5.65 : -0.15, ymin: p.showEnergy ? -3.45 : -2.45, ymax: 2.95 };
    }
    return {
      xmin: -5.15,
      xmax: p.showPV ? 5.65 : -0.15,
      ymin: p.showEnergy ? -3.25 : -2.25,
      ymax: 2.65,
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
    return orbit3d('gas', !!p.show3d, dx, dy);
  },

  init(p) {
    const st = {
      t: 0,
      prog: 0,          // avanzamento 0..1 tra A e B
      manual: false,    // true se l'utente ha trascinato il pistone/termometro
      V: p.V0,
      T: p.T0,
      gas: createGas(),
    };
    lastState = st;
    lastParams = p;
    return st;
  },

  step(st, dt, p) {
    st.t += dt;
    if (!st.manual && st.prog < 1) {
      st.prog = clamp(st.prog + dt / TRANS_DURATION, 0, 1);
    }
    if (p.scene === 'isochoric') {
      st.V = p.V0;
      if (!st.manual) st.T = p.T0 + (p.Ttarget - p.T0) * st.prog;
    } else {
      if (!st.manual) st.V = p.V0 + (p.Vtarget - p.V0) * st.prog;
      st.T = currentState(st, p).T;
    }
    const cur = currentState(st, p);
    stepGas(st.gas, { dt, t: st.t, N: countOf(p.n), T: cur.T, h: chamberH(cur.V), di: p.gasType === 'di' });
  },

  retune(st, p, old) {
    // Se l'utente cambia il target mentre siamo fermi a fine corsa o in trascinamento manuale, aggiorna subito la posizione.
    if (p.scene === 'isochoric') {
      st.V = p.V0;
      if (old.Ttarget !== p.Ttarget && (st.manual || st.prog >= 0.999)) {
        st.T = p.Ttarget;
      }
    } else {
      if (old.Vtarget !== p.Vtarget && (st.manual || st.prog >= 0.999)) {
        st.V = p.Vtarget;
      }
      st.T = currentState(st, p).T;
    }
  },

  done: () => false, // le particelle continuano a muoversi termicamente all'equilibrio B

  sample(st, p) {
    const cur = currentState(st, p);
    return { t: st.t, p: cur.p, T: cur.T, Q: cur.Q, dU: cur.dU, W: cur.W };
  },

  graphs: [
    { title: 'Pressione p', series: [{ key: 'p', label: 'p (kPa)', color: 'weight' }] },
    { title: 'Temperatura T', series: [{ key: 'T', label: 'T (K)', color: 'acc' }] },
    { title: '1° Principio', series: [
      { key: 'Q', label: 'Q calore (J)', color: 'weight' },
      { key: 'dU', label: 'ΔU int. (J)', color: 'vel' },
      { key: 'W', label: 'W lavoro (J)', color: 'normal' },
    ] },
  ],

  pointerHover({ sx, sy }) {
    hoverHit = hitTest(sx, sy, lastParams);
  },

  cursorAt({ sx, sy }) {
    const h = hitTest(sx, sy, lastParams);
    return h ? 'ns-resize' : null;
  },

  pointerDown({ sx, sy, api }) {
    const st = lastState, p = lastParams;
    const h = hitTest(sx, sy, p);
    if (!h || !st || !p) return null;
    // In 3D ci si muove lungo la verticale dell'oggetto, senza salti: conta lo scarto dal punto afferrato.
    const box = h.kind === 'piston' ? piston3 : thermo3, y3 = cam3 && box ? s => axisY(cam3.P, cam3.V, box.X, box.Z, s) : null;
    const from = y3 ? (h.kind === 'piston' ? YB + chamberH(st.V) : temp3Y(st.T)) - y3(sy) : 0;

    if (h.kind === 'piston') {
      return {
        move({ wy, sy: nsy }) {
          const yEff = y3 ? y3(nsy) + from : mobileDragMap ? mobileDragMap.fromSy(nsy) : wy;
          const V = Math.round(volumeFromY(yEff) * 2) / 2;
          p.Vtarget = V;
          st.V = V;
          st.T = currentState(st, p).T;
          st.manual = true;
          st.prog = 1;
          api.refresh();
        },
        up() {},
      };
    }
    if (h.kind === 'thermo') {
      return {
        move({ wy, sy: nsy }) {
          const yEff = y3 ? y3(nsy) + from : mobileDragMap ? mobileDragMap.fromSy(nsy) : wy;
          const T = Math.round((y3 ? clamp(T_MIN + (yEff - TH3.y0) / (TH3.y1 - TH3.y0) * (T_MAX - T_MIN), T_MIN, T_MAX) : yToTemp(yEff)) / 5) * 5;
          p.Ttarget = T;
          st.T = T;
          st.V = p.V0;
          st.manual = true;
          st.prog = 1;
          api.refresh();
        },
        up() {},
      };
    }
    return null;
  },

  mount() { stage.reset(); },

  draw(P, st, p, ui = {}) {
    lastState = st;
    lastParams = p;
    const S = stage.begin(P, ui), M = S.M;
    const cur = currentState(st, p);
    const still = S.still || reducedMotion();

    const V = S.snap ? null : camera3d(S, 'gas', !!p.show3d, 9 * deg, -16 * deg, { up: 'y' }), on = V?.k > 0.001 && is3dActive();
    if (!S.snap) cam3 = on ? { P, V } : null;
    if (on) {
      mobileDragMap = null;
      drawScene3D(P, V, S, st, p, cur, M, ui);
      return;
    }

    // Layout compatto verticale / side-by-side dedicato a smartphone (<= 680 px)
    if (S.snap) P = makeSubPainter(P, { x0: -5.15, x1: p.showPV ? 5.65 : -0.15, y0: -2.35, y1: 2.75 }, { x0: 6, x1: P.cam.w - 6, y0: 6, y1: P.cam.h - 6 }).P;   // istantanea: tutta la scena piatta, a qualunque misura
    else if (P.cam.w <= 680) {
      const pad = P.cam.padFn?.() ?? { top: 76, right: 24, bottom: 124, left: 24 };
      const sheetOpen = isMobileSheet();
      const topY = sheetOpen ? Math.max(60, pad.top) : mobileTopClear(P.cam, pad.top);
      const botY = P.cam.h - pad.bottom - 6;
      const availH = Math.max(180, botY - topY);

      if (sheetOpen) {
        // Bottom sheet aperto: banda alta larga e bassa -> cilindro a sinistra, p-V a destra (niente 1° Principio)
        if (p.showPV) {
          const cylRect = { x0: 14, x1: 156, y0: topY + 26, y1: botY - 18 };
          const sub = makeSubPainter(P, { x0: CYL.cx - CYL.halfW - 0.35, x1: CYL.cx + CYL.halfW + 0.35, y0: CYL.yBot - 0.38, y1: CYL.yBot + CYL.hMax + 0.95 }, cylRect);
          mobileDragMap = sub;
          thermoHit2D = null;
          drawCylinder2D(sub.P, M, cur, p, st, ui, still, true);

          const lx = 198, rx = P.cam.w - 14;
          const ty = topY + 24, by = botY - 30;
          drawPVChart(P, M, cur, p, { lx, rx, ty, by }, { card: false, compact: true });
        } else {
          const cylRect = { x0: 24, x1: P.cam.w - 24, y0: topY + 26, y1: botY - 18 };
          const sub = makeSubPainter(P, { x0: -4.95, x1: -0.25, y0: CYL.yBot - 0.42, y1: CYL.yBot + CYL.hMax + 0.95 }, cylRect);
          mobileDragMap = sub;
          drawThermometer2D(sub.P, M, cur, p, ui, true);
          drawCylinder2D(sub.P, M, cur, p, st, ui, still, true);
          drawManometer2D(sub.P, M, cur, true);
        }
        return;
      }

      // Smartphone normale (sheet chiuso): p-V in alto, cilindro + termometro + manometro al centro, card 1° Principio in basso
      const showE = p.showEnergy && !S.snap && availH >= 380;
      const eH = showE ? 70 : 0;
      const eGap = showE ? 10 : 0;
      let cylTop = topY + 24;

      if (p.showPV) {
        const pvTy = topY + 22;
        const pvH = clamp(Math.round((availH - eH - eGap) * 0.40), 118, 195);
        const pvBy = pvTy + pvH;
        drawPVChart(P, M, cur, p, { lx: 46, rx: P.cam.w - 16, ty: pvTy, by: pvBy }, { card: false, compact: true });
        cylTop = pvBy + 52;
      }

      const cylBot = botY - eH - eGap - 18;
      const cylRect = { x0: 14, x1: P.cam.w - 14, y0: cylTop, y1: Math.max(cylTop + 95, cylBot) };
      const sub = makeSubPainter(P, { x0: -4.95, x1: -0.20, y0: CYL.yBot - 0.40, y1: CYL.yBot + CYL.hMax + 0.95 }, cylRect);
      mobileDragMap = sub;
      drawThermometer2D(sub.P, M, cur, p, ui, true);
      drawCylinder2D(sub.P, M, cur, p, st, ui, still, true);
      drawManometer2D(sub.P, M, cur, true);

      if (showE) {
        drawEnergyBars(P, M, cur, botY - eH, P.cam.w * 0.5, P.cam.w - 24, true);
      }
      return;
    }

    mobileDragMap = null;

    // Vista 2D Manim (desktop / iPad)
    drawThermometer2D(P, M, cur, p, ui);
    // Il cilindro (con il manometro) scivola a destra quanto basta per non finire sotto i cursori.
    const [cylL, cylTop] = P.S(CYL.cx - CYL.halfW, CYL.yBot + CYL.hMax + 0.16);
    const dock = S.snap ? null : topPanel('keyParams', P.cam);
    const dx = dock && dock.bottom + 8 > cylTop ? Math.max(0, dock.right + 14 - cylL) : 0;
    const Q = dx ? { ...P, S: (x, y) => { const [a, b] = P.S(x, y); return [a + dx, b]; } } : P;
    drawCylinder2D(Q, M, cur, p, st, ui, still);
    drawManometer2D(Q, M, cur);

    if (p.showPV) {
      const [lx0, ty0] = P.S(PV_BOX.x0, PV_BOX.y1);
      const [rx, by] = P.S(PV_BOX.x1, PV_BOX.y0);
      const lx = Math.max(lx0, Q.S(-0.82, 0)[0] + 88);   // manometro e numeri dell'asse p
      const row = S.snap ? null : topPanel('teachRow', P.cam);
      const ty = row && row.left < rx ? Math.max(ty0, row.bottom + 34) : ty0;
      drawPVChart(P, M, cur, p, { lx, rx, ty, by }, { card: false });
    }

    if (p.showEnergy && !S.snap) {
      const [, yBotPx] = P.S(0, CYL.yBot - 0.56);
      const [, syBaseBot] = P.S(0, CYL.yBot - 0.30);
      // Mantiene sempre margine pulito sotto l'etichetta «Q > 0 (assorbito)», anche in «✦ Dimostra»
      const pad = P.cam.padFn?.() ?? { top: 76, right: 24, bottom: 124, left: 24 };
      const yTop = Math.max(yBotPx + 10, syBaseBot + 36);
      const yMax = P.cam.h - pad.bottom - 86;
      const yBar = Math.min(yTop, Math.max(syBaseBot + 30, yMax));
      const [xL] = P.S(-4.4, 0);
      const [xR] = P.S(p.showPV ? PV_BOX.x1 : -0.3, 0);
      drawEnergyBars(P, M, cur, yBar, (xL + xR) * 0.5, Math.min(560, xR - xL));
    }
  },

  formulas(st, p) {
    const cur = currentState(st, p);
    const A = cur.A;
    const g = gasProps(p.gasType);
    const Pc = s => Ccol('weight', s);
    const Tc = s => Ccol('acc', s);
    const Qc = s => Ccol(cur.Q >= 0 ? 'weight' : 'vel', s);
    const Wc = s => Ccol(cur.W >= 0 ? 'normal' : 'friction', s);

    const legge = {
      isothermal: `p\\,V = nR${Ccol('acc', 'T_0')}\\ \\text{(T costante)}`,
      isobaric: `\\frac{V}{${Ccol('acc', 'T')}} = \\frac{V_0}{${Ccol('acc', 'T_0')}}\\ \\text{(p costante)}`,
      isochoric: `\\frac{p}{${Ccol('acc', 'T')}} = \\frac{p_0}{${Ccol('acc', 'T_0')}}\\ \\text{(V costante)}`,
      adiabatic: `p\\,V^{${g.gammaTex}} = p_0\\,V_0^{${g.gammaTex}}\\ \\text{(Q = 0)}`,
    };

    const pAtm = cur.p / KPA_PER_ATM;
    const T_C = toC(cur.T);

    return [
      { h: `Stato attuale (${g.label}, f = ${g.fTex})` },
      { tex: `p = ${Pc(tn(cur.p, cur.p >= 100 ? 0 : 1) + '\\ \\mathrm{kPa}')}\\ \\ (${tn(pAtm, 2)}\\ \\mathrm{atm})` },
      { tex: `V = ${tn(cur.V, 1)}\\ \\mathrm{L}\\qquad T = ${Tc(tn(cur.T, 0) + '\\ \\mathrm{K}')}\\ \\ (${tn(T_C, 0)}^\\circ\\mathrm{C})` },
      { h: 'Legge della trasformazione' },
      { key: true, tex: legge[p.scene] },
      { tex: `n = ${tn(p.n, 1)}\\ \\mathrm{mol}\\qquad R = 8{,}314\\ \\mathrm{J/(mol\\cdot K)}` },
      { h: 'Primo Principio (da A allo stato attuale)' },
      { tex: `W = ${Wc(texJ(cur.W, 0))}` },
      { tex: `\\Delta U = ${Ccol('vel', texJ(cur.dU, 0))}` },
      { tex: `Q = ${Qc(texJ(cur.Q, 0))}` },
      { tex: `\\Delta U = Q - W \\quad (${tn(cur.dU, 0)} = ${tn(cur.Q, 0)} - ${tn(cur.W, 0)})` },
      p.scene === 'isothermal' && { key: true, tex: `${Ccol('normal', 'W')} = ${Ccol('weight', 'Q')} = nR${Ccol('acc', 'T_0')}\\ln\\left(\\frac{V}{V_0}\\right)` },
      p.scene === 'isobaric' && { key: true, tex: `${Ccol('normal', 'W')} = p_0(V - V_0)\\qquad ${Ccol('weight', 'Q')} = c_p n\\Delta ${Ccol('acc', 'T')}` },
      p.scene === 'isochoric' && { key: true, tex: `${Ccol('normal', 'W')} = 0\\qquad ${Ccol('weight', 'Q')} = c_V n\\Delta ${Ccol('acc', 'T')}` },
      p.scene === 'adiabatic' && { key: true, tex: `${Ccol('normal', 'W')} = -\\Delta U = -\\frac{${g.fTex}}{2}nR(${Ccol('acc', 'T')} - ${Ccol('acc', 'T_0')})` },
    ].filter(Boolean);
  },

  derivation(p) {
    const g = gasProps(p.gasType);
    const P = CT('weight', 'p');
    const T = CT('acc', 'T');
    const W = CT('normal', 'W');
    const Q = CT('weight', 'Q');
    const dU = CT('vel', '\\Delta U');

    if (p.scene === 'isothermal') {
      const res = `${W} = nR${T}\\ln\\left(\\frac{V_2}{V_1}\\right)`;
      return {
        id: 'isothermal',
        title: 'Lavoro in una trasformazione isoterma',
        steps: [
          { tex: `${W} = \\int_{V_1}^{V_2} ${P}\\,dV`, note: 'Definizione del lavoro di espansione sul piano p-V' },
          { tex: `${P} = \\frac{nR${T}}{V}`, note: 'Dall’equazione di stato dei gas ideali' },
          { tex: `${W} = nR${T} \\int_{V_1}^{V_2} \\frac{dV}{V}`, note: 'La temperatura T è costante: esce dall’integrale' },
          { tex: `${dU} = 0 \\Longrightarrow ${Q} = ${W}`, note: 'Con T costante l’energia interna non cambia' },
          { tex: res, note: 'L’integrale di 1/V è il logaritmo naturale' },
          { box: res, note: 'Positivo in espansione (V₂ > V₁), negativo in compressione' },
        ],
      };
    }

    if (p.scene === 'isobaric') {
      const res = `${Q} = c_p n\\Delta ${T}`;
      return {
        id: 'isobaric',
        title: 'Calore in una trasformazione isobara',
        steps: [
          { tex: `${W} = ${P}(V_2 - V_1) = nR(${T}_2 - ${T}_1)`, note: 'A pressione costante il lavoro è l’area di un rettangolo' },
          { tex: `${dU} = c_V n\\Delta ${T} = \\frac{${g.fTex}}{2}nR\\Delta ${T}`, note: 'L’energia interna dipende solo da ΔT' },
          { tex: `${Q} = ${dU} + ${W}`, note: 'Dal Primo Principio della Termodinamica' },
          { tex: `${Q} = (c_V + R) n\\Delta ${T}`, note: 'Raccogliamo n ΔT: relazione di Mayer c_p = c_V + R' },
          { tex: res, note: `Per un gas ${g.label}: c_p = ${g.mono ? '5/2' : '7/2'} R` },
          { box: res, note: 'Parte del calore aumenta T, parte compie lavoro W' },
        ],
      };
    }

    if (p.scene === 'isochoric') {
      const res = `${Q} = ${dU} = c_V n\\Delta ${T}`;
      return {
        id: 'isochoric',
        title: 'Trasformazione isocora (volume costante)',
        steps: [
          { tex: `V = \\text{cost} \\Longrightarrow dV = 0`, note: 'Il pistone è bloccato: nessuno spostamento' },
          { tex: `${W} = \\int ${P}\\,dV = 0`, note: 'Senza variazione di volume il lavoro è nullo' },
          { tex: `${dU} = ${Q} - ${W} = ${Q}`, note: 'Dal Primo Principio: tutto il calore va in energia interna' },
          { tex: res, note: `Con gas ${g.label}: f = ${g.fTex}, c_V = ${g.mono ? '3/2' : '5/2'} R` },
          { box: res, note: 'Pressione e temperatura crescono in proporzione diretta' },
        ],
      };
    }

    const res = `${P} V^{\\gamma} = \\text{cost}`;
    return {
      id: 'adiabatic',
      title: 'Legge adiabatica di Poisson',
      steps: [
        { tex: `${Q} = 0 \\Longrightarrow dU = -\\delta ${W}`, note: 'Pareti isolanti: nessuno scambio di calore' },
        { tex: `n c_V\\,d${T} = -${P}\\,dV`, note: 'Sostituiamo dU = n c_V dT e δW = p dV' },
        { tex: `n c_V\\,d${T} = -\\frac{nR${T}}{V}\\,dV`, note: 'Usiamo l’equazione di stato p = nRT/V' },
        { tex: `\\frac{d${T}}{${T}} = -\\frac{R}{c_V}\\frac{dV}{V} = -(\\gamma - 1)\\frac{dV}{V}`, note: 'Poiché c_p − c_V = R e γ = c_p / c_V' },
        { tex: `${T} V^{\\gamma - 1} = \\text{cost}`, note: 'Integriamo entrambi i membri' },
        { tex: res, note: `Sostituendo T = pV/(nR), con γ = ${g.gammaTex}` },
        { box: res, note: 'In espansione il gas si raffredda, in compressione si scalda' },
      ],
    };
  },

  lesson: {
    base: { scene: 'isothermal', gasType: 'mono', n: 1.0, V0: 10, T0: 300, Vtarget: 20, Ttarget: 550, show3d: true, showHits: true, showPV: true, showIsotherms: true, showSpeed: true, showEnergy: true },
    steps: [
      { title: 'Le particelle e la temperatura', play: true, sym: 'T0',
        say: 'Le molecole si muovono in disordine. Ogni lampo rosso è un urto contro una parete: tutti insieme danno la pressione. Più alta è $[acc T]$, più gli urti sono frequenti e forti.' },
      { title: 'Espansione isoterma', play: true, set: { scene: 'isothermal', V0: 10, Vtarget: 20 }, derive: 'isothermal',
        say: 'A $[acc T]$ costante il gas si espande da 10 L a 20 L: la pressione si dimezza lungo l’iperbole e l’area ombreggiata è il lavoro $[normal W]$.' },
      { title: 'Triplica il volume', set: { scene: 'isothermal', V0: 8, Vtarget: 8 },
        say: 'Anche da fermo puoi vedere la curva sul piano $p$-$V$ prima di avviare il moto.',
        goal: { ask: 'Prova tu: porta il volume finale $V_B$ a 24 L (anche trascinando il pistone).', only: ['Vtarget'], test: p => Math.abs(p.Vtarget - 24) <= 1,
          ok: 'Triplicare il volume a T costante riduce la pressione a un terzo.' } },
      { title: 'Isocora: pistone bloccato', play: true, set: { scene: 'isochoric', V0: 12, T0: 300, Ttarget: 600 },
        say: 'Con il pistone bloccato dai fermi meccanici il volume non cambia: $[normal W] = 0$. Tutto il calore $[weight Q]$ fa crescere energia interna e pressione.' },
      { title: 'Adiabatica: senza scambio di calore', play: true, set: { scene: 'adiabatic', V0: 8, T0: 500, Vtarget: 22 }, derive: 'adiabatic',
        say: 'Con pareti isolanti $[weight Q] = 0$. Il gas espandendosi compie lavoro a spese della propria energia interna: la curva è più ripida di un’isoterma e $[acc T]$ scende.' },
      { title: 'Monoatomico vs biatomico', set: { scene: 'adiabatic', gasType: 'mono', V0: 22, T0: 300, Vtarget: 6 },
        say: 'In una compressione adiabatica (come nel motore Diesel) il gas si scalda: da 300 K arriva oltre i 700 K.',
        goal: { ask: 'Prova tu: cambia il tipo di gas in «Biatomico» e osserva come varia γ.', only: ['gasType'], test: p => p.gasType === 'di',
          ok: 'Un gas biatomico ha $f=5$ gradi di libertà ($\\gamma = 7/5 = 1{,}4$): si scalda molto meno di un monoatomico a parità di compressione.' } },
    ],
  },

  theory: `
<h2>Gas ideale e trasformazioni termodinamiche</h2>
<p>Un <b>gas ideale</b> è descritto dall'equazione di stato che lega pressione $p$, volume $V$, numero di moli $n$ e temperatura assoluta $T$ (in kelvin):</p>
$$pV = nRT \\qquad R = 8{,}314\\ \\mathrm{J/(mol\\cdot K)}$$
<p>In unità pratiche, $1\\ \\mathrm{kPa} \\cdot 1\\ \\mathrm{L} = 1\\ \\mathrm{J}$, quindi il prodotto $pV$ si converte subito in joule senza fattori extra.</p>

<h3>Da dove nasce la pressione</h3>
<p>Una molecola di massa $m$ che rimbalza su una parete le cede l'impulso $2m|v_n|$, dove $v_n$ è la velocità perpendicolare alla parete. La pressione è la somma di tutti questi urti, per unità di tempo e di superficie. In tre dimensioni, con $N$ molecole che si muovono in ogni direzione allo stesso modo:</p>
$$p = \\frac{1}{3}\\,\\frac{N}{V}\\,m\\,v_{\\text{qm}}^2 \\qquad v_{\\text{qm}} = \\sqrt{\\frac{3k_BT}{m}}$$
<p>Insieme danno $pV = Nk_BT = nRT$. Con $V$ doppio gli urti sono la metà; con $T$ quadrupla la velocità raddoppia: urti due volte più frequenti e due volte più forti.</p>
<p>Nel modello 3D ogni lampo è un urto avvenuto davvero nella simulazione, tanto più grande quanto più impulso cede. I dischi sul pistone sono la zavorra che equilibra la spinta del gas (fuori c'è il vuoto): la loro altezza è proporzionale a $p$. Si disegnano 110 molecole per mole; la rotazione delle biatomiche è rallentata per renderla visibile.</p>

<h3>Energia interna e tipi di gas</h3>
$$U = \\frac{f}{2}nRT = c_V nT \\qquad \\gamma = \\frac{c_p}{c_V} = \\frac{f + 2}{f}$$
<ul>
  <li><b>Monoatomico</b> (He, Ar): $f = 3$, $c_V = \\frac{3}{2}R$, $c_p = \\frac{5}{2}R$, $\\gamma = \\frac{5}{3} \\approx 1{,}67$.</li>
  <li><b>Biatomico</b> (O₂, N₂): $f = 5$, $c_V = \\frac{5}{2}R$, $c_p = \\frac{7}{2}R$, $\\gamma = \\frac{7}{5} = 1{,}40$.</li>
</ul>

<h3>Il Primo Principio</h3>
<div class="box">$$\\Delta U = Q - W$$
Convenzione dei segni: $Q &gt; 0$ calore <b>assorbito</b> dal gas, $W &gt; 0$ lavoro <b>compiuto dal gas</b> in espansione ($dV &gt; 0$). Sul piano di Clapeyron $(p, V)$ il lavoro è l'area sottesa dalla curva: $W = \\int p\\,dV$.</div>

<h3>Le quattro trasformazioni fondamentali</h3>
<ul>
  <li><b>Isoterma</b> ($T = \\text{cost}$): $pV = \\text{cost}$, $\\Delta U = 0$, $Q = W = nRT\\ln(V_2/V_1)$.</li>
  <li><b>Isobara</b> ($p = \\text{cost}$): $V/T = \\text{cost}$, $W = p\\Delta V$, $Q = c_p n\\Delta T$.</li>
  <li><b>Isocora</b> ($V = \\text{cost}$): $p/T = \\text{cost}$, $W = 0$, $Q = \\Delta U = c_V n\\Delta T$.</li>
  <li><b>Adiabatica</b> ($Q = 0$): $pV^\\gamma = \\text{cost}$, $TV^{\\gamma-1} = \\text{cost}$, $W = -\\Delta U$.</li>
</ul>

<h3>Prova con la simulazione</h3>
<ol>
  <li>Trascina direttamente il <b>pistone</b> con il dito o la Apple Pencil per comprimere o espandere il gas in tempo reale e guardare l'area $W$ cambiare segno.</li>
  <li>Guarda i lampi sul pistone mentre comprimi il gas: diventano più fitti e la pila dei dischi cresce. Con il gas <b>biatomico</b> si vedono le molecole ruotare.</li>
  <li>Confronta «Espansione adiabatica» e «Espansione isoterma» dagli stessi valori iniziali: quale curva scende più rapidamente sul piano $p$-$V$?</li>
</ol>

<h3>Esercizi</h3>
<details><summary>1. Una mole di gas ideale a $300\\ \\mathrm{K}$ si espande isotermicamente da $10\\ \\mathrm{L}$ a $20\\ \\mathrm{L}$. Calcola $W$, $\\Delta U$ e $Q$.</summary>
<p>$\\Delta U = 0$; $W = Q = 1 \\cdot 8{,}314 \\cdot 300 \\cdot \\ln 2 \\approx 1729\\ \\mathrm{J} \\approx 1{,}73\\ \\mathrm{kJ}$.</p></details>
<details><summary>2. Una mole di gas monoatomico in un cilindro bloccato ($V = 12\\ \\mathrm{L}$) viene riscaldata da $300\\ \\mathrm{K}$ a $600\\ \\mathrm{K}$. Calcola $W$, $\\Delta U$ e $Q$.</summary>
<p>Essendo isocora $W = 0$; $Q = \\Delta U = \\frac{3}{2} \\cdot 1 \\cdot 8{,}314 \\cdot 300 \\approx 3741\\ \\mathrm{J} \\approx 3{,}74\\ \\mathrm{kJ}$.</p></details>
<details><summary>3. Un gas biatomico ($\\gamma = 1{,}4$) è compresso adiabaticamente da $22\\ \\mathrm{L}$ a $6\\ \\mathrm{L}$ partendo da $300\\ \\mathrm{K}$. Che temperatura raggiunge?</summary>
<p>$T_2 = T_1 (V_1/V_2)^{\\gamma-1} = 300 \\cdot (22/6)^{0{,}4} \\approx 504\\ \\mathrm{K}$ ($\\approx 231^\\circ\\mathrm{C}$).</p></details>
`,
};
