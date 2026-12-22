import { deg, tn, clamp } from '../core/math.js';
import { crate } from '../core/shapes.js';
import { fbdHides, tex, texBox, pulleyM, ropeM } from '../core/manim.js';
import { uq } from '../core/units.js';
import { Stage, brace, angleMark, rate01, C as Ccol, symVal, degTeX, CT } from '../core/annot.js';
import { chartBelow, chartRight, chartPxs } from '../core/osc.js';

const stage = new Stage();   // regia: frecce che crescono, graffe, piano che si trasforma, cassa che nasce

const BW = 1.0, BH = 0.6;    // dimensioni del blocco sul piano (m)
const BW2 = 0.64, BH2 = 0.58; // dimensioni della massa appesa m₂ (m)
const RP = 0.34;             // raggio della carrucola in cima al piano (m)
const KF = 0.08;             // frecce delle forze: metri per newton
const KV = 0.35;             // frecce di velocità: metri per (m/s)
const KA = 0.35;             // frecce di accelerazione: metri per (m/s²)

const deriving = () => document.body.classList.contains('deriving');
const guided = () => document.body.classList.contains('guided') && !deriving();
const isForce = p => p.scene === 'force';
const isPulley = p => p.scene === 'pulley';
const isHorizF = p => isForce(p) && p.fDir === 'horiz';

// Etichetta TeX di una freccia (estremi a, b in metri), sempre alla stessa distanza GAP px dal riquadro della scritta.
const GAP = 8;
function tag(P, S, key, a, b, src, color, { side = null, at = 0.6, alpha = 1, size = 17 } = {}) {
  if (S.snap || (color !== S.M.vec.vel && color !== S.M.vec.acc && fbdHides(P, a[0], a[1], ''))) return;
  const g = S.grow('arr:' + key), [x0, y0] = P.S(a[0], a[1]);
  const [x1, y1] = P.S(a[0] + (b[0] - a[0]) * g, a[1] + (b[1] - a[1]) * g), len = Math.hypot(x1 - x0, y1 - y0);
  if (len <= 18) return;
  const ux = (x1 - x0) / len, uy = (y1 - y0) / len, B = texBox(P, src, size), hw = B.w / 2 + 2, hh = (B.bot - B.top) / 2;
  const reach = (dx, dy) => GAP + Math.min(Math.abs(dx) > 1e-6 ? hw / Math.abs(dx) : 1e9, Math.abs(dy) > 1e-6 ? hh / Math.abs(dy) : 1e9);
  let cx, cy;
  if (!side) { const k = reach(ux, uy); cx = x1 + ux * k; cy = y1 + uy * k; }
  else {
    if (len < 44) at = 1;
    let nx = -uy, ny = ux;
    if (nx * side[0] + ny * side[1] < 0) { nx = -nx; ny = -ny; }
    const k = reach(nx, ny);
    cx = x0 + (x1 - x0) * at + nx * k; cy = y0 + (y1 - y0) * at + ny * k;
  }
  tex(P, cx, cy - (B.top + B.bot) / 2, src, { size, color, halo: S.M.bg, alpha: alpha * rate01(g) });
}

// Geometria: vertice in alto T = (0, L sinα); s misura la distanza lungo il piano da T, positiva verso il basso.
function geom(p) {
  const a = p.alpha * deg, c = Math.cos(a), sn = Math.sin(a);
  const T = [0, p.L * sn], B = [p.L * c, 0], d = [c, -sn], n = [sn, c];
  // Carrucola in cima al piano, tangente alla retta del centro del blocco e verticale sul lato sinistro.
  const PC = [T[0] + n[0] * (BH / 2 - RP) - d[0] * 0.25, T[1] + n[1] * (BH / 2 - RP) - d[1] * 0.25];
  const pPlane = [PC[0] + n[0] * RP, PC[1] + n[1] * RP];
  const pHang = [PC[0] - RP, PC[1]];
  const y2Min = BH2 / 2, y2Max = Math.max(y2Min + 0.2, PC[1] - RP - BH2 / 2 - 0.12);
  const y20 = clamp(T[1] * 0.52, y2Min + 0.35, y2Max - 0.25);
  return { a, c, sn, T, B, d, n, PC, pPlane, pHang, y2Min, y2Max, y20 };
}

// Quota attuale della massa appesa m₂ in funzione dello spostamento del blocco m₁.
const y2Of = (st, g) => clamp(g.y20 + (st.s - st.s0), g.y2Min, g.y2Max);

// Durata prevista della corsa (s), per la scala dei tempi dei grafici sulla scena.
let runCache = { key: '', T: 3 };
function runTime(p) {
  const key = [p.scene, p.alpha, p.L, p.m, p.m2, p.F, p.fDir, p.mus, p.muk, p.v0, p.s0, p.g].join('|');
  if (runCache.key === key) return runCache.T;
  const exp = INCLINE, st = exp.init(p), dt = 0.01;
  let n = 0;
  while (!st.done && n < 3000 && !(n > 10 && st.v === 0 && st.a === 0)) { exp.step(st, dt, p); n++; }
  runCache = { key, T: Math.max(2, st.done ? st.t : Math.min(st.t + 1, 30)) };
  return runCache.T;
}

// Dinamica lungo il piano (asse s positivo verso il basso) per tutte e tre le situazioni: libero, forza F, carrucola m₂.
function dynamics(v, p, g) {
  const W = p.m * p.g, Fpar = W * g.sn;
  let Nraw = W * g.c, Fext = 0, Mtot = p.m;
  if (isForce(p)) {
    if (isHorizF(p)) {
      // Forza orizzontale verso sinistra (-x): spinge su lungo il piano (-F cosα lungo +s) e preme contro il piano (+F sinα su N).
      Fext = -p.F * g.c;
      Nraw = W * g.c + p.F * g.sn;
    } else {
      Fext = -p.F;   // forza parallela al piano, positiva verso l'alto (-s)
    }
  } else if (isPulley(p)) {
    Fext = -p.m2 * p.g;
    Mtot = p.m + p.m2;
  }
  const lift = Nraw < 0, N = Math.max(0, Nraw), Fdrive = Fpar + Fext;
  let a, f, regime;
  if (Math.abs(v) < 1e-9) {
    if (Math.abs(Fdrive) <= p.mus * N || Math.abs(Fdrive) <= p.muk * N) {
      a = 0; f = -Fdrive; regime = 'statico';
    } else {
      f = -Math.sign(Fdrive) * p.muk * N;
      a = (Fdrive + f) / Mtot;
      regime = 'dinamico';
    }
  } else {
    f = -Math.sign(v) * p.muk * N;
    a = (Fdrive + f) / Mtot;
    regime = 'dinamico';
  }
  const T = isPulley(p) ? Math.max(0, p.m2 * (p.g + a)) : 0;
  return { a, f, N, T, lift, Fdrive, regime };
}

