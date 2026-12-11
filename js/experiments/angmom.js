import { tn, clamp } from '../core/math.js';
import { tex } from '../core/manim.js';
import { uq } from '../core/units.js';
import { Stage, C, arrowPx, brace, symVal } from '../core/annot.js';
import { camera3d, background3d, orbit3d, axes3d, cylinder, sphere } from '../core/view3d.js';
import { space3d } from '../core/space3d.js';

const stage = new Stage();
const RP = 1.5;                                  // raggio della piattaforma (m)
const deg = Math.PI / 180;
const RMIN = 0.2, RMAX = 1.4;
let V = null;

const RB = 0.2;                                  // raggio del corpo della ballerina (cilindro)
const ZDROP = 2;                                 // quota da cui cade la massa sulla giostra
const G = 9.81;
const sc_ = p => p.scene ?? 'arms';
const I0 = p => 0.5 * p.Mp * (sc_(p) === 'ballet' ? RB * RB : RP * RP);
// Momento d'inerzia del sistema: dipende dalla situazione (masse sulle guide, mani della ballerina, corpo nella scanalatura,
// massa caduta sulla giostra).
function Iof(p, r, r2 = r, landed = true) {
  switch (sc_(p)) {
    case 'arms': return I0(p) + p.m * (r * r + r2 * r2);
    case 'ballet': return I0(p) + 2 * p.m * r * r;
    case 'groove': return I0(p) + p.m * r * r;
    default: return I0(p) + (landed ? p.m * r * r : 0);
  }
}
// Con «Avvicina e allontana» le masse vanno avanti e indietro lungo le guide da sole (periodo 6 s).
const rAuto = (r, t) => RMIN + (r - RMIN) * (0.5 + 0.5 * Math.cos(2 * Math.PI * t / 6));
// Piroetta (periodo 8 s): braccia aperte, si chiudono in 1 s, restano strette 3 s, si riaprono in 1 s.
const ease = u => u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u);
function rBallet(p, t) {
  const u = t % 8, c = u < 2 ? 0 : u < 3 ? ease(u - 2) : u < 6 ? 1 : 1 - ease(u - 6);
  return p.r + (RMIN - p.r) * c;
}
const HZ = 1.1;                                  // quota delle mani della ballerina
const rOf = p => 0.12 * Math.cbrt(p.m / 6);      // raggio delle sfere
// Posizioni delle masse nel mondo: { r, a (angolo), x, y, z }.
function massPts(s, p) {
  const scn = sc_(p), r = s.t === 0 ? p.r : s.r, r2 = s.t === 0 ? (p.r2 ?? p.r) : s.r2, th = s.th, rr = rOf(p);
  const P = (r, a, z) => ({ r, a, z, x: r * Math.cos(a), y: r * Math.sin(a) });
  if (scn === 'arms') return [P(r, th, rr), P(r2, th + Math.PI, rr)];
  if (scn === 'ballet') return [P(r, th, HZ), P(r, th + Math.PI, HZ)];
  if (scn === 'groove') return [P(r, th, rr)];
  return [s.landed ? P(r, th - s.thLand, rr) : P(r, 0, s.t === 0 ? ZDROP : s.z)];
}
const tLand = p => Math.sqrt(2 * (ZDROP - 0.12) / G);

