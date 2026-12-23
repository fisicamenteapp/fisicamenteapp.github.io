// Cielo e corpi celesti in 2D, per le scene di gravitazione. Due registri:
//   scuro: stelle appena accennate, corpi che fanno luce, pianeti illuminati per metà, Terra con atmosfera;
//   carta: una tavola d'atlante (stelle a punti d'inchiostro, Sole coi raggi incisi, lato in ombra a tratteggio).
// Tinte piatte e contorni netti (`flatFill`): la sfumatura c'è solo dove c'è luce. Niente shadowBlur; stelle, aloni e continenti
// si preparano una volta sola.
//   stars(P) · sun(P, x, y, r, col) · world(P, x, y, r, col, luce) · trail(P, pts, col) · earth(P, x, y, R)
import { FLAT_W, flatFill, mixHex, palette } from './manim.js';

const TAU = Math.PI * 2;
const reg = P => P.M ?? palette(P.c);

/* ---------------- Stelle ---------------- */

// Lontanissime: ferme sullo schermo anche quando la camera si sposta o arretra. Una per cella, così non fanno mucchi.
let field = null;
function starField(w, h) {
  const key = `${w}|${h}`;
  if (field?.key === key) return field;
  let q = 20251;
  const rnd = () => { q = (q * 16807) % 2147483647; return q / 2147483647; };
  const mags = [0, 1, 2].map(() => new Path2D()), CELL = 92;
  for (let j = 0; j * CELL < h; j++) for (let i = 0; i * CELL < w; i++) {
    const x = (i + 0.08 + 0.84 * rnd()) * CELL, y = (j + 0.08 + 0.84 * rnd()) * CELL, k = rnd(), m = k < 0.66 ? 0 : k < 0.93 ? 1 : 2, r = [0.75, 1.1, 1.6][m];
    mags[m].moveTo(x + r, y); mags[m].arc(x, y, r, 0, TAU);
  }
  return field = { key, mags };
}
export function stars(P, { alpha = 1 } = {}) {
  const M = reg(P), ctx = P.ctx, { mags } = starField(P.cam.w, P.cam.h), A = M.dark ? [0.42, 0.6, 0.85] : [0.34, 0.44, 0.55];
  ctx.save();
  ctx.fillStyle = M.dark ? '#dfe6f2' : M.muted;
  mags.forEach((path, m) => { ctx.globalAlpha = A[m] * alpha; ctx.fill(path); });
  ctx.restore();
}

/* ---------------- Corpi ---------------- */

// Alone già pronto per ogni colore, disegnato poi alla misura che serve.
const halos = new Map();
function halo(col) {
  let cv = halos.get(col);
  if (cv) return cv;
  cv = document.createElement('canvas'); cv.width = cv.height = 256;
  const c = cv.getContext('2d'), g = c.createRadialGradient(128, 128, 0, 128, 128, 128);
  for (const [t, a] of [[0, 0.62], [0.24, 0.5], [0.34, 0.27], [0.5, 0.11], [0.72, 0.03], [1, 0]]) g.addColorStop(t, col + Math.round(a * 255).toString(16).padStart(2, '0'));
  c.fillStyle = g; c.fillRect(0, 0, 256, 256);
  if (halos.size > 12) halos.clear();
  halos.set(col, cv);
  return cv;
}

// Corpo che fa luce (stella): disco chiaro con l'alone; su carta disco pieno coi raggi incisi.
export function sun(P, x, y, r, col, { alpha = 1 } = {}) {
  const M = reg(P), ctx = P.ctx, [a, b] = P.S(x, y);
  ctx.save(); ctx.globalAlpha = alpha;
  if (M.dark) {
    const R = r * 3.6;
    ctx.drawImage(halo(col), a - R, b - R, 2 * R, 2 * R);
    ctx.fillStyle = mixHex(col, '#ffffff', 0.5);
  } else {
    ctx.strokeStyle = col; ctx.lineCap = 'round'; ctx.lineWidth = 1.2;
    ctx.beginPath();
    for (let k = 0; k < 24; k++) {
      const u = Math.cos(k * TAU / 24), v = Math.sin(k * TAU / 24), r0 = r + 3.5, r1 = r0 + Math.max(3, r * (k % 2 ? 0.2 : 0.42));
      ctx.moveTo(a + u * r0, b + v * r0); ctx.lineTo(a + u * r1, b + v * r1);
    }
    ctx.stroke();
    ctx.fillStyle = mixHex(M.bg, col, 0.62);
  }
  ctx.beginPath(); ctx.arc(a, b, Math.max(0.5, r - FLAT_W / 2), 0, TAU); ctx.fill();
  ctx.strokeStyle = col; ctx.lineWidth = FLAT_W; ctx.stroke();
  ctx.restore();
}

