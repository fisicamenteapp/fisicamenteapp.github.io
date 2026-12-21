// Le due dimostrazioni di «Lenti», ciascuna con la sua figura.
//   Punti coniugati (liceo): triangoli simili. Costruttore di lenti (università): due superfici sferiche ad angoli piccoli.
// Le figure sono schematiche e fisse: non dipendono dai parametri scelti.
import { tex } from '../core/manim.js';
import { angleMark, brace } from '../core/annot.js';
import { ray, medium } from '../core/rays.js';

// Riferimento: centro dell'area libera, un po' in basso per lasciare posto alle formule chiave; unità = mezza larghezza utile.
function frame(P, A) {
  const O = P.cam.toWorld((A.l + A.r) / 2, (A.t + A.b) / 2 + 40), u = Math.min((A.r - A.l) / 2.15, (A.b - A.t) / 1.25) / P.cam.scale;
  return { at: (x, y) => [O[0] + x * u, O[1] + y * u], u };
}
const name = (P, w, s, dx, dy, color = P.M.text, alpha = 1) => {
  const [a, b] = P.S(...w);
  tex(P, a + dx, b + dy, s, { size: 16, color, halo: P.M.bg, alpha });
};
const dot = (P, w, color = P.M.text, alpha = 1) => P.circle(...w, 3.8, { fill: color, alpha });

/* ---------------- Punti coniugati ---------------- */
// Passi: 0 raggio per il centro · 1 raggio parallelo · 2 uguaglianza · 3–5 algebra · 6 riquadro · 7 ingrandimento
export function drawConj(P, S, step, A, K) {
  const M = P.M, F = frame(P, A), p = 0.9, f = 0.36, q = p * f / (p - f), h = 0.3, hi = -h * q / p, H = 0.42, x0 = -0.06;
  const at = (x, y) => F.at(x + x0, y), Y = M.vec[K.p], B = M.vec[K.q], R = M.vec[K.f], G = M.vec[K.par], C = M.vec[K.cen];
  const O = at(0, 0), a = at(-p, 0), b = at(-p, h), a1 = at(q, 0), b1 = at(q, hi), L = at(0, h), fo = at(f, 0), g = S.grow('co', 0.9);
  // Il triangolo di cui si parla al passo attuale si riempie, con il suo simile dall'altra parte.
  const tri = (key, T1, T2, col, on) => { const al = 0.2 * S.smooth(key, [on ? 1 : 0], 0.2)[0]; if (al > 0.004) for (const t of [T1, T2]) P.poly(t, { fill: col, alpha: al }); };
  tri('co:t1', [a, b, O], [a1, b1, O], C, step === 0 || step >= 7);
  tri('co:t2', [O, L, fo], [a1, b1, fo], G, step === 1);
  P.line([at(-1, 0), at(1.05, 0)], { color: 'muted', width: 1.4, dash: [10, 5, 2, 5] });
  const l = [], r = [];
  for (let k = -16; k <= 16; k++) { const v = k / 16, w = 0.006 + 0.04 * (1 - v * v); l.push(at(-w, v * H)); r.unshift(at(w, v * H)); }
  medium(P, [...l, ...r], 1.9); P.poly([...l, ...r], { stroke: M.text, width: 1.8 });
  P.line([at(0, -H), at(0, H)], { color: 'muted', width: 1.2, dash: [4, 4] });
  ray(P, b, O, { color: C, grow: g }); ray(P, O, b1, { color: C, grow: g });
  if (step >= 1) { const k = S.grow('co:p', 0.9); ray(P, b, L, { color: G, grow: k }); ray(P, L, b1, { color: G, grow: k }); }
  P.arrow(...a, ...b, { color: Y, width: 4, key: 'co:o' }); P.arrow(...a1, ...b1, { color: B, width: 4, key: 'co:i' });
  dot(P, O); dot(P, fo, R);
  name(P, a, 'A', -14, 12); name(P, b, 'B', -14, -8); name(P, a1, "A'", 4, -16); name(P, b1, "B'", 16, 10); name(P, O, 'O', -14, 15);
  name(P, fo, "F'", 4, -18, R);
  if (step >= 1) name(P, L, 'P', 16, -12);
  const y = -H - 0.03;
  brace(P, at(-p, y), at(0, y), 'p', { side: -1, gap: 2, color: Y, grow: g }); brace(P, at(0, y), at(q, y), 'q', { side: -1, gap: 2, color: B, grow: g });
  if (step >= 1) { const k = S.grow('co:f', 0.7), z = H + 0.03; brace(P, at(0, z), at(f, z), 'f', { side: 1, gap: 2, color: R, grow: k }); brace(P, at(f, z), at(q, z), 'q-f', { side: 1, gap: 2, color: M.text, grow: k }); }
}

