// Oggetti pieni con luce, ombre morbide e spigoli smussati, sullo stesso motore del magnete (manim3d.js).
// Scena «blocco su un piano inclinato»: rampa (prisma triangolare), blocco, suolo. Le ombre si calcolano nello shader (distanze con segno).
// La grana della rampa dice l'attrito: liscia e lucida a μ = 0, ruvida quando cresce.
import * as THREE from '../../vendor/three/three.module.min.js';
import { kit3d } from './manim3d.js';
const { st, take } = kit3d;
const rgb = h => new THREE.Vector3(...[1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255));

const VERT = `varying vec3 vW, vN, vL; void main() { vL = position; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }`;
const FRAG = `
  uniform vec3 uCol, uBg, uEye, uBoxC, uBoxH, uLight, uHc, uHh; uniform vec2 uA, uB, uC; uniform float uAng, uHz, uKind, uMu, uDark, uFar;
  varying vec3 vW, vN, vL;
  float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float vn(vec2 x) { vec2 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
  float box(vec3 p) { p -= uBoxC; float c = cos(uAng), s = sin(uAng); p.xy = vec2(c * p.x - s * p.y, s * p.x + c * p.y); vec3 q = abs(p) - uBoxH; return length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0); }
  float tri(vec2 p) {
    vec2 e0 = uB - uA, e1 = uC - uB, e2 = uA - uC, v0 = p - uA, v1 = p - uB, v2 = p - uC;
    vec2 q0 = v0 - e0 * clamp(dot(v0, e0) / dot(e0, e0), 0.0, 1.0), q1 = v1 - e1 * clamp(dot(v1, e1) / dot(e1, e1), 0.0, 1.0), q2 = v2 - e2 * clamp(dot(v2, e2) / dot(e2, e2), 0.0, 1.0);
    float s = sign(e0.x * e2.y - e0.y * e2.x);
    vec2 d = min(min(vec2(dot(q0, q0), s * (v0.x * e0.y - v0.y * e0.x)), vec2(dot(q1, q1), s * (v1.x * e1.y - v1.y * e1.x))), vec2(dot(q2, q2), s * (v2.x * e2.y - v2.y * e2.x)));
    return -sqrt(d.x) * sign(d.y);
  }
  float ramp(vec3 p) { vec2 w = vec2(tri(p.xy), abs(p.z) - uHz); return min(max(w.x, w.y), 0.0) + length(max(w, 0.0)); }
  float hang(vec3 p) { vec3 q = abs(p - uHc) - uHh; return length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0); }
  float map(vec3 p) { float d = 1e3; if (uHh.x > 0.0 && uKind != 3.0) d = min(d, hang(p)); if (uKind != 1.0) d = min(d, box(p)); if (uKind != 2.0) d = min(d, ramp(p)); return d; }
  float shadow(vec3 o, vec3 l) { float r = 1.0, t = 0.03; for (int i = 0; i < 30; i++) { float d = map(o + l * t); r = min(r, 7.0 * d / t); if (r < 0.01 || t > 14.0) break; t += clamp(d, 0.04, 0.9); } return smoothstep(0.0, 1.0, r); }
  void main() {
    vec3 n = normalize(vN), v = normalize(uEye - vW), l = normalize(uLight); vec3 col = uCol; float gloss = 26.0, spec = uKind == 2.0 ? 0.04 : 0.20;
    if (uKind == 2.0 && n.y > 0.3) {
      vec2 g = vec2(dot(vW.xy - uC, normalize(uB - uC)), vW.z); float m = clamp(uMu, 0.0, 1.2) / 1.2, fw = max(fwidth(g.x), fwidth(g.y)), fade = 1.0 - smoothstep(0.02, 0.06, fw), k = 0.5 + (vn(g * vec2(13.0, 17.0)) * 0.5 + vn(g.yx * 31.0) * 0.5 - 0.5) * (1.0 - smoothstep(0.05, 0.16, fw)) + (vn(g * 74.0) - 0.5) * 0.5 * fade;
      float e = 0.012; vec2 dg = vec2(vn((g + vec2(e, 0)) * 26.0) - vn(g * 26.0), vn((g + vec2(0, e)) * 26.0) - vn(g * 26.0)) / e;
      n = normalize(n - 0.022 * m * fade * vec3(dg.x, 0.0, dg.y)); col *= 1.18 + 1.5 * m * (k - 0.5); gloss = mix(90.0, 8.0, sqrt(m)); spec = mix(0.55, 0.05, sqrt(m));
    }
    if (uKind == 2.0 && abs(n.z) > 0.7) col *= mix(0.50, 0.80, smoothstep(0.0, 4.5, vW.y)) * mix(1.25, 1.0, uDark);   // la faccia davanti sta indietro: conta il piano
    vec3 o = vW + normalize(vN) * 0.012; float sh = shadow(o, l), ao = 1.0;
    for (int i = 1; i < 5; i++) { float h = 0.09 * float(i); ao -= (h - min(h, map(o + normalize(vN) * h))) * 1.15 / float(i); } ao = clamp(ao, 0.0, 1.0);
    float dif = max(dot(n, l), 0.0) * sh, sky = 0.5 + 0.5 * n.y; vec3 hv = normalize(l + v);
    float amb = mix(0.62, 0.40, uDark), key = mix(0.52, 0.86, uDark);
    vec3 c = col * (amb * (0.55 + 0.45 * sky) * ao + key * dif) + spec * pow(max(dot(n, hv), 0.0), gloss) * sh + col * 0.16 * pow(1.0 - max(dot(n, v), 0.0), 3.0) * ao;
    if (uKind == 0.0) { float occ = mix(1.0, sh, mix(0.42, 0.72, uDark)) * mix(1.0, ao, 0.75); float f = 1.0 - smoothstep(0.35, 1.0, length((vW.xz - vec2(uB.x * 0.5, 0.0)) / vec2(uFar, uFar * 0.62))); c = mix(uBg, uCol * occ, f); }
    gl_FragColor = vec4(c, 1.0);
  }`;

const cache = {};
function mesh(kind, geo, U) {
  const m = take('solid' + kind, () => new THREE.Mesh(new THREE.BufferGeometry(), new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, extensions: { derivatives: true }, side: kind ? THREE.FrontSide : THREE.DoubleSide,
    uniforms: Object.fromEntries(['uCol', 'uBg', 'uEye', 'uBoxC', 'uBoxH', 'uLight', 'uHc', 'uHh'].map(k => [k, { value: new THREE.Vector3() }]).concat(['uA', 'uB', 'uC'].map(k => [k, { value: new THREE.Vector2() }]), ['uAng', 'uHz', 'uKind', 'uMu', 'uDark', 'uFar'].map(k => [k, { value: 0 }]))) })));
  m.geometry = geo; m.material.uniforms.uKind.value = kind; m.renderOrder = 0; m.frustumCulled = false;
  for (const k in U) { const u = m.material.uniforms[k]; if (typeof U[k] === 'number') u.value = U[k]; else u.value.copy(U[k]); }
  return m;
}
const extrude = (key, slot, pts, depth, b) => {
  if (cache[slot]?.key === key) return cache[slot].geo;
  cache[slot]?.geo.dispose();
  const s = new THREE.Shape(); pts.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y))); s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, { depth: depth - 2 * b, bevelEnabled: true, bevelSize: b, bevelThickness: b, bevelOffset: -b, bevelSegments: 4 }); geo.translate(0, 0, -depth / 2 + b);
  cache[slot] = { key, geo }; return geo;
};

export function rampScene({ B, T, block, ang, w, h, d = 0.86, depth = 1.7, mu = 0, far = 11, hang = null }) {
  if (!st.active) return;
  const dark = st.dark, U = { uBg: rgb(st.M.bg), uEye: new THREE.Vector3(...st.camPos), uBoxC: new THREE.Vector3(block[0], block[1], 0), uBoxH: new THREE.Vector3(w / 2, h / 2, d / 2), uLight: new THREE.Vector3(-0.42, 0.88, 0.62),
    uA: new THREE.Vector2(0, 0), uB: new THREE.Vector2(...B), uC: new THREE.Vector2(...T), uHc: hang ? new THREE.Vector3(hang[0], hang[1], 0) : new THREE.Vector3(), uHh: hang ? new THREE.Vector3(hang[2] / 2, hang[3] / 2, 0.3) : new THREE.Vector3(), uAng: ang, uHz: depth / 2, uMu: mu, uDark: dark ? 1 : 0, uFar: far };
  const g = cache.ground ??= new THREE.PlaneGeometry(200, 200).rotateX(-Math.PI / 2);
  mesh(0, g, { ...U, uCol: rgb(dark ? '#191a1f' : '#ebe5d6') });
  const key = [B[0], T[1], depth].map(v => v.toFixed(3)).join();
  if (T[1] > 0.12) mesh(2, extrude(key, 'ramp', [[0, 0], B, T], depth, Math.min(0.05, T[1] * 0.1)), { ...U, uCol: rgb(dark ? '#6b7283' : '#c9bfa9') });
  const b = mesh(1, extrude([w, h, d].join(), 'block', [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]], d, 0.055), { ...U, uCol: rgb(dark ? '#3aa3c2' : '#3f8fae') });
  b.position.set(block[0], block[1], 0); b.rotation.set(0, 0, -ang);
  if (hang) { const [x, y, a, e] = hang; mesh(3, extrude([a, e].join(), 'hang', [[-a / 2, -e / 2], [a / 2, -e / 2], [a / 2, e / 2], [-a / 2, e / 2]], 0.6, 0.05), { ...U, uCol: rgb(dark ? '#c4574b' : '#b8493d') }).position.set(x, y, 0); }
}

