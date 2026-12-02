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
  C0, C_VIS, C_HAND, V_MAX_HAND, HAND_BOX, PARAMS, PRESETS, handAt,
  waveSpecs, planeField, dipoleChargeState, dipoleFieldAt, hertzStreamG, hertzField2D, fieldAtProbe,
  init, step, done, snapshot, stateAt, resumeFrom, sample, formulas, graphs, THEORY,
} from './emwave-phys.js';

const stage = new Stage();
const X_EXT = 2.10;      // semilunghezza dell'onda lungo x (ampia e leggibile)
const N_COMB = 46;       // vettori equispaziati che disegnano la sinusoide (niente contorno)
const R_MAX_DIP = 2.05;  // raggio massimo delle linee del dipolo radiante (m)

let CAM = null;
let LAST_P = null;

/* ---------------- Carica mossa a mano (libera nel piano xy) ---------------- */

const R_HAND = 3.2;                          // lunghezza delle linee di campo della carica a mano (m)
const H_DT = 1 / 120;                        // passo in tempo ritardato lungo le linee
const H_R0 = 0.07;                           // raggio da cui partono le linee (m)
const H_N = Math.ceil((R_HAND - H_R0) / C_HAND / H_DT) + 1;
const HAND_KEEP = R_HAND / C_HAND + 0.4;     // cronologia necessaria (s)
const HAND_W = 32;                           // pulsazione della molla carica–dito (rad/s): risposta in ~60 ms
const N_HAND_2D = 24;
const HAND_DIRS_3D = fibonacciSphere(26);

let HAND = newHand();
function newHand() { return { x: 0, y: 0, vx: 0, vy: 0, tx: 0, ty: 0, fx: 0, fy: 0, hist: [], lastT: 0, grab: false }; }
function resetHand() { HAND = newHand(); }

// Un passo per fotogramma: la carica è legata al dito da una molla smorzata criticamente (niente rimbalzi,
// accelerazione finita, quindi pieghe con uno spessore) e non supera mai c/2.
function stepHand(now) {
  const H = HAND;
  if (!H.hist.length) {
    H.hist.push({ t: now, x: H.x, y: H.y, vx: 0, vy: 0 });
    H.lastT = now;
    return;
  }
  const dtAll = Math.min(now - H.lastT, 0.05);
  if (dtAll < 1 / 400) return;
  const n = Math.ceil(dtAll / 0.004), dt = dtAll / n, w2 = HAND_W * HAND_W, kf = 1 - Math.exp(-dt / 0.025);
  for (let i = 0; i < n; i++) {
    // Il dito arriva a scatti (un evento per fotogramma): un primo filtro li ammorbidisce prima della molla.
    H.fx += (H.tx - H.fx) * kf; H.fy += (H.ty - H.fy) * kf;
    H.vx += (w2 * (H.fx - H.x) - 2 * HAND_W * H.vx) * dt;
    H.vy += (w2 * (H.fy - H.y) - 2 * HAND_W * H.vy) * dt;
    const v = Math.hypot(H.vx, H.vy);
    if (v > V_MAX_HAND) { H.vx *= V_MAX_HAND / v; H.vy *= V_MAX_HAND / v; }
    H.x += H.vx * dt; H.y += H.vy * dt;
  }
  H.lastT = now;
  H.hist.push({ t: now, x: H.x, y: H.y, vx: H.vx, vy: H.vy });
  while (H.hist.length > 2 && H.hist[1].t < now - HAND_KEEP) H.hist.shift();
}

// Costruzione di Purcell: il punto della linea «emesso» al tempo t − τ in direzione û sta sulla sfera di luce
// |X − r(t−τ)| = c·τ, lungo la retta che esce dalla posizione proiettata r + v·τ. Al primo ordine in v/c:
//   X = r(t−τ) + v⊥·τ + c·τ·û     (v⊥ = componente di v perpendicolare a û)
// A velocità costante le linee escono dritte dalla carica; dopo uno strattone l'interno è già aggiornato e
// l'esterno no: la piega che li raccorda è trasversale (∝ a⊥) e corre via a velocità c.
const _hb = new Float64Array(5 * H_N);
function handBase(t) {
  for (let i = 0; i < H_N; i++) {
    const tau = H_R0 / C_HAND + i * H_DT, q = handAt(HAND.hist, t - tau);
    _hb[5 * i] = q.x; _hb[5 * i + 1] = q.y; _hb[5 * i + 2] = q.vx * tau; _hb[5 * i + 3] = q.vy * tau; _hb[5 * i + 4] = C_HAND * tau;
  }
}
const hbR = i => _hb[5 * i + 4];

