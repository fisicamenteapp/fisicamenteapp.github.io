// Buco nero nascosto di «Campo gravitazionale»: portata una massa al massimo e continuando a tirare il cursore, la massa cresce ancora ma il
// raggio del corpo resta fermo. Cresce la densità, e con lei r_s = 2GM/c²: è il cerchio che si allarga dentro il corpo. Quando arriva vicino
// alla superficie il corpo cede. Qui stanno la regia e il disegno; la luce è in js/core/blackhole.js.
// Soglia: un corpo fermo di densità uniforme non si regge sotto R = 9/8 r_s (limite di Buchdahl). Con G = 1, c = 40 m/s e R = 0,705 m cade a
// circa 501 kg, a cinque sesti della corsa in più.
import { clamp, tn } from '../core/math.js';
import { tex } from '../core/manim.js';
import { planet } from '../core/grav.js';
import { rate } from '../core/anim.js';
import { redshift, dimmed, lensSky, shadow, lensDisc, accretion, photonPath, B_C } from '../core/blackhole.js';

export const C_SCENE = 40, M_MAX = 200;
export const rsOf = m => 2 * m / C_SCENE ** 2;
// Raggio disegnato: cresce con la massa per distinguere i corpi a occhio, ma si ferma al massimo del cursore.
export const bodyRad = m => 0.12 + 0.1 * Math.cbrt(Math.min(m, M_MAX));
export const M_CRIT = bodyRad(M_MAX) * 8 / 9 * C_SCENE ** 2 / 2;
const M_PULL = 560, M_TOP = 650;                 // massa a fine corsa; massimo a cui può arrivare il buco nero continuando a tirare
const FALL = 2, FORM = 2.6, BACK = 0.9;          // s: crollo visto da fuori, nascita del disco, ritorno
const TREMBLE = [[31, 0.5], [47, 0.3], [71, 0.2]];
const sm = t => rate.smooth(clamp(t, 0, 1));

const H = { i: 0, q: 0, m: 0, phase: 'off', t: 0, clock: 0, form: 0, seen: false, pose: null, done: null, api: null, p: null, link: null };
export const _hole = H;                          // per le prove: hold ferma l'istante
const off = () => Object.assign(H, { i: 0, q: 0, m: 0, phase: 'off', t: 0, form: 0, seen: false, pose: null, done: null });
const gone = () => H.phase === 'hole' || H.phase === 'fall';

// Opzione `over` del parametro mᵢ: una sola massa alla volta. Dopo il collasso si può continuare a tirare: l'orizzonte cresce con la massa.
export const over = i => ({
  on: () => H.phase === 'off' || (H.i === i && H.phase !== 'back'),
  hold: () => gone() && H.i === i,
  pull(q, done) {
    if (q > 0 && H.phase === 'off') { H.phase = 'pull'; H.i = i; H.m = M_MAX; }
    if (H.i !== i) return;
    H.q = q; H.done = done ?? null;
    if (gone()) { done?.(); if (!q) H.api?.fit(); }
  },
});

// Inquadratura da cinema: il solo buco nero, finché non parte il moto; allora la scena si allarga e torna la massa di prova.
export const cinema = p => !!holeOf(p) && !!p.show3d && !!p.showDisc && !H.seen;
// Quale massa è collassata (0 = nessuna): lo dice solo la compattezza, anche se il valore si scrive a mano.
export const pulling = () => (H.phase === 'pull' && H.pose ? H.i : 0);
export const holeOf = p => (p.m1 >= M_CRIT ? 1 : p.m2 >= M_CRIT ? 2 : p.m3 >= M_CRIT ? 3 : 0);
export function mountHole(api) {
  off(); H.api = api; H.fresh = true;
  const el = H.link = document.createElement('div');
  el.className = 'scene-links hidden';
  const add = (html, run) => { const b = document.createElement('button'); b.type = 'button'; b.innerHTML = html; b.onclick = run; el.append(b); return b; };
  H.orbitBtn = add('Metti la prova in orbita', () => {
    const p = H.p, i = holeOf(p); if (!i) return;
    // Orbita circolare attorno al buco nero, fuori dal disco di materia.
    const X = p['x' + i], Y = p['y' + i], dx = p.px - X, dy = p.py - Y, r = Math.hypot(dx, dy) || 1, R = 8;
    p.px = X + dx / r * R; p.py = Y + dy / r * R; p.v0 = Math.sqrt(p['m' + i] / R); p.phi = Math.round((Math.atan2(dy, dx) + Math.PI / 2) * 180 / Math.PI);
    if (p.phi > 180) p.phi -= 360;
    api.reset(); api.refresh(); H.seen = false; api.play();
  });
  H.starsBtn = add('Vita delle stelle <span aria-hidden="true">›</span>', () => api.open('stars'));
  document.body.append(el);
}
export function unmountHole() { H.link?.remove(); H.link = null; off(); }

