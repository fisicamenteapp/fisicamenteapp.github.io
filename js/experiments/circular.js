import { deg, tn, clamp } from '../core/math.js';
import { ball, palette } from '../core/shapes.js';
import { tex, texBox, isAxesShown, palette as paletteM } from '../core/manim.js';
import { uq, un, ut, uf, utn } from '../core/units.js';
import { Stage, brace, angleMark, rate01, C, CT, symVal, degTeX } from '../core/annot.js';
import { chartBelow, chartRight, chartPxs } from '../core/osc.js';
import { camera3d, background3d, orbit3d } from '../core/view3d.js';
import { solidScene } from '../core/solid3d.js';
import { forceScale, scaleBar } from '../core/forces.js';

const stage = new Stage();   // regia: frecce che crescono, ambientazione che nasce dal centro, graffa del raggio
const back = background3d('circular', { default3d: true, labels: false });
let view3 = null, ink = null;   // ultima camera 3D e palette, per toccare e trascinare a camera girata
let appCam = null;              // camera dello schermo, per mettere la riga dei simboli
let turned = 0;                 // rotazione della camera scelta col dito (px), da annullare quando servono i grafici

const TWO_PI = 2 * Math.PI;
const guided = () => document.body.classList.contains('guided');
const T_REF = 8;      // istante di riferimento per la scala delle frecce
const GX = 1.6, GW = 2.6;   // grafici di seno e coseno: distanza dal centro e lunghezza dell'asse dei tempi (in raggi)

// Schermo stretto: formule sopra la scena, non di fianco; con il foglio dei parametri aperto restano solo gli oggetti.
const phone = () => typeof innerWidth === 'number' && innerWidth <= 680;
const sheet = () => phone() && !guided() && document.body.classList.contains('insp-open');
const at3 = (p, x, y) => (p.show3d && view3 ? view3.p(x, y, 0) : [x, y]);
// Frecce accese e spente dai simboli accanto al corpo. All'apertura solo le due che spiegano il moto: velocità e accelerazione
// verso il centro. In lezione tutte le accelerazioni, perché il testo ne parla, e nessuna forza.
const on = new Set(['v', 'ac']);
const lit = id => (guided() ? ['v', 'ac', 'at', 'a'].includes(id) : on.has(id));

// Leggi orarie esatte del moto circolare uniformemente accelerato.
// Se la velocità e l'accelerazione tangenziale hanno segno opposto, il corpo frena e si ferma a tStop.
// b (facoltativo): istante, angolo e velocità da cui riparte la legge oraria dopo un cambio in corsa.
function kin(p, b = null) {
  const v0 = b ? b.v : p.v0, t0 = b ? b.t : 0;
  const w0 = v0 / p.R, al = p.at / p.R, th0 = b ? b.th : p.th0 * deg;
  const tStop = v0 * p.at < 0 ? t0 - v0 / p.at : null;
  const tEnd = tStop ?? (p.tMax ?? 30);   // durata scelta dall'utente (parametro "Durata")
  return { w0, al, th0, t0, tStop, tEnd };
}

function at(p, k, t) {
  const te = Math.min(t, k.tEnd) - k.t0;
  const th = k.th0 + k.w0 * te + 0.5 * k.al * te * te;
  const w = k.w0 + k.al * te;
  return { th, w, v: w * p.R };
}

// Scale delle frecce (metri di disegno per unità fisica), fisse durante una corsa.
function scales(p, k) {
  const vRef = Math.max(Math.abs(p.v0), Math.abs(at(p, k, Math.min(k.tEnd, T_REF)).v), 0.5);
  const aRef = Math.max(vRef * vRef / p.R, Math.abs(p.at), 0.2);
  return { KV: 0.7 * p.R / vRef, KA: 0.6 * p.R / aRef, cap: 1.6 * p.R };
}

// Aspetto del corpo per ambientazione; k è la scala estetica scelta con la maniglia.
function bodyLook(p, k) {
  const R = p.R;
  if (p.scene === 'road') return { len: 4.2 * k, minPx: 30 * k, size: 4.2 * k };
  const [f, color, minPx] = p.scene === 'drum' ? [0.09, 'blue', 12] : p.scene === 'carousel' ? [0.07, 'blue', 12] : p.scene === 'wheel' ? [0.06, 'yellow', 9] : [0.05, 'red', 11];
  return { r: R * f * k, color, minPx: minPx * k, size: 2 * R * f * k };
}

// Ambientazioni essenziali alla 3Blue1Brown: solo contorni sottili e tenui, al più un velo appena accennato.
// Servono a riconoscere la situazione; la scena la fanno la traiettoria, il corpo e i vettori.
function ring(P, r, { color = 'muted', width = 1, alpha = 0.5, fill = null, fillAlpha = 0 } = {}) {
  const ctx = P.ctx, [a, b] = P.S(0, 0);
  if (r <= 0.5) return;
  ctx.save();
  ctx.beginPath(); ctx.arc(a, b, r, 0, TWO_PI);
  if (fill) { ctx.globalAlpha = fillAlpha; ctx.fillStyle = P.col(fill); ctx.fill(); }
  ctx.globalAlpha = alpha; ctx.strokeStyle = P.col(color); ctx.lineWidth = width; ctx.stroke();
  ctx.restore();
}

// Giostra: il bordo della piattaforma e un velo appena accennato.
function carouselFlat(P, Rpx) {
  ring(P, Rpx, { width: 1.2, alpha: 0.55, fill: 'text', fillAlpha: 0.035 });
}

// Strada: due bordi sottili della carreggiata attorno alla traiettoria (la mezzeria è la traiettoria stessa).
function roadFlat(P, Rpx, halfPx) {
  ring(P, Rpx + halfPx, { width: 1, alpha: 0.5 });
  if (Rpx - halfPx > 2) ring(P, Rpx - halfPx, { width: 1, alpha: 0.5 });
}

// Ruota: cerchione e pochi raggi sottili che girano con il corpo.
function wheelFlat(P, rpx, angle) {
  ring(P, rpx, { width: 1.5, alpha: 0.6 });
  ring(P, rpx * 0.88, { width: 1, alpha: 0.3 });
  const ctx = P.ctx, [a, b] = P.S(0, 0);
  ctx.save();
  ctx.globalAlpha = 0.3; ctx.strokeStyle = P.col('muted'); ctx.lineWidth = 1; ctx.lineCap = 'round';
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const t = angle + i * TWO_PI / 6;
    ctx.moveTo(a, b); ctx.lineTo(a + Math.cos(t) * rpx * 0.88, b - Math.sin(t) * rpx * 0.88);
  }
  ctx.stroke();
  ctx.restore();
}

// Auto vista dall'alto come forma piatta: carrozzeria con il bordo acceso e il parabrezza. Misure in px.
function carFlat(P, x, y, angle, lenPx) {
  const pal = palette(), ctx = P.ctx, [a, b] = P.S(x, y), L = lenPx, W = L * 0.43;
  ctx.save();
  ctx.translate(a, b); ctx.rotate(-angle);
  ctx.lineJoin = 'round';
  ctx.beginPath(); ctx.roundRect(-L / 2, -W / 2, L, W, W * 0.28);
  ctx.fillStyle = pal.red; ctx.fill();
  ctx.strokeStyle = pal.redEdge; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.beginPath(); ctx.roundRect(L * 0.06, -W * 0.36, L * 0.16, W * 0.72, W * 0.1);
  ctx.fillStyle = pal.redEdge; ctx.globalAlpha = 0.55; ctx.fill();
  ctx.restore();
}

/* ---------------- Modello pieno ---------------- */

// Il centro del corpo sta sempre a quota zero: frecce, maniglie e trascinamenti vivono in quel piano.
// Giostra, strada, filo e cestello sono orizzontali, visti dall'alto; la ruota è verticale, vista di fronte.
const upright = p => p.scene === 'wheel';
const carLen = (p, k) => clamp(4.2, 0.33 * p.R, 0.5 * p.R) * k;   // un'auto vera su una curva di 50 m sarebbe un puntino
const halfRoad = (p, k) => 0.42 * carLen(p, k);
// Raggio del modello, quota del piano su cui è disegnata la traiettoria e raggio a schermo del corpo (in metri).
function shape(p, k) {
  const R = p.R;
  if (p.scene === 'road') return { out: R + 1.5 * halfRoad(p, k), z: -0.16 * carLen(p, k), body: 0.36 * carLen(p, k) };
  if (p.scene === 'carousel') return { out: 1.18 * R, z: -0.15 * R * k, body: 0.12 * R * k };
  if (p.scene === 'drum') return { out: (1.05 + 0.09 * k) * R, z: -0.09 * R * k, body: 0.09 * R * k };
  if (p.scene === 'wheel') return { out: 1.16 * R, z: 0, body: 0.065 * R * k };
  return { out: 1.24 * R, z: -0.07 * R * k, body: 0.07 * R * k };
}

