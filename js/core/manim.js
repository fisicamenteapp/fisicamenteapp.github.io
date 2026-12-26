// Kit grafico "alla 3Blue1Brown": palette di Manim per i due temi, piano cartesiano (NumberPlane),
// frecce sottili con punta piena e scritte matematiche in LaTeX classico (font Computer Modern di KaTeX,
// già inclusi offline in vendor/katex) disegnate direttamente sul canvas.
// Pensato per essere esteso a tutti gli esperimenti: per ora lo usa "Cariche e campo elettrico".
import { niceStep } from './math.js';
import { MANIM, rate } from './anim.js';
import { unitView } from './units.js';
import { store } from './store.js';

export const isDark = () => document.documentElement.dataset.theme === 'dark';

// Campi, uguali in tutta l'app (deciso il 2026-12-23): E oro (vec.E, rampE), B viola (vec.B, rampB). Le rampe vanno dal campo debole
// a quello forte; `ramp` (blu-verde) resta al campo gravitazionale.
// Palette: nel tema scuro i colori di Manim su fondo quasi nero; nel tema chiaro le stesse tinte, scurite per la carta.
export function palette(c) {
  if (isDark()) return {
    dark: true, bg: '#0b0b0d', text: '#ece9e0', muted: MANIM.greyB, axis: '#ffffff', plane: MANIM.blueD, planeA: [0.48, 0.13],
    pos: MANIM.red, neg: MANIM.blue, force: MANIM.yellow, fx: MANIM.teal, fy: MANIM.green, field: MANIM.gold, sel: MANIM.blue,
    ramp: [MANIM.blueE, MANIM.blueD, MANIM.blue, MANIM.teal, MANIM.green],
    rampE: ['#4f3314', '#8f5c22', '#C9843B', MANIM.gold, '#FFE2AD'],
    rampB: ['#4a3560', '#7b5a9e', '#a67fc9', '#CAA3E8', '#ead6f8'],
    lineA: 0.9,
    // Vettori del costruttore (chiavi dei colori dell'app) e colori dei corpi.
    vec: { vel: MANIM.blue, acc: MANIM.yellow, weight: MANIM.red, normal: MANIM.green, friction: MANIM.gold, applied: MANIM.pink,
      tension: '#CAA3E8', spring: MANIM.teal, E: MANIM.gold, B: '#CAA3E8' },
    body: { blue: MANIM.blue, red: MANIM.red, green: MANIM.green, yellow: '#E8C11C', wood: MANIM.maroon },
    solid: '#2a2c33', solidEdge: '#c8c8c8', rope: '#dddddd', springC: MANIM.teal,
  };
  return {
    dark: false, bg: c.bg, text: '#23211c', muted: '#6b6658', axis: '#23211c', plane: MANIM.blueE, planeA: [0.28, 0.085],
    pos: '#d9443a', neg: '#1f86ad', force: '#b8860b', fx: '#12876c', fy: '#4b8a2a', field: '#c25e12', sel: '#1f86ad',
    ramp: ['#9fbfd0', '#5a9cc0', '#236b8e', '#12876c', '#3f7f22'],
    rampE: ['#dfc39b', '#cf9452', '#c25e12', '#9c4308', '#752c04'],
    rampB: ['#cbb6e0', '#a583cc', '#7d55b0', '#5f3b91', '#43246e'],
    lineA: 0.9,
    vec: { vel: '#1f86ad', acc: '#b8860b', weight: '#d9443a', normal: '#4b8a2a', friction: '#c25e12', applied: '#b0359e',
      tension: '#7d55b0', spring: '#12876c', E: '#c25e12', B: '#7d55b0' },
    body: { blue: '#2b8fbf', red: '#d9443a', green: '#5c9a35', yellow: '#d4a514', wood: '#a8495e' },
    solid: '#e4ddcc', solidEdge: '#3a372f', rope: '#3a372f', springC: '#12876c',
  };
}

// Colore di una linea di campo in base all'intensità (scala logaritmica tra lo e hi, in N/C).
export function rampColor(M, m, lo = 1e4, hi = 3e6, ramp = M.ramp) {
  const t = Math.min(1, Math.max(0, Math.log(m / lo) / Math.log(hi / lo))) * (ramp.length - 1);
  const i = Math.min(ramp.length - 2, Math.floor(t));
  return mixHex(ramp[i], ramp[i + 1], t - i);
}
export function mixHex(c1, c2, t) {
  const p = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
  const a = p(c1), b = p(c2);
  return '#' + a.map((v, i) => Math.round(v + (b[i] - v) * t).toString(16).padStart(2, '0')).join('');
}

/* ---------------- Piano cartesiano ---------------- */

// Cache per il gradiente radiale della vignettatura del NumberPlane (nessuna allocazione per fotogramma).
let _vigKey = '', _vigGrad = null;

// Griglia del NumberPlane (faded_line_ratio = 4 di ManimGL): linee principali nitide, 4 suddivisioni tenui, vignettatura radiale ai bordi.
// Quadretti del piano accesi o spenti (interruttore «Griglia», ricordato tra una sessione e l'altra). Spenti all'inizio:
// restano assi e numeri. Chiave nuova (gridOn), così il vecchio valore iniziale salvato non riaccende i quadretti.
let grid2d = store.get('gridOn', false);
export const isGrid2d = () => grid2d;
export function setGrid2d(v) { grid2d = !!v; store.set('gridOn', grid2d); }
// Assi, tacche, numeri ed etichette degli assi accesi o spenti (menu «Vista» → «Assi e numeri», ricordato):
// spenti lasciano una scena pulita per lezioni e video; le annotazioni di fisica restano.
let axesOn = store.get('axes', true);
export const isAxesShown = () => axesOn;
export function setAxesShown(v) { axesOn = !!v; store.set('axes', axesOn); }

export function drawPlaneGrid(ctx, cam, M) {
  if (!grid2d) return;
  const step = niceStep(80 / cam.scale), minor = step / 4;
  const { x0, y0, x1, y1 } = cam.bounds();
  ctx.save();
  ctx.strokeStyle = M.plane;
  for (const [s, alpha] of [[minor, M.planeA[1]], [step, M.planeA[0]]]) {
    ctx.globalAlpha = alpha; ctx.lineWidth = s === minor ? 0.85 : 1.3;
    ctx.beginPath();
    for (let x = Math.ceil(x0 / s) * s; x <= x1; x += s) {
      if (s === minor && Math.abs(x / step - Math.round(x / step)) < 1e-6) continue;
      const [a] = cam.toScreen(x, 0); ctx.moveTo(Math.round(a) + .5, 0); ctx.lineTo(Math.round(a) + .5, cam.h);
    }
    for (let y = Math.ceil(y0 / s) * s; y <= y1; y += s) {
      if (s === minor && Math.abs(y / step - Math.round(y / step)) < 1e-6) continue;
      const [, b] = cam.toScreen(0, y); ctx.moveTo(0, Math.round(b) + .5); ctx.lineTo(cam.w, Math.round(b) + .5);
    }
    ctx.stroke();
  }
  // Assi principali dell'origine leggermente più presenti quando passano nella vista.
  const [ox, oy] = cam.toScreen(0, 0);
  ctx.strokeStyle = M.axis; ctx.globalAlpha = M.dark ? 0.16 : 0.12; ctx.lineWidth = 1.4;
  ctx.beginPath();
  if (axesOn && ox >= 0 && ox <= cam.w) { ctx.moveTo(Math.round(ox) + .5, 0); ctx.lineTo(Math.round(ox) + .5, cam.h); }
  if (axesOn && oy >= 0 && oy <= cam.h) { ctx.moveTo(0, Math.round(oy) + .5); ctx.lineTo(cam.w, Math.round(oy) + .5); }
  ctx.stroke();

  // Vignettatura radiale morbida ai bordi del NumberPlane: concentra lo sguardo sulla scena come nei video 3B1B.
  const vk = `${cam.w}|${cam.h}|${M.dark ? 1 : 0}`;
  if (_vigKey !== vk) {
    _vigKey = vk;
    const cx = cam.w * 0.5, cy = cam.h * 0.5, rMax = Math.hypot(cx, cy);
    const g = ctx.createRadialGradient(cx, cy, rMax * 0.52, cx, cy, rMax * 1.04);
    if (M.dark) { g.addColorStop(0, 'rgba(11,11,13,0)'); g.addColorStop(1, 'rgba(11,11,13,0.44)'); }
    else { g.addColorStop(0, 'rgba(246,243,234,0)'); g.addColorStop(1, 'rgba(246,243,234,0.34)'); }
    _vigGrad = g;
  }
  ctx.globalAlpha = 1; ctx.fillStyle = _vigGrad; ctx.fillRect(0, 0, cam.w, cam.h);
  ctx.restore();
}

