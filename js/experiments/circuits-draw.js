// Disegno di «Circuiti e condensatore»: schema 2D, banco 3D, annotazioni e grafici. La fisica sta in circuits-phys.js.
// Un colore per grandezza, uguale nella formula trascinabile (HUES in laws.js): ε viola, R rosa, C verde, V azzurro, I giallo, E oro, calore rosso.
import { clamp, tn } from '../core/math.js';
import { mixHex, flatFill, tex, texBox } from '../core/manim.js';
import { chartTrace } from '../core/osc.js';
import { space3d } from '../core/space3d.js';
import * as m3 from '../core/manim3d.js';
import { fmtElec, rcAcSteadyQ, traceSpan } from './circuits-phys.js';

export const KEY = { E: 'tension', R: 'applied', C: 'normal', V: 'vel', I: 'acc', F: 'field', J: 'weight' };
const hue = (M, k) => M.vec[KEY[k]] ?? M[KEY[k]];
const has = c => document.body.classList.contains(c);

// Numero con l'unità, scalato da sé (mA, µC, mJ…).
export function uElec(val, unit, dec = 2) {
  const f = fmtElec(val, unit, dec), u = f.u.replace(/[μµ]/g, '\\mu ').replace(/Ω/g, '\\Omega');
  return `${tn(f.v, f.d)}\\ \\mathrm{${u}}`;
}
// «simbolo = valore»: il simbolo nel colore della sua grandezza, il valore nel colore del testo.
const eq = (M, k, sym, val) => `\\textcolor{${hue(M, k)}}{${sym}}=${val}`;
// Colora i simboli di una legge breve (niente \text né \mathrm dentro).
const paint = (M, src) => src.replace(/\\varepsilon(?:_0)?(?:\(t\))?|V_(?:\{\w+\}|\w)|I_\w|I|R_\w|R|r_i/g,
  m => `\\textcolor{${hue(M, m[0] === '\\' ? 'E' : m[0] === 'V' ? 'V' : m[0] === 'I' ? 'I' : 'R')}}{${m}}`);

// Colore del potenziale lungo i fili: blu → neutro → rosso, da 0 a ε (in alternata da −ε₀ a +ε₀). A passi, così i materiali 3D restano pochi.
export function potColor(V, emf, M, show, bipolar = false) {
  if (V === null || V === undefined) return M.muted;
  if (!show) return M.dark ? '#c9ccd6' : '#3a372f';
  const mid = M.dark ? '#b9beca' : '#7b7466', u0 = clamp(emf > 1e-6 ? V / emf : 0, bipolar ? -1 : 0, 1);
  const w = Math.round((bipolar ? u0 : u0 * 2 - 1) * 24) / 24;
  return w >= 0 ? mixHex(mid, M.pos, w) : mixHex(mid, M.neg, -w);
}
// Calore dissipato (0 … 1, a passi) e colore del filo della resistenza che lo dissipa.
const heatOf = P => Math.round(clamp(Math.log10(1 + Math.max(0, P) * 8) * 0.62, 0, 0.9) * 20) / 20;
const wireHeat = (M, P) => mixHex(M.text, hue(M, 'J'), heatOf(P));
const neutral = M => mixHex(M.bg, M.text, 0.14);

/* ================= Scritte che non si toccano ================= */

// Rettangoli dei pannelli dell'interfaccia sopra la scena, riletti ogni tanto.
let uiRects = [], uiAge = 99;
function readUi() {
  if (uiAge++ < 12) return uiRects;
  uiAge = 0; uiRects = [];
  for (const q of ['#keyParams', '#inspector .insp-key', '.law', '#teachRow', '#inkToggleBtn']) {
    const e = document.querySelector(q);
    if (!e || e.classList.contains('hidden')) continue;
    const r = e.getBoundingClientRect(), cs = getComputedStyle(e);
    if (r.width > 4 && r.height > 4 && cs.visibility !== 'hidden' && Number(cs.opacity) > 0.05) uiRects.push({ x0: r.left - 6, y0: r.top - 4, x1: r.right + 6, y1: r.bottom + 4 });
  }
  return uiRects;
}

class Labels {
  constructor(P, M) { this.P = P; this.M = M; this.list = P.cam.w > 680 ? [...readUi()] : []; }
  block(x, y, rx, ry = rx) { this.list.push({ x0: x - rx, y0: y - ry, x1: x + rx, y1: y + ry }); }
  free(r) { return !this.list.some(o => r.x0 < o.x1 && r.x1 > o.x0 && r.y0 < o.y1 && r.y1 > o.y0); }
  // (x, y) in px; se il posto è occupato prova un po' più in là lungo dir (e poi dall'altra parte).
  put(src, x, y, { size = 15, align = 'center', dir = [0, -1], color = this.M.text, alpha = 1 } = {}) {
    if (alpha < 0.02) return null;
    const B = texBox(this.P, src, size), off = align === 'center' ? -B.w / 2 : align === 'right' ? -B.w : 0;
    const at = (dx, dy) => ({ x0: x + dx + off - 3, y0: y + dy + B.top - 1, x1: x + dx + off + B.w + 3, y1: y + dy + B.bot + 1 });
    let d = [0, 0], r = at(0, 0);
    if (!this.free(r)) for (const s of [10, 20, 30, 42, -26, -40, 56]) {
      const q = at(dir[0] * s, dir[1] * s);
      if (this.free(q)) { d = [dir[0] * s, dir[1] * s]; r = q; break; }
    }
    this.list.push(r);
    tex(this.P, x + d[0], y + d[1], src, { size, color, halo: this.M.bg, align, alpha });
    return r;
  }
}

/* ================= Cariche che scorrono ================= */

const FLOW_ID = { I: 'f0', I_1: 'f1', I_2: 'f2', I_3: 'f3' };
const flowKey = w => (w.id === 'w_gen_c' || w.id === 'w_d_gen' ? 'fg' : FLOW_ID[w.label] ?? 'f0');
const GAP = 0.5;   // distanza tra due cariche (unità dello schema)

// Spostamento delle cariche nel tempo vero dt: la velocità di ogni ramo è proporzionale alla sua corrente (ai nodi i conti tornano a occhio),
// e si somma passo per passo, così quando la corrente cambia le cariche rallentano o invertono il verso senza saltare.
export function advanceFlow(st, sol, dt) {
  const cur = { f0: sol.scene === 'mixed' || sol.scene === 'series' || sol.scene === 'parallel' ? sol.I : sol.I1, f1: sol.I1, f2: sol.I2, f3: sol.I3, fg: sol.Igen ?? sol.I };
  const top = Math.max(...Object.values(cur).map(Math.abs));
  if (top < 1e-9) return;
  const v = 1.5 * Math.tanh(0.9 * Math.sqrt(top / 0.05)) / top * dt;
  for (const k in cur) st[k] = (st[k] ?? 0) + cur[k] * v;
}