/* ---------------- Costruttore di lenti ---------------- */
// Passi: 0 Snell · 1 angoli esterni · 2 angoli piccoli · 3 prima faccia · 4 seconda faccia · 5 somma · 6 oggetto all'infinito · 7 riquadro
export function drawMaker(P, S, step, A, K) {
  if (step <= 3) return oneFace(P, S, step, A, K);
  const M = P.M, F = frame(P, A), H = 0.36, at = F.at, Y = M.vec[K.p], B = M.vec[K.q], R = M.vec[K.f], V = M.vec[K.mid], g = S.grow('mk2', 0.8), far = step >= 6;
  const p = 0.8, f = 0.42, q = p * f / (p - f), s = 1.5, l = [], r = [];
  for (let k = -16; k <= 16; k++) { const v = k / 16, w = 0.005 + 0.055 * (1 - v * v); l.push(at(-w, v * H)); r.unshift(at(w, v * H)); }
  P.line([at(-1, 0), at(1.05, 0)], { color: 'muted', width: 1.4, dash: [10, 5, 2, 5] });
  medium(P, [...l, ...r], 1.9);
  P.line(l, { color: step === 4 ? M.muted : M.text, width: 2.2 }); P.line(r, { color: step === 4 ? B : M.text, width: step === 4 ? 3.4 : 2.2 });
  for (const y of far ? [-0.24, -0.12, 0.12, 0.24] : [-0.2, 0.2]) {
    const L = at(0, y), e = far ? at(f, 0) : at(q, 0), k = far ? S.grow('mk:inf', 0.9) : g;
    ray(P, far ? at(-1, y) : at(-p, 0), L, { color: Y, grow: k }); ray(P, L, e, { color: B, grow: k });
    // Senza la seconda faccia i raggi andrebbero in S.
    if (step === 4) P.line([L, at(1.05, y * (1 - 1.05 / s))], { color: V, width: 1.6, dash: [6, 6], alpha: 0.8 * g });
  }
  if (far) { dot(P, at(f, 0), R); name(P, at(f, 0), "F'", 4, 20, R); brace(P, at(0, -H - 0.03), at(f, -H - 0.03), 'f', { side: -1, gap: 2, color: R, grow: S.grow('mk:f', 0.7) }); }
  else {
    dot(P, at(-p, 0), Y); name(P, at(-p, 0), 'A', 0, 20, Y); dot(P, at(q, 0), B); name(P, at(q, 0), "A'", 0, 20, B);
    brace(P, at(-p, -H - 0.03), at(0, -H - 0.03), 'p', { side: -1, gap: 2, color: Y, grow: g }); brace(P, at(0, -H - 0.03), at(q, -H - 0.03), 'q', { side: -1, gap: 2, color: B, grow: g });
    if (step === 4) name(P, at(1.05, 0.06), '\\text{verso }S', -34, -26, V, g);
  }
  name(P, at(0, H), 'n', 0, -14); name(P, at(-0.6, H), 'n_0', 0, -14, M.muted);
}
// Una sola superficie sferica: A nel mezzo n₀, centro C e punto S nel vetro.
function oneFace(P, S, step, A, K) {
  const M = P.M, F = frame(P, A), at = (x, y) => F.at(x - 0.33, y), Y = M.vec[K.p], B = M.vec[K.q], T = M.vec[K.cen], g = S.grow('mk1', 0.9);
  // Oggetto oltre il fuoco della faccia e indice esagerato: S cade a destra e gli angoli si leggono bene.
  const R = 0.46, p = 0.62, n = 2.1, y = 0.28, xh = R - Math.sqrt(R * R - y * y), Q = at(xh, y), Ar = at(-p, 0), Ce = at(R, 0);
  const al = Math.atan2(y, p + xh), ph = Math.asin(y / R), t2 = Math.asin(Math.sin(al + ph) / n), be = ph - t2, s = xh + y / Math.tan(be), So = at(s, 0);
  const arc = [];
  for (let k = -20; k <= 20; k++) { const v = 0.4 * k / 20; arc.push(at(R - Math.sqrt(R * R - v * v), v)); }
  medium(P, [...arc, at(1.37, 0.4), at(1.37, -0.4)], 1.9);
  P.line(arc, { color: M.text, width: 2.4 });
  P.line([at(-0.72, 0), at(1.37, 0)], { color: 'muted', width: 1.4, dash: [10, 5, 2, 5] });
  // Normale: il raggio CQ, prolungato fuori dal vetro.
  const nx = Math.cos(ph), ny = Math.sin(ph);
  P.line([Ce, at(xh - 0.26 * nx, y + 0.26 * ny)], { color: 'muted', width: 1.4, dash: [6, 5] });
  ray(P, Ar, Q, { color: Y, grow: g }); ray(P, Q, So, { color: B, grow: g });
  const k1 = S.grow('mk:th', 0.7, 0.4);
  angleMark(P, ...Q, 44, Math.PI - ph, Math.PI + al, '\\theta_1', { color: Y, grow: k1 });
  angleMark(P, ...Q, 56, -ph, -be, '\\theta_2', { color: B, grow: k1 });
  if (step >= 1) {
    const k = S.grow('mk:abc', 0.7);
    angleMark(P, ...Ar, 60, 0, al, '\\alpha', { color: Y, grow: k });
    angleMark(P, ...Ce, 34, Math.PI, Math.PI - ph, '\\varphi', { color: T, grow: k });
    angleMark(P, ...So, 66, Math.PI, Math.PI - be, '\\beta', { color: B, grow: k });
  }
  if (step >= 2) {
    P.line([at(xh, 0), Q], { color: M.text, width: 1.8, dash: [4, 4] }); name(P, at(xh, y / 2), 'h', 12, 4);
    const k = S.grow('mk:q', 0.7);
    brace(P, at(-p, -0.05), at(0, -0.05), 'p', { side: -1, gap: 8, color: Y, grow: k }); brace(P, at(0, -0.05), at(R, -0.05), 'R_1', { side: -1, gap: 8, color: T, grow: k });
    brace(P, at(0, -0.22), at(s, -0.22), 's', { side: -1, gap: 4, color: B, grow: k });
  }
  dot(P, Ar, Y); dot(P, Ce, T); dot(P, So, B); dot(P, Q);
  name(P, Ar, 'A', -4, 20, Y); name(P, Ce, 'C', 6, 20, T); name(P, So, 'S', 6, 20, B); name(P, Q, 'Q', 6, -18);
  name(P, at(-0.5, 0.4), 'n_0', 0, 8, M.muted); name(P, at(1.25, 0.4), 'n', 0, 18, M.muted);
}

