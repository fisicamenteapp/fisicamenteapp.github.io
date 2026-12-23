// Motore 3D in stile ManimGL / 3Blue1Brown autentico (Three.js locale offline).
// Riproduce fedelmente gli shader di 3b1b/manim:
//   - finalize_color.wgsl (add_light con reflectiveness, gloss, shadow in sRGB puro, NoToneMapping);
//   - stroke.wgsl (nastri 3D orientati alla camera con anti-aliasing SDF a spessore reale in px);
//   - Arrow / Vector di geometry.py (frecce piatte nastriformi con punta a 60° e Z-buffer);
//   - NumberPlane BLUE_D con faded_line_ratio = 4 + ThreeDAxes lunghi da orizzonte a orizzonte con tacche.

import * as THREE from '../../vendor/three/three.module.min.js';
import { palette, texBox, isAxesShown } from './manim.js';
import { niceStep } from './math.js';
import { FOV_DEG } from './view3d.js';

const st = {
  ready: false,
  failed: false,
  renderer: null,
  scene: null,
  cam: null,
  root: null,
  floorMesh: null,
  floorMat: null,
  w: 1,
  h: 1,
  dpr: 1,
  active: false,
  dark: true,
  P: null,
  V: null,
  M: null,
  D: 100,
  focus: [0, 0, 50, 50],
  camPos: [0, 0, 100],
  pxScale: 1,
  lastFloorStep: null,
  lastFloorUp: 'y',
  lightViewPos: new THREE.Vector3(-80, 95, 90),
  shadowDark: new THREE.Vector3(0, 0, 0),
  shadowLight: new THREE.Vector3(0.17, 0.15, 0.12),
  // Pool per fotogramma (zero GC a 60 fps)
  pools: {},
  idx: {},
  // Cache condivise
  geoCache: new Map(),
  edgePtsCache: new Map(),
  surfMatCache: new Map(),
  flatMatCache: new Map(),
  glowTexCache: new Map(),
  latticeCache: new Map(),
  unitSphere: null,
  sphereWireSegs: null,
  unitCyl: null,
  circleSegs: null,
  mat4: new THREE.Matrix4(),
};

function canvasEl() { return document.getElementById('stage3d'); }

// Converte #RRGGBB direttamente in componenti sRGB [0..1] senza la linearizzazione gamma di THREE.Color,
// così i ShaderMaterial custom emettono esattamente le tinte esadecimali della palette di Manim.
function srgbArr(hex) {
  if (!hex || typeof hex !== 'string' || hex[0] !== '#') return [0.345, 0.769, 0.867];
  if (hex.length === 4) {
    return [1, 2, 3].map(i => parseInt(hex[i] + hex[i], 16) / 255);
  }
  return [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
}
const srgbVec3 = hex => new THREE.Vector3(...srgbArr(hex));

function resolveHex(P, color, structural = false) {
  let raw;
  if (!color) {
    raw = st.M?.text ?? '#ece9e0';
  } else {
    const fromP = P?.col ? P.col(color) : null;
    raw = (fromP && /^#/.test(fromP))
      ? fromP
      : (st.M?.vec?.[color] ?? st.M?.[color] ?? st.M?.body?.[color] ?? fromP ?? color);
  }
  const hex = /^#/.test(raw) ? raw : '#58C4DD';
  // I solidi strutturali (#2a2c33) in ManimGL hanno una tinta blu-ardesia profonda (stile BLUE_E / GREY_E)
  if (structural && st.dark && hex.toLowerCase() === '#2a2c33') return '#15202b';
  return hex;
}

// Quante unità mondo vale 1 pixel CSS alla profondità del punto 3D q (mantiene spessori in px costanti in prospettiva).
function pxWorld(x, y, z = 0) {
  const f = st.V.f, cp = st.camPos;
  const d = Math.max(st.D * 0.08, (cp[0] - x) * f[0] + (cp[1] - y) * f[1] + (cp[2] - z) * f[2]);
  return (d / st.D) * st.pxScale;
}

function ensure() {
  if (st.ready) return true;
  if (st.failed) return false;
  const el = canvasEl();
  if (!el) { st.failed = true; return false; }
  try {
    const renderer = new THREE.WebGLRenderer({
      canvas: el,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.setPixelRatio(st.dpr);
    renderer.setSize(st.w, st.h, false);

    const scene = new THREE.Scene();
    const cam = new THREE.PerspectiveCamera(FOV_DEG, Math.max(1e-3, st.w / Math.max(1, st.h)), 0.1, 1000);
    cam.matrixAutoUpdate = false;

    const root = new THREE.Group();
    scene.add(root);

    const unitSphere = new THREE.SphereGeometry(1, 40, 28);
    const sphereWireSegs = buildSphereSegPairs(1.008, 16, 8);
    const unitCyl = new THREE.CylinderGeometry(1, 1, 1, 36, 1, false);
    const circleSegs = buildCircleSegPairs(1, 56);

    Object.assign(st, {
      ready: true, renderer, scene, cam, root,
      unitSphere, sphereWireSegs, unitCyl, circleSegs,
    });
    initFloor();
    return true;
  } catch (err) {
    console.warn('WebGL non disponibile per manim3d:', err);
    st.failed = true;
    return false;
  }
}

function buildCircleSegPairs(r, segs) {
  const out = new Float32Array(segs * 6);
  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * Math.PI * 2, a1 = ((i + 1) / segs) * Math.PI * 2, o = i * 6;
    out[o] = r * Math.cos(a0); out[o + 1] = r * Math.sin(a0); out[o + 2] = 0;
    out[o + 3] = r * Math.cos(a1); out[o + 4] = r * Math.sin(a1); out[o + 5] = 0;
  }
  return out;
}

// Reticolo SurfaceMesh (meridiani e paralleli) per la sfera unitaria, come SurfaceMesh di three_dimensions.py.
function buildSphereSegPairs(r, meridians, parallels) {
  const list = [];
  const steps = 36;
  for (let m = 0; m < meridians; m++) {
    const phi = (m / meridians) * Math.PI * 2, cp = Math.cos(phi), sp = Math.sin(phi);
    for (let i = 0; i < steps; i++) {
      const t0 = (i / steps) * Math.PI, t1 = ((i + 1) / steps) * Math.PI;
      list.push(
        r * Math.sin(t0) * cp, r * Math.sin(t0) * sp, r * Math.cos(t0),
        r * Math.sin(t1) * cp, r * Math.sin(t1) * sp, r * Math.cos(t1),
      );
    }
  }
  for (let p = 1; p < parallels; p++) {
    const th = (p / parallels) * Math.PI, rr = r * Math.sin(th), zz = r * Math.cos(th);
    for (let i = 0; i < steps; i++) {
      const a0 = (i / steps) * Math.PI * 2, a1 = ((i + 1) / steps) * Math.PI * 2;
      list.push(rr * Math.cos(a0), rr * Math.sin(a0), zz, rr * Math.cos(a1), rr * Math.sin(a1), zz);
    }
  }
  return new Float32Array(list);
}

// Pavimento NumberPlane in GLSL fedele a coordinate_systems.py (BLUE_D #29ABCA + faded_line_ratio = 4).
function initFloor() {
  const floorMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uStep: { value: 1.0 },
      uOrigin: { value: new THREE.Vector2(0, 0) },
      uColor: { value: srgbVec3('#29ABCA') },
      uMajorA: { value: 0.56 },
      uMinorA: { value: 0.17 },
      uRadius: { value: 36.0 },
      uFade: { value: 1.0 },
    },
    vertexShader: `
      uniform float uRadius;
      varying vec2 vPlane;
      void main() {
        vPlane = position.xy * uRadius;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uStep;
      uniform vec2 uOrigin;
      uniform vec3 uColor;
      uniform float uMajorA;
      uniform float uMinorA;
      uniform float uRadius;
      uniform float uFade;
      varying vec2 vPlane;

      float gridLine(vec2 coord, float spacing, float pxWidth) {
        vec2 p = coord / spacing;
        vec2 grid = abs(fract(p - 0.5) - 0.5) / max(fwidth(p), vec2(1e-5));
        float line = min(grid.x, grid.y);
        return 1.0 - smoothstep(0.0, pxWidth, line);
      }

      void main() {
        vec2 rel = vPlane - uOrigin;
        float dist = length(rel);
        float rad = smoothstep(uRadius * 0.96, uRadius * 0.18, dist);
        if (rad <= 0.002) discard;

        // Linee principali (stroke_width ~2) e 4 suddivisioni (faded_line_ratio = 4 di ManimGL)
        float major = gridLine(rel, uStep, 1.55);
        float minor = gridLine(rel, uStep * 0.25, 1.05);

        float subFade = smoothstep(uRadius * 0.68, uRadius * 0.10, dist);
        float alpha = max(major * uMajorA, minor * uMinorA * subFade) * rad * uFade;
        if (alpha <= 0.003) discard;

        gl_FragColor = vec4(uColor, alpha);
      }
    `,
  });
  const floorMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2, 1, 1), floorMat);
  floorMesh.frustumCulled = false;
  floorMesh.renderOrder = -10;
  floorMesh.visible = false;
  st.scene.add(floorMesh);
  st.floorMesh = floorMesh;
  st.floorMat = floorMat;
}

/* ---------------- Materiali Shader ManimGL ---------------- */

// Riproduce finalize_color.wgsl -> add_light(color, point, normal) di 3b1b/manim in view space.
function getSurfaceMat(hex, alpha = 1, shading = [0.30, 0.34, 0.34]) {
  const a = Math.round(Math.max(0, Math.min(1, alpha)) * 100) / 100;
  const shKey = shading.map(v => v.toFixed(2)).join(',');
  const key = `${hex}|${a}|${shKey}|${st.dark ? 1 : 0}`;
  let m = st.surfMatCache.get(key);
  if (m) return m;
  const transparent = a < 0.88;
  m = new THREE.ShaderMaterial({
    transparent,
    depthWrite: !transparent,
    side: transparent ? THREE.DoubleSide : THREE.FrontSide,
    uniforms: {
      uColor: { value: srgbVec3(hex) },
      uShadowColor: { value: st.dark ? st.shadowDark : st.shadowLight },
      uShading: { value: new THREE.Vector3(shading[0], shading[1], shading[2]) },
      uLightViewPos: { value: st.lightViewPos },
      uOpacity: { value: transparent ? a : 1.0 },
    },
    vertexShader: `
      varying vec3 vViewPos;
      varying vec3 vViewNormal;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vViewPos = mv.xyz;
        vViewNormal = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform vec3 uShadowColor;
      uniform vec3 uShading;
      uniform vec3 uLightViewPos;
      uniform float uOpacity;
      varying vec3 vViewPos;
      varying vec3 vViewNormal;

      void main() {
        vec3 n = normalize(vViewNormal);
        if (!gl_FrontFacing) n = -n;
        vec3 to_cam = normalize(-vViewPos);
        vec3 to_light = normalize(uLightViewPos - vViewPos);

        float l_dot_n = dot(to_light, n);
        float bright = max(l_dot_n, 0.0) * uShading.x;
        vec3 refl = reflect(-to_light, n);
        float r_dot_c = clamp(dot(refl, to_cam), -1.0, 1.0);
        bright += uShading.y * exp(-3.0 * pow(1.0 - r_dot_c, 2.0));

        vec3 rgb = mix(uColor, vec3(1.0), clamp(bright, 0.0, 0.84));
        if (l_dot_n < 0.0) {
          rgb = mix(rgb, uShadowColor, clamp(-l_dot_n * uShading.z, 0.0, 0.72));
        }
        gl_FragColor = vec4(rgb, uOpacity);
      }
    `,
  });
  if (st.surfMatCache.size > 260) {
    for (const [k, v] of st.surfMatCache) { v.dispose(); st.surfMatCache.delete(k); if (st.surfMatCache.size <= 180) break; }
  }
  st.surfMatCache.set(key, m);
  return m;
}

// Materiale piatto sRGB puro per frecce Manim e superfici unlit (spicchi di Keplero, piani velati).
function getFlatMat(hex, alpha = 1, polyOffset = 0, writeDepth = null) {
  const a = Math.round(Math.max(0, Math.min(1, alpha)) * 100) / 100;
  const transparent = a < 0.92;
  const dw = writeDepth ?? !transparent;
  const key = `F|${hex}|${a}|${polyOffset}|${dw ? 1 : 0}`;
  let m = st.flatMatCache.get(key);
  if (m) return m;
  m = new THREE.ShaderMaterial({
    transparent,
    depthWrite: dw,
    side: THREE.DoubleSide,
    polygonOffset: polyOffset !== 0,
    polygonOffsetFactor: polyOffset,
    polygonOffsetUnits: polyOffset * 2,
    uniforms: {
      uColor: { value: srgbVec3(hex) },
      uOpacity: { value: a },
    },
    vertexShader: `
      void main() {
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uOpacity;
      void main() {
        gl_FragColor = vec4(uColor, uOpacity);
      }
    `,
  });
  if (st.flatMatCache.size > 260) {
    for (const [k, v] of st.flatMatCache) { v.dispose(); st.flatMatCache.delete(k); if (st.flatMatCache.size <= 180) break; }
  }
  st.flatMatCache.set(key, m);
  return m;
}

