// Fenditure (singola e doppia): un'onda piana arriva da sinistra su una parete in x = 0 con una o due aperture.
// Oltre la parete l'onda è la somma delle onde circolari di tanti punti delle aperture (principio di Huygens–Fresnel):
// U = Σ Δy · √(1/(λ r)) · (1 + cos θ)/2 · e^{i(k r + π/4)}. Il regime si calcola una volta per cella (fasore) e
// a ogni fotogramma basta ruotarlo nel tempo; il fronte che avanza si ottiene dalla distanza dal punto più vicino.
import { tn, clamp } from '../core/math.js';
import { tex } from '../core/manim.js';
import { uq } from '../core/units.js';
import { Stage, C, symVal, brace, angleMark } from '../core/annot.js';
import { freeStrip } from '../core/strip.js';
import { scopeTrace } from '../core/osc.js';

const TWO_PI = 2 * Math.PI;
const V = 2;            // velocità dell'onda (m/s): fissa, conta solo λ
const XL = -7;          // l'onda piana parte da qui
const T_ARR = -XL / V;  // istante in cui arriva alla parete
const CELLS = 52000;   // più fitte che in «Due sorgenti»: il regime è in cache, a ogni fotogramma resta poco
const VIEW = { xmin: -7, xmax: 23, ymin: -9.8, ymax: 9.8 };
const DEG = 180 / Math.PI;

// Punti di Huygens delle aperture: centri delle aperture e larghezza.
function slitCenters(p, n) { return n === 1 ? [0] : [-p.d / 2, p.d / 2]; }
function huygens(p, n) {
  const lam = p.lam, a = p.a, m = clamp(Math.ceil(a / (lam / 6)), 4, 64), dy = a / m, pts = [];
  for (const c of slitCenters(p, n)) for (let j = 0; j < m; j++) pts.push(c - a / 2 + (j + 0.5) * dy);
  return { pts, dy };
}

// Fasore di regime (C, S) nel punto (x, y), con x > 0: z(t) = C sin ωT − S cos ωT, T = t − T_ARR.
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
  if (x < 0) { const tau = t - (x - XL) / V; return tau < 0 ? 0 : Math.min(1, tau * f * 2) * Math.sin(w * tau); }
  const [Cs, Ss, rmin] = phasor(H, p.lam, x, y), T = t - T_ARR, ta = T - rmin / V;
  if (ta < 0) return 0;
  return Math.min(1, ta * f * 0.7) * (Cs * Math.sin(w * T) - Ss * Math.cos(w * T));
}

// Guadagno del disegno: lontano dalle aperture l'onda è debole (≈ n a / √(λ r)); la si porta vicino a 1 a r ≈ 5 m.
const gainOf = (p, n) => clamp(Math.sqrt(5 * p.lam) / (n * p.a), 1, 4);

// Posizioni teoriche (Fraunhofer) sullo schermo: y = L tan θ con sin θ = m λ / s.
const yOn = (p, s) => (Math.abs(s) < 1 ? p.L * Math.tan(Math.asin(s)) : null);

