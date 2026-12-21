// Esponenziali, logaritmi, seno e coseno: scene condivise da due tappe del percorso di matematica, ciascuna con situazioni, casi notevoli e lezione guidata.
//   explog   (questo file, dopo Funzioni)  — aˣ, logaritmo, cerchio, seno e coseno: nessuna derivata
//   expderiv (expderiv.js, dopo Derivata)  — le derivate di eˣ, ln x, sin t e cos t
// Scene:
//   grow   — y = aˣ: moltiplicare a ogni passo (mode 'mult'), oppure pendenza e altezza a confronto (mode 'tan')
//   inv    — esponenziale e logaritmo in base lb, simmetrici rispetto a y = x (slope: con le due tangenti)
//   prod   — sulla curva del logaritmo in base 2 il prodotto diventa somma di altezze
//   circle — la retta avvolta sul cerchio di raggio 1, seno e coseno, velocità e accelerazione
//   sq     — sin t < t < tan t

import { clamp, tn } from '../core/math.js';
import { palette, drawPlaneGrid, tex } from '../core/manim.js';
import { Stage, C, CT, brace, angleMark } from '../core/annot.js';

const stage = new Stage();
const T = s => `\\text{${s}}`;
const E = Math.E, PI = Math.PI;
const K = { y: 'vel', m: 'acc', cos: 'vel', sin: 'normal', t: 'acc', u: 'normal', v: 'applied', tan: 'applied', f2: 'weight' };
export const guided = () => document.body.classList.contains('guided');
const base = p => (Math.abs(p.a - E) < 0.005 ? E : p.a);          // 2,72 sul cursore vale e
const isE = p => base(p) === E;
const aT = p => (isE(p) ? 'e' : Number.isInteger(p.a) ? String(p.a) : tn(p.a, 2));
// Archi notevoli: multipli di π/6 e π/4, a cui cursore e punto si agganciano.
const ARCS = Array.from({ length: 49 }, (_, k) => k).filter(k => k % 2 === 0 || k % 3 === 0).map(k => k * PI / 12);
// Un arco notevole si scrive con π, gli altri con due decimali.
function arcTeX(t) {
  const k = Math.round(t / (PI / 12));
  if (!k || Math.abs(t - k * PI / 12) > 1e-6) return tn(t, 2);
  let g = 12, a = k; while (a) [g, a] = [a, g % a];
  const n = k / g, d = 12 / g, top = `${n === 1 ? '' : n}\\pi`;
  return d === 1 ? top : `\\frac{${top}}{${d}}`;
}
const expT = p => (p.lb === E ? 'e^x' : '2^x'), logT = p => (p.lb === E ? '\\ln' : '\\log_2');
const TOP = 4.9;                                                  // quota a cui si tagliano le curve

/* ---------------- Pezzi di scena ---------------- */

export const lab = (P, x, y, s, color, dx = 0, dy = 0, o = {}) => { const [a, b] = P.S(x, y); tex(P, a + dx, b + dy, s, { size: 16, color, halo: P.M.bg, ...o }); };