// Fili come linee spezzate (2D o 3D) con la loro posizione lungo il ramo: le cariche attraversano i componenti senza perdere il passo.
function flowDots(wires, st, still) {
  const end = {}, out = [];
  for (const w of wires) {
    const k = flowKey(w), segs = [];
    let len = 0;
    for (let i = 0; i + 1 < w.pts.length; i++) {
      const a = w.pts[i], b = w.pts[i + 1], l = Math.hypot(...b.map((v, j) => v - a[j]));
      if (l > 1e-6) { segs.push([a, b, len, l]); len += l; }
    }
    const e = end[k], s0 = e ? e.s + Math.hypot(...w.pts[0].map((v, j) => v - e.p[j])) : 0;
    end[k] = { s: s0 + len, p: w.pts[w.pts.length - 1] };
    if (w.V === null) continue;
    const g = w.gap ?? GAP, on = Math.abs(w.I) > 1e-6;
    let s = (((still ? g / 2 : (st[k] ?? 0) * (g / GAP)) - s0) % g + g) % g;
    for (; s < len; s += g) {
      const [a, b, l0, l] = segs.find(q => s <= q[2] + q[3]) ?? segs[segs.length - 1], u = (s - l0) / l;
      out.push({ q: a.map((v, j) => v + (b[j] - v) * u), on });
    }
  }
  return out;
}

// Dove si leggono le correnti: punto del filo, verso positivo e lato dell'etichetta.
const CURRENTS = {
  series: [[0, -1.7, -1, 0, 'I', 'I']],
  parallel: [[-2.05, -1.7, -1, 0, 'I', 'I'], [0.1, -1.4, 0, -1, 'I_1', 'I1'], [2.9, -1.4, 0, -1, 'I_2', 'I2']],
  mixed: [[-1.1, -1.7, -1, 0, 'I', 'I'], [1.05, -1.22, 0, -1, 'I_2', 'I2'], [3.3, -1.4, 0, -1, 'I_3', 'I3']],
  rc: [[0.7, -1.7, -1, 0, 'I', 'I']],
  rc_ac: [[0, -1.7, -1, 0, 'I', 'I']],
};

/* ================= Schema 2D ================= */

const line2 = (ctx, pts, col, w) => {
  ctx.strokeStyle = col; ctx.lineWidth = w; ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke();
};
const disc = (ctx, x, y, r, fill, edge, w = 2) => {
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (edge) { ctx.strokeStyle = edge; ctx.lineWidth = w; ctx.stroke(); }
};

export function drawSchema(P, S, st, p, sol, { hover, zones }) {
  const { ctx, cam } = P, M = S.M, phone = cam.w <= 680, L = new Labels(P, M), bip = !!sol.ac, dv = has('deriving');
  const sz = phone ? 11.5 : 16, probes = p.showProbes && !dv && !S.snap;
  ctx.save();
  ctx.lineCap = ctx.lineJoin = 'round';
  for (const w of sol.wires) line2(ctx, w.pts.map(q => P.S(...q)), potColor(w.V, sol.emf, M, p.showPot, bip), 3.2);
  for (const d of flowDots(sol.wires, st, S.still)) {
    disc(ctx, ...P.S(...d.q), phone ? 2.8 : 3.4, d.on ? hue(M, 'I') : M.muted, M.bg, 1);   // senza corrente le cariche ci sono, ferme
  }
  for (const c of sol.components) SYMBOL[c.type](P, M, S, c, { p, hover, zones, bip, phone });
  if (sol.kirchhoff.nodes.length) for (const n of sol.nodes) if (n.junction) disc(ctx, ...P.S(n.x, n.y), 5, M.text);
  ctx.restore();
  if (S.snap) return;

  // Ingombri dei componenti, poi le scritte: prima i componenti, poi correnti e leggi.
  for (const c of sol.components) {
    const [x, y] = P.S(c.x, c.y);
    if (c.type === 'resistor') L.block(x, y, ...(c.orient === 'h' ? [0.7 * cam.scale, phone ? 9 : 12] : [phone ? 9 : 12, 0.7 * cam.scale]));
    else if (c.type === 'switch') L.block(x, y, ...(c.orient === 'v' ? [8, 22] : [22, 6]));
    else L.block(x, y, c.type === 'capacitor' ? (phone ? 20 : 30) : phone ? 14 : 22, c.type === 'gen' ? 26 : phone ? 14 : 22);
  }
  for (const c of sol.components) {
    const [x, y] = P.S(c.x, c.y);
    if (c.type === 'gen') {
      const src = eq(M, 'E', c.ac ? '\\varepsilon_0' : '\\varepsilon', `${tn(c.emf, 1)}\\ \\mathrm{V}`), two = c.ri > 1e-6;
      L.put(src, x - 30, y + (two ? -9 : 1), { size: sz, align: 'right', dir: [0, 1] });
      if (two) L.put(eq(M, 'R', 'r_i', `${tn(c.ri, 1)}\\ \\Omega`), x - 30, y + (phone ? 9 : 14), { size: sz - 1, align: 'right', dir: [0, 1] });
      // Con r_i la tensione che arriva davvero al circuito è minore di ε: si legge qui.
      if (two && !c.ac && !probes) L.put(eq(M, 'V', 'V_{\\mathrm{mors}}', `${tn(c.Vterm, 2)}\\ \\mathrm{V}`), x - 30, y + (phone ? 27 : 37), { size: sz - 1, align: 'right', dir: [0, 1] });
    } else if (c.type === 'resistor') {
      const r = eq(M, 'R', c.label, `${tn(c.R, 0)}\\ \\Omega`), vName = c.label === 'R' ? 'V_R' : c.label.replace('R', 'V');
      const v = probes || Math.abs(c.dV) < 1e-6 && !bip ? '' : eq(M, 'V', vName, `${tn(c.dV, 2)}\\ \\mathrm{V}`);
      if (c.orient === 'h') {
        L.put(r, x, y - (phone ? 21 : 27), { size: sz });
        if (v) L.put(v, x, y + (phone ? 21 : 27), { size: sz - 1, dir: [0, 1] });
      } else {
        const right = c.x >= 2 || probes && c.x > 0, dx = right ? 24 : -24, o = { align: right ? 'left' : 'right', dir: [0, 1] };
        L.put(r, x + dx, y - (v ? 11 : 0), { size: sz, ...o });
        if (v) L.put(v, x + dx, y + 13, { size: sz - 1, ...o });
      }
    } else if (c.type === 'capacitor') {
      // A destra ci sono le formule: le letture stanno dentro la maglia.
      const inside = !phone, o = { align: inside ? 'right' : 'left', dir: [0, 1] }, lx = x + (inside ? -40 : phone ? 26 : 40);
      L.put(eq(M, 'C', 'C', `${tn(c.C_F * 1e6, 0)}\\ \\mu\\mathrm{F}`), lx, y - (phone ? 16 : 23), { size: sz, ...o });
      L.put(eq(M, 'V', 'V_C', `${tn(c.VC, 2)}\\ \\mathrm{V}`), lx, y + 1, { size: sz, ...o });
      L.put(`q=${uElec(c.q, 'C', 1)}`, lx, y + (phone ? 18 : 25), { size: sz, ...o });
    } else if (c.type === 'switch') {
      const col = c.closed ? M.text : M.pos;
      if (c.orient === 'v') L.put(c.label, x + 20, y, { size: sz - 1, align: 'left', color: col });
      else L.put(c.label, x, y - (c.closed ? 18 : 34), { size: sz - 1, color: col });
    } else if (c.type === 'deviator') {
      const [cx, cy] = P.S(...c.cPos), [dx, dy] = P.S(...c.dPos);
      modeZone(zones, 'charge', L.put('\\text{Carica}', cx, cy - 20, { size: sz - 1, color: c.mode === 'charge' ? M.text : M.muted }));
      modeZone(zones, 'discharge', L.put('\\text{Scarica}', dx - 13, dy, { size: sz - 1, align: 'right', color: c.mode === 'discharge' ? M.text : M.muted }));
    }
  }
  if (p.showKirchhoff) drawKirchhoff(P, S, L, sol, probes);
  if (probes) drawProbes(P, M, st, sol, L, hover, phone);
  else for (const [x, y, ux, uy, sym, k] of CURRENTS[sol.scene]) {
    const [a, b] = P.S(x, y);
    chevron(ctx, a, b, ux * Math.sign(sol[k]), -uy * Math.sign(sol[k]), Math.abs(sol[k]) > 1e-6 ? hue(M, 'I') : M.muted, M.bg);
    const src = eq(M, 'I', sym, uElec(sol[k], 'A', 1));
    if (ux) L.put(src, a, b + (phone ? 18 : 24), { size: sz, dir: [0, 1] });
    else {
      // Con il ramo accanto troppo vicino la corrente si scrive a sinistra, dove c'è la maglia.
      const close = sol.components.some(c => c.x > x + 0.5 && (c.x - x) * cam.scale < 130);
      L.put(src, a + (close ? -14 : 14), b + 1, { size: sz, align: close ? 'right' : 'left', dir: [0, 1] });
    }
  }
}

