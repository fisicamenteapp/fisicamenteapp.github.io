// Liquidi in 3D: acqua e vetro, getto e pozza, sullo stesso motore di manim3d.js. Si chiamano dopo solidScene, a vista 3D attiva.
//   const liq = liquid(rho, M);   // aspetto dalla densità (kg/m³): olio ambrato, acqua, acqua di mare, mercurio metallico
//   fluidTank({ x, z, w, d, y, level, rest, h, t, liq, body, wave, ground });
//     x, z = centro; w, d = lati interni; y = fondo interno; level = pelo libero; rest = livello a riposo (la fascia salita è più chiara);
//     h, t = altezza e spessore del vetro; ground = quota del suolo su cui cade l'ombra tinta (assente: niente ombra).
//     body = { c, s } (scatola) o { c, r } (sfera) immersa: il liquido si vela solo fino a lei. Uno per vasca.
//     wave = { amp: 0…1, t, src: [x, z, mezzo lato x, mezzo lato z] } = increspature che partono da src. Muovono solo i riflessi:
//       la quota del pelo libero e tutte le misure restano quelle della fisica. Con prefers-reduced-motion la superficie è ferma.
//   jet({ pts, tau, r, liq, t }) = filo d'acqua lungo i punti pts [x, y, z]; tau = tempo di volo di ogni punto, r = raggio di ogni punto.
//   puddle({ c, r, liq, t, amp }) = velo d'acqua a terra dove cade il getto, con i cerchi che si allargano.
// Il liquido è una scatola sola, disegnata dopo i corpi pieni: a ogni pixel si calcola quanto ne attraversa lo sguardo prima di incontrare
// il corpo o di uscire, e da lì colore e opacità. Un solo strato: niente trasparenze da ordinare. Niente rifrazione: sposterebbe ciò che
// sta sott'acqua rispetto a quote e frecce.
import * as THREE from '../../vendor/three/three.module.min.js';
import { kit3d } from './manim3d.js';
import { mixHex } from './manim.js';

const { st, take } = kit3d;
const rgb = h => new THREE.Vector3(...[1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255));
const ramp = (x, a, b) => { const u = Math.min(1, Math.max(0, (x - a) / (b - a))); return u * u * (3 - 2 * u); };
const calm = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };

export function liquid(rho, M) {
  const dark = M.dark, metal = ramp(rho, 1600, 5200), oil = 1 - ramp(rho, 870, 970), sea = ramp(rho, 1005, 1030) * (1 - metal);
  let color = mixHex(dark ? '#29ABCA' : '#238bb5', dark ? '#1fa3a0' : '#1c8f92', 0.6 * sea);
  color = mixHex(mixHex(color, dark ? '#d3a032' : '#c08a1c', oil), dark ? '#98a3b3' : '#a3abb7', metal);
  return { color, top: mixHex(color, dark ? '#ffffff' : metal > 0.5 ? '#5f6875' : '#113a4f', dark ? 0.38 : 0.22), murk: 0.32 + 0.38 * oil + 1.83 * metal, metal };
}

const NOISE = `
  float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float vn(vec2 x) { vec2 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }`;
const VERT = `varying vec3 vW, vN; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vN = normal; gl_Position = projectionMatrix * viewMatrix * w; }`;
// Ciò che si specchia: una stanza scura con una finestra dietro la scena.
const ENV = `
  float env(vec3 r) {
    float u = r.x / max(-r.z, 0.05), w = smoothstep(-0.515, -0.500, u) * (1.0 - smoothstep(-0.455, -0.440, u)) + smoothstep(-0.430, -0.415, u) * (1.0 - smoothstep(-0.370, -0.355, u));
    return 0.10 + 0.25 * smoothstep(0.0, 0.7, r.y) + 0.95 * w * (1.0 - smoothstep(0.35, 0.6, r.y)) * step(r.z, 0.0);
  }`;
// Reticolo di luce sul fondo: due strati di celle che scorrono, chiari dove i bordi coincidono.
const CAUSTIC = `
  float cell(vec2 x, float t) { vec2 i = floor(x), f = fract(x); float m = 1.0;
    for (int a = -1; a <= 1; a++) for (int b = -1; b <= 1; b++) { vec2 g = vec2(float(a), float(b)), o = vec2(h21(i + g), h21(i + g + 17.3)); vec2 q = g + 0.5 + 0.42 * sin(t + 6.283 * o) - f; m = min(m, dot(q, q)); }
    return sqrt(m); }
  float caustic(vec2 x, float t) { x += 0.22 * vec2(vn(x * 1.6 + t * 0.3), vn(x.yx * 1.6 + 7.0 - t * 0.25)); float k = min(cell(x, t), cell(x.yx * 1.27 + 5.1, t * 0.8 + 2.0) + 0.12); return smoothstep(0.33, 0.90, k); }`;
