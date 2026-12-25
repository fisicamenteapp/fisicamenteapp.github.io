import { deg, rk4, tn, clamp, niceStep } from '../core/math.js';
import { ball } from '../core/shapes.js';
import { trail } from '../core/look.js';
import { tex, texBox, arrowS, palette, isAxesShown } from '../core/manim.js';
import { symTeX, symText } from '../core/law.js';
import { uq, un, unitView } from '../core/units.js';
import { camera3d, background3d, orbit3d } from '../core/view3d.js';
import { solidScene } from '../core/solid3d.js';
import { Stage, createPts, brace, angleMark, dropLines, rate01, C, arrowPx, arrowMag, symVal, CT } from '../core/annot.js';
import { chartBelow, chartRight, chartPxs } from '../core/osc.js';

const stage = new Stage();   // regia: frecce che crescono, parabola che si disegna, graffe, corpi che nascono
const back = background3d('projectile', { default3d: true, labels: false });
let view3 = null;   // ultima camera 3D, per toccare e trascinare a camera girata
// In lezione la condizione sta in basso: serve posto sotto il terreno e la graffa di R; su schermo stretto le formule stanno sopra.
const phone = () => typeof innerWidth === 'number' && innerWidth <= 680, guided = () => document.body.classList.contains('guided');
const room = p => (p.show3d && guided() ? { top: phone() ? 96 : 0, bottom: phone() ? 104 : 96 } : null);
const at3 = (p, x, y) => (p.show3d && view3 ? view3.p(x, y, 0) : [x, y]);

const isWall = p => p.scene === 'wall';
const isComp = p => p.scene === 'comp' && p.theta > 0;   // sotto l'orizzontale non c'è un angolo complementare
const compAngle = p => clamp(90 - Math.max(0, p.theta), 0, 90);

// Frecce in scala compressa e in px (vedi arrowPx): leggibili a qualsiasi zoom.
const VREF = 40, AREF = 20;
const V0 = { min: 64, max: 160 }, VL = { min: 36, max: 130 }, A = { min: 36, max: 96 };
let SC = 40, RB = 0.3;   // px per metro; raggio della palla nel modello pieno (m)
const v0Len = v0 => arrowPx(v0, VREF, V0) / SC;
const kOf = (m, ref, o) => (m > 1e-9 ? arrowPx(m, ref, o) / m / SC : 0);

// Etichetta TeX di una freccia (estremi a, b in metri), sempre alla stessa distanza GAP px dal riquadro della scritta.
const GAP = 8;
function tag(P, S, key, a, b, src, color, { side = null, at = 0.6, alpha = 1, size = 17 } = {}) {
  if (S.snap) return;
  const g = S.grow('arr:' + key), [x0, y0] = P.S(a[0], a[1]);
  const [x1, y1] = P.S(a[0] + (b[0] - a[0]) * g, a[1] + (b[1] - a[1]) * g), len = Math.hypot(x1 - x0, y1 - y0);
  if (len <= 18) return;
  const ux = (x1 - x0) / len, uy = (y1 - y0) / len, B = texBox(P, src, size), hw = B.w / 2 + 2, hh = (B.bot - B.top) / 2;
  const reach = (dx, dy) => GAP + Math.min(Math.abs(dx) > 1e-6 ? hw / Math.abs(dx) : 1e9, Math.abs(dy) > 1e-6 ? hh / Math.abs(dy) : 1e9);
  let cx, cy;
  if (!side) { const k = reach(ux, uy); cx = x1 + ux * k; cy = y1 + uy * k; }
  else {
    if (len < 44) at = 1;
    let nx = -uy, ny = ux;
    if (nx * side[0] + ny * side[1] < 0) { nx = -nx; ny = -ny; }
    const k = reach(nx, ny);
    cx = x0 + (x1 - x0) * at + nx * k; cy = y0 + (y1 - y0) * at + ny * k;
  }
  tex(P, cx, cy - (B.top + B.bot) / 2, src, { size, color, halo: S.M.bg, alpha: alpha * rate01(g) });
}

// Superficie piatta alla Manim: riempimento appena accennato, contorno tenue e bordo netto.
function flat(P, M, pts, edge) {
  P.poly(pts, { fill: M.text, alpha: M.dark ? 0.05 : 0.06 });
  P.poly(pts, { stroke: M.muted, width: 1.2, alpha: 0.55 });
  P.line(edge, { color: M.text, width: 2 });
}

// Calcolo ideale per una data configurazione (supporta anche θ < 0 con h₀ > 0 e cambio parametri in volo).
function ideal(p, b = null, thetaOverride = null) {
  if (b) {
    const disc = Math.max(0, b.vy * b.vy + 2 * p.g * Math.max(0, b.y));
    const tv = b.y <= 0 && b.vy <= 0 ? 0 : (b.vy + Math.sqrt(disc)) / p.g;
    const up = Math.max(0, b.vy);
    return { vx: b.vx, vy: b.vy, tv: b.t + tv, R: b.x + b.vx * tv, hmax: b.y + up * up / (2 * p.g), tApex: up / p.g };
  }
  const th = (thetaOverride ?? p.theta) * deg, vx = p.v0 * Math.cos(th), vy = p.v0 * Math.sin(th);
  const disc = Math.max(0, vy * vy + 2 * p.g * p.h0);
  const tv = p.h0 <= 0 && vy <= 0 ? 0 : (vy + Math.sqrt(disc)) / p.g;
  const up = Math.max(0, vy);
  return { vx, vy, tv, R: vx * tv, hmax: p.h0 + up * up / (2 * p.g), tApex: up / p.g };
}

// Quota ideale al passaggio per il muro x = xw (null se vx ≈ 0 o se atterra prima del muro).
function wallCheck(p, id) {
  if (!isWall(p) || id.vx < 1e-6) return null;
  const tW = p.xw / id.vx;
  const yW = p.h0 + id.vy * tW - 0.5 * p.g * tW * tW;
  return { tW, yW, reached: yW >= 0, clears: yW > p.hw, dh: yW - p.hw };
}

// Passaggio sul muro con l'aria: si integra il volo vero, perché la formula ideale non vale più.
let airCache = { key: '', wc: null };
function wallAir(p) {
  const vx0 = p.v0 * Math.cos(p.theta * deg);
  if (vx0 < 1e-6) return null;
  const key = [p.v0, p.theta, p.h0, p.g, p.k, p.xw, p.hw].join('|');
  if (airCache.key === key) return airCache.wc;
  const h = 1 / 240, f = ([, , vx, vy]) => { const v = Math.hypot(vx, vy); return [vx, vy, -p.k * v * vx, -p.g - p.k * v * vy]; };
  let y = [0, p.h0, vx0, p.v0 * Math.sin(p.theta * deg)], t = 0, wc = { reached: false, clears: false, air: true };
  for (let i = 0; i < 24000; i++) {
    const n = rk4(y, h, f);
    if (n[0] >= p.xw) {
      const u = (p.xw - y[0]) / (n[0] - y[0]), yW = y[1] + (n[1] - y[1]) * u;
      if (yW >= 0) wc = { tW: t + u * h, yW, reached: true, clears: yW > p.hw, dh: yW - p.hw, air: true };
      break;
    }
    if (n[1] < 0) break;
    y = n; t += h;
  }
  airCache = { key, wc };
  return wc;
}

// Volo di una prova precedente, anche con l'aria: solo i punti, dal lancio a terra.
function flight(p) {
  const f = ([, , vx, vy]) => { const v = Math.hypot(vx, vy); return [vx, vy, -p.k * v * vx, -p.g - p.k * v * vy]; };
  const vy0 = p.v0 * Math.sin(p.theta * deg), pts = [[0, p.h0]], h = Math.max(ideal(p).tv, 0.02) / 160;
  let y = [0, p.h0, p.v0 * Math.cos(p.theta * deg), vy0];
  for (let i = 0; i < 170; i++) {
    const n = rk4(y, h, f);
    if (n[1] < 0) { const u = y[1] > 0 ? y[1] / (y[1] - n[1]) : 0; pts.push([y[0] + (n[0] - y[0]) * u, 0]); break; }
    pts.push([n[0], n[1]]); y = n;
  }
  return pts;
}