/* ---------------- Scena libera: scatole, ruote con la gola e una fune ---------------- */
// solidScene({ boxes: [{ c, s, color, mu, cast }], wheels: [{ c, r, w, spin }], rope: { pts, r, from }, cx, far })
//   boxes: centro e lati (metri); mu dà la grana alla faccia di sopra; cast: false = non fa ombra (staffe sottili).
//   boxes accetta anche ang: rotazione antioraria nel piano xy (radianti), attorno al centro; mat: 'wood' | 'ice' | 'metal' | 'brick' = venature,
//     ghiaccio velato, metallo spazzolato, mattoni (senza mat la tinta è uniforme).
//   balls: [{ c, r, color, spin, mark, cast }] = sfere (al massimo 6 con ombra; cast: false = senza); mark disegna un meridiano che gira con spin
//     (o con q = [x, y, z, w], quaternione, se l'asse di rotazione è qualunque).
//   up: 'z' = scena vista dall'alto (camera3d con up 'z'): si costruisce comunque con y in alto, il punto (x, y, z) dell'esperimento
//     va dato come [x, z, −y]; cx, cz = centro del suolo illuminato.
//   bars: [{ a, b, r, color, cast }] = aste tonde fra due punti qualunque dello spazio (al massimo 4 con ombra).
//   prism: { x, w, h, d, color } = prisma triangolare dritto sul suolo (fulcro): vertice in alto in x, base w, profondità d. Uno per scena.
//   wheels: r è il raggio a cui passa l'asse della fune, spin in radianti (fori che girano); c può avere la terza coordinata,
//     cast: false = senza ombra (e fuori dal limite di 7).
//   discs: [{ c, r, w, ri, color, spin }] = dischi con l'asse lungo z, larghi w: pieni con ri = 0, cavi con raggio interno ri (al massimo 4).
//     mark su un disco, o mark: 'radius' su una sfera: una riga chiara dall'asse al bordo, che gira con spin (angolo della riga da +x).
//   ramp: { a, b, z0, z1, color, mu, slick, s0, L, lanes } = piano inclinato pieno da a (in alto) a b (in basso), fra le quote z0 e z1. Uno per scena.
//     mu dà la grana, liscia per z > slick; righe di partenza e di arrivo a s0 e s0 + L da a, lungo il piano;
//     lanes: [{ z, w, s, every, color }] = strada già percorsa (s) dipinta sulla corsia, con una tacca ogni every metri (al massimo 4).
//   springs: [{ a, b, n, r, wire, color }] = molle a elica fra due punti del piano z = 0 (n spire, raggio r, filo wire).
//   cyls: [{ c, r, w, in, spin, color, bands, around, cast }] = cilindri con l'asse lungo z (dischi, tamburi, anelli), centro c, raggio r, spessore w.
//     in = raggio interno (cavo); bands = larghezza in metri delle fasce concentriche sulla faccia; around = R disegna quattro copie a distanza R
//     da c, a 45° + spin (masse su una ruota): per l'ombra contano come una sola. Al massimo 8 con ombra.
//   rods: [{ a, b, r, r2, color, round, plate, spin, cast, draw }] = cilindri con l'asse qualunque, da a a b, raggio r (al massimo 14 con ombra).
//     Facce piane con lo spigolo smussato; round: estremi a mezza sfera e raggio che può passare da r a r2 (membra, aste);
//     plate: piatto girevole verticale, con la fascia a tacche sul bordo che gira con spin; draw: false = solo ombra.
//   beams: [{ c, s, yaw, color, cast, draw }] = scatole girate attorno alla verticale di yaw (al massimo 4 con ombra); draw: false = solo ombra.
//   turned: [{ c, prof, color, spin, sx, sz, pleats }] = solidi torniti attorno alla verticale: prof = [[raggio, quota], …] dal basso; sx, sz li
//     schiacciano nelle due direzioni orizzontali; pleats = numero di pieghe. Non fanno ombra: la si dà con rods e draw: false, un po' più stretti.
//   groups: [{ c: [x, z], r, n }] = al massimo due cilindri verticali che contengono tutta la scena (e le prime n aste nel primo, le altre nel secondo):
//     da lontano per l'ombra conta solo il gruppo. near: [x0, x1, h] = rettangolo (nel verso di spin) che contiene quel che sta sul piatto girevole: lontano da lì
//     il piatto non calcola l'ombra. Entrambi facoltativi, servono solo alla velocità.
//   ropes: [{ pts, r, from }] = più funi nella stessa scena (rope resta per una sola).
//   bound: [xmin, xmax, zmin, zmax] = pianta che contiene tutti gli oggetti con ombra (facoltativa): i punti del suolo il cui raggio verso la luce
//     non la attraversa non calcolano l'ombra. Conviene quando il suolo è grande e gli oggetti sono molti.
//   plates: [{ c, r, h, ri, color, col2, bevel, look, half, path }] = dischi con l'asse verticale (piattaforme, colonne, anelli): h altezza, ri raggio interno
//     (al massimo 6 con ombra; cast: false = senza). look dipinge la faccia di sopra: 'sectors' (spicchi col2, girano con yaw), 'road' (strada larga
//     2·half attorno a path.R, dentro e fuori col2), 'holes' (fondo forato), 'wall' (fori sulla parete).
//     path: { R, th0, sweep, th, color, ref } = circonferenza tratteggiata di raggio R, arco percorso da th0, raggio fino all'angolo th, asse di riferimento.
//   shapes: [{ pts, d, c, color, bevel, gloss }] = profilo nel piano xy estruso lungo z per d. Non fa ombra: la danno scatole con draw: false.
//   boxes con draw: false fanno solo ombra.
//   yaw: con up 'z' gira tutta la scena attorno alla verticale (radianti, antiorario): chi ruota resta fermo nel suo sistema; luce e occhio non girano.
//   unit: grandezza tipica della scena (1 = blocchi da un metro); floor: quota del suolo; light: direzione da cui viene la luce.
//   posts: [{ c, r, h, ri, color, mat, cast }] = dischi, piastre e anelli con l'asse verticale: centro c, raggio r, altezza h, raggio interno ri
//     (con plates al massimo 6 con ombra); draw: false = solo ombra (una pila di dischi ne fa una sola).
//   spots: [{ c, r, color, alpha }] = chiazze morbide distese in c (per esempio l'ombra a piombo di un corpo, che ne segna la x sul suolo). Non entrano nelle ombre.
//   jacket: { c, r, ri, h, yaw, color } = mezza camicia isolante attorno a un cilindro verticale, in spaccato: il lato aperto guarda verso yaw
//     (angolo della camera). La faccia tagliata è tratteggiata; fa ombra solo sul suolo, come se fosse intera.
//     grow (da 0 a 1, facoltativo): quanta ne è salita dal basso. A 0 non si vede, ma resta nel conto delle forme: lo shader non si ricompila.
//   pipe: { r1, r2, h1, h2, x } = condotto di vetro lungo x (da −x a x): qui solo l'ombra tenue, il resto lo disegna pipe3d.js.
//   rope: from = ascissa della corda nel primo punto; la treccia è legata al materiale, quindi scorre con la fune.
const NB = 9, NW = 7, NS = 6, NR = 4, NY = 8, ND = 4, NQ = 14, NZ = 4, NV = 6;
const FRAG2 = `
  uniform vec3 uCol, uBg, uEye, uLight, uBc[${NB}], uBh[${NB}]; uniform vec4 uW[${NW}]; uniform float uHw, uKind, uMu, uDark, uFar, uCx, uCz, uTop; uniform int uNb, uNw, uNs, uNo, uNr;
  uniform vec2 uBr[${NB}]; uniform vec4 uSo[${NS}], uRa[${NR}]; uniform vec3 uRb[${NR}];
  uniform vec4 uYa[${NY}], uYb[${NY}]; uniform vec2 uYs[${NY}]; uniform int uNy; uniform vec4 uBd;   // cilindri: (centro, around), (raggio medio, mezza parete, mezzo spessore), (cos, sin)
  uniform vec4 uCa[2], uCb[2]; uniform vec3 uCc[2]; uniform vec4 uPr; uniform float uPd, uMat; uniform vec3 uOb; uniform vec4 uPi; uniform vec2 uPl;
  uniform vec4 uDs[${ND}], uRp, uMk, uLn[${ND}]; uniform vec2 uDh[${ND}], uRz; uniform vec3 uLc[${ND}], uRs; uniform int uNd;
  uniform vec4 uQa[${NQ}], uQb[${NQ}], uZa[${NZ}], uTt; uniform vec3 uZb[${NZ}]; uniform vec2 uZs[${NZ}]; uniform int uNq, uNz, uSelf; uniform vec4 uGr[2]; uniform vec4 uPt[2]; uniform vec3 uNear; float gT = 0.0;   // aste: (a, raggio), (verso, lunghezza; negativa se gli estremi sono tondi)
  uniform vec4 uVa[${NV}]; uniform vec2 uVb[${NV}]; uniform int uNv; uniform vec4 uJa; uniform vec2 uJh; uniform vec4 uLk, uPw, uPu; uniform vec3 uC2, uPc;   // dischi verticali; aspetto (tipo, mezza strada, giro); percorso (R, th0, arco, th), (riferimento, spessore)
  varying vec3 vW, vN; varying vec2 vU;
  float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float vn(vec2 x) { vec2 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
  float ray(vec2 q, float a, float R, float w) { vec2 e = vec2(cos(a), sin(a)); float x = dot(q, e), y = abs(q.x * e.y - q.y * e.x), f = fwidth(length(q)); return (1.0 - smoothstep(w - f, w + f, y)) * step(0.0, x) * (1.0 - smoothstep(R - f, R + f, x)); }
  float arc(float a, float a0, float s) { return abs(s) >= 6.2831853 ? 1.0 : step(mod((a - a0) * (s < 0.0 ? -1.0 : 1.0), 6.2831853), abs(s)); }
#ifdef F_V
  // Faccia di sopra (o parete) di un disco verticale: q in pianta, antiorario; a è l'angolo nella scena, b quello solidale a chi gira.
  vec3 paint(vec3 col, vec3 n) {
    vec2 q = vec2(vW.x, -vW.z); float r = length(q), fr = max(fwidth(r), 1e-5), b = atan(q.y, q.x), a = b + uLk.z; bool top = n.y > 0.7;
    vec3 ink = mix(vec3(0.20, 0.18, 0.15), vec3(0.97, 0.95, 0.89), uDark);
    if (uLk.x == 1.0 && top) { float k = b * 12.0, w = 12.0 * fr / max(r, 1e-4); col = mix(col, uC2, smoothstep(-w, w, sin(k))); }
    if (uLk.x == 2.0 && top) {
      float d = abs(r - uPw.x), h = uLk.y; vec2 g = vec2(a * uPw.x, r) * 9.0; float gr = vn(q * 14.0) * 0.5 + vn(q * 37.0) * 0.5, as = 1.0 - smoothstep(h - fr, h + fr, d);
      col = mix(uC2 * (0.90 + 0.20 * gr * (1.0 - smoothstep(0.03, 0.12, fr))), col * (0.92 + 0.16 * gr), as);
      col = mix(col, vec3(0.93, 0.92, 0.87), 0.85 * (1.0 - smoothstep(0.016 - fr * 0.5, 0.016 + fr, abs(d - h * 0.88))));
    }
    if ((uLk.x == 3.0 && top) || (uLk.x == 4.0 && abs(n.y) < 0.4)) {   // fori: file concentriche sul fondo, file sfalsate sulla parete
      float st = 0.30, v = top ? r / st : vW.y / st, row = floor(v), R0 = top ? (row + 0.5) * st : max(uLk.y, st), m = floor(6.2831853 * R0 / st), u = (b / 6.2831853 + 0.5) * m + 0.5 * mod(row, 2.0);
      vec2 c = vec2(fract(u) - 0.5, fract(v) - 0.5) * st; float d = length(c), f = max(fr, fwidth(vW.y)) + 0.003;
      if (!top || row > 1.5) col *= mix(0.34, 1.0, smoothstep(0.052 - f, 0.052 + f, d));
    }
    if (uPw.x > 0.0 && top) {
      float w = uPu.y, d = abs(r - uPw.x), on = 1.0 - smoothstep(w - fr, w + fr, d), k = fract(a * 48.0 / 6.2831853) - 0.5, kw = 48.0 / 6.2831853 * fr / max(r, 1e-4);
      col = mix(col, ink, (uLk.x == 2.0 ? 0.85 : 0.6) * on * (1.0 - smoothstep(0.27 - kw, 0.27 + kw, abs(k))));
      float t = mod(uPw.w, 6.2831853), ra = 0.27 * uPw.x;
      col = mix(col, ink, 0.55 * uPu.x * ray(q, -uLk.z, 10.0 * uPw.x, w * 0.5));
      col = mix(col, ink, 0.10 * uPu.x * arc(a, 0.0, t) * (1.0 - smoothstep(ra - fr, ra + fr, r)));
      col = mix(col, ink, 0.9 * uPu.x * arc(a, 0.0, t) * (1.0 - smoothstep(w * 0.8 - fr, w * 0.8 + fr, abs(r - ra))));
      col = mix(col, ink, 0.75 * uPu.z * ray(q, uPw.w - uLk.z, uPw.x, w * 0.8));
      col = mix(col, uPc, 0.95 * (1.0 - smoothstep(w * 1.7 - fr, w * 1.7 + fr, d)) * (abs(uPw.z) > 1e-4 ? arc(a, uPw.y, uPw.z) : 0.0));
    }
    return col;
  }
#endif
  // Distanza dall'elica: si riporta il punto alla spira più vicina.
  float coil(vec3 p, vec4 A, vec4 B, vec3 C) {
    vec3 q = p - A.xyz, e = cross(vec3(0.0, 0.0, 1.0), B.xyz); float ax = dot(q, B.xyz), u = dot(q, e), h = (B.w - 2.0 * C.z) / C.x;
    float far = max(length(vec2(u, q.z)) - A.w - C.y, abs(ax - B.w * 0.5) - B.w * 0.5); if (far > 0.2) return far;   // lontano basta il cilindro che la contiene
    float a = ax - C.z - atan(q.z, u) / 6.2831853 * h; a -= h * floor(a / h + 0.5);
    return (max(length(vec2(length(vec2(u, q.z)) - A.w, a)), abs(ax - B.w * 0.5) - (B.w * 0.5 - C.z)) - C.y) * 0.8;
  }
  float wedge(vec3 p) {   // prisma a base isoscele: uPr = (x, quota della base, mezza base, altezza)
    vec2 q = vec2(abs(p.x - uPr.x), p.y - uPr.y), e = vec2(-uPr.z, uPr.w), v = q - vec2(uPr.z, 0.0), a = vec2(q.x - min(q.x, uPr.z), q.y), b = v - e * clamp(dot(v, e) / dot(e, e), 0.0, 1.0);
    vec2 w = vec2(sqrt(min(dot(a, a), dot(b, b))) * (max(-q.y, dot(v, vec2(uPr.w, uPr.z))) > 0.0 ? 1.0 : -1.0), abs(p.z) - uPd);
    return min(max(w.x, w.y), 0.0) + length(max(w, 0.0));
  }
  float seg(vec2 p, vec2 e) { p -= e * clamp(dot(p, e) / dot(e, e), 0.0, 1.0); return dot(p, p); }
  float slope(vec3 p) {   // piano inclinato: triangolo rettangolo a, b, piede di a
    vec2 q = p.xy - uRp.xy, e = uRp.zw - uRp.xy, c = vec2(0.0, e.y); float o = max(max(-q.x, e.y - q.y), dot(q, vec2(-e.y, e.x)) / length(e));
    vec2 w = vec2(sqrt(min(seg(q, e), min(seg(q, c), seg(q - c, vec2(e.x, 0.0))))) * sign(o), abs(p.z - uRz.x) - uRz.y);
    return min(max(w.x, w.y), 0.0) + length(max(w, 0.0));
  }
  float map(vec3 p) {
    // Gruppi: chi è fuori dal cilindro che ne contiene uno, tanto da non toccarne nemmeno la penombra, usa solo quello.
    float g0 = 1e3, g1 = 1e3; bool far0 = false, far1 = false;
#ifdef F_G
    if (uGr[0].z > 0.0) {
      float gm = max(0.4, gT / 7.0); g0 = length(p.xz - uGr[0].xy) - uGr[0].z; far0 = g0 > gm;
      if (uGr[1].z > 0.0) { g1 = length(p.xz - uGr[1].xy) - uGr[1].z; far1 = g1 > gm; }
      if (far0 && (far1 || uGr[1].z <= 0.0)) return min(g0, g1);
      g0 = min(far0 ? g0 : 1e3, far1 ? g1 : 1e3);
    }
#endif
    float d = 1e3;
#ifdef F_P
    if (uPd > 0.0) d = wedge(p);
#endif
#ifdef F_R
    if (uRz.y > 0.0 && uKind != 10.0) d = min(d, slope(p));   // è convesso: non fa ombra su sé stesso
#endif
#ifdef F_D
    for (int i = 0; i < F_D; i++) { float k = length(p.xy - uDs[i].xy); vec2 q = vec2(max(k - uDs[i].w, uDh[i].y - k), abs(p.z - uDs[i].z) - uDh[i].x); d = min(d, min(max(q.x, q.y), 0.0) + length(max(q, 0.0))); }
#endif
#ifdef F_V
    for (int i = 0; i < F_V; i++) { if (i >= uNv) break; float k = length(p.xz - uVa[i].xz); vec2 q = vec2(max(k - uVa[i].w, uVb[i].y - k), abs(p.y - uVa[i].y) - uVb[i].x); d = min(d, min(max(q.x, q.y), 0.0) + length(max(q, 0.0))); }
#endif
#ifdef F_J
    if (uKind == 0.0) { vec3 w = p - uJa.xyz; float k = length(w.xz); vec2 q = vec2(max(k - uJa.w, uJh.y - k), abs(w.y) - uJh.x); d = min(d, min(max(q.x, q.y), 0.0) + length(max(q, 0.0))); }
#endif
#ifdef F_S
    if (uKind != 5.0) for (int i = 0; i < F_S; i++) { d = min(d, coil(p, uCa[i], uCb[i], uCc[i])); }
#endif
#ifdef F_B
    for (int i = 0; i < F_B; i++) { vec3 q = p - uBc[i]; q.xy = vec2(uBr[i].x * q.x + uBr[i].y * q.y, uBr[i].x * q.y - uBr[i].y * q.x); q = abs(q) - uBh[i]; d = min(d, length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0)); }
#endif
#ifdef F_O
    for (int i = 0; i < F_O; i++) { d = min(d, length(p - uSo[i].xyz) - uSo[i].w); }
#endif
#ifdef F_A
    for (int i = 0; i < F_A; i++) { if (i >= uNr) break; vec3 e = uRb[i] - uRa[i].xyz, q = p - uRa[i].xyz; d = min(d, length(q - e * clamp(dot(q, e) / dot(e, e), 0.0, 1.0)) - uRa[i].w); }
#endif
#ifdef F_Y
    for (int i = 0; i < F_Y; i++) {
      vec3 q = p - uYa[i].xyz; float R = uYa[i].w * 0.70710678;
      if (R > 0.0) q.xy = abs(vec2(uYs[i].x * q.x + uYs[i].y * q.y, uYs[i].x * q.y - uYs[i].y * q.x)) - R;
      vec2 e = vec2(abs(length(q.xy) - uYb[i].x) - uYb[i].y, abs(q.z) - uYb[i].z); d = min(d, min(max(e.x, e.y), 0.0) + length(max(e, 0.0)));
    }
#endif
    d = min(d, g0);
#ifdef F_Q
    for (int i = 0; i < F_Q; i++) {
      if (i == uSelf) continue;
      if (float(i) < uGr[0].w ? far0 : far1) continue; vec3 q = p - uQa[i].xyz; float L = abs(uQb[i].w), t = dot(q, uQb[i].xyz);
      if (uQb[i].w < 0.0) d = min(d, length(q - uQb[i].xyz * clamp(t, 0.0, L)) - uQa[i].w);
      else { vec2 e = vec2(length(q - uQb[i].xyz * t) - uQa[i].w, abs(t - L * 0.5) - L * 0.5); d = min(d, min(max(e.x, e.y), 0.0) + length(max(e, 0.0))); }
    }
#endif
#ifdef F_Z
    for (int i = 0; i < F_Z; i++) { vec3 q = p - uZa[i].xyz; q = abs(vec3(uZs[i].x * q.x - uZs[i].y * q.z, q.y, uZs[i].y * q.x + uZs[i].x * q.z)) - uZb[i]; d = min(d, length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0)); }
#endif
#ifdef F_W
    if (uKind != 3.0) for (int i = 0; i < F_W; i++) { vec2 q = vec2(length(p.xy - uW[i].xy) - uW[i].z, abs(p.z - uW[i].w) - uHw); d = min(d, min(max(q.x, q.y), 0.0) + length(max(q, 0.0))); }
#endif
    return d;
  }
  float duct(vec3 p) {   // condotto: uPi = (r1, r2, h1, h2), uPl = (mezza lunghezza, mezzo raccordo)
    float k = 0.5 + 0.5 * sin(1.5707963 * clamp(p.x / uPl.y, -1.0, 1.0));
    return 0.8 * max(length(vec2(p.y - mix(uPi.z, uPi.w, k), p.z)) - mix(uPi.x, uPi.y, k), abs(p.x) - uPl.x);
  }
  float veil(vec3 o, vec3 l) { float r = 1.0, t = 0.03; for (int i = 0; i < 24; i++) { float d = duct(o + l * t); r = min(r, 6.0 * d / t); if (r < 0.01 || o.y + l.y * t > uTop) break; t += clamp(d, 0.06, 1.0); } return mix(0.5, 1.0, smoothstep(0.0, 1.0, r)); }
  float shadow(vec3 o, vec3 l) { float r = 1.0, t = 0.03; for (int i = 0; i < 28; i++) { gT = t; float d = map(o + l * t); r = min(r, 7.0 * d / t); if (r < 0.01 || t > 12.0 || o.y + l.y * t > uTop) break; t += clamp(d, 0.05, 1.2); } gT = 0.0; return smoothstep(0.0, 1.0, r); }
  void main() {
    float f = 1.0;
    if (uKind == 0.0) { f = 1.0 - smoothstep(0.35, 1.0, length((vW.xz - vec2(uCx, uCz)) / vec2(uFar, uFar * 0.62))); if (f < 0.004) { gl_FragColor = vec4(uBg, 1.0); return; } }
    vec3 n = normalize(vN), g0 = n, v = normalize(uEye - vW), l = normalize(uLight), col = uCol; float gloss = 26.0, spec = uKind == 2.0 || uKind == 5.0 ? 0.42 : 0.16;
    if (uMu >= 0.0 && uKind == 1.0 && n.y > 0.7) {
      vec2 g = vW.xz; float m = clamp(uMu, 0.0, 1.2) / 1.2, fw = max(fwidth(g.x), fwidth(g.y)), k = 0.5 + (vn(g * vec2(13.0, 17.0)) * 0.5 + vn(g.yx * 31.0) * 0.5 - 0.5) * (1.0 - smoothstep(0.05, 0.16, fw)) + (vn(g * 74.0) - 0.5) * 0.5 * (1.0 - smoothstep(0.02, 0.06, fw));
      col *= 1.18 + 1.5 * m * (k - 0.5); gloss = mix(90.0, 8.0, sqrt(m)); spec = mix(0.55, 0.05, sqrt(m));
    }
    if (uKind == 3.0) {   // treccia: solchi obliqui e un segno ogni 40 cm di corda
      float a = vU.x * 44.0 + vU.y, w = fwidth(a), s = mix(sin(a) * 0.5 + 0.5, 0.5, smoothstep(1.2, 3.0, w)), q = abs(fract(vU.x / 0.4) - 0.5) * 0.4;
      col *= 0.68 + 0.5 * s; col = mix(col * 0.38, col, smoothstep(0.022, 0.034, q)); spec = 0.05;
    }
    if (uMat > 0.5) {   // materiale della scatola, legato al corpo: si muove con lui
      vec3 q = vW - uOb;
      if (uMat < 1.5) { float d = length(q.yz * vec2(1.0, 0.8) + vec2(1.1, 0.7)) + 0.10 * vn(q.xz * vec2(1.6, 2.0) + q.y) + 0.02 * vn(vec2(q.x * 3.0, q.y * 30.0)), a = d * 40.0, s = mix(sin(a) * 0.5 + 0.5, 0.5, smoothstep(1.5, 3.5, fwidth(a))); col *= 0.86 + 0.20 * s * s + 0.14 * vn(vec2(q.x * 5.0, (q.y + q.z) * 60.0)); spec = 0.05; gloss = 12.0; }
      else if (uMat < 2.5) { float c = vn(q.xy * 2.6 + q.z * 1.7) * 0.6 + vn(q.zy * 7.0 + q.x * 5.0) * 0.4; col = mix(col, vec3(0.95, 0.98, 1.0), 0.42 * smoothstep(0.35, 0.8, c) + 0.35 * pow(1.0 - max(dot(n, v), 0.0), 2.0)); gloss = 80.0; spec = 0.5; }
      else if (uMat > 3.5) {   // mattoni a corsi sfalsati, contati dal basso della scatola
        vec2 k = abs(n.y) > 0.7 ? q.xz : abs(n.x) > 0.7 ? q.zy : q.xy; k /= vec2(0.62, 0.27); k.x += 0.5 * mod(floor(k.y), 2.0); vec2 e = abs(fract(k) - 0.5), w = fwidth(k), i = floor(k);
        float j = max(smoothstep(0.46 - w.x, 0.46 + w.x, e.x), smoothstep(0.42 - w.y, 0.42 + w.y, e.y)) * (1.0 - smoothstep(0.35, 0.8, max(w.x, w.y))); col *= mix(0.84 + 0.30 * h21(i + 3.0), 1.0, smoothstep(0.35, 0.8, max(w.x, w.y))); col = mix(col, uCol * 0.55, j); spec = 0.04; gloss = 10.0;
      }
      else { vec3 e = reflect(-v, n); col *= 0.80 + 0.42 * smoothstep(-0.35, 0.75, e.y) + 0.07 * (vn(vec2(q.x * 4.0, (q.y + q.z) * 120.0)) - 0.5); gloss = 44.0; spec = 0.55; }
    }
#ifdef F_J
    if (uKind == 17.0) {   // isolante: schiuma granulosa, tratteggio sulla faccia tagliata
      vec3 q = vW - uOb; float a = atan(q.z, q.x), fw = fwidth(q.y); col *= 0.90 + 0.20 * vn(vec2(a * 26.0, q.y * 26.0)) * (1.0 - smoothstep(0.02, 0.05, fw)); spec = 0.03; gloss = 8.0;
      if (abs(n.y) < 0.3 && abs(dot(n.xz, normalize(q.xz))) < 0.3) { float t = (length(q.xz) + q.y) * 9.0, w = fwidth(t); col *= mix(0.62, 1.12, smoothstep(0.16 - w, 0.16 + w, abs(fract(t) - 0.5))); }
    }
#endif
    if (uKind == 6.0 && uMu > 0.0) { float m = abs(fract(vU.x * 2.0) - 0.5) * sin(3.14159 * vU.y); col *= mix(0.45, 1.0, smoothstep(0.012, 0.02, m)); }   // meridiano della sfera
    if (uMk.w > 0.0) {   // riga chiara dall'asse al bordo: lo stesso segno su sfera, disco e anello
      vec2 q = vW.xy - uMk.xy, e = vec2(cos(uMk.z), sin(uMk.z)); float a = dot(q, e), b = abs(q.x * e.y - q.y * e.x), w = fwidth(b);
      col = mix(col, vec3(0.97, 0.95, 0.89), (1.0 - smoothstep(uMk.w - w, uMk.w + w, b)) * step(0.0, a));
    }
#ifdef F_R
    if (uKind == 10.0 && abs(n.z) > 0.7) col *= mix(0.50, 0.80, smoothstep(0.0, 4.5, vW.y)) * mix(1.25, 1.0, uDark);   // la faccia davanti sta indietro: conta il piano
    if (uKind == 10.0 && n.y > 0.05 && abs(n.z) < 0.5) {
      vec2 e = normalize(uRp.zw - uRp.xy), g = vec2(dot(vW.xy - uRp.xy, e) - uRs.x, vW.z); float m = clamp(uMu, 0.0, 1.2) / 1.2 * step(g.y, uRs.z), fw = max(fwidth(g.x), fwidth(g.y));
      float k = 0.5 + (vn(g * vec2(13.0, 17.0)) * 0.5 + vn(g.yx * 31.0) * 0.5 - 0.5) * (1.0 - smoothstep(0.05, 0.16, fw)) + (vn(g * 74.0) - 0.5) * 0.5 * (1.0 - smoothstep(0.02, 0.06, fw));
      col *= 1.12 + 1.5 * m * (k - 0.5); gloss = mix(90.0, 8.0, sqrt(m)); spec = mix(0.55, 0.05, sqrt(m));
      vec3 wh = vec3(0.97, 0.95, 0.89); float ax = fwidth(g.x), az = fwidth(g.y);
      for (int i = 0; i < ${ND}; i++) {
        float on = 1.0 - smoothstep(uLn[i].y - az, uLn[i].y + az, abs(g.y - uLn[i].x)); if (on <= 0.0 || uLn[i].y <= 0.0) continue;
        on *= smoothstep(-ax, ax, g.x + 0.02); float done = 1.0 - smoothstep(uLn[i].z - ax, uLn[i].z + ax, g.x);
        col = mix(col, uLc[i], 0.62 * on * done);
        if (uLn[i].w > 0.0) { float j = floor(g.x / uLn[i].w + 0.5) * uLn[i].w; col = mix(col, wh, on * (1.0 - smoothstep(0.045 - ax, 0.045 + ax, abs(g.x - j))) * step(j, uLn[i].z + 1e-4)); }
      }
      for (int i = 0; i < 2; i++) col = mix(col, mix(vec3(0.22, 0.19, 0.15), wh, uDark), (i == 0 ? 0.35 : 0.8) * (1.0 - smoothstep(0.03 - ax, 0.03 + ax, abs(g.x - float(i) * uRs.y))));
    }
#endif
    if (uKind == 12.0 && uTt.x > 0.0) {   // piatto girevole: fascia a tacche sul bordo; tutù: pieghe
      vec3 q = vW - uOb; float a = atan(-q.z, q.x) - uTt.y, k = length(q.xz) / uTt.z;
      if (uTt.x < 1.5) {
        float u = a * 36.0 / 6.2831853, w = fwidth(k), e = max(36.0 / 6.2831853 * fwidth(q.x / max(length(q.xz), 1e-3)) + 36.0 / 6.2831853 * fwidth(q.z / max(length(q.xz), 1e-3)), 1e-3), b = 1.0 - smoothstep(0.25 - e, 0.25 + e, abs(fract(u) - 0.5));
        float band = smoothstep(0.925 - w, 0.925 + w, k) * (1.0 - smoothstep(0.965 - w, 0.965 + w, k)) * step(0.9, n.y);
        col = mix(col, mix(vec3(0.30, 0.27, 0.22), vec3(0.93, 0.91, 0.86), uDark), 0.42 * band * b); col *= 1.0 - 0.22 * (1.0 - smoothstep(0.006, 0.006 + w, abs(k - 0.905))) * step(0.9, n.y);
      } else { float c = sin(a * uTt.w); col *= 0.86 + 0.14 * c * smoothstep(0.2, 0.7, k); }
    }
    if (uKind == 9.0 && uMu > 0.0 && abs(n.z) > 0.9) { float q = length(vU) / uMu, w = fwidth(q) * 3.14159; col *= mix(0.74, 1.08, smoothstep(-w, w, sin(3.14159 * q))); }   // fasce concentriche
#ifdef F_V
    if (uKind == 14.0) { col = paint(col, n); gloss = 40.0; spec = uMu >= 0.0 ? uMu : 0.14; }
#endif
    if (uKind == 15.0 || uKind == 18.0) { gloss = 60.0; spec = uMu >= 0.0 ? uMu : 0.3; }
    if (uKind == 0.0 && uBd.y > uBd.x) {   // suolo: il tratto di raggio sotto uTop, visto in pianta, tocca il rettangolo degli oggetti (allargato della penombra)?
      float T = (uTop - vW.y) / l.y, m = max(0.4, T / 7.0); vec2 k = T * l.xz, a = (uBd.xz - m - vW.xz) / k, b = (uBd.yw + m - vW.xz) / k, lo = min(a, b), hi = max(a, b);
      if (max(max(lo.x, lo.y), 0.0) > min(min(hi.x, hi.y), 1.0)) { gl_FragColor = vec4(mix(uBg, uCol, f), 1.0); return; }
    }
    bool clear = false, dark = false;
#ifdef F_Q
    if (uKind == 0.0 && uPt[0].z > 0.0) {   // sotto un piatto girevole: il raggio verso la luce lo buca di sicuro, oppure passa lontano da tutti i gruppi
      float T = (uTop - vW.y) / l.y, m = max(0.4, T / 7.0); vec2 h = T * l.xz; clear = uGr[0].z > 0.0;
      for (int i = 0; i < 2; i++) {
        if (uPt[i].z > 0.0 && length(vW.xz + l.xz * (uPt[i].w - vW.y) / l.y - uPt[i].xy) < uPt[i].z) dark = true;
        if (uGr[i].z > 0.0) { vec2 w = uGr[i].xy - vW.xz; if (length(w - h * clamp(dot(w, h) / dot(h, h), 0.0, 1.0)) < uGr[i].z + m) clear = false; }
      }
    }
    if (uKind == 12.0 && uTt.x == 1.0 && uNear.z > 0.0 && g0.y > 0.9) {   // piatto girevole: come per il suolo, ma con il rettangolo che gira con lui
      vec2 w = vW.xz - uOb.xz, h = l.xz; float c = cos(uTt.y), s = sin(uTt.y), T = (uTop - vW.y) / l.y, m = max(0.4, T / 7.0);
      w = vec2(c * w.x - s * w.y, s * w.x + c * w.y); h = T * vec2(c * h.x - s * h.y, s * h.x + c * h.y);
      vec2 a = (vec2(uNear.x, -uNear.z) - m - w) / h, b = (uNear.yz + m - w) / h, lo = min(a, b), hi = max(a, b);
      clear = max(max(lo.x, lo.y), 0.0) > min(min(hi.x, hi.y), 1.0);
    }
#endif
    float sh = clear ? 1.0 : dark ? 0.0 : shadow(vW + g0 * 0.012, l), ao = 1.0;
#ifdef F_I
    if (uPl.x > 0.0) sh *= veil(vW + g0 * 0.012, l);
#endif
    if (!clear) for (int i = 1; i < 5; i++) { float h = 0.09 * float(i); ao -= (h - min(h, map(vW + g0 * (h + 0.012)))) * 1.15 / float(i); } ao = clamp(ao, 0.0, 1.0);
    if (uKind == 0.0) { float occ = mix(1.0, sh, mix(0.42, 0.72, uDark)) * mix(1.0, ao, 0.75); gl_FragColor = vec4(mix(uBg, uCol * occ, f), 1.0); return; }
    float dif = max(dot(n, l), 0.0) * sh, sky = 0.5 + 0.5 * n.y; vec3 hv = normalize(l + v);
    float amb = mix(0.62, 0.40, uDark), key = mix(0.52, 0.86, uDark);
    gl_FragColor = vec4(col * (amb * (0.55 + 0.45 * sky) * ao + key * dif) + spec * pow(max(dot(n, hv), 0.0), gloss) * sh + col * 0.16 * pow(1.0 - max(dot(n, v), 0.0), 3.0) * ao, 1.0);
  }`;
