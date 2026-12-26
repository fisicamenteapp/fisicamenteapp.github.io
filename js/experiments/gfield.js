import { tn, clamp, niceStep } from '../core/math.js';
import { isDark, palette, drawPlaneGrid, drawPlaneAxes, tex, texBox, rampColor, arrowS } from '../core/manim.js';
import { uq } from '../core/units.js';
import { Stage, C, arrowPx, arrowMag, symVal } from '../core/annot.js';
import { camera3d, orbit3d, axes3d } from '../core/view3d.js';
import * as m3 from '../core/manim3d.js';
import { gravGrid, gravGridReset } from '../core/gravgrid.js';
import { planet } from '../core/grav.js';
import { keyRoom } from '../core/keyroom.js';
import { over, holeOf, pulling, cinema, rsOf, bodyRad as rad, mountHole, unmountHole, holeFrame, drawSky, drawFallingPlane, drawBody, drawRs, bodyColor, drawRays, holeRegime, lensDisc, accretion, shadow } from './gfield-hole.js';

// Campo gravitazionale di una, due o tre masse (unità semplici, G = 1), con una massa di prova che si può lasciar
// andare: il campo si vede con i vettori, le superfici equipotenziali e la traiettoria della massa di prova.
// In Vista 3D una griglia dello spazio cade nelle masse (js/core/gravgrid.js), con un cubo che mostra la marea.
const stage = new Stage();
const G = 1, EPS = 0.05;                       // costante e "ammorbidimento" vicino alle masse
const deg = Math.PI / 180;
const VA = { min: 34, max: 110 };
let SC = 50, CAM = null, k3Last = 0, HOLE = null;   // HOLE: buco nero nascosto (gfield-hole.js), null di norma
let equipCache = { key: '', segs: null };

// Reticolo 3D: colore secondo l'intensità del campo. Con più masse ogni zona ha la tinta della massa che attira di più.
const RAMPS = {
  dark: [['#2f8db0', '#3fb0d2', '#6ad3ea', '#9ff0e6', '#e6fffb'], ['#84413a', '#a85348', '#cf7667', '#f3ac9b', '#ffe6dc'], ['#48693c', '#5c864d', '#7dae6a', '#b2dc9e', '#ecffdf']],
  light: [['#7fb0c8', '#4b96b8', '#1f7ba3', '#0f5f86', '#0a4563'], ['#dc9a8c', '#d0705e', '#c24a3a', '#a03224', '#7a2018'], ['#9dbb88', '#76a05c', '#558439', '#3d6826', '#2b4c19']],
};

const masses = p => [1, 2, 3].map(i => ({ i, m: p['m' + i], x: p['x' + i], y: p['y' + i] })).filter(q => q.m > 0);
const radOf = (p, q) => (holeOf(p) === q.i ? rsOf(q.m) : rad(q.m));
function gAt(p, x, y) {
  let gx = 0, gy = 0, phi = 0;
  for (const q of masses(p)) {
    const dx = q.x - x, dy = q.y - y, r2 = dx * dx + dy * dy + EPS * EPS, r = Math.sqrt(r2);
    gx += G * q.m * dx / (r2 * r); gy += G * q.m * dy / (r2 * r); phi -= G * q.m / r;
  }
  return { gx, gy, g: Math.hypot(gx, gy), phi };
}

