import { deg, tn, clamp } from '../core/math.js';
import { tex, texBox, palette } from '../core/manim.js';
import { uq } from '../core/units.js';
import { Stage, brace, formula, rate01, C, CT, symVal } from '../core/annot.js';
import { MATERIALS, materialOf } from '../core/optics.js';
import { ray, medium } from '../core/rays.js';
import { conj, principal, twoLenses, makerV, lensShape, traceLens, crossX } from './lenses-phys.js';
import { camera3d, background3d, orbit3d } from '../core/view3d.js';
import { lightUp, figure3 } from '../core/optics3d.js';
import { benchThin, benchTwo, benchMirror, benchMaker, SRC_X, FLOOR } from './lenses-3d.js';
import { drawConj, drawMaker as drawMakerProof, derivations } from './lenses-derive.js';

const stage = new Stage();   // regia: raggi che si tracciano, frecce, graffe
const back = background3d('lenses', { default3d: true, labels: false });
let view3 = null;            // ultima camera 3D, per toccare e trascinare a camera girata
let deriving = null;         // derivazione aperta (figura al posto della scena, niente maniglie)

const is = s => p => p.scene === s;
const isT = is('thin'), isM = is('maker'), isW = is('two'), isS = is('mirror');
const isFar = p => p.far === 'far';

// Un colore per ogni grandezza, uguale sulla scena e nelle formule. I raggi hanno i loro tre colori.
const K = { p: 'acc', q: 'vel', f: 'weight', mid: 'tension', light: 'friction', par: 'normal', cen: 'applied', foc: 'friction' };
const HL = 0.13;          // semialtezza della lente sottile (m)
const HM = 0.11;          // semialtezza dello specchio (m)
const H2 = 0.08;          // semialtezza delle lenti in serie (m)
const AM = 0.05;          // semiapertura della lente costruita (m)
const EYE = 25;           // distanza della visione distinta (cm)
const near = (a, b, e = 1e-6) => Math.abs(a - b) < e;
const cm = (v, d = 1) => uq('cm', v, d);
const num = v => tn(v, Math.abs(v) < 10 ? 2 : 1);

/* ---------------- Grandezze con segno (cm) ---------------- */

const fOf = p => (p.kind === 'div' ? -p.f : p.f);
const ROf = p => (p.mk === 'convex' ? -p.R : p.R);
const f1Of = p => (p.k1 === 'div' ? -p.f1 : p.f1), f2Of = p => (p.k2 === 'div' ? -p.f2 : p.f2);
const curv = (face, r) => (face === 'flat' ? 0 : (face === 'concave' ? -1 : 1) * 100 / r);   // 1/m, positiva se la faccia è convessa
const c1Of = p => curv(p.c1, p.r1), c2Of = p => -curv(p.c2, p.r2);
const sysOf = p => twoLenses(100 / f1Of(p), 100 / f2Of(p), p.d / 100, isFar(p) ? Infinity : p.s1 / 100, p.h1 / 100, Math.tan(p.al * deg));

const START = {   // valori di partenza di ogni situazione
  thin: { kind: 'conv', f: 10, so: 30, h: 5 },
  maker: { nl: 1.52, nm: 1, c1: 'convex', r1: 20, c2: 'convex', r2: 20, b: 3 },
  two: { far: 'near', k1: 'conv', f1: 10, k2: 'conv', f2: 10, d: 50, s1: 15, h1: 2, al: 2.5 },
  mirror: { mk: 'concave', R: 20, so: 30, h: 5 },
};
function sync(p) { if (p.forScene !== p.scene) Object.assign(p, START[p.scene], { forScene: p.scene }); }

/* ---------------- Pezzi di scena ---------------- */

const area = P => { const q = P.cam.padFn?.() ?? { top: 76, right: 24, bottom: 72, left: 24 }; return { l: q.left, r: P.cam.w - q.right, t: q.top, b: P.cam.h - q.bottom }; };
const axis = (P, end = 9) => { let { x0, x1 } = P.cam.bounds(); if (P.tilted) x1 = Math.min(x1, end); P.line([[x0, 0], [x1, 0]], { color: 'muted', width: 1.4, dash: [10, 5, 2, 5], alpha: 0.75 }); };
// Un punto notevole sull'asse, con il nome sotto (o sopra).
function mark(P, x, name, { color = P.M.text, dy = 19, alpha = 1 } = {}) {
  const [a, b] = P.S(x, 0);
  P.circle(x, 0, 4, { fill: color, alpha });
  tex(P, a, b + dy, name, { size: 15, color, halo: P.M.bg, alpha });
}
// Lente sottile di vergenza V nel punto x: il profilo si gonfia o si scava con V, il piano dove i raggi piegano è tratteggiato.
function lens(P, x, V, H, grow = 1, V3 = null) {
  if (V3) { P.line([[x, -H * grow], [x, H * grow]], { color: P.M.text, width: 1.4, dash: [4, 4], alpha: 0.75 }); return; }   // il vetro è già sul banco: qui il piano dove i raggi piegano
  const M = P.M, k = clamp(V / 12, -1, 1) * H * 0.13, t = 0.0022 + Math.max(0, -k) * 0.35, L = [], R = [];
  for (let j = -20; j <= 20; j++) { const u = j / 20, w = t + (k > 0 ? k * (1 - u * u) : -k * u * u); L.push([x - w, u * H * grow]); R.unshift([x + w, u * H * grow]); }
  medium(P, [...L, ...R], 1.9);
  P.poly([...L, ...R], { stroke: M.text, width: 1.8 });
  P.line([[x, -H * grow], [x, H * grow]], { color: 'muted', width: 1.2, dash: [4, 4], alpha: 0.7 });
}
// Freccia oggetto o immagine, dall'asse alla punta. Le immagini virtuali sono tratteggiate: lì la luce non passa.
function figure(P, x, h, color, { virtual = false, label, key, alpha = 1, grow = 1, below = false } = {}) {
  const [a, b] = P.S(x, h * grow), [, b0] = P.S(x, 0), len = Math.abs(b - b0);
  if (P.tilted && len > 3) figure3({ x, h: h * grow, color, alpha: alpha * (virtual ? 0.35 : 1) });   // in 3D le frecce sono piene; quelle virtuali velate, col contorno a tratti
  if (len > 3) { if (!P.tilted || virtual) P.arrow(x, 0, x, h * grow, { color, width: 4, head: Math.min(13, len * 0.45), dash: virtual ? [6, 5] : null, alpha, key }); }
  else P.circle(x, 0, 4, { fill: color, alpha });
  if (label) formula(P, a, below ? b0 + (h > 0 ? 36 : -36) : b + (h >= 0 ? -16 : 18), label, { size: 14, color, alpha: alpha * rate01(grow) });
}
// Quota orizzontale con graffa, tagliata al bordo dell'area visibile (a: estremo che può uscire).
function span(P, xa, xb, y, lab, color, grow, side) {
  const A = area(P), l = P.cam.toWorld(A.l + 10, 0)[0], r = P.cam.toWorld(A.r - 10, 0)[0], a = clamp(xa, l, r), b = clamp(xb, l, r);
  if (Math.abs(b - a) * P.cam.scale > 26) brace(P, [a, y], [b, y], lab, { side, gap: 2, color, grow, size: 15 });
}
// L'immagine cade fuori dalla vista: lo si dice al bordo, così i raggi non sembrano perdersi.
function offscreen(P, S, q, y, label) {
  const A = area(P), [x] = P.S(q, 0);
  if (!Number.isFinite(q) || (x > A.l && x < A.r)) return;
  const right = x >= A.r, w = `${label}=${cm(q * 100)}`;
  formula(P, right ? A.r - 6 : A.l + 6, P.S(0, y)[1], right ? `${w}\\ \\rightarrow` : `\\leftarrow\\ ${w}`, { size: 15, color: P.M.vec[K.q], align: right ? 'right' : 'left', alpha: S.grow('off', 0.5) });
}
const dashTo = (P, a, b, color, g, alpha = 0.7) => g > 0.01 && P.line([a, [a[0] + (b[0] - a[0]) * g, a[1] + (b[1] - a[1]) * g]], { color, width: 1.6, dash: [6, 6], alpha });

