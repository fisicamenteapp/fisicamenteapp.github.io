// «Centro di massa»: trovarlo, vederlo restare fermo in un sistema isolato, seguirlo in un'esplosione, mettersi nel suo riferimento.
// Notazione: r_c, v_c del centro, Q quantità di moto totale, K' energia cinetica interna, μ massa ridotta.
// Scene:
//   find  — due o tre masse sul piano; Play rifà la costruzione (prima m₁ e m₂, poi m₃: proprietà associativa)
//   walk  — persona su un carrello (o una barca) senza attrito: moto relativo ξ(t) assegnato, il resto segue da Q costante
//   blast — proiettile che esplode in volo; chi tocca terra si ferma e da lì il suolo è una forza esterna in più
//   rel   — due corpi (molla o urto) visti insieme dal laboratorio e dal centro di massa

import { clamp, deg, tn } from '../core/math.js';
import { ballM, blockM, springM, tex, palette, reducedMotion } from '../core/manim.js';
import { camera3d, background3d, orbit3d } from '../core/view3d.js';
import { solidScene } from '../core/solid3d.js';
import { fluidTank, liquid } from '../core/fluid3d.js';
import { launcher, ruler, FIELD } from '../core/launch3d.js';
import { Stage, C, CT, brace, dropLines, symVal } from '../core/annot.js';
import { person, flatcar, water } from '../core/shapes.js';
import { sceneStrip, hint } from '../core/strip.js';
import { uq } from '../core/units.js';

const stage = new Stage(), back = background3d('masscenter', { default3d: true, labels: false });
let view3 = null;   // ultima camera 3D, per toccare e trascinare a camera girata
const at3 = (p, x, y) => (p.show3d && view3 ? view3.p(x, y, 0) : [x, y]);
const G = 9.81, T = s => `\\text{${s}}`;
const K = { 1: 'vel', 2: 'weight', 3: 'normal', c: 'friction', i: 'applied', u: 'spring' };   // corpi, centro, K', molla
const BODY = { 1: 'blue', 2: 'red', 3: 'green' };
const is = (p, s) => p.scene === s, hit = p => p.link === 'hit';
const guided = () => document.body.classList.contains('guided');
const lab = (P, x, y, s, color, dx = 0, dy = 0, o = {}) => { const [a, b] = P.S(x, y); tex(P, a + dx, b + dy, s, { size: 16, color, halo: P.M.bg, ...o }); };

// Posto in px attorno alla scena piena: sotto per la condizione (in lezione sta più in basso), a sinistra per il lanciatore.
const phone = () => typeof innerWidth === 'number' && innerWidth <= 680;
const roomOf = p => (!p.show3d ? null : { bottom: { find: 30, walk: p.veh === 'boat' ? 34 : 0, blast: 46, rel: 34 }[p.scene] + (guided() || phone() ? 0 : 36), left: is(p, 'blast') ? (phone() ? 52 : 30) : 0 });

/* ---------------- Fisica (moto esatto) ---------------- */

// Centro di un elenco di [massa, x, y].
const center = l => { const M = l.reduce((a, q) => a + q[0], 0); return [M, l.reduce((a, q) => a + q[0] * q[1], 0) / M, l.reduce((a, q) => a + q[0] * q[2], 0) / M]; };
const points = p => [[p.m1, p.x1, p.y1], [p.m2, p.x2, p.y2], ...(p.m3 > 0 ? [[p.m3, p.x3, p.y3]] : [])];
const buildT = p => (p.m3 > 0 ? 4 : 2);

// Passeggiata: ξ va da −LC/2 + 0,4 a quel valore + d con partenza e arrivo dolci. Restituisce posizioni, velocità e accelerazioni.
const LC = 5, XI0 = -LC / 2 + 0.4, walkT = p => Math.max(1.4, 1.25 * p.d);
function walk(p, t) {
  const Tw = walkT(p), q = clamp(t / Tw, 0, 1), M = p.mp + p.mb, xc = p.mp * XI0 / M + p.vc * t;
  const s = p.d * q ** 3 * (10 - 15 * q + 6 * q * q), w = p.d / Tw * 30 * q * q * (1 - q) ** 2, a = p.d / Tw ** 2 * 60 * q * (1 - q) * (1 - 2 * q);
  return { xc, s, xb: p.vc * t - p.mp / M * s, xp: XI0 + p.vc * t + p.mb / M * s, vb: p.vc - p.mp / M * w, vp: p.vc + p.mb / M * w, ap: p.mb / M * a, ab: -p.mp / M * a, w };
}

// Esplosione: tutto ciò che si sa dal lancio in poi.
function blast(p) {
  const a = p.al * deg, vx = p.v0 * Math.cos(a), vy = p.v0 * Math.sin(a), tf = 2 * vy / G, tb = p.fb * tf, M = p.m1 + p.m2;
  const rb = [vx * tb, vy * tb - G * tb * tb / 2], vb = [vx, vy - G * tb], n = [Math.cos(p.be * deg), Math.sin(p.be * deg)];
  const f = [-p.m2 / M, p.m1 / M].map(k => {                       // v' = ∓(μ/m) u
    const v = [vb[0] + k * p.u * n[0], vb[1] + k * p.u * n[1]], tau = (v[1] + Math.sqrt(v[1] ** 2 + 2 * G * rb[1])) / G;
    return { v, t: tb + tau, x: rb[0] + v[0] * tau, top: rb[1] + Math.max(0, v[1]) ** 2 / (2 * G) };
  });
  return { vx, vy, tf, tb, M, rb, vb, f, R: vx * tf, H: vy * vy / (2 * G), mu: p.m1 * p.m2 / M, t1: Math.min(f[0].t, f[1].t), tEnd: Math.max(f[0].t, f[1].t) };
}
const para = (B, t) => [B.vx * t, B.vy * t - G * t * t / 2];
function piece(B, i, t) {
  const f = B.f[i], q = Math.min(t, f.t) - B.tb;
  return t >= f.t - 1e-9 ? { x: f.x, y: 0, v: [0, 0], land: true } : { x: B.rb[0] + f.v[0] * q, y: B.rb[1] + f.v[1] * q - G * q * q / 2, v: [f.v[0], f.v[1] - G * q] };
}
function blastAt(p, B, t) {
  if (t < B.tb) { const [x, y] = para(B, t), v = [B.vx, B.vy - G * t]; return { one: true, c: [x, y], vc: v, r: [{ x, y, v }, { x, y, v }] }; }
  const r = [piece(B, 0, t), piece(B, 1, t)], w = [p.m1 / B.M, p.m2 / B.M];
  return { r, c: [w[0] * r[0].x + w[1] * r[1].x, w[0] * r[0].y + w[1] * r[1].y], vc: [0, 1].map(k => w[0] * r[0].v[k] + w[1] * r[1].v[k]) };
}

// Due corpi: stato x1, v1, x2, v2. Molla: rotazione esatta di (r, ṙ) con ω = √(k/μ); urto: volo libero e scambio nell'istante esatto.
const L0 = 1.9, side = m => clamp(0.55 * Math.cbrt(m), 0.42, 1.1), gapOf = p => (side(p.m1) + side(p.m2)) / 2;
function rel(s, p) {
  const M = p.m1 + p.m2, mu = p.m1 * p.m2 / M, xc = (p.m1 * s.x1 + p.m2 * s.x2) / M, vc = (p.m1 * s.v1 + p.m2 * s.v2) / M, r = s.x2 - s.x1, v = s.v2 - s.v1;
  const U = hit(p) ? 0 : p.k * (r - L0) ** 2 / 2;
  return { M, mu, xc, vc, r, v, Kc: M * vc * vc / 2, Ki: mu * v * v / 2, U, K: p.m1 * s.v1 ** 2 / 2 + p.m2 * s.v2 ** 2 / 2 };
}
function stepRel(s, dt, p) {
  const R = rel(s, p);
  let r = R.r, v = R.v;
  if (hit(p)) {
    const d = r - gapOf(p), tc = v < 0 ? d / -v : Infinity;
    if (!s.hit && tc <= dt) { s.hit = true; const u = -p.e * v; r += v * tc + u * (dt - tc); v = u; } else r += v * dt;
  } else {
    const w = Math.sqrt(p.k / R.mu), c = Math.cos(w * dt), q = Math.sin(w * dt), e = r - L0;
    r = L0 + e * c + v / w * q; v = v * c - w * e * q;
  }
  const xc = R.xc + R.vc * dt;
  Object.assign(s, { x1: xc - p.m2 / R.M * r, x2: xc + p.m1 / R.M * r, v1: R.vc - p.m2 / R.M * v, v2: R.vc + p.m1 / R.M * v });
}

/* ---------------- Modello pieno ---------------- */

// Trovare il centro: masse infilate su una bacchetta, imperniata in C a un'asta. Un corpo appeso nel suo centro sta in equilibrio
// con qualunque inclinazione, quindi la figura è vera comunque si spostino le masse. L'asta sale quando la costruzione è finita.
const buildQ = (p, t) => (t > 0 ? clamp((t - (p.m3 > 0 ? 3.8 : 1.8)) / 0.2 + 1, 0, 1) : 1);
function solidFind(o, s, p) {
  const pts = points(p), [, cx, cy] = center(pts), [, ax, ay] = center(pts.slice(0, 2)), zb = -Math.max(...pts.map(q => rBall(q[0]))) - 0.16, h = Math.max(0.12, cy * buildQ(p, s.t) ** 2), rod = (a, b) => o.rods.push({ a: [...a, 0], b: [...b, 0], r: 0.045, color: 'steel' });
  rod([p.x1, p.y1], [p.x2, p.y2 + 1e-4]);
  if (p.m3 > 0) rod([ax, ay], [p.x3, p.y3 + 1e-4]);
  o.rods.push({ a: [cx, 0, zb], b: [cx, h + 0.05, zb], r: 0.05, color: 'wood' }, { a: [cx, 0, zb], b: [cx, 0.09, zb], r: 0.42, color: 'wood' }, { a: [cx, h, zb], b: [cx, h, 0.07], r: 0.032, color: 'wood' });
  pts.forEach(([m, x, y], i) => o.balls.push({ c: [x, y, 0], r: rBall(m), color: BODY[i + 1] }));
  o.boxes.push({ c: [3.1, -0.15, -0.1], s: [26, 0.3, 2.4], color: 'solid', mu: 0.06 });
  o.bars.push({ a: [0, 0, 0], b: [0, 4.5, 0], r: 0.022, color: 'steel' });   // asta delle quote (asse y)
  o.cx = 3.1; o.floor = -0.3;
}

