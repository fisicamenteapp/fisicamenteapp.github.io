// Nascita del campo: la carica si muove e il suo campo, linea per linea, lo viene a sapere alla velocità della luce.
// Spaccato: linee di E nel piano del moto (z = 0) e, più tenui, dietro il piano; anelli di B attorno alla direzione del moto.
import { clamp, tn } from '../core/math.js';
import { chargeDisk, tex, arrowS } from '../core/manim.js';
import { C, CT } from '../core/annot.js';
import * as m3 from '../core/manim3d.js';
import { Q, KE, C0, MU0, BIRTH_BOX, HandMotion, motionOf, aberrate, emitted, fieldAt } from './emwave-birth-phys.js';

const TAU = 2 * Math.PI, DEG = TAU / 360;
const sm = (a, b, x) => { const u = clamp((x - a) / (b - a), 0, 1); return u * u * (3 - 2 * u); };

/* ---------------- Buffer riusati a ogni fotogramma ---------------- */

class Ribbon {
  constructor(cap = 4096) { this.p = new Float32Array(3 * cap); this.a = new Float32Array(cap); this.h = new Float32Array(cap); this.s = new Int32Array(512); this.n = this.m = 0; }
  clear() { this.n = this.m = 0; }
  begin() { if (this.m === this.s.length) { const s = new Int32Array(2 * this.m); s.set(this.s); this.s = s; } this.s[this.m++] = this.n; }
  pt(x, y, z, a, h = 0) {
    if (this.n === this.a.length) for (const [k, d] of [['p', 3], ['a', 1], ['h', 1]]) { const v = new Float32Array(2 * d * this.n); v.set(this[k]); this[k] = v; }
    const i = 3 * this.n; this.p[i] = x; this.p[i + 1] = y; this.p[i + 2] = z; this.a[this.n] = a; this.h[this.n++] = h;
  }
}
class Tris {
  constructor(cap = 256) { this.p = new Float32Array(9 * cap); this.a = new Float32Array(3 * cap); this.n = 0; }
  clear() { this.n = 0; }
  add(x0, y0, z0, x1, y1, z1, x2, y2, z2, a0, a1 = a0, a2 = a0) {
    if (a0 < 0.004 && a1 < 0.004 && a2 < 0.004) return;
    if (3 * this.n === this.a.length) { const p = new Float32Array(2 * this.p.length), a = new Float32Array(2 * this.a.length); p.set(this.p); a.set(this.a); this.p = p; this.a = a; }
    const i = 9 * this.n, j = 3 * this.n++, p = this.p;
    p[i] = x0; p[i + 1] = y0; p[i + 2] = z0; p[i + 3] = x1; p[i + 4] = y1; p[i + 5] = z1; p[i + 6] = x2; p[i + 7] = y2; p[i + 8] = z2;
    this.a[j] = a0; this.a[j + 1] = a1; this.a[j + 2] = a2;
  }
}
const G = { cut: new Ribbon(), back: new Ribbon(8192), ring: new Ribbon(), sv: new Ribbon(256), tipE: new Tris(), tipB: new Tris(), tipS: new Tris(), veil: new Tris(8192), bowl: new Tris(4096), trail: new Ribbon(128), front: new Ribbon(1024) };

/* ---------------- Direzioni e moto ---------------- */

const N_CUT = 20, BACK = [30, 60, 90, 120, 150], N_BACK = 7, N_LINES = N_CUT + BACK.length * N_BACK;
// Direzione di emissione di ogni linea, nel riferimento della carica: x lungo il moto.
const DIRS = new Float64Array(3 * N_LINES);
for (let i = 0; i < N_CUT; i++) { const a = (i + 0.5) / N_CUT * TAU; DIRS[3 * i] = Math.cos(a); DIRS[3 * i + 1] = Math.sin(a); }
BACK.forEach((phi, h) => { for (let i = 0; i < N_BACK; i++) {
  const a = (i + 0.5) / N_BACK * Math.PI, o = 3 * (N_CUT + h * N_BACK + i), s = Math.sin(a);
  DIRS[o] = Math.cos(a); DIRS[o + 1] = s * Math.cos(phi * DEG); DIRS[o + 2] = -s * Math.sin(phi * DEG);
} });

const HAND = new HandMotion(DIRS);
let MO = null, SIG = '';
export function birthMotion(p) {
  if (p.birth === 'hand') return HAND;
  const sig = `${p.birth}|${p.beta}|${p.dtA}|${p.lambda}`;
  if (sig !== SIG) { SIG = sig; MO = motionOf(p); }
  return MO;
}
export function resetBirth() { HAND.reset(); lastWall = 0; reg = null; }
let lastWall = 0, wallFrame = -1;
export function tickHand(frame) {                 // orologio della carica a mano: vive anche in pausa, ma non recupera le assenze
  if (frame === wallFrame) return;
  wallFrame = frame;
  const now = performance.now() / 1000;
  if (lastWall) HAND.advance(clamp(now - lastWall, 0, 0.05));
  lastWall = now;
}
// Istante dentro il giro e trasparenza dello stacco tra un giro e l'altro.
export function birthTime(m, tAbs) {
  if (m.hand) return m.now;
  return m.T < 1e6 ? tAbs % m.T : tAbs;
}
const loopFade = (m, tAbs) => { if (!(m.T < 1e6)) return 1; const t = tAbs % m.T; return Math.min(tAbs < m.T ? 1 : sm(0, 0.45, t), 1 - sm(m.T - 0.45, m.T, t)); };

/* ---------------- Storia della carica ---------------- */

