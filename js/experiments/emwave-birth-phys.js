// Nascita del campo: campi esatti di Liénard–Wiechert di una carica che si muove, e le loro linee.
// La scena è un film al rallentatore: distanze, β = v/c e campi sono quelli veri, solo il tempo scorre più piano (la luce
// percorre cVis metri al secondo di schermo). Unità: metri, secondi di schermo; E in V/m e B in T hanno i valori reali.
export const C0 = 2.99792458e8, MU0 = 4e-7 * Math.PI;
export const KE = 8.9875517923;                 // k·(1 nC) in V·m
export const C_FILM = 0.9, C_HAND = 1.5;        // luce sullo schermo (m/s): casi pronti e carica a mano
export const BETA_MAX = 0.8;                    // la carica a mano non supera 0,8 c
export const BIRTH_BOX = { x: 1.6, y: 0.95 };

// Stato all'emissione: x, y, βx, βy, β̇x, β̇y (1/s). Il moto è sempre nel piano xy.
export const Q = 6;
const q = new Float64Array(Q), TAU = 2 * Math.PI;

/* ---------------- Moti pronti ---------------- */
// Ogni moto: at(t, out), legs = [{ t, x, b }] tratti uniformi (dall'istante t, posizione x a quell'istante, β lungo x),
// jerks = [{ t0, t1, db }] intervalli in cui accelera, T = durata del giro (Infinity se non si ripete), c. grid(t, t0, out) dà gli istanti
// di emissione da campionare, dal più recente: sono fissi nel tempo, così ogni vertice di una linea viaggia liscio a velocità c.
const rampS = u => u * u * (3 - 2 * u), rampI = u => u * u * u * (1 - u / 2);

function linear(c, segs, x0, T, axis = 0) {               // segs: [{ dur, b }], raccordi morbidi [{ dur, to }]
  const S = [], legs = [], jerks = [];
  let t = 0, x = x0, b = segs[0].b;
  for (const g of segs) {
    if (g.to == null) { S.push({ t, x, b0: b, b1: b, dur: g.dur }); legs.push({ t, x, b }); x += b * c * g.dur; }
    else { S.push({ t, x, b0: b, b1: g.to, dur: g.dur }); jerks.push({ t0: t, t1: t + g.dur, db: g.to - b }); x += c * g.dur * (b + g.to) / 2; b = g.to; }
    t += g.dur;
  }
  return {
    c, legs, jerks, T, axis,
    grid(t, tMin, o) {
      let n = 0;
      for (let i = S.length - 1; i >= 0 && n < o.length - 2; i--) {
        const g = S[i], a = i ? g.t : -Infinity, z = Math.min(t, g.t + g.dur);
        if (g.t >= t && i || z <= tMin) continue;
        if (g.b0 !== g.b1) { for (let k = 23; k >= 0; k--) { const u = g.t + g.dur * k / 24; if (u < t && u > tMin) o[n++] = u; } continue; }
        const H = 0.5;
        for (let k = Math.ceil(z / H) - 1; k * H > Math.max(a, tMin) && n < o.length - 2; k--) o[n++] = k * H;
        if (a > tMin && a < t) o[n++] = a;
      }
      return n;
    },
    at(tt, o) {
      let g = S[0];
      for (let i = 1; i < S.length && tt >= S[i].t; i++) g = S[i];
      const d = tt - g.t, db = g.b1 - g.b0;
      o[1 - axis] = o[3 - axis] = o[5 - axis] = 0;
      if (!db || d < 0 || d > g.dur) { const bb = d > g.dur ? g.b1 : g.b0; o[2 + axis] = bb; o[4 + axis] = 0; o[axis] = d > g.dur && db ? g.x + c * g.dur * (g.b0 + g.b1) / 2 + bb * c * (d - g.dur) : g.x + bb * c * d; return o; }
      const u = d / g.dur;
      o[2 + axis] = g.b0 + db * rampS(u); o[4 + axis] = db * 6 * u * (1 - u) / g.dur;
      o[axis] = g.x + c * g.dur * (g.b0 * u + db * rampI(u));
      return o;
    },
  };
}

