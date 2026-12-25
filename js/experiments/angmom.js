import { tn, clamp } from '../core/math.js';
import { tex, palette } from '../core/manim.js';
import { uq } from '../core/units.js';
import { Stage, C, brace, symVal } from '../core/annot.js';
import { View3D, camera3d, background3d, orbit3d, cylinder, sphere } from '../core/view3d.js';
import { barGroup } from '../core/rigid.js';
import { solidScene } from '../core/solid3d.js';
import { forceScale, scaleBar } from '../core/forces.js';

const stage = new Stage(), back = background3d('angmom', { default3d: true, labels: false }), FRONT = new View3D();
const RP = 1.5;                                  // raggio della piattaforma (m)
const deg = Math.PI / 180;
const RMIN = 0.2, RMAX = 1.4;
const RB = 0.2;                                  // raggio del corpo della ballerina (cilindro)
const HZ = 1.1;                                  // quota delle mani della ballerina
const DX = 1.75;                                 // «Stessa coppia»: centri delle piattaforme A e B a x = ∓DX
let V = null, ink = null;                        // camera e palette dell'ultima scena, per toccare e trascinare
const phone = () => typeof innerWidth === 'number' && innerWidth <= 680;
const sheet = () => phone() && document.body.classList.contains('insp-open');   // il foglio dei parametri copre mezzo schermo

const sc_ = p => p.scene ?? 'arms';
const isTq = p => sc_(p) === 'torque';
const I0 = p => 0.5 * p.Mp * (sc_(p) === 'ballet' ? RB * RB : RP * RP);
// Momento d'inerzia di una piattaforma con le sue masse alla distanza r (nella scanalatura c'è un solo corpo).
const Iof = (p, r) => I0(p) + (sc_(p) === 'groove' ? 1 : 2) * p.m * r * r;
const rOf = p => 0.12 * Math.cbrt(p.m / 6);      // raggio delle sfere
const discR = p => Math.max(0.05, 0.17 * Math.cbrt(p.m / 6)), discW = p => Math.max(0.03, 0.1 * Math.cbrt(p.m / 6));   // dischi di ghisa: raggio e spessore
const railZ = p => Math.max(0.12, discR(p) + 0.03);   // quota dell'asta su cui scorrono i dischi
// Con «Avvicina e allontana» le masse vanno avanti e indietro lungo le guide da sole (periodo 6 s).
const rAuto = (r, t) => RMIN + (r - RMIN) * (0.5 + 0.5 * Math.cos(2 * Math.PI * t / 6));
// Piroetta (periodo 8 s): braccia aperte, si chiudono in 1 s, restano strette 3 s, si riaprono in 1 s.
const ease = u => u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u);
function rBallet(p, t) {
  const u = t % 8, c = u < 2 ? 0 : u < 3 ? ease(u - 2) : u < 6 ? 1 : 1 - ease(u - 6);
  return p.r + (RMIN - p.r) * c;
}

// Posizioni delle masse nel mondo: { r, a (angolo), x, y, z, cx (centro della piattaforma), B (piattaforma B) }.
function massPts(s, p) {
  const scn = sc_(p), r = s.t === 0 ? p.r : s.r, th = s.th, rr = scn === 'groove' ? rOf(p) : railZ(p);
  const Q = (cx, r, a, z, B = false) => ({ r, a, z, cx, B, x: cx + r * Math.cos(a), y: r * Math.sin(a) });
  if (scn === 'torque') return [Q(-DX, p.r, th, rr), Q(-DX, p.r, th + Math.PI, rr), Q(DX, p.r2, s.th2, rr, true), Q(DX, p.r2, s.th2 + Math.PI, rr, true)];
  if (scn === 'ballet') { const f = fold(r); return [Q(0, r, th + f, HZ), Q(0, r, th + Math.PI - f, HZ)]; }
  if (scn === 'groove') return [Q(0, r, th, rr)];
  return [Q(0, r, th, rr), Q(0, r, th + Math.PI, rr)];
}

// Chiudendo le braccia le mani vengono davanti al petto: la distanza dall'asse è sempre r, cambia solo la direzione.
const fold = r => 1.2 * (1 - ease((r - RMIN) / 0.5));

// Moto di una massa (B: sulla piattaforma B): r', accelerazione radiale e laterale. La guida, o il braccio, deve fornire proprio m·a.
function kin(s, p, B = false) {
  const scn = sc_(p);
  if (scn === 'torque') { const r = B ? p.r2 : p.r, w = B ? s.w2 : s.w; return { r, w, vr: 0, ar: -w * w * r, at: p.tau / Iof(p, r) * r }; }
  const r = s.t === 0 ? p.r : s.r, w = s.t === 0 ? p.w0 : s.w, gr = scn === 'groove';
  let vr = gr ? s.vr : 0, rdd = gr && s.hit < 0 ? w * w * r : 0;
  const f = scn === 'ballet' ? t => rBallet(p, t) : scn === 'arms' && p.auto ? t => rAuto(p.r, t) : null;
  if (f) { const h = 1e-3, t = Math.max(h, s.t), a = f(t - h), b = f(t), c = f(t + h); vr = (c - a) / (2 * h); rdd = (a - 2 * b + c) / (h * h); }
  const wd = -w * (gr ? 2 : 4) * p.m * r * vr / Iof(p, r);
  return { r, w, vr, ar: rdd - w * w * r, at: 2 * vr * w + r * wd };
}

/* ---------------- Modello pieno ---------------- */

const TH = 0.14;                                 // spessore dei piatti (m)
const floorZ = p => (sc_(p) === 'ballet' ? -0.32 : -0.5), arrowTop = p => ({ ballet: 0.95, torque: phone() ? 1.25 : 0.9 }[sc_(p)] ?? 1.25);   // quota del pavimento, freccia più lunga (m)
const B3 = (x, y, z) => [x, z, -y];              // solidScene costruisce con y in alto
// Frecce accese all'apertura: L e ω, che si confrontano, e la coppia dei motori. Le altre si accendono dai simboli.
const START = ['L', 'w', 'tau'], flip = new Set(), lit = id => START.includes(id) !== flip.has(id);
const baseZ = p => { const c = sc_(p); return c === 'ballet' ? 1.66 : c === 'groove' ? 2 * rOf(p) + 0.06 : railZ(p) + 0.1; };   // da dove partono le frecce sull'asse

