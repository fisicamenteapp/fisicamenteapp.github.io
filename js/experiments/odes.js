// Modulo «Equazioni del primo ordine» (Matematica, dopo gli integrali): situazioni, casi notevoli e lezione guidata.
// Scene:
//   field — campo di direzioni di y' = f(x, y) e soluzione che parte dal punto P (kind: quale equazione)
//   euler — lo stesso campo, percorso a passi dritti (metodo di Eulero) da P fino a LEN più a destra
// Il secondo ordine è in odes2.js.
// Le soluzioni sono tutte esatte (nessuna integrazione numerica), tranne la poligonale che è il suo stesso argomento.

import { clamp, tn } from '../core/math.js';
import { palette, mixHex, drawPlaneGrid } from '../core/manim.js';
import { Stage, C, CT } from '../core/annot.js';
import { sceneStrip, hint } from '../core/strip.js';
import { lab, axes, guided } from './explog.js';

const stage = new Stage();
const T = s => `\\text{${s}}`;
const K = { P: 'vel', up: 'normal', down: 'weight', eq: 'acc', v: 'acc', eul: 'applied' };
const R = { x0: -3.2, x1: 3.2, y0: -2.2, y1: 3.6 };   // riquadro del campo di direzioni
const TA = 1, CAP = 3;                                // temperatura dell'ambiente e tetto della logistica

/* ---------------- Equazioni del primo ordine ---------------- */

// f: pendenza · sol: soluzione esatta che passa per (a, b) · eq: soluzioni costanti
const ODE = {
  prim: { tex: "y'=\\cos x", f: x => Math.cos(x), sol: (a, b) => x => b + Math.sin(x) - Math.sin(a), eq: [], res: 'y=\\sin x+C' },
  grow: { tex: "y'=y", f: (x, y) => y, sol: (a, b) => x => b * Math.exp(x - a), eq: [0], res: 'y=C\\,e^x' },
  cool: { tex: "y'=-k\\,(y-1)", f: (x, y, p) => -p.k * (y - TA), sol: (a, b, p) => x => TA + (b - TA) * Math.exp(-p.k * (x - a)), eq: [TA], res: 'y=1+C\\,e^{-kx}' },
  logi: { tex: "y'=y\\left(1-\\dfrac{y}{3}\\right)", f: (x, y) => y * (1 - y / CAP), sol: (a, b) => x => (Math.abs(b) < 1e-9 ? 0 : CAP / (1 + (CAP / b - 1) * Math.exp(a - x))), eq: [0, CAP], res: 'y=\\dfrac{3}{1+C\\,e^{-x}}' },
  root: { tex: "y'=2\\sqrt{y}", f: (x, y) => (y > -1e-9 ? 2 * Math.sqrt(Math.max(0, y)) : NaN), sol: (a, b, p) => x => (x > p.c ? (x - p.c) ** 2 : 0), eq: [0], res: 'y=(x-c)^2\\ \\ (x\\ge c)' },
  blow: { tex: "y'=y^2", f: (x, y) => y * y, sol: (a, b) => x => (Math.abs(b) < 1e-9 ? 0 : 1 / (1 / b - (x - a))), eq: [0], res: 'y=\\dfrac{1}{C-x}' },
};
// Tratto di soluzione dentro il riquadro: si parte da x = a nei due versi e ci si ferma appena la curva esce (o esplode).
function trace(f, a, B = R) {
  const run = d => {
    const pts = [];
    for (let x = a, last = f(a); d > 0 ? x <= B.x1 + 1e-9 : x >= B.x0 - 1e-9; x += d * 0.025) {
      const y = f(x);
      if (!Number.isFinite(y) || Math.abs(y - last) > 2.5) break;
      if (y < B.y0 || y > B.y1) { const lim = y > B.y1 ? B.y1 : B.y0, q = (lim - last) / (y - last || 1); if (pts.length) pts.push([x - d * 0.025 * (1 - q), lim]); break; }
      pts.push([x, y]); last = y;
    }
    return pts;
  };
  return [...run(-1).reverse(), ...run(1).slice(1)];
}

