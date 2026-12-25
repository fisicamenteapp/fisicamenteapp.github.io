// Modulo «Equazioni del secondo ordine» (Matematica, dopo il primo ordine): y'' = −2γy' − y, la molla con attrito.
// Tutto condivide la stessa altezza y: la massa appesa, la penna che scrive y(t) e, nella seconda situazione, il punto (v, y).
// Il piano delle fasi nasce così: è lo stesso movimento con la velocità aggiunta di lato.

import { clamp, tn } from '../core/math.js';
import { palette, drawPlaneGrid, springM, blockM } from '../core/manim.js';
import { Stage, C, CT } from '../core/annot.js';
import { sceneStrip, hint } from '../core/strip.js';
import { lab, guided } from './explog.js';

const stage = new Stage();
const T = s => `\\text{${s}}`;
const K = { y: 'vel', v: 'acc', dir: 'normal' };
const TM = 14, XM = -1.05, TOP = 1.7, XF = 5.15;   // durata, ascissa della massa, soffitto, centro del piano delle fasi
const isPh = p => p.scene === 'phase';

// Soluzione esatta con y(0) = y0 e v(0) = v0: restituisce [y, v].
function osc(y0, v0, g) {
  const B = v0 + g * y0, d = 1 - g * g, w = Math.sqrt(Math.abs(d));
  return t => {
    const e = Math.exp(-g * t);
    if (w < 1e-3) return [e * (y0 + B * t), e * (B - g * (y0 + B * t))];
    const c = d > 0 ? Math.cos(w * t) : Math.cosh(w * t), s = d > 0 ? Math.sin(w * t) : Math.sinh(w * t), y = y0 * c + B / w * s;
    return [e * y, e * ((d > 0 ? -1 : 1) * w * y0 * s + B * c - g * y)];
  };
}

