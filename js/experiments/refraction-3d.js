// Il banco di «Riflessione e rifrazione» in 3D: solo gli oggetti (vasca, vetri, prisma, laser, sostegni). Raggi, angoli e scritte restano in
// refraction.js, nel piano z = 0. Il mezzo 1 è un semicilindro: il raggio ci entra e ne esce lungo il raggio del cerchio, quindi senza piegare.
import { solidScene } from '../core/solid3d.js';
import { liquid, fluidTank } from '../core/fluid3d.js';
import { glassBox, glassHalf, glassPrism, shade3, laser, arcRail, eyeBall, wires } from '../core/optics3d.js';

const wet = n => n > 1.2 && n < 1.42;             // indici da liquido: vasca; gli altri: blocco pieno
export const TANK = { w: 0.166, h: 0.15, r: 0.137 };   // interfaccia: mezza larghezza e profondità del mezzo 2, raggio del semicilindro
const TH = 0.003, ARC = 0.024;                    // vetro della vasca; distanza dell'arco graduato dalla bocca del laser

// Mezzo che riempie tutta la scena: una grande vasca velata, con dentro anche il laser.
const around = (n, b) => { if (n > 1) glassBox({ ...b, n, k: 0.05 + 0.10 * Math.min(1, (n - 1) / 1.5), edge: 0.3, order: 1.7 }); };
const column = (x, y0, y1, z, r = 0.0045) => ({ a: [x, y0, z], b: [x, y1, z], r, color: 'steel' });
const foot = (x, y, z, w = 0.05) => ({ c: [x, y + 0.004, z], s: [w, 0.008, w], color: 'solid' });
// Fin dove arriva un raggio da o verso d prima di toccare il rettangolo [x0, x1] × [y0, …].
export const reach = (o, d, x0, x1, y0) => Math.min(d[1] < 0 ? (y0 - o[1]) / d[1] : 1e3, d[0] > 0 ? (x1 - o[0]) / d[0] : d[0] < 0 ? (x0 - o[0]) / d[0] : 1e3);

export function benchInterface(P, q, src, dir, L) {
  const { w, h, r } = TANK, y0 = -h - TH, z = 0.055, za = -0.075, R = L + ARC, rail = arcRail([0, 0], R, Math.PI / 2, Math.PI, za);
  solidScene({ unit: 0.16, floor: y0, far: 4.2, bound: [-0.26, 0.06, -0.1, 0.02], rods: [...laser(src, dir), column(-R, y0, 0.002, za)], boxes: [foot(-R, y0, za)], shapes: [rail] });
  if (q.n2 > 1) {
    if (wet(q.n2)) fluidTank({ w: 2 * w, d: 2 * z, y: -h, level: 0, h: h + 0.012, t: TH, liq: liquid(1000, P.M), ground: y0 });
    else { glassBox({ x0: -w, x1: w, y0: -h, y1: 0, z, n: q.n2 }); shade3({ x: 0.03, z: -0.03, w: 2 * w, d: 2 * z, y: y0, n: q.n2 }); }
  }
  if (q.n1 > 1) glassHalf({ r, z, n: q.n1 });
}

export const SLAB_FLOOR = -0.262;
export function benchSlab(P, q, src, dir, L, F) {
  const d = q.d / 100, z = 0.055, za = -0.075, R = L + ARC, y0 = SLAB_FLOOR, x1 = Math.max(0.235, F.x == null ? 0 : Math.min(2, 2 * F.x + 0.03));
  solidScene({ unit: 0.16, floor: y0, far: 4.6, bound: [-0.26, 0.06, -0.11, 0.02], rods: [...laser(src, dir), column(-R, y0, 0.002, za), { a: [-R, -d / 2, za], b: [-R, -d / 2, -z], r: 0.01, color: 'solid' }], boxes: [foot(-R, y0, za, 0.07)], shapes: [arcRail([0, 0], R, Math.PI / 2, Math.PI, za)] });
  around(q.n1, { x0: -0.29, x1: 0.33, y0: y0 + 0.002, y1: 0.2, z: 0.1 });
  if (q.n1 > 1) glassBox({ x0: -0.225, x1, y0: -d, y1: 0, z, n: q.n2, alpha: Math.min(1, Math.abs(q.n2 - q.n1) / 0.05) });   // una lastra d'aria nell'acqua si vede dal bordo
  else glassBox({ x0: -0.225, x1, y0: -d, y1: 0, z, n: q.n2 });
  shade3({ x: 0.02, z: -0.04, w: 0.44, d: 2 * z, y: y0, n: q.n2, a: 0.26, soft: 0.035 });
}