const VERT2 = `uniform mat4 uM; uniform float uU; varying vec3 vW, vN; varying vec2 vU; void main() { vU = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz / uU; vN = normalize(mat3(modelMatrix) * (normal / vec3(dot(modelMatrix[0].xyz, modelMatrix[0].xyz), dot(modelMatrix[1].xyz, modelMatrix[1].xyz), dot(modelMatrix[2].xyz, modelMatrix[2].xyz)))); gl_Position = projectionMatrix * viewMatrix * uM * w; }`;
// Molla: la geometria è una sola (ascissa lungo il filo, angolo nella sezione), l'elica la fa il vertex shader.
const VERT5 = `uniform mat4 uM; uniform float uU; uniform vec4 uO, uX; uniform vec3 uT; varying vec3 vW, vN; varying vec2 vU;
  vec3 e1; float ph(float s) { return 6.2831853 * uT.x * clamp((s * uX.w - uT.z) / (uX.w - 2.0 * uT.z), 0.0, 1.0); }
  vec3 rad(float s) { float f = ph(s); return cos(f) * e1 + vec3(0.0, 0.0, sin(f)); }
  vec3 at(float s) { float x = s * uX.w; return uO.xyz + uX.xyz * x + rad(s) * uO.w * smoothstep(0.0, uT.z, min(x, uX.w - x)); }
  void main() {
    e1 = cross(vec3(0.0, 0.0, 1.0), uX.xyz); float s = position.x, e = 0.0008;
    vec3 t = normalize(at(min(s + e, 1.0)) - at(max(s - e, 0.0))), n = rad(s); n = normalize(n - t * dot(n, t)); vec3 b = cross(t, n);
    vN = cos(position.y) * n + sin(position.y) * b; vU = vec2(0.0); vec3 w = at(s) + vN * uT.y; vW = w / uU;
    gl_Position = projectionMatrix * viewMatrix * uM * vec4(w, 1.0);
  }`;
