// Gas di molecole in un cilindro verticale con pistone: simulazione cinetica in tre dimensioni e modello pieno (vetro, molecole, urti).
//
//   const g = createGas();                       // CAP molecole; se ne usano le prime N (N ∝ moli)
//   stepGas(g, { dt, t, N, T, h, di });          // t = istante alla fine del passo; h = altezza della camera; di = molecole biatomiche
//   heightOf(g, i, h, di)                        // quota del centro della molecola i sopra il fondo
//   gasScene({ g, N, T, h, di, c, t, lut, hit, yaw }) // dopo solidScene: molecole e lampi degli urti; c = centro del fondo interno
//   glassTube({ c, r, h, order })                // vetro cilindrico aperto (camera, termometro)
//
// Ciò che si vede è ciò che si calcola: velocità isotrope con distribuzione di Maxwell, v_qm ∝ √T, urti elastici quando la superficie della
// molecola tocca davvero parete, fondo o pistone. Le molecole non si urtano fra loro (gas ideale). Ogni lampo è un urto avvenuto: la sua area
// è proporzionale all'impulso ceduto alla parete, 2m|vₙ|.
// L'altezza è salvata come frazione η della corsa libera: se il pistone si muove il gas si dilata in modo uniforme, come in una trasformazione
// quasistatica, e la velocità vera resta v_y (dη/dt = v_y / corsa). La temperatura la impone la trasformazione, quindi √T riscala tutte le velocità.
import * as THREE from '../../vendor/three/three.module.min.js';
import { kit3d } from './manim3d.js';

const { st, take } = kit3d;
const rgb = h => new THREE.Vector3(...[1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255));

export const R = 1.05, H = 3.10;          // raggio e altezza massima della camera (unità della scena)
export const CAP = 440, PER_MOL = 110;    // al massimo 4 mol
export const V300 = 1.25;                 // velocità quadratica media sullo schermo a 300 K (unità/s)
const R_MONO = 0.045, R_ATOM = 0.038, BOND = 0.032;   // raggi disegnati; BOND = mezza distanza fra i due atomi
const SPIN = 5.2;                         // rad/s a 300 K: rotazione rallentata circa 6 volte, se no non si vedrebbe
const HITS = 1024, GLOW = 0.20;           // urti ricordati e durata di un lampo (s)
export const radiusOf = di => (di ? R_ATOM + BOND : R_MONO);
export const countOf = n => Math.max(1, Math.min(CAP, Math.round(PER_MOL * n)));

export function createGas(seed = 202612) {
  let s = seed >>> 0, spare = null;
  const rnd = () => (s = (1664525 * s + 1013904223) >>> 0) / 4294967296;
  const gauss = () => {
    if (spare !== null) { const z = spare; spare = null; return z; }
    const m = Math.sqrt(-2 * Math.log(1 - rnd())), a = 2 * Math.PI * rnd(); spare = m * Math.sin(a); return m * Math.cos(a);
  };
  const F = k => new Float32Array(CAP * k), g = { x: F(1), e: F(1), z: F(1), v: F(3), sp: F(1), u: F(3), w: F(3), hits: new Float32Array(HITS * 8).fill(-1e6), head: 0, impulse: 0 };
  for (let i = 0; i < CAP; i++) {   // successione a bassa discrepanza: qualunque prefisso riempie il cilindro in modo uniforme
    const r = 0.97 * (R - radiusOf(true)) * Math.sqrt((i * 0.8191725134 + 0.5) % 1), a = 2 * Math.PI * ((i * 0.6710436067) % 1);
    g.x[i] = r * Math.cos(a); g.z[i] = r * Math.sin(a); g.e[i] = (i * 0.5497004779 + 0.25) % 1;
    for (let k = 0; k < 3; k++) g.v[3 * i + k] = gauss();
    const q = Math.hypot(g.u[3 * i] = gauss(), g.u[3 * i + 1] = gauss(), g.u[3 * i + 2] = gauss()) || 1;
    for (let k = 0; k < 3; k++) g.u[3 * i + k] /= q;
    const [ax, ay, az] = [gauss(), gauss(), gauss()], [ux, uy, uz] = g.u.subarray(3 * i, 3 * i + 3);   // asse di rotazione perpendicolare al legame: due gradi di libertà
    const w = [ay * uz - az * uy, az * ux - ax * uz, ax * uy - ay * ux], l = Math.hypot(...w) || 1; for (let k = 0; k < 3; k++) g.w[3 * i + k] = w[k] / l;
  }
  // A gruppi di 22 (0,2 mol) ogni componente ha media nulla e varianza 1/3 esatte: nessuna direzione è privilegiata e v_qm = 1 a 300 K.
  for (let b = 0; b < CAP; b += 22) for (let k = 0; k < 3; k++) {
    let m = 0, q = 0; for (let i = b; i < b + 22; i++) m += g.v[3 * i + k] / 22;
    for (let i = b; i < b + 22; i++) q += (g.v[3 * i + k] - m) ** 2 / 22;
    const f = 1 / Math.sqrt(3 * q); for (let i = b; i < b + 22; i++) g.v[3 * i + k] = (g.v[3 * i + k] - m) * f;
  }
  for (let i = 0; i < CAP; i++) g.sp[i] = Math.hypot(g.v[3 * i], g.v[3 * i + 1], g.v[3 * i + 2]);
  return g;
}