const modeZone = (zones, mode, r) => { if (r) zones.push({ mode, x0: r.x0 - 10, x1: r.x1 + 10, y0: Math.min(r.y0, (r.y0 + r.y1) / 2 - 22), y1: Math.max(r.y1, (r.y0 + r.y1) / 2 + 22) }); };

function chevron(ctx, x, y, ux, uy, col, bg, r = 9) {
  if (!ux && !uy) return;
  ctx.save();
  ctx.translate(x, y); ctx.rotate(Math.atan2(uy, ux)); ctx.lineJoin = 'round';
  ctx.beginPath(); ctx.moveTo(r, 0); ctx.lineTo(-r * 0.75, -r * 0.8); ctx.lineTo(-r * 0.75, r * 0.8); ctx.closePath();
  ctx.strokeStyle = bg; ctx.lineWidth = 5; ctx.stroke(); ctx.fillStyle = col; ctx.fill();
  ctx.restore();
}

const SYMBOL = {
  gen(P, M, S, c, { p, bip, phone }) {
    const { ctx } = P, [x, y] = P.S(c.x, c.y), [, t] = P.S(c.x, c.y + 0.55), [, b] = P.S(c.x, c.y - 0.55);
    const top = potColor(c.Vterm, c.emf, M, p.showPot, bip), bot = potColor(0, c.emf, M, p.showPot, bip);
    if (c.ri > 1e-6) {
      ctx.save(); ctx.setLineDash([4, 5]); ctx.globalAlpha = 0.6; ctx.strokeStyle = hue(M, 'R'); ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.roundRect(x - 27, t - 4, 54, b - t + 8, 8); ctx.stroke(); ctx.restore();
    }
    if (c.ac) {
      const r = phone ? 17 : 22;
      line2(ctx, [[x, t], [x, y - r]], top, 3.2); line2(ctx, [[x, b], [x, y + r]], bot, 3.2);
      disc(ctx, x, y, r, flatFill(hue(M, 'E'), M.dark), hue(M, 'E'), 2.4);
      const w = [];
      for (let i = 0; i <= 24; i++) w.push([x + (i / 12 - 1) * r * 0.58, y - Math.sin(i / 12 * Math.PI) * r * 0.36]);
      line2(ctx, w, M.text, 2.2);
      return;
    }
    const g = phone ? 6 : 8, W = phone ? 16 : 22;
    line2(ctx, [[x, t], [x, y - g]], top, 3.2); line2(ctx, [[x, b], [x, y + g]], bot, 3.2);
    line2(ctx, [[x - W, y - g], [x + W, y - g]], M.text, 3); line2(ctx, [[x - W / 2, y + g], [x + W / 2, y + g]], M.text, 5);
    if (S.snap) return;
    tex(P, x + W - 4, y - g - 10, '+', { size: 14, color: M.pos, halo: M.bg }); tex(P, x + W - 4, y + g + 9, '-', { size: 14, color: M.neg, halo: M.bg });
  },
  resistor(P, M, S, c) {
    const h = c.orient === 'h', a = h ? P.S(c.x - 0.72, c.y) : P.S(c.x, c.y + 0.72), b = h ? P.S(c.x + 0.72, c.y) : P.S(c.x, c.y - 0.72);
    const pts = [a], n = 6, amp = P.cam.w <= 680 ? 8 : 11;
    for (let i = 0; i < n; i++) {
      const u = 0.1 + 0.8 * (i + 0.5) / n, s = i % 2 ? amp : -amp;
      if (!i) pts.push([a[0] + (b[0] - a[0]) * 0.1, a[1] + (b[1] - a[1]) * 0.1]);
      pts.push([a[0] + (b[0] - a[0]) * u + (h ? 0 : s), a[1] + (b[1] - a[1]) * u + (h ? s : 0)]);
    }
    pts.push([a[0] + (b[0] - a[0]) * 0.9, a[1] + (b[1] - a[1]) * 0.9], b);
    line2(P.ctx, pts, wireHeat(M, c.P), 2.8);
  },
  capacitor(P, M, S, c, { phone }) {
    const { ctx } = P, [x, t] = P.S(c.x, c.y + 0.28), [, b] = P.S(c.x, c.y - 0.28), W = phone ? 21 : 30;
    const f = c.Qinf > 1e-12 ? clamp(c.q / c.Qinf, -1, 1) : 0, a = Math.abs(f), up = f >= 0;
    if (a > 0.02) {
      ctx.save(); ctx.globalAlpha = clamp(a, 0.12, 0.95);
      for (const u of [-0.62, 0, 0.62]) {
        const y0 = up ? t + 5 : b - 5, y1 = up ? b - 5 : t + 5, s = up ? 1 : -1, X = x + u * W;
        line2(ctx, [[X, y0], [X, y1 - s * 5]], hue(M, 'F'), 1.8);
        ctx.fillStyle = hue(M, 'F'); ctx.beginPath(); ctx.moveTo(X, y1); ctx.lineTo(X - 4, y1 - s * 7); ctx.lineTo(X + 4, y1 - s * 7); ctx.fill();
      }
      ctx.restore();
    }
    line2(ctx, [[x - W, t], [x + W, t]], mixHex(M.text, up ? M.pos : M.neg, a), 4.2);
    line2(ctx, [[x - W, b], [x + W, b]], mixHex(M.text, up ? M.neg : M.pos, a), 4.2);
    // Un segno alla volta: la carica sulle armature si conta.
    for (let i = 0; i < 6; i++) {
      const al = clamp(a * 6 - i, 0, 1), X = x + (i % 2 ? -1 : 1) * (0.3 + 0.3 * (i >> 1)) * W;
      if (al < 0.05) continue;
      ctx.save(); ctx.globalAlpha = al; ctx.lineCap = 'round';
      for (const [Y, plus] of [[t - 8, up], [b + 8, !up]]) {
        line2(ctx, [[X - 3, Y], [X + 3, Y]], plus ? M.pos : M.neg, 1.8);
        if (plus) line2(ctx, [[X, Y - 3], [X, Y + 3]], M.pos, 1.8);
      }
      ctx.restore();
    }
  },
  switch(P, M, S, c, { hover }) {
    const { ctx } = P, v = c.orient === 'v', a = v ? P.S(c.x, c.y0) : P.S(c.x0, c.y), b = v ? P.S(c.x, c.y1) : P.S(c.x1, c.y);
    const [o] = S.smooth('sw:' + c.id, [c.closed ? 0 : 1], 0.08), an = -0.58 * o, dx = b[0] - a[0], dy = b[1] - a[1];
    const col = hover?.kind === 'switch' && hover.id === c.id ? M.sel : c.closed ? M.text : M.pos;
    line2(ctx, [a, [a[0] + dx * Math.cos(an) - dy * Math.sin(an), a[1] + dx * Math.sin(an) + dy * Math.cos(an)]], col, 3.4);
    for (const q of [a, b]) disc(ctx, ...q, 4.8, M.bg, M.text, 2.2);
  },
  deviator(P, M, S, c, { hover }) {
    const { ctx } = P, o = P.S(...c.pivot), a = P.S(...c.cPos), b = P.S(...c.dPos), R = Math.hypot(a[0] - o[0], a[1] - o[1]);
    const mid = Math.atan2(b[1] - o[1], b[0] - o[0]) * 0.5 + Math.PI * 0.5;
    const goal = c.mode === 'charge' ? a : c.mode === 'discharge' ? b : [o[0] + R * Math.cos(mid), o[1] + R * Math.sin(mid)];
    const tip = S.smooth('dev:' + c.id, [goal[0] - o[0], goal[1] - o[1]], 0.08);
    line2(ctx, [o, [o[0] + tip[0], o[1] + tip[1]]], hover?.kind === 'deviator' ? M.sel : M.text, 3.6);
    for (const [q, on] of [[o, true], [a, c.mode === 'charge'], [b, c.mode === 'discharge']]) disc(ctx, ...q, 5, on ? M.text : M.bg, M.text, 2.2);
  },
};

