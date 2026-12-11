import { tn, clamp } from '../core/math.js';
import { tex, rampColor, arrowS } from '../core/manim.js';
import { uq } from '../core/units.js';
import { Stage, C, arrowPx, arrowMag, symVal } from '../core/annot.js';
import { planet } from '../core/grav.js';
import { camera3d, background3d, orbit3d } from '../core/view3d.js';
import * as m3 from '../core/manim3d.js';

// Campo gravitazionale di una, due o tre masse (unità semplici, G = 1), con una massa di prova che si può lasciar
// andare: il campo si vede con i vettori, le superfici equipotenziali e la traiettoria della massa di prova.
const stage = new Stage();
const G = 1, EPS = 0.05;                       // costante e "ammorbidimento" vicino alle masse
const deg = Math.PI / 180;
const VA = { min: 34, max: 110 };
let SC = 50;
let equipCache = { key: '', segs: null };
let CAM = null;                                  // camera della vista 3D (per maniglie e trascinamenti)

// Telo elastico (Vista 3D): l'altezza del telo segue il potenziale, z ∝ φ, solo per l'occhio. Vicino alle masse la
// buca è arrotondata (AV) e molto in basso si satura (DSAT), così anche 200 kg restano nella scena.
const TX = 10, TY = 7.5, TH = 0.125;            // semilati del telo e passo dei campioni (m)
const AV = 0.7, KZ = 0.3, DSAT = 5;
let teloCache = { key: '', major: null, minor: null, equip: null };
const masses = p => [1, 2, 3].map(i => ({ i, m: p['m' + i], x: p['x' + i], y: p['y' + i] })).filter(q => q.m > 0);
const rad = m => 0.12 + 0.1 * Math.cbrt(m);
function gAt(p, x, y) {
  let gx = 0, gy = 0, phi = 0;
  for (const q of masses(p)) {
    const dx = q.x - x, dy = q.y - y, r2 = dx * dx + dy * dy + EPS * EPS, r = Math.sqrt(r2);
    gx += G * q.m * dx / (r2 * r); gy += G * q.m * dy / (r2 * r); phi -= G * q.m / r;
  }
  return { gx, gy, g: Math.hypot(gx, gy), phi };
}

function zOf(ms, x, y) {
  let u = 0;
  for (const q of ms) { const dx = q.x - x, dy = q.y - y; u += G * q.m / Math.sqrt(dx * dx + dy * dy + AV * AV); }
  return -DSAT * (1 - Math.exp(-KZ * u / DSAT));
}
// Sfumatura del telo verso i bordi: si perde all'orizzonte come i piani di Manim.
const edgeFade = (x, y) => { const t = Math.hypot(x / TX, y / TY); return t >= 1 ? 0 : t <= 0.5 ? 1 : (1 - (t - 0.5) / 0.5) ** 2 * (1 + 2 * (t - 0.5) / 0.5); };