const INCLINE = {
  id: 'incline',
  title: 'Piano inclinato',
  subtitle: 'Forze, attrito, forza esterna e carrucola con contrappeso',
  gridLabels: p => !p.showTrace && !deriving(),

  params: [
    { key: 'scene', type: 'select', label: 'Situazione', value: 'free', refit: true, options: [
      { value: 'free', label: 'Blocco libero' },
      { value: 'force', label: 'Con forza F' },
      { value: 'pulley', label: 'Con carrucola m₂' },
    ] },
    { key: 'alpha', label: 'Inclinazione α', unit: '°', min: 0, max: 85, step: 1, value: 30, quick: true, tune: true },
    { key: 'L', label: 'Lunghezza del piano L', unit: 'm', min: 2, max: 50, step: 0.5, value: 10, refit: true, quick: true, tune: true },
    { key: 'm', label: 'Massa sul piano m₁', unit: 'kg', min: 0.1, max: 100, step: 0.1, value: 2, tune: true },
    { key: 'm2', showIf: isPulley, label: 'Massa appesa m₂', unit: 'kg', min: 0.1, max: 100, step: 0.1, value: 2.2, tune: true },
    { key: 'F', showIf: isForce, label: 'Forza applicata F (+ su)', unit: 'N', min: -200, max: 200, step: 0.5, value: 20, tune: true },
    { key: 'fDir', showIf: isForce, type: 'select', label: 'Direzione di F', value: 'par', tune: true, options: [
      { value: 'par', label: 'Parallela al piano' },
      { value: 'horiz', label: 'Orizzontale' },
    ] },
    { key: 'mus', label: 'Attrito statico μs', unit: '', min: 0, max: 1.2, step: 0.01, value: 0.5, quick: true, tune: true },
    { key: 'muk', label: 'Attrito dinamico μd', unit: '', min: 0, max: 1.2, step: 0.01, value: 0.3, tune: true },
    { key: 'v0', label: 'Velocità iniziale v₀ (+ giù)', unit: 'm/s', min: -30, max: 30, step: 0.1, value: 0 },
    { key: 's0', label: 'Posizione iniziale s₀', unit: 'm', min: BW / 2, max: 50 - BW / 2, step: 0.1, value: 1.5 },
    { key: 'g', label: 'Gravità g', unit: 'm/s²', min: 1, max: 25, step: 0.01, value: 9.81, tune: true },
    { key: 'showComp', type: 'toggle', label: 'Scomponi il peso', value: true, live: true },
    { key: 'showVel', type: 'toggle', label: 'Vettore velocità', value: true, live: true },
    { key: 'showAcc', type: 'toggle', label: 'Vettore accelerazione', value: false, live: true },
    { key: 'showTrace', type: 'toggle', label: 'Grafici x(t) e y(t) sulla scena', value: false, live: true, refit: true },
  ],

  presets: [
    { label: 'Fermo per attrito', values: { scene: 'free', alpha: 25, m: 2, mus: 0.6, muk: 0.4, v0: 0, s0: 2 } },
    { label: 'Scivola', values: { scene: 'free', alpha: 35, m: 2, mus: 0.5, muk: 0.3, v0: 0, s0: 1.5 } },
    { label: 'Spinto verso l\'alto', values: { scene: 'free', alpha: 30, m: 2, mus: 0.4, muk: 0.25, v0: -6, s0: 8.5 } },
    { label: 'Senza attrito', values: { scene: 'free', alpha: 30, m: 2, mus: 0, muk: 0, v0: 0, s0: 1 } },
    { label: 'Trainato su da forza parallela', values: { scene: 'force', alpha: 30, m: 2, mus: 0.4, muk: 0.25, F: 20, fDir: 'par', v0: 0, s0: 8.5 } },
    { label: 'Forza orizzontale (aumenta N)', values: { scene: 'force', alpha: 35, m: 2, mus: 0.4, muk: 0.25, F: 24, fDir: 'horiz', v0: 0, s0: 6 } },
    { label: 'Carrucola: m₂ trascina su m₁', values: { scene: 'pulley', alpha: 30, L: 10, m: 2, m2: 2.2, mus: 0.35, muk: 0.2, v0: 0, s0: 7 } },
    { label: 'Carrucola: m₁ scende e alza m₂', values: { scene: 'pulley', alpha: 35, L: 10, m: 3, m2: 1.0, mus: 0.25, muk: 0.15, v0: 0, s0: 2.5 } },
  ],

  view(p) {
    const g = geom(p);
    const xmin = isPulley(p) ? -2.0 : -Math.max(0.8, 0.26 * g.B[0]);   // la cima del piano resta a destra dei cursori
    const ymax = Math.max(g.T[1], 3) + (isPulley(p) ? 2.2 : 1.8);
    const w = g.B[0] - xmin + 0.8;
    if (p.showTrace) return { xmin, xmax: g.B[0] + 0.8 + 0.6 * w, ymin: -Math.max(ymax, 0.8 * w), ymax };
    return { xmin, xmax: g.B[0] + 0.8, ymin: guided() ? -0.27 * ymax : -0.6, ymax };   // in lezione la condizione sta sotto il suolo
  },

  follow(st, p) {
    const g = geom(p);
    const cx = g.T[0] + g.d[0] * st.s + g.n[0] * BH / 2;
    const cy = g.T[1] + g.d[1] * st.s + g.n[1] * BH / 2;
    return { mode: 'contain', pts: [[cx, cy]], margin: 0.015, padPx: 4, maxOut: 4 };
  },

  init(p) {
    const g = geom(p), sMin = isPulley(p) ? BW / 2 + 0.35 : BW / 2;
    const s0 = clamp(p.s0, sMin, p.L - BW / 2);
    return {
      t: 0, s: s0, s0, v: p.v0, Q: 0, done: false, ...dynamics(p.v0, p, g),
      tr: [[0, g.d[0] * s0]], trY: [[0, g.T[1] + g.d[1] * s0]],
    };
  },

  step(st, dt, p) {
    const g = geom(p);
    const dyn = dynamics(st.v, p, g);
    const vNew = st.v + dyn.a * dt, vOld = st.v, sOld = st.s;
    let ds;
    if (st.v !== 0 && Math.sign(vNew) !== Math.sign(st.v)) {
      const tStop = -st.v / dyn.a;
      ds = st.v * tStop + 0.5 * dyn.a * tStop * tStop;
      st.v = 0;
    } else {
      ds = (st.v + vNew) / 2 * dt;
      st.v = vNew;
    }
    st.s += ds;
    st.Q += Math.abs(dyn.f * ds) * (dyn.regime === 'dinamico' ? 1 : 0);
    st.t += dt;
    Object.assign(st, dyn);
    const sMin = isPulley(p) ? BW / 2 + 0.35 : BW / 2;
    if (st.s >= p.L - BW / 2) { st.s = p.L - BW / 2; st.done = true; }
    if (st.s <= sMin && st.v < 0) { st.s = sMin; st.done = true; }
    if (isPulley(p)) {
      const y2 = g.y20 + (st.s - st.s0);
      if (y2 <= g.y2Min && st.v < 0) { st.s = st.s0 + (g.y2Min - g.y20); st.done = true; }
      if (y2 >= g.y2Max && st.v > 0) { st.s = st.s0 + (g.y2Max - g.y20); st.done = true; }
    }
    // Fine corsa a metà passo: velocità, calore e tempo si calcolano nell'istante d'arrivo.
    if (st.done && Math.abs(ds) > 1e-12) {
      const r = st.s - sOld, v2 = Math.max(0, vOld * vOld + 2 * dyn.a * r), vEnd = Math.sign(st.v || ds) * Math.sqrt(v2);
      if (dyn.regime === 'dinamico') st.Q += Math.abs(dyn.f) * (Math.abs(r) - Math.abs(ds));
      st.t += (Math.abs(vOld + vEnd) > 1e-9 ? 2 * r / (vOld + vEnd) : dt) - dt;
      st.v = vEnd;
    }
    st.tr?.push([st.t, g.T[0] + g.d[0] * st.s]); st.trY?.push([st.t, g.T[1] + g.d[1] * st.s]);
  },

  retune(st, p) {
    const sMin = isPulley(p) ? BW / 2 + 0.35 : BW / 2;
    st.s = clamp(st.s, sMin, p.L - BW / 2);
    Object.assign(st, dynamics(st.v, p, geom(p)));
  },

  done: s => s.done,

  timeScale(s, p) {
    const g = geom(p), a = Math.abs(dynamics(s.v || 1e-6, p, g).a);
    if (a <= 1e-4) return 1;
    const dist = Math.max(0.5, p.L * 0.5);
    const tEst = Math.sqrt(2 * dist / a);
    return clamp(tEst / (isPulley(p) ? 9.5 : 6.5), isPulley(p) ? 0.18 : 0.3, 1);
  },

  sample(s, p) {
    const g = geom(p), Mtot = isPulley(p) ? p.m + p.m2 : p.m;
    const K = 0.5 * Mtot * s.v * s.v;
    const U = p.m * p.g * (p.L - s.s) * g.sn + (isPulley(p) ? p.m2 * p.g * y2Of(s, g) : 0);
    return { t: s.t, s: s.s, v: s.v, a: s.a, K, U, Q: s.Q, Em: K + U, E: K + U + s.Q };
  },

  graphs: [
    { title: 'Posizione', series: [{ key: 's', label: 's (m)', color: 'vel' }] },
    { title: 'Velocità', series: [{ key: 'v', label: 'v (m/s)', color: 'vel' }, { key: 'a', label: 'a (m/s²)', color: 'acc' }] },
    { title: 'Energia', series: [
      { key: 'K', label: 'K (J)', color: 'vel' }, { key: 'U', label: 'U (J)', color: 'normal' },
      { key: 'Q', label: 'calore Q (J)', color: 'weight' }, { key: 'E', label: 'K+U+Q (J)', color: 'friction', dash: [5, 4] }] },
  ],

  bodies(st, p, { scale, size }) {
    const g = geom(p), k = size('block'), h = BH * k / 2;
    const forces = [
      { name: isPulley(p) ? 'P_1' : 'P', fx: 0, fy: -p.m * p.g, color: 'weight' },
      { name: 'N', fx: st.N * g.n[0], fy: st.N * g.n[1], color: 'normal' },
    ];
    if (Math.abs(st.f) > 1e-9) {
      forces.push({ name: st.regime === 'statico' ? 'f_s' : 'f_d', fx: st.f * g.d[0], fy: st.f * g.d[1], color: 'friction' });
    }
    if (isForce(p) && Math.abs(p.F) > 1e-6) {
      const [fx, fy] = isHorizF(p) ? [-p.F, 0] : [-p.F * g.d[0], -p.F * g.d[1]];
      forces.push({ name: 'F', fx, fy, color: 'applied' });
    }
    if (isPulley(p) && st.T > 1e-6) {
      forces.push({ name: 'T', fx: -st.T * g.d[0], fy: -st.T * g.d[1], color: 'tension' });
    }
    const list = [
      {
        key: 'block', title: isPulley(p) ? '\\text{blocco } m_1' : 'il blocco',
        x: g.T[0] + g.d[0] * st.s + g.n[0] * h,
        y: g.T[1] + g.d[1] * st.s + g.n[1] * h,
        rPx: Math.hypot(BW, BH) * k * scale / 2,
        m: p.m, color: 'weight',
        v: [st.v * g.d[0], st.v * g.d[1]],
        a: [st.a * g.d[0], st.a * g.d[1]],
        forces,
        params: ['m', 'v0', 's0'],
      },
      {
        key: 'plane', title: 'il piano inclinato',
        x: g.B[0] * 0.45, y: g.T[1] * 0.45,
        rPx: 22, noResize: true, noKinematics: true, noRing: true,
        params: ['alpha', 'L', 'mus', 'muk'],
        hit: (wx, wy) => {
          if (wx < -0.25 || wx > g.B[0] + 0.25 || wy < -0.25 || wy > g.T[1] + 0.25) return false;
          const yTop = g.T[1] * (1 - wx / Math.max(0.05, g.B[0]));
          return wy <= yTop + 0.35;
        },
      },
    ];
    if (isPulley(p)) {
      const y2 = y2Of(st, g);
      list.push({
        key: 'hang', title: '\\text{massa } m_2',
        x: g.pHang[0], y: y2,
        rPx: Math.hypot(BW2, BH2) * scale / 2,
        m: p.m2, color: 'tension',
        v: [0, st.v], a: [0, st.a],
        forces: [
          { name: 'P_2', fx: 0, fy: -p.m2 * p.g, color: 'weight' },
          { name: 'T', fx: 0, fy: st.T, color: 'tension' },
        ],
        params: ['m2'],
      });
    }
    return list;
  },

  handles(s, p) {
    const g = geom(p);
    const C = [g.T[0] + g.d[0] * s.s + g.n[0] * BH / 2, g.T[1] + g.d[1] * s.s + g.n[1] * BH / 2];
    return [
      { id: 'block', x: C[0], y: C[1], r: 30 },
      { id: 'alpha', x: g.T[0], y: g.T[1] },
      { id: 'L', x: g.B[0], y: g.B[1] },
    ];
  },

  drag(id, wx, wy, p) {
    if (id === 'alpha') p.alpha = clamp(Math.round(Math.asin(clamp(wy / p.L, 0, 1)) / deg), 0, 60);
    if (id === 'L') {
      const c = Math.max(0.2, Math.cos(p.alpha * deg));
      p.L = clamp(Math.round((wx / c) * 2) / 2, 2, 50);
    }
    if (id === 'block') {
      const g = geom(p), sMin = isPulley(p) ? BW / 2 + 0.35 : BW / 2;
      const s = (wx - g.T[0]) * g.d[0] + (wy - g.T[1]) * g.d[1];
      p.s0 = clamp(Math.round(s * 10) / 10, sMin, p.L - BW / 2);
    }
  },

  mount() { stage.reset(); },

  draw(P, st, p, ui) {
    const S = stage.begin(P, ui), M = S.M;
    const live = !!ui.active || !!ui.api?.running;
    const [alpha, Lv] = S.smooth('alpha', [p.alpha, p.L], 0.12, live), [sPos] = S.smooth('s', [st.s], 0.12, live);
    const g = geom({ ...p, alpha, L: Lv }), { T, B, d, n, PC, pPlane, pHang } = g;
    const at = (s, h = 0) => [T[0] + d[0] * s + n[0] * h, T[1] + d[1] * s + n[1] * h];
    const add = (A, v, k) => [A[0] + v[0] * k, A[1] + v[1] * k];
    const dS = [d[0], -d[1]], inS = [-n[0], n[1]];

    P.ground(0);
    // Piano inclinato.
    P.poly([[0, 0], B, T], { fill: M.text, alpha: M.dark ? 0.05 : 0.06 });
    P.line([[0, 0], T], { color: 'muted', width: 1.2, alpha: 0.55 });
    P.line([T, B], { color: M.text, width: 2 });

    // Quote: α alla base e L lungo il piano.
    if (alpha > 0.5) {
      const gb = S.grow('braces', 0.8), near = Math.abs(sPos - Lv / 2) < 2.6;
      const dimL = S.smooth('dimL', [near && p.showComp ? 0.2 : 0.55], 0.25)[0];
      brace(P, T, B, symVal(P, 'L', uq('m', Lv, Number.isInteger(p.L) ? 0 : 1)), { side: -1, gap: 12, grow: gb, alpha: Math.min(1, dimL * 1.6), color: M.text });
      angleMark(P, B[0], 0, 46, Math.PI - g.a, Math.PI, symVal(P, '\\alpha', degTeX(g.a)), { color: M.text, grow: S.grow('alpha', 0.7) });
    }

    // Blocco m₁ sul piano.
    const C = at(sPos, BH / 2);
    const kb = ui.size('block') * S.born('block'), Cd = at(sPos, BH * kb / 2);

    // Carrucola, fune e massa appesa m₂ (disegnati prima delle frecce per pulizia).
    if (isPulley(p)) {
      const y2 = clamp(g.y20 + (sPos - st.s0), g.y2Min, g.y2Max);
      // Staffa di sostegno tra vertice T e perno della carrucola.
      P.line([T, PC], { color: M.solidEdge, width: 3 });
      // Fune lungo il piano e verticale verso m₂.
      const attach1 = at(sPos - BW * kb / 2, BH * kb / 2);
      ropeM(P, M, [attach1, pPlane]);
      ropeM(P, M, [pHang, [pHang[0], y2 + BH2 / 2]]);
      pulleyM(P, M, PC[0], PC[1], RP, -(sPos - st.s0) / RP);
      crate(P, pHang[0], y2, { w: BW2, h: BH2, angle: 0, minPx: 0, color: 'red' });
      const [m2x, m2y] = P.S(pHang[0], y2);
      tex(P, m2x, m2y + 5, 'm_2', { size: 13, color: M.text });
      // Frecce P₂ e T sulla massa appesa.
      const W2 = p.m2 * p.g, eP2 = [pHang[0], y2 - BH2 / 2 - KF * W2], eT2 = [pHang[0], y2 + BH2 / 2 + KF * st.T];
      P.arrow(pHang[0], y2 - BH2 / 2, ...eP2, { color: 'weight', key: 'P2' });
      tag(P, S, 'P2', [pHang[0], y2 - BH2 / 2], eP2, '\\vec P_2', M.vec.weight, { side: [-1, 0], at: 0.7 });
      if (st.T > 1e-6) {
        P.arrow(pHang[0], y2 + BH2 / 2, ...eT2, { color: 'tension', key: 'T2' });
        tag(P, S, 'T2', [pHang[0], y2 + BH2 / 2], eT2, '\\vec T', M.vec.tension, { side: [-1, 0], at: 0.65 });
      }
    }

    if (kb > 0.02) crate(P, Cd[0], Cd[1], { w: BW * kb, h: BH * kb, angle: -g.a, minPx: 0, color: 'blue' });
    if (isPulley(p)) {
      const [m1x, m1y] = P.S(Cd[0] - d[0] * BW * 0.24 * kb, Cd[1] - d[1] * BW * 0.24 * kb);
      tex(P, m1x, m1y + 5, 'm_1', { size: 13, color: M.text });
    } else {
      P.circle(C[0], C[1], 2.5, { fill: M.text });
    }

    // Forze sul blocco m₁.
    const W = p.m * p.g;
    if (p.showComp && alpha > 0.5) {
      const ePar = add(C, d, KF * W * g.sn), ePerp = add(C, n, -KF * W * g.c);
      // Le componenti chiudono il rettangolo con P: lati di riporto sottili, e tra P e P⊥ lo stesso α della base.
      const tipP = [C[0], C[1] - KF * W], fade = fbdHides(P, C[0], C[1], '') ? 0 : S.grow('comp', 0.7);
      if (fade) {
        for (const e of [ePar, ePerp]) P.line([e, tipP], { color: M.vec.weight, width: 1.3, dash: [2, 5], alpha: 0.6 * fade });
        const rA = Math.min(0.62 * KF * W * g.c * P.cam.scale, 74);
        if (rA > 34) angleMark(P, C[0], C[1], rA, -Math.PI / 2 - g.a, -Math.PI / 2, g.a * rA > 26 ? '\\alpha' : '', { grow: fade, size: 15 });
      }
      P.arrow(C[0], C[1], ...ePar, { color: 'weight', width: 2.5, head: 9, key: 'Ppar', alpha: 0.72 });
      P.arrow(C[0], C[1], ...ePerp, { color: 'weight', width: 2.5, head: 9, key: 'Pperp', alpha: 0.72 });
      tag(P, S, 'Ppar', C, ePar, '\\vec P_{\\parallel}', M.vec.weight);
      tag(P, S, 'Pperp', C, ePerp, '\\vec P_{\\perp}', M.vec.weight);
    }
    const eP = [C[0], C[1] - KF * W], eN = add(C, n, KF * st.N);
    P.arrow(C[0], C[1], ...eP, { color: 'weight', key: 'P' });
    tag(P, S, 'P', C, eP, isPulley(p) ? '\\vec P_1' : '\\vec P', M.vec.weight);
    if (st.N > 1e-6) {
      P.arrow(C[0], C[1], ...eN, { color: 'normal', key: 'N' });
      const hN = BH / 2 + KF * st.N, busy = (p.showVel && Math.abs(st.v) > 1e-3) || (p.showAcc && Math.abs(st.a) > 1e-3);
      const sv = Math.sign(st.v || st.a || 1);
      tag(P, S, 'N', C, eN, '\\vec N', M.vec.normal, busy && hN > BH && hN < BH + 1.1 ? { side: [-dS[0] * sv, -dS[1] * sv], at: 1 } : {});
    }
    if (Math.abs(st.f) > 1e-6) {
      const contact = at(sPos + Math.sign(st.f) * BW * kb / 2, 5 / P.cam.scale), eF = add(contact, d, KF * st.f);   // 5 px sopra il piano: la freccia non si confonde col bordo
      P.arrow(contact[0], contact[1], ...eF, { color: 'friction', key: 'f' });
      tag(P, S, 'f', contact, eF, st.regime === 'statico' ? '\\vec f_s' : '\\vec f_d', M.vec.friction, { side: st.f > 0 ? inS : [-inS[0], -inS[1]], at: 0.6 });
    }

    // Forza esterna F (parallela o orizzontale) sul blocco.
    if (isForce(p) && Math.abs(p.F) > 1e-6) {
      const [fx, fy] = isHorizF(p) ? [-p.F, 0] : [-p.F * d[0], -p.F * d[1]];
      const eExt = [C[0] + KF * fx, C[1] + KF * fy];
      P.arrow(C[0], C[1], ...eExt, { color: 'applied', key: 'Fext', width: 3.5 });
      tag(P, S, 'Fext', C, eExt, '\\vec F', M.vec.applied);
    }

    // Tensione T sul blocco m₁ (modalità carrucola).
    if (isPulley(p) && st.T > 1e-6) {
      const startT = at(sPos - BW * kb / 2, BH * kb / 2), eT = add(startT, d, -KF * st.T);
      P.arrow(startT[0], startT[1], ...eT, { color: 'tension', key: 'T1', width: 3.2 });
      tag(P, S, 'T1', startT, eT, '\\vec T', M.vec.tension, { side: [n[0], -n[1]], at: 0.6 });
    }

    // Velocità e accelerazione parallele al piano.
    const off = 14 / P.cam.scale;
    if (p.showVel && Math.abs(st.v) > 1e-3) {
      const top = at(sPos + Math.sign(st.v) * off, BH + 0.3), eV = add(top, d, KV * st.v);
      P.arrow(top[0], top[1], ...eV, { color: 'vel', key: 'v' });
      tag(P, S, 'v', top, eV, '\\vec v', M.vec.vel);
    }
    if (p.showAcc && Math.abs(st.a) > 1e-3) {
      const ta = at(sPos + Math.sign(st.a) * off, BH + 0.75), eA = add(ta, d, KA * st.a);
      P.arrow(ta[0], ta[1], ...eA, { color: 'acc', key: 'a' });
      tag(P, S, 'a', ta, eA, '\\vec a', M.vec.acc);
    }

    if (p.showTrace) {
      const [, gy] = P.S(0, 0), xNow = T[0] + d[0] * sPos, yNow = T[1] + d[1] * sPos, fresh = st.t === 0;
      const tR = runTime(p), gr = S.grow('trace', 0.9), tNow = fresh ? 0 : st.t;
      const [left] = P.S(B[0] + 0.8, 0), [bxS, byS] = P.S(xNow, yNow), pxs = chartPxs(P, tR, left, gy + 30);
      chartBelow(P, fresh || !st.tr ? [] : st.tr, tNow, { top: gy + 30, vmin: 0, vmax: B[0], tSpan: tR, color: M.vec.vel, grow: gr, nowV: xNow, pxs, link: gy + 3 });
      chartRight(P, fresh || !st.trY ? [] : st.trY, tNow, { left, vmin: 0, vmax: Math.max(T[1], 0.5), tSpan: tR, color: M.vec.weight, grow: gr, nowV: yNow, link: [bxS + 14, byS], pxs });
    }

    P.handle(T[0], T[1], ui.active === 'alpha');
    P.handle(B[0], B[1], ui.active === 'L');
    if (ui.active === 'block') P.handle(C[0], C[1], true);
  },

  // Condizione mostrata sulla scena: chi vince tra spinta lungo il piano e attrito.
  // Un po' più in alto del solito: in basso passa la linea del suolo.
  regime(st, p) { return { up: guided() ? 0 : 26, ...this.condition(st, p) }; },
  condition(st, p) {
    const lim = p.mus * st.N, F = Math.abs(st.Fdrive), free = !isForce(p) && !isPulley(p), tan = Math.tan(p.alpha * deg);
    const drive = free ? 'P_{\\parallel}' : isPulley(p) ? '|P_{1\\parallel}-P_2|' : '|P_{\\parallel}-F_{\\parallel}|';
    if (st.lift) return { key: 'lift', color: 'normal', title: '\\text{Il blocco si stacca dal piano}', why: 'N=0' };
    if (Math.abs(st.v) > 1e-9) {
      const fd = `f_d=${uq('N', p.muk * st.N)}`, dir = st.v > 0 ? 'scende' : 'sale';
      if (Math.abs(st.a) < 1e-6) return { key: 'const', color: 'vel', title: '\\text{Velocità costante}', why: `${drive}=${fd}` };
      return st.a * st.v > 0
        ? { key: 'acc' + dir, color: 'acc', title: `\\text{Il blocco ${dir} e accelera}`, why: `${drive}=${uq('N', F)}>${fd}` }
        : { key: 'dec' + dir, color: 'friction', title: `\\text{Il blocco ${dir} e rallenta}`, why: `a=${uq('m/s²', st.a)}` };
    }
    if (st.regime === 'statico') return F <= lim
      ? { key: 'rest', color: 'friction', title: '\\text{L’attrito statico tiene: resta fermo}', why: free ? `\\tan\\alpha=${tn(tan, 2)}\\le\\mu_s=${tn(p.mus, 2)}` : `${drive}=${uq('N', F)}\\le f_{s,max}=${uq('N', lim)}` }
      : { key: 'stick', color: 'friction', title: '\\text{Si riferma subito}', why: `\\mu_d=${tn(p.muk, 2)}>\\mu_s=${tn(p.mus, 2)}` };
    return { key: st.Fdrive > 0 ? 'down' : 'up', color: 'acc', title: `\\text{${p.mus > 0 ? 'L’attrito non basta: ' : 'Senza attrito '}${st.Fdrive > 0 ? 'scivola giù' : 'sale'}}`, why: free ? `\\tan\\alpha=${tn(tan, 2)}>\\mu_s=${tn(p.mus, 2)}` : `${drive}=${uq('N', F)}>f_{s,max}=${uq('N', lim)}` };
  },

  formulas(st, p) {
    const g = geom(p), W = p.m * p.g, N = st.N, tan = Math.tan(g.a);
    const Pc = x => Ccol('weight', x), Fc = x => Ccol('friction', x), Nc = Ccol('normal', 'N'), Ac = Ccol('acc', 'a');
    const moving = Math.abs(st.v) > 1e-9;   // in moto vale l'attrito dinamico: il confronto con f_s,max non decide più
    const movTxt = st.a * st.v < 0 ? 'rallenta' : 'accelera';
    const Mtot = isPulley(p) ? p.m + p.m2 : p.m;
    const K = 0.5 * Mtot * st.v * st.v;
    const U = W * (p.L - st.s) * g.sn + (isPulley(p) ? p.m2 * p.g * y2Of(st, g) : 0);

    if (isPulley(p)) {
      const W2 = p.m2 * p.g, fsMax = p.mus * N, moves = Math.abs(st.Fdrive) > fsMax;
      const dirTxt = st.Fdrive < 0 ? 'm_2\\text{ trascina su }m_1' : 'm_1\\text{ scende e alza }m_2';
      return [
        { h: 'Sistema blocco + carrucola' },
        { key: true, tex: `${Pc('P_{1\\parallel}')}=m_1 g\\sin\\alpha=${uq('N', W * g.sn)}\\qquad ${Pc('P_2')}=m_2 g=${uq('N', W2)}` },
        { tex: `${Nc}=m_1 g\\cos\\alpha=${uq('N', N)}\\qquad ${Fc('f_{s,\\max}')}=\\mu_s ${Nc}=${uq('N', fsMax)}` },
        { h: 'Equilibrio e dinamica' },
        { key: true, tex: `|P_{1\\parallel}-P_2|=${uq('N', Math.abs(st.Fdrive))}` + (moving ? '' : `\\ ${moves ? '>' : '\\le'}\\ f_{s,\\max}`), cls: moving || moves ? 'warn' : 'ok' },
        moving ? { tex: `\\text{in moto, ${movTxt}: agisce }${Fc('f_d')}=\\mu_d ${Nc}`, cls: 'warn' }
        : { tex: moves ? `\\Rightarrow\\ ${dirTxt}` : `\\Rightarrow\\ \\text{sistema fermo}`, cls: moves ? 'warn' : 'ok' },
        { key: true, tex: `${Ac}=\\dfrac{m_1 g\\sin\\alpha - m_2 g + f}{m_1+m_2}=${uq('m/s²', st.a)}` },
        { key: true, tex: `${Ccol('tension', 'T')}=m_2(g+a)=${uq('N', st.T)}` },
        { h: 'Istante attuale' },
        { tex: `t=${uq('s', st.t)}\\quad s=${uq('m', st.s)}\\quad ${Ccol('vel', 'v')}=${uq('m/s', st.v)}` },
        { tex: `K=${uq('J', K)}\\quad U=${uq('J', U)}\\quad Q=${uq('J', st.Q)}` },
      ];
    }

    if (isForce(p)) {
      const fsMax = p.mus * N, moves = Math.abs(st.Fdrive) > fsMax;
      const horiz = isHorizF(p);
      return [
        { h: horiz ? 'Forza orizzontale sul blocco' : 'Forza parallela al piano' },
        { key: true, tex: horiz
          ? `${Nc}=mg\\cos\\alpha+${Ccol('applied', 'F')}\\sin\\alpha=${uq('N', N)}`
          : `${Nc}=mg\\cos\\alpha=${uq('N', N)}` },
        { tex: horiz
          ? `${Ccol('applied', 'F_{\\parallel}')}=${Ccol('applied', 'F')}\\cos\\alpha=${uq('N', p.F * g.c)}\\qquad ${Pc('P_{\\parallel}')}=${uq('N', W * g.sn)}`
          : `${Ccol('applied', 'F')}=${uq('N', p.F)}\\qquad ${Pc('P_{\\parallel}')}=mg\\sin\\alpha=${uq('N', W * g.sn)}` },
        { h: 'Equilibrio e moto' },
        { key: true, tex: `|P_{\\parallel}-F_{\\parallel}|=${uq('N', Math.abs(st.Fdrive))}` + (moving ? `\\quad\\text{(in moto, ${movTxt})}` : `\\ ${moves ? '>' : '\\le'}\\ f_{s,\\max}=${uq('N', fsMax)}`), cls: moving || moves ? 'warn' : 'ok' },
        { key: true, tex: `${Ac}=${uq('m/s²', st.a)}\\qquad ${Fc(`f_{${st.regime === 'statico' ? 's' : 'd'}}`)}=${uq('N', st.f)}` },
        st.lift && { tex: `mg\\cos\\alpha + F\\sin\\alpha < 0:\\ \\text{il blocco si staccherebbe dal piano}`, cls: 'warn' },
        { h: 'Istante attuale' },
        { tex: `t=${uq('s', st.t)}\\quad s=${uq('m', st.s)}\\quad ${Ccol('vel', 'v')}=${uq('m/s', st.v)}` },
        { tex: `K=${uq('J', K)}\\quad U=${uq('J', U)}\\quad Q=${uq('J', st.Q)}` },
      ].filter(Boolean);
    }

    const slides = tan > p.mus;
    const aDown = p.g * (g.sn - p.muk * g.c), aUp = -p.g * (g.sn + p.muk * g.c);
    return [
      { h: 'Scomposizione del peso' },
      { tex: `${Pc('P')}=mg=${uq('N', W)}` },
      { key: true, tex: `${Pc('P_{\\parallel}')}=mg\\sin\\alpha=${uq('N', W * g.sn)}` },
      { key: true, tex: `${Pc('P_{\\perp}')}=mg\\cos\\alpha=${uq('N', N)}` },
      { tex: `${Nc}=${Pc('P_{\\perp}')}=${uq('N', N)}\\quad\\text{(normale)}` },
      { h: 'Equilibrio statico (da fermo)' },
      { key: true, tex: `\\tan\\alpha=${tn(tan, 3)}\\ ${slides ? '>' : '\\le'}\\ \\mu_s=${tn(p.mus)}`, cls: slides ? 'warn' : 'ok' },
      { tex: slides ? `\\Rightarrow\\ \\text{scivola}` : `\\Rightarrow\\ \\text{resta fermo}`, cls: slides ? 'warn' : 'ok' },
      slides && p.muk >= tan && { tex: `\\text{ma }\\mu_d=${tn(p.muk)}\\ \\ge\\ \\tan\\alpha:\\ \\text{si riferma subito (di solito }\\mu_d<\\mu_s)`, cls: 'ok' },
      { tex: `${Fc('f_{s,\\max}')}=\\mu_s ${Nc}=${uq('N', p.mus * N)}` },
      { h: 'Dinamica (asse lungo il piano, + verso il basso)' },
      { tex: `\\text{discesa: } ${Ac}=g(\\sin\\alpha-\\mu_d\\cos\\alpha)=${uq('m/s²', aDown)}` },
      { tex: `\\text{salita: } ${Ac}=-g(\\sin\\alpha+\\mu_d\\cos\\alpha)=${uq('m/s²', aUp)}` },
      { h: 'Istante attuale' },
      { tex: `t=${uq('s', st.t)}\\quad s=${uq('m', st.s)}\\quad ${Ccol('vel', 'v')}=${uq('m/s', st.v)}` },
      { tex: `${Ac}=${uq('m/s²', st.a)}\\quad ${Fc(`f_{${st.regime === 'statico' ? 's' : 'd'}}`)}=${uq('N', st.f)}` },
      { h: 'Energia' },
      { tex: `K=${uq('J', K)}\\quad U=${uq('J', U)}\\quad Q=${uq('J', st.Q)}` },
      { tex: `K+U+Q=${uq('J', K + U + st.Q)}` },
    ].filter(Boolean);
  },

  derivation(p, s) {
    const g = geom(p), at = { anchor: [g.B[0] * 0.5, -0.06 * p.L], side: 'below', rows: 3 };   // formule lunghe: sotto il piano
    if (isPulley(p) || isForce(p)) {
      // L'attrito si oppone al moto: + verso il basso, quindi −f in discesa e +f in salita.
      const dir = Math.sign(s?.v ?? p.v0) || Math.sign(dynamics(0, p, g).Fdrive) || 1;
      const sg = dir > 0 ? ' - ' : ' + ', way = dir > 0 ? 'scende' : 'sale';
      const a = CT('acc', 'a'), F = CT('applied', 'F'), fd = CT('friction', 'f_d');
      if (isPulley(p)) {
        const P1 = CT('weight', 'm_1 g \\sin\\alpha'), P2 = CT('weight', 'm_2 g'), T = CT('tension', 'T');
        const fin = a + ' = g\\,\\frac{m_1 \\sin\\alpha - m_2' + sg + '\\mu_d m_1 \\cos\\alpha}{m_1 + m_2}';
        return { ...at, id: 'acc', title: 'Accelerazione con la carrucola', steps: [
          { tex: P1 + ' - ' + T + sg + fd + ' = m_1 ' + a, note: `Blocco sul piano (+ verso il basso): il blocco ${way}, l’attrito si oppone` },
          { tex: T + ' - ' + P2 + ' = m_2 ' + a, note: 'Massa appesa: stesso filo, stessa tensione e stessa accelerazione' },
          { tex: P1 + ' - ' + P2 + sg + fd + ' = (m_1 + m_2) ' + a, note: 'Sommando le due equazioni la tensione si elimina' },
          { tex: P1 + ' - ' + P2 + sg + CT('friction', '\\mu_d m_1 g \\cos\\alpha') + ' = (m_1 + m_2) ' + a, note: 'Sul piano N = m₁g cos α' },
          { tex: fin, note: 'Dividiamo per la massa totale' },
          { box: fin, note: 'Se a è negativa, l’accelerazione punta verso l’alto del piano' },
        ] };
      }
      const horiz = isHorizF(p), W = CT('weight', 'm g \\sin\\alpha');
      const Fp = horiz ? CT('applied', 'F \\cos\\alpha') : F;
      const N = horiz ? '(m g \\cos\\alpha + F \\sin\\alpha)' : 'm g \\cos\\alpha';
      const fin = horiz
          ? a + ' = g\\sin\\alpha - \\frac{F \\cos\\alpha}{m}' + sg + '\\frac{\\mu_d ' + N + '}{m}'
          : a + ' = g(\\sin\\alpha' + sg + '\\mu_d \\cos\\alpha) - \\frac{F}{m}';
      return { ...at, id: 'acc', title: horiz ? 'Accelerazione con forza orizzontale' : 'Accelerazione con forza parallela', steps: [
        { tex: W + ' - ' + Fp + sg + fd + ' = m ' + a, note: `Newton lungo il piano (+ verso il basso): il blocco ${way}, l’attrito si oppone` },
        { tex: W + ' - ' + Fp + sg + CT('friction', '\\mu_d N') + ' = m ' + a, note: 'Attrito dinamico' },
        { tex: W + ' - ' + Fp + sg + CT('friction', '\\mu_d ' + N) + ' = m ' + a, note: horiz ? 'La forza orizzontale preme sul piano: N = mg cos α + F sin α' : 'F è parallela al piano: N = mg cos α' },
        { tex: fin, note: 'Dividiamo per m' },
        { box: fin, note: 'Con la forza F l’accelerazione dipende dalla massa' },
      ] };
    }
    return {
      ...at, id: 'acc', title: 'Accelerazione lungo il piano inclinato',
      steps: [
        { tex: CT('weight', 'P_\\parallel') + ' - ' + CT('friction', 'f_d') + ' = m ' + CT('acc', 'a'), note: 'Seconda legge di Newton lungo il piano' },
        { tex: CT('weight', 'm g \\sin\\alpha') + ' - ' + CT('friction', '\\mu_d N') + ' = m ' + CT('acc', 'a'), note: 'Sostituiamo la componente del peso e l’attrito dinamico' },
        { tex: CT('weight', 'm g \\sin\\alpha') + ' - ' + CT('friction', '\\mu_d m g \\cos\\alpha') + ' = m ' + CT('acc', 'a'), note: 'Sul piano la reazione normale vale N = mg cos α' },
        { indicate: 'm', note: 'La massa m compare in tutti i termini e si semplifica' },
        { tex: CT('acc', 'a') + ' = g(\\sin\\alpha - \\mu_d \\cos\\alpha)', note: 'L’accelerazione non dipende dalla massa' },
        { box: CT('acc', 'a') + ' = g(\\sin\\alpha - \\mu_d \\cos\\alpha)', note: 'Legge del moto lungo il piano inclinato' },
      ],
    };
  },

  // Lezione guidata (vedi core/guide.js): il peso si scompone, l'attrito tiene o frena, poi una forza esterna e la fune.
  lesson: {
    base: { scene: 'free', alpha: 30, L: 10, m: 2, m2: 2.2, F: 20, fDir: 'par', mus: 0.5, muk: 0.3, v0: 0, s0: 2, g: 9.81, showComp: true, showVel: true, showAcc: false, showTrace: false },
    steps: [
      { title: 'Il peso si divide in due', set: { alpha: 25 }, sym: 'alpha',
        say: 'Il $[weight peso]$ punta in giù, ma il blocco può muoversi solo lungo il piano. Conviene dividerlo in due: $[weight P_{\\parallel}]$ tira lungo il piano, $[weight P_{\\perp}]$ preme contro il piano.' },
      { title: 'Quanto tira lungo il piano', set: { alpha: 12, mus: 1.2, muk: 1 }, sym: 'alpha',
        say: 'Le due parti dipendono dall’inclinazione: $[weight P_{\\parallel}] = mg\\sin\\alpha$ e $[weight P_{\\perp}] = mg\\cos\\alpha$. Qui il peso è 19,6 N.',
        goal: { ask: 'Prova tu: inclina il piano finché $[weight P_{\\parallel}]$ è la metà del peso.', only: ['alpha'], test: p => Math.abs(p.alpha - 30) <= 2,
          ok: 'Succede a 30°, dove $\\sin\\alpha = \\frac{1}{2}$. Non a 45°: il seno non cresce in proporzione all’angolo.' } },
      { title: 'Senza attrito', play: true, set: { mus: 0, muk: 0, showAcc: true },
        say: 'Resta solo $[weight P_{\\parallel}]$ a muovere il blocco, quindi $[acc a] = g\\sin\\alpha$: a 30° è 4,9 m/s², metà della gravità. La massa si semplifica, un blocco più pesante scende allo stesso modo.' },
      { title: 'L’attrito statico tiene', set: { alpha: 12 }, sym: 'alpha',
        say: 'Finché il blocco è fermo, la forza $[friction f_s]$ annulla $[weight P_{\\parallel}]$ e cresce insieme a lei. Può arrivare solo fino a $[friction \\mu_s] [normal N]$, e qui $[friction \\mu_s] = 0{,}5$.',
        goal: { ask: 'Prova tu: aumenta $\\alpha$ finché il blocco non tiene più.', only: ['alpha'], test: p => Math.tan(p.alpha * deg) > p.mus,
          ok: 'Cede appena $\\tan\\alpha$ supera $[friction \\mu_s]$, cioè poco sotto i 27°. Così si misura un coefficiente d’attrito: basta inclinare.' } },
      { title: 'In moto frena meno', play: true, set: { alpha: 27, showAcc: true }, derive: 'acc',
        say: 'Partito il blocco, l’attrito diventa dinamico: vale $[friction f_d] = [friction \\mu_d] [normal N]$ ed è più piccolo di prima. Perciò appena oltre la soglia il blocco accelera subito.' },
      { title: 'Lanciato in salita', play: true, set: { mus: 0.4, muk: 0.25, v0: -6, s0: 8.5 },
        say: 'L’attrito è sempre contrario alla $[vel velocità]$. In salita si somma a $[weight P_{\\parallel}]$ e il blocco si ferma presto; in discesa lo contrasta e il ritorno è più lento.' },
      { title: 'Una spinta orizzontale', set: { scene: 'force', fDir: 'horiz', F: 20, alpha: 20, mus: 0.05, muk: 0.03, s0: 5.6 }, sym: 'alpha',
        say: 'L’attrito è quasi nullo e una forza orizzontale $[applied F]$ di 20 N, circa quanto il peso, spinge il blocco. La parte $[applied F]\\cos\\alpha$ lo porta in su; l’altra preme sul piano e fa crescere $[normal N]$.',
        goal: { ask: 'Prova tu: trova l’inclinazione a cui il blocco resta in equilibrio.', only: ['alpha'], test: p => { const y = dynamics(0, p, geom(p)); return Math.abs(y.Fdrive) <= p.mus * y.N; },
          ok: 'Circa 45°. L’equilibrio chiede $[applied F]\\cos\\alpha = mg\\sin\\alpha$, cioè $\\tan\\alpha = \\frac{F}{mg}$, che qui vale quasi 1.' } },
      { title: 'Due corpi, una fune', play: true, set: { scene: 'pulley', m2: 2.2, mus: 0.35, muk: 0.2, s0: 7, showAcc: true }, derive: 'acc',
        say: 'La fune lega i due corpi: stessa accelerazione, stessa $[tension T]$. Su $m_1$ il piano regge una parte del peso, su $m_2$ no: qui è $m_2$ a scendere.' },
      { title: 'L’attrito che basta', set: { scene: 'pulley', m2: 1.6, mus: 0.1, muk: 0.05, s0: 7 }, sym: 'mus',
        say: 'Se il sistema è fermo, l’attrito deve coprire la differenza fra $[weight P_{1\\parallel}]$ e $[weight P_2]$. Il verso non è fissato: qui il blocco tende a salire, quindi $[friction f_s]$ punta in basso.',
        goal: { ask: 'Prova tu: aumenta $[friction \\mu_s]$ finché tutto resta fermo.', only: ['mus'], test: p => p.mus >= 0.347,
          ok: 'Basta circa 0,35: la differenza è 5,9 N e $[normal N]$ è 17 N. Oltre quel valore l’attrito non cresce, resta quello che serve.' } },
    ],
  },

  theory: `
<h2>Piano inclinato</h2>
<p>Un blocco di massa $m$ è appoggiato su un piano inclinato di un angolo $\\alpha$. Sul blocco agiscono il <b>peso</b> $\\vec P$, la <b>reazione normale</b> $\\vec N$ e la <b>forza di attrito</b> $\\vec f$, oltre a eventuali forze esterne o funi.</p>

<h3>Scomposizione del peso</h3>
$$P_{\\parallel} = mg\\sin\\alpha \\qquad P_{\\perp} = mg\\cos\\alpha$$
<p>Senza forze esterne perpendicolari al piano si ha $N = mg\\cos\\alpha$.</p>

<h3>Attrito statico e dinamico</h3>
<p>Da fermo il blocco resta in equilibrio finché $|F_{\\text{netta}}| \\le \\mu_s N$. Per un blocco libero ciò equivale a $\\tan\\alpha \\le \\mu_s$. In moto l'attrito dinamico vale $f_d = \\mu_d N$ ed è sempre opposto alla velocità:</p>
$$\\text{discesa: } a = g(\\sin\\alpha - \\mu_d\\cos\\alpha) \\qquad \\text{salita: } a = -g(\\sin\\alpha + \\mu_d\\cos\\alpha)$$

<h3>Forza applicata (parallela o orizzontale)</h3>
<ul>
  <li><b>Parallela al piano</b>: non cambia $N = mg\\cos\\alpha$; per tirare su il blocco a velocità costante serve $F = mg(\\sin\\alpha + \\mu_d\\cos\\alpha)$.</li>
  <li><b>Orizzontale</b> (verso il piano): si scompone in $F_{\\parallel} = F\\cos\\alpha$ lungo il piano e $F_{\\perp} = F\\sin\\alpha$ contro il piano, quindi la normale <b>aumenta</b>: $N = mg\\cos\\alpha + F\\sin\\alpha$, e con essa cresce anche l'attrito $\\mu N$.</li>
</ul>

<h3>Carrucola e massa appesa $m_2$</h3>
<p>Collegando $m_1$ sul piano a una massa sospesa $m_2$ tramite una fune ideale su una carrucola in cima, i due corpi condividono la stessa accelerazione $a$ e la stessa tensione $T$:</p>
$$a = \\frac{m_1 g\\sin\\alpha - m_2 g + f}{m_1 + m_2} \\qquad T = m_2(g + a)$$
<p>Se $m_2 g &gt; m_1 g\\sin\\alpha + \\mu_s m_1 g\\cos\\alpha$ il contrappeso scende e trascina $m_1$ verso l'alto ($a &lt; 0$, con $T &lt; m_2 g$).</p>

<h3>Prova con la simulazione</h3>
<ol>
  <li>Con «Forza orizzontale (aumenta N)» osserva come la freccia verde $\\vec N$ diventa più lunga di $P_\\perp$ quando aumenti $F$.</li>
  <li>Con «Carrucola: $m_2$ trascina su $m_1$» cambia $m_2$ fino a trovare l'intervallo di masse in cui il sistema resta fermo per attrito.</li>
  <li>Nel grafico <i>Energia</i> verifica che con la carrucola $K + U + Q$ resta costante.</li>
</ol>

<h3>Esercizi</h3>
<details><summary>1. Un blocco di 2 kg su un piano di 30° ($\\mu_d = 0{,}25$) è trainato verso l'alto da una forza parallela $F = 20$ N. Calcola l'accelerazione.</summary>
<p>$P_\\parallel = 9{,}81$ N, $f_d = 0{,}25 \\cdot 2 \\cdot 9{,}81 \\cos 30^\\circ \\approx 4{,}25$ N; $a = (20 - 9{,}81 - 4{,}25)/2 \\approx 2{,}97$ m/s² verso l'alto.</p></details>
<details><summary>2. Un blocco $m_1 = 2$ kg su un piano liscio di 30° è collegato tramite carrucola a $m_2 = 2$ kg sospesa. Calcola $a$ e $T$.</summary>
<p>$a = (m_2 - m_1\\sin 30^\\circ)g/(m_1 + m_2) = (2 - 1) \\cdot 9{,}81 / 4 \\approx 2{,}45$ m/s² (salita di $m_1$); $T = m_2(g - 2{,}45) \\approx 14{,}7$ N.</p></details>
<details><summary>3. Un blocco di 3 kg è su un piano di 20° con $\\mu_s = 0{,}4$. Resta fermo?</summary>
<p>$\\tan 20^\\circ \\approx 0{,}364 \\le 0{,}4$: resta fermo, con $f_s = mg\\sin 20^\\circ \\approx 10{,}1$ N.</p></details>
`,
};

export default INCLINE;
