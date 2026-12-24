// Stella viva in WebGL: superficie che ribolle (celle calde e fredde), bordo più scuro del centro, corona. Il colore lo dà la temperatura.
// Nel tema carta è un'incisione: tratti d'inchiostro e raggi. È un riquadro sempre rivolto a chi guarda.
//   starBall({ c, r, rgb, … })      c: centro nella scena, r: raggio (unità della scena), rgb: colore (0…1)
//   ejecta({ c, x, … })            filamenti di un'esplosione: una parte ricade e diventa un disco
//   shell({ c, r, … })              guscio di gas che si allontana (nebulosa planetaria, resto di supernova)
import * as THREE from '../../vendor/three/three.module.min.js';
import { kit3d } from './manim3d.js';
import { NEAR_GLSL, B_C, R_IN, R_OUT } from './blackhole.js';

const EXT = 4.2;   // mezzo lato del riquadro in raggi
const NOISE = `
  float h31(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float vn(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(h31(i), h31(i + vec3(1, 0, 0)), f.x), mix(h31(i + vec3(0, 1, 0)), h31(i + vec3(1, 1, 0)), f.x), f.y),
      mix(mix(h31(i + vec3(0, 0, 1)), h31(i + vec3(1, 0, 1)), f.x), mix(h31(i + vec3(0, 1, 1)), h31(i + vec3(1, 1, 1)), f.x), f.y), f.z); }
  float fbm(vec3 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++) { s += a * vn(p); p = p * 2.03 + 7.1; a *= 0.5; } return s; }
`;
const VERT = `varying vec2 vP; uniform float uExt; void main() { vP = position.xy * uExt; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const BALL = `
  uniform vec3 uCol, uBg; uniform float uT, uCell, uDark, uA, uPx, uGlow, uBoil, uWarp; varying vec2 vP;
  ${NOISE}
  void main() {
    float ang = atan(vP.y, vP.x), wob = uWarp * (fbm(vec3(2.0 * cos(ang), 2.0 * sin(ang), 0.25 * uT)) - 0.47), r = length(vP) / (1.0 + wob);
    vec3 col = vec3(0.0); float a = 0.0, edge = 1.0 - smoothstep(1.0 - uPx, 1.0 + 0.4 * uPx, r);
    if (r < 1.0 + uPx) {
      float z = sqrt(max(0.0, 1.0 - r * r)); vec3 n = vec3(vP / max(1.0, r + 1e-4), z);
      float c = cos(0.06 * uT), s = sin(0.06 * uT); n = vec3(c * n.x + s * n.z, n.y, -s * n.x + c * n.z);
      vec3 q = n * uCell; float w = fbm(q + 0.13 * uT), g = fbm(q * 1.6 + 2.2 * w + vec3(0.0, 0.0, 0.1 * uT)), fine = fbm(q * 5.0 - 0.17 * uT);
      float heat = clamp(0.56 + uBoil * (1.25 * (g - 0.47) + 0.75 * (fine - 0.47)), 0.0, 1.0), limb = 0.34 + 0.66 * pow(z, 0.55);
      if (uDark > 0.5) {
        vec3 dark_ = uCol * mix(uCol, vec3(1.0), 0.15) * 0.80, hot = mix(uCol, vec3(1.0), 0.80);
        col = mix(dark_, uCol * 0.98, smoothstep(0.18, 0.60, heat)); col = mix(col, hot, 0.92 * smoothstep(0.46, 0.92, heat)); col *= limb; col = mix(col, col * mix(uCol, vec3(1.0), 0.4), 1.0 - z);   // al bordo si vedono strati più freddi, quindi più rossi
        col += uCol * 0.35 * pow(1.0 - z, 3.0);
      } else {
        // Incisione: linee parallele al bordo che si infittiscono nelle zone fredde e verso il lembo.
        float tone = clamp(0.80 * heat + 0.42 * limb - 0.05, 0.0, 1.0), l = abs(fract((asin(clamp(vP.y, -1.0, 1.0)) * 17.0) + 0.55 * g + 0.25 * w) - 0.5) * 2.0;
        float ink = smoothstep(tone - 0.16, tone + 0.16, l * 0.94 + 0.04);
        col = mix(mix(uBg, uCol, 0.42 + 0.50 * (1.0 - tone)), uCol * uCol * 0.42, 0.55 * ink * (1.0 - tone * 0.45));
        col = mix(uCol * uCol * 0.34, col, smoothstep(0.0, 3.0 * uPx, 1.0 - r));
      }
      a = edge;
    }
    float d = max(0.0, r - 1.0);
    if (uDark > 0.5) {
      float st = fbm(vec3(3.2 * cos(ang), 3.2 * sin(ang), 0.12 * uT) + 0.35 * d), ray = 0.55 + 1.1 * (st - 0.35);
      float glow = uGlow * (0.62 * exp(-5.5 * d) * ray + 0.27 * exp(-1.7 * d) * (0.7 + 0.6 * ray) + 0.05 / (1.0 + 3.0 * d * d)) * (1.0 - smoothstep(0.72, 1.0, length(vP) / ${EXT.toFixed(1)}));
      col = mix(mix(uCol, vec3(1.0), 0.25 * exp(-8.0 * d)) * 1.0, col, a); a = a + (1.0 - a) * clamp(glow, 0.0, 1.0);
    } else {
      float k = fract(ang * 36.0 / 6.2831853), id = mod(floor(ang * 36.0 / 6.2831853 + 36.0), 2.0), len = 0.10 + 0.13 * id;
      float line = (1.0 - smoothstep(0.7 * uPx, 1.7 * uPx, abs(k - 0.5) * r * 6.2831853 / 36.0)) * step(0.06, d) * step(d, 0.06 + len) * uGlow;
      col = mix(uCol * uCol * 0.5, col, a); a = max(a, line * 0.85);
    }
    if (a < 0.004) discard;
    gl_FragColor = vec4(col, a * uA);
  }
