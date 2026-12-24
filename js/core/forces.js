// Vettori onesti: tutte le forze di una scena nella stessa scala, proporzionale (forza doppia, freccia doppia).
// La scala cambia a scatti 1-2-5 quando la più intensa uscirebbe dallo spazio o diventerebbe troppo corta, e una tacca
// disegnata dice quanti newton vale: due frecce si confrontano a occhio e si sommano testa-coda.
//   const kf = forceScale(S, [P, N, f]);   // px per newton, già animata
//   scaleBar(P, kf);                       // tacca con il suo valore, in basso a destra
import { tex, arrowS } from './manim.js';
import { uq } from './units.js';

const TICK = 56, TICKS = 2.6, LOW = 0.95;   // px della tacca; lunghezza massima e minima della freccia più lunga, in tacche

export const nice125 = x => { const e = 10 ** Math.floor(Math.log10(x)), m = x / e; return (m <= 1.0001 ? 1 : m <= 2.0001 ? 2 : m <= 5.0001 ? 5 : 10) * e; };

export function forceScale(S, mags, { key = 'forces' } = {}) {
  const top = Math.max(1e-6, ...mags.map(Math.abs)), st = (S.fscale ??= {});
  let u = S.snap ? null : st[key];
  if (!u || top > TICKS * u || top < LOW * u) u = nice125(top / TICKS);
  if (!S.snap) st[key] = u;
  const [l] = S.smooth('scale:' + key, [Math.log(TICK / u)], 0.14);
  return { k: Math.exp(l), u };
}

export function scaleBar(P, { k, u }, { right = 28, y = null, alpha = 1 } = {}) {
  const M = P.M, ctx = P.ctx, w = u * k, x1 = P.cam.w - Math.max(right, P.cam.padFn?.().right ?? 0), b = y ?? P.cam.h - 74, x0 = x1 - w;
  ctx.save();
  ctx.globalAlpha = alpha; ctx.strokeStyle = M.text; ctx.lineWidth = 1.6; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x0, b); ctx.lineTo(x1, b);
  for (const x of [x0, x1]) { ctx.moveTo(x, b - 5); ctx.lineTo(x, b + 5); }
  ctx.stroke(); ctx.restore();
  tex(P, x0 - 10, b + 5, `\\text{scala delle forze}\\quad ${uq('N', u, u < 1 ? 1 : 0)}`, { size: 14, color: M.muted, align: 'right', halo: M.bg, alpha });
}

// Forze messe in fila, coda su punta, con la risultante che va dall'inizio alla fine: se la catena si chiude, la somma è zero.
// forces: [{ fx, fy, color }] con colori già risolti; ctx in px CSS.
export function drawChain(ctx, w, h, forces, sumColor, M, focus = null) {
  ctx.clearRect(0, 0, w, h);
  const pts = [[0, 0]];
  for (const f of forces) { const q = pts.at(-1); pts.push([q[0] + f.fx, q[1] + f.fy]); }
  const xs = pts.map(q => q[0]), ys = pts.map(q => q[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const pad = 14, k = Math.min((w - 2 * pad) / Math.max(1e-6, x1 - x0), (h - 2 * pad) / Math.max(1e-6, y1 - y0));
  const S = q => [w / 2 + (q[0] - (x0 + x1) / 2) * k, h / 2 - (q[1] - (y0 + y1) / 2) * k];
  forces.forEach((f, i) => arrowS(ctx, ...S(pts[i]), ...S(pts[i + 1]), f.color, { width: 2.4, tip: 10, glow: false, alpha: focus && focus !== f.key ? 0.3 : 1 }));
  const a = S(pts[0]), b = S(pts.at(-1)), len = Math.hypot(a[0] - b[0], a[1] - b[1]);
  if (len > 3) arrowS(ctx, ...a, ...b, sumColor, { width: 3.4, tip: 11, glow: false });
  else { ctx.beginPath(); ctx.arc(...a, 3.5, 0, 7); ctx.fillStyle = M.text; ctx.fill(); }
}