export function makeSlits(n) {
  const stage = new Stage();
  let buf = null, cache = null, scr = null;
  const two = n === 2;
  const keyOf = p => `${p.lam}|${p.a}|${two ? p.d : 0}`;

  // Campo di regime per cella, ricalcolato solo quando cambiano parametri o inquadratura.
  function fieldCache(p, cam, CELL, w, h) {
    const [ax, ay] = cam.toWorld(0.5 * CELL, 0.5 * CELL), [bx, by] = cam.toWorld(1.5 * CELL, 1.5 * CELL);
    const key = `${keyOf(p)}|${w}|${h}|${ax.toFixed(4)}|${ay.toFixed(4)}|${(bx - ax).toFixed(5)}`;
    if (cache?.key === key) return cache;
    const H = huygens(p, n), N = w * h, Cs = new Float32Array(N), Ss = new Float32Array(N), R = new Float32Array(N);
    const sx = bx - ax, sy = by - ay;
    for (let j = 0; j < h; j++) {
      const y = ay + j * sy;
      for (let i = 0; i < w; i++) {
        const x = ax + i * sx;
        if (x < 0) continue;
        const [c, s, r] = phasor(H, p.lam, x, y), k = j * w + i;
        Cs[k] = c; Ss[k] = s; R[k] = r;
      }
    }
    cache = { key, Cs, Ss, R, ax, ay, sx, sy };
    return cache;
  }

  // Intensità di regime sullo schermo (x = L), normalizzata al massimo.
  function screenI(p) {
    const key = `${keyOf(p)}|${p.L}`;
    if (scr?.key === key) return scr;
    const H = huygens(p, n), K = 400, ys = [], I = [];
    let mx = 1e-12;
    for (let i = 0; i <= K; i++) {
      const y = VIEW.ymin + (VIEW.ymax - VIEW.ymin) * i / K, [c, s] = phasor(H, p.lam, p.L, y), v = c * c + s * s;
      ys.push(y); I.push(v); mx = Math.max(mx, v);
    }
    scr = { key, ys, I: I.map(v => v / mx) };
    return scr;
  }

  const probeH = p => huygens(p, n);

  const params = [
    { key: 'lam', label: 'Lunghezza d\'onda  λ', unit: 'm', min: 0.3, max: 2.5, step: 0.05, value: 0.8, tune: true },
    { key: 'a', label: two ? 'Larghezza di ogni fenditura  a' : 'Larghezza della fenditura  a', unit: 'm', min: 0.1, max: 6, step: 0.05, value: two ? 0.4 : 2, tune: true },
    two && { key: 'd', label: 'Distanza tra le fenditure  d', unit: 'm', min: 0.6, max: 8, step: 0.05, value: 2.4, tune: true },
    { key: 'L', label: 'Distanza dello schermo  L', unit: 'm', min: 5, max: 17, step: 0.1, value: 12, tune: true },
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
    view: () => ({ ...VIEW }),
    init(p) { return { t: 0, tEnd: p.tMax }; },
    step(s, dt) { s.t += dt; },
    done: s => s.t >= s.tEnd,

    sample(s, p) { return { t: s.t, y: valueAt(probeH(p), p, p.px, p.py, s.t) }; },
    graphs: [{ title: 'Segnale nella sonda', series: [{ key: 'y', label: 'onda', color: 'weight' }] }],

    handles(s, p) {
      return [
        { id: 'probe', x: p.px, y: p.py },
        { id: 'screen', x: p.L, y: VIEW.ymin + 0.9 },
        two ? { id: 'slit', x: 0, y: p.d / 2 } : { id: 'slit', x: 0, y: p.a / 2 },
      ];
    },
    drag(id, wx, wy, p) {
      if (id === 'probe') { p.px = clamp(Math.round(wx * 10) / 10, 0.2, 21); p.py = clamp(Math.round(wy * 10) / 10, -9.5, 9.5); return 'live'; }
      if (id === 'screen') p.L = clamp(Math.round(wx * 10) / 10, 5, 17);
      if (id === 'slit') {
        if (two) p.d = clamp(Math.round(2 * wy * 20) / 20, Math.max(0.6, p.a + 0.1), 8);
        else p.a = clamp(Math.round(2 * wy * 20) / 20, 0.1, 6);
      }
    },
    mount() { stage.reset(); cache = null; scr = null; },

    draw(P, s, p, ui) {
      const S = stage.begin(P, ui), M = S.M, cam = P.cam, ctx = P.ctx, t = s.t, f = V / p.lam, w = TWO_PI * f;
      const cPos = M.vec.vel, cNeg = M.vec.friction, cI = M.vec.acc, cA = M.vec.normal, cTh = M.vec.applied;

      // Campo: celle colorate (blu le creste, arancio le valli), come in «Due sorgenti».
      const CELL = Math.max(3, Math.ceil(Math.sqrt(cam.w * cam.h / CELLS)));
      const W = Math.ceil(cam.w / CELL), Hh = Math.ceil(cam.h / CELL);
      if (!buf || buf.width !== W || buf.height !== Hh) { buf = document.createElement('canvas'); buf.width = W; buf.height = Hh; }
      const F = fieldCache(p, cam, CELL, W, Hh);
      const bctx = buf.getContext('2d'), img = bctx.createImageData(W, Hh), d = img.data;
      const rgb = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
      const [pr, pg, pb] = rgb(cPos), [nr, ng, nb] = rgb(cNeg);
      const T = t - T_ARR, sw = Math.sin(w * T), cw = Math.cos(w * T);
      // Guadagno: dietro la parete l'onda è più debole; la si rinforza un po' perché resti leggibile lontano.
      const gain = gainOf(p, n);
      for (let j = 0; j < Hh; j++) {
        for (let i = 0; i < W; i++) {
          const x = F.ax + i * F.sx, k = j * W + i;
          let z;
          if (x < 0) { const tau = t - (x - XL) / V; z = tau < 0 ? 0 : Math.min(1, tau * f * 2) * Math.sin(w * tau); }
          else {
            const ta = T - F.R[k] / V;
            z = ta < 0 ? 0 : gain * Math.min(1, ta * f * 0.7) * (F.Cs[k] * sw - F.Ss[k] * cw);
          }
          const a = Math.min(1, Math.abs(z)), q = k * 4;
          if (z >= 0) { d[q] = pr; d[q + 1] = pg; d[q + 2] = pb; } else { d[q] = nr; d[q + 1] = ng; d[q + 2] = nb; }
          d[q + 3] = Math.round(255 * 0.55 * Math.pow(a, 1.15));
        }
      }
      bctx.putImageData(img, 0, 0);
      ctx.save();
      ctx.globalAlpha = S.grow('field', 0.8);
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(buf, 0, 0, W * CELL, Hh * CELL);
      ctx.restore();

      // Parete con le aperture.
      const gW = S.grow('wall', 0.7), cen = slitCenters(p, n), gaps = cen.map(c => [c - p.a / 2, c + p.a / 2]);
      const segs = [];
      let y0 = VIEW.ymin - 5;
      for (const [g0, g1] of gaps) { segs.push([y0, g0]); y0 = g1; }
      segs.push([y0, VIEW.ymax + 5]);
      ctx.save();
      ctx.globalAlpha = gW; ctx.fillStyle = M.text;
      const wpx = 7;
      for (const [u0, u1] of segs) {
        if (u1 <= u0) continue;
        const [xa, ya] = P.S(0, u1), [, yb] = P.S(0, u0);
        ctx.fillRect(xa - wpx / 2, ya, wpx, yb - ya);
      }
      ctx.restore();

      const g = S.grow('annot', 0.9);
      // Graffe: a (verde) sull'apertura, d tra i centri nella doppia fenditura.
      if (!two) brace(P, [0, -p.a / 2], [0, p.a / 2], symVal(P, 'a', uq('m', p.a)), { color: cA, grow: g, gap: 10 });
      else {
        brace(P, [0, -p.d / 2], [0, p.d / 2], symVal(P, 'd', uq('m', p.d)), { color: cA, grow: g, gap: 10 });
        if (p.a * cam.scale > 26) brace(P, [0, p.d / 2 - p.a / 2], [0, p.d / 2 + p.a / 2], 'a', { side: -1, color: cA, grow: g, gap: 8, size: 15 });
      }

      // Schermo con le frange e la curva dell'intensità.
      if (p.showScreen) {
        const sc = screenI(p), gs = S.grow('screen', 0.9);
        const [xs] = P.S(p.L, 0), sPx = 10;
        ctx.save();
        ctx.globalAlpha = 0.55 * gs; ctx.fillStyle = M.muted;
        const [, yt] = P.S(0, VIEW.ymax), [, yb] = P.S(0, VIEW.ymin);
        ctx.fillRect(xs - sPx / 2, yt, sPx, yb - yt);
        ctx.restore();
        // Le frange si accendono quando l'onda arriva: ritardo ≈ distanza dal centro delle aperture.
        const lit = y => clamp((T - Math.hypot(p.L, y) / V) * f * 0.35, 0, 1);
        ctx.save();
        ctx.fillStyle = cI;
        for (let i = 0; i < sc.ys.length - 1; i++) {
          const I = sc.I[i] * lit(sc.ys[i]);
          if (I < 0.004) continue;
          const [, ya] = P.S(0, sc.ys[i + 1]), [, yb2] = P.S(0, sc.ys[i]);
          ctx.globalAlpha = gs * Math.min(1, Math.pow(I, 0.6));
          ctx.fillRect(xs - sPx / 2, ya, sPx, yb2 - ya + 0.6);
        }
        ctx.restore();
        const amp = 4.2, pts = sc.ys.map((y, i) => [p.L + 0.35 + amp * sc.I[i] * lit(y) * gs, y]);
        P.line([[p.L + 0.35, VIEW.ymin], [p.L + 0.35, VIEW.ymax]], { color: 'muted', width: 1, alpha: 0.5 * gs });
        P.line(pts, { color: cI, width: 2.4, alpha: gs });
        const [la, lb] = P.S(p.L + 0.35 + amp * 0.5, VIEW.ymax - 0.7);
        tex(P, la, Math.max(lb, freeStrip(P.cam, ui.snapshot).clear + 14), 'I(y)', { size: 16, color: cI, halo: M.bg, alpha: gs });
        // Distanza L in basso.
        brace(P, [0, VIEW.ymin + 0.4], [p.L, VIEW.ymin + 0.4], symVal(P, 'L', uq('m', p.L)), { side: 1, color: M.text, grow: gs, gap: 4, size: 15 });
      }

      // Direzioni teoriche: minimi a sin θ = mλ/a (singola) o massimi a sin θ = mλ/d (doppia).
      if (p.showRays) {
        const gr = S.grow('rays', 1), s0 = two ? p.d : p.a, list = [];
        for (let m = 1; m <= 8; m++) { const y = yOn(p, m * p.lam / s0); if (y == null || Math.abs(y) > VIEW.ymax) break; list.push([m, y]); }
        const rays = two ? [[0, 0], ...list, ...list.map(([m, y]) => [-m, -y])] : [...list, ...list.map(([m, y]) => [-m, -y])];
        for (const [m, y] of rays) {
          P.line([[0, 0], [p.L * gr, y * gr]], { color: cTh, width: 1.3, dash: [6, 6], alpha: 0.75 });
          if (gr > 0.95 && Math.abs(m) <= 3) {
            const [a, b] = P.S(p.L, y);
            tex(P, a - 18, b, `${m}`, { size: 14, color: cTh, halo: M.bg, align: 'right', alpha: 0.9 });
          }
        }
        if (list.length) {
          const th = Math.atan2(list[0][1], p.L);
          angleMark(P, 0, 0, 62, 0, th, '\\theta_1', { color: cTh, grow: gr, size: 16 });
        }
      }

      // Sonda.
      const clean = typeof document !== 'undefined' && document.body.classList.contains('clean-capture');
      if (!clean || p.showTrace) {
        const [qa, qb] = P.S(p.px, p.py);
        if (p.showTrace) {
          const H = probeH(p);
          scopeTrace(P, qa, qb, tt => valueAt(H, p, p.px, p.py, tt) * gain, t, { win: 3 / f, valPx: z => z * 34, color: M.vec.weight, grow: S.grow('scope', 0.8) });
        }
        P.circle(p.px, p.py, 5, { fill: 'weight' });
      }
      P.handle(p.px, p.py, ui.active === 'probe');
      if (p.showScreen) P.handle(p.L, VIEW.ymin + 0.9, ui.active === 'screen');
      P.handle(0, two ? p.d / 2 : p.a / 2, ui.active === 'slit');
    },

    // Condizione mostrata sulla scena: larghezza della fenditura contro lunghezza d'onda, ordini spenti.
    regime(s, p) {
      const a = `a=${uq('m', p.a)}`, l = `\\lambda=${uq('m', p.lam)}`, k = p.d / p.a;
      if (two && p.d < p.lam) return { key: 'one', color: 'weight', title: '\\text{Solo il massimo centrale}', why: `d=${uq('m', p.d)}<${l}` };
      if (two && Math.abs(k - Math.round(k)) < 0.02) return { key: 'miss' + Math.round(k), color: 'applied', title: `\\text{Manca l’ordine }m=\\pm${Math.round(k)}`, why: `d=${Math.round(k)}\\,a` };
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
          Math.abs(ratio - Math.round(ratio)) < 0.02 && { tex: `${A('d')}=${Math.round(ratio)}\\,${A('a')}:\\ \\text{manca l'ordine } m=\\pm${Math.round(ratio)}`, cls: 'warn' });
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