// Oscillazione lungo y che parte da ferma: l'ampiezza cresce nel primo periodo (y, v e a continue).
function oscill(c, beta, lambda, wait) {
  const w = TAU * c / lambda, A = beta * lambda / TAU, D = TAU / w;
  return {
    c, legs: [{ t: -1e9, x: 0, b: 0 }], jerks: [], T: Infinity, axis: 1, wait, lambda, A,
    grid(t, tMin, o) {
      let n = 0;
      for (let k = Math.ceil((t - wait) / D * 32) - 1; k >= 0 && n < o.length - 2; k--) { const u = wait + D * k / 32; if (u <= tMin) return n; o[n++] = u; }
      for (let k = Math.ceil(Math.min(t, wait) / 0.5) - 1; k * 0.5 > tMin && n < o.length - 2; k--) o[n++] = k * 0.5;
      return n;
    },
    at(tt, o) {
      const d = tt - wait; o.fill(0);
      if (d <= 0) return o;
      const u = Math.min(1, d / D), g = u * u * u * (10 - 15 * u + 6 * u * u), g1 = u < 1 ? 30 * u * u * (1 - u) ** 2 / D : 0, g2 = u < 1 ? 60 * u * (1 - u) * (1 - 2 * u) / (D * D) : 0;
      const s = Math.sin(w * d), k = Math.cos(w * d);
      o[1] = A * g * s; o[3] = A * (g1 * s + g * w * k) / c; o[5] = A * (g2 * s + 2 * g1 * w * k - g * w * w * s) / c;
      return o;
    },
  };
}

// dtA: durata dell'accelerazione in ns veri. Un secondo di schermo vale c_schermo / c₀ secondi veri.
export const nsToVis = (ns, c) => ns * 1e-9 * C0 / c;
export function motionOf(p) {
  const c = C_FILM, b = p.beta, d = nsToVis(p.dtA, c);
  if (p.birth === 'still') return linear(c, [{ dur: 1e9, b: 0 }], 0, Infinity);
  if (p.birth === 'move') { const X = 3.1, T = 2 * X / Math.max(0.05, b * c); return linear(c, [{ dur: 1e9, b }], -X, T); }
  if (p.birth === 'stop') { const w = 2.2; return linear(c, [{ dur: w, b }, { dur: d, to: 0 }, { dur: 1e9, b: 0 }], -b * c * (w + d / 2), w + d + 4.2); }
  if (p.birth === 'chain') {                      // una scossa: va, torna e resta ferma dov'era. Poi l'onda è sola
    return linear(c, [{ dur: 1.2, b: 0 }, { dur: d, to: b }, { dur: 1.6 * d, to: -b }, { dur: d, to: 0 }, { dur: 1e9, b: 0 }], 0, 1.2 + 3.6 * d + 4.4, 1);
  }
  if (p.birth === 'osc') return oscill(c, b, p.lambda, 1.2);
  const run = 1.7 / (b * c);                    // film intero: ferma, parte, moto uniforme, si ferma
  return linear(c, [{ dur: 1.6, b: 0 }, { dur: d, to: b }, { dur: run, b }, { dur: d, to: 0 }, { dur: 1e9, b: 0 }], -0.9, 1.6 + 2 * d + run + 3.6);
}

/* ---------------- Linee di campo esatte ---------------- */
// Una linea è fatta dei punti r(t_r) + c(t − t_r)·n(t_r). Perché sia tangente al campo di Liénard–Wiechert, n deve seguire
// dn/dt_r = γ²[β̇(1 − n·β) − (n − β)(n·β̇)], uguale per ogni t. Se il moto è rettilineo n è la direzione aberrata.
export function aberrate(ux, uy, b, axis, out) {  // u: direzione nel riferimento della carica
  const g = Math.sqrt(1 - b * b), p = axis ? uy : ux, s = axis ? ux : uy, k = 1 / (1 + b * p);
  const P = (p + b) * k, S = s * g * k;
  out[0] = axis ? S : P; out[1] = axis ? P : S;
}
export function turnDir(n, i, bx, by, ax, ay, dt) {  // un passo (punto medio) dell'equazione di n, per la carica a mano
  const g2 = 1 / (1 - bx * bx - by * by), x = n[i], y = n[i + 1], z = n[i + 2];
  let nb = x * bx + y * by, na = x * ax + y * ay, h = g2 * dt / 2;
  const mx = x + h * (ax * (1 - nb) - (x - bx) * na), my = y + h * (ay * (1 - nb) - (y - by) * na), mz = z - h * z * na;
  nb = mx * bx + my * by; na = mx * ax + my * ay; h = g2 * dt;
  const X = x + h * (ax * (1 - nb) - (mx - bx) * na), Y = y + h * (ay * (1 - nb) - (my - by) * na), Z = z - h * mz * na, m = Math.hypot(X, Y, Z);
  n[i] = X / m; n[i + 1] = Y / m; n[i + 2] = Z / m;
}

