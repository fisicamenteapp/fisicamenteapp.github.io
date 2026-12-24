// Buco nero di Schwarzschild come lo vede chi guarda la scena: l'ombra, l'anello di luce e il cielo di stelle deviato.
// Niente effetti disegnati a mano: ogni posizione viene dalle traiettorie dei fotoni. Lunghezze in raggi di Schwarzschild
// (r_s = 2GM/c²) dove non è detto altrimenti.
//   deflection(b)  deviazione totale di un raggio che passa a distanza b (parametro d'impatto) e torna lontano; da una tabella
//   photonPath(b)  traiettoria del raggio, per disegnarlo
//   lensSky(P, V, { c, rs, … })  le stelle dietro il buco nero, ognuna con le sue due immagini
//   shadow(P, V, { c, rs, … })   il disco nero e l'anello
//   accretion({ c, rs, … })      il disco di materia in 3D, con la parte dietro piegata sopra e sotto l'ombra
//   lensDisc({ c, rs })          lo stesso disco nella scena WebGL, con la profondità giusta
// Punti fermi: ombra B_C = 3√3/2, sfera dei fotoni 1,5; lontano la deviazione tende a 2/b.
import * as THREE from '../../vendor/three/three.module.min.js';
import { mixHex, palette } from './manim.js';
import { kit3d } from './manim3d.js';

const TAU = Math.PI * 2;
export const B_C = 1.5 * Math.sqrt(3);     // sotto questo parametro d'impatto il raggio non torna più
export const R_PH = 1.5;                   // dove la luce potrebbe girare in tondo

/* ---------------- Deviazione ---------------- */

// Integrale esatto: α = 2∫ du / √(1/b² − u²(1 − u)) − π, con u = 1/r fino al punto più vicino u₀. Con u = u₀(1 − s²) la
// singolarità all'estremo sparisce; vicino al bordo dell'ombra i passi si infittiscono dove serve (s = σ sinh w).
function exact(b) {
  // punto più vicino: radice maggiore di r³ − b²r + b² = 0
  const r0 = 2 * b / Math.sqrt(3) * Math.cos(Math.acos(-B_C / b) / 3), u0 = 1 / r0, q0 = u0 * (2 - 3 * u0);
  const sig = Math.sqrt(Math.max(1e-16, q0) / (u0 * (3 * u0 + 1e-9))), W = Math.asinh(1 / sig), n = 400;
  let sum = 0;
  for (let i = 0; i <= n; i++) {
    const w = W * i / n, s = sig * Math.sinh(w), u = u0 * (1 - s * s), Q = u0 + u - (u0 * u0 + u0 * u + u * u);
    sum += (i === 0 || i === n ? 1 : i % 2 ? 4 : 2) * sig * Math.cosh(w) / Math.sqrt(Math.max(1e-18, Q));
  }
  return 4 * Math.sqrt(u0) * sum * W / n / 3 - Math.PI;
}
// Formula chiusa con gli andamenti giusti ai due estremi (2/b lontano, −ln(b/B_C − 1) − 0,40 al bordo): errore sotto l'uno per
// cento. La usa lo shader della griglia; la tabella tiene solo il piccolo scarto dall'integrale.
export const nearDeflection = b => { const x = B_C / b; return -Math.log(1 - x) - 0.2302 * x - 0.0637 * x * x - 0.1063 * x * x * x; };
export const NEAR_GLSL = `float bend(float b) { float x = min(${B_C.toFixed(6)} / b, 0.999999); return -log(1.0 - x) - x * (0.2302 + x * (0.0637 + 0.1063 * x)); }`;

const T0 = -12, T1 = 6, NT = 240;          // ascissa della tabella: ln(b/B_C − 1)
let table = null;
function build() {
  table = new Float64Array(NT + 1);
  for (let i = 0; i <= NT; i++) { const b = B_C * (1 + Math.exp(T0 + (T1 - T0) * i / NT)); table[i] = exact(b) - nearDeflection(b); }
  return table;
}
export function deflection(b) {
  if (b <= B_C) return Infinity;
  const t = table ?? build(), x = (Math.log(b / B_C - 1) - T0) / (T1 - T0) * NT;
  if (x >= NT) return nearDeflection(b);
  const i = Math.max(0, Math.floor(x)), f = Math.max(0, x - i);
  return nearDeflection(b) + t[i] + (t[Math.min(NT, i + 1)] - t[i]) * f;
}
export const _exact = exact;               // per i controlli numerici