// Scena vista dall'alto, costruita nel sistema che gira col corpo: lì il corpo sta fermo nel punto (0, quota, −R), la tangente
// antioraria è −x e il centro è verso +z. La fa girare yaw.
function solidsFlat(p, s, k0, k) {
  const R = p.R, { out, z } = shape(p, k), dark = ink.dark, on = guided() ? 1 : p.showProj ? 0 : 1;
  const path = { R, th0: k0.th0, sweep: s.th - k0.th0, th: s.th, color: ink.vec.vel, ref: on, ray: p.scene === 'point' ? 0 : 1, w: 0.0075 * R };
  const scene = { up: 'z', yaw: s.th - Math.PI / 2, unit: 0.25 * R, far: 13, bound: [-1.02 * out, 1.02 * out, -1.02 * out, 1.02 * out], plates: [], boxes: [], balls: [], bars: [], cyls: [], shapes: [] }, { plates, boxes, balls, bars, cyls, shapes } = scene;
  const disc = (r, y1, h, o) => plates.push({ c: [0, y1 - h / 2, 0], r, h, ...o });   // y1 = quota della faccia di sopra
  if (p.scene === 'carousel') {
    disc(out, z, 0.06 * R, { color: dark ? '#596070' : '#d8cdb4', col2: dark ? '#4b515f' : '#e9e0cb', look: 'sectors', path });
    disc(0.8 * R, z - 0.06 * R, 0.05 * R, { color: 'steel', cast: false });
    disc(0.13 * R, z + 0.1 * R, 0.1 * R, { color: 'yellow', bevel: 0.03 * R });
    // Quattro seggiolini: lo schienale sta fuori, ed è lui che spinge il bambino verso il centro.
    const w = 0.17 * R * k, h = 0.07 * R * k, t = 0.028 * R * k, H = 0.19 * R * k;
    for (const [a, b] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
      const q = R + 0.052 * R * k + t / 2;
      boxes.push({ c: [a * R, z + h / 2, b * R], s: [w, h, w], color: 'wood', cast: false }, { c: [a * (q + 0.03 * R * k), z + H / 2, b * (q + 0.03 * R * k)], s: a ? [t, H, w] : [w, H, t], color: 'wood' });
    }
    plates.push({ c: [0, z + h + 0.08 * R * k, -R], r: 0.062 * R * k, h: 0.16 * R * k, bevel: 0.045 * R * k, color: 'blue' });
    balls.push({ c: [0, z + h + 0.215 * R * k, -R], r: 0.062 * R * k, color: dark ? '#e0b48c' : '#d6a279' });
    scene.floor = z - 0.11 * R;
  } else if (p.scene === 'road') {
    const L = carLen(p, k), f = -Math.sign(s.v || p.v0 || p.at || 1), hr = halfRoad(p, k);   // f: da che parte sta il muso lungo x
    disc(out, z, 0.02 * R, { color: dark ? '#4a4e59' : '#8e8a82', col2: dark ? '#2c3a30' : '#cfd8b8', look: 'road', half: hr, bevel: 0.004 * R, path: { ...path, w: 0.009 * R } });
    disc(0.018 * R, z + 0.09 * R, 0.09 * R, { color: 'yellow', bevel: 0.004 * R });   // paletto al centro della curva
    const prof = q => q.map(([x, y]) => [x * f * L, y * L]), at = [0, z, -R];
    shapes.push({ c: at, d: 0.43 * L, color: 'red', bevel: 0.022 * L, pts: prof([[-0.5, 0.06], [0.5, 0.06], [0.5, 0.15], [0.44, 0.185], [0.2, 0.215], [-0.45, 0.225], [-0.5, 0.2]]) });
    shapes.push({ c: at, d: 0.36 * L, color: dark ? '#20242d' : '#3a3f49', gloss: 0.9, bevel: 0.012 * L, pts: prof([[-0.4, 0.21], [0.24, 0.21], [0.08, 0.325], [-0.26, 0.325]]) });
    shapes.push({ c: at, d: 0.35 * L, color: 'red', bevel: 0.01 * L, pts: prof([[-0.27, 0.315], [0.085, 0.315], [0.06, 0.345], [-0.24, 0.345]]) });
    for (const a of [-0.3, 0.31]) for (const b of [-0.19, 0.19]) cyls.push({ c: [a * f * L, z + 0.085 * L, -R + b * L], r: 0.085 * L, w: 0.08 * L, color: dark ? '#17181c' : '#2b2c30', cast: false });
    for (const b of [-0.14, 0.14]) boxes.push({ c: [0.497 * f * L, z + 0.135 * L, -R + b * L], s: [0.02 * L, 0.04 * L, 0.09 * L], color: '#fff3c4', cast: false }, { c: [-0.497 * f * L, z + 0.165 * L, -R + b * L], s: [0.02 * L, 0.035 * L, 0.09 * L], color: '#7d1f1a', cast: false });
    boxes.push({ c: [0, z + 0.12 * L, -R], s: [L, 0.2 * L, 0.43 * L], draw: false }, { c: [-0.08 * f * L, z + 0.27 * L, -R], s: [0.44 * L, 0.13 * L, 0.35 * L], draw: false });
    scene.floor = z - 0.02 * R;
  } else if (p.scene === 'drum') {
    const rb = 0.09 * R * k, ri = R + rb, steel = dark ? '#9aa3b5' : '#c3c1bb';
    disc(ri, z, 0.03 * R, { color: steel, look: 'holes', gloss: 0.4, bevel: 0.002 * R, path });
    plates.push({ c: [0, z + 0.06 * R, 0], r: ri + 0.05 * R, ri, h: 0.2 * R, color: steel, look: 'wall', gloss: 0.5, bevel: 0.014 * R });
    disc(0.1 * R, z + 0.1 * R, 0.1 * R, { color: 'steel', bevel: 0.03 * R, gloss: 0.5 });
    balls.push({ c: [0, 0, -R], r: rb, color: 'blue' });
    scene.floor = z - 0.05 * R;
  } else {
    const rb = 0.07 * R * k, rod = Math.abs(p.at) > 1e-9;   // un filo tira soltanto: per spingere lungo la tangente serve un'asta
    disc(out, z, 0.06 * R, { color: dark ? '#565d6d' : '#ddd3bd', gloss: 0.4, path });
    disc(0.035 * R, 0.035 * R, 0.035 * R - z, { color: 'steel', bevel: 0.008 * R, gloss: 0.5 });
    bars.push({ a: [0, 0, 0], b: [0, 0, -R + rb * 0.9], r: (rod ? 0.014 : 0.0075) * R, color: rod ? 'steel' : 'rope' });
    balls.push({ c: [0, 0, -R], r: rb, color: 'red' });
    scene.floor = z - 0.06 * R;
  }
  return scene;
}

// Ruota verticale: cerchione, copertone e raggi girano insieme al catarifrangente giallo, il punto che si segue.
function solidsWheel(p, th, k) {
  const R = p.R, dark = ink.dark, zc = -0.09 * R, at = [0, 0, zc], bars = [], y0 = -1.32 * R;
  for (let i = 0; i < 12; i++) {
    const a = th + (i + 0.5) * TWO_PI / 12, q = zc + (i % 2 ? 0.035 : -0.035) * R;   // raggi alternati, dai due lati del mozzo
    bars.push({ a: [0.07 * R * Math.cos(a), 0.07 * R * Math.sin(a), q], b: [0.94 * R * Math.cos(a), 0.94 * R * Math.sin(a), zc], r: 0.0075 * R, color: 'steel', cast: false });
  }
  bars.push({ a: [0, 0, -0.42 * R], b: [0, 0, 0.0], r: 0.03 * R, color: 'steel', cast: false });
  const alone = p.showProj;   // sotto la ruota scorre il grafico di x: niente cavalletto, e il suolo sta più in basso della camera
  return { unit: 0.4 * R, floor: alone ? -7 * R : y0 - 0.07 * R, far: 9, bars, bound: [-1.17 * R, 1.17 * R, -0.62 * R, 0.12 * R],
    discs: [{ c: at, r: 1.16 * R, ri: 1.045 * R, w: 0.12 * R, color: dark ? '#3b3e48' : '#4a4a4c' }],
    cyls: [{ c: at, r: 1.05 * R, in: 0.93 * R, w: 0.09 * R, color: 'steel' }, { c: at, r: 0.085 * R, w: 0.12 * R, color: 'steel' },
      { c: [R * Math.cos(th), R * Math.sin(th), -0.025 * R], r: 0.065 * R * k, w: 0.05 * R, color: 'yellow' }],
    boxes: alone ? [] : [{ c: [0, y0 / 2 + 0.05 * R, -0.36 * R], s: [0.13 * R, -y0 + 0.1 * R, 0.12 * R], color: 'solid' }, { c: [0, y0 - 0.035 * R, -0.25 * R], s: [0.95 * R, 0.07 * R, 0.7 * R], color: 'solid' }] };
}