export function axes(P, x0, x1, y0, y1, { xn = true, yn = true, xl = 'x', yl = 'y' } = {}) {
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
  if (p.mode === 'mult') {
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
  const M = P.M, b = p.lb, f = q => b ** q, [x] = S.smooth('inv', [p.x0], 0.09, !!ui.active), y = f(x), ce = M.vec[K.y], cl = M.vec[K.m], g = S.grow('e', 1), h = S.grow('ln', 1, 0.6);
  axes(P, -3, 6, -2, 5.4);
  P.line([[-2, -2], [5.2, 5.2]], { color: M.text, width: 1.3, dash: [6, 6], alpha: 0.5 });
  curve(P, f, -3, 2.6, ce, { g, hi: 5.2 });
  curve(P, f, -2, 2.6, cl, { g: h, hi: 5.6, map: (u, v) => [v, u] });
  lab(P, -2.2, f(-2.2), expT(p), ce, 0, -18, { alpha: g }); lab(P, 5.4, Math.log(5.4) / Math.log(b), `${logT(p)} x`, cl, 0, -18, { alpha: h });
  if (p.slope) {
    // Le due tangenti sono simmetriche: pendenza y in un punto, 1/y nell'altro.
    const seg = (u, v, m, col) => { const k = 1.3 / Math.hypot(1, m); P.line([[u - k, v - k * m], [u + k, v + k * m]], { color: col, width: 4, alpha: h }); };
    seg(x, y, y, ce); seg(y, x, 1 / y, cl);
  } else {
    P.line([[x, 0], [x, y], [0, y]], { color: ce, width: 1.6, dash: [4, 5] });
    P.line([[y, 0], [y, x], [0, x]], { color: cl, width: 1.6, dash: [4, 5], alpha: h });
  }
  P.line([[x, y], [y, x]], { color: M.text, width: 1.2, dash: [2, 5], alpha: 0.6 * h });
  P.circle(y, x, 5.5, { fill: cl, alpha: h });
  P.handle(x, y, ui.active === 'x0');
}

function drawProd(P, S, p, ui) {
  const M = P.M, [u, v] = S.smooth('uv', [p.u, p.v], 0.09, !!ui.active), w = u * v, cu = M.vec[K.u], cv = M.vec[K.v], g = S.grow('ln', 1), t = S.grow('sum', 0.8, 0.7);
  axes(P, 0, 9.6, -1.2, 3.6, { yl: '' });
  curve(P, Math.log2, 0.45, 9.4, M.vec[K.y], { g });
  lab(P, 9.2, Math.log2(9.2), '\\log_2 x', M.vec[K.y], 0, -18, { alpha: g });
  P.line([[u, 0], [u, Math.log2(u)]], { color: cu, width: 5 });
  P.line([[v, 0], [v, Math.log2(v)]], { color: cv, width: 5 });
  // Sul prodotto le due altezze si impilano, e arrivano esattamente alla curva.
  P.line([[w, 0], [w, Math.log2(u) * t]], { color: cu, width: 5 });
  P.line([[w, Math.log2(u)], [w, Math.log2(u) + Math.log2(v) * t]], { color: cv, width: 5 });
  P.circle(w, Math.log2(w), 5, { fill: M.text, alpha: t });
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
    if (p.mode === 'mult') return a > 1 ? { key: 'up', color: 'normal', title: T('Cresce'), why: `a=${A}>1` } : { key: 'down', color: 'weight', title: T('Decresce, senza toccare lo zero'), why: `0<a=${A}<1` };
    if (a < 1) return { key: 'neg', color: 'weight', title: T('La pendenza è negativa'), why: `a=${A}<1` };
    if (a === E) return { key: 'e', color: 'normal', title: T('Pendenza e altezza sono uguali'), why: 'a=e\\approx2{,}718' };
    return a < E ? { key: 'lt', color: 'acc', title: T('La pendenza è minore dell’altezza'), why: `a=${A}` } : { key: 'gt', color: 'applied', title: T('La pendenza è maggiore dell’altezza'), why: `a=${A}` };
  },
  inv(p) {
    const y = p.lb ** p.x0, b = p.lb === E ? 'e' : '2';
    if (p.slope) return { key: 'slope', color: 'normal', title: T('Pendenze reciproche'), why: `${tn(y, 2)}\\cdot${tn(1 / y, 2)}=1` };
    if (Math.abs(p.x0) < 1e-6) return { key: 'zero', title: `${logT(p)} 1=0`, why: `${b}^0=1` };
    return p.x0 > 0 ? { key: 'pos', color: 'normal', title: T('Logaritmo positivo'), why: `y=${tn(y, 2)}>1` } : { key: 'neg', color: 'weight', title: T('Logaritmo negativo'), why: `0<y=${tn(y, 2)}<1` };
  },
  prod: () => null,
  circle(p) {
    if (!p.coord || p.vel) return null;
    const n = Math.floor(p.t / (2 * PI) + 1e-9), q = Math.floor((p.t % (2 * PI)) / (PI / 2)) % 4;
    const ax = Math.round(p.t / (PI / 2));
    if (n < 1 && Math.abs(p.t - ax * PI / 2) < 1e-6) return { key: 'ax' + ax, title: T(['Punto di partenza', 'Un quarto di giro', 'Mezzo giro', 'Tre quarti di giro'][ax]), why: `t=${arcTeX(p.t)}` };
    if (n >= 1) return { key: 'turn', color: 'acc', title: T('Si ripete tutto da capo'), why: p.t > 2 * PI + 1e-6 ? `t=${arcTeX(p.t)}>2\\pi` : `t=2\\pi` };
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
    { id: 'logprod', on: 'prod', title: 'Logaritmo di un prodotto', result: '\\log_2(uv)=\\log_2 u+\\log_2 v', steps: [
      { tex: 'u=2^p\\qquad v=2^q', note: 'Poniamo p = log₂ u e q = log₂ v' },
      { tex: 'uv=2^p\\,2^q=2^{p+q}', note: 'Moltiplicando le potenze si sommano gli esponenti' },
      { tex: '\\log_2(uv)=p+q', note: 'Il logaritmo restituisce l’esponente' },
      { tex: '\\log_2(uv)=\\log_2 u+\\log_2 v', note: 'Rimettiamo log₂ u e log₂ v' },
      { box: '\\log_2(uv)=\\log_2 u+\\log_2 v', note: 'Vale in ogni base: i prodotti diventano somme' },
    ] },
    { id: 'dln', on: 'inv', title: 'La derivata di ln x', result: "(\\ln x)'=\\dfrac{1}{x}", steps: [
      { tex: 'e^{\\ln x}=x', note: 'Il logaritmo è l’inversa dell’esponenziale (x > 0)' },
      { tex: "e^{\\ln x}\\cdot(\\ln x)'=1", note: 'Deriviamo tutti e due i membri: a sinistra è una funzione composta' },
      { tex: "x\\cdot(\\ln x)'=1", note: 'Ma e elevato a ln x è proprio x' },
      { tex: "(\\ln x)'=\\frac{1}{x}", note: 'Dividiamo per x' },
      { box: "(\\ln x)'=\\frac{1}{x}", note: 'Le pendenze di due funzioni inverse sono una il reciproco dell’altra' },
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

const withStart = (st, list) => list.map(d => (d.key in st ? { ...d, value: st[d.key] } : d));
const on = (sc, more = () => true) => p => p.scene === sc && more(p);
const V = {
  grow: { xmin: -4.7, xmax: 6.7, ymin: -1.7, ymax: 5.6 },
  inv: { xmin: -4.5, xmax: 6.8, ymin: -3.1, ymax: 5.7 },
  prod: { xmin: -0.7, xmax: 10.2, ymin: -2.3, ymax: 4.6 },
  circle: { xmin: -1.55, xmax: 6.15, ymin: -1.95, ymax: 1.95 },
  sq: { xmin: -1.1, xmax: 2.3, ymin: -0.6, ymax: 1.65 },
};

// Un modulo su queste scene: cambiano titolo, scena di partenza (start), lezione e teoria.
export const module = ({ id, title, subtitle, start = {}, scenes, presets, xMax, lesson, theory }) => ({
  id, title, subtitle,
  noSim: true,
  keepPanels: ['formulas'],

  params: withStart(start, [
    { key: 'scene', type: 'select', label: 'Situazione', value: 'grow', refit: true, options: scenes },
    { key: 'mode', hidden: true, value: 'tan' },
    { key: 'div', hidden: true, value: 1 },
    { key: 'coord', hidden: true, value: true },
    { key: 'vel', hidden: true, value: false },
    { key: 'acc', hidden: true, value: false },
    { key: 'lb', hidden: true, value: 2 },
    { key: 'slope', hidden: true, value: false },
    { key: 'a', showIf: on('grow'), label: 'Base a', short: 'a', unit: '', min: 0.3, max: 4, step: 0.01, value: 2, quick: true, snap: [1, E], snapR: 0.05 },
    { key: 'x0', showIf: p => p.scene === 'inv' || on('grow', q => q.mode === 'tan')(p), label: 'Punto x₀', short: 'x₀', unit: '', min: -3, max: xMax, step: 0.05, value: 0.5, quick: true },
    { key: 'u', showIf: on('prod'), label: 'Primo fattore u', short: 'u', unit: '', min: 1, max: 3, step: 0.05, value: 2, quick: true },
    { key: 'v', showIf: on('prod'), label: 'Secondo fattore v', short: 'v', unit: '', min: 1, max: 3, step: 0.05, value: 1.5, quick: true },
    { key: 't', showIf: on('circle'), label: 'Arco t', short: 't', unit: '', min: 0, max: 4 * PI, step: 0.01, value: 0.9, quick: true, snap: ARCS },
    { key: 'tau', showIf: on('sq'), label: 'Arco t', short: 't', unit: '', min: 0.05, max: 0.95, step: 0.01, value: 0.9, quick: true },
  ]),

  // Fuori dalla lezione in basso non c'è la didascalia: si lascia più aria sotto, per la condizione.
  view: p => { const v = V[p.scene]; return guided() ? v : { ...v, ymin: v.ymin - (v.ymax - v.ymin) * 0.12 }; },

  // Fuori dalla lezione il tipo di vista è quello del modulo (start); div e acc li cambiano i casi notevoli.
  init(p) {
    if (!guided()) Object.assign(p, { mode: 'tan', coord: true, vel: false, lb: 2, slope: false }, start);
    return { t: 0 };
  },
  presets,
  step() {},
  sample: () => ({ t: 0 }),
  graphs: [],

  drawBackground(ctx, cam, colors) {
    const M = palette(colors);
    ctx.fillStyle = M.bg; ctx.fillRect(0, 0, cam.w, cam.h);
    drawPlaneGrid(ctx, cam, M);
  },

  handles(s, p) {
    if (p.scene === 'grow') return p.mode === 'tan' ? [{ id: 'x0', x: p.x0, y: base(p) ** p.x0, r: 30 }] : [];
    if (p.scene === 'inv') return [{ id: 'x0', x: p.x0, y: p.lb ** p.x0, r: 30 }];
    if (p.scene === 'prod') return [{ id: 'u', x: p.u, y: 0, r: 26 }, { id: 'v', x: p.v, y: 0, r: 26 }];
    if (p.scene === 'circle') return [{ id: 't', x: Math.cos(p.t), y: Math.sin(p.t), r: 34 }];
    return [{ id: 'tau', x: Math.cos(p.tau), y: Math.sin(p.tau), r: 34 }];
  },

  drag(id, wx, wy, p) {
    const r = (v, k) => Math.round(v * k) / k;
    if (id === 'x0') p.x0 = clamp(r(wx, 20), -3, p.lb === E ? 1.65 : 2.5);
    if (id === 'u' || id === 'v') p[id] = clamp(r(wx, 20), 1, 3);
    if (id === 'tau') p.tau = clamp(r(Math.atan2(wy, wx), 100), 0.05, 0.95);
    if (id === 't') {
      // L'angolo continua oltre il giro: si prende il valore più vicino a quello di prima.
      const q = Math.atan2(wy, wx), k = Math.round((p.t - q) / (2 * PI));
      p.t = clamp(r(q + 2 * PI * k, 100), 0, 4 * PI);
    }
  },

  mount() { stage.reset(); },

  draw(P, s, p, ui = {}) { (DRAW[p.scene] ?? drawGrow)(P, stage.begin(P, ui), p, ui); },

  regime(s, p) { const n = NOTE[p.scene](p); return n && { up: guided() ? 0 : 82, ...n }; },

  formulas(s, p) {
    const a = base(p), A = aT(p), y = a ** p.x0, X = tn(p.x0, 2);
    if (p.scene === 'grow' && p.mode === 'mult') return [
      { h: 'Funzione esponenziale' }, { key: true, tex: `f(x)=a^x\\qquad a=${A}` },
      { h: 'A ogni passo' }, { key: true, tex: p.div > 1 ? `f(x+\\tfrac{1}{2})=\\sqrt{a}\\,f(x)` : 'f(x+1)=a\\,f(x)' },
    ];
    if (p.scene === 'grow') return [
      { h: 'Altezza' }, { key: true, tex: `${C(K.y, 'f(x_0)')}=${A}^{${X}}=${tn(y, 2)}` },
      { h: 'Pendenza' }, { key: true, tex: `${C(K.m, "f'(x_0)")}=${tn(y * Math.log(a), 2)}` },
      { h: 'Rapporto' }, { key: true, tex: `\\dfrac{${C(K.m, "f'(x_0)")}}{${C(K.y, 'f(x_0)')}}=${isE(p) ? '1' : tn(Math.log(a), 2)}` },
      { tex: `(a^x)'=a^x\\ln a` },
    ];
    if (p.scene === 'inv') {
      const e = p.lb === E, y = tn(p.lb ** p.x0, 2), L = logT(p);
      if (p.slope) return [
        { h: 'Pendenza dell’esponenziale' }, { key: true, tex: `${C(K.y, "(e^x)'=e^x")}=${y}` },
        { h: 'Pendenza del logaritmo' }, { key: true, tex: `${C(K.m, "(\\ln x)'=\\dfrac{1}{x}")}=\\dfrac{1}{${y}}` },
      ];
      return [
        { h: 'Esponenziale' }, { key: true, tex: `y=${C(K.y, `${e ? 'e' : 2}^{${X}}`)}=${y}` },
        { h: 'Logaritmo' }, { key: true, tex: `${C(K.m, `${L}\\,${y}`)}=${X}` },
        { h: 'Una disfa l’altra' }, { tex: `${L} ${expT(p)}=x` },
      ];
    }
    if (p.scene === 'prod') { const l = Math.log2, lu = C(K.u, '\\log_2 u'), lv = C(K.v, '\\log_2 v'); return [
      { h: 'Prodotto' }, { key: true, tex: `u\\,v=${tn(p.u * p.v, 2)}` },
      { h: 'Somma dei logaritmi' }, { key: true, tex: `\\log_2(uv)=${lu}+${lv}` },
      { key: true, tex: `${tn(l(p.u * p.v), 2)}=${tn(l(p.u), 2)}+${tn(l(p.v), 2)}` },
    ]; }
    if (p.scene === 'circle') { const c = C(K.cos, '\\cos t'), n = C(K.sin, '\\sin t'); return [
      { h: 'Arco percorso' }, { key: true, tex: `${C(K.t, 't')}=${arcTeX(p.t)}\\ \\mathrm{rad}=${Math.round(p.t * 180 / PI)}°` },
      p.coord && { h: 'Coordinate di P' }, p.coord && !p.vel && { key: true, tex: `${c}=${tn(Math.cos(p.t), 2)}` }, p.coord && !p.vel && { key: true, tex: `${n}=${tn(Math.sin(p.t), 2)}` },
      p.vel && !p.acc && { key: true, tex: `(${c})'=-${n}` }, p.vel && !p.acc && { key: true, tex: `(${n})'=${c}` },
      p.acc && { key: true, tex: `(${c})''=-${c}` }, p.acc && { key: true, tex: `(${n})''=-${n}` },
      p.coord && { tex: `${C(K.cos, '\\cos^2 t')}+${C(K.sin, '\\sin^2 t')}=1` },
    ].filter(Boolean); }
    return [
      { h: 'Rapporto' }, { key: true, tex: `\\dfrac{${C(K.sin, '\\sin t')}}{${C(K.t, 't')}}=${tn(Math.sin(p.tau) / p.tau, 4)}` },
    ];
  },

  derivation: p => derivations().filter(d => d.on === p.scene && (d.id !== 'dln' || p.slope)),

  lesson, theory,
});

/* ---------------- Prima tappa: senza derivate ---------------- */

export default module({
  id: 'explog',
  title: 'Esponenziali, logaritmi e goniometria',
  subtitle: 'Una lezione: crescere moltiplicando, tornare indietro col logaritmo, avvolgere la retta sul cerchio',
  start: { mode: 'mult' },
  scenes: [
    { value: 'grow', label: 'Esponenziale aˣ' }, { value: 'inv', label: 'Logaritmo' },
    { value: 'prod', label: 'Prodotti e somme' }, { value: 'circle', label: 'Seno e coseno' },
  ],
  presets: [
    { label: 'Raddoppiare a ogni passo', values: { scene: 'grow', a: 2, div: 1 } },
    { label: 'Dimezzare a ogni passo', values: { scene: 'grow', a: 0.5, div: 1 } },
    { label: 'Mezzi passi: la radice di a', values: { scene: 'grow', a: 2, div: 2 } },
    { label: 'Logaritmo di 4', values: { scene: 'inv', x0: 2 } },
    { label: 'Logaritmo negativo: y minore di 1', values: { scene: 'inv', x0: -1 } },
    { label: 'Logaritmo di 2 · 3', values: { scene: 'prod', u: 2, v: 3 } },
    { label: 'Angolo di 30°', values: { scene: 'circle', t: PI / 6 } },
    { label: 'Angolo di 45°: seno e coseno uguali', values: { scene: 'circle', t: PI / 4 } },
    { label: 'Angolo di 90°', values: { scene: 'circle', t: PI / 2 } },
    { label: 'Angolo di 210°: seno e coseno negativi', values: { scene: 'circle', t: 7 * PI / 6 } },
    { label: 'Oltre un giro', values: { scene: 'circle', t: 2.5 * PI } },
  ],
  xMax: 2.5,

  lesson: {
    base: {},
    steps: [
      { title: 'Crescere moltiplicando', set: { a: 2 }, sym: 'a',
        say: 'Una retta, a ogni passo, aggiunge sempre lo stesso numero. Qui invece si moltiplica: un passo a destra e l’altezza si moltiplica per $a$. È la funzione $a^x$.',
        goal: { ask: 'Prova tu: cambia $a$ finché la curva scende.', only: ['a'], test: p => p.a < 0.97,
          ok: 'Se si moltiplica per un numero minore di 1 ci si avvicina a zero, senza mai toccarlo.' } },
      { title: 'E tra un passo e l’altro?', set: { a: 2, div: 2 },
        say: 'Due mezzi passi devono fare un passo intero, quindi ogni mezzo passo moltiplica per $\\sqrt{a}$. Così si definiscono gli esponenti frazionari, e la completezza di $\\mathbb{R}$ riempie i buchi: anche $2^{\\sqrt{2}}$ è un numero preciso.' },
      { title: 'Tornare indietro', set: { scene: 'inv', x0: 1 },
        say: 'Il logaritmo fa la domanda opposta: a quale esponente bisogna elevare 2 per ottenere $y$? Il grafico di $[acc \\log_2 x]$ è quello di $[vel 2^x]$ riflesso rispetto a $y = x$.',
        goal: { ask: 'Prova tu: trascina il punto finché $y$ vale circa 5.', only: ['x0'], test: p => Math.abs(2 ** p.x0 - 5) < 0.6,
          ok: '$\\log_2 5 \\approx 2{,}32$. Il logaritmo esiste solo per i numeri positivi, perché $2^x$ non scende mai a zero.' } },
      { title: 'I prodotti diventano somme', set: { scene: 'prod', u: 2, v: 1.5 }, derive: 'logprod',
        say: 'Moltiplicando le potenze si sommano gli esponenti. Sul logaritmo si vede così: l’altezza in $uv$ è quella in $[normal u]$ con sopra quella in $[applied v]$.',
        goal: { ask: 'Prova tu: scegli $[normal u]$ e $[applied v]$ in modo che il prodotto sia circa 6.', only: ['u', 'v'], test: p => Math.abs(p.u * p.v - 6) < 0.3,
          ok: 'Le due altezze impilate arrivano sempre alla curva. Per tre secoli le moltiplicazioni difficili si sono fatte così, sommando logaritmi.' } },
      { title: 'Avvolgere la retta', set: { scene: 'circle', t: 1, coord: false },
        say: 'Cambiamo forma alla retta: arrotoliamola su un cerchio di raggio 1. Il numero $[acc t]$ è la lunghezza dell’arco percorso, ed è anche l’angolo in radianti.',
        goal: { ask: 'Prova tu: porta il punto a mezzo giro.', only: ['t'], test: p => Math.abs(p.t - PI) < 0.3,
          ok: 'Mezzo giro è lungo $\\pi$. Il radiante non è una convenzione: è una lunghezza.' } },
      { title: 'Seno e coseno', set: { scene: 'circle', t: PI / 6 },
        say: 'Dove si trova il punto dopo un arco $[acc t]$? La sua ascissa è $[vel \\cos t]$, la sua ordinata $[normal \\sin t]$. A destra le stesse due lunghezze, disegnate in funzione di $[acc t]$.',
        goal: { ask: 'Prova tu: porta $[normal \\sin t]$ al suo valore più grande.', only: ['t'], test: p => Math.sin(p.t) > 0.95,
          ok: 'Un quarto di giro, 90°: $\\sin \\frac{\\pi}{2} = 1$, mentre il coseno è zero. Per Pitagora $\\cos^2 t + \\sin^2 t = 1$ sempre.' } },
      { title: 'Due punti, stessa altezza', set: { scene: 'circle', t: PI / 6 },
        say: 'Dopo un arco $\\frac{\\pi}{6}$, cioè 30°, il seno vale 0,5.',
        goal: { ask: 'Prova tu: trova l’altro punto del cerchio con lo stesso seno.', only: ['t'], test: p => Math.abs(p.t % (2 * PI) - 5 * PI / 6) < 0.3,
          ok: 'È $\\frac{5\\pi}{6}$, il simmetrico rispetto all’asse verticale. Per questo $\\sin t = 0{,}5$ ha due soluzioni a ogni giro.' } },
      { title: 'Ricominciare', set: { scene: 'circle', t: 5 },
        say: 'La retta è infinita, il cerchio no.',
        goal: { ask: 'Prova tu: supera il giro completo.', only: ['t'], test: p => p.t > 2 * PI + 0.1,
          ok: 'Dopo $2\\pi$ si ripassa dagli stessi punti: seno e coseno sono periodici.' } },
      { title: 'Due modi di andare avanti', set: { a: 2 },
        say: 'Passi uguali sulla retta: l’esponenziale li trasforma in moltiplicazioni uguali e non torna mai indietro, il cerchio in rotazioni uguali e torna sempre. Prossima tappa: le successioni, per rendere preciso «si avvicina».' },
    ],
  },

  theory: `
<h2>Esponenziali, logaritmi e goniometria</h2>
<h3>Esponenziale</h3>
<p>Per $a &gt; 0$ la funzione $a^x$ trasforma le somme in prodotti: $a^{x+y} = a^x a^y$. Sugli interi è una moltiplicazione ripetuta, sulle frazioni si usano le radici, sugli irrazionali si prende l'estremo superiore: per $a &gt; 1$, $a^x = \\sup\\{a^q : q \\in \\mathbb{Q},\\ q &lt; x\\}$.</p>
<p>Cresce se $a &gt; 1$, decresce se $0 &lt; a &lt; 1$ ed è sempre positiva.</p>

<h3>Logaritmo</h3>
<p>$\\log_a x$ è l'esponente a cui elevare $a$ per ottenere $x$: è l'inversa di $a^x$ ed è definito solo per $x &gt; 0$.</p>
$$\\log_a(uv) = \\log_a u + \\log_a v \\qquad \\log_a \\frac{u}{v} = \\log_a u - \\log_a v \\qquad \\log_a u^k = k \\log_a u$$
<p>Per cambiare base: $\\log_a x = \\dfrac{\\log_b x}{\\log_b a}$.</p>

<h3>Seno e coseno</h3>
<p>Il punto che percorre un arco lungo $t$ sul cerchio di raggio 1, partendo da $(1, 0)$ in senso antiorario, ha coordinate $(\\cos t, \\sin t)$. L'arco $t$ è l'angolo in <b>radianti</b>: un giro è $2\\pi$, cioè 360°.</p>
$$\\cos^2 t + \\sin^2 t = 1 \\qquad \\tan t = \\frac{\\sin t}{\\cos t}$$
<table>
<tr><th>$t$</th><th>gradi</th><th>$\\cos t$</th><th>$\\sin t$</th></tr>
<tr><td>$0$</td><td>0°</td><td>$1$</td><td>$0$</td></tr>
<tr><td>$\\pi/6$</td><td>30°</td><td>$\\sqrt{3}/2$</td><td>$1/2$</td></tr>
<tr><td>$\\pi/4$</td><td>45°</td><td>$\\sqrt{2}/2$</td><td>$\\sqrt{2}/2$</td></tr>
<tr><td>$\\pi/3$</td><td>60°</td><td>$1/2$</td><td>$\\sqrt{3}/2$</td></tr>
<tr><td>$\\pi/2$</td><td>90°</td><td>$0$</td><td>$1$</td></tr>
</table>

<h3>Esercizi</h3>
<details><summary>1. Risolvi $3^x = 20$.</summary><p>$x = \\log_3 20 = \\log_{10} 20 / \\log_{10} 3 \\approx 2{,}73$.</p></details>
<details><summary>2. Una popolazione raddoppia ogni 5 ore. Quanto impiega a decuplicare?</summary><p>$2^{t/5} = 10$, quindi $t = 5 \\log_2 10 \\approx 16{,}6$ ore.</p></details>
<details><summary>3. Risolvi $\\log_2 x + \\log_2(x - 3) = \\log_2 10$.</summary><p>Serve $x &gt; 3$. $x(x - 3) = 10$ dà $x = 5$ oppure $x = -2$; resta solo $x = 5$.</p></details>
<details><summary>4. Risolvi $\\sin t = 1/2$ per $0 \\le t &lt; 2\\pi$.</summary><p>$t = \\pi/6$ e $t = 5\\pi/6$: due punti del cerchio con la stessa altezza.</p></details>
`,
});
