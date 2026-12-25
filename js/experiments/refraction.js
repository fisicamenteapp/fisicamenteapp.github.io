import { deg, tn, clamp } from '../core/math.js';
import { tex, texBox, ballM, palette } from '../core/manim.js';
import { uq } from '../core/units.js';
import { Stage, brace, angleMark, formula, rate01, C, CT, symVal } from '../core/annot.js';
import { MATERIALS, materialOf, snell, fresnel, cauchy, LD } from '../core/optics.js';
import { ray, medium, normalLine, rayAngle, miniPlot, spectral } from '../core/rays.js';
import { slab, prismGeo, prismAngles, prismPath, minDev, depth } from './refraction-phys.js';
import { camera3d, background3d, orbit3d } from '../core/view3d.js';
import { lightUp } from '../core/optics3d.js';
import { benchInterface, benchSlab, benchPrism, benchDepth, stripes, reach, TANK, SLAB_FLOOR, PRISM_FLOOR } from './refraction-3d.js';
import { drawHuygens, drawFermat, derivations } from './refraction-derive.js';

const stage = new Stage();   // regia: raggi che si tracciano, archi, graffe
const back = background3d('refraction', { default3d: true, labels: false });
let view3 = null;            // ultima camera 3D, per toccare e trascinare a camera girata
let deriving = null;         // derivazione aperta (figura al posto della scena, niente maniglie)

const is = s => p => p.scene === s;
const isI = is('interface'), isS = is('slab'), isP = is('prism'), isD = is('depth');

// Un colore per ogni grandezza, uguale sulla scena e nelle formule.
const K = { t1: 'acc', refl: 'applied', t2: 'vel', lim: 'weight', s: 'friction', e: 'normal', app: 'tension' };
const SRC = { interface: 0.155, slab: 0.13, prism: 0.11 };   // distanza della sorgente dal punto d'incidenza (m)
const SIDE = 0.24;                                          // lato del prisma (m)
const LAMS = [410, 450, 490, 530, 589.3, 615, 660];         // righe di luce bianca disegnate (nm)
const D = v => `${tn(v, 1)}°`, pc = v => `${tn(100 * v, v > 0 && v < 0.1 ? 1 : 0)}\\%`;
const times = k => tn(k, k % 1 ? 1 : 0);

/* ---------------- Materiali e indici ---------------- */

const START = {   // mezzi di partenza di ogni situazione
  interface: { n1: 1, n2: 1.33, i: 50 }, slab: { n1: 1, n2: 1.52, i: 50 },
  prism: { n1: 1, n2: 1.52, i: 60 }, depth: { n1: 1.33, n2: 1 },
};
const seen = new WeakMap();   // ultimi valori sincronizzati di ogni insieme di parametri
// Materiale e indice sono due modi di dire la stessa cosa: chi è cambiato per ultimo decide l'altro.
function sync(p) {
  const o = seen.get(p);
  // Situazione scelta dal menu: si parte dai suoi mezzi tipici. I casi pronti portano già i loro (forScene).
  if (p.forScene !== p.scene) Object.assign(p, START[p.scene], { forScene: p.scene });
  for (const [m, n] of [['mat1', 'n1'], ['mat2', 'n2']]) {
    if (o && o[m] !== p[m] && o[n] === p[n] && MATERIALS[p[m]]) p[n] = MATERIALS[p[m]].n;
    else if (!(o && p[m] === 'custom' && o[m] !== 'custom' && o[n] === p[n])) p[m] = materialOf(p[n]);
  }
  seen.set(p, { mat1: p.mat1, mat2: p.mat2, n1: p.n1, n2: p.n2 });
}
const nameOf = n => MATERIALS[materialOf(n)]?.label;
// Indici dei due mezzi per una lunghezza d'onda: disperdono entrambi (l'aria no, perché n = 1).
const nLam = (p, n, lam) => cauchy(n, MATERIALS[materialOf(n)]?.V ?? 55, lam, p.disp);
const depthOf = p => depth(p.n1, p.n2, p.h, p.xe, p.ye);

/* ---------------- Pezzi di scena ---------------- */

// Area libera in px (barra, rail, pannelli esclusi).
const area = P => { const q = P.cam.padFn?.() ?? { top: 76, right: 24, bottom: 72, left: 24 }; return { l: q.left, r: P.cam.w - q.right, t: q.top, b: P.cam.h - q.bottom }; };
const texN = (k, n) => `${nameOf(n) ? `\\text{${nameOf(n)}}\\ \\ ` : ''}n_${k}=${tn(n, 2)}`;
// Etichetta di un mezzo, al bordo destro dell'area libera, alla quota (px) indicata.
// In 3D (at = punto della scena) sta accanto all'oggetto, che non riempie più tutto lo schermo.
// alt = posto di riserva quando a destra non c'è spazio.
function mediumTag(P, y, k, n, at = null, alt = null) {
  if (at) { const w = texBox(P, texN(k, n), 15).w, max = area(P).r - 8 - w; let [a, b] = P.S(...at); if (alt && a > max) [a, b] = P.S(...alt); tex(P, Math.min(a, max), b, texN(k, n), { size: 15, color: P.M.muted, align: 'left', halo: P.M.bg }); return; }
  tex(P, area(P).r - 8, y, texN(k, n), { size: 15, color: P.M.muted, align: 'right', halo: P.M.bg });
}
// Avviso in chiaro sui casi limite: sempre sulla scena, così nessun raggio sparisce senza spiegazione.
function notice(P, S, key, x, y, lines, color) {
  const g = S.grow('note:' + key, 0.5);
  lines.forEach((l, k) => formula(P, x, y + k * 28, l, { color: k ? P.M.text : color, size: k ? 15 : 18, alpha: g }));
}
// Bordo di una superficie piana tra due mezzi.
const edge = (P, x0, x1, y) => P.line([[x0, y], [x1, y]], { color: P.M.text, width: 2.2 });

// La sorgente: una piccola torcia laser rivolta verso il punto d'incidenza.
function lamp(P, x, y, ux, uy) {
  const [a, b] = P.S(x, y), { ctx } = P, M = P.M;
  ctx.save();
  ctx.translate(a, b); ctx.rotate(Math.atan2(-uy, ux));
  ctx.fillStyle = M.solid; ctx.strokeStyle = M.solidEdge; ctx.lineWidth = 1.8;
  ctx.beginPath(); ctx.roundRect ? ctx.roundRect(-34, -9, 34, 18, 4) : ctx.rect(-34, -9, 34, 18); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-7, -9); ctx.lineTo(-7, 9); ctx.stroke();
  ctx.restore();
}
function eyeGlyph(P, x, y, ang) {
  const [a, b] = P.S(x, y), { ctx } = P, M = P.M;
  ctx.save();
  ctx.translate(a, b); ctx.rotate(-ang); ctx.lineCap = 'round';
  // Di profilo: cornea davanti, palpebre che si chiudono dietro.
  ctx.beginPath(); ctx.moveTo(30, 0); ctx.quadraticCurveTo(8, -20, -9, -13); ctx.quadraticCurveTo(-21, 0, -9, 13); ctx.quadraticCurveTo(8, 20, 30, 0); ctx.closePath();
  ctx.fillStyle = M.bg; ctx.fill(); ctx.strokeStyle = M.text; ctx.lineWidth = 2.2; ctx.stroke();
  ctx.beginPath(); ctx.ellipse(-8, 0, 4.4, 8.5, 0, 0, 7); ctx.fillStyle = M.neg; ctx.fill();
  ctx.beginPath(); ctx.ellipse(-9.5, 0, 2.3, 4.4, 0, 0, 7); ctx.fillStyle = M.text; ctx.fill();
  ctx.restore();
}
// Percentuale di luce oltre la fine di un raggio.
function share(P, S, end, d, sym, v, color, V) {
  const B = texBox(P, `${sym}=${pc(v)}`, 15), [a, b] = P.S(...end), k = 12 + Math.abs(d[0]) * B.w / 2 + Math.abs(d[1]) * (B.bot - B.top) / 2;
  // Riflesso quasi verticale: accanto al raggio, perché sopra c'è la sorgente.
  const side = sym === 'R' && (V || d[0] < 0.3);
  formula(P, side ? a + B.w / 2 + (d[0] < 0.3 ? 26 : 10) : a + d[0] * k, side ? b + (V ? 22 : 0) : b - d[1] * k, symVal(P, sym, pc(v)), { color, size: 15, alpha: S.grow('share' + sym, 0.8) });
}