const WATER = `
  uniform vec3 uEye, uA, uB, uC, uH, uCol, uTopC; uniform vec4 uSrc; uniform float uR, uRest, uMurk, uDark, uMetal, uAmp, uT, uS; varying vec3 vW, vN;
  ${NOISE} ${ENV} ${CAUSTIC}
  vec2 hit(vec3 o, vec3 d, vec3 a, vec3 b) { vec3 p = (a - o) / d, q = (b - o) / d, m = min(p, q), M = max(p, q); return vec2(max(m.x, max(m.y, m.z)), min(M.x, min(M.y, M.z))); }
  vec2 ball(vec3 o, vec3 d, vec3 c, float r) { vec3 q = o - c; float b = dot(q, d), k = b * b - dot(q, q) + r * r; return k < 0.0 ? vec2(1.0, -1.0) : vec2(-b - sqrt(k), -b + sqrt(k)); }
  void main() {
    vec3 d = normalize(vW - uEye) + vec3(1e-5); float t0 = length(vW - uEye), t1 = hit(uEye, d, uA, uB).y;
    vec2 c = uR > 0.0 ? ball(uEye, d, uC, uR) : hit(uEye, d, uC - uH, uC + uH);
    float body = c.x < c.y && c.x < t1 && c.y > t0 ? 1.0 : 0.0; if (body > 0.5) t1 = max(c.x, t0);
    float len = max(t1 - t0, 0.0) / uS, a = max(1.0 - exp(-uMurk * len), mix(0.10, 0.24, uMetal) * body); vec3 e = uEye + d * t1;
    float deep = clamp((uB.y - e.y) / max(uB.y - uA.y, 1e-3), 0.0, 1.0);
    vec3 sun = mix(vec3(1.0), uTopC, uDark), col = mix(mix(mix(uCol, sun, 0.38), uCol * 1.12, uMetal), uCol * mix(0.74, mix(0.62, 0.42, uMetal), uDark), mix(0.45, 1.0, uMetal) * (0.62 * deep + 0.38 * (1.0 - exp(-0.9 * len)))); float lit = 0.0;   // più acqua attraversata, più scura
    bool floorHit = body < 0.5 && e.y < uA.y + 1e-3;
    if (floorHit || body > 0.5) {   // luce raccolta dalle onde: sul fondo e sul corpo immerso
      lit = caustic((e.xz + 0.4 * e.y) / uS * 4.6, uT * 0.9); lit *= (0.34 + 0.30 * lit) * (1.0 - uMetal) * (floorHit ? 1.0 : 0.45);
    }
    // Fasci di luce che scendono dal pelo libero, letti a metà del tratto d'acqua attraversato
    vec3 h = uEye + d * 0.5 * (t0 + t1); float up = 1.0 - clamp((uB.y - h.y) / max(uB.y - uA.y, 1e-3), 0.0, 1.0), ray = smoothstep(0.42, 0.85, vn((h.xz + h.y * vec2(0.48, -0.70)) / uS * 4.0 + uT * 0.12));
    float haze = (0.13 + 0.10 * ray) * up * up * min(len, 1.0) * (1.0 - uMetal) * (1.0 - body) * mix(0.7, 1.0, uDark); a = 1.0 - (1.0 - a) * (1.0 - haze); col = mix(col, sun, haze / max(a, 1e-3));
    if (vN.y > 0.5) {
      vec2 p = vW.xz - uSrc.xy, q = abs(p) - uSrc.zw, o = max(q, 0.0); float s = length(o) / uS; vec2 dir = s > 1e-4 ? normalize(o) * sign(p) : vec2(0.0), x = vW.xz / uS;
      vec2 g = 0.010 * (vec2(vn(x * 2.6), vn(x.yx * 2.6 + 9.0)) - 0.5);   // anche ferma, l'acqua non è uno specchio perfetto
      g += uAmp * (dir * 0.10 * cos(s * 34.0 - uT * 9.0) * exp(-2.4 * s) + 0.022 * vec2(cos(x.x * 23.0 + x.y * 6.0 + uT * 7.0), cos(x.y * 21.0 - x.x * 8.0 - uT * 6.0)));
      vec3 n = normalize(vec3(-g.x, 1.0, -g.y)), r = reflect(normalize(d), n); float f = mix(0.03 + 0.85 * pow(1.0 - max(dot(-normalize(d), n), 0.0), 4.0), 0.72, uMetal), w = f * env(r);
      float t = mix(0.06, 0.45, uMetal); if (uR <= 0.0 && abs(uC.y - vW.y) < uH.y) { vec2 y = abs(vW.xz - uC.xz) - uH.xz; t *= 0.5 + 0.5 * smoothstep(0.0, 0.09, length(max(y, 0.0)) / uS); }
      vec2 z = min(vW.xz - uA.xz, uB.xz - vW.xz); t += mix(0.16, 0.30, uMetal) * (1.0 - smoothstep(0.0, 0.016 * uS, min(z.x, z.y)));   // l'acqua sale appena contro il vetro
      vec3 k = mix(uTopC, uCol, 0.35 * uMetal); float b = 1.0 - (1.0 - a) * (1.0 - t); col = mix(col, k, t / max(b, 1e-3)); a = b;
      w *= mix(0.7, 1.0, uDark) * (1.0 - 0.5 * body); b = 1.0 - (1.0 - a) * (1.0 - w); col = mix(col, mix(vec3(1.0), uTopC, 0.25), w / max(b, 1e-3)); a = b;
    } else {
      if (vW.y > uRest) { col = mix(col, uTopC, 0.5); a = 1.0 - (1.0 - a) * 0.72; }   // liquido salito sopra il livello a riposo
      float m = (uB.y - vW.y) / uS; m = exp(-m * 110.0); col = mix(col, uTopC, 0.65 * m); a = 1.0 - (1.0 - a) * (1.0 - 0.32 * m);
      float u = abs(vN.z) > 0.5 ? (vW.x - uA.x) / (uB.x - uA.x) : 0.5; col *= 1.0 + uMetal * (0.34 * exp(-pow((u - 0.24) * 7.0, 2.0)) - 0.16 * exp(-pow((u - 0.72) * 5.0, 2.0)));   // il metallo riflette, non lascia passare
    }
    if (lit > 0.0) { float b = 1.0 - (1.0 - a) * (1.0 - lit); col = mix(col, mix(sun, vec3(1.0), 0.45), lit / max(b, 1e-3)); a = b; }
    if (body > 0.5) a = min(a, 0.74);   // il corpo si legge sempre, anche nel mercurio
    gl_FragColor = vec4(col, a);
  }`;
