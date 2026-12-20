// Fisica rigorosa e simulazione cinetica del gas ideale (termodinamica classica).
// Unità interne comode: volume V in litri (L = 10⁻³ m³), pressione p in kPa (10³ Pa),
// temperatura T in K, moli n in mol.
// Nota dimensionale esatta: 1 kPa · 1 L = (10³ Pa)·(10⁻³ m³) = 1 J!

import { clamp } from '../core/math.js';

export const R_GAS = 8.314;       // J / (mol · K)
export const KPA_PER_ATM = 101.325;
export const V_MIN = 2.0;         // L
export const V_MAX = 30.0;        // L
export const T_MIN = 120;         // K
export const T_MAX = 900;         // K
export const TRANS_DURATION = 4.5; // s per percorrere A → B durante Play
export const N_PARTICLES = 110;

// Parametri molecolari per gas monoatomico e biatomico.
export function gasProps(gasType) {
  const mono = gasType !== 'di';
  const f = mono ? 3 : 5;
  const gamma = (f + 2) / f;
  const cV = (f / 2) * R_GAS;
  const cp = ((f + 2) / 2) * R_GAS;
  return {
    mono,
    f,
    gamma,
    cV,
    cp,
    label: mono ? 'monoatomico' : 'biatomico',
    gammaTex: mono ? '\\frac{5}{3}' : '\\frac{7}{5}',
    fTex: mono ? '3' : '5',
  };
}

// Stato iniziale A = (V0, T0, p0) in funzione dei parametri.
export function stateA(p) {
  const g = gasProps(p.gasType);
  const V = clamp(p.V0, V_MIN, V_MAX);
  const T = clamp(p.T0, T_MIN, T_MAX);
  const pr = (p.n * R_GAS * T) / V; // kPa
  return { V, T, p: pr, n: p.n, ...g };
}

// Calcola lo stato termodinamico esatto (V, p, T, W, dU, Q) lungo la trasformazione da A fino al volume V (o T in isocora).
export function evalTransform(p, Vreq, Treq = null) {
  const A = stateA(p);
  const scene = p.scene;
  const { n, gamma, cV, cp } = A;

  let V = A.V, T = A.T, pr = A.p, W = 0, dU = 0, Q = 0;

  if (scene === 'isothermal') {
    V = clamp(Vreq, V_MIN, V_MAX);
    T = A.T;
    pr = (n * R_GAS * T) / V;
    W = n * R_GAS * T * Math.log(V / A.V); // J
    dU = 0;
    Q = W;
  } else if (scene === 'isobaric') {
    V = clamp(Vreq, V_MIN, V_MAX);
    pr = A.p;
    T = A.T * (V / A.V);
    W = pr * (V - A.V); // kPa · L = J
    dU = n * cV * (T - A.T);
    Q = n * cp * (T - A.T); // = dU + W
  } else if (scene === 'isochoric') {
    V = A.V;
    T = clamp(Treq ?? p.Ttarget, T_MIN, T_MAX);
    pr = (n * R_GAS * T) / V;
    W = 0;
    dU = n * cV * (T - A.T);
    Q = dU;
  } else {
    // adiabatic: Q = 0, p·V^γ = cost, T·V^(γ-1) = cost
    V = clamp(Vreq, V_MIN, V_MAX);
    const ratio = A.V / V;
    pr = A.p * Math.pow(ratio, gamma);
    T = A.T * Math.pow(ratio, gamma - 1);
    dU = n * cV * (T - A.T);
    W = -dU;
    Q = 0;
  }

  return { V, p: pr, T, W, dU, Q, A };
}

// Stato bersaglio B = (Vtarget o Ttarget).
export function stateB(p) {
  return evalTransform(p, p.Vtarget, p.Ttarget);
}

// Stato corrente dello scambio: si usa st.V / st.T (che parte da A e arriva a B o al drag manuale).
export function currentState(st, p) {
  if (!st) return evalTransform(p, p.V0, p.T0);
  if (p.scene === 'isochoric') return evalTransform(p, p.V0, st.T);
  return evalTransform(p, st.V, null);
}