// Persona alta 1,75 m che cammina: i piedi seguono la strada fatta sul carrello (s), il passo si accorcia quando rallenta.
function walker(o, x, H, s, w) {
  const f = 2 * Math.PI * s / 1.3, A = 0.3 * clamp(w / 0.7, 0, 1), limb = (a, b, r, r2, color) => o.rods.push({ a, b, r, r2, round: true, color }), hip = H + 0.88 - 0.12 * A * A / 0.09 * 0.4;
  for (const k of [-1, 1]) {
    const sn = k * Math.sin(f), z = 0.1 * k, foot = [x + A * sn, H + 0.06 + 0.3 * A * Math.max(0, k * Math.cos(f)), z], kn = [(x + foot[0]) / 2 + 0.05 + 0.25 * A * Math.max(0, k * Math.cos(f)), (hip + foot[1]) / 2, z];
    limb([x, hip, z], kn, 0.085, 0.07, '#4a5468'); limb(kn, foot, 0.07, 0.055, '#4a5468');
    limb([x, H + 1.36, 0.24 * k], [x - 0.9 * A * sn + 0.04, H + 0.84, 0.29 * k], 0.06, 0.045, 'blue');
  }
  limb([x, hip + 0.06, 0], [x + 0.02, H + 1.3, 0], 0.165, 0.19, 'blue');
  o.balls.push({ c: [x + 0.03, H + 1.61, 0], r: 0.145, color: '#d8a883' }, { c: [x - 0.012, H + 1.655, 0], r: 0.138, color: '#4b3527', cast: false });
}
const DK = 1.7;                                                      // larghezza del carrello e della barca (m)
function solidWalk(o, s, p, W) {
  const w = walk(p, s.t), boat = p.veh === 'boat', H = boat ? 0.5 : 1, h = LC / 2, len = 3 * (W.xmax - W.xmin);
  walker(o, w.xp, H, w.s, w.w);
  if (boat) {
    const pier = Math.abs(p.vc) < 1e-9, x0 = W.xmin - 1.5, x1 = pier ? h + 0.04 : W.xmax + 1.5;
    o.shapes = [{ pts: [[-h, H], [-h + 0.35, -0.35], [h - 0.55, -0.35], [h, H]], d: DK, c: [w.xb, 0, 0], color: 'wood', bevel: 0.05 }];
    o.boxes.push({ c: [w.xb, 0.08, 0], s: [LC - 0.5, 0.82, DK - 0.04], draw: false });
    if (pier) o.boxes.push({ c: [h + 5.05, (H - 1.25) / 2, 0], s: [10, H + 1.25, 2.7], color: 'solid', mu: 0.3 });
    o.floor = -1.25; o.cx = (x0 + x1) / 2;
    o.after = dark => fluidTank({ x: (x0 + x1) / 2, z: 0, w: x1 - x0, d: 2.6, y: -1.24, level: 0, h: 1.5, liq: liquid(1000, dark), body: { c: [w.xb, -0.175, 0], s: [LC - 0.95, 0.35, DK] }, ground: -1.25 });
    return;
  }
  o.boxes.push({ c: [w.xb, H - 0.04, 0], s: [LC, 0.08, DK], color: 'wood' }, { c: [w.xb, H - 0.23, 0], s: [LC, 0.3, DK - 0.12], color: 'red' });
  const r = 0.32 / 1.13;
  for (const k of [-1, 1]) {
    o.boxes.push({ c: [w.xb + k * 1.7, 0.54, 0], s: [0.5, 0.24, DK - 0.7], color: 'steel' });
    for (const z of [1, -1]) o.wheels.push({ c: [w.xb + k * 1.7, 0.32, z * (DK / 2 - 0.12)], r, spin: -w.xb / 0.32, cast: z > 0 });
  }
  o.boxes.push({ c: [0, -0.17, 0], s: [len, 0.34, DK + 0.8], color: 'solid', mu: 0.06 }); o.floor = -0.34;
}

// Esplosione: come nel moto parabolico la quota è quella del centro, quindi il terreno sta un raggio (R0) più in basso. I pezzi hanno
// raggi diversi: negli ultimi due raggi di quota scendono (o salgono) di quel poco che serve perché ognuno appoggi davvero a terra.
const rPiece = m => (6.5 * Math.cbrt(m) + 4) * 1.15;                  // px
function solidBlast(o, s, p, W, k, dark) {
  const B = blast(p), t = Math.min(s.t, B.tEnd), q = blastAt(p, B, t), R0 = rPiece(B.M) * k, w = W.xmax - W.xmin, z1 = 3.4 * R0, h = 2 * R0, cx = (W.xmin + W.xmax) / 2;
  const put = (x, y, r, color) => { o.balls.push({ c: [x, y + (r - R0) * clamp(1 - y / (2 * R0), 0, 1), 0], r, color, cast: false }); o.spots.push({ c: [x, -R0 * 0.97, 0], r: 1.25 * r, alpha: dark ? 0.62 : 0.42 }); };
  launcher(o, R0, 0, p.al * deg, 0, dark);
  o.boxes.push({ c: [cx, -R0 - h / 2, 0], s: [4 * w, h, 2 * z1], color: FIELD[dark ? 0 : 1], mu: 0.22 });
  if (q.one) put(...q.c, R0, 'yellow'); else q.r.forEach((r, i) => put(r.x, r.y, rPiece(i ? p.m2 : p.m1) * k, BODY[i + 1]));
  Object.assign(o, { unit: 3.2 * R0, floor: -R0 - h, cx, far: Math.max(1.25 * w, 40 * R0) / (3.2 * R0), light: [-0.16, 0.86, 0.60] });
  return { R0, h, z1 };
}

// Due guide uguali, una sopra l'altra: lo stesso moto dal laboratorio e dal centro. La luce arriva da davanti: quella di sopra non fa ombra su quella di sotto.
const ZR = 0.72, HR = 0.26;
function solidRel(o, s, p) {
  const R = rel(s, p), w = [side(p.m1), side(p.m2)], yb = Math.min(...w) / 2;
  for (const [y0, sh] of [[LAB, 0], [CMF, R.xc]]) {
    const X = [s.x1 - sh, s.x2 - sh];
    w.forEach((a, i) => o.boxes.push({ c: [X[i], y0 + a / 2, 0], s: [a, a, a], color: BODY[i + 1] }));
    if (!hit(p)) o.springs.push({ a: [X[0] + w[0] / 2, y0 + yb], b: [X[1] - w[1] / 2, y0 + yb], n: 9, r: Math.min(0.14, 0.7 * yb), wire: 0.018 * clamp((p.k / 12) ** 0.25, 0.7, 1.6), color: palette({ bg: '#0B0B0D' }).vec.spring });
    o.boxes.push({ c: [0, y0 - HR / 2, 0], s: [12.6, HR, 2 * ZR], color: 'solid', mu: 0.04 });
  }
  for (const x of [-5.7, 5.7]) o.rods.push({ a: [x, -1.3, -ZR - 0.09], b: [x, LAB + 0.12, -ZR - 0.09], r: 0.07, color: 'steel' });
  o.floor = -1.3; o.light = [-0.18, 0.80, 0.66];
}

/* ---------------- Scene ---------------- */

// Il simbolo del centro di massa: cerchio a quarti.
function cmMark(P, x, y, { label = 'C', dx = 0, dy = -21, alpha = 1, r = 8 } = {}) {
  const { ctx, M } = P, [a, b] = P.S(x, y), col = M.vec[K.c];
  ctx.save(); ctx.globalAlpha = alpha;
  ctx.fillStyle = M.bg; ctx.beginPath(); ctx.arc(a, b, r, 0, 7); ctx.fill();
  ctx.fillStyle = ctx.strokeStyle = col; ctx.lineWidth = 2;
  for (const q of [0, Math.PI]) { ctx.beginPath(); ctx.moveTo(a, b); ctx.arc(a, b, r, q, q + Math.PI / 2); ctx.fill(); }
  ctx.beginPath(); ctx.arc(a, b, r, 0, 7); ctx.stroke(); ctx.restore();
  if (label) tex(P, a + dx, b + dy, label, { size: 17, color: col, halo: M.bg, alpha });
}
const rBall = m => 0.17 * Math.cbrt(m) + 0.05;

