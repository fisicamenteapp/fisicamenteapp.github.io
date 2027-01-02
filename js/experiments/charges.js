import { clamp, fmt, tn, deg, niceStep } from '../core/math.js';
import { icons } from '../core/icons.js';
import { store } from '../core/store.js';
import { el } from '../core/ui.js';
import { Painter, dragGuides, alignTo } from '../core/render.js';
import { conform, conformList, nextId } from '../core/link.js';
import { SceneHistory } from '../core/history.js';
import { K, MU, pointField, pointField3, traceLine3, fibonacciSphere, drawFieldGrid } from '../core/electric.js';
import { palette, mixHex, drawPlaneGrid, drawPlaneAxes, drawFieldLinesM, rampColor, chargeDisk, arrowS, tex, texWidth, sciTeX, Regia, reducedMotion } from '../core/manim.js';
import { rate } from '../core/anim.js';
import { uq, un, ut, uf, utn } from '../core/units.js';
import { coulombNote } from '../core/annot-charges.js';
import { camera3d, orbit3d, axes3d } from '../core/view3d.js';
import { space3d } from '../core/space3d.js';
import * as m3 from '../core/manim3d.js';

// Cariche e campo elettrico (elettrostatica, livello liceo).
// Sorgenti: cariche puntiformi (Coulomb in 3D), barre cariche uniformi (segmenti nel piano),
// lastre cariche viste di taglio (piani infiniti in profondità, campo calcolato in forma esatta).
// Unità: metri, microcoulomb (µC), µC/m² per la densità delle lastre.

const ROD_N = 48;                  // una barra è sommata come 48 cariche puntiformi
const LINES_PER_UC = 6;            // linee di campo per µC
const PLATE_FLUX = 1.7e4;          // lastre: una linea ogni 1,7·10⁴ N/C·m di flusso (≈ ogni 3 cm in un condensatore con σ = 5 µC/m²)
const PROBE_LEN = 0.11;            // lunghezza fissa della freccia di E sulla sonda (m)

const NAMES = { point: 'Carica', rod: 'Barra carica', plate: 'Lastra carica' };

const PROPS = {
  point: [{ key: 'q', label: 'Carica q', unit: 'µC', min: -10, max: 10, step: 0.5 }],
  rod: [
    { key: 'Q', label: 'Carica totale Q', unit: 'µC', min: -20, max: 20, step: 0.5 },
    { key: 'L', label: 'Lunghezza', unit: 'm', min: 0.05, max: 1.5, step: 0.01 },
    { key: 'angle', label: 'Inclinazione', unit: '°', min: -90, max: 90, step: 1 },
  ],
  plate: [
    { key: 'sigma', label: 'Densità di carica σ', unit: 'µC/m²', min: -20, max: 20, step: 0.5 },
    { key: 'L', label: 'Larghezza', unit: 'm', min: 0.1, max: 2, step: 0.01 },
    { key: 'angle', label: 'Inclinazione', unit: '°', min: -90, max: 90, step: 1 },
  ],
};

const TOOLS = [
  ['select', 'select', 'Seleziona'], ['plus', 'chargePlus', 'Carica +'], ['minus', 'chargeMinus', 'Carica −'],
  ['rod', 'rodCharge', 'Barra carica'], ['plate', 'plateCharge', 'Lastra carica'],
];

const B = { spec: null, sel: null, tool: 'select', api: null, linesKey: null, lines: [] };

/* ---------------- Scena ---------------- */

function newSpec() {
  return { sources: [], probe: { x: 0.25, y: 0.18 }, show: { lines: true, E: false, F: true, comp: false, probe: true }, next: 1 };
}
const add = (spec, s) => { s.id = 's' + spec.next++; spec.sources.push(s); return s; };
const srcOf = id => B.spec.sources.find(s => s.id === id);
const save = () => { if (B.mine) return; store.set('charges.scene', B.spec); B.hist?.record(); };   // in lezione (B.mine) non si salva
const Q = (x, y, q) => ({ type: 'point', x, y, q });
const eAt = () => fieldAt(B.spec.probe.x, B.spec.probe.y);   // campo sulla sonda, per le prove della lezione

// Estremi di una barra o di una lastra (centro, lunghezza, inclinazione).
function ends(s) {
  const a = s.angle * deg, hx = Math.cos(a) * s.L / 2, hy = Math.sin(a) * s.L / 2;
  return [[s.x - hx, s.y - hy], [s.x + hx, s.y + hy]];
}

const radius = q => 0.018 + 0.006 * Math.sqrt(Math.abs(q));   // raggio disegnato di una carica (m)

function nameOf(s) {
  if (s.type !== 'point') return NAMES[s.type] + nth(s);
  return 'q' + sub(B.spec.sources.filter(o => o.type === 'point').indexOf(s) + 1);
}
function nth(s) { const same = B.spec.sources.filter(o => o.type === s.type); return same.length > 1 ? ' ' + (same.indexOf(s) + 1) : ''; }
const pIdx = s => B.spec.sources.filter(o => o.type === 'point').indexOf(s) + 1;   // numero della carica, per le formule
// Formule con gli stessi colori della scena: forze in giallo, componenti x/y, campo, cariche rosse (+) e blu (−).
const PAL = () => A.M ?? palette({});
const ct = (hex, s) => `\\textcolor{${hex}}{${s}}`;
const qCol = o => ((o.q ?? o.Q ?? o.sigma ?? 0) >= 0 ? PAL().pos : PAL().neg);
const qT = o => ct(qCol(o), `q_{${pIdx(o)}}`);
const hs = (hex, s) => `<span style="color:${hex}">${s}</span>`;
const refCharge = () => B.spec.sources.find(o => o.type === 'point');                // q₁: riferimento per distanze e angoli
const snap = v => +(Math.round(v * 200) / 200).toFixed(4);                                          // posizioni a passi di mezzo centimetro
const sub = n => String(n).split('').map(d => '₀₁₂₃₄₅₆₇₈₉'[+d]).join('');

/* ---------------- Fisica ---------------- */

// Campo (N/C) generato in (x, y) dalla sola sorgente s.
function fieldOf(s, x, y) {
  if (s.type === 'point') return pointField(s.x, s.y, s.q * MU, x, y);
  if (s.type === 'rod') {
    const [[ax, ay], [bx, by]] = ends(s), q = s.Q * MU / ROD_N;
    let Ex = 0, Ey = 0;
    for (let i = 0; i < ROD_N; i++) {
      const t = (i + 0.5) / ROD_N, [ex, ey] = pointField(ax + (bx - ax) * t, ay + (by - ay) * t, q, x, y);
      Ex += ex; Ey += ey;
    }
    return [Ex, Ey];
  }
  // Lastra di larghezza L, infinita in profondità: integrale esatto di fili carichi 2kλ/r.
  const a = s.angle * deg, ux = Math.cos(a), uy = Math.sin(a), nx = -uy, ny = ux;
  const px = x - s.x, py = y - s.y, u = px * ux + py * uy;
  let d = px * nx + py * ny;
  if (Math.abs(d) < 1e-7) d = d < 0 ? -1e-7 : 1e-7;
  const h = s.L / 2, ks = K * s.sigma * MU;
  const Eu = ks * Math.log(((u + h) ** 2 + d * d) / ((u - h) ** 2 + d * d));
  const Ed = 2 * ks * (Math.atan((u + h) / d) - Math.atan((u - h) / d));
  return [Eu * ux + Ed * nx, Eu * uy + Ed * ny];
}

const C_VIS = 1.15;                  // velocità visiva di propagazione delle onde nel campo (m/s)
const HIST_CAP = 320;              // campioni per sorgente nel buffer circolare (> 5 s a 60 Hz)
const W = { hist: new Map(), active: false, settle: 2.0, moving: [] };
const _S = { x: 0, y: 0 };
const _O = [0, 0];

function resetWaveHist() {
  W.hist.clear();
  W.moving.length = 0;
  W.active = false;
}

function recordWave() {
  if (A.still || A.rm) { W.active = false; W.moving.length = 0; return; }
  const alive = new Set(B.spec.sources.map(s => s.id));
  for (const id of W.hist.keys()) if (!alive.has(id)) W.hist.delete(id);
  const view = viewBox();
  const span = Math.max(view[2] - view[0], view[3] - view[1], 1);
  W.settle = Math.max(1.8, span * 1.15) / C_VIS + 0.25;
  W.moving.length = 0;

  for (const s of B.spec.sources) {
    let h = W.hist.get(s.id);
    if (!h) {
      h = {
        t: new Float64Array(HIST_CAP), x: new Float64Array(HIST_CAP), y: new Float64Array(HIST_CAP),
        head: 0, count: 0, lx: s.x, ly: s.y, lastMoveT: -1e9,
      };
      W.hist.set(s.id, h);
    } else if (Math.hypot(s.x - h.lx, s.y - h.ly) > 1e-6) {
      h.lastMoveT = A.now;
    }
    const i = h.head;
    h.t[i] = A.now; h.x[i] = s.x; h.y[i] = s.y;
    h.head = (i + 1) % HIST_CAP;
    h.count = Math.min(HIST_CAP, h.count + 1);
    h.lx = s.x; h.ly = s.y;
    if (A.now - h.lastMoveT < W.settle) {
      W.moving.push({ s, h, w: Math.max(0.5, Math.abs(s.q ?? s.Q ?? s.sigma ?? 1)) });
    }
  }
  W.active = W.moving.length > 0;
}

function samplePos(h, tRet, out) {
  const newest = (h.head - 1 + HIST_CAP) % HIST_CAP;
  if (h.count <= 1 || tRet >= h.t[newest]) {
    out.x = h.x[newest]; out.y = h.y[newest]; return;
  }
  const oldest = (h.head - h.count + HIST_CAP) % HIST_CAP;
  if (tRet <= h.t[oldest]) {
    out.x = h.x[oldest]; out.y = h.y[oldest]; return;
  }
  let lo = 0, hi = h.count - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (h.t[(oldest + mid) % HIST_CAP] <= tRet) lo = mid; else hi = mid;
  }
  const i0 = (oldest + lo) % HIST_CAP, i1 = (oldest + hi) % HIST_CAP;
  const spanT = h.t[i1] - h.t[i0];
  const f = spanT > 1e-9 ? (tRet - h.t[i0]) / spanT : 0;
  out.x = h.x[i0] + (h.x[i1] - h.x[i0]) * f;
  out.y = h.y[i0] + (h.y[i1] - h.y[i0]) * f;
}

// Deformazione geometrica ritardata (t_ret = t - r/c_vis): zero singolarità e 60 fps fissi.
function retOffset(x, y, z, out) {
  const src = B.spec.sources;
  if (src.length === 1 && W.moving.length === 1) {
    const { s, h } = W.moving[0];
    const r = Math.hypot(x - s.x, y - s.y, z);
    samplePos(h, A.now - r / C_VIS, _S);
    out[0] = _S.x - s.x; out[1] = _S.y - s.y;
    return;
  }
  let sumW = 0;
  for (let i = 0; i < src.length; i++) {
    const o = src[i], w = Math.max(0.5, Math.abs(o.q ?? o.Q ?? o.sigma ?? 1));
    const r2 = (x - o.x) ** 2 + (y - o.y) ** 2 + z * z;
    sumW += w / (r2 + 1e-4);
  }
  let ox = 0, oy = 0;
  for (let i = 0; i < W.moving.length; i++) {
    const { s, h, w } = W.moving[i];
    const r2 = (x - s.x) ** 2 + (y - s.y) ** 2 + z * z, r = Math.sqrt(r2);
    samplePos(h, A.now - r / C_VIS, _S);
    const f = (w / (r2 + 1e-4)) / (sumW || 1);
    ox += f * (_S.x - s.x); oy += f * (_S.y - s.y);
  }
  out[0] = ox; out[1] = oy;
}

function warpLines2(base) {
  return base.map(L => {
    L.mags ??= L.pts.map((pt, k) => (k % 3 ? 0 : Math.hypot(...fieldAt(pt[0], pt[1]))));
    const n = L.pts.length, pts = new Array(n);
    for (let i = 0; i < n; i++) {
      const [x, y] = L.pts[i];
      retOffset(x, y, 0, _O);
      pts[i] = [x + _O[0], y + _O[1]];
    }
    return { pts, dir: L.dir, mags: L.mags };
  });
}

function warpLines3(base) {
  return base.map(L => {
    const src = L.pts, P = new Float32Array(src.length), n = src.length / 3;
    for (let i = 0; i < n; i++) {
      const x = src[3 * i], y = src[3 * i + 1], z = src[3 * i + 2];
      retOffset(x, y, z, _O);
      P[3 * i] = x + _O[0]; P[3 * i + 1] = y + _O[1]; P[3 * i + 2] = z;
    }
    return { pts: P, ramp: L.ramp, dir: L.dir };
  });
}

function fieldAt(x, y, skip = null) {
  let Ex = 0, Ey = 0;
  for (const s of B.spec.sources) {
    if (s === skip) continue;
    const [ex, ey] = fieldOf(s, x, y);
    Ex += ex; Ey += ey;
  }
  return [Ex, Ey];
}

