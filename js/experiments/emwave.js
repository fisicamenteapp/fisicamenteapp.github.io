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
  C0, C_VIS, C_HAND, V_MAX_HAND, HAND_BOX, PARAMS, PRESETS, handAt, handAccel,
  waveSpecs, planeField, dipoleChargeState, dipoleFieldAt, hertzStreamG, hertzField2D, fieldAtProbe,
  init, step, done, snapshot, stateAt, resumeFrom, sample, formulas, graphs, THEORY,
} from './emwave-phys.js';

const stage = new Stage();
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

/* ---------------- Carica mossa a mano (libera nel piano xy) ---------------- */

const H_DT = 1 / 75;                         // passo in tempo ritardato lungo le linee
const H_R0 = 0.07;                           // raggio da cui partono le linee (m)
const H_NMAX = 1200;                         // punti massimi per linea (passo che si allarga lontano)
let H_N = 0;                                 // punti usati nel fotogramma corrente
const handR = () => Math.max(3.2, VIEW_R);   // lunghezza delle linee della carica a mano (m)
const HAND_W = 40;                           // molla dell'arresto, quando si lascia la carica (rad/s)
const HAND_K = 22;                           // correzione di posizione mentre si trascina (1/s)
const N_HAND_2D = 24;
// In 3D: un ventaglio pieno nel piano della carica (la stessa figura del 2D, vista in prospettiva) e due coni
// più tenui a ±50° che danno il volume senza affollare la scena. [ux, uy, uz, peso]
const HAND_DIRS_3D = (() => {
  const out = [];
  for (let k = 0; k < 24; k++) { const a = ((k + 0.5) / 24) * 2 * Math.PI; out.push([Math.cos(a), Math.sin(a), 0, 1]); }
  for (const el of [50, -50]) {
    const ce = Math.cos(el * Math.PI / 180), se = Math.sin(el * Math.PI / 180);
    for (let k = 0; k < 8; k++) { const a = ((k + (el > 0 ? 0 : 0.5)) / 8) * 2 * Math.PI; out.push([ce * Math.cos(a), ce * Math.sin(a), se, 0.55]); }
  }
  return out;
})();

let HAND = newHand();
function newHand() {
  return {
    x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, tx: 0, ty: 0, tz: 0, fx: 0, fy: 0, fz: 0, hist: [], lastT: 0, grab: false,
    // Dito: ultima posizione (p1, all'istante tEv) e velocità media degli ultimi ~30 ms (vf).
    p1: [0, 0, 0], vf: [0, 0, 0], tEv: 0,
  };
}
function resetHand() { HAND = newHand(); }

