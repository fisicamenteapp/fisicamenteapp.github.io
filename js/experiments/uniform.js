import { tn, clamp, niceStep } from '../core/math.js';
import { ball } from '../core/shapes.js';
import { tex, glowStroke, palette } from '../core/manim.js';
import { uq, un, uname } from '../core/units.js';
import { Stage, brace, C, arrowPx, arrowMag, symVal } from '../core/annot.js';
import { chartBelow } from '../core/osc.js';
import { camera3d, background3d, orbit3d } from '../core/view3d.js';
import { solidScene } from '../core/solid3d.js';
import { ruler, FIELD } from '../core/launch3d.js';
import { LEN, addCar, addVan, drawCar, drawVan, dashes } from '../core/vehicles3d.js';

const stage = new Stage();   // regia: frecce che crescono, graffe che si aprono, traccia x(t) che si scrive
const RB = 0.5, MINPX = 12;  // raggio del corpo (m) e raggio minimo in px
const VREF = 10, VA = { min: 40, max: 140 };
const AREF = 5, AA = { min: 28, max: 95 };
let SC = 30;                 // px per metro dell'ultima scena disegnata (serve alle maniglie)
let last = null;             // parametri dell'ultima scena (per pinInfo)
const back = background3d('uniform', { default3d: true, labels: false });
let view3 = null;            // ultima camera 3D, per toccare e trascinare

const isPair = p => p.scene === 'pair';
const hasAcc = p => Math.abs(p.a) > 1e-6 || (isPair(p) && Math.abs(p.ab) > 1e-6);
const vLen = v => arrowPx(Math.abs(v), VREF, VA) / SC * Math.sign(v);
const sgn = x => (x < 0 ? '-' : '+');

// Posizione e intervallo [min, max] raggiunti da un corpo con (x0, v0, a) su [0, T] (incluso l'eventuale vertice).
const posAt = (x0, v0, a, t) => x0 + v0 * t + 0.5 * a * t * t;
function spanOf(x0, v0, a, T) {
  const pts = [x0, posAt(x0, v0, a, T)];
  if (Math.abs(a) > 1e-9) {
    const tv = -v0 / a;
    if (tv > 0 && tv < T) pts.push(posAt(x0, v0, a, tv));
  }
  return [Math.min(...pts), Math.max(...pts)];
}

// Istanti t > 0 in cui due corpi A e B si incontrano: ½(aA - aB) t² + (vA - vB) t + (x0A - x0B) = 0.
function meetTimes(p) {
  const da = p.a - p.ab, dv = p.v - p.vb, dx = p.x0 - p.x0b;
  const out = [];
  if (Math.abs(da) < 1e-9) {
    if (Math.abs(dv) > 1e-9) {
      const t = -dx / dv;
      if (t > 1e-4) out.push(t);
    }
  } else {
    const disc = dv * dv - 2 * da * dx;
    if (disc >= -1e-9) {
      const r = Math.sqrt(Math.max(0, disc));
      for (const t of [(-dv - r) / da, (-dv + r) / da]) {
        if (t > 1e-4 && !out.some(u => Math.abs(u - t) < 1e-3)) out.push(t);
      }
      out.sort((u, v) => u - v);
    }
  }
  return out.map(t => ({ t, x: posAt(p.x0, p.v, p.a, t) }));
}

// Legge oraria formattata in TeX per un corpo (MRU o MRUA).
function lawTeX(name, x0, v0, a) {
  const m = uname('m'), ms = uname('m/s'), ms2 = uname('m/s²');
  let out = `${name}=${un('m', x0, 1)}\\ ${m}`;
  if (Math.abs(v0) > 1e-6 || Math.abs(a) < 1e-6) out += `${sgn(v0)}${un('m/s', Math.abs(v0), 1)}\\ ${ms}\\cdot t`;
  if (Math.abs(a) > 1e-6) out += `${sgn(a)}${un('m/s²', Math.abs(0.5 * a), 2)}\\ ${ms2}\\cdot t^2`;
  return out;
}

/* ---------------- Modello pieno: strada graduata, automobile (A) e furgone (B) ---------------- */
// x è il CENTRO del mezzo. I mezzi non sono in scala con i metri: sono lunghi una frazione fissa dell'inquadratura, così si leggono a 12 m come a 1 km.
const phone = () => typeof innerWidth === 'number' && innerWidth <= 680;
const wide = p => { const b = baseView(p); return b.xmax - b.xmin; };
const unitOf = p => wide(p) * (phone() ? 0.17 : 0.135) / LEN;       // metri di scena per unità del mezzo
const laneOf = (p, b) => (isPair(p) ? (b ? -1.3 : 1.3) * unitOf(p) : 0);   // A davanti, B nella corsia dietro
const halfOf = p => (isPair(p) ? 2.75 : 1.75) * unitOf(p);          // mezza larghezza della strada
const slabOf = p => 1.5 * unitOf(p);                                 // spessore: porta i numeri di x
const TOPA = 1.46, TOPB = 1.9, MID = 0.7;                            // altezza dei due mezzi e quota della freccia di v (unità del mezzo)
const faces = (v, a) => (Math.abs(v) > 1e-9 ? Math.sign(v) : Math.sign(a) || 1);
const nose = p => LEN / 2 * unitOf(p);
// La freccia di v parte dal muso (o dalla coda, se il mezzo va all'indietro): la maniglia sta sulla punta.
const tipX = (p, x, v) => x + (p.show3d ? nose(p) * (v < 0 ? -1 : 1) : 0) + vLen(v);

