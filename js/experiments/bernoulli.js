import { tn, clamp } from '../core/math.js';
import { tex, texBox, smoothPath, arrowS, palette } from '../core/manim.js';
import { uq } from '../core/units.js';
import { Stage, C, brace, dropLines, symVal, rate01, CT } from '../core/annot.js';
import { forceScale } from '../core/forces.js';
import { camera3d, background3d, orbit3d } from '../core/view3d.js';
import { solidScene } from '../core/solid3d.js';
import { pipeScene } from '../core/pipe3d.js';

const stage = new Stage(), back = background3d('bernoulli', { default3d: true, labels: false });
const narrow = () => typeof innerWidth === 'number' && innerWidth <= 680;   // formule sopra la scena, non di fianco
let view3 = null, ink = null;      // ultima camera 3D e palette, per toccare e trascinare a camera girata
const at3 = (p, x, y) => (p.show3d && view3 ? view3.p(x, y, 0) : [x, y]);
// Grandezze accese accanto alle due sezioni; la quota si accende da sola quando h₁ ≠ h₂, cioè quando conta.
const on = new Set(['v1', 'v2', 'p1', 'p2', 'd1', 'd2', 'k1', 'k2']), flip = new Set();
// Durante la dimostrazione, che parla di p, v e h, si vedono anche le quote e lo spazio delle barre va alle formule.
const deriving = () => typeof document !== 'undefined' && document.body.classList.contains('deriving');
const bars = p => p.showBars && !(p.show3d && deriving());
const slope = p => Math.abs(p.h1 - p.h2) > 0.02;
const lit = (p, id) => (id[0] === 'h' ? deriving() || slope(p) !== flip.has(id) : on.has(id));
const toggle = id => { const s = id[0] === 'h' ? flip : on; s.has(id) ? s.delete(id) : s.add(id); };
// Quote del modello: il banco è il livello h = 0 finché il condotto ci sta sopra, poi scende; le barre stanno davanti.
const lowOf = p => Math.min(p.h1 - p.d1 / 2, p.h2 - p.d2 / 2);
const floorOf = p => Math.min(0, lowOf(p) - 0.2);
const barsTop = p => (p.show3d ? floorOf(p) - (narrow() ? 0.82 : 0.55) : Math.min(-0.38, lowOf(p) - 0.38));

const X_MIN = -3.0;
const X_MAX = 3.0;
const X1 = -2.0;        // ascissa sezione 1
const X2 = 2.0;         // ascissa sezione 2
const P_ATM = 101325;   // pressione atmosferica standard (Pa)
const STREAM_ETAS = [-0.72, -0.36, 0, 0.36, 0.72];
const DOTS_PER_LINE = 7;

// Raccordo liscio C¹ tra tratto 1 (x ≤ −1) e tratto 2 (x ≥ +1).
function blend(x) {
  if (x <= -1) return 0;
  if (x >= 1) return 1;
  return 0.5 - 0.5 * Math.cos(Math.PI * (x + 1) / 2);
}

// Stato fluido e geometrico alla coordinata x ∈ [−3, 3].
function stateAt(x, p) {
  const s = blend(x);
  const d = p.d1 + (p.d2 - p.d1) * s;
  const h = p.h1 + (p.h2 - p.h1) * s;
  const r = d / 2;
  const A1 = Math.PI * (p.d1 / 2) ** 2;
  const A = Math.PI * r * r;
  const Q = A1 * p.v1;
  const v = Q / A;
  const p1Pa = p.p1 * 1000;
  const B = p1Pa + 0.5 * p.rho * p.v1 * p.v1 + p.rho * p.g * p.h1;
  const qPa = 0.5 * p.rho * v * v;
  const uPa = p.rho * p.g * h;
  const pPa = B - qPa - uPa;
  const gamma = p.rho * p.g;
  return {
    d, r, h, A, A1, Q, v,
    pPa, pkPa: pPa / 1000,
    qPa, uPa, B,
    z_p: h + pPa / gamma,
    H_tot: B / gamma,
  };
}

// Velocità locale v(x) = v₁ (d₁ / d(x))².
function velAt(x, p) {
  const s = blend(x);
  const d = p.d1 + (p.d2 - p.d1) * s;
  return p.v1 * (p.d1 / d) ** 2;
}

// Tempo stimato di transito della particella campione da x = −3 a x = +3.
let transitCache = { key: '', T: 4 };
function transitTime(p) {
  const key = `${p.d1}|${p.d2}|${p.v1}`;
  if (transitCache.key === key) return transitCache.T;
  const N = 60, dx = (X_MAX - X_MIN) / N;
  let T = 0;
  for (let i = 0; i < N; i++) {
    const xm = X_MIN + (i + 0.5) * dx;
    T += dx / Math.max(0.05, velAt(xm, p));
  }
  transitCache = { key, T };
  return T;
}

// Particelle traccianti. Ognuna ha una fase u ∈ [0, 1): la frazione del tempo di attraversamento già trascorsa. A pari intervalli di
// tempo le ascisse si diradano dove il liquido corre: è la continuità, e resta esatta anche mentre si trascina un cursore.
const LINES = [...STREAM_ETAS.map(() => null), ...Array.from({ length: 5 }, (_, i) => [0.30, i * 1.25664 + 0.3]), ...Array.from({ length: 9 }, (_, i) => [0.58, i * 0.69813]), ...Array.from({ length: 13 }, (_, i) => [0.85, i * 0.48332 + 0.2])];
const TAIL = 0.085, CYCLE = 1 + TAIL;   // la scia dura l'8,5% dell'attraversamento; a u > 1 la testa è già uscita e passa la coda
const tracers = LINES.flatMap((_, row) => Array.from({ length: DOTS_PER_LINE }, (_, k) => ({ row, u: CYCLE * (k + (row * 0.618) % 1) / DOTS_PER_LINE })));
const frac = n => n - Math.floor(n);
const vapour = Array.from({ length: 110 }, (_, i) => ({ u: frac(i * 0.61803), rho: 0.25 + 0.68 * Math.sqrt(frac(i * 0.7548)), phi: 6.2832 * frac(i * 0.5698), r: 0.5 + frac(i * 0.8191) }));
const NX = 240;
let flowTab = { key: '', T: 1, xs: null };
function flow(p) {
  const key = `${p.d1}|${p.d2}|${p.v1}`;
  if (flowTab.key === key) return flowTab;
  const dx = (X_MAX - X_MIN) / NX, ts = [0];
  for (let i = 0; i < NX; i++) ts.push(ts[i] + dx / velAt(X_MIN + (i + 0.5) * dx, p));
  return (flowTab = { key, T: ts[NX], ts });
}
function xAt(F, u) {   // u ∈ [0, 1]
  const t = u * F.T; let a = 0, b = NX;
  while (b - a > 1) { const m = (a + b) >> 1; F.ts[m] <= t ? (a = m) : (b = m); }
  return X_MIN + (a + (t - F.ts[a]) / (F.ts[b] - F.ts[a])) * (X_MAX - X_MIN) / NX;
}
const uAt = (F, x) => { const i = clamp((x - X_MIN) / (X_MAX - X_MIN), 0, 1) * NX, a = Math.min(NX - 1, Math.floor(i)); return (F.ts[a] + (F.ts[a + 1] - F.ts[a]) * (i - a)) / F.T; };
// Tratto in cui la pressione assoluta è sotto zero: lì il liquido bolle.
function boiling(p) {
  let a = null, b = null;
  for (let i = 0; i <= 120; i++) { const x = X_MIN + (X_MAX - X_MIN) * i / 120; if (stateAt(x, p).pPa < -P_ATM) { a ??= x; b = x; } }
  return a != null && b > a ? [a, b] : null;
}
let lastT = 0, phase = 0;
// Il liquido scorre con lo stesso rallentatore dell'elemento campione; a simulazione in pausa si ferma con lui.
function runFlow(st, p, dt, running, ts) {
  const d = st.t - lastT; lastT = st.t;
  const h = Math.abs(d) > 1e-9 ? (Math.abs(d) < 0.5 ? d : 0) : st.t === 0 || st.done ? dt * ts : 0, F = flow(p), cav = boiling(p);
  phase = frac(phase + h / F.T);
  for (const q of tracers) q.u = CYCLE * frac((q.u + h / F.T) / CYCLE);
  if (cav) { const w = Math.max(1e-6, uAt(F, cav[1]) - uAt(F, cav[0])) * F.T; for (const q of vapour) q.u = frac(q.u + h / w); }
  return { F, cav };
}

