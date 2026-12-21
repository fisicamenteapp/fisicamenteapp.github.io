// Modulo «Equazioni differenziali» (Matematica, dopo gli integrali): situazioni, casi notevoli e lezione guidata.
// Scene:
//   field — campo di direzioni di y' = f(x, y) e soluzione che parte dal punto P (kind: quale equazione)
//   euler — poligonale di Eulero per y' = y, da x = 0 a x = 1
//   phase — y'' = −2γy' − y: piano delle fasi (y, v) e y(t)
// Le soluzioni sono tutte esatte (nessuna integrazione numerica), tranne la poligonale che è il suo stesso argomento.

import { clamp, tn } from '../core/math.js';
import { palette, mixHex, drawPlaneGrid } from '../core/manim.js';
import { Stage, C, CT } from '../core/annot.js';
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

const EB = { x0: -0.3, x1: 1.45, y0: -0.05, y1: 3.2 };
function drawEuler(P, S, p) {
  const M = P.M, n = Math.round(p.n), h = 1 / n, ce = M.vec[K.eul], cp = M.vec[K.P], g = S.grow('eu', 0.9);
  slopes(P, (x, y) => y, p, { ...EB, y0: 0.2 }, 0.2, g);
  axes(P, EB.x0, EB.x1, 0, EB.y1 + 0.05);
  P.line(trace(Math.exp, 0, EB), { color: cp, width: 3, alpha: g });
  const pts = Array.from({ length: n + 1 }, (_, i) => [i * h, (1 + h) ** i]), t = S.replay('poly', n, 0.6), m = Math.max(1, Math.round(n * t));
  P.line(pts.slice(0, m + 1), { color: ce, width: 3 });
  for (const [x, y] of pts.slice(0, m + 1)) P.circle(x, y, n > 14 ? 3 : 4.5, { fill: ce });
  if (t < 0.95) return;
  const yN = pts[n][1];
  P.line([[1, yN], [1, Math.E]], { color: M.vec[K.down], width: 4 });
  lab(P, 1, Math.E, 'e', cp, 12, -4, { size: 18, align: 'left' });
  if (Math.E - yN > 0.3) lab(P, 1, (yN + Math.E) / 2, T('errore'), M.vec[K.down], 12, 6, { size: 14, align: 'left' });
}

// Soluzione esatta di y'' = −2γy' − y con y(0), v(0): restituisce [y, v].
function osc(y0, v0, g) {
  const B = v0 + g * y0, d = 1 - g * g, w = Math.sqrt(Math.abs(d));
  return t => {
    const e = Math.exp(-g * t);
    if (w < 1e-3) return [e * (y0 + B * t), e * (B - g * (y0 + B * t))];
    const c = d > 0 ? Math.cos(w * t) : Math.cosh(w * t), s = d > 0 ? Math.sin(w * t) : Math.sinh(w * t), y = y0 * c + B / w * s;
    return [e * y, e * ((d > 0 ? -1 : 1) * w * y0 * s + B * c - g * y)];
  };
}
const GX = 1.95, GK = 0.29, TM = 14;
function drawPhase(P, S, p, ui) {
  const M = P.M, [y0, v0, ga] = S.smooth('ph', [p.yi, p.vi, p.g], 0.08, !!ui.active), f = osc(y0, v0, ga), cp = M.vec[K.P], cv = M.vec[K.v];
  const g = S.grow('ph', 0.9), t = S.grow('traj', 1.2, 0.4), o = { color: M.text, width: 1.2, alpha: 0.55 }, B = 1.35;
  for (let x = -1.25; x <= 1.26; x += 0.25) for (let y = -1.25; y <= 1.26; y += 0.25) {
    const a = y, b = -x - 2 * ga * y, q = Math.hypot(a, b);
    if (q > 1e-6) P.line([[x - a / q * 0.075 * g, y - b / q * 0.075 * g], [x + a / q * 0.075 * g, y + b / q * 0.075 * g]], { color: M.muted, width: 1.6, alpha: 0.5 });
  }
  P.line([[-B, 0], [B, 0]], o); P.line([[0, -B], [0, B]], o);
  lab(P, B, 0, 'y', cp, 11, 0); lab(P, 0, B, 'v', cv, 12, 0);
  const pts = Array.from({ length: 421 }, (_, i) => f(i / 420 * TM)), m = Math.max(2, Math.round(421 * t));
  P.line(pts.slice(0, m), { color: M.text, width: 2.6, alpha: 0.9 });
  const sp = Math.hypot(v0, -y0 - 2 * ga * v0);
  if (sp > 0.05) P.arrow(y0, v0, y0 + v0 / sp * 0.45, v0 + (-y0 - 2 * ga * v0) / sp * 0.45, { color: 'normal', width: 3, key: 'dir' });
  // Accanto, la sola posizione in funzione del tempo.
  const X = q => GX + q * GK;
  P.line([[GX, 0], [X(TM) + 0.1, 0]], o); P.line([[GX, -B], [GX, B]], o);
  lab(P, X(TM) + 0.1, 0, 't', M.text, 11, 0); lab(P, GX, B, 'y', cp, 12, 0);
  P.line(pts.slice(0, m).map((q, i) => [X(i / 420 * TM), q[0]]), { color: cp, width: 3.2 });
  P.line([[y0, v0], [y0, 0]], { color: cv, width: 1.6, dash: [4, 4] });
  P.circle(GX, y0, 5, { fill: cp });
  P.handle(y0, v0, ui.active === 'state');
}

