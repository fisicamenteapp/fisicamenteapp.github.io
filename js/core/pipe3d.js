// Condotto di vetro con il liquido che scorre, sullo stesso motore di solid3d.js (che ne disegna l'ombra con l'opzione `pipe`).
//   pipeScene({ r1, r2, h1, h2, x, secs, tubes, trails, rad, phase, bead, cav, bubbles, colors })
//   r1, r2, h1, h2: raggi e quote dell'asse prima e dopo il raccordo (|x| < 1, a coseno); x: mezza lunghezza (m).
//   secs: [{ x }] = sezioni di misura: un collare opaco e un disco trasparente che riempie la sezione.
//   tubes: [{ x, y0, y1, level, r }] = tubicini verticali, dalla parete (y0) alla cima (y1); level = quota del liquido (null: vuoto).
//   trails: [x, ρ, φ, coda, …] = scie: ascissa della testa, distanza dall'asse in frazione di raggio, angolo, ascissa della coda (dov'era il
//     liquido un tempo fisso prima: la scia è lunga in proporzione alla velocità locale). Seguono linee di corrente ferme, appena ondulate.
//   phase: frazione di attraversamento già percorsa (0–1, ciclica): fa scorrere le venature del liquido, che hanno per ascissa il tempo di
//     transito (∫r² dx), quindi avanzano e si allungano con la velocità locale come le scie.
//   bead: { x, r } = elemento campione sull'asse. cav: [xa, xb] = tratto in cui il liquido bolle (null: nessuno);
//   bubbles: Float32Array [x, ρ, φ, raggio, …].
// La forma la calcola il vertex shader dai raggi e dalle quote: trascinando un cursore non nasce nessuna geometria.
// Trasparenze, dal fondo: vetro dietro (10), dischi (11), liquido (12), scie e bolle (13), vetro davanti (14), tubicini (15–17).
// Nessuna scrive la profondità, tutte la leggono: collari e cavalletti, opachi, coprono e sono coperti nel modo giusto.
import * as THREE from '../../vendor/three/three.module.min.js';
import { kit3d } from './manim3d.js';
import { solidKit } from './solid3d.js';
const { st, take } = kit3d, { part, keep, rgb } = solidKit;

const PROFILE = `uniform vec4 uP; uniform float uL;
  vec2 prof(float x) { float k = 0.5 + 0.5 * sin(1.5707963 * clamp(x, -1.0, 1.0)); return vec2(mix(uP.z, uP.w, k), mix(uP.x, uP.y, k)); }
  vec2 slope(float x) { float d = abs(x) < 1.0 ? 0.78539816 * cos(1.5707963 * x) : 0.0; return vec2(uP.w - uP.z, uP.y - uP.x) * d; }`;
const OUT = `vW = w; vN = normalize(n); gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);`;
// Superficie laterale: position = (frazione della lunghezza, angolo). Con uT.w > 0 è un tubicino verticale (x, y0, y1, raggio).
const V_SIDE = `${PROFILE} uniform vec4 uT; uniform float uK; varying vec3 vW, vN; varying float vX; varying vec2 vF;
  float vol(float x) { float m = 0.5 * (uP.x + uP.y), n = 0.5 * (uP.y - uP.x), q = clamp(x, -1.0, 1.0);
    return m * m * q - 1.2732395 * m * n * cos(1.5707963 * q) + n * n * (0.5 * q - 0.15915494 * sin(3.1415927 * q)) + (x < -1.0 ? (x + 1.0) * uP.x * uP.x : x > 1.0 ? (x - 1.0) * uP.y * uP.y : 0.0); }
  void main() { vF = vec2(-1.0, 0.0); float c = cos(position.y), s = sin(position.y); vec3 w, n;
    if (uT.w > 0.0) { w = vec3(uT.x + uT.w * uK * c, mix(uT.y, uT.z, position.x), uT.w * uK * s); n = vec3(c, 0.0, s); vX = position.x; }
    else { float x = mix(-uL, uL, position.x); vec2 q = prof(x), d = slope(x); w = vec3(x, q.x + q.y * uK * c, q.y * uK * s); n = vec3(-(d.x * c + d.y), c, s); vX = x; vF = vec2((vol(x) - vol(-uL)) / (vol(uL) - vol(-uL)), position.y / 6.2831853); }
    ${OUT} }`;
