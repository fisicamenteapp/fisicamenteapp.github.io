import { tn, clamp, niceStep } from '../core/math.js';
import { tex, palette, isAxesShown } from '../core/manim.js';
import { uq } from '../core/units.js';
import { Stage, C, symVal } from '../core/annot.js';
import { scopeTrace } from '../core/osc.js';
import { camera3d, background3d, orbit3d } from '../core/view3d.js';
import { solidScene } from '../core/solid3d.js';
import { rippleTank } from '../core/wave3d.js';

const stage = new Stage(), back = background3d('sources', { default3d: true });
let view3 = null;                  // ultima camera 3D, per toccare e trascinare a camera girata
const TWO_PI = 2 * Math.PI;
// Celle del campo disegnato (poi ingrandito con smussatura): circa CELLS in tutto lo schermo, di almeno 4 px.
// Un numero fisso di celle tiene il costo di ogni fotogramma uguale su qualsiasi schermo.
const CELLS = 22000;

// Velocità effettiva della sorgente 1: sempre sotto quella dell'onda (oltre si formerebbe un'onda d'urto).
const uOf = (p, i = 1) => (i === 2 && !p.on2 ? 0 : Math.min(i === 1 ? p.vs : p.vs2 ?? 0, 0.95 * p.v));
// Vettore velocità della sorgente i: modulo uOf, direzione dir1/dir2 (gradi da +x).
const uVec = (p, i) => { const u = uOf(p, i), a = (i === 1 ? p.dir1 ?? 0 : p.dir2 ?? 0) * Math.PI / 180; return [u * Math.cos(a), u * Math.sin(a)]; };
const moving = p => uOf(p, 1) > 1e-9 || uOf(p, 2) > 1e-9;

// Distanza percorsa dall'onda che arriva in (x, y) all'istante t dalla sorgente i, e istante di emissione.
// Le sorgenti stanno a distanza d attorno al punto medio (cx, cy), lungo la direzione ang (gradi): si trascinano
// libere sul piano. Ognuna parte dalla sua posizione e si muove di moto rettilineo uniforme con velocità u (vettore).
// Restituisce solo l'istante di emissione (nessun oggetto: la funzione gira decine di migliaia di volte per fotogramma);
// la distanza percorsa è v (t − τ).
function emitted(p, i, x, y0, t) {
  const [bx, by] = base(p, i), dx = x - bx, y = y0 - by, v = p.v;
  const [ux, uy] = uVec(p, i), u2 = ux * ux + uy * uy;
  if (u2 < 1e-18) return t - Math.sqrt(dx * dx + y * y) / v;
  // |(dx, y) − u τ| = v (t − τ): equazione di secondo grado in τ; per |u| < v una sola radice ha τ ≤ t.
  const A = u2 - v * v, B = 2 * v * v * t - 2 * (dx * ux + y * uy), Cc = dx * dx + y * y - v * v * t * t;
  const D = Math.sqrt(Math.max(0, B * B - 4 * A * Cc));
  // A < 0: la radice più piccola è quella fisica (l'altra, con τ > t, nasce solo dall'elevamento al quadrato).
  return (-B + D) / (2 * A);
}

// Posizione di partenza della sorgente i (ferma).
function base(p, i) {
  const A = (p.ang ?? 0) * Math.PI / 180, h = (i === 1 ? -p.d : p.d) / 2;
  return [(p.cx ?? 0) + h * Math.cos(A), (p.cy ?? 0) + h * Math.sin(A)];
}

// Contributo di una sorgente: sinusoide emessa all'istante tau, che si attenua allontanandosi (onda circolare).
function wave(p, i, x, y, t) {
  if (i === 2 && !p.on2) return 0;
  const tau = emitted(p, i, x, y, t);
  if (tau < 0) return 0;
  const f = i === 1 ? p.f1 : p.f2, lam = p.v / f, ph = i === 1 ? 0 : p.phi * Math.PI / 180, r = p.v * (t - tau);
  const edge = Math.min(1, tau * f * 2);   // il fronte entra morbido (mezzo periodo)
  return edge * Math.sqrt(lam / (r + lam)) * Math.sin(TWO_PI * f * tau + ph);
}
const field = (p, x, y, t) => wave(p, 1, x, y, t) + wave(p, 2, x, y, t);

const srcPos = (p, i, t) => { const [x, y] = base(p, i), [ux, uy] = uVec(p, i), tt = Math.max(0, t); return [x + ux * tt, y + uy * tt]; };