// Trattini con la pendenza di ogni punto: verdi se la soluzione sale, rossi se scende, grigi se è ferma.
function slopes(P, f, p, B, d, g) {
  const M = P.M, up = M.vec[K.up], dn = M.vec[K.down];
  for (let x = Math.ceil(B.x0 / d) * d; x <= B.x1 + 1e-9; x += d) for (let y = Math.ceil(B.y0 / d) * d; y <= B.y1 + 1e-9; y += d) {
    const m = f(x, y, p);
    if (!Number.isFinite(m)) continue;   // fuori dal dominio dell'equazione
    const k = 0.34 * d / Math.hypot(1, m) * g, s = Math.min(1, Math.abs(m) / 1.2);
    P.line([[x - k, y - k * m], [x + k, y + k * m]], { color: mixHex(M.muted, m >= 0 ? up : dn, s), width: 1.9, alpha: 0.35 + 0.35 * s });
  }
}

/* ---------------- Scene ---------------- */

function drawField(P, S, p, ui) {
  const M = P.M, O = ODE[p.kind], cp = M.vec[K.P], ce = M.vec[K.eq], root = p.kind === 'root', g = S.grow('f:' + p.kind, 0.9);
  const [a, b, k, c] = S.smooth('p:' + p.kind, [p.x0, p.y0, p.k, p.c], 0.08, !!ui.active), q = { ...p, k, c };
  slopes(P, O.f, q, R, 0.4, g);
  axes(P, R.x0, R.x1 + 0.1, R.y0, R.y1 + 0.1);
  // Soluzioni costanti: rette orizzontali che le altre non attraversano mai.
  if (p.consts) for (const e of O.eq) P.line([[R.x0, e], [R.x1, e]], { color: ce, width: 2.4, dash: [8, 6], alpha: g });
  if (p.fam) for (let i = -4; i <= 7; i++) { const pts = trace(O.sol(0, i * 0.5, q), 0); if (pts.length > 1) P.line(pts, { color: cp, width: 1.4, alpha: 0.4 * S.grow('fam', 0.8, 0.5) }); }
  if (root) for (let i = -3; i <= 2; i++) { const pts = trace(O.sol(0, 0, { c: i }), R.x0); P.line(pts, { color: cp, width: 1.3, alpha: 0.35 * g }); }
  const pts = trace(O.sol(a, b, q), root ? R.x0 : a), t = S.grow('sol:' + p.kind, 1, 0.5), n = Math.max(2, Math.round(pts.length * t));
  if (pts.length > 1) P.line(pts.slice(0, n), { color: cp, width: 3.6, alpha: Math.min(1, t * 3) });
  if (p.kind === 'blow' && b > 1e-6) {
    const w = a + 1 / b;
    if (w <= R.x1) { P.line([[w, R.y0], [w, R.y1]], { color: M.vec[K.down], width: 1.8, dash: [6, 6], alpha: t }); lab(P, w, R.y0, 'x_0+\\frac{1}{y_0}', M.vec[K.down], 0, 18, { size: 14, alpha: t }); }
  }
  if (root) {
    P.handle(c, 0, ui.active === 'c'); lab(P, c, 0, 'c', M.text, 0, 36, { size: 17 });
    P.circle(R.x0, 0, 6, { fill: cp }); return;
  }
  P.handle(a, b, ui.active === 'P');
  lab(P, a, b, 'P', cp, -15, -13, { size: 17 });
}

