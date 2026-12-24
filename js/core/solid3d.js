// Oggetti pieni con luce, ombre morbide e spigoli smussati, sullo stesso motore del magnete (manim3d.js).
// Scena «blocco su un piano inclinato»: rampa (prisma triangolare), blocco, suolo. Le ombre si calcolano nello shader (distanze con segno).
// La grana della rampa dice l'attrito: liscia e lucida a μ = 0, ruvida quando cresce.
import * as THREE from '../../vendor/three/three.module.min.js';
import { kit3d } from './manim3d.js';
const { st, take } = kit3d;
const rgb = h => new THREE.Vector3(...[1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255));

const VERT = `varying vec3 vW, vN, vL; void main() { vL = position; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }`;
const FRAG = `
  uniform vec3 uCol, uBg, uEye, uBoxC, uBoxH, uLight, uHc, uHh; uniform vec2 uA, uB, uC; uniform float uAng, uHz, uKind, uMu, uDark, uFar;
  varying vec3 vW, vN, vL;
  float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float vn(vec2 x) { vec2 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
  float box(vec3 p) { p -= uBoxC; float c = cos(uAng), s = sin(uAng); p.xy = vec2(c * p.x - s * p.y, s * p.x + c * p.y); vec3 q = abs(p) - uBoxH; return length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0); }
  float tri(vec2 p) {
    vec2 e0 = uB - uA, e1 = uC - uB, e2 = uA - uC, v0 = p - uA, v1 = p - uB, v2 = p - uC;
    vec2 q0 = v0 - e0 * clamp(dot(v0, e0) / dot(e0, e0), 0.0, 1.0), q1 = v1 - e1 * clamp(dot(v1, e1) / dot(e1, e1), 0.0, 1.0), q2 = v2 - e2 * clamp(dot(v2, e2) / dot(e2, e2), 0.0, 1.0);
    float s = sign(e0.x * e2.y - e0.y * e2.x);
    vec2 d = min(min(vec2(dot(q0, q0), s * (v0.x * e0.y - v0.y * e0.x)), vec2(dot(q1, q1), s * (v1.x * e1.y - v1.y * e1.x))), vec2(dot(q2, q2), s * (v2.x * e2.y - v2.y * e2.x)));
    return -sqrt(d.x) * sign(d.y);
  }
  float ramp(vec3 p) { vec2 w = vec2(tri(p.xy), abs(p.z) - uHz); return min(max(w.x, w.y), 0.0) + length(max(w, 0.0)); }
  float hang(vec3 p) { vec3 q = abs(p - uHc) - uHh; return length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0); }
  float map(vec3 p) { float d = 1e3; if (uHh.x > 0.0 && uKind != 3.0) d = min(d, hang(p)); if (uKind != 1.0) d = min(d, box(p)); if (uKind != 2.0) d = min(d, ramp(p)); return d; }
  float shadow(vec3 o, vec3 l) { float r = 1.0, t = 0.03; for (int i = 0; i < 30; i++) { float d = map(o + l * t); r = min(r, 7.0 * d / t); if (r < 0.01 || t > 14.0) break; t += clamp(d, 0.04, 0.9); } return smoothstep(0.0, 1.0, r); }
  void main() {
    vec3 n = normalize(vN), v = normalize(uEye - vW), l = normalize(uLight); vec3 col = uCol; float gloss = 26.0, spec = uKind == 2.0 ? 0.04 : 0.20;
    if (uKind == 2.0 && n.y > 0.3) {
      vec2 g = vec2(dot(vW.xy - uC, normalize(uB - uC)), vW.z); float m = clamp(uMu, 0.0, 1.2) / 1.2, fw = max(fwidth(g.x), fwidth(g.y)), fade = 1.0 - smoothstep(0.02, 0.06, fw), k = 0.5 + (vn(g * vec2(13.0, 17.0)) * 0.5 + vn(g.yx * 31.0) * 0.5 - 0.5) * (1.0 - smoothstep(0.05, 0.16, fw)) + (vn(g * 74.0) - 0.5) * 0.5 * fade;
      float e = 0.012; vec2 dg = vec2(vn((g + vec2(e, 0)) * 26.0) - vn(g * 26.0), vn((g + vec2(0, e)) * 26.0) - vn(g * 26.0)) / e;
      n = normalize(n - 0.022 * m * fade * vec3(dg.x, 0.0, dg.y)); col *= 1.18 + 1.5 * m * (k - 0.5); gloss = mix(90.0, 8.0, sqrt(m)); spec = mix(0.55, 0.05, sqrt(m));
    }
    if (uKind == 2.0 && abs(n.z) > 0.7) col *= mix(0.50, 0.80, smoothstep(0.0, 4.5, vW.y)) * mix(1.25, 1.0, uDark);   // la faccia davanti sta indietro: conta il piano
    vec3 o = vW + normalize(vN) * 0.012; float sh = shadow(o, l), ao = 1.0;
    for (int i = 1; i < 5; i++) { float h = 0.09 * float(i); ao -= (h - min(h, map(o + normalize(vN) * h))) * 1.15 / float(i); } ao = clamp(ao, 0.0, 1.0);
    float dif = max(dot(n, l), 0.0) * sh, sky = 0.5 + 0.5 * n.y; vec3 hv = normalize(l + v);
    float amb = mix(0.62, 0.40, uDark), key = mix(0.52, 0.86, uDark);
    vec3 c = col * (amb * (0.55 + 0.45 * sky) * ao + key * dif) + spec * pow(max(dot(n, hv), 0.0), gloss) * sh + col * 0.16 * pow(1.0 - max(dot(n, v), 0.0), 3.0) * ao;
    if (uKind == 0.0) { float occ = mix(1.0, sh, mix(0.42, 0.72, uDark)) * mix(1.0, ao, 0.75); float f = 1.0 - smoothstep(0.35, 1.0, length((vW.xz - vec2(uB.x * 0.5, 0.0)) / vec2(uFar, uFar * 0.62))); c = mix(uBg, uCol * occ, f); }
    gl_FragColor = vec4(c, 1.0);
  }`;