// Disco: position = (ρ, angolo). Verticale nel condotto all'ascissa uT.x, orizzontale in cima al tubicino se uT.w > 0.
const V_DISC = `${PROFILE} uniform vec4 uT; varying vec3 vW, vN; varying float vX; varying vec2 vF;
  void main() { vF = vec2(-1.0, 0.0); float c = cos(position.y) * position.x, s = sin(position.y) * position.x; vec3 w, n; vX = position.x;
    if (uT.w > 0.0) { w = vec3(uT.x + uT.w * c, uT.z, uT.w * s); n = vec3(0.0, 1.0, 0.0); }
    else { vec2 q = prof(uT.x); w = vec3(uT.x, q.x + q.y * c, q.y * s); n = vec3(1.0, 0.0, 0.0); }
    ${OUT} }`;
// Sferette (bolle, elemento campione): iA = (x, ρ, φ, raggio).
const V_DOT = `${PROFILE} attribute vec4 iA; varying vec3 vW, vN; varying float vX; varying vec2 vF;
  void main() { vF = vec2(1.0, 0.0); float x = clamp(iA.x + position.x * iA.w, -uL, uL); vec2 h = prof(iA.x);
    vec3 w = vec3(x, h.x + iA.y * h.y * cos(iA.z), iA.y * h.y * sin(iA.z)) + vec3(0.0, position.yz * iA.w), n = position; vX = iA.y * sin(iA.z); ${OUT} }`;
// Scia: tubicino sottile dalla coda (0) alla testa (1), che segue la sua linea di corrente punto per punto.
const V_TRAIL = `${PROFILE} attribute vec4 iA; uniform float uRad; varying vec3 vW, vN; varying float vX; varying vec2 vF;
  void main() { float t = position.x, x = mix(iA.w, iA.x, t); vec2 h = prof(x); float k = iA.z * 5.0, f = iA.z + 0.13 * sin(1.7 * x + k) + 0.05 * sin(4.1 * x + 2.0 * k), q = iA.y * (1.0 + 0.05 * sin(2.3 * x + 1.7 * k));
    float a = uRad * sqrt(clamp(t * 1.4, 0.0, 1.0)) * sqrt(max(0.0, 1.0 - pow(t, 8.0))), c = cos(position.y), s = sin(position.y);
    vec3 n = vec3(0.0, c, s), w = vec3(x, h.x + q * h.y * cos(f), q * h.y * sin(f)) + n * a; vX = q * sin(f); vF = vec2(t, 0.0); ${OUT} }`;
