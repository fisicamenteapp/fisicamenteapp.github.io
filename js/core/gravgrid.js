// Reticolo cubico dello spazio tirato verso le masse (Vista 3D di «Campo gravitazionale»).
//
// Un reticolo trascinato per sempre da un flusso si deforma senza limite: moto perpetuo, aspetto da griglia e nessuna ripartenza
// non stanno insieme. Qui si rinuncia al moto perpetuo del reticolo: è una forma stabile, che si tende una volta all'ingresso e poi
// si muove solo quando cambia qualcosa (una massa, la sua posizione, il collasso). Il verso della caduta lo danno pochi granelli sparsi.
//
// La forma: ogni punto del reticolo a riposo scorre lungo il campo newtoniano di tutte le masse, dx/ds = g(x), per lo stesso tratto PULL.
//   - Primo ordine: u = PULL·g, quindi la deformazione è PULL·(tensore di marea): +2GM/r³ verso la massa, −GM/r³ di lato.
//   - Fuori dalle masse div g = 0: ogni cella cambia forma ma conserva il volume, a qualunque ordine.
//   - Le linee di un flusso non si incrociano mai: con due o tre masse il reticolo resta pulito.
//   - Una massa sola: r'³ = r³ − 3GM·PULL, esatto. Chi parte da più vicino è già dentro la massa, e lì la linea finisce.
// Più masse: si compongono le mappe esatte di ciascuna, a passi simmetrici.
//
// Sul fondo scuro le linee sono opache, con un alone del colore di fondo che stacca quella davanti da quella dietro. Alla fine si pulisce
// la profondità: masse, massa di prova e frecce restano sempre davanti.
import * as THREE from '../../vendor/three/three.module.min.js';
import { kit3d } from './manim3d.js';
import { NEAR_GLSL, B_C } from './blackhole.js';

