import { tn, clamp } from '../core/math.js';
import { tex, texBox, flatFill, palette } from '../core/manim.js';
import { forceScale, scaleBar } from '../core/forces.js';
import { uq } from '../core/units.js';
import { Stage, C, arrowPx, arrowMag, brace, symVal, rate01 } from '../core/annot.js';
import { camera3d, background3d, orbit3d, axes3d } from '../core/view3d.js';
import { solidScene } from '../core/solid3d.js';

const stage = new Stage(), back = background3d('lever', { default3d: true, labels: false });
const G = 9.81, LB = 4, H = 1.3, TH = 0.12;     // lunghezza dell'asta, altezza del fulcro, spessore dell'asta (m)
// L'asta ruota finché l'estremità che scende tocca il suolo: θ massimo dalla geometria (fulcro alto H).
// Anche una massa appesa può arrivare a terra per prima (fune di 0,45 m più il blocco).
const blockSize = m => 0.22 * Math.cbrt(m);
function limits(p) {
  const lim = (free, arm) => Math.asin(Math.min(1, Math.max(0, free) / Math.max(1e-6, arm)));
  let up = lim(H, LB / 2 + p.xf), dn = lim(H, LB / 2 - p.xf);
  for (const [m, d] of [[p.m1, p.d1], [p.m2, p.d2]]) {
    if (m <= 0 || Math.abs(d - p.xf) < 0.05) continue;
    const a = lim(H - 0.45 - blockSize(m), Math.abs(d - p.xf));
    if (d < p.xf) up = Math.min(up, a); else dn = Math.min(dn, a);
  }
  return [up, dn];
}
const FREF = 40, FA = { min: 34, max: 120 };      // scala della freccia della forza applicata
let SC = 60, view3 = null, ink = null, TH0 = 0;    // px per metro, camera 3D, palette e angolo dell'ultima scena (per toccare e trascinare)
let KF = null, HELD = null;                                    // scala delle forze (px per newton): resta ferma mentre si tira la freccia di F
const deg = Math.PI / 180;

// Le forze sull'asta: punto d'applicazione (coordinata u lungo l'asta, 0 = centro) e componenti nel piano.
function forces(p) {
  const list = [];
  if (p.mb > 0) list.push({ id: 'b', u: 0, fx: 0, fy: -p.mb * G, name: 'P_a', color: 'muted' });
  if (p.m1 > 0) list.push({ id: '1', u: p.d1, fx: 0, fy: -p.m1 * G, name: 'P_1', color: 'vel' });
  if (p.m2 > 0) list.push({ id: '2', u: p.d2, fx: 0, fy: -p.m2 * G, name: 'P_2', color: 'weight' });
  if (p.F > 0) list.push({ id: 'F', u: p.dF, fx: p.F * Math.cos(p.phi * deg), fy: p.F * Math.sin(p.phi * deg), name: 'F', color: 'applied' });
  return list;
}

// Momento (componente z) di una forza applicata nel punto u dell'asta ruotata di th attorno al fulcro.
const rOf = (p, u, th) => [(u - p.xf) * Math.cos(th), (u - p.xf) * Math.sin(th)];
const torque = (p, f, th) => { const [rx, ry] = rOf(p, f.u, th); return rx * f.fy - ry * f.fx; };
const inertia = p => p.mb * (LB * LB / 12 + p.xf * p.xf) + p.m1 * (p.d1 - p.xf) ** 2 + p.m2 * (p.d2 - p.xf) ** 2 + 0.05;

// Arco con la punta attorno al punto (a, b) in px, da a0 ad a1 (rad, antiorari), per il verso di rotazione.
function arcArrow(ctx, a, b, r, a0, a1, color, alpha) {
  ctx.save();
  ctx.globalAlpha = alpha; ctx.strokeStyle = ctx.fillStyle = color; ctx.lineWidth = 2.2; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(a, b, r, -a0, -a1, a1 > a0); ctx.stroke();
  const ex = a + r * Math.cos(a1), ey = b - r * Math.sin(a1), s = Math.sign(a1 - a0);
  const tx = -Math.sin(a1) * s, ty = -Math.cos(a1) * s;   // tangente sullo schermo nel verso di percorrenza
  ctx.beginPath(); ctx.moveTo(ex + tx * 8, ey + ty * 8);
  ctx.lineTo(ex - ty * 4.5, ey + tx * 4.5); ctx.lineTo(ex + ty * 4.5, ey - tx * 4.5); ctx.closePath(); ctx.fill();
  ctx.restore();
}

// In lezione le posizioni si agganciano all'equilibrio: a passi di 5 cm si prenderebbe solo per caso. Fuori dalla lezione niente aggancio.
const guided = () => document.body.classList.contains('guided');
const snapD = (md, mo, o) => p => (guided() && p[md] > 0 && !(p.F > 0) ? [p.xf - (p[mo] * (p[o] - p.xf) - p.mb * p.xf) / p[md]] : []);
const snapX = p => { const m = p.m1 + p.m2 + p.mb; return guided() && m > 0 && !(p.F > 0) ? [(p.m1 * p.d1 + p.m2 * p.d2) / m] : []; };
const tilted = s => Math.abs(s.th) >= 0.1;   // il moto si ferma qui: più inclinata, l'asta passa sopra le misure dei bracci
const narrow = () => typeof innerWidth === 'number' && innerWidth <= 680;   // formule sopra la scena, non di fianco
const lessonOn = () => ['guided', 'lesson', 'deriving', 'clean-capture'].some(c => document.body.classList.contains(c));

/* ---------------- Frecce accese e spente ---------------- */

// All'inizio solo le forze che hanno un momento: peso dei carichi e F; il peso dell'asta quando il fulcro non è nel centro.
// Tensioni e reazione del fulcro si accendono dai simboli accanto al corpo.
const flip = new Set();
const decides = (p, id) => (id === 'b' ? Math.abs(p.xf) > 0.01 : id === '1' || id === '2' || id === 'F');
const keyOf = (p, id) => (id === 'b' ? 'b' + decides(p, id) : id);
const lit = (p, id) => (lessonOn() ? id === 'b' || decides(p, id) : decides(p, id) !== flip.has(keyOf(p, id)));