const coilGeo = () => cache.coil ??= (() => {
  const A = 420, B = 8, pos = new Float32Array((A + 1) * (B + 1) * 3), idx = [];
  for (let i = 0; i <= A; i++) for (let j = 0; j <= B; j++) { const k = 3 * (i * (B + 1) + j); pos[k] = i / A; pos[k + 1] = j / B * Math.PI * 2; }
  for (let i = 0; i < A; i++) for (let j = 0; j < B; j++) { const a = i * (B + 1) + j, b = a + B + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(idx); return g;
})();
// Uniformi comuni alla scena: gli stessi oggetti per tutti i materiali, si aggiornano una volta a fotogramma.
const SH = { uBg: { value: new THREE.Vector3() }, uEye: { value: new THREE.Vector3() }, uLight: { value: new THREE.Vector3(-0.42, 0.88, 0.62) }, uBc: { value: Array.from({ length: NB }, () => new THREE.Vector3()) }, uBh: { value: Array.from({ length: NB }, () => new THREE.Vector3()) },
  uW: { value: Array.from({ length: NW }, () => new THREE.Vector4()) }, uHw: { value: 0.1 }, uDark: { value: 1 }, uFar: { value: 9 }, uCx: { value: 0 }, uCz: { value: 0 }, uTop: { value: 1e3 }, uM: { value: new THREE.Matrix4() }, uNb: { value: 0 }, uNw: { value: 0 }, uU: { value: 1 }, uNs: { value: 0 }, uNo: { value: 0 }, uNr: { value: 0 }, uNy: { value: 0 }, uBd: { value: new THREE.Vector4() },
  uYa: { value: Array.from({ length: NY }, () => new THREE.Vector4()) }, uYb: { value: Array.from({ length: NY }, () => new THREE.Vector4()) }, uYs: { value: Array.from({ length: NY }, () => new THREE.Vector2(1, 0)) },
  uBr: { value: Array.from({ length: NB }, () => new THREE.Vector2(1, 0)) }, uSo: { value: Array.from({ length: NS }, () => new THREE.Vector4()) }, uRa: { value: Array.from({ length: NR }, () => new THREE.Vector4()) }, uRb: { value: Array.from({ length: NR }, () => new THREE.Vector3()) },
  uCa: { value: [new THREE.Vector4(), new THREE.Vector4()] }, uCb: { value: [new THREE.Vector4(), new THREE.Vector4()] }, uCc: { value: [new THREE.Vector3(), new THREE.Vector3()] }, uPr: { value: new THREE.Vector4() }, uPd: { value: 0 }, uPi: { value: new THREE.Vector4() }, uPl: { value: new THREE.Vector2() },
  uDs: { value: Array.from({ length: ND }, () => new THREE.Vector4()) }, uDh: { value: Array.from({ length: ND }, () => new THREE.Vector2()) }, uNd: { value: 0 }, uRp: { value: new THREE.Vector4() }, uRz: { value: new THREE.Vector2() }, uVa: { value: Array.from({ length: NV }, () => new THREE.Vector4()) }, uVb: { value: Array.from({ length: NV }, () => new THREE.Vector2()) }, uNv: { value: 0 }, uJa: { value: new THREE.Vector4() }, uJh: { value: new THREE.Vector2() },
  uRs: { value: new THREE.Vector3() }, uLn: { value: Array.from({ length: ND }, () => new THREE.Vector4()) }, uLc: { value: Array.from({ length: ND }, () => new THREE.Vector3()) },
  uQa: { value: Array.from({ length: NQ }, () => new THREE.Vector4()) }, uQb: { value: Array.from({ length: NQ }, () => new THREE.Vector4()) }, uNq: { value: 0 }, uNz: { value: 0 }, uGr: { value: [new THREE.Vector4(), new THREE.Vector4()] }, uNear: { value: new THREE.Vector3() }, uPt: { value: [new THREE.Vector4(), new THREE.Vector4()] },
  uZa: { value: Array.from({ length: NZ }, () => new THREE.Vector4()) }, uZb: { value: Array.from({ length: NZ }, () => new THREE.Vector3()) }, uZs: { value: Array.from({ length: NZ }, () => new THREE.Vector2(1, 0)) } };
// Lo shader si compila con le sole famiglie di forme presenti nella scena e col loro numero (F_B = scatole, F_W = ruote…): cicli a
// lunghezza fissa e niente per le assenti (fino a 2,5 volte più veloce). Il numero non deve cambiare durante il moto: ogni cambio ricompila (le aste A hanno posto fisso: il filo sul piolo ne aggiunge una).
// Una famiglia nuova: la sua lettera nella chiamata a setFam in solidScene e `#ifdef F_x` attorno al suo ciclo in map().
let fam = '', defs = {};
export const famLog = new Set();
const setFam = o => { const k = Object.keys(o).filter(q => o[q]).map(q => q + o[q]).join(''); if (k !== fam) { fam = k; famLog.add(k); defs = Object.fromEntries(Object.keys(o).filter(q => o[q]).map(q => ['F_' + q, o[q]])); } };
const part = (kind, geo, col, mu = -1) => {
  const m = take('free' + kind + fam, () => new THREE.Mesh(geo, new THREE.ShaderMaterial({ defines: { ...defs }, vertexShader: kind === 5 ? VERT5 : VERT2, fragmentShader: FRAG2, side: kind === 0 || kind === 2 || kind === 5 || kind === 11 || kind === 12 || kind === 14 || kind === 16 ? THREE.DoubleSide : THREE.FrontSide,
    uniforms: { ...SH, uCol: { value: new THREE.Vector3() }, uKind: { value: kind }, uMu: { value: -1 }, uMk: { value: new THREE.Vector4() }, uTt: { value: new THREE.Vector4() }, uSelf: { value: -1 }, uMat: { value: 0 }, uOb: { value: new THREE.Vector3() }, ...(kind === 5 ? { uO: { value: new THREE.Vector4() }, uX: { value: new THREE.Vector4() }, uT: { value: new THREE.Vector3() } } : {}),
      ...(kind === 14 ? { uLk: { value: new THREE.Vector4() }, uPw: { value: new THREE.Vector4() }, uPu: { value: new THREE.Vector4() }, uC2: { value: new THREE.Vector3() }, uPc: { value: new THREE.Vector3() } } : {}) } })));
  m.geometry = geo; m.material.uniforms.uCol.value.copy(col); m.material.uniforms.uMu.value = mu; m.material.uniforms.uMk.value.w = 0; m.material.uniforms.uTt.value.x = 0; m.material.uniforms.uSelf.value = -1; m.frustumCulled = false; m.renderOrder = kind === 0 ? 1 : 0;   // il suolo per ultimo: dove è coperto non si calcola
  return m;
};
// Geometrie tenute finché servono: oltre 40 si butta la più vecchia (trascinando un cursore ne nasce una per valore).
const pool = new Map();
const keep = (key, make) => {
  let g = pool.get(key);
  if (g) { pool.delete(key); pool.set(key, g); return g; }
  g = make(); pool.set(key, g);
  if (pool.size > 40) { const [k, old] = pool.entries().next().value; old.dispose(); pool.delete(k); }
  return g;
};
const boxGeo = (s, U = 1) => keep('b' + U + s.map(v => v.toFixed(3)).join(), () => {
  const [w, h, d] = s, b = Math.min(0.045 * U, Math.min(w, h, d) * 0.22), q = new THREE.Shape();
  [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]].forEach(([x, y], i) => (i ? q.lineTo(x, y) : q.moveTo(x, y))); q.closePath();
  const g = new THREE.ExtrudeGeometry(q, { depth: d - 2 * b, bevelEnabled: true, bevelSize: b, bevelThickness: b, bevelOffset: -b, bevelSegments: 3 }); g.translate(0, 0, -d / 2 + b); return g;
});
// Ruota: due fianchi forati e, fra loro, il fondo della gola su cui poggia la fune.
const RIM = 1.13;
const wheelGeo = (r, w, side) => keep(['w', r, w, side].join(), () => {
  const R = side ? r * RIM : r - 0.03, q = new THREE.Shape(), t = side ? w * 0.26 : w * 0.5; q.absarc(0, 0, R, 0, Math.PI * 2, false);
  for (let i = 0; i < 5; i++) { const a = i * Math.PI * 0.4, h = new THREE.Path(); h.absarc(Math.cos(a) * r * 0.56, Math.sin(a) * r * 0.56, r * 0.2, 0, Math.PI * 2, true); q.holes.push(h); }
  const b = side ? 0.012 : 0, g = new THREE.ExtrudeGeometry(q, { depth: t - 2 * b, bevelEnabled: side, bevelSize: b, bevelThickness: b, bevelOffset: -b, bevelSegments: 2, curveSegments: 40 }); g.translate(0, 0, -t / 2 + b);
  const P = g.attributes.position, N = g.attributes.normal;   // facce piane: normale esatta anche per i triangoli sottilissimi fra i fori (se no restano graffi scuri)
  for (let i = 0; i < P.count; i += 3) { const z = P.getZ(i); if (Math.abs(z) > t / 2 - 1e-5 && Math.abs(P.getZ(i + 1) - z) + Math.abs(P.getZ(i + 2) - z) < 1e-5) for (let j = 0; j < 3; j++) N.setXYZ(i + j, 0, 0, Math.sign(z)); }
  return g;
});
// Cilindro pieno o cavo con gli spigoli smussati; sulle pareti curve le normali sono radiali, così non si vedono le facce.
const cylGeo = (r, w, ri = 0) => keep('y' + [r, w, ri].map(v => v.toFixed(3)).join(), () => {
  const b = Math.min(0.012, w * 0.2, (r - ri) * 0.25), q = new THREE.Shape(); q.absarc(0, 0, r, 0, Math.PI * 2, false);
  if (ri > 0) { const h = new THREE.Path(); h.absarc(0, 0, ri, 0, Math.PI * 2, true); q.holes.push(h); }
  const g = new THREE.ExtrudeGeometry(q, { depth: w - 2 * b, bevelEnabled: true, bevelSize: b, bevelThickness: b, bevelOffset: -b, bevelSegments: 2, curveSegments: 36 }); g.translate(0, 0, -w / 2 + b);
  const P = g.attributes.position, N = g.attributes.normal;
  for (let i = 0; i < P.count; i++) { const nz = N.getZ(i); if (Math.abs(nz) > 0.98) continue; const x = P.getX(i), y = P.getY(i), l = Math.hypot(x, y), k = (l < (r + ri) / 2 && ri > 0 ? -1 : 1) * Math.sqrt(1 - nz * nz) / l; N.setXYZ(i, x * k, y * k, nz); }
  return g;
});
const axleGeo = (r, w) => keep(['a', r, w].join(), () => new THREE.CylinderGeometry(r, r, w, 28).rotateX(Math.PI / 2));

