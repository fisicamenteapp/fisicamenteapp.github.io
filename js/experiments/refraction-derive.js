// Le due dimostrazioni della legge di Snell, ciascuna con la sua figura sulla scena.
//   Huygens (liceo): fronti d'onda e onde secondarie. Fermat (università): cammino di tempo minimo.
// La figura è schematica: angoli ben leggibili anche se quelli dell'esperimento sono estremi; gli indici sono quelli scelti.
import { deg, clamp } from '../core/math.js';
import { tex } from '../core/manim.js';
import { angleMark, formulaBeside, rate01 } from '../core/annot.js';
import { ray, medium, normalLine, miniPlot } from '../core/rays.js';
import { optPath, fermatX } from './refraction-phys.js';

// Riferimento della figura: centro dell'area libera, un po' più in basso per non finire sotto le formule chiave, e unità pari a metà del lato più corto.
function frame(P, A) {
  const O = P.cam.toWorld((A.l + A.r) / 2, (A.t + A.b) / 2 + 50), u = Math.min((A.r - A.l) / 1.45, A.b - A.t) / 2 / P.cam.scale;
  return { at: (x, y) => [O[0] + x * u, O[1] + y * u], u, O };
}
function halves(P, F, n1, n2) {
  const { x0, x1, y0, y1 } = P.cam.bounds(), y = F.O[1];
  medium(P, [[x0, y], [x1, y], [x1, y1], [x0, y1]], n1);
  medium(P, [[x0, y0], [x1, y0], [x1, y], [x0, y]], n2);
  P.line([[x0, y], [x1, y]], { color: P.M.text, width: 2.2 });
}
const pt = (P, w, s, dx, dy) => {
  const [a, b] = P.S(...w);
  P.circle(...w, 3.6, { fill: P.M.text });
  tex(P, a + dx, b + dy, s, { size: 16, color: P.M.text, halo: P.M.bg });
};
const add = (a, v, k) => [a[0] + v[0] * k, a[1] + v[1] * k];