function draw(P, s, p, ui, S) {
  const M = P.M, f = osc(p.yi, p.vi, p.g), t = Math.min(s.t, TM), [y, v] = f(t), cy = M.vec[K.y], cv = M.vec[K.v], o = { color: M.text, width: 1.2, alpha: 0.55 };
  const go = t > 1e-6, [k] = S.smooth('gk', [isPh(p) ? 0.25 : 0.42], 0.18), X = q => q * k, g = S.grow('graph', 0.9);
  // Equilibrio e altezza comune: la stessa linea lega massa, penna e punto delle fasi.
  P.line([[XM - 0.6, 0], [X(TM) + 0.12, 0]], { color: M.text, width: 1.2, alpha: 0.5 });
  P.line([[XM, y], [isPh(p) ? XF + v : X(t), y]], { color: cy, width: 1.3, dash: [3, 5], alpha: 0.7 });
  // Massa appesa alla molla.
  P.line([[XM - 0.45, TOP], [XM + 0.45, TOP]], { color: M.text, width: 3 });
  springM(P, M, [XM, TOP], [XM, y + 0.17]);
  blockM(P, M, XM, y, { w: 0.42, h: 0.34, color: 'blue', selected: ui.active === 'm' });
  if (Math.abs(v) > 0.04) P.arrow(XM - 0.42, y, XM - 0.42, y + v * 0.6, { color: K.v, width: 3.2, key: 'v' });
  // y(t): la curva intera tenue, il tratto già scritto pieno.
  P.line([[0, -1.35], [0, 1.35]], o);
  lab(P, X(TM) + 0.12, 0, 't', M.text, 11, 0); lab(P, 0, 1.35, 'y', cy, 0, -13);
  const pts = Array.from({ length: 421 }, (_, i) => [i / 420 * TM, ...f(i / 420 * TM)]), n = Math.max(2, Math.round(421 * g));
  P.line(pts.slice(0, n).map(q => [X(q[0]), q[1]]), { color: cy, width: go ? 1.6 : 2.8, alpha: go ? 0.3 : 0.9 });
  if (go) P.line([...pts.filter(q => q[0] < t), [t, y]].map(q => [X(q[0]), q[1]]), { color: cy, width: 3.4 });
  P.circle(X(t), y, 5, { fill: cy });
  if (!isPh(p)) return;
  // Piano delle fasi: y in verticale come la massa, la velocità di lato.
  const a = S.grow('phase', 0.8, 0.3), B = 1.35;
  for (let i = -5; i <= 5; i++) for (let j = -5; j <= 5; j++) {
    const vv = i / 4, yy = j / 4, dv = -yy - 2 * p.g * vv, dy = vv, q = Math.hypot(dv, dy);
    if (q > 1e-6) P.line([[XF + vv - dv / q * 0.08 * a, yy - dy / q * 0.08 * a], [XF + vv + dv / q * 0.08 * a, yy + dy / q * 0.08 * a]], { color: M.muted, width: 1.6, alpha: 0.5 });
  }
  P.line([[XF - B, 0], [XF + B, 0]], o); P.line([[XF, -B], [XF, B]], o);
  lab(P, XF + B, 0, 'v', cv, 11, 0, { alpha: a }); lab(P, XF, B, 'y', cy, 0, -13, { alpha: a });
  const orb = pts.map(q => [XF + q[2], q[1]]), m = Math.max(2, Math.round(421 * a));
  P.line(orb.slice(0, m), { color: M.text, width: go ? 1.5 : 2.4, alpha: go ? 0.3 : 0.85 });
  if (go) P.line([...orb.slice(0, Math.ceil(t / TM * 420)), [XF + v, y]], { color: M.text, width: 3 });
  const dv = -y - 2 * p.g * v, q = Math.hypot(dv, v);
  if (q > 0.05) P.arrow(XF + v, y, XF + v + dv / q * 0.42, y + v / q * 0.42, { color: K.dir, width: 3, key: 'dir' });
  P.line([[XF, y], [XF + v, y]], { color: cv, width: 4, alpha: a });
  if (go) P.circle(XF + v, y, 6, { fill: M.text }); else P.handle(XF + v, y, ui.active === 'state');
}

function derivations() {
  const l = CT('acc', '\\lambda'), g = CT('applied', '\\gamma');
  return [
    { id: 'char', title: 'L’equazione caratteristica', result: '\\lambda=-\\gamma\\pm\\sqrt{\\gamma^2-1}', steps: [
      { tex: `y=e^{${l}t}`, note: 'Cerchiamo soluzioni esponenziali: ogni derivata moltiplica per λ' },
      { tex: `${l}^2e^{${l}t}+2${g}${l}e^{${l}t}+e^{${l}t}=0`, note: 'Sostituiamo in y″ + 2γy′ + y = 0' },
      { tex: `${l}^2+2${g}${l}+1=0`, note: 'L’esponenziale non è mai zero: si può semplificare' },
      { tex: `${l}=-${g}\\pm\\sqrt{${g}^2-1}`, note: 'Un’equazione di secondo grado al posto di una differenziale' },
      { box: `${l}=-${g}\\pm\\sqrt{${g}^2-1}`, note: 'Per γ > 1 due esponenziali che si spengono. Per γ < 1 nessuna soluzione reale: compaiono seno e coseno' },
    ] },
    { id: 'energy', title: 'Perché senza attrito è un cerchio', result: 'y^2+v^2=\\text{costante}', steps: [
      { tex: "(y^2+v^2)'=2y\\,y'+2v\\,v'", note: 'Quanto cambia nel tempo il quadrato della distanza dal centro?' },
      { tex: "=2y\\,v+2v\\,(-y)", note: 'y′ è la velocità v, e v′ = −y per la molla senza attrito' },
      { tex: '=0', note: 'I due termini si cancellano' },
      { box: 'y^2+v^2=\\text{costante}', note: 'La distanza dal centro non cambia: è la conservazione dell’energia' },
    ] },
  ];
}