// Maglie come frecce circolari con la loro legge, nodi con la somma delle correnti.
function drawKirchhoff(P, S, L, sol, measuring) {   // con gli strumenti in mano restano solo i nodi: dentro le maglie c'è il voltmetro
  const { ctx, cam } = P, M = S.M, g = S.grow('kirchhoff', 0.7), phone = cam.w <= 680;
  if (g < 0.02) return;
  for (const l of measuring ? [] : sol.kirchhoff.loops) {
    const [x, y] = P.S(l.cx - (sol.tau > 0 && !phone ? 0.9 : 0), l.cy), src = paint(M, l.eq), size = phone ? 11 : 16, w = texBox(P, src, size).w;
    const rx = Math.min(l.rx * cam.scale * 0.94, Math.max(w / 2 + 20, l.ry * cam.scale * 0.62)), ry = l.ry * cam.scale * 0.6;
    if (rx < 20 || ry < 20) continue;
    const a0 = -Math.PI * 0.8, a1 = a0 + Math.PI * 1.7 * g, al = l.active ? 0.8 : 0.25;
    ctx.save(); ctx.globalAlpha = al; ctx.strokeStyle = ctx.fillStyle = M.muted; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, a0, a1); ctx.stroke();
    const ex = x + rx * Math.cos(a1), ey = y + ry * Math.sin(a1), t = Math.atan2(ry * Math.cos(a1), -rx * Math.sin(a1));
    ctx.translate(ex, ey); ctx.rotate(t); ctx.beginPath(); ctx.moveTo(10, 0); ctx.lineTo(-3, -6); ctx.lineTo(-3, 6); ctx.fill();
    ctx.restore();
    if (w < rx * 2.1) L.put(src, x, y, { size, alpha: g * (l.active ? 1 : 0.4) });
  }
  for (const n of sol.kirchhoff.nodes) {
    const [x, y] = P.S(n.x, n.y);
    L.put(`\\text{${n.label}: }${paint(M, n.eq)}`, x, y + (n.side === 'above' ? -20 : 23), { size: phone ? 11 : 16, dir: [0, n.side === 'above' ? -1 : 1], alpha: g });
  }
}

/* ================= Voltmetro e amperometro ================= */

export function probeVoltage(pr, sol) {
  const o = pr?.nodeId ? sol.nodes.find(n => n.id === pr.nodeId) : pr?.wireId ? sol.wires.find(w => w.id === pr.wireId) : null;
  return o?.V ?? null;
}
function probeCurrent(pr, sol) {
  if (pr?.branchId) { const b = sol.branches.find(o => o.id === pr.branchId); if (b) return { I: b.absI ?? b.I, label: b.label }; }
  if (pr?.wireId) { const w = sol.wires.find(o => o.id === pr.wireId); if (w) return { I: w.I, label: w.label }; }
  return null;
}

// Tutti e due si trascinano: i puntali + e − sui nodi e sui fili, l'amperometro sui rami.
function drawProbes(P, M, st, sol, L, hover, phone) {
  const { ctx } = P, pr = st.probes, size = phone ? 12 : 16;
  if (!pr) return;
  const a = P.S(pr.vPos.x, pr.vPos.y), b = P.S(pr.vNeg.x, pr.vNeg.y), vP = probeVoltage(pr.vPos, sol), vN = probeVoltage(pr.vNeg, sol);
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, vert = Math.abs(b[1] - a[1]) > Math.abs(b[0] - a[0]);
  // Il quadrante sta di lato alla coppia di puntali, verso l'interno del circuito quando la coppia è verticale.
  const cx = P.S(0, 0)[0], bow = clamp(len * 0.3, 40, 78);
  const m = vert ? [(a[0] + b[0]) / 2 + (a[0] > cx ? -bow : bow), (a[1] + b[1]) / 2] : [(a[0] + b[0]) / 2, Math.min(a[1], b[1]) - bow];
  const r = phone ? 12 : 15;
  ctx.save(); ctx.lineCap = 'round';
  for (const [q, col] of [[a, M.pos], [b, M.neg]]) {
    ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(...q);
    if (vert) ctx.quadraticCurveTo(m[0], q[1] + (m[1] - q[1]) * 0.15, ...m); else ctx.quadraticCurveTo(q[0] + (m[0] - q[0]) * 0.15, m[1], ...m);
    ctx.stroke();
  }
  const dial = (x, y, col, on) => disc(ctx, x, y, r, flatFill(col, M.dark), on ? M.sel : col, 2.4);
  dial(...m, hue(M, 'V'), false);
  for (const [q, col, plus, key] of [[a, M.pos, true, 'vPos'], [b, M.neg, false, 'vNeg']]) {
    disc(ctx, ...q, phone ? 8 : 10, flatFill(col, M.dark), hover?.key === key ? M.sel : col, 2.4);
    line2(ctx, [[q[0] - 4, q[1]], [q[0] + 4, q[1]]], M.text, 2); if (plus) line2(ctx, [[q[0], q[1] - 4], [q[0], q[1] + 4]], M.text, 2);
  }
  const A = P.S(pr.amp.x, pr.amp.y);
  dial(...A, hue(M, 'I'), hover?.key === 'amp');
  ctx.restore();
  tex(P, ...m, '\\mathrm{V}', { size: 14, color: M.text }); tex(P, ...A, '\\mathrm{A}', { size: 14, color: M.text });
  for (const q of [a, b, m, A]) L.block(...q, r + 1);
  const v = eq(M, 'V', '\\Delta V', vP === null || vN === null ? '\\text{—}' : `${tn(vP - vN, 2)}\\ \\mathrm{V}`), i = probeCurrent(pr.amp, sol);
  if (vert) L.put(v, m[0] + (a[0] > cx ? -r - 8 : r + 8), m[1], { size, align: a[0] > cx ? 'right' : 'left', dir: [0, 1] });
  else L.put(v, m[0] + r + 8, m[1], { size, align: 'left' });
  L.put(eq(M, 'I', i?.label ?? 'I', i ? uElec(i.I, 'A', 1) : '\\text{—}'), A[0], A[1] + (A[1] < P.S(0, 0)[1] ? 30 : -28), { size, dir: [0, A[1] < P.S(0, 0)[1] ? 1 : -1] });
}

