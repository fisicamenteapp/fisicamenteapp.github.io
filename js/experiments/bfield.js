import { clamp, fmt, tn, deg, niceStep } from '../core/math.js';
import { store } from '../core/store.js';
import { el } from '../core/ui.js';
import { Painter, dragGuides, alignTo } from '../core/render.js';
import { conform, conformList, nextId } from '../core/link.js';
import { SceneHistory } from '../core/history.js';
import {
  MU0, MU0_2PI, RAMP_LO, RAMP_HI, rampT, wireRadius, newSpec, addWire,
  fieldWires2D, forcesOnWire, fieldLoop3D, fieldSolenoid3D, fieldAt2D, fieldAt3D,
  sourceBounds, computeLines2D, computeLines3D, WIRE_Z, wireSheet, fmtBTeX, fmtFLTeX, PRESETS, THEORY,
  rampScale, rampOf, newMagnet, magnetAxis, magnetCenterB, magnetAxisB, magnetMoment, magnetToWorld, magnetToLocal,
} from './bfield-phys.js';
import {
  palette, mixHex, flatFill, drawPlaneGrid, drawPlaneAxes, drawFieldLinesM,
  rampColor, arrowS, tex, texBox, texWidth, Regia, reducedMotion,
} from '../core/manim.js';
import { rate } from '../core/anim.js';
import { CT } from '../core/annot.js';
import { uq, ut, uf, utn } from '../core/units.js';
import { braceS, coulombNote } from '../core/annot-charges.js';
import { camera3d, orbit3d, axes3d } from '../core/view3d.js';
import { space3d } from '../core/space3d.js';
import * as m3 from '../core/manim3d.js';

// Magnetostatica: fili rettilinei (⊙ / ⊗), forza di Ampère, spira circolare e solenoide.
const PROBE_LEN = 0.11;

const TOOLS = [
  ['select', 'select', 'Seleziona'],
  ['out', 'wireOut', 'Filo ⊙ (+I)'],
  ['in', 'wireIn', 'Filo ⊗ (−I)'],
];

const MODE_LABELS = [
  ['wires', 'Fili liberi'],
  ['loop', 'Spira'],
  ['solenoid', 'Solenoide'],
  ['magnet', 'Magnete'],
];

const B = { spec: null, sel: null, tool: 'select', api: null, linesKey: null, linesBox: null, lines: [] };

const srcOf = id => B.spec?.wires.find(w => w.id === id) ?? null;
const save = () => { store.set('bfield.scene', B.spec); B.hist?.record(); };
const snap = v => +(Math.round(v * 200) / 200).toFixed(4);
const sub = n => String(n).split('').map(d => '₀₁₂₃₄₅₆₇₈₉'[+d]).join('');
const wireIdx = w => B.spec.wires.indexOf(w) + 1;
const wireName = w => 'I' + sub(wireIdx(w));

const PAL = () => A.M ?? palette({});
const ct = (hex, s) => `\\textcolor{${hex}}{${s}}`;
const hs = (hex, s) => `<span style="color:${hex}">${s}</span>`;
const wCol = w => (w.I >= 0 ? PAL().pos : PAL().neg);
const wT = w => ct(wCol(w), `I_{${wireIdx(w)}}`);

/* ---------------- Transizioni e regia ---------------- */

const A = { M: null, now: 0, dt: 0, last: 0, frame: 0, still: false, rm: false, vals: new Map(), born: new Map(), on: {} };
const TAU = 0.09;
const RL = new Regia();

// Flusso lungo le linee (impulsi a cometa nel verso di B): si spegne con dolcezza mentre si trascina, e del tutto
// nelle istantanee e con «riduci movimento».
function flowArg() {
  const tgt = B.spec.show.flow !== false && !B.drag ? 1 : 0;
  A.flowK = A.still || A.rm ? tgt : (A.flowK ?? tgt) + (tgt - (A.flowK ?? tgt)) * (1 - Math.exp(-A.dt / (tgt ? 0.35 : 0.12)));
  return A.still || A.rm || A.flowK < 0.004 ? null : { t: A.now, k: A.flowK };
}

function smooth(key, target, tau = TAU) {
  const v = A.vals.get(key);
  if (!v || A.still || A.rm || v.length !== target.length) { A.vals.set(key, target.slice()); return target; }
  const effTau = B.drag ? Math.min(tau, 0.045) : tau;
  const k = 1 - Math.exp(-A.dt / effTau);
  for (let i = 0; i < v.length; i++) v[i] += (target[i] - v[i]) * k;
  return v;
}

function born(id) {
  if (A.still || A.rm) return 1;
  if (!A.born.has(id)) A.born.set(id, A.now);
  return rate.backOut(Math.min(1, (A.now - A.born.get(id)) / 0.45));
}

A.p = key => (A.still || A.rm ? 1 : A.on[key] == null ? 0 : Math.min(1, (A.now - A.on[key]) / 0.6));

function changed() { save(); B.api.refresh(); }
function select(id) { B.sel = id; B.api.rebuildPanel(); B.api.refresh(); }

/* ---------------- Cache linee di campo 2D e 3D ---------------- */

function viewBox() {
  const b = B.api?.cam?.bounds?.();
  return b ? [b.x0, b.y0, b.x1, b.y1] : sourceBounds(B.spec, 0.8);
}

function sigOf(spec) {
  if (spec.mode === 'wires') return 'w:' + spec.wires.map(w => w.id + (w.I >= 0 ? '+' : '-')).join(',');
  if (spec.mode === 'loop') return 'l:' + (spec.loop.I >= 0 ? '+' : '-');
  if (spec.mode === 'magnet') return 'm:' + (spec.magnet.Br >= 0 ? '+' : '-');
  return 's:' + (spec.solenoid.I >= 0 ? '+' : '-') + spec.solenoid.N;
}

function stateKey(spec) {
  const core = spec.mode === 'wires' ? spec.wires : spec.mode === 'loop' ? spec.loop : spec.mode === 'magnet' ? spec.magnet : spec.solenoid;
  return spec.mode + '|' + JSON.stringify(core) + (B.drag ? '|d' : '');
}

function fieldLines() {
  const view = viewBox(), cur = B.linesBox;
  const fits = cur && view[0] >= cur[0] && view[1] >= cur[1] && view[2] <= cur[2] && view[3] <= cur[3];
  const key = stateKey(B.spec);
  if (key === B.linesKey && fits) return B.lines;
  B.linesKey = key;
  const sb = sourceBounds(B.spec, 0.9);
  const cx = (view[0] + view[2]) / 2, cy = (view[1] + view[3]) / 2;
  const hw = (view[2] - view[0]) * 0.72, hh = (view[3] - view[1]) * 0.72;
  B.linesBox = [Math.min(sb[0], cx - hw), Math.min(sb[1], cy - hh), Math.max(sb[2], cx + hw), Math.max(sb[3], cy + hh)];
  return (B.lines = computeLines2D(B.spec, B.linesBox, !!B.drag));
}

// Fili in 3D. Allontanandosi il campo continua e i fili si allungano con lo schermo: mezza altezza dei fili, quota degli
// strati e raggio visibile seguono lo zoom, le linee si ricalcolano solo a gradini (una scala ogni 1,5) e si scambiano in dissolvenza.
function wireView() {
  const cam = B.api.cam, half = Math.min(cam.w, cam.h * 1.3) / 2 / cam.scale, ws = B.spec.wires, n = Math.max(1, ws.length);
  const x = ws.reduce((a, w) => a + w.x, 0) / n, y = ws.reduce((a, w) => a + w.y, 0) / n;
  const [px, py] = B.V ? B.V.focusPt() : [cam.cx, cam.cy];
  const r = half * 0.98 + Math.hypot(px - x, py - y);
  return { x, y, r, Z: Math.max(WIRE_Z, half * 0.42), lev: Math.ceil(Math.log(Math.max(r, 0.05)) / Math.log(1.5) - 1e-6) };
}
const wireZ = () => wireView().Z;
function wireLines3(v) {
  const key = stateKey(B.spec) + '|' + v.lev, c = B.w3 ??= {};
  if (key !== c.key) {
    const S = 1.5 ** v.lev, zoomed = c.lev !== undefined && c.lev !== v.lev && c.core === stateKey(B.spec);
    c.old = zoomed && !A.still && !A.rm ? c.cur : null; c.t0 = A.now;
    c.key = key; c.lev = v.lev; c.core = stateKey(B.spec);
    c.cur = computeLines3D(B.spec, [v.x - S, v.y - S, v.x + S, v.y + S], !!B.drag);
  }
  const u = c.old ? rate.smooth(clamp((A.now - c.t0) / 0.4, 0, 1)) : 1;
  if (u >= 1) c.old = null;
  return { cur: c.cur, old: c.old, u };
}

function fieldLines3() {
  const view = viewBox(), cur = B.l3Box;
  const fits = cur && view[0] >= cur[0] && view[1] >= cur[1] && view[2] <= cur[2] && view[3] <= cur[3];
  const key = stateKey(B.spec);
  if (key === B.l3Key && fits) return B.l3;
  B.l3Key = key;
  const sb = sourceBounds(B.spec, 0.85);
  const cx = (view[0] + view[2]) / 2, cy = (view[1] + view[3]) / 2;
  const hw = (view[2] - view[0]) * 0.72, hh = (view[3] - view[1]) * 0.72;
  B.l3Box = [Math.min(sb[0], cx - hw), Math.min(sb[1], cy - hh), Math.max(sb[2], cx + hw), Math.max(sb[3], cy + hh)];
  return (B.l3 = computeLines3D(B.spec, B.l3Box, !!B.drag));
}