// Campiona la curva teorica p(V) tra A e endSt per il piano di Clapeyron.
export function sampleCurve(p, endV, endT, count = 72) {
  const A = stateA(p);
  const pts = [];
  for (let i = 0; i <= count; i++) {
    const u = i / count;
    if (p.scene === 'isochoric') {
      const T = A.T + (endT - A.T) * u;
      pts.push({ V: A.V, p: (p.n * R_GAS * T) / A.V, T });
    } else {
      const V = A.V + (endV - A.V) * u;
      const ev = evalTransform(p, V, null);
      pts.push({ V: ev.V, p: ev.p, T: ev.T });
    }
  }
  return pts;
}

// Intervallo degli assi del piano di Clapeyron (stabile durante Play e drag per evitare salti).
export function pvBounds(p, cur = null) {
  const A = stateA(p);
  const B = stateB(p);
  const c = cur ?? A;
  const maxV = Math.max(V_MAX, A.V, B.V, c.V);
  const maxPraw = Math.max(A.p, B.p, c.p);
  // Passo "tondo" per pMax, con un po' di margine sopra la curva.
  const targetP = Math.max(250, maxPraw * 1.24);
  const mag = Math.pow(10, Math.floor(Math.log10(targetP)));
  const nice = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find(m => m * mag >= targetP) ?? 10;
  return { vMin: 0, vMax: Math.ceil(maxV / 5) * 5, pMin: 0, pMax: nice * mag };
}

// Converte temperatura da K a °C.
export const toC = K => K - 273.15;

// Formatta energia in J o kJ (testo semplice).
export function fmtEnergy(J, dec = 0) {
  const a = Math.abs(J);
  if (a >= 10000) return `${(J / 1000).toFixed(2).replace('.', ',')} kJ`;
  if (a >= 1000) return `${(J / 1000).toFixed(2).replace('.', ',')} kJ`;
  return `${(Math.abs(J) < 0.5 * Math.pow(10, -dec) ? 0 : J).toFixed(dec).replace('.', ',')} J`;
}

// Formatta pressione in kPa o atm (testo semplice).
export function fmtPressure(kPa) {
  return `${kPa.toFixed(kPa >= 100 ? 0 : 1).replace('.', ',')} kPa`;
}