/* ---------------- Carica a mano ---------------- */
// Storia a passo fisso (1/120 s) con le direzioni di tutte le linee. La carica insegue il dito: la velocità voluta satura sotto
// 0,8 c e la segue con un ritardo di 60 ms, quindi accelerazione finita e continua a tratti.
const HZ = 120, CAP = 2048, TAU_V = 0.06;
export class HandMotion {
  constructor(dirs) { this.dirs = dirs; this.c = C_HAND; this.legs = []; this.jerks = []; this.T = Infinity; this.hand = true; this.reset(); }
  reset() {
    this.n = 1; this.s = new Float64Array(Q * CAP); this.keep = new Uint8Array(CAP); this.keep[0] = 1;
    this.d = new Float32Array(this.dirs.length * CAP); this.d.set(this.dirs); this.cur = Float64Array.from(this.dirs);
    this.st = [0, 0, 0, 0]; this.goal = [0, 0]; this.now = 0; this.since = 0; this.kb = [0, 0]; this.a0 = this.a1 = 0; this.peaks = [];
  }
  // idx assoluto k ↔ istante k / HZ; prima dell'inizio la carica è sempre stata ferma lì.
  advance(dt) {
    this.now += dt;
    const c = this.c, h = 1 / HZ, S = this.st;
    while (this.n * h <= this.now) {
      const wx = 9 * (this.goal[0] - S[0]) / c, wy = 9 * (this.goal[1] - S[1]) / c, m = Math.hypot(wx, wy), g = 1 / Math.sqrt(1 + (m / BETA_MAX) ** 2);
      let ax = (wx * g - S[2]) / TAU_V, ay = (wy * g - S[3]) / TAU_V;
      if (m < 2e-4 && Math.hypot(S[2], S[3]) < 2e-4) { ax = -S[2] / h; ay = -S[3] / h; }
      const pr = Q * ((this.n - 1) % CAP); this.s[pr + 4] = ax; this.s[pr + 5] = ay;
      const bx = S[2] + ax * h / 2, by = S[3] + ay * h / 2;
      for (let i = 0; i < this.cur.length; i += 3) turnDir(this.cur, i, bx, by, ax, ay, h);
      S[0] += bx * c * h; S[1] += by * c * h; S[2] += ax * h; S[3] += ay * h;
      const e = this.n % CAP, j = Q * e;
      this.s[j] = S[0]; this.s[j + 1] = S[1]; this.s[j + 2] = S[2]; this.s[j + 3] = S[3]; this.s[j + 4] = ax; this.s[j + 5] = ay;
      this.d.set(this.cur, this.dirs.length * e);
      const db = Math.hypot(S[2] - this.kb[0], S[3] - this.kb[1]);
      this.keep[e] = db > 0.02 || ++this.since >= 24 || Math.hypot(ax, ay) > 1 && this.since >= 3 ? 1 : 0;
      if (this.keep[e]) { this.since = 0; this.kb[0] = S[2]; this.kb[1] = S[3]; }
      // Strattoni: massimi di |β̇|, ognuno fa partire un guscio (al massimo quattro, distanziati).
      const a2 = Math.hypot(ax, ay), K = this.peaks;
      if (this.a1 > 3 && this.a1 >= this.a0 && this.a1 > a2) {
        const pk = { t: (this.n - 2) * h, m: this.a1, x: this.px / this.a1, y: this.py / this.a1 }, l = K[K.length - 1];
        if (!l || pk.t - l.t > 0.16) K.push(pk); else if (pk.m > l.m) K[K.length - 1] = pk;
        if (K.length > 4) K.shift();
      }
      this.a0 = this.a1; this.a1 = a2; this.px = ax; this.py = ay;
      this.n++;
    }
  }
  at(t, o) {
    const u = Math.min(t, this.now) * HZ, lo = Math.max(0, this.n - CAP + 1), k = Math.max(lo, Math.min(this.n - 1, Math.floor(u)));
    const a = Q * (k % CAP), s = this.s, h = Math.max(0, u - k) / HZ;
    if (u < lo) { o[0] = s[a]; o[1] = s[a + 1]; o[2] = o[3] = o[4] = o[5] = 0; return o; }
    if (k >= this.n - 1) { for (let i = 2; i < 6; i++) o[i] = s[a + i]; o[0] = s[a] + o[2] * this.c * h; o[1] = s[a + 1] + o[3] * this.c * h; return o; }
    const f = u - k, b = Q * ((k + 1) % CAP);
    for (let i = 0; i < 4; i++) o[i] = s[a + i] + (s[b + i] - s[a + i]) * f;
    o[4] = s[a + 4]; o[5] = s[a + 5];              // costante nel passo, come nell'integrazione
    return o;
  }
  grid(t, tMin, o) {
    let n = 0;
    const lo = Math.max(0, this.n - CAP + 1);
    for (let k = this.n - 1; k >= lo && n < o.length - 2; k--) { const u = k / HZ; if (u >= t) continue; if (u <= tMin) return n; if (this.keep[k % CAP]) o[n++] = u; }
    if (!lo) for (let u = -0.5; u > tMin && n < o.length - 2; u -= 0.5) o[n++] = u;
    return n;
  }
  dir(line, t, o) {
    const u = t * HZ, lo = Math.max(0, this.n - CAP + 1), k = Math.max(lo, Math.min(this.n - 1, Math.floor(u))), L = this.dirs.length;
    const a = L * (k % CAP) + 3 * line, b = L * (Math.min(k + 1, this.n - 1) % CAP) + 3 * line, f = clamp01(u - k);
    for (let i = 0; i < 3; i++) o[i] = this.d[a + i] + (this.d[b + i] - this.d[a + i]) * f;
    return o;
  }
}
const clamp01 = x => Math.min(1, Math.max(0, x));

