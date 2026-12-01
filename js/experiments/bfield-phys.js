// Fisica della magnetostatica: fili rettilinei infiniti, forza di Ampère tra fili, spira circolare e solenoide.
// Tutto in unità SI: coordinate in metri (m), correnti in ampere (A), campi magnetici in tesla (T).
import { clamp, deg, tn } from '../core/math.js';

export const MU0 = 4 * Math.PI * 1e-7;   // T·m/A
export const MU0_2PI = 2e-7;             // µ₀ / (2π)
export const MU0_4PI = 1e-7;             // µ₀ / (4π)

export const RAMP_LO = 2e-6;             // 2 µT (bordo tenue della rampa viola)
export const RAMP_HI = 4e-4;             // 400 µT (punta satura della rampa)
export const rampT = m => Math.min(1, Math.max(0, Math.log(Math.max(m, 1e-12) / RAMP_LO) / Math.log(RAMP_HI / RAMP_LO)));

const SOFT2 = 1e-6;   // protezione da divisione per zero vicino ai conduttori (r² + SOFT2)

export const wireRadius = I => 0.016 + 0.004 * Math.sqrt(Math.abs(I) / 10);

export function newSpec(mode = 'wires') {
  return {
    mode,
    wires: [],
    loop: { I: 10, R: 0.14 },
    solenoid: { I: 10, N: 12, L: 0.50, R: 0.12 },
    compass: { x: 0.16, y: 0.14 },
    probe: { x: 0.20, y: -0.14 },
    show: { lines: true, F: true, showB: false, showCompass: true, probe: true, show3d: false },
    next: 1,
  };
}

export function addWire(spec, w) {
  w.id = 'w' + spec.next++;
  spec.wires.push(w);
  return w;
}

/* ---------------- Calcolo del campo magnetico ---------------- */

// Campo magnetico [Bx, By] in (x, y) generato da un insieme di fili rettilinei infiniti lungo z.
// Convenzione: I > 0 esce dallo schermo (+z, ⊙) → B antiorario; I < 0 entra (-z, ⊗) → B orario.
export function fieldWires2D(wires, x, y, skip = null) {
  let Bx = 0, By = 0;
  for (const w of wires) {
    if (w === skip || Math.abs(w.I) < 1e-9) continue;
    const dx = x - w.x, dy = y - w.y;
    const r2 = dx * dx + dy * dy + SOFT2;
    const k = MU0_2PI * w.I / r2;
    Bx += -k * dy;
    By += k * dx;
  }
  return [Bx, By];
}

// Forza per unità di lunghezza (N/m) agente sul filo `target` per effetto di tutti gli altri fili.
export function forcesOnWire(wires, target) {
  const list = [];
  let Rx = 0, Ry = 0;
  for (const o of wires) {
    if (o === target) continue;
    const dx = target.x - o.x, dy = target.y - o.y;
    const d2 = dx * dx + dy * dy + SOFT2;
    // Correnti equiverse (I_1 * I_2 > 0) si attraggono: verso -d; discordi si respingono: verso +d.
    const k = -MU0_2PI * o.I * target.I / d2;
    const Fx = k * dx, Fy = k * dy;
    list.push({ s: o, F: [Fx, Fy], dist: Math.hypot(dx, dy) });
    Rx += Fx; Ry += Fy;
  }
  return { list, R: [Rx, Ry] };
}

// Campo 3D di una singola spira circolare centrata in (xc, 0, 0), nel piano parallelo a yz (asse x).
// I > 0: al top (xc, +R, 0) corrente uscente (+z, ⊙), al bottom (xc, -R, 0) entrante (-z, ⊗) → B_x > 0.
const LOOP_SEG = 40;
const LOOP_COS = new Float64Array(LOOP_SEG);
const LOOP_SIN = new Float64Array(LOOP_SEG);
for (let i = 0; i < LOOP_SEG; i++) {
  const phi = (i + 0.5) / LOOP_SEG * 2 * Math.PI;
  LOOP_COS[i] = Math.cos(phi);
  LOOP_SIN[i] = Math.sin(phi);
}

