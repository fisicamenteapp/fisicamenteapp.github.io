// Nascita del campo: una carica +q si muove in verticale (asse y) accanto a una carica −q ferma nell'origine. Sovrapposte e ferme
// non danno campo; appena +q si muove, le linee di E si chiudono ad anello e si staccano.
// Campi esatti di Liénard–Wiechert. La scena è un film al rallentatore: distanze, β = v/c e campi sono quelli veri, solo il tempo
// scorre più piano (la luce percorre c metri al secondo di schermo). E in V/m, B in T.
export const C0 = 2.99792458e8, MU0 = 4e-7 * Math.PI;
export const KE = 8.9875517923;                 // k·(1 nC) in V·m
export const C_FILM = 0.9, C_HAND = 1.3;        // luce sullo schermo (m/s): casi pronti e carica a mano
export const BETA_MAX = 0.8, HAND_Y = 0.6;      // a mano la carica non supera 0,8 c e resta entro ±0,6 m

// Stato all'emissione, out = [y, β, β̇ (1/s)].
const q = new Float64Array(3), TAU = 2 * Math.PI;

/* ---------------- Moti ---------------- */
// Ogni moto: at(t, out), c, T = durata del giro (Infinity se non si ripete), b0 = velocità di riferimento, stop = quando si ferma.

const nsToVis = (ns, c) => ns * 1e-9 * C0 / c;   // la durata è in ns veri

// Una scossa: va su, torna giù e resta ferma dov'era. Velocità continua a tratti cubici, spostamento totale nullo.
function shake(c, b, d) {
  const w = 1, K = [[0, d, 0, b], [d, 2.6 * d, b, -b], [2.6 * d, 3.6 * d, -b, 0]], T = w + 3.6 * d + 4.6;
  return {
    c, T, b0: b, stop: w + 3.6 * d, start: w,
    at(tt, o) {
      const s = tt - w; o[0] = o[1] = o[2] = 0;
      if (s <= 0 || s >= 3.6 * d) return o;
      let y = 0;
      for (const [a, z, b0, b1] of K) {
        const D = z - a, db = b1 - b0;
        if (s >= z) { y += c * D * (b0 + b1) / 2; continue; }
        const u = (s - a) / D;
        o[0] = y + c * D * (b0 * u + db * u * u * u * (1 - u / 2)); o[1] = b0 + db * u * u * (3 - 2 * u); o[2] = db * 6 * u * (1 - u) / D;
        break;
      }
      return o;
    },
  };
}

// Oscillazione che parte da ferma: l'ampiezza cresce nel primo periodo (y, v e a continue).
function oscill(c, beta, lambda) {
  const wait = 0.7, w = TAU * c / lambda, A = beta * lambda / TAU, D = TAU / w;
  return {
    c, T: Infinity, b0: beta, stop: Infinity, start: wait, period: D,
    at(tt, o) {
      const d = tt - wait; o[0] = o[1] = o[2] = 0;
      if (d <= 0) return o;
      const u = Math.min(1, d / D), g = u * u * u * (10 - 15 * u + 6 * u * u), g1 = u < 1 ? 30 * u * u * (1 - u) ** 2 / D : 0, g2 = u < 1 ? 60 * u * (1 - u) * (1 - 2 * u) / (D * D) : 0;
      const s = Math.sin(w * d), k = Math.cos(w * d);
      o[0] = A * g * s; o[1] = A * (g1 * s + g * w * k) / c; o[2] = A * (g2 * s + 2 * g1 * w * k - g * w * w * s) / c;
      return o;
    },
  };
}
export const motionOf = p => (p.birth === 'osc' ? oscill(C_FILM, p.beta, p.lambda) : shake(C_FILM, p.beta, nsToVis(p.dtA, C_FILM)));

