// Griglia tridimensionale dello spazio risucchiata nelle masse (Vista 3D di «Campo gravitazionale»).
//
// Un reticolo cubico uniforme sta nelle coordinate y = n·e^{H·T}: T è il tempo che manca per cadere sulla massa con la
// corrente v = √(−2φ)·ĝ, n la direzione da cui ci si arriva. Se il tempo passa, T cala per tutti allo stesso modo e il
// reticolo in y si contrae in modo uniforme: quando si è dimezzato coincide con sé stesso, perciò il moto non riparte mai.
// Con una massa sola r^{3/2} = (3/2)√(2GM)·T, cioè la caduta v = √(2GM/r) di Gullstrand–Painlevé.
// Con più masse ognuna ha il reticolo della regione che cade su di lei, ricavato risalendo la corrente di tutte (Runge–Kutta
// sulla GPU): i reticoli si toccano dove l'influenza si divide.
//
// Le linee si diradano da sole: quelle di mezzo svaniscono dove sarebbero troppo fitte. Sono opache, con un alone del colore
// di fondo che stacca quella davanti da quella dietro; svanire è assottigliarsi verso il fondo, quindi non serve ordinare
// trasparenze. Alla fine si pulisce la profondità: masse, massa di prova e frecce restano sempre davanti.
import * as THREE from '../../vendor/three/three.module.min.js';
import { kit3d } from './manim3d.js';

const { st, take, srgbArr } = kit3d;
const SUB = 8;              // tratti per cella
const REACH = 2.3, THIN = 0.4;   // una linea svanisce dove |y|^THIN / passo supera REACH: prima lontano, poi vicino
const H1 = 0.85, H2 = 1.2;  // H·T al bordo del volume con una massa e con più masse: più è piccolo, più le celle sono tirate
const S0 = 2 / REACH;       // passo del reticolo a inizio ciclo (la massa occupa |y| < 1)
const YMAX = 5.2;           // bordo del reticolo in y
const SLOW = 0.16;          // la corrente si guarda al rallentatore