function drawFind(P, S, s, p, ui, V) {
  const M = P.M, pts = points(p), [, cx, cy] = center(pts), gold = M.vec[K.c], two = pts.length < 3;
  const [, ax, ay] = center(pts.slice(0, 2)), g = S.grow('seg', 0.7), go = s.t > 0, q1 = go ? clamp(s.t / 1.8, 0, 1) : 1, q2 = go ? clamp((s.t - 2.1) / 1.7, 0, 1) : 1;
  const ease = q => q * q * (3 - 2 * q), at = (A, B, q) => [A[0] + (B[0] - A[0]) * q, A[1] + (B[1] - A[1]) * q];
  const p1 = [p.x1, p.y1], p2 = [p.x2, p.y2], p3 = [p.x3, p.y3], A = [ax, ay];
  if (!V) P.line([p1, at(p1, p2, g)], { color: M.text, width: 1.6, alpha: 0.6 });
  if (!V && !two && (!go || q1 >= 1)) P.line([A, at(A, p3, g)], { color: M.text, width: 1.6, alpha: 0.6 });
  const now = !go ? [cx, cy] : q1 < 1 ? at(p1, A, ease(q1)) : two ? A : at(A, [cx, cy], ease(q2)), done = !go || (two ? q1 >= 1 : q2 >= 1);
  // Masse molto diverse: C cade nella palla più grande. Sotto la palla, C sta da un lato del perno e la distanza corta dall'altro, senza graffa.
  const big = p.m1 >= p.m2 ? 1 : 2, rB = rBall(Math.max(p.m1, p.m2)) * P.cam.scale, pB = big === 1 ? p1 : p2, near = V && two && done && Math.hypot(pB[0] - now[0], pB[1] - now[1]) * P.cam.scale < rB + 24, dirB = pB[0] > now[0] ? 1 : -1, cAt = near ? { dx: -15 * dirB, dy: rB + (dirB > 0 ? 36 : 14) } : null;
  if (two && done && Math.hypot(p.x2 - p.x1, p.y2 - p.y1) > 0.8) {
    const sd = p.x2 >= p.x1 ? -1 : 1, D = Math.hypot(p.x2 - p.x1, p.y2 - p.y1), v = (n, m) => (p.num ? symVal(P, `d_${n}`, uq('m', D * m / (p.m1 + p.m2))) : `d_${n}`);
    if (near) lab(P, ...pB, v(big, Math.min(p.m1, p.m2)), M.vec[K[big]], 4 * dirB, rB + 16, { align: dirB > 0 ? 'left' : 'right' });
    if (!near || big !== 1) brace(P, p1, now, v(1, p.m2), { side: sd, gap: 24, color: M.vec[K[1]], grow: S.grow('d1', 0.8) });
    if (!near || big !== 2) brace(P, now, p2, v(2, p.m1), { side: sd, gap: 24, color: M.vec[K[2]], grow: S.grow('d2', 0.8) });
  }
  if (V) for (let y = 1; y <= 4; y++) { const [a, b] = P.S(0, y); P.line([P.cam.toWorld(a - 6, b), P.cam.toWorld(a + 6, b)].map(q => V.unproject(...q, 0)), { color: M.text, width: 1.4, alpha: 0.6 }); }   // tacche ogni metro
  if (p.showProj && done) {
    dropLines(P, cx, cy, { toY: 0, toX: 0, color: gold, alpha: S.grow('proj', 0.6) });
    if (cy > 0.35) lab(P, cx, 0, p.num ? symVal(P, 'x_c', uq('m', cx)) : 'x_c', gold, V ? 0.42 * P.cam.scale + 12 : 0, V ? 4 : 17, V ? { align: 'left' } : {});
    if (cx > 0.35) lab(P, 0, cy, p.num ? symVal(P, 'y_c', uq('m', cy)) : 'y_c', gold, -12, 0, { align: 'right' });
  }
  if (!two && (!go || q1 >= 1)) cmMark(P, ax, ay, { label: 'C_{12}', r: 5, alpha: 0.75, dy: ay > p.y3 ? -19 : 19 });
  pts.forEach(([m, x, y], i) => {
    const r = rBall(m), up = V || two || y >= cy ? -1 : 1;
    if (!V) ballM(P, M, x, y, { r, color: BODY[i + 1], grow: S.born('m' + i), selected: ui.active === 'p' + (i + 1) });
    lab(P, x, y, p.num ? symVal(P, `m_${i + 1}`, uq('kg', m, 1)) : `m_${i + 1}`, M.vec[K[i + 1]], 0, up * (r * P.cam.scale + 17));
  });
  cmMark(P, ...now, { label: done ? 'C' : null, ...(cAt ?? { dy: -21, dx: two ? -5 : 16 }), r: 9 });
}

function drawWalk(P, S, s, p, ui, V) {
  const M = P.M, w = walk(p, s.t), sc = P.cam.scale, boat = p.veh === 'boat', H = boat ? 0.5 : 1, gold = M.vec[K.c], drift = p.vc * s.t, go = s.t > 0;
  if (V) { /* mezzo e persona sono solidi */ } else if (boat) {
    water(P, -1.25, 0, { phase: 0 });
    if (Math.abs(p.vc) < 1e-9) P.poly([[LC / 2 + 0.05, -1.25], [LC / 2 + 0.05, H], [LC / 2 + 9, H], [LC / 2 + 9, -1.25]], { fill: M.solid, stroke: M.solidEdge });
    const h = LC / 2, X = x => w.xb + x;
    P.poly([[X(-h), H], [X(h), H], [X(h - 0.55), -0.35], [X(-h + 0.35), -0.35]], { fill: M.body.wood, stroke: M.text, width: 1.8, alpha: 0.95 });
  } else { P.ground(0); flatcar(P, w.xb, { len: LC, deck: H, color: 'red', rot: -w.xb / 0.32, minPx: 0 }); }
  // Dove sarebbero carrello e persona senza la passeggiata.
  const far = Math.abs(w.s) > 0.02, db0 = w.xb - drift, yb = V ? H - 0.38 : -0.4;
  if (far) {
    // Nel modello pieno resta solo la parte che il carrello ha lasciato libera, così non gli passa davanti.
    if (V) { const a = db0 < 0 ? w.xb + LC / 2 : w.xb - LC / 2, b = a - db0; P.line([[a, H], [b, H], [b, H - 0.38], [a, H - 0.38]], { color: M.text, width: 1.3, dash: [4, 5], alpha: 0.6 }); }
    else P.line([[drift - LC / 2, H], [drift - LC / 2, H - 0.36], [drift + LC / 2, H - 0.36], [drift + LC / 2, H]], { color: M.text, width: 1.3, dash: [4, 5], alpha: 0.6 });
    P.line([[XI0 + drift, H], [XI0 + drift, H + 2.05]], { color: M.vec[K[1]], width: 1.3, dash: [4, 5], alpha: 0.7 });
  }
  if (!V) person(P, w.xp, H, { minPx: 0, shirt: 'blue' });
  lab(P, w.xp, H + 0.9, 'm_p', M.vec[K[1]], 0.42 * sc, 10);
  (V ? (a, b, c, d, e, f, g, o) => tex(P, ...P.flat(...V.p(b, c - 0.04, DK / 2)), d, { size: 16, color: '#fff' }) : lab)(P, w.xb, H - 0.19, 'm_b', M.text, 0, 0, { size: 14, halo: null });
  // Centro: retta verticale e simbolo alla sua quota.
  const yc = (p.mp * (H + 0.95) + p.mb * H * 0.65) / (p.mp + p.mb);
  P.line([[w.xc, -0.1], [w.xc, H + 2.35]], { color: gold, width: 1.6, dash: [5, 5], alpha: 0.9 });
  cmMark(P, w.xc, yc, { label: null }); lab(P, w.xc, -0.1, 'C', gold, 0, 13);
  const v = (sym, d) => (p.num ? symVal(P, sym, uq('m', Math.abs(d))) : sym), dp = w.xp - XI0 - drift, db = w.xb - drift;
  if (Math.abs(dp) * sc > 24) brace(P, [XI0 + drift, H + 1.95], [w.xp, H + 1.95], v('\\Delta x_p', dp), { side: 1, gap: 6, color: M.vec[K[1]] });
  if (Math.abs(db) * sc > 24) brace(P, [w.xb + LC / 2, yb], [drift + LC / 2, yb], v('\\Delta x_b', db), { side: -1, gap: 6, color: M.vec[K[2]] });
  if (p.showVel) {
    const ar = (x, y, vel, k, l) => Math.abs(vel) > 0.04 && P.arrow(x, y, x + vel, y, { color: k, width: 3.2, key: l, label: l });
    ar(w.xp + 0.3, H + 1.35, w.vp, K[1], 'v_p'); ar(w.xb + (w.vb < 0 ? -LC / 2 - 0.5 : LC / 2 + 0.5), H - 0.19, w.vb, K[2], 'v_b');
    if (Math.abs(p.vc) > 0.01) ar(w.xc, H + 2.2, p.vc, K.c, 'v_c');
  }
  if (!go) P.handle(XI0 + p.d, H);
  if (!go) P.line([[XI0, H + 0.02], [XI0 + p.d, H + 0.02]], { color: M.vec[K[1]], width: 3, dash: [6, 6], alpha: 0.9 });
}

function drawBlast(P, S, s, p, ui, V) {
  const M = P.M, B = blast(p), t = Math.min(s.t, B.tEnd), q = blastAt(p, B, t), sc = P.cam.scale, gold = M.vec[K.c], g = S.grow('par', 1), px = m => (V ? rPiece(m) * V.kpx : 6.5 * Math.cbrt(m) + 4) / (V ? 1 : sc);
  if (!V) P.ground(0);
  const arc = (f, a, b, n = 60) => Array.from({ length: n + 1 }, (_, i) => f(a + (b - a) * i / n));
  P.line(arc(u => para(B, u), 0, B.tf * g), { color: gold, width: 1.8, dash: [6, 6], alpha: 0.75 });
  const cAt = u => blastAt(p, B, u).c;
  if (t > 0) P.line([...arc(cAt, 0, Math.min(t, B.t1), 80), ...(t > B.t1 ? arc(cAt, B.t1, t, 50) : [])], { color: gold, width: 3 });
  if (!q.one) q.r.forEach((r, i) => P.line(arc(u => { const z = piece(B, i, u); return [z.x, z.y]; }, B.tb, Math.min(t, B.f[i].t)), { color: M.vec[K[i + 1]], width: 2.2 }));
  if (t === 0) {
    const k = 4.4 * p.v0 / sc;
    P.arrow(0, 0, k * Math.cos(p.al * deg), k * Math.sin(p.al * deg), { color: K.c, key: 'v0', width: 3.4, label: 'v_0' });
    P.circle(...B.rb, 4, { fill: M.text }); lab(P, ...B.rb, T('esplosione'), M.text, 0, B.vb[1] > -1 ? -20 : 0, B.vb[1] > -1 ? {} : { align: 'left' });
    P.handle(...B.rb, ui.active === 'tb');
    // Direzione in cui si separano i pezzi.
    const n = [Math.cos(p.be * deg), Math.sin(p.be * deg)], L = 34 / sc;
    P.line([[B.rb[0] - n[0] * L, B.rb[1] - n[1] * L], [B.rb[0] + n[0] * L, B.rb[1] + n[1] * L]], { color: M.text, width: 1.6, dash: [3, 4], alpha: 0.7 });
  }
  // Lampo dello scoppio: 0,18 s, solo luce.
  if (V && !reducedMotion() && t >= B.tb && t < B.tb + 0.18) {
    const f = (t - B.tb) / 0.18, [a, b] = P.S(...B.rb), R = px(B.M) * sc * (1.5 + 3 * Math.sqrt(f)), gr = P.ctx.createRadialGradient(a, b, 0, a, b, R);
    gr.addColorStop(0, `rgba(255,236,170,${0.9 * (1 - f)})`); gr.addColorStop(1, 'rgba(255,190,80,0)');
    P.ctx.save(); P.ctx.fillStyle = gr; P.ctx.beginPath(); P.ctx.arc(a, b, R, 0, 7); P.ctx.fill(); P.ctx.restore();
  }
  if (V && q.one) { /* il proiettile è solido */ } else if (q.one) ballM(P, M, ...q.c, { r: px(B.M), color: 'yellow', spin: 0 });
  else {
    P.line([[q.r[0].x, q.r[0].y], [q.r[1].x, q.r[1].y]], { color: M.text, width: 1.2, alpha: 0.5 });
    q.r.forEach((r, i) => {
      const m = i ? p.m2 : p.m1, R = px(m);
      if (!V) ballM(P, M, r.x, r.y + (r.land ? R : 0), { r: R, color: BODY[i + 1] });
      lab(P, r.x, r.y, `m_${i + 1}`, M.vec[K[i + 1]], 0, r.land ? (V ? -R * sc - 16 : 20) : (r.y < q.c[1] ? 1 : -1) * (R * sc + 16));
      if (p.showVel && !r.land) { const L = 2.6 / sc; P.arrow(r.x, r.y, r.x + r.v[0] * L, r.y + r.v[1] * L, { color: K[i + 1], key: 'v' + i, width: 2.8 }); }
    });
  }
  if (t > 0) cmMark(P, ...q.c, { label: q.one ? null : 'C', dx: q.one ? 0 : 17, dy: q.one ? 0 : -14, r: 7 });
}