// Fin dove si disegna un raggio da a con pendenza m verso l'ascissa xe. In 3D si ferma sulla rotaia e, a destra, prima delle formule.
function runTo(P, a, m, xe, scene) {
  if (!P.tilted) return [xe, a[1] + m * (xe - a[0])];
  xe *= 1.15;   // la prospettiva avvicina il bordo: il raggio deve uscire dal quadro
  const s = Math.sign(xe - a[0]) || 1, A = area(P), wide = A.r > 700, yx = x => a[1] + m * (x - a[0]), top = wide ? 0.22 : 0.17, low = FLOOR[scene] + 0.012;
  if (wide && s > 0 && scene !== 'maker') { const xF = P.cam.toWorld(A.r - 335, 0)[0]; if (yx(xF) > 0.02 && xF > a[0] + 0.03) xe = Math.min(xe, xF); }
  if (m * s > 0) xe = s * Math.min(s * xe, s * (a[0] + (top - a[1]) / m)); else if (m * s < 0) xe = s * Math.min(s * xe, s * (a[0] + (low - a[1]) / m));
  return [xe, yx(xe)];
}

/* ---------------- 1 · Lente sottile ---------------- */

function drawThin(P, S, p, q, ui, V3) {
  const M = S.M, V = q.V, so = q.so / 100, h = q.h / 100, { x0, x1 } = P.cam.bounds(), I = conj(V, so, h), f = Math.abs(V) > 1e-3 ? 1 / V : null;
  const g1 = S.grow('r1', 0.6), g2 = S.grow('r2', 0.7, 0.5), g3 = S.grow('r3', 0.8, 1), virt = I.q < 0;
  axis(P);
  if (V3) benchThin(V, so, HL, S.grow('lens', 0.6));
  lens(P, 0, V, HL, S.grow('lens', 0.6), V3);
  for (const r of principal(V, so, h)) {
    if (r.y == null || Math.abs(r.y) > HL * 1.02) continue;      // passerebbe fuori dalla lente
    const c = M.vec[K[r.id]], a = [-so, h], b = [0, r.y];
    ray(P, a, b, { color: c, grow: g1, tip: 0.5 });
    ray(P, b, runTo(P, b, r.out, x1, 'thin'), { color: c, grow: g2, tip: 0.3 });
    if (virt) dashTo(P, b, I.q > x0 * 1.5 ? [I.q, I.hi] : [x0, r.y + r.out * x0], c, g3);
    // Il raggio «per il fuoco»: la parte che manca per arrivarci si prolunga a tratti.
    if (r.id === 'foc' && f != null) {
      if (f > 0 && so < f) dashTo(P, a, [-f, 0], c, g3, 0.45);
      if (f < 0) dashTo(P, b, [-f, 0], c, g3, 0.45);
    }
    if (r.id === 'par' && f < 0 && !virt) dashTo(P, b, [f, 0], c, g3);
  }
  if (f != null) {
    const F = M.vec[K.f], s = Math.abs(f), g = S.grow('F', 0.6);
    mark(P, -s, V > 0 ? 'F' : "F'", { color: F, alpha: g }); mark(P, s, V > 0 ? "F'" : 'F', { color: F, alpha: g });
    if (V > 0) { mark(P, -2 * s, '2F', { color: M.muted, alpha: g }); mark(P, 2 * s, "2F'", { color: M.muted, alpha: g }); }
  }
  figure(P, -so, h, M.vec[K.p], { label: '\\text{oggetto}', key: 'obj' });
  imageOf(P, S, I, g3, virt, h);
  if (p.showQ) {
    const y = -HL - (V3 ? 0.005 : 0.012), g = S.grow('quote', 0.7, 0.3);
    span(P, -so, 0, y, symVal(P, 'p', cm(p.so)), M.vec[K.p], g, -1);
    if (Number.isFinite(I.q)) span(P, virt ? I.q : 0, virt ? 0 : I.q, virt ? HL + 0.012 : y, symVal(P, 'q', cm(I.q * 100)), M.vec[K.q], g, virt ? 1 : -1);
  }
  if (f != null) P.handle(Math.abs(f), 0, ui.active === 'f');
  P.handle(-so, h, ui.active === 'obj');
}
function imageOf(P, S, I, g, virt, h) {
  const M = S.M, { y0, y1 } = P.cam.bounds();
  if (!Number.isFinite(I.q)) return;
  const A = area(P), [x] = P.S(I.q, 0);
  if (x > A.l && x < A.r) figure(P, I.q, clamp(I.hi, y0 * 2, y1 * 2), M.vec[K.q], { virtual: virt, key: 'img', alpha: g, below: P.tilted && virt && I.hi < h, label: virt ? '\\text{immagine virtuale}' : '\\text{immagine reale}' });
  offscreen(P, S, I.q, h > 0 ? 0.035 : -0.035, 'q');
}