function planarAs3(lines) {
  if (B.pl3?.src === lines) return B.pl3.out;
  const out = lines.map(L => {
    const n = L.pts.length, P = new Float32Array(3 * n), R = new Float32Array(n);
    L.pts.forEach(([x, y], i) => { P[3 * i] = x; P[3 * i + 1] = y; R[i] = rampOf(B.spec, Math.hypot(...fieldAt2D(B.spec, x, y))); });
    return { pts: P, ramp: R, dir: L.dir };
  });
  B.pl3 = { src: lines, out };
  return out;
}

function create3(sig, lines) {
  const c = B.c3 ??= { sig: undefined, t0: -1e9, frame: -9, cur: null, old: null, fast: false };
  const gone = A.frame - c.frame > 1;
  if (sig !== c.sig || gone) {
    const morph = !gone && !A.still && !A.rm && c.cur?.length && c.sig !== undefined;
    c.old = morph ? c.cur : null; c.fast = !!morph; c.sig = sig; c.t0 = A.now;
  }
  c.cur = lines; c.frame = A.frame;
  if (A.still || A.rm) return { create: null, old: null, oldAlpha: 0 };
  const n = Math.max(1, lines.length), t = A.now - c.t0;
  const create = { t, run: c.fast ? 0.55 : 0.95, lag: c.fast ? Math.min(0.012, 0.3 / n) : Math.min(0.045, 0.75 / n) };
  if (t > create.run + n * create.lag + 0.1) create.run = 0;
  const oldAlpha = c.old ? 1 - rate.smooth(Math.min(1, t / 0.45)) : 0;
  if (oldAlpha <= 0) c.old = null;
  return { create, old: c.old, oldAlpha };
}

/* ---------------- Disegno sorgenti, vettori, bussola e sonda ---------------- */

