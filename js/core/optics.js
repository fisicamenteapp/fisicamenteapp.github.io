// Ottica geometrica: calcoli puri (nessun disegno), riutilizzabili da rifrazione e lenti.
// Angoli in radianti misurati dalla normale; vettori [x, y] in coordinate mondo con y verso l'alto.
export const EPS_N = 1e-9;

// Materiali: indice alla riga gialla del sodio (589 nm) e numero di Abbe V (quanto poco disperdono).
export const MATERIALS = {
  air: { label: 'aria', n: 1, V: 60 },
  water: { label: 'acqua', n: 1.33, V: 55.7 },
  glass: { label: 'vetro', n: 1.52, V: 64 },
  diamond: { label: 'diamante', n: 2.42, V: 55.3 },
};
export const materialOf = n => Object.keys(MATERIALS).find(k => Math.abs(MATERIALS[k].n - n) < 0.0005) ?? 'custom';

// Seno e coseno senza residui a 90°, così l'incidenza radente è trattata in modo esatto.
const cosA = t => { const c = Math.cos(t); return c < 1e-12 ? 0 : c; };

// Snell: r = angolo di rifrazione, oppure null in riflessione totale; crit = angolo limite (solo se n1 > n2).
export function snell(n1, n2, i) {
  const s = n1 * Math.sin(i) / n2, crit = n1 > n2 + EPS_N ? Math.asin(n2 / n1) : null;
  const tir = s > 1 + 1e-12;
  return { s, tir, crit, r: tir ? null : Math.asin(Math.min(1, s)) };
}

// Riflettanza di Fresnel per luce non polarizzata: media delle polarizzazioni s e p. T = 1 − R (nessun assorbimento).
// Continua: vale 1 all'angolo limite e a 90°. Con indici uguali non c'è interfaccia: R = 0.
export function fresnel(n1, n2, i) {
  if (Math.abs(n1 - n2) < EPS_N) return 0;
  const { r } = snell(n1, n2, i);
  if (r == null) return 1;
  const c1 = cosA(i), c2 = cosA(r);
  if (c1 === 0 || c2 === 0) return 1;
  const rs = (n1 * c1 - n2 * c2) / (n1 * c1 + n2 * c2), rp = (n2 * c1 - n1 * c2) / (n2 * c1 + n1 * c2);
  return (rs * rs + rp * rp) / 2;
}

// Dispersione: legge di Cauchy n(λ) = A + B/λ², con B ricavato dal numero di Abbe e λ in nm.
// k amplifica la differenza rispetto al giallo di riferimento (k = 1: materiale reale).
export const LD = 589.3, LF = 486.1, LC = 656.3;
const inv2 = l => 1e6 / (l * l);                      // 1/λ² in µm⁻²
export const cauchyB = (nD, V) => (nD - 1) / V / (inv2(LF) - inv2(LC));
export const cauchy = (nD, V, lam, k = 1) => nD + k * cauchyB(nD, V) * (inv2(lam) - inv2(LD));

/* ---------------- Raggi come vettori ---------------- */

const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
export const reflect = (d, m) => { const k = 2 * dot(d, m); return [d[0] - k * m[0], d[1] - k * m[1]]; };
// Direzione rifratta del versore d sulla superficie di normale m (verso qualsiasi); null in riflessione totale.
export function refract(d, m, n1, n2) {
  let c = -dot(d, m);
  if (c < 0) { m = [-m[0], -m[1]]; c = -c; }
  const u = n1 / n2, k = 1 - u * u * (1 - c * c);
  if (k < 0) return null;
  const q = u * c - Math.sqrt(k);
  return [u * d[0] + q * m[0], u * d[1] + q * m[1]];
}

// Primo lato del poligono convesso (vertici in ordine) colpito da o + t·d: { t, p, m (normale), e (indice del lato) }.
export function hitPoly(poly, o, d, skip = -1) {
  let best = null;
  for (let e = 0; e < poly.length; e++) {
    if (e === skip) continue;
    const a = poly[e], b = poly[(e + 1) % poly.length], ex = b[0] - a[0], ey = b[1] - a[1];
    const den = d[0] * ey - d[1] * ex;
    if (Math.abs(den) < 1e-12) continue;
    const wx = a[0] - o[0], wy = a[1] - o[1], t = (wx * ey - wy * ex) / den, u = (wx * d[1] - wy * d[0]) / den;
    if (t > 1e-9 && u >= -1e-9 && u <= 1 + 1e-9 && (!best || t < best.t)) {
      const L = Math.hypot(ex, ey) * (d[0] * ey - d[1] * ex > 0 ? 1 : -1);   // normale dalla parte verso cui va il raggio
      best = { t, p: [o[0] + d[0] * t, o[1] + d[1] * t], m: [ey / L, -ex / L], e };
    }
  }
  return best;
}

// Segue dentro un poligono di indice n (fuori n0) un raggio già entrato in p con direzione d dal lato e0.
// Finché c'è riflessione totale il raggio rimbalza; esce al primo lato che lo lascia passare.
// Restituisce { path: punti interni, hits: [{ p, e, m, i, tir }], out: direzione d'uscita o null, I }.
export function traceInside(poly, n, n0, p, d, e0, I = 1, max = 8) {
  const path = [p], hits = [];
  for (let k = 0; k < max; k++) {
    const h = hitPoly(poly, p, d, e0);
    if (!h) break;
    const i = Math.acos(Math.min(1, Math.abs(dot(d, h.m)))), S = snell(n, n0, i);
    path.push(h.p); hits.push({ p: h.p, e: h.e, m: h.m, i, tir: S.tir });
    if (!S.tir) return { path, hits, out: refract(d, h.m, n, n0), I: I * (1 - fresnel(n, n0, i)) };
    d = reflect(d, h.m); p = h.p; e0 = h.e;
  }
  return { path, hits, out: null, I };
}
