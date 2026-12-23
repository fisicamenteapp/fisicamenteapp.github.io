// Stella viva in WebGL: superficie che ribolle (celle calde e fredde), bordo più scuro del centro, corona. Il colore lo dà la temperatura.
// Nel tema carta è un'incisione: tratti d'inchiostro e raggi. È un riquadro sempre rivolto a chi guarda.
//   starBall({ c, r, rgb, … })      c: centro nella scena, r: raggio (unità della scena), rgb: colore (0…1)
//   shell({ c, r, … })              guscio di gas che si allontana (nebulosa planetaria, resto di supernova)
import * as THREE from '../../vendor/three/three.module.min.js';
import { kit3d } from './manim3d.js';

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
const SHELL = `
  uniform vec3 uC1, uC2, uBg; uniform float uT, uSeed, uDark, uA, uThin, uClump; varying vec2 vP;
  ${NOISE}
  void main() {
    float r = length(vP), a = 0.0; vec3 col = vec3(0.0);
    if (r > 1.25) discard;
    // Guscio sferico sottile visto in trasparenza: la luce si addensa sul bordo (cammino più lungo), rotta in filamenti.
    for (int k = 0; k < 3; k++) {
      float R = 1.0 - 0.13 * float(k), z2 = R * R - r * r; float path = z2 > 0.0 ? uThin / sqrt(z2 + uThin * uThin * 1.5) : exp(z2 / (uThin * uThin * 0.6));
      for (int side = 0; side < 2; side++) {
        vec3 n = vec3(vP, (side == 0 ? 1.0 : -1.0) * sqrt(max(0.0, z2))) / R;
        float f = fbm(n * uClump + uSeed + float(k) * 3.7), g = 1.0 - abs(2.0 * fbm(n * uClump * 1.7 + 2.0 * f + uSeed) - 0.95);
        float d = path * smoothstep(0.55, 1.0, g) * (0.35 + 1.3 * f);
        col += d * mix(uC1, uC2, clamp(float(k) * 0.5 + 0.5 * (f - 0.4), 0.0, 1.0)); a += d;
      }
    }
    if (a < 0.004) discard;
    col /= a; a = 1.0 - exp(-1.15 * a);
    if (uDark < 0.5) { col = mix(col * col * 0.7, uBg, 0.12); a = smoothstep(0.10, 0.75, a); }
    gl_FragColor = vec4(uDark > 0.5 ? col * (0.75 + 0.6 * a) : col, a * uA);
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
export function shell({ c, r, c1, c2, time = 0, seed = 0, thin = 0.16, clump = 3.2, alpha = 1 }) {
  const { st, srgbArr } = kit3d;
  if (!st.active || alpha < 0.01) return;
  const q = quad('starShell', SHELL, () => ({ uC1: v3(), uC2: v3(), uBg: v3(), uT: u1(0), uSeed: u1(0), uDark: u1(1), uA: u1(1), uThin: u1(0.1), uClump: u1(3), uExt: u1(1.25) }), 0), u = q.material.uniforms;
  place(q, c, 1.25 * r);
  u.uC1.value.set(...c1); u.uC2.value.set(...c2); u.uBg.value.set(...srgbArr(st.M.bg)); u.uT.value = time; u.uSeed.value = seed; u.uDark.value = st.dark ? 1 : 0; u.uA.value = alpha; u.uThin.value = thin; u.uClump.value = clump;
}