// Poligonale di Eulero: da P, n passi lunghi h, ognuno con la pendenza letta all'inizio del passo.
const LEN = 2;
function walk(p) {
  const n = Math.round(p.n), h = LEN / n, f = ODE[p.kind].f, pts = [[p.x0, p.y0]];
  for (let i = 0; i < n; i++) { const [x, y] = pts[i], m = f(x, y, p); if (!Number.isFinite(m)) break; pts.push([x + h, y + h * m]); }
  return pts;
}
function drawEuler(P, S, p, ui) {
  const M = P.M, O = ODE[p.kind], n = Math.round(p.n), ce = M.vec[K.eul], cp = M.vec[K.P], g = S.grow('f:' + p.kind, 0.9), f = O.sol(p.x0, p.y0, p);
  slopes(P, O.f, p, R, 0.4, g);
  axes(P, R.x0, R.x1 + 0.1, R.y0, R.y1 + 0.1);
  P.line(trace(f, p.x0), { color: cp, width: 2.4, alpha: 0.75 * g });
  // I passi si fanno uno alla volta: si legge il trattino, si va dritti, si rilegge.
  const pts = walk(p), k = pts.length - 1, sig = [p.kind, n, p.x0, p.y0, p.k].join(), t = S.replay('walk', sig, ui.active ? 0.01 : Math.min(2.6, 0.5 + 0.35 * n)) * k;
  const m = Math.floor(t + 1e-9), q = t - m, way = pts.slice(0, m + 1);
  if (m < k) way.push([pts[m][0] + (pts[m + 1][0] - pts[m][0]) * q, pts[m][1] + (pts[m + 1][1] - pts[m][1]) * q]);
  const inside = way.filter(([, y]) => y <= R.y1 + 0.3 && y >= R.y0 - 0.3);
  P.line(inside, { color: ce, width: 3.4 });
  inside.forEach(([x, y], i) => { if (i <= m) P.circle(x, y, n > 14 ? 3 : 4.6, { fill: ce }); });
  if (m >= k) {
    const [x, y] = pts[k], e = f(x);
    if (Math.abs(y) < 4 && Math.abs(e) < 4) {
      P.line([[x, y], [x, e]], { color: M.vec[K.down], width: 4 });
      if (Math.abs(e - y) > 0.3) lab(P, x, (y + e) / 2, T('errore'), M.vec[K.down], 11, 0, { size: 14, align: 'left' });
    }
  }
  P.handle(p.x0, p.y0, ui.active === 'P');
  lab(P, p.x0, p.y0, 'P', cp, -15, -13, { size: 17 });
}

const DRAW = { field: drawField, euler: drawEuler };

/* ---------------- Condizione sulla scena ---------------- */

const NOTE = {
  prim: p => ({ key: 'prim', color: 'vel', title: T('Basta integrare'), why: `C=${tn(p.y0 - Math.sin(p.x0), 2)}` }),
  grow: p => (Math.abs(p.y0) < 1e-6 ? { key: '0', color: 'acc', title: T('Soluzione costante'), why: 'y=0' }
    : p.y0 > 0 ? { key: '+', color: 'normal', title: T('Sale sempre più in fretta'), why: `y_0=${tn(p.y0, 2)}>0` } : { key: '-', color: 'weight', title: T('Scende sempre più in fretta'), why: `y_0=${tn(p.y0, 2)}<0` }),
  cool: p => (Math.abs(p.y0 - TA) < 1e-6 ? { key: '0', color: 'acc', title: T('Equilibrio'), why: "y'=0" }
    : p.y0 > TA ? { key: '+', color: 'weight', title: T('Si raffredda verso 1'), why: `y_0=${tn(p.y0, 2)}>1` } : { key: '-', color: 'normal', title: T('Si scalda verso 1'), why: `y_0=${tn(p.y0, 2)}<1` }),
  logi(p) {
    const y = p.y0, v = `y_0=${tn(y, 2)}`;
    if (Math.abs(y) < 1e-6) return { key: 'e0', color: 'acc', title: T('Equilibrio instabile'), why: 'y=0' };
    if (Math.abs(y - CAP) < 1e-6) return { key: 'e3', color: 'acc', title: T('Equilibrio stabile'), why: 'y=3' };
    return y < 0 ? { key: 'neg', color: 'weight', title: T('Precipita'), why: `${v}<0` } : y < CAP ? { key: 'mid', color: 'normal', title: T('Cresce fino a 3'), why: `0<${v}<3` } : { key: 'top', color: 'weight', title: T('Scende verso 3'), why: `${v}>3` };
  },
  root: p => ({ key: 'root', color: 'weight', title: T('Infinite soluzioni dallo stesso punto'), why: `c=${tn(p.c, 2)}` }),
  blow: p => (Math.abs(p.y0) < 1e-6 ? { key: '0', color: 'acc', title: T('Soluzione costante'), why: 'y=0' }
    : p.y0 > 0 ? { key: '+', color: 'weight', title: T('Va all’infinito in un punto finito'), why: `x=${tn(p.x0 + 1 / p.y0, 2)}` } : { key: '-', color: 'normal', title: T('Sale verso zero'), why: `y_0=${tn(p.y0, 2)}<0` }),
};