// Corpo illuminato: metà giorno e metà notte, con il confine netto. light: angolo (rad, sul piano) da cui arriva la luce, null = nessuna stella.
export function world(P, x, y, r, col, { light = null, alpha = 1 } = {}) {
  const M = reg(P), ctx = P.ctx, [a, b] = P.S(x, y), w = r < 8 ? 1.3 : FLAT_W, R = Math.max(0.5, r - w / 2);
  ctx.save(); ctx.globalAlpha = alpha;
  ctx.fillStyle = light == null ? flatFill(col, M.dark) : M.dark ? mixHex(M.bg, col, 0.2) : mixHex(M.bg, col, 0.85);
  ctx.beginPath(); ctx.arc(a, b, R, 0, TAU); ctx.fill();
  if (light != null) {
    ctx.fillStyle = M.dark ? mixHex(M.bg, col, 0.92) : mixHex(M.bg, col, 0.16);
    ctx.beginPath(); ctx.arc(a, b, R, -light - Math.PI / 2, -light + Math.PI / 2); ctx.fill();
  }
  ctx.strokeStyle = col; ctx.lineWidth = w;
  ctx.beginPath(); ctx.arc(a, b, R, 0, TAU); ctx.stroke();
  ctx.restore();
}

/* ---------------- Scie ---------------- */

// Tutta la strada fatta resta sottile e tenue; l'ultimo tratto (tail px) si accende e si allarga verso il corpo, come una cometa.
// Colori già mescolati col fondo invece di trasparenze: negli intrecci le linee non si sommano fino a impastarsi.
// head: posizione attuale; rest: quanto resta visibile la strada vecchia (0 = sparisce); max: punti disegnati al massimo.
const buf = new Float64Array(2 * 4096);
export function trail(P, pts, color, { head = null, width = 4, thin = 1.5, rest = 0.36, tail = 340, max = 12000 } = {}) {
  const M = reg(P), { ctx, cam } = P, col = P.col(color), n = pts.length;
  if (!n) return;
  const k = cam.scale, ox = cam.w / 2 - cam.cx * k, oy = cam.h / 2 + cam.cy * k;
  ctx.save(); ctx.lineCap = ctx.lineJoin = 'round';
  // Tratto acceso, a ritroso dal corpo, senza punti più fitti di 2,5 px.
  const h = head ?? pts[n - 1];
  let x = h[0] * k + ox, y = oy - h[1] * k, m = 0, len = 0;
  buf[0] = x; buf[1] = y; m = 1;
  for (let i = n - 1; i >= 0 && len < tail && m < 4096; i--) {
    const a = pts[i][0] * k + ox, b = oy - pts[i][1] * k, d = Math.hypot(a - x, b - y);
    if (d < 2.5 && i) continue;
    buf[2 * m] = a; buf[2 * m + 1] = b; m++; len += d; x = a; y = b;
  }
  if (rest > 0) {
    ctx.strokeStyle = mixHex(M.bg, col, rest); ctx.lineWidth = thin;
    ctx.beginPath();
    let px = NaN, py = NaN;
    for (let i = Math.max(0, Math.ceil((n - max) / 512) * 512); i < n; i++) {   // a blocchi: lo sfoltimento non cambia a ogni fotogramma
      const a = pts[i][0] * k + ox, b = oy - pts[i][1] * k;
      if (px === px && Math.abs(a - px) + Math.abs(b - py) < 2 && i < n - 1) continue;
      px === px ? ctx.lineTo(a, b) : ctx.moveTo(a, b); px = a; py = b;
    }
    ctx.lineTo(buf[0], buf[1]); ctx.stroke();
  }
  // Dalla coda alla testa, in al massimo 40 tinte.
  const step = Math.max(1, Math.ceil((m - 1) / 40)), L = Math.max(len, tail);
  let s = len;
  for (let j = m - 1; j > 0; j -= step) {
    const e = Math.max(0, j - step), u = 1 - s / L;
    ctx.strokeStyle = mixHex(M.bg, col, rest + (0.95 - rest) * u); ctx.lineWidth = thin + (width - thin) * u * u;
    ctx.beginPath(); ctx.moveTo(buf[2 * j], buf[2 * j + 1]);
    for (let q = j - 1; q >= e; q--) { ctx.lineTo(buf[2 * q], buf[2 * q + 1]); s -= Math.hypot(buf[2 * q] - buf[2 * q + 2], buf[2 * q + 1] - buf[2 * q + 3]); }
    ctx.stroke();
  }
  ctx.restore();
}

