// Banco ottico in 3D: fasci di luce, vetro, lenti, specchi, sullo stesso motore di manim3d.js. Si chiamano dopo solidScene, a vista 3D attiva.
//   beams(list)                        raggi: gli stessi che ray() disegna in piano, raccolti in P.beams; { a, b, color, I, width, tip, grow, casing }.
//                                      Nastri rivolti a chi guarda, spessore in px, nel piano z = 0; stanno davanti a vetro e acqua e dietro agli
//                                      oggetti opachi. Un solo disegno per tutti (istanze), al massimo MAXB.
//   wires(list)                        linee sottili nello spazio: spigoli del vetro, profili, tacche; { a, b, color, width, alpha }
//   glassBox({ x0, x1, y0, y1, z, n, k })          blocco di vetro (z = mezza profondità, n = indice: più alto, più tinto)
//   glassHalf({ r, z, n }) · glassPrism({ pts, z, n })   semicilindro sopra il piano y = 0 · prisma dal profilo convesso pts
//   glassLens({ x, xl, xr, H, key, n })            lente tornita attorno all'asse ottico: xl(y), xr(y) = ascisse delle due facce; il profilo nel
//                                      piano dei raggi è ripassato, perché è lì che si legge la forma
//   mirrorCap({ xs, H, key })          specchio: xs(y) = profilo della faccia riflettente. La metà davanti è velata, così il piano dei raggi si vede
//   figure3({ x, h, color, alpha, r }) freccia piena dall'asse alla punta (oggetto o immagine) · eyeBall({ c, r, dir }) occhio che guarda verso dir
//   cradle({ x, R }) portalente · surround(n, scatola) mezzo che riempie la scena
//   shade3({ x, z, w, d, y, a })       ombra tinta e morbida del vetro sul piano d'appoggio
//   laser(src, dir, …), arcRail(…)     pezzi pieni per solidScene: la torcia e l'arco graduato su cui scorre
// Il vetro non deforma ciò che gli sta dietro: sposterebbe angoli e quote. Nessuna di queste forme entra nelle ombre di solidScene, quindi
// comparire, sparire o cambiare indice non ricompila niente.
import * as THREE from '../../vendor/three/three.module.min.js';
import { kit3d } from './manim3d.js';
import { mixHex } from './manim.js';
import { rayAlpha } from './rays.js';

const { st, take } = kit3d;
const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255), rgb = h => new THREE.Vector3(...hex(h));
const sat = v => Math.min(1, Math.max(0, v)), cache = {};

/* ---------------- Nastri: raggi e linee ---------------- */

const MAXB = 320;
const RIB_V = `attribute vec4 iA, iB, iC, iD; uniform vec2 uRes; varying vec2 vP; varying float vL; varying vec4 vC, vD; varying float vW;
  void main() {
    mat4 m = projectionMatrix * viewMatrix; vec4 a = m * vec4(iA.xyz, 1.0), b = m * vec4(iB.xyz, 1.0); vec2 h = uRes * 0.5, pa = a.xy / a.w * h, pb = b.xy / b.w * h, d = pb - pa;
    float L = length(d), e = iA.w * 0.5 + (iD.y > 0.0 ? 4.0 * iA.w : 2.5) + (iB.w >= 0.0 ? 6.0 : 0.0); d = L > 1e-4 ? d / L : vec2(1.0, 0.0);
    vec2 q = mix(pa, pb, position.x) + d * e * (position.x * 2.0 - 1.0) + vec2(-d.y, d.x) * e * position.y;
    vec4 c = mix(a, b, position.x); vP = vec2(position.x > 0.5 ? L + e : -e, e * position.y); vL = L; vC = iC; vD = vec4(iB.w, iD.xyz); vW = iA.w;
    gl_Position = vec4(q / h * c.w, c.z, c.w);
  }`;
