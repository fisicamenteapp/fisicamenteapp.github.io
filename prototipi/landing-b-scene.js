// Come sta ogni oggetto sulla mensola: parametri, istante di partenza (t, in secondi) e inquadratura (box = xmin, xmax, ymin, ymax).
// Chi non c'è usa i valori e la vista con cui l'esperimento si apre nell'app.
const flat = { showTrace: false };
// Lavagna: un appunto a mano, come lo lascerebbe la Pencil.
const hand = (P, w, h) => {
  const c = P.ctx, k = Math.min(w / 560, h / 420), wob = (a, i) => a + Math.sin(i * 1.7) * 0.9 + Math.sin(i * 0.61 + 2) * 1.1, col = P.M;
  c.save(); c.translate(w / 2 - 280 * k, h / 2 - 210 * k); c.scale(k, k); c.lineCap = c.lineJoin = 'round';
  const pen = (color, pts, lw = 3.4) => { c.strokeStyle = color; c.lineWidth = lw; c.beginPath(); pts.forEach(([x, y], i) => { const q = [wob(x, i), wob(y, i + 5)]; i ? c.lineTo(...q) : c.moveTo(...q); }); c.stroke(); };
  const seg = (a, b, n = 14) => Array.from({ length: n + 1 }, (_, i) => [a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n]);
  pen(col.text, seg([92, 330], [482, 326], 26)); pen(col.text, [[468, 316], [483, 326], [469, 337]]); pen(col.text, seg([110, 348], [106, 84], 20)); pen(col.text, [[96, 98], [106, 83], [117, 98]]);
  pen(col.vec.vel, Array.from({ length: 41 }, (_, i) => { const u = i / 40; return [110 + 330 * u, 328 - 4 * 200 * u * (1 - u)]; }), 4.2);
  pen(col.vec.weight, seg([275, 128], [276, 196], 8), 4); pen(col.vec.weight, [[266, 184], [276, 198], [286, 183]], 4);
  pen(col.vec.acc, seg([110, 328], [166, 236], 10), 4); pen(col.vec.acc, [[151, 243], [167, 234], [168, 253]], 4);
  c.restore();
};
export const SCENE = {
  board: { sketch: hand },
  builder: { preset: 'Piano inclinato', t: 0.4 },
  uniform: { p: { scene: 'single', x0: -8, v: 8, a: -2, tMax: 8 }, t: 1.2 },
  projectile: { t: 2.3 },
  incline: { p: { alpha: 32 }, t: 1.0, box: [-0.3, 8.9, -0.5, 6.2] },
  circular: { t: 0.5, box: [-6.6, 6.6, -7.2, 6.2] },
  collision1d: { t: 0.2, box: [-3.7, 3.4, -1.9, 2.2], p: { x1: -2.6, x2: 0.9 } },
  collision2d: { t: 0.6, box: [-3.4, 3.4, -2.6, 2.4] },
  pulleys: { t: 0.35, box: [-2.9, 2.9, -0.5, 6.0] },
  lever: { box: [-2.2, 2.6, -0.5, 2.7] },
  rolling: { t: 1.0, box: [-0.7, 5.9, -1.1, 3.1] },
  inertia: { t: 0.8, box: [-2.1, 2.1, -0.1, 3.6] },
  angmom: { t: 0.5, box: [-2.1, 2.1, -1.4, 1.6] },
  spring: { p: flat, box: [-1.6, 1.15, -0.6, 1.25] },
  pendulum: { t: 0.2, box: [-1.0, 1.0, -2.0, 0.25] },
  string: { p: { mode: 'wave', end: 'fixed', v: 5, f: 0.75, A: 0.05, L: 10, loss: 8, showEnv: true }, t: 14, box: [-0.6, 10.6, -3, 3] },
  sources: { t: 6 }, slit1: { t: 8 }, slit2: { t: 8 },
  orbits: { p: { scale: 'simple', M: 1, mp: 0.001, r0: 1, k: 0.85, phi: 90 }, t: 1.0 },
  cannon: { t: 200 }, threebody: { t: 1.2 }, stars: { p: { scene: 'one', M: 1 } },
  stevin: { t: 0.8, box: [-2.3, 2.7, -0.7, 2.7] },
  archimedes: { box: [-1.25, 1.25, -0.45, 1.75], t: 0.3 },
  bernoulli: { t: 0.5, box: [-3.3, 3.3, -0.6, 2.8] },
  gas: { t: 0.8, box: [-1.7, 1.7, -2.2, 2.4] }, cycles: { t: 0.8, box: [-1.7, 1.7, -2.2, 2.4] },
  charges: { preset: 'Tre cariche', after: m => { m['charges.scene'].show.show3d = true; } },
  lorentz: { t: 1.2, box: [-9, 9, -13, 3] },
  emwave: { t: 0.5 },
  circuits: { box: [-3.2, 3.2, -2.4, 1.9], t: 0.6, p: { showTrace: false } },
  trig: { p: { scene: 'circle', t: 2.2 } },
  odemeth: { p: { k: 6 } },
  relative: { p: { scene: 'train', V: 10, A: 0, vp: 6, phi: 90, g: 9.81 }, t: 0.6 },
  odes: { p: { scene: 'field', kind: 'logi', fam: true, x0: -2.5, y0: 0.25 } },
  odes2: { t: 1.5 },
  complex: { p: { scene: 'plane' } },
  taylor: { p: { n: 7 } },
};