const LAB = 2, CMF = 0;                                             // quote dei due piani
function drawRel(P, S, s, p, ui, V) {
  const M = P.M, R = rel(s, p), gold = M.vec[K.c], w1 = side(p.m1), w2 = side(p.m2), kv = 0.42;
  const lane = (y0, sh, vsh, name, key) => {
    if (!V) P.line([[-6, y0], [6, y0]], { color: M.text, width: 1.8, alpha: 0.85 });
    lab(P, V ? 5.3 : 6, y0, name, M.muted, 0, V ? -30 : -13, { align: 'right', size: 14 });
    const X = [s.x1 - sh, s.x2 - sh], vel = [s.v1 - vsh, s.v2 - vsh], C0 = R.xc - sh, yb = y0 + Math.min(w1, w2) / 2;
    if (!V && !hit(p)) springM(P, M, [X[0] + w1 / 2, yb], [X[1] - w2 / 2, yb]);
    [w1, w2].forEach((w, i) => {
      if (Math.abs(X[i]) > 6.6) return;
      if (!V) blockM(P, M, X[i], y0 + w / 2, { w, h: w, color: BODY[i + 1], grow: S.born(key + i) });
      if (V) tex(P, ...P.flat(...V.p(X[i], y0 + w / 2, w / 2)), `m_${i + 1}`, { size: 16, color: '#fff' });
      else lab(P, X[i], y0 + w / 2, `m_${i + 1}`, M.text, 0, 0, { size: 14, halo: null });
      const l = `v_${i + 1}${key === 'c' ? "'" : ''}`;
      if (p.showVel && Math.abs(vel[i]) > 0.03) P.arrow(X[i], y0 + w + 0.15, X[i] + kv * vel[i], y0 + w + 0.15, { color: K[i + 1], width: 3.2, key: key + 'v' + i });
      // Il simbolo sta sopra il suo corpo, non in punta: quando i due si avvicinano le punte si incontrano.
      if (p.showVel && Math.abs(vel[i]) > 0.03) lab(P, X[i], y0 + w + 0.15, l, M.vec[K[i + 1]], 0, -15, { size: 16 });
    });
    cmMark(P, C0, y0, { label: 'C', dy: 21 });
    if (key === 'l' && p.showVel && Math.abs(R.vc) > 0.03) P.arrow(C0 + 0.16, y0, C0 + 0.16 + kv * R.vc, y0, { color: K.c, width: 3.2, key: 'vc', label: 'v_c' });
  };
  lane(LAB, 0, 0, T('dal laboratorio'), 'l');
  lane(CMF, R.xc, R.vc, T('dal centro di massa'), 'c');
  // Energia: la barra del laboratorio è quella del centro più il pezzo K_c, che non cambia mai.
  const E0 = Math.max(s.E0, 1e-6), W = 6.6 / E0, x0 = -1.5;
  const bar = (y, parts) => { let x = x0; for (const [v, col, l] of parts) { const L = v * W; if (l && L > 0.004) { P.poly([[x, y], [x + L, y], [x + L, y - 0.32], [x, y - 0.32]], { fill: col, alpha: 0.85 }); if (L * P.cam.scale > 26) lab(P, x + L / 2, y - 0.16, l, M.bg, 0, 0, { size: 13, halo: null }); } x += L; } };
  const ci = M.vec[K.i], cu = M.vec[K.u];
  bar(LAB - 0.32, [[R.Kc, gold, 'K_c'], [R.Ki, ci, "K'"], [R.U, cu, 'U']]);
  bar(CMF - 0.32, [[R.Kc, gold, null], [R.Ki, ci, "K'"], [R.U, cu, 'U']]);
  if (s.t === 0) for (const h of spots(s, p)) P.handle(h.x, h.y, ui.active === h.id);
}

// Maniglie nel piano della scena; `handles` le porta dove la camera 3D le mostra.
const handles = (s, p) => spots(s, p).map(h => { const [x, y] = at3(p, h.x, h.y); return { ...h, x, y }; });
function spots(s, p) {
  if (is(p, 'find')) return s.t > 0 ? [] : points(p).map((q, i) => ({ id: 'p' + (i + 1), x: q[1], y: q[2], r: 34 }));
  if (s.t > 0) return [];
  if (is(p, 'walk')) return [{ id: 'd', x: XI0 + p.d, y: p.veh === 'boat' ? 0.5 : 1, r: 34 }];
  if (is(p, 'blast')) { const B = blast(p); return [{ id: 'tb', x: B.rb[0], y: B.rb[1], r: 34 }]; }
  if (!hit(p)) return [{ id: 'A', x: s.x2, y: LAB + side(p.m2) / 2, r: 34 }];
  return [1, 2].map(i => ({ id: 'v' + i, x: s['x' + i] + 0.42 * p['v' + i], y: LAB + side(p['m' + i]) + 0.15, r: 30 }));
}

/* ---------------- Dimostrazioni ---------------- */

const c1 = x => CT(K[1], x), c2 = x => CT(K[2], x), cc = x => CT(K.c, x), ci = x => CT(K.i, x);
const DERIV = {
  dist: { title: 'Dove sta il centro di due masse', result: 'm_1d_1=m_2d_2', steps: [
    { tex: `${cc('x_c')}=\\frac{m_1x_1+m_2x_2}{m_1+m_2}`, note: 'Asse x lungo la retta delle due masse' },
    { tex: `(m_1+m_2)\\,${cc('x_c')}=m_1x_1+m_2x_2`, note: 'Moltiplichiamo per la massa totale' },
    { tex: `m_1(${cc('x_c')}-x_1)=m_2(x_2-${cc('x_c')})`, note: 'A sinistra ciò che riguarda la prima massa, a destra la seconda' },
    { tex: `m_1${c1('d_1')}=m_2${c2('d_2')}`, note: 'Le due differenze sono le distanze dal centro' },
    { box: `m_1${c1('d_1')}=m_2${c2('d_2')}`, note: 'Distanze inverse alle masse: il centro sta più vicino alla massa maggiore' },
  ] },
  card: { title: 'Prima equazione cardinale', result: 'F^{(ext)}=M a_c', steps: [
    { tex: `M${cc('\\vec r_c')}=m_1\\vec r_1+m_2\\vec r_2`, note: 'La definizione, moltiplicata per la massa totale' },
    { tex: `M${cc('\\vec v_c')}=m_1\\vec v_1+m_2\\vec v_2=\\vec Q`, note: 'Quanto cambia in un secondo: compare la quantità di moto totale' },
    { tex: `M${cc('\\vec a_c')}=m_1\\vec a_1+m_2\\vec a_2`, note: 'Ancora una volta: dalle velocità alle accelerazioni' },
    { tex: `M${cc('\\vec a_c')}=(\\vec F_1+\\vec f)+(\\vec F_2-\\vec f)`, note: 'Su ogni corpo la forza esterna e quella interna; le interne sono opposte (terzo principio)' },
    { tex: `M${cc('\\vec a_c')}=\\vec F_1+\\vec F_2`, note: 'Le forze interne si cancellano, qualunque esse siano' },
    { box: `M${cc('\\vec a_c')}=\\vec F_1+\\vec F_2`, note: 'Solo le forze esterne muovono il centro. Senza forze esterne il centro va a velocità costante' },
  ] },
  recoil: { title: 'Di quanto arretra il carrello', result: '\\Delta x_b=-\\frac{m_p}{m_p+m_b}d', steps: [
    { tex: `m_p${c1('\\Delta x_p')}+m_b${c2('\\Delta x_b')}=0`, note: 'Nessuna forza esterna orizzontale: il centro non si sposta' },
    { tex: `${c1('\\Delta x_p')}=d+${c2('\\Delta x_b')}`, note: 'd è misurata sul carrello, che intanto si muove' },
    { tex: `m_p(d+${c2('\\Delta x_b')})+m_b${c2('\\Delta x_b')}=0`, note: 'Sostituiamo' },
    { tex: `${c2('\\Delta x_b')}=-\\frac{m_p}{m_p+m_b}d`, note: 'Il segno meno dice che va dalla parte opposta' },
    { box: `${c2('\\Delta x_b')}=-\\frac{m_p}{m_p+m_b}d`, note: 'Conta solo d: camminare piano o in fretta non cambia lo spostamento' },
  ] },
  koenig: { title: 'Teorema di Koenig', result: "K=K'+\\frac{1}{2}M v_c^2", steps: [
    { tex: `v_1=${cc('v_c')}+${ci("v_1'")}\\ ,\\ \\ v_2=${cc('v_c')}+${ci("v_2'")}`, note: 'Velocità del centro più velocità vista dal centro' },
    { tex: `K=\\sum\\frac{1}{2}m_i(${cc('v_c')}+${ci("v_i'")})^2`, note: 'Energia cinetica nel laboratorio, sommata sui corpi' },
    { tex: `K=\\frac{1}{2}M${cc('v_c^2')}+${ci("K'")}+${cc('v_c')}\\sum m_i${ci("v_i'")}`, note: 'Sviluppiamo i quadrati; il doppio prodotto si raccoglie' },
    { tex: `\\sum m_i${ci("v_i'")}=0`, note: 'Visto dal centro, il centro è fermo: la quantità di moto totale è zero' },
    { tex: `K=${ci("K'")}+\\frac{1}{2}M${cc('v_c^2')}`, note: 'Il termine misto sparisce' },
    { box: `K=${ci("K'")}+\\frac{1}{2}M${cc('v_c^2')}`, note: 'Energia interna più energia del centro, come se tutta la massa fosse lì' },
  ] },
  mu: { title: 'Energia interna e massa ridotta', result: "K'=\\frac{1}{2}\\mu v^2", steps: [
    { tex: `${ci("v_1'")}=-\\frac{m_2}{M}v\\ ,\\ \\ ${ci("v_2'")}=\\frac{m_1}{M}v`, note: 'v = v₂ − v₁ è la velocità relativa; dal centro le velocità sono inverse alle masse' },
    { tex: `${ci("K'")}=\\frac{1}{2}m_1\\frac{m_2^2}{M^2}v^2+\\frac{1}{2}m_2\\frac{m_1^2}{M^2}v^2`, note: 'Sommiamo le due energie' },
    { tex: `${ci("K'")}=\\frac{1}{2}\\frac{m_1m_2(m_2+m_1)}{M^2}v^2`, note: 'Raccogliamo' },
    { tex: `${ci("K'")}=\\frac{1}{2}\\mu v^2\\ ,\\ \\ \\mu=\\frac{m_1m_2}{m_1+m_2}`, note: 'Un solo corpo, con la massa ridotta e la velocità relativa' },
    { box: `${ci("K'")}=\\frac{1}{2}\\mu v^2\\ ,\\ \\ \\mu=\\frac{m_1m_2}{m_1+m_2}`, note: 'È tutta e sola l’energia che un urto può dissipare' },
  ] },
};
const DOF = { find: ['dist', 'card'], walk: ['recoil', 'card'], blast: ['card', 'mu'], rel: ['koenig', 'mu', 'card'] };

