import { rk4, tn, clamp, deg } from '../core/math.js';
import { ballM, tex } from '../core/manim.js';
import { uq } from '../core/units.js';
import { Stage, C, arrowPx, symVal, degTeX, angleMark, brace, CT } from '../core/annot.js';
import { chartBelow, phasor, wallM } from '../core/osc.js';

const stage = new Stage();
const TWO_PI = 2 * Math.PI;
const TRACE_DT = 1 / 60;

const guided = () => document.body.classList.contains('guided');
const isPeg = p => p.scene === 'peg';
const pegD = p => (isPeg(p) ? p.L * p.pegPct / 100 : 0);
const pegL = p => p.L - pegD(p);
const w0 = p => Math.sqrt(p.g / p.L);
const bobR = p => Math.max(0.08, 0.07 * p.L);

// Lunghezza effettiva e posizione della pallina: sul lato sinistro (θ < 0) con piolo il filo si piega su (0, -d).
// Il filo tocca il piolo quando ripassa dalla verticale: da destra (θ < 0) o, dopo un giro completo, da sinistra (θ ≥ 2π).
const wrapped = (p, th) => isPeg(p) && (th < 0 || th >= TWO_PI);
const effL = (p, th) => (wrapped(p, th) ? pegL(p) : p.L);
function bobPos(p, th) {
  if (wrapped(p, th)) {
    const d = pegD(p), Lp = pegL(p);
    return [Lp * Math.sin(th), -d - Lp * Math.cos(th)];
  }
  return [p.L * Math.sin(th), -p.L * Math.cos(th)];
}
const heightOf = (p, th) => effL(p, th) * (1 - Math.cos(th));   // altezza dal punto più basso (y = -L)

// Angolo massimo teorico senza smorzamento (tiene conto anche di v₀ ≠ 0).
function maxReach(p) {
  const th0 = p.th0 * deg, L0 = effL(p, th0);
  const h0 = L0 * (1 - Math.cos(th0)) + (p.v0 * p.v0) / (2 * p.g);
  const loop = h0 >= 2 * p.L - 1e-9;
  const thMax = loop ? Math.PI : Math.acos(clamp(1 - h0 / p.L, -1, 1));
  return { h0, loop, thMax };
}
const ampX = p => {
  const { thMax } = maxReach(p);
  return p.L * Math.sin(Math.min(thMax, Math.PI / 2));
};

// Pendolo armonico di confronto: θ₀ cos ωt + (v₀ / Lω) sin ωt, oppure raccordato dopo un cambio in corsa.
function harm(p, s) {
  const w = w0(p), h = s.hb;
  if (!h) return p.th0 * deg * Math.cos(w * s.t) + (p.v0 / (p.L * w)) * Math.sin(w * s.t);
  return h.th * Math.cos(w * (s.t - h.t)) + h.w / w * Math.sin(w * (s.t - h.t));
}

