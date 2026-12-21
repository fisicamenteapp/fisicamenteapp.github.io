// Landing Page / Home Page di Fisicamente.
// 1) Gestione tema condiviso (fs.theme) con app.html
// 2) Hero Live Interactive Manim Stage (Canvas 2D Retina, 3 mini-scene: surfaces, taylor, gfield)
// 3) Micro-UI interattive della Bento Grid
// 4) Caricamento dinamico di registry.js per metriche, pillola «Riprendi» e catalogo filtrabile
import { mathHTML } from './core/mathlabel.js';
import './core/pwa.js';

const THEME_KEY = 'fs.theme';
const LAST_EXP_KEY = 'fs.lastExp';
const REDUCED_MOTION = matchMedia('(prefers-reduced-motion: reduce)').matches;

const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[ch]));

/* ---------------- Tema sincronizzato con app.html ---------------- */

function getTheme() {
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
}

function palette() {
  if (getTheme() === 'dark') {
    return {
      dark: true,
      bg: '#0b0b0d',
      text: '#ece9e0',
      muted: '#9b9b9b',
      gridMinor: 'rgba(41,171,202,0.09)',
      gridMajor: 'rgba(41,171,202,0.22)',
      axis: 'rgba(236,233,224,0.52)',
      blue: '#58C4DD',
      teal: '#5CD0B3',
      yellow: '#F4D345',
      orange: '#F0AC5F',
      red: '#FC6255',
      green: '#83C167',
      purple: '#CAA3E8',
      wire: 'rgba(236,233,224,0.14)',
      planeFill: 'rgba(88,196,221,0.05)',
      planeBorder: 'rgba(88,196,221,0.26)',
    };
  }
  return {
    dark: false,
    bg: '#f6f3ea',
    text: '#23211c',
    muted: '#6b6658',
    gridMinor: 'rgba(35,107,142,0.08)',
    gridMajor: 'rgba(35,107,142,0.18)',
    axis: 'rgba(35,33,28,0.48)',
    blue: '#1f86ad',
    teal: '#12876c',
    yellow: '#b8860b',
    orange: '#c25e12',
    red: '#d9443a',
    green: '#4b8a2a',
    purple: '#7d55b0',
    wire: 'rgba(35,33,28,0.14)',
    planeFill: 'rgba(31,134,173,0.05)',
    planeBorder: 'rgba(31,134,173,0.28)',
  };
}

function syncThemeUI() {
  const th = getTheme();
  document.documentElement.style.background = th === 'dark' ? '#0b0b0d' : '#f6f3ea';
  const meta = document.querySelector('meta[name=theme-color]');
  if (meta) meta.content = th === 'dark' ? '#0b0b0d' : '#f6f3ea';
  document.querySelectorAll('[data-set-theme]').forEach(btn => {
    const on = btn.dataset.setTheme === th;
    btn.classList.toggle('on', on);
    btn.setAttribute('aria-pressed', String(on));
  });
}

function setTheme(next) {
  document.documentElement.dataset.theme = next;
  try { localStorage.setItem(THEME_KEY, JSON.stringify(next)); } catch {}
  syncThemeUI();
  renderBentoTex();
  updateStageOverlay();
  drawStageOnce();
}

function toggleTheme() {
  setTheme(getTheme() === 'dark' ? 'light' : 'dark');
}

document.getElementById('themeToggle')?.addEventListener('click', toggleTheme);
document.getElementById('footerThemeBtn')?.addEventListener('click', toggleTheme);
document.querySelectorAll('[data-set-theme]').forEach(btn => {
  btn.addEventListener('click', () => setTheme(btn.dataset.setTheme));
});
syncThemeUI();

/* ---------------- KaTeX helpers per Hero e Bento ---------------- */

function texHTML(tex, fallback = '') {
  const k = window.katex;
  if (k && typeof k.renderToString === 'function') {
    try { return k.renderToString(tex, { throwOnError: false, displayMode: false }); } catch {}
  }
  return esc(fallback || tex);
}

function renderBentoTex() {
  const c = palette();
  document.querySelectorAll('.v-chip[data-tex]').forEach(el => {
    el.innerHTML = texHTML(el.dataset.tex, el.textContent);
  });
  document.querySelectorAll('#morphStack .morph-step[data-tex]').forEach(el => {
    el.innerHTML = texHTML(el.dataset.tex, el.dataset.tex);
  });
  const fbox = document.getElementById('bentoFormulaBox');
  if (fbox) {
    fbox.innerHTML =
      `<span>${texHTML(`\\textcolor{${c.red}}{\\vec{F}} = m\\,\\textcolor{${c.yellow}}{\\vec{a}}`, 'F = ma')}</span>` +
      `<span>${texHTML(`E_m = \\textcolor{${c.blue}}{K} + \\textcolor{${c.green}}{U}`, 'Em = K + U')}</span>`;
  }
}

renderBentoTex();

/* ---------------- Micro-interazioni Bento Card 2 ---------------- */

document.querySelectorAll('[data-demo-mode]').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('[data-demo-mode]').forEach(b => b.classList.toggle('on', b === btn));
  });
});
document.querySelectorAll('[data-demo-tool]').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('[data-demo-tool]').forEach(b => b.classList.toggle('on', b === btn));
  });
});
document.querySelectorAll('[data-demo-dot]').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('[data-demo-dot]').forEach(b => b.classList.toggle('on', b === btn));
  });
});

/* ---------------- Hero Live Interactive Manim Stage (Canvas 2D) ---------------- */

const stageEl = document.getElementById('heroStage');
const viewportEl = stageEl?.querySelector('.stage-viewport');
const canvas = document.getElementById('heroCanvas');
const ctx = canvas?.getContext('2d');
const stageTexEl = document.getElementById('stageTex');
const stageReadoutEl = document.getElementById('stageReadout');
const stageHintEl = document.getElementById('stageHint');
const stageOpenEl = document.getElementById('stageOpen');

const SCENES = {
  surfaces: {
    exp: 'surfaces',
    hint: 'Trascina per ruotare · muovi il puntatore per il taglio z = c',
  },
  taylor: {
    exp: 'taylor',
    hint: 'Muovi o trascina sul piano per spostare il punto x₁',
  },
  gfield: {
    exp: 'gfield',
    hint: 'Trascina o muovi il puntatore per spostare la massa m₂',
  },
};