const RIB_F = `precision highp float; uniform float uDark, uAA; varying vec2 vP; varying float vL, vW; varying vec4 vC, vD;
  void main() {   // vD = (punta in px, casing, alone, lato della punta)
    float d = length(vec2(vP.x - clamp(vP.x, 0.0, vL), vP.y)) - vW * 0.5;
    if (vD.z + vD.y < 0.5) { d = abs(vP.y) - vW * 0.5; if (vP.x < 0.0 || vP.x >= vL) discard; }   // linee sottili: capi netti, se no le giunte fanno i puntini
    if (vD.x >= 0.0) { float h = vD.w, x = vP.x - vD.x + h * 0.5, y = abs(vP.y); d = min(d, max(-x, dot(vec2(x - h, y), vec2(0.387, 0.922)))); }   // punta: triangolo lungo h, mezza base 0,42 h
    float core = 1.0 - smoothstep(-uAA, uAA, d), al = vC.a; vec3 c = vC.rgb;
    float hot = vD.z * uDark * (1.0 - smoothstep(0.0, vW * 0.42, abs(vP.y))) * step(0.0, vP.x) * step(vP.x, vL); c = mix(c, vec3(1.0), 0.62 * hot);
    float g = vD.z * exp(-pow(max(d, 0.0) / (vW * 1.15), 2.0) * 0.9); vec3 o = c * core; float a = core;
    if (vD.y > 0.0) { float k = (1.0 - smoothstep(1.2 - uAA, 1.2 + uAA, d)) * (1.0 - a); o += vec3(0.42, 0.40, 0.35) * k; a += k; }   // orlo della luce bianca sulla carta
    else { float k = g * (1.0 - a) * mix(0.20, 0.34, uDark); o += vC.rgb * k; a += k * mix(1.0, 0.25, uDark); }   // alone: luce che si somma nel tema scuro, velo di colore sulla carta
    gl_FragColor = vec4(o, a) * al;
  }`;
function ribbons(slot, list, order) {
  if (!st.active || !list.length) return;
  const m = take('opt' + slot, () => {
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    for (const k of ['iA', 'iB', 'iC', 'iD']) g.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(MAXB * 4), 4).setUsage(THREE.DynamicDrawUsage));
    return new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: RIB_V, fragmentShader: RIB_F, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { uRes: { value: new THREE.Vector2() }, uDark: { value: 1 }, uAA: { value: 0.6 } } }));
  });
  const A = m.geometry.attributes, n = Math.min(MAXB, list.length);
  for (let i = 0; i < n; i++) { const q = list[i]; A.iA.array.set(q.A, 4 * i); A.iB.array.set(q.B, 4 * i); A.iC.array.set(q.C, 4 * i); A.iD.array.set(q.D, 4 * i); }
  for (const k of ['iA', 'iB', 'iC', 'iD']) A[k].needsUpdate = true;
  m.geometry.instanceCount = n; m.frustumCulled = false; m.renderOrder = order;
  const u = m.material.uniforms; u.uRes.value.set(st.w, st.h); u.uDark.value = st.dark ? 1 : 0; u.uAA.value = 0.75 / st.dpr;
}
const px3 = p => { const { V, P } = st; return P.flat(...V.p(p[0], p[1], p[2] ?? 0)); };   // punto dello spazio → px
export function beams(list) {
  const out = [];
  for (const { a, b, color, I = 1, width = 3, tip = 0.55, grow = 1, casing = null, glow = true } of list) {
    const al = rayAlpha(I); if (al < 0.01 || grow <= 0.002) continue;
    const z = a[2] ?? 0, e = [a[0] + (b[0] - a[0]) * grow, a[1] + (b[1] - a[1]) * grow], w = width * (0.55 + 0.45 * al), [ax, ay] = px3(a), [bx, by] = px3(b), L = Math.hypot(bx - ax, by - ay), on = tip != null && grow >= tip && L * grow > 26;
    out.push({ A: [a[0], a[1], z, w], B: [e[0], e[1], b[2] ?? 0, on ? tip * L : -1], C: [...hex(color), al], D: [casing ? 1 : 0, glow ? 1 : 0, 6 + 2.2 * w, 0] });
  }
  ribbons('beam', out, 6);
}
let pend = [];
export const wires = list => { for (const { a, b, color, width = 1.3, alpha = 1 } of list) pend.push({ A: [...a, width], B: [...b, -1], C: [...hex(color), alpha], D: [0, 0, 0, 0] }); };
const path = (pts, o) => wires(pts.slice(1).map((b, i) => ({ a: pts[i], b, ...o })));
// Da chiamare una volta, dopo tutti i pezzi: disegna le linee raccolte e i raggi.
export function lightUp(P) { ribbons('wire', pend, 3); pend = []; beams(P.beams ?? []); P.beams = null; }