// Assi con tacche e numeri in Computer Modern. Se l'origine esce dalla vista l'asse resta sul bordo.
// k converte i metri nell'unità mostrata (100 per i centimetri).
export function drawPlaneAxes(P, M, { unit = 'm', k = 1, xLabel = 'x', yLabel = 'y', xEnd = false } = {}) {
  if (!axesOn) return;
  const { ctx, cam } = P;
  if (unit !== '') { const U = unitView(unit); unit = U.name; k *= U.f; }   // unità scelta nel menu Unità
  const pad = cam.padFn?.() ?? { top: 70, right: 20, bottom: 20, left: 20 };
  const L = pad.left + 8, R = cam.w - pad.right - 8, T = pad.top - 6, Bm = cam.h - pad.bottom + 6;
  let [ox, oy] = cam.toScreen(0, 0);
  ox = Math.min(Math.max(ox, L + 30), R - 30);
  // Se in alto a sinistra è visibile il dock dei parametri chiave (#keyParams) e l'asse y vi passerebbe sotto, la punta si ferma subito sotto.
  let Ttop = T;
  if (typeof document !== 'undefined' && document.body.classList.contains('has-kp') && !document.body.classList.contains('insp-params-open') && !document.body.classList.contains('deriving')) {
    const kp = document.getElementById('keyParams');
    if (kp && !kp.classList.contains('hidden')) {
      const kr = kp.getBoundingClientRect();
      if (kr.width > 0 && ox > kr.left - 18 && ox < kr.right + 18 && T < kr.bottom + 12) {
        Ttop = Math.min(Bm - 60, kr.bottom + 12);
      }
    }
  }
  oy = Math.min(Math.max(oy, Ttop + 30), Bm - 20);
  const step = niceStep(80 / cam.scale);
  const dec = Math.max(0, -Math.floor(Math.log10(step * k) + 1e-9));
  const lab = v => { const u = Math.abs(v) < 1e-9 ? 0 : v * k; return (u < 0 ? '−' : '') + Math.abs(u).toFixed(dec).replace('.', ','); };
  ctx.save();
  ctx.strokeStyle = ctx.fillStyle = M.axis; ctx.globalAlpha = M.dark ? 0.86 : 0.76; ctx.lineWidth = 1.65;
  ctx.beginPath(); ctx.moveTo(L, oy); ctx.lineTo(R - 3, oy); ctx.moveTo(ox, Bm); ctx.lineTo(ox, Ttop + 3); ctx.stroke();
  const head = (x, y, dx, dy) => {
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x - dx * 11.5 - dy * 4.6, y - dy * 11.5 + dx * 4.6);
    ctx.lineTo(x - dx * 9.8, y - dy * 9.8);
    ctx.lineTo(x - dx * 11.5 + dy * 4.6, y - dy * 11.5 - dx * 4.6);
    ctx.closePath();
    ctx.fill();
  };
  head(R, oy, 1, 0); head(ox, Ttop, 0, -1);
  const { x0, y0, x1, y1 } = cam.bounds();
  ctx.lineWidth = 1.3; ctx.beginPath();
  const xs = [], ys = [];
  for (let x = Math.ceil(x0 / step) * step; x <= x1; x += step) {
    const [a] = cam.toScreen(x, 0);
    if (a < L + 4 || a > R - 24 || Math.abs(a - ox) < 3) continue;
    ctx.moveTo(a, oy - 5); ctx.lineTo(a, oy + 5); xs.push([a, lab(x)]);
  }
  for (let y = Math.ceil(y0 / step) * step; y <= y1; y += step) {
    const [, b] = cam.toScreen(0, y);
    if (b < Ttop + 22 || b > Bm - 4 || Math.abs(b - oy) < 3) continue;
    ctx.moveTo(ox - 5, b); ctx.lineTo(ox + 5, b); ys.push([b, lab(y)]);
  }
  ctx.stroke();
  ctx.restore();
  for (const [a, t] of xs) tex(P, a, oy + 16, t, { size: 13, color: M.muted, halo: M.bg });
  for (const [b, t] of ys) tex(P, ox - 9, b, t, { size: 13, color: M.muted, align: 'right', halo: M.bg });
  const xTxt = unit !== '' ? `${xLabel}\\ (\\mathrm{${unit}})` : xLabel;
  const yTxt = unit !== '' ? `${yLabel}\\ (\\mathrm{${unit}})` : yLabel;
  // xEnd: nome dell'asse oltre la punta della freccia, dove non passa niente (se lì c'è posto).
  if (xEnd) tex(P, R + 8, oy, xTxt, { size: 16, color: M.text, align: 'left', halo: M.bg });
  else tex(P, R - 4, oy - 15, xTxt, { size: 16, color: M.text, align: 'right', halo: M.bg });
  tex(P, ox + 11, Ttop + 10, yTxt, { size: 16, color: M.text, align: 'left', halo: M.bg });
}

/* ---------------- Curve morbide e frecce ---------------- */

// Traccia un percorso morbido Catmull-Rom → Bézier cubiche su punti schermo [[x, y], ...].
export function smoothPath(ctx, pts) {
  const n = pts.length;
  if (n < 2) return;
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  if (n === 2) { ctx.lineTo(pts[1][0], pts[1][1]); return; }
  for (let i = 0; i < n - 1; i++) {
    const p0 = pts[i > 0 ? i - 1 : i];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2 < n ? i + 2 : i + 1];
    const c1x = p1[0] + (p2[0] - p0[0]) / 6;
    const c1y = p1[1] + (p2[1] - p0[1]) / 6;
    const c2x = p2[0] - (p3[0] - p1[0]) / 6;
    const c2y = p2[1] - (p3[1] - p1[1]) / 6;
    ctx.bezierCurveTo(c1x, c1y, c2x, c2y, p2[0], p2[1]);
  }
}

// Disegna una curva morbida con doppio registro: nel tema scuro alone calibrato, nel tema chiaro tratto netto (+ alone carta opzionale).
export function glowStroke(ctx, pts, color, { width = 2.6, alpha = 1, dark = isDark(), dash = null, halo = null } = {}) {
  if (pts.length < 2 || alpha <= 0.005) return;
  ctx.save();
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  if (dash) ctx.setLineDash(dash);
  if (halo && !dark) {
    smoothPath(ctx, pts);
    ctx.globalAlpha = alpha * 0.72; ctx.strokeStyle = halo; ctx.lineWidth = width + 3.2; ctx.stroke();
  }
  if (dark) {
    smoothPath(ctx, pts);
    ctx.globalAlpha = alpha * 0.2; ctx.strokeStyle = color; ctx.lineWidth = width + 5.5; ctx.stroke();
  }
  smoothPath(ctx, pts);
  ctx.globalAlpha = alpha; ctx.strokeStyle = color; ctx.lineWidth = width; ctx.stroke();
  ctx.restore();
}

// Freccia alla Manim, in px: asta elegante e punta affusolata (StealthTip); grow (0..1) la fa crescere dalla coda.
// Doppio registro: nel tema scuro bagliore calibrato sul colore, nel tema chiaro solo alone carta netto.
export function arrowS(ctx, a, b, c, d, color, { width = 2.8, tip = 14, grow = 1, alpha = 1, halo = null, dash = null, glow = true } = {}) {
  c = a + (c - a) * grow; d = b + (d - b) * grow;
  const len = Math.hypot(c - a, d - b);
  if (len < 1.5) return null;
  const ux = (c - a) / len, uy = (d - b) / len, h = Math.min(tip, len * 0.5), w = h * 0.36;
  const inset = h * 0.14;
  const shaftEnd = [c - ux * (h - inset), d - uy * (h - inset)];
  const tipPath = () => {
    ctx.beginPath();
    ctx.moveTo(c, d);
    ctx.lineTo(c - ux * h - uy * w, d - uy * h + ux * w);
    ctx.lineTo(c - ux * (h - inset), d - uy * (h - inset));
    ctx.lineTo(c - ux * h + uy * w, d - uy * h - ux * w);
    ctx.closePath();
  };
  const dark = isDark();
  ctx.save();
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  if (halo) {
    // Alone del colore di fondo: stacca la freccia dalle linee di campo e dalla griglia.
    ctx.globalAlpha = alpha * (dark ? 0.65 : 0.78); ctx.strokeStyle = halo; ctx.lineWidth = width + 3.8;
    ctx.beginPath(); ctx.moveTo(a, b); ctx.lineTo(...shaftEnd); ctx.stroke();
    tipPath(); ctx.lineWidth = 3.6; ctx.stroke();
  }
  if (dark && glow) {
    // Bagliore calibrato alla 3B1B (solo tema scuro, doppia passata senza shadowBlur).
    ctx.globalAlpha = alpha * 0.2; ctx.strokeStyle = ctx.fillStyle = color; ctx.lineWidth = width + 5.2;
    if (dash) ctx.setLineDash(dash);
    ctx.beginPath(); ctx.moveTo(a, b); ctx.lineTo(...shaftEnd); ctx.stroke();
    ctx.setLineDash([]);
    tipPath(); ctx.lineWidth = 4; ctx.stroke();
  }
  ctx.globalAlpha = alpha; ctx.strokeStyle = ctx.fillStyle = color; ctx.lineWidth = width;
  if (dash) ctx.setLineDash(dash);
  ctx.beginPath(); ctx.moveTo(a, b); ctx.lineTo(...shaftEnd); ctx.stroke();
  ctx.setLineDash([]);
  tipPath(); ctx.fill();
  ctx.restore();
  return { x: c, y: d, ux, uy, len };
}

