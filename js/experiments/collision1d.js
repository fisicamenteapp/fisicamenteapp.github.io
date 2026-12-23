import { rk4, tn, clamp, deg, niceStep } from '../core/math.js';
import { blockM, ballM, tex, texWidth, isAxesShown, reducedMotion } from '../core/manim.js';
import { crate } from '../core/shapes.js';
import { uq, unitView } from '../core/units.js';
import { Stage, C, CT, arrowPx, arrowMag, brace, angleMark } from '../core/annot.js';
import { contact, slowmo, momentumRows, energyBars, closeUp, ease, mix, windowOn } from '../core/collide.js';
import { coilSpring, wallM } from '../core/osc.js';
import { freeStrip } from '../core/strip.js';

const stage = new Stage();
const V = { min: 34, max: 120 };              // frecce delle velocità (px)
const UP = 24;                                 // la freccia della velocità sta sopra il corpo (px)
const TC = 0.06, G = 9.81;
const REC_COMP = 0.16, REC_REST = 0.72;       // molla compressa -> rilassata nel rinculo (m)
const Y_BAL = 0.85, R_BUL = 0.12;             // quota a riposo del blocco e raggio del proiettile nel pendolo balistico
let SC = 60;

const guided = () => document.body.classList.contains('guided');
const deriving = () => document.body.classList.contains('deriving');
const phone = () => typeof innerWidth === 'number' && innerWidth <= 680;
// Sotto il suolo c'è una fascia in px per il bilancio (sul telefono la condizione le sta sotto); nella dimostrazione ci vanno le formule.
const strip = p => (deriving() ? 176 : !p.showBal ? 84 : phone() ? 238 : 156);
let appCam = null;
const isCarts = p => p.scene === 'carts';
const isRecoil = p => p.scene === 'recoil';
const isBall = p => p.scene === 'ballistic';

const width = m => clamp(0.8 * Math.cbrt(m), 0.35, 2.2);
const height = m => 0.75 * width(m);

// Velocità teoriche dopo urto / rinculo / pendolo balistico.
function ideal(p) {
  const M = p.m1 + p.m2;
  if (isRecoil(p)) {
    const u1 = -Math.sqrt(2 * p.m2 * p.E0 / (p.m1 * M));
    const u2 = Math.sqrt(2 * p.m1 * p.E0 / (p.m2 * M));
    return { u1, u2 };
  }
  if (isBall(p)) {
    const v1 = Math.max(0.5, Math.abs(p.v1)), vp = p.m1 * v1 / M;
    const hmax = (vp * vp) / (2 * G);
    const loop = hmax >= 2 * p.L - 1e-9;
    const thMax = loop ? Math.PI : Math.acos(clamp(1 - hmax / p.L, -1, 1));
    return { u1: vp, u2: vp, vp, hmax, thMax, loop, v1 };
  }
  const P = p.m1 * p.v1 + p.m2 * p.v2, vr = p.v1 - p.v2;
  if (vr <= 0) return { u1: p.v1, u2: p.v2, miss: true };   // B non viene mai raggiunto: nessun urto
  return { u1: (P - p.m2 * p.e * vr) / M, u2: (P + p.m1 * p.e * vr) / M };
}

const vref = p => {
  const id = ideal(p);
  if (isRecoil(p)) return Math.max(Math.abs(id.u1), Math.abs(id.u2), 0.5);
  if (isBall(p)) return Math.max(Math.abs(p.v1), Math.abs(id.vp), 0.5);
  return Math.max(Math.abs(p.v1), Math.abs(p.v2), Math.abs(id.u1), Math.abs(id.u2), 0.5);
};

const overlap = (s, p) => (width(p.m1) + width(p.m2)) / 2 - (s.x2 - s.x1);
const recGap = (s, p) => (s.x2 - width(p.m2) / 2) - (s.x1 + width(p.m1) / 2);
const recK = p => 2 * p.E0 / ((REC_REST - REC_COMP) ** 2);

function force(s, p) {
  if (isRecoil(p)) {
    const comp = REC_REST - recGap(s, p);
    return comp > 0 ? recK(p) * comp : 0;
  }
  if (isBall(p)) return 0;
  const d = overlap(s, p);
  if (d <= 0) return 0;
  const { k, c } = contact(p.m1, p.m2, p.e);
  return k * d + c * (s.v1 - s.v2);
}

// Tempo che manca al contatto e tempo dalla sua fine (s), per il rallentatore e per la camera.
function phase(s, p) {
  if (isBall(p)) {
    const ttc = !s.stuck ? Math.max(0, (-width(p.m2) / 2 - R_BUL - s.x1) / Math.max(s.v1, 0.1)) : Infinity, inC = s.stuck && s.t - s.tc0 < 0.08;
    return { inC, ttc, since: s.stuck && !inC ? s.t - s.tc0 - 0.08 : Infinity };
  }
  const closing = s.v1 - s.v2, inC = s.tc0 != null && s.t - s.tc0 < 1.5 * TC;
  return { inC, ttc: s.tc0 == null && closing > 0 ? -overlap(s, p) / closing : Infinity, since: s.tc0 != null && !inC ? s.t - s.tc0 - 1.5 * TC : Infinity };
}

// Inquadratura: il suolo resta fermo sullo schermo; la camera si avvicina all'urto durante il rallentatore e poi torna larga.
function frame(s, p) {
  const near = p.slowmo && !reducedMotion(), room = { bottom: strip(p) }, lead = 0.3 * (p.slowmo ? slowmoOf(s, p) : 1);
  const w1 = width(p.m1), w2 = width(p.m2), f = phase(s, p);
  // Da vicino i corpi stanno a sinistra delle formule chiave.
  const pad = appCam?.padFn?.(), Z = pad && freeStrip(appCam), side = pad ? Math.max(0, appCam.w - pad.right - Z.x1) : 0;
  let u0 = 0;   // 1: anche da lontano i corpi restano a sinistra delle formule, che scendono fin sopra di loro
  const blend = (a, b, u) => ({ xmin: mix(a[0], b[0], u), xmax: mix(a[1], b[1], u), ymin: 0, ymax: mix(a[2], b[2], u), ay: 0, tau: 0.3, room: { ...room, right: Math.max(u, u0) * side } });
  if (isBall(p)) {
    const id = ideal(p), out = id.thMax > Math.PI / 2, r = p.L + w2 / 2 + 0.3;
    const wide = [Math.min(-3.5, out ? -r : 0), Math.max(4.4, r), Y_BAL + p.L + (out ? -p.L * Math.cos(id.thMax) + w2 / 2 : 0) + 0.25];
    const x0 = -3, hit = -w2 / 2 - R_BUL, u = !near ? 0 : s.stuck ? closeUp(f.inC, Infinity, f.since) : ease((s.x1 - x0) / (hit - x0));
    const lo = s.stuck ? s.x2 - w2 : s.x1 - 0.3, hi = s.x2 + w2;
    return blend(wide, [Math.min(-w2 / 2 - 1.6, lo), Math.max(w2 / 2 + 1.6, hi), Y_BAL + 1.35], u);
  }
  const lo = Math.min(s.x1, s.x1 + s.v1 * lead) - w1 / 2, hi = Math.max(s.x2, s.x2 + s.v2 * lead) + w2 / 2, h = Math.max(height(p.m1), height(p.m2));
  if (side > 0) u0 = ease((Z.clear + 10 - (appCam.h - pad.bottom - room.bottom - h * (appCam.w - pad.left - pad.right) / 10 - UP - 20)) / 30);
  // Accanto a chi va verso il bordo resta il posto per la sua freccia.
  const aw = pad ? appCam.w - pad.left - pad.right : 976, tail = (v, w) => 0.5 + (v > 0 ? Math.max(0, arrowPx(v, vref(p), V) + 34 - w * SC / 2) * Math.max(10, hi - lo) / aw : 0);
  const wide = [...windowOn(mix(-5, isRecoil(p) ? -4 : -4.7, u0), mix(10, 8, u0), lo - tail(-s.v1, w1), hi + tail(s.v2, w2)), h + 1];
  const u = !near ? 0 : isRecoil(p) ? 1 - ease((recGap(s, p) - REC_REST) / 1.6) : closeUp(f.inC, f.ttc, f.since);
  const xc = isRecoil(p) ? 0 : s.xc ?? (Number.isFinite(f.ttc) ? s.x1 + w1 / 2 + s.v1 * f.ttc : (s.x1 + s.x2) / 2), m = isRecoil(p) ? 1.2 : 0.9;
  return blend(wide, [Math.min(xc - w1 - m, lo - 0.2), Math.max(xc + w2 + m, hi + 0.2), h + 0.6], u);
}

