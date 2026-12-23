// Nascita del campo: la carica si muove e il suo campo, linea per linea, lo viene a sapere alla velocità della luce.
// Spaccato: linee di E nel piano del moto (z = 0) e, più tenui, dietro il piano; anelli di B attorno alla direzione del moto.
import { clamp, tn } from '../core/math.js';
import { chargeDisk, tex, arrowS } from '../core/manim.js';
import { C, CT } from '../core/annot.js';
import * as m3 from '../core/manim3d.js';
import { Q, KE, C0, MU0, BIRTH_BOX, HandMotion, motionOf, aberrate, emitted, fieldAt, loopMean } from './emwave-birth-phys.js';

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
const G = { cut: new Ribbon(), back: new Ribbon(8192), ring: new Ribbon(), sv: new Ribbon(256), tipE: new Tris(), tipB: new Tris(), tipS: new Tris(), veil: new Tris(8192), bowl: new Tris(4096), trail: new Ribbon(128), front: new Ribbon(1024), chE: new Ribbon(1024), chB: new Ribbon(1024), tcE: new Tris(), tcB: new Tris() };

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
  for (let i = 0; i < n && NS < S_MAX - 2; i++) put(GR[i]);
  if (n < S_MAX - 2) put(t1);                      // storia troppo lunga: la linea finisce prima, senza salti
}

/* ---------------- Costruzione della scena ---------------- */