/* ---------------- 1 · Interfaccia piana ---------------- */

function drawInterface(P, S, p, q, ui, V) {
  const M = S.M, i = q.i * deg, { n1, n2 } = q, Sn = snell(n1, n2, i), R = fresnel(n1, n2, i), sc = P.cam.scale, L = SRC.interface;
  const { x0, x1, y0, y1 } = P.cam.bounds(), A = area(P), [, yS] = P.S(0, 0), O = [0, 0];
  if (V) benchInterface(P, q, [-Math.sin(i) * L, Math.cos(i) * L], [Math.sin(i), -Math.cos(i)], L);
  else {
    medium(P, [[x0, 0], [x1, 0], [x1, y1], [x0, y1]], n1);
    medium(P, [[x0, y0], [x1, y0], [x1, 0], [x0, 0]], n2);
    edge(P, x0, x1, 0);
  }
  normalLine(P, O, [0, 1], Math.min(210, 0.13 * sc));
  mediumTag(P, yS - 22, 1, p.n1, V && [TANK.w + 0.02, 0.022], [TANK.w, 0.05]); mediumTag(P, yS + 22, 2, p.n2, V && [TANK.w + 0.02, -0.022], [-0.15, -0.13]);

  // Angolo limite: la direzione oltre la quale nessun raggio passa.
  if (Sn.crit != null && p.showCrit) {
    const g = S.grow('crit', 0.7), c = Sn.crit, e = [-Math.sin(c) * L * 1.22, Math.cos(c) * L * 1.22];
    P.line([O, [e[0] * g, e[1] * g]], { color: K.lim, width: 1.6, dash: [7, 6], alpha: 0.85 });
    // La scritta sta dal lato opposto al raggio, così la sorgente non la copre: sotto la linea, o oltre la punta se i > θ_L.
    const under = i <= c, [lx, ly] = under ? P.S(e[0] * 0.66, e[1] * 0.66) : P.S(...e);
    formula(P, under ? lx - 14 : lx + 10, under ? ly + 9 : ly, symVal(P, '\\theta_L', D(c / deg)), { color: M.vec[K.lim], size: 15, align: under ? 'right' : 'left', alpha: rate01(g) });
  }

  const u = [-Math.sin(i), Math.cos(i)], src = [u[0] * L, u[1] * L], rf = [Math.sin(i), Math.cos(i)], Lr = L * (V ? 1 : 0.8);
  const g1 = S.grow('ray1', 0.5), g2 = S.grow('ray2', 0.6, 0.4);
  ray(P, src, O, { color: M.vec[K.t1], width: 4, grow: g1 });
  ray(P, O, [rf[0] * Lr, rf[1] * Lr], { color: M.vec[K.refl], I: R, width: 4, grow: g2 });
  if (Sn.r != null) {
    const d = [Math.sin(Sn.r), -Math.cos(Sn.r)], T = 1 - R, Lt = V ? reach(O, d, -TANK.w, TANK.w, -TANK.h) : L;
    ray(P, O, [d[0] * Lt, d[1] * Lt], { color: M.vec[K.t2], I: T, width: 4, grow: g2 });
    if (T > 1e-4) {
      rayAngle(P, O, 1, -1, Sn.r, 58, symVal(P, '\\theta_2', D(Sn.r / deg)), { color: M.vec[K.t2], grow: S.grow('a2', 0.7, 0.5) });
      if (p.showFres) share(P, S, [d[0] * Lt, d[1] * Lt], d, 'T', T, M.vec[K.t2], V);
    }
  }
  rayAngle(P, O, -1, 1, i, 58, symVal(P, '\\theta_1', D(q.i)), { color: M.vec[K.t1], grow: S.grow('a1', 0.7, 0.2) });
  if (R > 1e-4) {
    rayAngle(P, O, 1, 1, i, 50, symVal(P, "\\theta_1'", D(q.i)), { color: M.vec[K.refl], grow: S.grow('a1r', 0.7, 0.5) });
    if (p.showFres) share(P, S, [rf[0] * Lr, rf[1] * Lr], rf, 'R', R, M.vec[K.refl], V);
  }
  P.circle(0, 0, 3.6, { fill: M.text });
  if (!V) lamp(P, ...src, -u[0], -u[1]);
  P.handle(...src, ui.active === 'src');

  const [cx] = P.S(0, 0), ny = yS + 64;
  if (Sn.tir) notice(P, S, 'tir', cx + (V ? 180 : 150), ny + 20, ['\\text{Riflessione totale}', `\\sin\\theta_2=\\frac{n_1}{n_2}\\sin\\theta_1=${tn(Sn.s, 2)}>1`], M.vec[K.refl]);
  else if (Math.abs(n1 - n2) < 1e-6) notice(P, S, 'same', cx + 150, yS - 110, ['\\text{Stessi indici}', '\\text{nessuna deviazione, nessun riflesso}'], M.text);
  else if (q.i > 89.9) notice(P, S, 'graze', cx + 150, ny + 20, ['\\text{Incidenza radente}', '\\text{tutta la luce si riflette, }T=0'], M.vec[K.refl]);
  else if (q.i < 0.05) notice(P, S, 'norm', cx + 165, ny + 30, ['\\text{Incidenza normale}', '\\text{il raggio prosegue dritto}'], M.vec[K.t2]);

  if (p.showFres) {
    // In 3D sta fuori dal banco: a destra della vasca, a sinistra del laser col semicilindro (a destra esce il raggio). Sullo schermo stretto non c'è posto.
    const w = V ? (P.cam.w > 680 ? 170 : 0) : Math.min(190, cx - A.l - 188), left = V ? (n1 > 1 ? A.l + 30 : A.r - w - 40) : A.l + 124, h = 92;
    if (w > 90) miniPlot(P, { left, top: A.b - h - 40, w, h, x0: 0, x1: 90, y0: 0, y1: 1, cur: q.i, grow: S.grow('plot', 0.9, 0.4),
      curves: [{ f: x => 1 - fresnel(n1, n2, x * deg), color: M.vec[K.t2] }, { f: x => fresnel(n1, n2, x * deg), color: M.vec[K.refl] }],
      marks: Sn.crit != null ? [{ x: Sn.crit / deg, label: '\\theta_L', color: M.vec[K.lim] }] : [],
      xLab: '\\theta_1', yLab: `\\color{${M.vec[K.refl]}}{R}\\text{ e }\\color{${M.vec[K.t2]}}{T}` });
  }
}

/* ---------------- 2 · Lastra a facce parallele ---------------- */

