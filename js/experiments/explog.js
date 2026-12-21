// Modulo «Esponenziali, logaritmi e goniometria» (Matematica, terza tappa del percorso): un'unica lezione guidata (autoLesson).
// Filo: una funzione la cui pendenza è uguale all'altezza (eˣ), la sua inversa (ln), e il moto sul cerchio (sin, cos).
// Scene usate dai passi, nell'ordine:
//   grow   — y = aˣ: moltiplicare a ogni passo (show 'mult'), poi pendenza e altezza a confronto (show 'tan')
//   inv    — eˣ e ln x simmetriche rispetto a y = x
//   prod   — sulla curva ln il prodotto diventa somma di altezze
//   circle — la retta avvolta sul cerchio di raggio 1, seno e coseno, velocità e accelerazione
//   sq     — sin t < t < tan t: il limite di sin t / t

import { clamp, tn } from '../core/math.js';
import { palette, drawPlaneGrid, tex } from '../core/manim.js';
import { Stage, C, CT, brace, angleMark } from '../core/annot.js';

const stage = new Stage();
const T = s => `\\text{${s}}`;
const E = Math.E, PI = Math.PI;
const K = { y: 'vel', m: 'acc', cos: 'vel', sin: 'normal', t: 'acc', u: 'normal', v: 'applied', tan: 'applied', f2: 'weight' };
const guided = () => document.body.classList.contains('guided');
const base = p => (Math.abs(p.a - E) < 0.005 ? E : p.a);          // 2,72 sul cursore vale e
const isE = p => base(p) === E;
const aT = p => (isE(p) ? 'e' : Number.isInteger(p.a) ? String(p.a) : tn(p.a, 2));
const TOP = 4.9;                                                  // quota a cui si tagliano le curve

/* ---------------- Pezzi di scena ---------------- */

const lab = (P, x, y, s, color, dx = 0, dy = 0, o = {}) => { const [a, b] = P.S(x, y); tex(P, a + dx, b + dy, s, { size: 16, color, halo: P.M.bg, ...o }); };

function axes(P, x0, x1, y0, y1, { xn = true, yn = true, xl = 'x', yl = 'y' } = {}) {
  const M = P.M, o = { color: M.text, width: 1.3, alpha: 0.65 }, k = 5 / P.cam.scale;
  P.line([[x0, 0], [x1, 0]], o); P.line([[0, y0], [0, y1]], o);
  for (let x = Math.ceil(x0); x < x1 - 0.2; x++) if (x) { P.line([[x, -k], [x, k]], o); if (xn) lab(P, x, 0, String(x), M.muted, 0, 17, { size: 12 }); }
  for (let y = Math.ceil(y0); y < y1 - 0.2; y++) if (y) { P.line([[-k, y], [k, y]], o); if (yn) lab(P, 0, y, String(y), M.muted, -11, 0, { size: 12, align: 'right' }); }
  lab(P, x1, 0, xl, M.text, 10, 0, { size: 15, align: 'left' }); lab(P, 0, y1, yl, M.text, 0, -13, { size: 15 });
}
// Grafico di f tra x0 e x1, tagliato dove esce da [lo, hi]; g lo traccia da sinistra.
function curve(P, f, x0, x1, color, { g = 1, lo = -9, hi = TOP, width = 3, alpha = 1, map = (x, y) => [x, y] } = {}) {
  const pts = [], n = 220, end = x0 + (x1 - x0) * g;
  for (let i = 0; i <= n; i++) { const x = x0 + (end - x0) * i / n, y = f(x); if (y >= lo && y <= hi) pts.push(map(x, y)); }
  if (pts.length > 1) P.line(pts, { color, width, alpha });
}
const arrow = (P, x, y, dx, dy, color, label, key) => P.arrow(x, y, x + dx, y + dy, { color, width: 3.4, label, key });

/* ---------------- Scene ---------------- */