/* ---------------- Scritte in LaTeX classico ---------------- */

// Un piccolo sottoinsieme di TeX, abbastanza per le etichette e le formule brevi della scena:
//   lettere latine e greche in corsivo matematico, cifre e segni in tondo, _x _{..} pedici, ^x ^{..} apici,
//   \vec X (freccia sopra), \mathrm{..} testo in tondo (unità), \cdot, \  (spazio), i pedici Unicode ₀..₉,
//   \frac{..}{..} frazioni, \sqrt{..} radici, \Delta e le lettere greche comuni.
const GREEK = { alpha: 'α', beta: 'β', gamma: 'γ', theta: 'θ', sigma: 'σ', lambda: 'λ', mu: 'μ', omega: 'ω', varepsilon: 'ε', epsilon: 'ε', pi: 'π', Delta: 'Δ', Sigma: 'Σ', Omega: 'Ω', Phi: 'Φ', phi: 'φ', varphi: 'φ', rho: 'ρ', tau: 'τ', delta: 'δ', eta: 'η', kappa: 'κ', nu: 'ν', xi: 'ξ', zeta: 'ζ', chi: 'χ', psi: 'ψ',
  Gamma: 'Γ', Theta: 'Θ', Lambda: 'Λ', Pi: 'Π', Psi: 'Ψ' };
const SYMB = { sum: ['∑', 1.5], prod: ['∏', 1.5], int: ['∫', 1.5], oint: ['∮', 1.5], iint: ['∬', 1.5], partial: ['∂', 0], nabla: ['∇', 0], cdot: ['·', 3], times: ['×', 3.5], approx: ['≈', 3.5], to: ['→', 3.5], Rightarrow: ['⇒', 3.5], parallel: ['∥', 0], perp: ['⊥', 0], infty: ['∞', 0], pm: ['±', 3],
  le: ['≤', 3.5], ge: ['≥', 3.5], ne: ['≠', 3.5], circ: ['°', 0], prime: ['′', 0], dots: ['…', 1], odot: ['⊙', 0], otimes: ['⊗', 0],
  neq: ['≠', 3.5], leq: ['≤', 3.5], geq: ['≥', 3.5], propto: ['∝', 3.5], equiv: ['≡', 3.5], sim: ['∼', 3.5], mp: ['∓', 3], ll: ['≪', 3.5], gg: ['≫', 3.5],
  Longrightarrow: ['⟹', 3.5], Leftrightarrow: ['⇔', 3.5], rightarrow: ['→', 3.5], leftarrow: ['←', 3.5], cdots: ['⋯', 1], ldots: ['…', 1],
  in: ['∈', 3.5], notin: ['∉', 3.5], subset: ['⊂', 3.5], cup: ['∪', 3], setminus: ['∖', 3], varnothing: ['∅', 0], forall: ['∀', 0], exists: ['∃', 0], lfloor: ['⌊', 0], rfloor: ['⌋', 0] };
// Operatori grandi (∫ ∮ ∑ …): glifi alti del font KaTeX_Size2, come nelle formule in display di KaTeX.
const BIGOP = new Set(['sum', 'prod', 'int', 'oint', 'iint']);
export const BIG = { k: 0.8, dy: -0.1, gap: 0.2 };
// Comandi solo tipografici, che sulla scena non cambiano nulla.
const NOOP = new Set(['big', 'Big', 'bigg', 'Bigg', 'displaystyle', 'textstyle', 'limits', 'nolimits']);
// Funzioni in tondo con un po' di spazio attorno (\sin\alpha, \cos\theta).
const FUNCS = new Set(['sin', 'cos', 'tan', 'ln', 'log', 'exp', 'max', 'min', 'arcsin', 'arccos', 'arctan', 'lim', 'sinh', 'cosh', 'tanh', 'det']);
const SUBS = '₀₁₂₃₄₅₆₇₈₉';

// Albero dei nodi: { t: 'ch', s, font, pad, op, vec } · { t: 'sub' | 'sup', body } · { t: 'frac', num, den } · { t: 'sqrt', body }
//   · { t: 'color', c, body } per \color{#hex}{..} (una parte della formula in un altro colore).
function parse(src) {
  src = src.replace(/[₀-₉]+/g, m => '_{' + [...m].map(c => SUBS.indexOf(c)).join('') + '}').replace(/'/g, '′');
  // Il trattino diventa il segno meno, tranne dentro gli argomenti di \color (#hex senza trattini, ma per sicurezza).
  src = src.replace(/(\\color\{[^}]*\})|-/g, (m, col) => col ?? '−');
  return parseList(src);
}
function parseList(src) {
  const out = [];
  let i = 0;
  const group = () => {
    while (src[i] === ' ') i++;   // come in TeX, gli spazi prima dell'argomento non contano
    if (src[i] === '{') { let depth = 1, j = i + 1; while (j < src.length && depth) { if (src[j] === '{') depth++; else if (src[j] === '}') depth--; j++; } const g = src.slice(i + 1, j - 1); i = j; return g; }
    if (src[i] === '\\') { const m = /^\\[a-zA-Z]+/.exec(src.slice(i)); if (m) { i += m[0].length; return m[0]; } }
    return src[i++] ?? '';
  };
  while (i < src.length) {
    const ch = src[i];
    if (ch === '_' || ch === '^') { i++; out.push({ t: ch === '_' ? 'sub' : 'sup', body: parseList(group()) }); continue; }
    if (ch === '\\') {
      const m = /^\\([a-zA-Z]+|.)/.exec(src.slice(i)); i += m[0].length;
      const cmd = m[1];
      if (cmd === 'vec') { const g = parseList(group()); if (g[0]?.t === 'ch') g[0].vec = true; out.push(...g); }
      else if (cmd === 'color' || cmd === 'textcolor') { const c = group(), body = parseList(group()); out.push({ t: 'color', c, body }); }
      else if (FUNCS.has(cmd)) out.push({ t: 'ch', s: cmd, font: 'main', pad: 2.5 });
      else if (cmd === 'frac' || cmd === 'dfrac' || cmd === 'tfrac') { const num = parseList(group()), den = parseList(group()); out.push({ t: 'frac', num, den }); }
      else if (cmd === 'sqrt') out.push({ t: 'sqrt', body: parseList(group()) });
      else if (cmd === 'mathrm' || cmd === 'text') {
        // Testo in tondo: le parole restano intere (con i loro spazi); se contiene apici o pedici (m/s^2, h₀) conserva gli spazi.
        // In \mathrm lo spazio dopo un comando ne chiude solo il nome, come in TeX: «N·m» e «μC», non «N· m» e «μ C».
        let g = group();
        if (cmd === 'mathrm') g = g.replace(/(\\(?:cdot|[a-z]*mu|Omega)) +/g, '$1{}');
        if (/[\^_\\]/.test(g)) out.push(...roman(parseList(g.replace(/\\ | /g, '\\ '))));
        // Apice dentro una frase («y e y′ compaiono»): il glifo pieno di KaTeX va scritto come esponente.
        else g.split('′').forEach((s, k) => {
          if (k) out.push({ t: 'sup', body: [{ t: 'ch', s: '′', font: 'main' }] });
          if (s || !g) out.push({ t: 'ch', s, font: 'main' });
        });
      }
      else if (cmd === 'mathbb') out.push({ t: 'ch', s: group(), font: 'bb' });   // ℕ ℤ ℚ ℝ
      else if (cmd === 'left' || cmd === 'right' || NOOP.has(cmd)) { /* \left( \right): basta la parentesi */ }
      else if (cmd === 'hat' || cmd === 'bar' || cmd === 'dot' || cmd === 'tilde') {
        // Accento sopra la lettera con il carattere combinante Unicode (x̂, x̄, ẋ, x̃).
        const g = parseList(group()), acc = { hat: '\u0302', bar: '\u0304', dot: '\u0307', tilde: '\u0303' }[cmd];
        if (g[0]?.t === 'ch') g[0].s += acc;
        out.push(...g);
      }
      else if (cmd === 'not') {
        // \not\parallel → ∦: barra combinante sul simbolo che segue.
        const g = parseList(group());
        if (g[0]?.t === 'ch') g[0].s += '\u0338';
        out.push(...g);
      }
      else if (cmd === 'circ' && out.length) out.push({ t: 'ch', s: '∘', font: 'main', pad: 3, op: true });   // g∘f: composizione; da solo in un esponente è il grado
      else if (SYMB[cmd]) out.push({ t: 'ch', s: SYMB[cmd][0], font: BIGOP.has(cmd) ? 'big' : 'main', pad: SYMB[cmd][1], op: SYMB[cmd][1] > 0 });
      else if (cmd === ' ' || cmd === ',' || cmd === ';' || cmd === 'quad' || cmd === 'qquad') out.push({ t: 'ch', s: cmd === 'qquad' ? '      ' : cmd === 'quad' ? '   ' : ' ', font: 'main' });
      else if (GREEK[cmd]) out.push({ t: 'ch', s: GREEK[cmd], font: /^[A-Z]/.test(cmd) ? 'main' : 'math' });
      else out.push({ t: 'ch', s: cmd, font: 'main' });
      continue;
    }
    i++;
    if (ch === '{' || ch === '}' || ch === ' ') continue;   // spazi: solo con \\  (come in TeX)
    if (ch === '′') { out.push({ t: 'sup', body: [{ t: 'ch', s: '′', font: 'main' }] }); continue; }   // apice, come \prime in TeX
    if (/[A-Za-zα-ω]/.test(ch)) out.push({ t: 'ch', s: ch, font: 'math' });
    else if (/[=+−<>≈]/.test(ch)) {
      // Segno unario (all'inizio o dopo un altro segno: "−2,0", "= −2,0") senza spazi attorno.
      const prev = out[out.length - 1], unary = /[+−]/.test(ch) && (!prev || prev.op || prev.s === '(');
      out.push({ t: 'ch', s: ch, font: 'main', pad: unary ? 0 : 3.5, op: true });
    }
    else out.push({ t: 'ch', s: ch, font: 'main' });
  }
  return out;
}

