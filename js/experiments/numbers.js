// Modulo «Numeri e retta reale» (Matematica, prima tappa del percorso): un'unica lezione guidata (lesson), che si apre da sola
// (autoLesson) e va dal contare alla completezza di ℝ. Le scene che usa, nell'ordine:
//   sets — ℕ, ℤ, ℚ, ℝ: ogni insieme nasce perché a quello prima manca la soluzione di un'equazione
//   dec  — zoom decimale: ogni cifra stringe x in un intervallo dieci volte più piccolo
//   abs  — valore assoluto come distanza, |x − c| < r e l'intorno di c (serve per ε–δ)
//   sup  — maggioranti ed estremo superiore: ciò che ℝ ha e ℚ no

import { clamp, tn } from '../core/math.js';
import { palette, drawPlaneGrid, tex } from '../core/manim.js';
import { Stage, C, CT } from '../core/annot.js';
import { sceneStrip, hint } from '../core/strip.js';

const stage = new Stage();
const T = s => `\\text{${s}}`;
const NN = ['\\mathbb{N}', '\\mathbb{Z}', '\\mathbb{Q}', '\\mathbb{R}'];
const KN = ['vel', 'normal', 'acc', 'applied'];          // un colore per insieme
const K = { x: 'vel', r: 'acc', ok: 'normal', no: 'weight', M: 'acc', A: 'vel' };
const guided = () => document.body.classList.contains('guided');   // lezione in corso (core/guide.js)
const is = sc => p => p.scene === sc;

/* ---------------- Calcoli ---------------- */

const gcd = (a, b) => (b ? gcd(b, a % b) : Math.abs(a));
const isSq = n => n >= 0 && Number.isInteger(Math.sqrt(n));

// Soluzione dell'equazione scelta: valore, primo insieme che la contiene (0 ℕ … 3 ℝ, 4 nessuno) e scrittura esatta.
function solve(p) {
  if (p.eq === 'add') { const x = p.b - p.a; return { x, set: x >= 0 ? 0 : 1, tx: String(x) }; }
  if (p.eq === 'mul') {
    const g = gcd(p.c, p.m) || 1, n = p.c / g, d = p.m / g, x = p.c / p.m;
    return d === 1 ? { x, set: n >= 0 ? 0 : 1, tx: String(n) } : { x, set: 2, tx: `${n < 0 ? '-' : ''}\\dfrac{${Math.abs(n)}}{${d}}` };
  }
  if (p.s < 0) return { x: null, set: 4 };
  const x = Math.sqrt(p.s);
  return isSq(p.s) ? { x, set: 0, tx: String(x) } : { x, set: 3, tx: `\\sqrt{${p.s}}` };
}

// Razionali con denominatore fino a 8 tra −6 e 6: più grande il denominatore, più piccolo il puntino.
const RAT = [];
for (let d = 1; d <= 8; d++) for (let n = -6 * d; n <= 6 * d; n++) if (gcd(n, d) === 1) RAT.push([n / d, d]);

// Numeri dello zoom: parte intera e cifre decimali esatte (come testo, senza errori di arrotondamento).
const NUM = {
  fin: { t: '\\dfrac{5}{4}', i: 1, d: '25'.padEnd(24, '0'), kind: 'fin' },
  per3: { t: '\\dfrac{1}{3}', i: 0, d: '3'.repeat(24), kind: 'per', len: 1 },
  per7: { t: '\\dfrac{1}{7}', i: 0, d: '142857'.repeat(4), kind: 'per', len: 6 },
  r2: { t: '\\sqrt{2}', i: 1, d: '414213562373095048801688', kind: 'irr' },
  pi: { t: '\\pi', i: 3, d: '141592653589793238462643', kind: 'irr' },
  nines: { t: '0{,}999\\ldots', i: 0, d: '9'.repeat(24), kind: 'nine' },
};
const it = (i, d) => (d ? `${i}{,}${d}` : `${i}`);
// Troncamento a n decimali e suo successivo, scritti con le cifre.
function trunc(N, n) {
  const lo = N.i + N.d.slice(0, n), hi = String(+lo + 1).padStart(lo.length, '0'), cut = hi.length - n;
  return [it(N.i, N.d.slice(0, n)), it(hi.slice(0, cut), hi.slice(cut))];
}
const posIn = (N, k) => +`0.${N.d.slice(k, k + 14)}` * 10;   // posizione di x nell'intervallo di livello k, da 0 a 10

// Insiemi per l'estremo superiore. wit(M): un elemento di A più grande di M, quando c'è.
const R2 = Math.SQRT2;
const SETS = {
  open: { t: 'A=[0,\\,2)', sup: 2, st: '2', max: false, why: '2\\notin A', wit: M => { const w = Math.max(0, (M + 2) / 2); return [w, tn(w, 3)]; } },
  closed: { t: 'A=[0,\\,2]', sup: 2, st: '2', max: true, why: '2\\in A', wit: () => [2, '2'] },
  seq: { t: 'A=\\left\\{1-\\dfrac{1}{n}\\right\\}', sup: 1, st: '1', max: false, why: '1\\notin A',
    wit: M => { const n = M < 0 ? 1 : Math.floor(1 / (1 - M) + 1e-9) + 1; return [1 - 1 / n, n === 1 ? '0' : `1-\\frac{1}{${n}}`]; } },
  q2: { t: 'A=\\{x\\in\\mathbb{Q}:\\ x\\ge0,\\ x^2<2\\}', sup: R2, st: '\\sqrt{2}', max: false, why: '\\sqrt{2}\\notin\\mathbb{Q}',
    wit: M => { for (let k = 0; k < 9; k++) { const w = Math.floor(R2 * 10 ** k) / 10 ** k; if (w > M + 1e-9) return [w, tn(w, k)]; } return [1.41421356, '1{,}41421356']; } },
  nat: { t: 'A=\\mathbb{N}', sup: Infinity, wit: M => { const w = Math.max(0, Math.floor(M + 1e-9) + 1); return [w, String(w)]; } },
};
const atSup = p => { const A = SETS[p.A]; return Math.abs(p.M - A.sup) < (p.A === 'q2' ? 0.003 : 0.005); };

