// Superfici d'onda in 3D, sullo stesso motore di manim3d.js. Si chiamano dopo solidScene, a vista 3D attiva. Piano xy, quota lungo z.
//   rippleTank({ hx, hy, v, t, src, hz, fronts, step, dots, M })
//     vasca d'acqua 2hx × 2hy; src = [{ x, y, ux, uy, f, ph }] (al massimo 2: posizione a t = 0, velocità, frequenza, fase);
//     hz = metri di quota per unità di campo (ampliata, si dichiara sulla scena); fronts = linee di cresta nel colore di ogni sorgente;
//     step = passo dei quadretti sul fondo (0 = niente); dots = [[x, y, z, r]] galleggianti e punte che fanno ombra sull'acqua (al massimo 3).
//   phasorMap(chiave, mappa, x0, k)            fasori di regime in una texture, rifatta solo se cambia la chiave
//   lightField({ … map … })                    onda di regime sul banco: z = attacco · (C sin ωT − S cos ωT), a sinistra della parete l'onda piana
//   bandScreen({ key, x, yf, h, I, … })        schermo verticale con le frange: I = intensità lungo y (0…1)
//   softRibbon({ pts, w, y })                  ombra morbida di una corda sul piano d'appoggio (scene con y in alto)
// Il campo si calcola nello shader a ogni pixel, con la formula dell'esperimento: in JavaScript non passa nessun vertice. Le normali
// vengono dalle differenze dello stesso campo, quindi dove l'onda si annulla l'acqua è davvero piatta. Le onde più fitte di due pixel
// sfumano nella quota media invece di creare disegni falsi.
import * as THREE from '../../vendor/three/three.module.min.js';
import { kit3d } from './manim3d.js';

const { st, take } = kit3d;
const rgb = h => new THREE.Vector3(...[1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255));
const V4 = () => new THREE.Vector4(0, 0, 0, 0), cache = {};
const NX = 280, NY = 200;                       // maglia della superficie: serve solo alla sagoma, il dettaglio lo dà il pixel
const grid = () => cache.grid ??= new THREE.PlaneGeometry(2, 2, NX, NY);
const quad = () => cache.quad ??= new THREE.PlaneGeometry(1, 1);

function layer(key, geo, vert, frag, order, U, opt = {}) {
  const m = take('wave' + key, () => new THREE.Mesh(geo, new THREE.ShaderMaterial({ vertexShader: vert, fragmentShader: frag, side: THREE.DoubleSide, ...opt,
    uniforms: Object.fromEntries(Object.entries(U).map(([k, v]) => [k, { value: Array.isArray(v) ? v.map(q => q.clone()) : v?.clone?.() ?? v }])) })));
  m.geometry = geo; m.frustumCulled = false; m.renderOrder = order;
  for (const k in U) { const u = m.material.uniforms[k], v = U[k]; if (Array.isArray(v)) v.forEach((q, i) => u.value[i].copy(q)); else if (v?.copy && !v.isTexture) u.value.copy(v); else u.value = v; }
  return m;
}

/* ---------------- Vasca ondulatoria ---------------- */

// Contributo di una sorgente, come wave() dell'esperimento. a = (x, y, ux, uy) con la posizione ADESSO; b = (f, giri fatti a t, fase in giri, accesa).
// Il ritardo s = t − τ risolve |q + u s| = v s, con q dal punto di oggi della sorgente: è la stessa radice, ma senza differenze fra
// numeri enormi, che in singola precisione darebbero creste tremolanti. Restituisce (quota, giri di fase, istante di emissione, distanza).
const FIELD = `
  uniform vec4 uA[2], uB[2]; uniform float uV, uT;
  vec4 wave(int i, vec2 p) {
    vec4 a = i == 0 ? uA[0] : uA[1], b = i == 0 ? uB[0] : uB[1]; vec2 q = p - a.xy; float k = uV * uV - dot(a.zw, a.zw), m = dot(q, a.zw);
    float s = (m + sqrt(m * m + k * dot(q, q))) / k, tau = uT - s, r = uV * s, lam = uV / b.x, turns = b.y - b.x * s + b.z;
    float on = b.w * step(0.0, tau) * min(1.0, tau * b.x * 2.0);
    return vec4(on * sqrt(lam / (r + lam)) * sin(6.2831853 * fract(turns)), turns, tau, r);
  }`;