const GLASS = `
  uniform vec3 uEye, uC, uH, uCol; uniform float uT, uS, uFront; varying vec3 vW, vN;
  void main() {
    vec3 p = vW - uC, q = uH - abs(p), n = normalize(vN), v = normalize(uEye - vW); float a = 0.03 + 0.20 * pow(1.0 - abs(dot(n, v)), 3.0), e;
    if (n.y < -0.5) discard;
    if (n.y > 0.5) { e = min(q.x, q.z); if (e > uT) discard; a = 0.62; }
    else { e = abs(n.x) > 0.5 ? q.z : q.x; float w = fwidth(e) * 1.2, top = p.y > 0.0 ? q.y : 1e3; a += 0.30 * (1.0 - smoothstep(uT - w, uT + w, e)) + 0.45 * (1.0 - smoothstep(w, 2.6 * w, min(e, top)));
      float g = (p.x * 0.9 + p.y * 0.55) / uS + 0.62; if (n.z > 0.5) a += 0.045 * uFront * (smoothstep(0.0, 0.03, g) * (1.0 - smoothstep(0.17, 0.20, g)) + smoothstep(0.25, 0.27, g) * (1.0 - smoothstep(0.30, 0.32, g))); }   // riflesso obliquo sul vetro davanti
    gl_FragColor = vec4(uCol, min(a, 0.8));
  }`;
// Ombra a terra: la luce che ha attraversato il liquido arriva colorata.
const SHADE = `
  uniform vec3 uA, uB, uCol; uniform float uDark, uMetal, uS; varying vec3 vW, vN;
  void main() {
    vec3 l = normalize(vec3(-0.42, 0.88, 0.62)) + 1e-5, p = (uA - vW) / l, q = (uB - vW) / l, m = min(p, q), M = max(p, q); float len = max(min(M.x, min(M.y, M.z)) - max(max(m.x, max(m.y, m.z)), 0.0), 0.0) / uS;
    float a = smoothstep(0.0, 0.75, len) * mix(0.30, 0.42, uDark); gl_FragColor = vec4(uCol * mix(mix(0.62, 0.30, uDark), mix(0.45, 0.06, uDark), uMetal), a);
  }`;