// Raggio che arriva da sinistra (x = −X) a quota b: u'' = −u + 1,5u². Si ferma sull'orizzonte o quando torna oltre X.
export function photonPath(b, X = 30, h = 0.02) {
  const r = Math.hypot(X, b), pts = [];
  let ph = Math.atan2(b, -X), u = 1 / r;
  // direzione iniziale lungo +x: du/dφ = −(dr/dφ)/r², con dr/dφ = r cos/(−sin)
  const s = b >= 0 ? -1 : 1, up0 = Math.cos(ph) / (r * Math.sin(ph));
  let v = up0 * s; const f = q => -q + 1.5 * q * q;
  for (let i = 0; i < 4000; i++) {
    const R = 1 / u; pts.push([R * Math.cos(ph), R * Math.sin(ph)]);
    if (R < 1 || (i > 10 && R > r * 1.02)) break;
    const k1 = v, l1 = f(u), k2 = v + h / 2 * l1, l2 = f(u + h / 2 * k1), k3 = v + h / 2 * l2, l3 = f(u + h / 2 * k2), k4 = v + h * l3, l4 = f(u + h * k3);
    u += h / 6 * (k1 + 2 * k2 + 2 * k3 + k4); v += h / 6 * (l1 + 2 * l2 + 2 * l3 + l4); ph += s * h;
    if (u <= 1e-4) break;
  }
  return pts;
}

/* ---------------- Dal cielo allo schermo ---------------- */

// Chi guarda è fermo a distanza D. Un raggio visto a un angolo ψ dal centro ha parametro d'impatto b = D sen ψ / √(1 − 1/D);
// seguito all'indietro finisce nella direzione β = arcsen(b/D) − α(b) (negativa: ha girato dall'altra parte).
const NP = 420;
const lens = { D: -1, psi: new Float64Array(NP + 1), beta: new Float64Array(NP + 1), psiC: 0 };
function lensFor(D) {
  if (Math.abs(lens.D - D) < 1e-6 * D) return lens;
  const g = Math.sqrt(1 - 1 / D), bMax = 0.999 * D, t1 = Math.log(Math.max(1.001, bMax / B_C) - 1);
  lens.D = D; lens.psiC = Math.asin(Math.min(1, B_C / D * g));
  for (let i = 0; i <= NP; i++) { const b = B_C * (1 + Math.exp(-7 + (t1 + 7) * i / NP)); lens.psi[i] = Math.asin(Math.min(1, b / D * g)); lens.beta[i] = Math.asin(Math.min(1, b / D)) - deflection(b); }
  return lens;
}
const im = { psi: 0, slope: 0 };           // angolo dell'immagine e dψ/dβ
function imageOf(L, beta) {
  let a = 0, z = NP;
  if (beta <= L.beta[0] || beta >= L.beta[NP]) return false;
  while (z - a > 1) { const m = (a + z) >> 1; if (L.beta[m] > beta) z = m; else a = m; }
  im.slope = (L.psi[z] - L.psi[a]) / (L.beta[z] - L.beta[a]); im.psi = L.psi[a] + (beta - L.beta[a]) * im.slope;
  return true;
}
export const shadowAngle = D => lensFor(D).psiC;
export const einsteinAngle = D => (imageOf(lensFor(D), 0) ? im.psi : 0);

// Base della camera: posizione, assi dello schermo (destra, alto, verso chi guarda) e px per unità di tangente.
function rig(P, V, c, rs) {
  const cam = P.cam, D = V.dist0(), [fx, fy, sx, sy] = V.focusPt(), k = D * cam.scale;
  const dx = c[0] - fx, dy = c[1] - fy, dz = (c[2] ?? 0) - (cam.cz || 0), dot = a => dx * a[0] + dy * a[1] + dz * a[2];
  const v = [dot(V.r), dot(V.u), dot(V.f) - D], L = Math.hypot(...v);
  return { sx, sy, k, L, h: [v[0] / L, v[1] / L, v[2] / L], d: Math.max(3, L / rs) };
}

/* ---------------- Stelle ---------------- */

// Tutta la volta celeste (servono anche le stelle alle nostre spalle: accanto all'ombra se ne vedono le immagini). Una per cella, più una
// Via Lattea fatta di stelle piccole; passa dietro il buco nero sia di fronte sia nella Vista 3D.
const VERTEX = 5;                          // x, y, z, classe, tinta
let sky = null;
function catalogue() {
  if (sky) return sky;
  let q = 20251;
  const rnd = () => { q = (q * 16807) % 2147483647; return q / 2147483647; };
  const out = [], put = (x, y, z, m, t) => out.push(x, y, z, m, t);
  const rows = 50;
  for (let j = 0; j < rows; j++) {
    const th0 = Math.PI * j / rows, n = Math.max(3, Math.round(2 * rows * Math.sin(th0 + Math.PI / rows / 2)));
    for (let i = 0; i < n; i++) {
      const th = th0 + Math.PI / rows * (0.08 + 0.84 * rnd()), ph = TAU * (i + 0.08 + 0.84 * rnd()) / n, k = rnd();
      put(Math.sin(th) * Math.cos(ph), Math.sin(th) * Math.sin(ph), Math.cos(th), k < 0.62 ? 1 : k < 0.9 ? 2 : 3, rnd());
    }
  }
  // Fascia: polo n, larghezza a campana, più ricca verso il centro.
  const n = norm([0.62, 0.78, 0.09]), a = norm(cross(n, [0, 0, 1])), b = cross(n, a);
  for (let i = 0; i < 9000; i++) {
    const ph = TAU * rnd(), g = Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(TAU * rnd()) * 0.12, c = Math.cos(g), s = Math.sin(g);
    put(...[0, 1, 2].map(m => c * (Math.cos(ph) * a[m] + Math.sin(ph) * b[m]) + s * n[m]), rnd() < 0.1 ? 1 : 0, rnd());
  }
  return sky = new Float32Array(out);
}
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = a => { const l = Math.hypot(...a); return a.map(v => v / l); };