function drawWireCrossSection(ctx, M, x, y, r, I, selected, { alpha = 1, lifted = false } = {}) {
  if (lifted) r *= 1.09;
  if (r <= 0.5 || alpha <= 0.01) return;
  const pos = I >= 0;
  const col = Math.abs(I) < 1e-6 ? M.muted : (pos ? M.pos : M.neg);
  ctx.save();
  ctx.globalAlpha = alpha;
  if (lifted) {
    ctx.save();
    ctx.globalAlpha = alpha * (M.dark ? 0.28 : 0.18);
    ctx.fillStyle = col;
    ctx.beginPath(); ctx.arc(x, y, r + 9, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  if (selected) {
    ctx.strokeStyle = M.sel;
    ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.arc(x, y, r + 5, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.fillStyle = flatFill(col, M.dark);
  ctx.strokeStyle = col;
  ctx.lineWidth = 2.2;
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

  if (Math.abs(I) >= 1e-6) {
    ctx.strokeStyle = M.text;
    ctx.fillStyle = M.text;
    ctx.lineCap = 'round';
    if (pos) {
      // ⊙ corrente uscente verso lo spettatore
      ctx.beginPath(); ctx.arc(x, y, Math.max(2.2, r * 0.28), 0, Math.PI * 2); ctx.fill();
    } else {
      // ⊗ corrente entrante nello schermo
      const q = r * 0.46;
      ctx.lineWidth = Math.max(1.8, r * 0.18);
      ctx.beginPath();
      ctx.moveTo(x - q, y - q); ctx.lineTo(x + q, y + q);
      ctx.moveTo(x - q, y + q); ctx.lineTo(x + q, y - q);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawWires2D(P) {
  const M = A.M, showLbl = !A.still;
  for (const w of B.spec.wires) {
    const [a, b] = P.S(w.x, w.y);
    const r = Math.max(10, wireRadius(w.I) * P.cam.scale) * born(w.id);
    drawWireCrossSection(P.ctx, M, a, b, r, w.I, w.id === B.sel, { lifted: B.drag?.o === w });
    if (showLbl) {
      const sym = w.I > 0 ? '\\odot' : w.I < 0 ? '\\otimes' : '';
      const txt = `${wireName(w)} = ${tn(Math.abs(w.I), 1)}\\ \\mathrm{A}\\ ${sym}`;
      tex(P, a, b + r + 15, txt, { size: 15, color: M.text, halo: M.bg });
    }
  }
}

function drawCoil2D(P) {
  const M = A.M, spec = B.spec;
  if (spec.mode === 'loop') {
    const { I, R } = spec.loop;
    const [x0, yTop] = P.S(0, R), [, yBot] = P.S(0, -R);
    // Diametro tratteggiato che rappresenta il piano della spira vista di taglio.
    P.line([[0, -R], [0, R]], { color: 'muted', width: 2, dash: [5, 5], alpha: 0.7 });
    const rPx = clamp(P.cam.scale * 0.016, 8, 13);
    drawWireCrossSection(P.ctx, M, x0, yTop, rPx, I, false);
    drawWireCrossSection(P.ctx, M, x0, yBot, rPx, -I, false);
    if (!A.still) {
      tex(P, x0 + rPx + 10, yTop, I >= 0 ? '\\odot\\ I' : '\\otimes\\ I', { size: 14, color: M.text, halo: M.bg, align: 'left' });
      tex(P, x0 + rPx + 10, yBot, I >= 0 ? '\\otimes' : '\\odot', { size: 14, color: M.text, halo: M.bg, align: 'left' });
      const [, yMid] = P.S(0, R * 0.5);
      tex(P, x0 - 12, yMid, `R = ${uq('cm', R * 100, 1)}`, { size: 14, color: M.muted, halo: M.bg, align: 'right' });
    }
    return;
  }

  // Solenoide: sezione longitudinale con N spire in alto e in basso.
  const { I, N, L, R } = spec.solenoid;
  const hL = L / 2;
  const [sx0, syTop] = P.S(-hL, R), [sx1, syBot] = P.S(hL, -R);
  const ctx = P.ctx;
  ctx.save();
  ctx.fillStyle = M.solid;
  ctx.globalAlpha = M.dark ? 0.24 : 0.28;
  ctx.fillRect(sx0, syTop, sx1 - sx0, syBot - syTop);
  ctx.globalAlpha = 0.6;
  ctx.strokeStyle = M.solidEdge;
  ctx.lineWidth = 1.4;
  ctx.strokeRect(sx0, syTop, sx1 - sx0, syBot - syTop);
  ctx.restore();

  const pitchPx = (sx1 - sx0) / Math.max(N, 1);
  const rPx = clamp(pitchPx * 0.34, 4.5, 10);
  for (let k = 0; k < N; k++) {
    const xk = -hL + (k + 0.5) / N * L;
    const [ax, ayT] = P.S(xk, R), [, ayB] = P.S(xk, -R);
    drawWireCrossSection(ctx, M, ax, ayT, rPx, I, false);
    drawWireCrossSection(ctx, M, ax, ayB, rPx, -I, false);
  }
  if (!A.still) {
    tex(P, (sx0 + sx1) / 2, syTop - 18, `${N}\\ \\text{spire},\\ L = ${uq('cm', L * 100, 1)}`, { size: 14, color: M.muted, halo: M.bg });
  }
}

// Magnete a barra in pianta: corpo a due colori (N rosso, S blu, come le cariche) sotto le linee, perché si veda
// che le linee lo attraversano e si richiudono dentro; contorno, lettere dei poli e maniglia sopra le linee.
function magnetFrame(P) {
  const mg = B.spec.magnet, sc = P.cam.scale, [a, b] = P.S(mg.x, mg.y), [ux, uy] = magnetAxis(mg);
  const [ex, ey] = P.S(mg.x + ux, mg.y + uy);
  return { mg, a, b, rot: Math.atan2(ey - b, ex - a), hl: mg.L / 2 * sc, r: mg.R * sc };
}
function drawMagnetBody(P, { alpha = 1 } = {}) {
  const M = A.M, ctx = P.ctx, { mg, a, b, rot, hl, r } = magnetFrame(P), lifted = B.drag?.o === mg;
  const north = mg.Br >= 0 ? 1 : -1;
  ctx.save();
  ctx.translate(a, b); ctx.rotate(rot);
  if (lifted) {
    ctx.globalAlpha = alpha * (M.dark ? 0.22 : 0.14);
    ctx.fillStyle = M.text;
    ctx.beginPath(); ctx.roundRect(-hl - 8, -r - 8, 2 * hl + 16, 2 * r + 16, 10); ctx.fill();
  }
  const half = (x0, x1, col) => {
    ctx.fillStyle = col;
    ctx.fillRect(Math.min(x0, x1), -r, Math.abs(x1 - x0), 2 * r);
  };
  ctx.globalAlpha = alpha * (M.dark ? 0.6 : 0.66);
  ctx.beginPath(); ctx.roundRect(-hl, -r, 2 * hl, 2 * r, Math.min(4, r * 0.3)); ctx.clip();
  half(0, north * hl, M.pos);
  half(0, -north * hl, M.neg);
  ctx.restore();
}
function drawMagnetTop(P, { alpha = 1, labels = true } = {}) {
  const M = A.M, ctx = P.ctx, { mg, a, b, rot, hl, r } = magnetFrame(P);
  ctx.save();
  ctx.translate(a, b); ctx.rotate(rot);
  ctx.globalAlpha = alpha * 0.9;
  ctx.strokeStyle = M.dark ? '#e8ecf2' : '#2a261e';
  ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.roundRect(-hl, -r, 2 * hl, 2 * r, Math.min(4, r * 0.3)); ctx.stroke();
  ctx.globalAlpha = alpha * 0.55; ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.moveTo(0, -r); ctx.lineTo(0, r); ctx.stroke();
  ctx.restore();
  if (!labels) return;
  const north = mg.Br >= 0 ? 1 : -1, size = clamp(r * 1.05, 13, 24);
  for (const [lbl, s] of [['N', north], ['S', -north]]) {
    const [x, y] = P.S(...magnetToWorld(mg, s * mg.L / 4, 0));
    tex(P, x, y, `\\mathrm{${lbl}}`, { size, color: '#ffffff', alpha });
  }
}
function drawWireForces(P) {
  if (B.spec.mode !== 'wires') return;
  const sel = srcOf(B.sel), M = A.M, g = rate.smooth(A.p('F'));
  if (!sel || g <= 0 || B.spec.wires.length < 2) return;
  const { list, R } = forcesOnWire(B.spec.wires, sel);
  const fMax = Math.max(Math.hypot(...R), ...list.map(f => Math.hypot(...f.F)), 1e-12);
  const maxPx = clamp(0.11 * P.cam.scale, 56, 110);
  const [a, b] = P.S(sel.x, sel.y), rPx = Math.max(10, wireRadius(sel.I) * P.cam.scale) + 5;
  const arrow = (F, col, width, dash, key, lbl) => {
    const f = smooth(key, F), m = Math.hypot(...f);
    if (m < 1e-12) return;
    const [ux, uy] = [f[0] / m, f[1] / m];
    const worldLen = clamp(maxPx * (m / fMax), 38, maxPx) / P.cam.scale;
    const [px, py] = P.S(sel.x + ux * worldLen, sel.y + uy * worldLen);
    const sx = px - a, sy = py - b, sl = Math.hypot(sx, sy);
    if (sl < 1e-3) return;
    const ex = sx / sl, ey = sy / sl;
    const x0 = a + ex * rPx, y0 = b + ey * rPx;
    const tx = x0 + sx, ty = y0 + sy;
    const tip = arrowS(P.ctx, x0, y0, tx, ty, col, { width, dash, grow: g, halo: M.bg });
    if (lbl && tip && tip.len > 14) tex(P, tip.x + tip.ux * 18, tip.y + tip.uy * 18, lbl, { size: 15, color: col, halo: M.bg, alpha: g });
  };
  if (list.length > 1) list.forEach(f => arrow(f.F, M.force, 1.8, [4, 4], `F:${sel.id}:${f.s.id}`, null));
  arrow(R, M.force, 3.0, null, 'FR:' + sel.id, '\\vec F / L');
}

function drawPairNote(P) {
  if (B.spec.mode !== 'wires') return;
  const s = srcOf(B.sel);
  if (!s) return;
  let t = null, best = Infinity;
  for (const o of B.spec.wires) if (o !== s) { const d = Math.hypot(o.x - s.x, o.y - s.y); if (d < best) { best = d; t = o; } }
  const g = RL.on('note', t ? s.id + '-' + t.id : null, 0.55);
  if (!t) return;
  const M = A.M, C = PAL();
  const fL = MU0_2PI * Math.abs(s.I * t.I) / Math.max(best, 1e-4);
  const others = B.spec.wires.filter(o => o !== s && o !== t);
  const avoid = others.length ? P.S(others.reduce((a, o) => a + o.x, 0) / others.length, others.reduce((a, o) => a + o.y, 0) / others.length) : null;
  const rpx = o => Math.max(10, wireRadius(o.I) * P.cam.scale);
  const keepOut = B.spec.wires.map(o => { const [a, b] = P.S(o.x, o.y), y = b + rpx(o) + 15, w = 96; return [a - w / 2, y - 11, a + w / 2, y + 11]; });
  coulombNote(P, M, {
    p1: P.S(s.x, s.y), p2: P.S(t.x, t.y), r1: rpx(s), r2: rpx(t), avoid, g, keepOut,
    rTeX: `d = ${uq('cm', best * 100, 1)}`,
    lawTeX: B.is3 ? null : `${ct(C.force, 'F/L')} = \\frac{\\mu_0 |${wT(s)}\\,${wT(t)}|}{2\\pi d} = ${ct(C.force, fmtFLTeX(fL))}`,
  });
}

function drawBGrid2D(P) {
  const { w, h } = P.cam, sp = 56, pts = [];
  const M = A.M;
  for (let sy = sp / 2; sy < h; sy += sp) for (let sx = sp / 2; sx < w; sx += sp) {
    const [x, y] = P.cam.toWorld(sx, sy);
    if (B.spec.mode === 'wires' && B.spec.wires.some(o => Math.hypot(x - o.x, y - o.y) < wireRadius(o.I) * 1.7)) continue;
    const [bx, by] = fieldAt2D(B.spec, x, y), m = Math.hypot(bx, by);
    if (m > 1e-11) pts.push([x, y, bx / m, by / m, m]);
  }
  if (!pts.length) return;
  const mags = pts.map(p => p[4]).sort((a, b) => a - b);
  const ref = mags[Math.floor(mags.length * 0.8)] || 1;
  for (const [x, y, ux, uy, m] of pts) {
    const k = Math.min(1, (m / ref) ** 0.5), len = sp * 0.68 * Math.max(0.28, k) / P.cam.scale;
    const [a, b] = P.S(x - ux * len / 2, y - uy * len / 2), [c, d] = P.S(x + ux * len / 2, y + uy * len / 2);
    arrowS(P.ctx, a, b, c, d, M.vec.B, { width: 1.8, tip: 7.5, alpha: 0.28 + 0.65 * k });
  }
}

function drawCompass(P) {
  const { x, y } = B.spec.compass, [bx, by] = fieldAt2D(B.spec, x, y), m = Math.hypot(bx, by);
  const M = A.M, g = rate.smooth(A.p('showCompass')), [a, b] = P.S(x, y), ctx = P.ctx;
  if (g <= 0.01) return;
  const ux0 = m > 1e-12 ? bx / m : 1, uy0 = m > 1e-12 ? by / m : 0;
  const [sx, sy] = smooth('compass', [ux0, uy0]);
  const sl = Math.hypot(sx, sy) || 1;
  const [px, py] = P.S(x + (sx / sl) * 0.04, y + (sy / sl) * 0.04);
  const pdx = px - a, pdy = py - b, pl = Math.hypot(pdx, pdy) || 1;
  const dx = pdx / pl, dy = pdy / pl;
  const nx = -dy, ny = dx;
  const R = 18 * g, tip = 13.5 * g, wid = 4.2 * g;

  ctx.save();
  ctx.globalAlpha = g;
  ctx.fillStyle = M.dark ? 'rgba(18, 20, 28, 0.82)' : 'rgba(255, 252, 245, 0.88)';
  ctx.strokeStyle = M.vec.B;
  ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.arc(a, b, R, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

  // Metà Nord (rossa, punta nel verso di B)
  ctx.fillStyle = M.pos;
  ctx.beginPath();
  ctx.moveTo(a + dx * tip, b + dy * tip);
  ctx.lineTo(a + nx * wid, b + ny * wid);
  ctx.lineTo(a - nx * wid, b - ny * wid);
  ctx.closePath(); ctx.fill();

  // Metà Sud (neutra / blu tenue)
  ctx.fillStyle = M.dark ? '#6b758a' : '#96a0b3';
  ctx.beginPath();
  ctx.moveTo(a - dx * tip, b - dy * tip);
  ctx.lineTo(a + nx * wid, b + ny * wid);
  ctx.lineTo(a - nx * wid, b - ny * wid);
  ctx.closePath(); ctx.fill();

  ctx.fillStyle = M.text;
  ctx.beginPath(); ctx.arc(a, b, 2.2, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

// Un filo solo: la distanza r fra filo e sonda, quella della legge B = μ₀|I|/2πr. La graffa sta dal lato opposto alla bussola.
const probeR = spec => (spec.mode === 'wires' && spec.wires.length === 1 ? Math.hypot(spec.probe.x - spec.wires[0].x, spec.probe.y - spec.wires[0].y) : null);
function drawProbeR(P) {
  const r = probeR(B.spec), k = rate.smooth(A.p('probe'));
  if (r == null || r < 0.012 || k <= 0.01) return;
  const w = B.spec.wires[0], q = B.spec.probe, c = B.spec.compass, M = A.M, [a, b] = P.S(w.x, w.y), [x, y] = P.S(q.x, q.y), L = Math.hypot(x - a, y - b);
  if (L < 46) return;
  const ux = (x - a) / L, uy = (y - b) / L, [cx, cy] = P.S(c.x, c.y);
  let nx = -uy, ny = ux;
  if ((cx - a) * nx + (cy - b) * ny > 0) { nx = -nx; ny = -ny; }
  P.ctx.save(); P.ctx.globalAlpha = 0.55 * k; P.ctx.strokeStyle = M.text; P.ctx.lineWidth = 1.4; P.ctx.setLineDash([4, 5]);
  P.ctx.beginPath(); P.ctx.moveTo(a, b); P.ctx.lineTo(x - ux * 14, y - uy * 14); P.ctx.stroke(); P.ctx.restore();
  const e = 12, tip = braceS(P.ctx, a + ux * e, b + uy * e, x - ux * e, y - uy * e, nx, ny, { off: 10, color: M.text, width: 1.8, grow: k, alpha: 0.9, halo: M.bg });
  const src = `r = ${uq('cm', r * 100, 1)}`, bx = texBox(P, src, 16), side = Math.abs(nx) > 0.5;
  tex(P, tip.x + nx * 10, tip.y + (side ? 5 : ny > 0 ? 6 - bx.top : -6 - bx.bot), src, { size: 16, color: M.text, halo: M.bg, alpha: k, align: side ? (nx > 0 ? 'left' : 'right') : 'center' });
}

function drawProbe(P) {
  drawProbeR(P);
  const { x, y } = B.spec.probe, [bx, by] = fieldAt2D(B.spec, x, y), m = Math.hypot(bx, by);
  const M = A.M, g = rate.smooth(A.p('probe')), [a, b] = P.S(x, y), ctx = P.ctx;
  if (g <= 0.01) return;
  const col = M.vec.B;
  if (m > 1e-12) {
    const [ux, uy] = smooth('Bdir', [bx / m, by / m]);
    const [tx, ty] = P.S(x + ux * PROBE_LEN, y + uy * PROBE_LEN);
    arrowS(ctx, a, b, tx, ty, col, { width: 3, grow: g, halo: M.bg });
  }
  ctx.save();
  ctx.globalAlpha = Math.min(1, g * 2); ctx.strokeStyle = col; ctx.lineWidth = 1.8;
  ctx.beginPath(); ctx.arc(a, b, 8, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(a - 13, b); ctx.lineTo(a - 4, b); ctx.moveTo(a + 4, b); ctx.lineTo(a + 13, b);
  ctx.moveTo(a, b - 13); ctx.lineTo(a, b - 4); ctx.moveTo(a, b + 4); ctx.lineTo(a, b + 13); ctx.stroke();
  ctx.restore();

  const shown = smooth('Bmag', [m])[0], lx = m > 1e-12 ? -bx / m : 0, ly = m > 1e-12 ? by / m : 1;
  const label = `|\\vec B| = ${fmtBTeX(shown)}`, w = texWidth(P, label, 16);
  const align = lx > 0.3 ? 'left' : lx < -0.3 ? 'right' : 'center';
  const pad = P.cam.padFn?.() ?? { left: 10, right: 10 }, x0 = pad.left + 6, x1 = P.cam.w - pad.right - 6;
  let lxS = a + lx * 24, left = align === 'left' ? lxS : align === 'right' ? lxS - w : lxS - w / 2;
  left = Math.min(Math.max(left, x0), x1 - w);
  tex(P, left, b + ly * 24 + (Math.abs(ly) > 0.5 ? Math.sign(ly) * 6 : 0), label, { size: 16, color: col, halo: M.bg, align: 'left', alpha: g });
}

/* ---------------- Vista 3D ---------------- */

function planePainter(P, V) {
  const PP = Object.create(P);
  PP.S = (x, y) => P.cam.toScreen(...V.p(x, y, 0));
  return PP;
}

const fadeCv = [];
function faded(ctx, cam, a, draw, slot = 0) {
  const t = ctx.getTransform(), W = Math.max(1, Math.round(cam.w * t.a)), H = Math.max(1, Math.round(cam.h * t.d));
  const cv = fadeCv[slot] ??= document.createElement('canvas');
  if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
  const g = cv.getContext('2d');
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, H); g.setTransform(t.a, 0, 0, t.d, 0, 0);
  draw(g);
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = a; ctx.drawImage(cv, 0, 0); ctx.restore();
}

function paintBg(ctx, cam, k, solid = false) {
  const M = A.M;
  B.bgK = k;
  if (k > 0.001) {
    if (solid) { ctx.fillStyle = M.bg; ctx.fillRect(0, 0, cam.w, cam.h); } else ctx.clearRect(0, 0, cam.w, cam.h);
    const f = Math.min(1, k / 0.1);
    if (f < 1) faded(ctx, cam, 1 - f, g => drawPlaneGrid(g, cam, M));
    return;
  }
  ctx.fillStyle = M.bg;
  ctx.fillRect(0, 0, cam.w, cam.h);
  drawPlaneGrid(ctx, cam, M);
}

function drawLines3Canvas(P, V, lines, alpha, R) {
  const ctx = P.ctx, M = A.M, [fx, fy] = V.focusPt(), d0 = V.depth(fx, fy, 0);
  ctx.save();
  ctx.lineCap = 'butt'; ctx.lineJoin = 'round'; ctx.lineWidth = 1.8;
  for (const L of lines) {
    const n = L.pts.length / 3, S = i => P.S(...V.p(L.pts[3 * i], L.pts[3 * i + 1], L.pts[3 * i + 2]));
    for (let k = 0; k < n - 1; k += 3) {
      const d = V.depth(L.pts[3 * k], L.pts[3 * k + 1], L.pts[3 * k + 2]) - d0, f = clamp(0.5 - d / (2 * R), 0, 1);
      ctx.globalAlpha = alpha * M.lineA * (1 - 0.84 * f);
      ctx.strokeStyle = rampColor(M, RAMP_LO * (RAMP_HI / RAMP_LO) ** L.ramp[k], RAMP_LO, RAMP_HI, M.rampB);   // L.ramp è già in scala
      ctx.beginPath();
      for (let j = k; j <= Math.min(k + 3, n - 1); j++) { const [a, b] = S(j); j === k ? ctx.moveTo(a, b) : ctx.lineTo(a, b); }
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawSources3D(P, V, PP, k, gl, span) {
  const M = A.M, spec = B.spec;
  if (spec.mode === 'wires') {
    // Fili in verticale: un cilindro sottile, il verso della corrente con due frecce e il nome in cima.
    const Z = wireZ(), sc = P.cam.scale;
    for (const w of spec.wires) {
      const col = w.I >= 0 ? M.pos : M.neg, d = Math.sign(w.I), r = Math.max(2.3 / sc, wireRadius(w.I) * 0.32), a = k * (B.drag?.o === w ? 0.7 : 1);
      if (gl) {
        m3.rod([w.x, w.y, -Z], [w.x, w.y, Z], r, { color: col, alpha: 0.9 * a });
        if (d) for (const z of [-0.62 * Z, 0.5 * Z]) m3.arrow([w.x, w.y, z - d * Z * 0.125], [w.x, w.y, z + d * Z * 0.125], { color: col, widthPx: 3, tipPx: 15, alpha: a });
      } else V.line(P, [[w.x, w.y, -Z], [w.x, w.y, Z]], { color: col, width: 4, alpha: 0.9 * a });
      // Il punto in cui il filo buca il foglio; cerchiato se il filo è selezionato.
      if (w.id === B.sel) V.line(P, V.ring([w.x, w.y, 0], Math.max(0.03, r * 2.6), 'z', 40), { color: M.sel, width: 2.2, alpha: k });
      const [tx, ty] = P.S(...V.p(w.x, w.y, Z));
      tex(P, tx + 20, ty + 4, spec.wires.length > 1 ? wT(w) : ct(col, 'I'), { size: 18, color: col, halo: M.bg, alpha: k });
    }
    return;
  }

  if (spec.mode === 'loop') {
    const { I, R } = spec.loop, col = I >= 0 ? M.pos : M.neg;
    const pts = [];
    for (let i = 0; i <= 72; i++) {
      const phi = (i / 72) * 2 * Math.PI;
      pts.push([0, R * Math.cos(phi), R * Math.sin(phi)]);
    }
    if (gl) {
      m3.tube(pts, { color: col, widthPx: 3.6, alpha: 0.94 * k, fadeTail: false });
      const sg = Math.sign(I) || 1;
      const al = Math.min(0.11, R * 0.65);
      m3.arrow([0, 0, sg * R], [0, -sg * al, sg * R], { color: col, widthPx: 2.8, tipPx: 11, alpha: 0.95 * k });
      m3.arrow([0, 0, -sg * R], [0, sg * al, -sg * R], { color: col, widthPx: 2.8, tipPx: 11, alpha: 0.95 * k });
    } else {
      V.line(P, pts, { color: col, width: 3.0, alpha: 0.9 * k });
    }
    return;
  }

  if (spec.mode === 'magnet') {
    // Magnete: due semicilindri (N rosso, S blu) semitrasparenti, così si vedono le linee che lo attraversano.
    const mg = spec.magnet, north = mg.Br >= 0 ? 1 : -1;
    const pt = u => [...magnetToWorld(mg, u, 0), 0];
    if (gl) {
      m3.rod(pt(0), pt(north * mg.L / 2), mg.R, { color: M.pos, alpha: 0.46 * k });
      m3.rod(pt(0), pt(-north * mg.L / 2), mg.R, { color: M.neg, alpha: 0.46 * k });
    } else {
      drawMagnetBody(PP, { alpha: k });
      drawMagnetTop(PP, { alpha: k, labels: false });
    }
    const size = clamp(mg.R * P.cam.scale * 1.05, 13, 24);
    for (const [lbl, s] of [['N', north], ['S', -north]]) {
      const [x, y] = P.cam.toScreen(...V.p(...magnetToWorld(mg, s * mg.L / 4, 0), mg.R * 1.02));
      tex(P, x, y, `\\mathrm{${lbl}}`, { size, color: '#ffffff', alpha: k });
    }
    return;
  }

  // Solenoide: elica 3D lungo x ∈ [-L/2, +L/2].
  const { I, N, L, R } = spec.solenoid, col = I >= 0 ? M.pos : M.neg;
  const sg = Math.sign(I) || 1;
  const pts = [], segs = Math.min(420, N * 22);
  for (let i = 0; i <= segs; i++) {
    const f = i / segs, phi = sg * f * N * 2 * Math.PI;
    pts.push([-L / 2 + L * f, R * Math.cos(phi), R * Math.sin(phi)]);
  }
  if (gl) m3.tube(pts, { color: col, widthPx: 2.6, alpha: 0.92 * k, fadeTail: false });
  else V.line(P, pts, { color: col, width: 2.2, alpha: 0.85 * k });
}

function draw3D(P, V, ui) {
  const M = A.M, k = V.k ?? 1, still = A.still, gl = m3.is3dActive() && !ui?.snapshot, show = B.spec.show;
  const PP = planePainter(P, V), { x0, y0, x1, y1 } = P.cam.bounds(), span = Math.max(x1 - x0, y1 - y0);
  const wires = B.spec.mode === 'wires';
  if (!wires) space3d(P, V, { origin: [0, 0, 0], up: 'y', step: niceStep(span / 10) });
  const f2 = still ? 0 : clamp(1 - k / 0.12, 0, 1);
  if (f2 > 0) faded(P.ctx, P.cam, f2, g => {
    const Q = Object.create(P);
    Q.ctx = g;
    drawPlaneAxes(Q, M, { unit: 'cm', k: 100 });
    if (show.showB) drawBGrid2D(Q);
  }, 1);

  if (show.lines) {
    const sig = sigOf(B.spec);
    const wv = wires ? wireView() : null, w3 = wires ? wireLines3(wv) : null;
    const l3 = wires ? w3.cur : fieldLines3(), r = create3(sig, l3), fogR = Math.max(0.25, span * 0.58);
    const lines2 = k < 0.999 ? fieldLines() : B.lines;
    RL.fieldLines('lines', sig, lines2);
    if (gl) {
      const flow = flowArg();
      if (k < 0.999) m3.fieldLines(planarAs3(lines2), { alpha: 1 - k, fog: k, fogR, ramp: M.rampB, flow });
      if (wires) {
        // Strato centrale pieno, quelli sopra e sotto più tenui e raccolti; tutto sfuma verso il bordo dello schermo.
        const o = { fog: 0.55 * k, fogR: wv.r * 1.3, fogMin: 0.3, widthPx: 2.3, ramp: M.rampB, flow: flow && { ...flow, k: flow.k * 0.5 },
          fade: { x: wv.x, y: wv.y, r0: wv.r * 0.5, r1: wv.r }, layer: [0.5, 0.66], zScale: wv.Z * 0.72 };
        const old = r.old ?? w3.old, u = r.old ? 1 - r.oldAlpha : w3.u;
        if (old && u < 1) m3.fieldLines(old, { ...o, alpha: (1 - u) * k });
        m3.fieldLines(l3, { ...o, alpha: (r.old ? 1 : u) * k, create: r.create });
      } else {
        if (r.old) m3.fieldLines(r.old, { alpha: r.oldAlpha * k, fog: k, fogR, ramp: M.rampB, flow });
        m3.fieldLines(l3, { alpha: k, fog: k, fogR, create: r.create, ramp: M.rampB, flow });
      }
    } else if (wires) drawLines3Canvas(P, V, l3.filter((_, i) => i % 3 === 0), k, fogR);
    else drawLines3Canvas(P, V, l3, k, fogR);
  }

  drawSources3D(P, V, PP, k, gl, span);
  if (show.F && !still) drawWireForces(PP);
  if (!still) drawPairNote(PP);
  if (show.showCompass && !still) drawCompass(PP);
  if (show.probe && !still) drawProbe(PP);
  if (!wires) axes3d(P, V, { origin: [0, 0, 0], lx: span * 0.45, ly: span * 0.4, lz: span * 0.35, size: 16, snap: !!ui?.snapshot });
}

/* ---------------- Interazione ---------------- */

const onPlane = (wx, wy) => (B.is3 && B.V ? B.V.unproject(wx, wy, 0) : [wx, wy]);

function hit2D(wx, wy, tol) {
  const show = B.spec.show;
  if (show.probe && Math.hypot(wx - B.spec.probe.x, wy - B.spec.probe.y) < tol * 1.6) return { probe: true };
  if (show.showCompass && Math.hypot(wx - B.spec.compass.x, wy - B.spec.compass.y) < tol * 1.8) return { compass: true };
  if (B.spec.mode === 'wires') {
    for (const w of [...B.spec.wires].reverse()) {
      if (Math.hypot(wx - w.x, wy - w.y) < wireRadius(w.I) + tol) return { wire: w };
    }
  }
  if (B.spec.mode === 'magnet') {
    const mg = B.spec.magnet, [u, v] = magnetToLocal(mg, wx, wy);
    if (Math.abs(u) < mg.L / 2 + tol && Math.abs(v) < mg.R + tol) return { magnet: true };
  }
  return null;
}

function segDist2(px, py, [ax, ay], [bx, by]) {
  const dx = bx - ax, dy = by - ay, d2 = dx * dx + dy * dy;
  const t = d2 > 1e-9 ? clamp(((px - ax) * dx + (py - ay) * dy) / d2, 0, 1) : 0;
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}

function hit3D(sx, sy, cam) {
  const WZ = wireZ(), S = (x, y, z = 0) => cam.toScreen(...B.V.p(x, y, z)), tol = 16, show = B.spec.show;
  if (show.probe) { const [a, b] = S(B.spec.probe.x, B.spec.probe.y); if (Math.hypot(sx - a, sy - b) < tol * 2.0) return { probe: true }; }
  if (show.showCompass) { const [a, b] = S(B.spec.compass.x, B.spec.compass.y); if (Math.hypot(sx - a, sy - b) < tol * 2.0) return { compass: true }; }
  if (B.spec.mode === 'wires') {
    for (const w of [...B.spec.wires].reverse()) {
      const [a, b] = S(w.x, w.y);
      if (Math.hypot(sx - a, sy - b) < Math.max(12, wireRadius(w.I) * cam.scale) + tol) return { wire: w };
      if (segDist2(sx, sy, S(w.x, w.y, -WZ), S(w.x, w.y, WZ)) < 14) return { wire: w };
    }
  }
  if (B.spec.mode === 'magnet') {
    const mg = B.spec.magnet, e0 = S(...magnetToWorld(mg, -mg.L / 2, 0)), e1 = S(...magnetToWorld(mg, mg.L / 2, 0));
    if (segDist2(sx, sy, e0, e1) < Math.max(12, mg.R * cam.scale) + 6) return { magnet: true };
  }
  return null;
}

function moveGesture(o, wx0, wy0) {
  const ox = o.x, oy = o.y;
  const others = [
    [0, 0],
    ...B.spec.wires.filter(w => w !== o).map(w => [w.x, w.y]),
    ...(o === B.spec.probe ? [] : [[B.spec.probe.x, B.spec.probe.y]]),
    ...(o === B.spec.compass ? [] : [[B.spec.compass.x, B.spec.compass.y]]),
    ...(B.spec.mode === 'magnet' && o !== B.spec.magnet ? [[B.spec.magnet.x, B.spec.magnet.y]] : []),
  ];
  return {
    move: ({ wx, wy }) => {
      [wx, wy] = onPlane(wx, wy);
      const al = alignTo(ox + wx - wx0, oy + wy - wy0, others, 10 / B.api.cam.scale);
      o.x = al.vx ?? al.x;
      o.y = al.hy ?? al.y;
      B.drag = { o, vx: al.vx, hy: al.hy };
      B.api.refresh();
    },
    up: () => {
      if (o.I != null || o === B.spec.magnet) {
        if (B.drag?.vx == null) o.x = snap(o.x);
        if (B.drag?.hy == null) o.y = snap(o.y);
      }
      B.drag = null; changed();
    },
    cancel: () => { B.drag = null; },
  };
}

function switchMode(mode) {
  if (B.spec.mode === mode) return;
  B.spec.mode = mode;
  B.sel = mode === 'wires' ? (B.spec.wires[0]?.id ?? null) : null;
  B.tool = 'select';
  if (mode === 'wires' && !B.spec.wires.length) {
    addWire(B.spec, { x: -0.16, y: 0, I: 12 });
    addWire(B.spec, { x: 0.16, y: 0, I: 12 });
    B.sel = B.spec.wires[0].id;
  }
  if (mode === 'wires') B.spec.show.show3d = true;   // i fili si aprono subito in 3D, come la spira
  if (mode === 'loop') { B.spec.probe = { x: 0, y: 0 }; B.spec.compass = { x: 0.18, y: 0.08 }; B.spec.show.show3d = true; }
  if (mode === 'solenoid') { B.spec.probe = { x: 0, y: 0 }; B.spec.compass = { x: 0.34, y: 0.10 }; }
  if (mode === 'magnet') { B.spec.magnet ??= newMagnet(); B.spec.probe = { x: 0.24, y: -0.12 }; B.spec.compass = { x: 0.06, y: 0.15 }; }
  B.linesKey = null; B.l3Key = null;
  changed();
  B.api.fit();
  B.api.rebuildPanel();
}

/* ---------------- Esportazione esperimento ---------------- */

export default {
  id: 'bfield',
  title: 'Campi magnetici e correnti',
  subtitle: 'Fili, forza di Ampère, spira, solenoide e magnete',
  panelTitle: 'Magnetostatica',
  axes: true,
  noSim: true,
  keepPanels: ['formulas'],
  params: [],
  graphs: [],

  mount(api) {
    B.api = api;
    B.spec ??= store.get('bfield.scene', null) ?? PRESETS[1].make();
    B.spec.show ??= { lines: true, F: true, showB: false, showCompass: true, probe: true, show3d: true };
    // Aprendo l'esperimento sui fili si parte in 3D (scelta dell'utente, 2026-12-02); poi si può tornare al 2D.
    if (B.spec.mode === 'wires') B.spec.show.show3d = true;
    B.spec.compass ??= { x: 0, y: 0.16 };
    B.spec.probe ??= { x: 0, y: -0.18 };
    B.spec.magnet ??= newMagnet();
    B.hist ??= new SceneHistory(() => B.spec, sc => {
      B.spec = sc; B.sel = null; B.tool = 'select';
      store.set('bfield.scene', sc);
      B.api.rebuildPanel(); B.api.refresh();
    }, () => B.api.recordChange());
    B.tool = 'select';
    A.frame = 0;
    clearTimeout(B.warm);
    B.warm = setTimeout(() => m3.warm3d(), 1500);
  },
  unmount() { B.tool = 'select'; clearTimeout(B.warm); },
  get history() { return B.hist; },
  sharedScene: {
    get: () => B.spec,
    clean(raw) {
      const base = newSpec(), spec = conform(raw, { ...base, show: { ...base.show, flow: true } });
      const I = { key: 'I', hardMin: -1e4, hardMax: 1e4 }, len = (key, lo, hi) => ({ key, hardMin: lo, hardMax: hi });
      spec.loop = conform(spec.loop, base.loop, { props: [I, len('R', 0.01, 2)] });
      spec.solenoid = conform(spec.solenoid, base.solenoid, { props: [I, len('N', 2, 200), len('L', 0.02, 5), len('R', 0.01, 2)] });
      spec.solenoid.N = Math.round(spec.solenoid.N);
      spec.magnet = conform(spec.magnet, base.magnet, { props: [len('Br', -20, 20), len('L', 0.01, 2), len('R', 0.005, 1)] });
      if (!MODE_LABELS.some(([m]) => m === spec.mode)) spec.mode = 'wires';
      spec.wires = conformList(raw.wires, w => conform(w, { x: 0, y: 0, I: 12 }, { props: [I] }));
      spec.next = nextId(spec.wires);
      return spec;
    },
    set(spec) { B.spec = spec; B.sel = null; B.tool = 'select'; B.linesKey = null; B.l3Key = null; B.hist?.record(); B.api.refresh(); B.api.fit(); B.api.rebuildPanel(); },
  },
  debugState: () => B,

  selectionBar() {
    if (B.spec.mode !== 'wires' || B.drag || B.tool !== 'select') return null;
    const w = srcOf(B.sel);
    if (!w) return null;
    let x = w.x, top = w.y + wireRadius(w.I);
    if (B.is3 && B.V) {
      const pr = B.V.p(w.x, w.y, wireZ());
      x = pr[0];
      top = pr[1] + 14 / B.api.cam.scale;
    }
    return {
      key: w.id, x, y: top,
      actions: [
        { label: 'Duplica', run: () => { const c = addWire(B.spec, { ...structuredClone(w), x: snap(w.x + 0.12) }); select(c.id); save(); } },
        { label: 'Inverti I', run: () => { w.I = -w.I; changed(); B.api.rebuildPanel(); } },
        { label: 'Elimina', danger: true, run: () => { B.spec.wires = B.spec.wires.filter(o => o !== w); B.sel = null; changed(); B.api.rebuildPanel(); } },
      ],
    };
  },

  init: () => ({ t: 0 }),
  step() {},
  done: () => true,
  sample: s => ({ t: s.t }),

  view() {
    if (B.spec.mode === 'wires' && B.spec.show.show3d) {
      const [a, b, c, d] = wireSheet(B.spec), h = Math.max(0.66, (d - b) * 0.38 + 0.36), x = (a + c) / 2, y = (b + d) / 2, w = (c - a) * 0.7;
      return { xmin: x - w, xmax: x + w, ymin: y - h, ymax: y + h };
    }
    const [x0, y0, x1, y1] = sourceBounds(B.spec, 0.24);
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, w = Math.max(x1 - x0, 0.85), h = Math.max(y1 - y0, 0.58);
    return { xmin: cx - w / 2, xmax: cx + w / 2, ymin: cy - h / 2, ymax: cy + h / 2 };
  },

  drawBackground(ctx, cam, c) {
    A.M = palette(c);
    paintBg(ctx, cam, B.k3 ?? 0);
  },

  orbit(dx, dy) { return orbit3d('bfield', !!B.spec?.show.show3d, dx, dy); },

  draw(P0, s, p, ui) {
    const still = !!ui?.snapshot;
    A.still = still; A.rm = reducedMotion();
    if (!still) {
      const now = performance.now() / 1000;
      A.dt = Math.min(0.1, now - (A.last || now)); A.last = A.now = now; A.frame++;
    }
    const M = A.M = palette(P0.c);
    const P = new Painter(P0.ctx, P0.cam, { ...P0.c, bg: M.bg, text: M.text, muted: M.muted, handle: M.sel, acc: M.vec.B });
    if (still) { P.arrow = P0.arrow; P.handle = P0.handle; }
    const show = B.spec.show;
    if (!still) for (const k of ['F', 'showCompass', 'probe']) {
      if (!show[k]) A.on[k] = null;
      else if (A.on[k] == null) A.on[k] = A.now;
    }
    RL.tick(still);
    const S3 = { P, snap: still, still: still || A.rm, R: { now: A.now, dt: A.dt, frame: A.frame } };
    const V = camera3d(S3, 'bfield', !!show.show3d, ...(B.spec.mode === 'wires' ? [-62 * deg, -18 * deg, { up: 'z' }] : [24 * deg, -32 * deg, { up: 'y' }])), k3 = V.k ?? 0;
    if (!still) { B.V = V; B.is3 = k3 > 0.001; B.k3 = k3; }
    if (still || (k3 > 0.001) !== (B.bgK > 0.001)) paintBg(P.ctx, P.cam, k3, still);
    if (k3 > 0.001) { draw3D(P, V, ui); return; }

    if (!ui?.snapshot) drawPlaneAxes(P, M, { unit: 'cm', k: 100 });
    const isMag = B.spec.mode === 'magnet';
    if (isMag) drawMagnetBody(P);
    if (show.lines) {
      const lines = fieldLines(), sig = sigOf(B.spec), r = RL.fieldLines('lines', sig, lines), rs = rampScale(B.spec);
      const opts = { mag: (x, y) => Math.hypot(...fieldAt2D(B.spec, x, y)), lo: RAMP_LO * rs, hi: RAMP_HI * rs, ramp: M.rampB, flow: flowArg() };
      if (r.old) drawFieldLinesM(P, r.old, M, { ...opts, alpha: r.oldAlpha });
      drawFieldLinesM(P, lines, M, { ...opts, progress: r.progress });
    }
    if (show.showB) drawBGrid2D(P);
    if (B.spec.mode === 'wires') {
      if (show.F && !still) drawWireForces(P);
      drawWires2D(P);
      if (!still) drawPairNote(P);
    } else if (isMag) {
      drawMagnetTop(P);
    } else {
      drawCoil2D(P);
    }
    if (show.showCompass && !still) drawCompass(P);
    if (show.probe && !still) drawProbe(P);
    if (B.drag) {
      const label = `x = ${ut('cm', B.drag.o.x * 100, 1)} · y = ${ut('cm', B.drag.o.y * 100, 1)}`;
      dragGuides(P, { x: B.drag.o.x, y: B.drag.o.y, vx: B.drag.vx, hy: B.drag.hy, text: label });
    }
  },

  pinInfo(key) {
    if (!B.spec) return undefined;
    if (key.startsWith('loop.')) {
      const k = key.slice(5);
      return { value: k === 'R' ? B.spec.loop.R * 100 : B.spec.loop[k], name: 'Spira' };
    }
    if (key.startsWith('mag.')) {
      const k = key.slice(4), mg = B.spec.magnet;
      return { value: k === 'Br' ? mg.Br * 1000 : k === 'ang' ? mg.ang : mg[k] * 100 * (k === 'R' ? 2 : 1), name: 'Magnete' };
    }
    if (key.startsWith('sol.')) {
      const k = key.slice(4);
      return { value: (k === 'L' || k === 'R') ? B.spec.solenoid[k] * 100 : B.spec.solenoid[k], name: 'Solenoide' };
    }
    const i = key.lastIndexOf('.'), w = srcOf(key.slice(0, i)), prop = key.slice(i + 1);
    if (!w) return null;
    if (prop === 'x' || prop === 'y') return { value: w[prop] * 100, name: wireName(w) };
    return w[prop] == null ? null : { value: w[prop], name: wireName(w) };
  },

  formulas() {
    const out = [], spec = B.spec, C = PAL(), Bc = x => ct(C.vec.B, x), Fc = x => ct(C.force, x);

    if (spec.mode === 'wires') {
      const w = srcOf(B.sel);
      if (w) {
        const { list, R } = forcesOnWire(spec.wires, w);
        out.push({ h: `Forze su ${wireName(w)} = ${tn(w.I, 1)} A` });
        for (const f of list) {
          const fl = Math.hypot(...f.F);
          out.push({ tex: `${Fc(`(F/L)_{${wireIdx(f.s)}}`)} = \\dfrac{\\mu_0 |${wT(w)}\\,${wT(f.s)}|}{2\\pi d} = ${Fc(fmtFLTeX(fl))}` });
          out.push({ tex: `(d = ${uq('cm', f.dist * 100, 1)},\\ ${w.I * f.s.I > 0 ? '\\text{attrattiva}' : '\\text{repulsiva}'})` });
        }
        if (list.length > 1) {
          out.push({ tex: `|${Fc('\\vec F/L')}| = ${Fc(fmtFLTeX(Math.hypot(...R)))}` });
        }
      }
      out.push({ h: 'Filo rettilineo' }, { tex: `${Bc('B')} = \\dfrac{\\mu_0\\,|I|}{2\\pi\\,r}` });
      const r = spec.show.probe ? probeR(spec) : null;
      if (r > 0) out.push({ tex: `r = ${uq('cm', r * 100, 1)}` }, { tex: `${Bc('B')} = ${Bc(fmtBTeX(Math.hypot(...fieldAt2D(spec, spec.probe.x, spec.probe.y))))}` });
    } else if (spec.mode === 'loop') {
      const { I, R } = spec.loop;
      const Bc0 = MU0 * Math.abs(I) / (2 * Math.max(R, 1e-4));
      out.push({ h: 'Spira circolare al centro' });
      out.push({ tex: `${Bc('B_{\\text{centro}}')} = \\dfrac{\\mu_0\\,|I|}{2\\,R} = ${Bc(fmtBTeX(Bc0))}` });
    } else if (spec.mode === 'magnet') {
      const mg = spec.magnet, s0 = 0.02;
      out.push({ h: 'Magnete a barra (cilindro)' });
      out.push({ tex: `${Bc('B_{\\text{centro}}')} = B_r\\,\\dfrac{L/2}{\\sqrt{(L/2)^2 + R^2}} = ${Bc(fmtBTeX(Math.abs(magnetCenterB(mg))))}` });
      out.push({ tex: `${Bc('B')}(s = ${uq('cm', s0 * 100, 0)}) = ${Bc(fmtBTeX(Math.abs(magnetAxisB(mg, s0))))}` });
      out.push({ tex: `m = \\dfrac{B_r}{\\mu_0}\\,\\pi R^2 L = ${tn(Math.abs(magnetMoment(mg)), 1)}\\ \\mathrm{A\\,m^2}` });
      out.push({ tex: `\\text{dentro: da S a N}\\qquad \\text{fuori: da N a S}` });
    } else {
      const { I, N, L } = spec.solenoid;
      const Binf = MU0 * (N / Math.max(L, 1e-4)) * Math.abs(I);
      const [bx0] = fieldSolenoid3D(spec.solenoid, 0, 0, 0);
      out.push({ h: 'Solenoide' });
      out.push({ tex: `${Bc('B_{\\infty}')} = \\mu_0\\,\\dfrac{N}{L}\\,|I| = ${Bc(fmtBTeX(Binf))}` });
      out.push({ tex: `${Bc('B_{\\text{centro}}')} = ${Bc(fmtBTeX(Math.abs(bx0)))}` });
    }

    if (spec.show.probe) {
      const { x, y } = spec.probe, [bx, by] = fieldAt2D(spec, x, y), m = Math.hypot(bx, by);
      out.push({ h: `Sonda in (${uf('cm', x * 100, 1)} ; ${uf('cm', y * 100, 1)}) ${utn('cm')}` });
      out.push({ tex: `${Bc('\\vec B')} = (${fmtBTeX(bx)},\\ ${fmtBTeX(by)})` });
      out.push({ tex: `|${Bc('\\vec B')}| = ${Bc(fmtBTeX(m))}\\qquad \\theta = ${tn(Math.atan2(by, bx) / deg, 0)}^\\circ` });
    }
    out.push({ h: 'Costante' }, { tex: `\\mu_0 = 4\\pi\\cdot 10^{-7}\\ \\mathrm{\\tfrac{T\\,m}{A}}` });
    return out;
  },

  derivation() {
    if (B.spec.mode === 'loop') {
      return {
        title: 'Campo al centro della spira circolare',
        steps: [
          { tex: '\\mathrm{d}' + CT('B', 'B') + ' = \\frac{\\mu_0 I\\,\\mathrm{d}l}{4\\pi R^2}', note: 'Contributo di un archetto dl della spira (dl ⊥ r)' },
          { tex: CT('B', 'B') + ' = \\frac{\\mu_0 I}{4\\pi R^2} \\oint \\mathrm{d}l', note: 'Tutti gli archetti contribuiscono nello stesso verso lungo l’asse' },
          { tex: CT('B', 'B') + ' = \\frac{\\mu_0 I}{4\\pi R^2} \\cdot 2\\pi R', note: 'La circonferenza della spira misura 2πR' },
          { indicate: '2\\pi', note: 'Semplifichiamo 2π e una potenza di R' },
          { tex: CT('B', 'B') + ' = \\frac{\\mu_0 I}{2 R}', note: 'Campo magnetico al centro della spira' },
          { box: CT('B', 'B') + ' = \\frac{\\mu_0 I}{2 R}', note: 'Proporzionale alla corrente I e inverso al raggio R' },
        ],
      };
    }
    if (B.spec.mode === 'magnet') {
      return {
        title: 'Campo al centro del magnete (solenoide equivalente)',
        steps: [
          { tex: '\\vec M = \\frac{\\vec B_r}{\\mu_0}', note: 'Magnetizzazione: momento magnetico per unità di volume' },
          { tex: 'K = M', note: 'Le correnti atomiche si sommano in una corrente superficiale K (A/m) attorno alla barra' },
          { tex: 'n\\,I = K = \\frac{B_r}{\\mu_0}', note: 'Come un solenoide con n spire per metro e corrente I' },
          { tex: CT('B', 'B') + ' = \\mu_0\\,n I\\,\\frac{L/2}{\\sqrt{(L/2)^2 + R^2}}', note: 'Centro di un solenoide finito di lunghezza L e raggio R' },
          { box: CT('B', 'B') + ' = B_r\\,\\frac{L/2}{\\sqrt{(L/2)^2 + R^2}}', note: 'Per una barra lunga e sottile (L ≫ R) il campo al centro tende a Br' },
        ],
      };
    }
    if (B.spec.mode === 'solenoid') {
      return {
        title: 'Campo interno di un solenoide (Ampère)',
        steps: [
          { tex: '\\oint ' + CT('B', '\\vec B') + ' \\cdot \\mathrm{d}\\vec l = \\mu_0 I_{\\text{conc}}', note: 'Teorema di Ampère su una spira rettangolare interna/esterna' },
          { tex: CT('B', 'B') + ' \\cdot L = \\mu_0 I_{\\text{conc}}', note: 'Lungo il tratto interno di lunghezza L il campo è uniforme e parallelo' },
          { tex: CT('B', 'B') + ' \\cdot L = \\mu_0 N I', note: 'La superficie racchiude N spire ciascuna con corrente I' },
          { tex: CT('B', 'B') + ' = \\mu_0 \\frac{N}{L} I', note: 'Dividiamo per la lunghezza L (densità n = N/L)' },
          { box: CT('B', 'B') + ' = \\mu_0 \\frac{N}{L} I', note: 'Campo uniforme all’interno di un solenoide lungo' },
        ],
      };
    }
    return {
      title: 'Campo di un filo rettilineo (Ampère)',
      steps: [
        { tex: '\\oint ' + CT('B', '\\vec B') + ' \\cdot \\mathrm{d}\\vec l = \\mu_0 I', note: 'Teorema di Ampère lungo una circonferenza di raggio r' },
        { tex: CT('B', 'B') + ' \\cdot 2\\pi r = \\mu_0 I', note: 'Per simmetria |B| è costante e tangente al cerchio' },
        { tex: CT('B', 'B') + ' = \\frac{\\mu_0 I}{2\\pi r}', note: 'Dividiamo per la circonferenza 2πr' },
        { box: CT('B', 'B') + ' = \\frac{\\mu_0 I}{2\\pi r}', note: 'Legge di Biot-Savart per il filo rettilineo infinito' },
      ],
    };
  },

  buildPanel(body, api) {
    body.innerHTML = '';
    const spec = B.spec;
    api.setRail(spec.mode === 'wires' ? [{ title: 'Sorgenti', items: TOOLS }] : [], B.tool, (t, force) => {
      B.tool = !force && B.tool === t && t !== 'select' ? 'select' : t;
      api.rebuildPanel();
    });

    // Selettore di configurazione (Fili liberi · Spira · Solenoide)
    const modeRow = el('div', 'param');
    modeRow.innerHTML = '<div class="param-head"><span class="param-label">Configurazione</span></div><div class="seg wide"></div>';
    const seg = modeRow.querySelector('.seg');
    for (const [m, lbl] of MODE_LABELS) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = lbl;
      b.className = spec.mode === m ? 'on' : '';
      b.onclick = () => switchMode(m);
      seg.appendChild(b);
    }
    body.appendChild(modeRow);

    if (spec.mode === 'wires') {
      if (B.tool !== 'select') body.appendChild(el('div', 'hint', 'Tocca la scena per aggiungere il filo.'));
      const w = srcOf(B.sel);
      if (w) {
        body.append(el('div', 'sel-title', `<span class="dot"></span>${wireName(w)} (${w.I >= 0 ? '⊙ uscente' : '⊗ entrante'})`));
        body.appendChild(api.control({ key: 'I', label: 'Corrente I', pinLabel: `${wireName(w)} · Corrente I`, unit: 'A', min: -30, max: 30, step: 0.5 },
          () => w.I, v => { w.I = v; changed(); }, `${w.id}.I`));
        const posBox = api.section(body, 'Posizione', 'b.pos', true);
        for (const [k, label] of [['x', 'Posizione x'], ['y', 'Posizione y']]) {
          posBox.appendChild(api.control({ key: k, label, pinLabel: `${wireName(w)} · ${k}`, unit: 'cm', min: -100, max: 100, step: 0.5, hardMin: -1000, hardMax: 1000 },
            () => w[k] * 100, v => { w[k] = v / 100; changed(); }, `${w.id}.${k}`));
        }
        const row = el('div', 'btn-row'), del = el('button', 'btn danger', 'Elimina'), des = el('button', 'btn', 'Deseleziona');
        del.onclick = () => { spec.wires = spec.wires.filter(o => o !== w); B.sel = null; changed(); api.rebuildPanel(); };
        des.onclick = () => select(null);
        row.append(del, des);
        body.appendChild(row);
        return;
      }

      if (B.tool === 'select') body.appendChild(el('div', 'hint', 'Aggiungi fili dalla barra a sinistra; trascinali e toccane uno per vederne la forza di Ampère.'));
      const top = el('div', 'btn-row scene-actions');
      const wipe = el('button', 'btn danger', 'Svuota');
      wipe.disabled = !spec.wires.length;
      wipe.onclick = () => { spec.wires = []; B.sel = null; changed(); api.rebuildPanel(); };
      const fitB = el('button', 'btn', 'Inquadra');
      fitB.onclick = () => api.fit();
      top.append(wipe, fitB);
      body.appendChild(top);
      if (spec.wires.length) {
        const inScene = api.section(body, 'In scena', 'b.list', true);
        const list = el('div', 'chips');
        for (const o of spec.wires) {
          const b = el('button', '', `${wireName(o)} · ${fmt(o.I, 1)} A ${o.I >= 0 ? '⊙' : '⊗'}`);
          b.onclick = () => select(o.id);
          list.appendChild(b);
        }
        inScene.appendChild(list);
      }
      return;
    }

    if (spec.mode === 'loop') {
      const lp = spec.loop;
      body.appendChild(api.control({ key: 'I', label: 'Corrente I', pinLabel: 'Spira · Corrente I', unit: 'A', min: -30, max: 30, step: 0.5 },
        () => lp.I, v => { lp.I = v; changed(); }, 'loop.I'));
      body.appendChild(api.control({ key: 'R', label: 'Raggio R', pinLabel: 'Spira · Raggio R', unit: 'cm', min: 4, max: 40, step: 1 },
        () => lp.R * 100, v => { lp.R = v / 100; changed(); }, 'loop.R'));
      const row = el('div', 'btn-row'), fitB = el('button', 'btn', 'Inquadra');
      fitB.onclick = () => api.fit();
      row.appendChild(fitB);
      body.appendChild(row);
      return;
    }

    if (spec.mode === 'magnet') {
      const mg = spec.magnet;
      body.appendChild(el('div', 'hint', 'Trascina il magnete; le linee escono dal Nord, rientrano dal Sud e si richiudono dentro.'));
      body.appendChild(api.control({ key: 'Br', label: 'Campo residuo Br', pinLabel: 'Magnete · Br', unit: 'mT', min: -1400, max: 1400, step: 10 },
        () => mg.Br * 1000, v => { mg.Br = v / 1000; changed(); }, 'mag.Br'));
      body.appendChild(api.control({ key: 'ang', label: 'Orientamento θ', pinLabel: 'Magnete · θ', unit: '°', min: -180, max: 180, step: 1 },
        () => mg.ang, v => { mg.ang = v; changed(); }, 'mag.ang'));
      const dims = api.section(body, 'Dimensioni', 'b.mag', true);
      dims.appendChild(api.control({ key: 'L', label: 'Lunghezza L', pinLabel: 'Magnete · L', unit: 'cm', min: 4, max: 50, step: 0.5 },
        () => mg.L * 100, v => { mg.L = v / 100; changed(); }, 'mag.L'));
      dims.appendChild(api.control({ key: 'R', label: 'Diametro d', pinLabel: 'Magnete · d', unit: 'cm', min: 2, max: 20, step: 0.5 },
        () => mg.R * 200, v => { mg.R = v / 200; changed(); }, 'mag.R'));
      const row = el('div', 'btn-row'), flip = el('button', 'btn', 'Inverti i poli'), fitB = el('button', 'btn', 'Inquadra');
      flip.onclick = () => { mg.ang = ((mg.ang + 360) % 360) - 180; changed(); api.rebuildPanel(); };
      fitB.onclick = () => api.fit();
      row.append(flip, fitB);
      body.appendChild(row);
      return;
    }

    const sol = spec.solenoid;
    body.appendChild(api.control({ key: 'I', label: 'Corrente I', pinLabel: 'Solenoide · Corrente I', unit: 'A', min: -30, max: 30, step: 0.5 },
      () => sol.I, v => { sol.I = v; changed(); }, 'sol.I'));
    body.appendChild(api.control({ key: 'N', label: 'Numero di spire N', pinLabel: 'Solenoide · Spire N', unit: '', min: 4, max: 30, step: 1 },
      () => sol.N, v => { sol.N = v; changed(); }, 'sol.N'));
    body.appendChild(api.control({ key: 'L', label: 'Lunghezza L', pinLabel: 'Solenoide · Lunghezza L', unit: 'cm', min: 15, max: 120, step: 1 },
      () => sol.L * 100, v => { sol.L = v / 100; changed(); }, 'sol.L'));
    body.appendChild(api.control({ key: 'R', label: 'Raggio R', pinLabel: 'Solenoide · Raggio R', unit: 'cm', min: 4, max: 35, step: 1 },
      () => sol.R * 100, v => { sol.R = v / 100; changed(); }, 'sol.R'));
    const row = el('div', 'btn-row'), fitB = el('button', 'btn', 'Inquadra');
    fitB.onclick = () => api.fit();
    row.appendChild(fitB);
    body.appendChild(row);
  },

  toggles() {
    const list = [
      ['lines', 'Linee di campo', 'Linee di campo', 'flines'],
      ['flow', 'Flusso lungo le linee di campo', 'Flusso', 'streamlines'],
      ...(B.spec.mode === 'wires' ? [['F', 'Forze sui fili', 'Forze', 'force']] : []),
      ['show3d', 'Vista 3D: il campo nello spazio', 'Vista 3D', 'cube'],
      ['showB', 'Vettori del campo B', 'Vettori B', 'field'],
      ['showCompass', 'Ago magnetico (bussola)', 'Bussola', 'compass'],
      ['probe', 'Sonda B', 'Sonda', 'probe'],
    ];
    return list.map(([key, label, short, icon]) => ({
      key, label, short, icon,
      get: () => (key === 'flow' ? B.spec.show.flow !== false : !!B.spec.show[key]),
      set: v => { B.spec.show[key] = v; changed(); },
    }));
  },

  get presets() {
    return PRESETS.map(p => ({
      label: p.label,
      apply: api => {
        B.spec = { ...p.make(), show: { ...B.spec.show, ...(p.force3d ? { show3d: true } : {}) } };
        B.sel = p.sel ?? null;
        B.tool = 'select';
        changed();
        api.fit();
        api.rebuildPanel();
      },
    }));
  },

  pointerDown({ wx, wy, sx, sy, api }) {
    const tol = 12 / api.cam.scale, t = B.tool, d3 = B.is3 && B.V;
    if (d3) [wx, wy] = onPlane(wx, wy);
    if (B.spec.mode === 'wires' && t !== 'select') {
      wx = snap(wx); wy = snap(wy);
      const w = addWire(B.spec, { x: wx, y: wy, I: t === 'out' ? 12 : -12 });
      B.tool = 'select';
      select(w.id); save();
      return moveGesture(w, wx, wy);
    }
    const h = d3 ? hit3D(sx, sy, api.cam) : hit2D(wx, wy, tol);
    if (!h) { if (B.sel) select(null); return d3 ? null : { pan: true }; }
    if (h.probe) return moveGesture(B.spec.probe, wx, wy);
    if (h.compass) return moveGesture(B.spec.compass, wx, wy);
    if (h.magnet) return moveGesture(B.spec.magnet, wx, wy);
    if (B.sel !== h.wire.id) select(h.wire.id);
    return moveGesture(h.wire, wx, wy);
  },

  cursorAt({ wx, wy, sx, sy, api }) {
    if (B.spec.mode === 'wires' && B.tool !== 'select') return 'crosshair';
    if (B.is3 && B.V) return hit3D(sx, sy, api.cam) ? 'grab' : 'default';
    return hit2D(wx, wy, 12 / api.cam.scale) ? 'grab' : 'default';
  },

  onKey(e) {
    if ((e.key === 'Backspace' || e.key === 'Delete') && B.spec.mode === 'wires' && B.sel) {
      B.spec.wires = B.spec.wires.filter(o => o.id !== B.sel);
      B.sel = null;
      changed();
      B.api.rebuildPanel();
    }
  },

  theory: THEORY,
};
