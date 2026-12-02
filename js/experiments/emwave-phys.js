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
    key: 'drive', type: 'select', label: 'Moto della carica', value: 'auto', live: true,
    showIf: p => p.mode === 'dipole',
    options: [
      { label: 'Armonico', value: 'auto' },
      { label: 'A mano', value: 'hand' },
    ],
  },
  { key: 'lambda', label: 'Lunghezza d\'onda λ', unit: 'm', min: 0.7, max: 3.2, step: 0.05, value: 1.6, quick: true, live: true, showIf: p => p.mode === 'plane' || p.drive !== 'hand' },
  { key: 'E0', label: 'Ampiezza campo E₀', unit: 'V/m', min: 10, max: 300, step: 5, value: 120, quick: true, live: true },
  { key: 'amp', label: 'Ampiezza oscillazione', unit: 'm', min: 0.06, max: 0.42, step: 0.02, value: 0.22, live: true, showIf: p => p.mode === 'dipole' && p.drive !== 'hand' },
  { key: 'xp', label: 'Posizione sonda x', unit: 'm', min: -1.6, max: 1.6, step: 0.05, value: 0.45, quick: true, live: true },
  { key: 'show3d', type: 'toggle', label: 'Vista 3D', value: true, refit: true, live: true },
  { key: 'showE', type: 'toggle', label: 'Campo elettrico E', short: 'Campo E', icon: 'waveE', value: true, live: true },
  { key: 'showB', type: 'toggle', label: 'Campo magnetico B', short: 'Campo B', icon: 'waveB', value: true, live: true },
  { key: 'showS', type: 'toggle', label: 'Vettore di Poynting S', short: 'Poynting S', icon: 'poynting', value: true, live: true },
  { key: 'showFronts', type: 'toggle', label: 'Anelli di Hertz (E ↔ B)', short: 'Anelli E↔B', icon: 'contours', value: true, live: true, showIf: p => p.mode === 'dipole' && p.drive !== 'hand' },
  { key: 'flow', type: 'toggle', label: 'Flusso lungo le linee di campo', short: 'Flusso', icon: 'streamlines', value: true, live: true, showIf: p => p.mode === 'dipole' },
  { key: 'showProbe', type: 'toggle', label: 'Sonda sull\'asse', short: 'Sonda', icon: 'probe', value: true, live: true },
];

export const PRESETS = [
  { label: 'Onda piana lineare', values: { mode: 'plane', pol: 'linear', lambda: 1.6, E0: 120, xp: 0.45, show3d: true, showE: true, showB: true, showS: true, showProbe: true } },
  { label: 'Polarizzazione circolare', values: { mode: 'plane', pol: 'circular', lambda: 1.6, E0: 120, xp: 0.45, show3d: true, showE: true, showB: true, showS: true, showProbe: true } },
  { label: 'Polarizzazione ellittica', values: { mode: 'plane', pol: 'elliptical', lambda: 1.6, E0: 120, xp: 0.45, show3d: true, showE: true, showB: true, showS: true, showProbe: true } },
  { label: 'Dipolo oscillante (radiazione)', values: { mode: 'dipole', drive: 'auto', lambda: 1.4, E0: 120, amp: 0.24, xp: 0.85, show3d: true, showE: true, showB: true, showS: true, showFronts: true, showProbe: true } },
  { label: 'Scuoti la carica a mano', values: { mode: 'dipole', drive: 'hand', lambda: 1.4, E0: 120, amp: 0.24, xp: 0.85, show3d: false, showE: true, showB: true, showS: true, showFronts: false, showProbe: true } },
];