function addRingField3D(xc, R, I, x, y, z, out, segs = LOOP_SEG) {
  if (Math.abs(I) < 1e-9 || R <= 1e-5) return;
  const dPhi = 2 * Math.PI / segs;
  const coeff = MU0_4PI * I * R * dPhi;
  const dx = x - xc;
  let bx = 0, by = 0, bz = 0;
  const step = Math.max(1, Math.round(LOOP_SEG / segs));
  for (let i = 0; i < LOOP_SEG; i += step) {
    const c = LOOP_COS[i], s = LOOP_SIN[i];
    // Posizione elemento: (xc, R c, R s); tangente dl/dPhi = (0, -R s, R c).
    const ry = y - R * c, rz = z - R * s;
    const r2 = dx * dx + ry * ry + rz * rz + SOFT2 * 0.4;
    const invR3 = 1 / (r2 * Math.sqrt(r2));
    // (-s, c) × (dx, ry, rz) = (c*rz? No: (0, -s, c) × (dx, ry, rz) = (-s*rz - c*ry, c*dx, s*dx))
    bx += (-s * rz - c * ry) * invR3;
    by += (c * dx) * invR3;
    bz += (s * dx) * invR3;
  }
  const scale = coeff * (segs === LOOP_SEG ? 1 : (LOOP_SEG / Math.ceil(LOOP_SEG / step)) * 1);
  // Se step > 1, ricalcoliamo dPhi effettivo sul numero di campioni usati.
  const used = Math.ceil(LOOP_SEG / step);
  const k = MU0_4PI * I * R * (2 * Math.PI / used);
  void scale;
  out[0] += k * bx;
  out[1] += k * by;
  out[2] += k * bz;
}

export function fieldLoop3D(loop, x, y, z) {
  const out = [0, 0, 0];
  addRingField3D(0, loop.R, loop.I, x, y, z, out, 40);
  return out;
}

export function fieldSolenoid3D(sol, x, y, z) {
  const out = [0, 0, 0];
  const N = Math.max(2, Math.round(sol.N));
  const L = Math.max(0.05, sol.L);
  const segs = N > 16 ? 16 : 20;
  for (let k = 0; k < N; k++) {
    const xk = -L / 2 + (k + 0.5) / N * L;
    addRingField3D(xk, sol.R, sol.I, x, y, z, out, segs);
  }
  return out;
}

// Campo magnetico [Bx, By] sul piano xy (z = 0) per qualunque modalità attiva.
export function fieldAt2D(spec, x, y) {
  if (spec.mode === 'loop') {
    const [bx, by] = fieldLoop3D(spec.loop, x, y, 0);
    return [bx, by];
  }
  if (spec.mode === 'solenoid') {
    const [bx, by] = fieldSolenoid3D(spec.solenoid, x, y, 0);
    return [bx, by];
  }
  return fieldWires2D(spec.wires, x, y);
}

// Campo magnetico [Bx, By, Bz] in 3D.
export function fieldAt3D(spec, x, y, z) {
  if (spec.mode === 'loop') return fieldLoop3D(spec.loop, x, y, z);
  if (spec.mode === 'solenoid') return fieldSolenoid3D(spec.solenoid, x, y, z);
  const [bx, by] = fieldWires2D(spec.wires, x, y);
  return [bx, by, 0];
}

// Riquadro naturale delle sorgenti con margine `m` (metri).
export function sourceBounds(spec, m = 0.22) {
  if (spec.mode === 'loop') {
    const R = spec.loop.R;
    return [-R * 1.4 - m, -R - m, R * 1.4 + m, R + m];
  }
  if (spec.mode === 'solenoid') {
    const hL = spec.solenoid.L / 2, R = spec.solenoid.R;
    return [-hL - m, -R - m, hL + m, R + m];
  }
  if (!spec.wires.length) return [-0.45, -0.32, 0.45, 0.32];
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const w of spec.wires) {
    if (w.x < x0) x0 = w.x; if (w.x > x1) x1 = w.x;
    if (w.y < y0) y0 = w.y; if (w.y > y1) y1 = w.y;
  }
  return [x0 - m, y0 - m, x1 + m, y1 + m];
}