// Un colore per grandezza (M.vec), lo stesso nella formula trascinabile, sul disegno e sulle prove precedenti.
const HUE = { v0: 'vel', theta: 'acc', h0: 'normal', g: 'text', t: 'applied', k: 'tension' };
const DIM = { v0: 'speed', theta: 'angle', h0: 'length', g: 'accel' }, TEX = { v0: 'v_0', theta: '\\theta', h0: 'h_0', g: 'g', k: 'k' };
const TH = () => CT('acc', '\\theta');
function drawPast(P, M, past) {
  past.forEach(({ p: q, key }, i) => {
    const pts = q.pts ??= flight(q), al = 0.25 + 0.2 * (i + 1) / past.length;
    P.line(pts, { color: 'vel', width: 1.8, alpha: al });
    P.circle(...pts.at(-1), 3, { fill: 'muted', alpha: al });
    if (!key) return;
    const [a, b] = P.S(...pts[Math.round(pts.length * 0.8)]);   // sul ramo che scende: in cima c'è la graffa dell'altezza
    const val = DIM[key] ? symTeX(DIM[key], q[key], Number.isInteger(q[key]) ? 0 : undefined) : tn(q[key], 3);
    tex(P, a + 9, b - 6, `${TEX[key]}=${val}`, { size: 14, align: 'left', color: M.vec[HUE[key]] ?? M.text, halo: M.bg, alpha: al + 0.4 });
  });
}

/* ---------------- Modello pieno ---------------- */

// La quota y è quella del CENTRO della palla: a y = 0 la palla tocca terra, quindi il suolo sta un raggio più in basso,
// la torre arriva un raggio sotto h₀ e il muro, alto h_M dal suolo, ha la faccia un raggio oltre x_M. Così i contatti sono veri.
// Palla e lanciatore non sono in scala: si ingrandiscono con l'inquadratura (R_PX px di raggio), altrimenti a 40 m non si vedrebbero.
const R_PX = 14, FIELD = ['#4c6a50', '#93a67b'];
const lane2 = r => -5.6 * r;                         // corsia del secondo lancio (angoli complementari)
// Raggio della palla: dalla scala con cui la scena entra nell'area libera, così non cambia durante il volo né zoomando.
function ballR(P, s, p, view) {
  const { cam } = P, b = view(p, s), pad = cam.padFn?.() ?? { top: 70, right: 20, bottom: 20, left: 20 }, m = b.room ?? {};
  const sc = Math.min((cam.w - pad.left - pad.right) / (b.xmax - b.xmin), (cam.h - pad.top - pad.bottom - (m.top ?? 0) - (m.bottom ?? 0)) / (b.ymax - b.ymin));
  return Math.max(0.12, R_PX / sc);
}
const slabH = r => 2 * r;                            // spessore del terreno: porta i numeri di x
const front = r => 3.4 * r;                          // bordo davanti del terreno

// Lanciatore: cassa dietro la palla, due bracci col perno all'altezza del centro della palla, due guide ai lati e uno spintore. La palla non tocca le guide.
function launcher(out, r, y, th, z, dark) {
  const color = dark ? '#59627a' : '#7d7a72', c = Math.cos(th), n = Math.sin(th), at = (u, w) => [u * c, y + u * n, z + w];
  out.boxes.push({ c: [-3.1 * r, y + 0.1 * r, z], s: [3 * r, 2.2 * r, 3.9 * r], color });
  for (const k of [-1, 1]) {
    out.rods.push({ a: [-2 * r, y, z + k * 1.62 * r], b: [0.35 * r, y, z + k * 1.62 * r], r: 0.26 * r, color: 'steel' }, { a: [0, y, z + k * 1.5 * r], b: [0, y, z + k * 2 * r], r: 0.52 * r, color });
    out.rods.push({ a: at(-1.1 * r, k * 1.22 * r), b: at(4.6 * r, k * 1.22 * r), r: 0.28 * r, color: dark ? '#a4adc2' : '#b3aea2' });
  }
  out.rods.push({ a: at(-1.32 * r, 0), b: at(-1.02 * r, 0), r: 0.75 * r, color: 'steel' });
}

function solids(P, S, s, p, r, W) {
  const dark = S.M.dark, fresh = s.t === 0, two = isComp(p), z1 = front(r), z0 = (two ? lane2(r) : 0) - z1, h = slabH(r), y0 = -r, xm = W.xmax / 2, w = W.xmax - W.xmin;
  const out = { boxes: [], rods: [], balls: [], spots: [], unit: 3.2 * r, floor: y0 - h, cx: xm, cz: 0, light: [-0.16, 0.86, 0.60], far: Math.max(1.25 * w, 40 * r) / (3.2 * r) };
  if (p.h0 > 0.02) out.boxes.push({ c: [-4.1 * r, p.h0 / 2 + y0, (z0 + z1) / 2], s: [5.6 * r, p.h0, z1 - z0 - 1.6 * r], color: 'solid' });
  launcher(out, r, p.h0, p.theta * deg, 0, dark);
  if (two) launcher(out, r, p.h0, compAngle(p) * deg, lane2(r), dark);
  if (isWall(p)) out.boxes.push({ c: [p.xw + 2 * r, p.hw / 2 + y0, 0], s: [2 * r, p.hw, 2 * z1 - 0.8 * r], color: '#a98560', mat: 'brick' });
  out.boxes.push({ c: [xm, y0 - h / 2, (z0 + z1) / 2], s: [4 * w, h, z1 - z0], color: FIELD[dark ? 0 : 1], mu: 0.22, cast: !two });
  if (two) out.groups = [{ c: [-1.2 * r, -2.8 * r], r: 8.2 * r, n: 99 }];   // due lanciatori vicini: lontano da lì il terreno non cerca ombre
  // L'ombra è a piombo sotto la palla: segna x(t) sul terreno (o sul muro, se la palla gli sta passando sopra).
  const put = (x, y, z, color, k = 1, al = 1) => {
    out.balls.push({ c: [x, y, z], r: r * k, color, cast: false });
    const over = isWall(p) && x > p.xw + r && x < p.xw + 3 * r && y > p.hw - 0.01, top = over ? p.hw + y0 : y0;
    out.spots.push({ c: [x, top + 0.03 * r, z], r: 1.25 * r * k, color: '#000000', alpha: (dark ? 0.62 : 0.42) * al });
  };
  const b = fresh ? [0, p.h0] : [s.x, s.y];
  if (p.strobe && s.strobe.length <= 90) for (const q of s.strobe) if (Math.hypot(q[0] - b[0], q[1] - b[1]) > 0.9 * r) put(q[0], q[1], 0, dark ? '#8d4a44' : '#d08a80', 0.5, 0.8);
  put(...b, 0, 'red');
  if (s.b2) put(...(fresh ? [0, p.h0] : [s.b2.x, s.b2.y]), lane2(r), 'blue');
  return out;
}

// Righe di x sul terreno, con i numeri incisi sul bordo davanti del terreno.
function ruler(P, M, V, r, zb, R) {
  const { cam, ctx } = P;
  if (!isAxesShown() || !cam.padFn || document.body.classList.contains('deriving')) return;
  const pad = cam.padFn(), st = niceStep(80 / cam.scale), U = unitView('m'), { x0, x1 } = cam.bounds(), dec = Math.max(0, -Math.floor(Math.log10(st * U.f) + 1e-9)), z = front(r);
  const across = (x, o) => P.line([zb, z].map(w => V.unproject(...V.p(x, -r, w), 0)), o);
  for (let i = Math.max(0, Math.ceil(x0 / st) - 1); i * st <= x1 + st; i++) {
    const a = P.flat(...V.p(i * st, -r, z)), b = P.flat(...V.p(i * st, -r - slabH(r), z)), at = k => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
    across(i * st, { color: 'text', width: 1, alpha: 0.22 });   // la riga attraversa il terreno: si legge la x anche in prospettiva
    if (a[0] < pad.left + 14 || a[0] > cam.w - pad.right - 14) continue;
    ctx.save(); ctx.strokeStyle = M.text; ctx.globalAlpha = 0.6; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(...a); ctx.lineTo(...at(0.22)); ctx.stroke(); ctx.restore();
    tex(P, ...at(0.62), `${tn(i * st * U.f, dec)}${i === 0 ? `\\ \\mathrm{${U.name}}` : ''}`, { size: 13, color: M.text, alpha: 0.9 });
  }
  if (R) across(R, { color: 'text', width: 2, alpha: 0.7 });   // stessa gittata: una riga sola per le due corsie
}

const asking = (s, p) => !!p.ask && !s?.landed;   // primo passo della lezione: finché non cade, niente parabola né misure