const st = {
  scene: 'surfaces',
  w: 600,
  h: 412,
  dpr: 1,
  t: 0,
  visible: true,
  raf: 0,
  lastTs: 0,
  dragging: false,
  pointerIn: false,
  lastPx: 0,
  lastPy: 0,
  // Superficie 3D
  az: -0.68,
  el: 0.56,
  azTarget: -0.68,
  elTarget: 0.56,
  cutZ: 0.32,
  cutTarget: 0.32,
  // Taylor
  xEval: 1.85,
  xTarget: 1.85,
  // Campo & Orbita
  m2x: 1.85,
  m2y: -0.35,
  m2tx: 1.85,
  m2ty: -0.35,
  orbX: 0.0,
  orbY: 2.05,
  orbVx: 1.62,
  orbVy: 0.08,
  trail: [],
  orbInit: false,
};

function smoothstep(x) {
  const t = Math.max(0, Math.min(1, x));
  return t * t * (3 - 2 * t);
}

function manimRamp(u, dark) {
  // u in [0, 1]: blu → teal → giallo → rosso corallo
  const stops = dark
    ? [[38, 92, 168], [41, 171, 202], [92, 208, 179], [244, 211, 69], [252, 98, 85]]
    : [[32, 95, 145], [31, 134, 173], [18, 135, 108], [198, 142, 18], [217, 68, 58]];
  const t = Math.max(0, Math.min(1, u)) * (stops.length - 1);
  const i = Math.min(stops.length - 2, Math.floor(t));
  const f = t - i;
  const a = stops[i], b = stops[i + 1];
  return [
    Math.round(a[0] + (b[0] - a[0]) * f),
    Math.round(a[1] + (b[1] - a[1]) * f),
    Math.round(a[2] + (b[2] - a[2]) * f),
  ];
}

function drawArrow(c2, x1, y1, x2, y2, color, width = 2.4, head = 10) {
  const dx = x2 - x1, dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  if (len < 2) return;
  const ux = dx / len, uy = dy / len;
  const tip = Math.min(head, len * 0.55);
  c2.save();
  c2.strokeStyle = color;
  c2.fillStyle = color;
  c2.lineWidth = width;
  c2.lineCap = 'round';
  c2.beginPath();
  c2.moveTo(x1, y1);
  c2.lineTo(x2 - ux * tip * 0.72, y2 - uy * tip * 0.72);
  c2.stroke();
  c2.beginPath();
  c2.moveTo(x2, y2);
  c2.lineTo(x2 - ux * tip - uy * tip * 0.42, y2 - uy * tip + ux * tip * 0.42);
  c2.lineTo(x2 - ux * tip + uy * tip * 0.42, y2 - uy * tip - ux * tip * 0.42);
  c2.closePath();
  c2.fill();
  c2.restore();
}

function fmtIt(v, d = 2) {
  return v.toFixed(d).replace('.', ',');
}

function updateStageOverlay() {
  const c = palette();
  if (!stageTexEl || !stageReadoutEl) return;
  if (st.scene === 'surfaces') {
    stageTexEl.innerHTML = texHTML(
      `z = \\frac{\\sin(r - \\omega t)}{r + 0{,}55}`,
      'z = sin(r − ωt) / (r + 0,55)'
    );
    stageReadoutEl.textContent = `Piano di taglio c = ${fmtIt(st.cutZ, 2)}`;
  } else if (st.scene === 'taylor') {
    const info = taylorState(st.t);
    stageTexEl.innerHTML = texHTML(
      `\\textcolor{${c.yellow}}{T_{${info.deg}}(x)} = \\sum_{k=0}^{${info.m}} (-1)^k \\frac{x^{2k+1}}{(2k+1)!}`,
      `T_${info.deg}(x) ≈ sin(x)`
    );
    const err = Math.abs(Math.sin(st.xEval) - info.evalAt(st.xEval));
    stageReadoutEl.textContent = `n = ${info.deg} · |Rₙ(${fmtIt(st.xEval, 2)})| = ${fmtIt(err, err < 0.01 ? 4 : 3)}`;
  } else {
    const dx = -st.orbX, dy = -st.orbY;
    const r1 = Math.max(0.45, Math.hypot(dx, dy));
    const dx2 = st.m2x - st.orbX, dy2 = st.m2y - st.orbY;
    const r2 = Math.max(0.45, Math.hypot(dx2, dy2));
    const gMag = Math.hypot(dx / (r1 ** 3) * 5.2 + dx2 / (r2 ** 3) * 2.2, dy / (r1 ** 3) * 5.2 + dy2 / (r2 ** 3) * 2.2);
    stageTexEl.innerHTML = texHTML(
      `\\textcolor{${c.red}}{\\vec{g}} = -\\frac{GM}{r^2}\\,\\hat{r}`,
      'g = −GM/r² r̂'
    );
    stageReadoutEl.textContent = `|g| = ${fmtIt(gMag, 2)} m/s²`;
  }
}

/* --- Scena 1: Superficie 3D + curve di livello --- */

function surfZ(x, y, t) {
  const r = Math.hypot(x, y);
  return 1.32 * Math.sin(r * 1.45 - t * 1.35) / (r * 0.42 + 0.58);
}