const TANK_V = `precision highp float; ${FIELD} uniform vec4 uBox; uniform vec2 uZ; varying vec3 vW;
  void main() {
    vec2 p = uBox.xy + position.xy * uBox.zw; vec3 w = vec3(p, uZ.x * uZ.y * (wave(0, p).x + wave(1, p).x));
    vW = w; gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
  }`;
const LOOK = `
  float room(vec3 r) { return 0.35 * smoothstep(-0.1, 0.9, r.y) + 0.9 * smoothstep(0.30, 0.36, r.x + 0.25 * r.y) * (1.0 - smoothstep(0.50, 0.58, r.x + 0.25 * r.y)) * step(0.0, r.z); }`;
const TANK_F = `precision highp float; ${FIELD} ${LOOK}
  uniform vec4 uBox, uDot[3]; uniform vec3 uEye, uLow, uMid, uTop, uC1, uC2; uniform vec2 uZ; uniform float uNorm, uFronts, uStep, uDark, uRim; varying vec3 vW;
  float calm(float turns) { return 1.0 - smoothstep(0.22, 0.5, fwidth(turns)); }
  void main() {
    vec2 p = vW.xy; vec4 a = wave(0, p), b = wave(1, p); float ka = calm(a.y), kb = calm(b.y), z = ka * a.x + kb * b.x;
    float e = max(length(fwidth(p)) * 0.7, uZ.x * 0.12);
    vec2 g = vec2(ka * (wave(0, p + vec2(e, 0)).x - wave(0, p - vec2(e, 0)).x) + kb * (wave(1, p + vec2(e, 0)).x - wave(1, p - vec2(e, 0)).x),
                  ka * (wave(0, p + vec2(0, e)).x - wave(0, p - vec2(0, e)).x) + kb * (wave(1, p + vec2(0, e)).x - wave(1, p - vec2(0, e)).x)) * uZ.x / (2.0 * e);
    g /= 1.0 + 0.45 * length(g);   // davanti a una sorgente veloce il pendio sarebbe verticale
    vec3 n = normalize(vec3(-g, 1.0)), v = normalize(uEye - vW), l = normalize(vec3(-0.62, 0.42, 0.70)), h = normalize(l + v);
    float q = clamp(z / uNorm, -1.0, 1.0) * (1.0 - 0.55 * uFronts);   // con i fronti accesi la tinta si calma e comandano le linee
    vec3 col = q > 0.0 ? mix(uMid, uTop, pow(q, 0.8)) : mix(uMid, uLow, pow(-q, 0.8));
    // Quadretti sul fondo, visti attraverso l'acqua: dritti dove è ferma, piegati dove c'è pendenza.
    if (uStep > 0.0) { vec2 c = (p - g * uRim * 0.9) / uStep, w = fwidth(c) * 0.9, d = abs(fract(c - 0.5) - 0.5); vec2 s = 1.0 - smoothstep(w * 0.4, w * 1.5, d); col = mix(col, mix(uLow * 0.75, uTop, uDark), 0.17 * max(s.x, s.y) * (1.0 - smoothstep(0.1, 0.35, max(w.x, w.y)))); }
    float dif = dot(n, l) / l.z; col *= 1.0 + 0.55 * (dif - 1.0);
    // Ombre di punte e galleggiante, e contatto con l'acqua.
    for (int i = 0; i < 3; i++) if (uDot[i].w > 0.0) {
      vec4 d = uDot[i]; float H = max(d.z - vW.z, 0.0), r = length(p - d.xy) / d.w, s = length(p - (d.xy - l.xy / l.z * (H + 0.6 * d.w))) / d.w;
      col *= (1.0 - 0.42 * (1.0 - smoothstep(0.5, 1.5, s))) * (1.0 - 0.30 * (1.0 - smoothstep(0.85, 1.7, r)));
    }
    float fr = 0.03 + 0.55 * pow(1.0 - max(dot(n, v), 0.0), 4.0); vec3 r = reflect(-v, n);
    col = mix(col, mix(uTop, vec3(1.0), 0.6), clamp(fr * room(vec3(r.x, r.z, r.y)) + 0.42 * pow(max(dot(n, h), 0.0), 90.0), 0.0, 0.8));
    // Fronti d'onda: dove la fase della sorgente è quella di una cresta (un quarto di giro).
    if (uFronts > 0.0) for (int i = 0; i < 2; i++) {
      vec4 q4 = i == 0 ? a : b; float on = i == 0 ? uB[0].w : uB[1].w, w = fwidth(q4.y), c = abs(fract(q4.y - 0.25 + 0.5) - 0.5);
      col = mix(col, i == 0 ? uC1 : uC2, uFronts * on * step(0.0, q4.z) * (i == 0 ? ka : kb) * (1.0 - smoothstep(w * 0.9, w * 1.9, c)) * max(0.25, 1.0 - q4.w / (2.6 * uBox.z)));
    }
    vec2 k = uBox.zw - abs(p - uBox.xy); col *= mix(0.62, 1.0, smoothstep(0.0, uRim * 1.1, min(k.x, k.y)));   // contatto con il bordo
    gl_FragColor = vec4(col, 1.0);
  }`;

