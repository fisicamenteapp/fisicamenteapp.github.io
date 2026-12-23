// Buco nero nascosto di «Campo gravitazionale»: portata una massa al massimo e continuando a tirare il cursore, il corpo si comprime e,
// oltre la soglia, collassa. Qui stanno la regia (sforzo, contrazione, crollo, ritorno) e il disegno; la luce è in js/core/blackhole.js.
// Fisica: la massa non cambia, cambia il raggio. Con G = 1 la scena usa c = 50 m/s, quindi 200 kg hanno r_s = 2GM/c² = 0,16 m.
// Sotto 9/8 di r_s nessuna pressione può più sostenere un corpo (limite di Buchdahl): è lì che scatta il crollo.
import { clamp, tn } from '../core/math.js';
import { mixHex, isAxesShown } from '../core/manim.js';
import { planet } from '../core/grav.js';
import { rate } from '../core/anim.js';
import { looks, redshift, dimmed, lensSky, shadow, shadowPx, lensDisc, accretion, photonPath, B_C } from '../core/blackhole.js';

export const C_SCENE = 50, M_MAX = 200;
export const rsOf = m => 2 * m / C_SCENE ** 2;
const EDGE = 9 / 8;                              // in unità di r_s
const FALL = 2, FORM = 2.6, BACK = 0.9;                    // s: crollo visto da fuori, ritorno
const TREMBLE = [[31, 0.5], [47, 0.3], [71, 0.2]];
const sm = t => rate.smooth(clamp(t, 0, 1));

const H = { i: 0, q: 0, u: 0, phase: 'off', t: 0, clock: 0, form: 0, seen: false, done: null, api: null, p: null, link: null };
export const _hole = H;                          // per le prove: hold ferma l'istante
const off = () => Object.assign(H, { i: 0, q: 0, u: 0, phase: 'off', t: 0, form: 0, seen: false, done: null });

// Opzione `over` del parametro mᵢ: una sola massa alla volta può collassare.
export const over = i => ({
  on: () => H.phase === 'off' || (H.phase === 'pull' && H.i === i),
  pull(q, done) {
    if (q > 0 && H.phase === 'off') { H.phase = 'pull'; H.i = i; H.u = 0; }
    if (H.phase === 'pull' && H.i === i) { H.q = q; H.done = done ?? null; }
  },
});

// Inquadratura da cinema: il solo buco nero, finché non parte il moto; allora la scena si allarga e torna la massa di prova.
export const cinema = p => !!holeOf(p) && !!p.show3d && !!p.showDisc && !H.seen;
export const holeOf = p => (p.bh && p['m' + p.bh] >= M_MAX ? p.bh : 0);
export function mountHole(api) {
  off(); H.api = api; H.fresh = true;
  const el = H.link = document.createElement('div');
  el.className = 'scene-links hidden';
  const add = (html, run) => { const b = document.createElement('button'); b.type = 'button'; b.innerHTML = html; b.onclick = run; el.append(b); return b; };
  H.orbitBtn = add('Metti la prova in orbita', () => {
    const p = H.p, i = holeOf(p); if (!i) return;
    // Orbita circolare attorno al buco nero, alla distanza che la massa di prova ha già (non meno di 2 m).
    const X = p['x' + i], Y = p['y' + i], dx = p.px - X, dy = p.py - Y, r = Math.hypot(dx, dy) || 1, R = clamp(r, 2.3, 3);
    p.px = X + dx / r * R; p.py = Y + dy / r * R; p.v0 = Math.sqrt(p['m' + i] / R); p.phi = Math.round((Math.atan2(dy, dx) + Math.PI / 2) * 180 / Math.PI);
    if (p.phi > 180) p.phi -= 360;
    api.reset(); api.refresh(); H.seen = false; api.play();
  });
  H.starsBtn = add('Vita delle stelle <span aria-hidden="true">›</span>', () => api.open('stars'));
  document.body.append(el);
}
export function unmountHole() { H.link?.remove(); H.link = null; off(); }