function solids(P, s, p, S, meets) {
  const q = unitOf(p), dark = S.M.dark, half = halfOf(p), h = slabOf(p), pair = isPair(p), w = wide(p), { cam } = P, view = cam.w / cam.scale, [cx] = cam.toWorld(cam.w / 2, 0);
  const len = 3 * Math.max(w, view), grass = 3.2 * q, fresh = s.t === 0;
  const out = { boxes: [], rods: [], posts: [], spots: [], unit: 1.3 * q, floor: -h, cx, cz: 0, far: Math.max(14, 0.95 * view / (1.3 * q)), light: [-0.30, 0.88, 0.50] };
  const A = { x: fresh ? p.x0 : s.x, z: laneOf(p), q, dir: s.dirA ?? faces(p.v, p.a), color: 'red' }, B = pair && { x: fresh ? p.x0b : s.xb, z: laneOf(p, true), q, dir: s.dirB ?? faces(p.vb, p.ab), color: 'blue', box: dark ? '#7fb7cb' : '#8fbccd' };
  A.run = A.x; addCar(out, A); if (B) { B.run = B.x; addVan(out, B); }
  const paint = dark ? '#d8d6cc' : '#fbf8ee', thin = 0.02 * q, line = (x, z0, z1, wd, color) => out.boxes.push({ c: [x, thin / 2, (z0 + z1) / 2], s: [wd, thin, z1 - z0], color, cast: false });
  // Righe di x attraverso la strada, più marcate nell'origine.
  const st = niceStep(80 / cam.scale), x0 = cx - view * 0.7, x1 = cx + view * 0.7, tone = dark ? '#7d8390' : '#cfcbc0';
  for (let i = Math.ceil(x0 / st); i * st <= x1; i++) line(i * st, -half * 0.93, half * 0.93, (i ? 0.045 : 0.11) * q, i ? tone : paint);
  for (const z of [-half * 0.95, half * 0.95]) out.boxes.push({ c: [cx, thin / 2, z], s: [len, thin, 0.07 * q], color: paint, cast: false });
  // Dove è partito ogni mezzo; dove si ferma; dove si incontrano.
  const lane = (x, z, wd, color) => line(x, z - 1.05 * q, z + 1.05 * q, wd, color);
  if (!fresh) { lane(p.x0, A.z, 0.1 * q, S.M.body.red); if (B) lane(p.x0b, B.z, 0.1 * q, S.M.body.blue); }
  const flag = (x, color) => { line(x, -half * 0.93, half * 0.93, 0.13 * q, color); out.rods.push({ a: [x, 0, -half - 0.35 * q], b: [x, 3.3 * q, -half - 0.35 * q], r: 0.05 * q, color, cast: false }); };
  for (const f of flags(s, p, meets)) flag(f.x, S.M.vec[f.color]);
  // Posizioni a ogni secondo: dischetti sull'asfalto, al centro della corsia.
  if (p.strobe && !fresh) for (const [list, z, color] of [[s.strobe, A.z, S.M.body.red], ...(B ? [[s.strobeB, B.z, S.M.body.blue]] : [])]) for (const x of list) out.posts.push({ c: [x, 0.02 * q, z], r: 0.27 * q, h: 0.05 * q, color, cast: false });
  out.boxes.push({ c: [cx, -h / 2, 0], s: [len, h, 2 * half], color: dark ? '#40444f' : '#a9a69d', mu: 0.3 });
  out.boxes.push({ c: [cx, -h / 2 - 0.06 * q, -half - grass / 2], s: [len, h, grass], color: FIELD[dark ? 0 : 1], mu: 0.3, cast: false });
  return { out, A, B, q, half, h, after: () => { drawCar(A); if (B) { drawVan(B); dashes({ x: Math.round(cx / (1.6 * q)) * 1.6 * q, y: 0.02 * q, z: 0, e: 1.6 * q, n: 90, w: 0.08 * q, color: paint }); } } };
}
// Punti notevoli da segnare sulla strada: arresto (un corpo) o incontri (due corpi).
function flags(s, p, meets) {
  if (s.tuned) return [];
  if (isPair(p)) return meets.map(m => ({ x: m.x, t: m.t, color: 'normal', tex: `t^*=${tn(m.t, 1)}\\,\\mathrm{s}` }));
  const t = p.v * p.a < -1e-6 ? -p.v / p.a : 0;
  return t > 0 && t <= p.tMax ? [{ x: posAt(p.x0, p.v, p.a, t), t, color: 'acc', tex: 'v=0' }] : [];
}

