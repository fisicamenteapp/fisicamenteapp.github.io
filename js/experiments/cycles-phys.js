// Fisica rigorosa dei cicli termodinamici reversibili su gas ideale:
// - Macchina di Carnot (motore termico, senso orario)
// - Frigorifero / Pompa di calore (Carnot inverso, senso antiorario)
// - Ciclo rettangolare didattico (2 isobare + 2 isocore, senso orario)
// Unità interne coerenti con gas-phys.js: V in L, p in kPa, T in K, n in mol.
// Identità esatta: 1 kPa · 1 L = 1 J.

import { clamp } from '../core/math.js';
import {
  R_GAS, KPA_PER_ATM, N_PARTICLES, CYL_RNORM,
  gasProps, createParticles, stepParticles, particleSpeed, toC, fmtEnergy, fmtPressure,
} from './gas-phys.js';

export {
  R_GAS, KPA_PER_ATM, N_PARTICLES, CYL_RNORM,
  gasProps, createParticles, stepParticles, particleSpeed, toC, fmtEnergy, fmtPressure,
};

export const CYCLE_DURATION = 6.0; // s per un ciclo completo (4 rami da 1,5 s ciascuno)

// Tipi di trasformazione con nome breve in italiano
export const KIND_LABEL = {
  isothermal: 'isoterma',
  adiabatic: 'adiabatica',
  isobaric: 'isobara',
  isochoric: 'isocora',
};