// Da chiamare a ogni fotogramma prima di disegnare. Restituisce lo stato da mostrare, o null se tutto è normale.
export function holeFrame(p, { dt = 0, still = false, snap = false, rad }) {
  if (snap) { const i = holeOf(p); return i ? look(p, i, { u: 1, fall: 1 }) : null; }
  if (H.hold) dt = 0;
  if (H.fresh) { H.fresh = false; if (p.bh || p.bhWas) { p.bh = 0; regain(p); H.api?.refresh(); H.api?.fit(); } }   // si riapre sempre sul corpo normale
  H.p = p; H.clock += dt;
  if (p.bh && !holeOf(p)) {                       // massa riportata sotto il massimo, o un altro caso: il corpo ritorna
    p.bh = 0; if (H.phase === 'hole' || H.phase === 'fall') { H.phase = 'back'; H.t = 0; regain(p); H.api?.fit(); H.api?.refresh(); }
  }
  if (!p.bh && (H.phase === 'hole' || H.phase === 'fall')) { H.phase = 'back'; H.t = 0; regain(p); H.api?.fit(); H.api?.refresh(); }
  if (p.bh && H.phase !== 'hole' && H.phase !== 'fall') { H.i = p.bh; H.phase = 'hole'; }
  if (H.phase === 'pull') {
    H.u += (H.q - H.u) * (1 - Math.exp(-dt / (H.q ? 0.2 : 0.11)));
    if (H.q >= 1 && H.u > 0.965) {
      H.phase = still ? 'hole' : 'fall'; H.t = 0; H.u = 1; p.bh = H.i;
      if (still) settle(p); H.done?.(); H.done = null; H.api?.refresh(); H.api?.fit();
    } else if (!H.q && H.u < 0.004) off();
  } else if (H.phase === 'fall') { H.t += dt / FALL; if (H.t >= 1) H.phase = 'hole'; if (H.t >= 1 || still) settle(p); }
  else if (H.phase === 'back') { H.t += dt / BACK; if (H.t >= 1 || still) off(); }
  if (H.phase === 'fall' ? H.t > 0.45 : H.phase === 'hole') H.form = still ? 1 : Math.min(1, H.form + dt / FORM);
  if (H.phase === 'hole' && !H.seen && H.api?.running) { H.seen = true; H.api.fit(); }
  syncLink(p);
  if (H.phase === 'off') return null;
  if (H.phase === 'back') { const w = 1 - sm(H.t); return look(p, H.i, { u: w, fall: 0, sky: w, back: true }, rad); }
  return look(p, H.i, { u: H.u, fall: H.phase === 'hole' ? 1 : H.phase === 'fall' ? H.t : 0, live: !still, t: H.t }, rad);
}
// A crollo finito vettori ed equipotenziali si spengono per lasciare il cielo; bhWas ricorda com'erano, anche se si chiude l'app.
function settle(p) { if (p.bhWas) return; p.bhWas = 4 + (p.showVec ? 1 : 0) + (p.showEquip ? 2 : 0); p.showVec = p.showEquip = false; H.api?.refresh(); }
function regain(p) { if (!p.bhWas) return; if (p.bhWas & 1) p.showVec = true; if (p.bhWas & 2) p.showEquip = true; p.bhWas = 0; }
function syncLink(p) {
  const on = H.phase === 'hole' && !document.body.classList.contains('deriving') && !document.body.classList.contains('clean-capture');
  H.link?.classList.toggle('hidden', !on);
  if (on) { H.starsBtn.hidden = !H.api.has('stars'); H.orbitBtn.hidden = !!H.api.running; }
}

