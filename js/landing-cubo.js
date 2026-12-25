// La scena d'apertura della Home. Un solo congegno: un'asse incernierata con una molla alla base, su un banco, e una vasca sotto il suo estremo.
// La molla lancia il cubo sempre con la stessa velocità: se l'asse è poco inclinata il cubo supera la cima e cade in acqua.
// Scorrendo, l'asse si abbassa e la molla aggancia il cubo; poi lo lascia, e il cubo scivola oltre il bordo e galleggia.
// Unità della scena: 10 cm. Il tempo è rallentato di √10, così nella scena g vale 9,81 unità/s² e tutte le grandezze scritte sono quelle vere (SI).
import { Camera } from './core/camera.js';
import { Painter } from './core/render.js';
import { View3D } from './core/view3d.js';
import { tex } from './core/manim.js';
import { degTeX } from './core/annot.js';
import * as m3 from './core/manim3d.js';
import { solidScene } from './core/solid3d.js';
import { fluidTank, liquid } from './core/fluid3d.js';

const calm = matchMedia('(prefers-reduced-motion: reduce)'), clamp = (v, a, b) => Math.min(b, Math.max(a, v)), mix = (a, b, t) => a + (b - a) * t;
const smooth = t => { t = clamp(t, 0, 1); return t * t * t * (t * (6 * t - 15) + 10); };
// Numero scritto all'italiana; arrotondato, e senza lo zero negativo.
const it = (v, d = 1) => { const t = Math.abs(v).toFixed(d); return (v < 0 && +t ? '−' : '') + t.replace('.', ','); };

const $ = id => document.getElementById(id), DEG = Math.PI / 180, root = document.documentElement;

/* ---------- Congegno e fisica ---------- */
// Tutto si integra: nessuna traiettoria è scritta a mano. Senza attrito sull'asse; la molla è ideale.
const G = 9.81, A = 0.9;                                  // gravità; spigolo del cubo
const RHO = 600, M = RHO * (A / 10) ** 3, K = 80;         // legno, massa (kg), costante della molla (N/m)
const W2 = K / M / 10;                                    // k/m nel tempo rallentato
const H = 3.05, TH = 0.17, L = 7, S0 = 2.3;               // banco, spessore e lunghezza dell'asse, molla a riposo (s = faccia del cubo verso la molla)
const V0 = Math.sqrt(2 * G * Math.sin(21 * DEG) * 3);     // velocità con cui la molla lancia il cubo: sempre la stessa. A 21° sale di 3 unità, alle altre pendenze di V0²/(2 g sin α)
const EDGE_S = L - A / 2;                                 // oltre qui il baricentro è fuori dall'asse: il cubo si ribalta e cade
const TL = 5.8, TR = 10.2, TW = TR - TL, TX = (TL + TR) / 2, TD = 2.3, TB = 0.14, TT = 0.05, TLEV = 1.95, THH = 2.55, RIM = TB + THH;   // vasca, sotto l'estremo dell'asse
const SUB = A * RHO / 1000;                               // immersione all'equilibrio
const E = 0.1 * A, INERT = A * A / 6;                     // baricentro un po' sotto il centro (cubo zavorrato: un cubo omogeneo galleggerebbe storto); momento d'inerzia / massa
const DRAG = 0.5 * 1.05 / 0.6 / A, WAVES = 1.4;           // resistenza dell'acqua: ½ C S ρ v² con C = 1,05 (cubo), più un poco per le onde che si allontanano
const sim = {
  alpha: 21, low: 0,                                      // pendenza scelta; quanto l'asse è abbassata (0 → 1)
  on: true, s: S0, v: V0, hook: false, load: 0, from: 0,  // sull'asse: ascissa, velocità, agganciato alla molla, carica in corso
  x: 0, y: 0, th: 0, vx: 0, vy: 0, w: 0,                  // libero: baricentro, angolo, velocità
  wet: 0, sub: 0, lev: TB + TLEV, wave: 0, t: 0, late: 0,
};
const tilt = () => sim.alpha * DEG * (1 - smooth(sim.low));
const frame0 = a => ({ O: [0, H + TH / 2], d: [Math.cos(a), Math.sin(a)], n: [-Math.sin(a), Math.cos(a)] });
const onPlank = (q, s, h = TH / 2 + A / 2) => [q.O[0] + q.d[0] * (s + A / 2) + q.n[0] * h, q.O[1] + q.d[1] * (s + A / 2) + q.n[1] * h];
// Di quanto va compressa la molla perché il cubo la lasci a V0: ½ k c² − m g sin α · c = ½ m V0².
const squeeze = a => { const g = G * Math.sin(a); return (g + Math.sqrt(g * g + W2 * V0 * V0)) / W2; };