function drawSurfaces(c2, w, h, c) {
  const N = 22;
  const R = 3.2;
  const zBase = -1.35;
  const scale = Math.min(w, h) * 0.118;
  const cx = w * 0.47;
  const cy = h * 0.55;
  const ca = Math.cos(st.az), sa = Math.sin(st.az);
  const ce = Math.cos(st.el), se = Math.sin(st.el);

  const proj = (x, y, z) => {
    const xr = x * ca - y * sa;
    const yr = x * sa + y * ca;
    const yp = yr * ce - z * se;
    const zp = yr * se + z * ce;
    const persp = 11.5 / (11.5 + yp * 0.62);
    return { sx: cx + xr * scale * persp, sy: cy - zp * scale * persp, depth: yp };
  };

  // Piano inferiore semitrasparente (riferimento curve di livello)
  const p0 = proj(-R, -R, zBase);
  const p1 = proj(R, -R, zBase);
  const p2 = proj(R, R, zBase);
  const p3 = proj(-R, R, zBase);
  c2.save();
  c2.fillStyle = c.planeFill;
  c2.strokeStyle = c.planeBorder;
  c2.lineWidth = 1;
  c2.beginPath();
  c2.moveTo(p0.sx, p0.sy); c2.lineTo(p1.sx, p1.sy);
  c2.lineTo(p2.sx, p2.sy); c2.lineTo(p3.sx, p3.sy);
  c2.closePath();
  c2.fill();
  c2.stroke();
  c2.restore();

  // Griglia leggera sul piano inferiore
  c2.save();
  c2.strokeStyle = c.gridMinor;
  c2.lineWidth = 0.8;
  for (let i = -2; i <= 2; i++) {
    const v = i * (R / 3);
    let a = proj(v, -R, zBase), b = proj(v, R, zBase);
    c2.beginPath(); c2.moveTo(a.sx, a.sy); c2.lineTo(b.sx, b.sy); c2.stroke();
    a = proj(-R, v, zBase); b = proj(R, v, zBase);
    c2.beginPath(); c2.moveTo(a.sx, a.sy); c2.lineTo(b.sx, b.sy); c2.stroke();
  }
  c2.restore();

  // Calcola nodi
  const pts = [];
  const zs = [];
  const step = (2 * R) / N;
  for (let i = 0; i <= N; i++) {
    const x = -R + i * step;
    const rowP = [], rowZ = [];
    for (let j = 0; j <= N; j++) {
      const y = -R + j * step;
      const z = surfZ(x, y, st.t);
      rowZ.push(z);
      rowP.push(proj(x, y, z));
    }
    pts.push(rowP);
    zs.push(rowZ);
  }

  // Segmenti di curva di livello z = cutZ (marching squares semplificato)
  const levelSegs = [];
  const addEdgeCross = (out, x1, y1, z1, x2, y2, z2, lvl) => {
    const d1 = z1 - lvl, d2 = z2 - lvl;
    if ((d1 < 0 && d2 < 0) || (d1 >= 0 && d2 >= 0)) return;
    const t = d1 / (d1 - d2);
    out.push([x1 + (x2 - x1) * t, y1 + (y2 - y1) * t]);
  };

  for (let i = 0; i < N; i++) {
    const x0 = -R + i * step, x1 = x0 + step;
    for (let j = 0; j < N; j++) {
      const y0 = -R + j * step, y1 = y0 + step;
      const z00 = zs[i][j], z10 = zs[i + 1][j], z11 = zs[i + 1][j + 1], z01 = zs[i][j + 1];
      const hits = [];
      addEdgeCross(hits, x0, y0, z00, x1, y0, z10, st.cutZ);
      addEdgeCross(hits, x1, y0, z10, x1, y1, z11, st.cutZ);
      addEdgeCross(hits, x1, y1, z11, x0, y1, z01, st.cutZ);
      addEdgeCross(hits, x0, y1, z01, x0, y0, z00, st.cutZ);
      if (hits.length >= 2) {
        levelSegs.push([hits[0], hits[1]]);
        if (hits.length === 4) levelSegs.push([hits[2], hits[3]]);
      }
    }
  }

  // Disegna le curve di livello proiettate sul piano inferiore
  c2.save();
  c2.strokeStyle = c.yellow;
  c2.globalAlpha = c.dark ? 0.62 : 0.72;
  c2.lineWidth = 1.6;
  c2.beginPath();
  for (const [a, b] of levelSegs) {
    const pa = proj(a[0], a[1], zBase);
    const pb = proj(b[0], b[1], zBase);
    c2.moveTo(pa.sx, pa.sy);
    c2.lineTo(pb.sx, pb.sy);
  }
  c2.stroke();
  c2.restore();

  // Ordina le facce quadrate (painter's algorithm)
  const quads = [];
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) {
      const a = pts[i][j], b = pts[i + 1][j], d = pts[i + 1][j + 1], e = pts[i][j + 1];
      const avgZ = (zs[i][j] + zs[i + 1][j] + zs[i + 1][j + 1] + zs[i][j + 1]) * 0.25;
      const depth = (a.depth + b.depth + d.depth + e.depth) * 0.25;
      quads.push({ a, b, d, e, avgZ, depth });
    }
  }
  quads.sort((u, v) => v.depth - u.depth);

  // Disegna superficie con gradiente Manim + wireframe sottile
  const fillAlpha = c.dark ? 0.78 : 0.70;
  for (const q of quads) {
    const u = (q.avgZ + 1.0) / 2.6;
    const [r, g, bl] = manimRamp(u, c.dark);
    c2.beginPath();
    c2.moveTo(q.a.sx, q.a.sy);
    c2.lineTo(q.b.sx, q.b.sy);
    c2.lineTo(q.d.sx, q.d.sy);
    c2.lineTo(q.e.sx, q.e.sy);
    c2.closePath();
    c2.fillStyle = `rgba(${r},${g},${bl},${fillAlpha})`;
    c2.fill();
    c2.strokeStyle = c.wire;
    c2.lineWidth = 0.65;
    c2.stroke();
  }

  // Curva di livello dorata evidenziata direttamente sulla superficie
  c2.save();
  c2.strokeStyle = c.dark ? '#F4D345' : '#9c6e00';
  c2.lineWidth = 2.6;
  c2.lineCap = 'round';
  if (c.dark) {
    c2.shadowColor = 'rgba(244,211,69,0.55)';
    c2.shadowBlur = 8;
  }
  c2.beginPath();
  for (const [a, b] of levelSegs) {
    const pa = proj(a[0], a[1], st.cutZ + 0.015);
    const pb = proj(b[0], b[1], st.cutZ + 0.015);
    c2.moveTo(pa.sx, pa.sy);
    c2.lineTo(pb.sx, pb.sy);
  }
  c2.stroke();
  c2.restore();

  // Assi x, y, z sottili con punte Manim
  const orig = proj(0, 0, zBase);
  const axX = proj(R + 0.55, 0, zBase);
  const axY = proj(0, R + 0.55, zBase);
  const axZ = proj(0, 0, 2.1);
  drawArrow(c2, orig.sx, orig.sy, axX.sx, axX.sy, c.axis, 1.35, 7);
  drawArrow(c2, orig.sx, orig.sy, axY.sx, axY.sy, c.axis, 1.35, 7);
  drawArrow(c2, orig.sx, orig.sy, axZ.sx, axZ.sy, c.axis, 1.35, 7);

  c2.save();
  c2.fillStyle = c.muted;
  c2.font = 'italic 600 13px KaTeX_Math, KaTeX_Main, serif';
  c2.fillText('x', axX.sx + 6, axX.sy + 4);
  c2.fillText('y', axY.sx + 6, axY.sy + 4);
  c2.fillText('z', axZ.sx + 6, axZ.sy - 2);
  c2.restore();
}

