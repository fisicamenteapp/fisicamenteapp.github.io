// Modello fisico e geometria per "Circuiti e condensatore".
// Tutte le grandezze interne sono in unità SI (V, Ω, F, A, C, J, W, s), tranne i parametri
// dell'interfaccia per C (espresso in µF per comodità didattica: C_F = p.C * 1e-6).

export const SCENES = ['series', 'parallel', 'mixed', 'rc', 'rc_ac'];

// Stato elettrico e geometria completa di fili, componenti, nodi e interruttori.
export function solveCircuit(p, st) {
  const emf = p.emf;
  const ri = Math.max(0, p.ri);
  const R1 = Math.max(1, p.R1);
  const R2 = Math.max(1, p.R2);
  const R3 = Math.max(1, p.R3);
  const C_F = Math.max(1e-9, p.C * 1e-6);
  const freq = Math.max(0.01, p.freq ?? 0.5);

  const swMain = st?.swMain ?? true;
  const sw1 = st?.sw1 ?? true;
  const sw2 = st?.sw2 ?? true;
  const sw3 = st?.sw3 ?? true;
  const rcMode = st?.rcMode ?? p.rcMode ?? 'charge';
  const q = st?.q ?? 0;
  const t = st?.t ?? 0;

  if (p.scene === 'series') return solveSeries({ emf, ri, R1, R2, swMain });
  if (p.scene === 'parallel') return solveParallel({ emf, ri, R1, R2, swMain, sw1, sw2 });
  if (p.scene === 'mixed') return solveMixed({ emf, ri, R1, R2, R3, swMain, sw3 });
  if (p.scene === 'rc_ac') return solveRCAC({ emf, ri, R1, C_F, freq, swMain, q, t });
  return solveRC({ emf, ri, R1, C_F, rcMode, q });
}

/* ---------------- 1. Serie ---------------- */

function solveSeries({ emf, ri, R1, R2, swMain }) {
  const Req = R1 + R2;
  const Rtot = Req + ri;
  const I = swMain ? emf / Rtot : 0;
  const Vterm = emf - I * ri;      // tensione ai morsetti del generatore
  const V1 = I * R1;
  const V2 = I * R2;
  const VA = swMain ? Vterm : 0; // dopo S, prima di R1 (se S aperto, a massa via R1 e R2)
  const VB = swMain ? V2 : 0;    // tra R1 e R2 (se S aperto, a massa via R2)
  const V0 = 0;

  const Pgen = emf * I;
  const Pri = I * I * ri;
  const PR1 = I * I * R1;
  const PR2 = I * I * R2;
  const Pext = PR1 + PR2;

  const wires = [
    // Morsetto + → interruttore S
    { id: 'w_gen_sw', pts: [[-3.2, 0.55], [-3.2, 1.7], [-2.15, 1.7]], V: Vterm, I, label: 'I' },
    // Interruttore S → R1
    { id: 'w_sw_r1', pts: [[-1.15, 1.7], [-0.15, 1.7]], V: VA, I, label: 'I' },
    // R1 → angolo → R2
    { id: 'w_r1_r2', pts: [[1.35, 1.7], [3.2, 1.7], [3.2, 0.75]], V: VB, I, label: 'I' },
    // R2 → ritorno a massa
    { id: 'w_r2_gnd', pts: [[3.2, -0.75], [3.2, -1.7], [-3.2, -1.7], [-3.2, -0.55]], V: V0, I, label: 'I' },
  ];

  const components = [
    { type: 'gen', id: 'gen', x: -3.2, y: 0, emf, ri, I, Vterm },
    { type: 'switch', id: 'swMain', x: -1.65, y: 1.7, x0: -2.15, x1: -1.15, closed: swMain, label: 'S' },
    { type: 'resistor', id: 'R1', x: 0.6, y: 1.7, orient: 'h', R: R1, I, dV: V1, P: PR1, label: 'R_1' },
    { type: 'resistor', id: 'R2', x: 3.2, y: 0, orient: 'v', R: R2, I, dV: V2, P: PR2, label: 'R_2' },
  ];

  const nodes = [
    { id: 'n_pos', x: -3.2, y: 1.7, V: Vterm, label: '+' },
    { id: 'n_a', x: -0.65, y: 1.7, V: VA, label: 'A' },
    { id: 'n_b', x: 3.2, y: 1.7, V: VB, label: 'B' },
    { id: 'n_gnd', x: 3.2, y: -1.7, V: V0, label: '−' },
    { id: 'n_neg', x: -3.2, y: -1.7, V: V0, label: '0' },
  ];

  const branches = [
    { id: 'b_top', x: 2.3, y: 1.7, I, label: 'I', orient: 'h' },
    { id: 'b_bot', x: 0.0, y: -1.7, I: -I, label: 'I', orient: 'h', absI: I },
    { id: 'b_left', x: -3.2, y: 1.15, I, label: 'I', orient: 'v' },
  ];

  const kirchhoff = {
    nodes: [],
    loops: [
      {
        cx: 0.0, cy: 0.0, rx: 2.15, ry: 1.05,
        eq: ri > 1e-6 ? '\\varepsilon - I r_i - V_1 - V_2 = 0' : '\\varepsilon - V_1 - V_2 = 0',
        active: swMain,
      },
    ],
  };

  return {
    scene: 'series', emf, ri, Req, Rtot, I, I1: I, I2: I, I3: 0,
    Vterm, V1, V2, V3: 0, VC: 0, q: 0, tau: 0, Qinf: 0,
    Pgen, Pri, Pext, powers: [
      { label: 'R_1', P: PR1, color: 'vel' },
      { label: 'R_2', P: PR2, color: 'normal' },
      ...(ri > 1e-6 ? [{ label: 'r_i', P: Pri, color: 'friction' }] : []),
    ],
    wires, components, nodes, branches, kirchhoff,
    swMain,
  };
}