// Parte immersa della sezione: poligono sotto il pelo libero → area e baricentro della spinta.
function dipped(P, lev) {
  const q = []; for (let i = 0; i < 4; i++) { const a = P[i], b = P[(i + 1) % 4]; if (a[1] <= lev) q.push(a); if ((a[1] - lev) * (b[1] - lev) < 0) { const t = (lev - a[1]) / (b[1] - a[1]); q.push([a[0] + (b[0] - a[0]) * t, lev]); } }
  let S = 0, cx = 0, cy = 0; for (let i = 0; i < q.length; i++) { const a = q[i], b = q[(i + 1) % q.length], k = a[0] * b[1] - b[0] * a[1]; S += k; cx += (a[0] + b[0]) * k; cy += (a[1] + b[1]) * k; }
  S /= 2; return Math.abs(S) < 1e-9 ? [0, 0, 0] : [Math.abs(S), cx / 6 / S, cy / 6 / S];
}
const corners = () => { const c = Math.cos(sim.th), n = Math.sin(sim.th), h = A / 2; return [[-h, -h + E], [h, -h + E], [h, h + E], [-h, h + E]].map(([u, v]) => [sim.x + c * u - n * v, sim.y + n * u + c * v]); };
const centre = () => [sim.x - Math.sin(sim.th) * E, sim.y + Math.cos(sim.th) * E];
// Un passo del corpo rigido: gravità, spinta di Archimede, resistenza dell'acqua, appoggi (bordo dell'asse, vetri, fondo).
function rigid(d, q) {
  let fx = 0, fy = -G, m = 0; const P = corners(), c = Math.cos(sim.th), n = Math.sin(sim.th), h = A / 2;
  const push = (px, py, nx, ny, pen) => {
    const rx = px - sim.x, ry = py - sim.y, vn = (sim.vx - sim.w * ry) * nx + (sim.vy + sim.w * rx) * ny, f = Math.max(0, 3000 * pen - 60 * vn);
    fx += f * nx; fy += f * ny; m += rx * f * ny - ry * f * nx;
  };
  const point = (px, py) => {   // uno spigolo fermo (bordo dell'asse, orlo della vasca) contro le facce del cubo
    const [gx, gy] = centre(), u = (px - gx) * c + (py - gy) * n, v = -(px - gx) * n + (py - gy) * c; if (Math.abs(u) >= h || Math.abs(v) >= h) return;
    const o = [[v + h, -n, c], [h - v, n, -c], [u + h, c, n], [h - u, -c, -n]].sort((a, b) => a[0] - b[0])[0]; push(px, py, o[1], o[2], o[0]);
  };
  point(q.O[0] + q.d[0] * L + q.n[0] * TH / 2, q.O[1] + q.d[1] * L + q.n[1] * TH / 2); point(TL, RIM); point(TR, RIM);
  for (const [x, y] of P) {
    const dx = x - q.O[0], dy = y - q.O[1], along = dx * q.d[0] + dy * q.d[1], up = dx * q.n[0] + dy * q.n[1] - TH / 2;
    if (along > 0 && along < L && up < 0 && up > -TH) up > -TH / 2 ? push(x, y, q.n[0], q.n[1], -up) : push(x, y, -q.n[0], -q.n[1], up + TH);
    if (y < RIM) { if (x < TL && x > TL - 0.7) push(x, y, 1, 0, TL - x); if (x > TR && x < TR + 0.7) push(x, y, -1, 0, x - TR); if (y < TB) push(x, y, 0, 1, TB - y); }
  }
  let [S, bx, by] = sim.x > TL - 0.6 ? dipped(P, sim.lev) : [0, 0, 0];
  if (S > 0) {
    const part = S / (A * A), v = Math.hypot(sim.vx, sim.vy), up = G * S / (SUB * A); fy += up; m += (bx - sim.x) * up;
    const k = part * (DRAG * v + WAVES); fx -= k * sim.vx; fy -= k * sim.vy; m -= part * INERT * (3 * Math.abs(sim.w) + 1.6) * sim.w;
  }
  sim.sub = S / A; sim.lev = TB + TLEV + S * A / (TW * TD);   // l'acqua sale di quanto ne sposta il cubo
  sim.vx += fx * d; sim.vy += fy * d; sim.w += m / INERT * d; sim.x += sim.vx * d; sim.y += sim.vy * d; sim.th += sim.w * d;
}
// Arrivato quasi fermo sul bordo, il cubo può dondolare e tornare indietro: se è di nuovo in piano sull'asse, riprende a scivolare.
function regain(q, a) {
  const [x, y] = centre(), dx = x - q.O[0], dy = y - q.O[1], along = dx * q.d[0] + dy * q.d[1], up = dx * q.n[0] + dy * q.n[1] - (TH + A) / 2;
  if (along < L - 0.04 && along > 0 && Math.abs(up) < 0.03 && Math.abs(sim.th - a) < 0.03 && sim.vx * q.d[0] + sim.vy * q.d[1] < 0) Object.assign(sim, { on: true, s: along - A / 2, v: sim.vx * q.d[0] + sim.vy * q.d[1] });
}
function leave(q) {   // il baricentro ha superato il bordo: da qui il cubo è libero, con la velocità che ha
  const c = onPlank(q, sim.s), a = Math.atan2(q.d[1], q.d[0]); Object.assign(sim, { on: false, hook: false, th: a, x: c[0] + Math.sin(a) * E, y: c[1] - Math.cos(a) * E, vx: q.d[0] * sim.v, vy: q.d[1] * sim.v, w: 0, wet: 0 });
}
// Il cubo di nuovo sulla molla, compresso e pronto a ripartire.
const onSpring = (low, hook) => { Object.assign(sim, { on: true, low, hook, v: 0, sub: 0, lev: TB + TLEV, wet: 0, late: 0, load: 0.35 }); sim.s = S0 - (hook ? 0.9 : squeeze(tilt())); sim.from = sim.s; };
const afloat = () => { Object.assign(sim, { on: false, hook: false, low: 1, x: TX, th: 0, vx: 0, vy: 0, w: 0, wet: 9, sub: SUB }); sim.lev = TB + TLEV + SUB * A * A / (TW * TD); sim.y = sim.lev - SUB + A / 2 - E; };
let fade = null;   // richiesta di dissolvenza: la nuova disposizione
const redo = f => { if (!fade) fade = f; };
function step(dt, scene) {
  sim.t += dt; const h = 1 / 1200;
  // Cosa fa il congegno secondo la scena. Il cubo cambia posto solo sulle sue gambe, o con una dissolvenza se è già in acqua.
  if (scene <= 1) {
    if (sim.on && (sim.low > 0 || sim.hook)) { sim.low = Math.max(0, sim.low - dt / 1.1); if (sim.low === 0) { sim.hook = false; if (sim.s < S0) { sim.load = 0.45; sim.from = sim.s; } } }
    if (!sim.on && (sim.wet > 2.8 || sim.low > 0)) redo(() => onSpring(0, false));
  } else {
    if (sim.on && !sim.hook && sim.low < 1) { if (sim.s <= S0) sim.hook = true; else if ((sim.late += dt) > 1.3) redo(() => onSpring(1, true)); }   // la molla lo aggancia quando lo tocca
    if (sim.on && sim.hook) { sim.load = 0; sim.low = Math.min(1, sim.low + dt / 1.2); }
    if (!sim.on && sim.low < 1) redo(scene === 2 ? () => onSpring(1, true) : afloat);
    if (!sim.on && scene === 2) redo(() => onSpring(1, true));
  }
  for (let left = dt; left > 0; left -= h) {
    const d = Math.min(h, left), a = tilt(), q = frame0(a);
    if (!sim.on) { if (held !== 'gPush') { rigid(d, q); if (sim.sub === 0) regain(q, a); } if (sim.sub > 0) sim.wet += d; continue; }
    if (held === 'gPull') continue;
    if (sim.load > 0) {   // la molla viene caricata piano, poi scatta
      const c = S0 - (sim.hook ? 0.9 : squeeze(a)); sim.load -= d; sim.s = mix(c, sim.from, smooth(sim.load / 0.45)); sim.v = 0; if (sim.load <= 0) sim.s = c; continue;
    }
    const was = sim.s; sim.v += (-G * Math.sin(a) + (sim.hook || sim.s < S0 ? W2 * (S0 - sim.s) : 0)) * d; sim.s += sim.v * d;
    if (was < S0 && sim.s >= S0) {
      if (!sim.hook) sim.v = V0;                          // a pendenza ferma è già così (l'energia si conserva): serve se la si cambia a metà corsa
      else if (scene === 3 && sim.low === 1) { if (sim.v > 3.4) sim.hook = false; else { sim.load = 0.45; sim.from = sim.s; } }   // scorrendo all'acqua la molla lo lascia andare
    }
    if (sim.s >= EDGE_S) leave(q);
  }
  sim.wave = mix(sim.wave, sim.sub > 0 && !sim.on ? clamp(Math.hypot(sim.vx, sim.vy) * 0.6, 0, 1) : 0, 1 - Math.exp(-dt * 3));
}

