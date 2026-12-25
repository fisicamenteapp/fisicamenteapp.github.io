// Pelo dell'acqua di un fiume visto dall'alto (camera3d con up 'z'), da stendere sopra la scatola d'acqua di solidScene (che riceve le ombre).
//   riverSkin({ box: [x0, x1, y0, y1], z, o: [ox, oy], u, X, t, boat: { p: [x, y], th, len, from: [x, y], v } })
//   box = rettangolo nel mondo; o = origine del riferimento di chi guarda; u = unità del disegno (un ventesimo del fiume);
//   X = spostamento dell'acqua in quel riferimento: tutte le increspature hanno coordinate solidali all'acqua, quindi scorrono esattamente
//     alla velocità della corrente (e dall'acqua stanno ferme). boat.p e from sono anch'essi in coordinate dell'acqua: la scia è
//     il percorso rispetto all'acqua, non quello visto dalla riva.
import * as THREE from '../../vendor/three/three.module.min.js';
import { kit3d } from './manim3d.js';
const { st, take } = kit3d;

const FRAG = `
  uniform vec3 uEye, uHi, uLo; uniform vec4 uBox, uB, uBf; uniform vec2 uO; uniform float uU, uX, uT, uDark, uLen; varying vec2 vP;
  float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float vn(vec2 x) { vec2 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); vec2 a = mod(i, 512.0), b = mod(i + 1.0, 512.0); return mix(mix(h21(a), h21(vec2(b.x, a.y)), f.x), mix(h21(vec2(a.x, b.y)), h21(b), f.x), f.y); }
  float hgt(vec2 q) { return 0.68 * vn(q * vec2(0.34, 0.95)) + 0.26 * vn(q * vec2(0.8, 2.1) + 7.0 + 0.15 * uT) + 0.06 * vn(q * vec2(1.8, 4.2) - 0.2 * uT); }
  void main() {
    vec2 p = (vP - uO) / uU, q = p - vec2(uX, 0.0); float px = fwidth(p.y);
    float e = 0.05, h = hgt(q); vec2 g = vec2(hgt(q + vec2(e, 0.0)) - h, hgt(q + vec2(0.0, e)) - h) / e;
    vec3 n = normalize(vec3(-0.55 * g, 1.0)), v = normalize(uEye - vec3(vP, 0.0)), r = reflect(-v, n);
    float sky = smoothstep(0.10, 0.75, r.y) , a = 0.0; vec3 c = uHi;
    float d = (vP.y - uBox.z) / (uBox.w - uBox.z), deep = 4.0 * d * (1.0 - d);
    c = uLo; a = 0.34 * deep;                                                           // al centro il fiume è più fondo
    float w = 0.16 * sky + 0.20 * smoothstep(0.55, 0.85, h);                            // creste e cielo riflesso
    // Strisce di schiuma sottili, allungate nel verso della corrente: sono il segno che fa leggere lo scorrere.
    vec2 k = q / vec2(4.2, 1.6); k.x += 0.5 * mod(floor(k.y), 2.0); vec2 i = floor(k), f = fract(k); float s = h21(mod(i, 512.0) + 3.7), s2 = h21(mod(i, 512.0) + 11.9);
    vec2 m = vec2((f.x - 0.5 - 0.22 * (s - 0.5)) * 4.2, (f.y - 0.5 - 0.5 * (s2 - 0.5)) * 1.6 + 0.05 * sin(q.x * 3.0 + s * 6.0)); float lw = max(0.035, 0.75 * px), l = 0.6 + 0.8 * s2;
    w += 0.50 * step(0.45, s) * (1.0 - smoothstep(lw, lw + px, abs(m.y))) * (1.0 - smoothstep(0.5 * l, l, abs(m.x)));
    float b = min(vP.y - uBox.z, uBox.w - vP.y) / uU; w += 0.55 * (1.0 - smoothstep(0.0, 0.10 + 0.22 * vn(vec2(q.x * 1.7, q.y)), b));   // orlo contro le sponde
    if (uB.w > 0.0) {   // scia: due creste che si aprono e il ribollire dietro il motore, lungo la strada fatta nell'acqua
      vec2 z = q - uB.xy, u = vec2(cos(uB.z), sin(uB.z)); float x = -dot(z, u) / uLen, y = abs(z.y * u.x - z.x * u.y) / uLen, T = uBf.x / uLen, on = smoothstep(-0.35, -0.1, x) * (1.0 - smoothstep(0.55, 1.0, x / max(min(T, 4.5), 1e-3)));
      float half_ = 0.10 + 0.20 * max(x + 0.3, 0.0), th = 0.035 + 0.02 * max(x, 0.0);
      w += uB.w * on * (0.75 * exp(-pow((y - half_) / th, 2.0)) + 0.5 * smoothstep(0.35, 0.75, vn(q * 5.0)) * (1.0 - smoothstep(0.05, 0.13 + 0.05 * max(x, 0.0), y)) * step(0.35, x));
    }
    w = clamp(w, 0.0, 0.85) * mix(0.95, 0.72, uDark); float A = 1.0 - (1.0 - a) * (1.0 - w); gl_FragColor = vec4(mix(c, uHi, w / max(A, 1e-3)), A);
  }`;
const V3 = h => new THREE.Vector3(...[1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255));
let geo = null;
export const WATER = ['#1b5a77', '#6fb3ca'];   // la scatola d'acqua: tema scuro, tema chiaro

export function riverSkin({ box, z, o, u, X = 0, t = 0, boat = null }) {
  if (!st.active) return;
  const m = take('river', () => new THREE.Mesh(geo ??= new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, extensions: { derivatives: true }, fragmentShader: FRAG,
    vertexShader: 'varying vec2 vP; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vP = w.xy; gl_Position = projectionMatrix * viewMatrix * w; }',
    uniforms: { uEye: { value: new THREE.Vector3() }, uHi: { value: new THREE.Vector3() }, uLo: { value: new THREE.Vector3() }, uBox: { value: new THREE.Vector4() }, uB: { value: new THREE.Vector4() }, uBf: { value: new THREE.Vector4() }, uO: { value: new THREE.Vector2() }, uU: { value: 1 }, uX: { value: 0 }, uT: { value: 0 }, uDark: { value: 1 }, uLen: { value: 1 } } })));
  const q = m.material.uniforms; m.frustumCulled = false; m.renderOrder = 1.5;
  m.position.set((box[0] + box[1]) / 2, (box[2] + box[3]) / 2, z); m.scale.set(box[1] - box[0], box[3] - box[2], 1);
  q.uEye.value.set(...st.camPos); q.uHi.value.copy(V3(st.dark ? '#c9ecf5' : '#ffffff')); q.uLo.value.copy(V3(st.dark ? '#0d3d56' : '#3b87a5')); q.uBox.value.set(...box); q.uO.value.set(...o); q.uU.value = u; q.uX.value = X; q.uT.value = t; q.uDark.value = st.dark ? 1 : 0;
  if (boat) { q.uB.value.set(boat.p[0], boat.p[1], boat.th, Math.min(1, boat.v)); q.uBf.value.set(boat.run, 0, 0, 0); q.uLen.value = boat.len; } else q.uB.value.set(0, 0, 0, 0);
}
