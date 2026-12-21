// Lenti e specchi: calcoli senza disegno. Lunghezze in metri, asse ottico y = 0, luce da sinistra.
// Si lavora con le vergenze (V = 1/f) e le curvature (c = 1/R): passano per zero senza salti da convergente a divergente.
import { refract } from '../core/optics.js';

const FAR = 1e-7;   // vergenza (1/m) sotto cui l'immagine è all'infinito
const inv = v => (Math.abs(v) < FAR ? Infinity : 1 / v);

/* ---------------- Lente sottile e specchio (stessa equazione) ---------------- */
// 1/p + 1/q = V. q > 0: immagine reale. G = h'/h = −q/p (null se l'immagine è all'infinito).
export function conj(V, so, h = 1) {
  const q = inv(V - 1 / so);
  return { q, G: Number.isFinite(q) ? -q / so : null, hi: Number.isFinite(q) ? -q / so * h : null };
}
// I tre raggi principali dalla punta dell'oggetto: quota y sulla lente e pendenza in uscita.
// Il raggio per il fuoco manca (y = null) quando l'oggetto sta nel piano focale.
export function principal(V, so, h) {
  const k = 1 - so * V;                       // = (f − p)/f
  const yF = Math.abs(k) < 1e-9 ? null : h / k;
  return [
    { id: 'par', y: h, out: -h * V },
    { id: 'cen', y: 0, out: -h / so },
    { id: 'foc', y: yF, out: 0 },
  ];
}

/* ---------------- Due lenti sottili ---------------- */
// so = Infinity: oggetto lontano, raggi paralleli con pendenza −ta. Un raggio è fissato dalla quota y sulla prima lente.
export function twoLenses(V1, V2, d, so, h, ta) {
  const far = !Number.isFinite(so), s0 = far ? -ta : -h / so;    // pendenza del raggio per il centro della prima lente
  const ds = (far ? 0 : 1 / so) - V1, A = 1 + d * ds, Cc = ds - A * V2, B = s0 * d, e0 = s0 - B * V2;
  const q1 = -inv(ds), q2 = Math.abs(Cc) < FAR ? Infinity : -A / Cc, fin = Number.isFinite;
  return {
    s0, q1, h1: fin(q1) ? s0 * q1 : null, p2: d - q1, q2, h2: fin(q2) ? B + e0 * q2 : null, e0,
    ray: y => { const s = far ? s0 : (y - h) / so, s1 = s - y * V1, y2 = y + s1 * d; return { y, s, s1, y2, s2: s1 - y2 * V2 }; },
    // Quote sulla prima lente dei raggi che entrano anche nella seconda (null: nessuno).
    span(H1, H2) {
      let a = -H1, b = H1;
      if (Math.abs(A) < 1e-9) return Math.abs(B) <= H2 ? [a, b] : null;
      const u = (-H2 - B) / A, v = (H2 - B) / A;
      a = Math.max(a, Math.min(u, v)); b = Math.min(b, Math.max(u, v));
      return b - a > 1e-5 ? [a, b] : null;
    },
  };
}

/* ---------------- Costruttore di lenti ---------------- */
// Curvature con segno: c > 0 se il centro sta a destra. Biconvessa: c1 > 0, c2 < 0.
export const makerV = (n, n0, c1, c2) => (n / n0 - 1) * (c1 - c2);
const sag = (c, y) => c * y * y / (1 + Math.sqrt(1 - c * c * y * y));
// Lente vera di semiapertura a: il punto più sottile (centro o bordo) è spesso e.
export function lensShape(c1, c2, a, e = 0.004) {
  const tc = e + Math.max(0, sag(c1, a) - sag(c2, a));
  const x1 = y => -tc / 2 + sag(c1, y), x2 = y => tc / 2 + sag(c2, y), L = [], R = [];
  for (let k = -24; k <= 24; k++) { const y = a * k / 24; L.push([x1(y), y]); R.unshift([x2(y), y]); }
  return { tc, x1, x2, poly: [...L, ...R], left: L, right: R };
}
// Punto in cui o + t·d incontra la superficie di vertice xv e curvatura c (Newton), con la normale.
function hit(xv, c, o, d) {
  let t = (xv - o[0]) / d[0];
  for (let k = 0; k < 12; k++) {
    const y = o[1] + t * d[1], w = Math.sqrt(Math.max(1e-6, 1 - c * c * y * y));
    t -= (o[0] + t * d[0] - xv - sag(c, y)) / (d[0] - c * y / w * d[1]);
  }
  const y = o[1] + t * d[1], g = c * y / Math.sqrt(Math.max(1e-6, 1 - c * c * y * y)), L = Math.hypot(1, g);
  return { p: [o[0] + t * d[0], y], m: [1 / L, -g / L] };
}
// Raggio parallelo all'asse alla quota y0 attraverso la lente vera: due rifrazioni esatte con Snell.
export function traceLens(c1, c2, tc, n, n0, y0) {
  const a = hit(-tc / 2, c1, [-1, y0], [1, 0]), d1 = refract([1, 0], a.m, n0, n);
  if (!d1) return { a: a.p, b: null, d: null };
  const b = hit(tc / 2, c2, a.p, d1), d2 = refract(d1, b.m, n, n0);
  return { a: a.p, b: b.p, d: d2 };
}
// Ascissa in cui il raggio di quota y0 taglia l'asse (Infinity se esce parallelo). y0 piccolo: fuoco parassiale della lente vera.
export function crossX(c1, c2, tc, n, n0, y0) {
  const r = traceLens(c1, c2, tc, n, n0, y0);
  if (!r.d) return null;
  return Math.abs(r.d[1]) < 1e-12 ? Infinity : r.b[0] - r.b[1] * r.d[0] / r.d[1];
}