const sceneRight = p => {
  const r1 = ideal(p).R, r2 = isComp(p) ? ideal(p, null, compAngle(p)).R : 0;
  return Math.max(r1, r2, isWall(p) ? p.xw + 2 : 0, 10) + 3;
};

// Un passo RK4 per un singolo proiettile (con eventuale urto contro il muro).
function stepBall(b, dt, p, wall) {
  if (b.landed) return;
  const f = ([, , vx, vy]) => {
    const v = Math.hypot(vx, vy);
    return [vx, vy, -p.k * v * vx, -p.g - p.k * v * vy];
  };
  const [x, y, vx, vy] = rk4([b.x, b.y, b.vx, b.vy], dt, f);
  // Controllo urto contro il muro verticale x = p.xw, y ∈ [0, p.hw].
  if (wall && b.x < p.xw && x >= p.xw) {
    const u = (p.xw - b.x) / (x - b.x);
    const yc = b.y + (y - b.y) * u;
    if (yc >= 0 && yc <= p.hw) {
      Object.assign(b, { x: p.xw, y: yc, vx: b.vx + (vx - b.vx) * u, vy: b.vy + (vy - b.vy) * u, t: b.t + dt * u, landed: true, hitWall: true });
      b.trail.push([b.x, b.y]);
      return;
    }
  }
  if (y < 0) {
    const u = b.y > 0 ? b.y / (b.y - y) : 0;
    Object.assign(b, { x: b.x + (x - b.x) * u, y: 0, vx: b.vx + (vx - b.vx) * u, vy: b.vy + (vy - b.vy) * u, t: b.t + dt * u, landed: true });
  } else {
    Object.assign(b, { x, y, vx, vy, t: b.t + dt });
  }
  const last = b.trail[b.trail.length - 1];
  if (b.landed || Math.hypot(b.x - last[0], b.y - last[1]) > 0.04) b.trail.push([b.x, b.y]);
}

