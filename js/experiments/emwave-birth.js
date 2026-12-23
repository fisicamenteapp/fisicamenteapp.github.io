// Nascita del campo: una carica si scuote e le linee di E si chiudono ad anello, si staccano e corrono via, attraversate dai cerchi
// di B. Stesso aspetto delle linee di «Cariche e campo elettrico»: rampa d'intensità, punta del verso, impulsi lungo la linea.
import { clamp, tn } from '../core/math.js';
import { C, CT } from '../core/annot.js';
import { chargeDisk, arrowS, tex, drawFieldLinesM } from '../core/manim.js';
import * as m3 from '../core/manim3d.js';
import { KE, C0, MU0, HAND_Y, HandMotion, motionOf, fieldAt, fluxGrid, fluxLines } from './emwave-birth-phys.js';

const TAU = 2 * Math.PI, q = new Float64Array(3), f = new Float64Array(4);
const sm = (a, b, x) => { const u = clamp((x - a) / (b - a), 0, 1); return u * u * (3 - 2 * u); };

/* ---------------- Moto e tempo ---------------- */

const HAND = new HandMotion();
let MO = null, SIG = '', lastWall = 0, reg = null, slots = [];
export function birthMotion(p) {
  if (p.birth === 'hand') return HAND;
  const sig = `${p.birth}|${p.beta}|${p.dtA}|${p.lambda}`;
  if (sig !== SIG) { SIG = sig; MO = motionOf(p); }
  return MO;
}
export function resetBirth() { HAND.reset(); lastWall = 0; reg = null; slots = []; }
function tickHand() {                             // orologio della carica a mano: vive anche in pausa, ma non recupera le assenze
  const now = performance.now() / 1000;
  if (lastWall) HAND.advance(clamp(now - lastWall, 0, 0.05));
  lastWall = now;
}
const birthTime = (m, tAbs) => (m.hand ? m.now : m.T < 1e6 ? tAbs % m.T : tAbs);

/* ---------------- Anelli di E ---------------- */

const NP = 144, LEVELS = [0.24, 0.62], E_LO = 9, E_HI = 420, RS = new Float64Array(2 * NP);
const rampOf = (v, lo, hi) => clamp(Math.log(Math.max(v, 1e-6) / lo) / Math.log(hi / lo), 0, 1);
// Ogni linea ricampionata in NP punti equidistanti a partire dal più lontano: la punta del verso e gli impulsi non saltano mai.
function resample(p, n, closed) {
  let s0 = 0, tot = 0;
  const N = closed ? n - 1 : n;
  if (closed) for (let i = 1; i < N; i++) if (p[2 * i] > p[2 * s0]) s0 = i;
  const at = i => (closed ? (s0 + i) % N : i), M = closed ? N : N - 1;
  for (let i = 0; i < M; i++) { const a = at(i), b = at(i + 1); tot += Math.hypot(p[2 * b] - p[2 * a], p[2 * b + 1] - p[2 * a + 1]); }
  let i = 0, acc = 0, a = at(0), b = at(1), d = Math.hypot(p[2 * b] - p[2 * a], p[2 * b + 1] - p[2 * a + 1]);
  for (let k = 0; k < NP; k++) {
    const want = tot * k / (NP - 1);
    while (acc + d < want && i < M - 1) { acc += d; i++; a = at(i); b = at(i + 1); d = Math.hypot(p[2 * b] - p[2 * a], p[2 * b + 1] - p[2 * a + 1]); }
    const u = d > 0 ? Math.min(1, (want - acc) / d) : 0;
    RS[2 * k] = p[2 * a] + (p[2 * b] - p[2 * a]) * u; RS[2 * k + 1] = p[2 * a + 1] + (p[2 * b + 1] - p[2 * a + 1]) * u;
  }
  return tot;
}
// Posto fisso per ogni linea (chi è e quando è nata): senza, gli impulsi salterebbero quando ne compare una nuova.
let frame = 0;
function slotOf(lv, tr) {
  let best = -1, bd = 0.2;
  for (let i = 0; i < slots.length; i++) { const s = slots[i]; if (s && s.lv === lv && s.f !== frame && Math.abs(s.tr - tr) < bd) { bd = Math.abs(s.tr - tr); best = i; } }
  if (best < 0) { best = slots.findIndex(s => !s || frame - s.f > 2); if (best < 0) best = slots.length; }
  slots[best] = { lv, tr, f: frame };
  return best;
}
const EMPTY = { pts: new Float32Array(0), ramp: new Float32Array(0), dir: 1 };