`;
// Con un buco nero al centro (uRs > 0) la metà del guscio che gli sta dietro si vede piegata: ogni pixel guarda dove arriva il suo raggio.
const SHELL = `
  uniform vec3 uC1, uC2, uBg; uniform float uDark, uA, uThin, uRs, uD, uWall, uTau, uRag, uGain, uLay; varying vec2 vP;
  uniform sampler2D uMapA, uMapB;
  ${NEAR_GLSL}
  // Direzione → punto della mappa ottaedrica
  vec2 oct(vec3 n) { n /= abs(n.x) + abs(n.y) + abs(n.z); vec2 p = n.z >= 0.0 ? n.xy : (1.0 - abs(n.yx)) * vec2(n.x >= 0.0 ? 1.0 : -1.0, n.y >= 0.0 ? 1.0 : -1.0); return p * 0.5 + 0.5; }
  void main() {
    float r = length(vP), a = 0.0; vec3 col = vec3(0.0);
    if (r > 1.25) discard;
    vec2 back = vP; float seen = 1.0;
    if (uRs > 0.0 && r < 60.0 * uRs) {
      float b = r / uRs, d = 1.0 / uRs, k = d * uD / (uD + d);
      if (b < ${B_C.toFixed(4)}) seen = 0.0; else back = vP * (b - k * bend(b)) / max(b, 1e-4);
    }
    // Guscio sferico sottile visto in trasparenza: la luce si addensa sul bordo (cammino più lungo), rotta in filamenti.
    for (int side = 0; side < 2; side++) {
      vec2 q = side == 0 ? vP : back; if (side == 1 && seen < 0.5) continue;
      float way = side == 0 ? 1.0 : -1.0, l = length(q);
      // Fronte frastagliato: dita di gas più veloci e più lente
      if (uRag > 0.0) q *= max(0.90, 1.0 + uRag * smoothstep(0.25, 0.9, l) * (2.3 * texture2D(uMapB, oct(vec3(q, way * sqrt(max(0.0, 1.0 - l * l))))).b - 1.15));
      for (int k = 0; k < 3; k++) {
        if (float(k) > uLay - 0.5) break;
        float R = 1.0 - 0.13 * float(k), z2 = R * R - dot(q, q), path = z2 > 0.0 ? uThin / sqrt(z2 + uThin * uThin * 1.5) : exp(z2 / (uThin * uThin * 0.6));
        if (path < 0.02) continue;
        vec2 at = oct(vec3(q, way * sqrt(max(0.0, z2)))), fg = k == 0 ? texture2D(uMapA, at).rg : k == 1 ? texture2D(uMapA, at).ba : texture2D(uMapB, at).rg;
        float d = path * smoothstep(0.55, 1.0, fg.y) * (0.35 + 1.3 * fg.x);
        col += d * mix(uC1, uC2, clamp(float(k) * 0.5 + 0.5 * (fg.x - 0.4), 0.0, 1.0)); a += d;
      }
    }
    if (a < 0.004) discard;
    col /= a; a = 1.0 - exp(-1.15 * uTau * a);
    if (uDark < 0.5) { col = mix(col * col * 0.7, uBg, 0.12); a = smoothstep(0.10, 0.75, a); }
    a *= mix(1.0, 0.16, smoothstep(uWall - 130.0, uWall + 15.0, gl_FragCoord.x));   // oltre la parete ci sono formule e diagramma
    if (uDark > 0.5) {                          // rovente: arancio dove il gas è rado, quasi bianco dove è fitto
      float hot = clamp(uGain - 1.0, 0.0, 1.0); col *= 0.75 + 0.6 * a;
      col = mix(col, mix(vec3(0.98, 0.30, 0.05), vec3(1.0, 0.86, 0.60), smoothstep(0.45, 1.0, a)), 0.9 * hot); a = mix(a, 1.0 - (1.0 - a) * (1.0 - a), hot);
    }
    gl_FragColor = vec4(col * a * uA, a * uA);
  }
