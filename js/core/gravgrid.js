// Griglia dello spazio che cade dentro le masse e si deforma (Vista 3D di «Campo gravitazionale»).
//
// Due passaggi, tutti e due nel vertex shader.
//   1. Il reticolo a riposo si stringe di continuo verso la massa, X → X·2^(−t/PERIOD). Quando il passo è dimezzato una linea su due è già
//      svanita e il reticolo è identico a quello di partenza: ricomincia senza giunta, e le linee nuove entrano da fuori campo.
//   2. Ogni punto scorre poi lungo il campo newtoniano di tutte le masse, dx/ds = g(x), per il tratto PULL: r'³ = r³ − 3GM·PULL.
//      Al primo ordine è la marea (+2GM/r³ verso la massa, −GM/r³ di lato) e il volume si conserva; chi parte da più vicino è già dentro.
// Insieme danno la velocità k(r³ + 3GM·PULL)/r²: vicino alla massa cresce come GM/r², cioè le linee accelerano, si allungano e spariscono dentro.
// Con più masse ognuna ha il suo reticolo, che si vede solo dove è lei ad attirare di più: sul confine le linee nascono e si dividono.
//
// Sul fondo scuro le linee sono opache, con un alone del colore di fondo che stacca quella davanti da quella dietro. Alla fine si pulisce
// la profondità: masse, massa di prova e frecce restano sempre davanti.
import * as THREE from '../../vendor/three/three.module.min.js';
import { kit3d } from './manim3d.js';
import { NEAR_GLSL, B_C } from './blackhole.js';

const { st, take, srgbArr } = kit3d;
const PULL = 0.60;          // s² con 10 kg in tutto (G = 1): sono già dentro i punti partiti entro 2,6 m, con 200 kg entro 3,9 m
const EASE = 0.6;           // PULL cala come M^−EASE: il tiro cresce sempre con la massa, ma la griglia sta nel quadro da 1 a 600 kg
const STEP = 1.4;           // m: passo della griglia fine a inizio ciclo (a fine ciclo è la metà); lontano se ne vede una linea su due.
                            // 1,1 è troppo fitta, da 1,6 in su attorno alla massa tornano i petali
const PERIOD = 7;           // s: tempo in cui il passo si dimezza
const REACH = 7.6;          // m: oltre questo raggio (fuori campo) il reticolo svanisce
const VIEW = 5.0;           // m: raggio inquadrato (R) oltre il quale il reticolo si allarga con lo zoom
const HALF = 14;            // linee per lato, più quella che passa per la massa
const NEAR = 6.2;           // m: le linee fini esistono solo entro questo raggio. Servono fitte: con poche maglie nella zona inghiottita lo stiramento non sembra isotropo
const SUB = 6;              // tratti per cella
const PASSES = 4;           // passi della composizione con più masse
const ENTER = 1.5;          // s: il reticolo nasce diritto e si tende
const REST = 0.3;           // istante mostrato quando il flusso è fermo