// Tutto ciò che si vede, da due numeri: u = compressione (0 corpo normale, 1 al limite) e fall = avanzamento del crollo.
function look(p, i, { u, fall, sky = null, live = false, back = false }, rad = m => 0.12 + 0.1 * Math.cbrt(m)) {
  const m = p['m' + i], rs = rsOf(m), R0 = rad(m) / rs, e = u * u * (3 - 2 * u);
  // Crollo visto da lontano: la superficie si avvicina a r_s sempre più piano, R − r_s ∝ e^(−t).
  const R = fall > 0 ? 1 + (EDGE - 1) * Math.exp(-7 * fall) : R0 + (EDGE - R0) * e;
  const z = redshift(R), size = Math.min(R0, looks(R)) * rs;
  const a = live && !fall ? 0.022 * u * u * rad(m) / 0.7 : 0, s = TREMBLE.map(([w, k], j) => k * Math.sin(w * H.clock + j));
  return {
    i, rs, R: R * rs, size: size * (1 + 1.1 * a * s[0]), u, fall, back,
    x: p['x' + i] + a * s[1], y: p['y' + i] + a * s[2],
    clock: H.clock, form: back ? 0 : fall >= 1 && !live ? 1 : H.form, light: fall ? sm(1 - fall * 1.5) : 1, z, shade: fall ? z * (1 - fall) : z / redshift(R0),
    sky: sky ?? sm(u * 1.15), ring: sm((fall - 0.35) / 0.5), disc: sm(fall * 2.2),
    // La griglia si tende con lo sforzo e nel crollo cade tutta.
    tau: 0.16 * u + (fall > 0 ? 1.35 * fall * FALL * 0.62 : 0), plane: (back ? 1 : sm(u * 2.5)) * (1 - sm((fall - 0.62) / 0.38)),
    calm: (1 - 0.5 * sm(u)) * (fall && live ? 1 - sm((fall - 0.55) / 0.45) * (fall < 1 ? 1 : 0) : 1),
  };
}

/* ---------------- Disegno ---------------- */

// Cielo dietro la scena: durante la compressione le stelle appaiono già deviate, perché fuori dal corpo conta solo la massa.
export function drawSky(P, V, h, disc = false) {
  const { cam } = P, pad = cam.padFn?.() ?? { left: 24, bottom: 124 }, b = cam.h - pad.bottom, text = h.fall ? [[pad.left, b - 122, pad.left + 312, b - 40]] : [];
  lensSky(P, V, { c: [h.x, h.y, 0], rs: h.rs, alpha: h.sky, quiet: text, disc });
}

// Quadretti del piano come particelle lasciate da ferme nel campo di tutte le masse per un tempo tau (la stessa fisica della griglia 3D).
export function drawFallingPlane(P, M, h, field, all) {
  if (h.plane < 0.01) return;
  const { ctx, cam } = P, { x0, y0, x1, y1 } = cam.bounds(), step = 1, sub = 0.2, eat = all.map(q => [q.x, q.y, q.i === h.i ? Math.max(h.rs, 0.5 * h.size) : 0.6 * q.r]);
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

// Il corpo che si comprime (2D): stesso disco di sempre, sempre più rosso e più scuro.
export function drawBody(P, M, h, color, alpha = 1) {
  const base = M.body[color], col = dimmed(base, h.shade, M);
  if (h.disc > 0 || h.fall) shadow(P, h.V, { c: [h.x, h.y, 0], rs: h.rs, disc: h.disc, ring: h.ring, alpha });
  if (h.light > 0.01) planet(P, h.x, h.y, h.size * P.cam.scale, col, { alpha: alpha * h.light * (h.disc ? 1 - 0.4 * h.disc : 1) });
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
export const holeRegime = (p, i, s) => (s.t > 1 && !s.hit && Math.hypot(s.x - p['x' + i], s.y - p['y' + i]) > 1.5 ? {
  key: 'far', color: null, title: '\\text{Fuori conta solo la massa}', up: 40, why: `\\text{stessa }g\\text{ e stessa orbita di prima del collasso}`,
} : {
  key: 'hole', color: null, title: '\\text{Nemmeno la luce esce}', up: 40,
  why: `r_s=\\frac{2GM}{c^2}=${tn(rsOf(p['m' + i]), 2)}\\ \\mathrm{m}\\quad\\text{con }c=${C_SCENE}\\ \\mathrm{m/s}`,
});
export { lensDisc, accretion, shadow, shadowPx, isAxesShown, mixHex };