/* ================= Banco 3D ================= */

// Il piano (x, y) è quello dello schema, z sale dal banco: gli oggetti sono piatti, opachi e a contorno netto.
const S3 = 0.72, HW = 0.17, GEN_H = 0.44, CAP = { w: 0.46, d: 0.4, z0: 0.07, z1: 0.66, t: 0.035 };
export const to3D = (x, y, h = HW) => [x * S3, y * S3, h];

function wires3(sol) {
  return sol.wires.map(w => {
    const pts = w.pts.map(([x, y]) => to3D(x, y)), n = pts.length - 1;
    if (w.id === 'w_r1_c') { const x = pts[n][0]; pts.splice(n, 1, [x, CAP.d + 0.16, HW], [x, CAP.d + 0.16, CAP.z1], [x, CAP.d, CAP.z1]); }
    if (w.id === 'w_c_d' || w.id === 'w_c_gen') { const x = pts[0][0]; pts.splice(0, 1, [x, -CAP.d, CAP.z0], [x, -CAP.d - 0.1, HW]); }
    return { ...w, pts, gap: GAP * S3 };
  });
}

export function drawBench(P, V, S, st, p, sol, { zones }) {
  const M = S.M, k = V.k ?? 1, bip = !!sol.ac, gl = m3.is3dActive() && !S.snap;
  space3d(P, V, { origin: [0, 0, 0], up: 'z', step: S3 });
  if (gl) {
    const [x0, y0, x1, y1] = [-2.9, -1.55, 2.9, 1.55], sheet = [[x0, y0, 0], [x1, y0, 0], [x1, y1, 0], [x0, y1, 0]];
    m3.plane(sheet, { color: M.text, alpha: 0.045 * k }); m3.line([...sheet, sheet[0]], { color: M.muted, width: 1.2, alpha: 0.4 * k });
    const ws = wires3(sol);
    for (const w of ws) m3.tube(w.pts, { color: potColor(w.V, sol.emf, M, p.showPot, bip), widthPx: 4, alpha: k, fadeTail: false });
    for (const d of flowDots(ws, st, S.still)) m3.sphere(d.q, 0.036, { color: d.on ? hue(M, 'I') : M.muted, alpha: k, mesh: false, flat: true });
    for (const c of sol.components) BODY[c.type](M, S, c, k, { p, bip });
  }
  if (S.snap) return;

  const L = new Labels(P, M), at = (x, y, h) => V.S(P, ...to3D(x, y, h)), phone = P.cam.w <= 680, size = phone ? 12 : 16, o = { size, alpha: k };
  for (const c of sol.components) {
    if (c.type === 'resistor') for (const u of [-0.3, 0, 0.3]) L.block(...(c.orient === 'h' ? at(c.x + u, c.y) : at(c.x, c.y + u)), 14);
    else if (c.type === 'gen') L.block(...at(c.x, c.y, GEN_H / 2), 44, 36);
    else if (c.type === 'capacitor') L.block(...at(c.x, c.y, (CAP.z0 + CAP.z1) / 2), 46, 44);
  }
  for (const c of sol.components) {
    if (c.type === 'gen') {
      const [x, y0] = at(c.x - 0.3, c.y + 0.5, GEN_H), y = y0 + 6, two = c.ri > 1e-6;
      if (two) L.put(eq(M, 'R', 'r_i', `${tn(c.ri, 1)}\\ \\Omega`), x, y - 24, o);
      L.put(eq(M, 'E', c.ac ? '\\varepsilon_0' : '\\varepsilon', `${tn(c.emf, 1)}\\ \\mathrm{V}`), x, y - (two ? 46 : 24), o);
    } else if (c.type === 'resistor') {
      const r = eq(M, 'R', c.label, `${tn(c.R, 0)}\\ \\Omega`), v = eq(M, 'V', c.label === 'R' ? 'V_R' : c.label.replace('R', 'V'), `${tn(c.dV, 2)}\\ \\mathrm{V}`);
      if (c.orient === 'h') {
        const [x, y] = at(c.x, c.y);
        L.put(r, x, y - (phone ? 20 : 34), o); if (!phone) L.put(v, x, y + 36, { ...o, dir: [0, 1] });
      } else {
        const [, y] = at(c.x, c.y), x = Math.max(at(c.x, c.y + 0.5)[0], at(c.x, c.y - 0.5)[0]) + 0.13 * P.cam.scale - 14;
        L.put(r, x + 28, y - 11, { ...o, align: 'left', dir: [0, -1] }); L.put(v, x + 28, y + 12, { ...o, align: 'left', dir: [0, 1] });
      }
    } else if (c.type === 'capacitor') {
      const [x, y] = V.S(P, c.x * S3 - CAP.w, -CAP.d * 0.4, (CAP.z0 + CAP.z1) / 2), [ex, ey] = V.S(P, c.x * S3 + CAP.w, -CAP.d, (CAP.z0 + CAP.z1) / 2);
      L.put(eq(M, 'V', 'V_C', `${tn(c.VC, 2)}\\ \\mathrm{V}`), x - 20, y + 23, { ...o, align: 'right', dir: [0, 1] });
      if (!phone) L.put(eq(M, 'C', 'C', `${tn(c.C_F * 1e6, 0)}\\ \\mu\\mathrm{F}`), x - 20, y - 1, { ...o, align: 'right', dir: [0, -1] });
      const f = c.Qinf > 1e-12 ? Math.abs(c.q / c.Qinf) : 0;
      if (f > 0.04) L.put('\\vec E', ex + 12, ey, { ...o, align: 'left', dir: [0, 1], color: hue(M, 'F'), alpha: k * clamp(f * 3, 0, 1) });
    } else if (c.type === 'deviator') {
      const a = at(...c.cPos), b = at(...c.dPos);
      modeZone(zones, 'charge', L.put('\\text{Carica}', a[0], a[1] - 22, { ...o, color: c.mode === 'charge' ? M.text : M.muted }));
      modeZone(zones, 'discharge', L.put('\\text{Scarica}', b[0] - 14, b[1], { ...o, align: 'right', color: c.mode === 'discharge' ? M.text : M.muted }));
    } else if (c.type === 'switch') {
      const [x, y] = at(c.x, c.y, c.closed ? HW : HW + 0.3);
      if (c.orient === 'v') L.put(c.label, x + 16, y, { ...o, align: 'left', color: c.closed ? M.text : M.pos });
      else L.put(c.label, x, y - 20, { ...o, color: c.closed ? M.text : M.pos });
    }
  }
  for (const [x, y, ux, uy, sym, id] of CURRENTS[sol.scene]) {
    const s = Math.sign(sol[id]) * 0.12, [a, b] = at(x, y);
    if (s && gl) m3.arrow(to3D(x - ux * s, y - uy * s, HW + 0.01), to3D(x + ux * s, y + uy * s, HW + 0.01), { color: hue(M, 'I'), widthPx: 3, tipPx: 15, alpha: k });
    const src = eq(M, 'I', sym, uElec(sol[id], 'A', 1));
    if (ux) L.put(src, a, b + (phone ? 18 : 28), { ...o, dir: [0, 1] }); else L.put(src, a + 18, b + 4, { ...o, align: 'left', dir: [0, 1] });
  }
  if (p.showKirchhoff) for (const n of sol.kirchhoff.nodes) {
    const [x, y] = at(n.x, n.y);
    L.put(`\\text{${n.label}: }${paint(M, n.eq)}`, x, y + (n.side === 'above' ? -22 : 26), { ...o, dir: [0, n.side === 'above' ? -1 : 1] });
  }
}