// Carica a mano: storia a passo fisso (1/120 s). La velocità voluta satura sotto 0,8 c e la carica la segue con 60 ms di ritardo;
// lasciata, torna sopra la carica ferma, come legata da una molla.
const HZ = 120, CAP = 4096, TAU_V = 0.06;
export class HandMotion {
  constructor() { this.c = C_HAND; this.T = Infinity; this.b0 = 0.4; this.hand = true; this.s = new Float64Array(3 * CAP); this.reset(); }
  reset() { this.n = 1; this.s.fill(0, 0, 3); this.y = this.v = this.goal = this.g1 = this.g2 = this.now = 0; this.last = -1e9; this.moved = -1e9; }
  advance(dt) {
    this.now += dt;
    const h = 1 / HZ, s = this.s;
    while (this.n * h <= this.now) {
      // Il dito arriva a scatti: due filtri in cascata (45 ms) rendono continua anche l'accelerazione, quindi lisce le linee.
      this.g1 += (this.goal - this.g1) * h / 0.045; this.g2 += (this.g1 - this.g2) * h / 0.045;
      const w = 9 * (this.g2 - this.y) / this.c; let a = (w / Math.sqrt(1 + (w / BETA_MAX) ** 2) - this.v) / TAU_V;
      if (Math.abs(w) < 2e-4 && Math.abs(this.v) < 2e-4) a = -this.v / h;
      s[3 * ((this.n - 1) % CAP) + 2] = a;
      this.y += (this.v + a * h / 2) * this.c * h; this.v += a * h;
      const j = 3 * (this.n % CAP); s[j] = this.y; s[j + 1] = this.v; s[j + 2] = a;
      if (Math.abs(a) > 1.2) this.last = this.n * h;
      if (Math.abs(this.v) > 0.02) this.moved = this.n * h;
      this.n++;
    }
  }
  at(t, o) {
    const u = Math.min(t, this.now) * HZ, lo = Math.max(0, this.n - CAP + 1), k = Math.max(lo, Math.min(this.n - 1, Math.floor(u))), a = 3 * (k % CAP), s = this.s;
    if (u < lo) { o[0] = s[a]; o[1] = o[2] = 0; return o; }
    if (k >= this.n - 1) { o[0] = s[a] + s[a + 1] * this.c * (u - k) / HZ; o[1] = s[a + 1]; o[2] = s[a + 2]; return o; }
    const f = u - k, b = 3 * ((k + 1) % CAP);
    o[0] = s[a] + (s[b] - s[a]) * f; o[1] = s[a + 1] + (s[b + 1] - s[a + 1]) * f; o[2] = s[a + 2];   // costante nel passo: è la derivata esatta della v interpolata
    return o;
  }
}

/* ---------------- Campi ---------------- */
// Il problema è simmetrico attorno all'asse y: basta il semipiano (ρ, y). Per ρ < 0 vale lo specchio.
// Tempo ritardato con Newton: c(t − t′) = R(t′). Con v < c la soluzione è una sola.
export function retarded(m, t, x, y) {
  let tr = t;
  for (let i = 0; i < 30; i++) {
    m.at(tr, q);
    const dy = y - q[0], R = Math.max(Math.hypot(x, dy), 1e-9), d = (m.c * (t - tr) - R) / (m.c * (1 - dy * q[1] / R));
    tr = Math.min(t, tr + d);
    if (Math.abs(d) < 1e-10) break;
  }
  return tr;
}
// Campo totale nel piano xy: o = [Ex, Ey, c₀Bz, |E_a|]. +q in moto (Liénard–Wiechert) e −q ferma nell'origine (Coulomb).
export function fieldAt(m, t, x, y, kq, o) {
  const tr = retarded(m, t, x, y); m.at(tr, q);
  const dy = y - q[0], R = Math.max(Math.hypot(x, dy), 0.03), nx = x / R, ny = dy / R, b = q[1], a = q[2];
  const kap = 1 - ny * b, k3 = kq / (kap * kap * kap), v = k3 * (1 - b * b) / (R * R), r = k3 / (m.c * R), na = ny * a;
  const rx = r * nx * na, ry = r * ((ny - b) * na - a * kap), ex = v * nx + rx, ey = v * (ny - b) + ry, R0 = Math.max(Math.hypot(x, y), 0.03), s = kq / (R0 * R0 * R0);
  o[0] = ex - s * x; o[1] = ey - s * y; o[2] = nx * ey - ny * ex; o[3] = Math.hypot(rx, ry);
  return o;
}