const S_MAX = 900, S = new Float64Array(Q * S_MAX), TR = new Float64Array(S_MAX), GR = new Float64Array(S_MAX), q = new Float64Array(Q), f = new Float64Array(13), d2 = [0, 0], d3 = [0, 0, 0];
const R0 = 0.075;                                 // le linee partono dal bordo della carica
let NS = 0;
function history(m, t, Rmax) {
  const t0 = t - R0 / m.c, t1 = t - Rmax / m.c, n = m.grid(t0, t1, GR);
  NS = 0;
  const put = tr => { m.at(tr, q); S.set(q, Q * NS); TR[NS++] = tr; };
  put(t0);
  for (let i = 0; i < n && NS < S_MAX - 1; i++) put(GR[i]);
  put(t1);
}

/* ---------------- Costruzione della scena ---------------- */

let View = null, PX = 0.005;
function tip(B, x, y, z, ux, uy, uz, px, a) {     // punta di freccia rivolta a chi guarda
  const n0 = View ? View.f[0] : 0, n1 = View ? View.f[1] : 0, n2 = View ? View.f[2] : 1, L = px * PX, W = L * 0.42;
  let sx = uy * n2 - uz * n1, sy = uz * n0 - ux * n2, sz = ux * n1 - uy * n0;
  const l = Math.hypot(sx, sy, sz) || 1; sx *= W / l; sy *= W / l; sz *= W / l;
  B.add(x + ux * L / 2, y + uy * L / 2, z + uz * L / 2, x - ux * L / 2 + sx, y - uy * L / 2 + sy, z - uz * L / 2 + sz, x - ux * L / 2 - sx, y - uy * L / 2 - sy, z - uz * L / 2 - sz, a);
}
// Fuori dall'ultimo guscio il campo è ancora quello vecchio: più spento.
function oldness(m, t, tr) { let k = 1; for (const j of m.jerks) if (j.t0 < t) k *= 1 - 0.42 * (1 - sm(j.t0, j.t1, tr)); return Math.max(0.3, k); }

const TIPS = [0.36, 0.95, 1.9];
function eLines(m, t, kq, Rmax, back) {
  const i1 = back ? N_LINES : N_CUT, ax = m.axis;
  const osc = !!m.lambda, vf = View ? View.f : null;
  for (let k = back ? N_CUT : 0; k < i1; k++) {
    if (osc && (back || k % 2)) continue;          // un'onda continua ha già molte pieghe: metà linee
    const R = back ? G.back : G.cut, u = DIRS[3 * k], v = DIRS[3 * k + 1], w = DIRS[3 * k + 2], tr = Math.hypot(v, w);
    R.begin();
    let pr = 0, px = 0, py = 0;
    for (let i = 0; i < NS; i++) {
      const j = Q * i, r = m.c * (t - TR[i]);
      let nx, ny, nz;
      if (m.hand) { m.dir(k, TR[i], d3); nx = d3[0]; ny = d3[1]; nz = d3[2]; }
      else {                                       // moto rettilineo: direzione aberrata, girata attorno all'asse del moto
        aberrate(u, tr, S[j + 2 + ax], 0, d2);
        const c = tr > 1e-9 ? v / tr : 0, s = tr > 1e-9 ? w / tr : 0;
        if (ax) { nx = -d2[1] * c; ny = d2[0]; } else { nx = d2[0]; ny = d2[1] * c; }
        nz = d2[1] * s;
      }
      emitted(S, j, nx, ny, nz, r, kq, m.c, f);
      const rad = Math.hypot(f[6], f[7], f[8]), hot = osc ? rad / (rad + 130) : rad / (rad + 45 + 25 / r), fade = 1 - sm((osc ? 0.4 : 0.62) * Rmax, Rmax, r);
      const X = S[j] + r * nx, Y = S[j + 1] + r * ny, dep = vf ? 0.5 + 0.5 * sm(-0.32 * Rmax, 0.2 * Rmax, X * vf[0] + Y * vf[1] + r * nz * vf[2]) : 1, a = dep * (0.42 + 0.58 * Math.exp(-r / 0.9)) * oldness(m, t, TR[i]) * fade;
      R.pt(X, Y, r * nz, Math.max(a, 0.95 * hot * fade * dep), hot * fade * (0.35 + 0.65 * dep));
      if (!back && i) for (const T of TIPS) if (pr < T && r >= T) {
        const g = (T - pr) / (r - pr), e = Math.hypot(f[0], f[1]) || 1;
        tip(G.tipE, px + (X - px) * g, py + (Y - py) * g, 0, f[0] / e, f[1] / e, 0, 11, a * 1.25 * (1 - sm(0.1, 0.45, hot)));
      }
      pr = r; px = X; py = Y;
    }
  }
}