// Piatto girevole su colonna e base; con motor la colonna è il motore.
function turntable(o, cx, th, R, M, FLOOR, motor) {
  const dark = M.dark ? '#4d5361' : '#8d846f';
  o.rods.push({ a: B3(cx, 0, -TH), b: B3(cx, 0, 0), r: R, color: 'solid', plate: true, spin: th });
  o.rods.push({ a: B3(cx, 0, FLOOR), b: B3(cx, 0, -TH), r: motor ? 0.34 : 0.13, color: motor ? 'pink' : 'steel' });
  o.rods.push({ a: B3(cx, 0, FLOOR), b: B3(cx, 0, FLOOR + 0.06), r: Math.max(0.42, R * 0.4), color: dark });
}
// Asta di acciaio con due dischi di ghisa infilati, fra due fermi; il mozzo al centro è l'asse di rotazione.
function barbell(o, cx, th, r, p, color) {
  const z = railZ(p), c = Math.cos(th), sn = Math.sin(th), at = (q, h = z) => B3(cx + q * c, q * sn, h), w = discW(p) / 2;
  o.bars.push({ a: at(-1.36), b: at(1.36), r: 0.022, color: 'steel' });
  o.rods.push({ a: B3(cx, 0, 0), b: B3(cx, 0, z + 0.06), r: 0.06, color: 'steel' });
  for (const k of [-1, 1]) {
    o.rods.push({ a: at(k * r - w), b: at(k * r + w), r: discR(p), color });
    o.beams.push({ c: at(k * 1.36, (z + 0.05) / 2), s: [0.07, z + 0.05, 0.13], yaw: th, color: 'solid' });
  }
}
// Manichino da pittore in piroetta: gamba d'appoggio sull'asse, l'altra raccolta, braccia con gomito vero (due aste di lunghezza fissa).
function dancer(o, th, pts, M, rr) {
  const e = [Math.cos(th), Math.sin(th)], f = [-e[1], e[0]], at = (u, v, z) => [u * e[0] + v * f[0], u * e[1] + v * f[1], z], wood = M.dark ? '#c79f6e' : '#c08f58', rose = M.dark ? '#d8848f' : '#c9626f';
  const limb = (a, b, r, r2, color = wood, cast = true) => o.rods.push({ a: B3(...a), b: B3(...b), r, r2, round: true, color, cast });
  const joint = (q, r, color = wood) => o.extra.push({ c: B3(...q), r, color });
  const toe = [0, 0, 0.015], ankle = at(0, 0, 0.15), kneeS = at(0.03, 0.015, 0.48), hipS = at(0.065, 0, 0.86), hipF = at(-0.065, 0, 0.86), kneeF = at(-0.36, 0.17, 0.72), toeF = at(-0.02, 0.06, 0.47);
  limb(toe, ankle, 0.014, 0.034, rose); limb(ankle, kneeS, 0.032, 0.046); limb(kneeS, hipS, 0.046, 0.066);
  limb(hipF, kneeF, 0.066, 0.046); limb(kneeF, toeF, 0.044, 0.02, rose);
  // Busto, collo e tutù torniti; la loro ombra la danno due cilindri un po' più stretti.
  o.turned.push({ c: B3(0, 0, 0), prof: [[0.001, 0.80], [0.09, 0.82], [0.125, 0.89], [0.086, 1.0], [0.112, 1.11], [0.118, 1.18], [0.07, 1.235], [0.038, 1.265], [0.036, 1.33], [0.001, 1.34]], color: rose, spin: th, sz: 0.74 });
  o.turned.push({ c: B3(0, 0, 0), prof: [[0.1, 0.86], [0.24, 0.895], [0.39, 0.868], [0.405, 0.878], [0.39, 0.895], [0.24, 0.93], [0.08, 0.925]], color: M.dark ? '#e3a3ab' : '#d98490', spin: th, pleats: 30 });
  o.rods.push({ a: B3(0, 0, 0.9), b: B3(0, 0, 1.2), r: 0.055, draw: false }, { a: B3(0, 0, 0.885), b: B3(0, 0, 0.9), r: 0.37, draw: false });
  o.balls.push({ c: B3(...at(0, 0.012, 1.415)), r: 0.098, color: wood });
  o.extra.push({ c: B3(...at(0, -0.075, 1.475)), r: 0.05, color: M.dark ? '#7a5636' : '#7d5a39' });
  pts.forEach((q, i) => {
    const sd = i ? -1 : 1, S = at(sd * 0.125, 0, 1.19), H = [q.x, q.y, q.z], d = [0, 1, 2].map(k => H[k] - S[k]), D = Math.hypot(...d), n = d.map(v => v / D), k = Math.max(1, D / 0.672), a = 0.34 * k, b = 0.335 * k;
    const x = (a * a - b * b + D * D) / (2 * D), h = Math.sqrt(Math.max(0, a * a - x * x)), out = at(sd * 0.9, 0.25, -0.5), dp = out[0] * n[0] + out[1] * n[1] + out[2] * n[2], u = out.map((v, j) => v - dp * n[j]), U = Math.hypot(...u) || 1;
    const E = S.map((v, j) => v + n[j] * x + u[j] / U * h);
    joint(S, 0.046); limb(S, E, 0.038, 0.03); limb(E, H, 0.03, 0.022);
    o.balls.push({ c: B3(...H), r: rr, color: 'blue' });
  });
}
function solids(s, p, pts, M) {
  const scn = sc_(p), o = { rods: [], beams: [], bars: [], balls: [], extra: [], turned: [] }, rr = rOf(p);
  if (scn === 'torque') for (const [cx, th, r, color] of [[-DX, s.th, p.r, 'blue'], [DX, s.th2, p.r2, 'red']]) { turntable(o, cx, th, RP, M, floorZ(p), true); barbell(o, cx, th, r, p, color); }
  else turntable(o, 0, s.th, scn === 'ballet' ? 0.5 : RP, M, floorZ(p));
  if (scn === 'arms') barbell(o, 0, s.th, pts[0].r, p, 'blue');
  if (scn === 'ballet') dancer(o, s.th, pts, M, rr);
  if (scn === 'groove') {
    // Canale liscio fra due sponde: la sfera può solo scorrere lungo il raggio, fino alla staffa sul bordo.
    const c = Math.cos(s.th), sn = Math.sin(s.th), at = (u, v, z) => B3(u * c - v * sn, u * sn + v * c, z), h = Math.max(0.05, rr * 0.75), r1 = RMAX + rr, w = 0.07, g = rr + 0.012;
    for (const k of [-1, 1]) o.beams.push({ c: at((r1 - 0.2) / 2, k * (g + w / 2), h / 2), s: [r1 + 0.2, h, w], yaw: s.th, color: 'wood' });
    o.beams.push({ c: at(r1 + 0.03, 0, h / 2 - 0.02), s: [0.06, h + 0.16, 2 * (g + w) + 0.02], yaw: s.th, color: 'steel' });
    o.balls.push({ c: B3(pts[0].x, pts[0].y, rr), r: rr, color: 'blue' });
  }
  const ext = isTq(p) ? DX + RP + 0.05 : scn === 'ballet' ? 0.95 + p.r * 0.4 : scn === 'groove' ? Math.max(RP, RMAX + 2 * rr + 0.15) : RP, d = isTq(p) ? RP : ext;
  const { extra, ...sc } = o, half = o.rods.length / 2;
  const groups = isTq(p) ? [{ c: [-DX, 0], r: RP, n: half }, { c: [DX, 0], r: RP, n: half }] : [{ c: [0, 0], r: scn === 'ballet' ? Math.max(0.5, pts[0].r + rr) : ext }];
  const near = scn === 'groove' ? [-0.2, RMAX + 2 * rr + 0.1, rr + 0.1] : scn === 'ballet' ? null : [-1.4, 1.4, Math.max(0.07, discR(p))];
  // Sei sfere al massimo fanno ombra: prima quelle grandi, poi le articolazioni.
  return { ...sc, balls: [...o.balls, ...extra], up: 'z', floor: floorZ(p), unit: 0.6, far: 9.5, groups, near, bound: [-ext, ext, -d, d] };
}