// Grafico x(t) sotto la scena, con x allineata al corpo: retta nel MRU, parabola nel MRUA; con due corpi le due curve e il loro incontro.
//   gy = bordo basso della strada (px); solid = righello già sulla strada: le sue righe scendono nel grafico e i numeri non si ripetono.
function xtChart(P, S, s, p, { gy, gap = 44, meets, solid = false }) {
  const M = S.M, pair = isPair(p), fresh = s.t === 0, ctx = P.ctx, top = gy + gap;
  let [vmin, vmax] = spanOf(p.x0, p.v, p.a, p.tMax);
  vmin = Math.min(0, vmin); vmax = Math.max(0, vmax);
  if (pair) { const [b1, b2] = spanOf(p.x0b, p.vb, p.ab, p.tMax); vmin = Math.min(vmin, b1); vmax = Math.max(vmax, b2); }
  if (solid && vmin > -30 / P.cam.scale) vmin = -30 / P.cam.scale;   // posto per i secondi a sinistra dell'asse t, che sta sotto lo zero
  const grow = S.grow('trace', 0.9), pad = P.cam.padFn?.() ?? { top: 70, bottom: 20, left: 20, right: 20 }, avail = P.cam.h - pad.bottom - 30 - top - 28;
  if (avail < 50 || !(p.tMax > 0)) return;
  const sp = avail / p.tMax, ty = t => top + t * sp, vx = v => P.S(v, 0)[0];
  if (solid) {
    const st = niceStep(80 / P.cam.scale);
    ctx.save(); ctx.strokeStyle = M.muted; ctx.lineWidth = 1; ctx.globalAlpha = 0.2 * grow; ctx.beginPath();
    for (let i = Math.ceil(vmin / st - 1e-9); i * st <= vmax + 1e-9; i++) { const x = vx(i * st); if (x > pad.left + 8 && x < P.cam.w - pad.right - 60) { ctx.moveTo(x, top); ctx.lineTo(x, ty(p.tMax)); } }
    ctx.stroke(); ctx.restore();
  }
  chartBelow(P, fresh ? [] : s.trace, fresh ? 0 : s.t, { top, vmin, vmax, tSpan: p.tMax, color: pair ? M.vec.weight : M.vec.vel, grow, nowV: fresh ? p.x0 : s.x, link: gy + 3, nums: !solid });
  if (grow <= 0.05) return;
  const dot = (x, t, r, col, o = {}) => { ctx.globalAlpha = o.alpha ?? 1; ctx.fillStyle = o.fill ?? col; ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(vx(x), ty(t), r, 0, Math.PI * 2); ctx.fill(); if (o.fill) ctx.stroke(); };
  ctx.save();
  if (pair) {
    const pts = (fresh ? [] : s.traceB).map(([t, v]) => [vx(v), ty(t)]), xb = fresh ? p.x0b : s.xb, tb = fresh ? 0 : s.t;
    if (pts.length > 1) glowStroke(ctx, pts, M.vec.vel, { width: 2.6, alpha: grow, dark: M.dark });
    if (solid) { ctx.save(); ctx.globalAlpha = 0.4 * grow; ctx.strokeStyle = M.vec.vel; ctx.setLineDash([2, 4]); ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(vx(xb), gy + 3); ctx.lineTo(vx(xb), ty(tb) - 5); ctx.stroke(); ctx.restore(); }
    dot(xb, tb, 4, M.vec.vel);
  }
  if (p.strobe && solid && !fresh) {   // gli stessi istanti dei dischetti sulla strada
    s.strobe.forEach((x, t) => dot(x, t, 3, pair ? M.vec.weight : M.vec.vel, { alpha: 0.8 }));
    if (pair) s.strobeB.forEach((x, t) => dot(x, t, 3, M.vec.vel, { alpha: 0.8 }));
  }
  for (const m of meets) dot(m.x, m.t, 5, M.vec.normal, { fill: M.bg });
  ctx.restore();
}

// Posto (px) per le frecce di chi arriva o parte vicino al bordo dell'inquadratura dalla parte di dir, così la scena non deve scorrere.
function reach(p, b, dir) {
  let need = 0; const edge = dir > 0 ? b.xmax : b.xmin, w = b.xmax - b.xmin;
  for (const [x0, v0, a] of [[p.x0, p.v, p.a], ...(isPair(p) ? [[p.x0b, p.vb, p.ab]] : [])]) for (const t of [0, p.tMax]) {
    const v = v0 + a * t; if (Math.abs(edge - posAt(x0, v0, a, t)) > 0.22 * w) continue;
    if (v * dir > 1e-6) need = Math.max(need, arrowPx(Math.abs(v), VREF, VA) + 34);
    if (a * dir > 1e-6) need = Math.max(need, arrowPx(Math.abs(a), AREF, AA) + (isPair(p) ? 34 : 0));
  }
  return Math.min(need * 0.8, phone() ? 84 : 130);
}

function baseView(p) {
  let [a, b] = spanOf(p.x0, p.v, p.a, p.tMax);
  a = Math.min(0, a); b = Math.max(0, b);
  if (isPair(p)) { const [b1, b2] = spanOf(p.x0b, p.vb, p.ab, p.tMax); a = Math.min(a, b1); b = Math.max(b, b2); }
  const m = Math.max(2, 0.12 * (b - a)), w = Math.max(b - a + 2 * m, 12), c = (a + b) / 2;
  return { xmin: c - w / 2, xmax: c + w / 2, ymin: p.showTrace ? -0.36 * w : -0.15 * w, ymax: p.showTrace ? 0.41 * w : 0.22 * w };   // il suolo sta sotto i cursori e le formule
}