// Materiale nastro SDF anti-aliasato (come stroke.wgsl di ManimGL) per linee, contorni, tacche e tratteggi.
function createStrokeMesh() {
  const geo = new THREE.BufferGeometry();
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -2,
    uniforms: {
      uColor: { value: new THREE.Vector3(1, 1, 1) },
      uOpacity: { value: 1.0 },
      uDashed: { value: 0.0 },
      uDash: { value: 7.0 },
      uGap: { value: 6.0 },
    },
    vertexShader: `
      attribute float aSide;
      attribute float aAlpha;
      attribute float aDist;
      varying float vSide;
      varying float vAlpha;
      varying float vDist;
      void main() {
        vSide = aSide;
        vAlpha = aAlpha;
        vDist = aDist;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uDashed;
      uniform float uDash;
      uniform float uGap;
      varying float vSide;
      varying float vAlpha;
      varying float vDist;
      void main() {
        if (uDashed > 0.5) {
          float m = mod(vDist, uDash + uGap);
          if (m > uDash) discard;
        }
        float aa = smoothstep(1.0, 0.28, abs(vSide));
        float a = aa * uOpacity * vAlpha;
        if (a <= 0.003) discard;
        gl_FragColor = vec4(uColor, a);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  return mesh;
}

function getGlowTex(hex) {
  let tex = st.glowTexCache.get(hex);
  if (tex) return tex;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 3, 64, 64, 64);
  gr.addColorStop(0, hex + 'dd');
  gr.addColorStop(0.26, hex + '66');
  gr.addColorStop(0.60, hex + '1c');
  gr.addColorStop(1, hex + '00');
  g.fillStyle = gr;
  g.fillRect(0, 0, 128, 128);
  tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  st.glowTexCache.set(hex, tex);
  return tex;
}

function cachedGeo(key, build) {
  let g = st.geoCache.get(key);
  if (g) return g;
  g = build();
  if (st.geoCache.size > 180) {
    for (const [k, v] of st.geoCache) { v.dispose(); st.geoCache.delete(k); if (st.geoCache.size <= 120) break; }
  }
  st.geoCache.set(key, g);
  return g;
}

function cachedEdgePairs(key, geo, thresholdAngle = 20) {
  let arr = st.edgePtsCache.get(key);
  if (arr) return arr;
  const eg = new THREE.EdgesGeometry(geo, thresholdAngle);
  arr = new Float32Array(eg.attributes.position.array);
  eg.dispose();
  if (st.edgePtsCache.size > 180) {
    for (const k of st.edgePtsCache.keys()) { st.edgePtsCache.delete(k); if (st.edgePtsCache.size <= 120) break; }
  }
  st.edgePtsCache.set(key, arr);
  return arr;
}

function take(type, factory) {
  const pool = st.pools[type] ??= [];
  const i = st.idx[type] ?? 0;
  st.idx[type] = i + 1;
  let obj = pool[i];
  if (!obj) {
    obj = factory();
    st.root.add(obj);
    pool.push(obj);
  }
  obj.visible = true;
  return obj;
}

/* ---------------- Ciclo fotogramma ---------------- */

export function resize3d(w, h, dpr = 1) {
  st.w = Math.max(1, w);
  st.h = Math.max(1, h);
  st.dpr = Math.min(dpr || 1, 2);
  if (!st.ready) return;
  st.renderer.setPixelRatio(st.dpr);
  st.renderer.setSize(st.w, st.h, false);
}

export function begin3dFrame() {
  st.active = false;
  st.lastFloorStep = null;
  for (const k in st.idx) st.idx[k] = 0;
  if (st.floorMesh) st.floorMesh.visible = false;
}

export function hide3d() {
  const el = canvasEl();
  if (el && el.style.display !== 'none') el.style.display = 'none';
  st.active = false;
}

export function sync3d(P, V) {
  if (!ensure()) return false;
  if (P.cam.w !== st.w || P.cam.h !== st.h) resize3d(P.cam.w, P.cam.h, devicePixelRatio || 1);
  st.active = true;
  st.P = P;
  st.V = V;
  const M = st.M = P.M ?? palette(P.c);
  st.dark = !!M.dark;
  st.pxScale = 1 / Math.max(1e-6, P.cam.scale);

  const el = canvasEl();
  if (el.style.display !== 'block') el.style.display = 'block';

  st.scene.background = new THREE.Color(M.bg);

  // Centro ottico sull'area libera della scena (identico a View3D.focusPt)
  const [px0, py0, sx0, sy0] = st.focus = V.focusPt();
  const pz0 = P.cam.cz || 0;
  const D = st.D = V.dist0();
  const r = V.r, u = V.u, f = V.f;
  const px = px0 + f[0] * D, py = py0 + f[1] * D, pz = pz0 + f[2] * D;
  st.camPos = [px, py, pz];

  // Sorgente luminosa in view space: in alto a sinistra davanti alla scena, come [-10, 10, 10] di ManimGL
  st.lightViewPos.set(-0.85 * D, 0.95 * D, 0.88 * D);

  st.cam.fov = FOV_DEG;
  st.cam.aspect = st.w / Math.max(1, st.h);
  st.cam.near = Math.max(1e-4, D * 0.015);
  st.cam.far = Math.max(20, D * 65);
  st.cam.setViewOffset(st.w, st.h, st.w / 2 - sx0, st.h / 2 - sy0, st.w, st.h);
  st.cam.updateProjectionMatrix();

  st.mat4.set(
    r[0], u[0], f[0], px,
    r[1], u[1], f[1], py,
    r[2], u[2], f[2], pz,
    0,    0,    0,    1,
  );
  st.cam.matrixWorld.copy(st.mat4);
  st.cam.matrixWorldInverse.copy(st.mat4).invert();

  return true;
}

export function end3dFrame() {
  if (!st.ready) return;
  if (!st.active) { hide3d(); return; }
  for (const type in st.pools) {
    const pool = st.pools[type], used = st.idx[type] ?? 0;
    for (let i = used; i < pool.length; i++) pool[i].visible = false;
  }
  st.renderer.render(st.scene, st.cam);
}

export const is3dActive = () => st.active;

/* ---------------- Tratti 3D anti-aliasati (stroke.wgsl) ---------------- */

// Disegna M segmenti 3D indipendenti (flat array di 6*M float: x0,y0,z0, x1,y1,z1, ...) con spessore reale in px.
// alphas (opzionale): Float32Array di 2*M float con l'opacità ai due estremi di ogni segmento; dists: per tratteggio.
function drawSegments3d(flatPairs, { color = '#dddddd', widthPx = 1.6, alpha = 1, alphas = null, dashed = false, dashPx = 7, gapPx = 6, transform = null } = {}) {
  const segCount = Math.floor(flatPairs.length / 6);
  if (!st.active || segCount < 1 || alpha <= 0.005) return;
  const hex = resolveHex(st.P, color);
  const mesh = take('stroke', createStrokeMesh);

  const vCount = segCount * 4, iCount = segCount * 6;
  // Buffer riusati da un fotogramma all'altro: crescono solo quando servono più tratti (niente BufferAttribute nuovi
  // a ogni fotogramma, che su iPad farebbero crescere la memoria GPU in attesa del garbage collector).
  const g = mesh.geometry;
  let B = mesh.userData.strokeBuf;
  if (!B || B.cap < segCount) {
    const cap = Math.max(segCount, Math.ceil((B?.cap ?? 0) * 1.5), 64), vc = cap * 4;
    if (B) g.dispose(); // libera subito i buffer GL vecchi
    B = mesh.userData.strokeBuf = {
      cap,
      pos: new THREE.BufferAttribute(new Float32Array(vc * 3), 3),
      side: new THREE.BufferAttribute(new Float32Array(vc), 1),
      vAl: new THREE.BufferAttribute(new Float32Array(vc), 1),
      dist: new THREE.BufferAttribute(new Float32Array(vc), 1),
      idx: new THREE.BufferAttribute(vc > 65535 ? new Uint32Array(cap * 6) : new Uint16Array(cap * 6), 1),
    };
    for (const a of [B.pos, B.side, B.vAl, B.dist, B.idx]) a.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', B.pos);
    g.setAttribute('aSide', B.side);
    g.setAttribute('aAlpha', B.vAl);
    g.setAttribute('aDist', B.dist);
    g.setIndex(B.idx);
  }
  const pos = B.pos.array, side = B.side.array, vAl = B.vAl.array, dist = B.dist.array, idx = B.idx.array;

  const cp = st.camPos;
  const padPx = widthPx * 0.5 + 0.85; // margine per il bordo anti-aliasato
  let cumDist = 0;

  for (let s = 0; s < segCount; s++) {
    const b = s * 6;
    let x0 = flatPairs[b], y0 = flatPairs[b + 1], z0 = flatPairs[b + 2];
    let x1 = flatPairs[b + 3], y1 = flatPairs[b + 4], z1 = flatPairs[b + 5];
    if (transform) {
      [x0, y0, z0] = transform(x0, y0, z0);
      [x1, y1, z1] = transform(x1, y1, z1);
    }
    const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0;
    const segLen = Math.hypot(dx, dy, dz);
    if (segLen < 1e-7) { idx.fill(0, s * 6, s * 6 + 6); continue; } // triangoli degeneri: niente resti del fotogramma prima

    const mx = (x0 + x1) * 0.5, my = (y0 + y1) * 0.5, mz = (z0 + z1) * 0.5;
    const vx = cp[0] - mx, vy = cp[1] - my, vz = cp[2] - mz;
    // Normale laterale = dir × toCam
    let nx = dy * vz - dz * vy, ny = dz * vx - dx * vz, nz = dx * vy - dy * vx;
    let nl = Math.hypot(nx, ny, nz);
    if (nl < 1e-6) { nx = st.V.r[0]; ny = st.V.r[1]; nz = st.V.r[2]; nl = 1; }
    nx /= nl; ny /= nl; nz /= nl;

    const w0 = padPx * pxWorld(x0, y0, z0);
    const w1 = padPx * pxWorld(x1, y1, z1);

    const vo = s * 12, ao = s * 4, io = s * 6;
    pos[vo] = x0 - nx * w0;     pos[vo + 1] = y0 - ny * w0;     pos[vo + 2] = z0 - nz * w0;
    pos[vo + 3] = x0 + nx * w0; pos[vo + 4] = y0 + ny * w0;     pos[vo + 5] = z0 + nz * w0;
    pos[vo + 6] = x1 - nx * w1; pos[vo + 7] = y1 - ny * w1;     pos[vo + 8] = z1 - nz * w1;
    pos[vo + 9] = x1 + nx * w1; pos[vo + 10] = y1 + ny * w1;    pos[vo + 11] = z1 + nz * w1;

    side[ao] = -1; side[ao + 1] = 1; side[ao + 2] = -1; side[ao + 3] = 1;
    const a0 = alphas ? alphas[s * 2] : 1, a1 = alphas ? alphas[s * 2 + 1] : 1;
    vAl[ao] = a0; vAl[ao + 1] = a0; vAl[ao + 2] = a1; vAl[ao + 3] = a1;

    const dPx = segLen / Math.max(1e-7, pxWorld(mx, my, mz));
    dist[ao] = cumDist; dist[ao + 1] = cumDist;
    cumDist += dPx;
    dist[ao + 2] = cumDist; dist[ao + 3] = cumDist;

    idx[io] = ao; idx[io + 1] = ao + 1; idx[io + 2] = ao + 2;
    idx[io + 3] = ao + 1; idx[io + 4] = ao + 3; idx[io + 5] = ao + 2;
  }

  for (const a of [B.pos, B.side, B.vAl, B.dist, B.idx]) a.needsUpdate = true;
  g.setDrawRange(0, iCount);

  const u = mesh.material.uniforms;
  u.uColor.value.set(...srgbArr(hex));
  u.uOpacity.value = alpha;
  u.uDashed.value = dashed ? 1.0 : 0.0;
  u.uDash.value = dashPx;
  u.uGap.value = gapPx;
  mesh.renderOrder = dashed ? 2 : (alphas ? 4 : 3);
}

/* ---------------- Primitive 3D ManimGL ---------------- */

// Registra passo e orientamento dello spazio 3D senza disegnare alcun pavimento/griglia piana:
// lo spazio 3D resta puro (#0B0B0D / #f6f3ea) con i soli ThreeDAxes ortogonali, come nei video 3D di 3Blue1Brown.
export function floor({ up = 'y', step = 1 } = {}) {
  if (!st.active) return;
  st.lastFloorStep = step;
  st.lastFloorUp = up;
  if (st.floorMesh) st.floorMesh.visible = false;
}

// Reticolo volumetrico 3D isotropo (x, y, z) stile 3Blue1Brown: avvolge l'intera inquadratura 3D con celle ariose
// e dissolvenza sferica morbida, dando la sensazione di essere immersi nello spazio tridimensionale senza pavimento.
export function lattice3d({ origin = [0, 0, 0], step = 1, rings = 4, alpha = 1 } = {}) {
  if (!st.active) return;
  const k = st.V.tilt(0.1) * alpha;
  if (k <= 0.005) return;

  let cached = st.latticeCache.get(rings);
  if (!cached) {
    const segs = [];
    const alphas = [];
    const radius = rings * 1.38;
    const alphaAt = (x, y, z) => {
      const r3 = Math.hypot(x, y, z) / radius;
      const fade = Math.max(0, 1 - r3);
      return fade * fade;
    };
    const sub = 1.0;
    const steps = Math.round((2 * rings) / sub);
    for (let axis = 0; axis < 3; axis++) {
      for (let a = -rings; a <= rings; a++) {
        for (let b = -rings; b <= rings; b++) {
          if (a === 0 && b === 0) continue; // gli assi principali sono già disegnati da ThreeDAxes
          for (let i = 0; i < steps; i++) {
            const t0 = -rings + i * sub;
            const t1 = t0 + sub;
            const x0 = axis === 0 ? t0 : a, y0 = axis === 1 ? t0 : (axis === 0 ? a : b), z0 = axis === 2 ? t0 : b;
            const x1 = axis === 0 ? t1 : a, y1 = axis === 1 ? t1 : (axis === 0 ? a : b), z1 = axis === 2 ? t1 : b;
            const a0 = alphaAt(x0, y0, z0);
            const a1 = alphaAt(x1, y1, z1);
            if (a0 < 0.025 && a1 < 0.025) continue;
            segs.push(x0, y0, z0, x1, y1, z1);
            alphas.push(a0, a1);
          }
        }
      }
    }
    cached = {
      pairs: new Float32Array(segs),
      alphas: new Float32Array(alphas),
    };
    st.latticeCache.set(rings, cached);
  }

  const [ox = 0, oy = 0, oz = 0] = origin;
  const stp = Math.max(step || st.lastFloorStep || 1, niceStep(135 / st.P.cam.scale));
  drawSegments3d(cached.pairs, {
    color: st.dark ? '#29ABCA' : '#236B8E',
    widthPx: 1.25,
    alpha: k * (st.dark ? 0.44 : 0.28),
    alphas: cached.alphas,
    transform: (x, y, z) => [ox + x * stp, oy + y * stp, oz + z * stp],
  });
}

// flat (qui, in rod e in prism): corpo piatto alla Manim, tinta unita opaca e contorno netto, senza luci né riflessi.
// Sfera ManimGL con shader add_light, reticolo SurfaceMesh nitido in GREY_A e glow opzionale.
export function sphere(c, r, { color = 'vel', edge = null, alpha = 0.96, spin = 0, spinAxis = 'z', mesh = true, glow = false, flat = false } = {}) {
  if (!st.active || r <= 0 || alpha <= 0.01) return;
  const hex = resolveHex(st.P, color);
  const cx = c[0], cy = c[1], cz = c[2] ?? 0;

  const g = take('sphere', () => {
    const grp = new THREE.Group();
    const s = new THREE.Mesh(st.unitSphere);
    const sp = new THREE.Sprite();
    sp.center.set(0.5, 0.5);
    grp.add(s, sp);
    grp.userData = { s, sp };
    return grp;
  });
  g.position.set(cx, cy, cz);
  g.rotation.set(0, 0, 0);
  if (spin) {
    if (spinAxis === 'x') g.rotation.x = spin;
    else if (spinAxis === 'y') g.rotation.y = spin;
    else g.rotation.z = spin;
  }
  const { s, sp } = g.userData;
  s.scale.setScalar(r);
  s.material = flat ? getFlatMat(hex, alpha, 1) : getSurfaceMat(hex, alpha, glow ? [0.42, 0.45, 0.18] : [0.30, 0.36, 0.34]);
  s.renderOrder = alpha < 0.88 ? 2 : 0;

  if (mesh) {
    const cs = Math.cos(spin), sn = Math.sin(spin);
    const tf = (x, y, z) => {
      let rx = x * r, ry = y * r, rz = z * r;
      if (spin) {
        if (spinAxis === 'x') { const y1 = ry * cs - rz * sn, z1 = ry * sn + rz * cs; ry = y1; rz = z1; }
        else if (spinAxis === 'y') { const x1 = rx * cs + rz * sn, z1 = -rx * sn + rz * cs; rx = x1; rz = z1; }
        else { const x1 = rx * cs - ry * sn, y1 = rx * sn + ry * cs; rx = x1; ry = y1; }
      }
      return [cx + rx, cy + ry, cz + rz];
    };
    const wCol = edge ? resolveHex(st.P, edge) : (st.dark ? '#e6edf3' : '#1b1a17');
    drawSegments3d(st.sphereWireSegs, { color: wCol, widthPx: 1.15, alpha: alpha * (st.dark ? 0.30 : 0.20), transform: tf });
  }

  if (glow && st.dark) {
    sp.visible = true;
    sp.scale.setScalar(r * 5.0);
    let sm = sp.material;
    const tex = getGlowTex(hex);
    if (!sm || sm.map !== tex) {
      sm = sp.material = new THREE.SpriteMaterial({
        map: tex,
        transparent: true,
        opacity: alpha * 0.88,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
    } else {
      sm.opacity = alpha * 0.88;
    }
  } else {
    sp.visible = false;
  }
}

// Cilindro pieno o cavo (anello forato) con shader add_light e contorni SDF nitidi.
export function cylinder(c, r, w, { color = 'solid', edge = null, alpha = 0.92, spin = 0, hollow = false, mark = true, rim = 0.18 } = {}) {
  if (!st.active || r <= 0 || w <= 0 || alpha <= 0.01) return;
  const isStruct = color === 'solid' || color === st.M?.solid;
  const hex = resolveHex(st.P, color, isStruct);
  const edgeHex = resolveHex(st.P, edge ?? (st.dark ? '#d8e2ec' : '#23211c'));
  const cx = c[0], cy = c[1], cz = c[2] ?? 0;
  const cs = Math.cos(spin), sn = Math.sin(spin);
  const tf = (x, y, z) => [cx + x * cs - y * sn, cy + x * sn + y * cs, cz + z];

  if (hollow) {
    const rIn = r * (1 - rim);
    const key = `ring|${r.toFixed(4)}|${rIn.toFixed(4)}|${w.toFixed(4)}`;
    const geo = cachedGeo(key, () => {
      const sh = new THREE.Shape();
      sh.absarc(0, 0, r, 0, Math.PI * 2, false);
      const hole = new THREE.Path();
      hole.absarc(0, 0, rIn, 0, Math.PI * 2, true);
      sh.holes.push(hole);
      const eg = new THREE.ExtrudeGeometry(sh, { depth: w, bevelEnabled: false, curveSegments: 52 });
      eg.translate(0, 0, -w / 2);
      return eg;
    });
    const m = take('hollowMesh', () => new THREE.Mesh());
    m.position.set(cx, cy, cz);
    m.rotation.set(0, 0, spin);
    m.geometry = geo;
    m.material = getSurfaceMat(hex, alpha, isStruct ? [0.22, 0.25, 0.25] : [0.30, 0.36, 0.34]);
    m.renderOrder = alpha < 0.88 ? 2 : 0;

    // Corone di contorno anteriori e posteriori + raggio
    for (const zOff of [-w / 2 - 0.002, w / 2 + 0.002]) {
      drawSegments3d(st.circleSegs, { color: edgeHex, widthPx: 1.5, alpha: alpha * 0.75, transform: (x, y) => tf(x * r, y * r, zOff) });
      drawSegments3d(st.circleSegs, { color: edgeHex, widthPx: 1.3, alpha: alpha * 0.65, transform: (x, y) => tf(x * rIn, y * rIn, zOff) });
    }
    if (mark) {
      const zf = w / 2 + 0.005;
      drawSegments3d([rIn, 0, zf, r, 0, zf], { color: edgeHex, widthPx: 2.2, alpha, transform: tf });
    }
    return;
  }

  const m = take('cylMesh', () => {
    const mesh = new THREE.Mesh(st.unitCyl);
    return mesh;
  });
  m.position.set(cx, cy, cz);
  // unitCyl ha asse lungo Y: ruotiamo di 90° su X per portarlo lungo Z, poi spin attorno a Z
  m.rotation.order = 'ZXY';
  m.rotation.set(Math.PI / 2, 0, spin);
  m.scale.set(r, w, r);
  m.material = getSurfaceMat(hex, alpha, isStruct ? [0.22, 0.25, 0.24] : [0.30, 0.36, 0.34]);
  m.renderOrder = alpha < 0.88 ? 2 : 0;

  drawSegments3d(st.circleSegs, { color: edgeHex, widthPx: 1.55, alpha: alpha * 0.82, transform: (x, y) => tf(x * r, y * r, w / 2 + 0.002) });
  drawSegments3d(st.circleSegs, { color: edgeHex, widthPx: 1.35, alpha: alpha * 0.58, transform: (x, y) => tf(x * r, y * r, -w / 2 - 0.002) });
  if (mark) {
    const zf = w / 2 + 0.005;
    drawSegments3d([0, 0, zf, r, 0, zf], { color: edgeHex, widthPx: 1.9, alpha, transform: tf });
  }
}

// Cilindro pieno di raggio r tra i centri delle basi a e b (asse qualunque), con le due corone di contorno.
// Serve per i corpi orientati liberamente nello spazio, come il magnete a barra.
const _yAxis = new THREE.Vector3(0, 1, 0), _rodDir = new THREE.Vector3();
export function rod(a, b, r, { color = 'solid', edge = null, alpha = 0.92, flat = false } = {}) {
  if (!st.active || r <= 0 || alpha <= 0.01) return;
  const ax = a[0], ay = a[1], az = a[2] ?? 0, dx = b[0] - ax, dy = b[1] - ay, dz = (b[2] ?? 0) - az;
  const len = Math.hypot(dx, dy, dz);
  if (len < 1e-6) return;
  const hex = resolveHex(st.P, color), edgeHex = resolveHex(st.P, edge ?? (st.dark ? '#d8e2ec' : '#23211c'));
  const m = take('rodMesh', () => new THREE.Mesh(st.unitCyl));
  m.geometry = st.unitCyl;
  m.position.set(ax + dx / 2, ay + dy / 2, az + dz / 2);
  m.quaternion.setFromUnitVectors(_yAxis, _rodDir.set(dx / len, dy / len, dz / len));
  m.scale.set(r, len, r);
  m.material = flat ? getFlatMat(hex, alpha, 1) : getSurfaceMat(hex, alpha, [0.30, 0.36, 0.34]);
  m.renderOrder = alpha < 0.88 ? 2 : 0;
  // Base ortonormale perpendicolare all'asse, per le corone delle due basi.
  const ux = dx / len, uy = dy / len, uz = dz / len;
  let e1 = Math.abs(uz) < 0.9 ? [-uy, ux, 0] : [0, -uz, uy];
  const n1 = Math.hypot(...e1); e1 = e1.map(v => v / n1);
  const e2 = [uy * e1[2] - uz * e1[1], uz * e1[0] - ux * e1[2], ux * e1[1] - uy * e1[0]];
  for (const [cx, cy, cz] of [[ax, ay, az], [b[0], b[1], b[2] ?? 0]]) {
    drawSegments3d(st.circleSegs, { color: edgeHex, widthPx: 1.4, alpha: alpha * 0.8,
      transform: (x, y) => [cx + r * (x * e1[0] + y * e2[0]), cy + r * (x * e1[1] + y * e2[1]), cz + r * (x * e1[2] + y * e2[2])] });
  }
  if (flat) {
    // Le due generatrici di contorno viste dalla camera: senza sfumature sono loro a dire dove finisce il cilindro.
    const vx = st.camPos[0] - ax - dx / 2, vy = st.camPos[1] - ay - dy / 2, vz = st.camPos[2] - az - dz / 2;
    const va = vx * ux + vy * uy + vz * uz, wx = vx - va * ux, wy = vy - va * uy, wz = vz - va * uz, wl = Math.hypot(wx, wy, wz);
    if (wl > r * 1.001) {
      const c = r / wl, q = Math.sqrt(1 - c * c), sx = uy * wz - uz * wy, sy = uz * wx - ux * wz, sz = ux * wy - uy * wx;
      for (const sg of [-1, 1]) {
        const ox = r * (c * wx + sg * q * sx) / wl, oy = r * (c * wy + sg * q * sy) / wl, oz = r * (c * wz + sg * q * sz) / wl;
        drawSegments3d([ax + ox, ay + oy, az + oz, b[0] + ox, b[1] + oy, (b[2] ?? 0) + oz], { color: edgeHex, widthPx: 1.6, alpha: alpha * 0.9 });
      }
    }
  }
}

// Prisma estruso lungo z tra z0 e z1 con shader add_light (bassa ombra come VCube/Prism di ManimGL) e spigoli SDF.
export function prism(poly, z0, z1, { color = 'solid', edge = null, alpha = 0.92, flat = false } = {}) {
  if (!st.active || !poly || poly.length < 3 || alpha <= 0.01) return;
  const dz = Math.abs(z1 - z0);
  if (dz < 1e-6) return;
  const zMin = Math.min(z0, z1);
  const isStruct = color === 'solid' || color === st.M?.solid;
  const hex = resolveHex(st.P, color, isStruct);
  const edgeHex = resolveHex(st.P, edge ?? (st.dark ? '#c8d6e5' : st.M.solidEdge));
  const key = 'pr|' + poly.map(([x, y]) => `${x.toFixed(4)},${y.toFixed(4)}`).join(';') + `|${dz.toFixed(4)}`;
  const geo = cachedGeo(key, () => {
    const sh = new THREE.Shape();
    poly.forEach(([x, y], i) => (i ? sh.lineTo(x, y) : sh.moveTo(x, y)));
    sh.closePath();
    return new THREE.ExtrudeGeometry(sh, { depth: dz, bevelEnabled: false });
  });
  const edgePairs = cachedEdgePairs(key + '|ep', geo, 18);

  const m = take('prismMesh', () => new THREE.Mesh());
  m.position.set(0, 0, zMin);
  m.geometry = geo;
  m.material = getSurfaceMat(hex, alpha, flat ? [0.09, 0, 0.16] : isStruct ? [0.13, 0.16, 0.28] : [0.26, 0.34, 0.26]);
  m.renderOrder = alpha < 0.88 ? 2 : 0;

  drawSegments3d(edgePairs, {
    color: edgeHex,
    widthPx: 1.65,
    alpha: Math.min(1, alpha * 0.82),
    transform: (x, y, z) => [x, y, z + zMin],
  });
}

// Freccia nastriforme alla ManimGL (Arrow / Vector di geometry.py): silhouette piatta orientata alla camera
// con punta triangolare a ~60°, colore vivido puro sRGB, contorno scuro di stacco (halo) e Z-buffer attivo.
export function arrow(a, b, { color = 'vel', widthPx = 3.0, tipPx = 14, alpha = 1, dashed = false, halo = true } = {}) {
  if (!st.active || alpha <= 0.01) return;
  const ax = a[0], ay = a[1], az = a[2] ?? 0;
  const bx = b[0], by = b[1], bz = b[2] ?? 0;
  const dx = bx - ax, dy = by - ay, dz = bz - az;
  const len = Math.hypot(dx, dy, dz);
  if (len <= 1e-5) return;

  const hex = resolveHex(st.P, color);
  const ux = dx / len, uy = dy / len, uz = dz / len;
  const sEnd = pxWorld(bx, by, bz), sStart = pxWorld(ax, ay, az);
  const sMid = 0.5 * (sStart + sEnd);

  const minW = halo ? 1.7 : 0.9;
  const minTip = halo ? 12 : 4.5;
  const shaftHalf0 = Math.max(minW, widthPx) * 0.62 * sStart;
  const shaftHalf1 = Math.max(minW, widthPx) * 0.62 * sEnd;
  const tipLen = Math.min(len * 0.45, Math.max(minTip, tipPx) * 1.30 * sEnd);
  const tipHalf = Math.min(len * 0.31, Math.max(shaftHalf1 * 3.15, tipLen * 0.43));
  const stemLen = Math.max(0, len - tipLen);

  const mx = (ax + bx) * 0.5, my = (ay + by) * 0.5, mz = (az + bz) * 0.5;
  const vx = st.camPos[0] - mx, vy = st.camPos[1] - my, vz = st.camPos[2] - mz;
  let sx = uy * vz - uz * vy, sy = uz * vx - ux * vz, sz = ux * vy - uy * vx;
  let sl = Math.hypot(sx, sy, sz);
  if (sl < 1e-6) { sx = st.V.r[0]; sy = st.V.r[1]; sz = st.V.r[2]; sl = 1; }
  sx /= sl; sy /= sl; sz /= sl;

  const tx = ax + ux * stemLen, ty = ay + uy * stemLen, tz = az + uz * stemLen;

  const buildArrowTris = (padWorld) => {
    const sh0 = shaftHalf0 + padWorld, sh1 = shaftHalf1 + padWorld, th = tipHalf + padWorld * 1.3;
    const extStart = padWorld;
    const p0x = ax - ux * extStart, p0y = ay - uy * extStart, p0z = az - uz * extStart;
    const tipX = bx + ux * padWorld * 1.2, tipY = by + uy * padWorld * 1.2, tipZ = bz + uz * padWorld * 1.2;
    if (dashed) {
      return new Float32Array([
        tx - sx * th, ty - sy * th, tz - sz * th,
        tx + sx * th, ty + sy * th, tz + sz * th,
        tipX, tipY, tipZ,
      ]);
    }
    return new Float32Array([
      // Fusto (2 triangoli)
      p0x - sx * sh0, p0y - sy * sh0, p0z - sz * sh0,
      p0x + sx * sh0, p0y + sy * sh0, p0z + sz * sh0,
      tx + sx * sh1,  ty + sy * sh1,  tz + sz * sh1,

      p0x - sx * sh0, p0y - sy * sh0, p0z - sz * sh0,
      tx + sx * sh1,  ty + sy * sh1,  tz + sz * sh1,
      tx - sx * sh1,  ty - sy * sh1,  tz - sz * sh1,
      // Punta triangolare (1 triangolo)
      tx - sx * th, ty - sy * th, tz - sz * th,
      tx + sx * th, ty + sy * th, tz + sz * th,
      tipX, tipY, tipZ,
    ]);
  };

  if (dashed && stemLen > 1e-5) {
    line([[ax, ay, az], [tx, ty, tz]], { color: hex, width: widthPx, alpha, dashed: true, dashPx: 7 });
  }

  // Sottile backstroke del colore di fondo (come set_backstroke in ManimGL) solo attorno al bordo esterno:
  // fMesh scrive nel Z-buffer con polyOffset = -2 (più vicino), quindi hMesh (polyOffset = +2, più lontano)
  // viene scartato dallo Z-test su tutti i pixel interni della freccia e disegna solo il contorno esterno!
  if (halo && alpha >= 0.85) {
    const hMesh = take('arrowHalo', () => {
      const m = new THREE.Mesh(new THREE.BufferGeometry());
      m.frustumCulled = false;
      m.renderOrder = 3;
      return m;
    });
    hMesh.geometry.setAttribute('position', new THREE.BufferAttribute(buildArrowTris(1.6 * sMid), 3));
    hMesh.material = getFlatMat(st.M.bg, 0.78, 2, false);
  }

  const fMesh = take('arrowFill', () => {
    const m = new THREE.Mesh(new THREE.BufferGeometry());
    m.frustumCulled = false;
    m.renderOrder = 5;
    return m;
  });
  fMesh.geometry.setAttribute('position', new THREE.BufferAttribute(buildArrowTris(0), 3));
  fMesh.material = getFlatMat(hex, alpha, -2, alpha >= 0.92);
}

// Polilinea 3D anti-aliasata (continua o tratteggiata).
export function line(pts, { color = 'text', width = 1.8, alpha = 1, dashed = false, dashPx = 7 } = {}) {
  if (!st.active || !pts || pts.length < 2 || alpha <= 0.01) return;
  const n = pts.length - 1;
  const pairs = new Float32Array(n * 6);
  for (let i = 0; i < n; i++) {
    const p = pts[i], q = pts[i + 1], o = i * 6;
    pairs[o] = p[0]; pairs[o + 1] = p[1]; pairs[o + 2] = p[2] ?? 0;
    pairs[o + 3] = q[0]; pairs[o + 4] = q[1]; pairs[o + 5] = q[2] ?? 0;
  }
  drawSegments3d(pairs, { color, widthPx: width, alpha, dashed, dashPx, gapPx: dashPx * 0.85 });
}

// Scia 3D luminosa a nastro orientato verso la camera con sfumatura verso la coda (fadeTail) o profilo custom `alphas`.
export function tube(pts, { color = 'vel', widthPx = 2.6, alpha = 0.95, fadeTail = true, alphas: ptAlphas = null } = {}) {
  if (!st.active || !pts || pts.length < 2 || alpha <= 0.01) return;
  const n = pts.length - 1;
  const pairs = new Float32Array(n * 6);
  const alphas = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    const p = pts[i], q = pts[i + 1], o = i * 6;
    pairs[o] = p[0]; pairs[o + 1] = p[1]; pairs[o + 2] = p[2] ?? 0;
    pairs[o + 3] = q[0]; pairs[o + 4] = q[1]; pairs[o + 5] = q[2] ?? 0;
    alphas[i * 2] = ptAlphas ? ptAlphas[i] : (fadeTail ? 0.12 + 0.88 * (i / n) : 1);
    alphas[i * 2 + 1] = ptAlphas ? ptAlphas[i + 1] : (fadeTail ? 0.12 + 0.88 * ((i + 1) / n) : 1);
  }
  drawSegments3d(pairs, { color, widthPx, alpha, alphas });
}

// StreamLines alla 3Blue1Brown: fascio di filamenti 3D con coda sfumata a cometa (0 → picco luminoso → 0) in un solo batch WebGL.
// Ogni elemento di `filaments` è { a: [x,y,z], b: [x,y,z], alpha? } orientato da coda `a` a testa `b`.
const STREAM_PROF = [0, 0.08, 0.24, 0.56, 1.0, 0.58, 0];
export function streamLines(filaments, { color = 'tension', widthPx = 1.9, alpha = 0.85, glow = false } = {}) {
  if (!st.active || !filaments?.length || alpha <= 0.01) return;
  const sub = STREAM_PROF.length - 1;
  const total = filaments.length * sub;
  const pairs = new Float32Array(total * 6);
  const alphas = new Float32Array(total * 2);
  let idx = 0;
  for (const fl of filaments) {
    const a = fl.a, b = fl.b, fa = fl.alpha ?? 1;
    if (fa <= 0.01) continue;
    for (let i = 0; i < sub; i++) {
      const t0 = i / sub, t1 = (i + 1) / sub;
      const o = idx * 6;
      pairs[o] = a[0] + (b[0] - a[0]) * t0;
      pairs[o + 1] = a[1] + (b[1] - a[1]) * t0;
      pairs[o + 2] = (a[2] ?? 0) + ((b[2] ?? 0) - (a[2] ?? 0)) * t0;
      pairs[o + 3] = a[0] + (b[0] - a[0]) * t1;
      pairs[o + 4] = a[1] + (b[1] - a[1]) * t1;
      pairs[o + 5] = (a[2] ?? 0) + ((b[2] ?? 0) - (a[2] ?? 0)) * t1;
      alphas[idx * 2] = STREAM_PROF[i] * fa;
      alphas[idx * 2 + 1] = STREAM_PROF[i + 1] * fa;
      idx++;
    }
  }
  if (!idx) return;
  const usedPairs = idx === total ? pairs : pairs.subarray(0, idx * 6);
  const usedAlphas = idx === total ? alphas : alphas.subarray(0, idx * 2);
  if (glow) drawSegments3d(usedPairs, { color, widthPx: widthPx * 2.5, alpha: alpha * 0.24, alphas: usedAlphas });
  drawSegments3d(usedPairs, { color, widthPx, alpha, alphas: usedAlphas });
}

// Arco curvo 3D orientato con punta ManimGL (regola della mano destra attorno a un asse 'x', 'y' o 'z'):
// la coda sfuma dolcemente (0.28 → 1.0) e la punta triangolare si orienta lungo la tangente finale.
export function arcArrow(center, r, a0, a1, { axis = 'z', color = 'vel', widthPx = 2.4, tipPx = 11, alpha = 0.9 } = {}) {
  const span = a1 - a0;
  if (!st.active || r <= 1e-5 || Math.abs(span) < 0.06 || alpha <= 0.01) return;
  const cx = center[0], cy = center[1], cz = center[2] ?? 0;
  const ptAt = a => {
    const u = r * Math.cos(a), v = r * Math.sin(a);
    return axis === 'z' ? [cx + u, cy + v, cz] : axis === 'y' ? [cx + u, cy, cz + v] : [cx, cy + u, cz + v];
  };
  const endPt = ptAt(a1);
  const sEnd = pxWorld(endPt[0], endPt[1], endPt[2]);
  const tipWorld = Math.min(r * Math.abs(span) * 0.45, Math.max(10, tipPx) * 1.25 * sEnd);
  const dAng = Math.sign(span) * Math.min(Math.abs(span) * 0.45, tipWorld / Math.max(1e-5, r));
  const aStemEnd = a1 - dAng * 0.85;

  const n = Math.max(16, Math.min(56, Math.ceil(Math.abs(aStemEnd - a0) * 24)));
  const pairs = new Float32Array(n * 6);
  const alphas = new Float32Array(n * 2);
  let pPrev = ptAt(a0);
  for (let i = 0; i < n; i++) {
    const f1 = (i + 1) / n;
    const pNext = ptAt(a0 + (aStemEnd - a0) * f1);
    const o = i * 6;
    pairs[o] = pPrev[0]; pairs[o + 1] = pPrev[1]; pairs[o + 2] = pPrev[2];
    pairs[o + 3] = pNext[0]; pairs[o + 4] = pNext[1]; pairs[o + 5] = pNext[2];
    alphas[i * 2] = 0.28 + 0.72 * (i / n);
    alphas[i * 2 + 1] = 0.28 + 0.72 * f1;
    pPrev = pNext;
  }
  drawSegments3d(pairs, { color, widthPx, alpha, alphas });

  // Tangente esatta in a1 nel verso di percorrenza per orientare la punta ManimGL
  const sg = Math.sign(span), sn = Math.sin(a1), cs = Math.cos(a1);
  const tg = axis === 'z' ? [-sn * sg, cs * sg, 0] : axis === 'y' ? [-sn * sg, 0, cs * sg] : [0, -sn * sg, cs * sg];
  const basePt = [endPt[0] - tg[0] * tipWorld, endPt[1] - tg[1] * tipWorld, endPt[2] - tg[2] * tipWorld];
  arrow(basePt, endPt, { color, widthPx: widthPx * 0.85, tipPx, alpha, halo: false });
}

// Superficie poligonale 3D traslucida (spicchi di Keplero, piani di confine, superfici di rampa).
export function plane(pts, { color = 'muted', alpha = 0.22, borderColor = null, borderAlpha = 0 } = {}) {
  if (!st.active || !pts || pts.length < 3 || alpha <= 0.005) return;
  const hex = resolveHex(st.P, color);
  const n = pts.length;
  const pos = new Float32Array((n - 2) * 9);
  const p0 = pts[0];
  for (let i = 1; i < n - 1; i++) {
    const p1 = pts[i], p2 = pts[i + 1], o = (i - 1) * 9;
    pos[o] = p0[0]; pos[o + 1] = p0[1]; pos[o + 2] = p0[2] ?? 0;
    pos[o + 3] = p1[0]; pos[o + 4] = p1[1]; pos[o + 5] = p1[2] ?? 0;
    pos[o + 6] = p2[0]; pos[o + 7] = p2[1]; pos[o + 8] = p2[2] ?? 0;
  }
  const mesh = take('plane', () => {
    const m = new THREE.Mesh(new THREE.BufferGeometry());
    m.frustumCulled = false;
    m.renderOrder = 1;
    return m;
  });
  mesh.geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  mesh.material = getFlatMat(hex, alpha, 1);

  if (borderColor && borderAlpha > 0.01) {
    line([...pts, pts[0]], { color: borderColor, width: 1.5, alpha: borderAlpha });
  }
}

// ThreeDAxes immersivi alla ManimGL: i tre assi x, y, z attraversano tutto lo spazio da -R a +R sfumando
// solo all'orizzonte, portano tacche regolari ogni step, e piazzano la punta e il nome dentro l'inquadratura.
export function axes({ origin = [0, 0, 0], lx = 3, ly = 3, lz = 2.5, step = null, alpha = 1 } = {}) {
  if (!st.active || !isAxesShown()) return null;
  if (typeof document !== 'undefined' && document.body.classList.contains('clean-capture')) return null;
  const k = st.V.tilt() * alpha;
  if (k < 0.02) return null;

  const stp = step ?? st.lastFloorStep ?? niceStep(85 / st.P.cam.scale);
  const [ox, oy, oz] = origin;
  const czAbs = Math.abs(st.P.cam.cz || 0) + Math.hypot(st.P.cam.cx || 0, st.P.cam.cy || 0);
  const R = Math.max(34 * stp, lx * 4, ly * 4, lz * 4, czAbs * 2.2);
  const col = st.M.axis;
  const dirs = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];

  // 1) Rette lunghissime [-R, +R] suddivise in 28 tratti con dissolvenza all'orizzonte
  const NSEG = 28;
  const axisPairs = new Float32Array(3 * NSEG * 6);
  const axisAlphas = new Float32Array(3 * NSEG * 2);
  let ai = 0;
  const fadeAt = t => {
    const u = Math.max(0, 1 - Math.abs(t) / R);
    return (u * u) * (t >= 0 ? 0.92 : 0.62);
  };
  for (const [dx, dy, dz] of dirs) {
    for (let i = 0; i < NSEG; i++) {
      const t0 = -R + (2 * R * i) / NSEG, t1 = -R + (2 * R * (i + 1)) / NSEG;
      const o = ai * 6;
      axisPairs[o]     = ox + dx * t0; axisPairs[o + 1] = oy + dy * t0; axisPairs[o + 2] = oz + dz * t0;
      axisPairs[o + 3] = ox + dx * t1; axisPairs[o + 4] = oy + dy * t1; axisPairs[o + 5] = oz + dz * t1;
      axisAlphas[ai * 2] = fadeAt(t0);
      axisAlphas[ai * 2 + 1] = fadeAt(t1);
      ai++;
    }
  }
  drawSegments3d(axisPairs, { color: col, widthPx: 1.85, alpha: k, alphas: axisAlphas });

  // 2) Tacche metriche (ticks) lungo tutti e 3 gli assi x, y, z ogni step
  const NTICKS = 16;
  const tickList = [];
  const tickAlphas = [];
  const upAx = st.lastFloorUp;
  // Versore della tacca per ciascun asse: sul pavimento per gli assi orizzontali, orizzontale per quello verticale
  const tickDirs = upAx === 'z'
    ? [[0, 1, 0], [1, 0, 0], st.V.r]
    : [[0, 0, 1], st.V.r, [1, 0, 0]];

  for (let aIdx = 0; aIdx < 3; aIdx++) {
    const [dx, dy, dz] = dirs[aIdx];
    const [tx, ty, tz] = tickDirs[aIdx];
    for (let m = -NTICKS; m <= NTICKS; m++) {
      if (m === 0) continue;
      const t = m * stp;
      const px = ox + dx * t, py = oy + dy * t, pz = oz + dz * t;
      const hw = 4.6 * pxWorld(px, py, pz);
      const fade = Math.max(0, 1 - Math.abs(m) / (NTICKS + 2));
      const ta = fade * fade * (m > 0 ? 0.80 : 0.55);
      if (ta < 0.04) continue;
      tickList.push(
        px - tx * hw, py - ty * hw, pz - tz * hw,
        px + tx * hw, py + ty * hw, pz + tz * hw,
      );
      tickAlphas.push(ta, ta);
    }
  }
  if (tickList.length) {
    drawSegments3d(new Float32Array(tickList), {
      color: col,
      widthPx: 1.4,
      alpha: k,
      alphas: new Float32Array(tickAlphas),
    });
  }

  // 3) Punte direzionali Manim ed etichette ancorate dentro i margini visibili (evitando anche le pillole in alto a sinistra)
  const cam = st.P.cam;
  const pad = cam.padFn?.() ?? { top: 76, right: 24, bottom: 72, left: 24 };
  const sMinX = pad.left + 40, sMaxX = cam.w - pad.right - 52;
  const sMaxY = cam.h - pad.bottom - 42;
  const boxOf = sel => {
    const el = typeof document !== 'undefined' ? document.querySelector(sel) : null;
    return el && !el.classList.contains('hidden') ? el.getBoundingClientRect() : null;
  };
  const pr = boxOf('#pins');
  const fr = boxOf('.formulas');
  const tr = boxOf('#teachRow');
  const hitBox = (rect, sx, sy, m = 22) =>
    rect && rect.width > 8 && rect.height > 8 &&
    sx >= rect.left - m && sx <= rect.right + m &&
    sy >= rect.top - m && sy <= rect.bottom + m;
  const inSafe = (sx, sy) => {
    const topLim = sx < 510 ? pad.top + 82 : pad.top + 38;
    if (sx < sMinX || sx > sMaxX || sy < topLim || sy > sMaxY) return false;
    if (hitBox(pr, sx, sy) || hitBox(fr, sx, sy) || hitBox(tr, sx, sy)) return false;
    return true;
  };
  const [c0, d0] = st.V.S(st.P, ox, oy, oz);
  const tips = [];

  for (let aIdx = 0; aIdx < 3; aIdx++) {
    const [dx, dy, dz] = dirs[aIdx];
    // Campiona lungo il semiasse positivo per trovare il punto più lontano ancora ben dentro il quadro sicuro
    let bestT = null;
    for (let s = 1; s <= 48; s++) {
      const t = (R * 0.65 * s) / 48;
      const [sx, sy] = st.V.S(st.P, ox + dx * t, oy + dy * t, oz + dz * t);
      if (inSafe(sx, sy)) {
        bestT = t;
      } else if (bestT !== null) {
        break;
      }
    }
    if (bestT === null) bestT = [lx, ly, lz][aIdx];
    const ex = ox + dx * bestT, ey = oy + dy * bestT, ez = oz + dz * bestT;
    const [sx, sy] = st.V.S(st.P, ex, ey, ez);
    const Lpx = Math.hypot(sx - c0, sy - d0);
    if (Lpx < 18) { tips.push(null); continue; }

    // Piccola punta Manim sul semiasse positivo (senza rifare il fusto, già disegnato dalla retta continua)
    const backT = Math.max(0, bestT - 15 * pxWorld(ex, ey, ez));
    arrow([ox + dx * backT, oy + dy * backT, oz + dz * backT], [ex, ey, ez], {
      color: col, widthPx: 1.85, tipPx: 11, alpha: 0.92 * k, halo: false,
    });

    const ux = (sx - c0) / Lpx, uy = (sy - d0) / Lpx;
    // Sposta il nome leggermente di lato all'asse così la retta che prosegue non taglia la lettera!
    let nx = -uy, ny = ux;
    if (ny > 0.2) { nx = -nx; ny = -ny; }
    const topLim = sx < 510 ? pad.top + 70 : pad.top + 26;
    tips.push({
      tx: Math.min(sMaxX + 18, Math.max(sMinX - 14, sx + ux * 8 + nx * 16)),
      ty: Math.min(sMaxY + 12, Math.max(topLim, sy + uy * 8 + ny * 16)),
    });
  }
  return tips;
}

/* ---------------- Linee di campo 3D (Cariche e campo elettrico) ---------------- */
// Fascio di linee di campo in un'unica geometria statica: si costruisce una volta sola quando cambiano le linee
// e a ogni fotogramma cambiano solo le uniform (camera, opacità, regia). Il nastro largo widthPx e le punte del
// verso si allargano nel vertex shader in pixel di schermo, il colore segue l'intensità del campo (rampa di 5
// colori della palette, come drawFieldLinesM in 2D) e la profondità si legge dalla nebbia: le linee lontane
// sfumano verso il fondo. Regia "Create": ogni linea si traccia dal seme con un piccolo ritardo (LaggedStart).
//
// lines: [{ pts: Float32Array (x, y, z, …), ramp: Float32Array (0..1 per punto), dir }].
const FL_GEOS = new Map();
const FL_ARROW_H = 9, FL_ARROW_W = 4.2;
// Flusso lungo le linee (stessi valori di FLOW in manim.js): passo relativo al fascio, impulsi al secondo, coda.
const FL_FLOW_SP = 0.085, FL_FLOW_RATE = 0.42;

function buildFieldLineGeo(lines) {
  let nv = 0, ni = 0;
  for (const L of lines) {
    const n = L.pts.length / 3;
    if (n < 2) continue;
    nv += 2 * n + 3; ni += 6 * (n - 1) + 3;
  }
  const pos = new Float32Array(nv * 3), tan = new Float32Array(nv * 3), off = new Float32Array(nv * 2);
  const side = new Float32Array(nv), ramp = new Float32Array(nv), tt = new Float32Array(nv), li = new Float32Array(nv), kind = new Float32Array(nv);
  const phi = new Float32Array(nv);
  // Flusso: spaziatura degli impulsi in unità scena, proporzionale all'estensione del fascio.
  let lo = Infinity, hi = -Infinity;
  for (const L of lines) for (let i = 0; i < L.pts.length; i++) { const v = L.pts[i]; if (v < lo) lo = v; if (v > hi) hi = v; }
  const flowSp = Math.max(1e-3, (hi - lo) * FL_FLOW_SP);
  const idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
  let v = 0, k = 0;
  let curPhi = 0;
  const put = (x, y, z, tx, ty, tz, ox, oy, sd, rp, t, l, kd) => {
    phi[v] = curPhi;
    pos[3 * v] = x; pos[3 * v + 1] = y; pos[3 * v + 2] = z;
    tan[3 * v] = tx; tan[3 * v + 1] = ty; tan[3 * v + 2] = tz;
    off[2 * v] = ox; off[2 * v + 1] = oy;
    side[v] = sd; ramp[v] = rp; tt[v] = t; li[v] = l; kind[v] = kd;
    return v++;
  };
  lines.forEach((L, l) => {
    const P = L.pts, n = P.length / 3;
    if (n < 2) return;
    // Lunghezza cumulata, per la rivelazione progressiva (Create).
    const acc = new Float32Array(n);
    for (let i = 1; i < n; i++) acc[i] = acc[i - 1] + Math.hypot(P[3 * i] - P[3 * i - 3], P[3 * i + 1] - P[3 * i - 2], P[3 * i + 2] - P[3 * i - 1]);
    const tot = acc[n - 1] || 1, v0 = v;
    // Tempo di volo τ = ∫ ds / v (v cresce con l'intensità), come drawFieldLinesM in 2D; fase = dir · τ / passo,
    // con un numero intero di impulsi sulle linee chiuse e uno sfasamento aureo da linea a linea.
    // Una linea può portare la sua fase (L.tau, in unità scena, e L.sp): serve alle linee ricostruite a ogni
    // fotogramma (radiazione), dove la fase deve restare legata al punto di emissione e non alla lunghezza d'arco.
    let tau = L.tau;
    if (!tau) {
      tau = new Float32Array(n);
      for (let i = 1; i < n; i++) tau[i] = tau[i - 1] + (acc[i] - acc[i - 1]) / (0.55 + 0.9 * Math.min(1, Math.max(0, L.ramp[i - 1] ?? 0)));
    }
    const closed = n > 3 && Math.hypot(P[0] - P[3 * n - 3], P[1] - P[3 * n - 2], P[2] - P[3 * n - 1]) < 0.6 * tot / (n - 1) + 1e-9;
    let sp = L.sp ?? flowSp;
    if (closed) sp = tau[n - 1] / Math.max(1, Math.round(tau[n - 1] / sp));
    const dirL = L.dir ?? 1, off = (l * 0.6180339887) % 1;
    for (let i = 0; i < n; i++) {
      curPhi = dirL * tau[i] / sp + off;
      const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1);
      let tx = P[3 * b] - P[3 * a], ty = P[3 * b + 1] - P[3 * a + 1], tz = P[3 * b + 2] - P[3 * a + 2];
      const tl = Math.hypot(tx, ty, tz) || 1;
      tx /= tl; ty /= tl; tz /= tl;
      const x = P[3 * i], y = P[3 * i + 1], z = P[3 * i + 2], r = L.ramp[i] ?? 0, t = acc[i] / tot;
      put(x, y, z, tx, ty, tz, 0, 0, -1, r, t, l, 0);
      put(x, y, z, tx, ty, tz, 0, 0, 1, r, t, l, 0);
    }
    for (let i = 0; i < n - 1; i++) {
      const p = v0 + 2 * i;
      idx[k++] = p; idx[k++] = p + 1; idx[k++] = p + 2;
      idx[k++] = p + 1; idx[k++] = p + 3; idx[k++] = p + 2;
    }
    // Punta del verso a metà linea (nel verso del campo: dir = −1 se la linea va contro il campo).
    const m = Math.max(1, Math.floor(n / 2)), d = L.dir ?? 1;
    let tx = (P[3 * m] - P[3 * m - 3]) * d, ty = (P[3 * m + 1] - P[3 * m - 2]) * d, tz = (P[3 * m + 2] - P[3 * m - 1]) * d;
    const tl = Math.hypot(tx, ty, tz) || 1;
    tx /= tl; ty /= tl; tz /= tl;
    const x = P[3 * m], y = P[3 * m + 1], z = P[3 * m + 2], r = L.ramp[m] ?? 0, t = acc[m] / tot;
    const h = FL_ARROW_H / 2;
    curPhi = 0;
    idx[k++] = put(x, y, z, tx, ty, tz, h, 0, 0, r, t, l, 1);
    idx[k++] = put(x, y, z, tx, ty, tz, -h, FL_ARROW_W, 0, r, t, l, 1);
    idx[k++] = put(x, y, z, tx, ty, tz, -h, -FL_ARROW_W, 0, r, t, l, 1);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aTan', new THREE.BufferAttribute(tan, 3));
  g.setAttribute('aOff', new THREE.BufferAttribute(off, 2));
  g.setAttribute('aSide', new THREE.BufferAttribute(side, 1));
  g.setAttribute('aRamp', new THREE.BufferAttribute(ramp, 1));
  g.setAttribute('aT', new THREE.BufferAttribute(tt, 1));
  g.setAttribute('aLine', new THREE.BufferAttribute(li, 1));
  g.setAttribute('aKind', new THREE.BufferAttribute(kind, 1));
  g.setAttribute('aPhi', new THREE.BufferAttribute(phi, 1));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  return g;
}

function fieldLineGeo(lines) {
  let g = FL_GEOS.get(lines);
  if (g) return g;
  g = buildFieldLineGeo(lines);
  FL_GEOS.set(lines, g);
  // Tiene solo le ultime geometrie (quella mostrata, quella che sfuma e qualche fotogramma di trascinamento).
  while (FL_GEOS.size > 6) {
    const [k0, g0] = FL_GEOS.entries().next().value;
    FL_GEOS.delete(k0); g0.dispose();
  }
  return g;
}

function createFieldLineMesh() {
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: THREE.DoubleSide,
    uniforms: {
      uViewport: { value: new THREE.Vector2(1, 1) },
      uHalfW: { value: 0.9 },
      uRamp: { value: [0, 1, 2, 3, 4].map(() => new THREE.Vector3(1, 1, 1)) },
      uAlpha: { value: 1 },
      uFogNear: { value: 0 }, uFogFar: { value: 1 }, uFogAmt: { value: 0 }, uFogMin: { value: 0.2 },
      uT: { value: 0 }, uRun: { value: 0 }, uLag: { value: 0 },
      uFade: { value: new THREE.Vector4(0, 0, 0, 0) }, uLayer: { value: new THREE.Vector2(1, 1) },
      uFlowT: { value: 0 }, uFlowK: { value: 0 }, uGlow: { value: new THREE.Vector3(1, 1, 1) },
    },
    vertexShader: `
      uniform vec2 uViewport;
      uniform float uHalfW, uAlpha, uFogNear, uFogFar, uFogAmt, uFogMin, uT, uRun, uLag, uFlowT, uFlowK;
      uniform vec3 uRamp[5];
      uniform vec4 uFade;
      uniform vec2 uLayer;
      attribute vec3 aTan;
      attribute vec2 aOff;
      attribute float aSide, aRamp, aT, aLine, aKind, aPhi;
      varying float vSide, vAlpha, vCut, vPhi, vKind;
      varying vec3 vColor;
      float sig(float x) { return 1.0 / (1.0 + exp(-x)); }
      // smooth di Manim (sigmoide riscalata, inflection = 10), come rate.smooth.
      float msmooth(float t) { float e = sig(-5.0); return clamp((sig(10.0 * (t - 0.5)) - e) / (1.0 - 2.0 * e), 0.0, 1.0); }
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vec4 c0 = projectionMatrix * mv;
        vec4 c1 = projectionMatrix * modelViewMatrix * vec4(position + aTan * 0.01, 1.0);
        vec2 hv = uViewport * 0.5;
        vec2 d = c1.xy / c1.w * hv - c0.xy / c0.w * hv;
        float L = length(d);
        d = L > 1e-6 ? d / L : vec2(1.0, 0.0);
        vec2 n = vec2(-d.y, d.x);
        float f = uRun > 0.0 ? (uT <= aLine * uLag ? 0.0 : msmooth((uT - aLine * uLag) / uRun)) : 1.0;
        vec2 off;
        float q = fract(aPhi - uFlowT), pv = q > 0.58 ? pow((q - 0.58) / 0.42, 1.6) : 0.0;
        if (aKind < 0.5) { off = n * aSide * (uHalfW + 0.85 + 0.75 * pv * uFlowK); vCut = aT - f; }
        else { float hs = clamp((f - 0.5) / 0.15, 0.0, 1.0); hs = hs * hs * (3.0 - 2.0 * hs); off = (d * aOff.x + n * aOff.y) * hs; vCut = hs > 0.0 ? -1.0 : 1.0; }
        c0.xy += off / hv * c0.w;
        gl_Position = c0;
        vSide = aSide; vPhi = aPhi; vKind = aKind;
        float fog = clamp((-mv.z - uFogNear) / max(1e-6, uFogFar - uFogNear), 0.0, 1.0);
        vAlpha = uAlpha * mix(1.0, uFogMin, fog * uFogAmt);
        // Dissolvenza radiale nel piano xy (centro, inizio, fine) e strati: a |z| locale = 1 trasparenza e raggio si riducono.
        if (uFade.w > 0.0) {
          float lz = clamp(abs(position.z), 0.0, 1.0), q = mix(1.0, uLayer.y, lz);
          float rd = length((modelMatrix * vec4(position, 1.0)).xy - uFade.xy);
          vAlpha *= mix(1.0, uLayer.x, lz) * (1.0 - smoothstep(uFade.z * q, uFade.w * q, rd));
        }
        float r = clamp(aRamp, 0.0, 1.0) * 4.0;
        if (r < 1.0) vColor = mix(uRamp[0], uRamp[1], r);
        else if (r < 2.0) vColor = mix(uRamp[1], uRamp[2], r - 1.0);
        else if (r < 3.0) vColor = mix(uRamp[2], uRamp[3], r - 2.0);
        else vColor = mix(uRamp[3], uRamp[4], r - 3.0);
      }
    `,
    fragmentShader: `
      uniform float uFlowT, uFlowK;
      uniform vec3 uGlow;
      varying float vSide, vAlpha, vCut, vPhi, vKind;
      varying vec3 vColor;
      void main() {
        if (vCut > 0.0) discard;
        float a = vAlpha * smoothstep(1.0, 0.28, abs(vSide));
        vec3 col = vColor;
        if (uFlowK > 0.0 && vKind < 0.5) {
          // Impulso a cometa: coda che si accende verso la testa, testa netta ma anti-aliasata.
          float q = fract(vPhi - uFlowT);
          float p = pow(clamp((q - 0.58) / 0.42, 0.0, 1.0), 1.6) * (1.0 - smoothstep(0.986, 1.0, q));
          a *= mix(1.0, 0.68 + 0.62 * p, uFlowK);
          col = mix(col, uGlow, p * 0.5 * uFlowK);
        }
        if (a <= 0.003) discard;
        gl_FragColor = vec4(col, min(a, 1.0));
      }
    `,
  });
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  return mesh;
}

// Disegna un fascio di linee. opts: alpha, widthPx, fog (0..1: quanto conta la nebbia), fogNear/fogFar
// (distanze dalla camera in unità scena; di base ±R attorno al centro ottico), create: { t, run, lag } per la regia.
// flow = { t, k }: impulsi che scorrono lungo le linee nel verso del campo (t orologio in s, k presenza 0..1).
// fade = { x, y, r0, r1 }: le linee sfumano tra r0 e r1 dal centro (senza, nessuna dissolvenza); layer = [trasparenza, raggio]
// relativi degli strati a |z| = 1; zScale: scala in z della geometria, per strati che seguono lo zoom senza ricalcoli.
export function fieldLines(lines, { alpha = 1, widthPx = 1.8, fog = 1, fogR = null, fogMin = 0.16, create = null, ramp = null, flow = null, fade = null, layer = null, zScale = 1 } = {}) {
  if (!st.active || !lines?.length || alpha <= 0.004) return;
  const mesh = take('flines', createFieldLineMesh);
  mesh.geometry = fieldLineGeo(lines); mesh.scale.set(1, 1, zScale);
  const u = mesh.material.uniforms, M = st.M;
  u.uViewport.value.set(st.w, st.h);
  u.uHalfW.value = widthPx / 2;
  (ramp ?? M.rampE).forEach((hex, i) => u.uRamp.value[i].set(...srgbArr(hex)));
  u.uAlpha.value = alpha * (M.lineA ?? 0.9);
  if (fade) u.uFade.value.set(fade.x, fade.y, fade.r0, fade.r1); else u.uFade.value.set(0, 0, 0, 0);
  u.uLayer.value.set(layer?.[0] ?? 1, layer?.[1] ?? 1);
  const R = fogR ?? st.D * 0.25;
  u.uFogNear.value = st.D - R; u.uFogFar.value = st.D + R;
  u.uFogAmt.value = fog; u.uFogMin.value = fogMin;
  u.uT.value = create?.t ?? 0; u.uRun.value = create?.run ?? 0; u.uLag.value = create?.lag ?? 0;
  u.uFlowK.value = flow ? Math.max(0, Math.min(1, flow.k ?? 1)) : 0;
  u.uFlowT.value = flow ? (flow.t * FL_FLOW_RATE) % 4096 : 0;
  u.uGlow.value.set(...srgbArr(st.dark ? '#ffffff' : '#0b1416'));
}

/* ---------------- Fiume di spazio 3D (Gullstrand–Painlevé / Campo gravitazionale) ---------------- */
// Reticolo lagrangiano 3D deformato interamente su GPU (zero allocazioni per fotogramma).
// Due strati sfasati di mezzo ciclo (α₀ + α₁ = sin²(πu) + cos²(πu) ≡ 1) creano un flusso continuo
// senza scatti verso le masse; in modalità statica (riduci movimento / istantanea / Flusso spento)
// resta un solo strato congelato a u = 0.55.
//   - 1 massa: forma chiusa esatta di Gullstrand–Painlevé con pavimento liscio C∞ vicino alla sfera.
//   - 2–3 masse: 4 passi RK2 midpoint con softening coerente al raggio, limiter C∞ e gSoft adattivo sulla sella L₁.
const GL_GEOS = new Map();
const GN_GEOS = new Map();

const GL_ADVECT_GLSL = `
  const float PI = 3.14159265359;
  const float EPS_SOFT = 0.08;

  vec4 glMassAt(int i) {
    return i == 0 ? uMasses[0] : (i == 1 ? uMasses[1] : uMasses[2]);
  }
  float glRadAt(int i) {
    return i == 0 ? uRadii.x : (i == 1 ? uRadii.y : uRadii.z);
  }
  float glSoftAt(int i) {
    return max(EPS_SOFT, 0.72 * glRadAt(i));
  }

  vec3 glVel(vec3 x) {
    float phi = 0.0;
    vec3 g = vec3(0.0);
    for (int i = 0; i < 3; i++) {
      if (i >= uCount) break;
      vec4 m = glMassAt(i);
      vec3 d = m.xyz - x;
      float soft = glSoftAt(i);
      float r2 = dot(d, d) + soft * soft;
      float r = sqrt(r2);
      phi -= m.w / r;
      g += (m.w / (r2 * r)) * d;
    }
    float vMag = sqrt(max(0.0, -2.0 * phi));
    float gS = max(0.06, uGSoft);
    float gMag = sqrt(dot(g, g) + gS * gS);
    return vMag * (g / gMag);
  }

  float glMinDist(vec3 p) {
    float dMin = 1e6;
    for (int i = 0; i < 3; i++) {
      if (i >= uCount) break;
      vec3 dm = p - glMassAt(i).xyz;
      float s = glSoftAt(i);
      dMin = min(dMin, sqrt(dot(dm, dm) + s * s));
    }
    return dMin;
  }

  // Limiter C∞ privo di spigoli (anche in dp = 0): preserva la pendenza unitaria per passi piccoli
  // e satura dolcemente a maxStep vicino alle masse senza mai creare gomiti o spuntoni.
  vec3 glLimitStep(vec3 dp, float maxStep) {
    float cap = max(1e-4, maxStep);
    return dp * (cap / sqrt(dot(dp, dp) + cap * cap));
  }

  float glInnerFade(vec3 p) {
    float f = 1.0;
    for (int i = 0; i < 3; i++) {
      if (i >= uCount) break;
      vec4 m = glMassAt(i);
      float ri = glRadAt(i);
      float dist = length(p - m.xyz);
      f *= smoothstep(1.02 * ri, 2.10 * ri, dist);
    }
    return f;
  }

  vec3 glAdvect(vec3 x0, float tau) {
    if (uCount <= 0 || tau <= 0.0) return x0;
    if (uCount == 1) {
      vec4 m = uMasses[0];
      vec3 d = x0 - m.xyz;
      float r0 = max(length(d), 1e-4);
      float rMin = max(0.08, 1.02 * uRadii.x);
      float aMin = rMin * sqrt(rMin);
      float arg = r0 * sqrt(r0) - 1.5 * sqrt(max(0.0, 2.0 * m.w)) * tau;
      // smoothMax(arg, aMin, w) riscritto senza cancellazione numerica: C∞ ovunque e >= aMin.
      float w = 0.55 * aMin;
      float dA = abs(arg - aMin);
      float sArg = max(arg, aMin) + 0.5 * (w * w) / (dA + sqrt(dA * dA + w * w));
      float r = pow(max(sArg, 1e-8), 0.6666667);
      return m.xyz + (r / r0) * d;
    }
    vec3 x = x0;
    float h = tau * 0.25;
    for (int s = 0; s < 4; s++) {
      float dMin = glMinDist(x);
      vec3 dp1 = glLimitStep(0.5 * h * glVel(x), 0.42 * dMin);
      vec3 xm = x + dp1;

      float dMinM = min(dMin, glMinDist(xm));
      vec3 dp2 = glLimitStep(h * glVel(xm), 0.42 * dMinM);
      x = x + dp2;
    }
    return x;
  }

  vec3 glRampColor(float phi) {
    float pAbs = max(0.0, -phi);
    float t = clamp(log(max(pAbs, 1e-5) / max(1e-4, uPhiLo)) / max(1e-4, log(max(uPhiHi, uPhiLo * 2.0) / max(1e-4, uPhiLo))), 0.0, 1.0) * 4.0;
    if (t < 1.0) return mix(uRamp[0], uRamp[1], t);
    if (t < 2.0) return mix(uRamp[1], uRamp[2], t - 1.0);
    if (t < 3.0) return mix(uRamp[2], uRamp[3], t - 2.0);
    return mix(uRamp[3], uRamp[4], t - 3.0);
  }