/* ---------------- Terra ---------------- */

// Coste semplificate (longitudine, latitudine): bastano a riconoscere i continenti.
const LAND = [
  // Africa e Madagascar
  '-17 15 -16 20 -17 21 -13 28 -10 30 -9 33 -6 36 -2 35 4 37 10 37.3 11 34 15 32.3 20 30.5 20 32.5 23 32.8 29 31 32.5 31.3 34 27.5 35.5 24 37.3 21 37.5 18.5 39.5 15 43 12 44 10.5 51 11.8 50.8 9 48 4.5 44 1 41 -2 39 -5 39.5 -8 40.5 -11 40.6 -15 37 -18 34.8 -20 35.5 -23.5 33 -25.5 32.5 -28 30 -31 27 -33.7 22 -34 18.5 -34.2 17 -30 15 -26.5 14 -22 11.8 -17 13.5 -12 13 -8.5 12 -5.5 9 -1 9.5 3 8.5 4.5 6 4.3 3 6.4 -2 4.8 -7.5 4.4 -11 6.8 -13.5 9 -16.5 12.5',
  '49.3 -12 50.4 -15.6 49 -19 47 -25 44.5 -25 43.3 -22 44.5 -19.8 44.5 -16.3 47 -15.2',
  // Eurasia con Arabia, Anatolia, Balcani e Italia
  '-9 37 -9.4 39 -9 43 -2 43.5 -1.2 45.5 -4.6 48.2 -1.6 48.7 -1.5 49.7 1.6 50.5 4 52 8 53.7 8.2 57 10.6 57.6 10.5 55 12.3 54.2 16 54.4 19.5 54.5 21.2 57 24 57.2 23.6 59.2 28 59.6 29.8 60 25 60.2 22.5 60.2 21.4 62 25 65 22.2 65.7 17.5 62 18.6 60 16.5 57 14.3 55.5 12.8 55.6 11.2 59 8 58.1 5.5 59 5.2 62 10 64 14.5 68 20 70 26 71 31 70.2 41 67.5 40 66.2 34.5 66.6 37 64.2 40 64.7 44 66 44 68.4 53 68.3 60 69.6 68 68.5 67 72 73 71.5 75 72.5 81 73.6 87 75 98 76.2 105 77.6 113 74 125 73.3 140 72.5 155 71 170 69.5 180 68.5 160 60 142 54 135 43 128 37 122 38 121 31 117 23.5 109 21.5 108 16 109 12 105 9 101 13 100 8 103.5 1.5 98.5 8 97.5 16 94 16.5 91 22.5 87 21.5 80.3 15 80 11 77.6 8 74.5 13 72.8 19 72.5 21.5 69.5 21 67 24.8 61.5 25.2 57 26.8 53 26.8 50.3 29.8 48 30 48.5 28.2 50.3 26.3 51.5 25 54 24.2 56.3 26.2 59.7 22.5 57.8 19 55 17 52 15.7 45 12.9 43.3 13 42.5 16.5 39 21.5 37 25 35 28 34.3 31.3 35.8 35 36 36.8 32.5 36.1 30.5 36.8 27.5 37 26.3 39.5 29 41 31.5 41.2 36 41.5 41.5 41.5 38 44.3 39 47 35.2 46.2 36.5 45.3 33.7 44.5 32.7 46 30.7 46.5 28.7 44 28 41.7 26 40.8 23 40.4 24 38 22.8 36.6 21.5 37.6 19.4 41 19 42.2 14.5 45.2 12.3 45.3 12.6 44 14.2 42.3 16 41.8 18.5 40.2 17 40.4 16.6 38.3 15.7 38 15.8 40 12.3 41.8 10.4 43.4 8.7 44.4 6 43.1 3.2 43.2 3 41.9 0 39.5 -0.5 38 -2 36.8 -5.5 36.1',
  // Isole
  '-5.5 50 1 51 1.6 52.8 0 54 -2 56 -2 57.6 -5 58.6 -6 57 -4.8 54.8 -3 53.4 -4.8 52.5 -5 51.7 -3 51.4', '-6 52.2 -10 51.7 -9.5 54.2 -7 55.3 -5.7 54.4',
  '-22.5 64 -18 63.4 -13.7 65 -16 66.5 -21 66 -24 65.5', '11 79 15 76.7 20 78.5 26 80 16 80', '52 71 57 70.7 57 73.5 68 76.7 62 76.2 54 73.5',
  '12.4 38 15.6 38.2 15.1 36.7', '8.2 41 9.7 41 9.6 39.2 8.5 38.9',
  // Groenlandia, Americhe, Antartide
  '-44 60 -41 64 -33 67.5 -22 70.5 -19 76 -17 80.5 -32 83.4 -60 82 -70 77.5 -58 75 -54 70 -52 65 -48 61',
  '-35 -6 -35 -9 -39 -14 -40 -21 -48 -26 -53 -33 -58 -38 -65 -42 -68 -50 -68 -55 -75 -50 -72 -30 -76 -14 -81 -5 -78 2 -72 12 -62 10.5 -52 5 -50 0 -42 -2.7',
  '-55 52 -60 47 -66 44 -74 40 -90 50 -80 62 -64 60',
  Array.from({ length: 24 }, (_, i) => `${i * 15} ${-70 + 3 * Math.sin(i * 1.9)}`).join(' '),
];
const LAKES = ['47 45 51 46.8 53 45 51 43.5 53.8 40 53.5 37 50 37.4 49 40 47.5 43'];   // Caspio