// Disco pieno o cavo: profilo arrotondato fatto girare attorno all'asse. Un punto in più prima di ogni spigolo tiene piatte le facce.
const discGeo = (r, w, ri, b) => keep(['d', r, w, ri, b].join(), () => {
  const h = w / 2, q = [], corner = (x, y, sx, sy, back) => { for (let i = 0; i <= 4; i++) { const t = (back ? 4 - i : i) / 4 * Math.PI / 2; q.push(new THREE.Vector2(x - sx * b * (1 - Math.sin(t)), y - sy * b * (1 - Math.cos(t)))); } };
  const P = (x, y) => q.push(new THREE.Vector2(x, y)), e = b * 1.15;
  if (ri > 0) { P(ri, 0); P(ri, -h + e); corner(ri, -h, -1, -1, true); P(ri + e, -h); } else P(0, -h);
  P(r - e, -h); corner(r, -h, 1, -1, false); P(r, -h + e); P(r, h - e); corner(r, h, 1, 1, true); P(r - e, h);
  if (ri > 0) { P(ri + e, h); corner(ri, h, -1, 1, false); P(ri, h - e); P(ri, 0); } else P(0, h);
  return new THREE.LatheGeometry(q, 72).rotateX(Math.PI / 2);
});

// Asta con estremi a mezza sfera (raggi r e r2) e solido tornito, tutti e due attorno all'asse y.
const limbGeo = (r, r2, L) => keep('l' + [r, r2, L].map(v => v.toFixed(3)).join(), () => {
  const q = [], P = (x, y) => q.push(new THREE.Vector2(x, y));
  for (let i = 0; i <= 8; i++) { const t = i / 8 * Math.PI / 2; P(r * Math.sin(t), -r * Math.cos(t)); }
  for (let i = 0; i <= 8; i++) { const t = i / 8 * Math.PI / 2; P(r2 * Math.cos(t), L + r2 * Math.sin(t)); }
  return new THREE.LatheGeometry(q, 24);
});
const turnGeo = prof => keep('t' + prof.flat().map(v => v.toFixed(3)).join(), () => new THREE.LatheGeometry(new THREE.SplineCurve(prof.map(q => new THREE.Vector2(...q))).getPoints(prof.length * 6).map(q => q.setX(Math.max(0, q.x))), 48));
const UP = new THREE.Vector3(0, 1, 0), FWD = new THREE.Vector3(0, 0, 1), RN = 10, RP = 240;
// Camicia in spaccato: settore di corona circolare (la metà lontana da chi guarda) alto h.
const jacketGeo = (r, ri, h) => keep(['j', r, ri, h].join(), () => {
  const b = 0.012, q = new THREE.Shape(), a0 = 0.04, a1 = Math.PI - 0.04; q.absarc(0, 0, r, a0, a1, false); q.absarc(0, 0, ri, a1, a0, true); q.closePath();
  const g = new THREE.ExtrudeGeometry(q, { depth: h - 2 * b, bevelEnabled: true, bevelSize: b, bevelThickness: b, bevelOffset: -b, bevelSegments: 2, curveSegments: 48 }); g.translate(0, 0, -h / 2 + b);
  const P = g.attributes.position, N = g.attributes.normal;   // normali radiali sulle due pareti curve
  for (let i = 0; i < P.count; i++) { const x = P.getX(i), y = P.getY(i), l = Math.hypot(x, y), d = (N.getX(i) * x + N.getY(i) * y) / l; if (Math.abs(d) > 0.9) N.setXYZ(i, Math.sign(d) * x / l, Math.sign(d) * y / l, 0); }
  return g.rotateX(-Math.PI / 2);
});

