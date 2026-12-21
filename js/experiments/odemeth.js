// Modulo «Metodi per le equazioni differenziali» (Matematica, dopo gli integrali e prima del campo di direzioni).
// A sinistra i passaggi, uno per tocco (k, nascosto, è l'ultimo scritto); a destra le curve: tratteggiata quella cercata, piena quando è trovata.
// Ogni situazione si apre sul CASO GENERALE (eq che inizia con 'gen'); le equazioni specifiche sono gli esempi, nel menu dei casi.
// Situazioni: sep (separabili) · lin (lineari del primo ordine) · sub (sostituzioni) · ord2 (secondo ordine omogenee) · var (variazione delle costanti).
// Qui non si usano campo di direzioni, equilibri e molla: arrivano nelle due tappe successive.

import { clamp, tn } from '../core/math.js';
import { palette, drawPlaneGrid, tex, texBox, reducedMotion } from '../core/manim.js';
import { Stage, C, CT } from '../core/annot.js';
import { sceneStrip, hint } from '../core/strip.js';
import { lab, guided } from './explog.js';

const stage = new Stage();
const T = s => `\\text{${s}}`;
const K = { y: 'vel', c: 'acc', hom: 'normal', part: 'applied', z: 'tension' };
const STEPS = 5, WIN = { x0: -3, x1: 3, y0: -2.3, y1: 2.6 };   // passaggi dopo l'equazione, riquadro del grafico (unità mondo)
const col = (k, s) => CT(K[k], s);
const zero = v => Math.abs(v) < 1e-6;

/* ---------------- Equazioni ---------------- */

