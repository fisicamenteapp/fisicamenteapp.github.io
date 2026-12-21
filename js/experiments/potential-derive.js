// Le due dimostrazioni di «Potenziale», ciascuna con la sua figura schematica.
//   V = kq/r dal lavoro della forza di Coulomb. E = −∇V dal lavoro nullo lungo un'equipotenziale.
import { tex, chargeDisk } from '../core/manim.js';
import { angleMark, brace, rate01 } from '../core/annot.js';

function frame(P, A) {
  const O = P.cam.toWorld((A.l + A.r) / 2, (A.t + A.b) / 2 + 50), u = Math.min((A.r - A.l) / 2.15, (A.b - A.t) / 1.7) / P.cam.scale;
  return { at: (x, y) => [O[0] + x * u, O[1] + y * u], u };
}
const name = (P, w, s, dx, dy, color = P.M.text, alpha = 1) => { const [a, b] = P.S(...w); tex(P, a + dx, b + dy, s, { size: 16, color, halo: P.M.bg, alpha }); };

/* ---------------- V = kq/r ---------------- */
// Passi: 0 forza · 1 lavoro elementare · 2 integrale · 3 primitiva · 4 lavoro · 5 potenziale · 6 riquadro
export function drawRadial(P, S, step, A, K) {
  const M = P.M, F = frame(P, A), at = F.at, r = 0.55, x0 = -0.85, g = S.grow('ra', 0.9), Fc = M.vec[K.F], y = 0.38;
  P.line([at(x0, y), at(1.02, y)], { color: 'muted', width: 1.4, dash: [6, 5] });
  // Dal passo 2 la carica di prova si allontana verso l'infinito.
  const go = step >= 2 ? (S.still ? 0.45 : (S.R.now * 0.22) % 1) : 0, x = r + (1.75 - r) * go, f = 0.42 * (r / x) ** 2, w = x0 + x;
  P.arrow(...at(w, y), ...at(w + Math.max(0.09, f), y), { color: Fc, width: 4, key: 'raF' });
  name(P, at(w + Math.max(0.09, f) / 2, y), '\\vec F', 0, -24, Fc, g);
  { const [a, b] = P.S(...at(x0, y)); chargeDisk(P.ctx, a, b, 18, 1, M); name(P, at(x0, y), 'q', 0, -30); }
  { const [a, b] = P.S(...at(w, y)); chargeDisk(P.ctx, a, b, 10, 1, M, false, false); name(P, at(w, y), 'q_0', 0, 22); }
  if (!go) brace(P, at(x0, y), at(x0 + r, y), 'r', { side: -1, gap: 26, color: M.text, grow: g });
  if (step === 1) brace(P, at(w, y), at(w + 0.12, y), 'dr', { side: -1, gap: 26, color: M.text, grow: S.grow('radr', 0.6) });
  if (step >= 1) {
    // Il lavoro è l'area sotto F(x), da r in poi.
    const [l, t] = P.S(...at(x0, 0.02)), W = 1.75 * F.u * P.cam.scale, H = 0.5 * F.u * P.cam.scale, xm = 1.75, y1 = 1 / 0.3 ** 2, X = q => l + W * q / xm, Y = q => t + H - H * q / y1, { ctx } = P, k = S.grow('raA', 1);
    const e = step >= 2 ? xm : r + 0.12;
    ctx.save(); ctx.globalAlpha = 0.35 * k; ctx.fillStyle = M.vec[K.L]; ctx.beginPath(); ctx.moveTo(X(r), Y(0));
    for (let i = 0; i <= 60; i++) { const q = r + (e - r) * i / 60; ctx.lineTo(X(q), Y(1 / (q * q))); }
    ctx.lineTo(X(e), Y(0)); ctx.fill(); ctx.restore();
    forcePlot(P, { l, t, W, H, X, Y, y1, xm, col: Fc, k });
    tex(P, X(r), t + H + 15, 'r', { size: 15, color: M.text, halo: M.bg });
    if (step >= 2) tex(P, X(r) + 40, Y(3.4), step >= 4 ? 'L' : '\\text{area}=L', { size: 16, color: M.vec[K.L], halo: M.bg, alpha: rate01(k), align: 'left' });
  }
}
function forcePlot(P, { l, t, W, H, X, Y, y1, xm, col, k }) {
  const { ctx } = P, M = P.M;
  ctx.save(); ctx.strokeStyle = M.muted; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(l, t - 6); ctx.lineTo(l, t + H); ctx.lineTo(l + W + 6, t + H); ctx.stroke();
  ctx.strokeStyle = col; ctx.lineWidth = 2.6; ctx.globalAlpha = k; ctx.beginPath();
  for (let i = 0; i <= 100; i++) { const q = 0.3 + (xm - 0.3) * i / 100; i ? ctx.lineTo(X(q), Y(1 / (q * q))) : ctx.moveTo(X(q), Y(1 / (q * q))); }
  ctx.stroke(); ctx.restore();
  tex(P, l + 12, t - 4, 'F(x)', { size: 14, color: col, align: 'left', halo: M.bg }); tex(P, l + W, t + H + 15, 'x', { size: 14, color: M.text, halo: M.bg });
}