// La lezione tiene coperta la risposta: reveal 2 sempre visibile, 1 da quando M è un maggiorante, 0 solo quando M è l'estremo superiore.
const supSeen = p => p.reveal === 2 || atSup(p) || (p.reveal === 1 && p.M > SETS[p.A].sup);
const hit = p => { const d = Math.abs(p.x - p.cc), e = 1e-6; return Math.abs(d - p.r) < e ? 'edge' : (d < p.r) === (p.rel[0] === 'l') ? 'in' : 'out'; };
const strict = p => p.rel.length === 2 && p.rel[1] === 't';
const REL = { lt: '<', le: '\\le', gt: '>', ge: '\\ge' };

/* ---------------- Pezzi di scena ---------------- */

function ticks(P, x0, x1, y, { step = 1, num = true, h = 5, alpha = 1 } = {}) {
  for (let x = Math.ceil(x0 / step - 1e-9) * step; x <= x1 + 1e-9; x += step) {
    const [a, b] = P.S(x, y), { ctx } = P;
    ctx.save(); ctx.globalAlpha = 0.6 * alpha; ctx.strokeStyle = P.M.text; ctx.lineWidth = 1.3;
    ctx.beginPath(); ctx.moveTo(a, b - h); ctx.lineTo(a, b + h); ctx.stroke(); ctx.restore();
    if (num) tex(P, a, b + 19, String(Math.round(x)), { size: 12, color: P.M.muted, alpha, halo: P.M.bg });
  }
}
// Estremo pieno (compreso) o vuoto (escluso).
function dot(P, x, y, color, full, r = 6, alpha = 1) {
  P.circle(x, y, r, { fill: full ? color : P.M.bg, stroke: color, width: 2.4, alpha });
}
const lab = (P, x, y, s, color, dx = 0, dy = 0, o = {}) => { const [a, b] = P.S(x, y); tex(P, a + dx, b + dy, s, { size: 16, color, halo: P.M.bg, ...o }); };

/* ---------------- Situazioni ---------------- */

const rowY = i => 1.75 - 1.25 * i;

function drawSets(P, S, p, ui) {
  const M = P.M, so = solve(p), L = 6.45;
  NN.forEach((name, i) => {
    const y = rowY(i), g = S.grow('row' + i, 0.7, i * 0.14), col = M.vec[KN[i]], a = i >= so.set ? 1 : 0.55;
    if (g <= 0.01) return;
    const x0 = i === 0 ? 0 : -L, real = i === 3;
    P.line([[x0, y], [x0 + (L - x0) * g, y]], { color: real ? col : 'muted', width: real ? 3.4 : 1.1, alpha: real ? a : 0.4 });
    if (real) ticks(P, -6, 6, y, { alpha: g });
    else if (i === 2) { for (const [x, d] of RAT) P.circle(x, y, 4.6 / Math.sqrt(d) + 0.3, { fill: col, alpha: a * g }); }
    else for (let x = i ? -6 : 0; x <= 6; x++) P.circle(x, y, 4.9, { fill: col, alpha: a * g });
    lab(P, -L - 0.35, y, name, col, 0, 0, { size: 21, alpha: g * a });
  });
  if (so.x == null) return;
  const g = S.grow('sol', 0.5, 0.5), [x] = S.smooth('x', [so.x], 0.1, !!ui.active);
  P.line([[x, rowY(0) + 0.6], [x, rowY(0) + 0.6 - (rowY(0) - rowY(3) + 0.6) * g]], { color: M.text, width: 1.5, dash: [5, 5], alpha: 0.75 });
  lab(P, x, rowY(0) + 0.6, 'x', M.text, 0, -14, { size: 18, alpha: g });
  // Pieno dove la soluzione c'è, vuoto dove in quell'insieme manca.
  for (let i = 0; i < 4; i++) {
    const inS = i >= so.set;
    P.circle(x, rowY(i), inS ? 8 : 9, { fill: inS ? M.vec[KN[i]] : M.bg, stroke: inS ? M.text : M.vec.weight, width: inS ? 1.6 : 2.4, alpha: g });
  }
}

function drawDec(P, S, p) {
  const M = P.M, N = NUM[p.num] ?? NUM.r2, n = Math.round(p.n), [L] = S.smooth('lo:' + p.num, [Math.max(0, n - 3)], 0.14);
  const Y = k => 1.75 - (guided() ? 1.12 : 1.4) * (k - L), cx = M.vec[K.x], cd = M.vec.acc;
  for (let k = Math.max(0, Math.floor(L)); k <= n; k++) {
    const y = Y(k), g = S.grow('lev' + p.num + k, 0.55), a = clamp(1 - (L - k), 0, 1) * g, d = +N.d[k];
    if (a <= 0.01) continue;
    const t = posIn(N, k), last = k === n;
    // L'intervallo scelto nella riga sopra si allarga fino a riempire questa: è lo zoom ×10.
    if (k > 0 && k - 1 >= L - 0.5) {
      const e = +N.d[k - 1], y0 = Y(k - 1), m = (a0, b0) => a0 + (b0 - a0) * g;
      for (const [u, v] of [[e, 0], [e + 1, 10]]) P.line([[u, y0], [m(u, v), m(y0, y)]], { color: cd, width: 1.2, alpha: 0.5 * a });
    }
    P.line([[0, y], [10, y]], { color: M.text, width: 1.6, alpha: 0.7 * a });
    ticks(P, 0, 10, y, { num: false, h: 6, alpha: a });
    if (!last) {
      P.line([[d, y], [d + 1, y]], { color: cd, width: 4.5, alpha: a });
      lab(P, d + 0.5, y, String(d), cd, 0, -17, { size: 15, alpha: a });
    }
    const [lo, hi] = trunc(N, k);
    lab(P, 0, y, lo, M.text, -12, 0, { size: 13.5, align: 'right', alpha: a });
    lab(P, 10, y, hi, M.text, 12, 0, { size: 13.5, align: 'left', alpha: a });
    P.circle(t, y, 6, { fill: cx, stroke: M.bg, width: 1.5, alpha: a });
    if (last) lab(P, t, y, 'x', cx, 0, 21, { size: 17, alpha: a });
  }
}