/* ---------------- Tracciamento linee di campo 2D e 3D ---------------- */

function nearConductor2D(spec, x, y) {
  if (spec.mode === 'loop') {
    const R = spec.loop.R;
    return Math.min(Math.hypot(x, y - R), Math.hypot(x, y + R));
  }
  if (spec.mode === 'solenoid') {
    const { N, L, R } = spec.solenoid;
    let d = Infinity;
    for (let k = 0; k < N; k++) {
      const xk = -L / 2 + (k + 0.5) / N * L;
      d = Math.min(d, Math.hypot(x - xk, y - R), Math.hypot(x - xk, y + R));
    }
    return d;
  }
  let d = Infinity;
  for (const w of spec.wires) d = Math.min(d, Math.hypot(x - w.x, y - w.y));
  return d;
}

function traceClosedOrBounded2D(spec, sx, sy, [x0, y0, x1, y1], drag, maxSteps = 1800) {
  const boxSpan = Math.max(x1 - x0, y1 - y0, 1);
  const hMax = drag ? Math.max(0.018, boxSpan / 160) : Math.max(0.012, boxSpan / 240);
  const unit = (px, py, dir) => {
    const [bx, by] = fieldAt2D(spec, px, py);
    const m = Math.hypot(bx, by);
    return m < 1e-12 ? null : [dir * bx / m, dir * by / m];
  };
  const stepFrom = (dir, limit) => {
    let x = sx, y = sy;
    const pts = [[x, y]];
    let closed = false;
    for (let i = 0; i < limit; i++) {
      const near = nearConductor2D(spec, x, y);
      const h = drag ? clamp(near * 0.24, 0.0025, hMax) : clamp(near * 0.16, 0.0018, hMax);
      const u1 = unit(x, y, dir);
      if (!u1) break;
      const u2 = unit(x + u1[0] * h * 0.5, y + u1[1] * h * 0.5, dir);
      if (!u2) break;
      x += u2[0] * h; y += u2[1] * h;
      pts.push([x, y]);
      if (i > 16 && Math.hypot(x - sx, y - sy) < Math.max(h * 1.6, 0.012)) {
        pts.push([sx, sy]);
        closed = true;
        break;
      }
      if (x < x0 || x > x1 || y < y0 || y > y1) break;
    }
    return { pts, closed };
  };

  const fwd = stepFrom(1, maxSteps);
  if (fwd.closed) return { pts: fwd.pts, dir: 1, closed: true };
  const bwd = stepFrom(-1, Math.floor(maxSteps * 0.7));
  if (bwd.closed) return { pts: bwd.pts.reverse(), dir: 1, closed: true };
  const pts = bwd.pts.reverse().slice(0, -1).concat(fwd.pts);
  return { pts, dir: 1, closed: false };
}

