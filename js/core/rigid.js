// Corpo rigido: figure condivise.
//   barGroup: barre verticali a confronto, con il livello di partenza segnato (I e ω si scambiano, L resta);
//   roundBody: disco, cerchio pieno o anello visti di lato, piatti, con il raggio che gira.
import { tex, flatFill, FLAT_W } from './manim.js';

// cols: [{ tex, v, v0, col, gap }]: altezza v (0…1), livello di partenza v0 tratteggiato, gap = spazio in più prima della colonna.
export function barGroup(P, S, cols, { x, y, w, h }) {
  const M = S.M, { ctx } = P, g = S.grow('bars', 0.8), n = cols.length, extra = cols.reduce((a, c) => a + (c.gap ?? 0), 0), step = (w - extra) / n, bw = Math.min(30, step * 0.6);
  if (g <= 0.01) return;
  let cx = x + step / 2;
  ctx.save(); ctx.lineCap = 'round';
  for (const c of cols) {
    cx += c.gap ?? 0;
    const H = Math.max(2, h * Math.min(1, c.v)) * g;
    ctx.globalAlpha = g; ctx.fillStyle = flatFill(c.col, M.dark); ctx.strokeStyle = c.col; ctx.lineWidth = FLAT_W; ctx.setLineDash([]);
    ctx.beginPath(); ctx.rect(cx - bw / 2, y + h - H, bw, H); ctx.fill(); ctx.stroke();
    if (c.v0 != null) {
      const Y = y + h - h * Math.min(1, c.v0);
      ctx.globalAlpha = 0.7 * g; ctx.strokeStyle = M.text; ctx.lineWidth = 1.4; ctx.setLineDash([3, 4]);
      ctx.beginPath(); ctx.moveTo(cx - bw / 2 - 6, Y); ctx.lineTo(cx + bw / 2 + 6, Y); ctx.stroke();
    }
    c.x = cx; cx += step;
  }
  ctx.setLineDash([]); ctx.globalAlpha = 0.8 * g; ctx.strokeStyle = M.text; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.moveTo(x - 4, y + h); ctx.lineTo(x + w + 4, y + h); ctx.stroke(); ctx.restore();
  for (const c of cols) tex(P, c.x, y + h + 17, c.tex, { size: 17, color: c.col, halo: M.bg, alpha: g });
}

// kind: 'full' (cilindro), 'ball' (sfera: con l'equatore che gira), 'ring' (anello). a, b, R in px; spin in rad.
export function roundBody(P, M, a, b, R, kind, col, spin, alpha = 1) {
  const { ctx } = P, c = Math.cos(spin), s = Math.sin(spin), ri = kind === 'ring' ? 0.8 : 0;
  ctx.save(); ctx.globalAlpha = alpha; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(a, b, R - FLAT_W / 2, 0, 2 * Math.PI);
  if (ri) ctx.arc(a, b, R * ri, 0, 2 * Math.PI, true);
  ctx.fillStyle = ri ? col : flatFill(col, M.dark); ctx.fill('evenodd');
  ctx.strokeStyle = col; ctx.lineWidth = FLAT_W; ctx.beginPath(); ctx.arc(a, b, R - FLAT_W / 2, 0, 2 * Math.PI); ctx.stroke();
  ctx.lineWidth = 1.5; ctx.globalAlpha = 0.75 * alpha;
  if (kind === 'ball') { ctx.beginPath(); ctx.ellipse(a, b, R * 0.92, R * 0.3, -spin, 0, 2 * Math.PI); ctx.stroke(); }
  else for (const k of ri ? [0, 1, 2, 3] : [0, 1]) {
    const t = spin + k * Math.PI / 2, u = Math.cos(t), v = -Math.sin(t);
    ctx.globalAlpha = (ri ? 0.35 : 0.6) * alpha; ctx.beginPath(); ctx.moveTo(a, b); ctx.lineTo(a + u * R * 0.94, b + v * R * 0.94);
    if (!ri) { ctx.moveTo(a, b); ctx.lineTo(a - u * R * 0.94, b - v * R * 0.94); }
    ctx.stroke();
  }
  // Punto sul bordo: è lui che disegna la cicloide.
  ctx.globalAlpha = alpha; ctx.fillStyle = M.text; ctx.beginPath(); ctx.arc(a + c * R, b - s * R, 3.6, 0, 7); ctx.fill();
  ctx.restore();
}