/* ---------------- Passi algebrici ---------------- */

export function derivations(K, CT) {
  const p = CT(K.p, 'p'), q = CT(K.q, 'q'), f = CT(K.f, 'f'), t1 = CT(K.p, '\\theta_1'), t2 = CT(K.q, '\\theta_2'), s = CT(K.mid, 's');
  const al = CT(K.p, '\\alpha'), be = CT(K.q, '\\beta'), ph = CT(K.cen, '\\varphi'), con = `\\frac{1}{${p}} + \\frac{1}{${q}} = \\frac{1}{${f}}`;
  const mk = `\\frac{1}{${f}} = ( \\frac{n}{n_0} - 1 ) ( \\frac{1}{R_1} - \\frac{1}{R_2} )`;
  return [
    { id: 'conj', title: 'Punti coniugati', result: con, rows: 4, steps: [
      { tex: `\\frac{A'B'}{AB} = \\frac{${q}}{${p}}`, note: 'Il raggio per il centro O non devia: i triangoli ABO e A’B’O sono simili' },
      { tex: `\\frac{A'B'}{OP} = \\frac{${q} - ${f}}{${f}}`, note: 'Il raggio parallelo passa per il fuoco: sono simili anche OPF’ e A’B’F’' },
      { tex: `\\frac{${q}}{${p}} = \\frac{${q} - ${f}}{${f}}`, note: 'OP è uguale ad AB, quindi i due rapporti sono uguali' },
      { tex: `${q} ${f} = ${p} ${q} - ${p} ${f}`, note: 'Moltiplichiamo in croce' },
      { tex: `\\frac{1}{${p}} = \\frac{1}{${f}} - \\frac{1}{${q}}`, note: 'Dividiamo tutto per p q f' },
      { tex: con, note: 'Portiamo 1/q a sinistra' },
      { box: con, note: 'Equazione dei punti coniugati' },
      { tex: `G = \\frac{h'}{h} = -\\frac{${q}}{${p}}`, note: 'Ingrandimento, dal primo rapporto. Il segno meno vuol dire capovolta' },
    ] },
    { id: 'maker', title: 'Equazione del costruttore di lenti', result: mk, rows: 4, steps: [
      { tex: `n_0 ${t1} = n ${t2}`, note: 'Prima faccia. Vicino all’asse gli angoli sono piccoli: sin θ ≈ θ' },
      { tex: `${t1} = ${al} + ${ph} \\ \\ \\ ${t2} = ${ph} - ${be}`, note: 'Angoli esterni dei triangoli AQC e CQS' },
      { tex: `${al} = \\frac{h}{${p}} \\ \\ \\ ${be} = \\frac{h}{${s}} \\ \\ \\ ${ph} = \\frac{h}{R_1}`, note: 'Ad angoli piccoli ogni angolo è altezza su distanza' },
      { tex: `\\frac{n_0}{${p}} + \\frac{n}{${s}} = \\frac{n - n_0}{R_1}`, note: 'Sostituiamo: h si semplifica. S è l’immagine della prima faccia' },
      { tex: `-\\frac{n}{${s}} + \\frac{n_0}{${q}} = \\frac{n_0 - n}{R_2}`, note: 'Seconda faccia: indici scambiati. S è oltre, quindi vale −s' },
      { tex: `\\frac{n_0}{${p}} + \\frac{n_0}{${q}} = (n - n_0) ( \\frac{1}{R_1} - \\frac{1}{R_2} )`, note: 'Sommiamo: nella lente sottile s sparisce' },
      { tex: mk, note: 'Oggetto all’infinito: 1/p = 0 e q = f. Dividiamo per n₀' },
      { box: mk, note: 'Equazione del costruttore di lenti' },
    ] },
  ];
}