// Anello di centro (cx, cy) attorno all'asse (dx, dy) del piano; sense > 0: B esce dal piano dal lato (−dy, dx).
const ringN = 64;
function ring(cx, cy, dx, dy, r, a, sense, nTip, w = 0) {
  if (a < 0.02 || r < 0.03) return;
  if (!View) {                                     // in 2D l'anello buca il piano in due punti: ⊙ e ⊗
    dots.push(cx - dy * r, cy + dx * r, a * sense, w, cx + dy * r, cy - dx * r, -a * sense, w);
    return;
  }
  const vf = View.f, R = G.ring, up = vf[2] >= 0 ? 1 : -1, veil = z => 0.42 + 0.58 * sm(-0.12, 0.12, z * up);   // sotto il piano li copre lo spaccato
  R.begin();
  for (let i = 0; i <= ringN; i++) {
    const c = Math.cos(i / ringN * TAU), s = Math.sin(i / ringN * TAU), ex = -dy * c, ey = dx * c;
    const near = ex * vf[0] + ey * vf[1] + s * vf[2];
    R.pt(cx + r * ex, cy + r * ey, r * s, a * veil(s) * (0.2 + 0.8 * sm(-0.6, 0.4, near)), veil(s) * (0.25 + w) * a * sm(-0.1, 0.8, near));
  }
  for (let i = 0; i < nTip; i++) {
    const an = ((i + 0.12) / nTip) * TAU, c = Math.cos(an), s = Math.sin(an), ex = -dy * c, ey = dx * c;
    const near = ex * vf[0] + ey * vf[1] + s * vf[2];
    tip(G.tipB, cx + r * ex, cy + r * ey, r * s, dy * s * sense, -dx * s * sense, c * sense, w ? 15 : 13, Math.min(1, a * 1.25) * veil(s) * (0.2 + 0.8 * sm(-0.6, 0.4, near)));
  }
}
const dots = [];
const bA = cb => clamp(Math.pow(cb / 110, 0.6), 0, 1);

const NEAR = [[0, 0.22, 1, 2], [0, 0.42, 1, 2], [0, 0.7, 1, 2], [0, 1.05, 1, 2], [0, 1.5, 0.8, 0], [-0.5, 0.45, 0.5, 0], [0.5, 0.45, 0.5, 0], [-0.5, 0.85, 0.5, 0], [0.5, 0.85, 0.5, 0]];
// Anelli che viaggiano con la carica: l'intensità è il campo vero in quel punto, quindi si accendono solo quando la notizia è arrivata.
function nearRings(m, t, kq, x, y, dx, dy, k = 1) {
  for (const [off, r, w, n] of NEAR) {
    if (!View && off) continue;
    const cx = x + dx * off, cy = y + dy * off;
    fieldAt(m, t, cx - dy * r, cy + dx * r, 0, kq, f);
    const keep = 1 - sm(6, 40, Math.hypot(f[6], f[7]));   // dentro la piega parlano gli anelli del guscio
    ring(cx, cy, dx, dy, r, k * w * keep * bA(Math.abs(f[5])), f[5] < 0 ? -1 : 1, n);
  }
}
const SHELL = [38, 64, 90, 116, 142];
// Anelli e frecce di S sul guscio partito all'istante tr, attorno alla direzione dell'accelerazione.
function shell(m, t, kq, tr, dx, dy, Rmax, sOn, bOn, k = 1, eq = false) {
  const r = m.c * (t - tr);
  if (r < 0.1 || r > Rmax) return;
  m.at(tr, q); S.set(q, Q * (S_MAX - 1));
  const a = k * sm(0.1, 0.25, r) * (1 - sm(0.62 * Rmax, Rmax, r)), j = Q * (S_MAX - 1), x0 = q[0], y0 = q[1];
  for (const g of SHELL) for (let side = 1; side > -2; side -= 2) {
    if (eq && View && g !== 90 && !sOn) continue;
    const c = Math.cos(g * DEG), s = Math.sin(g * DEG) * side, nx = dx * c - dy * s, ny = dy * c + dx * s;
    emitted(S, j, nx, ny, 0, r, kq, m.c, f);
    const rad = Math.hypot(f[6], f[7]), bz = f[5];
    if (side > 0 && bOn && (!eq || !View || g === 90)) ring(x0 + dx * r * c, y0 + dy * r * c, dx, dy, r * Math.abs(s), a * bA(rad) * (g === 90 ? 1 : 0.62), bz < 0 ? -1 : 1, g === 90 ? 4 : 0, 0.6);
    if (!sOn) continue;
    const L = 0.34 * Math.tanh(rad * r / 190) * Math.min(1, rad * r / 60), al = a * sm(0.04, 0.12, L);
    if (al < 0.02) continue;
    const b = r + 0.06, e = b + L; m.at(tr, q);
    G.sv.begin(); G.sv.pt(q[0] + b * nx, q[1] + b * ny, 0, 0.05 * al); G.sv.pt(q[0] + (e - 5 * PX) * nx, q[1] + (e - 5 * PX) * ny, 0, al);
    tip(G.tipS, q[0] + e * nx, q[1] + e * ny, 0, nx, ny, 0, 12, al);
  }
}
// Volume del guscio: la metà dietro il piano è una coppa velata, più luminosa sull'orlo visto di taglio e dove il campo è forte.
const BN = 40, BM = 14;
function bowl(m, t, kq, tr, dx, dy, Rmax, k = 1) {
  const r = m.c * (t - tr);
  if (!View || r < 0.1 || r > Rmax) return;
  m.at(tr, q); S.set(q, Q * (S_MAX - 1));
  const x0 = q[0], y0 = q[1], w = k * sm(0.1, 0.35, r) * (1 - sm(0.62 * Rmax, Rmax, r)), down = View.f[2] >= 0 ? -1 : 1, vf = View.f;
  let cur = 0;
  for (let i = 0; i <= BM; i++) {
    const e = i / BM * Math.PI / 2, ce = Math.cos(e), nz = Math.sin(e) * down, o = cur * 4 * (BN + 1), p = (1 - cur) * 4 * (BN + 1);
    for (let j = 0; j <= BN; j++) {
      const an = j / BN * TAU, nx = ce * Math.cos(an), ny = ce * Math.sin(an);
      emitted(S, Q * (S_MAX - 1), nx, ny, nz, r, kq, m.c, f);
      const g = Math.hypot(f[6], f[7], f[8]) * Math.sqrt(r), rim = 1 - Math.abs(nx * vf[0] + ny * vf[1] + nz * vf[2]);
      BV[o + 4 * j] = x0 + r * nx; BV[o + 4 * j + 1] = y0 + r * ny; BV[o + 4 * j + 2] = r * nz; BV[o + 4 * j + 3] = w * (g / (g + 150)) * (0.12 + 0.88 * rim * rim * rim);
      if (!i || !j) continue;
      const a = o + 4 * j - 4, b = o + 4 * j, c = p + 4 * j - 4, d = p + 4 * j;
      G.bowl.add(BV[a], BV[a + 1], BV[a + 2], BV[b], BV[b + 1], BV[b + 2], BV[c], BV[c + 1], BV[c + 2], BV[a + 3], BV[b + 3], BV[c + 3]);
      G.bowl.add(BV[b], BV[b + 1], BV[b + 2], BV[d], BV[d + 1], BV[d + 2], BV[c], BV[c + 1], BV[c + 2], BV[b + 3], BV[d + 3], BV[c + 3]);
    }
    cur = 1 - cur;
  }
}
const BV = new Float64Array(8 * (BN + 1));
function bowls(m, t, kq, Rmax) {
  if (m.hand) for (const k of m.peaks) bowl(m, t, kq, k.t, k.x, k.y, Rmax);
  else if (m.lambda) { const H = m.lambda / m.c / 2, last = Math.floor((t - m.wait) / H - 0.5); for (let i = last; i >= 0 && last - i < 4; i--) bowl(m, t, kq, m.wait + (i + 0.5) * H, 0, 1, Rmax, 0.55 * (1 - (t - m.wait - (i + 0.5) * H) / (4 * H))); }
  else for (const j of m.jerks) bowl(m, t, kq, (j.t0 + j.t1) / 2, 1, 0, Rmax);
}
// Fronte dell'onda: il bordo esterno del guscio, acceso di lato e spento lungo l'accelerazione.
function front(m, t, te, dx, dy, Rmax) {
  const r = m.c * (t - te);
  if (r < 0.1 || r > Rmax) return;
  m.at(te, q);
  const w = sm(0.1, 0.3, r) * (1 - sm(0.5 * Rmax, 0.9 * Rmax, r)) / (1 + 0.35 * r);
  G.front.begin();
  for (let i = 0; i <= 120; i++) { const a = i / 120 * TAU, nx = Math.cos(a), ny = Math.sin(a), s = nx * dy - ny * dx; G.front.pt(q[0] + r * nx, q[1] + r * ny, 0, w * s * s, 0.6 * w * s * s); }
}
function fronts(m, t, Rmax) {
  if (m.hand) for (const k of m.peaks) front(m, t, k.t, k.x, k.y, Rmax); else if (!m.lambda) for (const j of m.jerks) front(m, t, j.t0, 1, 0, Rmax);
}
// Scia della carica: gli ultimi 0,7 s.
function trail(m, t) {
  G.trail.begin();
  for (let i = 0; i <= 28; i++) { const u = i / 28; m.at(t - 0.7 * (1 - u), q); G.trail.pt(q[0], q[1], 0, 0.85 * u * u); }
}
function magnetic(m, t, kq, Rmax, sOn, bOn) {
  if (m.hand) {
    m.at(t, q); const b = Math.hypot(q[2], q[3]);
    if (bOn && b > 0.02) nearRings(m, t, kq, q[0], q[1], q[2] / b, q[3] / b, sm(0.02, 0.08, b));
    for (const k of m.peaks) shell(m, t, kq, k.t, k.x, k.y, Rmax, sOn, bOn);
    return;
  }
  if (m.lambda) {
    const H = m.lambda / m.c / 2;                  // un guscio per ogni inversione: lì l'accelerazione è massima
    m.at(t, q); if (bOn) nearRings(m, t, kq, 0, q[1], 0, 1);
    const last = Math.floor((t - m.wait) / H - 0.5);
    for (let i = last; i >= 0 && last - i < 14; i--) shell(m, t, kq, m.wait + (i + 0.5) * H, 0, 1, Rmax, sOn && last - i < 2, bOn, 0.85, true);
    return;
  }
  if (bOn) for (const g of m.legs) if (g.b && t >= g.t) nearRings(m, t, kq, g.x + g.b * m.c * (t - g.t), 0, 1, 0);
  for (const j of m.jerks) shell(m, t, kq, (j.t0 + j.t1) / 2, 1, 0, Rmax, sOn, bOn);
}