/* ---------------- Vetro ---------------- */

const VERT = `varying vec3 vW, vN; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vN = mat3(modelMatrix) * (normal / vec3(dot(modelMatrix[0].xyz, modelMatrix[0].xyz), dot(modelMatrix[1].xyz, modelMatrix[1].xyz), dot(modelMatrix[2].xyz, modelMatrix[2].xyz))); gl_Position = projectionMatrix * viewMatrix * w; }`;
// Una stanza semplice da riflettere: soffitto chiaro, finestra a due ante, pavimento scuro.
const ROOM = `float room(vec3 r) { float u = r.x / max(abs(r.z), 0.05), v = r.y / max(abs(r.z), 0.05), w = (smoothstep(-0.62, -0.58, u) * (1.0 - smoothstep(-0.42, -0.38, u)) + smoothstep(-0.34, -0.30, u) * (1.0 - smoothstep(-0.14, -0.10, u))) * smoothstep(0.10, 0.14, v) * (1.0 - smoothstep(0.62, 0.66, v)) * step(0.0, r.z);
    return 0.12 + 0.34 * smoothstep(-0.05, 0.8, r.y) + 0.9 * w; }`;
const GLASS_F = `precision highp float; uniform vec3 uEye, uCol; uniform float uK, uDark, uFront, uA; varying vec3 vW, vN; ${ROOM}
  void main() {
    vec3 n = normalize(vN), v = normalize(uEye - vW); if (uFront < 0.5) n = -n; float c = abs(dot(n, v)), f = pow(1.0 - c, 3.0), r = room(reflect(-v, n)), s = pow(max(dot(n, normalize(normalize(vec3(-0.42, 0.88, 0.62)) + v)), 0.0), 60.0);
    float a = uK * (uFront > 0.5 ? 0.62 : 0.38) + 0.30 * f; vec3 col = uCol * mix(mix(0.92, 1.06, 0.5 + 0.5 * n.y), mix(0.60, 1.0, 0.5 + 0.5 * n.y), uDark);
    float w = uFront * ((0.05 + 0.55 * f) * r + 0.5 * s) * mix(0.85, 0.75, uDark), b = 1.0 - (1.0 - a) * (1.0 - w); col = mix(col, vec3(1.0), w / max(b, 1e-3));
    gl_FragColor = vec4(col, min(b, 0.85) * uA);
  }`;
const tint = n => mixHex(st.dark ? '#5fb0d6' : '#3f8db3', st.dark ? '#cfe2f5' : '#8ca6bf', sat((n - 1.7) / 0.7));   // il diamante è quasi incolore, ma più brillante
const dense = n => 0.10 + 0.20 * sat((n - 1) / 1.5);                                                                // più alto l'indice, più carico il blocco
const fadeIn = n => sat((n - 1) / 0.06);                                                                            // n → 1: il vetro svanisce davvero
function glass(slot, geo, n, { k = dense(n), alpha = fadeIn(n), order = 2 } = {}) {
  const out = [];
  for (const front of [0, 1]) {
    const m = take('opt' + slot + front, () => new THREE.Mesh(geo, new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: GLASS_F, transparent: true, depthWrite: false, side: front ? THREE.FrontSide : THREE.BackSide,
      uniforms: { uEye: { value: new THREE.Vector3() }, uCol: { value: new THREE.Vector3() }, uK: { value: 0.2 }, uDark: { value: 1 }, uFront: { value: front }, uA: { value: 1 } } }))), u = m.material.uniforms;
    m.geometry = geo; m.frustumCulled = false; m.renderOrder = order + 0.4 * front; u.uEye.value.set(...st.camPos); u.uCol.value.copy(rgb(tint(n))); u.uK.value = k; u.uDark.value = st.dark ? 1 : 0; u.uA.value = alpha; out.push(m);
  }
  return out;
}
const edgeCol = () => (st.dark ? '#d5ecf6' : '#2f5f78');
// Solido dal profilo convesso (antiorario) nel piano xy, fra z = −1 e 1. nor = normali per vertice sulle pareti curve (null: spigolo vivo).
function extrudeGeo(pts, nor) {
  const P = [], N = [], idx = [], n = pts.length;
  for (const z of [1, -1]) { const o = P.length / 3; for (const [x, y] of pts) { P.push(x, y, z); N.push(0, 0, z); } for (let i = 1; i < n - 1; i++) z > 0 ? idx.push(o, o + i, o + i + 1) : idx.push(o, o + i + 1, o + i); }
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, a = pts[i], b = pts[j], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, f = [(b[1] - a[1]) / l, -(b[0] - a[0]) / l], o = P.length / 3, s = nor && nor[i] && nor[j];
    for (const [p, q] of [[a, s ? nor[i] : f], [b, s ? nor[j] : f]]) for (const z of [1, -1]) { P.push(p[0], p[1], z); N.push(q[0], q[1], 0); }
    idx.push(o, o + 1, o + 3, o, o + 3, o + 2);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setIndex(idx); return g;
}
const slot = (name, key, make) => { const c = cache[name]; if (c?.key === key) return c.geo; c?.geo.dispose(); return (cache[name] = { key, geo: make() }).geo; };