function drawSlab(P, S, p, q, ui, V) {
  const M = S.M, i = q.i * deg, d = q.d / 100, { n1, n2 } = q, F = slab(n1, n2, i, d), L = SRC.slab, O = [0, 0];
  const { x0, x1, y0, y1 } = P.cam.bounds(), sc = P.cam.scale;
  if (V) benchSlab(P, q, [-Math.sin(i) * L, Math.cos(i) * L], [Math.sin(i), -Math.cos(i)], L, F);
  else {
    medium(P, [[x0, 0], [x1, 0], [x1, y1], [x0, y1]], n1);
    medium(P, [[x0, y0], [x1, y0], [x1, -d], [x0, -d]], n1);
    medium(P, [[x0, -d], [x1, -d], [x1, 0], [x0, 0]], n2);
    edge(P, x0, x1, 0); edge(P, x0, x1, -d);
  }
  if (!V) mediumTag(P, P.S(0, 0)[1] - 22, 1, p.n1);   // in 3D basta una scritta per l'aria attorno
  mediumTag(P, P.S(0, -d / 2)[1], 2, p.n2, V && [0.252, -d / 2]);
  mediumTag(P, P.S(0, -d)[1] + 22, 1, p.n1, V && [-0.135, -d - 0.036]);
  normalLine(P, O, [0, 1], Math.min(90, d * sc * 0.8));
  brace(P, [-0.2, 0], [-0.2, -d], symVal(P, 'd', uq('cm', p.d, 1)), { side: 1, gap: 6, color: M.text, grow: S.grow('bd', 0.7) });

  const dir = [Math.sin(i), -Math.cos(i)], up = [dir[0], -dir[1]], src = [-dir[0] * L, -dir[1] * L];
  const g1 = S.grow('ray1', 0.5), g2 = S.grow('ray2', 0.5, 0.4), g3 = S.grow('ray3', 0.5, 0.8);
  const at = (o, v, k) => [o[0] + v[0] * k, o[1] + v[1] * k];
  const stop = (o, k) => (V ? Math.min(k, reach(o, dir, -9, 9, SLAB_FLOOR)) : k), far = stop(O, 0.42);   // in 3D i raggi si fermano sul piano d'appoggio
  if (F.x != null) {
    const E = [F.x, -d];
    // Dove andrebbe il raggio senza la lastra: è la retta da cui si misura lo spostamento.
    P.line([O, at(O, dir, far * g2)], { color: K.t1, width: 1.6, dash: [7, 6], alpha: 0.75 });
    ray(P, O, E, { color: M.vec[K.t2], I: 1 - F.R, width: 4, grow: g2 });
    ray(P, E, at(E, dir, stop(E, 0.24)), { color: M.vec[K.t1], I: F.T, width: 4, grow: g3 });
    if (p.showWeak && F.R > 0) {
      const U = [2 * F.x, 0], T = 1 - F.R;
      ray(P, E, U, { color: M.vec[K.refl], I: T * F.R, width: 3, grow: g3 });
      ray(P, U, at(U, up, V ? (U[0] < 0.17 ? 0.1 : 0.03) : 0.2), { color: M.vec[K.refl], I: T * T * F.R, width: 3, grow: g3 });
    }
    normalLine(P, E, [0, 1], Math.min(90, d * sc * 0.8));
    if (q.i > 3) {
      const lab = '\\theta_2', w = Math.min(46, d * sc * 0.42);
      rayAngle(P, O, 1, -1, F.r, w, null, { color: M.vec[K.t2], grow: g2 });
      if (d * sc > 110) rayAngle(P, E, -1, 1, F.r, w, lab, { color: M.vec[K.t2], grow: g3 });
      rayAngle(P, E, 1, -1, i, 46, null, { color: M.vec[K.t1], grow: g3 });
      const a = -Math.PI / 2 + i / 2, [ex, ey] = P.S(...E), rr = 66;
      if (q.i > 14) tex(P, ex + Math.cos(a) * rr, ey - Math.sin(a) * rr, '\\theta_1', { size: 16, color: M.vec[K.t1], halo: M.bg, alpha: rate01(g3) });
    }
    // Spostamento laterale: segmento perpendicolare ai due raggi paralleli.
    const s = Math.abs(F.shift), gs = S.grow('shift', 0.7, 1.1);
    if (s * sc > 5) {
      const E1 = at(E, dir, 0.13), n = [Math.cos(i), Math.sin(i)], F1 = at(E1, n, F.shift);
      P.line([E1, at(E1, n, F.shift * gs)], { color: K.s, width: 3 });
      const m = 7 / sc, sg = Math.sign(F.shift), c = at(E1, n, m * sg);
      P.line([at(E1, dir, -m), at(c, dir, -m), c], { color: K.s, width: 1.4, alpha: gs });
const lab = symVal(P, 's', uq('cm', s * 100)), [fx, fy] = P.S(...(sg > 0 ? F1 : E1));
      formula(P, fx + 10 + n[0] * 8, fy - n[1] * 8 - (sg > 0 ? 4 : 0), lab, { color: M.vec[K.s], size: 17, align: 'left', alpha: rate01(gs) });
    }
  }
  ray(P, src, O, { color: M.vec[K.t1], width: 4, grow: g1 });
  if (p.showWeak || F.tir) ray(P, O, at(O, up, L), { color: M.vec[K.refl], I: F.R, width: F.tir ? 4 : 3, grow: g2 });
  rayAngle(P, O, -1, 1, i, 50, V && sc < 1100 ? '\\theta_1' : symVal(P, '\\theta_1', D(q.i)), { color: M.vec[K.t1], grow: S.grow('a1', 0.7, 0.2) });
  P.circle(0, 0, 3.4, { fill: M.text });
  if (!V) lamp(P, ...src, ...dir);
  P.handle(...src, ui.active === 'src');
  P.handle(-0.13, -d, ui.active === 'd');

  const [cx, cy] = P.S(0, -d), y = cy + 60;
  if (F.x == null && F.T === 0) notice(P, S, 'tir', cx, y, q.i > 89.9 && !F.tir ? ['\\text{Incidenza radente}', '\\text{tutta la luce si riflette}'] : ['\\text{Riflessione totale}', '\\text{la luce non entra nella lastra}'], M.vec[K.refl]);
  else if (F.T < 1e-4) notice(P, S, 'graze', cx - 150, y, ['\\text{Incidenza radente}', '\\text{tutta la luce si riflette}'], M.vec[K.refl]);
  else if (Math.abs(n1 - n2) < 1e-6) notice(P, S, 'same', cx - 170, y, ['\\text{Stessi indici}', '\\text{la lastra non si vede: }s=0'], M.text);
  else if (q.i < 0.05) notice(P, S, 'norm', cx + 170, y, ['\\text{Incidenza normale}', '\\text{nessuno spostamento: }s=0'], M.vec[K.s]);
}

/* ---------------- 3 · Prisma ---------------- */

