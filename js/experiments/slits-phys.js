// Fenditure (singola e doppia): un'onda piana arriva da sinistra su una parete in x = 0 con una o due aperture.
// Oltre la parete l'onda è la somma delle onde circolari di tanti punti delle aperture (principio di Huygens–Fresnel):
// U = Σ Δy · √(1/(λ r)) · (1 + cos θ)/2 · e^{i(k r + π/4)}. Il regime si calcola una volta su una griglia fissata nel mondo
// (solo metà piano: la figura è simmetrica) e a ogni fotogramma basta ruotarlo nel tempo; il fronte che avanza si ottiene
// dalla distanza dal punto più vicino.
import { tn, clamp } from '../core/math.js';
import { tex, palette } from '../core/manim.js';
import { uq } from '../core/units.js';
import { Stage, C, symVal, brace, angleMark } from '../core/annot.js';
import { scopeTrace } from '../core/osc.js';
import { camera3d, background3d, orbit3d } from '../core/view3d.js';
import { solidScene } from '../core/solid3d.js';
import { phasorMap, lightField, bandScreen } from '../core/wave3d.js';

const rgba = ([r, g, b], a) => `rgba(${r},${g},${b},${a.toFixed(3)})`;
const TWO_PI = 2 * Math.PI;
const V = 2;            // velocità dell'onda (m/s): fissa, conta solo λ
const XL = -7;          // bordo sinistro dell'onda piana disegnata
const LEAD = 2.6;       // a t = 0 l'onda ha già passato la parete da LEAD secondi: si vede subito che si apre
const CELLS = 60000;    // celle di mezzo piano alla risoluzione piena; mentre un parametro cambia ne bastano un quarto
const VIEW = { xmin: -7, xmax: 23, ymin: -12.4, ymax: 10.7 };
const YF = 9.8;         // mezza altezza della figura: parete, onda e schermo finiscono qui
const DEG = 180 / Math.PI;
// Banco in 3D: fine del piano, altezza della lamina e dello schermo, altezza del grafico I(y) sopra lo schermo (m).
const XB = 19, HW = 1.5, HS = 3, AMP = 3, UPI = 0.35;
// Rilievo dell'onda: una frazione fissa di λ per unità di campo, così le creste si leggono a ogni lunghezza d'onda.
const reliefOf = p => Math.min(0.11 * p.lam, 0.16);

// Punti di Huygens delle aperture: centri delle aperture e larghezza.
function slitCenters(p, n) { return n === 1 ? [0] : [-p.d / 2, p.d / 2]; }
function huygens(p, n) {
  const lam = p.lam, a = p.a, m = clamp(Math.ceil(a / (lam / 6)), 4, 64), dy = a / m, pts = [];
  for (const c of slitCenters(p, n)) for (let j = 0; j < m; j++) pts.push(c - a / 2 + (j + 0.5) * dy);
  return { pts, dy };
}

// Fasore di regime (C, S) nel punto (x, y), con x > 0: z(t) = C sin ωT − S cos ωT, T = t + LEAD.
function phasor(H, lam, x, y) {
  const k = TWO_PI / lam, e2 = H.dy * H.dy;
  let Cs = 0, Ss = 0, rmin = Infinity;
  for (let j = 0; j < H.pts.length; j++) {
    const dy = y - H.pts[j], r = Math.sqrt(x * x + dy * dy + e2);
    if (r < rmin) rmin = r;
    const A = H.dy / Math.sqrt(lam * r) * (1 + x / r) / 2, ph = k * r + Math.PI / 4;
    Cs += A * Math.cos(ph); Ss += A * Math.sin(ph);
  }
  return [Cs, Ss, rmin];
}

// Valore dell'onda all'istante t: a sinistra l'onda piana, a destra la somma di Huygens (con il fronte che entra morbido).
function valueAt(H, p, x, y, t) {
  const f = V / p.lam, w = TWO_PI * f;
  if (x < 0) return Math.sin(w * (t + LEAD - x / V));
  const [Cs, Ss, rmin] = phasor(H, p.lam, x, y), T = t + LEAD, ta = T - rmin / V;
  if (ta < 0) return 0;
  return Math.min(1, ta * f * 0.7) * (Cs * Math.sin(w * T) - Ss * Math.cos(w * T));
}

// Ampiezza tipica a distanza r (≈ n a / √(λ r), al più 1): il disegno la compensa quasi tutta, altrimenti lontano dalla
// parete non si vedrebbe più nulla. Le formule dicono sempre il valore vero.
const ampRef = (p, n, r) => Math.min(1, n * p.a / Math.sqrt(p.lam * Math.max(r, 1e-3)));
const smooth = u => { const v = clamp(u, 0, 1); return v * v * (3 - 2 * v); };

// Posizioni teoriche (Fraunhofer) sullo schermo: y = L tan θ con sin θ = m λ / s.
const yOn = (p, s) => (Math.abs(s) < 1 ? p.L * Math.tan(Math.asin(s)) : null);

// Ordine spento dal primo minimo della singola fenditura: solo se quel minimo esiste (a > λ).
const missing = p => p.a > p.lam && Math.abs(p.d / p.a - Math.round(p.d / p.a)) < 0.02;

