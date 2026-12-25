// Mezzi in 3D per la cinematica: automobile, furgone, barca, carro ferroviario con chi lancia. Stesse luci e stesse ombre di solid3d.js.
// Ogni mezzo ha due parti: `add…(out, …)` mette nella scena i volumi semplici che fanno ombra (un po' più stretti della carrozzeria) e
// `draw…(…)`, da chiamare DOPO solidScene, disegna la carrozzeria vera. Il numero di volumi non dipende dal moto: lo shader non si ricompila.
//   car / van: x = centro del mezzo, z = corsia, q = unità del mezzo in metri di scena (il mezzo è lungo 4,2 q), dir = ±1 (dove guarda il muso),
//     run = strada percorsa (fa girare le ruote), color = tinta.
//   boat: c = [x, y, z] nel mondo dell'esperimento visto dall'alto (up 'z'), len = lunghezza, th = direzione della prua, color.
import * as THREE from '../../vendor/three/three.module.min.js';
import { kit3d } from './manim3d.js';
import { solidKit } from './solid3d.js';
const { st } = kit3d, { part, keep, rgb, COL } = solidKit;
const pick = k => rgb(k[0] === '#' ? k : COL[k][st.dark ? 0 : 1]);

function put(key, make, color, { at, yaw = 0, spin = 0, q = 1, spec = -1 }) {
  const m = part(18, keep('veh' + key, make), pick(color), spec);
  m.position.set(...at); m.rotation.set(0, yaw, spin); m.scale.setScalar(q);
  return m;
}
// Unisce più geometrie senza indice in una sola: un pezzo per colore, un disegno per pezzo.
function join(list) {
  const flat = list.map(g => (g.index ? g.toNonIndexed() : g)), n = flat.reduce((a, g) => a + g.attributes.position.count, 0), out = new THREE.BufferGeometry();
  for (const [k, s] of [['position', 3], ['normal', 3], ['uv', 2]]) { const a = new Float32Array(n * s); let i = 0; for (const g of flat) { a.set(g.attributes[k].array, i); i += g.attributes.position.count * s; } out.setAttribute(k, new THREE.BufferAttribute(a, s)); }
  return out;
}
// Profilo di fianco (x, y) estruso per w lungo z, con gli spigoli smussati; `taper` = di quanto si stringe da y0 a y1 (abitacolo).
function side(pts, w, { b = 0.05, z = 0, taper = null } = {}) {
  const s = new THREE.Shape(); pts.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y))); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: w - 2 * b, bevelEnabled: true, bevelSize: b, bevelThickness: b, bevelOffset: -b, bevelSegments: 4, curveSegments: 20 }); g.translate(0, 0, -w / 2 + b);
  if (taper) { const [y0, y1, k] = taper, P = g.attributes.position; for (let i = 0; i < P.count; i++) P.setZ(i, P.getZ(i) * (1 - k * (P.getY(i) - y0) / (y1 - y0))); g.computeVertexNormals(); }
  return g.translate(0, 0, z);
}
const arch = (x, r, n = 12) => Array.from({ length: n + 1 }, (_, i) => { const a = Math.PI * i / n; return [x + r * Math.cos(a), 0.3 + r * Math.sin(a)]; });   // passaruota, da destra a sinistra
const WR = 0.33, AX = 1.28;

const tyre = () => new THREE.LatheGeometry([[0.2, -0.1], [0.29, -0.115], [0.325, -0.09], [WR, -0.05], [WR, 0.05], [0.325, 0.09], [0.29, 0.115], [0.2, 0.1], [0.2, -0.1]].map(p => new THREE.Vector2(...p)), 40).rotateX(Math.PI / 2);
const rim = () => {
  const s = new THREE.Shape(); s.absarc(0, 0, 0.225, 0, Math.PI * 2, false);
  for (let i = 0; i < 5; i++) { const a = i * Math.PI * 0.4, h = new THREE.Path(); h.absellipse(Math.cos(a) * 0.135, Math.sin(a) * 0.135, 0.062, 0.05, 0, Math.PI * 2, true, a); s.holes.push(h); }
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.17, bevelEnabled: false, curveSegments: 24 }); return join([g.translate(0, 0, -0.085)]);
};
function wheels(x, y, z, q, dir, run, xs, half) {
  const yaw = dir < 0 ? Math.PI : 0, spin = -dir * run / (WR * q);
  for (const u of xs) for (const k of [1, -1]) {
    const at = [x + dir * u * q, y + WR * q, z + k * half * q];
    put('tyre', tyre, st.dark ? '#30343e' : '#3c3d42', { at, q, yaw, spec: 0.08 }); put('rim', rim, st.dark ? '#c3cad8' : '#d9d8d2', { at, q, yaw, spin, spec: 0.5 });
  }
}