/* ---------------- 2 · Specchi sferici ---------------- */
// Lo spazio dell'immagine reale è lo stesso dell'oggetto: q > 0 sta a sinistra, davanti allo specchio.
function drawMirror(P, S, p, q, ui, V3) {
  const M = S.M, V = q.W, c = V / 2, so = q.so / 100, h = q.h / 100, { x0, x1 } = P.cam.bounds(), I = conj(V, so, h), f = Math.abs(V) > 1e-3 ? 1 / V : null;
  const xs = y => -c * y * y / (1 + Math.sqrt(Math.max(0, 1 - c * c * y * y)));   // profilo dell'arco
  const g1 = S.grow('r1', 0.6), g2 = S.grow('r2', 0.7, 0.5), g3 = S.grow('r3', 0.8, 1), virt = I.q < 0, pts = [];
  axis(P, Math.max(0.16, virt && I.q > -0.3 ? 0.04 - I.q : 0, f < 0 ? 0.03 - 2 * f : 0));
  for (let k = -30; k <= 30; k++) { const y = HM * k / 30; pts.push([xs(y), y]); }
  // Il retro non riflette: tratteggio dietro l'arco.
  if (V3) benchMirror(xs, c, so, HM);
  else for (let k = -29; k <= 30; k += 2) { const y = HM * k / 30; P.line([[xs(y), y], [xs(y) + 0.008, y - 0.008]], { color: 'muted', width: 1.4 }); }
  if (!V3) P.line(pts, { color: M.text, width: 3 });
  for (const r of principal(V, so, h)) {
    if (r.y == null || Math.abs(r.y) > HM * 1.02) continue;
    const col = M.vec[K[r.id]], b = [xs(r.y), r.y], a = [-so, h];
    // Il raggio riflesso parte dall'arco e passa per il punto immagine; pendenze parassiali quando l'immagine è lontana.
    const m = Number.isFinite(I.q) && Math.abs(I.q) > 1e-6 ? (I.hi - r.y) / (-I.q - b[0]) : -r.out, at = x => [x, r.y + m * (x - b[0])];
    ray(P, a, b, { color: col, grow: g1, tip: 0.5 });
    ray(P, b, runTo(P, b, m, x0, 'mirror'), { color: col, grow: g2, tip: 0.3 });
    if (virt) dashTo(P, b, -I.q < x1 * 1.5 ? [-I.q, I.hi] : at(x1), col, g3);
    if (r.id === 'foc' && f != null) {
      if (f > 0 && so < f) dashTo(P, a, [-f, 0], col, g3, 0.45);
      if (f < 0) dashTo(P, b, [-f, 0], col, g3, 0.45);
    }
  }
  if (f != null) { const g = S.grow('F', 0.6); mark(P, -f, 'F', { color: M.vec[K.f], alpha: g }); mark(P, -2 * f, 'C', { color: M.muted, alpha: g }); }
  figure(P, -so, h, M.vec[K.p], { label: '\\text{oggetto}', key: 'obj' });
  const J = { q: -I.q, hi: I.hi };
  if (Number.isFinite(I.q)) {
    const A = area(P), [x] = P.S(J.q, 0), { y0, y1 } = P.cam.bounds();
    if (x > A.l && x < A.r) figure(P, J.q, clamp(J.hi, y0 * 2, y1 * 2), M.vec[K.q], { virtual: virt, key: 'img', alpha: g3, below: virt, label: virt ? '\\text{immagine virtuale}' : '\\text{immagine reale}' });
    else formula(P, x >= A.r ? A.r - 6 : A.l + 6, P.S(0, 0.035)[1], x >= A.r ? `q=${cm(I.q * 100)}\\ \\rightarrow` : `\\leftarrow\\ q=${cm(I.q * 100)}`, { size: 15, color: M.vec[K.q], align: x >= A.r ? 'right' : 'left', alpha: S.grow('off', 0.5) });
  }
  if (p.showQ) {
    const top = V3 && P.cam.w > 700, y = -HM - (V3 ? 0.007 : 0.012), g = S.grow('quote', 0.7, 0.3);
    span(P, -so, 0, y, symVal(P, 'p', cm(p.so)), M.vec[K.p], g, -1);
    if (Number.isFinite(I.q)) span(P, virt ? 0 : J.q, virt ? J.q : 0, virt && !top ? (so < 0.12 ? y - 0.04 : y) : HM + 0.012, symVal(P, 'q', cm(I.q * 100)), M.vec[K.q], g, virt && !top ? -1 : 1);
  }
  if (f != null) P.handle(-f, 0, ui.active === 'f');
  P.handle(-so, h, ui.active === 'obj');
}

/* ---------------- 3 · Costruttore di lenti ---------------- */

const nTag = n => { const m = MATERIALS[materialOf(n)]?.label; return m ? `\\text{${m}}\\ \\ ` : ''; };
function drawMaker(P, S, p, q, ui, V3) {
  const M = S.M, { x0, x1, y0, y1 } = P.cam.bounds(), { nl, nm, b } = q, L = lensShape(q.C1, q.C2, AM), V = makerV(nl, nm, q.C1, q.C2), col = M.vec[K.light];
  const g1 = S.grow('r1', 0.6), g2 = S.grow('r2', 0.4, 0.5), g3 = S.grow('r3', 0.8, 0.8), f = Math.abs(V) > 1e-3 ? 1 / V : null;
  if (V3) benchMaker(q, L, AM); else medium(P, [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], nm);
  if (V3) ; else if (nl > nm) medium(P, L.poly, 1 + (nl - nm) * 1.6); else P.poly(L.poly, { fill: M.bg, alpha: Math.min(0.75, (nm - nl) * 1.6) });
  axis(P);
  if (!V3) P.poly(L.poly, { stroke: M.text, width: 2.2 });
  const start = V3 ? SRC_X : P.cam.toWorld(0, 0)[0];
  for (const k of [-1, -2 / 3, -1 / 3, 0, 1 / 3, 2 / 3, 1]) {
    const y = k * b / 100, r = traceLens(q.C1, q.C2, L.tc, nl, nm, y);
    ray(P, [start, y], r.a, { color: col, grow: g1, width: 2.6, tip: 0.6 });
    if (!r.b) continue;
    ray(P, r.a, r.b, { color: col, grow: g2, width: 2.6, tip: null });
    if (!r.d) continue;
    ray(P, r.b, runTo(P, r.b, r.d[1] / r.d[0], x1, 'maker'), { color: col, grow: g3, width: 2.6, tip: 0.35 });
    // Lente divergente: i prolungamenti all'indietro si incontrano nel fuoco virtuale.
    if (V < -1e-3 && k) { const e = Math.max(x0, r.b[0] - r.b[1] * r.d[0] / r.d[1]); dashTo(P, r.b, [e, r.b[1] + r.d[1] / r.d[0] * (e - r.b[0])], col, g3, 0.55); }
  }
  const A = area(P);
  if (f != null) {
    const [x] = P.S(f, 0), g = S.grow('F', 0.7, 1);
    if (x > A.l && x < A.r) {
      mark(P, f, "F'", { color: M.vec[K.f], alpha: g });
      if (p.showQ) span(P, Math.min(0, f), Math.max(0, f), -AM - 0.012, symVal(P, 'f', cm(100 * f)), M.vec[K.f], g, -1);
    } else offscreenF(P, S, f, A);
  }
  // Centri di curvatura: la faccia è un pezzo della sfera con quel centro.
  if (p.showC) for (const [c, x, n] of [[q.C1, -L.tc / 2, 1], [q.C2, L.tc / 2, 2]]) {
    if (Math.abs(c) < 0.5) continue;
    const X = x + 1 / c, [a] = P.S(X, 0), e = [(n === 1 ? L.x1 : L.x2)(AM * 0.8), AM * 0.8];
    if (a < A.l || a > A.r) continue;
    P.line([[X, 0], e], { color: 'muted', width: 1.3, dash: [3, 4], alpha: 0.8 });
    mark(P, X, `C_${n}`, { color: M.muted, dy: -17 });
    const [ex, ey] = P.S(...e), [cx, cy] = P.S(X, 0);
    tex(P, ex + (cx - ex) * 0.62, ey + (cy - ey) * 0.62 - 14, `R_${n}`, { size: 14, color: M.muted, halo: M.bg });
  }
  const top = P.S(0, AM)[1] - 18;
  formula(P, P.S(0, 0)[0], top, `${nTag(p.nl)}n=${tn(p.nl, 2)}`, { size: 15, color: M.text });
  formula(P, A.r - 8, A.b - 14, `${nTag(p.nm)}n_0=${tn(p.nm, 2)}`, { size: 15, color: M.muted, align: 'right' });
  if (!V3) P.handle(start + 60 / P.cam.scale + (A.l / P.cam.scale), b / 100, ui.active === 'b');
}
function offscreenF(P, S, f, A) {
  const r = f > 0, w = `f=${cm(100 * f)}`;
  formula(P, r ? A.r - 6 : A.l + 6, P.S(0, P.tilted && !r ? 0.078 : 0)[1] - (P.tilted && !r ? 0 : 24), r ? `${w}\\ \\rightarrow` : `\\leftarrow\\ ${w}`, { size: 15, color: P.M.vec[K.f], align: r ? 'right' : 'left', alpha: S.grow('off', 0.5) });
}