// Potenziale (V) rispetto all'infinito: definito solo se non ci sono lastre (piani infiniti).
function potentialAt(x, y) {
  let V = 0;
  for (const s of B.spec.sources) {
    if (s.type === 'plate') return null;
    if (s.type === 'point') V += K * s.q * MU / Math.max(Math.hypot(x - s.x, y - s.y), 1e-4);
    else {
      const [[ax, ay], [bx, by]] = ends(s);
      for (let i = 0; i < ROD_N; i++) { const t = (i + 0.5) / ROD_N; V += K * s.Q * MU / ROD_N / Math.max(Math.hypot(x - ax - (bx - ax) * t, y - ay - (by - ay) * t), 1e-4); }
    }
  }
  return V;
}

// Forze su una carica puntiforme: contributo di ogni altra sorgente e risultante.
function forcesOn(c) {
  const list = B.spec.sources.filter(s => s !== c).map(s => {
    const [ex, ey] = fieldOf(s, c.x, c.y);
    return { s, F: [c.q * MU * ex, c.q * MU * ey] };
  });
  const R = list.reduce((a, f) => [a[0] + f.F[0], a[1] + f.F[1]], [0, 0]);
  return { list, R };
}

/* ---------------- Linee di campo ---------------- */

function segDist(x, y, [ax, ay], [bx, by]) {
  const dx = bx - ax, dy = by - ay, t = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1e-12), 0, 1);
  return Math.hypot(x - ax - t * dx, y - ay - t * dy);
}

// Le linee partono dalle sorgenti positive e arrivano a quelle negative (anche da lontano, da dietro):
// il loro numero è proporzionale alla carica. Si ricalcolano solo quando cambiano le sorgenti.
function fieldLines() {
  // Durante il trascinamento il passo è più largo per mantenere 60 fps fluidi; a scena ferma torna fine.
  // Le linee arrivano fino al bordo visibile.
  const view = viewBox(), cur = B.linesBox;
  const fits = cur && view[0] >= cur[0] && view[1] >= cur[1] && view[2] <= cur[2] && view[3] <= cur[3];
  const key = JSON.stringify(B.spec.sources) + (B.drag ? '|d' : '');
  if (key === B.linesKey && fits) return B.lines;
  B.linesKey = key;
  const sb = bounds(1.4), cx = (view[0] + view[2]) / 2, cy = (view[1] + view[3]) / 2, hw = (view[2] - view[0]) * 0.75, hh = (view[3] - view[1]) * 0.75;
  B.linesBox = [Math.min(sb[0], cx - hw), Math.min(sb[1], cy - hh), Math.max(sb[2], cx + hw), Math.max(sb[3], cy + hh)];
  const src = B.spec.sources;
  if (!src.length) return (B.lines = []);

  const seeds = [];
  let pos = 0, neg = 0;
  for (const s of src) {
    const sign = Math.sign(s.type === 'point' ? s.q : s.type === 'rod' ? s.Q : s.sigma);
    if (!sign) continue;
    if (s.type === 'point') {
      const n = clamp(Math.round(LINES_PER_UC * Math.abs(s.q)), 4, 48), r = radius(s.q) * 1.05;
      for (let i = 0; i < n; i++) { const a = (i + 0.5) / n * 2 * Math.PI; seeds.push({ s, sign, x: s.x + r * Math.cos(a), y: s.y + r * Math.sin(a) }); }
      sign > 0 ? (pos += n) : (neg += n);
    } else if (s.type === 'rod') {
      // Barra: linee proporzionali a Q, divise sui due lati.
      const [A, Bp] = ends(s), n = clamp(Math.round(Math.abs(s.Q) * LINES_PER_UC / 2), 3, 40);
      const a = s.angle * deg, nx = -Math.sin(a), ny = Math.cos(a), off = 0.006;
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n, x = A[0] + (Bp[0] - A[0]) * t, y = A[1] + (Bp[1] - A[1]) * t;
        for (const side of [1, -1]) seeds.push({ s, sign, x: x + side * nx * off, y: y + side * ny * off });
      }
      sign > 0 ? (pos += 2 * n) : (neg += 2 * n);
    } else {
      // Lastra: lungo ogni lato partono linee in proporzione al flusso uscente (componente normale del campo totale),
      // una ogni PLATE_FLUX. Così in un condensatore le linee stanno dentro, dove c'è il campo.
      const [A, Bp] = ends(s), a = s.angle * deg, nx = -Math.sin(a), ny = Math.cos(a), off = 0.006, M = 160, ds = s.L / M;
      let count = 0;
      for (const side of [1, -1]) {
        let acc = 0.5;
        for (let i = 0; i < M; i++) {
          const t = (i + 0.5) / M, x = A[0] + (Bp[0] - A[0]) * t + side * nx * off, y = A[1] + (Bp[1] - A[1]) * t + side * ny * off;
          const [ex, ey] = fieldAt(x, y);
          acc += Math.max(0, sign * (ex * nx + ey * ny) * side) * ds / PLATE_FLUX;
          if (acc >= 1) { acc -= 1; seeds.push({ s, sign, x, y }); count++; }
        }
      }
      sign > 0 ? (pos += count) : (neg += count);
    }
  }
  // Le linee escono dalle sorgenti positive e vanno o su una negativa o lontano. Quelle che arrivano alle negative da
  // lontano (da dietro, in un dipolo o con una carica negativa sola) si tracciano a ritroso dalle negative; di queste si
  // tengono solo quelle che non finiscono su una positiva (sarebbero doppioni) e si girano, così si disegnano da
  // lontano verso la carica, nel verso del campo.
  const box = B.linesBox, out = [];
  const onPositive = ([x, y]) => src.some(o => {
    const sg = Math.sign(o.type === 'point' ? o.q : o.type === 'rod' ? o.Q : o.sigma);
    if (sg <= 0) return false;
    return o.type === 'point' ? Math.hypot(x - o.x, y - o.y) < radius(o.q) * 1.3 : segDist(x, y, ...ends(o)) < 0.012;
  });
  for (const sd of seeds) {
    if (sd.sign > 0) { out.push({ pts: trace(sd, 1, box), dir: 1 }); continue; }
    const pts = trace(sd, -1, box);
    if (!onPositive(pts[pts.length - 1])) out.push({ pts: pts.reverse(), dir: 1 });
  }
  void pos; void neg;
  return (B.lines = out);
}

// Zona del piano visibile ora (in 2D), per far arrivare le linee fino ai bordi dello schermo.
function viewBox() {
  const b = B.api?.cam?.bounds?.();
  return b ? [b.x0, b.y0, b.x1, b.y1] : bounds(1.4);
}

function bounds(m) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const s of B.spec.sources) {
    const pts = s.type === 'point' ? [[s.x, s.y]] : ends(s);
    for (const [x, y] of pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  }
  return [x0 - m, y0 - m, x1 + m, y1 + m];
}

function trace(seed, dir, [x0, y0, x1, y1]) {
  let x = seed.x, y = seed.y;
  const pts = [[x, y]], src = B.spec.sources;
  const boxSpan = Math.max(x1 - x0, y1 - y0, 1);
  const maxSteps = B.drag ? 480 : 1400;
  const hMax = B.drag ? Math.max(0.024, boxSpan / 110) : Math.max(0.012, boxSpan / 260);
  const unit = (px, py) => { const [ex, ey] = fieldAt(px, py), m = Math.hypot(ex, ey); return m < 1e-9 ? null : [dir * ex / m, dir * ey / m]; };
  for (let i = 0; i < maxSteps; i++) {
    // Passo più fine vicino alle cariche puntiformi, dove il campo cambia in fretta.
    let near = Infinity;
    for (const s of src) if (s.type === 'point') near = Math.min(near, Math.hypot(x - s.x, y - s.y));
    let h = B.drag ? clamp(near * 0.3, 0.003, hMax) : clamp(near * 0.2, 0.002, hMax);
    // Vicino a barre e lastre il passo non supera mezza distanza: altrimenti la linea scavalca la lastra d'arrivo e ci rimbalza.
    for (const s of src) if (s.type !== 'point') h = Math.min(h, Math.max(0.003, segDist(x, y, ...ends(s)) * 0.5));
    const u1 = unit(x, y);
    if (!u1) break;
    const u2 = unit(x + u1[0] * h / 2, y + u1[1] * h / 2);
    if (!u2) break;
    x += u2[0] * h; y += u2[1] * h;
    pts.push([x, y]);
    if (x < x0 || x > x1 || y < y0 || y > y1) break;
    if (i < 3) continue;
    let hit = false;
    for (const s of src) {
      if (s.type === 'point') { if (Math.hypot(x - s.x, y - s.y) < radius(s.q) * 0.9) hit = true; }
      else if (segDist(x, y, ...ends(s)) < 0.004 && (s !== seed.s || i > 12)) hit = true;
      if (hit) break;
    }
    if (hit) break;
  }
  return pts;
}

/* ---------------- Transizioni (regia alla Manim) ---------------- */
// Orologio delle animazioni, fatto avanzare da draw(). Nelle istantanee della Lavagna (A.still) tutto è subito
// al suo stato finale. La fisica non c'entra: qui si anima solo come le cose compaiono e cambiano sullo schermo.
const A = { M: null, now: 0, dt: 0, last: 0, frame: 0, still: false, vals: new Map(), born: new Map(), on: {} };
const TAU = 0.09;   // tempo di risposta (s) dei valori mostrati che inseguono quelli veri

// Valore mostrato che insegue il valore vero: durante il trascinamento resta elastico (45 ms) per 60 fps fluidi.
function smooth(key, target, tau = TAU) {
  const v = A.vals.get(key);
  if (!v || A.still || A.rm || v.length !== target.length) { A.vals.set(key, target.slice()); return target; }
  const effTau = B.drag ? Math.min(tau, 0.045) : tau;
  const k = 1 - Math.exp(-A.dt / effTau);
  for (let i = 0; i < v.length; i++) v[i] += (target[i] - v[i]) * k;
  return v;
}
// Fattore di scala di un oggetto appena comparso (rimbalzo di 0,45 s).
function born(id) {
  if (A.still || A.rm) return 1;
  if (!A.born.has(id)) A.born.set(id, A.now);
  return rate.backOut(Math.min(1, (A.now - A.born.get(id)) / 0.45));
}
// Avanzamento (0 → 1 in 0,6 s) di un elemento che si accende: forze, componenti, sonda.
A.p = key => (A.still || A.rm ? 1 : A.on[key] == null ? 0 : Math.min(1, (A.now - A.on[key]) / 0.6));

// Linee di campo alla Manim (kit condiviso): colore in base all'intensità; la regia (Regia.fieldLines) le traccia
// una dopo l'altra quando compaiono, le fa sfumare nelle nuove quando cambiano numero o segno delle sorgenti
// e le lascia seguire le cariche, senza ripartire, mentre si trascina.
const RL = new Regia();
// Flusso lungo le linee (impulsi a cometa nel verso del campo): si spegne con dolcezza mentre si trascina, e del
// tutto nelle istantanee e con «riduci movimento».
function flowArg() {
  const tgt = B.spec.show.flow !== false && !B.drag ? 1 : 0;
  A.flowK = A.still || A.rm ? tgt : (A.flowK ?? tgt) + (tgt - (A.flowK ?? tgt)) * (1 - Math.exp(-A.dt / (tgt ? 0.35 : 0.12)));
  return A.still || A.rm || A.flowK < 0.004 ? null : { t: A.now, k: A.flowK };
}
function drawLinesM(P, lines) {
  const sig = B.spec.sources.map(o => o.id + (Math.sign(o.type === 'point' ? o.q : o.type === 'rod' ? o.Q : o.sigma))).join(',');
  const r = RL.fieldLines('lines', sig, lines);
  const opts = { mag: (x, y) => Math.hypot(...fieldAt(x, y)), lo: 1e4, hi: 3e6, flow: flowArg() };
  if (r.old) drawFieldLinesM(P, r.old, A.M, { ...opts, alpha: r.oldAlpha });
  drawFieldLinesM(P, lines, A.M, { ...opts, progress: r.progress });
}

/* ---------------- Vista 3D ---------------- */
// Le sorgenti restano nel piano xy (z = 0); le linee di campo partono in tutte le direzioni dello spazio.
// Le linee si calcolano una volta sola per ogni configurazione (cache) e la GPU le ridisegna a ogni fotogramma
// (m3.fieldLines): ruotare la camera non costa nulla, trascinare una carica ricalcola con un passo più largo.

const LINES3_PER_UC = 14;          // linee 3D per µC (il flusso attraversa una sfera, non una circonferenza)
const PLATE_Z = 0.4;               // semiprofondità (m) delle lastre disegnate in 3D (sono infinite lungo z)
const PLATE_LAYERS = [-0.3, -0.15, 0, 0.15, 0.3];   // piani z dei semi delle lastre: lì il campo non dipende da z
const RAMP_LO = 1e4, RAMP_HI = 3e6;
const rampT = m => Math.min(1, Math.max(0, Math.log(Math.max(m, 1e-9) / RAMP_LO) / Math.log(RAMP_HI / RAMP_LO)));
const signOf = s => Math.sign(s.type === 'point' ? s.q : s.type === 'rod' ? s.Q : s.sigma);