export default {
  id: 'angmom',
  title: 'Momento angolare',
  subtitle: 'Piattaforme e ballerine: L = Iω',

  params: [
    { key: 'scene', type: 'select', label: 'Situazione', value: 'arms', refit: true,
      options: [{ value: 'arms', label: 'Masse sulle guide' }, { value: 'torque', label: 'Stessa coppia, masse a distanze diverse' },
        { value: 'ballet', label: 'Ballerina in piroetta' }, { value: 'groove', label: 'Corpo libero in una scanalatura' }] },
    { key: 'Mp', label: 'Massa della piattaforma (o della ballerina)', short: 'Massa M', unit: 'kg', min: 1, max: 500, step: 1, value: 20, tune: true },
    { key: 'm', label: 'Masse sulle guide (ognuna)', short: 'Masse m', unit: 'kg', min: 0.1, max: 100, step: 0.5, value: 6, tune: true },
    { key: 'r', label: 'Distanza delle masse dall\'asse r', unit: 'm', min: RMIN, max: RMAX, step: 0.01, value: 1.3, live: true },
    { key: 'r2', showIf: isTq, label: 'Distanza delle masse sulla piattaforma B  r₂', unit: 'm', min: RMIN, max: RMAX, step: 0.01, value: 0.4, tune: true },
    { key: 'tau', showIf: isTq, label: 'Coppia del motore τ (uguale per A e B)', unit: 'N·m', min: 1, max: 200, step: 1, value: 20, tune: true },
    { key: 'w0', showIf: p => !isTq(p), label: 'Velocità angolare iniziale ω₀', unit: 'rad/s', min: 0.1, max: 30, step: 0.1, value: 1.5 },
    { key: 'tMax', label: 'Durata della simulazione', unit: 's', min: 5, max: 120, step: 5, value: 30 },
    { key: 'auto', type: 'toggle', showIf: p => sc_(p) === 'arms', label: 'Avvicina e allontana da sole', short: 'Avvicina e allontana', value: false, live: true },
    { key: 'showBars', showIf: p => !phone() && !(isTq(p) && p.show3d), type: 'toggle', label: 'Barre di I, ω e L', short: 'Barre', value: true, live: true },
    { key: 'show3d', type: 'toggle', label: 'Vista 3D: L e ω come vettori', value: true, live: true, refit: true },
  ],

  presets: [
    { label: 'Pattinatrice', values: { scene: 'arms', Mp: 10, m: 8, r: 1.3, w0: 1.5, auto: true } },
    { label: 'Piattaforma pesante', values: { scene: 'arms', Mp: 60, m: 4, r: 1.3, w0: 1.5, auto: true } },
    { label: 'Masse leggere', values: { scene: 'arms', Mp: 20, m: 1, r: 1.3, w0: 1.5, auto: true } },
    { label: 'Masse a 1,3 m e a 0,4 m', values: { scene: 'torque', Mp: 6, m: 6, r: 1.3, r2: 0.4, tau: 10, tMax: 10 } },
    { label: 'Dalle braccia aperte alle braccia chiuse', values: { scene: 'ballet', Mp: 50, m: 3, r: 0.8, w0: 3, tMax: 30 } },
    { label: 'Corpo nella scanalatura', values: { scene: 'groove', Mp: 20, m: 6, r: 0.15, w0: 1.5, tMax: 15 } },
  ],

  view(p) {
    if (p.show3d) {
      // Il perno della camera sta sull'asse, a metà altezza della scena: girando con il dito il modello resta al suo posto.
      const scn = sc_(p), tq = scn === 'torque', wide = !phone(), big = innerWidth >= 1180, hw = tq ? (big ? 4.3 : wide ? 4.05 : 3.5) : scn === 'ballet' ? (wide ? 1.5 : 1.2) : big ? 1.95 : wide ? 2.85 : 1.9, hh = scn === 'ballet' ? (wide ? 1.55 : 1.65) : big && !tq ? 1.56 : 1.4, cz = scn === 'ballet' ? (wide ? 1.2 : 1.32) : tq ? (big ? 0.52 : wide ? 0.72 : 0.42) : big ? 0.35 : wide || sheet() ? 0.42 : 0.66;
      return { xmin: -hw, xmax: hw, ymin: -hh, ymax: hh, cz };
    }
    // A destra resta il posto per le barre.
    if (sc_(p) === 'ballet') return { xmin: -1.6, xmax: phone() ? 1.6 : 2.6, ymin: -1.5, ymax: 1.7 };
    return isTq(p) ? { xmin: -4.4, xmax: !phone() && innerWidth < 1180 ? 7.2 : phone() ? 4.4 : 5.3, ymin: -2.5, ymax: 2.6 } : { xmin: -2.2, xmax: 3.8, ymin: -2, ymax: 3 };
  },

  init(p) {
    if (isTq(p)) return { t: 0, th: 0, th2: 0, r: p.r, w: 0, w2: 0, L: 0, L2: 0, tEnd: p.tMax };
    return { t: 0, th: 0, r: p.r, vr: 0, trail: [[p.r, 0]], hit: -1, Klost: 0, L: Iof(p, p.r) * p.w0, w: p.w0, tEnd: p.tMax };
  },

  step(s, dt, p) {
    const scn = sc_(p);
    if (scn === 'torque') {
      // Lo stesso motore spinge le due piattaforme: τ = I α, partendo da ferme.
      s.t += dt;
      s.w += p.tau / Iof(p, p.r) * dt; s.w2 += p.tau / Iof(p, p.r2) * dt;
      s.th += s.w * dt; s.th2 += s.w2 * dt;
      s.L = Iof(p, p.r) * s.w; s.L2 = Iof(p, p.r2) * s.w2;
      return;
    }
    if (scn === 'groove') {
      // Scanalatura liscia: la guida spinge solo di lato, quindi in direzione radiale r'' = ω² r; al bordo c'è un fermo.
      const n = Math.ceil(dt / 0.001), h = dt / n;
      for (let i = 0; i < n; i++) {
        s.w = s.L / Iof(p, s.r);
        if (s.r < RMAX) { s.vr += s.w * s.w * s.r * h; s.r += s.vr * h; }
        if (s.r >= RMAX && s.hit < 0) { s.hit = s.t + i * h; s.Klost = 0.5 * p.m * s.vr * s.vr; }
        if (s.r >= RMAX) { s.r = RMAX; s.vr = 0; }
        s.th += s.w * h;
      }
      s.w = s.L / Iof(p, s.r); s.t += dt;
      // Traccia vista da fuori (sistema fermo): finché il corpo scivola è una spirale, poi un cerchio.
      const last = s.trail[s.trail.length - 1], x = s.r * Math.cos(s.th), y = s.r * Math.sin(s.th);
      if (Math.hypot(x - last[0], y - last[1]) > 0.03 && (s.hit < 0 || s.t - s.hit < 2 * Math.PI / s.w)) s.trail.push([x, y]);
      return;
    }
    s.t += dt;
    s.r = scn === 'ballet' ? rBallet(p, s.t) : p.auto ? rAuto(p.r, s.t) : p.r;
    s.w = s.L / Iof(p, s.r);
    s.th += s.w * dt;
  },

  // In corsa: cambiare le masse o le distanze non dà momento, quindi L resta e ω = L/I.
  retune(s, p) {
    if (isTq(p)) { s.w = s.L / Iof(p, p.r); s.w2 = s.L2 / Iof(p, p.r2); } else s.w = s.L / Iof(p, s.r);
  },
  done: s => s.t >= s.tEnd,
  // La scanalatura va al rallentatore: senza, il corpo arriva al fermo in poco più di un secondo.
  timeScale: (s, p) => sc_(p) === 'groove' ? 0.5 : 1,

  sample(s, p) {
    if (isTq(p)) return { t: s.t, w: s.w, w2: s.w2, L: s.L, L2: s.L2 };
    const I = Iof(p, s.r);
    return { t: s.t, w: s.w, I, L: s.L, K: s.L * s.L / (2 * I) + 0.5 * p.m * s.vr ** 2, r: s.r };
  },

  graphs(s, p) {
    if (isTq(p)) return [
      { title: 'Velocità angolare: A e B', series: [{ key: 'w', label: 'ω_A (rad/s)', color: 'vel' }, { key: 'w2', label: 'ω_B (rad/s)', color: 'weight' }] },
      { title: 'Momento angolare: A e B', series: [{ key: 'L', label: 'L_A (kg·m²/s)', color: 'vel' }, { key: 'L2', label: 'L_B (kg·m²/s)', color: 'weight' }] },
    ];
    return [
      { title: 'Velocità angolare', series: [{ key: 'w', label: 'ω (rad/s)', color: 'vel' }] },
      { title: 'Momento angolare', series: [{ key: 'L', label: 'L (kg·m²/s)', color: 'friction' }] },
      { title: 'Momento d\'inerzia', series: [{ key: 'I', label: 'I (kg·m²)', color: 'normal' }] },
      { title: sc_(p) === 'groove' ? 'Energia cinetica' : 'Energia cinetica di rotazione', series: [{ key: 'K', label: 'K (J)', color: 'weight' }] },
    ];
  },

  // Con le guide le masse si trascinano anche mentre la piattaforma gira (non si riparte da capo); nelle altre situazioni
  // si sceglie solo la distanza iniziale, prima di partire.
  handles(s, p) {
    if (!V) return [];
    const scn = sc_(p);
    if (scn === 'arms' ? p.auto : s.t > 0) return [];
    const pts = massPts(s, p), pick = scn === 'torque' ? [pts[0], pts[2]] : [pts[0]];
    return pick.map(q => { const [x, y] = V.p(q.x, q.y, q.z); return { id: q.B ? 'r2' : 'r', x, y }; });
  },
  drag(id, wx, wy, p) {
    if ((id !== 'r' && id !== 'r2') || !V) return;
    // Dal punto sullo schermo al piano della massa: si annulla la rotazione della camera.
    const [x, y] = V.unproject(wx, wy, sc_(p) === 'ballet' ? HZ : sc_(p) === 'groove' ? rOf(p) : railZ(p)), cx = !isTq(p) ? 0 : id === 'r2' ? DX : -DX;
    p[id] = clamp(Math.round(Math.hypot(x - cx, y) * 100) / 100, RMIN, RMAX);
    return isTq(p) ? undefined : 'live';
  },

  // Toccando una massa o un piatto (la ballerina), a moto fermo, compaiono i simboli che accendono e spengono le frecce.
  bodies(s, p, { scale }) {
    if (!V) return [];
    const scn = sc_(p), tq = scn === 'torque', solid = V.tilt() > 0.001, cam = V.cam;
    const pick = (id, tx, c) => ({ id, tex: tx, color: ink?.vec[c], on: lit(id), run: () => { flip.has(id) ? flip.delete(id) : flip.add(id); } });
    const row = B => { const col = B ? 'weight' : 'vel', q = tq ? (B ? '_B' : '_A') : ''; return [...(solid ? [pick('L', 'L' + q, 'friction')] : []), pick('w', '\\omega' + q, col), ...(tq && solid ? [pick('tau', '\\tau', 'tension')] : []), pick('r', B ? 'r_2' : 'r', col), pick('v', 'v', col), pick('F', 'F', 'normal')]; };
    // La riga sta sempre nello stesso posto: sotto il piatto e le sue scritte (su schermo stretto a sinistra della tacca delle forze), o di fianco alle gambe della ballerina.
    const at = (cx, x, y) => {
      const S = (...q) => cam.toScreen(...V.p(...q)), [bx, by] = cam.toScreen(x, y); let X, T;
      if (scn === 'ballet' && solid) { const [a, b] = S(0, 0, 0.42); X = a - Math.max(170, 0.45 * scale + 125); T = b - 22; }
      else { const [a, b] = solid ? S(cx - V.u[0] / Math.hypot(V.u[0], V.u[1]) * (RP + 0.2), -V.u[1] / Math.hypot(V.u[0], V.u[1]) * (RP + 0.2), -TH / 2) : S(cx, scn === 'ballet' ? -1.15 : -RP - 0.1, 0); X = phone() && !tq ? 126 : a; T = b + (tq ? (solid && phone() ? 68 : 40) : 10); }
      return [X - bx, T + 54 - by];
    };
    const pts = massPts(s, p), size = scn === 'groove' || scn === 'ballet' ? rOf(p) : discR(p);
    const out = pts.map((q, i) => {
      const k = kin(s, p, q.B), [x, y] = V.p(q.x, q.y, q.z), c = Math.cos(q.a), sn = Math.sin(q.a), xy = (u, v) => [u * c - v * sn, u * sn + v * c], [fx, fy] = xy(p.m * k.ar, p.m * k.at);
      return { key: 'm' + (i + 1), title: `\\text{la massa ${i + 1}}`, x, y, rPx: Math.max(22, size * scale + 4), m: p.m, color: q.B ? 'weight' : 'vel', noResize: true,
        forces: [{ name: 'F', fx, fy, color: 'normal' }], a: xy(k.ar, k.at), v: xy(k.vr, k.w * q.r), picks: row(q.B), pickAt: at(q.cx, x, y) };
    });
    for (const q of this.plats(s, p)) {
      const bal = scn === 'ballet', [x, y] = V.p(q.cx, 0, bal && solid ? 0.8 : 0);
      out.push({ key: 'plat' + q.id, title: bal ? '\\text{la ballerina}' : `\\text{la piattaforma${q.id && ' ' + q.id}}`, x, y, rPx: (bal ? 0.45 : RP * 0.8) * scale, m: p.Mp, color: q.col, noResize: true, noRing: true, forces: [], a: [0, 0], v: [0, 0], picks: row(q.id === 'B'), pickAt: at(q.cx, x, y) });
    }
    return out;
  },

  mount() { stage.reset(); },
  drawBackground(ctx, cam, colors) {
    if (ctx.canvas.isConnected) { back(ctx, cam, colors); return; }
    ctx.fillStyle = palette(colors).bg; ctx.fillRect(0, 0, cam.w, cam.h);   // istantanee: disegno piatto su fondo pieno
  },
  // In vista 3D un dito sullo spazio vuoto fa girare la camera invece di spostare la scena.
  orbit(dx, dy, p) { return orbit3d('angmom', p.show3d, dx, dy); },

  draw(P, s, p, ui) {
    const S = stage.begin(P, ui), scn = sc_(p);
    // La ballerina si guarda quasi di fronte, i piatti più dall'alto: si devono vedere le distanze dall'asse.
    const W = S.snap ? null : camera3d(S, 'angmom', !!p.show3d, (scn === 'ballet' ? -76 : isTq(p) ? -64 : -61) * deg, (isTq(p) ? 0 : -24) * deg, { up: 'z' }), on = W?.tilt() > 0.001;
    ink = S.M;
    if (!S.snap) V = W;
    on ? this.solid(P, S, s, p, ui, W) : this.flat(P, S, s, p, ui, FRONT);
    if (p.showBars && !S.snap && !phone() && !(on && isTq(p))) this.bars(P, S, s, p);
    if (!on && !S.snap) for (const h of this.handles(s, p)) P.handle(h.x, h.y, ui.active === h.id);
  },

  // Piatti della scena: centro, angolo, ω e L.
  plats(s, p) {
    return isTq(p) ? [{ cx: -DX, th: s.th, w: s.w, L: s.L, id: 'A', col: 'vel', r: p.r }, { cx: DX, th: s.th2, w: s.w2, L: s.L2, id: 'B', col: 'weight', r: p.r2 }]
      : [{ cx: 0, th: s.th, w: s.w, L: s.L, id: '', col: 'vel', r: s.t === 0 ? p.r : s.r }];
  },

  solid(P, S, s, p, ui, W) {
    const M = S.M, scn = sc_(p), tq = scn === 'torque', pts = massPts(s, p), sc = P.cam.scale, few = sheet() || (P.cam.w < 1180 && (scn === 'ballet' || scn === 'groove')), ARROW = arrowTop(p), k = W.tilt(0.8), z0 = baseZ(p), rr = rOf(p);
    solidScene(solids(s, p, pts, M));   // few: dove le formule sono vicine i valori si leggono lì, accanto alle frecce restano i simboli

    // Nella scanalatura la traccia vista da fuori; a richiesta la distanza r dall'asse.
    if (scn === 'groove') { if (s.trail.length > 1) W.line(P, s.trail.map(([x, y]) => [x, y, 0.012]), { color: 'vel', width: 2.4, alpha: 0.95 }); }
    if (lit('r')) for (const q of tq ? [pts[0], pts[2]] : [pts[0]]) {
      // Circonferenza e raggio, fermo sullo schermo mentre il piatto gira; la misura sta fuori dal modello (per B a destra).
      const z = scn === 'ballet' ? HZ : 0.012, sd = q.B ? 1 : -1, ux = sd * W.r[0], uy = sd * W.r[1], out = scn === 'ballet' ? q.r + rr + 0.12 : RP + 0.1, col = q.B ? 'weight' : 'vel', g = S.grow('r3' + q.B, 0.6);
      W.line(P, W.ring([q.cx, 0, z], q.r, 'z', 72), { color: col, width: 2, dash: [5, 5], alpha: 0.75 * k });
      W.line(P, [[q.cx, 0, z], [q.cx + ux * q.r * g, uy * q.r * g, z]], { color: col, width: 3, alpha: k });
      W.line(P, [[q.cx + ux * q.r, uy * q.r, z], [q.cx + ux * out, uy * out, z]], { color: col, width: 1.4, dash: [3, 4], alpha: 0.8 * k * g });
      const [a, b] = W.S(P, q.cx + ux * out, uy * out, z), n = q.B ? 'r_2' : 'r';
      tex(P, a + sd * 5, b, phone() ? n : `${n}=${uq('m', q.r)}`, { size: 17, color: M.vec[col], halo: M.bg, align: sd < 0 ? 'right' : 'left', alpha: k * g });
    }

    // L e ω lungo l'asse, ognuna in scala proporzionale con sé stessa: se I si dimezza, ω raddoppia e L resta lunga uguale.
    const pl = this.plats(s, p), Lm = p.tau * p.tMax, wm = tq ? Lm / Iof(p, Math.min(p.r, p.r2)) : s.L / Iof(p, Math.min(RMIN, p.r)), gap = 0.17;
    const tips = pl.map(q => {
      const lL = lit('L') ? (tq ? q.L / Lm * ARROW : 0.64 * ARROW) * S.grow('L3' + q.id, 0.7) * k : 0, lw = lit('w') ? q.w / wm * ARROW * S.grow('w3' + q.id, 0.7) * k : 0, x1 = q.cx + gap * W.r[0], y1 = gap * W.r[1], sub = q.id && '_' + q.id;
      if (lL * sc > 4) W.arrow(P, [q.cx, 0, z0], [q.cx, 0, z0 + lL], { color: 'friction', width: 4 });
      if (lw * sc > 4) W.arrow(P, [x1, y1, z0], [x1, y1, z0 + lw], { color: q.col, width: 3.4 });
      const [a, b] = W.S(P, q.cx, 0, z0 + lL), [c, d] = W.S(P, x1, y1, z0 + lw);
      // Le scritte restano sopra il bordo lontano del piatto, anche quando la freccia è corta.
      const rim = scn === 'ballet' ? 1e6 : W.S(P, q.cx, RP, 0)[1] - (tq ? 20 : 26);
      if (lL * sc > 14) tex(P, a - 14, Math.min(b + 19, rim), tq || few ? `L${sub}` : `L=${uq('kg·m²/s', q.L, 1)}`, { size: 18, color: M.vec.friction, halo: M.bg, align: 'right', alpha: k });
      if (lw * sc > 14) tex(P, c + 14, Math.min(d + 19, rim), tq || few ? `\\omega${sub}` : `\\omega=${!phone() && P.cam.w < 1180 ? tn(q.w, 2) : uq('rad/s', q.w, 2)}`, { size: 18, color: M.vec[q.col], halo: M.bg, align: 'left', alpha: k });
      // Tacca al valore di partenza: ω se ne allontana, L no.
      if (!tq && s.t > 0) for (const [x, y, h, sd] of [[0, 0, 0.64 * ARROW, -1], [x1, y1, Iof(p, Math.min(RMIN, p.r)) / Iof(p, p.r) * ARROW, 1]]) {
        if (!lit(sd < 0 ? 'L' : 'w')) continue;
        const [u, v] = W.S(P, x, y, z0 + h * k); P.ctx.save(); P.ctx.globalAlpha = 0.75 * k * S.grow('tick', 0.5, 0.7); P.ctx.strokeStyle = M.text; P.ctx.lineWidth = 1.5; P.ctx.setLineDash([3, 3]);
        P.ctx.beginPath(); P.ctx.moveTo(u + sd * 4, v); P.ctx.lineTo(u + sd * 24, v); if (sd > 0 && v < d - 6) { P.ctx.moveTo(c, d - 4); P.ctx.lineTo(u, v); P.ctx.lineTo(u + 4, v); } P.ctx.stroke(); P.ctx.restore();
      }
      return [a, b, lL];
    });
    if (tq && tips[0][2] * sc > 14) {   // stessa coppia: le punte di L_A e L_B restano sulla stessa quota
      W.line(P, [[-DX, 0, z0 + tips[0][2]], [DX, 0, z0 + tips[1][2]]], { color: 'friction', dash: [5, 5], alpha: 0.7 * k });
    }

    // Verso di rotazione attorno al piatto; con il motore è la coppia τ, uguale per A e per B.
    for (const q of pl) {
      const R = scn === 'ballet' ? 0.72 : RP + 0.2, a0 = tq ? -2.35 : -1.95, span = (tq ? 0.8 : clamp(0.35 + 1.1 * q.w / wm, 0.6, 1.45)) * (lit(tq ? 'tau' : 'w') ? S.grow('arc3', 0.7) : 0);
      if (lit(tq ? 'tau' : 'w')) W.arcArrow(P, [q.cx, 0, -TH / 2], R, a0, a0 + span, { axis: 'z', color: tq ? 'tension' : 'vel', width: 3, tip: 12, alpha: 0.95 * k });
      if (!tq) continue;
      const [a, b] = W.S(P, q.cx + (R + 0.04) * Math.cos(a0 + 0.3), (R + 0.04) * Math.sin(a0 + 0.3), -TH / 2), [c, d] = W.S(P, q.cx, -R, -TH / 2), I = Iof(p, q.r);
      if (lit('tau')) tex(P, a - 10, b + 14, '\\tau', { size: 19, color: M.vec.tension, halo: M.bg, alpha: k });
      tex(P, c, d + 30, phone() ? `I_${q.id}=${tn(I, 1)}` : `I_${q.id}=${uq('kg·m²', I, 1)}\\quad ${C(q.col, `\\omega_${q.id}`)}=${uq('rad/s', q.w, 1)}`, { size: 17, color: M.text, halo: M.bg, alpha: k });
      if (phone()) tex(P, c, d + 54, `\\omega_${q.id}=${uq('rad/s', q.w, 1)}`, { size: 17, color: M.vec[q.col], halo: M.bg, alpha: k });
    }

    this.vectors(P, S, s, p, pts, W);
    if (scn === 'groove') this.bump(P, S, s, pts[0], W, rr);
  },

  // Velocità delle masse e forza della guida (o del braccio), a richiesta: in 3D e nel disegno piatto.
  vectors(P, S, s, p, pts, W) {
    if (S.snap || !(lit('F') || lit('v'))) return;
    const M = S.M, sc = P.cam.scale, scn = sc_(p), tq = scn === 'torque', ks = pts.map(m => kin(s, p, m.B)), fs = forceScale(S, ks.map(q => p.m * Math.hypot(q.ar, q.at)), { ticks: 1.25 }), kf = p.m * fs.k / sc;
    // La velocità più alta possibile è lunga 80 cm: ω r = L r/I è massima quando le masse valgono quanto la piattaforma.
    const kv = tq ? 0.8 / (p.tau * p.tMax * Math.max(p.r / Iof(p, p.r), p.r2 / Iof(p, p.r2))) : 1.6 * Math.sqrt(I0(p) * (scn === 'groove' ? 1 : 2) * p.m) / s.L;
    pts.forEach((m, i) => {
      const q = ks[i], c = Math.cos(m.a), sn = Math.sin(m.a), go = (id, u, v, color) => {
        if (!lit(id) || Math.hypot(u, v) * sc < 5) return;
        const e = [m.x + u * c - v * sn, m.y + u * sn + v * c, m.z], [a, b] = W.S(P, ...e), [a0, b0] = W.S(P, m.x, m.y, m.z), l = Math.hypot(a - a0, b - b0) || 1;
        P.arrow(...W.p(m.x, m.y, m.z), ...W.p(...e), { color, key: id + i, width: 3.4 });
        tex(P, a + (a - a0) / l * 18, b + (b - b0) / l * 18, `\\vec ${id}`, { size: 17, color: M.vec[color], halo: M.bg });
      };
      go('F', q.ar * kf, q.at * kf, 'normal'); go('v', q.vr * kv, q.w * m.r * kv, m.B ? 'weight' : 'vel');
    });
    if (lit('F')) scaleBar(P, fs, { alpha: 0.9 });
  },

  // Urto contro il fermo: un anello che si allarga e svanisce.
  bump(P, S, s, q, W, rr) {
    if (s.hit < 0 || s.t - s.hit >= 0.8) return;
    const M = S.M, ctx = P.ctx, sc = P.cam.scale, u = (s.t - s.hit) / 0.8, [X, Y] = W.S(P, q.x, q.y, q.z);
    ctx.save(); ctx.globalAlpha = 1 - u; ctx.strokeStyle = M.vec.weight; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(X, Y, rr * sc + 6 + 40 * u, 0, 2 * Math.PI); ctx.stroke(); ctx.restore();
    tex(P, X, Y - rr * sc - 26, '\\text{urto}', { size: 16, color: M.vec.weight, halo: M.bg, alpha: 1 - u });
  },

  // Disegno piatto, visto dall'alto: vista 3D spenta e istantanee.
  flat(P, S, s, p, ui, W) {
    const M = S.M, sc = P.cam.scale, ctx = P.ctx, scn = sc_(p), rr = rOf(p), pts = massPts(s, p), ballet = scn === 'ballet', tq = scn === 'torque';
    const RD = ballet ? 0.45 : RP;   // raggio del disco disegnato (per la ballerina, la pedana sotto i piedi)
    const plats = tq ? [{ cx: -DX, th: s.th, w: s.w, B: false }, { cx: DX, th: s.th2, w: s.w2, B: true }] : [{ cx: 0, th: s.th, w: s.w, B: false }];

    // Piattaforme: asse sotto, disco, guide e tacche sul bordo.
    for (const pl of plats) {
      const { cx, th } = pl;
      cylinder(P, W, [cx, 0, -0.08], RD, 0.16, { color: M.solid, edge: M.text, alpha: 0.95, spin: th, mark: false });
      if (scn === 'arms' || tq) for (const k of [0, 1]) {
        const a = th + k * Math.PI;
        W.line(P, [[cx, 0, 0.01], [cx + RP * 0.97 * Math.cos(a), RP * 0.97 * Math.sin(a), 0.01]], { color: 'text', width: 1.6, alpha: 0.8 });
      }
      if (!ballet) for (let i = 0; i < 12; i++) {
        const a = th + i * Math.PI / 6;
        W.line(P, [[cx + RP * 0.9 * Math.cos(a), RP * 0.9 * Math.sin(a), 0.01], [cx + RP * Math.cos(a), RP * Math.sin(a), 0.01]], { color: 'text', width: 1, alpha: 0.5 });
      }
    }
    if (scn === 'groove') {
      // Scanalatura: due bordi paralleli lungo il raggio e il fermo al bordo; la traccia del corpo vista da fuori.
      const c = Math.cos(s.th), sn = Math.sin(s.th), e = rr + 0.02, r1 = RMAX + rr;
      for (const o of [-e, e]) W.line(P, [[0.08 * c - o * sn, 0.08 * sn + o * c, 0.01], [r1 * c - o * sn, r1 * sn + o * c, 0.01]], { color: 'text', width: 1.6, alpha: 0.85 });
      W.line(P, [[r1 * c - e * sn, r1 * sn + e * c, 0.01], [r1 * c + e * sn, r1 * sn - e * c, 0.01]], { color: 'text', width: 3, alpha: 0.9 });
      if (s.trail.length > 1) W.line(P, s.trail.map(([x, y]) => [x, y, 0.015]), { color: 'vel', width: 2.2, alpha: 0.85 });
    }
    if (ballet) {
      // Ballerina stilizzata: corpo, tutù, testa; le braccia vanno dalle spalle alle mani (le masse m).
      cylinder(P, W, [0, 0, 0.6], RB, 1.2, { color: M.solid, edge: M.text, alpha: 0.95, spin: s.th, mark: false });
      cylinder(P, W, [0, 0, 0.72], 0.5, 0.05, { color: M.body.red, edge: M.text, alpha: 0.55, spin: s.th, mark: false });
      sphere(P, W, [0, 0, HZ + 0.32], 0.15, { color: M.solid, alpha: 1, spin: s.th });
      for (const q of pts) W.line(P, [[RB * Math.cos(q.a), RB * Math.sin(q.a), HZ], [q.x, q.y, q.z]], { color: 'text', width: 3, alpha: 0.9 });
    }

    // Masse: le sfere (sulla piattaforma B in rosso), con la distanza r segnata.
    const order = pts.slice().sort((u, v) => W.depth(u.x, u.y, u.z) - W.depth(v.x, v.y, v.z));
    for (const q of order) sphere(P, W, [q.x, q.y, q.z], rr, { color: q.B ? M.body.red : M.body.blue, alpha: 1, spin: q.B ? s.th2 : s.th });
    for (const q of tq ? [pts[0], pts[2]] : [pts[0]]) {
      if (!(S.snap || lit('r')) || q.r * sc <= 30) continue;
      brace(P, [q.cx, 0], [q.x, q.y], symVal(P, q.B ? 'r_2' : 'r', uq('m', q.r)), { side: 1, gap: rr * sc + 4, size: 15, grow: S.grow(q.B ? 'r2' : 'r', 0.6), color: M.text, alpha: 0.8 });
    }
    this.vectors(P, S, s, p, pts, W);
    if (scn === 'groove') this.bump(P, S, s, pts[0], W, rr);

    for (const pl of plats) {
      const { cx, th } = pl, col = pl.B ? 'weight' : 'vel';
      // Verso di rotazione: un arco che gira con il piatto.
      if ((S.snap || lit('w')) && (Math.abs(pl.w) > 1e-6 || !tq)) {
        const [a, b] = W.S(P, cx, 0, 0), rad = (ballet ? 1.1 : RP + 0.2) * sc, a0 = th + 0.2, a1 = th + 0.9;
        ctx.save(); ctx.globalAlpha = 0.8; ctx.strokeStyle = ctx.fillStyle = M.vec[col]; ctx.lineWidth = 2.2;
        ctx.beginPath(); ctx.arc(a, b, rad, -a0, -a1, true); ctx.stroke();
        const ex = a + rad * Math.cos(a1), ey = b - rad * Math.sin(a1), tx = -Math.sin(a1), ty = -Math.cos(a1);
        ctx.beginPath(); ctx.moveTo(ex + tx * 9, ey + ty * 9); ctx.lineTo(ex - ty * 5, ey + tx * 5); ctx.lineTo(ex + ty * 5, ey - tx * 5); ctx.closePath(); ctx.fill();
        ctx.restore();
        tex(P, a + (rad + 18) * Math.cos(a1), b - (rad + 18) * Math.sin(a1), '\\omega', { size: 17, color: M.vec[col], halo: M.bg });
      }
      if (tq) {
        // Sotto ogni piattaforma: nome, I e ω dal vivo.
        const [a, b0] = W.S(P, cx, 0, 0), b = b0 + RP * sc + 26, I = Iof(p, pl.B ? p.r2 : p.r);
        tex(P, a, b, `${pl.B ? 'B' : 'A'}:\\ I=${uq('kg·m²', I, 1)}\\quad ${C(col, '\\omega')}=${uq('rad/s', pl.w, 2)}`, { size: 16, color: M.text, halo: M.bg });
      }
    }
  },

  bars(P, S, s, p) {
    const M = S.M, scn = sc_(p), tq = scn === 'torque';
    // I e ω si scambiano, L resta: le tre barre accanto alla scena, con il livello di partenza tratteggiato.
    // Con la stessa coppia: L cresce uguale per A e B, ω no.
    const pad = P.cam.padFn?.() ?? { right: 20, bottom: 90 }, bw = tq ? 250 : 190, bh = 150, box = { x: P.cam.w - pad.right - bw - 26, y: P.cam.h - pad.bottom - bh - 40, w: bw, h: bh };
    if (tq) {
      const IA = Iof(p, p.r), IB = Iof(p, p.r2), Im = Math.max(IA, IB), Lm = p.tau * p.tMax, wm = Lm / Math.min(IA, IB), a = M.vec.vel, b = M.vec.weight;
      barGroup(P, S, [{ tex: 'I_A', v: IA / Im, col: a }, { tex: 'I_B', v: IB / Im, col: b }, { tex: '\\omega_A', v: s.w / wm, col: a, gap: 20 }, { tex: '\\omega_B', v: s.w2 / wm, col: b },
        { tex: 'L_A', v: s.L / Lm, col: a, gap: 20 }, { tex: 'L_B', v: s.L2 / Lm, col: b }], box);
    } else {
      const r = s.t === 0 ? p.r : s.r, I = Iof(p, r), I0r = Iof(p, p.r), Im = Iof(p, scn === 'groove' ? RMAX : Math.max(p.r, r)), Il = Iof(p, scn === 'groove' ? Math.min(p.r, r) : RMIN);
      const L = s.t === 0 ? I * p.w0 : s.L, wm = L / Il;
      barGroup(P, S, [{ tex: 'I', v: 0.95 * I / Im, v0: 0.95 * I0r / Im, col: M.vec.normal }, { tex: '\\omega', v: 0.95 * L / I / wm, v0: 0.95 * L / I0r / wm, col: M.vec.vel }, { tex: 'L', v: 0.7, v0: 0.7, col: M.vec.friction }], box);
    }
  },

  formulas(s, p) {
    const scn = sc_(p);
    if (scn === 'torque') {
      const IA = Iof(p, p.r), IB = Iof(p, p.r2);
      return [
        { h: 'Stessa coppia, momenti d\'inerzia diversi' },
        { key: true, tex: `${C('tension', '\\tau')}=I\\,\\alpha\\ \\Rightarrow\\ \\alpha=\\dfrac{${C('tension', '\\tau')}}{I}` },
        { tex: `I_A=\\tfrac12 M R^2+2m\\,r^2=${uq('kg·m²', IA, 2)}\\qquad I_B=\\tfrac12 M R^2+2m\\,r_2^2=${uq('kg·m²', IB, 2)}` },
        { key: true, tex: `\\alpha_A=${uq('rad/s²', p.tau / IA, 3)}\\qquad \\alpha_B=${uq('rad/s²', p.tau / IB, 3)}` },
        { tex: `\\dfrac{${C('weight', '\\omega_B')}}{${C('vel', '\\omega_A')}}=\\dfrac{I_A}{I_B}=${tn(IA / IB, 2)}\\qquad \\text{in ogni istante}` },
        { h: 'Momento angolare' },
        { key: true, tex: `${C('friction', 'L_A')}=${C('friction', 'L_B')}=${C('tension', '\\tau')}\\,t=${uq('kg·m²/s', s.L, 1)}` },
        { tex: `\\text{stessa coppia, stesso } L\\text{: la piattaforma con } I \\text{ minore gira più veloce}` },
        { h: 'Istante attuale' },
        { tex: `t=${uq('s', s.t)}\\qquad ${C('vel', '\\omega_A')}=${uq('rad/s', s.w, 2)}\\qquad ${C('weight', '\\omega_B')}=${uq('rad/s', s.w2, 2)}` },
      ];
    }
    const r = s.t === 0 ? p.r : s.r, I = Iof(p, r), w = s.L / I, K = s.L * s.L / (2 * I);
    const out = [{ h: 'Conservazione del momento angolare' },
      { key: true, tex: `${C('friction', 'L')}=I\\,${C('vel', '\\omega')}=${uq('kg·m²/s', s.L, 2)}\\ \\ \\text{costante}` }];
    if (scn === 'arms') out.push({ tex: `I=\\tfrac12 M R^2+2\\,m\\,r^2=${uq('kg·m²', I, 2)}` });
    else if (scn === 'ballet') {
      const Io = Iof(p, p.r), Ic = Iof(p, RMIN);
      out.push({ tex: `I=\\tfrac12 M R_b^2+2\\,m\\,r^2=${uq('kg·m²', I, 2)}` });
      out.push({ key: true, tex: `\\dfrac{${C('vel', '\\omega')}_{\\text{chiusa}}}{${C('vel', '\\omega')}_{\\text{aperta}}}=\\dfrac{I_{\\text{aperta}}}{I_{\\text{chiusa}}}=\\dfrac{${tn(Io, 2)}}{${tn(Ic, 2)}}=${tn(Io / Ic, 2)}` });
    } else {
      out.push({ tex: `I=\\tfrac12 M R^2+m\\,r^2=${uq('kg·m²', I, 2)}` });
      out.push({ key: true, tex: `${C('vel', '\\omega')}_{\\text{bordo}}=\\dfrac{(I_0+m r_0^2)\\,\\omega_0}{I_0+m r_{\\max}^2}=${uq('rad/s', s.L / Iof(p, RMAX), 2)}` });
    }
    out.push({ key: true, tex: `${C('vel', '\\omega')}=\\dfrac{L}{I}=${uq('rad/s', w, 2)}\\qquad T=\\dfrac{2\\pi}{\\omega}=${uq('s', 2 * Math.PI / w, 2)}` });
    out.push({ h: scn === 'groove' ? 'Energia cinetica' : 'Energia cinetica di rotazione' });
    if (scn === 'groove') {
      out.push({ tex: `K=\\tfrac12 m\\,\\dot r^2+\\dfrac{L^2}{2I}=${uq('J', K + 0.5 * p.m * s.vr ** 2, 1)}` });
      out.push(s.hit < 0 ? { tex: `\\text{scanalatura liscia: } K \\text{ si conserva finché il corpo non urta il fermo}` }
        : { tex: `\\text{urto contro il fermo: si perde } \\tfrac12 m\\,\\dot r^2=${uq('J', s.Klost, 1)}`, cls: 'warn' });
    } else {
      out.push({ tex: `K=\\dfrac{L^2}{2I}=${uq('J', K, 1)}` });
      out.push({ tex: `\\text{avvicinando le masse } K \\text{ cresce: il lavoro lo fa chi tira}` });
    }
    out.push({ h: 'Istante attuale' });
    out.push({ tex: `t=${uq('s', s.t)}\\qquad r=${uq('m', r)}` });
    return out;
  },

  theory: `
<h2>Conservazione del momento angolare</h2>
<p>Una pattinatrice che gira su sé stessa con le braccia aperte, quando le stringe al petto, gira molto più veloce. Nessuno l'ha spinta: è la conservazione del <b>momento angolare</b>.</p>

<h3>Momento angolare</h3>
<p>Per un corpo che ruota attorno a un asse fisso il momento angolare è</p>
$$L = I\\,\\omega$$
<p>È l'analogo per le rotazioni della quantità di moto $p = m v$. Come $\\vec F = \\Delta\\vec p / \\Delta t$, vale $\\tau = \\Delta L / \\Delta t$: solo un momento esterno può cambiare $L$.</p>

<h3>Se non ci sono momenti esterni</h3>
$$I_1\\,\\omega_1 = I_2\\,\\omega_2$$
<p>Avvicinando le masse all'asse, $I$ diminuisce (conta $r^2$) e $\\omega$ aumenta nella stessa proporzione. Allontanandole, la rotazione rallenta. Le forze che spostano le masse lungo le guide sono dirette verso l'asse: hanno braccio nullo, quindi non cambiano $L$.</p>

<h3>Il vettore $\\vec L$</h3>
<p>Nella vista 3D il momento angolare è un vettore lungo l'asse di rotazione (regola della mano destra). Guardalo mentre le masse si muovono: $\\vec L$ non cambia, mentre $\\vec\\omega$ si allunga e si accorcia.</p>
<div class="box">L'energia cinetica $K = L^2 / (2I)$ invece <b>non</b> si conserva: stringendo le braccia la pattinatrice compie lavoro, e quel lavoro diventa energia di rotazione.</div>

<h3>Stessa coppia, masse a distanze diverse</h3>
<p>Due piattaforme uguali partono da ferme e lo stesso motore applica a entrambe la stessa coppia $\\tau$. L'unica differenza è dove stanno le masse: in A lontane dall'asse, in B vicine. Da $\\tau = I\\,\\alpha$:</p>
$$\\alpha = \\frac{\\tau}{I} \\qquad \\frac{\\omega_B}{\\omega_A} = \\frac{I_A}{I_B}$$
<p>La piattaforma B, con $I$ più piccolo, accelera di più e gira sempre più veloce: nel grafico le due rette $\\omega(t)$ si aprono a forbice. Il momento angolare invece è <b>lo stesso</b> per entrambe, $L = \\tau\\,t$: la coppia decide quanto $L$ arriva, il momento d'inerzia decide quanta $\\omega$ ne viene fuori.</p>

<h3>La ballerina in piroetta</h3>
<p>La ballerina parte con le braccia aperte, le chiude e gira quasi quattro volte più veloce, poi le riapre per fermarsi. Il suo corpo conta poco ($\\tfrac12 M R_b^2$ con $R_b$ piccolo): l'effetto lo fanno le mani, che passano da 80 a 20 cm dall'asse.</p>

<h3>Un corpo libero in una scanalatura</h3>
<p>Il corpo può scivolare senza attrito lungo una scanalatura radiale. La scanalatura lo spinge solo di lato, mai lungo il raggio: il corpo, che tenderebbe a proseguire in linea retta, si allontana dall'asse. Vista da fuori la sua traiettoria non è un raggio ma una <b>spirale</b> (la traccia in azzurro). Intanto $I$ cresce e la piattaforma rallenta, con $L$ costante. Finché non urta il fermo al bordo si conserva anche l'energia: parte dell'energia di rotazione diventa moto lungo il raggio. Nell'urto contro il fermo quell'energia radiale si perde.</p>

<h3>Prova con la simulazione</h3>
<ol>
  <li>Avvia la simulazione e trascina una massa verso il centro: cosa fa $\\omega$? E $L$?</li>
  <li>Con «Piattaforma pesante», perché l'effetto è più piccolo?</li>
  <li>Guarda il grafico dell'energia: quando cresce $K$?</li>
</ol>

<h3>Esercizi</h3>
<details><summary>1. Una pattinatrice ha $I = 4$ kg·m² e gira a 2 giri/s. Stringe le braccia e $I$ scende a 1,6 kg·m². A che frequenza gira?</summary>
<p>$f_2 = f_1 I_1 / I_2 = 2 \\cdot 4 / 1{,}6 = 5$ giri/s.</p></details>
<details><summary>2. Nell'esercizio 1, di quanto aumenta l'energia cinetica?</summary>
<p>$K = L^2/(2I)$ con $L$ costante: $K_2/K_1 = I_1/I_2 = 2{,}5$.</p></details>
<details><summary>3. Lo stesso motore applica 4 N·m a due piattaforme ferme, con $I_A = 8$ kg·m² e $I_B = 2$ kg·m². Dopo 5 s, quanto valgono $\\omega$ e $L$ di ciascuna?</summary>
<p>$\\omega_A = \\tau t / I_A = 2{,}5$ rad/s, $\\omega_B = 10$ rad/s; $L_A = L_B = \\tau t = 20$ kg·m²/s.</p></details>
<details><summary>4. Una piattaforma con $I_0 = 2$ kg·m² gira a 6 rad/s. Un corpo di 0,5 kg parte dal centro e scivola senza attrito in una scanalatura fino a 1 m dall'asse. Quanto vale $\\omega$? Con che velocità radiale arriva al bordo?</summary>
<p>$\\omega = 2 \\cdot 6 / (2 + 0{,}5) = 4{,}8$ rad/s. L'energia si conserva: $36 = 28{,}8 + \\tfrac12 \\cdot 0{,}5\\,v_r^2$, quindi $v_r \\approx 5{,}37$ m/s.</p></details>
<details><summary>5. Una ballerina gira a 1 giro/s con le braccia aperte ($I = 4{,}2$ kg·m²) e le chiude ($I = 1{,}4$ kg·m²). Quanti giri al secondo fa? Quanto lavoro compie?</summary>
<p>$f = 1 \\cdot 4{,}2/1{,}4 = 3$ giri/s. $K$ passa da circa 82,9 J a 248,7 J: il lavoro delle braccia è circa 166 J.</p></details>
`,
};
