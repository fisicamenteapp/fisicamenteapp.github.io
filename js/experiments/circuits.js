import { clamp, deg, tn } from '../core/math.js';
import { palette, drawPlaneGrid } from '../core/manim.js';
import { Stage, C as Ccol, CT } from '../core/annot.js';
import { camera3d, orbit3d } from '../core/view3d.js';
import { solveCircuit, stepCircuit, rcAcSteadyQ, traceSpan } from './circuits-phys.js';
import { KEY, uElec, to3D, advanceFlow, drawSchema, drawBench, drawSide, drawTraces, drawPotLegend } from './circuits-draw.js';

const stage = new Stage();
let lastState = null;
let lastParams = null;
let lastV3 = null;
let hoverTarget = null;
let zones = [];   // scritte «Carica» e «Scarica»: si toccano come il deviatore

const isRC = p => p.scene === 'rc';
const isAC = p => p.scene === 'rc_ac';
const hasCap = p => p.scene === 'rc' || p.scene === 'rc_ac';
const hasR2 = p => p.scene !== 'rc' && p.scene !== 'rc_ac';
const narrow = () => typeof window !== 'undefined' && window.innerWidth < 1100;
const tight = () => typeof window !== 'undefined' && window.innerWidth < 1600;   // in «Dimostra» i passaggi tolgono circa un terzo della larghezza
const hasR3 = p => p.scene === 'mixed';

// Inizializza le posizioni di default delle sonde (voltmetro +/− e amperometro) per la topologia scelta.
function defaultProbes(p, sol) {
  const byNode = id => sol.nodes.find(n => n.id === id) ?? sol.nodes[0];
  const byBranch = id => sol.branches.find(b => b.id === id) ?? sol.branches[0];
  let nP = 'n_a', nN = 'n_b', br = 'b_top';
  if (p.scene === 'parallel') { nP = 'n_a'; nN = 'n_b'; br = 'b_r2'; }
  else if (p.scene === 'mixed') { nP = 'n_a'; nN = 'n_b'; br = 'b_r3'; }
  else if (p.scene === 'rc' || p.scene === 'rc_ac') { nP = 'n_c'; nN = 'n_gnd'; br = 'b_bot'; }
  const np = byNode(nP), nn = byNode(nN), nb = byBranch(br);
  return {
    vPos: { x: np.x, y: np.y, nodeId: np.id, wireId: null, segIdx: 0, u: 0 },
    vNeg: { x: nn.x, y: nn.y, nodeId: nn.id, wireId: null, segIdx: 0, u: 0 },
    amp: { x: nb.x, y: nb.y, branchId: nb.id, wireId: null, segIdx: 0, u: 0 },
  };
}

// Risolve le coordinate mondo di un aggancio lungo un segmento di filo.
function wirePoint(sol, wireId, segIdx, u) {
  const w = sol.wires.find(o => o.id === wireId);
  if (!w || !w.pts || segIdx < 0 || segIdx >= w.pts.length - 1) return null;
  const [x0, y0] = w.pts[segIdx], [x1, y1] = w.pts[segIdx + 1];
  const t = clamp(u ?? 0, 0, 1);
  return { wire: w, x: x0 + (x1 - x0) * t, y: y0 + (y1 - y0) * t };
}

// Proietta un punto schermo (mx, my) sul segmento più vicino di tutti i fili sol.wires.
function snapToWire(mx, my, cam, wires, maxPx = 44) {
  let best = null, bestD = maxPx;
  for (const w of wires) {
    const pts = w.pts;
    if (!pts || pts.length < 2) continue;
    for (let i = 0; i < pts.length - 1; i++) {
      const [x0, y0] = pts[i], [x1, y1] = pts[i + 1];
      const [sx0, sy0] = cam.toScreen(x0, y0);
      const [sx1, sy1] = cam.toScreen(x1, y1);
      const dx = sx1 - sx0, dy = sy1 - sy0;
      const len2 = dx * dx + dy * dy;
      const u = len2 > 1e-9 ? clamp(((mx - sx0) * dx + (my - sy0) * dy) / len2, 0, 1) : 0;
      const px = sx0 + dx * u, py = sy0 + dy * u;
      const d = Math.hypot(mx - px, my - py);
      if (d < bestD) {
        bestD = d;
        best = {
          wireId: w.id,
          segIdx: i,
          u,
          x: x0 + (x1 - x0) * u,
          y: y0 + (y1 - y0) * u,
          dist: d,
        };
      }
    }
  }
  return best;
}

function syncProbes(st, p, sol) {
  if (!st.probes || st.probeScene !== p.scene) {
    st.probes = defaultProbes(p, sol);
    st.probeScene = p.scene;
    return;
  }
  for (const key of ['vPos', 'vNeg']) {
    const pr = st.probes[key];
    if (pr.nodeId) {
      const n = sol.nodes.find(o => o.id === pr.nodeId);
      if (n) { pr.x = n.x; pr.y = n.y; }
    } else if (pr.wireId) {
      const wp = wirePoint(sol, pr.wireId, pr.segIdx, pr.u);
      if (wp) { pr.x = wp.x; pr.y = wp.y; }
    }
  }
  const amp = st.probes.amp;
  if (amp.branchId) {
    const b = sol.branches.find(o => o.id === amp.branchId);
    if (b) { amp.x = b.x; amp.y = b.y; }
  } else if (amp.wireId) {
    const wp = wirePoint(sol, amp.wireId, amp.segIdx, amp.u);
    if (wp) { amp.x = wp.x; amp.y = wp.y; }
  }
}

/* ================= Interazione (interruttori 2D/3D, sonde) ================= */

function hitTest(sx, sy, cam, p, st) {
  if (!st || !p) return null;

  const sol = solveCircuit(p, st);
  const proj = (x, y) => (p.show3d && lastV3 && typeof lastV3.p === 'function'
    ? cam.toScreen(...lastV3.p(...to3D(x, y)))
    : cam.toScreen(x, y));

  // Sonde trascinabili (solo in Schema 2D)
  if (!p.show3d && p.showProbes && st.probes) {
    for (const key of ['vPos', 'vNeg', 'amp']) {
      const pr = st.probes[key];
      const [px, py] = cam.toScreen(pr.x, pr.y);
      if (Math.hypot(sx - px, sy - py) <= 26) return { kind: 'probe', key };
    }
  }

  for (const z of zones) if (sx >= z.x0 && sx <= z.x1 && sy >= z.y0 && sy <= z.y1) return { kind: 'mode', mode: z.mode };

  // Interruttori e deviatore (cliccabili sia in Schema 2D che in Fisico 3D!)
  for (const c of sol.components) {
    if (c.type === 'switch') {
      const [cx, cy] = proj(c.x, c.y);
      if (Math.hypot(sx - cx, sy - cy) <= 28) return { kind: 'switch', id: c.id };
    }
    if (c.type === 'deviator') {
      const [mx, my] = proj(c.x, c.y);
      if (Math.hypot(sx - mx, sy - my) <= 34) return { kind: 'deviator', id: c.id, comp: c };
    }
  }
  return null;
}