// Etichette dei vettori, tutte alla stessa distanza dalla punta (dal bordo della maniglia, se la freccia ne ha una)
// e mai sovrapposte: se una scritta tocca una già posata, o un ostacolo (maniglie, corpo), scivola di lato,
// perpendicolare alla sua freccia. Arriva sfumando alla fine della crescita della freccia, come in Stage.
const LABEL_GAP = 8;
function labeler(S, P) {
  const placed = [];
  const hits = (x, y, hw, hh) => placed.some(r => Math.abs(r.x - x) < r.hw + hw && Math.abs(r.y - y) < r.hh + hh);
  const put = (x0, y0, x1, y1, src, color, key, { clear = 0, delay = 0, alpha = 1, side = 0 } = {}) => {
    if (S.snap) return;
    const la = alpha * rate01(S.grow('arr:' + key, 0.6, delay));
    const [a, b] = P.S(x0, y0), [c, d] = P.S(x1, y1), L = Math.hypot(c - a, d - b);
    if (la <= 0.01 || L <= 18) return;
    const ux = (c - a) / L, uy = (d - b) / L, B = texBox(P, src, 17), hw = B.w / 2 + 2, hh = (B.bot - B.top) / 2 + 1;
    const dd = clear + LABEL_GAP + Math.abs(ux) * hw + Math.abs(uy) * hh;
    const sd = side * (Math.abs(uy) * hw + Math.abs(ux) * hh + 5), sb = side ? dd * 0.7 : 0;
    let x = c + ux * (dd - sb) - uy * sd, y = d + uy * (dd - sb) + ux * sd;
    search: if (hits(x, y, hw, hh)) {
      // Primo posto libero più vicino: di lato alla freccia (da una parte o dall'altra) o un po' oltre la punta.
      for (let k = 1; k <= 9; k++) for (const [px, py] of [[-uy, ux], [uy, -ux], [ux, uy]]) {
        const qx = x + px * k * 9, qy = y + py * k * 9;
        if (!hits(qx, qy, hw, hh)) { x = qx; y = qy; break search; }
      }
    }
    placed.push({ x, y, hw, hh });
    tex(P, x, y, src, { size: 17, color: P.col(color), halo: S.M.bg, alpha: la });
  };
  // Ostacoli: in coordinate schermo (semilati in px) o in coordinate mondo (raggio in px: maniglie, corpo).
  put.blockS = (a, b, rx, ry = rx) => placed.push({ x: a, y: b, hw: rx, hh: ry });
  put.block = (wx, wy, r) => { const [a, b] = P.S(wx, wy); put.blockS(a, b, r); };
  return put;
}

// Forze sul corpo, situazione per situazione, con le componenti nello spazio: la massa è di riferimento (1 kg) se p.m manca.
// Verso il centro tira il filo (T), oppure spingono schienale o parete (F_c) o l'attrito della strada (f_c). Peso e reazione del piano
// sono verticali: si vedono solo in 3D di sbieco. Nella ruota il peso sta nel piano del moto: F è la spinta del cerchione, ma − P.
const G = 9.81;
function forcesOf(p, s, R = p.R) {
  const m = p.m ?? 1, ac = m * s.v * s.v / R, at = s.stopped ? 0 : m * p.at, ux = Math.cos(s.th), uy = Math.sin(s.th), W = m * G;
  const [c, t] = { road: ['f_c', 'f_t'], point: ['T', 'F_t'] }[p.scene] ?? ['F_c', 'F_t'], push = Math.abs(p.at) > 1e-9, sum = [-ux * ac - uy * at, -uy * ac + ux * at, 0];
  return [
    { id: 'Fc', name: c, F: [-ux * ac, -uy * ac, 0], color: p.scene === 'point' ? 'tension' : 'applied', plane: true },
    push && { id: 'Ft', name: t, F: [-uy * at, ux * at, 0], color: 'applied', plane: true },
    upright(p) ? { id: 'P', name: 'P', F: [0, -W, 0], color: 'weight' } : p.show3d && !p.showProj && { id: 'P', name: 'P', F: [0, 0, -W], color: 'weight' },
    upright(p) ? { id: 'N', name: 'F', F: [sum[0], sum[1] + W, 0], color: 'normal' } : p.show3d && !p.showProj && { id: 'N', name: 'N', F: [0, 0, W], color: 'normal' },
    push && { id: 'sum', name: '\\Sigma F', F: sum, color: 'acc' },
  ].filter(Boolean);
}
// Trascinamento (px) che riporta l'elevazione dal limite a quella voluta (0,0052 rad per px, vedi view3d.js).
const pitchBack = (wheel, pitch) => (wheel ? pitch : pitch + 5) * deg / 0.0052;

function arrowTo(P, x, y, dx, dy, cap, opts) {
  const L = Math.hypot(dx, dy);
  const f = L > cap ? cap / L : 1;
  P.arrow(x, y, x + dx * f, y + dy * f, { ...opts, dash: f < 1 ? [7, 4] : opts.dash });
  return [x + dx * f, y + dy * f];
}

// Seno e coseno tracciati dal vivo, come grafici classici (t verso destra): a destra della circonferenza
// y(t) = R sin θ, alla stessa scala e alla stessa altezza del punto; sotto x(t) = R cos θ. Finita la carta (circa un
// giro e mezzo), questa scorre e il pennino resta in fondo.
function sineCosine(P, S, q, k, t, x, y, M) {
  const R = q.R, g = S.grow('sincos', 0.9);
  if (g <= 0.01) return;
  // Finestra di tempo: circa un giro e mezzo alla velocità attuale (o 4 s se il corpo è fermo).
  const w = Math.abs(at(q, k, t).w), win = w > 1e-6 ? Math.min(30, 1.5 * TWO_PI / w) : 4;
  const n = 220, xs = [], ys = [];
  for (let i = n; i >= 0; i--) {
    const tt = t - win * i / n;
    if (tt < 0) continue;
    const th = at(q, k, tt).th;
    xs.push([tt, R * Math.cos(th)]); ys.push([tt, R * Math.sin(th)]);
  }
  // Stesse scale nei due grafici: i metri della scena (seno e coseno alti come la circonferenza) e gli stessi px al secondo.
  const [bx, by] = P.S(x, y), [left] = P.S(1.35 * R, 0), [, top] = P.S(0, -1.3 * R), pxs = chartPxs(P, win, left, top + 16);
  chartRight(P, ys, t, { left, vmin: -R, vmax: R, tSpan: win, color: M.vec.weight, grow: g, nowV: y, link: [bx + 10, by], pxs });
  chartBelow(P, xs, t, { top: top + 16, vmin: -R, vmax: R, tSpan: win, color: M.vec.vel, grow: g, nowV: x, pxs,
    link: P.S(x, 0)[1] + 6 });   // dal piede della proiezione sull'asse x
}