export const heightOf = (g, i, h, di) => { const r = radiusOf(di); return r + g.e[i] * Math.max(0.01, h - 2 * r); };

function hit(g, x, e, z, nx, ny, nz, J, t) {   // e = 0 fondo, 1 pistone, in mezzo la parete laterale; (nx, ny, nz) punta dal gas verso la parete
  const k = 8 * g.head, a = g.hits; g.head = (g.head + 1) % HITS;
  a[k] = x; a[k + 1] = e; a[k + 2] = z; a[k + 3] = nx; a[k + 4] = ny; a[k + 5] = nz; a[k + 6] = J; a[k + 7] = t;
}

export function stepGas(g, { dt, t, N, T, h, di }) {
  if (!(dt > 0)) return;
  const S = V300 * Math.sqrt(Math.max(10, T) / 300), r = radiusOf(di), Rl = R - r, R2 = Rl * Rl, free = Math.max(0.01, h - 2 * r), { x, e, z, v } = g;
  const sub = Math.min(16, Math.max(1, Math.ceil(S * 2.5 * dt / Math.min(0.3, free)))), q = dt * S / sub;
  for (let i = 0; i < N; i++) {
    const a = 3 * i;
    for (let s = 0; s < sub; s++) {
      const now = t - dt * (1 - (s + 1) / sub);
      x[i] += v[a] * q; z[i] += v[a + 2] * q; e[i] += v[a + 1] * q / free;
      let d = x[i] * x[i] + z[i] * z[i];
      if (d > R2) {   // si torna al punto esatto in cui la superficie tocca il vetro, si riflette e si completa il passo
        const A = v[a] * v[a] + v[a + 2] * v[a + 2], B = x[i] * v[a] + z[i] * v[a + 2];
        if (B > 0 && A > 1e-9) {
          const back = Math.min(q, (B - Math.sqrt(Math.max(0, B * B - A * (d - R2)))) / A), px = x[i] - v[a] * back, pz = z[i] - v[a + 2] * back, l = Math.hypot(px, pz) || 1, nx = px / l, nz = pz / l, vn = v[a] * nx + v[a + 2] * nz;
          if (vn > 0) { v[a] -= 2 * vn * nx; v[a + 2] -= 2 * vn * nz; hit(g, R * nx, e[i] - v[a + 1] * back / free, R * nz, nx, 0, nz, vn * S, now); }
          x[i] = px + v[a] * back; z[i] = pz + v[a + 2] * back;
        }
        d = Math.hypot(x[i], z[i]); if (d > Rl) { x[i] *= Rl / d; z[i] *= Rl / d; }
      }
      if (e[i] < 0) { e[i] = Math.min(1, -e[i]); if (v[a + 1] < 0) { hit(g, x[i], 0, z[i], 0, -1, 0, -v[a + 1] * S, now); v[a + 1] = -v[a + 1]; } }
      else if (e[i] > 1) { e[i] = Math.max(0, 2 - e[i]); if (v[a + 1] > 0) { hit(g, x[i], 1, z[i], 0, 1, 0, v[a + 1] * S, now); g.impulse += 2 * v[a + 1] * S; v[a + 1] = -v[a + 1]; } }
    }
    if (di) {   // u ruota attorno a w (perpendicolare): u' = u cos + (w × u) sen
      const f = SPIN * Math.sqrt(T / 300) * dt * (0.5 + 0.5 * g.sp[(i * 7 + 3) % CAP]), c = Math.cos(f), n = Math.sin(f), U = g.u, W = g.w, X = U[a], Y = U[a + 1], Z = U[a + 2];
      const p = X * c + (W[a + 1] * Z - W[a + 2] * Y) * n, k = Y * c + (W[a + 2] * X - W[a] * Z) * n, m = Z * c + (W[a] * Y - W[a + 1] * X) * n, l = Math.hypot(p, k, m) || 1;
      U[a] = p / l; U[a + 1] = k / l; U[a + 2] = m / l;
    }
  }
}

