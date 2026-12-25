// Bozza A, «Il cubo». Un solo congegno: un'asse incernierata con una molla alla base, su un banco, e accanto una vasca.
// Scorrendo l'asse si abbassa (piano inclinato → molla), poi il cubo lascia la molla, supera il bordo e cade nell'acqua.
// Unità della scena: 10 cm. Il tempo è rallentato di √10, così nella scena g vale 9,81 unità/s² e tutte le grandezze scritte sono quelle vere (SI).
import { Camera } from '../js/core/camera.js';
import { Painter } from '../js/core/render.js';
import { View3D } from '../js/core/view3d.js';
import { tex } from '../js/core/manim.js';
import { degTeX } from '../js/core/annot.js';
import * as m3 from '../js/core/manim3d.js';
import { solidScene } from '../js/core/solid3d.js';
import { fluidTank, liquid } from '../js/core/fluid3d.js';
import { FORMULE, INDICE } from './landing-a-dati.js';
import { calm, clamp, mix, smooth, it, appUrl, themeButton } from './landing-comune.js';

const $ = id => document.getElementById(id), DEG = Math.PI / 180, root = document.documentElement;

/* ---------- Pagina ---------- */
$('f1').innerHTML = FORMULE.plane; $('f2').innerHTML = FORMULE.spring; $('f3').innerHTML = FORMULE.water;
$('list').innerHTML = INDICE.map(a => `<section class="area"><h3>${a.title}</h3><ul>${a.items.map(([id, t]) => `<li><a href="${appUrl(id)}">${t}</a></li>`).join('')}</ul></section>`).join('');
for (const b of document.querySelectorAll('.beat')) b.style.setProperty('--at', b.dataset.at);
themeButton($('theme'), () => { still(); wake(); });

/* ---------- Congegno e fisica ---------- */
const G = 9.81, A = 0.9;                                  // gravità; spigolo del cubo
const RHO = 600, M = RHO * (A / 10) ** 3, K = 80;         // legno, massa (kg), costante della molla (N/m)
const W2 = K / M / 10;                                    // k/m nel tempo rallentato
const H = 3.05, TH = 0.17, L = 7, S0 = 2.3, RISE = 3;     // banco, spessore e lunghezza dell'asse, molla a riposo, salita oltre la molla
const TX = L + 2.05, TW = 2.7, TD = 2.3, TB = 0.14, TT = 0.05, TLEV = 1.95, THH = 2.55;   // vasca
const sim = {
  alpha: 21, s: S0 + RISE, v: 0,           // piano
  x: 0.9, xv: 0,                           // molla (x dall'equilibrio)
  sub: 0.06, yv: 0, wave: 0, t: 0,         // acqua: parte immersa
};
const SUB = A * RHO / 1000;                               // immersione all'equilibrio
function step(dt, w) {
  const h = 1 / 480; sim.t += dt;
  for (let left = dt; left > 0; left -= h) {
    const d = Math.min(h, left);
    if (w[0] > 0 && held !== 'gAngle') {
      const g = G * Math.sin(sim.alpha * DEG), top = S0 + RISE;
      // Cambiando pendenza a cubo in moto cambia l'energia: quando lascia la molla riparte con quella che lo riporta a RISE.
      const was = sim.s; sim.v += (-g + (sim.s < S0 ? W2 * (S0 - sim.s) : 0)) * d; sim.s += sim.v * d;
      if (was < S0 && sim.s >= S0) sim.v = Math.sqrt(2 * g * (top - sim.s));
    }
    if (w[1] > 0 && held !== 'gPull') { sim.xv -= W2 * sim.x * d; sim.x += sim.xv * d; }
    if (w[2] > 0 && held !== 'gPush') {
      const a = G * (1 - Math.max(0, sim.sub) / SUB), slow = Math.abs(sim.sub - SUB) + Math.abs(sim.yv) / 4 > 0.022 ? 0.95 : 0;   // un filo di moto resta, come in acqua vera
      sim.yv += (a - slow * sim.yv) * d / 1.25; sim.sub = clamp(sim.sub + sim.yv * d, -0.4, 1.5);
    }
  }
  sim.wave = mix(sim.wave, clamp(Math.abs(sim.yv) * 0.55, 0, 1), 1 - Math.exp(-dt * 2.2));
}