`;
// Il gas non ribolle: i suoi filamenti si calcolano una volta sola, in due mappe di tutta la sfera. Rifarli a ogni pixel costava 60 ms a fotogramma.
const GAS = `
  uniform float uSeed, uClump, uB; varying vec2 vP;
  ${NOISE}
  float fb3(vec3 p) { return 0.53 * vn(p) + 0.29 * vn(p * 2.03 + 7.1) + 0.18 * vn(p * 4.1 + 3.3); }
  vec2 fil(vec3 n, float k) { float f = fb3(n * uClump + uSeed + k * 3.7); return vec2(f, 1.0 - abs(2.0 * fb3(n * uClump * 1.7 + 2.0 * f + uSeed) - 0.95)); }
  void main() {
    vec3 n = vec3(vP, 1.0 - abs(vP.x) - abs(vP.y));
    if (n.z < 0.0) n.xy = (1.0 - abs(n.yx)) * vec2(n.x >= 0.0 ? 1.0 : -1.0, n.y >= 0.0 ? 1.0 : -1.0);
    n = normalize(n);
    gl_FragColor = uB < 0.5 ? vec4(fil(n, 0.0), fil(n * 0.87, 1.0)) : vec4(fil(n * 0.74, 2.0), (1.5 * fb3(n * 3.0 + uSeed) + 0.8 * fb3(n * 8.0 + uSeed + 5.0) + 0.4) / 2.7, 1.0);
  }
