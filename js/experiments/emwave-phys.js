// Fisica delle onde elettromagnetiche: onda piana (lineare, circolare, ellittica) e radiazione da dipolo oscillante.
// Unità SI: x, λ in metri (m), E in V/m, B in T (mostrato in nT), S e intensità I in W/m².
import { clamp, fmt, tn } from '../core/math.js';
import { C } from '../core/annot.js';
import { sciTeX } from '../core/manim.js';

export const C0 = 2.99792458e8;          // velocità della luce nel vuoto (m/s)
export const EPS0 = 8.854187817e-12;     // costante dielettrica del vuoto (F/m)
export const MU0 = 4 * Math.PI * 1e-7;   // permeabilità magnetica del vuoto (T·m/A)
export const C_VIS = 0.72;               // velocità visiva sullo schermo (m/s)

export const PARAMS = [
  {
    key: 'mode', type: 'select', label: 'Sorgente', value: 'plane', refit: true, live: true,
    options: [
      { label: 'Onda piana', value: 'plane' },
      { label: 'Nascita del campo', value: 'birth' },
      { label: 'Dipolo oscillante', value: 'dipole' },
    ],
  },
  {
    key: 'pol', type: 'select', label: 'Polarizzazione', value: 'linear', live: true,
    showIf: p => p.mode === 'plane',
    options: [
      { label: 'Lineare', value: 'linear' },
      { label: 'Circolare', value: 'circular' },
      { label: 'Ellittica', value: 'elliptical' },
    ],
  },
  {
    key: 'birth', type: 'select', label: 'Moto della carica', value: 'film', live: true, showIf: p => p.mode === 'birth',
    options: [
      { label: 'Ferma, parte, si ferma', value: 'film' },
      { label: 'Ferma', value: 'still' },
      { label: 'Velocità costante', value: 'move' },
      { label: 'Si ferma di colpo', value: 'stop' },
      { label: 'Una scossa sola', value: 'chain' },
      { label: 'Oscilla', value: 'osc' },
      { label: 'A mano', value: 'hand' },
    ],
  },
  { key: 'beta', label: 'Velocità v/c', unit: '', min: 0.1, max: 0.8, step: 0.05, value: 0.5, quick: true, live: true, showIf: p => p.mode === 'birth' && p.birth !== 'still' && p.birth !== 'hand' },
  { key: 'dtA', label: 'Durata dello strattone Δt', unit: 'ns', min: 0.4, max: 2.4, step: 0.1, value: 1, quick: true, live: true, showIf: p => p.mode === 'birth' && (p.birth === 'film' || p.birth === 'stop' || p.birth === 'chain') },
  { key: 'q', label: 'Carica q', unit: 'nC', min: 2, max: 20, step: 1, value: 10, quick: true, live: true, showIf: p => p.mode === 'birth' },
  { key: 'lambda', label: 'Lunghezza d\'onda λ', unit: 'm', min: 0.7, max: 3.2, step: 0.05, value: 1.6, quick: true, live: true, showIf: p => p.mode !== 'birth' || p.birth === 'osc' },
  { key: 'E0', label: 'Ampiezza campo E₀', unit: 'V/m', min: 10, max: 300, step: 5, value: 120, quick: true, live: true, showIf: p => p.mode !== 'birth' },
  { key: 'amp', label: 'Ampiezza oscillazione', unit: 'm', min: 0.06, max: 0.42, step: 0.02, value: 0.22, live: true, showIf: p => p.mode === 'dipole' },
  { key: 'xp', label: 'Posizione sonda x', unit: 'm', min: -1.6, max: 1.6, step: 0.05, value: 0.45, quick: true, live: true },
  { key: 'yp', label: 'Posizione sonda y', unit: 'm', min: -1.2, max: 1.2, step: 0.05, value: 0.8, live: true, showIf: p => p.mode === 'birth' },
  { key: 'show3d', type: 'toggle', label: 'Vista 3D', value: true, refit: true, live: true },
  { key: 'showE', type: 'toggle', label: 'Campo elettrico E', short: 'Campo E', icon: 'waveE', value: true, live: true },
  { key: 'showB', type: 'toggle', label: 'Campo magnetico B', short: 'Campo B', icon: 'waveB', value: true, live: true },
  { key: 'showS', type: 'toggle', label: 'Vettore di Poynting S', short: 'Poynting S', icon: 'poynting', value: true, live: true },
  { key: 'showChain', type: 'toggle', label: 'Catena E ↔ B', short: 'Catena E↔B', icon: 'contours', value: false, live: true, showIf: p => p.mode === 'birth' && (p.birth === 'stop' || p.birth === 'osc') },
  { key: 'showFronts', type: 'toggle', label: 'Anelli di Hertz (E ↔ B)', short: 'Anelli E↔B', icon: 'contours', value: true, live: true, showIf: p => p.mode === 'dipole' },
  { key: 'flow', type: 'toggle', label: 'Flusso lungo le linee di campo', short: 'Flusso', icon: 'streamlines', value: true, live: true, showIf: p => p.mode === 'dipole' },
  { key: 'showProbe', type: 'toggle', label: 'Sonda sull\'asse', short: 'Sonda', icon: 'probe', value: true, live: true },
];