/* ---------------- Huygens ---------------- */
// Passi: 0 velocità · 1 BC · 2 AD · 3 sin θ₁ · 4 sin θ₂ · 5 rapporto · 6 Snell · 7 riquadro · 8 riflessione
export function drawHuygens(P, S, p, iExp, step, A) {
  const M = P.M, F = frame(P, A), u = F.u, { n1, n2 } = p;
  const lim = Math.asin(Math.min(0.9, 0.86 * n2 / n1)), i = clamp(iExp, Math.min(28 * deg, lim), Math.min(50 * deg, lim)), r = Math.asin(n1 / n2 * Math.sin(i));
  halves(P, F, n1, n2);
  const a = F.at(-0.62, 0), c = F.at(0.62, 0), AC = 1.24 * u, d1 = [Math.sin(i), -Math.cos(i)], d2 = [Math.sin(r), -Math.cos(r)], d3 = [d1[0], -d1[1]];
  const BC = AC * Math.sin(i), AD = AC * Math.sin(r), b = add(c, d1, -BC), dd = add(a, d2, AD), e = add(a, d3, BC);
  const Y = M.vec.acc, B = M.vec.vel, R = M.vec.applied, refl = step >= 8;
  // Il fronte avanza da AB fino a CD: t da 0 a 1 quando comincia il passo 1, poi resta all'arrivo.
  const go = step >= 1 ? S.grow('hu:go', 2.4) : 0;
  const back = 0.5 * u, g0 = S.grow('hu:in', 0.8);
  ray(P, add(a, d1, -back), a, { color: Y, width: 3, grow: g0 });
  ray(P, add(b, d1, -Math.max(0.12 * u, back - BC)), b, { color: Y, width: 3, grow: g0, tip: null });
  // Fronti in arrivo, paralleli ad AB.
  for (const k of [0.17, 0.34]) P.line([add(a, d1, -k * u), add(b, d1, -Math.min(k * u, Math.max(0.12 * u, back - BC)) + 0)].map((q, j) => (j ? add(add(a, d1, -k * u), [Math.cos(i), Math.sin(i)], AC * Math.cos(i)) : q)), { color: M.text, width: 1.3, alpha: 0.35 * g0 });
  P.line([a, b], { color: M.text, width: 2.6, alpha: g0 });

  if (step >= 1) {
    // Fronti intermedi: spezzati sulla superficie, perché nei due mezzi la velocità è diversa.
    for (const f of [0.25, 0.5, 0.75, go]) {
      if (f > go || f <= 0 || (refl && f < go)) continue;
      const x = add(a, [1, 0], AC * f), al = f === go ? 1 : 0.35, w = f === go ? 2.4 : 1.2;
      if (f < 1) P.line([x, add(b, d1, BC * f)], { color: M.text, width: w, alpha: al });
      P.line([add(a, d2, AD * f), x], { color: M.text, width: w, alpha: al });
      if (refl) P.line([add(a, d3, BC * f), x], { color: R, width: w, alpha: al });   // CE
    }
    ray(P, b, c, { color: Y, width: 4.4, grow: go });
    const [bx, by] = P.S(...b), [cx, cy] = P.S(...c);
    formulaBeside(P, bx + 4, by, cx + 4, cy, 'v_1\\Delta t', { color: Y, size: 16, alpha: rate01(go), gap: 16 });
    ray(P, a, dd, { color: B, width: step >= 2 ? 4.4 : 2.6, grow: go, I: step >= 2 && !refl ? 1 : 0.2 });
  }
  if (step >= 2) {
    // Onde secondarie: ogni punto della superficie colpito dal fronte emette un'onda; CD le tocca tutte.
    const g = S.grow('hu:wave', 1.2);
    for (const f of [0, 0.25, 0.5, 0.75]) {
      const o = add(a, [1, 0], AC * f), k = (1 - f) * g;
      if (!refl) P.arc(...o, AD * k * P.cam.scale, -Math.PI, 0, { color: B, width: f ? 1.1 : 1.8 });
      else P.arc(...o, BC * k * P.cam.scale, 0, Math.PI, { color: R, width: f ? 1 : 1.6 });
    }
    const [ax, ay] = P.S(...a), [dx, dy] = P.S(...dd);
    tex(P, (ax + dx) / 2 - 40, (ay + dy) / 2 + 12, 'v_2\\Delta t', { size: 16, color: B, halo: M.bg, alpha: rate01(g) });
    pt(P, dd, 'D', -4, 20);
  }
  if (step >= 3) angleMark(P, ...a, 54, 0, i, '\\theta_1', { color: Y, grow: S.grow('hu:t1', 0.7) });
  if (step >= 4) angleMark(P, ...c, 54, Math.PI, Math.PI + r, '\\theta_2', { color: B, grow: S.grow('hu:t2', 0.7) });
  if (refl) {
    ray(P, a, e, { color: R, width: 4, grow: S.grow('hu:r', 0.9) });
    pt(P, e, 'E', -16, -10);
    angleMark(P, ...c, 78, Math.PI - i, Math.PI, "\\theta_1'", { color: R, grow: S.grow('hu:t3', 0.7) });
  }
  pt(P, a, 'A', -16, -14); pt(P, b, 'B', 4, -20); pt(P, c, 'C', 18, -14);
}