function drawGrow(P, S, p, ui) {
  const M = P.M, [a, x] = S.smooth('grow', [base(p), p.x0], 0.09, !!ui.active), f = t => a ** t, g = S.grow('curve', 1), cy = M.vec[K.y], cm = M.vec[K.m];
  axes(P, -4.4, 5, 0, 5.2);
  curve(P, f, -4.4, 5, cy, { g });
  if (p.show === 'mult') {
    // Colonne a distanza costante: da una alla successiva l'altezza si moltiplica sempre per lo stesso numero.
    const d = Math.round(p.div), k = d === 1 ? 'a' : '\\sqrt{a}';
    for (let i = -4 * d; i <= 4 * d; i++) {
      const u = i / d, h = f(u);
      if (h > TOP) continue;
      const al = S.grow(`bar${d}:${i}`, 0.5, 0.5 + 0.06 * (i + 4 * d) / d), whole = i % d === 0;
      P.line([[u, 0], [u, h * al]], { color: whole ? cy : cm, width: 4, alpha: 0.85 });
      P.circle(u, h * al, 4.5, { fill: whole ? cy : cm, alpha: al });
      const h2 = f((i + 1) / d);
      if (h2 > TOP || Math.abs(h2 - h) < 0.34) continue;
      P.line([[u, h], [u + 1 / d, h], [u + 1 / d, h2]], { color: M.text, width: 1.2, dash: [4, 4], alpha: 0.55 * al });
      lab(P, u + 0.5 / d, Math.max(h, h2), `\\times ${k}`, M.text, a > 1 ? -20 : 24, -8, { size: 14, alpha: al });
    }
    return;
  }
  // Altezza e pendenza messe a confronto: la pendenza è quanto sale la tangente spostandosi di 1.
  const y = f(x), m = y * Math.log(a), t = S.grow('tan', 0.8, 0.4), yt = s => y + m * (s - x);
  const s0 = Math.abs(m) > 1e-3 ? (m > 0 ? Math.max(-4.4, x - y / m) : -4.4) : -4.4, s1 = Math.abs(m) > 1e-3 ? (m > 0 ? Math.min(5, x + (5.2 - y) / m) : Math.min(5, x - y / m)) : 5;
  P.line([[s0, yt(s0)], [s0 + (s1 - s0) * t, yt(s0 + (s1 - s0) * t)]], { color: M.text, width: 1.8, alpha: 0.75 });
  P.line([[x, 0], [x, y]], { color: cy, width: 5 });
  lab(P, x, y / 2, T('altezza'), cy, 9, 0, { size: 14, align: 'left' });
  P.line([[x, y], [x + 1, y]], { color: M.text, width: 1.4, dash: [4, 4], alpha: 0.7 });
  lab(P, x + 0.5, y, '1', M.text, 0, m >= 0 ? 14 : -14, { size: 13 });
  if (Math.abs(m) > 0.01) {
    P.line([[x + 1, y], [x + 1, y + m * t]], { color: cm, width: 5 });
    lab(P, x + 1, y + m / 2, T('pendenza'), cm, 10, 0, { size: 14, align: 'left' });
  }
  if (isE(p) && x - 1 > -4.4) brace(P, [x - 1, 0], [x, 0], '1', { side: -1, gap: 28, color: M.text, grow: t, size: 14 });
  P.handle(x, y, ui.active === 'x0');
}

function drawInv(P, S, p, ui) {
  const M = P.M, [x] = S.smooth('inv', [p.x0], 0.09, !!ui.active), y = Math.exp(x), ce = M.vec[K.y], cl = M.vec[K.m], g = S.grow('e', 1), h = S.grow('ln', 1, 0.6);
  axes(P, -3, 6, -2, 5.4);
  P.line([[-2, -2], [5.2, 5.2]], { color: M.text, width: 1.3, dash: [6, 6], alpha: 0.5 });
  curve(P, Math.exp, -3, 1.65, ce, { g, hi: 5.2 });
  curve(P, Math.exp, -2, 1.65, cl, { g: h, hi: 5.6, map: (a, b) => [b, a] });
  lab(P, -2.2, Math.exp(-2.2), 'e^x', ce, 0, -18, { alpha: g }); lab(P, 5.4, Math.log(5.4), '\\ln x', cl, 0, -18, { alpha: h });
  P.line([[x, 0], [x, y], [0, y]], { color: ce, width: 1.6, dash: [4, 5] });
  P.line([[y, 0], [y, x], [0, x]], { color: cl, width: 1.6, dash: [4, 5], alpha: h });
  P.line([[x, y], [y, x]], { color: M.text, width: 1.2, dash: [2, 5], alpha: 0.6 * h });
  P.circle(y, x, 5.5, { fill: cl, alpha: h });
  P.handle(x, y, ui.active === 'x0');
}

function drawProd(P, S, p, ui) {
  const M = P.M, [u, v] = S.smooth('uv', [p.u, p.v], 0.09, !!ui.active), w = u * v, cu = M.vec[K.u], cv = M.vec[K.v], g = S.grow('ln', 1), t = S.grow('sum', 0.8, 0.7);
  axes(P, 0, 9.6, -0.9, 2.7, { yl: '' });
  curve(P, Math.log, 0.41, 9.4, M.vec[K.y], { g });
  lab(P, 9.2, Math.log(9.2), '\\ln x', M.vec[K.y], 0, -18, { alpha: g });
  P.line([[u, 0], [u, Math.log(u)]], { color: cu, width: 5 });
  P.line([[v, 0], [v, Math.log(v)]], { color: cv, width: 5 });
  // Sul prodotto le due altezze si impilano, e arrivano esattamente alla curva.
  P.line([[w, 0], [w, Math.log(u) * t]], { color: cu, width: 5 });
  P.line([[w, Math.log(u)], [w, Math.log(u) + Math.log(v) * t]], { color: cv, width: 5 });
  P.circle(w, Math.log(w), 5, { fill: M.text, alpha: t });
  lab(P, u, 0, 'u', cu, Math.abs(u - v) < 0.2 ? -9 : 0, 38, { size: 17 }); lab(P, v, 0, 'v', cv, Math.abs(u - v) < 0.2 ? 9 : 0, 38, { size: 17 });
  if (w - Math.max(u, v) > 0.25) lab(P, w, 0, 'uv', M.text, 0, 38, { size: 17 });
  P.handle(u, 0, ui.active === 'u'); P.handle(v, 0, ui.active === 'v');
}