function ropeGeo(pts, r, from, slot = 0) {
  const g = cache['rope' + slot] ??= (() => {
    const q = new THREE.BufferGeometry(), idx = [], n = RP * (RN + 1);
    for (const [k, s] of [['position', 3], ['normal', 3], ['uv', 2]]) q.setAttribute(k, new THREE.BufferAttribute(new Float32Array(n * s), s).setUsage(THREE.DynamicDrawUsage));
    for (let i = 0; i < RP - 1; i++) for (let j = 0; j < RN; j++) { const a = i * (RN + 1) + j, b = a + RN + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); }
    q.setIndex(idx); return q;
  })();
  const P = g.attributes.position.array, N = g.attributes.normal.array, U = g.attributes.uv.array, m = Math.min(pts.length, RP);
  let L = from;
  for (let i = 0; i < m; i++) {
    const p = pts[i], a = pts[Math.max(0, i - 1)], b = pts[Math.min(m - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / l, ny = (b[0] - a[0]) / l;
    if (i) L += Math.hypot(p[0] - a[0], p[1] - a[1]);
    for (let j = 0; j <= RN; j++) {
      const t = j / RN * Math.PI * 2, c = Math.cos(t), s = Math.sin(t), k = i * (RN + 1) + j;
      N[3 * k] = nx * c; N[3 * k + 1] = ny * c; N[3 * k + 2] = s; U[2 * k] = L; U[2 * k + 1] = t;
      P[3 * k] = p[0] + r * nx * c; P[3 * k + 1] = p[1] + r * ny * c; P[3 * k + 2] = r * s;
    }
  }
  for (const k of ['position', 'normal', 'uv']) g.attributes[k].needsUpdate = true;
  g.setDrawRange(0, (m - 1) * RN * 6);
  return g;
}
const COL = { ground: ['#191a1f', '#ebe5d6'], solid: ['#6b7283', '#c9bfa9'], steel: ['#8b93a6', '#a89f8d'], blue: ['#3aa3c2', '#3f8fae'], red: ['#c4574b', '#b8493d'], rope: ['#d9c39a', '#a58a5c'], pink: ['#b45fc0', '#a04bab'], green: ['#6fa85a', '#4f8a3f'], yellow: ['#d9b23c', '#b98d1f'], wood: ['#8a6a48', '#a98560'] };

// Profilo qualunque estruso lungo z, con gli spigoli smussati.
const shapeGeo = (pts, d, b) => keep('s' + d.toFixed(3) + b.toFixed(3) + pts.flat().map(v => v.toFixed(3)).join(), () => {
  const q = new THREE.Shape(); pts.forEach(([x, y], i) => (i ? q.lineTo(x, y) : q.moveTo(x, y))); q.closePath();
  const g = new THREE.ExtrudeGeometry(q, { depth: d - 2 * b, bevelEnabled: true, bevelSize: b, bevelThickness: b, bevelOffset: -b, bevelSegments: 3 }); g.translate(0, 0, -d / 2 + b); return g;
});
const LOOK = { sectors: 1, road: 2, holes: 3, wall: 4 }, YAW = new THREE.Matrix4();

const MAT = { wood: 1, ice: 2, metal: 3, brick: 4 };

const LIGHT = [-0.42, 0.88, 0.62];
export function solidScene({ boxes = [], wheels = [], rope = null, springs = [], balls = [], bars = [], cyls = [], ropes = [], bound = null, discs = [], ramp = null, prism = null, pipe = null, posts = [], jacket = null, spots = [], rods = [], beams = [], turned = [], groups = [], near = null, wheelW = 0.2, cx = 0, cz = 0, far = 9, unit = 1, floor = 0, up = 'y', light = LIGHT, plates = [], shapes = [], yaw = 0 }) {
  if (!st.active) return;
  const dark = st.dark, col = k => rgb(k?.[0] === '#' ? k : (COL[k] ?? COL.solid)[dark ? 0 : 1]), cast = boxes.filter(b => b.cast !== false).slice(0, NB), ws = wheels.filter(w => w.cast !== false).slice(0, NW);
  SH.uLight.value.set(...light); SH.uBg.value.copy(rgb(st.M.bg)); SH.uEye.value.set(...(up === 'z' ? [st.camPos[0], st.camPos[2], -st.camPos[1]] : st.camPos)).divideScalar(unit); up === 'z' ? SH.uM.value.makeRotationX(Math.PI / 2) : SH.uM.value.identity(); SH.uCz.value = cz / unit; SH.uU.value = unit; SH.uDark.value = dark ? 1 : 0; SH.uFar.value = far; SH.uCx.value = cx / unit; SH.uHw.value = wheelW / 2 / unit; SH.uNb.value = cast.length; SH.uNw.value = ws.length;
  cast.forEach((b, i) => { SH.uBc.value[i].set(...b.c).divideScalar(unit); SH.uBh.value[i].set(...b.s).divideScalar(2 * unit); SH.uBr.value[i].set(Math.cos(b.ang ?? 0), Math.sin(b.ang ?? 0)); });
  if (yaw) { SH.uM.value.multiply(YAW.makeRotationY(yaw)); for (const u of [SH.uLight, SH.uEye]) u.value.applyAxisAngle(UP, -yaw); }
  const vs = [...plates, ...posts].filter(c => c.cast !== false).slice(0, NV); SH.uNv.value = vs.length;
  vs.forEach((c, i) => { SH.uVa.value[i].set(c.c[0], c.c[1], c.c[2] ?? 0, c.r).divideScalar(unit); SH.uVb.value[i].set(c.h / 2, c.ri ?? 0).divideScalar(unit); });
  const os = balls.filter(b => b.cast !== false).slice(0, NS), rs = bars.filter(b => b.cast !== false).slice(0, NR), qs = rods.filter(b => b.cast !== false).slice(0, NQ), zs = beams.filter(b => b.cast !== false).slice(0, NZ), ys = cyls.filter(c => c.cast !== false).slice(0, NY);
  SH.uPl.value.set(pipe ? pipe.x / unit : 0, 1 / unit); if (pipe) SH.uPi.value.set(pipe.r1, pipe.r2, pipe.h1, pipe.h2).divideScalar(unit);
  // Quota oltre la quale non c'è più niente: il raggio dell'ombra si ferma lì, e i punti in luce costano molto meno.
  SH.uTop.value = 0.35 + Math.max(floor, prism ? floor + prism.h : floor, pipe ? Math.max(pipe.h1 + pipe.r1, pipe.h2 + pipe.r2) : floor, ...cast.map(b => b.c[1] + (b.ang ? Math.hypot(b.s[0], b.s[1]) : b.s[1]) / 2), ...ws.map(w => w.c[1] + w.r * RIM), ...os.map(b => b.c[1] + b.r), ...discs.map(b => b.c[1] + b.r), ...vs.map(b => b.c[1] + b.h / 2), jacket ? jacket.c[1] + jacket.h / 2 : floor, ramp ? ramp.a[1] : floor, ...rs.map(b => Math.max(b.a[1], b.b[1]) + b.r), ...ys.map(c => c.c[1] + (c.around ?? 0) + c.r), ...springs.map(q => Math.max(q.a[1], q.b[1]) + q.r + q.wire), ...qs.map(b => { const h = Math.abs(b.b[1] - b.a[1]), L = Math.hypot(b.b[0] - b.a[0], h, b.b[2] - b.a[2]) || 1; return Math.max(b.a[1], b.b[1]) + b.r * (b.round ? 1 : Math.sqrt(Math.max(0, 1 - h * h / L / L))); }), ...zs.map(b => b.c[1] + b.s[1] / 2)) / unit;
  setFam({ B: cast.length, W: ws.length, S: Math.min(2, springs.length), O: os.length, A: rs.length ? NR : 0, Y: ys.length, D: Math.min(ND, discs.length), R: ramp ? 1 : 0, P: prism ? 1 : 0, I: pipe ? 1 : 0, Q: qs.length, Z: zs.length, G: groups.length, J: jacket ? 1 : 0, V: vs.length || (plates.length ? 1 : 0) });
  bound ? SH.uBd.value.set(...bound).divideScalar(unit) : SH.uBd.value.set(0, 0, 0, 0);
  if (jacket?.grow != null) { const g = Math.max(1e-3, jacket.grow), h = jacket.h * g; jacket = { ...jacket, h, full: jacket.h, g, c: [jacket.c[0], jacket.c[1] - jacket.h / 2 + h / 2, jacket.c[2]] }; }
  if (jacket) { SH.uJa.value.set(...jacket.c, jacket.r).divideScalar(unit); SH.uJh.value.set(jacket.h / 2, jacket.ri).divideScalar(unit); } else SH.uJa.value.set(0, 0, 0, 0);
  SH.uNy.value = ys.length;
  ys.forEach((c, i) => {
    const ri = c.in ?? 0; SH.uYa.value[i].set(c.c[0], c.c[1], c.c[2] ?? 0, c.around ?? 0).divideScalar(unit);
    SH.uYb.value[i].set(ri ? (c.r + ri) / 2 : 0, ri ? (c.r - ri) / 2 : c.r, c.w / 2, 0).divideScalar(unit); SH.uYs.value[i].set(Math.cos(c.spin ?? 0), Math.sin(c.spin ?? 0));
  });
  SH.uNq.value = qs.length; SH.uNz.value = zs.length;
  for (let i = 0; i < 2; i++) { const g = groups[i]; g ? SH.uGr.value[i].set(g.c[0] / unit, g.c[1] / unit, g.r / unit, groups[1] ? g.n : 99) : SH.uGr.value[i].set(0, 0, 0, 99); }
  const pt = qs.filter(b => b.plate); for (let i = 0; i < 2; i++) { const b = pt[i]; b ? SH.uPt.value[i].set(b.b[0], b.b[2], b.r, (b.a[1] + b.b[1]) / 2).divideScalar(unit) : SH.uPt.value[i].set(0, 0, 0, 0); }
  near ? SH.uNear.value.set(...near).divideScalar(unit) : SH.uNear.value.set(0, 0, 0);
  qs.forEach((b, i) => { const v = new THREE.Vector3(...b.b).sub(new THREE.Vector3(...b.a)), L = v.length() || 1e-6; SH.uQa.value[i].set(...b.a, b.round ? Math.min(b.r, b.r2 ?? b.r) : b.r).divideScalar(unit); v.divideScalar(L); SH.uQb.value[i].set(v.x, v.y, v.z, (b.round ? -L : L) / unit); });
  zs.forEach((b, i) => { SH.uZa.value[i].set(...b.c, 0).divideScalar(unit); SH.uZb.value[i].set(...b.s).divideScalar(2 * unit); SH.uZs.value[i].set(Math.cos(b.yaw ?? 0), Math.sin(b.yaw ?? 0)); });
  SH.uNd.value = Math.min(ND, discs.length); SH.uRz.value.set(0, 0);
  discs.slice(0, ND).forEach((b, i) => { SH.uDs.value[i].set(b.c[0], b.c[1], b.c[2] ?? 0, b.r).divideScalar(unit); SH.uDh.value[i].set(b.w / 2, b.ri ?? 0).divideScalar(unit); });
  const mark = (m, b) => m.material.uniforms.uMk.value.set(b.c[0] / unit, b.c[1] / unit, b.spin ?? 0, b.r * 0.1 / unit);
  if (ramp) {
    const { a, b, z0, z1, lanes = [] } = ramp, h = a[1] - b[1], w = b[0] - a[0], d = z1 - z0, bev = Math.min(0.03, h * 0.1), k = 1 / unit;
    SH.uRp.value.set(...a, ...b).divideScalar(unit); SH.uRz.value.set((z0 + z1) / 2, d / 2).divideScalar(unit); SH.uRs.value.set((ramp.s0 ?? 0) * k, (ramp.L ?? 1e6) * k, (ramp.slick ?? 1e6) * k);
    for (let i = 0; i < ND; i++) { const q = lanes[i]; q ? SH.uLn.value[i].set(q.z, q.w / 2, q.s, q.every ?? 0).divideScalar(unit) : SH.uLn.value[i].set(0, 0, 0, 0); if (q) SH.uLc.value[i].copy(col(q.color)); }
    if (h > 0.01) part(10, extrude([w, h, d].map(v => v.toFixed(3)).join(), 'lanes', [[0, 0], [w, 0], [0, h]], d, bev), col(ramp.color), ramp.mu ?? 0.5).position.set(a[0], b[1], (z0 + z1) / 2);
  }
  SH.uNo.value = os.length; SH.uNr.value = rs.length;
  os.forEach((b, i) => SH.uSo.value[i].set(b.c[0], b.c[1], b.c[2] ?? 0, b.r).divideScalar(unit));
  rs.forEach((b, i) => { SH.uRa.value[i].set(b.a[0], b.a[1], b.a[2] ?? 0, b.r).divideScalar(unit); SH.uRb.value[i].set(b.b[0], b.b[1], b.b[2] ?? 0).divideScalar(unit); });
  ws.forEach((w, i) => SH.uW.value[i].set(w.c[0], w.c[1], w.r * RIM, w.c[2] ?? 0).divideScalar(unit));
  const ground = part(0, cache.ground2 ??= new THREE.PlaneGeometry(200, 200).rotateX(-Math.PI / 2), col('ground')); ground.position.set(cx, floor, cz); ground.scale.setScalar(Math.max(1, unit));
  SH.uNs.value = Math.min(2, springs.length);
  springs.slice(0, 2).forEach((q, i) => {
    const L = Math.hypot(q.b[0] - q.a[0], q.b[1] - q.a[1]), lead = Math.min(q.r * 0.9, L * 0.1), d = [(q.b[0] - q.a[0]) / L, (q.b[1] - q.a[1]) / L], w = Math.min(q.wire, (L - 2 * lead) / q.n * 0.46);
    SH.uCa.value[i].set(q.a[0] / unit, q.a[1] / unit, 0, q.r / unit); SH.uCb.value[i].set(d[0], d[1], 0, L / unit); SH.uCc.value[i].set(q.n, w / unit, lead / unit);
    const u = part(5, coilGeo(), col(q.color)).material.uniforms;
    u.uO.value.set(q.a[0], q.a[1], 0, q.r); u.uX.value.set(d[0], d[1], 0, L); u.uT.value.set(q.n, w, lead);
  });
  SH.uPd.value = prism ? prism.d / 2 / unit : 0;
  if (prism) {
    const { x, w, h, d } = prism, b = Math.min(0.03 * unit, w * 0.1); SH.uPr.value.set(x, floor, w / 2, h).divideScalar(unit);
    part(8, keep(['p', w, h, d, unit].map(v => v.toFixed?.(3) ?? v).join(), () => {
      const q = new THREE.Shape(); q.moveTo(-w / 2, 0); q.lineTo(w / 2, 0); q.lineTo(0, h); q.closePath();
      const g = new THREE.ExtrudeGeometry(q, { depth: d - 2 * b, bevelEnabled: true, bevelSize: b, bevelThickness: b, bevelOffset: -b, bevelSegments: 3 }); g.translate(0, 0, -d / 2 + b); return g;
    }), col(prism.color)).position.set(x, floor, 0);
  }
  for (const b of boxes) { if (b.draw === false) continue; const m = part(1, boxGeo(b.s, unit), col(b.color), b.mu ?? -1); m.position.set(...b.c); m.rotation.set(0, 0, b.ang ?? 0); m.material.uniforms.uMat.value = MAT[b.mat] ?? 0; m.material.uniforms.uOb.value.set(...b.c).divideScalar(unit); }
  for (const b of balls) { const m = part(6, cache.ball ??= new THREE.SphereGeometry(1, 56, 36), col(b.color), b.mark && b.mark !== 'radius' ? 1 : -1); if (b.mark === 'radius') mark(m, b); m.position.set(b.c[0], b.c[1], b.c[2] ?? 0); m.scale.setScalar(b.r); b.q ? m.quaternion.set(...b.q) : m.rotation.set(0, 0, b.spin ?? 0); }
  for (const b of discs) { const m = part(11, discGeo(b.r, b.w, b.ri ?? 0, Math.min(0.04 * unit, b.w * 0.12, (b.r - (b.ri ?? 0)) * 0.4)), col(b.color)); if (b.mark) mark(m, b); m.position.set(b.c[0], b.c[1], b.c[2] ?? 0); }
  for (const b of posts) {
    if (b.draw === false) continue;
    const m = part(16, discGeo(b.r, b.h, b.ri ?? 0, Math.min(0.025 * unit, b.h * 0.2, (b.r - (b.ri ?? 0)) * 0.4)), col(b.color)); m.position.set(b.c[0], b.c[1], b.c[2] ?? 0); m.rotation.set(Math.PI / 2, 0, 0);
    m.material.uniforms.uMat.value = MAT[b.mat] ?? 0; m.material.uniforms.uOb.value.set(b.c[0], b.c[1], b.c[2] ?? 0).divideScalar(unit);
  }
  if (jacket) { const m = part(17, jacketGeo(jacket.r, jacket.ri, jacket.full ?? jacket.h), col(jacket.color)); m.visible = (jacket.g ?? 1) > 2e-3; m.scale.y = jacket.g ?? 1; m.position.set(...jacket.c); m.rotation.set(0, -jacket.yaw, 0); m.material.uniforms.uOb.value.set(...jacket.c).divideScalar(unit); }
  for (const b of bars) {
    const m = part(7, cache.bar ??= new THREE.CylinderGeometry(1, 1, 1, 24), col(b.color)), A = new THREE.Vector3(b.a[0], b.a[1], b.a[2] ?? 0), B = new THREE.Vector3(b.b[0], b.b[1], b.b[2] ?? 0), L = A.distanceTo(B) || 1e-6;
    m.position.copy(A).add(B).multiplyScalar(0.5); m.scale.set(b.r, L, b.r); m.quaternion.setFromUnitVectors(UP, B.sub(A).divideScalar(L));
  }
  for (const b of rods) {
    if (b.draw === false) continue;
    const A = new THREE.Vector3(...b.a), v = new THREE.Vector3(...b.b).sub(A), L = v.length() || 1e-6; v.divideScalar(L);
    const m = part(12, b.round ? limbGeo(b.r, b.r2 ?? b.r, L) : discGeo(b.r, L, 0, Math.min(0.03 * unit, L * 0.14, b.r * 0.3)), col(b.color));
    m.quaternion.setFromUnitVectors(b.round ? UP : FWD, v); m.scale.setScalar(1); m.position.copy(A); if (!b.round) m.position.addScaledVector(v, L / 2);
    if (b.plate) { m.renderOrder = -1; m.material.uniforms.uSelf.value = qs.indexOf(b); m.material.uniforms.uOb.value.copy(A).divideScalar(unit); m.material.uniforms.uTt.value.set(1, b.spin ?? 0, b.r / unit, 0); }
  }
  for (const b of turned) {
    const m = part(12, turnGeo(b.prof), col(b.color)); m.position.set(...b.c); m.rotation.set(0, b.spin ?? 0, 0); m.scale.set(b.sx ?? 1, 1, b.sz ?? 1);
    if (b.pleats) { m.material.uniforms.uOb.value.set(...b.c).divideScalar(unit); m.material.uniforms.uTt.value.set(2, b.spin ?? 0, Math.max(...b.prof.map(q => q[0])) / unit, b.pleats); }
  }
  for (const b of spots) {
    const m = take('spot', () => new THREE.Mesh(cache.spot ??= new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uC: { value: new THREE.Vector3() }, uA: { value: 1 } },
      vertexShader: 'varying vec2 vQ; void main() { vQ = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'varying vec2 vQ; uniform vec3 uC; uniform float uA; void main() { gl_FragColor = vec4(uC, uA * (1.0 - smoothstep(0.55, 1.0, length(vQ)))); }' })));
    m.position.set(...b.c); m.scale.set(b.r, 1, b.r); m.material.uniforms.uC.value.copy(rgb(b.color ?? '#000000')); m.material.uniforms.uA.value = b.alpha ?? 0.5; m.renderOrder = 2; m.frustumCulled = false;
  }
  for (const b of beams) { if (b.draw === false) continue; const m = part(13, boxGeo(b.s, unit), col(b.color)); m.position.set(...b.c); m.rotation.set(0, b.yaw ?? 0, 0); }
  for (const w of [...ws, ...wheels.filter(w => w.cast === false)]) {
    const z0 = w.c[2] ?? 0;
    for (const z of [-0.37, 0, 0.37]) { const m = part(2, wheelGeo(w.r, wheelW, z !== 0), col('steel')); m.position.set(w.c[0], w.c[1], z0 + z * wheelW); m.rotation.set(0, 0, w.spin); }
    part(4, axleGeo(w.r * 0.13, wheelW * 1.9), col('steel')).position.set(w.c[0], w.c[1], z0);
  }
  for (const c of cyls) for (let k = 0; k < (c.around ? 4 : 1); k++) {
    const a = (c.spin ?? 0) + Math.PI * (0.25 + k / 2), R = c.around ?? 0, m = part(9, cylGeo(c.r, c.w, c.in), col(c.color), c.bands ? c.bands : -1);
    m.position.set(c.c[0] + R * Math.cos(a), c.c[1] + R * Math.sin(a), c.c[2] ?? 0); m.rotation.set(0, 0, c.spin ?? 0);
  }
  for (const c of plates) {
    const m = part(14, discGeo(c.r, c.h, c.ri ?? 0, c.bevel ?? Math.min(0.04 * unit, c.h * 0.3, (c.r - (c.ri ?? 0)) * 0.4)), col(c.color), c.gloss ?? -1), u = m.material.uniforms, q = c.path;
    m.position.set(...c.c); m.rotation.set(-Math.PI / 2, 0, 0);
    u.uLk.value.set(LOOK[c.look] ?? 0, (c.half ?? c.ri ?? 0) / unit, yaw, 0); u.uC2.value.copy(col(c.col2 ?? c.color));
    q ? u.uPw.value.set(q.R / unit, q.th0, q.sweep, q.th) : u.uPw.value.set(0, 0, 0, 0);
    if (q) { u.uPu.value.set(q.ref ?? 1, (q.w ?? 0.03 * unit) / unit, q.ray ?? 1, 0); u.uPc.value.copy(col(q.color)); }
  }
  for (const c of shapes) part(15, shapeGeo(c.pts, c.d, c.bevel ?? 0.03 * unit), col(c.color), c.gloss ?? -1).position.set(...c.c);
  (rope ? [rope, ...ropes] : ropes).forEach((q, i) => part(3, ropeGeo(q.pts, q.r ?? 0.034, q.from ?? 0, i), col('rope')));
}

// Per i moduli che aggiungono pezzi propri alla scena (pipe3d.js): stessa luce e stesse ombre.
export const solidKit = { part, keep, rgb, COL };