// Da chiamare a ogni fotogramma prima di disegnare. Restituisce lo stato da mostrare, o null se tutto è normale.
export function holeFrame(p, { dt = 0, still = false, snap = false }) {
  if (snap) { const i = holeOf(p); return i ? look(p, i, { fall: 1 }) : null; }
  if (H.hold) dt = 0;
  if (H.fresh) { H.fresh = false; if (holeOf(p) || p.bhWas) { for (const k of ['m1', 'm2', 'm3']) if (p[k] >= M_CRIT) p[k] = M_MAX; regain(p); H.api?.refresh(); H.api?.fit(); } }   // si riapre sempre sul corpo normale
  H.p = p; H.clock += dt;
  const key = 'm' + H.i;
  if (H.phase === 'pull') {
    if (Math.abs(p[key] - H.m) > 1 && p[key] <= M_MAX) off();                          // il cursore è tornato indietro, o un altro caso
    else {
      const to = M_MAX + (M_PULL - M_MAX) * H.q;
      H.m += (to - H.m) * (1 - Math.exp(-dt / (H.q ? 0.32 : 0.14)));
      if (!H.q && H.pose && H.m < 330) { H.api.cam.flyTo(H.pose); H.pose = null; H.m = Math.min(H.m, 234); }
      if (!H.q && H.m < M_MAX + 0.4) { p[key] = M_MAX; H.api?.refresh(); off(); } else { p[key] = H.m; H.api?.sync(); H.api?.touch(); }
    }
  } else if (gone() && H.q > 0 && holeOf(p) === H.i && p[key] < M_TOP) { p[key] = Math.min(M_TOP, p[key] + 32 * H.q * dt); H.api?.sync(); H.api?.touch(); }
  // Quando la massa comincia a crescere davvero la camera si avvicina al corpo; se si lascia la presa torna dov'era.
  if (H.phase === 'pull' && !H.pose && H.m > 235 && !still) { const c = H.api.cam; H.pose = { scale: c.scale, cx: c.cx, cy: c.cy }; H.api.fit(); }
  const i = holeOf(p);
  if (i && !gone()) {
    H.i = i; H.phase = still ? 'hole' : 'fall'; H.t = 0;
    if (still) settle(p); H.done?.(); H.done = null; H.api?.refresh(); H.api?.fit();
  } else if (!i && gone()) { H.phase = 'back'; H.t = 0; H.q = 0; regain(p); H.api?.fit(); H.api?.refresh(); }   // massa riportata giù: il corpo ritorna
  if (H.phase === 'fall') { H.t += dt / FALL; if (H.t >= 1) H.phase = 'hole'; if (H.t >= 1 || still) settle(p); }
  else if (H.phase === 'back') { H.t += dt / BACK; if (H.t >= 1 || still) off(); }
  if (H.phase === 'fall' ? H.t > 0.45 : H.phase === 'hole') H.form = still ? 1 : Math.min(1, H.form + dt / FORM);
  if (H.phase === 'hole' && !H.seen && H.api?.running) { H.seen = true; H.api.fit(); }
  syncLink(p);
  if (H.phase === 'off') return null;
  if (H.phase === 'back') { const w = 1 - sm(H.t); return look(p, H.i, { m: M_MAX + (M_CRIT - M_MAX) * w, sky: w, back: true }); }
  return look(p, H.i, { fall: H.phase === 'hole' ? 1 : H.phase === 'fall' ? H.t : 0, live: !still });
}
// A crollo finito vettori ed equipotenziali si spengono per lasciare il cielo; bhWas ricorda com'erano, anche se si chiude l'app.
function settle(p) { if (p.bhWas) return; p.bhWas = 4 + (p.showVec ? 1 : 0) + (p.showEquip ? 2 : 0); p.showVec = p.showEquip = false; H.api?.refresh(); }
function regain(p) { if (!p.bhWas) return; if (p.bhWas & 1) p.showVec = true; if (p.bhWas & 2) p.showEquip = true; p.bhWas = 0; }
function syncLink(p) {
  const on = H.phase === 'hole' && !document.body.classList.contains('deriving') && !document.body.classList.contains('clean-capture');
  H.link?.classList.toggle('hidden', !on);
  if (on) { H.starsBtn.hidden = !H.api.has('stars'); H.orbitBtn.hidden = !!H.api.running; }
}