// Generatore deterministico (LCG) per particelle riproducibili.
function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (1664525 * s + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

// Inizializza le particelle 3D in coordinate cilindriche normalizzate:
// x, z ∈ [-R_NORM, R_NORM] con x²+z² ≤ R_NORM², yNorm ∈ [0, 1] (altezza relativa dentro la camera).
// Le velocità base sono campionate da una distribuzione simil-Maxwell-Boltzmann con RMS ≈ 1.
export const CYL_RNORM = 0.88;
const R_MARGIN = 0.032; // margine radiale ridotto per particelle più piccole
const Y_MIN = 0.028;    // fondo cilindro (frazione di altezza)
const Y_MAX = 0.972;    // faccia inferiore del pistone (frazione di altezza)
const INV_SQRT3 = 1 / Math.sqrt(3);
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

export function createParticles(count = N_PARTICLES, seed = 202612) {
  const rng = makeRng(seed);
  // Generatore gaussiano Box-Muller (usa entrambe le variabili generate).
  let zSpare = null;
  const gauss = () => {
    if (zSpare !== null) {
      const z = zSpare;
      zSpare = null;
      return z;
    }
    const u1 = Math.max(1e-6, rng()), u2 = rng();
    const mag = Math.sqrt(-2 * Math.log(u1));
    zSpare = mag * Math.sin(2 * Math.PI * u2);
    return mag * Math.cos(2 * Math.PI * u2);
  };

  // Permutazione deterministica degli strati verticali per evitare correlazioni radiali/verticali.
  const yOrder = new Int32Array(count);
  for (let i = 0; i < count; i++) yOrder[i] = i;
  for (let i = count - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = yOrder[i];
    yOrder[i] = yOrder[j];
    yOrder[j] = tmp;
  }

  const rMax = CYL_RNORM - R_MARGIN - 0.012;
  const yPad = 0.015;
  const ySpan = (Y_MAX - yPad) - (Y_MIN + yPad);
  const arr = new Array(count);

  for (let i = 0; i < count; i++) {
    // Distribuzione uniforme nel disco (r² stratificato + angolo aureo con piccolo jitter)
    // e stratificata in altezza per riempire il cilindro in modo omogeneo senza grumi.
    const uR = count > 0 ? clamp((i + 0.15 + 0.7 * rng()) / count, 0, 1) : 0;
    const rad = Math.sqrt(uR) * rMax;
    const ang = i * GOLDEN_ANGLE + (rng() - 0.5) * 0.35;
    const x = Math.cos(ang) * rad;
    const z = Math.sin(ang) * rad;
    const y = (Y_MIN + yPad) + ((yOrder[i] + 0.15 + 0.7 * rng()) / Math.max(1, count)) * ySpan;

    // Velocità termica isotropa di Maxwell-Boltzmann (σ = 1/√3 per ciascuna componente ⇒ v_rms = 1 a 300 K).
    let vx = gauss() * INV_SQRT3;
    let vy = gauss() * INV_SQRT3;
    let vz = gauss() * INV_SQRT3;
    const sp = Math.hypot(vx, vy, vz);
    // Evita particelle quasi ferme o code estreme che uscirebbero visivamente dal ritmo cinetico.
    const spClamped = clamp(sp, 0.25, 2.05);
    const k = sp > 1e-6 ? spClamped / sp : 1;
    vx *= k; vy *= k; vz *= k;

    // Angolo e velocità di rotazione per le molecole biatomiche (manubrio).
    const phi = rng() * Math.PI * 2;
    const omega = (rng() < 0.5 ? -1 : 1) * (1.4 + rng() * 2.2);

    arr[i] = { x, y, z, vx, vy, vz, phi, omega, speed0: spClamped };
  }
  return arr;
}

// Avanza le particelle di dt secondi con rimbalzi elastici contro pareti laterali, fondo e pistone mobile.
// Zero allocazioni per fotogramma. hFrac = V / V_MAX determina l'altezza relativa della camera:
// la velocità verticale scala con 1/hFrac così i rimbalzi restano realistici in compressione ed espansione.
export function stepParticles(particles, dt, T, V) {
  if (!particles || particles.length === 0 || dt <= 0) return;

  const speedScale = Math.sqrt(Math.max(10, T) / 300);
  const hFrac = clamp(V / V_MAX, 0.08, 1.0);
  const rateXZ = 1.45 * speedScale;
  const rateY = (1.45 * speedScale) / Math.max(0.14, hFrac * 1.15);
  const rLim = CYL_RNORM - R_MARGIN;
  const rLim2 = rLim * rLim;
  const yMin = Y_MIN;
  const yMax = Y_MAX;

  // Suddivide in sotto-passi piccoli solo se lo spostamento per passo rischia di saltare la parete.
  const maxStep = Math.max(rateXZ, rateY * 0.85) * dt;
  const sub = Math.min(12, Math.max(1, Math.ceil(maxStep / 0.18)));
  const h = dt / sub;
  const dxScale = rateXZ * h;
  const dyScale = rateY * h;
  const dPhiScale = speedScale * h;
  const n = particles.length;

  for (let s = 0; s < sub; s++) {
    for (let i = 0; i < n; i++) {
      const q = particles[i];
      q.x += q.vx * dxScale;
      q.z += q.vz * dxScale;
      q.y += q.vy * dyScale;
      q.phi += q.omega * dPhiScale;

      // Rimbalzo elastico contro la parete cilindrica laterale r = rLim (controllo al quadrato nel caso comune).
      const rr2 = q.x * q.x + q.z * q.z;
      if (rr2 > rLim2) {
        const rr = Math.sqrt(rr2);
        const invR = 1 / rr;
        const nx = q.x * invR;
        const nz = q.z * invR;
        const rRef = rr < 2 * rLim ? 2 * rLim - rr : rLim;
        q.x = nx * rRef;
        q.z = nz * rRef;
        const vn = q.vx * nx + q.vz * nz;
        if (vn > 0) {
          q.vx -= 2 * vn * nx;
          q.vz -= 2 * vn * nz;
        }
      }

      // Rimbalzo elastico contro il fondo (yMin) e la faccia inferiore del pistone (yMax).
      if (q.y < yMin) {
        q.y = yMin + (yMin - q.y);
        q.vy = q.vy < 0 ? -q.vy : q.vy;
        if (q.y > yMax) q.y = yMax;
      } else if (q.y > yMax) {
        q.y = yMax - (q.y - yMax);
        q.vy = q.vy > 0 ? -q.vy : q.vy;
        if (q.y < yMin) q.y = yMin;
      }
    }
  }
}

// Velocità istantanea effettiva scalata per T (normalizzata intorno a ~1.0 a 300 K).
export function particleSpeed(q, T) {
  return q.speed0 * Math.sqrt(Math.max(10, T) / 300);
}
