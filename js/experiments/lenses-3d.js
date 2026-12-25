// Il banco ottico di «Lenti» e «Specchi sferici» in 3D: rotaia, portalente, lenti con il loro profilo, specchio, sorgente.
// Raggi, punti notevoli, quote e scritte restano in lenses.js, nel piano z = 0. Hanno un sostegno solo le cose che esistono davvero:
// oggetto, lenti, specchio, sorgente. Le immagini no.
import { solidScene } from '../core/solid3d.js';
import { glassLens, mirrorCap, cradle, shade3, surround } from '../core/optics3d.js';

const RAIL = 0.012;   // altezza della rotaia
// posts: [{ x, y }] = sostegni dalla rotaia fino alla quota y
function bench({ y0, x0, x1, posts, boxes = [], unit = 0.2, far = 4.4 }) {
  const top = y0 + RAIL;
  solidScene({ unit, floor: y0, far, cx: (x0 + x1) / 2, bound: [x0, x1, -0.04, 0.04],
    boxes: [{ c: [(x0 + x1) / 2, y0 + RAIL / 2, 0], s: [x1 - x0, RAIL, 0.034], color: 'solid' }, ...posts.map(({ x }) => ({ c: [x, top + 0.007, 0], s: [0.026, 0.014, 0.046], color: 'steel' })), ...boxes],
    rods: posts.map(({ x, y, r = 0.0036 }) => ({ a: [x, top, 0], b: [x, y, 0], r, color: 'steel' })) });
}
// Mezzo spessore della lente sottile alla frazione u del bordo: lo stesso profilo del disegno piatto.
export const thinShape = (V, H) => { const k = Math.min(1, Math.max(-1, V / 12)) * H * 0.13, t = 0.0022 + Math.max(0, -k) * 0.35; return u => t + (k > 0 ? k * (1 - u * u) : -k * u * u); };
function thinLens(x, V, H, id, grow) {
  const w = thinShape(V, H);
  glassLens({ x, xl: y => -w(y / H), xr: y => w(y / H), H, key: V.toFixed(3) + H, id, grow });
  cradle({ x, R: H, r: Math.min(0.0065, Math.max(0.0042, w(1))) });
}

export const FLOOR = { thin: -0.198, mirror: -0.182, maker: -0.108, two: -0.142 };
export function benchThin(V, so, H, grow) {
  bench({ y0: FLOOR.thin, x0: -0.54, x1: 0.46, posts: [{ x: 0, y: -H - 0.004, r: 0.005 }, { x: -so, y: 0, r: 0.0024 }] });
  thinLens(0, V, H, 0, grow);
  shade3({ x: 0.05, z: -0.1, w: 0.03, d: 0.2, y: FLOOR.thin, a: 0.2, soft: 0.03 });
}
export function benchTwo(V1, V2, d, so, H, g1, g2) {
  bench({ y0: FLOOR.two, x0: -0.3, x1: 0.8, posts: [{ x: 0, y: -H - 0.004, r: 0.005 }, { x: d, y: -H - 0.004, r: 0.005 }, ...(Number.isFinite(so) ? [{ x: -so, y: 0, r: 0.0024 }] : [])] });
  thinLens(0, V1, H, 0, g1); thinLens(d, V2, H, 1, g2);
}
export function benchMirror(xs, c, so, H) {
  bench({ y0: FLOOR.mirror, x0: -0.58, x1: 0.2, posts: [{ x: xs(H), y: -H - 0.004, r: 0.005 }, { x: -so, y: 0, r: 0.0024 }] });
  mirrorCap({ xs, H, key: c.toFixed(3) + H });
  cradle({ x: xs(H) + 0.002, R: H });
}
export const SRC_X = -0.225;   // bocca della sorgente a fascio largo
export function benchMaker(q, L, A) {
  const y0 = FLOOR.maker, w = 0.045, seen = Math.min(1, Math.abs(q.nl - q.nm) / 0.05);
  bench({ y0, x0: -0.3, x1: 0.42, unit: 0.14, posts: [{ x: 0, y: -A - 0.004, r: 0.004 }, { x: SRC_X - w / 2, y: -A - 0.004, r: 0.005 }], boxes: [{ c: [SRC_X - w / 2, 0, 0], s: [w, 2 * A + 0.012, 0.05], color: 'solid' }] });
  surround(q.nm, { x0: -0.21, x1: 0.42, y0: y0 + 0.001, y1: 0.07, z: 0.09 });
  if (seen > 0) glassLens({ x: 0, xl: L.x1, xr: L.x2, H: A, key: [q.C1, q.C2].map(v => v.toFixed(3)).join(), n: Math.max(q.nl, 1.3), alpha: seen });
  cradle({ x: 0, R: A, r: 0.003 });
}