export default {
  id: 'projectile',
  sceneVec: ['v'],   // la velocità è già sulla scena: niente simbolo doppio
  title: 'Moto parabolico',
  subtitle: 'Lancio libero (anche verso il basso), ostacolo e angoli complementari',
  gridLabels: p => !p.showTrace,
  flatKey: 'showTrace',   // i grafici sulla scena vogliono il disegno piatto
  drawBackground(ctx, cam, colors) {
    if (ctx.canvas.isConnected) { back(ctx, cam, colors, this.gridLabels); return; }
    ctx.fillStyle = palette(colors).bg; ctx.fillRect(0, 0, cam.w, cam.h);   // istantanee: disegno piatto su fondo pieno
  },
  orbit(dx, dy, p) { return orbit3d('projectile', !!p.show3d, dx, dy); },

  params: [
    { key: 'scene', type: 'select', label: 'Situazione', value: 'free', refit: true, options: [
      { value: 'free', label: 'Lancio libero' },
      { value: 'wall', label: 'Muro / ostacolo' },
      { value: 'comp', label: 'Angoli complementari' },
    ] },
    { key: 'v0', label: 'Velocità iniziale v₀', unit: 'm/s', min: 1, max: 100, step: 0.5, value: 18, quick: true },
    { key: 'theta', label: 'Angolo di lancio θ', unit: '°', min: -85, max: 90, step: 1, value: 50, quick: true },
    { key: 'h0', label: 'Altezza iniziale h₀', unit: 'm', min: 0, max: 200, step: 0.5, value: 0, quick: true },
    { key: 'xw', showIf: isWall, label: 'Distanza del muro x_M', unit: 'm', min: 1, max: 150, step: 0.5, value: 22 },
    { key: 'hw', showIf: isWall, label: 'Altezza del muro h_M', unit: 'm', min: 0.5, max: 100, step: 0.5, value: 10 },
    { key: 'g', label: 'Gravità g', unit: 'm/s²', min: 1, max: 25, step: 0.01, value: 9.81, tune: true },
    { key: 'm', label: 'Massa m', unit: 'kg', min: 0.1, max: 100, step: 0.1, value: 1, tune: true },
    { key: 'k', label: 'Resistenza dell\'aria k', unit: '1/m', min: 0, max: 0.5, step: 0.001, value: 0, tune: true },
    { key: 'show3d', type: 'toggle', label: 'Vista 3D', value: true, live: true, refit: true },
    { key: 'showComp', type: 'toggle', label: 'Componenti di v', value: true, live: true },
    { key: 'showAcc', type: 'toggle', label: 'Vettore accelerazione', value: false, live: true },
    { key: 'showIdeal', type: 'toggle', label: 'Parabola ideale', value: true, live: true },
    { key: 'strobe', type: 'toggle', label: 'Posizioni ogni 0,25 s', value: false, live: true },
    { key: 'showTrace', type: 'toggle', label: 'Grafici x(t) e y(t) sulla scena', value: false, live: true, refit: true },
  ],

  traces: ['v0', 'theta', 'h0', 'g', 'k'],
  law: {
    rows: [
      { parts: ['x(t)=', '@v0', '\\cos', '@theta', '@t'], now: s => (s.t > 0 && !s.b ? `= ${symText('length', s.x)}` : '') },
      { parts: ['y(t)=', '@h0', '+', '@v0', '\\sin', '@theta', '@t', '-\\tfrac12', '@g', '@t|t^2'], vals: true, now: s => (s.t > 0 && !s.b ? `= ${symText('length', Math.max(0, s.y))}` : '') },
    ],
    syms: {
      v0: { tex: 'v_0', dim: 'speed', col: 'vel', k: 7 },
      theta: { tex: '\\theta', dim: 'angle', col: 'acc', k: 4, notch: [0, 30, 45, 60, 90] },
      h0: { tex: 'h_0', dim: 'length', col: 'normal', k: 9 },
      g: { tex: 'g', dim: 'accel', col: 'text', log: 110, notch: [1.62, 3.73, 9.81, 24.8], names: ['Luna', 'Marte', 'Terra', 'Giove'] },
      t: { tex: 't', dim: 'time', col: 'applied' },
    },
    min: (k, p) => (k === 'theta' && p.h0 <= 0 ? 0 : k === 'h0' && p.theta < 0 ? 0.5 : undefined),
    demo: 'theta',
  },

  presets: [
    { label: '45°: gittata massima', values: { scene: 'free', v0: 20, theta: 45, h0: 0, g: 9.81, k: 0 } },
    { label: 'Lancio orizzontale', values: { scene: 'free', v0: 10, theta: 0, h0: 20, g: 9.81, k: 0 } },
    { label: 'Lancio verso il basso (−30°)', values: { scene: 'free', v0: 14, theta: -30, h0: 25, g: 9.81, k: 0 } },
    { label: 'Superare un muro', values: { scene: 'wall', v0: 22, theta: 50, h0: 0, xw: 22, hw: 10, g: 9.81, k: 0 } },
    { label: 'Angoli complementari (30° e 60°)', values: { scene: 'comp', v0: 20, theta: 30, h0: 0, g: 9.81, k: 0 } },
    { label: 'Sulla Luna', values: { scene: 'free', v0: 10, theta: 45, h0: 0, g: 1.62, k: 0 } },
    { label: 'Con l\'aria', values: { scene: 'free', v0: 25, theta: 45, h0: 0, g: 9.81, k: 0.02 } },
  ],

  view(p, s, past = []) {
    // Mentre si prevede dove cadrà, l'inquadratura vale per qualsiasi angolo: così non svela la risposta.
    if (asking(s, p)) {
      const u = p.v0 ** 2 / p.g, R = u * Math.sqrt(1 + 2 * p.g * p.h0 / p.v0 ** 2);
      return { xmin: -3, xmax: R * 1.07 + 3, ymin: p.show3d ? -Math.max(2, 0.07 * R) : -2, ymax: (p.h0 + u / 2) * 1.06 + 2, room: room(p) };
    }
    const id1 = ideal(p), id2 = isComp(p) ? ideal(p, null, compAngle(p)) : null;
    const old = past.map(q => ideal(q.p));   // le prove precedenti restano nell'inquadratura
    const R = Math.max(id1.R, ...old.map(o => o.R), id2?.R ?? 0, isWall(p) ? p.xw + 2 : 0);
    const hmax = Math.max(id1.hmax, ...old.map(o => o.hmax), id2?.hmax ?? 0, isWall(p) ? p.hw + 1.5 : 0);
    const padX = Math.max(3, 0.07 * R), xr = Math.max(R, 10) + padX;
    const top = Math.max(hmax, p.h0, 5) + Math.max(3, 0.08 * hmax);
    if (p.showTrace) return { xmin: -padX, xmax: xr + 0.75 * (xr + padX), ymin: -Math.max(0.9 * (xr + padX), 1.2 * top), ymax: top };
    if (p.show3d) { const k = Math.max(xr + padX, 1.5 * top); return { xmin: -Math.max(padX, 0.085 * k), xmax: xr, ymin: -Math.max(1, 0.085 * k), ymax: top, room: room(p) }; }   // posto per il lanciatore, il terreno e la graffa di R
    return { xmin: -padX, xmax: xr, ymin: -2, ymax: top };
  },

  follow(s, p) {
    const pts = [[0, p.h0], [s.x, s.y]];
    if (s.b2) pts.push([s.b2.x, s.b2.y]);
    return { mode: 'contain', pts, focus: [[s.x, s.y]], margin: 0.045, padPx: 6, maxOut: 6, panOnMaxOut: true };
  },

  init(p) {
    const th = p.theta * deg;
    const s = {
      t: 0, x: 0, y: p.h0, vx: p.v0 * Math.cos(th), vy: p.v0 * Math.sin(th),
      trail: [[0, p.h0]], strobe: [[0, p.h0]], landed: false, hitWall: false, b: null,
      tx: [[0, 0]], ty: [[0, p.h0]], b2: null,
    };
    if (isComp(p)) {
      const th2 = compAngle(p) * deg;
      s.b2 = { t: 0, x: 0, y: p.h0, vx: p.v0 * Math.cos(th2), vy: p.v0 * Math.sin(th2), trail: [[0, p.h0]], landed: false };
    }
    return s;
  },

  step(s, dt, p) {
    stepBall(s, dt, p, isWall(p));
    if (Math.floor(s.t / 0.25 + 1e-9) > s.strobe.length - 1) s.strobe.push([s.x, s.y]);
    s.tx.push([s.t, s.x]); s.ty.push([s.t, s.y]);
    if (s.b2) stepBall(s.b2, dt, p, false);
  },

  retune(s, p, old) { if (p.g !== old.g || p.k !== old.k) s.b = { t: s.t, x: s.x, y: s.y, vx: s.vx, vy: s.vy }; },
  done: s => s.landed && (!s.b2 || s.b2.landed),

  timeScale(s, p) {
    const tv = Math.max(ideal(p).tv, isComp(p) ? ideal(p, null, compAngle(p)).tv : 0);
    return tv > 0 ? Math.max(0.25, Math.min(1, tv / 6.5)) : 1;
  },

  sample(s, p) {
    const v2 = s.vx * s.vx + s.vy * s.vy, K = 0.5 * p.m * v2, U = p.m * p.g * s.y;
    return { t: s.t, x: s.x, y: s.y, vx: s.vx, vy: s.vy, K, U, E: K + U };
  },

  graphs: [
    { title: 'Posizione', series: [{ key: 'x', label: 'x (m)', color: 'vel' }, { key: 'y', label: 'y (m)', color: 'weight' }] },
    { title: 'Velocità', series: [{ key: 'vx', label: 'vx (m/s)', color: 'vel' }, { key: 'vy', label: 'vy (m/s)', color: 'weight' }] },
    { title: 'Energia', series: [{ key: 'K', label: 'K cinetica (J)', color: 'vel' }, { key: 'U', label: 'U potenziale (J)', color: 'normal' }, { key: 'E', label: 'E meccanica (J)', color: 'friction' }] },
  ],

  bodies(s, p, { scale, size }) {
    const v = Math.hypot(s.vx, s.vy), ax = -p.k * v * s.vx, ay = -p.g - p.k * v * s.vy;
    const forces = [{ name: 'P', fx: 0, fy: -p.m * p.g, color: 'weight' }];
    if (p.k > 0 && v > 1e-9) {
      forces.push({ name: 'F_a', fx: -p.m * p.k * v * s.vx, fy: -p.m * p.k * v * s.vy, color: 'friction' });
    }
    const [bx, by] = at3(p, s.x, s.y);
    return [{
      key: 'ball', title: 'il proiettile', x: bx, y: by, noResize: !!p.show3d,
      rPx: p.show3d ? RB * scale : Math.max(0.18 * scale, 10) * size('ball'),
      m: p.m, color: 'weight', v: [s.vx, s.vy], a: [ax, ay], forces,
    }];
  },

  handles(s, p) {
    const th = p.theta * deg;
    const h = [
      { id: 'v0', x: v0Len(p.v0) * Math.cos(th), y: p.h0 + v0Len(p.v0) * Math.sin(th) },
      { id: 'h0', x: 0, y: p.h0 },
    ];
    if (isWall(p)) h.push({ id: 'wall', x: p.xw + (p.show3d ? RB : 0), y: p.hw - (p.show3d ? RB : 0) });
    for (const q of h) [q.x, q.y] = at3(p, q.x, q.y);
    return h;
  },

  drag(id, wx, wy, p) {
    if (p.show3d && view3) { [wx, wy] = view3.unproject(wx, wy, 0); if (id === 'wall') { wx -= RB; wy += RB; } }
    if (id === 'h0') p.h0 = clamp(Math.round(wy * 2) / 2, 0, 200);
    if (id === 'wall') {
      p.xw = clamp(Math.round(wx * 2) / 2, 1, 150);
      p.hw = clamp(Math.round(wy * 2) / 2, 0.5, 100);
    }
    if (id === 'v0') {
      const dx = wx, dy = wy - p.h0;
      p.v0 = clamp(Math.round(arrowMag(Math.hypot(dx, dy) * SC, VREF, V0) * 2) / 2, 1, 100);
      p.theta = clamp(Math.round(Math.atan2(dy, dx) / deg), p.h0 > 0 ? -85 : 0, 90);
    }
  },

  mount() { stage.reset(); },

  draw(P, s, p, ui) {
    const S = stage.begin(P, ui), S0 = P.S;
    const V3 = S.snap ? null : camera3d(S, 'projectile', !!p.show3d, clamp(13 - 11 * p.h0 / (p.h0 + ideal(p).R + 10), 5, 13) * deg, -2 * deg, { up: 'y' }), V = V3?.tilt() > 0.001 ? V3 : null;
    if (!S.snap) view3 = V;
    P.flat = S0.bind(P);
    const onLane = z => { P.S = V ? (x, y) => P.flat(...V.p(x, y, z)) : S0; };
    onLane(0);
    this.scene(P, S, s, p, ui, V, onLane);
    P.S = S0;
  },

  scene(P, S, s, p, ui, V, onLane) {
    const M = S.M, sc = P.cam.scale, ask = asking(s, p);
    if (!ui.snapshot) SC = sc;
    const [v0, theta, h0, g] = S.smooth('p', [p.v0, p.theta, p.h0, p.g], 0.11, !!ui.active || s.t > 0);
    const q = { ...p, v0, theta, h0, g };
    const th = theta * deg;
    const b = s.t > 0 ? s.b : null, id = ideal(q, b);
    // r = 0 nel disegno piatto: lì il corpo è un punto e le quote partono dalla linea del suolo.
    const r = V ? ballR(P, s, q, (a, b) => this.view(a, b, ui.past)) : 0, z2 = V && isComp(p) ? lane2(r) : 0;
    if (V) { RB = r; solidScene(solids(P, S, s, q, r, this.view(q, s, ui.past))); ruler(P, M, V, r, z2 - front(r), isComp(p) && p.showIdeal && !ask && h0 <= 0 && !(p.k > 0) ? id.R : 0); } else P.ground(0);
    if (ui.past?.length) drawPast(P, M, ui.past);
    if (s.guess) {
      const x = s.guess.x, d = (V ? 9 : 6) / sc, o = { color: 'text', width: 2.2, alpha: ask ? 1 : 0.5 };
      // Croce sul terreno: in 3D distesa, attorno al punto che la palla toccherebbe.
      const at = (a, b) => (V ? V.p(x + a, -r, b) : [x + a, b]), draw = (...l) => (V ? P.line(l.map(w => V.unproject(...w, 0)), o) : P.line(l, o)), e = V ? 2.4 * d : d;
      draw(at(-d, -e), at(d, e)); draw(at(-d, e), at(d, -e));
    }

    // Piattaforma di lancio (solo se h₀ > 0).
    if (h0 > 0.02) {
      const w = Math.max(1, 26 / sc), xT = V ? -1.3 * r : 0;
      if (!V) flat(P, M, [[-w, 0], [0, 0], [0, h0], [-w, h0]], [[-w, h0], [0, h0]]);
      P.line([[xT, -r], [xT, h0 - r]], { color: 'normal', width: ui.sym === 'h0' ? 4.5 : 3 });
      if (h0 * sc > 30) { const [a, b] = P.S(xT, h0 * 0.2); tex(P, a + 9, b, 'h_0', { size: 18, align: 'left', color: M.vec.normal, halo: M.bg }); }
    }

    // Muro / ostacolo verticale (trascinabile dalla cima).
    if (isWall(p)) {
      const wWall = Math.max(0.5, 14 / sc);
      const xb = V ? p.xw + 3 * r : p.xw + wWall / 2;
      if (!V) flat(P, M, [[p.xw - wWall / 2, 0], [p.xw + wWall / 2, 0], [p.xw + wWall / 2, p.hw], [p.xw - wWall / 2, p.hw]],
        [[p.xw - wWall / 2, p.hw], [p.xw + wWall / 2, p.hw]]);
      if (p.hw * sc > 24) {
        brace(P, [xb, -r], [xb, p.hw - r], symVal(P, 'h_M', uq('m', p.hw, 1)),
          { side: -1, gap: 6, grow: S.grow('braceW', 0.7), color: M.muted, alpha: 0.9 });
      }
      const wc = wallCheck(q, id);
      if (wc && wc.clears && p.showIdeal && !ask && !(p.k > 0)) {
        P.line([[p.xw, p.hw], [p.xw, wc.yW]], { color: 'normal', width: 1.5, dash: [3, 3], alpha: 0.8 });
        P.circle(p.xw, wc.yW, 3.5, { fill: M.vec.normal });
      }
      P.handle(p.xw + r, p.hw - r, ui.active === 'wall');
    }

    // Traiettoria ideale (senza attrito) e, in modalità complementare, anche la seconda parabola (90° − θ).
    if (p.showIdeal && !ask) {
      const f = S.grow('ideal', 1.1), pts = [];
      for (let i = 0; i <= 120; i++) {
        const t = (id.tv - (b?.t ?? 0)) * i / 120;
        pts.push([(b?.x ?? 0) + id.vx * t, (b?.y ?? h0) + id.vy * t - 0.5 * g * t * t]);
      }
      P.line(createPts(pts, f), { color: 'ideal', width: 1.4, dash: [6, 6], alpha: 0.75 });

      if (isComp(p)) {
        const id2 = ideal(q, null, compAngle(q)), pts2 = [];
        for (let i = 0; i <= 120; i++) {
          const t = id2.tv * i / 120;
          pts2.push([id2.vx * t, h0 + id2.vy * t - 0.5 * g * t * t]);
        }
        onLane(z2); P.line(createPts(pts2, f), { color: 'tension', width: 1.4, dash: [6, 6], alpha: 0.75 }); onLane(0);
      }

      const gb = Math.min(1, Math.max(0, (f - 0.55) / 0.45)), dim = S.smooth('dim', [s.t > 0 && !s.landed ? 0.65 : 0.9], 0.25)[0];
      if (id.vy > 0 && id.hmax > 0.05 && !isWall(p)) {
        const ax = (b?.x ?? 0) + id.vx * id.tApex;
        P.line([[ax, 0], [ax, id.hmax]], { color: 'ideal', width: 1, dash: [2, 4], alpha: 0.7 * gb * dim });
        P.circle(ax, id.hmax, 3, { fill: 'muted', alpha: gb });
        if ((id.hmax) * sc > 34) brace(P, [ax, 0], [ax, id.hmax], symVal(P, 'h_{\\mathrm{max}}', uq('m', id.hmax)), { side: 1, grow: gb, alpha: dim, color: M.text });
      }
      if (id.R > 0.05) {
        P.circle(id.R, 0, 3, { fill: 'muted', alpha: gb });
        brace(P, [0, 0], [id.R, 0], symVal(P, 'R', uq('m', id.R)), { side: -1, gap: V ? Math.max(20, P.flat(...V.p(id.R / 2, -r - slabH(r), front(r)))[1] - P.S(id.R / 2, 0)[1] + 8) : 20, grow: gb, alpha: dim, color: M.text });
      }
    }

    if (p.showTrace) {
      const fr = s.t === 0, [px, py] = fr ? [0, h0] : [s.x, s.y], tNow = fr ? 0 : s.t, tv = Math.max(id.tv, 0.2);
      const [, gy] = P.S(0, 0), [bx] = P.S(px, py);
      const gr = S.grow('trace', 0.9);
      const [left] = P.S(sceneRight(q), 0), [, byS] = P.S(px, py), pxs = chartPxs(P, tv, left, gy + 80);
      chartBelow(P, fr ? [] : s.tx, tNow, { top: gy + 80, vmin: 0, vmax: Math.max(id.R, 1), tSpan: tv, color: M.vec.vel, grow: gr, nowV: px, pxs, link: gy + 3 });
      chartRight(P, fr ? [] : s.ty, tNow, { left, vmin: 0, vmax: Math.max(id.hmax, h0, 1), tSpan: tv, color: M.vec.weight, grow: gr, nowV: py, link: [bx + 14, byS], pxs });
    }

    // Scia e secondo proiettile (angoli complementari).
    if (s.b2) {
      onLane(z2); trail(P, s.b2.trail, 'tension', 2.2);
      const [x2, y2] = s.t === 0 ? [0, h0] : [s.b2.x, s.b2.y];
      if (!V) ball(P, x2, y2, { r: 0.16, minPx: 9, color: 'blue' });
      onLane(0);
    }
    trail(P, s.trail, 'vel', 2.5);
    if (p.strobe && (!V || s.strobe.length > 90)) for (const [x, y] of s.strobe) P.circle(x, y, 3.5, { fill: M.body.red, alpha: 0.6 });

    const fresh = s.t === 0, [bx, by] = fresh ? [0, h0] : [s.x, s.y], kB = ui.size('ball') * S.born('ball');
    if (!V) ball(P, bx, by, { r: 0.18 * kB, minPx: 10 * kB, color: 'red' });

    // Vettore v₀ di lancio con angolo θ (anche θ < 0!).
    const L0 = arrowPx(v0, VREF, V0) / sc, tipx = L0 * Math.cos(th), tipy = h0 + L0 * Math.sin(th);
    if (Math.abs(th) > 0.01) {
      angleMark(P, 0, h0, 34, Math.min(0, th), Math.max(0, th), symVal(P, '\\theta', symTeX('angle', Math.round(theta))), { color: M.vec.acc, grow: S.grow('theta', 0.7) });
    }
    P.line([[0, h0], [L0 * 0.9, h0]], { color: 'muted', width: 1, dash: [3, 4], alpha: 0.6 });
    const a0 = fresh ? 1 : 0.4;
    P.arrow(0, h0, tipx, tipy, { color: 'vel', width: fresh ? 3 : 2, alpha: a0, dash: fresh ? null : [5, 4], key: 'v0' });
    tag(P, S, 'v0', [0, h0], [tipx, tipy], 'v_0', M.vec.vel, { side: [-1, th < 0 ? 1 : -1], at: 0.5, alpha: a0 });

    if (isComp(p)) {
      const th2 = compAngle(q) * deg, t2x = L0 * Math.cos(th2), t2y = h0 + L0 * Math.sin(th2);
      onLane(z2);
      P.arrow(0, h0, t2x, t2y, { color: 'tension', width: fresh ? 2.4 : 1.6, alpha: a0 * 0.85, dash: [5, 4], key: 'v0b' });
      tag(P, S, 'v0b', [0, h0], [t2x, t2y], `${Math.round(compAngle(q))}°`, M.vec.tension, { side: [-1, -1], at: 0.72, alpha: a0 * 0.9, size: 14 });
      onLane(0);
    }

    // Vettori istantanei.
    const KV = kOf(Math.hypot(s.vx, s.vy), VREF, VL) * SC / sc;
    if (!fresh) {
      if (p.showComp) {
        dropLines(P, s.x, s.y, { toY: -r, toX: 0, alpha: 0.45 * S.grow('proj', 0.5) });
        const ex = [s.x + KV * s.vx, s.y], ey = [s.x, s.y + KV * s.vy];
        P.arrow(s.x, s.y, ...ex, { color: 'vel', width: 2, dash: [4, 4], key: 'vx', alpha: 0.7 });
        P.arrow(s.x, s.y, ...ey, { color: 'vel', width: 2, dash: [4, 4], key: 'vy', alpha: 0.7 });
        tag(P, S, 'vx', [s.x, s.y], ex, 'v_x', M.vec.vel, { side: [0, s.vy > 0 ? 1 : -1], at: 0.55, alpha: 0.85 });
        tag(P, S, 'vy', [s.x, s.y], ey, 'v_y', M.vec.vel, { side: [-Math.sign(s.vx || 1), 0], at: 0.55, alpha: 0.85 });
      }
      const ev = [s.x + KV * s.vx, s.y + KV * s.vy];
      P.arrow(s.x, s.y, ...ev, { color: 'vel', key: 'v' });
      tag(P, S, 'v', [s.x, s.y], ev, '\\vec v', M.vec.vel);
    }
    // La gravità si vede mentre la si cambia dalla formula, e in volo se le componenti (che la coprirebbero) sono spente.
    if (ui.sym === 'g' || (!ui.snapshot && !fresh && !s.landed && !p.showAcc && !p.showComp)) {
      const [a, b] = P.S(bx, by), L = 16 + 30 * Math.sqrt(p.g / 9.81);
      arrowS(P.ctx, a, b, a, b + L, M.text, { width: 2.8, halo: M.bg });
      tex(P, a - 14, b + L - 6, '\\vec g', { size: 16, color: M.text, halo: M.bg });
    }
    if (p.showAcc && ui.sym !== 'g') {
      const v = Math.hypot(s.vx, s.vy), ax = -p.k * v * s.vx, ay = -p.g - p.k * v * s.vy;
      const KA = kOf(Math.hypot(ax, ay), AREF, A) * SC / sc;
      const ea = [bx + KA * ax, by + KA * ay];
      P.arrow(bx, by, ...ea, { color: 'acc', key: 'acc' });
      tag(P, S, 'acc', [bx, by], ea, p.k > 0 ? '\\vec a' : '\\vec g', M.vec.acc, { side: [Math.sign(s.vx) || 1, 0], at: 1 });
    }
    P.handle(0, h0, ui.active === 'h0');
    P.handle(tipx, tipy, ui.active === 'v0');
  },

  // Condizione mostrata sulla scena: muro superato o no, oppure angolo rispetto a quello di gittata massima.
  regime(s, p) {
    if (asking(s, p)) return null;
    if (s.t > 0 && s.b) return null;   // lancio cambiato in volo: le soglie del lancio non valgono più
    if (isWall(p)) {
      const wc = p.k > 0 ? wallAir(p) : wallCheck(p, ideal(p));
      if (!wc) return null;
      if (wc.clears) return { key: 'over', color: 'normal', title: '\\text{Supera il muro}', why: `y(x_M)=${uq('m', wc.yW)}>h_M=${uq('m', p.hw)}` };
      return wc.reached
        ? { key: 'wall', color: 'weight', title: '\\text{Colpisce il muro}', why: `y(x_M)=${uq('m', wc.yW)}\\le h_M=${uq('m', p.hw)}` }
        : { key: 'short', color: 'weight', title: '\\text{Cade prima del muro}', why: `R<x_M=${uq('m', p.xw)}` };
    }
    if (p.k > 0) return { key: 'air', color: 'friction', title: '\\text{Con l’aria non è più una parabola}', why: `k=${tn(p.k, 3)}` };
    if (isComp(p)) return p.h0 > 0
      ? { key: 'compNo', color: 'weight', title: '\\text{Gittate diverse}', why: `${CT('normal', 'h_0')}=${uq('m', p.h0)}>0` }
      : { key: 'comp', color: 'vel', title: '\\text{Stessa gittata}', why: `${TH()}+\\theta'=90°` };
    if (p.theta === 90) return { key: 'vert', color: 'vel', title: '\\text{Lancio verticale}', why: 'v_{0x}=0' };
    if (p.theta <= 0) return p.h0 <= 0 ? null : p.theta === 0
      ? { key: 'horiz', color: 'vel', title: '\\text{Lancio orizzontale}', why: 'v_{0y}=0' }
      : { key: 'down', color: 'weight', title: '\\text{Lancio verso il basso}', why: 'v_{0y}<0' };
    // Angolo di gittata massima da quota h₀: tan θ* = v₀ / √(v₀² + 2 g h₀), cioè 45° da terra.
    const best = Math.atan(p.v0 / Math.sqrt(p.v0 ** 2 + 2 * p.g * p.h0)) / deg, B = symTeX('angle', best, 1), A = `${TH()}=${symTeX('angle', p.theta)}`;
    if (Math.abs(p.theta - best) <= 0.5) return { key: 'max', color: 'acc', title: '\\text{Gittata massima}', why: `${TH()}\\approx ${B}` };
    return p.theta < best
      ? { key: 'flat', color: 'vel', title: '\\text{Tiro teso: alzando }\\theta\\text{ va più lontano}', why: `${A}<${B}` }
      : { key: 'high', color: 'vel', title: '\\text{Tiro alto: alzando }\\theta\\text{ cade più vicino}', why: `${A}>${B}` };
  },

  formulas(s, p) {
    const list = this.lines(s, p);
    return asking(s, p) ? list.map(f => (f.key && !f.law ? { ...f, key: false } : f)) : list;   // in lezione, niente risultati prima della prova
  },

  // law: true — le due leggi orarie che, dov'è attiva, scrive la formula trascinabile.
  lines(s, p) {
    const b = s.t > 0 ? s.b : null, id = ideal(p, b), id0 = b ? ideal(p) : id, v = Math.hypot(s.vx, s.vy);
    const V = x => C('vel', x), G = C('acc', 'g');
    const sg = val => (val < 0 ? '-' : '+');
    const wc = isWall(p) ? (p.k > 0 ? wallAir(p) : wallCheck(p, id0)) : null;
    const id2 = isComp(p) ? ideal(p, null, compAngle(p)) : null;

    return [
      { h: 'Condizioni iniziali' },
      { tex: `${V('v_{0x}')}=${V('v_0')}\\cos\\theta=${uq('m/s', id0.vx)}` },
      { tex: `${V('v_{0y}')}=${V('v_0')}\\sin\\theta=${uq('m/s', id0.vy)}` },
      p.scene === 'comp' && !isComp(p) && { tex: `\\theta\\le 0:\\ \\text{nessun angolo complementare da confrontare}`, cls: 'warn' },
      isComp(p) && { h: 'Confronto angoli complementari' },
      isComp(p) && { key: true, tex: `\\theta=${p.theta}°:\\ t_{\\text{volo}}=${uq('s', id0.tv)}\\quad h_{\\max}=${uq('m', id0.hmax)}\\quad R=${uq('m', id0.R)}` },
      isComp(p) && { key: true, tex: `\\theta'=${compAngle(p)}°:\\ t_{\\text{volo}}=${uq('s', id2.tv)}\\quad h_{\\max}=${uq('m', id2.hmax)}\\quad R=${uq('m', id2.R)}` },
      isWall(p) && wc && { h: wc.air ? 'Passaggio sul muro (con l\'aria)' : 'Passaggio sul muro' },
      isWall(p) && wc && (!wc.air || wc.reached) && { key: true, tex: `t_M=${wc.air ? '' : '\\dfrac{x_M}{v_{0x}}='}${uq('s', wc.tW)}\\qquad y(x_M)=${uq('m', wc.yW)}` },
      isWall(p) && wc && (wc.clears
        ? { key: true, tex: `y(x_M)>h_M:\\ \\text{supera il muro di } ${uq('m', wc.dh)}`, cls: 'ok' }
        : { key: true, tex: wc.reached ? `y(x_M)\\le h_M:\\ \\text{colpisce il muro!}` : `R<x_M:\\ \\text{cade prima del muro}`, cls: 'warn' }),
      !isComp(p) && { h: b ? 'Leggi orarie dopo il cambio' : 'Leggi orarie' },
      b && !isComp(p) && { tex: `\\tau=t-${uq('s', b.t)}\\quad\\text{(tempo dal cambio)}` },
      b && !isComp(p) && { key: true, tex: `${V('x')}=${un('m', b.x)}+${un('m/s', id.vx)}\\,\\tau` },
      b && !isComp(p) && { key: true, tex: `${V('y')}=${un('m', b.y)}${sg(id.vy)}${un('m/s', Math.abs(id.vy))}\\,\\tau-${C('acc', un('m/s²', p.g / 2, 3))}\\,\\tau^2` },
      !b && !isComp(p) && { key: !isWall(p), law: true, tex: `${V('x(t)')}=${un('m/s', id.vx)}\\,t` },
      !b && !isComp(p) && { key: !isWall(p), law: true, tex: `${V('y(t)')}=${un('m', p.h0, 1)}${sg(id.vy)}${un('m/s', Math.abs(id.vy))}\\,t-${C('acc', un('m/s²', p.g / 2, 3))}\\,t^2` },
      !isComp(p) && { h: p.k > 0 ? 'Previsioni ideali (senza aria)' : 'Previsioni' },
      !isComp(p) && !b && { tex: `t_{\\text{volo}}=\\dfrac{${V('v_{0y}')}+\\sqrt{${V('v_{0y}^2')}+2${G}h_0}}{${G}}=${uq('s', id.tv)}` },
      !isComp(p) && !b && { tex: id.vy > 0 ? `h_{\\max}=h_0+\\dfrac{${V('v_{0y}^2')}}{2${G}}=${uq('m', id.hmax)}` : `h_{\\max}=h_0=${uq('m', id.hmax)}` },
      p.scene === 'free' && !b && { tex: `${V('v_f')}=\\sqrt{${V('v_0^2')}+2${G}h_0}=${uq('m/s', Math.sqrt(p.v0 ** 2 + 2 * p.g * p.h0))}` },
      !isComp(p) && !b && p.theta < 90 && { tex: `y=h_0+x\\tan\\theta-\\dfrac{${G}\\,x^2}{2${V('v_0^2')}\\cos^2\\theta}` },
      !isComp(p) && { key: !isWall(p), tex: `R=${b ? '' : `${V('v_{0x}')}\\,${CT('applied', 't_{\\text{volo}}')}=`}${uq('m', id.R)}` },
      { h: s.hitWall ? 'Urto contro il muro' : s.landed ? 'All\'atterraggio' : 'Istante attuale' },
      { tex: `t=${uq('s', s.t)}\\qquad x=${uq('m', s.x)}\\qquad y=${uq('m', s.y)}` },
      { tex: `${V('v_x')}=${un('m/s', s.vx)}\\quad ${V('v_y')}=${un('m/s', s.vy)}\\quad |${V('\\vec v')}|=${uq('m/s', v)}` },
      p.k > 0 && s.landed && !s.hitWall && { tex: `\\text{gittata reale } ${uq('m', s.x)}\\ \\ (${tn(100 * s.x / id.R, 0)}\\%\\text{ dell'ideale})`, cls: 'warn' },
    ].filter(Boolean);
  },

  // Le formule che si possono dimostrare: «Deriva» le elenca, la lezione ne richiama alcune con l'id.
  derivation(p) {
    const { hmax: h1, R } = ideal(p), v0 = CT('vel', 'v_0'), v0y = CT('vel', 'v_{0y}'), g = CT('acc', 'g');
    // Sopra il vertice della traiettoria (la camera abbassa la scena se serve spazio).
    const hmax = Math.max(h1, isComp(p) ? ideal(p, null, compAngle(p)).hmax : 0, isWall(p) ? p.hw : 0);
    const at = { anchor: [R / 2, hmax], side: 'above', rows: 3 };
    const gitt = `R = \\frac{${v0}^2 \\sin(2\\theta)}{${g}}`;
    const alt = `h_{\\mathrm{max}} = h_0 + \\frac{${v0}^2 \\sin^2\\theta}{2 ${g}}`;
    const volo = `t_{\\mathrm{volo}} = \\frac{${v0y} + \\sqrt{${v0y}^2 + 2 ${g} h_0}}{${g}}`;
    const traj = `y = h_0 + x \\tan\\theta - \\frac{${g} x^2}{2 ${v0}^2 \\cos^2\\theta}`;
    const vf = `v_f = \\sqrt{${v0}^2 + 2 ${g} h_0}`;
    return [
      { id: 'R', title: 'Gittata (arrivo alla quota di partenza)', result: gitt, ...at, steps: [
        { tex: `y(t) = ${v0} \\sin\\theta \\ t - \\frac{1}{2} ${g} t^2 = 0`, note: 'All’atterraggio la quota torna a zero (h₀ = 0)' },
        { tex: `t_{\\mathrm{volo}} = \\frac{2 ${v0} \\sin\\theta}{${g}}`, note: 'Ricaviamo il tempo di volo' },
        { tex: `R = ${v0} \\cos\\theta \\cdot t_{\\mathrm{volo}}`, note: 'La gittata è lo spostamento orizzontale' },
        { tex: `R = ${v0} \\cos\\theta \\cdot \\frac{2 ${v0} \\sin\\theta}{${g}}`, note: 'Sostituiamo il tempo di volo' },
        { indicate: '2', note: 'Applichiamo l’identità 2 sin θ cos θ = sin(2θ)' },
        { tex: gitt, note: 'Massima per 2θ = 90°, cioè θ = 45°' },
        { box: gitt, note: 'Formula della gittata' },
      ] },
      { id: 'hmax', title: 'Altezza massima', result: alt, ...at, steps: [
        { tex: `v_y(t) = ${v0} \\sin\\theta - ${g} t = 0`, note: 'Nel punto più alto la velocità verticale si annulla' },
        { tex: `t_s = \\frac{${v0} \\sin\\theta}{${g}}`, note: 'Ricaviamo il tempo di salita' },
        { tex: `h_{\\mathrm{max}} = h_0 + ${v0} \\sin\\theta \\ t_s - \\frac{1}{2} ${g} t_s^2`, note: 'La quota in quell’istante' },
        { tex: `h_{\\mathrm{max}} = h_0 + \\frac{${v0}^2 \\sin^2\\theta}{${g}} - \\frac{${v0}^2 \\sin^2\\theta}{2 ${g}}`, note: 'Sostituiamo il tempo di salita' },
        { tex: alt, note: 'Uno meno un mezzo fa un mezzo' },
        { box: alt, note: 'Conta solo la componente verticale della velocità' },
      ] },
      { id: 'tvolo', title: 'Tempo di volo', result: volo, ...at, steps: [
        { tex: `y(t) = h_0 + ${v0y} t - \\frac{1}{2} ${g} t^2 = 0`, note: 'Il corpo tocca terra quando la quota è zero' },
        { tex: `${g} t^2 - 2 ${v0y} t - 2 h_0 = 0`, note: 'Moltiplichiamo per −2: è un’equazione di secondo grado in t' },
        { tex: `t = \\frac{${v0y} \\pm \\sqrt{${v0y}^2 + 2 ${g} h_0}}{${g}}`, note: 'Formula risolutiva' },
        { tex: volo, note: 'Il segno meno darebbe un tempo negativo: si tiene il più' },
        { box: volo, note: 'Con h₀ = 0 resta il doppio del tempo di salita' },
      ] },
      { id: 'traj', title: 'Equazione della traiettoria', result: traj, ...at, steps: [
        { tex: `x = ${v0} \\cos\\theta \\ t`, note: 'Moto orizzontale: uniforme' },
        { tex: `t = \\frac{x}{${v0} \\cos\\theta}`, note: 'Ricaviamo il tempo' },
        { tex: `y = h_0 + ${v0} \\sin\\theta \\ t - \\frac{1}{2} ${g} t^2`, note: 'Moto verticale: uniformemente accelerato' },
        { tex: traj, note: 'Sostituiamo il tempo: seno diviso coseno è la tangente' },
        { box: traj, note: 'y dipende da x al quadrato: è una parabola' },
      ] },
      { id: 'vf', title: 'Velocità d’impatto', result: vf, ...at, steps: [
        { tex: `\\frac{1}{2} m v_f^2 = \\frac{1}{2} m ${v0}^2 + m ${g} h_0`, note: 'Senza aria l’energia meccanica si conserva' },
        { tex: `v_f^2 = ${v0}^2 + 2 ${g} h_0`, note: 'La massa si semplifica' },
        { tex: vf, note: 'L’angolo di lancio non compare' },
        { box: vf, note: 'Stessa velocità d’impatto, comunque si lanci' },
      ] },
    ];
  },

  // Lezione guidata (core/guide.js): ogni passo prepara la scena e dice che cosa guardare.
  lesson: {
    base: { v0: 18, theta: 50, h0: 0, g: 9.81, k: 0, showComp: true, showAcc: false, showIdeal: true, strobe: false, showTrace: false },
    steps: [
      { title: 'Dove cade?', set: { ask: true },
        say: 'Il corpo parte a 18 m/s, con un angolo di 50°.',
        goal: { ask: 'Tocca il terreno nel punto in cui pensi che cada.', only: [], test: (p, s) => !!s.guess && s.landed,
          tap(wx, wy, s) { if (s.t > 0) return false; if (view3) [wx] = view3.unproject(wx, wy, 0); s.guess = { x: Math.max(0, wx) }; return true; },
          ok(p, s) { const g = s.guess?.x ?? s.x; return Math.abs(g - s.x) < 0.03 * s.x ? `Preciso: ${symText('length', s.x)}.` : `Avevi detto ${symText('length', g)}, cade a ${symText('length', s.x)}. Vediamo perché.`; } } },
      { title: 'Due moti in uno', play: true, sym: 'v0',
        say: 'Un lancio sembra un moto solo, ma sono due. Le frecce tratteggiate li separano: $[vel v_x]$ in orizzontale, $[vel v_y]$ in verticale.' },
      { title: 'In orizzontale: velocità costante', play: true, set: { strobe: true },
        say: 'Un puntino ogni 0,25 s. In orizzontale la distanza fra uno e l’altro è sempre la stessa: nessuna forza spinge di lato, quindi $[vel v_x]$ non cambia.' },
      { title: 'In verticale: comanda la gravità', play: true, set: { showAcc: true }, sym: 'g',
        say: 'Ogni secondo $[vel v_y]$ perde 9,81 m/s. Salendo si accorcia, scendendo si allunga verso il basso; $[acc \\vec g]$ resta sempre uguale.' },
      { title: 'Il punto più alto', play: true, stop: s => s.vy <= 0, derive: 'hmax',
        say: 'In cima $[vel v_y]=0$, ma il corpo non è fermo: $[vel v_x]$ c’è ancora. Da qui si ricava l’altezza massima.' },
      { title: 'La gittata massima', sym: 'theta', derive: 'R',
        say: 'La gittata $R$ dipende dall’angolo: troppo basso cade subito, troppo alto torna quasi dov’era.',
        goal: { ask: 'Prova tu: trascina $[acc \\theta]$ finché $R$ è la più grande possibile.', only: ['theta'], test: p => Math.abs(p.theta - 45) <= 3,
          ok: 'Ci sei: il massimo è a 45°, dove $\\sin 2\\theta = 1$, il valore più grande che può avere.' } },
      { title: 'Due angoli, stessa gittata', set: { theta: 30 }, sym: 'theta', derive: 'R',
        say: 'Con $\\theta = 30^\\circ$ il corpo arriva a 28,6 m.',
        goal: { ask: 'Prova tu: trascina $[acc \\theta]$ e trova un altro angolo che arriva nello stesso punto.', only: ['theta'], test: p => Math.abs(p.theta - 60) <= 3,
          ok: 'Ci sei, 60°: due angoli che sommati fanno 90° hanno la stessa gittata.' } },
      { title: 'Lancio orizzontale', play: true, set: { v0: 10, theta: 0, h0: 20 }, derive: 'tvolo',
        say: 'Lanciato in orizzontale da 20 m, il corpo cade in 2,02 s: lo stesso tempo che impiegherebbe lasciato cadere da fermo.' },
      { title: 'E con l’aria?', play: true, set: { v0: 25, theta: 45, k: 0.02 }, sym: 'k',
        say: 'La linea tratteggiata è il volo ideale. L’aria frena il corpo: arriva più vicino e scende più ripido di come è salito.' },
    ],
  },

  theory: `
<h2>Moto parabolico</h2>
<p>Un corpo lanciato con velocità iniziale $\\vec v_0$, inclinata di un angolo $\\theta$ sull'orizzontale (positivo verso l'alto, negativo verso il basso da un'altezza $h_0 &gt; 0$), descrive una <b>parabola</b>.</p>
<p>Nel modello in 3D le distanze e le quote sono in scala; palla e lanciatore sono ingranditi, altrimenti non si vedrebbero. La quota $y$ è quella del centro della palla rispetto a quando è a terra, e l'ombra a piombo sul terreno segna la sua $x$.</p>

<h3>Leggi orarie ed equazione della traiettoria</h3>
$$x(t) = v_0\\cos\\theta\\,t \\qquad y(t) = h_0 + v_0\\sin\\theta\\,t - \\tfrac12 g t^2$$
$$y(x) = h_0 + x\\tan\\theta - \\frac{g}{2 v_0^2 \\cos^2\\theta}\\,x^2$$

<h3>Gittata e angoli complementari</h3>
<p>Da quota zero ($h_0 = 0$) senza aria:</p>
$$t_{\\text{volo}} = \\frac{2 v_0 \\sin\\theta}{g} \\qquad h_{\\max} = \\frac{v_0^2 \\sin^2\\theta}{2g} \\qquad R = \\frac{v_0^2 \\sin 2\\theta}{g}$$
<div class="box">Due angoli <b>complementari</b> ($\\theta$ e $90^\\circ - \\theta$, per esempio 30° e 60°) danno la <b>stessa gittata</b> $R$, perché $\\sin 2\\theta = \\sin(180^\\circ - 2\\theta)$, ma l'angolo più alto resta in volo più a lungo e raggiunge un'altezza maggiore.</div>

<h3>Superare un muro o colpire un bersaglio</h3>
<p>Per verificare se il proiettile supera un ostacolo alto $h_M$ posto a distanza $x_M$, si calcola l'istante di passaggio $t_M = x_M / (v_0\\cos\\theta)$ e la quota $y(x_M) = y(t_M)$: passa sopra se e solo se $y(x_M) &gt; h_M$.</p>

<h3>Lancio verso il basso ($\\theta &lt; 0$)</h3>
<p>Se si lancia da un'altezza $h_0 &gt; 0$ verso il basso, $v_{0y} = v_0\\sin\\theta &lt; 0$: il corpo non sale, la quota massima è $h_0$ e il tempo di volo resta $t_{\\text{volo}} = (v_{0y} + \\sqrt{v_{0y}^2 + 2gh_0})/g$.</p>

<h3>Prova con la simulazione</h3>
<ol>
  <li>Scegli «Superare un muro» e trascina la cima del muro verso l'alto fino a farlo colpire dal proiettile.</li>
  <li>Con «Angoli complementari (30° e 60°)» osserva che i due proiettili atterrano nello stesso punto in tempi diversi; poi aggiungi un po' d'aria ($k = 0{,}01$): la simmetria si rompe.</li>
  <li>Prova «Lancio verso il basso (−30°)» e confronta il tempo di volo con quello del lancio orizzontale dalla stessa altezza.</li>
</ol>

<h3>Esercizi</h3>
<details><summary>1. Un pallone viene calciato a 22 m/s a 50°. Supera un muro alto 10 m distante 22 m?</summary>
<p>$v_{0x} = 14{,}14$ m/s, $t_M = 22/14{,}14 = 1{,}56$ s; $y(22) = 16{,}85 \\cdot 1{,}56 - 4{,}905 \\cdot 1{,}56^2 \\approx 14{,}35$ m $&gt; 10$ m: supera il muro di $4{,}35$ m.</p></details>
<details><summary>2. Un sasso è lanciato verso il basso a $-30^\\circ$ con $v_0 = 14$ m/s da $h_0 = 25$ m. Dopo quanto tempo tocca terra?</summary>
<p>$v_{0y} = -7$ m/s; $t_{\\text{volo}} = (-7 + \\sqrt{49 + 2 \\cdot 9{,}81 \\cdot 25})/9{,}81 \\approx 1{,}66$ s.</p></details>
<details><summary>3. Con $v_0 = 20$ m/s da $h_0 = 0$, confronta $h_{\\max}$ e $R$ per 30° e 60°.</summary>
<p>Entrambi danno $R \\approx 35{,}3$ m; a 30° $h_{\\max} \\approx 5{,}1$ m, a 60° $h_{\\max} \\approx 15{,}3$ m (il triplo).</p></details>
`,
};
