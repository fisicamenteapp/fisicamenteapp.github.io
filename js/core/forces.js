// Vettori onesti: tutte le forze di una scena nella stessa scala, proporzionale (forza doppia, freccia doppia).
// La scala cambia a scatti 1-2-5 quando la più intensa uscirebbe dallo spazio o diventerebbe troppo corta, e una tacca
// disegnata dice quanti newton vale: due frecce si confrontano a occhio e si sommano testa-coda.
//   const kf = forceScale(S, [P, N, f]);   // px per newton, già animata
//   scaleBar(P, kf);                       // tacca con il suo valore, in basso a destra
import { tex } from './manim.js';
import { uq } from './units.js';

const TICK = 56, TICKS = 2.6, LOW = 0.95;   // px della tacca; lunghezza massima e minima della freccia più lunga, in tacche

export const nice125 = x => { const e = 10 ** Math.floor(Math.log10(x)), m = x / e; return (m <= 1.0001 ? 1 : m <= 2.0001 ? 2 : m <= 5.0001 ? 5 : 10) * e; };

export function forceScale(S, mags, { key = 'forces', ticks = TICKS } = {}) {
  const top = Math.max(1e-6, ...mags.map(Math.abs)), st = (S.fscale ??= {});
  let u = S.snap ? null : st[key];
  if (!u || top > ticks * u || top < LOW * u) u = nice125(top / ticks);
  if (!S.snap) st[key] = u;
  const [l] = S.smooth('scale:' + key, [Math.log(TICK / u)], 0.14);
  return { k: Math.exp(l), u };
}

export function scaleBar(P, { k, u }, { right = 28, y = null, alpha = 1 } = {}) {
  const M = P.M, ctx = P.ctx, w = u * k, x1 = P.cam.w - Math.max(right, P.cam.padFn?.().right ?? 0), b = y ?? P.cam.h - (P.cam.w <= 680 ? 122 : 74), x0 = x1 - w;
  ctx.save();
  ctx.globalAlpha = alpha; ctx.strokeStyle = M.text; ctx.lineWidth = 1.6; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x0, b); ctx.lineTo(x1, b);
  for (const x of [x0, x1]) { ctx.moveTo(x, b - 5); ctx.lineTo(x, b + 5); }
  ctx.stroke(); ctx.restore();
  const room = x0 - 10 > 165;   // a sinistra non c'è posto per la scritta intera: resta il valore
  tex(P, x0 - 10, b + 5, `${room ? '\\text{scala delle forze}\\quad ' : ''}${uq('N', u, u < 1 ? 1 : 0)}`, { size: 14, color: M.muted, align: 'right', halo: M.bg, alpha });
}