/* ---------------- Automobile e furgone ---------------- */
export const LEN = 4.2;
export function addCar(out, { x, y = 0, z, q, dir }) {
  out.boxes.push({ c: [x, y + 0.56 * q, z], s: [3.8 * q, 0.46 * q, 1.5 * q], draw: false }, { c: [x - dir * 0.32 * q, y + 1.08 * q, z], s: [1.6 * q, 0.44 * q, 1.08 * q], draw: false });
  out.spots.push({ c: [x, y + 0.012 * q, z], r: 1.15 * q, alpha: st.dark ? 0.35 : 0.22 });
}
const CABIN = [0.86, 1.42, 0.2];
export function drawCar({ x, y = 0, z, q, dir, run, color }) {
  const o = { at: [x, y, z], q, yaw: dir < 0 ? Math.PI : 0 };
  put('carBody', () => side([[-2.0, 0.27], ...arch(-AX, 0.42).reverse(), ...arch(AX, 0.42).reverse(), [2.0, 0.27], [2.1, 0.42], [2.08, 0.66], [1.9, 0.79], [1.1, 0.90], [-1.72, 0.95], [-2.04, 0.88], [-2.1, 0.5]], 1.74, { b: 0.09 }), color, { ...o, spec: 0.5 });
  put('carGlass', () => side([[-1.62, 0.86], [1.08, 0.86], [0.36, 1.39], [-1.02, 1.41]], 1.52, { b: 0.03, taper: CABIN }), st.dark ? '#1b2531' : '#33424f', { ...o, spec: 0.9 });
  put('carRoof', () => join([side([[-1.06, 1.375], [0.38, 1.355], [0.3, 1.43], [-0.98, 1.455]], 1.27, { b: 0.03 }),
    ...[[[0.98, 0.86], [1.12, 0.86], [0.40, 1.40], [0.28, 1.40]], [[-0.42, 0.86], [-0.28, 0.86], [-0.30, 1.40], [-0.42, 1.40]], [[-1.72, 0.86], [-1.36, 0.86], [-0.90, 1.40], [-1.06, 1.40]]].map(q4 => side(q4, 1.56, { b: 0.012, taper: CABIN }))]), color, { ...o, spec: 0.5 });
  put('carLamp', () => join([0.62, -0.62].map(k => side([[1.95, 0.56], [2.115, 0.56], [2.105, 0.69], [1.95, 0.72]], 0.34, { b: 0.02, z: k }))), '#ffe9a8', { ...o, spec: 0.8 });
  put('carTail', () => join([0.66, -0.66].map(k => side([[-2.115, 0.66], [-1.96, 0.66], [-1.96, 0.8], [-2.105, 0.8]], 0.3, { b: 0.02, z: k }))), '#e2483c', { ...o, spec: 0.8 });
  put('carSill', () => side([[-0.84, 0.24], [0.84, 0.24], [0.84, 0.34], [-0.84, 0.34]], 1.66, { b: 0.02 }), st.dark ? '#252932' : '#4a4b50', o);
  wheels(x, y, z, q, dir, run, [-AX, AX], 0.77);
}

