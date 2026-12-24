// Griglia tridimensionale dello spazio risucchiata nelle masse (Vista 3D di «Campo gravitazionale»).
//
// I nodi sono particelle di prova lasciate da ferme, che cadono nel campo newtoniano di tutte le masse per un tempo τ:
// la deformazione non è disegnata, si calcola (x'' = g, salto della rana nel vertex shader). Al primo ordine u = ½ g τ², e la
// cella si deforma col tensore di marea ½ τ² T: accanto a una massa +2GM/r³ verso di lei, −GM/r³ su ciascun lato, traccia nulla.
// Il flusso non ricomincia mai (scelta dell'utente, 2026-12-24): la griglia è fatta di gusci, fogli quadrettati chiusi a scatola attorno
// alle masse. Ognuno parte da fermo oltre i bordi dell'inquadratura, uno ogni T, e cade fino a essere inghiottito; quando il primo è
// arrivato gli altri sono già in viaggio. Dopo un T ogni guscio sta dove stava il precedente: il moto è periodico senza alcuna giunta.
//
// Sul fondo scuro le linee sono opache, con un alone del colore di fondo che stacca quella davanti da quella dietro; svanire è assottigliarsi
// verso il fondo, quindi non serve ordinare trasparenze. Alla fine si pulisce la profondità: masse, massa di prova e frecce
// restano sempre davanti.
import * as THREE from '../../vendor/three/three.module.min.js';
import { kit3d } from './manim3d.js';
import { NEAR_GLSL, B_C } from './blackhole.js';

const { st, take, srgbArr } = kit3d;
const LINES = 3, SEG = 36;  // linee per verso e tratti per linea su ogni faccia di un guscio
const SHELLS = 13;          // gusci in viaggio insieme: coprono tutta la caduta, spigoli compresi
const CUBE_AT = 0.38;       // quando il centro delle facce è a CUBE_AT·R il guscio è un cubo esatto, con linee dritte
const PITCH_AT = 0.65;      // a PITCH_AT·R i gusci distano tra loro quanto una maglia
const CUBE_EVERY = 4;       // un cubetto ogni quattro gusci
const SLOW = 0.35;          // la caduta si guarda al rallentatore
const MAX_RATE = 2;         // gusci al secondo, al più: oltre, il moto non si seguirebbe

const FLOW = `
  uniform vec4 uM[3];
  uniform vec3 uRad, uC;
  uniform int uN;
  uniform float uR;
  vec4 massAt(int i) { return i == 0 ? uM[0] : (i == 1 ? uM[1] : uM[2]); }
  float radAt(int i) { return i == 0 ? uRad.x : (i == 1 ? uRad.y : uRad.z); }
  vec2 near(vec3 x) {                       // distanza dalla massa più vicina e suo raggio
    vec2 q = vec2(1e6, 1.0);
    for (int i = 0; i < 3; i++) { if (i >= uN) break; float d = length(x - massAt(i).xyz); if (d < q.x) q = vec2(d, radAt(i)); }
    return q;
  }
  vec3 field(vec3 x) {
    vec3 g = vec3(0.0);
    for (int i = 0; i < 3; i++) { if (i >= uN) break; vec4 m = massAt(i); vec3 d = m.xyz - x; float r2 = dot(d, d) + 1e-3; g += m.w * d / (r2 * sqrt(r2)); }
    return g;
  }
  // Particella lasciata da ferma in x, dopo un tempo t: x'' = g(x), salto della rana con passi corti vicino alle masse.
  vec3 fallV;                               // velocità d'arrivo
  vec3 release(vec3 x, float t) {
    vec3 v = vec3(0.0), g = field(x);
    for (int s = 0; s < 36; s++) {
      vec2 q = near(x);
      if (t <= 0.0 || q.x < 0.5 * q.y) break;
      float h = min(t, 0.25 * min(sqrt(q.x / max(length(g), 1e-6)), q.x / max(length(v), 1e-6)));
      v += 0.5 * h * g; x += h * v; g = field(x); v += 0.5 * h * g;
      t -= h;
    }
    fallV = v;
    return x;
  }
`;