export const PRESETS = [
  { label: 'Onda piana lineare', values: { mode: 'plane', pol: 'linear', lambda: 1.6, E0: 120, xp: 0.45, show3d: true, showE: true, showB: true, showS: true, showProbe: true } },
  { label: 'Polarizzazione circolare', values: { mode: 'plane', pol: 'circular', lambda: 1.6, E0: 120, xp: 0.45, show3d: true, showE: true, showB: true, showS: true, showProbe: true } },
  { label: 'Polarizzazione ellittica', values: { mode: 'plane', pol: 'elliptical', lambda: 1.6, E0: 120, xp: 0.45, show3d: true, showE: true, showB: true, showS: true, showProbe: true } },
  { label: 'Dall\'inizio alla fine', values: { mode: 'birth', birth: 'film', beta: 0.5, dtA: 1, lambda: 1.2, q: 10, xp: 0.2, yp: 0.8, show3d: true, showE: true, showB: true, showS: true, showProbe: false, showChain: false } },
  { label: 'Carica ferma', values: { mode: 'birth', birth: 'still', beta: 0.5, dtA: 1, lambda: 1.2, q: 10, xp: 0.8, yp: 0.6, show3d: true, showE: true, showB: true, showS: true, showProbe: true, showChain: false } },
  { label: 'In moto uniforme', values: { mode: 'birth', birth: 'move', beta: 0.5, dtA: 1, lambda: 1.2, q: 10, xp: 0.2, yp: 0.7, show3d: true, showE: true, showB: true, showS: true, showProbe: true, showChain: false } },
  { label: 'Si ferma di colpo', values: { mode: 'birth', birth: 'stop', beta: 0.5, dtA: 1, lambda: 1.2, q: 10, xp: 0.4, yp: 0.8, show3d: true, showE: true, showB: true, showS: true, showProbe: true, showChain: false } },
  { label: 'L\'onda va da sola: E ↔ B', values: { mode: 'birth', birth: 'chain', beta: 0.4, dtA: 1, lambda: 1.2, q: 10, xp: 1.2, yp: 0.8, show3d: true, showE: true, showB: true, showS: true, showProbe: false, showChain: false } },
  { label: 'Oscilla', values: { mode: 'birth', birth: 'osc', beta: 0.4, dtA: 1, lambda: 1.6, q: 10, xp: 1.2, yp: 0, show3d: true, showE: true, showB: true, showS: true, showProbe: false, showChain: true } },
  { label: 'Muovila tu', values: { mode: 'birth', birth: 'hand', beta: 0.5, dtA: 1, lambda: 1.2, q: 10, xp: 1.1, yp: 0.7, show3d: true, showE: true, showB: true, showS: true, showProbe: false, showChain: false } },
  { label: 'Dipolo oscillante (radiazione)', values: { mode: 'dipole', lambda: 1.4, E0: 120, amp: 0.24, xp: 0.85, show3d: true, showE: true, showB: true, showS: true, showFronts: true, showProbe: true } },
];