export function computeLines2D(spec, box, drag = false) {
  const [x0, y0, x1, y1] = box;
  const out = [];

  if (spec.mode === 'wires') {
    const active = spec.wires.filter(w => Math.abs(w.I) >= 1e-6);
    if (!active.length) return out;

    // Caso 1 filo: circonferenze concentriche esatte fino ai bordi della vista.
    if (active.length === 1) {
      const w = active[0];
      const maxCorner = Math.max(
        Math.hypot(x0 - w.x, y0 - w.y), Math.hypot(x1 - w.x, y0 - w.y),
        Math.hypot(x0 - w.x, y1 - w.y), Math.hypot(x1 - w.x, y1 - w.y),
      );
      const r0 = Math.max(wireRadius(w.I) * 2.1, 0.035);
      const ratio = Math.exp(0.95 / clamp(Math.abs(w.I) / 7, 1.1, 3.8));
      const segs = 72;
      for (let r = r0, k = 0; r <= maxCorner * 1.05 && k < 28; r *= ratio, k++) {
        const pts = [];
        for (let i = 0; i <= segs; i++) {
          const a = -Math.PI / 2 + (i / segs) * 2 * Math.PI;
          pts.push([w.x + r * Math.cos(a), w.y + r * Math.sin(a)]);
        }
        out.push({ pts, dir: Math.sign(w.I) });
      }
      return out;
    }

    // Più fili: semi ordinati + griglia spaziale per evitare duplicati e coprire sia anelli locali sia esterni.
    const span = Math.max(x1 - x0, y1 - y0, 1);
    const cell = Math.max(0.025, span * 0.032);
    const used = new Set();
    const keyOf = (x, y) => `${Math.round(x / cell)},${Math.round(y / cell)}`;
    const hasNear = (x, y) => {
      const gx = Math.round(x / cell), gy = Math.round(y / cell);
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
        if (used.has(`${gx + dx},${gy + dy}`)) return true;
      }
      return false;
    };
    const mark = pts => {
      for (let i = 0; i < pts.length; i += 2) used.add(keyOf(pts[i][0], pts[i][1]));
    };

    const seeds = [];
    const maxK = 10;
    const baseR = active.map(w => Math.max(wireRadius(w.I) * 2.0, 0.032));
    const ratios = active.map(w => Math.exp(1.05 / clamp(Math.abs(w.I) / 8, 1.1, 3.2)));
    for (let k = 0; k < maxK; k++) {
      for (let wi = 0; wi < active.length; wi++) {
        const w = active[wi];
        const r = baseR[wi] * (ratios[wi] ** k);
        if (r > span * 0.65) continue;
        for (const a of [Math.PI, 0, Math.PI / 2, -Math.PI / 2]) {
          seeds.push([w.x + r * Math.cos(a), w.y + r * Math.sin(a)]);
        }
      }
    }
    // Semi tra coppie di fili (asimmetrici rispetto al punto di sella esatto per non fermarsi sul campo nullo).
    for (let i = 0; i < active.length; i++) {
      for (let j = i + 1; j < active.length; j++) {
        const a = active[i], b = active[j];
        for (const f of [0.22, 0.78, 0.36, 0.64]) seeds.push([a.x + (b.x - a.x) * f, a.y + (b.y - a.y) * f]);
      }
    }

    const dragMaxSteps = drag ? 500 : 1500;
    const dragCap = drag ? 26 : 44;
    for (const [sx, sy] of seeds) {
      if (sx < x0 || sx > x1 || sy < y0 || sy > y1) continue;
      if (nearConductor2D(spec, sx, sy) < 0.022 || hasNear(sx, sy)) continue;
      const line = traceClosedOrBounded2D(spec, sx, sy, box, drag, dragMaxSteps);
      if (line.pts.length < 6) continue;
      mark(line.pts);
      out.push(line);
      if (out.length >= dragCap) break;
    }
    return out;
  }

  // Spira o Solenoide: semi simmetrici lungo l'apertura centrale x = 0.
  const cfg = spec.mode === 'loop' ? spec.loop : spec.solenoid;
  if (Math.abs(cfg.I) < 1e-6) return out;
  const R = cfg.R, dir = Math.sign(cfg.I);
  // Asse di simmetria y = 0: linea retta orizzontale lungo l'asse.
  out.push({ pts: [[x0, 0], [(x0 + x1) * 0.5, 0], [x1, 0]], dir });

  const fracs = spec.mode === 'loop'
    ? [0.16, 0.36, 0.54, 0.70, 0.84]
    : [0.18, 0.38, 0.58, 0.76];
  for (const f of fracs) {
    for (const sg of [1, -1]) {
      const line = traceClosedOrBounded2D(spec, 0, sg * f * R, box, drag, 2000);
      if (line.pts.length >= 4) out.push(line);
    }
  }
  return out;
}