export function rippleTank({ hx, hy, v, t, src, hz, norm = 1, fronts = 0, step = 0, dots = [], rim = 0.2 }) {
  if (!st.active) return;
  const A = [V4(), V4()], B = [V4(), V4()], D = [V4(), V4(), V4()];
  for (let i = 0; i < 2; i++) {
    const s = src[i]; if (!s) { A[i].set(0, 0, 0, 0); B[i].set(1, 0, 0, 0); continue; }
    const tt = Math.max(0, t); A[i].set(s.x + s.ux * tt, s.y + s.uy * tt, s.ux, s.uy); B[i].set(s.f, (s.f * t) % 1, s.ph / (2 * Math.PI), 1);
  }
  dots.slice(0, 3).forEach((d, i) => D[i].set(...d));
  const dark = st.dark, c = (d, l) => rgb(dark ? d : l);
  const lam = Math.min(...src.filter(Boolean).map(s => (v - Math.hypot(s.ux, s.uy)) / s.f)), cell = Math.max(hx / NX, hy / NY) * 2;
  const U = { uA: A, uB: B, uDot: D, uV: v, uT: t, uBox: new THREE.Vector4(0, 0, hx, hy), uZ: new THREE.Vector2(hz, Math.min(1, Math.max(0, (lam / cell - 2.5) / 3))), uEye: new THREE.Vector3(...st.camPos), uNorm: norm, uFronts: fronts, uStep: step, uDark: dark ? 1 : 0, uRim: rim,
    uLow: c('#062638', '#2f7f9c'), uMid: c('#1c6f8a', '#86c0cd'), uTop: c('#a6ecf6', '#f6fdfc'), uC1: rgb(st.M.vec.vel).lerp(c('#ffffff', '#0d3f55'), 0.55), uC2: rgb(st.M.vec.friction) };
  layer('tank', grid(), TANK_V, TANK_F, 0, U);
}

/* ---------------- Onda di regime da una mappa di fasori ---------------- */