export function graphs(s, p) {
  const ell = p.mode === 'plane' && p.pol !== 'linear';
  return [
    {
      title: 'Campo elettrico',
      series: p.mode === 'birth'
        ? [{ key: 'Ex', label: 'Ex (V/m)', color: 'vel' }, { key: 'Ey', label: 'Ey (V/m)', color: 'E' }]
        : ell
        ? [{ key: 'Ey', label: 'Ey (V/m)', color: 'E' }, { key: 'Ez', label: 'Ez (V/m)', color: 'vel' }]
        : [{ key: 'Ey', label: 'Ey (V/m)', color: 'E' }],
    },
    {
      title: 'Campo magnetico',
      series: ell
        ? [{ key: 'Bz_nT', label: 'Bz (nT)', color: 'B' }, { key: 'By_nT', label: 'By (nT)', color: 'vel' }]
        : [{ key: 'Bz_nT', label: 'Bz (nT)', color: 'B' }],
    },
    {
      title: 'Poynting S',
      series: [{ key: 'S', label: 'S (W/m²)', color: 'acc' }],
    },
  ];
}

/* ---------------- Grandezze fisiche ---------------- */

export function spectralBand(lambda) {
  if (lambda > 1) return 'Onde radio HF / VHF';
  if (lambda > 0.1) return 'Onde radio UHF';
  return 'Microonde';
}

export function waveSpecs(p) {
  const lambda = Math.max(0.1, p.lambda);
  const fSI = C0 / lambda;
  const TSI = lambda / C0;
  const k = (2 * Math.PI) / lambda;
  const omegaVis = (2 * Math.PI * C_VIS) / lambda;
  const E0 = p.E0;
  const B0 = E0 / C0;
  const kPol = p.mode === 'plane' ? (p.pol === 'circular' ? 1 : p.pol === 'elliptical' ? 0.55 : 0) : 0;
  const Iavg = 0.5 * C0 * EPS0 * E0 * E0 * (1 + kPol * kPol);
  return { lambda, fSI, TSI, k, omegaVis, E0, B0, kPol, Iavg, band: spectralBand(lambda) };
}

// Onda piana che si propaga nel verso +x: E sta nel piano yz, B = (x̂ × E) / c = (0, -Ez, Ey) / c.
export function planeField(x, t, p) {
  const sp = waveSpecs(p);
  const phase = sp.k * x - sp.omegaVis * t;
  const Ey = sp.E0 * Math.cos(phase);
  const Ez = sp.kPol ? sp.E0 * sp.kPol * Math.sin(phase) : 0;
  const By = -Ez / C0;
  const Bz = Ey / C0;
  const Emag = Math.hypot(Ey, Ez);
  const Bmag = Math.hypot(By, Bz);
  const S = (Ey * Bz - Ez * By) / MU0;
  const uE = 0.5 * EPS0 * Emag * Emag;
  const uB = (Bmag * Bmag) / (2 * MU0);
  return { Ex: 0, Ey, Ez, By, Bz, Emag, Bmag, S, nx: 1, ny: 0, uE, uB, u: uE + uB };
}

export function dipoleChargeState(t, p) {
  const sp = waveSpecs(p);
  const y = p.amp * Math.sin(sp.omegaVis * t);
  const v = p.amp * sp.omegaVis * Math.cos(sp.omegaVis * t);
  return { x: 0, y, v };
}

