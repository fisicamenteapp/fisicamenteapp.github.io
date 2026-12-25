import { deg, tn, clamp, niceStep } from '../core/math.js';
import { ball, palette as shapePal } from '../core/shapes.js';
import { tex, texBox, flatFill, FLAT_W, palette } from '../core/manim.js';
import { uq, un } from '../core/units.js';
import { Stage, angleMark, brace, createPts, rate01, C, degTeX } from '../core/annot.js';
import { chartTrace } from '../core/osc.js';
import { camera3d, background3d, orbit3d } from '../core/view3d.js';
import { solidScene } from '../core/solid3d.js';
import { FIELD } from '../core/launch3d.js';
import { addBoat, drawBoat, tree, addWagon, drawWagon, person } from '../core/vehicles3d.js';
import { riverSkin, WATER } from '../core/river3d.js';

const back = background3d('relative', { default3d: true, labels: false });
let view3 = null, view3on = true;   // ultima camera 3D, per toccare e trascinare; il fondo del fotogramma lo mette il WebGL
const stage = new Stage();   // regia: frecce che crescono, passaggio morbido tra i punti di vista, corpi che nascono

const Y_HAND = 2;     // treno: quota del punto di lancio (m)
const Y_DECK = 1;     // treno: quota del pianale (m)
const CAR = 5;        // treno: semilunghezza del carro pianale (m)
const WHEEL_IN = 0.7 * CAR - 0.5 - 0.32;   // treno: dal centro del carro al bordo interno delle ruote (m)
const KV_TRAIN = 0.19; // treno: metri di disegno per (m/s)

// Lunghezza della barca in px: della scala dei vettori, così il triangolo delle velocità resta leggibile.
const boatLen = (p, scale) => Math.max(p.L * 0.065 * scale, 38);
const kvOf = p => (p.scene === 'river' ? p.L / 20 : KV_TRAIN);

// Moto di S′ rispetto a S: X(t) = V t + ½ A t².
// Fiume: la barca ha velocità costante v′ rispetto all'acqua (S′).
// Treno: la pallina, una volta lanciata, è soggetta solo alla gravità in S.
function model(p) {
  const vpx = p.vp * Math.cos(p.phi * deg), vpy = p.vp * Math.sin(p.phi * deg);
  let tEnd;
  if (p.scene === 'river') tEnd = vpy > 1e-9 ? p.L / vpy : (p.tMax ?? 30);   // non arriva all'altra riva: dura quanto scelto
  else tEnd = (vpy + Math.sqrt(vpy * vpy + 2 * p.g * (Y_HAND - Y_DECK))) / p.g;
  return { vpx, vpy, tEnd };
}

function stateAt(p, m, t) {
  const X = p.V * t + 0.5 * p.A * t * t, VX = p.V + p.A * t;
  let xp, yp, vpxt, vpyt;
  if (p.scene === 'river') {
    xp = m.vpx * t; yp = m.vpy * t; vpxt = m.vpx; vpyt = m.vpy;
  } else {
    // In S: x = (V + v′x) t, y = y₀ + v′y t − ½ g t². In S′ si sottrae X(t).
    xp = m.vpx * t - 0.5 * p.A * t * t; yp = Y_HAND + m.vpy * t - 0.5 * p.g * t * t;
    vpxt = m.vpx - p.A * t; vpyt = m.vpy - p.g * t;
  }
  return { X, VX, xp, yp, vpx: vpxt, vpy: vpyt, x: xp + X, y: yp, vx: vpxt + VX, vy: vpyt };
}

// Nel fiume v′, φ e L sono la rotta e la larghezza: si cambiano in corsa. Sul treno v′ e φ sono il lancio.
const river = (s, p) => p.scene === 'river';

// Istante d'arrivo a partire dallo stato corrente.
function endFrom(s, p) {
  if (p.scene !== 'river') return s.t + (s.vy + Math.sqrt(Math.max(0, s.vy * s.vy + 2 * p.g * (s.y - Y_DECK)))) / p.g;
  const { vpy } = model(p);
  return vpy > 1e-9 ? s.t + Math.max(0, p.L - s.yp) / vpy : Math.max(s.t, p.tMax ?? 30);
}

// Avanza lo stato: in S′ la barca va a v′ costante, in S la pallina sente solo la gravità.
function advance(s, dt, p) {
  s.X += s.VX * dt + 0.5 * p.A * dt * dt; s.VX += p.A * dt;
  if (p.scene === 'river') { s.xp += s.vpx * dt; s.yp += s.vpy * dt; }
  else {
    s.x += s.vx * dt; s.yp += s.vy * dt - 0.5 * p.g * dt * dt; s.vy -= p.g * dt; s.xp = s.x - s.X;
  }
  link(s, p);
}
function link(s, p) {
  if (p.scene === 'river') { s.x = s.xp + s.X; s.vx = s.vpx + s.VX; s.vy = s.vpy; } else { s.vpx = s.vx - s.VX; s.vpy = s.vy; }
  s.y = s.yp;
}

// Etichette dei vettori, tutte alla stessa distanza dalla punta (dal bordo della maniglia, se la freccia ne ha una)
// e mai sovrapposte: se una scritta tocca una già posata, o un ostacolo (maniglia, corpo), scivola di lato,
// perpendicolare alla sua freccia. Arriva sfumando alla fine della crescita della freccia, come in Stage.
const LABEL_GAP = 8;
function labeler(S, P) {
  const placed = [];
  const hits = (x, y, hw, hh) => placed.some(r => Math.abs(r.x - x) < r.hw + hw && Math.abs(r.y - y) < r.hh + hh);
  const put = (x0, y0, x1, y1, src, color, key, { clear = 0, delay = 0, alpha = 1 } = {}) => {
    if (S.snap) return;
    const la = alpha * rate01(S.grow('arr:' + key, 0.6, delay));
    const [a, b] = P.S(x0, y0), [c, d] = P.S(x1, y1), L = Math.hypot(c - a, d - b);
    if (la <= 0.01 || L <= 18) return;
    const ux = (c - a) / L, uy = (d - b) / L, B = texBox(P, src, 17), hw = B.w / 2 + 2, hh = (B.bot - B.top) / 2 + 1;
    const dd = clear + LABEL_GAP + Math.abs(ux) * hw + Math.abs(uy) * hh;
    let x = c + ux * dd, y = d + uy * dd;
    search: if (hits(x, y, hw, hh)) {
      // Primo posto libero più vicino: di lato alla freccia (da una parte o dall'altra) o un po' oltre la punta.
      for (let k = 1; k <= 5; k++) for (const [px, py] of [[-uy, ux], [uy, -ux], [ux, uy]]) {
        const qx = x + px * k * 9, qy = y + py * k * 9;
        if (!hits(qx, qy, hw, hh)) { x = qx; y = qy; break search; }
      }
    }
    placed.push({ x, y, hw, hh });
    tex(P, x, y, src, { size: 17, color: P.col(color), halo: S.M.bg, alpha: la });
  };
  // Ostacolo in coordinate mondo, semilato in px (maniglie, corpo, scritte fisse).
  put.blockS = (a, b, rx, ry = rx) => placed.push({ x: a, y: b, hw: rx, hh: ry });
  put.block = (wx, wy, rx, ry = rx) => { const [a, b] = P.S(wx, wy); put.blockS(a, b, rx, ry); };
  // Etichetta del lato di un triangolo di vettori: a metà lato, all'esterno del triangolo (lontano da g, in px).
  put.side = (x0, y0, x1, y1, g, src, color, key, { delay = 0 } = {}) => {
    if (S.snap) return;
    const la = rate01(S.grow('arr:' + key, 0.6, delay));
    const [a, b] = P.S(x0, y0), [c, d] = P.S(x1, y1), L = Math.hypot(c - a, d - b);
    if (la <= 0.01 || L <= 18) return;
    const mx = (a + c) / 2, my = (b + d) / 2;
    let nx = -(d - b) / L, ny = (c - a) / L;
    if (nx * (mx - g[0]) + ny * (my - g[1]) < 0) { nx = -nx; ny = -ny; }
    const B = texBox(P, src, 17), hw = B.w / 2 + 2, hh = (B.bot - B.top) / 2 + 1;
    const dd = LABEL_GAP + Math.abs(nx) * hw + Math.abs(ny) * hh;
    let x = mx + nx * dd, y = my + ny * dd;
    search: if (hits(x, y, hw, hh)) {
      for (let k = 1; k <= 4; k++) for (const sg of [1, -1]) {
        const qx = x + nx * k * 10 + (c - a) / L * sg * k * 6, qy = y + ny * k * 10 + (d - b) / L * sg * k * 6;
        if (!hits(qx, qy, hw, hh)) { x = qx; y = qy; break search; }
      }
    }
    placed.push({ x, y, hw, hh });
    tex(P, x, y, src, { size: 17, color: P.col(color), halo: S.M.bg, alpha: la });
  };
  return put;
}