export function glassBox({ x0, x1, y0, y1, z, n, k, edge = 0.6, order, alpha = fadeIn(n) }) {
  if (!st.active || alpha <= 0) return;
  const g = cache.box ??= extrudeGeo([[-1, -1], [1, -1], [1, 1], [-1, 1]]);
  for (const m of glass('box', g, n, { k, order, alpha })) { m.position.set((x0 + x1) / 2, (y0 + y1) / 2, 0); m.scale.set((x1 - x0) / 2, (y1 - y0) / 2, z); }
  frame([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], z, edge * alpha);
}
function frame(pts, z, a, corner = () => true) {
  const c = edgeCol(), q = [...pts, pts[0]];
  for (const s of [-1, 1]) path(q.map(p => [...p, s * z]), { color: c, alpha: a * (s > 0 ? 1 : 0.45) });
  wires(pts.filter((p, i) => corner(i)).map(p => ({ a: [...p, -z], b: [...p, z], color: c, alpha: a * 0.75 })));
}
export function glassHalf({ r, z, n }) {
  const alpha = fadeIn(n); if (!st.active || alpha <= 0) return;
  const M = 64, arc = Array.from({ length: M + 1 }, (_, i) => [Math.cos(Math.PI * i / M), Math.sin(Math.PI * i / M)]), g = cache.half ??= extrudeGeo(arc, arc);
  for (const m of glass('half', g, n, { alpha, order: 2.1 })) { m.position.set(0, 0, 0); m.scale.set(r, r, z); }
  frame(arc.map(([a, b]) => [a * r, b * r]), z, 0.75 * alpha, i => i === 0 || i === M);
}
export function glassPrism({ pts, z, n }) {
  const alpha = fadeIn(n); if (!st.active || alpha <= 0) return;
  const ccw = pts.reduce((s, a, i) => { const b = pts[(i + 1) % pts.length]; return s + a[0] * b[1] - a[1] * b[0]; }, 0) > 0 ? pts : [...pts].reverse();
  const g = slot('prism', ccw.flat().map(v => v.toFixed(4)).join(), () => extrudeGeo(ccw));
  for (const m of glass('prism', g, n, { alpha })) { m.position.set(0, 0, 0); m.scale.set(1, 1, z); }
  frame(ccw, z, 0.85 * alpha);
}

/* ---------------- Lenti e specchi: superfici di rivoluzione attorno all'asse x ---------------- */