// ZM: quanto si è allontanata la vista. Raggi degli anelli, frecce e soglie di luce la seguono: il campo resta leggibile a ogni zoom.
let View = null, PX = 0.005, ZM = 1;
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
      const rad = Math.hypot(f[6], f[7], f[8]) * ZM, hot = osc ? rad / (rad + 130) : rad / (rad + 45 + 25 / r), fade = 1 - sm((osc ? 0.4 : 0.62) * Rmax, Rmax, r);
      const X = S[j] + r * nx, Y = S[j + 1] + r * ny, dep = vf ? 0.5 + 0.5 * sm(-0.32 * Rmax, 0.2 * Rmax, X * vf[0] + Y * vf[1] + r * nz * vf[2]) : 1, a = dep * (0.42 + 0.58 * Math.exp(-r / (0.9 * ZM))) * oldness(m, t, TR[i]) * fade;
      R.pt(X, Y, r * nz, Math.max(a, 0.95 * hot * fade * dep), hot * fade * (0.35 + 0.65 * dep));
      if (!back && i) for (const T0 of TIPS) { const T = T0 * ZM; if (!(pr < T && r >= T)) continue;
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
const bA = cb => clamp(Math.pow(cb / 130, 0.45), 0, 1);

// Anelli attorno alla traiettoria, avanti e indietro: stanno sulle superfici di uguale B (sinθ/d² costante), quindi lontano dalla
// carica si restringono come fa il campo. [scostamento lungo il moto, raggio, peso, frecce]
const NEAR = [[0, 0.24, 1, 2], [0, 0.45, 1, 2], [0, 0.75, 1, 2], [0, 1.15, 1, 2], [0, 1.7, 0.9, 2]];
for (const [x, list] of [[0.3, [0.75, 1.15, 1.7]], [0.6, [1.15, 1.7]], [0.92, [1.7]]]) for (const r0 of list) {
  let lo = 0.55 * r0, hi = r0;                     // (x² + ρ²)^3/2 = r₀² ρ, ramo esterno
  for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2; if ((x * x + m * m) ** 1.5 < r0 * r0 * m) lo = m; else hi = m; }
  for (const d of [1, -1]) NEAR.push([d * x, lo, 0.95, 1]);
}
// Anelli che viaggiano con la carica: l'intensità è il campo vero in quel punto, quindi si accendono solo quando la notizia è arrivata.
function nearRings(m, t, kq, x, y, dx, dy, k = 1) {
  for (const [o1, r1, w, n] of NEAR) {
    const off = o1 * ZM, r = r1 * ZM;
    const cx = x + dx * off, cy = y + dy * off;
    fieldAt(m, t, cx - dy * r, cy + dx * r, 0, kq, f);
    const keep = 1 - sm(6, 40, Math.hypot(f[6], f[7]) * ZM);   // dentro la piega parlano gli anelli del guscio
    ring(cx, cy, dx, dy, r, k * w * keep * bA(Math.abs(f[5]) * ZM * ZM), f[5] < 0 ? -1 : 1, n);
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
    if (side > 0 && bOn && (!eq || !View || g === 90)) ring(x0 + dx * r * c, y0 + dy * r * c, dx, dy, r * Math.abs(s), a * bA(rad * ZM) * (g === 90 ? 1 : 0.62), bz < 0 ? -1 : 1, g === 90 ? 4 : 0, 0.6);
    if (!sOn) continue;
    const l1 = 0.34 * Math.tanh(rad * r / 190) * Math.min(1, rad * r / 60), al = a * sm(0.04, 0.12, l1), L = l1 * ZM;
    if (al < 0.02) continue;
    const b = r + 0.06 * ZM, e = b + L; m.at(tr, q);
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
      const g = Math.hypot(f[6], f[7], f[8]) * Math.sqrt(r * ZM), rim = 1 - Math.abs(nx * vf[0] + ny * vf[1] + nz * vf[2]);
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
  const w = sm(0.1, 0.3, r) * (1 - sm(0.5 * Rmax, 0.9 * Rmax, r)) / (1 + 0.35 * r / ZM);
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
const veilA = (rad, r) => { const g = rad * Math.sqrt(r * ZM); return g / (g + 170); };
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

/* ---------------- Catena E ↔ B ---------------- */
// Maglie alternate di E (nel piano) e di B (in piedi), agganciate l'una all'altra e ferme nello spazio, lungo la direzione in cui
// l'onda è più forte. Ognuna si accende con la circuitazione vera: B che varia dentro la maglia oro, E che varia dentro la viola.
const LINK = { r: 0.33, d: 0.455, x0: 0.7 }, CH = [];
export const hasChain = p => p.birth === 'chain' || (!!p.showChain && (p.birth === 'stop' || p.birth === 'osc'));
function chain(m, t, kq, Rmax) {
  const n = Math.min(26, Math.floor((Math.min(Rmax * 0.72, 3.3 * Math.max(1, ZM)) - LINK.x0) / LINK.d) + 1);
  CH.length = 0;
  for (let side = 1; side > -2; side -= 2) for (let i = 0; i < n; i++) {
    const ux = m.axis ? side : 0, uy = m.axis ? 0 : -side, wx = -uy, wy = ux;
    const kind = i % 2, x = LINK.x0 + i * LINK.d, cx = ux * x, cy = uy * x, v = loopMean(m, t, cx, cy, ux, uy, kind ? 0 : wx, kind ? 0 : wy, kind, LINK.r, kind, kq, f);
    const a = clamp(Math.abs(v) * x / 95, 0, 1) ** 0.75, R = kind ? G.chB : G.chE, T = kind ? G.tcB : G.tcE, sg = Math.sign(v), vf = View?.f;
    const P3 = (c, z) => [cx + LINK.r * (c * ux + (kind ? 0 : z * wx)), cy + LINK.r * (c * uy + (kind ? 0 : z * wy)), kind ? LINK.r * z : 0];
    R.begin();
    for (let j = 0; j <= 48; j++) {
      const c = Math.cos(j / 48 * TAU), z = Math.sin(j / 48 * TAU), q3 = P3(c, z);
      const near = vf ? ((q3[0] - cx) * vf[0] + (q3[1] - cy) * vf[1] + q3[2] * vf[2]) / LINK.r : 1;
      R.pt(q3[0], q3[1], q3[2], (0.16 + 0.84 * a) * (0.55 + 0.45 * sm(-0.7, 0.3, near)), a);
    }
    if (a > 0.06) for (let h = 0; h < 3; h++) {
      const an = (h + 0.25) / 3 * TAU, c = Math.cos(an), z = Math.sin(an), q3 = P3(c, z);
      tip(T, q3[0], q3[1], q3[2], sg * (-z * ux + (kind ? 0 : c * wx)), sg * (-z * uy + (kind ? 0 : c * wy)), kind ? sg * c : 0, 9 + 7 * a, sm(0.06, 0.3, a));
    }
    CH.push(kind, cx, cy, a, sg, ux, uy);
  }
}
function drawChain(P, M, V, gl, k, at, kit) {
  const col = [M.vec.E, M.vec.B], hot = M.dark ? [M.rampE[4], M.rampB[4]] : col;
  [[G.chE, G.tcE], [G.chB, G.tcB]].forEach(([R, T], i) => {
    if (gl) {
      m3.ribbons(R, { color: col[i], hot: hot[i], widthPx: 2.8, glowPx: 12, glowA: M.dark ? 0.42 : 0.26, alpha: k, order: 7 });
      m3.tris(T.p, T.a, T.n, { color: hot[i], alpha: k, order: 8 });
    } else {
      paint(P, R, R.h, col[i], 11, 0.22 * k, 5); paint(P, R, R.a, col[i], 3, k); if (!i) paintTris(P, T, hot[i], k);   // di taglio il verso di B lo dicono ⊙ e ⊗
    }
  });
  for (let i = 0; i < CH.length; i += 7) {
    const kind = CH[i], x = CH[i + 1], y = CH[i + 2], a = CH[i + 3], sg = CH[i + 4], ux = CH[i + 5], uy = CH[i + 6];
    if (!V && kind) for (const e of [1, -1]) {   // in 2D la maglia di B è di taglio: buca il foglio ai due estremi
      const ex = x + e * LINK.r * ux, ey = y + e * LINK.r * uy, [u, v] = P.S(ex, ey);
      kit.symbol(P.ctx, u, v, 5 + 4 * a, sg * e > 0, M, (0.3 + 0.7 * a) * k, 1.8);
    }
    if (a < 0.25) continue;
    const [u, v] = V ? at(x, y, kind ? LINK.r : 0) : at(x, y + (kind ? 0.12 : 0));
    tex(P, u, v - (kind || !V ? 15 : 0), kind ? '\\vec B' : '\\vec E', { size: 18, color: hot[kind], halo: M.bg, alpha: k * sm(0.25, 0.6, a) });
  }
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
  const t = birthTime(m, tAbs), Rmax = clamp(viewR * 1.45, 3.4, 30), grow = still ? 1 : St.grow('birth:' + p.birth, 0.7), k = loopFade(m, tAbs) * grow * (V ? k3 : 1);
  View = V; PX = 1 / P.cam.scale; ZM = clamp(viewR / 4.4, 0.45, 6); dots.length = 0;
  for (const g in G) G[g].clear();
  history(m, t, Rmax);
  if (p.showE !== false) { eLines(m, t, kq, Rmax, false); if (gl) { if (p.birth !== 'chain') eLines(m, t, kq, Rmax, true); veil3(m, t, kq, Rmax); bowls(m, t, kq, Rmax); } }
  if (p.showE !== false) fronts(m, t, Rmax);
  trail(m, t);
  const linked = hasChain(p), only = p.birth === 'chain', dim = linked ? 0.42 : 1;   // con la catena il resto fa da sfondo
  if ((p.showB !== false || p.showS !== false) && !only) magnetic(m, t, kq, Rmax, p.showS !== false && !linked, p.showB !== false);
  if (linked) chain(m, t, kq, Rmax);

  // Su carta niente tinte cupe: E e B nei loro colori pieni e il velo in un oro chiaro, che non si sporca di beige.
  const D = M.dark, R = M.rampE, lineE = D ? R[3] : R[2], hotE = D ? R[4] : R[2], glow = D ? M.vec.E : '#f0a42c', B = M.vec.B, hotB = D ? M.rampB[4] : B;
  if (gl) {
    m3.tris(G.bowl.p, G.bowl.a, G.bowl.n, { color: glow, alpha: (D ? 0.5 : 0.3) * k * dim, order: 1 });
    m3.tris(G.veil.p, G.veil.a, G.veil.n, { color: glow, hot: D ? R[4] : glow, alpha: (D ? 0.74 : 0.6) * k * dim, order: 1 });
    m3.ribbons(G.front, { color: hotE, widthPx: 1.5, glowPx: 9, glowA: 0.3, alpha: 0.85 * k * dim, order: 3 });
    m3.ribbons(G.trail, { color: M.pos, widthPx: 5, alpha: 0.8 * k * dim, order: 5 });
    m3.ribbons(G.back, { color: R[2], hot: R[3], widthPx: 1.2, alpha: 0.26 * k * dim, order: 2 });
    m3.ribbons(G.ring, { color: B, hot: hotB, widthPx: 2.3, glowPx: 8, glowA: 0.3, alpha: k * dim, order: 3 });
    m3.ribbons(G.cut, { color: lineE, hot: hotE, widthPx: 2.1, glowPx: 10, glowA: 0.42, alpha: k * dim, order: 4 });
    m3.ribbons(G.sv, { color: M.force, widthPx: 2.4, alpha: 0.95 * k * dim, order: 5 });
    m3.tris(G.tipE.p, G.tipE.a, G.tipE.n, { color: lineE, alpha: k * dim, order: 5 });
    m3.tris(G.tipB.p, G.tipB.a, G.tipB.n, { color: B, alpha: k * dim, order: 5 });
    m3.tris(G.tipS.p, G.tipS.a, G.tipS.n, { color: M.force, alpha: 0.95 * k * dim, order: 6 });
  } else if (V) {
    paint(P, G.cut, G.cut.a, lineE, 2, k * dim); paint(P, G.ring, G.ring.a, B, 2, k * dim);
  } else {
    if (p.showE !== false) {
      veil2(P, m, t, kq, glow, k * (0.4 + 0.6 * dim) * (M.dark ? 1 : 0.85), Rmax);
      paint(P, G.cut, G.cut.a, lineE, 2, k * dim);
      paint(P, G.cut, G.cut.h, lineE, 9, 0.2 * k * dim, 5);
      paint(P, G.cut, G.cut.h, hotE, 2.6, k * dim);
      paint(P, G.front, G.front.a, hotE, 1.5, 0.85 * k * dim);
      paintTris(P, G.tipE, lineE, k * dim);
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

  if (linked) drawChain(P, M, V, gl, k, at, kit);

  // Dove il campo lontano crede ancora che sia la carica: il cerchietto tratteggiato è il centro delle linee vecchie.
  m.at(t, q);
  const cx = q[0], cy = q[1], beta = Math.hypot(q[2], q[3]), [a, b] = at(cx, cy);
  for (let i = 0; i < m.jerks.length && !m.axis; i++) {   // nella scossa la carica torna dov'era: niente da segnare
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
    const L = ZM * (0.18 + 0.9 * beta) * sm(0.02, 0.1, beta), ux = q[2] / beta, uy = q[3] / beta, [u, v] = at(cx + ux * L, cy + uy * L);
    if (!still) {
      if (gl) m3.arrow([cx + ux * 0.1 * ZM, cy + uy * 0.1 * ZM, 0], [cx + ux * L, cy + uy * L, 0], { color: M.vec.vel, widthPx: 3.6, tipPx: 13, alpha: k, halo: true });
      else if (Math.hypot(u - a, v - b) > 24) arrowS(ctx, a, b, u, v, M.vec.vel, { width: 3.6, tip: 13, halo: M.bg, alpha: k });
    }
    lab = { ...lab, x: u + (ux < 0 ? -44 : 44), y: v + (V ? 18 : -20), text: `v = ${beta.toFixed(2).replace('.', '{,}')}\\,c` };
  }
  const rq = clamp(15 * Math.pow(ZM, -0.45), 8, 16);   // da lontano la carica non deve coprire il campo
  const inView = a > -20 && a < P.cam.w + 20;
  if (inView) {
    ctx.save(); ctx.globalAlpha = k;
    if (m.hand) { ctx.save(); ctx.globalAlpha = (M.dark ? 0.26 : 0.18) * k; ctx.fillStyle = M.pos; ctx.beginPath(); ctx.arc(a, b, kit.grab ? 25 : 21, 0, TAU); ctx.fill(); ctx.restore(); }
    ctx.fillStyle = M.bg; ctx.beginPath(); ctx.arc(a, b, rq + 3, 0, TAU); ctx.fill();   // un respiro attorno: le linee non toccano il bordo
    chargeDisk(ctx, a, b, rq, 1, M, false); ctx.restore();
  }
  if (!still && p.showProbe !== false) probe(St, V, gl, tAbs, p, k, at, kit, lab);
  else if (!still && inView) kit.labels(P, M, [lab]);
}
const chargeLabel = (a, b, M, k) => ({ x: a, y: b + (View ? 36 : -34), text: 'v = 0', color: M.vec.vel, alpha: k, size: 17 });

const PL = 0.6, len = (v, s) => ZM * PL * Math.tanh(v / s);
function probe(St, V, gl, tAbs, p, k, at, kit, ch) {
  const { P, M } = St, ctx = P.ctx, x = p.xp, y = p.yp, F = birthProbe(p, tAbs), [ox, oy] = at(x, y);
  const eL = len(F.E, 230) / (F.E || 1), bL = Math.sign(F.Bz) * len(F.B * C0, 230), sL = ZM * 0.5 * Math.tanh(F.S / 90) / (F.S || 1);
  const L = [ch];
  const vec = (on, dx, dy, dz, color, text) => {
    const d = Math.hypot(dx, dy, dz);
    if (!on || d < 0.03 * ZM) return;
    const [u, v] = at(x + dx, y + dy, dz);
    if (gl) m3.arrow([x, y, 0], [x + dx, y + dy, dz], { color, widthPx: 3, tipPx: 11.5, alpha: 0.98 * k, halo: true });
    else arrowS(ctx, ox, oy, u, v, color, { width: 3, tip: 11, halo: M.bg, alpha: k });
    L.push(kit.tipLabel(P, ox, oy, u, v, text, color, k));
  };
  vec(p.showE !== false, F.Ex * eL, F.Ey * eL, 0, M.vec.E, `E = ${tn(F.E, 0)}\\ \\mathrm{V/m}`);
  vec(p.showS !== false, F.Sx * sL, F.Sy * sL, 0, M.force, `S = ${tn(F.S, F.S < 10 ? 1 : 0)}\\ \\mathrm{W/m^2}`);
  const bt = `B = ${F.B < 5e-10 ? 0 : tn(F.B * 1e9, 0)}\\ \\mathrm{nT}`;
  if (p.showB !== false) {
    if (V && Math.abs(bL) > 0.03 * ZM) vec(true, 0, 0, bL, M.vec.B, bt);
    else L.push({ x: ox, y: oy + 30, text: bt, color: M.vec.B, size: 15, alpha: k });
  }
  if (!V && p.showB !== false && Math.abs(bL) > 0.02 * ZM) kit.symbol(ctx, ox, oy, 6 + 6 * Math.abs(bL) / ZM, bL > 0, M, k, 1.9);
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
  self: { title: "\\mathrm{L'onda\\ va\\ avanti\\ da\\ sola}", color: 'acc', why: '\\vec E\\ \\mathrm{che\\ varia\\ genera}\\ \\vec B,\\quad \\vec B\\ \\mathrm{che\\ varia\\ genera}\\ \\vec E' },
  wave: { title: "\\mathrm{L'onda\\ si\\ stacca}", color: 'acc', why: 'a \\neq 0\\quad\\Rightarrow\\quad E_a \\propto \\dfrac{a\\sin\\theta}{R}' },
};
export function birthRegime(p, tAbs) {
  const m = birthMotion(p), t = birthTime(m, tAbs), now = performance.now() / 1000;
  m.at(t, q);
  const beta = Math.hypot(q[2], q[3]);
  let last = -1e9;
  if (m.hand) { const k = m.peaks[m.peaks.length - 1]; if (k) last = k.t; } else if (m.lambda) last = t > m.wait ? t : -1e9; else for (const j of m.jerks) if (t >= j.t0) last = Math.max(last, Math.min(t, j.t1));
  const old = reg?.key, far = m.c * (t - last), key = p.birth === 'chain' && far > 0.35 && far < 3.8 ? 'self' : far < 1.35 ? 'wave' : beta > (old === 'move' ? 0.02 : 0.05) ? 'move' : 'still';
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
  if (hasChain(p)) return [
    { h: 'La catena E ↔ B nel vuoto' },
    { key: true, tex: `\\oint ${C('E', '\\vec E')}\\cdot d\\vec l = -\\dfrac{d\\Phi_B}{dt}` },
    { key: true, tex: `\\oint ${C('B', '\\vec B')}\\cdot d\\vec l = \\mu_0\\varepsilon_0\\,\\dfrac{d\\Phi_E}{dt}` },
    { tex: `c = \\dfrac{1}{\\sqrt{\\mu_0\\varepsilon_0}}\\qquad ${C('E', 'E')} = c\\,${C('B', 'B')}` },
  ];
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