function drawPrism(P, S, p, q, ui, V) {
  const M = S.M, i = q.i * deg, A = q.A * deg, G = prismGeo(A, SIDE), n0 = q.n1, white = p.light === 'white', L = SRC.prism, sc = P.cam.scale;
  const { x0, x1, y0, y1 } = P.cam.bounds(), ar = area(P);
  if (!V) {
    medium(P, [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], n0);
    medium(P, G.poly, q.n2);
    P.poly(G.poly, { stroke: M.text, width: 2.2 });
  }
  mediumTag(P, ar.b - 20, 1, p.n1);
  const [bx, by] = P.S(0, -G.H / 2);
  if (V) mediumTag(P, 0, 2, p.n2, [ar.r < 700 ? -0.045 : 0.045, -G.H / 2 - 0.018]);
  else tex(P, P.S(-G.hw, 0)[0], by + 20, texN(2, p.n2), { size: 15, color: M.muted, halo: M.bg, align: 'left' });

  // Angolo al vertice.
  const [ax, ay] = P.S(...G.poly[0]);
  angleMark(P, ...G.poly[0], 30, -Math.PI / 2 - A / 2, -Math.PI / 2 + A / 2, null, { color: M.text, grow: S.grow('A', 0.6) });
  tex(P, ax, ay - 18, symVal(P, 'A', D(q.A)), { size: 16, color: M.text, halo: M.bg });

  const at = (o, v, k) => [o[0] + v[0] * k, o[1] + v[1] * k], g1 = S.grow('ray1', 0.5), g2 = S.grow('ray2', 0.5, 0.4), g3 = S.grow('ray3', 0.6, 0.8);
  const ref = prismPath(G, n0, q.n2, i), ang = prismAngles(n0, q.n2, A, i), src = at(G.P, ref.d, -L);
  const lams = white ? LAMS : [LD], long = (o, d) => (V ? Math.max(0.05, Math.min(0.23, d[1] > 0 ? (0.075 - o[1]) / d[1] : reach(o, d, -9, 9, PRISM_FLOOR))) : 0.23), direct = ref.out && ref.hits.length === 1 && ref.hits[0].e === 0;
  // Schermo perpendicolare alla luce gialla: raccoglie i colori alla fine del loro cammino.
  const paths = lams.map(lam => ({ lam, W: prismPath(G, nLam(p, n0, lam), nLam(p, q.n2, lam), i) }));
  let plane = null;
  if (V && white && direct && paths.every(({ W }) => W.out && W.hits.length === 1)) {
    const o = ref.hits[0].p, len = 0.94 * long(o, ref.out), c = at(o, ref.out, len), n = [-ref.out[1], ref.out[0]];
    const hit = W => { const k = W.hits[0].p, t = ((c[0] - k[0]) * ref.out[0] + (c[1] - k[1]) * ref.out[1]) / (W.out[0] * ref.out[0] + W.out[1] * ref.out[1]); return t; };
    const ys = paths.map(({ W }) => { const e = at(W.hits[0].p, W.out, hit(W)); return (e[0] - c[0]) * n[0] + (e[1] - c[1]) * n[1]; }), lo = Math.min(...ys), hi = Math.max(...ys);
    if (hi - lo < 0.2) plane = { hit, c: at(c, n, (lo + hi) / 2).map((v, k) => v + ref.out[k] * 0.003), h: (hi - lo) / 2 + 0.018, ang: Math.atan2(ref.out[1], ref.out[0]) };
  }
  if (V) benchPrism(P, q, G, src, ref.d, L, plane);
  normalLine(P, G.P, G.m, 62);

  // Deviazione: prolungamenti del raggio entrante e di quello uscente (giallo).
  if (direct && ang.dev != null && Math.abs(ang.dev) > 0.01) {
    const X0 = ref.hits[0].p, den = ref.d[0] * ref.out[1] - ref.d[1] * ref.out[0], w = [X0[0] - G.P[0], X0[1] - G.P[1]];
    const t = (w[0] * ref.out[1] - w[1] * ref.out[0]) / den, X = at(G.P, ref.d, t), gd = S.grow('dev', 0.7, 1);
    P.line([G.P, at(X, ref.d, 0.13 * gd)], { color: K.s, width: 1.6, dash: [7, 6], alpha: 0.85 });
    P.line([X0, at(X0, [X[0] - X0[0], X[1] - X0[1]], gd)], { color: K.s, width: 1.6, dash: [7, 6], alpha: 0.85 });
    const a0 = Math.atan2(ref.d[1], ref.d[0]), a1 = a0 - ang.dev;
    angleMark(P, ...X, 0.09 * sc, a0, a1, symVal(P, '\\delta', D(ang.dev / deg)), { color: M.vec[K.s], grow: gd });
    normalLine(P, X0, ref.hits[0].m, 62);
  }

  ray(P, src, G.P, { color: white ? '#ffffff' : spectral(LD, M.dark), casing: white && !M.dark ? '#6b6658' : null, width: 4, grow: g1 });
  // Il riflesso sulla prima faccia: debole, oppure totale se il prisma è meno denso del mezzo intorno.
  if (p.showWeak || !ref.path) {
    const k = 2 * (ref.d[0] * G.m[0] + ref.d[1] * G.m[1]), rd = [ref.d[0] - k * G.m[0], ref.d[1] - k * G.m[1]];
    ray(P, G.P, at(G.P, rd, 0.13), { color: M.vec[K.refl], I: ref.R, width: ref.path ? 3 : 4, grow: g2 });
  }
  let lost = 0; const ends = [];
  for (const { lam, W } of paths) {
    const col = spectral(lam, M.dark);
    if (!W.path) { lost++; continue; }
    if (W.hits.some(h => h.tir)) lost++;
    W.path.slice(1).forEach((b, k) => ray(P, W.path[k], b, { color: col, I: 1 - W.R, width: white ? 2 : 3.6, tip: white ? null : 0.6, grow: g2 }));
    if (W.out) {
      const o = W.path[W.path.length - 1], e = at(o, W.out, plane ? plane.hit(W) : long(o, W.out));
      ray(P, o, e, { color: col, I: W.I, width: white ? 2.8 : 3.6, tip: white ? null : 0.7, grow: g3 });
      if (W.I > 1e-3) ends.push({ e, d: W.out, col, lam });
    }
  }
  if (plane && g3 >= 1) stripes(ends);
  if (white && ends.length > 3 && g3 >= 1) {
    const r = ends[ends.length - 1], v = ends[0], gap = Math.hypot(r.e[0] - v.e[0], r.e[1] - v.e[1]) * sc;
    // I nomi solo se il ventaglio è abbastanza aperto in altezza da tenerli separati.
    if (gap > 8 && Math.abs(r.e[1] - v.e[1]) * sc > 12) for (const [o, s, nm] of [[r, v, 'rosso'], [v, r, 'violetto']]) {
      const c = [o.e[0] - s.e[0], o.e[1] - s.e[1]], l = Math.hypot(...c) || 1, k = 6 + Math.max(0, 14 - gap / 2);
      const [a, b] = P.S(...o.e), B = texBox(P, `\\text{${nm}}`, 14);
      const f = plane ? 52 : 0, fy = plane ? 30 : 0;   // oltre lo schermo
      formula(P, a + o.d[0] * (B.w / 2 + 8 + f) + c[0] / l * k, b - o.d[1] * (14 + fy) - c[1] / l * k, `\\text{${nm}}`, { size: 14, color: o.col });
    }
  }
  // Angoli della luce gialla.
  if (q.i > 2) {
    const m = Math.atan2(G.m[1], G.m[0]);
    const lab = symVal(P, '\\theta_1', D(q.i)), g = S.grow('a1', 0.7, 0.2), wide = q.i > 24;
    angleMark(P, ...G.P, 52, m, m + i, wide ? lab : null, { color: M.vec[K.t1], grow: g });
    if (!wide) {   // angolo stretto: la scritta va sotto il raggio, non sopra
      const a = m + i + 0.5, [ox, oy] = P.S(...G.P), k = 62 + Math.abs(Math.cos(a)) * texBox(P, lab, 16).w / 2;
      tex(P, ox + Math.cos(a) * k, oy - Math.sin(a) * k, lab, { size: 16, color: M.vec[K.t1], halo: M.bg, alpha: rate01(g) });
    }
    if (ang.r1 != null) angleMark(P, ...G.P, 40, m + Math.PI, m + Math.PI + ang.r1, ang.r1 > 0.2 ? 'r_1' : null, { color: M.vec[K.t2], grow: g2, size: 14 });
  }
  if (direct) {
    const h = ref.hits[0], m = Math.atan2(h.m[1], h.m[0]);
    if (Math.abs(ang.r2) > 0.02) angleMark(P, ...h.p, 40, m + Math.PI, m + Math.PI - ang.r2, Math.abs(ang.r2) > 0.2 ? 'r_2' : null, { color: M.vec[K.t2], grow: g3, size: 14 });
    if (Math.abs(ang.e) > 0.02) angleMark(P, ...h.p, 44, m, m - ang.e, Math.abs(ang.e) > 0.2 ? 'e' : null, { color: M.vec[K.e], grow: g3 });
  }
  if (!V) lamp(P, ...src, ...ref.d);
  P.handle(...src, ui.active === 'src');

  const nx = V ? ar.r - 285 : bx, ny = V ? ar.b - 48 : by + 54;   // in 3D sulla riga del mezzo, fuori dal banco
  if (!ref.path) notice(P, S, ref.R >= 1 && q.i > 89.9 ? 'graze' : 'tir1', nx, ny, q.i > 89.9 ? ['\\text{Incidenza radente: tutta la luce si riflette}'] : ['\\text{Riflessione totale sulla prima faccia}'], M.vec[K.refl]);
  else if (!direct && ref.hits[0]?.tir) notice(P, S, 'tir2', bx + 0.21 * sc, by - 0.12 * sc, ['\\text{Riflessione totale dentro il prisma}', `r_2=${D(ang.r2 / deg)}>\\theta_L=${D(snell(q.n2, n0, 0).crit / deg)}`], M.vec[K.refl]);
  else if (lost) notice(P, S, 'some', nx, ny, ['\\text{Alcuni colori restano dentro: riflessione totale}'], M.vec[K.refl]);
  else if (Math.abs(q.n2 - n0) < 1e-6) notice(P, S, 'same', nx, ny, ['\\text{Stessi indici: nessuna deviazione}'], M.text);
  else if (white && p.disp > 1) notice(P, S, 'disp', nx, ny, ['', `\\text{separazione dei colori ampliata }${times(p.disp)}\\times`], M.muted);

  // δ in funzione dell'angolo d'incidenza: il minimo si vede scendere e risalire.
  const md = minDev(n0, q.n2, A);
  if (p.showDev && md && Math.abs(md.dev) > 0.01) {
    const f = x => { const a = prismAngles(n0, q.n2, A, x * deg); return a.dev == null ? null : a.dev / deg; }, m0 = md.dev / deg;
    const w = 170, h = 88, up = m0 > 0;
    miniPlot(P, { left: ar.r - w - 40, top: ar.b - h - 74, w, h, x0: 0, x1: 90, y0: up ? m0 - 4 : m0 - 26, y1: up ? m0 + 26 : m0 + 4, cur: q.i, grow: S.grow('plot', 0.9, 0.6),
      curves: [{ f, color: M.vec[K.s] }], marks: [{ x: md.i / deg, label: `\\delta_{\\mathrm{min}}=${D(m0)}`, color: M.vec[K.s] }], xLab: '\\theta_1', yLab: `\\color{${M.vec[K.s]}}{\\delta}` });
  }
}