// Un passo per fotogramma: la carica è legata al dito da una molla smorzata criticamente (niente rimbalzi,
// accelerazione finita, quindi pieghe con uno spessore). Nessun limite di velocità: segue il dito anche oltre c.
function stepHand(now) {
  const H = HAND;
  if (!H.hist.length) {
    H.hist.push({ t: now, x: H.x, y: H.y, z: H.z, vx: 0, vy: 0, vz: 0 });
    H.lastT = now;
    return;
  }
  const dtAll = Math.min(now - H.lastT, 0.05);
  if (dtAll < 1 / 400) return;
  const n = Math.ceil(dtAll / 0.003), dt = dtAll / n, w = HAND_W, w2 = w * w, kv = 1 - Math.exp(-dt / 0.02);
  for (let i = 0; i < n; i++) {
    if (H.grab) {
      // Gli eventi del dito arrivano a gradini (uno per fotogramma, proprio prima del disegno): seguire la loro
      // posizione darebbe velocità a scatti, che sulle linee lontane (spostamento v⊥·τ) diventano un tremolio.
      // La carica segue invece la velocità del dito, mediata su ~50 ms, più una piccola correzione che la tiene
      // sotto il polpastrello: velocità continua, linee che scorrono lisce.
      const ts = H.lastT + (i + 1) * dt, since = ts - H.tEv;
      if (since > 0.03) { const d = 1 - Math.exp(-dt / 0.02); for (let k = 0; k < 3; k++) H.vf[k] -= H.vf[k] * d; }
      const ex = Math.min(Math.max(since, 0), 0.03);
      const goal = [0, 1, 2].map(k => H.p1[k] + H.vf[k] * ex), pos = [H.x, H.y, H.z];
      const want = [0, 1, 2].map(k => H.vf[k] + HAND_K * (goal[k] - pos[k]));
      H.vx += (want[0] - H.vx) * kv; H.vy += (want[1] - H.vy) * kv; H.vz += (want[2] - H.vz) * kv;
    } else {
      // Lasciata: si ferma sull'ultimo punto con una molla smorzata criticamente (lo stop è uno strattone pulito).
      H.vx += (w2 * (H.tx - H.x) - 2 * w * H.vx) * dt;
      H.vy += (w2 * (H.ty - H.y) - 2 * w * H.vy) * dt;
      H.vz += (w2 * (H.tz - H.z) - 2 * w * H.vz) * dt;
    }
    const v = Math.hypot(H.vx, H.vy, H.vz);
    if (v > V_MAX_HAND) { const g = V_MAX_HAND / v; H.vx *= g; H.vy *= g; H.vz *= g; }
    H.x += H.vx * dt; H.y += H.vy * dt; H.z += H.vz * dt;
  }
  H.lastT = now;
  H.hist.push({ t: now, x: H.x, y: H.y, z: H.z, vx: H.vx, vy: H.vy, vz: H.vz });
  const keep = handR() / C_HAND + 0.4;   // cronologia necessaria (s)
  while (H.hist.length > 2 && H.hist[1].t < now - keep) H.hist.shift();
}

// Linee «a corda»: il punto a distanza R lungo la direzione û sta in r(t − R/c) + R·û, cioè ripete con ritardo
// la posizione della carica. Vicino alla carica coincide con la costruzione di Purcell; lontano è più docile
// (non estrapola la velocità), quindi uno strattone produce una piega netta che corre via a velocità c.
const HB = 7, _hb = new Float64Array(HB * H_NMAX);
function handBase(t) {
  // Passo in tempo ritardato: fine vicino alla carica (pieghe nitide), più largo lontano, dove le linee sono dritte.
  const Rmax = handR();
  let tau = H_R0 / C_HAND, i = 0;
  for (; i < H_NMAX; i++) {
    const q = handAt(HAND.hist, t - tau), j = HB * i, R = C_HAND * tau;
    _hb[j] = q.x; _hb[j + 1] = q.y; _hb[j + 2] = q.z;
    _hb[j + 3] = q.vx * tau; _hb[j + 4] = q.vy * tau; _hb[j + 5] = q.vz * tau; _hb[j + 6] = R;
    if (R >= Rmax) { i++; break; }
    tau += H_DT * Math.max(1, R / 2.5);
  }
  H_N = i;
}
const hbR = i => _hb[HB * i + 6];

// Intensità (0..1) lungo una linea: decresce con la distanza e si accende dove la linea è piegata (radiazione).
// Luce lungo una linea: decresce con la distanza e si accende solo dove la corda si piega (curvatura), non dove
// è soltanto inclinata: così dopo uno strattone brilla la piega che corre via, non tutta la scena.
function kinkRamp(pts3, n, Rs, ux, uy, uz, out, kink, dim) {
  const P = (i, k) => pts3[dim * i + k];
  for (let i = 0; i < n; i++) {
    let ang = 0;
    if (i > 0 && i < n - 1) {
      const ax = P(i, 0) - P(i - 1, 0), ay = P(i, 1) - P(i - 1, 1), az = dim === 3 ? P(i, 2) - P(i - 1, 2) : 0;
      const bx = P(i + 1, 0) - P(i, 0), by = P(i + 1, 1) - P(i, 1), bz = dim === 3 ? P(i + 1, 2) - P(i, 2) : 0;
      const la = Math.hypot(ax, ay, az), lb = Math.hypot(bx, by, bz);
      if (la > 1e-9 && lb > 1e-9) ang = Math.acos(clamp((ax * bx + ay * by + az * bz) / (la * lb), -1, 1));
    }
    kink[i] = Math.min(1, ang * 4);   // ~15° di piega tra due tratti: luce piena
  }
  // Un filo di morbidezza: la luce si allarga di un punto per lato, senza sfarfallare da un fotogramma all'altro.
  for (let i = 0; i < n; i++) {
    const kk = Math.max(kink[i], 0.6 * (i > 0 ? kink[i - 1] : 0), 0.6 * (i < n - 1 ? kink[i + 1] : 0));
    const r = Rs[i], base = (0.5 - 0.22 * Math.min(1, r / 2.6)) * (0.35 + 0.65 * edgeFade(r));
    out[i] = Math.max(base, Math.min(1, 0.35 + 0.65 * kk) * (kk > 0.06 ? 1 : 0));
  }
}