// Reticolo del telo (linee ogni metro e ogni mezzo metro) e curve di livello del potenziale, posate sul telo.
// Tutto nasce da una sola griglia di altezze e potenziali (passo TH), ricalcolata solo quando cambiano le masse:
// trascinando una massa in 3D il telo si rifà a ogni fotogramma, quindi niente lavoro doppio.
const NX = Math.round(2 * TX / TH) + 1, NY = Math.round(2 * TY / TH) + 1;
function teloLines(p, ms) {
  const key = ms.map(q => `${q.m},${q.x},${q.y}`).join('|');
  if (teloCache.key === key) return teloCache;
  const n = NX * NY, Z = teloCache.Z ?? new Float32Array(n), PH = teloCache.PH ?? new Float64Array(n), A = teloCache.A ?? new Float32Array(n);
  for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
    const x = -TX + i * TH, y = -TY + j * TH, k = j * NX + i;
    let u = 0, ph = 0;
    for (const q of ms) {
      const dx = q.x - x, dy = q.y - y, r2 = dx * dx + dy * dy;
      u += G * q.m / Math.sqrt(r2 + AV * AV); ph -= G * q.m / Math.sqrt(r2 + EPS * EPS);
    }
    Z[k] = -DSAT * (1 - Math.exp(-KZ * u / DSAT)); PH[k] = ph; A[k] = edgeFade(x, y);
  }
  const major = [], majA = [], minor = [], minA = [];
  const seg = (k0, k1, maj) => {
    if (A[k0] < 0.02 && A[k1] < 0.02) return;
    const x0 = -TX + (k0 % NX) * TH, y0 = -TY + Math.floor(k0 / NX) * TH, x1 = -TX + (k1 % NX) * TH, y1 = -TY + Math.floor(k1 / NX) * TH;
    (maj ? major : minor).push(x0, y0, Z[k0], x1, y1, Z[k1]);
    (maj ? majA : minA).push(A[k0], A[k1]);
  };
  const per = Math.round(0.5 / TH);   // campioni per mezzo metro
  for (let j = 0; j < NY; j += per) { const maj = (j / per) % 2 === 0; for (let i = 0; i < NX - 1; i++) seg(j * NX + i, j * NX + i + 1, maj); }
  for (let i = 0; i < NX; i += per) { const maj = (i / per) % 2 === 0; for (let j = 0; j < NY - 1; j++) seg(j * NX + i, (j + 1) * NX + i, maj); }
  // Equipotenziali: marching squares sulla stessa griglia, agli stessi livelli della vista piana.
  const mTot = ms.reduce((a, q) => a + q.m, 0) || 1, eq = [], eqA = [];
  const levels = []; for (let k = 0; k < 14; k += 2) levels.push(-G * mTot / (0.6 * 1.35 ** k));   // un livello su due: sul telo bastano
  const pts = [];
  const edge = (k1, k2, L) => {
    const v1 = PH[k1], v2 = PH[k2];
    if ((v1 - L) * (v2 - L) >= 0) return;
    const t = (L - v1) / (v2 - v1), x1 = -TX + (k1 % NX) * TH, y1 = -TY + Math.floor(k1 / NX) * TH;
    const x2 = -TX + (k2 % NX) * TH, y2 = -TY + Math.floor(k2 / NX) * TH;
    pts.push(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t, Z[k1] + (Z[k2] - Z[k1]) * t, A[k1] + (A[k2] - A[k1]) * t);
  };
  for (let j = 0; j < NY - 1; j++) for (let i = 0; i < NX - 1; i++) {
    const a = j * NX + i, b = a + 1, c = a + NX + 1, d = a + NX;
    if (A[a] < 0.02 && A[c] < 0.02) continue;
    const lo = Math.min(PH[a], PH[b], PH[c], PH[d]), hi = Math.max(PH[a], PH[b], PH[c], PH[d]);
    for (const L of levels) {
      if (L <= lo || L >= hi) continue;
      pts.length = 0;
      edge(a, b, L); edge(b, c, L); edge(c, d, L); edge(d, a, L);
      for (let m = 0; m + 7 < pts.length; m += 8) {
        eq.push(pts[m], pts[m + 1], pts[m + 2], pts[m + 4], pts[m + 5], pts[m + 6]); eqA.push(pts[m + 3], pts[m + 7]);
      }
    }
  }
  const F = a => new Float32Array(a);
  return (teloCache = { key, Z, PH, A, major: F(major), majA: F(majA), minor: F(minor), minA: F(minA), equip: F(eq), eqA: F(eqA) });
}

