import { rk4, tn, clamp } from '../core/math.js';
import { blockM, tex, texBox, palette } from '../core/manim.js';
import { forceScale, scaleBar } from '../core/forces.js';
import { camera3d, background3d, orbit3d } from '../core/view3d.js';
import { solidScene } from '../core/solid3d.js';
import { uq, un } from '../core/units.js';
import { Stage, brace, C, arrowPx, symVal, rate01, degTeX, angleMark } from '../core/annot.js';
import { chartBelow, chartRight, phasor, coilSpring, wallM, energyBars } from '../core/osc.js';

const stage = new Stage(), back = background3d('spring', { default3d: true, labels: false });
const lessonOn = () => ['guided', 'lesson', 'deriving', 'clean-capture'].some(c => document.body.classList.contains(c));
// Modello pieno in 3D; con il fasore resta il disegno piatto, perché la circonferenza sta nel piano del moto.
const narrow = () => typeof innerWidth === 'number' && innerWidth <= 680;   // formule sopra la scena, non di fianco
const solid = p => !!p.show3d && !p.showPhasor;
let view3 = null, ink = null;      // ultima camera 3D e palette, per toccare e trascinare a camera girata
// Frecce accese all'inizio: solo quelle che decidono il moto. Le altre si accendono dai simboli accanto al blocco.
const on = new Set(['Fel', 'F', 'Fv', 'vert:P']);
const keyOf = (p, id) => (id === 'P' && isVert(p) ? 'vert:P' : id);
const lit = (p, id) => on.has(keyOf(p, id)) && !(lessonOn() && (id === 'sum' || id === 'v'));
// Larghezza della colonna delle formule sopra la scena (0 se non ci sono o se il pannello aperto ha già il suo spazio).
const column = () => (narrow() || ['insp-open', 'lesson', 'deriving', 'clean-capture'].some(c => document.body.classList.contains(c)) ? 0 : 330);
const TWO_PI = 2 * Math.PI;
const LS = 1.0, LS_SER = 1.4, BW = 0.4, BH = 0.4;     // lunghezza a riposo della molla, larghezza e altezza del blocco (m)
const TRACE_DT = 1 / 60;

const guided = () => document.body.classList.contains('guided');
const isVert = p => p.scene === 'vert';
const isSer = p => p.scene === 'series';
const isPar = p => p.scene === 'parallel';
const isPair = p => isSer(p) || isPar(p);

// Costante elastica equivalente: in serie 1/k_eq = 1/k1 + 1/k2, in parallelo k_eq = k1 + k2.
const kEq = p => (isSer(p) ? (p.k * p.k2) / (p.k + p.k2) : isPar(p) ? p.k + p.k2 : p.k);
const w0 = p => Math.sqrt(kEq(p) / p.m);
const restLen = p => (isSer(p) ? LS_SER : LS);
const wallX = p => -(restLen(p) + BW / 2);

// Molla verticale: allungamento statico Δy_eq = m g / k; la quota di equilibrio O è a y = 0, quella a riposo sopra di Δy_eq.
const dEq = p => (isVert(p) ? p.m * p.g / p.k : 0);
const dDraw = p => Math.min(dEq(p), 0.9);
const yCeil = p => dDraw(p) + LS + BH / 2;

// Ampiezza attesa dell'oscillazione libera (tiene conto anche di v₀ ≠ 0).
const ampFree = p => Math.hypot(p.x0, p.v0 / w0(p));
const ampView = p => Math.max(ampFree(p), 0.25);

function accel(p, x, v, t) {
  return (-kEq(p) * x - p.b * v + p.F0 * Math.cos(TWO_PI * p.ff * t)) / p.m;
}

// Verifica se le spire vanno a contatto o la molla si allunga oltre il limite fisico del disegno.
function hitLimit(p, x) {
  if (isVert(p)) return (LS + dDraw(p) - x) < 0.12 * LS || x < -1.15 * LS;
  if (isSer(p)) {
    const fMax = Math.max(p.k, p.k2) / (p.k + p.k2);
    return Math.abs(x) > 0.9 * LS_SER || (-x * fMax) > 0.45 * LS_SER;
  }
  return Math.abs(x) > 0.9 * LS;
}

/* ---------------- Modello pieno ---------------- */

const DEPTH = 0.36, ZT = 0.33, SLAB = 0.07;      // profondità del blocco; mezza profondità e spessore della guida
// Più la molla è rigida, più il filo è grosso: a pari spire e raggio k cresce con la quarta potenza del diametro.
const wire = k => 0.0105 * clamp((k / 40) ** 0.25, 0.55, 2.3);
const at3 = (p, x, y) => (solid(p) && view3 ? view3.p(x, y, 0) : [x, y]);
function solids(p, x, kz, A, M) {
  const w = BW * kz, h = BH * kz, box = (c, s, color, o) => ({ c, s, color, ...o });
  if (isVert(p)) {
    const yc = yCeil(p), low = -Math.max(ampView(p) + BH / 2 + 0.35, 0.85);
    return { unit: 0.42, floor: low - 0.12, cx: 0.2, far: 8, boxes: [box([0, x, 0], [w, h, DEPTH * kz], 'blue'), box([0, yc + 0.05, 0], [0.95, 0.1, 0.5], 'solid')],
      springs: [{ a: [0, yc], b: [0, x + h / 2], n: 11, r: 0.078, wire: wire(p.k), color: 'steel' }] };
  }
  const xw = wallX(p), xl = x - w / 2, xr = Math.max(0.75, A + BW / 2 + 0.12);
  const boxes = [box([x, h / 2, 0], [w, h, DEPTH * kz], 'blue'), box([(xw - 0.12 + xr) / 2, -SLAB / 2, 0], [xr - xw + 0.12, SLAB, 2 * ZT], 'solid', { mu: clamp(p.b / 12, 0, 1) }), box([xw - 0.06, (BH + 0.14) / 2, 0], [0.12, BH + 0.14, 2 * ZT - 0.06], 'solid')];
  const c1 = M.springC, c2 = M.vec.tension, y = BH / 2;
  const springs = isSer(p) ? (() => { const xj = xw + LS_SER / 2 + (p.k2 / (p.k + p.k2)) * x; boxes.push(box([xj, y, 0], [0.035, 0.12, 0.12], 'steel')); return [{ a: [xw, y], b: [xj, y], n: 7, r: 0.075, wire: wire(p.k), color: c1 }, { a: [xj, y], b: [xl, y], n: 7, r: 0.075, wire: wire(p.k2), color: c2 }]; })()
    : isPar(p) ? [{ a: [xw, BH * 0.76], b: [xl, BH * 0.76], n: 10, r: 0.062, wire: wire(p.k), color: c1 }, { a: [xw, BH * 0.25], b: [xl, BH * 0.25], n: 10, r: 0.062, wire: wire(p.k2), color: c2 }]
      : [{ a: [xw, y], b: [xl, y], n: 11, r: 0.078, wire: wire(p.k), color: 'steel' }];
  return { unit: 0.42, floor: -SLAB, cx: (xw + xr) / 2, far: 8, boxes, springs };
}

// Freccia con il nome (e il valore, a blocco toccato) in punta.
function arrow(P, S, key, x, y, dx, dy, color, label, up = 0) {
  if (Math.hypot(dx, dy) * P.cam.scale < 3) return;
  P.arrow(x, y, x + dx, y + dy, { color, key, width: 3.6 });
  if (S.snap) return;
  const [a, b] = P.S(x + dx, y + dy), B = texBox(P, label, 17), g = rate01(S.grow('arr:' + key)), hor = Math.abs(dx) > Math.abs(dy);
  tex(P, hor ? a + Math.sign(dx) * Math.max(6, B.w / 2 - 6) : a + (up || 1) * (B.w / 2 + 11), hor ? b + (up < 0 ? 24 : -15) : b + (dy > 0 ? -4 : 8), label, { size: 17, color: P.M.vec[color], halo: P.M.bg, alpha: g });
}