const DRAW = { field: drawField, euler: drawEuler, phase: drawPhase };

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
  phase: p => (p.g < 1e-6 ? { key: 'free', color: 'normal', title: T('Oscilla per sempre'), why: '\\gamma=0' }
    : Math.abs(p.g - 1) < 1e-6 ? { key: 'crit', color: 'acc', title: T('Smorzamento critico'), why: '\\gamma=1' }
      : p.g < 1 ? { key: 'under', color: 'vel', title: T('Oscillazioni smorzate'), why: `0<\\gamma=${tn(p.g, 2)}<1` } : { key: 'over', color: 'applied', title: T('Torna senza oscillare'), why: `\\gamma=${tn(p.g, 2)}>1` }),
};

/* ---------------- Dimostrazioni ---------------- */

function derivations() {
  const y = CT(K.P, 'y'), h = CT(K.eul, 'h'), l = CT('acc', '\\lambda'), g = CT('applied', '\\gamma');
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
    { id: 'char', on: 'phase', title: 'L’equazione caratteristica', result: '\\lambda=-\\gamma\\pm\\sqrt{\\gamma^2-1}', steps: [
      { tex: `y=e^{${l}t}`, note: 'Cerchiamo soluzioni esponenziali: ogni derivata moltiplica per λ' },
      { tex: `${l}^2e^{${l}t}+2${g}${l}e^{${l}t}+e^{${l}t}=0`, note: 'Sostituiamo in y″ + 2γy′ + y = 0' },
      { tex: `${l}^2+2${g}${l}+1=0`, note: 'L’esponenziale non è mai zero: si può semplificare' },
      { tex: `${l}=-${g}\\pm\\sqrt{${g}^2-1}`, note: 'Un’equazione di secondo grado al posto di una differenziale' },
      { box: `${l}=-${g}\\pm\\sqrt{${g}^2-1}`, note: 'Per γ > 1 due esponenziali che si spengono. Per γ < 1 nessuna soluzione reale: compaiono seno e coseno' },
    ] },
  ];
}
const topic = p => (p.scene === 'field' ? p.kind : p.scene);

/* ---------------- Esperimento ---------------- */