export default {
  id: 'pendulum',
  title: 'Pendolo semplice',
  subtitle: 'Piccole e grandi oscillazioni, lancio dal basso e piolo di Galileo',
  axes: true,   // niente numeri sulla griglia: sotto il pendolo scorre la traccia

  params: [
    { key: 'scene', type: 'select', label: 'Situazione', value: 'free', refit: true, options: [
      { value: 'free', label: 'Pendolo libero' },
      { value: 'peg', label: 'Con piolo (Galileo)' },
    ] },
    { key: 'L', label: 'Lunghezza del filo L', unit: 'm', min: 0.1, max: 50, step: 0.05, value: 1.5, tune: true },
    { key: 'pegPct', showIf: isPeg, label: 'Posizione del piolo d', unit: '%', min: 20, max: 80, step: 5, value: 55 },
    { key: 'th0', label: 'Angolo iniziale θ₀', unit: '°', min: -170, max: 170, step: 1, value: 20 },
    { key: 'v0', label: 'Velocità iniziale v₀', unit: 'm/s', min: -15, max: 15, step: 0.1, value: 0 },
    { key: 'm', label: 'Massa m', unit: 'kg', min: 0.1, max: 100, step: 0.1, value: 1, tune: true },
    { key: 'g', label: 'Gravità g', unit: 'm/s²', min: 1, max: 25, step: 0.01, value: 9.81, tune: true },
    { key: 'gam', label: 'Smorzamento γ', unit: '1/s', min: 0, max: 5, step: 0.01, value: 0, tune: true },
    { key: 'tMax', label: 'Durata della simulazione', unit: 's', min: 5, max: 300, step: 5, value: 30 },
    { key: 'showPhasor', type: 'toggle', label: 'Fasore (moto circolare)', value: false, live: true, refit: true },
    { key: 'showTrace', type: 'toggle', label: 'Traccia x(t)', value: true, live: true, refit: true },
    { key: 'showHarm', type: 'toggle', label: 'Confronto con il moto armonico', value: false, live: true },
    { key: 'showForce', type: 'toggle', label: 'Peso e sue componenti', value: false, live: true },
  ],

  presets: [
    { label: 'Piccole oscillazioni', values: { scene: 'free', L: 1.5, th0: 10, v0: 0, g: 9.81, gam: 0, showHarm: true, showTrace: true } },
    { label: 'Grandi oscillazioni', values: { scene: 'free', L: 1.5, th0: 120, v0: 0, g: 9.81, gam: 0, showHarm: true, showTrace: true } },
    { label: 'Pendolo con piolo (Galileo)', values: { scene: 'peg', L: 1.5, pegPct: 55, th0: 45, v0: 0, g: 9.81, gam: 0, showHarm: false, showTrace: true } },
    { label: 'Lancio dal punto più basso', values: { scene: 'free', L: 1.5, th0: 0, v0: 3.8, g: 9.81, gam: 0, showHarm: false, showTrace: true } },
    { label: 'Giro completo (v₀ ≥ √5gL)', values: { scene: 'free', L: 1.2, th0: 0, v0: 7.8, g: 9.81, gam: 0, showHarm: false, showTrace: false } },
    { label: 'Pendolo che batte il secondo', values: { scene: 'free', L: 0.99, th0: 8, v0: 0, g: 9.81, gam: 0, showTrace: true } },
    { label: 'Sulla Luna', values: { scene: 'free', L: 1.5, th0: 20, v0: 0, g: 1.62, gam: 0, showTrace: true } },
    { label: 'Smorzato', values: { scene: 'free', L: 1.5, th0: 40, v0: 0, g: 9.81, gam: 0.15, showTrace: true } },
  ],

  view(p) {
    const A = Math.max(ampX(p), 0.35 * p.L), { thMax } = maxReach(p);
    const above = Math.max(0, -Math.cos(thMax)) * p.L;
    const top = Math.max(0.18 * p.L + above + bobR(p), p.showPhasor ? 0.2 * p.L + 2 * A + 0.1 * p.L : 0);
    const low = p.L + bobR(p), span = Math.max(p.L, ampX(p)) * 1.15;
    return { xmin: -span, xmax: span, ymin: -low - (p.showTrace ? 0.7 * (low + top) : 0.15 * p.L), ymax: top };
  },

  init(p) {
    const th = p.th0 * deg, L0 = effL(p, th), [x] = bobPos(p, th);
    return { t: 0, th, w: p.v0 / L0, trace: [[0, x]], tExt: Math.abs(p.v0) < 1e-6 ? 0 : null, Tm: null, hb: null, tEnd: p.tMax };
  },

  // In corsa θ e ω non saltano; il periodo si rimisura da capo, dal prossimo estremo.
  retune(s, p, old) {
    if (p.L === old.L && p.g === old.g) return;
    const d = 1e-5, th = harm(old, s);
    s.hb = { t: s.t, th, w: (harm(old, { ...s, t: s.t + d }) - harm(old, { ...s, t: s.t - d })) / (2 * d) };
    s.tExt = null; s.Tm = null;
  },

  step(s, dt, p) {
    const integ = (th0, w0, h, Lcur) => rk4([th0, w0], h, ([th, w]) => [w, -(p.g / Lcur) * Math.sin(th) - p.gam * w]);
    const L1 = effL(p, s.th);
    let [th, w] = integ(s.th, s.w, dt, L1);

    // Con il piolo, al passaggio per la verticale (θ = 0) il filo cambia lunghezza conservando la velocità v = L·ω.
    if (isPeg(p) && wrapped(p, s.th) !== wrapped(p, th)) {
      const thB = Math.abs(th) < Math.PI ? 0 : TWO_PI, inside = wrapped(p, th);   // verticale attraversata
      const u = clamp(Math.abs(s.th - thB) / (Math.abs(s.th - thB) + Math.abs(th - thB) + 1e-12), 0, 1);
      const [, wm] = integ(s.th, s.w, dt * u, L1);
      const L2 = inside ? pegL(p) : p.L;
      const w2 = wm * (L1 / L2);   // v = L1·wm = L2·w2 → energia esattamente conservata
      [th, w] = integ(thB + Math.sign(th - thB) * 1e-9, w2, dt * (1 - u), L2);
    }

    // Periodo misurato: due volte l'intervallo tra due estremi consecutivi (dove ω cambia segno).
    if (s.w !== 0 && Math.sign(w) !== Math.sign(s.w) && w !== 0) {
      const tc = s.t + dt * Math.abs(s.w) / (Math.abs(s.w) + Math.abs(w));
      if (s.tExt != null) s.Tm = 2 * (tc - s.tExt);
      s.tExt = tc;
    }
    Object.assign(s, { th, w, t: s.t + dt });
    if (s.t - s.trace[s.trace.length - 1][0] >= TRACE_DT - 1e-9) s.trace.push([s.t, bobPos(p, th)[0]]);
  },

  done: s => s.t >= s.tEnd,

  sample(s, p) {
    const Lc = effL(p, s.th), h = heightOf(p, s.th), v = s.w * Lc;
    const K = 0.5 * p.m * v * v, U = p.m * p.g * h;
    return { t: s.t, th: s.th / deg, thH: harm(p, s) / deg, x: bobPos(p, s.th)[0], K, U, E: K + U };
  },

  graphs: [
    { title: 'Angolo', series: [{ key: 'th', label: 'θ (°)', color: 'vel' }, { key: 'thH', label: 'θ armonico (°)', color: 'muted' }] },
    { title: 'Spostamento orizzontale', series: [{ key: 'x', label: 'x (m)', color: 'vel' }] },
    { title: 'Energia', series: [{ key: 'K', label: 'K cinetica (J)', color: 'vel' }, { key: 'U', label: 'U potenziale (J)', color: 'normal' }, { key: 'E', label: 'E meccanica (J)', color: 'friction' }] },
  ],

  // La pallina per il diagramma di corpo libero: peso, tensione lungo il tratto attivo del filo, attrito.
  bodies(s, p, { scale, size }) {
    const fresh = s.t === 0, th = fresh ? p.th0 * deg : s.th, Lc = effL(p, th);
    const w = fresh ? p.v0 / Lc : s.w, m = p.m, g = p.g;
    const [bx, by] = bobPos(p, th);
    const T = m * (g * Math.cos(th) + Lc * w * w), ux = -Math.sin(th), uy = Math.cos(th);
    const forces = [{ name: 'P', fx: 0, fy: -m * g, color: 'weight' }, { name: 'T', fx: T * ux, fy: T * uy, color: 'tension' }];
    if (p.gam > 0) { const f = -m * p.gam * Lc * w; forces.push({ name: 'F_a', fx: f * Math.cos(th), fy: f * Math.sin(th), color: 'friction' }); }
    const sx = forces.reduce((a, f) => a + f.fx, 0), sy = forces.reduce((a, f) => a + f.fy, 0);
    return [{ key: 'bob', title: '\\text{la pallina}', x: bx, y: by, rPx: Math.max(bobR(p) * size('bob') * scale, 10), m,
      forces, a: [sx / m, sy / m], v: [Lc * w * Math.cos(th), Lc * w * Math.sin(th)], color: 'weight' }];
  },

  handles(s, p) {
    const [bx, by] = bobPos(p, p.th0 * deg);
    return [{ id: 'bob', x: bx, y: by }];
  },

  drag(id, wx, wy, p) {
    if (id !== 'bob') return;
    if (isPeg(p) && wx < 0) {
      const d = pegD(p);
      p.th0 = clamp(Math.round(Math.atan2(wx, -(wy + d)) / deg), -170, 170);
      return;
    }
    p.L = clamp(Math.round(Math.hypot(wx, wy) * 20) / 20, 0.1, 50);
    p.th0 = clamp(Math.round(Math.atan2(wx, -wy) / deg), -170, 170);
  },

  mount() { stage.reset(); },

  draw(P, s, p, ui) {
    const S = stage.begin(P, ui), M = S.M, w = w0(p), sc = P.cam.scale;
    const fresh = s.t === 0, th = fresh ? p.th0 * deg : s.th, Lc = effL(p, th);
    const om = fresh ? p.v0 / Lc : s.w;
    const [bx, by] = bobPos(p, th), r = bobR(p) * (ui.size?.('bob') ?? 1);
    const peg = isPeg(p), d = pegD(p), Lp = pegL(p), wrap = wrapped(p, th);

    // Soffitto e verticale per il punto di sospensione.
    const cw = Math.max(0.25 * p.L, 40 / sc);
    wallM(P, [-cw, 0], [cw, 0], { nx: 0, ny: -1 });
    P.line([[0, 0], [0, -p.L - r * 1.5]], { color: 'muted', width: 1, dash: [3, 5], alpha: 0.55 });

    // Con il piolo: linea orizzontale della quota iniziale h₀ (dimostra la conservazione dell'energia!) e il piolo.
    if (peg) {
      const { h0 } = maxReach(p), yh = -p.L + h0;
      if (h0 > 0.01 * p.L && h0 < 2 * p.L) {
        const xr = Math.max(p.L * 0.9, ampX(p) + 0.15 * p.L);
        P.line([[-xr, yh], [xr, yh]], { color: 'normal', width: 1.1, dash: [5, 5], alpha: 0.55 });
        const [hx, hy] = P.S(xr, yh);
        tex(P, hx - 4, hy - 10, 'h_0', { size: 14, color: M.vec.normal, halo: M.bg, align: 'right', alpha: 0.85 });
      }
      if (fresh && d * sc > 34) {
        brace(P, [0, 0], [0, -d], symVal(P, 'd', uq('m', d)),
          { side: -1, gap: 10, grow: S.grow('braceD', 0.75), color: M.muted, alpha: 0.85 });
      }
    }

    // Confronto con il moto armonico (solo pendolo libero).
    if (p.showHarm && !peg) {
      const thH = fresh ? p.th0 * deg : harm(p, s), hx = p.L * Math.sin(thH), hy = -p.L * Math.cos(thH);
      const a = S.grow('harm', 0.6) * 0.45;
      P.line([[0, 0], [hx, hy]], { color: 'muted', width: 1.2, alpha: a });
      P.circle(hx, hy, r * sc, { stroke: M.muted, width: 1.6, alpha: a * 1.6 });
    }

    // Filo (spezzato sul piolo quando θ < 0) e angolo θ dalla verticale.
    const pivY = wrap ? -d : 0;
    if (wrap) {
      P.line([[0, 0], [0, -d]], { color: 'text', width: 1.6 });
      P.line([[0, -d], [bx, by]], { color: 'text', width: 1.6 });
    } else {
      P.line([[0, 0], [bx, by]], { color: 'text', width: 1.6 });
    }
    const thm = ((th + Math.PI) % TWO_PI + TWO_PI) % TWO_PI - Math.PI;
    if (Math.abs(thm) > 0.03) {
      angleMark(P, 0, pivY, Math.min(46, 0.4 * Lc * sc), -Math.PI / 2, -Math.PI / 2 + thm,
        symVal(P, wrap ? '\\theta\'' : '\\theta', degTeX(Math.abs(thm))), { color: M.text, alpha: 0.9 });
    }
    // Lunghezza del filo a simulazione ferma.
    if (fresh && !wrap && p.L * sc > 60) {
      const sd = th >= 0 ? -1 : 1;
      brace(P, [0, 0], [bx, by], symVal(P, 'L', uq('m', p.L)), { side: sd, gap: 8, grow: S.grow('braceL', 0.8), color: M.text, alpha: 0.75 });
    }
    P.circle(0, 0, 3, { fill: 'text' });
    if (peg) {
      P.circle(0, -d, 5.5, { fill: M.vec.acc, stroke: M.bg, width: 1.5 });
    }

    ballM(P, M, bx, by, { r, color: 'red', grow: S.born('bob'), spin: th - Math.PI / 2 });

    // Velocità iniziale v₀ a simulazione ferma (tangente all'arco).
    if (fresh && Math.abs(p.v0) > 1e-3) {
      const Lv = arrowPx(p.v0, Math.max(Math.abs(p.v0), 4), { min: 34, max: 95 }) / sc * Math.sign(p.v0);
      const tx = Math.cos(th), ty = Math.sin(th);
      P.arrow(bx, by, bx + tx * Lv, by + ty * Lv, { color: 'vel', key: 'v0', width: 3.2, label: 'v_0' });
    }

    // Peso e componenti: quella tangente al filo, m g sin θ, è la forza di richiamo.
    if (p.showForce && ui.sel !== 'bob') {
      const W = p.m * p.g, L1 = arrowPx(W, W, { min: 40, max: 90 }) / sc;
      P.arrow(bx, by, bx, by - L1, { color: 'weight', key: 'P', width: 3.5, label: 'P' });
      const tx = Math.cos(th), ty = Math.sin(th), Ft = -Math.sin(th);
      const Lt = L1 * Ft, nx = -Math.sin(th), ny = Math.cos(th), Ln = L1 * Math.cos(th);
      if (Math.abs(Lt) * sc > 6) P.arrow(bx, by, bx + tx * Lt, by + ty * Lt, { color: 'weight', key: 'Pt', width: 2.5, dash: [5, 4], alpha: 0.85, label: 'P_t' });
      if (Math.abs(Ln) * sc > 6) P.arrow(bx, by, bx - nx * Ln, by - ny * Ln, { color: 'weight', key: 'Pn', width: 2, dash: [5, 4], alpha: 0.5 });
    }

    // Fasore: centrato sopra il punto di sospensione, la sua ombra orizzontale segue la pallina.
    if (p.showPhasor) {
      const A = Math.max(ampX(p), 0.35 * p.L), cy = 0.2 * p.L + A;
      const vx = Lc * Math.cos(th) * om, R = Math.hypot(bx, vx / w);
      phasor(P, 0, cy, R, bx, cy - vx / w, by, { grow: S.grow('phasor', 1.1), color: M.vec.vel });
    }

    // Grafico x(t) sotto la pallina: circa tre periodi, poi la carta scorre.
    if (p.showTrace) {
      const [, gy] = P.S(0, -p.L - r), A = Math.max(ampX(p), Math.abs(bx), 0.05 * p.L);
      chartBelow(P, fresh ? [] : s.trace, fresh ? 0 : s.t, { top: gy + 24, vmin: -A, vmax: A, tSpan: 3 * TWO_PI / w,
        color: M.vec.vel, grow: S.grow('trace', 0.9), nowV: bx, link: P.S(0, by)[1] + 12 });
    }

    if (fresh) P.handle(bx, by, ui.active === 'bob');
  },

  // Condizione mostrata sulla scena: la decide la quota massima h₀ che l'energia iniziale permette.
  regime(s, p) {
    const { h0, thMax } = maxReach(p), peg = isPeg(p), l = peg ? pegL(p) : p.L, L = peg ? "L'" : 'L', h = `h_0=${uq('m', h0)}`;
    if (h0 < 1e-9) return null;
    if (p.gam > 0) return { key: 'damp', color: 'friction', title: '\\text{Oscillazioni smorzate}', why: '\\text{l’energia cala a ogni oscillazione}' };
    if (h0 >= 2.5 * l - 1e-9) return { key: 'loop', color: 'vel', title: peg ? '\\text{Giro completo attorno al piolo}' : '\\text{Giro completo}', why: `${h}\\ge\\frac{5}{2}${L}` };
    if (h0 >= 2 * l - 1e-9) return { key: 'rod', color: 'tension', title: '\\text{Gira solo con un’asta rigida}', why: `2${L}\\le ${h}<\\frac{5}{2}${L}` };
    if (h0 > l + 1e-9) return { key: 'slack', color: 'tension', title: '\\text{Un filo si affloscerebbe}', why: `${L}<${h}<\\frac{5}{2}${L}` };
    if (peg) return { key: 'same', color: 'vel', title: '\\text{Risale alla stessa quota}', why: `${h}\\le ${L}` };
    const th = `\\theta_{max}=${tn(thMax / deg, 1)}°`;
    return thMax <= 15 * deg + 1e-9
      ? { key: 'small', color: 'vel', title: '\\text{Piccole oscillazioni: moto armonico}', why: `${th}:\\ \\sin\\theta\\approx\\theta` }
      : { key: 'big', color: 'acc', title: guided() ? '\\text{Grandi oscillazioni}' : '\\text{Grandi oscillazioni: il periodo si allunga}', why: `${th}:\\ \\sin\\theta<\\theta` };
  },

  formulas(s, p) {
    const w = w0(p), T0 = TWO_PI / w, th0 = Math.abs(p.th0) * deg, peg = isPeg(p);
    const d = pegD(p), Lp = pegL(p), Tpeg = Math.PI * (Math.sqrt(p.L / p.g) + Math.sqrt(Lp / p.g));
    const Lc = effL(p, s.th), h = heightOf(p, s.th), v = s.w * Lc;
    const K = 0.5 * p.m * v * v, U = p.m * p.g * h;
    const Ttens = p.m * (p.g * Math.cos(s.th) + Lc * s.w * s.w);
    const { h0, loop, thMax } = maxReach(p), hasV0 = Math.abs(p.v0) > 1e-6;
    const Tapprox = T0 * (1 + th0 * th0 / 16);
    const big = !peg && (thMax > 15 * deg);
    const vRod = 2 * Math.sqrt(p.g * p.L), vRope = Math.sqrt(5 * p.g * p.L);
    const pegCos = 1 - h0 / Lp, pegLoop = peg && pegCos <= -1;
    const pegMaxDeg = peg && !pegLoop ? Math.acos(clamp(pegCos, -1, 1)) / deg : null;

    return [
      peg && { h: 'Pendolo con piolo' },
      peg && { key: true, tex: `L'=L-d=${uq('m', Lp)}\\qquad ${C('vel', 'T_0')}=\\pi\\sqrt{\\dfrac{L}{g}}+\\pi\\sqrt{\\dfrac{L'}{g}}=${uq('s', Tpeg)}` },
      peg && !pegLoop && { tex: `h_0=${uq('m', h0)}\\qquad \\theta'_{\\max}=${tn(pegMaxDeg, 1)}°` },
      peg && pegLoop && (h0 >= 2.5 * Lp - 1e-9
        ? { tex: `h_0=${uq('m', h0)}\\ge \\tfrac52 L':\\ \\text{la pallina gira attorno al piolo}`, cls: 'ok' }
        : { tex: `2L'\\le h_0=${uq('m', h0)}<\\tfrac52 L':\\ \\text{gira solo con un'asta, un filo si affloscia}`, cls: 'warn' }),
      !peg && { h: 'Piccole oscillazioni' },
      !peg && { key: true, tex: `${C('vel', 'T_0')}=2\\pi\\sqrt{\\dfrac{L}{${C('weight', 'g')}}}=${uq('s', T0)}` },
      !peg && { tex: `\\omega=\\sqrt{\\dfrac{g}{L}}=${uq('rad/s', w)}\\qquad f=${uq('Hz', 1 / T0)}` },
      hasV0 && !peg && { h: 'Lancio con velocità iniziale' },
      hasV0 && !peg && !loop && { key: true, tex: `h_{\\max}=${uq('m', h0)}\\qquad \\theta_{\\max}=${tn(thMax / deg, 1)}°` },
      hasV0 && !peg && loop && { key: true, tex: `v_{\\text{asta}}=2\\sqrt{gL}=${uq('m/s', vRod)}\\qquad v_{\\text{filo}}=\\sqrt{5gL}=${uq('m/s', vRope)}` },
      { h: 'Periodo misurato' },
      { key: !peg && !hasV0, tex: s.Tm ? `${C('acc', 'T')}=${uq('s', s.Tm)}\\quad(${tn(100 * (s.Tm / (peg ? Tpeg : T0) - 1), 1)}\\%\\ \\text{rispetto a } T_0)` : `${C('acc', 'T')}=\\ ?\\quad\\text{(${loop ? 'rotazione continua' : s.t > 0 ? 'si misura tra due estremi' : 'avvia la simulazione'})}` },
      big && !hasV0 && !s.hb && { tex: `T\\approx T_0\\left(1+\\dfrac{\\theta_0^2}{16}\\right)=${uq('s', Tapprox)}` },
      { h: 'Istante attuale' },
      { tex: `t=${uq('s', s.t)}\\qquad \\theta=${tn(s.th / deg, 1)}°\\qquad v=${uq('m/s', v)}` },
      { tex: `${C('tension', 'T_{\\text{filo}}')}=m\\left(g\\cos\\theta+\\dfrac{v^2}{L}\\right)=${uq('N', Ttens)}` },
      { tex: `K=${uq('J', K)}\\qquad U=${uq('J', U)}` },
      Ttens < -1e-4 && { tex: `T_{\\text{filo}}<0:\\ \\text{un filo si affloscerebbe (serve un'asta o }v_0\\ge\\sqrt{5gL}\\text{)}`, cls: 'warn' },
      big && !loop && { tex: `\\theta_{\\max}=${tn(thMax / deg, 0)}°:\\ \\sin\\theta\\not\\approx\\theta,\\ \\text{il moto non è armonico}`, cls: 'warn' },
    ].filter(Boolean);
  },

  derivation(p) {
    const sg = p.th0 < 0 ? -1 : 1;
    const xClear = Math.max(0.45 * p.L, p.L * Math.sin(Math.abs(p.th0) * Math.PI / 180) + 0.15);
    return {
      id: 'T', title: 'Periodo delle piccole oscillazioni',
      anchor: [-sg * xClear, -0.45 * p.L], side: sg > 0 ? 'left' : 'right',
      steps: [
        { tex: 'm L ' + CT('acc', '\\alpha') + ' = - m ' + CT('weight', 'g') + ' \\sin\\theta', note: 'Equazione del moto lungo l’arco' },
        { indicate: 'm', note: 'La massa m si semplifica: il periodo non dipende dalla massa' },
        { tex: CT('acc', '\\alpha') + ' = -\\frac{' + CT('weight', 'g') + '}{L} \\sin\\theta', note: 'Accelerazione angolare' },
        { tex: CT('acc', '\\alpha') + ' \\approx -\\frac{' + CT('weight', 'g') + '}{L} \\theta', note: 'Per piccoli angoli: sin θ ≈ θ (in radianti)' },
        { tex: CT('vel', '\\omega') + '^2 = \\frac{' + CT('weight', 'g') + '}{L}', note: 'Moto armonico semplice con pulsazione ω' },
        { tex: CT('acc', 'T') + ' = \\frac{2\\pi}{' + CT('vel', '\\omega') + '} = 2\\pi\\sqrt{\\frac{L}{' + CT('weight', 'g') + '}}', note: 'Il periodo dipende solo da L e da g' },
        { box: '2\\pi\\sqrt{\\frac{L}{' + CT('weight', 'g') + '}}', note: 'Legge di isocronismo di Galileo' },
      ],
    };
  },

  // Lezione guidata (vedi core/guide.js): la forza di richiamo, il periodo, i grandi angoli, l'energia e il piolo di Galileo.
  lesson: {
    base: { scene: 'free', L: 1.5, pegPct: 55, th0: 20, v0: 0, m: 1, g: 9.81, gam: 0, tMax: 60, showPhasor: false, showTrace: true, showHarm: false, showForce: false },
    steps: [
      { title: 'Che cosa lo riporta giù', play: true, set: { th0: 40, showForce: true },
        say: 'Il filo può solo tirare lungo sé stesso. Del $[weight peso]$ resta la parte lungo l’arco, $[weight P_t] = -mg\\sin\\theta$: riporta sempre la pallina verso il basso e in fondo si annulla.' },
      { title: 'Quasi una molla', play: true, set: { th0: 10, showHarm: true }, derive: 'T',
        say: 'Per angoli piccoli $\\sin\\theta$ e $\\theta$ quasi coincidono: la forza cresce in proporzione allo spostamento, come in una molla. Il moto è armonico, con $\\omega = \\sqrt{g/L}$.' },
      { title: 'Conta solo il filo', set: { L: 5, th0: 10 }, sym: 'L', derive: 'T',
        say: 'Il periodo è $[vel T_0] = 2\\pi\\sqrt{L/g}$. La massa si è semplificata: una pallina più pesante oscilla nello stesso tempo. Con 5 m di filo il periodo è 4,5 s.',
        goal: { ask: 'Prova tu: quanto deve essere lungo il filo per oscillare in 10 s?', only: ['L'], test: p => Math.abs(TWO_PI / w0(p) - 10) <= 0.25,
          ok: 'Circa 25 m, cinque volte tanto. Il periodo cresce con la radice della lunghezza, quindi molto più piano del filo.' } },
      { title: 'Lo stesso pendolo sulla Luna', play: true, set: { g: 1.62 }, sym: 'g',
        say: 'Lassù $[weight g]$ è sei volte più debole e il richiamo anche. Lo stesso filo da 1,5 m impiega 6 s invece di 2,5 s: misurando un periodo si misura la gravità.' },
      { title: 'Se l’angolo è grande', play: true, set: { th0: 85, showHarm: true }, sym: 'th0',
        say: 'La pallina grigia segue il moto armonico, quella vera resta indietro: a 85° $\\sin\\theta$ è un terzo più piccolo di $\\theta$, il richiamo è più debole e il periodo si allunga.',
        goal: { ask: 'Prova tu: riduci $\\theta_0$ finché le due palline vanno insieme.', only: ['th0'], test: p => Math.abs(p.th0) <= 15 && p.th0 !== 0,
          ok: 'Fino a circa 15° la differenza fra $\\sin\\theta$ e $\\theta$ è dell’1%. Solo lì il periodo non dipende dall’ampiezza.' } },
      { title: 'Lanciato dal basso', play: true, set: { th0: 0, v0: 3.8 }, sym: 'v0',
        say: 'Ora l’energia è tutta nella $[vel velocità]$ iniziale. Salendo diventa quota: la pallina si ferma dove $mgh = \\frac{1}{2}mv_0^2$, qui a 0,74 m dal punto più basso.' },
      { title: 'Il giro completo', set: { L: 1.2, th0: 0, v0: 5, showTrace: false }, sym: 'v0',
        say: 'Per girare non basta arrivare in cima. Lassù la pallina deve andare ancora abbastanza veloce da tenere teso il filo.',
        goal: { ask: 'Prova tu: aumenta $[vel v_0]$ finché il giro riesce col filo teso.', only: ['v0'], test: p => Math.abs(p.v0) >= Math.sqrt(5 * p.g * p.L),
          ok: 'Serve $[vel v_0] \\ge \\sqrt{5gL}$, qui 7,7 m/s. Premi ▶ per vederlo. Con un’asta rigida, che può anche spingere, basterebbe $2\\sqrt{gL}$.' } },
      { title: 'Il piolo di Galileo', play: true, set: { scene: 'peg', th0: 45 },
        say: 'Un piolo ferma il filo a metà strada e da quel lato il pendolo diventa più corto. Il piolo non compie lavoro, perciò la pallina risale alla stessa quota $[normal h_0]$, fino alla linea tratteggiata.' },
      { title: 'Avvolgersi al piolo', set: { scene: 'peg', pegPct: 75, th0: 40 }, sym: 'th0',
        say: 'Il piolo adesso è più in basso e resta un pezzo di filo corto. Per girargli attorno serve meno energia, e l’energia qui viene solo dalla quota di partenza.',
        goal: { ask: 'Prova tu: alza la pallina, senza superare l’orizzontale, finché gira attorno al piolo.', only: ['th0'], test: p => p.th0 <= 90 && maxReach(p).h0 >= 2.5 * pegL(p),
          ok: 'Da circa 68° in su. È la stessa regola di prima: la quota iniziale deve essere almeno $\\frac{5}{2}$ del filo rimasto.' } },
    ],
  },

  theory: `
<h2>Pendolo semplice</h2>
<p>Una pallina di massa $m$ appesa a un filo inestensibile di lunghezza $L$, spostata dalla verticale di un angolo $\\theta_0$ e lasciata andare, oscilla avanti e indietro. Le forze sono il peso $\\vec P$ e la tensione del filo. La componente tangente del peso</p>
$$P_t = -m g \\sin\\theta$$
<p>riporta la pallina verso il basso: è la <b>forza di richiamo</b>.</p>

<h3>Piccole oscillazioni</h3>
<p>Per angoli piccoli (in radianti) $\\sin\\theta \\approx \\theta$, e lo spostamento lungo l'arco è $s = L\\theta$. Allora $a = -\\frac{g}{L}\\,s$, che è un moto <b>armonico</b>:</p>
$$\\theta(t) = \\theta_0\\cos(\\omega t) \\qquad T_0 = 2\\pi\\sqrt{\\frac{L}{g}}$$
<div class="box">Il periodo <b>non dipende dalla massa</b> e, per piccole oscillazioni, nemmeno dall'ampiezza (Galileo, il lampadario del Duomo di Pisa).</div>

<h3>Grandi oscillazioni</h3>
<p>Quando $\\theta_0$ supera una quindicina di gradi, $\\sin\\theta$ è sensibilmente più piccolo di $\\theta$: la forza di richiamo è più debole di quella armonica e il pendolo impiega <b>più tempo</b>:</p>
$$T \\approx T_0\\left(1 + \\frac{\\theta_0^2}{16}\\right)$$

<h3>Lancio dal punto più basso e giro della morte</h3>
<p>Per conservazione dell'energia, una pallina lanciata dal punto più basso ($\\theta_0 = 0$) con velocità $v_0$ sale fino all'altezza $h_{\\max} = v_0^2 / (2g)$, cioè fino all'angolo $\\cos\\theta_{\\max} = 1 - \\frac{v_0^2}{2gL}$.</p>
<ul>
  <li>Con un'<b>asta rigida</b>, per arrivare in cima ($h = 2L$) e fare il giro completo basta $v_0 &gt; 2\\sqrt{gL}$.</li>
  <li>Con un <b>filo flessibile</b>, la tensione in cima deve restare non negativa ($T = m v_{\\text{cima}}^2/L - mg \\ge 0$), il che richiede $v_{\\text{cima}} \\ge \\sqrt{gL}$ e quindi alla base $v_0 \\ge \\sqrt{5gL}$.</li>
</ul>

<h3>Pendolo con piolo (esperimento di Galileo)</h3>
<p>Se un piolo fermo sulla verticale a distanza $d$ dal perno intercetta il filo, il tratto libero si accorcia a $L' = L - d$. Il piolo non compie lavoro, quindi l'energia meccanica si conserva e la pallina risale <b>esattamente alla stessa quota</b> $h_0$ da cui è partita, con un angolo maggiore $\\theta'_{\\max}$ dato da $L'(1 - \\cos\\theta'_{\\max}) = L(1 - \\cos\\theta_0)$. Per piccole oscillazioni il periodo è la media dei due:</p>
$$T_0 = \\pi\\sqrt{\\frac{L}{g}} + \\pi\\sqrt{\\frac{L - d}{g}}$$

<h3>Prova con la simulazione</h3>
<ol>
  <li>Scegli «Pendolo con piolo (Galileo)»: osserva che sul lato sinistro la pallina risale esattamente fino alla linea verde $h_0$.</li>
  <li>Prova «Lancio dal punto più basso» e confronta $\\theta_{\\max}$ con $\\arccos(1 - v_0^2/2gL)$.</li>
  <li>In «Giro completo» abbassa $v_0$ tra $2\\sqrt{gL}$ e $\\sqrt{5gL}$: la tensione del filo diventa negativa in cima (un filo si affloscerebbe).</li>
  <li>Con «Grandi oscillazioni» confronta $T$ misurato con $T_0$.</li>
</ol>

<h3>Esercizi</h3>
<details><summary>1. Calcola il periodo di un pendolo lungo 2 m.</summary>
<p>$T_0 = 2\\pi\\sqrt{2/9{,}81} \\approx 2{,}84$ s.</p></details>
<details><summary>2. Un pendolo lungo 1,5 m incontra un piolo a $d = 0{,}75$ m sotto il perno. Qual è il periodo delle piccole oscillazioni?</summary>
<p>$L' = 0{,}75$ m; $T_0 = \\pi\\sqrt{1{,}5/9{,}81} + \\pi\\sqrt{0{,}75/9{,}81} \\approx 1{,}23 + 0{,}87 = 2{,}10$ s.</p></details>
<details><summary>3. Che velocità minima $v_0$ serve alla base di un pendolo a filo lungo 1,2 m per fare un giro completo mantenendo il filo teso?</summary>
<p>$v_0 = \\sqrt{5 g L} = \\sqrt{5 \\cdot 9{,}81 \\cdot 1{,}2} \\approx 7{,}67$ m/s.</p></details>
<details><summary>4. Un pendolo lungo 1 m parte da 30°. Con che velocità passa per il punto più basso?</summary>
<p>$v = \\sqrt{2 \\cdot 9{,}81 \\cdot 1 \\cdot (1 - \\cos 30^\\circ)} \\approx 1{,}62$ m/s.</p></details>
`,
};