// Tutti i caratteri di un sottoalbero in tondo (per \mathrm con apici: m/s^2).
function roman(nodes) {
  for (const n of nodes) {
    if (n.t === 'ch') n.font = 'main';
    for (const k of ['body', 'num', 'den']) if (n[k]) roman(n[k]);
  }
  return nodes;
}

// Impaginazione: un elenco di operazioni di disegno relative alla linea di mezzo (y = 0), con larghezza e ingombro verticale.
function box(ctx, nodes, size) {
  const ops = [];
  let x = 0, top = -size * 0.5, bot = size * 0.5, lastBase = null;
  const fontOf = (font, sz) => font === 'bb' ? `${sz}px KaTeX_AMS, KaTeX_Main, serif` : font === 'big' ? `${sz * BIG.k}px KaTeX_Size2, KaTeX_Main, "Times New Roman", serif`
    : `${font === 'math' ? 'italic ' : ''}${sz}px ${font === 'math' ? 'KaTeX_Math' : 'KaTeX_Main'}, "Times New Roman", serif`;
  const place = (B, dx, dy) => { for (const o of B.ops) ops.push({ ...o, x: o.x + dx, y: o.y + dy, ...(o.x2 != null ? { x2: o.x2 + dx, y2: o.y2 + dy } : {}), ...(o.pts ? { pts: o.pts.map(([a, b]) => [a + dx, b + dy]) } : {}) }); top = Math.min(top, B.top + dy); bot = Math.max(bot, B.bot + dy); };
  for (let k = 0; k < nodes.length; k++) {
    const n = nodes[k];
    if (n.t === 'ch') {
      const font = fontOf(n.font, size);
      ctx.font = font;
      const pd = (n.pad ?? 0) * size / 16;   // spazi attorno ai segni, proporzionali al corpo del testo
      x += pd;
      // Gli integrali del font grande sono inclinati: la loro coda sporge oltre la larghezza misurata.
      const w = ctx.measureText(n.s).width + (n.font === 'big' && /[∫∮∬]/.test(n.s) ? size * BIG.gap : 0);
      const big = n.font === 'big', h = big ? size * 0.92 : size * 0.5;
      ops.push({ k: 'text', s: n.s, font, x, y: big ? size * BIG.dy : 0, w, vec: n.vec, size });
      if (n.vec) top = Math.min(top, -size * 0.78);
      if (big) { top = Math.min(top, -h); bot = Math.max(bot, h); }
      lastBase = { x, w, top: -h, bot: h };
      x += w + pd + (n.font === 'math' ? size * 0.04 : 0);
    } else if (n.t === 'sub' || n.t === 'sup') {
      const B = box(ctx, n.body, size * 0.7);
      const base = lastBase ?? { top: -size * 0.5, bot: size * 0.5 };
      // Pedice e apice sullo stesso simbolo: l'apice riparte da dove inizia il pedice.
      const prev = nodes[k - 1], stacked = prev && (prev.t === 'sub' || prev.t === 'sup') && prev.t !== n.t;
      const x0 = stacked ? lastBase.scriptX : x;
      const dy = n.t === 'sub' ? Math.max(size * 0.22, base.bot - size * 0.3) : Math.min(-size * 0.38, base.top + size * 0.1);
      place(B, x0, dy);
      if (!stacked && lastBase) lastBase.scriptX = x0;
      x = Math.max(x, x0 + B.w);
    } else if (n.t === 'frac') {
      // Numeratore e denominatore quasi a grandezza piena (come \dfrac) e staccati dalla riga più dell'alone (2 px).
      const fs = size * 0.92, N = box(ctx, n.num, fs), D = box(ctx, n.den, fs), w = Math.max(N.w, D.w) + size * 0.3, gap = Math.max(4, size * 0.24);
      x += size * 0.12;
      const axis = -size * 0.04;
      place(N, x + (w - N.w) / 2, axis - gap - N.bot);
      place(D, x + (w - D.w) / 2, axis + gap - D.top);
      ops.push({ k: 'rule', x, y: axis, x2: x + w, y2: axis, lw: Math.max(1, size * 0.06) });
      lastBase = { x, w, top: axis - gap - N.bot + N.top, bot: axis + gap - D.top + D.bot };
      x += w + size * 0.12;
    } else if (n.t === 'color') {
      const B = box(ctx, n.body, size);
      for (const o of B.ops) o.col ??= n.c;
      place(B, x, 0);
      lastBase = { x, w: B.w, top: B.top, bot: B.bot };
      x += B.w;
    } else if (n.t === 'sqrt') {
      const B = box(ctx, n.body, size), t = B.top - size * 0.14, b = B.bot + size * 0.06, rw = size * 0.55;
      ops.push({ k: 'path', x: 0, y: 0, lw: Math.max(1, size * 0.06), pts: [[x, (t + b) / 2 + size * 0.05], [x + rw * 0.25, (t + b) / 2 - size * 0.02], [x + rw * 0.55, b], [x + rw, t], [x + rw + B.w + size * 0.08, t]] });
      place(B, x + rw + size * 0.04, 0);
      top = Math.min(top, t - 2);
      lastBase = { x, w: rw + B.w, top: t, bot: b };
      x += rw + B.w + size * 0.14;
    }
  }
  return { ops, w: x, top, bot };
}

// Tutte le scritte della scena sono ingrandite di SCENE_TEXT rispetto al corpo richiesto: nei video di
// 3Blue1Brown le scritte sono grandi rispetto al quadro. Un solo numero da ritoccare per tutta l'app.
export const SCENE_TEXT = 1.2;
const cache = new Map();
function layout(ctx, src, size) {
  size = Math.round(size * SCENE_TEXT * 2) / 2;
  const key = src + '|' + size;
  let L = cache.get(key);
  if (L) return L;
  L = box(ctx, parse(src), size);
  if (cache.size > 600) {
    for (const k of cache.keys()) {
      cache.delete(k);
      if (cache.size <= 450) break;
    }
  }
  cache.set(key, L);
  return L;
}