export function computeLines3D(spec, box, drag = false) {
  const lines2 = computeLines2D(spec, box, drag);
  const out = [];
  const to3D = (pts, rampFn, zConst = 0, rotAngle = 0) => {
    const n = pts.length;
    const P = new Float32Array(3 * n);
    const R = new Float32Array(n);
    const ca = Math.cos(rotAngle), sa = Math.sin(rotAngle);
    for (let i = 0; i < n; i++) {
      const x = pts[i][0], y0 = pts[i][1];
      const y = rotAngle ? y0 * ca : y0;
      const z = rotAngle ? y0 * sa : zConst;
      P[3 * i] = x; P[3 * i + 1] = y; P[3 * i + 2] = z;
      R[i] = rampFn(x, y, z);
    }
    return { pts: P, ramp: R };
  };

  if (spec.mode === 'wires') {
    const span = Math.max(box[2] - box[0], box[3] - box[1], 0.8);
    const zSpan = Math.max(0.55, span * 0.42);
    const nPlanes = drag ? 3 : 7;
    for (let p = 0; p < nPlanes; p++) {
      const z = -zSpan + (2 * zSpan) * (p / (nPlanes - 1));
      for (const L of lines2) {
        const g = to3D(L.pts, (x, y) => rampT(Math.hypot(...fieldWires2D(spec.wires, x, y))), z, 0);
        out.push({ pts: g.pts, ramp: g.ramp, dir: L.dir });
      }
    }
    return out;
  }

  // Spira e Solenoide: rotazione azimutale attorno all'asse x (piani meridiani).
  const az = spec.mode === 'loop' ? [0, Math.PI / 4, Math.PI / 2, 3 * Math.PI / 4] : [0, Math.PI / 3, 2 * Math.PI / 3];
  for (const a of az) {
    for (let idx = 0; idx < lines2.length; idx++) {
      if (a > 0 && idx === 0) continue;   // l'asse centrale y = 0 è uno solo
      const L = lines2[idx];
      const g = to3D(L.pts, (x, y, z) => {
        const b = fieldAt3D(spec, x, y, z);
        return rampT(Math.hypot(b[0], b[1], b[2]));
      }, 0, a);
      out.push({ pts: g.pts, ramp: g.ramp, dir: L.dir });
    }
  }
  return out;
}

/* ---------------- Formattazione unità magnetiche ---------------- */

export function fmtBTeX(B_T, d = 2) {
  const a = Math.abs(B_T);
  if (a < 1e-12) return '0\\ \\mathrm{T}';
  if (a < 1e-6) return `${tn(B_T * 1e9, d)}\\ \\mathrm{nT}`;
  if (a < 1e-3) return `${tn(B_T * 1e6, d)}\\ \\mathrm{\\mu T}`;
  if (a < 1) return `${tn(B_T * 1e3, d)}\\ \\mathrm{mT}`;
  return `${tn(B_T, d)}\\ \\mathrm{T}`;
}

export function fmtFLTeX(f_Nm, d = 2) {
  const a = Math.abs(f_Nm);
  if (a < 1e-9) return '0\\ \\mathrm{N/m}';
  if (a < 1e-3) return `${tn(f_Nm * 1e6, d)}\\ \\mathrm{\\mu N/m}`;
  if (a < 1) return `${tn(f_Nm * 1e3, d)}\\ \\mathrm{mN/m}`;
  return `${tn(f_Nm, d)}\\ \\mathrm{N/m}`;
}

/* ---------------- Preset ---------------- */