const FIND = { m1: 2, m2: 1, m3: 0, x1: 0.8, y1: 0.9, x2: 5.4, y2: 2.1, x3: 2.6, y3: 3.6 };
const WALK = { mp: 70, mb: 140, d: 4, vc: 0, veh: 'cart' }, BLAST = { m1: 1, m2: 1, v0: 20, al: 60, fb: 0.5, u: 12, be: 0 }, REL = { m1: 2, m2: 1, k: 12, A: 0.9, vc: 0.6, link: 'spring', v1: 2, v2: -1, e: 1 };
const DEF = { find: FIND, walk: WALK, blast: BLAST, rel: REL };
const pr = (label, scene, values, num = true) => ({ label, values: { scene, ...DEF[scene], num, ...values } });
const num = (key, label, short, unit, min, max, step, value, sc, o = {}) => ({ key, label, short, unit, min, max, step, value, showIf: typeof sc === 'function' ? sc : p => sc.includes(p.scene), ...o });
const early = s => !s.hit;                                           // urto: masse ed e si cambiano finché non è avvenuto
const relTune = (s, p) => is(p, 'rel') && (!hit(p) || early(s));

export default {
  id: 'masscenter',
  sceneVec: p => (p.showVel ? ['v'] : []),   // la velocità è già sulla scena: niente simbolo doppio
  title: 'Centro di massa',
  subtitle: 'Media pesata, sistemi isolati, esplosioni e riferimento del centro',
  dt: 1 / 240,
  drawBackground(ctx, cam, colors) {
    if (ctx.canvas.isConnected) { back(ctx, cam, colors, true); return; }
    ctx.fillStyle = palette(colors).bg; ctx.fillRect(0, 0, cam.w, cam.h);   // istantanee: disegno piatto su fondo pieno
  },
  orbit(dx, dy, p) { return orbit3d('masscenter', !!p.show3d, dx, dy); },
  gridLabels: p => (is(p, 'blast') || is(p, 'find') ? 'x' : false),

  params: [
    { key: 'scene', type: 'select', label: 'Situazione', value: 'find', refit: true, options: [
      { value: 'find', label: 'Trovare il centro' }, { value: 'walk', label: 'Sistema isolato' },
      { value: 'blast', label: 'Esplosione in volo' }, { value: 'rel', label: 'Visto dal centro' } ] },
    num('m1', 'Massa m₁', 'm₁', 'kg', 0.5, 10, 0.1, 2, ['find', 'blast', 'rel'], { quick: true, tune: relTune, snap: p => [p.m2, 2 * p.m2, 3 * p.m2], snapR: 0.09 }),
    num('m2', 'Massa m₂', 'm₂', 'kg', 0.5, 10, 0.1, 1, ['find', 'blast', 'rel'], { quick: true, tune: relTune, snap: p => [p.m1, 2 * p.m1, 3 * p.m1], snapR: 0.09 }),
    num('m3', 'Massa m₃ (0: assente)', 'm₃', 'kg', 0, 10, 0.1, 0, ['find'], { quick: true, snap: p => [0, p.m1, p.m2], snapR: 0.12 }),
    num('mp', 'Massa della persona m_p', 'mₚ', 'kg', 20, 120, 1, 70, ['walk'], { quick: true }),
    num('mb', 'Massa del carrello m_b', 'm_b', 'kg', 20, 400, 5, 140, ['walk'], { quick: true, snap: p => [p.mp, 2 * p.mp, 3 * p.mp], snapR: 5 }),
    num('d', 'Passeggiata d', 'd', 'm', 0.5, 4.2, 0.1, 4, ['walk'], { quick: true }),
    num('k', 'Costante elastica k', 'k', 'N/m', 2, 60, 1, 12, p => is(p, 'rel') && !hit(p), { quick: true, tune: true }),
    num('vc', 'Velocità del centro v_c', 'v_c', 'm/s', 0, 1.5, 0.05, 0, p => is(p, 'walk') || (is(p, 'rel') && !hit(p)), { quick: true, snap: [0], snapR: 0.05, refit: true }),
    num('A', 'Allungamento iniziale della molla', 'A', 'm', -0.6, 1.2, 0.05, 0.9, p => is(p, 'rel') && !hit(p), { snap: [0], snapR: 0.05 }),
    num('u', 'Velocità di separazione u', 'u', 'm/s', 0, 40, 0.5, 12, ['blast'], { quick: true, refit: true, snap: p => [(p.m1 + p.m2) / p.m2 * p.v0 * Math.cos(p.al * deg)], snapR: 0.4 }),
    num('be', 'Direzione di separazione β', 'β', '°', -90, 90, 1, 0, ['blast'], { quick: true, refit: true, snap: [-90, 0, 90], snapR: 3 }),
    num('v0', 'Velocità di lancio v₀', 'v₀', 'm/s', 8, 40, 0.5, 20, ['blast'], { refit: true }),
    num('al', 'Angolo di lancio α', 'α', '°', 20, 85, 1, 60, ['blast'], { refit: true }),
    num('fb', 'Istante dell’esplosione (frazione del volo)', 'fb', '', 0.1, 0.9, 0.01, 0.5, ['blast'], { snap: [0.5], snapR: 0.02, refit: true }),
    { key: 'link', type: 'select', label: 'Interazione', value: 'spring', showIf: p => is(p, 'rel'), options: [{ value: 'spring', label: 'Molla' }, { value: 'hit', label: 'Urto' }] },
    num('v1', 'Velocità v₁', 'v₁', 'm/s', -3, 3, 0.05, 2, p => is(p, 'rel') && hit(p), { quick: true, snap: [0], snapR: 0.05 }),
    num('v2', 'Velocità v₂', 'v₂', 'm/s', -3, 3, 0.05, -1, p => is(p, 'rel') && hit(p), { snap: [0], snapR: 0.05 }),
    num('e', 'Coefficiente di restituzione e', 'e', '', 0, 1, 0.01, 1, p => is(p, 'rel') && hit(p), { quick: true, tune: early, snap: [0, 1], snapR: 0.03 }),
    ...['x1', 'y1', 'x2', 'y2', 'x3', 'y3'].map(k => ({ key: k, label: k, unit: 'm', min: -1, max: 8, step: 0.1, value: FIND[k], hidden: true })),
    { key: 'veh', type: 'select', label: 'Mezzo', value: 'cart', hidden: true, options: [{ value: 'cart', label: 'Carrello' }, { value: 'boat', label: 'Barca' }] },
    { key: 'show3d', type: 'toggle', label: 'Vista 3D', value: true, live: true },
    { key: 'num', type: 'toggle', label: 'Valori', value: false, live: true },
    { key: 'showProj', type: 'toggle', label: 'Coordinate del centro', value: true, live: true, showIf: p => is(p, 'find') },
    { key: 'showVel', type: 'toggle', label: 'Velocità', value: true, live: true, showIf: p => !is(p, 'find') },
  ],

  presets: [
    pr('Caso generale', 'find', {}, false),
    pr('Masse uguali: a metà', 'find', { m1: 2, m2: 2 }),
    pr('Una molto più grande', 'find', { m1: 10, m2: 0.5 }),
    pr('Tre masse, in lettere', 'find', { m1: 2, m2: 1, m3: 1.5 }, false),
    pr('Triangolo con masse uguali', 'find', { m1: 1, m2: 1, m3: 1, x1: 0.6, y1: 0.6, x2: 5.4, y2: 0.6, x3: 2.4, y3: 3.6 }),
    pr('Triangolo con masse diverse', 'find', { m1: 1, m2: 2, m3: 3, x1: 0.6, y1: 0.6, x2: 5.4, y2: 0.6, x3: 0.6, y3: 3.6 }),
    pr('Caso generale', 'walk', {}, false),
    pr('Masse uguali', 'walk', { mp: 80, mb: 80 }),
    pr('Carrello pesante', 'walk', { mp: 60, mb: 390 }),
    pr('Barca e molo', 'walk', { mp: 70, mb: 105, d: 4, veh: 'boat' }),
    pr('Sistema già in moto', 'walk', { mp: 70, mb: 140, vc: 0.8 }),
    pr('Caso generale', 'blast', {}, false),
    pr('Un pezzo cade in verticale', 'blast', { u: 20 }),
    pr('Pezzi diversi, 1 a 3', 'blast', { m1: 1, m2: 3, u: 16 }),
    pr('Uno su e uno giù', 'blast', { u: 16, be: 90 }),
    pr('Esplosione in salita', 'blast', { fb: 0.25, u: 14, be: 30, m1: 1, m2: 2 }),
    pr('Caso generale: due corpi e una molla', 'rel', {}, false),
    pr('Centro fermo', 'rel', { vc: 0 }),
    pr('Un corpo molto più pesante', 'rel', { m1: 10, m2: 1, vc: 0.4 }),
    pr('Urto elastico', 'rel', { link: 'hit', m1: 2, m2: 1, v1: 2, v2: -1, e: 1 }),
    pr('Urto anelastico', 'rel', { link: 'hit', m1: 2, m2: 1, v1: 2, v2: -1, e: 0.5 }),
    pr('Restano attaccati', 'rel', { link: 'hit', m1: 2, m2: 1, v1: 2, v2: -1, e: 0 }),
  ],

  view(p) {
    if (is(p, 'find')) return { xmin: -1.2, xmax: typeof innerWidth === 'number' && innerWidth > 680 && innerWidth < 1180 && !document.body.classList.contains('guided') ? 9.4 : 7.4, ymin: -1.7, ymax: 4.9, room: roomOf(p) };
    if (is(p, 'rel')) return { xmin: -6, xmax: 6, ymin: innerWidth > 680 && innerWidth < 1180 ? -2.6 : -1.85, ymax: innerWidth > 680 ? 7.2 : 5.7, room: roomOf(p) };
    if (is(p, 'blast')) {
      const B = blast(p), x0 = Math.min(0, B.f[0].x, B.f[1].x), x1 = Math.max(B.R, B.f[0].x, B.f[1].x), h = Math.max(B.H, B.f[0].top, B.f[1].top);
      return { xmin: x0 - 0.05 * (x1 - x0), xmax: x1 + 0.05 * (x1 - x0), ymin: -0.46 * h, ymax: (p.show3d ? 1.35 : 1.6) * h, room: roomOf(p) };
    }
    const w = walk(p, this.tEnd(p)), a = Math.min(0, w.xb), b = Math.max(0, w.xb);
    return { xmin: a - LC / 2 - 0.9, xmax: b + LC / 2 + 0.9, ymin: p.veh === 'boat' ? -3 : -2.4, ymax: p.vc > 0 ? 6.8 : 4.6, room: roomOf(p) };
  },
  tEnd: p => (is(p, 'find') ? buildT(p) : is(p, 'walk') ? walkT(p) + (p.vc > 0 ? 0.8 : 0.4) : is(p, 'blast') ? blast(p).tEnd : 12),

  init(p) {
    if (!is(p, 'rel')) return { t: 0 };
    const M = p.m1 + p.m2, h = hit(p), r = h ? 3.4 : L0 + p.A, xc = h ? r * p.m2 / M - 3.4 : p.vc > 0 ? -3.2 : 0;
    const s = { t: 0, x1: xc - p.m2 / M * r, x2: xc + p.m1 / M * r, v1: h ? p.v1 : p.vc, v2: h ? p.v2 : p.vc, hit: false }, R = rel(s, p);
    s.E0 = R.K + R.U;
    return s;
  },
  step(s, dt, p) {
    if (is(p, 'rel')) stepRel(s, dt, p);
    s.t = is(p, 'rel') ? s.t + dt : Math.min(s.t + dt, this.tEnd(p));
  },
  retune(s, p) { if (is(p, 'rel')) { const R = rel(s, p); s.E0 = R.K + R.U; } },
  // Costruzione, esplosione e urto al rallentatore: circa sei secondi ciascuno.
  timeScale(s, p) { return is(p, 'find') ? 0.36 : is(p, 'walk') ? 0.85 : is(p, 'blast') ? clamp(blast(p).tEnd / 6.5, 0.4, 1) : is(p, 'rel') && hit(p) ? 0.5 : 1; },
  done(s, p) { return s.t >= this.tEnd(p) - 1e-9 || (is(p, 'rel') && (Math.max(Math.abs(s.x1), Math.abs(s.x2)) > 5.6)); },

  sample(s, p) {
    if (is(p, 'find')) { const [, x, y] = center(points(p)); return { t: s.t, xc: x, yc: y }; }
    if (is(p, 'walk')) { const w = walk(p, s.t), Qp = p.mp * w.vp, Qb = p.mb * w.vb; return { t: s.t, x1: w.xp, x2: w.xb, xc: w.xc, q1: Qp, q2: Qb, Q: Qp + Qb }; }
    if (is(p, 'blast')) {
      const B = blast(p), q = blastAt(p, B, s.t), e = (m, r) => m * (r.v[0] ** 2 + r.v[1] ** 2) / 2, Ki = q.one ? 0 : e(p.m1, q.r[0]) + e(p.m2, q.r[1]), Kc = B.M * (q.vc[0] ** 2 + q.vc[1] ** 2) / 2;
      return { t: s.t, y1: q.r[0].y, y2: q.r[1].y, yc: q.c[1], Kc, K: q.one ? Kc : Ki };
    }
    const R = rel(s, p); return { t: s.t, x1: s.x1, x2: s.x2, xc: R.xc, Kc: R.Kc, Ki: R.Ki, K: R.K, U: R.U };
  },
  graphs: (s, p) => (is(p, 'find') ? [{ title: 'Centro', series: [{ key: 'xc', label: 'x_c (m)', color: 'friction' }, { key: 'yc', label: 'y_c (m)', color: 'acc' }] }]
    : is(p, 'blast') ? [
      { title: 'Quota', series: [{ key: 'y1', label: 'y₁ (m)', color: 'vel' }, { key: 'y2', label: 'y₂ (m)', color: 'weight' }, { key: 'yc', label: 'y_c (m)', color: 'friction' }] },
      { title: 'Energia cinetica', series: [{ key: 'K', label: 'K (J)', color: 'applied' }, { key: 'Kc', label: 'K_c (J)', color: 'friction' }] }]
      : [{ title: 'Posizione', series: [{ key: 'x1', label: is(p, 'walk') ? 'persona (m)' : 'x₁ (m)', color: 'vel' }, { key: 'x2', label: is(p, 'walk') ? 'carrello (m)' : 'x₂ (m)', color: 'weight' }, { key: 'xc', label: 'x_c (m)', color: 'friction' }] },
        is(p, 'walk') ? { title: 'Quantità di moto', series: [{ key: 'q1', label: 'persona (kg·m/s)', color: 'vel' }, { key: 'q2', label: 'carrello (kg·m/s)', color: 'weight' }, { key: 'Q', label: 'Q (kg·m/s)', color: 'friction' }] }
          : { title: 'Energia', series: [{ key: 'K', label: 'K (J)', color: 'vel' }, { key: 'Kc', label: 'K_c (J)', color: 'friction' }, { key: 'Ki', label: 'K′ (J)', color: 'applied' }, { key: 'U', label: 'U (J)', color: 'spring' }] }]),

  bodies(s, p, o) { return this.flatBodies(s, p, o).map(b => { const [x, y] = at3(p, b.x, b.y); return { ...b, x, y }; }); },
  flatBodies(s, p, { scale }) {
    const f = (name, fx, fy, color) => ({ name, fx, fy, color });
    if (is(p, 'walk')) {
      const w = walk(p, s.t), H = p.veh === 'boat' ? 0.5 : 1, W = p.mp * G, F = p.mp * w.ap;
      return [
        { key: 'man', title: '\\text{la persona}', pickAt: [330, -90], x: w.xp, y: H + 0.9, rPx: 0.5 * scale, m: p.mp, color: K[1], noResize: true, params: ['mp', 'd'], a: [w.ap, 0], v: [w.vp, 0], forces: [f('P_p', 0, -W, 'weight'), f('N', 0, W, 'normal'), f('f', F, 0, 'friction')] },
        { key: 'cart', title: `\\text{${p.veh === 'boat' ? 'la barca' : 'il carrello'}}`, x: w.xb, y: H - 0.2, rPx: 0.7 * scale, m: p.mb, color: K[2], noResize: true, params: ['mb'], a: [w.ab, 0], v: [w.vb, 0],
          forces: [f('P_b', 0, -p.mb * G, 'weight'), f('R', 0, p.mb * G + W, 'normal'), f('N_p', 0, -W, 'normal'), f('f', -F, 0, 'friction')] }];
    }
    if (is(p, 'blast') && s.t > 0) {
      const B = blast(p), q = blastAt(p, B, s.t);
      if (q.one) return [{ key: 'b1', title: '\\text{il proiettile}', x: q.c[0], y: q.c[1], rPx: 16, m: B.M, color: K.c, noResize: true, a: [0, -G], v: q.vc, forces: [f('P', 0, -B.M * G, 'weight')] }];
      return q.r.map((r, i) => { const m = i ? p.m2 : p.m1; return { key: 'b' + (i + 1), title: `\\text{il pezzo ${i + 1}}`, x: r.x, y: r.y, rPx: 14, m, color: K[i + 1], noResize: true, a: [0, r.land ? 0 : -G], v: r.v, forces: [f('P_' + (i + 1), 0, -m * G, 'weight'), ...(r.land ? [f('N', 0, m * G, 'normal')] : [])] }; });
    }
    if (!is(p, 'rel')) return [];
    const F = hit(p) ? 0 : p.k * (s.x2 - s.x1 - L0);
    return [1, 2].map(i => { const m = p['m' + i], sg = i === 1 ? 1 : -1; return { key: 'r' + i, title: `\\text{il corpo ${i}}`, x: s['x' + i], y: LAB + side(m) / 2, rPx: side(m) * scale / 2, m, color: K[i], noResize: true, params: ['m' + i], a: [sg * F / m, 0], v: [s['v' + i], 0],
      forces: [f('P_' + i, 0, -m * G, 'weight'), f('N_' + i, 0, m * G, 'normal'), ...(Math.abs(F) > 1e-6 ? [f('f', sg * F, 0, 'spring')] : [])] }; });
  },

  handles,
  drag(id, wx, wy, p) {
    if (p.show3d && view3) [wx, wy] = view3.unproject(wx, wy, 0);
    const r = (v, a, b, q = 10) => clamp(Math.round(v * q) / q, a, b);
    if (id[0] === 'p') { p['x' + id[1]] = r(wx, -1, 7.2); p['y' + id[1]] = r(wy, p.show3d ? Math.ceil(10 * rBall(p['m' + id[1]])) / 10 : 0.2, 4.2); }   // nel modello pieno la massa poggia al più sul piano
    else if (id === 'd') p.d = r(wx - XI0, 0.5, 4.2);
    else if (id === 'tb') p.fb = r(wx / blast(p).R, 0.1, 0.9, 100);
    else if (id === 'A') { const M = p.m1 + p.m2, xc = p.vc > 0 ? -3.2 : 0; p.A = r((wx - xc) * M / p.m1 - L0, -0.6, 1.2, 20); }
    else p[id] = r((wx - this.init(p)['x' + id[1]]) / 0.42, -3, 3, 20);
  },

  mount() { stage.reset(); },

  draw(P, s, p, ui = {}) {
    const S = stage.begin(P, ui), c = P.M.vec, S0 = P.S, [pi, ya] = { find: [8, -2.5], walk: [9, -3], blast: [12, -2], rel: [7, -2] }[p.scene];
    const V3 = S.snap ? null : camera3d(S, 'masscenter', !!p.show3d, pi * deg, ya * deg, { up: 'y' }), V = V3?.tilt() > 0.001 ? V3 : null;
    if (!S.snap) view3 = V;
    P.flat = S0.bind(P);
    if (V) { P.S = (x, y) => P.flat(...V.p(x, y, 0)); this.solids(P, S, s, p, V); }
    ({ find: drawFind, walk: drawWalk, blast: drawBlast, rel: drawRel })[p.scene](P, S, s, p, ui, V);
    P.S = S0;
    if (ui.deriving || guided()) return;
    sceneStrip(P, S, [], [{ find: () => hint(P, 'C', c[K.c], p.m3 > 0 ? 'prima il centro di due masse, poi la terza' : 'più vicino alla massa maggiore'), walk: () => hint(P, 'd', c[K[1]], 'quanto cammina la persona sul carrello'),
      blast: () => hint(P, 'u', P.M.text, 'velocità con cui i due pezzi si allontanano'), rel: () => hint(P, "K'", c[K.i], 'energia cinetica vista dal centro') }[p.scene]()]);
  },

  // Il modello pieno della scena e il suo righello.
  solids(P, S, s, p, V) {
    const { cam } = P, W = this.view(p), dark = P.M.dark, w = cam.w / cam.scale, o = { boxes: [], rods: [], balls: [], bars: [], wheels: [], springs: [], spots: [], wheelW: 0.14, cx: (W.xmin + W.xmax) / 2, far: Math.max(11, 0.95 * w) };
    let rl = null;
    if (is(p, 'find')) { solidFind(o, s, p); rl = { y: 0, h: 0.3, z: 1.1, zb: -1.3, from: 0, to: 7, lines: false }; }
    else if (is(p, 'walk')) { solidWalk(o, s, p, W); if (p.veh !== 'boat') rl = { y: 0, h: 0.34, z: DK / 2 + 0.4, zb: -DK / 2 - 0.4, lines: false }; }
    else if (is(p, 'blast')) {
      const pad = cam.padFn?.() ?? { top: 70, right: 20, bottom: 20, left: 20 }, m = roomOf(p);   // px → metri con la scala d'insieme, che non cambia durante il volo né zoomando
      V.kpx = 1 / Math.min((cam.w - pad.left - pad.right - m.left) / (W.xmax - W.xmin), (cam.h - pad.top - pad.bottom - m.bottom) / (W.ymax - W.ymin));
      const { R0, h, z1 } = solidBlast(o, s, p, W, V.kpx, dark); rl = { y: -R0, h, z: z1, zb: -z1 };
    } else { solidRel(o, s, p); }
    const { after, ...scene } = o;
    solidScene(scene); after?.(P.M);
    if (rl) ruler(P, V, rl);
  },

  regime(s, p) { return { up: guided() ? 0 : 36, ...this.state(s, p) }; },
  state(s, p) {
    if (is(p, 'find')) {
      if (p.m3 > 0) return p.m1 === p.m2 && p.m2 === p.m3 ? { key: 'bar', color: K.c, title: T('Incontro delle mediane'), why: 'm_1=m_2=m_3' } : { key: 'tri', color: K.c, title: T('Media pesata di tre punti'), why: `M=${uq('kg', p.m1 + p.m2 + p.m3, 1)}` };
      return Math.abs(p.m1 - p.m2) < 1e-9 ? { key: 'mid', color: K.c, title: T('A metà strada'), why: 'm_1=m_2' } : { key: 'near' + (p.m1 > p.m2), color: K[p.m1 > p.m2 ? 1 : 2], title: T(`Più vicino a `) + (p.m1 > p.m2 ? 'm_1' : 'm_2'), why: `\\frac{d_1}{d_2}=\\frac{m_2}{m_1}=${tn(p.m2 / p.m1, 2)}` };
    }
    if (is(p, 'walk')) return p.vc > 0 ? { key: 'go', color: K.c, title: T('Il centro va a velocità costante'), why: `v_c=${uq('m/s', p.vc)}` } : { key: 'still', color: K.c, title: T('Il centro resta fermo'), why: 'F^{(ext)}=0,\\ \\ Q=0' };
    if (is(p, 'blast')) {
      const B = blast(p), one = s.t < B.tb;
      if (s.t >= B.tEnd - 1e-9) return Math.abs(B.f[0].t - B.f[1].t) < 1e-6 ? { key: 'same', color: K.c, title: T('Il centro arriva dove previsto'), why: `x_c=${uq('m', B.R, 1)}` } : { key: 'other', color: 'normal', title: T('Il centro non arriva dove previsto'), why: `x_c=${uq('m', blastAt(p, B, B.tEnd).c[0], 1)}\\ne ${uq('m', B.R, 1)}` };
      if (one) return { key: 'one', color: K.c, title: T('Un corpo solo, una parabola'), why: 'F^{(ext)}=Mg' };
      return s.t < B.t1 ? { key: 'split', color: K.c, title: T('Il centro resta sulla parabola'), why: 'F^{(ext)}=Mg' } : { key: 'land', color: 'normal', title: T('Un pezzo a terra: il suolo spinge'), why: 'F^{(ext)}=Mg-N' };
    }
    const R = rel(s, p);
    if (!hit(p)) return { key: 'sp', color: K.c, title: T('Il centro ignora la molla'), why: `v_c=${uq('m/s', R.vc)}` };
    if (!s.hit) return R.v >= 0 ? { key: 'miss', color: K[2], title: T('Non si toccano'), why: 'v_1\\le v_2' } : { key: 'pre', color: K.i, title: T('Dal centro: uno contro l’altro'), why: "m_1v_1'+m_2v_2'=0" };
    return p.e < 0.005 ? { key: 'stick', color: K.c, title: T('Resta solo l’energia del centro'), why: "K'=0" } : p.e > 0.995 ? { key: 'el', color: K.i, title: T('Dal centro: stesse velocità, invertite'), why: "K'\\text{ non cambia}" } : { key: 'an', color: K.i, title: T('Dal centro: rimbalzo più lento'), why: `K'\\to e^2K'=${tn(p.e * p.e, 2)}\\ K'` };
  },

  formulas(s, p) {
    const a = x => C(K[1], x), b = x => C(K[2], x), g = x => C(K.c, x), i = x => C(K.i, x), n = p.num, M = p.m1 + p.m2;
    if (is(p, 'find')) {
      const three = p.m3 > 0, [m, x, y] = center(points(p)), D = Math.hypot(p.x2 - p.x1, p.y2 - p.y1), G3 = three ? `+${C(K[3], 'm_3')}\\vec r_3` : '';
      return [
        { h: 'Media pesata delle posizioni' }, { key: true, tex: `${g('\\vec r_c')}=\\dfrac{${a('m_1')}\\vec r_1+${b('m_2')}\\vec r_2${G3}}{${a('m_1')}+${b('m_2')}${three ? '+' + C(K[3], 'm_3') : ''}}` },
        n && { h: 'Coordinate' }, n && { key: true, tex: `${g('x_c')}=${uq('m', x)}\\qquad ${g('y_c')}=${uq('m', y)}` }, n && { tex: `M=${uq('kg', m, 1)}` },
        !three && { h: 'Distanze dal centro' }, !three && { key: true, tex: `${a('m_1d_1')}=${b('m_2d_2')}` }, !three && n && { tex: `${a('d_1')}=${uq('m', D * p.m2 / M)}\\qquad ${b('d_2')}=${uq('m', D * p.m1 / M)}` },
        three && { h: 'Un pezzo alla volta' }, three && { key: true, tex: `${g('\\vec r_c')}=\\dfrac{(m_1+m_2)\\,${g('\\vec r_{12}')}+${C(K[3], 'm_3')}\\vec r_3}{M}` },
      ].filter(Boolean);
    }
    if (is(p, 'walk')) {
      const w = walk(p, s.t), N = p.mp + p.mb;
      return [
        { h: 'Nessuna forza esterna orizzontale' }, { key: true, tex: p.vc > 0 ? `${a('m_pv_p')}+${b('m_bv_b')}=M${g('v_c')}` : `${a('m_p\\Delta x_p')}+${b('m_b\\Delta x_b')}=0` },
        { key: true, tex: `${b('\\Delta x_b')}=-\\dfrac{m_p}{m_p+m_b}d${n ? `=${uq('m', -p.mp / N * p.d)}` : ''}` }, { key: true, tex: `${a('\\Delta x_p')}=\\dfrac{m_b}{m_p+m_b}d${n ? `=${uq('m', p.mb / N * p.d)}` : ''}` },
        p.vc > 0 && { tex: '\\Delta x\\ \\text{rispetto al moto a velocità }v_c' },
        { h: 'Adesso' }, { tex: `${a('v_p')}=${uq('m/s', w.vp)}\\qquad ${b('v_b')}=${uq('m/s', w.vb)}` }, { tex: `${g('Q')}=${uq('kg·m/s', p.mp * w.vp + p.mb * w.vb, 1)}` },
      ].filter(Boolean);
    }
    if (is(p, 'blast')) {
      const B = blast(p), q = blastAt(p, B, Math.min(s.t, B.tEnd)), E = B.mu * p.u ** 2 / 2;
      return [
        { h: 'Prima e dopo l’esplosione' }, { key: true, tex: `M${g('\\vec a_c')}=\\vec F^{(ext)}=M\\vec g` }, { key: true, tex: `${a("m_1\\vec v_1'")}+${b("m_2\\vec v_2'")}=0` },
        n && { h: 'Dove cadono' }, n && { key: true, tex: `${a('x_1')}=${uq('m', B.f[0].x, 1)}\\qquad ${b('x_2')}=${uq('m', B.f[1].x, 1)}` }, n && { key: true, tex: `${g('x_c')}=\\dfrac{m_1x_1+m_2x_2}{M}=${uq('m', (p.m1 * B.f[0].x + p.m2 * B.f[1].x) / B.M, 1)}` },
        { tex: `\\text{gittata senza esplosione: }${uq('m', B.R, 1)}` },
        s.t >= B.t1 && B.tEnd - B.t1 > 1e-6 && { tex: '\\text{un pezzo è già a terra: il suolo è una forza esterna in più}', cls: 'warn' },
        { h: 'Energia liberata' }, { tex: `${i("K'")}=\\tfrac12\\mu u^2=${uq('J', E, 0)}\\qquad \\mu=${uq('kg', B.mu)}` },
        { h: 'Adesso' }, { tex: `${g('x_c')}=${uq('m', q.c[0], 1)}\\qquad ${g('y_c')}=${uq('m', q.c[1], 1)}` },
      ].filter(Boolean);
    }
    const R = rel(s, p);
    return [
      { h: 'Teorema di Koenig' }, { key: true, tex: `K=${g('\\tfrac12Mv_c^2')}+${i("K'")}` }, { key: true, tex: `${i("K'")}=\\tfrac12\\mu v^2` }, { tex: `\\mu=\\dfrac{m_1m_2}{m_1+m_2}${n ? `=${uq('kg', R.mu)}` : ''}` },
      n && { h: 'Adesso' }, n && { key: true, tex: `K=${C(K.c, tn(R.Kc, 2))}+${C(K.i, tn(R.Ki, 2))}=${uq('J', R.K)}` },
      { h: 'Velocità' }, { tex: `${g('v_c')}=\\dfrac{m_1v_1+m_2v_2}{M}=${uq('m/s', R.vc)}` }, { tex: `${a("v_1'")}=${uq('m/s', s.v1 - R.vc)}\\qquad ${b("v_2'")}=${uq('m/s', s.v2 - R.vc)}` },
      !hit(p) && { h: 'Oscillazione' }, !hit(p) && { tex: `\\omega=\\sqrt{k/\\mu}=${uq('rad/s', Math.sqrt(p.k / R.mu))}` }, !hit(p) && { tex: `K+U=${uq('J', R.K + R.U)}` },
    ].filter(Boolean);
  },

  derivation: p => DOF[p.scene].map(id => ({ id, ...DERIV[id] })),
  lesson: LESSON(),
  theory: THEORY(),
};