export function makeSlits(n) {
  const stage = new Stage();
  let buf = null, cache = null, scr = null;
  const bandC = [255, 225, 90];   // luce delle frange: la banda è scura in tutti e due i temi
  const two = n === 2, id3 = two ? 'slit2' : 'slit1', back = background3d(id3, { default3d: true, labels: 'x' });
  let view3 = null;   // ultima camera 3D, per toccare e trascinare a camera girata
  const at3 = (p, x, y, z = 0) => (p.show3d && view3 ? view3.p(x, y, z) : [x, y]);
  const keyOf = p => `${p.lam}|${p.a}|${two ? p.d : 0}`;

  // Campo di regime su celle di lato h, da x = XL a xEnd e da y = 0 a YF. Con un parametro in movimento la griglia è larga;
  // quando si ferma si rifà fine.
  function fieldCache(p, xEnd, still) {
    const key = `${keyOf(p)}|${xEnd}`, now = performance.now();
    if (cache?.key === key && (cache.fine || (!still && now - cache.t < 160))) return cache;
    const fine = still || !cache || cache.key === key;
    const area = (xEnd - XL) * YF, h = Math.max(p.lam / 12, Math.sqrt(area / CELLS)) * (fine ? 1 : 2);
    const W = Math.ceil((xEnd - XL) / h), Hh = Math.ceil(YF / h), N = W * Hh, i0 = Math.ceil(-XL / h - 0.5);
    const H = huygens(p, n), Cs = new Float32Array(N), Ss = new Float32Array(N), R = new Float32Array(N), A = new Float32Array(N);
    for (let j = 0; j < Hh; j++) {
      const y = (j + 0.5) * h, edge = 1 - smooth((y - YF * 0.8) / (YF * 0.2));
      for (let i = 0; i < W; i++) {
        const x = XL + (i + 0.5) * h, k = j * W + i;
        if (i < i0) { A[k] = edge * 0.6 * smooth((x - XL) / 2); continue; }
        const [c, s, r] = phasor(H, p.lam, x, y), g = Math.pow(ampRef(p, n, r), -0.85);
        Cs[k] = c * g; Ss[k] = s * g; R[k] = r; A[k] = edge;
      }
    }
    cache = { key, t: now, fine, h, W, Hh, i0, Cs, Ss, R, A };
    return cache;
  }

  // Intensità di regime sullo schermo (x = L), normalizzata al massimo.
  function screenI(p) {
    const key = `${keyOf(p)}|${p.L}`;
    if (scr?.key === key) return scr;
    const H = huygens(p, n), K = 400, ys = [], I = [];
    let mx = 1e-12;
    for (let i = 0; i <= K; i++) {
      const y = -YF + 2 * YF * i / K, [c, s] = phasor(H, p.lam, p.L, y), v = c * c + s * s;
      ys.push(y); I.push(v); mx = Math.max(mx, v);
    }
    scr = { key, ys, I: I.map(v => v / mx) };
    return scr;
  }

  const probeH = p => huygens(p, n);
  // Quota del galleggiante: lo stesso rilievo disegnato sul banco (compensato con la distanza come il resto dell'onda).
  const bump = (p, t) => reliefOf(p) * valueAt(probeH(p), p, p.px, p.py, t) * Math.pow(ampRef(p, n, Math.hypot(p.px, p.py)), -0.85) * (1 - smooth((Math.abs(p.py) - YF * 0.8) / (YF * 0.2)));

  // Banco pieno: lamina forata, piano con l'onda in rilievo, schermo con le frange.
  function bench(p, t, M, still) {
    const T = t + LEAD, f = V / p.lam, rim = 0.35, low = -0.9, lip = 0.12, hz = reliefOf(p), end = p.showScreen ? p.L : XB + 1, F = fieldCache(p, p.showScreen ? p.L : VIEW.xmax - 1, still);
    const box = (x0, x1, y0, y1, z0, z1, color, o) => ({ c: [(x0 + x1) / 2, (z0 + z1) / 2, -(y0 + y1) / 2], s: [Math.max(x1 - x0, 0.01), z1 - z0, Math.max(y1 - y0, 0.01)], color, ...o });
    const boxes = [box(XL - rim, XB + rim, YF, YF + rim, low, lip, 'solid'), box(XL - rim, XB + rim, -YF - rim, -YF, low, lip, 'solid'), box(XL - rim, XL, -YF, YF, low, lip, 'solid'), box(XB, XB + rim, -YF, YF, low, lip, 'solid')];
    let y0 = -YF;
    for (const y1 of [...slitCenters(p, n).map(c => c - p.a / 2), YF]) { boxes.push(box(-0.14, 0.14, y0, Math.max(y1, y0 + 0.01), -0.3, HW, 'steel')); y0 = y1 + p.a; }
    boxes.push(p.showScreen ? box(p.L, p.L + 0.25, -YF, YF, -0.3, HS, 'solid') : box(XB, XB + rim, -YF, YF, low, low + 0.1, 'solid'));
    const zp = bump(p, t), r = 0.27, on = !p.showScreen || p.px < p.L - r, ball = { c: [p.px, on ? zp + 0.4 * r : -1e3, -p.py], r, color: M.vec.weight };
    solidScene({ up: 'z', unit: 3.4, floor: low, cx: 6, far: 14, light: [-0.62, 0.70, -0.42], boxes, balls: [ball], bound: [XL - rim, XB + rim, -YF - rim, YF + rim] });
    lightField({ x0: XL, x1: XB, yf: YF, map: phasorMap(`${F.key}|${F.fine}`, F, XL, TWO_PI / p.lam), gridW: F.W * F.h, gridH: F.Hh * F.h, start: XL, end, lam: p.lam, V, T, hz, color: M.vec.vel, base: M.dark ? '#15181f' : '#e6e0cf',
      wall: [HW, p.a, two ? p.d : 0], pan: p.showScreen ? HS : 0, dot: on ? [p.px, p.py, zp + 0.4 * r, r] : null });
    if (p.showScreen) { const sc = screenI(p); bandScreen({ key: sc.key, x: p.L, yf: YF, h: HS, I: sc.I, T, V, f, color: '#ffe15a' }); }
    return { zp, on, low };
  }

  const params = [
    { key: 'lam', label: 'Lunghezza d\'onda  λ', unit: 'm', min: 0.3, max: 2.5, step: 0.05, value: 0.8, tune: true },
    { key: 'a', label: two ? 'Larghezza di ogni fenditura  a' : 'Larghezza della fenditura  a', unit: 'm', min: 0.1, max: 6, step: 0.05, value: two ? 0.4 : 2, tune: true },
    two && { key: 'd', label: 'Distanza tra le fenditure  d', unit: 'm', min: 0.6, max: 8, step: 0.05, value: 2.4, tune: true },
    { key: 'L', label: 'Distanza dello schermo  L', unit: 'm', min: 5, max: 17, step: 0.1, value: 12, tune: true },
    { key: 'show3d', type: 'toggle', label: 'Vista 3D', value: true, live: true, refit: true },
    { key: 'showScreen', type: 'toggle', label: 'Schermo e intensità', short: 'Schermo', icon: 'envelope', value: true, live: true },
    { key: 'showRays', type: 'toggle', label: two ? 'Direzioni dei massimi' : 'Direzioni dei minimi', short: two ? 'Massimi' : 'Minimi', icon: 'nodal', value: true, live: true },
    { key: 'showTrace', type: 'toggle', label: 'Segnale nella sonda', short: 'Segnale sonda', icon: 'probe', value: false, live: true },
    { key: 'px', label: 'Sonda x', unit: 'm', min: 0.2, max: 17, step: 0.1, value: 7, live: true, hidden: true },
    { key: 'py', label: 'Sonda y', unit: 'm', min: -9, max: 9, step: 0.1, value: 2, live: true, hidden: true },
    { key: 'tMax', label: 'Durata della simulazione', unit: 's', min: 10, max: 300, step: 5, value: 60 },
  ].filter(Boolean);

  const presets = two ? [
    { label: 'Esperimento di Young', values: { lam: 0.8, a: 0.4, d: 2.4, L: 12, showScreen: true, showRays: true } },
    { label: 'Fenditure più vicine', values: { lam: 0.8, a: 0.4, d: 1.2, L: 12, showScreen: true, showRays: true } },
    { label: 'Fenditure larghe: inviluppo', values: { lam: 0.6, a: 1.2, d: 3.6, L: 14, showScreen: true, showRays: true } },
    { label: 'Ordine mancante (d = 3a)', values: { lam: 0.6, a: 1, d: 3, L: 14, showScreen: true, showRays: true } },
  ] : [
    { label: 'Diffrazione', values: { lam: 0.8, a: 2, L: 12, showScreen: true, showRays: true } },
    { label: 'Fenditura stretta (a ≈ λ)', values: { lam: 1, a: 1.1, L: 10, showScreen: true, showRays: true } },
    { label: 'Fenditura larga (a ≫ λ)', values: { lam: 0.5, a: 5, L: 14, showScreen: true, showRays: true } },
  ];

  return {
    id: two ? 'slit2' : 'slit1',
    title: two ? 'Doppia fenditura' : 'Fenditura singola',
    subtitle: two ? 'Esperimento di Young: frange di interferenza' : 'Diffrazione e principio di Huygens',
    dt: 1 / 120,
    sweepHorizon: 15,
    gridLabels: 'x',   // l'asse y coincide con la parete: i suoi numeri coprirebbero le graffe
    params,
    presets,
    drawBackground(ctx, cam, colors) {
      if (ctx.canvas.isConnected) { back(ctx, cam, colors); return; }
      ctx.fillStyle = palette(colors).bg; ctx.fillRect(0, 0, cam.w, cam.h);   // istantanee: disegno piatto su fondo pieno
    },
    orbit(dx, dy, p) { return orbit3d(id3, !!p.show3d, dx, dy); },
    view: p => (p.show3d ? (typeof innerWidth === 'number' && innerWidth <= 680 ? { xmin: -10.6, xmax: 22.6, ymin: -14, ymax: 11 } : { xmin: -9, xmax: 21, ymin: -14.2, ymax: 11.2 }) : { ...VIEW }),
    init(p) { return { t: 0, tEnd: p.tMax }; },
    step(s, dt) { s.t += dt; },
    done: s => s.t >= s.tEnd,

    sample(s, p) { return { t: s.t, y: valueAt(probeH(p), p, p.px, p.py, s.t) }; },
    graphs: [{ title: 'Segnale nella sonda', series: [{ key: 'y', label: 'onda', color: 'weight' }] }],

    handles(s, p) {
      const at = (id, x, y, z) => { const [a, b] = at3(p, x, y, z); return { id, x: a, y: b }; };
      return [at('probe', p.px, p.py), at('screen', p.L, -YF * (p.show3d ? 0.96 : 0.86)), at('slit', 0, (two ? p.d : p.a) / 2, HW)];
    },
    drag(id, wx, wy, p) {
      if (p.show3d && view3) [wx, wy] = view3.unproject(wx, wy, id === 'slit' ? HW : 0);
      if (id === 'probe') {
        p.px = clamp(Math.round(wx * 10) / 10, 0.2, p.show3d ? (p.showScreen ? p.L - 0.4 : XB - 0.4) : 21); p.py = clamp(Math.round(wy * 10) / 10, -9.5, 9.5); return 'live';
      }
      if (id === 'screen') p.L = clamp(Math.round(wx * 10) / 10, 5, 17);
      if (id === 'slit') {
        if (two) p.d = clamp(Math.round(2 * wy * 20) / 20, Math.max(0.6, p.a + 0.1), 8);
        else p.a = clamp(Math.round(2 * wy * 20) / 20, 0.1, 6);
      }
    },
    mount() { stage.reset(); cache = null; scr = null; },

    draw(P, s, p, ui) {
      const S = stage.begin(P, ui), S0 = P.S;
      const V3 = S.snap ? null : camera3d(S, id3, !!p.show3d, -50 / DEG, 30 / DEG, { up: 'z' }), Q = V3?.tilt() > 0.001 ? V3 : null;
      if (!S.snap) view3 = Q;
      P.flat = S0.bind(P);
      if (Q) this.scene3(P, S, s, p, ui, Q); else this.scene(P, S, s, p, ui);
      P.S = S0;
    },

    // Modello pieno: banco, lamina, schermo; sopra lo schermo il grafico della stessa intensità.
    scene3(P, S, s, p, ui, Q) {
      const M = S.M, cam = P.cam, ctx = P.ctx, t = s.t, T = t + LEAD, f = V / p.lam, cI = M.vec.acc, cA = M.vec.normal, cTh = M.vec.applied;
      const B = bench(p, t, M, false), at = (x, y, z) => P.flat(...Q.p(x, y, z)), level = z => { P.S = (x, y) => at(x, y, z); };
      const g = S.grow('annot', 0.9), paths = two && (p.showTrace || ui.active === 'probe');
      {
        const [a, b] = at(9.5, -YF - 0.35, B.low);
        tex(P, a, b + 20, '\\text{rilievo dell’onda ampliato}', { size: 12.5, color: M.muted, halo: M.bg, align: 'left', alpha: 0.85 * g });
      }
      level(HW);
      if (!two) brace(P, [0, -p.a / 2], [0, p.a / 2], symVal(P, 'a', uq('m', p.a)), { color: cA, grow: g, gap: 10 });
      else {
        brace(P, [0, -p.d / 2], [0, p.d / 2], symVal(P, 'd', uq('m', p.d)), { color: cA, grow: g, gap: 10 });
        if (p.a * cam.scale > 26) brace(P, [0, p.d / 2 - p.a / 2], [0, p.d / 2 + p.a / 2], 'a', { side: -1, color: cA, grow: g, gap: 8, size: 15 });
      }
      level(0);
      brace(P, [-4.6, -YF], [-4.6 + p.lam, -YF], '\\lambda', { side: -1, color: M.vec.vel, grow: g, gap: 6, size: 18 });

      if (p.showRays) {
        const gr = S.grow('rays', 1), s0 = two ? p.d : p.a, y1 = yOn(p, p.lam / s0), X = p.showScreen ? p.L : 12;
        if (y1 != null) {
          const e = Math.min(1, YF * 0.95 / y1), k = X / p.L;
          for (const q of [1, -1]) P.line([[0, 0], [p.L * e * k * gr, q * y1 * e * k * gr]], { color: cTh, width: 2, dash: [7, 6] });
          // L'angolo sta sul piano del banco: arco in prospettiva dall'asse alla direzione.
          const th = Math.atan2(y1, p.L), rA = Math.min(5.2, 0.45 * p.L), arc = Array.from({ length: 25 }, (_, i) => [rA * Math.cos(th * i / 24 * gr), rA * Math.sin(th * i / 24 * gr)]);
          P.line([[0, 0], [rA * 1.25, 0]], { color: cTh, width: 1.4, alpha: 0.8 * gr }); P.line(arc, { color: cTh, width: 1.8, alpha: gr });
          if (!paths) { const [a, b] = P.S((rA + 0.8) * Math.cos(th / 2), (rA + 0.8) * Math.sin(th / 2)); tex(P, a, b, '\\theta_1', { size: 18, color: cTh, halo: M.bg, alpha: gr }); }
        }
      }

      if (p.showScreen) {
        const sc = screenI(p), gs = S.grow('screen', 0.9), z0 = HS + UPI, lit = y => smooth((T - Math.hypot(p.L, y) / V) * f * 0.35);
        const up = (y, v) => at(p.L, y, z0 + AMP * v * gs), path = fn => { ctx.beginPath(); sc.ys.forEach((y, i) => ctx[i ? 'lineTo' : 'moveTo'](...up(y, fn(y, i)))); };
        ctx.save(); ctx.lineJoin = 'round';
        path((y, i) => sc.I[i] * lit(y)); ctx.lineTo(...up(YF, 0)); ctx.lineTo(...up(-YF, 0)); ctx.closePath(); ctx.fillStyle = cI; ctx.globalAlpha = 0.2 * gs; ctx.fill();
        path(() => 0); ctx.strokeStyle = M.muted; ctx.lineWidth = 1; ctx.globalAlpha = 0.5 * gs; ctx.stroke();
        path((y, i) => sc.I[i]); ctx.strokeStyle = cI; ctx.lineWidth = 1.4; ctx.globalAlpha = 0.35 * gs; ctx.stroke();   // il profilo è già accennato, poi si accende
        path((y, i) => sc.I[i] * lit(y)); ctx.lineWidth = 2.4; ctx.globalAlpha = gs * lit(0); ctx.stroke();
        ctx.restore();
        const [la, lb] = up(YF, 0); tex(P, la + 8, lb - 16, 'I(y)', { size: 17, color: cI, halo: M.bg, alpha: gs, align: 'left' });
        level(0); brace(P, [0, -YF - 0.35], [p.L, -YF - 0.35], symVal(P, 'L', uq('m', p.L)), { side: 1, color: M.text, grow: gs, gap: 14, size: 16 });
        if (p.showRays) {   // ordini previsti dalla formula: una tacca sulle frange e il numero sopra il grafico
          const gr = S.grow('rays', 1), s0 = two ? p.d : p.a, at0 = y => sc.I[Math.round((y + YF) / (2 * YF) * (sc.I.length - 1))] ?? 0;
          let last = null;
          const put = (m, y) => {
            const [a, b] = at(p.L, y, HS - 0.55), [c, d] = at(p.L, y, z0), [e, h] = up(y, at0(y));
            ctx.save(); ctx.strokeStyle = cTh; ctx.lineWidth = 1.6; ctx.globalAlpha = 0.95 * gr; ctx.beginPath(); ctx.moveTo(a, b); ctx.lineTo(c, d); ctx.stroke(); ctx.restore();
            tex(P, e, h - 13, `${m}`.replace('-', '−'), { size: 14, color: cTh, halo: M.bg, alpha: gr });
          };
          if (two) { put(0, 0); last = at(p.L, 0, z0); }
          for (let m = 1; m <= 20; m++) {
            const y = yOn(p, m * p.lam / s0);
            if (y == null || y > YF - 0.2) break;
            const q = at(p.L, y, z0);
            if (last && Math.hypot(q[0] - last[0], q[1] - last[1]) < 17) continue;
            last = q; put(m, y); put(-m, -y);
          }
        }
      }

      const cen = slitCenters(p, n);
      if (paths) for (const [i, c] of cen.entries()) {
        P.line([[0, c], [p.px, p.py]], { color: M.text, width: 1.8 });
        const [a, b] = P.S(p.px * 0.55, c + (p.py - c) * 0.55);
        tex(P, a, b + (i ? -15 : 15), i ? 'r_1' : 'r_2', { size: 17, color: M.text, halo: M.bg });
      }
      if (p.showTrace && B.on) {
        // Il segnale sta davanti al banco, in basso a destra: non copre né l'onda né le frange. Ha il colore del galleggiante.
        const H = probeH(p), gain = 1 / ampRef(p, n, Math.hypot(p.px, p.py)), Wpx = cam.w <= 680 ? 170 : 240, gap = 6;
        const qa = Math.min(at(XB, -YF, B.low)[0], cam.w - (cam.padFn?.().right ?? 0) - 20) - Wpx - gap - 8, b = Math.max(at(XL, -YF, B.low)[1] - (cam.w <= 680 ? 14 : 24), at(9.5, -YF, B.low)[1] + 82);
        scopeTrace(P, qa, b, tt => valueAt(H, p, p.px, p.py, tt) * gain, t, { win: 3 / f * Wpx / 260, Wpx, gap, valPx: z => z * 34, color: M.vec.weight, grow: S.grow('scope', 0.8) });
      }
      if (p.showScreen) P.handle(p.L, -YF * 0.96, ui.active === 'screen');
      level(HW); P.handle(0, (two ? p.d : p.a) / 2, ui.active === 'slit');
    },

    scene(P, S, s, p, ui) {
      const M = S.M, cam = P.cam, ctx = P.ctx, t = s.t, f = V / p.lam, w = TWO_PI * f;
      const cW = M.vec.vel, cI = M.vec.acc, cA = M.vec.normal, cTh = M.vec.applied, T = t + LEAD;

      // Onda: si disegnano solo le creste, nel colore di λ; valli e zone di annullamento restano del fondo.
      const xEnd = p.showScreen ? p.L : VIEW.xmax - 1, F = fieldCache(p, xEnd, ui.snapshot), { W, Hh } = F;
      if (!buf || buf.width !== W || buf.height !== Hh) { buf = document.createElement('canvas'); buf.width = W; buf.height = Hh; }
      const bctx = buf.getContext('2d'), img = bctx.createImageData(W, Hh), d = img.data;
      const [pr, pg, pb] = [1, 3, 5].map(i => parseInt(cW.slice(i, i + 2), 16));
      const sw = Math.sin(w * T), cw = Math.cos(w * T), row = new Float32Array(F.i0);
      for (let i = 0; i < F.i0; i++) row[i] = Math.sin(w * (T - (XL + (i + 0.5) * F.h) / V));
      for (let j = 0, k = 0; j < Hh; j++) {
        for (let i = 0; i < W; i++, k++) {
          let z;
          if (i < F.i0) z = row[i];
          else {
            const ta = T - F.R[k] / V;
            z = ta <= 0 ? 0 : Math.min(1, ta * f * 0.7) * (F.Cs[k] * sw - F.Ss[k] * cw);
          }
          if (z <= 0) continue;
          const q = k * 4;
          d[q] = pr; d[q + 1] = pg; d[q + 2] = pb;
          d[q + 3] = 235 * F.A[k] * Math.min(1, z * Math.sqrt(z));
        }
      }
      bctx.putImageData(img, 0, 0);
      ctx.save();
      ctx.globalAlpha = S.grow('field', 0.8);
      ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
      const [fx, fy] = P.S(XL, 0), fw = W * F.h * cam.scale, fh = Hh * F.h * cam.scale;
      ctx.beginPath(); ctx.rect(fx, fy - fh, (xEnd - XL) * cam.scale, 2 * fh); ctx.clip();
      ctx.drawImage(buf, fx, fy, fw, fh);
      ctx.translate(0, 2 * fy); ctx.scale(1, -1);
      ctx.drawImage(buf, fx, fy, fw, fh);
      ctx.restore();

      // Parete con le aperture.
      const gW = S.grow('wall', 0.7), cen = slitCenters(p, n);
      let y0 = -YF;
      for (const y1 of [...cen.map(c => c - p.a / 2), YF]) {
        if (y1 > y0) P.line([[0, y0 * gW], [0, y1 * gW]], { color: M.text, width: 5 });
        y0 = y1 + p.a;
      }

      const paths = two && (p.showTrace || ui.active === 'probe');
      const g = S.grow('annot', 0.9);
      // Graffe: a (verde) sull'apertura, d tra i centri nella doppia fenditura.
      if (!two) brace(P, [0, -p.a / 2], [0, p.a / 2], symVal(P, 'a', uq('m', p.a)), { color: cA, grow: g, gap: 10 });
      else {
        brace(P, [0, -p.d / 2], [0, p.d / 2], symVal(P, 'd', uq('m', p.d)), { color: cA, grow: g, gap: 10 });
        if (p.a * cam.scale > 26) brace(P, [0, p.d / 2 - p.a / 2], [0, p.d / 2 + p.a / 2], 'a', { side: -1, color: cA, grow: g, gap: 8, size: 15 });
      }

      // Lunghezza d'onda: il passo delle creste, sopra l'onda che arriva.
      brace(P, [-4.6, YF * 0.95], [-4.6 + p.lam, YF * 0.95], '\\lambda', { side: 1, color: cW, grow: g, gap: 5, size: 18 });

      // Lo schermo di taglio, le frange come si vedono di fronte e, accanto, il grafico dell'intensità.
      const fr = p.L + 0.5, frW = 1.5, num = fr + frW + 0.65, base = num + 0.75, amp = 3;
      if (p.showScreen) {
        const sc = screenI(p), gs = S.grow('screen', 0.9), K = sc.ys.length;
        P.line([[p.L, -YF * gs], [p.L, YF * gs]], { color: M.text, width: 3 });
        // Le frange si accendono quando l'onda arriva: ritardo = distanza dal centro delle aperture.
        const lit = y => smooth((T - Math.hypot(p.L, y) / V) * f * 0.35);
        const [xa, yt] = P.S(fr, YF), [xb, yb] = P.S(fr + frW, -YF);
        ctx.save();
        ctx.fillStyle = M.dark ? '#000' : M.text; ctx.globalAlpha = gs; ctx.fillRect(xa, yt, xb - xa, yb - yt);
        const gr = ctx.createLinearGradient(0, yb, 0, yt);
        for (let i = 0; i < K; i++) gr.addColorStop(i / (K - 1), rgba(bandC, Math.pow(sc.I[i] * lit(sc.ys[i]), 0.6)));
        ctx.fillStyle = gr; ctx.fillRect(xa, yt, xb - xa, yb - yt);
        ctx.strokeStyle = M.muted; ctx.globalAlpha = 0.6 * gs; ctx.lineWidth = 1; ctx.strokeRect(xa, yt, xb - xa, yb - yt);
        ctx.restore();
        P.line([[base, -YF], [base, YF]], { color: 'muted', width: 1, alpha: 0.5 * gs });
        // Prima che l'onda arrivi il profilo è già accennato; poi si accende.
        P.line(sc.ys.map((y, i) => [base + amp * sc.I[i] * gs, y]), { color: cI, width: 1.4, alpha: 0.35 * gs });
        const on = sc.ys.map((y, i) => [base + amp * sc.I[i] * lit(y) * gs, y]);
        ctx.save();
        ctx.beginPath(); ctx.moveTo(...P.S(base, -YF));
        for (const q of on) ctx.lineTo(...P.S(...q));
        ctx.lineTo(...P.S(base, YF)); ctx.closePath();
        ctx.fillStyle = cI; ctx.globalAlpha = 0.16 * gs; ctx.fill();
        ctx.restore();
        P.line(on, { color: cI, width: 2.4, alpha: gs * lit(0) });
        const [la, lb] = P.S(base + amp * 0.5, YF);
        tex(P, la, lb - 14, 'I(y)', { size: 17, color: cI, halo: M.bg, alpha: gs });
        brace(P, [0, -YF], [p.L, -YF], symVal(P, 'L', uq('m', p.L)), { side: 1, color: M.text, grow: gs, gap: 6, size: 16 });
      }

      // Direzioni teoriche: minimi a sin θ = mλ/a (singola) o massimi a sin θ = mλ/d (doppia). Solo la prima attraversa
      // l'onda; le altre si leggono dal numero d'ordine accanto alle frange.
      if (p.showRays) {
        const gr = S.grow('rays', 1), s0 = two ? p.d : p.a, y1 = yOn(p, p.lam / s0);
        if (y1 != null) {
          const e = Math.min(1, YF * 0.8 / y1);
          for (const q of [1, -1]) P.line([[0, 0], [p.L * e * gr, q * y1 * e * gr]], { color: cTh, width: 2, dash: [7, 6] });
          const th = Math.atan2(y1, p.L), rA = 96, [ox, oy] = P.S(0, 0);
          P.line([[0, 0], [rA * 1.25 / cam.scale, 0]], { color: cTh, width: 1.4, alpha: 0.8 * gr });
          angleMark(P, 0, 0, rA, 0, th, '', { color: cTh, grow: gr });
          if (!paths) tex(P, ox + rA * Math.cos(th) - 16 * Math.sin(th), oy - rA * Math.sin(th) - 16 * Math.cos(th), '\\theta_1', { size: 18, color: cTh, halo: M.bg, alpha: gr });
        }
        if (p.showScreen) {
          let last = two ? 0 : -1e9;
          const put = (m, y) => {
            const [a, b] = P.S(num, y);
            P.line([[p.L, y], [fr + frW, y]], { color: cTh, width: 1.4, alpha: 0.9 * gr });
            tex(P, a, b, `${m}`.replace('-', '−'), { size: 14, color: cTh, halo: M.bg, alpha: gr });
          };
          if (two) put(0, 0);
          for (let m = 1; m <= 20; m++) {
            const y = yOn(p, m * p.lam / s0);
            if (y == null || y > YF - 0.2) break;
            if ((y - last) * cam.scale < 17) continue;
            last = y; put(m, y); put(-m, -y);
          }
        }
      }

      // Sonda.
      // Doppia fenditura: con la sonda in uso si vedono i due cammini di cui conta la differenza.
      if (paths) for (const [i, c] of cen.entries()) {
        P.line([[0, c], [p.px, p.py]], { color: M.text, width: 1.8 });
        const [a, b] = P.S(p.px * 0.55, c + (p.py - c) * 0.55);
        tex(P, a, b + (i ? -15 : 15), i ? 'r_1' : 'r_2', { size: 17, color: M.text, halo: M.bg });
      }
      const clean = typeof document !== 'undefined' && document.body.classList.contains('clean-capture');
      if (!clean || p.showTrace) {
        const [qa, qb] = P.S(p.px, p.py);
        if (p.showTrace) {
          const H = probeH(p), gain = p.px < 0 ? 1 : 1 / ampRef(p, n, Math.hypot(p.px, p.py));
          // La traccia si ferma prima dello schermo: non deve coprire le frange.
          const Wpx = p.showScreen ? clamp(P.S(p.L, 0)[0] - qa - 44, 120, 260) : 260;
          scopeTrace(P, qa, qb, tt => valueAt(H, p, p.px, p.py, tt) * gain, t, { win: 3 / f * Wpx / 260, Wpx, valPx: z => z * 34, color: M.vec.weight, grow: S.grow('scope', 0.8) });
        }
        P.circle(p.px, p.py, 5, { fill: 'weight' });
      }
      P.handle(p.px, p.py, ui.active === 'probe');
      if (p.showScreen) P.handle(p.L, -YF * 0.86, ui.active === 'screen');
      P.handle(0, two ? p.d / 2 : p.a / 2, ui.active === 'slit');
    },

    // Condizione mostrata sulla scena: larghezza della fenditura contro lunghezza d'onda, ordini spenti.
    regime(s, p) {
      const a = `a=${uq('m', p.a)}`, l = `\\lambda=${uq('m', p.lam)}`, k = p.d / p.a;
      if (two && p.d < p.lam) return { key: 'one', color: 'weight', title: '\\text{Solo il massimo centrale}', why: `d=${uq('m', p.d)}<${l}` };
      if (two && missing(p)) return { key: 'miss' + Math.round(k), color: 'applied', title: `\\text{Manca l’ordine }m=\\pm${Math.round(k)}`, why: `d=${Math.round(k)}\\,a` };
      if (two) return { key: 'many', color: 'normal', title: '\\text{Più massimi di interferenza}', why: `d=${uq('m', p.d)}\\ge ${l}` };
      return p.a <= p.lam
        ? { key: 'open', color: 'normal', title: '\\text{Nessun minimo di diffrazione}', why: `${a}\\le ${l}` }
        : { key: 'beam', color: 'applied', title: '\\text{Compaiono i minimi}', why: `${a}>${l}` };
    },

    formulas(s, p) {
      const lam = p.lam, A = t => C('normal', t), Th = t => C('applied', t);
      const s1 = lam / (two ? p.d : p.a), th1 = s1 < 1 ? Math.asin(s1) * DEG : null;
      const out = [{ h: 'Onda' }, { tex: `\\lambda=${uq('m', lam)}\\qquad f=\\dfrac{v}{\\lambda}=${uq('Hz', V / lam)}` }];
      if (!two) {
        out.push({ h: 'Minimi di diffrazione' },
          { key: true, tex: `${A('a')}\\,\\sin ${Th('\\theta_m')}=m\\,\\lambda\\qquad m=\\pm1,\\pm2,\\dots` },
          th1 != null
            ? { tex: `\\sin ${Th('\\theta_1')}=\\dfrac{\\lambda}{${A('a')}}=${tn(s1, 3)}\\ \\Rightarrow\\ ${Th('\\theta_1')}=${tn(th1, 1)}°` }
            : { tex: `${A('a')}<\\lambda:\\ \\text{nessun minimo, l'onda si apre su tutto il semipiano}`, cls: 'warn' },
          th1 != null && { h: 'Frangia centrale sullo schermo' },
          th1 != null && { key: true, tex: `\\text{larghezza}=2L\\tan ${Th('\\theta_1')}=${uq('m', 2 * p.L * Math.tan(th1 / DEG))}` });
      } else {
        const dy = lam * p.L / p.d, ratio = p.d / p.a;
        out.push({ h: 'Massimi di interferenza' },
          { key: true, tex: `${A('d')}\\,\\sin ${Th('\\theta_m')}=m\\,\\lambda\\qquad m=0,\\pm1,\\pm2,\\dots` },
          th1 != null && { tex: `\\sin ${Th('\\theta_1')}=\\dfrac{\\lambda}{${A('d')}}=${tn(s1, 3)}\\ \\Rightarrow\\ ${Th('\\theta_1')}=${tn(th1, 1)}°` },
          { h: 'Distanza tra le frange (angoli piccoli)' },
          { key: true, tex: `\\Delta y\\approx\\dfrac{\\lambda L}{${A('d')}}=${uq('m', dy)}` },
          { h: 'Inviluppo della singola fenditura' },
          { tex: `${A('a')}\\,\\sin\\theta=m\\,\\lambda\\ \\Rightarrow\\ \\text{frange spente dove cade un minimo}` },
          missing(p) && { tex: `${A('d')}=${Math.round(ratio)}\\,${A('a')}:\\ \\text{manca l'ordine } m=\\pm${Math.round(ratio)}`, cls: 'warn' });
      }
      // Sonda: differenza di cammino dalle due fenditure (doppia) o intensità relativa.
      const H = probeH(p), [c, sn] = phasor(H, lam, Math.max(0.01, p.px), p.py);
      out.push({ h: 'Nella sonda' });
      if (two) {
        const r1 = Math.hypot(p.px, p.py - p.d / 2), r2 = Math.hypot(p.px, p.py + p.d / 2), q = Math.abs(r1 - r2) / lam;
        const fr = q % 1, kind = fr < 0.15 || fr > 0.85 ? 'costruttiva' : Math.abs(fr - 0.5) < 0.15 ? 'distruttiva' : 'intermedia';
        out.push({ tex: `\\dfrac{|r_1-r_2|}{\\lambda}=${tn(q, 2)}\\ \\Rightarrow\\ \\text{${kind}}` });
      }
      out.push({ tex: `\\text{ampiezza}=${tn(Math.hypot(c, sn), 2)}\\qquad (\\text{onda piana}=1)` });
      out.push({ h: 'Istante attuale' }, { tex: `t=${uq('s', s.t)}` });
      return out.filter(Boolean);
    },

    theory: two ? THEORY2 : THEORY1,
  };
}