function eLoops(m, t, kq, Rmax) {
  const out = [];
  fluxGrid(m, t, Rmax); frame++;
  LEVELS.forEach((L, li) => { for (const sg of [1, -1]) fluxLines(m, t, sg * L * m.b0, (p, n, closed, tr) => {
    const tot = resample(p, n, closed);
    if (tot < 0.12) return;
    const E = new Float32Array(NP); let dir = 0;
    for (let k = 0; k < NP; k++) {
      const x = RS[2 * k], y = RS[2 * k + 1];
      fieldAt(m, t, x, y, kq, f);
      const j = Math.min(NP - 1, k + 1), i = j - 1;
      dir += f[0] * (RS[2 * j] - RS[2 * i]) + f[1] * (RS[2 * j + 1] - RS[2 * i + 1]);
      E[k] = (0.24 + 0.76 * rampOf(Math.hypot(f[0], f[1]), E_LO, E_HI)) * (1 - sm(0.4 * Rmax, 0.92 * Rmax, Math.hypot(x, y))) * sm(0.12, 0.6, tot);
    }
    out.push({ pts: Float64Array.from(RS), E, dir: dir < 0 ? -1 : 1, slot: slotOf((li + 1) * sg, tr), tot });
  }); });
  return out;
}

/* ---------------- Cerchi di B ---------------- */

// Partono dalla carica a intervalli regolari e viaggiano con l'onda, quindi ognuno segue la sua fase. b = c₀B sul piano della carica ferma.
function bCircles(m, t, kq, Rmax) {
  const out = [], dt = m.period ? m.period / 4 : 0.24, t0 = m.period ? m.start + dt / 2 : 0;   // oscillando: due per ogni mezza onda
  for (let k = Math.floor((t - t0) / dt); m.c * (t - t0 - k * dt) < 0.9 * Rmax && k > -200; k--) {
    const r = m.c * (t - t0 - k * dt);
    if (r < 0.14) continue;
    fieldAt(m, t, r, 0, kq, f);
    const w = Math.pow(clamp(Math.abs(f[2]) * Math.sqrt(r) / 190, 0, 1), 0.8) * (1 - sm(0.35 * Rmax, 0.85 * Rmax, r)) * sm(0.14, 0.3, r);
    if (w > 0.03) out.push({ r, sg: f[2] < 0 ? -1 : 1, w, k: ((k % 64) + 64) % 64 });
  }
  return out;
}

/* ---------------- Disegno ---------------- */

const calm = (ramp, M) => [M.bg, ramp[1], ramp[2], ramp[3], ramp[4]];   // dove il campo si spegne la linea si perde nel fondo
const NB = 97;

