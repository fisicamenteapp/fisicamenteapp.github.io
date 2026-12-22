import { clamp, deg, tn } from '../core/math.js';
import { palette, mixHex, drawPlaneGrid, tex, texBox, reducedMotion } from '../core/manim.js';
import { Stage, C as Ccol, CT } from '../core/annot.js';
import { chartTrace } from '../core/osc.js';
import { camera3d, orbit3d } from '../core/view3d.js';
import { space3d } from '../core/space3d.js';
import * as m3 from '../core/manim3d.js';
import { solveCircuit, stepCircuit, fmtElec, rcAcSteadyQ } from './circuits-phys.js';

const stage = new Stage();
let lastState = null;
let lastParams = null;
let lastV3 = null;
let hoverTarget = null;
// Area cliccabile in px schermo per il pulsante rapido del pannello generatore.
let uiHits = { genAction: null };
// Cache limitata (max 4 voci) delle linee di campo elettrico 3D del condensatore per riusare i buffer WebGL di m3.fieldLines.
const capFieldCache = new Map();
function getCapFieldLines(cx3, yTop, yBot, pt, sign, qStep) {
  const key = `${cx3.toFixed(2)}|${yTop.toFixed(3)}|${yBot.toFixed(3)}|${sign}|${qStep}`;
  let lines = capFieldCache.get(key);
  if (lines) return lines;
  const yStart = sign >= 0 ? yTop - pt - 0.02 : yBot + pt + 0.02;
  const yEnd = sign >= 0 ? yBot + pt + 0.02 : yTop - pt - 0.02;
  const rampVal = clamp(0.22 + 0.16 * qStep, 0, 1);
  lines = [];
  const N = 6;
  for (const ox of [-0.30, 0, 0.30]) {
    for (const oz of [0.16, 0.31, 0.46]) {
      const pts = new Float32Array((N + 1) * 3);
      const ramp = new Float32Array(N + 1);
      for (let i = 0; i <= N; i++) {
        const u = i / N;
        pts[i * 3] = cx3 + ox;
        pts[i * 3 + 1] = yStart + (yEnd - yStart) * u;
        pts[i * 3 + 2] = oz;
        ramp[i] = rampVal;
      }
      lines.push({ pts, ramp, dir: 1 });
    }
  }
  if (capFieldCache.size >= 4) {
    const firstKey = capFieldCache.keys().next().value;
    capFieldCache.delete(firstKey);
  }
  capFieldCache.set(key, lines);
  return lines;
}

const isRC = p => p.scene === 'rc';
const isAC = p => p.scene === 'rc_ac';
const hasCap = p => p.scene === 'rc' || p.scene === 'rc_ac';
const hasR2 = p => p.scene !== 'rc' && p.scene !== 'rc_ac';
const hasR3 = p => p.scene === 'mixed';

// Formattazione LaTeX compatta con auto-scala (mA, µC, mJ, mW...).
function uElec(val, unit, dec = 2) {
  const f = fmtElec(val, unit, dec);
  const uTex = f.u.replace(/[μµ]/g, '\\mu ').replace(/Ω/g, '\\Omega');
  return `${tn(f.v, f.d)}\\ \\mathrm{${uTex}}`;
}

// Colore del potenziale: in DC V ∈ [0, emf] (blu→neutro→rosso); in AC V ∈ [−emf, +emf] (blu→neutro→rosso).
function potColor(V, emf, M, showPot, bipolar = false) {
  if (V === null || V === undefined) return M.muted;
  if (!showPot) return M.dark ? '#c9ccd6' : '#3a372f';
  const mid = M.dark ? '#b9beca' : '#7b7466';
  if (bipolar) {
    const u = clamp(emf > 1e-6 ? V / emf : 0, -1, 1);
    return u >= 0 ? mixHex(mid, M.pos, u) : mixHex(mid, M.neg, -u);
  }
  const u = clamp(emf > 1e-6 ? V / emf : 0, 0, 1);
  return u < 0.5 ? mixHex(M.neg, mid, u * 2) : mixHex(mid, M.pos, (u - 0.5) * 2);
}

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

// Legge il potenziale reale del puntale del voltmetro (nodo oppure filo).
function probeVoltage(pr, sol) {
  if (!pr) return null;
  if (pr.nodeId) {
    const n = sol.nodes.find(o => o.id === pr.nodeId);
    if (n && n.V !== null && n.V !== undefined) return n.V;
  }
  if (pr.wireId) {
    const w = sol.wires.find(o => o.id === pr.wireId);
    if (w && w.V !== null && w.V !== undefined) return w.V;
  }
  return null;
}

// Legge corrente ed etichetta dalla pinza amperometrica (ramo oppure filo).
function probeCurrent(pr, sol) {
  if (!pr) return null;
  if (pr.branchId) {
    const b = sol.branches.find(o => o.id === pr.branchId);
    if (b) return { I: b.absI ?? b.I, label: b.label };
  }
  if (pr.wireId) {
    const w = sol.wires.find(o => o.id === pr.wireId);
    if (w && w.I !== null && w.I !== undefined) return { I: w.I, label: w.label ?? 'I' };
  }
  return null;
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

// Campiona punti a distanza regolare lungo una polilinea 2D per il flusso animato di corrente.
function sampleFlowPoints(pts, I, phase, Iref, spacing = 0.52, still = false) {
  if (Math.abs(I) < 1e-6) return [];
  const segs = [];
  let total = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const dx = pts[i + 1][0] - pts[i][0], dy = pts[i + 1][1] - pts[i][1];
    const len = Math.hypot(dx, dy);
    if (len > 1e-6) {
      segs.push({ x0: pts[i][0], y0: pts[i][1], dx, dy, len, s0: total });
      total += len;
    }
  }
  if (total < 0.15) return [];
  const ratio = Math.abs(I) / Math.max(1e-4, Iref);
  const speed = Math.sign(I) * 1.45 * Math.tanh(0.85 * Math.sqrt(ratio));
  const shift = still ? spacing * 0.5 : (((phase * speed) % spacing) + spacing) % spacing;
  const inten = clamp(0.35 + 0.65 * Math.min(1, Math.sqrt(ratio)), 0.25, 1);
  const out = [];
  for (let s = shift; s < total - 0.06; s += spacing) {
    for (const sg of segs) {
      if (s <= sg.s0 + sg.len + 1e-9) {
        const u = clamp((s - sg.s0) / sg.len, 0, 1);
        out.push({ x: sg.x0 + sg.dx * u, y: sg.y0 + sg.dy * u, ux: sg.dx / sg.len, uy: sg.dy / sg.len, inten });
        break;
      }
    }
  }
  return out;
}

/* ================= VISTA SCHEMA 2D (stile iCircuit 2D × Manim) ================= */

function drawWire2D(P, M, wire, emf, showPot, alpha = 1, bipolar = false) {
  const { ctx } = P;
  const col = potColor(wire.V, emf, M, showPot, bipolar);
  const pts = wire.pts.map(([x, y]) => P.S(x, y));
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = col;
  ctx.lineWidth = showPot && wire.V !== null ? 3.2 : 2.6;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.stroke();
  ctx.restore();
}

