// Come si fotografa ogni argomento nella Home: la usano sia la teca dal vivo (landing-teca.js) sia il banco di posa delle miniature
// (tools/home-posa.html), così la figura ferma e quella che si muove coincidono. Se cambia una riga: python3 tools/genera-home.py argomenti <id>.
// Ogni miniatura è un fotogramma della scena vera dell'app. Qui si sceglie solo come fotografarla:
//   pre = caso già pronto dell'esperimento (inizio del nome); p = parametri; t = istante (s); box = inquadratura [xmin, xmax, ymin, ymax];
//   assi, griglia = gli interruttori «Assi e numeri» e «Griglia» dell'app (spenti se non detto); vis = tela in px: più è piccola, più i tratti
//   risultano spessi; taglio = [centro x, centro y, larghezza] in frazioni della tela; ink = anche lo strato 2D sopra un modello 3D.
export const SCENE = {
  board: { mano: true, griglia: true }, builder: { pre: 'Piano inclinato', t: 0.35, box: [-0.4, 6.3, -0.5, 4.2] },
  uniform: { pre: 'Incontro', p: { showTrace: false }, t: 2.5, box: [-3.2, 12.4, -5.2, 6.5] }, projectile: { pre: 'Superare un muro', t: 1.9, vis: 560, ink: true, p: { v0: 16, theta: 62, xw: 11, hw: 6, showComp: false }, box: [-3.5, 24, -5, 13.5] },
  incline: { p: { alpha: 32, s0: 2 }, t: 0.8, box: [0.1, 8.5, -0.2, 5.9] }, circular: { t: 0.5, box: [-4.9, 4.9, -5.2, 4.6] }, relative: { pre: 'Fiume: traversata', p: { view: 'S' }, t: 4, vis: 900, taglio: [0.31, 0.6, 0.38], ink: true },
  collision1d: { p: { x1: -1.5, x2: 0.9 }, box: [-2.4, 2.1, -1.1, 1.7] }, collision2d: { t: 0.9, box: [-2.5, 0.9, -1.35, 1.35] }, masscenter: { p: { showProj: false }, box: [0, 6.2, -0.9, 3.4] }, pulleys: { t: 0.35, box: [-2.1, 2.1, 0.6, 5.7] },
  lever: { box: [-1.9, 2.3, -0.3, 2.4] }, rolling: { t: 1.0, box: [-0.4, 5.6, -0.8, 2.9] }, inertia: { t: 0.8, box: [-2.0, 2.0, 0.2, 3.5] }, angmom: { t: 0.5, box: [-1.75, 1.75, -1.35, 1.4] },
  spring: { p: { showTrace: false }, box: [-1.4, 1.0, -0.5, 1.1] }, pendulum: { t: 0.2, box: [-0.85, 0.85, -1.85, 0.12] },
  string: { pre: 'Stazionaria, 3ª', p: { showTrace: false, A: 0.12, loss: 5 }, t: 14.2, box: [-0.9, 10.9, -4, 4] }, sources: { p: { showTrace: false }, t: 8, box: [-9.7, 9.7, -7.7, 6.3] }, slit1: { t: 12 }, slit2: { t: 12 },
  orbits: { pre: 'Ellisse', p: { show3d: false }, t: 2.1, vis: 420 }, cannon: { pre: 'Ricade lontano', t: 500 }, gfield: { box: [-3.6, 3.6, -2.7, 2.7] }, threebody: { pre: 'Figura a otto', t: 5, p: { showCM: false }, box: [-1.35, 1.35, -0.95, 0.95] },
  stars: { p: { scene: 'one', M: 1 }, vis: 480, taglio: [0.645, 0.353, 0.46] },
  stevin: { t: 0.8, box: [-2.1, 2.4, -0.5, 2.5] }, archimedes: { t: 0.3, box: [-1.3, 1.3, -0.52, 1.8] }, bernoulli: { t: 0.5, box: [-3.1, 3.3, -0.6, 2.6] },
  gas: { p: { showPV: false }, t: 0.8 }, cycles: { t: 2.2, box: [-6.2, 1.4, -2.8, 2.55] },
  charges: { pre: 'Dipolo', dopo: m => { m['charges.scene'].show.show3d = true; } }, potential: { box: [-0.46, 0.46, -0.34, 0.3] }, bfield: { pre: 'Spira' }, lorentz: { pre: 'Ciclotrone', p: { show3d: false }, t: 2.6 }, emwave: { t: 0.5, box: [-1.55, 1.55, -0.95, 0.95] },
  circuits: { p: { showTrace: false }, t: 0.6, box: [-3.2, 3.3, -2.5, 2.0] },
  refraction: { pre: 'Prisma: i colori', box: [-0.21, 0.31, -0.215, 0.13] }, lenses: { pre: 'Oggetto tra F', box: [-0.21, 0.35, -0.2, 0.15] }, mirrors: { box: [-0.35, 0.06, -0.19, 0.125] },
  numbers: { box: [-7.4, 6.6, -5.2, 4.4] }, functions: { assi: true, box: [-3.4, 3.4, -2.7, 2.9], p: { showZeros: false, showProj: false } }, explog: { box: [-3, 3, -0.8, 4.4], assi: true }, trig: { p: { scene: 'circle', t: 2.2 }, taglio: [0.5, 0.5, 0.92] }, sequences: {}, limits: { taglio: [0.5, 0.5, 1] }, derivatives: { vis: 480, taglio: [0.64, 0.47, 0.58] }, expderiv: { assi: true, box: [-3, 3, -0.8, 4.4] },
  integrals: { box: [-0.8, 3.8, -0.7, 5], assi: true }, odemeth: { p: { k: 6 }, vis: 480, taglio: [0.74, 0.5, 0.5] }, odes: { pre: 'Popolazione', p: { fam: true }, vis: 480, taglio: [0.5, 0.48, 0.66] }, odes2: { pre: 'Attrito leggero', t: 9, taglio: [0.56, 0.5, 0.72] }, taylor: { p: { n: 7 } }, complex: { p: { scene: 'plane' } },
  surfaces: { box: [-4.6, 4.6, -4.2, 4.2] },
};