/* ---------------- Riquadri: la stessa scena vista da S e da S′ ---------------- */
// La camera dell'app inquadra un foglio in px (0…W, 0…H dell'area libera); ogni riquadro ha la sua piccola camera in metri. Con «Entrambi» i due
// riquadri stanno affiancati alla stessa scala (impilati sul telefono), con «Da S» o «Da S′» uno solo prende tutto il posto.

let appCam = null, lay = null, lastS = null, fitted = '';
const GAP = 30, HEAD = 30;
const has = c => typeof document !== 'undefined' && document.body.classList.contains(c);

function sheet(p) {
  const cam = appCam, w = cam?.w ?? 1280, h = cam?.h ?? 800, pad = cam?.padFn?.() ?? { top: 126, right: 24, bottom: 116, left: 24 };
  const W = Math.max(200, w - pad.left - pad.right), H = Math.max(160, h - pad.top - pad.bottom), phone = w <= 680, open = has('insp-open'), river = p.scene === 'river';
  // A destra (fiume) o in alto (treno) restano le formule chiave; in alto a sinistra la condizione.
  const right = river && !open && !phone ? Math.min(330, W * 0.36) : 0, top = phone ? (open ? 8 : 170) : river || open ? 82 : p.A ? 276 : 258;
  // I grafici stanno sotto i riquadri; col treno c'è posto in alto, accanto alle formule.
  const over = p.showTrace && !river && !open && !phone, bottom = p.showTrace && !over ? 190 : phone ? (p.show3d ? (river ? 108 : 92) : 62) : 0;   // sul telefono la condizione sta in basso
  return { W, H, phone, over, x0: 0, x1: W - right, y0: bottom, y1: H - top };
}

// Da adesso in avanti, con i parametri di adesso: [x, y] e [x′, y] fino all'arrivo.
function ahead(s, p, n = 40) {
  const T = Math.max(0, s.tEnd - s.t), S = [], Sp = [];
  for (let i = 0; i <= n; i++) {
    const t = T * i / n, X = s.X + s.VX * t + 0.5 * p.A * t * t, r = p.scene === 'river';
    const x = r ? s.xp + s.vpx * t + X : s.x + s.vx * t, y = r ? s.yp + s.vpy * t : s.yp + s.vy * t - 0.5 * p.g * t * t;
    S.push([x, y]); Sp.push([x - X, y]);
  }
  return { S, Sp, X: s.X + s.VX * T + 0.5 * p.A * T * T };
}

function layout(s, p, path) {
  const F = sheet(p), river = p.scene === 'river', ext = (a, b) => [...a, ...b].reduce((r, [x]) => [Math.min(r[0], x), Math.max(r[1], x)], [0, 0]);
  const ys = [...s.trailS, ...path.S].map(q => q[1]);
  let a = ext(s.trailS, path.S), b = ext(s.trailP, path.Sp), y;
  if (river) { const m = p.L * 0.16; a = [a[0] - m, a[1] + m * 1.3]; b = [b[0] - m * 1.3, b[1] + m * 1.3];
    // Traversata dritta: la riva resta larga quanto basta per il titolo e per i vettori.
    const wide = q => { const e = Math.max(0, 0.8 * p.L - q[1] + q[0]) / 2; return [q[0] - e, q[1] + e]; }; a = wide(a); b = wide(b);
    y = [-p.L * 0.15 + (p.show3d ? Math.min(0, ...ys) : 0), p.L * 1.17]; }
  else { const m = p.show3d ? CAR + 0.7 : 3; a = [Math.min(a[0], path.X, p.show3d ? s.X : 0) - m, Math.max(a[1], path.X, p.show3d ? s.X : -1e9) + Math.max(m, 3.4)]; b = [Math.min(b[0], -CAR) - 0.8, Math.max(b[1], CAR) + 0.8]; y = [p.show3d ? -1.7 : -1.1, Math.max(3.9, ...ys) + 1.1]; }
  const wa = a[1] - a[0], wb = b[1] - b[0], h = y[1] - y[0], both = p.view === 'both', W = F.x1 - F.x0, H = F.y1 - F.y0;
  // Modello pieno: i due punti di vista stanno affiancati o uno sopra l'altro, come vengono più grandi (treno col pannello aperto: impilati).
  const tall = both && p.show3d && (!p.showTrace || F.phone) && Math.min(W / Math.max(wa, wb), ((H - GAP) / 2 - HEAD) / h) > (river ? 1.15 : 0.9) * Math.min((W - GAP) / (wa + wb), (H - HEAD) / h);
  const stack = both && (p.show3d ? tall : F.phone), Hp = stack ? (H - GAP) / 2 : H;
  const k = both && !stack ? Math.min((W - GAP) / (wa + wb), (Hp - HEAD) / h) : Math.min(W / (both ? Math.max(wa, wb) : p.view === 'Sp' ? wb : wa), (Hp - HEAD) / h);
  const slack = (W - GAP - (wa + wb) * k) / 2, cut = !both ? (p.view === 'Sp' ? F.x0 - GAP : F.x1) : stack ? F.x1 : F.x0 + wa * k + slack;
  const mid = (l, r, q) => (l + r - (q[0] + q[1]) * k) / 2, base = yb => yb + (Hp - HEAD - h * k) / 2 - y[0] * k;
  const l2 = stack ? F.x0 : cut + GAP;
  return { stack, F, v: [k, cut, stack ? F.x1 : F.x1, mid(F.x0, both || p.view === 'S' ? cut : F.x1, a), mid(both ? l2 : F.x0, F.x1, b), base(stack ? F.y0 + Hp + GAP : F.y0), base(F.y0)] };
}

// Camera di un riquadro: scala k (px del foglio per metro) e origine (ox, oy) sul foglio.
function paneCam(cam, k, ox, oy, box) {
  return {
    w: cam.w, h: cam.h, scale: k * cam.scale, padFn: cam.padFn, box, k, ox, oy,
    toScreen: (x, y) => cam.toScreen(ox + x * k, oy + y * k),
    toWorld: (a, b) => { const [X, Y] = cam.toWorld(a, b); return [(X - ox) / k, (Y - oy) / k]; },
    bounds: () => ({ x0: (box[0] - ox) / k, x1: (box[1] - ox) / k, y0: (box[2] - oy) / k, y1: (box[3] - oy) / k }),
  };
}

// Painter che disegna in un riquadro; le frecce crescono come quelle di Stage.
function panePainter(P, S, cam) {
  const proto = Object.getPrototypeOf(P), Q = Object.assign(Object.create(proto), P);
  Q.cam = cam;
  Q.arrow = (x0, y0, x1, y1, o = {}) => {
    const g = S.grow('arr:' + o.key, 0.6, o.delay ?? 0);
    if (g > 0.002) proto.arrow.call(Q, x0, y0, x0 + (x1 - x0) * g, y0 + (y1 - y0) * g, { ...o, label: null });
  };
  return Q;
}

/* ---------------- Ambientazioni essenziali ---------------- */
// Alla 3Blue1Brown: forme piatte, contorni sottili. Ciò che è fermo in S (rive, suolo, pali numerati) e ciò che è fermo in S′ (acqua, carro) si
// disegna in tutti e due i riquadri: scorre quello che per chi guarda si muove.

// Tacche numerate in metri, ferme in S: off è lo spostamento di S nel riquadro.
function marks(P, off, y, { up = 0, labels = true, dy = 17 } = {}) {
  const b = P.cam.bounds(), st = niceStep(70 / P.cam.scale), M = P.M;
  for (let i = Math.floor((b.x0 - off) / st); i <= (b.x1 - off) / st; i++) {
    const x = i * st + off, [a, c] = P.S(x, y);
    P.line([[x, y], [x, y + up]], { color: 'muted', width: 1.6, alpha: up > 1 ? 0.32 : 0.75 });
    if (labels && a > P.S(b.x0, 0)[0] + 13 && a < P.S(b.x1, 0)[0] - 13) tex(P, a, c + dy, `${tn(i * st, 0)}${i === 0 ? '\\ \\mathrm{m}' : ''}`, { size: 13.5, color: M.muted, halo: M.bg });
  }
}

function riverFlat(P, L, off, wave) {
  const b = P.cam.bounds(), dark = P.M.dark, col = shapePal().waterEdge, dx = 74 / P.cam.scale, w = 13 / P.cam.scale, a = 3.2 / P.cam.scale;
  P.poly([[b.x0, 0], [b.x1, 0], [b.x1, L], [b.x0, L]], { fill: col, alpha: dark ? 0.1 : 0.13 });
  // Increspature ferme rispetto all'acqua: file sfalsate, così lo scorrere si legge ovunque.
  const rows = 5;
  for (let r = 0; r < rows; r++) {
    const yy = L * (r + 0.5) / rows, sh = wave + (r % 2) * dx / 2 + r * 0.13 * dx;
    for (let u = Math.floor((b.x0 - sh) / dx) * dx; u <= b.x1 - sh + dx; u += dx) {
      const pts = [];
      for (let j = 0; j <= 12; j++) pts.push([u + sh - w + 2 * w * j / 12, yy + a * Math.sin(j / 6 * Math.PI)]);
      P.line(pts, { color: col, width: 1.3, alpha: dark ? 0.5 : 0.6 });
    }
  }
  for (const y of [0, L]) P.line([[b.x0, y], [b.x1, y]], { color: col, width: 2.2 });
  const t = 7 / P.cam.scale;
  marks(P, off, 0, { up: -t, dy: 31 }); marks(P, off, L, { up: t, labels: false });
}