const V = { xmin: -3.55, xmax: 6.75, ymin: -2.1, ymax: 2.95 };
const pr = (label, scene, values) => ({ label, values: { scene, g: 0, yi: 1, vi: 0, ...values } });

export default {
  id: 'odes2',
  title: 'Equazioni del secondo ordine',
  subtitle: 'La molla: due condizioni iniziali, piano delle fasi e attrito',
  timeUnit: '',

  params: [
    { key: 'scene', type: 'select', label: 'Situazione', value: 'spring', refit: true, live: true, options: [
      { value: 'spring', label: 'La molla nel tempo' }, { value: 'phase', label: 'Aggiungere la velocità (fasi)' },
    ] },
    { key: 'g', label: 'Attrito γ', short: 'γ', unit: '', min: 0, max: 2, step: 0.01, value: 0, quick: true, snap: [0, 1], snapR: 0.05 },
    { key: 'vi', label: 'Velocità iniziale v₀', short: 'v₀', unit: '', min: -1.2, max: 1.2, step: 0.05, value: 0, quick: true, snap: [0], snapR: 0.08 },
    { key: 'yi', label: 'Posizione iniziale y₀', short: 'y₀', unit: '', min: -1.2, max: 1.2, step: 0.05, value: 1, snap: [0], snapR: 0.08 },
  ],

  presets: [
    pr('Lasciata da ferma: coseno', 'spring', {}),
    pr('Spinta dal centro: seno', 'spring', { yi: 0, vi: 1 }),
    pr('Attrito leggero', 'spring', { g: 0.15 }),
    pr('Smorzamento critico: ammortizzatore', 'spring', { g: 1 }),
    pr('Attrito forte: ritorno lento', 'spring', { g: 1.8 }),
    pr('Senza attrito: un cerchio', 'phase', {}),
    pr('Attrito leggero: una spirale', 'phase', { g: 0.15 }),
    pr('Critico: dritti al centro', 'phase', { g: 1 }),
    pr('Partire con una spinta', 'phase', { yi: 0.6, vi: 0.8 }),
  ],

  // Con il piano delle fasi la scena scende un po': il cerchio non passa sotto le formule.
  view: p => ({ ...V, room: isPh(p) && innerWidth > 680 && !guided() ? { top: 110 } : null }),
  init: () => ({ t: 0 }),
  step(s, dt) { s.t += dt; },
  done: s => s.t >= TM,
  sample(s, p) { const [y, v] = osc(p.yi, p.vi, p.g)(s.t); return { t: s.t, y, v }; },
  graphs: [{ title: 'Posizione e velocità', series: [{ key: 'y', label: 'y', color: 'vel' }, { key: 'v', label: 'v', color: 'acc' }] }],

  drawBackground(ctx, cam, colors) {
    const M = palette(colors);
    ctx.fillStyle = M.bg; ctx.fillRect(0, 0, cam.w, cam.h);
    drawPlaneGrid(ctx, cam, M);
  },

  // Si trascina la massa oppure, nel piano delle fasi, lo stato iniziale.
  handles(s, p) {
    if (s?.t > 1e-6) return [];
    return [{ id: 'm', x: XM, y: p.yi, r: 32 }, ...(isPh(p) ? [{ id: 'state', x: XF + p.vi, y: p.yi, r: 34 }] : [])];
  },
  drag(id, wx, wy, p) {
    const r = v => clamp(Math.round(v * 20) / 20, -1.2, 1.2);
    p.yi = r(wy);
    if (id === 'state') p.vi = r(wx - XF);
  },

  mount() { stage.reset(); },

  draw(P, s, p, ui = {}) {
    const S = stage.begin(P, ui);
    draw(P, s, p, ui, S);
    if (!ui.deriving && !guided()) sceneStrip(P, S, [], [isPh(p) ? hint(P, 'v', P.M.vec[K.v], 'stessa altezza della massa, velocità di lato') : hint(P, 'y', P.M.vec[K.y], 'la penna scrive l’altezza della massa')]);
  },

  regime(s, p) { return { up: guided() ? 0 : 66, ...this.state(p) }; },   // sopra «Annota»
  state(p) {
    if (Math.abs(p.yi) < 1e-6 && Math.abs(p.vi) < 1e-6) return { key: 'rest', title: T('Ferma in equilibrio'), why: 'y_0=0,\\ \\ v_0=0' };
    return p.g < 1e-6 ? { key: 'free', color: 'normal', title: T('Oscilla per sempre'), why: '\\gamma=0' }
      : Math.abs(p.g - 1) < 1e-6 ? { key: 'crit', color: 'acc', title: T('Smorzamento critico'), why: '\\gamma=1' }
        : p.g < 1 ? { key: 'under', color: 'vel', title: T('Oscillazioni smorzate'), why: `0<\\gamma=${tn(p.g, 2)}<1` } : { key: 'over', color: 'applied', title: T('Torna senza oscillare'), why: `\\gamma=${tn(p.g, 2)}>1` };
  },

  formulas(s, p) {
    const y = C(K.y, 'y'), v = C(K.v, 'v'), [a, b] = osc(p.yi, p.vi, p.g)(s?.t ?? 0);
    return [
      { h: 'Equazione' }, { key: true, tex: p.g < 1e-6 ? "y''=-y" : "y''=-2\\gamma\\,y'-y" },
      isPh(p) && { h: 'Due equazioni del primo ordine' }, isPh(p) && { key: true, tex: `${y}'=${v}\\qquad ${v}'=-${y}${p.g < 1e-6 ? '' : `-2\\gamma ${v}`}` },
      { h: 'Condizioni iniziali' }, { key: true, tex: `${C(K.y, 'y_0')}=${tn(p.yi, 2)}\\qquad ${C(K.v, 'v_0')}=${tn(p.vi, 2)}` },
      { h: 'Adesso' }, { tex: `${y}=${tn(a, 2)}\\qquad ${v}=${tn(b, 2)}` },
    ].filter(Boolean);
  },

  derivation: p => derivations().filter(d => d.id === 'char' || (isPh(p) && p.g < 1e-6)),

  lesson: {
    base: { g: 0, yi: 1, vi: 0 },
    steps: [
      { title: 'Una molla che va e viene', play: true,
        say: 'La molla tira sempre verso il centro, e tira di più quanto più si è lontani: l’accelerazione è $y\'\' = -y$. La penna scrive l’altezza della massa mentre il tempo passa.' },
      { title: 'La posizione non basta', set: { yi: 0, vi: 0 },
        say: 'Al centro e ferma, la massa resta lì. Ma dalla stessa posizione può succedere altro.',
        goal: { ask: 'Prova tu: dalle una spinta, con $[acc v_0]$ almeno 0,5 in un verso o nell’altro.', only: ['vi'], test: p => Math.abs(p.vi) >= 0.48,
          ok: 'Stessa posizione, futuro diverso. Per sapere che cosa succederà servono due numeri: dove si trova e quanto va veloce.' } },
      { title: 'Un punto per due numeri', play: true, set: { scene: 'phase' },
        say: 'Mettiamoli insieme. Un punto alla stessa altezza $[vel y]$ della massa, spostato di lato quanto la velocità $[acc v]$. Guardalo girare: questo disegno si chiama piano delle fasi.', derive: 'energy' },
      { title: 'I trattini, di nuovo', set: { scene: 'phase' },
        say: 'In ogni punto l’equazione dice dove andare, come nel primo ordine: è ancora un campo di direzioni, ma per la coppia $([acc v], [vel y])$. Senza attrito le strade sono cerchi, quelli di seno e coseno.',
        goal: { ask: 'Prova tu: trascina la massa o il punto più vicino al centro.', only: ['yi', 'vi'], test: p => Math.hypot(p.yi, p.vi) <= 0.65 && Math.hypot(p.yi, p.vi) > 0.05,
          ok: 'Un cerchio più piccolo, percorso nello stesso tempo: il periodo della molla non dipende dall’ampiezza.' } },
      { title: 'Con l’attrito il cerchio si chiude', play: true, set: { scene: 'phase', g: 0.15 }, sym: 'g',
        say: 'Un attrito proporzionale alla velocità toglie un po’ di energia a ogni giro: il cerchio diventa una spirale che cade nel centro.' },
      { title: 'Smettere di oscillare', set: { scene: 'phase', g: 0.15 }, sym: 'g', derive: 'char',
        say: 'Più attrito, meno giri. A un certo punto la massa torna al centro senza superarlo.',
        goal: { ask: 'Prova tu: aumenta $\\gamma$ finché non oscilla più.', only: ['g'], test: p => p.g >= 0.95,
          ok: 'Da $\\gamma = 1$ non si oscilla: è lo smorzamento critico, il ritorno più rapido. È quello che si cerca negli ammortizzatori.' } },
      { title: 'La lingua della fisica', play: true, set: { g: 0.15 },
        say: 'Una legge fisica quasi sempre non dice dove sarà un corpo: dice come cambia adesso. Molla, pendolo, circuiti e pianeti sono equazioni differenziali. Prossima tappa: le serie, funzioni scritte come somme senza fine.' },
    ],
  },

  theory: `
<h2>Equazioni del secondo ordine</h2>
<p>Se l'equazione contiene la derivata seconda servono <b>due</b> condizioni iniziali: posizione e velocità.</p>
<h3>Piano delle fasi</h3>
<p>Lo stato della massa è la coppia $(v, y)$. Disegnandola come un punto, il moto diventa una curva e l'equazione un campo di direzioni: $y' = v$, $v' = -2\\gamma v - y$. Senza attrito $y^2 + v^2$ non cambia e la curva è un cerchio; con l'attrito è una spirale.</p>
<h3>Secondo ordine a coefficienti costanti</h3>
<p>Per $y'' + 2\\gamma y' + y = 0$, con $\\gamma \\ge 0$, si cerca $y = e^{\\lambda t}$ e si ottiene $\\lambda^2 + 2\\gamma\\lambda + 1 = 0$.</p>
<table>
<tr><th>Attrito</th><th>Soluzione</th></tr>
<tr><td>$\\gamma &lt; 1$</td><td>$e^{-\\gamma t}(A \\cos \\omega t + B \\sin \\omega t)$, $\\omega = \\sqrt{1 - \\gamma^2}$</td></tr>
<tr><td>$\\gamma = 1$</td><td>$(A + Bt)\\,e^{-t}$</td></tr>
<tr><td>$\\gamma &gt; 1$</td><td>$A e^{\\lambda_1 t} + B e^{\\lambda_2 t}$</td></tr>
</table>

<h3>Esercizi</h3>
<details><summary>1. Risolvi $y'' + 4y = 0$ con $y(0) = 1$, $y'(0) = 2$.</summary><p>$y = \\cos 2t + \\sin 2t$.</p></details>
<details><summary>2. Risolvi $y'' - 3y' + 2y = 0$.</summary><p>$\\lambda^2 - 3\\lambda + 2 = 0$ dà $\\lambda = 1$ e $\\lambda = 2$: $y = A e^t + B e^{2t}$.</p></details>
<details><summary>3. Una massa di 0,5 kg è appesa a una molla con $k = 50$ N/m. Quanto dura un'oscillazione?</summary><p>$y'' = -(k/m)\\,y$, quindi $\\omega = \\sqrt{100} = 10$ rad/s e $T = 2\\pi/10 \\approx 0{,}63$ s.</p></details>
`,
};