/* ---------------- Disegno ---------------- */
// Colore termico della particella dal blu freddo (lenta) al rosso caldo (veloce)
export function thermalColor(speedNorm, M, enabled) {
  if (!enabled) return M.dark ? '#58C4DD' : '#1f86ad';
  // Una sola scala, dal freddo al caldo, in quattro tinte: speedNorm ~ 0.35 (lenta) .. 1.0 (300 K) .. 1.9 (velocissima)
  const c = M.dark ? ['#4C86C6', '#9DB6CC', '#E3B58F', '#EE7F45'] : ['#2F6DA8', '#7F9DB5', '#CF9A6C', '#CF5A22'];
  return c[speedNorm < 0.75 ? 0 : speedNorm < 1.1 ? 1 : speedNorm < 1.45 ? 2 : 3];
}

// Colori delle molecole: una tabella per tema, così a ogni fotogramma non si creano stringhe.
const luts = {};
export function speedLut(M, on) {
  const key = (M.dark ? 'd' : 'l') + (on ? 1 : 0);
  if (luts[key]) return luts[key];
  const a = luts[key] = new Float32Array(64 * 3);
  for (let i = 0; i < 64; i++) { const c = thermalColor(0.35 + 1.55 * i / 63, M, on); for (let k = 0; k < 3; k++) a[3 * i + k] = parseInt(c.slice(1 + 2 * k, 3 + 2 * k), 16) / 255; }
  return a;
}

// Pistone con la guarnizione, collare del vetro e zavorra, come posts di solidScene. at(x, y, z) = punto rispetto all'asse; top = bordo del vetro.
// Zavorra: il suo peso equilibra la spinta del gas, quindi l'altezza della pila è proporzionale a p (load da 0 a 1; ogni disco vale 1/6 del fondo scala).
export const PIST = 0.20, LOAD = 0.60;   // spessore del pistone, altezza della zavorra a fondo scala
export function pistonSet({ at, yP, top, load, M }) {
  const dark = M.dark, steel = dark ? '#8b93a6' : '#a89f8d', brass = dark ? '#c9a24a' : '#c09a3e', yR = yP + PIST, posts = [
    { c: at(0, yP + PIST / 2), r: R - 0.012, h: PIST, color: steel, mat: 'metal' },
    { c: at(0, yP + PIST / 2), r: R - 0.004, h: 0.05, color: dark ? '#23262e' : '#4d483f', cast: false },
    { c: at(0, top + 0.03), r: R + 0.09, ri: R + 0.005, h: 0.09, color: steel, mat: 'metal' },
  ];
  if (load > 0.002) {
    const one = LOAD / 6;
    posts.push({ c: at(0, yR + load * LOAD / 2), r: 0.52, h: load * LOAD, draw: false });
    for (let i = 0; i < 6 && load * 6 - i > 0.04; i++) { const e = Math.max(0.012, Math.round(Math.min(1, load * 6 - i) * 40) / 40 * one); posts.push({ c: at(0, yR + i * one + e / 2), r: 0.52, h: e * 0.94, color: brass, mat: 'metal', cast: false }); }
  }
  return posts;
}
const LIGHT = new THREE.Vector3(-0.42, 0.88, 0.62).normalize();
const V_MOL = `attribute vec4 iA; attribute vec3 iC; varying vec3 vN, vW, vC; void main() { vN = position; vC = iC; vW = iA.xyz + position * iA.w; gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0); }`;
const F_MOL = `uniform vec3 uEye, uLight; uniform float uDark; varying vec3 vN, vW, vC;
  void main() { vec3 n = normalize(vN), v = normalize(uEye - vW); float d = max(dot(n, uLight), 0.0), s = pow(max(dot(n, normalize(uLight + v)), 0.0), 30.0);
    gl_FragColor = vec4(vC * (mix(0.62, 0.46, uDark) * (0.6 + 0.4 * (0.5 + 0.5 * n.y)) + mix(0.50, 0.78, uDark) * d) + 0.30 * s, 1.0); }`;