const GX = 1.75, GK = 0.32;   // inizio e scala dell'asse t accanto al cerchio
function drawCircle(P, S, p, ui) {
  const M = P.M, [t] = S.smooth('t', [p.t], 0.08, !!ui.active), c = Math.cos(t), s = Math.sin(t), ct = M.vec[K.t], cc = M.vec[K.cos], cs = M.vec[K.sin];
  const o = { color: M.text, width: 1.2, alpha: 0.5 }, g = S.grow('circle', 1);
  P.line([[-1.25, 0], [1.25, 0]], o); P.line([[0, -1.25], [0, 1.25]], o);
  const ring = (a, b, r = 1) => Array.from({ length: 121 }, (_, i) => { const q = a + (b - a) * i / 120; return [r * Math.cos(q), r * Math.sin(q)]; });
  P.line(ring(0, 2 * PI * g), { color: M.text, width: 2, alpha: 0.7 });
  // L'arco percorso è lungo t: dopo un giro si allarga appena, così si vede che ricomincia.
  for (let k = 0; k * 2 * PI < t; k++) P.line(ring(0, Math.min(2 * PI, t - k * 2 * PI), 1 + 0.045 * k), { color: ct, width: 4.5 });
  P.line([[0, 0], [c, s]], { color: M.text, width: 1.8 });
  if (p.coord) {
    P.line([[0, 0], [c, 0]], { color: cc, width: 5 }); P.line([[c, 0], [c, s]], { color: cs, width: 5 });
    if (Math.abs(c) > 0.2) lab(P, c / 2, 0, '\\cos t', cc, 0, s >= 0 ? 17 : -17, { size: 14 });
    if (Math.abs(s) > 0.2) lab(P, c, s / 2, '\\sin t', cs, c >= 0 ? -8 : 8, 0, { size: 14, align: c >= 0 ? 'right' : 'left' });
  }
  if (!p.vel && t % (2 * PI) > 0.35) { const q = Math.min(t, 2 * PI) / 2; lab(P, 1.16 * Math.cos(q), 1.16 * Math.sin(q), 't', ct, 0, 0, { size: 18 }); }
  if (p.vel) arrow(P, c, s, -s, c, M.vec.acc, null, 'v');
  if (p.acc) arrow(P, c, s, -c, -s, M.vec[K.f2], null, 'a');
  if (p.vel) lab(P, c - s, s + c, "P'", M.vec.acc, -s * 16, -c * 16);
  if (p.acc) lab(P, c * 0.35, s * 0.35, "P''", M.vec[K.f2], -s * 18, -c * 18);
  // Accanto, le due coordinate srotolate lungo l'asse t.
  const X = q => GX + q * GK, L = 4 * PI, a = S.grow('graph', 0.9, 0.5);
  P.line([[GX, 0], [X(L * a) + 0.12, 0]], o); P.line([[GX, -1.2], [GX, 1.2]], o);
  ['\\pi', '2\\pi', '3\\pi', '4\\pi'].forEach((q, i) => { const x = X((i + 1) * PI); P.line([[x, -0.04], [x, 0.04]], o); lab(P, x, 0, q, M.muted, 0, 17, { size: 12, alpha: a }); });
  lab(P, X(L) + 0.12, 0, 't', ct, 12, 0, { alpha: a });
  for (const v of [1, -1]) lab(P, GX, v, String(v), M.muted, -9, 0, { size: 12, align: 'right', alpha: a });
  if (p.coord) for (const [fn, col] of [[Math.cos, cc], [Math.sin, cs]]) {
    curve(P, fn, 0, L, col, { width: 1.6, alpha: 0.3 * a, map: (q, y) => [X(q), y] });
    if (t > 0.01) curve(P, fn, 0, t, col, { map: (q, y) => [X(q), y] });
    P.circle(X(t), fn(t), 5, { fill: col });
  } else P.line([[GX, 0], [X(t), 0]], { color: ct, width: 4.5 });
  if (p.coord) P.line([[c, s], [X(t), s]], { color: cs, width: 1.1, dash: [3, 5], alpha: 0.6 });
  P.handle(c, s, ui.active === 't');
}

function drawSq(P, S, p, ui) {
  const M = P.M, [t] = S.smooth('sq', [p.tau], 0.08, !!ui.active), c = Math.cos(t), s = Math.sin(t), h = Math.tan(t), g = S.grow('sq', 0.9);
  const cs = M.vec[K.sin], ct = M.vec[K.t], ch = M.vec[K.tan], arc = (a, b) => Array.from({ length: 61 }, (_, i) => [Math.cos(a + (b - a) * i / 60), Math.sin(a + (b - a) * i / 60)]);
  P.poly([[0, 0], ...arc(0, t)], { fill: ct, alpha: 0.16 * g });
  P.line([[-0.15, 0], [1.3, 0]], { color: M.text, width: 1.3, alpha: 0.6 });
  P.line(arc(-0.2, 1.35), { color: M.text, width: 1.4, alpha: 0.4 });
  P.line([[0, 0], [1, h]], { color: M.text, width: 1.6, alpha: 0.8 });
  P.line([[1, 0], [1, h * g]], { color: ch, width: 5 });
  P.line(arc(0, t * g), { color: ct, width: 5 });
  P.line([[c, 0], [c, s * g]], { color: cs, width: 5 });
  if (t > 0.13) {
    lab(P, c, s / 2, '\\sin t', cs, -9, 0, { align: 'right' });
    lab(P, 1, h / 2, '\\tan t', ch, 11, 0, { align: 'left' });
  }
  if (t > 0.3) { const [cx, cy] = [Math.cos(t * 0.8), Math.sin(t * 0.8)]; lab(P, cx, cy, 't', ct, -15, -4, { size: 18 }); }
  lab(P, 0.5, 0, '1', M.text, 0, 17, { size: 14 });
  if (t > 0.2) angleMark(P, 0, 0, 40, 0, t, 't', { color: ct, size: 15 });
  P.handle(c, s, ui.active === 'tau');
}

