// Modello di «Vita delle stelle»: da una massa iniziale M (in masse solari) alla storia completa. Solo relazioni da liceo e primo anno:
//   sequenza principale: L = M^3,5 L☉, R = M^0,8 (M < 1) o M^0,57, durata 10 miliardi di anni · M^−2,5; sempre L = 4πR²σT⁴;
//   dopo: percorso nel diagramma HR per punti (T, L) presi dai modelli stellari, arrotondati; tra un punto e l'altro si interpola nei logaritmi;
//   finali: sotto 8 nana bianca, sotto 25 stella di neutroni, oltre buco nero (soglie approssimate: dipendono dalla composizione).
// La barra del tempo è a capitoli: ogni fase ha una quota di schermo scelta (w), non proporzionale alla durata; `share` dà la quota vera.
export const T_SUN = 5772, R_SUN_KM = 6.957e5, L_SUN_W = 3.828e26, SIGMA = 5.670374e-8, M_CH = 1.4;
export const M_IGN = 0.08, M_GIANT = 0.4, M_NS = 8, M_BH = 25, UNIVERSE = 13.8e9;
export const RS_KM = 2.953;                          // 2GM☉/c²

export const lumMS = M => M ** 3.5;
export const radMS = M => M ** (M < 1 ? 0.8 : 0.57);
export const lifeMS = M => 1e10 * M ** -2.5;
export const tempOf = (L, R) => T_SUN * (L / (R * R)) ** 0.25;
export const lumOf = (R, T) => R * R * (T / T_SUN) ** 4;
export const radOf = (L, T) => Math.sqrt(L) * (T_SUN / T) ** 2;
// Nana bianca: più è pesante, più è piccola; al limite di Chandrasekhar il raggio va a zero (formula di Nauenberg, limite preso a 1,44).
export const radWD = m => 0.0112 * Math.sqrt((1.44 / m) ** (2 / 3) - (m / 1.44) ** (2 / 3));
// Massa che resta: nane bianche dalla relazione osservata tra massa iniziale e finale; le altre sono valori tipici.
export const remnant = M => (M < M_IGN ? { kind: 'bd', m: M } : M < M_GIANT ? { kind: 'wd', m: M * 0.98 } : M < M_NS ? { kind: 'wd', m: Math.min(M * 0.9, 0.394 + 0.109 * M) }
  : M < M_BH ? { kind: 'ns', m: 1.35 + 0.035 * (M - 8) } : { kind: 'bh', m: 0.32 * M });

/* ---------------- Colore ---------------- */

// Colore di un corpo nero (approssimazione usuale della curva di Planck vista dall'occhio), un po' più saturo per distinguere le classi.
export function starRGB(T) {
  const t = Math.min(400, Math.max(10, T / 100)), c = v => Math.min(1, Math.max(0, v / 255));
  const r = t <= 66 ? 255 : 329.7 * (t - 60) ** -0.1332, g = t <= 66 ? 99.47 * Math.log(t) - 161.12 : 288.12 * (t - 60) ** -0.0755, b = t >= 66 ? 255 : t <= 19 ? 0 : 138.52 * Math.log(t - 10) - 305.04;
  // Più saturo del vero, per distinguere le classi a colpo d'occhio (il Sole visto dallo spazio è quasi bianco).
  const q = [c(r), c(g), c(b)], m = Math.max(...q), e = T > 7000 ? [1.7, 1.5, 1] : [1, 1.5, 2.8];
  return q.map((v, i) => (v / m) ** e[i]);
}
export const starHex = T => '#' + starRGB(T).map(v => Math.round(v * 255).toString(16).padStart(2, '0')).join('');

/* ---------------- Vita ---------------- */