// Attorno alle scritte (rettangoli in px) griglia e cubo si fanno da parte.
const CALM = `
  uniform vec2 uRes;
  uniform vec4 uQuiet[7];
  float calm(vec4 c) {
    vec2 sp = (vec2(0.5, -0.5) * c.xy / c.w + 0.5) * uRes;
    float a = 1.0;
    for (int i = 0; i < 7; i++) a *= mix(0.12, 1.0, smoothstep(0.0, 26.0, length(max(abs(sp - uQuiet[i].xy) - uQuiet[i].zw, 0.0))));
    return a;
  }
`;

const TURN = (() => {      // attorno a z, poi attorno a x (gradi)
  const a = 27 * Math.PI / 180, b = 16 * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
  return [ca, sa * cb, sa * sb, -sa, ca * cb, ca * sb, 0, -sb, cb].map(v => v.toFixed(6)).join(', ');
})();
const VERT = `
  ${FLOW}
  ${CALM}
  uniform float uL, uT, uTau, uRef, uPhase, uW, uD, uGlo, uGhi, uAlpha, uAge, uBack, uTintK, uDark;
  uniform int uCube;
  uniform vec3 uRamp[15];
  uniform vec3 uTint, uBg;
  uniform vec2 uProbe;

  uniform vec4 uHole;                        // centro e raggio di Schwarzschild (w = 0: nessun buco nero)
  ${NEAR_GLSL}
  // Ciò che sta dietro il buco nero si vede spostato in fuori: b − (D_ls/D_s)·D_l·α(b) = s, col punto dietro a distanza D_ls.
  vec4 lensed(vec4 v) {
    vec4 h = modelViewMatrix * vec4(uHole.xyz, 1.0);
    float dls = h.z - v.z;
    if (uHole.w <= 0.0 || dls <= 0.0) return v;
    float Dl = -h.z / uHole.w, d = dls / uHole.w, k = d * Dl / (Dl + d);
    vec2 off = (v.xy * (h.z / v.z) - h.xy) / uHole.w;
    float s = max(length(off), 1e-4), lo = ${(B_C * 1.0002).toFixed(5)}, hi = max(s, lo) + sqrt(2.0 * k) + 3.0;
    for (int i = 0; i < 12; i++) { float m = 0.5 * (lo + hi); if (m - k * bend(m) > s) hi = m; else lo = m; }
    v.xy += off / s * (0.5 * (lo + hi) - s) * uHole.w * (v.z / h.z);
    return v;
  }

  // Tempo di caduta da ferma, da L fino a x·L, in unità di √(L³/2GM).
  float drop(float x) { x = clamp(x, 0.0, 1.0); return acos(sqrt(x)) + sqrt(x * (1.0 - x)); }
  // Tutti partono dalla sfera di raggio L, gli spigoli un po' dopo: così a CUBE_AT·R il guscio è un cubo.
  float late(vec3 d) { d = abs(normalize(d)); return (drop(uRef) - drop(uRef / max(d.x, max(d.y, d.z)))) * uTau; }
  // La griglia è girata di sbieco: di fronte alla camera di partenza gli spigoli dei gusci si impilerebbero in un palo.
  const mat3 TURN = mat3(${TURN});
  attribute vec3 aT;
  attribute float aI;                        // posto del guscio nella fila (0 è l'ultimo partito); nei fili della caduta −1 − r/L
  attribute float aP;                        // lato del nastro (−1, 1)
  varying float vSide, vA, vW, vHalo;
  varying vec3 vCol;
  varying vec2 vN;
  vec3 rampAt(float t, int o) {
    t = clamp(t, 0.0, 1.0) * 4.0;
    int k = int(min(floor(t), 3.0));
    return mix(uRamp[o + k], uRamp[o + k + 1], t - float(k));
  }
  void main() {
    vec3 p, q;
    float a = uAlpha;
    vec3 x = uCube == 1 ? position : uC + TURN * normalize(position) * uL, y = uCube == 1 ? position + 0.01 * uR * aT : uC + TURN * normalize(position + 0.01 * aT) * uL;
    float age = uAge, ageQ = uAge;
    if (uCube == 0) { age += (aI + uPhase) * uT; ageQ = max(0.0, age - late(position + 0.01 * aT)); age = max(0.0, age - late(position)); }
    bool strand = aI < -0.5;
    if (strand) { age = drop(-1.0 - aI) * uTau; ageQ = age; a *= age < uAge ? 0.0 : 0.72; }
    // Un vertice svanito resta comunque al suo posto: spostarlo altrove tirerebbe schegge visibili dal vertice accanto.
    vSide = aP; vA = 0.0; vW = 0.5; vHalo = 0.0; vCol = uBg; vN = vec2(0.0, 1.0);
    p = release(x, age); vec3 vel = fallV; q = strand ? p + vel * (0.01 * uR / max(length(vel), 1e-6)) : release(y, ageQ);
    vec2 nr = near(p);
    float rn = max(nr.y, 0.03 * uR), rc = length(p - uC);
    a *= 1.0 - smoothstep(0.74, 0.96, rc / length(x - uC));                    // nasce invisibile, oltre i bordi
    if (uN > 1) a *= 1.0 - smoothstep(-0.25, 0.35, dot(vel, p - uC) / max(1e-6, length(vel) * rc));   // chi manca le masse e riesce dall'altra parte svanisce
    if (uCube == 0) a *= smoothstep(0.6 * rn, 1.7 * rn, nr.x);
    vec4 v0 = lensed(modelViewMatrix * vec4(p, 1.0)), v1 = lensed(modelViewMatrix * vec4(q, 1.0)), vc = modelViewMatrix * vec4(uC, 1.0);
    vec4 c0 = projectionMatrix * v0, c1 = projectionMatrix * v1;
    vec2 d = (c1.xy / c1.w - c0.xy / c0.w) * uRes;
    float l = length(d);
    d = l > 1e-5 ? d / l : vec2(1.0, 0.0);
    vec2 nn = vec2(-d.y, d.x);
    float gt = log(max(length(field(p)), 1e-6) / uGlo) / log(uGhi / uGlo);
    vCol = rampAt(gt, 0);
    if (uN > 1) {                 // tinta della massa che attira di più
      vec3 sum = vec3(0.0); float tot = 0.0;
      for (int i = 0; i < 3; i++) { if (i >= uN) break; vec3 d = massAt(i).xyz - p; float w = massAt(i).w / (dot(d, d) + 1e-3); w = w * w * w; sum += w * rampAt(gt, 5 * i); tot += w; }
      vCol = sum / tot;
    }
    // La griglia è lo sfondo: tinta spenta, che si accende un po' solo vicino alle masse, dove la deformazione racconta qualcosa.
    float hot = 1.0 - smoothstep(0.06, 0.46, nr.x / uR);
    vCol = mix(dot(vCol, vec3(0.30, 0.55, 0.15)) * vec3(0.97, 1.0, 1.06), vCol, (uN > 1 ? 0.62 : 0.30) + 0.22 * hot);
    vCol = mix(vCol, uTint, uTintK);
    a *= smoothstep(0.30, 0.62, -v0.z / uD);                                    // vicino all'obiettivo si toglie di mezzo
    float halo = 1.5;
    if (uCube == 0) {
      // Nitide davanti, tenui sul fondo del volume; attorno alle scritte la griglia si fa da parte.
      // Su carta niente alone (vedi ink): la profondità la danno tinta e spessore.
      // Accanto a una massa restano più visibili: lì la griglia si deforma.
      float far = smoothstep(0.16, 0.74, 0.5 + 0.5 * (vc.z - v0.z) / uR);
      a *= mix(1.0, uBack, far * (1.0 - 0.55 * (1.0 - smoothstep(0.12, 0.42, nr.x / uR))));
      a *= mix(0.60, 1.0, hot) * mix(1.0, 0.45, smoothstep(0.70, 1.35, rc / uR));
      // Attorno alla massa di prova sfuma senza bordo: una campana, non un riquadro.
      vec2 o = (vec2(0.5, -0.5) * c0.xy / c0.w + 0.5) * uRes - uProbe;
      a *= 1.0 - 0.80 * exp(-dot(o, o) / 7200.0);
      halo = 2.8 * uDark * smoothstep(1.5, 5.0, nr.x / rn);
    }
    a *= calm(c0);
    halo *= smoothstep(0.05, 0.6, a);
    vW = 0.5 * uW * pow(clamp(uD / max(1e-3, -v0.z), 0.4, 2.4), 2.0) * mix(0.45, 1.0, clamp(a, 0.0, 1.0));
    vHalo = halo; vA = a; vN = nn;
    if (a > 0.015 && c0.w > 1e-3) c0.xy += nn * aP * (vW + halo + 0.7) * 2.0 / uRes * c0.w;
    gl_Position = c0;
  }
`;
const FRAG = `
  uniform vec3 uBg;
  uniform float uDark;
  varying float vSide, vA, vW, vHalo;
  varying vec3 vCol;
  varying vec2 vN;
  void main() {
    if (vA < 0.015) discard;
    float e = vW + vHalo + 0.7, d = abs(vSide) * e, core = 1.0 - smoothstep(vW - 0.5, vW + 0.5, d);
    if (core < 0.01 && (d > vW + vHalo || vHalo < 0.3)) discard;
    float lit = dot(vN, vec2(-0.5, 0.86)) * clamp(vSide * e / max(vW, 0.5), -1.0, 1.0);   // un filo di luce dall'alto a sinistra
    vec3 col = vCol * (uDark > 0.5 ? 0.92 + 0.20 * lit : 0.96 + 0.12 * lit);
    gl_FragColor = vec4(mix(uBg, col, core * min(vA, 1.0)), 1.0);
    gl_FragDepth = gl_FragCoord.z + (1.0 - core) * 0.0025 * (0.3 + d / 3.0);
  }
`;