const DRAW = { grow: drawGrow, inv: drawInv, prod: drawProd, circle: drawCircle, sq: drawSq };

/* ---------------- Condizione sulla scena ---------------- */

const NOTE = {
  grow(p) {
    const a = base(p), A = aT(p);
    if (Math.abs(a - 1) < 1e-6) return { key: 'one', title: T('Costante'), why: '1^x=1' };
    if (p.show === 'mult') return a > 1 ? { key: 'up', color: 'normal', title: T('Cresce'), why: `a=${A}>1` } : { key: 'down', color: 'weight', title: T('Decresce, senza toccare lo zero'), why: `0<a=${A}<1` };
    if (a < 1) return { key: 'neg', color: 'weight', title: T('La pendenza è negativa'), why: `a=${A}<1` };
    if (a === E) return { key: 'e', color: 'normal', title: T('Pendenza e altezza sono uguali'), why: 'a=e\\approx2{,}718' };
    return a < E ? { key: 'lt', color: 'acc', title: T('La pendenza è minore dell’altezza'), why: `a=${A}` } : { key: 'gt', color: 'applied', title: T('La pendenza è maggiore dell’altezza'), why: `a=${A}` };
  },
  inv(p) {
    if (Math.abs(p.x0) < 1e-6) return { key: 'zero', title: `\\ln 1=0`, why: 'e^0=1' };
    return p.x0 > 0 ? { key: 'pos', color: 'normal', title: T('Logaritmo positivo'), why: `y=${tn(Math.exp(p.x0), 2)}>1` } : { key: 'neg', color: 'weight', title: T('Logaritmo negativo'), why: `0<y=${tn(Math.exp(p.x0), 2)}<1` };
  },
  prod: () => null,
  circle(p) {
    if (!p.coord || p.vel) return null;
    const n = Math.floor(p.t / (2 * PI) + 1e-9), q = Math.floor((p.t % (2 * PI)) / (PI / 2)) % 4;
    if (n >= 1) return { key: 'turn', color: 'acc', title: T('Si ripete tutto da capo'), why: `t=${tn(p.t, 2)}>2\\pi` };
    return { key: 'q' + q, color: ['normal', 'acc', 'weight', 'applied'][q], title: T(['Primo', 'Secondo', 'Terzo', 'Quarto'][q] + ' quadrante'), why: `\\cos t${'><<>'[q]}0,\\ \\ \\sin t${'>><<'[q]}0` };
  },
  sq: p => (p.tau <= 0.2 + 1e-9 ? { key: 'near', color: 'normal', title: T('Seno, arco e tangente quasi coincidono'), why: `t=${tn(p.tau, 2)}` }
    : { key: 'far', color: 'acc', title: '\\sin t<t<\\tan t', why: `${tn(Math.sin(p.tau), 3)}<${tn(p.tau, 2)}<${tn(Math.tan(p.tau), 3)}` }),
};

/* ---------------- Dimostrazioni ---------------- */

function derivations() {
  const h = CT('acc', 'h'), t = CT(K.t, 't'), s = CT(K.sin, '\\sin t');
  return [
    { id: 'exp', on: 'grow', title: 'La derivata di eˣ', result: "(e^x)'=e^x", steps: [
      { tex: `\\frac{a^{x+${h}}-a^x}{${h}}`, note: 'Pendenza della corda tra x e x + h' },
      { tex: `a^x\\cdot\\frac{a^{${h}}-1}{${h}}`, note: 'a^(x+h) è a^x per a^h: raccogliamo a^x, cioè l’altezza' },
      { tex: "(a^x)'=a^x\\cdot k", note: 'Per h → 0 il secondo fattore tende a un numero k che non dipende da x: è la pendenza in x = 0' },
      { tex: 'k=1\\ \\Leftrightarrow\\ a=e', note: 'Chiamiamo e la base per cui k vale 1. Per le altre basi k = ln a' },
      { tex: "(e^x)'=e^x", note: 'Con quella base la pendenza è uguale all’altezza' },
      { box: "(e^x)'=e^x", note: 'È la proprietà che rende speciale il numero e' },
    ] },
    { id: 'logprod', on: 'prod', title: 'Logaritmo di un prodotto', result: '\\ln(uv)=\\ln u+\\ln v', steps: [
      { tex: 'u=e^p\\qquad v=e^q', note: 'Poniamo p = ln u e q = ln v' },
      { tex: 'uv=e^p\\,e^q=e^{p+q}', note: 'Moltiplicando le potenze si sommano gli esponenti' },
      { tex: '\\ln(uv)=p+q', note: 'Il logaritmo restituisce l’esponente' },
      { tex: '\\ln(uv)=\\ln u+\\ln v', note: 'Rimettiamo ln u e ln v' },
      { box: '\\ln(uv)=\\ln u+\\ln v', note: 'I prodotti diventano somme' },
    ] },
    { id: 'sinx', on: 'sq', title: 'Il limite di sin t / t', result: '\\lim_{t\\to0}\\dfrac{\\sin t}{t}=1', steps: [
      { tex: `\\frac{1}{2}${s}<\\frac{1}{2}${t}<\\frac{1}{2}\\tan t`, note: 'Tre aree una dentro l’altra: triangolo, settore, triangolo grande (0 < t < π/2)' },
      { tex: `1<\\frac{${t}}{${s}}<\\frac{1}{\\cos t}`, note: 'Dividiamo per ½ sin t, che è positivo' },
      { tex: `\\cos t<\\frac{${s}}{${t}}<1`, note: 'Passando ai reciproci il verso si inverte' },
      { tex: `\\lim_{t\\to0}\\frac{${s}}{${t}}=1`, note: 'Per t → 0 anche cos t tende a 1: il rapporto resta schiacciato' },
      { box: '\\lim_{t\\to0}\\frac{\\sin t}{t}=1', note: 'Vale solo con gli angoli in radianti' },
    ] },
    { id: 'dsin', on: 'circle', title: 'La derivata del seno', result: "(\\sin t)'=\\cos t", steps: [
      { tex: `\\frac{\\sin(t+${h})-\\sin t}{${h}}`, note: 'Rapporto incrementale' },
      { tex: `\\sin t\\,\\frac{\\cos ${h}-1}{${h}}+\\cos t\\,\\frac{\\sin ${h}}{${h}}`, note: 'Formula di addizione, raccogliendo sin t e cos t' },
      { tex: `\\frac{\\cos ${h}-1}{${h}}\\to0\\qquad\\frac{\\sin ${h}}{${h}}\\to1`, note: 'I due limiti per h → 0' },
      { tex: "(\\sin t)'=\\cos t", note: 'Resta solo il secondo termine' },
      { box: "(\\sin t)'=\\cos t", note: 'Allo stesso modo la derivata di cos t è −sin t' },
    ] },
  ];
}