/* ---------------- 4 · Due lenti in serie ---------------- */

function drawTwo(P, S, p, q, ui, V3) {
  const M = S.M, far = isFar(p), so = far ? Infinity : q.s1 / 100, h = q.h1 / 100, d = q.d / 100, { x0, x1 } = P.cam.bounds();
  const Z = twoLenses(q.V1, q.V2, d, so, h, Math.tan(q.al * deg)), col = M.vec[K.light], fin = Number.isFinite, A = area(P), see = x => { const [a] = P.S(x, 0); return a > A.l && a < A.r; };
  const g1 = S.grow('r1', 0.5), g2 = S.grow('r2', 0.5, 0.4), g3 = S.grow('r3', 0.6, 0.8), g4 = S.grow('r4', 0.8, 1.3);
  axis(P);
  if (V3) benchTwo(q.V1, q.V2, d, so, H2, S.grow('l1', 0.6), S.grow('l2', 0.6));
  lens(P, 0, q.V1, H2, S.grow('l1', 0.6), V3); lens(P, d, q.V2, H2, S.grow('l2', 0.6), V3);
  tex(P, P.S(0, H2)[0] - (V3 ? 22 : 0), P.S(0, H2)[1] + (V3 ? 12 : -16), 'L_1', { size: 16, color: M.text, halo: M.bg });
  tex(P, P.S(d, H2)[0] - (V3 ? 22 : 0), P.S(0, H2)[1] + (V3 ? 12 : -16), 'L_2', { size: 16, color: M.text, halo: M.bg });
  // Solo raggi che attraversano davvero tutte e due le lenti, e non troppo inclinati.
  const lim = far ? H2 * 0.55 : Math.min(H2, so * 0.45), W = Z.span(lim, H2 * 0.96), virt = Z.q2 < 0;
  if (W) for (const k of [0, 0.5, 1]) {
    const y = W[0] + (W[1] - W[0]) * k, r = Z.ray(y), a = far ? [x0, y - r.s * x0 * 1] : [-so, h], b = [0, y], c = [d, r.y2];
    if (far) a[1] = y + r.s * x0;
    ray(P, a, b, { color: col, grow: g1, tip: far ? 0.7 : 0.5, width: 2.6 });
    ray(P, b, c, { color: col, grow: g2, tip: 0.35, width: 2.6 });
    ray(P, c, runTo(P, c, r.s2, x1, 'two'), { color: col, grow: g3, tip: 0.35, width: 2.6 });
    // Prolungamenti: verso l'immagine intermedia mancata e verso l'immagine finale virtuale.
    if (fin(Z.q1) && Z.q1 > d) dashTo(P, c, [Z.q1, Z.h1], M.vec[K.mid], g3, 0.55);
    if (fin(Z.q1) && Z.q1 < 0) dashTo(P, b, [Math.max(Z.q1, x0), y + r.s1 * Math.max(Z.q1, x0)], M.vec[K.mid], g3, 0.55);
    if (virt) { const e = Math.max(d + (fin(Z.q2) ? Z.q2 : x0), x0); dashTo(P, c, [e, r.y2 + r.s2 * (e - d)], M.vec[K.q], g4, 0.55); }
  } else formula(P, P.S(d, 0)[0], P.S(0, -H2)[1] + 24, '\\text{nessun raggio entra in }L_2', { size: 15, color: M.vec[K.f] });
  const F = M.vec[K.f];
  for (const [x, V, n] of [[0, q.V1, 1], [d, q.V2, 2]]) {
    const f = Math.abs(1 / V), y = n === 1 ? 19 : -17;
    if (n === 1) mark(P, x + f, 'F_1', { color: F, dy: y }); else mark(P, x - f, 'F_2', { color: F, dy: y });
  }
  if (!far) figure(P, -so, h, M.vec[K.p], { label: '\\text{oggetto}', key: 'obj' });
  else formula(P, A.l + 8, P.S(0, H2)[1] - 16, '\\text{oggetto lontanissimo}', { size: 14, color: M.vec[K.p], align: 'left' });
  if (fin(Z.q1) && see(Z.q1)) figure(P, Z.q1, Z.h1, M.vec[K.mid], { key: 'mid', alpha: g3, virtual: Z.q1 > d || Z.q1 < 0, label: 'I_1' });
  if (fin(Z.q2)) {
    if (see(d + Z.q2)) figure(P, d + Z.q2, clamp(Z.h2, -0.6, 0.6), M.vec[K.q], { key: 'img', alpha: g4, virtual: virt, below: !!V3 && Z.h2 > 0, label: virt ? '\\text{immagine virtuale}' : '\\text{immagine reale}' });
    else { const r = Z.q2 > 0; formula(P, r ? A.r - 6 : A.l + 6, P.S(0, -0.03)[1], r ? `q_2=${cm(Z.q2 * 100)}\\ \\rightarrow` : `\\leftarrow\\ q_2=${cm(Z.q2 * 100)}`, { size: 15, color: M.vec[K.q], align: r ? 'right' : 'left', alpha: S.grow('off', 0.5) }); }
  }
  if (p.showQ) {
    const g = S.grow('quote', 0.7, 0.3);
    span(P, 0, d, -H2 - 0.012, symVal(P, 'd', cm(p.d)), M.text, g, -1);
    if (!far) span(P, -so, 0, -H2 - 0.012, symVal(P, 'p', cm(p.s1)), M.vec[K.p], g, -1);
  }
  P.handle(d, -H2, ui.active === 'd');
  if (!far) P.handle(-so, h, ui.active === 'obj');
}

const CAM = { thin: [6, 8], mirror: [6, 10], maker: [6, 8], two: [6, 7] };   // camera di partenza: poco inclinata, un po' da sinistra (si vede la faccia dello specchio)
const DRAW = { thin: drawThin, mirror: drawMirror, maker: drawMaker, two: drawTwo };

/* ---------------- Condizioni sulla scena ---------------- */