// La mappa contiene C, S e la distanza dal punto più vicino delle aperture, su mezzo piano (la figura è simmetrica). Prima di metterli nella
// texture si toglie la fase k r dell'onda circolare: ciò che resta varia piano, quindi l'interpolazione è esatta anche con poche celle per λ.
const half = v => THREE.DataUtils.toHalfFloat(v);
function tex2(slot, key, W, H, format, fill) {
  let e = cache[slot];
  if (e?.key === key) return e.tex;
  if (!e || e.W !== W || e.H !== H) { e?.tex.dispose(); const n = format === THREE.RGBAFormat ? 4 : 1, tex = new THREE.DataTexture(new Uint16Array(W * H * n), W, H, format, THREE.HalfFloatType); tex.minFilter = tex.magFilter = THREE.LinearFilter; e = cache[slot] = { W, H, tex }; }
  fill(e.tex.image.data); e.key = key; e.tex.needsUpdate = true; return e.tex;
}
export const phasorMap = (key, { W, Hh, i0, h, Cs, Ss, R }, x0, k) => tex2('map', key, W, Hh, THREE.RGBAFormat, d => {
  for (let j = 0, q = 0; j < Hh; j++) for (let i = 0; i < W; i++, q++) {
    const n = i < i0 ? j * W + i0 : q, x = x0 + ((i < i0 ? i0 : i) + 0.5) * h, r = Math.hypot(x, (j + 0.5) * h), c = Math.cos(k * r), s = Math.sin(k * r), o = 4 * q;   // sotto la parete si ripete la prima colonna buona
    d[o] = half(Cs[n] * c + Ss[n] * s); d[o + 1] = half(Ss[n] * c - Cs[n] * s); d[o + 2] = half(R[n]);
  }
});

const PHASE = `
  uniform sampler2D uMap; uniform vec4 uGrid, uOnda; uniform vec3 uEnd; uniform float uT;
  float sm(float u) { u = clamp(u, 0.0, 1.0); return u * u * (3.0 - 2.0 * u); }
  // uGrid = (x iniziale, larghezza, altezza della mappa, —); uOnda = (k, giri fatti, f, V); uEnd = (fine dell'onda, mezza altezza, inizio)
  float field(vec2 p) {
    float y = abs(p.y), edge = 1.0 - sm((y - uEnd.y * 0.8) / (uEnd.y * 0.2)), w = 6.2831853 * uOnda.y; if (p.x > uEnd.x) return 0.0;
    if (p.x < 0.0) return edge * 0.6 * sm((p.x - uEnd.z) / 2.0) * sin(w - uOnda.x * p.x);
    vec4 m = texture2D(uMap, vec2((p.x - uGrid.x) / uGrid.y, y / uGrid.z)); float ta = uT - m.z / uOnda.w, a = w - uOnda.x * length(p);
    return edge * clamp(ta * uOnda.z * 0.7, 0.0, 1.0) * (m.x * sin(a) - m.y * cos(a));
  }`;
const LIGHT_V = `precision highp float; ${PHASE} uniform vec4 uBox; uniform vec2 uZ; varying vec3 vW;
  void main() { vec2 p = uBox.xy + position.xy * uBox.zw; vec3 w = vec3(p, uZ.x * uZ.y * field(p)); vW = w; gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0); }`;