export function addVan(out, { x, y = 0, z, q, dir }) {
  out.boxes.push({ c: [x - dir * 0.7 * q, y + 1.17 * q, z], s: [2.66 * q, 1.28 * q, 1.56 * q], draw: false }, { c: [x + dir * 1.42 * q, y + 0.86 * q, z], s: [1.05 * q, 1.0 * q, 1.44 * q], draw: false });
  out.spots.push({ c: [x, y + 0.012 * q, z], r: 1.15 * q, alpha: st.dark ? 0.35 : 0.22 });
}
export function drawVan({ x, y = 0, z, q, dir, run, color, box }) {
  const o = { at: [x, y, z], q, yaw: dir < 0 ? Math.PI : 0 };
  put('vanBox', () => side([[-2.1, 0.46], [0.7, 0.46], [0.7, 1.9], [-2.1, 1.9]], 1.76, { b: 0.05 }), box, { ...o, spec: 0.25 });
  put('vanCab', () => side([[0.78, 0.42], ...arch(1.36, 0.42).reverse().slice(1, -1), [1.86, 0.3], [2.06, 0.32], [2.1, 0.82], [1.98, 0.98], [1.66, 1.56], [1.5, 1.63], [0.78, 1.63]], 1.68, { b: 0.07 }), color, { ...o, spec: 0.5 });
  put('vanGlass', () => join([side([[1.04, 1.0], [1.72, 1.0], [1.5, 1.45], [1.04, 1.45]], 1.72, { b: 0.012 }), side([[1.93, 1.0], [2.0, 1.0], [1.72, 1.5], [1.65, 1.5]], 1.42, { b: 0.012 })]), st.dark ? '#1b2531' : '#33424f', { ...o, spec: 0.9 });
  put('vanFrame', () => side([[-2.08, 0.34], [0.95, 0.34], [0.95, 0.47], [-2.08, 0.47]], 1.3, { b: 0.02 }), st.dark ? '#252932' : '#4a4b50', o);
  put('vanLamp', () => join([0.6, -0.6].map(k => side([[1.98, 0.56], [2.12, 0.56], [2.12, 0.7], [1.98, 0.7]], 0.3, { b: 0.02, z: k }))), '#ffe9a8', { ...o, spec: 0.8 });
  put('vanTail', () => join([0.7, -0.7].map(k => side([[-2.13, 0.52], [-2.05, 0.52], [-2.05, 0.68], [-2.13, 0.68]], 0.26, { b: 0.015, z: k }))), '#e2483c', { ...o, spec: 0.8 });
  wheels(x, y, z, q, dir, run, [-1.24, 1.36], 0.77);
}

// Segmenti della riga tratteggiata, tutti in una geometria: passo e, tratto lungo la metà, da −n e/2 a n e/2.
export function dashes({ x, y, z, e, n, w, color }) {
  const g = () => join(Array.from({ length: n }, (_, i) => new THREE.PlaneGeometry(0.5, 1).rotateX(-Math.PI / 2).translate(i - n / 2 + 0.5, 0, 0)));
  const m = part(18, keep('dash' + n, g), pick(color), 0.05); m.position.set(x, y, z); m.rotation.set(0, 0, 0); m.scale.set(e, 1, w);
}

/* ---------------- Barca a motore, vista dall'alto ---------------- */
// Scafo: sezioni dalla poppa (u = 0) alla prua (u = 1); lunga 1, con l'interno scavato e il bordo in rilievo. y è l'alto, la prua guarda +x.
const beam = u => 0.185 * Math.pow(Math.max(0, 1 - Math.pow(Math.max(0, (u - 0.42) / 0.58), 2.1)), 0.72) * (0.86 + 0.14 * Math.min(1, u / 0.3));
const sheer = u => 0.095 + 0.045 * u * u;                       // il bordo sale verso prua
function loft(rows) {                                           // rows[i][j] = [x, y, z]: superficie liscia fra le sezioni
  const n = rows.length, m = rows[0].length, pos = [], idx = [];
  for (const r of rows) for (const p of r) pos.push(...p);
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < m - 1; j++) { const a = i * m + j, b = a + m; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(n * m * 2), 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
const US = Array.from({ length: 33 }, (_, i) => 1 - Math.pow(1 - i / 32, 1.6));
const around = f => US.map(u => Array.from({ length: 13 }, (_, j) => f(u, -1 + j / 6)));   // da sinistra (−1) a destra (+1)
const hull = () => { const skin = around((u, k) => { const w = beam(u), s = Math.sign(k) * Math.pow(Math.abs(k), 0.6); return [u - 0.5, sheer(u) - (sheer(u) + 0.05) * (1 - Math.pow(Math.abs(k), 2.2)), -w * s]; });
  const tr = skin[0], c = [-0.5, sheer(0), 0], back = []; for (let j = 0; j < tr.length - 1; j++) back.push(...c, ...tr[j + 1], ...tr[j]);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(back, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(back.length / 3 * 2), 2)); g.computeVertexNormals();
  return join([loft(skin.map(r => [...r].reverse())), loft(skin), g]); };