`;
const maps = new Map();
let baker = null;
function gasMaps(R, seed, clump) {
  const id = `${seed}|${clump}`; let m = maps.get(id);
  if (m) return m;
  if (!baker) {
    const mat = new THREE.ShaderMaterial({ uniforms: { uSeed: u1(0), uClump: u1(3), uB: u1(0) }, depthTest: false, vertexShader: 'varying vec2 vP; void main() { vP = position.xy; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: GAS });
    const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat), scene = new THREE.Scene(); q.frustumCulled = false; scene.add(q);
    baker = { mat, scene, cam: new THREE.Camera() };
  }
  const prev = R.getRenderTarget(), u = baker.mat.uniforms; u.uSeed.value = seed; u.uClump.value = clump;
  m = [0, 1].map(b => { const t = new THREE.WebGLRenderTarget(1024, 1024, { depthBuffer: false }); u.uB.value = b; R.setRenderTarget(t); R.render(baker.scene, baker.cam); return t; });
  R.setRenderTarget(prev); maps.set(id, m); return m;
}
// Materiale espulso, a filamenti. Ogni filamento ha la sua traiettoria, funzione del solo istante uX: esce dal centro, e se è lento si ferma, ricade,
// gira sempre più in fretta e si adagia sul piano del disco, a rc raggi di Schwarzschild. I più veloci non tornano.
const EJECTA = `
  uniform float uX, uX0, uR0, uM, uHs, uFall, uPxW, uTail; uniform vec3 uC; uniform vec2 uRes; uniform vec4 uHole;
  attribute vec3 aDir; attribute vec4 aP; attribute vec2 aE; varying float vA, vS, vHeat, vEnd;
  ${NEAR_GLSL}
  vec4 lensed(vec4 v) {
    vec4 h = modelViewMatrix * vec4(uHole.xyz, 1.0); float dls = h.z - v.z;
    if (uHole.w <= 0.0 || dls <= 0.0) return v;
    float Dl = -h.z / uHole.w, d = dls / uHole.w, k = d * Dl / (Dl + d); vec2 off = (v.xy * (h.z / v.z) - h.xy) / uHole.w;
    float s = max(length(off), 1e-4), lo = ${(B_C * 1.0002).toFixed(5)}, hi = max(s, lo) + sqrt(2.0 * k) + 3.0;
    for (int i = 0; i < 11; i++) { float m = 0.5 * (lo + hi); if (m - k * bend(m) > s) hi = m; else lo = m; }
    v.xy += off / s * (0.5 * (lo + hi) - s) * uHole.w * (v.z / h.z); return v;
  }
  // aP: altezza massima (o velocità), raggio finale in r_s, istante di arrivo, 1 = non torna
  vec3 at(float x, out float s) {
    float t = max(0.0, x - uX0), lat = asin(clamp(aDir.z, -1.0, 1.0)), az = atan(aDir.y, aDir.x), r;
    if (aP.w > 0.5 || uFall < 0.5) { s = 0.0; r = uR0 + uM * aP.x * 2.9 * pow(t, 0.8); }
    else {
      float span = aP.z - uX0, om = 15.0 * pow(aP.y / 4.0, -1.5); s = t / span;
      float u = min(s, 1.0), rc = aP.y * uHs;
      r = s < 1.0 ? mix(uR0 * 0.6 * (1.0 - u), rc, u * u) + uM * aP.x * 4.0 * u * (1.0 - u) : rc;
      az += om * (s < 1.0 ? span * pow(u, 5.0) / 5.0 : span / 5.0 + (x - aP.z));
      lat *= 1.0 - smoothstep(0.35, 0.98, s);
    }
    return uC + r * vec3(cos(lat) * cos(az), cos(lat) * sin(az), sin(lat));
  }
  void main() {
    float s, s2, back = uTail * (0.5 + aP.x) * mix(1.0, 0.55, clamp(2.0 * aP.z - 1.0, 0.0, 1.0));
    float x = uX - back * (1.0 - aE.x);
    vec3 p = at(x, s), q = at(x + 0.004, s2);
    vec4 c0 = projectionMatrix * lensed(modelViewMatrix * vec4(p, 1.0)), c1 = projectionMatrix * lensed(modelViewMatrix * vec4(q, 1.0));
    vec2 d = (c1.xy / c1.w - c0.xy / c0.w) * uRes; float l = length(d); d = l > 1e-4 ? d / l : vec2(1.0, 0.0);
    bool gone = aP.w > 0.5 || uFall < 0.5; float age = uX - uX0;
    vA = smoothstep(0.0, 0.03, x - uX0) * (gone ? 1.0 - smoothstep(0.45, 0.95, age) : 1.0 - smoothstep(1.0, 1.35, s));
    vHeat = gone ? 0.55 - 0.4 * smoothstep(0.1, 0.7, age) : 0.30 + 0.70 * max(1.0 - smoothstep(0.0, 0.16, s), smoothstep(0.55, 1.0, s));
    if (uHole.w > 0.0) {                       // ciò che passa davanti all'ombra si attenua: il nero resta leggibile
      vec4 h = modelViewMatrix * vec4(uHole.xyz, 1.0), v = modelViewMatrix * vec4(p, 1.0);
      if (v.z >= h.z) vA *= mix(0.22, 1.0, smoothstep(0.85, 1.15, length(v.xy * (h.z / v.z) - h.xy) / (uHole.w * ${B_C.toFixed(4)})));
    }
    vS = aE.y; vEnd = aE.x;
    c0.xy += vec2(-d.y, d.x) * aE.y * uPxW * (0.2 + 0.8 * smoothstep(0.0, 0.7, aE.x)) * (1.0 - 0.85 * smoothstep(0.75, 1.0, aE.x)) * 2.0 / uRes * c0.w; gl_Position = c0;
  }
