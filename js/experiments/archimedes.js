import { rk4, tn, clamp } from '../core/math.js';
import { mixHex, tex, texBox, flatFill, palette } from '../core/manim.js';
import { forceScale, scaleBar } from '../core/forces.js';
import { camera3d, background3d, orbit3d } from '../core/view3d.js';
import { solidScene } from '../core/solid3d.js';
import { fluidTank, liquid } from '../core/fluid3d.js';
import { line as line3 } from '../core/manim3d.js';
import { uq } from '../core/units.js';
import { Stage, C, brace, symVal, rate01, CT } from '../core/annot.js';
import { chartRight } from '../core/osc.js';

const stage = new Stage(), back = background3d('archimedes', { default3d: true, labels: false });
const lessonOn = () => ['guided', 'lesson', 'deriving', 'clean-capture'].some(c => document.body.classList.contains(c));
const guided = () => document.body.classList.contains('guided');
const narrow = () => typeof innerWidth === 'number' && innerWidth <= 680;   // formule sopra la scena, non di fianco
let view3 = null, ink = null;      // ultima camera 3D e palette, per toccare e trascinare a camera girata
// Frecce accese all'inizio: solo quelle che decidono il moto. Le altre si accendono dai simboli accanto al cubo.
const on = new Set(['P', 'SA', 'N']);
const lit = id => (lessonOn() ? ['P', 'SA', 'N'].includes(id) : on.has(id));
const at3 = (x, y, z = 0) => (view3 ? view3.p(x, y, z) : [x, y]);
const TRACE_DT = 1 / 60;

// Vasca a sezione quadrata (lato W_t = 1,40 m → area A_t = 1,96 m²), centrata in x = 0 con fondo interno a y = 0.
const WT = 1.4;
const AT = WT * WT;
const WALL_T = 0.045;

// Altezza delle pareti della vasca: lascia sempre un margine sopra il livello massimo del liquido.
const tankHeight = p => Math.max(1.65, p.H0 + (p.L ** 3) / AT + 0.28);

// Calcolo esatto accoppiato tra quota della base del cubo y >= 0, livello del liquido y_liq e altezza immersa h_imm.
// Il volume di liquido V_f0 = A_t * H0 resta rigorosamente costante; le tre regioni si raccordano con continuità.
function fluidState(y, p) {
  const L = p.L;
  const Ab = L * L;
  const V = Ab * L;
  const yFull = p.H0 + V / AT;
  let yLiq, hImm;
  if (y >= p.H0) {
    yLiq = p.H0;
    hImm = 0;
  } else if (y + L <= yFull) {
    yLiq = yFull;
    hImm = L;
  } else {
    yLiq = (AT * p.H0 - Ab * y) / (AT - Ab);
    hImm = clamp(yLiq - y, 0, L);
  }
  const Vimm = Ab * hImm;
  return { yLiq, hImm, Vimm, V, Ab, frac: Vimm / V };
}

// Forze e stato dinamico del cubo alla quota y (con y >= 0) e velocità verticale vy.
// In dinamica si include la massa aggiunta idrodinamica (0.5 * ρ_f * V_imm) per evitare accelerazioni
// irrealistiche quando ρ_c << ρ_f; all'equilibrio statico contano solo P = m g e S_A = ρ_f V_imm g.
function evalForces(y, vy, p) {
  const yC = Math.max(0, y);
  const fs = fluidState(yC, p);
  const m = p.rhoc * fs.V;
  const mEff = m + 0.5 * p.rhof * fs.Vimm;
  const P = m * p.g;
  const SA = p.rhof * fs.Vimm * p.g;

  let Fv = 0;
  if (fs.hImm > 0) {
    const cLin = 0.35 * Math.sqrt(p.g * p.L) * p.rhof * fs.Ab * (0.15 + 0.85 * fs.frac);
    const cQuad = 0.55 * p.rhof * fs.Ab * (0.2 + 0.8 * fs.frac);
    Fv = -cLin * vy - cQuad * vy * Math.abs(vy);
  } else {
    Fv = -0.02 * m * vy;
  }

  const resting = yC <= 1e-6 && Math.abs(vy) < 0.02 && SA <= P;
  const N = resting ? Math.max(0, P - SA) : 0;
  const ay = resting ? 0 : (-P + SA + Fv) / mEff;

  return { fs, m, mEff, P, SA, Fv: resting ? 0 : Fv, N, ay, resting };
}

// Colore del cubo in base alla densità ρ_c (legno, ghiaccio, plastica/acqua, metallo).
function blockColors(M, rhoc) {
  const dark = M.dark;
  let base;
  if (rhoc < 820) {
    base = M.body.wood;
  } else if (rhoc <= 960) {
    base = mixHex(M.body.blue, dark ? '#d8eef8' : '#b7e2f5', 0.45);
  } else if (rhoc < 2000) {
    base = M.body.green;
  } else {
    base = dark ? '#7e8694' : '#7b828e';
  }
  return { base, edge: base };
}

// Colore del fluido in base alla densità ρ_f (dall'acqua azzurra al mercurio argenteo).
function fluidColors(M, rhof) {
  const dark = M.dark;
  const water = dark ? '#29ABCA' : '#238bb5';
  const mercury = dark ? '#98a3b3' : '#758294';
  const k = clamp((rhof - 1600) / 3000, 0, 1);
  const fill = mixHex(water, mercury, k);
  const surface = mixHex(fill, dark ? '#ffffff' : '#113a4f', dark ? 0.38 : 0.22);
  const alpha = k > 0.3 ? (dark ? 0.34 : 0.38) : (dark ? 0.22 : 0.24);
  return { fill, surface, alpha };
}

/* ---------------- Modello pieno ---------------- */

const FLOOR = -0.07;   // suolo sotto la vasca: il fondo è una lastra piena
// Il materiale dice la densità: legno, ghiaccio, plastica, metallo.
function material(M, rhoc) {
  if (rhoc < 820) return { color: M.dark ? '#b98a57' : '#c2935c', mat: 'wood' };
  if (rhoc <= 960) return { color: M.dark ? '#a9d3e6' : '#b4dcec', mat: 'ice' };
  return rhoc < 2000 ? { color: 'green' } : { color: M.dark ? '#a6afbd' : '#8f959f', mat: 'metal' };
}
const cube = (y, L, kz) => ({ c: [0, y + L / 2, 0], s: [L * kz, L * kz, L * kz] });
function solids(p, body, M) {
  return { unit: 0.42, floor: FLOOR, far: 9, boxes: [{ ...body, ...material(M, p.rhoc) }, { c: [0, FLOOR / 2, 0], s: [WT + 2 * WALL_T, -FLOOR, WT + 2 * WALL_T], color: 'solid' }] };
}