// Una linea della carica a mano. Se la carica ha superato c (segue il dito, che può essere più veloce della luce),
// alcuni punti tornerebbero indietro lungo û e la linea si ripiegherebbe: si tengono solo i punti che avanzano,
// e al loro posto resta uno «strappo» dritto. Con v < c non si scarta nulla.
function buildHandLines(t, dim) {
  handBase(t);
  const lines = [];
  const nDirs = dim === 3 ? HAND_DIRS_3D.length : N_HAND_2D;
  const flat = new Float32Array(dim * H_N), Rs = new Float32Array(H_N);
  for (let k = 0; k < nDirs; k++) {
    let ux, uy, uz, wgt = 1;
    if (dim === 3) [ux, uy, uz, wgt] = HAND_DIRS_3D[k];
    else { const th = ((k + 0.5) / nDirs) * 2 * Math.PI; ux = Math.cos(th); uy = Math.sin(th); uz = 0; }
    let n = 0, best = -Infinity;
    for (let i = 0; i < H_N; i++) {
      const j = HB * i, R = _hb[j + 6];
      const zq = dim === 3 ? _hb[j + 2] : 0;
      const prog = _hb[j] * ux + _hb[j + 1] * uy + zq * uz + R;   // avanzamento lungo û (v⊥ non conta)
      if (prog <= best + 1e-4) continue;
      best = prog;
      // Linee come corde attaccate alla carica: il punto a distanza R ripete la posizione che la carica aveva
      // all'istante t − R/c. Lo spostamento non supera mai quello della carica (niente linee impazzite lontano)
      // e la piega di radiazione corre lungo la corda a velocità c.
      flat[dim * n] = _hb[j] + R * ux;
      flat[dim * n + 1] = _hb[j + 1] + R * uy;
      if (dim === 3) flat[3 * n + 2] = zq + R * uz;
      Rs[n] = R; n++;
    }
    if (n < 2) continue;
    const val = new Float32Array(n), kink = new Float32Array(n);
    kinkRamp(flat, n, Rs, ux, uy, uz, val, kink, dim);
    const R = Rs.slice(0, n);
    if (dim === 3) {
      if (wgt < 1) for (let i = 0; i < n; i++) val[i] *= wgt;
      lines.push({ pts: flat.slice(0, 3 * n), ramp: val, dir: 1, kink, R, u: [ux, uy, uz] });
      continue;
    }
    // Sui tratti dritti basta un punto ogni cinque: il disegno (colore per tratto, impulsi) costa molto meno,
    // e le pieghe restano campionate a piena risoluzione.
    const pts = [], mags = [], Rk = [], kk = [];
    for (let i = 0; i < n; i++) {
      const bent = kink[i] > 0.02 || (i > 0 && kink[i - 1] > 0.02) || (i < n - 1 && kink[i + 1] > 0.02);
      if (!bent && i % 5 && i !== n - 1) continue;
      pts.push([flat[2 * i], flat[2 * i + 1]]); mags.push(Math.pow(1000, val[i])); Rk.push(R[i]); kk.push(kink[i]);
    }
    lines.push({ pts, mags, dir: 1, kink: kk, R: Float32Array.from(Rk), u: [ux, uy, 0] });
  }
  return lines;
}