const inner = () => loft(US.map(u => { const w = Math.max(0, beam(u) - 0.024), h = sheer(u) - 0.004, x = Math.min(u, 0.965) - 0.5; return [[x, h, w], [x, 0.03, w * 0.9], [x, 0.022, 0], [x, 0.03, -w * 0.9], [x, h, -w]]; }));
const rail = () => { const o = 0.012; return join([1, -1].flatMap(k => { const at = (u, d, h) => [Math.min(u, 1) - 0.5, sheer(u) + h, k * Math.max(0, beam(u) + d)], strip = (a, b) => { const r = US.map(u => [at(u, ...a), at(u, ...b)]); return loft(k > 0 ? r : r.map(q => [...q].reverse())); }; return [strip([o, 0.012], [-0.016, 0.012]), strip([o, -0.02], [o, 0.012]), strip([-0.016, 0.012], [-0.016, -0.03])]; })); };
const bowDeck = () => loft(US.filter(u => u > 0.66).map(u => { const w = beam(u); return [1, 0.5, 0, -0.5, -1].map(j => [u - 0.5, sheer(u) + 0.004 + 0.016 * (1 - j * j) * (w / 0.18), w * j]); }));
const slab = (x, y, z, a, b, c) => side([[x - a / 2, y - b / 2], [x + a / 2, y - b / 2], [x + a / 2, y + b / 2], [x - a / 2, y + b / 2]], c, { b: Math.min(a, b, c) * 0.2, z });
export function addBoat(out, { c, len, th }) {
  out.beams.push({ c: [c[0], c[1] - 0.06 * len, c[2]], s: [0.84 * len, 0.06 * len, 0.27 * len], yaw: th, draw: false });   // basso: l'interno dello scafo deve prendere luce
  for (const u of [-0.22, 0.12]) out.spots.push({ c: [c[0] + len * (u * Math.cos(th) + 0.05), c[1] + 0.012 * len, c[2] - len * (u * Math.sin(th) + 0.05)], r: 0.27 * len, alpha: st.dark ? 0.4 : 0.25 });
}
export function drawBoat({ c, len, th, color }) {
  const o = { at: c, q: len, yaw: th };
  put('hull', hull, color, { ...o, spec: 0.4 }); put('hullIn', inner, st.dark ? '#a98a62' : '#c3a274', { ...o, spec: 0.06 }); put('hullRail', rail, st.dark ? '#ece6d8' : '#fbf7ec', { ...o, spec: 0.3 });
  put('bowDeck', bowDeck, color, { ...o, spec: 0.5 }); put('seats', () => join([slab(0.05, 0.075, 0, 0.07, 0.018, 0.33), slab(-0.13, 0.07, 0, 0.075, 0.018, 0.35)]), st.dark ? '#7d6040' : '#8e6c44', o);
  put('motor', () => join([slab(-0.505, 0.13, 0, 0.09, 0.10, 0.10), slab(-0.52, 0.03, 0, 0.035, 0.14, 0.03), slab(-0.40, 0.15, 0.03, 0.16, 0.016, 0.018)]), st.dark ? '#3b414e' : '#45474d', { ...o, spec: 0.4 });
  // Chi guida, seduto a poppa: si vede da che parte sta andando la barca.
  put('pilot', () => join([new THREE.SphereGeometry(0.062, 20, 14).scale(0.8, 1.15, 1.25).translate(-0.27, 0.13, 0), slab(-0.18, 0.09, 0.03, 0.13, 0.04, 0.04), slab(-0.18, 0.09, -0.03, 0.13, 0.04, 0.04)]), 'yellow', { ...o, spec: 0.1 });
  put('pilotHead', () => new THREE.SphereGeometry(0.043, 20, 14).translate(-0.262, 0.228, 0), '#d8a883', { ...o, spec: 0.1 });
}

// Albero: tronco e due chiome. h = altezza; si appoggia in c. up: 'z' come per la barca (c già in coordinate con y in alto).
export function tree({ c, h, k = 0 }) {
  put('trunk', () => new THREE.CylinderGeometry(0.035, 0.05, 0.3, 10).translate(0, 0.15, 0), 'wood', { at: c, q: h, spec: 0.03 });
  put('crown', () => join([new THREE.SphereGeometry(0.25, 20, 14).scale(1, 0.95, 1).translate(0, 0.48, 0), new THREE.SphereGeometry(0.17, 18, 12).translate(0.06, 0.72, 0.03), new THREE.SphereGeometry(0.16, 18, 12).translate(-0.13, 0.6, 0.09)]), k ? (st.dark ? '#4f7d4a' : '#6f9a58') : (st.dark ? '#41693f' : '#5f8a4c'), { at: c, q: h, yaw: k * 2.1, spec: 0.03 });
}