export function drawBirth(St, V, tAbs, p, still, k3, viewR, kit) {
  const { P, M } = St, ctx = P.ctx, m = birthMotion(p), kq = KE * p.q, gl = V && m3.is3dActive() && !still;
  if (m.hand && !still) tickHand();
  const t = birthTime(m, tAbs), Rmax = clamp(viewR * 1.25, 3.4, 16), k = V ? k3 : 1;
  const loops = p.showE !== false ? eLoops(m, t, kq, Rmax) : [], rings = p.showB !== false ? bCircles(m, t, kq, Rmax) : [];
  const rE = calm(M.rampE, M), rB = calm(M.rampB, M), flow = kit.flow(p);
  if (V) {
    // La sezione guarda sempre chi osserva: il campo è uguale tutto attorno all'asse.
    const h = Math.hypot(V.r[0], V.r[2]) || 1, cx = V.r[0] / h, cz = V.r[2] / h;
    if (gl) {
      const E3 = [], B3 = [];
      for (const L of loops) for (const s of [1, -1]) {
        const pts = new Float32Array(3 * NP), tau = new Float32Array(NP), at = 2 * L.slot + (s < 0 ? 1 : 0);
        for (let i = 0; i < NP; i++) { pts[3 * i] = s * L.pts[2 * i] * cx; pts[3 * i + 1] = L.pts[2 * i + 1]; pts[3 * i + 2] = s * L.pts[2 * i] * cz; tau[i] = i / (NP - 1); }
        while (E3.length < at) E3.push(EMPTY);
        E3[at] = { pts, ramp: L.E, dir: L.dir, tau, sp: 0.5 };        // due impulsi per anello, sempre
      }
      for (const c of rings) {
        const pts = new Float32Array(3 * NB), ramp = new Float32Array(NB).fill(c.w), tau = new Float32Array(NB);
        for (let i = 0; i < NB; i++) { const a = i / (NB - 1) * TAU + 2.4 * c.k; pts[3 * i] = c.r * Math.cos(a); pts[3 * i + 2] = c.r * Math.sin(a); tau[i] = i / (NB - 1); }
        while (B3.length < c.k) B3.push(EMPTY);
        B3[c.k] = { pts, ramp, dir: c.sg, tau, sp: 1 / 3 };
      }
      if (B3.length) m3.fieldLines(B3, { alpha: k, fog: 0.55 * k, fogR: Math.min(3, Rmax * 0.6), fogMin: 0.3, ramp: rB, widthPx: 1.8, flow });
      if (E3.length) m3.fieldLines(E3, { alpha: k, fog: 0, ramp: rE, widthPx: 2, flow });
    } else {                                       // istantanee: la stessa sezione, proiettata sul foglio
      const PP = Object.create(P); PP.S = (x, y) => P.cam.toScreen(...V.p(x * cx, y, x * cz));
      flat(PP, loops, rE, M, null);
    }
  } else {
    flat(P, loops, rE, M, flow);
    for (const c of rings) for (const s of [1, -1]) { const [a, b] = P.S(s * c.r, 0); kit.symbol(ctx, a, b, 4 + 3.5 * c.w, s * c.sg > 0, M, 0.25 + 0.75 * c.w, 1.6); }
  }
  // −q ferma nell'origine, +q che si muove: sovrapposte, il campo è zero ovunque.
  m.at(t, q);
  const at = y => (V ? P.S(...V.p(0, y, 0)) : P.S(0, y)), [a0, b0] = at(0), [a, b] = at(q[0]), grab = m.hand && kit.grab;
  ctx.save();
  chargeDisk(ctx, a0, b0, 15, 0, M, false);
  if (m.hand) { ctx.globalAlpha = M.dark ? 0.24 : 0.16; ctx.fillStyle = M.pos; ctx.beginPath(); ctx.arc(a, b, grab ? 24 : 19, 0, TAU); ctx.fill(); ctx.globalAlpha = 1; }
  chargeDisk(ctx, a, b, 11, 1, M, false);
  ctx.restore();
  const sp = q[1], [, bv] = at(q[0] + Math.sign(sp) * (0.12 + 0.75 * Math.abs(sp)) * Math.max(1, viewR / 4));
  if (!still && Math.abs(sp) > 0.03 && Math.abs(bv - b) > 20) {
    arrowS(ctx, a, b, a, bv, M.vec.vel, { width: 3, tip: 11, halo: M.bg, alpha: sm(0.03, 0.12, Math.abs(sp)) });
    tex(P, a + 14, (b + bv) / 2 + (bv < b ? -8 : 8), '\\vec v', { size: 17, color: M.vec.vel, align: 'left', halo: M.bg, alpha: sm(0.05, 0.2, Math.abs(sp)) });
  }
}
function flat(P, loops, ramp, M, flow) {
  const L2 = [];
  for (const L of loops) for (const s of [1, -1]) {
    const pts = [], mags = [], tau = new Float32Array(NP);
    for (let i = 0; i < NP; i++) { pts.push([s * L.pts[2 * i], L.pts[2 * i + 1]]); mags.push(Math.pow(1000, L.E[i])); tau[i] = i / (NP - 1); }
    const T = Math.max(1, Math.round(L.tot * P.cam.scale / 150)) * 150 / P.cam.scale;
    for (let i = 0; i < NP; i++) tau[i] *= T;
    L2[2 * L.slot + (s < 0 ? 1 : 0)] = { pts, mags, dir: L.dir, phi: { tau, T, closed: true } };
  }
  for (let i = 0; i < L2.length; i++) L2[i] ??= { pts: [], mags: [], dir: 1 };
  drawFieldLinesM(P, L2, M, { lo: 1, hi: 1000, ramp, width: 1.8, flow });
}