// Una fase: key, w (quota della barra), dur (anni), pts [[f, T, L o null, R o null], …] con f da 0 a 1 dentro la fase, e il nucleo:
// grav e pres (frecce, 1 = equilibrio), fuel (H, He… ancora da bruciare), layers (gusci dal centro in fuori), hold (che cosa regge).
function phases(M) {
  const L = lumMS(M), R = radMS(M), T = tempOf(L, R), t = lifeMS(M), rem = remnant(M), out = [];
  const add = (key, w, dur, pts, core) => out.push({ key, w, dur, pts, core });
  if (M < M_IGN) {                                    // nana bruna: si contrae e si raffredda, senza idrogeno acceso
    add('dim', 1, 1e10, [[0, 2900, null, 0.45], [0.18, 2700, null, 0.16], [0.45, 1900, null, 0.11], [1, 900, null, 0.095]], { fuel: 'none', hold: 'deg' });
    return out;
  }
  if (M < M_GIANT) {
    add('ms', 0.72, t, [[0, T * 0.99, L * 0.92], [0.6, T, L], [1, T * 1.12, L * 2.2]], { fuel: 'H', hold: 'gas' });
    const r = radWD(rem.m);
    add('shrink', 0.08, t * 0.05, [[0, T * 1.12, L * 2.2], [0.5, T * 1.7, L * 2], [1, 9000, null, r * 1.1]], { fuel: 'none', hold: 'fall' });
    add('wd', 0.2, 1e10, [[0, 9000, null, r * 1.1], [1, 4200, null, r]], { fuel: 'none', hold: 'deg' });
    return out;
  }
  if (M < M_NS) {
    const r = radWD(rem.m), tip = 2400 * Math.max(1, M / 2) ** 1.1, agb = 5200 * M ** 0.7, Tms = T * 0.93;
    add('ms', 0.42, t, [[0, T * 0.985, L * 0.72], [0.46, T, L], [0.85, T * 0.99, L * 1.6], [1, Tms, L * 2.1]], { fuel: 'H', hold: 'gas' });
    add('rg', 0.18, t * 0.12, [[0, Tms, L * 2.1], [0.22, Math.min(5100, Tms), L * 2.6], [0.55, 4500, Math.max(L * 4, 60)], [1, 3200, Math.max(tip, L * 5)]], { fuel: 'He?', hold: 'fall' });
    add('he', 0.1, t * 0.012, [[0, 3200, Math.max(tip, L * 5)], [0.3, 4800, Math.max(52, L * 2.4)], [1, 4600, Math.max(75, L * 3)]], { fuel: 'He', hold: 'gas' });
    add('agb', 0.1, t * 0.0015, [[0, 4600, Math.max(75, L * 3)], [0.5, 3700, Math.max(700, L * 4)], [1, 2900, Math.max(agb, L * 6)]], { fuel: 'none', hold: 'fall' });
    add('pn', 0.08, 2e4, [[0, 2900, Math.max(agb, L * 6)], [0.45, 14000, Math.max(agb, L * 6)], [0.8, 95000, Math.max(agb, L * 6) * 0.6], [1, 90000, null, r * 1.25]], { fuel: 'none', hold: 'deg' });
    add('wd', 0.12, 9e9, [[0, 90000, null, r * 1.25], [0.25, 32000, null, r * 1.05], [1, 5200, null, r]], { fuel: 'none', hold: 'deg' });
    return out;
  }
  // Oltre 8: supergigante, nucleo a cipolla, poi il crollo.
  const Tsg = M < 28 ? 3650 : 3650 + (M - 28) * 420, Ls = L * 1.9 + 1.5e4;
  add('ms', 0.44, t, [[0, T * 1.02, L * 0.8], [0.45, T, L], [1, T * 0.82, L * 1.7]], { fuel: 'H', hold: 'gas' });
  add('sg', 0.22, t * 0.1, [[0, T * 0.82, L * 1.7], [0.35, 9000, L * 1.8 + 8e3], [0.62, Tsg * 1.12, Ls], [1, Tsg, Ls * 1.15]], { fuel: 'He', hold: 'gas' });
  add('onion', 0.12, 1000, [[0, Tsg, Ls * 1.15], [1, Tsg * 0.97, Ls * 1.25]], { fuel: 'C', hold: 'gas' });
  add('sn', 0.17, 0.3, [[0, Tsg * 0.97, Ls * 1.25], [0.13, Tsg * 0.97, Ls * 1.25], [0.18, 40000, 2.5e9], [0.4, 9000, 2e9], [1, 5000, 1e8]], { fuel: 'none', hold: 'none' });
  if (M < M_BH) add('ns', 0.15, 1e6, [[0, 2e6, null, 12 / R_SUN_KM], [1, 6e5, null, 12 / R_SUN_KM]], { fuel: 'none', hold: 'neu' });
  else add('bh', 0.15, 1e6, null, { fuel: 'none', hold: 'none' });
  return out;
}

// Interpolazione monotòna (Fritsch-Carlson) nei logaritmi: niente rimbalzi oltre i punti dati.
function track(pts) {
  const x = pts.map(p => p[0]), lt = pts.map(p => Math.log10(p[1])), ll = pts.map(p => Math.log10(p[2] ?? lumOf(p[3], p[1])));
  const slopes = y => {
    const d = y.slice(1).map((v, i) => (v - y[i]) / (x[i + 1] - x[i])), m = y.map((_, i) => (i === 0 ? d[0] : i === d.length ? d[i - 1] : d[i - 1] * d[i] <= 0 ? 0 : 2 * d[i - 1] * d[i] / (d[i - 1] + d[i])));
    return m;
  };
  const mt = slopes(lt), ml = slopes(ll);
  return f => {
    let i = 0; while (i < x.length - 2 && f > x[i + 1]) i++;
    const h = x[i + 1] - x[i], u = Math.min(1, Math.max(0, (f - x[i]) / h)), a = 1 - u, h00 = (1 + 2 * u) * a * a, h10 = u * a * a, h01 = u * u * (3 - 2 * u), h11 = -u * u * a;
    const ev = (y, m) => h00 * y[i] + h10 * h * m[i] + h01 * y[i + 1] + h11 * h * m[i + 1];
    return [10 ** ev(lt, mt), 10 ** ev(ll, ml)];
  };
}