function slowmoOf(s, p) {
  if (isRecoil(p)) {
    // Dopo il distacco le velocità sono costanti: la distanza dà il tempo trascorso.
    const d = recGap(s, p) - REC_REST;
    return slowmo(d < 0, Infinity, d / Math.max(s.v2 - s.v1, 1e-6));
  }
  const f = phase(s, p);
  return slowmo(f.inC, f.ttc, f.since);
}

// Numeri dell'asse x subito sotto il suolo.
function floorTicks(P, M) {
  const { cam, ctx } = P, y = P.S(0, 0)[1];
  // Terreno pieno: assi e griglia non passano dietro al bilancio.
  ctx.save(); ctx.fillStyle = M.bg; ctx.fillRect(0, y, cam.w, cam.h - y); ctx.restore();
  P.ground(0);
  if (!isAxesShown() || !cam.padFn || deriving()) return;
  const pad = cam.padFn(), st = niceStep(80 / cam.scale), U = unitView('m'), { x0, x1 } = cam.bounds(), dec = Math.max(0, -Math.floor(Math.log10(st * U.f) + 1e-9));
  ctx.save(); ctx.strokeStyle = M.muted; ctx.globalAlpha = 0.6; ctx.lineWidth = 1.4; ctx.beginPath();
  const xs = [];
  for (let i = Math.ceil(x0 / st); i * st <= x1; i++) {
    const a = P.S(i * st, 0)[0];
    if (a < pad.left + 14 || a > cam.w - pad.right - 14) continue;
    ctx.moveTo(a, y); ctx.lineTo(a, y + 6); xs.push([a, i]);
  }
  ctx.stroke(); ctx.restore();
  for (const [a, i] of xs) tex(P, a, y + 16, `${tn(i * st * U.f, dec)}${i === 0 ? `\\ \\mathrm{${U.name}}` : ''}`, { size: 13, color: M.muted, halo: M.bg, alpha: 0.85 });
}

// Bilancio nella fascia sotto il suolo, a destra della condizione: p coda-punta e barre di K, prima e ora con la stessa scala.
// note: la condizione, che sta a sinistra e decide da dove si comincia.
// fan: partenza da fermi, le due frecce uguali e opposte escono dallo stesso punto.
// ps: [prima, ora, …altre quantità di moto da far stare nella scala]; ks: righe di energyBars.
function balance(P, S, note, ps, labels, ks, Eref, fan = false) {
  const { cam } = P, M = S.M, pad = cam.padFn(), aw = cam.w - pad.left - pad.right, g = S.grow('bal', 0.7), y0 = cam.h - pad.bottom - (phone() ? 238 : 156);
  const nw = note ? Math.max(texWidth(P, note.title, 19), note.why ? texWidth(P, note.why, 15) : 0) + 34 : 0;
  const tx = phone() ? pad.left + 6 : pad.left + Math.max(aw * 0.47, Math.min(nw, aw * 0.68)), x = tx + 88, w = Math.min(430, cam.w - pad.right - 14 - x);
  let lo = 0, hi = 0;
  for (const v of ps) { let c = 0; for (const q of v) { c = fan ? q[0] : c + q[0]; lo = Math.min(lo, c); hi = Math.max(hi, c); } }
  const k = w / Math.max(hi - lo, 1e-9), ox = x - lo * k;
  momentumRows(P, labels.map((label, i) => ({ label, origin: [ox, y0 + 42 + 27 * i], labelAt: [x - 10, y0 + 45 + 27 * i], sumOffset: [0, 10], titleAt: [tx, y0 + 58],
    fan, vecs: ps[i].map(([v, color], j) => ({ x: v * k, y: 0, color, dy: !fan && ps[i][1] && ps[i][0][0] * ps[i][1][0] < 0 ? (j ? 3 : -4) : 0 })) })), { title: '\\vec p', alpha: g });
  energyBars(P, ks, Eref, { x, y: y0 + 97, w, titleX: tx, alpha: g });
}

const beforeHit = (s, p) => isCarts(p) && s.tc0 == null && overlap(s, p) <= 0;

