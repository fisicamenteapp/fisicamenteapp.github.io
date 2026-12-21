// Potenziale elettrico: calcoli senza disegno. Lunghezze in metri, cariche in nC, potenziali in volt.
import { K } from '../core/electric.js';

export const KN = K * 1e-9;             // V·m per nC
const RMIN = 1e-4;

/* ---------------- Cariche puntiformi: elenco [{ q (nC), x, y }] ---------------- */

export const potPoints = (cs, x, y) => { let v = 0; for (const c of cs) v += KN * c.q / Math.max(Math.hypot(x - c.x, y - c.y), RMIN); return v; };
export function fieldPoints(cs, x, y) {
  let ex = 0, ey = 0;
  for (const c of cs) { const dx = x - c.x, dy = y - c.y, r = Math.max(Math.hypot(dx, dy), RMIN), f = KN * c.q / (r * r * r); ex += f * dx; ey += f * dy; }
  return [ex, ey];
}
// Somme dei moduli: servono a riconoscere V = 0 ed E = 0 rispetto ai contributi in gioco.
export function scaleAt(cs, x, y) {
  let v = 0, e = 0;
  for (const c of cs) { const r = Math.max(Math.hypot(x - c.x, y - c.y), RMIN), a = KN * Math.abs(c.q) / r; v += a; e += a / r; }
  return { v, e };
}
// Energia del sistema (J): una volta per coppia.
export function energy(cs) {
  let u = 0;
  for (let i = 0; i < cs.length; i++) for (let j = i + 1; j < cs.length; j++) u += KN * cs[i].q * cs[j].q * 1e-9 / Math.max(Math.hypot(cs[i].x - cs[j].x, cs[i].y - cs[j].y), RMIN);
  return u;
}

/* ---------------- Percorsi da A a B e lavoro ---------------- */

// Parabola che a metà passa per M.
export const pathAt = (A, M, B, t) => {
  const c = [2 * M[0] - (A[0] + B[0]) / 2, 2 * M[1] - (A[1] + B[1]) / 2], u = 1 - t;
  return [u * u * A[0] + 2 * u * t * c[0] + t * t * B[0], u * u * A[1] + 2 * u * t * c[1] + t * t * B[1]];
};
// Lavoro (J) della forza q0·E lungo una curva r(t), t ∈ [0, 1]: somma di F·Δs con il punto medio.
export function workAlong(field, r, q0, n = 600) {
  let L = 0, a = r(0);
  for (let i = 1; i <= n; i++) { const b = r(i / n), m = r((i - 0.5) / n), [ex, ey] = field(m[0], m[1]); L += ex * (b[0] - a[0]) + ey * (b[1] - a[1]); a = b; }
  return L * q0 * 1e-9;
}

/* ---------------- Condensatore piano ---------------- */
// Armature in x = ±d/2: quella a sinistra al potenziale U, quella a destra a 0. Bordi trascurati.
export const potCap = (U, d, x) => U * Math.min(1, Math.max(0, 0.5 - x / d));

/* ---------------- Sfera carica (centro nell'origine) ---------------- */

export function sphereAt(kind, Q, R, r) {
  const q = KN * Q;
  if (r >= R) return { V: q / r, E: q / (r * r) };
  return kind === 'cond' ? { V: q / R, E: 0 } : { V: q * (3 - r * r / (R * R)) / (2 * R), E: q * r / (R * R * R) };
}

/* ---------------- Griglia per le linee di livello ---------------- */

export function gridOf(fn, x0, x1, y0, y1, nx, ny, cap) {
  const xs = new Float32Array(nx), ys = new Float32Array(ny), z = new Float32Array(nx * ny);
  for (let i = 0; i < nx; i++) xs[i] = x0 + (x1 - x0) * i / (nx - 1);
  for (let j = 0; j < ny; j++) { ys[j] = y0 + (y1 - y0) * j / (ny - 1); for (let i = 0; i < nx; i++) z[j * nx + i] = Math.min(cap, Math.max(-cap, fn(xs[i], ys[j]))); }
  return { xs, ys, z, nx, ny };
}