// Barca vista dall'alto, piatta, con la prua verso angle. len in px.
function boatFlat(P, x, y, angle, len) {
  const ctx = P.ctx, [a, b] = P.S(x, y), k = len / 3, col = P.M.body.red;
  ctx.save();
  ctx.translate(a, b); ctx.rotate(-angle); ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(-1.5 * k, -0.5 * k); ctx.lineTo(0.2 * k, -0.55 * k);
  ctx.quadraticCurveTo(1.1 * k, -0.45 * k, 1.5 * k, 0);
  ctx.quadraticCurveTo(1.1 * k, 0.45 * k, 0.2 * k, 0.55 * k);
  ctx.lineTo(-1.5 * k, 0.5 * k); ctx.closePath();
  ctx.fillStyle = flatFill(col, P.M.dark); ctx.fill();
  ctx.strokeStyle = col; ctx.lineWidth = FLAT_W; ctx.stroke();
  ctx.restore();
}

// Carro pianale: cassone piatto e quattro ruote con un raggio, così si vede che rotolano.
function flatcarFlat(P, cx, rot) {
  const col = P.M.body.blue, r = 0.32, len = 2 * CAR, box = [[cx - CAR, Y_DECK - 0.36], [cx + CAR, Y_DECK - 0.36], [cx + CAR, Y_DECK], [cx - CAR, Y_DECK]];
  for (const s of [-1, 1]) for (const d of [-0.5, 0.5]) {
    const wx = cx + s * len * 0.35 + d;
    P.circle(wx, r, r * P.cam.scale, { fill: flatFill(P.M.solidEdge, P.M.dark), stroke: P.M.solidEdge, width: 1.8 });
    P.line([[wx, r], [wx + r * Math.cos(rot), r + r * Math.sin(rot)]], { color: P.M.solidEdge, width: 1.4 });
  }
  P.poly(box, { fill: flatFill(col, P.M.dark), stroke: col, width: FLAT_W });
}

// Persona stilizzata con i piedi in (x, y); il braccio arriva alla mano in hand.
function personFlat(P, x, y, hand) {
  const o = { color: 'text', width: 2, alpha: 0.85 }, hip = y + 0.85, sh = y + 1.38;
  P.line([[x - 0.16, y], [x, hip], [x + 0.16, y]], o);
  P.line([[x, hip], [x, sh + 0.05]], o);
  P.line([[x, sh], hand], o);
  P.circle(x, y + 1.6, Math.max(0.17 * P.cam.scale, 4.5), { fill: P.M.bg, stroke: 'text', width: 2, alpha: 0.85 });
}

// Sotto ogni riquadro la posizione orizzontale che misura il suo osservatore, sulla stessa scala dei metri.
function xChart(P, S, s, p, sp, a0, a1, path) {
  const { cam } = P, M = S.M, F = sheet(p), all = [...s.trX, ...s.trXp, ...path.S.map(q => [0, q[0]]), ...path.Sp.map(q => [0, q[0]])].map(q => q[1]);
  if (F.over) { const w = (F.W - 340) / 2, i = sp && p.view === 'both' ? 1 : 0; a0 = cam.toScreen(i * w, 0)[0]; a1 = cam.toScreen((i + 1) * w, 0)[0]; }
  const top = cam.toScreen(0, F.over ? F.H - 92 : F.y0 - 46)[1], bot = cam.toScreen(0, F.over ? F.y1 + 34 : 30)[1];
  const lo = Math.min(0, ...all), hi = Math.max(1, ...all), l = a0 + 46, r = Math.min(a1 - 46, l + 420);
  if (r - l < 100 || bot - top < 40) return;
  chartTrace(P, sp ? s.trXp : s.trX, s.t, { left: l, right: r, vy: v => bot - (v - lo) / (hi - lo) * (bot - top), vmin: lo, vmax: hi, tSpan: Math.max(s.tEnd, 0.2), color: sp ? M.vec.applied : M.vec.vel, grow: S.grow('trace' + sp, 0.9), nowV: sp ? s.xp : s.x, name: sp ? "x'" : 'x' });
}

/* ---------------- Modello pieno: ogni riquadro è un plastico ---------------- */
// Il foglio in px di `layout` è il mondo 3D: i due plastici stanno sullo stesso piano, uno accanto all'altro, sotto la stessa camera.
// Fiume: visto dall'alto (up 'z'), pelo dell'acqua a z = 0. Treno: visto di fianco (up 'y'), rotaie a y = 0, pallina nel piano z = 0.
// La posizione è quella del CENTRO del corpo: le sponde stanno mezza barca oltre y = 0 e y = L, il pianale un raggio sotto quota 1 m. Così i contatti sono veri.
const TILT = { river: -34 * deg, train: 9 * deg }, LENS = 5;       // teleobiettivo: le direzioni sul piano restano quelle vere
const upOf = p => (p.scene === 'river' ? 'z' : 'y');
const boat3 = (p, k) => Math.max(0.088 * p.L, 56 / k);             // lunghezza della barca (m)
const ball3 = k => clamp(8.5 / k, 0.13, 0.4);                       // raggio della pallina (m)
const EDGE = 10;                                                    // px fra il plastico e il bordo del riquadro
const rnd = i => { const v = Math.sin(i * 127.1 + 3.7) * 43758.5453; return v - Math.floor(v); };
// Oggetti fermi in S a passo st, dentro [a, b] (coordinate del riquadro); vicino ai bordi si rimpiccioliscono invece di sparire di colpo.
function along(a, b, off, st, f) { for (let i = Math.ceil((a - off) / st); i * st + off <= b; i++) { const x = i * st + off, g = clamp(Math.min(x - a, b - x) / (0.35 * st), 0, 1); if (g > 0.02) f(x, g, i); } }

function riverSolids(out, after, c, s, p, sp, M) {
  const { k, ox, oy, box } = c, L = p.L, u = L / 20, dark = M.dark, len = boat3(p, k), m = 0.55 * len, off = sp ? -s.X : 0, cx = sp ? 0 : s.X;
  const x0 = box[0] + EDGE, x1 = box[1] - EDGE, xm = (x0 + x1) / 2, w = x1 - x0, h = 1.5 * u * k, up = 0.34 * u * k, Y = y => oy + y * k;
  const low = Math.min(0, s.yp, s.yp + s.vpy * (s.tEnd - s.t));                       // prua verso di noi (v′_y < 0): la sponda vicina si scosta, così la barca resta in acqua
  const y0 = low - 0.15 * L - 0.4 * u, y1 = 1.17 * L + 0.6 * u, a = low - m, b = L + m;   // bordi del plastico e sponde
  const slab = (ya, yb, top, color, o = {}) => out.boxes.push({ c: [xm, top - (h + top) / 2, -Y((ya + yb) / 2)], s: [w, h + top, (yb - ya) * k], color, ...o });
  slab(a, b, 0, WATER[dark ? 0 : 1], { mu: -1 });
  slab(Math.min(y0, a - 1.6 * u), a, up, FIELD[dark ? 0 : 1], { mu: 0.35 }); slab(b, Math.max(y1, b + 2 * u), up, FIELD[dark ? 0 : 1], { mu: 0.35 });
  const stone = dark ? '#8d8f94' : '#b9b3a4', sand = 0.24 * u;
  for (const y of [a - sand / 2, b + sand / 2]) out.boxes.push({ c: [xm, up * 0.55, -Y(y)], s: [w, up * 1.25, sand * k], color: stone, cast: false });
  const A = (x0 - ox) / k, B = (x1 - ox) / k, st = niceStep(70 / k);
  // Fermi in S: paletti a ogni tacca dei metri, il molo di partenza, la bandiera di fronte, gli alberi.
  along(A, B, off, st, (x, g, i) => { for (const y of [a - 0.62 * u, b + 0.62 * u]) out.posts.push({ c: [ox + x * k, up + 0.16 * u * k * g, -Y(y)], r: 0.11 * u * k * g, h: 0.34 * u * k * g, color: i ? stone : M.dark ? '#f2ede0' : '#5a564c', cast: false }); });
  if (off > A + 0.5 * u && off < B - 0.5 * u) {
    const X = ox + off * k, z = -Y(b + 0.62 * u), hf = 2.1 * u * k;
    out.rods.push({ a: [X, up, z], b: [X, up + hf, z], r: 0.05 * u * k, color: 'steel', cast: false }); out.boxes.push({ c: [X + 0.6 * u * k, up + hf - 0.42 * u * k, z], s: [1.15 * u * k, 0.8 * u * k, 0.06 * u * k], color: 'yellow', cast: false });
  }
  const trees = []; along(A + 0.5 * u, B - 0.5 * u, off, 2.9 * u, (x, g, i) => { if (rnd(i) > 0.28 && Math.abs(i) > 0) trees.push([ox + (x + (rnd(i + 40) - 0.5) * u) * k, -Y(Math.max(y1, b + 2 * u) - (0.45 + 0.35 * rnd(i + 9)) * u), (1.5 + 0.7 * rnd(i + 20)) * u * k * g, i & 1]); });
  for (const [x, z, t] of trees) out.spots.push({ c: [x, up + 0.4, z], r: 0.34 * t, alpha: dark ? 0.45 : 0.25 });
  const [bx, by] = sp ? [s.xp, s.yp] : [s.x, s.y], th = Math.atan2(s.vpy, s.vpx), B0 = { c: [ox + bx * k, 0, -Y(by)], len: len * k, th, color: 'red' };
  addBoat(out, { ...B0, c: [B0.c[0], 0.045 * len * k, B0.c[2]] });
  after.push(() => {
    for (const [x, z, t, d] of trees) tree({ c: [x, up, z], h: t, k: d });
    drawBoat(B0);
    riverSkin({ box: [x0, x1, Y(a), Y(b)], z: 0.02 * u * k, o: [ox, oy], u: u * k, X: cx / u, t: s.t,
      boat: { p: [s.xp / u, s.yp / u], th, len: len / u, run: s.t >= s.tEnd ? 0.01 : Math.hypot(s.xp, s.yp) / u, v: Math.hypot(s.vpx, s.vpy) > 0.05 && s.t > 0 && s.t < s.tEnd ? 1 : 0 } });
  });
  return { up, near: a - 1.15 * u };
}

