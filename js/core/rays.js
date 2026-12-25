// Disegno dei raggi luminosi alla Manim, riutilizzabile dagli esperimenti di ottica geometrica (rifrazione, lenti).
// I calcoli stanno in optics.js; qui si disegna soltanto. Punti in coordinate mondo, spessori in px.
import { glowStroke, tex, texBox, mixHex } from './manim.js';
import { angleMark, rate01 } from './annot.js';
import { MANIM } from './anim.js';

// Intensità I ∈ [0, 1] → opacità: compressa (un riflesso del 4% resta visibile) ma continua, con 0 → invisibile.
export const rayAlpha = I => (I > 0 ? Math.min(1, I ** 0.35) : 0);

const along = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

// Un tratto di raggio da a a b, con la punta di freccia a frazione `tip` (null: senza). grow lo disegna dalla coda.
// casing: colore di un bordo sottile, per la luce bianca sulla carta.
export function ray(P, a, b, { color, I = 1, width = 3, tip = 0.55, grow = 1, dash = null, casing = null, glow = true } = {}) {
  if (P.beams) { P.beams.push({ a, b, color, I, width, tip, grow, casing, glow }); return; }   // vista 3D: li disegna optics3d.js
  const al = rayAlpha(I);
  if (al < 0.01 || grow <= 0.002) return;
  const M = P.M, e = along(a, b, grow), pa = P.S(...a), pb = P.S(...e), w = width * (0.55 + 0.45 * al);
  if (casing) glowStroke(P.ctx, [pa, pb], casing, { width: w + 2.4, alpha: al, dark: false, dash });
  glowStroke(P.ctx, [pa, pb], color, { width: w, alpha: al, dark: M.dark && glow, dash });
  if (tip == null || grow < tip) return;
  const [x, y] = P.S(...along(a, b, tip)), L = Math.hypot(pb[0] - pa[0], pb[1] - pa[1]);
  if (L < 26) return;
  const ux = (pb[0] - pa[0]) / L, uy = (pb[1] - pa[1]) / L, h = 6 + 2.2 * w, k = h * 0.42, { ctx } = P;
  ctx.save();
  ctx.globalAlpha = al; ctx.fillStyle = color;
  ctx.beginPath(); ctx.moveTo(x + ux * h / 2, y + uy * h / 2);
  ctx.lineTo(x - ux * h / 2 - uy * k, y - uy * h / 2 + ux * k); ctx.lineTo(x - ux * h * 0.3, y - uy * h * 0.3);
  ctx.lineTo(x - ux * h / 2 + uy * k, y - uy * h / 2 - ux * k); ctx.closePath();
  if (casing) { ctx.strokeStyle = casing; ctx.lineWidth = 2; ctx.stroke(); }
  ctx.fill();
  ctx.restore();
}

// Riempimento di un mezzo trasparente: tanto più carico quanto più grande è l'indice.
export function medium(P, pts, n) {
  const k = Math.min(1, Math.max(0, (n - 1) / 1.5));
  if (k > 0) P.poly(pts, { fill: P.M.neg, alpha: (P.M.dark ? 0.05 : 0.06) + 0.22 * k });
}

// Normale alla superficie nel punto p (versore m): tratteggio lungo len px per parte.
export function normalLine(P, p, m, len = 90, alpha = 0.8) {
  const k = len / P.cam.scale;
  P.line([[p[0] - m[0] * k, p[1] - m[1] * k], [p[0] + m[0] * k, p[1] + m[1] * k]], { color: 'muted', width: 1.4, dash: [6, 5], alpha });
}

// Angolo tra una normale verticale e un raggio, con la sua etichetta. sy = ±1: sopra o sotto; sx = ±1: destra o sinistra.
// L'etichetta sta dentro l'angolo se ci entra, altrimenti subito fuori dal raggio.
// place: 'out' la mette comunque oltre il raggio, 'other' dall'altra parte della normale.
export function rayAngle(P, p, sx, sy, ang, r, label, { color, grow = 1, alpha = 1, size = 16, place = null } = {}) {
  const a0 = sy * Math.PI / 2, a1 = a0 - sx * sy * ang, t = Math.tan(Math.min(ang, 1.5)), al = alpha * rate01(grow);
  if (ang > 0.004) angleMark(P, ...p, r, a0, a1, null, { color, grow, alpha });
  if (!label) return;
  const B = texBox(P, label, size), hh = (B.bot - B.top) / 2, [ox, oy] = P.S(...p);
  let y = Math.max(r + 8 + hh, (B.w + 22) / t + hh), x = Math.min(y * t / 2, B.w / 2 + 12);
  if (place === 'other') { x = -B.w / 2 - 10; y = r; }
  else if (y > 150 || place === 'out') { y = r * 0.8; x = (y + hh) * t + 12 + B.w / 2; }
  else if (y * t > B.w + 30) x = B.w / 2 + 11;
  tex(P, ox + sx * x, oy - sy * y - (B.top + B.bot) / 2, label, { size, color, halo: P.M.bg, alpha: al });
}