const uniforms = () => ({
  uM: { value: [0, 1, 2].map(() => new THREE.Vector4()) }, uRad: { value: new THREE.Vector3() }, uC: { value: new THREE.Vector3() },
  uN: { value: 0 }, uR: { value: 1 },
  uL: { value: 1 }, uT: { value: 1 }, uTau: { value: 1 }, uRef: { value: 0.3 }, uPhase: { value: 0 }, uW: { value: 2.3 }, uD: { value: 10 }, uGlo: { value: 0.1 }, uGhi: { value: 10 }, uAlpha: { value: 1 }, uAge: { value: 0 },
  uHole: { value: new THREE.Vector4() }, uBack: { value: 0.05 }, uTintK: { value: 0 }, uCube: { value: 0 }, uDark: { value: 1 },
  uRes: { value: new THREE.Vector2(1, 1) }, uBg: { value: new THREE.Vector3() }, uProbe: { value: new THREE.Vector2(-1e4, 0) }, uTint: { value: new THREE.Vector3() },
  uRamp: { value: Array.from({ length: 15 }, (_, i) => i).map(() => new THREE.Vector3()) }, uQuiet: { value: [0, 1, 2, 3, 4, 5, 6].map(() => new THREE.Vector4(-1e4, 0, 0, 0)) },
});