// Costruisce i 4 vertici, i 4 rami con bilanci esatti (Q, W, ΔU, ΔS) e le grandezze globali del ciclo.
export function computeCycle(p) {
  const n = clamp(p.n ?? 1.0, 0.2, 4.0);
  const g = { ...gasProps(p.gasType), n };
  const { gamma, cV, cp } = g;
  const scene = p.scene || 'carnot';

  let verts = [];
  let branches = [];
  let TH = 600, TC = 300;
  let QH = 0, QC = 0, Wnet = 0;
  let eta = 0, etaCarnot = 0, copFridge = 0, copPump = 0;
  let dUcycle = 0, dScycle = 0;
  let clockwise = true;

  if (scene === 'carnot' || scene === 'fridge') {
    TH = clamp(Math.max(p.TH ?? 600, (p.TC ?? 300) + 10), 150, 1000);
    TC = clamp(Math.min(p.TC ?? 300, TH - 10), 100, 990);
    const rIso = clamp(p.rIso ?? 2.5, 1.2, 5.0);
    const rAd = Math.pow(TH / TC, 1 / (gamma - 1));

    // Scala il volume minimo Vmin affinché i volumi restino leggibili anche ad alto rapporto TH/TC
    const vSpread = rIso * rAd;
    const vMin = vSpread > 10 ? clamp(28 / vSpread, 0.8, 4.0) : 4.0;
    const vMax = vMin * vSpread;
    const vHighIso = vMin * rIso;        // fine espansione isoterma a TH
    const vLowIso = vMin * rAd;          // fine espansione adiabatica da vMin (punto a TC)

    const mkState = (name, V, T) => ({ name, V, T, p: (n * R_GAS * T) / V });

    if (scene === 'carnot') {
      clockwise = true;
      // A(TH, vMin) -> B(TH, vHighIso) -> C(TC, vMax) -> D(TC, vLowIso) -> A
      const A = mkState('A', vMin, TH);
      const B = mkState('B', vHighIso, TH);
      const C = mkState('C', vMax, TC);
      const D = mkState('D', vLowIso, TC);
      verts = [A, B, C, D];

      const Q_AB = n * R_GAS * TH * Math.log(B.V / A.V);
      const W_AB = Q_AB;
      const dU_AB = 0;
      const dS_AB = Q_AB / TH;

      const dU_BC = n * cV * (C.T - B.T);
      const W_BC = -dU_BC;
      const Q_BC = 0;
      const dS_BC = 0;

      const Q_CD = n * R_GAS * TC * Math.log(D.V / C.V);
      const W_CD = Q_CD;
      const dU_CD = 0;
      const dS_CD = Q_CD / TC;

      const dU_DA = n * cV * (A.T - D.T);
      const W_DA = -dU_DA;
      const Q_DA = 0;
      const dS_DA = 0;

      branches = [
        { from: A, to: B, kind: 'isothermal', label: 'Espansione isoterma', reservoir: 'hot', Q: Q_AB, W: W_AB, dU: dU_AB, dS: dS_AB },
        { from: B, to: C, kind: 'adiabatic',  label: 'Espansione adiabatica', reservoir: 'none', Q: Q_BC, W: W_BC, dU: dU_BC, dS: dS_BC },
        { from: C, to: D, kind: 'isothermal', label: 'Compressione isoterma', reservoir: 'cold', Q: Q_CD, W: W_CD, dU: dU_CD, dS: dS_CD },
        { from: D, to: A, kind: 'adiabatic',  label: 'Compressione adiabatica', reservoir: 'none', Q: Q_DA, W: W_DA, dU: dU_DA, dS: dS_DA },
      ];

      QH = Q_AB;
      QC = Q_CD; // negativo (ceduto a TC)
      Wnet = W_AB + W_BC + W_CD + W_DA;
      eta = QH > 0 ? Wnet / QH : 0;
      etaCarnot = 1 - TC / TH;
    } else {
      clockwise = false;
      // Carnot inverso (antiorario):
      // A(TC, vLowIso) -> B(TC, vMax) [isoterma assorbe QC>0]
      // B(TC, vMax)    -> C(TH, vHighIso) [adiabatica comp.]
      // C(TH, vHighIso)-> D(TH, vMin) [isoterma cede QH<0]
      // D(TH, vMin)    -> A(TC, vLowIso) [adiabatica esp.]
      const A = mkState('A', vLowIso, TC);
      const B = mkState('B', vMax, TC);
      const C = mkState('C', vHighIso, TH);
      const D = mkState('D', vMin, TH);
      verts = [A, B, C, D];

      const Q_AB = n * R_GAS * TC * Math.log(B.V / A.V); // > 0 (assorbito da sorgente fredda)
      const W_AB = Q_AB;
      const dU_AB = 0;
      const dS_AB = Q_AB / TC;

      const dU_BC = n * cV * (C.T - B.T);
      const W_BC = -dU_BC;
      const Q_BC = 0;
      const dS_BC = 0;

      const Q_CD = n * R_GAS * TH * Math.log(D.V / C.V); // < 0 (ceduto a sorgente calda)
      const W_CD = Q_CD;
      const dU_CD = 0;
      const dS_CD = Q_CD / TH;

      const dU_DA = n * cV * (A.T - D.T);
      const W_DA = -dU_DA;
      const Q_DA = 0;
      const dS_DA = 0;

      branches = [
        { from: A, to: B, kind: 'isothermal', label: 'Espansione isoterma', reservoir: 'cold', Q: Q_AB, W: W_AB, dU: dU_AB, dS: dS_AB },
        { from: B, to: C, kind: 'adiabatic',  label: 'Compressione adiabatica', reservoir: 'none', Q: Q_BC, W: W_BC, dU: dU_BC, dS: dS_BC },
        { from: C, to: D, kind: 'isothermal', label: 'Compressione isoterma', reservoir: 'hot', Q: Q_CD, W: W_CD, dU: dU_CD, dS: dS_CD },
        { from: D, to: A, kind: 'adiabatic',  label: 'Espansione adiabatica', reservoir: 'none', Q: Q_DA, W: W_DA, dU: dU_DA, dS: dS_DA },
      ];

      QC = Q_AB; // > 0 (assorbito dalla sorgente fredda)
      QH = Q_CD; // < 0 (ceduto alla sorgente calda)
      Wnet = W_AB + W_BC + W_CD + W_DA; // < 0 (lavoro fatto dal gas negativo => |W| ricevuto dall'esterno)
      const absW = Math.abs(Wnet);
      copFridge = absW > 1e-9 ? Math.abs(QC) / absW : 0;
      copPump = absW > 1e-9 ? Math.abs(QH) / absW : 0;
      etaCarnot = 1 - TC / TH;
    }

    dUcycle = branches.reduce((acc, b) => acc + b.dU, 0);
    dScycle = branches.reduce((acc, b) => acc + b.dS, 0);
  } else {
    // Ciclo rettangolare didattico: 2 isocore + 2 isobare (orario)
    clockwise = true;
    const V1raw = clamp(p.V1 ?? 8, 3, 24);
    const V2raw = clamp(p.V2 ?? 16, 4, 28);
    const V1 = Math.min(V1raw, V2raw - 2);
    const V2 = Math.max(V2raw, V1 + 2);
    const p1raw = clamp(p.p1 ?? 200, 50, 700);
    const p2raw = clamp(p.p2 ?? 400, 100, 900);
    const p1 = Math.min(p1raw, p2raw - 40);
    const p2 = Math.max(p2raw, p1 + 40);

    const mkVP = (name, V, pr) => ({ name, V, p: pr, T: (pr * V) / (n * R_GAS) });
    const A = mkVP('A', V1, p1);
    const B = mkVP('B', V1, p2);
    const C = mkVP('C', V2, p2);
    const D = mkVP('D', V2, p1);
    verts = [A, B, C, D];

    TC = A.T; // T_min
    TH = C.T; // T_max

    const Q_AB = n * cV * (B.T - A.T);
    const W_AB = 0;
    const dU_AB = Q_AB;
    const dS_AB = n * cV * Math.log(B.T / A.T);

    const Q_BC = n * cp * (C.T - B.T);
    const W_BC = p2 * (V2 - V1);
    const dU_BC = n * cV * (C.T - B.T);
    const dS_BC = n * cp * Math.log(C.T / B.T);

    const Q_CD = n * cV * (D.T - C.T);
    const W_CD = 0;
    const dU_CD = Q_CD;
    const dS_CD = n * cV * Math.log(D.T / C.T);

    const Q_DA = n * cp * (A.T - D.T);
    const W_DA = p1 * (V1 - V2);
    const dU_DA = n * cV * (A.T - D.T);
    const dS_DA = n * cp * Math.log(A.T / D.T);

    branches = [
      { from: A, to: B, kind: 'isochoric', label: 'Riscaldamento isocoro', reservoir: 'hot', Q: Q_AB, W: W_AB, dU: dU_AB, dS: dS_AB },
      { from: B, to: C, kind: 'isobaric',  label: 'Espansione isobara',    reservoir: 'hot', Q: Q_BC, W: W_BC, dU: dU_BC, dS: dS_BC },
      { from: C, to: D, kind: 'isochoric', label: 'Raffreddamento isocoro', reservoir: 'cold', Q: Q_CD, W: W_CD, dU: dU_CD, dS: dS_CD },
      { from: D, to: A, kind: 'isobaric',  label: 'Compressione isobara',   reservoir: 'cold', Q: Q_DA, W: W_DA, dU: dU_DA, dS: dS_DA },
    ];

    QH = Q_AB + Q_BC; // calore assorbito totale > 0
    QC = Q_CD + Q_DA; // calore ceduto totale < 0
    Wnet = W_BC + W_DA; // = (p2 - p1)(V2 - V1)
    eta = QH > 0 ? Wnet / QH : 0;
    etaCarnot = TH > 0 ? 1 - TC / TH : 0;
    dUcycle = branches.reduce((acc, b) => acc + b.dU, 0);
    dScycle = branches.reduce((acc, b) => acc + b.dS, 0);
  }

  // Calcola il campionamento ad alta risoluzione dei 4 rami
  const curves = branches.map(b => sampleBranch(b, g, 48));

  // Limiti del ciclo per cilindro e grafico p-V
  let vMinC = Infinity, vMaxC = -Infinity, pMaxC = -Infinity, tMinC = Infinity, tMaxC = -Infinity;
  for (const v of verts) {
    if (v.V < vMinC) vMinC = v.V;
    if (v.V > vMaxC) vMaxC = v.V;
    if (v.p > pMaxC) pMaxC = v.p;
    if (v.T < tMinC) tMinC = v.T;
    if (v.T > tMaxC) tMaxC = v.T;
  }

  return {
    scene,
    gas: g,
    clockwise,
    verts,
    branches,
    curves,
    TH, TC,
    QH, QC, Wnet,
    eta, etaCarnot,
    copFridge, copPump,
    dUcycle, dScycle,
    vMin: vMinC,
    vMax: vMaxC,
    pMax: pMaxC,
    tMin: tMinC,
    tMax: tMaxC,
  };
}