const NR = 22, NA = 72;
const turn = (name, key, H, faces) => slot(name, key, () => {
  const P = [], N = [], idx = [];
  for (const { f, side, rim } of faces) {
    const o = P.length / 3, rows = rim ? 1 : NR;
    for (let i = 0; i <= rows; i++) for (let j = 0; j <= NA; j++) {
      const t = 2 * Math.PI * j / NA, c = Math.cos(t), s = Math.sin(t), y = rim ? H : H * i / NR, e = H * 1e-3, g = rim ? 0 : (f(Math.min(H, y + e)) - f(Math.max(0, y - e))) / (Math.min(H, y + e) - Math.max(0, y - e)), l = Math.hypot(1, g);
      P.push(rim ? rim[i](H) : f(y), y * c, y * s); rim ? N.push(0, c, s) : N.push(side / l, -side * g * c / l, -side * g * s / l);
    }
    for (let i = 0; i < rows; i++) for (let j = 0; j < NA; j++) { const a = o + i * (NA + 1) + j, b = a + NA + 1; (rim ? 1 : side) > 0 ? idx.push(a, b, b + 1, a, b + 1, a + 1) : idx.push(a, b + 1, b, a, a + 1, b + 1); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setIndex(idx); return g;
});
const ring = (x, R, o) => path(Array.from({ length: 49 }, (_, i) => { const t = 2 * Math.PI * i / 48; return [x, R * Math.cos(t), R * Math.sin(t)]; }), o);
export function glassLens({ x, xl, xr, H, key, n = 1.52, id = 0, grow = 1, alpha = 1 }) {
  if (!st.active || grow <= 0.02 || alpha <= 0) return;
  const g = turn('lens' + id, key, H, [{ f: xl, side: -1 }, { f: xr, side: 1 }, { rim: [xl, xr] }]), c = edgeCol();
  for (const m of glass('lens', g, n, { k: 0.13 + 0.10 * sat((n - 1) / 1.2), alpha })) { m.position.set(x, 0, 0); m.scale.set(1, grow, grow); }
  for (const f of [xl, xr]) ring(x + f(H), H * grow, { color: c, alpha: 0.55 * alpha, width: 1.2 });
  // Profilo nel piano dei raggi
  const L = [], R = []; for (let j = -20; j <= 20; j++) { const y = H * j / 20; L.push([x + xl(Math.abs(y)), y * grow, 0]); R.unshift([x + xr(Math.abs(y)), y * grow, 0]); }
  path([...L, ...R, L[0]], { color: c, width: 1.9, alpha: 0.95 * alpha });
}

const MIR_F = `precision highp float; uniform vec3 uEye; uniform float uDark, uHalf, uBack; varying vec3 vW, vN; ${ROOM}
  void main() {
    if (uHalf > 0.0 ? vW.z < 0.0 : vW.z > 0.0) discard;
    vec3 n = normalize(vN), v = normalize(uEye - vW); if (dot(n, v) < 0.0) n = -n; vec3 r = reflect(-v, n); float f = pow(1.0 - abs(dot(n, v)), 3.0);
    vec3 c = uBack > 0.5 ? mix(vec3(0.62, 0.58, 0.50), vec3(0.25, 0.27, 0.32), uDark) * (0.6 + 0.5 * max(dot(n, normalize(vec3(-0.42, 0.88, 0.62))), 0.0))
      : mix(mix(vec3(0.42, 0.47, 0.53), vec3(0.93, 0.96, 0.98), smoothstep(-0.55, 0.75, r.y)), vec3(1.0), 0.75 * smoothstep(0.5, 1.0, room(r))) * mix(1.0, 0.82, uDark);
    float a = uHalf > 0.0 ? 0.10 + 0.30 * f : 1.0; gl_FragColor = vec4(c, a);
  }`;
export function mirrorCap({ xs, H, key, t = 0.005 }) {
  if (!st.active) return;
  const back = y => xs(y) + t, face = turn('cap', key, H, [{ f: xs, side: -1 }]), rear = turn('capB', key, H, [{ f: back, side: 1 }, { rim: [xs, back] }]);
  for (const half of [0, 1]) for (const b of [0, 1]) {
    const m = take(`optMir${half}${b}`, () => new THREE.Mesh(face, new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: MIR_F, side: THREE.DoubleSide, transparent: !!half, depthWrite: !half, uniforms: { uEye: { value: new THREE.Vector3() }, uDark: { value: 1 }, uHalf: { value: half }, uBack: { value: b } } })));
    m.geometry = b ? rear : face; m.frustumCulled = false; m.renderOrder = half ? 2 + 0.1 * b : 0; m.material.uniforms.uEye.value.set(...st.camPos); m.material.uniforms.uDark.value = st.dark ? 1 : 0;
  }
  const L = [], c = edgeCol(); for (let j = -24; j <= 24; j++) { const y = H * j / 24; L.push([xs(Math.abs(y)), y, 0.0004]); }
  path(L, { color: st.dark ? '#ffffff' : '#1f3f50', width: 3 }); path([L[0], ...L.map(([x, y, z]) => [x + t, y, z]), L[L.length - 1]], { color: c, width: 1.2, alpha: 0.7 });
  ring(xs(H) - 0.0006, H * 1.006, { color: c, alpha: 0.6, width: 1.2 });   // appena fuori dal bordo opaco, se no si tratteggia
}