export default {
  id: 'gfield',
  sceneVec: ['v'],   // la velocità è già sulla scena: niente simbolo doppio
  dragTune: true,
  title: 'Campo gravitazionale',
  subtitle: 'Vettori, equipotenziali, una massa di prova',
  axes: true,

  params: [
    { key: 'm1', label: 'Massa 1  m₁', unit: 'kg', min: 0, max: 200, step: 0.1, value: 10, tune: true, over: over(1) },
    { key: 'm2', label: 'Massa 2  m₂', unit: 'kg', min: 0, max: 200, step: 0.1, value: 0, tune: true, over: over(2) },
    { key: 'm3', label: 'Massa 3  m₃', unit: 'kg', min: 0, max: 200, step: 0.1, value: 0, tune: true, over: over(3) },
    { key: 'v0', label: 'Velocità della massa di prova v₀', unit: 'm/s', min: 0, max: 20, step: 0.05, value: 1.3 },
    { key: 'phi', label: 'Direzione di v₀', unit: '°', min: -180, max: 180, step: 1, value: 90 },
    { key: 'tMax', label: 'Durata della simulazione', unit: 's', min: 5, max: 120, step: 5, value: 30 },
    { key: 'x1', label: 'x₁', unit: 'm', min: -8, max: 8, step: 0.05, value: 0, hidden: true, tune: true },
    { key: 'y1', label: 'y₁', unit: 'm', min: -6, max: 6, step: 0.05, value: 0, hidden: true, tune: true },
    { key: 'x2', label: 'x₂', unit: 'm', min: -8, max: 8, step: 0.05, value: 2.5, hidden: true, tune: true },
    { key: 'y2', label: 'y₂', unit: 'm', min: -6, max: 6, step: 0.05, value: 0, hidden: true, tune: true },
    { key: 'x3', label: 'x₃', unit: 'm', min: -8, max: 8, step: 0.05, value: 0, hidden: true, tune: true },
    { key: 'y3', label: 'y₃', unit: 'm', min: -6, max: 6, step: 0.05, value: 2.5, hidden: true, tune: true },
    { key: 'px', label: 'x della prova', unit: 'm', min: -8, max: 8, step: 0.05, value: 3, hidden: true },
    { key: 'py', label: 'y della prova', unit: 'm', min: -6, max: 6, step: 0.05, value: 0, hidden: true },
    { key: 'bhWas', label: 'Campo prima del collasso', min: 0, max: 7, step: 1, value: 0, hidden: true, live: true },
    { key: 'showVec', showIf: p => !p.show3d, type: 'toggle', label: 'Vettori del campo', value: true, live: true },
    { key: 'showEquip', showIf: p => !p.show3d, type: 'toggle', label: 'Superfici equipotenziali', value: true, live: true },
    { key: 'show3d', type: 'toggle', label: 'Vista 3D (griglia dello spazio)', value: false, live: true, refit: true },
    { key: 'showRays', showIf: p => !!holeOf(p) && !p.show3d, type: 'toggle', label: 'Raggi di luce', value: false, live: true },
    { key: 'showDisc', showIf: p => !!holeOf(p) && !!p.show3d, type: 'toggle', label: 'Disco di accrescimento', short: 'Disco', value: true, live: true },
    { key: 'showFlow', showIf: p => !!p.show3d, type: 'toggle', label: 'Flusso dello spazio', short: 'Flusso', value: true, live: true },
    { key: 'showCube', showIf: p => !!p.show3d, type: 'toggle', label: 'Cubo di spazio che cade', short: 'Cubo', icon: 'cube', value: true, live: true },
  ],

  presets: [
    { label: 'Orbita ellittica', values: { m1: 10, m2: 0, m3: 0, x1: 0, y1: 0, px: 3, py: 0, v0: 1.3, phi: 90 } },
    { label: 'Orbita circolare', values: { m1: 10, m2: 0, m3: 0, x1: 0, y1: 0, px: 3, py: 0, v0: 1.83, phi: 90 } },
    // v_f = √(2GM/r) = √(20/3) ≈ 2,58 m/s: la massa di prova se ne va e rallenta senza fermarsi.
    { label: 'Velocità di fuga', values: { m1: 10, m2: 0, m3: 0, x1: 0, y1: 0, px: 3, py: 0, v0: 2.58, phi: 90, tMax: 60 } },
    // Una spinta piccola di lato (metà della velocità circolare): la massa di prova cade, manca la massa e risale.
    { label: 'Caduta che manca il bersaglio', values: { m1: 10, m2: 0, m3: 0, x1: 0, y1: 0, px: 3, py: 2, v0: 0.85, phi: 124 } },
    { id: 'two_masses', label: 'Due masse uguali', values: { m1: 10, m2: 10, m3: 0, x1: -2, y1: 0, x2: 2, y2: 0, px: 0, py: 3, v0: 0 } },
    { label: 'Terra e Luna', values: { m1: 16, m2: 2, m3: 0, x1: -1.5, y1: 0, x2: 2.5, y2: 0, px: 1, py: 2, v0: 2.4, phi: 0 } },
    { label: 'Tre masse', values: { m1: 10, m2: 6, m3: 8, x1: -2.5, y1: -1, x2: 2.5, y2: -1, x3: 0, y3: 2.5, px: 3.8, py: 0.5, v0: 2.8, phi: 105 } },
  ],

  view(p) {
    const bh = holeOf(p), pu = pulling();
    if (pu) { const X = p['x' + pu], Y = p['y' + pu]; return { xmin: X - 3.1, xmax: X + 3.4, ymin: Y - 2.2, ymax: Y + 2.2 }; }
    if (bh) {                                  // più vicino, ma con la massa di prova nel quadro
      const X = p['x' + bh], Y = p['y' + bh], rs = rsOf(p['m' + bh]), w = cinema(p) ? 12.3 * rs : Math.max(7.2 * rs, Math.min(8.6, Math.hypot(p.px - X, p.py - Y) + 0.6));
      return { xmin: X - w, xmax: X + w, ymin: Y - 0.7 * w, ymax: Y + 0.7 * w };
    }
    const k = p.show3d ? 0 : keyRoom.slide();   // orbite tra i cursori a sinistra e le formule a destra
    return { xmin: -6, xmax: 6, ymin: -4.2, ymax: 4.2, room: k ? { left: k, right: -k } : null };
  },

  init(p) {
    const v = p.v0, a = p.phi * deg;
    return { t: 0, x: p.px, y: p.py, vx: v * Math.cos(a), vy: v * Math.sin(a), path: [[p.px, p.py]], hit: false, tEnd: p.tMax };
  },

  step(s, dt, p) {
    let left = dt;
    while (left > 1e-9 && !s.hit) {
      const near = Math.min(...masses(p).map(q => Math.hypot(q.x - s.x, q.y - s.y)), 10);
      const h = Math.min(left, Math.max(2e-4, 0.01 * near * near));
      const f = ([x, y, vx, vy]) => { const g = gAt(p, x, y); return [vx, vy, g.gx, g.gy]; };
      const y0 = [s.x, s.y, s.vx, s.vy], k1 = f(y0);
      const k2 = f(y0.map((q, i) => q + h / 2 * k1[i])), k3 = f(y0.map((q, i) => q + h / 2 * k2[i])), k4 = f(y0.map((q, i) => q + h * k3[i]));
      [s.x, s.y, s.vx, s.vy] = y0.map((q, i) => q + h / 6 * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]));
      s.t += h; left -= h;
      const last = s.path[s.path.length - 1];
      if (Math.hypot(s.x - last[0], s.y - last[1]) > 0.03) s.path.push([s.x, s.y]);
      if (masses(p).some(q => Math.hypot(q.x - s.x, q.y - s.y) < radOf(p, q))) s.hit = true;
      if (Math.abs(s.x) > 30 || Math.abs(s.y) > 30) s.hit = true;
    }
  },

  done: s => s.hit || s.t >= s.tEnd,

  sample(s, p) { const g = gAt(p, s.x, s.y), v = Math.hypot(s.vx, s.vy); return { t: s.t, g: g.g, v, E: 0.5 * v * v + g.phi }; },

  graphs: [
    { title: 'Campo nella posizione della prova', series: [{ key: 'g', label: 'g (N/kg)', color: 'weight' }] },
    { title: 'Velocità', series: [{ key: 'v', label: 'v (m/s)', color: 'vel' }] },
    { title: 'Energia per unità di massa', series: [{ key: 'E', label: 'E (J/kg)', color: 'friction' }] },
  ],

  handles(s, p) {
    const pr = (x, y) => (CAM && CAM.tilt(0.001) > 0 ? CAM.p(x, y, 0) : [x, y]);
    const h = masses(p).map(q => { const [x, y] = pr(q.x, q.y); return { id: 'm' + q.i, x, y, r: 24 }; });
    const [px, py] = pr(p.px, p.py);
    h.push({ id: 'probe', x: px, y: py });
    const L = Math.max(arrowPx(p.v0, 20, VA), VA.min) / SC;
    const [vx, vy] = pr(p.px + L * Math.cos(p.phi * deg), p.py + L * Math.sin(p.phi * deg));
    h.push({ id: 'v0', x: vx, y: vy });
    return h;
  },

  drag(id, wx, wy, p) {
    const [x0, y0] = p.show3d && CAM ? CAM.unproject(wx, wy, 0) : [wx, wy];
    const x = clamp(Math.round(x0 * 20) / 20, -8, 8), y = clamp(Math.round(y0 * 20) / 20, -6, 6);
    if (id === 'probe') { p.px = x; p.py = y; return; }
    if (id === 'v0') {
      const dx = x0 - p.px, dy = y0 - p.py;
      p.v0 = clamp(Math.round(arrowMag(Math.hypot(dx, dy) * SC, 20, VA) * 20) / 20, 0, 20);
      if (Math.hypot(dx, dy) * SC > 8) p.phi = Math.round(Math.atan2(dy, dx) / deg);
      return;
    }
    const i = id[1]; p['x' + i] = x; p['y' + i] = y;
  },

  // La massa di prova (1 kg): una forza per ogni massa che la attira; la loro somma è m·g.
  bodies(s, p) {
    const pr = (x, y) => (CAM && CAM.tilt(0.001) > 0 ? CAM.p(x, y, 0) : [x, y]);
    const [bx, by] = pr(s.x, s.y);
    const forces = masses(p).map(q => {
      const dx = q.x - s.x, dy = q.y - s.y, r2 = dx * dx + dy * dy + EPS * EPS, r = Math.sqrt(r2), F = G * q.m / r2;
      return { name: `F_${q.i}`, fx: F * dx / r, fy: F * dy / r, color: q.i === 1 ? 'vel' : q.i === 2 ? 'weight' : 'normal' };
    });
    const g = gAt(p, s.x, s.y);
    return [{ key: 'probe', title: 'la massa di prova (1 kg)', x: bx, y: by, wx: s.x, wy: s.y, z: 0,
      proj: CAM ? (a, b, c) => CAM.p(a, b, c) : null, rPx: 10, m: 1, color: 'text', noResize: true,
      forces, a: [g.gx, g.gy], v: [s.vx, s.vy] }];
  },

  mount(api) { stage.reset(); equipCache = { key: '', segs: null }; gravGridReset(); keyRoom.on(api); HOLE = null; mountHole(api); },
  unmount() { keyRoom.off(); unmountHole(); HOLE = null; },

  drawBackground(ctx, cam, colors) {
    const M = palette(colors);
    if (k3Last > 0.001) {
      ctx.clearRect(0, 0, cam.w, cam.h);
      if (k3Last < 0.1) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, 1 - k3Last / 0.1);
        drawPlaneGrid(ctx, cam, M);
        ctx.restore();
      }
      return;
    }
    ctx.fillStyle = M.bg;
    ctx.fillRect(0, 0, cam.w, cam.h);
    drawPlaneGrid(ctx, cam, M);
  },

  orbit(dx, dy, p) { return orbit3d('gfield', !!p.show3d, dx, dy); },

  draw(P, s, p, ui) {
    keyRoom.begin(P);
    const S = stage.begin(P, ui), M = S.M, cam = P.cam, ctx = P.ctx;
    if (!ui.snapshot) SC = cam.scale;
    const V = camera3d(S, 'gfield', !!p.show3d, (holeOf(p) && p.showDisc ? -79 : -30) * deg, -34 * deg, { up: 'z', tau: holeOf(p) ? 0.7 : 0.32 });   // col disco la camera scende verso il piano
    const k3 = V.k ?? 0;
    if (!ui.snapshot) { CAM = V; k3Last = k3; }
    const ms = masses(p), mTot = ms.reduce((a, q) => a + q.m, 0) || 1;
    const gRef = G * mTot / 9;   // campo a 3 m da tutta la massa: riferimento per colori e frecce
    const g = gAt(p, s.x, s.y);
    const gl = k3 > 0.001 && m3.is3dActive() && !S.snap;
    const h = holeFrame(p, { dt: S.R?.dt ?? 0, still: S.still, snap: S.snap });
    if (!S.snap) HOLE = h;
    if (h) h.V = V;
    const pd = { left: 24, right: 20, bottom: 124, ...cam.padFn?.() }, xEnd = pd.right > 70 && !document.body.classList.contains('insp-open');
    if (!gl && !ui.snapshot) drawPlaneAxes(P, M, { unit: 'm', xEnd });
    if (h) {
      if (!gl) { ctx.save(); ctx.globalAlpha = h.sky; ctx.fillStyle = M.bg; ctx.fillRect(0, 0, cam.w, cam.h); ctx.restore(); }
      drawSky(P, V, h, gl && p.showDisc && h.fall >= 1);
      if (!gl) drawFallingPlane(P, M, h, (x, y) => gAt(p, x, y), ms.map(q => ({ ...q, r: rad(q.m) })));
      if (!gl) keyRoom.veil(P, M.bg, h.sky);
    }

    // Vista 3D: la griglia dello spazio che cade nelle masse.
    if (!gl && !S.snap) gravGridReset();   // alla prossima apertura si tende di nuovo
    if (gl) {
      keyRoom.veil(P, M.bg, k3);
      m3.floor({ up: 'z', step: 2 });
      axes3d(P, V, { origin: [0, 0, 0], lx: 5, ly: 5, lz: 3.2, step: 2, alpha: k3 * 0.26 * (1 - (h?.sky ?? 0)), snap: S.snap });

      // Scala dei colori: il campo ai bordi dell'inquadratura.
      const sep = ms.reduce((a, q) => Math.max(a, ...ms.map(o => Math.hypot(q.x - o.x, q.y - o.y))), 0);
      const R = Math.max(0.46 * cam.h / cam.scale, 1.15 * sep, 3 * rad(mTot));
      const masses3 = ms.map(q => ({ id: q.i, x: q.x, y: q.y, GM: G * q.m, r: h?.i === q.i && h.fall ? h.rs : rad(q.m), ramp: ms.length > 1 ? RAMPS[M.dark ? 'dark' : 'light'][q.i - 1] : null }));
      const pad = cam.padFn?.() ?? { left: 24, bottom: 124 };
      const quiet = ms.map(q => { const [a, c] = V.S(P, q.x, q.y, -rad(q.m)); return [a, c + 22, 46, 8]; });
      quiet.push([pad.left + 100, cam.h - pad.bottom - 66, 100, 44]);
      // Attorno alla massa di prova e alle punte di g e v la griglia si attenua.
      const tip = (ux, uy, n, L, half) => { if (n > 1e-9) { const [a, c] = V.S(P, s.x + ux / n * L, s.y + uy / n * L, 0); quiet.push([a, c, half, half]); } };
      tip(1, 0, 1, 0, 6);
      if (ui.sel !== 'probe') tip(g.gx, g.gy, g.g, arrowPx(g.g, gRef * 4, { min: 34, max: 110 }) / cam.scale, 14);
      const vNow = Math.hypot(s.vx, s.vy);
      tip(s.vx, s.vy, vNow, arrowPx(vNow, 20, VA) / cam.scale, 14);
      if (h && cinema(p) && h.fall > 0.5) quiet.length = ms.length + 1;   // massa di prova e frecce non ci sono: niente vuoto al loro posto
      gravGrid(masses3, { R: 0.46 * cam.h / cam.scale, quiet, dt: Math.min(0.05, S.R?.dt ?? 0), still: S.still, flow: !!p.showFlow, alpha: k3 * (h && p.showDisc ? 1 - (cinema(p) ? 0.74 : 0.55) * h.form : 1), showCube: !!p.showCube && !(h && cinema(p)),
        hole: h ? { x: h.x, y: h.y, rs: h.rs } : null, fall: h?.fall ?? 0, gLo: G * mTot / R ** 2, gHi: 70 * G * mTot / R ** 2, ramp: RAMPS[M.dark ? 'dark' : 'light'][0] });

      // Masse sorgente con alone morbido in tema scuro.
      for (const q of ms) {
        const rq = rad(q.m);
        const col = q.i === 1 ? 'blue' : q.i === 2 ? 'red' : 'green';
        if (h?.i === q.i) {
          lensDisc({ c: [h.x, h.y, 0], rs: h.dark, alpha: h.disc * k3 });
          shadow(P, V, { c: [h.x, h.y, 0], rs: h.rs, disc: 0, ring: p.showDisc ? 0 : h.ring, alpha: k3 });
          if (p.showDisc) accretion({ c: [h.x, h.y, 0], rs: h.rs, time: S.still ? 0 : h.clock, grow: h.form, alpha: k3 * h.sky });
          if (h.light > 0.01) m3.sphere([h.x, h.y, 0], h.size, { color: bodyColor(M, h, col), shade: [0.10, 0.14, 0.46], alpha: h.light * k3 });
          if (h.fall < 0.5) drawRs(P, M, h, k3 * (1 - 2 * h.fall), V);
        } else m3.sphere([q.x, q.y, 0], rq, { color: col, glow: true, alpha: S.born('m' + q.i) * k3 });
        const [sx, sy] = V.S(P, q.x, q.y, -rq);
        if (!(h?.i === q.i && p.showDisc && h.fall > 0.3)) tex(P, sx, sy + 22, symVal(P, `m_${q.i}`, uq('kg', q.m, 1)), { size: 14, color: M.text, halo: M.bg, alpha: 0.90 * k3 });
      }

      if (h && cinema(p) && h.fall > 0.5) return;   // solo il buco nero

      // Scia 3D della massa di prova nel piano equatoriale z = 0 (magenta Manim ben distinto da assi e reticolo).
      const pts3 = s.path.concat([[s.x, s.y]]).map(([x, y]) => [x, y, 0]);
      if (pts3.length > 1) m3.tube(pts3, { color: 'applied', widthPx: 2.8, alpha: 0.95 * k3, fadeTail: true });

      // Vettore campo g nella posizione della sonda.
      const arrowLab = (a, b, label, color) => {
        m3.arrow(a, b, { color, widthPx: 3.0, tipPx: 13, alpha: k3 });
        const [ax, ay] = V.S(P, ...a), [bx, by] = V.S(P, ...b);
        const len = Math.hypot(bx - ax, by - ay);
        if (len > 18) {
          tex(P, bx + (bx - ax) / len * 18, by + (by - ay) / len * 18, `\\vec ${label}`, { size: 17, color: P.col(color), halo: M.bg, alpha: k3 });
        }
      };
      if (ui.sel !== 'probe' && g.g > 1e-9) {
        const L = arrowPx(g.g, gRef * 4, { min: 34, max: 110 }) / cam.scale;
        arrowLab([s.x, s.y, 0], [s.x + g.gx / g.g * L, s.y + g.gy / g.g * L, 0], 'g', 'weight');
      }

      // Massa di prova.
      m3.sphere([s.x, s.y, 0], Math.max(0.10, 6 / cam.scale), { color: 'text', mesh: false, glow: true, alpha: k3 });

      // Velocità iniziale v₀ (o velocità istantanea v durante il moto).
      if (s.t === 0 && p.v0 > 0) {
        const L = arrowPx(p.v0, 20, VA) / cam.scale;
        arrowLab([p.px, p.py, 0], [p.px + L * Math.cos(p.phi * deg), p.py + L * Math.sin(p.phi * deg), 0], 'v_0', 'vel');
      } else if (s.t > 0) {
        const vMag = Math.hypot(s.vx, s.vy);
        if (vMag > 1e-6) {
          const L = arrowPx(vMag, 20, VA) / cam.scale;
          arrowLab([s.x, s.y, 0], [s.x + s.vx / vMag * L, s.y + s.vy / vMag * L, 0], 'v', 'vel');
        }
      }

      if (s.t === 0) for (const h of this.handles(s, p)) if (!(HOLE?.fall && h.id === 'm' + HOLE.i)) P.handle(h.x, h.y, ui.active === h.id);
      return;
    }

    // Equipotenziali: marching squares su una griglia di celle di 14 px, livelli in progressione geometrica.
    if (p.showEquip && ms.length) {
      const key = ms.map(q => `${q.m.toFixed(4)},${q.x.toFixed(4)},${q.y.toFixed(4)}`).join('|') + `|${Math.round(cam.cx * 100)},${Math.round(cam.cy * 100)},${Math.round(cam.scale * 100)},${cam.w},${cam.h}`;
      if (equipCache.key !== key) {
        const cell = 14, nx = Math.ceil(cam.w / cell) + 1, ny = Math.ceil(cam.h / cell) + 1, Vg = new Float64Array(nx * ny);
        for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const [x, y] = cam.toWorld(i * cell, j * cell); Vg[j * nx + i] = gAt(p, x, y).phi; }
        const levels = []; for (let k = 0; k < 14; k++) levels.push(-G * mTot / (0.6 * 1.35 ** k));
        const segs = [];
        for (const L of levels) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
          const a = Vg[j * nx + i], b = Vg[j * nx + i + 1], c = Vg[(j + 1) * nx + i + 1], d = Vg[(j + 1) * nx + i];
          const pts = [];
          const edge = (v1, v2, x1, y1, x2, y2) => { if ((v1 - L) * (v2 - L) < 0) { const t = (L - v1) / (v2 - v1); pts.push([x1 + (x2 - x1) * t, y1 + (y2 - y1) * t]); } };
          const X = i * cell, Y = j * cell;
          edge(a, b, X, Y, X + cell, Y); edge(b, c, X + cell, Y, X + cell, Y + cell);
          edge(c, d, X + cell, Y + cell, X, Y + cell); edge(d, a, X, Y + cell, X, Y);
          if (pts.length >= 2) segs.push(pts[0][0], pts[0][1], pts[1][0], pts[1][1]);
          if (pts.length === 4) segs.push(pts[2][0], pts[2][1], pts[3][0], pts[3][1]);
        }
        equipCache = { key, segs };
      }
      // Le linee sfumano prima delle formule: i tratti si raggruppano per trasparenza, in ottavi.
      ctx.save(); ctx.strokeStyle = M.vec.acc; ctx.lineWidth = 1.1;
      const segs = equipCache.segs, a0 = 0.5 * S.grow('equip', 0.8) * (h?.calm ?? 1), groups = Array.from({ length: 9 }, () => []);
      for (let k = 0; k < segs.length; k += 4) groups[Math.round(8 * keyRoom.fade(P, segs[k], segs[k + 1]))].push(k);
      for (let q = 1; q <= 8; q++) {
        if (!groups[q].length) continue;
        ctx.globalAlpha = a0 * q / 8; ctx.beginPath();
        for (const k of groups[q]) { ctx.moveTo(segs[k], segs[k + 1]); ctx.lineTo(segs[k + 2], segs[k + 3]); }
        ctx.stroke();
      }
      ctx.restore();
    }

    // Scritta di ogni massa: sotto il disco, oppure sopra se sotto finirebbe sui numeri degli assi o su un'altra massa.
    // Le frecce del campo che ci cadrebbero sopra non si disegnano. Conta solo ciò che sta fermo: durante il moto niente salta.
    const discPx = q => (h?.i === q.i && h.fall ? 2.6 * h.dark : rad(q.m)) * cam.scale, [ox, oy] = cam.toScreen(0, 0), tick = niceStep(80 / cam.scale) * cam.scale;
    const labels = ms.map(q => {
      const [a, b] = P.S(q.x, q.y), src = symVal(P, `m_${q.i}`, uq('kg', q.m, 1)), hw = texBox(P, src, 14).w / 2, d = discPx(q) + 16;
      const onY = y => { const k = Math.round((oy - y) / tick); return k !== 0 && Math.abs(oy - k * tick - y) < 14 && a - hw < ox && a + hw > ox - 30; };
      const busy = y => (!ui.snapshot && (Math.abs(y - (oy + 16)) < 15 || onY(y))) || ms.some(o => { if (o === q) return false; const [c, e] = P.S(o.x, o.y), r = discPx(o); return Math.abs(c - a) < hw + r && Math.abs(e - y) < 9 + r; });
      return { a, y: busy(b + d) && !busy(b - d) ? b - d : b + d, src, hw };
    });
    const cond = !ui.snapshot && this.regime(s, p);   // in basso a sinistra c'è la condizione
    const onLabel = (a, b, dx, dy) => (cond && a < pd.left + 215 && Math.abs(b - (cam.h - pd.bottom - 58)) < 46) || (xEnd && !ui.snapshot && Math.abs(b - oy) < 18 && Math.abs(a - (cam.w - pd.right + 24)) < 40) || labels.some(l => Math.abs(a - l.a) < l.hw + Math.abs(dx) + 5 && Math.abs(b - l.y) < 12 + Math.abs(dy));

    // Vettori del campo su una griglia di 64 px: verso le masse, colore e lunghezza secondo l'intensità.
    if (p.showVec && ms.length) {
      const step = 64, g0 = S.grow('vec', 0.8), calm = h?.calm ?? 1;
      for (let b = step / 2; b < cam.h; b += step) for (let a = step / 2; a < cam.w; a += step) {
        const vis = keyRoom.fade(P, a, b);
        if (vis < 0.03) continue;
        const [x, y] = cam.toWorld(a, b);
        if (ms.some(q => Math.hypot(q.x - x, q.y - y) < rad(q.m) + 0.25)) continue;
        const gv = gAt(p, x, y), L = Math.min(32, 14 + 18 * Math.sqrt(Math.min(1, gv.g / (gRef * 4)))) * g0;
        if (gv.g < 1e-9 || L < 2 || onLabel(a, b, gv.gx / gv.g * L / 2, gv.gy / gv.g * L / 2)) continue;
        const col = rampColor(M, gv.g, gRef / 20, gRef * 6);
        arrowS(ctx, a - gv.gx / gv.g * L / 2, b + gv.gy / gv.g * L / 2, a + gv.gx / gv.g * L / 2, b - gv.gy / gv.g * L / 2, col, { width: 2.4, tip: 9, alpha: 0.9 * vis * calm });
      }
    }

    // Le masse.
    for (const q of ms) {
      const col = q.i === 1 ? 'blue' : q.i === 2 ? 'red' : 'green';
      if (h?.i === q.i) {
        if (p.showRays && h.fall >= 1) { drawRays(P, M, h, S.grow('rays', 0.8)); keyRoom.veil(P, M.bg, 1); }
        drawBody(P, M, h, col, S.born('m' + q.i));
      } else planet(P, q.x, q.y, rad(q.m) * cam.scale, col, { alpha: S.born('m' + q.i) });
    }
    for (const l of labels) tex(P, l.a, l.y, l.src, { size: 14, color: M.text, halo: M.bg, alpha: 0.95 });

    // Traiettoria e massa di prova, con il campo nel punto in cui si trova.
    P.line(s.path.concat([[s.x, s.y]]), { color: 'applied', width: 2.4, alpha: 0.92 });
    const [a, b] = P.S(s.x, s.y);
    if (ui.sel !== 'probe' && g.g > 1e-9) {
      const L = arrowPx(g.g, gRef * 4, { min: 34, max: 110 }) / cam.scale;
      P.arrow(s.x, s.y, s.x + g.gx / g.g * L, s.y + g.gy / g.g * L, { color: 'weight', key: 'g', width: 3, label: 'g' });
    }
    ctx.save(); ctx.fillStyle = M.text; ctx.beginPath(); ctx.arc(a, b, 5.5, 0, 7); ctx.fill(); ctx.restore();
    if (s.t === 0 && p.v0 > 0) {
      const L = arrowPx(p.v0, 20, VA) / cam.scale;
      P.arrow(p.px, p.py, p.px + L * Math.cos(p.phi * deg), p.py + L * Math.sin(p.phi * deg), { color: 'vel', key: 'v0', width: 3, label: 'v_0' });
    }
    if (s.t === 0) for (const h of this.handles(s, p)) if (!(HOLE?.fall && h.id === 'm' + HOLE.i)) P.handle(h.x, h.y, ui.active === h.id);
  },

  // Condizione mostrata sulla scena: il segno dell'energia della massa di prova (si conserva: le masse sono fisse).
  regime(s, p) {
    if (holeOf(p) && HOLE?.fall >= 1) return holeRegime(p, holeOf(p), s, (isDark() ? palette({ bg: '#0b0b0d' }) : palette({ bg: '#f6f3ea' })).vec.tension);
    if (HOLE) return null;
    if (s.hit || !masses(p).length) return null;
    const phi = gAt(p, s.x, s.y).phi, E = 0.5 * (s.vx ** 2 + s.vy ** 2) + phi, tex = `E=\\frac{v^2}{2}+\\varphi=${tn(E, 2)}`;
    if (Math.abs(E) < 0.01 * Math.abs(phi)) return { key: 'esc', color: 'friction', title: '\\text{Alla velocità di fuga}', why: 'E\\approx 0' };
    return E < 0
      ? { key: 'bound', color: 'normal', title: '\\text{Massa legata}', why: `${tex}<0` }
      : { key: 'free', color: 'applied', title: '\\text{Ha energia per andarsene}', why: `${tex}>0` };
  },

  formulas(s, p) {
    const g = gAt(p, s.x, s.y), ms = masses(p);
    return [
      { h: 'Campo di una massa puntiforme' },
      { key: true, tex: `${C('weight', 'g')}=\\dfrac{G M}{r^2}\\qquad ${C('acc', '\\varphi')}=-\\dfrac{G M}{r}\\qquad (G=1)` },
      { h: 'Sovrapposizione' },
      { tex: `\\vec g=${ms.map(q => `\\vec g_{${q.i}}`).join('+') || '\\vec 0'}` },
      { h: 'Nella posizione della massa di prova' },
      { key: true, tex: `${C('weight', '|\\vec g|')}=${uq('N/kg', g.g, 3)}\\qquad ${C('acc', '\\varphi')}=${uq('J/kg', g.phi, 3)}` },
      { tex: `\\vec g=(${tn(g.gx, 3)};\\ ${tn(g.gy, 3)})\\ \\mathrm{N/kg}` },
      s.hit && { tex: `\\text{la massa di prova è caduta su una massa (o è uscita dalla scena)}`, cls: 'warn' },
    ].filter(Boolean);
  },

  theory: `
<h2>Campo gravitazionale</h2>
<p>Una massa $M$ modifica lo spazio attorno a sé: qualunque altra massa $m$ messa in un punto sente una forza $\\vec F = m\\,\\vec g$. Il vettore $\\vec g$ è il <b>campo gravitazionale</b> in quel punto e si misura in N/kg (cioè in m/s²): è l'accelerazione che avrebbe un corpo lasciato libero lì.</p>
$$g = \\frac{G M}{r^2} \\qquad \\text{diretto verso la massa}$$
<p>Vicinissimo al centro di una massa (meno di qualche decimo di unità) la simulazione attenua un po' il campo, per evitare valori infiniti: lì $g$ risulta minore di $GM/r^2$.</p>
<p>Sulla superficie terrestre $g \\approx 9{,}81$ N/kg.</p>

<h3>Più masse: la sovrapposizione</h3>
<p>Il campo di più masse è la <b>somma vettoriale</b> dei campi di ciascuna. Tocca la massa di prova: il suo diagramma di corpo libero mostra una forza per ogni massa, e la loro somma è $m\\,\\vec g$. Tra due masse uguali c'è un punto in cui i due campi si annullano.</p>

<h3>Potenziale e superfici equipotenziali</h3>
<p>Il <b>potenziale</b> gravitazionale è l'energia potenziale per unità di massa: $\\varphi = -GM/r$ (zero all'infinito, negativo ovunque). Le linee gialle uniscono i punti con lo stesso potenziale: muoversi lungo una di esse non costa lavoro. Il campo è sempre <b>perpendicolare</b> alle equipotenziali e punta verso potenziali più bassi, come l'acqua che scende lungo la massima pendenza.</p>

<h3>Velocità di fuga</h3>
<p>L'energia per unità di massa della massa di prova, $E = \\tfrac12 v^2 + \\varphi$, si conserva. Se $E < 0$ resta legata e torna indietro; se $E \\ge 0$ si allontana per sempre. Il confine è la <b>velocità di fuga</b>:</p>
$$v_f = \\sqrt{\\frac{2 G M}{r}} = \\sqrt2\\,v_c$$

<h3>Vista 3D: la griglia che cade nella massa</h3>
<p>Immagina di riempire lo spazio con una griglia di punti e di lasciarli cadere. Ognuno si sposta verso le masse secondo il campo $\\vec g$ del punto in cui si trova; dopo un tempo breve $\\tau$:</p>
$$\\vec u \\approx \\tfrac12\\,\\vec g\\,\\tau^2$$
<p>Da lontano la griglia arriva quasi dritta. Più si avvicina più $\\vec g$ cresce: le linee accelerano, si piegano, si allungano e finiscono dentro la massa, mentre altre arrivano da fuori. Aumenta la massa: la griglia comincia a cedere da più lontano. Con più masse $\\vec g$ è la somma dei loro campi, e la tinta dice quale massa attira di più in quella zona: sul confine le linee si dividono.</p>
<p><b>La marea.</b> Segui il cubo che cade. Il lato vicino alla massa è attirato più di quello lontano, perciò il cubo si <b>allunga</b> verso la massa. I lati si spostano tutti verso lo stesso centro, perciò si avvicinano e il cubo si <b>stringe</b>. Se un lato è lungo $L$, per spostamenti piccoli:</p>
$$\\frac{\\Delta L}{L} \\approx +\\frac{G M \\tau^2}{r^3}\\ \\text{ verso la massa} \\qquad \\frac{\\Delta L}{L} \\approx -\\frac{G M \\tau^2}{2 r^3}\\ \\text{ di lato}$$
<p>Si allunga il doppio di quanto si stringe in ciascuna delle due direzioni laterali: per la marea la forma cambia, il volume no.</p>
<p class="note"><i>Che cosa è vero e che cosa è disegno.</i> È la gravità di Newton: a deformarsi è una griglia di punti immaginari, non lo spazio stesso. La deformazione segue le linee del campo ed è quella della marea; la sua intensità è scelta per vedersi bene, e con masse grandi $\\tau$ è più breve. Il lento avvicinarsi della griglia da lontano, che la rimpicciolisce tutta, serve invece a tenerla in moto senza che ricominci mai: non è una caduta calcolata. In relatività generale la marea resta la parte della gravità che non sparisce nemmeno per chi cade insieme alla griglia: è il segno della curvatura.</p>
<p>Trascina per girare la scena. «Flusso» ferma la griglia, «Cubo» toglie il cubo.</p>

<h3>Quando nemmeno la luce esce</h3>
<p>La velocità di fuga dalla superficie di un corpo cresce se il corpo si <b>rimpicciolisce</b>, anche a massa uguale. Quando arriva alla velocità della luce $c$, il raggio vale</p>
$$r_s = \\frac{2 G M}{c^2} \\qquad \\text{raggio di Schwarzschild}$$
<p>(la formula di Newton dà per caso lo stesso risultato della relatività generale). Un corpo chiuso dentro il proprio $r_s$ è un <b>buco nero</b>. Non conta solo la massa: conta quanto è <b>compatto</b>, cioè quanta massa sta in quanto spazio. Ci si arriva in due modi. Con il Sole: a massa uguale, lo si schiaccia entro circa 3 km; oppure, tenendo il suo raggio, ci si mettono dentro circa 236 000 masse solari.</p>
<p>Qui succede nel secondo modo. Continuando a tirare la massa oltre il massimo il raggio del corpo resta fermo, la densità cresce e con lei $r_s$: è il cerchio viola che si allarga all'interno. Il corpo cede un attimo prima che il cerchio tocchi la superficie: nessuna pressione può reggere un corpo fermo di densità uniforme più piccolo di $\\tfrac98\\,r_s$ (<b>limite di Buchdahl</b>). Da lì in poi il raggio che conta è $r_s$, e se la massa cresce ancora cresce con lei.</p>
<p><b>Fuori non cambia niente.</b> Il campo all'esterno dipende solo dalla massa: se il Sole diventasse un buco nero, la Terra continuerebbe la stessa orbita, al buio. Un buco nero non risucchia tutto; solo chi arriva entro pochi $r_s$ non trova più orbite stabili.</p>
<p><b>La luce curva.</b> Un raggio che passa lontano, a distanza $b$, devia di $2 r_s/b$. A $1{,}5\\,r_s$ potrebbe girare in tondo; i raggi mirati a meno di $\\tfrac{3\\sqrt3}{2}\\,r_s \\approx 2{,}6\\,r_s$ cadono dentro: è il disco nero che si vede. Il filo chiaro sul bordo è luce che ha girato attorno per oltre mezzo giro, e una stella dietro il buco nero si vede due volte, da una parte e dall'altra.</p>
<p><b>Il disco luminoso</b> (Vista 3D) è materia che gira attorno al buco nero e si scalda. È piatto: l'arco sopra l'ombra è la sua parte <i>dietro</i>, che si vede perché i raggi passano sopra e curvano verso di noi; quello sotto è la faccia inferiore. Comincia a $3\\,r_s$, l'ultima orbita stabile.</p>
<p class="note"><i>Che cosa è semplificato.</i> Qui $G = 1$ e la luce va a $c = 40$ m/s, così il corpo cede a circa 501 kg, con $r_s = 0{,}63$ m. Il raggio è bloccato apposta: fino a 200 kg i corpi si disegnano più grandi se hanno più massa, solo per distinguerli; oltre, la massa si accumula nello stesso volume. Un corpo così compatto apparirebbe più grande, perché la luce curva: qui si disegna il suo raggio vero. Stelle, ombra e disco vengono dalle traiettorie vere dei fotoni attorno a una massa che non ruota; colori e filamenti del disco sono di fantasia, e la differenza di luce tra il lato che si avvicina e quello che si allontana è attenuata. La griglia e la massa di prova seguono Newton, che vicino a $r_s$ non basta più. Un collasso vero non torna indietro: qui basta riabbassare la massa.</p>

<h3>Prova con la simulazione</h3>
<ol>
  <li>Con «Due masse uguali», trova il punto di campo nullo. È di equilibrio stabile?</li>
  <li>Lascia andare la massa di prova da ferma: la traiettoria segue i vettori del campo?</li>
  <li>Con «Orbita circolare», cambia di poco la velocità iniziale: che forma prende l'orbita?</li>
  <li>Con «Velocità di fuga», guarda il grafico dell'energia: resta a zero, e la massa di prova rallenta senza mai tornare indietro.</li>
  <li>Con «Terra e Luna», dove si trova il punto in cui le due attrazioni si bilanciano? È più vicino alla Terra o alla Luna?</li>
</ol>

<h3>Esercizi</h3>
<details><summary>1. Quanto vale $g$ a un'altezza pari al raggio terrestre?</summary>
<p>A distanza $2R$ dal centro: $g = 9{,}81/4 \\approx 2{,}45$ N/kg.</p></details>
<details><summary>3. Quanto vale la velocità di fuga dalla superficie terrestre ($g = 9{,}81$ N/kg, $R = 6370$ km)?</summary>
<p>$v_f = \\sqrt{2GM/R} = \\sqrt{2 g R} = \\sqrt{2 \\cdot 9{,}81 \\cdot 6{,}37 \\cdot 10^6} \\approx 11{,}2$ km/s.</p></details>
<details><summary>2. Due masse uguali $M$ distano $d$. Quanto vale il campo nel punto medio? E a metà sull'asse, a distanza $d/2$ dalla congiungente?</summary>
<p>Nel punto medio è nullo. Sull'asse i due contributi hanno componenti lungo l'asse che si sommano: $g = 2 \\cdot \\frac{GM}{d^2/2} \\cdot \\frac{\\sqrt2}{2} = \\frac{2\\sqrt2\\,GM}{d^2}$.</p></details>
`,
};