// Piccolo grafico sulla scena, in px: y = f(x) con il punto attuale e righe di riferimento.
//   curves: [{ f, color }]  (f può restituire null: la curva si interrompe) · marks: [{ x, label, color }]
//   cur: ascissa attuale · xLab, yLab: etichette degli assi · x0/x1, y0/y1: intervalli
export function miniPlot(P, { left, top, w, h, x0, x1, y0, y1, curves, cur = null, marks = [], xLab, yLab, grow = 1 }) {
  const M = P.M, { ctx } = P, X = x => left + w * (x - x0) / (x1 - x0), Y = y => top + h - h * (y - y0) / (y1 - y0);
  ctx.save();
  ctx.globalAlpha = 0.78 * grow; ctx.fillStyle = M.bg;
  ctx.beginPath(); ctx.roundRect ? ctx.roundRect(left - 14, top - 30, w + 34, h + 62, 10) : ctx.rect(left - 14, top - 30, w + 34, h + 62); ctx.fill();
  ctx.globalAlpha = 0.9 * grow; ctx.strokeStyle = M.muted; ctx.lineWidth = 1.4; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(left, top - 6); ctx.lineTo(left, top + h); ctx.lineTo(left + w + 6, top + h); ctx.stroke();
  ctx.restore();
  for (const m of marks) {
    ctx.save(); ctx.globalAlpha = 0.85 * grow; ctx.strokeStyle = m.color ?? M.muted; ctx.lineWidth = 1.3; ctx.setLineDash([4, 4]);
    ctx.beginPath(); ctx.moveTo(X(m.x), top); ctx.lineTo(X(m.x), top + h); ctx.stroke(); ctx.restore();
    if (m.label) tex(P, X(m.x), top + h + 15, m.label, { size: 12, color: m.color ?? M.muted, halo: M.bg, alpha: grow });
  }
  for (const c of curves) {
    let run = [];
    const flush = () => { if (run.length > 1) glowStroke(ctx, run, c.color, { width: 2.2, alpha: grow, dark: M.dark }); run = []; };
    for (let k = 0; k <= 180 * grow; k++) {
      const x = x0 + (x1 - x0) * k / 180, v = c.f(x);
      if (v == null || v < y0 - 1e-9 || v > y1 + 1e-9) flush(); else run.push([X(x), Y(v)]);
    }
    flush();
    const v = cur == null ? null : c.f(cur);
    if (v != null && v >= y0 && v <= y1) {
      ctx.save(); ctx.globalAlpha = grow; ctx.fillStyle = c.color; ctx.strokeStyle = M.bg; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(X(cur), Y(v), 5.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); ctx.restore();
    }
  }
  if (yLab) tex(P, left - 6, top - 18, yLab, { size: 13, color: M.text, align: 'left', halo: M.bg, alpha: grow });
  if (xLab) tex(P, left + w + 14, top + h - 13, xLab, { size: 13, color: M.text, align: 'right', halo: M.bg, alpha: grow });
}

/* ---------------- Colori dello spettro ---------------- */

const SPEC = [[400, '#8a5cf0'], [450, '#4a6cf5'], [490, '#2fc0e0'], [530, '#4fc65a'], [589, '#f2d22e'], [615, '#f59a35'], [660, '#ee4b3c']];
// Colore indicativo di una lunghezza d'onda (nm); sulla carta le tinte chiare si scuriscono un poco.
export function spectral(lam, dark) {
  let k = 0;
  while (k < SPEC.length - 2 && lam > SPEC[k + 1][0]) k++;
  const [l0, c0] = SPEC[k], [l1, c1] = SPEC[k + 1], c = mixHex(c0, c1, Math.min(1, Math.max(0, (lam - l0) / (l1 - l0))));
  return dark ? c : mixHex(c, '#3a2c10', 0.2);
}
export const WHITE = MANIM.white ?? '#ffffff';