// Ogni stella è un dischetto: la lente ne conserva lo splendore e ne cambia la forma, sen ψ/sen β di lato e dψ/dβ in fuori. Per questo vicino
// all'anello di Einstein diventa un archetto. hole = null: cielo senza lente. Si ridisegna solo se cambia qualcosa.
// quiet: rettangoli [x0, y0, x1, y1] in px senza stelle, dove passano le scritte.
const RHO = [0.72, 0.95, 1.4, 2.1], WID = [0.55, 0.85, 1.2, 1.7, 2.4, 3.6, 5], NA = 6;
let layer = null, layerKey = '';
export function lensSky(P, V, { c = [0, 0, 0], rs = 0, alpha = 1, k = 1, quiet = [], disc = false } = {}) {
  if (alpha < 0.01) return;
  const M = P.M ?? palette(P.c), cam = P.cam, ctx = P.ctx, dpr = Math.min(2, ctx.getTransform().a || 1);
  const key = [cam.w, cam.h, dpr, M.dark, cam.scale, cam.cx, cam.cy, V.pitch, V.yaw, c, rs, k, quiet, disc].map(v => (typeof v === 'number' ? v.toFixed(5) : v)).join('|');
  if (key !== layerKey) { layerKey = key; paintSky(M, rig(P, V, c, rs || 1), V, cam, dpr, rs > 0, k, quiet, disc); }
  ctx.save(); ctx.globalAlpha = alpha; ctx.drawImage(layer, 0, 0, cam.w, cam.h); ctx.restore();
}
function paintSky(M, G, V, cam, dpr, on, thin, quiet, disc) {
  layer ??= document.createElement('canvas');
  const W = Math.round(cam.w * dpr), H = Math.round(cam.h * dpr);
  if (layer.width !== W || layer.height !== H) { layer.width = W; layer.height = H; }
  const g = layer.getContext('2d'), S = catalogue(), L = on ? lensFor(G.d) : null, { h, k, sx, sy } = G, { r, u, f } = V;
  g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, cam.w, cam.h);
  const hx = sx - k * h[0] / h[2], hy = sy + k * h[1] / h[2], lim = Math.hypot(cam.w, cam.h);
  const A = M.dark ? [0.46, 0.68, 0.9, 1] : [0.62, 0.85, 1, 1];
  const tints = M.dark ? ['#e8ecf4', '#a9c8f5', '#f5d9a0'] : ['#1d1b16', '#0f5f96', '#b4530a'];
  const dots = new Map(), arcs = new Map(), at = (map, id) => { let p = map.get(id); if (!p) map.set(id, p = new Path2D()); return p; };
  const ink = M.dark ? 1 : 1.45;            // sulla carta i segni sottili si perdono: più inchiostro
  const plot = (dx, dy, dz, m, tint, mt, mr) => {
    if (dz > -0.12) return;                 // dietro chi guarda, o troppo di lato
    const X = sx - k * dx / dz, Y = sy + k * dy / dz;
    if (X < -20 || Y < -20 || X > cam.w + 20 || Y > cam.h + 20) return;
    for (const q of quiet) if (X > q[0] && Y > q[1] && X < q[2] && Y < q[3]) return;
    if (disc && hitsDisc(G, [dx, dy, dz], [r[2], u[2], f[2]])) return;
    let w = 2 * RHO[m] * ink * mr, len = 2 * RHO[m] * ink * mt, a = A[m] * thin;
    if (w < WID[0]) { a *= w / WID[0]; w = WID[0]; }
    if (len < WID[0]) { a *= len / WID[0]; len = WID[0]; }
    const ia = Math.min(NA, Math.round(a * NA)); if (ia < 1) return;
    if (len < 1.35 * w) { const q = Math.sqrt(len * w) / 2, p = at(dots, tint * 16 + ia); p.moveTo(X + q, Y); p.arc(X, Y, q, 0, TAU); return; }
    let iw = 0; while (iw < WID.length - 1 && WID[iw + 1] <= w * 1.12) iw++;
    const R = Math.hypot(X - hx, Y - hy); if (R > lim) return;
    const half = Math.min(Math.PI, Math.max(0, len - w) / 2 / R), th = Math.atan2(Y - hy, X - hx), p = at(arcs, tint * 1024 + ia * 16 + iw);
    p.moveTo(hx + R * Math.cos(th - half), hy + R * Math.sin(th - half)); p.arc(hx, hy, R, th - half, th + half);
  };
  for (let i = 0; i < S.length; i += VERTEX) {
    const x = S[i], y = S[i + 1], z = S[i + 2], m = S[i + 3], tint = S[i + 4] < 0.8 ? 0 : S[i + 4] < 0.9 ? 1 : 2;
    const a = x * r[0] + y * r[1] + z * r[2], b = x * u[0] + y * u[1] + z * u[2], c = x * f[0] + y * f[1] + z * f[2];
    if (!L) { plot(a, b, c, m, tint, 1, 1); continue; }
    const cb = Math.max(-1, Math.min(1, a * h[0] + b * h[1] + c * h[2])), beta = Math.acos(cb), sb = Math.max(1e-4, Math.sqrt(1 - cb * cb));
    const ex = (a - cb * h[0]) / sb, ey = (b - cb * h[1]) / sb, ez = (c - cb * h[2]) / sb;
    for (const side of [1, -1]) {
      if (!imageOf(L, side * beta)) { if (side > 0) plot(a, b, c, m, tint, 1, 1); continue; }
      const cp = Math.cos(im.psi), sp = Math.sin(im.psi), mr = im.slope;
      if (mr * RHO[m] < 0.03) continue;
      plot(cp * h[0] + side * sp * ex, cp * h[1] + side * sp * ey, cp * h[2] + side * sp * ez, m, tint, sp / sb, mr);
    }
  }
  for (const [id, p] of dots) { g.globalAlpha = (id & 15) / NA; g.fillStyle = tints[id >> 4]; g.fill(p); }
  g.lineCap = 'round';
  for (const [id, p] of arcs) { g.globalAlpha = ((id >> 4) & 63) / NA; g.lineWidth = WID[id & 15]; g.strokeStyle = tints[id >> 10]; g.stroke(p); }
}