const T = s => `\\text{${s}}`;
const NOTE = {
  // Lente convergente o specchio concavo: la posizione dell'oggetto rispetto a f e 2f decide tutto.
  conv(so, f, mir) {
    const two = mir ? 'C' : '2F', a = `p=${cm(so)}`, F = `f=${cm(f)}`, D2 = `2f=${cm(2 * f)}`;
    if (near(so, f)) return { key: 'inf', color: K.f, title: T('Oggetto nel fuoco: immagine all’infinito'), why: `${a}=f` };
    if (near(so, 2 * f)) return { key: 'eq', color: K.q, title: `${T('Oggetto in ')}${two}${T(': immagine reale, grande uguale')}`, why: `${a}=2f` };
    if (so > 2 * f) return { key: 'small', color: K.q, title: `${T('Oltre ')}${two}${T(': immagine reale rimpicciolita')}`, why: `${a}>${D2}` };
    if (so > f) return { key: 'big', color: K.q, title: `${T('Tra ')}F${T(' e ')}${two}${T(': immagine reale ingrandita')}`, why: `${F}<${a}<${D2}` };
    return { key: 'virt', color: K.mid, title: T('Dentro il fuoco: immagine virtuale ingrandita'), why: `${a}<${F}` };
  },
  maker(p) {
    const V = makerV(p.nl, p.nm, c1Of(p), c2Of(p)), a = `n=${tn(p.nl, 2)}`, b = `n_0=${tn(p.nm, 2)}`;
    if (near(p.nl, p.nm)) return { key: 'same', title: T('Stessi indici: la lente non si vede'), why: `${a}=n_0` };
    if (Math.abs(V) < 1e-6) return { key: 'flat', title: T('Curvature uguali: nessun fuoco'), why: '\\frac{1}{R_1}=\\frac{1}{R_2}' };
    const inv = p.nl < p.nm, con = V > 0, why = inv ? `${a}<${b}` : `${a}>${b}`;
    if (inv) return { key: con ? 'invC' : 'invD', color: K.f, title: T(con ? 'Mezzo più denso della lente: ora converge' : 'Mezzo più denso della lente: ora diverge'), why };
    return { key: con ? 'conv' : 'div', color: con ? K.q : K.mid, title: T(con ? 'Lente convergente' : 'Lente divergente'), why };
  },
  two(p) {
    const Z = sysOf(p), f1 = f1Of(p), f2 = f2Of(p), d = `d=${cm(p.d)}`, sum = `f_1+f_2=${cm(f1 + f2)}`;
    const real = Z.q2 > 0, end = T(real ? 'Immagine finale reale' : 'Immagine finale virtuale');
    if (isFar(p)) {
      if (near(p.d, f1 + f2)) return { key: 'tele', color: K.f, title: T(f2 < 0 || f1 < 0 ? 'Cannocchiale di Galileo: raggi paralleli in uscita' : 'Cannocchiale di Keplero: raggi paralleli in uscita'), why: `${d}=f_1+f_2` };
      return { key: 'tele' + real, color: real ? K.q : K.mid, title: end, why: `${d}${p.d > f1 + f2 ? '>' : '<'}${sum}` };
    }
    if (!Number.isFinite(Z.q1)) return { key: 'par', color: K.f, title: T('Raggi paralleli tra le due lenti'), why: `p=${cm(p.s1)}=f_1` };
    const p2 = Z.p2 * 100, a = `p_2=d-q_1=${cm(p2)}`;
    if (!Number.isFinite(Z.q2)) return { key: 'inf', color: K.f, title: T('Immagine finale all’infinito: occhio riposato'), why: `${a}=f_2` };
    if (near(p2, 0)) return { key: 'zero', color: K.q, title: T('I₁ cade sulla seconda lente'), why: a + '' };
    if (p2 < 0) return { key: 'vo' + real, color: real ? K.q : K.mid, title: `I_1${T(' oltre ')}L_2${T(real ? ': immagine finale reale' : ': immagine finale virtuale')}`, why: `${a}<0` };
    if (f2 > 0 && p2 < f2) return { key: 'eyep', color: K.mid, title: `L_2${T(' fa da lente d’ingrandimento')}`, why: `${a}<f_2=${cm(f2)}` };
    return { key: 'ro' + real, color: real ? K.q : K.mid, title: end, why: f2 > 0 ? `${a}>f_2=${cm(f2)}` : `f_2=${cm(f2)}<0` };
  },
};

/* ---------------- Esperimento ---------------- */

const kinds = [{ value: 'conv', label: 'Convergente' }, { value: 'div', label: 'Divergente' }];
const faces = [{ value: 'convex', label: 'Convessa' }, { value: 'flat', label: 'Piana' }, { value: 'concave', label: 'Concava' }];
const pr = (label, scene, values) => ({ label, values: { scene, forScene: scene, ...START[scene], ...values } });