// Velo di luce nel piano: campo di accelerazione. In 3D sul reticolo naturale (istante di emissione, direzione).
const VN = 72, RV = new Float64Array(6 * (VN + 1));
const veilA = (rad, r) => { const g = rad * Math.sqrt(r); return g / (g + 170); };
function veil3(m, t, kq, Rmax) {
  let cur = 0;
  for (let i = 0; i < NS; i++) {
    const j = Q * i, r = m.c * (t - TR[i]), o = cur * 3 * (VN + 1), p = (1 - cur) * 3 * (VN + 1), fd = 1 - sm(0.62 * Rmax, Rmax, r), quiet = !S[j + 4] && !S[j + 5];
    for (let k = 0; k <= VN; k++) {
      const nx = Math.cos(k / VN * TAU), ny = Math.sin(k / VN * TAU);
      if (!quiet) emitted(S, j, nx, ny, 0, Math.max(r, 0.25), kq, m.c, f);   // senza accelerazione niente da calcolare
      RV[o + 3 * k] = S[j] + r * nx; RV[o + 3 * k + 1] = S[j + 1] + r * ny; RV[o + 3 * k + 2] = quiet ? 0 : veilA(Math.hypot(f[6], f[7]), Math.max(r, 0.25)) * fd;
      if (!i || !k) continue;
      const a = o + 3 * k - 3, b = o + 3 * k, c = p + 3 * k - 3, d = p + 3 * k;
      G.veil.add(RV[a], RV[a + 1], 0, RV[b], RV[b + 1], 0, RV[c], RV[c + 1], 0, RV[a + 2], RV[b + 2], RV[c + 2]);
      G.veil.add(RV[b], RV[b + 1], 0, RV[d], RV[d + 1], 0, RV[c], RV[c + 1], 0, RV[b + 2], RV[d + 2], RV[c + 2]);
    }
    cur = 1 - cur;
  }
}
// In 2D lo stesso velo su un'immagine a bassa risoluzione, ingrandita e quindi morbida.
let IM = null;
function veil2(P, m, t, kq, color, k, Rmax) {
  const W = 96, H = 60;
  if (!IM) { const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'); IM = { c, x, d: x.createImageData(W, H) }; }
  const { x0, x1, y0, y1 } = P.cam.bounds(), D = IM.d.data, rgb = [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16));
  for (let j = 0, o = 0; j < H; j++) {
    const y = y1 + (y0 - y1) * (j + 0.5) / H; let g = null;
    for (let i = 0; i < W; i++, o += 4) {
      fieldAt(m, t, x0 + (x1 - x0) * (i + 0.5) / W, y, 0, kq, f, g, 6e-3); g = f.tr;
      const r = Math.max(f[9], 0.25);
      D[o] = rgb[0]; D[o + 1] = rgb[1]; D[o + 2] = rgb[2]; D[o + 3] = 120 * k * veilA(Math.hypot(f[6], f[7]) * f[9] / r, r) * (1 - sm(0.62 * Rmax, Rmax, r));
    }
  }
  IM.x.putImageData(IM.d, 0, 0);
  const [a, b] = P.S(x0, y1), [c, d] = P.S(x1, y0), ctx = P.ctx;
  ctx.save(); ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'; ctx.drawImage(IM.c, a, b, c - a, d - b); ctx.restore();
}