const V3 = ['uEye', 'uA', 'uB', 'uC', 'uH', 'uCol', 'uTopC'], F1 = ['uR', 'uRest', 'uMurk', 'uDark', 'uMetal', 'uAmp', 'uT', 'uS', 'uFront'];
const cache = {};
const cube = () => cache.cube ??= new THREE.BoxGeometry(1, 1, 1);
function layer(key, geo, frag, order, U, { vert = VERT, side = THREE.FrontSide } = {}) {
  const m = take('fluid' + key, () => new THREE.Mesh(geo, new THREE.ShaderMaterial({ vertexShader: vert, fragmentShader: frag, transparent: true, depthWrite: false, side, extensions: { derivatives: true },
    uniforms: { ...Object.fromEntries(V3.map(k => [k, { value: new THREE.Vector3() }])), ...Object.fromEntries(F1.map(k => [k, { value: 0 }])), uSrc: { value: new THREE.Vector4() } } })));
  m.frustumCulled = false; m.renderOrder = order;
  for (const k in U) { const u = m.material.uniforms[k]; if (typeof U[k] === 'number') u.value = U[k]; else u.value.copy(U[k]); }
  return m;
}
const base = liq => ({ uEye: new THREE.Vector3(...st.camPos), uCol: rgb(liq.color), uTopC: rgb(liq.top), uMetal: liq.metal, uDark: st.dark ? 1 : 0 });

export function fluidTank({ x = 0, z = 0, w, d, y = 0, level, rest = level, h, t = 0.028, liq, body = null, wave = null, ground = null }) {
  if (!st.active) return;
  const S = Math.sqrt(w * d) / 1.4, B = base(liq), A = new THREE.Vector3(x - w / 2, y, z - d / 2), E = new THREE.Vector3(x + w / 2, level, z + d / 2);
  if (level - y > 1e-3) {
    const c = body ? new THREE.Vector3(...body.c) : new THREE.Vector3(x, -99, z), half = body?.s ? new THREE.Vector3(...body.s).multiplyScalar(0.5) : new THREE.Vector3();
    const m = layer('water', cube(), WATER, 1.5, { ...B, uA: A, uB: E, uC: c, uH: half, uR: body?.r ?? 0, uRest: rest, uMurk: liq.murk, uS: S, uAmp: wave && !calm() ? wave.amp : 0, uT: wave && !calm() ? wave.t : 0, uSrc: new THREE.Vector4(...(wave?.src ?? [x, z, 0, 0])) });
    m.position.set(x, (y + level) / 2, z); m.scale.set(w, level - y, d);
    if (ground != null) {
      const g = layer('shade', cache.floor ??= new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), SHADE, 1.2, { ...B, uA: A, uB: E, uS: S }), k = (level - ground) * 0.75 + 0.1;
      g.position.set(x + k * 0.32, ground + 0.003, z - k * 0.47); g.scale.set(w + k * 1.3, 1, d + k * 1.3);
    }
  }
  const G = { uEye: B.uEye, uC: new THREE.Vector3(x, y + h / 2, z), uH: new THREE.Vector3(w / 2 + t, h / 2, d / 2 + t), uCol: rgb(st.dark ? '#cfe6ee' : '#4f6f7c'), uT: t, uS: S };
  for (const [k, side, order] of [['back', THREE.BackSide, 1.4], ['front', THREE.FrontSide, 1.6]]) {
    const m = layer(k, cube(), GLASS, order, { ...G, uFront: k === 'front' ? 1 : 0 }, { side });
    m.position.copy(G.uC); m.scale.set(w + 2 * t, h, d + 2 * t);
  }
}

/* ---------------- Getto e pozza ---------------- */
const VERTJ = `attribute float aT; varying vec3 vW, vN; varying vec2 vU; void main() { vW = position; vN = normal; vU = vec2(aT, uv.y); gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`;
const JET = `
  uniform vec3 uEye, uCol, uTopC; uniform float uT, uDark, uMetal; varying vec3 vW, vN; varying vec2 vU; ${NOISE}
  void main() {
    vec3 n = normalize(vN), v = normalize(uEye - vW), l = normalize(vec3(-0.42, 0.88, 0.62)); float born = uT - vU.x, k = vn(vec2(born * 26.0, vU.y * 1.3)) * 0.65 + vn(vec2(born * 70.0, vU.y * 2.2 + 5.0)) * 0.35;   // ogni goccia porta con sé il suo segno
    float c = abs(dot(n, v)), rim = pow(1.0 - c, 2.0), s = pow(max(dot(n, normalize(l + v)), 0.0), 40.0), top = 0.5 + 0.5 * n.y; vec3 col = mix(uCol * mix(0.72, 0.62, uDark), mix(uCol, uTopC, 0.7), clamp(0.25 + 0.55 * k + 0.35 * top * (1.0 - rim), 0.0, 1.0));
    col += (0.9 * s + 0.30 * smoothstep(0.58, 0.82, k)) * mix(0.7, 1.0, uDark); gl_FragColor = vec4(col, mix(0.62 + 0.30 * rim + 0.4 * s + 0.12 * k, 1.0, uMetal));
  }`;
