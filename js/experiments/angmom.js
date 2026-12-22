import { tn, clamp } from '../core/math.js';
import { tex } from '../core/manim.js';
import { uq } from '../core/units.js';
import { Stage, C, arrowPx, brace, symVal } from '../core/annot.js';
import { camera3d, background3d, orbit3d, axes3d, cylinder, sphere } from '../core/view3d.js';
import { barGroup } from '../core/rigid.js';
import { space3d } from '../core/space3d.js';

const stage = new Stage();
const RP = 1.5;                                  // raggio della piattaforma (m)
const deg = Math.PI / 180;
const RMIN = 0.2, RMAX = 1.4;
const RB = 0.2;                                  // raggio del corpo della ballerina (cilindro)
const HZ = 1.1;                                  // quota delle mani della ballerina
const DX = 1.75;                                 // «Stessa coppia»: centri delle piattaforme A e B a x = ∓DX
let V = null;

const sc_ = p => p.scene ?? 'arms';
const isTq = p => sc_(p) === 'torque';
const I0 = p => 0.5 * p.Mp * (sc_(p) === 'ballet' ? RB * RB : RP * RP);
// Momento d'inerzia di una piattaforma con le sue masse alla distanza r (nella scanalatura c'è un solo corpo).
const Iof = (p, r) => I0(p) + (sc_(p) === 'groove' ? 1 : 2) * p.m * r * r;
const rOf = p => 0.12 * Math.cbrt(p.m / 6);      // raggio delle sfere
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
  const scn = sc_(p), r = s.t === 0 ? p.r : s.r, th = s.th, rr = rOf(p);
  const Q = (cx, r, a, z, B = false) => ({ r, a, z, cx, B, x: cx + r * Math.cos(a), y: r * Math.sin(a) });
  if (scn === 'torque') return [Q(-DX, p.r, th, rr), Q(-DX, p.r, th + Math.PI, rr), Q(DX, p.r2, s.th2, rr, true), Q(DX, p.r2, s.th2 + Math.PI, rr, true)];
  if (scn === 'ballet') return [Q(0, r, th, HZ), Q(0, r, th + Math.PI, HZ)];
  if (scn === 'groove') return [Q(0, r, th, rr)];
  return [Q(0, r, th, rr), Q(0, r, th + Math.PI, rr)];
}