// Proiezione ortografica sul disco di raggio 1 (x a destra, y in alto), vista dal Golfo di Guinea verso nord: in cima c'è il Polo.
const LAT0 = 8 * TAU / 360, LON0 = 18;
function ortho(lon, lat) {
  const l = (lon - LON0) * TAU / 360, f = lat * TAU / 360, x = Math.cos(f) * Math.sin(l);
  const y = Math.cos(LAT0) * Math.sin(f) - Math.sin(LAT0) * Math.cos(f) * Math.cos(l), z = Math.sin(LAT0) * Math.sin(f) + Math.cos(LAT0) * Math.cos(f) * Math.cos(l);
  return [x, y, z];
}
// Costa chiusa: tra un punto e l'altro due suddivisioni irregolari (sempre le stesse), altrimenti da vicino sembra una macchia.
// I punti dell'altra faccia si appoggiano appena fuori dal bordo.
function coast(path, str) {
  const v = str.split(' ').map(Number);
  let q = [];
  for (let i = 0; i < v.length; i += 2) q.push([v[i], v[i + 1]]);
  for (let pass = 0; pass < 2; pass++) q = q.flatMap(([a, b], i) => {
    const [c, d] = q[(i + 1) % q.length], j = 0.34 * (Math.abs(Math.sin(a * 12.9898 + b * 78.233 + pass) * 43758.5453) % 1 - 0.5), k = Math.max(0.2, Math.cos((b + d) * TAU / 720));
    return [[a, b], [(a + c) / 2 - (d - b) * j / k, (b + d) / 2 + (c - a) * j * k]];
  });
  q = q.map(([lon, lat]) => { const [x, y, z] = ortho(lon, lat), d = Math.hypot(x, y) || 1; return z >= 0 ? [x, y] : [x / d * 1.02, y / d * 1.02]; });
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], n = q.length;
  path.moveTo(...mid(q[n - 1], q[0]));
  for (let i = 0; i < n; i++) path.quadraticCurveTo(...q[i], ...mid(q[i], q[(i + 1) % n]));
  path.closePath();
}
let globe = null;
function globePaths() {
  if (globe) return globe;
  const land = new Path2D(), lakes = new Path2D(), net = new Path2D(), disc = new Path2D();
  LAND.forEach(s => coast(land, s)); LAKES.forEach(s => coast(lakes, s));
  const arc = f => { let on = false; for (let i = 0; i <= 72; i++) { const [x, y, z] = f(i / 72); if (z < 0) { on = false; continue; } on ? net.lineTo(x, y) : net.moveTo(x, y); on = true; } };
  for (let lat = -60; lat <= 60; lat += 30) arc(t => ortho(-180 + 360 * t, lat));
  for (let lon = -180; lon < 180; lon += 30) arc(t => ortho(lon, -90 + 180 * t));
  disc.arc(0, 0, 1, 0, TAU);
  // Notte a fasce: spicchi via via più stretti, come il crepuscolo. Nel riferimento della luce (+x verso il Sole).
  const night = Array.from({ length: 14 }, (_, i) => 0.34 + 0.033 * i).map(b => { const p = new Path2D(); p.arc(0, 0, 1.01, TAU / 4, 3 * TAU / 4); p.ellipse(0, 0, b, 1.01, 0, 3 * TAU / 4, TAU / 4, true); return p; });
  return globe = { land, lakes, net, disc, night };
}