// Etichetta TeX legata alla crescita della freccia sulla scena.
const GAP = 8;
function tagArrow(P, S, key, a, b, src, color, { side = null, at = 0.65, size = 16 } = {}) {
  if (S.snap) return;
  const g = S.grow('arr:' + key);
  const [x0, y0] = P.S(a[0], a[1]);
  const [x1, y1] = P.S(a[0] + (b[0] - a[0]) * g, a[1] + (b[1] - a[1]) * g);
  const len = Math.hypot(x1 - x0, y1 - y0);
  if (len <= 16) return;
  const ux = (x1 - x0) / len, uy = (y1 - y0) / len;
  const B = texBox(P, src, size), hw = B.w / 2 + 2, hh = (B.bot - B.top) / 2;
  const reach = (dx, dy) => GAP + Math.min(Math.abs(dx) > 1e-6 ? hw / Math.abs(dx) : 1e9, Math.abs(dy) > 1e-6 ? hh / Math.abs(dy) : 1e9);
  let cx, cy;
  if (!side) {
    const k = reach(ux, uy);
    cx = x1 + ux * k; cy = y1 + uy * k;
  } else {
    if (len < 42) at = 1;
    let nx = -uy, ny = ux;
    if (nx * side[0] + ny * side[1] < 0) { nx = -nx; ny = -ny; }
    const k = reach(nx, ny);
    cx = x0 + (x1 - x0) * at + nx * k;
    cy = y0 + (y1 - y0) * at + ny * k;
  }
  tex(P, cx, cy - (B.top + B.bot) / 2, src, { size, color, halo: S.M.bg, alpha: rate01(g) });
}

// Rettangolo arrotondato (in coordinate mondo x0..x1, y0..y1) per barre del trinomio e fluidi.
function fillRectWorld(ctx, P, x0, y0, x1, y1, fill, { stroke = null, width = 1.5, alpha = 1, radius = 0 } = {}) {
  const [ax, ay] = P.S(x0, y1);
  const [bx, by] = P.S(x1, y0);
  const w = bx - ax, h = by - ay;
  if (w < 1 || h < 1) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.beginPath();
  if (radius > 0 && ctx.roundRect) ctx.roundRect(ax, ay, w, h, radius);
  else ctx.rect(ax, ay, w, h);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = width; ctx.stroke(); }
  ctx.restore();
}

// Tubicini: cima comune, un po' sopra il carico totale; oltre 3 m sopra il condotto si tagliano (fuori scala).
function tubesOf(p, s1, sc, V = true) {
  const top = Math.max(p.h1 + p.d1 / 2, p.h2 + p.d2 / 2), cap = top + 3;
  return { cap, top: Math.max(top + 0.55, Math.min(s1.H_tot, cap) + 0.28), r: V ? Math.min(Math.max(0.055, 5 / sc), 0.09) : Math.max(0.08, 11 / sc) };
}