/* ---------------- Esperimento ---------------- */

const on = (sc, more = () => true) => p => p.scene === sc && more(p);
const V = {
  grow: { xmin: -4.7, xmax: 6.7, ymin: -1.7, ymax: 5.6 },
  inv: { xmin: -4.5, xmax: 6.8, ymin: -3.1, ymax: 5.7 },
  prod: { xmin: -0.7, xmax: 10.2, ymin: -1.9, ymax: 3.6 },
  circle: { xmin: -1.55, xmax: 6.15, ymin: -1.95, ymax: 1.95 },
  sq: { xmin: -1.1, xmax: 2.3, ymin: -0.6, ymax: 1.65 },
};

export default {
  id: 'explog',
  title: 'Esponenziali, logaritmi e goniometria',
  subtitle: 'Una lezione: la funzione uguale alla propria pendenza, la sua inversa e il moto sul cerchio',
  noSim: true,
  keepPanels: ['formulas'],

  // La scena la sceglie il passo della lezione: niente situazioni sparse nei menu.
  params: [
    { key: 'scene', hidden: true, value: 'grow' },
    { key: 'show', hidden: true, value: 'tan' },
    { key: 'div', hidden: true, value: 1 },
    { key: 'coord', hidden: true, value: true },
    { key: 'vel', hidden: true, value: false },
    { key: 'acc', hidden: true, value: false },
    { key: 'a', showIf: on('grow'), label: 'Base a', short: 'a', unit: '', min: 0.3, max: 4, step: 0.01, value: 2, quick: true },
    { key: 'x0', showIf: p => p.scene === 'inv' || on('grow', q => q.show === 'tan')(p), label: 'Punto x₀', short: 'x₀', unit: '', min: -3, max: 1.65, step: 0.05, value: 0.5, quick: true },
    { key: 'u', showIf: on('prod'), label: 'Primo fattore u', short: 'u', unit: '', min: 1, max: 3, step: 0.05, value: 2, quick: true },
    { key: 'v', showIf: on('prod'), label: 'Secondo fattore v', short: 'v', unit: '', min: 1, max: 3, step: 0.05, value: 1.5, quick: true },
    { key: 't', showIf: on('circle'), label: 'Arco t', short: 't', unit: '', min: 0, max: 12.56, step: 0.01, value: 0.9, quick: true },
    { key: 'tau', showIf: on('sq'), label: 'Arco t', short: 't', unit: '', min: 0.05, max: 0.95, step: 0.01, value: 0.9, quick: true },
  ],

  // Fuori dalla lezione in basso non c'è la didascalia: si lascia più aria sotto, per la condizione.
  view: p => { const v = V[p.scene]; return guided() ? v : { ...v, ymin: v.ymin - (v.ymax - v.ymin) * 0.12 }; },

  init: () => ({ t: 0 }),
  step() {},
  sample: () => ({ t: 0 }),
  graphs: [],

  drawBackground(ctx, cam, colors) {
    const M = palette(colors);
    ctx.fillStyle = M.bg; ctx.fillRect(0, 0, cam.w, cam.h);
    drawPlaneGrid(ctx, cam, M);
  },

  handles(s, p) {
    if (p.scene === 'grow') return p.show === 'tan' ? [{ id: 'x0', x: p.x0, y: base(p) ** p.x0, r: 30 }] : [];
    if (p.scene === 'inv') return [{ id: 'x0', x: p.x0, y: Math.exp(p.x0), r: 30 }];
    if (p.scene === 'prod') return [{ id: 'u', x: p.u, y: 0, r: 26 }, { id: 'v', x: p.v, y: 0, r: 26 }];
    if (p.scene === 'circle') return [{ id: 't', x: Math.cos(p.t), y: Math.sin(p.t), r: 34 }];
    return [{ id: 'tau', x: Math.cos(p.tau), y: Math.sin(p.tau), r: 34 }];
  },

  drag(id, wx, wy, p) {
    const r = (v, k) => Math.round(v * k) / k;
    if (id === 'x0') p.x0 = clamp(r(wx, 20), -3, 1.65);
    if (id === 'u' || id === 'v') p[id] = clamp(r(wx, 20), 1, 3);
    if (id === 'tau') p.tau = clamp(r(Math.atan2(wy, wx), 100), 0.05, 0.95);
    if (id === 't') {
      // L'angolo continua oltre il giro: si prende il valore più vicino a quello di prima.
      const q = Math.atan2(wy, wx), k = Math.round((p.t - q) / (2 * PI));
      p.t = clamp(r(q + 2 * PI * k, 100), 0, 12.56);
    }
  },

  mount() { stage.reset(); },

  draw(P, s, p, ui = {}) { (DRAW[p.scene] ?? drawGrow)(P, stage.begin(P, ui), p, ui); },

  regime(s, p) { const n = NOTE[p.scene](p); return n && { up: guided() ? 0 : 82, ...n }; },

  formulas(s, p) {
    const a = base(p), A = aT(p), y = a ** p.x0, X = tn(p.x0, 2);
    if (p.scene === 'grow' && p.show === 'mult') return [
      { h: 'Funzione esponenziale' }, { key: true, tex: `f(x)=a^x\\qquad a=${A}` },
      { h: 'A ogni passo' }, { key: true, tex: p.div > 1 ? `f(x+\\tfrac{1}{2})=\\sqrt{a}\\,f(x)` : 'f(x+1)=a\\,f(x)' },
    ];
    if (p.scene === 'grow') return [
      { h: 'Altezza' }, { key: true, tex: `${C(K.y, 'f(x_0)')}=${A}^{${X}}=${tn(y, 2)}` },
      { h: 'Pendenza' }, { key: true, tex: `${C(K.m, "f'(x_0)")}=${tn(y * Math.log(a), 2)}` },
      { h: 'Rapporto' }, { key: true, tex: `\\dfrac{${C(K.m, "f'(x_0)")}}{${C(K.y, 'f(x_0)')}}=${isE(p) ? '1' : tn(Math.log(a), 2)}` },
      { tex: `(a^x)'=a^x\\ln a` },
    ];
    if (p.scene === 'inv') return [
      { h: 'Esponenziale' }, { key: true, tex: `y=${C(K.y, `e^{${X}}`)}=${tn(Math.exp(p.x0), 2)}` },
      { h: 'Logaritmo' }, { key: true, tex: `${C(K.m, `\\ln ${tn(Math.exp(p.x0), 2)}`)}=${X}` },
      { h: 'Una disfa l’altra' }, { tex: '\\ln e^x=x\\qquad e^{\\ln x}=x\\ \\ (x>0)' },
    ];
    if (p.scene === 'prod') { const lu = C(K.u, '\\ln u'), lv = C(K.v, '\\ln v'); return [
      { h: 'Prodotto' }, { key: true, tex: `u\\,v=${tn(p.u * p.v, 2)}` },
      { h: 'Somma dei logaritmi' }, { key: true, tex: `\\ln(uv)=${lu}+${lv}` },
      { key: true, tex: `${tn(Math.log(p.u * p.v), 3)}=${tn(Math.log(p.u), 3)}+${tn(Math.log(p.v), 3)}` },
    ]; }
    if (p.scene === 'circle') { const c = C(K.cos, '\\cos t'), n = C(K.sin, '\\sin t'); return [
      { h: 'Arco percorso' }, { key: true, tex: `${C(K.t, 't')}=${tn(p.t, 2)}\\ \\mathrm{rad}` },
      p.coord && { h: 'Coordinate di P' }, p.coord && !p.vel && { key: true, tex: `${c}=${tn(Math.cos(p.t), 2)}` }, p.coord && !p.vel && { key: true, tex: `${n}=${tn(Math.sin(p.t), 2)}` },
      p.vel && !p.acc && { key: true, tex: `(${c})'=-${n}` }, p.vel && !p.acc && { key: true, tex: `(${n})'=${c}` },
      p.acc && { key: true, tex: `(${c})''=-${c}` }, p.acc && { key: true, tex: `(${n})''=-${n}` },
      p.coord && { tex: `${C(K.cos, '\\cos^2 t')}+${C(K.sin, '\\sin^2 t')}=1` },
    ].filter(Boolean); }
    return [
      { h: 'Rapporto' }, { key: true, tex: `\\dfrac{${C(K.sin, '\\sin t')}}{${C(K.t, 't')}}=${tn(Math.sin(p.tau) / p.tau, 4)}` },
    ];
  },

  derivation: p => derivations().filter(d => d.on === p.scene),

  autoLesson: true,
  lesson: {
    base: {},
    steps: [
      { title: 'Crescere moltiplicando', set: { show: 'mult', a: 2 }, sym: 'a',
        say: 'Una retta, a ogni passo, aggiunge sempre lo stesso numero. Qui invece si moltiplica: un passo a destra e l’altezza si moltiplica per $a$. È la funzione $a^x$.',
        goal: { ask: 'Prova tu: cambia $a$ finché la curva scende.', only: ['a'], test: p => p.a < 0.995,
          ok: 'Se si moltiplica per un numero minore di 1 ci si avvicina a zero, senza mai toccarlo.' } },
      { title: 'E tra un passo e l’altro?', set: { show: 'mult', a: 2, div: 2 },
        say: 'Due mezzi passi devono fare un passo intero, quindi ogni mezzo passo moltiplica per $\\sqrt{a}$. Così si definiscono gli esponenti frazionari, e la completezza di $\\mathbb{R}$ riempie i buchi: anche $2^{\\sqrt{2}}$ è un numero preciso.' },
      { title: 'Altezza e pendenza', set: { a: 2, x0: 0 },
        say: 'Più la curva è alta, più sale in fretta. Confrontiamo l’$[vel \\text{altezza}]$ con la $[acc \\text{pendenza}]$, cioè quanto sale la tangente spostandosi di 1.',
        goal: { ask: 'Prova tu: trascina il punto fino a $x_0 \\ge 1$ e guarda il rapporto.', only: ['x0'], test: p => p.x0 >= 1,
          ok: 'Cambiano tutte e due, ma il rapporto resta 0,69: la pendenza è proporzionale all’altezza.' } },
      { title: 'La base perfetta', set: { a: 2, x0: 0.5 }, sym: 'a',
        say: 'Con $a = 2$ la pendenza è un po’ più piccola dell’altezza, con $a = 4$ è più grande.',
        goal: { ask: 'Prova tu: trova la base $a$ per cui sono uguali.', only: ['a'], test: p => Math.abs(p.a - E) < 0.025,
          ok: 'È il numero $e \\approx 2{,}718$. Come $\\sqrt{2}$, è un punto della retta che nessuna frazione raggiunge.' } },
      { title: 'La funzione uguale alla propria pendenza', set: { a: 2.72, x0: 0.5 }, derive: 'exp',
        say: 'In ogni punto di $[vel e^x]$ la pendenza è uguale all’altezza. Per questo la tangente tocca l’asse sempre un passo più indietro. Trascina il punto e controlla.' },
      { title: 'Tornare indietro', set: { scene: 'inv', x0: 0.5 },
        say: 'Il logaritmo fa la domanda opposta: a quale esponente bisogna elevare $e$ per ottenere $y$? Il grafico di $[acc \\ln x]$ è quello di $[vel e^x]$ riflesso rispetto a $y = x$.',
        goal: { ask: 'Prova tu: trascina il punto fino a leggere $\\ln 5$.', only: ['x0'], test: p => Math.abs(Math.exp(p.x0) - 5) < 0.2,
          ok: '$\\ln 5 \\approx 1{,}6$. Il logaritmo esiste solo per i numeri positivi, perché $e^x$ non scende mai a zero.' } },
      { title: 'I prodotti diventano somme', set: { scene: 'prod', u: 2, v: 1.5 }, derive: 'logprod',
        say: 'Moltiplicando le potenze si sommano gli esponenti. Sul logaritmo si vede così: l’altezza in $uv$ è quella in $[normal u]$ con sopra quella in $[applied v]$.',
        goal: { ask: 'Prova tu: scegli $[normal u]$ e $[applied v]$ in modo che il prodotto sia 6.', only: ['u', 'v'], test: p => Math.abs(p.u * p.v - 6) < 0.11,
          ok: 'Le due altezze impilate arrivano sempre alla curva. Per tre secoli le moltiplicazioni difficili si sono fatte così, sommando logaritmi.' } },
      { title: 'Avvolgere la retta', set: { scene: 'circle', t: 1, coord: false },
        say: 'Cambiamo forma alla retta: arrotoliamola su un cerchio di raggio 1. Il numero $[acc t]$ è la lunghezza dell’arco percorso, ed è anche l’angolo in radianti.',
        goal: { ask: 'Prova tu: trascina il punto fino a mezzo giro.', only: ['t'], test: p => Math.abs(p.t - PI) < 0.06,
          ok: 'Mezzo giro è lungo $\\pi$. Il radiante non è una convenzione: è una lunghezza.' } },
      { title: 'Seno e coseno', set: { scene: 'circle', t: 0.6 },
        say: 'Dove si trova il punto dopo un arco $[acc t]$? La sua ascissa è $[vel \\cos t]$, la sua ordinata $[normal \\sin t]$. A destra le stesse due lunghezze, disegnate in funzione di $[acc t]$.',
        goal: { ask: 'Prova tu: porta $[normal \\sin t]$ al suo valore più grande.', only: ['t'], test: p => Math.sin(p.t) > 0.998,
          ok: 'Un quarto di giro: $\\sin \\frac{\\pi}{2} = 1$, mentre il coseno è zero. Per Pitagora $\\cos^2 t + \\sin^2 t = 1$ sempre.' } },
      { title: 'Ricominciare', set: { scene: 'circle', t: 5 },
        say: 'La retta è infinita, il cerchio no.',
        goal: { ask: 'Prova tu: supera il giro completo.', only: ['t'], test: p => p.t > 2 * PI + 0.2,
          ok: 'Dopo $2\\pi$ si ripassa dagli stessi punti: seno e coseno sono periodici. L’esponenziale non torna mai indietro, loro tornano sempre.' } },
      { title: 'Un arco piccolissimo', set: { scene: 'sq', tau: 0.9 }, derive: 'sinx',
        say: 'Per capire quanto è ripido il seno all’inizio, confrontiamo tre lunghezze: $[normal \\sin t] < [acc t] < [applied \\tan t]$.',
        goal: { ask: 'Prova tu: riduci $[acc t]$ sotto 0,2 e guarda il rapporto.', only: ['tau'], test: p => p.tau <= 0.2,
          ok: 'Il rapporto $\\frac{\\sin t}{t}$ si avvicina a 1. È un limite notevole, e funziona solo in radianti.' } },
      { title: 'La velocità sul cerchio', set: { scene: 'circle', t: 0.5, vel: true }, derive: 'dsin',
        say: 'Se il punto percorre un arco $[acc t]$ nel tempo $[acc t]$, la sua velocità $[acc P\']$ vale 1 ed è perpendicolare al raggio. Le sue componenti sono $-\\sin t$ e $\\cos t$: ecco le derivate di coseno e seno.' },
      { title: 'L’accelerazione punta al centro', set: { scene: 'circle', t: 0.5, vel: true, acc: true },
        say: 'Derivando ancora si gira di un altro quarto: $[weight P\'\']$ è il raggio cambiato di segno. Quindi la derivata seconda di $\\sin t$ è $-\\sin t$. È la legge della molla e del pendolo.' },
      { title: 'Due leggi, due famiglie', set: { a: 2.72, x0: 0.5 },
        say: 'Chi cresce in proporzione a sé stesso è un esponenziale: $y\' = y$. Chi è richiamato verso il centro oscilla: $y\'\' = -y$. Sono già due equazioni differenziali. Prossima tappa: le successioni, per rendere preciso «si avvicina».' },
    ],
  },

  theory: `
<h2>Esponenziali, logaritmi e goniometria</h2>
<p>Queste funzioni sembrano argomenti separati, ma ognuna è definita da come <b>cambia</b>: l'esponenziale cresce in proporzione a sé stesso, seno e coseno descrivono un punto che gira.</p>

<h3>Esponenziale</h3>
<p>Per $a &gt; 0$ la funzione $a^x$ trasforma le somme in prodotti: $a^{x+y} = a^x a^y$. Sugli interi è una moltiplicazione ripetuta, sulle frazioni si usano le radici, sugli irrazionali si prende l'estremo superiore: per $a &gt; 1$, $a^x = \\sup\\{a^q : q \\in \\mathbb{Q},\\ q &lt; x\\}$.</p>
$$(a^x)' = a^x \\ln a \\qquad (e^x)' = e^x$$
<p>Il numero $e \\approx 2{,}71828$ è l'unica base per cui la pendenza è uguale all'altezza. È anche il limite di $\\left(1 + \\frac{1}{n}\\right)^n$, che si incontra nelle successioni.</p>

<h3>Logaritmo</h3>
<p>$\\ln x$ è l'inversa di $e^x$ ed è definita per $x &gt; 0$.</p>
$$\\ln(uv) = \\ln u + \\ln v \\qquad \\ln \\frac{u}{v} = \\ln u - \\ln v \\qquad \\ln u^k = k \\ln u$$
<p>Ogni esponenziale si scrive in base $e$: $a^x = e^{x \\ln a}$. Il logaritmo in un'altra base è $\\log_a x = \\ln x / \\ln a$.</p>

<h3>Seno e coseno</h3>
<p>Il punto che percorre un arco lungo $t$ sul cerchio di raggio 1, partendo da $(1, 0)$ in senso antiorario, ha coordinate $(\\cos t, \\sin t)$. L'arco $t$ è l'angolo in <b>radianti</b>: un giro è $2\\pi$.</p>
$$\\cos^2 t + \\sin^2 t = 1 \\qquad \\tan t = \\frac{\\sin t}{\\cos t}$$
$$(\\sin t)' = \\cos t \\qquad (\\cos t)' = -\\sin t$$
<div class="box"><b>Attenzione:</b> le derivate e il limite di $\\sin t / t$ valgono solo in radianti. In gradi comparirebbe ovunque il fattore $\\pi/180$.</div>

<h3>Verso le equazioni differenziali</h3>
<ul>
  <li>$y' = k\\,y$ ha per soluzioni $y = C e^{kx}$: popolazioni, decadimenti, scarica del condensatore.</li>
  <li>$y'' = -\\omega^2 y$ ha per soluzioni $y = A \\cos \\omega t + B \\sin \\omega t$: molla, pendolo per piccoli angoli.</li>
</ul>

<h3>Esercizi</h3>
<details><summary>1. Risolvi $3^x = 20$.</summary><p>$x = \\ln 20 / \\ln 3 \\approx 2{,}73$.</p></details>
<details><summary>2. Una popolazione raddoppia ogni 5 ore. Quanto impiega a decuplicare?</summary><p>$2^{t/5} = 10$, quindi $t = 5 \\ln 10 / \\ln 2 \\approx 16{,}6$ ore.</p></details>
<details><summary>3. Risolvi $\\ln x + \\ln(x - 3) = \\ln 10$.</summary><p>Serve $x &gt; 3$. $x(x - 3) = 10$ dà $x = 5$ oppure $x = -2$; resta solo $x = 5$.</p></details>
<details><summary>4. Risolvi $\\sin t = 1/2$ per $0 \\le t &lt; 2\\pi$.</summary><p>$t = \\pi/6$ e $t = 5\\pi/6$: due punti del cerchio con la stessa altezza.</p></details>
<details><summary>5. Calcola $\\displaystyle\\lim_{t \\to 0} \\frac{\\sin 3t}{t}$.</summary><p>$\\frac{\\sin 3t}{t} = 3 \\cdot \\frac{\\sin 3t}{3t} \\to 3$.</p></details>
`,
};