function LESSON() {
  const w = v => ({ scene: 'walk', ...WALK, num: true, ...v }), bl = v => ({ scene: 'blast', ...BLAST, ...v }), re = v => ({ scene: 'rel', ...REL, ...v });
  return { base: {}, steps: [
    { title: 'Un punto per due corpi', derive: 'dist',
      say: 'Due masse. Il centro di massa $[friction C]$ è la media delle posizioni, dove ogni posizione conta quanto la sua massa: cade sul segmento, più vicino alla massa maggiore.' },
    { title: 'Spostarlo con le masse', set: { m1: 1, m2: 1, num: true },
      say: 'Con masse uguali $[friction C]$ è a metà. Le distanze seguono $[vel m_1 d_1] = [weight m_2 d_2]$.',
      goal: { ask: 'Prova tu: cambia $[vel m_1]$ finché $[friction C]$ è tre volte più vicino a lei che a $[weight m_2]$.', only: ['m1'], test: p => p.m1 / p.m2 >= 2.75 && p.m1 / p.m2 <= 3.25,
        ok: 'Massa tripla, distanza un terzo: masse e distanze sono inversamente proporzionali.' } },
    { title: 'Tre masse, un passo alla volta', play: true, set: { m1: 2, m2: 1, m3: 1.5 },
      say: 'Prima il centro di due masse; poi quelle due si trattano come una sola, posta lì, e si aggiunge la terza. L’ordine non conta: il punto finale è sempre lo stesso.' },
    { title: 'Camminare senza appigli', play: true, set: w({ num: false }), derive: 'card',
      say: 'Le ruote girano senza attrito, quindi da fuori nessuna forza spinge in orizzontale. La persona va avanti, il carrello arretra e $[friction C]$ non si muove.' },
    { title: 'Quanto arretra', set: w({ mp: 60, mb: 240 }), derive: 'recoil',
      say: 'La persona percorre $d = 4$ m sul carrello, che pesa quattro volte lei e quindi arretra poco.',
      goal: { ask: 'Prova tu: cambia $[weight m_b]$ perché il carrello arretri di 2 m, metà della passeggiata.', only: ['mb'], test: p => Math.abs(p.mb / p.mp - 1) <= 0.15,
        ok: 'Servono masse uguali: allora gli spostamenti sono uguali e opposti. Avvia per controllare.' } },
    { title: 'Un’esplosione in volo', play: true, set: bl({}),
      say: 'Il proiettile si spezza nel punto più alto. Le forze dell’esplosione sono interne: ogni pezzo cambia strada, ma $[friction C]$ continua sulla stessa parabola.', derive: 'card' },
    { title: 'Un pezzo che cade dritto', set: bl({ num: true, u: 6 }),
      say: 'I due pezzi hanno la stessa massa. Il primo viene spinto indietro: con la spinta giusta perde tutta la velocità orizzontale.',
      goal: { ask: 'Prova tu: regola $u$ finché $m_1$ cade in verticale sotto il punto dell’esplosione.', only: ['u'], test: p => Math.abs(p.u - 20) <= 1,
        ok: 'Se $m_1$ cade a metà gittata, $m_2$ deve cadere a una gittata e mezza: così la media resta $x_c = R$.' } },
    { title: 'Quando il suolo entra in gioco', play: true, set: bl({ num: true, u: 16, be: 90 }),
      say: 'Qui i pezzi vanno uno su e uno giù. Appena il primo tocca terra, il suolo lo spinge: è una forza esterna in più. Da lì $[friction C]$ lascia la parabola tratteggiata.' },
    { title: 'Salire sul centro', play: true, set: re({}), derive: 'koenig',
      say: 'Lo stesso moto due volte. In alto dal laboratorio; in basso da chi viaggia con $[friction C]$ e vede solo l’oscillazione. La differenza fra le due energie è sempre $[friction K_c]$, quella del centro.' },
    { title: 'Che cosa può perdere un urto', set: re({ link: 'hit', num: true }), derive: 'mu',
      say: 'In un urto $[friction v_c]$ non cambia, quindi $[friction K_c]$ non si può toccare: si può perdere al massimo $[applied K\']$.',
      goal: { ask: 'Prova tu: scegli $e$ in modo che dopo l’urto resti solo $[friction K_c]$. Poi avvia.', only: ['e'], test: p => p.e <= 0.05,
        ok: 'Con $e = 0$ i corpi restano attaccati e, visti dal centro, si fermano: è la massima dissipazione possibile.' } },
  ] };
}