function trainSolids(out, after, c, s, p, sp, M) {
  const { k, ox, oy, box } = c, dark = M.dark, off = sp ? -s.X : 0, cx = sp ? 0 : s.X, R = ball3(k), top = Y_DECK - R;
  const at = (x, y, z) => [ox + x * k, oy + y * k, z * k]; at.k = k;
  const x0 = (box[0] + EDGE - ox) / k, x1 = (box[1] - EDGE - ox) / k, xm = (x0 + x1) / 2, w = x1 - x0, V = v => v.map(q => q * k);
  // Rotaie, traversine e massicciata; dietro, un palo a ogni tacca dei metri. Tutto fermo in S.
  for (const z of [0.72, -0.72]) out.boxes.push({ c: at(xm, -0.06, z), s: V([w, 0.12, 0.1]), color: 'steel', cast: false });
  along(x0 + 0.2, x1 - 0.2, off, 0.8, (x, g) => out.boxes.push({ c: at(x, -0.16, 0), s: V([0.24 * g + 0.01, 0.12, 2.3]), color: 'wood', cast: false }));
  const st = niceStep(70 / k); along(x0 + 0.3, x1 - 0.3, off, st, (x, g, i) => {
    out.rods.push({ a: at(x, -0.2, -2.0), b: at(x, -0.2 + 3.6 * g, -2.0), r: 0.05 * k, color: i ? (dark ? '#6f655a' : '#a08b72') : (dark ? '#d9d2c0' : '#5a564c'), cast: false });
    out.boxes.push({ c: at(x, -0.2 + 3.3 * g, -2.0), s: V([0.7 * g + 0.01, 0.07, 0.07]), color: dark ? '#6f655a' : '#a08b72', cast: false });
  });
  addWagon(out, { at, cx, half: CAR, top });
  // Chi lancia sta dietro la palla: la mano la regge finché non parte, poi si abbassa.
  const g = clamp(s.t / Math.max(0.2 * s.tEnd, 1e-6), 0, 1), q = g * g * (3 - 2 * g);
  person(out, at, cx - 0.5, top, -0.5, [cx - 0.24 * q, Y_HAND - R - 0.04 - 0.62 * q, -0.32 * q]);
  const [bx, by] = sp ? [s.xp, s.yp] : [s.x, s.y];
  out.balls.push({ c: at(bx, by, 0), r: R * k, color: 'red' });
  out.boxes.push({ c: at(xm, -0.62, 0), s: V([w, 0.84, 5]), color: dark ? '#4a4d55' : '#b3ada0', mu: 0.8, cast: false });
  (out.groups ??= []).push({ c: [ox + cx * k, 0], r: (CAR + 0.25) * k, n: 3 });   // lontano dal carro niente ombre da cercare
  after.push(() => drawWagon({ at, cx, half: CAR, run: s.X, top, bogie: 0.7 * CAR }));
  return { R, front: 2.5 };
}

/* ---------------- Una scena, un osservatore ---------------- */

// so = plastico già disegnato in 3D: { up, near } (fiume) o { R, front } (treno); qui restano assi, traiettorie, frecce e numeri.
function drawView(Q, S, s, p, ui, sp, path, so = null) {
  const M = S.M, river = p.scene === 'river', off = sp ? -s.X : 0, cx = sp ? 0 : s.X, kv = kvOf(p), px = 1 / Q.cam.scale, b = Q.cam.bounds();
  const frame = sp ? 'applied' : 'text', other = sp ? 'text' : 'applied', key = sp ? 'P' : 'S', ax = river ? p.L * 0.11 : 1.3, oy = river ? 0 : Y_DECK;
  if (so) solidMarks(Q, S, p, off, so);
  else if (river) riverFlat(Q, p.L, off, cx);
  else {
    marks(Q, off, 0, { up: 3.4, dy: 19 });
    Q.line([[b.x0, 0], [b.x1, 0]], { color: 'muted', width: 2 });
    flatcarFlat(Q, cx, -s.X / 0.32); personFlat(Q, cx - 0.45, Y_DECK, [cx, Y_HAND]);
  }

  // Sull'acqua l'alone delle scritte è acqua scura, non il nero del fondo.
  const lab = labeler(so && river ? Object.assign(Object.create(S), { M: { ...M, bg: M.dark ? '#0d2f41' : '#d5ebf2' } }) : S, Q);
  // Assi del riferimento di chi guarda e, appena si staccano, quelli dell'altro.
  const axes = (x, y, col, name, al) => {
    if (so) al *= clamp(Math.min(x - b.x0, b.x1 - ax - x) / px / 16 - 1, 0, 1);   // fuori dal plastico niente assi
    if (al < 0.03) return;
    Q.arrow(x, y, x + ax, y, { color: col, key: 'ax' + name + key, width: 1.8, head: 8, alpha: al }); Q.arrow(x, y, x, y + ax, { color: col, key: 'ay' + name + key, width: 1.8, head: 8, alpha: al });
    const u = Q.S(x + ax, y)[0] + 6, v = Q.S(x, y)[1] + (so && !river && !(y > 0) ? 0 : river || y > 0 ? -13 : 15);   // il nome sta sulla punta dell'asse orizzontale: lì non passa nessuno
    if (!S.snap) tex(Q, u, v, name, { size: 17, color: Q.col(col), halo: M.bg, alpha: al });
    lab.blockS(u, v, 11, 10);
  };
  const apart = clamp((Math.abs(s.X) / px - 30) / 40, 0, 1);
  axes(sp ? -s.X : s.X, sp ? 0 : oy, other, sp ? 'S' : "S'", 0.75 * apart);
  axes(0, sp ? oy : 0, frame, sp ? "S'" : 'S', 0.95);

  // Traiettoria: percorsa piena, prevista tratteggiata.
  const col = sp ? 'applied' : 'vel', done = sp ? s.trailP : s.trailS, next = sp ? path.Sp : path.S;
  const [bx, by] = sp ? [s.xp, s.yp] : [s.x, s.y], [ex, ey] = next[next.length - 1];
  if (s.tEnd > s.t) {
    Q.line(createPts(next, S.grow('previsto' + key, 0.9)), { color: col, width: 1.6, alpha: 0.65, dash: [5, 6] });
    if (!river || s.vpy > 1e-9) Q.circle(ex, ey, 4, { fill: M.bg, stroke: col, width: 1.8, alpha: 0.9 });
  }
  let R;
  if (so) R = river ? boat3(p, Q.cam.k) * 0.4 / px : so.R / px;
  // Nel modello pieno la traccia si ferma al bordo del corpo: non gli passa sopra.
  const stop = so ? trimEnd([...done, [bx, by]], (R + 2) * px) : [...done, [bx, by]];
  if (stop.length > 1) Q.line(stop, { color: col, width: 3 });

  if (so) { /* la barca o la pallina sono solide */ } else if (river) { const len = boatLen(p, Q.cam.scale) * ui.size('body') * S.born('boat'); boatFlat(Q, bx, by, Math.atan2(s.vpy, s.vpx), len); R = len * 0.32; }
  else { const k = ui.size('body') * S.born('ball'); ball(Q, bx, by, { r: 0.13 * k, color: 'red', minPx: 9 * k, spin: s.t * 6 }); R = Math.max(0.13 / px, 9) * k; }
  lab.block(bx, by, R + 2);

  // Il riferimento che si muove porta la sua velocità: V vista da S, −V (le rive, il suolo) vista da S′.
  if (Math.abs(s.VX) > 1e-9 && (sp || !river || !p.showTri)) {   // nel fiume visto dalla riva V è già nel triangolo
    const sg = sp ? -1 : 1, dx = sg * kv * s.VX, name = sp ? '-\\vec V' : '\\vec V';
    if (river) {
      const right = so && s.vpx <= 0, x = right ? b.x1 - 62 * px - Math.max(0, dx) : dx > 0 ? b.x0 + 26 * px : b.x0 + 58 * px - dx,   // dalla parte dove la barca non arriva
         y = sp ? p.L + 17 * px : p.L * 0.5;
      Q.arrow(x, y, x + dx, y, { color: 'friction', key: 'V' + key, width: 3.5 }); lab(x, y, x + dx, y, name, 'friction', 'V' + key);
    } else {
      // Da terra sotto il carro, nome e freccia centrati nello spazio tra le ruote; dal treno in alto, dove scorre il paesaggio. Il nome sta dietro la coda.
      const nm = 26 * px, tail = Math.min(-6 * px, nm - Math.min((Math.abs(dx) + nm) / 2, WHEEL_IN - 0.1));
      const u = Math.sign(dx), x = sp ? (u < 0 ? b.x1 - 48 * px : b.x1 - 20 * px - dx) : cx + u * tail, y = sp ? (so ? 4.85 : 4.35) : 0.32, [a, c] = Q.S(x, y);
      Q.arrow(x, y, x + dx, y, { color: 'friction', key: 'V' + key, width: 3.5 });
      if (!S.snap) tex(Q, a - u * (sp ? 20 : 13), sp ? c : c + 2, name, { size: sp ? 17 : 15, color: M.vec.friction, halo: M.bg, alpha: rate01(S.grow('arr:V' + key)) });
    }
  }

  if (so) R = Math.min(R, 26);
  // Velocità del corpo: da S la somma v = v′ + V, da S′ soltanto v′.
  const vp = [kv * s.vpx, kv * s.vpy], v = [kv * s.vx, kv * s.vy], A = (q, w, name, c, k, o = {}) => {
    Q.arrow(q[0], q[1], q[0] + w[0], q[1] + w[1], { color: c, key: k, width: 4, ...o });
    return [q[0], q[1], q[0] + w[0], q[1] + w[1], name, c, k];
  };
  const tip = [bx + vp[0], by + vp[1]], landed = s.t >= s.tEnd;
  if (landed) { /* arrivato: resta quanto si è spostato */ }
  else if (sp) {
    const q = A([bx, by], vp, "\\vec v'", 'applied', 'vpP'), [m0, m1] = Q.S((q[0] + q[2]) / 2, (q[1] + q[3]) / 2);
    lab.side(q[0], q[1], q[2], q[3], [m0 + 9, m1 + 4], q[4], q[5], q[6]);
    if (!river && Math.abs(p.A) > 1e-9 && !landed) lab(...A([bx, by], [-kv * p.A * 2, 0], '-\\vec A', 'acc', 'AP', { width: 3.5 }));
  } else if (p.showTri && Math.abs(s.VX) > 1e-9) {
    const [g0, g1] = Q.S(bx + (vp[0] + v[0]) / 3, by + (vp[1] + v[1]) / 3), side = (q, delay) => lab.side(q[0], q[1], q[2], q[3], [g0, g1], q[4], q[5], q[6], { delay });
    const q1 = A([bx, by], vp, "\\vec v'", 'applied', 'vpS'), q2 = A(tip, [v[0] - vp[0], v[1] - vp[1]], '\\vec V', 'friction', 'VtS', { width: 3.5, delay: 0.35 }), q3 = A([bx, by], v, '\\vec v', 'vel', 'vS', { width: 4.5, delay: 0.7 });
    side(q3, 0.7); side(q1, 0); side(q2, 0.35);
  } else lab(...A([bx, by], v, '\\vec v', 'vel', 'vS', { width: 4.5 }), {});

  // Al via, l'angolo di lancio; all'arrivo, quanto si è spostato il corpo per chi guarda.
  if (s.t === 0 && Math.abs(p.phi) > 0.5 && p.vp > 0 && (sp || p.view === 'S')) {
    angleMark(Q, bx, by, Math.max(26, R + 9), 0, p.phi * deg, `\\varphi=${degTeX(p.phi * deg)}`, { grow: S.grow('phi', 0.7) });
  }
  if (landed && !S.snap) {
    const u = S.grow('arrivo' + key, 0.6), x = bx, y = river ? p.L : 0, val = river ? `${sp ? "x'" : 'd'}=${uq('m', x)}` : `${sp ? "x'" : 'x'}=${uq('m', x)}`;
    if (Math.abs(x) / px > 24) brace(Q, [Math.min(0, x), y], [Math.max(0, x), y], val, { side: river && !so ? 1 : -1, gap: river ? 12 : so ? 1.45 / px + 4 : 30, color: M.vec[col], grow: u });
  }
}