export function graphs(s, p) {
  const ell = p.mode === 'plane' && p.pol !== 'linear';
  return [
    {
      title: 'Campo elettrico',
      series: ell
        ? [{ key: 'Ey', label: 'Ey (V/m)', color: 'friction' }, { key: 'Ez', label: 'Ez (V/m)', color: 'vel' }]
        : [{ key: 'Ey', label: 'Ey (V/m)', color: 'friction' }],
    },
    {
      title: 'Campo magnetico',
      series: ell
        ? [{ key: 'Bz_nT', label: 'Bz (nT)', color: 'spring' }, { key: 'By_nT', label: 'By (nT)', color: 'vel' }]
        : [{ key: 'Bz_nT', label: 'Bz (nT)', color: 'spring' }],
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

// Carica mossa a mano. Segue il dito senza ritardo, anche più veloce di c: è una scelta didattica (le pieghe
// restano lente e leggibili), e quando succede l'etichetta della carica segnala v > c.
export const C_HAND = 1.5;               // velocità della luce visiva per la carica a mano (m/s): le pieghe si seguono a occhio
export const V_MAX_HAND = 25;            // (m/s) solo un tetto di sicurezza: la carica segue il dito, anche oltre c
export const HAND_BOX = { x: 1.5, y: 0.95, z: 0.9 };
const A_REF = 45;                          // accelerazione (m/s²) che produce E₀ a r₀ = 0,65 m

// Stato della carica all'istante t dalla cronologia {t, x, y, z, vx, vy, vz} (interpolazione lineare tra i fotogrammi).
const K6 = ['x', 'y', 'z', 'vx', 'vy', 'vz'];
export function handAt(hist, t) {
  if (!hist || !hist.length) return { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 };
  const a0 = hist[0];
  if (t <= a0.t) return { x: a0.x, y: a0.y, z: a0.z, vx: 0, vy: 0, vz: 0 };
  const last = hist[hist.length - 1];
  if (t >= last.t) return { ...last };
  let lo = 0, hi = hist.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (hist[mid].t <= t) lo = mid; else hi = mid;
  }
  const a = hist[lo], b = hist[hi], u = (t - a.t) / Math.max(b.t - a.t, 1e-9), out = { t };
  for (const k of K6) out[k] = a[k] + (b[k] - a[k]) * u;
  return out;
}

// Accelerazione media su ±25 ms (smussa il rumore del dito senza cancellare gli strattoni).
export function handAccel(hist, t) {
  const h = 0.025, a = handAt(hist, t - h), b = handAt(hist, t + h);
  return { ax: (b.vx - a.vx) / (2 * h), ay: (b.vy - a.vy) / (2 * h), az: (b.vz - a.vz) / (2 * h) };
}

// Tempo ritardato: |P − r(t_r)| = c (t − t_r). Con v < c l'iterazione è una contrazione e converge in pochi passi.
export function handRetarded(hist, t, px, py, pz = 0) {
  let tr = t;
  for (let i = 0; i < 10; i++) {
    const q = handAt(hist, tr);
    tr = t - Math.hypot(px - q.x, py - q.y, pz - q.z) / C_HAND;
  }
  return tr;
}

// Campo di radiazione (non relativistico) nel punto (px, py, 0): E_rad ∝ n × (n × a) / r, B = n × E / c.
export function handFieldAt(px, py, t, p, hist) {
  const tr = handRetarded(hist, t, px, py, 0), q = handAt(hist, tr);
  let nx = px - q.x, ny = py - q.y, nz = -q.z;
  const R = Math.max(Math.hypot(nx, ny, nz), 1e-6);
  nx /= R; ny /= R; nz /= R;
  const { ax, ay, az } = handAccel(hist, tr), na = nx * ax + ny * ay + nz * az;
  const k = (p.E0 / A_REF) * (0.65 / Math.max(R, 0.22));
  let Ex = (na * nx - ax) * k, Ey = (na * ny - ay) * k, Ez = (na * nz - az) * k;
  const m = Math.hypot(Ex, Ey, Ez), lim = 2 * p.E0;
  if (m > lim) { Ex *= lim / m; Ey *= lim / m; Ez *= lim / m; }
  const Emag = Math.min(m, lim);
  const Bx = (ny * Ez - nz * Ey) / C0, By = (nz * Ex - nx * Ez) / C0, Bz = (nx * Ey - ny * Ex) / C0;
  const Bmag = Math.hypot(Bx, By, Bz), S = (Emag * Emag) / (MU0 * C0);
  const uE = 0.5 * EPS0 * Emag * Emag, uB = (Bmag * Bmag) / (2 * MU0);
  return { Ex, Ey, Ez, Bx, By, Bz, Emag, Bmag, S, nx, ny, nz, uE, uB, u: uE + uB };
}

export function dipoleChargeState(t, p, handHist = null) {
  const sp = waveSpecs(p);
  if (p.drive === 'hand') { const q = handAt(handHist, t); return { x: q.x, y: q.y, z: q.z, v: q.vy }; }
  const y = p.amp * Math.sin(sp.omegaVis * t);
  const v = p.amp * sp.omegaVis * Math.cos(sp.omegaVis * t);
  return { x: 0, y, v };
}

// Campo radiato hertziano sull'asse x da una carica oscillante lungo y:
// zona lontana E_theta ∝ sin(θ)/r, B_phi = E_theta/c, I ∝ sin²(θ)/r² (r₀ = 0,65 m riferimento).
export function dipoleFieldAt(x, t, p, handHist = null) {
  if (p.drive === 'hand') return handFieldAt(x, 0, t, p, handHist);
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

export function fieldAtProbe(t, p, handHist = null) {
  return p.mode === 'dipole'
    ? dipoleFieldAt(p.xp, t, p, handHist)
    : planeField(p.xp, t, p);
}

/* ---------------- Simulazione e grafici ---------------- */

export const init = () => ({ t: 0, tEnd: 300 });
export const step = (s, dt) => { s.t += dt; };
export const done = () => false;
export const snapshot = s => ({ t: s.t, tEnd: s.tEnd });
export const stateAt = (a, b, f) => ({ t: a.t + (b.t - a.t) * f, tEnd: a.tEnd });
export const resumeFrom = s => ({ t: s.t, tEnd: s.tEnd });

export function sample(s, p, handHist = null) {
  const f = fieldAtProbe(s.t, p, handHist);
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

export function formulas(s, p, handHist = null, liveT = null) {
  const sp = waveSpecs(p);
  const t = liveT ?? s.t;
  const f = fieldAtProbe(t, p, handHist);
  const out = [];

  out.push({ h: 'Relazioni fondamentali nel vuoto' });
  out.push({
    key: true,
    tex: `c = \\lambda\\,f = ${sciTeX(C0, 2)}\\ \\mathrm{m/s}\\qquad f = ${sciTeX(sp.fSI, 2)}\\ \\mathrm{Hz}`,
  });
  out.push({
    key: true,
    tex: `${C('spring', 'B_0')} = \\dfrac{${C('friction', 'E_0')}}{c} = ${tn(sp.B0 * 1e9, 1)}\\ \\mathrm{nT}`,
  });

  if (p.mode === 'plane') {
    out.push({
      tex: `${C('acc', 'I')} = \\langle S\\rangle = \\frac{1}{2}\\,c\\,\\varepsilon_0\\,${C('friction', 'E_0')}^2${sp.kPol ? `\\,(1 + ${tn(sp.kPol * sp.kPol, 2)})` : ''} = ${tn(sp.Iavg, 1)}\\ \\mathrm{W/m^2}`,
    });
    {
      out.push({
        tex: `\\oint ${C('friction', '\\vec E')}\\cdot d\\vec l = -\\dfrac{d\\Phi_B}{dt}\\qquad \\oint ${C('spring', '\\vec B')}\\cdot d\\vec l = \\mu_0\\varepsilon_0\\,\\dfrac{d\\Phi_E}{dt}`,
      });
    }
    out.push({
      tex: `\\text{Banda}\\ (\\lambda = ${tn(sp.lambda, 2)}\\ \\mathrm{m}):\\ \\text{${sp.band.replace(/ /g, '\\ ')}}`,
    });
  } else {
    out.push({
      tex: `${C('friction', 'E_\\theta')} \\propto \\dfrac{\\sin\\theta}{r}\\qquad ${C('spring', 'B_\\phi')} = \\dfrac{${C('friction', 'E_\\theta')}}{c}\\qquad ${C('acc', 'I')} \\propto \\dfrac{\\sin^2\\theta}{r^2}`,
    });
    out.push({
      tex: `\\text{Larmor:}\\ \\ P = \\dfrac{q^2\\,a^2}{6\\pi\\,\\varepsilon_0\\,c^3}`,
    });
  }

  out.push({ h: `Alla sonda (x = ${fmt(p.xp, 2)} m)` });
  out.push({
    tex: `${C('friction', 'E')} = ${tn(f.Emag, 1)}\\ \\mathrm{V/m}\\qquad ${C('spring', 'B')} = ${tn(f.Bmag * 1e9, 1)}\\ \\mathrm{nT}`,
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

<h3>Radiazione da una carica accelerata</h3>
<p>Una carica ferma o a velocità costante non irradia onde. Quando invece una carica <b>oscilla o accelera</b>, le linee del suo campo non si adattano istantaneamente a distanza $r$: il cambiamento viaggia a velocità finita $c$ (tempo ritardato $t_{\\mathrm{rit}} = t - r/c$), generando un'onda elettromagnetica trasversale che trasporta energia nello spazio.</p>

<h3>Prova con la simulazione</h3>
<ol>
  <li><b>Onda piana 3D:</b> ruota la camera con il dito sullo sfondo vuoto per osservare i piani ortogonali di $\\vec E$ (oro) e $\\vec B$ (verde acqua). Premi Play per vedere la propagazione.</li>
  <li><b>Polarizzazione circolare:</b> attiva la modalità Circolare e guarda lungo l'asse $x$: vedrai la punta di $\\vec E$ disegnare un cerchio completo sul piano della sonda.</li>
  <li><b>Scuoti la carica a mano:</b> scegli il moto «A mano» e trascina la carica rossa in qualunque direzione, poi fermala di colpo. Dentro la sfera di raggio $c\\,\\Delta t$ le linee partono già dalla nuova posizione, fuori ancora da quella vecchia: la <b>piega</b> che le raccorda è la radiazione, e corre via alla velocità della luce. Più brusco è lo strattone, più la piega è netta e intensa ($E_{\\mathrm{rad}} \\propto a\\sin\\theta / r$). Sul guscio che si allontana compaiono anche gli anelli di $\\vec B$, attorno alla direzione dell'accelerazione. Nella simulazione $c$ è rallentata a 1,5 m/s per seguire le pieghe a occhio, e la carica resta attaccata al dito anche se lo muovi più veloce: quando $v > c$ (lo segnala l'etichetta) le linee mostrano uno strappo, una situazione impossibile per una carica vera.</li>
</ol>

<h3>Esercizi</h3>
<details><summary>1. Un'onda radio ha lunghezza d'onda $\\lambda = 3{,}0$ m. Qual è la sua frequenza?</summary>
<p>$f = \\dfrac{c}{\\lambda} = \\dfrac{3{,}00\\cdot 10^8}{3{,}0} = 1{,}0\\cdot 10^8\\ \\mathrm{Hz} = 100\\ \\mathrm{MHz}$ (banda FM).</p></details>
<details><summary>2. Se l'ampiezza del campo elettrico è $E_0 = 120$ V/m, quanto vale $B_0$?</summary>
<p>$B_0 = \\dfrac{E_0}{c} = \\dfrac{120}{3{,}00\\cdot 10^8} = 4{,}0\\cdot 10^{-7}\\ \\mathrm{T} = 400\\ \\mathrm{nT}$.</p></details>
<details><summary>3. Calcola l'intensità media $I$ dell'onda dell'esercizio precedente.</summary>
<p>$I = \\frac{1}{2}\\,c\\,\\varepsilon_0\\,E_0^2 = 0{,}5\\cdot 3{,}00\\cdot 10^8 \\cdot 8{,}85\\cdot 10^{-12} \\cdot 120^2 \\approx 19{,}1\\ \\mathrm{W/m^2}$.</p></details>
`;