/* ---------------- E = −∇V ---------------- */
// Passi: 0 lavoro · 1 differenza di potenziale · 2 dV · 3 lungo la linea · 4 perpendicolare · 5 verso di E · 6 gradiente · 7 riquadro
export function drawNormal(P, S, step, A, K) {
  const M = P.M, F = frame(P, A), at = F.at, g = S.grow('no', 0.9), E = M.vec[K.E], V = M.vec[K.V], G = M.vec[K.L];
  // Tre equipotenziali: archi concentrici, V che scende verso destra.
  const cx = -1.5, arc = (R, lab, w, al) => {
    const pts = []; for (let i = -30; i <= 30; i++) { const a = i / 30 * Math.asin(Math.min(1, 0.62 / R)) * g; pts.push(at(cx + R * Math.cos(a), R * Math.sin(a))); }
    P.line(pts, { color: V, width: w, alpha: al }); if (lab) name(P, pts[pts.length - 1], lab, 8, -14, V, g);
  };
  arc(1.06, 'V+\\Delta V', 1.8, 0.7); arc(1.5, 'V', 3.2, 1); arc(1.94, 'V-\\Delta V', 1.8, 0.7);
  const O = at(0, 0), th = S.smooth('no:th', [step === 3 || step === 4 ? Math.PI / 2 : step >= 5 ? 0 : 0.75], 0.25)[0], e = 0.62, d = 0.4, q = at(d * Math.cos(th), d * Math.sin(th));
  P.arrow(...O, ...at(e, 0), { color: E, width: 4, key: 'noE' }); name(P, at(e, 0), '\\vec E', 18, 0, E, g);
  if (step < 6) { P.arrow(...O, ...q, { color: G, width: 4, key: 'noS' }); name(P, q, 'd\\vec s', th > 1.2 ? 24 : 4, th < 0.3 ? 24 : -18, G, g); }
  if (step === 2) angleMark(P, ...O, 34, 0, th, '\\theta', { color: M.text, grow: S.grow('no:a', 0.6) });
  if (step === 3 || step === 4) { const k = 0.06; P.line([at(k, 0), at(k, k), at(0, k)], { color: M.text, width: 1.8 }); }
  if (step >= 6) { P.arrow(...O, ...at(-e, 0), { color: V, width: 4, key: 'noG' }); name(P, at(-e, 0), '\\nabla V', -26, 0, V, S.grow('no:g', 0.6)); }
  P.circle(...O, 5, { fill: M.text });
}

/* ---------------- Passi algebrici ---------------- */

export function derivations(K, CT) {
  const V = CT(K.V, 'V'), E = CT(K.E, '\\vec E'), Em = CT(K.E, 'E'), F = CT(K.F, 'F'), L = CT(K.L, 'L'), ds = CT(K.L, 'd\\vec s'), res = `${V} = k \\frac{q}{r}`, gr = `${E} = -\\nabla ${V}`;
  return [
    { id: 'radial', title: 'Potenziale di una carica', result: res, rows: 4, steps: [
      { tex: `${F} = k \\frac{q q_0}{r^2}`, note: 'Forza di Coulomb sulla carica di prova' },
      { tex: `d${L} = ${F} dr`, note: 'Lavoro in un tratto piccolissimo, verso l’esterno' },
      { tex: `${L} = \\int_{r}^{\\infty} k \\frac{q q_0}{x^2} dx`, note: 'Sommiamo da r fino all’infinito: è l’area sotto la curva' },
      { tex: `${L} = k q q_0 ( \\frac{1}{r} - 0 )`, note: 'La primitiva di 1/x² è −1/x, che all’infinito vale zero' },
      { tex: `${V} = \\frac{${L}}{q_0}`, note: 'Il potenziale è il lavoro per unità di carica, con V = 0 all’infinito' },
      { tex: res, note: 'La carica di prova si semplifica' },
      { box: res, note: 'Potenziale di una carica puntiforme' },
    ] },
    { id: 'normal', title: 'Campo ed equipotenziali', result: gr, rows: 4, steps: [
      { tex: `d${L} = q_0 ${E} \\cdot ${ds}`, note: 'Lavoro del campo in uno spostamento piccolissimo' },
      { tex: `d${L} = -q_0 d${V}`, note: 'Per definizione è la diminuzione di potenziale per q₀' },
      { tex: `d${V} = -${E} \\cdot ${ds} = -${Em} ds \\cos\\theta`, note: 'Uguagliamo e semplifichiamo q₀' },
      { tex: `d${V} = 0 \\ \\Rightarrow \\ \\cos\\theta = 0`, note: 'Lungo un’equipotenziale V non cambia' },
      { tex: `\\theta = 90° \\ \\Rightarrow \\ ${E} \\perp \\text{linea}`, note: 'Il campo è perpendicolare all’equipotenziale' },
      { tex: `${Em} = -\\frac{d${V}}{ds}`, note: 'Lungo E (θ = 0) V scende più in fretta' },
      { tex: gr, note: 'Il gradiente punta dove V sale: E va dalla parte opposta' },
      { box: gr, note: 'Campo e potenziale' },
    ] },
  ];
}