/* ---------------- Carro ferroviario e chi lancia ---------------- */
// cx = centro, half = semilunghezza, top = quota del pianale, k = unità di scena per metro, O = origine del riquadro, run = strada percorsa (m).
const RW = 0.32;
const railWheel = () => { const s = new THREE.Shape(); s.absarc(0, 0, RW, 0, Math.PI * 2, false); for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2, h = new THREE.Path(); h.absarc(Math.cos(a) * 0.17, Math.sin(a) * 0.17, 0.06, 0, Math.PI * 2, true); s.holes.push(h); }
  const f = new THREE.ExtrudeGeometry(s, { depth: 0.09, bevelEnabled: false, curveSegments: 28 }).translate(0, 0, -0.045), hub = new THREE.CylinderGeometry(0.07, 0.07, 0.16, 16).rotateX(Math.PI / 2), fl = new THREE.CylinderGeometry(RW + 0.035, RW + 0.035, 0.03, 40).rotateX(Math.PI / 2).translate(0, 0, -0.06); return join([f, hub, fl]); };
export function addWagon(out, { at, cx, half, top }) {
  out.boxes.push({ c: at(cx, top - 0.05, 0), s: [2 * half, 0.1, 1.56].map(v => v * at.k), color: 'wood' }, { c: at(cx, top - 0.19, 0), s: [2 * half - 0.06, 0.18, 1.44].map(v => v * at.k), color: 'blue' });
}
export function drawWagon({ at, cx, half, run, top, bogie }) {
  for (const s of [-1, 1]) {
    const x = cx + s * bogie;
    put('bogie', () => join([1, -1].map(k => side([[-0.85, 0.26], [0.85, 0.26], [0.85, 0.36], [0.42, 0.46], [-0.42, 0.46], [-0.85, 0.36]], 0.1, { b: 0.02, z: k * 0.94 }))), st.dark ? '#59627a' : '#7d7a72', { at: at(x, 0, 0), q: at.k, spec: 0.3 });
    put('buffer', () => side([[-0.13, -0.05], [0.13, -0.05], [0.13, 0.05], [-0.13, 0.05]], 0.9, { b: 0.02 }), 'steel', { at: at(cx + s * (half + 0.08), top - 0.19, 0), q: at.k, spec: 0.4 });
    for (const d of [-0.5, 0.5]) for (const z of [0.82, -0.82]) put('railWheel', railWheel, 'steel', { at: at(x + d, RW, z), q: at.k, spin: -run / RW, yaw: 0, spec: 0.5 });
  }
}
// Persona in piedi in (x, y), un po' dietro la palla; la mano sta in hand. Fanno ombra solo gambe e busto (tre aste).
export function person(out, at, x, y, z, hand) {
  const k = at.k, limb = (a, b, r, r2, color, cast = true) => out.rods.push({ a: at(...a), b: at(...b), r: r * k, r2: r2 * k, round: true, color, cast });
  const hip = y + 0.88, sh = y + 1.42, el = [(x + 0.1 + hand[0]) / 2 - 0.06, Math.min(sh, hand[1]) - 0.16, (z + 0.2 + hand[2]) / 2];
  for (const d of [-1, 1]) limb([x + d * 0.1, y + 0.05, z + d * 0.07], [x, hip, z + d * 0.07], 0.062, 0.085, st.dark ? '#5b6580' : '#4a5468');
  limb([x, hip + 0.05, z], [x, sh - 0.06, z], 0.155, 0.185, 'yellow');
  limb([x + 0.04, sh, z + 0.2], el, 0.06, 0.05, 'yellow', false); limb(el, hand, 0.048, 0.042, '#d8a883', false);
  out.balls.push({ c: at(x + 0.02, y + 1.7, z), r: 0.15 * k, color: '#d8a883', cast: false }, { c: at(x - 0.02, y + 1.745, z - 0.01), r: 0.145 * k, color: '#4b3527', cast: false });
}