const FLOW = `
  uniform vec4 uM[3];
  uniform vec3 uO;
  uniform mat3 uB;
  uniform int uN;
  uniform float uS;
  vec4 massAt(int i) { return i == 0 ? uM[0] : (i == 1 ? uM[1] : uM[2]); }
  vec3 pull1(vec3 x, vec4 m, float s, inout bool eaten) {
    vec3 d = x - m.xyz;
    float r = max(length(d), 1e-5), c = r * r * r - 3.0 * m.w * s;
    if (c <= 0.0) { eaten = true; return m.xyz; }
    return m.xyz + d * (pow(c, 1.0 / 3.0) / r);
  }
  vec3 pull(vec3 x) {
    bool eaten = false;
    if (uN == 1) return pull1(x, uM[0], uS, eaten);
    float h = uS / ${(2 * PASSES).toFixed(1)};
    for (int k = 0; k < ${PASSES}; k++) {
      for (int i = 0; i < 3; i++) { if (i >= uN) break; x = pull1(x, massAt(i), h, eaten); if (eaten) return x; }
      for (int j = 2; j >= 0; j--) { if (j >= uN) continue; x = pull1(x, massAt(j), h, eaten); if (eaten) return x; }
    }
    return x;
  }
  // Attorno alle scritte (rettangoli in px) il reticolo si fa da parte.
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
  uniform float uW, uD, uGlo, uGhi, uAlpha, uDark, uF, uCrowd, uReach, uNear;
  uniform int uKind, uWho;                   // uKind: 0 reticolo, 1 cubo; uWho: la massa di questo reticolo
  uniform vec3 uRamp[15], uBg, uTint;
  uniform vec2 uProbe;
  uniform vec4 uHole;                        // centro e raggio di Schwarzschild (w = 0: nessun buco nero)
  ${NEAR_GLSL}
  // Ciò che sta dietro il buco nero si vede spostato in fuori: b − (D_ls/D_s)·D_l·α(b) = s, col punto dietro a distanza D_ls.
  vec4 lensed(vec4 v) {
    vec4 h = modelViewMatrix * vec4(uHole.xyz, 1.0);
    float dls = h.z - v.z;
    if (uHole.w <= 0.0 || dls <= 0.02 * uHole.w) return v;   // a ridosso del centro l’arrotondamento darebbe un punto di fuga falso
    float Dl = -h.z / uHole.w, d = dls / uHole.w, k = d * Dl / (Dl + d);
    vec2 off = (v.xy * (h.z / v.z) - h.xy) / uHole.w;
    float s = max(length(off), 1e-4), lo = ${(B_C * 1.0002).toFixed(5)}, hi = max(s, lo) + sqrt(2.0 * k) + 3.0;
    for (int i = 0; i < 12; i++) { float m = 0.5 * (lo + hi); if (m - k * bend(m) > s) hi = m; else lo = m; }
    v.xy += off / s * (0.5 * (lo + hi) - s) * uHole.w * (v.z / h.z);
    return v;
  }
  attribute vec3 aT;                         // direzione della linea
  attribute float aP;                        // lato del nastro (−1, 1)
  varying float vSide, vA, vW, vHalo;
  varying vec3 vCol;
  vec3 rampAt(float t, int o) {
    t = clamp(t, 0.0, 1.0) * 4.0;
    int k = int(min(floor(t), 3.0));
    return mix(uRamp[o + k], uRamp[o + k + 1], t - float(k));
  }
  void main() {
    vec3 x = uO + uB * position;
    vSide = aP; vA = 0.0; vW = 0.5; vHalo = 0.0; vCol = uBg;
    vec3 across = 1.0 - abs(aT);
    // Livello della linea: 0 fine, 1 media, 2 rada. A fine ciclo il passo è la metà e ogni livello prende il posto di quello sotto.
    vec3 far4 = step(0.5, mod(abs(position) + 0.01, 4.0)) * across, far2 = step(0.5, mod(abs(position) + 0.01, 2.0)) * across;
    float rest = length(x - uO), near1 = 1.0 - smoothstep(uNear, ${NEAR.toFixed(1)}, rest * ${REACH.toFixed(1)} / uReach), gone = smoothstep(0.0, 0.97, uF), show = 1.0;
    if (uKind == 0) show = dot(far2, vec3(1.0)) > 0.5 ? near1 * (1.0 - gone) : dot(far4, vec3(1.0)) > 0.5 ? mix(1.0, near1, gone) : 1.0;
    // Fuori dal raggio, o già svanita: niente conti. Il vertice resta al suo posto, se no tirerebbe schegge dal vicino.
    if (uKind == 0 && (rest > uReach || show < 0.004)) { gl_Position = projectionMatrix * modelViewMatrix * vec4(x, 1.0); return; }
    vec3 p = pull(x), q = pull(x + 0.012 * (uB * aT));
    vec4 v0 = lensed(modelViewMatrix * vec4(p, 1.0)), v1 = lensed(modelViewMatrix * vec4(q, 1.0)), vc = modelViewMatrix * vec4(uO, 1.0);
    vec4 c0 = projectionMatrix * v0, c1 = projectionMatrix * v1;
    vec2 d = (c1.xy / c1.w - c0.xy / c0.w) * uRes;
    float l = length(d);
    d = l > 1e-5 ? d / l : vec2(1.0, 0.0);
    // Colore: intensità del campo; con più masse, tinta di quella che attira di più.
    vec3 g = vec3(0.0), sum = vec3(0.0);
    float tot = 0.0, own = 0.0;
    for (int i = 0; i < 3; i++) { if (i >= uN) break; vec4 m = massAt(i); vec3 e = m.xyz - p; float r2 = dot(e, e) + 1e-3; g += m.w * e / (r2 * sqrt(r2)); }
    float gt = log(max(length(g), 1e-6) / uGlo) / log(uGhi / uGlo);
    for (int i = 0; i < 3; i++) { if (i >= uN) break; vec4 m = massAt(i); vec3 e = m.xyz - p; float w = m.w / (dot(e, e) + 1e-3); w = w * w * w; if (i == uWho) own = w; sum += w * rampAt(gt, 5 * i); tot += w; }
    vCol = tot > 0.0 ? sum / tot : rampAt(gt, 0);
    float a = uAlpha;
    if (uKind == 0) {
      // Dov'è tirato si accende, dov'è quasi fermo resta sfondo. In profondità resta nitido lo strato attorno alla massa.
      float hot = smoothstep(0.04, 0.60, length(p - x)), dep = (v0.z - vc.z) / uReach;
      a *= mix(uDark > 0.5 ? 0.32 : 0.36, uCrowd, hot) * (dep > 0.0 ? 1.0 - smoothstep(0.10, 0.55, dep) : mix(1.0, 0.22, smoothstep(0.0, 0.65, -dep)));
      vCol = mix(mix(vec3(dot(vCol, vec3(0.30, 0.55, 0.15))), vCol, 0.5), vCol, hot);
      a *= 1.0 - smoothstep(0.66, 1.0, rest / uReach);
      vec3 n = abs(x - uO) / max(rest, 1e-4);
      a *= show * mix(1.0, 1.35 / (n.x + n.y + n.z), hot);                                      // lungo le diagonali un reticolo ha più linee: qui pesano meno
      if (dot(abs(position) * across, vec3(1.0)) < 0.5) a *= 0.45;                      // le tre che passano per la massa non si piegano: sfondo
      a *= smoothstep(0.42, 0.72, own / max(tot, 1e-20));                                       // ogni reticolo solo dove comanda la sua massa
    } else vCol = uTint;
    // Attorno alla massa di prova sfuma senza bordo.
    vec2 o = (vec2(0.5, -0.5) * c0.xy / c0.w + 0.5) * uRes - uProbe;
    a *= 1.0 - 0.75 * exp(-dot(o, o) / 5200.0);
    a *= calm(c0) * smoothstep(0.30, 0.62, -v0.z / uD);                      // vicino all'obiettivo si toglie di mezzo
    vW = 0.5 * uW * clamp(uD / max(1e-3, -v0.z), 0.5, 1.8);
    vHalo = 2.4 * uDark * smoothstep(0.05, 0.5, a);
    vSide = aP; vA = a;
    if (c0.w > 1e-3) c0.xy += vec2(-d.y, d.x) * aP * (vW + vHalo + 0.7) * 2.0 / uRes * c0.w;
    gl_Position = c0;
  }
`;
const FRAG = `
  uniform vec3 uBg;
  varying float vSide, vA, vW, vHalo;
  varying vec3 vCol;
  void main() {
    if (vA < 0.015) discard;
    float e = vW + vHalo + 0.7, d = abs(vSide) * e, core = 1.0 - smoothstep(vW - 0.5, vW + 0.5, d);
    if (core < 0.01 && (d > vW + vHalo || vHalo < 0.3)) discard;
    gl_FragColor = vec4(mix(uBg, vCol, core * min(vA, 1.0)), 1.0);
    gl_FragDepth = gl_FragCoord.z + (1.0 - core) * 0.002 + (1.0 - min(vA, 1.0)) * 0.02;   // una linea che svanisce non taglia le altre
  }
`;