/* --- Scena 2: Serie di Taylor per sin(x) --- */

const fact = [1];
for (let i = 1; i <= 15; i++) fact[i] = fact[i - 1] * i;

function evalTaylorOdd(x, m) {
  let s = 0;
  for (let k = 0; k <= m; k++) {
    const p = 2 * k + 1;
    s += (k % 2 === 0 ? 1 : -1) * (x ** p) / fact[p];
  }
  return s;
}

function taylorState(t) {
  // Ciclo fluido fra m = 0..4 (gradi 1, 3, 5, 7, 9) con pausa leggibile
  const total = 5;
  const speed = 0.52;
  const phase = (REDUCED_MOTION ? 2.0 : (t * speed)) % total;
  const mA = Math.floor(phase);
  const mB = (mA + 1) % total;
  const frac = phase - mA;
  // Prima metà hold fermo sul grado mA, seconda metà morph smooth verso mB
  const morph = smoothstep((frac - 0.54) / 0.40);
  const deg = 2 * mA + 1;
  return {
    m: mA,
    deg,
    evalAt: x => (1 - morph) * evalTaylorOdd(x, mA) + morph * evalTaylorOdd(x, mB),
  };
}

function drawNumberPlane(c2, w, h, cx, cy, unit, c) {
  c2.save();
  // Linee minori
  c2.strokeStyle = c.gridMinor;
  c2.lineWidth = 1;
  c2.beginPath();
  for (let x = cx % (unit * 0.5); x < w; x += unit * 0.5) {
    c2.moveTo(x, 0); c2.lineTo(x, h);
  }
  for (let y = cy % (unit * 0.5); y < h; y += unit * 0.5) {
    c2.moveTo(0, y); c2.lineTo(w, y);
  }
  c2.stroke();

  // Linee maggiori
  c2.strokeStyle = c.gridMajor;
  c2.lineWidth = 1;
  c2.beginPath();
  for (let x = cx % unit; x < w; x += unit) {
    c2.moveTo(x, 0); c2.lineTo(x, h);
  }
  for (let y = cy % unit; y < h; y += unit) {
    c2.moveTo(0, y); c2.lineTo(w, y);
  }
  c2.stroke();

  // Assi principali
  drawArrow(c2, 18, cy, w - 18, cy, c.axis, 1.5, 8);
  drawArrow(c2, cx, h - 18, cx, 18, c.axis, 1.5, 8);

  c2.fillStyle = c.muted;
  c2.font = 'italic 600 13px KaTeX_Math, KaTeX_Main, serif';
  c2.fillText('x', w - 14, cy + 16);
  c2.fillText('y', cx + 8, 22);
  c2.restore();
}

function drawTaylor(c2, w, h, c) {
  const cx = w * 0.5;
  const cy = h * 0.54;
  const unit = Math.min(w / 9.2, h / 4.2);
  drawNumberPlane(c2, w, h, cx, cy, unit, c);

  const info = taylorState(st.t);
  const toX = x => cx + x * unit;
  const toY = y => cy - y * unit;
  const xMin = -4.6, xMax = 4.6;
  const steps = 180;

  // Area d'errore ombreggiata tra sin(x) e T_n(x)
  c2.save();
  c2.fillStyle = c.dark ? 'rgba(252,98,85,0.16)' : 'rgba(217,68,58,0.13)';
  c2.beginPath();
  for (let i = 0; i <= steps; i++) {
    const x = xMin + (i / steps) * (xMax - xMin);
    const y = Math.max(-2.7, Math.min(2.7, Math.sin(x)));
    if (i === 0) c2.moveTo(toX(x), toY(y));
    else c2.lineTo(toX(x), toY(y));
  }
  for (let i = steps; i >= 0; i--) {
    const x = xMin + (i / steps) * (xMax - xMin);
    const y = Math.max(-2.7, Math.min(2.7, info.evalAt(x)));
    c2.lineTo(toX(x), toY(y));
  }
  c2.closePath();
  c2.fill();
  c2.restore();

  // Curva sin(x) in ciano Manim
  c2.save();
  c2.strokeStyle = c.blue;
  c2.lineWidth = 2.6;
  c2.lineCap = 'round';
  c2.beginPath();
  for (let i = 0; i <= steps; i++) {
    const x = xMin + (i / steps) * (xMax - xMin);
    const sx = toX(x), sy = toY(Math.sin(x));
    if (i === 0) c2.moveTo(sx, sy); else c2.lineTo(sx, sy);
  }
  c2.stroke();
  c2.restore();

  // Polinomio T_n(x) in giallo Manim
  c2.save();
  c2.strokeStyle = c.yellow;
  c2.lineWidth = 2.8;
  c2.lineCap = 'round';
  if (c.dark) { c2.shadowColor = 'rgba(244,211,69,0.35)'; c2.shadowBlur = 7; }
  let pen = false;
  c2.beginPath();
  for (let i = 0; i <= steps; i++) {
    const x = xMin + (i / steps) * (xMax - xMin);
    const y = info.evalAt(x);
    if (Math.abs(y) > 3.2) { pen = false; continue; }
    const sx = toX(x), sy = toY(y);
    if (!pen) { c2.moveTo(sx, sy); pen = true; } else c2.lineTo(sx, sy);
  }
  c2.stroke();
  c2.restore();

  // Etichette tacche π
  c2.save();
  c2.fillStyle = c.muted;
  c2.font = 'italic 500 12px KaTeX_Math, KaTeX_Main, serif';
  c2.textAlign = 'center';
  for (const [val, lbl] of [[-Math.PI, '−π'], [Math.PI, 'π']]) {
    const tx = toX(val);
    c2.beginPath();
    c2.moveTo(tx, cy - 4); c2.lineTo(tx, cy + 4);
    c2.strokeStyle = c.axis; c2.lineWidth = 1.2; c2.stroke();
    c2.fillText(lbl, tx, cy + 18);
  }
  c2.restore();

  // Punto di valutazione x_1 e segmento errore verticale
  const xe = st.xEval;
  const ys = Math.sin(xe);
  const yt = Math.max(-2.6, Math.min(2.6, info.evalAt(xe)));
  const px = toX(xe);
  const pyS = toY(ys);
  const pyT = toY(yt);

  c2.save();
  c2.setLineDash([4, 4]);
  c2.strokeStyle = c.muted;
  c2.lineWidth = 1.2;
  c2.beginPath();
  c2.moveTo(px, cy);
  c2.lineTo(px, pyS);
  c2.stroke();
  c2.setLineDash([]);

  c2.strokeStyle = c.red;
  c2.lineWidth = 3;
  c2.beginPath();
  c2.moveTo(px, pyS);
  c2.lineTo(px, pyT);
  c2.stroke();

  c2.fillStyle = c.blue;
  c2.beginPath(); c2.arc(px, pyS, 5.5, 0, Math.PI * 2); c2.fill();
  c2.fillStyle = c.yellow;
  c2.beginPath(); c2.arc(px, pyT, 5.5, 0, Math.PI * 2); c2.fill();
  c2.restore();
}