/* ---------- Posa: tutto dipende da p ∈ [0, 3] (posizione nella pagina) e dallo stato della fisica ---------- */
const level = sub => TB + TLEV + clamp(sub, 0, A) * A * A / (TW * TD);
function pose(p) {
  const down = smooth((p - 1.08) / 0.8), a = sim.alpha * DEG * (1 - down), go = clamp((p - 2.08) / 0.84, 0, 1);
  // Lungo l'asse: ascissa della faccia vicina alla molla.
  let s = mix(sim.s, S0 + sim.x, smooth((p - 1.12) / 0.7)), rest = mix(Math.min(sim.s, S0), S0 + sim.x, smooth((p - 1.12) / 0.7));
  let end = Math.min(s, mix(S0, Math.max(S0, s), smooth((p - 1.35) / 0.45))); end = Math.min(end, Math.max(rest, end));
  const n = [-Math.sin(a), Math.cos(a)], d = [Math.cos(a), Math.sin(a)], O = [0, H + TH / 2];
  const on = q => [O[0] + d[0] * (q + A / 2) + n[0] * (TH / 2 + A / 2), O[1] + d[1] * (q + A / 2) + n[1] * (TH / 2 + A / 2)];
  let c = on(s), sub = sim.sub, lev = level(0), wave = 0, wet = false;
  if (go > 0) {
    const free = smooth(go / 0.16); end = mix(end, S0, free);
    const y0 = H + TH + A / 2, xE = L, vx = 4.05, tF = 0.5;      // il cubo cade quando il suo centro supera il bordo
    const T0 = (xE - (S0 + A / 2)) / vx, T = T0 + tF + 0.75, t = go * T, wy = level(0) + A / 2;   // tempi della corsa, della caduta, dell'affondo
    if (t <= T0) c = [mix(on(s)[0], S0 + A / 2 + vx * t, free), y0];
    else {
      const f = t - T0, tHit = Math.sqrt(2 * (y0 - wy) / G), x = Math.min(TX, xE + vx * f), vy = G * tHit;
      let y = f < tHit ? y0 - G * f * f / 2 : wy - SUB + SUB * Math.exp(-2.1 * (f - tHit)) * Math.cos(4.2 * (f - tHit)) - (vy / 4.2 - 0.05) * Math.exp(-2.1 * (f - tHit)) * Math.sin(4.2 * (f - tHit)) * 0.75;
      const live = smooth((go - 0.8) / 0.2); sub = Math.max(0, level(0) + A / 2 - y);
      const yl = level(sim.sub) - sim.sub + A / 2; y = mix(y, yl, live); sub = mix(sub, sim.sub, live);
      c = [f < 2.05 / vx ? x : TX, y]; wet = f >= tHit; lev = wet ? level(sub) : lev; wave = wet ? Math.max(sim.wave * live, Math.exp(-2.5 * (f - tHit)) * (1 - live)) : 0;
      if (wet) c[1] = Math.max(c[1], lev - sub + A / 2);
    }
  }
  return { a, s, end, d, n, O, c, sub, lev, wave, wet, down, go };
}
const boxes = q => [
  { c: [L / 2 - 0.2, H - 0.11, 0], s: [L + 0.7, 0.22, 2.3], color: 'solid' },                                   // tavolo: ripiano e due fianchi
  { c: [0.1, (H - 0.22) / 2, 0], s: [0.2, H - 0.22, 2.0], color: 'solid' }, { c: [L - 0.5, (H - 0.22) / 2, 0], s: [0.2, H - 0.22, 2.0], color: 'solid' },
  { c: [q.O[0] + q.d[0] * (L / 2 - 0.15), q.O[1] + q.d[1] * (L / 2 - 0.15), 0], s: [L + 0.3, TH, 1.7], ang: q.a, color: 'steel' },
  { c: [q.O[0] - q.d[0] * 0.17 + q.n[0] * 0.62, q.O[1] - q.d[1] * 0.17 + q.n[1] * 0.62, 0], s: [0.2, 1.24, 1.7], ang: q.a, color: 'steel' },
  { c: [...q.c, 0], s: [A, A, A], ang: q.go > 0 ? 0 : q.a, color: root.dataset.theme === 'dark' ? '#c08d57' : '#c2935c', mat: 'wood' },
  { c: [TX, TB / 2, 0], s: [TW + 2 * TT + 0.1, TB, TD + 2 * TT + 0.1], color: 'solid' },
];
function solids(q, tank) {
  const e = [q.O[0] + q.d[0] * q.end + q.n[0] * (TH / 2 + A / 2), q.O[1] + q.d[1] * q.end + q.n[1] * (TH / 2 + A / 2)], b = [q.O[0] + q.n[0] * (TH / 2 + A / 2) - q.d[0] * 0.07, q.O[1] + q.n[1] * (TH / 2 + A / 2) - q.d[1] * 0.07];
  const top = L * 0.86, P = [q.O[0] + q.d[0] * top - q.n[0] * TH / 2, q.O[1] + q.d[1] * top - q.n[1] * TH / 2], up = P[1] - H > 0.12, bars = [-0.62, 0.62].map(z => ({ a: [P[0], up ? H : H - 0.15, z], b: [P[0], up ? P[1] : H - 0.08, z], r: 0.055, color: 'steel' }));   // ad asse abbassata i puntelli rientrano nel ripiano
  // Le forme sono sempre le stesse, anche quando non si vedono: se il loro numero cambiasse, lo shader si ricompilerebbe a metà del moto.
  const bs = boxes(q); if (!tank) Object.assign(bs.at(-1), { c: [TX, -6, 0], draw: false });
  return { boxes: bs, bars, springs: [{ a: b, b: [e[0] - q.d[0] * 0.02, e[1] - q.d[1] * 0.02], r: 0.3, n: 9, wire: 0.05, color: 'steel' }], cx: 5, far: 13, unit: 1.35 };
}