export const PRISM_FLOOR = -0.2;
// screen: { c, ang, h } = schermo bianco perpendicolare alla luce gialla, su cui cadono i colori
export function benchPrism(P, q, G, src, dir, L, screen) {
  const y0 = PRISM_FLOOR, z = 0.05, za = -0.068, R = L + ARC, m = Math.atan2(G.m[1], G.m[0]), end = [G.P[0] + R * Math.cos(m + Math.PI / 2), G.P[1] + R * Math.sin(m + Math.PI / 2)];
  const boxes = [foot(end[0], y0, za), foot(0, y0, za, 0.07)];
  if (screen) boxes.push({ c: [...screen.c, 0], s: [0.004, 2 * screen.h, 0.075], ang: screen.ang, color: P.M.dark ? '#c9ccd2' : '#fbf9f3', cast: false });
  solidScene({ unit: 0.16, floor: y0, far: 4.4, bound: [-0.26, 0.06, -0.12, 0.02], boxes, shapes: [arcRail(G.P, R, m, m + Math.PI / 2, za)],
    rods: [...laser(src, dir), column(end[0], y0, end[1], za), column(0, y0, -G.H * 0.36, za - 0.012, 0.006), { a: [0, -G.H * 0.36, za - 0.012], b: [0, -G.H * 0.36, -z], r: 0.013, color: 'solid' }] });
  around(q.n1, { x0: -0.3, x1: 0.32, y0: y0 + 0.002, y1: 0.165, z: 0.1 });
  glassPrism({ pts: G.poly, z, n: q.n1 > 1 ? Math.max(q.n2, 1.07) : q.n2 });
  shade3({ x: 0.03, z: -0.05, w: 2 * G.hw, d: 2 * z, y: y0, n: q.n2, a: 0.24, soft: 0.03 });
}

export function benchDepth(P, q, Z, eye) {
  const { n1, n2, h, xe } = q, r = 0.085, y0 = -h - r, z = 0.55, x0 = Math.min(-0.95, xe - 0.4), x1 = Math.max(1.75, xe + 0.35), t = 0.025, fl = y0 - t;
  solidScene({ unit: 1.4, floor: fl, far: 5.2, cx: (x0 + x1) / 2, bound: [-0.1, 0.1, -0.1, 0.1], balls: [{ c: [0, -h, 0], r, color: 'red' }] });
  if (wet(n1)) fluidTank({ x: (x0 + x1) / 2, w: x1 - x0, d: 2 * z, y: y0, level: 0, h: h + r + 0.09, t, liq: liquid(1000, P.M), body: { c: [0, -h, 0], r }, ground: fl });
  else { glassBox({ x0, x1, y0, y1: 0, z, n: n1 }); shade3({ x: (x0 + x1) / 2 + 0.2, z: -0.3, w: x1 - x0, d: 2 * z, y: fl, n: n1, soft: 0.15 }); }
  around(n2, { x0, x1, y0: 0, y1: 1.35, z });
  eyeBall({ c: [q.xe, q.ye, 0], r: 0.15, dir: [-Math.sin(Z.t2), -Math.cos(Z.t2), 0.75] });
}
// Righe di luce sullo schermo: ogni colore dove il suo raggio lo tocca.
export const stripes = list => wires(list.map(({ e, d, col }) => ({ a: [e[0] - d[0] * 0.0006, e[1] - d[1] * 0.0006, -0.03], b: [e[0] - d[0] * 0.0006, e[1] - d[1] * 0.0006, 0.03], color: col, width: 3.2 })));