const { st, take, srgbArr } = kit3d;
const PULL = 0.04;          // s²: con 10 kg arrivano alla massa i punti entro 1,06 m, con 200 kg entro 2,9 m
const STEP = 1.25;          // m: lato di una cella; il reticolo è fermo nel mondo
const HALF = 2.5;           // celle dal centro al bordo; ne nascono altre (fino a HALF + 2) se una massa si allontana o è enorme
const SUB = 20;             // tratti per cella (13 quando le celle sono di più): vicino alle masse si allungano molto
const PASSES = 10;          // passi della composizione con più masse
const ENTER = 1.5;          // s: il reticolo nasce diritto e si tende
const MOTES = 40;           // granelli che cadono
const SLOW = 0.3;           // la loro caduta si guarda al rallentatore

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
  uniform float uW, uD, uGlo, uGhi, uAlpha, uDark, uHalf, uExt, uCrowd;
  uniform int uKind;                         // 0 reticolo, 1 granelli, 2 cubo
  uniform vec3 uMid;                         // centro del riquadro mostrato, in celle
  uniform vec3 uRamp[15], uBg, uTint;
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
  attribute vec3 aT;                         // direzione della linea; per i granelli il punto appena più avanti
  attribute float aP;                        // lato del nastro (−1, 1)
  attribute float aK;                        // opacità dei granelli: zero in coda
  varying float vSide, vA, vW, vHalo;
  varying vec3 vCol;
  vec3 rampAt(float t, int o) {
    t = clamp(t, 0.0, 1.0) * 4.0;
    int k = int(min(floor(t), 3.0));
    return mix(uRamp[o + k], uRamp[o + k + 1], t - float(k));
  }
  void main() {
    vec3 x = uO + uB * position, p = position, q = aT;
    if (uKind != 1) { p = pull(x); q = pull(x + 0.012 * (uB * aT)); }
    vec4 v0 = lensed(modelViewMatrix * vec4(p, 1.0)), v1 = lensed(modelViewMatrix * vec4(q, 1.0)), vc = modelViewMatrix * vec4(uO, 1.0);
    vec4 c0 = projectionMatrix * v0, c1 = projectionMatrix * v1;
    vec2 d = (c1.xy / c1.w - c0.xy / c0.w) * uRes;
    float l = length(d);
    d = l > 1e-5 ? d / l : vec2(1.0, 0.0);
    // Colore: intensità del campo; con più masse, tinta di quella che attira di più.
    vec3 g = vec3(0.0), sum = vec3(0.0);
    float tot = 0.0;
    for (int i = 0; i < 3; i++) { if (i >= uN) break; vec4 m = massAt(i); vec3 e = m.xyz - p; float r2 = dot(e, e) + 1e-3; g += m.w * e / (r2 * sqrt(r2)); }
    float gt = log(max(length(g), 1e-6) / uGlo) / log(uGhi / uGlo);
    for (int i = 0; i < 3; i++) { if (i >= uN) break; vec4 m = massAt(i); vec3 e = m.xyz - p; float w = m.w / (dot(e, e) + 1e-3); w = w * w * w; sum += w * rampAt(gt, 5 * i); tot += w; }
    vCol = tot > 0.0 ? sum / tot : rampAt(gt, 0);
    float a = uAlpha;
    if (uKind == 0) {
      // Dov'è tirato si accende, dov'è quasi fermo resta sfondo.
      float hot = smoothstep(0.02, 0.36, length(p - x) / uB[0][0]), dep = clamp(0.5 + 0.5 * (v0.z - vc.z) / (1.5 * uExt), 0.0, 1.0);
      a *= mix(0.26, 1.0, dep) * mix(uDark > 0.5 ? 0.36 : 0.44, uCrowd, hot);
      vCol = mix(mix(vec3(dot(vCol, vec3(0.30, 0.55, 0.15))), vCol, 0.45), vCol, hot);
      vec3 n = abs(position - uMid);
      a *= 1.0 - smoothstep(uHalf, uHalf + 1.0, max(n.x, max(n.y, n.z)));    // gli strati in più nascono in dissolvenza
    } else if (uKind == 1) { a *= aK; vCol = mix(vCol, uTint, 0.45); } else vCol = uTint;
    // Attorno alla massa di prova sfuma senza bordo.
    vec2 o = (vec2(0.5, -0.5) * c0.xy / c0.w + 0.5) * uRes - uProbe;
    a *= 1.0 - 0.75 * exp(-dot(o, o) / 5200.0);
    a *= calm(c0) * smoothstep(0.30, 0.62, -v0.z / uD);                      // vicino all'obiettivo si toglie di mezzo
    vW = 0.5 * uW * clamp(uD / max(1e-3, -v0.z), 0.5, 1.8) * (uKind == 1 ? 0.3 + 0.7 * aK : 1.0);
    vHalo = uKind == 1 ? 0.0 : 2.4 * uDark * smoothstep(0.05, 0.5, a);
    vSide = aP; vA = a;
    if (c0.w > 1e-3) c0.xy += vec2(-d.y, d.x) * aP * (vW + vHalo + 0.7) * 2.0 / uRes * c0.w;
    gl_Position = c0;
  }
`;
const FRAG = `
  uniform vec3 uBg;
  uniform int uKind;
  varying float vSide, vA, vW, vHalo;
  varying vec3 vCol;
  void main() {
    if (vA < 0.015) discard;
    float e = vW + vHalo + 0.7, d = abs(vSide) * e, core = 1.0 - smoothstep(vW - 0.5, vW + 0.5, d);
    if (core < 0.01 && (d > vW + vHalo || vHalo < 0.3)) discard;
    gl_FragColor = uKind == 1 ? vec4(vCol, core * min(vA, 1.0)) : vec4(mix(uBg, vCol, core * min(vA, 1.0)), 1.0);   // la coda dei granelli è trasparente: non taglia le linee
    gl_FragDepth = gl_FragCoord.z + (1.0 - core) * 0.002;
  }