/* --- Scena 3: Campo gravitazionale e orbita --- */

function stepOrbit(dt) {
  const G1 = 5.2, G2 = 2.2;
  const eps2 = 0.22;
  const sub = 3;
  const h = dt / sub;
  for (let i = 0; i < sub; i++) {
    const accel = (x, y) => {
      const d1x = -x, d1y = -y;
      const r1 = (d1x * d1x + d1y * d1y + eps2) ** 1.5;
      const d2x = st.m2x - x, d2y = st.m2y - y;
      const r2 = (d2x * d2x + d2y * d2y + eps2) ** 1.5;
      return [
        G1 * d1x / r1 + G2 * d2x / r2,
        G1 * d1y / r1 + G2 * d2y / r2,
      ];
    };
    const [ax1, ay1] = accel(st.orbX, st.orbY);
    st.orbVx += ax1 * h * 0.5;
    st.orbVy += ay1 * h * 0.5;
    st.orbX += st.orbVx * h;
    st.orbY += st.orbVy * h;
    const [ax2, ay2] = accel(st.orbX, st.orbY);
    st.orbVx += ax2 * h * 0.5;
    st.orbVy += ay2 * h * 0.5;

    // Ri-stabilizza leggermente se si allontana troppo o cade nella massa
    const dist = Math.hypot(st.orbX, st.orbY);
    if (dist > 4.6 || dist < 0.36) {
      st.orbX = 0.0; st.orbY = 2.05;
      st.orbVx = 1.62; st.orbVy = 0.08;
      st.trail.length = 0;
    }
  }
  st.trail.push([st.orbX, st.orbY]);
  if (st.trail.length > 96) st.trail.shift();
}