const THEORY1 = `
<h2>Fenditura singola</h2>
<p>Un'onda piana (le creste sono rette parallele) arriva su una parete con un'apertura larga $a$. Oltre la parete l'onda non prosegue come un fascio dai bordi netti: si <b>allarga</b> anche nella zona d'ombra. È la <b>diffrazione</b>.</p>

<h3>Principio di Huygens</h3>
<p>Ogni punto di un fronte d'onda si comporta come una sorgente di onde circolari; il fronte successivo è la somma di tutte queste onde. Nella simulazione l'onda oltre la parete è calcolata proprio così: si sommano le onde di tanti punti dell'apertura.</p>

<h3>Dove cadono i minimi</h3>
<p>Dividiamo l'apertura in due metà. Nella direzione $\\theta$ in cui il bordo superiore e il bordo inferiore differiscono di un cammino $\\lambda$, ogni punto della metà superiore trova nella metà inferiore un compagno sfasato di $\\lambda/2$: si annullano a coppie. Quindi c'è un minimo quando</p>
$$a\\sin\\theta_m = m\\,\\lambda \\qquad m = \\pm1, \\pm2, \\dots$$
<p>Sullo schermo a distanza $L$ il minimo cade a $y_m = L\\tan\\theta_m$. La <b>frangia centrale</b> è larga $2L\\tan\\theta_1$, il doppio delle altre.</p>
<div class="box">Più la fenditura è stretta rispetto a $\\lambda$, più l'onda si apre. Se $a \\le \\lambda$ non c'è nessun minimo: l'apertura si comporta quasi come una sorgente puntiforme. Se $a \\gg \\lambda$ l'onda passa quasi dritta: è il limite dell'ottica geometrica.</div>

<h3>Prova con la simulazione</h3>
<ol>
  <li>Trascina la maniglia sul bordo dell'apertura per restringerla: cosa fa la frangia centrale?</li>
  <li>Misura sullo schermo la posizione del primo minimo e confrontala con $L\\tan\\theta_1$.</li>
  <li>Con «Fenditura larga» guarda la zona d'ombra dietro la parete: ci arriva l'onda?</li>
  <li>Allontana lo schermo: la figura si allarga, ma gli angoli $\\theta_m$ cambiano?</li>
</ol>

<h3>Esercizi</h3>
<details><summary>1. Luce con $\\lambda = 600$ nm attraversa una fenditura larga $0{,}12$ mm. A che angolo cade il primo minimo?</summary>
<p>$\\sin\\theta_1 = \\lambda/a = 6\\cdot10^{-7}/1{,}2\\cdot10^{-4} = 0{,}005$, quindi $\\theta_1 \\approx 0{,}29°$.</p></details>
<details><summary>2. Con la fenditura dell'esercizio 1 e uno schermo a 2 m, quanto è larga la frangia centrale?</summary>
<p>$2L\\tan\\theta_1 \\approx 2 \\cdot 2 \\cdot 0{,}005 = 0{,}02$ m $= 2$ cm.</p></details>
<details><summary>3. Perché si sente una voce da dietro un angolo ma non si vede chi parla?</summary>
<p>Il suono ha $\\lambda$ di circa un metro, paragonabile a porte e angoli: diffrange molto. La luce ha $\\lambda \\approx 0{,}5$ µm, molto più piccola: praticamente non diffrange.</p></details>
`;