/* ---------------- 2. Parallelo ---------------- */

function solveParallel({ emf, ri, R1, R2, swMain, sw1, sw2 }) {
  const G1 = sw1 ? 1 / R1 : 0;
  const G2 = sw2 ? 1 / R2 : 0;
  const Gtot = G1 + G2;
  const openAll = !swMain || Gtot === 0;
  const Req = Gtot > 0 ? 1 / Gtot : Infinity;
  const Rtot = openAll ? Infinity : Req + ri;
  const I = openAll ? 0 : emf / Rtot;
  const Vterm = emf - I * ri;
  const VA = swMain ? Vterm : ((sw1 || sw2) ? 0 : null);
  const I1 = (swMain && sw1) ? Vterm / R1 : 0;
  const I2 = (swMain && sw2) ? Vterm / R2 : 0;
  const V1 = (swMain && sw1) ? Vterm : 0;
  const V2 = (swMain && sw2) ? Vterm : 0;
  const V0 = 0;

  const Pgen = emf * I;
  const Pri = I * I * ri;
  const PR1 = I1 * I1 * R1;
  const PR2 = I2 * I2 * R2;
  const Pext = PR1 + PR2;

  const wires = [
    // Generatore + → S
    { id: 'w_gen_sw', pts: [[-3.2, 0.55], [-3.2, 1.7], [-2.25, 1.7]], V: Vterm, I, label: 'I' },
    // S → Nodo A
    { id: 'w_sw_a', pts: [[-1.25, 1.7], [0.1, 1.7]], V: VA, I, label: 'I' },
    // Nodo A → S1 (ramo 1)
    { id: 'w_a_s1', pts: [[0.1, 1.7], [0.1, 1.45]], V: VA, I: I1, label: 'I_1' },
    // S1 → R1
    { id: 'w_s1_r1', pts: [[0.1, 0.65], [0.1, 0.35]], V: (swMain && sw1) ? Vterm : 0, I: I1, label: 'I_1' },
    // R1 → Nodo B
    { id: 'w_r1_b', pts: [[0.1, -1.05], [0.1, -1.7]], V: V0, I: I1, label: 'I_1' },
    // Nodo A → angolo 2 → S2 (ramo 2)
    { id: 'w_a_s2', pts: [[0.1, 1.7], [2.9, 1.7], [2.9, 1.45]], V: VA, I: I2, label: 'I_2' },
    // S2 → R2
    { id: 'w_s2_r2', pts: [[2.9, 0.65], [2.9, 0.35]], V: (swMain && sw2) ? Vterm : 0, I: I2, label: 'I_2' },
    // R2 → Nodo B
    { id: 'w_r2_b', pts: [[2.9, -1.05], [2.9, -1.7], [0.1, -1.7]], V: V0, I: I2, label: 'I_2' },
    // Nodo B → Generatore −
    { id: 'w_b_gen', pts: [[0.1, -1.7], [-3.2, -1.7], [-3.2, -0.55]], V: V0, I, label: 'I' },
  ];

  const components = [
    { type: 'gen', id: 'gen', x: -3.2, y: 0, emf, ri, I, Vterm },
    { type: 'switch', id: 'swMain', x: -1.75, y: 1.7, x0: -2.25, x1: -1.25, closed: swMain, label: 'S' },
    { type: 'switch', id: 'sw1', x: 0.1, y: 1.05, y0: 1.45, y1: 0.65, orient: 'v', closed: sw1, label: 'S_1' },
    { type: 'switch', id: 'sw2', x: 2.9, y: 1.05, y0: 1.45, y1: 0.65, orient: 'v', closed: sw2, label: 'S_2' },
    { type: 'resistor', id: 'R1', x: 0.1, y: -0.35, orient: 'v', R: R1, I: I1, dV: V1, P: PR1, label: 'R_1' },
    { type: 'resistor', id: 'R2', x: 2.9, y: -0.35, orient: 'v', R: R2, I: I2, dV: V2, P: PR2, label: 'R_2' },
  ];

  const nodes = [
    { id: 'n_pos', x: -3.2, y: 1.7, V: Vterm, label: '+' },
    { id: 'n_a', x: 0.1, y: 1.7, V: VA, label: 'A', junction: true },
    { id: 'n_b', x: 0.1, y: -1.7, V: V0, label: 'B', junction: true },
    { id: 'n_c', x: 2.9, y: 1.7, V: VA, label: 'C' },
    { id: 'n_neg', x: -3.2, y: -1.7, V: V0, label: '0' },
  ];

  const branches = [
    { id: 'b_main', x: -0.65, y: 1.7, I, label: 'I', orient: 'h' },
    { id: 'b_r1', x: 0.1, y: -1.35, I: I1, label: 'I_1', orient: 'v' },
    { id: 'b_r2', x: 1.5, y: 1.7, I: I2, label: 'I_2', orient: 'h' },
    { id: 'b_bot', x: -1.55, y: -1.7, I: -I, label: 'I', orient: 'h', absI: I },
  ];

  const kirchhoff = {
    nodes: [
      { x: 0.1, y: 1.7, label: 'A', eq: 'I = I_1 + I_2', side: 'above' },
      { x: 0.1, y: -1.7, label: 'B', eq: 'I_1 + I_2 = I', side: 'below' },
    ],
    loops: [
      { cx: -1.55, cy: 0.72, rx: 1.1, ry: 0.72, eq: ri > 1e-6 ? '\\varepsilon - I r_i - V_1 = 0' : '\\varepsilon - V_1 = 0', active: swMain && sw1 },
      { cx: 1.5, cy: 0.0, rx: 0.88, ry: 1.05, eq: 'V_1 = V_2', active: swMain && sw1 && sw2 },
    ],
  };

  return {
    scene: 'parallel', emf, ri, Req, Rtot, I, I1, I2, I3: 0,
    Vterm, V1, V2, V3: 0, VC: 0, q: 0, tau: 0, Qinf: 0,
    Pgen, Pri, Pext, powers: [
      { label: 'R_1', P: PR1, color: 'vel' },
      { label: 'R_2', P: PR2, color: 'normal' },
      ...(ri > 1e-6 ? [{ label: 'r_i', P: Pri, color: 'friction' }] : []),
    ],
    wires, components, nodes, branches, kirchhoff,
    swMain, sw1, sw2,
  };
}