// La Terra vista da fuori, raggio R in px. sunAt: direzione della luce sullo schermo (rad, antiorario).
export function earth(P, x, y, R, { sunAt = 2.35 } = {}) {
  const M = reg(P), ctx = P.ctx, [a, b] = P.S(x, y), G = globePaths(), B = M.body.blue;
  const sea = M.dark ? mixHex(M.bg, B, 0.3) : mixHex(M.bg, B, 0.2), land = M.dark ? mixHex(M.bg, M.body.green, 0.5) : mixHex(M.bg, '#b08a4a', 0.34);
  ctx.save();
  // Atmosfera: velo sottile, larghezza limitata in px così da vicino resta un orlo e non una nebbia.
  const w = Math.min(R * 0.055, 46), g = ctx.createRadialGradient(a, b, R, a, b, R + w);
  g.addColorStop(0, B + (M.dark ? '80' : '4d')); g.addColorStop(0.35, B + (M.dark ? '33' : '1f')); g.addColorStop(1, B + '00');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(a, b, R + w, 0, TAU); ctx.fill();

  ctx.translate(a, b); ctx.scale(R, -R);
  ctx.fillStyle = sea; ctx.fill(G.disc);
  ctx.save(); ctx.clip(G.disc);
  ctx.strokeStyle = M.dark ? B : M.muted; ctx.globalAlpha = M.dark ? 0.16 : 0.22; ctx.lineWidth = 1 / R; ctx.stroke(G.net);
  ctx.globalAlpha = 1; ctx.lineJoin = 'round'; ctx.lineWidth = 1.3 / R;
  ctx.fillStyle = land; ctx.strokeStyle = M.dark ? mixHex(M.bg, M.body.green, 0.85) : mixHex(M.bg, '#6d5426', 0.8);
  ctx.fill(G.land); ctx.stroke(G.land);
  ctx.fillStyle = sea; ctx.fill(G.lakes); ctx.stroke(G.lakes);
  ctx.rotate(sunAt);
  ctx.fillStyle = M.dark ? '#050507' : '#4a4434'; ctx.globalAlpha = M.dark ? 0.085 : 0.034;
  for (const p of G.night) ctx.fill(p);
  ctx.restore();
  ctx.strokeStyle = M.dark ? mixHex(B, '#ffffff', 0.25) : mixHex(B, M.text, 0.35); ctx.lineWidth = 1.8 / R; ctx.stroke(G.disc);
  ctx.restore();
}