// Freccia della velocità: lunga k (0,8 + 3 u/v) metri, con k che segue l'inquadratura; la maniglia sta sulla punta
// (a velocità nulla resta a 0,8 k, nella direzione scelta, per poterla afferrare).
const arrowK = p => viewW(p) / 10;
function arrowTip(p, i, t) {
  const [x, y] = srcPos(p, i, t), a = (i === 1 ? p.dir1 ?? 0 : p.dir2 ?? 0) * Math.PI / 180, L = arrowK(p) * (0.8 + 3 * uOf(p, i) / p.v);
  return [x + L * Math.cos(a), y + L * Math.sin(a)];
}
function aimArrow(p, i, wx, wy) {
  const [x, y] = base(p, i), dx = wx - x, dy = wy - y, r = Math.hypot(dx, dy) / arrowK(p);
  const u = clamp(Math.round((r - 0.8) / 3 * p.v * 20) / 20, 0, 50);
  if (r > 0.2) p[i === 1 ? 'dir1' : 'dir2'] = Math.round(Math.atan2(dy, dx) * 180 / Math.PI);
  p[i === 1 ? 'vs' : 'vs2'] = u;
}
const viewW = p => clamp(Math.max(p.d * 0.75 + 3, 4 * p.v / p.f1), 5, 30);

// Trascinando una sorgente l'altra resta ferma: si ricavano d, punto medio e direzione.
function place(p, i, wx, wy) {
  const r = v => Math.round(v * 10) / 10, [ox, oy] = base(p, i === 1 ? 2 : 1);
  const [x1, y1, x2, y2] = i === 1 ? [r(wx), r(wy), ox, oy] : [ox, oy, r(wx), r(wy)];
  const d = Math.min(30, Math.hypot(x2 - x1, y2 - y1));
  if (d < 0.05) return;
  p.d = Math.round(d * 10) / 10; p.cx = (x1 + x2) / 2; p.cy = (y1 + y2) / 2;
  p.ang = Math.atan2(y2 - y1, x2 - x1) * 180 / Math.PI;
}

// Valori di partenza comuni ai casi: ogni caso cambia solo ciò che lo distingue.
const Z = { look: 'field', f1: 1, f2: 1, v: 2, d: 4, phi: 0, vs: 0, dir1: 0, vs2: 0, dir2: 180, on2: true, showLines: false,
  cx: 0, cy: 0, ang: 0, px: 3, py: 2.5 };

let buf = null;   // canvas fuori schermo per il campo

/* ---------------- Vasca ondulatoria in 3D ---------------- */

// Mezzi lati della vasca: contiene la scena inquadrata, le sorgenti alla partenza e la sonda.
function tankOf(p) {
  const W = viewW(p), m = 0.1 * W, xs = [1.1 * W], ys = [0.72 * W];
  for (const i of p.on2 ? [1, 2] : [1]) { const [x, y] = base(p, i); xs.push(Math.abs(x) + m); ys.push(Math.abs(y) + m); }
  return { W, hx: Math.max(...xs), hy: Math.max(...ys), rim: 0.035 * W };
}
// Metri di quota per unità di campo. L'onda è alta una frazione fissa di λ, così la pendenza si legge a ogni frequenza: è ampliata.
const heightOf = p => Math.min(0.085 * p.v / (p.on2 ? Math.max(p.f1, p.f2) : p.f1), 0.05 * viewW(p));
const inTank = (T, x, y, m = 0) => Math.abs(x) < T.hx - m && Math.abs(y) < T.hy - m;
// Posizione del vibratore: la punta sale e scende con il segnale che emette.
const signal = (p, i, t) => { const f = i === 1 ? p.f1 : p.f2; return Math.min(1, t * f * 2) * Math.sin(TWO_PI * f * t + (i === 1 ? 0 : p.phi * Math.PI / 180)); };
const at3 = (p, x, y, z = 0) => (p.show3d && view3 ? view3.p(x, y, z) : [x, y]);
function tank(p, t, M) {
  const T = tankOf(p), { hx, hy, rim, W } = T, hz = heightOf(p), r = 0.022 * W, up = 0.11 * W, low = -0.05 * W, lip = 0.035 * W;
  const box = (x, y, w, d) => ({ c: [x, (low + lip) / 2, -y], s: [w, lip - low, d], color: 'solid' });
  const boxes = [box(0, hy + rim / 2, 2 * hx + 2 * rim, rim), box(0, -hy - rim / 2, 2 * hx + 2 * rim, rim), box(hx + rim / 2, 0, rim, 2 * hy), box(-hx - rim / 2, 0, rim, 2 * hy)];
  const balls = [], bars = [], dots = [], tips = {};
  for (const i of p.on2 ? [1, 2] : [1]) {   // fuori dalla vasca il vibratore non c'è, ma il numero di forme resta lo stesso
    const [x, y] = srcPos(p, i, t), on = inTank(T, x, y, r), z = on ? hz * signal(p, i, t) : -1e3, col = i === 1 ? M.vec.vel : M.vec.friction;
    balls.push({ c: [x, z + 0.4 * r, -y], r, color: col }); bars.push({ a: [x, z + r, -y], b: [x, z + up, -y], r: 0.34 * r, color: 'steel' });
    if (on) { dots.push([x, y, z + 0.4 * r, r]); tips[i] = z + up; }
  }
  const zp = hz * field(p, p.px, p.py, t);
  if (inTank(T, p.px, p.py)) { balls.push({ c: [p.px, zp + 0.35 * r, -p.py], r, color: M.vec.weight }); dots.push([p.px, p.py, zp + 0.35 * r, r]); }
  else balls.push({ c: [p.px, -1e3, -p.py], r, color: M.vec.weight });
  solidScene({ up: 'z', unit: W / 5, floor: low, far: 14, light: [-0.62, 0.70, -0.42], boxes, balls, bars, bound: [-hx - rim, hx + rim, -hy - rim, hy + rim] });
  const src = (p.on2 ? [1, 2] : [1]).map(i => { const [x, y] = base(p, i), [ux, uy] = uVec(p, i); return { x, y, ux, uy, f: i === 1 ? p.f1 : p.f2, ph: i === 1 ? 0 : p.phi * Math.PI / 180 }; });
  rippleTank({ hx, hy, v: p.v, t, src, hz, norm: p.on2 ? 1.5 : 0.8, fronts: p.look === 'fronts' ? 1 : 0, step: isAxesShown() ? niceStep(W / 5) : 0, dots, rim });
  return { ...T, tips, zp, low, lip };
}