// Tutte le frecce del blocco, nella stessa scala. La scala guarda la forza massima dell'oscillazione, così non cambia durante il moto.
function forces(P, S, s, p, ui, x, v, kz) {
  const keq = kEq(p), t = s.t, vert = isVert(p), A = Math.max(ampFree(p), s.amax ?? 0, Math.abs(x)), G = p.m * (vert ? p.g : 9.81), wt = w0(p);
  const Ff = p.F0 * Math.cos(TWO_PI * p.ff * t), Fv = -p.b * v, Fel = vert ? p.k * (dEq(p) - x) : -keq * x, a = accel(p, x, v, t);
  const weigh = lit(p, 'P') || lit(p, 'N'), top = [keq * A + (vert ? G : 0), p.F0, p.b * wt * A, weigh ? G : 0, 1e-3];
  const fs = forceScale(S, top), kf = fs.k / P.cam.scale, w = BW * kz / 2, h = BH * kz / 2;
  const nm = (sym, F, vec = `\\vec{${sym}}`) => (ui.sel ? `${sym}=${uq('N', Math.abs(F), 1)}` : vec);
  const put = (id, F, color, sym, at) => {
    if (!lit(p, id) || Math.abs(F) < 1e-6) return;
    if (vert) arrow(P, S, id, at * w, x + Math.sign(F) * h, 0, F * kf, color, nm(sym, F), at < 0 ? -1 : 1);
    else arrow(P, S, id, x + Math.sign(F) * w, BH * at, F * kf, 0, color, nm(sym, F), at < 0.4 || (id === 'Fel' && isSer(p) && F < 0) ? -1 : 1);
  };
  if (vert) { put('P', -G, 'weight', 'P', 0.34); put('Fel', Fel, 'spring', 'F_{el}', 0.34); }
  else {
    if (isPar(p)) { if (lit(p, 'Fel')) { put('Fel', -p.k * x, 'spring', 'F_1', 0.76); arrowLow(-p.k2 * x); } } else put('Fel', Fel, 'spring', 'F_{el}', 0.5);
    if (lit(p, 'P')) arrow(P, S, 'P', x, 0, 0, -G * kf, 'weight', nm('P', G), 1);
    if (lit(p, 'N')) arrow(P, S, 'N', x, 2 * h, 0, G * kf, 'normal', nm('N', G), 1);
  }
  function arrowLow(F) { if (Math.abs(F) > 1e-6) arrow(P, S, 'F2', x + Math.sign(F) * w, BH * 0.25, F * kf, 0, 'tension', nm('F_2', F), -1); }
  if (p.b > 0) put('Fv', Fv, 'friction', 'F_v', vert ? 0 : 0.2);
  if (p.F0 > 0) put('F', Ff, 'applied', 'F', vert ? 0 : 0.8);
  if (lit(p, 'sum')) { const F = p.m * a; vert ? arrow(P, S, 'sum', w + 0.09, x, 0, F * kf, 'acc', nm('\\Sigma F', F, '\\Sigma\\vec F'), 1) : arrow(P, S, 'sum', x, 2 * h + 0.3, F * kf, 0, 'acc', nm('\\Sigma F', F, '\\Sigma\\vec F'), 1); }
  if (lit(p, 'v')) { const k = 95 / Math.max(wt * A, 1e-6) / P.cam.scale; vert ? arrow(P, S, 'v', -w - 0.09, x, 0, v * k, 'vel', ui.sel ? `v=${uq('m/s', Math.abs(v))}` : '\\vec v', -1) : arrow(P, S, 'v', x, 2 * h + 0.16, v * k, 0, 'vel', ui.sel ? `v=${uq('m/s', Math.abs(v))}` : '\\vec v', 1); }
  if (!S.snap && !lessonOn()) scaleBar(P, fs, { alpha: 0.9 });
}