const cache = new Map();
export function lifeOf(M) {
  const key = M.toFixed(4);
  let q = cache.get(key);
  if (q) return q;
  const ph = phases(M), W = ph.reduce((a, p) => a + p.w, 0), rem = remnant(M);
  // La durata «vera» arriva alla fine della luce propria: nane bianche, stelle di neutroni e buchi neri restano poi per sempre.
  const live = ph.filter(p => !['wd', 'ns', 'bh'].includes(p.key)), total = live.reduce((a, p) => a + p.dur, 0);
  let u = 0, age = 0;
  for (const p of ph) { p.u0 = u; u += p.w / W; p.u1 = u; p.a0 = age; age += p.dur; p.at = p.pts && track(p.pts); p.share = live.includes(p) ? p.dur / total : 0; }
  q = { M, phases: ph, total, rem };
  if (cache.size > 60) cache.delete(cache.keys().next().value);
  cache.set(key, q);
  return q;
}
// Stato della stella al punto u (0…1) della barra a capitoli.
export function starAt(M, u) {
  const life = lifeOf(M), ph = life.phases; let i = 0;
  while (i < ph.length - 1 && u >= ph[i].u1) i++;
  const p = ph[i], f = Math.min(1, Math.max(0, (u - p.u0) / (p.u1 - p.u0)));
  const [T, L] = p.at ? p.at(f) : [0, 0], R = p.key === 'bh' ? RS_KM * life.rem.m / R_SUN_KM : radOf(L, T);
  return { life, i, key: p.key, p, f, u, age: p.a0 + p.dur * f, T, L, R };
}

// Stato alla stessa età vera (anni), per il confronto; oltre la fine resta l'ultimo stato. dead: anni passati dal finale, o −1.
export function starAtAge(M, a) {
  const ph = lifeOf(M).phases; let i = 0;
  while (i < ph.length - 1 && a >= ph[i + 1].a0) i++;
  const p = ph[i], f = Math.min(1, Math.max(0, (a - p.a0) / p.dur));
  return starAt(M, p.u0 + (p.u1 - p.u0) * Math.min(0.9999, f));
}
export const endAge = M => lifeOf(M).total;

/* ---------------- Equilibrio nel nucleo ---------------- */

// Istanti della supernova (f della fase): il nucleo ha finito di cadere; nasce l'orizzonte.
export const CRASH = 0.165, HORIZON = 0.30;
// Quanto sono lunghe le frecce di gravità e pressione, e com'è fatto il nucleo. Finché c'è combustibile sono uguali.
export function coreAt(S) {
  const { key, f } = S, M = S.life.M, sm = t => { const v = Math.min(1, Math.max(0, t)); return v * v * (3 - 2 * v); };
  switch (key) {
    case 'dim': return { g: 1, p: 0.72 + 0.28 * sm(f / 0.45), size: 1 - 0.35 * sm(f / 0.45), fuel: ['H', 1], burn: 0, who: sm(f / 0.45) > 0.9 ? 'deg' : 'gas' };
    case 'ms': return { g: 1, p: 1, size: 1, fuel: ['H', 1 - f], burn: 1, who: 'gas' };
    case 'shrink': return { g: 1, p: 0.6 + 0.4 * f, size: 1 - 0.55 * sm(f), fuel: ['He', 1], burn: 0, who: 'gas' };
    case 'rg': return { g: 1, p: 0.62 + 0.38 * sm((f - 0.8) / 0.2), size: 1 - 0.45 * sm(f), fuel: ['He', 1], burn: 0, who: 'gas' };
    case 'he': return { g: 1, p: 1, size: 0.6, fuel: ['He', 1 - f], burn: 1, who: 'gas' };
    case 'agb': return { g: 1, p: 0.62 + 0.38 * sm((f - 0.6) / 0.4), size: 0.6 - 0.2 * sm(f), fuel: ['C', 1], burn: 0, who: f > 0.6 ? 'deg' : 'gas' };
    case 'pn': case 'wd': return { g: 1, p: 1, size: 0.4, fuel: [M < M_GIANT ? 'He' : 'C', 1], burn: 0, who: 'deg' };
    case 'sg': return { g: 1, p: 1, size: 0.8 - 0.1 * f, fuel: ['He', 1 - f], burn: 1, who: 'gas' };
    case 'onion': return { g: 1, p: 1, size: 0.7, fuel: ['onion', f], burn: 1, who: 'gas' };
    case 'sn': {
      const ns = S.life.rem.kind === 'ns', fell = f > CRASH;
      if (!ns && f > HORIZON) break;
      return { g: 1, p: ns && fell ? 1 : 1 - sm(f / 0.06) * (ns ? 0.8 : 1), size: 0.7 - 0.52 * sm((f - 0.07) / (CRASH - 0.07)), fuel: [ns && fell ? 'n' : 'Fe', 1], burn: 0, who: ns && fell ? 'neu' : 'none' };
    }
    case 'ns': return { g: 1, p: 1, size: 0.3, fuel: ['n', 1], burn: 0, who: 'neu' };
  }
  return { g: 1, p: 0, size: 0, fuel: ['', 0], burn: 0, who: 'none' };
}