export default {
  id: 'sources',
  dragTune: true,
  title: 'Due sorgenti',
  subtitle: 'Interferenza, battimenti ed effetto Doppler',
  dt: 1 / 120,
  sweepHorizon: 15,
  drawBackground(ctx, cam, colors) {
    if (ctx.canvas.isConnected) { back(ctx, cam, colors); return; }
    ctx.fillStyle = palette(colors).bg; ctx.fillRect(0, 0, cam.w, cam.h);   // istantanee: disegno piatto su fondo pieno
  },
  orbit(dx, dy, p) { return orbit3d('sources', !!p.show3d, dx, dy); },

  params: [
    { key: 'show3d', type: 'toggle', label: 'Vista 3D', value: true, live: true, refit: true },
    { key: 'look', type: 'select', label: 'Vista', value: 'field', live: true,
      options: [{ label: 'Campo dell\'onda', value: 'field' }, { label: 'Fronti d\'onda', value: 'fronts' }] },
    { key: 'f1', label: 'Frequenza sorgente 1  f₁', unit: 'Hz', min: 0.1, max: 10, step: 0.01, value: 1, tune: true },
    { key: 'f2', label: 'Frequenza sorgente 2  f₂', unit: 'Hz', min: 0.1, max: 10, step: 0.01, value: 1, tune: true },
    { key: 'v', label: 'Velocità dell\'onda v', unit: 'm/s', min: 0.2, max: 50, step: 0.1, value: 2, tune: true },
    { key: 'd', label: 'Distanza tra le sorgenti d', unit: 'm', min: 0, max: 30, step: 0.1, value: 4, tune: true },
    { key: 'phi', label: 'Sfasamento della sorgente 2  φ', unit: '°', min: 0, max: 360, step: 1, value: 0, tune: true },
    { key: 'vs', label: 'Velocità della sorgente 1 (Doppler)', unit: 'm/s', min: 0, max: 50, step: 0.05, value: 0, tune: true },
    { key: 'dir1', label: 'Direzione del moto di S₁', unit: '°', min: -180, max: 180, step: 1, value: 0, tune: true },
    { key: 'vs2', label: 'Velocità della sorgente 2 (Doppler)', unit: 'm/s', min: 0, max: 50, step: 0.05, value: 0, tune: true },
    { key: 'dir2', label: 'Direzione del moto di S₂', unit: '°', min: -180, max: 180, step: 1, value: 180, tune: true },
    { key: 'on2', type: 'toggle', label: 'Seconda sorgente', value: true, tune: true },
    { key: 'showLines', type: 'toggle', label: 'Linee nodali', value: false, live: true },
    { key: 'showTrace', type: 'toggle', label: 'Segnale nella sonda', short: 'Segnale sonda', icon: 'probe', value: true, live: true },
    { key: 'px', label: 'Sonda x', unit: 'm', min: -40, max: 40, step: 0.1, value: 3, live: true, hidden: true },
    { key: 'py', label: 'Sonda y', unit: 'm', min: -40, max: 40, step: 0.1, value: 2.5, live: true, hidden: true },
    { key: 'cx', label: 'Punto medio x', unit: 'm', min: -30, max: 30, step: 0.05, value: 0, hidden: true, tune: true },
    { key: 'cy', label: 'Punto medio y', unit: 'm', min: -30, max: 30, step: 0.05, value: 0, hidden: true, tune: true },
    { key: 'ang', label: 'Direzione S₁S₂', unit: '°', min: -180, max: 180, step: 0.1, value: 0, hidden: true, tune: true },
    { key: 'tMax', label: 'Durata della simulazione', unit: 's', min: 5, max: 300, step: 5, value: 60 },
  ],

  presets: [
    { label: 'Interferenza', values: { ...Z, showLines: true } },
    { label: 'Sorgenti in opposizione', values: { ...Z, phi: 180, showLines: true } },
    { label: 'Sorgenti in quadratura', values: { ...Z, phi: 90, showLines: true } },
    { label: 'Sorgenti vicine (d < λ)', values: { ...Z, d: 1.2, showLines: true } },
    { label: 'Sorgenti su una diagonale', values: { ...Z, d: 6, ang: 45, showLines: true } },
    { label: 'Onda stazionaria (sorgenti lontane)', values: { ...Z, d: 30, px: 0.5, py: 0, showLines: true } },
    { label: 'Onde quasi piane che si incrociano', values: { ...Z, d: 28.3, cx: -10, cy: -7, ang: -45, px: 0, py: 3, showLines: false } },
    { label: 'Battimenti', values: { ...Z, f2: 1.15, d: 0.6 } },
    { label: 'Battimenti nello spazio', values: { ...Z, f2: 1.1, d: 6, showLines: false } },
    { label: 'Effetto Doppler', values: { ...Z, look: 'fronts', d: 6, vs: 1, on2: false } },
    { label: 'Quasi onda d\'urto (v_s ≈ v)', values: { ...Z, look: 'fronts', d: 6, cx: -6, vs: 1.85, on2: false, px: 6, py: 0 } },
    { label: 'Doppler in diagonale', values: { ...Z, look: 'fronts', d: 6, cx: 3, cy: 3, vs: 1, dir1: -135, on2: false, px: -4, py: -3 } },
    { label: 'Due sorgenti che si incrociano', values: { ...Z, look: 'fronts', d: 10, vs: 0.8, dir1: 0, vs2: 0.8, dir2: 180, py: -3 } },
  ],

  view(p) {
    const W = viewW(p);
    if (p.show3d) {   // tutta la vasca, vista di sbieco, sopra la condizione e la moviola
      const T = tankOf(p), k = Math.max(T.hx / 1.1, T.hy / 0.72 * 0.9), tall = typeof innerWidth === 'number' && innerWidth <= 680;
      return tall ? { xmin: -1.22 * k, xmax: 1.22 * k, ymin: -0.9 * k, ymax: 0.7 * k } : { xmin: -1.13 * k, xmax: 1.13 * k, ymin: -0.95 * k, ymax: 0.7 * k };
    }
    return { xmin: -W, xmax: W, ymin: -0.7 * W, ymax: 0.7 * W };
  },

  init(p) { return { t: 0, tEnd: p.tMax }; },
  step(s, dt) { s.t += dt; },
  done: s => s.t >= s.tEnd,

  sample(s, p) {
    return { t: s.t, y: field(p, p.px, p.py, s.t), y1: wave(p, 1, p.px, p.py, s.t), y2: wave(p, 2, p.px, p.py, s.t) };
  },

  graphs: [
    { title: 'Segnale nella sonda', series: [{ key: 'y', label: 'somma', color: 'weight' }] },
    { title: 'Singole sorgenti', series: [{ key: 'y1', label: 'sorgente 1', color: 'vel' }, { key: 'y2', label: 'sorgente 2', color: 'acc' }] },
  ],

  handles(s, p) {
    const at = (id, x, y) => { const [a, b] = at3(p, x, y); return { id, x: a, y: b }; }, h = [at('probe', p.px, p.py)];
    for (const i of p.on2 ? [1, 2] : [1]) h.push(at(`src${i}`, ...srcPos(p, i, s.t)), at(`vel${i}`, ...arrowTip(p, i, s.t)));
    return h;
  },

  drag(id, wx, wy, p) {
    if (p.show3d && view3) {
      [wx, wy] = view3.unproject(wx, wy, 0);
      if (id === 'probe') { const T = tankOf(p), m = 0.03 * T.W; wx = clamp(wx, m - T.hx, T.hx - m); wy = clamp(wy, m - T.hy, T.hy - m); }   // il galleggiante resta nell'acqua
    }
    if (id === 'probe') { p.px = clamp(Math.round(wx * 10) / 10, -40, 40); p.py = clamp(Math.round(wy * 10) / 10, -40, 40); return 'live'; }
    if (id === 'src1') place(p, 1, wx, wy);
    if (id === 'src2') place(p, 2, wx, wy);
    if (id === 'vel1') aimArrow(p, 1, wx, wy);
    if (id === 'vel2') aimArrow(p, 2, wx, wy);
  },

  mount() { stage.reset(); },

  draw(P, s, p, ui) {
    const S = stage.begin(P, ui), S0 = P.S;
    const V3 = S.snap ? null : camera3d(S, 'sources', !!p.show3d, -46 * Math.PI / 180, -12 * Math.PI / 180, { up: 'z' }), V = V3?.tilt() > 0.001 ? V3 : null;
    if (!S.snap) view3 = V;
    P.flat = S0.bind(P);
    this.scene(P, S, s, p, ui, V);
    P.S = S0;
  },

  scene(P, S, s, p, ui, V) {
    const M = S.M, cam = P.cam, ctx = P.ctx, t = s.t;
    // Creste blu e valli arancio tenue (MANIM gold): la tinta più accesa resta alle sorgenti e alla sonda.
    const cPos = M.vec.vel, cNeg = M.vec.friction;
    const T = V ? tank(p, t, M) : null, level = z => { if (V) P.S = (x, y) => P.flat(...V.p(x, y, z)); };   // da qui in poi si disegna alla quota z
    level(0);

    if (V) {
      // Le quote dell'acqua sono ampliate: detto una volta sola, sul bordo della vasca.
      const [a, b] = P.flat(...V.p(T.hx, -T.hy - T.rim, T.low));
      tex(P, a, b + 13, '\\text{altezza delle onde ampliata}', { size: 12.5, color: M.muted, halo: M.bg, align: 'right', alpha: 0.85 * S.grow('note', 0.8) });
    } else if (p.look === 'field') {
      // Campo: celle colorate (blu le creste, giallo le valli), trasparenti dove l'onda si annulla.
      const CELL = Math.max(4, Math.ceil(Math.sqrt(cam.w * cam.h / CELLS)));
      const w = Math.ceil(cam.w / CELL), h = Math.ceil(cam.h / CELL);
      if (!buf || buf.width !== w || buf.height !== h) { buf = document.createElement('canvas'); buf.width = w; buf.height = h; }
      const bctx = buf.getContext('2d'), img = bctx.createImageData(w, h), d = img.data;
      const rgb = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
      const [pr, pg, pb] = rgb(cPos), [nr, ng, nb] = rgb(cNeg);
      const norm = p.on2 ? 1.6 : 1;
      // La camera è lineare: le coordinate mondo delle celle si ottengono per incrementi.
      const [ax, ay] = cam.toWorld(0.5 * CELL, 0.5 * CELL), [bx2, by2] = cam.toWorld(1.5 * CELL, 1.5 * CELL);
      const sx = bx2 - ax, sy = by2 - ay;
      for (let j = 0; j < h; j++) {
        const y = ay + j * sy;
        for (let i = 0; i < w; i++) {
          const z = field(p, ax + i * sx, y, t) / norm, k = (j * w + i) * 4, a = Math.min(1, Math.abs(z));
          if (z >= 0) { d[k] = pr; d[k + 1] = pg; d[k + 2] = pb; } else { d[k] = nr; d[k + 1] = ng; d[k + 2] = nb; }
          d[k + 3] = Math.round(255 * 0.55 * Math.pow(a, 1.15));
        }
      }
      bctx.putImageData(img, 0, 0);
      ctx.save();
      ctx.globalAlpha = S.grow('field', 0.8);
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(buf, 0, 0, w * CELL, h * CELL);
      ctx.restore();
    } else {
      // Fronti d'onda: una circonferenza per ogni cresta emessa, centrata dove si trovava la sorgente in quel momento.
      const { x0, x1, y0, y1 } = cam.bounds(), Rmax = Math.hypot(x1 - x0, y1 - y0);
      for (const i of p.on2 ? [1, 2] : [1]) {
        const f = i === 1 ? p.f1 : p.f2, ph = i === 1 ? 0 : p.phi * Math.PI / 180, col = i === 1 ? cPos : cNeg;
        const n0 = Math.ceil(((t - Rmax / p.v) * TWO_PI * f + ph - Math.PI / 2) / TWO_PI);
        ctx.save(); ctx.strokeStyle = col; ctx.lineWidth = 1.8;
        for (let n = Math.max(0, n0); ; n++) {
          const tau = (Math.PI / 2 - ph + TWO_PI * n) / (TWO_PI * f);
          if (tau < 0) continue;
          if (tau > t) break;
          const [cx, cy] = srcPos(p, i, tau), r = p.v * (t - tau) * cam.scale, [a, b] = P.S(cx, cy);
          ctx.globalAlpha = 0.9 * Math.max(0.15, 1 - r / (Rmax * cam.scale));
          ctx.beginPath(); ctx.arc(a, b, r, 0, TWO_PI); ctx.stroke();
        }
        ctx.restore();
      }
    }

    // Linee nodali (interferenza distruttiva): iperboli con fuochi nelle sorgenti, solo per sorgenti uguali e ferme.
    const same = p.on2 && Math.abs(p.f1 - p.f2) < 1e-9 && !moving(p) && p.d > 0;
    if (p.showLines && same) {
      const lam = p.v / p.f1, c = p.d / 2, g = S.grow('lines', 1);
      const A = (p.ang ?? 0) * Math.PI / 180, ca = Math.cos(A), sa = Math.sin(A);
      const toW = ([x, y]) => [(p.cx ?? 0) + x * ca - y * sa, (p.cy ?? 0) + x * sa + y * ca];
      for (let m = -40; m <= 40; m++) {
        const D = (m + 0.5 - p.phi / 360) * lam;
        if (Math.abs(D) >= p.d - 1e-6) continue;
        const a = Math.abs(D) / 2, b = Math.sqrt(c * c - a * a), sg = Math.sign(D) || 1, pts = [];
        for (let k = -60; k <= 60; k++) { const u = k / 60 * 3.2 * g; pts.push([sg * a * Math.cosh(u), b * Math.sinh(u)]); }
        if (a < 1e-9) { pts.length = 0; for (let k = -80; k <= 80; k++) pts.push([0, k / 2 * g]); }
        let q = pts.map(toW);
        if (V) { q = q.filter(([x, y]) => inTank(T, x, y)); if (q.length < 2) continue; }
        P.line(q, { color: 'text', width: V ? 1.6 : 1.2, dash: [6, 6], alpha: V ? 0.85 : 0.7 });
      }
    }

    // Sorgenti.
    for (const i of p.on2 ? [1, 2] : [1]) {
      const [x, y] = srcPos(p, i, t), col = i === 1 ? cPos : cNeg, [a, b] = V ? P.flat(...V.p(x, y, T.tips[i] ?? 0)) : P.S(x, y);
      if (V && T.tips[i] == null) continue;   // uscita dalla vasca
      if (!V) P.circle(x, y, 7, { fill: col });
      if (!V) P.circle(x, y, 11, { stroke: col, width: 1.4, alpha: 0.6 });
      tex(P, a, V ? b - 14 : b + 24, `S_${i}`, { size: 17, color: V ? M.text : col, halo: M.bg });
      if (uOf(p, i) > 0) { const [ax, ay] = arrowTip(p, i, t); P.arrow(x, y, ax, ay, { color: 'text', key: i === 1 ? 'vs' : 'vs2', width: 2.5, label: `v_{${i}}` }); }
    }
    // Distanza d, solo se le sorgenti sono ferme.
    if (p.on2 && !moving(p) && p.d * cam.scale > 30) {
      const [a, b0] = P.S(...base(p, 1)), [c, b1] = P.S(...base(p, 2));
      const L = Math.hypot(c - a, b1 - b0), nx = (b1 - b0) / L, ny = -(c - a) / L, sg = ny <= 0 ? 1 : -1;
      P.line([base(p, 1), base(p, 2)], { color: 'muted', width: 1, dash: [3, 5], alpha: 0.6 });
      tex(P, (a + c) / 2 + sg * nx * 20, (b0 + b1) / 2 + sg * ny * 20, symVal(P, 'd', uq('m', p.d)), { size: 16, color: M.text, halo: M.bg, alpha: 0.85 });
    }

    // Sonda, con il suo segnale scritto dal vivo accanto (il tempo scorre verso destra, l'adesso è sulla sonda).
    const wet = !V || inTank(T, p.px, p.py), [qa, qb] = V ? P.flat(...V.p(p.px, p.py, T.zp)) : P.S(p.px, p.py);
    if (p.showTrace && wet) {
      const fAvg = p.on2 ? (p.f1 + p.f2) / 2 : p.f1, df = p.on2 ? Math.abs(p.f1 - p.f2) : 0;
      const win = Math.min(20, Math.max(3 / fAvg, df > 0.02 ? 1.5 / df : 0)), norm = p.on2 ? 1.6 : 1;
      let b = qb, Wpx = 260, gap = 18, left = false;
      if (V) {   // il segnale sta sopra la vasca, non sull'acqua
        const slim = cam.w <= 680, end = slim ? 0.62 * cam.w : cam.w - 366; Wpx = slim ? 190 : 240; left = slim ? false : qa > end - Wpx - 18; if (slim || left) gap += Math.max(0, qa - end); b = Math.min(...[-1, 1].map(k => P.flat(...V.p(k * T.hx, T.hy + T.rim, T.lip))[1])) - 40;
        ctx.save(); ctx.strokeStyle = M.muted; ctx.setLineDash([2, 4]); ctx.beginPath(); ctx.moveTo(qa, qb - 10); ctx.lineTo(qa, b); ctx.stroke(); ctx.restore();
      }
      scopeTrace(P, qa, b, tt => field(p, p.px, p.py, tt) / norm, t, { win, Wpx, gap, left, valPx: z => z * 34, color: M.vec.weight, grow: S.grow('scope', 0.8) });
    }
    if (!V) P.circle(p.px, p.py, 5, { fill: 'weight' });
    if (!V || !wet) P.handle(p.px, p.py, ui.active === 'probe');
    for (const i of p.on2 ? [1, 2] : [1]) {
      if (V && T.tips[i] == null) continue;
      if (!V) P.handle(...srcPos(p, i, t), ui.active === `src${i}`);
      P.handle(...arrowTip(p, i, t), ui.active === `vel${i}`);
    }
  },

  // Condizione mostrata sulla scena: interferenza nella sonda, battimenti oppure Doppler.
  regime(s, p) {
    if (moving(p)) {
      const i = uOf(p, 1) >= uOf(p, 2) ? 1 : 2, raw = i === 1 ? p.vs : p.vs2 ?? 0, V = `v_${i}=${uq('m/s', raw)}`, v = `v=${uq('m/s', p.v)}`;
      return raw >= p.v
        ? { key: 'shock', color: 'applied', title: '\\text{La sorgente raggiunge le sue onde: onda d’urto}', why: `${V}\\ge ${v}` }
        : { key: 'dop', color: 'vel', title: '\\text{Doppler: fronti fitti davanti, radi dietro}', why: `${V}<${v}` };
    }
    if (!p.on2) return null;
    const df = Math.abs(p.f1 - p.f2);
    if (df > 1e-9) return { key: 'beat', color: 'acc', title: '\\text{Frequenze diverse: battimenti}', why: `f_b=|f_1-f_2|=${uq('Hz', df)}` };
    const [x1, y1] = base(p, 1), [x2, y2] = base(p, 2), lam = p.v / p.f1;
    const q = (Math.hypot(p.px - x1, p.py - y1) - Math.hypot(p.px - x2, p.py - y2)) / lam + p.phi / 360, fr = ((q % 1) + 1) % 1;
    const why = `\\frac{\\Delta\\varphi}{2\\pi}=${tn(q, 2)}`;
    if (fr < 0.12 || fr > 0.88) return { key: 'con', color: 'normal', title: '\\text{Nella sonda: interferenza costruttiva}', why };
    if (Math.abs(fr - 0.5) < 0.12) return { key: 'des', color: 'weight', title: '\\text{Nella sonda: interferenza distruttiva}', why };
    return { key: 'mid', title: '\\text{Nella sonda: caso intermedio}', why };
  },

  formulas(s, p) {
    const lam1 = p.v / p.f1, lam2 = p.v / p.f2, mov = moving(p);
    const [x1, y1] = base(p, 1), [x2, y2] = base(p, 2);
    const r1 = Math.hypot(p.px - x1, p.py - y1), r2 = Math.hypot(p.px - x2, p.py - y2);
    const same = p.on2 && Math.abs(p.f1 - p.f2) < 1e-9 && !mov;
    // Doppler: per ogni sorgente in moto, frequenze davanti e dietro e quella che arriva nella sonda.
    const dop = [];
    for (const i of p.on2 ? [1, 2] : [1]) {
      const u = uOf(p, i), f = i === 1 ? p.f1 : p.f2, raw = i === 1 ? p.vs : p.vs2 ?? 0;
      if (u <= 0) continue;
      const tau = emitted(p, i, p.px, p.py, s.t), [ex, ey] = srcPos(p, i, tau), [ux, uy] = uVec(p, i);
      const rr = Math.hypot(p.px - ex, p.py - ey) || 1, un = (ux * (p.px - ex) + uy * (p.py - ey)) / rr;
      dop.push({ h: `Effetto Doppler (sorgente ${i} in moto)` },
        { key: true, tex: `f_{\\text{davanti}}=f_${i}\\,\\dfrac{v}{v-v_${i}}=${uq('Hz', f * p.v / (p.v - u))}\\qquad f_{\\text{dietro}}=f_${i}\\,\\dfrac{v}{v+v_${i}}=${uq('Hz', f * p.v / (p.v + u))}` },
        tau >= 0 && { tex: `\\text{nella sonda: } f'=f_${i}\\,\\dfrac{v}{v-v_${i}\\cos\\alpha}=${uq('Hz', f * p.v / (p.v - un))}` },
        raw >= 0.95 * p.v && { tex: `v_${i}\\ge v:\\ \\text{onda d'urto (limitata a } 0{,}95\\,v)`, cls: 'warn' });
    }
    const q = (r1 - r2) / lam1 + p.phi / 360;   // differenza di fase in giri
    const frac = ((q % 1) + 1) % 1, kind = frac < 0.12 || frac > 0.88 ? 'costruttiva' : Math.abs(frac - 0.5) < 0.12 ? 'distruttiva' : 'intermedia';
    const S1 = t => C('vel', t), S2 = t => C('acc', t);
    return [
      { h: 'Lunghezza d\'onda' },
      { key: true, tex: `\\lambda=\\dfrac{v}{f}=${uq('m', lam1)}` + (p.on2 && p.f2 !== p.f1 ? `\\qquad \\lambda_2=${uq('m', lam2)}` : '') },
      same && { h: 'Interferenza nella sonda' },
      same && { tex: `${S1('r_1')}=${uq('m', r1)}\\qquad ${S2('r_2')}=${uq('m', r2)}` },
      same && { key: true, tex: `\\dfrac{|${S1('r_1')}-${S2('r_2')}|}{\\lambda}=${tn(Math.abs(r1 - r2) / lam1, 2)}\\ \\Rightarrow\\ \\text{${kind}}` },
      same && { tex: p.phi === 0 ? `\\text{costruttiva: } |r_1-r_2|=n\\lambda\\qquad \\text{distruttiva: } |r_1-r_2|=\\left(n+\\tfrac12\\right)\\lambda` : `\\text{con lo sfasamento } \\varphi=${p.phi}°\\ \\text{le condizioni si spostano}` },
      p.on2 && p.f1 !== p.f2 && { h: 'Battimenti' },
      p.on2 && p.f1 !== p.f2 && { key: true, tex: `f_b=|f_1-f_2|=${uq('Hz', Math.abs(p.f1 - p.f2))}\\qquad T_b=${uq('s', 1 / Math.abs(p.f1 - p.f2))}` },
      ...dop,
      { h: 'Istante attuale' },
      { tex: `t=${uq('s', s.t)}` },
    ].filter(Boolean);
  },

  theory: `
<h2>Due sorgenti</h2>
<p>Una sorgente puntiforme che oscilla sulla superficie dell'acqua genera onde <b>circolari</b>: le creste sono circonferenze che si allargano con velocità $v$, distanti tra loro una lunghezza d'onda $\\lambda = v/f$. Allontanandosi l'onda si indebolisce, perché la stessa energia si distribuisce su una circonferenza sempre più lunga.</p>

<h3>Interferenza</h3>
<p>Con due sorgenti uguali e in fase, in ogni punto arrivano due onde che hanno percorso distanze $r_1$ e $r_2$. Si sommano (sovrapposizione):</p>
<ul>
  <li>se $|r_1 - r_2| = n\\lambda$ arrivano in fase: <b>interferenza costruttiva</b>, l'acqua oscilla al massimo;</li>
  <li>se $|r_1 - r_2| = \\left(n + \\tfrac12\\right)\\lambda$ arrivano in opposizione: <b>interferenza distruttiva</b>, l'acqua resta ferma.</li>
</ul>
<p>I punti di interferenza distruttiva stanno su <b>iperboli</b> con i fuochi nelle sorgenti, le <b>linee nodali</b>. Più le sorgenti sono distanti (rispetto a $\\lambda$), più linee nodali ci sono. Accendi «Linee nodali» e sposta la sonda su una di esse. Puoi trascinare $S_1$ e $S_2$ dove vuoi sul piano: le iperboli ruotano con loro.</p>
<div class="box">È lo stesso fenomeno dell'esperimento di Young con la luce: lì le due sorgenti sono due fenditure e le linee nodali diventano frange scure su uno schermo.</div>

<h3>Battimenti</h3>
<p>Se le due sorgenti hanno frequenze vicine ma diverse, $f_1$ e $f_2$, in un punto le onde passano lentamente da in fase a in opposizione e viceversa. L'intensità pulsa con la <b>frequenza di battimento</b></p>
$$f_b = |f_1 - f_2|$$
<p>È ciò che sentono i musicisti quando accordano due strumenti: il «vibrato» rallenta fino a sparire quando le frequenze coincidono.</p>

<h3>Effetto Doppler</h3>
<p>Se la sorgente si muove con velocità $v_s$, ogni cresta parte da un punto diverso: davanti alla sorgente le creste si addensano (lunghezza d'onda più corta, frequenza più alta), dietro si diradano. Per un ascoltatore fermo</p>
$$f' = f\\,\\frac{v}{v \\mp v_s}$$
<p>con il segno meno quando la sorgente si avvicina. È il suono della sirena che cambia mentre l'ambulanza passa. Se la sorgente raggiunge la velocità dell'onda le creste si accumulano in un'<b>onda d'urto</b> (il «bang» supersonico).</p>

<h3>Prova con la simulazione</h3>
<ol>
  <li>Con «Interferenza» trascina la sonda lungo una linea nodale: cosa mostra il segnale?</li>
  <li>Avvicina le sorgenti: le linee nodali aumentano o diminuiscono?</li>
  <li>Con «Sorgenti in opposizione», cosa succede sull'asse tra le due sorgenti?</li>
  <li>Con «Battimenti» misura il periodo delle pulsazioni nel segnale della sonda e confrontalo con $1/|f_1 - f_2|$.</li>
  <li>Con «Effetto Doppler» passa alla vista «Fronti d'onda»: dove sono più fitte le creste?</li>
  <li>Trascina la punta della freccia $v$ di una sorgente: cambi direzione e modulo del moto. Metti la sonda davanti e poi dietro: come cambia la frequenza che riceve?</li>
  <li>Con «Onda stazionaria» sposta la sonda lungo l'asse: trovi punti fermi (nodi) distanti $\\lambda/2$?</li>
</ol>

<h3>Esercizi</h3>
<details><summary>1. Due sorgenti in fase emettono onde con $\\lambda = 2$ cm. Un punto dista 10 cm dalla prima e 13 cm dalla seconda. L'interferenza è costruttiva o distruttiva?</summary>
<p>$|r_1 - r_2| = 3$ cm $= 1{,}5\\,\\lambda$: distruttiva.</p></details>
<details><summary>2. Due diapason a 440 Hz e 444 Hz suonano insieme. Quanti battimenti al secondo si sentono?</summary>
<p>$f_b = 4$ Hz.</p></details>
<details><summary>3. Un'ambulanza a 30 m/s emette una sirena a 700 Hz. Che frequenza senti mentre si avvicina? E mentre si allontana? ($v_{\\text{suono}} = 340$ m/s)</summary>
<p>$f' = 700 \\cdot 340/310 \\approx 768$ Hz in avvicinamento; $700 \\cdot 340/370 \\approx 643$ Hz in allontanamento.</p></details>
`,
};