/* ---------- Camera ---------- */
// Un'inquadratura per scena: riquadro del mondo da mostrare e parte di schermo in cui metterlo. In mezzo si passa con continuità.
function shots(w, h) {
  const tall = w < 761 || w < h * 0.9, e = clamp(w * 0.044, 20, 64), col = tall ? 0 : Math.min(400, w * 0.36) + e;
  const pad = (l, t, r, b) => ({ left: l, top: t, right: r, bottom: b });
  if (tall) return [
    { box: [-0.5, 7.2, 2.6, 6.9], pad: pad(10, h * 0.40, 6, h * 0.09), pitch: 14, yaw: -24 },
    { box: [-0.9, 7.4, 2.4, 6.6], pad: pad(12, h * 0.45, 12, h * 0.10), pitch: 13, yaw: -16 },
    { box: [-0.5, 5.1, 2.6, 4.6], pad: pad(12, h * 0.46, 12, h * 0.14), pitch: 17, yaw: -18 },
    { box: [TX - 1.7, TX + 1.7, -0.1, 3.4], pad: pad(20, h * 0.47, 20, h * 0.07), pitch: 17, yaw: -20 },
  ];
  return [
    { box: [0.1, 7.3, 2.5, 6.6], pad: pad(w * 0.20, h * 0.27, w * -0.02, h * 0.02), pitch: 13, yaw: -26 },
    { box: [-0.4, 7.4, 2.0, 6.6], pad: pad(col + w * 0.03, h * 0.16, w * 0.035, h * 0.12), pitch: 12, yaw: -15 },
    { box: [-0.4, 5.2, 2.4, 4.7], pad: pad(col + w * 0.04, h * 0.2, w * 0.05, h * 0.2), pitch: 16, yaw: -18 },
    { box: [TX - 1.7, TX + 1.7, -0.2, 3.5], pad: pad(w * 0.05, h * 0.14, col + w * 0.08, h * 0.10), pitch: 16, yaw: 24 },
  ];
}
const cam = new Camera(), V = new View3D(); let shot = [], W = 1, Hh = 1;
function aim(p) {
  const i = Math.min(2, Math.floor(p)), u = smooth(p - i), a = shot[i], b = shot[i + 1], pad = {};
  for (const k in a.pad) pad[k] = mix(a.pad[k], b.pad[k], u);
  cam.padFn = () => pad;
  const t = q => cam.target({ xmin: q.box[0], xmax: q.box[1], ymin: q.box[2], ymax: q.box[3] }, q.pad), ta = t(a), tb = t(b);
  // Si interpola il punto inquadrato al centro della zona libera, non l'origine dello schermo: il percorso resta dritto.
  const mid = q => [(q.box[0] + q.box[1]) / 2, (q.box[2] + q.box[3]) / 2], ma = mid(a), mb = mid(b), sc = Math.exp(mix(Math.log(ta.scale), Math.log(tb.scale), u));
  const sx = pad.left + (W - pad.left - pad.right) / 2, sy = pad.top + (Hh - pad.top - pad.bottom) / 2;
  cam.scale = sc; cam.cx = mix(ma[0], mb[0], u) - (sx - W / 2) / sc; cam.cy = mix(ma[1], mb[1], u) + (sy - Hh / 2) / sc;
  V.set(mix(a.pitch, b.pitch, u) * DEG, mix(a.yaw, b.yaw, u) * DEG, 'y').bindCam(cam); V.k = 1;
}