// Vista 3D: il telo elastico. Il telo si incurva mentre la camera si inclina (k da 0 a 1); masse nelle buche, la
// massa di prova e la sua scia posate sul telo. Il moto resta quello calcolato nel piano.
function drawTelo(P, S, V, s, p, ui, ms, gRef) {
  const M = S.M, k = V.k ?? 1, dark = M.dark, z = (x, y) => zOf(ms, x, y) * k;
  const T = teloLines(p, ms), tf = k < 0.999 ? (x, y, zz) => [x, y, zz * k] : null;
  const grow = S.grow('telo', 0.9);
  m3.surface('gfield|' + T.key, { x0: -TX, x1: TX, y0: -TY, y1: TY, nx: NX, ny: NY, zs: T.Z, alphas: T.A, zScale: k, color: dark ? '#111C24' : '#E9E6DC', alpha: 0.94 * grow, shading: [0.12, 0.05, 0.35] });
  const gc = dark ? '#58C4DD' : '#236B8E';
  m3.segments(T.major, { color: gc, widthPx: 1.4, alpha: (dark ? 0.85 : 0.75) * grow, alphas: T.majA, transform: tf });
  m3.segments(T.minor, { color: gc, widthPx: 0.9, alpha: (dark ? 0.18 : 0.16) * grow, alphas: T.minA, transform: tf });
  if (p.showEquip) m3.segments(T.equip, { color: M.vec.acc, widthPx: 1.3, alpha: 0.5 * S.grow('equip3', 0.8), alphas: T.eqA, transform: tf });

  // Le masse, adagiate in fondo alle loro buche.
  for (const q of ms) {
    const r = rad(q.m), zc = z(q.x, q.y) + r * 0.85;
    m3.sphere([q.x, q.y, zc], r, { color: M.body[q.i === 1 ? 'blue' : q.i === 2 ? 'red' : 'green'], mesh: true, alpha: S.born('m' + q.i) });
    const [a, b] = V.S(P, q.x, q.y, zc);
    tex(P, a + r * P.cam.scale + 46, b, symVal(P, `m_${q.i}`, uq('kg', q.m, 1)), { size: 14, color: M.text, halo: M.bg, alpha: 0.85 * k });
  }

  // Scia e massa di prova sul telo, con il campo nel punto in cui si trova (tangente al telo).
  const lift = 0.02;
  m3.tube(s.path.concat([[s.x, s.y]]).map(([x, y]) => [x, y, z(x, y) + lift]), { color: 'vel', widthPx: 2.6, alpha: 0.9, fadeTail: false });
  const rp = 0.13, zp = z(s.x, s.y) + rp;
  m3.sphere([s.x, s.y, zp], rp, { color: dark ? '#ece9e0' : '#3a3834', mesh: false });
  const g = gAt(p, s.x, s.y);
  if (ui.sel !== 'probe' && g.g > 1e-9) {
    const L = arrowPx(g.g, gRef * 4, { min: 34, max: 110 }) / P.cam.scale, ex = s.x + g.gx / g.g * L, ey = s.y + g.gy / g.g * L;
    V.arrow(P, [s.x, s.y, zp], [ex, ey, z(ex, ey) + rp], { color: 'weight', key: 'g', width: 3, label: 'g' });
  }
  if (s.t === 0 && p.v0 > 0) {
    const L = arrowPx(p.v0, 20, VA) / P.cam.scale, ex = p.px + L * Math.cos(p.phi * deg), ey = p.py + L * Math.sin(p.phi * deg);
    V.arrow(P, [p.px, p.py, z(p.px, p.py) + rp], [ex, ey, z(ex, ey) + rp], { color: 'vel', key: 'v0', width: 3, label: 'v_0' });
  }
  if (s.t === 0) for (const h of gfield.handles(s, p)) P.handle(h.x, h.y, ui.active === h.id);
}