// rows: riga 0 = equazione, poi i cinque passaggi (un elenco = due righe) · notes: che cosa si fa in ogni passaggio
// sol(C o p): soluzione · hom, part: omogenea e particolare · at: passaggio in cui la soluzione è scritta
// ax: [ascissa mondo dell'origine, scala x, scala y] · dom: dominio · hx: ascissa della maniglia, inv: costante per passare da (hx, y)
const EQ = {
  gauss: { get rows() { const y = col('y', 'y'), c = col('c', 'C'); return [`${y}'=-x\\,${y}`, `\\frac{${y}'}{${y}}=-x`, `\\int\\frac{d${y}}{${y}}=-\\int x\\,dx`, `\\ln|${y}|=-\\frac{x^2}{2}+c`, `|${y}|=e^c\\,e^{-x^2/2}`, `${y}=${c}\\,e^{-x^2/2}`]; },
    notes: ['Una funzione di x per una funzione di y', 'Dividiamo per y, che supponiamo diverso da 0', 'Integriamo i due membri', 'Basta una sola costante', 'Facciamo l’esponenziale', 'C = ±eᶜ, e con C = 0 torna la soluzione y = 0'],
    sol: k => x => k * Math.exp(-x * x / 2), hx: 0, inv: y => y },
  circ: { get rows() { const y = col('y', 'y'), c = col('c', 'C'); return [`${y}'=-\\frac{x}{${y}}`, `${y}\\,${y}'=-x`, `\\int ${y}\\,d${y}=-\\int x\\,dx`, `\\frac{${y}^2}{2}=-\\frac{x^2}{2}+c`, `x^2+${y}^2=${c}^2`, `${y}=\\pm\\sqrt{${c}^2-x^2}`]; },
    notes: ['Una funzione di x per una funzione di y', 'Moltiplichiamo per y', 'Integriamo i due membri', 'Basta una sola costante', 'Chiamiamo C² il numero 2c: sono circonferenze', 'Ogni soluzione è una semicirconferenza'],
    sol: k => x => (Math.abs(x) <= Math.abs(k) ? Math.sign(k) * Math.sqrt(k * k - x * x) : NaN), hx: 0, inv: y => y },
  tan: { at: 4, get rows() { const y = col('y', 'y'), c = col('c', 'C'); return [`${y}'=1+${y}^2`, `\\frac{${y}'}{1+${y}^2}=1`, `\\int\\frac{d${y}}{1+${y}^2}=\\int dx`, `\\arctan ${y}=x+${c}`, `${y}=\\tan(x+${c})`, `-\\frac{\\pi}{2}<x+${c}<\\frac{\\pi}{2}`]; },
    notes: ['La x non compare: è comunque separabile', 'Dividiamo per 1 + y², che non è mai zero', 'Integriamo i due membri', 'Una primitiva è l’arcotangente', 'Ricaviamo y', 'Ogni soluzione vive su un tratto largo π'],
    sol: k => x => (Math.abs(x + k) < Math.PI / 2 - 1e-3 ? Math.tan(x + k) : NaN), hx: 0, inv: y => Math.atan(y) },

  linx: { get rows() { const y = col('y', 'y'), c = col('c', 'C'), f = col('part', 'c(x)'), d = col('part', "c'(x)"); return [`${y}'+${y}=x`, `${col('hom', 'y_0')}=${c}\\,e^{-x}`, `${y}=${f}\\,e^{-x}`, `${d}\\,e^{-x}=x`, `${f}=\\int x\\,e^x\\,dx=(x-1)\\,e^x+${c}`, `${y}=x-1+${c}\\,e^{-x}`]; },
    sol: k => x => x - 1 + k * Math.exp(-x), hom: k => x => k * Math.exp(-x), part: x => x - 1, hx: 0, inv: y => y + 1 },
  line: { get rows() { const y = col('y', 'y'), c = col('c', 'C'), f = col('part', 'c(x)'), d = col('part', "c'(x)"); return [`${y}'+${y}=e^{-x}`, `${col('hom', 'y_0')}=${c}\\,e^{-x}`, `${y}=${f}\\,e^{-x}`, `${d}\\,e^{-x}=e^{-x}`, `${f}=\\int dx=x+${c}`, `${y}=x\\,e^{-x}+${c}\\,e^{-x}`]; },
    sol: k => x => (x + k) * Math.exp(-x), hom: k => x => k * Math.exp(-x), part: x => x * Math.exp(-x), ax: [-1.6, 1, 1], hx: 0, inv: y => y },
  linv: { dom: [1e-3, 9], get rows() { const y = col('y', 'y'), c = col('c', 'C'), f = col('part', 'c(x)'), d = col('part', "c'(x)"); return [`${y}'+\\frac{${y}}{x}=x\\ \\ \\ (x>0)`, `${col('hom', 'y_0')}=\\frac{${c}}{x}`, `${y}=\\frac{${f}}{x}`, `\\frac{${d}}{x}=x`, `${f}=\\int x^2\\,dx=\\frac{x^3}{3}+${c}`, `${y}=\\frac{x^2}{3}+\\frac{${c}}{x}`]; },
    sol: k => x => x * x / 3 + k / x, hom: k => x => k / x, part: x => x * x / 3, ax: [-2.6, 1.6, 1], hx: 1, inv: y => y - 1 / 3 },

  homo: { dom: [1e-3, 9], get rows() { const y = col('y', 'y'), c = col('c', 'C'), z = col('z', 'z'); return [`${y}'=\\frac{x}{${y}}+\\frac{${y}}{x}\\ \\ \\ (x,${y}>0)`, `${z}=\\frac{${y}}{x}\\qquad ${y}'=${z}+x\\,${z}'`, `${z}+x\\,${z}'=\\frac{1}{${z}}+${z}`, `${z}\\,${z}'=\\frac{1}{x}`, `${z}^2=2\\ln x+${c}`, `${y}=x\\sqrt{2\\ln x+${c}}`]; },
    notes: ['A destra conta solo il rapporto y/x', 'Chiamiamo z il rapporto, quindi y = xz', 'Sostituiamo nell’equazione', 'La z si cancella: ora è separabile', 'Integriamo i due membri', 'Torniamo a y = xz'],
    sol: k => x => { const q = 2 * Math.log(x) + k; return q >= 0 ? x * Math.sqrt(q) : NaN; }, ax: [-2.6, 1.7, 0.75], hx: 1, inv: y => Math.max(0, y) ** 2 },
  bern: { get rows() { const y = col('y', 'y'), c = col('c', 'C'), z = col('z', 'z'); return [`${y}'=${y}-${y}^2`, `${z}=\\frac{1}{${y}}\\qquad ${z}'=-\\frac{${y}'}{${y}^2}`, `${z}'=-\\frac{1}{${y}}+1`, `${z}'+${z}=1`, `${z}=1+${c}\\,e^{-x}`, `${y}=\\frac{1}{1+${c}\\,e^{-x}}`]; },
    notes: ['Equazione di Bernoulli: lineare, più una potenza di y', 'Dividendo per y² conviene la nuova incognita z = 1/y', 'Dividiamo l’equazione per −y²', 'In z è lineare del primo ordine', 'Particolare 1, più l’omogenea', 'Torniamo a y. Si era persa la soluzione y = 0'],
    sol: k => x => 1 / (1 + k * Math.exp(-x)), hx: 0, inv: y => (Math.abs(y) < 0.05 ? 2.5 : 1 / y - 1) },
  affi: { get rows() { const y = col('y', 'y'), c = col('c', 'C'), z = col('z', 'z'); return [`${y}'=(x+${y})^2`, `${z}=x+${y}\\qquad ${z}'=1+${y}'`, `${z}'=1+${z}^2`, `\\int\\frac{d${z}}{1+${z}^2}=\\int dx`, `${z}=\\tan(x+${c})`, `${y}=\\tan(x+${c})-x`]; },
    notes: ['A destra x e y compaiono solo nella somma', 'Chiamiamo z la somma x + y', 'Sostituiamo: ora è separabile', 'Separiamo e integriamo', 'Ricaviamo z', 'Torniamo a y = z − x'],
    sol: k => x => (Math.abs(x + k) < Math.PI / 2 - 1e-3 ? Math.tan(x + k) - x : NaN), hx: 0, inv: y => Math.atan(y) },

  vcos: { get rows() { return varRows('\\cos x', '\\cos x', '\\sin x', '-\\sin x', '\\cos x', '+', "a'=-\\sin x\\cos x\\qquad b'=\\cos^2 x", '\\frac{x}{2}\\sin x'); },
    y1: Math.cos, y2: Math.sin, part: x => x / 2 * Math.sin(x), ax: [-2.7, 0.48, 0.42], end: 'I due ritmi coincidono: oscillazioni sempre più ampie' },
  vsec: { dom: [-Math.PI / 2 + 1e-4, Math.PI / 2 - 1e-4], get rows() { return varRows('\\frac{1}{\\cos x}', '\\cos x', '\\sin x', '-\\sin x', '\\cos x', '+', "a'=-\\tan x\\qquad b'=1", '\\cos x\\ln(\\cos x)+x\\sin x'); },
    y1: Math.cos, y2: Math.sin, part: x => Math.cos(x) * Math.log(Math.cos(x)) + x * Math.sin(x), ax: [0, 1.8, 1], end: 'Integriamo le due derivate, per x tra −π/2 e π/2' },
  vexp: { get rows() { return varRows('e^x', 'e^x', 'e^{-x}', 'e^x', 'e^{-x}', '-', "a'=\\frac{1}{2}\\qquad b'=-\\frac{1}{2}e^{2x}", '\\frac{x}{2}e^x'); },
    y1: Math.exp, y2: x => Math.exp(-x), part: x => x / 2 * Math.exp(x), end: 'Integrando esce anche −eˣ/4, che rientra in A' },
};
// Casi generali: g, h, a, b, r restano funzioni qualsiasi. Le curve sono un esempio, quindi gli assi non hanno numeri.
// legend: che cosa vogliono dire le lettere nuove · flat: soluzioni costanti, disegnate all'ultimo passaggio
const GEN = {
  genS: { at: 4, get rows() { const y = col('y', 'y'), c = col('c', 'C'); return [`${y}'=g(x)\\,h(${y})`, `\\frac{${y}'}{h(${y})}=g(x)`, `\\int\\frac{d${y}}{h(${y})}=\\int g(x)\\,dx`, `H(${y})=G(x)+${c}`, `${y}=H^{-1}(G(x)+${c})`, `h(y_0)=0\\ \\Rightarrow\\ ${y}=y_0`]; },
    legend: ["H'=\\frac{1}{h}\\qquad G'=g"],
    notes: ['Separabile: una funzione di x per una funzione di y', 'Dividiamo per h(y), dove non è zero', 'Integriamo: a sinistra in y, a destra in x', 'Due primitive e una sola costante', 'Se H si inverte, si ricava y', 'Dividendo si perdono le soluzioni costanti: gli zeri di h'],
    sol: k => x => 2 * Math.tanh(0.9 * Math.sin(1.3 * x) + k), flat: [2, -2], ax: [0, 1, 0.85], hx: 0, inv: y => Math.atanh(clamp(y / 2, -0.98, 0.98)) },
  genL: { get rows() { const y = col('y', 'y'), c = col('c', 'C'), q = col('part', 'c(x)'), d = col('part', "c'(x)"); return [`${y}'+a(x)\\,${y}=b(x)`, `${col('hom', 'y_0')}=${c}\\,e^{-A(x)}`, `${y}=${q}\\,e^{-A(x)}`, `${d}\\,e^{-A(x)}=b(x)`, `${q}=\\int b(x)\\,e^{A(x)}\\,dx+${c}`, `${y}=e^{-A(x)}\\left(${c}+\\int b(x)\\,e^{A(x)}\\,dx\\right)`]; },
    legend: ["A'(x)=a(x)"],
    sol: k => x => 0.7 * Math.sin(1.4 * x) + 0.4 + k * Math.exp(-0.5 * x), hom: k => x => k * Math.exp(-0.5 * x), part: x => 0.7 * Math.sin(1.4 * x) + 0.4, names: [-2.2, 18, 0.7, 17], hx: 0, inv: y => y - 0.4 },
  genH: { dom: [1e-3, 9], get rows() { const y = col('y', 'y'), c = col('c', 'C'), z = col('z', 'z'); return [`${y}'=g\\left(\\frac{${y}}{x}\\right)`, `${z}=\\frac{${y}}{x}\\qquad ${y}'=${z}+x\\,${z}'`, `${z}+x\\,${z}'=g(${z})`, `\\frac{${z}'}{g(${z})-${z}}=\\frac{1}{x}`, `\\int\\frac{d${z}}{g(${z})-${z}}=\\ln|x|+${c}`, `${y}=x\\,${z}(x)`]; },
    notes: ['A destra conta solo il rapporto y/x', 'Chiamiamo z il rapporto, quindi y = xz', 'Sostituiamo nell’equazione', 'Ora è separabile, in z e x', 'Integriamo i due membri', 'Torniamo a y. Dove g(z) = z ci sono anche le rette y = zx'],
    sol: k => x => { const q = 2 * Math.log(x) + k; return q >= 0 ? x * Math.sqrt(q) : NaN; }, ax: [-2.6, 1.7, 0.75], hx: 1, inv: y => Math.max(0, y) ** 2 },
  genB: { get rows() { const y = col('y', 'y'), c = col('c', 'C'), z = col('z', 'z'); return [`${y}'+a(x)\\,${y}=b(x)\\,${y}^n`, `${y}^{-n}\\,${y}'+a\\,${y}^{1-n}=b`, `${z}=${y}^{1-n}\\qquad ${z}'=(1-n)\\,${y}^{-n}\\,${y}'`, `${z}'+(1-n)\\,a\\,${z}=(1-n)\\,b`, `${z}=e^{-\\tilde{A}}\\left(${c}+\\int\\tilde{b}\\,e^{\\tilde{A}}\\,dx\\right)`, `${y}=${z}^{\\frac{1}{1-n}}`]; },
    legend: ["\\tilde{A}'=(1-n)\\,a\\qquad\\tilde{b}=(1-n)\\,b"],
    notes: ['Bernoulli: lineare, più una potenza di y (n diverso da 0 e 1)', 'Dividiamo per yⁿ', 'La potenza rimasta è la nuova incognita', 'In z è lineare del primo ordine', 'È la formula delle lineari', 'Torniamo a y. Per n > 0 c’è anche y = 0'],
    sol: k => x => 1 / (1 + k * Math.exp(-x)), hx: 0, inv: y => (Math.abs(y) < 0.05 ? 2.5 : 1 / y - 1) },
  genA: { get rows() { const y = col('y', 'y'), c = col('c', 'C'), z = col('z', 'z'); return [`${y}'=g(\\alpha x+\\beta ${y})`, `${z}=\\alpha x+\\beta ${y}\\qquad ${z}'=\\alpha+\\beta ${y}'`, `${z}'=\\alpha+\\beta\\,g(${z})`, `\\frac{${z}'}{\\alpha+\\beta\\,g(${z})}=1`, `\\int\\frac{d${z}}{\\alpha+\\beta\\,g(${z})}=x+${c}`, `${y}=\\frac{${z}(x)-\\alpha x}{\\beta}`]; },
    notes: ['A destra x e y compaiono solo in una combinazione', 'Chiamiamo z la combinazione', 'Sostituiamo: la x è sparita', 'Ora è separabile', 'Integriamo i due membri', 'Torniamo a y'],
    sol: k => x => (Math.abs(x + k) < Math.PI / 2 - 1e-3 ? Math.tan(x + k) - x : NaN), hx: 0, inv: y => Math.atan(y) },
  genV: { get rows() { const y = col('y', 'y'), a = col('part', "a'"), b = col('part', "b'"), A = col('c', 'A'), B = col('c', 'B'); return [`${y}''+p\\,${y}'+q\\,${y}=r(x)`, `${col('hom', 'y_0')}=${A}\\,y_1+${B}\\,y_2`, `${y}=${col('part', 'a(x)')}\\,y_1+${col('part', 'b(x)')}\\,y_2`,
      [`${a}\\,y_1+${b}\\,y_2=0`, `${a}\\,y_1'+${b}\\,y_2'=r(x)`], `${a}=-\\frac{y_2\\,r}{W}\\qquad ${b}=\\frac{y_1\\,r}{W}`, [`${y}=${A}\\,y_1+${B}\\,y_2+${col('part', 'y_p')}`, `${col('part', 'y_p')}=y_1\\int ${a}\\,dx+y_2\\int ${b}\\,dx`]]; },
    legend: ["W=y_1\\,y_2'-y_1'\\,y_2"], end: 'Integriamo le due derivate: una particolare più tutta l’omogenea',
    y1: x => Math.exp(-0.15 * x) * Math.cos(x), y2: x => Math.exp(-0.15 * x) * Math.sin(x), part: x => 0.9 * Math.sin(0.45 * x), names: [-1, -15, -1, 18], ax: [-2.7, 0.55, 0.9] },
};
for (const k in GEN) EQ[k] = Object.assign(GEN[k], { gen: true });
const LIN = ['Lineare: y e y′ compaiono solo al primo grado', 'Prima l’omogenea, cioè con 0 a destra: è separabile', 'Facciamo variare la costante: al posto di C una funzione', 'Sostituiamo: i termini con c(x) si cancellano', 'Ricaviamo c′(x) e integriamo', 'Una soluzione particolare più tutte quelle dell’omogenea'];
const VAR = ['Lineare del secondo ordine, con un termine noto', 'Prima l’omogenea, cioè con 0 a destra', 'Le due costanti diventano funzioni', 'Due condizioni: la prima la scegliamo noi, la seconda è l’equazione', 'È un sistema lineare in a′ e b′'];
for (const k of ['genL', 'linx', 'line', 'linv']) EQ[k].notes = LIN;
for (const k of ['genV', 'vcos', 'vsec', 'vexp']) { const e = EQ[k]; e.notes = [...VAR, e.end]; e.hx = 0; e.two = true; }
// Variazione delle costanti: r termine noto, u e v soluzioni dell'omogenea, du e dv le loro derivate (sg: segno davanti a dv).
function varRows(r, u, v, du, dv, sg, ab, yp) {
  const y = col('y', 'y'), a = col('part', "a'"), b = col('part', "b'"), A = col('c', 'A'), B = col('c', 'B');
  return [`${y}''${u === 'e^x' ? '-' : '+'}${y}=${r}`, `${col('hom', 'y_0')}=${A}\\,${u}+${B}\\,${v}`, `${y}=${col('part', 'a(x)')}\\,${u}+${col('part', 'b(x)')}\\,${v}`,
    [`${a}\\,${u}+${b}\\,${v}=0`, `${du[0] === '-' ? '-' : ''}${a}\\,${du.replace('-', '')}${sg}${b}\\,${dv}=${r}`], ab.replace(/a'/, a).replace(/b'/, b), `${y}=${A}\\,${u}+${B}\\,${v}+${col('part', yp)}`];
}