/* ---------------- 4 · Profondità apparente ---------------- */

function drawDepth(P, S, p, q, ui, V) {
  const M = S.M, { n1, n2, h, xe, ye } = q, Z = depth(n1, n2, h, xe, ye), sc = P.cam.scale;
  const { x0, x1, y0, y1 } = P.cam.bounds(), obj = [0, -h], img = [Z.xi, -Z.hOb], X = [Z.x, 0];
  if (V) benchDepth(P, q, Z);
  else {
    medium(P, [[x0, 0], [x1, 0], [x1, y1], [x0, y1]], n2);
    medium(P, [[x0, y0], [x1, y0], [x1, 0], [x0, 0]], n1);
    edge(P, x0, x1, 0);
  }
  const [, yS] = P.S(0, 0);
  mediumTag(P, yS - 22, 2, p.n2, V && [Math.min(-0.95, xe - 0.4) + 0.06, 0.2]); mediumTag(P, yS + 22, 1, p.n1, V && [Math.max(1.75, xe + 0.35) - 0.8, -h + 0.02]);
  normalLine(P, X, [0, 1], 78);

  const g1 = S.grow('ray1', 0.7), g2 = S.grow('ray2', 0.6, 0.6), g3 = S.grow('ray3', 0.8, 1.1);
  // Formula per angoli piccoli: solo una quota di confronto quando si guarda di sbieco.
  const far = Math.abs(Z.h0 - Z.hOb) * sc > 16;
  if (far) {
    const sd = xe < -0.05 ? -1 : 1, lab = `h\\frac{n_2}{n_1}=${uq('m', Z.h0)}\\ \\text{(solo da sopra)}`;
    P.line([[-0.32 * sd, -Z.h0], [0.5 * sd, -Z.h0]], { color: M.muted, width: 1.5, dash: [3, 5], alpha: g3 });
    formula(P, P.S(0.5 * sd, 0)[0] + 8 * sd, P.S(0, -Z.h0)[1], lab, { color: M.muted, size: 13, align: sd > 0 ? 'left' : 'right', alpha: g3 });
  }
  // Un pennello sottile di tre raggi: escono, piegano, entrano nell'occhio. I prolungamenti si incontrano nell'immagine.
  const w = 0.02;
  for (const k of [-1, 1, 0]) {
    const t1 = Z.t1 + k * w, sn = snell(n1, n2, Math.abs(t1));
    if (sn.r == null) continue;
    const t2 = Math.sign(t1) * sn.r, x = h * Math.tan(t1), a = [x, 0], e = [x + (ye - 14 / sc) * Math.tan(t2), ye - 14 / sc];
    const o = { color: M.vec[K.t2], I: k ? 0.3 : 1, width: k ? 2.4 : 3.6, tip: k ? null : 0.55 };
    ray(P, obj, a, { ...o, color: M.vec[K.t1], grow: g1 });
    ray(P, a, e, { ...o, grow: g2 });
    P.line([a, [a[0] + (img[0] - a[0]) * g3, (img[1]) * g3]], { color: K.app, width: k ? 1.3 : 2, dash: [6, 6], alpha: k ? 0.6 : 0.95 });
  }
  if (Math.abs(Z.t1) > 0.03) {
    const sx = Math.sign(Z.t1);
    rayAngle(P, X, -sx, -1, Math.abs(Z.t1), 46, symVal(P, '\\theta_1', D(Math.abs(Z.t1) / deg)), { color: M.vec[K.t1], grow: g2, place: 'other' });
    rayAngle(P, X, sx, 1, Math.abs(Z.t2), 46, symVal(P, '\\theta_2', D(Math.abs(Z.t2) / deg)), { color: M.vec[K.t2], grow: g2, place: sx > 0 ? 'out' : 'other' });
  }
  const sd = xe < -0.05 ? 1 : -1;   // l'occhio sta a destra: h a sinistra, h' a destra (e viceversa)
  brace(P, [0.55 * sd, 0], [0.55 * sd, -h], symVal(P, 'h', uq('m', p.h)), { side: sd, gap: 4, color: M.vec[K.t1], grow: S.grow('bh', 0.7) });
  if (Z.hOb * sc > 26) {
    const bx = Math.abs(xe) > 0.05 ? Math.max(Z.x * -sd, Z.xi * -sd) * -sd : 0, xb = bx - 0.72 * sd;
    P.line([img, [xb, img[1]]], { color: K.app, width: 1.2, dash: [3, 4], alpha: 0.7 * g3 });
    brace(P, [xb, 0], [xb, img[1]], symVal(P, "h'", uq('m', Z.hOb)), { side: -sd, gap: 4, color: M.vec[K.app], grow: S.grow('bh2', 0.7, 1.4) });
  }
  if (!V) ballM(P, M, ...obj, { r: 13 / sc, color: 'red' });
  // L'immagine: stessa pallina, trasparente e tratteggiata, perché lì la luce non passa davvero.
  P.circle(...img, 13, { fill: M.body.red, alpha: 0.28 * g3 });
  P.ctx.save(); P.ctx.setLineDash([4, 4]); P.circle(...img, 13, { stroke: M.vec[K.app], width: 2, alpha: g3 }); P.ctx.restore();
  const [ix, iy] = P.S(...img), [oX, oY] = P.S(...obj), y0h = P.S(0, -Z.h0)[1];
  const ly = far && Math.abs(iy + 28 - y0h) < 16 ? y0h + 18 : iy + 28;   // non sopra la quota di confronto
  formula(P, oX, oY + 30, '\\text{oggetto}', { size: 14, color: M.body.red });
  if (Math.hypot(ix - oX, iy - oY) > 46) formula(P, ix + (Math.abs(Z.t1) > 0.1 ? 30 * sd : 0), ly, '\\text{immagine virtuale}', { size: 14, color: M.vec[K.app], alpha: rate01(g3) });
  if (!V) eyeGlyph(P, xe, ye, Math.PI / 2 - Z.t2);
  P.handle(xe, ye, ui.active === 'eye');
  P.handle(...obj, ui.active === 'obj');
  if (Math.abs(n1 - n2) < 1e-6) notice(P, S, 'same', P.S(0, 0)[0] - 40, yS - 70, ['\\text{Stessi indici: l’oggetto è dove lo vedi}'], M.text);
}

const CAM = { interface: [9, -11], slab: [9, -11], prism: [9, 13], depth: [7, -9] };   // camera di partenza: poco inclinata, perché gli angoli si leggano
const DRAW = { interface: drawInterface, slab: drawSlab, prism: drawPrism, depth: drawDepth };

/* ---------------- Esperimento ---------------- */

const mats = [...Object.entries(MATERIALS).map(([value, m]) => ({ value, label: m.label[0].toUpperCase() + m.label.slice(1) })), { value: 'custom', label: 'Altro' }];