function fieldOf3(s, x, y, z) {
  if (s.type === 'point') return pointField3(s.x, s.y, 0, s.q * MU, x, y, z);
  if (s.type === 'rod') {
    const [[ax, ay], [bx, by]] = ends(s), q = s.Q * MU / ROD_N;
    let Ex = 0, Ey = 0, Ez = 0;
    for (let i = 0; i < ROD_N; i++) {
      const t = (i + 0.5) / ROD_N, e = pointField3(ax + (bx - ax) * t, ay + (by - ay) * t, 0, q, x, y, z);
      Ex += e[0]; Ey += e[1]; Ez += e[2];
    }
    return [Ex, Ey, Ez];
  }
  const [ex, ey] = fieldOf(s, x, y);   // lastra infinita lungo z: campo uguale su ogni piano z
  return [ex, ey, 0];
}
function fieldAt3(x, y, z) {
  let Ex = 0, Ey = 0, Ez = 0;
  for (const s of B.spec.sources) {
    if (s.type === 'point') {
      // Cariche puntiformi in linea (è il ciclo più caldo del tracciamento).
      const dx = x - s.x, dy = y - s.y, r2 = dx * dx + dy * dy + z * z;
      if (r2 < 1e-10) continue;
      const f = K * s.q * MU / (r2 * Math.sqrt(r2));
      Ex += f * dx; Ey += f * dy; Ez += f * z;
      continue;
    }
    const e = fieldOf3(s, x, y, z); Ex += e[0]; Ey += e[1]; Ez += e[2];
  }
  return [Ex, Ey, Ez];
}

// Semi 2D di una lastra (vedi fieldLines): in proporzione al flusso uscente da ogni lato.
function plateSeeds(s, sign, push) {
  const [A0, B0] = ends(s), a = s.angle * deg, nx = -Math.sin(a), ny = Math.cos(a), off = 0.006, M = 160, ds = s.L / M;
  for (const side of [1, -1]) {
    let acc = 0.5;
    for (let i = 0; i < M; i++) {
      const t = (i + 0.5) / M, x = A0[0] + (B0[0] - A0[0]) * t + side * nx * off, y = A0[1] + (B0[1] - A0[1]) * t + side * ny * off;
      const [ex, ey] = fieldAt(x, y);
      acc += Math.max(0, sign * (ex * nx + ey * ny) * side) * ds / PLATE_FLUX;
      if (acc >= 1) { acc -= 1; push(x, y); }
    }
  }
}

function fieldLines3() {
  const view = viewBox(), cur = B.l3Box;
  const fits = cur && view[0] >= cur[0] && view[1] >= cur[1] && view[2] <= cur[2] && view[3] <= cur[3];
  const key = JSON.stringify(B.spec.sources) + (B.drag ? '|d' : '');
  if (key === B.l3Key && fits) return B.l3;
  const t0 = performance.now();
  B.l3Key = key;
  const src = B.spec.sources;
  if (!src.length) { B.l3ms = 0; return (B.l3 = []); }
  const perUc = LINES3_PER_UC;
  const seeds = [];
  for (const s of src) {
    const sign = signOf(s);
    if (!sign) continue;
    if (s.type === 'point') {
      const n = clamp(Math.round(perUc * Math.abs(s.q)), 8, 140), r = radius(s.q) * 1.05, d = fibonacciSphere(n);
      for (let i = 0; i < n; i++) seeds.push({ s, sign, x: s.x + r * d[3 * i], y: s.y + r * d[3 * i + 1], z: r * d[3 * i + 2] });
    } else if (s.type === 'rod') {
      // Barra: semi su anelli attorno all'asse, lungo tutta la barra.
      const [A0, B0] = ends(s), n = clamp(Math.round(Math.abs(s.Q) * LINES_PER_UC / 3), 3, 24), m = 6, off = 0.006;
      const a = s.angle * deg, n1 = [-Math.sin(a), Math.cos(a)];
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n, x = A0[0] + (B0[0] - A0[0]) * t, y = A0[1] + (B0[1] - A0[1]) * t;
        for (let j = 0; j < m; j++) {
          const ph = (j + (i % 2) * 0.5) / m * 2 * Math.PI, c = Math.cos(ph) * off;
          seeds.push({ s, sign, x: x + n1[0] * c, y: y + n1[1] * c, z: Math.sin(ph) * off });
        }
      }
    } else {
      plateSeeds(s, sign, (x, y) => { for (const z of PLATE_LAYERS) seeds.push({ s, sign, x, y, z }); });
    }
  }
  const sb = bounds(1.4), cx = (view[0] + view[2]) / 2, cy = (view[1] + view[3]) / 2;
  const hw = (view[2] - view[0]) * 0.75, hh = (view[3] - view[1]) * 0.75;
  B.l3Box = [Math.min(sb[0], cx - hw), Math.min(sb[1], cy - hh), Math.max(sb[2], cx + hw), Math.max(sb[3], cy + hh)];
  const [bx0, by0, bx1, by1] = B.l3Box;
  const hz = Math.max(bx1 - bx0, by1 - by0) / 2, box = [bx0, by0, -hz, bx1, by1, hz];
  const pts = src.filter(o => o.type === 'point');
  const span3 = Math.max(bx1 - bx0, by1 - by0, 1);
  const hMax3 = B.drag ? Math.max(0.03, span3 / 120) : Math.max(0.02, span3 / 180);
  const step = (x, y, z) => {
    let near = Infinity;
    for (const o of pts) near = Math.min(near, Math.hypot(x - o.x, y - o.y, z));
    return B.drag ? clamp(near * 0.3, 0.004, hMax3) : clamp(near * 0.2, 0.002, hMax3);
  };
  // Arrivo su una sorgente (dist3: distanza dalla sorgente o; per le lastre conta solo la parte disegnata).
  const dist3 = (o, x, y, z) => o.type === 'point' ? Math.hypot(x - o.x, y - o.y, z) / (radius(o.q) * 0.9)
    : o.type === 'rod' ? Math.hypot(segDist(x, y, ...ends(o)), z) / 0.004
    : Math.abs(z) > PLATE_Z ? Infinity : segDist(x, y, ...ends(o)) / 0.004;
  const onPositive = (x, y, z) => src.some(o => signOf(o) > 0 && dist3(o, x, y, z) < 1.45);
  const out = [];
  for (const sd of seeds) {
    const stop = (x, y, z, i) => {
      if (i < 3) return false;
      for (const o of src) if (dist3(o, x, y, z) < 1 && (o.type === 'point' || o !== sd.s || i > 12)) return true;
      return false;
    };
    const L = traceLine3(fieldAt3, sd.x, sd.y, sd.z, sd.sign > 0 ? 1 : -1, { box, step, stop, max: B.drag ? 320 : 1400, order: B.drag ? 2 : 4 });
    const n = L.pts.length / 3;
    if (n < 2) continue;
    if (sd.sign > 0) { out.push({ pts: L.pts, ramp: L.mags.map(rampT), dir: 1 }); continue; }
    if (onPositive(L.pts[3 * n - 3], L.pts[3 * n - 2], L.pts[3 * n - 1])) continue;
    // Linea che arriva da lontano su una carica negativa: si gira, così va nel verso del campo.
    const P = new Float32Array(3 * n), R = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const j = n - 1 - i;
      P[3 * i] = L.pts[3 * j]; P[3 * i + 1] = L.pts[3 * j + 1]; P[3 * i + 2] = L.pts[3 * j + 2]; R[i] = rampT(L.mags[j]);
    }
    out.push({ pts: P, ramp: R, dir: 1 });
  }
  B.l3ms = performance.now() - t0;
  return (B.l3 = out);
}

// Le linee piane della vista 2D nello spazio (z = 0): sfumano nelle linee 3D mentre la camera si inclina.
function planarAs3(lines) {
  if (B.pl3?.src === lines) return B.pl3.out;
  const out = lines.map(L => {
    const n = L.pts.length, P = new Float32Array(3 * n), R = new Float32Array(n);
    L.pts.forEach(([x, y], i) => { P[3 * i] = x; P[3 * i + 1] = y; R[i] = rampT(Math.hypot(...fieldAt(x, y))); });
    return { pts: P, ramp: R, dir: L.dir };
  });
  B.pl3 = { src: lines, out };
  return out;
}

// Regia delle linee 3D (come Regia.fieldLines in 2D): Create con LaggedStart quando compaiono, dissolvenza delle
// vecchie quando cambia la struttura (numero o segno delle sorgenti), nessuna animazione mentre si trascina.
function create3(sig, lines) {
  const c = B.c3 ??= { sig: undefined, t0: -1e9, frame: -9, cur: null, old: null, fast: false };
  const gone = A.frame - c.frame > 1;
  if (sig !== c.sig || gone) {
    const morph = !gone && !A.still && !A.rm && c.cur?.length && c.sig !== undefined;
    c.old = morph ? c.cur : null; c.fast = !!morph; c.sig = sig; c.t0 = A.now;
  }
  c.cur = lines; c.frame = A.frame;
  if (A.still || A.rm) return { create: null, old: null, oldAlpha: 0 };
  const n = Math.max(1, lines.length), t = A.now - c.t0;
  const create = { t, run: c.fast ? 0.55 : 0.95, lag: c.fast ? Math.min(0.012, 0.3 / n) : Math.min(0.045, 0.75 / n) };
  if (t > create.run + n * create.lag + 0.1) create.run = 0;   // finita: niente più calcoli nello shader
  const oldAlpha = c.old ? 1 - rate.smooth(Math.min(1, t / 0.45)) : 0;
  if (oldAlpha <= 0) c.old = null;
  return { create, old: c.old, oldAlpha };
}