// Campo radiato hertziano sull'asse x da una carica oscillante lungo y:
// zona lontana E_theta ∝ sin(θ)/r, B_phi = E_theta/c, I ∝ sin²(θ)/r² (r₀ = 0,65 m riferimento).
export function dipoleFieldAt(x, t, p) {
  const sp = waveSpecs(p);
  const r = Math.abs(x);
  const rEff = Math.max(0.22, r);
  const sgx = x >= 0 ? 1 : -1;
  const tRet = t - r / C_VIS;
  const Ey = sp.E0 * (0.65 / rEff) * Math.sin(sp.omegaVis * tRet);
  const Bz = (sgx * Ey) / C0;
  const S = sgx * (Ey * Bz) / MU0;   // segno lungo +x (positivo per x > 0, negativo per x < 0: uscente)
  const Emag = Math.abs(Ey), Bmag = Math.abs(Bz);
  const uE = 0.5 * EPS0 * Emag * Emag;
  const uB = (Bmag * Bmag) / (2 * MU0);
  return { Ex: 0, Ey, Ez: 0, By: 0, Bz, Emag, Bmag, S, nx: sgx, ny: 0, uE, uB, u: uE + uB };
}

// Funzione di flusso radiale g(r,t) per le linee chiuse di Hertz: Λ(r,θ,t) = sin²θ · g(r,t).
export function hertzStreamG(r, t, p) {
  const sp = waveSpecs(p);
  const kr = sp.k * r;
  const psi = sp.omegaVis * t - kr;
  return Math.cos(psi) + Math.sin(psi) / Math.max(kr, 1e-4);
}

// Campo elettrico analitico del dipolo di Hertz nel piano meridiano (ρ ≥ 0, y), normalizzato sull'ampiezza in far-field.
export function hertzField2D(rho, y, t, p) {
  const r = Math.hypot(rho, y);
  if (r < 0.08) return { E_rho: 0, E_y: 0, Emag: 0 };
  const sp = waveSpecs(p), kr = sp.k * r, psi = sp.omegaVis * t - kr;
  const sP = Math.sin(psi), cP = Math.cos(psi);
  const sinTh = rho / r, cosTh = y / r;
  const inv = 1 / Math.max(kr, 0.25), inv2 = inv * inv;
  const Er = ((2 * cosTh) / (r * r)) * (cP + sP * inv) / sp.k;
  const Etheta = -(sinTh / r) * (sP - cP * inv - sP * inv2);
  const E_rho = Er * sinTh + Etheta * cosTh;
  const E_y = Er * cosTh - Etheta * sinTh;
  return { E_rho, E_y, Emag: Math.hypot(E_rho, E_y) };
}

export function fieldAtProbe(t, p) {
  return p.mode === 'dipole'
    ? dipoleFieldAt(p.xp, t, p)
    : planeField(p.xp, t, p);
}

/* ---------------- Simulazione e grafici ---------------- */

export const init = () => ({ t: 0, tEnd: 300 });
export const step = (s, dt) => { s.t += dt; };
export const done = () => false;
export const snapshot = s => ({ t: s.t, tEnd: s.tEnd });
export const stateAt = (a, b, f) => ({ t: a.t + (b.t - a.t) * f, tEnd: a.tEnd });
export const resumeFrom = s => ({ t: s.t, tEnd: s.tEnd });

export function sample(s, p) {
  const f = fieldAtProbe(s.t, p);
  return {
    t: s.t,
    Ey: f.Ey,
    Ez: f.Ez,
    By_nT: f.By * 1e9,
    Bz_nT: f.Bz * 1e9,
    S: Math.abs(f.S),
  };
}

/* ---------------- Formule nel pannello ---------------- */