/* ---------- Disposizione dei pezzi ---------- */
function pose() {
  const a = tilt(), q = frame0(a), c = sim.on ? onPlank(q, sim.s) : centre();
  return { a, ...q, c, ang: sim.on ? a : sim.th, end: sim.hook ? sim.s : Math.min(S0, sim.on ? sim.s : S0), lev: sim.on ? TB + TLEV : sim.lev };
}
const TOP = 5.65;   // estremo destro del tavolo: l'asse sporge sopra la vasca
const boxes = q => [
  { c: [(TOP - 0.55) / 2, H - 0.11, 0], s: [TOP + 0.55, 0.22, 2.3], color: 'solid' },                                   // tavolo: ripiano e due fianchi
  { c: [0.1, (H - 0.22) / 2, 0], s: [0.2, H - 0.22, 2.0], color: 'solid' }, { c: [TOP - 0.4, (H - 0.22) / 2, 0], s: [0.2, H - 0.22, 2.0], color: 'solid' },
  { c: [q.O[0] + q.d[0] * (L / 2 - 0.15), q.O[1] + q.d[1] * (L / 2 - 0.15), 0], s: [L + 0.3, TH, 1.7], ang: q.a, color: 'steel' },
  { c: [q.O[0] - q.d[0] * 0.17 + q.n[0] * 0.62, q.O[1] - q.d[1] * 0.17 + q.n[1] * 0.62, 0], s: [0.2, 1.24, 1.7], ang: q.a, color: 'steel' },
  { c: [...q.c, 0], s: [A, A, A], ang: q.ang, color: root.dataset.theme === 'dark' ? '#c08d57' : '#c2935c', mat: 'wood' },
  { c: [TX, TB / 2, 0], s: [TW + 2 * TT + 0.1, TB, TD + 2 * TT + 0.1], color: 'solid' },
];
function solids(q) {
  const e = [q.O[0] + q.d[0] * q.end + q.n[0] * (TH / 2 + A / 2), q.O[1] + q.d[1] * q.end + q.n[1] * (TH / 2 + A / 2)], b = [q.O[0] + q.n[0] * (TH / 2 + A / 2) - q.d[0] * 0.07, q.O[1] + q.n[1] * (TH / 2 + A / 2) - q.d[1] * 0.07];
  const top = L * 0.7, P = [q.O[0] + q.d[0] * top - q.n[0] * TH / 2, q.O[1] + q.d[1] * top - q.n[1] * TH / 2], up = P[1] - H > 0.12, bars = [-0.62, 0.62].map(z => ({ a: [P[0], up ? H : H - 0.15, z], b: [P[0], up ? P[1] : H - 0.08, z], r: 0.055, color: 'steel' }));   // ad asse abbassata i puntelli rientrano nel ripiano
  // Le forme sono sempre le stesse, in ogni scena: se il loro numero cambiasse, lo shader si ricompilerebbe a metà del moto.
  return { boxes: boxes(q), bars, springs: [{ a: b, b: [e[0] - q.d[0] * 0.02, e[1] - q.d[1] * 0.02], r: 0.3, n: 9, wire: 0.05, color: 'steel' }], cx: 5, far: 13, unit: 1.35 };
}