export default {
  id: 'angmom',
  title: 'Momento angolare',
  subtitle: 'Piattaforme, ballerine e giostre: L = Iω si conserva',

  params: [
    { key: 'scene', type: 'select', label: 'Situazione', value: 'arms',
      options: [{ value: 'arms', label: 'Masse sulle guide' }, { value: 'ballet', label: 'Ballerina in piroetta' },
        { value: 'groove', label: 'Corpo libero in una scanalatura' }, { value: 'drop', label: 'Massa che cade sulla giostra' }] },
    { key: 'Mp', label: 'Massa della piattaforma (o della ballerina)', unit: 'kg', min: 1, max: 500, step: 1, value: 20 },
    { key: 'm', label: 'Masse sulle guide (ognuna)', unit: 'kg', min: 0.1, max: 100, step: 0.5, value: 6 },
    { key: 'r', label: 'Distanza dall\'asse r (massa 1)', unit: 'm', min: RMIN, max: RMAX, step: 0.01, value: 1.3, live: true },
    { key: 'r2', showIf: p => sc_(p) === 'arms', label: 'Distanza dall\'asse r₂ (massa 2)', unit: 'm', min: RMIN, max: RMAX, step: 0.01, value: 1.3, live: true },
    { key: 'w0', label: 'Velocità angolare iniziale ω₀', unit: 'rad/s', min: 0.1, max: 30, step: 0.1, value: 1.5 },
    { key: 'tMax', label: 'Durata della simulazione', unit: 's', min: 5, max: 120, step: 5, value: 30 },
    { key: 'auto', type: 'toggle', showIf: p => sc_(p) === 'arms', label: 'Avvicina e allontana da sole', value: false, live: true },
    { key: 'show3d', type: 'toggle', label: 'Vista 3D: L e ω come vettori', value: true, live: true },
  ],

  presets: [
    { label: 'Pattinatrice', values: { scene: 'arms', Mp: 10, m: 8, r: 1.3, r2: 1.3, w0: 1.5, auto: true } },
    { label: 'Piattaforma pesante', values: { scene: 'arms', Mp: 60, m: 4, r: 1.3, r2: 1.3, w0: 1.5, auto: true } },
    { label: 'Masse leggere', values: { scene: 'arms', Mp: 20, m: 1, r: 1.3, r2: 1.3, w0: 1.5, auto: true } },
    { label: 'Masse a distanze diverse', values: { scene: 'arms', Mp: 20, m: 6, r: 1.3, r2: 0.5, w0: 1.5, auto: false } },
    { label: 'Ballerina in piroetta', values: { scene: 'ballet', Mp: 50, m: 3, r: 0.8, w0: 3, tMax: 30 } },
    { label: 'Corpo nella scanalatura', values: { scene: 'groove', Mp: 20, m: 6, r: 0.3, w0: 3, tMax: 15 } },
    { label: 'Massa che cade sulla giostra', values: { scene: 'drop', Mp: 20, m: 10, r: 1.2, w0: 2, tMax: 10 } },
  ],

  view() { return { xmin: -2.6, xmax: 2.6, ymin: -2, ymax: 3 }; },

  init(p) {
    const drop = sc_(p) === 'drop', L = Iof(p, p.r, p.r2 ?? p.r, !drop) * p.w0;
    return { t: 0, th: 0, r: p.r, r2: p.r2 ?? p.r, vr: 0, landed: !drop, z: drop ? ZDROP : 0, thLand: 0, L, w: p.w0, tEnd: p.tMax };
  },

  // Nessun momento esterno: L resta costante; ω si adegua al momento d'inerzia del momento.
  step(s, dt, p) {
    const sc = sc_(p);
    if (sc === 'groove') {
      // Scanalatura liscia: la guida spinge solo di lato, quindi in direzione radiale r'' = ω² r; al bordo c'è un fermo.
      const n = Math.ceil(dt / 0.001), h = dt / n;
      for (let i = 0; i < n; i++) {
        s.w = s.L / Iof(p, s.r);
        if (s.r < RMAX) { s.vr += s.w * s.w * s.r * h; s.r += s.vr * h; }
        if (s.r >= RMAX) { s.r = RMAX; s.vr = 0; }
        s.th += s.w * h;
      }
      s.w = s.L / Iof(p, s.r); s.t += dt;
      return;
    }
    s.t += dt;
    if (sc === 'arms') { s.r = p.auto ? rAuto(p.r, s.t) : p.r; s.r2 = p.auto ? rAuto(p.r2 ?? p.r, s.t) : (p.r2 ?? p.r); }
    else if (sc === 'ballet') s.r = rBallet(p, s.t);
    else if (!s.landed) {
      s.z = Math.max(0.12, ZDROP - 0.5 * G * s.t * s.t);
      if (s.t >= tLand(p)) { s.landed = true; s.thLand = s.th; s.z = 0.12; }
    }
    s.w = s.L / Iof(p, s.r, s.r2, s.landed);
    s.th += s.w * dt;
  },

  done: s => s.t >= s.tEnd,

  sample(s, p) {
    const I = Iof(p, s.r, s.r2, s.landed);
    return { t: s.t, w: s.w, I, L: s.L, K: s.L * s.L / (2 * I) + 0.5 * p.m * s.vr * s.vr, r: s.r };
  },

  graphs: [
    { title: 'Velocità angolare', series: [{ key: 'w', label: 'ω (rad/s)', color: 'vel' }] },
    { title: 'Momento angolare', series: [{ key: 'L', label: 'L (kg·m²/s)', color: 'friction' }] },
    { title: 'Momento d\'inerzia', series: [{ key: 'I', label: 'I (kg·m²)', color: 'normal' }] },
    { title: 'Energia cinetica', series: [{ key: 'K', label: 'K (J)', color: 'weight' }] },
  ],

  // Le masse si trascinano lungo le guide anche mentre la piattaforma gira (non si riparte da capo); nelle altre situazioni
  // si sceglie solo la distanza iniziale, prima di partire.
  handles(s, p) {
    if (!V) return [];
    const sc = sc_(p);
    if (sc === 'arms' && p.auto) return [];
    if (sc !== 'arms' && s.t > 0) return [];
    return massPts(s, p).filter((q, k) => sc === 'arms' || k === 0)
      .map((q, k) => { const [x, y] = V.p(q.x, q.y, q.z); return { id: k ? 'r2' : 'r', x, y, z: q.z }; });
  },
  drag(id, wx, wy, p) {
    if ((id !== 'r' && id !== 'r2') || !V) return;
    // Dal punto sullo schermo al piano della massa: si annulla la rotazione della camera.
    const z = sc_(p) === 'ballet' ? HZ : sc_(p) === 'drop' ? ZDROP : 0.12;
    const [x, y] = V.unproject(wx, wy, z);
    p[id] = clamp(Math.round(Math.hypot(x, y) * 100) / 100, RMIN, RMAX);
    return 'live';
  },

  // Le masse sulle guide per il diagramma di corpo libero, viste dall'alto: la guida le spinge verso l'asse
  // (forza centripeta); peso e reazione verticale si annullano. Nella scanalatura liscia la spinta è solo laterale.
  bodies(s, p, { scale }) {
    if (!V) return [];
    const sc = sc_(p), w = s.t === 0 ? p.w0 : s.w, rr = rOf(p);
    if (sc === 'ballet') return [];
    return massPts(s, p).map((q, k) => {
      const a = q.a, r = q.r, [X, Y] = V.p(q.x, q.y, q.z), c = Math.cos(a), sn = Math.sin(a);
      const base = { key: 'm' + (k + 1), title: `\\text{la massa ${k + 1}}`, x: X, y: Y, wx: q.x, wy: q.y, z: q.z, proj: (a1, b1, c1) => V.p(a1, b1, c1),
        rPx: rr * scale + 4, m: p.m, color: 'vel', noResize: true };
      if (sc === 'drop' && !s.landed) {
        return { ...base, forces: [{ name: 'P', fx: 0, fy: -p.m * G, color: 'weight' }], a: [0, -G], v: [0, -G * s.t],
          note: '\\text{cade in verticale: nessun momento angolare rispetto all\'asse}' };
      }
      if (sc === 'groove') {
        const I = Iof(p, r), Ft = 2 * p.m * s.vr * w * I0(p) / I;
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
    const scn = sc_(p), th = s.th, rr = rOf(p), pts = massPts(s, p), ballet = scn === 'ballet';
    const RD = ballet ? 0.45 : RP;   // raggio del disco disegnato (per la ballerina, la pedana sotto i piedi)

    // Asse di rotazione, sotto la piattaforma (disegnato prima, così il disco lo copre).
    W.line(P, [[0, 0, -0.9], [0, 0, -0.1]], { color: 'text', width: 2.5, alpha: tilt });
    cylinder(P, W, [0, 0, -0.08], RD, 0.16, { color: M.solid, edge: M.text, alpha: 0.95, spin: th, mark: false });
    if (scn === 'arms') for (const k of [0, 1]) {
      const a = th + k * Math.PI;
      W.line(P, [[0, 0, 0.01], [RP * 0.97 * Math.cos(a), RP * 0.97 * Math.sin(a), 0.01]], { color: 'text', width: 1.6, alpha: 0.8 });
    }
    if (scn === 'groove') {
      // Scanalatura: due bordi paralleli lungo il raggio e il fermo al bordo.
      const c = Math.cos(th), sn = Math.sin(th), e = rr + 0.02, r1 = RMAX + rr;
      for (const o of [-e, e]) W.line(P, [[0.08 * c - o * sn, 0.08 * sn + o * c, 0.01], [r1 * c - o * sn, r1 * sn + o * c, 0.01]], { color: 'text', width: 1.6, alpha: 0.85 });
      W.line(P, [[r1 * c - e * sn, r1 * sn + e * c, 0.01], [r1 * c + e * sn, r1 * sn - e * c, 0.01]], { color: 'text', width: 3, alpha: 0.9 });
    }
    if (!ballet) for (let i = 0; i < 12; i++) {
      const a = th + i * Math.PI / 6;
      W.line(P, [[RP * 0.9 * Math.cos(a), RP * 0.9 * Math.sin(a), 0.01], [RP * Math.cos(a), RP * Math.sin(a), 0.01]], { color: 'text', width: 1, alpha: 0.5 });
    }

    if (ballet) {
      // Ballerina stilizzata: corpo, tutù, testa; le braccia vanno dalle spalle alle mani (le masse m).
      cylinder(P, W, [0, 0, 0.6], RB, 1.2, { color: M.solid, edge: M.text, alpha: 0.95, spin: th, mark: false });
      cylinder(P, W, [0, 0, 0.72], 0.5, 0.05, { color: M.body.red, edge: M.text, alpha: 0.55, spin: th, mark: false });
      sphere(P, W, [0, 0, HZ + 0.32], 0.15, { color: M.solid, alpha: 1, spin: th });
      for (const q of pts) W.line(P, [[RB * Math.cos(q.a), RB * Math.sin(q.a), HZ], [q.x, q.y, q.z]], { color: 'text', width: 3, alpha: 0.9 });
    }
    if (scn === 'drop' && !s.landed) {
      // Massa in caduta: la verticale tratteggiata segna dove toccherà la piattaforma.
      const q = pts[0];
      W.line(P, [[q.x, q.y, 0.01], [q.x, q.y, q.z]], { color: 'text', width: 1.2, alpha: 0.5, dash: [4, 5] });
    }

    // Masse: le sfere, con la distanza r segnata.
    const order = pts.slice().sort((u, v) => W.depth(u.x, u.y, u.z) - W.depth(v.x, v.y, v.z));
    for (const q of order) sphere(P, W, [q.x, q.y, q.z], rr, { color: M.body.blue, alpha: 1, spin: th });
    if (tilt < 0.15) pts.forEach((q, k) => {
      if (q.r * sc <= 30 || (k && Math.abs(q.r - pts[0].r) < 1e-3)) return;
      brace(P, [0, 0], [q.x, q.y], symVal(P, k ? 'r_2' : 'r', uq('m', q.r)), { side: 1, gap: rr * sc + 4, size: 15, grow: S.grow('r' + k, 0.6), color: M.text, alpha: 0.8 });
    });

    // Verso di rotazione: in 2D arco sullo schermo, in 3D ricciolo curvo orientato attorno alla piattaforma (regola della mano destra).
    if (tilt < 0.08) {
      const [a, b] = W.S(P, 0, 0, 0), rad = (RP + 0.2) * sc, a0 = th + 0.2, a1 = th + 0.9;
      ctx.save(); ctx.globalAlpha = 0.8 * (1 - tilt * 10); ctx.strokeStyle = ctx.fillStyle = M.vec.vel; ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.arc(a, b, rad, -a0, -a1, true); ctx.stroke();
      const ex = a + rad * Math.cos(a1), ey = b - rad * Math.sin(a1), tx = -Math.sin(a1), ty = -Math.cos(a1);
      ctx.beginPath(); ctx.moveTo(ex + tx * 9, ey + ty * 9); ctx.lineTo(ex - ty * 5, ey + tx * 5); ctx.lineTo(ex + ty * 5, ey - tx * 5); ctx.closePath(); ctx.fill();
      ctx.restore();
      tex(P, a + (rad + 18) * Math.cos(a1), b - (rad + 18) * Math.sin(a1), '\\omega', { size: 17, color: M.vec.vel, halo: M.bg, alpha: 1 - tilt * 10 });
    } else {
      const gArc = S.grow('arc3d', 0.75);
      const span = (0.55 + Math.min(0.65, s.w * 0.08)) * gArc;
      W.arcArrow(P, [0, 0, 0.02], RP + 0.22, th + 0.25, th + 0.25 + span, { axis: 'z', color: 'vel', width: 2.5, tip: 11, alpha: 0.88 * tilt });
    }

    // In 3D: L (costante) e ω (cambia) lungo l'asse, uno accanto all'altro. Per la ballerina partono dalla testa.
    if (tilt > 0.02) {
      const z0 = ballet ? HZ + 0.5 : 0.02, Imin = scn === 'groove' ? Iof(p, p.r) : scn === 'drop' ? I0(p) : Iof(p, RMIN, RMIN);
      const Lmax = s.L, wmax = s.L / Imin;
      const lL = arrowPx(s.L, Lmax, { min: 30, max: 110 }) / sc * tilt, lw = arrowPx(s.w, wmax, { min: 24, max: 150 }) / sc * tilt;
      W.arrow(P, [0, 0, z0], [0, 0, z0 + lL], { color: 'friction', key: 'L', width: 3.6 });
      W.arrow(P, [0.22, 0, z0], [0.22, 0, z0 + lw], { color: 'vel', key: 'w', width: 3 });
      const [la, lb] = W.S(P, 0, 0, z0 + lL), [wa, wb] = W.S(P, 0.22, 0, z0 + lw);
      tex(P, la - 22, lb, '\\vec L', { size: 18, color: M.vec.friction, halo: M.bg, alpha: tilt });
      tex(P, wa + 22, wb, '\\vec\\omega', { size: 18, color: M.vec.vel, halo: M.bg, alpha: tilt });
    }

    for (const h of this.handles(s, p)) P.handle(h.x, h.y, ui.active === h.id);
    axes3d(P, W, { origin: [0, 0, 0], lx: 2.4, ly: 2.4, lz: 2.4 });
  },

  formulas(s, p) {
    const scn = sc_(p), r = s.t === 0 ? p.r : s.r, r2 = s.t === 0 ? (p.r2 ?? p.r) : s.r2;
    const I = Iof(p, r, r2, s.landed), w = s.L / I, K = s.L * s.L / (2 * I);
    const out = [{ h: 'Conservazione del momento angolare' },
      { key: true, tex: `${C('friction', 'L')}=I\\,${C('vel', '\\omega')}=${uq('kg·m²/s', s.L, 2)}\\ \\ \\text{costante}` }];
    if (scn === 'arms') {
      out.push({ tex: `I=\\tfrac12 M R^2+m\\,r_1^2+m\\,r_2^2=${uq('kg·m²', I, 2)}` });
      if (Math.abs(r - r2) > 1e-3) out.push({ tex: `\\text{masse a distanze diverse: conta la somma } m r_1^2+m r_2^2=${uq('kg·m²', p.m * (r * r + r2 * r2), 2)}` });
    } else if (scn === 'ballet') {
      const Io = Iof(p, p.r), Ic = Iof(p, RMIN);
      out.push({ tex: `I=\\tfrac12 M R_b^2+2\\,m\\,r^2=${uq('kg·m²', I, 2)}` });
      out.push({ key: true, tex: `\\dfrac{${C('vel', '\\omega')}_{\\text{chiusa}}}{${C('vel', '\\omega')}_{\\text{aperta}}}=\\dfrac{I_{\\text{aperta}}}{I_{\\text{chiusa}}}=\\dfrac{${tn(Io, 2)}}{${tn(Ic, 2)}}=${tn(Io / Ic, 2)}` });
    } else if (scn === 'groove') {
      const Ir = Iof(p, RMAX), wf = s.L / Ir;
      out.push({ tex: `I=\\tfrac12 M R^2+m\\,r^2=${uq('kg·m²', I, 2)}` });
      out.push({ key: true, tex: `${C('vel', '\\omega')}_{\\text{bordo}}=\\dfrac{(I_0+m r_0^2)\\,\\omega_0}{I_0+m r_{\\max}^2}=${uq('rad/s', wf, 2)}` });
    } else {
      const If = Iof(p, p.r), wf = s.L / If, K0 = s.L * s.L / (2 * I0(p)), K1 = s.L * s.L / (2 * If);
      out.push({ tex: `I_0\\,${C('vel', '\\omega_0')}=(I_0+m r^2)\\,${C('vel', '\\omega')}'\\ \\Rightarrow\\ ${C('vel', '\\omega')}'=${uq('rad/s', wf, 2)}` });
      out.push({ h: 'Urto anelastico: l\'energia no' });
      out.push({ key: true, tex: `K_0=${uq('J', K0, 1)}\\qquad K'=${uq('J', K1, 1)}\\qquad \\dfrac{\\Delta K}{K_0}=\\dfrac{m r^2}{I_0+m r^2}=${tn(100 * (1 - K1 / K0), 0)}\\%` });
    }
    out.push({ key: true, tex: `${C('vel', '\\omega')}=\\dfrac{L}{I}=${uq('rad/s', w, 2)}\\qquad T=\\dfrac{2\\pi}{\\omega}=${uq('s', 2 * Math.PI / w, 2)}` });
    out.push({ h: 'Energia cinetica' });
    if (scn === 'groove') {
      out.push({ tex: `K=\\tfrac12 m\\,\\dot r^2+\\dfrac{L^2}{2I}=${uq('J', K + 0.5 * p.m * s.vr * s.vr, 1)}` });
      out.push({ tex: `\\text{scanalatura liscia: } K \\text{ si conserva finché il corpo non urta il fermo}` });
    } else if (scn !== 'drop') {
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

<h3>Masse a distanze diverse</h3>
<p>Il momento d'inerzia è una somma: ogni massa conta con il <b>suo</b> $r^2$. Con le masse a $r_1$ e $r_2$ vale $I = \\tfrac12 M R^2 + m r_1^2 + m r_2^2$, e spostarne una sola cambia comunque $\\omega$.</p>

<h3>La ballerina in piroetta</h3>
<p>La ballerina parte con le braccia aperte, le chiude e gira quasi quattro volte più veloce, poi le riapre per fermarsi. Il suo corpo conta poco ($\\tfrac12 M R_b^2$ con $R_b$ piccolo): l'effetto lo fanno le mani, che passano da 80 a 20 cm dall'asse.</p>

<h3>Un corpo libero in una scanalatura</h3>
<p>Il corpo può scivolare senza attrito lungo una scanalatura radiale. La scanalatura lo spinge solo di lato, mai lungo il raggio: il corpo, che tenderebbe a proseguire in linea retta, si allontana dall'asse. Intanto $I$ cresce e la piattaforma rallenta, con $L$ costante. Finché non urta il fermo al bordo si conserva anche l'energia: parte dell'energia di rotazione diventa moto lungo il raggio.</p>

<h3>Una massa che cade sulla giostra</h3>
<p>Una massa lasciata cadere in verticale non ha momento angolare rispetto all'asse. Quando tocca la piattaforma e resta attaccata:</p>
$$I_0\\,\\omega_0 = (I_0 + m r^2)\\,\\omega'$$
<p>È un <b>urto anelastico</b> per le rotazioni: $L$ si conserva, l'energia cinetica no. Si perde la frazione $m r^2/(I_0 + m r^2)$, spesa nell'attrito che trascina la massa.</p>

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
<details><summary>3. Una giostra è un disco di 120 kg e raggio 2 m che gira a 1,5 rad/s. Un bambino di 30 kg salta sul bordo, senza velocità lungo il bordo. Che velocità angolare ha la giostra? Quanta energia si perde?</summary>
<p>$I_0 = \\tfrac12 \\cdot 120 \\cdot 4 = 240$ kg·m², $m R^2 = 120$ kg·m²: $\\omega' = 240 \\cdot 1{,}5 / 360 = 1$ rad/s. $K$ passa da 270 J a 180 J: si perdono 90 J, un terzo.</p></details>
<details><summary>4. Una piattaforma con $I_0 = 2$ kg·m² gira a 6 rad/s. Un corpo di 0,5 kg parte dal centro e scivola senza attrito in una scanalatura fino a 1 m dall'asse. Quanto vale $\\omega$? Con che velocità radiale arriva al bordo?</summary>
<p>$\\omega = 2 \\cdot 6 / (2 + 0{,}5) = 4{,}8$ rad/s. L'energia si conserva: $36 = 28{,}8 + \\tfrac12 \\cdot 0{,}5\\,v_r^2$, quindi $v_r \\approx 5{,}37$ m/s.</p></details>
<details><summary>5. Una ballerina gira a 1 giro/s con le braccia aperte ($I = 4{,}2$ kg·m²) e le chiude ($I = 1{,}4$ kg·m²). Quanti giri al secondo fa? Quanto lavoro compie?</summary>
<p>$f = 1 \\cdot 4{,}2/1{,}4 = 3$ giri/s. $K$ passa da circa 82,9 J a 248,7 J: il lavoro delle braccia è circa 166 J.</p></details>
`,
};