/* ---------------- Disegno ---------------- */

// Nastri su canvas: un tracciato per ogni tratto di uguale intensità, così nei gomiti non si sovrappone niente.
function paint(P, R, val, color, width, alpha, lv = 12) {
  const ctx = P.ctx, s = P.cam.scale, [ox, oy] = P.S(0, 0);
  ctx.save(); ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineJoin = 'round'; ctx.lineCap = 'butt';
  for (let l = 0; l < R.m; l++) {
    const i0 = R.s[l], i1 = l + 1 < R.m ? R.s[l + 1] : R.n;
    let q0 = 0;
    for (let i = i0; i < i1; i++) {
      if (!q0 && i < i1 - 1 && Math.round((val[i] + val[i + 1]) / 2 * lv) === 0) continue;
      let X = ox + R.p[3 * i] * s, Y = oy - R.p[3 * i + 1] * s;
      if (View) [X, Y] = P.S(...View.p(R.p[3 * i], R.p[3 * i + 1], R.p[3 * i + 2]));   // istantanee della vista 3D
      const L = i < i1 - 1 ? Math.round((val[i] + val[i + 1]) / 2 * lv) : q0;
      if (q0 > 0) ctx.lineTo(X, Y);
      if (L !== q0) {
        if (q0 > 0) ctx.stroke();
        q0 = L; if (L > 0) { ctx.globalAlpha = Math.min(1, alpha * L / lv); ctx.beginPath(); ctx.moveTo(X, Y); }
      }
    }
    if (q0 > 0) ctx.stroke();
  }
  ctx.restore();
}
function paintTris(P, T, color, k) {
  const ctx = P.ctx;
  ctx.save(); ctx.fillStyle = color;
  for (let i = 0; i < T.n; i++) {
    ctx.globalAlpha = Math.min(1, T.a[3 * i] * k); ctx.beginPath();
    for (let v = 0; v < 3; v++) { const [a, b] = P.S(T.p[9 * i + 3 * v], T.p[9 * i + 3 * v + 1]); v ? ctx.lineTo(a, b) : ctx.moveTo(a, b); }
    ctx.fill();
  }
  ctx.restore();
}

export const birthPos = (p, tAbs) => { const m = birthMotion(p); m.at(birthTime(m, tAbs), q); return [q[0], q[1]]; };
const fp = {};
export function birthProbe(p, tAbs, x = p.xp, y = p.yp) {
  const m = birthMotion(p);
  fieldAt(m, birthTime(m, tAbs), x, y, 0, KE * p.q, f);
  fp.Ex = f[0]; fp.Ey = f[1]; fp.Bz = f[5] / C0; fp.E = Math.hypot(f[0], f[1]); fp.B = Math.abs(f[5]) / C0; fp.Rad = Math.hypot(f[6], f[7]);
  fp.Sx = f[1] * f[5] / (MU0 * C0); fp.Sy = -f[0] * f[5] / (MU0 * C0); fp.S = Math.hypot(fp.Sx, fp.Sy); fp.r = f[9]; fp.nx = f[10]; fp.ny = f[11];
  return fp;
}