// Ripiego su canvas (istantanee della Lavagna, WebGL assente): linee proiettate, sfumate con la profondità.
function drawLines3Canvas(P, V, lines, alpha, R) {
  const ctx = P.ctx, M = A.M, [fx, fy] = V.focusPt(), d0 = V.depth(fx, fy, 0);
  ctx.save();
  ctx.lineCap = 'butt'; ctx.lineJoin = 'round'; ctx.lineWidth = 1.8;   // tratti contigui: niente puntini sulle giunture
  for (const L of lines) {
    const n = L.pts.length / 3, S = i => P.S(...V.p(L.pts[3 * i], L.pts[3 * i + 1], L.pts[3 * i + 2]));
    for (let k = 0; k < n - 1; k += 3) {
      const d = V.depth(L.pts[3 * k], L.pts[3 * k + 1], L.pts[3 * k + 2]) - d0, f = clamp(0.5 - d / (2 * R), 0, 1);
      ctx.globalAlpha = alpha * M.lineA * (1 - 0.84 * f);
      ctx.strokeStyle = rampColor(M, RAMP_LO * (RAMP_HI / RAMP_LO) ** L.ramp[k], RAMP_LO, RAMP_HI, M.rampE);
      ctx.beginPath();
      for (let j = k; j <= Math.min(k + 3, n - 1); j++) { const [a, b] = S(j); j === k ? ctx.moveTo(a, b) : ctx.lineTo(a, b); }
      ctx.stroke();
    }
    const m = Math.max(1, Math.floor(n / 2)), [a0, b0] = S(m - 1), [a1, b1] = S(m);
    let dx = a1 - a0, dy = b1 - b0;
    const dl = Math.hypot(dx, dy);
    if (dl < 1e-6) continue;
    dx /= dl; dy /= dl;
    ctx.fillStyle = rampColor(M, RAMP_LO * (RAMP_HI / RAMP_LO) ** L.ramp[m], RAMP_LO, RAMP_HI, M.rampE);
    ctx.beginPath(); ctx.moveTo(a1 + dx * 4.5, b1 + dy * 4.5);
    ctx.lineTo(a1 - dx * 4.5 - dy * 4.2, b1 - dy * 4.5 + dx * 4.2); ctx.lineTo(a1 - dx * 4.5 + dy * 4.2, b1 - dy * 4.5 - dx * 4.2);
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}

// Proiezione sul piano delle sorgenti: un Painter che disegna i punti (x, y) del piano z = 0 visti dalla camera.
function planePainter(P, V) {
  const PP = Object.create(P);
  PP.S = (x, y) => P.cam.toScreen(...V.p(x, y, 0));
  return PP;
}

// Sfera di raggio r attorno alla carica, a paralleli e meridiani: il reticolo è lo stesso per tutte, così a raggio doppio
// si vede che ogni casella è quattro volte più grande.
const RING = Array.from({ length: 49 }, (_, i) => [Math.cos(i / 24 * Math.PI), Math.sin(i / 24 * Math.PI)]);
function drawSphere3(P, V, r, k) {
  const o = { color: 'sel', width: 1.2, alpha: 0.42 * k };
  for (let i = 1; i < 4; i++) { const a = i / 4 * Math.PI, y = r * Math.cos(a), q = r * Math.sin(a); m3.line(RING.map(([c, s]) => [q * c, y, q * s]), o); }
  for (let i = 0; i < 4; i++) { const a = i / 4 * Math.PI, ca = Math.cos(a), sa = Math.sin(a); m3.line(RING.map(([c, s]) => [r * s * ca, r * c, r * s * sa]), o); }
  const [x, y] = P.cam.toScreen(...V.p(0, r, 0));
  tex(P, x + 12, y - 12, r === B.spheres[0] ? 'r' : '2r', { size: 18, color: A.M.sel, halo: A.M.bg, align: 'left', alpha: k });
}

function draw3D(P, V, ui) {
  const M = A.M, k = V.k ?? 1, still = A.still, gl = m3.is3dActive() && !ui?.snapshot, show = B.spec.show;
  const PP = planePainter(P, V), { x0, y0, x1, y1 } = P.cam.bounds(), span = Math.max(x1 - x0, y1 - y0);
  // Spazio alla Manim: ThreeDAxes (e il reticolo, se acceso), come in «Cariche in campi E e B».
  space3d(P, V, { origin: [0, 0, 0], up: 'y', step: niceStep(span / 10) });
  // Ciò che esiste solo nella vista piana (assi numerati, vettori del campo sulla griglia, angolo θ, componenti)
  // sfuma nei primi istanti della rotazione invece di sparire di colpo.
  const f2 = still ? 0 : clamp(1 - k / 0.12, 0, 1);
  if (f2 > 0) faded(P.ctx, P.cam, f2, g => {
    const Q = Object.create(P);
    Q.ctx = g;
    drawPlaneAxes(Q, M, { unit: 'cm', k: 100 });
    if (show.E) drawFieldVectors(Q);
    drawPolar(planePainter(Q, V));
  }, 1);
  // Lastre: infinite lungo z, disegnate come un rettangolo tenue di profondità ±PLATE_Z.
  if (gl) for (const s of B.spec.sources) if (s.type === 'plate') {
    const [E0, E1] = ends(s), col = s.sigma >= 0 ? M.pos : M.neg;
    m3.plane([[E0[0], E0[1], -PLATE_Z], [E1[0], E1[1], -PLATE_Z], [E1[0], E1[1], PLATE_Z], [E0[0], E0[1], PLATE_Z]],
      { color: col, alpha: 0.16 * k, borderColor: col, borderAlpha: 0.5 * k });
  }
  if (show.lines) {
    const sig = B.spec.sources.map(o => o.id + signOf(o)).join(',');
    const base3 = fieldLines3(), l3 = W.active ? warpLines3(base3) : base3;
    const r = create3(sig, l3), fogR = Math.max(0.25, span * 0.55);
    // Le linee piane della vista 2D restano vive (regia 2D) e sfumano mentre la camera si inclina.
    const raw2 = k < 0.999 ? fieldLines() : B.lines;
    const lines2 = W.active ? warpLines2(raw2) : raw2;
    RL.fieldLines('lines', sig, lines2);
    if (gl) {
      const flow = flowArg();
      if (k < 0.999) m3.fieldLines(planarAs3(lines2), { alpha: 1 - k, fog: k, fogR, flow });
      if (r.old) m3.fieldLines(r.old, { alpha: r.oldAlpha * k, fog: k, fogR, flow });
      m3.fieldLines(l3, { alpha: k, fog: k, fogR, create: r.create, flow });
    } else drawLines3Canvas(P, V, l3, k, fogR);
  }
  if (gl && B.spheres) for (const r of B.spheres) drawSphere3(P, V, r, k);
  for (const s of B.spec.sources) if (s.type !== 'point') drawBar(PP, s, s.id === B.sel);
  if (show.F && !still) {
    const p0 = A.p;
    A.p = key => (key === 'comp' ? p0(key) * f2 : p0(key));   // componenti x e y: solo nella vista piana
    try { drawForces(PP); } finally { A.p = p0; }
  }
  // Cariche come dischi di Manim con il segno, sempre leggibili; dalla più lontana alla più vicina.
  const pts = B.spec.sources.filter(o => o.type === 'point').sort((a, b) => V.depth(a.x, a.y, 0) - V.depth(b.x, b.y, 0));
  for (const s of pts) drawCharge(PP, s, s.id === B.sel);
  if (!still) drawPairNote(PP);
  for (const h of handlesOf(srcOf(B.sel))) PP.sizeHandle(h.x, h.y, B.dragHandle === h.i);
  if (show.probe && !still) drawProbe(PP);
  axes3d(P, V, { origin: [0, 0, 0], lx: span * 0.45, ly: span * 0.4, lz: span * 0.35, size: 16, snap: !!ui?.snapshot });
}

// Sfondo: in 2D il NumberPlane di sempre; appena la camera si inclina il canvas si svuota e traspare lo spazio 3D
// (WebGL, #stage3d), mentre la griglia piatta sfuma. Nelle istantanee (solid) il fondo resta pieno.
function paintBg(ctx, cam, k, solid = false) {
  const M = A.M;
  B.bgK = k;
  if (k > 0.001) {
    if (solid) { ctx.fillStyle = M.bg; ctx.fillRect(0, 0, cam.w, cam.h); } else ctx.clearRect(0, 0, cam.w, cam.h);
    const f = Math.min(1, k / 0.1);
    if (f < 1) faded(ctx, cam, 1 - f, g => drawPlaneGrid(g, cam, M));
    return;
  }
  ctx.fillStyle = M.bg;
  ctx.fillRect(0, 0, cam.w, cam.h);
  drawPlaneGrid(ctx, cam, M);
}
// Disegno sfumato tutto insieme (griglia, assi, sovrapposizioni solo 2D mentre la camera comincia a inclinarsi):
// le funzioni di disegno impostano da sé le opacità, quindi si passa da una tela d'appoggio. draw(g) disegna su g.
const fadeCv = [];
function faded(ctx, cam, a, draw, slot = 0) {
  const t = ctx.getTransform(), W = Math.max(1, Math.round(cam.w * t.a)), H = Math.max(1, Math.round(cam.h * t.d));
  const cv = fadeCv[slot] ??= document.createElement('canvas');
  if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
  const g = cv.getContext('2d');
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, H); g.setTransform(t.a, 0, 0, t.d, 0, 0);
  draw(g);
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = a; ctx.drawImage(cv, 0, 0); ctx.restore();
}

// Punto del piano z = 0 sotto il dito (coordinate mondo 2D della camera → coordinate della scena).
const onPlane = (wx, wy) => (B.is3 && B.V ? B.V.unproject(wx, wy, 0) : [wx, wy]);

// Oggetto sotto il dito in vista 3D: le distanze si misurano sullo schermo, dove si vedono le cariche.
function hit3(sx, sy, cam) {
  const S = (x, y) => cam.toScreen(...B.V.p(x, y, 0)), tol = 12;
  const pr = B.spec.probe;
  if (B.spec.show.probe) { const [a, b] = S(pr.x, pr.y); if (Math.hypot(sx - a, sy - b) < tol * 2.0) return { probe: true }; }
  for (const s of [...B.spec.sources].reverse()) {
    if (s.type !== 'point') continue;
    const [a, b] = S(s.x, s.y);
    if (Math.hypot(sx - a, sy - b) < Math.max(10, radius(s.q) * cam.scale) + tol) return { s };
  }
  for (const s of [...B.spec.sources].reverse()) {
    if (s.type === 'point') continue;
    const [p, q] = ends(s);
    if (segDist(sx, sy, S(...p), S(...q)) < tol * 1.2) return { s };
  }
  return null;
}

/* ---------------- Disegno ---------------- */

// Carica selezionata e la più vicina: parentesi graffa con r e legge di Coulomb con i valori dal vivo.
function nearest(s) {
  if (s?.type !== 'point') return null;
  let t = null, best = Infinity;
  for (const o of B.spec.sources) if (o.type === 'point' && o !== s) { const d = Math.hypot(o.x - s.x, o.y - s.y); if (d < best) { best = d; t = o; } }
  return t && { t, best };
}
function drawPairNote(P) {
  const s = B.quiet ? null : srcOf(B.sel), pts = B.spec.sources.filter(o => o.type === 'point'), n = nearest(s);
  const g = RL.on('note', n ? s.id + '-' + n.t.id : null, 0.55);
  if (!n) return;
  const { t, best } = n;
  const M = A.M, C = PAL(), F = K * Math.abs(s.q * t.q) * MU * MU / (best * best);
  const others = pts.filter(o => o !== s && o !== t), avoid = others.length
    ? P.S(others.reduce((a, o) => a + o.x, 0) / others.length, others.reduce((a, o) => a + o.y, 0) / others.length) : null;
  const rpx = o => Math.max(10, radius(o.q) * P.cam.scale);
  const val = v => fmt(v, v < 0.01 ? 4 : 3);
  // Le scritte "q = … µC" sotto ogni carica (vedi drawCharge) non vanno coperte.
  const keepOut = pts.map(o => { const [a, b] = P.S(o.x, o.y), y = b + rpx(o) + 16, w = 90; return [a - w / 2, y - 11, a + w / 2, y + 11]; });
  coulombNote(P, M, {
    p1: P.S(s.x, s.y), p2: P.S(t.x, t.y), r1: rpx(s), r2: rpx(t), avoid, g, keepOut,
    rTeX: `r = ${uq('cm', best * 100, 1)}`,
    lawTeX: `${ct(C.force, 'F')} = k\\frac{|${qT(s)}\\,${qT(t)}|}{r^{2}} = ${ct(C.force, `${val(F)}\\ \\mathrm{N}`)}`,
  });
}