function drawAbs(P, S, p, ui) {
  const M = P.M, W = 6.6, TOP = 4.3, [x, c, r] = S.smooth('abs', [p.x, p.cc, p.r], 0.09, !!ui.active);
  const g = S.grow('abs', 0.8), cx = M.vec[K.x], cr = M.vec[K.r], ok = M.vec[K.ok], less = p.rel[0] === 'l', full = !strict(p);
  P.line([[-W, 0], [W, 0]], { color: M.text, width: 1.4, alpha: 0.7 });
  ticks(P, -6, 6, 0);
  // Grafico della distanza da c: una V con il vertice in c.
  const vL = Math.max(-W, c - TOP), vR = Math.min(W, c + TOP);
  P.line([[c + (vL - c) * g, (c - vL) * g], [c, 0], [c + (vR - c) * g, (vR - c) * g]], { color: M.text, width: 2, alpha: 0.6 });
  P.line([[-W, r], [-W + 2 * W * g, r]], { color: cr, width: 1.8, dash: [7, 6], alpha: 0.9 });
  lab(P, -W, r, 'r', cr, -14, 0, { size: 18 });
  // Le soluzioni, sull'asse.
  const a = c - r, b = c + r, seg = (u, v) => { u = Math.max(u, -W); v = Math.min(v, W); if (v > u) P.line([[u, 0], [v, 0]], { color: ok, width: 6, alpha: 0.95 }); };
  if (less) seg(a, b); else { seg(-W, a); seg(b, W); }
  if (r > 1e-3) for (const e of [a, b]) if (Math.abs(e) <= W) {
    P.line([[e, 0], [e, r]], { color: ok, width: 1.3, dash: [4, 5], alpha: 0.7 });
    dot(P, e, 0, ok, full);
  }
  else if (p.rel !== 'ge') dot(P, c, 0, p.rel === 'le' ? ok : M.vec.weight, p.rel === 'le');
  if (r > 0.45) { if (a > -W) lab(P, a, 0, 'c-r', ok, 0, 42, { size: 14 }); if (b < W) lab(P, b, 0, 'c+r', ok, 0, 42, { size: 14 }); }
  lab(P, c, 0, 'c', M.text, 0, 42, { size: 17 });
  // La distanza di x da c, in orizzontale sotto l'asse e in verticale fino alla V: sono uguali.
  const dd = Math.abs(x - c), off = 66 / P.cam.scale;
  if (dd > 0.02) {
    P.line([[x, 0], [x, dd]], { color: cx, width: 3 });
    P.line([[c, -off], [x, -off]], { color: cx, width: 3 });
    for (const e of [c, x]) P.line([[e, -off - 0.09], [e, -off + 0.09]], { color: cx, width: 2 });
    lab(P, (c + x) / 2, -off, '|x-c|', cx, 0, 20, { size: 15 });
    P.circle(x, dd, 4, { fill: cx });
  }
  P.handle(5.8, r, ui.active === 'r');
  P.handle(c, 0, ui.active === 'c');
  P.circle(x, 0, 7, { fill: cx, stroke: M.bg, width: 1.5 });
  lab(P, x, 0, 'x', cx, x >= c ? 15 : -15, -15, { size: 18 });
}

function drawSup(P, S, p, ui) {
  const M = P.M, A = SETS[p.A], [m] = S.smooth('M', [p.M], 0.08, !!ui.active), W0 = -1.3, W1 = 5.4, g = S.grow('A' + p.A, 0.8);
  const ca = M.vec[K.A], cm = M.vec[K.M], up = M.vec[K.ok], bad = M.vec[K.no];
  P.line([[W0, 0], [W1, 0]], { color: M.text, width: 1.4, alpha: 0.7 });
  ticks(P, -1, 5, 0);
  // L'insieme A; gli elementi oltre M, che lo smentiscono come maggiorante, sono rossi.
  const pt = (x, r) => P.circle(x, 0, r, { fill: x > m + 1e-6 ? bad : ca, alpha: g });
  if (p.A === 'seq') for (let n = 60; n >= 1; n--) pt(1 - 1 / n, n < 8 ? 6 : 4);
  else if (p.A === 'nat') for (let n = 0; n <= 5; n++) pt(n, 6.5);
  else if (p.A === 'q2') { for (const [x, d] of RAT) if (x >= 0 && x * x < 2) pt(x, 6.4 / Math.sqrt(d)); }
  else {
    const e = 2 * g, cut = clamp(m, 0, e);
    if (cut > 0) P.line([[0, 0], [cut, 0]], { color: ca, width: 6 });
    if (cut < e) P.line([[cut, 0], [e, 0]], { color: bad, width: 6 });
    dot(P, 0, 0, m < 0 ? bad : ca, true);
    dot(P, e, 0, m < 2 - 1e-6 ? bad : ca, A.max);
  }
  lab(P, p.A === 'nat' ? 0.5 : A.sup / 2, 0, 'A', ca, 0, -22, { size: 19, alpha: g });
  // I maggioranti: una semiretta che comincia proprio dall'estremo superiore.
  const y = 0.95;
  if (Number.isFinite(A.sup) && supSeen(p)) {
    const gu = S.grow('up' + p.A, 0.8, 0.4);
    P.line([[A.sup, 0], [A.sup, y]], { color: up, width: 1.3, dash: [4, 5], alpha: 0.8 * gu });
    P.line([[A.sup, y], [A.sup + (W1 - A.sup) * gu, y]], { color: up, width: 5, alpha: 0.9 });
    dot(P, A.sup, y, up, true, 6.5, gu);
    lab(P, (A.sup + W1) / 2, y, T('maggioranti di ') + 'A', up, 0, 20, { size: 15, alpha: gu });
    lab(P, A.sup, y, '\\sup A', up, 0, -20, { size: 17, alpha: gu });
  }
  P.line([[m, -0.75], [m, 0.62]], { color: cm, width: 2.4 });
  P.handle(m, -0.75, ui.active === 'M');
  lab(P, m, -0.75, 'M', cm, 0, 23, { size: 18 });
}