/* ---------------- Dimostrazioni ---------------- */

function derivations() {
  const y = CT(K.P, 'y'), h = CT(K.eul, 'h');
  return [
    { id: 'sep', on: 'grow', title: 'Separare le variabili', result: 'y=C\\,e^x', steps: [
      { tex: `\\frac{${y}'}{${y}}=1`, note: 'Per y ≠ 0 dividiamo per y: tutto ciò che contiene y sta a sinistra' },
      { tex: `(\\ln|${y}|)'=1`, note: 'A sinistra c’è la derivata di ln|y|' },
      { tex: `\\ln|${y}|=x+c`, note: 'Integriamo tutti e due i membri' },
      { tex: `|${y}|=e^c\\,e^x`, note: 'Facciamo l’esponenziale' },
      { tex: `${y}=C\\,e^x`, note: 'C = ±e^c. Con C = 0 si ritrova anche la soluzione costante' },
      { box: `${y}=C\\,e^x`, note: 'La condizione iniziale fissa C' },
    ] },
    { id: 'euler', on: 'euler', title: 'Dalla poligonale al numero e', result: '\\left(1+\\dfrac{1}{n}\\right)^n\\to e', steps: [
      { tex: `y_{k+1}=y_k+${h}\\,y_k`, note: 'Un passo lungo h con la pendenza che c’è all’inizio del passo, cioè y' },
      { tex: `y_{k+1}=(1+${h})\\,y_k`, note: 'Ogni passo moltiplica per lo stesso numero' },
      { tex: `y_n=(1+${h})^n`, note: 'Dopo n passi partendo da 1' },
      { tex: 'y_n=\\left(1+\\frac{1}{n}\\right)^n', note: 'Per arrivare a x = 1 in n passi serve h = 1/n' },
      { tex: '\\left(1+\\frac{1}{n}\\right)^n\\to e', note: 'Con passi sempre più corti si arriva alla soluzione vera, che in 1 vale e' },
      { box: '\\left(1+\\frac{1}{n}\\right)^n\\to e', note: 'È la successione già incontrata tra i limiti' },
    ] },
    { id: 'cool', on: 'cool', title: 'La distanza dall’equilibrio', result: 'y=1+C\\,e^{-kx}', steps: [
      { tex: `${y}'=-k\\,(${y}-1)`, note: 'La variazione è proporzionale alla distanza dall’ambiente' },
      { tex: `z=${y}-1`, note: 'Chiamiamo z questa distanza' },
      { tex: "z'=-k\\,z", note: 'La derivata di z è uguale a quella di y' },
      { tex: 'z=C\\,e^{-kx}', note: 'È l’equazione dell’esponenziale, con −k al posto di 1' },
      { tex: `${y}=1+C\\,e^{-kx}`, note: 'Torniamo a y' },
      { box: `${y}=1+C\\,e^{-kx}`, note: 'Per x → +∞ resta solo 1, qualunque sia C' },
    ] },
    { id: 'blow', on: 'blow', title: 'Perché esplode', result: 'y=\\dfrac{1}{C-x}', steps: [
      { tex: `\\frac{${y}'}{${y}^2}=1`, note: 'Separiamo le variabili (y ≠ 0)' },
      { tex: `-\\frac{1}{${y}}=x-C`, note: 'Integriamo: una primitiva di 1/y² è −1/y' },
      { tex: `${y}=\\frac{1}{C-x}`, note: 'Ricaviamo y' },
      { tex: 'C=x_0+\\frac{1}{y_0}', note: 'Imponiamo il passaggio per P' },
      { box: `${y}=\\frac{1}{C-x}`, note: 'In x = C il denominatore si annulla: la soluzione finisce lì' },
    ] },
  ];
}
const topic = p => p.kind;

/* ---------------- Esperimento ---------------- */

