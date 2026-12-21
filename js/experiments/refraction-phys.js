// Riflessione e rifrazione: calcoli dei quattro casi, senza disegno. Angoli in radianti dalla normale.
import { snell, fresnel, refract, traceInside } from '../core/optics.js';

/* ---------------- Lastra a facce parallele ---------------- */
// Spostamento laterale s = d sin(i − r)/cos r; x = d tan r è dove il raggio esce. null in riflessione totale.
export function slab(n1, n2, i, d) {
  const S = snell(n1, n2, i);
  if (S.tir) return { ...S, x: null, shift: null, R: 1, T: 0 };
  const R = fresnel(n1, n2, i), c = Math.cos(S.r);
  // Con r = 90° (angolo limite esatto) il raggio corre lungo la faccia e non arriva alla seconda.
  if (c < 1e-7) return { ...S, x: null, shift: null, R, T: 0 };
  return { ...S, x: d * Math.tan(S.r), shift: d * Math.sin(i - S.r) / c, R, T: (1 - R) * (1 - R) };
}

/* ---------------- Prisma ---------------- */
// Prisma isoscele con il vertice in alto, lati lunghi L, angolo al vertice A. Il raggio entra nella faccia sinistra.
export function prismGeo(A, L) {
  const hw = L * Math.sin(A / 2), H = L * Math.cos(A / 2);
  const poly = [[0, H / 2], [hw, -H / 2], [-hw, -H / 2]];     // vertice, base a destra, base a sinistra
  const m = [-Math.cos(A / 2), Math.sin(A / 2)];              // normale uscente della faccia sinistra
  const f = 0.45, P = [-hw * f, H / 2 - H * f];               // punto d'ingresso, un po' sopra la metà
  return { poly, m, P, hw, H };
}
// Direzione del raggio incidente: i è contato dalla normale, dalla parte della base.
export function incomingDir(m, i) {
  const c = Math.cos(i), s = Math.sin(i), t = [-m[1], m[0]];  // t: lungo la faccia, verso la base
  return [-m[0] * c - t[0] * s, -m[1] * c - t[1] * s];
}
// Relazioni angolari di una lunghezza d'onda: r₁, r₂ = A − r₁, e, δ = i + e − A. tir: 1 o 2 = faccia che riflette tutto.
export function prismAngles(n0, n, A, i) {
  const a = snell(n0, n, i);
  if (a.tir) return { r1: null, r2: null, e: null, dev: null, tir: 1 };
  const r2 = A - a.r, b = snell(n, n0, Math.abs(r2));
  if (b.tir) return { r1: a.r, r2, e: null, dev: null, tir: 2 };
  const e = Math.sign(r2) * b.r;
  return { r1: a.r, r2, e, dev: i + e - A, tir: 0 };
}
// Deviazione minima: cammino simmetrico, sin i = (n/n₀) sin(A/2). null se il raggio simmetrico non può uscire.
export function minDev(n0, n, A) {
  const s = n / n0 * Math.sin(A / 2);
  if (s > 1) return null;
  const i = Math.asin(s);
  return { i, dev: 2 * i - A };
}
// Cammino completo nel prisma (con i rimbalzi totali e l'eventuale uscita dalla base).
export function prismPath(G, n0, n, i) {
  const d = incomingDir(G.m, i), R = fresnel(n0, n, i), q = refract(d, G.m, n0, n);
  if (!q || R >= 1) return { d, R: 1, path: null, out: null, hits: [], I: 0 };
  return { d, R, ...traceInside(G.poly, n, n0, G.P, q, 2, 1 - R) };
}

/* ---------------- Profondità apparente ---------------- */
// Oggetto a profondità h sotto il punto (0, 0), nel mezzo n1; occhio in (xe, ye) nel mezzo n2.
// Il punto di uscita x risolve n1 sin θ₁ = n2 sin θ₂: la differenza è monotona in x, quindi la bisezione è sicura.
export function depth(n1, n2, h, xe, ye) {
  const f = x => n1 * x / Math.hypot(x, h) - n2 * (xe - x) / Math.hypot(xe - x, ye);
  let a = Math.min(0, xe), b = Math.max(0, xe);
  for (let k = 0; k < 60; k++) { const m = (a + b) / 2; if (f(m) > 0) b = m; else a = m; }
  const x = (a + b) / 2, t1 = Math.atan2(x, h), t2 = Math.atan2(xe - x, ye), k = n2 / n1;
  // Immagine esatta di un pennello sottile nel piano d'incidenza: h' = h (n2/n1)(cos θ₂/cos θ₁)³.
  const hOb = h * k * (Math.cos(t2) / Math.cos(t1)) ** 3;
  return { x, t1, t2, h0: h * k, hOb, xi: x - hOb * Math.tan(t2) };
}

/* ---------------- Fermat ---------------- */
// Cammino ottico (in metri) da (0, a) a (D, −b) passando per (x, 0), e punto che lo rende minimo.
export const optPath = (n1, n2, a, b, D, x) => n1 * Math.hypot(a, x) + n2 * Math.hypot(b, D - x);
export const fermatX = (n1, n2, a, b, D) => depth(n1, n2, a, D, b).x;