/* ---------------- 3. Misto: R1 in serie a (R2 || R3) ---------------- */

function solveMixed({ emf, ri, R1, R2, R3, swMain, sw3 }) {
  const Rpar = sw3 ? (R2 * R3) / (R2 + R3) : R2;
  const Req = R1 + Rpar;
  const Rtot = Req + ri;
  const I = swMain ? emf / Rtot : 0;
  const Vterm = emf - I * ri;
  const V1 = I * R1;
  const Vpar = I * Rpar;
  const I2 = swMain ? Vpar / R2 : 0;
  const I3 = (swMain && sw3) ? Vpar / R3 : 0;
  const VA = swMain ? Vterm : 0;
  const VB = swMain ? Vpar : 0;
  const V0 = 0;

  const Pgen = emf * I;
  const Pri = I * I * ri;
  const PR1 = I * I * R1;
  const PR2 = I2 * I2 * R2;
  const PR3 = I3 * I3 * R3;
  const Pext = PR1 + PR2 + PR3;

  const wires = [
    // Generatore + → S
    { id: 'w_gen_sw', pts: [[-3.3, 0.55], [-3.3, 1.7], [-2.55, 1.7]], V: Vterm, I, label: 'I' },
    // S → R1
    { id: 'w_sw_r1', pts: [[-1.65, 1.7], [-1.15, 1.7]], V: VA, I, label: 'I' },
    // R1 → Nodo A
    { id: 'w_r1_a', pts: [[0.25, 1.7], [1.05, 1.7]], V: VB, I, label: 'I' },
    // Nodo A → R2 → Nodo B
    { id: 'w_a_r2', pts: [[1.05, 1.7], [1.05, 0.7]], V: VB, I: I2, label: 'I_2' },
    { id: 'w_r2_b', pts: [[1.05, -0.7], [1.05, -1.7]], V: V0, I: I2, label: 'I_2' },
    // Nodo A → S3 → R3 → Nodo B
    { id: 'w_a_s3', pts: [[1.05, 1.7], [3.3, 1.7], [3.3, 1.45]], V: VB, I: I3, label: 'I_3' },
    { id: 'w_s3_r3', pts: [[3.3, 0.65], [3.3, 0.35]], V: (swMain && sw3) ? Vpar : 0, I: I3, label: 'I_3' },
    { id: 'w_r3_b', pts: [[3.3, -1.05], [3.3, -1.7], [1.05, -1.7]], V: V0, I: I3, label: 'I_3' },
    // Nodo B → Generatore −
    { id: 'w_b_gen', pts: [[1.05, -1.7], [-3.3, -1.7], [-3.3, -0.55]], V: V0, I, label: 'I' },
  ];

  const components = [
    { type: 'gen', id: 'gen', x: -3.3, y: 0, emf, ri, I, Vterm },
    { type: 'switch', id: 'swMain', x: -2.1, y: 1.7, x0: -2.55, x1: -1.65, closed: swMain, label: 'S' },
    { type: 'resistor', id: 'R1', x: -0.45, y: 1.7, orient: 'h', R: R1, I, dV: V1, P: PR1, label: 'R_1' },
    { type: 'resistor', id: 'R2', x: 1.05, y: 0.0, orient: 'v', R: R2, I: I2, dV: Vpar, P: PR2, label: 'R_2' },
    { type: 'switch', id: 'sw3', x: 3.3, y: 1.05, y0: 1.45, y1: 0.65, orient: 'v', closed: sw3, label: 'S_3' },
    { type: 'resistor', id: 'R3', x: 3.3, y: -0.35, orient: 'v', R: R3, I: I3, dV: sw3 ? Vpar : 0, P: PR3, label: 'R_3' },
  ];

  const nodes = [
    { id: 'n_pos', x: -3.3, y: 1.7, V: Vterm, label: '+' },
    { id: 'n_a', x: 1.05, y: 1.7, V: VB, label: 'A', junction: true },
    { id: 'n_b', x: 1.05, y: -1.7, V: V0, label: 'B', junction: true },
    { id: 'n_neg', x: -3.3, y: -1.7, V: V0, label: '0' },
  ];

  const branches = [
    { id: 'b_main', x: 0.65, y: 1.7, I, label: 'I', orient: 'h' },
    { id: 'b_r2', x: 1.05, y: -1.2, I: I2, label: 'I_2', orient: 'v' },
    { id: 'b_r3', x: 2.2, y: 1.7, I: I3, label: 'I_3', orient: 'h' },
    { id: 'b_bot', x: -1.1, y: -1.7, I: -I, label: 'I', orient: 'h', absI: I },
  ];

  const kirchhoff = {
    nodes: [
      { x: 1.05, y: 1.7, label: 'A', eq: 'I = I_2 + I_3', side: 'above', dx: 44 },
    ],
    loops: [
      { cx: -1.25, cy: -0.85, rx: 1.5, ry: 0.8, eq: '\\varepsilon - V_1 - V_{AB} = 0', active: swMain },
      { cx: 2.18, cy: 0.0, rx: 0.72, ry: 1.05, eq: 'V_2 = V_3', active: swMain && sw3 },
    ],
  };

  return {
    scene: 'mixed', emf, ri, Req, Rpar, Rtot, I, I1: I, I2, I3,
    Vterm, V1, V2: Vpar, V3: sw3 ? Vpar : 0, VC: 0, q: 0, tau: 0, Qinf: 0,
    Pgen, Pri, Pext, powers: [
      { label: 'R_1', P: PR1, color: 'vel' },
      { label: 'R_2', P: PR2, color: 'normal' },
      ...(sw3 ? [{ label: 'R_3', P: PR3, color: 'applied' }] : []),
      ...(ri > 1e-6 ? [{ label: 'r_i', P: Pri, color: 'friction' }] : []),
    ],
    wires, components, nodes, branches, kirchhoff,
    swMain, sw3,
  };
}