const FLOW = `
  uniform vec4 uM[3];
  uniform vec3 uRad, uC;
  uniform int uN, uI;
  uniform float uR, uH, uGS;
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
  vec3 vel(vec3 x) {
    float phi = 0.0; vec3 g = vec3(0.0);
    for (int i = 0; i < 3; i++) { if (i >= uN) break; vec4 m = massAt(i); vec3 d = m.xyz - x; float r2 = dot(d, d) + 1e-3, r = sqrt(r2); phi += m.w / r; g += m.w * d / (r2 * r); }
    return sqrt(2.0 * phi) * g / sqrt(dot(g, g) + uGS * uGS);
  }
  // Segue la corrente per un tempo t (dir = 1: cade; dir = −1: risale), con passi corti vicino alle masse.
  vec3 drift(vec3 x, float t, float dir) {
    for (int s = 0; s < 18; s++) {
      if (t <= 0.0) break;
      vec2 q = near(x);
      if (dir > 0.0 && q.x < 0.5 * q.y) break;
      vec3 v = vel(x);
      float h = min(t, 0.36 * q.x / max(length(v), 1e-4));
      x += dir * h * vel(x + 0.5 * dir * h * v);
      t -= h;
    }
    return x;
  }
  vec3 place(vec3 y) {                      // dal reticolo uniforme allo spazio, attorno alla massa uI
    float rho = max(length(y), 1e-5), T = max(log(rho), 0.0) / uH;
    vec4 m = massAt(uI);
    float k = 1.5 * sqrt(2.0 * m.w);
    if (uN == 1) return m.xyz + y / rho * pow(k * T, 0.6666667);
    float r1 = 1e6;
    for (int i = 0; i < 3; i++) { if (i >= uN) break; if (i != uI) r1 = min(r1, 0.12 * length(massAt(i).xyz - m.xyz)); }
    r1 = max(r1, 1.6 * radAt(uI));
    float T1 = pow(r1, 1.5) / k;         // vicino alla massa conta solo lei
    vec3 x = m.xyz + y / rho * pow(k * min(T, T1), 0.6666667);
    return T > T1 ? drift(x, T - T1, -1.0) : x;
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

const VERT = `
  ${FLOW}
  ${CALM}
  uniform float uS, uW, uD, uGlo, uGhi, uAlpha, uAge, uBack, uTintK, uReach;
  uniform int uCube;
  uniform vec3 uRamp[5];
  uniform vec3 uTint;
  attribute vec3 aT;
  attribute vec2 aP;                        // lato (−1, 1) e livello della linea (0 = le più fitte)
  varying float vSide, vA, vW, vHalo;
  varying vec3 vCol;
  varying vec2 vN;
  vec3 rampAt(float t) {
    t = clamp(t, 0.0, 1.0) * 4.0;
    return t < 1.0 ? mix(uRamp[0], uRamp[1], t) : t < 2.0 ? mix(uRamp[1], uRamp[2], t - 1.0) : t < 3.0 ? mix(uRamp[2], uRamp[3], t - 2.0) : mix(uRamp[3], uRamp[4], t - 3.0);
  }
  void main() {
    vec3 p, q;
    float a = uAlpha;
    if (uCube == 1) { p = drift(position, uAge, 1.0); q = drift(position + 0.02 * uR * aT, uAge, 1.0); }
    else {
      // I vertici si addensano dove la linea entra nella massa: lì r cresce come T^(2/3), quasi un gradino.
      vec3 y = position * uS;
      float t = dot(y, aT), b2 = dot(y, y) - t * t, tc = sqrt(max(1.0 - b2, 0.0)), w = 1.5 * uS * exp2(aP.y), h = (abs(t) - tc) / w, t1 = t;
      if (abs(h) < 1.0) t1 = (t < 0.0 ? -1.0 : 1.0) * (tc + w * sign(h) * h * h);
      y += (t1 - t) * aT;
      if (aP.y < 1.5) a *= 1.0 - smoothstep(0.62 * uReach, uReach, pow(max(length(y), 1.0), ${THIN}) / (uS * exp2(aP.y)));
      a *= 1.0 - smoothstep(0.75, 1.0, length(y) / ${YMAX.toFixed(1)});
      if (a < 0.015 || length(y) < 0.98) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vA = 0.0; return; }   // svanita o già inghiottita: niente calcoli
      p = place(y); q = place(y + 0.02 * uS * aT);
      a *= 1.0 - smoothstep(0.66, 1.0, length(p - uC) / uR);
    }
    vec2 nr = near(p);
    float rn = max(nr.y, 0.03 * uR);
    if (uCube == 0) a *= smoothstep(0.6 * rn, 0.95 * rn, nr.x);
    vec4 v0 = modelViewMatrix * vec4(p, 1.0), v1 = modelViewMatrix * vec4(q, 1.0), vc = modelViewMatrix * vec4(uC, 1.0);
    vec4 c0 = projectionMatrix * v0, c1 = projectionMatrix * v1;
    vec2 d = (c1.xy / c1.w - c0.xy / c0.w) * uRes;
    float l = length(d);
    d = l > 1e-5 ? d / l : vec2(1.0, 0.0);
    vec2 nn = vec2(-d.y, d.x);
    vCol = mix(rampAt(log(max(length(field(p)), 1e-6) / uGlo) / log(uGhi / uGlo)), uTint, uTintK);
    float halo = 1.5;
    if (uCube == 0) {
      // Nitide davanti, tenui sul fondo del volume; attorno alle scritte la griglia si fa da parte.
      a *= mix(1.0, uBack, smoothstep(0.28, 0.95, 0.5 + 0.5 * (vc.z - v0.z) / uR));
      halo = 3.2 * smoothstep(1.5, 5.0, nr.x / rn);
    }
    a *= calm(c0);
    halo *= smoothstep(0.05, 0.6, a);
    vW = 0.5 * uW * pow(clamp(uD / max(1e-3, -v0.z), 0.4, 2.4), 1.4) * mix(0.45, 1.0, clamp(a, 0.0, 1.0));
    vHalo = halo; vA = a; vSide = aP.x; vN = nn;
    if (a < 0.015 || c0.w < 1e-3) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
    c0.xy += nn * aP.x * (vW + halo + 0.7) * 2.0 / uRes * c0.w;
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
  uN: { value: 0 }, uI: { value: 0 }, uR: { value: 1 }, uH: { value: 1 }, uGS: { value: 0 },
  uS: { value: 1 }, uW: { value: 3 }, uD: { value: 10 }, uGlo: { value: 0.1 }, uGhi: { value: 10 }, uAlpha: { value: 1 }, uAge: { value: 0 },
  uBack: { value: 0.18 }, uReach: { value: REACH }, uTintK: { value: 0 }, uCube: { value: 0 }, uDark: { value: 1 },
  uRes: { value: new THREE.Vector2(1, 1) }, uBg: { value: new THREE.Vector3() }, uTint: { value: new THREE.Vector3() },
  uRamp: { value: [0, 1, 2, 3, 4].map(() => new THREE.Vector3()) }, uQuiet: { value: [0, 1, 2, 3, 4, 5, 6].map(() => new THREE.Vector4(-1e4, 0, 0, 0)) },
});