const v3 = () => new THREE.Vector3(), v4 = () => new THREE.Vector4();
const uniforms = () => ({
  uM: { value: [v4(), v4(), v4()] }, uO: { value: v3() }, uB: { value: new THREE.Matrix3() }, uN: { value: 0 }, uS: { value: 0 }, uKind: { value: 0 },
  uW: { value: 2 }, uD: { value: 10 }, uGlo: { value: 0.1 }, uGhi: { value: 10 }, uAlpha: { value: 1 }, uDark: { value: 1 }, uF: { value: 0 }, uReach: { value: REACH }, uNear: { value: 3 }, uWho: { value: 0 }, uCrowd: { value: 1 },
  uRes: { value: new THREE.Vector2(1, 1) }, uProbe: { value: new THREE.Vector2(-1e4, 0) }, uHole: { value: v4() }, uBg: { value: v3() }, uTint: { value: v3() },
  uRamp: { value: Array.from({ length: 15 }, v3) }, uQuiet: { value: Array.from({ length: 7 }, v4) },
});

// Nastri continui a due vertici per punto: ogni linea è { pts, tan (versore) }.
function strips(lines) {
  let n = 0, m = 0;
  for (const L of lines) { n += L.pts.length; m += L.pts.length - 1; }
  const pos = new Float32Array(n * 6), tan = new Float32Array(n * 6), par = new Float32Array(n * 2), idx = new Uint32Array(m * 6);
  let v = 0, k = 0;
  for (const L of lines) L.pts.forEach((p, i) => {
    for (const s of [-1, 1]) { pos.set(p, v * 3); tan.set(L.tan, v * 3); par[v++] = s; }
    if (i) { const b = v - 4; idx.set([b, b + 1, b + 2, b + 1, b + 3, b + 2], k); k += 6; }
  });
  const g = new THREE.BufferGeometry(), set = (key, a, w) => g.setAttribute(key, new THREE.BufferAttribute(a, w));
  set('position', pos, 3); set('aT', tan, 3); set('aP', par, 1);
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  return g;
}