/* ---------- Disegno ---------- */
const ink = $('ink'), cx = ink.getContext('2d');
const near = (p, k, r = 0.34) => clamp(1 - (Math.abs(p - k) - 0.08) / r, 0, 1);   // quanto siamo «in» una scena
function draw(p) {
  aim(p); const q = pose(p), P = new Painter(cx, cam, { bg: getComputedStyle(root).getPropertyValue('--c-bg').trim() }), Mv = P.M, S = P.S.bind(P);
  m3.begin3dFrame(); cx.setTransform(dpr, 0, 0, dpr, 0, 0); cx.clearRect(0, 0, W, Hh);
  if (!m3.sync3d(P, V)) return false;
  const tank = p > 1.45;   // prima è fuori campo
  solidScene(solids(q, tank));
  if (tank) fluidTank({ x: TX, z: 0, w: TW, d: TD, y: TB, level: q.lev, h: THH, t: TT, liq: liquid(1000, Mv), body: q.wet ? { c: [...q.c, 0], s: [A, A, A] } : null, wave: { amp: q.wave, t: sim.t * 1.0, src: [q.c[0], 0, A / 2, A / 2] }, ground: 0 });
  const at = (x, y, z = 0) => S(...V.p(x, y, z)), Z = A / 2;
  const arrow = (from, dir, len, color, label, alpha, side = [0, -1]) => {   // len in px alla scala della scena
    if (alpha < 0.02 || Math.abs(len) < 5) return;
    const k = len / cam.scale; P.S = (x, y) => at(x, y, Z);
    P.arrow(from[0], from[1], from[0] + dir[0] * k, from[1] + dir[1] * k, { color, width: 4, alpha }); P.S = S;
    const [a, b] = at(from[0] + dir[0] * k, from[1] + dir[1] * k, Z);
    tex(P, a + side[0] * 24, b + side[1] * 24 + 5, label, { size: 20, color: Mv.vec[color], halo: Mv.bg, alpha });
  };
  const N1 = 58 * clamp(Math.min(W, Hh * 1.3) / 1000, 0.6, 1.15);   // px per newton: la stessa in tutte le scene di forze del cubo
  // Piano: angolo e componente del peso
  const w1 = Math.max(near(p, 1), near(p, 0) * 0.95), par = M * G * Math.sin(sim.alpha * DEG);
  if (w1 > 0 && p < 1.4) {
    const ya = Mv.dark ? Mv.vec.acc : '#7a5800';
    const zf = 0.86, R = 1.5, arc = Array.from({ length: 25 }, (_, i) => V.p(R * Math.cos(q.a * i / 24), H + TH / 2 + R * Math.sin(q.a * i / 24), zf)), base = [V.p(0, H + TH / 2, zf), V.p(2.05, H + TH / 2, zf)];
    P.line(base, { color: ya, width: 1.3, alpha: 0.55 * w1 }); P.line(arc, { color: ya, width: 2.4, alpha: w1 });
    const [a, b] = at(2.35 * Math.cos(q.a * 0.42), H + TH / 2 + 2.35 * Math.sin(q.a * 0.42), zf);
    tex(P, a + 8, b + 7, degTeX(Math.round(sim.alpha) * DEG), { size: 21, color: ya, halo: Mv.dark ? Mv.bg : null, alpha: w1 });
    arrow(q.c, [-q.d[0], -q.d[1]], N1 * 1.25 * par, 'weight', 'P_\\parallel', near(p, 1), [0.1, -1.05]);
  }
  // Molla: forza elastica dalla faccia del cubo, sopra la molla
  const w2 = near(p, 2, 0.22), Fe = -K * sim.x / 10;
  if (w2 > 0) {
    const zf = 0.85, y = H + TH; P.line([V.p(S0 + A / 2, y, zf - 0.42), V.p(S0 + A / 2, y, zf), V.p(S0 + A / 2, H, zf)], { color: Mv.text, width: 2, alpha: 0.75 * w2 });
    const [ox, oy] = at(S0 + A / 2, H, zf); tex(P, ox, oy + 17, 'O', { size: 16, color: Mv.muted, halo: Mv.bg, alpha: w2 });
    arrow([q.c[0], q.c[1] + A / 2 + 0.22], [Math.sign(Fe) || 1, 0], Math.abs(Fe) * N1 * 0.34, 'spring', 'F', w2, [0, -1]);
  }
  // Acqua: peso e spinta, stessa scala
  const w3 = near(p, 3, 0.16), SA = 1000 * G * Math.max(0, Math.min(A, q.sub)) * A * A / 1000;
  if (w3 > 0) {
    arrow([q.c[0] + 0.11, q.c[1]], [0, -1], M * G * N1 * 0.52, 'weight', 'P', w3, [0.95, 0]);
    arrow([q.c[0] - 0.11, q.c[1]], [0, 1], SA * N1 * 0.52, 'normal', 'S_A', w3, [-1, 0]);
  }
  m3.end3dFrame();
  place('gAngle', at(q.O[0] + q.d[0] * L, q.O[1] + q.d[1] * L, 0.85), Math.max(near(p, 0), near(p, 1)) > 0.6 && p < 1.3, Math.round(sim.alpha), `${Math.round(sim.alpha)} gradi`);
  place('gPull', at(...q.c, Z), w2 > 0.6, Math.round(sim.x * 10), `${Math.round(sim.x * 10)} centimetri`);
  place('gPush', at(...q.c, Z), w3 > 0.6, Math.round((SUB - sim.sub) * 10), `immerso per il ${Math.round(clamp(sim.sub / A, 0, 1) * 100)}%`);
  numbers(par, Fe, SA, q);
  return true;
}
const seen = {};
const put = (id, v) => { if (seen[id] !== v) { seen[id] = v; $(id).textContent = v; } };
let lastN = 0;
function numbers(par, Fe, SA, q) {
  const now = performance.now(); if (now - lastN < 90 && !calm.matches) return; lastN = now;   // undici letture al secondo: di più non si leggono
  put('n1a', `${Math.round(sim.alpha)}°`); put('n1', `${it(par, 2)} N`);
  const X = it(sim.x / 10, 2); put('n2a', X[0] === '−' ? `(${X})` : X); put('n2', `${it(Fe, 1)} N`);
  put('n3a', it(clamp(sim.sub, 0, A) * A * A, 2)); put('n3', `${it(1000 * G * clamp(sim.sub, 0, A) * A * A / 1000, 2)} N`);
}
function place(id, [x, y], on, value, text) {
  const e = $(id); if (e.hidden === on) e.hidden = !on;
  if (!on) return;
  e.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
  if (e.ariaValueNow !== String(value)) { e.setAttribute('aria-valuenow', value); e.setAttribute('aria-valuetext', text); }
}