export function formulas(s, p) {
  const sp = waveSpecs(p);
  const t = s.t;
  const f = fieldAtProbe(t, p);
  const out = [];

  out.push({ h: 'Relazioni fondamentali nel vuoto' });
  out.push({
    key: true,
    tex: `c = \\lambda\\,f = ${sciTeX(C0, 2)}\\ \\mathrm{m/s}\\qquad f = ${sciTeX(sp.fSI, 2)}\\ \\mathrm{Hz}`,
  });
  out.push({
    key: true,
    tex: `${C('B', 'B_0')} = \\dfrac{${C('E', 'E_0')}}{c} = ${tn(sp.B0 * 1e9, 1)}\\ \\mathrm{nT}`,
  });

  if (p.mode === 'plane') {
    out.push({
      tex: `${C('acc', 'I')} = \\langle S\\rangle = \\frac{1}{2}\\,c\\,\\varepsilon_0\\,${C('E', 'E_0')}^2${sp.kPol ? `\\,(1 + ${tn(sp.kPol * sp.kPol, 2)})` : ''} = ${tn(sp.Iavg, 1)}\\ \\mathrm{W/m^2}`,
    });
    {
      out.push({
        tex: `\\oint ${C('E', '\\vec E')}\\cdot d\\vec l = -\\dfrac{d\\Phi_B}{dt}\\qquad \\oint ${C('B', '\\vec B')}\\cdot d\\vec l = \\mu_0\\varepsilon_0\\,\\dfrac{d\\Phi_E}{dt}`,
      });
    }
    out.push({
      tex: `\\text{Banda}\\ (\\lambda = ${tn(sp.lambda, 2)}\\ \\mathrm{m}):\\ \\text{${sp.band.replace(/ /g, '\\ ')}}`,
    });
  } else {
    out.push({
      tex: `${C('E', 'E_\\theta')} \\propto \\dfrac{\\sin\\theta}{r}\\qquad ${C('B', 'B_\\phi')} = \\dfrac{${C('E', 'E_\\theta')}}{c}\\qquad ${C('acc', 'I')} \\propto \\dfrac{\\sin^2\\theta}{r^2}`,
    });
    out.push({
      tex: `\\text{Larmor:}\\ \\ P = \\dfrac{q^2\\,a^2}{6\\pi\\,\\varepsilon_0\\,c^3}`,
    });
  }

  out.push({ h: `Alla sonda (x = ${fmt(p.xp, 2)} m)` });
  out.push({
    tex: `${C('E', 'E')} = ${tn(f.Emag, 1)}\\ \\mathrm{V/m}\\qquad ${C('B', 'B')} = ${tn(f.Bmag * 1e9, 1)}\\ \\mathrm{nT}`,
  });
  out.push({
    tex: `${C('acc', 'S')} = \\dfrac{1}{\\mu_0}|\\vec E \\times \\vec B| = ${tn(Math.abs(f.S), 2)}\\ \\mathrm{W/m^2}`,
  });
  out.push({
    tex: `u = u_E + u_B = \\varepsilon_0 E^2 = ${sciTeX(f.u, 2)}\\ \\mathrm{J/m^3}\\qquad (u_E = u_B)`,
  });

  return out;
}

/* ---------------- Teoria ed esercizi ---------------- */