const THEORY2 = `
<h2>Doppia fenditura (Young)</h2>
<p>Un'onda piana arriva su una parete con due aperture strette a distanza $d$. Ciascuna apertura diventa una sorgente di onde circolari, e le due sorgenti sono <b>in fase</b> perché le raggiunge la stessa onda. Oltre la parete le due onde interferiscono come in «Due sorgenti».</p>

<h3>Massimi e minimi</h3>
<p>In una direzione $\\theta$ la differenza di cammino tra le due aperture è $d\\sin\\theta$. Le onde arrivano in fase, e sullo schermo c'è una frangia chiara, quando</p>
$$d\\sin\\theta_m = m\\,\\lambda \\qquad m = 0, \\pm1, \\pm2, \\dots$$
<p>Le frange scure stanno a metà, dove $d\\sin\\theta = \\left(m + \\tfrac12\\right)\\lambda$. Per angoli piccoli $\\tan\\theta \\approx \\sin\\theta$ e le frange sono equidistanti:</p>
$$\\Delta y \\approx \\frac{\\lambda L}{d}$$
<div class="box">Nel 1801 Thomas Young usò questo esperimento per misurare la lunghezza d'onda della luce: dimostrò che la luce è un'onda.</div>

<h3>L'inviluppo</h3>
<p>Ogni apertura ha una larghezza $a$ e da sola produrrebbe la figura di diffrazione della fenditura singola. Le frange di interferenza stanno dentro quella figura: dove la singola fenditura ha un minimo ($a\\sin\\theta = m\\lambda$) la frangia si spegne. Se $d$ è un multiplo di $a$, un massimo cade proprio su un minimo: è un <b>ordine mancante</b>.</p>

<h3>Prova con la simulazione</h3>
<ol>
  <li>Avvicina le fenditure (maniglia sull'apertura in alto): le frange si allargano o si stringono?</li>
  <li>Misura $\\Delta y$ sullo schermo e confrontalo con $\\lambda L/d$.</li>
  <li>Porta la sonda su una frangia scura: cosa mostra il segnale? Quanto vale $|r_1-r_2|/\\lambda$?</li>
  <li>Con «Ordine mancante» conta le frange: quale manca?</li>
</ol>

<h3>Esercizi</h3>
<details><summary>1. Due fenditure distano $0{,}2$ mm e lo schermo è a 1,5 m. Le frange chiare distano 4,5 mm. Quanto vale $\\lambda$?</summary>
<p>$\\lambda = \\Delta y\\,d/L = 4{,}5\\cdot10^{-3}\\cdot 2\\cdot10^{-4}/1{,}5 = 6\\cdot10^{-7}$ m $= 600$ nm.</p></details>
<details><summary>2. Se si raddoppia $d$, cosa succede alle frange?</summary>
<p>$\\Delta y$ si dimezza: le frange diventano più fitte.</p></details>
<details><summary>3. Con $d = 3a$, quale ordine di interferenza manca?</summary>
<p>Il massimo $m = \\pm3$ ($d\\sin\\theta = 3\\lambda$) coincide con il primo minimo di diffrazione ($a\\sin\\theta = \\lambda$): manca.</p></details>
`;