export const PRESETS = [
  {
    label: 'Filo rettilineo (Biot-Savart)',
    make() {
      const s = newSpec('wires');
      addWire(s, { x: 0, y: 0, I: 12 });
      s.compass = { x: 0.16, y: 0.12 };
      s.probe = { x: -0.18, y: -0.10 };
      return s;
    },
    sel: 'w1',
  },
  {
    label: 'Due fili equiversi (attrazione)',
    make() {
      const s = newSpec('wires');
      addWire(s, { x: -0.16, y: 0, I: 12 });
      addWire(s, { x: 0.16, y: 0, I: 12 });
      s.compass = { x: -0.22, y: 0.16 };
      s.probe = { x: 0.22, y: 0.16 };
      return s;
    },
    sel: 'w1',
  },
  {
    label: 'Due fili opposti (repulsione)',
    make() {
      const s = newSpec('wires');
      addWire(s, { x: -0.16, y: 0, I: 12 });
      addWire(s, { x: 0.16, y: 0, I: -12 });
      s.compass = { x: -0.22, y: 0.16 };
      s.probe = { x: 0, y: 0.16 };
      return s;
    },
    sel: 'w1',
  },
  {
    label: 'Spira circolare',
    force3d: true,
    make() {
      const s = newSpec('loop');
      s.loop = { I: 12, R: 0.14 };
      s.compass = { x: 0.18, y: 0.08 };
      s.probe = { x: 0, y: 0 };
      return s;
    },
  },
  {
    label: 'Solenoide',
    make() {
      const s = newSpec('solenoid');
      s.solenoid = { I: 10, N: 12, L: 0.50, R: 0.12 };
      s.compass = { x: 0.34, y: 0.10 };
      s.probe = { x: 0, y: 0 };
      return s;
    },
  },
];

/* ---------------- Teoria ---------------- */