// Nastri continui a due vertici per punto: ogni linea è { pts, tan (versore), level }.
function strips(lines) {
  let n = 0, m = 0;
  for (const L of lines) { n += L.pts.length; m += L.pts.length - 1; }
  const pos = new Float32Array(n * 6), tan = new Float32Array(n * 6), par = new Float32Array(n * 4), idx = new Uint32Array(m * 6);
  let v = 0, k = 0;
  for (const L of lines) L.pts.forEach((p, i) => {
    for (const s of [-1, 1]) { pos.set(p, v * 3); tan.set(L.tan, v * 3); par[v * 2] = s; par[v * 2 + 1] = L.level; v++; }
    if (i) { const b = v - 4; idx.set([b, b + 1, b + 2, b + 1, b + 3, b + 2], k); k += 6; }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aT', new THREE.BufferAttribute(tan, 3));
  g.setAttribute('aP', new THREE.BufferAttribute(par, 2));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  return g;
}

// Linee del reticolo cubico su tre livelli: passo 1, 2 e 4, ognuno fino a dove si vede.
let latticeGeo = null;
function lattice() {
  if (latticeGeo) return latticeGeo;
  const top = Math.ceil(2 * YMAX / S0), lines = [], unit = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  const v2 = n => (n % 2 ? 0 : n % 4 ? 1 : 2);
  for (let ax = 0; ax < 3; ax++) for (let j = -top; j <= top; j++) for (let k = -top; k <= top; k++) {
    const level = Math.min(v2(j), v2(k)), step = 2 ** level, max = Math.min(top, 5 * step), h2 = max * max - j * j - k * k;
    if (h2 < 0.1) continue;
    const n = Math.ceil(Math.sqrt(h2) / step * SUB), pts = [];
    for (let i = -n; i <= n; i++) { const t = i * step / SUB; pts.push(ax === 0 ? [t, j, k] : ax === 1 ? [j, t, k] : [j, k, t]); }
    lines.push({ pts, tan: unit[ax], level });
  }
  return latticeGeo = strips(lines);
}

const ribbon = () => {
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.ShaderMaterial({ uniforms: uniforms(), vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide }));
  mesh.frustumCulled = false;
  return mesh;
};
const faces = () => {
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.ShaderMaterial({
    uniforms: uniforms(), transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: `${FLOW} ${CALM} uniform float uAge; varying float vK; void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(drift(position, uAge, 1.0), 1.0); vK = calm(gl_Position); }`,
    fragmentShader: 'uniform vec3 uTint; uniform float uAlpha; varying float vK; void main() { gl_FragColor = vec4(uTint, uAlpha * vK); }',
  }));
  mesh.frustumCulled = false; mesh.renderOrder = 1;
  return mesh;
};