/* ---------------- 4. Circuito RC (carica / aperto / scarica) ---------------- */

function solveRC({ emf, ri, R1, C_F, rcMode, q }) {
  const VC = q / C_F;
  const Rcharge = R1 + ri;
  const Rdis = R1;
  let I = 0;       // corrente nel ramo R-C (+ verso il condensatore, cioè carica)
  let Igen = 0;    // corrente nel generatore
  let Vterm = emf;
  let Vpivot = VC; // potenziale al perno del deviatore
  let tau = (rcMode === 'discharge' ? Rdis : Rcharge) * C_F;
  const Qinf = C_F * emf;

  if (rcMode === 'charge') {
    I = (emf - VC) / Rcharge;
    Igen = I;
    Vterm = emf - Igen * ri;
    Vpivot = Vterm;
  } else if (rcMode === 'discharge') {
    I = -VC / Rdis;
    Igen = 0;
    Vterm = emf;
    Vpivot = 0;
  } else {
    I = 0;
    Igen = 0;
    Vterm = emf;
    Vpivot = VC;
  }

  const VR = I * R1;
  const V0 = 0;
  const Pgen = emf * Igen;
  const Pri = Igen * Igen * ri;
  const PR1 = I * I * R1;
  const UC = 0.5 * q * q / C_F;

  const wires = [
    // Generatore + → contatto Carica
    { id: 'w_gen_c', pts: [[-3.2, 0.55], [-3.2, 1.7], [-1.75, 1.7]], V: Vterm, I: Igen, label: 'I' },
    // Massa → contatto Scarica (montante verticale)
    { id: 'w_gnd_d', pts: [[-1.75, -1.7], [-1.75, 0.85]], V: V0, I: rcMode === 'discharge' ? I : 0, label: 'I' },
    // Perno deviatore → R1
    { id: 'w_piv_r1', pts: [[-0.65, 1.7], [0.25, 1.7]], V: Vpivot, I, label: 'I' },
    // R1 → armatura superiore di C
    { id: 'w_r1_c', pts: [[1.75, 1.7], [3.2, 1.7], [3.2, 0.28]], V: VC, I, label: 'I' },
    // Armatura inferiore di C → nodo scarica → massa
    { id: 'w_c_d', pts: [[3.2, -0.28], [3.2, -1.7], [-1.75, -1.7]], V: V0, I, label: 'I' },
    // Nodo scarica → Generatore −
    { id: 'w_d_gen', pts: [[-1.75, -1.7], [-3.2, -1.7], [-3.2, -0.55]], V: V0, I: Igen, label: 'I' },
  ];

  const components = [
    { type: 'gen', id: 'gen', x: -3.2, y: 0, emf, ri, I: Igen, Vterm },
    { type: 'deviator', id: 'rcMode', x: -1.2, y: 1.45, pivot: [-0.65, 1.7], cPos: [-1.75, 1.7], dPos: [-1.75, 0.85], mode: rcMode },
    { type: 'resistor', id: 'R1', x: 1.0, y: 1.7, orient: 'h', R: R1, I, dV: VR, P: PR1, label: 'R' },
    { type: 'capacitor', id: 'C', x: 3.2, y: 0, orient: 'v', C_F, q, Qinf, VC, I, label: 'C' },
  ];

  const nodes = [
    { id: 'n_pos', x: -3.2, y: 1.7, V: Vterm, label: '+' },
    { id: 'n_piv', x: -0.65, y: 1.7, V: Vpivot, label: 'A' },
    { id: 'n_c', x: 3.2, y: 1.7, V: VC, label: 'B' },
    { id: 'n_gnd', x: 3.2, y: -1.7, V: V0, label: '0' },
  ];

  const branches = [
    { id: 'b_rc', x: 2.5, y: 1.7, I, label: 'I', orient: 'h' },
    { id: 'b_bot', x: 0.7, y: -1.7, I: -I, label: 'I', orient: 'h', absI: I },
    { id: 'b_gen', x: -3.2, y: 1.15, I: Igen, label: 'I_{\\text{gen}}', orient: 'v' },
  ];

  const kirchhoff = {
    nodes: [],
    loops: [
      rcMode === 'discharge'
        ? { cx: 0.75, cy: 0.0, rx: 1.8, ry: 1.05, eq: 'V_C + R\\,I = 0', active: true }
        : { cx: 0.0, cy: 0.0, rx: 2.25, ry: 1.05, eq: ri > 1e-6 ? '\\varepsilon - I(R+r_i) - V_C = 0' : '\\varepsilon - R\\,I - V_C = 0', active: rcMode === 'charge' },
    ],
  };

  return {
    scene: 'rc', emf, ri, Req: R1, Rtot: rcMode === 'discharge' ? Rdis : Rcharge,
    I, Igen, I1: I, I2: 0, I3: 0,
    Vterm, V1: VR, V2: 0, V3: 0, VC, q, Qinf, tau, UC,
    Pgen, Pri, Pext: PR1, powers: [
      { label: 'R', P: PR1, color: 'vel' },
      ...(ri > 1e-6 && rcMode === 'charge' ? [{ label: 'r_i', P: Pri, color: 'friction' }] : []),
    ],
    wires, components, nodes, branches, kirchhoff,
    rcMode,
  };
}