const cache = {};
function mesh(kind, geo, U) {
  const m = take('solid' + kind, () => new THREE.Mesh(new THREE.BufferGeometry(), new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, extensions: { derivatives: true }, side: kind ? THREE.FrontSide : THREE.DoubleSide,
    uniforms: Object.fromEntries(['uCol', 'uBg', 'uEye', 'uBoxC', 'uBoxH', 'uLight', 'uHc', 'uHh'].map(k => [k, { value: new THREE.Vector3() }]).concat(['uA', 'uB', 'uC'].map(k => [k, { value: new THREE.Vector2() }]), ['uAng', 'uHz', 'uKind', 'uMu', 'uDark', 'uFar'].map(k => [k, { value: 0 }]))) })));
  m.geometry = geo; m.material.uniforms.uKind.value = kind; m.renderOrder = 0; m.frustumCulled = false;
  for (const k in U) { const u = m.material.uniforms[k]; if (typeof U[k] === 'number') u.value = U[k]; else u.value.copy(U[k]); }
  return m;
}
const extrude = (key, slot, pts, depth, b) => {
  if (cache[slot]?.key === key) return cache[slot].geo;
  cache[slot]?.geo.dispose();
  const s = new THREE.Shape(); pts.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y))); s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, { depth: depth - 2 * b, bevelEnabled: true, bevelSize: b, bevelThickness: b, bevelOffset: -b, bevelSegments: 4 }); geo.translate(0, 0, -depth / 2 + b);
  cache[slot] = { key, geo }; return geo;
};

export function rampScene({ B, T, block, ang, w, h, d = 0.86, depth = 1.7, mu = 0, far = 11, hang = null }) {
  if (!st.active) return;
  const dark = st.dark, U = { uBg: rgb(st.M.bg), uEye: new THREE.Vector3(...st.camPos), uBoxC: new THREE.Vector3(block[0], block[1], 0), uBoxH: new THREE.Vector3(w / 2, h / 2, d / 2), uLight: new THREE.Vector3(-0.42, 0.88, 0.62),
    uA: new THREE.Vector2(0, 0), uB: new THREE.Vector2(...B), uC: new THREE.Vector2(...T), uHc: hang ? new THREE.Vector3(hang[0], hang[1], 0) : new THREE.Vector3(), uHh: hang ? new THREE.Vector3(hang[2] / 2, hang[3] / 2, 0.3) : new THREE.Vector3(), uAng: ang, uHz: depth / 2, uMu: mu, uDark: dark ? 1 : 0, uFar: far };
  const g = cache.ground ??= new THREE.PlaneGeometry(200, 200).rotateX(-Math.PI / 2);
  mesh(0, g, { ...U, uCol: rgb(dark ? '#191a1f' : '#ebe5d6') });
  const key = [B[0], T[1], depth].map(v => v.toFixed(3)).join();
  if (T[1] > 0.12) mesh(2, extrude(key, 'ramp', [[0, 0], B, T], depth, Math.min(0.05, T[1] * 0.1)), { ...U, uCol: rgb(dark ? '#6b7283' : '#c9bfa9') });
  const b = mesh(1, extrude([w, h, d].join(), 'block', [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]], d, 0.055), { ...U, uCol: rgb(dark ? '#3aa3c2' : '#3f8fae') });
  b.position.set(block[0], block[1], 0); b.rotation.set(0, 0, -ang);
  if (hang) { const [x, y, a, e] = hang; mesh(3, extrude([a, e].join(), 'hang', [[-a / 2, -e / 2], [a / 2, -e / 2], [a / 2, e / 2], [-a / 2, e / 2]], 0.6, 0.05), { ...U, uCol: rgb(dark ? '#c4574b' : '#b8493d') }).position.set(x, y, 0); }
}