`;
const EJECTA_F = `
  uniform float uDark, uA, uWall; varying float vA, vS, vHeat, vEnd;
  void main() {
    float a = vA * uA * (1.0 - vS * vS) * vEnd * vEnd * mix(1.0, 0.16, smoothstep(uWall - 260.0, uWall + 30.0, gl_FragCoord.x)); if (a < 0.004) discard;
    vec3 c = uDark > 0.5 ? mix(mix(vec3(0.55, 0.13, 0.04), vec3(1.0, 0.50, 0.15), smoothstep(0.1, 0.6, vHeat)), vec3(1.0, 0.92, 0.76), smoothstep(0.62, 1.0, vHeat))
      : mix(vec3(0.72, 0.36, 0.10), vec3(0.36, 0.13, 0.03), vHeat);
    gl_FragColor = vec4(c, a * (uDark > 0.5 ? 0.9 : 0.8));
  }
`;
const v3 = () => ({ value: new THREE.Vector3() }), u1 = v => ({ value: v });
function quad(name, frag, uniforms, order) {
  return kit3d.take(name, () => {
    const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: uniforms(), vertexShader: VERT, fragmentShader: frag, transparent: true, depthTest: false, depthWrite: false }));
    q.frustumCulled = false; q.renderOrder = order; return q;
  });
}
function place(q, c, half) {
  const V = kit3d.st.V, B = (a, b, d) => new THREE.Matrix4().makeBasis(new THREE.Vector3(...a), new THREE.Vector3(...b), new THREE.Vector3(...d));
  q.position.set(c[0], c[1], c[2] ?? 0); q.quaternion.setFromRotationMatrix(B(V.r, V.u, V.f)); q.scale.setScalar(half);
}
// cell: quante celle convettive (piccole e tante nel Sole, poche ed enormi in una supergigante); boil: contrasto; warp: quanto è irregolare il bordo.
export function starBall({ c, r, rgb, time = 0, cell = 5, boil = 1, warp = 0, glow = 1, alpha = 1 }) {
  const { st, srgbArr } = kit3d;
  if (!st.active || alpha < 0.01) return;
  const q = quad('starBall', BALL, () => ({ uCol: v3(), uBg: v3(), uT: u1(0), uCell: u1(5), uDark: u1(1), uA: u1(1), uPx: u1(0.01), uGlow: u1(1), uBoil: u1(1), uWarp: u1(0), uExt: u1(EXT) }), 1), u = q.material.uniforms;
  place(q, c, EXT * r);
  u.uCol.value.set(...rgb); u.uBg.value.set(...srgbArr(st.M.bg)); u.uT.value = time; u.uCell.value = cell; u.uDark.value = st.dark ? 1 : 0; u.uA.value = alpha;
  u.uPx.value = st.pxScale / r; u.uGlow.value = glow; u.uBoil.value = boil; u.uWarp.value = warp;
}
// Il gas è sfumato e può coprire tutto lo schermo: tutti i gusci di un fotogramma si disegnano a mezza risoluzione su uno strato, poi composto sotto al resto.
let gas = null;
function gasSlot() {
  const { st, take } = kit3d;
  gas ??= { scene: new THREE.Scene(), pool: [], n: 0, rt: new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false }) };
  if (!st.idx.gasLayer) {
    const m = take('gasLayer', () => {
      const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: { t: { value: null } }, transparent: true, premultipliedAlpha: true, depthTest: false, depthWrite: false,
        vertexShader: 'varying vec2 v; void main() { v = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: 'uniform sampler2D t; varying vec2 v; void main() { gl_FragColor = texture2D(t, v); }' }));
      q.frustumCulled = false; q.renderOrder = 0;
      q.onBeforeRender = (R, _s, cam) => {
        const w = Math.max(2, Math.round(st.w * st.dpr / 2)), h = Math.max(2, Math.round(st.h * st.dpr / 2)), prev = R.getRenderTarget(), cc = R.getClearColor(new THREE.Color()), ca = R.getClearAlpha();
        if (gas.rt.width !== w || gas.rt.height !== h) gas.rt.setSize(w, h);
        R.setRenderTarget(gas.rt); R.setClearColor(0x000000, 0); R.clear(); R.render(gas.scene, cam); R.setRenderTarget(prev); R.setClearColor(cc, ca);
        q.material.uniforms.t.value = gas.rt.texture;
      };
      return q;
    });
    m.position.set(0, 0, 0); gas.n = 0; for (const g of gas.pool) g.visible = false;
  }
  let q = gas.pool[gas.n];
  if (!q) {
    q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ transparent: true, premultipliedAlpha: true, depthTest: false, depthWrite: false, vertexShader: VERT, fragmentShader: SHELL,
      uniforms: { uC1: v3(), uC2: v3(), uBg: v3(), uMapA: { value: null }, uMapB: { value: null }, uDark: u1(1), uA: u1(1), uThin: u1(0.1), uRs: u1(0), uD: u1(100), uWall: u1(1e5), uTau: u1(1), uRag: u1(0), uGain: u1(1), uLay: u1(3), uExt: u1(1.25) } }));
    q.frustumCulled = false; q.renderOrder = gas.pool.length; gas.pool.push(q); gas.scene.add(q);
  }
  gas.n++; q.visible = true; return q;
}
// tau: quanto è opaco (cala mentre si dirada); rag: quanto il fronte è frastagliato; gain: luce in più (tema scuro); layers: 1–3 strati.
// hole: { rs } (raggio di Schwarzschild nelle unità della scena) piega ciò che sta dietro; wall: px oltre cui il gas si attenua.
export function shell({ c, r, c1, c2, seed = 0, thin = 0.16, clump = 3.2, alpha = 1, hole = null, wall = 1e5, tau = 1, rag = 0, gain = 1, layers = 3 }) {
  const { st, srgbArr } = kit3d;
  if (!st.active || alpha < 0.01) return;
  const q = gasSlot(), u = q.material.uniforms, [mapA, mapB] = gasMaps(st.renderer, seed, clump);
  place(q, c, 1.25 * r);
  u.uC1.value.set(...c1); u.uC2.value.set(...c2); u.uBg.value.set(...srgbArr(st.M.bg)); u.uDark.value = st.dark ? 1 : 0; u.uA.value = alpha; u.uThin.value = thin; u.uMapA.value = mapA.texture; u.uMapB.value = mapB.texture;
  u.uRs.value = hole && hole.rs > 1e-3 * r ? hole.rs / r : 0; u.uD.value = hole ? Math.hypot(c[0] - st.camPos[0], c[1] - st.camPos[1], c[2] - st.camPos[2]) / Math.max(1e-6, hole.rs) : 100; u.uWall.value = wall * st.dpr / 2; u.uTau.value = tau; u.uRag.value = rag; u.uGain.value = gain; u.uLay.value = layers;
}

const NE = 1500, CUT = 6;
let strips = null;
function ejectaGeo() {
  if (strips) return strips;
  let k = 77031; const rnd = () => { k = (k * 16807) % 2147483647; return k / 2147483647; };
  // Getti addensati attorno a poche direzioni: un'esplosione vera non è liscia.
  const heads = Array.from({ length: 26 }, () => { const z = 2 * rnd() - 1, a = 6.2832 * rnd(), h = Math.sqrt(1 - z * z); return [h * Math.cos(a), h * Math.sin(a), z, 0.7 + 0.6 * rnd()]; });
  const nv = NE * CUT * 2, dir = new Float32Array(nv * 3), par = new Float32Array(nv * 4), end = new Float32Array(nv * 2), pos = new Float32Array(nv * 3), idx = new Uint16Array(NE * (CUT - 1) * 6);
  let v = 0, n = 0;
  for (let i = 0; i < NE; i++) {
    const h = heads[Math.floor(rnd() * heads.length)], w = rnd() < 0.55 ? 0.28 : 1.6, d = [0, 1, 2].map(m => h[m] + w * (rnd() + rnd() - 1)), l = Math.hypot(...d) || 1;
    const away = rnd() < 0.36 ? 1 : 0, top = (0.30 + 0.85 * rnd()) * h[3], rc = R_IN + 0.4 + (R_OUT - 2.4 - R_IN) * Math.min(1, (top - 0.2) / 1.1) * (0.6 + 0.4 * rnd());
    const land = 0.62 + 0.62 * Math.min(1.25, (top / 1.1) ** 1.5) + 0.06 * rnd();     // chi sale di più torna più tardi
    for (let j = 0; j < CUT; j++) for (const s of [-1, 1]) { dir.set(d.map(q => q / l), v * 3); par.set([away ? 0.45 + 0.75 * rnd() * 0 + 0.75 * ((i * 0.618) % 1) : top, rc, land, away], v * 4); end.set([j / (CUT - 1), s], v * 2); v++; }
    for (let j = 0; j < CUT - 1; j++) { const b = v - CUT * 2 + 2 * j; idx.set([b, b + 1, b + 2, b + 1, b + 3, b + 2], n); n += 6; }
  }
  const g = strips = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aDir', new THREE.BufferAttribute(dir, 3)); g.setAttribute('aP', new THREE.BufferAttribute(par, 4)); g.setAttribute('aE', new THREE.BufferAttribute(end, 2)); g.setIndex(new THREE.BufferAttribute(idx, 1));
  return g;
}
// x: istante; x0: quando parte; r0: raggio da cui parte; m: misura della scena; rs: raggio di Schwarzschild finale, now: adesso; fall: una parte ricade.
export function ejecta({ c, x, x0, r0, m, rs = 0, now = rs, fall = false, alpha = 1, wall = 1e5, width = 1.7 }) {
  const { st, take } = kit3d;
  if (!st.active || alpha < 0.01 || x <= x0) return;
  const q = take('ejecta', () => {
    const e = new THREE.Mesh(ejectaGeo(), new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, vertexShader: EJECTA, fragmentShader: EJECTA_F,
      uniforms: { uX: u1(0), uX0: u1(0), uR0: u1(1), uM: u1(1), uHs: u1(0), uFall: u1(0), uPxW: u1(1.6), uTail: u1(0.05), uC: v3(), uRes: { value: new THREE.Vector2() }, uHole: { value: new THREE.Vector4() }, uDark: u1(1), uA: u1(1), uWall: u1(1e5) } }));
    e.frustumCulled = false; e.renderOrder = -3; return e;
  }), u = q.material.uniforms;
  u.uX.value = x; u.uX0.value = x0; u.uR0.value = r0; u.uM.value = m; u.uHs.value = rs; u.uFall.value = fall ? 1 : 0; u.uPxW.value = width; u.uC.value.set(...c); u.uRes.value.set(st.w, st.h);
  u.uHole.value.set(c[0], c[1], c[2], now > 1e-3 * m ? now : 0); u.uDark.value = st.dark ? 1 : 0; u.uA.value = alpha; u.uWall.value = wall * st.dpr;
}