const gfield = {
  id: 'gfield',
  title: 'Campo gravitazionale',
  subtitle: 'Vettori, equipotenziali, una massa di prova',
  axes: true,

  params: [
    { key: 'm1', label: 'Massa 1  m₁', unit: 'kg', min: 0, max: 200, step: 0.1, value: 10 },
    { key: 'm2', label: 'Massa 2  m₂', unit: 'kg', min: 0, max: 200, step: 0.1, value: 0 },
    { key: 'm3', label: 'Massa 3  m₃', unit: 'kg', min: 0, max: 200, step: 0.1, value: 0 },
    { key: 'v0', label: 'Velocità della massa di prova v₀', unit: 'm/s', min: 0, max: 20, step: 0.05, value: 1.3 },
    { key: 'phi', label: 'Direzione di v₀', unit: '°', min: -180, max: 180, step: 1, value: 90 },
    { key: 'tMax', label: 'Durata della simulazione', unit: 's', min: 5, max: 120, step: 5, value: 30 },
    { key: 'x1', label: 'x₁', unit: 'm', min: -8, max: 8, step: 0.05, value: 0, hidden: true },
    { key: 'y1', label: 'y₁', unit: 'm', min: -6, max: 6, step: 0.05, value: 0, hidden: true },
    { key: 'x2', label: 'x₂', unit: 'm', min: -8, max: 8, step: 0.05, value: 2.5, hidden: true },
    { key: 'y2', label: 'y₂', unit: 'm', min: -6, max: 6, step: 0.05, value: 0, hidden: true },
    { key: 'x3', label: 'x₃', unit: 'm', min: -8, max: 8, step: 0.05, value: 0, hidden: true },
    { key: 'y3', label: 'y₃', unit: 'm', min: -6, max: 6, step: 0.05, value: 2.5, hidden: true },
    { key: 'px', label: 'x della prova', unit: 'm', min: -8, max: 8, step: 0.05, value: 3, hidden: true },
    { key: 'py', label: 'y della prova', unit: 'm', min: -6, max: 6, step: 0.05, value: 0, hidden: true },
    { key: 'showVec', type: 'toggle', label: 'Vettori del campo', value: true, live: true },
    { key: 'showEquip', type: 'toggle', label: 'Superfici equipotenziali', value: true, live: true },
    { key: 'show3d', type: 'toggle', label: 'Vista 3D: il telo elastico', value: false, live: true },
  ],

  presets: [
    { label: 'Orbita ellittica', values: { m1: 10, m2: 0, m3: 0, x1: 0, y1: 0, px: 3, py: 0, v0: 1.3, phi: 90 } },
    { label: 'Orbita circolare', values: { m1: 10, m2: 0, m3: 0, x1: 0, y1: 0, px: 3, py: 0, v0: 1.83, phi: 90 } },
    // v_f = √(2GM/r) = √(20/3) ≈ 2,58 m/s: la massa di prova se ne va e rallenta senza fermarsi.
    { label: 'Velocità di fuga', values: { m1: 10, m2: 0, m3: 0, x1: 0, y1: 0, px: 3, py: 0, v0: 2.58, phi: 90, tMax: 60 } },
    { label: 'Caduta da ferma', values: { m1: 10, m2: 0, m3: 0, x1: 0, y1: 0, px: 3, py: 2, v0: 0 } },
    { label: 'Due masse uguali', values: { m1: 10, m2: 10, m3: 0, x1: -2, y1: 0, x2: 2, y2: 0, px: 0, py: 3, v0: 0 } },
    { label: 'Terra e Luna', values: { m1: 16, m2: 2, m3: 0, x1: -1.5, y1: 0, x2: 2.5, y2: 0, px: 1.2, py: 0.4, v0: 0 } },
    { label: 'Tre masse', values: { m1: 10, m2: 6, m3: 8, x1: -2.5, y1: -1, x2: 2.5, y2: -1, x3: 0, y3: 2.5, px: 0, py: 0.2, v0: 0.6, phi: 0 } },
  ],

  view() { return { xmin: -6, xmax: 6, ymin: -4.2, ymax: 4.2 }; },

  init(p) {
    const v = p.v0, a = p.phi * deg;
    return { t: 0, x: p.px, y: p.py, vx: v * Math.cos(a), vy: v * Math.sin(a), path: [[p.px, p.py]], hit: false, tEnd: p.tMax };
  },

  step(s, dt, p) {
    let left = dt;
    while (left > 1e-9 && !s.hit) {
      const near = Math.min(...masses(p).map(q => Math.hypot(q.x - s.x, q.y - s.y)), 10);
      const h = Math.min(left, Math.max(2e-4, 0.01 * near * near));
      const f = ([x, y, vx, vy]) => { const g = gAt(p, x, y); return [vx, vy, g.gx, g.gy]; };
      const y0 = [s.x, s.y, s.vx, s.vy], k1 = f(y0);
      const k2 = f(y0.map((q, i) => q + h / 2 * k1[i])), k3 = f(y0.map((q, i) => q + h / 2 * k2[i])), k4 = f(y0.map((q, i) => q + h * k3[i]));
      [s.x, s.y, s.vx, s.vy] = y0.map((q, i) => q + h / 6 * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]));
      s.t += h; left -= h;
      const last = s.path[s.path.length - 1];
      if (Math.hypot(s.x - last[0], s.y - last[1]) > 0.03) s.path.push([s.x, s.y]);
      if (masses(p).some(q => Math.hypot(q.x - s.x, q.y - s.y) < rad(q.m))) s.hit = true;
      if (Math.abs(s.x) > 30 || Math.abs(s.y) > 30) s.hit = true;
    }
  },

  done: s => s.hit || s.t >= s.tEnd,

  sample(s, p) { const g = gAt(p, s.x, s.y), v = Math.hypot(s.vx, s.vy); return { t: s.t, g: g.g, v, E: 0.5 * v * v + g.phi }; },

  graphs: [
    { title: 'Campo nella posizione della prova', series: [{ key: 'g', label: 'g (N/kg)', color: 'weight' }] },
    { title: 'Velocità', series: [{ key: 'v', label: 'v (m/s)', color: 'vel' }] },
    { title: 'Energia per unità di massa', series: [{ key: 'E', label: 'E (J/kg)', color: 'friction' }] },
  ],

  handles(s, p) {
    const h = masses(p).map(q => ({ id: 'm' + q.i, x: q.x, y: q.y, r: 24 }));
    h.push({ id: 'probe', x: p.px, y: p.py });
    const L = Math.max(arrowPx(p.v0, 20, VA), VA.min) / SC;
    h.push({ id: 'v0', x: p.px + L * Math.cos(p.phi * deg), y: p.py + L * Math.sin(p.phi * deg) });
    if (!p.show3d || !CAM) return h;
    // Vista 3D: le maniglie stanno sul telo, proiettate dalla camera.
    const ms = masses(p), k = CAM.k ?? 1;
    return h.map(o => { const [x, y] = CAM.p(o.x, o.y, zOf(ms, o.x, o.y) * k); return { ...o, x, y, wx: o.x, wy: o.y }; });
  },

  drag(id, sx, sy, p) {
    let wx = sx, wy = sy;
    if (p.show3d && CAM) {
      // Dal punto sullo schermo al telo, sul piano all'altezza dell'oggetto. Una massa resta in fondo alla sua buca,
      // che si sposta con lei; la massa di prova si corregge una volta sull'altezza del punto nuovo.
      const ms = masses(p), k = CAM.k ?? 1, i = id[1], probe = id === 'probe' || id === 'v0';
      const [ox, oy] = probe ? [p.px, p.py] : [p['x' + i], p['y' + i]];
      [wx, wy] = CAM.unproject(sx, sy, zOf(ms, ox, oy) * k);
      if (id === 'probe') [wx, wy] = CAM.unproject(sx, sy, zOf(ms, wx, wy) * k);
    }
    const x = clamp(Math.round(wx * 20) / 20, -8, 8), y = clamp(Math.round(wy * 20) / 20, -6, 6);
    if (id === 'probe') { p.px = x; p.py = y; return; }
    if (id === 'v0') {
      const dx = wx - p.px, dy = wy - p.py;
      p.v0 = clamp(Math.round(arrowMag(Math.hypot(dx, dy) * SC, 20, VA) * 20) / 20, 0, 20);
      if (Math.hypot(dx, dy) * SC > 8) p.phi = Math.round(Math.atan2(dy, dx) / deg);
      return;
    }
    const i = id[1]; p['x' + i] = x; p['y' + i] = y;
  },

  // La massa di prova (1 kg): una forza per ogni massa che la attira; la loro somma è m·g.
  bodies(s, p) {
    if (p.show3d) return [];
    const forces = masses(p).map(q => {
      const dx = q.x - s.x, dy = q.y - s.y, r2 = dx * dx + dy * dy + EPS * EPS, r = Math.sqrt(r2), F = G * q.m / r2;
      return { name: `F_${q.i}`, fx: F * dx / r, fy: F * dy / r, color: q.i === 1 ? 'vel' : q.i === 2 ? 'weight' : 'normal' };
    });
    const g = gAt(p, s.x, s.y);
    return [{ key: 'probe', title: 'la massa di prova (1 kg)', x: s.x, y: s.y, rPx: 10, m: 1, color: 'text', noResize: true,
      forces, a: [g.gx, g.gy], v: [s.vx, s.vy] }];
  },

  mount() { stage.reset(); equipCache = { key: '', segs: null }; teloCache = { key: '' }; },
  drawBackground: background3d('gfield'),
  orbit(dx, dy, p) { return orbit3d('gfield', p.show3d, dx, dy); },

  draw(P, s, p, ui) {
    const S = stage.begin(P, ui), M = S.M, cam = P.cam, ctx = P.ctx;
    if (!ui.snapshot) SC = cam.scale;
    const ms = masses(p), mTot = ms.reduce((a, q) => a + q.m, 0) || 1;
    const gRef = G * mTot / 9;   // campo a 3 m da tutta la massa: riferimento per colori e frecce
    const V = camera3d(S, 'gfield', p.show3d, -66 * deg, -22 * deg, { up: 'z' });
    if (!ui.snapshot) CAM = V;
    if (m3.is3dActive()) return drawTelo(P, S, V, s, p, ui, ms, gRef);

    // Equipotenziali: marching squares su una griglia di celle di 14 px, livelli in progressione geometrica.
    if (p.showEquip && ms.length) {
      const key = ms.map(q => `${q.m.toFixed(4)},${q.x.toFixed(4)},${q.y.toFixed(4)}`).join('|') + `|${Math.round(cam.cx * 100)},${Math.round(cam.cy * 100)},${Math.round(cam.scale * 100)},${cam.w},${cam.h}`;
      if (equipCache.key !== key) {
        const cell = 14, nx = Math.ceil(cam.w / cell) + 1, ny = Math.ceil(cam.h / cell) + 1, V = new Float64Array(nx * ny);
        for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const [x, y] = cam.toWorld(i * cell, j * cell); V[j * nx + i] = gAt(p, x, y).phi; }
        const levels = []; for (let k = 0; k < 14; k++) levels.push(-G * mTot / (0.6 * 1.35 ** k));
        const segs = [];
        for (const L of levels) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
          const a = V[j * nx + i], b = V[j * nx + i + 1], c = V[(j + 1) * nx + i + 1], d = V[(j + 1) * nx + i];
          const pts = [];
          const edge = (v1, v2, x1, y1, x2, y2) => { if ((v1 - L) * (v2 - L) < 0) { const t = (L - v1) / (v2 - v1); pts.push([x1 + (x2 - x1) * t, y1 + (y2 - y1) * t]); } };
          const X = i * cell, Y = j * cell;
          edge(a, b, X, Y, X + cell, Y); edge(b, c, X + cell, Y, X + cell, Y + cell);
          edge(c, d, X + cell, Y + cell, X, Y + cell); edge(d, a, X, Y + cell, X, Y);
          if (pts.length >= 2) segs.push(pts[0][0], pts[0][1], pts[1][0], pts[1][1]);
          if (pts.length === 4) segs.push(pts[2][0], pts[2][1], pts[3][0], pts[3][1]);
        }
        equipCache = { key, segs };
      }
      ctx.save(); ctx.strokeStyle = M.vec.acc; ctx.lineWidth = 1.1; ctx.globalAlpha = 0.5 * S.grow('equip', 0.8);
      ctx.beginPath();
      const segs = equipCache.segs;
      for (let k = 0; k < segs.length; k += 4) { ctx.moveTo(segs[k], segs[k + 1]); ctx.lineTo(segs[k + 2], segs[k + 3]); }
      ctx.stroke(); ctx.restore();
    }

    // Vettori del campo su una griglia di 56 px: verso le masse, colore e lunghezza secondo l'intensità.
    if (p.showVec && ms.length) {
      const step = 64, g0 = S.grow('vec', 0.8);
      for (let b = step / 2; b < cam.h; b += step) for (let a = step / 2; a < cam.w; a += step) {
        const [x, y] = cam.toWorld(a, b);
        if (ms.some(q => Math.hypot(q.x - x, q.y - y) < rad(q.m) + 0.25)) continue;
        const g = gAt(p, x, y), L = Math.min(32, 14 + 18 * Math.sqrt(Math.min(1, g.g / (gRef * 4)))) * g0;
        if (g.g < 1e-9 || L < 2) continue;
        const col = rampColor(M, g.g, gRef / 20, gRef * 6);
        arrowS(ctx, a - g.gx / g.g * L / 2, b + g.gy / g.g * L / 2, a + g.gx / g.g * L / 2, b - g.gy / g.g * L / 2, col, { width: 2.4, tip: 9, alpha: 0.9 });
      }
    }

    // Le masse.
    for (const q of ms) {
      planet(P, q.x, q.y, rad(q.m) * cam.scale, q.i === 1 ? 'blue' : q.i === 2 ? 'red' : 'green', { alpha: S.born('m' + q.i) });
      const [a, b] = P.S(q.x, q.y);
      tex(P, a, b + rad(q.m) * cam.scale + 14, symVal(P, `m_${q.i}`, uq('kg', q.m, 1)), { size: 14, color: M.text, halo: M.bg, alpha: 0.85 });
    }

    // Traiettoria e massa di prova, con il campo nel punto in cui si trova.
    P.line(s.path.concat([[s.x, s.y]]), { color: 'vel', width: 2.2, alpha: 0.85 });
    const g = gAt(p, s.x, s.y), [a, b] = P.S(s.x, s.y);
    if (ui.sel !== 'probe' && g.g > 1e-9) {
      const L = arrowPx(g.g, gRef * 4, { min: 34, max: 110 }) / cam.scale;
      P.arrow(s.x, s.y, s.x + g.gx / g.g * L, s.y + g.gy / g.g * L, { color: 'weight', key: 'g', width: 3, label: 'g' });
    }
    ctx.save(); ctx.fillStyle = M.text; ctx.beginPath(); ctx.arc(a, b, 5.5, 0, 7); ctx.fill(); ctx.restore();
    if (s.t === 0 && p.v0 > 0) {
      const L = arrowPx(p.v0, 20, VA) / cam.scale;
      P.arrow(p.px, p.py, p.px + L * Math.cos(p.phi * deg), p.py + L * Math.sin(p.phi * deg), { color: 'vel', key: 'v0', width: 3, label: 'v_0' });
    }
    if (s.t === 0) for (const h of this.handles(s, p)) P.handle(h.x, h.y, ui.active === h.id);
  },

  formulas(s, p) {
    const g = gAt(p, s.x, s.y), ms = masses(p);
    return [
      { h: 'Campo di una massa puntiforme' },
      { key: true, tex: `${C('weight', 'g')}=\\dfrac{G M}{r^2}\\qquad ${C('acc', '\\varphi')}=-\\dfrac{G M}{r}\\qquad (G=1)` },
      { h: 'Sovrapposizione' },
      { tex: `\\vec g=${ms.map(q => `\\vec g_{${q.i}}`).join('+') || '\\vec 0'}` },
      { h: 'Nella posizione della massa di prova' },
      { key: true, tex: `${C('weight', '|\\vec g|')}=${uq('N/kg', g.g, 3)}\\qquad ${C('acc', '\\varphi')}=${uq('J/kg', g.phi, 3)}` },
      { tex: `\\vec g=(${tn(g.gx, 3)};\\ ${tn(g.gy, 3)})\\ \\mathrm{N/kg}` },
      s.hit && { tex: `\\text{la massa di prova è caduta su una massa (o è uscita dalla scena)}`, cls: 'warn' },
    ].filter(Boolean);
  },

  theory: `
<h2>Campo gravitazionale</h2>
<p>Una massa $M$ modifica lo spazio attorno a sé: qualunque altra massa $m$ messa in un punto sente una forza $\\vec F = m\\,\\vec g$. Il vettore $\\vec g$ è il <b>campo gravitazionale</b> in quel punto e si misura in N/kg (cioè in m/s²): è l'accelerazione che avrebbe un corpo lasciato libero lì.</p>
$$g = \\frac{G M}{r^2} \\qquad \\text{diretto verso la massa}$$
<p>Sulla superficie terrestre $g \\approx 9{,}81$ N/kg.</p>

<h3>Più masse: la sovrapposizione</h3>
<p>Il campo di più masse è la <b>somma vettoriale</b> dei campi di ciascuna. Tocca la massa di prova: il suo diagramma di corpo libero mostra una forza per ogni massa, e la loro somma è $m\\,\\vec g$. Tra due masse uguali c'è un punto in cui i due campi si annullano.</p>

<h3>Potenziale e superfici equipotenziali</h3>
<p>Il <b>potenziale</b> gravitazionale è l'energia potenziale per unità di massa: $\\varphi = -GM/r$ (zero all'infinito, negativo ovunque). Le linee gialle uniscono i punti con lo stesso potenziale: muoversi lungo una di esse non costa lavoro. Il campo è sempre <b>perpendicolare</b> alle equipotenziali e punta verso potenziali più bassi, come l'acqua che scende lungo la massima pendenza.</p>

<h3>Velocità di fuga</h3>
<p>L'energia per unità di massa della massa di prova, $E = \\tfrac12 v^2 + \\varphi$, si conserva. Se $E < 0$ resta legata e torna indietro; se $E \\ge 0$ si allontana per sempre. Il confine è la <b>velocità di fuga</b>:</p>
$$v_f = \\sqrt{\\frac{2 G M}{r}} = \\sqrt2\\,v_c$$

<h3>Il telo elastico</h3>
<p>Accendi «Vista 3D»: il piano diventa un telo che si incurva sotto le masse. L'altezza del telo segue il potenziale $\\varphi$: le masse scavano buche, il campo $\\vec g$ punta lungo la discesa più ripida e le equipotenziali diventano anelli orizzontali. È solo un'immagine del potenziale: la massa di prova si muove come nel piano, e il telo è disegnato sopra. Ricorda la relatività generale di Einstein, in cui la gravità è la curvatura dello spaziotempo; qui però è solo un modo di vedere il potenziale.</p>

<h3>Prova con la simulazione</h3>
<ol>
  <li>Con «Due masse uguali», trova il punto di campo nullo. È di equilibrio stabile?</li>
  <li>Lascia andare la massa di prova da ferma: la traiettoria segue i vettori del campo?</li>
  <li>Con «Orbita circolare», cambia di poco la velocità iniziale: che forma prende l'orbita?</li>
  <li>Con «Velocità di fuga», guarda il grafico dell'energia: resta a zero, e la massa di prova rallenta senza mai tornare indietro.</li>
  <li>Con «Terra e Luna», dove si trova il punto in cui le due attrazioni si bilanciano? È più vicino alla Terra o alla Luna?</li>
</ol>

<h3>Esercizi</h3>
<details><summary>1. Quanto vale $g$ a un'altezza pari al raggio terrestre?</summary>
<p>A distanza $2R$ dal centro: $g = 9{,}81/4 \\approx 2{,}45$ N/kg.</p></details>
<details><summary>3. Quanto vale la velocità di fuga dalla superficie terrestre ($g = 9{,}81$ N/kg, $R = 6370$ km)?</summary>
<p>$v_f = \\sqrt{2GM/R} = \\sqrt{2 g R} = \\sqrt{2 \\cdot 9{,}81 \\cdot 6{,}37 \\cdot 10^6} \\approx 11{,}2$ km/s.</p></details>
<details><summary>2. Due masse uguali $M$ distano $d$. Quanto vale il campo nel punto medio? E a metà sull'asse, a distanza $d/2$ dalla congiungente?</summary>
<p>Nel punto medio è nullo. Sull'asse i due contributi hanno componenti lungo l'asse che si sommano: $g = 2 \\cdot \\frac{GM}{d^2/2} \\cdot \\frac{\\sqrt2}{2} = \\frac{2\\sqrt2\\,GM}{d^2}$.</p></details>
`,
};

export default gfield;