// Nastri continui a due vertici per punto: ogni linea è { pts, tan (versore), i (guscio) }.
function strips(lines) {
  let n = 0, m = 0;
  for (const L of lines) { n += L.pts.length; m += L.pts.length - 1; }
  const pos = new Float32Array(n * 6), tan = new Float32Array(n * 6), par = new Float32Array(n * 2), who = new Float32Array(n * 2), idx = new Uint32Array(m * 6);
  let v = 0, k = 0;
  for (const L of lines) L.pts.forEach((p, i) => {
    for (const s of [-1, 1]) { pos.set(p, v * 3); tan.set(L.tan, v * 3); who[v] = L.at ? L.at(i) : L.i ?? 0; par[v++] = s; }
    if (i) { const b = v - 4; idx.set([b, b + 1, b + 2, b + 1, b + 3, b + 2], k); k += 6; }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aT', new THREE.BufferAttribute(tan, 3));
  g.setAttribute('aP', new THREE.BufferAttribute(par, 1));
  g.setAttribute('aI', new THREE.BufferAttribute(who, 1));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  return g;
}

// Un guscio: scatola quadrettata di lato 2; lo shader la porta sulla sfera di partenza. Tutti i gusci in una geometria.
let gridGeo = null;
function grid() {
  if (gridGeo) return gridGeo;
  const lines = [], put = (ax, sg, u, v) => { const p = [0, 0, 0]; p[ax] = sg; p[(ax + 1) % 3] = u; p[(ax + 2) % 3] = v; return p; };
  for (let ax = 0; ax < 3; ax++) for (const sg of [-1, 1]) for (const swap of [false, true]) for (let j = 0; j < LINES; j++) {
    const c = -1 + (2 * j + 1) / LINES, at = t => (swap ? put(ax, sg, c, t) : put(ax, sg, t, c)), pts = [], tan = [0, 0, 0];
    tan[(ax + (swap ? 2 : 1)) % 3] = 1;
    for (let k = 0; k <= SEG; k++) pts.push(at(-1 + 2 * k / SEG));
    for (let i = 0; i < SHELLS; i++) lines.push({ pts, tan, i });
  }
  // Fili nel verso della caduta: la strada che fa ogni nodo, da fuori campo alla massa. Chiudono le maglie tra un guscio e l'altro.
  for (let ax = 0; ax < 3; ax++) for (const sg of [-1, 1]) for (let j = 0; j < LINES; j++) for (let l = 0; l < LINES; l++) {
    const p = put(ax, sg, -1 + (2 * j + 1) / LINES, -1 + (2 * l + 1) / LINES), n = 48;
    lines.push({ pts: Array(n + 1).fill(p), tan: [0, 0, 0], at: k => -1 - (1 - k / n) });
  }
  return gridGeo = strips(lines);
}

const ribbon = () => {
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.ShaderMaterial({ uniforms: uniforms(), vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide }));
  mesh.frustumCulled = false;
  return mesh;
};
const faces = () => {
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.ShaderMaterial({
    uniforms: uniforms(), transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: `${FLOW} ${CALM} uniform float uAge; varying float vK; void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(release(position, uAge), 1.0); vK = calm(gl_Position); }`,
    fragmentShader: 'uniform vec3 uTint; uniform float uAlpha; varying float vK; void main() { gl_FragColor = vec4(uTint, uAlpha * vK); }',
  }));
  mesh.frustumCulled = false; mesh.renderOrder = 1;
  return mesh;
};