// Carica alla Manim: disco pieno con un alone morbido e il segno in bianco. Il colore sfuma quando cambia il segno,
// e appena creata la carica "sboccia" con un piccolo rimbalzo.
function drawCharge(P, s, selected) {
  const M = A.M, [a, b] = P.S(s.x, s.y);
  const hue = smooth('hue:' + s.id, [s.q >= 0 ? 1 : 0], 0.16)[0];
  const lifted = B.drag?.o === s;
  const r = Math.max(10, radius(s.q) * P.cam.scale) * born(s.id) * (lifted ? 1.09 : 1);
  if (r <= 0.5) return;
  if (lifted) {
    const ctx = P.ctx, col = mixHex(M.neg, M.pos, hue);
    ctx.save();
    ctx.globalAlpha = M.dark ? 0.28 : 0.18;
    ctx.fillStyle = col;
    ctx.beginPath(); ctx.arc(a, b, r + 9, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  chargeDisk(P.ctx, a, b, r, hue, M, selected);
  tex(P, a, b + r + 16, `${nameOf(s)} = ${uq('µC', s.q, 1)}`, { size: 16, color: M.text, halo: M.bg });
}

function drawBar(P, s, selected) {
  const [E0, E1] = ends(s), ctx = P.ctx, [a1, b1] = P.S(...E0), [a2, b2] = P.S(...E1);
  const value = s.type === 'rod' ? s.Q : s.sigma, posC = value >= 0, M = A.M, col = posC ? M.pos : M.neg;
  const w = s.type === 'rod' ? 12 : 7;
  ctx.save();
  ctx.lineCap = 'round';
  if (selected) { ctx.strokeStyle = M.sel; ctx.lineWidth = w + 8; ctx.globalAlpha = 0.45; ctx.beginPath(); ctx.moveTo(a1, b1); ctx.lineTo(a2, b2); ctx.stroke(); ctx.globalAlpha = 1; }
  ctx.strokeStyle = s.type === 'rod' ? col : mixHex(col, M.bg, 0.35); ctx.lineWidth = w;
  ctx.beginPath(); ctx.moveTo(a1, b1); ctx.lineTo(a2, b2); ctx.stroke();
  // Segni + o − distribuiti lungo la sorgente.
  const len = Math.hypot(a2 - a1, b2 - b1), n = Math.max(2, Math.floor(len / 22)), ux = (a2 - a1) / len, uy = (b2 - b1) / len;
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.8;
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n, cx = a1 + (a2 - a1) * t, cy = b1 + (b2 - b1) * t, q = 3.2;
    ctx.beginPath(); ctx.moveTo(cx - ux * q, cy - uy * q); ctx.lineTo(cx + ux * q, cy + uy * q);
    if (posC) { ctx.moveTo(cx + uy * q, cy - ux * q); ctx.lineTo(cx - uy * q, cy + ux * q); }
    ctx.stroke();
  }
  ctx.restore();
  const label = s.type === 'rod' ? `Q = ${uq('µC', value, 1)}` : `\\sigma = ${uq('µC/m²', value, 1)}`;
  tex(P, (a1 + a2) / 2 - uy * 22, (b1 + b2) / 2 + ux * 22, label, { size: 15, color: M.text, halo: M.bg });
}

function drawFieldVectors(P) {
  drawFieldGrid(P, fieldAt, (x, y) => B.spec.sources.some(s => s.type === 'point' ? Math.hypot(x - s.x, y - s.y) < radius(s.q) * 1.6 : segDist(x, y, ...ends(s)) < 0.02));
}

function drawForces(P) {
  const charges = B.spec.sources.filter(s => s.type === 'point');
  if (charges.length < 2 && !B.spec.sources.some(s => s.type !== 'point')) return;
  // Con una carica selezionata si mostrano solo le sue forze, in una scala che le rende ben leggibili.
  const focus = charges.find(c => c.id === B.sel);
  const data = (focus ? [focus] : charges).map(c => ({ c, ...forcesOn(c) }));
  let maxF = 0;
  for (const d of data) { maxF = Math.max(maxF, Math.hypot(...d.R)); if (focus) for (const f of d.list) maxF = Math.max(maxF, Math.hypot(...f.F)); }
  if (maxF <= 0) return;
  // La freccia più lunga misura poco più di metà della distanza minima tra le cariche: le frecce sono in scala tra loro.
  let dmin = Infinity;
  for (const a of charges) for (const c of charges) if (a !== c) dmin = Math.min(dmin, Math.hypot(a.x - c.x, a.y - c.y));
  // Le frecce partono dal bordo della sfera e restano sotto metà della distanza: due cariche che si attraggono
  // non hanno più le frecce (e le etichette) sovrapposte a metà strada.
  const kf = clamp((B.quiet ? 0.5 : 0.3) * (Number.isFinite(dmin) ? dmin : 0.3), 0.06, 0.25) / maxF;
  const M = A.M, grow = rate.smooth(A.p('F'));
  // Freccia di una forza: parte dal bordo della sfera; il vettore mostrato insegue quello vero (transizione).
  const fromEdge = (c, F, key, color, opts, label) => {
    const [dx, dy] = smooth(key, [kf * F[0], kf * F[1]]), m = Math.hypot(dx, dy);
    if (!m) return;
    const r = Math.max(10, radius(c.q) * P.cam.scale) / P.cam.scale, ux = dx / m, uy = dy / m;
    const [a, b] = P.S(c.x + ux * r, c.y + uy * r), [e, f] = P.S(c.x + ux * r + dx, c.y + uy * r + dy);
    const tip = arrowS(P.ctx, a, b, e, f, color, { grow, halo: M.bg, ...opts });
    // Etichetta a lato dell'asta, dalla parte "di sopra" dello schermo: due forze opposte sulla stessa retta
    // non si sovrappongono più a metà strada.
    if (tip && label && tip.len > 16) {
      let nx = -tip.uy, ny = tip.ux;
      if (ny > 0 || (Math.abs(ny) < 1e-3 && nx < 0)) { nx = -nx; ny = -ny; }
      const t = Math.max(0.55, 1 - 14 / tip.len), mx = a + (tip.x - a) * t, my = b + (tip.y - b) * t;
      tex(P, mx + nx * 17, my + ny * 17, label, { size: 18, color, halo: M.bg, alpha: grow });
    }
  };
  for (const d of data) {
    // Con una sola altra sorgente la forza singola coincide con la risultante: basta una freccia.
    if (focus && d.list.length > 1) for (const f of d.list) {
      fromEdge(d.c, f.F, `F:${d.c.id}:${f.s.id}`, mixHex(M.force, M.bg, 0.35), { width: 2 }, f.s.type === 'point' ? `\\vec F_{${pIdx(f.s)}${pIdx(d.c)}}` : '');
    }
    fromEdge(d.c, d.R, `F:${d.c.id}`, M.force, { width: 3.2 }, focus ? `\\vec F_{\\mathrm{ris}}` : `\\vec F_{${pIdx(d.c)}}`);
  }
  if (B.spec.show.comp) {
    for (const d of data) drawComponents(P, d, kf, !!focus);
  }
}

// Proiezioni sugli assi x e y: assi locali tratteggiati per la carica, linee di proiezione dalle punte dei vettori
// e frecce delle componenti della risultante (Fx, Fy), che crescono quando si accendono.
function drawComponents(P, d, kf, detail) {
  const { c } = d, ctx = P.ctx, M = A.M, [a, b] = P.S(c.x, c.y), g = rate.smooth(A.p('comp'));
  const R = smooth(`F:${c.id}`, [kf * d.R[0], kf * d.R[1]]).map(v => v / kf);
  const vecs = [...(detail ? d.list.map(f => f.F) : []), R];
  let ext = 40;
  for (const F of vecs) ext = Math.max(ext, Math.abs(kf * F[0]) * P.cam.scale + 24, Math.abs(kf * F[1]) * P.cam.scale + 24);
  ctx.save();
  ctx.globalAlpha = g;
  ctx.strokeStyle = M.muted; ctx.lineWidth = 1.1; ctx.setLineDash([4, 4]);
  ctx.beginPath(); ctx.moveTo(a - ext * g, b); ctx.lineTo(a + ext * g, b); ctx.moveTo(a, b - ext * g); ctx.lineTo(a, b + ext * g); ctx.stroke();
  // Linee di proiezione: dalla punta di ogni vettore, perpendicolari agli assi.
  ctx.setLineDash([2, 4]); ctx.lineWidth = 1.2;
  vecs.forEach((F, i) => {
    const last = i === vecs.length - 1, [tx, ty] = P.S(c.x + kf * F[0], c.y + kf * F[1]);
    ctx.strokeStyle = M.force; ctx.globalAlpha = g * (last ? 0.75 : 0.4);
    ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(tx, ty + (b - ty) * g); ctx.moveTo(tx, ty); ctx.lineTo(tx + (a - tx) * g, ty); ctx.stroke();
  });
  ctx.restore();
  if (g > 0.05) {
    tex(P, a + ext * g + 9, b, 'x', { size: 15, color: M.muted, align: 'left', halo: M.bg, alpha: g });
    tex(P, a, b - ext * g - 10, 'y', { size: 15, color: M.muted, halo: M.bg, alpha: g });
  }
  const [ex] = P.S(c.x + kf * R[0], c.y), [, ey] = P.S(c.x, c.y + kf * R[1]), n = pIdx(c);
  const tx = arrowS(ctx, a, b, ex, b, M.fx, { width: 2.6, tip: 11, grow: g, halo: M.bg });
  const ty = arrowS(ctx, a, b, a, ey, M.fy, { width: 2.6, tip: 11, grow: g, halo: M.bg });
  if (tx && tx.len > 14) tex(P, tx.x + tx.ux * 22, b + 14, `F_{${n}x}`, { size: 15, color: M.fx, halo: M.bg, alpha: g });
  if (ty && ty.len > 14) tex(P, a - 22, ty.y + ty.uy * 14, `F_{${n}y}`, { size: 15, color: M.fy, halo: M.bg, alpha: g });
}

// Carica selezionata (diversa da q₁): segmento da q₁ e angolo θ rispetto all'asse x.
function drawPolar(P) {
  const s = srcOf(B.sel), ref = refCharge();
  if (B.mine || s?.type !== 'point' || !ref || s === ref) return;   // in lezione niente angolo: conta la distanza
  const r = Math.hypot(s.x - ref.x, s.y - ref.y), th = Math.atan2(s.y - ref.y, s.x - ref.x);
  P.line([[ref.x, ref.y], [s.x, s.y]], { color: 'handle', width: 1.5, dash: [6, 5], alpha: 0.8 });
  P.line([[ref.x, ref.y], [ref.x + Math.max(r * 0.6, 0.06), ref.y]], { color: 'muted', width: 1.2, dash: [3, 4] });
  const R = clamp(r * P.cam.scale * 0.35, 22, 60);
  P.arc(ref.x, ref.y, R, Math.min(0, th), Math.max(0, th), { color: 'handle', width: 1.6 });
  { const m = th / 2, [ra, rb] = P.S(ref.x, ref.y); tex(P, ra + Math.cos(m) * (R + 18), rb - Math.sin(m) * (R + 18), `\\theta = ${fmt(th / deg, 0)}°`, { size: 15, color: A.M.sel, halo: A.M.bg }); }
  if (nearest(s)?.t === ref) return;   // la distanza la scrive già la parentesi graffa (drawPairNote)
  const [mx, my] = P.S((ref.x + s.x) / 2, (ref.y + s.y) / 2), nx = -Math.sin(th), ny = -Math.cos(th);
  tex(P, mx + nx * 16, my + ny * 16, `r = ${uq('cm', r * 100, 1)}`, { size: 15, color: A.M.sel, halo: A.M.bg });
}

function drawProbe(P) {
  const { x, y } = B.spec.probe, [ex, ey] = fieldAt(x, y), m = Math.hypot(ex, ey), M = A.M, g = rate.smooth(A.p('probe'));
  const [a, b] = P.S(x, y), ctx = P.ctx;
  if (m > 0) {
    const [ux, uy] = smooth('E', [ex / m, ey / m]), L = PROBE_LEN * P.cam.scale;
    arrowS(ctx, a, b, a + ux * L, b - uy * L, M.field, { width: 3, grow: g, halo: M.bg });
  }
  ctx.save();
  ctx.globalAlpha = Math.min(1, g * 2); ctx.strokeStyle = M.field; ctx.lineWidth = 1.8;
  ctx.beginPath(); ctx.arc(a, b, 8, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(a - 13, b); ctx.lineTo(a - 4, b); ctx.moveTo(a + 4, b); ctx.lineTo(a + 13, b);
  ctx.moveTo(a, b - 13); ctx.lineTo(a, b - 4); ctx.moveTo(a, b + 4); ctx.lineTo(a, b + 13); ctx.stroke();
  ctx.restore();
  // L'etichetta sta dalla parte opposta alla freccia, per non coprirla. Il valore scorre fino a quello vero.
  const shown = smooth('Emag', [m])[0], lx = m > 0 ? -ex / m : 0, ly = m > 0 ? ey / m : 1;
  const label = `|\\vec E| = ${sciTeX(shown)}\\ \\mathrm{N/C}`, w = texWidth(P, label, 16);
  const align = lx > 0.3 ? 'left' : lx < -0.3 ? 'right' : 'center';
  // Resta dentro l'area libera (non sotto l'ispettore o la barra a sinistra).
  const pad = P.cam.padFn?.() ?? { left: 10, right: 10 }, x0 = pad.left + 6, x1 = P.cam.w - pad.right - 6;
  let lxS = a + lx * 24, left = align === 'left' ? lxS : align === 'right' ? lxS - w : lxS - w / 2;
  left = Math.min(Math.max(left, x0), x1 - w);
  tex(P, left, b + ly * 24 + (Math.abs(ly) > 0.5 ? Math.sign(ly) * 6 : 0), label, { size: 16, color: M.field, halo: M.bg, align: 'left', alpha: g });
}

/* ---------------- Numeri ---------------- */

// Notazione scientifica italiana: 452000 → "4,52·10⁵" (testo) o "4{,}52\cdot 10^{5}" (LaTeX).
function sciParts(v) {
  if (v === 0 || !Number.isFinite(v)) return [0, 0];
  const e = Math.floor(Math.log10(Math.abs(v)));
  return Math.abs(e) <= 2 ? [v, 0] : [v / 10 ** e, e];
}
const SUP = { '-': '⁻', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };
function sciText(v, d = 2) { const [m, e] = sciParts(v); return e ? `${fmt(m, d)}·10${String(e).split('').map(c => SUP[c]).join('')}` : fmt(m, d); }
function sciTex(v, d = 2) { const [m, e] = sciParts(v); return e ? `${tn(m, d)}\\cdot 10^{${e}}` : tn(m, d); }

// Tabella delle componenti: ogni forza con modulo, angolo, Fx e Fy; l'ultima riga è la somma (la risultante).
function compTable(list, R) {
  const n = v => fmt(v, Math.abs(v) < 0.1 ? 4 : 3), ang = F => fmt(Math.atan2(F[1], F[0]) / deg, 0) + '°', C = PAL();
  const row = (name, F) => `<td>${hs(C.force, n(Math.hypot(...F)))}</td><td>${ang(F)}</td><td>${hs(C.fx, n(F[0]))}</td><td>${hs(C.fy, n(F[1]))}</td>`;
  const rows = list.map(f => `<tr><td>${f.s.type === 'point' ? 'da ' + hs(qCol(f.s), nameOf(f.s)) : nameOf(f.s)}</td>${row('', f.F)}</tr>`).join('');
  return `<table class="ftable"><tr><td></td><td>${hs(C.force, 'F (N)')}</td><td>θ</td><td>${hs(C.fx, 'Fx (N)')}</td><td>${hs(C.fy, 'Fy (N)')}</td></tr>${rows}`
    + `<tr class="sum"><td>Risultante</td>${row('', R)}</tr></table>`;
}

/* ---------------- Interazione ---------------- */

function hit(wx, wy, tol) {
  const P = B.spec.probe;
  if (B.spec.show.probe && Math.hypot(wx - P.x, wy - P.y) < tol * 1.6) return { probe: true };
  for (const s of [...B.spec.sources].reverse()) {
    if (s.type === 'point' && Math.hypot(wx - s.x, wy - s.y) < radius(s.q) + tol) return { s };
  }
  for (const s of [...B.spec.sources].reverse()) {
    if (s.type !== 'point' && segDist(wx, wy, ...ends(s)) < tol * 1.2) return { s };
  }
  return null;
}

function select(id) { B.sel = id; B.api.rebuildPanel(); B.api.refresh(); }

function changed() { save(); B.api.refresh(); }

function handlesOf(s) { return s && s.type !== 'point' ? ends(s).map((p, i) => ({ i, x: p[0], y: p[1] })) : []; }

export default {
  id: 'charges',
  title: 'Cariche e campo elettrico',
  subtitle: 'Coulomb, linee di campo, barre e lastre cariche',
  panelTitle: 'Cariche',
  axes: true,
  noSim: true,
  keepPanels: ['formulas'],
  params: [],
  graphs: [],

  mount(api) {
    B.api = api;
    B.spec ??= store.get('charges.scene', null) ?? PRESETS[1].make();
    B.spec.show.comp ??= false;
    B.hist ??= new SceneHistory(() => B.spec, sc => {
      B.spec = sc; B.sel = null; B.tool = 'select';
      resetWaveHist();
      store.set('charges.scene', sc);
      B.api.rebuildPanel(); B.api.refresh();
    }, () => B.api.recordChange());
    B.tool = 'select';
    A.frame = 0;
    resetWaveHist();
    // Il motore 3D si prepara a scena ferma: la prima accensione della vista 3D resta fluida.
    clearTimeout(B.warm);
    B.warm = setTimeout(() => m3.warm3d(), 1500);
  },
  unmount() { B.tool = 'select'; clearTimeout(B.warm); resetWaveHist(); },
  get history() { return B.mine ? null : B.hist; },
  // In lezione la scena di chi guarda sta da parte (B.mine): non si salva e non entra nella cronologia.
  lessonScene: {
    begin() { B.mine = B.spec; },
    enter(step) {
      const s = newSpec();
      Object.assign(s.show, { flow: true, show3d: false }, step.show);
      for (const o of step.sources) add(s, { ...o });
      if (step.probe) s.probe = { x: step.probe[0], y: step.probe[1] };
      B.quiet = !!step.quiet; B.spheres = step.spheres ?? null;   // senza distanza e legge sulla scena; sfere in 3D
      B.spec = s; B.sel = step.sel ?? null; B.tool = 'select'; B.moves = step.goal?.move ?? null;
      resetWaveHist(); B.api.rebuildPanel();
    },
    end() {
      B.spec = B.mine; B.mine = null; B.moves = null; B.spheres = null; B.quiet = false; B.sel = null; B.tool = 'select';
      resetWaveHist(); B.api.rebuildPanel();
    },
  },
  // Per «Copia link»: la scena, la sua versione ripulita se arriva da un indirizzo, e come si apre.
  sharedScene: {
    get: () => B.mine ?? B.spec,
    clean(raw) {
      const base = newSpec(), spec = conform(raw, { ...base, show: { ...base.show, flow: true, show3d: false } });
      const MODEL = { point: { q: 1 }, rod: { Q: 1, L: 0.5, angle: 0 }, plate: { sigma: 1, L: 1, angle: 0 } };
      spec.sources = conformList(raw.sources, s => Object.hasOwn(MODEL, s?.type) && { type: s.type, ...conform(s, { x: 0, y: 0, ...MODEL[s.type] }, { props: PROPS[s.type] }) });
      spec.next = nextId(spec.sources);
      return spec;
    },
    set(spec) { B.spec = spec; B.sel = null; B.tool = 'select'; resetWaveHist(); B.hist?.record(); B.api.refresh(); B.api.fit(); B.api.rebuildPanel(); },
  },
  debugState: () => B,   // solo per le verifiche (window.fisica.app.exp.debugState())

  selectionBar() {
    const s = srcOf(B.sel);
    if (!s || B.drag || B.mine || B.tool !== 'select') return null;
    let x = s.x, top = s.type === 'point' ? s.y + radius(s.q) : Math.max(...ends(s).map(p => p[1]));
    if (B.is3 && B.V) {
      // In vista 3D la barretta sta sopra l'oggetto visto dalla camera (coordinate proiettate).
      const sc = B.api.cam.scale, pr = s.type === 'point' ? [B.V.p(s.x, s.y, 0)] : ends(s).map(p => B.V.p(p[0], p[1], 0));
      x = pr.reduce((a, p) => a + p[0], 0) / pr.length;
      top = Math.max(...pr.map(p => p[1])) + (s.type === 'point' ? Math.max(10, radius(s.q) * sc) / sc : 0);
    }
    const key = s.type === 'point' ? 'q' : s.type === 'rod' ? 'Q' : 'sigma';
    return {
      key: s.id, x, y: top,
      actions: [
        { label: 'Duplica', run: () => { const c = add(B.spec, { ...structuredClone(s), x: snap(s.x + 0.1) }); select(c.id); save(); } },
        { label: '± Segno', run: () => { s[key] = -s[key]; changed(); B.api.rebuildPanel(); } },
        { label: 'Elimina', danger: true, run: () => { B.spec.sources = B.spec.sources.filter(o => o !== s); B.sel = null; changed(); B.api.rebuildPanel(); } },
      ],
    };
  },

  init: () => ({ t: 0 }),
  step() {},
  done: () => true,
  sample: s => ({ t: s.t }),

  view() {
    if (!B.spec.sources.length) return { xmin: -0.5, xmax: 0.5, ymin: -0.35, ymax: 0.35 };
    const [x0, y0, x1, y1] = bounds(0.22);
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, w = Math.max(x1 - x0, 0.8), h = Math.max(y1 - y0, 0.55);
    return { xmin: cx - w / 2, xmax: cx + w / 2, ymin: cy - h / 2, ymax: cy + h / 2 };
  },

  drawBackground(ctx, cam, c) {
    A.M = palette(c);
    paintBg(ctx, cam, B.k3 ?? 0);
  },

  // Rotazione della camera con il dito o il mouse sullo spazio vuoto (solo in vista 3D).
  orbit(dx, dy) { return orbit3d('charges', !!B.spec?.show.show3d, dx, dy); },

  draw(P0, s, p, ui) {
    const still = !!ui?.snapshot;
    A.still = still; A.rm = reducedMotion();   // istantanea / "riduci movimento": niente transizioni
    if (!still) {
      const now = performance.now() / 1000;
      A.dt = Math.min(0.1, now - (A.last || now)); A.last = A.now = now; A.frame++;
    }
    recordWave();
    const M = A.M = palette(P0.c);
    // Painter con i colori del kit Manim (aloni del colore di fondo, maniglie e guide nel blu di Manim).
    const P = new Painter(P0.ctx, P0.cam, { ...P0.c, bg: M.bg, text: M.text, muted: M.muted, handle: M.sel, acc: M.field });
    if (still) { P.arrow = P0.arrow; P.handle = P0.handle; P.sizeHandle = P0.sizeHandle; }
    const show = B.spec.show;
    if (!still) for (const k of ['F', 'comp', 'probe']) { if (!show[k]) A.on[k] = null; else if (A.on[k] == null) A.on[k] = A.now; }
    RL.tick(still);
    // Vista 3D: la camera gira attorno al piano delle cariche (transizione morbida, come move_camera di Manim).
    const S3 = { P, snap: still, still: still || A.rm, R: { now: A.now, dt: A.dt, frame: A.frame } };
    const V = camera3d(S3, 'charges', !!show.show3d, 24 * deg, -32 * deg, { up: 'y' }), k3 = V.k ?? 0;
    if (!still) { B.V = V; B.is3 = k3 > 0.001; B.k3 = k3; }
    // Lo sfondo è stato dipinto con la camera del fotogramma precedente: se nel frattempo è cambiata vista, si rifà.
    if (still || (k3 > 0.001) !== (B.bgK > 0.001)) paintBg(P.ctx, P.cam, k3, still);
    if (k3 > 0.001) { draw3D(P, V, ui); return; }
    if (show.lines) { const base = fieldLines(); drawLinesM(P, W.active ? warpLines2(base) : base); }
    if (!ui?.snapshot) drawPlaneAxes(P, M, { unit: 'cm', k: 100 });
    if (show.E) drawFieldVectors(P);
    for (const s of B.spec.sources) if (s.type !== 'point') drawBar(P, s, s.id === B.sel);
    drawPolar(P);
    if (show.F && !A.still) drawForces(P);
    for (const s of B.spec.sources) if (s.type === 'point') drawCharge(P, s, s.id === B.sel);
    if (!A.still) drawPairNote(P);
    for (const h of handlesOf(srcOf(B.sel))) P.sizeHandle(h.x, h.y, B.dragHandle === h.i);
    if (show.probe && !A.still) drawProbe(P);
    if (B.drag) dragGuides(P, { x: B.drag.o.x, y: B.drag.o.y, vx: B.drag.vx, hy: B.drag.hy, text: `x = ${ut('cm', B.drag.o.x * 100, 1)} · y = ${ut('cm', B.drag.o.y * 100, 1)}` });
  },

  // Valore di una puntina dalla scena corrente (vedi pinValue in main.js).
  pinInfo(key) {
    if (!B.spec || key.startsWith('charges.')) return undefined;
    const i = key.lastIndexOf('.'), s = srcOf(key.slice(0, i)), prop = key.slice(i + 1);
    if (!s) return null;
    const ref = refCharge();
    let value = s[prop];
    if (prop === 'r' || prop === 'th') {
      if (!ref || ref === s) return null;
      value = prop === 'r' ? Math.hypot(s.x - ref.x, s.y - ref.y) * 100 : Math.atan2(s.y - ref.y, s.x - ref.x) / deg;
    } else if (prop === 'x' || prop === 'y') value = s[prop] * 100;
    return value == null ? null : { value, name: nameOf(s) };
  },

  formulas() {
    const out = [], spec = B.spec, s = srcOf(B.sel), C = PAL(), Fc = x => ct(C.force, x), Ec = x => ct(C.field, x);
    const kTex = `k = 8{,}99\\cdot 10^{9}\\ \\mathrm{\\tfrac{N\\,m^2}{C^2}}`;
    if (s?.type === 'point') {
      const { list, R } = forcesOn(s);
      out.push({ h: `Forze su ${nameOf(s)} = ${ut('µC', s.q, 1)}` });
      for (const f of list) {
        const F = Math.hypot(...f.F);
        if (f.s.type === 'point') {
          const r = Math.max(Math.hypot(f.s.x - s.x, f.s.y - s.y), 1e-4);
          out.push({ tex: `${Fc(`F_{${pIdx(f.s)}}`)} = k\\dfrac{|${qT(s)}\\,${qT(f.s)}|}{r^2} = ${Fc(`${tn(K * Math.abs(s.q * f.s.q) * MU * MU / (r * r), 3)}\\ \\mathrm{N}`)}` });
          out.push({ tex: `(r = ${uq('cm', r * 100, 1)},\\ ${s.q * f.s.q > 0 ? '\\text{repulsiva}' : '\\text{attrattiva}'})` });
        } else {
          out.push({ tex: `${Fc(`F_{\\text{${nameOf(f.s)}}}`)} = ${qT(s)}\\,${Ec('E')} = ${Fc(`${tn(F, 3)}\\ \\mathrm{N}`)}` });
        }
      }
      if (list.length) {
        out.push({ h: 'Componenti (proiezioni sugli assi)' });
        out.push({ tex: `${ct(C.fx, 'F_x')} = ${Fc('F')}\\cos\\theta \\qquad ${ct(C.fy, 'F_y')} = ${Fc('F')}\\sin\\theta` });
        out.push({ html: compTable(list, R) });
        out.push({ h: 'Risultante (principio di sovrapposizione)' });
        out.push({ tex: `${Fc('\\vec F')} = \\textstyle\\sum ${Fc('\\vec F_i')} = (${ct(C.fx, tn(R[0], 3))},\\ ${ct(C.fy, tn(R[1], 3))})\\ \\mathrm{N}` });
        out.push({ tex: `|${Fc('\\vec F')}| = ${Fc(`${tn(Math.hypot(...R), 3)}\\ \\mathrm{N}`)}\\qquad \\theta = ${tn(Math.atan2(R[1], R[0]) / deg, 0)}^\\circ` });
      }
    } else if (s) {
      out.push({ h: nameOf(s) });
      if (s.type === 'rod') out.push({ tex: `\\lambda = \\dfrac{Q}{L} = ${uq('µC/m', s.Q / s.L, 2)}` });
      else {
        out.push({ tex: `${Ec('E_{\\text{vicino al centro}}')} \\approx \\dfrac{\\sigma}{2\\varepsilon_0} = ${sciTex(Math.abs(s.sigma) * MU / (2 * 8.854e-12))}\\ \\mathrm{N/C}` });
        out.push({ html: '<div class="hint">Due lastre opposte formano un condensatore piano: all\'interno E = σ/ε₀, fuori quasi zero.</div>' });
      }
    }
    if (spec.show.probe) {
      const { x, y } = spec.probe, [ex, ey] = fieldAt(x, y), m = Math.hypot(ex, ey), V = potentialAt(x, y);
      out.push({ h: `Sonda in (${uf('cm', x * 100, 1)} ; ${uf('cm', y * 100, 1)}) ${utn('cm')}` });
      out.push({ tex: `${Ec('\\vec E')} = (${sciTex(ex)},\\ ${sciTex(ey)})\\ \\mathrm{N/C}` });
      out.push({ tex: `|${Ec('\\vec E')}| = ${Ec(`${sciTex(m)}\\ \\mathrm{N/C}`)}\\qquad \\theta = ${tn(Math.atan2(ey, ex) / deg, 0)}^\\circ` });
      if (V != null) out.push({ tex: `V = \\textstyle\\sum k\\dfrac{q_i}{r_i} = ${sciTex(V)}\\ \\mathrm{V}` });
      const pts = spec.sources.filter(o => o.type === 'point');
      if (pts.length && pts.length <= 4) {
        out.push({ h: 'Contributi delle cariche' });
        for (const o of pts) {
          const r = Math.max(Math.hypot(x - o.x, y - o.y), 1e-4);
          out.push({ tex: `${Ec(`E_{${pIdx(o)}}`)} = k\\dfrac{|${qT(o)}|}{r^2} = ${Ec(`${sciTex(K * Math.abs(o.q) * MU / (r * r))}\\ \\mathrm{N/C}`)}` });
          out.push({ tex: `(r = ${uq('cm', r * 100, 1)})` });
        }
      }
    }
    if (!out.length) out.push({ html: '<div class="hint">Tocca una carica per vedere le forze che agiscono su di essa, oppure attiva la sonda per misurare il campo.</div>' });
    out.push({ h: 'Costante' }, { tex: kTex });
    return out;
  },

  buildPanel(body, api) {
    body.innerHTML = '';
    api.setRail(B.mine ? [] : [{ title: 'Sorgenti', items: TOOLS }], B.tool, (t, force) => { B.tool = !force && B.tool === t && t !== 'select' ? 'select' : t; api.rebuildPanel(); });
    if (B.tool !== 'select') body.appendChild(el('div', 'hint', 'Tocca la scena per aggiungere.'));

    const s = srcOf(B.sel);
    if (s) {
      body.append(el('div', 'sel-title', `<span class="dot"></span>${nameOf(s)}`));
      for (const def of PROPS[s.type]) {
        body.appendChild(api.control({ ...def, pinLabel: `${nameOf(s)} · ${def.label}` }, () => s[def.key], v => { s[def.key] = v; changed(); }, `${s.id}.${def.key}`));
      }
      const posBox = api.section(body, 'Posizione', 'c.pos', true);
      const ref = refCharge();
      if (s.type === 'point' && ref && ref !== s) {
        // Coordinate polari rispetto a q₁: distanza r e angolo θ dall'asse x (positivo in senso antiorario).
        const polar = () => ({ r: Math.hypot(s.x - ref.x, s.y - ref.y), th: Math.atan2(s.y - ref.y, s.x - ref.x) / deg });
        const place = (r, th) => { s.x = ref.x + r * Math.cos(th * deg); s.y = ref.y + r * Math.sin(th * deg); changed(); };
        posBox.appendChild(el('div', 'hint', `Rispetto a ${nameOf(ref)}: distanza r e angolo θ misurato dall'asse x.`));
        posBox.appendChild(api.control({ key: 'r', label: `Distanza da ${nameOf(ref)}`, pinLabel: `${nameOf(s)} · distanza da ${nameOf(ref)}`, unit: 'cm', min: 1, max: 80, step: 0.5, hardMin: 0.5 },
          () => polar().r * 100, v => place(v / 100, polar().th), `${s.id}.r`));
        posBox.appendChild(api.control({ key: 'th', label: 'Angolo θ', pinLabel: `${nameOf(s)} · angolo θ`, unit: '°', min: -180, max: 180, step: 1, hardMin: -360, hardMax: 360 },
          () => polar().th, v => place(polar().r, v), `${s.id}.th`));
      } else {
        for (const [k, label] of [['x', 'Posizione x'], ['y', 'Posizione y']]) {
          posBox.appendChild(api.control({ key: k, label, pinLabel: `${nameOf(s)} · ${k}`, unit: 'cm', min: -100, max: 100, step: 0.5, hardMin: -1000, hardMax: 1000 },
            () => s[k] * 100, v => { s[k] = v / 100; changed(); }, `${s.id}.${k}`));
        }
      }
      const row = el('div', 'btn-row'), del = el('button', 'btn danger', 'Elimina'), des = el('button', 'btn', 'Deseleziona');
      del.onclick = () => { B.spec.sources = B.spec.sources.filter(o => o !== s); B.sel = null; changed(); api.rebuildPanel(); };
      des.onclick = () => select(null);
      row.append(del, des);
      body.appendChild(row);
      return;
    }

    if (B.tool === 'select') body.appendChild(el('div', 'hint', 'Aggiungi cariche dalla barra a sinistra; trascinale col dito o con la Pencil. Toccane una per vederne forze, valore e posizione.'));
    const top = el('div', 'btn-row scene-actions');
    const wipe = el('button', 'btn danger', 'Svuota la scena');
    wipe.disabled = !B.spec.sources.length;
    wipe.onclick = () => { B.spec = { ...newSpec(), show: B.spec.show }; B.sel = null; changed(); api.rebuildPanel(); };
    const fitB = el('button', 'btn', 'Inquadra');
    fitB.onclick = () => api.fit();
    top.append(wipe, fitB);
    body.appendChild(top);
    if (B.spec.sources.length) {
      const inScene = api.section(body, 'In scena', 'c.list', true);
      const list = el('div', 'chips');
      for (const o of B.spec.sources) {
        const v = o.type === 'point' ? `${ut('µC', o.q, 1)}` : o.type === 'rod' ? `${ut('µC', o.Q, 1)}` : `${ut('µC/m²', o.sigma, 1)}`;
        const b = el('button', '', `${nameOf(o)} · ${v}`);
        b.onclick = () => select(o.id);
        list.appendChild(b);
      }
      inScene.appendChild(list);
    }
    // Gli interruttori di «Mostra» stanno nella barra sulla scena (toggles), le situazioni tipiche nel cassetto (presets).
  },

  // Interruttori della scena, nella barra in basso a sinistra come negli altri esperimenti.
  toggles() {
    // Linee, forze, componenti (le proiezioni chieste per le tre cariche), vettori E e sonda. «Vista 3D» è dichiarato
    // qui ma main.js lo sposta nel menu «Vista» della barra in alto (scelta del 2026-11-29).
    return [['lines', 'Linee di campo', 'Linee di campo', 'flines'], ['flow', 'Flusso lungo le linee di campo', 'Flusso', 'streamlines'],
      ['F', 'Forze sulle cariche', 'Forze', 'force'],
      ['comp', 'Componenti x e y delle forze', 'Componenti', 'comp'],
      ['show3d', 'Vista 3D: le linee di campo nello spazio', 'Vista 3D', 'cube'],
      ['E', 'Vettori del campo E', 'Vettori E', 'field'], ['probe', 'Sonda', 'Sonda', 'probe']]
      .map(([key, label, short, icon]) => ({ key, label, short, icon, get: () => (key === 'flow' ? B.spec.show.flow !== false : !!B.spec.show[key]), set: v => { B.spec.show[key] = v; changed(); } }));
  },

  // Situazioni tipiche nel cassetto ☰, come sotto-voci dell'esperimento.
  get presets() {
    return PRESETS.map(p => ({ label: p.label, apply: api => { B.spec = { ...p.make(), show: B.spec.show }; B.sel = p.sel ?? null; resetWaveHist(); changed(); api.fit(); api.rebuildPanel(); } }));
  },

  pointerDown({ wx, wy, sx, sy, api }) {
    const tol = 12 / api.cam.scale, t = B.tool, d3 = B.is3 && B.V;
    // In vista 3D si lavora sul piano delle cariche (z = 0) visto dalla camera.
    if (d3) [wx, wy] = onPlane(wx, wy);
    if (t !== 'select') {
      wx = snap(wx); wy = snap(wy);
      const s = t === 'plus' ? { type: 'point', x: wx, y: wy, q: 2 }
        : t === 'minus' ? { type: 'point', x: wx, y: wy, q: -2 }
        : t === 'rod' ? { type: 'rod', x: wx, y: wy, Q: 4, L: 0.3, angle: 0 }
        : { type: 'plate', x: wx, y: wy, sigma: 5, L: 0.6, angle: 0 };
      add(B.spec, s);
      B.tool = 'select';
      select(s.id); save();
      return moveGesture(s, wx, wy);
    }
    // Estremi della barra o lastra selezionata: ne cambiano lunghezza e inclinazione.
    const sel = srcOf(B.sel);
    for (const h of handlesOf(sel)) {
      const near = d3 ? Math.hypot(...api.cam.toScreen(...B.V.p(h.x, h.y, 0)).map((v, i) => v - [sx, sy][i])) < 24 : Math.hypot(wx - h.x, wy - h.y) < tol * 2;
      if (near) {
        const other = ends(sel)[1 - h.i];
        B.dragHandle = h.i;
        return {
          move: ({ wx: x, wy: y }) => {
            [x, y] = onPlane(x, y);
            const dx = (x - other[0]) * (h.i ? 1 : -1), dy = (y - other[1]) * (h.i ? 1 : -1);
            sel.L = clamp(Math.round(Math.hypot(dx, dy) * 100) / 100, 0.05, 2);
            let a = Math.atan2(dy, dx) / deg;
            if (a > 90) a -= 180; if (a < -90) a += 180;
            sel.angle = Math.round(a);
            const e = ends({ ...sel, x: 0, y: 0 });
            sel.x = other[0] - e[1 - h.i][0]; sel.y = other[1] - e[1 - h.i][1];
            B.api.refresh();
          },
          up: () => { B.dragHandle = null; changed(); },
        };
      }
    }
    const h = d3 ? hit3(sx, sy, api.cam) : hit(wx, wy, tol);
    // Spazio vuoto: in 2D si sposta la scena, in 3D (null) il dito fa girare la camera (exp.orbit).
    if (!h) { if (B.sel && !B.mine) select(null); return d3 ? null : { pan: true }; }
    if (B.moves && !B.moves.includes(h.probe ? 'probe' : h.s.id)) return d3 ? null : { pan: true };   // nella prova si muove solo ciò che si chiede
    if (h.probe) return moveGesture(B.spec.probe, wx, wy);
    if (B.sel !== h.s.id && !B.mine) select(h.s.id);
    return moveGesture(h.s, wx, wy);
  },

  cursorAt({ wx, wy, sx, sy, api }) {
    if (B.tool !== 'select') return 'crosshair';
    if (B.is3 && B.V) return hit3(sx, sy, api.cam) ? 'grab' : 'default';
    return hit(wx, wy, 12 / api.cam.scale) ? 'grab' : 'default';
  },

  onKey(e) {
    if (B.mine) return;
    if ((e.key === 'Backspace' || e.key === 'Delete') && B.sel) {
      B.spec.sources = B.spec.sources.filter(o => o.id !== B.sel); B.sel = null; changed(); B.api.rebuildPanel();
    }
  },

  lesson: {
    steps: [
      { title: 'Si spingono a vicenda', sources: [Q(-0.15, 0, 4), Q(0.15, 0, 1)], show: { lines: false, probe: false },
        say: 'Cariche dello stesso segno si respingono, di segno opposto si attraggono. Le due $[force \\text{forze}]$ sono sempre uguali e opposte, anche se qui una carica è quattro volte l’altra.' },
      { title: 'La distanza conta al quadrato', sources: [Q(-0.2, 0, 2), Q(0.2, 0, 2)], sel: 's2', show: { lines: false, probe: false },
        say: 'La legge di Coulomb: $[force F] = k\\,|q_1 q_2| / r^2$. Ora le due cariche sono a 40 cm e si respingono con 0,225 N.',
        goal: { ask: 'Prova tu: avvicina $q_2$ finché la forza diventa quattro volte più grande, 0,9 N.', move: ['s2'],
          test: () => { const [a, b] = B.spec.sources; return Math.abs(Math.hypot(a.x - b.x, a.y - b.y) - 0.2) < 0.008; },
          ok: 'Basta dimezzare la distanza, 20 cm. La distanza è al quadrato: metà distanza, forza quadrupla.' } },
      { title: 'Le forze si sommano', sel: 's3', quiet: true, show: { lines: false, probe: false },
        sources: [Q(-0.17, -0.1, 2), Q(0.17, -0.1, -2), Q(0, 0.14, 1)],
        say: 'Su $q_3$ agiscono due forze: $q_1$ la respinge, $q_2$ la attira. Ognuna si calcola come se l’altra carica non ci fosse, poi si sommano come vettori: $[force \\vec F_{\\mathrm{ris}}]$ è la diagonale.' },
      { title: 'Il campo c’è anche da solo', sources: [Q(0, 0, 2)], probe: [0.2, 0.1],
        say: 'Una carica cambia lo spazio intorno a sé, anche se non c’è niente da spingere. Il $[field \\text{campo}]$ dice quale forza sentirebbe ogni coulomb messo in quel punto: $[field \\vec E] = [force \\vec F]/q$.' },
      { title: 'Leggere le linee', sources: [Q(-0.15, 0, 2), Q(0.15, 0, -2)], probe: [0, 0.12], show: { F: false },
        say: 'Le linee escono dalle cariche positive ed entrano nelle negative. Il $[field \\text{campo}]$ è sempre tangente alla linea, ed è più forte dove le linee sono più fitte.',
        goal: { ask: 'Prova tu: trascina la sonda in un punto dove il campo punta dritto verso sinistra.', move: ['probe'],
          test: () => { const [x, y] = eAt(); return x < 0 && Math.abs(y) < 0.12 * -x; },
          ok: 'Fra le due cariche il campo va a destra. Oltre una delle due, sulla stessa retta, vince la più vicina e il verso si rovescia.' } },
      { title: 'Dove il campo si annulla', sources: [Q(-0.15, 0, 4), Q(0.15, 0, 1)], probe: [0, 0.14], show: { F: false },
        say: 'Anche i campi si sommano come vettori. Fra due cariche positive i due campi sono opposti, e in un punto si cancellano.',
        goal: { ask: 'Prova tu: trascina la sonda nel punto dove il campo è quasi zero.', move: ['probe'],
          test: () => Math.hypot(B.spec.probe.x - 0.05, B.spec.probe.y) < 0.012,
          ok: 'È a 20 cm dalla carica grande e a 10 cm dalla piccola: quattro volte la carica, ma a distanza doppia, dà lo stesso campo.' } },
      { title: 'Un campo uguale ovunque', probe: [0.36, 0], show: { F: false, flow: false },
        sources: [{ type: 'plate', x: 0, y: 0.07, sigma: 5, L: 1.4, angle: 0 }, { type: 'plate', x: 0, y: -0.07, sigma: -5, L: 1.4, angle: 0 }],
        say: 'Fra due lastre cariche, vicine e di segno opposto, le linee sono parallele ed equidistanti: lontano dai bordi il $[field \\text{campo}]$ è lo stesso ovunque, $[field E] = \\sigma/\\varepsilon_0$. È il condensatore piano.',
        goal: { ask: 'Prova tu: porta la sonda dove il campo quasi sparisce.', move: ['probe'],
          test: () => Math.hypot(...eAt()) < 0.15 * 5 * MU / 8.854e-12,
          ok: 'Fuori i campi delle due lastre sono opposti e quasi si cancellano. Dentro hanno lo stesso verso e si sommano.' } },
      { title: 'Perché proprio r²', sources: [Q(0, 0, 2)], spheres: [0.11, 0.22], show: { probe: false, show3d: true },
        say: 'Il disegno era una fetta: le linee riempiono tutto lo spazio. Allontanandosi, le stesse linee attraversano sfere sempre più grandi: a distanza doppia l’area $4\\pi r^2$ è quattro volte tanto. Perciò il $[field \\text{campo}]$ cala come $1/r^2$.' },
    ],
  },

  theory: `
<h2>Cariche e campo elettrico</h2>
<p>La carica elettrica si misura in coulomb (C); in questa simulazione si usano i <b>microcoulomb</b>: 1 µC = 10⁻⁶ C. Cariche dello stesso segno si respingono, di segno opposto si attraggono.</p>

<h3>Legge di Coulomb</h3>
<p>Due cariche puntiformi $q_1$ e $q_2$ a distanza $r$ si scambiano una forza diretta lungo la congiungente, di modulo</p>
$$F = k\\,\\frac{|q_1\\,q_2|}{r^2}$$
$$k = \\frac{1}{4\\pi\\varepsilon_0} = 8{,}99\\cdot 10^{9}\\ \\mathrm{\\frac{N\\,m^2}{C^2}}$$
<p>Le due forze sono uguali e opposte (terza legge della dinamica). Raddoppiando la distanza la forza diventa <b>quattro volte</b> più piccola.</p>

<h3>Principio di sovrapposizione</h3>
<p>Se le cariche sono più di due, la forza su una carica è la <b>somma vettoriale</b> delle forze esercitate da ciascuna delle altre, come se le altre non ci fossero:</p>
$$\\vec F = \\vec F_1 + \\vec F_2 + \\dots$$
<p>Tocca una carica: le frecce tratteggiate sono le singole forze, quella piena è la risultante.</p>

<h3>Sommare le forze con le componenti</h3>
<p>Per sommare vettori non allineati conviene <b>proiettarli sugli assi</b>. Una forza di modulo $F$ che forma l'angolo $\\theta$ con l'asse x ha componenti</p>
$$F_x = F\\cos\\theta \\qquad F_y = F\\sin\\theta$$
<p>Le componenti si sommano come numeri (con il segno): $R_x = \\sum F_{x,i}$, $R_y = \\sum F_{y,i}$. Poi</p>
$$R = \\sqrt{R_x^2 + R_y^2} \\qquad \\tan\\theta_R = \\frac{R_y}{R_x}$$
<p>Attiva <i>Componenti x e y delle forze</i>: le linee punteggiate proiettano ogni forza sugli assi della carica selezionata e la tabella nel pannello Formule riporta $F$, $\\theta$, $F_x$ e $F_y$ di ogni forza e della risultante.</p>
<p>Selezionando una carica puoi anche fissarne la posizione rispetto a $q_1$ con la <b>distanza</b> $r$ e l'<b>angolo</b> $\\theta$: così costruisci triangoli precisi (per esempio equilateri, con angoli di 60°) come negli esercizi.</p>

<h3>Il campo elettrico</h3>
<p>Il campo in un punto è la forza che subirebbe una carica di prova positiva $q_0$, divisa per $q_0$:</p>
$$\\vec E = \\frac{\\vec F}{q_0} \\qquad [E] = \\mathrm{N/C}$$
<p>Per una carica puntiforme $E = k\\,\\dfrac{|q|}{r^2}$, uscente dalle cariche positive ed entrante in quelle negative. Anche i campi si sommano vettorialmente. Una carica $q$ posta in un campo $\\vec E$ subisce la forza $\\vec F = q\\,\\vec E$.</p>
<p>La <b>sonda</b> misura $\\vec E$ nel punto in cui la metti e mostra il contributo di ogni carica.</p>

<h3>Linee di campo</h3>
<ul>
  <li>sono tangenti al campo in ogni punto e orientate come $\\vec E$;</li>
  <li>escono dalle cariche positive ed entrano in quelle negative;</li>
  <li>il loro numero è proporzionale alla carica, e dove sono più fitte il campo è più intenso;</li>
  <li>non si incrociano mai (in ogni punto il campo ha una sola direzione).</li>
</ul>
<p>Nel piano se ne vede solo una fetta. Con la <b>Vista 3D</b> (il cubo nella barra della scena) le cariche restano nel piano xy, ma le linee partono in tutte le direzioni dello spazio: trascina sullo spazio vuoto per girare la camera. Le linee più lontane sono più tenui.</p>

<h3>Distribuzioni uniformi di carica</h3>
<p><b>Barra (filo) carico</b> con densità lineare $\\lambda = Q/L$: vicino a un filo molto lungo il campo è perpendicolare al filo e vale</p>
$$E = \\frac{\\lambda}{2\\pi\\varepsilon_0\\, r}$$
<p>(diminuisce come $1/r$, più lentamente di una carica puntiforme).</p>
<p><b>Lastra (piano) carica</b> con densità superficiale $\\sigma$: il campo è perpendicolare al piano e, lontano dai bordi, <b>non dipende dalla distanza</b>:</p>
$$E = \\frac{\\sigma}{2\\varepsilon_0}$$
<p><b>Condensatore piano</b>: due lastre con cariche opposte $\\pm\\sigma$. All'interno i due campi si sommano, all'esterno si annullano:</p>
$$E_{\\text{interno}} = \\frac{\\sigma}{\\varepsilon_0} \\qquad E_{\\text{esterno}} \\approx 0$$
<p>Nella simulazione si vedono anche gli <i>effetti di bordo</i>: vicino alle estremità le linee si incurvano.</p>

<h3>Il potenziale</h3>
<p>Il potenziale di una carica puntiforme è $V = k\\,q/r$ (scalare, con il segno della carica); più cariche: si sommano i potenziali. La sonda lo mostra quando non ci sono lastre (per un piano infinito non si può prendere lo zero all'infinito).</p>

<h3>Prova con la simulazione</h3>
<ol>
  <li><b>Dipolo</b>: dove è più intenso il campo? Sposta la sonda lungo l'asse e lungo la perpendicolare.</li>
  <li><b>Cariche uguali</b>: trova il punto in cui il campo è nullo. Perché lì non passa nessuna linea?</li>
  <li><b>Tre cariche</b>: la carica in alto è già selezionata. Verifica nella tabella che le componenti della risultante sono la somma delle componenti delle due forze. Poi cambia l'angolo θ (o premi ▸ per animarlo): quando la forza risultante è orizzontale?</li>
  <li><b>Condensatore</b>: sposta la sonda tra le armature: il campo cambia? E fuori?</li>
  <li>Raddoppia la distanza tra due cariche: di quanto cambia la forza?</li>
</ol>

<h3>Esercizi</h3>
<details><summary>1. Due cariche di +3 µC e −2 µC distano 15 cm. Quanto vale la forza tra loro? È attrattiva o repulsiva?</summary>
<p>$F = 8{,}99\\cdot10^9 \\cdot \\dfrac{3\\cdot10^{-6}\\cdot 2\\cdot10^{-6}}{0{,}15^2} \\approx 2{,}40$ N, attrattiva (segni opposti).</p></details>
<details><summary>2. Quanto vale il campo generato da una carica di 2 µC a 20 cm di distanza?</summary>
<p>$E = 8{,}99\\cdot10^9 \\cdot \\dfrac{2\\cdot10^{-6}}{0{,}20^2} \\approx 4{,}5\\cdot10^5$ N/C, diretto in verso uscente dalla carica.</p></details>
<details><summary>3. Due cariche di +2 µC si trovano a 30 cm l'una dall'altra. Dove è nullo il campo?</summary>
<p>Nel punto medio: i due campi hanno lo stesso modulo e versi opposti.</p></details>
<details><summary>4. Le armature di un condensatore piano hanno σ = 5 µC/m². Quanto vale il campo all'interno?</summary>
<p>$E = \\dfrac{\\sigma}{\\varepsilon_0} = \\dfrac{5\\cdot10^{-6}}{8{,}85\\cdot10^{-12}} \\approx 5{,}6\\cdot10^5$ N/C.</p></details>
`,
};

function moveGesture(o, wx0, wy0) {
  const ox = o.x, oy = o.y;
  const others = [[0, 0], ...B.spec.sources.filter(p => p !== o).map(p => [p.x, p.y]), ...(o === B.spec.probe ? [] : [[B.spec.probe.x, B.spec.probe.y]])];
  return {
    move: ({ wx, wy }) => {
      [wx, wy] = onPlane(wx, wy);
      // Movimento 100% libero e continuo a 60 fps durante il trascinamento (niente scatti sugli assi).
      o.x = ox + wx - wx0;
      o.y = oy + wy - wy0;
      B.drag = { o, vx: null, hy: null };
      B.api.refresh();
    },
    up: () => {
      if (o !== B.spec.probe) {
        const al = alignTo(o.x, o.y, others, 6 / B.api.cam.scale);
        o.x = al.vx ?? snap(al.x);
        o.y = al.hy ?? snap(al.y);
      }
      B.drag = null; changed();
    },
    cancel: () => { B.drag = null; },
  };
}

const PRESETS = [
  { label: 'Carica singola', make() { const s = newSpec(); add(s, { type: 'point', x: 0, y: 0, q: 2 }); return s; } },
  { label: 'Dipolo', make() { const s = newSpec(); add(s, { type: 'point', x: -0.15, y: 0, q: 2 }); add(s, { type: 'point', x: 0.15, y: 0, q: -2 }); return s; } },
  { label: 'Cariche uguali', make() { const s = newSpec(); add(s, { type: 'point', x: -0.15, y: 0, q: 2 }); add(s, { type: 'point', x: 0.15, y: 0, q: 2 }); s.probe = { x: 0, y: 0.12 }; return s; } },
  { label: 'Tre cariche', sel: 's3', make() {
    // Triangolo: q₂ a 30 cm da q₁ lungo l'asse x, q₃ a 25 cm da q₁ a 60°. Si vedono le componenti delle forze.
    const s = newSpec(), x0 = -0.15, y0 = -0.1;
    add(s, { type: 'point', x: x0, y: y0, q: 2 }); add(s, { type: 'point', x: x0 + 0.3, y: y0, q: -2 });
    add(s, { type: 'point', x: x0 + 0.25 * Math.cos(60 * deg), y: y0 + 0.25 * Math.sin(60 * deg), q: 1 });
    s.probe = { x: 0.3, y: 0.15 }; s.show.comp = true; s.show.probe = false; return s;
  } },
  { label: 'Condensatore piano', make() { const s = newSpec(); add(s, { type: 'plate', x: 0, y: 0.07, sigma: 5, L: 1.4, angle: 0 }); add(s, { type: 'plate', x: 0, y: -0.07, sigma: -5, L: 1.4, angle: 0 }); s.probe = { x: 0.05, y: 0 }; s.show.F = false; return s; } },
  { label: 'Barra e carica', make() { const s = newSpec(); add(s, { type: 'rod', x: 0, y: -0.1, Q: 6, L: 0.5, angle: 0 }); add(s, { type: 'point', x: 0, y: 0.15, q: -1 }); s.probe = { x: 0.32, y: 0.05 }; return s; } },
];