// Accorcia una spezzata di d (m) dalla fine.
function trimEnd(pts, d) {
  const out = pts.slice();
  while (out.length > 1) {
    const [ax, ay] = out[out.length - 2], [bx, by] = out[out.length - 1], l = Math.hypot(bx - ax, by - ay);
    if (l > d) { const u = 1 - d / l; out[out.length - 1] = [ax + (bx - ax) * u, ay + (by - ay) * u]; return out; }
    d -= l; out.pop();
  }
  return out;
}
// Numeri dei metri sul plastico: sulla sponda vicina, o sulla faccia davanti della massicciata. Nel fiume anche la linea «di fronte» alla partenza.
function solidMarks(Q, S, p, off, so) {
  const river = p.scene === 'river', { k, ox, box } = Q.cam, M = S.M, st = niceStep(70 / k), A = (box[0] + EDGE - ox) / k, B = (box[1] - EDGE - ox) / k;
  if (river) Q.line([[off, 0], [off, p.L]], { color: 'text', width: 1.2, alpha: 0.38, dash: [3, 6] });
  for (let i = Math.ceil((A - off) / st); i * st + off <= B; i++) {
    const x = i * st + off, al = clamp(Math.min(x - A, B - x) * k / 16, 0, 1), [a, b] = river ? Q.at(x, so.near, so.up) : Q.at(x, -0.62, so.front);
    if (al > 0.05) tex(Q, a, b + 5, `${tn(i * st, 0)}${i === 0 ? '\\ \\mathrm{m}' : ''}`, { size: 13.5, color: M.text, halo: M.bg, alpha: 0.9 * al });
  }
}