/* ---------- Camera ---------- */
// Un'inquadratura per scena: riquadro del mondo da mostrare e parte di schermo in cui metterlo. In mezzo si passa con continuità.
function shots(w, h) {
  const tall = w < 761 || w < h * 0.9, e = clamp(w * 0.044, 20, 64), col = tall ? 0 : Math.min(400, w * 0.36) + e;
  const pad = (l, t, r, b) => ({ left: l, top: t, right: r, bottom: b });
  if (tall) return [
    { box: [-0.6, 7.5, 1.6, 6.9], far: [-0.4, 10.4, 0, 6.9], pad: pad(10, h * 0.40, 6, h * 0.07), pitch: 14, yaw: -20 },
    { box: [-0.8, 7.5, 1.6, 6.8], far: [-0.4, 10.4, 0, 6.8], pad: pad(12, h * 0.42, 10, h * 0.08), pitch: 13, yaw: -15 },
    { box: [-0.5, 5.1, 2.6, 4.6], pad: pad(12, h * 0.46, 12, h * 0.14), pitch: 17, yaw: -18 },
    { box: [TX - 2.4, TX + 2.4, -0.1, 3.8], pad: pad(20, h * 0.47, 20, h * 0.07), pitch: 17, yaw: -20 },
  ];
  return [
    { box: [-0.3, 11.3, -0.3, 6.7], pad: pad(w * 0.25, h * 0.30, w * 0.012, h * 0.01), pitch: 13, yaw: -19 },
    { box: [-0.4, 10.6, -0.1, 6.7], pad: pad(col + w * 0.005, h * 0.14, w * 0.015, h * 0.06), pitch: 12, yaw: -13 },
    { box: [-0.4, 5.2, 2.4, 4.7], pad: pad(col + w * 0.04, h * 0.2, w * 0.05, h * 0.2), pitch: 16, yaw: -18 },
    { box: [TX - 2.4, TX + 2.4, -0.2, 3.8], pad: pad(w * 0.05, h * 0.14, col + w * 0.08, h * 0.10), pitch: 16, yaw: 24 },
  ];
}
const cam = new Camera(), V = new View3D(); let shot = [], W = 1, Hh = 1, wide = 0;
function aim(p) {
  const i = Math.min(2, Math.floor(p)), u = smooth(p - i), a = shot[i], b = shot[i + 1], pad = {};
  for (const k in a.pad) pad[k] = mix(a.pad[k], b.pad[k], u);
  cam.padFn = () => pad;
  const bx = q => (q.far ? q.box.map((v, k) => mix(v, q.far[k], smooth(wide))) : q.box);   // sul telefono si allarga quando il cubo sta per superare la cima
  const t = q => { const o = bx(q); return cam.target({ xmin: o[0], xmax: o[1], ymin: o[2], ymax: o[3] }, q.pad); }, ta = t(a), tb = t(b);
  // Si interpola il punto inquadrato al centro della zona libera, non l'origine dello schermo: il percorso resta dritto.
  const mid = q => { const o = bx(q); return [(o[0] + o[1]) / 2, (o[2] + o[3]) / 2]; }, ma = mid(a), mb = mid(b), sc = Math.exp(mix(Math.log(ta.scale), Math.log(tb.scale), u));
  const sx = pad.left + (W - pad.left - pad.right) / 2, sy = pad.top + (Hh - pad.top - pad.bottom) / 2;
  cam.scale = sc; cam.cx = mix(ma[0], mb[0], u) - (sx - W / 2) / sc; cam.cy = mix(ma[1], mb[1], u) + (sy - Hh / 2) / sc;
  V.set(mix(a.pitch, b.pitch, u) * DEG, mix(a.yaw, b.yaw, u) * DEG, 'y').bindCam(cam); V.k = 1;
}