const FRAG = `uniform vec3 uCol, uCol2, uEye, uLight; uniform float uKind, uAl, uDark; uniform vec2 uCav; uniform float uPhase; varying vec3 vW, vN; varying float vX; varying vec2 vF;
  float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float wn(vec2 x, vec2 m) { vec2 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); vec2 a = mod(i, m), b = mod(i + 1.0, m); return mix(mix(h21(a), h21(vec2(b.x, a.y)), f.x), mix(h21(vec2(a.x, b.y)), h21(b), f.x), f.y); }
  void main() {
    vec3 n = normalize(vN), v = normalize(uEye - vW), l = normalize(uLight); float nv = abs(dot(n, v)), sp = max(dot(n, normalize(l + v)), 0.0); vec3 c = uCol; float a = uAl;
    if (uKind < 0.5) {   // liquido: si vede di più dove lo spessore attraversato è maggiore
      a *= 1.0 - exp(-2.6 * nv); c *= 0.86 + 0.22 * n.y; c += 0.10 * pow(sp, 14.0);
      if (vF.x >= 0.0) { float t = vF.x - uPhase, w = 0.6 * wn(vec2(t * 9.0, vF.y * 11.0), vec2(9.0, 11.0)) + 0.4 * wn(vec2(t * 20.0, vF.y * 27.0), vec2(20.0, 27.0)); 
        c *= mix(0.72, 1.32, smoothstep(0.25, 0.8, w)); vec3 m = normalize(n + (w - 0.5) * vec3(0.5, 0.9, 0.7)); c += (0.55 * pow(max(dot(m, normalize(l + v)), 0.0), 26.0) + 0.10 * smoothstep(0.62, 0.86, w)) * mix(vec3(1.0), uCol, 0.35); }
      float b = smoothstep(uCav.x - 0.12, uCav.x + 0.12, vX) * (1.0 - smoothstep(uCav.y - 0.12, uCav.y + 0.12, vX)); c = mix(c, uCol2, 0.42 * b); a = mix(a, 0.75 * uAl + 0.1, b);
    } else if (uKind < 1.5) {   // vetro: quasi invisibile di fronte, netto sul bordo, con il riflesso della lampada
      float f = pow(1.0 - nv, 2.6), g = pow(sp, 70.0) * 0.75 + pow(sp, 9.0) * 0.07; a = uAl * (0.05 + 0.80 * f) + g; c = mix(uCol, vec3(1.0), clamp(g / max(a, 0.001), 0.0, 1.0));
    } else if (uKind < 2.5) {   // disco: riempimento tenue e orlo
      float w = fwidth(vX) * 1.6 + 0.02; a *= mix(0.42, 1.0, smoothstep(1.0 - 2.0 * w, 1.0 - w, vX));
    } else if (uKind < 3.5) {   // scie: sfumano verso la coda e verso il fondo del condotto
      a *= mix(0.35, 1.0, smoothstep(-0.9, 0.7, vX)) * vF.x * vF.x; c *= 0.88 + 0.18 * n.y;
    } else {   // bolle di vapore
      a *= 0.20 + 0.80 * pow(1.0 - nv, 1.6) + pow(sp, 30.0);
    }
    gl_FragColor = vec4(c, clamp(a, 0.0, 1.0));
  }`;

const geo = {};
const grid = (A, B, k) => geo[k] ??= (() => {
  const pos = new Float32Array((A + 1) * (B + 1) * 3), idx = [];
  for (let i = 0; i <= A; i++) for (let j = 0; j <= B; j++) { const q = 3 * (i * (B + 1) + j); pos[q] = i / A; pos[q + 1] = j / B * Math.PI * 2; }
  for (let i = 0; i < A; i++) for (let j = 0; j < B; j++) { const a = i * (B + 1) + j, b = a + B + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(idx); return g;
})();
const U = { uP: { value: new THREE.Vector4() }, uL: { value: 3 }, uEye: { value: new THREE.Vector3() }, uLight: { value: new THREE.Vector3(-0.42, 0.88, 0.62) }, uDark: { value: 1 }, uCav: { value: new THREE.Vector2(9, 9) }, uPhase: { value: 0 } };
const make = (vert, side, g) => () => { const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: vert, fragmentShader: FRAG, side, transparent: true, depthWrite: false,
  uniforms: { ...U, uT: { value: new THREE.Vector4() }, uK: { value: 1 }, uCol: { value: new THREE.Vector3() }, uCol2: { value: new THREE.Vector3(1, 1, 1) }, uKind: { value: 0 }, uAl: { value: 1 }, uRad: { value: 0.02 } } })); m.frustumCulled = false; return m; };