// Cubo di lato h centrato in c, con un asse nella direzione di caduta f: spigoli e facce. Cambia solo a ogni nuovo cubo.
const cubes = [0, 1, 2, 3].map(() => ({ n: -1, R: 0, cx: 0, cy: 0, edges: null, faces: null }));
function cubeGeo(n0, f, slot = 0) {
  const cube = cubes[slot];
  const { R, cx, cy } = E;
  if (cube.n === n0 && cube.R === R && cube.L === E.L && cube.cx === cx && cube.cy === cy) return cube;
  const c = [cx + f[0] * E.L, cy + f[1] * E.L, f[2] * E.L], h = 0.17 * R;   // schiacciato lungo la caduta: la marea lo allunga, e a metà strada è un cubo
  cube.edges?.dispose(); cube.faces?.dispose();
  const e = new THREE.Vector3(...f).normalize(), u = new THREE.Vector3(0, 0, 1).cross(e).normalize(), F = [e, u, e.clone().cross(u)];
  const at = (a, b, d) => [0, 1, 2].map(m => c[m] + h / 2 * (0.22 * a * F[0].getComponent(m) + b * F[1].getComponent(m) + d * F[2].getComponent(m)));
  const lines = [], n = 12;
  for (let ax = 0; ax < 3; ax++) for (const j of [-1, 1]) for (const k of [-1, 1]) {
    const pts = [];
    for (let i = 0; i <= n; i++) { const t = -1 + 2 * i / n; pts.push(ax === 0 ? at(t, j, k) : ax === 1 ? at(j, t, k) : at(j, k, t)); }
    lines.push({ pts, tan: F[ax].toArray() });
  }
  const box = new THREE.BoxGeometry(h, h, h, 6, 6, 6);
  box.scale(0.22, 1, 1); box.applyMatrix4(new THREE.Matrix4().makeBasis(...F).setPosition(...c));
  return Object.assign(cube, { n: n0, R, L: E.L, cx, cy, edges: strips(lines), faces: box });
}