// Cubo di lato h centrato in c, con un asse nella direzione di caduta f: spigoli e facce. Cambia solo a ogni nuovo cubo.
const cube = { n: -1, R: 0, cx: 0, cy: 0, edges: null, faces: null };
function cubeGeo(n0, f) {
  const { R, cx, cy } = E;
  if (cube.n === n0 && cube.R === R && cube.cx === cx && cube.cy === cy) return cube;
  const c = [cx + f[0] * R, cy + f[1] * R, f[2] * R], h = 0.10 * R;
  cube.edges?.dispose(); cube.faces?.dispose();
  const e = new THREE.Vector3(...f).normalize(), u = new THREE.Vector3(0, 0, 1).cross(e).normalize(), F = [e, u, e.clone().cross(u)];
  const at = (a, b, d) => [0, 1, 2].map(m => c[m] + h / 2 * (a * F[0].getComponent(m) + b * F[1].getComponent(m) + d * F[2].getComponent(m)));
  const lines = [], n = 12;
  for (let ax = 0; ax < 3; ax++) for (const j of [-1, 1]) for (const k of [-1, 1]) {
    const pts = [];
    for (let i = 0; i <= n; i++) { const t = -1 + 2 * i / n; pts.push(ax === 0 ? at(t, j, k) : ax === 1 ? at(j, t, k) : at(j, k, t)); }
    lines.push({ pts, tan: F[ax].toArray(), level: 0 });
  }
  const box = new THREE.BoxGeometry(h, h, h, 6, 6, 6);
  box.applyMatrix4(new THREE.Matrix4().makeBasis(...F).setPosition(...c));
  return Object.assign(cube, { n: n0, R, cx, cy, edges: strips(lines), faces: box });
}

const NOOP = () => {}, CLEAR = r => r.clearDepth();
// Punti di partenza dei cubi (in unità di R dal centro del volume), uno dopo l'altro: lontani dalle scritte.
const STARTS = [[-0.72, 0.12, 0.46], [0.36, 0.56, 0.50], [-0.70, -0.45, 0.12], [0.02, 0.16, 0.84]];
const E = { cx: 0, cy: 0, R: 1, H: 1, gs: 0, gLo: 0, gHi: 1 };
function setCommon(u, ms, ramp, quiet) {
  u.uN.value = ms.length;
  for (let i = 0; i < ms.length; i++) { const q = ms[i]; u.uM.value[i].set(q.x, q.y, 0, q.GM); u.uRad.value.setComponent(i, q.r); }
  u.uC.value.set(E.cx, E.cy, 0);
  u.uR.value = E.R; u.uH.value = E.H; u.uGS.value = E.gs; u.uD.value = st.D; u.uRes.value.set(st.w, st.h);
  u.uGlo.value = E.gLo; u.uGhi.value = E.gHi; u.uDark.value = st.dark ? 1 : 0;
  paint(u.uBg.value, st.M.bg);
  for (let i = 0; i < 7; i++) { const q = quiet[i]; if (q) u.uQuiet.value[i].set(q[0], q[1], q[2], q[3]); else u.uQuiet.value[i].set(-1e4, 0, 0, 0); }
  for (let i = 0; i < 5; i++) paint(u.uRamp.value[i], ramp[i]);
}
const rgb = new Map();
function paint(v, hex) { let c = rgb.get(hex); if (!c) rgb.set(hex, c = srgbArr(hex)); v.set(c[0], c[1], c[2]); }