export const THEORY = `
<h2>Campi magnetici e correnti (Magnetostatica)</h2>
<p>Una corrente elettrica continua $I$ genera nello spazio circostante un <b>campo magnetico</b> $\\vec B$ (misurato in <b>tesla</b>, $\\mathrm{T}$; i valori di laboratorio sono spesso in $\\mu\\mathrm{T}$ o $\\mathrm{mT}$). A differenza delle linee del campo elettrico, che nascono sulle cariche positive e terminano su quelle negative, le linee di $\\vec B$ sono sempre <b>linee chiuse</b> (non esistono monopoli magnetici).</p>

<h3>Filo rettilineo infinito (Legge di Biot-Savart)</h3>
<p>Un filo rettilineo percorso da corrente $I$ genera linee di campo circolari e concentriche su piani perpendicolari al filo, con intensità che decresce inversamente alla distanza $r$:</p>
$$B = \\frac{\\mu_0\\,I}{2\\pi\\,r} \\qquad \\mu_0 = 4\\pi\\cdot 10^{-7}\\ \\mathrm{\\frac{T\\,m}{A}}$$
<p>Il verso è dato dalla <b>regola della mano destra</b>: puntando il pollice nel verso della corrente ($\\odot$ uscente dallo schermo verso di te, $\\otimes$ entrante nello schermo), le dita si chiudono nel verso di $\\vec B$ (antiorario attorno a $\\odot$, orario attorno a $\\otimes$).</p>

<h3>Forza tra due fili paralleli (Legge di Ampère)</h3>
<p>Due fili rettilinei paralleli percorsi dalle correnti $I_1$ e $I_2$ a distanza $d$ interagiscono perché ciascuno è immerso nel campo magnetico generato dall'altro. La forza per unità di lunghezza vale:</p>
$$\\frac{F}{L} = \\frac{\\mu_0\\,|I_1\\,I_2|}{2\\pi\\,d}$$
<ul>
  <li><b>Correnti equiverse</b> ($I_1\\,I_2 &gt; 0$): i fili si <b>attraggono</b>; tra i due fili i campi tendono a cancellarsi.</li>
  <li><b>Correnti opposte</b> ($I_1\\,I_2 &lt; 0$): i fili si <b>respingono</b>; tra i due fili i campi si sommano.</li>
</ul>

<h3>Spira circolare</h3>
<p>Piegando il filo in una spira circolare di raggio $R$, tutte le parti della corrente contribuiscono nello stesso verso all'interno della spira. Sull'asse a distanza $x$ dal centro vale:</p>
$$B(x) = \\frac{\\mu_0\\,I\\,R^2}{2\\,(R^2 + x^2)^{3/2}} \\qquad B_{\\text{centro}} = \\frac{\\mu_0\\,I}{2R}$$
<p>Visto da lontano, il campo di una spira è identico a quello di un piccolo magnete (dipolo magnetico).</p>

<h3>Solenoide</h3>
<p>Un solenoide è formato da $N$ spire ravvicinate su una lunghezza $L$ (densità di spire $n = N/L$). All'interno, lontano dalle estremità, il campo è intenso, parallelo all'asse e pressoché <b>uniforme</b>, mentre all'esterno è molto più debole:</p>
$$B_{\\text{interno}} \\approx \\mu_0\\,\\frac{N}{L}\\,I = \\mu_0\\,n\\,I$$

<h3>Prova con la simulazione</h3>
<ol>
  <li><b>Filo rettilineo</b>: sposta la sonda a distanza $r = 10\\ \\mathrm{cm}$ e poi $r = 20\\ \\mathrm{cm}$; verifica che $B$ si dimezza. Trascina la bussola attorno al filo per seguire la regola della mano destra.</li>
  <li><b>Due fili equiversi</b>: posiziona la sonda esattamente a metà tra due fili con uguale corrente; quanto vale $\\vec B$ al centro? E con correnti opposte?</li>
  <li><b>Spira e Solenoide</b>: attiva la <b>Vista 3D</b> (menu Vista) per osservare come le linee chiuse attraversano l'interno della bobina.</li>
  <li><b>Solenoide</b>: sposta la sonda all'interno lungo l'asse e poi verso i bordi per osservare l'uniformità interna e gli effetti di bordo.</li>
</ol>

<h3>Esercizi</h3>
<details><summary>1. Calcola il campo magnetico a $15\\ \\mathrm{cm}$ da un filo rettilineo percorso da $I = 12\\ \\mathrm{A}$.</summary>
<p>$B = \\dfrac{4\\pi\\cdot 10^{-7} \\cdot 12}{2\\pi \\cdot 0{,}15} = \\dfrac{2\\cdot 10^{-7}\\cdot 12}{0{,}15} = 1{,}60\\cdot 10^{-5}\\ \\mathrm{T} = 16{,}0\\ \\mu\\mathrm{T}$.</p></details>
<details><summary>2. Due fili paralleli distano $32\\ \\mathrm{cm}$ e portano entrambi $I = 12\\ \\mathrm{A}$ nello stesso verso. Quanto vale la forza per metro tra i fili?</summary>
<p>$\\dfrac{F}{L} = \\dfrac{2\\cdot 10^{-7}\\cdot 12\\cdot 12}{0{,}32} = 9{,}0\\cdot 10^{-5}\\ \\mathrm{N/m} = 90\\ \\mu\\mathrm{N/m}$, attrattiva.</p></details>
<details><summary>3. Quanto vale il campo al centro di una spira circolare di raggio $R = 14\\ \\mathrm{cm}$ percorsa da $I = 12\\ \\mathrm{A}$?</summary>
<p>$B = \\dfrac{\\mu_0 I}{2R} = \\dfrac{4\\pi\\cdot 10^{-7}\\cdot 12}{2\\cdot 0{,}14} \\approx 53{,}9\\ \\mu\\mathrm{T}$.</p></details>
<details><summary>4. Un solenoide lungo $50\\ \\mathrm{cm}$ ha $N = 12$ spire percorse da $I = 10\\ \\mathrm{A}$. Stima il campo al centro.</summary>
<p>Con la formula del solenoide lungo: $B_{\\infty} = \\mu_0 (N/L) I = 4\\pi\\cdot 10^{-7} \\cdot \\dfrac{12}{0{,}50}\\cdot 10 \\approx 302\\ \\mu\\mathrm{T}$ (il valore reale di Biot-Savart per un solenoide corto $L/D \\approx 2$ è leggermente inferiore, circa $270\\ \\mu\\mathrm{T}$, come mostra la sonda!).</p></details>
`;