function THEORY() { return `
<h2>Centro di massa</h2>
<p>Per un sistema di punti di massa $m_i$ nelle posizioni $\\vec r_i$ è la media delle posizioni pesata con le masse:</p>
$$\\vec r_c = \\frac{1}{M}\\sum_i m_i \\vec r_i \\qquad M = \\sum_i m_i$$
<p>Vale per ogni coordinata: $x_c = \\frac{1}{M}\\sum m_i x_i$. Si può calcolare a pezzi: ogni gruppo di punti si sostituisce con la sua massa totale, posta nel suo centro. Se il corpo è omogeneo e ha un asse di simmetria, il centro sta sull'asse. Se $\\vec g$ è uniforme coincide con il <b>baricentro</b>.</p>
<h3>Primo teorema: la quantità di moto</h3>
$$\\vec Q = \\sum_i m_i\\vec v_i = M\\vec v_c$$
<h3>Prima equazione cardinale</h3>
<p>Le forze interne sono a coppie opposte e nella somma si cancellano. Restano le esterne:</p>
$$\\vec F^{(ext)} = M\\vec a_c$$
<div class="box">In un <b>sistema isolato</b> $\\vec Q$ è costante e il centro di massa sta fermo o va a velocità costante, qualunque cosa facciano i corpi fra loro.</div>
<p>Basta che sia nulla la componente orizzontale delle forze esterne perché si conservi la componente orizzontale di $\\vec Q$: è il caso del carrello.</p>
<h3>Riferimento del centro di massa e teorema di Koenig</h3>
<p>Visti dal centro i corpi hanno velocità $\\vec v_i' = \\vec v_i - \\vec v_c$ e la loro quantità di moto totale è zero. L'energia cinetica si divide in due:</p>
$$K = K' + \\tfrac12 M v_c^2$$
<p>Per due corpi, con velocità relativa $v$ e massa ridotta $\\mu = \\frac{m_1m_2}{m_1+m_2}$, l'energia interna è $K' = \\tfrac12\\mu v^2$. Le forze interne non cambiano $K_c$, ma possono cambiare $K'$: lo fanno un'esplosione, una molla, un urto.</p>
<p>Nel modello in 3D dell'esplosione distanze e quote sono in scala; il lanciatore, il proiettile e i pezzi sono ingranditi per vederli. Le quote sono quelle dei loro centri rispetto a quando toccano terra.</p>
<h3>Esercizi</h3>
<details><summary>1. Tre masse di 1, 2 e 3 kg sono nei punti (0; 0), (6; 0) e (0; 4) (in metri). Dov'è il centro?</summary><p>$x_c = \\frac{2\\cdot 6}{6} = 2$ m, $y_c = \\frac{3\\cdot 4}{6} = 2$ m.</p></details>
<details><summary>2. Una persona di 70 kg è a poppa di una barca di 105 kg, con la prua che tocca il molo. Cammina per 4 m verso prua. Quanto dista ora la prua dal molo?</summary><p>Il centro resta fermo: $\\Delta x_b = -\\frac{70}{175}\\cdot 4 = -1{,}6$ m. La prua è a 1,6 m dal molo.</p></details>
<details><summary>3. Un proiettile lanciato a 20 m/s e 60° si spezza nel punto più alto in due parti uguali; una cade in verticale. Dove cade l'altra?</summary><p>Gittata: $R = \\frac{v_0^2\\sin 120°}{g} \\approx 35{,}3$ m. I pezzi toccano terra insieme, quindi $x_c = R$. Il primo cade in $R/2$ e da $\\frac{R/2 + x_2}{2} = R$ segue $x_2 = \\frac32R \\approx 53$ m.</p></details>
<details><summary>4. Un carrello di 2 kg a 2 m/s urta un carrello di 1 kg che gli viene incontro a 1 m/s. Quanta energia si può perdere al massimo?</summary><p>$v_c = \\frac{4 - 1}{3} = 1$ m/s e $K = 4 + 0{,}5 = 4{,}5$ J. Di questi $K_c = \\frac12\\cdot 3\\cdot 1 = 1{,}5$ J non si toccano. Si perdono al massimo $K' = 3$ J, se restano attaccati. Verifica: $\\frac12\\cdot\\frac23\\cdot 3^2 = 3$ J.</p></details>
<details><summary>5. Due corpi di 2 kg e 1 kg sono legati da una molla con $k = 12$ N/m su un piano liscio. Con che periodo oscillano?</summary><p>$\\mu = \\frac23$ kg, $\\omega = \\sqrt{k/\\mu} = \\sqrt{18} \\approx 4{,}24$ rad/s, $T = \\frac{2\\pi}{\\omega} \\approx 1{,}48$ s. Non dipende da $v_c$.</p></details>
`; }