/* ---------------- 5. Circuito RC in corrente alternata (AC) ---------------- */

// Carica di regime istantanea q(t) su C per ε(t) = ε0 sin(ωt).
export function rcAcSteadyQ(emf, Rtot, C_F, freq, t) {
  const omega = 2 * Math.PI * Math.max(0.01, freq);
  const tau = Rtot * C_F;
  const wt = omega * t;
  const k = (C_F * emf) / (1 + (omega * tau) * (omega * tau));
  return k * (Math.sin(wt) - omega * tau * Math.cos(wt));
}

function solveRCAC({ emf, ri, R1, C_F, freq, swMain, q, t }) {
  const omega = 2 * Math.PI * freq;
  const Rtot = R1 + ri;
  const XC = 1 / (omega * C_F);
  const Z = Math.hypot(Rtot, XC);
  const phiI = Math.atan2(XC, Rtot);         // la corrente anticipa ε(t)
  const phiC = -Math.atan(omega * Rtot * C_F); // V_C ritarda rispetto a ε(t)
  const fc = 1 / (2 * Math.PI * Rtot * C_F);
  const I0 = emf / Z;
  const VC0 = I0 * XC;
  const VR0 = I0 * R1;
  const VRtot0 = I0 * Rtot;
  const Pmed = 0.5 * emf * I0 * Math.cos(phiI);

  const vin = emf * Math.sin(omega * t);
  const VC = q / C_F;
  const I = swMain ? (vin - VC) / Rtot : 0;
  const Vterm = vin - I * ri;
  const VR = I * R1;
  const V0 = 0;
  const Qinf = C_F * emf;
  const tau = Rtot * C_F;
  const UC = 0.5 * q * q / C_F;
  const Pgen = vin * I;
  const Pri = I * I * ri;
  const PR1 = I * I * R1;

  const wires = [
    // Generatore AC + → interruttore S
    { id: 'w_gen_sw', pts: [[-3.2, 0.55], [-3.2, 1.7], [-2.15, 1.7]], V: Vterm, I, label: 'I' },
    // Interruttore S → R
    { id: 'w_sw_r1', pts: [[-1.15, 1.7], [-0.07, 1.7]], V: swMain ? Vterm : VC, I, label: 'I' },
    // R → armatura superiore di C
    { id: 'w_r1_c', pts: [[1.37, 1.7], [3.2, 1.7], [3.2, 0.28]], V: VC, I, label: 'I' },
    // Armatura inferiore di C → ritorno a massa → Generatore AC
    { id: 'w_c_gen', pts: [[3.2, -0.28], [3.2, -1.7], [-3.2, -1.7], [-3.2, -0.55]], V: V0, I, label: 'I' },
  ];

  const components = [
    { type: 'gen', id: 'gen', ac: true, x: -3.2, y: 0, emf, freq, vin, ri, I, Vterm },
    { type: 'switch', id: 'swMain', x: -1.65, y: 1.7, x0: -2.15, x1: -1.15, closed: swMain, label: 'S' },
    { type: 'resistor', id: 'R1', x: 0.65, y: 1.7, orient: 'h', R: R1, I, dV: VR, P: PR1, label: 'R' },
    { type: 'capacitor', id: 'C', x: 3.2, y: 0, orient: 'v', C_F, q, Qinf, VC, I, label: 'C' },
  ];

  const nodes = [
    { id: 'n_pos', x: -3.2, y: 1.7, V: Vterm, label: '+' },
    { id: 'n_a', x: -0.62, y: 1.7, V: swMain ? Vterm : VC, label: 'A' },
    { id: 'n_c', x: 3.2, y: 1.7, V: VC, label: 'B' },
    { id: 'n_gnd', x: 3.2, y: -1.7, V: V0, label: '0' },
  ];

  const branches = [
    { id: 'b_rc', x: 2.35, y: 1.7, I, label: 'I', orient: 'h' },
    { id: 'b_bot', x: 0.0, y: -1.7, I: -I, label: 'I', orient: 'h', absI: I },
    { id: 'b_gen', x: -3.2, y: 1.15, I, label: 'I', orient: 'v' },
  ];

  const kirchhoff = {
    nodes: [],
    loops: [
      {
        cx: 0.0, cy: 0.0, rx: 2.25, ry: 1.05,
        eq: ri > 1e-6 ? '\\varepsilon(t) - I(R+r_i) - V_C = 0' : '\\varepsilon(t) - R\\,I - V_C = 0',
        active: swMain,
      },
    ],
  };

  return {
    scene: 'rc_ac', ac: true, emf, ri, Req: R1, Rtot,
    freq, omega, XC, Z, phiI, phiC, fc,
    I0, VC0, VR0, VRtot0, Pmed, vin,
    I, Igen: I, I1: I, I2: 0, I3: 0,
    Vterm, V1: VR, V2: 0, V3: 0, VC, q, Qinf, tau, UC,
    Pgen, Pri, Pext: PR1, powers: [
      { label: 'R', P: PR1, color: 'vel' },
      ...(ri > 1e-6 ? [{ label: 'r_i', P: Pri, color: 'friction' }] : []),
    ],
    wires, components, nodes, branches, kirchhoff,
    swMain,
  };
}