const BODY = {
  gen(M, S, c, k) {
    const [x, y] = to3D(c.x, c.y), w = 0.36, d = 0.32, col = hue(M, 'E'), z = GEN_H + 0.006;
    for (const s of [1, -1]) m3.rod([x, y + s * d, HW], [x, y + s * 0.396, HW], 0.055, { color: flatFill(s > 0 ? M.pos : M.neg, M.dark), edge: s > 0 ? M.pos : M.neg, alpha: k, flat: true });
    m3.prism([[x - w, y - d], [x + w, y - d], [x + w, y + d], [x - w, y + d]], 0, GEN_H, { color: flatFill(col, M.dark), edge: col, alpha: k, flat: true });
    const u = 0.055, ln = (q, cl) => m3.line(q, { color: cl, width: 2.6, alpha: k });
    ln([[x - u, y + 0.21, z], [x + u, y + 0.21, z]], M.pos); ln([[x, y + 0.21 - u, z], [x, y + 0.21 + u, z]], M.pos);
    ln([[x - u, y - 0.21, z], [x + u, y - 0.21, z]], M.neg);
    if (c.ac) {
      const q = [];
      for (let i = 0; i <= 28; i++) q.push([x + (i / 14 - 1) * 0.2, y - d - 0.006, GEN_H / 2 + Math.sin(i / 14 * Math.PI) * 0.1]);
      ln(q, M.text);
    }
  },
  // Filo avvolto su un cilindro: più ohm, più spire. Il filo si scalda con la potenza dissipata.
  resistor(M, S, c, k) {
    const h = c.orient === 'h', q = (u, a, b) => (h ? to3D(c.x + u, c.y, HW) : to3D(c.x, c.y - u, HW)).map((v, i) => v + (i === 2 ? b : i === (h ? 1 : 0) ? a : 0));
    const col = wireHeat(M, c.P), r = 0.125, turns = Math.round(3 + 4.5 * Math.log10(Math.max(10, c.R) / 10)), pts = [];
    m3.tube([q(-0.72, 0, 0), q(-0.5, 0, 0)], { color: M.text, widthPx: 3, alpha: k, fadeTail: false }); m3.tube([q(0.5, 0, 0), q(0.72, 0, 0)], { color: M.text, widthPx: 3, alpha: k, fadeTail: false });
    m3.rod(q(-0.5, 0, 0), q(0.5, 0, 0), r, { color: neutral(M), edge: M.solidEdge, alpha: k, flat: true });
    for (let i = 0, n = turns * 22; i <= n; i++) { const a = i / 22 * 2 * Math.PI; pts.push(q(-0.4 + 0.8 * i / n, r * 1.06 * Math.cos(a), r * 1.06 * Math.sin(a))); }
    m3.tube(pts, { color: col, widthPx: 2.6, alpha: k, fadeTail: false });
  },
  capacitor(M, S, c, k) {
    const x = c.x * S3, f = c.Qinf > 1e-12 ? clamp(c.q / c.Qinf, -1, 1) : 0, a = Math.abs(f), a24 = Math.round(a * 24) / 24, up = f >= 0, { w, d, z0, z1, t } = CAP;
    for (const [z, plus] of [[z1, up], [z0, !up]]) {
      const col = mixHex(M.solidEdge, plus ? M.pos : M.neg, a24), top = z + t / 2 + 0.006;
      m3.prism([[x - w, -d], [x + w, -d], [x + w, d], [x - w, d]], z - t / 2, z + t / 2, { color: mixHex(neutral(M), flatFill(plus ? M.pos : M.neg, M.dark), a24), edge: col, alpha: k, flat: true });
      // Nove segni per armatura, uno alla volta mentre si carica.
      for (let i = 0; i < 9; i++) {
        const al = clamp(a * 9 - i, 0, 1), n = (i * 4) % 9, X = x + (n % 3 - 1) * 0.29, Y = ((n / 3 | 0) - 1) * 0.25, u = 0.05;
        if (al < 0.05) continue;
        m3.line([[X - u, Y, top], [X + u, Y, top]], { color: plus ? M.pos : M.neg, width: 2.4, alpha: k * al });
        if (plus) m3.line([[X, Y - u, top], [X, Y + u, top]], { color: M.pos, width: 2.4, alpha: k * al });
      }
    }
    if (a > 0.02) for (const X of [-0.36, -0.12, 0.12, 0.36]) for (const Y of [-0.32, 0.05]) {
      const hi = z1 - t / 2 - 0.02, lo = z0 + t / 2 + 0.02;
      m3.arrow([x + X, Y, up ? hi : lo], [x + X, Y, up ? lo : hi], { color: hue(M, 'F'), widthPx: 2.2, tipPx: 9, alpha: k * clamp(a, 0.1, 0.9), halo: false });
    }
  },
  switch(M, S, c, k) {
    const v = c.orient === 'v', a = v ? to3D(c.x, c.y0) : to3D(c.x0, c.y), b = v ? to3D(c.x, c.y1) : to3D(c.x1, c.y), l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const [o] = S.smooth('sw3:' + c.id, [c.closed ? 0 : 0.75], 0.08), cs = Math.cos(o);
    lever(M, a, [a[0] + (b[0] - a[0]) * cs, a[1] + (b[1] - a[1]) * cs, HW + l * Math.sin(o)], c.closed ? M.text : M.pos, k); post(M, a, true, k); post(M, b, c.closed, k);
  },
  deviator(M, S, c, k) {
    const o = to3D(...c.pivot), a = to3D(...c.cPos), b = to3D(...c.dPos);
    const tip = S.smooth('dev3:' + c.id, c.mode === 'charge' ? a : c.mode === 'discharge' ? b : [(a[0] + b[0]) / 2 - 0.08, (a[1] + b[1]) / 2, HW + 0.3], 0.08);
    lever(M, o, tip, M.text, k); post(M, o, true, k); post(M, a, c.mode === 'charge', k); post(M, b, c.mode === 'discharge', k);
  },
};
const post = (M, [x, y], on, k) => m3.rod([x, y, 0], [x, y, HW + 0.045], 0.05, { color: on ? mixHex(M.bg, M.text, 0.5) : neutral(M), edge: M.solidEdge, alpha: k, flat: true });
const lever = (M, a, b, col, k) => m3.rod([a[0], a[1], a[2] + 0.02], [b[0], b[1], b[2] + 0.02], 0.026, { color: col, edge: col, alpha: k, flat: true });

/* ================= Pannelli a destra: energia, potenza, fasori ================= */

// Spazio libero a destra del circuito, sotto le formule chiave e sopra i grafici.
function sideBox(P, sol, wMax) {
  const { cam } = P, pad = cam.padFn?.() ?? { top: 76, right: 24, bottom: 124, left: 24 }, [cx] = P.S(3.3, 0);
  const x0 = cx + (cam.w < 1100 ? 146 : 168), x1 = Math.min(cam.w - pad.right, x0 + wMax);
  let top = pad.top + 8, bot = P.S(0, -1.75)[1];
  for (const r of readUi()) if (r.x1 > x0 && r.x0 < x1 && r.y0 < cam.h * 0.6) top = Math.max(top, r.y1 + 14);
  if (sol.tau > 0) bot = Math.max(bot, Math.min(top + 170, cam.h - pad.bottom - 182));
  else bot = Math.max(bot, Math.min(top + 200, cam.h - pad.bottom - 20));
  return { x0, x1, w: x1 - x0, top, bot, h: bot - top };
}