// Gusci di radiazione: ogni strattone (massimo locale di |a| nella cronologia) emette una sfera di luce di raggio
// c·τ centrata nella posizione ritardata. Sul guscio E_rad ∝ n̂ × (n̂ × a) segue i meridiani attorno ad a e
// B = n̂ × E / c ∝ a × n̂ gira sui paralleli: sono gli anelli di B che si allontanano dalla carica.
const A_SHELL = 35;   // accelerazione minima (m/s²) perché un guscio si disegni
function radShells(t) {
  const out = [], h = HAND.hist;
  if (h.length < 4) return out;
  const tauMax = handR() / C_HAND, dT = 1 / 120;
  let m2 = 0, m1 = 0, a1 = null;
  for (let tau = 0; tau <= tauMax + dT; tau += dT) {
    const a = handAccel(h, t - tau), m = Math.hypot(a.ax, a.ay, a.az);
    if (m1 > A_SHELL && m1 >= m2 && m1 > m) {
      const tauP = tau - dT, R = C_HAND * tauP;
      if (R > 0.25) out.push({ R, m: m1, a: [a1.ax / m1, a1.ay / m1, a1.az / m1], c: handAt(h, t - tauP) });
    }
    m2 = m1; m1 = m; a1 = a;
  }
  // Solo gli strattoni veri: i più intensi, ben separati tra loro (almeno 0,15 s), al massimo tre.
  out.sort((x, y) => y.m - x.m);
  const pick = [];
  for (const sh of out) {
    if (pick.length >= 3) break;
    if (pick.every(q => Math.abs(q.R - sh.R) > 0.15 * C_HAND)) pick.push(sh);
  }
  return pick;
}
const shellAlpha = sh => Math.min(1, sh.m / 35) * edgeFade(sh.R) * (0.5 + 0.5 * Math.min(1, 1.6 / sh.R));

function drawShells3D(t, M, k) {
  for (const sh of radShells(t)) {
    const w = shellAlpha(sh) * k;
    if (w < 0.04) continue;
    const c = [sh.c.x, sh.c.y, sh.c.z];
    for (const th of [90 * deg, 55 * deg, 125 * deg]) {
      const st = Math.sin(th), ct = Math.cos(th), wt = w * (th === 90 * deg ? 1 : 0.6);
      const cc = c.map((v, i) => v + sh.a[i] * sh.R * ct);
      ringAround(cc, sh.a, sh.R * st, M.vec.spring, 1.7, wt * 0.6, th === 90 * deg ? 4 : 2, 1, wt * 0.95);
    }
  }
}

// 2D: il guscio tagliato dal piano xy è una circonferenza; B è perpendicolare al foglio (⊙ / ⊗), più forte dove
// la direzione di osservazione è perpendicolare all'accelerazione.
function drawShells2D(P, M, t, xpProbe) {
  const ctx = P.ctx;
  for (const sh of radShells(t)) {
    const w = shellAlpha(sh);
    if (w < 0.04) continue;
    const [cx, cy] = P.S(sh.c.x, sh.c.y), rPx = sh.R * P.cam.scale;
    ctx.save();
    ctx.strokeStyle = M.vec.spring; ctx.lineWidth = 1.2; ctx.globalAlpha = 0.22 * w; ctx.setLineDash([4, 6]);
    ctx.beginPath(); ctx.arc(cx, cy, rPx, 0, 2 * Math.PI); ctx.stroke();
    ctx.restore();
    const nSym = clamp(Math.round((2 * Math.PI * rPx) / 70), 8, 28);
    for (let j = 0; j < nSym; j++) {
      const ph = ((j + 0.5) / nSym) * 2 * Math.PI, nx = Math.cos(ph), ny = Math.sin(ph);
      const bz = sh.a[0] * ny - sh.a[1] * nx;
      if (Math.abs(bz) < 0.3) continue;
      const wx = sh.c.x + sh.R * nx, wy = sh.c.y + sh.R * ny;
      if (Math.abs(wx - xpProbe) < 0.14 && Math.abs(wy) < 0.14) continue;
      const [sx, sy] = P.S(wx, wy);
      drawBSymbol(ctx, sx, sy, 3.4 + 3.4 * Math.abs(bz), bz > 0, M, w * Math.abs(bz), 1.5);
    }
  }
}