// Su carta le linee si sommano come inchiostro: negli incroci resta il tratto più scuro, così una linea sfumata non taglia
// quella dietro. Sul fondo scuro invece quella davanti copre.
function ink(m) {
  m.blending = st.dark ? THREE.NormalBlending : THREE.CustomBlending;
  m.blendEquation = st.dark ? THREE.AddEquation : THREE.MinEquation;
  m.depthWrite = st.dark;
}

const CLEAR = r => r.clearDepth();
// Direzioni da cui arrivano i cubi, a turno: anche loro partono da fuori campo.
const SPOTS = [[-0.46, 0.08, 0.36], [0.24, 0.38, 0.37], [-0.46, -0.32, 0.12], [0.30, -0.42, 0.20]].map(d => d.map(c => c / Math.hypot(...d)));
const E = { cx: 0, cy: 0, R: 1, L: 2, gLo: 0, gHi: 1, hole: null };
function setCommon(u, ms, ramp, quiet) {
  u.uN.value = ms.length;
  for (let i = 0; i < ms.length; i++) { const q = ms[i]; u.uM.value[i].set(q.x, q.y, 0, q.GM); u.uRad.value.setComponent(i, q.r); }
  u.uC.value.set(E.cx, E.cy, 0);
  if (E.hole) u.uHole.value.set(E.hole.x, E.hole.y, 0, E.hole.rs); else u.uHole.value.set(0, 0, 0, 0);
  u.uR.value = E.R; u.uD.value = st.D; u.uRes.value.set(st.w, st.h);
  u.uGlo.value = E.gLo; u.uGhi.value = E.gHi; u.uDark.value = st.dark ? 1 : 0;
  paint(u.uBg.value, st.M.bg);
  for (let i = 0; i < 7; i++) { const q = quiet[i]; if (q) u.uQuiet.value[i].set(q[0], q[1], q[2], q[3]); else u.uQuiet.value[i].set(-1e4, 0, 0, 0); }
  for (let i = 0; i < ms.length; i++) for (let j = 0; j < 5; j++) paint(u.uRamp.value[5 * i + j], (ms[i].ramp ?? ramp)[j]);
}
const rgb = new Map();
function paint(v, hex) { let c = rgb.get(hex); if (!c) rgb.set(hex, c = srgbArr(hex)); v.set(c[0], c[1], c[2]); }

let clock = 0.6, fresh = 1, gone = false;   // gusci partiti (con la frazione in corso); fresh: comparsa dopo un crollo
export function gravGridReset() { clock = 0.6; fresh = 1; gone = false; }
// Per le prove: porta la griglia a un istante scelto.
export const gravGridAt = f => { clock = f; };