export default {
  id: 'bernoulli',
  title: 'Teorema di Bernoulli',
  subtitle: 'Continuità, effetto Venturi e trinomio invariante',

  params: [
    { key: 'd1', label: 'Diametro sezione 1  d₁', unit: 'm', min: 0.20, max: 1.00, step: 0.02, value: 0.60, refit: true, tune: true },
    { key: 'd2', label: 'Diametro sezione 2  d₂', unit: 'm', min: 0.15, max: 1.00, step: 0.02, value: 0.30, quick: true, short: 'd₂', refit: true, tune: true },
    { key: 'v1', label: 'Velocità in ingresso  v₁', unit: 'm/s', min: 0.2, max: 6.0, step: 0.1, value: 1.2, quick: true, short: 'v₁', tune: true },
    { key: 'h1', label: 'Quota asse tratto 1  h₁', unit: 'm', min: 0.0, max: 2.0, step: 0.05, value: 0.50, refit: true, tune: true },
    { key: 'h2', label: 'Quota asse tratto 2  h₂', unit: 'm', min: 0.0, max: 2.5, step: 0.05, value: 0.50, quick: true, short: 'h₂', refit: true, tune: true },
    { key: 'p1', label: 'Pressione relativa in ingresso  p₁', unit: 'kPa', min: 5, max: 80, step: 1, value: 16, refit: true, tune: true },
    { key: 'rho', label: 'Densità del fluido  ρ', unit: 'kg/m³', min: 500, max: 13600, step: 50, value: 1000, refit: true, tune: true },
    { key: 'g', label: 'Gravità  g', unit: 'm/s²', min: 1, max: 25, step: 0.01, value: 9.81, refit: true, tune: true },
    { key: 'show3d', type: 'toggle', label: 'Vista 3D', value: true, live: true, refit: true },
    { key: 'showPiezo', type: 'toggle', label: 'Piezometri e linea di carico', value: true, live: true, refit: true },
    { key: 'showStream', type: 'toggle', label: 'Linee di corrente e particelle', value: true, live: true },
    { key: 'showBars', type: 'toggle', label: 'Confronto del trinomio (p, ½ρv², ρgh)', value: true, live: true, refit: true },
  ],

  presets: [
    { label: 'Tubo di Venturi orizzontale', values: { h1: 0.5, h2: 0.5, d1: 0.60, d2: 0.30, v1: 1.2, p1: 14, rho: 1000, g: 9.81 } },
    { label: 'Condotto in salita (d₁ = d₂)', values: { h1: 0.3, h2: 1.2, d1: 0.45, d2: 0.45, v1: 1.5, p1: 16, rho: 1000, g: 9.81 } },
    { label: 'Strozzatura in salita', values: { h1: 0.3, h2: 1.0, d1: 0.60, d2: 0.32, v1: 1.1, p1: 16, rho: 1000, g: 9.81 } },
    { label: 'Diffusore (rallenta → p sale)', values: { h1: 0.5, h2: 0.5, d1: 0.30, d2: 0.60, v1: 3.5, p1: 6, rho: 1000, g: 9.81 } },
    { label: 'Depressione / Cavitazione', values: { h1: 0.5, h2: 0.5, d1: 0.65, d2: 0.22, v1: 1.8, p1: 10, rho: 1000, g: 9.81 } },
  ],

  // Schermo largo: la scena sta un po' a sinistra, così i due tubicini restano fra i cursori e le formule.
  view(p) {
    const s1 = stateAt(X1, p);
    const s2 = stateAt(X2, p);
    const pipeTop = Math.max(p.h1 + p.d1 / 2, p.h2 + p.d2 / 2);
    const pipeBot = Math.min(p.h1 - p.d1 / 2, p.h2 - p.d2 / 2);
    const hMaxVis = Math.min(Math.max(s1.H_tot, s1.z_p, s2.z_p), pipeTop + 3.0);
    const ymax = p.showPiezo
      ? Math.max(pipeTop + 1.05, hMaxVis + (p.show3d ? 0.8 : 1.5))   // i menischi restano sotto i cursori e le formule
      : pipeTop + 0.95;
    const barTop = barsTop(p), solid = p.show3d;
    const ymin = bars(p) ? barTop - 1.55 : solid ? floorOf(p) - 0.6 : Math.min(-0.65, pipeBot - 0.65);
    const c = typeof document !== 'undefined' ? document.body.classList : null;
    return { xmin: solid ? (lit(p, 'h1') && !deriving() ? -4.1 : -3.35) : -4.15, xmax: solid ? 3.45 : 4.25, ymin, ymax, room: !narrow() ? (solid ? { right: lit(p, 'h1') ? 160 : 96 } : null) : c && (c.contains('guided') || !c.contains('insp-open')) ? { top: 150 } : null };
  },

  init() {
    return { t: 0, sampleX: X_MIN, done: false };
  },

  step(st, dt, p) {
    if (st.done) return;
    // Integrazione al 2° ordine dell'elemento fluido campione lungo l'asse del condotto.
    const vA = velAt(st.sampleX, p);
    const xm = clamp(st.sampleX + 0.5 * dt * vA, X_MIN, X_MAX);
    st.sampleX += dt * velAt(xm, p);
    st.t += dt;
    if (st.sampleX >= X_MAX || st.t >= 40) {
      st.sampleX = Math.min(st.sampleX, X_MAX);
      st.done = true;
    }
  },

  done: s => s.done,

  timeScale(s, p) {
    // Rallentatore: l'attraversamento dura 7 s con i valori iniziali e meno se il liquido corre di più, ma mai in proporzione.
    return clamp(Math.sqrt(2.5 * transitTime(p)) / 7, 0.1, 1);
  },

  sample(s, p) {
    const cur = stateAt(clamp(s.sampleX, X_MIN, X_MAX), p);
    return {
      t: s.t,
      v: cur.v,
      p: cur.pkPa,
      pkPa: cur.pkPa,
      qkPa: cur.qPa / 1000,
      ukPa: cur.uPa / 1000,
      BkPa: cur.B / 1000,
    };
  },

  graphs: [
    { title: 'Velocità', series: [{ key: 'v', label: 'v (m/s)', color: 'vel' }] },
    { title: 'Pressione relativa', series: [{ key: 'p', label: 'p (kPa)', color: 'friction' }] },
    {
      title: 'Trinomio di Bernoulli',
      series: [
        { key: 'pkPa', label: 'p (kPa)', color: 'friction' },
        { key: 'qkPa', label: '½ρv² (kPa)', color: 'vel' },
        { key: 'ukPa', label: 'ρgh (kPa)', color: 'normal' },
        { key: 'BkPa', label: 'B tot (kPa)', color: 'tension', dash: [5, 4] },
      ],
    },
  ],

  handles(s, p) {
    return [['d2', X2, p.h2 + p.d2 / 2], ['h2', 2.45, p.h2], ['d1', X1, p.h1 + p.d1 / 2], ['h1', -2.45, p.h1]]
      .map(([id, a, b]) => { const [x, y] = at3(p, a, b); return { id, x, y }; });
  },

  // Le due sezioni: toccandole compaiono i simboli delle loro grandezze.
  bodies(s, p, { scale }) {
    const top = tubesOf(p, stateAt(X1, p), scale).top;
    return [[1, X1, p.h1, p.d1], [2, X2, p.h2, p.d2]].map(([i, X, h, d]) => {
      const [x, y] = at3(p, X, h), pick = (k, tex, c) => ({ id: k + i, tex, color: c === 'text' ? ink?.text : ink?.vec[c], on: lit(p, k + i), run: () => toggle(k + i) });
      return { key: 'sec' + i, title: `\\text{la sezione ${i}}`, x, y, rPx: Math.max(16, d / 2 * scale), noRing: true, noResize: true, color: 'vel', params: ['d' + i, 'h' + i], a: [0, 0], v: [0, 0],
        pickAt: [narrow() ? 0 : i === 1 ? 40 : -75, -(at3(p, X, top)[1] - y) * scale - 42],   // sopra i tubicini, dove la scena è libera
        picks: [pick('v', `v_${i}`, 'vel'), pick('p', `p_${i}`, 'friction'), pick('d', `d_${i}`, 'text'), pick('h', `h_${i}`, 'normal')] };
    });
  },

  drag(id, wx, wy, p) {
    if (p.show3d && view3) [wx, wy] = view3.unproject(wx, wy, 0);
    if (id === 'd2') p.d2 = clamp(Math.round((wy - p.h2) * 2 * 50) / 50, 0.15, 1.00);
    if (id === 'd1') p.d1 = clamp(Math.round((wy - p.h1) * 2 * 50) / 50, 0.20, 1.00);
    if (id === 'h2') p.h2 = clamp(Math.round(wy * 20) / 20, 0.0, 2.5);
    if (id === 'h1') p.h1 = clamp(Math.round(wy * 20) / 20, 0.0, 2.0);
  },

  mount() {
    stage.reset();
    lastT = 0;
  },

  drawBackground(ctx, cam, colors) {
    if (ctx.canvas.isConnected) { back(ctx, cam, colors); return; }
    ctx.fillStyle = palette(colors).bg; ctx.fillRect(0, 0, cam.w, cam.h);   // istantanee: disegno piatto su fondo pieno
  },
  orbit(dx, dy, p) { return orbit3d('bernoulli', !!p.show3d, dx, dy); },

  draw(P, st, p, ui) {
    const S = stage.begin(P, ui), M = S.M, ctx = P.ctx;
    const live = !!ui.active || !!ui.api?.running;
    const [d1v, d2v, h1v, h2v, v1v, p1v, rhov, gv] = S.smooth(
      'geom',
      [p.d1, p.d2, p.h1, p.h2, p.v1, p.p1, p.rho, p.g],
      0.12,
      live
    );
    const pv = { ...p, d1: d1v, d2: d2v, h1: h1v, h2: h2v, v1: v1v, p1: p1v, rho: rhov, g: gv };
    const s1 = stateAt(X1, pv);
    const s2 = stateAt(X2, pv);
    const pipeTop = Math.max(h1v + d1v / 2, h2v + d2v / 2);
    const pipeBot = Math.min(h1v - d1v / 2, h2v - d2v / 2);

    const { F, cav } = runFlow(ui.snapshot ? { t: lastT } : st, pv, ui.snapshot || S.still ? 0 : Math.min(0.05, S.R.dt || 0.016), live, this.timeScale(st, p));

    // Vista 3D: il disegno piatto che resta (quote, frecce, formule) si proietta sul piano dell'asse, z = 0.
    const S0 = P.S, sc = P.cam.scale, deg = Math.PI / 180;
    const V3 = S.snap ? null : camera3d(S, 'bernoulli', !!p.show3d, 9 * deg, -15 * deg, { up: 'y' }), V = V3?.tilt() > 0.001 ? V3 : null;
    if (!S.snap) { view3 = V; ink = M; }
    P.flat = S0.bind(P);
    if (V) {
      P.S = (x, y) => P.flat(...V.p(x, y, 0));
      this.solids(pv, s1, s2, st, { F, cav, sc, M, stream: p.showStream, piezo: p.showPiezo, tubes: tubesOf(pv, s1, sc) });
    }

    // 1. Quota di riferimento h = 0.
    if (!V || lit(p, 'h1') || lit(p, 'h2')) P.line([[-3.35, 0], [3.35, 0]], { color: 'muted', width: 1.2, dash: [6, 5], alpha: 0.55 });
    if (!V || lit(p, 'h1') || lit(p, 'h2')) {
      const [lx, ly] = P.S(V ? -3.35 : -3.38, 0);
      tex(P, lx - (V ? 8 : 0), ly + 11, 'h=0', { size: 13, color: M.muted, align: V ? 'right' : 'left', halo: M.bg, alpha: 0.85 });
    }

    // 2. Corpo del condotto (pareti lisce C¹ e riempimento fluido tenue).
    const N = 84;
    const topPts = [], botPts = [], topPx = [], botPx = [];
    for (let i = 0; i <= N; i++) {
      const x = X_MIN + (X_MAX - X_MIN) * (i / N);
      const s = blend(x);
      const h = h1v + (h2v - h1v) * s;
      const r = (d1v + (d2v - d1v) * s) / 2;
      topPts.push([x, h + r]);
      botPts.push([x, h - r]);
      topPx.push(P.S(x, h + r));
      botPx.push(P.S(x, h - r));
    }

    // Interno fluido traslucido.
    if (!V) P.poly([...topPts, ...botPts.slice().reverse()], {
      fill: M.vec.vel,
      alpha: M.dark ? 0.13 : 0.10,
    });

    // 3. Linee di corrente e particelle traccianti.
    if (p.showStream && !V) {
      for (let r = 0; r < STREAM_ETAS.length; r++) {
        const eta = STREAM_ETAS[r], pts = [];
        for (let i = 0; i <= N; i++) {
          const x = X_MIN + (X_MAX - X_MIN) * (i / N);
          const s = blend(x);
          const h = h1v + (h2v - h1v) * s;
          const rad = (d1v + (d2v - d1v) * s) / 2;
          pts.push(P.S(x, h + eta * rad));
        }
        ctx.save();
        ctx.strokeStyle = M.vec.vel;
        ctx.globalAlpha = eta === 0 ? 0.36 : 0.24;
        ctx.lineWidth = eta === 0 ? 1.4 : 1.05;
        if (eta === 0) ctx.setLineDash([5, 5]);
        smoothPath(ctx, pts);
        ctx.stroke();
        ctx.restore();
      }

      // Particelle fluide sulle linee di corrente.
      ctx.save();
      for (const tr of tracers) {
        if (tr.row >= STREAM_ETAS.length) break;   // le altre file servono solo al modello pieno
        if (tr.u > 1) continue;
        const x = xAt(F, tr.u), stTr = stateAt(x, pv);
        const y = stTr.h + STREAM_ETAS[tr.row] * stTr.r;
        const [ax, ay] = P.S(x, y);
        ctx.globalAlpha = M.dark ? 0.82 : 0.85;
        ctx.fillStyle = M.vec.vel;
        ctx.beginPath();
        ctx.arc(ax, ay, 3.1, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Elemento fluido campione (percorre il condotto durante il Play ed è sincronizzato con i grafici).
    if (!V) {
      const sx = clamp(st.sampleX, X_MIN, X_MAX);
      const sc = stateAt(sx, pv);
      const [ax, ay] = P.S(sx, sc.h);
      ctx.save();
      const g = ctx.createRadialGradient(ax, ay, 1, ax, ay, 13);
      g.addColorStop(0, M.vec.acc + (M.dark ? '99' : '66'));
      g.addColorStop(1, M.vec.acc + '00');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(ax, ay, 13, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = M.vec.acc;
      ctx.beginPath(); ctx.arc(ax, ay, 5.2, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = M.dark ? '#0b0b0d' : '#ffffff';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.restore();
    }

    // Pareti superiore e inferiore del condotto (con imbocchi netti alle estremità).
    if (!V) {
    ctx.save();
    ctx.strokeStyle = M.solidEdge;
    ctx.lineWidth = 2.8;
    ctx.lineCap = 'round';
    smoothPath(ctx, topPx); ctx.stroke();
    smoothPath(ctx, botPx); ctx.stroke();
    ctx.lineWidth = 2.0;
    ctx.globalAlpha = 0.7;
    ctx.beginPath();
    ctx.moveTo(...topPx[0]); ctx.lineTo(...botPx[0]);
    ctx.moveTo(...topPx[topPx.length - 1]); ctx.lineTo(...botPx[botPx.length - 1]);
    ctx.stroke();
    ctx.restore();
    }

    // 4. Sezioni di misura 1 e 2 (tratteggio trasversale + etichetta sezione).
    for (const [idx, xSec, sSec] of [[1, X1, s1], [2, X2, s2]]) {
      if (V) {   // sotto il cavalletto: nome della sezione e diametro
        const [sx, sy] = P.flat(...V.p(xSec, floorOf(pv), 0.4));
        tex(P, sx, sy + 17, `\\text{Sez. ${idx}}` + (lit(p, 'd' + idx) ? `\\quad ${symVal(P, 'd_' + idx, uq('m', idx === 1 ? d1v : d2v, 2))}` : ''), { size: 15, color: M.text, halo: M.bg });
        continue;
      }
      P.line([[xSec, sSec.h - sSec.r], [xSec, sSec.h + sSec.r]], { color: 'muted', width: 1.3, dash: [4, 4], alpha: 0.75 });
      const [sx, sy] = P.S(xSec, sSec.h - sSec.r);
      tex(P, sx, sy + 14, `\\text{Sez. ${idx}}`, { size: 13, color: M.muted, halo: M.bg });
    }

    // Frecce delle velocità v₁ e v₂ sulle due sezioni.
    {
      // Stessa scala per le due frecce: velocità quadrupla, freccia quadrupla. Una tacca dice quanto vale.
      if (S.fscale) delete S.fscale.speed;   // la scala dipende solo dalle velocità, non da ciò che si è visto prima
      const fs = forceScale(S, [s1.v, s2.v], { key: 'speed', ticks: !V && narrow() ? 1.7 : 3 }), kv = fs.k / sc;
      for (const [i, xSec, q] of [[1, X1, s1], [2, X2, s2]]) {
        if (!lit(p, 'v' + i)) continue;
        const x0 = xSec - q.v * kv / 2, a = [x0, q.h], b = [x0 + q.v * kv, q.h];   // a cavallo della sezione: resta dentro il condotto
        P.arrow(...a, ...b, { color: 'vel', key: 'v' + i, width: V ? 3.8 : 3.2 });
        const name = `v_${i}=${uq('m/s', q.v, 1)}`;
        if (!V) { tagArrow(P, S, 'v' + i, a, b, name, M.vec.vel, { side: [0, -1], at: 0.7, size: 14 }); continue; }
        if (S.snap) continue;
        const over = i === 2 && lit(p, 'h2') && (narrow() || (q.h - q.r) * sc < 70), [ax, y] = P.S(xSec, q.h + (over ? q.r : -q.r)), w = texBox(P, name, 16).w / 2;   // accanto al cavalletto, o sopra se sotto c'è la quota
        tex(P, ax + (over ? 14 : Math.max(18, 0.24 * sc)) + w, y + (over ? -15 : 15), name, { size: 16, color: M.vec.vel, halo: M.bg, alpha: rate01(S.grow('arr:v' + i)) });
      }
      if (V && !S.snap && V.p(X2, 0)[0] * sc - V.p(X1, 0)[0] * sc > 270) {   // solo se fra i nomi delle due sezioni c'è posto
        const [mx, my] = P.flat(...V.p(0, floorOf(pv), 0.4)), w = fs.u * fs.k, x0 = mx - w / 2 - 22, y = my + 17;
        ctx.save(); ctx.strokeStyle = M.vec.vel; ctx.lineWidth = 1.6; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x0 + w, y);
        for (const x of [x0, x0 + w]) { ctx.moveTo(x, y - 5); ctx.lineTo(x, y + 5); } ctx.stroke(); ctx.restore();
        tex(P, x0 + w + 9, y, uq('m/s', fs.u, fs.u < 1 ? 1 : 0), { size: 13, color: M.muted, align: 'left', halo: M.bg });
      }
    }

    // Quote dei diametri d₁, d₂ alle estremità e delle altezze h₁, h₂ rispetto a h = 0.
    const gb = S.grow('braces', 0.75);
    if (!V && lit(p, 'd1')) brace(P, [-2.88, h1v - d1v / 2], [-2.88, h1v + d1v / 2], symVal(P, 'd_1', uq('m', d1v, 2)),
      { side: 1, gap: 8, size: 14, grow: gb, color: M.text, alpha: 0.85 });
    if (!V && lit(p, 'd2')) brace(P, [2.88, h2v - d2v / 2], [2.88, h2v + d2v / 2], symVal(P, 'd_2', uq('m', d2v, 2)),
      { side: -1, gap: 8, size: 14, grow: gb, color: M.text, alpha: 0.85 });

    for (const [i, h, q] of [[1, h1v, s1], [2, h2v, s2]]) {
      if (h <= 0.14 || !lit(p, 'h' + i)) continue;
      const L = i === 1 ? -1 : 1, X = L * (V ? 3.17 : 2.45);   // nel modello pieno la quota parte dal centro della bocca
      dropLines(P, X, h, { toY: 0, colorY: 'normal', alpha: 0.75 });
      const under = V && i === 2, [hx, hy] = P.S(X, under ? Math.max(0.12, (h - q.r) * 0.4) : h * 0.5);
      tex(P, hx + (under ? -10 : 10 * L), hy, V && deriving() ? 'h_' + i : symVal(P, 'h_' + i, uq('m', h, 2)), { size: V && !narrow() ? 15 : 13, color: M.vec.normal, align: under || i === 1 ? 'right' : 'left', halo: M.bg });
    }

    // 5. Piezometri e linea del carico totale H_tot (in scala 1:1 reale in metri).
    if (p.showPiezo) {
      const { cap: tubeCap, top: tubeTopY, r: halfW } = tubesOf(pv, s1, sc, V);
      const gp = S.grow('piezo', 0.7);

      // Linea orizzontale del carico totale H_tot = B / (ρg), con formula ben sopra la linea.
      if (s1.H_tot <= tubeCap + 0.05) {
        P.line([[V ? -2.2 : -2.45, s1.H_tot], [V ? 2.2 : 2.45, s1.H_tot]], { color: M.vec.tension, width: 1.7, dash: [6, 5], alpha: 0.88 * gp });
        const hLbl = `H_{\\text{tot}}=\\dfrac{B}{\\rho g}=${uq('m', s1.H_tot, 2)}`;
        const hb = texBox(P, hLbl, 14);
        const [hx, hy] = P.S(V && s2.pPa < 0 ? -0.65 : 0, s1.H_tot);   // con p₂ < 0 il centro serve alla scritta della depressione
        tex(P, hx, hy - hb.bot - 7, hLbl,
          { size: 14, color: M.vec.tension, halo: M.bg, alpha: gp });
      } else {
        const hLbl = `H_{\\text{tot}}=${uq('m', s1.H_tot, 2)}\\ (\\text{fuori scala})`;
        const hb = texBox(P, hLbl, 14);
        const [hx, hy] = P.S(0, tubeCap);
        tex(P, hx, hy - hb.bot - 6, hLbl,
          { size: 14, color: M.vec.tension, halo: M.bg, alpha: gp });
      }

      for (const [idx, xSec, sSec] of [[1, X1, s1], [2, X2, s2]]) {
        const yWall = sSec.h + sSec.r;
        const tTop = Math.max(yWall + 0.42, tubeTopY);

        // Tubo piezometrico trasparente collegato al bordo superiore del condotto.
        if (!V) {
          fillRectWorld(ctx, P, xSec - halfW, yWall, xSec + halfW, tTop,
            M.dark ? 'rgba(255,255,255,0.04)' : 'rgba(30,25,18,0.04)', { alpha: gp });
          P.line([[xSec - halfW, yWall], [xSec - halfW, tTop]], { color: M.solidEdge, width: 1.6, alpha: 0.75 * gp });
          P.line([[xSec + halfW, yWall], [xSec + halfW, tTop]], { color: M.solidEdge, width: 1.6, alpha: 0.75 * gp });
        }

        if (sSec.pPa >= 0) {
          const zDraw = Math.min(sSec.z_p, tTop - 0.06);
          if (zDraw > yWall && !V) {
            fillRectWorld(ctx, P, xSec - halfW + 0.008, yWall, xSec + halfW - 0.008, zDraw,
              M.vec.friction, { alpha: 0.42 * gp });
            P.line([[xSec - halfW, zDraw], [xSec + halfW, zDraw]],
              { color: M.vec.friction, width: 2.2, alpha: gp });
          }
          if (sSec.z_p > tTop - 0.06) {
            const [ax, ay0] = P.S(xSec, tTop - 0.02);
            arrowS(ctx, ax, ay0, ax, ay0 - 20, M.vec.friction, { width: 2.2, tip: 9, grow: gp, halo: M.bg });
          }
          // Indicazione dello scarto cinetico v²/(2g) tra menisco piezometrico e linea H_tot.
          const zPx = P.S(xSec, zDraw)[1];
          const hPx = P.S(xSec, Math.min(s1.H_tot, tubeCap))[1];
          if (s1.H_tot <= tubeCap + 0.05 && zDraw < s1.H_tot && (zPx - hPx) > 16 && lit(p, 'k' + idx)) {
            const xOff = idx === 1 ? xSec + halfW + 0.12 : xSec - halfW - 0.12;
            P.line([[xOff, zDraw], [xOff, s1.H_tot]], { color: M.vec.vel, width: 1.6, dash: [3, 3], alpha: 0.85 * gp });
            const [lx, ly] = P.S(xOff, (zDraw + s1.H_tot) / 2);
            tex(P, idx === 1 ? lx + 8 : lx - 8, ly, `\\dfrac{v_${idx}^2}{2g}`,
              { size: 13, color: M.vec.vel, align: idx === 1 ? 'left' : 'right', halo: M.bg, alpha: gp });
          }
          // Valore della pressione accanto al piezometro (sempre abbastanza alto sopra la parete per non toccare v).
          const labelY = Math.min(Math.max(zDraw, yWall + 36 / sc), tTop - 0.12);
          // Sempre a destra del tubo (a sinistra ci sono i cursori) e, per il primo, sotto lo scarto cinetico.
          const mid = V || idx === 1, left = V && idx === 2;   // nel modello pieno le due scritte stanno all'interno: a destra ci sono le formule
          const [px, py0] = P.S(xSec + (left ? -1 : 1) * (halfW + (mid ? 0.12 : 0)), labelY);
          const py = mid && zPx - hPx > 16 && lit(p, 'k' + idx) ? Math.max(py0, (zPx + hPx) / 2 + 30) : Math.max(py0, hPx + 18);
          if (lit(p, 'p' + idx)) tex(P, px + (left ? -10 : 10), py, `p_${idx}=${uq('kPa', sSec.pkPa, 1)}`,
            { size: V && !narrow() ? 16 : 14, color: M.vec.friction, align: left ? 'right' : 'left', halo: M.bg, alpha: gp });
        } else {
          // Depressione (p < 0 relativa): colonna vuota con freccia di suzione nel tubo ed etichette pulite a sinistra.
          const cav = sSec.pPa < -P_ATM;
          if (!V) P.line([[xSec - halfW, yWall], [xSec + halfW, yWall]], { color: M.vec.weight, width: 2.2, alpha: gp });
          const [sxTube, ay0] = P.S(xSec, Math.min(tTop - 0.06, yWall + Math.max(0.45, 36 / sc)));
          const [, ay1] = P.S(xSec, yWall + 0.03);
          if (ay1 - ay0 > 12) {
            arrowS(ctx, sxTube, ay0, sxTube, ay1, M.vec.weight, { width: 2.4, tip: 10, grow: gp, halo: M.bg });
          }
          const labelY = Math.min(tTop - 0.22, yWall + Math.max(0.42, 36 / sc));
          const [tx, ty] = P.S(xSec - halfW, labelY);
          tex(P, tx - 10, ty - 9, `p_${idx}=${uq('kPa', sSec.pkPa, 1)}`,
            { size: 14, color: M.vec.weight, align: 'right', halo: M.bg, alpha: gp });
          tex(P, tx - 10, ty + 10, cav ? '\\text{cavitazione}' : '\\text{depressione}',
            { size: 13, color: M.vec.weight, align: 'right', halo: M.bg, alpha: gp });
        }
      }
    }

    // 6. Confronto visivo del trinomio di Bernoulli (p, ½ρv², ρgh) nelle due sezioni.
    if (bars(p) || (S.snap && p.showBars)) {
      const barTop = barsTop(pv), inPlane = P.S;   // le barre stanno di fronte, sotto le due sezioni
      const cxs = V ? [X1, X2].map(x => V.p(x, floorOf(pv), 0.4)[0]) : [-1.72, 1.72];
      P.S = P.flat;
      const barH = 1.15;
      const barBot = barTop - barH;
      const gBar = S.grow('bars', 0.75);

      const maxPa = Math.max(
        Math.abs(s1.B),
        Math.max(0, s1.pPa) + s1.qPa + s1.uPa,
        Math.max(0, s2.pPa) + s2.qPa + s2.uPa,
        s2.qPa + s2.uPa,
        1000
      );
      const kPa = (barH * 0.92) / maxPa;
      const yB = barBot + Math.max(0, s1.B) * kPa;

      // Linea di base 0 kPa e linea dell'invariante B = cost.
      P.line([[cxs[0] - 0.66, barBot], [cxs[1] + 0.66, barBot]], { color: 'muted', width: 1.2, alpha: 0.65 * gBar });
      P.line([[cxs[0] - 0.66, yB], [cxs[1] + 0.66, yB]], { color: M.vec.tension, width: 1.6, dash: [6, 4], alpha: 0.9 * gBar });
      {
        const bLbl = `B=${uq('kPa', s1.B / 1000, 1)}\\ (\\text{cost})`;
        const bb = texBox(P, bLbl, 13.5);
        const [bx, byLine] = P.S((cxs[0] + cxs[1]) / 2 - (V && s2.pPa < 0 ? 28 / sc : 0), yB);
        const byB = byLine - bb.bot - 6;
        tex(P, bx, byB, bLbl, { size: 13.5, color: M.vec.tension, halo: M.bg, alpha: gBar });

        // Il segno "=" sta tra le due colonne ma non tocca mai la scritta né la linea tratteggiata di B.
        const [, yTopPx] = P.S(0, barTop);
        const [, yBotPx] = P.S(0, barBot);
        let ey = (yTopPx + yBotPx) * 0.5;
        const bTop = byB + bb.top - 6;
        const bBot = byLine + 6;
        if (ey > bTop - 18 && ey < bBot + 18) {
          const candAbove = bTop - 18;
          const candBelow = bBot + 18;
          if (candAbove >= yTopPx + 6) ey = candAbove;
          else if (candBelow <= yBotPx - 12) ey = candBelow;
        }
        tex(P, bx, ey, '=', { size: 22, color: M.muted, halo: M.bg, alpha: gBar });
      }

      const placeStack = (items, minGap = 28) => {
        const sorted = items.map(it => ({ ...it })).sort((a, b) => b.y - a.y);
        for (let i = 1; i < sorted.length; i++) {
          if (sorted[i - 1].y - sorted[i].y < minGap) sorted[i].y = sorted[i - 1].y - minGap;
        }
        return sorted;
      };

      const bw = 0.48;
      for (const [idx, cx, sSec] of [[1, cxs[0], s1], [2, cxs[1], s2]]) {
        const xL = cx - bw / 2, xR = cx + bw / 2;
        const hU = sSec.uPa * kPa * gBar;
        const hQ = sSec.qPa * kPa * gBar;
        const hP = sSec.pPa * kPa * gBar;

        let yCur = barBot;
        if (hU > 0.002) {
          fillRectWorld(ctx, P, xL, yCur, xR, yCur + hU, M.vec.normal, { stroke: M.bg, width: 1, alpha: 0.85 });
          yCur += hU;
        }
        if (hQ > 0.002) {
          fillRectWorld(ctx, P, xL, yCur, xR, yCur + hQ, M.vec.vel, { stroke: M.bg, width: 1, alpha: 0.85 });
          yCur += hQ;
        }

        const posItems = [];
        if (hU * sc >= 13) posItems.push({ y: P.S(0, barBot + hU / 2)[1], lbl: `\\rho g h_${idx}`, col: M.vec.normal });
        if (hQ * sc >= 13) posItems.push({ y: P.S(0, barBot + hU + hQ / 2)[1], lbl: `\\tfrac12\\rho v_${idx}^2`, col: M.vec.vel });

        if (hP >= 0) {
          if (hP > 0.002) {
            fillRectWorld(ctx, P, xL, yCur, xR, yCur + hP, M.vec.friction, { stroke: M.bg, width: 1, alpha: 0.85 });
          }
          if (hP * sc >= 13) posItems.push({ y: P.S(0, yCur + hP / 2)[1], lbl: `p_${idx}`, col: M.vec.friction });

          const sideX = idx === 1 ? xL : xR;
          const align = idx === 1 ? 'right' : 'left';
          const dx = idx === 1 ? -8 : 8;
          const [sx] = P.S(sideX, 0);
          for (const it of placeStack(posItems)) {
            tex(P, sx + dx, it.y, it.lbl, { size: 13, color: it.col, align, halo: M.bg, alpha: gBar });
          }
        } else {
          // Pressione relativa negativa: la colonnina principale resta pura (ρgh + ½ρv²) e a lato una colonnina/freccia
          // rossa scende dall'apice fino alla linea invariante B (= positivo − |p|), senza impastare i colori.
          const yNegBot = yCur + hP;
          const subX0 = idx === 1 ? xL - 0.24 : xR + 0.08;
          const subX1 = subX0 + 0.16;
          const subCx = (subX0 + subX1) / 2;
          const edgeX = idx === 1 ? xL : xR;
          const guideEnd = idx === 1 ? subX0 : subX1;
          P.line([[edgeX, yCur], [guideEnd, yCur]], { color: M.vec.weight, width: 1.2, dash: [3, 3], alpha: 0.7 * gBar });
          fillRectWorld(ctx, P, subX0, Math.min(yNegBot, yCur), subX1, Math.max(yNegBot, yCur),
            M.vec.weight, { stroke: M.vec.weight, width: 1.4, alpha: 0.24 * gBar });
          const [axS, ayTopS] = P.S(subCx, yCur);
          const [, ayBotS] = P.S(subCx, yNegBot);
          if (ayBotS - ayTopS >= 8) {
            arrowS(ctx, axS, ayTopS, axS, ayBotS, M.vec.weight, { width: 2.3, tip: 9, alpha: gBar, halo: M.bg });
          }

          // Etichette su lati opposti: termini positivi sul lato interno, p < 0 sul lato esterno della colonnina rossa.
          const posSideX = idx === 1 ? xR : xL;
          const posAlign = idx === 1 ? 'left' : 'right';
          const posDx = idx === 1 ? 8 : -8;
          const [psx] = P.S(posSideX, 0);
          for (const it of placeStack(posItems)) {
            tex(P, psx + posDx, it.y, it.lbl, { size: 13, color: it.col, align: posAlign, halo: M.bg, alpha: gBar });
          }

          if (Math.abs(hP) * sc >= 8) {
            const negSideX = idx === 1 ? subX0 : subX1;
            const negAlign = idx === 1 ? 'right' : 'left';
            const negDx = idx === 1 ? -8 : 8;
            const [nsx, nsy] = P.S(negSideX, (yCur + yNegBot) * 0.5);
            tex(P, nsx + negDx, nsy, `p_${idx}<0`, { size: 13, color: M.vec.weight, align: negAlign, halo: M.bg, alpha: gBar });
          }
        }

        // Etichetta sezione sotto la barra.
        const [tx, ty] = P.S(cx, barBot);
        tex(P, tx, ty + 14, `\\text{Trinomio sez. ${idx}}`, { size: 13, color: M.text, halo: M.bg, alpha: gBar });
      }
      P.S = inPlane;
    }

    P.S = S0;
    // 7. Maniglie: nel modello pieno si prendono i collari e il condotto, il segno compare solo mentre si trascina.
    for (const h of this.handles(st, pv)) if (!V || ui.active === h.id) P.handle(h.x, h.y, ui.active === h.id);
  },

  // Modello pieno: cavalletti sotto le due sezioni, condotto di vetro, liquido, tubicini.
  solids(p, s1, s2, st, { F, cav, sc, M, stream, piezo, tubes }) {
    const floor = floorOf(p), boxes = [], r1 = p.d1 / 2, r2 = p.d2 / 2;
    for (const [x, q] of [[X1, s1], [X2, s2]]) {
      const top = q.h - q.r - 0.02, foot = 0.06;
      boxes.push({ c: [x, floor + foot / 2, 0], s: [0.42, foot, 0.8], color: 'solid' }, { c: [x, (floor + foot + top) / 2, 0], s: [0.13, top - floor - foot, 0.3], color: 'solid' });
    }
    solidScene({ unit: 0.6, floor, cx: 0, far: 9, boxes, pipe: { r1, r2, h1: p.h1, h2: p.h2, x: X_MAX } });
    const list = !piezo ? [] : [X1, ...(narrow() ? [0.17] : [-0.4, 0.05, 0.5]), X2].map(x => {
      const q = x === X1 ? s1 : x === X2 ? s2 : stateAt(x, p), main = Math.abs(x) > 1, y0 = q.h + q.r * 0.985;
      const level = q.pPa >= 0 ? Math.min(q.z_p, tubes.top - 0.06) : null;
      return { x, y0, y1: Math.max(q.h + q.r + 0.42, main ? tubes.top : Math.min(s1.H_tot - 0.03, (level ?? 0) + 0.22)), level, r: tubes.r * (main ? 1 : 0.62) };
    });
    const trails = []; if (stream) for (const t of tracers) if (LINES[t.row]) trails.push(xAt(F, Math.min(t.u, 1)), ...LINES[t.row], xAt(F, Math.max(t.u - TAIL, 0)));
    const bubbles = [];
    if (cav) { const a = uAt(F, cav[0]), b = uAt(F, cav[1]); for (const q of vapour) bubbles.push(xAt(F, a + (b - a) * q.u), q.rho, q.phi, q.r * Math.min(0.24 * Math.min(r1, r2), Math.max(0.034, 3.2 / sc)) * clamp(q.u * 8, 0.2, 1)); }
    const sx = clamp(st.sampleX, X_MIN, X_MAX);
    pipeScene({ r1, r2, h1: p.h1, h2: p.h2, x: X_MAX, secs: [{ x: X1 }, { x: X2 }], tubes: list, trails, rad: Math.max(0.0085, 1.15 / sc),
      bead: { x: sx, r: Math.min(Math.max(0.055, 6 / sc), 0.6 * stateAt(sx, p).r) }, cav, bubbles: cav ? bubbles : null, phase,
      colors: { liquid: M.dark ? '#1f86c4' : '#3a9fcb', dot: M.dark ? '#bfeaf7' : '#1b6c8e', section: M.text, column: M.vec.friction, bead: M.vec.acc } });
  },

  formulas(st, p) {
    const s1 = stateAt(X1, p);
    const s2 = stateAt(X2, p);
    const sc = stateAt(clamp(st.sampleX, X_MIN, X_MAX), p);
    const Pcol = s => C('friction', s);
    const Vcol = s => C('vel', s);
    const Hcol = s => C('normal', s);
    const Bcol = s => C('tension', s);
    const cav = s2.pPa < -P_ATM;
    const dep = s2.pPa < 0;

    return [
      { h: 'Equazione di continuità' },
      { tex: `A_1=\\pi\\left(\\dfrac{d_1}{2}\\right)^2=${tn(s1.A, 3)}\\ \\mathrm{m^2}\\qquad A_2=${tn(s2.A, 3)}\\ \\mathrm{m^2}` },
      { key: true, tex: `Q=A_1${Vcol('v_1')}=A_2${Vcol('v_2')}=${tn(s1.Q, 3)}\\ \\mathrm{m^3/s}` },
      { tex: `${Vcol('v_2')}=${Vcol('v_1')}\\left(\\dfrac{d_1}{d_2}\\right)^2=${uq('m/s', s2.v, 2)}` },
      { h: 'Teorema di Bernoulli' },
      { key: true, tex: `${Pcol('p_1')}+\\tfrac12\\rho ${Vcol('v_1')}^2+\\rho g ${Hcol('h_1')}=${Pcol('p_2')}+\\tfrac12\\rho ${Vcol('v_2')}^2+\\rho g ${Hcol('h_2')}` },
      { tex: `${Pcol('p_2')}=${uq('kPa', s2.pkPa, 2)}\\qquad ${Bcol('B')}=${uq('kPa', s1.B / 1000, 2)}` },
      cav && { tex: `\\text{Attenzione: cavitazione nel tratto 2 (} p_{\\text{ass}}=${uq('kPa', 101.325 + s2.pkPa, 1)}<0\\text{)}`, cls: 'warn' },
      !cav && dep && { tex: `\\text{Depressione nel tratto 2: } p_2 < 0\\text{ (relativa)}`, cls: 'warn' },
      { h: 'Termini del trinomio (per unità di volume)' },
      { tex: `\\text{Sez. 1: } ${Pcol('p_1')}=${uq('kPa', s1.pkPa, 2)}\\quad \\tfrac12\\rho ${Vcol('v_1')}^2=${uq('kPa', s1.qPa / 1000, 2)}\\quad \\rho g ${Hcol('h_1')}=${uq('kPa', s1.uPa / 1000, 2)}` },
      { tex: `\\text{Sez. 2: } ${Pcol('p_2')}=${uq('kPa', s2.pkPa, 2)}\\quad \\tfrac12\\rho ${Vcol('v_2')}^2=${uq('kPa', s2.qPa / 1000, 2)}\\quad \\rho g ${Hcol('h_2')}=${uq('kPa', s2.uPa / 1000, 2)}` },
      { h: 'Carico idraulico (piezometri)' },
      { tex: `${Bcol('H_{\\text{tot}}')}=\\dfrac{B}{\\rho g}=${uq('m', s1.H_tot, 2)}\\qquad z_{p1}=${uq('m', s1.z_p, 2)}\\qquad z_{p2}=${uq('m', s2.z_p, 2)}` },
      { h: 'Elemento fluido campione' },
      { tex: `t=${uq('s', st.t, 2)}\\quad x=${uq('m', st.sampleX, 2)}\\quad ${Vcol('v')}=${uq('m/s', sc.v, 2)}\\quad ${Pcol('p')}=${uq('kPa', sc.pkPa, 2)}` },
    ].filter(Boolean);
  },

  derivation(p) {
    const yBot = p.show3d ? floorOf(p) - 0.6 : this.view(p).ymin;
    return {
      title: 'Derivazione del teorema di Bernoulli',
      // Sotto il tubo e le barre del trinomio, a tutta larghezza (la camera alza la scena se serve spazio).
      anchor: [0, yBot], side: 'below', rows: 3,
      steps: [
        { tex: 'W_{\\text{press}} = \\Delta K + \\Delta U', note: 'Il lavoro delle forze di pressione varia l’energia meccanica del volumetto ΔV' },
        { tex: '(' + CT('force', 'p_1') + ' - ' + CT('force', 'p_2') + ')\\Delta V = \\tfrac{1}{2}m(' + CT('vel', 'v_2^2') + ' - ' + CT('vel', 'v_1^2') + ') + m g(h_2 - h_1)', note: 'Il lavoro netto delle pressioni alle due estremità vale (p₁ − p₂) ΔV' },
        { tex: '(' + CT('force', 'p_1') + ' - ' + CT('force', 'p_2') + ')\\Delta V = \\rho\\Delta V\\left[\\tfrac{1}{2}(' + CT('vel', 'v_2^2') + ' - ' + CT('vel', 'v_1^2') + ') + g(h_2 - h_1)\\right]', note: 'Sostituiamo la massa del volumetto: m = ρ ΔV' },
        { indicate: '\\Delta V', note: 'Il volume ΔV compare in tutti i termini e si semplifica' },
        { tex: CT('force', 'p_1') + ' - ' + CT('force', 'p_2') + ' = \\tfrac{1}{2}\\rho(' + CT('vel', 'v_2^2') + ' - ' + CT('vel', 'v_1^2') + ') + \\rho g(h_2 - h_1)', note: 'Raccogliamo da una parte la sezione 1 e dall’altra la sezione 2' },
        { tex: CT('force', 'p_1') + ' + \\tfrac{1}{2}\\rho ' + CT('vel', 'v_1^2') + ' + \\rho g h_1 = ' + CT('force', 'p_2') + ' + \\tfrac{1}{2}\\rho ' + CT('vel', 'v_2^2') + ' + \\rho g h_2', note: 'La somma dei tre termini resta uguale lungo tutta la linea di corrente' },
        { tex: CT('force', 'p') + ' + \\tfrac{1}{2}\\rho ' + CT('vel', 'v^2') + ' + \\rho g h = \\text{costante}', note: 'Teorema di Bernoulli (fluido ideale, stazionario e incomprimibile)' },
        { box: CT('force', 'p') + ' + \\tfrac{1}{2}\\rho ' + CT('vel', 'v^2') + ' + \\rho g h = \\text{costante}', note: 'Conservazione dell’energia per unità di volume' },
      ],
    };
  },

  theory: `
<h2>Teorema di Bernoulli</h2>
<p>Consideriamo un <b>fluido ideale</b> (privo di viscosità), <b>incomprimibile</b> (densità $\\rho$ costante) e in <b>moto stazionario</b> (in ogni punto la velocità non cambia nel tempo) lungo un condotto a sezione e quota variabili.</p>

<h3>Portata ed equazione di continuità</h3>
<p>Poiché il fluido non si comprime né si accumula lungo il condotto, in ogni secondo attraversa qualsiasi sezione trasversale lo stesso volume di fluido. La <b>portata volumetrica</b> $Q$ è costante:</p>
$$Q = A_1 v_1 = A_2 v_2 = \\text{costante}$$
<p>Per un tubo circolare di diametro $d$, l'area è $A = \\pi(d/2)^2$, quindi</p>
$$v_2 = v_1\\left(\\frac{d_1}{d_2}\\right)^2$$
<p>Dimezzando il diametro, l'area si riduce a un quarto e la velocità <b>quadruplica</b>: le particelle traccianti si allontanano lungo il tratto stretto proprio perché scorrono più veloci.</p>

<h3>Conservazione dell'energia: il trinomio di Bernoulli</h3>
<p>Il teorema di Bernoulli esprime la conservazione dell'energia meccanica riferita all'unità di volume:</p>
$$p + \\frac{1}{2}\\rho v^2 + \\rho g h = B = \\text{costante}$$
<ul>
  <li>$p$ è la <b>pressione statica</b> (lavoro delle forze di pressione per unità di volume);</li>
  <li>$\\frac{1}{2}\\rho v^2$ è la <b>pressione dinamica</b> (energia cinetica per unità di volume);</li>
  <li>$\\rho g h$ è il <b>termine idrostatico</b> (energia potenziale gravitazionale per unità di volume).</li>
</ul>

<h3>Effetto Venturi</h3>
<p>In un condotto orizzontale ($h_1 = h_2$), dove la sezione si restringe la velocità aumenta: affinché il fluido acceleri entrando nella strozzatura, deve esserci una spinta maggiore alle sue spalle che davanti, cioè $p_1 &gt; p_2$. Perciò <b>dove il fluido corre più veloce, la pressione statica è minore</b>.</p>
<div class="box">La differenza di pressione $p_1 - p_2$ è ciò che accelera il fluido verso la strozzatura: nel tratto stretto la pressione deve quindi essere minore.</div>

<h3>Carico idraulico e piezometri</h3>
<p>Dividendo il trinomio per $\\rho g$ si ottengono grandezze espresse in <b>metri di colonna fluida</b>:</p>
$$H_{\\text{tot}} = h + \\frac{p}{\\rho g} + \\frac{v^2}{2g} = \\text{costante}$$
<p>Nei tubi piezometrici verticali il liquido sale fino alla <b>quota piezometrica</b> $z_p = h + p/(\\rho g)$. La distanza verticale tra il pelo del liquido nel piezometro e la linea orizzontale del carico totale $H_{\\text{tot}}$ misura esattamente l'altezza cinetica $v^2/(2g)$.</p>
<p>Se la strozzatura è molto stretta o la velocità iniziale è alta, la pressione relativa $p_2$ può scendere sotto zero (<b>depressione</b>) e, quando la pressione assoluta scende sotto la tensione di vapore del liquido, si innesca la <b>cavitazione</b> (formazione di bolle di vapore).</p>

<h3>Applicazioni reali</h3>
<ul>
  <li><b>Nebulizzatori e carburatori:</b> un getto veloce d'aria crea una depressione che aspira il liquido dal serbatoio sottostante.</li>
  <li><b>Portanza alare:</b> la diversa velocità dell'aria sopra e sotto il profilo genera una differenza di pressione che contribuisce alla forza verso l'alto.</li>
  <li><b>Stenosi e aneurismi:</b> nei vasi sanguigni un restringimento accelera il flusso e abbassa la pressione sulle pareti (rischio di collasso), mentre una dilatazione rallenta il flusso e fa salire la pressione.</li>
</ul>

<h3>Prova con la simulazione</h3>
<ol>
  <li>Apri il preset <i>Tubo di Venturi orizzontale</i> e dimezza $d_2$ rispetto a $d_1$: verifica che $v_2$ quadruplica e che nei grafici i tre termini di $B$ si scambiano mantenendo costante la somma.</li>
  <li>Con <i>Condotto in salita</i> ($d_1 = d_2$), osserva che $v_1 = v_2$ e la differenza $p_1 - p_2$ coincide esattamente con $\\rho g(h_2 - h_1)$ (legge di Stevino).</li>
  <li>Prova il <i>Diffusore</i>: allargando il tubo il fluido rallenta e la pressione <b>aumenta</b> lungo il moto.</li>
  <li>Prova <i>Depressione / Cavitazione</i> e guarda come nel grafico del trinomio il termine negativo $p_2 &lt; 0$ compensa l'eccesso di energia cinetica per conservare $B$.</li>
</ol>

<h3>Esercizi</h3>
<details><summary>1. Un tubo orizzontale si restringe da $d_1 = 20$ cm a $d_2 = 10$ cm. L'acqua entra a $v_1 = 1{,}5$ m/s. Quanto vale $v_2$?</summary>
<p>$v_2 = v_1(d_1/d_2)^2 = 1{,}5 \\cdot (20/10)^2 = 1{,}5 \\cdot 4 = 6{,}0$ m/s.</p></details>
<details><summary>2. Nel tubo precedente ($\\rho = 1000$ kg/m³), la pressione relativa in ingresso è $p_1 = 30$ kPa. Quanto vale $p_2$ nella strozzatura?</summary>
<p>$p_2 = p_1 + \\tfrac12\\rho(v_1^2 - v_2^2) = 30\\,000 + 500(1{,}5^2 - 6{,}0^2) = 30\\,000 - 16\\,875 \\approx 13{,}1$ kPa.</p></details>
<details><summary>3. Un condotto a sezione costante sale di $\\Delta h = 2{,}0$ m trasportando acqua. Se alla base $p_1 = 40$ kPa, quanto vale la pressione in cima?</summary>
<p>Con sezione costante $v_1 = v_2$, quindi $p_2 = p_1 - \\rho g \\Delta h = 40\\,000 - 1000 \\cdot 9{,}81 \\cdot 2{,}0 \\approx 20{,}4$ kPa.</p></details>
<details><summary>4. Perché una strozzatura troppo stretta può provocare cavitazione nel fluido?</summary>
<p>L'aumento di velocità fa crescere $\\tfrac12\\rho v_2^2$; se supera $B$, la pressione relativa $p_2$ diventa negativa e la pressione assoluta $p_{\\text{atm}} + p_2$ può scendere sotto la tensione di vapore, formando bolle di vapore.</p></details>
`,
};