/* ---------------- Ombra e anello ---------------- */

// Contorno sullo schermo dei raggi che arrivano con parametro d'impatto b (cerchio, o ellisse se il buco nero è lontano dal centro ottico).
function rim(G, b, n = 72) {
  const psi = Math.asin(Math.min(1, b / G.d * Math.sqrt(1 - 1 / G.d))), { h, k, sx, sy } = G, e1 = norm(Math.abs(h[1]) < 0.9 ? cross(h, [0, 1, 0]) : cross(h, [1, 0, 0])), e2 = cross(h, e1);
  const cp = Math.cos(psi), sp = Math.sin(psi), pts = [];
  for (let i = 0; i < n; i++) {
    const t = TAU * i / n, a = sp * Math.cos(t), c = sp * Math.sin(t), d = [0, 1, 2].map(m => cp * h[m] + a * e1[m] + c * e2[m]);
    pts.push([sx - k * d[0] / d[2], sy + k * d[1] / d[2]]);
  }
  return pts;
}
const trace = (ctx, pts) => { ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.closePath(); };

// Raggio dell'ombra sullo schermo (px) e centro.
export function shadowPx(P, V, c, rs) {
  const G = rig(P, V, c, rs), pts = rim(G, B_C, 24), x = pts.reduce((s, q) => s + q[0], 0) / 24, y = pts.reduce((s, q) => s + q[1], 0) / 24;
  return { x, y, r: Math.hypot(pts[0][0] - x, pts[0][1] - y) };
}
// Il disco è nero perché da lì non arriva nessun raggio. L'anello è la luce che ha girato attorno di oltre mezzo giro (α > π): sta tutta tra
// B_C e 1,03 B_C, perciò è così sottile. disc: opacità del disco (0 in 3D, dove lo disegna lensDisc); ring: quanto è acceso l'anello.
const TURN = Array.from({ length: 13 }, (_, i) => 1 - 0.052 * i).map(f => [f * Math.PI, f ** 6]).map(([al, a]) => {
  let lo = B_C * 1.0001, hi = 40; for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (nearDeflection(m) > al) lo = m; else hi = m; } return [lo, a]; });
// Fili dell'incisione: deviazione da 150° a 12°, uno ogni 5°, sempre più tenui.
const LINES = Array.from({ length: 29 }, (_, i) => 152 - 5 * i).map(g => { const al = g * Math.PI / 180; let lo = B_C * 1.0001, hi = 60; for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (nearDeflection(m) > al) lo = m; else hi = m; } return [lo, 0.85 * (g / 152) ** 0.8]; });
const GOLD_INK = '#b06a12';
export const INK = '#17150f';
export function shadow(P, V, { c, rs, disc = 1, ring = 1, alpha = 1 }) {
  const M = P.M ?? palette(P.c), ctx = P.ctx, G = rig(P, V, c, rs), edge = rim(G, B_C);
  ctx.save(); ctx.lineJoin = 'round';
  if (disc > 0.004) { ctx.globalAlpha = disc * alpha; ctx.fillStyle = M.dark ? '#000000' : INK; trace(ctx, edge); ctx.fill(); }
  if (ring > 0.004) {
    const s = shadowPx(P, V, c, rs), gold = M.dark ? '#ffe9bd' : INK;
    if (M.dark) {
      ctx.strokeStyle = gold;
      for (let i = TURN.length - 1; i > 0; i--) {    // luce che ha girato di meno: più in fuori e più tenue
        const a = TURN[i - 1][0], b = TURN[i][0]; ctx.globalAlpha = 0.42 * TURN[i][1] * ring * alpha; ctx.lineWidth = Math.max(0.5, (b - a) / B_C * s.r + 0.35); trace(ctx, rim(G, (a + b) / 2)); ctx.stroke();
      }
      const w = Math.max(1.5, (TURN[0][0] / B_C - 1) * s.r);
      ctx.globalAlpha = ring * alpha; ctx.strokeStyle = '#fff6e2'; ctx.lineWidth = w; trace(ctx, rim(G, B_C * (1 + w / 2 / s.r))); ctx.stroke();
    } else {
      // Tavola incisa: ogni filo unisce i raggi che deviano della stessa quantità, a passi uguali. Vicino all'ombra la deviazione cresce in fretta
      // e i fili si infittiscono da soli; la luce che ha girato attorno è la carta più bianca, chiusa tra il nero e un filo d'oro.
      const w = Math.max(3, 0.055 * s.r), b0 = B_C * (1 + (w + 1) / s.r);
      ctx.strokeStyle = GOLD_INK;
      LINES.forEach(([b, a], n) => { if (b < b0 * 1.012) return; ctx.globalAlpha = ring * alpha * a; ctx.lineWidth = n % 5 ? 0.9 : 1.5; trace(ctx, rim(G, b, 96)); ctx.stroke(); });
      ctx.globalAlpha = ring * alpha; ctx.strokeStyle = '#fffdf5'; ctx.lineWidth = w; trace(ctx, rim(G, B_C * (1 + w / 2 / s.r), 96)); ctx.stroke();
      ctx.strokeStyle = GOLD_INK; ctx.lineWidth = 2.2; trace(ctx, rim(G, b0, 96)); ctx.stroke();
    }
  }
  ctx.restore();
}