// ms: [{ x, y, GM, r, ramp? }] fino a 3 masse nel piano z = 0; R: raggio del volume mostrato; quiet: rettangoli
// [x, y, mezza larghezza, mezza altezza] in px dove la griglia si attenua, in quest'ordine: nomi delle masse, condizione,
// massa di prova (attorno a lei la griglia sfuma in largo), punte delle frecce.
// hole: { x, y, rs } devia le linee che gli stanno dietro.
// plunge: da 0 a 1,6 la griglia non si rinnova più e cade tutta; tornando null ricompare piano, già in moto.
export function gravGrid(ms, { R, dt = 0, alpha = 1, gLo, gHi, ramp, quiet = [], showCube = true, hole = null, plunge = null } = {}) {
  if (!st.active || !ms.length || alpha <= 0.004) return;
  let mt = 0, cx = 0, cy = 0;
  for (const q of ms) { mt += q.GM; cx += q.GM * q.x; cy += q.GM * q.y; }
  E.cx = cx / mt; E.cy = cy / mt; E.R = R; E.gLo = gLo; E.gHi = gHi; E.hole = hole;
  // I gusci partono oltre l'angolo dello schermo; T è scelto perché a PITCH_AT·R distino quanto una maglia.
  E.L = Math.max(2 * R, 1.12 * 0.5 * Math.hypot(st.w, st.h) / st.h * R / 0.46);
  const r0 = CUBE_AT * R, tau = Math.sqrt(E.L ** 3 / (2 * mt)), r1 = PITCH_AT * R, T = 2 / LINES * r1 / Math.sqrt(2 * mt * (1 / r1 - 1 / E.L)), whole = Math.PI / 2 * tau;
  if (plunge == null) { clock += Math.min(MAX_RATE * dt, SLOW * dt / T); if (gone) { gone = false; fresh = 0; } fresh = Math.min(1, fresh + dt / 1.6); } else gone = plunge > 0.8;
  const n = Math.floor(clock), phase = clock - n, down = (plunge ?? 0) / 1.6 * 1.3 * whole, a = alpha * (plunge == null ? fresh * fresh * (3 - 2 * fresh) : 1);
  if (a < 0.01) return;
  const mesh = take('gravGrid', ribbon), u = mesh.material.uniforms;
  mesh.geometry = grid(); mesh.renderOrder = -20; mesh.onAfterRender = CLEAR;
  ink(mesh.material);
  setCommon(u, ms, ramp, quiet);
  const pr = quiet[ms.length + 1];
  if (pr) u.uProbe.value.set(pr[0], pr[1]); else u.uProbe.value.set(-1e4, 0);
  u.uL.value = E.L; u.uT.value = T; u.uTau.value = tau; u.uRef.value = r0 / E.L; u.uPhase.value = phase; u.uAge.value = down; u.uAlpha.value = a;
  if (!showCube) return;
  const k0 = Math.floor(clock / CUBE_EVERY);
  for (let g = 0; g < cubes.length; g++) {
    const k = k0 - g, age = (clock - k * CUBE_EVERY) * T + down;
    if (age > 1.05 * whole) continue;
    const G = cubeGeo(k, SPOTS[((k % SPOTS.length) + SPOTS.length) % SPOTS.length], ((k % cubes.length) + cubes.length) % cubes.length);
    const edge = take('gravCube', ribbon), u2 = edge.material.uniforms, face = take('gravFaces', faces), u3 = face.material.uniforms;
    edge.geometry = G.edges; edge.renderOrder = -10;
    setCommon(u2, ms, ramp, quiet);
    u2.uCube.value = 1; u2.uAge.value = age; u2.uAlpha.value = 0.70 * a; u2.uW.value = 2; u2.uTintK.value = 1; paint(u2.uTint.value, st.M.text);
    face.geometry = G.faces;
    setCommon(u3, ms, ramp, quiet);
    u3.uAge.value = age; u3.uAlpha.value = 0.10 * a; paint(u3.uTint.value, st.M.text);
  }
}