// Scritta TeX in coordinate schermo (a, b), centrata in verticale. halo: colore dell'alone (di solito il fondo).
export function tex(P, a, b, src, { size = 16, color = '#fff', align = 'center', halo = null, alpha = 1 } = {}) {
  const ctx = P.ctx, L = layout(ctx, src, size);
  const x0 = align === 'center' ? a - L.w / 2 : align === 'right' ? a - L.w : a;
  ctx.save();
  ctx.globalAlpha = alpha; ctx.textBaseline = 'middle'; ctx.textAlign = 'left'; ctx.lineJoin = ctx.lineCap = 'round';
  // Prima tutti gli aloni, poi le scritte; le righe (frazioni, radici) per ultime, così nessun alone le copre.
  const ordered = [...L.ops.filter(o => o.k === 'text'), ...L.ops.filter(o => o.k !== 'text')];
  for (const pass of halo ? ['halo', 'fill'] : ['fill'])
    for (const o of ordered) drawTexOp(ctx, o, x0, b, o.col ?? color, pass === 'halo' ? halo : null);
  ctx.restore();
  return L.w;
}

// Una sola operazione dell'impaginazione (glifo, riga di frazione, radice) con l'origine in (x0, b).
// halo: colore dell'alone (passata dell'alone) oppure null (passata del colore).
// outline: se true disegna solo il contorno del glifo (per l'animazione Write / DrawBorderThenFill di Manim).
export function drawTexOp(ctx, o, x0, b, c, halo = null, outline = false) {
  const isHalo = !!halo, x = x0 + o.x, y = b + o.y;
  ctx.strokeStyle = isHalo ? halo : c; ctx.fillStyle = c;
  if (o.k === 'text') {
    ctx.font = o.font;
    if (isHalo) { ctx.lineWidth = 4; ctx.strokeText(o.s, x, y); }
    else if (outline) { ctx.lineWidth = Math.max(0.9, o.size * 0.055); ctx.strokeText(o.s, x, y); }
    else ctx.fillText(o.s, x, y);
    if (o.vec) {
      // Freccetta sopra la lettera, spostata a destra come nel corsivo.
      const sz = o.size, top = y - sz * 0.62, l = x + o.w * 0.18, r = x + o.w * 1.02;
      ctx.lineWidth = Math.max(1, sz * 0.07) + (isHalo ? 3 : 0);
      ctx.beginPath(); ctx.moveTo(l, top); ctx.lineTo(r, top); ctx.moveTo(r - sz * 0.18, top - sz * 0.1); ctx.lineTo(r, top); ctx.lineTo(r - sz * 0.18, top + sz * 0.1); ctx.stroke();
    }
  } else if (o.k === 'rule') {
    ctx.lineWidth = o.lw + (isHalo ? 3 : 0);
    ctx.beginPath(); ctx.moveTo(x0 + o.x, b + o.y); ctx.lineTo(x0 + o.x2, b + o.y2); ctx.stroke();
  } else if (o.k === 'path') {
    ctx.lineWidth = o.lw + (isHalo ? 3 : 0);
    ctx.beginPath(); o.pts.forEach(([px, py], i) => (i ? ctx.lineTo(x0 + px, b + py) : ctx.moveTo(x0 + px, b + py))); ctx.stroke();
  }
}
// Impaginazione già calcolata (in cache) di una scritta: { ops, w, top, bot }. Non va modificata.
export const texLayout = (P, src, size = 16) => layout(P.ctx, src, size);

// Larghezza in px di una scritta tex(); texBox dà anche l'ingombro verticale (top < 0 < bot, rispetto al centro).
export const texWidth = (P, src, size = 16) => layout(P.ctx, src, size).w;
export const texBox = (P, src, size = 16) => { const L = layout(P.ctx, src, size); return { w: L.w, top: L.top, bot: L.bot }; };

// Numero in notazione scientifica per tex(): 452000 → "4,52\cdot10^{5}".
export function sciTeX(v, d = 2) {
  if (v === 0 || !Number.isFinite(v)) return '0';
  const e = Math.floor(Math.log10(Math.abs(v)));
  const f = (x, n) => (x < 0 ? '−' : '') + Math.abs(x).toFixed(n).replace('.', ',');
  if (e >= -2 && e <= 3) return f(v, Math.max(0, d - Math.max(0, e)));
  return `${f(v / 10 ** e, d)}\\cdot10^{${e}}`;
}

// I font di KaTeX vanno caricati prima di disegnare sul canvas (altrimenti si vede il serif di sistema).
export const fontsReady = (document.fonts?.load
  ? Promise.all([document.fonts.load('italic 16px KaTeX_Math'), document.fonts.load('16px KaTeX_Main'), document.fonts.load('16px KaTeX_Size2'), document.fonts.load('16px KaTeX_AMS')]).catch(() => {})
  : Promise.resolve());

fontsReady.then(() => cache.clear());   // le misure prese col font di riserva non valgono più

/* ---------------- Linee di campo ---------------- */

// Linee colorate in base all'intensità, con la punta del verso a metà. mag(x, y) dà |E| in N/C; lo/hi la scala
// dei colori; alpha la dissolvenza d'ingresso; progress(i) ∈ [0, 1] (facoltativo) traccia solo una parte di ogni linea.
// flow = { t, k } (facoltativo): impulsi luminosi a cometa che scorrono lungo le linee nel verso del campo, più
// rapidi dove il campo è intenso; t è l'orologio in secondi, k ∈ [0, 1] la loro presenza (0 = spenti).
export function drawFieldLinesM(P, lines, M, { mag, progress = () => 1, lo, hi, width = 1.8, alpha = 1, ramp = M.rampE, flow = null, smooth = false } = {}) {
  const ctx = P.ctx;
  if (alpha <= 0) return;
  const flowOn = flow && flow.k > 0.004;
  ctx.save();
  ctx.lineCap = ctx.lineJoin = 'round'; ctx.lineWidth = width; ctx.globalAlpha = M.lineA * alpha * (flowOn ? 1 - 0.3 * flow.k : 1);
  lines.forEach((L, i) => {
    const f = progress(i);
    if (f <= 0 || L.pts.length < 2) return;
    L.mags ??= L.pts.map((pt, k) => (k % 3 ? 0 : mag(pt[0], pt[1])));
    L.acc ??= cumulateLen(L.pts);
    const pts = f < 1 ? partialLine(L.pts, f, L.acc) : L.pts, N = pts.length;
    const scr = smooth ? pts.map(pt => P.S(pt[0], pt[1])) : null;
    for (let k = 0; k < N - 1; k += 3) {
      ctx.strokeStyle = rampColor(M, L.mags[k] || lo, lo, hi, ramp);
      ctx.beginPath();
      const jEnd = Math.min(k + 3, N - 1);
      if (smooth) {
        ctx.moveTo(scr[k][0], scr[k][1]);
        for (let j = k; j < jEnd; j++) {
          const p0 = scr[j > 0 ? j - 1 : j], p1 = scr[j], p2 = scr[j + 1], p3 = scr[j + 2 < N ? j + 2 : j + 1];
          ctx.bezierCurveTo(p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6, p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6, p2[0], p2[1]);
        }
      } else {
        for (let j = k; j <= jEnd; j++) { const [a, b] = P.S(pts[j][0], pts[j][1]); j === k ? ctx.moveTo(a, b) : ctx.lineTo(a, b); }
      }
      ctx.stroke();
    }
    // La punta del verso a metà linea compare (crescendo) quando il tratto l'ha superata.
    const m = Math.floor(L.pts.length / 2), hs = Math.min(1, Math.max(0, (f - 0.5) / 0.15));
    if (hs > 0 && m > 0) {
      const p0 = P.S(...L.pts[m - 1]), p1 = P.S(...L.pts[m]);
      let dx = (p1[0] - p0[0]) * L.dir, dy = (p1[1] - p0[1]) * L.dir;
      const d = Math.hypot(dx, dy);
      if (d > 1e-6) {
        dx /= d; dy /= d;
        const g = hs * hs * (3 - 2 * hs), h = 9 * g, w = 4.2 * g;
        ctx.fillStyle = rampColor(M, L.mags[m - (m % 3)] || lo, lo, hi, ramp);
        ctx.beginPath(); ctx.moveTo(p1[0] + dx * h / 2, p1[1] + dy * h / 2);
        ctx.lineTo(p1[0] - dx * h / 2 - dy * w, p1[1] - dy * h / 2 + dx * w); ctx.lineTo(p1[0] - dx * h / 2 + dy * w, p1[1] - dy * h / 2 - dx * w);
        ctx.closePath(); ctx.fill();
      }
    }
    if (flowOn) drawFlow2D(P, L, i, f, M, { lo, hi, ramp, width, t: flow.t, k: flow.k, aBase: M.lineA * alpha });
  });
  ctx.restore();
}