`;

function buildGravLatticeGeo(ringsXY, ringsZ, step, subdiv) {
  const nx = 2 * ringsXY + 1;
  const nz = 2 * ringsZ + 1;
  const segsXY = 2 * ringsXY * subdiv;
  const segsZ = 2 * ringsZ * subdiv;
  const totalSegs = 2 * (2 * nx * nz * segsXY + nx * nx * segsZ);
  // Quad billboard indipendenti per ogni segmento (4 vertici, 6 indici) con opacità continua per vertice
  // e capsule arrotondate nei giunti per mantenere le curve unite senza fessure né scalini.
  const nv = totalSegs * 4;
  const ni = totalSegs * 6;
  const pos = new Float32Array(nv * 3);
  const next = new Float32Array(nv * 3);
  const side = new Float32Array(nv);
  const end = new Float32Array(nv);
  const layer = new Float32Array(nv);
  const eq = new Float32Array(nv);
  const idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
  const ds = step / subdiv;
  let v = 0, k = 0;

  for (let L = 0; L < 2; L++) {
    for (let axis = 0; axis < 3; axis++) {
      const bLim = axis === 2 ? ringsXY : ringsZ;
      const tLim = axis === 2 ? ringsZ : ringsXY;
      const segs = axis === 2 ? segsZ : segsXY;
      for (let a = -ringsXY; a <= ringsXY; a++) {
        for (let b = -bLim; b <= bLim; b++) {
          const isEq = axis !== 2 && b === 0 ? 1.0 : 0.0;
          for (let i = 0; i < segs; i++) {
            const t = -tLim * step + i * ds;
            const tn = t + ds;
            const x0 = axis === 0 ? t : a * step;
            const y0 = axis === 1 ? t : (axis === 0 ? a * step : b * step);
            const z0 = axis === 2 ? t : b * step;
            const x1 = axis === 0 ? tn : a * step;
            const y1 = axis === 1 ? tn : (axis === 0 ? a * step : b * step);
            const z1 = axis === 2 ? tn : b * step;
            const pBase = v;
            for (let ed = 0; ed <= 1; ed++) {
              for (let sd = -1; sd <= 1; sd += 2) {
                pos[3 * v] = x0; pos[3 * v + 1] = y0; pos[3 * v + 2] = z0;
                next[3 * v] = x1; next[3 * v + 1] = y1; next[3 * v + 2] = z1;
                side[v] = sd;
                end[v] = ed;
                layer[v] = L;
                eq[v] = isEq;
                v++;
              }
            }
            idx[k++] = pBase;     idx[k++] = pBase + 1; idx[k++] = pBase + 2;
            idx[k++] = pBase + 1; idx[k++] = pBase + 3; idx[k++] = pBase + 2;
          }
        }
      }
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aNext', new THREE.BufferAttribute(next, 3));
  g.setAttribute('aSide', new THREE.BufferAttribute(side, 1));
  g.setAttribute('aEnd', new THREE.BufferAttribute(end, 1));
  g.setAttribute('aLayer', new THREE.BufferAttribute(layer, 1));
  g.setAttribute('aEq', new THREE.BufferAttribute(eq, 1));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  return g;
}

function gravLatticeGeo(ringsXY, ringsZ, step, subdiv) {
  const key = `${ringsXY}|${ringsZ}|${step.toFixed(3)}|${subdiv}`;
  let g = GL_GEOS.get(key);
  if (g) return g;
  g = buildGravLatticeGeo(ringsXY, ringsZ, step, subdiv);
  GL_GEOS.set(key, g);
  while (GL_GEOS.size > 6) {
    const [k0, g0] = GL_GEOS.entries().next().value;
    GL_GEOS.delete(k0); g0.dispose();
  }
  return g;
}

function buildGravNodeGeo(ringsXY, ringsZ, step) {
  const nx = 2 * ringsXY + 1;
  const nz = 2 * ringsZ + 1;
  const nv = 2 * nx * nx * nz;
  const pos = new Float32Array(nv * 3);
  const layer = new Float32Array(nv);
  const eq = new Float32Array(nv);
  let v = 0;
  for (let L = 0; L < 2; L++) {
    for (let i = -ringsXY; i <= ringsXY; i++) {
      for (let j = -ringsXY; j <= ringsXY; j++) {
        for (let k = -ringsZ; k <= ringsZ; k++) {
          pos[3 * v] = i * step; pos[3 * v + 1] = j * step; pos[3 * v + 2] = k * step;
          layer[v] = L;
          eq[v] = k === 0 ? 1.0 : 0.0;
          v++;
        }
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aLayer', new THREE.BufferAttribute(layer, 1));
  g.setAttribute('aEq', new THREE.BufferAttribute(eq, 1));
  return g;
}

function gravNodeGeo(ringsXY, ringsZ, step) {
  const key = `${ringsXY}|${ringsZ}|${step.toFixed(3)}`;
  let g = GN_GEOS.get(key);
  if (g) return g;
  g = buildGravNodeGeo(ringsXY, ringsZ, step);
  GN_GEOS.set(key, g);
  while (GN_GEOS.size > 6) {
    const [k0, g0] = GN_GEOS.entries().next().value;
    GN_GEOS.delete(k0); g0.dispose();
  }
  return g;
}

function makeGravUniforms() {
  return {
    uMasses: { value: [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()] },
    uRadii: { value: new THREE.Vector3(0.3, 0.3, 0.3) },
    uCount: { value: 0 },
    uTime: { value: 0 },
    uCycle: { value: 3.2 },
    uTauMax: { value: 0.55 },
    uStep: { value: 0.2 },
    uGSoft: { value: 0.06 },
    uStaticMode: { value: 0 },
    uResolution: { value: new THREE.Vector2(1, 1) },
    uDpr: { value: 1 },
    uDark: { value: 1 },
    uAlpha: { value: 1 },
    uRMax: { value: 6.4 },
    uFogNear: { value: 1 },
    uFogFar: { value: 2 },
    uPhiLo: { value: 1 },
    uPhiHi: { value: 10 },
    uRamp: { value: [0, 1, 2, 3, 4].map(() => new THREE.Vector3(1, 1, 1)) },
  };
}

function createGravLatticeMesh() {
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: THREE.DoubleSide,
    uniforms: makeGravUniforms(),
    vertexShader: `
      uniform vec4 uMasses[3];
      uniform vec3 uRadii;
      uniform int uCount;
      uniform float uTime, uCycle, uTauMax, uStep, uGSoft, uStaticMode, uDark, uAlpha, uRMax, uFogNear, uFogFar, uPhiLo, uPhiHi;
      uniform vec2 uResolution;
      uniform vec3 uRamp[5];
      attribute vec3 aNext;
      attribute float aSide, aEnd, aLayer, aEq;
      varying float vSide, vEq, vAlpha, vAlong, vLen;
      varying vec3 vColor;
      ${GL_ADVECT_GLSL}
      void main() {
        if (uStaticMode > 0.5 && aLayer > 0.5) {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          vAlpha = 0.0; vSide = aSide; vEq = aEq; vAlong = 0.0; vLen = 0.0; vColor = vec3(0.0);
          return;
        }
        float u = uStaticMode > 0.5 ? 0.55 : fract(uTime / max(0.1, uCycle) + 0.5 * aLayer);
        float sP = sin(PI * u);
        float layerAlpha = uStaticMode > 0.5 ? 1.0 : sP * sP;
        float tau = u * uTauMax;

        vec3 p0 = glAdvect(position, tau);
        vec3 p1 = glAdvect(aNext, tau);
        float segLen = length(p1 - p0);
        // Sfumatura continua per vertice (sia vicino alle masse sia sul bordo radiale esterno),
        // e taglio anti-spuntone solo oltre lo stiramento estremo (es. cavallo della separatrice L₁).
        float endFade0 = smoothstep(uRMax, 0.76 * uRMax, length(p0)) * glInnerFade(p0);
        float endFade1 = smoothstep(uRMax, 0.76 * uRMax, length(p1)) * glInnerFade(p1);
        float stretchFade = smoothstep(8.0 * uStep, 5.0 * uStep, segLen);
        float maxSegFade = layerAlpha * stretchFade * max(endFade0, endFade1);
        // Scarto uniforme per tutti e 4 i vertici del quad (mai sul singolo estremo).
        if (maxSegFade <= 0.004 || segLen < 1e-5) {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          vAlpha = 0.0; vSide = aSide; vEq = aEq; vAlong = 0.0; vLen = 0.0; vColor = vec3(0.0);
          return;
        }
        vec3 pEnd = mix(p0, p1, aEnd);
        float fadeAll = layerAlpha * stretchFade * mix(endFade0, endFade1, aEnd);

        float phi = 0.0;
        for (int i = 0; i < 3; i++) {
          if (i >= uCount) break;
          vec4 m = glMassAt(i);
          float dist = length(pEnd - m.xyz);
          float soft = glSoftAt(i);
          phi -= m.w / sqrt(dist * dist + soft * soft);
        }

        vec4 mv0 = modelViewMatrix * vec4(p0, 1.0);
        vec4 mv1 = modelViewMatrix * vec4(p1, 1.0);
        vec4 c0 = projectionMatrix * mv0;
        vec4 c1 = projectionMatrix * mv1;
        if (c0.w <= 1e-4 || c1.w <= 1e-4) {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          vAlpha = 0.0; vSide = aSide; vEq = aEq; vAlong = 0.0; vLen = 0.0; vColor = vec3(0.0);
          return;
        }
        vec2 hv = uResolution * 0.5;
        vec2 d = c1.xy / c1.w * hv - c0.xy / c0.w * hv;
        float L = length(d);
        d = L > 1e-4 ? d / L : vec2(1.0, 0.0);
        vec2 n = vec2(-d.y, d.x);
        float halfW = (aEq > 0.5 ? 1.9 : 1.15) * 0.5;
        float pad = halfW + 0.85;
        float ext = max(0.75, halfW * 0.8);
        vec4 mv = aEnd < 0.5 ? mv0 : mv1;
        vec4 c = aEnd < 0.5 ? c0 : c1;
        c.xy += (n * aSide * pad + d * (aEnd < 0.5 ? -ext : ext)) / hv * c.w;
        gl_Position = c;

        float fog = clamp((-mv.z - uFogNear) / max(1e-6, uFogFar - uFogNear), 0.0, 1.0);
        float depthFade = mix(1.0, 0.22, fog);
        float eqBoost = aEq > 0.5 ? 1.48 : 0.72;
        float themeA = uDark > 0.5 ? 0.64 : 0.56;

        vSide = aSide;
        vEq = aEq;
        vAlong = aEnd < 0.5 ? -ext : L + ext;
        vLen = L;
        vColor = glRampColor(phi);
        vAlpha = uAlpha * themeA * eqBoost * fadeAll * depthFade;
      }
    `,
    fragmentShader: `
      varying float vSide, vEq, vAlpha, vAlong, vLen;
      varying vec3 vColor;
      void main() {
        if (vAlpha <= 0.003) discard;
        float halfW = (vEq > 0.5 ? 1.9 : 1.15) * 0.5;
        float pad = halfW + 0.85;
        float dxCap = max(0.0, max(-vAlong, vAlong - vLen));
        float dyCap = abs(vSide) * pad;
        float distPx = length(vec2(dxCap, dyCap));
        float aa = 1.0 - smoothstep(max(0.0, halfW - 0.32), pad, distPx);
        float a = vAlpha * aa;
        if (a <= 0.003) discard;
        gl_FragColor = vec4(vColor, min(a, 1.0));
      }
    `,
  });
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;
  return mesh;
}

function createGravNodePoints() {
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: true,
    uniforms: makeGravUniforms(),
    vertexShader: `
      uniform vec4 uMasses[3];
      uniform vec3 uRadii;
      uniform int uCount;
      uniform float uTime, uCycle, uTauMax, uGSoft, uStaticMode, uDpr, uDark, uAlpha, uRMax, uFogNear, uFogFar, uPhiLo, uPhiHi;
      uniform vec3 uRamp[5];
      attribute float aLayer, aEq;
      varying float vAlpha;
      varying vec3 vColor;
      ${GL_ADVECT_GLSL}
      void main() {
        if (uStaticMode > 0.5 && aLayer > 0.5) {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          gl_PointSize = 0.0;
          vAlpha = 0.0; vColor = vec3(0.0);
          return;
        }
        float u = uStaticMode > 0.5 ? 0.55 : fract(uTime / max(0.1, uCycle) + 0.5 * aLayer);
        float sP = sin(PI * u);
        float layerAlpha = uStaticMode > 0.5 ? 1.0 : sP * sP;
        float tau = u * uTauMax;

        vec3 p = glAdvect(position, tau);
        float outerFade = smoothstep(uRMax, 0.76 * uRMax, length(p));
        float innerFade = glInnerFade(p);
        float fadeAll = layerAlpha * outerFade * innerFade;
        if (fadeAll <= 0.004) {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          gl_PointSize = 0.0;
          vAlpha = 0.0; vColor = vec3(0.0);
          return;
        }
        float phi = 0.0;
        for (int i = 0; i < 3; i++) {
          if (i >= uCount) break;
          vec4 m = glMassAt(i);
          float dist = length(p - m.xyz);
          float soft = glSoftAt(i);
          phi -= m.w / sqrt(dist * dist + soft * soft);
        }

        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        float sz = aEq > 0.5 ? 4.0 : 2.6;
        gl_PointSize = (sz + 1.6) * uDpr;

        float fog = clamp((-mv.z - uFogNear) / max(1e-6, uFogFar - uFogNear), 0.0, 1.0);
        float depthFade = mix(1.0, 0.22, fog);
        float eqBoost = aEq > 0.5 ? 1.45 : 0.72;
        float themeA = uDark > 0.5 ? 0.85 : 0.68;

        vColor = glRampColor(phi);
        vAlpha = uAlpha * themeA * eqBoost * fadeAll * depthFade;
      }
    `,
    fragmentShader: `
      varying float vAlpha;
      varying vec3 vColor;
      void main() {
        if (vAlpha <= 0.003) discard;
        float d = length(gl_PointCoord - vec2(0.5)) * 2.0;
        float aa = 1.0 - smoothstep(0.45, 0.96, d);
        float a = vAlpha * aa;
        if (a <= 0.003) discard;
        gl_FragColor = vec4(vColor, min(a, 1.0));
      }
    `,
  });
  const pts = new THREE.Points(new THREE.BufferGeometry(), mat);
  pts.frustumCulled = false;
  pts.renderOrder = 2;
  return pts;
}

const GL_RAMP_DARK = ['#1E4D6B', '#2886A8', '#33C3E0', '#E8B645', '#FFE07A'];
const GL_RAMP_LIGHT = ['#6B8FA3', '#2A7696', '#148494', '#D47B14', '#C43D1F'];

function applyGravUniforms(u, masses, { cycle, tauMax, segStep, gSoft, time, staticMode, alpha, rMax, fogNear, fogFar, phiLo, phiHi, ramp }) {
  const n = Math.min(3, masses.length);
  u.uCount.value = n;
  let r0 = 0.3, r1 = 0.3, r2 = 0.3;
  for (let i = 0; i < 3; i++) {
    const m = masses[i];
    if (m && i < n) {
      u.uMasses.value[i].set(m.x, m.y, m.z ?? 0, m.GM ?? m.m ?? 0);
      const rr = m.r ?? 0.3;
      if (i === 0) r0 = rr; else if (i === 1) r1 = rr; else r2 = rr;
    } else {
      u.uMasses.value[i].set(0, 0, 0, 0);
    }
  }
  u.uRadii.value.set(r0, r1, r2);
  u.uTime.value = time;
  u.uCycle.value = cycle;
  u.uTauMax.value = tauMax;
  u.uStep.value = segStep;
  u.uGSoft.value = gSoft;
  u.uStaticMode.value = staticMode ? 1.0 : 0.0;
  u.uResolution.value.set(st.w, st.h);
  u.uDpr.value = st.dpr;
  u.uDark.value = st.dark ? 1.0 : 0.0;
  u.uAlpha.value = alpha;
  u.uRMax.value = rMax;
  u.uFogNear.value = fogNear;
  u.uFogFar.value = fogFar;
  u.uPhiLo.value = phiLo;
  u.uPhiHi.value = phiHi;
  ramp.forEach((hex, i) => u.uRamp.value[i].set(...srgbArr(hex)));
}

// Disegna il reticolo gravitazionale 3D "Fiume di spazio" (Gullstrand–Painlevé).
// masses: [{ x, y, z?, GM|m, r? }, ...] (fino a 3 masse).
export function gravLattice(masses, {
  rings = 2,
  ringsXY = null,
  ringsZ = null,
  step = 2.0,
  subdiv = 12,
  cycle = 3.2,
  tauMax = null,
  time = 0,
  staticMode = false,
  alpha = 1,
  rMax = null,
  nodes = true,
  fogR = null,
  ramp = null,
  phiLo = null,
  phiHi = null,
} = {}) {
  if (!st.active || !masses?.length || alpha <= 0.004) return;
  const rXY = Math.max(1, Math.round(ringsXY ?? rings));
  const rZ = Math.max(0, Math.round(ringsZ ?? Math.min(rXY, 2)));
  const list = masses.slice(0, 3);
  const mTot = list.reduce((s, q) => s + Math.max(0, q.GM ?? q.m ?? 0), 0) || 1;
  const halfExtent = rXY * step;
  const rMaxEff = rMax ?? halfExtent * 1.15;
  const vChar = Math.sqrt(2 * mTot / 3.0);
  const tauEff = tauMax ?? Math.min(2.4, (0.88 * step) / Math.max(0.25, vChar));
  let gSoft = 0.06;
  if (list.length >= 2) {
    let sumD = 0, pairs = 0;
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        sumD += Math.hypot(list[i].x - list[j].x, list[i].y - list[j].y, (list[i].z ?? 0) - (list[j].z ?? 0));
        pairs++;
      }
    }
    const sepEff = Math.max(1.5, sumD / Math.max(1, pairs));
    gSoft = Math.max(0.06, 0.55 * mTot / (sepEff * sepEff));
  }
  const R = fogR ?? Math.max(rMaxEff * 1.25, st.D * 0.45);
  const shared = {
    cycle,
    tauMax: tauEff,
    segStep: step / Math.max(1, subdiv),
    gSoft,
    time,
    staticMode,
    alpha,
    rMax: rMaxEff,
    fogNear: st.D - R * 0.35,
    fogFar: st.D + R * 1.15,
    phiLo: phiLo ?? mTot / (rMaxEff * 1.15),
    phiHi: phiHi ?? mTot / 0.85,
    ramp: ramp ?? (st.dark ? GL_RAMP_DARK : GL_RAMP_LIGHT),
  };

  const mesh = take('gravLattice', createGravLatticeMesh);
  mesh.geometry = gravLatticeGeo(rXY, rZ, step, subdiv);
  applyGravUniforms(mesh.material.uniforms, list, shared);

  if (nodes) {
    const pts = take('gravNodes', createGravNodePoints);
    pts.geometry = gravNodeGeo(rXY, rZ, step);
    applyGravUniforms(pts.material.uniforms, list, shared);
  }
}

/* ---------------- Superficie z = f(x, y) con vertexColors e griglia UV ---------------- */

const SURF_RAMP_DARK_DEF = ['#1C3E73', '#29ABCA', '#5CD0B3', '#F0C84B', '#E55A4E'];
const SURF_RAMP_LIGHT_DEF = ['#1E427A', '#197D9B', '#1F8A6B', '#C98A12', '#C23B2B'];

function getSurfaceVertexMat(opacity = 0.88, depthWrite = null) {
  const a = Math.round(Math.max(0.05, Math.min(1, opacity)) * 100) / 100;
  const transparent = a < 0.98;
  const dw = depthWrite ?? (a >= 0.65);
  const key = `SURF_VC|${a}|${dw ? 1 : 0}|${st.dark ? 1 : 0}`;
  let m = st.surfMatCache.get(key);
  if (m) return m;
  m = new THREE.ShaderMaterial({
    transparent,
    depthWrite: dw,
    side: THREE.DoubleSide,
    uniforms: {
      uShadowColor: { value: st.dark ? st.shadowDark : st.shadowLight },
      uShading: { value: new THREE.Vector3(0.28, 0.24, 0.28) },
      uLightViewPos: { value: st.lightViewPos },
      uOpacity: { value: transparent ? a : 1.0 },
    },
    vertexShader: `
      attribute vec3 aColor;
      varying vec3 vColor;
      varying vec3 vViewPos;
      varying vec3 vViewNormal;
      void main() {
        vColor = aColor;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vViewPos = mv.xyz;
        vViewNormal = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform vec3 uShadowColor;
      uniform vec3 uShading;
      uniform vec3 uLightViewPos;
      uniform float uOpacity;
      varying vec3 vColor;
      varying vec3 vViewPos;
      varying vec3 vViewNormal;
      void main() {
        vec3 n = normalize(vViewNormal);
        if (!gl_FrontFacing) n = -n;
        vec3 to_cam = normalize(-vViewPos);
        vec3 to_light = normalize(uLightViewPos - vViewPos);

        float l_dot_n = dot(to_light, n);
        float bright = max(l_dot_n, 0.0) * uShading.x;
        vec3 refl = reflect(-to_light, n);
        float r_dot_c = clamp(dot(refl, to_cam), -1.0, 1.0);
        bright += uShading.y * exp(-4.0 * pow(1.0 - r_dot_c, 2.0));

        vec3 rgb = mix(vColor, vec3(1.0), clamp(bright, 0.0, 0.72));
        if (l_dot_n < 0.0) {
          rgb = mix(rgb, uShadowColor, clamp(-l_dot_n * uShading.z, 0.0, 0.52));
        }
        gl_FragColor = vec4(rgb, uOpacity);
      }
    `,
  });
  if (st.surfMatCache.size > 260) {
    for (const [k, v] of st.surfMatCache) { v.dispose(); st.surfMatCache.delete(k); if (st.surfMatCache.size <= 180) break; }
  }
  st.surfMatCache.set(key, m);
  return m;
}

function sampleRampVec(t, rampVecs) {
  const n = rampVecs.length;
  const u = Math.max(0, Math.min(1, t)) * (n - 1);
  const i = Math.min(n - 2, Math.floor(u));
  const f = u - i;
  const a = rampVecs[i], b = rampVecs[i + 1];
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
}

// Disegna una superficie parametrica / grafico z = f(x, y) da una griglia campionata { xs, ys, z, nx, ny, zLo, zHi, zClip }.
// Riusa geometria e materiali dal pool (nessuna allocazione per fotogramma e zero leak GPU).
export function surface(grid, {
  opacity = 0.86,
  wire = true,
  wireStep = 4,
  wireColor = null,
  wireAlpha = null,
  ramp = null,
  zClip = null,
  depthWrite = null,
  cacheKey = null,
} = {}) {
  if (!st.active || !grid || !grid.z || grid.nx < 2 || grid.ny < 2 || opacity <= 0.02) return;
  const { xs, ys, z, nx, ny } = grid;
  const clip = zClip ?? grid.zClip ?? 10;
  const zLo = grid.zLo ?? -1;
  const zHi = (grid.zHi ?? 1) > zLo + 1e-4 ? grid.zHi : zLo + 1;
  const spanZ = zHi - zLo;
  const rampHexes = ramp ?? (st.dark ? SURF_RAMP_DARK_DEF : SURF_RAMP_LIGHT_DEF);
  const rampVecs = rampHexes.map(srgbArr);

  const mesh = take('surface', () => {
    const m = new THREE.Mesh(new THREE.BufferGeometry());
    m.frustumCulled = false;
    m.renderOrder = 1;
    return m;
  });

  const nv = nx * ny;
  const maxIdx = (nx - 1) * (ny - 1) * 6;
  const g = mesh.geometry;
  let B = mesh.userData.surfBuf;
  if (!B || B.nvCap < nv || B.niCap < maxIdx) {
    if (B) g.dispose();
    const nvCap = Math.max(nv, B?.nvCap ?? 0);
    const niCap = Math.max(maxIdx, B?.niCap ?? 0);
    B = mesh.userData.surfBuf = {
      nvCap,
      niCap,
      pos: new THREE.BufferAttribute(new Float32Array(nvCap * 3), 3),
      nrm: new THREE.BufferAttribute(new Float32Array(nvCap * 3), 3),
      col: new THREE.BufferAttribute(new Float32Array(nvCap * 3), 3),
      idx: new THREE.BufferAttribute(nvCap > 65535 ? new Uint32Array(niCap) : new Uint16Array(niCap), 1),
      uvPairs: null,
    };
    for (const a of [B.pos, B.nrm, B.col, B.idx]) a.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', B.pos);
    g.setAttribute('normal', B.nrm);
    g.setAttribute('aColor', B.col);
    g.setIndex(B.idx);
  }

  const key = `${cacheKey ?? ''}|${nx}x${ny}|${xs[0].toFixed(3)},${xs[nx - 1].toFixed(3)}|${ys[0].toFixed(3)},${ys[ny - 1].toFixed(3)}|${zLo.toFixed(3)},${zHi.toFixed(3)}|${clip}|${wireStep}|${st.dark ? 1 : 0}|${rampHexes.join(',')}`;
  const needRebuild = mesh.userData.surfKey !== key || mesh.userData.surfZRef !== z;

  if (needRebuild) {
    mesh.userData.surfKey = key;
    mesh.userData.surfZRef = z;
    const pos = B.pos.array, nrm = B.nrm.array, col = B.col.array, idx = B.idx.array;
    const dx = Math.abs(xs[nx - 1] - xs[0]) / Math.max(1, nx - 1);
    const dy = Math.abs(ys[ny - 1] - ys[0]) / Math.max(1, ny - 1);
    const isOk = v => Number.isFinite(v) && Math.abs(v) <= clip;

    for (let j = 0; j < ny; j++) {
      const y = ys[j];
      const row = j * nx;
      for (let i = 0; i < nx; i++) {
        const k = row + i;
        const o = k * 3;
        const zv = z[k];
        pos[o] = xs[i];
        pos[o + 1] = y;
        pos[o + 2] = isOk(zv) ? zv : 0;

        // Normale da differenze centrali (ripiega su unilaterale vicino a bordi o buchi di dominio)
        const zL = i > 0 ? z[k - 1] : NaN;
        const zR = i < nx - 1 ? z[k + 1] : NaN;
        const zD = j > 0 ? z[k - nx] : NaN;
        const zU = j < ny - 1 ? z[k + nx] : NaN;
        let gx = 0, gy = 0;
        if (isOk(zR) && isOk(zL)) gx = (zR - zL) / (2 * dx);
        else if (isOk(zR) && isOk(zv)) gx = (zR - zv) / dx;
        else if (isOk(zv) && isOk(zL)) gx = (zv - zL) / dx;
        if (isOk(zU) && isOk(zD)) gy = (zU - zD) / (2 * dy);
        else if (isOk(zU) && isOk(zv)) gy = (zU - zv) / dy;
        else if (isOk(zv) && isOk(zD)) gy = (zv - zD) / dy;
        const nl = Math.hypot(gx, gy, 1) || 1;
        nrm[o] = -gx / nl;
        nrm[o + 1] = -gy / nl;
        nrm[o + 2] = 1 / nl;

        const t = isOk(zv) ? (zv - zLo) / spanZ : 0.5;
        const [cr, cg, cb] = sampleRampVec(t, rampVecs);
        col[o] = cr;
        col[o + 1] = cg;
        col[o + 2] = cb;
      }
    }

    let ic = 0;
    for (let j = 0; j < ny - 1; j++) {
      const r0 = j * nx, r1 = (j + 1) * nx;
      for (let i = 0; i < nx - 1; i++) {
        const a = r0 + i;
        const b = r0 + i + 1;
        const c = r1 + i;
        const d = r1 + i + 1;
        const va = isOk(z[a]), vb = isOk(z[b]), vc = isOk(z[c]), vd = isOk(z[d]);
        if (va && vb && vc) { idx[ic++] = a; idx[ic++] = b; idx[ic++] = c; }
        if (vb && vd && vc) { idx[ic++] = b; idx[ic++] = d; idx[ic++] = c; }
      }
    }
    B.ic = ic;
    B.pos.needsUpdate = true;
    B.nrm.needsUpdate = true;
    B.col.needsUpdate = true;
    B.idx.needsUpdate = true;
    g.setDrawRange(0, ic);

    // Costruisce in cache i segmenti della sola griglia UV (niente diagonali dei triangoli!)
    const ws = Math.max(2, Math.round(wireStep));
    const segs = [];
    for (let i = 0; i < nx; i += ws) {
      for (let j = 0; j < ny - 1; j++) {
        const z0 = z[j * nx + i], z1 = z[(j + 1) * nx + i];
        if (!isOk(z0) || !isOk(z1)) continue;
        segs.push(xs[i], ys[j], z0 + 0.004, xs[i], ys[j + 1], z1 + 0.004);
      }
    }
    // Bordo destro se non incluso nel passo
    if ((nx - 1) % ws !== 0) {
      const i = nx - 1;
      for (let j = 0; j < ny - 1; j++) {
        const z0 = z[j * nx + i], z1 = z[(j + 1) * nx + i];
        if (!isOk(z0) || !isOk(z1)) continue;
        segs.push(xs[i], ys[j], z0 + 0.004, xs[i], ys[j + 1], z1 + 0.004);
      }
    }
    for (let j = 0; j < ny; j += ws) {
      for (let i = 0; i < nx - 1; i++) {
        const z0 = z[j * nx + i], z1 = z[j * nx + i + 1];
        if (!isOk(z0) || !isOk(z1)) continue;
        segs.push(xs[i], ys[j], z0 + 0.004, xs[i + 1], ys[j], z1 + 0.004);
      }
    }
    if ((ny - 1) % ws !== 0) {
      const j = ny - 1;
      for (let i = 0; i < nx - 1; i++) {
        const z0 = z[j * nx + i], z1 = z[j * nx + i + 1];
        if (!isOk(z0) || !isOk(z1)) continue;
        segs.push(xs[i], ys[j], z0 + 0.004, xs[i + 1], ys[j], z1 + 0.004);
      }
    }
    B.uvPairs = new Float32Array(segs);
  }

  mesh.material = getSurfaceVertexMat(opacity, depthWrite);
  mesh.renderOrder = opacity < 0.96 ? 2 : 1;

  if (wire && B.uvPairs && B.uvPairs.length >= 6) {
    const wc = wireColor ? resolveHex(st.P, wireColor) : (st.dark ? '#f2f5f9' : '#1f1d18');
    const wa = wireAlpha ?? (st.dark ? 0.20 : 0.16);
    drawSegments3d(B.uvPairs, { color: wc, widthPx: 1.0, alpha: wa * Math.min(1, opacity + 0.15) });
  }
}

// Preparazione in anticipo (a scena ferma): crea il contesto WebGL e compila gli shader delle linee e dei tratti,
// così la prima accensione della vista 3D non perde fotogrammi. Non mostra nulla.
export function warm3d() {
  if (st.ready || st.failed) return;
  if (!ensure()) return;
  try {
    const keep = { ...st.idx };
    take('flines', createFieldLineMesh);
    take('stroke', createStrokeMesh);
    st.renderer.compile(st.scene, st.cam);
    for (const k of ['flines', 'stroke']) for (const o of st.pools[k] ?? []) o.visible = false;
    st.idx = keep;
  } catch (err) {
    console.warn('warm3d:', err);
  }
}

/* ---------------- Nastri continui e triangoli a trasparenza variabile (nascita del campo) ---------------- */
// Nastri: molte polilinee in un solo oggetto, giunti a squadra e vertici condivisi, quindi niente macchie nei gomiti quando la
// linea si muove. R = { p: xyz per punto, a: opacità, h: calore 0…1 (alone e colore caldo), s: inizio di ogni linea, n, m }:
// buffer del chiamante, riusati a ogni fotogramma. widthPx è il tratto, glowPx quanto si allarga l'alone dove h = 1.
function createRibbonMesh() {
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: {
      uC0: { value: new THREE.Vector3() }, uC1: { value: new THREE.Vector3() }, uOpacity: { value: 1 },
      uView: { value: new THREE.Vector2(1, 1) }, uHalf: { value: 1 }, uGlow: { value: 0 }, uGlowA: { value: 0.3 },
    },
    vertexShader: `
      attribute vec3 aPrev, aNext;
      attribute float aSide, aAlpha, aHeat;
      uniform vec2 uView; uniform float uHalf, uGlow;
      varying float vD, vA, vH;
      vec2 px(vec4 c) { return c.xy / max(c.w, 1e-3) * uView * 0.5; }
      void main() {
        mat4 m = projectionMatrix * modelViewMatrix;
        vec4 c = m * vec4(position, 1.0), p = m * vec4(aPrev, 1.0), q = m * vec4(aNext, 1.0);
        vec2 s = px(c), d0 = s - px(p), d1 = px(q) - s;
        float l0 = length(d0), l1 = length(d1);
        d0 = l0 > 1e-3 ? d0 / l0 : (l1 > 1e-3 ? d1 / l1 : vec2(1.0, 0.0));
        d1 = l1 > 1e-3 ? d1 / l1 : d0;
        vec2 t = d0 + d1; float lt = length(t);
        t = lt > 0.2 ? t / lt : d1;
        vec2 n = vec2(-t.y, t.x);
        float k = 1.0 / max(0.55, abs(dot(n, vec2(-d1.y, d1.x)))), w = uHalf + uGlow + 1.0;
        c.xy += n * aSide * w * k / (uView * 0.5) * c.w;
        vD = aSide * w; vA = c.w > 1e-2 ? aAlpha : 0.0; vH = aHeat;
        gl_Position = c;
      }`,
    fragmentShader: `
      uniform vec3 uC0, uC1; uniform float uOpacity, uHalf, uGlow, uGlowA;
      varying float vD, vA, vH;
      void main() {
        float d = abs(vD), hw = uHalf * (1.0 + 0.6 * vH), core = 1.0 - smoothstep(hw - 0.55, hw + 0.75, d);
        float g = max(0.0, 1.0 - d / (uHalf + uGlow + 1.0)), a = max(core * vA, uGlowA * vH * g * g) * uOpacity;
        if (a <= 0.003) discard;
        gl_FragColor = vec4(mix(uC0, uC1, vH * core), a);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat);
  mesh.frustumCulled = false;
  return mesh;
}
export function ribbons(R, { color = 'text', hot = color, widthPx = 2, glowPx = 0, glowA = 0.3, alpha = 1, order = 4 } = {}) {
  if (!st.active || R.n < 2 || alpha <= 0.005) return;
  const mesh = take('ribbon', createRibbonMesh), g = mesh.geometry;
  let B = mesh.userData.buf;
  if (!B || B.cap < R.n) {
    const cap = Math.max(1024, Math.ceil(R.n * 1.4)), v = cap * 2, at = (n, k) => new THREE.BufferAttribute(new Float32Array(v * k), k).setUsage(THREE.DynamicDrawUsage);
    if (B) g.dispose();
    B = mesh.userData.buf = { cap, pos: at(0, 3), prev: at(0, 3), next: at(0, 3), side: at(0, 1), al: at(0, 1), ht: at(0, 1), idx: new THREE.BufferAttribute(new Uint32Array(cap * 6), 1).setUsage(THREE.DynamicDrawUsage) };
    for (const [k, a] of [['position', B.pos], ['aPrev', B.prev], ['aNext', B.next], ['aSide', B.side], ['aAlpha', B.al], ['aHeat', B.ht]]) g.setAttribute(k, a);
    g.setIndex(B.idx);
  }
  const P = R.p, pos = B.pos.array, prev = B.prev.array, next = B.next.array, side = B.side.array, al = B.al.array, ht = B.ht.array, idx = B.idx.array;
  let ni = 0;
  for (let l = 0; l < R.m; l++) {
    const i0 = R.s[l], i1 = l + 1 < R.m ? R.s[l + 1] : R.n;
    for (let i = i0; i < i1; i++) {
      const a = 3 * i, b = i > i0 ? a - 3 : a, c = i < i1 - 1 ? a + 3 : a;
      for (let e = 0; e < 2; e++) {
        const v = 2 * i + e, o = 3 * v;
        for (let k = 0; k < 3; k++) { pos[o + k] = P[a + k]; prev[o + k] = P[b + k]; next[o + k] = P[c + k]; }
        side[v] = e ? 1 : -1; al[v] = R.a[i]; ht[v] = R.h[i];
      }
      if (i < i1 - 1) { const v = 2 * i; idx[ni++] = v; idx[ni++] = v + 1; idx[ni++] = v + 2; idx[ni++] = v + 1; idx[ni++] = v + 3; idx[ni++] = v + 2; }
    }
  }
  for (const k of ['pos', 'prev', 'next', 'side', 'al', 'ht', 'idx']) B[k].needsUpdate = true;
  g.setDrawRange(0, ni);
  const u = mesh.material.uniforms;
  u.uC0.value.set(...srgbArr(resolveHex(st.P, color))); u.uC1.value.set(...srgbArr(resolveHex(st.P, hot)));
  u.uOpacity.value = alpha; u.uView.value.set(st.w, st.h); u.uHalf.value = widthPx / 2; u.uGlow.value = glowPx; u.uGlowA.value = glowA;
  mesh.renderOrder = order;
}