// Secondo ordine omogenea y″ + p y′ + q y = 0: i passaggi dipendono dal segno di Δ.
const num = (v, d = 2) => String(Number(Math.abs(v).toFixed(d))).replace('.', '{,}');
const sig = (v, d) => (v < 0 && num(v, d) !== '0' ? '-' : '') + num(v, d);
const term = (v, s) => (zero(v) ? '' : `${v < 0 ? '-' : '+'}${zero(Math.abs(v) - 1) && s ? '' : num(v)}${s}`);
// Esponenziale e^{kx} con coefficiente numerico, vuoto se k = 0.
const ex = k => (num(k) === '0' ? '' : `e^{${k < 0 ? '-' : ''}${num(k) === '1' ? '' : num(k)}x}`);
function roots(p) {
  const D = p.p * p.p - 4 * p.q, m = -p.p / 2, h = Math.sqrt(Math.abs(D)) / 2;
  return zero(D) ? { D: 0, k: 'one', m } : D > 0 ? { D, k: 'two', m, l1: m + h, l2: m - h } : { D, k: 'osc', m, w: h };
}
function ord2(p) {
  const r = roots(p), y = col('y', 'y'), l = col('z', '\\lambda'), A = col('c', 'A'), B = col('c', 'B'), tidy = v => Math.abs(v * 10 - Math.round(v * 10)) < 1e-6, eq = v => (Math.abs(v * 100 - Math.round(v * 100)) < 1e-6 ? '=' : '\\approx ');
  // β con molti decimali resta una lettera: il valore è già scritto nel passaggio prima.
  const w = !r.w ? '' : !tidy(r.w) ? '\\beta ' : num(r.w) === '1' ? '' : num(r.w);
  const bx = r.k === 'osc' ? `\\beta=\\frac{\\sqrt{-\\Delta}}{2}${eq(r.w)}${num(r.w)}` : '';
  const by = { two: [`${A}\\,${ex(r.l1)}`, `${B}\\,${ex(r.l2)}`], one: [`(${A}+${B}\\,x)\\,${ex(r.m)}`], osc: [] }[r.k];
  return {
    two: true, hx: 0, notes: ['Lineare, a coefficienti costanti', 'Proviamo un esponenziale: ogni derivata moltiplica per λ', 'Sostituiamo e semplifichiamo l’esponenziale', 'Conta il segno di Δ',
      { two: 'Due valori: due esponenziali diversi', one: 'Un solo valore: l’altra soluzione è x per l’esponenziale', osc: 'Nessun valore reale: servono seno e coseno' }[r.k], 'Combinazione di due soluzioni, con due costanti'],
    rows: [`${y}''${term(p.p, `${y}'`)}${term(p.q, y)}=0`, `${y}=e^{${l}x}`, `${l}^2${term(p.p, l)}${term(p.q, '')}=0`, `\\Delta=p^2-4q=${sig(r.D)}`,
      { two: `${l}_1${eq(r.l1)}${sig(r.l1)}\\qquad ${l}_2${eq(r.l2)}${sig(r.l2)}`, one: `${l}=-\\frac{p}{2}=${sig(r.m)}`, osc: [`\\alpha=-\\frac{p}{2}=${sig(r.m)}`, bx] }[r.k],
      r.k === 'osc' ? `${y}=${ex(r.m)}${num(r.m) === '0' ? '' : '\\,('}${A}\\cos ${w}x+${B}\\sin ${w}x${num(r.m) === '0' ? '' : ')'}` : `${y}=${by.join('+')}`],
    y1: r.k === 'osc' ? x => Math.exp(r.m * x) * Math.cos(r.w * x) : x => Math.exp((r.k === 'one' ? r.m : r.l1) * x),
    y2: r.k === 'osc' ? x => Math.exp(r.m * x) * Math.sin(r.w * x) : r.k === 'one' ? x => x * Math.exp(r.m * x) : x => Math.exp(r.l2 * x),
    ax: [-2.4, 1, 1], kind: r.k,
  };
}

// Caso generale del secondo ordine: p e q restano lettere, i cursori scelgono quale dei tre casi vale.
function ord2gen(p) {
  const E = ord2(p), y = col('y', 'y'), l = col('z', '\\lambda'), A = col('c', 'A'), B = col('c', 'B'), on = k => E.kind === k;
  return { ...E, gen: true, legend: [`p=${sig(p.p)}\\qquad q=${sig(p.q)}\\qquad\\Delta=${sig(roots(p).D)}`],
    notes: [...E.notes.slice(0, 4), 'La formula delle equazioni di secondo grado', { two: 'Ora Δ > 0: due esponenziali', one: 'Ora Δ = 0: un esponenziale, e lo stesso moltiplicato per x', osc: 'Ora Δ < 0: α = −p/2 e β = √(−Δ)/2' }[E.kind]],
    rows: [`${y}''+p\\,${y}'+q\\,${y}=0`, `${y}=e^{${l}x}`, `${l}^2+p\\,${l}+q=0`, '\\Delta=p^2-4q', `${l}=\\frac{-p\\pm\\sqrt{\\Delta}}{2}`,
      [{ src: `\\Delta>0:\\ \\ ${y}=${A}\\,e^{${l}_1x}+${B}\\,e^{${l}_2x}`, on: on('two') }, { src: `\\Delta=0:\\ \\ ${y}=(${A}+${B}\\,x)\\,e^{${l}x}`, on: on('one') }, { src: `\\Delta<0:\\ \\ ${y}=e^{\\alpha x}(${A}\\cos\\beta x+${B}\\sin\\beta x)`, on: on('osc') }]] };
}