// Flusso lungo le linee: la «fase» di ogni punto è il tempo di volo τ = ∫ ds / v, con v che cresce con
// l'intensità del campo (0,55 → 1,45). Gli impulsi distano FLOW.sp px; sulle linee chiuse la spaziatura si adatta
// perché il giro contenga un numero intero di impulsi (niente salti alla cucitura).
export const FLOW = { sp: 150, rate: 0.42, tail: 0.42, levels: 6 };
const flowSpeed = r => 0.55 + 0.9 * r;
function flowPhi(L, lo, hi) {
  if (L.phi) return L.phi;
  const P = L.pts, N = P.length, tau = new Float32Array(N), lg = Math.log(hi / lo);
  for (let j = 1; j < N; j++) {
    const k = j - 1 - ((j - 1) % 3), m = L.mags[k] || lo;
    const r = Math.min(1, Math.max(0, Math.log(m / lo) / lg));
    tau[j] = tau[j - 1] + Math.hypot(P[j][0] - P[j - 1][0], P[j][1] - P[j - 1][1]) / flowSpeed(r);
  }
  const closed = N > 3 && Math.hypot(P[0][0] - P[N - 1][0], P[0][1] - P[N - 1][1]) < 0.6 * L.acc[N - 1] / (N - 1) + 1e-9;
  return (L.phi = { tau, T: tau[N - 1], closed });
}
// Soglie di fase (q ∈ [0, 1)) dove cambia la luce dell'impulso: 0 (testa ≡ fine del giro), inizio coda e gradini.
// Ogni segmento della polilinea si spezza esattamente su queste soglie, così l'impulso scorre in modo continuo
// anche sulle linee lontane, dove i segmenti sono lunghi (niente scatti da un vertice all'altro).
const FLOW_TH = [0];
for (let k = 0; k < FLOW.levels; k++) FLOW_TH.push(1 - FLOW.tail + FLOW.tail * (k / FLOW.levels) ** (1 / 1.6));
const flowLevel = q => { let lv = 0; for (let k = 1; k < FLOW_TH.length; k++) if (q >= FLOW_TH[k]) lv = k; return lv; };
const _bp = [];
function drawFlow2D(P, L, idx, f, M, { lo, hi, ramp, width, t, k, aBase }) {
  const N = L.pts.length;
  if (N < 2 || k <= 0.004) return;
  const F = flowPhi(L, lo, hi), ctx = P.ctx, lev = FLOW.levels;
  let sp = FLOW.sp / P.cam.scale;
  if (F.closed) sp = F.T / Math.max(1, Math.round(F.T / sp));
  const lim = f < 1 ? L.acc[N - 1] * f : Infinity, d = (L.dir || 1) / sp;
  const ph = t * FLOW.rate + ((idx * 0.6180339887) % 1), a0 = ctx.globalAlpha, w0 = ctx.lineWidth;
  const glow = M.dark ? '#ffffff' : '#0b1416';
  ctx.lineCap = 'butt';
  let key = 0, level = 0;
  const flush = () => {
    if (!key) return;
    const g = level / lev;
    ctx.globalAlpha = Math.min(1, aBase * (0.4 + 0.75 * g)) * k;
    ctx.lineWidth = width + 1.5 * g;
    ctx.stroke();
    key = 0;
  };
  for (let j = 0; j < N - 1; j++) {
    if (L.acc[j + 1] > lim) break;
    const ua = d * F.tau[j] - ph, ub = d * F.tau[j + 1] - ph, du = ub - ua;
    _bp.length = 0; _bp.push(0);
    if (Math.abs(du) > 1e-12) {
      const u0 = Math.min(ua, ub), u1 = Math.max(ua, ub);
      for (let n = Math.floor(u0); n <= u1; n++) for (const c of FLOW_TH) { const u = n + c; if (u > u0 && u < u1) _bp.push((u - ua) / du); }
      if (_bp.length > 2) _bp.sort((x, y) => x - y);
    }
    _bp.push(1);
    const [xa, ya] = L.pts[j], [xb, yb] = L.pts[j + 1];
    for (let s = 0; s < _bp.length - 1; s++) {
      const t0 = _bp[s], t1 = _bp[s + 1];
      if (t1 - t0 < 1e-9) continue;
      const um = ua + du * (t0 + t1) * 0.5, n = Math.floor(um), lv = flowLevel(um - n);
      const kk = lv ? n * 8 + lv + 0.5 : 0;
      if (kk !== key) {
        flush();
        if (lv) {
          key = kk; level = lv;
          const c = rampColor(M, L.mags[j - (j % 3)] || lo, lo, hi, ramp);
          ctx.strokeStyle = mixHex(c, glow, 0.18 + 0.32 * (lv / lev));
          ctx.beginPath();
          const [a, b] = P.S(xa + (xb - xa) * t0, ya + (yb - ya) * t0);
          ctx.moveTo(a, b);
        }
      }
      if (key) { const [a, b] = P.S(xa + (xb - xa) * t1, ya + (yb - ya) * t1); ctx.lineTo(a, b); }
    }
  }
  flush();
  ctx.globalAlpha = a0; ctx.lineWidth = w0; ctx.lineCap = 'round';
}
function cumulateLen(pts) {
  const acc = [0];
  for (let i = 1; i < pts.length; i++) acc.push(acc[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  return acc;
}
function partialLine(pts, f, acc) {
  const L = acc[acc.length - 1] * f, out = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    if (acc[i] <= L) { out.push(pts[i]); continue; }
    const k = (L - acc[i - 1]) / ((acc[i] - acc[i - 1]) || 1);
    out.push([pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * k, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * k]);
    break;
  }
  return out;
}

/* ---------------- Cariche ---------------- */

// Corpi piatti come i Mobject di Manim: riempimento tenue (il colore velato dal fondo, coprente) e contorno netto, senza luci né sfumature.
export const FLAT_W = 2.2;
export const flatFill = (col, dark = isDark()) => (/^#[0-9a-f]{6}$/i.test(col) ? mixHex(dark ? '#0b0b0d' : '#f6f3ea', col, dark ? 0.34 : 0.26) : col);

// Disco piatto; quelli molto piccoli (particelle) restano pieni, altrimenti si perderebbero.
export function shadedDisc(ctx, a, b, r, col, dark, { alpha = 1 } = {}) {
  const w = r < 7 ? 1.2 : FLAT_W;
  ctx.globalAlpha = alpha;
  ctx.beginPath(); ctx.arc(a, b, Math.max(0.5, r - w / 2), 0, Math.PI * 2);
  ctx.fillStyle = r < 7 ? col : flatFill(col, dark); ctx.fill();
  ctx.strokeStyle = col; ctx.lineWidth = w; ctx.stroke();
}

// Carica alla Manim: disco piatto con il segno. hue: 1 positiva, 0 negativa (valori intermedi durante l'inversione).
export function chargeDisk(ctx, a, b, r, hue, M, selected = false) {
  const col = mixHex(M.neg, M.pos, hue);
  ctx.save();
  if (selected) { ctx.strokeStyle = M.sel; ctx.lineWidth = 2; ctx.setLineDash([5, 4]); ctx.beginPath(); ctx.arc(a, b, r + 6, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]); }
  shadedDisc(ctx, a, b, r, col, M.dark);
  const h = r * 0.45;
  ctx.strokeStyle = r < 7 ? '#ffffff' : M.text; ctx.lineWidth = Math.max(1.8, r * 0.13); ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(a - h, b); ctx.lineTo(a + h, b);
  if (hue > 0.03) { ctx.moveTo(a, b - h * hue); ctx.lineTo(a, b + h * hue); }
  ctx.stroke();
  ctx.restore();
}

/* ---------------- Oggetti della meccanica, in stile diagramma ---------------- */

// Suolo: una linea netta, come nei video, con sotto una fascia appena più chiara.
export function groundM(P, M, y0 = 0) {
  const { ctx, cam } = P, [, sy] = P.S(0, y0);
  if (sy > cam.h) return;
  ctx.save();
  ctx.fillStyle = M.dark ? 'rgba(255,255,255,0.035)' : 'rgba(40,30,10,0.05)';
  ctx.fillRect(0, sy, cam.w, cam.h - sy);
  ctx.strokeStyle = M.dark ? '#ffffff' : M.solidEdge; ctx.globalAlpha = 0.95; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.moveTo(0, sy); ctx.lineTo(cam.w, sy); ctx.stroke();
  ctx.restore();
}

// Piani e superfici: poligono pieno tenue, contorno sottile e tratteggio lungo il bordo d'appoggio.
export function slabM(P, M, pts, { topEdge, selected = false } = {}) {
  const { ctx } = P, sp = pts.map(p => P.S(p[0], p[1]));
  const path = () => { ctx.beginPath(); sp.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); };
  ctx.save();
  if (selected) { path(); ctx.strokeStyle = M.sel; ctx.lineWidth = 7; ctx.globalAlpha = 0.4; ctx.lineJoin = 'round'; ctx.stroke(); ctx.globalAlpha = 1; }
  path(); ctx.fillStyle = M.solid; ctx.globalAlpha = M.dark ? 0.85 : 0.9; ctx.fill();
  ctx.globalAlpha = 1; ctx.strokeStyle = M.solidEdge; ctx.lineWidth = 1.4; ctx.lineJoin = 'round'; ctx.stroke();
  if (topEdge) {
    const [a, b] = topEdge.map(p => P.S(p[0], p[1]));
    ctx.strokeStyle = M.text; ctx.lineWidth = 2.2; ctx.beginPath(); ctx.moveTo(...a); ctx.lineTo(...b); ctx.stroke();
  }
  ctx.restore();
}