const DRAW = { sets: drawSets, dec: drawDec, abs: drawAbs, sup: drawSup };
const HINTS = {
  sets: (P, p) => (p.eq === 'sq' ? [hint(P, 'a', P.M.text, 'x è il lato del quadrato di area a')] : [hint(P, 'a,\\ b', P.M.text, 'cambiano l’equazione e quindi x')]),
  dec: P => [hint(P, 'n', P.M.vec.acc, 'ogni decimale in più è uno zoom di 10 volte')],
  abs: P => [hint(P, 'c', P.M.text, 'il centro'), hint(P, 'r', P.M.vec.acc, 'la distanza da confrontare')],
  sup: P => [hint(P, 'M', P.M.vec.acc, 'supera tutti gli elementi di A?')],
};

/* ---------------- Condizione sulla scena ---------------- */

const NOTE = {
  sets(p) {
    const so = solve(p), i = so.set, k = Math.floor(Math.sqrt(Math.max(0, p.s)));
    if (i === 4) return { key: 'none', color: 'weight', title: `${T('Non basta nemmeno ')}\\mathbb{R}`, why: `x^2\\ge0>${p.s}` };
    const why = p.eq === 'add' ? (p.b >= p.a ? `${p.b}\\ge${p.a}` : `${p.b}<${p.a}`)
      : p.eq === 'mul' ? (i === 2 ? `${p.c}${T(' non è multiplo di ')}${p.m}` : `${p.c}=${p.m}\\cdot${p.c < 0 ? `(${so.x})` : so.x}`)
        : i === 0 ? `${p.s}=${so.x}^2` : `${k}^2<${p.s}<${k + 1}^2`;
    return { key: 'n' + i, color: KN[i], title: `${T(i ? 'Serve ' : 'Basta ')}${NN[i]}`, why };
  },
  dec(p) {
    const N = NUM[p.num] ?? NUM.r2, n = Math.round(p.n);
    if (N.kind === 'fin') return n >= 2
      ? { key: 'hit', color: 'normal', title: T('Decimale finito: raggiunto'), why: `n=${n}\\ge2${T(' decimali')}` }
      : { key: 'wait', color: 'acc', title: T('Decimale finito: non ancora raggiunto'), why: `n=${n}<2${T(' decimali')}` };
    if (N.kind === 'per') return { key: 'per' + N.len, color: 'acc', title: T('Periodico: lo zoom si ripete uguale'), why: N.len === 1 ? T('a ogni passo') : T('ogni 6 passi') };
    if (N.kind === 'nine') return { key: 'nine', color: 'normal', title: `0{,}999\\ldots${T(' è proprio 1')}`, why: T('la distanza da 1 è più piccola di ogni ') + '10^{-n}' };
    return { key: 'irr', color: 'applied', title: T('Irrazionale: nessun periodo'), why: `x\\notin\\mathbb{Q}` };
  },
  abs(p) {
    const h = hit(p), d = tn(Math.abs(p.x - p.cc), 1), r = tn(p.r, 1);
    if (p.r === 0 && p.rel === 'lt') return { key: 'empty', color: 'weight', title: T('Nessuna soluzione'), why: `|x-c|\\ge0` };
    if (p.r === 0 && p.rel === 'ge') return { key: 'all', color: 'normal', title: T('Ogni x è soluzione'), why: `|x-c|\\ge0` };
    if (h === 'edge') return strict(p)
      ? { key: 'edgeOut', color: 'weight', title: T('x è sul bordo: escluso'), why: `${d}=r` }
      : { key: 'edgeIn', color: 'normal', title: T('x è sul bordo: compreso'), why: `${d}=r` };
    const s = Math.abs(p.x - p.cc) < p.r ? '<' : '>';
    return h === 'in' ? { key: 'in', color: 'normal', title: T('x è soluzione'), why: `${d}${s}${r}` } : { key: 'out', color: 'weight', title: T('x non è soluzione'), why: `${d}${s}${r}` };
  },
  sup(p) {
    const A = SETS[p.A];
    if (atSup(p)) return { key: 'sup' + A.max, color: 'normal', title: T('M è l’estremo superiore') + (A.max ? T(' e anche il massimo') : T(', ma non c’è un massimo')), why: A.why };
    if (p.M > A.sup) return { key: 'up', color: 'acc', title: T('M è un maggiorante, non il più piccolo'), why: `M=${tn(p.M, 2)}>${A.st}` };
    const [, w] = A.wit(p.M);
    return { key: 'no', color: 'weight', title: A.sup === Infinity ? T('M non è un maggiorante: ') + '\\mathbb{N}' + T(' non ne ha') : T('M non è un maggiorante'), why: `${w}\\in A,\\ \\ ${w}>${tn(p.M, 2)}` };
  },
};

/* ---------------- Dimostrazioni ---------------- */