// Reazione del fulcro e tensioni delle funi dall'accelerazione di ogni massa (con l'asta appoggiata a terra è ferma).
function react(s, p) {
  const w = s.ground ? 0 : s.w, al = s.ground ? 0 : forces(p).reduce((a, f) => a + torque(p, f, s.th), 0) / inertia(p) - 0.4 * w;
  const acc = u => { const [x, y] = rOf(p, u, s.th); return [-al * y - w * w * x, al * x - w * w * y]; };
  const R = [0, 0];
  for (const [m, u] of [[p.mb, 0], [p.m1, p.d1], [p.m2, p.d2]]) { const a = acc(u); R[0] += m * a[0]; R[1] += m * a[1]; }
  for (const f of forces(p)) { R[0] -= f.fx; R[1] -= f.fy; }
  return { R, T1: p.m1 * (G + acc(p.d1)[1]), T2: p.m2 * (G + acc(p.d2)[1]) };
}

/* ---------------- Modello pieno ---------------- */

// Il suolo sta mezzo spessore sotto lo zero: così l'estremo dell'asta e i pesi lo toccano proprio quando il moto si ferma.
const BT = 0.09, BD = 0.36, FLOOR = -BT / 2;
const point = (p, u, th) => { const [x, y] = rOf(p, u, th); return [p.xf + x, H + y]; };
// Fune e blocco appeso: un blocco enorme accorcia la fune, invece di sprofondare nel suolo.
function hung(p, m, d, th) {
  const [x, y] = point(p, d, th), h = blockSize(m), rope = Math.max(0.1, Math.min(0.45 - FLOOR, H - FLOOR - h));
  return { x, y, h, top: y - rope, c: y - rope - h / 2, low: y - rope - h };
}
function solids(p, th, M) {
  const boxes = [], bars = [], dark = M.dark, c = Math.cos(th), sn = Math.sin(th);
  const box = (u, v, s, color, o) => { const [x, y] = point(p, u, th); boxes.push({ c: [x - v * sn, y + v * c, 0], s, ang: th, color, ...o }); };
  box(0, 0, [LB, BT, BD], 'wood');
  // Fasce da mezzo metro contate dal fulcro: il braccio si legge contandole.
  const cuts = [-LB / 2]; for (let k = Math.ceil((-LB / 2 - p.xf) / 0.5 + 1e-6); p.xf + k * 0.5 < LB / 2 - 1e-6; k++) cuts.push(p.xf + k * 0.5); cuts.push(LB / 2);
  cuts.slice(1).forEach((b, i) => { const a = cuts[i], m = (a + b) / 2, k = Math.floor(Math.abs(m - p.xf) / 0.5); if (b - a > 0.02) box(m, 0, [b - a, BT + 0.006, BD + 0.006], k % 2 ? (dark ? '#6f5338' : '#8f6d48') : (dark ? '#b08a5e' : '#cfab7c'), { cast: false }); });
  const ring = (u, color) => box(u, 0, [0.075, BT + 0.05, BD + 0.05], color, { cast: false });
  for (const [m, d, col] of [[p.m1, p.d1, 'blue'], [p.m2, p.d2, 'red']]) {
    if (m <= 0) continue;
    const q = hung(p, m, d, th);
    ring(d, 'steel'); bars.push({ a: [q.x, q.y - BT / 2, 0], b: [q.x, q.top - 0.01, 0], r: 0.014, color: 'rope' });
    boxes.push({ c: [q.x, q.c, 0], s: [q.h, q.h, q.h], color: col });
  }
  if (p.F > 0) ring(p.dF, 'pink');
  bars.push({ a: [p.xf, H, -0.3], b: [p.xf, H, 0.3], r: 0.032, color: 'steel' });
  return { unit: 0.6, floor: FLOOR, cx: 0, far: 10, boxes, bars, prism: { x: p.xf, w: 0.62, h: H - FLOOR - BT / 2 + 0.01, d: 0.52, color: 'solid' } };
}

// I momenti a confronto: da una parte quelli antiorari, dall'altra quelli orari, nella stessa scala. Barre uguali = equilibrio.
function momentBars(P, S, p, list, ui) {
  const M = P.M, ctx = P.ctx, pad = P.cam.padFn?.() ?? { left: 20, right: 20 }, sum = sg => list.reduce((a, q) => a + Math.max(0, sg * q.tq), 0);
  const k = 1.25 * forceScale(S, [sum(1), sum(-1)], { key: 'moments', ticks: 3 }).k, [px, py] = P.S(p.xf, 2.72), y = narrow() ? py : Math.max(py, 206), h = 13;
  // Al centro sta il fulcro; se non c'è posto il confronto si sposta, senza finire sotto le formule (a destra).
  const x0 = Math.max(Math.min(px, P.cam.w - (narrow() ? 30 : 335) - sum(-1) * k), pad.left + 12 + sum(1) * k);
  ctx.save();
  for (const sg of [1, -1]) {
    let x = x0;
    for (const q of list) {
      if (sg * q.tq <= 1e-6) continue;
      const L = Math.abs(q.tq) * k * S.grow('bar' + q.id, 0.7), xa = sg > 0 ? x - L : x;
      ctx.globalAlpha = 0.92; ctx.fillStyle = q.col; ctx.beginPath(); ctx.roundRect(xa, y - h / 2, Math.max(0, L - 1.5), h, 3); ctx.fill();
      q.bar = [xa + L / 2, L]; x -= sg * L;
    }
  }
  ctx.globalAlpha = 0.9; ctx.strokeStyle = M.text; ctx.lineWidth = 1.8; ctx.beginPath(); ctx.moveTo(x0, y - 14); ctx.lineTo(x0, y + 14); ctx.stroke(); ctx.restore();
  for (const q of list) {   // con il valore se la barra è abbastanza lunga
    if (!(q.bar?.[1] > 16)) continue;
    const full = symVal(P, `\\tau_{${q.sub}}`, uq('N·m', Math.abs(q.tq), 1)), w = texBox(P, full, 16).w, sg = Math.sign(q.tq), alone = list.filter(o => o.tq * sg > 0).length === 1;
    const fits = w < q.bar[1] + (alone ? 60 : -4), x = alone && fits ? x0 - sg * Math.max(q.bar[1] / 2, w / 2 + 8) : q.bar[0];   // i due valori non si toccano al centro
    tex(P, x, y - 18, fits ? full : `\\tau_{${q.sub}}`, { size: 16, color: q.col, halo: M.bg });
  }
}