/* ---------------- Linee di E ---------------- */
// ψ(ρ, y): flusso di E attraverso il disco di raggio ρ alla quota y, diviso 2πkq. Le linee di campo sono le curve ψ = costante.
// Per la carica in moto il flusso dipende solo dall'angolo di emissione μ′ nel suo riferimento: ψ = cosθ − μ′, esatto.
// Si lavora sul reticolo (istante di emissione, μ′): i punti si trovano senza equazioni da risolvere e, con gli istanti fissi nel tempo,
// ogni linea scorre liscia a velocità c.
const NT = 260, NM = 72, TR = new Float64Array(NT), Y0 = new Float64Array(NT), BE = new Float64Array(NT), MU = new Float64Array(NM), PS = new Float64Array(NT * NM);
for (let j = 0; j < NM; j++) MU[j] = -Math.cos((j + 0.5) / NM * Math.PI);
const place = (m, t, tr, y0, b, mu, o) => { const c = (mu + b) / (1 + b * mu), R = m.c * (t - tr); o[0] = R * Math.sqrt(Math.max(0, 1 - c * c)); o[1] = y0 + R * c; return o; };
const pt = [0, 0], nb = new Int32Array(2 * 2 * NT * NM), used = new Int32Array(2 * NT * NM);
let nr = 0;
export function fluxGrid(m, t, Rmax) {
  const st = 0.03 * Math.max(1, Rmax / m.c / (0.03 * (NT - 6)));
  nr = 0;
  const row = tr => { m.at(tr, q); TR[nr] = tr; Y0[nr] = q[0]; BE[nr] = q[1]; for (let j = 0; j < NM; j++) { place(m, t, tr, q[0], q[1], MU[j], pt); PS[nr * NM + j] = pt[1] / (Math.hypot(pt[0], pt[1]) || 1) - MU[j]; } nr++; };
  const near = t - 0.035 / m.c, far = t - Rmax / m.c;
  row(near);
  for (let k = Math.ceil(near / st) - 1; k * st > far && nr < NT; k--) row(k * st);
}
// Curve di livello: fn(punti [ρ, y, …], numero di punti, chiusa, istante medio di emissione). I punti stanno in un buffer riusato.
const OUT = new Float64Array(2 * 4 * NT * NM / 8);
export function fluxLines(m, t, level, fn) {
  const H = nr * NM;                             // spigoli: lungo μ′ → i·NM + j, lungo t′ → H + i·NM + j
  let nu = 0;
  const link = (a, b) => { for (let s = 0; s < 2; s++) { const u = s ? b : a, v = s ? a : b; if (nb[2 * u] < 0 && nb[2 * u + 1] < 0) used[nu++] = u; if (nb[2 * u] < 0) nb[2 * u] = v; else nb[2 * u + 1] = v; } };
  nb.fill(-1, 0, 4 * H);
  for (let i = 0; i < nr - 1; i++) for (let j = 0; j < NM - 1; j++) {
    const o = i * NM + j, a = PS[o] > level, b = PS[o + 1] > level, c = PS[o + NM + 1] > level, d = PS[o + NM] > level;
    if (a === b && b === c && c === d) continue;
    const e0 = o, e1 = H + o + 1, e2 = o + NM, e3 = H + o;
    if (a === c && b === d) { if (((PS[o] + PS[o + 1] + PS[o + NM] + PS[o + NM + 1]) / 4 > level) === a) { link(e0, e1); link(e2, e3); } else { link(e3, e0); link(e1, e2); } continue; }
    let p = -1;
    for (let s = 0; s < 4; s++) { const e = s === 0 ? (a !== b ? e0 : -1) : s === 1 ? (b !== c ? e1 : -1) : s === 2 ? (c !== d ? e2 : -1) : a !== d ? e3 : -1; if (e < 0) continue; if (p < 0) p = e; else link(p, e); }
  }
  const node = (e, k) => {
    let tr, mu, y0, b;
    if (e < H) { const i = (e / NM) | 0, j = e - i * NM, u = (level - PS[e]) / (PS[e + 1] - PS[e]); tr = TR[i]; y0 = Y0[i]; b = BE[i]; mu = MU[j] + (MU[j + 1] - MU[j]) * u; }
    else { const o = e - H, i = (o / NM) | 0, j = o - i * NM, u = (level - PS[o]) / (PS[o + NM] - PS[o]); tr = TR[i] + (TR[i + 1] - TR[i]) * u; m.at(tr, q); y0 = q[0]; b = q[1]; mu = MU[j]; }
    place(m, t, tr, y0, b, mu, pt); OUT[2 * k] = pt[0]; OUT[2 * k + 1] = pt[1];
    return tr;
  };
  for (let pass = 0; pass < 2; pass++) for (let s = 0; s < nu; s++) {
    const e0 = used[s];
    if (nb[2 * e0] === -2 || (!pass && nb[2 * e0 + 1] >= 0)) continue;   // prima le linee aperte, dai loro estremi
    let e = e0, prev = -1, n = 0, sum = 0;
    while (e >= 0 && nb[2 * e] !== -2 && 2 * n < OUT.length - 4) { const a = nb[2 * e], b = nb[2 * e + 1]; sum += node(e, n++); nb[2 * e] = -2; const nx = a !== prev && a >= 0 ? a : b; prev = e; e = nx === prev ? -1 : nx; }
    if (pass) { OUT[2 * n] = OUT[0]; OUT[2 * n + 1] = OUT[1]; n++; }
    if (n > 5) fn(OUT, n, !!pass, sum / (n - pass));
  }
}