const JN = 72, JR = 10;
export function jet({ pts, tau, r, liq, t = 0 }) {
  if (!st.active || pts.length < 2) return;
  const g = cache.jet ??= (() => {
    const q = new THREE.BufferGeometry(), n = JN * (JR + 1), idx = [];
    for (const [k, s] of [['position', 3], ['normal', 3], ['uv', 2], ['aT', 1]]) q.setAttribute(k, new THREE.BufferAttribute(new Float32Array(n * s), s).setUsage(THREE.DynamicDrawUsage));
    for (let i = 0; i < JN - 1; i++) for (let j = 0; j < JR; j++) { const a = i * (JR + 1) + j, b = a + JR + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); }
    q.setIndex(idx); return q;
  })();
  const P = g.attributes.position.array, N = g.attributes.normal.array, U = g.attributes.uv.array, T = g.attributes.aT.array, m = Math.min(pts.length, JN);
  for (let i = 0; i < m; i++) {
    const p = pts[i], a = pts[Math.max(0, i - 1)], b = pts[Math.min(m - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / l, ny = (b[0] - a[0]) / l;
    for (let j = 0; j <= JR; j++) {
      const f = j / JR * Math.PI * 2, c = Math.cos(f), s = Math.sin(f), k = i * (JR + 1) + j;
      N[3 * k] = nx * c; N[3 * k + 1] = ny * c; N[3 * k + 2] = s; U[2 * k + 1] = f; T[k] = tau[i];
      P[3 * k] = p[0] + r[i] * nx * c; P[3 * k + 1] = p[1] + r[i] * ny * c; P[3 * k + 2] = (p[2] ?? 0) + r[i] * s;
    }
  }
  for (const k of ['position', 'normal', 'uv', 'aT']) g.attributes[k].needsUpdate = true;
  g.setDrawRange(0, (m - 1) * JR * 6);
  layer('jet', g, JET, 1.8, { ...base(liq), uT: calm() ? 0 : t }, { vert: VERTJ });
}

const PUDDLE = `
  uniform vec3 uEye, uC, uCol, uTopC; uniform float uS, uT, uAmp, uDark, uMetal; varying vec3 vW, vN; ${NOISE} ${ENV}
  void main() {
    vec2 p = (vW.xz - uC.xz) / uS; float r = length(p), edge = r + 0.16 * (vn(p * 2.3 + 4.0) - 0.5); if (edge > 1.0) discard;
    vec2 g = r > 1e-3 ? p / r * uAmp * 0.30 * cos(r * 26.0 - uT * 16.0) * exp(-2.2 * r) : vec2(0.0); vec3 n = normalize(vec3(-g.x, 1.0, -g.y)), d = normalize(vW - uEye);
    float w = env(reflect(d, n)) * (0.12 + 0.6 * pow(1.0 + dot(d, n), 3.0)) + 0.5 * max(g.x * -0.42 + g.y * 0.62, 0.0) * 2.0; vec3 col = mix(uCol * mix(0.8, 0.5, uDark), uTopC, clamp(w * 1.6, 0.0, 1.0));
    gl_FragColor = vec4(col, (0.42 + 0.4 * w + 0.3 * uMetal) * (1.0 - smoothstep(0.86, 1.0, edge)));
  }`;
export function puddle({ c, r, liq, t = 0, amp = 1 }) {
  if (!st.active || r <= 0) return;
  const m = layer('puddle', cache.floor ??= new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), PUDDLE, 1.3, { ...base(liq), uC: new THREE.Vector3(...c), uS: r, uT: calm() ? 0 : t, uAmp: calm() ? 0 : amp });
  m.position.set(c[0], c[1] + 0.005, c[2]); m.scale.set(2.2 * r, 1, 2.2 * r);
}
