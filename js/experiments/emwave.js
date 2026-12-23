// Onde elettromagnetiche: onda piana 3D (lineare, circolare, ellittica) e radiazione da carica/dipolo oscillante.
import { clamp, deg, niceStep, tn } from '../core/math.js';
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
  waveSpecs, planeField, dipoleChargeState, dipoleFieldAt, hertzStreamG,
  init, step, done, snapshot, stateAt, resumeFrom, sample, formulas, graphs, THEORY,
} from './emwave-phys.js';
import {
  drawBirth, resetBirth, birthProbe, birthRegime, handPos, handGoal, birthFormulas, BIRTH_DERIVE, hasChain,
} from './emwave-birth.js';

const stage = new Stage();
const KIT = { grab: false, symbol: drawBSymbol, dot: drawProbeDot2D, labels: (P, M, l) => labelAvoid(P, M, l), tipLabel };   // servono anche alla nascita del campo
let warmTimer = 0;                           // setTimeout del riscaldamento 3D, annullato in unmount
const X_EXT = 2.10;      // semilunghezza dell'onda lungo x (ampia e leggibile)
const N_COMB = 46;       // vettori equispaziati che disegnano la sinusoide (niente contorno)
// Raggio della scena visibile (m), aggiornato a ogni disegno: le linee arrivano sempre fino ai bordi, anche
// allontanando lo zoom. Sotto i 2,4 m non scende, oltre i 25 m non serve.
let VIEW_R = 2.4;
const dipR = () => Math.max(2.05, VIEW_R);                       // raggio delle linee del dipolo radiante (m)
const edgeFade = r => 1 - smooth01(0.82 * dipR(), dipR(), r);   // sfumano solo vicino al bordo della vista

let CAM = null;
let LAST_P = null;
let AXES = null;                              // nomi degli assi del fotogramma prima (px)

const visAmp = p => 0.44 + 0.56 * (clamp(p.E0, 10, 300) / 300);
// LaggedStart di Manim per il pettine dell'onda: g (0 → 1) avanza, le frecce crescono da sinistra a destra.
const waveGrow = (g, i) => { const u = clamp((g * 1.6 - (0.6 * i) / N_COMB) / 1, 0, 1); return u * u * (3 - 2 * u); };
const smooth01 = (a, b, x) => { const u = clamp((x - a) / (b - a), 0, 1); return u * u * (3 - 2 * u); };
const endFade = x => smooth01(0, 0.28, X_EXT - Math.abs(x));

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

// Valori della sonda in TeX, come in «Cariche» (|E| = … accanto alla punta della freccia).
const LBL = {
  E: fp => `|\\vec E| = ${tn(fp.Emag, 1)}\\ \\mathrm{V/m}`,
  B: fp => `|\\vec B| = ${tn(fp.Bmag * 1e9, 1)}\\ \\mathrm{nT}`,
  S: fp => `S = ${tn(Math.abs(fp.S), 2)}\\ \\mathrm{W/m^2}`,
};
// Etichetta oltre la punta (ax, ay) di una freccia che parte da (ox, oy): le scritte lunghe si spostano dal lato
// verso cui punta la freccia, così non la coprono.
function tipLabel(P, ox, oy, ax, ay, text, color, alpha = 1) {
  const dx = ax - ox, dy = ay - oy, d = Math.hypot(dx, dy);
  if (d < 12) return null;
  const ux = dx / d, uy = dy / d, w = texBox(P, text, 15).w;
  // Frecce quasi orizzontali (S lungo l'asse x): la scritta sale sopra l'asse invece di coprirlo.
  const lift = Math.abs(uy) < 0.45 ? -15 : 0;
  return { x: ax + ux * (14 + (w / 2) * Math.abs(ux)), y: ay + uy * 17 + lift, text, color, alpha, size: 15 };
}