function createTrisMesh() {
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { uColor: { value: new THREE.Vector3(1, 1, 1) }, uHot: { value: new THREE.Vector3(1, 1, 1) }, uOpacity: { value: 1 } },
    vertexShader: 'attribute float aAlpha; varying float vA; void main() { vA = aAlpha; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform vec3 uColor, uHot; uniform float uOpacity; varying float vA; void main() { float a = vA * uOpacity; if (a <= 0.003) discard; gl_FragColor = vec4(mix(uColor, uHot, smoothstep(0.3, 0.85, vA)), a); }',
  });
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat);
  mesh.frustumCulled = false;
  return mesh;
}
// hot: colore dove l'opacità è alta (la cresta).
export function tris(pos, al, nTri, { color = 'text', hot = color, alpha = 1, order = 2 } = {}) {
  if (!st.active || nTri < 1 || alpha <= 0.005) return;
  const mesh = take('tris', createTrisMesh), g = mesh.geometry;
  let B = mesh.userData.buf;
  if (!B || B.cap < nTri) {
    const cap = Math.max(nTri, Math.ceil((B?.cap ?? 0) * 1.5), 64);
    if (B) g.dispose();
    B = mesh.userData.buf = { cap, p: new THREE.BufferAttribute(new Float32Array(cap * 9), 3), a: new THREE.BufferAttribute(new Float32Array(cap * 3), 1) };
    B.p.setUsage(THREE.DynamicDrawUsage); B.a.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', B.p); g.setAttribute('aAlpha', B.a);
  }
  B.p.array.set(pos.subarray(0, nTri * 9)); B.a.array.set(al.subarray(0, nTri * 3));
  B.p.needsUpdate = B.a.needsUpdate = true;
  g.setDrawRange(0, nTri * 3);
  mesh.material.uniforms.uColor.value.set(...srgbArr(resolveHex(st.P, color)));
  mesh.material.uniforms.uHot.value.set(...srgbArr(resolveHex(st.P, hot)));
  mesh.material.uniforms.uOpacity.value = alpha;
  mesh.renderOrder = order;
}