// Tutto ciò che si vede, da due numeri: la massa e fall = avanzamento del crollo (0 prima, 1 buco nero).
function look(p, i, { m = p['m' + i], fall = 0, sky = null, live = false, back = false }) {
  const rs = rsOf(m), R = bodyRad(m), u = clamp((m - M_MAX) / (M_CRIT - M_MAX), 0, 1);
  // Luce che parte dalla superficie: arriva più rossa e più debole, di √(1 − r_s/R), rispetto al corpo normale.
  const z = redshift(Math.max(1.0001, R / rs)) / redshift(R / rsOf(M_MAX));
  const shake = live && !fall ? 0.02 * sm((u - 0.72) / 0.28) : 0, s = TREMBLE.map(([w, k], j) => k * Math.sin(w * H.clock + j));   // solo quando sta per cedere
  const spread = sm((fall - 0.12) / 0.42);
  return {
    i, m, rs, R, size: R - (R - rs) * sm(fall / 0.14), u, fall, back,
    x: p['x' + i] + shake * s[1], y: p['y' + i] + shake * s[2],
    clock: H.clock, form: back ? 0 : fall >= 1 && !live ? 1 : H.form, light: fall ? sm(1 - fall / 0.2) : 1, shade: fall ? z * (1 - fall) : z,
    mark: fall ? 1 : sm(u / 0.10),                // il cerchio di raggio r_s nasce al centro
    sky: sky ?? sm(u * 1.3), ring: sm((fall - 0.42) / 0.4), disc: sm(fall / 0.12),
    // Il nero parte dall'orizzonte e si allarga fino all'ombra: i raggi che passano entro 2,6 r_s cadono dentro.
    dark: rs * (1 / B_C + (1 - 1 / B_C) * spread),
    // La griglia si tende con la massa e nel crollo cade tutta.
    tau: 0.13 * sm(u * 1.5) + (fall > 0 ? 1.3 * fall : 0), plane: (back ? 1 : sm(u * 2.5)) * (1 - sm((fall - 0.62) / 0.38)),
    calm: (1 - 0.5 * sm(u)) * (fall && live && fall < 1 ? 1 - sm((fall - 0.55) / 0.45) : 1),
  };
}

/* ---------------- Disegno ---------------- */

// Cielo dietro la scena: mentre la massa cresce le stelle si spostano già, perché fuori dal corpo conta solo la massa.
export function drawSky(P, V, h, disc = false) {
  const { cam } = P, pad = cam.padFn?.() ?? { left: 24, bottom: 124 }, b = cam.h - pad.bottom, text = h.fall ? [[pad.left, b - 146, pad.left + 312, b + 14]] : [];
  lensSky(P, V, { c: [h.x, h.y, 0], rs: h.rs, alpha: h.sky, quiet: text, disc });
}

// Quadretti del piano come particelle lasciate da ferme nel campo di tutte le masse per un tempo tau (la stessa fisica della griglia 3D).
export function drawFallingPlane(P, M, h, field, all) {
  if (h.plane < 0.01) return;
  const { ctx, cam } = P, { x0, y0, x1, y1 } = cam.bounds(), step = 1, sub = 0.2, eat = all.map(q => [q.x, q.y, q.i === h.i ? h.fall ? h.rs : 0.6 * h.size : 0.6 * q.r]);
  const drop = (x, y) => {
    let vx = 0, vy = 0, t = h.tau, g = field(x, y);
    for (let n = 0; n < 30 && t > 1e-6; n++) {
      const near = Math.min(...eat.map(q => Math.hypot(x - q[0], y - q[1]) / q[2]));
      if (near < 1) return null;
      const d = near * eat[0][2], dt = Math.min(t, 0.22 * Math.min(Math.sqrt(d / Math.max(1e-6, Math.hypot(g.gx, g.gy))), d / Math.max(1e-6, Math.hypot(vx, vy))));
      vx += g.gx * dt / 2; vy += g.gy * dt / 2; x += vx * dt; y += vy * dt; g = field(x, y); vx += g.gx * dt / 2; vy += g.gy * dt / 2; t -= dt;
    }
    return t > 1e-6 ? null : P.S(x, y);
  };
  ctx.save(); ctx.strokeStyle = M.plane; ctx.lineWidth = 1.5; ctx.globalAlpha = (M.dark ? 0.72 : 0.5) * h.plane; ctx.lineJoin = 'round'; ctx.beginPath();
  const run = (n, at) => { let pen = false; for (let j = 0; j <= n; j++) { const q = drop(...at(j)); if (!q) { pen = false; continue; } pen ? ctx.lineTo(...q) : ctx.moveTo(...q); pen = true; } };
  const X0 = Math.floor(x0) - 1, X1 = Math.ceil(x1) + 1, Y0 = Math.floor(y0) - 1, Y1 = Math.ceil(y1) + 1;
  for (let x = X0; x <= X1; x += step) run((Y1 - Y0) / sub, j => [x, Y0 + j * sub]);
  for (let y = Y0; y <= Y1; y += step) run((X1 - X0) / sub, j => [X0 + j * sub, y]);
  ctx.stroke(); ctx.restore();
}