/* ---------------- Sonda, gesto e condizione ---------------- */

const FP = { Ex: 0, Ey: 0, Ez: 0, By: 0, Bz: 0, Emag: 0, Bmag: 0, S: 0, nx: 1, ny: 0, uE: 0, uB: 0, u: 0 };
export function birthField(x, tAbs, p) {          // campo sull'asse x, nella forma usata dalla sonda e dai grafici
  const m = birthMotion(p);
  fieldAt(m, birthTime(m, tAbs), Math.abs(x) < 0.05 ? 0.05 : x, 0, KE * p.q, f);
  FP.Ex = f[0]; FP.Ey = f[1]; FP.Bz = f[2] / C0; FP.Emag = Math.hypot(f[0], f[1]); FP.Bmag = Math.abs(FP.Bz); FP.S = f[1] * FP.Bz / MU0; FP.nx = FP.S < 0 ? -1 : 1;
  return FP;
}
export const handY = () => HAND.y;
export function handGoal(y) { HAND.goal = clamp(y, -HAND_Y, HAND_Y); }

const TXT = {
  rest: { title: '\\mathrm{Campo\\ nullo}', why: '\\mathrm{cariche\\ opposte,\\ ferme\\ e\\ sovrapposte}' },
  born: { title: '\\mathrm{Nasce\\ il\\ campo}', color: 'E', why: 'a \\neq 0\\quad\\Rightarrow\\quad E_a \\propto \\dfrac{a\\sin\\theta}{R}' },
  self: { title: "\\mathrm{L'onda\\ va\\ avanti\\ da\\ sola}", color: 'B', why: '\\vec E\\ \\mathrm{che\\ varia\\ genera}\\ \\vec B,\\quad \\vec B\\ \\mathrm{che\\ varia\\ genera}\\ \\vec E' },
};
export function birthRegime(p, tAbs) {
  const m = birthMotion(p), t = birthTime(m, tAbs), now = performance.now() / 1000, old = reg?.key;
  let key;
  if (m.hand) { const since = t - Math.max(m.last, m.moved); key = since < 0.12 ? 'born' : since < 3.4 ? 'self' : 'rest'; }
  else if (m.period) key = t < m.start ? 'rest' : t < m.start + 1.5 * m.period ? 'born' : 'self';
  else key = t < m.start ? 'rest' : t < m.stop + 0.15 ? 'born' : 'self';
  // Con la mano un cambio vale solo se dura: niente lampeggi.
  if (!reg || reg.p !== p.birth || !m.hand) reg = { key, p: p.birth, cand: key, t0: now };
  else if (key === old) reg.cand = key;
  else if (key !== reg.cand) { reg.cand = key; reg.t0 = now; }
  else if (now - reg.t0 > (key === 'born' ? 0.04 : 0.3)) reg.key = key;
  return { key: 'birth-' + reg.key, ...TXT[reg.key] };
}