export const THEORY = `
<h2>Onde elettromagnetiche</h2>
<p>Un campo elettrico variabile genera un campo magnetico variabile, e viceversa: le <b>equazioni di Maxwell</b> mostrano che questa perturbazione si sostiene da sola e si propaga nel vuoto alla velocità della luce</p>
$$c = \\frac{1}{\\sqrt{\\varepsilon_0\\,\\mu_0}} \\approx 3{,}00\\cdot 10^{8}\\ \\mathrm{m/s}$$

<h3>Onda piana e ortogonalità</h3>
<ul>
  <li><b>Trasversalità:</b> i vettori $\\vec E$ e $\\vec B$ sono sempre perpendicolari tra loro e alla direzione di propagazione $\\hat v$ (terna destrorsa $\\vec E \\times \\vec B // \\vec c$).</li>
  <li><b>In fase e proporzionali:</b> creste e zeri viaggiano insieme, legati in ogni istante da $E = c\\,B$.</li>
  <li><b>Equazione d'onda:</b> $\\lambda\\,f = c$, dove $\\lambda$ è la lunghezza d'onda spaziale e $f$ la frequenza.</li>
</ul>

<h3>Polarizzazione</h3>
<p>La <b>polarizzazione</b> descrive la traiettoria della punta del vettore $\\vec E$ nel piano perpendicolare alla propagazione:</p>
<ul>
  <li><b>Lineare:</b> $\\vec E$ oscilla lungo una sola direzione fissa;</li>
  <li><b>Circolare / ellittica:</b> due componenti $E_y$ e $E_z$ sfasate di $90°$ fanno ruotare $\\vec E$ attorno all'asse di propagazione.</li>
</ul>

<h3>Energia, densità e vettore di Poynting</h3>
<p>Metà dell'energia dell'onda è elettrica e metà magnetica: $u_E = \\frac{1}{2}\\varepsilon_0 E^2 = u_B = \\frac{B^2}{2\\mu_0}$. Il flusso di energia per unità di superficie e di tempo è il <b>vettore di Poynting</b></p>
$$\\vec S = \\frac{1}{\\mu_0}\\,(\\vec E \\times \\vec B) \\qquad I = \\langle S\\rangle = \\frac{1}{2}\\,c\\,\\varepsilon_0\\,E_0^2$$

<h3>Nascita del campo: carica ferma, in moto, accelerata</h3>
<p>Il campo in un punto non dipende da dove si trova la carica adesso, ma da dov'era quando è partita l'informazione che arriva lì ora: è l'istante ritardato $t'$, con $c\\,(t - t') = R(t')$. Con $\\vec\\beta = \\vec v/c$, $\\hat n$ dalla posizione ritardata al punto e $\\kappa = 1 - \\hat n\\cdot\\vec\\beta$, i <b>potenziali di Liénard-Wiechert</b> danno</p>
$$\\vec E = \\frac{q}{4\\pi\\varepsilon_0}\\left[\\frac{(\\hat n - \\vec\\beta)(1-\\beta^2)}{\\kappa^3 R^2} + \\frac{\\hat n\\times[(\\hat n - \\vec\\beta)\\times\\dot{\\vec\\beta}]}{c\\,\\kappa^3 R}\\right]_{rit}\\qquad \\vec B = \\frac{1}{c}\\,\\hat n\\times\\vec E$$
<ul>
  <li><b>Ferma</b> ($\\beta = 0$): resta il campo di Coulomb, radiale e immobile. $B = 0$.</li>
  <li><b>Velocità costante:</b> il <b>campo di velocità</b> ($\\propto 1/R^2$) viaggia con la carica e punta sempre alla sua posizione attuale. Attorno alla traiettoria compare $B = \\dfrac{v}{c^2}\\,E\\sin\\theta$, ad anelli. Non parte nessuna onda.</li>
  <li><b>Accelerata:</b> si aggiunge il <b>campo di accelerazione</b> ($\\propto 1/R$). La notizia del cambiamento si allarga come un guscio a velocità $c$: fuori il campo è ancora quello vecchio (punta dove la carica <i>sarebbe</i> arrivata: il cerchietto tratteggiato), dentro è quello nuovo. Ogni linea resta continua, perciò nel guscio si piega: la <b>piega è l'onda</b>, con $\\vec E$ trasversale, $\\vec B$ perpendicolare e $\\vec S$ verso l'esterno.</li>
</ul>
<h3>Perché l'onda va avanti da sola: E ↔ B</h3>
<p>In «L'onda va da sola» la carica dà una scossa e torna ferma: da lì in poi non fa più nulla, eppure l'onda prosegue. Nel vuoto bastano due leggi:</p>
$$\\oint \\vec E\\cdot d\\vec l = -\\frac{d\\Phi_B}{dt}\\qquad \\oint \\vec B\\cdot d\\vec l = \\mu_0\\varepsilon_0\\,\\frac{d\\Phi_E}{dt}$$
<p>Dove $\\vec B$ varia, attorno gira un $\\vec E$ (<b>Faraday</b>, maglie oro). Dove $\\vec E$ varia, attorno gira un $\\vec B$ (<b>Ampère-Maxwell</b>, maglie viola). Ogni maglia è agganciata alla successiva, che sta un po' più avanti: così la perturbazione passa di maglia in maglia, a velocità $c = 1/\\sqrt{\\mu_0\\varepsilon_0}$. Le maglie sono ferme nello spazio e servono a leggere il campo: la loro luce è la circuitazione vera in quell'istante. $\\vec E$ e $\\vec B$ non si danno il cambio: crescono e calano insieme, in fase, e ognuno regge l'altro.</p>
<p>Per $\\beta \\ll 1$ il campo di accelerazione vale $E_a = \\dfrac{q\\,a\\sin\\theta}{4\\pi\\varepsilon_0\\,c^2 R}$: massimo di lato, nullo lungo l'accelerazione. La potenza irraggiata è quella di <b>Larmor</b>, $P = \\dfrac{q^2a^2}{6\\pi\\varepsilon_0c^3}$. Una carica che oscilla manda un guscio a ogni inversione: uno dopo l'altro sono l'onda del dipolo.</p>
<p><b>Che cosa è vero e che cosa è adattato.</b> Distanze, $v/c$, $E$, $B$ e $S$ sono quelli veri. Il tempo è rallentato: un secondo sullo schermo vale circa 3 ns (5 ns con la carica a mano). Lo spessore del guscio è quello vero, $c\\,\\Delta t$. Luminosità e lunghezza delle frecce crescono meno del campo, perché si vedano insieme i valori grandi e piccoli. La carica c'è da sempre: la sua carica si conserva, quindi il campo elettrico non nasce dal nulla; nascono $\\vec B$ e l'onda.</p>

<h3>Prova con la simulazione</h3>
<ol>
  <li><b>Onda piana 3D:</b> ruota la camera con il dito sullo sfondo vuoto per osservare i piani ortogonali di $\\vec E$ (oro) e $\\vec B$ (viola). Premi Play per vedere la propagazione.</li>
  <li><b>Polarizzazione circolare:</b> attiva la modalità Circolare e guarda lungo l'asse $x$: vedrai la punta di $\\vec E$ disegnare un cerchio completo sul piano della sonda.</li>
  <li><b>Nascita del campo:</b> guarda «Dall'inizio alla fine» e fermalo quando il primo guscio è a metà strada: fuori le linee puntano ancora alla posizione di partenza.</li>
  <li><b>Strattone più brusco:</b> in «Si ferma di colpo» riduci $\\Delta t$: il guscio si assottiglia e il campo dentro la piega cresce.</li>
  <li><b>L'onda va da sola:</b> dopo la scossa la carica è ferma ($v = 0$), ma le maglie di $\\vec E$ e $\\vec B$ continuano ad accendersi una dopo l'altra verso l'esterno.</li>
  <li><b>Muovila tu:</b> trascina la carica. Muovila piano e vedrai soprattutto gli anelli di $\\vec B$; dalle uno strattone e partirà un guscio. La carica insegue il dito ma non supera mai $0{,}8\\,c$.</li>
</ol>

<h3>Esercizi</h3>
<details><summary>1. Un'onda radio ha lunghezza d'onda $\\lambda = 3{,}0$ m. Qual è la sua frequenza?</summary>
<p>$f = \\dfrac{c}{\\lambda} = \\dfrac{3{,}00\\cdot 10^8}{3{,}0} = 1{,}0\\cdot 10^8\\ \\mathrm{Hz} = 100\\ \\mathrm{MHz}$ (banda FM).</p></details>
<details><summary>2. Se l'ampiezza del campo elettrico è $E_0 = 120$ V/m, quanto vale $B_0$?</summary>
<p>$B_0 = \\dfrac{E_0}{c} = \\dfrac{120}{3{,}00\\cdot 10^8} = 4{,}0\\cdot 10^{-7}\\ \\mathrm{T} = 400\\ \\mathrm{nT}$.</p></details>
<details><summary>3. Calcola l'intensità media $I$ dell'onda dell'esercizio precedente.</summary>
<p>$I = \\frac{1}{2}\\,c\\,\\varepsilon_0\\,E_0^2 = 0{,}5\\cdot 3{,}00\\cdot 10^8 \\cdot 8{,}85\\cdot 10^{-12} \\cdot 120^2 \\approx 19{,}1\\ \\mathrm{W/m^2}$.</p></details>
`;