const V_HIT = `attribute vec4 iA; attribute float iU; varying vec2 vP; varying float vU; void main() { vP = position.xy; vU = iU; vec4 p = viewMatrix * vec4(iA.xyz, 1.0); p.xy += position.xy * iA.w; gl_Position = projectionMatrix * p; }`;
// Lampo: un punto di luce sul contatto, piccolo e breve, che si spegne senza allargarsi.
const F_HIT = `uniform vec3 uCol; uniform float uDark; varying vec2 vP; varying float vU;
  void main() { float r = length(vP); if (r > 1.0) discard; float k = 1.0 - vU, a = k * exp(-r * r * 3.0) * (1.0 - smoothstep(0.75, 1.0, r));
    gl_FragColor = vec4(mix(uCol, vec3(1.0), 0.55 * uDark * k * exp(-r * r * 10.0)), a); }`;
const geo = {}, ball = () => geo.ball ??= new THREE.SphereGeometry(1, 14, 9), quad = () => geo.quad ??= new THREE.PlaneGeometry(2, 2);
const cloud = (name, max, geo, vert, frag, attrs, opt = {}) => take(name, () => {
  const g = new THREE.InstancedBufferGeometry(); g.index = geo.index; g.setAttribute('position', geo.attributes.position);
  for (const [k, n] of attrs) g.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(max * n), n).setUsage(THREE.DynamicDrawUsage));
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: vert, fragmentShader: frag, uniforms: { uEye: { value: new THREE.Vector3() }, uLight: { value: LIGHT }, uCol: { value: new THREE.Vector3() }, uDark: { value: 1 } }, ...opt })); m.frustumCulled = false; return m;
});