// Linee parallele ai tre assi per tutti i nodi di coordinate `at`, da −h a h.
function lattice(at, h, n) {
  const lines = [];
  for (let ax = 0; ax < 3; ax++) for (const j of at) for (const k of at) {
    const fine = h === HALF && (j % 2 || k % 2), lim = fine ? 2 * NEAR / STEP : h + 1, m = Math.sqrt(lim * lim - j * j - k * k);   // tagliato a sfera
    if (!(m > 0.5)) continue;
    const e = Math.min(1, m / h), pts = [], tan = [0, 0, 0];
    tan[ax] = 1;
    for (let i = 0, N = Math.ceil(n * e); i <= N; i++) { const p = [0, 0, 0]; p[ax] = e * h * (2 * i / N - 1); p[(ax + 1) % 3] = j; p[(ax + 2) % 3] = k; pts.push(p); }
    lines.push({ pts, tan });
  }
  return strips(lines);
}
const geos = new Map();
const cached = (key, make) => { let g = geos.get(key); if (!g) geos.set(key, g = make()); return g; };
const grid = () => cached('grid', () => lattice(Array.from({ length: 2 * HALF + 1 }, (_, i) => i - HALF), HALF, 2 * HALF * SUB));

const ribbon = () => {
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.ShaderMaterial({ uniforms: uniforms(), vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide }));
  mesh.frustumCulled = false;
  return mesh;
};
const faces = () => {
  const mesh = new THREE.Mesh(cached('faces', () => new THREE.BoxGeometry(1, 1, 1, 8, 8, 8)), new THREE.ShaderMaterial({
    uniforms: uniforms(), transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: `${FLOW} varying float vK; void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(pull(uO + uB * position), 1.0); vK = calm(gl_Position); }`,
    fragmentShader: 'uniform vec3 uTint; uniform float uAlpha; varying float vK; void main() { gl_FragColor = vec4(uTint, uAlpha * vK); }',
  }));
  mesh.frustumCulled = false;
  return mesh;
};