/* ---------------- Oggetto, immagine, occhio, ombra ---------------- */

const FIG_F = `precision highp float; uniform vec3 uEye, uCol; uniform float uDark, uA; varying vec3 vW, vN;
  void main() { vec3 n = normalize(vN), v = normalize(uEye - vW), l = normalize(vec3(-0.42, 0.88, 0.62)); float d = max(dot(n, l), 0.0), s = pow(max(dot(n, normalize(l + v)), 0.0), 34.0);
    gl_FragColor = vec4(uCol * (mix(0.66, 0.55, uDark) + 0.24 * (0.5 + 0.5 * n.y) + mix(0.28, 0.45, uDark) * d) + 0.28 * s, uA); }`;
function solidPart(name, geo, color, alpha, frag = FIG_F, extra = {}) {
  const m = take('opt' + name, () => new THREE.Mesh(geo, new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: frag, transparent: true, uniforms: { uEye: { value: new THREE.Vector3() }, uCol: { value: new THREE.Vector3() }, uDark: { value: 1 }, uA: { value: 1 }, ...Object.fromEntries(Object.entries(extra).map(([k, v]) => [k, { value: v.clone() }])) } }))), u = m.material.uniforms;
  u.uEye.value.set(...st.camPos); u.uCol.value.copy(rgb(color)); u.uDark.value = st.dark ? 1 : 0; u.uA.value = alpha; m.material.depthWrite = alpha > 0.95; m.renderOrder = alpha > 0.95 ? 0.5 : 4; m.frustumCulled = false;
  for (const k in extra) u[k].value.copy(extra[k]);
  return m;
}
export function figure3({ x, h, color, alpha = 1, r = 0.0035 }) {
  const H = Math.abs(h); if (!st.active || H < 1e-4 || alpha <= 0.01) return;
  const s = Math.sign(h), t = Math.min(H * 0.45, r * 6), w = Math.min(r, t * 0.3), rod = solidPart('rod', cache.rod ??= new THREE.CylinderGeometry(1, 1, 1, 24), color, alpha), tip = solidPart('cone', cache.cone ??= new THREE.ConeGeometry(1, 1, 32), color, alpha);
  rod.position.set(x, s * (H - t) / 2, 0); rod.scale.set(w, H - t, w); tip.position.set(x, s * (H - t / 2), 0); tip.scale.set(w * 2.7, t, w * 2.7); tip.rotation.set(s < 0 ? Math.PI : 0, 0, 0);
}
// Portalente: una culla sotto il bordo, così il piano dei raggi resta libero.
export function cradle({ x, R, r = 0.0042, grow = 1 }) {
  if (!st.active || grow < 0.02) return;
  const m = solidPart('cradle', cache.cradle ??= (() => { const g = new THREE.TorusGeometry(1, 0.036, 14, 48, 2.3); g.rotateZ(-Math.PI / 2 - 1.15); g.rotateY(Math.PI / 2); return g; })(), st.dark ? '#7b8396' : '#a89f8d', 1);
  m.position.set(x, 0, 0); m.scale.set(r / 0.036, R + r, R + r);
}
// Mezzo che riempie tutta la scena: una grande vasca velata.
export const surround = (n, b) => { if (n > 1) glassBox({ ...b, n, k: 0.05 + 0.10 * sat((n - 1) / 1.5), edge: 0.3, order: 1.7 }); };
const EYE_F = `precision highp float; uniform vec3 uEye, uCol, uDir; uniform float uDark, uA; varying vec3 vW, vN; ${ROOM}
  void main() { vec3 n = normalize(vN), v = normalize(uEye - vW), l = normalize(vec3(-0.42, 0.88, 0.62)); float a = acos(clamp(dot(n, uDir), -1.0, 1.0)), w = fwidth(a) + 0.01;
    vec3 c = mix(vec3(0.94, 0.93, 0.90), vec3(0.90, 0.72, 0.66), smoothstep(1.3, 2.6, a)); float g = a / 0.66;
    c = mix(mix(uCol * 1.15, uCol * 0.45, smoothstep(0.55, 1.0, g)), c, smoothstep(0.66 - w, 0.66 + w, a)); c = mix(vec3(0.03), c, smoothstep(0.30 - w, 0.30 + w, a));
    float d = max(dot(n, l), 0.0), s = pow(max(dot(n, normalize(l + v)), 0.0), 90.0); gl_FragColor = vec4(c * (0.55 + 0.20 * (0.5 + 0.5 * n.y) + 0.30 * d) + 0.75 * s, 1.0); }`;