export function drawBirth(St, V, tAbs, p, still, k3, viewR, kit) {
  const { P, M } = St, ctx = P.ctx, m = birthMotion(p), kq = KE * p.q, gl = V && m3.is3dActive();
  if (m.hand && !still) tickHand(St.R.frame);
  const t = birthTime(m, tAbs), Rmax = clamp(viewR * 1.45, 3.4, 18), grow = still ? 1 : St.grow('birth:' + p.birth, 0.7), k = loopFade(m, tAbs) * grow * (V ? k3 : 1);
  View = V; PX = 1 / P.cam.scale; dots.length = 0;
  for (const g in G) G[g].clear();
  history(m, t, Rmax);
  if (p.showE !== false) { eLines(m, t, kq, Rmax, false); if (gl) { eLines(m, t, kq, Rmax, true); veil3(m, t, kq, Rmax); bowls(m, t, kq, Rmax); } }
  if (p.showE !== false) fronts(m, t, Rmax);
  trail(m, t);
  if (p.showB !== false || p.showS !== false) magnetic(m, t, kq, Rmax, p.showS !== false, p.showB !== false);

  const R = M.rampE, hotE = M.dark ? R[4] : R[4], B = M.vec.B;
  if (gl) {
    m3.tris(G.bowl.p, G.bowl.a, G.bowl.n, { color: M.vec.E, alpha: (M.dark ? 0.5 : 0.42) * k, order: 1 });
    m3.tris(G.veil.p, G.veil.a, G.veil.n, { color: M.vec.E, hot: R[4], alpha: (M.dark ? 0.74 : 0.55) * k, order: 1 });
    m3.ribbons(G.front, { color: R[4], widthPx: 1.5, glowPx: 9, glowA: 0.3, alpha: 0.85 * k, order: 3 });
    m3.ribbons(G.trail, { color: M.pos, widthPx: 5, alpha: 0.8 * k, order: 5 });
    m3.ribbons(G.back, { color: R[2], hot: R[3], widthPx: 1.2, alpha: 0.26 * k, order: 2 });
    m3.ribbons(G.ring, { color: B, hot: M.rampB[4], widthPx: 2.3, glowPx: 8, glowA: 0.3, alpha: k, order: 3 });
    m3.ribbons(G.cut, { color: R[3], hot: hotE, widthPx: 2.1, glowPx: 10, glowA: 0.42, alpha: k, order: 4 });
    m3.ribbons(G.sv, { color: M.force, widthPx: 2.4, alpha: 0.95 * k, order: 5 });
    m3.tris(G.tipE.p, G.tipE.a, G.tipE.n, { color: R[3], alpha: k, order: 5 });
    m3.tris(G.tipB.p, G.tipB.a, G.tipB.n, { color: B, alpha: k, order: 5 });
    m3.tris(G.tipS.p, G.tipS.a, G.tipS.n, { color: M.force, alpha: 0.95 * k, order: 6 });
  } else if (V) {
    paint(P, G.cut, G.cut.a, R[3], 2, k); paint(P, G.ring, G.ring.a, B, 2, k);
  } else {
    if (p.showE !== false) {
      veil2(P, m, t, kq, M.vec.E, k * (M.dark ? 1 : 0.85), Rmax);
      paint(P, G.cut, G.cut.a, R[3], 2, k);
      paint(P, G.cut, G.cut.h, R[3], 9, 0.2 * k, 5);
      paint(P, G.cut, G.cut.h, hotE, 2.6, k);
      paint(P, G.front, G.front.a, hotE, 1.5, 0.85 * k);
      paintTris(P, G.tipE, R[3], k);
    }
    const [px, py] = P.S(p.xp, p.yp);
    for (let i = 0; i < dots.length; i += 4) {
      const [a, b] = P.S(dots[i], dots[i + 1]), w = Math.abs(dots[i + 2]);
      if (p.showProbe !== false && Math.hypot(a - px, b - py) < 20) continue;
      kit.symbol(ctx, a, b, 4 + 4 * w, dots[i + 2] > 0, M, Math.min(1, 0.25 + w) * sm(0.03, 0.15, w) * k, 1.6);
    }
    paint(P, G.trail, G.trail.a, M.pos, 5, 0.8 * k);
    paint(P, G.sv, G.sv.a, M.force, 2.4, 0.95 * k);
    paintTris(P, G.tipS, M.force, 0.95 * k);
  }
  const at = (x, y, z = 0) => (V ? P.S(...V.p(x, y, z)) : P.S(x, y));

  // Dove il campo lontano crede ancora che sia la carica: il cerchietto tratteggiato è il centro delle linee vecchie.
  m.at(t, q);
  const cx = q[0], cy = q[1], beta = Math.hypot(q[2], q[3]), [a, b] = at(cx, cy);
  for (let i = 0; i < m.jerks.length; i++) {
    const j = m.jerks[i], g = m.legs[i], x = g.x + g.b * m.c * (t - g.t), gh = k * sm(0.1, 0.24, Math.abs(x - cx)) * (1 - sm(0.7, 0.95, m.c * (t - j.t0) / Math.max(viewR, 1.6)));
    if (t < j.t0 || gh < 0.02) continue;
    const [u, v] = at(x, 0);
    ctx.save(); ctx.strokeStyle = M.text; ctx.globalAlpha = 0.7 * gh; ctx.setLineDash([4, 4]); ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(u, v, 13, 0, TAU); ctx.stroke(); ctx.restore();
  }
  if (m.hand && kit.grab) {                        // il dito può correre più della carica: un filo li unisce
    const [u, v] = at(HAND.goal[0], HAND.goal[1]), d = Math.hypot(u - a, v - b);
    if (d > 18) { ctx.save(); ctx.strokeStyle = M.pos; ctx.globalAlpha = 0.5 * sm(18, 50, d); ctx.setLineDash([3, 5]); ctx.lineWidth = 1.8; ctx.beginPath(); ctx.moveTo(a, b); ctx.lineTo(u, v); ctx.stroke(); ctx.restore(); }
  }
  let lab = chargeLabel(a, b, M, k);
  if (beta > 0.02) {                               // la causa di tutto: v, in unità di c
    const L = (0.18 + 0.9 * beta) * sm(0.02, 0.1, beta), ux = q[2] / beta, uy = q[3] / beta, [u, v] = at(cx + ux * L, cy + uy * L);
    if (!still) {
      if (gl) m3.arrow([cx + ux * 0.1, cy + uy * 0.1, 0], [cx + ux * L, cy + uy * L, 0], { color: M.vec.vel, widthPx: 3.6, tipPx: 13, alpha: k, halo: true });
      else if (Math.hypot(u - a, v - b) > 24) arrowS(ctx, a, b, u, v, M.vec.vel, { width: 3.6, tip: 13, halo: M.bg, alpha: k });
    }
    lab = { ...lab, x: u + (ux < 0 ? -44 : 44), y: v + (V ? 18 : -20), text: `v = ${beta.toFixed(2).replace('.', '{,}')}\\,c` };
  }
  const inView = a > -20 && a < P.cam.w + 20;
  if (inView) {
    ctx.save(); ctx.globalAlpha = k;
    if (m.hand) { ctx.save(); ctx.globalAlpha = (M.dark ? 0.26 : 0.18) * k; ctx.fillStyle = M.pos; ctx.beginPath(); ctx.arc(a, b, kit.grab ? 25 : 21, 0, TAU); ctx.fill(); ctx.restore(); }
    ctx.fillStyle = M.bg; ctx.beginPath(); ctx.arc(a, b, 18, 0, TAU); ctx.fill();   // un respiro attorno: le linee non toccano il bordo
    chargeDisk(ctx, a, b, 15, 1, M, false); ctx.restore();
  }
  if (!still && p.showProbe !== false) probe(St, V, gl, tAbs, p, k, at, kit, lab);
  else if (!still && inView) kit.labels(P, M, [lab]);
}
const chargeLabel = (a, b, M, k) => ({ x: a, y: b + (View ? 36 : -34), text: 'v = 0', color: M.vec.vel, alpha: k, size: 17 });