function drawBSymbol(ctx, cx, cy, r, out, M, alpha = 1, lineWidth = 1.55) {
  if (alpha <= 0.02 || r < 2.2) return;
  ctx.save();
  // Disco pieno del colore di fondo sotto al simbolo: impedisce all'asse o al fronte d'onda di tagliare dot/cross.
  ctx.globalAlpha = Math.min(1, alpha * 1.15);
  ctx.fillStyle = M.bg;
  ctx.beginPath(); ctx.arc(cx, cy, r + 1.2, 0, Math.PI * 2); ctx.fill();

  ctx.globalAlpha = alpha;
  ctx.strokeStyle = ctx.fillStyle = M.vec.B;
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
  const xpProbe = clamp(p.xp, -1.6, 1.6);
  const gW = stage.replay('wave', `${p.pol}:3`, 1.3);

  // Onda piana come pura serie di vettori ortogonali E (oro) e B (viola), senza contorno né veli.
  const eA = (M.dark ? 0.86 : 0.90) * k, bA = (M.dark ? 0.80 : 0.84) * k;
  for (let i = 1; i < N_COMB; i++) {
    const x = -X_EXT + (2 * X_EXT * i) / N_COMB;
    const ef = endFade(x);
    if (ef < 0.06) continue;
    const f = planeField(x, t, p), gi = waveGrow(gW, i);
    if (gi <= 0.002) continue;
    const ey = f.Ey * scVis * gi, ez = f.Ez * scVis * gi;
    const by = f.By * scB * gi, bz = f.Bz * scB * gi;
    const eL = Math.hypot(ey, ez), bL = Math.hypot(by, bz);
    if (gl) {
      if (p.showE && eL > 0.015) {
        m3.arrow([x, 0, 0], [x, ey, ez], { color: M.field, widthPx: 1.45, tipPx: 6.8, alpha: eA * ef * smooth01(0.015, 0.09, eL), halo: false });
      }
      if (p.showB && bL > 0.015) {
        m3.arrow([x, 0, 0], [x, by, bz], { color: M.vec.B, widthPx: 1.45, tipPx: 6.8, alpha: bA * ef * smooth01(0.015, 0.09, bL), halo: false });
      }
    } else {
      const draw2 = (v0, v1, col, a) => {
        const [a0, b0] = P.S(...V.p(...v0)), [c0, d0] = P.S(...V.p(...v1));
        if (Math.hypot(c0 - a0, d0 - b0) > 4) arrowS(P.ctx, a0, b0, c0, d0, col, { width: 1.45, tip: 6.4, alpha: a * ef });
      };
      if (p.showE) draw2([x, 0, 0], [x, ey, ez], M.field, eA);
      if (p.showB) draw2([x, 0, 0], [x, by, bz], M.vec.B, bA);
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
        m3.arrow([xp, 0, 0], bv, { color: M.vec.B, widthPx: 3.0, tipPx: 12, alpha: 0.98 * k, halo: true });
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
      probeLabels.push(
        p.showE && tipLabel(P, ox, oy, ex, eyS, LBL.E(fp), M.field, k),
        p.showB && tipLabel(P, ox, oy, bx, byS, LBL.B(fp), M.vec.B, k),
        p.showS && tipLabel(P, ox, oy, sxP, syP, LBL.S(fp), M.force, k));
    }
  }
  if (!still && k > 0.25) labelAvoid(P, M, probeLabels);
}