function drawGfield(c2, w, h, c) {
  if (!st.orbInit) {
    st.orbInit = true;
    for (let i = 0; i < 65; i++) stepOrbit(0.032);
  }
  const cx = w * 0.48;
  const cy = h * 0.53;
  const unit = Math.min(w / 8.8, h / 5.4);
  const toScreen = (x, y) => [cx + x * unit, cy - y * unit];

  // Reticolo NumberPlane leggermente deformato verso m1 e m2
  const warp = (x, y) => {
    const pull = (mx, my, k) => {
      const dx = mx - x, dy = my - y;
      const r2 = dx * dx + dy * dy + 0.55;
      const s = k / r2;
      return [dx * s, dy * s];
    };
    const [p1x, p1y] = pull(0, 0, 0.24);
    const [p2x, p2y] = pull(st.m2x, st.m2y, 0.14);
    const cap = v => Math.max(-0.48, Math.min(0.48, v));
    return toScreen(x + cap(p1x + p2x), y + cap(p1y + p2y));
  };

  c2.save();
  c2.strokeStyle = c.gridMajor;
  c2.lineWidth = 1;
  const segs = 36;
  const limX = 4.6, limY = 3.0;
  for (let gx = -4; gx <= 4; gx++) {
    c2.beginPath();
    for (let i = 0; i <= segs; i++) {
      const y = -limY + (i / segs) * (2 * limY);
      const [sx, sy] = warp(gx, y);
      if (i === 0) c2.moveTo(sx, sy); else c2.lineTo(sx, sy);
    }
    c2.stroke();
  }
  for (let gy = -3; gy <= 3; gy++) {
    c2.beginPath();
    for (let i = 0; i <= segs; i++) {
      const x = -limX + (i / segs) * (2 * limX);
      const [sx, sy] = warp(x, gy);
      if (i === 0) c2.moveTo(sx, sy); else c2.lineTo(sx, sy);
    }
    c2.stroke();
  }
  c2.restore();

  // Scia orbita
  if (st.trail.length > 1) {
    c2.save();
    c2.lineCap = 'round';
    for (let i = 1; i < st.trail.length; i++) {
      const a = i / st.trail.length;
      const [x1, y1] = toScreen(st.trail[i - 1][0], st.trail[i - 1][1]);
      const [x2, y2] = toScreen(st.trail[i][0], st.trail[i][1]);
      c2.strokeStyle = c.dark ? `rgba(244,211,69,${a * 0.78})` : `rgba(184,134,11,${a * 0.72})`;
      c2.lineWidth = 1.2 + a * 2.0;
      c2.beginPath(); c2.moveTo(x1, y1); c2.lineTo(x2, y2); c2.stroke();
    }
    c2.restore();
  }

  // Massa centrale m1 (ciano)
  const [m1x, m1y] = toScreen(0, 0);
  const g1 = c2.createRadialGradient(m1x, m1y, 4, m1x, m1y, 44);
  g1.addColorStop(0, c.dark ? 'rgba(88,196,221,0.52)' : 'rgba(31,134,173,0.34)');
  g1.addColorStop(1, 'rgba(88,196,221,0)');
  c2.fillStyle = g1;
  c2.beginPath(); c2.arc(m1x, m1y, 44, 0, Math.PI * 2); c2.fill();
  c2.fillStyle = c.blue;
  c2.beginPath(); c2.arc(m1x, m1y, 13, 0, Math.PI * 2); c2.fill();
  c2.fillStyle = c.dark ? '#0b0b0d' : '#fff';
  c2.font = 'italic 700 12px KaTeX_Math, KaTeX_Main, serif';
  c2.textAlign = 'center';
  c2.textBaseline = 'middle';
  c2.fillText('m₁', m1x, m1y + 0.5);

  // Massa secondaria m2 (rosso corallo, spostabile)
  const [s2x, s2y] = toScreen(st.m2x, st.m2y);
  const g2 = c2.createRadialGradient(s2x, s2y, 3, s2x, s2y, 32);
  g2.addColorStop(0, c.dark ? 'rgba(252,98,85,0.45)' : 'rgba(217,68,58,0.30)');
  g2.addColorStop(1, 'rgba(252,98,85,0)');
  c2.fillStyle = g2;
  c2.beginPath(); c2.arc(s2x, s2y, 32, 0, Math.PI * 2); c2.fill();
  c2.fillStyle = c.red;
  c2.beginPath(); c2.arc(s2x, s2y, 10, 0, Math.PI * 2); c2.fill();
  c2.fillStyle = '#fff';
  c2.font = 'italic 700 10.5px KaTeX_Math, KaTeX_Main, serif';
  c2.fillText('m₂', s2x, s2y + 0.5);

  // Particella orbitante + vettori v (ciano) e g (rosso)
  const [ox, oy] = toScreen(st.orbX, st.orbY);
  const d1x = -st.orbX, d1y = -st.orbY;
  const r1 = (d1x * d1x + d1y * d1y + 0.22) ** 1.5;
  const d2x = st.m2x - st.orbX, d2y = st.m2y - st.orbY;
  const r2 = (d2x * d2x + d2y * d2y + 0.22) ** 1.5;
  const ax = 5.2 * d1x / r1 + 2.2 * d2x / r2;
  const ay = 5.2 * d1y / r1 + 2.2 * d2y / r2;
  const aLen = Math.hypot(ax, ay);
  const aVis = Math.min(72, aLen * 28);
  const vLen = Math.hypot(st.orbVx, st.orbVy);
  const vVis = Math.min(68, vLen * 24);

  if (vLen > 0.05) {
    drawArrow(c2, ox, oy, ox + (st.orbVx / vLen) * vVis, oy - (st.orbVy / vLen) * vVis, c.blue, 2.4, 9);
  }
  if (aLen > 0.05) {
    drawArrow(c2, ox, oy, ox + (ax / aLen) * aVis, oy - (ay / aLen) * aVis, c.red, 2.4, 9);
  }
  c2.fillStyle = c.yellow;
  c2.beginPath(); c2.arc(ox, oy, 5.8, 0, Math.PI * 2); c2.fill();
  c2.textAlign = 'left';
  c2.textBaseline = 'alphabetic';
}

function resizeStage() {
  if (!viewportEl || !canvas) return;
  const rect = viewportEl.getBoundingClientRect();
  st.w = Math.max(240, rect.width);
  st.h = Math.max(220, rect.height);
  st.dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(st.w * st.dpr);
  canvas.height = Math.round(st.h * st.dpr);
  drawStageOnce();
}

function drawStageOnce() {
  if (!ctx) return;
  const c = palette();
  ctx.save();
  ctx.setTransform(st.dpr, 0, 0, st.dpr, 0, 0);
  ctx.fillStyle = c.bg;
  ctx.fillRect(0, 0, st.w, st.h);

  if (st.scene === 'surfaces') drawSurfaces(ctx, st.w, st.h, c);
  else if (st.scene === 'taylor') drawTaylor(ctx, st.w, st.h, c);
  else drawGfield(ctx, st.w, st.h, c);
  ctx.restore();
}

let overlayAcc = 0;
function tickStage(ts) {
  st.raf = 0;
  if (!st.visible) return;
  const dt = st.lastTs ? Math.min(0.05, (ts - st.lastTs) / 1000) : 0.016;
  st.lastTs = ts;

  if (!REDUCED_MOTION) {
    st.t += dt;
    if (st.scene === 'surfaces' && !st.dragging && !st.pointerIn) {
      st.azTarget += dt * 0.14;
    }
    if (st.scene === 'gfield') stepOrbit(dt);
  }

  // Smorzamento dolce dei controlli interattivi
  st.az += (st.azTarget - st.az) * 0.14;
  st.el += (st.elTarget - st.el) * 0.14;
  st.cutZ += (st.cutTarget - st.cutZ) * 0.14;
  st.xEval += (st.xTarget - st.xEval) * 0.18;
  st.m2x += (st.m2tx - st.m2x) * 0.16;
  st.m2y += (st.m2ty - st.m2y) * 0.16;

  drawStageOnce();

  overlayAcc += dt;
  if (overlayAcc > 0.09) {
    overlayAcc = 0;
    updateStageOverlay();
  }

  if (!REDUCED_MOTION) {
    st.raf = requestAnimationFrame(tickStage);
  }
}

function startStageLoop() {
  if (REDUCED_MOTION || st.raf || !st.visible) return;
  st.lastTs = 0;
  st.raf = requestAnimationFrame(tickStage);
}

function stopStageLoop() {
  if (st.raf) { cancelAnimationFrame(st.raf); st.raf = 0; }
}

