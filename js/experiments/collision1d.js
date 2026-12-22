import { rk4, tn, clamp, deg } from '../core/math.js';
import { blockM, ballM, tex } from '../core/manim.js';
import { crate } from '../core/shapes.js';
import { uq } from '../core/units.js';
import { Stage, C, CT, arrowPx, arrowMag, brace, angleMark, symVal, degTeX } from '../core/annot.js';
import { contact, slowmo, momentumRows, kBars, panelBg } from '../core/collide.js';
import { coilSpring, wallM } from '../core/osc.js';
import { freeStrip } from '../core/strip.js';

const stage = new Stage();
const V = { min: 34, max: 120 };              // frecce delle velocità (px)
const TC = 0.06, G = 9.81;
const REC_COMP = 0.16, REC_REST = 0.72;       // molla compressa -> rilassata nel rinculo (m)
const Y_BAL = 0.85, R_BUL = 0.12;             // quota a riposo del blocco e raggio del proiettile nel pendolo balistico
let SC = 60;

const guided = () => document.body.classList.contains('guided');
const deriving = () => document.body.classList.contains('deriving');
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

const beforeHit = (s, p) => isCarts(p) && s.tc0 == null && overlap(s, p) <= 0;

export default {
  id: 'collision1d',
  title: 'Urti in una dimensione',
  subtitle: 'Elastici, anelastici, rinculo con molla e pendolo balistico',
  dt: 1 / 2000,
  gridLabels: () => !guided() && !deriving(),   // lì passano la condizione o le formule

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

  view(p) {
    if (isBall(p)) {
      const top = Y_BAL + p.L + 0.85, span = Math.max(3.6, p.L * 1.35);
      if (guided() && !deriving()) return { xmin: -span - 1.1, xmax: span - 0.2, ymin: -0.2 * top, ymax: 1.4 * top };   // in lezione il soffitto sta sotto il bilancio e la condizione sotto il suolo
      return { xmin: -span - 1.1, xmax: span - 0.2, ymin: -0.35, ymax: top };
    }
    return { xmin: -5, xmax: 5, ymin: -0.8, ymax: 3.4 };
  },

  follow(s, p) {
    if (isBall(p)) return null;
    const w1 = width(p.m1) / 2, w2 = width(p.m2) / 2;
    return {
      mode: 'contain',
      pts: [[s.x1 - w1, 0], [s.x1 + w1, height(p.m1)], [s.x2 - w2, 0], [s.x2 + w2, height(p.m2)]],
      padPx: 14, maxOut: 5,
    };
  },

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
    if (s.tc0 == null && overlap(s, p) > 0) s.tc0 = s.t;
  },

  done: s => s.t >= s.tEnd,

  timeScale(s, p) {
    if (!p.slowmo) return 1;
    if (isRecoil(p)) {
      const inC = recGap(s, p) < REC_REST;
      return slowmo(inC, inC ? 0 : Infinity, inC ? Infinity : 0.3);
    }
    if (isBall(p)) {
      const hitX = -width(p.m2) / 2 - R_BUL;
      const ttc = !s.stuck ? Math.max(0, (hitX - s.x1) / Math.max(s.v1, 0.1)) : Infinity;
      const inC = s.stuck && s.t - s.tc0 < 0.08;
      const since = s.stuck && !inC ? s.t - s.tc0 - 0.08 : Infinity;
      return slowmo(inC, ttc, since);
    }
    const d = overlap(s, p), closing = s.v1 - s.v2;
    const inC = s.tc0 != null && s.t - s.tc0 < 1.5 * TC;
    const ttc = s.tc0 == null && closing > 0 ? -d / closing : Infinity;
    const since = s.tc0 != null && !inC ? s.t - s.tc0 - 1.5 * TC : Infinity;
    return slowmo(inC, ttc, since);
  },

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
      h.push({ id: 'v' + i, x: x + (Math.abs(v) < 1e-9 ? 0.6 * Math.sign(i === 1 ? 1 : -1) : L), y: height(m) + 0.35 });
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
    if (!ui.snapshot) SC = sc;
    const fresh = s.t === 0, c1 = M.body.blue, c2 = M.body.red;
    P.ground(0);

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
          brace(P, [xReach - 0.15, Y_BAL], [xReach - 0.15, yMax], symVal(P, 'h_{\\max}', uq('m', id.hmax)),
            { side: -1, gap: 6, grow: S.grow('braceH', 0.75), color: M.vec.normal, alpha: 0.9 });
        }
      }

      // Filo e angolo θ.
      P.line([[0, yPiv], [bx, by]], { color: 'text', width: 1.8 });
      P.circle(0, yPiv, 3.5, { fill: 'text' });
      if (Math.abs(s.th) > 0.03) {
        angleMark(P, 0, yPiv, Math.min(48, 0.35 * p.L * sc), -Math.PI / 2, -Math.PI / 2 + s.th,
          symVal(P, '\\theta', degTeX(Math.abs(s.th))), { color: M.text, alpha: 0.9 });
      }

      // Blocco sospeso m₂ (ruotato con il filo).
      crate(P, bx, by, { w: w2, h: h2, angle: s.th, minPx: 0, color: 'red' });
      const [m2x, m2y] = P.S(bx, by);
      tex(P, m2x, m2y + 5, s.stuck ? 'm_1+m_2' : 'm_2', { size: 13, color: '#ffffff' });

      // Proiettile m₁ prima dell'impatto (con freccia v₁).
      if (!s.stuck) {
        ballM(P, M, s.x1, Y_BAL, { r: R_BUL, color: 'blue', grow: S.born('bul') });
        const Lv = arrowPx(s.v1, Math.max(s.v1, 10), { min: 45, max: deriving() ? 55 : 110 }) / sc;
        P.arrow(s.x1, Y_BAL + R_BUL + 0.14, s.x1 + Lv, Y_BAL + R_BUL + 0.14, { color: 'vel', key: 'vbul', width: 3.2, label: 'v_1' });
      }

      // Bilancio di p e K (si vede chiaramente che p si conserva nell'urto mentre K crolla!).
      if (p.showBal && !deriving()) {
        const pad = P.cam.padFn?.() ?? { top: 70, left: 20 }, g = S.grow('bal', 0.7);
        const Z = freeStrip(P.cam, ui.snapshot);   // accanto ai cursori, prima delle formule chiave
        const P0 = p.m1 * id.v1, K0 = 0.5 * p.m1 * id.v1 * id.v1;
        const x0 = Math.max(pad.left + 70, Z.x0 + 50), w = 220, y0 = pad.top + 50;
        panelBg(P, x0 - 64, y0 - 44, w + 64 + 130, 145, g);
        const ks = 120 / Math.max(P0, 1e-6);
        const pCur = s.stuck ? (p.m1 + p.m2) * s.w * p.L * Math.cos(s.th) : P0;
        momentumRows(P, [
          { label: '\\text{prima}', origin: [x0 + 25, y0], labelAt: [x0 - 4, y0], sumOffset: [0, 9], vecs: [{ x: P0 * ks, y: 0, color: c1 }] },
          { label: '\\text{dopo}', origin: [x0 + 25, y0 + 48], labelAt: [x0 - 4, y0 + 48], sumOffset: [0, 9], vecs: [{ x: (s.stuck ? P0 : pCur) * ks, y: 0, color: c2 }] },
        ], { title: 'p_{\\text{urto}}', alpha: g, titleAt: null });
        const Kcur = s.stuck ? 0.5 * (p.m1 + p.m2) * (s.w * p.L) ** 2 : K0;
        const Ucur = s.stuck ? (p.m1 + p.m2) * G * p.L * (1 - Math.cos(s.th)) : 0;
        kBars(P, [
          { label: '\\text{prima}', parts: [{ v: K0, color: c1 }] },
          { label: '\\text{ora}', parts: [{ v: Kcur, color: c2 }, { v: Ucur, color: M.vec.normal }] },
        ], K0, { x: x0 + w + 25, yBase: y0 + 80, h: 100, w: 18, gap: 22, alpha: g });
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
      tex(P, ...P.S(x, height(m) * (guided() ? 0.76 : 0.5)), `m_${i}`, { size: 16, color: M.text, halo: M.bg, alpha: 0.9 });
    }

    const r = vref(p);
    for (const [i, x, v, m] of bodies) {
      if (Math.abs(v) < 1e-3) continue;
      const L = arrowPx(v, r, V) / sc * Math.sign(v), y = height(m) + 0.35;
      P.arrow(x, y, x + L, y, { color: i === 1 ? c1 : c2, key: 'v' + i, width: 3.5, label: `v_${i}` });
    }

    const F = force(s, p);
    if (p.showForce && F > 1e-6 && ui.sel !== 'c1' && ui.sel !== 'c2') {
      const Fpk = isRecoil(p) ? recK(p) * (REC_REST - REC_COMP)
        : Math.sqrt(contact(p.m1, p.m2, p.e).k * p.m1 * p.m2 / (p.m1 + p.m2)) * Math.max(Math.abs(p.v1 - p.v2), 0.1);
      const L = arrowPx(F, Fpk, { min: 30, max: 90 }) / sc, xc = (s.x1 + width(p.m1) / 2 + s.x2 - width(p.m2) / 2) / 2;
      const y = Math.min(height(p.m1), height(p.m2)) * 0.45;
      P.arrow(xc, y, xc + L, y, { color: 'applied', key: 'F21', width: 3, label: 'F_{12}' });
      P.arrow(xc, y, xc - L, y, { color: 'applied', key: 'F12', width: 3, label: 'F_{21}' });
    }

    if (p.showBal && !(isRecoil(p) && deriving())) {   // nella dimostrazione del rinculo il bilancio toccherebbe i carrelli
      const pad = P.cam.padFn?.() ?? { top: 70, left: 20 }, g = S.grow('bal', 0.7);
      const id = ideal(p), Z = freeStrip(P.cam, ui.snapshot), tight = Z.x0 > pad.left + 40;   // accanto ai cursori il bilancio si stringe
      const p0a = isRecoil(p) ? 0 : p.v1, p0b = isRecoil(p) ? 0 : p.v2;
      const pmax = Math.max(Math.abs(p.m1 * p0a) + Math.abs(p.m2 * p0b), Math.abs(p.m1 * id.u1) + Math.abs(p.m2 * id.u2), 1e-6);
      const w = tight ? 200 : 300, ks = w / 2 / pmax, x0 = Math.max(pad.left + 70, Z.x0 + 50), oX = x0 + w / 2, y0 = pad.top + 50;
      panelBg(P, x0 - 64, y0 - 44, w + 64 + 150, 150, g);
      const row = (label, v1, v2, y) => ({ label, origin: [oX, y], labelAt: [x0 - 4, y], sumOffset: [0, 9],
        vecs: [{ x: p.m1 * v1 * ks, y: 0, color: c1 }, { x: p.m2 * v2 * ks, y: 0, color: c2 }] });
      momentumRows(P, [row('\\text{prima}', p0a, p0b, y0), row('\\text{ora}', s.v1, s.v2, y0 + 48)], { title: '\\vec p_1+\\vec p_2', alpha: g, titleAt: null });
      const K10 = isRecoil(p) ? 0 : 0.5 * p.m1 * p.v1 ** 2, K20 = isRecoil(p) ? 0 : 0.5 * p.m2 * p.v2 ** 2;
      const Uel0 = isRecoil(p) ? p.E0 : 0;
      const comp = isRecoil(p) ? Math.max(0, REC_REST - recGap(s, p)) : Math.max(0, overlap(s, p));
      const UelNow = isRecoil(p) ? 0.5 * recK(p) * comp * comp : (comp > 0 && p.e > 0.001 ? 0.5 * contact(p.m1, p.m2, p.e).k * comp * comp : 0);
      kBars(P, [
        { label: '\\text{prima}', parts: isRecoil(p) ? [{ v: Uel0, color: M.vec.spring }] : [{ v: K10, color: c1 }, { v: K20, color: c2 }] },
        { label: '\\text{ora}', parts: [{ v: 0.5 * p.m1 * s.v1 ** 2, color: c1 }, { v: 0.5 * p.m2 * s.v2 ** 2, color: c2 }, { v: UelNow, color: M.vec.spring }] },
      ], K10 + K20 + Uel0, { x: x0 + w + (tight ? 28 : 40), yBase: y0 + 82, h: 105, w: 18, gap: 22, alpha: g });
    }

    const ts = this.timeScale(s, p);
    if (ts < 0.97 && ui.api?.running) {
      const pad = P.cam.padFn?.() ?? { top: 70 };
      tex(P, P.cam.w / 2, pad.top + (p.showBal ? 172 : 20), '\\text{rallentatore}', { size: 16, color: M.muted, halo: M.bg, alpha: Math.min(1, (1 - ts) * 1.4) });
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
      if (id.hmax > p.L) return { key: 'over', color: 'tension', title: '\\text{Supera l’orizzontale: un filo si affloscerebbe}', why: `${h}>L` };
      return { key: 'swing', color: 'normal', title: '\\text{Risale e torna indietro}', why: guided() ? null : `${h}\\le L` };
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