/* ---------- Trascinamenti (dito, Pencil, mouse) e frecce della tastiera ---------- */
let held = null, touched = false, off = [0, 0];
const world = (e, z) => { const r = $('stage').getBoundingClientRect(); return V.unproject(...cam.toWorld(e.clientX - r.left, e.clientY - r.top), z); };
const act = {
  gAngle: { z: 0.85, get: () => [L * Math.cos(sim.alpha * DEG), H + TH / 2 + L * Math.sin(sim.alpha * DEG)], set: (x, y) => { sim.alpha = clamp(Math.atan2(y - H - TH / 2 + 0.7 * Math.max(-9, L * Math.cos(sim.alpha * DEG) - x), L) / DEG * 1.0, 8, 32); }, key: d => { sim.alpha = clamp(Math.round(sim.alpha) + d, 8, 32); } },
  gPull: { z: A / 2, get: () => [sim.x, 0], set: x => { sim.x = clamp(x, -1.0, 1.0); sim.xv = 0; }, key: d => { sim.x = clamp(sim.x + d * 0.1, -1, 1); sim.xv = 0; } },
  gPush: { z: A / 2, get: () => [0, -sim.sub], set: (x, y) => { sim.sub = clamp(-y, -0.1, 1.35); sim.yv = 0; }, key: d => { sim.sub = clamp(sim.sub - d * 0.1, 0, 1.3); sim.yv = 0; } },
};
// Col mouse e con la Pencil si prende subito. Col dito uno strisciare verticale scorre sempre la pagina, anche partendo da qui:
// si prende muovendosi di lato o tenendo premuto un momento.
let pend = null;
const drop = () => { clearTimeout(pend?.timer); pend = null; };
function grab(id, x, y) { drop(); held = id; touched = true; $(id).classList.add('held'); const a = act[id], w = world({ clientX: x, clientY: y }, a.z), g = a.get(); off = [g[0] - w[0], g[1] - w[1]]; wake(); }
for (const id in act) {
  const e = $(id), a = act[id];
  e.addEventListener('pointerdown', ev => {
    if (!ev.isPrimary) return;
    try { e.setPointerCapture(ev.pointerId); } catch { /* Safari */ }
    if (ev.pointerType !== 'touch') { ev.preventDefault(); grab(id, ev.clientX, ev.clientY); return; }
    drop(); const x = ev.clientX, y = ev.clientY; pend = { id, x, y, timer: setTimeout(() => grab(id, x, y), 180) };
  });
  const move = (x, y) => {
    if (pend?.id === id) { const dx = Math.abs(x - pend.x), dy = Math.abs(y - pend.y); if (dx > 6 && dx > dy) grab(id, x, y); else if (dy > 6) drop(); }
    if (held === id) { const w = world({ clientX: x, clientY: y }, a.z); a.set(w[0] + off[0], w[1] + off[1]); wake(); }
  };
  e.addEventListener('pointermove', ev => { if (ev.isPrimary) move(ev.clientX, ev.clientY); });
  e.addEventListener('touchmove', ev => { if (held === id && ev.cancelable) ev.preventDefault(); }, { passive: false });   // solo dopo la presa la pagina sta ferma
  e.addEventListener('contextmenu', ev => ev.preventDefault());
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) e.addEventListener(t, () => { drop(); if (held === id) { held = null; e.classList.remove('held'); } });
  e.addEventListener('keydown', ev => { const d = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[ev.key]; if (d) { ev.preventDefault(); touched = true; a.key(d); wake(); } });
}