export default {
  id: 'uniform',
  sceneVec: ['v'],   // la velocità è già sulla scena: niente simbolo doppio
  title: 'Moto rettilineo',
  subtitle: 'MRU, moto uniformemente accelerato (MRUA), incontro e sorpasso',
  gridLabels: p => !p.showTrace,   // con il grafico x(t) acceso i numeri li porta il suo asse x, allineato alla scena
  drawBackground(ctx, cam, colors) {
    if (ctx.canvas.isConnected) { back(ctx, cam, colors, this.gridLabels); return; }
    ctx.fillStyle = palette(colors).bg; ctx.fillRect(0, 0, cam.w, cam.h);   // istantanee: disegno piatto su fondo pieno
  },
  orbit(dx, dy, p) { return orbit3d('uniform', !!p.show3d, dx, dy); },

  params: [
    { key: 'scene', type: 'select', label: 'Situazione', value: 'single', refit: true, options: [
      { value: 'single', label: 'Un corpo (MRU / MRUA)' },
      { value: 'pair', label: 'Due corpi (incontro / sorpasso)' },
    ] },
    { key: 'x0', label: 'Posizione iniziale x₀ (o x₀A)', unit: 'm', min: -30, max: 30, step: 0.5, value: -6 },
    { key: 'v', label: 'Velocità iniziale v₀ (o v₀A)', unit: 'm/s', min: -20, max: 20, step: 0.1, value: 2, tune: true },
    { key: 'a', label: 'Accelerazione a (o aA)', unit: 'm/s²', min: -10, max: 10, step: 0.1, value: 0, tune: true },
    { key: 'x0b', showIf: isPair, label: 'Posizione iniziale B, x₀B', unit: 'm', min: -30, max: 30, step: 0.5, value: 14 },
    { key: 'vb', showIf: isPair, label: 'Velocità iniziale B, v₀B', unit: 'm/s', min: -20, max: 20, step: 0.1, value: -2, tune: true },
    { key: 'ab', showIf: isPair, label: 'Accelerazione B, aB', unit: 'm/s²', min: -10, max: 10, step: 0.1, value: 0, tune: true },
    { key: 'tMax', label: 'Durata della simulazione', unit: 's', min: 2, max: 60, step: 1, value: 8 },
    { key: 'show3d', type: 'toggle', label: 'Vista 3D', value: true, live: true, refit: true },
    { key: 'showTrace', type: 'toggle', label: 'Grafico x(t) sulla scena', value: true, live: true, refit: true },
    { key: 'strobe', type: 'toggle', label: 'Posizioni ogni secondo', value: true, live: true },
  ],

  presets: [
    { label: 'Verso destra (MRU)', values: { scene: 'single', x0: -6, v: 2, a: 0, tMax: 8 } },
    { label: 'Verso sinistra (MRU)', values: { scene: 'single', x0: 8, v: -1.5, a: 0, tMax: 8 } },
    { label: 'Partenza da fermo (MRUA)', values: { scene: 'single', x0: 0, v: 0, a: 2, tMax: 6 } },
    { label: 'Frenata e inversione', values: { scene: 'single', x0: -8, v: 8, a: -2, tMax: 8 } },
    { label: 'Incontro frontale (MRU)', values: { scene: 'pair', x0: -10, v: 4, a: 0, x0b: 14, vb: -2, ab: 0, tMax: 6 } },
    { label: 'Inseguimento: auto vs camion', values: { scene: 'pair', x0: -10, v: 0, a: 2, x0b: -10, vb: 6, ab: 0, tMax: 8 } },
    { label: 'Sorpasso con vantaggio', values: { scene: 'pair', x0: -12, v: 6, a: 0, x0b: -4, vb: 4, ab: 0, tMax: 6 } },
  ],

  view(p) { const b = baseView(p); return p.show3d ? { ...b, room: { left: reach(p, b, -1), right: reach(p, b, 1) } } : b; },

  follow(s, p) {
    const vCur = s.t === 0 ? p.v : s.v;
    const aPx = p.show3d ? nose(p) * SC + 10 : Math.abs(vCur) > 1e-6 ? arrowPx(Math.abs(vCur), VREF, VA) + 28 : 0;   // in 3D il posto per la freccia lo dà già view
    if (isPair(p)) {
      return { mode: 'pan', pts: [[s.x, RB], [s.xb, RB]], padPx: { left: 48, right: 48, top: 32, bottom: 28 } };
    }
    return {
      mode: 'pan',
      pts: [[s.x, RB]],
      padPx: {
        left: vCur < 0 ? aPx : vCur === 0 ? 18 : 2,
        right: vCur > 0 ? aPx : vCur === 0 ? 18 : 2,
        top: 28,
        bottom: 28,
      },
    };
  },

  init(p) {
    return {
      t: 0, x: p.x0, v: p.v, xb: p.x0b, vb: p.vb,
      tuned: false, tEnd: p.tMax, dirA: faces(p.v, p.a), dirB: faces(p.vb, p.ab),   // il muso guarda dove si parte: dopo l'inversione si va in retromarcia
      trace: [[0, p.x0]], traceB: [[0, p.x0b]],
      strobe: [p.x0], strobeB: [p.x0b],
    };
  },

  step(s, dt, p) {
    const t0 = s.t, t1 = Math.min(t0 + dt, s.tEnd), h = t1 - t0;
    if (h <= 0) return;
    const x0 = s.x, v0 = s.v, xb0 = s.xb, vb0 = s.vb;
    s.x = x0 + v0 * h + 0.5 * p.a * h * h;
    s.v = v0 + p.a * h;
    if (isPair(p)) {
      s.xb = xb0 + vb0 * h + 0.5 * p.ab * h * h;
      s.vb = vb0 + p.ab * h;
    }
    s.t = t1;
    s.trace.push([s.t, s.x]);
    if (isPair(p)) s.traceB.push([s.t, s.xb]);
    while (s.strobe.length <= Math.floor(s.t + 1e-9)) {
      const k = s.strobe.length, dk = k - t0;
      s.strobe.push(x0 + v0 * dk + 0.5 * p.a * dk * dk);
      if (isPair(p)) s.strobeB.push(xb0 + vb0 * dk + 0.5 * p.ab * dk * dk);
    }
  },

  // In corsa il corpo prosegue dalla posizione attuale con la nuova velocità/accelerazione.
  retune(s, p, old) {
    if (p.v !== old.v) { s.v = p.v; s.tuned = true; }
    if (p.vb !== old.vb) { s.vb = p.vb; s.tuned = true; }
    if (p.a !== old.a || p.ab !== old.ab) s.tuned = true;
  },

  done: s => s.t >= s.tEnd,

  sample(s, p) {
    return isPair(p)
      ? { t: s.t, x: s.x, xb: s.xb, v: s.v, vb: s.vb }
      : { t: s.t, x: s.x, v: s.v, a: p.a };
  },

  graphs(p) {
    if (isPair(p)) {
      return [
        { title: 'Posizione', series: [{ key: 'x', label: 'x_A (m)', color: 'weight' }, { key: 'xb', label: 'x_B (m)', color: 'vel' }] },
        { title: 'Velocità', series: [{ key: 'v', label: 'v_A (m/s)', color: 'weight' }, { key: 'vb', label: 'v_B (m/s)', color: 'vel' }] },
      ];
    }
    return [
      { title: 'Posizione', series: [{ key: 'x', label: 'x (m)', color: 'vel' }] },
      { title: 'Velocità', series: [{ key: 'v', label: 'v (m/s)', color: 'vel' }] },
      ...(Math.abs(p.a) > 1e-6 ? [{ title: 'Accelerazione', series: [{ key: 'a', label: 'a (m/s²)', color: 'acc' }] }] : []),
    ];
  },

  bodies(s, p, { scale, size }) {
    const fresh = s.t === 0, V = p.show3d && view3, q = unitOf(p), rPx = V ? 1.15 * q * scale : Math.max(RB * scale, MINPX);
    // Nel modello pieno le forze partono dal centro del mezzo, nella sua corsia.
    const place = (x, b) => { if (!V) return { x, y: RB }; const z = laneOf(p, b), y = MID * q, [X, Y] = V.p(x, y, z); return { x: X, y: Y, wx: x, wy: y, z, proj: (...w) => V.p(...w), noResize: true }; };
    const bodyA = {
      key: 'ball', title: isPair(p) ? '\\text{corpo A}' : 'il corpo',
      ...place(fresh ? p.x0 : s.x),
      rPx: rPx * (V ? 1 : size('ball')), m: 1, color: 'red',
      v: [fresh ? p.v : s.v, 0], a: [p.a, 0],
      forces: [
        { name: 'P', fx: 0, fy: -9.81, color: 'weight' },
        { name: 'N', fx: 0, fy: 9.81, color: 'normal' },
        ...(Math.abs(p.a) > 1e-6 ? [{ name: 'F', fx: p.a, fy: 0, color: 'acc' }] : []),
      ],
      note: Math.abs(p.a) > 1e-6
        ? '\\text{massa di riferimento } 1\\ \\mathrm{kg}: F = m a'
        : '\\text{massa di riferimento } 1\\ \\mathrm{kg}: \\sum \\vec F = \\vec 0 \\Rightarrow \\vec v = \\text{cost.}',
    };
    if (!isPair(p)) return [bodyA];
    return [bodyA, {
      key: 'ballB', title: '\\text{corpo B}',
      ...place(fresh ? p.x0b : s.xb, true),
      rPx: rPx * (V ? 1 : size('ballB')), m: 1, color: 'blue',
      v: [fresh ? p.vb : s.vb, 0], a: [p.ab, 0],
      forces: [
        { name: 'P', fx: 0, fy: -9.81, color: 'weight' },
        { name: 'N', fx: 0, fy: 9.81, color: 'normal' },
        ...(Math.abs(p.ab) > 1e-6 ? [{ name: 'F_B', fx: p.ab, fy: 0, color: 'acc' }] : []),
      ],
    }];
  },

  handles(s, p) {
    if (p.show3d && view3) {
      const y = MID * unitOf(p), at = (id, x, b) => { const [X, Y] = view3.p(x, y, laneOf(p, b)); return { id, x: X, y: Y }; };
      return [at('v', tipX(p, p.x0, p.v)), at('x0', p.x0), ...(isPair(p) ? [at('vb', tipX(p, p.x0b, p.vb), true), at('x0b', p.x0b, true)] : [])];
    }
    const h = [{ id: 'x0', x: p.x0, y: RB }, { id: 'v', x: p.x0 + vLen(p.v), y: RB }];
    if (isPair(p)) {
      const yB = RB * 2.5;
      h.push({ id: 'x0b', x: p.x0b, y: yB }, { id: 'vb', x: p.x0b + vLen(p.vb), y: yB });
    }
    return h;
  },

  drag(id, wx, wy, p) {
    if (p.show3d && view3) {
      const b = id.endsWith('b'); [wx] = view3.unproject(wx, wy, laneOf(p, b));
      if (id[0] === 'v') { const c = b ? p.x0b : p.x0, d = wx - c; wx = c + Math.sign(d) * Math.max(0, Math.abs(d) - nose(p)); }   // la freccia parte dal muso
    }
    if (id === 'x0') p.x0 = clamp(Math.round(wx * 2) / 2, -30, 30);
    if (id === 'x0b') p.x0b = clamp(Math.round(wx * 2) / 2, -30, 30);
    if (id === 'v') {
      const d = (wx - p.x0) * SC;
      p.v = clamp(Math.round(Math.sign(d) * arrowMag(Math.abs(d), VREF, VA) * 10) / 10, -20, 20);
    }
    if (id === 'vb') {
      const d = (wx - p.x0b) * SC;
      p.vb = clamp(Math.round(Math.sign(d) * arrowMag(Math.abs(d), VREF, VA) * 10) / 10, -20, 20);
    }
  },

  pinInfo(key) { return last && key in last && typeof last[key] === 'number' ? { value: last[key] } : undefined; },

  mount() { stage.reset(); },

  draw(P, s, p, ui) {
    const S = stage.begin(P, ui), S0 = P.S;
    // Camera senza rotazione: l'asse x resta orizzontale e il grafico x(t) sta esattamente sotto il mezzo.
    const V3 = S.snap ? null : camera3d(S, 'uniform', !!p.show3d, 19 * Math.PI / 180, 0, { up: 'y', lens: 2.4 }), V = V3?.tilt() > 0.001 ? V3 : null;
    if (!S.snap) view3 = V;
    if (!V) { this.flat(P, S, s, p, ui); return; }
    P.flat = S0.bind(P);
    this.solid(P, S, s, p, ui, V);
    P.S = S0;
  },

  solid(P, S, s, p, ui, V) {
    const M = S.M, sc = P.cam.scale, fresh = s.t === 0, pair = isPair(p); SC = sc; last = p;
    const meets = pair && !s.tuned ? meetTimes(p).filter(m => m.t <= p.tMax + 1e-6) : [], { out, A, B, q, half, h, after } = solids(P, s, p, S, meets);
    solidScene(out); after();
    const on = (z, y = 0) => { P.S = (a, b) => P.flat(...V.p(a, b + y, z)); };
    on(0); ruler(P, V, { y: 0, h, z: half, zb: -half, lines: false });
    // Bandierine: arresto o incontro, sopra il palo dietro la strada.
    on(-half - 0.35 * q);
    for (const f of flags(s, p, meets)) { const [a, b] = P.S(f.x, 3.3 * q); tex(P, a, b - 9, f.tex, { size: 15, color: M.vec[f.color], halo: M.bg, alpha: S.grow('flag' + f.color + f.t.toFixed(2), 0.7) }); }
    const body = (C, b, v, a, x0, n) => {
      on(C.z);
      const top = (b ? TOPB : TOPA) * q, x = C.x, y = MID * q, col = b || !pair ? 'vel' : 'weight', tip = tipX(p, x, v);
      if (pair) { on(C.z + 0.88 * q); const [u, w] = P.S(x - C.dir * (b ? 0.7 : 0.35) * q, (b ? 1.2 : 0.74) * q); on(C.z); tex(P, u, w + 5, b ? 'B' : 'A', { size: 16, color: '#ffffff', halo: b ? '#2b6f88' : '#8d342b' }); }
      if (Math.abs(v) > 1e-6) P.arrow(x + nose(p) * Math.sign(v), y, tip, y, { color: col, key: b ? 'vb' : 'v', width: 3.5, label: pair ? (b ? 'v_B' : 'v_A') : 'v' });
      // a sta sul tetto; per A, che ha dietro il furgone, parte dal paraurti sul lato davanti.
      if (Math.abs(a) > 1e-6) { const low = pair && !b, ya = low ? 0.16 * q : top + 13 / sc, xa = low ? x + nose(p) * Math.sign(a) : x; if (low) on(C.z + 0.9 * q); P.arrow(xa, ya, xa + arrowPx(Math.abs(a), AREF, AA) / sc * Math.sign(a), ya, { color: 'acc', key: b ? 'aB' : 'aA', width: 2.8, label: pair ? (b ? 'a_B' : 'a_A') : 'a' }); on(C.z); }
      if (!pair) {   // graffe: x₀ da fermo, Δx in moto
        const yb = top + (Math.abs(a) > 1e-6 ? 30 : 8) / sc, up = (u, w, lab, key) => brace(P, [Math.min(u, w), yb], [Math.max(u, w), yb], lab, { side: 1, grow: S.grow(key, 0.7), color: M.text, alpha: 0.9 });
        if (fresh) { if (Math.abs(x0) * sc > 16) up(0, x0, symVal(P, 'x_0', uq('m', x0)), 'braceX0'); } else if (Math.abs(x - x0) * sc > 16) up(x0, x, symVal(P, '\\Delta x', uq('m', x - x0)), 'braceDx');
      }
      if (fresh) { P.handle(tip, y, ui.active === (b ? 'vb' : 'v')); P.handle(x0, y, ui.active === (b ? 'x0b' : 'x0')); }
    };
    if (B) body(B, true, fresh ? p.vb : s.vb, p.ab, p.x0b);
    body(A, false, fresh ? p.v : s.v, p.a, p.x0);
    if (p.showTrace) { on(half); const gy = P.S(0, -h)[1]; xtChart(P, S, s, p, { gy, gap: 16, meets, solid: true }); }
  },

  flat(P, S, s, p, ui) {
    const M = S.M, sc = P.cam.scale;
    if (!ui.snapshot) { SC = sc; last = p; }
    const fresh = s.t === 0, pair = isPair(p);
    const [x0, v0] = S.smooth('p', [p.x0, p.v], 0.11, !!ui.active || !fresh);
    const x = fresh ? x0 : s.x, v = fresh ? v0 : s.v;
    const kA = ui.size('ball') * S.born('ball'), rW = Math.max(RB, MINPX / sc) * kA;
    const yB = pair ? rW * (Math.abs(p.a) > 1e-6 ? 3.1 : 2.55) : rW;

    P.ground(0);
    P.text(0, 0, 'O', { color: 'muted', dy: 13, dx: -10, align: 'center', size: 12 });

    // Segno di inversione di marcia (v = 0) nel MRUA con frenata.
    if (!pair && !s.tuned && p.v * p.a < -1e-6) {
      const tStop = -p.v / p.a;
      if (tStop > 0 && tStop <= p.tMax) {
        const xStop = posAt(p.x0, p.v, p.a, tStop);
        P.line([[xStop, 0], [xStop, rW * 3.1]], { color: 'acc', width: 1.1, dash: [4, 4], alpha: 0.65 });
        const [sx, sy] = P.S(xStop, rW * 3.1);
        tex(P, sx, sy - 10, 'v=0', { size: 13, color: M.vec.acc, halo: M.bg });
      }
    }

    // Segno verticale del/dei punti di incontro nel caso a due corpi.
    const meets = pair && !s.tuned ? meetTimes(p).filter(m => m.t <= p.tMax + 1e-6) : [];
    for (const mt of meets) {
      P.line([[mt.x, 0], [mt.x, yB + rW * 1.9]], { color: 'normal', width: 1.2, dash: [4, 4], alpha: 0.7 });
      const [mx, my] = P.S(mt.x, yB + rW * 1.9);
      tex(P, mx, my - 10, `t^*=${tn(mt.t, 1)}\\,\\mathrm{s}`, { size: 13, color: M.vec.normal, halo: M.bg });
    }

    // Posizioni a intervalli di 1 s (nel MRUA la spaziatura cresce linearmente).
    if (p.strobe && !fresh) {
      for (const xs of s.strobe) P.circle(xs, rW, 3.5, { fill: M.body.red, alpha: 0.55 });
      if (pair) for (const xs of s.strobeB) P.circle(xs, yB, 3.5, { fill: M.body.blue, alpha: 0.55 });
    }

    // Impronte di partenza.
    if (!fresh) {
      P.circle(x0, rW, rW * sc, { stroke: M.muted, width: 1.2, alpha: 0.55 });
      P.line([[x0, 0], [x0, 2 * rW]], { color: 'muted', width: 1, dash: [3, 4], alpha: 0.55 });
      if (pair) P.circle(p.x0b, yB, rW * sc, { stroke: M.muted, width: 1.1, alpha: 0.45 });
    }

    // Graffe sopra il corpo singolo: x₀ da fermo, Δx in moto.
    if (!pair) {
      const yb = 2 * rW + (Math.abs(p.a) > 1e-6 ? 34 : 10) / sc;
      const up = (a, b, lab, key) => brace(P, [Math.min(a, b), yb], [Math.max(a, b), yb], lab, { side: 1, grow: S.grow(key, 0.7), color: M.text, alpha: 0.9 });
      if (fresh) {
        if (Math.abs(x0) * sc > 16) up(0, x0, symVal(P, 'x_0', uq('m', x0)), 'braceX0');
      } else if (Math.abs(x - x0) * sc > 16) {
        up(x0, x, symVal(P, '\\Delta x', uq('m', x - x0)), 'braceDx');
      }
    }

    // Corpo A (rosso).
    ball(P, x, rW, { r: RB * kA, minPx: MINPX * kA, color: 'red' });
    if (pair) {
      const [ax, ay] = P.S(x, rW);
      tex(P, ax, ay + 5, 'A', { size: 13, color: M.text });
    }
    if (Math.abs(v) > 1e-6) {
      const L = arrowPx(Math.abs(v), VREF, VA) / sc * Math.sign(v);
      P.arrow(x, rW, x + L, rW, { color: pair ? 'weight' : 'vel', key: 'v', width: 3.5, label: pair ? 'v_A' : 'v' });
      if (fresh) P.handle(x + L, rW, ui.active === 'v');
    }
    if (Math.abs(p.a) > 1e-6) {
      const La = arrowPx(Math.abs(p.a), AREF, AA) / sc * Math.sign(p.a);
      const ya = rW + (pair ? 0.55 : 0.72) * rW + 14 / sc;
      P.arrow(x, ya, x + La, ya, { color: 'acc', key: 'aA', width: 2.8, label: pair ? 'a_A' : 'a' });
    }

    // Corpo B (blu, leggermente rialzato in corsia parallela per non coprire A all'incontro).
    if (pair) {
      const xb = fresh ? p.x0b : s.xb, vb = fresh ? p.vb : s.vb;
      const kB = ui.size('ballB') * S.born('ballB');
      P.line([[P.cam.toWorld(0, 0)[0], yB - rW], [P.cam.toWorld(P.cam.w, 0)[0], yB - rW]], { color: 'muted', width: 1, dash: [2, 6], alpha: 0.25 });
      ball(P, xb, yB, { r: RB * kB, minPx: MINPX * kB, color: 'blue' });
      const [bx, by] = P.S(xb, yB);
      tex(P, bx, by + 5, 'B', { size: 13, color: M.text });
      if (Math.abs(vb) > 1e-6) {
        const Lb = arrowPx(Math.abs(vb), VREF, VA) / sc * Math.sign(vb);
        P.arrow(xb, yB, xb + Lb, yB, { color: 'vel', key: 'vb', width: 3.5, label: 'v_B' });
        if (fresh) P.handle(xb + Lb, yB, ui.active === 'vb');
      }
      if (Math.abs(p.ab) > 1e-6) {
        const Lab = arrowPx(Math.abs(p.ab), AREF, AA) / sc * Math.sign(p.ab);
        const yab = yB + 0.72 * rW + 14 / sc;
        P.arrow(xb, yab, xb + Lab, yab, { color: 'acc', key: 'aB', width: 2.8, label: 'a_B' });
      }
      if (fresh) P.handle(p.x0b, yB, ui.active === 'x0b');
    }

    if (p.showTrace) xtChart(P, S, s, p, { gy: P.S(0, 0)[1], meets });

    if (fresh) P.handle(x0, rW, ui.active === 'x0');
  },

  formulas(s, p) {
    const X = t => C('vel', t), Vv = C('vel', 'v'), Aa = C('acc', 'a');
    const pair = isPair(p), acc = Math.abs(p.a) > 1e-6;

    if (pair) {
      const meets = !s.tuned ? meetTimes(p) : [];
      const first = meets[0];
      return [
        { h: 'Leggi orarie' },
        { key: true, tex: lawTeX(C('weight', 'x_A(t)'), p.x0, p.v, p.a) },
        { key: true, tex: lawTeX(C('vel', 'x_B(t)'), p.x0b, p.vb, p.ab) },
        { h: 'Incontro / sorpasso' },
        first
          ? { key: true, tex: `x_A=x_B\\ \\text{a } ${C('normal', 't^*')}=${uq('s', first.t)}\\qquad x^*=${uq('m', first.x)}` }
          : { tex: s.tuned ? '\\text{parametri cambiati in corsa}' : '\\text{nessun incontro per } t > 0', cls: 'warn' },
        meets[1] && { tex: `\\text{2º incontro: } t_2^*=${uq('s', meets[1].t)}\\qquad x_2^*=${uq('m', meets[1].x)}` },
        { h: s.t >= s.tEnd ? 'Alla fine' : 'Istante attuale' },
        { tex: `t=${uq('s', s.t)}\\qquad ${C('weight', 'x_A')}=${uq('m', s.x)}\\qquad ${C('vel', 'x_B')}=${uq('m', s.xb)}` },
        { tex: `d=|x_B-x_A|=${uq('m', Math.abs(s.xb - s.x))}` },
        { tex: `v_A=${uq('m/s', s.v)}\\qquad v_B=${uq('m/s', s.vb)}` },
      ].filter(Boolean);
    }

    const tStop = !s.tuned && p.v * p.a < -1e-6 ? -p.v / p.a : null;
    const dStop = tStop != null ? (p.v * p.v) / (2 * Math.abs(p.a)) : null;
    const tO = !s.tuned && !acc && Math.abs(p.v) > 1e-9 ? -p.x0 / p.v : null;

    return [
      { h: acc ? 'Leggi orarie (MRUA)' : 'Legge oraria (MRU)' },
      { key: true, tex: acc ? `${X('x(t)')}=x_0+v_0\\,t+\\tfrac12 ${Aa}\\,t^2` : `${X('x(t)')}=x_0+${Vv}\\,t` },
      !s.tuned && { tex: lawTeX(X('x(t)'), p.x0, p.v, p.a) },
      acc
        ? { key: true, tex: `${Vv}(t)=v_0+${Aa}\\,t` }
        : { key: true, tex: `${Vv}=\\dfrac{\\Delta x}{\\Delta t}=${uq('m/s', p.v, 1)}\\qquad a=0` },
      acc && { tex: `v^2=v_0^2+2\\,${Aa}\\,\\Delta x` },
      tStop != null && { h: 'Frenata e inversione' },
      tStop != null && { key: true, tex: `t_{\\text{stop}}=-\\dfrac{v_0}{a}=${uq('s', tStop)}\\qquad s_{\\text{fren}}=\\dfrac{v_0^2}{2|a|}=${uq('m', dStop)}` },
      tO != null && tO > 0 && tO <= p.tMax && { tex: `\\text{passa per O a }t=-\\dfrac{x_0}{${Vv}}=${uq('s', tO)}` },
      { h: s.t >= s.tEnd ? 'Alla fine' : 'Istante attuale' },
      { tex: `t=${uq('s', s.t)}\\qquad ${X('x')}=${uq('m', s.x)}\\qquad ${Vv}=${uq('m/s', s.v)}` },
      { tex: `\\Delta x=${uq('m', s.x - p.x0)}` },
      !acc && p.v === 0 && { tex: `${Vv}=0:\\ \\text{il corpo è fermo}`, cls: 'warn' },
    ].filter(Boolean);
  },

  theory: `
<h2>Moto rettilineo (MRU e MRUA)</h2>
<p>Un corpo che si muove lungo una retta può avere velocità costante (<b>moto rettilineo uniforme</b>, MRU) oppure accelerazione costante (<b>moto rettilineo uniformemente accelerato</b>, MRUA).</p>

<h3>Moto rettilineo uniforme ($a = 0$)</h3>
$$x(t) = x_0 + v\\,t \\qquad v = \\frac{\\Delta x}{\\Delta t} = \\text{costante}$$
<p>Il grafico di $x(t)$ è una <b>retta</b> di pendenza $v$; i punti ogni secondo sono equidistanti. Sulla scena il tempo scende verso il basso, così $x$ resta allineata al corpo.</p>

<h3>Moto uniformemente accelerato ($a = \\text{cost.}$)</h3>
$$v(t) = v_0 + a\\,t \\qquad x(t) = x_0 + v_0\\,t + \\tfrac12 a\\,t^2 \\qquad v^2 = v_0^2 + 2 a\\,\\Delta x$$
<p>Il grafico di $x(t)$ è una <b>parabola</b> (nella scheda Grafici: concavità verso l'alto se $a &gt; 0$, verso il basso se $a &lt; 0$). Partendo da fermo, gli spazi percorsi in secondi successivi stanno come $1 : 3 : 5 : 7\\dots$ (legge dei numeri dispari di Galileo).</p>
<div class="box">Se $v_0$ e $a$ hanno segno opposto, il corpo <b>frena</b> fino a fermarsi all'istante $t_{\\text{stop}} = -v_0/a$, dopo uno spazio di frenata $s_{\\text{fren}} = v_0^2 / (2|a|)$, e poi inverte il verso del moto.</div>

<h3>Incontro e sorpasso di due corpi</h3>
<p>Due corpi A e B si incontrano all'istante $t^*$ in cui occupano la stessa posizione: $x_A(t^*) = x_B(t^*)$. Sul grafico $x(t)$ l'incontro è l'<b>intersezione</b> delle due curve.</p>
<ul>
  <li><b>Entrambi in MRU</b>: equazione di 1° grado, $t^* = (x_{0B} - x_{0A})/(v_A - v_B)$.</li>
  <li><b>Almeno uno in MRUA</b> (es. inseguimento di un'auto che parte da ferma dietro un camion a velocità costante): equazione di 2° grado in $t$, che può dare zero, uno o due incontri.</li>
</ul>

<h3>Prova con la simulazione</h3>
<ol>
  <li>Scegli «Partenza da fermo (MRUA)» con «Posizioni ogni secondo»: verifica che le distanze tra i pallini crescono come $1 : 3 : 5\\dots$</li>
  <li>Con «Frenata e inversione» confronta il punto segnato $v = 0$ con $s_{\\text{fren}} = v_0^2/(2|a|)$.</li>
  <li>Prova «Incontro frontale» e «Inseguimento: auto vs camion»: guarda dove si incrociano le due curve nel grafico $x(t)$.</li>
</ol>

<h3>Esercizi</h3>
<details><summary>1. Un'auto frena da $v_0 = 20$ m/s con $a = -4$ m/s². Quanto tempo impiega a fermarsi e che spazio percorre?</summary>
<p>$t_{\\text{stop}} = 20/4 = 5$ s; $s_{\\text{fren}} = 20^2 / (2 \\cdot 4) = 50$ m.</p></details>
<details><summary>2. A parte da $x_0 = -10$ m a 4 m/s; B parte da 14 m a −2 m/s. Quando e dove si incontrano?</summary>
<p>$-10 + 4t = 14 - 2t \\Rightarrow 6t = 24 \\Rightarrow t^* = 4$ s; $x^* = 6$ m.</p></details>
<details><summary>3. Un camion passa a 6 m/s proprio quando un'auto parte da ferma con $a = 2$ m/s². Quando lo raggiunge e a che velocità?</summary>
<p>$\\tfrac12 \\cdot 2 t^2 = 6t \\Rightarrow t^* = 6$ s; in quel momento l'auto ha velocità $v = a t^* = 12$ m/s (il doppio del camion).</p></details>
`,
};