/* ---------- Disegno ---------- */
const ink = $('ink'), cx = ink.getContext('2d');
const near = (p, k, r = 0.34) => clamp(1 - (Math.abs(p - k) - 0.08) / r, 0, 1);   // quanto siamo «in» una scena
function draw(p) {
  aim(p); const q = pose(), P = new Painter(cx, cam, { bg: getComputedStyle(root).getPropertyValue('--c-bg').trim() }), Mv = P.M, S = P.S.bind(P);
  m3.begin3dFrame(); cx.setTransform(dpr, 0, 0, dpr, 0, 0); cx.clearRect(0, 0, W, Hh);
  if (!m3.sync3d(P, V)) return false;
  solidScene(solids(q));
  fluidTank({ x: TX, z: 0, w: TW, d: TD, y: TB, level: q.lev, h: THH, t: TT, liq: liquid(1000, Mv), body: !sim.on && sim.sub > 0 ? { c: [...q.c, 0], s: [A, A, A] } : null, wave: { amp: sim.wave, t: sim.t, src: [q.c[0], 0, A / 2, A / 2] }, ground: 0 });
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
  const w1 = Math.max(near(p, 1), near(p, 0) * 0.95) * (1 - sim.low), par = M * G * Math.sin(sim.alpha * DEG);
  if (w1 > 0 && p < 1.4) {
    const ya = Mv.dark ? Mv.vec.acc : '#7a5800';
    const zf = 0.86, R = 1.5, arc = Array.from({ length: 25 }, (_, i) => V.p(R * Math.cos(q.a * i / 24), H + TH / 2 + R * Math.sin(q.a * i / 24), zf)), base = [V.p(0, H + TH / 2, zf), V.p(2.05, H + TH / 2, zf)];
    P.line(base, { color: ya, width: 1.3, alpha: 0.55 * w1 }); P.line(arc, { color: ya, width: 2.4, alpha: w1 });
    const [a, b] = at(2.35 * Math.cos(q.a * 0.42), H + TH / 2 + 2.35 * Math.sin(q.a * 0.42), zf);
    tex(P, a + 8, b + 7, degTeX(Math.round(sim.alpha) * DEG), { size: 21, color: ya, halo: Mv.bg, alpha: w1 });
    if (sim.on) arrow(q.c, [-q.d[0], -q.d[1]], N1 * 1.25 * par, 'weight', 'P_\\parallel', near(p, 1), [0.1, -1.05]);   // solo finché il cubo è sull'asse
  }
  // Molla: forza elastica dalla faccia del cubo, sopra la molla
  const w2 = near(p, 2, 0.22) * smooth((sim.low - 0.7) / 0.3), pull = sim.on && (sim.hook || sim.s < S0) ? sim.s - S0 : 0, Fe = -K * pull / 10;
  if (w2 > 0) {
    const zf = 0.85, y = H + TH; P.line([V.p(S0 + A / 2, y, zf - 0.42), V.p(S0 + A / 2, y, zf), V.p(S0 + A / 2, H, zf)], { color: Mv.text, width: 2, alpha: 0.75 * w2 });
    const [ox, oy] = at(S0 + A / 2, H, zf); tex(P, ox, oy + 17, 'O', { size: 16, color: Mv.muted, halo: Mv.bg, alpha: w2 });
    if (sim.on) arrow([q.c[0], q.c[1] + A / 2 + 0.22], [Math.sign(Fe) || 1, 0], Math.abs(Fe) * N1 * 0.34, 'spring', 'F', w2, [0, -1]);
  }
  // Acqua: peso e spinta, stessa scala
  const w3 = near(p, 3, 0.16) * (sim.on ? 0 : 1), SA = G * sim.sub * A * A;
  if (w3 > 0) {
    arrow([q.c[0] + 0.11, q.c[1]], [0, -1], M * G * N1 * 0.52, 'weight', 'P', w3, [0.95, 0]);
    arrow([q.c[0] - 0.11, q.c[1]], [0, 1], SA * N1 * 0.52, 'normal', 'S_A', w3, [-1, 0]);
  }
  m3.end3dFrame();
  place('gAngle', at(q.O[0] + q.d[0] * L, q.O[1] + q.d[1] * L, 0.85), Math.max(near(p, 0), near(p, 1)) > 0.6 && sim.low < 0.05, Math.round(sim.alpha), `${Math.round(sim.alpha)} gradi`);
  place('gPull', at(...q.c, Z), w2 > 0.6 && sim.hook, Math.round(pull * 10), `${Math.round(pull * 10)} centimetri`);
  place('gPush', at(...q.c, Z), w3 > 0.6 && sim.sub > 0, Math.round((SUB - sim.sub) * 10), `immerso per il ${Math.round(clamp(sim.sub / A, 0, 1) * 100)}%`);
  numbers(pull, calm.matches);
  return true;
}
const seen = {};
const put = (id, v) => { if (seen[id] !== v) { seen[id] = v; $(id).textContent = v; } };
let lastN = 0;
// Ogni risultato si calcola dai fattori già arrotondati, quelli che si leggono: rifacendo il conto con la calcolatrice torna sempre.
function numbers(pull, force = false) {
  const now = performance.now(); if (!force && now - lastN < 90) return; lastN = now;   // undici letture al secondo: di più non si leggono
  const al = Math.round(sim.alpha), x = Math.round(pull * 10) / 100, vol = Math.round(sim.sub * A * A * 100) / 100;
  put('n1a', `${al}°`); put('n1', `${it(0.44 * 9.81 * Math.sin(al * DEG), 2)} N`); $('n1').closest('.n').classList.toggle('off', !sim.on);   // in volo e in acqua la formula del piano non vale
  const X = it(x, 2); put('n2a', X[0] === '−' ? `(${X})` : X); put('n2', `${it(-80 * x, 1)} N`);
  put('n3a', it(vol, 2)); put('n3', `${it(vol * 9.81, 2)} N`);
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
function dunk(y) {   // il cubo tenuto a mano: resta dove lo si porta, e l'acqua spostata si ricalcola
  sim.y = clamp(y, sim.lev - 1.6, sim.lev + 0.6); sim.vx = sim.vy = sim.w = 0; const [S] = dipped(corners(), sim.lev); sim.sub = S / A; sim.lev = TB + TLEV + S * A / (TW * TD);
}
const act = {
  gAngle: { z: 0.85, get: () => [L * Math.cos(sim.alpha * DEG), H + TH / 2 + L * Math.sin(sim.alpha * DEG)], set: (x, y) => { sim.alpha = clamp(Math.atan2(y - H - TH / 2 + 0.7 * Math.max(-9, L * Math.cos(sim.alpha * DEG) - x), L) / DEG * 1.0, 8, 32); }, key: d => { sim.alpha = clamp(Math.round(sim.alpha) + d, 8, 32); } },
  gPull: { z: A / 2, get: () => [sim.s, 0], set: x => { sim.s = clamp(x, S0 - 1.1, S0 + 1.1); sim.v = 0; sim.load = 0; }, key: d => { sim.s = clamp(sim.s + d * 0.1, S0 - 1.1, S0 + 1.1); sim.v = 0; } },
  gPush: { z: A / 2, get: () => [0, sim.y], set: (x, y) => dunk(y), key: d => dunk(sim.y + d * 0.1) },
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
// Dissolvenza: una copia dell'ultimo fotogramma sfuma sopra quello nuovo.
const veil = $('veil');
function dissolve() {
  veil.width = W; veil.height = Hh; const x = veil.getContext('2d'); for (const id of ['stage3d', 'ink']) x.drawImage($(id), 0, 0, W, Hh);
  veil.style.transition = 'none'; veil.style.opacity = 1; void veil.offsetWidth; veil.style.transition = 'opacity .45s'; veil.style.opacity = 0;
}
// Disposizioni ferme: arrivando da un'altra parte della pagina, con il moto ridotto, per le immagini.
let still0 = null;
function pose0(k) { if (k === 3) afloat(); else Object.assign(sim, { on: true, low: k === 2 ? 1 : 0, hook: k === 2, load: 0, v: 0, s: k === 2 ? S0 + 0.7 : S0 + 1.9, sub: 0, wet: 0, lev: TB + TLEV }); }
function onSpringOrWater(g) { if (g === 3) { if (sim.on) afloat(); } else if (g === 2) { if (!sim.on || !sim.hook) onSpring(1, true); } else if (sim.low > 0) onSpring(0, false); }
function resize() {
  // Su iPhone e iPad l'altezza cambia con la barra del browser: si rifà solo se cambia la larghezza o cambia di molto.
  const w = root.clientWidth, h = innerHeight; if (w === W && Math.abs(h - Hh) < 120 && Hh > 1) return;
  W = w; Hh = h; root.style.setProperty('--vh', h + 'px'); setDpr(); shot = shots(W, Hh); still(); cam.setViewport(W, Hh); wake();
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
  const g = goal(); pos = pos == null || back || calm.matches ? g : toward(pos, g, dt);
  if (calm.matches) { if (still0 !== g) pose0(still0 = g); }
  else { demo(dt); if (back) onSpringOrWater(g); step(dt, g); }
  const over = sim.low === 0 && V0 * V0 > 2 * G * Math.sin(sim.alpha * DEG) * (EDGE_S - S0); wide = clamp(wide + (over || !sim.on ? dt : -dt) / 0.9, 0, 1);
  back = false;
  for (const [i, b] of beats.entries()) { const o = (clamp(1.25 - Math.abs(-film.getBoundingClientRect().top / Hh - AT[i]) / 0.27, i === 3 && pos === 3 ? 1 : 0, 1) * clamp(1.4 - Math.abs(pos - i) / 0.3, 0, 1)).toFixed(2); if (b.style.opacity !== o) b.style.opacity = o; }   // il testo compare quando la camera è arrivata, e non passa mai sopra il modello
  if (first) { first = false; draw(3); }   // prepara subito anche acqua e vetro, prima che servano
  if (!draw(pos)) { fallback(); return; }
  if (fade) { dissolve(); fade(); fade = null; }
  if (!calm.matches) raf = requestAnimationFrame(frame);
}
function wake() { if (!raf && on && !dead) raf = requestAnimationFrame(frame); }
let dead = false, first = true;
// Senza WebGL, o se si perde a metà, restano le immagini delle quattro scene, che cambiano scorrendo.
function still() {
  if (!dead) return;
  const y = -film.getBoundingClientRect().top / Hh; let i = 0; AT.forEach((v, k) => { if (Math.abs(v - y) < Math.abs(AT[i] - y)) i = k; });
  const u = `url(icons/cubo/${i}-${W < 761 || W < Hh * 0.9 ? 'alto' : 'largo'}-${root.dataset.theme}.webp)`; if ($('stage').style.backgroundImage !== u) $('stage').style.backgroundImage = u;
}
function fallback() {
  if (dead) return; dead = true; held = null; drop(); cancelAnimationFrame(raf); raf = 0; document.body.classList.add('still'); sim.alpha = 21; pose0(0); numbers(0.7, true); put('n3a', '0,44'); put('n3', '4,32 N');
  beats.forEach(b => { b.style.opacity = 1; }); still(); addEventListener('scroll', still, { passive: true });
}
new IntersectionObserver(([e]) => { if (e.isIntersecting && !on) back = true; on = e.isIntersecting; last = 0; wake(); }).observe($('stage'));
document.addEventListener('visibilitychange', () => { last = 0; wake(); });
addEventListener('resize', resize); addEventListener('scroll', () => calm.matches && wake(), { passive: true }); calm.addEventListener('change', wake);
$('stage3d').addEventListener('webglcontextlost', e => { e.preventDefault(); fallback(); });
resize();
document.fonts.load('20px KaTeX_Main').then(() => Promise.all([document.fonts.load('italic 20px KaTeX_Math'), document.fonts.load('20px KaTeX_Main')])).finally(wake);

// Tema cambiato dalla pagina.
export const retheme = () => { still(); wake(); };
// Per le prove e per le immagini di riserva, che sono fotogrammi di questa scena (tools/genera-home.py).
window.cubo = {
  sim, step, draw, V0, S0, EDGE_S, get scene() { return scene; }, get pos() { return pos; }, get dead() { return dead; },
  ritratto(i) { on = false; touched = true; sim.alpha = 21; pose0(i); draw(i); const c = document.createElement('canvas'), k = 1.25; c.width = W * k; c.height = Hh * k; const x = c.getContext('2d'); for (const id of ['stage3d', 'ink']) x.drawImage($(id), 0, 0, c.width, c.height); return c.toDataURL('image/webp', 0.78); },
};