export default {
  id: 'collision1d',
  title: 'Urti in una dimensione',
  subtitle: 'Elastici, anelastici, rinculo con molla e pendolo balistico',
  dt: 1 / 2000,
  gridLabels: false,   // i numeri di x stanno sotto il suolo (floorTicks)

  params: [
    { key: 'scene', type: 'select', label: 'Situazione', value: 'carts', refit: true, options: [
      { value: 'carts', label: 'Due carrelli' },
      { value: 'recoil', label: 'Rinculo (molla)' },
      { value: 'ballistic', label: 'Pendolo balistico' },
    ] },
    { key: 'm1', label: 'Massa 1  m₁ (o proiettile)', unit: 'kg', min: 0.05, max: 100, step: 0.05, value: 1, tune: beforeHit },
    { key: 'm2', label: 'Massa 2  m₂ (o blocco)', unit: 'kg', min: 0.1, max: 100, step: 0.1, value: 1, tune: beforeHit },
    { key: 'v1', showIf: p => !isRecoil(p), label: 'Velocità iniziale v₁', unit: 'm/s', min: -50, max: 50, step: 0.1, value: 2 },
    { key: 'v2', showIf: isCarts, label: 'Velocità iniziale v₂', unit: 'm/s', min: -20, max: 20, step: 0.1, value: 0 },
    { key: 'E0', showIf: isRecoil, label: 'Energia della molla E_el', short: 'E_el', unit: 'J', min: 1, max: 200, step: 1, value: 12 },
    { key: 'L', showIf: isBall, label: 'Lunghezza della sospensione L', unit: 'm', min: 0.6, max: 5, step: 0.1, value: 2.0, refit: true },
    { key: 'x1', label: 'Posizione del carrello 1', unit: 'm', min: -4.5, max: 4.5, step: 0.05, value: -3, hidden: true },
    { key: 'x2', label: 'Posizione del carrello 2', unit: 'm', min: -4.5, max: 4.5, step: 0.05, value: 1, hidden: true },
    { key: 'e', showIf: isCarts, label: 'Coefficiente di restituzione e', unit: '', min: 0, max: 1, step: 0.01, value: 1, tune: beforeHit },
    { key: 'tMax', label: 'Durata della simulazione', unit: 's', min: 2, max: 120, step: 1, value: 4 },
    { key: 'slowmo', type: 'toggle', label: 'Rallentatore all\'urto', value: true, live: true },
    { key: 'showBal', type: 'toggle', label: 'Bilancio di p e K', value: true, live: true },
    { key: 'showForce', type: 'toggle', label: 'Forze durante l\'urto', value: true, live: true },
  ],

  presets: [
    { label: 'Elastico, masse uguali', values: { scene: 'carts', m1: 1, m2: 1, v1: 2, v2: 0, e: 1, x1: -3, x2: 1, tMax: 4 } },
    { label: 'Contro un carrello pesante', values: { scene: 'carts', m1: 1, m2: 8, v1: 2, v2: 0, e: 1, x1: -3, x2: 1, tMax: 4 } },
    { label: 'Carrello pesante contro leggero', values: { scene: 'carts', m1: 8, m2: 1, v1: 2, v2: 0, e: 1, x1: -3, x2: 1, tMax: 4 } },
    { label: 'Anelastico', values: { scene: 'carts', m1: 1, m2: 2, v1: 3, v2: -1, e: 0.5, x1: -3, x2: 1, tMax: 4 } },
    { label: 'Restano uniti', values: { scene: 'carts', m1: 1, m2: 1, v1: 2, v2: 0, e: 0, x1: -3, x2: 1, tMax: 4 } },
    { label: 'Esplosione / rinculo (molla)', values: { scene: 'recoil', m1: 1, m2: 3, E0: 12, tMax: 3 } },
    { label: 'Pendolo balistico', values: { scene: 'ballistic', m1: 0.2, m2: 1.8, v1: 30, L: 2.0, tMax: 5 } },
  ],

  view(p, s) { return frame(s ?? this.init(p), p); },
  follow(s, p) { return frame(s, p); },

  init(p) {
    if (isRecoil(p)) {
      const x1 = -(REC_COMP / 2 + width(p.m1) / 2), x2 = REC_COMP / 2 + width(p.m2) / 2;
      return { t: 0, x1, v1: 0, x2, v2: 0, tc0: 0, tEnd: p.tMax };
    }
    if (isBall(p)) {
      const v1 = Math.max(0.5, Math.abs(p.v1));
      return { t: 0, x1: -3.0, v1, x2: 0, v2: 0, th: 0, w: 0, stuck: false, tc0: null, tEnd: p.tMax };
    }
    const x2 = Math.max(p.x2, p.x1 + (width(p.m1) + width(p.m2)) / 2 + 0.05);
    return { t: 0, x1: p.x1, v1: p.v1, x2, v2: p.v2, tc0: null, tEnd: p.tMax };
  },

  step(s, dt, p) {
    if (isRecoil(p)) {
      const k = recK(p), wsum = (width(p.m1) + width(p.m2)) / 2;
      const f = ([x1, v1, x2, v2]) => {
        const comp = REC_REST - ((x2 - x1) - wsum), F = comp > 0 ? k * comp : 0;
        return [v1, -F / p.m1, v2, F / p.m2];
      };
      const [x1, v1, x2, v2] = rk4([s.x1, s.v1, s.x2, s.v2], dt, f);
      Object.assign(s, { x1, v1, x2, v2, t: s.t + dt });
      return;
    }
    if (isBall(p)) {
      const M = p.m1 + p.m2, hitX = -width(p.m2) / 2 - R_BUL;
      if (!s.stuck) {
        const nx = s.x1 + s.v1 * dt;
        if (nx >= hitX) {
          const u = clamp((hitX - s.x1) / Math.max(1e-9, nx - s.x1), 0, 1);
          const vp = (p.m1 * s.v1) / M;
          s.stuck = true; s.tc0 = s.t + dt * u;
          s.x1 = hitX; s.v1 = vp; s.v2 = vp; s.w = vp / p.L;
          const rem = dt * (1 - u);
          const [th, w] = rk4([s.th, s.w], rem, ([th, w]) => [w, -(G / p.L) * Math.sin(th)]);
          s.th = th; s.w = w; s.x2 = p.L * Math.sin(th); s.v1 = s.v2 = w * p.L;
          s.t += dt;
        } else {
          s.x1 = nx; s.t += dt;
        }
      } else {
        const [th, w] = rk4([s.th, s.w], dt, ([th, w]) => [w, -(G / p.L) * Math.sin(th)]);
        s.th = th; s.w = w; s.x2 = p.L * Math.sin(th); s.v1 = s.v2 = w * p.L;
        s.t += dt;
      }
      return;
    }
    const { k, c } = contact(p.m1, p.m2, p.e), wsum = (width(p.m1) + width(p.m2)) / 2;
    const f = ([x1, v1, x2, v2]) => {
      const d = wsum - (x2 - x1), F = d > 0 ? k * d + c * (v1 - v2) : 0;
      return [v1, -F / p.m1, v2, F / p.m2];
    };
    const [x1, v1, x2, v2] = rk4([s.x1, s.v1, s.x2, s.v2], dt, f);
    Object.assign(s, { x1, v1, x2, v2, t: s.t + dt });
    if (s.tc0 == null && overlap(s, p) > 0) { s.tc0 = s.t; s.xc = s.x1 + width(p.m1) / 2; }
  },

  done: s => s.t >= s.tEnd,

  timeScale: (s, p) => (p.slowmo ? slowmoOf(s, p) : 1),

  sample(s, p) {
    const p1 = p.m1 * s.v1, p2 = p.m2 * s.v2, K1 = 0.5 * p.m1 * s.v1 ** 2, K2 = 0.5 * p.m2 * s.v2 ** 2;
    return { t: s.t, v1: s.v1, v2: s.v2, p1, p2, P: p1 + p2, K1, K2, K: K1 + K2, F: force(s, p) };
  },

  graphs: [
    { title: 'Velocità', series: [{ key: 'v1', label: 'v₁ (m/s)', color: 'vel' }, { key: 'v2', label: 'v₂ (m/s)', color: 'weight' }] },
    { title: 'Quantità di moto', series: [{ key: 'p1', label: 'p₁ (kg·m/s)', color: 'vel' }, { key: 'p2', label: 'p₂ (kg·m/s)', color: 'weight' }, { key: 'P', label: 'P totale (kg·m/s)', color: 'friction' }] },
    { title: 'Energia cinetica', series: [{ key: 'K1', label: 'K₁ (J)', color: 'vel' }, { key: 'K2', label: 'K₂ (J)', color: 'weight' }, { key: 'K', label: 'K totale (J)', color: 'friction' }] },
    { title: 'Forza di contatto', series: [{ key: 'F', label: 'F (N)', color: 'applied' }] },
  ],

  handles(s, p) {
    if (!isCarts(p)) return [];
    const r = vref(p), h = [];
    for (const [i, x, v, m] of [[1, p.x1, p.v1, p.m1], [2, p.x2, p.v2, p.m2]]) {
      const L = arrowPx(v, r, V) / SC * Math.sign(v || 1);
      h.push({ id: 'v' + i, x: x + (Math.abs(v) < 1e-9 ? 0.6 * Math.sign(i === 1 ? 1 : -1) : L), y: height(m) + UP / SC });
    }
    h.push({ id: 'c1', x: p.x1, y: height(p.m1) / 2 }, { id: 'c2', x: p.x2, y: height(p.m2) / 2 });
    return h;
  },

  drag(id, wx, wy, p) {
    if (!isCarts(p)) return;
    if (id[0] === 'c') {
      const gap = (width(p.m1) + width(p.m2)) / 2 + 0.05, x = clamp(Math.round(wx * 20) / 20, -4.5, 4.5);
      if (id === 'c1') p.x1 = Math.min(x, p.x2 - gap); else p.x2 = Math.max(x, p.x1 + gap);
      return;
    }
    const i = id === 'v1' ? 1 : 2, x = p['x' + i], dx = wx - x, r = vref({ ...p, ['v' + i]: 20 });
    p['v' + i] = clamp(Math.round(Math.sign(dx) * arrowMag(Math.abs(dx) * SC, r, V) * 10) / 10, -20, 20);
  },

  bodies(s, p, { scale }) {
    if (isBall(p)) return [];
    const F = force(s, p);
    return [[1, s.x1, s.v1, p.m1, -F, 'vel'], [2, s.x2, s.v2, p.m2, F, 'weight']].map(([i, x, v, m, Fc, col]) => {
      const forces = [{ name: 'P', fx: 0, fy: -m * G, color: 'weight' }, { name: 'N', fx: 0, fy: m * G, color: 'normal' }];
      if (Math.abs(Fc) > 1e-6) forces.push({ name: i === 1 ? 'F_{21}' : 'F_{12}', fx: Fc, fy: 0, color: 'applied' });
      return { key: 'c' + i, title: `\\text{il carrello ${i}}`, x, y: height(m) / 2, rPx: width(m) * scale / 2, m, forces,
        a: [Fc / m, 0], v: [v, 0], color: col, noResize: true };
    });
  },

  mount() { stage.reset(); },

  draw(P, s, p, ui) {
    const S = stage.begin(P, ui), M = S.M, sc = P.cam.scale;
    if (!ui.snapshot) { SC = sc; appCam = P.cam; }
    const fresh = s.t === 0, c1 = M.body.blue, c2 = M.body.red;
    floorTicks(P, M);

    // ---- Pendolo balistico ----
    if (isBall(p)) {
      const yPiv = Y_BAL + p.L, id = ideal(p);
      const bx = p.L * Math.sin(s.th), by = yPiv - p.L * Math.cos(s.th);
      const w2 = width(p.m2), h2 = height(p.m2);

      // Soffitto, verticale di riferimento e linea della quota massima h_max.
      wallM(P, [-0.55, yPiv], [0.55, yPiv], { nx: 0, ny: -1 });
      P.line([[0, yPiv], [0, Y_BAL - h2 * 0.7]], { color: 'muted', width: 1, dash: [3, 5], alpha: 0.5 });
      if (!id.loop && id.hmax > 0.02) {
        const yMax = Y_BAL + id.hmax, xReach = Math.max(p.L * Math.sin(Math.min(id.thMax, Math.PI / 2)) + 0.6, 1.4);
        P.line([[-0.4, Y_BAL], [xReach, Y_BAL]], { color: 'muted', width: 1, dash: [3, 4], alpha: 0.4 });
        P.line([[-0.4, yMax], [xReach, yMax]], { color: 'normal', width: 1.2, dash: [5, 4], alpha: 0.7 });
        if (id.hmax * sc > 18) {
          brace(P, [xReach - 0.15, Y_BAL], [xReach - 0.15, yMax], 'h_{\\max}',
            { side: -1, gap: 6, grow: S.grow('braceH', 0.75), color: M.vec.normal, alpha: 0.9 });
        }
      }

      // Filo e angolo θ.
      P.line([[0, yPiv], [bx, by]], { color: 'text', width: 1.8 });
      P.circle(0, yPiv, 3.5, { fill: 'text' });
      if (Math.abs(s.th) > 0.03) {
        angleMark(P, 0, yPiv, Math.min(48, 0.35 * p.L * sc), -Math.PI / 2, -Math.PI / 2 + s.th,
          '\\theta', { color: M.text, alpha: 0.9 });
      }

      // Blocco sospeso m₂ (ruotato con il filo).
      crate(P, bx, by, { w: w2, h: h2, angle: s.th, minPx: 0, color: 'red' });
      const [m2x, m2y] = P.S(bx, by);
      tex(P, m2x, m2y + 5, s.stuck ? 'm_1+m_2' : 'm_2', { size: 13, color: M.text });

      // Proiettile m₁ prima dell'impatto (con freccia v₁).
      if (!s.stuck) {
        ballM(P, M, s.x1, Y_BAL, { r: R_BUL, color: 'blue', grow: S.born('bul') });
        const Lv = arrowPx(s.v1, Math.max(s.v1, 10), { min: 45, max: 90 }) / sc;
        P.arrow(s.x1, Y_BAL + R_BUL + 0.14, s.x1 + Lv, Y_BAL + R_BUL + 0.14, { color: 'vel', key: 'vbul', width: 3.2, label: 'v_1' });
      }

      // p si conserva nell'urto, K crolla; poi K diventa energia potenziale.
      if (p.showBal && !ui.snapshot && !deriving()) {
        const MT = p.m1 + p.m2, P0 = p.m1 * id.v1, K0 = 0.5 * p.m1 * id.v1 * id.v1, done = s.stuck ? S.grow('dopo', 0.5) : 0;
        const Kcur = s.stuck ? 0.5 * MT * (s.w * p.L) ** 2 : K0, Ucur = s.stuck ? MT * G * p.L * (1 - Math.cos(s.th)) : 0;
        balance(P, S, this.regime(s, p), [[[P0, c1]], [[P0, s.stuck ? c2 : c1]]], ['\\text{prima}', s.stuck ? '\\text{dopo}' : '\\text{ora}'], [
          { label: '\\text{prima}', parts: [{ v: K0, color: c1 }] },
          { label: '\\text{ora}', parts: [{ v: Kcur, color: s.stuck ? c2 : c1 }, { v: Ucur, color: M.vec.normal }], lost: done },
        ], K0);
      }
      return;
    }

    // ---- Due carrelli / Rinculo con molla ----
    const bodies = [[1, s.x1, s.v1, p.m1, 'blue'], [2, s.x2, s.v2, p.m2, 'red']];

    // Molla compressa fra i due carrelli nel rinculo (si distende finché non si stacca!).
    if (isRecoil(p)) {
      const gap = recGap(s, p), xL = s.x1 + width(p.m1) / 2, xR = s.x2 - width(p.m2) / 2;
      const ym = Math.min(height(p.m1), height(p.m2)) * 0.5;
      if (gap < REC_REST + 0.12) {
        const aSp = clamp(1 - (gap - REC_REST) / 0.12, 0, 1);
        coilSpring(P, [xL, ym], [Math.min(xR, xL + REC_REST), ym], { coils: 8, amp: Math.max(6, 0.12 * sc * ym), alpha: aSp });
      }
    }

    for (const [i, x, , m, col] of bodies) {
      blockM(P, M, x, height(m) / 2, { w: width(m), h: height(m), color: col, grow: S.born('c' + i) });
      tex(P, ...P.S(x, height(m) * 0.5), `m_${i}`, { size: 16, color: M.text, halo: M.bg, alpha: 0.9 });
    }

    const r = vref(p), joined = isCarts(p) && p.e <= 0.001 && s.tc0 != null && s.t - s.tc0 > 1.5 * TC;
    // Attaccati: un corpo solo, una sola velocità.
    if (joined && Math.abs(s.v1) > 1e-3) {
      const xa = (s.x1 - width(p.m1) / 2 + s.x2 + width(p.m2) / 2) / 2, y = Math.max(height(p.m1), height(p.m2)) + UP / sc;
      P.arrow(xa, y, xa + arrowPx(s.v1, r, V) / sc * Math.sign(s.v1), y, { color: 'text', key: 'vv', width: 3.5, label: "v'" });
    }
    for (const [i, x, v, m] of bodies) {
      if (joined || Math.abs(v) < 1e-3) continue;
      const L = arrowPx(v, r, V) / sc * Math.sign(v), o = i === 1 ? 2 : 1, mo = p['m' + o], xo = s['x' + o];
      // Se la punta o il suo nome finirebbero contro il corpo più alto, la freccia gli passa sopra.
      const hits = s.t > 0 && height(mo) > height(m) && (xo - x) * v > 0 && Math.abs(xo - x) - width(mo) / 2 < Math.abs(L) + 40 / sc;
      const [up] = S.smooth('su' + i, [hits ? 1 : 0], 0.15), y = height(m) + up * Math.max(0, height(mo) - height(m)) + UP / sc;
      P.arrow(x, y, x + L, y, { color: i === 1 ? c1 : c2, key: 'v' + i, width: 3.5, label: `v_${i}` });
    }

    const F = force(s, p);
    if (p.showForce && F > 1e-6 && ui.sel !== 'c1' && ui.sel !== 'c2') {
      const Fpk = isRecoil(p) ? recK(p) * (REC_REST - REC_COMP)
        : Math.sqrt(contact(p.m1, p.m2, p.e).k * p.m1 * p.m2 / (p.m1 + p.m2)) * Math.max(Math.abs(p.v1 - p.v2), 0.1);
      // Dai bordi esterni, così non coprono i nomi dei corpi.
      const L = arrowPx(F, Fpk, { min: 30, max: 90 }) / sc, y = Math.min(height(p.m1), height(p.m2)) * 0.5;
      const xa = s.x1 - width(p.m1) / 2, xb = s.x2 + width(p.m2) / 2;
      P.arrow(xb, y, xb + L, y, { color: 'applied', key: 'F21', width: 3, label: 'F_{12}' });
      P.arrow(xa, y, xa - L, y, { color: 'applied', key: 'F12', width: 3, label: 'F_{21}' });
    }

    if (p.showBal && !ui.snapshot && !deriving()) {
      const id = ideal(p), rec = isRecoil(p), k0 = rec ? [0, 0] : [p.v1, p.v2], pp = (a, b) => [[p.m1 * a, c1], [p.m2 * b, c2]];
      const comp = Math.max(0, rec ? REC_REST - recGap(s, p) : overlap(s, p));
      const el = rec ? 0.5 * recK(p) * comp * comp : comp > 0 && p.e > 0.001 ? 0.5 * contact(p.m1, p.m2, p.e).k * comp * comp : 0;
      const K = (a, b) => [{ v: 0.5 * p.m1 * a * a, color: c1 }, { v: 0.5 * p.m2 * b * b, color: c2 }], Eref = 0.5 * p.m1 * k0[0] ** 2 + 0.5 * p.m2 * k0[1] ** 2 + (rec ? p.E0 : 0);
      const after = isCarts(p) && p.e < 0.999 && s.tc0 != null && s.t - s.tc0 > 1.5 * TC;
      balance(P, S, this.regime(s, p), [pp(...k0), pp(s.v1, s.v2), pp(id.u1, id.u2)], ['\\text{prima}', '\\text{ora}'], [
        { label: '\\text{prima}', parts: rec ? [{ v: p.E0, color: M.vec.spring }] : K(...k0) },
        { label: '\\text{ora}', parts: [...K(s.v1, s.v2), { v: el, color: M.vec.spring }], lost: after ? S.grow('persa', 0.5) : 0 },
      ], Eref, rec);
    }

    const ts = this.timeScale(s, p);
    if (ts < 0.97 && ui.api?.running) {
      const Z = freeStrip(P.cam, ui.snapshot);
      tex(P, (Z.x0 + Z.x1) / 2, Z.top + 16, '\\text{rallentatore}', { size: 16, color: M.muted, halo: M.bg, alpha: Math.min(1, (1 - ts) * 1.4) });
    }

    if (fresh) for (const h of this.handles(s, p)) P.handle(h.x, h.y, ui.active === h.id);
  },

  // Condizione mostrata sulla scena: l'esito dell'urto previsto dalle leggi di conservazione.
  regime(s, p) {
    const id = ideal(p), m1 = `m_1=${tn(p.m1, 2)}`, m2 = `m_2=${uq('kg', p.m2)}`;
    if (isRecoil(p)) return Math.abs(p.m1 - p.m2) < 1e-9
      ? { key: 'recEq', color: 'vel', title: '\\text{Velocità uguali e opposte}', why: 'm_1=m_2' }
      : { key: p.m1 < p.m2 ? 'rec1' : 'rec2', color: p.m1 < p.m2 ? 'vel' : 'weight', title: `\\text{Il carrello ${p.m1 < p.m2 ? 1 : 2}, più leggero, è più veloce}`, why: `${m1},\\ ${m2}` };
    if (isBall(p)) {
      const h = `\\frac{v'^2}{2g}=${uq('m', id.hmax)}`;
      if (id.hmax >= 2.5 * p.L) return { key: 'loop', color: 'normal', title: '\\text{Giro completo}', why: `${h}\\ge\\frac{5}{2}L` };
      if (id.loop) return { key: 'rod', color: 'tension', title: '\\text{Gira solo con una sospensione rigida}', why: `2L\\le ${h}<\\frac{5}{2}L` };
      if (id.hmax > p.L) return { key: 'over', color: 'tension', title: '\\text{Oltre l’orizzontale un filo si affloscia}', why: `${h}>L` };
      return { key: 'swing', color: 'normal', title: '\\text{Risale e torna indietro}', why: `${h}\\le L` };
    }
    if (id.miss) return { key: 'miss', color: 'weight', title: '\\text{I carrelli non si toccano}', why: `v_1=${uq('m/s', p.v1)}\\le v_2=${uq('m/s', p.v2)}` };
    if (p.e === 0) return { key: 'stick', color: 'friction', title: '\\text{Restano attaccati}', why: `e=0:\\ v_1'=v_2'=${uq('m/s', id.u1)}` };
    if (p.e === 1 && Math.abs(p.m1 - p.m2) < 1e-9) return { key: 'swap', color: 'acc', title: '\\text{Si scambiano le velocità}', why: 'm_1=m_2,\\ e=1' };
    const u = `v_1'=${uq('m/s', id.u1)}`;
    if (Math.abs(p.v1) < 1e-9) return null;
    if (Math.abs(id.u1) < 5e-3) return { key: 'stop', color: 'vel', title: '\\text{Il carrello 1 si ferma}', why: "v_1'\\approx 0" };
    return id.u1 * p.v1 < 0
      ? { key: 'back', color: 'weight', title: '\\text{Il carrello 1 torna indietro}', why: u }
      : { key: 'on', color: 'vel', title: '\\text{Il carrello 1 prosegue}', why: u };
  },

  formulas(s, p) {
    const id = ideal(p), A = t => C('vel', t), B = t => C('weight', t);

    if (isRecoil(p)) {
      const K1 = 0.5 * p.m1 * id.u1 ** 2, K2 = 0.5 * p.m2 * id.u2 ** 2;
      return [
        { h: 'Esplosione / rinculo (P = 0)' },
        { key: true, tex: `${A('m_1 v_1\'')}+${B('m_2 v_2\'')}=0\\qquad K_1+K_2=${C('spring', 'E_{\\mathrm{el}}')}=${uq('J', p.E0)}` },
        { key: true, tex: `${A("v_1'")}=${uq('m/s', id.u1)}\\qquad ${B("v_2'")}=${uq('m/s', id.u2)}` },
        { h: 'Ripartizione dell\'energia' },
        { key: !guided(), tex: `\\dfrac{K_1}{K_2}=\\dfrac{m_2}{m_1}=${tn(p.m2 / p.m1, 2)}` },
        { tex: `${A('K_1')}=${uq('J', K1)}\\ (${tn(100 * K1 / p.E0, 0)}\\%)\\qquad ${B('K_2')}=${uq('J', K2)}\\ (${tn(100 * K2 / p.E0, 0)}\\%)` },
        { h: 'Istante attuale' },
        { tex: `t=${uq('s', s.t, 3)}\\qquad ${A('v_1')}=${uq('m/s', s.v1)}\\qquad ${B('v_2')}=${uq('m/s', s.v2)}` },
      ];
    }

    if (isBall(p)) {
      const K0 = 0.5 * p.m1 * id.v1 ** 2, K1 = 0.5 * (p.m1 + p.m2) * id.vp ** 2;
      return [
        p.v1 < 0.5 && { tex: `\\text{il proiettile parte sempre verso destra: }v_1=${uq('m/s', id.v1)}`, cls: 'warn' },
        { h: '1. Urto anelastico (si conserva p)' },
        { key: true, tex: `v'=\\dfrac{m_1 v_1}{m_1+m_2}=${uq('m/s', id.vp)}` },
        { tex: `K_{\\text{prima}}=${uq('J', K0)}\\quad K_{\\text{dopo}}=${uq('J', K1)}\\quad (${tn(100 * (K0 - K1) / Math.max(K0, 1e-9), 0)}\\%\\ \\text{persa})`, cls: 'warn' },
        { h: '2. Risalita del pendolo (si conserva E)' },
        id.loop
          ? { key: true, tex: `\\dfrac{v'^2}{2g}=${uq('m', id.hmax)}\\ge 2L:\\ \\text{giro completo, }${C('normal', 'h_{\\max}')}=2L=${uq('m', 2 * p.L)}` }
          : { key: true, tex: `${C('normal', 'h_{\\max}')}=\\dfrac{v'^2}{2g}=${uq('m', id.hmax)}\\qquad \\theta_{\\max}=${tn(id.thMax / deg, 1)}°` },
        id.hmax > p.L && id.vp ** 2 < 5 * G * p.L && { tex: `\\text{qui la sospensione è rigida: un filo si affloscerebbe }(gL<\\tfrac12 v'^2<\\tfrac52 gL)`, cls: 'warn' },
        !id.loop && { key: true, tex: `v_1=\\dfrac{m_1+m_2}{m_1}\\sqrt{2 g h_{\\max}}=${uq('m/s', id.v1)}` },
        { h: 'Istante attuale' },
        { tex: `t=${uq('s', s.t, 3)}\\qquad \\theta=${tn(s.th / deg, 1)}°\\qquad h=${uq('m', p.L * (1 - Math.cos(s.th)))}` },
      ].filter(Boolean);
    }

    const P0 = p.m1 * p.v1 + p.m2 * p.v2, K0 = 0.5 * p.m1 * p.v1 ** 2 + 0.5 * p.m2 * p.v2 ** 2;
    const Kf = 0.5 * p.m1 * id.u1 ** 2 + 0.5 * p.m2 * id.u2 ** 2, Pnow = p.m1 * s.v1 + p.m2 * s.v2;
    const K = 0.5 * p.m1 * s.v1 ** 2 + 0.5 * p.m2 * s.v2 ** 2;
    const kind = p.e >= 0.999 ? 'elastico' : p.e <= 0.001 ? 'perfettamente anelastico' : 'anelastico';
    return [
      { h: id.miss ? 'Nessun urto' : `Urto ${kind}` },
      id.miss && { key: true, tex: `${A('v_1')}\\le ${B('v_2')}:\\ \\text{i carrelli non si toccano}`, cls: 'warn' },
      { key: true, tex: `${A('m_1v_1')}+${B('m_2v_2')}=${A("m_1v_1'")}+${B("m_2v_2'")}=${uq('kg·m/s', P0)}` },
      !id.miss && { tex: `e=-\\dfrac{v_2'-v_1'}{v_2-v_1}=${tn(p.e, 2)}` },
      { h: id.miss ? 'Velocità (non cambiano)' : 'Velocità dopo l\'urto' },
      { key: true, tex: `${A("v_1'")}=${uq('m/s', id.u1)}\\qquad ${B("v_2'")}=${uq('m/s', id.u2)}` },
      !id.miss && p.e >= 0.999 && { tex: `v_1'=\\dfrac{(m_1-m_2)v_1+2m_2v_2}{m_1+m_2}\\qquad v_2'=\\dfrac{(m_2-m_1)v_2+2m_1v_1}{m_1+m_2}` },
      !id.miss && p.e <= 0.001 && { tex: `v'=\\dfrac{m_1v_1+m_2v_2}{m_1+m_2}` },
      { h: 'Energia cinetica' },
      { tex: `K_{\\text{prima}}=${uq('J', K0)}\\qquad K_{\\text{dopo}}=${uq('J', Kf)}` },
      p.e < 0.999 && { tex: `\\Delta K=${uq('J', Kf - K0)}\\ \\ (${tn(100 * (K0 - Kf) / Math.max(K0, 1e-9), 0)}\\%\\ \\text{dissipata})`, cls: 'warn' },
      { h: 'Istante attuale' },
      { tex: `t=${uq('s', s.t, 3)}\\qquad ${A('v_1')}=${uq('m/s', s.v1)}\\qquad ${B('v_2')}=${uq('m/s', s.v2)}` },
      { tex: `P=${uq('kg·m/s', Pnow)}\\qquad K=${uq('J', K)}` },
      force(s, p) > 0 && { tex: `F=${uq('N', force(s, p), 1)}\\ \\ \\text{(azione e reazione)}`, cls: 'warn' },
    ].filter(Boolean);
  },

  derivation(p) {
    const v1 = CT('vel', 'v_1'), u1 = CT('vel', "v_1'"), v2 = CT('weight', 'v_2'), u2 = CT('weight', "v_2'");
    if (isRecoil(p)) return [{
      id: 'rec', title: 'Rinculo: le velocità dopo la spinta', anchor: [0, -0.1], side: 'below', rows: 2,
      steps: [
        { tex: `m_1${u1} + m_2${u2} = 0`, note: 'I carrelli partono fermi: la quantità di moto totale è zero e resta zero' },
        { tex: `m_1${u1} = -m_2${u2}`, note: 'Le due quantità di moto sono uguali e opposte' },
        { tex: `\\frac{${u1}}{${u2}} = -\\frac{m_2}{m_1}`, note: 'Dividiamo per la massa del carrello 1 e per la velocità del carrello 2' },
        { box: `\\frac{${u1}}{${u2}} = -\\frac{m_2}{m_1}`, note: 'Il carrello più leggero va più veloce, in verso opposto' },
      ],
    }];
    if (isBall(p)) {
      const h = CT('normal', 'h_{max}');
      return [{
        id: 'bal', title: 'La velocità del proiettile', anchor: [0, -0.1], side: 'below', rows: 2,
        steps: [
          { tex: `m_1${v1} = (m_1 + m_2)v'`, note: 'Nell’urto si conserva la quantità di moto' },
          { tex: `\\frac{1}{2}(m_1 + m_2)v'^2 = (m_1 + m_2)g${h}`, note: 'Nella salita si conserva l’energia meccanica' },
          { tex: `v' = \\sqrt{2g${h}}`, note: 'La massa totale si semplifica' },
          { tex: `${v1} = \\frac{m_1 + m_2}{m_1}\\sqrt{2g${h}}`, note: 'Sostituiamo nella prima equazione' },
          { box: `\\frac{m_1 + m_2}{m_1}\\sqrt{2g${h}}`, note: 'Dall’altezza raggiunta si ricava la velocità del proiettile' },
        ],
      }];
    }
    return [{
      id: 'q', title: 'Conservazione della quantità di moto', anchor: [0, -0.1], side: 'below', rows: 3,
      steps: [
        { tex: CT('applied', 'F_{21}') + ' = -' + CT('applied', 'F_{12}'), note: 'Azione e reazione: le forze fra i due carrelli sono opposte in ogni istante' },
        { tex: `m_1\\,\\frac{\\Delta ${v1}}{\\Delta t} = -m_2\\,\\frac{\\Delta ${v2}}{\\Delta t}`, note: 'Seconda legge di Newton per ciascun carrello, con lo stesso Δt' },
        { tex: `m_1(${u1} - ${v1}) = -m_2(${u2} - ${v2})`, note: 'Il tempo del contatto si semplifica' },
        { tex: `m_1${v1} + m_2${v2} = m_1${u1} + m_2${u2}`, note: 'Prima dell’urto a sinistra, dopo l’urto a destra' },
        { box: `m_1${v1} + m_2${v2} = m_1${u1} + m_2${u2}`, note: 'Vale per ogni urto, elastico o no' },
      ],
    }];
  },

  // Lezione guidata (vedi core/guide.js). Stessi rapporti fra le masse dei casi, ma valori abbastanza grandi da regolarsi bene a mano.
  lesson: {
    base: { scene: 'carts', m1: 10, m2: 10, v1: 2, v2: 0, E0: 100, L: 2, x1: -3, x2: 1, e: 1, tMax: 4, slowmo: true, showBal: true, showForce: true },
    steps: [
      { title: 'Uno si ferma, l’altro parte', play: true,
        say: 'Due carrelli uguali e un urto elastico: il primo si ferma e il secondo riparte con la sua stessa velocità. Il movimento è passato da uno all’altro.' },
      { title: 'Si spingono allo stesso modo', play: true, set: { m2: 14 }, stop: s => s.tc0 != null && s.t - s.tc0 >= TC / 2, derive: 'q',
        say: 'Fermiamo l’istante del contatto. Anche con masse diverse le due forze sono uguali e opposte: quello che un carrello perde in $mv$ lo guadagna l’altro. La somma $m_1[vel v_1] + m_2[weight v_2]$ si conserva.' },
      { title: 'Contro uno più pesante', set: { m1: 20, m2: 20, x1: -1.6, x2: 1.6 }, sym: 'm2',
        say: 'Se l’urto è elastico si conserva anche l’energia cinetica. Le due leggi insieme bastano a trovare le velocità finali, e contro un carrello più pesante il primo rimbalza.',
        goal: { ask: 'Prova tu: cambia $m_2$ finché il carrello 1 torna indietro a 1 m/s, metà della velocità di arrivo.', only: ['m2'], test: p => Math.abs(ideal(p).u1 + 1) <= 0.08,
          ok: 'Serve $m_2 = 60$ kg, tre volte $m_1$. Più $m_2$ è grande, più il rimbalzo somiglia a quello contro un muro.' } },
      { title: 'Pesante contro leggero', play: true, set: { m1: 40, m2: 5 },
        say: 'Il carrello pesante quasi non se ne accorge, quello leggero schizza via più veloce di chi lo ha colpito. Non può però superare il doppio di $[vel v_1]$, qui 4 m/s.' },
      { title: 'Restano uniti', play: true, set: { e: 0 },
        say: 'Se dopo l’urto i carrelli restano attaccati, l’urto è completamente anelastico. La quantità di moto è la stessa di prima, ma metà dell’energia cinetica è diventata calore e deformazione.' },
      { title: 'Quanto rallentano insieme', set: { e: 0, m1: 20, m2: 20, x1: -1.6, x2: 1.6 }, sym: 'm2',
        say: 'Uniti si muovono come un corpo solo. La velocità comune $v\' = m_1 v_1/(m_1 + m_2)$ è più bassa, perché la stessa quantità di moto è divisa su una massa più grande.',
        goal: { ask: 'Prova tu: cambia $m_2$ finché insieme vanno a 0,4 m/s, un quinto di prima.', only: ['m2'], test: p => Math.abs(ideal(p).u1 - 0.4) <= 0.02,
          ok: 'Servono 80 kg, così la massa totale è cinque volte $m_1$. Anche l’energia cinetica rimasta è un quinto: l’80% è andato perso.' } },
      { title: 'Partire da fermi', set: { scene: 'recoil', m1: 20, m2: 80, tMax: 3 }, sym: 'm2', derive: 'rec',
        say: 'Una $[spring molla]$ compressa spinge via due carrelli fermi. La quantità di moto era zero e resta zero: $m_1[vel v_1\'] = -m_2[weight v_2\']$, quindi il più leggero va più veloce.',
        goal: { ask: 'Prova tu: cambia $m_2$ finché il carrello 1 va al doppio della velocità del carrello 2.', only: ['m2'], test: p => Math.abs(p.m2 / p.m1 - 2) <= 0.15,
          ok: 'Con $m_2$ doppia di $m_1$: 40 kg. Il carrello 1 porta via anche il doppio dell’energia, due terzi del totale.' } },
      { title: 'Il pendolo balistico', play: true, set: { scene: 'ballistic', m1: 0.2, m2: 1.8, v1: 30, tMax: 5 }, derive: 'bal',
        say: 'Due fasi, due leggi. Mentre il proiettile si conficca si conserva la quantità di moto, non l’energia: se ne perde il 90%. Durante la salita si conserva l’energia, non la quantità di moto.' },
      { title: 'Misurare un proiettile', set: { scene: 'ballistic', m1: 0.2, m2: 1.8, v1: 20, tMax: 5 }, sym: 'v1', derive: 'bal',
        say: 'Dall’altezza raggiunta si risale alla velocità $v\'$ subito dopo l’urto, e da questa a $[vel v_1]$. Così si misurava la velocità dei proiettili senza cronometro.',
        goal: { ask: 'Prova tu: con che $[vel v_1]$ il blocco sale di 1 m?', only: ['v1'], test: p => p.v1 > 0 && Math.abs(ideal(p).hmax - 1) <= 0.1,
          ok: 'Circa 44 m/s. Il blocco parte a $v\' = \\sqrt{2gh}$, cioè 4,4 m/s; il proiettile pesa un decimo del totale, quindi andava dieci volte più veloce.' } },
    ],
  },

  theory: `
<h2>Urti, rinculo e pendolo balistico</h2>
<p>In ogni interazione interna tra due corpi (urto o esplosione) le forze si scambiano a coppie uguali e opposte ($\\vec F_{12} = -\\vec F_{21}$), quindi la <b>quantità di moto totale si conserva</b>:</p>
$$m_1 v_1 + m_2 v_2 = m_1 v_1' + m_2 v_2'$$

<h3>Coefficiente di restituzione</h3>
$$e = -\\frac{v_2' - v_1'}{v_2 - v_1}$$
<ul>
  <li>$e = 1$: urto <b>elastico</b> (si conserva anche $K$).</li>
  <li>$0 &lt; e &lt; 1$: urto <b>anelastico</b> (parte di $K$ diventa calore/deformazione).</li>
  <li>$e = 0$: urto <b>perfettamente anelastico</b> (restano uniti: $v' = \\frac{m_1 v_1 + m_2 v_2}{m_1 + m_2}$).</li>
</ul>

<h3>Esplosione e rinculo (molla compressa)</h3>
<p>Se due corpi inizialmente fermi si separano liberando energia $E_{\\text{el}}$, la quantità di moto resta nulla ($m_1 v_1' + m_2 v_2' = 0$), quindi partono in versi opposti con velocità inversamente proporzionali alle masse. L'energia cinetica si ripartisce anch'essa in modo <b>inverso alle masse</b>:</p>
$$\\frac{K_1}{K_2} = \\frac{m_2}{m_1}$$
<div class="box">Il corpo più leggero porta via la frazione più grande dell'energia liberata (per esempio un proiettile rispetto al fucile che rincula).</div>

<h3>Pendolo balistico</h3>
<p>Un proiettile di massa $m_1$ e velocità $v_1$ si conficca in un blocco sospeso $m_2$: il problema si divide in <b>due fasi distinte</b>:</p>
<ol>
  <li><b>Urto perfettamente anelastico</b> (si conserva $p$, ma gran parte di $K$ si dissipa): $v' = \\frac{m_1 v_1}{m_1 + m_2}$.</li>
  <li><b>Risalita del pendolo</b> (si conserva l'energia meccanica): $\\tfrac12(m_1+m_2)v'^2 = (m_1+m_2)g h_{\\max} \\Rightarrow h_{\\max} = \\frac{v'^2}{2g}$.</li>
</ol>
<p>Misurando l'altezza $h_{\\max}$ si ricava la velocità del proiettile: $v_1 = \\frac{m_1 + m_2}{m_1}\\sqrt{2 g h_{\\max}}$.</p>

<h3>Esercizi</h3>
<details><summary>1. Un proiettile di 0,2 kg a 30 m/s si conficca in un blocco sospeso di 1,8 kg. A che altezza sale il pendolo?</summary>
<p>$v' = 0{,}2 \\cdot 30 / 2{,}0 = 3$ m/s; $h_{\\max} = 3^2 / (2 \\cdot 9{,}81) \\approx 0{,}46$ m (il 90% di $K$ va perso nell'urto).</p></details>
<details><summary>2. Una molla con $E_{\\text{el}} = 12$ J separa due carrelli fermi di 1 kg e 3 kg. Quanta energia riceve ciascuno?</summary>
<p>$K_1 / K_2 = 3 / 1$ con $K_1 + K_2 = 12$ J $\\Rightarrow K_1 = 9$ J (75%), $K_2 = 3$ J (25%).</p></details>
<details><summary>3. Urto elastico: 1 kg a 4 m/s contro 3 kg fermo. Velocità dopo l'urto?</summary>
<p>$v_1' = (1-3)\\cdot 4/4 = -2$ m/s; $v_2' = 2\\cdot 1\\cdot 4/4 = 2$ m/s.</p></details>
`,
};