export default {
  id: 'spring',
  title: 'Massa e molla',
  flatKey: 'showPhasor',   // acceso, spegne la vista 3D: ha bisogno del disegno piatto
  subtitle: 'Oscillatore armonico, verticale, serie/parallelo, smorzato e forzato',
  drawBackground(ctx, cam, colors) {
    if (ctx.canvas.isConnected) { back(ctx, cam, colors); return; }
    ctx.fillStyle = palette(colors).bg; ctx.fillRect(0, 0, cam.w, cam.h);   // istantanee: disegno piatto su fondo pieno
  },
  orbit(dx, dy, p) { return orbit3d('spring', solid(p), dx, dy); },
  axes: true,   // niente numeri sulla griglia: la traccia scorre a fianco/sotto la scena

  params: [
    { key: 'scene', type: 'select', label: 'Situazione', value: 'horiz', refit: true, options: [
      { value: 'horiz', label: 'Orizzontale' },
      { value: 'vert', label: 'Verticale' },
      { value: 'series', label: 'In serie' },
      { value: 'parallel', label: 'In parallelo' },
    ] },
    { key: 'm', label: 'Massa m', unit: 'kg', min: 0.05, max: 50, step: 0.05, value: 1, tune: true, inView: true, quick: true, snap: () => (guided() ? [20] : []) },
    { key: 'k', label: 'Costante elastica k (o k₁)', unit: 'N/m', min: 1, max: 2000, step: 1, value: 40, tune: true, inView: true, quick: true },
    { key: 'k2', showIf: isPair, label: 'Seconda molla k₂', unit: 'N/m', min: 1, max: 2000, step: 1, value: 60, tune: true, inView: true, quick: true, snap: () => (guided() ? [400] : []) },
    { key: 'g', showIf: isVert, label: 'Gravità g', unit: 'm/s²', min: 1, max: 25, step: 0.01, value: 9.81, tune: true },
    { key: 'x0', label: 'Spostamento iniziale x₀ (o y₀)', unit: 'm', min: -0.8, max: 0.8, step: 0.01, value: 0.3 },
    { key: 'v0', label: 'Velocità iniziale v₀', unit: 'm/s', min: -5, max: 5, step: 0.05, value: 0 },
    { key: 'b', label: 'Smorzamento b', unit: 'kg/s', min: 0, max: 50, step: 0.05, value: 0, tune: true },
    { key: 'F0', label: 'Forzante F₀', unit: 'N', min: 0, max: 100, step: 0.1, value: 0, tune: true },
    { key: 'ff', label: 'Frequenza della forzante f_F', unit: 'Hz', min: 0.05, max: 10, step: 0.01, value: 0.5, tune: true },
    { key: 'tMax', label: 'Durata della simulazione', unit: 's', min: 5, max: 300, step: 5, value: 30 },
    { key: 'show3d', type: 'toggle', label: 'Vista 3D', value: true, live: true },
    { key: 'showPhasor', type: 'toggle', label: 'Fasore (moto circolare)', value: false, live: true, refit: true },
    { key: 'showTrace', type: 'toggle', label: 'Traccia nel tempo', value: true, live: true, refit: true },
    { key: 'showForce', type: 'toggle', label: 'Forze sul blocco', value: true, live: true },
    { key: 'showEnergy', type: 'toggle', label: 'Barre delle energie', value: false, live: true },
  ],

  presets: [
    { label: 'Oscillazione libera', values: { scene: 'horiz', m: 1, k: 40, x0: 0.3, v0: 0, b: 0, F0: 0 } },
    { label: 'Impulso dall\'equilibrio (v₀ ≠ 0)', values: { scene: 'horiz', m: 1, k: 40, x0: 0, v0: 2.2, b: 0, F0: 0 } },
    { label: 'Molla verticale', values: { scene: 'vert', m: 1, k: 40, g: 9.81, x0: -0.25, v0: 0, b: 0, F0: 0 } },
    { label: 'Due molle in serie', values: { scene: 'series', m: 1, k: 40, k2: 120, x0: 0.4, v0: 0, b: 0, F0: 0 } },
    { label: 'Due molle in parallelo', values: { scene: 'parallel', m: 1, k: 40, k2: 60, x0: 0.3, v0: 0, b: 0, F0: 0 } },
    { label: 'Smorzata', values: { scene: 'horiz', m: 1, k: 40, x0: 0.4, v0: 0, b: 1.2, F0: 0 } },
    { label: 'Risonanza', values: { scene: 'horiz', m: 1, k: 40, x0: 0, v0: 0, b: 0.8, F0: 2, ff: 1.01 } },
    { label: 'Fuori risonanza', values: { scene: 'horiz', m: 1, k: 40, x0: 0, v0: 0, b: 0.8, F0: 2, ff: 2.2 } },
  ],

  view(p) {
    const A = ampView(p), col = column();
    const mid = innerWidth < 1180 && col ? isSer(p) || p.scene === 'parallel' ? { left: 80, right: 160, top: 40 } : { left: 50, right: 90 } : null;   // iPad: blocco e molle fra cursori e formule
    if (isVert(p)) {
      const xmin = p.showPhasor ? -(BW / 2 + 0.55 + 2 * A) : solid(p) ? -1.5 : -1.05;
      const xmax = p.showTrace ? 2.45 : 1.0;
      const ymin = -Math.max(A + BH / 2 + 0.35, 0.85) - (solid(p) ? 0.4 : 0);   // in 3D il blocco resta sopra la condizione
      return { xmin, xmax, ymin, ymax: yCeil(p) + 0.25, room: narrow() && (guided() || !document.body.classList.contains('insp-open')) ? { top: 185 } : p.showTrace && col ? { right: 250 } : null };
    }
    const top = p.showPhasor ? BH + 0.25 + 2 * A + 0.15 : BH + 0.6;
    return { xmin: wallX(p) - 0.6, xmax: Math.max(0.75, A + BW / 2 + 0.2) + (solid(p) && !narrow() ? 0.95 : 0), ymin: p.showTrace ? -1.05 * top : -0.3, ymax: guided() && isSer(p) ? 2 * top : p.showTrace ? 1.2 * top : top, room: mid };   // il blocco sta sotto le formule
  },

  init(p) { return { t: 0, x: p.x0, v: p.v0, trace: [[0, p.x0]], hit: false, tuned: false, tEnd: p.tMax }; },

  retune(s, p, old) {
    // In verticale un cambio di m, k o g sposta la posizione di equilibrio: il blocco resta alla stessa quota fisica.
    if (isVert(p) && isVert(old)) {
      const shift = dEq(p) - dEq(old);
      if (Math.abs(shift) > 1e-9) s.x += shift;
    }
    if (['m', 'k', 'k2', 'g', 'b', 'F0', 'ff'].some(k => p[k] !== old[k])) s.tuned = true;
  },

  step(s, dt, p) {
    // Molle rigide con masse piccole: si spezza il passo, altrimenti RK4 dissipa energia che non esiste.
    const n = Math.max(1, Math.ceil(dt * Math.max(Math.sqrt(kEq(p) / p.m), (p.b ?? 0) / p.m) / 0.1));
    let q = [s.x, s.v, s.t];
    for (let i = 0; i < n; i++) q = rk4(q, dt / n, ([x, v, t]) => [v, accel(p, x, v, t), 1]);
    const [x, v, t] = q;
    Object.assign(s, { x, v, t });
    if (t - s.trace[s.trace.length - 1][0] >= TRACE_DT - 1e-9) s.trace.push([t, x]);
    s.amax = Math.max(s.amax ?? 0, Math.abs(x));
    if (hitLimit(p, x)) s.hit = true;
  },

  done: s => s.hit || s.t >= s.tEnd,

  sample(s, p) {
    const K = 0.5 * p.m * s.v * s.v, U = 0.5 * kEq(p) * s.x * s.x;
    return { t: s.t, x: s.x, v: s.v, a: accel(p, s.x, s.v, s.t), K, U, E: K + U };
  },

  graphs: [
    { title: 'Posizione dall\'equilibrio', series: [{ key: 'x', label: 'x / y (m)', color: 'vel' }] },
    { title: 'Velocità e accelerazione', series: [{ key: 'v', label: 'v (m/s)', color: 'vel' }, { key: 'a', label: 'a (m/s²)', color: 'acc' }] },
    { title: 'Energia', series: [{ key: 'K', label: 'K cinetica (J)', color: 'vel' }, { key: 'U', label: 'U potenziale (J)', color: 'spring' }, { key: 'E', label: 'E meccanica (J)', color: 'friction' }] },
  ],

  handles(s, p) {
    const [x, y] = at3(p, ...(isVert(p) ? [0, p.x0] : [p.x0, BH / 2]));
    return [{ id: 'x0', x, y, r: 34 }];
  },

  // Diagramma di corpo libero: in verticale peso e forza elastica reale k(Δy_eq - y); in orizzontale P, N e F_el.
  bodies(s, p, { scale, size }) {
    const kz = size('block'), fresh = s.t === 0, x = fresh ? p.x0 : s.x, v = fresh ? p.v0 : s.v, t = s.t;
    const keq = kEq(p), a = accel(p, x, v, t);
    const pick = (id, tex, c) => ({ id, tex, color: ink?.vec[c], on: lit(p, id), run: () => { const k = keyOf(p, id); on.has(k) ? on.delete(k) : on.add(k); } });
    const picks = [pick('P', 'P', 'weight'), ...(isVert(p) ? [] : [pick('N', 'N', 'normal')]), pick('Fel', 'F_{el}', 'spring'), ...(p.b > 0 ? [pick('Fv', 'F_v', 'friction')] : []), ...(p.F0 > 0 ? [pick('F', 'F', 'applied')] : []), pick('sum', '\\Sigma F', 'acc'), pick('v', 'v', 'vel')];
    const [bx, by] = isVert(p) ? at3(p, 0, x) : at3(p, x, BH * kz / 2);
    if (isVert(p)) {
      const P0 = p.m * p.g, Fel = p.k * (dEq(p) - x);
      const forces = [
        { name: 'P', fx: 0, fy: -P0, color: 'weight' },
        { name: 'F_{el}', fx: 0, fy: Fel, color: 'spring' },
      ];
      if (p.b > 0) forces.push({ name: 'F_v', fx: 0, fy: -p.b * v, color: 'friction' });
      if (p.F0 > 0) forces.push({ name: 'F', fx: 0, fy: p.F0 * Math.cos(TWO_PI * p.ff * t), color: 'applied' });
      return [{ key: 'block', title: '\\text{il blocco}', x: bx, y: by, picks, pickAt: [-BW * kz * scale / 2 - 150, -120], rPx: Math.max(BW, BH) * kz * scale / 2, m: p.m,
        forces, a: [0, a], v: [0, v], color: 'vel' }];
    }
    const forces = [
      { name: 'P', fx: 0, fy: -p.m * 9.81, color: 'weight' },
      { name: 'N', fx: 0, fy: p.m * 9.81, color: 'normal' },
    ];
    if (isPar(p)) {
      forces.push({ name: 'F_1', fx: -p.k * x, fy: 0, color: 'spring' });
      forces.push({ name: 'F_2', fx: -p.k2 * x, fy: 0, color: 'tension' });
    } else {
      forces.push({ name: 'F_{el}', fx: -keq * x, fy: 0, color: 'spring' });
    }
    if (p.b > 0) forces.push({ name: 'F_v', fx: -p.b * v, fy: 0, color: 'friction' });
    if (p.F0 > 0) forces.push({ name: 'F', fx: p.F0 * Math.cos(TWO_PI * p.ff * t), fy: 0, color: 'applied' });
    return [{ key: 'block', title: '\\text{il blocco}', x: bx, y: by, picks, pickAt: [0, -BH * kz * scale / 2 - 108], rPx: Math.max(BW, BH) * kz * scale / 2, m: p.m,
      forces, a: [a, 0], v: [v, 0], color: 'vel' }];
  },

  drag(id, wx, wy, p) {
    if (id !== 'x0') return;
    if (solid(p) && view3) [wx, wy] = view3.unproject(wx, wy, 0);
    p.x0 = clamp(Math.round((isVert(p) ? wy : wx) * 100) / 100, -0.8, 0.8);
  },

  mount() { stage.reset(); },

  draw(P, s, p, ui) {
    const S = stage.begin(P, ui), deg = Math.PI / 180, S0 = P.S;
    const V3 = S.snap ? null : camera3d(S, 'spring', solid(p), 15 * deg, -9 * deg, { up: 'y' }), V = V3?.tilt() > 0.001 ? V3 : null;
    if (!S.snap) view3 = V;
    ink = S.M; P.flat = S0.bind(P);
    if (V) P.S = (x, y) => P.flat(...V.p(x, y, 0));
    this.scene(P, S, s, p, ui, V);
    P.S = S0;
  },

  scene(P, S, s, p, ui, V) {
    const M = S.M, w = w0(p), sc = P.cam.scale, keq = kEq(p);
    const fresh = s.t === 0, x = fresh ? p.x0 : s.x, v = fresh ? p.v0 : s.v;
    const kz = ui.size?.('block') ?? 1;
    const A3 = Math.max(ampView(p), fresh ? 0 : s.amax ?? 0);
    if (V) solidScene(solids(p, x, kz, Math.min(A3, 1), M));
    const E0 = 0.5 * p.m * p.v0 * p.v0 + 0.5 * keq * p.x0 * p.x0;

    if (isVert(p)) {
      const yc = yCeil(p), yd = dDraw(p), deq = dEq(p);
      if (!V) wallM(P, [-0.45, yc], [0.45, yc], { nx: 0, ny: -1 });
      const seg = (y, o) => { for (const [a, b] of V ? [[-0.42, -0.11], [0.11, 0.42]] : [[-0.42, 0.42]]) P.line([[a, y], [b, y]], o); };   // in 3D le quote passano dietro la molla

      // Quota a riposo (molla scarica) e quota di equilibrio O (y = 0).
      seg(yd, { color: 'muted', width: 1, dash: [3, 4], alpha: 0.45 });
      const [rx, ry] = P.S(-0.42, yd);
      tex(P, rx, ry - 10, 'L_0', { size: 14, color: M.muted, halo: M.bg, align: 'left', alpha: 0.75 });
      seg(0, { color: 'muted', width: 1.1, dash: [4, 4], alpha: 0.65 });
      P.text(-0.42, 0, 'O', { color: 'muted', dx: 0, dy: -7, align: 'left', size: 12 });

      // Graffa dell'allungamento statico Δy_eq = mg/k tra riposo ed equilibrio (a sinistra, mai sopra la molla).
      if (yd * sc > 20 && x <= 0.02) {
        brace(P, [-0.44, 0], [-0.44, yd], symVal(P, '\\Delta y_{\\mathrm{eq}}', uq('m', deq)),
          { side: 1, gap: 6, grow: S.grow('braceEq', 0.75), color: M.muted, alpha: p.showPhasor ? 0.35 : 0.85 });
      }

      if (!V) coilSpring(P, [0, yc], [0, x + BH * kz / 2], { coils: 11, amp: Math.max(6, 0.09 * sc * BH) });
      if (!V) blockM(P, M, 0, x, { w: BW * kz, h: BH * kz, color: 'blue', grow: S.born('block') });

      // Spostamento dall'equilibrio: graffa a sinistra del blocco (fuori dal corpo).
      if (Math.abs(x) * sc > 16) {
        const bxL = -BW * kz / 2 - 0.04;
        brace(P, [bxL, 0], [bxL, x], symVal(P, fresh ? 'y_0' : 'y', uq('m', x)),
          { side: x > 0 ? 1 : -1, gap: 6, grow: S.grow('braceX', 0.7), color: M.text, alpha: p.showPhasor ? 0.35 : 0.9 });
      }

      // Velocità iniziale v₀ a simulazione ferma.
      if (fresh && Math.abs(p.v0) > 1e-3) {
        const Lv = arrowPx(p.v0, Math.max(Math.abs(p.v0), 1.5), { min: 30, max: 85 }) / sc * Math.sign(p.v0);
        const sy = x + Math.sign(p.v0) * BH * kz / 2;
        P.arrow(BW * kz * 0.25, sy, BW * kz * 0.25, sy + Lv, { color: 'vel', key: 'v0', width: 3.2, label: 'v_0' });
      }

      if (p.showForce) forces(P, S, s, p, ui, x, v, kz);

      // Fasore a sinistra del blocco, con proiezione orizzontale su y(t).
      if (p.showPhasor) {
        const A0 = ampView(p), cx = -(BW / 2 + 0.45 + A0), R = Math.hypot(x, v / w);
        const tipX = cx + v / w, tipY = x;
        phasor(P, cx, 0, R, tipX, tipY, -BW * kz / 2, { grow: S.grow('phasor', 1.1), color: M.vec.vel, axis: 'y' });
      }

      // Grafico y(t) classico a destra della molla, allineato in altezza con il blocco.
      if (p.showTrace) {
        const [bxR] = P.S(BW * kz / 2, 0), A = Math.max(ampView(p), fresh ? 0 : s.amax ?? 0, Math.abs(x));
        chartRight(P, fresh ? [] : s.trace, fresh ? 0 : s.t, {
          left: bxR + 26, max: S.snap || !column() ? undefined : P.cam.w - column() - 64, vmin: -A, vmax: A, tSpan: 3 * TWO_PI / w,
          color: M.vec.vel, grow: S.grow('trace', 0.9), nowV: x, link: [bxR + 4, P.S(0, x)[1]],
        });
      }

      if (p.showEnergy) {
        const K = 0.5 * p.m * v * v, U = 0.5 * keq * x * x;
        const Emax = Math.max(E0, 0.5 * keq * 0.0625, s.tuned ? K + U : 0);
        const pad = P.cam.padFn?.() ?? { left: 20, bottom: 20 };
        energyBars(P, pad.left + 22, P.cam.h - pad.bottom - 26, [
          { v: K, color: M.vec.vel, name: 'K' }, { v: U, color: M.vec.spring, name: 'U' }, { v: K + U, color: M.vec.friction, name: 'E' },
        ], Emax, { h: 110 });
      }

      if (fresh && !V) P.handle(0, p.x0, ui.active === 'x0');
      return;
    }

    // ---- Situazioni orizzontali: molla singola, serie, parallelo ----
    const xw = wallX(p);
    if (V) {   // l'equilibrio è una tacca sulla guida, davanti al blocco
      const inPlane = P.S; P.S = P.flat;
      P.line([V.p(0, 0.002, DEPTH * kz / 2 + 0.03), V.p(0, 0.002, ZT), V.p(0, -SLAB, ZT)], { color: M.text, width: 2, alpha: 0.75 });
      P.S = inPlane;
      const [ox, oy] = P.flat(...V.p(0, -SLAB, ZT)); tex(P, ox, oy + 15, 'O', { size: 15, color: M.muted, halo: M.bg });
    } else {
      P.ground(0);
      wallM(P, [xw, 0], [xw, BH + 0.45], { nx: -1, ny: 0 });
      P.line([[0, 0], [0, BH + 0.05]], { color: 'muted', width: 1, dash: [3, 4], alpha: 0.6 });
      P.text(0, 0, 'O', { color: 'muted', dy: 13, dx: -12, align: 'center', size: 12 });
    }

    const bxL = x - BW * kz / 2;
    if (isSer(p)) {
      // Giunzione tra le due molle in serie: la molla più morbida si allunga di più (Δx₁/Δx₂ = k₂/k₁).
      const xj = xw + LS_SER / 2 + (p.k2 / (p.k + p.k2)) * x;
      const amp = V ? 0.085 * sc : Math.max(6, 0.085 * sc * BH);
      if (!V) coilSpring(P, [xw, BH / 2], [xj, BH / 2], { coils: 7, amp, color: M.springC });
      if (!V) coilSpring(P, [xj, BH / 2], [bxL, BH / 2], { coils: 7, amp, color: M.vec.tension });
      if (!V) P.circle(xj, BH / 2, 4, { fill: M.text });
      const [m1x, m1y] = P.S((xw + xj) / 2, BH / 2), [m2x, m2y] = P.S((xj + bxL) / 2, BH / 2);
      tex(P, m1x, m1y - amp - 12, 'k_1', { size: 14, color: M.springC, halo: M.bg });
      tex(P, m2x, m2y - amp - 12, 'k_2', { size: 14, color: M.vec.tension, halo: M.bg });
    } else if (isPar(p)) {
      const amp = V ? 0.07 * sc : Math.max(5, 0.06 * sc * BH), y1 = BH * 0.74, y2 = BH * 0.26;
      if (!V) coilSpring(P, [xw, y1], [bxL, y1], { coils: 10, amp, color: M.springC });
      if (!V) coilSpring(P, [xw, y2], [bxL, y2], { coils: 10, amp, color: M.vec.tension });
      const xm = (xw + bxL) / 2, [m1x, m1y] = P.S(xm, y1), [m2x, m2y] = P.S(xm, y2);
      tex(P, m1x, m1y - amp - 11, 'k_1', { size: 14, color: M.springC, halo: M.bg });
      tex(P, m2x, m2y + amp + 14, 'k_2', { size: 14, color: M.vec.tension, halo: M.bg });
    } else {
      if (!V) coilSpring(P, [xw, BH / 2], [bxL, BH / 2], { coils: 11, amp: Math.max(6, 0.09 * sc * BH) });
    }

    if (!V) blockM(P, M, x, BH * kz / 2, { w: BW * kz, h: BH * kz, color: 'blue', grow: S.born('block') });

    // Spostamento: graffa da O al blocco, con il valore (a simulazione ferma è x₀, poi x(t)).
    if (Math.abs(x) * sc > 14) {
      brace(P, [0, BH], [x, BH], symVal(P, fresh ? 'x_0' : 'x', uq('m', x)),
        { side: x > 0 ? 1 : -1, gap: 6, grow: S.grow('braceX', 0.7), color: M.text, alpha: p.showPhasor ? 0.35 : 0.9 });
    }

    // Velocità iniziale v₀ a simulazione ferma.
    if (fresh && Math.abs(p.v0) > 1e-3) {
      const Lv = arrowPx(p.v0, Math.max(Math.abs(p.v0), 1.5), { min: 30, max: 95 }) / sc * Math.sign(p.v0);
      const ex = x + Math.sign(p.v0) * BW * kz / 2;
      P.arrow(ex, BH * 0.68, ex + Lv, BH * 0.68, { color: 'vel', key: 'v0', width: 3.2, label: 'v_0' });
    }

    if (p.showForce) forces(P, S, s, p, ui, x, v, kz);

    // Fasore su richiesta: la circonferenza si disegna, poi il vettore; la sua ombra sull'asse x è il blocco.
    if (p.showPhasor) {
      const A0 = ampView(p), cy = BH + 0.25 + A0, R = Math.hypot(x, v / w);
      const tipX = x, tipY = cy - v / w;
      phasor(P, 0, cy, R, tipX, tipY, BH, { grow: S.grow('phasor', 1.1), color: M.vec.vel });
      const ph = Math.atan2(tipY - cy, tipX), phm = ((ph % TWO_PI) + TWO_PI) % TWO_PI;
      if (R * sc > 30 && S.grow('phasor', 1.1) > 0.98 && phm > 0.05)
        angleMark(P, 0, cy, 22, 0, phm, symVal(P, '\\varphi', degTeX(phm)), { color: M.text, alpha: 0.8 });
    }

    // Grafico x(t) sotto il suolo: circa tre periodi, poi la carta scorre.
    const [, gy] = P.S(0, 0);
    if (p.showTrace) {
      const A = Math.max(ampView(p), fresh ? 0 : s.amax ?? 0, Math.abs(x)), inPlane = P.S;
      if (V) {   // il bordo davanti della guida fa da righello: da lì scende il grafico, con lo zero sotto la tacca O
        P.S = P.flat; P.line([V.p(x, 0.002, DEPTH * kz / 2 + 0.01), V.p(x, 0.002, ZT), V.p(x, -SLAB, ZT)], { color: M.vec.vel, width: 1.6, dash: [3, 4], alpha: 0.8 });
        P.S = (a, b) => P.flat(...V.p(a, b, ZT));
      }
      chartBelow(P, fresh ? [] : s.trace, fresh ? 0 : s.t, { top: gy + (V ? 78 : 44), vmin: -A, vmax: A, tSpan: 3 * TWO_PI / w,
        color: M.vec.vel, grow: S.grow('trace', 0.9), nowV: x, link: V ? P.S(x, -SLAB)[1] + 3 : gy + 3 });
      P.S = inPlane;
    }

    if (p.showEnergy) {
      const K = 0.5 * p.m * v * v, U = 0.5 * keq * x * x;
      const Emax = Math.max(E0, 0.5 * keq * 0.0625, s.tuned ? K + U : 0);
      const [wx] = P.S(xw, 0), padT = P.cam.padFn?.().top ?? 70, h = Math.min(V ? 105 : 140, gy - 14 - padT - 30);
      if (h > 40) energyBars(P, Math.max((P.cam.padFn?.().left ?? 0) - 6, wx - 3 * 26 - 18 - (V ? 0.2 * sc : 0)), gy - 14, [
        { v: K, color: M.vec.vel, name: 'K' }, { v: U, color: M.vec.spring, name: 'U' }, { v: K + U, color: M.vec.friction, name: 'E' },
      ], Emax, { h });
    }

    if (fresh && !V) P.handle(p.x0, BH / 2, ui.active === 'x0');
  },

  // Condizione mostrata sulla scena: smorzamento (γ contro ω) oppure forzante (f_F contro f₀).
  regime(s, p) {
    if (s.hit) return { key: 'hit', color: 'weight', title: '\\text{Limite della molla superato}', why: '\\text{la legge di Hooke non vale più}' };
    if (guided() && narrow()) return null;   // in lezione su schermo stretto quel posto è del grafico
    const w = w0(p), g = p.b / (2 * p.m), f0 = w / TWO_PI, G = `\\gamma=${uq('1/s', g)}`, W = `\\omega=${uq('rad/s', w)}`;
    if (p.F0 > 0) {
      const F = `f_F=${uq('Hz', p.ff)}`, f = `f_0=${uq('Hz', f0)}`;
      if (Math.abs(p.ff - f0) / f0 < 0.08) return { key: 'res', color: 'applied', title: '\\text{Risonanza}', why: `${F}\\approx ${f}` };
      return p.ff < f0
        ? { key: 'below', color: 'vel', title: '\\text{Sotto la risonanza}', why: `${F}<${f}` }
        : { key: 'above', color: 'vel', title: '\\text{Sopra la risonanza}', why: `${F}>${f}` };
    }
    if (guided() && isVert(p) && p.b === 0) return null;   // in lezione lì sotto c'è il blocco appeso
    if (p.b === 0) return { key: 'free', color: 'vel', title: '\\text{Moto armonico: ampiezza costante}', why: `\\gamma=0,\\ ${W}` };
    if (Math.abs(g / w - 1) < 0.005) return { key: 'crit', color: 'acc', title: '\\text{Smorzamento critico: il ritorno più rapido}', why: `${G}\\approx ${W}` };
    return g < w
      ? { key: 'under', color: 'friction', title: '\\text{Sottosmorzato: oscilla e si spegne}', why: `${G}<${W}` }
      : { key: 'over', color: 'friction', title: '\\text{Sovrasmorzato: torna senza oscillare}', why: `${G}>${W}` };
  },

  formulas(s, p) {
    const keq = kEq(p), w = w0(p), T = TWO_PI / w, f = 1 / T;
    const K = 0.5 * p.m * s.v * s.v, U = 0.5 * keq * s.x * s.x;
    const sym = isVert(p) ? 'y' : 'x', sym0 = `${sym}_0`, X = t => C('vel', t), Fe = C('spring', 'F_{el}');
    const forced = p.F0 > 0, damped = p.b > 0, hasV0 = Math.abs(p.v0) > 1e-6;
    const near = forced && Math.abs(p.ff - f) / f < 0.08;
    const x0 = un('m', p.x0), g = p.b / (2 * p.m), A0 = ampFree(p);
    const phi = Math.atan2(-p.v0 / w, p.x0), sg = v => (v < 0 ? '-' : '+');

    let law;
    if (!forced && !damped) {
      if (!hasV0) {
        law = `${X(`${sym}(t)`)}=${sym0}\\cos(\\omega t)=${x0}\\cos(${tn(w, 2)}\\,t)`;
      } else {
        const A = un('m', A0), phiS = Math.abs(phi) < 1e-3 ? '' : `${sg(phi)}${tn(Math.abs(phi), 2)}`;
        law = [
          `${X(`${sym}(t)`)}=A\\cos(\\omega t+\\varphi)=${A}\\cos(${tn(w, 2)}\\,t${phiS})`,
          `A=\\sqrt{${sym0}^2+(v_0/\\omega)^2}=${uq('m', A0)}\\qquad \\varphi=${uq('rad', phi, 2)}`,
        ];
      }
    } else if (!forced && g < w * (1 - 1e-6)) {
      const wd = Math.sqrt(w * w - g * g), B = (p.v0 + g * p.x0) / wd;
      law = hasV0
        ? [`${X(`${sym}(t)`)}=e^{-\\gamma t}\\Big(${sym0}\\cos\\omega_d t+\\dfrac{v_0+\\gamma ${sym0}}{\\omega_d}\\sin\\omega_d t\\Big)`,
          `\\gamma=\\dfrac{b}{2m}=${uq('1/s', g, 3)}\\qquad \\omega_d=\\sqrt{\\omega^2-\\gamma^2}=${uq('rad/s', wd)}`,
          `${X(`${sym}(t)`)}=e^{-${tn(g, 3)}\\,t}\\big(${x0}\\cos(${tn(wd, 2)}\\,t)${sg(B)}${un('m', Math.abs(B))}\\sin(${tn(wd, 2)}\\,t)\\big)`]
        : [`${X(`${sym}(t)`)}=${sym0}\\,e^{-\\gamma t}\\Big(\\cos\\omega_d t+\\dfrac{\\gamma}{\\omega_d}\\sin\\omega_d t\\Big)`,
          `\\gamma=\\dfrac{b}{2m}=${uq('1/s', g, 3)}\\qquad \\omega_d=\\sqrt{\\omega^2-\\gamma^2}=${uq('rad/s', wd)}`,
          `${X(`${sym}(t)`)}=${x0}\\,e^{-${tn(g, 3)}\\,t}\\big(\\cos(${tn(wd, 2)}\\,t)+${tn(g / wd, 3)}\\sin(${tn(wd, 2)}\\,t)\\big)`];
    } else if (!forced && g <= w * (1 + 1e-6)) {
      const c2 = p.v0 + g * p.x0;
      law = hasV0
        ? [`${X(`${sym}(t)`)}=\\big(${sym0}+(v_0+\\gamma ${sym0})t\\big)\\,e^{-\\gamma t}\\qquad\\text{(smorzamento critico)}`,
          `${X(`${sym}(t)`)}=(${x0}${sg(c2)}${tn(Math.abs(c2), 3)}\\,t)\\,e^{-${tn(g, 3)}\\,t}`]
        : [`${X(`${sym}(t)`)}=${sym0}\\,(1+\\gamma t)\\,e^{-\\gamma t}\\qquad\\text{(smorzamento critico)}`,
          `${X(`${sym}(t)`)}=${x0}\\,(1+${tn(g, 3)}\\,t)\\,e^{-${tn(g, 3)}\\,t}`];
    } else if (!forced) {
      const q = Math.sqrt(g * g - w * w), s1 = -g + q, s2 = -g - q;
      const c1 = (p.v0 - s2 * p.x0) / (s1 - s2), c2 = (s1 * p.x0 - p.v0) / (s1 - s2);
      law = [`${X(`${sym}(t)`)}=c_1 e^{\\lambda_1 t}+c_2 e^{\\lambda_2 t}\\qquad \\lambda_{1,2}=-\\gamma\\pm\\sqrt{\\gamma^2-\\omega^2}`,
        `\\lambda_1=${uq('1/s', s1, 3)}\\qquad \\lambda_2=${uq('1/s', s2, 3)}\\qquad\\text{(sovrasmorzato)}`,
        `c_1=${uq('m', c1, 3)}\\qquad c_2=${uq('m', c2, 3)}`];
    } else {
      const W = TWO_PI * p.ff, AF = (p.F0 / p.m) / Math.hypot(w * w - W * W, 2 * g * W);
      const d = Math.atan2(2 * g * W, w * w - W * W);
      law = [`${X(`${sym}(t)`)}\\to A_F\\cos(\\Omega t-\\delta)\\quad\\text{(a regime)}\\qquad \\Omega=2\\pi f_F`,
        `A_F=\\dfrac{F_0/m}{\\sqrt{(\\omega^2-\\Omega^2)^2+(2\\gamma\\Omega)^2}}=${isFinite(AF) ? uq('m', AF, 3) : '\\infty'}\\qquad \\delta=${uq('rad', d, 2)}`,
        `f_F=${uq('Hz', p.ff)}\\qquad f_0=${uq('Hz', f)}`];
    }
    law = [law].flat().map((tex, i) => ({ key: i === 0, tex }));
    const kSym = isPair(p) ? 'k_{\\mathrm{eq}}' : 'k';
    return [
      isVert(p) && { h: 'Equilibrio verticale' },
      isVert(p) && { key: true, tex: `\\Delta y_{\\mathrm{eq}}=\\dfrac{m\\,g}{${C('spring', 'k')}}=${uq('m', dEq(p))}` },
      isVert(p) && { tex: `${Fe}+${C('weight', 'P')}=k(\\Delta y_{\\mathrm{eq}}-y)-mg=-k\\,y` },
      isSer(p) && { h: 'Molle in serie' },
      isSer(p) && { tex: `\\dfrac{1}{k_{\\mathrm{eq}}}=\\dfrac{1}{k_1}+\\dfrac{1}{k_2}` },
      isSer(p) && { key: true, tex: `${C('spring', 'k_{\\mathrm{eq}}')}=\\dfrac{k_1 k_2}{k_1+k_2}=${uq('N/m', keq)}` },
      isPar(p) && { h: 'Molle in parallelo' },
      isPar(p) && { key: true, tex: `${C('spring', 'k_{\\mathrm{eq}}')}=k_1+k_2=${uq('N/m', keq)}` },
      !isVert(p) && { h: 'Legge di Hooke' },
      !isVert(p) && { tex: `${Fe}=-${kSym}\\,x\\qquad a=-\\dfrac{${kSym}}{m}\\,x` },
      { h: 'Periodo e frequenza' },
      { key: true, tex: `${C('vel', 'T')}=2\\pi\\sqrt{\\dfrac{m}{${C('spring', kSym)}}}=${uq('s', T)}\\qquad ${C('vel', 'f')}=\\dfrac1T=${uq('Hz', f)}` },
      { tex: `\\omega=\\sqrt{\\dfrac{${kSym}}{m}}=${uq('rad/s', w)}${isVert(p) ? '\\quad\\text{(indipendente da }g\\text{)}' : ''}` },
      { h: 'Legge oraria' },
      ...(s.tuned && !forced ? [{ key: true, tex: `${X(`${sym}(t)`)}=A\\,${damped ? 'e^{-\\gamma t}\\cos(\\omega_d t+\\varphi)' : '\\cos(\\omega t+\\varphi)'}` }] : law),
      s.tuned && !forced && !damped && { tex: `A=\\sqrt{${sym}^2+v^2/\\omega^2}=${uq('m', Math.hypot(s.x, s.v / w))}\\qquad v_{\\max}=\\omega A` },
      !s.tuned && !forced && !damped && { tex: `A=${uq('m', A0)}\\qquad v_{\\max}=\\omega A=${uq('m/s', w * A0)}\\qquad a_{\\max}=\\omega^2 A` },
      { h: s.hit ? 'Spire a contatto' : 'Istante attuale' },
      { tex: `t=${uq('s', s.t)}\\qquad ${X(sym)}=${uq('m', s.x)}\\qquad v=${uq('m/s', s.v)}` },
      { tex: `K=\\tfrac12 m v^2=${uq('J', K)}\\qquad U=\\tfrac12 ${kSym} ${sym}^2=${uq('J', U)}` },
      { tex: `E=K+U=${uq('J', K + U)}` },
      near && { tex: `f_F\\approx f_0:\\ \\text{risonanza!}`, cls: 'warn' },
      s.hit && { tex: `\\text{Limite della molla superato: spire a contatto o allungamento eccessivo}`, cls: 'warn' },
    ].filter(Boolean);
  },

  // Lezione guidata (vedi core/guide.js). Massa e k hanno lo stesso rapporto dei casi (T ≈ 1 s), ma valori abbastanza grandi da regolarsi bene a mano.
  lesson: {
    base: { scene: 'horiz', m: 5, k: 200, k2: 1200, g: 9.81, x0: 0.3, v0: 0, b: 0, F0: 0, ff: 1, tMax: 30, showPhasor: false, showTrace: true, showForce: true, showEnergy: false },
    steps: [
      { title: 'Sempre verso il centro', play: true,
        say: 'Tesa o compressa, la molla spinge sempre verso O. Più il blocco è lontano, più la forza è grande: $[spring F_{el}] = -kx$. Il segno meno dice proprio questo, forza e spostamento sono opposti.' },
      { title: 'In O non si ferma', play: true, stop: s => s.x <= 0, set: { x0: 0.4 },
        say: 'In O la forza è zero, ma qui il blocco ha la $[vel \\text{velocità}]$ più grande. Per questo passa oltre e comprime la molla: oscilla.' },
      { title: 'L’energia cambia forma', play: true, set: { x0: 0.4, showEnergy: true },
        say: 'Agli estremi l’energia è tutta nella molla, $[spring U] = \\frac{1}{2}kx^2$; in O è tutta nel moto, $[vel K] = \\frac{1}{2}mv^2$. La somma non cambia mai.' },
      { title: 'L’ombra di un giro', play: true, set: { showPhasor: true },
        say: 'Un punto gira a velocità costante e il blocco sta sempre sotto di lui. Da qui viene il coseno: $[vel x] = A\\cos(\\omega t)$, con $\\omega = \\sqrt{k/m}$.' },
      { title: 'Raddoppiare il periodo', sym: 'm',
        say: 'Un giro completo dura $[vel T] = 2\\pi\\sqrt{m/k}$: l’ampiezza non compare, contano solo massa e molla. Adesso $[vel T]$ è 0,99 s.',
        goal: { ask: 'Prova tu: cambia $m$ finché $[vel T]$ raddoppia.', only: ['m'], test: p => Math.abs(p.m - 20) <= 1,
          ok: 'Servono 20 kg, quattro volte la massa di prima: sotto radice, per avere il doppio serve il quadruplo.' } },
      { title: 'La molla appesa', set: { scene: 'vert', x0: -0.2 }, sym: 'k',
        say: 'In verticale il $[weight peso]$ allunga la molla finché $k\\,\\Delta y_{\\mathrm{eq}} = mg$. Da quel punto in poi oscilla come prima, con lo stesso periodo: $g$ sposta solo il centro.',
        goal: { ask: 'Prova tu: cambia $k$ finché all’equilibrio la molla si allunga di 10 cm.', only: ['k'], test: p => Math.abs(p.m * p.g / p.k - 0.1) <= 0.01,
          ok: 'Circa 490 N/m: i 49 N del peso divisi per 0,10 m. È il modo più semplice per misurare la costante di una molla.' } },
      { title: 'Due molle in fila', set: { scene: 'series', k: 400, k2: 1200, x0: -0.3 }, sym: 'k2',
        say: 'In serie la forza è la stessa in tutte e due le molle e gli allungamenti si sommano. Insieme cedono di più: $k_{\\mathrm{eq}}$ è minore di ciascuna delle due.',
        goal: { ask: 'Prova tu: cambia $k_2$ finché $k_{\\mathrm{eq}}$ è la metà di $k_1$.', only: ['k2'], test: p => Math.abs(p.k2 - 400) <= 40,
          ok: 'Due molle uguali in fila sono una molla due volte più morbida. Fianco a fianco sarebbero due volte più rigide.' } },
      { title: 'L’attrito spegne il moto', play: true, set: { x0: 0.4, b: 6 },
        say: 'Una resistenza $[friction F] = -bv$ toglie energia a ogni passaggio. L’ampiezza cala sempre della stessa frazione, mentre il periodo resta quasi quello di prima.' },
      { title: 'Spingere al ritmo giusto', set: { m: 10, k: 1200, x0: 0, b: 12, F0: 30, ff: 1 }, sym: 'k',
        say: 'Una forza $[applied F]$ spinge avanti e indietro una volta al secondo. Il blocco risponde poco, perché da solo oscillerebbe più in fretta.',
        goal: { ask: 'Prova tu: cambia $k$ finché la frequenza propria $f_0$ è uguale a quella della spinta. Poi premi ▶.', only: ['k'], test: p => Math.abs(w0(p) / TWO_PI - p.ff) <= 0.08 * w0(p) / TWO_PI,
          ok: 'È la risonanza: ogni spinta arriva a tempo e aggiunge energia, finché l’attrito non la toglie altrettanto in fretta.' } },
    ],
  },

  theory: `
<h2>Massa e molla</h2>
<p>Un corpo di massa $m$ attaccato a una molla di costante elastica $k$, su un piano senza attrito, oscilla attorno alla <b>posizione di equilibrio</b> O, dove la molla non è né tesa né compressa. Se $x$ è lo spostamento da O, la molla esercita la forza di <b>Hooke</b>:</p>
$$F_{el} = -k\\,x$$
<p>Il segno meno dice che la forza è sempre <b>di richiamo</b>: punta verso O. Per il secondo principio:</p>
$$a = -\\frac{k}{m}\\,x = -\\omega^2 x \\qquad \\omega = \\sqrt{\\frac{k}{m}}$$
<p>Un moto in cui l'accelerazione è proporzionale allo spostamento e di verso opposto si chiama <b>moto armonico</b>.</p>

<h3>Legge oraria e velocità iniziale</h3>
$$x(t) = A\\cos(\\omega t + \\varphi) \\qquad v(t) = -\\omega A\\sin(\\omega t + \\varphi) \\qquad a(t) = -\\omega^2 A\\cos(\\omega t + \\varphi)$$
<p>$A$ è l'<b>ampiezza</b> (lo spostamento massimo) e $\\varphi$ la fase iniziale. Con condizioni iniziali generiche $x_0$ e $v_0$:</p>
$$A = \\sqrt{x_0^2 + \\left(\\frac{v_0}{\\omega}\\right)^2} \\qquad \\tan\\varphi = -\\frac{v_0}{\\omega x_0}$$
<p>In particolare, se il corpo parte fermo da $x_0$ ($v_0 = 0$) si ha $A = |x_0|$; se parte dall'equilibrio ($x_0 = 0$) con un impulso $v_0$, raggiunge ampiezza $A = |v_0|/\\omega$.</p>
$$T = 2\\pi\\sqrt{\\frac{m}{k}} \\qquad f = \\frac1T$$
<div class="box">Il periodo <b>non dipende dall'ampiezza</b> né dalla velocità iniziale: piccole o grandi, le oscillazioni durano lo stesso tempo (isocronismo).</div>

<h3>Molla verticale</h3>
<p>Se appendiamo la massa in verticale, il peso $mg$ allunga la molla fino a una nuova posizione di equilibrio O, più in basso di</p>
$$\\Delta y_{\\mathrm{eq}} = \\frac{m g}{k}$$
<p>Misurando lo spostamento $y$ a partire da O, il peso e la trazione statica si cancellano: $F_{\\mathrm{el}} + P = k(\\Delta y_{\\mathrm{eq}} - y) - mg = -k\\,y$. Il moto attorno a O è quindi identico a quello orizzontale, con lo <b>stesso periodo</b> $T = 2\\pi\\sqrt{m/k}$, indipendente da $g$. Anche l'energia potenziale totale (elastica + gravitazionale), misurata da O, vale semplicemente $U = \\tfrac12 k y^2$.</p>

<h3>Molle in serie e in parallelo</h3>
<ul>
  <li><b>In parallelo</b> (fianco a fianco sullo stesso blocco): subiscono lo stesso allungamento $x$ e le loro forze si sommano, quindi $k_{\\mathrm{eq}} = k_1 + k_2$ (sistema più rigido, periodo più corto).</li>
  <li><b>In serie</b> (una di seguito all'altra): sopportano la stessa forza $F$ e i loro allungamenti si sommano ($x = x_1 + x_2 = F/k_1 + F/k_2$), quindi $\\frac{1}{k_{\\mathrm{eq}}} = \\frac{1}{k_1} + \\frac{1}{k_2}$, cioè $k_{\\mathrm{eq}} = \\frac{k_1 k_2}{k_1 + k_2}$ (sistema più morbido di ciascuna molla; la molla più morbida si allunga di più).</li>
</ul>

<h3>Il legame con il moto circolare</h3>
<p>Accendi «Fasore»: un punto che gira di moto circolare uniforme con velocità angolare $\\omega$ su una circonferenza di raggio $A$ ha come <b>ombra</b> sul diametro proprio la posizione dell'oscillatore. Il moto armonico è la proiezione di un moto circolare uniforme: per questo compaiono $\\omega$, il coseno e un periodo $2\\pi/\\omega$.</p>

<h3>Energia</h3>
$$E = \\tfrac12 m v^2 + \\tfrac12 k_{\\mathrm{eq}} x^2 = \\tfrac12 k_{\\mathrm{eq}} A^2 = \\text{costante}$$
<p>L'energia passa di continuo dalla forma potenziale (massima agli estremi, dove $v = 0$) a quella cinetica (massima in O, dove $x = 0$).</p>

<h3>Smorzamento</h3>
<p>Con un attrito proporzionale alla velocità, $F = -b\\,v$, l'ampiezza diminuisce nel tempo e l'energia si dissipa. Con $\\gamma = b/2m &lt; \\omega$ il corpo oscilla con pulsazione ridotta $\\omega_d = \\sqrt{\\omega^2 - \\gamma^2}$ dentro un <b>inviluppo</b> esponenziale $e^{-\\gamma t}$; per $\\gamma \\ge \\omega$ torna in O senza oscillare.</p>

<h3>Oscillazioni forzate e risonanza</h3>
<p>Se una forza esterna periodica di frequenza $f_F$ spinge il corpo, dopo un transitorio il corpo oscilla alla frequenza $f_F$ della forzante, non alla propria. L'ampiezza è tanto più grande quanto più $f_F$ è vicina alla frequenza propria $f_0$: è la <b>risonanza</b>.</p>

<h3>Prova con la simulazione</h3>
<ol>
  <li>Passa da «Molla orizzontale» a «Molla verticale» con gli stessi $m$ e $k$: cambia $g$ sulla Luna ($1{,}62$ m/s²). Cosa succede a $\\Delta y_{\\mathrm{eq}}$ e cosa al periodo $T$?</li>
  <li>Scegli «Due molle in serie» con $k_1 = 40$ N/m e $k_2 = 120$ N/m: quale delle due molle si allunga di più?</li>
  <li>Confronta il periodo di $k_1 = 40$ e $k_2 = 60$ N/m in serie e in parallelo.</li>
  <li>Prova «Impulso dall'equilibrio»: parti da $x_0 = 0$ con $v_0 = 2{,}2$ m/s e controlla l'ampiezza $A = v_0/\\omega$.</li>
  <li>Con «Risonanza» confronta l'ampiezza raggiunta con quella di «Fuori risonanza».</li>
</ol>

<h3>Esercizi</h3>
<details><summary>1. Una massa di 0,5 kg è attaccata a una molla con $k = 50$ N/m. Calcola periodo e frequenza.</summary>
<p>$T = 2\\pi\\sqrt{0{,}5/50} \\approx 0{,}628$ s; $f \\approx 1{,}59$ Hz.</p></details>
<details><summary>2. Una massa di 1 kg passa per l'equilibrio ($x_0 = 0$) con $v_0 = 2$ m/s su una molla con $k = 40$ N/m. Che ampiezza raggiunge?</summary>
<p>$\\omega = \\sqrt{40/1} \\approx 6{,}32$ rad/s; $A = v_0/\\omega \\approx 0{,}316$ m.</p></details>
<details><summary>3. Una massa di 1 kg viene appesa a una molla verticale con $k = 40$ N/m. Di quanto si allunga all'equilibrio? E quanto vale il periodo?</summary>
<p>$\\Delta y_{\\mathrm{eq}} = mg/k = 9{,}81/40 \\approx 0{,}245$ m; il periodo è $T = 2\\pi\\sqrt{1/40} \\approx 0{,}993$ s, uguale al caso orizzontale.</p></details>
<details><summary>4. Due molle con $k_1 = 40$ N/m e $k_2 = 120$ N/m sono collegate in serie e poi in parallelo. Calcola $k_{\\mathrm{eq}}$ nei due casi.</summary>
<p>In serie: $k_{\\mathrm{eq}} = \\frac{40\\cdot 120}{40+120} = 30$ N/m. In parallelo: $k_{\\mathrm{eq}} = 40 + 120 = 160$ N/m.</p></details>
`,
};