function derivations() {
  const x = CT(K.x, 'x'), r = CT(K.r, 'r'), e = CT('acc', '\\varepsilon');
  const abs = `|${x}-c|<${r}\\ \\Leftrightarrow\\ c-${r}<${x}<c+${r}`;
  return [
    { id: 'r2', title: 'Radice di 2 è irrazionale', result: '\\sqrt{2}\\notin\\mathbb{Q}', steps: [
      { tex: '\\sqrt{2}=\\frac{m}{n}', note: 'Per assurdo: supponiamo che sia una frazione, già ridotta ai minimi termini' },
      { tex: 'm^2=2\\,n^2', note: 'Eleviamo al quadrato: m² è pari, quindi anche m è pari' },
      { tex: 'm=2k\\ \\Rightarrow\\ 4k^2=2n^2', note: 'Scriviamo m = 2k e sostituiamo' },
      { tex: 'n^2=2k^2', note: 'Anche n² è pari, quindi anche n è pari' },
      { tex: '\\sqrt{2}\\notin\\mathbb{Q}', note: 'm e n sarebbero entrambi pari: la frazione non era ridotta, assurdo' },
      { box: '\\sqrt{2}\\notin\\mathbb{Q}', note: 'Nessuna frazione ha per quadrato 2' },
    ] },
    { id: 'nines', title: '0,999… è uguale a 1', result: '0{,}999\\ldots=1', steps: [
      { tex: `${x}=0{,}999\\ldots`, note: 'Chiamiamo x il numero con infiniti 9' },
      { tex: `10\\,${x}=9{,}999\\ldots`, note: 'Moltiplicando per 10 la virgola si sposta di un posto' },
      { tex: `10\\,${x}-${x}=9`, note: 'Sottraiamo: le code di 9 sono identiche e si cancellano' },
      { tex: `${x}=1`, note: 'Quindi 9x = 9' },
      { box: '0{,}999\\ldots=1', note: 'Sono due modi di scrivere lo stesso punto della retta' },
    ] },
    { id: 'abs', title: 'Dal valore assoluto all’intervallo', result: '|x-c|<r\\ \\Leftrightarrow\\ c-r<x<c+r', steps: [
      { tex: `|${x}-c|<${r}`, note: 'x dista da c meno di r' },
      { tex: `${x}\\ge c:\\quad ${x}-c<${r}`, note: 'A destra di c il valore assoluto non cambia nulla' },
      { tex: `${x}<c:\\quad c-${x}<${r}`, note: 'A sinistra di c cambia il segno' },
      { tex: `-${r}<${x}-c<${r}`, note: 'I due casi insieme' },
      { tex: abs, note: 'Sommiamo c a tutti i membri' },
      { box: abs, note: 'È l’intorno di centro c e raggio r' },
    ] },
    { id: 'sup', title: 'Estremo superiore di 1 − 1/n', result: '\\sup\\left\\{1-\\dfrac{1}{n}\\right\\}=1', steps: [
      { tex: '1-\\frac{1}{n}<1', note: '1 è un maggiorante: supera tutti gli elementi' },
      { tex: `1-\\frac{1}{n}>1-${e}`, note: 'Un numero più piccolo, 1 − ε, può essere un maggiorante? Cerchiamo un elemento che lo superi' },
      { tex: `\\frac{1}{n}<${e}\\ \\Leftrightarrow\\ n>\\frac{1}{${e}}`, note: 'Un n così grande esiste sempre: i naturali non hanno maggioranti (Archimede)' },
      { tex: '\\sup\\left\\{1-\\frac{1}{n}\\right\\}=1', note: 'Quindi 1 è il più piccolo dei maggioranti' },
      { box: '\\sup\\left\\{1-\\frac{1}{n}\\right\\}=1', note: 'Non è un massimo: nessun elemento vale 1' },
    ] },
  ];
}
const OWN = { sets: ['r2'], dec: ['r2', 'nines'], abs: ['abs'], sup: ['sup', 'r2'] };

/* ---------------- Esperimento ---------------- */

const ab = (key, showIf, name, min, max, value) => ({ key, showIf, label: `Numero ${name}`, short: name, unit: '', min, max, step: 1, value, quick: true });