// Durata (s) mostrata dai grafici sulla scena: il primo numero tondo (1, 2, 5, 10…) che contiene 5τ, o due periodi in alternata.
// A gradini, così trascinando R o C si vede la curva allungarsi, invece di vedere cambiare solo i numeri dell'asse.
export function traceSpan(p) {
  const need = (p.scene === 'rc_ac' ? 2 / Math.max(0.05, p.freq ?? 0.5)
    : (Math.max(1, p.R1) + (p.rcMode === 'discharge' ? 0 : Math.max(0, p.ri))) * p.C * 1e-6 * 5) * 0.999;
  const d = 10 ** Math.floor(Math.log10(need));
  return [1, 2, 5, 10].find(k => k * d >= need) * d;
}
// Campioni dei grafici: circa 500 per finestra (la corrente in mA). Crescono solo in coda, così la moviola li ritrova.
function trace(st, p, sol, vin) {
  const last = st.trVC?.[st.trVC.length - 1];
  if (!last || st.t - last[0] < traceSpan(p) / 500) return;
  st.trVin.push([st.t, vin]); st.trVC.push([st.t, sol.VC]); st.trI.push([st.t, sol.I * 1000]);
}

// Avanzamento esatto dello stato nel passo dt (nessuna instabilità anche con τ piccolo).
export function stepCircuit(st, dt, p) {
  if (dt <= 0) return;
  const emf = p.emf;
  const ri = Math.max(0, p.ri);
  const R1 = Math.max(1, p.R1);
  const C_F = Math.max(1e-9, p.C * 1e-6);

  if (p.scene === 'rc_ac') {
    const freq = Math.max(0.01, p.freq ?? 0.5);
    const omega = 2 * Math.PI * freq;
    const Rtot = R1 + ri;
    const tau = Rtot * C_F;
    const swMain = st.swMain ?? true;
    // Sotto-passi per tracce e bilanci energetici lisci anche a frequenze elevate.
    const nSub = Math.min(16, Math.max(1, Math.ceil(dt * freq * 48)));
    const h = dt / nSub;
    const wtScale = 1 / (1 + (omega * tau) * (omega * tau));

    for (let k = 0; k < nSub; k++) {
      const t0 = st.t;
      const t1 = t0 + h;
      const q0 = st.q;
      const vin0 = emf * Math.sin(omega * t0);
      const vin1 = emf * Math.sin(omega * t1);

      if (swMain) {
        let q1;
        if (h / tau < 0.35) {
          // RK4 ad alta precisione per dt piccolo rispetto a τ
          const f = (tt, qq) => (emf * Math.sin(omega * tt) - qq / C_F) / Rtot;
          const k1 = f(t0, q0);
          const k2 = f(t0 + 0.5 * h, q0 + 0.5 * h * k1);
          const k3 = f(t0 + 0.5 * h, q0 + 0.5 * h * k2);
          const k4 = f(t1, q0 + h * k3);
          q1 = q0 + (h / 6) * (k1 + 2 * k2 + 2 * k3 + k4);
        } else {
          // Soluzione analitica esatta sul passo [t0, t1] (stabile per qualsiasi τ)
          const e1 = Math.exp(-h / tau);
          const s0 = Math.sin(omega * t0) - omega * tau * Math.cos(omega * t0);
          const s1 = Math.sin(omega * t1) - omega * tau * Math.cos(omega * t1);
          q1 = q0 * e1 + C_F * emf * wtScale * (s1 - e1 * s0);
        }
        const i0 = (vin0 - q0 / C_F) / Rtot;
        const i1 = (vin1 - q1 / C_F) / Rtot;
        st.q = q1;
        st.Wgen += 0.5 * (vin0 * i0 + vin1 * i1) * h;
        st.EJ += 0.5 * (i0 * i0 + i1 * i1) * Rtot * h;
      }
      st.t = t1;
    }

    const sol = solveCircuit(p, st);
    trace(st, p, sol, sol.vin);
    return;
  }

  if (p.scene === 'rc') {
    const mode = st.rcMode ?? p.rcMode ?? 'charge';
    const q0 = st.q;
    if (mode === 'charge') {
      const Rtot = R1 + ri;
      const tau = Rtot * C_F;
      const Qinf = C_F * emf;
      const e1 = Math.exp(-dt / tau);
      const q1 = Qinf + (q0 - Qinf) * e1;
      const dq = q1 - q0;
      const dE_J = ((Qinf - q0) ** 2 / (2 * C_F)) * (1 - e1 * e1);
      st.q = q1;
      st.Wgen += emf * dq;
      st.EJ += dE_J;
    } else if (mode === 'discharge') {
      const tau = R1 * C_F;
      const e1 = Math.exp(-dt / tau);
      const q1 = q0 * e1;
      const dE_J = (q0 * q0 / (2 * C_F)) * (1 - e1 * e1);
      st.q = q1;
      st.EJ += dE_J;
    }
    const sol = solveCircuit(p, st);
    st.t += dt;
    const vin = mode === 'charge' ? emf : null;   // staccato: niente curva
    trace(st, p, sol, vin);
    return;
  }

  // DC resistivo: accumula lavoro del generatore ed energia dissipata per Joule.
  const sol = solveCircuit(p, st);
  st.Wgen += sol.Pgen * dt;
  st.EJ += (sol.Pext + sol.Pri) * dt;
  st.t += dt;
}