export default {
  id: 'circular',
  title: 'Moto circolare',
  subtitle: 'Uniforme e uniformemente accelerato',
  gridLabels: p => !p.showProj && !guided() && !document.body.classList.contains('deriving'),   // in lezione lì passa la condizione, nella dimostrazione le formule; con il grafico x(t) acceso i numeri li porta il suo asse x, allineato alla scena

  params: [
    { key: 'scene', type: 'select', label: 'Ambientazione', value: 'carousel', live: true,
      options: [{ label: 'Giostra', value: 'carousel' }, { label: 'Strada', value: 'road' }, { label: 'Ruota', value: 'wheel' }, { label: 'Cestello', value: 'drum' }, { label: 'Pallina col filo', value: 'point' }] },
    { key: 'R', label: 'Raggio R', unit: 'm', min: 0.1, max: 200, step: 0.05, value: 4, tune: true },
    { key: 'v0', label: 'Velocità iniziale v₀', unit: 'm/s', min: -100, max: 100, step: 0.1, value: 3 },
    { key: 'at', label: 'Accelerazione tangenziale aₜ', short: 'aₜ', unit: 'm/s²', min: -20, max: 20, step: 0.05, value: 0, tune: true },
    { key: 'th0', label: 'Angolo iniziale θ₀', unit: '°', min: 0, max: 360, step: 1, value: 0 },
    { key: 'tMax', label: 'Durata della simulazione', unit: 's', min: 5, max: 300, step: 5, value: 30 },
    { key: 'show3d', type: 'toggle', label: 'Vista 3D', value: true, live: true, refit: true },
    { key: 'showAcc', type: 'toggle', label: 'Vettori accelerazione', value: true, live: true },
    { key: 'showProj', type: 'toggle', label: 'Proiezioni e grafici x(t), y(t) sulla scena', value: false, live: true, refit: true },
    { key: 'strobe', type: 'toggle', label: 'Posizioni ogni 0,25 s', value: false, live: true },
  ],

  presets: [
    { label: 'Giostra a velocità costante', values: { scene: 'carousel', R: 4, v0: 3, at: 0, th0: 0, strobe: false } },
    { label: 'Pallina legata a un filo', values: { scene: 'point', R: 0.8, v0: 1.6, at: 0, th0: 0, strobe: false } },
    { label: 'Centrifuga che parte', values: { scene: 'drum', R: 0.3, v0: 0, at: 0.3, th0: 0, tMax: 15, strobe: false } },
    { label: 'Auto in curva che accelera', values: { scene: 'road', R: 50, v0: 10, at: 1, th0: 270, tMax: 20, strobe: false } },
    // Un giro e mezzo in 8 s: le posizioni ogni 0,25 s si avvicinano, la frenata si vede.
    { label: 'Ruota che frena', values: { scene: 'wheel', R: 0.35, v0: 0.8, at: -0.1, th0: 90, strobe: true } },
  ],

  view(p) {
    const m = p.R * 1.45;
    // Con le proiezioni accese c'è spazio a destra per y = R sin θ e sotto per x = R cos θ.
    // Su iPad (circa 1024 px) il modello si stringe e si sposta: non passa sotto le formule.
    const mid = innerWidth > 680 && innerWidth < 1180 && !p.showProj && !['lesson', 'deriving', guided() ? 'deriving' : 'insp-open'].some(c => document.body.classList.contains(c));   // in lezione il pannello è nascosto anche se resta «aperto»
    const room = mid ? (upright(p) && p.show3d ? { right: 304, top: 40, bottom: 50 } : guided() ? { right: 140, top: 60 } : { right: 140, top: 82, bottom: 34 }) : !phone() || sheet() ? null : { top: guided() ? 118 : 165, bottom: p.showProj ? 0 : 60 };
    if (p.showProj) return { xmin: -m, xmax: GX * p.R + GW * p.R + 0.2 * p.R, ymin: -GX * p.R - GW * p.R - 0.2 * p.R, ymax: m, room };
    if (p.show3d) return upright(p) ? { xmin: -1.5 * p.R, xmax: 1.5 * p.R, ymin: -1.5 * p.R, ymax: 1.4 * p.R, room } : { xmin: -(phone() ? 1.5 : 1.4) * p.R, xmax: (phone() ? 1.5 : 1.4) * p.R, ymin: -1.12 * p.R, ymax: 0.98 * p.R, room };
    return { xmin: -m, xmax: m, ymin: -m, ymax: m, room };
  },

  init(p) {
    const k = kin(p), c = at(p, k, 0);
    return { t: 0, tEnd: k.tEnd, th: c.th, w: c.w, v: c.v, stopped: false, b: null, strobe: [c.th] };
  },

  // In corsa angolo e velocità v non saltano: con un altro raggio cambia ω = v/R.
  retune(s, p, old) {
    if (p.R !== old.R || p.at !== old.at) { s.b = { t: s.t, th: s.th, v: s.v }; s.w = s.v / p.R; }
    const k = kin(p, s.b);
    s.tEnd = k.tEnd; s.stopped = k.tStop != null && s.t >= k.tStop;
  },

  step(s, dt, p) {
    const k = kin(p, s.b);
    s.t = Math.min(s.t + dt, k.tEnd);
    Object.assign(s, at(p, k, s.t));
    s.stopped = k.tStop != null && s.t >= k.tStop;
    if (Math.floor(s.t / 0.25 + 1e-9) > s.strobe.length - 1) s.strobe.push(s.th);
  },

  done: s => s.stopped || s.t >= s.tEnd,

  sample(s, p) {
    const k = kin(p);
    return {
      t: s.t, th: s.th, w: s.w, v: s.v,
      x: p.R * Math.cos(s.th), y: p.R * Math.sin(s.th),
      ac: s.v * s.v / p.R, at: s.stopped ? 0 : p.at,
    };
  },

  graphs: [
    { title: 'Angolo', series: [{ key: 'th', label: 'θ (rad)', color: 'vel' }] },
    { title: 'Velocità angolare', series: [{ key: 'w', label: 'ω (rad/s)', color: 'vel' }] },
    { title: 'Proiezioni', series: [{ key: 'x', label: 'x = R cos θ (m)', color: 'vel' }, { key: 'y', label: 'y = R sin θ (m)', color: 'weight' }] },
    { title: 'Accelerazioni', series: [{ key: 'ac', label: 'a꜀ centripeta (m/s²)', color: 'acc' }, { key: 'at', label: 'aₜ tangenziale (m/s²)', color: 'friction' }] },
  ],

  bodies(s, p, { scale, size }) {
    const b = bodyLook(p, size('body')), m = p.m ?? 1;
    const ux = Math.cos(s.th), uy = Math.sin(s.th), tx = -uy, ty = ux;
    const ac = s.v * s.v / p.R, aT = s.stopped ? 0 : p.at;
    const all = forcesOf(p, s), forces = all.filter(f => f.plane).map(f => ({ name: f.name, fx: f.F[0], fy: f.F[1], color: f.color }));
    // Accanto al corpo solo i simboli che accendono e spengono le frecce, fermi sotto il modello.
    const [x, y] = at3(p, p.R * ux, p.R * uy), [px, py] = at3(p, 0, -(upright(p) ? 1.4 : 1.3) * p.R);
    const row = phone() && appCam ? appCam.toWorld(appCam.w / 2, appCam.h - (appCam.padFn?.().bottom ?? 128) + 32) : null;   // schermo stretto: riga fissa fra le scritte e gli interruttori
    const pick = (id, tex, c) => ({ id: id + tex, tex, color: ink?.vec[c], on: lit(id), run: () => { on.has(id) ? on.delete(id) : on.add(id); } });
    const picks = [pick('v', 'v', 'vel'), ...(p.showAcc ? [pick('ac', 'a_c', 'acc'), ...(Math.abs(p.at) > 1e-9 ? [pick('at', 'a_t', 'friction'), pick('a', 'a', 'weight')] : [])] : []), ...all.map(f => pick(f.id, f.name, f.color))];
    return [{
      key: 'body', title: 'il corpo',
      x, y, picks, pickAt: row ? [(row[0] - x) * scale, (y - row[1]) * scale] : [(px - x) * scale, (y - py) * scale + 58],
      rPx: p.show3d ? Math.max(shape(p, size('body')).body * scale, 11) : Math.max(b.size * scale, b.minPx) / 2,
      m, color: 'vel',
      v: [s.v * tx, s.v * ty],
      a: [-ac * ux + aT * tx, -ac * uy + aT * ty],
      forces,
      note: p.m != null ? undefined : '\\text{massa di riferimento } 1\\ \\mathrm{kg}',
    }];
  },

  handles(s, p) {
    const k = kin(p), { KV } = scales(p, k);
    const c = Math.cos(k.th0), sn = Math.sin(k.th0);
    const bx = p.R * c, by = p.R * sn;
    return [
      ['pos', bx, by],
      ['v0', bx - sn * KV * p.v0, by + c * KV * p.v0],
    ].map(([id, X, Y]) => { const [x, y] = at3(p, X, Y); return { id, x, y }; });
  },

  drag(id, wx, wy, p) {
    if (p.show3d && view3) [wx, wy] = view3.unproject(wx, wy, 0);
    if (id === 'pos') {
      p.R = clamp(Math.round(Math.hypot(wx, wy) * 20) / 20, 0.1, 200);
      p.th0 = (Math.round(Math.atan2(wy, wx) / deg) + 360) % 360;
    }
    if (id === 'v0') {
      // Solo la componente tangenziale conta: proiettiamo lo spostamento sulla tangente in θ₀.
      const k = kin(p), { KV } = scales(p, k);
      const c = Math.cos(k.th0), sn = Math.sin(k.th0);
      const along = (wx - p.R * c) * -sn + (wy - p.R * sn) * c;
      p.v0 = clamp(Math.round(along / KV * 10) / 10, -100, 100);
    }
  },

  mount() { stage.reset(); },
  drawBackground(ctx, cam, colors) {
    if (ctx.canvas.isConnected) { back(ctx, cam, colors); return; }
    ctx.fillStyle = paletteM(colors).bg; ctx.fillRect(0, 0, cam.w, cam.h);   // istantanee: disegno piatto su fondo pieno
  },
  // Con i grafici accesi la camera sta a piombo e il dito sposta la scena: altrimenti le ombre non sarebbero più alla stessa altezza.
  orbit(dx, dy, p) { const ok = orbit3d('circular', !!p.show3d && !p.showProj, dx, dy); if (ok) turned += dx; return ok; },

  draw(P, s, p, ui) {
    const S = stage.begin(P, ui), S0 = P.S, wheel = upright(p), up = wheel ? 'y' : 'z';
    const [pitch, yaw] = p.showProj ? [wheel ? 0 : -5, 0] : wheel ? [7, -16] : [-44, 0];
    const V3 = S.snap ? null : camera3d(S, 'circular', !!p.show3d, pitch * deg, yaw * deg, { up }), V = V3?.tilt() > 0.001 ? V3 : null;
    if (!S.snap) {
      view3 = V; appCam = P.cam;
      // Cambiando situazione o accendendo i grafici la rotazione fatta col dito si annulla.
      const key = up + !!p.showProj;
      if (key !== this.camKey) { if (this.camKey && turned) { orbit3d('circular', !!p.show3d, -turned, 0); orbit3d('circular', !!p.show3d, 0, wheel ? -1e5 : 1e5); if (!p.showProj) orbit3d('circular', !!p.show3d, 0, pitchBack(wheel, pitch)); } turned = 0; this.camKey = key; }
    }
    ink = S.M; P.flat = S0.bind(P);
    if (V) P.S = (x, y) => P.flat(...V.p(x, y, 0));
    this.scene(P, S, s, p, ui, V);
    P.S = S0;
  },

  scene(P, S, s, p, ui, V) {
    const M = S.M;
    // Il raggio mostrato insegue quello vero quando cambia da fermo; in corsa o trascinando segue subito.
    const [R] = S.smooth('R', [p.R], 0.12, !!ui.active || !!ui.api?.running);
    const q = { ...p, R }, k = kin(q), { KV, KA, cap } = scales(q, k);
    const x = R * Math.cos(s.th), y = R * Math.sin(s.th);
    const ux = Math.cos(s.th), uy = Math.sin(s.th);   // versore radiale
    const tx = -uy, ty = ux;                          // versore tangente (verso antiorario)

    // Ambientazione: ruota insieme al corpo (giostra, ruota) oppure resta ferma (strada).
    // Al cambio di ambientazione la nuova cresce dal centro (GrowFromCenter).
    const sc = P.cam.scale, Rpx = R * sc;
    const b = bodyLook(q, ui.size('body') * S.born('body'));
    const gs = S.grow('scene:' + p.scene, 0.7);
    const kz = ui.size('body'), sh = shape(q, kz);
    if (V) solidScene(upright(p) ? solidsWheel(q, s.th, kz) : solidsFlat(q, s, k, kz));
    else if (gs > 0.01) {
      if (p.scene === 'drum') { ring(P, Rpx * 1.09 * gs, { width: 1.5, alpha: 0.6, fill: 'text', fillAlpha: 0.035 }); ring(P, Rpx * 1.14 * gs, { width: 1, alpha: 0.4 }); }
      if (p.scene === 'carousel') carouselFlat(P, Rpx * 1.12 * gs);
      if (p.scene === 'road') roadFlat(P, Rpx * gs, Math.max(b.len * sc, b.minPx) * 0.43 * gs);
      if (p.scene === 'wheel') wheelFlat(P, Rpx / 0.94 * gs, s.th);
    }

    // Assi per il centro (tenui) e traiettoria.
    const ext = R * 1.3;
    if (isAxesShown() && (!V || p.showProj)) {   // menu «Vista» → «Assi e numeri»
      P.line([[-ext, 0], [ext, 0]], { color: 'axis', width: 1, alpha: 0.35 });
      P.line([[0, -ext], [0, ext]], { color: 'axis', width: 1, alpha: 0.35 });
      if (!p.showProj) P.text(ext, 0, 'x', { color: 'muted', dx: 10 });   // con le proiezioni lì comincia il grafico del seno
      P.text(0, ext, 'y', { color: 'muted', dy: -12, align: 'center' });
    }

    const circle = [];
    for (let i = 0; i <= 160; i++) circle.push([R * Math.cos(TWO_PI * i / 160), R * Math.sin(TWO_PI * i / 160)]);
    const flat = !V || upright(p);   // sul piano orizzontale traiettoria, raggio e angolo sono dipinti sul modello: il corpo li copre
    if (flat) P.line(circle, { color: 'ideal', width: 1.2, dash: [5, 6], alpha: 0.6 });

    // Arco già percorso (al più un giro intero).
    const swept = s.th - k.th0;
    if (!flat) { /* arco dipinto */ } else if (Math.abs(swept) >= TWO_PI) P.line(circle, { color: 'vel', width: V ? 4 : 2.5, alpha: V ? 0.95 : 0.5 });
    else if (Math.abs(swept) > 1e-4) {
      const n = Math.max(2, Math.ceil(Math.abs(swept) / 0.03)), pts = [];
      for (let i = 0; i <= n; i++) { const a = k.th0 + swept * i / n; pts.push([R * Math.cos(a), R * Math.sin(a)]); }
      P.line(pts, { color: 'vel', width: V ? 4 : 2.5, alpha: V ? 0.95 : 0.5 });
    }

    if (p.strobe) for (const a of s.strobe.slice(-48)) {
      const X = R * Math.cos(a), Y = R * Math.sin(a);
      if (!V) { P.circle(X, Y, 4, { fill: 'muted', alpha: 0.45 }); continue; }
      if (Math.hypot(X - x, Y - y) < sh.body * 1.5) continue;   // il corpo copre i segni che ha sotto
      const [a1, b1] = P.flat(...V.p(X, Y, sh.z)), ctx = P.ctx;
      ctx.save(); ctx.globalAlpha = 0.8; ctx.fillStyle = M.text; ctx.beginPath(); ctx.arc(a1, b1, 3.4, 0, 7); ctx.fill(); ctx.restore();
    }

    // Raggio vettore e angolo θ (ridotto all'intervallo [0, 2π)): quote tenui.
    const thm = ((s.th % TWO_PI) + TWO_PI) % TWO_PI;
    if (V && flat) {   // ruota di fronte: asse di riferimento, raggio e arco dell'angolo sul piano del moto
      P.line([[0, 0], [sh.out, 0]], { color: M.text, width: 1.2, alpha: 0.6 });
      P.line(Array.from({ length: 49 }, (_, i) => [0.27 * R * Math.cos(thm * i / 48), 0.27 * R * Math.sin(thm * i / 48)]), { color: M.text, width: 2, alpha: 0.9 });
    }
    if (flat) P.line([[0, 0], [x, y]], { color: V ? M.text : 'muted', width: V ? 2.6 : 1.2, alpha: 0.8 });
    const lab = labeler(S, P);
    if (V) this.quotes(P, S, q, sh, thm, lab, V, p.showProj);
    else {
    if (thm > 0.02) angleMark(P, 0, 0, 28, 0, thm, symVal(P, '\\theta', degTeX(thm)), { color: M.text, alpha: 0.9 });
    // Graffa del raggio sotto l'asse x.
    brace(P, [0, 0], [R, 0], symVal(P, 'R', uq('m', R)), { side: -1, gap: 9, grow: S.grow('braceR', 0.8), color: M.text, alpha: 0.85 });
    P.circle(0, 0, 3, { fill: 'muted' });
    // Le scritte fisse (θ e la misura della graffa) fanno da ostacolo alle etichette dei vettori.
    {
      const [o0, o1] = P.S(0, 0), len = Rpx, w = Math.min(11, Math.max(5, len * 0.12));
      const Bb = texBox(P, symVal(P, 'R', uq('m', R)), 16), hb = (Bb.bot - Bb.top) / 2;
      lab.blockS(o0 + len / 2, o1 + 9 + w + 6 + hb, Bb.w / 2 + 2, hb + 1);
      if (thm > 0.02) {
        const Bt = texBox(P, '\\theta', 16), m = thm / 2, ht = (Bt.bot - Bt.top) / 2;
        const Rt = 28 + 12 + Math.abs(Math.cos(m)) * Bt.w / 2 + Math.abs(Math.sin(m)) * ht;
        lab.blockS(o0 + Math.cos(m) * Rt, o1 - Math.sin(m) * Rt, Bt.w / 2 + 2, ht + 1);
      }
    }
    }
    // Proiezioni: il loro moto è armonico.
    if (p.showProj) {
      P.line([[x, y], [x, 0]], { color: 'vel', width: 1, dash: [3, 4], alpha: 0.7 });
      P.line([[x, y], [0, y]], { color: 'weight', width: 1, dash: [3, 4], alpha: 0.7 });
      P.circle(x, 0, 5, { fill: 'vel' });
      P.circle(0, y, 5, { fill: 'weight' });
      // Nomi delle proiezioni, salvo quando il corpo coprirebbe la scritta (proiezione ovvia, scritta d'ingombro).
      const [px, py] = P.S(x, y), [qx, qy] = P.S(x, 0), [rx, ry] = P.S(0, y);
      if (V) { /* in 3D i nomi li portano gli assi dei grafici, fuori dal modello */ } else {
      if (Math.hypot(px - qx, py - qy - 17) > 30) { P.text(x, 0, 'x(t)', { color: 'vel', size: 12.5, align: 'center', dy: 17 }); lab.blockS(qx, qy + 17, 16, 10); }
      if (Math.hypot(px - rx + 26, py - ry) > 34) { P.text(0, y, 'y(t)', { color: 'weight', size: 12.5, align: 'right', dx: -12 }); lab.blockS(rx - 28, ry, 16, 10); }
      }
      sineCosine(P, S, q, k, s.t, x, y, M);
    }

    // Maniglie della posizione iniziale e di v₀ (visibili a simulazione ferma all'inizio).
    if (s.t === 0) {
      const c = Math.cos(k.th0), sn = Math.sin(k.th0), bx = R * c, by = R * sn;
      const hx = bx - sn * KV * p.v0, hy = by + c * KV * p.v0;
      lab.block(bx, by, 13); lab.block(hx, hy, 13);
      if (Math.abs(p.v0) > 1e-9 && lit('v')) {
        P.arrow(bx, by, hx, hy, { color: 'vel', key: 'v0', width: 4 });
        lab(bx, by, hx, hy, '\\vec v_0', 'vel', 'v0', { clear: 13 });
      }
      if (!V) P.handle(hx, hy, ui.active === 'v0');
    }

    // Corpo e vettori istantanei.
    if (V) { /* il corpo è pieno */ } else if (p.scene === 'road') {
      const dir = Math.sign(s.v || p.v0 || p.at || 1);
      carFlat(P, x, y, s.th + dir * Math.PI / 2, Math.max(b.len * sc, b.minPx));
    } else ball(P, x, y, { r: b.r, color: b.color, minPx: b.minPx });
    if (s.t === 0 && !V) P.handle(x, y, ui.active === 'pos');
    // Sulla scena solo i nomi dei vettori: i valori e le formule sono nel pannello.
    // Le etichette si posano dopo tutte le frecce, dalla più importante: v, poi a_c e a_t, infine a.
    const tips = [];
    if (s.t > 0 && lit('v') && Math.abs(s.v) > 1e-9) tips.push(['\\vec v', 'vel', 'v', arrowTo(P, x, y, tx * KV * s.v, ty * KV * s.v, cap, { color: 'vel', key: 'v', width: 4 })]);
    const ac = s.v * s.v / R, aT = s.stopped ? 0 : p.at;
    if (p.showAcc) {   // le accelerazioni non scavalcano il centro: oltre quella lunghezza sono tratteggiate
      if (lit('ac') && ac > 1e-9) tips.push(['\\vec a_c', 'acc', 'ac', arrowTo(P, x, y, -ux * KA * ac, -uy * KA * ac, 0.94 * R, { color: 'acc', key: 'ac', width: 3.5 })]);
      if (Math.abs(aT) > 1e-9) {
        if (lit('at')) tips.push(['\\vec a_t', 'friction', 'at', arrowTo(P, x, y, tx * KA * aT, ty * KA * aT, 0.94 * R, { color: 'friction', key: 'at', width: 3.5 })]);
        if (lit('a')) tips.push(['\\vec a', 'weight', 'a', arrowTo(P, x, y, (-ux * ac + tx * aT) * KA, (-uy * ac + ty * aT) * KA, 0.94 * R, { color: 'weight', key: 'a', width: 2.5, dash: [5, 4], alpha: 0.85 })]);
      }
    }
    // Forze, tutte nella stessa scala (la tacca la dichiara). Quelle nel piano del moto stanno di fianco alle accelerazioni, che hanno le stesse direzioni.
    const act = S.snap ? [] : forcesOf(q, s, R).filter(f => lit(f.id)), ftips = [];
    if (act.length) {
      const fs = forceScale(S, act.map(f => Math.hypot(...f.F)), { ticks: phone() ? 1.6 : 2.2 }), kf = fs.k / sc;
      const [mv] = S.smooth('aside', [p.showAcc && (lit('ac') || lit('a')) ? 1 : 0], 0.12), d = -(Math.sign(s.v) || 1) * 16 / sc * mv, inPlane = P.S;
      if (V) P.S = P.flat;
      for (const f of act) {
        if (Math.hypot(...f.F) * fs.k < 3) continue;
        const o = f.plane || f.id === 'sum' ? d : 0, a = [x + tx * o, y + ty * o, 0], e = a.map((c, i) => c + f.F[i] * kf), [A, B] = V ? [V.p(...a), V.p(...e)] : [a, e];
        P.arrow(A[0], A[1], B[0], B[1], { color: f.color, key: f.id, width: f.id === 'sum' ? 5.5 : 4 });
        ftips.push([f.id === 'sum' ? '\\Sigma\\vec F' : `\\vec ${f.name}`, f.color, f.id, B, A]);
      }
      P.S = inPlane;
      const bar = phone() ? { right: P.cam.w - 236, y: (P.cam.padFn?.().top ?? 126) + 62 } : {};   // schermo stretto: sotto il pulsante dei cursori
      if (!sheet() && !document.body.classList.contains('deriving')) scaleBar(P, fs, { alpha: 0.9, ...bar });
    }
    if (s.t > 0) lab.block(x, y, V ? sh.body * sc + 2 : Math.max(b.size * sc, b.minPx) / 2 + 2);
    // Con la tangenziale accesa a_c e a sono vicine: i nomi stanno da parti opposte (a sta dalla parte di a_t).
    const tw = Math.abs(aT) > 1e-9 && ac > 1e-9 && lit('a') ? Math.sign(aT) : 0;
    for (const [src, col, key, [ex, ey], [X, Y] = [x, y]] of tips) lab(X, Y, ex, ey, src, col, key, { side: V ? { ac: -tw, a: tw, at: Math.sign(aT) }[key] ?? 0 : 0 });
    if (V) P.S = P.flat;   // le punte delle forze sono già proiettate
    for (const [src, col, key, B, A] of ftips) lab(A[0], A[1], B[0], B[1], src, col, key);
  },

  // Raggio e angolo in 3D: i segni stanno sul modello, i valori fuori, in fondo all'asse da cui si misura θ.
  quotes(P, S, q, sh, thm, lab, V, proj) {
    if (proj || sheet() || document.body.classList.contains('deriving')) return;
    const M = S.M, R = q.R, g = S.grow('quotes', 0.8), corner = phone() && Math.abs(turned) < 40;   // schermo stretto: nell'angolo in basso a destra, che il disco lascia libero
    const at = (x, y) => P.flat(...V.p(x, y, sh.z)), [cx, cy] = at(0, 0), [x0, y0] = at(sh.out, 0), src = [symVal(P, '\\theta', degTeX(thm)), symVal(P, 'R', uq('m', R))], B = src.map(t => texBox(P, t, 17)), w = Math.max(B[0].w, B[1].w);
    let x1, y1, x, y;
    if (corner) { [x1, y1] = at((upright(q) ? 1.32 : 1.22) * R, -(upright(q) ? 1.36 : 1.12) * R); x = x1 - w / 2; y = y1 + 29; }
    else {   // girando la camera i valori restano in fondo all'asse, sempre dalla parte di fuori
      [x1, y1] = at(1.5 * R, 0);
      const l = Math.hypot(x1 - cx, y1 - cy) || 1, ux = (x1 - cx) / l, uy = (y1 - cy) / l;
      x = clamp(x1 + ux * (w / 2 + 10), w / 2 + 12, P.cam.w - w / 2 - 12); y = y1 + uy * 40;
    }
    const ctx = P.ctx; ctx.save(); ctx.strokeStyle = M.text; ctx.globalAlpha = 0.5 * g; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); ctx.restore();
    src.forEach((t, i) => tex(P, x - w / 2, y + (i ? 14 : -14), t, { size: 17, color: M.text, halo: M.bg, align: 'left', alpha: g }));
    lab.blockS(x, y, w / 2 + 6, 28);
  },

  // Condizione mostrata sulla scena: come varia il modulo della velocità, e dove punta di conseguenza l'accelerazione.
  regime(s, p) {
    if (p.showProj) return null;   // in basso ci sono i grafici
    if (s.stopped) return { key: 'stop', title: '\\text{Fermo}', why: 'v=0' };
    if (p.at === 0) return p.v0 === 0 ? null : { key: 'uni', color: 'vel', title: '\\text{Moto uniforme}', why: guided() ? '|\\vec v|\\text{ costante}' : '|\\vec v|\\text{ costante: }\\vec a\\text{ punta al centro}' };
    return s.v * p.at < 0
      ? { key: 'brake', color: 'friction', title: '\\text{Frena}', why: '\\vec a_t\\text{ è opposta a }\\vec v' }
      : { key: 'acc', color: 'friction', title: '\\text{Accelera}', why: '\\vec a_t\\text{ ha il verso di }\\vec v' };
  },

  formulas(s, p) {
    const k = kin(p, s.t > 0 ? s.b : null), tau = k.t0 > 0 ? '\\tau' : 't', u = x => `\\ \\mathrm{${x}}`;
    const v = Math.abs(s.v), w = Math.abs(s.w);
    const ac = s.v * s.v / p.R, aT = s.stopped ? 0 : p.at;
    const T = w > 1e-9 ? `${uq('s', TWO_PI / w)}` : '\\infty';
    const f = w / TWO_PI;
    const uniform = p.at === 0, main = !(guided() && p.showProj);   // in lezione, con i grafici accesi, in alto resta solo x(t)
    const sgn = x => (x < 0 ? '-' : '+');
    // Stessi colori della scena: velocità, centripeta, tangenziale e accelerazione totale.
    const Vv = x => C('vel', x), Ac = C('acc', 'a_c'), At = C('friction', 'a_t');
    // Argomento di seno e coseno: θ(t) = θ₀ + ω₀ t (+ ½ α t²), in radianti.
    const th0 = Math.abs(k.th0) > 1e-9 ? tn(k.th0, 3) : '', s0 = th0 ? sgn(k.w0) : k.w0 < 0 ? '-' : '';
    const thArg = `${th0}${s0}${tn(Math.abs(k.w0), 3)}\\,${tau}` + (uniform ? '' : `${sgn(k.al)}${tn(Math.abs(k.al) / 2, 3)}\\,${tau}^2`);
    return [
      { h: 'Grandezze angolari' },
      { tex: `${k.t0 > 0 ? `\\omega(\\tau{=}0)=\\dfrac{${Vv('v')}}{R}` : `\\omega_0=\\dfrac{${Vv('v_0')}}{R}`}=${uq('rad/s', k.w0, 3)}` },
      !uniform && { tex: `\\alpha=\\dfrac{${At}}{R}=${uq('rad/s²', k.al, 3)}` },
      { h: 'Leggi orarie' },
      k.t0 > 0 && { tex: `\\tau=t-${uq('s', k.t0)}\\quad\\text{(tempo dal cambio)}` },
      { tex: `\\theta(t)=${thArg}` },
      !uniform && { tex: `\\omega(t)=${tn(k.w0, 3)}${sgn(k.al)}${tn(Math.abs(k.al), 3)}\\,${tau}` },
      // Proiezioni sugli assi: x(t) = R cos θ(t), y(t) = R sin θ(t), con la stessa θ(t) di sopra.
      { key: uniform, tex: `${C('vel', 'x(t)')}=R\\cos\\theta(t)=${un('m', p.R)}\\cos(${thArg})` },
      { tex: `${C('weight', 'y(t)')}=R\\sin\\theta(t)=${un('m', p.R)}\\sin(${thArg})` },
      k.tStop != null && { tex: `\\text{valide fino a }t_{\\text{stop}}\\text{: poi }\\theta\\text{ resta costante}` },
      { h: s.stopped ? 'All\'arresto' : 'Istante attuale' },
      { tex: `t=${uq('s', s.t)}\\qquad \\theta=${uq('rad', s.th, 2)}\\ \\ (${tn((s.th - p.th0 * deg) / TWO_PI, 2)}\\ \\text{giri})` },
      { key: main, tex: `${Vv('v')}=\\omega R=${uq('m/s', v)}\\qquad \\omega=${uq('rad/s', w, 3)}` },
      { tex: `T=\\dfrac{2\\pi}{\\omega}=${T}\\qquad f=\\dfrac1T=${uq('Hz', f, 3)}` },
      { h: 'Accelerazioni' },
      { key: main, tex: `${Ac}=\\dfrac{${Vv('v^2')}}{R}=\\omega^2R=${uq('m/s²', ac)}` },
      !uniform && { tex: `${At}=\\alpha R=${uq('m/s²', aT)}\\qquad |${C('weight', '\\vec a')}|=\\sqrt{${C('acc', 'a_c^2')}+${C('friction', 'a_t^2')}}=${uq('m/s²', Math.hypot(ac, aT))}` },
      ac > 9.81 && { tex: `${Ac}\\approx${tn(ac / 9.81, 1)}\\,g`, cls: 'warn' },
      k.tStop != null && { tex: `t_{\\text{stop}}=${k.t0 > 0 ? '' : '-\\dfrac{\\omega_0}{\\alpha}='}${uq('s', k.tStop)}\\qquad \\Delta\\theta=\\dfrac{\\omega_0^2}{2|\\alpha|}=${uq('rad', k.w0 * k.w0 / (2 * Math.abs(k.al)), 2)}` },
    ].filter(Boolean);
  },

  derivation(p) {
    const v = CT('vel', 'v'), dv = CT('vel', '\\Delta v'), ac = CT('acc', 'a_c');
    return {
      id: 'ac', title: 'Accelerazione centripeta', ...(phone() ? { anchor: [0, -(p.show3d && !upright(p) ? 1.05 : 1.5) * p.R], side: 'below', rows: 3 } : { anchor: [-1.55 * p.R, 0.75 * p.R], side: 'left', rows: 4 }),   // schermo stretto: di lato ci sono le formule
      steps: [
        { tex: dv + ' \\approx ' + v + '\\,\\Delta\\theta', note: 'In un tempo breve la velocità ruota di Δθ, come il raggio' },
        { tex: ac + ' = \\frac{' + dv + '}{\\Delta t} \\approx ' + v + '\\,\\frac{\\Delta\\theta}{\\Delta t}', note: 'L’accelerazione è la variazione di velocità nel tempo' },
        { tex: ac + ' = ' + v + '\\,\\omega', note: 'Per tempi sempre più brevi il rapporto diventa ω' },
        { tex: ac + ' = \\frac{' + v + '^2}{R} = \\omega^2 R', note: 'Perché ω = v/R' },
        { box: '\\frac{' + v + '^2}{R}', note: 'È diretta verso il centro, perpendicolare alla velocità' },
      ],
    };
  },

  // Lezione guidata (vedi core/guide.js): la velocità che gira, l'accelerazione centripeta, ω, le proiezioni e il moto non uniforme.
  lesson: {
    base: { scene: 'carousel', R: 4, v0: 3, at: 0, th0: 0, tMax: 60, showAcc: true, showProj: false, strobe: false },
    steps: [
      { title: 'La velocità che gira', play: true, set: { showAcc: false },
        say: 'Su una giostra che gira regolare la freccia $[vel \\vec v]$ è sempre lunga uguale, ma cambia direzione in ogni istante. Resta tangente alla circonferenza.' },
      { title: 'Un’accelerazione verso il centro', play: true, derive: 'ac',
        say: 'Se la velocità cambia direzione c’è un’accelerazione. Punta verso il centro e si chiama centripeta: $[acc a_c] = v^2/R$. Piega la traiettoria senza cambiare il modulo di $[vel \\vec v]$.' },
      { title: 'La curva stretta', set: { scene: 'road', R: 50, v0: 20, th0: 270 }, sym: 'R', derive: 'ac',
        say: 'Un’auto a 20 m/s, cioè 72 km/h, in una curva di raggio 50 m ha $[acc a_c] = 8$ m/s². È quasi il limite di tenuta sull’asfalto asciutto.',
        goal: { ask: 'Prova tu: alla stessa velocità, allarga la curva finché $[acc a_c]$ scende a 4 m/s².', only: ['R'], test: p => Math.abs(p.v0 * p.v0 / p.R - 4) <= 0.2,
          ok: 'Serve il doppio del raggio, 100 m. Con la velocità il conto è più severo: è al quadrato, quindi raddoppiandola $[acc a_c]$ diventa quattro volte tanto.' } },
      { title: 'Quanto gira in fretta', set: { scene: 'point', R: 60, v0: 15 }, sym: 'R',
        say: 'La velocità angolare $\\omega = v/R$ dice quanti radianti si percorrono al secondo. Un giro sono $2\\pi$ radianti, quindi dura $T = 2\\pi/\\omega$.',
        goal: { ask: 'Prova tu: a 15 m/s, trova il raggio con cui $\\omega$ vale 0,1 rad/s.', only: ['R'], test: p => Math.abs(p.v0 / p.R - 0.1) <= 0.003,
          ok: '150 m, e un giro dura circa 63 s. Alla stessa velocità, su un cerchio più grande si gira più lentamente.' } },
      { title: 'Due ombre che oscillano', play: true, set: { scene: 'point', showProj: true, th0: 30 },
        say: 'Sull’asse orizzontale l’ombra del punto è $[vel x] = R\\cos\\theta$, su quello verticale $[weight y] = R\\sin\\theta$ e i grafici le seguono nel tempo. Ognuna va avanti e indietro come una molla: è un moto armonico.' },
      { title: 'Quando accelera davvero', play: true, set: { scene: 'road', R: 50, v0: 10, at: 2, th0: 270 },
        say: 'Se l’auto preme sul gas compare anche $[friction \\vec a_t]$, lungo la velocità: cambia quanto va forte. Intanto $[acc \\vec a_c]$ cresce, perché dipende da $v^2$. La somma $[weight \\vec a]$ non punta più al centro.' },
      { title: 'Frenare in curva', set: { scene: 'road', R: 50, v0: 20, at: -2, th0: 270 }, sym: 'at',
        say: 'Se l’auto frena, $[friction \\vec a_t]$ è opposta alla velocità. Le due accelerazioni sono perpendicolari e si sommano con Pitagora: $[weight a] = \\sqrt{a_c^2 + a_t^2}$.',
        goal: { ask: 'Prova tu: frena finché $[weight \\vec a]$ sta a metà fra $[acc \\vec a_c]$ e $[friction \\vec a_t]$.', only: ['at'], test: p => Math.abs(p.at + p.v0 * p.v0 / p.R) <= 0.8,
          ok: 'Succede quando sono uguali, 8 m/s² ciascuna. Il totale è 11,3 m/s²: le gomme devono reggere il 40% in più. Per questo si frena prima della curva.' } },
      { title: 'La ruota che si ferma', play: true, set: { scene: 'wheel', R: 0.35, v0: 7, at: -1.4, th0: 90 },
        say: 'Frenando in modo costante la ruota si ferma in $[vel v_0]/|[friction a_t]| = 5$ s, dopo circa 8 giri. Guarda le frecce: $[friction \\vec a_t]$ resta uguale fino all’ultimo, $[acc \\vec a_c]$ si spegne con la velocità.' },
    ],
  },

  theory: `
<h2>Moto circolare</h2>
<p>Un punto si muove di moto circolare quando la sua traiettoria è una circonferenza di raggio $R$. Conviene descrivere la posizione con l'<b>angolo</b> $\\theta$ che il raggio forma con l'asse $x$, misurato in <b>radianti</b>. L'arco percorso è $s = R\\,\\theta$.</p>

<h3>Moto circolare uniforme</h3>
<p>Il modulo della velocità è costante. Il punto percorre archi uguali in tempi uguali, quindi:</p>
$$\\omega = \\frac{\\Delta\\theta}{\\Delta t} \\qquad v = \\omega R \\qquad T = \\frac{2\\pi}{\\omega} = \\frac{2\\pi R}{v} \\qquad f = \\frac1T$$
<p>La velocità è sempre <b>tangente</b> alla circonferenza. Anche se il suo modulo non cambia, la sua <b>direzione</b> cambia di continuo, quindi c'è un'accelerazione, diretta verso il centro:</p>
$$a_c = \\frac{v^2}{R} = \\omega^2 R$$
<div class="box">«Uniforme» non significa «senza accelerazione». L'accelerazione centripeta esiste perché il vettore $\\vec v$ ruota.</div>

<h3>Da dove viene $v^2/R$</h3>
<p>In un intervallo $\\Delta t$ il raggio ruota di $\\Delta\\theta = \\omega\\,\\Delta t$ e il vettore velocità ruota dello stesso angolo. Il triangolo formato da $\\vec v$, $\\vec{v}'$ e $\\Delta\\vec v$ è isoscele, e per angoli piccoli $|\\Delta\\vec v| \\approx v\\,\\Delta\\theta$. Dividendo per $\\Delta t$ si ottiene $a = v\\,\\omega = v^2/R$, con $\\Delta\\vec v$ che punta verso il centro.</p>

<h3>Moto circolare uniformemente accelerato</h3>
<p>Se il modulo della velocità cresce (o diminuisce) a ritmo costante, compare un'<b>accelerazione tangenziale</b> $a_t$ e un'accelerazione angolare $\\alpha = a_t / R$. Le leggi orarie hanno la stessa forma di quelle del moto rettilineo uniformemente accelerato:</p>
$$\\theta(t) = \\theta_0 + \\omega_0 t + \\tfrac12\\alpha t^2 \\qquad \\omega(t) = \\omega_0 + \\alpha t \\qquad \\omega^2 = \\omega_0^2 + 2\\alpha\\,\\Delta\\theta$$
<p>L'accelerazione totale ha due componenti perpendicolari: quella tangenziale, costante, e quella centripeta, che cresce con $v^2$:</p>
$$\\vec a = \\vec a_t + \\vec a_c \\qquad |\\vec a| = \\sqrt{a_t^2 + \\left(\\frac{v^2}{R}\\right)^2}$$

<h3>Legame con il moto armonico</h3>
<p>Le proiezioni del punto sugli assi si muovono avanti e indietro lungo un diametro:</p>
$$x(t) = R\\cos(\\omega t + \\theta_0) \\qquad y(t) = R\\sin(\\omega t + \\theta_0)$$
<p>È il <b>moto armonico</b>, lo stesso di una massa attaccata a una molla, che studieremo nel modulo sulle oscillazioni. Attiva «Proiezioni e grafici x(t), y(t) sulla scena» e guarda il grafico <i>Proiezioni</i>: compaiono due sinusoidi sfasate di un quarto di periodo.</p>

<h3>Chi fornisce l'accelerazione centripeta?</h3>
<p>Per il secondo principio serve una forza risultante diretta verso il centro, $F_c = m v^2 / R$. Non è una forza nuova: è il ruolo che svolge una forza già presente, come la tensione di una fune, l'attrito tra pneumatici e asfalto, la reazione del cestello della centrifuga o la gravità per un satellite. Un'auto in curva su strada piana resta in traiettoria finché</p>
$$\\frac{m v^2}{R} \\le \\mu_s\\, m g \\quad\\Longrightarrow\\quad v_{\\max} = \\sqrt{\\mu_s g R}$$
<p>Nell'auto che accelera in curva l'attrito deve fornire sia $a_c$ sia $a_t$: per questo accelerare in curva fa slittare prima.</p>

<h3>Prova con la simulazione</h3>
<ol>
  <li>Nella «Giostra», raddoppia $v_0$: come cambiano $T$ e $a_c$? E se invece raddoppi $R$ lasciando uguale $v_0$?</li>
  <li>Trascina la freccia $v_0$ dalla parte opposta: cosa cambia nel grafico <i>Angolo</i>?</li>
  <li>Con «Centrifuga che parte» tocca il corpo, accendi $a$ e osserva come ruota l'accelerazione totale: all'inizio è tangente, poi punta quasi verso il centro. Perché?</li>
  <li>Con «Ruota che frena» prevedi quanti giri compie prima di fermarsi, poi verifica.</li>
  <li>Con accelerazione nulla, il grafico <i>Angolo</i> è una retta. Che forma ha quando $a_t \\neq 0$?</li>
</ol>

<h3>Esercizi</h3>
<details><summary>1. Una giostra di raggio 4 m compie un giro in 8 s. Calcola $\\omega$, $v$ e $a_c$ di un bambino seduto sul bordo.</summary>
<p>$\\omega = 2\\pi/8 \\approx 0{,}785$ rad/s; $v = \\omega R \\approx 3{,}14$ m/s; $a_c = \\omega^2 R \\approx 2{,}47$ m/s².</p></details>
<details><summary>2. Il cestello di una lavatrice ($R = 0{,}25$ m) gira a 1200 giri/min. Quanto vale l'accelerazione centripeta, in multipli di $g$?</summary>
<p>$\\omega = 1200 \\cdot 2\\pi / 60 \\approx 125{,}7$ rad/s; $a_c = \\omega^2 R \\approx 3{,}95 \\cdot 10^3$ m/s² $\\approx 402\\,g$.</p></details>
<details><summary>3. Un'auto percorre una curva di raggio 50 m. Con $\\mu_s = 0{,}8$, qual è la velocità massima?</summary>
<p>$v_{\\max} = \\sqrt{\\mu_s g R} = \\sqrt{0{,}8 \\cdot 9{,}81 \\cdot 50} \\approx 19{,}8$ m/s $\\approx 71$ km/h.</p></details>
<details><summary>4. Una ruota gira a 20 rad/s e si ferma uniformemente in 5 s. Quanti giri compie durante la frenata?</summary>
<p>$\\alpha = -20/5 = -4$ rad/s²; $\\Delta\\theta = \\omega_0^2 / (2|\\alpha|) = 400/8 = 50$ rad $\\approx 7{,}96$ giri.</p></details>
`,
};