export function drawSide(P, S, st, sol, kirchhoff) {
  if (P.cam.w <= 680) return;
  if (sol.ac) { if (!kirchhoff) phasors(P, S, st, sol); } else bars(P, S, st, sol);
}

// Due colonne alte uguali: a sinistra l'energia (o la potenza) fornita, a destra dove finisce.
function bars(P, S, st, sol) {
  const { ctx } = P, M = S.M, g = S.grow('energia', 0.6), B = sideBox(P, sol, 210), rc = sol.scene === 'rc';
  if (B.w < 150 || B.h < 80 || g < 0.02 || (rc && (st.U0 ?? 0) + st.Wgen < 1e-12)) return;
  const base = B.bot - 24, H = Math.min(base - B.top - 22, 190), bw = 30, xa = B.x0 + 46, xb = xa + 74, J = hue(M, 'J');
  let left, right, max;
  if (rc) {
    const U0 = st.U0 ?? 0;
    max = Math.max(1e-12, sol.rcMode === 'discharge' || U0 > 0 ? U0 + st.Wgen : 0, sol.rcMode === 'charge' && !(U0 > 0) ? sol.Qinf * sol.emf : 0, sol.UC + st.EJ);
    left = [['U_0', U0, hue(M, 'C')], ['W_{\\text{gen}}', st.Wgen, hue(M, 'E')]];
    right = [['U_C', sol.UC, hue(M, 'C')], ['E_J', st.EJ, J]];
  } else {
    max = Math.max(1e-12, sol.Pgen);
    left = [['P_{\\text{gen}}', sol.Pgen, hue(M, 'E')]];
    right = sol.powers.map(q => [q.label.replace(/^[Rr]/, 'P'), q.P, J]);
  }
  ctx.save(); ctx.globalAlpha = g;
  line2(ctx, [[xa - 10, base], [xb + bw + 10, base]], M.muted, 1.4);
  for (const [x, list, side] of [[xa, left, -1], [xb, right, 1]]) {
    let y = base, last = Infinity;
    for (const [name, v, col] of list) {
      const h = clamp(v / max, 0, 1) * H * g;
      if (h < 1) continue;
      ctx.fillStyle = flatFill(col, M.dark); ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.lineJoin = 'round';
      ctx.fillRect(x, y - h, bw, h); ctx.strokeRect(x + 1, y - h + 1, bw - 2, Math.max(0, h - 2));
      if (h > 9) { const ty = Math.min(y - h / 2, last - 19); last = ty; tex(P, side > 0 ? x + bw + 8 : x - 8, ty, `${name}`, { size: 15, color: col, halo: M.bg, align: side > 0 ? 'left' : 'right', alpha: g }); }
      y -= h;
    }
  }
  ctx.restore();
  const tot = rc ? uElec((st.U0 ?? 0) + st.Wgen, 'J', 1) : uElec(sol.Pgen, 'W', 1);
  tex(P, (xa + xb + bw) / 2, base + 17, `\\text{${rc ? 'energia' : 'potenza'}: }${tot}`, { size: 14.5, color: M.text, halo: M.bg, alpha: g });
}

// Fasori: ε₀, V_R e V_C ruotano insieme; le loro quote sono i valori istantanei (seno), come nei grafici.
function phasors(P, S, st, sol) {
  const { ctx } = P, M = S.M, g = S.grow('fasori', 0.7);
  // Dentro la maglia, dove c'è posto: a destra stanno le tre leggi da trascinare.
  const [x, y] = P.S(-1, -0.12), R = Math.min(76, 1.6 * P.cam.scale - 58);
  if (R < 34 || g < 0.02) return;
  const a = sol.omega * st.t, k = R / Math.max(1e-6, sol.emf);
  const tip = (m, ph) => [x + m * k * Math.cos(ph) * g, y - m * k * Math.sin(ph) * g];
  const e = tip(sol.emf, a), r = tip(sol.VRtot0, a + sol.phiI), c = tip(sol.VC0, a + sol.phiC);
  ctx.save();
  ctx.globalAlpha = 0.35; disc(ctx, x, y, R, null, M.muted, 1.2); line2(ctx, [[x - R - 8, y], [x + R + 8, y]], M.muted, 1);
  ctx.globalAlpha = 0.6; ctx.setLineDash([4, 4]); line2(ctx, [r, e], hue(M, 'V'), 1.6); line2(ctx, [c, e], hue(M, 'R'), 1.6); ctx.setLineDash([]);
  ctx.globalAlpha = 0.9; ctx.strokeStyle = M.text; ctx.lineWidth = 1.8; ctx.beginPath(); ctx.arc(x, y, R * 0.3, -a, -(a + sol.phiC), false); ctx.stroke();
  ctx.restore();
  for (const [q, col] of [[r, hue(M, 'R')], [c, hue(M, 'V')], [e, hue(M, 'E')]]) {
    const l = Math.hypot(q[0] - x, q[1] - y);
    if (l < 4) continue;
    const an = Math.atan2(q[1] - y, q[0] - x), h = Math.min(11, l * 0.45);
    ctx.save(); ctx.globalAlpha = g; ctx.lineCap = 'butt'; line2(ctx, [[x, y], [q[0] - Math.cos(an) * h * 0.8, q[1] - Math.sin(an) * h * 0.8]], col, 3);
    ctx.translate(...q); ctx.rotate(an); ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-h, -h * 0.45); ctx.lineTo(-h, h * 0.45); ctx.fill(); ctx.restore();
  }
  // Nomi oltre le punte, girati dalla parte libera: ε₀ si scosta dal fasore che gli è più vicino.
  const near = sol.phiI < -sol.phiC ? 1 : -1;
  for (const [q, src, col, turn] of [[e, '\\varepsilon_0', 'E', near * 0.16], [r, 'V_R', 'R', -0.16], [c, 'V_C', 'V', 0.16]]) {
    const l = Math.hypot(q[0] - x, q[1] - y), an = Math.atan2(q[1] - y, q[0] - x) + turn * Math.min(2, R / Math.max(20, l));
    if (l > 16) tex(P, x + (l + 14) * Math.cos(an), y + (l + 14) * Math.sin(an), src, { size: 15, color: hue(M, col), halo: M.bg, alpha: g });
  }
  tex(P, x, y + R + 37, `\\varphi_C=${tn(sol.phiC * 180 / Math.PI, 1)}°`, { size: 15, color: M.text, halo: M.bg, alpha: g });
}

/* ================= Legenda del potenziale ================= */

export function drawPotLegend(P, S, emf, bipolar) {
  const { ctx, cam } = P, M = S.M;
  if (cam.w <= 680) return;
  const pad = cam.padFn?.() ?? { left: 24 }, x = Math.max(pad.left + 26, P.S(-3.25, 0)[0] - 178), [, b] = P.S(0, -1.45);
  let t = P.S(0, 1.45)[1];
  for (const r of readUi()) if (r.x1 > x - 20 && r.x0 < x + 20 && r.y0 < cam.h * 0.5) t = Math.max(t, r.y1 + 26);
  if (b - t < 60) return;
  ctx.save();
  // A gradini, con gli stessi colori dei fili.
  const n = 24, h = (b - t) / n;
  for (let i = 0; i < n; i++) { const u = 1 - (i + 0.5) / n; ctx.fillStyle = potColor(bipolar ? (2 * u - 1) * emf : u * emf, emf, M, true, bipolar); ctx.fillRect(x - 3, t + i * h, 6, h + 0.6); }
  ctx.restore();
  tex(P, x, t - 13, `${bipolar ? '+' : ''}${tn(emf, 0)}\\ \\mathrm{V}`, { size: 14, color: M.text, halo: M.bg });
  tex(P, x, b + 15, `${bipolar ? `-${tn(emf, 0)}` : '0'}\\ \\mathrm{V}`, { size: 14, color: M.text, halo: M.bg });
}