const PL = 0.6, len = (v, s) => PL * Math.tanh(v / s);
function probe(St, V, gl, tAbs, p, k, at, kit, ch) {
  const { P, M } = St, ctx = P.ctx, x = p.xp, y = p.yp, F = birthProbe(p, tAbs), [ox, oy] = at(x, y);
  const eL = len(F.E, 230) / (F.E || 1), bL = Math.sign(F.Bz) * len(F.B * C0, 230), sL = 0.5 * Math.tanh(F.S / 90) / (F.S || 1);
  const L = [ch];
  const vec = (on, dx, dy, dz, color, text) => {
    const d = Math.hypot(dx, dy, dz);
    if (!on || d < 0.03) return;
    const [u, v] = at(x + dx, y + dy, dz);
    if (gl) m3.arrow([x, y, 0], [x + dx, y + dy, dz], { color, widthPx: 3, tipPx: 11.5, alpha: 0.98 * k, halo: true });
    else arrowS(ctx, ox, oy, u, v, color, { width: 3, tip: 11, halo: M.bg, alpha: k });
    L.push(kit.tipLabel(P, ox, oy, u, v, text, color, k));
  };
  vec(p.showE !== false, F.Ex * eL, F.Ey * eL, 0, M.vec.E, `E = ${tn(F.E, 0)}\\ \\mathrm{V/m}`);
  vec(p.showS !== false, F.Sx * sL, F.Sy * sL, 0, M.force, `S = ${tn(F.S, F.S < 10 ? 1 : 0)}\\ \\mathrm{W/m^2}`);
  const bt = `B = ${F.B < 5e-10 ? 0 : tn(F.B * 1e9, 0)}\\ \\mathrm{nT}`;
  if (p.showB !== false) {
    if (V && Math.abs(bL) > 0.03) vec(true, 0, 0, bL, M.vec.B, bt);
    else L.push({ x: ox, y: oy + 30, text: bt, color: M.vec.B, size: 15, alpha: k });
  }
  if (!V && p.showB !== false && Math.abs(bL) > 0.02) kit.symbol(ctx, ox, oy, 6 + 6 * Math.abs(bL), bL > 0, M, k, 1.9);
  else kit.dot(ctx, ox, oy, M);
  kit.labels(P, M, L);
}

/* ---------------- Gesto e condizione sulla scena ---------------- */

export const handPos = () => { HAND.at(HAND.now, q); return [q[0], q[1]]; };
export function handGoal(x, y) { HAND.goal[0] = clamp(x, -BIRTH_BOX.x, BIRTH_BOX.x); HAND.goal[1] = clamp(y, -BIRTH_BOX.y, BIRTH_BOX.y); }