/* ---------------- Campi ---------------- */
// Uscita: Ex Ey Ez · Bz·c0 nel piano (Bx By fuori) · parte di radiazione · ritardo. Vettori in V/m; B moltiplicato per c₀.
export const F = { Ex: 0, Ey: 1, Ez: 2, Bx: 3, By: 4, Bz: 5, Rx: 6, Ry: 7, Rz: 8, R: 9, nx: 10, ny: 11, nz: 12, N: 13 };
// Campo visto a distanza R lungo n dal punto di emissione con stato s (β, β̇): nessuna equazione da risolvere.
export function emitted(s, j, nx, ny, nz, R, kq, c, o) {
  const bx = s[j + 2], by = s[j + 3], ax = s[j + 4], ay = s[j + 5];
  const kap = 1 - nx * bx - ny * by, k3 = kq / (kap * kap * kap), v = k3 * (1 - bx * bx - by * by) / (R * R), r = k3 / (c * R);
  const wx = nx - bx, wy = ny - by, na = nx * ax + ny * ay;
  const rx = r * (wx * na - ax * kap), ry = r * (wy * na - ay * kap), rz = r * nz * na;   // n × ((n − β) × β̇)
  const ex = v * wx + rx, ey = v * wy + ry, ez = v * nz + rz;
  o[0] = ex; o[1] = ey; o[2] = ez;
  o[3] = ny * ez - nz * ey; o[4] = nz * ex - nx * ez; o[5] = nx * ey - ny * ex;
  o[6] = rx; o[7] = ry; o[8] = rz; o[9] = R; o[10] = nx; o[11] = ny; o[12] = nz;
  return o;
}
// Tempo ritardato con Newton: c(t − t_r) = |P − r(t_r)|. Con v < c la soluzione è una sola.
export function retarded(m, t, x, y, z, guess = null, tol = 1e-9) {
  let tr = guess ?? t;
  for (let i = 0; i < 24; i++) {
    m.at(tr, q);
    const dx = x - q[0], dy = y - q[1], R = Math.max(Math.hypot(dx, dy, z), 1e-9), f = m.c * (t - tr) - R;
    const d = f / (m.c * (1 - (dx * q[2] + dy * q[3]) / R));
    tr = Math.min(t, tr + d);
    if (Math.abs(d) < tol) break;
  }
  return tr;
}
export function fieldAt(m, t, x, y, z, kq, o, guess = null, tol = 1e-9) {
  const tr = retarded(m, t, x, y, z, guess, tol);
  m.at(tr, q);
  const dx = x - q[0], dy = y - q[1], R = Math.max(Math.hypot(dx, dy, z), 0.05);
  emitted(q, 0, dx / R, dy / R, z / R, R, kq, m.c, o);
  o.tr = tr;
  return o;
}

/* ---------------- Catena E ↔ B ---------------- */
// Maglia circolare di raggio rho, centro (x, y, 0), nel piano di u (nel piano del moto) e w (nel piano, oppure z): media lungo il giro
// della componente tangente di E (oppure di c₀B), cioè circuitazione / 2πρ. È la circuitazione vera, che le leggi di Maxwell legano
// alla variazione del flusso dell'altro campo attraverso la maglia. kind: 0 = E, 1 = B.
export function loopMean(m, t, x, y, ux, uy, wx, wy, wz, rho, kind, kq, o, N = 20) {
  let sum = 0, g = null;
  for (let i = 0; i < N; i++) {
    const c = Math.cos(i / N * TAU), s = Math.sin(i / N * TAU);
    fieldAt(m, t, x + rho * (c * ux + s * wx), y + rho * (c * uy + s * wy), rho * s * wz, kq, o, g, 1e-6); g = o.tr;
    const k = 3 * kind;
    sum += o[k] * (c * wx - s * ux) + o[k + 1] * (c * wy - s * uy) + o[k + 2] * c * wz;
  }
  return sum / N;
}