export default {
  id: 'lenses',
  title: 'Lenti',
  subtitle: 'Lente sottile, costruttore di lenti e strumenti ottici',
  noSim: true,
  keepPanels: ['formulas'],
  gridLabels: false,
  drawBackground(ctx, cam, colors) {
    if (ctx.canvas.isConnected) { back(ctx, cam, colors); return; }
    ctx.fillStyle = palette(colors).bg; ctx.fillRect(0, 0, cam.w, cam.h);   // istantanee: disegno piatto su fondo pieno
  },
  orbit(dx, dy, p) { return orbit3d('lenses', !!p.show3d && !deriving, dx, dy); },

  params: [
    { key: 'scene', type: 'select', label: 'Situazione', value: 'thin', refit: true, options: [
      { value: 'thin', label: 'Lente sottile' }, { value: 'maker', label: 'Costruttore' },
      { value: 'two', label: 'Due lenti' },   // gli specchi sono in mirrors.js, sulle stesse scene
    ] },
    { key: 'forScene', hidden: true, value: 'thin' },   // situazione a cui si riferiscono i valori
    { key: 'kind', showIf: isT, type: 'select', label: 'Lente', value: 'conv', options: kinds },
    { key: 'mk', showIf: isS, type: 'select', label: 'Specchio', value: 'concave', options: [{ value: 'concave', label: 'Concavo' }, { value: 'convex', label: 'Convesso' }] },
    { key: 'so', showIf: p => isT(p) || isS(p), label: 'Distanza dell’oggetto p', short: 'p', unit: 'cm', min: 2, max: 50, step: 0.5, value: 30, quick: true },
    { key: 'f', showIf: isT, label: 'Distanza focale |f|', short: '|f|', unit: 'cm', min: 4, max: 20, step: 0.5, value: 10, quick: true },
    { key: 'R', showIf: isS, label: 'Raggio di curvatura |R|', short: '|R|', unit: 'cm', min: 16, max: 50, step: 1, value: 20, quick: true },
    { key: 'h', showIf: p => isT(p) || isS(p), label: 'Altezza dell’oggetto h', short: 'h', unit: 'cm', min: 1, max: 8, step: 0.5, value: 5, quick: true },
    { key: 'nl', showIf: isM, label: 'Indice della lente n', unit: '', min: 1, max: 2, step: 0.01, value: 1.52, quick: true },
    { key: 'nm', showIf: isM, label: 'Indice del mezzo n₀', unit: '', min: 1, max: 2, step: 0.01, value: 1, quick: true },
    { key: 'c1', showIf: isM, type: 'select', label: 'Faccia 1 (a sinistra)', value: 'convex', options: faces },
    { key: 'r1', showIf: p => isM(p) && p.c1 !== 'flat', label: 'Raggio |R₁|', short: '|R₁|', unit: 'cm', min: 15, max: 60, step: 1, value: 20, quick: true },
    { key: 'c2', showIf: isM, type: 'select', label: 'Faccia 2 (a destra)', value: 'convex', options: faces },
    { key: 'r2', showIf: p => isM(p) && p.c2 !== 'flat', label: 'Raggio |R₂|', short: '|R₂|', unit: 'cm', min: 15, max: 60, step: 1, value: 20, quick: true },
    { key: 'b', showIf: isM, label: 'Semilarghezza del fascio', unit: 'cm', min: 0.5, max: 4.5, step: 0.5, value: 3 },
    { key: 'far', showIf: isW, type: 'select', label: 'Oggetto', value: 'near', options: [{ value: 'near', label: 'Vicino' }, { value: 'far', label: 'Lontanissimo' }] },
    { key: 's1', showIf: p => isW(p) && !isFar(p), label: 'Distanza dell’oggetto p', short: 'p', unit: 'cm', min: 2, max: 24, step: 0.5, value: 15, quick: true },
    { key: 'h1', showIf: p => isW(p) && !isFar(p), label: 'Altezza dell’oggetto h', short: 'h', unit: 'cm', min: 0.5, max: 4, step: 0.5, value: 2 },
    { key: 'al', showIf: p => isW(p) && isFar(p), label: 'Angolo dei raggi α', unit: '°', min: 0.5, max: 4, step: 0.5, value: 2.5 },
    { key: 'k1', showIf: isW, type: 'select', label: 'Prima lente', value: 'conv', options: kinds },
    { key: 'f1', showIf: isW, label: 'Distanza focale |f₁|', short: '|f₁|', unit: 'cm', min: 2, max: 40, step: 0.5, value: 10, quick: true },
    { key: 'k2', showIf: isW, type: 'select', label: 'Seconda lente', value: 'conv', options: kinds },
    { key: 'f2', showIf: isW, label: 'Distanza focale |f₂|', short: '|f₂|', unit: 'cm', min: 2, max: 20, step: 0.5, value: 10, quick: true },
    { key: 'd', showIf: isW, label: 'Distanza tra le lenti d', unit: 'cm', min: 4, max: 60, step: 0.5, value: 50, quick: true },
    { key: 'show3d', type: 'toggle', label: 'Vista 3D', value: true, live: true, refit: true },
    { key: 'showQ', type: 'toggle', label: 'Distanze sulla scena', icon: 'wedge', value: true, live: true },
    { key: 'showC', showIf: isM, type: 'toggle', label: 'Centri di curvatura', icon: 'trace', value: true, live: true },
  ],

  presets: [
    pr('Oggetto oltre 2F', 'thin', { so: 30 }),
    pr('Oggetto in 2F', 'thin', { so: 20 }),
    pr('Oggetto tra F e 2F', 'thin', { so: 15 }),
    pr('Oggetto nel fuoco', 'thin', { so: 10 }),
    pr('Dentro il fuoco: lente d’ingrandimento', 'thin', { so: 6, h: 3 }),
    pr('Lente divergente', 'thin', { kind: 'div', so: 20 }),
    pr('Due lenti in serie', 'two', {}),
    pr('Microscopio', 'two', { f1: 4, f2: 8, d: 28, s1: 5, h1: 1 }),
    pr('Cannocchiale di Keplero', 'two', { far: 'far', f1: 30, f2: 6, d: 36 }),
    pr('Cannocchiale di Galileo', 'two', { far: 'far', f1: 30, k2: 'div', f2: 6, d: 24 }),
  ],

  view(p) {
    const v = { thin: { xmin: -0.5, xmax: 0.44, ymin: -0.24, ymax: 0.253 }, mirror: { xmin: -0.56, xmax: 0.3, ymin: -0.24, ymax: 0.24 }, maker: { xmin: -0.22, xmax: 0.42, ymin: -0.115, ymax: 0.175 }, two: { xmin: -0.28, xmax: 0.78, ymin: -0.23, ymax: 0.35 } }[p.scene];
    if (!p.show3d) return v;
    // In 3D la rotaia resta sopra la condizione; sullo schermo stretto si inquadra da vicino e le formule stanno sopra.
    if (typeof innerWidth === 'number' && innerWidth <= 680) return { room: isS(p) ? { top: 170, bottom: 125 } : { top: 150, bottom: isM(p) || isW(p) ? 40 : 120 }, ...{ thin: { xmin: -Math.max(0.34, p.so / 100 + 0.04), xmax: 0.32, ymin: -0.21, ymax: 0.17 }, mirror: { xmin: -Math.max(0.34, p.so / 100 + 0.04), xmax: 0.17, ymin: -0.2, ymax: 0.15 },
      maker: { xmin: -0.27, xmax: 0.3, ymin: -0.115, ymax: 0.09 }, two: { xmin: -0.2, xmax: 0.76, ymin: -0.15, ymax: 0.12 } }[p.scene] };
    return { thin: { xmin: -0.6, xmax: 0.63, ymin: -0.31, ymax: 0.285 }, mirror: { xmin: -0.57, xmax: 0.56, ymin: -0.3, ymax: 0.27 }, maker: { xmin: -0.29, xmax: 0.42, ymin: -0.18, ymax: 0.185 }, two: typeof innerWidth === 'number' && innerWidth < 1200 ? { xmin: -0.29, xmax: 0.79, ymin: -0.23, ymax: 0.35 } : { xmin: -0.29, xmax: 0.79, ymin: -0.27, ymax: 0.31 } }[p.scene];
  },

  init(p) { sync(p); return { t: 0 }; },
  step() {},
  sample: () => ({ t: 0 }),
  graphs: [],

  handles(s, p) { return this.grips(p).map(h => { if (!p.show3d || !view3) return h; const [x, y] = view3.p(h.x, h.y, 0); return { ...h, x, y }; }); },
  grips(p) {
    if (deriving || isM(p)) return [];
    if (isW(p)) return [...(isFar(p) ? [] : [{ id: 'obj', x: -p.s1 / 100, y: p.h1 / 100, r: 30 }]), { id: 'd', x: p.d / 100, y: -H2, r: 30 }];
    const f = isT(p) ? p.f / 100 : -ROf(p) / 200;
    return [{ id: 'obj', x: -p.so / 100, y: p.h / 100, r: 30 }, { id: 'f', x: f, y: 0, r: 26 }];
  },

  drag(id, wx, wy, p) {
    if (p.show3d && view3) [wx, wy] = view3.unproject(wx, wy, 0);
    const half = v => Math.round(v * 200) / 2;
    if (id === 'obj' && isW(p)) { p.s1 = clamp(half(-wx), 2, 24); p.h1 = clamp(half(wy), 0.5, 4); }
    else if (id === 'obj') { p.so = clamp(half(-wx), 2, 50); p.h = clamp(half(wy), 1, 8); }
    if (id === 'f' && isT(p)) p.f = clamp(half(wx), 4, 20);
    if (id === 'f' && isS(p)) p.R = clamp(Math.round(Math.abs(wx) * 200), 16, 50);
    if (id === 'd') p.d = clamp(half(wx), 4, 60);
  },

  mount() { stage.reset(); deriving = null; },

  draw(P, s, p, ui) {
    const S = stage.begin(P, ui);
    if (!ui.snapshot) deriving = ui.deriving ?? null;
    // Vista 3D: raggi, quote e scritte stanno nel piano z = 0 e si proiettano con la camera; le figure delle dimostrazioni restano piatte.
    const proof = ui.deriving && ['conj', 'maker'].includes(ui.deriving.id), [pitch, yaw] = CAM[p.scene];
    const V0 = S.snap ? null : camera3d(S, 'lenses', !!p.show3d && !proof, pitch * deg, yaw * deg), V3 = !proof && V0?.tilt() > 0.001 ? V0 : null, S0 = P.S;
    if (!S.snap) view3 = V3;
    if (ui.deriving) {
      const F = { conj: drawConj, maker: drawMakerProof }[ui.deriving.id];
      if (F) { F(P, S, ui.deriving.step, area(P), K); return; }
    }
    // Si inseguono vergenze e curvature, non le distanze focali: da convergente a divergente si passa per la lente piatta.
    const goal = { V: 100 / fOf(p), W: 200 / ROf(p), so: p.so, h: p.h, C1: c1Of(p), C2: c2Of(p), nl: p.nl, nm: p.nm, b: p.b, V1: 100 / f1Of(p), V2: 100 / f2Of(p), d: p.d, s1: p.s1, h1: p.h1, al: p.al };
    const keys = Object.keys(goal), v = S.smooth('p:' + p.scene, keys.map(k => goal[k]), 0.09, !!ui.active);
    const q = Object.fromEntries(keys.map((k, j) => [k, Math.abs(v[j] - goal[k]) < 1e-3 ? goal[k] : v[j]]));
    if (V3) { P.flat = S0.bind(P); P.S = (x, y) => P.flat(...V3.p(x, y, 0)); P.tilted = true; P.beams = []; }
    DRAW[p.scene](P, S, p, q, ui, V3);
    if (V3) { lightUp(P); P.S = S0; P.tilted = false; }
  },

  // Senza simulazione «Annota» sta più in alto: la scritta sale di altrettanto.
  regime(s, p) { const c = this.note(p); return c && { up: document.body.classList.contains('guided') ? 0 : 28, ...c }; },
  note(p) {
    if (isM(p)) return NOTE.maker(p);
    if (isW(p)) return NOTE.two(p);
    if (isT(p)) return p.kind === 'conv' ? NOTE.conv(p.so, p.f, false) : { key: 'div', color: K.mid, title: T('Lente divergente: immagine sempre virtuale'), why: `f=${cm(-p.f)}<0` };
    return p.mk === 'concave' ? NOTE.conv(p.so, p.R / 2, true) : { key: 'cvx', color: K.mid, title: T('Specchio convesso: immagine sempre virtuale'), why: `f=${cm(-p.R / 2)}<0` };
  },

  formulas(s, p) {
    const cp = C(K.p, 'p'), cq = C(K.q, 'q'), cf = C(K.f, 'f');
    if (isT(p) || isS(p)) {
      const f = isT(p) ? fOf(p) : ROf(p) / 2, I = conj(100 / f, p.so / 100), q = I.q * 100, fin = Number.isFinite(q);
      return [
        isS(p) && { h: 'Fuoco dello specchio' }, isS(p) && { key: true, tex: `${cf}=\\dfrac{R}{2}=${cm(f)}` },
        { h: 'Punti coniugati' }, { key: true, tex: `\\dfrac{1}{${cp}}+\\dfrac{1}{${cq}}=\\dfrac{1}{${cf}}` },
        fin ? { key: true, tex: `${cq}=\\dfrac{${cp}\\,${cf}}{${cp}-${cf}}=${cm(q)}` } : { key: true, tex: `${cp}=${cf}:\\ ${cq}\\to\\infty`, cls: 'warn' },
        { h: 'Ingrandimento' },
        fin ? { key: true, tex: `G=\\dfrac{h'}{h}=-\\dfrac{${cq}}{${cp}}=${num(I.G)}` } : { tex: 'G\\ \\text{non definito: i raggi escono paralleli}' },
        fin && { tex: `h'=G\\,h=${cm(I.G * p.h, 2)}\\quad\\text{(${I.G < 0 ? 'capovolta' : 'diritta'}, ${q > 0 ? 'reale' : 'virtuale'})}` },
        isT(p) && { h: 'Potere della lente' }, isT(p) && { tex: `V=\\dfrac{1}{${cf}}=${tn(100 / f, 1)}\\ \\text{diottrie}` },
      ].filter(Boolean);
    }
    if (isM(p)) {
      const c1 = c1Of(p), c2 = c2Of(p), V = makerV(p.nl, p.nm, c1, c2), L = lensShape(c1, c2, AM), R = (c, n) => `R_${n}${Math.abs(c) < 1e-9 ? '=\\infty' : `=${cm(100 / c, 0)}`}`;
      const no = Math.abs(V) < 1e-6, X = y => { const x = crossX(c1, c2, L.tc, p.nl, p.nm, y); return x != null && Number.isFinite(x) && Math.abs(x) < 50 ? cm(100 * x) : '\\infty'; };
      return [
        { h: 'Equazione del costruttore di lenti' },
        { key: true, tex: `\\dfrac{1}{${cf}}=\\left(\\dfrac{n}{n_0}-1\\right)\\left(\\dfrac{1}{R_1}-\\dfrac{1}{R_2}\\right)` },
        no ? { key: true, tex: `\\dfrac{1}{${cf}}=0:\\ \\text{nessuna deviazione}`, cls: 'warn' } : { key: true, tex: `${cf}=${cm(100 / V)}\\qquad V=${tn(V, 1)}\\ \\text{diottrie}` },
        { h: 'Raggi con segno (positivi se il centro è a destra)' }, { tex: `${R(c1, 1)}\\qquad ${R(c2, 2)}` },
        !no && { h: 'Lente vera, con il suo spessore' },
        !no && { tex: `\\text{raggi vicini all’asse: }${X(1e-5)}\\text{ dal centro}` },
        !no && { tex: `\\text{raggi al bordo del fascio: }${X(p.b / 100)}` },
      ].filter(Boolean);
    }
    const Z = sysOf(p), f1 = f1Of(p), f2 = f2Of(p), F1 = C(K.f, 'f_1'), F2 = C(K.f, 'f_2'), q1 = C(K.mid, 'q_1'), p2 = C(K.mid, 'p_2'), q2 = C(K.q, 'q_2'), fin = Number.isFinite;
    const end = fin(Z.q2) ? { key: true, tex: `\\dfrac{1}{${q2}}=\\dfrac{1}{${F2}}-\\dfrac{1}{${p2}}\\ \\Rightarrow\\ ${q2}=${cm(Z.q2 * 100)}` } : { key: true, tex: `${p2}=${F2}:\\ ${q2}\\to\\infty` };
    const zero = Math.abs(Z.p2) < 1e-9;
    if (isFar(p)) return [
      { h: 'Prima lente' }, { tex: `${q1}=${F1}=${cm(f1)}` }, { h: 'Seconda lente' }, { tex: `${p2}=d-${q1}=${cm(Z.p2 * 100)}` }, zero ? { tex: `${q2}=0` } : end,
      { h: 'Ingrandimento angolare' },
      near(p.d, f1 + f2) ? { key: true, tex: `M=-\\dfrac{${F1}}{${F2}}=${num(-f1 / f2)}` } : { key: true, tex: `\\text{cannocchiale: }d=${F1}+${F2}=${cm(f1 + f2)}` },
    ];
    const G1 = fin(Z.q1) ? -Z.q1 * 100 / p.s1 : null, G = fin(Z.q2) ? Z.h2 * 100 / p.h1 : null, eyep = f2 > 0 && Z.p2 > 0 && Z.q1 > 0 && !fin(Z.q2);
    return [
      { h: 'Prima lente' }, fin(Z.q1) ? { key: true, tex: `${q1}=\\dfrac{${cp}\\,${F1}}{${cp}-${F1}}=${cm(Z.q1 * 100)}` } : { key: true, tex: `${cp}=${F1}:\\ ${q1}\\to\\infty` },
      { h: 'Seconda lente: I₁ è il suo oggetto' }, fin(Z.q1) && { key: true, tex: `${p2}=d-${q1}=${cm(Z.p2 * 100)}` },
      !fin(Z.q1) ? { key: true, tex: `${q2}=${F2}=${cm(f2)}` } : zero ? { tex: `${q2}=0` } : end,
      { h: 'Ingrandimento' },
      G != null && G1 != null && { key: true, tex: `G=G_1 G_2=${num(G)}` },
      G != null && G1 == null && { key: true, tex: `G=-\\dfrac{${F2}}{${F1}}=${num(G)}` },
      G1 != null && G != null && !zero && { tex: `G_1=-\\dfrac{${q1}}{${cp}}=${num(G1)}\\qquad G_2=-\\dfrac{${q2}}{${p2}}=${num(-Z.q2 / Z.p2)}` },
      eyep && { key: true, tex: `M=G_1\\cdot\\dfrac{25\\ \\mathrm{cm}}{${F2}}=${num(G1 * EYE / f2)}` },
    ].filter(Boolean);
  },

  derivation: () => derivations(K, CT),

  theory: `
<h2>Lenti</h2>
<p>Una lente <b>sottile</b> piega i raggi in un solo piano, quello tratteggiato. I raggi paralleli all'asse si incontrano nel <b>fuoco</b> (lente convergente, $f &gt; 0$) oppure escono come se venissero dal fuoco (lente divergente, $f &lt; 0$).</p>
$$\\frac{1}{p} + \\frac{1}{q} = \\frac{1}{f} \\qquad G = \\frac{h'}{h} = -\\frac{q}{p}$$
<p>$p$ è la distanza dell'oggetto, $q$ quella dell'immagine. Se $q &gt; 0$ l'immagine è <b>reale</b>: i raggi ci passano davvero e si può raccogliere su uno schermo. Se $q &lt; 0$ è <b>virtuale</b>: si incontrano solo i prolungamenti. $G &lt; 0$ vuol dire capovolta.</p>

<h3>I tre raggi principali</h3>
<ul>
  <li>Il raggio <b>parallelo</b> all'asse esce passando per il fuoco.</li>
  <li>Il raggio per il <b>centro</b> della lente non devia.</li>
  <li>Il raggio per il <b>fuoco</b> esce parallelo all'asse. Se dovrebbe passare fuori dalla lente non si disegna: ne bastano due.</li>
</ul>

<h3>Dove sta l'oggetto</h3>
<table>
<tr><th>Oggetto</th><th>Immagine (lente convergente)</th></tr>
<tr><td>$p &gt; 2f$</td><td>reale, capovolta, rimpicciolita</td></tr>
<tr><td>$p = 2f$</td><td>reale, capovolta, grande uguale</td></tr>
<tr><td>$f &lt; p &lt; 2f$</td><td>reale, capovolta, ingrandita</td></tr>
<tr><td>$p = f$</td><td>all'infinito</td></tr>
<tr><td>$p &lt; f$</td><td>virtuale, diritta, ingrandita (lente d'ingrandimento)</td></tr>
</table>
<p>Con una lente divergente l'immagine di un oggetto reale è sempre virtuale, diritta e rimpicciolita.</p>

<h3>Costruttore di lenti</h3>
<p>La distanza focale dipende dai raggi delle due facce e dal rapporto tra l'indice della lente e quello del mezzo:</p>
$$\\frac{1}{f} = \\left(\\frac{n}{n_0} - 1\\right)\\left(\\frac{1}{R_1} - \\frac{1}{R_2}\\right)$$
<p>Un raggio di curvatura è positivo se il centro sta a destra, dalla parte dove va la luce: in una lente biconvessa $R_1 &gt; 0$ e $R_2 &lt; 0$. Se il mezzo è più denso del vetro ($n_0 &gt; n$) la prima parentesi cambia segno: la lente che convergeva ora diverge.</p>
<div class="box"><b>Attenzione:</b> qui i raggi sono seguiti uno per uno con la legge di Snell, attraverso una lente con il suo spessore. La formula vale per lenti sottili e raggi vicini all'asse, quindi il fuoco dei raggi può scostarsi un poco dal punto $F'$. Allargando il fascio i raggi esterni si incontrano prima: è l'<b>aberrazione sferica</b>.</div>

<h3>Due lenti in serie</h3>
<p>L'immagine $I_1$ della prima lente è l'oggetto della seconda, a distanza $p_2 = d - q_1$. Se $I_1$ cadrebbe oltre la seconda lente, $p_2 &lt; 0$: è un <b>oggetto virtuale</b>. Gli ingrandimenti si moltiplicano, $G = G_1 G_2$.</p>
<ul>
  <li><b>Microscopio</b>: l'obiettivo forma un'immagine reale ingrandita nel fuoco dell'oculare. A occhio riposato $M = G_1 \\cdot 25\\ \\text{cm}/f_2$. Le misure qui sono ingrandite rispetto a un microscopio vero.</li>
  <li><b>Cannocchiale</b>: con $d = f_1 + f_2$ i raggi paralleli escono di nuovo paralleli, ma più inclinati: $M = -f_1/f_2$. Keplero usa due lenti convergenti e vede capovolto; Galileo un oculare divergente e vede diritto.</li>
</ul>
<p>Si disegnano solo i raggi che attraversano tutte e due le lenti.</p>

<h3>Prova con la simulazione</h3>
<ol>
  <li>Trascina l'oggetto verso la lente e guarda cambiare la condizione in basso: oltre $2F$, in $2F$, tra $F$ e $2F$, nel fuoco, dentro il fuoco.</li>
  <li>Nel costruttore porta $n_0$ oltre l'indice della lente: i raggi smettono di convergere e si aprono.</li>
  <li>Nel cannocchiale sposta la seconda lente: solo con $d = f_1 + f_2$ i raggi escono paralleli.</li>
</ol>

<h3>Esercizi</h3>
<details><summary>1. Un oggetto alto 5 cm è a 30 cm da una lente con $f = 10$ cm. Dove si forma l'immagine e quanto è alta?</summary>
<p>$1/q = 1/10 - 1/30 = 1/15$, quindi $q = 15$ cm. $G = -15/30 = -0{,}5$: immagine reale, capovolta, alta 2,5 cm.</p></details>
<details><summary>2. Lo stesso oggetto è a 20 cm da una lente divergente con $f = -10$ cm.</summary>
<p>$1/q = -1/10 - 1/20 = -3/20$, $q \\approx -6{,}7$ cm. $G \\approx 0{,}33$: virtuale, diritta, alta circa 1,7 cm.</p></details>
<details><summary>3. Una lente biconvessa di vetro ($n = 1{,}52$) ha i raggi di 20 cm. Quanto vale $f$ in aria? E in acqua ($n_0 = 1{,}33$)?</summary>
<p>In aria $1/f = 0{,}52 \\cdot (1/20 + 1/20) = 0{,}052\\ \\text{cm}^{-1}$, $f \\approx 19{,}2$ cm. In acqua $n/n_0 - 1 \\approx 0{,}143$, $f = 70$ cm: converge molto meno.</p></details>
<details><summary>4. Due lenti con $f_1 = f_2 = 10$ cm distano 50 cm; l'oggetto è a 15 cm dalla prima. Dov'è l'immagine finale?</summary>
<p>$q_1 = 30$ cm, $p_2 = 50 - 30 = 20$ cm, $q_2 = 20$ cm oltre la seconda lente. $G = (-2)(-1) = 2$: diritta e doppia.</p></details>
`,
};