const LIGHT_F = `precision highp float; ${PHASE}
  uniform vec4 uBox, uDot, uWall; uniform vec3 uEye, uBase, uCol; uniform vec2 uZ; uniform float uDark, uPan; varying vec3 vW;
  void main() {
    vec2 p = vW.xy; float z = field(p), e = max(length(fwidth(p)) * 0.6, 0.2 / uOnda.x);
    vec2 g = vec2(field(p + vec2(e, 0)) - field(p - vec2(e, 0)), field(p + vec2(0, e)) - field(p - vec2(0, e))) * uZ.x / (2.0 * e);
    if (abs(p.x) < 0.3 || abs(p.x - uEnd.x) < 2.0 * e) g = vec2(0.0);
    vec3 n = normalize(vec3(-g, 1.0)), v = normalize(uEye - vW), l = normalize(vec3(-0.62, 0.42, 0.70)), h = normalize(l + v);
    float q = pow(clamp(z * 1.25, 0.0, 1.0), 1.15); float low = clamp(-z, 0.0, 1.0);
    vec3 col = mix(uBase * (1.0 - 0.22 * low), uCol, 0.92 * q) * (1.0 + 0.50 * (dot(n, l) / l.z - 1.0));
    col += mix(vec3(1.0), uCol, 0.3) * (0.30 * pow(max(dot(n, h), 0.0), 60.0) * smoothstep(0.0, 0.2, abs(z)) + 0.22 * q * uDark);
    // Ombre di parete e schermo (la luce viene da sinistra, dietro) e del galleggiante.
    float s = 1.0;
    if (p.x > 0.0) { float u = p.x * l.z / -l.x, yw = p.y + p.x * l.y / -l.x, a = uWall.y, d = uWall.z, gap = d > 0.0 ? abs(abs(yw) - d * 0.5) - a * 0.5 : abs(yw) - a * 0.5; s *= 1.0 - 0.34 * smoothstep(-0.12, 0.12, gap) * (1.0 - smoothstep(uWall.x * 0.8, uWall.x * 1.1, u)); }
    if (uPan > 0.0 && p.x > uEnd.x) s *= 1.0 - 0.40 * (1.0 - smoothstep(uPan * 0.85, uPan * 1.1, (p.x - uEnd.x) * l.z / -l.x));
    if (uDot.w > 0.0) { float H = max(uDot.z - vW.z, 0.0); s *= 1.0 - 0.42 * (1.0 - smoothstep(0.5, 1.5, length(p - (uDot.xy - l.xy / l.z * (H + 0.6 * uDot.w))) / uDot.w)); }
    gl_FragColor = vec4(col * s, 1.0);
  }`;
// wall = [altezza, a, d (0 = una sola fenditura)]; pan = altezza dello schermo (0 = senza)
export function lightField({ x0, x1, yf, map, gridW, gridH, start, end, lam, V, T, hz, color, base, wall, pan = 0, dot = null }) {
  if (!st.active) return;
  const cell = Math.max((x1 - x0) / NX, 2 * yf / NY);
  layer('light', grid(), LIGHT_V, LIGHT_F, 0, { uMap: map, uGrid: new THREE.Vector4(start, gridW, gridH, 0), uOnda: new THREE.Vector4(2 * Math.PI / lam, (V / lam * T) % 1, V / lam, V), uEnd: new THREE.Vector3(end, yf, start), uT: T,
    uBox: new THREE.Vector4((x0 + x1) / 2, 0, (x1 - x0) / 2, yf), uZ: new THREE.Vector2(hz, Math.min(1, Math.max(0, (lam / cell - 2.5) / 3))), uEye: new THREE.Vector3(...st.camPos), uDark: st.dark ? 1 : 0,
    uBase: rgb(base), uCol: rgb(color), uWall: new THREE.Vector4(...wall, 0), uPan: pan, uDot: dot ? new THREE.Vector4(...dot) : V4() });
}

/* ---------------- Schermo con le frange ---------------- */