// Switch tra le 3 mini-scene
document.querySelectorAll('.stage-tab').forEach(tab => {
  tab.addEventListener('click', () => {
    const sc = tab.dataset.scene;
    if (!SCENES[sc]) return;
    st.scene = sc;
    document.querySelectorAll('.stage-tab').forEach(b => {
      const on = b === tab;
      b.classList.toggle('on', on);
      b.setAttribute('aria-selected', String(on));
    });
    if (stageHintEl) stageHintEl.textContent = SCENES[sc].hint;
    if (stageOpenEl) stageOpenEl.href = `app.html?exp=${encodeURIComponent(SCENES[sc].exp)}`;
    updateStageOverlay();
    drawStageOnce();
  });
});

// Interazione pointer (Pointer Events, setPointerCapture dentro try/catch, zero dblclick)
function updatePointerCoords(e, isDrag) {
  const rect = viewportEl.getBoundingClientRect();
  const px = e.clientX - rect.left;
  const py = e.clientY - rect.top;
  const nx = Math.max(0, Math.min(1, px / Math.max(1, rect.width)));
  const ny = Math.max(0, Math.min(1, py / Math.max(1, rect.height)));

  if (st.scene === 'surfaces') {
    if (isDrag) {
      st.azTarget -= (px - st.lastPx) * 0.011;
      st.elTarget = Math.max(0.24, Math.min(1.18, st.elTarget + (py - st.lastPy) * 0.008));
    } else {
      st.cutTarget = 0.95 - ny * 1.65;
    }
  } else if (st.scene === 'taylor') {
    st.xTarget = Math.max(-4.1, Math.min(4.1, (nx - 0.5) * 9.0));
  } else {
    const unit = Math.min(st.w / 8.8, st.h / 5.4);
    const wx = (px - st.w * 0.48) / unit;
    const wy = (st.h * 0.53 - py) / unit;
    st.m2tx = Math.max(-3.6, Math.min(3.6, wx));
    st.m2ty = Math.max(-2.2, Math.min(2.2, wy));
  }
  st.lastPx = px;
  st.lastPy = py;

  if (REDUCED_MOTION) {
    st.az = st.azTarget;
    st.el = st.elTarget;
    st.cutZ = st.cutTarget;
    st.xEval = st.xTarget;
    st.m2x = st.m2tx;
    st.m2y = st.m2ty;
    updateStageOverlay();
    drawStageOnce();
  }
}

if (viewportEl) {
  viewportEl.addEventListener('pointerdown', e => {
    st.dragging = true;
    st.pointerIn = true;
    viewportEl.classList.add('dragging');
    const rect = viewportEl.getBoundingClientRect();
    st.lastPx = e.clientX - rect.left;
    st.lastPy = e.clientY - rect.top;
    try { viewportEl.setPointerCapture(e.pointerId); } catch {}
    if (st.scene !== 'surfaces') updatePointerCoords(e, true);
  });
  viewportEl.addEventListener('pointermove', e => {
    st.pointerIn = true;
    updatePointerCoords(e, st.dragging);
  });
  const endDrag = () => {
    st.dragging = false;
    viewportEl.classList.remove('dragging');
  };
  viewportEl.addEventListener('pointerup', endDrag);
  viewportEl.addEventListener('pointercancel', endDrag);
  viewportEl.addEventListener('pointerleave', () => {
    st.pointerIn = false;
    endDrag();
  });
}

// Pausa automatica fuori viewport (risparmio batteria iPad)
if (stageEl && 'IntersectionObserver' in window) {
  const io = new IntersectionObserver(entries => {
    st.visible = entries.some(en => en.isIntersecting);
    if (st.visible) startStageLoop();
    else stopStageLoop();
  }, { threshold: 0.05 });
  io.observe(stageEl);
}

window.addEventListener('resize', resizeStage);
resizeStage();
updateStageOverlay();
startStageLoop();

/* ---------------- Catalogo dinamico + Pillola «Riprendi» ---------------- */

let areasData = null;
const catState = {
  subject: 'all',
  filters: new Set(),
  query: '',
};

const gridEl = document.getElementById('catalogGrid');
const searchEl = document.getElementById('catSearch');
const searchClearEl = document.getElementById('catSearchClear');

function expFlags(exp) {
  const is3d = typeof exp.orbit === 'function' || (exp.params ?? []).some(p => p.key === 'show3d');
  const hasDerive = !!exp.derivation;
  const hasLesson = !!exp.lesson;
  return { is3d, hasDerive, hasLesson };
}

function updateStats(areas) {
  let expTotal = 0, fisica = 0, matematica = 0, c3d = 0, derive = 0, lesson = 0;
  for (const a of areas) {
    const isMath = (a.subject ?? 'fisica') === 'matematica';
    for (const e of a.experiments) {
      expTotal++;
      if (isMath) matematica++; else fisica++;
      const f = expFlags(e);
      if (f.is3d) c3d++;
      if (f.hasDerive) derive++;
      if (f.hasLesson) lesson++;
    }
  }
  const map = {
    exp: expTotal,
    areas: areas.length,
    fisica,
    matematica,
    '3d': c3d,
    derive,
    lesson,
  };
  document.querySelectorAll('[data-stat]').forEach(el => {
    const k = el.dataset.stat;
    if (k in map) el.textContent = String(map[k]);
  });
}

function readLastExpId() {
  try {
    const raw = localStorage.getItem(LAST_EXP_KEY);
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw);
      return typeof parsed === 'string' && parsed ? parsed : null;
    } catch {
      return raw.trim() || null;
    }
  } catch {
    return null;
  }
}

function updateResumePill(areas) {
  const pill = document.getElementById('resumePill');
  const titleEl = document.getElementById('resumeTitle');
  if (!pill || !titleEl) return;
  const lastId = readLastExpId();
  if (!lastId) { pill.classList.add('hidden'); return; }
  let found = null;
  for (const a of areas) {
    const hit = a.experiments.find(e => e.id === lastId);
    if (hit) { found = hit; break; }
  }
  if (!found) { pill.classList.add('hidden'); return; }
  pill.href = `app.html?exp=${encodeURIComponent(found.id)}`;
  titleEl.innerHTML = mathHTML(found.title);
  pill.classList.remove('hidden');
}