// Intensità (0..1) lungo una linea: decresce con la distanza e si accende dove la linea è piegata (radiazione).
function kinkRamp(pts3, ux, uy, uz, out, kink, dim) {
  const N = H_N;
  for (let i = 0; i < N; i++) {
    const a = Math.max(0, i - 1), b = Math.min(N - 1, i + 1);
    const tx = pts3[dim * b] - pts3[dim * a], ty = pts3[dim * b + 1] - pts3[dim * a + 1];
    const tz = dim === 3 ? pts3[3 * b + 2] - pts3[3 * a + 2] : 0;
    const tl = Math.hypot(tx, ty, tz) || 1;
    const cx = (ty * uz - tz * uy) / tl, cy = (tz * ux - tx * uz) / tl, cz = (tx * uy - ty * ux) / tl;
    const kk = Math.min(1, Math.hypot(cx, cy, cz) * 1.6);
    kink[i] = kk;
    const r = hbR(i), base = 0.62 - 0.26 * Math.min(1, r / 2.6);
    out[i] = Math.max(base, Math.min(1, 0.5 + 0.6 * kk) * (kk > 0.04 ? 1 : 0));
  }
}

function buildHandLines(t, dim) {
  handBase(t);
  const lines = [];
  const nDirs = dim === 3 ? HAND_DIRS_3D.length / 3 : N_HAND_2D;
  for (let k = 0; k < nDirs; k++) {
    let ux, uy, uz;
    if (dim === 3) { ux = HAND_DIRS_3D[3 * k]; uy = HAND_DIRS_3D[3 * k + 1]; uz = HAND_DIRS_3D[3 * k + 2]; }
    else { const th = ((k + 0.5) / nDirs) * 2 * Math.PI; ux = Math.cos(th); uy = Math.sin(th); uz = 0; }
    const flat = new Float32Array(dim * H_N);
    for (let i = 0; i < H_N; i++) {
      const j = 5 * i, R = _hb[j + 4], dx = _hb[j + 2], dy = _hb[j + 3], par = dx * ux + dy * uy;
      flat[dim * i] = _hb[j] + dx - par * ux + R * ux;
      flat[dim * i + 1] = _hb[j + 1] + dy - par * uy + R * uy;
      if (dim === 3) flat[3 * i + 2] = -par * uz + R * uz;
    }
    const val = new Float32Array(H_N), kink = new Float32Array(H_N);
    kinkRamp(flat, ux, uy, uz, val, kink, dim);
    if (dim === 3) { lines.push({ pts: flat, ramp: val, dir: 1, kink, u: [ux, uy, uz] }); continue; }
    const pts = new Array(H_N), mags = new Array(H_N);
    for (let i = 0; i < H_N; i++) { pts[i] = [flat[2 * i], flat[2 * i + 1]]; mags[i] = Math.pow(1000, val[i]); }
    lines.push({ pts, mags, dir: 1, kink, u: [ux, uy, 0] });
  }
  return lines;
}

// Massimi locali della piega lungo una linea (dove disegnare B, perpendicolare al foglio).
function kinkPeaks(kink, thr = 0.34) {
  const out = [];
  for (let i = 8; i < H_N - 3; i++) {
    const v = kink[i];
    if (v < thr) continue;
    let ok = true;
    for (let j = i - 6; j <= i + 6 && ok; j++) if (j !== i && j >= 0 && j < H_N && kink[j] > v) ok = false;
    if (ok) { out.push(i); i += 6; }
  }
  return out;
}

const waveClock = (s, p) => (p.mode === 'dipole' && p.drive === 'hand' ? performance.now() / 1000 : s.t);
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