function drawPlaneWave2D(S, t, p, still) {
  const { P, M } = S;
  const hMax = visAmp(p), scVis = hMax / Math.max(p.E0, 1);
  const xpProbe = clamp(p.xp, -1.6, 1.6);
  const gW = stage.replay('wave', `${p.pol}:2`, 1.3);

  // Solo vettori verticali nitidi di E: le punte disegnano la sinusoide senza contorno né velo.
  if (p.showE) {
    const eA = M.dark ? 0.86 : 0.90;
    for (let i = 1; i < N_COMB; i++) {
      const x = -X_EXT + (2 * X_EXT * i) / N_COMB;
      const ef = endFade(x), y = planeField(x, t, p).Ey * scVis * waveGrow(gW, i);
      const [a, b] = P.S(x, 0), [c, d] = P.S(x, y);
      if (Math.abs(d - b) > 4 && ef > 0.06) arrowS(P.ctx, a, b, c, d, M.field, { width: 1.5, tip: 6.6, alpha: eA * ef });
    }
  }

  // Campo B entrante/uscente (⊙ / ⊗) con alone opaco che evita il taglio dell'asse x.
  if (p.showB) {
    for (let i = 2; i < N_COMB; i += 2) {
      const x = -X_EXT + (2 * X_EXT * i) / N_COMB;
      if (p.showProbe !== false && Math.abs(x - xpProbe) < 0.10) continue;
      const f = planeField(x, t, p), ef = endFade(x);
      const frac = Math.abs(f.Bz * C0) / Math.max(p.E0, 1);
      if (frac < 0.10 || ef < 0.08) continue;
      const [cx, cy] = P.S(x, 0);
      drawBSymbol(P.ctx, cx, cy, 3.8 + 3.6 * Math.sqrt(frac), f.Bz >= 0, M, (0.34 + 0.60 * frac) * ef * waveGrow(gW, i), 1.55);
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
      if (!still) probe2Labels.push(tipLabel(P, ox, oy, sxP, syP, LBL.S(fp), M.force));
    }
    if (p.showB && Math.abs(fp.Bz * C0) > 1e-3 * Math.max(p.E0, 1)) {
      drawBSymbol(P.ctx, ox, oy, 9.5, fp.Bz >= 0, M, 0.96, 2.0);
      if (!still) probe2Labels.push({ x: ox, y: oy + 30, text: LBL.B(fp), color: M.vec.B, size: 15 });
    } else {
      drawProbeDot2D(P.ctx, ox, oy, M);
    }
    if (!still && p.showE && Math.abs(eyS - oy) > 10) {
      probe2Labels.push(tipLabel(P, ox, oy, ex, eyS, LBL.E(fp), M.field));
    }
  }
  if (!still) labelAvoid(P, M, probe2Labels);
}

/* ---------------- Dipolo oscillante (copertura completa 360°/4π + B radiante) ---------------- */

// Restituisce i fronti d'onda radiali concentrici (in metri) e intensità/segno di B_z sul lato +x.
function magneticWaveFronts(t, p) {
  const sp = waveSpecs(p), out = [];
  const Thalf = p.lambda / (2 * C_VIS);
  const mMax = Math.floor(t / Thalf + 0.5);
  for (let m = mMax; m >= -2000; m--) {
    const tEmit = (m + 0.5) * Thalf, r = C_VIS * (t - tEmit);
    if (r < 0.12) continue;
    if (r > dipR()) break;
    const sg = Math.sin(sp.omegaVis * tEmit) >= 0 ? 1 : -1;
    const env = smooth01(0.12, 0.28, r) * edgeFade(r);
    out.push({ r, sg, alpha: env * 0.82, frac: env });
  }
  return out;
}