const at3 = (x, y) => (view3 ? view3.p(x, y, 0) : [x, y]);
// Lunghezza in px della freccia di F; per la maniglia non scende sotto una misura che si prende con il dito.
const lenF = (F, grab) => (KF ? Math.max(F * KF, grab ? 26 : 0) : Math.max(arrowPx(F, FREF, FA), FA.min));

const netOf = p => forces(p).reduce((a, f) => a + torque(p, f, 0), 0);

export default {
  id: 'lever',
  dragTune: true,
  title: 'Momenti e leve',
  subtitle: 'Braccio, momento di una forza, equilibrio',

  params: [
    { key: 'm1', label: 'Massa appesa 1  m₁', unit: 'kg', min: 0, max: 100, step: 0.1, value: 2, tune: true },
    { key: 'd1', label: 'Posizione di m₁', short: 'x₁', unit: 'm', min: -2, max: 2, step: 0.05, value: -1, snap: snapD('m1', 'm2', 'd2'), snapR: 0.08, tune: true },
    { key: 'm2', label: 'Massa appesa 2  m₂', unit: 'kg', min: 0, max: 100, step: 0.1, value: 1, tune: true },
    { key: 'd2', label: 'Posizione di m₂', short: 'x₂', unit: 'm', min: -2, max: 2, step: 0.05, value: 1.5, snap: snapD('m2', 'm1', 'd1'), snapR: 0.08, tune: true },
    { key: 'F', label: 'Forza applicata F', unit: 'N', min: 0, max: 1000, step: 0.5, value: 0, tune: true },
    { key: 'dF', label: 'Punto di applicazione di F', unit: 'm', min: -2, max: 2, step: 0.05, value: 2, tune: true },
    { key: 'phi', label: 'Direzione di F', short: 'φ', unit: '°', min: -180, max: 180, step: 1, value: 90, tune: true },
    { key: 'xf', label: 'Posizione del fulcro', short: 'Fulcro', unit: 'm', min: -2, max: 2, step: 0.05, value: 0, snap: snapX, snapR: 0.08, tune: true },
    { key: 'mb', label: 'Massa dell\'asta', unit: 'kg', min: 0, max: 100, step: 0.1, value: 2, tune: true },
    { key: 'tMax', label: 'Durata della simulazione', unit: 's', min: 2, max: 120, step: 1, value: 6 },
    { key: 'show3d', type: 'toggle', label: 'Vista 3D', value: true, live: true, refit: true },
    { key: 'showTau', type: 'toggle', label: 'Momenti come vettori', short: 'Vettori τ', icon: 'axesProj', value: false, live: true, showIf: p => p.show3d },
    { key: 'showArm', type: 'toggle', label: 'Bracci e momenti', value: true, live: true },
  ],

  presets: [
    { label: 'Altalena in equilibrio', values: { m1: 2, d1: -1.5, m2: 1.5, d2: 2, F: 0, xf: 0, mb: 2 } },
    { label: 'Altalena sbilanciata', values: { m1: 2, d1: -1, m2: 1, d2: 1.5, F: 0, xf: 0, mb: 2 } },
    { label: 'Leva di primo genere', values: { m1: 8, d1: -1.8, m2: 0, F: 20, dF: 2, phi: -90, xf: -1.2, mb: 2 } },
    { label: 'Leva di secondo genere', values: { m1: 6, d1: -1, m2: 0, F: 20, dF: 2, phi: 90, xf: -2, mb: 2 } },
    { label: 'Forza obliqua', values: { m1: 3, d1: -1, m2: 0, F: 30, dF: 2, phi: 135, xf: 0, mb: 2 } },
  ],

  view(p) {
    if (narrow()) return { xmin: -2.35, xmax: 2.35, ymin: -0.75, ymax: p.show3d && !lessonOn() ? 3.05 : 2.75, room: guided() || !document.body.classList.contains('insp-open') ? { top: 150 } : null };
    return p.show3d && !lessonOn() ? { xmin: -2.2, xmax: 4, ymin: -0.75, ymax: 3.05 } : { xmin: -2.5, xmax: 4.4, ymin: -1, ymax: 3.4 };
  },

  init(p) { return { t: 0, th: 0, w: 0, ground: false, tEnd: p.tMax }; },

  step(s, dt, p) {
    const tau = forces(p).reduce((a, f) => a + torque(p, f, s.th), 0), I = inertia(p);
    s.w += (tau / I - 0.4 * s.w) * dt;   // un po' d'attrito nel perno
    s.th += s.w * dt; s.ground = false;
    const [up, dn] = limits(p);
    if (s.th > up) { s.th = up; s.w = 0; s.ground = true; }
    if (s.th < -dn) { s.th = -dn; s.w = 0; s.ground = true; }
    s.t += dt;
  },

  done: s => s.t >= s.tEnd,

  sample(s, p) {
    const fs = forces(p), o = { t: s.t, th: s.th / deg, w: s.w };
    let net = 0;
    for (const f of fs) { const t = torque(p, f, s.th); o['tau' + f.id] = t; net += t; }
    o.tau = net;
    return o;
  },

  graphs: [
    { title: 'Angolo dell\'asta', series: [{ key: 'th', label: 'θ (°)', color: 'vel' }] },
    { title: 'Momenti', series: [{ key: 'tau1', label: 'τ₁ (N·m)', color: 'vel' }, { key: 'tau2', label: 'τ₂ (N·m)', color: 'weight' }, { key: 'tauF', label: 'τ_F (N·m)', color: 'applied' }, { key: 'tau', label: 'τ totale (N·m)', color: 'friction' }] },
  ],

  // In 3D si prendono gli oggetti: i blocchi, il fulcro, la punta di F. Nel disegno piatto le maniglie stanno sull'asta.
  handles(s, p) {
    const at = (x, y) => { const [a, b] = at3(x, y); return { x: a, y: b }; }, h = [{ id: 'xf', ...at(p.xf, view3 ? 0.5 : H - 0.35), r: 34 }];
    for (const [id, m, d] of [['d1', p.m1, p.d1], ['d2', p.m2, p.d2]]) if (m > 0) { const q = hung(p, m, d, s.th); h.push({ id, ...(view3 ? { ...at(q.x, q.c), r: 34 } : at(d, H)) }); }
    if (view3 && !(p.F > 0)) return h;
    const [x, y] = point(p, p.dF, view3 ? s.th : 0), L = lenF(p.F, true) / SC;
    h.push({ id: 'F', ...at(x + L * Math.cos(p.phi * deg), y + L * Math.sin(p.phi * deg)) });
    return h;
  },

  drag(id, sx, sy, p) {
    // Dal punto sullo schermo al piano della leva (z = 0), anche a camera girata e ad asta inclinata.
    const [wx, wy] = view3 ? view3.unproject(sx, sy, 0) : [sx, sy], th = view3 ? TH0 : 0;
    const snap = u => clamp(Math.round(u * 20) / 20, -2, 2);
    if (id === 'xf') { p.xf = snap(wx); return; }
    if (id === 'd1' || id === 'd2') { p[id] = snap(p.xf + (wx - p.xf) / Math.cos(th)); return; }
    if (id === 'F') {
      const [x, y] = point(p, p.dF, th), dx = wx - x, dy = wy - y, L = Math.hypot(dx, dy) * SC;
      p.F = clamp(Math.round((KF ? L / KF : arrowMag(L, FREF, FA)) * 2) / 2, view3 ? 0.5 : 0, 1000);
      if (L > 8) p.phi = Math.round(Math.atan2(dy, dx) / deg);
    }
  },

  // Corpi da toccare: accanto compaiono solo i simboli delle forze, che accendono e spengono le frecce.
  bodies(s, p, { scale }) {
    const out = [], at = (x, y) => { const [a, b] = at3(x, y); return { x: a, y: b }; }, o = { noResize: true, a: [0, 0], v: [0, 0] }, r = react(s, p);
    const pick = (id, tex, c) => ({ id, tex, color: c === 'muted' ? ink?.muted : ink?.vec[c], on: lit(p, id), run: () => { const k = keyOf(p, id); flip.has(k) ? flip.delete(k) : flip.add(k); } });
    for (const [i, m, d, col, T] of [['1', p.m1, p.d1, 'vel', r.T1], ['2', p.m2, p.d2, 'weight', r.T2]]) {
      if (m <= 0) continue;
      const q = hung(p, m, d, s.th), sd = d < p.xf ? -1 : 1;
      out.push({ ...o, key: 'm' + i, title: `\\text{la massa ${i}}`, ...at(q.x, q.c), rPx: Math.max(22, q.h * scale * 0.75), m, color: col, params: ['m' + i, 'd' + i],
        pickAt: [sd * (q.h * scale / 2 + 84), 0], picks: [pick(i, `P_${i}`, col), pick('T' + i, `T_${i}`, 'tension')],
        forces: [{ name: 'P', fx: 0, fy: -m * G, color: 'weight' }, { name: 'T', fx: 0, fy: T, color: 'tension' }] });
    }
    out.push({ ...o, key: 'bar', title: '\\text{l’asta}', ...at(p.xf, H), rPx: 26, m: p.mb, color: 'friction', params: ['mb', 'xf'], pickAt: [0, H * scale + 84],
      picks: [...(p.mb > 0 ? [pick('b', 'P_a', 'muted')] : []), pick('N', 'N', 'normal'), ...(p.F > 0 ? [pick('F', 'F', 'applied')] : [])],
      forces: [{ name: 'N', fx: r.R[0], fy: r.R[1], color: 'normal' }, ...forces(p).map(f => ({ ...f, color: f.color === 'muted' ? 'friction' : f.color }))] });
    return out;
  },

  mount() { stage.reset(); },
  drawBackground(ctx, cam, colors) {
    if (ctx.canvas.isConnected) { back(ctx, cam, colors); return; }
    ctx.fillStyle = palette(colors).bg; ctx.fillRect(0, 0, cam.w, cam.h);   // istantanee: disegno piatto su fondo pieno
  },
  // In vista 3D un dito sullo spazio vuoto fa girare la camera invece di spostare la scena.
  orbit(dx, dy, p) { return orbit3d('lever', !!p.show3d, dx, dy); },

  draw(P, s, p, ui) {
    const S = stage.begin(P, ui), S0 = P.S, th = s.t === 0 ? 0 : s.th;
    // Quasi di fronte, perché un'asta in equilibrio si deve vedere orizzontale; di sbieco solo quando i momenti sono vettori verso di noi.
    const tau = p.showTau || guided(), V3 = S.snap ? null : camera3d(S, 'lever', !!p.show3d, (tau ? 20 : 8) * deg, (tau ? -38 : -4) * deg, { up: 'y' }), V = V3?.tilt() > 0.001 ? V3 : null;
    if (!S.snap) { SC = P.cam.scale; view3 = V; TH0 = th; }
    ink = S.M; P.flat = S0.bind(P);
    if (V) P.S = (x, y) => P.flat(...V.p(x, y, 0));
    this.scene(P, S, s, p, ui, V, th);
    P.S = S0;
    if (V && tau) this.vectors(P, S, p, V, th);
  },

  scene(P, S, s, p, ui, V, th) {
    const M = S.M, sc = P.cam.scale, ctx = P.ctx, piv = [p.xf, H], at = u => point(p, u, th);
    const tau = V && (p.showTau || guided());   // con i vettori accesi quote e barre lasciano loro lo spazio
    if (V) solidScene(solids(p, th, M));
    else {
      const poly = (pts, fill, stroke, alpha = 0.95) => P.poly(pts, { fill, stroke, alpha });
      P.ground(0);
      poly([[p.xf - 0.28, 0], [p.xf + 0.28, 0], [p.xf, H - 0.02]], M.solid, M.solidEdge);
      const [e0x, e0y] = at(-LB / 2), [e1x, e1y] = at(LB / 2), nx = -Math.sin(th) * TH / 2, ny = Math.cos(th) * TH / 2;
      poly([[e0x - nx, e0y - ny], [e1x - nx, e1y - ny], [e1x + nx, e1y + ny], [e0x + nx, e0y + ny]], flatFill(M.solidEdge, M.dark), M.solidEdge);
      // Tacche ogni mezzo metro: si leggono le distanze dal fulcro.
      for (let u = -2; u <= 2.001; u += 0.5) { const [x, y] = at(u); P.line([[x - nx * 1.6, y - ny * 1.6], [x + nx * 1.6, y + ny * 1.6]], { color: 'text', width: 1, alpha: 0.6 }); }
      P.circle(...piv, 3.5, { fill: M.text });
      for (const [m, d, col] of [[p.m1, p.d1, 'blue'], [p.m2, p.d2, 'red']]) {
        if (m <= 0) continue;
        const q = hung(p, m, d, th), h = q.h / 2;
        P.line([[q.x, q.y], [q.x, q.top]], { color: 'text', width: 1.2, alpha: 0.8 });
        poly([[q.x - h, q.low], [q.x + h, q.low], [q.x + h, q.top], [q.x - h, q.top]], flatFill(M.body[col], M.dark), M.body[col], 1);
      }
    }
    for (const [i, m, d] of [['1', p.m1, p.d1], ['2', p.m2, p.d2]]) {   // nome sulla faccia davanti, se ci sta; altrimenti di fianco
      if (m <= 0 || !V) continue;
      const q = hung(p, m, d, th), inn = q.h * sc > 34, [a, b] = P.flat(...V.p(q.x + (inn ? 0 : (d < p.xf ? 1 : -1) * (q.h / 2 + 0.14)), q.c, q.h / 2));
      tex(P, a, b + 5, `m_${i}`, { size: 16, color: inn ? '#fff' : M.text, halo: inn ? null : M.bg });
    }

    // Forze, tutte nella stessa scala. In lezione il disegno piatto tiene le frecce compresse, da tirare con il dito.
    const fs = forces(p), r = react(s, p), mags = fs.map(q => Math.hypot(q.fx, q.fy)), showN = lit(p, 'N') && !s.ground;
    const T = { 1: r.T1, 2: r.T2 }, prop = V || !lessonOn();
    let scale = null;
    if (prop) {
      scale = forceScale(S, [...fs.map((q, i) => (lit(p, q.id) ? mags[i] : 0)), showN ? Math.hypot(...r.R) : 0, ...['1', '2'].map(i => (lit(p, 'T' + i) ? T[i] : 0))], { ticks: 2 });
      if (ui.active === 'F' && KF && !S.snap) scale = { ...scale, k: KF, u: HELD ?? scale.u };
    }
    if (!S.snap) { KF = scale?.k ?? null; if (ui.active !== 'F') HELD = scale?.u ?? null; }
    const px = F => (scale ? F * scale.k : arrowPx(F, Math.max(FREF, ...mags), FA));
    const name = (sym, F) => (ui.sel ? `${sym}=${uq('N', F, 1)}` : `\\vec ${sym}`);
    const arrow = (key, x, y, fx, fy, color, sym, side = 0) => {
      const F = Math.hypot(fx, fy), L = px(F) / sc, ux = fx / (F || 1), uy = fy / (F || 1);
      if (L * sc < 3) return;
      P.arrow(x, y, x + ux * L, y + uy * L, { color, key, width: 3.6 });
      if (S.snap) return;
      const lb = name(sym, F), B = texBox(P, lb, 17), [a, b] = P.S(x + ux * L, y + uy * L), al = rate01(S.grow('arr:' + key));
      tex(P, a + (side ? side * (B.w / 2 + 11) : ux * (B.w / 2 + 10)), b + (side ? (uy > 0 ? 8 : -6) : -uy * 16 + 5), lb, { size: 17, color, halo: M.bg, alpha: al });
    };

    // Forze, rette d'azione, bracci.
    const [pa, pb] = P.S(...piv), stack = {}, moments = [];
    let ring = 0;
    // Prima i bracci corti: la graffa più lunga sta sempre fuori dalle altre.
    const reach = f => Math.abs(torque(p, f, th)) / Math.hypot(f.fx, f.fy);
    for (const f of V ? [...fs].sort((a, b) => reach(a) - reach(b)) : fs) {
      const [x, y] = at(f.u), Fm = Math.hypot(f.fx, f.fy), col = f.color === 'muted' ? M.muted : M.vec[f.color], ux = f.fx / Fm, uy = f.fy / Fm, sub = f.id === 'b' ? 'a' : f.id;
      // I pesi appesi si disegnano sotto il blocco (la loro retta d'azione passa comunque per l'attacco della fune).
      const m = f.id === '1' ? p.m1 : f.id === '2' ? p.m2 : 0, q = m ? hung(p, m, f.u, th) : null, sd = f.u < p.xf ? -1 : 1;
      if (lit(p, f.id)) arrow('f' + f.id, x, q ? q.low - (V ? q.h / 2 * Math.sin(V.pitch) : 0) : y, f.fx, f.fy, col, f.name, q || f.id === 'b' ? sd : 0);
      if (q && lit(p, 'T' + f.id)) arrow('T' + f.id, x, q.top, 0, T[f.id], M.vec.tension, `T_${f.id}`, sd);
      const tq = torque(p, f, th);
      if (!p.showArm || Math.abs(tq) < 1e-6) continue;
      moments.push({ id: f.id, sub, tq, col });
      if (!lit(p, f.id) || tau) continue;
      const k = (piv[0] - x) * ux + (piv[1] - y) * uy, fx = x + ux * k, fy = y + uy * k, arm = Math.abs(tq) / Fm, level = V && Math.abs(ux) < 0.06;
      const ext = Math.max(Math.abs(k), 0.4) + 0.4;
      if (!V || !level) P.line([[x - ux * ext, y - uy * ext], [x + ux * ext, y + uy * ext]], { color: col, width: 1, dash: [4, 5], alpha: 0.5 });
      else if (Math.abs(k) > 0.05) P.line([[x, y], [fx, fy]], { color: col, width: 1.6, dash: [4, 5], alpha: 0.8 });   // dall'attacco alla quota del fulcro
      if (arm * sc > 14) {
        if (!V || !level || Math.abs(k) > 0.05) P.line([piv, [fx, fy]], { color: col, width: 1.4, dash: [2, 4], alpha: 0.8 });
        const full = symVal(P, `b_{${sub}}`, uq('m', arm)), lab = V && level && texBox(P, full, 16).w > arm * sc + (narrow() ? 4 : 40) ? `b_{${sub}}` : full, left = fx < piv[0], flat = Math.abs(fy - piv[1]) < 0.2;
        const put = (side, sk, gap, alpha, q0 = [fx, fy], q1 = piv) => { if (alpha < 0.02) return; stack[sk] = (stack[sk] ?? -1) + 1; brace(P, q0, q1, lab, { side, gap: gap + (V ? 36 : 32) * stack[sk], size: V ? 16 : 14, grow: S.grow('arm' + f.id, 0.7), color: col, alpha }); };
        if (!V || !level) { const side = flat ? (left ? -1 : 1) : fy < piv[1] ? 1 : -1; put(side, `${side}|${left}`, V ? 14 : 5, 0.85); }
        else {
          // La graffa sta sopra l'asta. Dalla parte che sale passa sotto; se il braccio è corto lì c'è il blocco, e allora sale con l'asta.
          const near = Math.abs(f.u - p.xf) < 1.05, dn = near ? 0 : clamp((y - H - 0.04) / 0.08, 0, 1), g = BT / 2 * sc + 12, yb = near ? Math.max(H, y) : H;
          if (yb > H + 0.05) P.line([piv, [piv[0], yb + 0.08]], { color: col, width: 1.4, dash: [2, 4], alpha: 0.8 });
          put(left ? 1 : -1, 'up' + left, g, 0.9 * (1 - dn), [fx, yb], [piv[0], yb]); put(left ? -1 : 1, 'dn' + left, g, 0.9 * dn);
        }
      }
      if (V) continue;
      // Arco: antiorario se il momento è positivo.
      ring++;
      const R = 22 + 11 * ring, a0 = Math.PI / 2 - 0.55, a1 = Math.PI / 2 + 0.55;
      arcArrow(ctx, pa, pb, R, tq > 0 ? a0 : a1, tq > 0 ? a1 : a0, col, 0.85 * S.grow('arc' + f.id, 0.6));
    }
    if (showN) {   // la reazione spinge da sotto: arriva al fulcro, così non copre le quote dei bracci
      const F = Math.hypot(...r.R), L = px(F) / sc, x0 = piv[0] - r.R[0] / F * L, y0 = piv[1] - BT / 2 - r.R[1] / F * L, lb = name('N', F);
      if (L * sc > 3) {
        P.arrow(x0, y0, piv[0], piv[1] - BT / 2, { color: M.vec.normal, key: 'N', width: 3.6 });
        const [a, b] = P.S(x0, y0); if (!S.snap) tex(P, a + texBox(P, lb, 17).w / 2 + 11, b, lb, { size: 17, color: M.vec.normal, halo: M.bg, alpha: rate01(S.grow('arr:N')) });
      }
    }
    if (V && !tau && !lessonOn() && moments.length) momentBars(P, S, p, moments, ui);
    if (scale && !S.snap && !lessonOn()) scaleBar(P, scale, { alpha: 0.9, y: narrow() ? P.cam.h - 114 : null });
    if (s.t === 0 && !V) for (const h of this.handles(s, p)) P.handle(h.x, h.y, ui.active === h.id);
  },

  // I momenti sono vettori lungo z, messi coda-punta sopra il fulcro; accanto la somma, tratteggiata.
  vectors(P, S, p, W, th) {
    const M = S.M, sc = P.cam.scale, fs = forces(p), tilt = W.tilt(), tmax = Math.max(...fs.map(f => Math.abs(torque(p, f, th))), 1), ty = H + 0.6, up = 0.2;   // un gradino per vettore: quelli opposti non si coprono
    const len = q => 130 * q / tmax / sc * tilt;   // in proporzione, così si sommano a occhio
    W.line(P, [[p.xf, H, 0], [p.xf, ty, 0]], { color: 'muted', width: 1, dash: [2, 4], alpha: 0.6 * tilt });
    let z = 0, net = 0, y = ty;
    for (const f of fs) {
      const tq = torque(p, f, th), col = f.color === 'muted' ? M.muted : M.vec[f.color];
      net += tq;
      if (Math.abs(tq) < 1e-6) continue;
      const Lz = len(tq);
      if (z) W.line(P, [[p.xf, y - up, z], [p.xf, y, z]], { color: 'muted', width: 1, dash: [2, 4], alpha: 0.7 * tilt });
      W.arrow(P, [p.xf, y, z], [p.xf, y, z + Lz], { color: col, key: 'tz' + f.id, width: 3.2 });
      const [la, lb] = W.S(P, p.xf, y, z + Lz * 0.5);
      tex(P, la - 6, lb - 15, `\\vec\\tau_{${f.id === 'b' ? 'a' : f.id}}`, { size: 16, color: col, halo: M.bg, alpha: tilt });
      z += Lz; y += up;
    }
    if (Math.abs(net) > 1e-6) {
      const Lz = len(net);
      W.arrow(P, [p.xf + 0.55, ty, 0], [p.xf + 0.55, ty, Lz], { color: 'text', key: 'tznet', width: 2, dash: [5, 4] });
      const [la, lb] = W.S(P, p.xf + 0.55, ty, Lz);
      tex(P, la + 18, lb - 12, '\\vec\\tau', { size: 17, color: M.text, halo: M.bg, alpha: tilt });
      // Ricciolo attorno al fulcro: il verso di rotazione legato a τ dalla regola della mano destra.
      const sg = Math.sign(net), g = S.grow('tauArc3d', 0.7);
      W.arcArrow(P, [p.xf, H, 0.28], 0.62, Math.PI * 0.5 - sg * 0.52, Math.PI * 0.5 + sg * 0.52 * g, { axis: 'z', color: sg > 0 ? 'vel' : 'weight', width: 2.3, tip: 10.5, alpha: 0.85 * tilt });
    } else {
      const [la, lb] = W.S(P, p.xf + 0.3, ty, 0.3);
      tex(P, la + 40, lb, '\\vec\\tau=\\vec 0', { size: 17, color: M.text, halo: M.bg, alpha: tilt });
    }
    axes3d(P, W, { origin: [-3, 0, 0], lx: 6.4, ly: 3.4, lz: 2.6 });
  },

  // Condizione mostrata sulla scena: il segno del momento totale.
  regime(s, p) {
    // In alto a sinistra: in basso ci sono i pesi appesi. In 3D sta sopra la riga con il confronto fra i momenti.
    const c = this.verdict(s, p);
    if (narrow()) return guided() ? { ...c, top: 182 } : document.body.classList.contains('insp-open') ? null : { ...c, top: 196 };   // stretto: sotto le formule; col foglio aperto bastano le barre
    return guided() ? c : { ...c, top: p.show3d ? 108 : 126 };
  },
  verdict(s, p) {
    const net = forces(p).reduce((a, f) => a + torque(p, f, s.th), 0);
    if (s.ground) return { key: 'ground', color: 'normal', title: '\\text{La leva è arrivata a terra}', why: '\\sum\\tau\\ne 0\\text{: la sostiene il suolo}' };
    if (Math.abs(net) < 0.05) return { key: 'eq', color: 'normal', title: '\\text{Equilibrio}', why: '\\sum\\tau=0' };
    return net > 0
      ? { key: 'ccw', color: 'vel', title: '\\text{Ruota in verso antiorario}', why: '\\sum\\tau>0' }
      : { key: 'cw', color: 'weight', title: '\\text{Ruota in verso orario}', why: '\\sum\\tau<0' };
  },

  formulas(s, p) {
    const fs = forces(p), th = s.th, I = inertia(p);
    const rows = fs.map(f => {
      const tq = torque(p, f, th), Fm = Math.hypot(f.fx, f.fy), id = f.id === 'F' ? 'F' : f.id === 'b' ? 'a' : f.id;
      return `${C(f.color === 'muted' ? 'friction' : f.color, `\\tau_{${id}}`)}=${tq >= 0 ? '+' : '-'}${tn(Fm, 1)}\\cdot${tn(Math.abs(tq) / Math.max(Fm, 1e-9), 2)}=${uq('N·m', tq, 1)}`;
    });
    const net = fs.reduce((a, f) => a + torque(p, f, th), 0), eq = Math.abs(net) < 0.05;
    return [
      { h: 'Momento di una forza' },
      { key: true, tex: `\\tau=${C('applied', 'F')}\\,b\\qquad \\vec\\tau=\\vec r\\times${C('applied', '\\vec F')}` },
      { tex: `\\text{positivo se fa ruotare in verso antiorario}` },
      { h: 'Momenti rispetto al fulcro' },
      ...rows.map(r => ({ tex: r })),
      { key: true, tex: `${eq ? '\\sum\\tau' : C(net > 0 ? 'vel' : 'weight', '\\sum\\tau')}=${uq('N·m', net, 2)}` },
      { tex: eq ? `\\sum\\tau=0:\\ \\text{equilibrio di rotazione}` : `\\sum\\tau\\neq0:\\ \\text{l'asta ruota}`, cls: eq ? 'warn' : '' },
      { h: 'Dinamica della rotazione' },
      { tex: `I=${uq('kg·m²', I, 2)}\\qquad \\alpha=\\dfrac{\\sum\\tau}{I}=${uq('rad/s²', net / I, 2)}` },
      { tex: `\\theta=${tn(s.th / deg, 1)}°` },
      s.ground && { tex: `\\text{la leva è arrivata a terra: la sostiene il suolo}`, cls: 'warn' },
    ].filter(Boolean);
  },

  // L'asta è senza peso (mb = 0) finché il suo peso non diventa l'argomento.
  lesson: {
    base: { m1: 2, d1: -1, m2: 1, d2: 1.5, F: 0, dF: 2, phi: 90, xf: 0, mb: 0, tMax: 6, show3d: false, showArm: true },
    steps: [
      { title: 'Conta anche dove', play: true, set: { d1: -0.8, d2: 2, showArm: false },
        say: 'La massa rossa pesa la metà di quella blu, eppure è lei a scendere. È due volte e mezzo più lontana dal fulcro.' },
      { title: 'Braccio e momento', set: { d1: -0.8, d2: 2 },
        say: 'Il braccio $b$ è la distanza fra il fulcro e la retta tratteggiata lungo cui agisce la forza. Forza per braccio dà il momento, $\\tau = F\\,b$: qui 15,7 N·m a sinistra e 19,6 N·m a destra.' },
      { title: 'Due versi, due segni', play: true, stop: tilted, set: { d1: -1.5, d2: 2 },
        say: 'Un momento è positivo se fa ruotare in verso antiorario, negativo se in verso orario. Conta la somma: $[vel +29{,}4] [weight - 19{,}6] = 9{,}8$ N·m, quindi stavolta scende la massa blu.' },
      { title: 'Mettere in equilibrio', set: { d1: -1.5, m2: 1.5, d2: 1.2 },
        say: 'Se i due momenti si compensano, l’asta ferma resta ferma.',
        goal: { ask: 'Prova tu: sposta una delle due masse finché la somma dei momenti è zero.', only: ['d1', 'd2'], test: p => Math.abs(netOf(p)) < 0.05,
          ok: 'Ora $[vel P_1] b_1 = [weight P_2] b_2$. La massa più leggera deve stare più lontana dal fulcro.' } },
      { title: 'Alzare molto con poco', play: true, stop: tilted, set: { m1: 8, d1: -2, m2: 0, F: 25, phi: -90, xf: -1.2 },
        say: 'Il carico pesa 78 N e la spinta $[applied \\vec F]$ è di soli 25 N, ma il suo braccio è quattro volte più lungo. È una leva di primo genere: il fulcro sta in mezzo.' },
      { title: 'La carriola', set: { m1: 6, d1: -1, m2: 0, F: 5, xf: -2 },
        say: 'Qui il fulcro, la ruota, è a un’estremità e il carico sta in mezzo: è una leva di secondo genere. Il carico pesa 59 N.',
        goal: { ask: 'Prova tu: allunga la freccia $[applied \\vec F]$ finché il carico si solleva.', only: ['F'], test: p => netOf(p) > 0.05,
          ok: 'Basta superare 14,7 N, un quarto del peso, perché il braccio di $[applied \\vec F]$ è quattro volte quello del carico.' } },
      { title: 'Spingere di traverso', set: { m1: 0, m2: 0, F: 15, phi: 150 },
        say: 'La forza è applicata a 2 m dal fulcro, ma è inclinata: la sua retta passa più vicino e il braccio è solo 1 m.',
        goal: { ask: 'Prova tu: ruota la freccia $[applied \\vec F]$ finché il braccio è il più lungo possibile.', only: ['phi'], test: p => Math.abs(Math.abs(p.phi) - 90) <= 4,
          ok: 'Perpendicolare all’asta il braccio è tutta la distanza, 2 m. Se invece la retta passa per il fulcro il braccio è zero e l’asta non gira.' } },
      { title: 'Anche l’asta pesa', set: { d1: -1.8, m2: 0, mb: 2 },
        say: 'L’asta ha la stessa massa del carico, 2 kg, e il suo peso agisce nel centro.',
        goal: { ask: 'Prova tu: sposta il fulcro finché un solo carico basta per l’equilibrio.', only: ['xf'], test: p => Math.abs(netOf(p)) < 0.05,
          ok: 'A metà strada fra il carico e il centro dell’asta: il fulcro sta proprio sotto il centro di massa di tutto il sistema.' } },
      { title: 'Il momento è un vettore', set: { d2: 2, show3d: true },
        say: '$\\vec\\tau = \\vec r \\times \\vec F$ è perpendicolare al piano della leva. I due momenti hanno versi opposti e la stessa lunghezza: la somma è nulla, quindi c’è equilibrio.' },
    ],
  },

  theory: `
<h2>Momenti e leve</h2>
<p>Una forza può far <b>traslare</b> un corpo, ma anche farlo <b>ruotare</b>. L'effetto rotatorio dipende non solo dall'intensità della forza, ma anche da <b>dove</b> e <b>come</b> è applicata: una porta si apre facilmente spingendo vicino alla maniglia, a fatica spingendo vicino ai cardini.</p>

<h3>Braccio e momento</h3>
<p>Il <b>braccio</b> $b$ di una forza rispetto a un punto O (il fulcro) è la distanza tra O e la <b>retta d'azione</b> della forza. Il <b>momento</b> della forza è</p>
$$\\tau = F\\,b$$
<p>con il segno $+$ se la forza tende a far ruotare in verso antiorario, $-$ se in verso orario. Si misura in newton per metro (N·m). Una forza la cui retta d'azione passa per il fulcro ha braccio nullo: non fa ruotare.</p>

<h3>Il momento è un vettore</h3>
<p>In «Vista 3D» accendi «Momenti come vettori». Il momento è il <b>prodotto vettoriale</b> $\\vec\\tau = \\vec r \\times \\vec F$, dove $\\vec r$ va dal fulcro al punto d'applicazione. È perpendicolare al piano che contiene $\\vec r$ e $\\vec F$: punta verso di noi se la rotazione è antioraria, lontano da noi se è oraria (regola della mano destra). Il suo modulo è $r F \\sin\\varphi = F\\,b$.</p>
<p>Messi coda-punta, i vettori dei momenti si sommano: se la somma è il vettore nullo, l'asta non comincia a ruotare.</p>

<h3>Equilibrio</h3>
<p>Un corpo rigido fermo resta in equilibrio se sono nulle sia la somma delle forze sia la somma dei momenti:</p>
$$\\sum \\vec F = \\vec 0 \\qquad \\sum \\tau = 0$$
<p>Per una leva con due pesi: $m_1 g\\, b_1 = m_2 g\\, b_2$. Un peso piccolo con un braccio grande bilancia un peso grande con un braccio piccolo (Archimede: «datemi un punto d'appoggio e solleverò il mondo»).</p>

<h3>I tre generi di leve</h3>
<ul>
  <li><b>primo genere</b>: il fulcro sta tra la forza e il carico (altalena, forbici, pinze);</li>
  <li><b>secondo genere</b>: il carico sta tra il fulcro e la forza (carriola, schiaccianoci): sempre vantaggiose;</li>
  <li><b>terzo genere</b>: la forza sta tra il fulcro e il carico (pinzette, avambraccio): svantaggiose, ma veloci.</li>
</ul>

<h3>Prova con la simulazione</h3>
<ol>
  <li>Con «Altalena sbilanciata», sposta $m_2$ finché l'asta resta orizzontale. Verifica $m_1 b_1 = m_2 b_2$.</li>
  <li>Con «Forza obliqua», ruota la forza mantenendo fisso il modulo: quando il braccio è massimo?</li>
  <li>Dai massa all'asta e sposta il fulcro: il peso dell'asta agisce nel suo centro.</li>
  <li>Con i momenti disegnati come vettori, come cambia il vettore $\\vec\\tau_F$ se la forza passa dall'altra parte?</li>
</ol>

<h3>Esercizi</h3>
<details><summary>1. Un bambino di 30 kg siede a 1,5 m dal fulcro di un'altalena. Dove deve sedersi un adulto di 75 kg per l'equilibrio?</summary>
<p>$75 \\cdot b = 30 \\cdot 1{,}5 \\Rightarrow b = 0{,}6$ m dall'altra parte.</p></details>
<details><summary>2. Una chiave inglese lunga 25 cm è spinta all'estremità con 80 N a 60° rispetto al manico. Quanto vale il momento?</summary>
<p>$\\tau = r F \\sin 60^\\circ = 0{,}25 \\cdot 80 \\cdot 0{,}866 \\approx 17{,}3$ N·m.</p></details>
<details><summary>3. Una carriola porta 60 kg a 40 cm dalla ruota; le maniglie sono a 1,2 m. Che forza serve per sollevarla?</summary>
<p>$F \\cdot 1{,}2 = 60 \\cdot 9{,}81 \\cdot 0{,}4 \\Rightarrow F \\approx 196$ N.</p></details>
`,
};

function xy([x, y]) { return { x, y }; }