export default {
  id: 'angmom',
  title: 'Momento angolare',
  subtitle: 'Piattaforme e ballerine: L = Iω',

  params: [
    { key: 'scene', type: 'select', label: 'Situazione', value: 'arms',
      options: [{ value: 'arms', label: 'Masse sulle guide' }, { value: 'torque', label: 'Stessa coppia, masse a distanze diverse' },
        { value: 'ballet', label: 'Ballerina in piroetta' }, { value: 'groove', label: 'Corpo libero in una scanalatura' }] },
    { key: 'Mp', label: 'Massa della piattaforma (o della ballerina)', unit: 'kg', min: 1, max: 500, step: 1, value: 20, tune: true },
    { key: 'm', label: 'Masse sulle guide (ognuna)', unit: 'kg', min: 0.1, max: 100, step: 0.5, value: 6, tune: true },
    { key: 'r', label: 'Distanza delle masse dall\'asse r', unit: 'm', min: RMIN, max: RMAX, step: 0.01, value: 1.3, live: true },
    { key: 'r2', showIf: isTq, label: 'Distanza delle masse sulla piattaforma B  r₂', unit: 'm', min: RMIN, max: RMAX, step: 0.01, value: 0.4, tune: true },
    { key: 'tau', showIf: isTq, label: 'Coppia del motore τ (uguale per A e B)', unit: 'N·m', min: 1, max: 200, step: 1, value: 20, tune: true },
    { key: 'w0', showIf: p => !isTq(p), label: 'Velocità angolare iniziale ω₀', unit: 'rad/s', min: 0.1, max: 30, step: 0.1, value: 1.5 },
    { key: 'tMax', label: 'Durata della simulazione', unit: 's', min: 5, max: 120, step: 5, value: 30 },
    { key: 'auto', type: 'toggle', showIf: p => sc_(p) === 'arms', label: 'Avvicina e allontana da sole', value: false, live: true },
    { key: 'showBars', type: 'toggle', label: 'Barre di I, ω e L', value: true, live: true },
    { key: 'show3d', type: 'toggle', label: 'Vista 3D: L e ω come vettori', value: true, live: true },
  ],

  presets: [
    { label: 'Pattinatrice', values: { scene: 'arms', Mp: 10, m: 8, r: 1.3, w0: 1.5, auto: true } },
    { label: 'Piattaforma pesante', values: { scene: 'arms', Mp: 60, m: 4, r: 1.3, w0: 1.5, auto: true } },
    { label: 'Masse leggere', values: { scene: 'arms', Mp: 20, m: 1, r: 1.3, w0: 1.5, auto: true } },
    { label: 'Stessa coppia, masse a distanze diverse', values: { scene: 'torque', Mp: 6, m: 6, r: 1.3, r2: 0.4, tau: 10, tMax: 10 } },
    { label: 'Ballerina in piroetta', values: { scene: 'ballet', Mp: 50, m: 3, r: 0.8, w0: 3, tMax: 30 } },
    { label: 'Corpo nella scanalatura', values: { scene: 'groove', Mp: 20, m: 6, r: 0.15, w0: 1.5, tMax: 15 } },
  ],

  view(p) {
    // A destra resta il posto per le barre.
    return isTq(p) ? { xmin: -4.4, xmax: 5.3, ymin: -2.5, ymax: 2.6 } : { xmin: -2.2, xmax: 3.8, ymin: -2, ymax: 3 };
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
      { title: 'Energia cinetica', series: [{ key: 'K', label: 'K (J)', color: 'weight' }] },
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
    const [x, y] = V.unproject(wx, wy, sc_(p) === 'ballet' ? HZ : 0.12), cx = !isTq(p) ? 0 : id === 'r2' ? DX : -DX;
    p[id] = clamp(Math.round(Math.hypot(x - cx, y) * 100) / 100, RMIN, RMAX);
    return isTq(p) ? undefined : 'live';
  },

  // Le masse sulle guide per il diagramma di corpo libero, viste dall'alto: la guida le spinge verso l'asse
  // (forza centripeta); peso e reazione verticale si annullano. Nella scanalatura liscia la spinta è solo laterale.
  bodies(s, p, { scale }) {
    const scn = sc_(p);
    if (!V || scn === 'ballet' || scn === 'torque') return [];
    const w = s.t === 0 ? p.w0 : s.w, rr = rOf(p);
    return massPts(s, p).map((q, k) => {
      const r = q.r, [X, Y] = V.p(q.x, q.y, q.z), c = Math.cos(q.a), sn = Math.sin(q.a);
      const base = { key: 'm' + (k + 1), title: `\\text{la massa ${k + 1}}`, x: X, y: Y, wx: q.x, wy: q.y, z: q.z, proj: (a1, b1, c1) => V.p(a1, b1, c1),
        rPx: rr * scale + 4, m: p.m, color: 'vel', noResize: true };
      if (scn === 'groove') {
        const Ft = 2 * p.m * s.vr * w * I0(p) / Iof(p, r);
        return { ...base, forces: [{ name: 'N', fx: -Ft * sn, fy: Ft * c, color: 'normal' }],
          a: [-Ft / p.m * sn, Ft / p.m * c], v: [s.vr * c - w * r * sn, s.vr * sn + w * r * c],
          note: '\\text{scanalatura liscia: nessuna forza lungo il raggio, la spinta è solo di lato}' };
      }
      const Fc = p.m * w * w * r;
      return { ...base, forces: [{ name: 'N_c', fx: -Fc * c, fy: -Fc * sn, color: 'normal' }],
        a: [-w * w * r * c, -w * w * r * sn], v: [-w * r * sn, w * r * c],
        note: '\\text{peso e reazione verticale della piattaforma si annullano}' };
    });
  },

  mount() { stage.reset(); },
  drawBackground: background3d('angmom'),
  // In vista 3D un dito sullo spazio vuoto fa girare la camera invece di spostare la scena.
  orbit(dx, dy, p) { return orbit3d('angmom', p.show3d, dx, dy); },

  draw(P, s, p, ui) {
    const S = stage.begin(P, ui), M = S.M, sc = P.cam.scale, ctx = P.ctx;
    const W = camera3d(S, 'angmom', p.show3d, -58 * deg, -30 * deg, { up: 'z' }), tilt = W.tilt(0.8);
    space3d(P, W, { origin: [0, 0, 0], up: 'z', step: 0.5 });   // griglia a perdita d'occhio, fissa nel mondo
    if (!ui.snapshot) V = W;
    const scn = sc_(p), rr = rOf(p), pts = massPts(s, p), ballet = scn === 'ballet', tq = scn === 'torque';
    const RD = ballet ? 0.45 : RP;   // raggio del disco disegnato (per la ballerina, la pedana sotto i piedi)
    const plats = tq ? [{ cx: -DX, th: s.th, w: s.w, B: false }, { cx: DX, th: s.th2, w: s.w2, B: true }] : [{ cx: 0, th: s.th, w: s.w, B: false }];

    // Piattaforme: asse sotto, disco, guide e tacche sul bordo.
    for (const pl of plats) {
      const { cx, th } = pl;
      W.line(P, [[cx, 0, -0.9], [cx, 0, -0.1]], { color: 'text', width: 2.5, alpha: tilt });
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
    if (tilt < 0.15) for (const q of tq ? [pts[0], pts[2]] : [pts[0]]) {
      if (q.r * sc <= 30) continue;
      brace(P, [q.cx, 0], [q.x, q.y], symVal(P, q.B ? 'r_2' : 'r', uq('m', q.r)), { side: 1, gap: rr * sc + 4, size: 15, grow: S.grow(q.B ? 'r2' : 'r', 0.6), color: M.text, alpha: 0.8 });
    }
    if (scn === 'groove' && s.hit >= 0 && s.t - s.hit < 0.8) {
      // Urto contro il fermo: un anello che si allarga e svanisce.
      const u = (s.t - s.hit) / 0.8, [X, Y] = W.S(P, pts[0].x, pts[0].y, pts[0].z);
      ctx.save(); ctx.globalAlpha = 1 - u; ctx.strokeStyle = M.vec.weight; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(X, Y, rr * sc + 6 + 40 * u, 0, 2 * Math.PI); ctx.stroke(); ctx.restore();
      tex(P, X, Y - rr * sc - 26, '\\text{urto}', { size: 16, color: M.vec.weight, halo: M.bg, alpha: 1 - u });
    }

    for (const pl of plats) {
      const { cx, th } = pl, col = pl.B ? 'weight' : 'vel';
      // Verso di rotazione: in 2D arco sullo schermo, in 3D ricciolo curvo attorno alla piattaforma (regola della mano destra).
      if (Math.abs(pl.w) > 1e-6 || !tq) {
        if (tilt < 0.08) {
          const [a, b] = W.S(P, cx, 0, 0), rad = (RP + 0.2) * sc, a0 = th + 0.2, a1 = th + 0.9;
          ctx.save(); ctx.globalAlpha = 0.8 * (1 - tilt * 10); ctx.strokeStyle = ctx.fillStyle = M.vec[col]; ctx.lineWidth = 2.2;
          ctx.beginPath(); ctx.arc(a, b, rad, -a0, -a1, true); ctx.stroke();
          const ex = a + rad * Math.cos(a1), ey = b - rad * Math.sin(a1), tx = -Math.sin(a1), ty = -Math.cos(a1);
          ctx.beginPath(); ctx.moveTo(ex + tx * 9, ey + ty * 9); ctx.lineTo(ex - ty * 5, ey + tx * 5); ctx.lineTo(ex + ty * 5, ey - tx * 5); ctx.closePath(); ctx.fill();
          ctx.restore();
          tex(P, a + (rad + 18) * Math.cos(a1), b - (rad + 18) * Math.sin(a1), '\\omega', { size: 17, color: M.vec[col], halo: M.bg, alpha: 1 - tilt * 10 });
        } else {
          const span = (0.55 + Math.min(0.65, Math.abs(pl.w) * 0.08)) * S.grow('arc3d', 0.75);
          W.arcArrow(P, [cx, 0, 0.02], RP + 0.22, th + 0.25, th + 0.25 + span, { axis: 'z', color: col, width: 2.5, tip: 11, alpha: 0.88 * tilt });
        }
      }
      if (tq) {
        // Sotto ogni piattaforma: nome, I e ω dal vivo.
        // In 3D sotto il centro sullo schermo: in coordinate mondo l'etichetta di A uscirebbe dal bordo.
        const [a, b0] = W.S(P, cx, 0, -0.1), b = b0 + RP * sc * (1 - 0.55 * tilt) + 26, I = Iof(p, pl.B ? p.r2 : p.r);
        tex(P, a, b, `${pl.B ? 'B' : 'A'}:\\ I=${uq('kg·m²', I, 1)}\\quad ${C(col, '\\omega')}=${uq('rad/s', pl.w, 2)}`, { size: 16, color: M.text, halo: M.bg });
      }
    }

    // In 3D: L e ω lungo l'asse, uno accanto all'altro (con la coppia, anche τ tratteggiato). Per la ballerina partono dalla testa.
    if (tilt > 0.02) {
      const z0 = ballet ? HZ + 0.5 : 0.02;
      for (const pl of plats) {
        const L = tq ? (pl.B ? s.L2 : s.L) : s.L, w = pl.w, cx = pl.cx;
        const Lmax = tq ? p.tau * p.tMax : s.L, wmax = tq ? p.tau * p.tMax / Iof(p, Math.min(p.r, p.r2)) : scn === 'groove' ? p.w0 : s.L / Iof(p, RMIN);
        const lL = arrowPx(L, Lmax, { min: tq ? 0 : 30, max: 110 }) / sc * tilt, lw = arrowPx(w, wmax, { min: tq ? 0 : 24, max: 150 }) / sc * tilt;
        if (lL > 1e-4) W.arrow(P, [cx, 0, z0], [cx, 0, z0 + lL], { color: 'friction', key: 'L' + cx, width: 3.6 });
        if (lw > 1e-4) W.arrow(P, [cx + 0.22, 0, z0], [cx + 0.22, 0, z0 + lw], { color: pl.B ? 'weight' : 'vel', key: 'w' + cx, width: 3 });
        const [la, lb] = W.S(P, cx, 0, z0 + lL), [wa, wb] = W.S(P, cx + 0.22, 0, z0 + lw);
        if (lL > 1e-4) tex(P, la - 22, lb, '\\vec L', { size: 18, color: M.vec.friction, halo: M.bg, alpha: tilt });
        if (lw > 1e-4) tex(P, wa + 22, wb, '\\vec\\omega', { size: 18, color: M.vec[pl.B ? 'weight' : 'vel'], halo: M.bg, alpha: tilt });
        if (tq) {
          const lt = 60 / sc * tilt;
          W.arrow(P, [cx - 0.22, 0, z0], [cx - 0.22, 0, z0 + lt], { color: 'tension', key: 't' + cx, width: 2.4, dash: [5, 4] });
          const [ta, tb] = W.S(P, cx - 0.22, 0, z0 + lt);
          tex(P, ta - 18, tb, '\\vec\\tau', { size: 17, color: M.vec.tension, halo: M.bg, alpha: tilt });
        }
      }
    }

    // I e ω si scambiano, L resta: le tre barre accanto alla scena, con il livello di partenza tratteggiato.
    // Con la stessa coppia: L cresce uguale per A e B, ω no.
    if (p.showBars && !ui.snapshot && P.cam.w > 680) {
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
    }

    for (const h of this.handles(s, p)) P.handle(h.x, h.y, ui.active === h.id);
    axes3d(P, W, { origin: [0, 0, 0], lx: 2.4, ly: 2.4, lz: 2.4 });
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
    out.push({ h: 'Energia cinetica' });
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