const V = {
  field: { xmin: -6.4, xmax: 7.4, ymin: -4.2, ymax: 3.8 },
  euler: { xmin: -2.6, xmax: 3.9, ymin: -0.95, ymax: 3.35 },
  phase: { xmin: -1.6, xmax: 6.3, ymin: -2.35, ymax: 2.15 },
};
const kinds = (...l) => p => p.scene === 'field' && l.includes(p.kind);
const SNAP = { grow: [0], cool: [TA], logi: [0, CAP], blow: [0] };

export default {
  id: 'odes',
  title: 'Equazioni differenziali',
  subtitle: 'Una lezione: campo di direzioni, unicità, Eulero, equilibri e piano delle fasi',
  noSim: true,
  keepPanels: ['formulas'],

  params: [
    { key: 'scene', type: 'select', label: 'Situazione', value: 'field', refit: true, options: [
      { value: 'field', label: 'Campo di direzioni' }, { value: 'euler', label: 'Metodo di Eulero' }, { value: 'phase', label: 'Piano delle fasi' },
    ] },
    { key: 'kind', showIf: p => p.scene === 'field', type: 'select', label: 'Equazione', value: 'grow', quick: true, options: [
      { value: 'prim', label: "y' = cos x" }, { value: 'grow', label: "y' = y" }, { value: 'cool', label: "y' = −k(y − 1)" },
      { value: 'logi', label: "y' = y(1 − y/3)" }, { value: 'root', label: "y' = 2√y" }, { value: 'blow', label: "y' = y²" },
    ] },
    { key: 'y0', showIf: kinds('prim', 'grow', 'cool', 'logi', 'blow'), label: 'Valore iniziale y₀', short: 'y₀', unit: '', min: -2, max: 3.5, step: 0.05, value: 1, quick: true, snap: p => SNAP[p.kind] ?? [], snapR: 0.12 },
    { key: 'x0', showIf: kinds('prim', 'grow', 'cool', 'logi', 'blow'), label: 'Punto iniziale x₀', short: 'x₀', unit: '', min: -3, max: 3, step: 0.05, value: -1 },
    { key: 'k', showIf: kinds('cool'), label: 'Rapidità k', short: 'k', unit: '', min: 0.2, max: 2, step: 0.05, value: 0.8, quick: true },
    { key: 'c', showIf: kinds('root'), label: 'Punto di partenza c', short: 'c', unit: '', min: -3, max: 2.5, step: 0.05, value: -1, quick: true },
    { key: 'n', showIf: p => p.scene === 'euler', label: 'Numero di passi n', short: 'n', unit: '', min: 1, max: 30, step: 1, value: 2, quick: true },
    { key: 'g', showIf: p => p.scene === 'phase', label: 'Attrito γ', short: 'γ', unit: '', min: 0, max: 2, step: 0.01, value: 0, quick: true, snap: [0, 1], snapR: 0.05 },
    { key: 'yi', showIf: p => p.scene === 'phase', label: 'Posizione iniziale y₀', short: 'y₀', unit: '', min: -1.2, max: 1.2, step: 0.05, value: 1, snap: [0], snapR: 0.12 },
    { key: 'vi', showIf: p => p.scene === 'phase', label: 'Velocità iniziale v₀', short: 'v₀', unit: '', min: -1.2, max: 1.2, step: 0.05, value: 0, snap: [0], snapR: 0.12 },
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
    { label: 'Esplosione in un punto finito', values: { scene: 'field', kind: 'blow', fam: false, x0: -2, y0: 0.4 } },
    { label: 'Eulero con 2 passi', values: { scene: 'euler', n: 2 } },
    { label: 'Eulero con 20 passi', values: { scene: 'euler', n: 20 } },
    { label: 'Molla senza attrito', values: { scene: 'phase', g: 0, yi: 1, vi: 0 } },
    { label: 'Oscillazioni smorzate', values: { scene: 'phase', g: 0.15, yi: 1, vi: 0 } },
    { label: 'Smorzamento critico', values: { scene: 'phase', g: 1, yi: 1, vi: 0 } },
    { label: 'Attrito forte', values: { scene: 'phase', g: 1.8, yi: 1, vi: 0 } },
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
    if (p.scene === 'phase') return [{ id: 'state', x: p.yi, y: p.vi, r: 34 }];
    if (p.scene !== 'field') return [];
    return p.kind === 'root' ? [{ id: 'c', x: p.c, y: 0, r: 34 }] : [{ id: 'P', x: p.x0, y: p.y0, r: 34 }];
  },

  drag(id, wx, wy, p) {
    const r = v => Math.round(v * 20) / 20;
    if (id === 'P') { p.x0 = clamp(r(wx), -3, 3); p.y0 = clamp(r(wy), -2, 3.5); }
    if (id === 'c') p.c = clamp(r(wx), -3, 2.5);
    if (id === 'state') { p.yi = clamp(r(wx), -1.2, 1.2); p.vi = clamp(r(wy), -1.2, 1.2); }
  },

  mount() { stage.reset(); },

  draw(P, s, p, ui = {}) { (DRAW[p.scene] ?? drawField)(P, stage.begin(P, ui), p, ui); },

  regime(s, p) { const n = NOTE[topic(p)]?.(p); return n && { ...n, key: topic(p) + n.key }; },

  formulas(s, p) {
    if (p.scene === 'euler') {
      const n = Math.round(p.n), y = (1 + 1 / n) ** n;
      return [
        { h: 'Un passo' }, { key: true, tex: `y_{k+1}=y_k+${C(K.eul, 'h')}\\,y_k\\qquad ${C(K.eul, 'h')}=\\tfrac{1}{${n}}` },
        { h: 'Arrivo in x = 1' }, { key: true, tex: `\\left(1+\\tfrac{1}{${n}}\\right)^{${n}}=${tn(y, 4)}` },
        { key: true, tex: `e-y_n=${tn(Math.E - y, 4)}` },
      ];
    }
    if (p.scene === 'phase') return [
      { h: 'Equazione' }, { key: true, tex: p.g < 1e-6 ? "y''=-y" : `y''=-2\\gamma\\,y'-y` },
      { h: 'Stato iniziale' }, { key: true, tex: `${C(K.P, 'y_0')}=${tn(p.yi, 2)}\\qquad ${C(K.v, 'v_0')}=${tn(p.vi, 2)}` },
      { h: 'Come sistema del primo ordine' }, { tex: "y'=v\\qquad v'=-2\\gamma v-y" },
    ];
    const O = ODE[p.kind];
    return [
      { h: 'Equazione' }, { key: true, tex: O.tex },
      p.kind !== 'root' && { h: 'Condizione iniziale' }, p.kind !== 'root' && { key: true, tex: `y(${tn(p.x0, 2)})=${tn(p.y0, 2)}` },
      { h: 'Soluzioni' }, { key: true, tex: O.res },
    ].filter(Boolean);
  },

  derivation: p => derivations().filter(d => d.on === topic(p)),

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
      { title: 'Camminare seguendo i trattini', set: { scene: 'euler', n: 2 }, derive: 'euler', sym: 'n',
        say: 'Quasi mai c’è una formula per la soluzione. L’idea di Eulero: fare un passo dritto con la pendenza che si legge, fermarsi, rileggere, ripartire.',
        goal: { ask: 'Prova tu: fai almeno 10 passi più corti.', only: ['n'], test: p => p.n >= 10,
          ok: 'L’errore diminuisce insieme al passo. Il punto d’arrivo è $(1 + \\frac{1}{n})^n$, la successione che tende a $e$. I computer risolvono così, con passi più furbi.' } },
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
      { title: 'Due derivate, due condizioni', set: { scene: 'phase', g: 0, yi: 0.6, vi: 0.8 },
        say: 'La molla obbedisce a $y\'\' = -y$. La posizione da sola non basta: serve anche la velocità. Lo stato è un punto $([vel y], [acc v])$, e il campo di direzioni lo fa girare su un cerchio, quello di seno e coseno.',
        goal: { ask: 'Prova tu: trascina lo stato in modo da partire da fermo.', only: ['yi', 'vi'], test: p => Math.abs(p.vi) < 0.13 && Math.abs(p.yi) > 0.2,
          ok: 'Con $[acc v_0] = 0$ la soluzione è $y = y_0 \\cos t$. Partendo dal centro con una spinta sarebbe un seno.' } },
      { title: 'L’attrito cambia la forma', set: { scene: 'phase', g: 0.15, yi: 1, vi: 0 }, sym: 'g', derive: 'char',
        say: 'Un attrito proporzionale alla velocità trasforma il cerchio in una spirale: a ogni giro si perde un po’ di energia.',
        goal: { ask: 'Prova tu: aumenta $\\gamma$ finché non oscilla più.', only: ['g'], test: p => p.g >= 0.99,
          ok: 'A $\\gamma = 1$ c’è lo smorzamento critico: il ritorno più rapido senza oscillare. È quello che si cerca negli ammortizzatori.' } },
      { title: 'La lingua della fisica', set: { scene: 'phase', g: 0.15, yi: 1, vi: 0 },
        say: 'Una legge fisica quasi sempre non dice dove sarà un corpo: dice come cambia adesso. Molla, pendolo, circuiti e pianeti sono equazioni differenziali. Prossima tappa: le serie, per scrivere le funzioni come somme senza fine.' },
    ],
  },

  theory: `
<h2>Equazioni differenziali</h2>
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

<h3>Secondo ordine a coefficienti costanti</h3>
<p>Per $y'' + 2\\gamma y' + y = 0$, con $\\gamma \\ge 0$, si cerca $y = e^{\\lambda t}$ e si ottiene $\\lambda^2 + 2\\gamma\\lambda + 1 = 0$.</p>
<table>
<tr><th>Attrito</th><th>Soluzione</th></tr>
<tr><td>$\\gamma &lt; 1$</td><td>$e^{-\\gamma t}(A \\cos \\omega t + B \\sin \\omega t)$, $\\omega = \\sqrt{1 - \\gamma^2}$</td></tr>
<tr><td>$\\gamma = 1$</td><td>$(A + Bt)\\,e^{-t}$</td></tr>
<tr><td>$\\gamma &gt; 1$</td><td>$A e^{\\lambda_1 t} + B e^{\\lambda_2 t}$</td></tr>
</table>
<p>Un'equazione del secondo ordine equivale a un sistema di due del primo nel <b>piano delle fasi</b>: $y' = v$, $v' = -2\\gamma v - y$.</p>

<h3>Esercizi</h3>
<details><summary>1. Risolvi $y' = 2xy$ con $y(0) = 3$.</summary><p>$y'/y = 2x$, quindi $\\ln|y| = x^2 + c$ e $y = 3e^{x^2}$.</p></details>
<details><summary>2. Un tè a 80 °C in una stanza a 20 °C dopo 10 minuti è a 50 °C. Quando arriva a 35 °C?</summary><p>La distanza dalla stanza passa da 60 a 30 in 10 minuti: si dimezza. Per arrivare a 15 servono altri 10 minuti, quindi 20 in tutto.</p></details>
<details><summary>3. Risolvi $y' + y = x$ con $y(0) = 0$.</summary><p>$(e^x y)' = x e^x$, quindi $e^x y = (x - 1)e^x + C$. Con $C = 1$: $y = x - 1 + e^{-x}$.</p></details>
<details><summary>4. Risolvi $y'' + 4y = 0$ con $y(0) = 1$, $y'(0) = 2$.</summary><p>$y = \\cos 2t + \\sin 2t$.</p></details>
<details><summary>5. Trova gli equilibri di $y' = y^2 - 1$ e la loro stabilità.</summary><p>$y = \\pm 1$. Tra $-1$ e $1$ si scende, fuori si sale: $-1$ è stabile, $1$ è instabile.</p></details>
`,
};