// Formattazione compatta e pulita per grandezze elettriche (auto-scala mA/µA, mC/µC, mJ/µJ, mW/W).
export function fmtElec(val, unit, dec = 2) {
  const a = Math.abs(val);
  if (unit === 'A') {
    if (a < 1e-6 && a > 0) return { v: val * 1e6, u: 'μA', d: dec };
    if (a < 0.9995) return { v: val * 1000, u: 'mA', d: dec };
    return { v: val, u: 'A', d: dec };
  }
  if (unit === 'C') {
    if (a < 1e-3) return { v: val * 1e6, u: 'μC', d: dec };
    return { v: val * 1000, u: 'mC', d: dec };
  }
  if (unit === 'J') {
    if (a < 1e-3 && a > 0) return { v: val * 1e6, u: 'μJ', d: dec };
    if (a < 1) return { v: val * 1000, u: 'mJ', d: dec };
    return { v: val, u: 'J', d: dec };
  }
  if (unit === 'W') {
    if (a < 1 && a > 0) return { v: val * 1000, u: 'mW', d: dec };
    return { v: val, u: 'W', d: dec };
  }
  if (unit === 's') {
    if (a < 0.5 && a > 0) return { v: val * 1000, u: 'ms', d: 1 };
    return { v: val, u: 's', d: dec };
  }
  return { v: val, u: unit, d: dec };
}