// Su carta le linee si sommano come inchiostro: negli incroci resta il tratto più scuro. Sul fondo scuro quella davanti copre.
function ink(m) {
  m.blending = st.dark ? THREE.NormalBlending : THREE.CustomBlending;
  m.blendEquation = st.dark ? THREE.AddEquation : THREE.MinEquation;
  m.depthWrite = st.dark;
}
const rgb = new Map();
function paint(v, hex) { let c = rgb.get(hex); if (!c) rgb.set(hex, c = srgbArr(hex)); v.set(c[0], c[1], c[2]); }
const CLEAR = r => r.clearDepth();

function common(u, ms, o) {
  u.uN.value = ms.length;
  ms.forEach((q, i) => {
    u.uM.value[i].set(q.x, q.y, 0, q.GM);
    for (let j = 0; j < 5; j++) paint(u.uRamp.value[5 * i + j], (q.ramp ?? o.ramp)[j]);
  });
  u.uS.value = o.s; u.uAlpha.value = o.alpha; u.uGlo.value = o.gLo; u.uGhi.value = o.gHi;
  u.uD.value = st.D; u.uRes.value.set(st.w, st.h); u.uDark.value = st.dark ? 1 : 0;
  paint(u.uBg.value, st.M.bg); paint(u.uTint.value, st.M.text);
  if (o.hole) u.uHole.value.set(o.hole.x, o.hole.y, 0, o.hole.rs); else u.uHole.value.set(0, 0, 0, 0);
  for (let i = 0; i < 7; i++) { const q = o.quiet[i]; if (q) u.uQuiet.value[i].set(q[0], q[1], q[2], q[3]); else u.uQuiet.value[i].set(-1e4, 0, 0, 0); }
  const pr = o.quiet[ms.length + 1];
  u.uProbe.value.set(pr ? pr[0] : -1e4, pr ? pr[1] : 0);
}

/* ---------------- Cubo della marea ---------------- */
// Un cubo preso nel flusso: entra da fuori campo, si allunga verso la prima massa, ci finisce dentro; il successivo arriva da un'altra parte.
const FROM = [[-0.62, 0.42, 0.66], [0.30, 0.72, 0.62], [-0.30, -0.66, 0.69], [0.72, 0.20, 0.66]].map(d => new THREE.Vector3(...d).normalize());
const SIDE = 0.12;                           // lato rispetto alla distanza di partenza, che cala con il reticolo
function cubeAt(m, s) {
  const lap = Math.log2(REACH / 0.75), n = Math.floor(clock / lap), rho = REACH * 2 ** -(clock - n * lap), f = FROM[n % FROM.length];
  if (rho * (1 + 0.45 * SIDE) <= Math.cbrt(3 * m.GM * s) || rho < 0.8) return null;
  const e1 = new THREE.Vector3(0, 0, 1).cross(f).normalize(), e2 = f.clone().cross(e1);
  return { c: new THREE.Vector3(m.x, m.y, 0).addScaledVector(f, rho), B: [f, e1, e2].map(e => e.clone().multiplyScalar(SIDE * rho)), a: Math.min(1, (REACH - rho) / 2) };
}

let enter = 0, clock = REST;                 // clock: quante volte il passo si è dimezzato
const shown = new Map();                     // massa mostrata: segue quella vera con un attimo di ritardo, così il reticolo si tende e non scatta
export function gravGridReset() { enter = 0; clock = REST; shown.clear(); }