const waveClock = (s, p) => (p.mode === 'dipole' && p.drive === 'hand' ? performance.now() / 1000 : s.t);
const visAmp = p => 0.44 + 0.56 * (clamp(p.E0, 10, 300) / 300);
// LaggedStart di Manim per il pettine dell'onda: g (0 → 1) avanza, le frecce crescono da sinistra a destra.
const waveGrow = (g, i) => { const u = clamp((g * 1.6 - (0.6 * i) / N_COMB) / 1, 0, 1); return u * u * (3 - 2 * u); };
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
  const xpProbe = clamp(p.xp, -1.6, 1.6);
  const gW = stage.replay('wave', `${p.pol}:3`, 1.3);

  // Onda piana come pura serie di vettori ortogonali E (oro) e B (verde acqua), senza contorno né veli.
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
      probeLabels.push(
        p.showE && tipLabel(P, ox, oy, ex, eyS, LBL.E(fp), M.field, k),
        p.showB && tipLabel(P, ox, oy, bx, byS, LBL.B(fp), M.vec.spring, k),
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
      if (!still) probe2Labels.push({ x: ox, y: oy + 30, text: LBL.B(fp), color: M.vec.spring, size: 15 });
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

// Scia degli ultimi 0,6 s: aiuta a leggere quale strattone ha prodotto quale piega.
function handTrail(span = 0.6) {
  const h = HAND.hist, out = [];
  if (!h.length) return out;
  const t1 = h[h.length - 1].t;
  for (let i = h.length - 1; i >= 0 && h[i].t > t1 - span; i -= 2) out.push([h[i].x, h[i].y, (t1 - h[i].t) / span, h[i].z]);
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

// Carica alla Manim, come in «Cariche»: disco con alone (anche in 3D, disegnato sopra la scena), etichetta q e,
// mentre si muove, la velocità in unità di c.
function drawHandDisk(P, M, a, b, k = 1) {
  const ctx = P.ctx, r = 15;
  ctx.save();
  ctx.globalAlpha = k;
  if (HAND.grab) {
    ctx.globalAlpha = (M.dark ? 0.28 : 0.18) * k; ctx.fillStyle = M.pos;
    ctx.beginPath(); ctx.arc(a, b, r + 9, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = k;
  }
  chargeDisk(ctx, a, b, HAND.grab ? r * 1.09 : r, 1, M, false);
  ctx.restore();
  const beta = Math.hypot(HAND.vx, HAND.vy, HAND.vz) / C_HAND;
  // Oltre c la carica segue il dito ma non è più fisica: l'etichetta lo dice.
  const vb = (beta < 10 ? beta.toFixed(2) : beta.toFixed(1)).replace('.', '{,}');
  const lab = beta < 0.04 ? 'q' : beta < 1 ? `q\\qquad v = ${vb}\\,c` : `q\\qquad v = ${vb}\\,c > c`;
  tex(P, a, b + r + 16, lab, { size: 16, color: M.text, halo: M.bg, alpha: k });
}

function drawHandCharge(P, M, V, gl, k) {
  if (gl) {
    const tr = handTrail();
    if (tr.length > 2) m3.tube(tr.map(([x, y, , z]) => [x, y, z]).reverse(), { color: M.pos, widthPx: 2.4, alpha: 0.5 * k, fadeTail: true });
  }
  const [qx, qy] = P.S(...V.p(HAND.x, HAND.y, HAND.z));
  drawHandDisk(P, M, qx, qy, k);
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
  const fp = dipoleFieldAt(xp, t, p, HAND.hist), pv = dipoleProbeVecs(fp, p);
  const gl = m3.is3dActive() && !still;

  if (gl) {
    if (p.showE && Math.hypot(pv.ex, pv.ey, pv.ez) > 0.025) {
      m3.arrow([xp, 0, 0], [xp + pv.ex, pv.ey, pv.ez], { color: M.field, widthPx: 3.0, tipPx: 11.5, alpha: 0.98 * k, halo: true });
    }
    if (p.showB && Math.hypot(pv.bx, pv.by, pv.bz) > 0.025) {
      m3.arrow([xp, 0, 0], [xp + pv.bx, pv.by, pv.bz], { color: M.vec.spring, widthPx: 3.0, tipPx: 11.5, alpha: 0.98 * k, halo: true });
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
    labelAvoid(P, M, [
      p.showE && tipLabel(P, ox, oy, ex, eyS, LBL.E(fp), M.field, k),
      p.showB && tipLabel(P, ox, oy, bx, byS, LBL.B(fp), M.vec.spring, k),
      p.showS && tipLabel(P, ox, oy, sxP, syP, LBL.S(fp), M.force, k),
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

// Fase del flusso legata alla distanza di emissione (non alla lunghezza d'arco): quando passa una piega gli
// impulsi la seguono senza saltare.
function handFlowPhase(L, dim) {
  const tau = L.R;
  if (dim === 3) { L.tau = tau; L.sp = 0.42; }
  else L.phi = { tau, T: tau[tau.length - 1], closed: false };
}

const HERTZ_PLANES = [[0, 1], [Math.PI / 4, 0.62], [Math.PI / 2, 0.5], [(3 * Math.PI) / 4, 0.62]];

// Anelli di Hertz come linee di campo vere: verso del campo (dir), luce per livello, chiusi quando lo sono.
function hertzLines(t, p, dim) {
  const out = [];
  // In 3D un solo anello per lobo: ripetuto su 4 piani meridiani resta leggibile.
  for (const lp of buildHertzLoops(t, p, dim === 3 ? [0.5] : undefined)) {
    const env = edgeFade(lp.rMid);
    if (env < 0.05) continue;
    const dir = lp.closed ? lp.sgC : -lp.sgC, v = clamp((0.42 + 0.5 * lp.level) * (0.35 + 0.65 * env), 0, 1);
    const src = lp.closed ? [...lp.pts, lp.pts[0]] : lp.pts, n = src.length;
    if (dim === 3) {
      // Il campo è simmetrico attorno all'asse y del dipolo: gli stessi anelli in 4 piani meridiani (8 semipiani),
      // il piano frontale pieno e gli altri più tenui, così si legge il volume.
      const near = clamp(1.8 / lp.rMid, 0.28, 1);   // lontano dal dipolo: contesto, non protagonista
      for (const [phi, wgt] of HERTZ_PLANES) {
        const c = Math.cos(phi), sn = Math.sin(phi);
        for (const side of [1, -1]) {
          const pts = new Float32Array(3 * n), ramp = new Float32Array(n).fill(v * wgt * near);
          src.forEach(([rho, y], i) => { pts[3 * i] = side * rho * c; pts[3 * i + 1] = y; pts[3 * i + 2] = side * rho * sn; });
          out.push({ pts, ramp, dir });
        }
      }
      continue;
    }
    for (const side of [1, -1]) out.push({ pts: src.map(([rho, y]) => [side * rho, y]), mags: new Array(n).fill(Math.pow(1000, v)), dir });
  }
  return out;
}

function drawDipole3D(S, V, t, p, still, k) {
  const { P, M } = S;
  const gl = m3.is3dActive() && !still;
  const fronts = magneticWaveFronts(t, p);

  if (p.drive !== 'hand' && gl) {
    // Anelli chiusi di Hertz (E) nel piano meridiano, vivi come le linee di «Cariche»; anelli di B all'equatore.
    if (p.showFronts !== false && p.showE) {
      const lines = hertzLines(t, p, 3);
      m3.fieldLines(lines, { alpha: k, fog: 0.5 * k, fogR: 2.6, ramp: rampE(M), widthPx: 1.9, flow: flowArg(p), create: create3('hertz', 'hertz', lines.length) });
    }

    if (p.showB) {
      for (const fr of fronts) {
        const a = fr.alpha * k * clamp(1.8 / fr.r, 0.3, 1);
        if (a < 0.05 || fr.r < 0.24) continue;
        // B_φ ∝ sin θ: anelli attorno all'asse del dipolo all'equatore e a ±35° di latitudine (più tenui).
        for (const lat of [0, 35 * deg, -35 * deg]) {
          const w = Math.cos(lat), rr = fr.r * w, yc = fr.r * Math.sin(lat), al = a * (lat ? 0.32 : 1);
          ringAround([0, yc, 0], [0, 1, 0], rr, M.vec.spring, lat ? 1.1 : 1.5, al * 0.55, 0);
          if (lat) continue;
          const spanA = 64 * deg;
          for (const aMid of [45 * deg, 225 * deg]) {
            m3.arcArrow([0, yc, 0], rr, aMid - fr.sg * spanA * 0.5, aMid + fr.sg * spanA * 0.5,
              { axis: 'y', color: M.vec.spring, widthPx: 2.1, tipPx: 8.8, alpha: al * 0.9 });
          }
        }
      }
    }
  } else if (gl) {
    // Carica a mano: linee a corda in 3D e anelli di B sui gusci di radiazione.
    if (p.showE !== false) {
      const lines = buildHandLines(t, 3);
      for (const L of lines) handFlowPhase(L, 3);
      m3.fieldLines(lines, { alpha: k, fog: 0.6 * k, fogR: 2.6, ramp: rampE(M), widthPx: 2.0, flow: flowArg(p), create: create3('hand', 'hand', lines.length) });
    }
    if (p.showB) drawShells3D(t, M, k);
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
    // Anelli chiusi di Hertz (E), vivi e tracciati con la Create di Manim alla prima comparsa.
    if (p.showFronts !== false && p.showE) {
      const lines = hertzLines(t, p, 2), r = stage.R.fieldLines('hertz', 'hertz', lines);
      drawFieldLinesM(P, lines, M, { lo: 1, hi: 1000, ramp: rampE(M), width: 1.8, alpha: 0.95, progress: r.progress, flow: flowArg(p) });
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
  } else {
    // Carica a mano: linee a corda; la piega (radiazione) si accende e corre via a velocità c.
    const lines = buildHandLines(t, 2);
    drawHandTrail2D(P, M);
    if (p.showE !== false) {
      for (const L of lines) handFlowPhase(L, 2);
      const r = stage.R.fieldLines('hand', 'hand', lines);
      drawFieldLinesM(P, lines, M, { lo: 1, hi: 1000, ramp: rampE(M), width: 1.7, alpha: 0.95, progress: r.progress, flow: flowArg(p) });
    }
    // B dei gusci di radiazione (⊙ / ⊗ lungo il fronte che si allontana).
    if (p.showB) drawShells2D(P, M, t, xpProbe);
    const [qx, qyS] = P.S(HAND.x, HAND.y);
    drawHandDisk(P, M, qx, qyS);
  }

  if (p.showProbe !== false) {
    const xp = xpProbe, fp = dipoleFieldAt(xp, t, p, HAND.hist), pv = dipoleProbeVecs(fp, p);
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
      labels.push({ x: ox, y: oy + 30, text: LBL.B(fp), color: M.vec.spring, size: 15 });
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
    clearTimeout(warmTimer);
    warmTimer = setTimeout(() => m3.warm3d(), 800);
  },
  unmount() { resetHand(); clearTimeout(warmTimer); },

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

  // La carica a mano si afferra direttamente (gesto proprio, senza soglia e senza ricalcolare il pannello).
  // In 2D segue il dito nel piano xy; in 3D scorre sul piano parallelo allo schermo che passa per la carica,
  // così resta sotto il dito con qualunque inquadratura (anche girando la camera).
  pointerDown({ wx, wy, sx, sy, api }) {
    const p = LAST_P;
    if (!p || p.mode !== 'dipole' || p.drive !== 'hand') return null;
    const V = p.show3d ? CAM : null, H = HAND;
    const q0 = [H.x, H.y, V ? H.z : 0];
    const [qx, qy] = V ? V.p(...q0) : [q0[0], q0[1]];
    const [a, b] = api.cam.toScreen(qx, qy);
    if (Math.hypot(a - sx, b - sy) > 40) return null;
    // Scala prospettica alla profondità della carica: uno spostamento dr lungo l'asse destro dello schermo
    // si vede lungo dr·persp; lo stesso vale per l'asse in alto.
    let persp = 1, R = null, U = null;
    if (V) {
      R = V.r; U = V.u;
      const e = 0.05, p1 = V.p(q0[0] + R[0] * e, q0[1] + R[1] * e, q0[2] + R[2] * e);
      persp = Math.max(0.2, Math.hypot(p1[0] - qx, p1[1] - qy) / e);
    }
    H.grab = true;
    H.tx = H.x; H.ty = H.y; H.tz = q0[2];
    H.p1 = [H.tx, H.ty, H.tz]; H.vf = [0, 0, 0]; H.tEv = performance.now() / 1000;
    return {
      move: ({ wx: x, wy: y }) => {
        const dX = x - wx, dY = y - wy;
        let t3 = V
          ? [0, 1, 2].map(k => q0[k] + (R[k] * dX + U[k] * dY) / persp)
          : [q0[0] + dX, q0[1] + dY, 0];
        const now = performance.now() / 1000, gap = Math.max(now - H.tEv, 1 / 240);
        const pNew = [clamp(t3[0], -HAND_BOX.x, HAND_BOX.x), clamp(t3[1], -HAND_BOX.y, HAND_BOX.y), clamp(t3[2], -HAND_BOX.z, HAND_BOX.z)];
        const a = 1 - Math.exp(-gap / 0.05);   // velocità del dito mediata su ~50 ms
        for (let k = 0; k < 3; k++) H.vf[k] += ((pNew[k] - H.p1[k]) / gap - H.vf[k]) * a;
        H.p1 = pNew; H.tEv = now;
      },
      up: () => { H.grab = false; [H.tx, H.ty, H.tz] = H.p1; H.vf = [0, 0, 0]; },
    };
  },

  draw(P0, s, p, ui) {
    const S = stage.begin(P0, ui), M = S.M, still = !!ui?.snapshot;
    const t = waveClock(s, p);
    LAST_P = p;
    {
      // Raggio visibile: l'angolo della vista più lontano dall'origine (in 3D un po' di margine per la prospettiva).
      const b = P0.cam.bounds(), far = Math.max(Math.hypot(b.x0, b.y0), Math.hypot(b.x1, b.y0), Math.hypot(b.x0, b.y1), Math.hypot(b.x1, b.y1));
      VIEW_R = clamp(far * (p.show3d ? 1.1 : 1.06), 2.4, 25);
    }
    if (window.fisica) { window.fisica.emHand = HAND; window.fisica.emCam = CAM; window.fisica.emLines = buildHandLines; }   // solo con ?debug
    if (p.mode === 'dipole' && p.drive === 'hand') {
      if (!p.show3d && !HAND.grab) HAND.tz = 0;
      stepHand(t);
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
        axes3d(S.P, V, { origin: [0, 0, 0], lx: 2.05, ly: 0.95, lz: 0.95, step: 0.5, labels: ['x\\ (\\mathrm{m})', 'y', 'z'], size: 15, alpha: fade, snap: still });
      }
      return;
    }

    if (p.mode === 'dipole') drawDipole2D(S, t, p, still);
    else drawPlaneWave2D(S, t, p, still);
    if (!still) drawPlaneAxes(S.P, M, { unit: 'm', k: 1 });
  },
};