// Corpo rigido: rettangolo piatto con il contorno netto.
export function blockM(P, M, x, y, { w, h, angle = 0, color = 'blue', selected = false, grow = 1 }) {
  const { ctx } = P, [a, b] = P.S(x, y), s = P.cam.scale * grow, col = M.body[color] ?? color;
  const W = w * s, H = h * s;
  if (W < 1 || H < 1) return;
  ctx.save();
  ctx.translate(a, b); ctx.rotate(-angle);
  const r = Math.min(3, Math.min(W, H) * 0.06);
  const path = (pad = 0) => { ctx.beginPath(); ctx.roundRect ? ctx.roundRect(-W / 2 - pad, -H / 2 - pad, W + 2 * pad, H + 2 * pad, r + pad) : ctx.rect(-W / 2 - pad, -H / 2 - pad, W + 2 * pad, H + 2 * pad); };
  if (selected) { path(5); ctx.strokeStyle = M.sel; ctx.lineWidth = 2; ctx.setLineDash([6, 4]); ctx.stroke(); ctx.setLineDash([]); }
  path();
  ctx.fillStyle = flatFill(col, M.dark); ctx.fill();
  ctx.strokeStyle = col; ctx.lineWidth = FLAT_W; ctx.stroke();
  ctx.restore();
}

// Disco con raggio segnato per mostrare la rotazione.
export function ballM(P, M, x, y, { r, color = 'red', spin = 0, selected = false, grow = 1 }) {
  const { ctx } = P, [a, b] = P.S(x, y), R = r * P.cam.scale * grow, col = M.body[color] ?? color;
  if (R < 1) return;
  ctx.save();
  if (selected) { ctx.strokeStyle = M.sel; ctx.lineWidth = 2; ctx.setLineDash([6, 4]); ctx.beginPath(); ctx.arc(a, b, R + 5, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]); }
  shadedDisc(ctx, a, b, R, col, M.dark);
  const edge = col;
  ctx.strokeStyle = edge; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(a, b); ctx.lineTo(a + Math.cos(spin) * R, b - Math.sin(spin) * R); ctx.stroke();
  ctx.fillStyle = edge; ctx.beginPath(); ctx.arc(a, b, 2.2, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

// Molla a zig-zag: si stringe e si allunga con la lunghezza (strain > 0 tesa).
export function springM(P, M, p0, p1, { selected = false } = {}) {
  const { ctx } = P, [x0, y0] = P.S(p0[0], p0[1]), [x1, y1] = P.S(p1[0], p1[1]);
  const L = Math.hypot(x1 - x0, y1 - y0);
  if (L < 3) return;
  const ux = (x1 - x0) / L, uy = (y1 - y0) / L, end = Math.min(12, L * 0.15), n = Math.max(6, Math.round((L - 2 * end) / 9)), amp = 6;
  ctx.save();
  ctx.lineJoin = ctx.lineCap = 'round';
  const path = () => {
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x0 + ux * end, y0 + uy * end);
    for (let i = 0; i < n; i++) {
      const t = end + (L - 2 * end) * (i + 0.5) / n, s = i % 2 ? -1 : 1;
      ctx.lineTo(x0 + ux * t - uy * amp * s, y0 + uy * t + ux * amp * s);
    }
    ctx.lineTo(x1 - ux * end, y1 - uy * end); ctx.lineTo(x1, y1);
  };
  if (selected) { path(); ctx.strokeStyle = M.sel; ctx.lineWidth = 8; ctx.globalAlpha = 0.4; ctx.stroke(); ctx.globalAlpha = 1; }
  path(); ctx.strokeStyle = M.springC; ctx.lineWidth = 2; ctx.stroke();
  ctx.restore();
}

// Fune: linea sottile (tratteggiata quando è lenta).
export function ropeM(P, M, pts, { slack = false, selected = false } = {}) {
  if (pts.length < 2) return;
  const { ctx } = P;
  ctx.save(); ctx.lineJoin = ctx.lineCap = 'round';
  const path = () => { ctx.beginPath(); pts.forEach(([x, y], i) => { const [a, b] = P.S(x, y); i ? ctx.lineTo(a, b) : ctx.moveTo(a, b); }); };
  if (selected) { path(); ctx.strokeStyle = M.sel; ctx.lineWidth = 8; ctx.globalAlpha = 0.4; ctx.stroke(); ctx.globalAlpha = 1; }
  path(); ctx.strokeStyle = M.rope; ctx.lineWidth = 1.8; if (slack) ctx.setLineDash([5, 4]); ctx.stroke();
  ctx.restore();
}