export function eyeBall({ c, r, dir, color = '#3f8fd0' }) {
  if (!st.active) return;
  const m = solidPart('eye', cache.ball ??= new THREE.SphereGeometry(1, 48, 32), color, 1, EYE_F, { uDir: new THREE.Vector3(...dir).normalize() }); m.position.set(c[0], c[1], c[2] ?? 0); m.scale.setScalar(r);
}
const SHADE_F = `precision highp float; uniform vec3 uCol; uniform vec4 uR; uniform float uSoft, uA; varying vec3 vW, vN;
  void main() { vec2 q = abs(vW.xz - uR.xy) - uR.zw; float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0), k = 1.0 - smoothstep(-uSoft, uSoft, d), rim = exp(-pow((d + uSoft * 0.7) / (uSoft * 0.5), 2.0)); gl_FragColor = vec4(mix(uCol, vec3(1.0), 0.25 * rim), uA * k * (1.0 - 0.35 * rim)); }`;
export function shade3({ x, z = 0, w, d, y, a = 0.3, soft = 0.02, n = 1.52 }) {
  a *= fadeIn(n); if (!st.active || a <= 0.003) return;
  const m = take('optShade', () => new THREE.Mesh(cache.flat ??= new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: SHADE_F, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, uniforms: { uCol: { value: new THREE.Vector3() }, uR: { value: new THREE.Vector4() }, uSoft: { value: 0.02 }, uA: { value: 0.3 } } }))), u = m.material.uniforms;
  m.position.set(x, y, z); m.scale.set(w / 2 + 2 * soft, 1, d / 2 + 2 * soft); m.renderOrder = 1.2; m.frustumCulled = false;
  u.uCol.value.copy(rgb(st.dark ? '#06131b' : '#52707c')); u.uR.value.set(x, z, w / 2, d / 2); u.uSoft.value = soft; u.uA.value = a;
}

/* ---------------- Pezzi pieni per solidScene ---------------- */

// Torcia laser con la bocca in src, rivolta verso dir (versore nel piano). len, r in metri.
export const laser = (src, dir, len = 0.05, r = 0.0085) => {
  const at = k => [src[0] - dir[0] * k, src[1] - dir[1] * k, 0];
  return [{ a: at(len), b: at(len * 0.2), r, color: st.dark ? '#59627a' : '#5d6675' }, { a: at(len * 0.22), b: at(0), r: r * 0.62, color: 'yellow' }];
};
// Arco graduato dietro il piano dei raggi: centro o, raggio R, da a0 ad a1 (radianti); una tacca ogni 10°, più lunga ogni 30°. ticks[i] cresce da a0.
export function arcRail(o, R, a0, a1, z, w = 0.012) {
  const at = (r, a) => [r * Math.cos(a), r * Math.sin(a)], M = 40, pts = [], c = st.dark ? '#eef3f7' : '#3b3a36';
  const pad = 0.03, s = Math.sign(a1 - a0), b0 = a0 - s * pad, b1 = a1 + s * pad;
  for (let i = 0; i <= M; i++) pts.push(at(R + w / 2, b0 + (b1 - b0) * i / M)); for (let i = M; i >= 0; i--) pts.push(at(R - w / 2, b0 + (b1 - b0) * i / M));
  if (s < 0) pts.reverse();
  for (let k = 0; k <= 9; k++) { const a = a0 + (a1 - a0) * k / 9, l = k % 3 ? 0.35 : 0.7, p = at(R - w / 2, a), q = at(R - w / 2 + w * l, a); wires([{ a: [o[0] + p[0], o[1] + p[1], z + 0.0032], b: [o[0] + q[0], o[1] + q[1], z + 0.0032], color: c, width: k % 3 ? 1 : 1.5, alpha: 0.85 }]); }
  return { pts, d: 0.006, bevel: 0.001, c: [o[0], o[1], z], color: 'solid' };
}