// Il deviatore è scattato: il transitorio riparte da qui, dalla tensione che C ha adesso.
function newMode(st, p) { st.tMode = st.t; st.vMode = st.q / (p.C * 1e-6); st.clean = true; }

function toggleRCMode(st, p, next = null) {
  const mode = next ?? (st.rcMode === 'charge' ? 'discharge' : st.rcMode === 'discharge' ? 'open' : 'charge');
  if (mode !== st.rcMode) newMode(st, p);
  st.rcMode = mode;
  p.rcMode = mode;
}

/* ================= Esperimento esportato ================= */

const CIRCUITS = {
  id: 'circuits',
  title: 'Circuiti e condensatore',
  subtitle: 'Schema e banco 3D · Ohm, Kirchhoff, RC e alternata AC',

  params: [
    { key: 'scene', type: 'select', label: 'Circuito', value: 'rc', refit: true, options: [
      { value: 'series', label: 'Resistenze in serie' },
      { value: 'parallel', label: 'Resistenze in parallelo' },
      { value: 'mixed', label: 'Circuito misto (R₁ + R₂ ∥ R₃)' },
      { value: 'rc', label: 'Circuito RC (carica / scarica)' },
      { value: 'rc_ac', label: 'Circuito RC in alternata (AC)' },
    ] },
    { key: 'rcMode', showIf: isRC, type: 'select', label: 'Deviatore RC', value: 'charge', tune: true, options: [
      { value: 'charge', label: 'Carica (collegato a ε)' },
      { value: 'discharge', label: 'Scarica (a massa)' },
      { value: 'open', label: 'Aperto (carica ferma)' },
    ] },
    { key: 'freq', showIf: isAC, label: 'Frequenza f', short: 'f', unit: 'Hz', min: 0.05, max: 5, step: 0.05, value: 0.5, quick: true, tune: true },
    { key: 'emf', label: 'F.e.m. del generatore ε', short: 'ε', unit: 'V', min: 1, max: 24, step: 0.5, value: 12, quick: true, tune: true },
    { key: 'ri', label: 'Resistenza interna rᵢ', unit: 'Ω', min: 0, max: 50, step: 0.5, value: 0, tune: true },
    { key: 'R1', label: 'Resistenza R₁', unit: 'Ω', min: 10, max: 1000, step: 10, value: 200, quick: true, tune: true },
    { key: 'R2', showIf: hasR2, label: 'Resistenza R₂', unit: 'Ω', min: 10, max: 1000, step: 10, value: 300, quick: true, tune: true },
    { key: 'R3', showIf: hasR3, label: 'Resistenza R₃', unit: 'Ω', min: 10, max: 1000, step: 10, value: 600, tune: true },
    { key: 'C', showIf: hasCap, label: 'Capacità C', unit: 'µF', min: 100, max: 20000, step: 100, value: 5000, quick: true, tune: true },
    { key: 'q0Frac', showIf: isRC, label: 'Carica iniziale q₀ / Q∞', unit: '%', min: 0, max: 100, step: 5, value: 0 },
    { key: 'show3d', type: 'toggle', label: 'Banco 3D', value: false, live: true, refit: true },
    { key: 'showProbes', type: 'toggle', label: 'Voltmetro e amperometro', value: false, live: true },
    { key: 'showKirchhoff', type: 'toggle', label: 'Leggi di Kirchhoff', value: false, live: true },
    { key: 'showEnergy', type: 'toggle', label: 'Bilancio / Fasori', value: true, live: true, refit: true },
    { key: 'showPot', type: 'toggle', label: 'Colore del potenziale', value: true, live: true },
    { key: 'showTrace', showIf: hasCap, type: 'toggle', label: 'Grafici V_C(t) e I(t)', value: true, live: true, refit: true },
  ],

  presets: [
    { label: 'RC: carica da zero (τ = 1 s)', values: { scene: 'rc', rcMode: 'charge', emf: 12, ri: 0, R1: 200, C: 5000, q0Frac: 0, showTrace: true, showEnergy: true, showKirchhoff: false, showProbes: false } },
    { label: 'RC: scarica da 12 V (τ = 1 s)', values: { scene: 'rc', rcMode: 'discharge', emf: 12, ri: 0, R1: 200, C: 5000, q0Frac: 100, showTrace: true, showEnergy: true, showKirchhoff: false, showProbes: false } },
    { label: 'RC: vista fisica 3D (carica)', values: { scene: 'rc', rcMode: 'charge', emf: 12, ri: 0, R1: 200, C: 5000, q0Frac: 0, show3d: true, showTrace: true, showKirchhoff: false, showProbes: false } },
    { label: 'AC: taglio f = f_c (φ = −45°)', values: { scene: 'rc_ac', emf: 12, ri: 0, R1: 200, C: 1600, freq: 0.5, showTrace: true, showEnergy: true, showKirchhoff: false, showProbes: false } },
    { label: 'AC: bassa frequenza (V_C ≈ ε)', values: { scene: 'rc_ac', emf: 12, ri: 0, R1: 200, C: 1600, freq: 0.1, showTrace: true, showEnergy: true, showKirchhoff: false, showProbes: false } },
    { label: 'AC: alta frequenza (filtro passa-basso)', values: { scene: 'rc_ac', emf: 12, ri: 0, R1: 200, C: 1600, freq: 2.5, showTrace: true, showEnergy: true, showKirchhoff: false, showProbes: false } },
    { label: 'Serie: partitore 1 : 2', values: { scene: 'series', emf: 12, ri: 0, R1: 100, R2: 200, showKirchhoff: true, showEnergy: true, showProbes: false } },
    { label: 'Generatore reale (f.e.m. + rᵢ)', values: { scene: 'series', emf: 12, ri: 20, R1: 40, R2: 60, showKirchhoff: true, showEnergy: true, showProbes: false } },
    { label: 'Parallelo: nodi e partitore di I', values: { scene: 'parallel', emf: 12, ri: 0, R1: 100, R2: 300, showKirchhoff: true, showEnergy: true, showProbes: false } },
    { label: 'Misto: 100 Ω in serie a 300 Ω ∥ 600 Ω', values: { scene: 'mixed', emf: 12, ri: 0, R1: 100, R2: 300, R3: 600, showKirchhoff: true, showEnergy: true, showProbes: false } },
  ],

  view(p) {
    const deriving = typeof document !== 'undefined' && document.body.classList.contains('deriving');
    const mobile = typeof window !== 'undefined' && window.innerWidth <= 680;
    const sheetOpen = typeof document !== 'undefined' && document.body.classList.contains('insp-open');
    if (p.show3d) {
      const graphs = hasCap(p) && p.showTrace;
      if (mobile) return { xmin: -3.35, xmax: 3.1, ymin: graphs && !sheetOpen ? -3.6 : -1.9, ymax: 1.7 };
      // Il banco sta tutto a sinistra delle formule chiave (circa 320 px), con lo spazio per le scritte accanto alle resistenze.
      const W = typeof window !== 'undefined' ? window.innerWidth : 1280, xmin = -3.55;   // l'angolo del piano più vicino a chi guarda sporge oltre il generatore
      return { xmin, xmax: sheetOpen || deriving ? 3.5 : xmin + 5.8 * (W - 48) / Math.max(300, W - 480), ymin: graphs ? -3.0 : -1.55, ymax: graphs ? 1.5 : 1.85 };
    }
    // In «Dimostra» la scena sta accanto ai passaggi; sotto i 1600 px scende sotto le formule chiave, senza grafici.
    if (deriving) return tight() ? { xmin: -6.3, xmax: 3.9, ymin: -2.4, ymax: 5.2 } : { xmin: -5.4, xmax: 5.75, ymin: hasCap(p) && p.showTrace ? -4.75 : -2.45, ymax: 3.15 };
    if (mobile) {
      return {
        xmin: -6.5,
        xmax: 6.3,
        ymin: sheetOpen ? -2.6 : ((hasCap(p) && p.showTrace) ? -6.2 : -2.6),
        ymax: 3.55,
      };
    }
    const xmax = hasCap(p) && narrow() ? 9.4 : isAC(p) ? 7.4 : p.showEnergy ? 8.7 : narrow() ? 8.7 : 7.4;   // a destra restano le formule chiave
    const xmin = p.showPot ? -6.6 : -5.5;   // il ramo del generatore resta a destra dei cursori
    const ymin = (hasCap(p) && p.showTrace) ? -4.6 : -2.5;
    const ymax = 2.5;
    return { xmin, xmax, ymin, ymax };
  },

  drawBackground(ctx, cam, colors) {
    const M = palette(colors);
    if (lastParams?.show3d || (lastV3 && (lastV3.k ?? 0) > 0.001)) {
      ctx.clearRect(0, 0, cam.w, cam.h);
      return;
    }
    ctx.fillStyle = M.bg;
    ctx.fillRect(0, 0, cam.w, cam.h);
    drawPlaneGrid(ctx, cam, M);
  },

  orbit(dx, dy, p) {
    return orbit3d('circuits', !!p.show3d, dx, dy);
  },

  init(p) {
    const C_F = p.C * 1e-6;
    const ac = isAC(p);
    const freq = Math.max(0.05, p.freq ?? 0.5);
    const Rtot = Math.max(1, p.R1) + Math.max(0, p.ri);
    const q0 = ac
      ? rcAcSteadyQ(p.emf, Rtot, C_F, freq, 0)
      : (isRC(p) ? C_F * p.emf * (p.q0Frac / 100) : 0);
    const v0 = q0 / C_F;
    const st = {
      t: 0, f0: 0, f1: 0, f2: 0, f3: 0, fg: 0,
      swMain: true, sw1: true, sw2: true, sw3: true,
      rcMode: p.rcMode ?? 'charge',
      q: q0, Wgen: 0, EJ: 0,
      U0: isRC(p) && !ac ? q0 * q0 / (2 * C_F) : 0, tMode: 0, vMode: v0, clean: true,   // energia di partenza del condensatore; istante e V_C dell'ultimo cambio
      trVin: [[0, ac ? 0 : p.rcMode === 'charge' ? p.emf : null]],
      trVC: [[0, v0]],
      trI: [],
      probes: null, probeScene: null,
    };
    const sol = solveCircuit(p, st);
    st.trI.push([0, sol.I * 1000]);
    syncProbes(st, p, sol);
    lastState = st;
    lastParams = p;
    if (!p.show3d) lastV3 = null;
    return st;
  },

  step(st, dt, p) {
    stepCircuit(st, dt, p);
    advanceFlow(st, solveCircuit(p, st), dt / this.timeScale(st, p));
  },

  retune(st, p, old) {
    if (isRC(p)) {
      const mode = p.rcMode ?? st.rcMode;
      if (mode !== st.rcMode) newMode(st, p);
      else if (old && ['R1', 'C', 'emf', 'ri'].some(k => p[k] !== old[k])) st.clean = false;   // τ è cambiato a metà: niente segno del 63%
      st.rcMode = mode;
      // Cambiare C a carica fissa richiede lavoro dall'esterno: il bilancio riparte da qui.
      if (old && p.C !== old.C && !isAC(p)) { st.U0 = st.q * st.q / (2 * p.C * 1e-6); st.Wgen = 0; st.EJ = 0; st.tMode = st.t; }
    }
    const sol = solveCircuit(p, st);
    syncProbes(st, p, sol);
    // Prima della partenza i grafici ricominciano dal valore nuovo, senza un salto verticale a t = 0.
    if (hasCap(p) && st.t === 0) {
      st.trVin = [[0, isAC(p) ? 0 : st.rcMode === 'charge' ? p.emf : null]];
      st.trVC = [[0, sol.VC]]; st.trI = [[0, sol.I * 1000]];
      st.clean = true;
    }
  },

  done: () => false,

  // Una finestra dei grafici si riempie sempre in circa 6 s veri, qualunque sia τ; il passo la segue (l'integrazione è esatta).
  timeScale(st, p) { return hasCap(p) ? traceSpan(p) / 6 : 1; },
  get dt() { return lastParams && hasCap(lastParams) ? traceSpan(lastParams) / 900 : 1 / 480; },

  sample(st, p) {
    const sol = solveCircuit(p, st);
    return {
      t: st.t,
      VC: sol.VC, V1: sol.V1, Vterm: sol.Vterm,
      I: sol.I * 1000, I1: sol.I1 * 1000, I2: sol.I2 * 1000,
      Wgen: st.Wgen * 1000, UC: (sol.UC ?? 0) * 1000, EJ: st.EJ * 1000,
    };
  },

  graphs: [
    { title: 'Tensioni', series: [
      { key: 'VC', label: 'V_C (V)', color: 'vel' },
      { key: 'V1', label: 'V₁ (V)', color: 'normal' },
      { key: 'Vterm', label: 'V_mors (V)', color: 'tension', dash: [4, 4] },
    ] },
    { title: 'Correnti', series: [
      { key: 'I', label: 'I (mA)', color: 'acc' },
      { key: 'I1', label: 'I₁ (mA)', color: 'vel' },
      { key: 'I2', label: 'I₂ (mA)', color: 'normal' },
    ] },
    { title: 'Energia', series: [
      { key: 'Wgen', label: 'W_gen (mJ)', color: 'tension', dash: [5, 4] },
      { key: 'UC', label: 'U_C (mJ)', color: 'vel' },
      { key: 'EJ', label: 'E_Joule (mJ)', color: 'weight' },
    ] },
  ],

  pointerHover({ sx, sy, api }) {
    hoverTarget = hitTest(sx, sy, api.cam, lastParams, lastState);
  },

  cursorAt({ sx, sy, api }) {
    const h = hitTest(sx, sy, api.cam, lastParams, lastState);
    if (!h) return null;
    return h.kind === 'probe' ? 'grab' : 'pointer';
  },

  pointerDown({ sx, sy, api }) {
    const st = lastState, p = lastParams;
    const h = hitTest(sx, sy, api.cam, p, st);
    if (!h) return null;

    if (h.kind === 'mode') {
      toggleRCMode(st, p, h.mode);
      api.refresh();
      return { move() {}, up() {} };
    }

    if (h.kind === 'switch') {
      st[h.id] = !st[h.id];
      api.refresh();
      return { move() {}, up() {} };
    }

    if (h.kind === 'deviator') {
      if (!p.show3d) {
        const [cx, cy] = api.cam.toScreen(...h.comp.cPos);
        const [dx, dy] = api.cam.toScreen(...h.comp.dPos);
        if (Math.hypot(sx - cx, sy - cy) < 22 && st.rcMode !== 'charge') toggleRCMode(st, p, 'charge');
        else if (Math.hypot(sx - dx, sy - dy) < 22 && st.rcMode !== 'discharge') toggleRCMode(st, p, 'discharge');
        else toggleRCMode(st, p);
      } else {
        toggleRCMode(st, p);
      }
      api.refresh();
      return { move() {}, up() {} };
    }

    if (h.kind === 'probe') {
      const pr = st.probes[h.key];
      return {
        move({ wx, wy, sx: mx, sy: my }) {
          const sol = solveCircuit(p, st);
          if (h.key === 'amp') {
            let best = null, bestD = 26;
            for (const b of sol.branches) {
              const [bx, by] = api.cam.toScreen(b.x, b.y);
              const d = Math.hypot(mx - bx, my - by);
              if (d < bestD) { bestD = d; best = b; }
            }
            if (best) {
              pr.x = best.x; pr.y = best.y;
              pr.branchId = best.id; pr.wireId = null; pr.segIdx = 0; pr.u = 0;
            } else {
              const ws = snapToWire(mx, my, api.cam, sol.wires, 44);
              if (ws) {
                pr.x = ws.x; pr.y = ws.y;
                pr.branchId = null; pr.wireId = ws.wireId; pr.segIdx = ws.segIdx; pr.u = ws.u;
              } else {
                pr.x = wx; pr.y = wy;
                pr.branchId = null; pr.wireId = null; pr.segIdx = 0; pr.u = 0;
              }
            }
          } else {
            let best = null, bestD = 26;
            for (const n of sol.nodes) {
              const [nx, ny] = api.cam.toScreen(n.x, n.y);
              const d = Math.hypot(mx - nx, my - ny);
              if (d < bestD) { bestD = d; best = n; }
            }
            if (best) {
              pr.x = best.x; pr.y = best.y;
              pr.nodeId = best.id; pr.wireId = null; pr.segIdx = 0; pr.u = 0;
            } else {
              const ws = snapToWire(mx, my, api.cam, sol.wires, 44);
              if (ws) {
                pr.x = ws.x; pr.y = ws.y;
                pr.nodeId = null; pr.wireId = ws.wireId; pr.segIdx = ws.segIdx; pr.u = ws.u;
              } else {
                pr.x = wx; pr.y = wy;
                pr.nodeId = null; pr.wireId = null; pr.segIdx = 0; pr.u = 0;
              }
            }
          }
          api.refresh();
        },
        up() {},
      };
    }
    return null;
  },

  draw(P, st, p, ui = {}) {
    lastState = st;
    lastParams = p;
    const S = stage.begin(P, ui), M = S.M;
    const sol = solveCircuit(p, st);
    syncProbes(st, p, sol);

    const V = camera3d(S, 'circuits', !!p.show3d, -52 * deg, -15 * deg, { up: 'z' });
    const k3 = V.k ?? 0;
    lastV3 = k3 > 0.001 ? V : null;

    const compact = P.cam.w <= 680, deriving = document.body.classList.contains('deriving');
    zones = [];
    if (k3 > 0.001) drawBench(P, V, S, st, p, sol, { zones });
    else {
      if (p.showPot && !S.snap && !deriving) drawPotLegend(P, S, sol.emf, !!sol.ac);
      drawSchema(P, S, st, p, sol, { hover: hoverTarget, zones });
      if (p.showEnergy && !S.snap && !deriving && !compact) drawSide(P, S, st, sol, p.showKirchhoff);
    }
    if (hasCap(p) && p.showTrace && !S.snap && !(deriving && tight())) drawTraces(P, S, st, p, sol, k3 > 0.001);
  },

  formulas(st, p) {
    const sol = solveCircuit(p, st);
    const Ic = s => Ccol(KEY.I, s);
    const Vc = s => Ccol(KEY.V, s);
    const Pc = s => Ccol('weight', s);

    if (p.scene === 'rc_ac') {
      const phiIDeg = (sol.phiI * 180) / Math.PI;
      const phiCDeg = (sol.phiC * 180) / Math.PI;
      return [
        { h: 'Circuito RC in alternata (AC)' },
        { key: true, tex: `f_c = \\frac{1}{2\\pi R_{\\text{tot}} C} = ${tn(sol.fc, 2)}\\ \\mathrm{Hz}` },
        { tex: `Z = \\sqrt{R_{\\text{tot}}^2 + X_C^2} = ${tn(sol.Z, 1)}\\ \\Omega` },
        { key: true, tex: `X_C = \\frac{1}{\\omega C} = ${tn(sol.XC, 1)}\\ \\Omega` },
        { tex: `\\varphi_C = -${tn(Math.abs(phiCDeg), 1)}^\\circ\\qquad \\varphi_I = +${tn(phiIDeg, 1)}^\\circ` },
        { key: true, tex: `${Ic('I_0')} = \\frac{\\varepsilon_0}{Z} = ${uElec(sol.I0, 'A', 2)}` },
        { tex: `${Vc('V_{C,0}')} = ${tn(sol.VC0, 2)}\\ \\mathrm{V}` },
        { tex: `P_{\\text{med}} = \\tfrac{1}{2}\\varepsilon_0 I_0 \\cos\\varphi_I = ${uElec(sol.Pmed, 'W', 2)}` },
        { h: 'Valori istantanei' },
        { tex: `\\varepsilon(t) = ${tn(sol.vin, 2)}\\ \\mathrm{V}\\qquad ${Vc('V_C(t)')} = ${tn(sol.VC, 2)}\\ \\mathrm{V}` },
        { tex: `${Ic('I(t)')} = ${uElec(sol.I, 'A', 2)}\\qquad q(t) = ${uElec(sol.q, 'C', 2)}` },
      ];
    }

    if (p.scene === 'rc') {
      const modeName = sol.rcMode === 'charge' ? 'Carica' : sol.rcMode === 'discharge' ? 'Scarica' : 'Aperto';
      const pct = sol.Qinf > 1e-12 ? (sol.q / sol.Qinf) * 100 : 0;
      return [
        { h: `Transitorio RC (${modeName})` },
        { key: true, tex: `\\tau = ${sol.ri > 1e-6 && sol.rcMode === 'charge' ? '(R+r_i)C' : 'RC'} = ${uElec(sol.tau, 's', 2)}` },
        // Le letture sono già sul circuito: in vista restano le leggi.
        { key: true, tex: `${Vc('V_C')} = \\frac{q}{C}` },
        { key: true, tex: `${Ic('I')} = ${sol.rcMode === 'open' ? '0' : sol.rcMode === 'discharge' ? `-\\frac{${Vc('V_C')}}{R}` : `\\frac{\\varepsilon - ${Vc('V_C')}}{${sol.ri > 1e-6 ? 'R + r_i' : 'R'}}`}` },
        { tex: `${Vc('V_C')} = ${tn(sol.VC, 2)}\\ \\mathrm{V}\\quad (${tn(pct, 1)}\\%)` },
        { tex: `${Ic('I')} = ${uElec(sol.I, 'A', 2)}\\qquad q = ${uElec(sol.q, 'C', 2)}` },
        { tex: `Q_\\infty = C\\varepsilon = ${uElec(sol.Qinf, 'C', 2)}\\qquad t / \\tau = ${tn(sol.tau > 0 ? (st.t - (st.tMode ?? 0)) / sol.tau : 0, 2)}${st.tMode > 0 ? '\\ \\text{(dal cambio)}' : ''}` },
        { h: 'Bilancio energetico' },
        { tex: `U_C = \\tfrac{1}{2}CV_C^2 = ${uElec(sol.UC, 'J', 2)}` },
        { tex: `${Pc('E_J')} = ${uElec(st.EJ, 'J', 2)}\\qquad W_{\\text{gen}} = ${uElec(st.Wgen, 'J', 2)}` },
        { tex: `W_{\\text{gen}} = \\Delta U_C + E_J\\qquad \\Delta U_C = ${uElec(sol.UC - (st.U0 ?? 0), 'J', 2)}` },
        sol.rcMode === 'charge' && !(st.U0 > 1e-12) && !(st.tMode > 0) && { tex: `\\text{a carica completa: }50\\%\\text{ in }C,\\ 50\\%\\text{ in }R` },
      ].filter(Boolean);
    }

    if (p.scene === 'series') {
      return [
        { h: 'Resistenze in serie' },
        { key: true, tex: `R_{\\text{eq}} = R_1 + R_2 = ${tn(sol.Req, 1)}\\ \\Omega` },
        { key: true, tex: !sol.swMain ? `\\text{S aperto: }${Ic('I')} = 0` : `${Ic('I')} = \\frac{\\varepsilon}{R_{\\text{eq}}${sol.ri > 1e-6 ? '+r_i' : ''}} = ${uElec(sol.I, 'A', 2)}` },
        { tex: `${Vc('V_1')} = ${tn(sol.V1, 2)}\\ \\mathrm{V}\\qquad ${Vc('V_2')} = ${tn(sol.V2, 2)}\\ \\mathrm{V}` },
        sol.ri > 1e-6 && { tex: `V_{\\text{mors}} = \\varepsilon - Ir_i = ${tn(sol.Vterm, 2)}\\ \\mathrm{V}` },
        { h: 'Potenza' },
        { tex: `P_{\\text{gen}} = \\varepsilon I = ${uElec(sol.Pgen, 'W', 2)}\\qquad P_{\\text{est}} = ${uElec(sol.Pext, 'W', 2)}` },
        sol.ri > 1e-6 && { tex: `\\eta = \\frac{P_{\\text{est}}}{P_{\\text{gen}}} = ${tn(sol.Pgen > 0 ? (sol.Pext / sol.Pgen) * 100 : 0, 1)}\\%` },
      ].filter(Boolean);
    }

    if (p.scene === 'parallel') {
      return [
        { h: 'Resistenze in parallelo' },
        { key: true, tex: sol.sw1 && sol.sw2 ? `R_{\\text{eq}} = ${tn(sol.Req, 1)}\\ \\Omega` : `\\text{un ramo solo: }R = ${isFinite(sol.Req) ? `${tn(sol.Req, 1)}\\ \\Omega` : '\\infty'}` },
        { key: true, tex: !sol.swMain ? `\\text{S aperto: }${Ic('I')} = 0` : `${Ic('I')} = ${Ic('I_1')} + ${Ic('I_2')} = ${uElec(sol.I1, 'A', 1)} + ${uElec(sol.I2, 'A', 1)} = ${uElec(sol.I, 'A', 1)}` },
        sol.swMain && sol.I1 > 0 && sol.I2 > 0
          ? { tex: `${Vc('V_{AB}')} = V_1 = V_2 = ${tn(sol.Vterm, 2)}\\ \\mathrm{V}` }
          : { tex: `${Vc('V_1')} = R_1I_1 = ${tn(sol.V1, 2)}\\ \\mathrm{V}\\qquad ${Vc('V_2')} = R_2I_2 = ${tn(sol.V2, 2)}\\ \\mathrm{V}` },
        { h: 'Potenza' },
        { tex: `P_{\\text{gen}} = ${uElec(sol.Pgen, 'W', 2)}\\qquad P_1 = ${uElec(sol.powers[0].P, 'W', 2)}\\quad P_2 = ${uElec(sol.powers[1].P, 'W', 2)}` },
      ];
    }

    return [
      { h: 'Circuito misto (R₁ in serie a R₂ ∥ R₃)' },
      // Con un interruttore aperto la legge del parallelo non vale più: si scrive ciò che resta.
      { key: true, tex: `${sol.sw3 ? '' : '\\text{S}_3\\text{ aperto: }'}R_{\\parallel} = ${sol.sw3 ? '' : 'R_2 = '}${tn(sol.Rpar, 1)}\\ \\Omega\\qquad R_{\\text{eq}} = R_1 + R_{\\parallel} = ${tn(sol.Req, 1)}\\ \\Omega` },
      { key: true, tex: !sol.swMain ? `\\text{S aperto: }${Ic('I')} = 0` : `${Ic('I')} = ${uElec(sol.I, 'A', 2)}` },
      { tex: `I_2 = ${uElec(sol.I2, 'A', 2)}\\quad I_3 = ${uElec(sol.I3, 'A', 2)}` },
      { tex: `${Vc('V_1')} = ${tn(sol.V1, 2)}\\ \\mathrm{V}\\qquad ${Vc('V_{AB}')} = ${tn(sol.V2, 2)}\\ \\mathrm{V}` },
      { h: 'Potenza' },
      { tex: `P_{\\text{gen}} = ${uElec(sol.Pgen, 'W', 2)}\\qquad P_{\\text{est}} = ${uElec(sol.Pext, 'W', 2)}` },
    ];
  },

  derivation(p, st) {
    if (p.scene === 'rc_ac') {
      return {
        id: 'ac', title: 'Impedenza e sfasamento RC in AC',
        steps: [
          { tex: '\\varepsilon(t) = V_R(t) + V_C(t)', note: 'Somma dei fasori: V_R in fase con I, V_C in ritardo di 90°' },
          { tex: 'V_{R,0} = ' + CT('acc', 'I_0') + ' R, \\qquad V_{C,0} = ' + CT('acc', 'I_0') + ' X_C', note: 'Con reattanza capacitiva X_C = 1 / (ω C)' },
          { tex: '\\varepsilon_0^2 = V_{R,0}^2 + V_{C,0}^2 = ' + CT('acc', 'I_0^2') + '(R^2 + X_C^2)', note: 'Teorema di Pitagora sui fasori ortogonali' },
          { tex: 'Z = \\frac{\\varepsilon_0}{' + CT('acc', 'I_0') + '} = \\sqrt{R^2 + X_C^2}', note: 'Definizione di impedenza totale Z del circuito RC' },
          { tex: '\\tan\\varphi_C = -\\frac{V_{R,0}}{V_{C,0}} = -\\omega R C', note: 'Ritardo di fase della tensione V_C rispetto a ε(t)' },
          { tex: 'Z = \\sqrt{R^2 + X_C^2}, \\quad \\tan\\varphi_C = -\\omega R C', note: 'Alla frequenza di taglio f_c = 1/(2πRC) si ha X_C = R e φ_C = −45°' },
          { box: 'Z = \\sqrt{R^2 + X_C^2}, \\quad \\tan\\varphi_C = -\\omega R C', note: 'Alla frequenza di taglio f_c = 1/(2πRC) si ha X_C = R e φ_C = −45°' },
        ],
      };
    }
    if (p.scene === 'rc') {
      const mode = st?.rcMode ?? p.rcMode ?? 'charge';
      if (mode === 'discharge') {
        return {
          id: 'scarica', title: 'Scarica del condensatore RC',
          steps: [
            { tex: CT('vel', 'V_C') + ' + R ' + CT('acc', 'I') + ' = 0', note: 'Legge delle maglie di Kirchhoff nella maglia RC' },
            { tex: '\\frac{q}{C} + R \\frac{dq}{dt} = 0', note: 'Sostituiamo V_C = q/C e I = dq/dt' },
            { tex: '\\frac{dq}{q} = -\\frac{dt}{RC}', note: 'Separiamo le variabili q e t' },
            { tex: '\\ln\\left(\\frac{q}{q_0}\\right) = -\\frac{t}{RC}', note: 'Integriamo da t = 0 (carica q₀) fino a t' },
            { tex: 'q(t) = q_0\\, e^{-t/\\tau}', note: 'Con costante di tempo τ = RC' },
            { box: 'q(t) = q_0\\, e^{-t/\\tau}', note: 'Dopo t = τ resta il 36,8% della carica iniziale' },
          ],
        };
      }
      return {
        id: 'carica', title: 'Carica del condensatore RC',
        steps: [
          { tex: '\\varepsilon - R ' + CT('acc', 'I') + ' - ' + CT('vel', 'V_C') + ' = 0', note: 'Legge delle maglie di Kirchhoff' },
          { tex: '\\varepsilon - R \\frac{dq}{dt} - \\frac{q}{C} = 0', note: 'Sostituiamo I = dq/dt e V_C = q/C' },
          { tex: '\\frac{dq}{C\\varepsilon - q} = \\frac{dt}{RC}', note: 'Separiamo le variabili (Q∞ = C ε)' },
          { tex: '-\\ln\\left(1 - \\frac{q}{C\\varepsilon}\\right) = \\frac{t}{RC}', note: 'Integriamo da q(0) = 0 fino a q(t)' },
          { tex: 'q(t) = C\\varepsilon\\left(1 - e^{-t/\\tau}\\right)', note: 'Con costante di tempo τ = RC' },
          { box: 'q(t) = C\\varepsilon\\left(1 - e^{-t/\\tau}\\right)', note: 'A t = τ il condensatore raggiunge il 63,2% della carica finale' },
        ],
      };
    }
    if (p.scene === 'parallel') {
      return {
        id: 'parallelo', title: 'Resistenza equivalente in parallelo',
        steps: [
          { tex: CT('acc', 'I') + ' = ' + CT('vel', 'I_1') + ' + ' + CT('normal', 'I_2'), note: 'Legge dei nodi di Kirchhoff al nodo A' },
          { tex: '\\frac{V}{R_{\\text{eq}}} = \\frac{V}{R_1} + \\frac{V}{R_2}', note: 'I due rami sono alla stessa tensione V' },
          { indicate: 'V', note: 'Dividiamo entrambi i membri per la tensione V' },
          { tex: '\\frac{1}{R_{\\text{eq}}} = \\frac{1}{R_1} + \\frac{1}{R_2}', note: 'Si sommano le conduttanze 1/R' },
          { tex: 'R_{\\text{eq}} = \\frac{R_1 R_2}{R_1 + R_2}', note: 'Risolviamo per la resistenza equivalente' },
          { box: 'R_{\\text{eq}} = \\frac{R_1 R_2}{R_1 + R_2}', note: 'La resistenza equivalente è sempre minore della più piccola' },
        ],
      };
    }
    if (p.scene === 'series') {
      return {
        id: 'serie', title: 'Resistenze in serie e partitore',
        steps: [
          { tex: '\\varepsilon - ' + CT('vel', 'V_1') + ' - ' + CT('normal', 'V_2') + ' = 0', note: 'Legge delle maglie di Kirchhoff' },
          { tex: '\\varepsilon = ' + CT('acc', 'I') + ' R_1 + ' + CT('acc', 'I') + ' R_2', note: 'La stessa corrente I attraversa entrambe le resistenze' },
          { tex: '\\varepsilon = ' + CT('acc', 'I') + '(R_1 + R_2)', note: 'Raccogliamo la corrente I' },
          { tex: 'R_{\\text{eq}} = R_1 + R_2', note: 'In serie le resistenze si sommano' },
          { tex: CT('vel', 'V_1') + ' = \\varepsilon\\,\\frac{R_1}{R_1 + R_2}', note: 'Sostituiamo I = ε / (R₁ + R₂) in V₁ = I R₁' },
          { box: CT('vel', 'V_1') + ' = \\varepsilon\\,\\frac{R_1}{R_1 + R_2}', note: 'Partitore di tensione: cade più tensione sulla resistenza maggiore' },
        ],
      };
    }
    return {
      id: 'misto', title: 'Riduzione di un circuito misto',
      steps: [
        { tex: '\\frac{1}{R_{\\parallel}} = \\frac{1}{R_2} + \\frac{1}{R_3}', note: 'Prima si riduce il blocco in parallelo R₂ ∥ R₃' },
        { tex: 'R_{\\parallel} = \\frac{R_2 R_3}{R_2 + R_3}', note: 'Resistenza equivalente del parallelo' },
        { tex: 'R_{\\text{eq}} = R_1 + R_{\\parallel}', note: 'Il blocco R∥ è in serie con R₁' },
        { tex: CT('acc', 'I') + ' = \\frac{\\varepsilon}{R_1 + R_{\\parallel}}', note: 'Legge di Ohm sull\'intera maglia' },
        { box: CT('acc', 'I') + ' = \\frac{\\varepsilon}{R_1 + R_{\\parallel}}', note: 'Da I si ricavano V₁ = I R₁ e V_AB = I R∥' },
      ],
    };
  },

  lesson: {
    base: { scene: 'series', rcMode: 'charge', freq: 0.5, emf: 12, ri: 0, R1: 100, R2: 200, R3: 600, C: 5000, q0Frac: 0, show3d: false, showProbes: false, showKirchhoff: false, showEnergy: false, showPot: true, showTrace: true },
    steps: [
      { title: 'Una strada sola', play: true,
        say: 'Le cariche percorrono un solo anello: tutte quelle che entrano in una resistenza ne escono. La corrente $[acc I]$ è la stessa in ogni punto, prima e dopo $R_1$ e $R_2$.' },
      { title: 'La tensione si divide', play: true, set: { R2: 300 }, sym: 'R2', derive: 'serie',
        say: 'Lungo il giro i 12 V del generatore si spendono tutti: $[vel V_1] + [vel V_2] = \\varepsilon$. La corrente è la stessa, quindi la resistenza più grande ne prende di più: $[vel V] = R[acc I]$.',
        goal: { ask: 'Prova tu: cambia $R_2$ finché $[vel V_1]$ è metà della tensione del generatore.', only: ['R2'], test: p => Math.abs(p.R2 - p.R1) < 5,
          ok: 'Con due resistenze uguali la tensione si divide a metà, 6 V e 6 V. Conta il rapporto fra le due, non quanto sono grandi.' } },
      { title: 'Due strade', play: true, set: { scene: 'parallel', R2: 300 },
        say: 'In parallelo ogni resistenza ha ai capi tutti i 12 V. Al nodo la corrente si divide, $[acc I] = [acc I_1] + [acc I_2]$, e ne passa di più dove la resistenza è minore.' },
      { title: 'Più strade, più corrente', play: true, set: { scene: 'parallel', R2: 1000 }, sym: 'R2', derive: 'parallelo',
        say: 'Da sola $R_1$ lascerebbe passare 120 mA. Il secondo ramo non toglie niente al primo: aggiunge la sua corrente.',
        goal: { ask: 'Prova tu: cambia $R_2$ finché la corrente totale $[acc I]$ è 200 mA.', only: ['R2'], test: p => Math.abs(p.emf / p.R1 + p.emf / p.R2 - 0.2) < 0.003,
          ok: 'Con 150 Ω il secondo ramo porta gli 80 mA che mancavano. Insieme valgono 60 Ω, meno della più piccola delle due.' } },
      { title: 'Un pezzo alla volta', play: true, set: { scene: 'mixed', R2: 300 }, derive: 'misto',
        say: 'Un circuito misto si riduce a passi. $R_2$ e $R_3$ in parallelo valgono 200 Ω; in serie con $R_1$ fanno 300 Ω. Ora la corrente è una divisione: $12\\,\\mathrm{V} / 300\\,\\Omega = 40\\,\\mathrm{mA}$.' },
      { title: 'Il generatore vero', play: true, set: { R1: 40, R2: 60, ri: 20 }, sym: 'R1',
        say: 'Anche il generatore ha una piccola resistenza $r_i$. Quando passa corrente una parte dei 12 V si perde lì dentro, e ai morsetti ne arrivano meno: $[vel V_{\\mathrm{mors}}] = \\varepsilon - r_i[acc I]$.',
        goal: { ask: 'Prova tu: cambia $R_1$ finché ai morsetti arrivano 11 V.', only: ['R1'], test: p => Math.abs(p.ri * p.emf / (p.R1 + p.R2 + p.ri) - 1) < 0.045,
          ok: 'Più resistenza fuori, meno corrente, meno tensione persa dentro. Per questo una pila sotto sforzo sembra più scarica.' } },
      { title: 'Il condensatore si riempie', play: true, set: { scene: 'rc', R1: 200 }, derive: 'carica',
        say: 'All’inizio il condensatore è vuoto e la corrente è massima. Man mano che si carica, $[vel V_C]$ si oppone al generatore e la corrente $[acc I] = (\\varepsilon - [vel V_C])/R$ cala fino a spegnersi.' },
      { title: 'Quanto ci mette', set: { scene: 'rc', R1: 200 }, sym: 'R1',
        say: 'Il ritmo lo decide $\\tau = RC$: dopo un tempo $\\tau$ il condensatore è al 63% dei 12 V, dopo $5\\tau$ è carico quasi del tutto. Adesso $\\tau$ è 1 s.',
        goal: { ask: 'Prova tu: cambia $R$ finché la carica è due volte più lenta. Poi premi ▶.', only: ['R1'], test: p => Math.abs(p.R1 - 400) < 15,
          ok: 'Con 400 Ω passa metà della corrente, ma la carica da portare è la stessa: serve il doppio del tempo.' } },
      { title: 'E poi si svuota', play: true, set: { scene: 'rc', R1: 200, rcMode: 'discharge', q0Frac: 100 }, derive: 'scarica',
        say: 'Staccato dal generatore, è il condensatore a spingere le cariche, e la corrente gira al contrario. Il ritmo è lo stesso: dopo un tempo $\\tau$ gli resta il 37% della tensione.' },
    ],
  },

  theory: `
<h2>Circuiti in corrente continua e condensatore RC</h2>
<p>In un circuito elettrico chiuso un generatore mantiene una <b>forza elettromotrice</b> $\\varepsilon$ che mette in moto le cariche nei conduttori. Tocca la pillola <b>3D</b> nella barra in alto per passare dallo schema pulito alla vista fisica 3D con le armature del condensatore e il campo elettrico $\\vec E$.</p>

<h3>Legge di Ohm e generatore reale</h3>
$$\\Delta V = R\\,I \\qquad V_{\\text{mors}} = \\varepsilon - r_i\\,I$$

<h3>Leggi di Kirchhoff</h3>
<ul>
  <li><b>Legge dei nodi</b> (conservazione della carica): $\\sum I_{\\text{in}} = \\sum I_{\\text{out}}$.</li>
  <li><b>Legge delle maglie</b> (conservazione dell'energia): $\\sum \\Delta V = 0$ lungo ogni percorso chiuso.</li>
</ul>

<h3>Serie e parallelo</h3>
$$\\text{Serie: } R_{\\text{eq}} = R_1 + R_2 \\qquad \\text{Parallelo: } \\frac{1}{R_{\\text{eq}}} = \\frac{1}{R_1} + \\frac{1}{R_2}$$

<h3>Transitorio RC (carica e scarica)</h3>
$$\\text{Carica: } q(t) = C\\varepsilon\\left(1 - e^{-t/\\tau}\\right), \\quad I(t) = \\frac{\\varepsilon}{R}e^{-t/\\tau}, \\quad \\tau = RC$$
$$\\text{Scarica: } q(t) = q_0\\,e^{-t/\\tau}, \\quad I(t) = -\\frac{V_0}{R}e^{-t/\\tau}$$
<p>In carica da zero il generatore compie un lavoro $W_{\\text{gen}} = C\\varepsilon^2$: esattamente <b>metà</b> ($U_C = \\frac{1}{2}C\\varepsilon^2$) si accumula nel campo elettrico tra le armature e l'altra <b>metà</b> ($E_J = \\frac{1}{2}C\\varepsilon^2$) si dissipa per effetto Joule su $R$.</p>

<h3>Circuito RC in corrente alternata (AC)</h3>
<p>Con un generatore sinusoidale $\\varepsilon(t) = \\varepsilon_0 \\sin(\\omega t)$ ($\\omega = 2\\pi f$), il condensatore oppone una <b>reattanza capacitiva</b> $X_C = \\frac{1}{\\omega C}$ e la tensione ai suoi capi $V_C$ è in ritardo di $90^\\circ$ rispetto alla corrente $I$. Usando i <b>fasori</b> (vettori rotanti a velocità $\\omega$), le ampiezze soddisfano:</p>
$$Z = \\sqrt{R_{\\text{tot}}^2 + X_C^2}, \\qquad I_0 = \\frac{\\varepsilon_0}{Z}, \\qquad \\tan\\varphi_C = -\\omega R_{\\text{tot}} C$$
<p>Il circuito si comporta da <b>filtro passa-basso</b>: sotto la frequenza di taglio $f_c = \\frac{1}{2\\pi R_{\\text{tot}} C}$ la tensione $V_C$ segue quasi fedelmente $\\varepsilon(t)$; sopra $f_c$ viene attenuata e ritarda fino a $90^\\circ$. A $f = f_c$ vale $X_C = R_{\\text{tot}}$, $V_{C,0} = \\varepsilon_0 / \\sqrt{2}$ e $\\varphi_C = -45^\\circ$.</p>

<h3>Prova con la simulazione</h3>
<ol>
  <li>Premi <b>3D</b> nella barra in alto (e ruota la scena trascinando lo sfondo) per vedere il campo elettrico 3D nascere tra le piastre del condensatore durante la carica.</li>
  <li>Tocca il <b>deviatore</b> (o le scritte Carica e Scarica) e osserva come $V_C(t)$ insegue la tensione del generatore.</li>
  <li>Nello schema accendi <b>Voltmetro e amperometro</b> e trascina i puntali del voltmetro ($+$/$-$) e la pinza dell'amperometro sui vari nodi e rami.</li>
</ol>

<h3>Esercizi</h3>
<details><summary>1. Un condensatore da $5000\\ \\mu\\text{F}$ viene caricato attraverso $R = 200\\ \\Omega$ con $\\varepsilon = 12\\ \\text{V}$. Calcola $\\tau$, $Q_\\infty$ e $V_C$ a $t = 1\\ \\text{s}$.</summary>
<p>$\\tau = 1\\ \\text{s}$; $Q_\\infty = 60\\ \\text{mC}$; $V_C(\\tau) = 12(1 - e^{-1}) \\approx 7{,}59\\ \\text{V}$ (63,2%).</p></details>
<details><summary>2. Due resistenze $R_1 = 100\\ \\Omega$ e $R_2 = 300\\ \\Omega$ sono in parallelo a $12\\ \\text{V}$. Calcola $R_{\\text{eq}}$, $I_1$, $I_2$ e $I$.</summary>
<p>$R_{\\text{eq}} = 75\\ \\Omega$; $I_1 = 120\\ \\text{mA}$, $I_2 = 40\\ \\text{mA}$, $I = 160\\ \\text{mA}$.</p></details>
<details><summary>3. Un generatore da $\\varepsilon = 12\\ \\text{V}$ con $r_i = 20\\ \\Omega$ alimenta $R_{\\text{est}} = 100\\ \\Omega$. Calcola $V_{\\text{mors}}$ e il rendimento $\\eta$.</summary>
<p>$I = 100\\ \\text{mA}$; $V_{\\text{mors}} = 10\\ \\text{V}$; $\\eta = 83{,}3\\%$.</p></details>
<details><summary>4. Un circuito RC in AC ha $R = 200\\ \\Omega$ e $C = 1600\\ \\mu\\text{F}$ a $f = 0{,}5\\ \\text{Hz}$ con $\\varepsilon_0 = 12\\ \\text{V}$. Calcola $f_c$, $X_C$, $Z$ e $V_{C,0}$.</summary>
<p>$f_c \\approx 0{,}50\\ \\text{Hz}$; $X_C \\approx 199\\ \\Omega$; $Z \\approx 282\\ \\Omega$; $I_0 \\approx 42{,}5\\ \\text{mA}$; $V_{C,0} \\approx 8{,}46\\ \\text{V}$ ($\\varphi_C \\approx -45^\\circ$).</p></details>
`,
};

export default CIRCUITS;