// Freccia con il nome (e il valore, a cubo toccato) in punta.
function arrow(P, S, key, x, y, dy, color, label, sd = 1) {
  if (Math.abs(dy) * P.cam.scale < 3) return;
  P.arrow(x, y, x, y + dy, { color, key, width: 3.6 });
  if (S.snap) return;
  const [a, b] = P.S(x, y + dy), B = texBox(P, label, 17);
  tex(P, a + sd * (B.w / 2 + 12), b + (dy > 0 ? 2 : -2), label, { size: 17, color: P.M.vec[color], halo: P.M.bg, alpha: rate01(S.grow('arr:' + key)) });
}

// Peso e spinta partono dallo stesso punto, nella stessa scala: a occhio si vede quale vince. La scala non cambia durante il moto.
function forces(P, S, p, ui, ev, y, vy, L) {
  const full = p.rhof * ev.fs.V * p.g, top = full < 1.75 * ev.P ? Math.max(ev.P, Math.min(full, 1.25 * ev.P)) : Math.max(ev.P, ev.SA, evalForces(p.y0, 0, p).SA);
  const fs = forceScale(S, [top]), k = fs.k / P.cam.scale, cy = y + L / 2, sep = ev.N > 1e-4 ? 0.3 * L : 0;
  const nm = (sym, F, vec = `\\vec{${sym}}`) => (ui.sel ? `${sym}=${uq('N', Math.abs(F), Math.abs(F) < 100 ? 1 : 0)}` : vec);
  if (lit('P')) arrow(P, S, 'P', 0, cy, -ev.P * k, 'weight', nm('P', ev.P));
  if (lit('SA')) arrow(P, S, 'SA', -sep, cy, ev.SA * k, 'normal', nm('S_A', ev.SA), sep ? -1 : 1);
  if (lit('N')) arrow(P, S, 'N', sep, 0, ev.N * k, 'tension', nm('N', ev.N));
  if (lit('Fv') && Math.abs(ev.Fv) > 1e-3 * ev.P) arrow(P, S, 'Fv', -0.36 * L, cy, ev.Fv * k, 'friction', nm('F_v', ev.Fv), -1);
  const R = ev.N > 0 ? 0 : ev.SA - ev.P + ev.Fv;
  if (lit('sum') && Math.abs(R) > 1e-3 * ev.P) arrow(P, S, 'sum', L / 2 + 0.08, cy, R * k, 'acc', nm('\\Sigma F', R, '\\Sigma\\vec F'));
  if (lit('v') && Math.abs(vy) > 1e-3) arrow(P, S, 'v', -L / 2 - 0.08, cy, vy * 0.35, 'vel', ui.sel ? `v=${uq('m/s', Math.abs(vy))}` : '\\vec v', -1);
  if (!S.snap && !lessonOn()) scaleBar(P, fs, { alpha: 0.9 });
}

// Pressione sulle facce: frecce lunghe quanto la profondità del punto in cui premono.
function pressure(P, S, y, L, fs, color) {
  const g = S.grow('press', 0.8), h = L / 2, put = (x, yy, dx, dy) => { const l = 0.36 * (fs.yLiq - yy) * g; if (l * P.cam.scale > 5) P.arrow(x - dx * l, yy - dy * l, x, yy, { color, width: 2.6 }); };
  for (const s of [-1, 1]) { put(s * 0.33 * L, y, 0, 1); put(s * 0.33 * L, y + L, 0, -1); for (const q of [0.2, 0.8]) put(s * h, y + q * L, -s, 0); }
}