// ms: [{ x, y, GM, r, ramp?, id }] fino a 3 masse nel piano z = 0; R: raggio inquadrato; quiet: rettangoli
// [x, y, mezza larghezza, mezza altezza] in px dove il reticolo si attenua, in quest'ordine: nomi delle masse, condizione,
// massa di prova (attorno a lei sfuma in largo), punte delle frecce.
// still: niente animazioni. flow: la griglia scorre. hole: { x, y, rs } devia le linee che gli stanno dietro.
// fall: avanzamento del crollo (0..1). Il reticolo cede di colpo e poi torna com'era: fuori conta solo la massa.
export function gravGrid(ms, { R = 0, dt = 0, still = false, alpha = 1, gLo, gHi, ramp, quiet = [], flow = true, showCube = true, hole = null, fall = 0 } = {}) {
  if (!st.active || !ms.length || alpha <= 0.004) return;
  enter = still ? 1 : Math.min(1, enter + dt / ENTER);
  if (still) clock = REST; else if (flow) clock += dt / PERIOD;
  for (const id of shown.keys()) if (!ms.some(q => q.id === id)) shown.delete(id);
  ms = ms.map(q => {
    let v = shown.get(q.id) ?? (enter < 1 ? q.GM : 0);
    v = still ? q.GM : v + (q.GM - v) * (1 - Math.exp(-dt / 0.14));
    shown.set(q.id, v);
    return { ...q, GM: v };
  });
  const gasp = still ? 0 : fall < 0.3 ? fall / 0.3 : (1 - fall) / 0.7, pulse = gasp * gasp * (3 - 2 * gasp);
  const mt = Math.max(1e-3, ms.reduce((a, q) => a + q.GM, 0)), s0 = PULL * (mt / 10) ** -EASE, reach = Math.cbrt(3 * s0 * mt);
  const s = s0 * (1 - (1 - enter) ** 3) * (1 + 0.4 * pulse);
  const o = { gLo, gHi, ramp, quiet, hole, s, alpha: alpha * enter }, f = clock % 1, wide = Math.max(1, R / VIEW),   // allontanando lo zoom si allarga: il bordo resta fuori campo
    open = Math.max(1, Math.cbrt(3 * s0 * Math.max(...ms.map(q => q.GM))) / 2.6) ** 0.3,   // massa grande: inghiotte una zona più larga, bastano maglie più larghe
    step = STEP * wide * open * 2 ** -f;
  ms.forEach((q, i) => {
    const mesh = take('gravGrid', ribbon), u = mesh.material.uniforms;
    mesh.geometry = grid(); mesh.renderOrder = -20 + i;
    if (i === ms.length - 1) mesh.onAfterRender = CLEAR; else mesh.onAfterRender = () => {};
    ink(mesh.material); common(u, ms, o);
    u.uO.value.set(q.x, q.y, 0); u.uB.value.identity().multiplyScalar(step); u.uF.value = f; u.uReach.value = REACH * wide; u.uNear.value = Math.min(NEAR - 0.6, Math.max(3, reach)); u.uWho.value = i; u.uW.value = 1.5;
    u.uCrowd.value = 0.85 - 0.25 * Math.min(1, Math.max(0, (reach - 2.6) / 1.5));   // più linee si accendono, meno pesa ciascuna
  });
  const cube = showCube && cubeAt(ms[0], s);
  if (!cube) return;
  const edge = take('gravCube', ribbon), e = edge.material.uniforms, face = take('gravFaces', faces), w = face.material.uniforms;
  edge.geometry = cached('cube', () => lattice([-0.5, 0.5], 0.5, 16)); edge.renderOrder = -16; edge.onAfterRender = CLEAR; face.renderOrder = -15;
  ink(edge.material); common(e, ms, { ...o, alpha: 0.85 * cube.a * o.alpha }); common(w, ms, { ...o, alpha: 0.13 * cube.a * o.alpha });
  e.uKind.value = 1; e.uW.value = 1.9;
  const B = cube.B;
  for (const v of [e, w]) { v.uO.value.copy(cube.c); v.uB.value.set(B[0].x, B[1].x, B[2].x, B[0].y, B[1].y, B[2].y, B[0].z, B[1].z, B[2].z); }
}