// Carrucola: cerchio con i raggi (girano) e il perno.
export function pulleyM(P, M, x, y, rW, angle = 0, { selected = false } = {}) {
  const { ctx } = P, [a, b] = P.S(x, y), r = Math.max(6, rW * P.cam.scale);
  ctx.save();
  if (selected) { ctx.strokeStyle = M.sel; ctx.lineWidth = 2; ctx.setLineDash([6, 4]); ctx.beginPath(); ctx.arc(a, b, r + 6, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]); }
  ctx.fillStyle = M.solid; ctx.beginPath(); ctx.arc(a, b, r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = M.solidEdge; ctx.lineWidth = 2; ctx.stroke();
  ctx.lineWidth = 1.2; ctx.globalAlpha = 0.7; ctx.beginPath();
  for (let i = 0; i < 3; i++) { const t = angle + i * Math.PI / 3; ctx.moveTo(a - Math.cos(t) * r * 0.85, b + Math.sin(t) * r * 0.85); ctx.lineTo(a + Math.cos(t) * r * 0.85, b - Math.sin(t) * r * 0.85); }
  ctx.stroke();
  ctx.globalAlpha = 1; ctx.fillStyle = M.solidEdge; ctx.beginPath(); ctx.arc(a, b, 3, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

// Punto fisso: piccola piastra con il tratteggio, come un vincolo nei disegni.
export function anchorM(P, M, x, y, { selected = false } = {}) {
  const { ctx } = P, [a, b] = P.S(x, y);
  ctx.save();
  if (selected) { ctx.strokeStyle = M.sel; ctx.lineWidth = 2; ctx.setLineDash([5, 4]); ctx.strokeRect(a - 19, b - 19, 38, 26); ctx.setLineDash([]); }
  ctx.strokeStyle = M.solidEdge; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(a - 14, b - 6); ctx.lineTo(a + 14, b - 6); ctx.stroke();
  ctx.lineWidth = 1; ctx.beginPath();
  for (let i = -14; i < 14; i += 6) { ctx.moveTo(a + i, b - 6); ctx.lineTo(a + i + 6, b - 13); }
  ctx.stroke();
  ctx.fillStyle = M.solidEdge; ctx.beginPath(); ctx.arc(a, b, 3.5, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

/* ---------------- Painter con lo stile di Manim ---------------- */

// Etichetta oltre la punta di una freccia: se è lunga si allinea dal lato verso cui punta la freccia.
export function arrowLabel(P, tip, src, col, M, alpha = 1) {
  const w = texWidth(P, src, 17), d = 19 + Math.max(0, w / 2 - 9) * Math.abs(tip.ux);
  tex(P, tip.x + tip.ux * d, tip.y + tip.uy * 19, src, { size: 17, color: col, halo: M.bg, alpha, align: 'center' });
}

// Etichetta di un vettore dell'app ("P", "F₁₂", "qE", "fs") in TeX: \vec P, \vec F_{12}, q\vec E, \vec f_s.
export function vecLabel(l) {
  if (!l) return '';
  l = l.replace(/[₀-₉]+/g, m => [...m].map(c => '₀₁₂₃₄₅₆₇₈₉'.indexOf(c)).join(''));
  if (/^q[A-Z]$/.test(l)) return `q\\vec ${l[1]}`;
  const m = /^([−-]?)([A-Za-z])(′?)([A-Za-z0-9∥⊥]*)$/.exec(l);
  if (!m) return textToTeX(l);
  return `${m[1]}\\vec ${m[2]}${m[3]}` + (m[4] ? `_{${m[4]}}` : '');
}
// Testo semplice dell'app in TeX: l'unità dopo il numero diventa in tondo ("r = 2,00 m" → r = 2,00 \mathrm{m});
// le parole (almeno tre lettere, con gli spazi tra loro) restano in tondo: "−A (apparente)", "in equilibrio".
export function textToTeX(s) {
  s = String(s);
  if (s.includes('\\')) return s;
  const W = '[A-Za-zÀ-ÿ]';
  s = s.replace(new RegExp(`${W}{2,}(?:\\s+${W}{2,})*`, 'g'), run => (/[A-Za-zÀ-ÿ]{3,}/.test(run) ? `\\mathrm{${run}}` : run));
  s = s.replace(/(\d)\s+([A-Za-zµ°/²³·]+)$/, '$1\\ \\mathrm{$2}');
  return s.replace(/·/g, '\\cdot ');
}

// Colori dell'app sostituiti da quelli di Manim (vettori, testo, fondo, maniglie).
export const manimColors = (c, M) => ({ ...c, bg: M.bg, text: M.text, muted: M.muted, handle: M.sel, axis: M.axis, ideal: M.muted, field: M.field, ...M.vec });

// Corpo libero acceso (P.fbd, da main.js): le forze di quel corpo le disegna fbd.js, quelle della scena si tolgono per non averle doppie.
export function fbdHides(P, x, y, color) {
  if (!P.fbd || color === 'vel' || color === 'acc') return false;
  const [a, b] = P.S(x, y);
  return Math.hypot(a - P.fbd.a, b - P.fbd.b) < P.fbd.r;
}

// Painter che disegna frecce e scritte alla Manim: le chiamate esistenti (P.arrow, P.textS, P.arc) restano uguali.
// grow(opts) può restituire il fattore di crescita di una freccia (transizioni).
export function manimPainter(P0, M, PainterClass, { grow = () => 1 } = {}) {
  const P = new PainterClass(P0.ctx, P0.cam, manimColors(P0.c, M));
  P.fbd = P0.fbd;
  P.arrow = (x0, y0, x1, y1, { color = 'vel', width = 3.5, label, dash = null, alpha = 1, head = 13 } = {}) => {
    if (fbdHides(P, x0, y0, color)) return;
    const [a, b] = P.S(x0, y0), [c, d] = P.S(x1, y1), col = M.vec[color] ?? P.col(color), g = grow({ color, label });
    const tip = arrowS(P.ctx, a, b, c, d, col, { width: Math.max(2.5, width), tip: Math.max(12, head + 3), grow: g, alpha, halo: M.bg, dash });
    if (tip && label && tip.len > 18) arrowLabel(P, tip, vecLabel(label), col, M, alpha * g);
  };
  return P;
}

// Regia delle transizioni: valori che inseguono, oggetti che compaiono, elementi che si accendono.
// tick(still) va chiamato a ogni disegno; still = true (istantanee) porta tutto subito allo stato finale.
const RM = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
export const reducedMotion = () => !!RM?.matches;

export class Regia {
  constructor() { this.now = 0; this.dt = 0; this.last = 0; this.still = false; this.vals = new Map(); this.bornAt = new Map(); this.onAt = {}; this.sigs = {}; }
  // still = true (istantanee) oppure "riduci movimento" del sistema: tutto subito allo stato finale.
  tick(still = false) {
    const now = performance.now() / 1000;
    // Fotogrammi disegnati: misurano le assenze (vedi Stage.grow, fieldLines). Una pausa lunga (la scena non è
    // stata disegnata per secondi: altro esperimento, app in secondo piano) conta come assenza, così si riparte.
    this.frame = (this.frame ?? 0) + (this.last && now - this.last > 2 ? 3 : 1);
    this.dt = Math.min(0.1, now - (this.last || now)); this.last = this.now = now; this.still = still || reducedMotion();
  }
  // Valore mostrato che insegue quello vero (tau: tempo di risposta in s). snap: salta subito al valore.
  smooth(key, target, tau = 0.09, snap = false) {
    const v = this.vals.get(key);
    if (!v || snap || this.still || v.length !== target.length) { this.vals.set(key, target.slice()); return target; }
    const k = 1 - Math.exp(-this.dt / tau);
    for (let i = 0; i < v.length; i++) v[i] += (target[i] - v[i]) * k;
    return v;
  }
  // Scala di un oggetto appena comparso: piccolo rimbalzo di 0,45 s.
  born(id) {
    if (this.still) return 1;
    if (!this.bornAt.has(id)) this.bornAt.set(id, this.now);
    const t = Math.min(1, (this.now - this.bornAt.get(id)) / 0.45), c = 1.70158;
    return 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2;
  }
  // Avanzamento 0 → 1 (in run s) di qualcosa che si accende quando sig cambia (sig = null: spento).
  on(key, sig, run = 0.6) {
    if (sig == null) { this.sigs[key] = null; return 0; }
    if (this.sigs[key] !== sig) { this.sigs[key] = sig; this.onAt[key] = this.now; }
    if (this.still) return 1;
    const t = Math.min(1, (this.now - this.onAt[key]) / run);
    return t * t * (3 - 2 * t);
  }
  // Regia delle linee di campo (key: un insieme di linee; sig: la loro "struttura", cioè numero e segno delle sorgenti).
  //  - prima comparsa (o riaccensione): Create alla Manim, le linee si tracciano una dopo l'altra con la curva smooth;
  //  - cambia la struttura (carica aggiunta, tolta, segno invertito): le linee vecchie sfumano mentre le nuove
  //    si tracciano più in fretta, così non c'è mai uno stacco brusco;
  //  - stessa struttura (trascinamento, valore della carica): le linee seguono le sorgenti senza ripartire.
  // Restituisce { progress(i), old: linee uscenti o null, oldAlpha }.
  fieldLines(key, sig, lines) {
    this.fl ??= {};
    const st = this.fl[key] ??= { sig: undefined, t0: -1e9, seen: -1e9, cur: null, old: null, fast: false };
    this.frame ??= 0;
    const gone = this.frame - st.seen > 1;   // non disegnate nel fotogramma precedente (spente, altro esperimento): da capo
    if (sig !== st.sig || gone) {
      const morph = !gone && !this.still && st.cur?.length && st.sig !== undefined;
      st.old = morph ? st.cur : null;
      st.fast = !!morph; st.sig = sig; st.t0 = this.now;
    }
    // Stessa struttura ma più linee (carica aumentata): solo quelle in più si tracciano.
    if (st.n != null && lines.length > st.n && sig === st.sig && !gone) { st.extraFrom = Math.min(st.extraFrom ?? Infinity, st.n); st.extraT0 = this.now; }
    st.n = lines.length; st.cur = lines; st.seen = this.frame;
    const n = Math.max(1, lines.length), t = this.now - st.t0, rs = t => (t <= 0 ? 0 : t >= 1 ? 1 : rate.smooth(t));
    const run = st.fast ? 0.55 : 0.95, lag = st.fast ? Math.min(0.012, 0.3 / n) : Math.min(0.045, 0.75 / n);
    const te = this.now - (st.extraT0 ?? -1e9);
    if (te > 0.5) st.extraFrom = null;
    const progress = this.still ? () => 1 : i => Math.min(rs((t - i * lag) / run), st.extraFrom != null && i >= st.extraFrom ? rs(te / 0.45) : 1);
    const oldAlpha = st.old && !this.still ? 1 - rs(t / 0.45) : 0;
    if (oldAlpha <= 0) st.old = null;
    return { progress, old: st.old, oldAlpha };
  }
  // Istante in cui sig è cambiato l'ultima volta (per le linee di campo che si ridisegnano).
  since(key, sig) {
    if (this.sigs[key] !== sig) { this.sigs[key] = sig; this.onAt[key] = this.now; }
    return this.still ? Infinity : this.now - this.onAt[key];
  }
}