// Restituisce i fronti d'onda radiali concentrici (in metri) e intensità/segno di B_z sul lato +x.
function magneticWaveFronts(t, p) {
  const sp = waveSpecs(p), out = [];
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

// Scia degli ultimi 0,6 s: aiuta a leggere quale strattone ha prodotto quale piega.
function handTrail(span = 0.6) {
  const h = HAND.hist, out = [];
  if (!h.length) return out;
  const t1 = h[h.length - 1].t;
  for (let i = h.length - 1; i >= 0 && h[i].t > t1 - span; i -= 2) out.push([h[i].x, h[i].y, (t1 - h[i].t) / span]);
  return out;
}

function drawHandTrail2D(P, M) {
  const tr = handTrail(), ctx = P.ctx;
  if (tr.length < 2) return;
  ctx.save();
  ctx.strokeStyle = M.pos; ctx.lineCap = 'round'; ctx.lineWidth = 2.4;
  for (let i = 1; i < tr.length; i++) {
    const [a, b] = P.S(tr[i - 1][0], tr[i - 1][1]), [c, d] = P.S(tr[i][0], tr[i][1]);
    if (Math.hypot(c - a, d - b) < 0.3) continue;
    ctx.globalAlpha = 0.42 * (1 - tr[i][2]) ** 2;
    ctx.beginPath(); ctx.moveTo(a, b); ctx.lineTo(c, d); ctx.stroke();
  }
  ctx.restore();
}

function drawHandCharge(P, M, V, gl, k) {
  if (gl) {
    const tr = handTrail();
    if (tr.length > 2) m3.tube(tr.map(([x, y]) => [x, y, 0]).reverse(), { color: M.pos, widthPx: 2.2, alpha: 0.45 * k, fadeTail: true });
    m3.sphere([HAND.x, HAND.y, 0], 0.058, { color: M.pos, glow: true, alpha: 0.97 * k });
  }
  const [qx, qy] = P.S(...V.p(HAND.x, HAND.y, 0));
  if (!gl) { chargeDisk(P.ctx, qx, qy, 12, 1, M, HAND.grab); return; }
  const ctx = P.ctx;
  ctx.save();
  ctx.globalAlpha = k; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(qx - 5, qy); ctx.lineTo(qx + 5, qy); ctx.moveTo(qx, qy - 5); ctx.lineTo(qx, qy + 5); ctx.stroke();
  if (HAND.grab) {
    ctx.strokeStyle = M.sel; ctx.setLineDash([5, 4]); ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(qx, qy, 20, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.restore();
}

// Lunghezza delle frecce della sonda: lineare per campi piccoli, poi satura dolcemente (mai fuori scena).
const PROBE_LMAX = 0.62;
function probeVec(ex, ey, sc) {
  const m = Math.hypot(ex, ey) * sc;
  if (m < 1e-9) return [0, 0];
  const g = (PROBE_LMAX * Math.tanh(m / PROBE_LMAX)) / m;
  return [ex * sc * g, ey * sc * g];
}

function drawDipoleSource3D(P, M, V, t, p, gl, k) {
  const qy = dipoleChargeState(t, p, HAND.hist).y;
  if (p.drive === 'hand') {
    drawHandCharge(P, M, V, gl, k);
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

// Vettori E, B, S della sonda (comuni a 2D e 3D): E nel piano xy, B lungo z, S lungo la direzione di arrivo n̂.
function dipoleProbeVecs(fp, p) {
  const scVis = (1.15 * visAmp(p)) / Math.max(p.E0, 1);
  const [ex, ey] = probeVec(fp.Ex ?? 0, fp.Ey, scVis);
  const [bz] = probeVec(fp.Bz * C0, 0, scVis * 0.82);
  const sLen = fp.Emag > 1e-3 ? 0.2 + 0.22 * Math.tanh(fp.Emag / Math.max(p.E0 * 0.3, 1)) : 0;
  return { ex, ey, bz, sx: (fp.nx ?? 1) * sLen, sy: (fp.ny ?? 0) * sLen };
}

function drawDipoleProbe3D(S, V, t, p, still, k) {
  if (p.showProbe === false) return;
  const { P, M } = S;
  const xp = clamp(p.xp, -1.6, 1.6);
  const fp = dipoleFieldAt(xp, t, p, HAND.hist), pv = dipoleProbeVecs(fp, p);
  const gl = m3.is3dActive() && !still;

  if (gl) {
    if (p.showE && Math.hypot(pv.ex, pv.ey) > 0.025) {
      m3.arrow([xp, 0, 0], [xp + pv.ex, pv.ey, 0], { color: M.field, widthPx: 3.0, tipPx: 11.5, alpha: 0.98 * k, halo: true });
    }
    if (p.showB && Math.abs(pv.bz) > 0.025) {
      m3.arrow([xp, 0, 0], [xp, 0, pv.bz], { color: M.vec.spring, widthPx: 3.0, tipPx: 11.5, alpha: 0.98 * k, halo: true });
    }
    if (p.showS && Math.hypot(pv.sx, pv.sy) > 0.05) {
      m3.arrow([xp, 0, 0], [xp + pv.sx, pv.sy, 0], { color: M.force, widthPx: 2.6, tipPx: 11, alpha: 0.92 * k, halo: true });
    }
  }
  const [ox, oy] = P.S(...V.p(xp, 0, 0));
  drawProbeDot2D(P.ctx, ox, oy, M);

  if (!still && k > 0.25) {
    const [ex, eyS] = P.S(...V.p(xp + pv.ex, pv.ey, 0));
    const [bx, byS] = P.S(...V.p(xp, 0, pv.bz));
    const [sxP, syP] = P.S(...V.p(xp + pv.sx, pv.sy, 0));
    const nudge = (ax, ay) => {
      const dx = ax - ox, dy = ay - oy, d = Math.hypot(dx, dy);
      return d < 16 ? null : { x: ax + (dx / d) * 16, y: ay + (dy / d) * 16 };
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
        for (const [plane, alphaMul, wPx] of [['xy', 1.0, 1.85]]) {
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
        wireCircle3D(fr.r, 'xz', M.vec.spring, 1.5, a * 0.55);
        const spanA = 64 * deg;
        for (const aMid of [45 * deg, 225 * deg]) {
          m3.arcArrow([0, 0, 0], fr.r, aMid - fr.sg * spanA * 0.5, aMid + fr.sg * spanA * 0.5,
            { axis: 'y', color: M.vec.spring, widthPx: 2.1, tipPx: 8.8, alpha: a * 0.90 });
        }
      }
    }
  } else if (gl) {
    // Carica a mano: linee di Purcell in 3D (B si legge sulla sonda: frecce su ogni piega affollerebbero la scena).
    if (p.showE !== false) {
      const lines = buildHandLines(t, 3);
      m3.fieldLines(lines, { alpha: k, fog: 0.6 * k, fogR: 2.6, ramp: rampE(M), widthPx: 2.0 });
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
          const alpha = (0.26 + 0.5 * sat) * (1 - smooth01(1.65, 2.08, r));
          const [a, b] = P.S(gx - vx, gy - vy), [c, d] = P.S(gx + vx, gy + vy);
          if (Math.hypot(c - a, d - b) > 3.5) arrowS(ctx, a, b, c, d, M.field, { width: 1.35, tip: 5.6, alpha });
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
    // Carica a mano: linee di Purcell; la piega (radiazione) si accende e corre via a velocità c.
    const lines = buildHandLines(t, 2);
    drawHandTrail2D(P, M);
    if (p.showE !== false) {
      drawFieldLinesM(P, lines, M, { lo: 1, hi: 1000, ramp: rampE(M), width: 1.7, alpha: 0.95 });
    }
    // B ⟂ al foglio nelle pieghe, a metà tra due linee vicine: B = n̂ × E / c.
    if (p.showB) {
      for (let k = 1; k < lines.length; k += 3) {
        const L = lines[k], L2 = lines[(k + 1) % lines.length];
        const peaks = kinkPeaks(L.kink, 0.45).sort((i, j) => L.kink[j] - L.kink[i]).slice(0, 2);
        for (const i of peaks) {
          const a = Math.max(0, i - 1), b = Math.min(H_N - 1, i + 1);
          const tx = L.pts[b][0] - L.pts[a][0], ty = L.pts[b][1] - L.pts[a][1];
          const bz = L.u[0] * ty - L.u[1] * tx;
          const kk = 0.5 * (L.kink[i] + L2.kink[i]), r = hbR(i);
          if (kk < 0.4 || Math.abs(bz) < 1e-9) continue;
          const wx = 0.5 * (L.pts[i][0] + L2.pts[i][0]), wy = 0.5 * (L.pts[i][1] + L2.pts[i][1]);
          if (Math.abs(wx - xpProbe) < 0.14 && Math.abs(wy) < 0.14) continue;
          const [cx, cy] = P.S(wx, wy);
          drawBSymbol(ctx, cx, cy, 3.4 + 3.6 * kk, bz > 0, M, Math.min(1, 1.25 * kk) * (1 - smooth01(2.0, 2.7, r)), 1.5);
        }
      }
    }
    const [qx, qyS] = P.S(HAND.x, HAND.y);
    chargeDisk(ctx, qx, qyS, 12, 1, M, HAND.grab);
  }

  if (p.showProbe !== false) {
    const xp = xpProbe, fp = dipoleFieldAt(xp, t, p, HAND.hist), pv = dipoleProbeVecs(fp, p);
    const [ox, oy] = P.S(xp, 0), [ex, eyS] = P.S(xp + pv.ex, pv.ey);
    const labels = [];
    const nudge = (ax, ay, gap = 15) => {
      const dx = ax - ox, dy = ay - oy, d = Math.hypot(dx, dy);
      return d < 10 ? null : { x: ax + (dx / d) * gap, y: ay + (dy / d) * gap };
    };
    if (p.showE && Math.hypot(ex - ox, eyS - oy) > 6) {
      arrowS(ctx, ox, oy, ex, eyS, M.field, { width: 3.0, tip: 11, halo: M.bg });
      const n = nudge(ex, eyS);
      if (n) labels.push({ ...n, text: '\\vec E', color: M.field });
    }
    if (p.showS && Math.hypot(pv.sx, pv.sy) > 0.05) {
      const [sxP, syP] = P.S(xp + pv.sx, pv.sy);
      arrowS(ctx, ox, oy, sxP, syP, M.force, { width: 2.7, tip: 10.5, halo: M.bg });
      const n = nudge(sxP, syP);
      if (n) labels.push({ ...n, text: '\\vec S', color: M.force });
    }
    if (p.showB && Math.abs(pv.bz) > 0.02) {
      drawBSymbol(ctx, ox, oy, 6 + 4 * Math.min(1, Math.abs(pv.bz) / PROBE_LMAX), fp.Bz >= 0, M, 0.96, 1.9);
      labels.push({ x: ox - 17, y: oy + 18, text: '\\vec B', color: M.vec.spring });
    } else {
      drawProbeDot2D(ctx, ox, oy, M);
    }
    if (!still) labelAvoid(P, M, labels);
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
  formulas(s, p) { return formulas(s, p, HAND.hist, waveClock(s, p)); },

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
    return out;
  },

  drag(id, wx, wy, p) {
    const [ux, uy] = CAM && p.show3d ? CAM.unproject(wx, wy, 0) : [wx, wy];
    if (id === 'xp') {
      p.xp = clamp(Math.round(ux * 20) / 20, -1.6, 1.6);
      return 'live';
    }
  },

  // La carica a mano si afferra direttamente (gesto proprio, senza soglia e senza ricalcolare il pannello):
  // segue il dito in tutto il piano xy e in 3D scorre sul piano z = 0.
  pointerDown({ wx, wy, sx, sy, api }) {
    const p = LAST_P;
    if (!p || p.mode !== 'dipole' || p.drive !== 'hand') return null;
    const d3 = !!(CAM && p.show3d);
    const [qx, qy] = d3 ? CAM.p(HAND.x, HAND.y, 0) : [HAND.x, HAND.y];
    const [a, b] = api.cam.toScreen(qx, qy);
    if (Math.hypot(a - sx, b - sy) > 36) return null;
    const onPlane = (x, y) => (d3 ? CAM.unproject(x, y, 0) : [x, y]);
    const [u0, v0] = onPlane(wx, wy), ox = HAND.x - u0, oy = HAND.y - v0;
    HAND.grab = true;
    return {
      move: ({ wx: x, wy: y }) => {
        const [u, v] = onPlane(x, y);
        HAND.tx = clamp(u + ox, -HAND_BOX.x, HAND_BOX.x);
        HAND.ty = clamp(v + oy, -HAND_BOX.y, HAND_BOX.y);
      },
      up: () => { HAND.grab = false; },
    };
  },

  draw(P0, s, p, ui) {
    const S = stage.begin(P0, ui), M = S.M, still = !!ui?.snapshot;
    const t = waveClock(s, p);
    LAST_P = p;
    if (window.fisica) { window.fisica.emHand = HAND; window.fisica.emCam = CAM; }   // solo con ?debug
    if (p.mode === 'dipole' && p.drive === 'hand') stepHand(t);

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