export default {
  id: 'refraction',
  title: 'Riflessione e rifrazione',
  subtitle: 'Snell, angolo limite, lastra, prisma e profondità apparente',
  noSim: true,
  keepPanels: ['formulas'],
  gridLabels: false,
  drawBackground(ctx, cam, colors) {
    if (ctx.canvas.isConnected) { back(ctx, cam, colors); return; }
    ctx.fillStyle = palette(colors).bg; ctx.fillRect(0, 0, cam.w, cam.h);   // istantanee: disegno piatto su fondo pieno
  },
  orbit(dx, dy, p) { return orbit3d('refraction', !!p.show3d && !deriving, dx, dy); },

  params: [
    { key: 'scene', type: 'select', label: 'Situazione', value: 'interface', refit: true, options: [
      { value: 'interface', label: 'Due mezzi' }, { value: 'slab', label: 'Lastra' },
      { value: 'prism', label: 'Prisma' }, { value: 'depth', label: 'Profondità apparente' },
    ] },
    { key: 'forScene', hidden: true, value: 'interface' },   // situazione a cui si riferiscono indici e angolo
    { key: 'i', showIf: p => !isD(p), label: 'Angolo di incidenza θ₁', unit: '°', min: 0, max: 90, step: 0.5, value: 50, quick: true },
    { key: 'h', showIf: isD, label: 'Profondità vera h', unit: 'm', min: 0.4, max: 2.2, step: 0.05, value: 1.6, quick: true },
    { key: 'mat1', type: 'select', label: 'Mezzo 1 (da cui arriva la luce)', value: 'air', options: mats },
    { key: 'n1', label: 'Indice n₁', unit: '', min: 1, max: 3, step: 0.01, value: 1, quick: true },
    { key: 'mat2', type: 'select', label: 'Mezzo 2', value: 'water', options: mats },
    { key: 'n2', label: 'Indice n₂', unit: '', min: 1, max: 3, step: 0.01, value: 1.33, quick: true },
    { key: 'd', showIf: isS, label: 'Spessore d', unit: 'cm', min: 2, max: 16, step: 0.5, value: 10, quick: true },
    { key: 'A', showIf: isP, label: 'Angolo al vertice A', unit: '°', min: 15, max: 80, step: 1, value: 60, quick: true },
    { key: 'light', showIf: isP, type: 'select', label: 'Luce', value: 'white', options: [{ value: 'white', label: 'Bianca' }, { value: 'mono', label: 'Gialla (589 nm)' }] },
    { key: 'disp', showIf: p => isP(p) && p.light === 'white', label: 'Dispersione ampliata (1 = reale)', unit: '×', min: 1, max: 8, step: 0.5, value: 5 },
    { key: 'xe', showIf: isD, label: 'Posizione dell’occhio', unit: 'm', min: -0.8, max: 2.4, step: 0.05, value: 1.5 },
    { key: 'ye', showIf: isD, label: 'Altezza dell’occhio', unit: 'm', min: 0.4, max: 1.1, step: 0.05, value: 0.85 },
    { key: 'show3d', type: 'toggle', label: 'Vista 3D', value: true, live: true, refit: true },
    { key: 'showCrit', showIf: isI, type: 'toggle', label: 'Angolo limite', icon: 'wedge', value: true, live: true },
    { key: 'showFres', showIf: isI, type: 'toggle', label: 'Quanta luce passa (R e T)', icon: 'balance', value: true, live: true },
    { key: 'showWeak', showIf: p => isS(p) || isP(p), type: 'toggle', label: 'Riflessi deboli', icon: 'trace', value: true, live: true },
    { key: 'showDev', showIf: isP, type: 'toggle', label: 'Grafico della deviazione', icon: 'harmonic', value: true, live: true },
  ],

  presets: [
    { label: 'Aria → acqua', values: { scene: 'interface', n1: 1, n2: 1.33, i: 50 } },
    { label: 'Acqua → aria, sotto l’angolo limite', values: { scene: 'interface', n1: 1.33, n2: 1, i: 40 } },
    { label: 'Acqua → aria: riflessione totale', values: { scene: 'interface', n1: 1.33, n2: 1, i: 55 } },
    { label: 'Diamante → aria', values: { scene: 'interface', n1: 2.42, n2: 1, i: 20 } },
    { label: 'Lastra di vetro', values: { scene: 'slab', n1: 1, n2: 1.52, i: 50, d: 10 } },
    { label: 'Prisma: i colori della luce bianca', values: { scene: 'prism', n1: 1, n2: 1.52, i: 60, A: 60, light: 'white', disp: 5 } },
    { label: 'Prisma: deviazione minima', values: { scene: 'prism', n1: 1, n2: 1.52, i: 49.5, A: 60, light: 'mono' } },
    { label: 'Prisma con A = 45°: riflessione totale', values: { scene: 'prism', n1: 1, n2: 1.52, i: 0, A: 45, light: 'mono' } },
    { label: 'Piscina vista da sopra', values: { scene: 'depth', n1: 1.33, n2: 1, h: 1.6, xe: 0.1, ye: 0.85 } },
    { label: 'Piscina vista di sbieco', values: { scene: 'depth', n1: 1.33, n2: 1, h: 1.6, xe: 1.5, ye: 0.85 } },
  ].map(o => ({ ...o, values: { ...o.values, forScene: o.values.scene, mat1: materialOf(o.values.n1), mat2: materialOf(o.values.n2) } })),

  view(p) {
    const v = { interface: { xmin: -0.28, xmax: 0.28, ymin: -0.165, ymax: 0.235 }, slab: { xmin: -0.3, xmax: 0.3, ymin: -0.27, ymax: 0.15 }, prism: { xmin: -0.315, xmax: 0.305, ymin: -0.21, ymax: 0.17 }, depth: { xmin: -1.5, xmax: 2.7, ymin: -2.4, ymax: 1.4 } }[p.scene];
    if (!p.show3d) return v;
    // In 3D si inquadra il banco, con l'arco del laser; sullo schermo stretto le formule stanno sopra.
    const slim = typeof innerWidth === 'number' && innerWidth <= 680, room = slim ? { top: 135 } : null;
    const b = { interface: slim ? { xmin: -0.215, xmax: 0.215, ymin: -0.165, ymax: 0.205 } : { xmin: -0.29, xmax: 0.32, ymin: -0.17, ymax: 0.235 }, slab: slim ? { xmin: -0.24, xmax: 0.27, ymin: -0.27, ymax: 0.19 } : { xmin: -0.3, xmax: 0.36, ymin: -0.275, ymax: 0.2 },
      prism: slim ? { xmin: -0.25, xmax: 0.33, ymin: -0.21, ymax: 0.15 } : v, depth: slim ? { xmin: -1.25, xmax: 2.05, ymin: -2, ymax: 1.2 } : typeof innerWidth === 'number' && innerWidth < 1200 ? { ...v, xmax: 3.05, ymax: 1.6 } : v }[p.scene];
    return { ...b, room };
  },

  init(p) { sync(p); return { t: 0 }; },
  step() {},
  sample: () => ({ t: 0 }),
  graphs: [],

  handles(s, p) { return this.grips(p).map(h => { if (!p.show3d || !view3) return h; const [x, y] = view3.p(h.x, h.y, 0); return { ...h, x, y }; }); },
  grips(p) {
    if (deriving) return [];
    if (isD(p)) return [{ id: 'eye', x: p.xe, y: p.ye, r: 34 }, { id: 'obj', x: 0, y: -p.h, r: 30 }];
    const i = p.i * deg, L = SRC[p.scene];
    let O = [0, 0], u = [-Math.sin(i), Math.cos(i)];
    if (isP(p)) { const G = prismGeo(p.A * deg, SIDE), d = prismPath(G, p.n1, p.n2, i).d; O = G.P; u = [-d[0], -d[1]]; }
    // Il raggio incidente si può afferrare ovunque, non solo dalla sorgente.
    const list = [1.08, 0.85, 0.65, 0.45].map(k => ({ id: 'src', x: O[0] + u[0] * L * k, y: O[1] + u[1] * L * k, r: 30 }));
    if (isS(p)) list.push({ id: 'd', x: -0.13, y: -p.d / 100, r: 26 });
    return list;
  },

  drag(id, wx, wy, p) {
    if (p.show3d && view3) [wx, wy] = view3.unproject(wx, wy, 0);
    const half = v => Math.round(v * 2) / 2, c5 = v => Math.round(v * 20) / 20;
    if (id === 'd') p.d = clamp(half(-wy * 100), 2, 16);
    if (id === 'obj') p.h = clamp(c5(-wy), 0.4, 2.2);
    if (id === 'eye') { p.xe = clamp(c5(wx), -0.8, 2.4); p.ye = clamp(c5(wy), 0.4, 1.1); }
    if (id === 'src') {
      let a;
      if (isP(p)) {
        const G = prismGeo(p.A * deg, SIDE), v = [wx - G.P[0], wy - G.P[1]];
        a = Math.atan2(-v[0] * G.m[1] + v[1] * G.m[0], v[0] * G.m[0] + v[1] * G.m[1]);
      } else a = Math.atan2(-wx, wy);
      if (a < -Math.PI / 2) a = Math.PI / 2;   // oltre la superficie, dalla parte della radente
      p.i = clamp(half(a / deg), 0, 90);
    }
  },

  mount() { stage.reset(); deriving = null; },

  draw(P, s, p, ui) {
    const S = stage.begin(P, ui);
    if (!ui.snapshot) deriving = ui.deriving ?? null;
    // Vista 3D: raggi, angoli e scritte stanno nel piano z = 0 e si proiettano con la camera; le figure delle dimostrazioni restano piatte.
    const proof = ui.deriving && ['fermat', 'huygens'].includes(ui.deriving.id), [pitch, yaw] = CAM[p.scene];
    const V3 = S.snap ? null : camera3d(S, 'refraction', !!p.show3d && !proof, pitch * deg, yaw * deg), V = !proof && V3?.tilt() > 0.001 ? V3 : null, S0 = P.S;
    if (!S.snap) view3 = V;
    if (ui.deriving) {
      const i = isD(p) ? Math.abs(depthOf(p).t1) : p.i * deg, F = { fermat: drawFermat, huygens: drawHuygens }[ui.deriving.id];
      if (F) { F(P, S, p, i, ui.deriving.step, area(P)); return; }
    }
    const keys = ['i', 'n1', 'n2', 'd', 'A', 'h', 'xe', 'ye'];
    const v = S.smooth('p:' + p.scene, keys.map(k => p[k]), 0.09, !!ui.active);
    const q = Object.fromEntries(keys.map((k, j) => [k, Math.abs(v[j] - p[k]) < 1e-3 ? p[k] : v[j]]));
    if (V) { P.flat = S0.bind(P); P.S = (x, y) => P.flat(...V.p(x, y, 0)); P.tilted = true; P.beams = []; }
    DRAW[p.scene](P, S, p, q, ui, V);
    if (V) { lightUp(P); P.S = S0; P.tilted = false; }
  },

  formulas(s, p) {
    const t1 = C(K.t1, '\\theta_1'), t2 = C(K.t2, '\\theta_2'), tL = C(K.lim, '\\theta_L'), i = p.i * deg;
    const S = snell(p.n1, p.n2, i), law = { key: true, tex: `n_1\\sin${t1}=n_2\\sin${t2}` };
    const lim = S.crit != null && { key: isI(p), tex: `${tL}=\\arcsin\\dfrac{n_2}{n_1}=${D(S.crit / deg)}` };
    const r2 = S.tir ? { key: true, tex: `\\sin${t2}=${tn(S.s, 2)}>1:\\ \\text{riflessione totale}`, cls: 'warn' }
      : { key: true, tex: `${t2}=${D(S.r / deg)}` };
    if (isI(p)) {
      const R = fresnel(p.n1, p.n2, i);
      return [
        { h: 'Riflessione' }, { tex: `${C(K.refl, "\\theta_1'")}=${t1}=${D(p.i)}` },
        { h: 'Rifrazione (Snell)' }, law, r2, lim,
        { h: 'Energia (Fresnel, luce non polarizzata)' },
        { tex: `${C(K.refl, 'R')}=\\dfrac{R_s+R_p}{2}=${pc(R)}\\qquad ${C(K.t2, 'T')}=1-R=${pc(1 - R)}` },
        { h: 'Velocità della luce' }, { tex: `v_1=\\dfrac{c}{n_1}=${tn(299792 / p.n1, 0)}\\ \\mathrm{km/s}\\qquad v_2=\\dfrac{c}{n_2}=${tn(299792 / p.n2, 0)}\\ \\mathrm{km/s}` },
      ].filter(Boolean);
    }
    if (isS(p)) {
      const F = slab(p.n1, p.n2, i, p.d / 100), sh = C(K.s, 's');
      return [
        { h: 'Prima faccia' }, law, r2, lim,
        { h: 'Seconda faccia' }, { tex: `n_2\\sin${t2}=n_1\\sin${t1}\\ \\Rightarrow\\ \\text{esce parallelo}` },
        { h: 'Spostamento laterale' },
        F.x != null ? { key: true, tex: `${sh}=d\\,\\dfrac{\\sin(${t1}-${t2})}{\\cos${t2}}=${uq('cm', F.shift * 100)}` } : { tex: `${sh}\\ \\text{non definito: la luce non attraversa}` },
        F.x != null && { tex: `\\text{luce trasmessa (primo passaggio)}\\ ${pc(F.T)}` },
      ].filter(Boolean);
    }
    if (isP(p)) {
      const a = prismAngles(p.n1, p.n2, p.A * deg, i), md = minDev(p.n1, p.n2, p.A * deg), r1 = C(K.t2, 'r_1'), rr = C(K.t2, 'r_2'), e = C(K.e, 'e'), dl = C(K.s, '\\delta');
      const nr = nLam(p, p.n2, 660), nv = nLam(p, p.n2, 410), dr = prismAngles(nLam(p, p.n1, 660), nr, p.A * deg, i).dev, dv = prismAngles(nLam(p, p.n1, 410), nv, p.A * deg, i).dev;
      return [
        { h: 'Luce gialla (589 nm)' },
        { tex: `n_1\\sin${t1}=n_2\\sin${r1}` + (a.r1 != null ? `\\qquad ${r1}=${D(a.r1 / deg)}` : '') },
        a.r2 != null && { tex: `${rr}=A-${r1}=${D(a.r2 / deg)}` },
        a.e != null && { tex: `n_2\\sin${rr}=n_1\\sin${e}\\qquad ${e}=${D(a.e / deg)}` },
        a.dev != null ? { key: true, tex: `${dl}=${t1}+${e}-A=${D(a.dev / deg)}` }
          : { key: true, tex: a.tir === 2 ? `${rr}=${D(a.r2 / deg)}>${tL}:\\ \\text{riflessione totale}` : `\\text{la luce non entra nel prisma}`, cls: 'warn' },
        { h: 'Deviazione minima' },
        md ? { key: true, tex: `${C(K.s, '\\delta_{\\mathrm{min}}')}=${D(md.dev / deg)}\\ \\text{ con }${t1}=${D(md.i / deg)}` } : { tex: `\\text{con questo } A \\text{ il cammino simmetrico non esce mai}` },
        md && { tex: `\\dfrac{n_2}{n_1}=\\dfrac{\\sin\\frac{A+\\delta_{\\mathrm{min}}}{2}}{\\sin\\frac{A}{2}}` },
        p.light === 'white' && { h: `Dispersione${p.disp > 1 ? ' (ampliata ' + times(p.disp).replace('{,}', ',') + '×)' : ''}` },
        p.light === 'white' && { tex: `n(\\lambda)=a+\\dfrac{b}{\\lambda^2}\\qquad n_{\\text{rosso}}=${tn(nr, 3)}\\quad n_{\\text{violetto}}=${tn(nv, 3)}` },
        p.light === 'white' && dr != null && dv != null && { tex: `\\delta_{\\text{violetto}}-\\delta_{\\text{rosso}}=${D((dv - dr) / deg)}` },
      ].filter(Boolean);
    }
    const Z = depthOf(p), hh = C(K.app, "h'"), H = C(K.t1, 'h');
    return [
      { h: 'Rifrazione alla superficie' }, { ...law, key: false },
      { tex: `${t1}=${D(Math.abs(Z.t1) / deg)}\\qquad ${t2}=${D(Math.abs(Z.t2) / deg)}` },
      { h: 'Profondità apparente' },
      { key: true, tex: `${hh}\\approx ${H}\\,\\dfrac{n_2}{n_1}=${uq('m', Z.h0)}\\quad\\text{(solo da sopra)}` },
      { key: true, tex: `${hh}=${H}\\,\\dfrac{n_2\\cos^3${t2}}{n_1\\cos^3${t1}}=${uq('m', Z.hOb)}` },
      { tex: `\\text{la formula per angoli piccoli sbaglia di }${uq('m', Math.abs(Z.h0 - Z.hOb))}` },
    ];
  },

  derivation: () => derivations(K, CT),

  theory: `
<h2>Riflessione e rifrazione</h2>
<p>Quando un raggio incontra la superficie tra due mezzi trasparenti, una parte della luce torna indietro (<b>riflessione</b>) e una parte passa cambiando direzione (<b>rifrazione</b>). Tutti gli angoli si misurano dalla <b>normale</b>, la perpendicolare alla superficie.</p>
$$\\theta_1' = \\theta_1 \\qquad n_1\\sin\\theta_1 = n_2\\sin\\theta_2$$
<p>L'indice di rifrazione $n = c/v$ dice quante volte la luce è più lenta che nel vuoto. Entrando in un mezzo con indice maggiore il raggio si avvicina alla normale, uscendone si allontana.</p>

<h3>Angolo limite e riflessione totale</h3>
<p>Se $n_1 &gt; n_2$, il raggio rifratto si apre più di quello incidente. All'<b>angolo limite</b> arriva a 90° e corre lungo la superficie:</p>
$$\\sin\\theta_L = \\frac{n_2}{n_1}$$
<p>Oltre, la legge di Snell chiederebbe $\\sin\\theta_2 &gt; 1$: il raggio rifratto non esiste e tutta la luce si riflette.</p>

<h3>Quanta luce passa</h3>
<p>Le percentuali $R$ e $T$ sulla scena sono quelle di <b>Fresnel</b> per luce non polarizzata: la media delle due polarizzazioni, senza assorbimento ($T = 1 - R$). Vicino all'angolo limite $R$ sale rapidamente fino al 100%, senza salti. L'opacità dei raggi cresce con l'intensità, ma non è proporzionale: un riflesso del 4% sarebbe quasi invisibile.</p>

<h3>Lastra a facce parallele</h3>
<p>Alla seconda faccia la rifrazione è quella della prima al contrario: il raggio esce <b>parallelo</b> a quello entrante, spostato di</p>
$$s = d\\,\\frac{\\sin(\\theta_1 - \\theta_2)}{\\cos\\theta_2}$$
<p>Se la lastra è meno densa del mezzo intorno, $s$ è negativo: il raggio si sposta dall'altra parte. Tra i riflessi deboli si disegnano solo i primi due: quelli successivi hanno intensità trascurabile.</p>

<h3>Prisma e dispersione</h3>
<p>Le due facce formano l'angolo $A$. Il raggio entra con $\\theta_1$, prosegue con $r_1$, arriva alla seconda faccia con $r_2 = A - r_1$ ed esce con $e$. In tutto devia di</p>
$$\\delta = \\theta_1 + e - A$$
<p>La deviazione è <b>minima</b> quando il cammino è simmetrico ($\\theta_1 = e$): misurarla è un modo preciso per trovare l'indice.</p>
$$\\frac{n_2}{n_1} = \\frac{\\sin\\frac{A + \\delta_{\\min}}{2}}{\\sin\\frac{A}{2}}$$
<p>L'indice dipende dal colore. Qui si usa la legge di Cauchy $n(\\lambda) = a + b/\\lambda^2$, con $b$ ricavato dalla dispersione tabulata di ogni materiale: il violetto devia più del rosso.</p>
<div class="box"><b>Attenzione:</b> nel vetro vero i colori si separano di circa un grado. Per farli vedere, la differenza tra gli indici è <b>ampliata</b> (5 volte all'inizio); con «Dispersione ampliata» a 1 si ha il valore reale. Angoli e formule del pannello valgono per la luce gialla, che non cambia. Nel prisma non si disegnano i riflessi deboli interni.</div>

<h3>Profondità apparente</h3>
<p>L'occhio prolunga all'indietro i raggi che riceve: li vede arrivare da un'<b>immagine virtuale</b> più in alto dell'oggetto. Guardando <b>da sopra</b>, con angoli piccoli ($\\sin\\theta \\approx \\tan\\theta$):</p>
$$h' \\approx h\\,\\frac{n_2}{n_1}$$
<p>È un'<b>approssimazione</b>. Di sbieco l'immagine sale ancora e si sposta verso chi guarda. Per il pennello sottile di raggi disegnato sulla scena, nel piano verticale dell'occhio, vale</p>
$$h' = h\\,\\frac{n_2\\cos^3\\theta_2}{n_1\\cos^3\\theta_1}$$
<p>I raggi fuori da quel piano si incontrano invece sulla verticale dell'oggetto, a profondità $h\\tan\\theta_1/\\tan\\theta_2$: di sbieco l'immagine non è un punto netto. Da sopra i due valori coincidono.</p>

<h3>Prova con la simulazione</h3>
<ol>
  <li>Scegli «Acqua → aria, sotto l'angolo limite» e trascina la sorgente verso la superficie: il raggio rifratto si apre, si affievolisce e a 48,8° sparisce.</li>
  <li>Nella lastra porta $\\theta_1$ da 0° a 90°: lo spostamento cresce da zero fino quasi allo spessore.</li>
  <li>Nel prisma muovi la sorgente e guarda il punto sul grafico: $\\delta$ scende, tocca il minimo e risale.</li>
  <li>In «Profondità apparente» sposta l'occhio sopra l'oggetto: le due formule danno lo stesso valore.</li>
</ol>

<h3>Esercizi</h3>
<details><summary>1. Un raggio passa dall'aria all'acqua ($n = 1{,}33$) con $\\theta_1 = 50^\\circ$. Quanto vale $\\theta_2$?</summary>
<p>$\\sin\\theta_2 = \\sin 50^\\circ/1{,}33 = 0{,}766/1{,}33 = 0{,}576$, quindi $\\theta_2 \\approx 35{,}2^\\circ$.</p></details>
<details><summary>2. Qual è l'angolo limite tra diamante ($n = 2{,}42$) e aria? E tra vetro ($n = 1{,}52$) e acqua?</summary>
<p>Diamante e aria: $\\sin\\theta_L = 1/2{,}42 = 0{,}413$, $\\theta_L \\approx 24{,}4^\\circ$. Vetro e acqua: $\\sin\\theta_L = 1{,}33/1{,}52 = 0{,}875$, $\\theta_L \\approx 61{,}0^\\circ$.</p></details>
<details><summary>3. Un raggio colpisce a 50° una lastra di vetro ($n = 1{,}52$) spessa 10 cm. Di quanto si sposta?</summary>
<p>$\\sin\\theta_2 = 0{,}766/1{,}52 = 0{,}504$, $\\theta_2 = 30{,}3^\\circ$. $s = 10\\,\\sin(19{,}7^\\circ)/\\cos(30{,}3^\\circ) \\approx 3{,}91$ cm.</p></details>
<details><summary>4. Un prisma con $A = 60^\\circ$ ha deviazione minima $38{,}9^\\circ$ in aria. Qual è il suo indice?</summary>
<p>$n = \\sin(49{,}45^\\circ)/\\sin 30^\\circ = 0{,}760/0{,}5 \\approx 1{,}52$: è vetro.</p></details>
<details><summary>5. Una moneta è sul fondo di una piscina profonda 1,60 m. A che profondità sembra, vista da sopra?</summary>
<p>$h' \\approx 1{,}60 \\cdot 1/1{,}33 \\approx 1{,}20$ m: sembra 40 cm più vicina. Vista di sbieco sembrerebbe ancora più in alto.</p></details>
`,
};