// Campiona un ramo esatto p(V) tra b.from e b.to.
export function sampleBranch(b, g, count = 48) {
  const pts = [];
  const { from, to, kind } = b;
  const { n, gamma } = g;
  for (let i = 0; i <= count; i++) {
    const u = i / count;
    let V, T, pr;
    if (kind === 'isothermal') {
      // Interpolazione logaritmica su V per spaziatura uniforme lungo l'iperbole
      V = from.V * Math.pow(to.V / from.V, u);
      T = from.T;
      pr = (n * R_GAS * T) / V;
    } else if (kind === 'adiabatic') {
      V = from.V * Math.pow(to.V / from.V, u);
      const ratio = from.V / V;
      pr = from.p * Math.pow(ratio, gamma);
      T = from.T * Math.pow(ratio, gamma - 1);
    } else if (kind === 'isobaric') {
      V = from.V + (to.V - from.V) * u;
      pr = from.p;
      T = (pr * V) / (n * R_GAS);
    } else {
      // isocora
      V = from.V;
      pr = from.p + (to.p - from.p) * u;
      T = (pr * V) / (n * R_GAS);
    }
    pts.push({ V, p: pr, T });
  }
  return pts;
}

// Valuta lo stato termodinamico istantaneo alla fase φ ∈ [0, 4).
// Restituisce anche il ramo attivo (0..3), la frazione u ∈ [0, 1], e i totali cumulati fino a φ.
export function evalAtPhase(cyc, phaseRaw) {
  const phase = ((phaseRaw % 4) + 4) % 4;
  const idx = Math.min(3, Math.floor(phase));
  const u = clamp(phase - idx, 0, 1);
  const b = cyc.branches[idx];
  const { from, to, kind } = b;
  const { n, gamma, cV, cp } = cyc.gas;

  let V, T, pr, Qbr = 0, Wbr = 0, dUbr = 0;
  if (kind === 'isothermal') {
    V = from.V * Math.pow(to.V / from.V, u);
    T = from.T;
    pr = (n * R_GAS * T) / V;
    Qbr = n * R_GAS * T * Math.log(V / from.V);
    Wbr = Qbr;
    dUbr = 0;
  } else if (kind === 'adiabatic') {
    V = from.V * Math.pow(to.V / from.V, u);
    const ratio = from.V / V;
    pr = from.p * Math.pow(ratio, gamma);
    T = from.T * Math.pow(ratio, gamma - 1);
    dUbr = n * cV * (T - from.T);
    Wbr = -dUbr;
    Qbr = 0;
  } else if (kind === 'isobaric') {
    V = from.V + (to.V - from.V) * u;
    pr = from.p;
    T = (pr * V) / (n * R_GAS);
    Wbr = pr * (V - from.V);
    dUbr = n * cV * (T - from.T);
    Qbr = n * cp * (T - from.T);
  } else {
    V = from.V;
    pr = from.p + (to.p - from.p) * u;
    T = (pr * V) / (n * R_GAS);
    Wbr = 0;
    dUbr = n * cV * (T - from.T);
    Qbr = dUbr;
  }

  let Wcum = Wbr, Qcum = Qbr, dUcum = dUbr;
  for (let i = 0; i < idx; i++) {
    Wcum += cyc.branches[i].W;
    Qcum += cyc.branches[i].Q;
    dUcum += cyc.branches[i].dU;
  }

  return {
    phase,
    idx,
    u,
    branch: b,
    V, p: pr, T,
    Qbr, Wbr, dUbr,
    Qcum, Wcum, dUcum,
  };
}

// Limiti "tondi" per gli assi del diagramma p-V (stabili durante la riproduzione).
export function cycleBounds(cyc) {
  const vMaxTarget = cyc.vMax * 1.14;
  const vMag = Math.pow(10, Math.floor(Math.log10(Math.max(1, vMaxTarget))));
  const vNice = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find(m => m * vMag >= vMaxTarget) ?? 10;
  const vMax = vNice * vMag;

  const pMaxTarget = Math.max(150, cyc.pMax * 1.16);
  const pMag = Math.pow(10, Math.floor(Math.log10(pMaxTarget)));
  const pNice = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find(m => m * pMag >= pMaxTarget) ?? 10;
  const pMax = pNice * pMag;

  return { vMin: 0, vMax, pMin: 0, pMax };
}