const PICK = { sep: 'eqS', lin: 'eqL', sub: 'eqU', ord2: 'eqO', var: 'eqV' };
const START = { sep: 'genS', lin: 'genL', sub: 'genH', ord2: 'genO', var: 'genV' };
const idOf = p => p[PICK[p.scene]];
const eqOf = p => (p.scene === 'ord2' ? (p.eqO === 'genO' ? ord2gen(p) : ord2(p)) : EQ[idOf(p)]);
const solOf = (E, p) => (E.two ? x => p.A * E.y1(x) + p.B * E.y2(x) + (E.part?.(x) ?? 0) : E.sol(p.C));
const homOf = (E, p) => (E.two ? x => p.A * E.y1(x) + p.B * E.y2(x) : E.hom?.(p.C));
const mapOf = E => { const [o, kx, ky] = E.ax ?? [0, 1, 1]; return { o, kx, ky, X: x => o + kx * x, Y: y => ky * y, x: X => (X - o) / kx, y: Y => Y / ky }; };

/* ---------------- Disegno ---------------- */

// Grafico di f nel riquadro: si spezza dove non è definita, esce o salta.
function plot(P, m, E, f, o, g = 1) {
  if (g <= 0.002) return;
  const [d0, d1] = E.dom ?? [-99, 99], a = Math.max(d0, m.x(WIN.x0)), b = Math.min(d1, m.x(WIN.x1)), n = 420, end = a + (b - a) * g;
  let run = [], last = null;
  const flush = () => { if (run.length > 1) P.line(run, o); run = []; };
  const lim = Y => (Y > WIN.y1 ? WIN.y1 : WIN.y0);
  for (let i = 0; i <= n; i++) {
    const x = a + (end - a) * i / n, y = f(x), q = Number.isFinite(y) ? [m.X(x), m.Y(y)] : null, ok = q && q[1] <= WIN.y1 && q[1] >= WIN.y0;
    const cross = q && last && ok !== last.ok && Math.abs(q[1] - last.q[1]) < 3;
    const edge = (u, v) => { const L = lim(u.ok ? v.q[1] : u.q[1]), k = (L - u.q[1]) / (v.q[1] - u.q[1] || 1); return [u.q[0] + (v.q[0] - u.q[0]) * k, L]; };
    const now = q && { q, ok };
    if (cross) run.push(edge(last, now));
    if (ok) run.push(q); else flush();
    last = now;
  }
  flush();
}

function frame(P, m, E) {
  const M = P.M, o = { color: M.text, width: 1.3, alpha: 0.6 }, k = 5 / P.cam.scale, x0 = m.X(Math.max(E.dom?.[0] > -0.5 ? 0 : -99, m.x(WIN.x0)));
  P.line([[x0, 0], [WIN.x1 + 0.1, 0]], o); P.line([[m.o, WIN.y0], [m.o, WIN.y1 + 0.1]], o);
  const every = kk => (kk >= 0.8 ? 1 : 2), sx = every(m.kx), sy = every(m.ky);
  for (let x = Math.ceil(m.x(WIN.x0) / sx) * sx; m.X(x) < WIN.x1 - 0.1; x += sx) if (!E.gen && x && m.X(x) >= x0) { P.line([[m.X(x), -k], [m.X(x), k]], o); lab(P, m.X(x), 0, String(x), M.muted, 0, 16, { size: 12 }); }
  for (let y = Math.ceil(m.y(WIN.y0) / sy) * sy; m.Y(y) < WIN.y1 - 0.1; y += sy) if (!E.gen && y) { P.line([[m.o - k, m.Y(y)], [m.o + k, m.Y(y)]], o); lab(P, m.o, m.Y(y), String(y), M.muted, -10, 0, { size: 12, align: 'right' }); }
  lab(P, WIN.x1 + 0.1, 0, 'x', M.text, 10, 0, { size: 15 }); lab(P, m.o, WIN.y1 + 0.1, 'y', M.vec[K.y], 0, -12, { size: 15 });
}

function curves(P, S, p, ui, E, id) {
  const M = P.M, m = mapOf(E), k = Math.round(p.k), at = E.at ?? STEPS, done = k >= at, cy = M.vec[K.y], ch = M.vec[K.hom], cp = M.vec[K.part];
  frame(P, m, E);
  const q = { ...p }; [q.C, q.A, q.B] = S.smooth('c:' + id, [p.C, p.A, p.B], 0.08, !!ui.active);
  const f = solOf(E, q);
  if (!done) plot(P, m, E, f, { color: M.muted, width: 2, dash: [6, 7], alpha: 0.75 }, S.grow('goal:' + id, 0.9));
  // Omogenea: le sue curve compaiono appena è risolta.
  if (E.hom || E.part) {
    const g = k >= 1 ? S.grow('hom:' + id, 0.9) : 0, h = homOf(E, q);
    if (!done && k >= 1 && E.hom) for (const c of [-2, -1, 1, 2]) plot(P, m, E, E.hom(c), { color: ch, width: 1.3, alpha: 0.35 }, g);
    if (k >= 1) plot(P, m, E, h, { color: ch, width: 2.6, alpha: done ? 0.55 : 0.95 }, g);
    if (done) plot(P, m, E, E.part, { color: cp, width: 2.6, dash: [8, 6], alpha: 0.95 }, S.grow('part:' + id, 0.8, 0.2));
  }
  if (p.scene === 'ord2' && k >= 4) for (const y of [E.y1, E.y2]) plot(P, m, E, y, { color: M.vec[K.z], width: 1.8, dash: [5, 6], alpha: done ? 0.45 : 0.95 }, S.grow('base', 0.8));
  if (done) {
    if (!E.two) for (const c of [-2, -1.5, -1, -0.5, 0, 0.5, 1, 1.5, 2]) plot(P, m, E, E.sol(c), { color: cy, width: 1.3, alpha: 0.28 }, S.grow('fam:' + id, 0.9, 0.7));
    plot(P, m, E, f, { color: cy, width: 3.8 }, S.grow('sol:' + id, 1, 0.3));
  }
  // Nel caso generale le curve si chiamano per nome: y₀ e y_p, come nei passaggi.
  if (E.gen && done && E.part) {
    const g = S.grow('names:' + id, 0.5, 0.9), at = (h, X, s, c, dy) => { const v = m.Y(h(m.x(X))); if (v < WIN.y1 - 0.1 && v > WIN.y0 + 0.1) lab(P, X, v, s, c, 0, dy, { size: 16, alpha: g }); };
    const [a, da, b, db] = E.names;
    at(E.part, a, 'y_p', cp, da); at(homOf(E, q), b, 'y_0', ch, db);
  }
  if (E.flat && k >= STEPS) for (const c of E.flat) P.line([[WIN.x0, m.Y(c)], [WIN.x1, m.Y(c)]], { color: cy, width: 3, dash: [9, 6], alpha: S.grow('flat', 0.7) });
  if (p.aim) { const X = m.X(p.ax), Y = m.Y(p.ay); P.circle(X, Y, 11, { stroke: M.text, width: 2 }); P.circle(X, Y, 3, { fill: M.text }); lab(P, X, Y, 'P', M.text, 20, -14, { size: 17 }); }
  const y = solOf(E, p)(E.hx);
  if (Number.isFinite(y) && m.Y(y) <= WIN.y1 && m.Y(y) >= WIN.y0) P.handle(m.X(E.hx), m.Y(y), ui.active === 'c');
}