/* ---------------- Fermat ---------------- */
// Passi: 0 t(x) · 1 L₁ · 2 L₂ · 3 derivata · 4 seni · 5 Snell · 6 derivata seconda · 7 riquadro
export function drawFermat(P, S, p, iExp, step, A) {
  const M = P.M, F = frame(P, A), u = F.u, { n1, n2 } = p, a = 0.62, b = 0.66, d = 1.24, x0 = -0.62;
  const xs = fermatX(n1, n2, a, b, d), Y = M.vec.acc, B = M.vec.vel, G = M.vec.friction;
  halves(P, F, n1, n2);
  // Il punto di prova scorre sulla superficie finché non si impone la derivata nulla; poi si ferma nel minimo.
  const run = step < 3, now = S.R.now, amp = Math.min(xs, d - xs) * 0.86;
  const w = S.smooth('fe:w', [run ? 1 : 0], 0.3)[0], osc = S.still ? 0.8 : Math.sin(now * 0.9);
  const x = clamp(xs + amp * osc * w, 0, d), T = q => optPath(n1, n2, a, b, d, q);
  const pa = F.at(x0, a), pb = F.at(x0 + d, -b), X = F.at(x0 + x, 0), Xs = F.at(x0 + xs, 0), g = S.grow('fe', 0.9);
  // Altri cammini possibili, appena accennati.
  for (const f of [0.08, 0.3, 0.7, 0.95]) P.line([pa, F.at(x0 + d * f, 0), pb], { color: 'muted', width: 1.1, dash: [4, 6], alpha: 0.45 * g });
  P.line([pa, Xs, pb], { color: G, width: 1.6, dash: [6, 5], alpha: 0.7 * w });
  P.line([pa, F.at(x0, 0)], { color: 'muted', width: 1.4, dash: [3, 4] });
  P.line([pb, F.at(x0 + d, 0)], { color: 'muted', width: 1.4, dash: [3, 4] });
  normalLine(P, X, [0, 1], 0.36 * u * P.cam.scale);
  ray(P, pa, X, { color: Y, width: 4, grow: g }); ray(P, X, pb, { color: B, width: 4, grow: g });
  const s = (q, l, dx, dy, c = M.text) => { const [px, py] = P.S(...q); tex(P, px + dx, py + dy, l, { size: 16, color: c, halo: M.bg, alpha: g }); };
  s(F.at(x0, a / 2), 'a', -14, 0); s(F.at(x0 + d, -b / 2), 'b', 14, 0);
  if (x * u * P.cam.scale > 34) s(F.at(x0 + x / 2, 0), 'x', 0, 17);
  if ((d - x) * u * P.cam.scale > 60) s(F.at(x0 + (d + x) / 2, 0), 'd-x', 0, -17);
  const [ax, ay] = P.S(...pa), [xx, xy] = P.S(...X), [bx, by] = P.S(...pb);
  formulaBeside(P, ax, ay, xx, xy, 'L_1', { color: Y, size: 16 });
  formulaBeside(P, xx, xy, bx, by, 'L_2', { color: B, size: 16 });
  pt(P, pa, 'A', -4, -20); pt(P, pb, 'B', 4, 20); P.circle(...X, 5, { fill: M.text });
  if (step >= 4) {
    const t1 = Math.atan2(x, a), t2 = Math.atan2(d - x, b);
    angleMark(P, ...X, 48, Math.PI / 2, Math.PI / 2 + t1, '\\theta_1', { color: Y, grow: S.grow('fe:1', 0.7) });
    angleMark(P, ...X, 48, -Math.PI / 2, -Math.PI / 2 + t2, '\\theta_2', { color: B, grow: S.grow('fe:2', 0.7) });
  }
  // Tempo di percorrenza al variare del punto: il minimo è dove la tangente è orizzontale.
  const [l, top] = P.S(...F.at(-0.7, -0.4)), wP = 0.56 * u * P.cam.scale, hP = 0.36 * u * P.cam.scale, m0 = T(xs), m1 = Math.max(T(0), T(d));
  miniPlot(P, { left: l, top, w: wP, h: hP, x0: 0, x1: d, y0: m0 - 0.12 * (m1 - m0), y1: m1, cur: x, grow: S.grow('fe:p', 0.9, 0.4),
    curves: [{ f: T, color: G }], marks: step >= 3 ? [{ x: xs, color: M.text }] : [], xLab: 'x', yLab: 't(x)' });
  if (step >= 3) {
    const yy = top + hP - hP * 0.12 / 1.12, cx = l + wP * xs / d, { ctx } = P;
    ctx.save(); ctx.globalAlpha = S.grow('fe:t', 0.7); ctx.strokeStyle = M.text; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.moveTo(cx - 40, yy); ctx.lineTo(cx + 40, yy); ctx.stroke(); ctx.restore();
  }
}