function drawFlow2D(P, M, wire, phase, Iref, still, alpha = 1) {
  const dots = sampleFlowPoints(wire.pts, wire.I, phase, Iref, 0.52, still);
  if (!dots.length) return;
  const { ctx } = P;
  const dotCol = M.dark ? '#F7D060' : '#c97a00';
  const dir = Math.sign(wire.I);
  ctx.save();
  for (const d of dots) {
    const [sx, sy] = P.S(d.x, d.y);
    if (still) {
      const vx = d.ux * dir, vy = -d.uy * dir;
      ctx.strokeStyle = dotCol;
      ctx.lineWidth = 2;
      ctx.globalAlpha = alpha * d.inten;
      ctx.beginPath();
      ctx.moveTo(sx - vx * 4 - vy * 3.5, sy - vy * 4 + vx * 3.5);
      ctx.lineTo(sx + vx * 3.5, sy + vy * 3.5);
      ctx.lineTo(sx - vx * 4 + vy * 3.5, sy - vy * 4 - vx * 3.5);
      ctx.stroke();
    } else {
      ctx.fillStyle = dotCol;
      ctx.globalAlpha = alpha * d.inten * 0.25;
      ctx.beginPath(); ctx.arc(sx, sy, 5.8, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = alpha * d.inten;
      ctx.beginPath(); ctx.arc(sx, sy, 2.9, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.restore();
}

function drawGenerator2D(P, M, c, showPot) {
  const { ctx } = P;
  const [cx, cy] = P.S(c.x, c.y);
  const [, ty] = P.S(c.x, c.y + 0.55);
  const [, by] = P.S(c.x, c.y - 0.55);
  const half = Math.abs(by - ty) / 2;

  ctx.save();
  if (c.ri > 1e-6) {
    const bw = Math.max(46, half * 1.1), bh = half * 2.35;
    ctx.strokeStyle = M.muted;
    ctx.lineWidth = 1.3;
    ctx.setLineDash([4, 4]);
    ctx.globalAlpha = 0.65;
    if (ctx.roundRect) { ctx.beginPath(); ctx.roundRect(cx - bw / 2, cy - bh / 2, bw, bh, 8); ctx.stroke(); }
    else ctx.strokeRect(cx - bw / 2, cy - bh / 2, bw, bh);
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
  }

  if (c.ac) {
    const r = Math.min(26, Math.max(20, half * 0.62));
    ctx.lineWidth = 2.8;
    ctx.lineCap = 'round';
    ctx.strokeStyle = potColor(c.Vterm, c.emf, M, showPot, true);
    ctx.beginPath(); ctx.moveTo(cx, ty); ctx.lineTo(cx, cy - r); ctx.stroke();
    ctx.strokeStyle = potColor(0, c.emf, M, showPot, true);
    ctx.beginPath(); ctx.moveTo(cx, cy + r); ctx.lineTo(cx, by); ctx.stroke();

    ctx.fillStyle = M.bg;
    ctx.strokeStyle = M.text;
    ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

    // Sinusoide ~ al centro del simbolo AC
    const ampW = r * 0.36, halfW = r * 0.58;
    ctx.strokeStyle = M.pos;
    ctx.lineWidth = 2.3;
    ctx.beginPath();
    for (let i = 0; i <= 24; i++) {
      const u = i / 24;
      const sx = cx - halfW + u * 2 * halfW;
      const sy = cy - Math.sin(u * Math.PI * 2) * ampW;
      if (i === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
    }
    ctx.stroke();
    ctx.restore();

    const compact = P.cam.w <= 680;
    const posNow = c.Vterm >= 0;
    const lblOff = compact ? r + 7 : r + 10;
    tex(P, cx + (compact ? 14 : 18), ty + (compact ? 6 : 8), posNow ? '+' : '-', { size: compact ? 12 : 14, color: posNow ? M.pos : M.neg, halo: M.bg });
    // La frequenza sta già nel pannello del generatore (che sul telefono non c'è). L'etichetta resta sotto i cursori.
    const yE = compact ? cy - (c.ri > 1e-6 ? 15 : 8) : Math.max(cy - (c.ri > 1e-6 ? 8 : 0), dockBottom(P.cam, cx - lblOff - 90) + 16);
    tex(P, cx - lblOff, yE, `\\varepsilon_0=${tn(c.emf, 1)}\\ \\mathrm{V}`, {
      size: compact ? 11.5 : 15, color: M.text, halo: M.bg, align: 'right',
    });
    if (compact) tex(P, cx - lblOff, cy + (c.ri > 1e-6 ? 1 : 9), `f=${tn(c.freq, 2)}\\ \\mathrm{Hz}`, {
      size: compact ? 10.5 : 13.5, color: M.pos, halo: M.bg, align: 'right',
    });
    if (c.ri > 1e-6) {
      tex(P, cx - lblOff, compact ? cy + 17 : yE + 18, `r_i=${tn(c.ri, 1)}\\ \\Omega`, { size: compact ? 10 : 13, color: M.vec.friction, halo: M.bg, align: 'right' });
    }
    return;
  }

  const pyPos = cy - half * 0.26, pyNeg = cy + half * 0.26;
  ctx.lineWidth = 2.8;
  ctx.lineCap = 'round';
  ctx.strokeStyle = potColor(c.Vterm, c.emf, M, showPot);
  ctx.beginPath(); ctx.moveTo(cx, ty); ctx.lineTo(cx, pyPos); ctx.stroke();
  ctx.strokeStyle = potColor(0, c.emf, M, showPot);
  ctx.beginPath(); ctx.moveTo(cx, pyNeg); ctx.lineTo(cx, by); ctx.stroke();

  const compact = P.cam.w <= 680;
  ctx.strokeStyle = M.pos; ctx.lineWidth = 3.2;
  ctx.beginPath(); ctx.moveTo(cx - (compact ? 16 : 20), pyPos); ctx.lineTo(cx + (compact ? 16 : 20), pyPos); ctx.stroke();
  ctx.strokeStyle = M.neg; ctx.lineWidth = 4.6;
  ctx.beginPath(); ctx.moveTo(cx - (compact ? 9 : 11), pyNeg); ctx.lineTo(cx + (compact ? 9 : 11), pyNeg); ctx.stroke();
  ctx.restore();

  tex(P, cx + (compact ? 17 : 22), pyPos + 4, '+', { size: compact ? 12.5 : 15, color: M.pos, halo: M.bg });
  tex(P, cx + (compact ? 14 : 18), pyNeg + 5, '-', { size: compact ? 12.5 : 15, color: M.neg, halo: M.bg });
  tex(P, cx - (compact ? 21 : 26), cy - (c.ri > 1e-6 ? 11 : 2), `\\varepsilon=${tn(c.emf, 1)}\\ \\mathrm{V}`, {
    size: compact ? 12 : 15.5, color: M.text, halo: M.bg, align: 'right',
  });
  if (c.ri > 1e-6) {
    tex(P, cx - (compact ? 21 : 26), cy + (compact ? 10 : 12), `r_i=${tn(c.ri, 1)}\\ \\Omega`, { size: compact ? 10.5 : 13.5, color: M.vec.friction, halo: M.bg, align: 'right' });
  }
}

function drawResistor2D(P, M, c) {
  const { ctx } = P;
  const horiz = c.orient === 'h';
  const halfLen = 0.72;
  const [x0, y0] = horiz ? P.S(c.x - halfLen, c.y) : P.S(c.x, c.y + halfLen);
  const [x1, y1] = horiz ? P.S(c.x + halfLen, c.y) : P.S(c.x, c.y - halfLen);
  const [cx, cy] = P.S(c.x, c.y);

  const peaks = 6, amp = 10.5;
  const pts = [[x0, y0]];
  for (let i = 0; i < peaks; i++) {
    const f = (i + 0.5) / peaks, sign = i % 2 === 0 ? -1 : 1;
    pts.push(horiz ? [x0 + (x1 - x0) * f, y0 + sign * amp] : [x0 + sign * amp, y0 + (y1 - y0) * f]);
  }
  pts.push([x1, y1]);

  ctx.save();
  if (c.P > 1e-4) {
    const heat = clamp(Math.log10(1 + c.P * 6) * 0.5, 0.08, 0.5);
    const rGlow = Math.max(24, Math.hypot(x1 - x0, y1 - y0) * 0.5);
    const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, rGlow);
    g.addColorStop(0, `rgba(252,98,85,${heat.toFixed(3)})`);
    g.addColorStop(1, 'rgba(252,98,85,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(cx, cy, rGlow, 0, Math.PI * 2); ctx.fill();
  }
  ctx.strokeStyle = M.text;
  ctx.lineWidth = 2.5;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.beginPath();
  pts.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
  ctx.stroke();
  ctx.restore();

  const compact = P.cam.w <= 680;
  const sheetOpen = typeof document !== 'undefined' && document.body.classList.contains('insp-open');
  const rTxt = `${c.label}=${tn(c.R, 0)}\\ \\Omega`;
  const vTxt = (!(compact && sheetOpen) && Math.abs(c.dV) > 1e-4) ? `\\Delta V=${tn(Math.abs(c.dV), 2)}\\ \\mathrm{V}` : '';
  if (horiz) {
    tex(P, cx, cy - (compact ? 21 : 26), rTxt, { size: compact ? 11.5 : 15.5, color: M.text, halo: M.bg });
    if (vTxt) tex(P, cx, cy + (compact ? 21 : 25), vTxt, { size: compact ? 10.5 : 13, color: M.muted, halo: M.bg });
  } else {
    const rightSide = c.x >= 2.0;
    const dx = rightSide ? (compact ? 18 : 24) : (compact ? -18 : -24);
    const align = rightSide ? 'left' : 'right';
    tex(P, cx + dx, cy - (vTxt ? (compact ? 7 : 8) : 0), rTxt, { size: compact ? 11.5 : 15.5, color: M.text, halo: M.bg, align });
    if (vTxt) tex(P, cx + dx, cy + (compact ? 10 : 12), vTxt, { size: compact ? 10.5 : 13, color: M.muted, halo: M.bg, align });
  }
}

function drawCapacitor2D(P, M, c) {
  const { ctx } = P;
  const [cx, cy] = P.S(c.x, c.y);
  const [, ty] = P.S(c.x, c.y + 0.28);
  const [, by] = P.S(c.x, c.y - 0.28);
  const phone = P.cam.w <= 680;
  const plateW = phone ? 21 : 28;
  const frac = c.Qinf > 1e-12 ? clamp(c.q / c.Qinf, -1, 1) : 0;
  const absF = Math.abs(frac);

  ctx.save();
  if (absF > 0.02) {
    const colE = M.field;
    ctx.strokeStyle = colE; ctx.fillStyle = colE;
    ctx.globalAlpha = clamp(absF * 0.85, 0.1, 0.85);
    ctx.lineWidth = 1.5;
    for (const ox of phone ? [-11, 0, 11] : [-15, 0, 15]) {
      const yStart = frac >= 0 ? ty + 6 : by - 6, yEnd = frac >= 0 ? by - 6 : ty + 6;
      const dir = frac >= 0 ? 1 : -1;
      ctx.beginPath(); ctx.moveTo(cx + ox, yStart); ctx.lineTo(cx + ox, yEnd); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx + ox, yEnd);
      ctx.lineTo(cx + ox - 3.5, yEnd - dir * 6);
      ctx.lineTo(cx + ox + 3.5, yEnd - dir * 6);
      ctx.closePath(); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  ctx.lineCap = 'round'; ctx.lineWidth = 4.0;
  ctx.strokeStyle = absF > 0.03 ? mixHex(M.text, frac >= 0 ? M.pos : M.neg, absF * 0.85) : M.text;
  ctx.beginPath(); ctx.moveTo(cx - plateW, ty); ctx.lineTo(cx + plateW, ty); ctx.stroke();
  ctx.strokeStyle = absF > 0.03 ? mixHex(M.text, frac >= 0 ? M.neg : M.pos, absF * 0.85) : M.text;
  ctx.beginPath(); ctx.moveTo(cx - plateW, by); ctx.lineTo(cx + plateW, by); ctx.stroke();
  ctx.restore();

  const nMarks = Math.min(5, Math.ceil(absF * 5));
  if (nMarks > 0) {
    const topCol = frac >= 0 ? M.pos : M.neg, botCol = frac >= 0 ? M.neg : M.pos;
    for (let i = 0; i < nMarks; i++) {
      const ox = nMarks === 1 ? 0 : -20 + (40 * i) / (nMarks - 1);
      const a = clamp(absF * 5 - i, 0.25, 1);
      tex(P, cx + ox, ty - 11, frac >= 0 ? '+' : '-', { size: 12, color: topCol, halo: M.bg, alpha: a });
      tex(P, cx + ox, by + 16, frac >= 0 ? '-' : '+', { size: 12, color: botCol, halo: M.bg, alpha: a });
    }
  }

  const C_uF = c.C_F * 1e6;
  const compact = P.cam.w < 1100;
  const lx = cx + (phone ? 25 : compact ? 32 : 36);
  tex(P, lx, cy - (phone ? 15 : 18), `C=${tn(C_uF, 0)}\\ \\mu\\mathrm{F}`, { size: phone ? 11.5 : compact ? 13 : 15.5, color: M.text, halo: M.bg, align: 'left' });
  tex(P, lx, cy + (phone ? 2 : 4), `V_C=${tn(c.VC, 2)}\\ \\mathrm{V}`, { size: phone ? 11 : compact ? 12.2 : 14.5, color: M.vec.vel, halo: M.bg, align: 'left' });
  tex(P, lx, cy + (phone ? 19 : 24), `q=${uElec(c.q, 'C', 1)}`, { size: phone ? 10.5 : compact ? 11.5 : 13.5, color: M.muted, halo: M.bg, align: 'left' });
}

function drawSwitch2D(P, M, c) {
  const { ctx } = P;
  const vert = c.orient === 'v';
  const [x0, y0] = vert ? P.S(c.x, c.y0) : P.S(c.x0, c.y);
  const [x1, y1] = vert ? P.S(c.x, c.y1) : P.S(c.x1, c.y);
  const [cx, cy] = P.S(c.x, c.y);
  const [ang] = stage.smooth('sw:' + c.id, [c.closed ? 0 : 1], 0.08);
  const hovered = hoverTarget?.kind === 'switch' && hoverTarget.id === c.id;

  ctx.save();
  if (hovered) {
    ctx.fillStyle = M.sel;
    ctx.globalAlpha = 0.16;
    ctx.beginPath(); ctx.arc(cx, cy, 22, 0, Math.PI * 2); ctx.fill();
  }
  ctx.strokeStyle = hovered ? M.sel : M.muted;
  ctx.globalAlpha = hovered ? 0.55 : 0.18;
  ctx.lineWidth = 1.2;
  ctx.setLineDash([3, 3]);
  ctx.beginPath(); ctx.arc(cx, cy, 20, 0, Math.PI * 2); ctx.stroke();
  ctx.setLineDash([]);
  ctx.globalAlpha = 1;

  const dx = x1 - x0, dy = y1 - y0, openAng = -0.58 * ang;
  const cs = Math.cos(openAng), sn = Math.sin(openAng);
  ctx.strokeStyle = c.closed ? M.vec.normal : M.pos;
  ctx.lineWidth = 3.2; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x0 + dx * cs - dy * sn, y0 + dx * sn + dy * cs); ctx.stroke();

  for (const [px, py] of [[x0, y0], [x1, y1]]) {
    ctx.fillStyle = M.bg; ctx.strokeStyle = M.text; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(px, py, 4.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }
  ctx.restore();

  const compact = P.cam.w <= 680;
  if (vert) tex(P, cx + (compact ? 16 : 22), cy + 4, c.label, { size: compact ? 11.5 : 14, color: c.closed ? M.vec.normal : M.pos, halo: M.bg, align: 'left' });
  else tex(P, cx, cy - (compact ? 20 : 25), `${c.label}\\ (${c.closed ? '\\text{chiuso}' : '\\text{aperto}'})`, { size: compact ? 11 : 13.5, color: c.closed ? M.vec.normal : M.pos, halo: M.bg });
}

function drawDeviator2D(P, M, c) {
  const { ctx } = P;
  const [px, py] = P.S(...c.pivot), [cx, cy] = P.S(...c.cPos), [dx, dy] = P.S(...c.dPos), [mx, my] = P.S(c.x, c.y);
  const target = c.mode === 'charge' ? [cx, cy] : c.mode === 'discharge' ? [dx, dy] : [cx + 8, cy - 28];
  const [tx, ty] = stage.smooth('dev:' + c.id, target, 0.08);
  const hovered = hoverTarget?.kind === 'deviator';

  ctx.save();
  const rThrow = Math.hypot(cx - px, cy - py);
  const aC = Math.atan2(cy - py, cx - px);
  const aD = Math.atan2(dy - py, dx - px);
  if (hovered) {
    ctx.fillStyle = M.sel;
    ctx.globalAlpha = 0.14;
    ctx.beginPath(); ctx.arc(mx, my, 26, 0, Math.PI * 2); ctx.fill();
  }
  // Arco guida tratteggiato della corsa del deviatore (Carica ↔ Scarica)
  ctx.strokeStyle = hovered ? M.sel : M.muted;
  ctx.globalAlpha = hovered ? 0.55 : 0.24;
  ctx.lineWidth = 1.3;
  ctx.setLineDash([3, 3]);
  ctx.beginPath();
  ctx.arc(px, py, rThrow, aD, aC, false);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.globalAlpha = 1;

  const col = c.mode === 'charge' ? M.pos : c.mode === 'discharge' ? M.vec.vel : M.muted;
  ctx.strokeStyle = col; ctx.lineWidth = 3.6; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(tx, ty); ctx.stroke();

  for (const [qx, qy, active] of [[px, py, true], [cx, cy, c.mode === 'charge'], [dx, dy, c.mode === 'discharge']]) {
    ctx.fillStyle = active ? col : M.bg; ctx.strokeStyle = M.text; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(qx, qy, 5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }
  ctx.restore();

  const compact = P.cam.w <= 680;
  tex(P, cx, cy - (compact ? 15 : 18), '\\text{Carica}', { size: compact ? 10.5 : 12.5, color: c.mode === 'charge' ? M.pos : M.muted, halo: M.bg });
  tex(P, dx - (compact ? 10 : 14), dy + 4, '\\text{Scarica}', { size: compact ? 10.5 : 12.5, color: c.mode === 'discharge' ? M.vec.vel : M.muted, halo: M.bg, align: 'right' });
  if (c.mode === 'open') tex(P, mx, cy - (compact ? 30 : 36), '\\text{Aperto}', { size: compact ? 10.5 : 12.5, color: M.muted, halo: M.bg });
}

/* ================= VISTA FISICA 3D MANIM (stile Elettrostatica / Campi B) ================= */

// Coordinate 3D con up = 'z': il piano (x, y) coincide con lo schema 2D e i componenti si ergono lungo +z.
// Così passando tra Schema 2D e Fisica 3D la camera si inclina dolcemente senza mai schiacciare il circuito di taglio.
const S3 = 0.72;
const CAP_GAP3 = 0.44;
const to3D = (x, y, h = 0.26) => [x * S3, y * S3, h];

function drawPhysical3D(P, V, st, p, sol, M, still) {
  const gl = m3.is3dActive() && !still;
  const k = V.k ?? 1;
  const bipolar = !!sol.ac;
  const Iref = Math.max(0.005, sol.emf / Math.min(p.R1, hasR2(p) ? p.R2 : p.R1));
  const H_WIRE = 0.26;

  // Piano coordinato sfumato di Fisicamente (nessuna breadboard invadente!)
  space3d(P, V, { origin: [0, 0, 0], up: 'z', step: S3 });

  if (gl) {
    // 1. Fili conduttori 3D colorati per potenziale + impulsi luminosi di corrente
    for (const w of sol.wires) {
      const col = potColor(w.V, sol.emf, M, p.showPot, bipolar);
      // In 3D le armature del condensatore sono leggermente più distanziate (CAP_GAP3) per mostrare bene il campo E.
      const pts2 = w.pts.map(([x, y], i) => {
        if (w.id === 'w_r1_c' && i === w.pts.length - 1) return [x, CAP_GAP3];
        if ((w.id === 'w_c_d' || w.id === 'w_c_gen') && i === 0) return [x, -CAP_GAP3];
        return [x, y];
      });
      const pts3 = pts2.map(([x, y]) => to3D(x, y, H_WIRE));
      m3.tube(pts3, { color: col, widthPx: 4.0, alpha: k * 0.95, fadeTail: false });
      const dots = sampleFlowPoints(pts2, w.I, st.flowPhase, Iref, 0.58, still);
      for (const d of dots) {
        m3.sphere(to3D(d.x, d.y, H_WIRE), 0.062, { color: M.dark ? '#F7D060' : '#c97a00', alpha: k * d.inten, mesh: false, glow: true });
      }
    }

    // 2. Componenti fisici 3D (stessi mattoni di charges.js e bfield.js!)
    for (const c of sol.components) {
      if (c.type === 'gen') {
        // Generatore da banco Manim (blocco sobrio + due morsetti + rosso e − blu in cima)
        const [gx, gy] = to3D(c.x, c.y, 0);
        const hw = 0.42, hd = 0.46;
        m3.prism(
          [[gx - hw, gy - hd], [gx + hw, gy - hd], [gx + hw, gy + hd], [gx - hw, gy + hd]],
          0.02, 0.46,
          { color: M.solid, edge: M.solidEdge, alpha: k * 0.95 }
        );
        // Morsetti cilindrici + (rosso, verso +y) e − (blu, verso -y) con cavi puliti dai bordi
        const pPos = to3D(c.x, c.y + 0.55, H_WIRE);
        const pNeg = to3D(c.x, c.y - 0.55, H_WIRE);
        const yP = gy + 0.24, yN = gy - 0.24;
        m3.rod([gx, yP, 0.46], [gx, yP, 0.62], 0.068, { color: M.pos, edge: M.solidEdge, alpha: k });
        m3.rod([gx, yN, 0.46], [gx, yN, 0.62], 0.068, { color: M.neg, edge: M.solidEdge, alpha: k });
        m3.tube([[gx, yP, 0.58], [gx, gy + hd + 0.04, 0.58], pPos], { color: M.pos, widthPx: 3.4, alpha: k, fadeTail: false });
        m3.tube([[gx, yN, 0.58], [gx, gy - hd - 0.04, 0.58], pNeg], { color: M.neg, widthPx: 3.4, alpha: k, fadeTail: false });
        if (c.ac) {
          // Badge sinusoide ~ 3D sul coperchio e sulla faccia frontale visibile del generatore AC
          const waveFront = [];
          for (let i = 0; i <= 32; i++) {
            const u = i / 32;
            waveFront.push([gx - 0.24 + u * 0.48, gy - hd - 0.018, 0.24 + Math.sin(u * Math.PI * 2) * 0.095]);
          }
          m3.tube(waveFront, { color: M.pos, widthPx: 3.4, alpha: k, fadeTail: false });
          const waveTop = [];
          for (let i = 0; i <= 28; i++) {
            const u = i / 28;
            waveTop.push([gx + 0.14 - 0.14 + u * 0.28, gy + Math.sin(u * Math.PI * 2) * 0.08, 0.482]);
          }
          m3.tube(waveTop, { color: M.pos, widthPx: 2.6, alpha: k * 0.9, fadeTail: false });
        }
      } else if (c.type === 'resistor') {
        // Resistore 3D astratto-Manim: due morsetti metallici + elica 3D nitida con incandescenza da P = I²R
        const horiz = c.orient === 'h';
        const a = horiz ? to3D(c.x - 0.72, c.y, H_WIRE) : to3D(c.x, c.y + 0.72, H_WIRE);
        const b = horiz ? to3D(c.x + 0.72, c.y, H_WIRE) : to3D(c.x, c.y - 0.72, H_WIRE);
        const aIn = horiz ? to3D(c.x - 0.46, c.y, H_WIRE) : to3D(c.x, c.y + 0.46, H_WIRE);
        const bIn = horiz ? to3D(c.x + 0.46, c.y, H_WIRE) : to3D(c.x, c.y - 0.46, H_WIRE);
        m3.rod(a, aIn, 0.028, { color: M.solidEdge, edge: M.solidEdge, alpha: k });
        m3.rod(bIn, b, 0.028, { color: M.solidEdge, edge: M.solidEdge, alpha: k });
        // Morsetti/collarini metallici puliti alle estremità dell'elica
        const capCol = M.dark ? '#9aa3b2' : '#5e6470';
        m3.sphere(aIn, 0.056, { color: capCol, mesh: false, alpha: k });
        m3.sphere(bIn, 0.056, { color: capCol, mesh: false, alpha: k });
        // Elica 3D a 5.5 spire ad alta risoluzione (nitida sia in orizzontale che in verticale)
        const heat = c.P > 1e-4 ? clamp(Math.log10(1 + c.P * 8) * 0.58, 0, 0.92) : 0;
        const baseMetal = M.dark ? '#d2d6e0' : '#4a463d';
        const warmCol = heat > 0.5 ? mixHex('#F7A14B', M.pos, (heat - 0.5) * 2) : mixHex(baseMetal, '#F7A14B', heat * 2);
        const turns = 5.5, nPts = 88, rHelix = 0.11;
        const helix = [];
        for (let i = 0; i <= nPts; i++) {
          const u = i / nPts;
          const ramp = Math.min(1, u * 5.5, (1 - u) * 5.5);
          const env = Math.sin(ramp * Math.PI * 0.5);
          const ang = u * turns * Math.PI * 2;
          const r = rHelix * env;
          const ox = aIn[0] + (bIn[0] - aIn[0]) * u;
          const oy = aIn[1] + (bIn[1] - aIn[1]) * u;
          if (horiz) helix.push([ox, oy + r * Math.cos(ang), H_WIRE + r * Math.sin(ang)]);
          else helix.push([ox + r * Math.cos(ang), oy, H_WIRE + r * Math.sin(ang)]);
        }
        m3.tube(helix, { color: warmCol, widthPx: 3.0, alpha: k * 0.98, fadeTail: false });
        if (heat > 0.08) {
          const mid = to3D(c.x, c.y, H_WIRE);
          m3.sphere(mid, 0.24 + heat * 0.14, { color: heat > 0.45 ? M.pos : '#F7A14B', alpha: k * heat * 0.34, mesh: false, glow: true });
        }
      } else if (c.type === 'capacitor') {
        // Condensatore a piastre parallele 3D semi-traslucide così il campo elettrico 3D tra le armature resta ben visibile!
        const frac = c.Qinf > 1e-12 ? clamp(c.q / c.Qinf, -1, 1) : 0;
        const absF = Math.abs(frac);
        const topCol = absF > 0.03 ? mixHex(M.dark ? '#9ca3af' : '#6b7280', frac >= 0 ? M.pos : M.neg, absF * 0.92) : (M.dark ? '#9ca3af' : '#6b7280');
        const botCol = absF > 0.03 ? mixHex(M.dark ? '#9ca3af' : '#6b7280', frac >= 0 ? M.neg : M.pos, absF * 0.92) : (M.dark ? '#9ca3af' : '#6b7280');
        const [cx3, yTop] = to3D(c.x, c.y + CAP_GAP3, H_WIRE);
        const [, yBot] = to3D(c.x, c.y - CAP_GAP3, H_WIRE);
        const pw = 0.48, ph = 0.50, pt = 0.036;
        // Lastra superiore (carica +, y = yTop) e inferiore (carica −, y = yBot) in 3D
        m3.prism(
          [[cx3 - pw, yTop - pt], [cx3 + pw, yTop - pt], [cx3 + pw, yTop + pt], [cx3 - pw, yTop + pt]],
          0.06, 0.06 + ph,
          { color: topCol, edge: M.solidEdge, alpha: k * 0.80 }
        );
        m3.prism(
          [[cx3 - pw, yBot - pt], [cx3 + pw, yBot - pt], [cx3 + pw, yBot + pt], [cx3 - pw, yBot + pt]],
          0.06, 0.06 + ph,
          { color: botCol, edge: M.solidEdge, alpha: k * 0.74 }
        );
        // Linee di campo elettrico 3D animate (m3.fieldLines + flow) + vettori E nitidi tra le armature
        if (absF > 0.03) {
          const sign = frac >= 0 ? 1 : -1;
          const qStep = clamp(Math.round(absF * 5), 1, 5);
          const flines = getCapFieldLines(cx3, yTop, yBot, pt, sign, qStep);
          const flow = still || reducedMotion() ? null : { t: st.flowPhase, k: absF };
          const aField = k * clamp(absF * 0.98, 0.30, 0.98);
          m3.fieldLines(flines, { alpha: aField, widthPx: 2.1, fog: 0, flow });
          const yA = sign >= 0 ? yTop - pt - 0.05 : yBot + pt + 0.05;
          const yB = sign >= 0 ? yBot + pt + 0.05 : yTop - pt - 0.05;
          for (const ox of [-0.26, 0, 0.26]) {
            m3.arrow([cx3 + ox, yA, 0.34], [cx3 + ox, yB, 0.34], {
              color: M.field, widthPx: 2.3, tipPx: 9.5, alpha: Math.min(1, aField * 1.05), halo: false,
            });
          }
        }
      } else if (c.type === 'switch') {
        const vert = c.orient === 'v';
        const p0 = vert ? to3D(c.x, c.y0, H_WIRE) : to3D(c.x0, c.y, H_WIRE);
        const p1 = vert ? to3D(c.x, c.y1, H_WIRE) : to3D(c.x1, c.y, H_WIRE);
        const [ang] = stage.smooth('sw3:' + c.id, [c.closed ? 0 : 1], 0.08);
        const tip = [
          p0[0] + (p1[0] - p0[0]) * Math.cos(ang * 0.72),
          p0[1] + (p1[1] - p0[1]) * Math.cos(ang * 0.72),
          H_WIRE + Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) * Math.sin(ang * 0.72),
        ];
        m3.sphere(p0, 0.062, { color: M.solidEdge, mesh: false, alpha: k });
        m3.sphere(p1, 0.062, { color: M.solidEdge, mesh: false, alpha: k });
        m3.rod(p0, tip, 0.042, { color: c.closed ? M.vec.normal : M.pos, edge: M.solidEdge, alpha: k });
      } else if (c.type === 'deviator') {
        const pPiv = to3D(...c.pivot, H_WIRE);
        const pC = to3D(...c.cPos, H_WIRE);
        const pD = to3D(...c.dPos, H_WIRE);
        const pOpen = [pC[0], pC[1], H_WIRE + 0.48];
        const tgt = c.mode === 'charge' ? pC : c.mode === 'discharge' ? pD : pOpen;
        const sm = stage.smooth('dev3:' + c.id, tgt, 0.08);
        const col = c.mode === 'charge' ? M.pos : c.mode === 'discharge' ? M.vec.vel : M.muted;
        m3.sphere(pPiv, 0.068, { color: M.solidEdge, mesh: false, alpha: k });
        m3.sphere(pC, 0.062, { color: c.mode === 'charge' ? M.pos : M.solidEdge, mesh: false, alpha: k });
        m3.sphere(pD, 0.062, { color: c.mode === 'discharge' ? M.vec.vel : M.solidEdge, mesh: false, alpha: k });
        m3.rod(pPiv, sm, 0.046, { color: col, edge: M.solidEdge, alpha: k });
      }
    }
  }

  // Etichette TeX nitide proiettate sopra i componenti 3D (sollevate per non toccare piastre, morsetti o fili)
  if (!still) {
    for (const c of sol.components) {
      if (c.type === 'gen') {
        const [sx, sy] = V.S(P, ...to3D(c.x - 0.15, c.y + 0.25, 0.96));
        const gLbl = c.ac ? `\\varepsilon_0=${tn(c.emf, 1)}\\ \\mathrm{V}\\ (\\sim)` : `\\varepsilon=${tn(c.emf, 1)}\\ \\mathrm{V}`;
        tex(P, sx, sy, gLbl, { size: 15, color: M.text, halo: M.bg, alpha: k });
        if (c.ac) {
          tex(P, sx, sy + 18, `f=${tn(c.freq, 2)}\\ \\mathrm{Hz}`, { size: 12.5, color: M.pos, halo: M.bg, alpha: k });
        }
      } else if (c.type === 'resistor') {
        if (c.orient === 'h') {
          const [sx, sy] = V.S(P, ...to3D(c.x, c.y, 0.72));
          tex(P, sx, sy, `${c.label}=${tn(c.R, 0)}\\ \\Omega`, { size: 14.5, color: M.text, halo: M.bg, alpha: k });
        } else {
          const [sx, sy] = V.S(P, ...to3D(c.x + 0.42, c.y, 0.36));
          tex(P, sx, sy, `${c.label}=${tn(c.R, 0)}\\ \\Omega`, { size: 14, color: M.text, halo: M.bg, alpha: k, align: 'left' });
        }
      } else if (c.type === 'capacitor') {
        const [sx, sy0] = V.S(P, ...to3D(c.x + 0.56, c.y + 0.62, 1.24));
        const row = P.cam.w > 680 ? document.getElementById('teachRow')?.getBoundingClientRect() : null;
        const sy = row?.height > 4 && sx + 60 > row.left && sy0 > row.top - 20 ? Math.max(sy0, row.bottom + 22) : sy0;   // sotto «Dimostra»
        tex(P, sx, sy - 10, `C=${tn(c.C_F * 1e6, 0)}\\ \\mu\\mathrm{F}`, { size: 14.5, color: M.text, halo: M.bg, alpha: k });
        tex(P, sx, sy + 9, `V_C=${tn(c.VC, 2)}\\ \\mathrm{V}`, { size: 13.5, color: M.vec.vel, halo: M.bg, alpha: k });
        const absF = c.Qinf > 1e-12 ? Math.abs(c.q / c.Qinf) : 0;
        if (absF > 0.08) {
          const [ex, ey] = V.S(P, ...to3D(c.x + 0.88, c.y, 0.34));
          tex(P, ex, ey, '\\vec{E}', { size: 15, color: M.field, halo: M.bg, alpha: k * clamp(absF * 1.4, 0.3, 1) });
        }
      } else if (c.type === 'deviator') {
        const [sx, sy] = V.S(P, ...to3D(c.x, c.y + 0.15, 0.86));
        const modeLbl = c.mode === 'charge' ? '\\text{Carica}' : c.mode === 'discharge' ? '\\text{Scarica}' : '\\text{Aperto}';
        tex(P, sx, sy, modeLbl, { size: 13, color: c.mode === 'charge' ? M.pos : c.mode === 'discharge' ? M.vec.vel : M.muted, halo: M.bg, alpha: k });
      }
    }
  }
}

/* ================= Sonde, Kirchhoff, Energia, Pannello Generatore, Oscilloscopio ================= */

function drawProbes(P, M, st, sol, showKirchhoff = false) {
  const { ctx, cam } = P;
  const compact = cam.w <= 680;
  const pr = st.probes;
  if (!pr) return;
  const vP = probeVoltage(pr.vPos, sol);
  const vN = probeVoltage(pr.vNeg, sol);
  const dV = (vP !== null && vN !== null) ? vP - vN : null;

  ctx.save();
  for (const n of sol.nodes) {
    const [nx, ny] = P.S(n.x, n.y);
    ctx.fillStyle = n.junction ? M.text : M.muted;
    ctx.globalAlpha = n.junction ? 0.9 : 0.35;
    ctx.beginPath(); ctx.arc(nx, ny, n.junction ? (compact ? 3.5 : 4.2) : (compact ? 2.5 : 3.0), 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();

  const [px, py] = P.S(pr.vPos.x, pr.vPos.y), [nx, ny] = P.S(pr.vNeg.x, pr.vNeg.y);
  const vLabel = dV === null ? '\\Delta V = \\text{—}' : `\\Delta V = ${tn(dV, 2)}\\ \\mathrm{V}`;
  const vSize = compact ? 11.5 : 14.5;
  const vb = texBox(P, vLabel, vSize), bw = vb.w + (compact ? 14 : 22), bh = compact ? 23 : 28;
  const isVerticalPair = Math.abs(px - nx) < 44 && Math.abs(py - ny) > 56;
  let vMidX, vMidY;
  if (compact) {
    const rawX = isVerticalPair && px > cam.w * 0.6
      ? cam.w - bw * 0.5 - 12
      : (isVerticalPair ? px : (px + nx) * 0.5);
    vMidX = clamp(rawX, bw * 0.5 + 8, cam.w - bw * 0.5 - 8);
    const vLift = isVerticalPair
      ? (showKirchhoff && sol.kirchhoff.nodes.length ? 42 : 29)
      : (showKirchhoff && sol.kirchhoff.nodes.length ? 54 : 42);
    vMidY = Math.max(66, Math.min(py, ny) - vLift);
  } else {
    vMidX = isVerticalPair
      ? Math.min(px, nx) - bw * 0.5 - 24
      : (px + nx) * 0.5;
    vMidY = isVerticalPair
      ? py + (ny - py) * (sol.scene === 'mixed' ? 0.76 : sol.scene === 'parallel' ? 0.2 : 0.5)   // nel misto a metà altezza c'è già l'etichetta di R₂
      : Math.min(py, ny) - (showKirchhoff && sol.kirchhoff.nodes.length ? 64 : 50);
  }

  ctx.save();
  ctx.lineWidth = compact ? 1.3 : 1.5; ctx.setLineDash([4, 3]);
  if (compact && isVerticalPair) {
    const posAttachX = clamp(px, vMidX - bw * 0.35, vMidX + bw * 0.35);
    ctx.strokeStyle = M.pos; ctx.globalAlpha = 0.7;
    ctx.beginPath(); ctx.moveTo(px, py); ctx.quadraticCurveTo(px, (py + vMidY) * 0.5, posAttachX, vMidY + bh * 0.5); ctx.stroke();
    ctx.strokeStyle = M.neg; ctx.globalAlpha = 0.58;
    const railX = Math.min(px, nx) - 29;
    ctx.beginPath();
    ctx.moveTo(nx, ny);
    ctx.quadraticCurveTo(railX, ny, railX, (py + ny) * 0.5);
    ctx.quadraticCurveTo(railX, py - 10, vMidX - bw * 0.35, vMidY + bh * 0.5);
    ctx.stroke();
  } else if (isVerticalPair) {
    ctx.strokeStyle = M.pos; ctx.globalAlpha = 0.7;
    ctx.beginPath(); ctx.moveTo(px, py); ctx.quadraticCurveTo(vMidX + bw * 0.35, py, vMidX + 8, vMidY - bh * 0.4); ctx.stroke();
    ctx.strokeStyle = M.neg;
    ctx.beginPath(); ctx.moveTo(nx, ny); ctx.quadraticCurveTo(vMidX + bw * 0.35, ny, vMidX + 8, vMidY + bh * 0.4); ctx.stroke();
  } else {
    ctx.strokeStyle = M.pos; ctx.globalAlpha = 0.7;
    ctx.beginPath(); ctx.moveTo(px, py); ctx.quadraticCurveTo(px, vMidY + 12, vMidX - 18, vMidY + 8); ctx.stroke();
    ctx.strokeStyle = M.neg;
    ctx.beginPath(); ctx.moveTo(nx, ny); ctx.quadraticCurveTo(nx, vMidY + 12, vMidX + 18, vMidY + 8); ctx.stroke();
  }
  ctx.setLineDash([]); ctx.globalAlpha = 1;

  for (const [x, y, col, sym, key] of [[px, py, M.pos, '+', 'vPos'], [nx, ny, M.neg, '−', 'vNeg']]) {
    const hov = hoverTarget?.kind === 'probe' && hoverTarget.key === key;
    ctx.fillStyle = col; ctx.globalAlpha = hov ? 0.35 : 0.18;
    ctx.beginPath(); ctx.arc(x, y, compact ? 13 : 16, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1; ctx.fillStyle = M.bg; ctx.strokeStyle = col; ctx.lineWidth = compact ? 2.2 : 2.5;
    ctx.beginPath(); ctx.arc(x, y, compact ? 8 : 10, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = col; ctx.font = `bold ${compact ? 11 : 13}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(sym, x, y + 0.5);
  }

  ctx.fillStyle = M.dark ? 'rgba(20,22,28,0.92)' : 'rgba(252,250,245,0.94)';
  ctx.strokeStyle = M.pos; ctx.lineWidth = 1.5;
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(vMidX - bw / 2, vMidY - bh / 2, bw, bh, compact ? 7 : 8);
  else ctx.rect(vMidX - bw / 2, vMidY - bh / 2, bw, bh);
  ctx.fill(); ctx.stroke();
  ctx.restore();
  tex(P, vMidX, vMidY + (compact ? 3.5 : 4.5), vLabel, { size: vSize, color: M.text });

  const aRead = probeCurrent(pr.amp, sol);
  const [ax, ay] = P.S(pr.amp.x, pr.amp.y);
  const hovA = hoverTarget?.kind === 'probe' && hoverTarget.key === 'amp';
  const ampCol = M.vec.acc;

  ctx.save();
  ctx.fillStyle = ampCol; ctx.globalAlpha = hovA ? 0.28 : 0.14;
  ctx.beginPath(); ctx.arc(ax, ay, compact ? 14 : 18, 0, Math.PI * 2); ctx.fill();
  ctx.globalAlpha = 1; ctx.strokeStyle = ampCol; ctx.lineWidth = compact ? 2.2 : 2.6;
  ctx.beginPath(); ctx.arc(ax, ay, compact ? 9 : 11.5, 0, Math.PI * 2); ctx.stroke();

  const aSize = compact ? 11.5 : 14;
  const aLabel = !aRead ? 'I = \\text{—}' : `${aRead.label} = ${uElec(aRead.I, 'A', 1)}`;
  const ab = texBox(P, aLabel, aSize), aw = ab.w + (compact ? 12 : 18), ah = compact ? 22 : 26;
  const axBox = compact ? clamp(ax, aw * 0.5 + 8, cam.w - aw * 0.5 - 8) : ax;
  const ayBox = compact ? ay + 25 : (pr.amp.y < -0.5 ? ay - 28 : ay + 28);
  ctx.fillStyle = M.dark ? 'rgba(20,22,28,0.92)' : 'rgba(252,250,245,0.94)';
  ctx.strokeStyle = ampCol; ctx.lineWidth = 1.5;
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(axBox - aw / 2, ayBox - ah / 2, aw, ah, compact ? 7 : 8);
  else ctx.rect(axBox - aw / 2, ayBox - ah / 2, aw, ah);
  ctx.fill(); ctx.stroke();
  ctx.restore();
  tex(P, axBox, ayBox + (compact ? 3.5 : 4.5), aLabel, { size: aSize, color: ampCol });
}

function drawKirchhoff(P, M, sol) {
  const { ctx } = P;
  const g = stage.grow('kirchhoff', 0.55);
  if (g <= 0.01) return;

  for (const lp of sol.kirchhoff.loops) {
    const [cx, cy] = P.S(lp.cx, lp.cy);
    const [rxPt] = P.S(lp.cx + lp.rx, lp.cy);
    const [, ryPt] = P.S(lp.cx, lp.cy + lp.ry);
    const rx = Math.abs(rxPt - cx), ry = Math.abs(cy - ryPt);
    if (rx < 20 || ry < 20) continue;
    ctx.save();
    ctx.globalAlpha = g * (lp.active ? 0.72 : 0.25);
    ctx.strokeStyle = M.vec.tension; ctx.fillStyle = M.vec.tension;
    ctx.lineWidth = 2; ctx.setLineDash([6, 5]);
    ctx.beginPath(); ctx.ellipse(cx, cy, rx * 0.72, ry * 0.62, 0, -Math.PI * 0.85, Math.PI * 0.95); ctx.stroke();
    ctx.setLineDash([]);
    const ax = cx + rx * 0.72 * Math.cos(-0.2), ay = cy + ry * 0.62 * Math.sin(-0.2);
    ctx.beginPath(); ctx.moveTo(ax, ay + 6); ctx.lineTo(ax - 5, ay - 4); ctx.lineTo(ax + 5, ay - 3); ctx.closePath(); ctx.fill();
    ctx.restore();
    tex(P, cx, cy + 4, lp.eq, { size: 14.5, color: M.vec.tension, halo: M.bg, alpha: g * (lp.active ? 0.95 : 0.45) });
  }

  for (const nd of sol.kirchhoff.nodes) {
    const [nx, ny] = P.S(nd.x, nd.y);
    ctx.save();
    ctx.globalAlpha = g * 0.85; ctx.strokeStyle = M.vec.normal; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.arc(nx, ny, 13, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
    tex(P, nx + (nd.dx ?? 0), ny + (nd.side === 'above' ? -28 : 30), `\\text{Nodo }${nd.label}:\\ ${nd.eq}`, { size: 14, color: M.vec.normal, halo: M.bg, alpha: g });
  }
}

// Margine superiore sicuro per i pannelli a destra (Bilancio energia / Potenza P / Fasori)
// così non finiscono mai sotto le formule chiave o il pulsante ✦ Dimostra.
function rightPanelMinTop(cam, sx0, W, fallbackTop) {
  if (typeof document === 'undefined' || document.body.classList.contains('insp-open')) return fallbackTop;
  const insp = document.getElementById('inspector');
  if (!insp || insp.classList.contains('hidden')) return fallbackTop;
  const inspRect = insp.getBoundingClientRect();
  const hasTopRight = !insp.classList.contains('no-key') || insp.classList.contains('has-teach');
  if (!hasTopRight || inspRect.width <= 0) return fallbackTop;
  if (sx0 + W <= inspRect.left - 8) return fallbackTop;
  let yMin = Math.max(fallbackTop, 255);
  for (const el of [document.getElementById('teachRow'), insp.querySelector('.insp-key')]) {
    if (!el || el.classList.contains('hidden')) continue;
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0 && r.left > cam.w * 0.5 && r.bottom < cam.h * 0.65) {
      yMin = Math.max(yMin, r.bottom + 14);
    }
  }
  return yMin;
}

function drawEnergyPanel(P, M, st, sol) {
  const { ctx, cam } = P;
  if (cam.w <= 680) return;
  if (sol.scene === 'rc_ac') {
    drawPhasorPanel(P, M, st, sol);
    return;
  }
  const g = stage.grow('energyPanel', 0.45);
  if (g <= 0.01) return;
  const pad = cam.padFn?.() ?? { top: 76, right: 24, bottom: 124, left: 24 };
  const freeRight = cam.w - pad.right - 8;
  const [rightCompX] = P.S(3.25, 0);
  const [worldX0, syTop0] = P.S(5.35, 1.65), [, syBot] = P.S(7.65, -1.65);
  const sx0 = Math.max(worldX0, rightCompX + 128);
  const W = Math.min(168, freeRight - sx0);
  const syTop = Math.max(syTop0, rightPanelMinTop(cam, sx0, W, pad.top + 6));
  const H = syBot - syTop;
  if (W < 124 || H < 88) return;
  const sx1 = sx0 + W;

  ctx.save();
  ctx.globalAlpha = g;
  ctx.fillStyle = M.dark ? 'rgba(255,255,255,0.035)' : 'rgba(35,33,28,0.04)';
  ctx.strokeStyle = M.dark ? 'rgba(255,255,255,0.12)' : 'rgba(35,33,28,0.14)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(sx0, syTop, W, H, 10);
  else ctx.rect(sx0, syTop, W, H);
  ctx.fill(); ctx.stroke();

  const isDcPower = sol.scene !== 'rc';
  const barBot = syBot - 36, barTop = syTop + 50, barH = Math.max(24, barBot - barTop);
  const bw = Math.min(34, W * 0.22);
  const xBar1 = sx0 + W * 0.27 - bw / 2, xBar2 = sx0 + W * 0.72 - bw / 2;
  const lblSize = W < 148 ? 11.5 : 13;

  if (sol.scene === 'rc') {
    // A sinistra l'energia disponibile (quella iniziale di C più il lavoro del generatore), a destra dove è finita.
    const U0 = st.U0 ?? 0, Emax = Math.max(1e-9, sol.Qinf * sol.emf, U0 + st.Wgen, sol.UC + st.EJ);
    const hU0 = clamp(U0 / Emax, 0, 1) * barH;
    const hGen = clamp(st.Wgen / Emax, 0, 1) * barH;
    const hUC = clamp(sol.UC / Emax, 0, 1) * barH;
    const hEJ = clamp(st.EJ / Emax, 0, 1) * barH;
    ctx.fillStyle = M.vec.tension; ctx.globalAlpha = g * 0.82; ctx.fillRect(xBar1, barBot - hU0 - hGen, bw, hGen);
    ctx.fillStyle = M.vec.vel; ctx.fillRect(xBar1, barBot - hU0, bw, hU0);
    ctx.fillRect(xBar2, barBot - hUC, bw, hUC);
    ctx.fillStyle = M.pos; ctx.fillRect(xBar2, barBot - hUC - hEJ, bw, hEJ);
    ctx.globalAlpha = g * 0.6; ctx.strokeStyle = M.muted;
    ctx.beginPath(); ctx.moveTo(sx0 + 10, barBot); ctx.lineTo(sx1 - 10, barBot); ctx.stroke();
    ctx.restore();
    tex(P, (sx0 + sx1) / 2, syTop + 18, '\\text{Bilancio energia}', { size: 13.5, color: M.text, alpha: g });
    tex(P, xBar1 + bw / 2, barBot + 18, U0 > 1e-12 ? 'U_0 + W_{\\text{gen}}' : 'W_{\\text{gen}}', { size: lblSize, color: U0 > 1e-12 ? M.text : M.vec.tension, alpha: g });
    tex(P, xBar2 + bw / 2, barBot + 18, 'U_C + E_J', { size: lblSize, color: M.text, alpha: g });
    if (st.Wgen > 1e-9) {
      const pctC = Math.round((sol.UC / Math.max(1e-12, sol.UC + st.EJ)) * 100);
      tex(P, xBar2 + bw / 2, barBot - hUC - hEJ - 10, `${pctC}\\%\\ C`, { size: 11.5, color: M.vec.vel, alpha: g });
    }
  } else {
    const Pmax = Math.max(1e-6, sol.Pgen * 1.15);
    const hGen = clamp(sol.Pgen / Pmax, 0, 1) * barH;
    ctx.fillStyle = M.vec.tension; ctx.globalAlpha = g * 0.82; ctx.fillRect(xBar1, barBot - hGen, bw, hGen);
    let yCur = barBot;
    for (const pw of sol.powers) {
      const h = clamp(pw.P / Pmax, 0, 1) * barH;
      ctx.fillStyle = M.vec[pw.color] ?? M.pos; ctx.fillRect(xBar2, yCur - h, bw, h);
      yCur -= h;
    }
    ctx.globalAlpha = g * 0.6; ctx.strokeStyle = M.muted;
    ctx.beginPath(); ctx.moveTo(sx0 + 10, barBot); ctx.lineTo(sx1 - 10, barBot); ctx.stroke();
    ctx.restore();
    tex(P, (sx0 + sx1) / 2, syTop + 17, '\\text{Potenza } P', { size: 13.5, color: M.text, alpha: g });
    tex(P, (sx0 + sx1) / 2, syTop + 34, uElec(sol.Pgen, 'W', 2), { size: 12.5, color: M.muted, alpha: g });
    tex(P, xBar1 + bw / 2, barBot + 18, 'P_{\\text{gen}}', { size: lblSize, color: M.vec.tension, alpha: g });
    tex(P, xBar2 + bw / 2, barBot + 18, '\\sum P_R', { size: lblSize, color: M.text, alpha: g });
  }
}

// Diagramma fasoriale live nel pannello destro per RC in corrente alternata.
function drawPhasorPanel(P, M, st, sol) {
  const { ctx, cam } = P;
  if (cam.w <= 680) return;
  const g = stage.grow('phasorPanel', 0.45);
  if (g <= 0.01) return;
  const pad = cam.padFn?.() ?? { top: 76, right: 24, bottom: 124, left: 24 };
  const freeRight = cam.w - pad.right - 8;
  const [rightCompX] = P.S(3.25, 0);
  const [worldX0, syTop0] = P.S(5.25, 1.85), [, syBot0] = P.S(7.75, -1.85);
  const tight = freeRight - rightCompX < 256;
  const capGap = tight ? 106 : 128;
  const sx0 = Math.max(tight ? rightCompX + capGap : worldX0, rightCompX + capGap);
  const W = Math.min(182, freeRight - sx0);
  const H0 = Math.max(tight ? 142 : 150, syBot0 - syTop0);
  const minTop = rightPanelMinTop(cam, sx0, W, pad.top + 6);
  const syTop = Math.max((syTop0 + syBot0) * 0.5 - H0 * 0.5, minTop);
  const syBotMax = (hasCap(lastParams ?? { scene: sol.scene }) && lastParams?.showTrace)
    ? cam.h - pad.bottom - 122
    : cam.h - pad.bottom - 10;
  const syBot = Math.min(syBotMax, Math.max(syBot0, syTop + (tight ? 142 : 150)));
  const H = syBot - syTop;
  if (W < 104 || H < 120) return;
  const sx1 = sx0 + W;

  ctx.save();
  ctx.globalAlpha = g;
  ctx.fillStyle = M.dark ? 'rgba(255,255,255,0.035)' : 'rgba(35,33,28,0.04)';
  ctx.strokeStyle = M.dark ? 'rgba(255,255,255,0.12)' : 'rgba(35,33,28,0.14)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(sx0, syTop, W, H, 10);
  else ctx.rect(sx0, syTop, W, H);
  ctx.fill(); ctx.stroke();

  const cx = (sx0 + sx1) * 0.5;
  const cy = syTop + 26 + (H - 64) * 0.5;
  const rPx = Math.min(W * 0.37, (H - 68) * 0.48);

  // Cerchio discreto e assi croce
  ctx.strokeStyle = M.muted;
  ctx.globalAlpha = g * 0.28;
  ctx.lineWidth = 1.1;
  ctx.beginPath(); ctx.arc(cx, cy, rPx, 0, Math.PI * 2); ctx.stroke();
  ctx.setLineDash([3, 4]);
  ctx.beginPath();
  ctx.moveTo(cx - rPx - 6, cy); ctx.lineTo(cx + rPx + 6, cy);
  ctx.moveTo(cx, cy - rPx - 6); ctx.lineTo(cx, cy + rPx + 6);
  ctx.stroke();
  ctx.setLineDash([]);

  const drawVec = (x0, y0, x1, y1, col, lw = 2.4, dash = null) => {
    const dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy);
    if (len < 3) return;
    const ux = dx / len, uy = dy / len;
    ctx.save();
    ctx.globalAlpha = g;
    ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = lw; ctx.lineCap = 'round';
    if (dash) ctx.setLineDash(dash);
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
    ctx.setLineDash([]);
    if (!dash) {
      const hl = Math.min(8, len * 0.45), hw = hl * 0.46;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x1 - ux * hl - uy * hw, y1 - uy * hl + ux * hw);
      ctx.lineTo(x1 - ux * hl + uy * hw, y1 - uy * hl - ux * hw);
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  };

  // Fasori rotanti in senso antiorario: ε(t) ad angolo ωt, V_R e I a ωt + φ_I, V_C a ωt + φ_C (= ωt + φ_I − π/2)
  const emf = Math.max(1e-6, sol.emf);
  const angE = sol.omega * st.t;
  const angI = angE + sol.phiI;
  const angC = angE + sol.phiC;
  const lenR = rPx * (sol.VRtot0 / emf);
  const lenC = rPx * (sol.VC0 / emf);

  const ex = cx + rPx * Math.cos(angE), ey = cy - rPx * Math.sin(angE);
  const rx = cx + lenR * Math.cos(angI), ry = cy - lenR * Math.sin(angI);
  const vxC = cx + lenC * Math.cos(angC), vyC = cy - lenC * Math.sin(angC);

  // Arco angolo di sfasamento φ_C tra ε_0 e V_C (in senso orario da angE ad angC)
  const arcR = Math.min(24, rPx * 0.42);
  ctx.save();
  ctx.globalAlpha = g * 0.8;
  ctx.strokeStyle = M.vec.acc;
  ctx.lineWidth = 1.6;
  // In canvas (y giù), angolo canvas = -angolo matematico; da -angE a -angC (verso orario = true)
  ctx.beginPath();
  ctx.arc(cx, cy, arcR, -angE, -angC, false);
  ctx.stroke();
  ctx.restore();

  // Triangolo rettangolo tratteggiato V_R + V_C = ε_0
  drawVec(rx, ry, ex, ey, M.vec.vel, 1.3, [3, 3]);
  drawVec(cx, cy, rx, ry, M.vec.normal, 2.3);
  drawVec(cx, cy, vxC, vyC, M.vec.vel, 2.3);
  drawVec(cx, cy, ex, ey, M.pos, 2.6);

  ctx.restore();

  const lbl = W < 138 ? 10.5 : 11.5;
  tex(P, cx, syTop + 16, W < 138 ? '\\text{Fasori}' : '\\text{Fasori } (\\omega t)', { size: W < 138 ? 12 : 13.5, color: M.text, alpha: g });
  const phiDeg = (sol.phiC * 180) / Math.PI;
  tex(P, cx, syTop + H - 24, `\\varphi_C = ${tn(phiDeg, W < 138 ? 0 : 1)}^\\circ`, { size: W < 138 ? 11.5 : 12.5, color: M.vec.acc, alpha: g });
  tex(P, sx0 + W * 0.20, syTop + H - 9, 'V_R', { size: lbl, color: M.vec.normal, alpha: g });
  tex(P, cx, syTop + H - 9, 'V_C', { size: lbl, color: M.vec.vel, alpha: g });
  tex(P, sx0 + W * 0.80, syTop + H - 9, '\\varepsilon_0', { size: lbl, color: M.pos, alpha: g });
}

// Pannello compatto stile generatore da banco, centrato nella zona libera tra il Dock .kp-dock
// a sinistra e le formule chiave / ✦ Dimostra a destra. (La vista 3D è nella pillola topbar «3D».)
function drawHUD(P, M, st, p, sol) {
  const { ctx, cam } = P;
  if (cam.w <= 680 || document.body.classList.contains('deriving') || document.body.classList.contains('lesson')) {
    uiHits.genAction = null;
    return;
  }
  const pad = cam.padFn?.() ?? { top: 76, right: 24, bottom: 124, left: 24 };

  // Limite sinistro: dopo il Dock .kp-dock se aperto (altrimenti pad.left).
  const kpEl = document.getElementById('keyParams');
  const kpShown = kpEl && !kpEl.classList.contains('hidden')
    && (!document.body.classList.contains('insp-params-open') || document.body.classList.contains('lesson'));
  const kpDock = kpShown ? (kpEl.querySelector('.kp-dock') ?? kpEl) : null;
  const kpRect = kpDock ? kpDock.getBoundingClientRect() : null;
  const leftBound = kpRect && kpRect.width > 0
    ? Math.max(pad.left, kpRect.right + 12)
    : pad.left;

  // Limite destro: prima delle formule chiave / ✦ Dimostra (e dell'ispettore se aperto).
  const inspEl = document.getElementById('inspector');
  const inspShown = inspEl && !inspEl.classList.contains('hidden')
    && (document.body.classList.contains('insp-open') || !inspEl.classList.contains('no-key') || inspEl.classList.contains('has-teach'));
  const inspRect = inspShown ? inspEl.getBoundingClientRect() : null;
  const rightBound = Math.min(
    cam.w - 320,
    inspRect && inspRect.width > 0 ? inspRect.left - 12 : cam.w - pad.right,
  );

  const freeW = rightBound - leftBound;
  if (freeW < 200) {
    uiHits.genAction = null;
    return;
  }

  const gw = 198, gh = 74;
  const gx = leftBound + (freeW - gw) * 0.5;
  const gy = pad.top + 6;

  // Pannello compatto «Generatore»
  ctx.save();
  ctx.fillStyle = M.dark ? 'rgba(18,20,26,0.90)' : 'rgba(255,253,248,0.93)';
  ctx.strokeStyle = M.dark ? 'rgba(255,255,255,0.14)' : 'rgba(35,33,28,0.16)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(gx, gy, gw, gh, 10);
  else ctx.rect(gx, gy, gw, gh);
  ctx.fill(); ctx.stroke();

  // Intestazione strumento: DC / Gradino / AC
  ctx.fillStyle = M.muted;
  ctx.font = '600 10.5px -apple-system, system-ui, sans-serif';
  ctx.textAlign = 'left'; ctx.textBaseline = 'top';
  ctx.fillText(isAC(p) ? 'GEN · AC' : isRC(p) ? 'GEN · GRADINO' : 'GEN · DC', gx + 10, gy + 11);

  // Pillola azione rapida (Carica/Scarica o ON/OFF), bersaglio centrato ≥ 44 px
  const actW = 64, actH = 24, actX = gx + gw - actW - 8, actY = gy + 6;
  uiHits.genAction = { x: actX - 6, y: actY + actH / 2 - 22, w: Math.max(44, actW + 12), h: 44 };
  const actOn = isRC(p) ? sol.rcMode === 'charge' : sol.swMain;
  const actTxt = isRC(p) ? (sol.rcMode === 'charge' ? 'Carica' : sol.rcMode === 'discharge' ? 'Scarica' : 'Aperto') : (sol.swMain ? 'ON' : 'OFF');
  const actCol = isRC(p)
    ? (sol.rcMode === 'charge' ? M.pos : sol.rcMode === 'discharge' ? M.vec.vel : M.muted)
    : (sol.swMain ? M.vec.normal : M.pos);
  ctx.fillStyle = actCol;
  ctx.globalAlpha = hoverTarget?.kind === 'genAction' ? 0.28 : 0.16;
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(actX, actY, actW, actH, 6);
  else ctx.rect(actX, actY, actW, actH);
  ctx.fill();
  ctx.globalAlpha = 1; ctx.strokeStyle = actCol; ctx.lineWidth = 1.2; ctx.stroke();
  ctx.fillStyle = actCol;
  ctx.font = '600 11.5px -apple-system, system-ui, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(actTxt, actX + actW / 2, actY + actH / 2 + 0.5);

  // Letture digitali live V_in e I
  const iFmt = fmtElec(sol.I, 'A', 1);
  ctx.fillStyle = M.text;
  ctx.font = '600 13px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  const vSign = isAC(p) && sol.Vterm >= 0 ? '+' : '';
  ctx.fillText(`V: ${vSign}${sol.Vterm.toFixed(2)} V`, gx + 10, gy + 44);
  if (isAC(p)) {
    ctx.fillStyle = M.pos;
    ctx.textAlign = 'right';
    ctx.font = '600 11px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText(`f: ${sol.freq.toFixed(2)} Hz`, gx + gw - 10, gy + 44);
    ctx.textAlign = 'left';
    ctx.font = '600 13px ui-monospace, SFMono-Regular, Menlo, monospace';
  }
  ctx.fillStyle = M.vec.acc;
  ctx.fillText(`I: ${iFmt.v.toFixed(iFmt.d)} ${iFmt.u}`, gx + 10, gy + 61);
  ctx.fillStyle = M.muted;
  ctx.textAlign = 'right';
  ctx.font = '11px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillText(actOn ? 'OUT ●' : 'OUT ○', gx + gw - 10, gy + 61);
  ctx.restore();
}

// Bordo inferiore del pannello dei cursori, se sta sopra la colonna a sinistra di x (px): lì sotto comincia lo spazio libero.
function dockBottom(cam, x) {
  const el = typeof document !== 'undefined' ? document.getElementById('keyParams') : null;
  if (!el || el.classList.contains('hidden')) return 0;
  const cs = getComputedStyle(el), r = el.getBoundingClientRect();
  if (cs.visibility === 'hidden' || Number(cs.opacity) < 0.05 || r.width < 4 || r.right < x || r.top > cam.h * 0.5) return 0;
  return r.bottom;
}

function drawPotLegend(P, M, emf, bipolar = false) {
  const { ctx, cam } = P;
  if (cam.w <= 680) return;
  const pad = cam.padFn?.() ?? { top: 76, right: 24, bottom: 124, left: 24 };
  const [gx] = P.S(-3.2, 0);
  const [worldX, syTop0] = P.S(-5.35, 1.35), [, syBot] = P.S(-5.35, -1.35);
  const sx = Math.min(worldX, gx - 110), syTop = Math.max(syTop0, dockBottom(cam, sx) + 28);
  const H = syBot - syTop;
  if (H < 60 || sx < pad.left + 20) return;
  ctx.save();
  const grad = ctx.createLinearGradient(0, syTop, 0, syBot);
  grad.addColorStop(0, M.pos);
  grad.addColorStop(0.5, M.dark ? '#b9beca' : '#7b7466');
  grad.addColorStop(1, M.neg);
  ctx.fillStyle = grad;
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(sx - 4, syTop, 8, H, 4);
  else ctx.rect(sx - 4, syTop, 8, H);
  ctx.fill();
  ctx.restore();
  if (bipolar) {
    tex(P, sx, syTop - 12, `+${tn(emf, 0)}\\ \\mathrm{V}`, { size: 12, color: M.pos, halo: M.bg });
    tex(P, sx + 10, (syTop + syBot) * 0.5 + 4, '0', { size: 11.5, color: M.muted, halo: M.bg, align: 'left' });
    tex(P, sx, syBot + 15, `-${tn(emf, 0)}\\ \\mathrm{V}`, { size: 12, color: M.neg, halo: M.bg });
  } else {
    tex(P, sx, syTop - 12, `${tn(emf, 0)}\\ \\mathrm{V}`, { size: 12, color: M.pos, halo: M.bg });
    tex(P, sx, syBot + 15, '0\\ \\mathrm{V}', { size: 12, color: M.neg, halo: M.bg });
  }
}

// Oscilloscopio Input / Output live in RC: V_in (rosso tratteggiato) + V_out = V_C (azzurro) e I(t) (oro).
function drawRCTraces(P, M, st, sol, is3d) {
  const { ctx, cam } = P;
  const compact = cam.w <= 680;
  const sheetOpen = typeof document !== 'undefined' && document.body.classList.contains('insp-open');
  if (compact && sheetOpen) return;
  const g = stage.grow('rcTraces', 0.5);
  if (g <= 0.01) return;
  const pad = cam.padFn?.() ?? { top: 76, right: 24, bottom: 124, left: 24 };
  const ac = !!sol.ac;
  const tSpan = ac ? clamp(2.5 / Math.max(0.05, sol.freq), 0.5, 25) : Math.max(0.5, sol.tau * 5.2);

  // Evita sempre sovrapposizioni con la pillola «✎ Annota» e il badge «Nuovo qui?» in basso.
  let uiBottom = cam.h - pad.bottom - 14;
  if (typeof document !== 'undefined') {
    for (const sel of ['#inkToggleBtn', '.tour-nudge']) {
      const el = document.querySelector(sel);
      if (!el || el.classList.contains('hidden')) continue;
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0 && r.top > cam.h * 0.55) {
        uiBottom = Math.min(uiBottom, r.top - 16);
      }
    }
  }

  let l1, r1, l2, r2, yTop1, yBot1, yTop2, yBot2;
  if (compact) {
    // Su smartphone con bottom sheet chiuso: due oscillogrammi impilati a tutta larghezza sotto il circuito.
    l1 = l2 = pad.left + 32;
    r1 = r2 = cam.w - pad.right - 46;
    if (r1 - l1 < 100) return;
    const [, circBot] = is3d ? [0, cam.h * 0.44] : P.S(0, -1.7);
    const startY = Math.max(circBot + (is3d ? 24 : 52), pad.top + 180);
    const availH = uiBottom - startY;
    const gapY = 54;
    const hOne = Math.min(82, Math.floor((availH - gapY) * 0.5));
    if (hOne < 46) return;
    yBot2 = uiBottom;
    yTop2 = yBot2 - hOne;
    yBot1 = yTop2 - gapY;
    yTop1 = yBot1 - hOne;
  } else {
    // Posizionamento in coordinate schermo con gap garantito tra "t (s)" del primo grafico e le tacche Y del secondo!
    const lPad = 42, rPad = 56;
    const availW = cam.w - pad.left - pad.right - lPad - rPad;
    const gap = Math.max(122, Math.min(138, Math.round(availW * 0.21)));
    const wOne = Math.min(320, Math.floor((availW - gap) * 0.5));
    if (wOne < 100) return;
    const totalW = wOne * 2 + gap;
    const x0 = pad.left + lPad + Math.max(0, (availW - totalW) * 0.5);
    l1 = x0; r1 = x0 + wOne;
    l2 = r1 + gap; r2 = l2 + wOne;
    if (is3d) {
      yBot1 = yBot2 = uiBottom;
      yTop1 = yTop2 = uiBottom - 104;
    } else {
      const [, circBot] = P.S(0, -1.9);
      yBot1 = yBot2 = uiBottom;
      yTop1 = yTop2 = Math.min(uiBottom - 78, Math.max(circBot + 32, uiBottom - 114));
      if (uiBottom - yTop1 < 60) return;
    }
  }

  const vMax = Math.max(1, sol.emf * (ac ? 1.15 : 1.12));
  const vMin = ac ? -vMax : 0;
  const vyV = v => yBot1 - ((v - vMin) / (vMax - vMin)) * (yBot1 - yTop1);
  chartTrace(P, st.trVC, st.t, {
    left: l1, right: r1, vy: vyV, vmin: vMin, vmax: vMax, tSpan,
    color: M.vec.vel, grow: g, name: 'V_{\\text{out}}', unit: 'V', nowV: sol.VC,
  });

  // Curva V_in(t) tratteggiata sovrapposta (gradino in DC, sinusoide ε(t) in AC)
  if (st.trVin?.length > 1) {
    const W = r1 - l1, pxs = W / tSpan, t0w = Math.max(0, st.t - tSpan);
    ctx.save();
    ctx.strokeStyle = M.pos; ctx.lineWidth = 1.6; ctx.setLineDash([4, 4]); ctx.globalAlpha = 0.78 * g;
    ctx.beginPath();
    let started = false, lastX = l1, lastVin = st.trVin[st.trVin.length - 1][1];
    for (const [t, vin] of st.trVin) {
      if (t < t0w) continue;
      const x = l1 + (t - t0w) * pxs, y = vyV(vin);
      if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y);
      lastX = x;
    }
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
    const lblX = clamp(lastX + 18, l1 + 66, r1 - 4);
    const lblY = Math.max(yTop1 + 10, Math.min(yBot1 - 12, vyV(lastVin) - 8));
    tex(P, lblX, lblY, 'V_{\\text{in}}', { size: compact ? 11.5 : 12.5, color: M.pos, align: lblX > r1 - 12 ? 'right' : 'left', halo: M.bg, alpha: 0.92 * g });
  }

  const ImaxMA = ac
    ? Math.max(1, sol.I0 * 1000 * 1.2)
    : Math.max(1, (sol.emf / Math.max(1, sol.Rtot)) * 1000 * 1.15);
  const vyI = v => yBot2 - ((v + ImaxMA) / (2 * ImaxMA)) * (yBot2 - yTop2);
  chartTrace(P, st.trI, st.t, {
    left: l2, right: r2, vy: vyI, vmin: -ImaxMA, vmax: ImaxMA, tSpan,
    color: M.vec.acc, grow: g, name: 'I', unit: 'mA', nowV: sol.I * 1000,
  });
}

/* ================= Interazione (pulsanti HUD, interruttori 2D/3D, sonde) ================= */

const inRect = (x, y, r) => r && x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;

function hitTest(sx, sy, cam, p, st) {
  if (!st || !p) return null;
  if (inRect(sx, sy, uiHits.genAction)) return { kind: 'genAction' };

  const sol = solveCircuit(p, st);
  const proj = (x, y) => (p.show3d && lastV3 && typeof lastV3.p === 'function'
    ? cam.toScreen(...lastV3.p(...to3D(x, y, 0.26)))
    : cam.toScreen(x, y));

  // Sonde trascinabili (solo in Schema 2D)
  if (!p.show3d && p.showProbes && st.probes) {
    for (const key of ['vPos', 'vNeg', 'amp']) {
      const pr = st.probes[key];
      const [px, py] = cam.toScreen(pr.x, pr.y);
      if (Math.hypot(sx - px, sy - py) <= 26) return { kind: 'probe', key };
    }
  }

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

function toggleRCMode(st, p, next = null) {
  const mode = next ?? (st.rcMode === 'charge' ? 'discharge' : st.rcMode === 'discharge' ? 'open' : 'charge');
  if (mode !== st.rcMode) st.tMode = st.t;
  st.rcMode = mode;
  p.rcMode = mode;
}

/* ================= Esperimento esportato ================= */

const CIRCUITS = {
  id: 'circuits',
  title: 'Circuiti e condensatore',
  subtitle: 'Schema 2D → Circuito fisico 3D Manim · Ohm, Kirchhoff, RC e alternata AC',

  params: [
    { key: 'scene', type: 'select', label: 'Circuito', value: 'rc', refit: true, options: [
      { value: 'series', label: 'Resistenze in serie' },
      { value: 'parallel', label: 'Resistenze in parallelo' },
      { value: 'mixed', label: 'Circuito misto (R₁ + R₂ ∥ R₃)' },
      { value: 'rc', label: 'Circuito RC (carica / scarica)' },
      { value: 'rc_ac', label: 'Circuito RC in alternata (AC)' },
    ] },
    { key: 'rcMode', showIf: isRC, type: 'select', label: 'Deviatore RC', value: 'charge', tune: true, options: [
      { value: 'charge', label: 'Carica (collegato a E)' },
      { value: 'discharge', label: 'Scarica (a massa)' },
      { value: 'open', label: 'Aperto (carica ferma)' },
    ] },
    { key: 'freq', showIf: isAC, label: 'Frequenza f', short: 'f', unit: 'Hz', min: 0.05, max: 5, step: 0.05, value: 0.5, quick: true, tune: true },
    { key: 'emf', label: 'F.e.m. del generatore E', unit: 'V', min: 1, max: 24, step: 0.5, value: 12, quick: true, tune: true },
    { key: 'ri', label: 'Resistenza interna rᵢ', unit: 'Ω', min: 0, max: 50, step: 0.5, value: 0, tune: true },
    { key: 'R1', label: 'Resistenza R₁', unit: 'Ω', min: 10, max: 1000, step: 10, value: 200, quick: true, tune: true },
    { key: 'R2', showIf: hasR2, label: 'Resistenza R₂', unit: 'Ω', min: 10, max: 1000, step: 10, value: 300, quick: true, tune: true },
    { key: 'R3', showIf: hasR3, label: 'Resistenza R₃', unit: 'Ω', min: 10, max: 1000, step: 10, value: 600, tune: true },
    { key: 'C', showIf: hasCap, label: 'Capacità C', unit: 'µF', min: 100, max: 20000, step: 100, value: 5000, quick: true, tune: true },
    { key: 'q0Frac', showIf: isRC, label: 'Carica iniziale q₀ / Q∞', unit: '%', min: 0, max: 100, step: 5, value: 0 },
    { key: 'show3d', type: 'toggle', label: 'Circuito fisico 3D (Genera)', value: false, live: true, refit: true },
    { key: 'showProbes', type: 'toggle', label: 'Voltmetro e amperometro', value: true, live: true },
    { key: 'showKirchhoff', type: 'toggle', label: 'Leggi di Kirchhoff', value: false, live: true },
    { key: 'showEnergy', type: 'toggle', label: 'Bilancio / Fasori', value: true, live: true, refit: true },
    { key: 'showPot', type: 'toggle', label: 'Colore del potenziale', value: true, live: true },
    { key: 'showTrace', showIf: hasCap, type: 'toggle', label: 'Oscilloscopio V_in / V_out e I', value: true, live: true, refit: true },
  ],

  presets: [
    { label: 'RC: carica da zero (τ = 1 s)', values: { scene: 'rc', rcMode: 'charge', emf: 12, ri: 0, R1: 200, C: 5000, q0Frac: 0, showTrace: true, showEnergy: true } },
    { label: 'RC: scarica da 12 V (τ = 1 s)', values: { scene: 'rc', rcMode: 'discharge', emf: 12, ri: 0, R1: 200, C: 5000, q0Frac: 100, showTrace: true, showEnergy: true } },
    { label: 'RC: vista fisica 3D (carica)', values: { scene: 'rc', rcMode: 'charge', emf: 12, ri: 0, R1: 200, C: 5000, q0Frac: 0, show3d: true, showTrace: true } },
    { label: 'AC: taglio f = f_c (φ = −45°)', values: { scene: 'rc_ac', emf: 12, ri: 0, R1: 200, C: 1600, freq: 0.5, showTrace: true, showEnergy: true } },
    { label: 'AC: bassa frequenza (V_out ≈ V_in)', values: { scene: 'rc_ac', emf: 12, ri: 0, R1: 200, C: 1600, freq: 0.1, showTrace: true, showEnergy: true } },
    { label: 'AC: alta frequenza (filtro passa-basso)', values: { scene: 'rc_ac', emf: 12, ri: 0, R1: 200, C: 1600, freq: 2.5, showTrace: true, showEnergy: true } },
    { label: 'Serie: partitore 1 : 2', values: { scene: 'series', emf: 12, ri: 0, R1: 100, R2: 200, showKirchhoff: true, showEnergy: true } },
    { label: 'Generatore reale (f.e.m. + rᵢ)', values: { scene: 'series', emf: 12, ri: 20, R1: 40, R2: 60, showKirchhoff: true, showEnergy: true } },
    { label: 'Parallelo: nodi e partitore di I', values: { scene: 'parallel', emf: 12, ri: 0, R1: 100, R2: 300, showKirchhoff: true, showEnergy: true } },
    { label: 'Circuito misto (R₁ + R₂ ∥ R₃)', values: { scene: 'mixed', emf: 12, ri: 0, R1: 100, R2: 300, R3: 600, showKirchhoff: true, showEnergy: true } },
  ],

  view(p) {
    const deriving = typeof document !== 'undefined' && document.body.classList.contains('deriving');
    const mobile = typeof window !== 'undefined' && window.innerWidth <= 680;
    const sheetOpen = typeof document !== 'undefined' && document.body.classList.contains('insp-open');
    if (p.show3d) return { xmin: -3.05, xmax: 3.05, ymin: hasCap(p) && p.showTrace && !(mobile && sheetOpen) ? -3.15 : -2.15, ymax: 2.35 };
    if (deriving) return { xmin: -4.85, xmax: 5.75, ymin: (hasCap(p) && p.showTrace) ? -4.75 : -2.45, ymax: 3.15 };
    if (mobile) {
      return {
        xmin: -6.5,
        xmax: 6.3,
        ymin: sheetOpen ? -2.6 : ((hasCap(p) && p.showTrace) ? -6.2 : -2.6),
        ymax: 3.55,
      };
    }
    const xmax = p.showEnergy ? 8.05 : 5.05;
    const xmin = p.showPot ? -6.6 : -5.5;   // il ramo del generatore resta a destra dei cursori
    const ymin = (hasCap(p) && p.showTrace) ? -4.75 : -2.45;
    const ymax = 3.55;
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
      t: 0, flowPhase: 0,
      swMain: true, sw1: true, sw2: true, sw3: true,
      rcMode: p.rcMode ?? 'charge',
      q: q0, Wgen: 0, EJ: 0,
      U0: isRC(p) && !ac ? q0 * q0 / (2 * C_F) : 0, tMode: 0,   // energia di partenza del condensatore e istante dell'ultimo cambio
      trVin: [[0, ac ? 0 : (p.rcMode === 'discharge' ? 0 : p.rcMode === 'open' ? v0 : p.emf)]],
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
  },

  retune(st, p, old) {
    if (isRC(p)) {
      const mode = p.rcMode ?? st.rcMode;
      if (mode !== st.rcMode) st.tMode = st.t;
      st.rcMode = mode;
      // Cambiare C a carica fissa richiede lavoro dall'esterno: il bilancio riparte da qui.
      if (old && p.C !== old.C && !isAC(p)) { st.U0 = st.q * st.q / (2 * p.C * 1e-6); st.Wgen = 0; st.EJ = 0; st.tMode = st.t; }
    }
    const sol = solveCircuit(p, st);
    syncProbes(st, p, sol);
  },

  done: () => false,

  timeScale(st, p) {
    if (isAC(p)) return clamp(0.45 / Math.max(0.05, p.freq ?? 0.5), 0.14, 1.8);
    if (!isRC(p)) return 1;
    const tau = Math.max(0.05, (p.R1 + p.ri) * p.C * 1e-6);
    return clamp(tau / 1.1, 0.2, 2.5);
  },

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

    if (h.kind === 'genAction') {
      if (isRC(p)) toggleRCMode(st, p);
      else st.swMain = !st.swMain;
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

    const V = camera3d(S, 'circuits', !!p.show3d, -54 * deg, -24 * deg, { up: 'z' });
    const k3 = V.k ?? 0;
    lastV3 = k3 > 0.001 ? V : null;

    const still = S.still || reducedMotion();
    const compact = P.cam.w <= 680;
    const sheetOpen = typeof document !== 'undefined' && document.body.classList.contains('insp-open');
    const deriving = typeof document !== 'undefined' && document.body.classList.contains('deriving');

    if (k3 > 0.001) {
      drawPhysical3D(P, V, st, p, sol, M, S.snap);
      if (hasCap(p) && p.showTrace && !S.snap && !(compact && sheetOpen)) drawRCTraces(P, M, st, sol, true);
      if (!S.snap && !compact) drawHUD(P, M, st, p, sol);
      else uiHits.genAction = null;
      return;
    }

    const bipolar = !!sol.ac;
    const Iref = Math.max(0.005, sol.emf / Math.min(p.R1, hasR2(p) ? p.R2 : p.R1));

    for (const w of sol.wires) drawWire2D(P, M, w, sol.emf, p.showPot, 1, bipolar);
    for (const w of sol.wires) drawFlow2D(P, M, w, st.flowPhase, Iref, still, 1);
    for (const c of sol.components) {
      if (c.type === 'gen') drawGenerator2D(P, M, c, p.showPot);
      else if (c.type === 'resistor') drawResistor2D(P, M, c);
      else if (c.type === 'capacitor') drawCapacitor2D(P, M, c);
      else if (c.type === 'switch') drawSwitch2D(P, M, c);
      else if (c.type === 'deviator') drawDeviator2D(P, M, c);
    }

    if (p.showPot && !S.snap && !deriving && !compact) drawPotLegend(P, M, sol.emf, bipolar);
    if (p.showKirchhoff && !S.snap) drawKirchhoff(P, M, sol);
    if (p.showEnergy && !S.snap && !deriving && !compact) drawEnergyPanel(P, M, st, sol);
    if (hasCap(p) && p.showTrace && !S.snap && !(compact && sheetOpen)) drawRCTraces(P, M, st, sol, false);
    if (p.showProbes && !S.snap && !deriving) drawProbes(P, M, st, sol, p.showKirchhoff);
    if (!S.snap && !compact) drawHUD(P, M, st, p, sol);
    else uiHits.genAction = null;
  },

  formulas(st, p) {
    const sol = solveCircuit(p, st);
    const Ic = s => Ccol('acc', s);
    const Vc = s => Ccol('vel', s);
    const Pc = s => Ccol('weight', s);

    if (p.scene === 'rc_ac') {
      const phiIDeg = (sol.phiI * 180) / Math.PI;
      const phiCDeg = (sol.phiC * 180) / Math.PI;
      return [
        { h: 'Circuito RC in alternata (AC)' },
        { key: true, tex: `f_c = \\frac{1}{2\\pi R_{\\text{tot}} C} = ${tn(sol.fc, 2)}\\ \\mathrm{Hz}` },
        { key: true, tex: `Z = \\sqrt{R_{\\text{tot}}^2 + X_C^2} = ${tn(sol.Z, 1)}\\ \\Omega` },
        { tex: `X_C = \\frac{1}{\\omega C} = ${tn(sol.XC, 1)}\\ \\Omega` },
        { tex: `\\varphi_C = -${tn(Math.abs(phiCDeg), 1)}^\\circ\\qquad \\varphi_I = +${tn(phiIDeg, 1)}^\\circ` },
        { tex: `${Ic('I_0')} = \\frac{\\varepsilon_0}{Z} = ${uElec(sol.I0, 'A', 2)}\\qquad ${Vc('V_{C,0}')} = ${tn(sol.VC0, 2)}\\ \\mathrm{V}` },
        { tex: `P_{\\text{med}} = \\tfrac{1}{2}\\varepsilon_0 I_0 \\cos\\varphi_I = ${uElec(sol.Pmed, 'W', 2)}` },
        { h: 'Valori istantanei' },
        { tex: `V_{\\text{in}}(t) = ${tn(sol.vin, 2)}\\ \\mathrm{V}\\qquad ${Vc('V_C(t)')} = ${tn(sol.VC, 2)}\\ \\mathrm{V}` },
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
        { key: true, tex: `${Ic('I')} = \\frac{\\varepsilon}{R_{\\text{eq}}${sol.ri > 1e-6 ? '+r_i' : ''}} = ${uElec(sol.I, 'A', 2)}` },
        { key: true, tex: `${Vc('V_1')} = ${tn(sol.V1, 2)}\\ \\mathrm{V}\\qquad ${Vc('V_2')} = ${tn(sol.V2, 2)}\\ \\mathrm{V}` },
        sol.ri > 1e-6 && { tex: `V_{\\text{mors}} = \\varepsilon - Ir_i = ${tn(sol.Vterm, 2)}\\ \\mathrm{V}` },
        { h: 'Potenza' },
        { tex: `P_{\\text{gen}} = \\varepsilon I = ${uElec(sol.Pgen, 'W', 2)}\\qquad P_{\\text{est}} = ${uElec(sol.Pext, 'W', 2)}` },
        sol.ri > 1e-6 && { tex: `\\eta = \\frac{P_{\\text{est}}}{P_{\\text{gen}}} = ${tn(sol.Pgen > 0 ? (sol.Pext / sol.Pgen) * 100 : 0, 1)}\\%` },
      ].filter(Boolean);
    }

    if (p.scene === 'parallel') {
      return [
        { h: 'Resistenze in parallelo' },
        { key: true, tex: `R_{\\text{eq}} = ${isFinite(sol.Req) ? `${tn(sol.Req, 1)}\\ \\Omega` : '\\infty'}` },
        { key: true, tex: `${Ic('I')} = ${Ic('I_1')} + ${Ic('I_2')} = ${uElec(sol.I1, 'A', 1)} + ${uElec(sol.I2, 'A', 1)} = ${uElec(sol.I, 'A', 1)}` },
        sol.swMain && sol.I1 > 0 && sol.I2 > 0
          ? { tex: `${Vc('V_{AB}')} = V_1 = V_2 = ${tn(sol.Vterm, 2)}\\ \\mathrm{V}` }
          : { tex: `${Vc('V_1')} = R_1I_1 = ${tn(sol.V1, 2)}\\ \\mathrm{V}\\qquad ${Vc('V_2')} = R_2I_2 = ${tn(sol.V2, 2)}\\ \\mathrm{V}` },
        { h: 'Potenza' },
        { tex: `P_{\\text{gen}} = ${uElec(sol.Pgen, 'W', 2)}\\qquad P_1 = ${uElec(sol.powers[0].P, 'W', 2)}\\quad P_2 = ${uElec(sol.powers[1].P, 'W', 2)}` },
      ];
    }

    return [
      { h: 'Circuito misto (R₁ in serie a R₂ ∥ R₃)' },
      { key: true, tex: `R_{\\parallel} = ${tn(sol.Rpar, 1)}\\ \\Omega\\qquad R_{\\text{eq}} = R_1 + R_{\\parallel} = ${tn(sol.Req, 1)}\\ \\Omega` },
      { key: true, tex: `${Ic('I')} = ${uElec(sol.I, 'A', 2)}\\qquad I_2 = ${uElec(sol.I2, 'A', 2)}\\quad I_3 = ${uElec(sol.I3, 'A', 2)}` },
      { tex: `${Vc('V_1')} = ${tn(sol.V1, 2)}\\ \\mathrm{V}\\qquad ${Vc('V_{AB}')} = ${tn(sol.V2, 2)}\\ \\mathrm{V}` },
      { h: 'Potenza' },
      { tex: `P_{\\text{gen}} = ${uElec(sol.Pgen, 'W', 2)}\\qquad P_{\\text{est}} = ${uElec(sol.Pext, 'W', 2)}` },
    ];
  },

  derivation(p, st) {
    if (p.scene === 'rc_ac') {
      return {
        title: 'Impedenza e sfasamento RC in AC',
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
          title: 'Scarica del condensatore RC',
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
        title: 'Carica del condensatore RC',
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
        title: 'Resistenza equivalente in parallelo',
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
        title: 'Resistenze in serie e partitore',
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
      title: 'Riduzione di un circuito misto',
      steps: [
        { tex: '\\frac{1}{R_{\\parallel}} = \\frac{1}{R_2} + \\frac{1}{R_3}', note: 'Prima si riduce il blocco in parallelo R₂ ∥ R₃' },
        { tex: 'R_{\\parallel} = \\frac{R_2 R_3}{R_2 + R_3}', note: 'Resistenza equivalente del parallelo' },
        { tex: 'R_{\\text{eq}} = R_1 + R_{\\parallel}', note: 'Il blocco R∥ è in serie con R₁' },
        { tex: CT('acc', 'I') + ' = \\frac{\\varepsilon}{R_1 + R_{\\parallel}}', note: 'Legge di Ohm sull\'intera maglia' },
        { box: CT('acc', 'I') + ' = \\frac{\\varepsilon}{R_1 + R_{\\parallel}}', note: 'Da I si ricavano V₁ = I R₁ e V_AB = I R∥' },
      ],
    };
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
<p>Il circuito si comporta da <b>filtro passa-basso</b>: sotto la frequenza di taglio $f_c = \\frac{1}{2\\pi R_{\\text{tot}} C}$ la tensione $V_C$ segue quasi fedelmente $V_{\\text{in}}$; sopra $f_c$ viene attenuata e ritarda fino a $90^\\circ$. A $f = f_c$ vale $X_C = R_{\\text{tot}}$, $V_{C,0} = \\varepsilon_0 / \\sqrt{2}$ e $\\varphi_C = -45^\\circ$.</p>

<h3>Prova con la simulazione</h3>
<ol>
  <li>Premi <b>3D</b> nella barra in alto (e ruota la scena trascinando lo sfondo) per vedere il campo elettrico 3D nascere tra le piastre del condensatore durante la carica.</li>
  <li>Tocca il <b>deviatore</b> (o il tasto sul pannello del generatore) per commutare da Carica a Scarica e osservare la risposta $V_{\\text{out}}(t)$ rispetto al gradino $V_{\\text{in}}(t)$.</li>
  <li>In Schema 2D trascina i puntali del voltmetro ($+$/$-$) e la pinza dell'amperometro sui vari nodi e rami.</li>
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