// Colonna dei passaggi: sotto i cursori oppure accanto, dove le formule restano più grandi.
let memo = { t: -1e9, v: null };
function dock() {
  const now = performance.now();
  if (now - memo.t > 150) { const r = document.getElementById('keyParams')?.getBoundingClientRect(); memo = { t: now, v: r && r.height && r.left < innerWidth * 0.4 ? r : null }; }
  return memo.v;
}
const upOf = () => (guided() ? 0 : 82);
function column(P, S, p, E, id, snap) {
  const M = P.M, pad = P.cam.padFn?.() ?? { top: 16, left: 16, right: 16, bottom: 16 }, k = Math.round(p.k), size = 20, gap = id === 'genO' ? 12 : 17;
  const end = P.S(WIN.x0, 0)[0] - 26, bottom = P.cam.h - pad.bottom - upOf() - 92, D = snap ? null : dock();
  // L'ingombro si calcola su tutti i passaggi: aggiungendone uno gli altri non si spostano.
  const rows = E.rows.flatMap((r, i) => [r].flat().map(q => { const src = q.src ?? q; return { src, i, on: q.on, B: texBox(P, src, size) }; }));
  const tall = rows.reduce((s, r) => s + r.B.bot - r.B.top + gap, -gap), wide = Math.max(...rows.map(r => r.B.w));
  const fit = (x, top) => ({ x, top, f: Math.max(0.3, Math.min(1, (bottom - top) / tall, (end - x) / wide)) });
  const under = fit(pad.left + 12, Math.max(pad.top, D?.bottom ?? 0) + 16), side = D && fit(D.right + 20, pad.top + 34);
  const { x, top, f } = side && side.f > under.f + 0.04 ? side : under;
  let y = top + Math.max(0, Math.min(26, (bottom - top - tall * f) / 2));
  const hit = [];
  let cue = null;
  for (const r of rows) {
    const h = (r.B.bot - r.B.top) * f;
    if (r.i <= k) hit.push({ i: r.i, y: y + h / 2 }); else cue ??= { x, y: y + Math.min(h / 2, 14) };
    if (r.i <= k) {
      const g = r.i ? S.grow(`row:${id}:${r.i}`, 0.5) : 1;
      tex(P, x + (1 - g) * -10, y - r.B.top * f, r.src, { size: size * f, color: M.text, align: 'left', halo: M.bg, alpha: g * (r.on === false ? 0.38 : r.i === k || r.i === 0 ? 1 : 0.62) });
    }
    y += h + gap * f;
  }
  if (snap) return;
  // Tre puntini al posto del passaggio che manca: respirano piano per dire che si toccano.
  if (cue) {
    const g = S.grow(`cue:${id}:${k}`, 0.5, 0.35), now = performance.now() / 1000;
    for (let i = 0; i < 3; i++) P.circle(...P.cam.toWorld(cue.x + 8 + i * 15, cue.y), 3.6, { fill: M.sel, alpha: g * (reducedMotion() ? 0.85 : 0.62 + 0.33 * Math.sin(now * 3 - i * 0.7)) });
  }
  COL = { p, hit, cue, x0: x - 14, x1: Math.min(end, x + Math.max(wide * f, 150)), y0: top - 16, y1: (cue ? cue.y : hit[hit.length - 1].y) + 30 };
}

// Tocco sulla colonna: una riga già scritta riporta a quel passaggio; l'ultima, i puntini o lo spazio sotto scrivono il prossimo.
let COL = null, scene = null;
function pick(x, y) {
  if (!COL || x < COL.x0 || x > COL.x1 || y < COL.y0 || y > COL.y1) return null;
  const k = Math.round(COL.p.k), at = COL.hit.reduce((b, r) => (Math.abs(r.y - y) < Math.abs(b.y - y) ? r : b));
  const next = COL.cue && Math.abs(COL.cue.y - y) <= Math.abs(at.y - y);
  return next || at.i === k ? Math.min(STEPS, k + 1) : at.i;
}
const onCue = (x, y) => !!COL?.cue && Math.abs(x - COL.cue.x - 23) < 46 && Math.abs(y - COL.cue.y) < 24;

/* ---------------- Dimostrazioni ---------------- */

function derivations() {
  const y = col('y', 'y'), c = col('part', 'c'), l = col('z', '\\lambda'), a = col('part', 'a'), b = col('part', 'b');
  return [
    { id: 'sep', on: ['sep'], title: 'Perché si possono separare', result: '\\int\\dfrac{dy}{h(y)}=\\int g(x)\\,dx', steps: [
      { tex: `${y}'=g(x)\\,h(${y})`, note: 'Il membro destro è un prodotto: g dipende da x, h da y' },
      { tex: `\\frac{${y}'(x)}{h(${y}(x))}=g(x)`, note: 'Dove h(y) non è zero possiamo dividere' },
      { tex: `H(${y}(x))'=\\frac{${y}'(x)}{h(${y}(x))}`, note: 'Sia H una primitiva di 1/h: è la derivata di una funzione composta' },
      { tex: `H(${y}(x))=G(x)+C`, note: 'Le due funzioni hanno la stessa derivata: differiscono per una costante' },
      { box: `H(${y})=G(x)+C`, note: 'Scrivere dy e dx separati è un modo rapido di dire questo. Gli zeri di h danno le soluzioni costanti' },
    ] },
    { id: 'lin', on: ['lin'], title: 'La formula delle lineari', result: 'y=e^{-A}\\left(C+\\int b\\,e^{A}\\,dx\\right)', steps: [
      { tex: `${y}'+a(x)\\,${y}=b(x)`, note: 'Chiamiamo A una primitiva di a' },
      { tex: 'y_0=C\\,e^{-A(x)}', note: 'L’omogenea è separabile' },
      { tex: `${y}=${c}(x)\\,e^{-A}`, note: 'Facciamo variare la costante' },
      { tex: `${y}'=${c}'e^{-A}-a\\,${y}`, note: 'Derivata del prodotto: nel secondo termine si riconosce y' },
      { tex: `${c}'e^{-A}-a\\,${y}+a\\,${y}=b`, note: 'Sostituiamo: i due termini con y si cancellano sempre' },
      { tex: `${c}'=b\\,e^{A}`, note: 'Resta solo un integrale' },
      { box: `${y}=e^{-A}\\left(C+\\int b\\,e^{A}\\,dx\\right)`, note: 'Soluzione dell’omogenea più una particolare' },
    ] },
    { id: 'one', on: ['ord2'], title: 'Perché con Δ = 0 compare x', result: 'y_2=x\\,e^{\\lambda x}', steps: [
      { tex: `${y}=x\\,e^{${l}x}`, note: 'Con Δ = 0 c’è un solo λ. Proviamo a moltiplicare per x' },
      { tex: `${y}'=(1+${l}x)\\,e^{${l}x}`, note: 'Deriviamo il prodotto' },
      { tex: `${y}''=(2${l}+${l}^2x)\\,e^{${l}x}`, note: 'Deriviamo ancora' },
      { tex: `x\\,(${l}^2+p${l}+q)+(2${l}+p)`, note: 'Sostituiamo in y″ + py′ + qy e raccogliamo l’esponenziale: resta questo fattore' },
      { tex: `x\\cdot0+0=0`, note: 'La prima parentesi è zero perché λ è soluzione, la seconda perché λ = −p/2' },
      { box: `${y}=(A+B\\,x)\\,e^{${l}x}`, note: 'La somma fa zero: è la seconda soluzione che mancava' },
    ] },
    { id: 'osc', on: ['ord2'], title: 'Perché con Δ < 0 si oscilla', result: "u''=-\\beta^2u", steps: [
      { tex: `${y}=e^{\\alpha x}\\,u(x)`, note: 'Togliamo una parte esponenziale, con α = −p/2: resta da trovare u' },
      { tex: `u''+(2\\alpha+p)\\,u'+k\\,u=0`, note: 'Sostituiamo e dividiamo per l’esponenziale; k sta per α² + pα + q' },
      { tex: `u''+\\left(q-\\frac{p^2}{4}\\right)u=0`, note: 'Con α = −p/2 il termine con u′ sparisce' },
      { tex: `u''=-\\beta^2u`, note: 'La parentesi è −Δ/4: se Δ < 0 è positiva e la chiamiamo β²' },
      { tex: 'u=A\\cos\\beta x+B\\sin\\beta x', note: 'Seno e coseno sono le funzioni la cui derivata seconda cambia segno' },
      { box: `${y}=e^{\\alpha x}(A\\cos\\beta x+B\\sin\\beta x)`, note: 'α decide se cresce o si spegne, β quanto oscilla in fretta' },
    ] },
    { id: 'var', on: ['var'], title: 'Da dove vengono le due condizioni', result: "a'y_1'+b'y_2'=r(x)", steps: [
      { tex: `${y}=${a}\\,y_1+${b}\\,y_2`, note: 'Una sola incognita y, ma due funzioni da scegliere: una condizione è libera' },
      { tex: `${y}'=${a}\\,y_1'+${b}\\,y_2'+(${a}'y_1+${b}'y_2)`, note: 'Deriviamo' },
      { tex: `${a}'y_1+${b}'y_2=0`, note: 'Scegliamo che la parentesi sia zero: così non compaiono derivate seconde di a e b' },
      { tex: `${y}''=${a}\\,y_1''+${b}\\,y_2''+${a}'y_1'+${b}'y_2'`, note: 'Deriviamo ancora' },
      { tex: `${a}'y_1'+${b}'y_2'=r(x)`, note: 'Nell’equazione i termini con a e b si cancellano: y₁ e y₂ risolvono l’omogenea' },
      { box: `${a}'y_1'+${b}'y_2'=r(x)`, note: 'Con la condizione scelta è un sistema lineare in a′ e b′: poi si integra' },
    ] },
  ];
}

/* ---------------- Esperimento ---------------- */