export default {
  id: 'numbers',
  title: 'Numeri e retta reale',
  subtitle: 'Una lezione: dal contare ai buchi di ℚ, fino alla retta completa',
  noSim: true,
  keepPanels: ['formulas'],

  params: [
    { key: 'scene', hidden: true, value: 'sets' },   // la sceglie il passo della lezione: niente situazioni sparse nei menu
    { key: 'reveal', hidden: true, value: 2 },
    { key: 'eq', showIf: is('sets'), type: 'select', label: 'Equazione', value: 'add', quick: true, options: [
      { value: 'add', label: 'x + a = b' }, { value: 'mul', label: 'a · x = b' }, { value: 'sq', label: 'x² = a, con x ≥ 0' },
    ] },
    ab('a', p => is('sets')(p) && p.eq === 'add', 'a', 0, 6, 5),
    ab('b', p => is('sets')(p) && p.eq === 'add', 'b', 0, 6, 3),
    ab('m', p => is('sets')(p) && p.eq === 'mul', 'a', 1, 8, 2),
    ab('c', p => is('sets')(p) && p.eq === 'mul', 'b', -6, 6, 3),
    ab('s', p => is('sets')(p) && p.eq === 'sq', 'a', -4, 30, 2),
    { key: 'num', showIf: is('dec'), type: 'select', label: 'Numero x', value: 'r2', quick: true, options: [
      { value: 'fin', label: '5/4' }, { value: 'per3', label: '1/3' }, { value: 'per7', label: '1/7' },
      { value: 'r2', label: '√2' }, { value: 'pi', label: 'π' }, { value: 'nines', label: '0,999…' },
    ] },
    { key: 'n', showIf: is('dec'), label: 'Decimali n', short: 'n', unit: '', min: 0, max: 8, step: 1, value: 3, quick: true },
    { key: 'rel', showIf: is('abs'), type: 'select', label: 'Confronto', value: 'lt', quick: true, options: [
      { value: 'lt', label: '|x − c| < r' }, { value: 'le', label: '|x − c| ≤ r' }, { value: 'gt', label: '|x − c| > r' }, { value: 'ge', label: '|x − c| ≥ r' },
    ] },
    { key: 'cc', showIf: is('abs'), label: 'Centro c', short: 'c', unit: '', min: -4, max: 4, step: 0.1, value: 1, quick: true },
    { key: 'r', showIf: is('abs'), label: 'Raggio r', short: 'r', unit: '', min: 0, max: 4, step: 0.1, value: 2, quick: true },
    { key: 'x', showIf: is('abs'), label: 'Punto x', short: 'x', unit: '', min: -6, max: 6, step: 0.1, value: 2.2, quick: true },
    { key: 'A', showIf: is('sup'), type: 'select', label: 'Insieme A', value: 'open', quick: true, options: [
      { value: 'open', label: '[0, 2)' }, { value: 'closed', label: '[0, 2]' }, { value: 'seq', label: '1 − 1/n, con n ≥ 1' },
      { value: 'q2', label: 'razionali con x² < 2' }, { value: 'nat', label: 'ℕ' },
    ] },
    { key: 'M', showIf: is('sup'), label: 'Candidato M', short: 'M', unit: '', min: -1, max: 5, step: 0.01, value: 1.5, quick: true, snap: p => [SETS[p.A].sup], snapR: 0.13 },
  ],

  // In lezione la didascalia occupa il basso: la scena scende sotto cursori e formule chiave.
  view: p => (guided() ? {
    sets: { xmin: -7.3, xmax: 7, ymin: -3.9, ymax: 5.1 },
    dec: { xmin: -2.3, xmax: 12.3, ymin: -4.3, ymax: 4.5 },
    abs: { xmin: -7.2, xmax: 7.2, ymin: -3.5, ymax: 5.5 },
    sup: { xmin: -1.6, xmax: 5.7, ymin: -2, ymax: 2.6 },
  } : {
    sets: { xmin: -7.3, xmax: 7, ymin: -5.2, ymax: 4.4 },
    dec: { xmin: -2.3, xmax: 12.3, ymin: -5.4, ymax: 4.4 },
    abs: { xmin: -7.2, xmax: 7.2, ymin: -3.7, ymax: 5.7 },
    sup: { xmin: -1.6, xmax: 5.7, ymin: -2.3, ymax: 2.7 },
  })[p.scene],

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
    if (p.scene === 'abs') return [{ id: 'x', x: p.x, y: 0, r: 26 }, { id: 'c', x: p.cc, y: 0, r: 22 }, { id: 'r', x: 5.8, y: p.r, r: 26 }];
    if (p.scene === 'sup') return [{ id: 'M', x: p.M, y: -0.75, r: 30 }];
    return [];
  },

  drag(id, wx, wy, p) {
    const d1 = v => Math.round(v * 10) / 10;
    if (id === 'x') p.x = clamp(d1(wx), -6, 6);
    if (id === 'c') p.cc = clamp(d1(wx), -4, 4);
    if (id === 'r') p.r = clamp(d1(wy), 0, 4);
    if (id === 'M') { const s = SETS[p.A].sup; p.M = Math.abs(wx - s) < 0.13 ? s : clamp(Math.round(wx * 100) / 100, -1, 5); }
  },

  mount() { stage.reset(); },

  draw(P, s, p, ui = {}) {
    const S = stage.begin(P, ui);
    (DRAW[p.scene] ?? drawSets)(P, S, p, ui);
    if (!ui.deriving && !guided()) sceneStrip(P, S, [], HINTS[p.scene](P, p));
  },

  regime: (s, p) => ({ up: guided() ? 0 : 82, ...NOTE[p.scene](p) }),   // sopra «Annota»: qui non ci sono interruttori che alzano il margine

  formulas(s, p) {
    if (p.scene === 'sets') {
      const so = solve(p), eq = p.eq === 'add' ? `x+${p.a}=${p.b}` : p.eq === 'mul' ? `${p.m === 1 ? '' : p.m}x=${p.c}` : `x^2=${p.s}`;
      return [
        { h: 'Equazione' }, { key: true, tex: eq },
        so.x == null ? { key: true, tex: `x\\notin\\mathbb{R}`, cls: 'warn' } : { key: true, tex: `x=${so.tx}\\in${C(KN[so.set], NN[so.set])}` },
        { h: 'Ogni insieme contiene il precedente' }, { key: true, tex: NN.map((n, i) => C(KN[i], n)).join('\\subset') },
      ];
    }
    if (p.scene === 'dec') {
      const N = NUM[p.num] ?? NUM.r2, n = Math.round(p.n), [lo, hi] = trunc(N, n), x = C(K.x, 'x');
      return [
        { h: 'Numero' }, { key: true, tex: `${x}=${N.t}` },
        { h: `Con ${n} decimali` }, { key: true, tex: `${lo}\\le ${x}\\le ${hi}` },
        { h: 'Errore massimo' }, { key: true, tex: `10^{-${C('acc', 'n')}}=${n ? it(0, '0'.repeat(n - 1) + '1') : 1}` },
        { h: 'Tutti i troncamenti insieme' }, { tex: `${x}=\\sup\\{${[0, 1, 2].map(k => trunc(N, k)[0]).join(';\\ ')};\\ \\ldots\\}` },
      ];
    }
    if (p.scene === 'abs') {
      const a = tn(p.cc - p.r, 1), b = tn(p.cc + p.r, 1), c = tn(p.cc, 1), x = C(K.x, 'x'), z = p.r === 0;
      const sol = { lt: z ? '\\varnothing' : `(${a};\\ ${b})`, le: z ? `\\{${c}\\}` : `[${a};\\ ${b}]`,
        gt: z ? `\\mathbb{R}\\setminus\\{${c}\\}` : `(-\\infty;\\ ${a})\\cup(${b};\\ +\\infty)`, ge: z ? '\\mathbb{R}' : `(-\\infty;\\ ${a}]\\cup[${b};\\ +\\infty)` }[p.rel];
      return [
        { h: 'Distanza tra x e c' }, { key: true, tex: `|${x}-c|${REL[p.rel]}${C(K.r, 'r')}` },
        { h: 'Soluzioni' }, { key: true, tex: `${C(K.ok, 'S')}=${sol}` },
        { h: 'Definizione' }, { tex: `|${x}-c|=\\begin{cases}${x}-c & ${x}\\ge c\\\\ c-${x} & ${x}<c\\end{cases}` },
      ];
    }
    const A = SETS[p.A], fin = Number.isFinite(A.sup);
    if (!supSeen(p)) return [{ h: 'Insieme' }, { key: true, tex: A.t }];
    return [
      { h: 'Insieme' }, { key: true, tex: A.t },
      { h: 'Estremo superiore' }, { key: true, tex: `${C(K.ok, '\\sup A')}=${fin ? A.st : '+\\infty'}` },
      { h: 'Massimo' }, { key: true, tex: A.max ? `\\max A=${A.st}` : `\\max A\\ \\text{non esiste}` },
      fin && { h: 'Come si riconosce' }, fin && { tex: `\\forall a\\in A:\\ a\\le\\sup A` }, fin && { tex: `\\forall\\varepsilon>0\\ \\exists a\\in A:\\ a>\\sup A-\\varepsilon` },
    ].filter(Boolean);
  },

  derivation: p => derivations().filter(d => OWN[p.scene].includes(d.id)),

  autoLesson: true,
  lesson: {
    base: { scene: 'sets' },
    steps: [
      { title: 'Si comincia contando', set: { eq: 'add', a: 2, b: 5 },
        say: 'I naturali $[vel \\mathbb{N}]$ bastano per contare e per sommare. La soluzione di $x + 2 = 5$ è uno di loro: il cerchio su $[vel \\mathbb{N}]$ è pieno.',
        goal: { ask: 'Prova tu: abbassa $b$ finché $[vel \\mathbb{N}]$ non basta più.', only: ['b'], test: p => p.b < p.a,
          ok: 'Il cerchio su $[vel \\mathbb{N}]$ si è svuotato: per togliere più di quanto si ha servono i negativi, e nasce $[normal \\mathbb{Z}]$.' } },
      { title: 'Dividere in parti uguali', set: { eq: 'mul', m: 2, c: 6 },
        say: 'Con gli interi si somma e si sottrae sempre. Dividere invece non riesce sempre: $2x = 6$ va bene.',
        goal: { ask: 'Prova tu: cambia $b$ finché la soluzione non è più intera.', only: ['c'], test: p => p.c % p.m !== 0,
          ok: 'Servono le frazioni: è $[acc \\mathbb{Q}]$. Ogni volta un’equazione senza soluzione ha fatto nascere un insieme più grande.' } },
      { title: 'Le frazioni sembrano riempire tutto', set: { eq: 'mul', m: 8, c: 5 },
        say: 'Tra due frazioni ce n’è sempre un’altra: la loro media. Qui si vedono solo quelle con denominatore fino a 8, ma sono fitte quanto si vuole. Resta posto per altri numeri?' },
      { title: 'Il buco', set: { eq: 'sq', s: 2 }, derive: 'r2',
        say: 'La diagonale di un quadrato di lato 1 è lunga $\\sqrt{2}$. È un punto preciso della retta, eppure nessuna frazione ci cade sopra: su $[acc \\mathbb{Q}]$ il cerchio è vuoto.' },
      { title: 'Quanti buchi?', set: { eq: 'sq', s: 2 }, derive: 'r2',
        say: '$\\sqrt{2}$ non è un caso isolato: $\\sqrt{3}$, $\\sqrt{5}$, $\\sqrt{6}$… mancano tutti.',
        goal: { ask: 'Prova tu: cambia $a$ e trova un quadrato con il lato intero.', only: ['s'], test: p => p.s > 0 && isSq(p.s),
          ok: 'La radice di un naturale o è un naturale o è un buco di $[acc \\mathbb{Q}]$: non capita mai una frazione.' } },
      { title: 'Dare un nome al buco', set: { scene: 'dec', num: 'r2', n: 0 },
        say: 'Come si indica un punto che non è una frazione? Lo si stringe. $\\sqrt{2}$ sta tra 1 e 2: dividiamo in dieci parti e teniamo quella giusta.',
        goal: { ask: 'Prova tu: aumenta $[acc n]$ almeno fino a 4.', only: ['n'], test: p => p.n >= 4,
          ok: 'Ogni cifra è uno zoom di dieci volte. Gli intervalli stanno uno dentro l’altro e diventano corti quanto si vuole: in comune resta un solo punto, $\\sqrt{2}$.' } },
      { title: 'Riconoscere una frazione dalle cifre', set: { scene: 'dec', num: 'per7', n: 6 },
        say: 'Con $1/7$ dopo sei zoom si torna alla figura di partenza, e le cifre ricominciano: 142857. Le frazioni hanno cifre che finiscono o si ripetono; quelle di $\\sqrt{2}$ non lo fanno mai.' },
      { title: 'Infiniti 9', set: { scene: 'dec', num: 'nines', n: 3 }, derive: 'nines',
        say: 'Quale punto si trova scegliendo sempre 9? La distanza da 1 è più piccola di ogni $10^{-n}$, quindi è zero: $0{,}999\\ldots$ e 1 sono lo stesso punto.' },
      { title: 'Vicino vuol dire distanza', set: { scene: 'abs', rel: 'lt', cc: 1, r: 2, x: 4.5 }, sym: 'x', derive: 'abs',
        say: 'Finora «vicino» era solo una parola. La distanza tra $[vel x]$ e $c$ vale $|[vel x] - c|$ e i punti che distano da $c$ meno di $[acc r]$ formano un intervallo: l’intorno di $c$.',
        goal: { ask: 'Prova tu: trascina $[vel x]$ dentro l’intorno.', only: ['x'], test: p => Math.abs(p.x - p.cc) < p.r - 1e-6,
          ok: 'Ora $|[vel x] - c| < [acc r]$. I pallini vuoti ricordano che i due estremi non sono compresi.' } },
      { title: 'Separare due punti', set: { scene: 'abs', rel: 'lt', cc: 1, r: 2, x: 1.8 }, sym: 'r',
        say: 'Qui $[vel x]$ è vicino a $c$, ma non coincide con lui.',
        goal: { ask: 'Prova tu: restringi $[acc r]$ finché $[vel x]$ resta fuori.', only: ['r'], test: p => p.r > 0 && p.r <= Math.abs(p.x - p.cc) + 1e-6,
          ok: 'Ci si riesce sempre: due punti diversi si separano con un raggio abbastanza piccolo. Su questa idea si costruiranno i limiti.' } },
      { title: 'Un tetto per un insieme', set: { scene: 'sup', A: 'open', M: 1.2, reveal: 1 }, sym: 'M',
        say: 'Torniamo ai buchi, ora con un insieme intero: $[vel A] = [0, 2)$. Gli elementi in rosso superano $[acc M]$.',
        goal: { ask: 'Prova tu: sposta $[acc M]$ finché nessun elemento di $[vel A]$ lo supera.', only: ['M'], test: p => p.M > 2 - 0.005,
          ok: '$[acc M]$ è un maggiorante di $[vel A]$. Ce ne sono infiniti: tutta la semiretta verde.' } },
      { title: 'Il più piccolo dei tetti', set: { scene: 'sup', A: 'open', M: 3.5, reveal: 0 }, sym: 'M',
        say: 'Tra tutti i maggioranti ne interessa uno: quello che non si può più abbassare.',
        goal: { ask: 'Prova tu: abbassa $[acc M]$ il più possibile, senza che compaia il rosso.', only: ['M'], test: p => atSup(p),
          ok: 'È l’estremo superiore: $[normal \\sup A] = 2$. Non sta in $[vel A]$, quindi $[vel A]$ non ha massimo, ma l’estremo superiore ce l’ha.' } },
      { title: 'Avvicinarsi senza arrivare', set: { scene: 'sup', A: 'seq', M: 0.8 }, derive: 'sup',
        say: 'I numeri $1 - \\frac{1}{n}$ salgono verso 1 senza toccarlo. Per quanto $[acc M]$ sia vicino a 1, qualcuno lo supera: l’estremo superiore è proprio 1.' },
      { title: 'Il buco, visto da sotto', set: { scene: 'sup', A: 'q2', M: R2 },
        say: 'Ecco le frazioni positive con quadrato minore di 2. Di maggioranti ne hanno tanti, ma il più piccolo è $\\sqrt{2}$, che non è una frazione: dentro $[acc \\mathbb{Q}]$ l’estremo superiore non c’è.' },
      { title: 'La retta è piena', set: { eq: 'sq', s: 2 },
        say: '$[applied \\mathbb{R}]$ è l’insieme senza buchi: lì ogni insieme non vuoto con un maggiorante ha un estremo superiore. È la completezza. Su questa retta vivono le $x$ delle funzioni, la prossima tappa.' },
    ],
  },

  theory: `
<h2>Numeri e retta reale</h2>
<p>È la prima tappa del percorso: prima di parlare di funzioni bisogna sapere dove vivono le $x$. Vivono su una retta, e il punto è capire perché la retta è <b>piena</b>.</p>

<h3>Da ℕ a ℝ</h3>
<p>Ogni insieme di numeri nasce perché in quello precedente un'equazione non ha soluzione.</p>
<table>
<tr><th>Equazione</th><th>Cosa manca</th><th>Nuovo insieme</th></tr>
<tr><td>$x + 5 = 3$</td><td>i negativi</td><td>$\\mathbb{Z}$, gli interi</td></tr>
<tr><td>$2x = 3$</td><td>le frazioni</td><td>$\\mathbb{Q}$, i razionali</td></tr>
<tr><td>$x^2 = 2$</td><td>i punti tra le frazioni</td><td>$\\mathbb{R}$, i reali</td></tr>
</table>
$$\\mathbb{N} \\subset \\mathbb{Z} \\subset \\mathbb{Q} \\subset \\mathbb{R}$$
<p>Qui $\\mathbb{N}$ comprende lo zero. Nemmeno $\\mathbb{R}$ basta per tutto: $x^2 = -1$ non ha soluzioni reali, perché un quadrato non è mai negativo.</p>
<div class="box"><b>Attenzione:</b> sulla scena i razionali sono puntini separati perché si disegnano solo quelli con denominatore fino a 8. In realtà tra due razionali ce n'è sempre un altro, per esempio la loro media. Eppure i buchi restano, e in uno di questi sta $\\sqrt{2}$.</div>

<h3>Zoom decimale</h3>
<p>Scrivere le cifre di un numero significa cercarlo: ogni decimale divide l'intervallo in dieci parti e sceglie quella giusta. Dopo $n$ decimali l'errore è al massimo $10^{-n}$.</p>
<ul>
  <li><b>Decimale finito</b> ($5/4 = 1{,}25$): dopo qualche passo il punto cade su una tacca.</li>
  <li><b>Periodico</b> ($1/3$, $1/7$): lo zoom ritorna uguale a sé stesso. Finiti e periodici sono proprio i razionali.</li>
  <li><b>Irrazionale</b> ($\\sqrt{2}$, $\\pi$): le cifre non diventano mai periodiche.</li>
</ul>
<p>Le cifre si avvicinano al numero un passo alla volta: è già l'idea di <b>successione</b> e di limite.</p>

<h3>Valore assoluto e intorni</h3>
<p>$|x - c|$ è la <b>distanza</b> tra $x$ e $c$. Chiedere $|x - c| &lt; r$ vuol dire cercare i punti che distano da $c$ meno di $r$:</p>
$$|x - c| &lt; r \\iff c - r &lt; x &lt; c + r$$
<p>Questo intervallo si chiama <b>intorno</b> di centro $c$ e raggio $r$. Con $&gt;$ si prendono invece i punti lontani, e le soluzioni sono due semirette. Il pallino vuoto indica un estremo escluso.</p>

<h3>Estremo superiore</h3>
<p>$M$ è un <b>maggiorante</b> di $A$ se nessun elemento di $A$ lo supera. L'<b>estremo superiore</b> $\\sup A$ è il più piccolo dei maggioranti. Se appartiene ad $A$ è anche il <b>massimo</b>; altrimenti il massimo non esiste.</p>
<div class="box"><b>Completezza:</b> in $\\mathbb{R}$ ogni insieme non vuoto che ha un maggiorante ha anche un estremo superiore. In $\\mathbb{Q}$ non è vero: i razionali con $x^2 &lt; 2$ hanno maggioranti razionali, ma nessuno è il più piccolo. È la differenza tra una retta con i buchi e una retta piena.</div>

<h3>Esercizi</h3>
<details><summary>1. Risolvi $|x - 3| &lt; 2$.</summary><p>Distanza da 3 minore di 2: $1 &lt; x &lt; 5$.</p></details>
<details><summary>2. Risolvi $|2x + 1| \\ge 3$.</summary><p>$2x + 1 \\le -3$ oppure $2x + 1 \\ge 3$, quindi $x \\le -2$ oppure $x \\ge 1$. Dividendo per 2 è $|x + 1/2| \\ge 3/2$: centro $-1/2$, raggio $3/2$.</p></details>
<details><summary>3. Scrivi $0{,}\\overline{27}$ come frazione.</summary><p>$100x - x = 27$, quindi $x = 27/99 = 3/11$.</p></details>
<details><summary>4. Trova estremo superiore e massimo di $\\{n/(n+1) : n \\in \\mathbb{N}\\}$.</summary><p>$n/(n+1) = 1 - 1/(n+1)$: l'estremo superiore è 1, il massimo non esiste. Il minimo è 0, per $n = 0$.</p></details>
<details><summary>5. $\\sqrt{2} + 1$ è razionale?</summary><p>No: se lo fosse, togliendo 1 sarebbe razionale anche $\\sqrt{2}$.</p></details>
`,
};