function matchesExp(exp, area, q) {
  const f = expFlags(exp);
  if (catState.filters.has('3d') && !f.is3d) return false;
  if (catState.filters.has('derive') && !f.hasDerive) return false;
  if (catState.filters.has('lesson') && !f.hasLesson) return false;
  if (!q) return true;
  const badgeWords = [f.is3d ? '3d' : '', f.hasDerive ? 'dimostra' : '', f.hasLesson ? 'lezione' : ''].join(' ');
  const hay = `${exp.title} ${exp.subtitle ?? ''} ${exp.id ?? ''} ${area.title} ${badgeWords}`.toLowerCase();
  return hay.includes(q);
}

function renderCatalog() {
  if (!gridEl || !areasData) return;
  const q = catState.query.trim().toLowerCase();
  const hasFilters = catState.filters.size > 0;
  let html = '';

  for (const a of areasData) {
    const subj = a.subject ?? 'fisica';
    if (catState.subject !== 'all' && subj !== catState.subject) continue;

    const exps = a.experiments.filter(e => matchesExp(e, a, q));
    const soon = (!hasFilters ? (a.soon ?? []).filter(s => !q || `${s} ${a.title}`.toLowerCase().includes(q)) : []);

    if (!exps.length && !soon.length) continue;

    const subjTag = subj === 'matematica' ? 'Matematica' : 'Fisica';
    const countTxt = exps.length
      ? (exps.length === 1 ? '1 modulo' : `${exps.length} moduli`)
      : 'In arrivo';

    html += `<section class="area-block">`;
    html += `<div class="area-head">
      <h3>${esc(a.title)}</h3>
      <span class="area-subj${subj === 'matematica' ? ' is-math' : ''}">${subjTag}</span>
      <span class="area-count">${countTxt}</span>
    </div>`;

    if (exps.length) {
      html += `<div class="exp-cards">`;
      for (const e of exps) {
        const f = expFlags(e);
        const badges = [];
        if (f.is3d) badges.push('<span class="e-badge e-badge-3d">3D</span>');
        if (f.hasDerive) badges.push('<span class="e-badge e-badge-derive">Dimostra</span>');
        if (f.hasLesson) badges.push('<span class="e-badge e-badge-lesson">Lezione</span>');
        html += `<a class="exp-card" href="app.html?exp=${encodeURIComponent(e.id)}">
          <div>
            <div class="exp-card-top">
              <strong>${mathHTML(e.title)}</strong>
              ${badges.length ? `<span class="exp-badges">${badges.join('')}</span>` : ''}
            </div>
            <p class="exp-sub">${mathHTML(e.subtitle ?? '')}</p>
          </div>
          <div class="exp-foot"><span class="exp-arrow" aria-hidden="true">→</span></div>
        </a>`;
      }
      html += `</div>`;
    }

    if (soon.length) {
      html += `<div class="soon-row">
        <span class="soon-lbl">In arrivo:</span>
        ${soon.map(s => `<span class="soon-pill">${mathHTML(s)}</span>`).join('')}
      </div>`;
    }

    html += `</section>`;
  }

  if (!html) {
    const label = catState.query.trim()
      ? `Nessun esperimento trovato per «${esc(catState.query.trim())}».`
      : 'Nessun esperimento corrisponde ai filtri selezionati.';
    html = `<div class="catalog-empty">
      <div>${label}</div>
      <button type="button" id="catResetBtn">Mostra tutti</button>
    </div>`;
  }

  gridEl.innerHTML = html;
  const resetBtn = document.getElementById('catResetBtn');
  if (resetBtn) {
    resetBtn.addEventListener('click', () => {
      catState.subject = 'all';
      catState.filters.clear();
      catState.query = '';
      if (searchEl) searchEl.value = '';
      searchClearEl?.classList.add('hidden');
      syncFilterButtons();
      renderCatalog();
    });
  }
}

function syncFilterButtons() {
  document.querySelectorAll('.subj-btn').forEach(b => {
    const on = b.dataset.subj === catState.subject;
    b.classList.toggle('on', on);
    b.setAttribute('aria-selected', String(on));
  });
  document.querySelectorAll('.f-chip').forEach(b => {
    const on = catState.filters.has(b.dataset.filter);
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', String(on));
  });
}

document.querySelectorAll('.subj-btn').forEach(b => {
  b.addEventListener('click', () => {
    catState.subject = b.dataset.subj;
    syncFilterButtons();
    renderCatalog();
  });
});

document.querySelectorAll('.f-chip').forEach(b => {
  b.addEventListener('click', () => {
    const k = b.dataset.filter;
    if (catState.filters.has(k)) catState.filters.delete(k);
    else catState.filters.add(k);
    syncFilterButtons();
    renderCatalog();
  });
});

if (searchEl) {
  searchEl.addEventListener('input', () => {
    catState.query = searchEl.value;
    searchClearEl?.classList.toggle('hidden', !catState.query.length);
    renderCatalog();
  });
  searchEl.addEventListener('keydown', e => {
    if (e.key === 'Escape' && catState.query) {
      catState.query = '';
      searchEl.value = '';
      searchClearEl?.classList.add('hidden');
      renderCatalog();
    }
  });
}

searchClearEl?.addEventListener('click', () => {
  catState.query = '';
  if (searchEl) { searchEl.value = ''; searchEl.focus?.(); }
  searchClearEl.classList.add('hidden');
  renderCatalog();
});

// Ri-esegue il rendering LaTeX appena KaTeX (defer) è pronto
function rerenderAllMath() {
  renderBentoTex();
  updateStageOverlay();
  if (areasData) {
    updateResumePill(areasData);
    renderCatalog();
  }
}

if (!window.katex) {
  window.addEventListener('load', rerenderAllMath, { once: true });
}

// Dynamic import del registry dopo il primo paint della Hero (FCP istantaneo)
(async () => {
  try {
    const { AREAS } = await import('./experiments/registry.js');
    areasData = AREAS;
    updateStats(AREAS);
    updateResumePill(AREAS);
    renderCatalog();
  } catch (err) {
    if (gridEl) {
      gridEl.innerHTML = `<div class="catalog-empty">Impossibile caricare il catalogo offline. <a href="app.html" style="color:var(--accent)">Apri il laboratorio →</a></div>`;
    }
    console.error('Errore caricamento catalogo:', err);
  }
})();