// Il corpo (2D): stesso raggio, sempre più rosso e più scuro; poi il nero.
export function drawBody(P, M, h, color, alpha = 1) {
  if (h.light > 0.01) planet(P, h.x, h.y, h.size * P.cam.scale, bodyColor(M, h, color), { alpha: alpha * h.light });
  if (h.fall) shadow(P, h.V, { c: [h.x, h.y, 0], rs: h.dark, disc: h.disc, ring: h.ring, alpha });
  drawRs(P, M, h, alpha);
}
// Il raggio di Schwarzschild, in vista per tutto il tempo: è lui che cresce con la massa e raggiunge la superficie.
export function drawRs(P, M, h, alpha = 1, V = null) {
  const { ctx } = P, [x, y] = V ? V.S(P, h.x, h.y, 0) : P.S(h.x, h.y), r = h.rs * h.mark * P.cam.scale, col = h.fall > 0.1 ? '#b592dc' : V && !M.dark ? '#ecdcfb' : M.vec.tension;   // tinta chiara sul disco nero e, su carta, sulla pallina 3D piena e scura
  if (r < 0.6 || alpha < 0.01) return;
  ctx.save(); ctx.globalAlpha = alpha; ctx.strokeStyle = col; ctx.lineWidth = 2; if (h.fall > 0.12) ctx.setLineDash([5, 5]);
  ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.stroke(); ctx.setLineDash([]);
  ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + r * 0.707, y - r * 0.707); ctx.stroke(); ctx.restore();
  if (r > 16) tex(P, x - Math.min(r * 0.42, 22), y + Math.min(r * 0.36, 18), 'r_s', { size: Math.min(17, 8 + r * 0.28), color: col, alpha });
}
export const bodyColor = (M, h, color) => dimmed(M.body[color], h.shade, M);

// Raggi di luce veri nel piano della scena: un fascio parallelo che arriva da sinistra. Quelli sotto 2,6 r_s cadono dentro.
let beams = null;
export function drawRays(P, M, h, alpha) {
  if (alpha < 0.01) return;
  beams ??= [-13, -10, -8, -6.4, -5.2, -4.2, -3.4, -2.75, -2.2, -1.1, 0.001, 1.1, 2.2, 2.62, 3, 3.8, 4.7, 5.8, 7.2, 9, 11.5].map(b => ({ b, pts: photonPath(b, 60, 0.012) }));
  const { ctx } = P; ctx.save(); ctx.lineWidth = 1.4; ctx.strokeStyle = M.vec.friction; ctx.lineJoin = 'round';
  for (const { b, pts } of beams) {
    ctx.globalAlpha = alpha * (Math.abs(b) < B_C ? 0.55 : 0.85); ctx.beginPath();
    pts.forEach(([x, y], i) => { const q = P.S(h.x + x * h.rs, h.y + y * h.rs); i ? ctx.lineTo(...q) : ctx.moveTo(...q); });
    ctx.stroke();
  }
  ctx.restore();
}

// Con la massa di prova in moto si nota l'altra metà della storia: da fuori non è cambiato niente.
export const holeRegime = (p, i, s, ink) => (s.t > 1 && !s.hit && Math.hypot(s.x - p['x' + i], s.y - p['y' + i]) > 3 ? {
  key: 'far', color: null, title: '\\text{Fuori conta solo la massa}', up: 40, why: '\\text{un corpo normale con questa massa darebbe la stessa orbita}',
} : {
  key: 'hole', color: null, title: '\\text{Nemmeno la luce esce}', up: 40,
  why: `\\color{${ink}}{r_s}=\\frac{2GM}{c^2}=${tn(rsOf(p['m' + i]), 2)}\\ \\mathrm{m}\\quad\\text{con }c=${C_SCENE}\\ \\mathrm{m/s}`,
});
export { lensDisc, accretion, shadow };