let oct = 0.35, clock = 0.4;   // cicli del reticolo e tempo di caduta del cubo (già rallentato)
export function gravGridReset() { oct = 0.35; clock = 0.4; }

// ms: [{ x, y, GM, r, ramp? }] fino a 3 masse nel piano z = 0; R: raggio del volume mostrato; quiet: rettangoli
// [x, y, mezza larghezza, mezza altezza] in px dove la griglia si attenua.
export function gravGrid(ms, { R, dt = 0, alpha = 1, gLo, gHi, ramp, quiet = [], showCube = true } = {}) {
  if (!st.active || !ms.length || alpha <= 0.004) return;
  let mt = 0, mMax = 0, cx = 0, cy = 0, sep = 0;
  for (const q of ms) { mt += q.GM; mMax = Math.max(mMax, q.GM); cx += q.GM * q.x; cy += q.GM * q.y; }
  cx /= mt; cy /= mt;
  for (const q of ms) sep = Math.max(sep, 2 * Math.hypot(q.x - cx, q.y - cy));
  const k = 1.5 * Math.sqrt(2 * mt);
  Object.assign(E, { cx, cy, R, H: (H1 + (H2 - H1) * Math.min(1, 4 * (mt / mMax - 1))) * k / R ** 1.5, gs: sep ? 0.02 * mt / Math.max(sep, 0.3 * R) ** 2 : 0, gLo, gHi });
  oct += SLOW * dt * E.H / Math.LN2;
  const f = ((oct % 1) + 1) % 1;

  for (let i = 0; i < ms.length; i++) {
    const mesh = take('gravGrid', ribbon), u = mesh.material.uniforms;
    mesh.geometry = lattice();
    mesh.renderOrder = -20 + i;
    mesh.onAfterRender = i === ms.length - 1 ? CLEAR : NOOP;
    setCommon(u, ms, ms[i].ramp ?? ramp, quiet);
    u.uI.value = i; u.uS.value = S0 * 2 ** -f; u.uAlpha.value = alpha;
    // Regione piccola accanto a una massa più forte: meno linee, altrimenti diventa un ciuffo.
    let own = R;
    for (const q of ms) if (q !== ms[i]) { const a = Math.sqrt(ms[i].GM); own = Math.min(own, Math.hypot(q.x - ms[i].x, q.y - ms[i].y) * a / (a + Math.sqrt(q.GM))); }
    u.uReach.value = REACH * Math.min(1, Math.max(0.56, 0.45 + own / R));
  }

  if (!showCube) return;
  // Un cubo alla volta: compare al bordo, cade con la griglia, svanisce sulla massa.
  const tEnd = R ** 1.5 / k * 0.72;
  clock += SLOW * dt / tEnd;
  const n = Math.floor(clock), w = clock - n, s = STARTS[n % STARTS.length];
  const fade = alpha * Math.min(1, w / 0.1) * Math.min(1, (1 - w) / 0.12);
  if (fade < 0.01) return;
  const G = cubeGeo(n, s);
  const edge = take('gravCube', ribbon), u2 = edge.material.uniforms;
  edge.geometry = G.edges; edge.renderOrder = -10;
  setCommon(u2, ms, ramp, quiet);
  u2.uCube.value = 1; u2.uAge.value = w * tEnd; u2.uAlpha.value = fade; u2.uW.value = 2.2; u2.uTintK.value = 1; paint(u2.uTint.value, st.M.text);
  const face = take('gravFaces', faces), u3 = face.material.uniforms;
  face.geometry = G.faces;
  setCommon(u3, ms, ramp, quiet);
  u3.uAge.value = w * tEnd; u3.uAlpha.value = 0.16 * fade; paint(u3.uTint.value, st.M.text);
}

// Per le prove: porta la griglia a un istante scelto.
export const gravGridAt = (cycles, fall) => { oct = cycles; clock = fall; };