const BAND_V = `varying vec3 vW; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const BAND_F = `precision highp float; uniform sampler2D uI; uniform vec4 uP; uniform vec3 uCol, uBack; uniform vec2 uH; varying vec3 vW;
  float sm(float u) { u = clamp(u, 0.0, 1.0); return u * u * (3.0 - 2.0 * u); }
  void main() {   // uP = (L, mezza altezza, istante, V); uH = (altezza, f)
    float I = texture2D(uI, vec2(vW.y / uP.y * 0.5 + 0.5, 0.5)).r * sm((uP.z - length(vec2(uP.x, vW.y)) / uP.w) * uH.y * 0.35), q = pow(max(I, 0.0), 0.6);
    vec2 d = min(vec2(uP.y - abs(vW.y), uH.x - vW.z), vec2(vW.z + 1.0)); float in1 = smoothstep(0.10, 0.16, min(d.x, d.y));
    gl_FragColor = vec4(mix(uBack * 1.9, mix(uBack, uCol, q) + 0.10 * q, in1), 1.0);
  }`;
// La stessa intensità I(y) del grafico, letta da una texture; ogni punto si accende quando l'onda lo raggiunge.
export function bandScreen({ key, x, yf, h, I, T, V, f, color, gap = 0.01 }) {
  if (!st.active) return;
  const map = tex2('band', key, I.length, 1, THREE.RedFormat, d => { for (let i = 0; i < I.length; i++) d[i] = half(I[i]); });
  const m = layer('band', quad(), BAND_V, BAND_F, 0, { uI: map, uP: new THREE.Vector4(x, yf, T, V), uH: new THREE.Vector2(h, f), uCol: rgb(color), uBack: rgb('#101014') });
  m.matrixAutoUpdate = false; m.matrix.set(0, 0, 1, x - gap, 2 * yf, 0, 0, 0, 0, h, 0, h / 2, 0, 0, 0, 1); m.matrixWorldNeedsUpdate = true;
}

/* ---------------- Ombra di una corda sul piano d'appoggio ---------------- */

const RIB = 260;
const RIB_V = `attribute float aS; varying float vS; varying vec3 vW; void main() { vS = aS; vW = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`;
const RIB_F = `precision highp float; varying float vS; varying vec3 vW; uniform vec4 uRect; uniform float uA;
  void main() { vec2 k = min(vW.xz - uRect.xy, uRect.zw - vW.xz); if (min(k.x, k.y) < 0.0) discard; float s = 1.0 - vS * vS; gl_FragColor = vec4(0.0, 0.0, 0.0, uA * s * s); }`;
// pts = [[x, y]] della corda (z = 0); y = quota del piano; w = mezza larghezza sfumata; rect = [x0, z0, x1, z1] del piano; light = verso della luce
export function softRibbon({ pts, w, y, rect, light = [-0.42, 0.88, 0.62] }) {
  if (!st.active || pts.length < 2) return;
  const g = cache.rib ??= (() => {
    const q = new THREE.BufferGeometry(), idx = [], S = new Float32Array(RIB * 3);
    q.setAttribute('position', new THREE.BufferAttribute(new Float32Array(RIB * 9), 3).setUsage(THREE.DynamicDrawUsage));
    for (let i = 0; i < RIB; i++) { S[3 * i] = -1; S[3 * i + 2] = 1; if (i < RIB - 1) for (let j = 0; j < 2; j++) { const a = 3 * i + j; idx.push(a, a + 1, a + 3, a + 1, a + 4, a + 3); } }
    q.setAttribute('aS', new THREE.BufferAttribute(S, 1)); q.setIndex(idx); return q;
  })();
  const P = g.attributes.position.array, m = Math.min(RIB, pts.length), at = i => { const [x, h] = pts[i], H = (h - y) / light[1]; return [x - light[0] * H, -light[2] * H]; };
  for (let i = 0; i < m; i++) {
    const [a, b] = at(i), [c, d] = at(Math.max(0, i - 1)), [e, f] = at(Math.min(m - 1, i + 1)), l = Math.hypot(e - c, f - d) || 1;
    for (let j = 0; j < 3; j++) { const k = 9 * i + 3 * j, s = (j - 1) * w / l; P[k] = a - s * (f - d); P[k + 1] = y; P[k + 2] = b + s * (e - c); }
  }
  g.attributes.position.needsUpdate = true; g.setDrawRange(0, (m - 1) * 12);
  layer('rib', g, RIB_V, RIB_F, 1.2, { uRect: new THREE.Vector4(...rect), uA: st.dark ? 0.55 : 0.34 }, { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
}