export default {
  id: 'relative',
  sceneVec: ['v'],   // la velocità è già sulla scena: niente simbolo doppio
  title: 'Moti relativi',
  subtitle: 'Due sistemi di riferimento e la composizione delle velocità',
  params: [
    { key: 'scene', type: 'select', label: 'Situazione', value: 'river',
      options: [{ label: 'Barca sul fiume', value: 'river' }, { label: 'Pallina dal treno', value: 'train' }] },
    { key: 'view', type: 'select', label: 'Punto di vista', value: 'both', live: true,
      options: [{ label: 'Da S', value: 'S' }, { label: 'Da S′', value: 'Sp' }, { label: 'Entrambi', value: 'both' }] },
    { key: 'V', quick: true, label: 'Velocità di S′ rispetto a S, V', unit: 'm/s', min: -50, max: 50, step: 0.5, value: 2, tune: true },
    { key: 'A', label: 'Accelerazione di S′, A', unit: 'm/s²', min: -10, max: 10, step: 0.1, value: 0, tune: true },
    { key: 'vp', quick: true, label: 'Velocità del corpo in S′, v′', unit: 'm/s', min: 0, max: 50, step: 0.5, value: 3, tune: river },
    { key: 'phi', quick: true, label: 'Direzione di v′ (da +x)', unit: '°', min: -180, max: 180, step: 1, value: 90, tune: river },
    { key: 'L', label: 'Larghezza del fiume L', unit: 'm', min: 5, max: 500, step: 1, value: 20, tune: river },
    { key: 'tMax', label: 'Durata se non attraversa', unit: 's', min: 5, max: 300, step: 5, value: 30 },
    { key: 'g', label: 'Gravità g (treno)', unit: 'm/s²', min: 1, max: 25, step: 0.01, value: 9.81, tune: true },
    { key: 'show3d', type: 'toggle', label: 'Vista 3D', value: true, live: true, refit: true },
    { key: 'showTri', type: 'toggle', label: 'Triangolo delle velocità', value: true, live: true },
    { key: 'showTrace', type: 'toggle', label: 'Grafici x(t) e x′(t) sulla scena', value: false, live: true, refit: true },
  ],

  presets: [
    { label: 'Fiume: prua perpendicolare', values: { scene: 'river', V: 2, A: 0, vp: 3, phi: 90, L: 20 } },
    { label: 'Fiume: traversata dritta', values: { scene: 'river', V: 2, A: 0, vp: 3, phi: 131.8, L: 20 } },
    { label: 'Treno: lancio in verticale', values: { scene: 'train', V: 10, A: 0, vp: 6, phi: 90, g: 9.81 } },
    { label: 'Treno che accelera', values: { scene: 'train', V: 10, A: 3, vp: 6, phi: 90, g: 9.81 } },
    { label: 'Treno: lancio all\'indietro (v′ = V)', values: { scene: 'train', V: 10, A: 0, vp: 10, phi: 180, g: 9.81 } },
  ],

  // Il foglio in px dell'area libera: i riquadri lo riempiono da soli (layout).
  view(p) { const F = sheet(p); fitted = `${F.W}|${F.H}`; return { xmin: 0, xmax: F.W, ymin: 0, ymax: F.H }; },
  drawBackground(ctx, cam, colors) {
    if (ctx.canvas.isConnected && view3on) { ctx.clearRect(0, 0, cam.w, cam.h); return; }
    ctx.fillStyle = palette(colors).bg; ctx.fillRect(0, 0, cam.w, cam.h);
  },
  orbit(dx, dy, p) { return orbit3d('relative', !!p.show3d, dx, dy); },

  init(p) {
    const m = model(p), c = stateAt(p, m, 0);
    return { t: 0, tEnd: m.tEnd, tuned: false, ...c, trailS: [[c.x, c.y]], trailP: [[c.xp, c.yp]], trX: [[0, c.x]], trXp: [[0, c.xp]], trY: [[0, c.y]] };
  },

  step(s, dt, p) {
    const t1 = Math.min(s.t + dt, s.tEnd);
    advance(s, t1 - s.t, p); s.t = t1;
    const last = s.trailP[s.trailP.length - 1], lastS = s.trailS[s.trailS.length - 1];
    const tol = p.scene === 'river' ? p.L / 400 : 0.03;
    if (s.t >= s.tEnd || Math.hypot(s.xp - last[0], s.yp - last[1]) > tol || Math.hypot(s.x - lastS[0], s.y - lastS[1]) > tol) {
      s.trailS.push([s.x, s.y]);
      s.trailP.push([s.xp, s.yp]);
    }
    s.trX.push([s.t, s.x]); s.trXp.push([s.t, s.xp]); s.trY.push([s.t, s.y]);   // campioni dei grafici sulla scena
  },

  // In corsa le posizioni non saltano: cambiano le velocità (V si somma a quella già presa con A) e l'istante d'arrivo.
  retune(s, p, old) {
    s.VX += p.V - old.V;
    if (p.scene === 'river') { const m = model(p); s.vpx = m.vpx; s.vpy = m.vpy; }
    link(s, p);
    s.tuned = true; s.tEnd = endFrom(s, p);
  },

  done: s => s.t >= s.tEnd,
  // Rallentamento dolce automatico per lanci/traversate brevi (~6,5 s reali).
  timeScale: s => Math.max(0.09, Math.min(1, (s?.tEnd ?? 6.5) / 6.5)),

  sample(s) {
    return { t: s.t, x: s.x, xp: s.xp, y: s.y, vx: s.vx, vpx: s.vpx, VX: s.VX, vy: s.vy };
  },

  graphs: [
    { title: 'Posizione x', series: [{ key: 'x', label: 'x in S (m)', color: 'vel' }, { key: 'xp', label: 'x′ in S′ (m)', color: 'applied' }] },
    { title: 'Velocità x', series: [{ key: 'vx', label: 'vₓ in S (m/s)', color: 'vel' }, { key: 'vpx', label: 'v′ₓ in S′ (m/s)', color: 'applied' }, { key: 'VX', label: 'V di S′ (m/s)', color: 'friction' }] },
    { title: 'Posizione y', series: [{ key: 'y', label: 'y = y′ (m)', color: 'normal' }] },
  ],

  // Il corpo (barca o pallina) per il diagramma di corpo libero e il ridimensionamento estetico.
  bodies(s, p, { size }) {
    if (!lay) return [];
    const k = size('body'), sp = p.view === 'Sp', C0 = sp ? lay.P : lay.S, scale = C0.scale;
    const rPx = p.scene === 'river' ? boatLen(p, scale) * k / 2 : Math.max(0.13 * scale, 10) * k;
    const v = sp ? [s.vpx, s.vpy] : [s.vx, s.vy];
    let a, forces, note;
    if (p.scene === 'river') {
      if (!sp && Math.abs(p.A) > 1e-9) {
        a = [p.A, 0];
        forces = [{ name: 'F_c', fx: p.A, fy: 0, color: 'friction' }];
        note = '\\text{vista dall’alto (1 kg): trascinata dalla corrente}';
      } else {
        a = [0, 0];
        forces = [];
        note = sp
          ? "\\text{vista dall’alto (1 kg): in } S'\\ \\vec a' = \\vec 0"
          : '\\text{vista dall’alto (1 kg): } \\sum\\vec F = \\vec 0 \\Rightarrow \\vec v = \\text{cost.}';
      }
    } else if (sp) {
      a = [-p.A, -p.g];
      forces = [{ name: 'P', fx: 0, fy: -p.g, color: 'weight' }];
      if (Math.abs(p.A) > 1e-9) forces.push({ name: 'F_{\\text{app}}', fx: -p.A, fy: 0, color: 'acc' });
      note = Math.abs(p.A) > 1e-9
        ? "\\text{in } S'\\text{ (non inerziale) compare la forza apparente } -m\\vec A"
        : "\\text{massa di riferimento } 1\\ \\mathrm{kg}: S'\\text{ è inerziale}";
    } else {
      a = [0, -p.g];
      forces = [{ name: 'P', fx: 0, fy: -p.g, color: 'weight' }];
      note = '\\text{massa di riferimento } 1\\ \\mathrm{kg}: \\text{in volo agisce solo il peso}';
    }
    const V = p.show3d && view3, at = [C0.ox + (sp ? s.xp : s.x) * C0.k, C0.oy + s.y * C0.k];
    const pos = V ? { ...(([x, y]) => ({ x, y }))(V.p(...at, 0)), wx: at[0], wy: at[1], z: 0, proj: (...w) => V.p(...w), noResize: true } : { x: at[0], y: at[1] };
    return [{
      key: 'body', title: p.scene === 'river' ? 'la barca' : 'la pallina',
      ...pos, rPx: V ? (p.scene === 'river' ? boat3(p, C0.k) * scale * 0.36 : ball3(C0.k) * scale * 1.3) : rPx,
      m: 1, color: 'red', v, a, forces, note,
    }];
  },

  // La punta di v′ si trascina: in S′ (o nel triangolo, se si guarda solo da S). La barca si governa anche in corsa, la pallina solo al lancio.
  dragTune: true,
  handles(s, p) {
    if (!lay || (p.scene === 'train' && s.t > 0) || (s.t >= s.tEnd && s.t > 0)) return [];
    const c = p.view === 'S' ? lay.S : lay.P, kv = kvOf(p), x = p.view === 'S' ? s.x : s.xp;
    const q = [c.ox + (x + kv * s.vpx) * c.k, c.oy + (s.y + kv * s.vpy) * c.k], [X, Y] = p.show3d && view3 ? view3.p(...q, 0) : q;
    return [{ id: 'vp', x: X, y: Y }];
  },

  drag(id, wx, wy, p) {
    if (id !== 'vp' || !lay || !lastS) return;
    if (p.show3d && view3) [wx, wy] = view3.unproject(wx, wy, 0);
    const c = p.view === 'S' ? lay.S : lay.P, kv = kvOf(p), dx = (wx - c.ox) / c.k - (p.view === 'S' ? lastS.x : lastS.xp), dy = (wy - c.oy) / c.k - lastS.y;
    p.vp = clamp(Math.round(Math.hypot(dx, dy) / kv * 2) / 2, 0, 20);
    if (p.vp > 0) p.phi = clamp(Math.round(Math.atan2(dy, dx) / deg), -180, 180);
  },

  mount(api) { stage.reset(); appCam = api?.cam ?? null; lay = null; view3 = null; view3on = true; },

  draw(P, s, p, ui) {
    const S = stage.begin(P, ui), M = S.M, { ctx, cam } = P, path = ahead(s, p);
    // Mentre si trascina la punta di v′ l'inquadratura resta ferma sotto il dito; per il resto scivola da una all'altra.
    const drag = ui.active === 'vp' && lay?.goal && !S.snap, L = drag ? lay.goal : layout(s, p, path), F = L.F;
    const [k, cut, x1, oxS, oxP, oyS, oyP] = S.smooth('riquadri:' + p.scene, L.v, 0.14);
    const yMid = F.y0 + (F.y1 - F.y0 - GAP) / 2, boxS = [F.x0, cut, L.stack ? yMid + GAP : F.y0, F.y1], boxP = [L.stack ? F.x0 : cut + GAP, x1, F.y0, L.stack ? yMid : F.y1];
    const cS = paneCam(cam, k, oxS, oyS, boxS), cP = paneCam(cam, k, oxP, oyP, boxP);
    // Il pannello si apre o si chiude: l'area libera cambia e il foglio va inquadrato di nuovo (se l'utente non ha spostato la vista).
    if (!S.snap && fitted !== `${F.W}|${F.H}`) { fitted = `${F.W}|${F.H}`; setTimeout(() => ui.api?.fit?.()); }
    if (!S.snap) { lay = { S: cS, P: cP, goal: L }; lastS = s; }
    const river = p.scene === 'river', vS = p.view !== 'Sp', vP = p.view !== 'S';
    const V3 = S.snap ? null : camera3d(S, 'relative', !!p.show3d, TILT[p.scene], 0, { up: upOf(p), lens: LENS }), V = V3?.tilt() > 0.001 ? V3 : null, S0 = P.S;
    if (!S.snap) { view3 = V; view3on = !!V; }
    P.flat = S0.bind(P);
    const so = V ? this.solid(S, s, p, [[cS, false], [cP, true]]) : {};
    for (const [c, sp, on, name] of [[cS, false, vS, river ? '\\text{Visto dalla riva, }S' : '\\text{Visto da terra, }S'], [cP, true, vP, river ? "\\text{Visto dall’acqua, }S'" : "\\text{Visto dal treno, }S'"]]) {
      const [l, r, b, t] = c.box;
      if (r - l < 40) continue;
      const [a0, b0] = cam.toScreen(l, t), [a1, b1] = cam.toScreen(r, b), al = clamp((r - l) / 200, 0, 1), Q = panePainter(P, S, c);
      if (V) { Q.at = (x, y, z) => P.flat(...V.p(c.ox + x * c.k, c.oy + y * c.k, z * (river ? 1 : c.k))); Q.S = (x, y) => Q.at(x, y, 0); }
      const pl = so[sp]; if (V && !pl) continue;
      ctx.save();
      ctx.beginPath(); ctx.rect(a0, b0 + (S.snap ? 0 : HEAD * 0.9), a1 - a0, b1 - b0 + (V ? 60 : 0)); if (!V || Math.abs(V.yaw) < 0.02) ctx.clip();   // a camera girata il riquadro non è più un rettangolo
      drawView(Q, S, s, p, ui, sp, path, pl);
      ctx.restore();
      const z0 = F.phone ? 14 : 18, z = Math.max(11, Math.min(z0, z0 * (a1 - a0 + GAP * 0.4) / texBox(P, name, z0).w));   // riquadro stretto: il titolo ci sta dentro
      if (!S.snap && on) tex(P, a0 + 4, b0 + 12, name, { size: z, color: sp ? M.vec.applied : M.text, halo: M.bg, align: 'left', alpha: al * S.grow('nome' + name, 0.5) });
      if (p.showTrace && !S.snap) xChart(P, S, s, p, sp, a0, a1, path);
    }
    if (p.view === 'both' && !L.stack) {
      const [a, b0] = cam.toScreen(cut + GAP / 2, F.y1), [, b1] = cam.toScreen(0, F.y0);
      ctx.save(); ctx.globalAlpha = 0.4; ctx.strokeStyle = M.muted; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(a, b0); ctx.lineTo(a, b1); ctx.stroke(); ctx.restore();
    }
    for (const h of this.handles(s, p)) P.handle(h.x, h.y, ui.active === 'vp');
  },

  // I plastici dei riquadri visibili, in una scena sola.
  solid(S, s, p, panes) {
    const river = p.scene === 'river', F = sheet(p), k = panes[0][0].k, after = [], so = {}, U = river ? p.L / 20 * k : k;
    const out = { boxes: [], rods: [], balls: [], beams: [], posts: [], spots: [], unit: U, up: upOf(p), cx: (F.x0 + F.x1) / 2, far: clamp(0.85 * F.W / U, 14, 96) };
    for (const [c, sp] of panes) if (c.box[1] - c.box[0] > 90 && c.box[3] - c.box[2] > 60) so[sp] = (river ? riverSolids : trainSolids)(out, after, c, s, p, sp, S.M);
    const ys = panes.filter(([, sp]) => so[sp]).map(([c]) => c.oy);
    if (river) { out.floor = -1.5 * U; out.cz = -(Math.min(...ys) + p.L * k / 2); out.light = [-0.45, 0.80, 0.45]; } else { out.floor = Math.min(...ys) - 1.04 * k; out.light = [-0.35, 0.88, 0.55]; }
    solidScene(out); for (const f of after) f();
    return so;
  },

  // Condizione mostrata sulla scena: dove arriva la barca, o dove ricade la pallina.
  regime(s, p) {
    const c = this.condition(s, p), top = appCam?.w > 680 ? (appCam.padFn?.().top ?? 126) + 6 : null;
    return c && { ...c, ...(top ? { top } : {}) };
  },
  condition(s, p) {
    if (s.tuned) return null;   // moto cambiato in corsa: le previsioni dall'inizio non valgono più
    const m = model(p);
    if (p.scene === 'river') {
      if (m.vpy <= 1e-9) return { key: 'never', color: 'weight', title: '\\text{Non raggiunge l’altra riva}', why: "v'_y\\le 0" };
      if (p.A !== 0) return null;
      const u = m.vpx + p.V;
      if (Math.abs(u) < 0.02) return { key: 'straight', color: 'normal', title: '\\text{Arriva dritta di fronte}', why: "v'_x+V\\approx 0" };
      if (p.V === 0) return null;
      const strong = p.vp <= Math.abs(p.V), up = u * p.V < 0;
      if (strong) return { key: 'strong', color: 'friction', title: '\\text{Corrente troppo forte}', why: `v'=${uq('m/s', p.vp)}\\le|V|=${uq('m/s', Math.abs(p.V))}` };
      return { key: up ? 'up' : 'dn', color: 'vel', title: `\\text{Arriva più a ${up ? 'monte' : 'valle'}}`, why: `v'_x+V=${uq('m/s', u)}` };
    }
    // Lanciata all'indietro alla velocità del treno: per chi è a terra cade e basta.
    if (Math.abs(p.V) > 0.02 && Math.abs(m.vpx + p.V) < 0.02) return { key: 'drop', color: 'vel', title: '\\text{Da terra: moto verticale}', why: "v_x=v'_x+V=0" };
    if (m.vpy <= 1e-9) return null;
    const x = m.vpx * m.tEnd - 0.5 * p.A * m.tEnd ** 2, X = `x'=${uq('m', x)}`;
    if (Math.abs(x) > CAR) return { key: 'out', color: 'weight', title: '\\text{Cade fuori dal carro}', why: `|x'|>${uq('m', CAR, 0)}` };
    if (Math.abs(x) < 0.02) return { key: 'hand', color: 'normal', title: '\\text{Ricade nel punto di lancio}', why: "x'\\approx 0" };
    return { key: x < 0 ? 'back' : 'front', color: 'applied', title: `\\text{Ricade più ${x < 0 ? 'indietro' : 'avanti'} sul carro}`, why: X };
  },

  formulas(s, p) {
    const m = model(p), river = p.scene === 'river', u = x => `\\ \\mathrm{${x}}`;
    const sgn = x => (x < 0 ? '-' : '+'), abs = Math.abs;
    // Stessi colori della scena: v (in S) azzurra, v′ (in S′) rosa, V e A di S′.
    const Vs = x => C('vel', x), Vp = x => C('applied', x), VV = x => C('friction', x);
    const now = s.tuned && (!river || p.A) ? '(t)' : '';
    const out = [
      { h: 'Composizione galileiana' },
      { key: true, tex: `${Vs('\\vec v')}=${Vp("\\vec{v}'")}+${VV('\\vec V')}${p.A ? `\\qquad \\vec a=\\vec{a}'+${C('acc', '\\vec A')}` : ''}` },
      { tex: `${Vp("v'_x")}=${un('m/s', s.vpx)}\\quad ${Vp("v'_y")}=${un('m/s', s.vpy)}\\quad ${VV('V')}=${uq('m/s', s.VX)}` },
      // Dopo un cambio in corsa le leggi scritte dall'inizio (v′cos φ + V, − g t…) non valgono più: restano i valori di adesso.
      { key: true, tex: `${Vs(`v_x${now}`)}=${Vp("v'_x")}+${VV('V')}=${un('m/s', s.vx)}\\quad ${Vs(`v_y${now}`)}=${un('m/s', s.vy)}` },
      !river && { key: !s.tuned, tex: `${Vp("v'_x")}=v'\\cos\\varphi-At=${un('m/s', s.vpx)}` },
      { key: river, tex: `|${Vs('\\vec v')}|=${uq('m/s', Math.hypot(s.vx, s.vy))}` },
    ];
    if (river) {
      out.push({ h: 'Traversata' });
      if (s.tuned) out.push(m.vpy > 1e-9 ? { tex: `\\text{arrivo all'altra riva a } t=${uq('s', s.tEnd)}` } : null);
      if (m.vpy > 1e-9) {
        if (!s.tuned) out.push({ key: true, tex: `t=\\dfrac{L}{v'_y}=\\dfrac{${un('m', p.L, 0)}}{${un('m/s', m.vpy)}}=${uq('s', m.tEnd)}` });
        if (s.tuned) void 0;
        else if (p.A === 0) out.push({ tex: `d=(v'_x+V)\\,t=${un('m/s', m.vpx + p.V)}\\cdot${tn(m.tEnd)}=${uq('m', (m.vpx + p.V) * m.tEnd)}` });
        else out.push({ tex: `d=v'_x t+V t+\\tfrac12At^2=${uq('m', m.vpx * m.tEnd + p.V * m.tEnd + 0.5 * p.A * m.tEnd ** 2)}` });
      } else out.push({ tex: `v'_y\\le 0:\\ \\text{la barca non raggiunge l'altra riva}`, cls: 'warn' });
      if (p.A === 0 && p.V !== 0) out.push(p.vp > abs(p.V)
        ? { tex: `\\text{per arrivare dritti: }\\cos\\varphi=-\\dfrac{V}{v'}\\Rightarrow\\varphi=${tn(Math.acos(-p.V / p.vp) / deg, 1)}^\\circ` }
        : { tex: `v'\\le|V|:\\ \\text{impossibile arrivare dritti}`, cls: 'warn' });
    } else {
      const ex = m.vpx * m.tEnd - 0.5 * p.A * m.tEnd ** 2;
      if (s.tuned) out.push({ h: 'Atterraggio sul pianale' }, { tex: `t_{\\text{volo}}=${uq('s', s.tEnd)}` });
      else out.push(
        { h: 'Leggi orarie' },
        { tex: `\\text{in S: }x=${un('m/s', p.V + m.vpx)}\\,t\\qquad y=${un('m', Y_HAND, 0)}${sgn(m.vpy)}${un('m/s', abs(m.vpy))}\\,t-${un('m/s²', p.g / 2, 3)}\\,t^2` },
        { tex: `\\text{in S}':\\ x'=x-X=${un('m/s', m.vpx)}\\,t${p.A ? `${sgn(-p.A)}${un('m/s²', abs(p.A) / 2, 2)}\\,t^2` : ''}\\qquad y'=y` },
        { h: 'Atterraggio sul pianale' },
        { tex: `t_{\\text{volo}}=${uq('s', m.tEnd)}\\qquad x'=${uq('m', ex)}` },
        abs(ex) > CAR && { tex: `|x'|>${uq('m', CAR, 0)}:\\ \\text{la pallina cade fuori dal carro}`, cls: 'warn' },
      );
    }
    out.push(
      { h: 'Istante attuale' },
      { tex: `t=${uq('s', s.t)}\\qquad X=${uq('m', s.X)}` },
      { tex: `\\text{S: }(${un('m', s.x)},\\ ${un('m', s.y)})\\qquad \\text{S}':\\ (${un('m', s.xp)},\\ ${un('m', s.yp)})` },
    );
    return out.filter(Boolean);
  },

  theory: `
<h2>Moti relativi</h2>
<p>Lo stesso moto appare diverso a osservatori diversi. Un <b>sistema di riferimento</b> è un osservatore con i suoi assi e il suo orologio. Qui ne usiamo due: $S$, fermo rispetto al suolo, e $S'$, che si muove lungo $x$ con velocità $V$ (l'acqua del fiume, oppure il treno).</p>

<h3>Trasformazioni di Galileo</h3>
<p>Se all'istante $t=0$ le origini coincidono e $S'$ si muove di moto uniforme:</p>
$$x = x' + V t \\qquad y = y' \\qquad t = t'$$
<p>Nella simulazione i due riquadri mostrano lo stesso istante: a sinistra ciò che vede $S$, a destra ciò che vede $S'$. Ognuno disegna fermo il proprio riferimento e vede scorrere l'altro.</p>
<p>Il tempo è lo stesso per tutti: è l'ipotesi della fisica classica, che cade solo a velocità vicine a quella della luce.</p>

<h3>Composizione delle velocità</h3>
<p>Derivando le trasformazioni rispetto al tempo:</p>
$$\\vec v = \\vec{v}' + \\vec V$$
<p>La velocità rispetto a $S$ (<i>assoluta</i>) è la somma vettoriale della velocità rispetto a $S'$ (<i>relativa</i>) e della velocità di $S'$ rispetto a $S$ (<i>di trascinamento</i>). I tre vettori formano un triangolo: attiva «Triangolo delle velocità».</p>

<h3>Esempio: la barca sul fiume</h3>
<p>Una barca ha velocità $v'$ rispetto all'acqua; la corrente ha velocità $V$ rispetto alle rive. Il fiume è largo $L$.</p>
<ul>
  <li><b>Prua perpendicolare alla riva</b> ($\\varphi = 90^\\circ$): il tempo di traversata è il <b>minimo possibile</b>, $t = L/v'$, ma la barca arriva spostata a valle di $d = V\\,t$.</li>
  <li><b>Arrivo dritto di fronte</b>: la prua va inclinata controcorrente in modo che $v'\\cos\\varphi = -V$. Serve $v' > V$, e il tempo diventa $t = L / \\sqrt{v'^2 - V^2}$, più lungo.</li>
</ul>
<div class="box">La corrente non cambia il tempo di traversata, che dipende solo dalla componente di $\\vec{v}'$ perpendicolare alle rive. Moti perpendicolari sono indipendenti, come nel moto parabolico.</div>

<h3>Esempio: la pallina lanciata dal treno</h3>
<p>Una persona su un carro che viaggia a velocità costante lancia una pallina verso l'alto. In $S'$ la pallina sale e ricade nella mano: moto verticale. In $S$ la pallina ha anche la velocità orizzontale $V$ del treno e descrive una <b>parabola</b>. Le due descrizioni sono entrambe corrette: le leggi della dinamica valgono allo stesso modo in tutti i sistemi <b>inerziali</b>, cioè in moto rettilineo uniforme l'uno rispetto all'altro (<b>principio di relatività galileiana</b>).</p>

<h3>Quando S′ accelera: le forze apparenti</h3>
<p>Se $S'$ ha accelerazione $\\vec A$, derivando ancora si ottiene</p>
$$\\vec a = \\vec{a}' + \\vec A \\quad\\Longrightarrow\\quad m\\vec{a}' = \\vec F - m\\vec A$$
<p>Un osservatore in $S'$ vede il corpo accelerare anche senza forze reali in quella direzione. Per salvare la seconda legge di Newton deve introdurre una <b>forza apparente</b> (o fittizia) $-m\\vec A$, opposta all'accelerazione del suo sistema. È la spinta «all'indietro» che si sente in un treno che parte. Nel treno che accelera la pallina ricade <b>dietro</b> la mano, di $\\tfrac12 A t^2$. La forza centrifuga è un altro esempio di forza apparente, in un sistema che ruota.</p>

<h3>Prova con la simulazione</h3>
<ol>
  <li>Fiume: aumenta la corrente $V$ con prua perpendicolare. Il tempo di traversata cambia? E la deriva?</li>
  <li>Con «Traversata dritta» prova a ridurre $v'$ sotto $V$: riesci ancora ad arrivare di fronte?</li>
  <li>Treno: con «Lancio in verticale» confronta i due riquadri. Quale traiettoria è «quella vera»?</li>
  <li>Nel riquadro di $S'$ guarda le rive, o i pali accanto al binario: con quale velocità si muovono?</li>
  <li>Con «Lancio all'indietro» alla velocità del treno, che velocità ha la pallina per chi è a terra? Che traiettoria vede?</li>
  <li>Con «Treno che accelera» misura dove cade la pallina e confronta con $-\\tfrac12 A t_{\\text{volo}}^2$.</li>
</ol>

<h3>Esercizi</h3>
<details><summary>1. Un fiume largo 20 m scorre a 2 m/s. Una barca va a 3 m/s rispetto all'acqua con la prua perpendicolare alla riva. Quanto tempo impiega e di quanto viene trascinata?</summary>
<p>$t = 20/3 \\approx 6{,}67$ s; $d = 2 \\cdot 6{,}67 \\approx 13{,}3$ m; velocità rispetto alla riva $\\sqrt{3^2 + 2^2} \\approx 3{,}61$ m/s.</p></details>
<details><summary>2. Nello stesso fiume, come va orientata la prua per arrivare esattamente di fronte? Quanto dura la traversata?</summary>
<p>$\\cos\\varphi = -2/3 \\Rightarrow \\varphi \\approx 131{,}8^\\circ$ dalla direzione della corrente (cioè $41{,}8^\\circ$ controcorrente rispetto alla perpendicolare); $t = 20 / \\sqrt{9 - 4} \\approx 8{,}94$ s.</p></details>
<details><summary>3. Su un treno che viaggia a 10 m/s una pallina viene lanciata verso l'alto a 6 m/s da 2 m di altezza e ricade sul pianale, 1 m più in basso. Quanto spazio percorre in orizzontale per chi è a terra?</summary>
<p>$t = \\dfrac{6 + \\sqrt{36 + 2 \\cdot 9{,}81 \\cdot 1}}{9{,}81} \\approx 1{,}37$ s; per chi è a terra $x = 10 \\cdot 1{,}37 \\approx 13{,}7$ m; sul treno $x' = 0$.</p></details>
<details><summary>4. Se il treno dell'esercizio 3 accelera con $A = 3$ m/s², dove ricade la pallina rispetto alla mano?</summary>
<p>$x' = -\\tfrac12 A t^2 = -\\tfrac12 \\cdot 3 \\cdot 1{,}37^2 \\approx -2{,}82$ m: circa 2,8 m dietro, per effetto della forza apparente $-mA$.</p></details>
`,
};