/* ---------------- Passi algebrici ---------------- */

export function derivations(K, CT) {
  const t1 = CT(K.t1, '\\theta_1'), t2 = CT(K.t2, '\\theta_2'), L1 = CT(K.t1, 'L_1'), L2 = CT(K.t2, 'L_2');
  const v1 = CT(K.t1, 'v_1'), v2 = CT(K.t2, 'v_2'), snell = `n_1 \\sin${t1} = n_2 \\sin${t2}`;
  return [
    { id: 'huygens', title: 'Snell con i fronti d’onda (Huygens)', result: snell, rows: 4, steps: [
      { tex: `${v1} = \\frac{c}{n_1} \\ \\ \\ ${v2} = \\frac{c}{n_2}`, note: 'AB è un fronte d’onda, perpendicolare ai raggi. Nei due mezzi viaggia a velocità diverse' },
      { tex: `BC = ${v1} \\Delta t`, note: 'Mentre B raggiunge la superficie in C passa un tempo Δt' },
      { tex: `AD = ${v2} \\Delta t`, note: 'Intanto da A parte un’onda secondaria: nel secondo mezzo arriva fino a D. Il nuovo fronte è CD' },
      { tex: `BC = AC \\sin${t1}`, note: 'Triangolo ABC, retto in B' },
      { tex: `AD = AC \\sin${t2}`, note: 'Triangolo ADC, retto in D' },
      { tex: `\\frac{\\sin${t1}}{\\sin${t2}} = \\frac{BC}{AD} = \\frac{${v1}}{${v2}} = \\frac{n_2}{n_1}`, note: 'Dividiamo: AC e Δt si semplificano' },
      { tex: snell, note: 'Il raggio piega perché il fronte cambia velocità' },
      { box: snell, note: 'Legge di Snell' },
      { tex: `AE = ${v1} \\Delta t = BC \\ \\Rightarrow \\ ${CT(K.refl, "\\theta_1'")} = ${t1}`, note: 'L’onda secondaria che torna nel primo mezzo ha la stessa velocità: stesso angolo. È la riflessione' },
    ] },
    { id: 'fermat', title: 'Snell con il tempo minimo (Fermat)', result: snell, rows: 4, steps: [
      { tex: `t(x) = \\frac{n_1 ${L1} + n_2 ${L2}}{c}`, note: 'Da A a B la luce sceglie il cammino di tempo minimo. Ogni tratto dura L n / c' },
      { tex: `${L1} = \\sqrt{a^2 + x^2}`, note: 'Il punto di passaggio x è l’incognita' },
      { tex: `${L2} = \\sqrt{b^2 + (d-x)^2}`, note: 'A e B sono fissi, quindi a, b e d non cambiano' },
      { tex: `\\frac{dt}{dx} = \\frac{1}{c} ( n_1 \\frac{x}{${L1}} - n_2 \\frac{d-x}{${L2}} ) = 0`, note: 'Nel minimo la derivata è nulla: la tangente è orizzontale' },
      { tex: `\\frac{x}{${L1}} = \\sin${t1} \\ \\ \\ \\frac{d-x}{${L2}} = \\sin${t2}`, note: 'I due rapporti sono i seni degli angoli con la normale' },
      { tex: snell, note: 'La derivata nulla è la legge di Snell' },
      { tex: `\\frac{d^2t}{dx^2} = \\frac{1}{c} ( \\frac{n_1 a^2}{${L1}^3} + \\frac{n_2 b^2}{${L2}^3} ) > 0`, note: 'Derivata seconda sempre positiva: il punto è unico ed è proprio un minimo' },
      { tex: snell, note: 'Il cammino di tempo minimo è quello che si osserva' },
      { box: snell, note: 'Legge di Snell' },
    ] },
  ];
}