// Il momento che si sta guardando, dallo stato del moto: quanto è lontano l'ultimo guscio e se la carica si muove.
let reg = null;
const WHY = {
  still: { title: '\\mathrm{Solo\\ campo\\ elettrico}', color: 'E', why: 'v = 0\\quad\\Rightarrow\\quad B = 0' },
  move: { title: '\\mathrm{Nasce\\ il\\ campo\\ magnetico}', color: 'B', why: 'B = \\dfrac{v}{c^2}\\,E\\sin\\theta' },
  wave: { title: "\\mathrm{L'onda\\ si\\ stacca}", color: 'acc', why: 'a \\neq 0\\quad\\Rightarrow\\quad E_a \\propto \\dfrac{a\\sin\\theta}{R}' },
};
export function birthRegime(p, tAbs) {
  const m = birthMotion(p), t = birthTime(m, tAbs), now = performance.now() / 1000;
  m.at(t, q);
  const beta = Math.hypot(q[2], q[3]);
  let last = -1e9;
  if (m.hand) { const k = m.peaks[m.peaks.length - 1]; if (k) last = k.t; } else if (m.lambda) last = t > m.wait ? t : -1e9; else for (const j of m.jerks) if (t >= j.t0) last = Math.max(last, Math.min(t, j.t1));
  const old = reg?.key, key = m.c * (t - last) < 1.35 ? 'wave' : beta > (old === 'move' ? 0.02 : 0.05) ? 'move' : 'still';
  // Un cambio vale solo se dura: niente lampeggi mentre la mano rallenta e riparte.
  if (!reg || reg.p !== p.birth) reg = { key, p: p.birth, cand: key, t0: now };
  else if (key === reg.key) reg.cand = key;
  else if (key !== reg.cand) { reg.cand = key; reg.t0 = now; }
  else if (now - reg.t0 > (key === 'wave' ? 0.05 : 0.3)) reg.key = key;
  return { key: 'birth-' + reg.key, ...WHY[reg.key] };
}

/* ---------------- Formule ---------------- */

export function birthFormulas(p, tAbs) {
  const m = birthMotion(p), t = birthTime(m, tAbs), F = { ...birthProbe(p, tAbs) };
  m.at(t, q);
  const b = Math.hypot(q[2], q[3]);
  return [
    { h: 'Dalla carica al campo' },
    { key: true, tex: `${C('E', '\\vec E')} = \\dfrac{q}{4\\pi\\varepsilon_0}\\left[\\dfrac{(\\hat n-\\vec\\beta)(1-\\beta^2)}{\\kappa^3R^2} + \\dfrac{\\hat n\\times[(\\hat n-\\vec\\beta)\\times\\dot{\\vec\\beta}]}{c\\,\\kappa^3R}\\right]_{rit}` },
    { key: true, tex: `${C('B', '\\vec B')} = \\dfrac{1}{c}\\,\\hat n\\times${C('E', '\\vec E')}` },
    { tex: `${C('vel', 'v')} = ${tn(b, 2)}\\,c\\qquad c\\,(t-t') = R\\qquad \\kappa = 1-\\hat n\\cdot\\vec\\beta` },
    { tex: `${C('B', 'B')} = \\dfrac{${C('vel', 'v')}}{c^2}\\,${C('E', 'E')}\\sin\\theta\\quad\\text{(velocità costante)}` },
    { tex: `${C('E', 'E_a')} \\simeq \\dfrac{q\\,${C('acc', 'a')}\\sin\\theta}{4\\pi\\varepsilon_0\\,c^2R}\\qquad P = \\dfrac{q^2\\,${C('acc', 'a')}^2}{6\\pi\\varepsilon_0c^3}\\quad(v \\ll c)` },
    { h: `Alla sonda (${tn(p.xp, 2).replace('{,}', ',')} m; ${tn(p.yp, 2).replace('{,}', ',')} m)` },
    { tex: `R = ${tn(F.r, 2)}\\ \\mathrm{m}\\qquad t-t' = ${tn(F.r / C0 * 1e9, 1)}\\ \\mathrm{ns}` },
    { tex: `${C('E', 'E')} = ${tn(F.E, 0)}\\ \\mathrm{V/m}\\qquad ${C('E', 'E_a')} = ${tn(F.Rad, 0)}\\ \\mathrm{V/m}` },
    { tex: `${C('B', 'B')} = ${tn(F.B * 1e9, 0)}\\ \\mathrm{nT}\\qquad S = ${tn(F.S, 1)}\\ \\mathrm{W/m^2}` },
  ];
}
export const BIRTH_DERIVE = {
  title: 'Perché la piega è un\'onda',
  steps: [
    { tex: `R = c\\,(t - t_0)`, note: 'La carica, ferma, viene accelerata per un tempo Δt. La notizia è arrivata fino a R; il guscio è spesso c Δt' },
    { tex: `\\dfrac{${CT('E', 'E_a')}}{${CT('E', 'E_r')}} = \\dfrac{v\\,(t-t_0)\\sin\\theta}{c\\,\\Delta t}`, note: 'La linea è continua: nel guscio si sposta di lato di v (t − t₀) sin θ mentre avanza di c Δt' },
    { tex: `\\dfrac{${CT('E', 'E_a')}}{${CT('E', 'E_r')}} = \\dfrac{${CT('acc', 'a')}\\,R\\sin\\theta}{c^2}`, note: 'Con a = v / Δt e t − t₀ = R / c' },
    { tex: `${CT('E', 'E_r')} = \\dfrac{q}{4\\pi\\varepsilon_0R^2}`, note: 'La componente radiale resta quella di Coulomb, per il teorema di Gauss' },
    { tex: `${CT('E', 'E_a')} = \\dfrac{q\\,${CT('acc', 'a')}\\sin\\theta}{4\\pi\\varepsilon_0\\,c^2R}`, note: 'Un R si semplifica: il campo della piega cala come 1/R, quello di Coulomb come 1/R²' },
    { box: `${CT('E', 'E_a')} = \\dfrac{q\\,${CT('acc', 'a')}\\sin\\theta}{4\\pi\\varepsilon_0\\,c^2R}\\qquad ${CT('B', 'B')} = \\dfrac{${CT('E', 'E_a')}}{c}`, note: 'Lontano resta solo la piega: è l\'onda. Vale per v ≪ c' },
  ],
};