const HINT = {
  sep: ['C', K.c, 'ogni valore dà una soluzione diversa'], lin: ['C', K.c, 'l’omogenea si somma alla particolare'],
  sub: ['z', K.z, 'la nuova incognita rende l’equazione più semplice'], ord2: ['\\Delta', K.z, 'il suo segno decide la forma delle soluzioni'], var: ['A,\\ B', K.c, 'costanti nell’omogenea, funzioni nel metodo'],
};
const one = p => p.scene !== 'ord2' && p.scene !== 'var';
const pr = (label, scene, eq, values) => ({ label, values: { scene, ...(eq ? { [PICK[scene]]: eq } : {}), ...values } });

export default {
  id: 'odemeth',
  title: 'Metodi per le equazioni differenziali',
  subtitle: 'Riconoscere il tipo e risolverla: separabili, lineari, sostituzioni, secondo ordine e variazione delle costanti',
  noSim: true,
  keepPanels: ['formulas'],

  params: [
    { key: 'scene', type: 'select', label: 'Situazione', value: 'sep', refit: true, options: [
      { value: 'sep', label: 'Separabili' }, { value: 'lin', label: 'Lineari del primo ordine' }, { value: 'sub', label: 'Sostituzioni' },
      { value: 'ord2', label: 'Lineari del secondo ordine' }, { value: 'var', label: 'Variazione delle costanti' },
    ] },
    // Le equazioni si scelgono dai casi del menu in alto: gen… è il caso generale.
    { key: 'eqS', hidden: true, value: 'genS' },
    { key: 'eqL', hidden: true, value: 'genL' },
    { key: 'eqU', hidden: true, value: 'genH' },
    { key: 'eqO', hidden: true, value: 'genO' },
    { key: 'eqV', hidden: true, value: 'genV' },
    { key: 'k', hidden: true, value: 0 },
    { key: 'p', showIf: p => p.scene === 'ord2', label: 'Coefficiente p', short: 'p', unit: '', min: -1, max: 3, step: 0.1, value: 3, quick: true, snap: [0], snapR: 0.08 },
    { key: 'q', showIf: p => p.scene === 'ord2', label: 'Coefficiente q', short: 'q', unit: '', min: -2, max: 6, step: 0.05, value: 2, quick: true, snap: p => [0, p.p * p.p / 4], snapR: 0.1 },
    { key: 'C', showIf: one, label: 'Costante C', short: 'C', unit: '', min: -2.5, max: 2.5, step: 0.05, value: 1, quick: true, snap: [0], snapR: 0.08 },
    { key: 'A', showIf: p => !one(p), label: 'Costante A', short: 'A', unit: '', min: -2, max: 2, step: 0.05, value: 1, quick: true, snap: [0], snapR: 0.06 },
    { key: 'B', showIf: p => !one(p), label: 'Costante B', short: 'B', unit: '', min: -2, max: 2, step: 0.05, value: 1, quick: true, snap: [0], snapR: 0.06 },
    { key: 'aim', hidden: true, value: false },
    { key: 'ax', hidden: true, value: 1 },
    { key: 'ay', hidden: true, value: 1 },
  ],

  presets: [
    pr('Caso generale', 'sep', 'genS', { k: 0, C: 0.3 }),
    pr('Esempio: $y\'=-xy$', 'sep', 'gauss', { k: 0, C: 1.5 }),
    pr('Esempio: $y\'=-x/y$', 'sep', 'circ', { k: 0, C: 2 }),
    pr('Esempio: $y\'=1+y^2$', 'sep', 'tan', { k: 0, C: 0 }),
    pr('Caso generale', 'lin', 'genL', { k: 0, C: 1 }),
    pr('Esempio: $y\'+y=x$', 'lin', 'linx', { k: 0, C: 1 }),
    pr('Esempio: $y\'+y=e^{-x}$', 'lin', 'line', { k: 0, C: 0.5 }),
    pr('Esempio: $y\'+y/x=x$', 'lin', 'linv', { k: 0, C: 0.5 }),
    pr('Caso generale: $g(y/x)$', 'sub', 'genH', { k: 0, C: 1 }),
    pr('Caso generale: Bernoulli', 'sub', 'genB', { k: 0, C: 1.5 }),
    pr('Caso generale: $g(\\alpha x+\\beta y)$', 'sub', 'genA', { k: 0, C: 0.5 }),
    pr('Esempio: $y\'=x/y+y/x$', 'sub', 'homo', { k: 0, C: 1 }),
    pr('Esempio: $y\'=y-y^2$', 'sub', 'bern', { k: 0, C: 1.5 }),
    pr('Esempio: $y\'=(x+y)^2$', 'sub', 'affi', { k: 0, C: 0.5 }),
    pr('Caso generale', 'ord2', 'genO', { k: 0, p: 3, q: 2, A: 2, B: -1 }),
    pr('$\\Delta>0$: $y\'\'+3y\'+2y=0$', 'ord2', 'num', { k: 0, p: 3, q: 2, A: 2, B: -1 }),
    pr('$\\Delta=0$: $y\'\'+2y\'+y=0$', 'ord2', 'num', { k: 0, p: 2, q: 1, A: 1, B: 1.5 }),
    pr('$\\Delta<0$: $y\'\'+0{,}6y\'+5y=0$', 'ord2', 'num', { k: 0, p: 0.6, q: 5, A: 1.5, B: 0 }),
    pr('$p=0$: $y\'\'+4y=0$', 'ord2', 'num', { k: 0, p: 0, q: 4, A: 1, B: 1 }),
    pr('$q<0$: $y\'\'-y=0$', 'ord2', 'num', { k: 0, p: 0, q: -1, A: 0.5, B: 1 }),
    pr('Caso generale', 'var', 'genV', { k: 0, A: 1, B: 0.5 }),
    pr('Esempio: $y\'\'+y=\\cos x$', 'var', 'vcos', { k: 0, A: 1, B: 0 }),
    pr('Esempio: $y\'\'+y=1/\\cos x$', 'var', 'vsec', { k: 0, A: 0.5, B: 0.5 }),
    pr('Esempio: $y\'\'-y=e^x$', 'var', 'vexp', { k: 0, A: -0.5, B: 0.5 }),
  ],

  // Metà sinistra per i passaggi. Fuori dalla lezione in basso non c'è la didascalia: più aria sotto, per la condizione.
  view: p => ({ xmin: p.scene !== 'ord2' ? -9.2 : p.eqO === 'genO' ? -11.2 : guided() ? -10.4 : -9.2, xmax: 3.5, ymin: guided() ? -3.1 : -3.5, ymax: 3.3 }),

  // Cambiando situazione dal menu si riparte dal caso generale, dal primo passaggio.
  init(p) {
    if (!guided()) {
      p.aim = false;
      if (scene && scene !== p.scene) { p[PICK[p.scene]] = START[p.scene]; p.k = 0; }
      scene = p.scene;
    }
    return { t: 0 };
  },
  step() {},
  sample: () => ({ t: 0 }),
  graphs: [],

  drawBackground(ctx, cam, colors) {
    const M = palette(colors);
    ctx.fillStyle = M.bg; ctx.fillRect(0, 0, cam.w, cam.h);
    drawPlaneGrid(ctx, cam, M);
  },

  handles(s, p) {
    const E = eqOf(p), m = mapOf(E), y = m.Y(solOf(E, p)(E.hx));
    return Number.isFinite(y) && y <= WIN.y1 && y >= WIN.y0 ? [{ id: 'c', x: m.X(E.hx), y, r: 34 }] : [];
  },
  // La maniglia sta sulla curva: alzandola si cambia la costante.
  drag(id, wx, wy, p) {
    const E = eqOf(p), y = mapOf(E).y(clamp(wy, WIN.y0, WIN.y1)), r = v => Math.round(v * 20) / 20;
    if (E.two) p.A = clamp(r(y - (solOf(E, p)(0) - p.A)), -2, 2); else p.C = clamp(r(E.inv(y)), -2.5, 2.5);
  },

  // La Pencil sulle formule scrive, per annotarle: avanza solo se tocca i puntini.
  pointerDown({ sx, sy, api, pen }) {
    if (pick(sx, sy) == null || (pen && !onCue(sx, sy))) return null;
    let still = true;
    return {
      move: q => { if (Math.hypot(q.sx - sx, q.sy - sy) > 10) still = false; },
      up: q => {
        const k = still && !q.cancelled ? pick(sx, sy) : null;
        if (k == null || k === Math.round(COL.p.k)) return;
        COL.p.k = k; api.reset(); api.refresh();
      },
    };
  },
  cursorAt: ({ sx, sy }) => (pick(sx, sy) != null ? 'pointer' : null),

  mount() { stage.reset(); COL = scene = null; },

  draw(P, s, p, ui = {}) {
    const S = stage.begin(P, ui), E = eqOf(p), id = idOf(p);
    curves(P, S, p, ui, E, id);
    if (ui.deriving) { COL = null; return; }
    column(P, S, p, E, id, !!ui.snapshot);
    if (!guided()) { const [q, c, txt] = Math.round(p.k) < STEPS ? ['\\cdots', 'sel', 'tocca per scrivere il passaggio dopo, o una riga per tornarci'] : E.gen ? ['y', K.y, 'le curve sono un esempio, il metodo vale per tutte'] : HINT[p.scene]; sceneStrip(P, S, [], [hint(P, q, P.M.vec[c] ?? P.M[c] ?? P.M.text, txt)]); }
  },

  // In basso si legge che cosa fa il passaggio appena scritto.
  regime(s, p) {
    const E = eqOf(p), k = Math.round(p.k), done = k >= (E.at ?? STEPS);
    return { key: `${idOf(p)}${E.kind ?? ''}${k}`, color: done ? 'vel' : undefined, title: T(E.notes[k]), up: upOf() };
  },

  formulas(s, p) {
    const c = C(K.c, 'C'), id = idOf(p), L = eqOf(p).legend;
    // Caso generale: la forma è già nei passaggi, qui si spiegano solo le lettere nuove.
    if (eqOf(p).gen) return [{ h: 'Caso generale' }, ...(L ?? []).map(tex => ({ key: true, tex }))];
    const G = { sep: ['Separabile', "y'=g(x)\\,h(y)"], lin: ['Lineare del primo ordine', "y'+a(x)\\,y=b(x)"], ord2: ['Omogenea del secondo ordine', "y''+p\\,y'+q\\,y=0"], var: ['Completa del secondo ordine', "y''+p\\,y'+q\\,y=r(x)"],
      sub: { homo: ['Omogenea nel rapporto', "y'=g\\left(\\dfrac{y}{x}\\right)"], bern: ['Bernoulli', "y'+a(x)\\,y=b(x)\\,y^n"], affi: ['Funzione di una somma', "y'=g(\\alpha x+\\beta y)"] }[id] }[p.scene];
    const E = eqOf(p), y = solOf(E, p)(E.hx), k = Math.round(p.k), done = k >= (E.at ?? STEPS);
    return [
      { h: G[0] }, { key: true, tex: G[1] },
      done && Number.isFinite(y) && { h: 'La curva scelta' }, done && Number.isFinite(y) && { key: true, tex: `y(${E.hx})=${sig(y)}${E.two ? '' : `\\ \\Rightarrow\\ ${c}=${sig(p.C)}`}` },
    ].filter(Boolean);
  },

  derivation(p) { const all = derivations(), own = all.filter(d => d.on.includes(p.scene)); return own.length ? own : all; },

  lesson: {
    base: {},
    steps: [
      { title: 'Il metodo: separare', set: { scene: 'sep', eqS: 'genS', k: 0, C: 0.3 }, derive: 'sep',
        say: 'In un’equazione differenziale si conosce un legame tra una funzione e la sua derivata, e si cerca la funzione $[vel y(x)]$. Il caso più semplice: il membro destro è una funzione di $x$ per una di $y$, qualunque siano.',
        goal: { ask: 'Prova tu: tocca i puntini sotto l’equazione e svolgi i passaggi, fino all’ultimo.', only: ['k'], test: p => Math.round(p.k) >= 5,
          ok: 'Le $y$ da una parte, le $x$ dall’altra, poi due integrali. Le soluzioni sono infinite, una per ogni $[acc C]$, più quelle costanti.' } },
      { title: 'Un esempio', set: { scene: 'sep', eqS: 'gauss', k: 0, C: 1 },
        say: 'Applichiamolo a $y\' = -x\\,y$. Qui $g(x) = -x$ e $h(y) = y$: il resto è lo stesso percorso.',
        goal: { ask: 'Prova tu: tocca i puntini e arriva alla soluzione.', only: ['k'], test: p => Math.round(p.k) >= 5,
          ok: 'Questa volta gli integrali si calcolano. Lo zero di $h$ è $y = 0$, e si ritrova con $[acc C] = 0$.' } },
      { title: 'Scegliere una curva', set: { scene: 'sep', eqS: 'gauss', k: 5, C: 0.5, aim: true, ax: 1, ay: 1.5 * Math.exp(-0.5) },
        say: 'Per avere una sola soluzione serve un dato in più, per esempio un punto da cui passare.',
        goal: { ask: 'Prova tu: trova la soluzione che passa per $P$.', only: ['C'], test: p => Math.abs(p.C - 1.5) < 0.13,
          ok: 'È $[acc C] = 1{,}5$. Equazione più condizione iniziale: si chiama problema di Cauchy.' } },
      { title: 'Fin dove vale una soluzione', set: { scene: 'sep', eqS: 'circ', k: 5, C: 1.2 },
        say: 'Con lo stesso metodo $y\' = -\\frac{x}{y}$ dà circonferenze. Ogni soluzione però è solo metà cerchio, e finisce dove $y = 0$: lì l’equazione divide per zero.',
        goal: { ask: 'Prova tu: scegli una soluzione sotto l’asse $x$.', only: ['C'], test: p => p.C <= -0.3,
          ok: 'Il segno di $y$ non cambia lungo una soluzione. Una soluzione che non si può prolungare si dice massimale: insieme alla formula va sempre detto su quale intervallo vale.' } },
      { title: 'Il metodo: far variare la costante', set: { scene: 'lin', eqL: 'genL', k: 0, C: 1 }, derive: 'lin',
        say: 'Se $y$ e $y\'$ compaiono al primo grado l’equazione è lineare. Con 0 al posto di $b(x)$, l’omogenea associata, si separa. Poi l’idea: al posto della costante una funzione $[applied c(x)]$.',
        goal: { ask: 'Prova tu: tocca i puntini e arriva alla soluzione.', only: ['k'], test: p => Math.round(p.k) >= 5,
          ok: 'I termini con $[applied c(x)]$ si cancellano e resta un integrale. Succede per ogni $a(x)$ e ogni $b(x)$.' } },
      { title: 'Un esempio: particolare più omogenea', set: { scene: 'lin', eqL: 'linx', k: 5, C: 1.5 },
        say: 'In $y\' + y = x$ la soluzione $[vel \\text{azzurra}]$ è la somma di due pezzi: una soluzione particolare $[applied \\text{tratteggiata}]$ e una dell’omogenea $[normal \\text{verde}]$.',
        goal: { ask: 'Prova tu: trova la soluzione che è una retta.', only: ['C'], test: p => Math.abs(p.C) < 0.12,
          ok: 'Con $[acc C] = 0$ resta la particolare, $x - 1$. Tutte le altre differiscono da lei per una soluzione dell’omogenea.' } },
      { title: 'Il metodo: cambiare incognita', set: { scene: 'sub', eqU: 'genH', k: 0, C: 1 },
        say: 'Questa in generale non è separabile né lineare, ma a destra conta solo il rapporto $\\frac{y}{x}$. Diamogli un nome: $[tension z]$.',
        goal: { ask: 'Prova tu: vai avanti un tocco alla volta e fermati quando l’equazione è diventata separabile.', only: ['k'], test: p => Math.round(p.k) === 3,
          ok: 'Da qui in poi si sa già fare, qualunque sia $g$. Una sostituzione serve a questo: tornare a un caso conosciuto.' } },
      { title: 'Bernoulli: tornare a una lineare', set: { scene: 'sub', eqU: 'genB', k: 0, C: 2 },
        say: 'Qui dà fastidio la potenza $y^n$. Anche questa volta si cerca una nuova incognita $[tension z]$ che riporti a un caso noto.',
        goal: { ask: 'Prova tu: vai avanti e fermati quando l’equazione è diventata lineare.', only: ['k'], test: p => Math.round(p.k) === 3,
          ok: 'In $[tension z]$ è lineare, e la formula c’è già. Dividendo per $y^n$ si può perdere $y = 0$: le soluzioni perse vanno sempre controllate.' } },
      { title: 'Il metodo: provare un esponenziale', set: { scene: 'ord2', eqO: 'genO', k: 0, p: 3, q: 2, A: 2, B: -1 },
        say: 'Con due derivate e coefficienti costanti si prova un esponenziale, che derivato resta sé stesso: in $e^{[tension \\lambda] x}$ il numero $[tension \\lambda]$ passa davanti.',
        goal: { ask: 'Prova tu: tocca i puntini e arriva alla soluzione.', only: ['k'], test: p => Math.round(p.k) >= 5,
          ok: 'Da un’equazione differenziale a una di secondo grado. I casi sono tre, secondo il segno di $\\Delta$. Le costanti sono due, perché ogni combinazione di due soluzioni è ancora una soluzione.' } },
      { title: 'Il segno di Δ', set: { scene: 'ord2', eqO: 'genO', k: 5, p: 1, q: 0, A: 1.5, B: 0.5 }, derive: 'osc',
        say: 'La riga accesa è quella che vale adesso, con $\\Delta = p^2 - 4q$ positivo.',
        goal: { ask: 'Prova tu: aumenta $q$ oltre 2 e guarda la curva.', only: ['q'], test: p => p.q >= 2,
          ok: 'Nessun $[tension \\lambda]$ reale: la curva oscilla. Compaiono seno e coseno, le funzioni che derivate due volte cambiano segno.' } },
      { title: 'Un esempio: due costanti, due condizioni', set: { scene: 'ord2', eqO: 'num', k: 5, p: 0.6, q: 4, A: 0, B: 1 },
        say: 'Per fissare le due costanti servono due dati: il valore e la pendenza in $x = 0$.',
        goal: { ask: 'Prova tu: fai partire la curva da $y(0) = 1$.', only: ['A'], test: p => Math.abs(p.A - 1) < 0.1,
          ok: 'Qui $y(0) = [acc A]$. La pendenza iniziale fissa poi $[acc B]$.' } },
      { title: 'Il metodo: variare due costanti', set: { scene: 'var', eqV: 'genV', k: 0, A: 1, B: 0.5 }, derive: 'var',
        say: 'Con un termine noto $r(x)$ si ripete l’idea di prima: si parte dall’omogenea e si fanno variare tutte e due le costanti. Le funzioni da trovare sono due, quindi una condizione in più la scegliamo noi.',
        goal: { ask: 'Prova tu: tocca i puntini e arriva alla soluzione.', only: ['k'], test: p => Math.round(p.k) >= 5,
          ok: 'La struttura è sempre la stessa: una particolare $[applied y_p]$ più tutta l’omogenea $[normal y_0]$.' } },
      { title: 'Un esempio: la risonanza', set: { scene: 'var', eqV: 'vcos', k: 5, A: 1, B: 0 },
        say: 'In $y\'\' + y = \\cos x$ il termine noto ha lo stesso ritmo dell’omogenea. La particolare è $\\frac{x}{2} \\sin x$: le oscillazioni si allargano sempre di più.' },
      { title: 'Prima riconoscere, poi risolvere', set: { scene: 'lin', eqL: 'genL', k: 5, C: 1 },
        say: 'Le domande sono sempre queste. Si separa? È lineare? Una sostituzione la riporta a un caso noto? Ha due derivate? Ora sappiamo trovare le formule. Nella prossima tappa, il primo ordine, impariamo a leggere le soluzioni anche senza.' },
    ],
  },

  theory: `
<h2>Metodi per le equazioni differenziali</h2>
<p>L'<b>ordine</b> è quello della derivata più alta. La soluzione generale contiene tante costanti quanto è l'ordine; le condizioni iniziali le fissano (<b>problema di Cauchy</b>). Una soluzione è una funzione su un <b>intervallo</b>: è <b>massimale</b> se non si può prolungare, <b>globale</b> se vale per ogni $x$.</p>

<h3>Riconoscere il tipo</h3>
<table>
<tr><th>Forma</th><th>Metodo</th></tr>
<tr><td>$y' = g(x)\\,h(y)$</td><td>separare le variabili</td></tr>
<tr><td>$y' + a(x)\\,y = b(x)$</td><td>variazione della costante</td></tr>
<tr><td>$y' = g(y/x)$</td><td>$z = y/x$, poi separabile</td></tr>
<tr><td>$y' + a(x)\\,y = b(x)\\,y^n$</td><td>$z = y^{1-n}$, poi lineare</td></tr>
<tr><td>$y' = g(\\alpha x + \\beta y)$</td><td>$z = \\alpha x + \\beta y$, poi separabile</td></tr>
<tr><td>$y'' + p\\,y' + q\\,y = 0$</td><td>equazione caratteristica</td></tr>
<tr><td>$y'' + p\\,y' + q\\,y = r(x)$</td><td>variazione delle costanti</td></tr>
</table>

<h3>Separabili</h3>
$$\\int \\frac{dy}{h(y)} = \\int g(x)\\,dx$$
<p>Prima di dividere si cercano gli zeri di $h$: ognuno è una soluzione costante.</p>

<h3>Lineari del primo ordine</h3>
<p>Se $A$ è una primitiva di $a$:</p>
$$y = e^{-A(x)} \\left( C + \\int b(x)\\,e^{A(x)}\\,dx \\right)$$
<p>Con la condizione $y(x_0) = y_0$ si scelgono integrali che partono da $x_0$, e la costante è proprio $y_0$:</p>
$$y = y_0\\,e^{-A(x)} + \\int_{x_0}^{x} e^{-(A(x) - A(s))}\\, b(s)\\,ds \\qquad A(x) = \\int_{x_0}^{x} a(s)\\,ds$$

<h3>Struttura delle soluzioni</h3>
<p>Un'equazione lineare con termine noto si dice <b>completa</b>; mettendo 0 al suo posto si ha l'<b>omogenea associata</b>.</p>
<ul>
  <li>Se $y_1$ e $y_2$ risolvono l'omogenea, anche $A\\,y_1 + B\\,y_2$ la risolve. Le soluzioni formano uno spazio vettoriale di dimensione pari all'ordine: bastano tante soluzioni linearmente indipendenti quanto è l'ordine.</li>
  <li>Se $y_p$ risolve la completa e $y_0$ l'omogenea, $y_p + y_0$ risolve la completa, e si ottengono tutte così.</li>
</ul>

<h3>Secondo ordine a coefficienti costanti</h3>
<p>Si cerca $y = e^{\\lambda x}$ e si risolve l'<b>equazione caratteristica</b> $\\lambda^2 + p\\lambda + q = 0$, con $\\Delta = p^2 - 4q$.</p>
<table>
<tr><th>$\\Delta$</th><th>Soluzione dell'omogenea</th></tr>
<tr><td>$\\Delta &gt; 0$</td><td>$A e^{\\lambda_1 x} + B e^{\\lambda_2 x}$</td></tr>
<tr><td>$\\Delta = 0$</td><td>$(A + Bx)\\,e^{\\lambda x}$, $\\lambda = -p/2$</td></tr>
<tr><td>$\\Delta &lt; 0$</td><td>$e^{\\alpha x}(A\\cos\\beta x + B\\sin\\beta x)$, $\\alpha = -p/2$, $\\beta = \\sqrt{-\\Delta}/2$</td></tr>
</table>

<h3>Variazione delle costanti</h3>
<p>Se $y_1, y_2$ sono due soluzioni indipendenti dell'omogenea, si cerca $y = a(x)\\,y_1 + b(x)\\,y_2$ con</p>
$$a'y_1 + b'y_2 = 0 \\qquad a'y_1' + b'y_2' = r(x)$$
<p>Il sistema ha sempre una soluzione, perché il determinante $W = y_1 y_2' - y_1' y_2$ (il <b>wronskiano</b>) non si annulla mai:</p>
$$a' = -\\frac{y_2\\,r}{W} \\qquad b' = \\frac{y_1\\,r}{W}$$

<h3>Esercizi</h3>
<details><summary>1. Risolvi $y' = x^2 y$ con $y(0) = 2$.</summary><p>$\\ln|y| = x^3/3 + c$, quindi $y = 2e^{x^3/3}$.</p></details>
<details><summary>2. Risolvi $y' + 2y = e^x$.</summary><p>Omogenea: $Ce^{-2x}$. Da $c'e^{-2x} = e^x$ si ha $c = e^{3x}/3 + C$. Quindi $y = \\frac{1}{3}e^x + Ce^{-2x}$.</p></details>
<details><summary>3. Risolvi $y' = 1 + \\dfrac{y}{x}$ per $x &gt; 0$.</summary><p>Con $z = y/x$: $z + xz' = 1 + z$, quindi $z' = 1/x$ e $y = x\\,(\\ln x + C)$.</p></details>
<details><summary>4. Risolvi $y'' + 2y' + 5y = 0$ con $y(0) = 1$, $y'(0) = -1$.</summary><p>$\\Delta = -16$, $\\alpha = -1$, $\\beta = 2$. $A = 1$ e $-A + 2B = -1$, quindi $B = 0$: $y = e^{-x}\\cos 2x$.</p></details>
<details><summary>5. Risolvi $y'' - 2y' + y = \\dfrac{e^x}{x}$ per $x &gt; 0$.</summary><p>$y_1 = e^x$, $y_2 = xe^x$, $W = e^{2x}$. $a' = -1$, $b' = 1/x$. Quindi $y = (A + Bx)\\,e^x + x e^x \\ln x$ (il termine $-xe^x$ rientra in $B$).</p></details>
`,
};