/* ---------------- Formule ---------------- */

export function birthFormulas(p, tAbs) {
  const m = birthMotion(p);
  m.at(birthTime(m, tAbs), q);
  const F = birthField(p.xp, tAbs, p);
  return [
    { h: 'E genera B, B genera E' },
    { key: true, tex: `\\oint ${C('E', '\\vec E')}\\cdot d\\vec l = -\\dfrac{d\\Phi_B}{dt}` },
    { key: true, tex: `\\oint ${C('B', '\\vec B')}\\cdot d\\vec l = \\mu_0\\varepsilon_0\\,\\dfrac{d\\Phi_E}{dt}` },
    { tex: `c = \\dfrac{1}{\\sqrt{\\mu_0\\varepsilon_0}}\\qquad ${C('vel', 'v')} = ${tn(Math.abs(q[1]), 2)}\\,c` },
    { h: 'Campo della carica accelerata' },
    { tex: `${C('E', 'E_a')} \\simeq \\dfrac{q\\,${C('acc', 'a')}\\sin\\theta}{4\\pi\\varepsilon_0\\,c^2R}\\qquad ${C('B', 'B')} = \\dfrac{${C('E', 'E_a')}}{c}` },
    { tex: `P = \\dfrac{q^2\\,${C('acc', 'a')}^2}{6\\pi\\varepsilon_0c^3}\\quad\\text{(Larmor, }v \\ll c)` },
    { h: `Alla sonda (x = ${tn(p.xp, 2).replace('{,}', ',')} m)` },
    { tex: `${C('E', 'E')} = ${tn(F.Emag, 0)}\\ \\mathrm{V/m}\\qquad ${C('B', 'B')} = ${tn(F.Bmag * 1e9, 0)}\\ \\mathrm{nT}` },
  ];
}
export const BIRTH_DERIVE = {
  title: 'Perché la piega è un\'onda',
  steps: [
    { tex: 'R = c\\,(t - t_0)', note: 'La carica, ferma, viene accelerata per un tempo Δt. La notizia è arrivata fino a R; il guscio è spesso c Δt' },
    { tex: `\\dfrac{${CT('E', 'E_a')}}{${CT('E', 'E_r')}} = \\dfrac{v\\,(t-t_0)\\sin\\theta}{c\\,\\Delta t}`, note: 'La linea è continua: nel guscio si sposta di lato di v (t − t₀) sin θ mentre avanza di c Δt' },
    { tex: `\\dfrac{${CT('E', 'E_a')}}{${CT('E', 'E_r')}} = \\dfrac{${CT('acc', 'a')}\\,R\\sin\\theta}{c^2}`, note: 'Con a = v / Δt e t − t₀ = R / c' },
    { tex: `${CT('E', 'E_r')} = \\dfrac{q}{4\\pi\\varepsilon_0R^2}`, note: 'La componente radiale della carica in moto resta quella di Coulomb, per il teorema di Gauss' },
    { tex: `${CT('E', 'E_a')} = \\dfrac{q\\,${CT('acc', 'a')}\\sin\\theta}{4\\pi\\varepsilon_0\\,c^2R}`, note: 'Un R si semplifica: il campo della piega cala come 1/R, quello di Coulomb come 1/R²' },
    { box: `${CT('E', 'E_a')} = \\dfrac{q\\,${CT('acc', 'a')}\\sin\\theta}{4\\pi\\varepsilon_0\\,c^2R}\\qquad ${CT('B', 'B')} = \\dfrac{${CT('E', 'E_a')}}{c}`, note: 'La carica opposta ferma annulla la parte di Coulomb: lontano resta solo la piega, cioè l\'onda. Vale per v ≪ c' },
  ],
};