const set = (m, order, kind, col, al, k = 1, tube = null) => { const u = m.material.uniforms; m.renderOrder = order; u.uKind.value = kind; u.uCol.value.copy(col); u.uAl.value = al; u.uK.value = k; tube ? u.uT.value.set(...tube) : u.uT.value.set(0, 0, 0, 0); return u; };
const side = (back, ...a) => set(take(back ? 'pipeBack' : 'pipeFront', make(V_SIDE, back ? THREE.BackSide : THREE.FrontSide, grid(120, 48, 'side'))), ...a);
const disc = (...a) => set(take('pipeDisc', make(V_DISC, THREE.DoubleSide, grid(8, 56, 'disc'))), ...a);
const cloud = (name, max, trail) => take(name, () => {
  const s = trail ? grid(16, 5, 'trail') : new THREE.SphereGeometry(1, 10, 8), g = new THREE.InstancedBufferGeometry(); g.index = s.index; g.setAttribute('position', s.attributes.position);
  g.setAttribute('iA', new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage)); return make(trail ? V_TRAIL : V_DOT, THREE.FrontSide, g)();
});
function fill(m, src, n) { const a = m.geometry.attributes.iA; for (let i = 0; i < 4 * n; i++) a.array[i] = src[i]; a.needsUpdate = true; m.geometry.instanceCount = n; }
// Collare: anello a sezione smussata attorno all'asse x.
const collar = (r, w, t) => keep(['collar', r, w, t].map(v => v.toFixed?.(3) ?? v).join(), () => {
  const b = 0.012, q = [[r, -w / 2], [r + t - b, -w / 2], [r + t, -w / 2 + b], [r + t, w / 2 - b], [r + t - b, w / 2], [r, w / 2], [r, -w / 2]].map(p => new THREE.Vector2(...p));
  return new THREE.LatheGeometry(q, 72).rotateZ(-Math.PI / 2);
});

export function pipeScene({ r1, r2, h1, h2, x = 3, secs = [], tubes = [], trails = null, rad = 0.02, bead = null, cav = null, bubbles = null, phase = 0, colors }) {
  if (!st.active) return;
  const dark = st.dark, C = Object.fromEntries(Object.entries(colors).map(([k, v]) => [k, rgb(v)])), glass = rgb(dark ? '#cfdde6' : '#46545e');
  U.uP.value.set(r1, r2, h1, h2); U.uL.value = x; U.uPhase.value = phase; U.uEye.value.set(...st.camPos); U.uDark.value = dark ? 1 : 0; cav ? U.uCav.value.set(...cav) : U.uCav.value.set(99, 99);
  const at = q => { const k = 0.5 + 0.5 * Math.sin(Math.PI / 2 * Math.max(-1, Math.min(1, q))); return [h1 + (h2 - h1) * k, r1 + (r2 - r1) * k]; };
  for (const s of secs) { const [h, r] = at(s.x), g = collar(r, 0.09, 0.035); part(1, g, rgb(dark ? '#aab2c2' : '#8f8776')).position.set(s.x, h, 0); }
  side(true, 10, 1, glass, dark ? 0.5 : 0.4);
  for (const e of [-x, x]) disc(11, 2, C.liquid, 0.75, 1, [e, 0, 0, 0]);
  side(false, 12, 0, C.liquid, dark ? 0.86 : 0.8, 0.96).uCol2.value.set(1, 1, 1);
  for (const s of secs) disc(12.5, 2, C.section, 0.62, 1, [s.x, 0, 0, 0]);
  const put = (name, max, src, kind, col, al, radius) => { const n = Math.min(max, src.length / 4); if (!n) return; const m = cloud(name, max, !!radius); if (radius) m.material.uniforms.uRad.value = radius; set(m, 13, kind, col, al); fill(m, src, n); };
  if (trails) put('pipeTrails', 320, trails, 3, C.dot, 0.9, rad);
  if (bubbles) put('pipeBubbles', 160, bubbles, 4, rgb(dark ? '#ffffff' : '#0c4a68'), 0.95);
  if (bead) put('pipeBead', 1, [bead.x, 0, 0, bead.r], 3, C.bead, 1);
  side(false, 14, 1, glass, dark ? 0.8 : 0.85);
  for (const t of tubes) {
    side(true, 15, 1, glass, 0.4, 1, [t.x, t.y0, t.y1, t.r]);
    if (t.level != null && t.level > t.y0) {
      side(false, 16, 0, C.column, 0.95, 0.9, [t.x, t.y0, t.level, t.r]);
      disc(16.5, 2, C.column, 1, 1, [t.x, t.y0, t.level, t.r * 0.9]);
    }
    side(false, 17, 1, glass, 0.9, 1, [t.x, t.y0, t.y1, t.r]);
    disc(17, 2, glass, 0.28, 1, [t.x, t.y0, t.y1, t.r]);
  }
}