/* ---------- Ciclo: gira solo quando la scena è visibile ---------- */
const beats = [...document.querySelectorAll('.beat')], AT = beats.map(b => +b.dataset.at), film = $('film');
let back = false, dpr = 1, on = true, raf = 0, last = 0, pos = null, born = 0, slowN = 0, cap = 1.5;
// La pagina non si muove mai da sola. Lo scorrimento decide solo a quale scena si è: passata la soglia (il testo è già sparito) il passaggio
// si compie da sé nel suo tempo, quindi il cubo non resta mai a mezz'aria, dovunque ci si fermi.
let scene = null; const LAST = [1.1, 1.9, 2.4], EDGE = 0.35;   // durata dei tre passaggi (s)
const goal = () => {
  const y = clamp(-film.getBoundingClientRect().top / Hh, 0, AT[3]); let i = 0; while (i < 2 && y > AT[i + 1]) i++;
  const q = i + (y - AT[i]) / (AT[i + 1] - AT[i]);
  if (scene == null || calm.matches) scene = Math.round(q);
  while (q > scene + EDGE && scene < 3) scene++;
  while (q < scene - EDGE && scene > 0) scene--;
  return scene;
};
const toward = (p, g, dt) => { const d = g - p, seg = clamp(d > 0 ? Math.floor(p) : Math.ceil(p) - 1, 0, 2); return Math.abs(d) < 1e-6 ? g : p + Math.sign(d) * Math.min(Math.abs(d), dt / LAST[seg] * Math.max(1, Math.abs(d))); };
function resize() {
  // Su iPhone e iPad l'altezza cambia con la barra del browser: si rifà solo se cambia la larghezza o cambia di molto.
  const w = root.clientWidth, h = innerHeight; if (w === W && Math.abs(h - Hh) < 120 && Hh > 1) return;
  W = w; Hh = h; root.style.setProperty('--vh', h + 'px'); setDpr(); shot = shots(W, Hh); cam.setViewport(W, Hh); wake();
}
function setDpr() { dpr = Math.min(devicePixelRatio || 1, cap); ink.width = W * dpr; ink.height = Hh * dpr; m3.resize3d(W, Hh, dpr); }
function demo(dt) {   // all'apertura il piano si muove una volta da solo: si capisce che si può inclinare
  if (touched || calm.matches || pos > 0.3) return;
  born += dt; const u = (born - 2.4) / 3.2; if (u > 0 && u < 1) sim.alpha = 21 + 7 * Math.sin(Math.PI * smooth(u)) ** 2; else if (u >= 1) { sim.alpha = 21; touched = true; }
}
function frame(ts) {
  raf = 0; if (!on || document.hidden) { last = 0; return; }
  const raw = last ? (ts - last) / 1000 : 0.016, dt = Math.min(0.05, raw); last = ts;
  // Se il dispositivo non regge i 60 fotogrammi si abbassa la risoluzione, non la fluidità.
  if (raw < 0.2 && raw > 0.024) { if (++slowN > 45 && cap > 0.75) { cap = Math.max(0.75, cap - 0.25); slowN = 0; setDpr(); } } else if (slowN > 0) slowN -= 0.5;
  const g = goal(); pos = pos == null || back || calm.matches ? g : toward(pos, g, dt); back = false;
  if (!calm.matches) { demo(dt); step(dt, [pos < 2 ? 1 : 0, pos > 1 && pos < 2.4 ? 1 : 0, pos > 2.6 ? 1 : 0]); } else { sim.sub = held === 'gPush' ? sim.sub : SUB; }
  for (const [i, b] of beats.entries()) { const o = clamp(1.25 - Math.abs(-film.getBoundingClientRect().top / Hh - AT[i]) / 0.27, i === 3 && pos === 3 ? 1 : 0, 1).toFixed(2); if (b.style.opacity !== o) b.style.opacity = o; }   // il testo non passa mai sopra il modello
  if (first) { first = false; draw(3); }   // prepara subito anche acqua e vetro, prima che servano
  if (!draw(pos)) { fallback(); return; }
  if (!calm.matches) raf = requestAnimationFrame(frame);
}
function wake() { if (!raf && on && !dead) raf = requestAnimationFrame(frame); }
let dead = false, first = true;
function still() { if (dead) $('stage').style.backgroundImage = `url(landing-img/cubo-${root.dataset.theme}.webp)`; }
function fallback() { dead = true; document.body.classList.add('still'); still(); numbers(M * G * Math.sin(sim.alpha * DEG), -7.2, 0); }
new IntersectionObserver(([e]) => document.querySelector('.head').classList.toggle('solid', e.isIntersecting), { rootMargin: '-64px 0px 0px' }).observe($('argomenti'));
new IntersectionObserver(([e]) => { if (e.isIntersecting && !on) back = true; on = e.isIntersecting; last = 0; wake(); }).observe($('stage'));
document.addEventListener('visibilitychange', () => { last = 0; wake(); });
addEventListener('resize', resize); addEventListener('scroll', () => calm.matches && wake(), { passive: true }); calm.addEventListener('change', wake);
$('stage3d').addEventListener('webglcontextlost', e => { e.preventDefault(); fallback(); });
$('mark').addEventListener('click', e => { e.preventDefault(); scrollTo({ top: 0, behavior: calm.matches ? 'auto' : 'smooth' }); });
if (calm.matches) { sim.s = S0 + 1.9; sim.x = 0.7; }
resize();
document.fonts.load('20px KaTeX_Main').then(() => Promise.all([document.fonts.load('italic 20px KaTeX_Math'), document.fonts.load('20px KaTeX_Main')])).finally(wake);

// Per le prove e per l'immagine di riserva.
window.landingA = {
  sim, get pos() { return pos; }, get dpr() { return dpr; }, draw,
  still() { sim.s = S0 + 1.9; draw(0); const c = document.createElement('canvas'); c.width = W; c.height = Hh; c.getContext('2d').drawImage($('stage3d'), 0, 0, W, Hh); return c.toDataURL('image/webp', 0.82); },
};