`;

const v3 = () => new THREE.Vector3(), v4 = () => new THREE.Vector4();
const uniforms = () => ({
  uM: { value: [v4(), v4(), v4()] }, uO: { value: v3() }, uB: { value: new THREE.Matrix3() }, uN: { value: 0 }, uS: { value: 0 }, uKind: { value: 0 },
  uW: { value: 2 }, uD: { value: 10 }, uGlo: { value: 0.1 }, uGhi: { value: 10 }, uAlpha: { value: 1 }, uDark: { value: 1 }, uHalf: { value: HALF }, uMid: { value: v3() }, uExt: { value: 3 }, uCrowd: { value: 1 },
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
  set('position', pos, 3); set('aT', tan, 3); set('aP', par, 1); set('aK', new Float32Array(n * 2), 1);
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  return g;
}

// Linee parallele ai tre assi per tutti i nodi di coordinate `at`, da −h a h.
function lattice(at, h, n) {
  const lines = [];
  for (let ax = 0; ax < 3; ax++) for (const j of at) for (const k of at) {
    const pts = [], tan = [0, 0, 0];
    tan[ax] = 1;
    for (let i = 0; i <= n; i++) { const p = [0, 0, 0]; p[ax] = -h + 2 * h * i / n; p[(ax + 1) % 3] = j; p[(ax + 2) % 3] = k; pts.push(p); }
    lines.push({ pts, tan });
  }
  return strips(lines);
}
const geos = new Map();
const cached = (key, make) => { let g = geos.get(key); if (!g) geos.set(key, g = make()); return g; };
const box = h => cached(h, () => lattice(Array.from({ length: 2 * h + 1 }, (_, i) => i - h), h, 2 * h * (h > HALF ? 13 : SUB)));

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

/* ---------------- Granelli ---------------- */
// Ognuno scorre lungo il campo con la velocità di fuga √(2|φ|) e, arrivato, riparte altrove in dissolvenza. Punti e tempi sono sparsi: nessun ciclo.
const motes = [];
let moteGeo = null;
function sow(q, ext, cx, cy, first) {
  const z = 2 * Math.random() - 1, a = 2 * Math.PI * Math.random(), c = Math.sqrt(1 - z * z), r = ext * (first ? Math.cbrt(Math.random()) : 0.5 + 0.6 * Math.random());
  q.p = [cx + r * c * Math.cos(a), cy + r * c * Math.sin(a), r * z]; q.d = [0, 0, 0]; q.age = first ? 2 * Math.random() : 0; q.tail = 0;
  return q;
}
function fallMotes(ms, dt, ext, cx, cy) {
  if (!motes.length) for (let i = 0; i < MOTES; i++) motes.push(sow({}, ext, cx, cy, true));
  for (const q of motes) {
    let gx = 0, gy = 0, gz = 0, phi = 0, near = 1e9;
    for (const m of ms) {
      const dx = m.x - q.p[0], dy = m.y - q.p[1], dz = -q.p[2], r = Math.hypot(dx, dy, dz) + 1e-6, k = m.GM / (r * r * r);
      gx += k * dx; gy += k * dy; gz += k * dz; phi += m.GM / r; near = Math.min(near, r / m.r);
    }
    if (near < 1 || q.age > 14) { sow(q, ext, cx, cy, false); continue; }
    const g = Math.hypot(gx, gy, gz) + 1e-9, v0 = SLOW * Math.sqrt(2 * phi), v = v0 / (1 + v0 / 5);   // con masse enormi non diventa una raffica
    q.d = [gx / g, gy / g, gz / g]; q.age += dt; q.tail = Math.min(0.7, 0.42 * v);
    for (let c = 0; c < 3; c++) q.p[c] += q.d[c] * v * dt;
  }
}
function moteMesh() {
  moteGeo ??= strips(Array.from({ length: MOTES }, () => ({ pts: [[0, 0, 0], [0, 0, 0], [0, 0, 0]], tan: [0, 0, 0] })));
  const A = moteGeo.attributes.position, B = moteGeo.attributes.aT, K = moteGeo.attributes.aK;
  motes.forEach((q, i) => {
    const born = Math.min(1, q.age / 1.4);
    for (let v = 0; v < 6; v++) {            // coda sottile, testa piena, punta sfumata
      const b = v < 2 ? q.tail : v < 4 ? 0.16 * q.tail : 0, j = 6 * i + v;
      A.setXYZ(j, q.p[0] - q.d[0] * b, q.p[1] - q.d[1] * b, q.p[2] - q.d[2] * b);
      B.setXYZ(j, A.getX(j) + 0.05 * q.d[0], A.getY(j) + 0.05 * q.d[1], A.getZ(j) + 0.05 * q.d[2]);
      K.setX(j, v === 2 || v === 3 ? born * born * (3 - 2 * born) : 0);
    }
  });
  A.needsUpdate = B.needsUpdate = K.needsUpdate = true;
  return moteGeo;
}

/* ---------------- Cubo della marea ---------------- */
// Un cubo a riposo scelto in modo che, una volta tirato, il suo centro stia sempre a SPOT metri dalla prima massa: più la massa cresce,
// più da lontano arriva e più è allungato. Il punto di partenza si trova scorrendo il campo all'indietro.
const SIDE = 0.42, SPOT = 2.1;
const ALONE = [-0.62, 0.42, 0.66], CROWD = [-0.42, 0.34, 0.84];   // da che parte sta: con più masse quasi sopra la prima
function cubeAt(ms, s) {
  const m = ms[0];
  const f = new THREE.Vector3(...(ms.length > 1 ? CROWD : ALONE)).normalize(), c = new THREE.Vector3(m.x, m.y, 0).addScaledVector(f, ms.length > 1 ? 0.8 * SPOT : SPOT), h = s / (2 * PASSES), d = v3();
  const back = q => { d.set(c.x - q.x, c.y - q.y, c.z); const r = d.length(); c.addScaledVector(d, Math.cbrt(r ** 3 + 3 * q.GM * h) / r - 1); };
  for (let k = 0; k < PASSES; k++) { ms.forEach(back); for (let i = ms.length - 1; i >= 0; i--) back(ms[i]); }
  f.set(c.x - m.x, c.y - m.y, c.z).normalize();
  const e1 = new THREE.Vector3(0, 0, 1).cross(f).normalize(), e2 = f.clone().cross(e1);
  return { c, B: [f, e1, e2].map(e => e.multiplyScalar(SIDE)) };
}

let enter = 0, half = HALF, mid = [0, 0];
const aim = { c: [0, 0], h: HALF };        // riquadro verso cui si va: centro e metà lato, in celle
const shown = new Map();                     // massa mostrata: segue quella vera con un attimo di ritardo, così il reticolo si tende e non scatta
export function gravGridReset() { enter = 0; half = aim.h = HALF; mid = [0, 0]; aim.c = [0, 0]; shown.clear(); motes.length = 0; }

// ms: [{ x, y, GM, r, ramp?, id }] fino a 3 masse nel piano z = 0; quiet: rettangoli
// [x, y, mezza larghezza, mezza altezza] in px dove il reticolo si attenua, in quest'ordine: nomi delle masse, condizione,
// massa di prova (attorno a lei sfuma in largo), punte delle frecce.
// still: niente animazioni, subito la forma finale. flow: granelli. hole: { x, y, rs } devia le linee che gli stanno dietro.
// fall: avanzamento del crollo (0..1). Il reticolo cede di colpo e poi torna com'era: fuori conta solo la massa.
export function gravGrid(ms, { dt = 0, still = false, alpha = 1, gLo, gHi, ramp, quiet = [], flow = true, showCube = true, hole = null, fall = 0 } = {}) {
  if (!st.active || !ms.length || alpha <= 0.004) return;
  enter = still ? 1 : Math.min(1, enter + dt / ENTER);
  for (const id of shown.keys()) if (!ms.some(q => q.id === id)) shown.delete(id);
  const real = ms, first = !shown.size && enter < 1;
  ms = ms.map(q => {
    let v = shown.get(q.id) ?? (enter < 1 ? q.GM : 0);
    v = still ? q.GM : v + (q.GM - v) * (1 - Math.exp(-dt / 0.14));
    shown.set(q.id, v);
    return { ...q, GM: v };
  });
  const gasp = still ? 0 : fall < 0.3 ? fall / 0.3 : (1 - fall) / 0.7, pulse = gasp * gasp * (3 - 2 * gasp);
  const s = PULL * (1 - (1 - enter) ** 3) * (1 + 0.9 * pulse);
  const reach = Math.cbrt(3 * PULL * ms.reduce((a, q) => a + q.GM, 0));        // da quanto lontano la massa ha già preso il reticolo
  // Riquadro: numero di celle e centro interi, così a riposo i bordi sono netti; quando cambiano, gli strati entrano ed escono in dissolvenza.
  const xs = ms.map(q => q.x), ys = ms.map(q => q.y), mids = [xs, ys].map(a => (Math.min(...a) + Math.max(...a)) / 2 / STEP);
  aim.c = aim.c.map((c, i) => (Math.abs(mids[i] - c) > 0.7 ? Math.round(mids[i]) : c));
  const far = Math.max(...ms.map(q => Math.max(Math.abs(q.x / STEP - aim.c[0]), Math.abs(q.y / STEP - aim.c[1])))) + 0.3, room = Math.max(far, reach / 1.18);
  if (room > aim.h) aim.h = Math.min(HALF + 2, HALF + Math.ceil(room - HALF)); else if (aim.h > HALF && room < aim.h - 1.05) aim.h -= 1;
  const k = still || first ? 1 : 1 - Math.exp(-dt / 0.22), go = (v, to) => (Math.abs(to - v) < 0.004 ? to : v + (to - v) * k);
  half = go(half, aim.h); mid = mid.map((v, i) => go(v, aim.c[i]));
  const base = mid.map(Math.round), ext = half * STEP, o = { gLo, gHi, ramp, quiet, hole, s, alpha };

  const mesh = take('gravGrid', ribbon), u = mesh.material.uniforms, moving = mid.some((v, i) => v !== base[i]) ? 1 : 0;
  mesh.geometry = box(HALF + Math.ceil(half - HALF) + moving); mesh.renderOrder = -20; mesh.onAfterRender = CLEAR;
  ink(mesh.material); common(u, ms, o);
  u.uO.value.set(base[0] * STEP, base[1] * STEP, 0); u.uB.value.identity().multiplyScalar(STEP);
  u.uMid.value.set(mid[0] - base[0], mid[1] - base[1], 0); u.uHalf.value = half; u.uExt.value = ext; u.uW.value = 1.7;
  u.uCrowd.value = 1 - 0.38 * Math.min(1, Math.max(0, (reach - 1.3) / 1.6));   // più linee si accendono, meno pesa ciascuna

  if (flow && !still) {
    fallMotes(real, dt, 1.05 * ext, mid[0] * STEP, mid[1] * STEP);
    const m = take('gravMotes', ribbon), w = m.material.uniforms;
    m.geometry = moteMesh(); m.renderOrder = -19; m.material.transparent = true; m.material.depthWrite = false;
    common(w, ms, { ...o, alpha: 0.9 * alpha * enter }); w.uKind.value = 1; w.uW.value = 2.8;
  }
  if (!showCube) return;
  const { c, B } = cubeAt(ms, s), edge = take('gravCube', ribbon), e = edge.material.uniforms, face = take('gravFaces', faces), w = face.material.uniforms;
  edge.geometry = cached('cube', () => lattice([-0.5, 0.5], 0.5, 12)); edge.renderOrder = -18; edge.onAfterRender = CLEAR; face.renderOrder = -17;
  ink(edge.material); common(e, ms, { ...o, alpha: 0.85 * alpha * enter }); common(w, ms, { ...o, alpha: 0.13 * alpha * enter });
  e.uKind.value = 2; e.uW.value = 1.9;
  for (const t of [e, w]) { t.uO.value.copy(c); t.uB.value.set(B[0].x, B[1].x, B[2].x, B[0].y, B[1].y, B[2].y, B[0].z, B[1].z, B[2].z); }
}