/* ================= Grafici V(t) e I(t) ================= */

// La curva già percorsa è piena; tratteggiata quella che verrà, se non si tocca niente.
export function drawTraces(P, S, st, p, sol, is3d) {
  const { ctx, cam } = P, M = S.M, phone = cam.w <= 680;
  if (phone && has('insp-open')) return;
  const g = S.grow('grafici', 0.7), pad = cam.padFn?.() ?? { top: 76, right: 24, bottom: 124, left: 24 };
  if (g < 0.02) return;
  const ac = !!sol.ac, span = traceSpan(p), t0 = Math.max(0, st.t - span), bot = cam.h - pad.bottom - 20;
  let box;
  if (phone) {
    const l = pad.left + 32, r = cam.w - pad.right - 46, top = Math.max((is3d ? cam.h * 0.5 : P.S(0, -1.7)[1]) + 52, pad.top + 180), h = Math.min(is3d ? 62 : 82, (bot - top - 54) / 2);
    if (h < 46 || r - l < 100) return;
    box = [[l, r, bot - 2 * h - 54, bot - h - 54], [l, r, bot - h, bot]];
  } else {
    const free = cam.w - pad.left - pad.right - 100, gap = 124, w = Math.min(360, (free - gap) / 2), x = pad.left + 44 + Math.max(0, (free - 2 * w - gap) / 2);
    const top = Math.max(bot - 128, is3d ? 0 : P.S(0, -1.7)[1] + 62);
    if (w < 100 || bot - top < 60) return;
    box = [[x, x + w, top, bot], [x + w + gap, x + 2 * w + gap, top, bot]];
  }
  // Da qui in avanti, con i parametri di adesso.
  const off = ac && !sol.swMain, ahead = t => {
    const e = Math.exp(-(t - st.t) / Math.max(1e-9, sol.tau));
    if (off || sol.rcMode === 'open') return [sol.VC, 0];
    if (ac) {
      const C = sol.Qinf / sol.emf, q = u => rcAcSteadyQ(sol.emf, sol.Rtot, C, sol.freq, u), v = (q(t) + (sol.q - q(st.t)) * e) / C;
      return [v, (sol.emf * Math.sin(sol.omega * t) - v) / sol.Rtot];
    }
    const V8 = sol.rcMode === 'charge' ? sol.emf : 0;
    return [V8 + (sol.VC - V8) * e, sol.I * e];
  };
  const dashed = ([l, r], y, fn, col, from = st.t) => {
    const n = 160, q = [];
    for (let i = 0; i <= n; i++) { const t = from + (t0 + span - from) * i / n; q.push([l + (t - t0) / span * (r - l), y(fn(t))]); }
    if (q[n][0] - q[0][0] < 4) return;
    ctx.save(); ctx.globalAlpha = 0.6 * g; ctx.setLineDash([5, 5]); line2(ctx, q, col, 1.8); ctx.restore();
  };
  const [A, B] = box, vm = Math.max(1, sol.emf * 1.12), v0 = ac ? -vm : 0, yV = v => A[3] - (v - v0) / (vm - v0) * (A[3] - A[2]);
  // Prima la tensione del generatore, solo finché è collegato: è quella verso cui tende V_C.
  const vinCol = hue(M, 'E'), past = [[]];
  for (let i = st.trVin.length - 1; i >= 0; i--) {
    const [t, v] = st.trVin[i];
    if (t < t0) break;
    if (v === null) { if (past[0].length) past.unshift([]); } else past[0].push([A[0] + (t - t0) / span * (A[1] - A[0]), yV(v)]);
  }
  ctx.save(); ctx.globalAlpha = 0.9 * g; ctx.lineJoin = 'round'; for (const q of past) if (q.length > 1) line2(ctx, q, vinCol, 1.8); ctx.restore();
  if (ac || sol.rcMode === 'charge') dashed(A, yV, t => (ac ? sol.emf * Math.sin(sol.omega * t) : sol.emf), vinCol);
  dashed(A, yV, t => ahead(t)[0], hue(M, 'V'));
  chartTrace(P, st.trVC, st.t, { left: A[0], right: A[1], vy: yV, vmin: v0, vmax: vm, tSpan: span, color: hue(M, 'V'), grow: g, name: 'V_C', unit: 'V', nowV: sol.VC });
  if (ac) {
    // Il nome sta sopra l'ultima cresta che si vede per intero.
    const tp = (Math.floor((t0 + span * 0.96) * sol.freq - 0.25) + 0.25) / sol.freq;
    tex(P, A[0] + (tp - t0) / span * (A[1] - A[0]), yV(sol.emf) - 12, '\\varepsilon(t)', { size: 15, color: vinCol, halo: M.bg, alpha: g });
  } else if (sol.rcMode === 'charge') tex(P, A[1] + 8, yV(sol.emf), '\\varepsilon', { size: 15, color: vinCol, halo: M.bg, align: 'left', alpha: g });
  // Dopo τ manca ancora 1/e del salto: il 63% in carica, il 37% in scarica.
  const tT = (st.tMode ?? 0) + sol.tau;
  if (!ac && sol.rcMode !== 'open' && st.clean !== false && tT > t0 && tT < t0 + span) {
    const X = A[0] + (tT - t0) / span * (A[1] - A[0]), v = ahead(tT)[0], Y = yV(v);
    ctx.save(); ctx.globalAlpha = 0.8 * g; ctx.setLineDash([2, 4]); line2(ctx, [[X, yV(0)], [X, Y], [A[0], Y]], M.muted, 1.4); ctx.restore();
    disc(ctx, X, Y, 3.4, M.bg, M.text, 1.6);
    const full = Math.abs((sol.rcMode === 'charge' ? st.vMode ?? 0 : (st.vMode ?? sol.emf) - sol.emf)) < 0.02 * sol.emf;
    tex(P, X + 9, sol.rcMode === 'charge' ? Y + 13 : Y - 9, `t=\\tau${full ? sol.rcMode === 'charge' ? ':\\ 63\\%' : ':\\ 37\\%' : ''}`, { size: 14, color: M.text, halo: M.bg, align: 'left', alpha: g });
  }
  // Corrente: la scala mostra i valori negativi solo se ci sono.
  const top = Math.max(1, (ac ? sol.I0 : sol.emf / Math.max(1, sol.Req)) * 1150), neg = ac || sol.I < -1e-9 || st.trI.some(q => q[1] < -1e-6), pos = ac || sol.I > 1e-9 || !neg || st.trI.some(q => q[1] > 1e-6);
  const [hi, lo] = S.smooth('scalaI', [pos ? top : top * 0.12, neg ? -top : 0], 0.12), yI = v => B[3] - (v - lo) / (hi - lo) * (B[3] - B[2]);
  dashed(B, yI, t => ahead(t)[1] * 1000, hue(M, 'I'));
  chartTrace(P, st.trI, st.t, { left: B[0], right: B[1], vy: yI, vmin: lo, vmax: hi, tSpan: span, color: hue(M, 'I'), grow: g, name: 'I', unit: 'mA', nowV: sol.I * 1000 });
}