// lut: Float32Array di 3·64 componenti (colore al variare della velocità, da 0,35 a 1,90 volte v_qm a 300 K). hit: colore dei lampi (null: spenti).
export function gasScene({ g, N, T, h, di, c, t, lut, hit: hitCol }) {
  if (!st.active) return;
  const m = cloud('gasMol', CAP * 2, ball(), V_MOL, F_MOL, [['iA', 4], ['iC', 3]]), G = m.geometry, A = G.attributes.iA.array, C = G.attributes.iC.array, k = Math.sqrt(T / 300), each = di ? 2 : 1, rad = di ? R_ATOM : R_MONO;
  let j = 0;
  for (let i = 0; i < N; i++) {
    const y = c[1] + heightOf(g, i, h, di), l = 3 * Math.max(0, Math.min(63, Math.round((g.sp[i] * k - 0.35) / 1.55 * 63)));
    for (let s = 0; s < each; s++, j++) {
      const b = di ? (s ? BOND : -BOND) : 0;
      A[4 * j] = c[0] + g.x[i] + b * g.u[3 * i]; A[4 * j + 1] = y + b * g.u[3 * i + 1]; A[4 * j + 2] = c[2] + g.z[i] + b * g.u[3 * i + 2]; A[4 * j + 3] = rad;
      C[3 * j] = lut[l]; C[3 * j + 1] = lut[l + 1]; C[3 * j + 2] = lut[l + 2];
    }
  }
  G.attributes.iA.needsUpdate = G.attributes.iC.needsUpdate = true; G.instanceCount = j;
  m.material.uniforms.uEye.value.set(...st.camPos); m.material.uniforms.uDark.value = st.dark ? 1 : 0; m.renderOrder = 0.5;
  if (!hitCol) return;
  const f = cloud('gasHit', HITS, quad(), V_HIT, F_HIT, [['iA', 4], ['iU', 1]], { transparent: true, depthWrite: false }), B = f.geometry.attributes.iA.array, U = f.geometry.attributes.iU.array, q = g.hits;
  j = 0;
  for (let i = 0; i < HITS; i++) {
    const o = 8 * i, u = (t - q[o + 7]) / GLOW; if (!(u >= 0 && u < 1)) continue;
    const e = q[o + 1], y = q[o + 4] < 0 ? 0 : q[o + 4] > 0 ? h : Math.max(0, Math.min(1, e)) * h;
    B[4 * j] = c[0] + q[o] - 0.012 * q[o + 3]; B[4 * j + 1] = c[1] + y - 0.012 * q[o + 4]; B[4 * j + 2] = c[2] + q[o + 2] - 0.012 * q[o + 5]; B[4 * j + 3] = 0.092 * Math.sqrt(q[o + 6] / V300); U[j++] = u;
  }
  f.geometry.attributes.iA.needsUpdate = f.geometry.attributes.iU.needsUpdate = true; f.geometry.instanceCount = j; f.visible = j > 0; f.renderOrder = 1.45;
  f.material.uniforms.uCol.value.copy(rgb(hitCol)); f.material.uniforms.uDark.value = st.dark ? 1 : 0;
}

// Vetro: quasi invisibile di fronte, netto ai bordi, con due riflessi verticali della finestra.
const V_GL = `varying vec3 vN, vW; varying float vY; void main() { vY = position.y; vN = normalize(vec3(normal.x, 0.0, normal.z)); vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const F_GL = `uniform vec3 uEye, uCol; uniform float uDark, uFront; varying vec3 vN, vW; varying float vY;
  void main() {
    vec3 n = normalize(vN), v = normalize(uEye - vW); vec2 h = normalize(v.xz); float c = abs(dot(n.xz, h)), s = n.x * h.y - n.z * h.x, e = 1.0 - c, a = 0.025 + 0.62 * pow(e, 3.2);
    float w = smoothstep(-0.80, -0.76, s) * (1.0 - smoothstep(-0.66, -0.62, s)) + 0.55 * smoothstep(-0.57, -0.54, s) * (1.0 - smoothstep(-0.52, -0.49, s)) + 0.35 * smoothstep(0.74, 0.77, s) * (1.0 - smoothstep(0.80, 0.83, s));
    w *= uFront * smoothstep(-0.47, -0.40, vY) * (1.0 - smoothstep(0.38, 0.46, vY)); a += w * mix(0.30, 0.17, uDark);
    gl_FragColor = vec4(mix(uCol, vec3(1.0), clamp(w, 0.0, 1.0)), a);
  }`;
let tube = null;
export function glassTube({ c, r, h, order = 1.4 }) {
  if (!st.active) return;
  tube ??= new THREE.CylinderGeometry(1, 1, 1, 96, 1, true);
  for (const front of [0, 1]) {
    const m = take(front ? 'gasGlassF' : 'gasGlassB', () => { const q = new THREE.Mesh(tube, new THREE.ShaderMaterial({ vertexShader: V_GL, fragmentShader: F_GL, side: front ? THREE.FrontSide : THREE.BackSide, transparent: true, depthWrite: false, uniforms: { uEye: { value: new THREE.Vector3() }, uCol: { value: new THREE.Vector3() }, uDark: { value: 1 }, uFront: { value: front } } })); q.frustumCulled = false; return q; });
    m.position.set(c[0], c[1] + h / 2, c[2]); m.scale.set(r, h, r); m.renderOrder = order + 0.2 * front;
    const u = m.material.uniforms; u.uEye.value.set(...st.camPos); u.uCol.value.copy(rgb(st.dark ? '#cfe6ee' : '#4f6f7c')); u.uDark.value = st.dark ? 1 : 0;
  }
}