// Anello di raggio rr attorno all'asse ax (versore) centrato in c; con nArr > 0 aggiunge frecce nel verso
// ax × (raggio), cioè antiorario guardando da +ax.
function ringBasis(ax) {
  const h = Math.abs(ax[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  let e1 = [ax[1] * h[2] - ax[2] * h[1], ax[2] * h[0] - ax[0] * h[2], ax[0] * h[1] - ax[1] * h[0]];
  const l = Math.hypot(...e1); e1 = e1.map(v => v / l);
  const e2 = [ax[1] * e1[2] - ax[2] * e1[1], ax[2] * e1[0] - ax[0] * e1[2], ax[0] * e1[1] - ax[1] * e1[0]];
  return [e1, e2];
}
function ringAround(c, ax, rr, color, widthPx, alpha, nArr, sense = 1, arrAlpha = alpha) {
  if (rr < 0.02 || alpha < 0.01) return;
  const [e1, e2] = ringBasis(ax), at = a => [0, 1, 2].map(k => c[k] + rr * (Math.cos(a) * e1[k] + Math.sin(a) * e2[k]));
  const pts = [];
  for (let i = 0; i <= 64; i++) pts.push(at((i / 64) * 2 * Math.PI));
  m3.tube(pts, { color, widthPx, alpha, fadeTail: false });
  const half = Math.min(0.5, 0.11 / rr);
  for (let j = 0; j < nArr; j++) {
    const a0 = ((j + 0.25) / nArr) * 2 * Math.PI;
    m3.arrow(at(a0 - sense * half), at(a0 + sense * half), { color, widthPx: 2.0, tipPx: 8.5, alpha: arrAlpha, halo: false });
  }
}

// Calcola gli anelli chiusi (e i lobi vicini) della funzione di flusso Λ(r,θ,t) = sin²θ · g(r,t) di Hertz.
function buildHertzLoops(t, p, LEVELS = [0.24, 0.54, 0.82]) {
  const rMin = 0.14, rMaxScan = dipR() + 0.45, N_SCAN = Math.max(240, Math.ceil(rMaxScan * 70)), nHalf = 28;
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
        if (rMid > dipR()) continue;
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

// Lunghezza delle frecce della sonda: lineare per campi piccoli, poi satura dolcemente (mai fuori scena).
const PROBE_LMAX = 0.62;
function probeVec3(v, sc) {
  const m = Math.hypot(...v) * sc;
  if (m < 1e-9) return v.map(() => 0);
  const g = (PROBE_LMAX * Math.tanh(m / PROBE_LMAX)) / m;
  return v.map(c => c * sc * g);
}

function drawDipoleSource3D(P, M, V, t, p, gl, k) {
  const qy = dipoleChargeState(t, p).y;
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

// Vettori E, B, S della sonda (comuni a 2D e 3D), in metri sulla scena.
function dipoleProbeVecs(fp, p) {
  const scVis = (1.15 * visAmp(p)) / Math.max(p.E0, 1);
  const [ex, ey, ez] = probeVec3([fp.Ex ?? 0, fp.Ey, fp.Ez ?? 0], scVis);
  const [bx, by, bz] = probeVec3([(fp.Bx ?? 0) * C0, (fp.By ?? 0) * C0, fp.Bz * C0], scVis * 0.82);
  const sLen = fp.Emag > 0.03 * p.E0 ? 0.2 + 0.22 * Math.tanh(fp.Emag / Math.max(p.E0 * 0.3, 1)) : 0;
  return { ex, ey, ez, bx, by, bz, sx: (fp.nx ?? 1) * sLen, sy: (fp.ny ?? 0) * sLen, sz: (fp.nz ?? 0) * sLen };
}

function drawDipoleProbe3D(S, V, t, p, still, k) {
  if (p.showProbe === false) return;
  const { P, M } = S;
  const xp = clamp(p.xp, -1.6, 1.6);
  const fp = dipoleFieldAt(xp, t, p), pv = dipoleProbeVecs(fp, p);
  const gl = m3.is3dActive() && !still;

  if (gl) {
    if (p.showE && Math.hypot(pv.ex, pv.ey, pv.ez) > 0.025) {
      m3.arrow([xp, 0, 0], [xp + pv.ex, pv.ey, pv.ez], { color: M.field, widthPx: 3.0, tipPx: 11.5, alpha: 0.98 * k, halo: true });
    }
    if (p.showB && Math.hypot(pv.bx, pv.by, pv.bz) > 0.025) {
      m3.arrow([xp, 0, 0], [xp + pv.bx, pv.by, pv.bz], { color: M.vec.B, widthPx: 3.0, tipPx: 11.5, alpha: 0.98 * k, halo: true });
    }
    if (p.showS && Math.hypot(pv.sx, pv.sy, pv.sz) > 0.05) {
      m3.arrow([xp, 0, 0], [xp + pv.sx, pv.sy, pv.sz], { color: M.force, widthPx: 2.6, tipPx: 11, alpha: 0.92 * k, halo: true });
    }
  }
  const [ox, oy] = P.S(...V.p(xp, 0, 0));
  drawProbeDot2D(P.ctx, ox, oy, M);

  if (!still && k > 0.25) {
    const [ex, eyS] = P.S(...V.p(xp + pv.ex, pv.ey, pv.ez));
    const [bx, byS] = P.S(...V.p(xp + pv.bx, pv.by, pv.bz));
    const [sxP, syP] = P.S(...V.p(xp + pv.sx, pv.sy, pv.sz));
    // S corre lungo l'asse x: vicino a «x (m)» la sua scritta sale con gradualità invece di finirci sopra.
    const sl = p.showS && tipLabel(P, ox, oy, sxP, syP, LBL.S(fp), M.force, k), ax = AXES?.find(q => q.i === 0);
    if (sl && ax) {
      const w = texBox(P, sl.text, 15).w / 2 + 30, near = 1 - smooth01(w, w + 40, Math.abs(sl.x - ax.x));
      sl.y -= near * Math.max(0, 27 - Math.max(0, ax.y - sl.y)) * (1 - smooth01(20, 44, sl.y - ax.y));
    }
    labelAvoid(P, M, [
      p.showE && tipLabel(P, ox, oy, ex, eyS, LBL.E(fp), M.field, k),
      p.showB && tipLabel(P, ox, oy, bx, byS, LBL.B(fp), M.vec.B, k),
      sl,
    ]);
  }
}

/* ---------------- Regia e flusso (come in «Cariche») ---------------- */

// Flusso lungo le linee: impulsi a cometa nel verso del campo; spento nelle istantanee e con «riduci movimento».
let FLOW_K = null;
function flowArg(p) {
  if (stage.still) return null;
  const tgt = p.flow !== false ? 1 : 0, R = stage.R;
  FLOW_K = FLOW_K == null ? tgt : FLOW_K + (tgt - FLOW_K) * (1 - Math.exp(-R.dt / (tgt ? 0.35 : 0.12)));
  return FLOW_K < 0.004 ? null : { t: R.now, k: FLOW_K };
}

// Create di Manim per le linee 3D (lo shader le traccia una dopo l'altra): riparte quando cambia sig.
const C3 = {};
function create3(key, sig, n) {
  if (stage.still) return null;
  const R = stage.R, c = (C3[key] ??= {});
  if (c.sig !== sig || R.frame - (c.frame ?? -9) > 1) { c.sig = sig; c.t0 = R.now; }
  c.frame = R.frame;
  const t = R.now - c.t0, lag = Math.min(0.045, 0.75 / Math.max(1, n)), create = { t, run: 0.95, lag };
  if (t > create.run + n * lag + 0.1) create.run = 0;
  return create;
}

// Spaccato 3D: metà lontana del volume, come angoli rispetto al piano della sezione (il campo è simmetrico attorno all'asse y).
const HERTZ_BACK = [1, 2, 3, 4, 5].map(i => (Math.PI * i) / 6);

// Anelli di Hertz come linee di campo vere: verso del campo (dir), luce per livello, chiusi quando lo sono.
// dim 3: { cut, back } = sezione sul piano xy e, dietro (z del segno di far), gli stessi anelli ruotati attorno all'asse.
function hertzLines(t, p, dim, far = -1) {
  const out = [], cut = [], back = [];
  for (const lp of buildHertzLoops(t, p, dim === 3 ? [0.3, 0.65] : undefined)) {
    const env = edgeFade(lp.rMid);
    if (env < 0.05) continue;
    const dir = lp.closed ? lp.sgC : -lp.sgC, v = clamp((0.42 + 0.5 * lp.level) * (0.35 + 0.65 * env), 0, 1);
    const src = lp.closed ? [...lp.pts, lp.pts[0]] : lp.pts, n = src.length;
    if (dim === 3) {
      const near = clamp(1.8 / lp.rMid, 0.4, 1), turn = (phi, w, list) => {   // lontano dal dipolo: contesto, non protagonista
        const c = Math.cos(phi), sn = Math.sin(phi) * far, pts = new Float32Array(3 * n), ramp = new Float32Array(n).fill(v * near * w);
        src.forEach(([rho, y], i) => { pts[3 * i] = rho * c; pts[3 * i + 1] = y; pts[3 * i + 2] = rho * sn; });
        list.push({ pts, ramp, dir });
      };
      turn(0, 1, cut); turn(Math.PI, 1, cut);
      if (lp.level < 0.5) for (const phi of HERTZ_BACK) turn(phi, 0.8, back);
      continue;
    }
    for (const side of [1, -1]) out.push({ pts: src.map(([rho, y]) => [side * rho, y]), mags: new Array(n).fill(Math.pow(1000, v)), dir });
  }
  return dim === 3 ? { cut, back } : out;
}

function drawDipole3D(S, V, t, p, still, k) {
  const { P, M } = S;
  const gl = m3.is3dActive() && !still;
  const fronts = magneticWaveFronts(t, p);

  if (gl) {
    // Anelli chiusi di Hertz (E) nel piano meridiano, vivi come le linee di «Cariche»; anelli di B all'equatore.
    if (p.showFronts !== false && p.showE) {
      // La metà lontana cambia lato quando la camera gira: vicino al profilo sfuma, così non salta.
      const side = V.f[2], { cut, back } = hertzLines(t, p, 3, side >= 0 ? -1 : 1), flow = flowArg(p), soft = flow && { ...flow, k: flow.k * 0.5 };
      m3.fieldLines(back, { alpha: 0.3 * k * smooth01(0.05, 0.4, Math.abs(side)), fog: 0.6 * k, fogR: 2.6, widthPx: 1.5 });
      m3.fieldLines(cut, { alpha: k, fog: 0.25 * k, fogR: 2.6, widthPx: 2.4, flow: soft, create: create3('hertz', 'hertz', cut.length) });
    }

    if (p.showB) {
      for (const fr of fronts) {
        const a = fr.alpha * k * clamp(1.8 / fr.r, 0.3, 1);
        if (a < 0.05 || fr.r < 0.24) continue;
        // B_φ è massimo all'equatore: un cerchio per fronte, sul piano orizzontale.
        const rr = fr.r;
        ringAround([0, 0, 0], [0, 1, 0], rr, M.vec.B, 1.7, a * 0.6, 0);
        {
          const spanA = 64 * deg;
          for (const aMid of [45 * deg, 225 * deg]) {
            m3.arcArrow([0, 0, 0], rr, aMid - fr.sg * spanA * 0.5, aMid + fr.sg * spanA * 0.5,
              { axis: 'y', color: M.vec.B, widthPx: 2.1, tipPx: 8.8, alpha: a * 0.9 });
          }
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
  const qy = dipoleChargeState(t, p).y;
  const fronts = magneticWaveFronts(t, p);
  const scVis = (1.15 * visAmp(p)) / Math.max(p.E0, 1);
  const xpProbe = p.showProbe !== false ? clamp(p.xp, -1.6, 1.6) : 99;

  // Anelli chiusi di Hertz (E), vivi e tracciati con la Create di Manim alla prima comparsa.
  if (p.showFronts !== false && p.showE) {
    const lines = hertzLines(t, p, 2), r = stage.R.fieldLines('hertz', 'hertz', lines);
    drawFieldLinesM(P, lines, M, { lo: 1, hi: 1000, ramp: M.rampE, width: 1.8, alpha: 0.95, progress: r.progress, flow: flowArg(p) });
  }

  // Livello 3 — Campo magnetico B_φ (⊙ / ⊗) lungo i massimi di flusso.
  if (p.showB) {
    const elevs = [0];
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

  if (p.showProbe !== false) {
    const xp = xpProbe, fp = dipoleFieldAt(xp, t, p), pv = dipoleProbeVecs(fp, p);
    const [ox, oy] = P.S(xp, 0), [ex, eyS] = P.S(xp + pv.ex, pv.ey);
    const labels = [];
    if (p.showE && Math.hypot(ex - ox, eyS - oy) > 6) {
      arrowS(ctx, ox, oy, ex, eyS, M.field, { width: 3.0, tip: 11, halo: M.bg });
      labels.push(tipLabel(P, ox, oy, ex, eyS, LBL.E(fp), M.field));
    }
    if (p.showS && Math.hypot(pv.sx, pv.sy) > 0.05) {
      const [sxP, syP] = P.S(xp + pv.sx, pv.sy);
      arrowS(ctx, ox, oy, sxP, syP, M.force, { width: 2.7, tip: 10.5, halo: M.bg });
      labels.push(tipLabel(P, ox, oy, sxP, syP, LBL.S(fp), M.force));
    }
    if (p.showB && Math.abs(pv.bz) > 0.02) {
      drawBSymbol(ctx, ox, oy, 6 + 4 * Math.min(1, Math.abs(pv.bz) / PROBE_LMAX), fp.Bz >= 0, M, 0.96, 1.9);
      labels.push({ x: ox, y: oy + 30, text: LBL.B(fp), color: M.vec.B, size: 15 });
    } else {
      drawProbeDot2D(ctx, ox, oy, M);
    }
    if (!still) labelAvoid(P, M, labels);
  }
}

/* ---------------- Esportazione esperimento ---------------- */

const bgWave = background3d('emwave', { default3d: true, labels: false }), bgBirth = background3d('emwave-birth', { default3d: true, labels: false });

export default {
  id: 'emwave',
  title: 'Onde elettromagnetiche',
  subtitle: 'Onda piana 3D (E ⟂ B), nascita del campo da una carica in moto, dipolo oscillante',
  axes: true,
  autoPlay: true,
  dt: 1 / 120,
  params: PARAMS,
  presets: PRESETS,
  graphs,
  theory: THEORY,

  view(p) {
    if (p?.mode === 'birth') return { xmin: -3.1, xmax: 3.1, ymin: -1.75, ymax: 1.75 };
    return { xmin: -2.15, xmax: 2.15, ymin: -1.25, ymax: 1.25 };
  },

  drawBackground(ctx, cam, colors) { (LAST_P?.mode === 'birth' ? bgBirth : bgWave)(ctx, cam, colors); },
  regime(s, p) { return p.mode === 'birth' ? birthRegime(p, s.t) : null; },
  orbit(dx, dy, p) { return orbit3d(p?.mode === 'birth' ? 'emwave-birth' : 'emwave', !!p?.show3d, dx, dy); },

  mount() {
    stage.reset();
    resetBirth();
    clearTimeout(warmTimer);
    warmTimer = setTimeout(() => m3.warm3d(), 800);
  },
  unmount() { resetBirth(); LAST_P = null; clearTimeout(warmTimer); },

  init(p) { return init(p); },
  step(s, dt, p) { step(s, dt, p); },
  done(s) { return done(s); },
  snapshot(s) { return snapshot(s); },
  stateAt(a, b, f) { return stateAt(a, b, f); },
  resumeFrom(s) { return resumeFrom(s); },
  sample(s, p) {
    if (p.mode !== 'birth') return sample(s, p);
    const f = birthProbe(p, s.t);
    return { t: s.t, Ex: f.Ex, Ey: f.Ey, Ez: 0, By_nT: 0, Bz_nT: f.Bz * 1e9, S: f.S };
  },
  formulas(s, p) { return p.mode === 'birth' ? birthFormulas(p, s.t) : formulas(s, p); },

  derivation(p) {
    if (p?.mode === 'birth') return BIRTH_DERIVE;
    return {
      title: 'Campi, velocità della luce e vettore di Poynting',
      steps: [
        { tex: `${CT('E', 'E')} = c\\,${CT('B', 'B')}`, note: 'Nell\'onda piana nel vuoto E e B oscillano in fase e ortogonali' },
        { tex: 'c = \\lambda\\,f = \\frac{1}{\\sqrt{\\varepsilon_0\\,\\mu_0}}', note: 'La velocità di propagazione c vale per tutte le frequenze nel vuoto' },
        { tex: `${CT('acc', 'S')} = \\frac{1}{\\mu_0}\\,|\\vec E \\times \\vec B| = \\frac{${CT('E', 'E')}\\,${CT('B', 'B')}}{\\mu_0}`, note: 'Il vettore di Poynting esprime il flusso di energia (W/m²)' },
        { tex: `${CT('acc', 'S')} = \\frac{${CT('E', 'E')}^2}{\\mu_0\\,c} = c\\,\\varepsilon_0\\,${CT('E', 'E')}^2`, note: 'Sostituendo B = E / c e c² ε₀ μ₀ = 1' },
        { tex: `${CT('acc', 'I')} = ${CT('acc', 'S_{\\mathrm{medio}}')} = \\frac{1}{2}\\,c\\,\\varepsilon_0\\,${CT('E', 'E_0')}^2`, note: 'Media temporale su un periodo di un\'onda sinusoidale' },
        { box: `${CT('acc', 'I')} = \\frac{1}{2}\\,c\\,\\varepsilon_0\\,${CT('E', 'E_0')}^2\\qquad ${CT('B', 'B_0')} = \\frac{${CT('E', 'E_0')}}{c}`, note: 'Intensità media e legame tra le ampiezze E₀ e B₀' },
      ],
    };
  },

  handles(s, p) {
    const out = [];
    const pt = (x, y, z) => (CAM && p.show3d ? CAM.p(x, y, z) : [x, y]);
    if (p.mode === 'birth') {
      if (p.showProbe === false) return out;
      const [px, py] = pt(p.xp, p.yp, 0);
      return [{ id: 'probe', x: px, y: py }];
    }
    if (p.showProbe !== false) {
      const [px, py] = pt(clamp(p.xp, -1.6, 1.6), 0, 0);
      out.push({ id: 'xp', x: px, y: py });
    }
    return out;
  },

  drag(id, wx, wy, p) {
    const [ux, uy] = CAM && p.show3d ? CAM.unproject(wx, wy, 0) : [wx, wy];
    if (id === 'probe') { p.xp = clamp(Math.round(ux * 20) / 20, -1.6, 1.6); p.yp = clamp(Math.round(uy * 20) / 20, -1.2, 1.2); return 'live'; }
    if (id === 'xp') {
      p.xp = clamp(Math.round(ux * 20) / 20, -1.6, 1.6);
      return 'live';
    }
  },

  // La carica a mano si afferra direttamente (gesto proprio, senza soglia e senza ricalcolare il pannello) e resta nel piano
  // delle linee, anche a camera girata.
  pointerDown({ wx, wy, sx, sy, api }) {
    const p = LAST_P;
    if (!p || p.mode !== 'birth' || p.birth !== 'hand') return null;
    const V = p.show3d ? CAM : null, q0 = handPos(), on = (x, y) => (V ? V.unproject(x, y, 0) : [x, y]);
    const [a, b] = api.cam.toScreen(...(V ? V.p(q0[0], q0[1], 0) : q0));
    if (Math.hypot(a - sx, b - sy) > 40) return null;
    const g0 = on(wx, wy);
    KIT.grab = true;
    return {
      move: ({ wx: x, wy: y }) => { const g = on(x, y); handGoal(q0[0] + g[0] - g0[0], q0[1] + g[1] - g0[1]); },
      up: () => { KIT.grab = false; },
    };
  },

  draw(P0, s, p, ui) {
    const S = stage.begin(P0, ui), M = S.M, still = !!ui?.snapshot;
    const t = s.t;
    LAST_P = p;
    {
      // Raggio visibile: l'angolo della vista più lontano dall'origine (in 3D un po' di margine per la prospettiva).
      const b = P0.cam.bounds(), far = Math.max(Math.hypot(b.x0, b.y0), Math.hypot(b.x1, b.y0), Math.hypot(b.x0, b.y1), Math.hypot(b.x1, b.y1));
      VIEW_R = clamp(far * (p.show3d ? 1.1 : 1.06), 2.4, 25);
    }
    if (p.mode === 'birth') {
      // Piano del moto disteso (z verticale): B si alza dal piano. Camera propria, separata da quella delle onde.
      const V = camera3d(S, 'emwave-birth', !!p.show3d, -50 * deg, -22 * deg, { up: 'z' }), k3 = V.k ?? 0, on = k3 > 0.001;
      CAM = p.show3d ? V : null;
      if (on) space3d(S.P, V, { origin: [0, 0, 0], up: 'z', step: 1 });
      drawBirth(S, on ? V : null, s.t, p, still, k3, VIEW_R, KIT);
      if (on && isAxesShown()) axes3d(S.P, V, { origin: [0, 0, 0], lx: 2.4, ly: 1.4, lz: 0.9, step: 0.5, labels: [hasChain(p) ? null : 'x\\ (\\mathrm{m})', 'y', 'z'], size: 15, alpha: 0.3 * k3, snap: still });
      else if (!on && !still) drawPlaneAxes(S.P, M, { unit: 'm', k: 1 });
      return;
    }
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
        AXES = axes3d(S.P, V, { origin: [0, 0, 0], lx: 2.05, ly: 0.95, lz: 0.95, step: 0.5, labels: ['x\\ (\\mathrm{m})', 'y', 'z'], size: 15, alpha: fade, snap: still });
      }
      return;
    }

    if (p.mode === 'dipole') drawDipole2D(S, t, p, still);
    else drawPlaneWave2D(S, t, p, still);
    if (!still) drawPlaneAxes(S.P, M, { unit: 'm', k: 1 });
  },
};