// Disco nero nella scena WebGL: scrive la profondità, quindi copre ciò che sta dietro e lascia passare davanti ciò che è più vicino.
export function lensDisc({ c, rs, alpha = 1 }) {
  const { st, take, srgbArr } = kit3d;
  if (!st.active || alpha < 0.02) return;
  const m = take('holeDisc', () => {
    const q = new THREE.Mesh(new THREE.CircleGeometry(1, 96), new THREE.ShaderMaterial({ uniforms: { uC: { value: new THREE.Vector3() }, uA: { value: 1 } }, transparent: true,
      vertexShader: 'void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'uniform vec3 uC; uniform float uA; void main() { gl_FragColor = vec4(uC, uA); }' }));
    q.frustumCulled = false; return q;
  });
  const p = st.camPos, L = Math.hypot(c[0] - p[0], c[1] - p[1], (c[2] ?? 0) - p[2]);
  m.position.set(c[0], c[1], c[2] ?? 0); m.lookAt(p[0], p[1], p[2]);
  m.scale.setScalar(L * Math.tan(shadowAngle(Math.max(3, L / rs))));
  m.renderOrder = -40;
  const C = srgbArr(st.dark ? '#000000' : INK); m.material.uniforms.uC.value.set(C[0], C[1], C[2]); m.material.uniforms.uA.value = alpha;
}

/* ---------------- Corpo che si contrae ---------------- */

// Raggio apparente di una sfera di raggio R (r_s = 1): la gravità la fa sembrare più grande; sotto 1,5 r_s si vede sempre l'ombra intera.
export const looks = R => (R > R_PH ? R / Math.sqrt(1 - 1 / R) : B_C);
// Quanto si spegne la luce che parte da ferma dalla superficie: frequenza × √(1 − r_s/R).
export const redshift = R => Math.sqrt(Math.max(0, 1 - 1 / R));
export const dimmed = (hex, z, M) => mixHex(mixHex(M.dark ? '#000000' : INK, '#a3160c', Math.min(1, z * 2.2)), hex, Math.max(0, (z - 0.35) / 0.65));

/* ---------------- Disco di accrescimento (3D) ---------------- */

// Materia che gira nel piano della scena, tra l'ultima orbita stabile (3 r_s) e R_OUT. La parte dietro si vede sopra e sotto l'ombra perché i
// raggi curvano: per ogni pixel si cerca dove il suo raggio attraversa il piano la prima, la seconda e la terza volta. La distanza r lungo il
// raggio (b, angolo percorso φ) sta in una tabella calcolata una volta sola.
export const R_IN = 3, R_OUT = 12;
const HALF = 21;                           // mezzo lato del riquadro disegnato: il disco più lo spazio per l'alone
const TB = 256, TF = 256, W0 = -1, W1 = 1.95, FMAX = 3.6 * Math.PI;   // colonne: radice cubica di b/B_C − 1; righe: φ
let paths = null, pathTex = null;
function pathTable() {
  if (paths) return paths;
  paths = new Float32Array(TB * TF);
  const f = q => -q + 1.5 * q * q, SUBS = 6, dh = FMAX / (TF - 1) / SUBS;
  for (let i = 0; i < TB; i++) {
    const w = W0 + (W1 - W0) * i / (TB - 1), b = Math.max(0.02, B_C * (1 + w * w * w));
    let u = 0, v = 1 / b, end = null;
    for (let j = 0; j < TF; j++) {
      paths[j * TB + i] = end ?? u;
      for (let s = 0; s < SUBS && end == null; s++) {
        const l1 = f(u), k2 = v + dh / 2 * l1, l2 = f(u + dh / 2 * v), k3 = v + dh / 2 * l2, l3 = f(u + dh / 2 * k2), k4 = v + dh * l3, l4 = f(u + dh * k3);
        const un = u + dh / 6 * (v + 2 * k2 + 2 * k3 + k4); v += dh / 6 * (l1 + 2 * l2 + 2 * l3 + l4); u = un;
        if (u > 1.5) end = 1.5; else if (u < -0.4) end = -0.4;       // dentro l'orizzonte, o ormai lontano
      }
    }
  }
  return paths;
}
function rayR(b, phi) {
  const t = pathTable(), x = Math.min(TB - 1.001, Math.max(0, (Math.cbrt(b / B_C - 1) - W0) / (W1 - W0) * (TB - 1))), y = Math.min(TF - 1.001, phi / FMAX * (TF - 1));
  const i = x | 0, j = y | 0, a = x - i, c = y - j, k = j * TB + i, u = (t[k] * (1 - a) + t[k + 1] * a) * (1 - c) + (t[k + TB] * (1 - a) + t[k + TB + 1] * a) * c;
  return u > 0 ? 1 / u : Infinity;
}
// La direzione d (assi della camera) incontra il disco? Serve a non disegnare stelle dietro la materia.
function hitsDisc(G, d, N) {
  const l = Math.hypot(...d), c = (d[0] * G.h[0] + d[1] * G.h[1] + d[2] * G.h[2]) / l, s = Math.sqrt(Math.max(1e-12, 1 - c * c)), b = G.d * s / Math.sqrt(1 - 1 / G.d);
  if (b > R_OUT + 1.6) return false;
  const e = [0, 1, 2].map(m => (d[m] / l - c * G.h[m]) / s), no = -(N[0] * G.h[0] + N[1] * G.h[1] + N[2] * G.h[2]), ne = N[0] * e[0] + N[1] * e[1] + N[2] * e[2];
  let p = Math.atan2(-no, ne); if (p < 0) p += Math.PI;
  for (let k = 0; k < 3; k++) { const r = rayR(b, p + k * Math.PI + Math.asin(Math.min(1, b / G.d))); if (r > R_IN && r < R_OUT * 0.97) return true; }
  return false;
}

const DISC_FRAG = `
  uniform sampler2D uT; uniform float uL, uA, uGrow, uOut, uRing, uTime, uDark, uPx; uniform vec3 uNo, uNx, uNy, uBg;   // N, x, y del disco negli assi (destra, alto, verso chi guarda)
  varying vec2 vP;
  const float PI = 3.14159265;
  float hash(float n) { return fract(sin(n * 127.1) * 43758.5453); }
  float noise(float x) { float i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(hash(i), hash(i + 1.0), f); }
  float arcs(float r, float az, float s) {            // filamenti lungo le orbite
    float q = r * 7.0 + s, i = floor(q), f = fract(q), o = 0.0;
    for (float k = 0.0; k < 2.0; k++) { float id = i + k, m = 3.0 + floor(4.0 * hash(id + 3.0)); o += (k < 0.5 ? 1.0 - f : f) * (0.5 + 0.5 * sin(m * az + 6.283 * hash(id))) * hash(id + 9.0); }
    return o;
  }
  vec4 matter(float r, vec3 p) {
    float inn = smoothstep(${R_IN.toFixed(1)}, ${R_IN.toFixed(1)} + 0.35, r), out_ = 1.0 - smoothstep(${R_OUT.toFixed(1)} - 5.5, ${R_OUT.toFixed(1)}, r);
    float shown = uOut > 0.5 ? 1.0 - smoothstep(-2.2, 0.0, r - mix(${R_IN.toFixed(1)}, ${R_OUT.toFixed(1)} + 2.2, uGrow) + 0.9 * sin(2.0 * atan(dot(p, uNy), dot(p, uNx)) + 1.6 * r)) : smoothstep(0.0, 1.2, r - mix(${R_OUT.toFixed(1)}, ${R_IN.toFixed(1)} - 1.2, uGrow));
    float a = inn * shown;
    if (a * out_ < 0.004) return vec4(0.0);
    float az = atan(dot(p, uNy), dot(p, uNx)), om = 5.0 * pow(r, -1.5);     // più in fretta vicino al centro (Keplero)
    // Le orbite interne doppiano le esterne e stirerebbero il disegno all'infinito: due copie che si rinnovano a turno.
    float t1 = fract(uTime / 9.0), t2 = fract(uTime / 9.0 + 0.5), w = abs(2.0 * t1 - 1.0);
    float n = mix(arcs(r, az - om * t1 * 9.0, 0.0), arcs(r, az - om * t2 * 9.0, 40.0), w), rings = noise(r * 9.0) * 0.6 + noise(r * 23.0) * 0.4;
    a *= smoothstep(0.0, 0.42, out_ * 1.42 - (1.0 - clamp(0.62 * n + 0.55 * rings, 0.0, 1.0)) * (1.0 - out_ * out_));   // il bordo esterno si sfilaccia in filamenti
    float T = pow((1.0 - sqrt(${(R_IN * 0.93).toFixed(2)} / r)) / (r * r * r) * 384.0, 0.25);   // temperatura di un disco sottile, 1 al massimo
    float tone = clamp(T, 0.0, 1.15) * sqrt(1.0 - 1.5 / r) * 1.25;                              // la luce che risale arrossa
    // Effetto Doppler: il lato che ci viene incontro è più chiaro. Attenuato (esponente 0,42 invece di 3), altrimenti l'altro lato sparirebbe.
    float be = sqrt(0.5 / (r - 1.0)), dop = sqrt(1.0 - be * be) / (1.0 - be * normalize(cross(uNo, p)).z);
    tone *= pow(dop, 0.42);
    float d = (0.50 + 0.62 * rings) * (0.62 + 0.75 * n);
    if (uDark > 0.5) {
      vec3 c = mix(vec3(0.42, 0.13, 0.03), vec3(0.95, 0.52, 0.16), smoothstep(0.60, 0.84, tone));
      c = mix(c, vec3(1.0, 0.93, 0.78), smoothstep(0.82, 1.16, tone * (0.80 + 0.28 * d)));
      return vec4(c * (0.50 + 0.5 * d), a * clamp(0.55 + 0.6 * d, 0.0, 1.0));
    }
    float line = smoothstep(0.62, 1.0, d);                                                     // tavola incisa: tratti d'inchiostro lungo le orbite
    vec3 wash = mix(vec3(1.0, 0.985, 0.94), vec3(0.83, 0.41, 0.08), clamp(1.95 - 1.75 * tone, 0.04, 0.95));       // la parte più calda resta carta chiara
    return vec4(mix(wash, vec3(0.33, 0.13, 0.03), 0.86 * line), a);
  }
  void main() {
    float rho = length(vP), psi = atan(rho / uL), b = uL * sin(psi) / sqrt(1.0 - 1.0 / uL);
    vec3 e = vec3(vP / max(rho, 1e-5), 0.0), c = vec3(0.0); float a = 0.0;
    float p = atan(-uNo.z, dot(uNo, e)); if (p < 0.0) p += PI;
    float w = b / ${B_C.toFixed(6)} - 1.0, x = (sign(w) * pow(abs(w), 1.0 / 3.0) - (${W0.toFixed(2)})) / ${(W1 - W0).toFixed(2)}, ph0 = asin(min(1.0, b / uL));
    for (int k = 0; k < 3; k++) {                    // dal più vicino a chi guarda al più lontano
      float ph = p + float(k) * PI, u = texture2D(uT, vec2((x * ${(TB - 1).toFixed(1)} + 0.5) / ${TB.toFixed(1)}, ((ph + ph0) / ${FMAX.toFixed(5)} * ${(TF - 1).toFixed(1)} + 0.5) / ${TF.toFixed(1)})).r;
      if (u > 1.0 || u < 0.02) { if (u > 1.0) break; continue; }
      vec4 m = matter(1.0 / u, cos(ph) * vec3(0.0, 0.0, 1.0) + sin(ph) * e);
      c += (1.0 - a) * m.a * m.rgb; a += (1.0 - a) * m.a;
    }
    // Dietro la materia resta il filo di luce che ha girato attorno.
    float ring = smoothstep(0.0, uPx, b - ${B_C.toFixed(4)}) * (1.0 - smoothstep(max(0.076, 1.4 * uPx), max(0.1, 2.4 * uPx), b - ${B_C.toFixed(4)})) * uRing;
    vec3 rc = uDark > 0.5 ? vec3(1.0, 0.965, 0.886) : vec3(0.69, 0.415, 0.07);   // su carta un filo d'oro
    c += (1.0 - a) * ring * rc; a += (1.0 - a) * ring;
    if (a < 0.004) discard;
    gl_FragColor = vec4(c / a, a * uA);
  }
`;
// Alone (come in un obiettivo vero): il disco si disegna anche in piccolo, si sfoca a due larghezze e si somma alla scena. Solo in tema scuro.
const NG = 192;
let glow = null;
function bloom(R, mat) {
  if (!glow) {
    const rt = () => new THREE.WebGLRenderTarget(NG, NG, { type: THREE.HalfFloatType, depthBuffer: false });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), scene = new THREE.Scene(); quad.frustumCulled = false; scene.add(quad);
    const flat = `varying vec2 vP; void main() { vP = position.xy * ${HALF.toFixed(1)}; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
    glow = { a: rt(), b: rt(), c: rt(), quad, scene, cam: new THREE.Camera(),
      src: new THREE.ShaderMaterial({ uniforms: mat.uniforms, vertexShader: flat, fragmentShader: DISC_FRAG.replace('vec4(c / a, a * uA)', 'vec4(c * smoothstep(0.35, 1.0, max(c.r, c.g)), 1.0)'), depthTest: false }),
      blur: new THREE.ShaderMaterial({ uniforms: { t: { value: null }, d: { value: new THREE.Vector2() } }, depthTest: false,
        vertexShader: 'varying vec2 v; void main() { v = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }',
        fragmentShader: 'varying vec2 v; uniform sampler2D t; uniform vec2 d; void main() { vec3 s = vec3(0.0); float w = 0.0; for (int i = -10; i <= 10; i++) { float k = exp(-float(i * i) / 32.0); s += k * texture2D(t, v + float(i) * d).rgb; w += k; } gl_FragColor = vec4(s / w, 1.0); }' }) };
  }
  const g = glow, prev = R.getRenderTarget(), cc = R.getClearColor(new THREE.Color()), ca = R.getClearAlpha();
  const pass = (m, to, from, x, y) => { g.quad.material = m; if (from) { m.uniforms.t.value = from.texture; m.uniforms.d.value.set(x / NG, y / NG); } R.setRenderTarget(to); R.setClearColor(0x000000, 1); R.clear(); R.render(g.scene, g.cam); };
  pass(g.src, g.a); pass(g.blur, g.b, g.a, 0.6, 0); pass(g.blur, g.a, g.b, 0, 0.6);     // stretto
  pass(g.blur, g.b, g.a, 2.4, 0); pass(g.blur, g.c, g.b, 0, 2.4);                       // largo
  R.setRenderTarget(prev); R.setClearColor(cc, ca);
  return g;
}
// time: secondi di scena; grow: da 0 a 1 la materia riempie il disco da fuori verso dentro.
// outward: si riempie invece dal centro in fuori, a spirale (materiale che ricade). ring: quanto è acceso il filo di luce, se diverso da grow.
export function accretion({ c, rs, time = 0, grow = 1, alpha = 1, outward = false, ring = null }) {
  const { st, take, srgbArr } = kit3d;
  if (!st.active || alpha < 0.01 || (grow < 0.01 && !ring)) return;
  if (!pathTex) {
    const h = Uint16Array.from(pathTable(), v => THREE.DataUtils.toHalfFloat(v));
    pathTex = new THREE.DataTexture(h, TB, TF, THREE.RedFormat, THREE.HalfFloatType);
    pathTex.minFilter = pathTex.magFilter = THREE.LinearFilter; pathTex.needsUpdate = true;
  }
  const m = take('accretion', () => {
    const v3 = () => ({ value: new THREE.Vector3() }), q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      uniforms: { uT: { value: pathTex }, uL: { value: 1 }, uA: { value: 1 }, uGrow: { value: 1 }, uOut: { value: 0 }, uRing: { value: 1 }, uTime: { value: 0 }, uDark: { value: 1 }, uPx: { value: 0.1 }, uNo: v3(), uNx: v3(), uNy: v3(), uBg: v3() },
      transparent: true, depthTest: false, depthWrite: false, fragmentShader: DISC_FRAG,
      vertexShader: `varying vec2 vP; void main() { vP = position.xy * ${HALF.toFixed(1)}; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    }));
    q.frustumCulled = false; q.renderOrder = -5; return q;
  });
  const p = st.camPos, z = norm([p[0] - c[0], p[1] - c[1], p[2] - (c[2] ?? 0)]), x = norm(cross(st.V.u, z)), y = cross(z, x), L = Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - (c[2] ?? 0)), u = m.material.uniforms;
  m.position.set(c[0], c[1], c[2] ?? 0);
  m.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(...x), new THREE.Vector3(...y), new THREE.Vector3(...z)));
  m.scale.setScalar(HALF * rs);
  u.uL.value = Math.max(12, L / rs); u.uA.value = alpha; u.uGrow.value = grow; u.uOut.value = outward ? 1 : 0; u.uRing.value = ring ?? grow; u.uTime.value = time; u.uDark.value = st.dark ? 1 : 0; u.uPx.value = st.pxScale / rs;
  u.uNo.value.set(x[2], y[2], z[2]); u.uNx.value.set(x[0], y[0], z[0]); u.uNy.value.set(x[1], y[1], z[1]);
  const B = srgbArr(st.M.bg); u.uBg.value.set(B[0], B[1], B[2]);
  if (!st.dark) return;
  const g = bloom(st.renderer, m.material), q = take('accretionGlow', () => {
    const e = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: { a: { value: null }, b: { value: null }, k: { value: 1 } }, transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
      vertexShader: 'varying vec2 v; void main() { v = position.xy * 0.5 + 0.5; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec2 v; uniform sampler2D a, b; uniform float k; void main() { vec2 e = smoothstep(0.0, 0.16, v) * smoothstep(0.0, 0.16, 1.0 - v); gl_FragColor = vec4((0.13 * texture2D(a, v).rgb + 0.50 * texture2D(b, v).rgb * vec3(1.0, 0.72, 0.46)) * k * e.x * e.y * mix(0.2, 1.0, smoothstep(2.2, 3.4, length(v - 0.5) * ${(2 * HALF).toFixed(1)})), 0.0); }` }));
    e.frustumCulled = false; e.renderOrder = -4; return e;
  });
  q.position.copy(m.position); q.quaternion.copy(m.quaternion); q.scale.copy(m.scale);
  q.material.uniforms.a.value = g.a.texture; q.material.uniforms.b.value = g.c.texture; q.material.uniforms.k.value = alpha;
}