const ARCHIMEDES = {
  id: 'archimedes',
  title: 'Spinta di Archimede',
  subtitle: 'Galleggiamento, equilibrio e affondamento',

  drawBackground(ctx, cam, colors) {
    if (ctx.canvas.isConnected) { back(ctx, cam, colors); return; }
    ctx.fillStyle = palette(colors).bg; ctx.fillRect(0, 0, cam.w, cam.h);   // istantanee: disegno piatto su fondo pieno
  },
  orbit(dx, dy, p) { return orbit3d('archimedes', !!p.show3d, dx, dy); },
  axes: true,

  params: [
    { key: 'rhoc', label: 'Densità del corpo ρc', short: 'ρc', unit: 'kg/m³', min: 100, max: 15000, step: 25, value: 600, quick: true, tune: true, inView: true },
    { key: 'rhof', label: 'Densità del fluido ρf', short: 'ρf', unit: 'kg/m³', min: 500, max: 13600, step: 25, value: 1000, quick: true, tune: true, inView: true },
    { key: 'L', label: 'Lato del cubo L', short: 'L', unit: 'm', min: 0.15, max: 0.70, step: 0.05, value: 0.40, quick: true, tune: true },
    { key: 'H0', label: 'Livello iniziale fluido H₀', unit: 'm', min: 0.50, max: 1.80, step: 0.05, value: 1.00, tune: true },
    { key: 'y0', label: 'Quota iniziale base y₀', unit: 'm', min: 0.00, max: 2.00, step: 0.02, value: 0.85 },
    { key: 'g', label: 'Gravità g', unit: 'm/s²', min: 1, max: 25, step: 0.01, value: 9.81, tune: true },
    { key: 'tMax', label: 'Durata della simulazione', unit: 's', min: 5, max: 60, step: 5, value: 15 },
    { key: 'show3d', type: 'toggle', label: 'Vista 3D', value: true, live: true, refit: true },
    { key: 'showForces', type: 'toggle', label: 'Forze sul corpo', short: 'Forze', icon: 'buoyancy', value: true, live: true },
    { key: 'showDisplaced', type: 'toggle', label: 'Livello a riposo H₀ e volume immerso', value: true, live: true },
    { key: 'showPress', type: 'toggle', label: 'Pressione sulle facce', value: false, live: true },
    { key: 'showTrace', type: 'toggle', label: 'Grafico quota y(t)', value: false, live: true, refit: true },
  ],

  presets: [
    { label: 'Legno in acqua (ρc = 600)', values: { rhoc: 600, rhof: 1000, L: 0.40, H0: 1.00, y0: 0.85, g: 9.81 } },
    { label: 'Iceberg in mare (917 e 1025 kg/m³)', values: { rhoc: 917, rhof: 1025, L: 0.45, H0: 1.15, y0: 0.80, g: 9.81 } },
    { label: 'Equilibrio indifferente (ρc = ρf)', values: { rhoc: 1000, rhof: 1000, L: 0.40, H0: 1.15, y0: 0.25, g: 9.81 } },
    { label: 'Ferro in acqua (affonda)', values: { rhoc: 7800, rhof: 1000, L: 0.35, H0: 1.10, y0: 0.90, g: 9.81 } },
    { label: 'Ferro nel mercurio (galleggia)', values: { rhoc: 7800, rhof: 13600, L: 0.35, H0: 1.00, y0: 0.85, g: 9.81 } },
  ],

  view(p) {
    const ymax = Math.max(tankHeight(p) + 0.22, p.y0 + p.L + 0.35);
    if (p.show3d) {   // la vasca ha una profondità: davanti scende e si allarga
      const room = narrow() && (guided() || !document.body.classList.contains('insp-open')) ? { top: 150 } : null;
      return { xmin: p.showTrace ? (narrow() ? -1.85 : -1.5) : -1.3, xmax: p.showTrace ? 2.95 : 1.3, ymin: -0.5, ymax: ymax + 0.12, room };
    }
    if (p.showTrace) return { xmin: -1.15, xmax: 2.85, ymin: -0.28, ymax };
    return { xmin: -1.35, xmax: 1.35, ymin: -0.28, ymax };
  },

  init(p) {
    const y0 = Math.max(0, p.y0);
    return { t: 0, y: y0, vy: 0, tEnd: p.tMax, trace: [[0, y0]] };
  },

  step(s, dt, p) {
    const ev0 = evalForces(s.y, s.vy, p);
    let y = s.y;
    let vy = s.vy;

    if (!ev0.resting) {
      const f = ([yy, vv]) => [vv, evalForces(yy, vv, p).ay];
      [y, vy] = rk4([s.y, s.vy], dt, f);

      if (y <= 0) {
        y = 0;
        const fs0 = fluidState(0, p);
        if (vy < 0) {
          vy = fs0.hImm > 0 ? -0.12 * vy : -0.25 * vy;
        }
        if (Math.abs(vy) < 0.02 && p.rhof * fs0.Vimm * p.g <= p.rhoc * fs0.V * p.g) {
          vy = 0;
        }
      }
    } else {
      y = 0;
      vy = 0;
    }

    s.y = y;
    s.vy = vy;
    s.t += dt;
    if (s.t - s.trace[s.trace.length - 1][0] >= TRACE_DT - 1e-9) {
      s.trace.push([s.t, s.y]);
    }
  },

  done: s => s.t >= s.tEnd,

  sample(s, p) {
    const ev = evalForces(s.y, s.vy, p);
    return {
      t: s.t,
      y: s.y,
      yLiq: ev.fs.yLiq,
      SA: ev.SA,
      P: ev.P,
      frac: ev.fs.frac * 100,
    };
  },

  graphs: [
    {
      title: 'Quote',
      series: [
        { key: 'y', label: 'base cubo y (m)', color: 'vel' },
        { key: 'yLiq', label: 'livello liquido y_liq (m)', color: 'normal', dash: [5, 4] },
      ],
    },
    {
      title: 'Forze',
      series: [
        { key: 'SA', label: 'spinta S_A (N)', color: 'normal' },
        { key: 'P', label: 'peso P (N)', color: 'weight' },
      ],
    },
    {
      title: 'Volume immerso',
      series: [{ key: 'frac', label: 'frazione immersa (%)', color: 'acc' }],
    },
  ],

  // Il blocco per il diagramma di corpo libero: peso, spinta di Archimede, eventuale normale dal fondo e attrito viscoso.
  bodies(s, p, { scale }) {
    const fresh = s.t === 0;
    const y = fresh ? p.y0 : s.y;
    const vy = fresh ? 0 : s.vy;
    const ev = evalForces(y, vy, p);
    const forces = [{ name: 'P', fx: 0, fy: -ev.P, color: 'weight' }];
    if (ev.SA > 1e-6) forces.push({ name: 'SA', fx: 0, fy: ev.SA, color: 'normal' });
    if (ev.N > 1e-6) forces.push({ name: 'N', fx: 0, fy: ev.N, color: 'tension' });
    if (Math.abs(ev.Fv) > 1e-3 * ev.P) forces.push({ name: 'Fv', fx: 0, fy: ev.Fv, color: 'friction' });

    const pick = (id, sym, c) => ({ id, tex: sym, color: ink?.vec[c], on: lit(id), run: () => { on.has(id) ? on.delete(id) : on.add(id); } });
    const picks = [pick('P', 'P', 'weight'), pick('SA', 'S_A', 'normal'), ...(ev.N > 1e-6 ? [pick('N', 'N', 'tension')] : []), pick('Fv', 'F_v', 'friction'), pick('sum', '\\Sigma F', 'acc'), pick('v', 'v', 'vel')];
    const [bx, by] = at3(0, y + p.L / 2);
    // I simboli stanno fuori dalla vasca e fermi: a sinistra in basso, oppure sopra il bordo se lo schermo è stretto.
    const [qx, qy] = narrow() ? at3(0, tankHeight(p), 0) : at3(-WT / 2, 0.42, view3 ? WT / 2 : 0);
    return [{
      key: 'block',
      title: 'il cubo',
      x: bx,
      y: by,
      picks,
      pickAt: narrow() ? [(qx - bx) * scale, (by - qy) * scale - 34] : [(qx - bx) * scale - 145, (by - qy) * scale],
      rPx: Math.max(p.L * Math.SQRT1_2 * scale, 14),
      m: ev.m,
      color: 'weight',
      v: [0, vy],
      a: [0, ev.ay],
      forces,
      noResize: true,
      params: ['rhoc', 'L', 'y0'],
    }];
  },

  handles(s, p) {
    const fs = fluidState(p.y0, p);
    const [bx, by] = at3(0, p.y0 + p.L / 2), [lx, ly] = at3(WT * 0.4, fs.yLiq, view3 ? WT / 2 : 0);
    return [{ id: 'block', x: bx, y: by, r: 30 }, { id: 'level', x: lx, y: ly, r: 26 }];
  },

  drag(id, wx, wy, p) {
    if (view3) wy = view3.unproject(wx, wy, id === 'level' ? WT / 2 : 0)[1];
    if (id === 'block') {
      p.y0 = clamp(Math.round((wy - p.L / 2) * 50) / 50, 0, 2.0);
    } else if (id === 'level') {
      const L = p.L;
      const Ab = L * L;
      const V = Ab * L;
      let H0;
      if (wy <= p.y0) H0 = wy;
      else if (wy >= p.y0 + L) H0 = wy - V / AT;
      else H0 = wy - (Ab / AT) * (wy - p.y0);
      p.H0 = clamp(Math.round(H0 * 20) / 20, 0.50, 1.80);
    }
  },

  mount() { stage.reset(); },

  draw(P, s, p, ui) {
    const S = stage.begin(P, ui), deg = Math.PI / 180, S0 = P.S;
    const V3 = S.snap ? null : camera3d(S, 'archimedes', !!p.show3d, 13 * deg, -20 * deg, { up: 'y' }), V = V3?.tilt() > 0.001 ? V3 : null;
    if (!S.snap) view3 = V;
    ink = S.M; P.flat = S0.bind(P);
    if (V) P.S = (x, y) => P.flat(...V.p(x, y, 0));
    this.scene(P, S, s, p, ui, V);
    P.S = S0;
  },

  scene(P, S, s, p, ui, V) {
    const M = S.M;
    const ctx = P.ctx;
    const sc = P.cam.scale;
    const fresh = s.t === 0;
    const live = !!ui.active || !!ui.api?.running;
    const yTrue = fresh ? p.y0 : s.y;
    const vyTrue = fresh ? 0 : s.vy;
    const [y, L] = S.smooth('geom', [yTrue, p.L], 0.1, live);
    const near = Math.abs(y - yTrue) < 4e-3;   // la quota mostrata insegue quella vera: a un soffio dal fondo la reazione N c'è già
    const ev = evalForces(near ? yTrue : y, vyTrue, { ...p, L });
    const { fs } = ev;
    const hT = tankHeight(p);
    const halfT = WT / 2;
    const halfB = L / 2;
    if (V) { this.solid(P, S, s, p, ui, V, { y, L, vy: vyTrue, ev, hT, fresh }); return; }

    // Piano d'appoggio sotto il fondo esterno della vasca.
    P.ground(-WALL_T);

    // Fluido nella vasca (da y = 0 a y = y_liq).
    const fc = fluidColors(M, p.rhof);
    const [tx0, tyTop] = P.S(-halfT, fs.yLiq);
    const [tx1, tyBot] = P.S(halfT, 0);
    const tankWpx = tx1 - tx0;
    const liqHpx = tyBot - tyTop;
    if (liqHpx > 0.5) {
      ctx.save();
      const grad = ctx.createLinearGradient(0, tyTop, 0, tyBot);
      grad.addColorStop(0, fc.fill);
      grad.addColorStop(1, mixHex(fc.fill, M.bg, M.dark ? 0.35 : 0.15));
      ctx.globalAlpha = fc.alpha;
      ctx.fillStyle = grad;
      ctx.fillRect(tx0, tyTop, tankWpx, liqHpx);
      ctx.restore();
    }

    // Fascia dell'acqua spostata Δh = y_liq − H₀ e linea tratteggiata del livello a riposo H₀.
    if (p.showDisplaced) {
      const aH0 = S.grow('h0', 0.6);
      const dh = fs.yLiq - p.H0;
      if (dh > 0.004) {
        const [, yH0px] = P.S(0, p.H0);
        ctx.save();
        ctx.globalAlpha = (M.dark ? 0.16 : 0.18) * aH0;
        ctx.fillStyle = fc.surface;
        ctx.fillRect(tx0, tyTop, tankWpx, yH0px - tyTop);
        ctx.restore();
      }
      P.line([[-halfT, p.H0], [halfT, p.H0]], { color: M.muted, width: 1.4, dash: [5, 5], alpha: 0.78 * aH0 });
      const [hx, hy] = P.S(-halfT, p.H0);
      tex(P, hx - 10, hy, symVal(P, 'H_0', uq('m', p.H0)), {
        size: 15, color: M.muted, align: 'right', halo: M.bg, alpha: 0.9 * aH0,
      });
    }

    // Cubo 2.5D con spigolo reale L, sfumato per densità e con selezione del diagramma di corpo libero.
    const kb = S.born('block');
    const bc = blockColors(M, p.rhoc);
    const [bx0, byTop] = P.S(-halfB * kb, y + L * (0.5 + 0.5 * kb));
    const [bx1, byBot] = P.S(halfB * kb, y + L * (0.5 - 0.5 * kb));
    const bw = bx1 - bx0;
    const bh = byBot - byTop;
    const rad = Math.min(bw, bh) * 0.06;

    if (bw > 1 && bh > 1) {
      ctx.save();
      const roundRect = (pad = 0) => {
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(bx0 - pad, byTop - pad, bw + 2 * pad, bh + 2 * pad, rad + pad);
        else ctx.rect(bx0 - pad, byTop - pad, bw + 2 * pad, bh + 2 * pad);
      };
      if (ui.sel === 'block') {
        roundRect(5);
        ctx.strokeStyle = M.sel;
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 4]);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      roundRect();
      ctx.globalAlpha = 1;
      ctx.fillStyle = flatFill(bc.base, M.dark);
      ctx.fill();

      // Velatura e tratteggio sottile sulla porzione effettivamente immersa del cubo.
      if (fs.hImm > 0.002) {
        const [, yImmTopPx] = P.S(0, y + fs.hImm);
        ctx.save();
        roundRect();
        ctx.clip();
        ctx.globalAlpha = M.dark ? 0.28 : 0.22;
        ctx.fillStyle = fc.fill;
        ctx.fillRect(bx0, yImmTopPx, bw, byBot - yImmTopPx);
        ctx.globalAlpha = M.dark ? 0.25 : 0.22;
        ctx.strokeStyle = fc.surface;
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let d = -bh; d < bw + bh; d += 10) {
          ctx.moveTo(bx0 + d, byBot);
          ctx.lineTo(bx0 + d + (byBot - yImmTopPx) * 0.65, yImmTopPx);
        }
        ctx.stroke();
        if (fs.hImm < L - 0.002) {
          ctx.globalAlpha = 0.85;
          ctx.strokeStyle = fc.surface;
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(bx0, yImmTopPx);
          ctx.lineTo(bx1, yImmTopPx);
          ctx.stroke();
        }
        ctx.restore();
      }

      ctx.globalAlpha = 1;
      roundRect();
      ctx.strokeStyle = bc.edge;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    }

    // Superficie libera del liquido ai lati del cubo (o continua se il cubo non interseca il pelo libero).
    if (y < fs.yLiq && y + L > fs.yLiq) {
      P.line([[-halfT, fs.yLiq], [-halfB, fs.yLiq]], { color: fc.surface, width: 2.2, alpha: 0.95 });
      P.line([[halfB, fs.yLiq], [halfT, fs.yLiq]], { color: fc.surface, width: 2.2, alpha: 0.95 });
    } else {
      P.line([[-halfT, fs.yLiq], [halfT, fs.yLiq]], { color: fc.surface, width: 2.2, alpha: 0.95 });
    }

    // Pareti e fondo della vasca (vetro a U con fondo interno esattamente a y = 0).
    const [wxOut0, wyTop] = P.S(-halfT - WALL_T, hT);
    const [wxOut1, wyOutBot] = P.S(halfT + WALL_T, -WALL_T);
    ctx.save();
    ctx.fillStyle = M.solid;
    ctx.globalAlpha = M.dark ? 0.62 : 0.72;
    ctx.beginPath();
    ctx.rect(wxOut0, wyTop, tx0 - wxOut0, wyOutBot - wyTop);
    ctx.rect(tx1, wyTop, wxOut1 - tx1, wyOutBot - wyTop);
    ctx.rect(wxOut0, tyBot, wxOut1 - wxOut0, wyOutBot - tyBot);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = M.solidEdge;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(wxOut0, wyTop); ctx.lineTo(wxOut0, wyOutBot); ctx.lineTo(wxOut1, wyOutBot); ctx.lineTo(wxOut1, wyTop);
    ctx.moveTo(tx0, wyTop); ctx.lineTo(tx0, tyBot); ctx.lineTo(tx1, tyBot); ctx.lineTo(tx1, wyTop);
    ctx.stroke();
    ctx.restore();

    // Graffa dell'altezza immersa h_imm e percentuale immersa (impilate accanto alla graffa, lasciando libero il centro del cubo).
    if (p.showDisplaced && fs.hImm * sc > 22) {
      const gb = S.grow('braceH', 0.7);
      const pct = Math.round(fs.frac * 100);
      brace(
        P,
        [halfB, y + fs.hImm],
        [halfB, y],
        null,
        { side: 1, gap: 8, grow: gb, color: fc.surface, alpha: 0.95 },
      );
      if (gb > 0.5) {
        const lenPx = fs.hImm * sc * gb;
        const wBrace = Math.min(11, Math.max(5, lenPx * 0.12));
        const [bxEdge] = P.S(halfB, y);
        const [, ymPx] = P.S(0, y + fs.hImm * 0.5);
        const tipX = bxEdge + 8 + wBrace + 6;
        const la = 0.95 * rate01(gb);
        tex(P, tipX, ymPx - 9, symVal(P, 'h_{\\mathrm{imm}}', uq('m', fs.hImm)), {
          size: 15, color: fc.surface, align: 'left', halo: M.bg, alpha: la,
        });
        tex(P, tipX, ymPx + 10, `${pct}\\%\\ \\text{immerso}`, {
          size: 13, color: M.muted, align: 'left', halo: M.bg, alpha: la,
        });
      }
    }

    if (p.showPress) pressure(P, S, y, L, fs, fc.surface);
    if (p.showForces) forces(P, S, p, ui, ev, y, vyTrue, L);

    // Punto baricentro del cubo.
    P.circle(0, y + L / 2, 2.5, { fill: M.text, alpha: 0.85 });

    // Grafico quota y(t) a destra della vasca, alla stessa scala verticale della scena.
    if (p.showTrace) {
      const [left] = P.S(halfT + 0.25, 0);
      const [bxS, byS] = P.S(halfB, y);
      const yMax = Math.max(hT, p.y0 + L + 0.1);
      chartRight(P, fresh || !s.trace ? [] : s.trace, fresh ? 0 : s.t, {
        left,
        vmin: 0,
        vmax: yMax,
        tSpan: p.tMax,
        color: M.vec.vel,
        grow: S.grow('trace', 0.9),
        nowV: y,
        link: [bxS + 6, byS],
      });
    }

    if (fresh) {
      P.handle(0, p.y0 + p.L / 2, ui.active === 'block');
      P.handle(WT * 0.4, fs.yLiq, ui.active === 'level');
    }
  },

  // Le scritte del modello pieno: livello a riposo, altezza immersa, forze. Il resto (vasca, liquido, cubo) è in solidScene.
  solid(P, S, s, p, ui, V, { y, L, vy, ev, hT, fresh }) {
    const { fs } = ev, M = S.M, lq = liquid(p.rhof, M), fc = { fill: lq.color, surface: lq.top }, kz = 0.35 + 0.65 * S.born('block'), h = L / 2, W = WT / 2, D = W + 0.002, inPlane = P.S;
    const body = cube(y, L, kz), cuts = y < fs.yLiq && y + L > fs.yLiq;
    solidScene(solids(p, body, M));
    // Le onde nascono dal cubo che attraversa il pelo libero e si spengono poco dopo di lui.
    const [amp] = S.smooth('wave', [cuts ? clamp(Math.abs(vy) / 0.45, 0, 1) : 0], 0.45);
    fluidTank({ w: WT, d: WT, h: hT, level: fs.yLiq, rest: p.showDisplaced ? p.H0 : fs.yLiq, liq: lq, body, wave: { amp, t: s.t, src: [0, 0, h * kz, h * kz] }, ground: FLOOR });
    const loop = (a, b, yy, o) => line3([[-a, yy, b], [a, yy, b], [a, yy, -b], [-a, yy, -b], [-a, yy, b]], o);
    loop(W + 0.014, W + 0.014, hT, { color: M.dark ? '#cfe6ee' : '#4f6f7c', width: 2, alpha: 0.75 });   // bordo del vetro: visto quasi di taglio, da solo si spezzetta
    loop(W, W, fs.yLiq, { color: fc.surface, width: 1.5, alpha: 0.6 });
    if (cuts) loop(h * kz + 0.003, h * kz + 0.003, fs.yLiq, { color: fc.surface, width: 1.8, alpha: 0.8 });   // dove il pelo libero taglia il cubo
    const front = z => { P.S = (a, b) => P.flat(...V.p(a, b, z)); };
    if (p.showDisplaced) {
      const g = S.grow('h0', 0.6);
      line3([[-W, p.H0, -D], [-W, p.H0, D], [W, p.H0, D]], { color: M.text, width: 1.5, alpha: 0.7 * g, dashed: true, dashPx: 5 });
      front(D);
      const [hx, hy] = P.S(-W, p.H0);
      tex(P, hx - 12, hy + 4, symVal(P, 'H_0', uq('m', p.H0)), { size: 15, color: M.muted, align: 'right', halo: M.bg, alpha: 0.9 * g });
      const dh = fs.yLiq - p.H0;   // di quanto è salito il livello: il posto che il cubo ha preso al liquido
      if (dh > 0.004) tex(P, hx - 12, hy + 26, symVal(P, '\\Delta h', uq('cm', dh * 100, 1)), { size: 15, color: fc.surface, align: 'right', halo: M.bg, alpha: 0.95 * g });
      if (fs.hImm * P.cam.scale > 22 && !p.showPress) {   // la graffa sta sullo spigolo destro davanti del cubo
        front(h);
        const gb = S.grow('braceH', 0.7), a = [h, y + fs.hImm], b = [h, y];
        brace(P, a, b, null, { side: 1, gap: 8, grow: gb, color: fc.surface, alpha: 0.95 });
        if (gb > 0.5 && !(p.showTrace && narrow())) {   // sullo schermo stretto quel posto è del grafico
          // Il valore sta fuori dalla vasca, legato alla graffa da un filo: sull'acqua si leggerebbe male.
          const [ex, ey] = P.S(h, y + fs.hImm / 2), la = 0.95 * rate01(gb), [q0] = V.p(W, 0, W), [q1] = V.p(W, 0, -W), tx = P.flat(Math.max(q0, q1), 0)[0] + 22;
          const ctx = P.ctx; ctx.save(); ctx.globalAlpha = 0.6 * la; ctx.strokeStyle = fc.surface; ctx.lineWidth = 1.3; ctx.setLineDash([2, 4]);
          ctx.beginPath(); ctx.moveTo(ex + 23, ey); ctx.lineTo(tx - 6, ey); ctx.stroke(); ctx.restore();
          tex(P, tx, ey - 6, symVal(P, 'h_{\\mathrm{imm}}', uq('m', fs.hImm)), { size: 15, color: fc.surface, align: 'left', halo: M.bg, alpha: la });
          tex(P, tx, ey + 15, `${Math.round(fs.frac * 100)}\\%\\ \\text{immerso}`, { size: 14, color: M.muted, align: 'left', halo: M.bg, alpha: la });
        }
      }
      P.S = inPlane;
    }
    if (p.showPress) pressure(P, S, y, L, fs, fc.surface);
    if (p.showForces) forces(P, S, p, ui, ev, y, vy, L);
    P.circle(0, y + h, 2.5, { fill: M.text, alpha: 0.85 });
    if (p.showTrace) {
      const left = Math.max(P.flat(...V.p(W, 0, W))[0], P.flat(...V.p(W, 0, -W))[0]) + (p.showDisplaced && !narrow() ? 112 : 14);   // prima del grafico c'è l'altezza immersa
      chartRight(P, fresh || !s.trace ? [] : s.trace, fresh ? 0 : s.t, { left, vmin: 0, vmax: Math.max(hT, p.y0 + L + 0.1), tSpan: p.tMax, color: M.vec.vel, grow: S.grow('trace', 0.9), nowV: y, link: [P.S(h, y)[0] + 6, P.S(0, y)[1]] });
    }
  },

  // Condizione mostrata sulla scena: la decide il confronto tra le densità.
  // In lezione la scena scende di meno: la scritta si alza per non finire sulla linea del suolo e sullo zero dell'asse.
  regime(s, p) {
    const c = this.condition(s, p);
    if (p.show3d && narrow()) return guided() ? { ...c, top: 194 } : document.body.classList.contains('insp-open') ? null : { ...c, top: 190 };   // stretto: fra le formule e la vasca
    if (p.show3d && !guided() && document.body.classList.contains('insp-open') && innerWidth < 1200) return { ...c, top: 112 };   // pannello aperto: in basso a sinistra c'è lo spigolo della vasca
    return { up: guided() ? 46 : 0, ...c };
  },
  condition(s, p) {
    const c = `\\rho_c=${tn(p.rhoc, 0)}`, f = `\\rho_f=${tn(p.rhof, 0)}\\ \\mathrm{kg/m^3}`;
    if (p.rhoc === p.rhof) return { key: 'neutral', color: 'normal', title: '\\text{Equilibrio indifferente}', why: `${c}=${f}` };
    if (p.rhoc > p.rhof) return { key: 'sink', color: 'weight', title: '\\text{Affonda}', why: `${c}>${f}` };
    return evalForces(s.t === 0 ? p.y0 : s.y, s.t === 0 ? 0 : s.vy, p).N > 1e-4
      ? { key: 'shallow', color: 'tension', title: '\\text{Tocca il fondo}', why: '\\text{qui la spinta è minore del peso}' }
      : { key: 'float', color: 'normal', title: '\\text{Galleggia}', why: `${c}<${f}` };
  },

  formulas(s, p) {
    const fresh = s.t === 0;
    const y = fresh ? p.y0 : s.y;
    const vy = fresh ? 0 : s.vy;
    const ev = evalForces(y, vy, p);
    const { fs, P, SA, N } = ev;
    const Sc = x => C('normal', x);
    const Pc = x => C('weight', x);
    const Nc = x => C('tension', x);
    const ratio = p.rhoc / p.rhof;
    const floats = p.rhoc < p.rhof;
    const neutral = p.rhoc === p.rhof;
    const PApp = P - p.rhof * fs.V * p.g;

    return [
      { h: 'Spinta di Archimede e peso' },
      { key: true, tex: `${Sc('S_A')}=\\rho_f V_{\\mathrm{imm}} g=${uq('N', SA)}` },
      { key: true, tex: `${Pc('P')}=\\rho_c V g=${uq('N', P)}` },
      { tex: `V=L^3=${uq('m³', fs.V, 3)}\\qquad V_{\\mathrm{imm}}=${uq('m³', fs.Vimm, 3)}\\ (${tn(fs.frac * 100, 1)}\\%)` },
      { tex: `y_{\\mathrm{liq}}=${uq('m', fs.yLiq)}\\qquad \\Delta h=${uq('m', fs.yLiq - p.H0, 3)}` },
      { h: 'Condizione di galleggiamento' },
      {
        tex: `\\dfrac{\\rho_c}{\\rho_f}=\\dfrac{${tn(p.rhoc, 0)}}{${tn(p.rhof, 0)}}=${tn(ratio, 3)}\\ ${floats ? '< 1' : neutral ? '= 1' : '> 1'}`,
        cls: floats || neutral ? 'ok' : 'warn',
      },
      floats && { tex: `\\text{Galleggia: }\\dfrac{V_{\\mathrm{imm}}}{V}=\\dfrac{\\rho_c}{\\rho_f}=${tn(ratio * 100, 1)}\\%`, cls: 'ok' },
      neutral && { tex: `\\text{Equilibrio indifferente: }${Sc('S_A')}=${Pc('P')}\\text{ ovunque sott’acqua}`, cls: 'ok' },
      !floats && !neutral && { tex: `\\text{Affonda: peso apparente }P_{\\mathrm{app}}=${Pc('P')}-S_{A,\\max}=${uq('N', PApp)}`, cls: 'warn' },
      { h: 'Istante attuale' },
      { tex: `t=${uq('s', s.t)}\\qquad y=${uq('m', y)}\\qquad ${C('vel', 'v_y')}=${uq('m/s', vy)}` },
      N > 1e-4 && { tex: `\\text{Sul fondo: }${Nc('N')}=${Pc('P')}-${Sc('S_A')}=${uq('N', N)}` },
    ].filter(Boolean);
  },

  derivation() {
    return {
      id: 'arch',
      title: 'Spinta di Archimede dalla legge di Stevino',
      steps: [
        { tex: 'p(h) = p_0 + ' + CT('field', '\\rho_f') + ' g h', note: 'Legge di Stevino: la pressione nel fluido cresce con la profondità h' },
        { tex: CT('normal', 'S_A') + ' = (p_2 - p_1) A', note: 'Differenza di spinta tra faccia inferiore e superiore di area A' },
        { tex: CT('normal', 'S_A') + ' = ' + CT('field', '\\rho_f') + ' g h_{\\mathrm{imm}} A = ' + CT('field', '\\rho_f') + ' V_{\\mathrm{imm}} g', note: 'La spinta uguaglia il peso del volume di fluido spostato' },
        { tex: CT('field', '\\rho_f') + ' V_{\\mathrm{imm}} g = ' + CT('weight', '\\rho_c V g'), note: 'All’equilibrio di galleggiamento vale S_A = P' },
        { indicate: 'g', note: 'La gravità g si semplifica: la frazione immersa non dipende dal pianeta' },
        { tex: '\\frac{V_{\\mathrm{imm}}}{V} = \\frac{' + CT('weight', '\\rho_c') + '}{' + CT('field', '\\rho_f') + '}', note: 'Rapporto tra volume immerso e volume totale del corpo' },
        { box: '\\frac{V_{\\mathrm{imm}}}{V} = \\frac{' + CT('weight', '\\rho_c') + '}{' + CT('field', '\\rho_f') + '}', note: 'Legge del galleggiamento: la frazione immersa dipende solo dalle densità' },
      ],
    };
  },

  // Le densità si possono cambiare in corsa (tune): nelle prove a moto avviato il cubo affonda o risale davvero.
  lesson: {
    base: { rhoc: 600, rhof: 1000, L: 0.4, H0: 1, y0: 0.85, g: 9.81, tMax: 15, showForces: true, showDisplaced: true, showPress: false, showTrace: false },
    steps: [
      { title: 'Qualcosa lo regge', play: true, set: { y0: 1 },
        say: 'Il cubo di legno affonda un poco, risale e si ferma. Il peso $[weight \\vec P]$ è sempre lo stesso; a reggerlo è una forza dell’acqua verso l’alto, la spinta di Archimede $[normal \\vec S_A]$.' },
      { title: 'Da dove viene la spinta', set: { y0: 0.3, showPress: true }, derive: 'arch',
        say: 'Più si scende, più la pressione è alta: l’acqua preme sulla faccia di sotto più che su quella di sopra. La differenza è $[normal S_A] = \\rho_f V_{\\mathrm{imm}} g$, il peso dell’acqua spostata.' },
      { title: 'Conta solo la parte immersa', set: { y0: 1.1 },
        say: 'Fuori dall’acqua la spinta è zero. Appena il cubo entra, $[normal \\vec S_A]$ cresce insieme al volume immerso.',
        goal: { ask: 'Prova tu: trascina il cubo in basso finché $[normal \\vec S_A]$ è lunga quanto $[weight \\vec P]$', only: ['y0'],
          test: p => { const e = evalForces(p.y0, 0, p); return Math.abs(e.SA / e.P - 1) <= 0.13; },
          ok: 'Con circa 24 cm sott’acqua le due forze si annullano: lasciato qui, il cubo resta fermo.' } },
      { title: 'Quanto ne resta sotto', play: true, set: { rhoc: 917, rhof: 1025, L: 0.45, H0: 1.15 }, derive: 'arch',
        say: 'Se galleggia, $[normal S_A] = [weight P]$ e quindi $\\frac{V_{\\mathrm{imm}}}{V} = \\frac{\\rho_c}{\\rho_f}$: contano solo le densità. Un iceberg nel mare ne ha l’89% sott’acqua.' },
      { title: 'Fino a che punto galleggia', play: true, set: { tMax: 60 }, sym: 'rhoc',
        say: 'Un corpo più denso deve immergersi di più per avere abbastanza spinta.',
        goal: { ask: 'Prova tu: aumenta $\\rho_c$ finché il cubo va a fondo.', only: ['rhoc'], test: p => p.rhoc > p.rhof,
          ok: 'Sopra la densità dell’acqua, 1000 kg/m³, non basta più nemmeno essere tutto immerso: l’acqua spostata pesa meno del cubo.' } },
      { title: 'Stessa densità, resta dov’è', play: true, set: { rhoc: 1000, H0: 1.15, y0: 0.4 },
        say: 'Se le densità sono uguali, il cubo immerso pesa quanto l’acqua che sposta. Le due forze si annullano a ogni profondità: è l’equilibrio indifferente.' },
      { title: 'Sul fondo pesa meno', play: true, set: { rhoc: 7800, L: 0.35, H0: 1.1, y0: 0.9 },
        say: 'Il ferro affonda, ma la spinta c’è ancora. Il fondo deve reggere solo $[tension N] = [weight P] - [normal S_A]$, circa 2860 N invece di 3281 N: è il peso apparente.' },
      { title: 'Far galleggiare il ferro', play: true, set: { rhoc: 7800, L: 0.35, H0: 1, y0: 0.3, tMax: 60 }, sym: 'rhof',
        say: 'Il cubo di ferro è sempre lo stesso. Questa volta si cambia il liquido.',
        goal: { ask: 'Prova tu: aumenta $\\rho_f$ finché il ferro torna a galla.', only: ['rhof'], test: p => p.rhof > p.rhoc,
          ok: 'Serve un liquido più denso di 7800 kg/m³. Il mercurio, con 13 600 kg/m³, lo tiene a galla immerso per il 57%.' } },
      { title: 'E sulla Luna?', play: true, set: { g: 1.62, tMax: 30 },
        say: 'Con una gravità sei volte più debole il legno pesa meno, ma pesa meno anche l’acqua spostata. Oscilla più lentamente e si ferma ancora con il 60% immerso.' },
    ],
  },

  theory: `
<h2>Spinta di Archimede</h2>
<p>Un corpo immerso in un fluido di densità $\\rho_f$ riceve una spinta verticale verso l'alto, detta <b>spinta di Archimede</b>, pari al peso del volume di fluido spostato:</p>
$$S_A = \\rho_f\\, V_{\\mathrm{imm}}\\, g$$
<p>dove $V_{\\mathrm{imm}}$ è il <b>volume immerso</b> (non necessariamente tutto il volume $V$ del corpo).</p>

<h3>Perché nasce: legge di Stevino</h3>
<p>In un fluido in quiete la pressione cresce con la profondità: $p(h) = p_0 + \\rho_f g h$. Sulla faccia inferiore di un cubo immerso (più profonda) il fluido spinge verso l'alto con una pressione maggiore rispetto alla faccia superiore (meno profonda). Le spinte sulle facce laterali si compensano a due a due, mentre la differenza verticale vale:</p>
$$S_A = (p_{\\mathrm{inf}} - p_{\\mathrm{sup}})\\, A = \\rho_f g h_{\\mathrm{imm}} A = \\rho_f V_{\\mathrm{imm}} g$$

<h3>Galleggiamento, equilibrio indifferente, affondamento</h3>
<p>Confrontando la densità media del corpo $\\rho_c$ con quella del fluido $\\rho_f$ si hanno tre regimi (supponendo che la vasca sia abbastanza profonda):</p>
<ul>
  <li><b>$\\rho_c &lt; \\rho_f$ (galleggia):</b> all'equilibrio $S_A = P$, cioè $\\rho_f V_{\\mathrm{imm}} g = \\rho_c V g$. La <b>frazione di volume immersa</b> dipende solo dal rapporto delle densità:
  $$\\frac{V_{\\mathrm{imm}}}{V} = \\frac{\\rho_c}{\\rho_f}$$
  È il caso del legno in acqua ($60\\%$), del ferro nel mercurio ($57{,}4\\%$) e dell'<b>iceberg in mare</b> ($917/1025 \\approx 89{,}5\\%$ sott'acqua!).</li>
  <li><b>$\\rho_c = \\rho_f$ (equilibrio indifferente):</b> quando il corpo è tutto immerso ($V_{\\mathrm{imm}} = V$), vale esattamente $S_A = P$ a qualunque profondità: resta sospeso dov'è.</li>
  <li><b>$\\rho_c &gt; \\rho_f$ (affonda):</b> anche tutto immerso, il peso supera la spinta massima ($P &gt; S_{A,\\max} = \\rho_f V g$). Il corpo scende fino al fondo della vasca, che esercita la reazione vincolare normale $N = P - S_{A,\\max}$ (pari al <b>peso apparente</b> in acqua).</li>
</ul>

<div class="box">Quando il corpo si immerge sposta liquido e il livello nella vasca sale da $H_0$ a $y_{\\mathrm{liq}} = H_0 + V_{\\mathrm{imm}}/A_{\\mathrm{vasca}}$: finché è immerso parzialmente, ogni millimetro in più di immersione fa salire anche il pelo libero.</div>

<h3>Prova con la simulazione</h3>
<ol>
  <li>Con il preset <i>Legno in acqua</i>, trascina il cubo fuori dall'acqua ($y_0 = 1{,}20\\ \\text{m}$) e avvia: osserva le oscillazioni smorzate e la frazione immersa finale ($60\\%$).</li>
  <li>Scegli <i>Iceberg in mare</i>: quanta parte del ghiaccio resta fuori dall'acqua?</li>
  <li>Con <i>Equilibrio indifferente</i>, sposta il cubo a diverse quote sott'acqua e verifica che resta fermo.</li>
  <li>Confronta <i>Ferro in acqua</i> e <i>Ferro nel mercurio</i>: perché lo stesso cubo affonda in un liquido e galleggia nell'altro?</li>
  <li>Cambia la gravità $g$ (per esempio $1{,}62\\ \\text{m/s}^2$ sulla Luna): cambiano le forze $P$ e $S_A$, ma cambia la frazione immersa?</li>
</ol>

<h3>Esercizi</h3>
<details><summary>1. Un cubo di legno di lato $40\\ \\text{cm}$ e densità $600\\ \\text{kg/m}^3$ galleggia in acqua ($\\rho_f = 1000\\ \\text{kg/m}^3$). Quanto vale la spinta di Archimede all'equilibrio e quanto è immerso?</summary>
<p>$V = (0{,}40)^3 = 0{,}064\\ \\text{m}^3$, $m = 600 \\cdot 0{,}064 = 38{,}4\\ \\text{kg}$. All'equilibrio $S_A = P = 38{,}4 \\cdot 9{,}81 \\approx 377\\ \\text{N}$. La frazione immersa è $\\rho_c/\\rho_f = 0{,}60$, quindi $h_{\\mathrm{imm}} = 0{,}60 \\cdot 40 = 24\\ \\text{cm}$.</p></details>
<details><summary>2. Un blocco di ferro ($\\rho_c = 7800\\ \\text{kg/m}^3$) di volume $V = 0{,}040\\ \\text{m}^3$ è fermo sul fondo di una vasca piena d'acqua. Quanto vale la reazione del fondo?</summary>
<p>$P = 7800 \\cdot 0{,}040 \\cdot 9{,}81 \\approx 3061\\ \\text{N}$; $S_A = 1000 \\cdot 0{,}040 \\cdot 9{,}81 \\approx 392\\ \\text{N}$. La reazione normale del fondo è $N = P - S_A \\approx 2668\\ \\text{N}$.</p></details>
<details><summary>3. Un iceberg di densità $917\\ \\text{kg/m}^3$ galleggia in acqua di mare ($1025\\ \\text{kg/m}^3$). Quale percentuale del suo volume emerge?</summary>
<p>La frazione immersa è $917/1025 \\approx 89{,}5\\%$, quindi la parte emersa è $1 - 0{,}895 = 10{,}5\\%$.</p></details>
<details><summary>4. Lo stesso cubo di lato $0{,}40\\ \\text{m}$ immerso in una vasca quadrata di lato $1{,}40\\ \\text{m}$ fa salire il livello dell'acqua di quanto, quando è sommerso per metà?</summary>
<p>$V_{\\mathrm{imm}} = 0{,}5 \\cdot (0{,}40)^3 = 0{,}032\\ \\text{m}^3$ e $A_{\\mathrm{vasca}} = 1{,}40^2 = 1{,}96\\ \\text{m}^2$, quindi $\\Delta h = V_{\\mathrm{imm}}/A_{\\mathrm{vasca}} = 0{,}032/1{,}96 \\approx 0{,}016\\ \\text{m} = 1{,}6\\ \\text{cm}$.</p></details>
`,
};

export default ARCHIMEDES;