const V = {
  field: { xmin: -6.4, xmax: 7.4, ymin: -4.2, ymax: 3.8 },
  euler: { xmin: -6.4, xmax: 7.4, ymin: -4.2, ymax: 3.8 },
};
const kinds = (...l) => p => l.includes(p.kind);
const SNAP = { grow: [0], cool: [TA], logi: [0, CAP], blow: [0] };

export default {
  id: 'odes',
  title: 'Equazioni del primo ordine',
  subtitle: 'Una pendenza in ogni punto: campo di direzioni, unicità, equilibri e metodo di Eulero',
  noSim: true,
  keepPanels: ['formulas'],

  params: [
    { key: 'scene', type: 'select', label: 'Situazione', value: 'field', refit: true, options: [
      { value: 'field', label: 'Seguire la pendenza' }, { value: 'euler', label: 'A piccoli passi (Eulero)' },
    ] },
    { key: 'kind', type: 'select', label: 'Equazione', value: 'grow', quick: true, options: [
      { value: 'prim', label: "y' = cos x" }, { value: 'grow', label: "y' = y" }, { value: 'cool', label: "y' = −k(y − 1)" },
      { value: 'logi', label: "y' = y(1 − y/3)" }, { value: 'root', label: "y' = 2√y" }, { value: 'blow', label: "y' = y²" },
    ] },
    { key: 'y0', showIf: kinds('prim', 'grow', 'cool', 'logi', 'blow'), label: 'Valore iniziale y₀', short: 'y₀', unit: '', min: -2, max: 3.5, step: 0.05, value: 1, quick: true, snap: p => SNAP[p.kind] ?? [], snapR: 0.12 },
    { key: 'x0', showIf: kinds('prim', 'grow', 'cool', 'logi', 'blow'), label: 'Punto iniziale x₀', short: 'x₀', unit: '', min: -3, max: 3, step: 0.05, value: -1 },
    { key: 'k', showIf: kinds('cool'), label: 'Rapidità k', short: 'k', unit: '', min: 0.2, max: 2, step: 0.05, value: 0.8, quick: true },
    { key: 'c', showIf: kinds('root'), label: 'Punto di partenza c', short: 'c', unit: '', min: -3, max: 2.5, step: 0.05, value: -1, quick: true },
    { key: 'n', showIf: p => p.scene === 'euler', label: 'Numero di passi n', short: 'n', unit: '', min: 1, max: 30, step: 1, value: 2, quick: true },
    { key: 'fam', showIf: p => p.scene === 'field' && p.kind !== 'root', type: 'toggle', label: 'Altre soluzioni', icon: 'trace', value: false, live: true },
    { key: 'consts', showIf: p => p.scene === 'field' && p.kind !== 'prim', type: 'toggle', label: 'Equilibri', icon: 'wedge', value: true, live: true },
  ],

  presets: [
    { label: 'Basta integrare: la costante C', values: { scene: 'field', kind: 'prim', fam: true, x0: 0, y0: 0 } },
    { label: 'Crescita esponenziale', values: { scene: 'field', kind: 'grow', fam: false, x0: -1, y0: 0.6 } },
    { label: 'Tutte le soluzioni di y’ = y', values: { scene: 'field', kind: 'grow', fam: true, x0: -1, y0: 0.6 } },
    { label: 'Raffreddamento', values: { scene: 'field', kind: 'cool', fam: false, x0: -2.5, y0: 3, k: 0.8 } },
    { label: 'Popolazione con un tetto', values: { scene: 'field', kind: 'logi', fam: false, x0: -2.5, y0: 0.25 } },
    { label: 'Unicità che manca', values: { scene: 'field', kind: 'root', fam: false, c: -1 } },
    { label: 'Due passi lunghi', values: { scene: 'euler', kind: 'grow', x0: -1, y0: 0.45, n: 2 } },
    { label: 'Venti passi corti', values: { scene: 'euler', kind: 'grow', x0: -1, y0: 0.45, n: 20 } },
    { label: 'Passi troppo lunghi: oscilla per errore', values: { scene: 'euler', kind: 'cool', x0: -1, y0: 3, k: 2, n: 2 } },
    { label: 'Inseguire un coseno', values: { scene: 'euler', kind: 'prim', x0: -1.5, y0: 0, n: 4 } },
    { label: 'Esplosione in un punto finito', values: { scene: 'field', kind: 'blow', fam: false, x0: -2, y0: 0.4 } },
  ],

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
    return p.kind === 'root' && p.scene === 'field' ? [{ id: 'c', x: p.c, y: 0, r: 34 }] : [{ id: 'P', x: p.x0, y: p.y0, r: 34 }];
  },

  drag(id, wx, wy, p) {
    const r = v => Math.round(v * 20) / 20;
    if (id === 'P') { p.x0 = clamp(r(wx), -3, 3); p.y0 = clamp(r(wy), -2, 3.5); }
    if (id === 'c') p.c = clamp(r(wx), -3, 2.5);
  },

  mount() { stage.reset(); },

  // Con y' = 2√y da P = (−3, 0) Eulero resta fermo: è una delle soluzioni, quindi a passi si parte da un altro punto.
  draw(P, s, p, ui = {}) {
    const S = stage.begin(P, ui);
    (DRAW[p.scene] ?? drawField)(P, S, p, ui);
    if (!ui.deriving && !guided()) sceneStrip(P, S, [], p.scene === 'euler'
      ? [hint(P, 'n', P.M.vec[K.eul], 'si legge il trattino, si fa un passo dritto, si rilegge')]
      : [hint(P, p.kind === 'root' ? 'c' : 'P', P.M.vec[K.P], p.kind === 'root' ? 'da qui si può partire quando si vuole' : 'la curva parte da qui e segue i trattini')]);
  },

  regime(s, p) {
    if (p.scene === 'euler') { const n = Math.round(p.n); return { key: n < 5 ? 'long' : n < 12 ? 'mid' : 'short', color: n < 5 ? 'weight' : n < 12 ? 'acc' : 'normal', title: T(n < 5 ? 'Passi lunghi: si taglia la curva' : n < 12 ? 'Passi medi: si resta vicini' : 'Passi corti: quasi la curva vera'), why: `n=${n}` }; }
    const n = NOTE[topic(p)]?.(p); return n && { ...n, key: topic(p) + n.key }; },

  formulas(s, p) {
    if (p.scene === 'euler') {
      const pts = walk(p), [x, y] = pts[pts.length - 1], e = ODE[p.kind].sol(p.x0, p.y0, p)(x), ok = Number.isFinite(e) && Math.abs(e) < 1e3 && Math.abs(y) < 1e3;
      return [
        { h: 'Equazione' }, { key: true, tex: ODE[p.kind].tex },
        { h: 'Un passo dritto' }, { key: true, tex: `y_{k+1}=y_k+${C(K.eul, 'h')}\\,y'_k\\qquad ${C(K.eul, 'h')}=${tn(LEN / Math.round(p.n), 2)}` },
        ok && { h: 'Errore all’arrivo' }, ok && { key: true, tex: `|y(${tn(x, 2)})-y_n|=${tn(Math.abs(e - y), 3)}` },
      ].filter(Boolean);
    }
    const O = ODE[p.kind];
    return [
      { h: 'Equazione' }, { key: true, tex: O.tex },
      p.kind !== 'root' && { h: 'Condizione iniziale' }, p.kind !== 'root' && { key: true, tex: `y(${tn(p.x0, 2)})=${tn(p.y0, 2)}` },
      { h: 'Soluzioni' }, { key: true, tex: O.res },
    ].filter(Boolean);
  },

  // Se l'equazione aperta non ha una sua dimostrazione, il menu le propone tutte.
  derivation(p) {
    const all = derivations(), own = all.filter(d => (d.on === 'euler' ? p.scene === 'euler' && p.kind === 'grow' : d.on === p.kind));
    return own.length ? own : all;
  },

  lesson: {
    base: {},
    steps: [
      { title: 'L’incognita è una funzione', set: { kind: 'prim', x0: 0, y0: 0 },
        say: 'Un’equazione differenziale non dice quanto vale $y$, ma quanto è ripida. Ogni trattino mostra la pendenza $\\cos x$ in quel punto: la soluzione è una curva che li segue.',
        goal: { ask: 'Prova tu: trascina $[vel P]$ (o usa $y_0$) sopra quota 1.', only: ['y0', 'x0'], test: p => p.y0 >= 1,
          ok: 'La curva si sposta, ma la forma resta uguale: è la costante $C$ degli integrali. Integrare è il caso più semplice di equazione differenziale.' } },
      { title: 'La pendenza dipende dall’altezza', set: { kind: 'grow', x0: -1, y0: 0.6, consts: false }, derive: 'sep',
        say: 'Ora $y\' = y$: più si è in alto, più si sale. Non basta integrare, perché a destra c’è l’incognita. Ma i trattini la mostrano già: è un esponenziale.',
        goal: { ask: 'Prova tu: porta $[vel P]$ sotto l’asse $x$.', only: ['y0', 'x0'], test: p => p.y0 <= -0.15,
          ok: 'Sotto l’asse la pendenza è negativa, e si scende sempre più in fretta. Tutte le soluzioni sono $y = C e^x$.' } },
      { title: 'Un punto, una sola curva', set: { kind: 'grow', x0: -1, y0: 0.6, fam: true },
        say: 'Le soluzioni sono infinite, ma da ogni punto ne passa una sola: non si incrociano mai. La condizione iniziale $[vel P]$ sceglie quale. È il problema di Cauchy.',
        goal: { ask: 'Prova tu: trova la soluzione che non sale e non scende.', only: ['y0', 'x0'], test: p => Math.abs(p.y0) < 0.13,
          ok: 'È $y = 0$, una soluzione costante. Le altre le si avvicinano a sinistra, ma non la toccano mai.' } },
      { title: 'Camminare seguendo i trattini', set: { scene: 'euler', kind: 'grow', x0: -1, y0: 0.45, n: 2 }, derive: 'euler', sym: 'n',
        say: 'Finora la curva l’ha disegnata una formula. Quasi mai però la formula esiste. Allora si cammina: si legge il trattino sotto i piedi, si fa un passo dritto, si rilegge. È il metodo di Eulero.',
        goal: { ask: 'Prova tu: fai almeno 10 passi più corti.', only: ['n'], test: p => p.n >= 10,
          ok: 'L’errore diminuisce insieme al passo. Con $y\' = y$ ogni passo moltiplica per $1 + h$: è da qui che nasce $(1 + \\frac{1}{n})^n \\to e$. I computer fanno lo stesso, con passi più furbi.' } },
      { title: 'Tornare all’equilibrio', set: { kind: 'cool', x0: -2.5, y0: 3 }, derive: 'cool',
        say: 'Una tazza di tè si raffredda tanto più in fretta quanto più è lontana dalla temperatura della stanza, qui 1. La linea tratteggiata è l’$[acc \\text{equilibrio}]$: lì la pendenza è zero.',
        goal: { ask: 'Prova tu: fai partire $[vel P]$ sotto l’equilibrio.', only: ['y0', 'x0'], test: p => p.y0 <= 0.8,
          ok: 'Da sopra o da sotto si finisce sempre a 1: l’equilibrio è stabile. La stessa equazione descrive il condensatore che si carica e la caduta con l’aria.' } },
      { title: 'Crescere con un tetto', set: { kind: 'logi', x0: -2.5, y0: 0.25 },
        say: 'Una popolazione cresce in proporzione a sé stessa finché c’è posto: l’ultimo fattore la frena vicino a 3. Gli equilibri sono due: da 0 ci si allontana, a 3 ci si avvicina.',
        goal: { ask: 'Prova tu: parti con una popolazione sopra il tetto.', only: ['y0', 'x0'], test: p => p.y0 >= 3.13,
          ok: 'Sopra il tetto si cala. Senza risolvere niente, il segno di $y\'$ racconta già il destino di ogni soluzione.' } },
      { title: 'Quando il futuro non è deciso', set: { kind: 'root', c: -1 },
        say: 'Con $y\' = 2\\sqrt{y}$ si può restare a zero quanto si vuole e poi partire. Dallo stesso punto escono infinite soluzioni.',
        goal: { ask: 'Prova tu: sposta $c$ a destra di 1.', only: ['c'], test: p => p.c >= 0.95,
          ok: 'Anche questa è una soluzione. L’unicità vale se la pendenza non cambia troppo bruscamente con $y$, e la radice in 0 ha tangente verticale. È l’ipotesi del teorema di Cauchy–Lipschitz.' } },
      { title: 'Soluzioni che finiscono', set: { kind: 'blow', x0: -2, y0: 0.4 }, derive: 'blow',
        say: 'In $y\' = y^2$ la crescita è così rapida che la curva va all’infinito in un punto preciso, la linea rossa.',
        goal: { ask: 'Prova tu: alza $[vel P]$ sopra 1 e guarda dove si sposta la linea.', only: ['y0', 'x0'], test: p => p.y0 >= 1,
          ok: 'Più si parte in alto, prima si esplode: a distanza $1/y_0$. Per questo il teorema garantisce la soluzione solo vicino al punto di partenza.' } },
      { title: 'Il destino si legge dal segno', set: { kind: 'logi', x0: -2.5, y0: 0.25, fam: true },
        say: 'Una legge del primo ordine dice, in ogni punto, come si cambia adesso. Da lì si leggono equilibri, crescita e rischi anche senza formule. Per una molla però la posizione non basta: serve il secondo ordine, la prossima tappa.' },
    ],
  },

  theory: `
<h2>Equazioni del primo ordine</h2>
<p>In un'equazione differenziale l'incognita è una <b>funzione</b>, e l'equazione lega la funzione alle sue derivate. L'ordine è quello della derivata più alta.</p>

<h3>Problema di Cauchy</h3>
$$y' = f(x, y) \\qquad y(x_0) = y_0$$
<p>Se $f$ è continua vicino a $(x_0, y_0)$ e lipschitziana in $y$, cioè $|f(x, y_1) - f(x, y_2)| \\le L\\,|y_1 - y_2|$, esiste <b>una sola</b> soluzione, almeno in un intorno di $x_0$ (teorema di Cauchy–Lipschitz).</p>
<ul>
  <li>Senza la condizione di Lipschitz l'unicità può mancare: $y' = 2\\sqrt{y}$ con $y(0) = 0$.</li>
  <li>La soluzione può esistere solo per un tratto: $y' = y^2$ esplode in $x_0 + 1/y_0$.</li>
</ul>

<h3>Variabili separabili</h3>
<p>Se $y' = g(x)\\,h(y)$, dove $h(y) \\ne 0$ si divide e si integra. Gli zeri di $h$ danno le soluzioni costanti, da non dimenticare.</p>
$$\\int \\frac{dy}{h(y)} = \\int g(x)\\,dx$$

<h3>Lineari del primo ordine</h3>
<p>Per $y' + a(x)\\,y = b(x)$ si moltiplica per $e^{A(x)}$, con $A' = a$: a sinistra compare $\\left(e^{A} y\\right)'$.</p>
$$y = e^{-A(x)} \\left( C + \\int e^{A(x)}\\, b(x)\\,dx \\right)$$

<h3>Metodo di Eulero</h3>
$$y_{k+1} = y_k + h\\,f(x_k, y_k)$$
<p>L'errore dopo un tratto fissato è circa proporzionale al passo $h$.</p>

<h3>Esercizi</h3>
<details><summary>1. Risolvi $y' = 2xy$ con $y(0) = 3$.</summary><p>$y'/y = 2x$, quindi $\\ln|y| = x^2 + c$ e $y = 3e^{x^2}$.</p></details>
<details><summary>2. Un tè a 80 °C in una stanza a 20 °C dopo 10 minuti è a 50 °C. Quando arriva a 35 °C?</summary><p>La distanza dalla stanza passa da 60 a 30 in 10 minuti: si dimezza. Per arrivare a 15 servono altri 10 minuti, quindi 20 in tutto.</p></details>
<details><summary>3. Risolvi $y' + y = x$ con $y(0) = 0$.</summary><p>$(e^x y)' = x e^x$, quindi $e^x y = (x - 1)e^x + C$. Con $C = 1$: $y = x - 1 + e^{-x}$.</p></details>
<details><summary>4. Trova gli equilibri di $y' = y^2 - 1$ e la loro stabilità.</summary><p>$y = \\pm 1$. Tra $-1$ e $1$ si scende, fuori si sale: $-1$ è stabile, $1$ è instabile.</p></details>
`,
};
